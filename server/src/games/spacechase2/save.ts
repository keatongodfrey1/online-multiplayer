/**
 * Save-game snapshots for Space Chase. The blob lives in the host's BROWSER
 * (localStorage), so nothing here is trusted on the way back in: every field
 * is type-checked and rebuilt into a fresh engine GameState, which must then
 * pass the engine's own assertInvariants (phase-aware) and offer a legal
 * action to whoever is up. A save knowingly contains the deck order; that is
 * the family-game trade-off for a stateless server.
 */
import {
  SC2_ABILITIES,
  SC2_COLOR_SCHEMES,
  SC2_HISTORY_TYPES,
  SC2_SHIP_DESIGNS,
  type SC2AbilityId,
  SpaceChase2Engine as SC2,
} from "@backbone/shared";

const { ENGINE_VERSION, assertInvariants, legalActions, normalizeSettings, playersToAct, validateBoard } = SC2;
type GameState = SC2.GameState;
type Step = SC2.Step;
type Awaiting = SC2.Awaiting;

export const SAVE_VERSION = 1;

export interface SaveSeat {
  nickname: string;
  isBot: boolean;
  /** Had left for good when saved: a bot keeps flying the ship on resume. */
  gone: boolean;
  /** Bots only. */
  botLevel?: "easy" | "sneaky";
}

export interface ParsedSave {
  engine: GameState;
  /** One per engine player, same order. */
  seats: SaveSeat[];
  /** The movement history so far (empty for saves from before it was kept). */
  history: SavedHistoryEntry[];
}

/** An SC2HistoryEntry without its seq. */
export type SavedHistoryEntry = {
  round: number;
  turn: number;
  owner: string;
  type: string;
  player: string;
  target: string;
  card: number;
  from: number;
  to: number;
  amount: number;
  dice: number[];
  detail: string;
};
/** Longest history a race keeps (and a save may carry): several rounds with 6 ships. */
export const HISTORY_CAP = 240;

/** Every awaiting kind the engine can pause on (a new one must be added here). */
export const AWAIT_KINDS = new Set<Awaiting["kind"]>([
  "action",
  "roll",
  "choose_player",
  "choose_players",
  "choose_option",
  "reorder",
  "shield",
]);
const STEP_OPS = new Set<Step["op"]>(["move", "teleport", "lose_turns", "swap", "land", "hole", "bump", "end_step", "resume_turn"]);
const MOVE_REASONS = new Set(["dice", "card", "tube", "black_hole", "black_hole_surfer", "tube_rider", "tractor_beam"]);
const THREATS = new Set(["move", "teleport", "lose_turns", "swap", "black_hole"]);
const PHASES = new Set(["rolloff", "playing", "over"]);
const WIN_REASONS = new Set(["finish", "turn_limit", "last_standing", "abandoned"]);
const TURN_KINDS = new Set(["normal", "doubles", "extra"]);
const DESIGNS = new Set<string>(SC2_SHIP_DESIGNS);
const COLORS = new Set<string>(SC2_COLOR_SCHEMES);
const ABILITIES = new Set<string>(SC2_ABILITIES);

class RejectSave extends Error {}
function need(cond: unknown, why = "bad save"): asserts cond {
  if (!cond) throw new RejectSave(why);
}
const isObj = (x: unknown): x is Record<string, unknown> => typeof x === "object" && x !== null && !Array.isArray(x);
const isInt = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x);
const intIn = (x: unknown, lo: number, hi: number): x is number => isInt(x) && x >= lo && x <= hi;
const isBool = (x: unknown): x is boolean => typeof x === "boolean";

export function serializeSave(s: { engine: GameState; seats: SaveSeat[]; history?: SavedHistoryEntry[] }): object {
  return { version: SAVE_VERSION, engine: JSON.parse(JSON.stringify(s.engine)), seats: s.seats.map((x) => ({ ...x })), history: s.history ?? [] };
}

export function parseSave(raw: unknown): ParsedSave | null {
  try {
    need(isObj(raw) && raw.version === SAVE_VERSION, "save version");
    const engine = rebuildEngine(raw.engine);
    need(Array.isArray(raw.seats) && raw.seats.length === engine.players.length, "seats");
    const seats = (raw.seats as unknown[]).map(rebuildSeat);
    // The resume start matches humans by nickname: two live humans can't share one.
    const humans = seats.filter((x) => !x.isBot && !x.gone).map((x) => x.nickname.toLowerCase());
    need(new Set(humans).size === humans.length, "duplicate human nickname");
    assertInvariants(engine);
    if (engine.phase !== "over") {
      const toAct = playersToAct(engine);
      need(toAct.length > 0, "nobody to act");
      for (const id of toAct) need(legalActions(engine, id).length > 0, "no legal action");
    }
    return { engine, seats, history: rebuildHistory(raw.history, engine) };
  } catch {
    return null;
  }
}

const HISTORY_TYPES = new Set<string>(SC2_HISTORY_TYPES);

/** The history is only for looking at, so a bad one is dropped rather than losing the race. */
function rebuildHistory(raw: unknown, engine: GameState): SavedHistoryEntry[] {
  if (!Array.isArray(raw) || raw.length > HISTORY_CAP) return [];
  const id = (x: unknown): string => {
    need(x === "" || engine.players.some((p) => p.id === x), "history player");
    return x as string;
  };
  try {
    return raw.map((h) => {
      need(isObj(h) && typeof h.type === "string" && HISTORY_TYPES.has(h.type), "history type");
      need(intIn(h.round, 0, 60) && intIn(h.turn, 0, 65535) && intIn(h.card, 0, 41), "history numbers");
      need(intIn(h.from, -200, 200) && intIn(h.to, -200, 200) && intIn(h.amount, -200, 200), "history spaces");
      need(Array.isArray(h.dice) && h.dice.length <= 3 && h.dice.every((d) => intIn(d, 1, 6)), "history dice");
      need(typeof h.detail === "string" && /^[a-z0-9_ ]{0,32}$/i.test(h.detail), "history detail");
      return {
        round: h.round,
        turn: h.turn,
        owner: id(h.owner),
        type: h.type,
        player: id(h.player),
        target: id(h.target),
        card: h.card,
        from: h.from,
        to: h.to,
        amount: h.amount,
        dice: (h.dice as number[]).slice(),
        detail: h.detail,
      };
    });
  } catch {
    return [];
  }
}

function rebuildSeat(x: unknown): SaveSeat {
  need(isObj(x), "seat");
  need(typeof x.nickname === "string" && x.nickname.length >= 1 && x.nickname.length <= 20, "seat nickname");
  need(isBool(x.isBot) && isBool(x.gone), "seat flags");
  const seat: SaveSeat = { nickname: x.nickname, isBot: x.isBot, gone: x.gone };
  if (x.isBot) seat.botLevel = x.botLevel === "sneaky" ? "sneaky" : "easy";
  return seat;
}

function rebuildEngine(e: unknown): GameState {
  need(isObj(e), "engine");
  need(e.engineVersion === ENGINE_VERSION, "engine version");
  need(intIn(e.seed, 0, 0xffffffff) && intIn(e.rngState, 0, 0xffffffff), "rng");
  need(isObj(e.settings), "settings");
  const settings = normalizeSettings(e.settings as Partial<SC2.GameState["settings"]>);

  need(isObj(e.board) && Array.isArray(e.board.tubes) && Array.isArray(e.board.holes), "board");
  const link = (l: unknown) => {
    need(isObj(l) && intIn(l.from, 1, 99) && intIn(l.to, 1, 99), "link");
    return { from: l.from, to: l.to };
  };
  const board = { tubes: (e.board.tubes as unknown[]).map(link), holes: (e.board.holes as unknown[]).map(link) };
  need(validateBoard(board).length === 0, "board layout");

  need(Array.isArray(e.players) && e.players.length >= 2 && e.players.length <= 6, "players");
  const players = (e.players as unknown[]).map((p, i) => rebuildPlayer(p, i));
  const ids = new Set(players.map((p) => p.id));
  const isId = (x: unknown): x is string => typeof x === "string" && ids.has(x);
  const idOrNull = (x: unknown): string | null => {
    if (x === null) return null;
    need(isId(x), "player ref");
    return x;
  };
  const idList = (x: unknown, unique = true): string[] => {
    need(Array.isArray(x) && x.every(isId), "id list");
    if (unique) need(new Set(x).size === x.length, "id list repeats");
    return (x as string[]).slice();
  };

  need(typeof e.phase === "string" && PHASES.has(e.phase), "phase");
  need(isObj(e.rolloff) && isObj(e.rolloff.rolls), "rolloff");
  const rolls: Record<string, number[]> = {};
  for (const [k, v] of Object.entries(e.rolloff.rolls as Record<string, unknown>)) {
    need(ids.has(k) && Array.isArray(v) && v.length <= 50 && v.every((t) => intIn(t, 2, 12)), "rolloff rolls");
    rolls[k] = (v as number[]).slice();
  }
  const rolloff = { pending: idList(e.rolloff.pending), rolls };

  const turnOrder = idList(e.turnOrder);
  need(intIn(e.currentIdx, 0, Math.max(0, turnOrder.length - 1)), "currentIdx");
  need(intIn(e.round, 0, 60) && intIn(e.turnNumber, 0, 1_000_000), "round");

  let turn: GameState["turn"] = null;
  if (e.turn !== null) {
    const t = e.turn;
    need(isObj(t) && isId(t.playerId) && typeof t.kind === "string" && TURN_KINDS.has(t.kind), "turn");
    need(intIn(t.doublesStreak, 0, 3) && isBool(t.abilityUsed), "turn fields");
    turn = { playerId: t.playerId, kind: t.kind as SC2.TurnInfo["kind"], doublesStreak: t.doublesStreak, abilityUsed: t.abilityUsed };
  }

  const cards = (x: unknown): number[] => {
    need(Array.isArray(x) && x.length <= 42 && x.every((c) => intIn(c, 1, 41)), "cards");
    return (x as number[]).slice();
  };
  const deck = cards(e.deck);
  const discard = cards(e.discard);
  need(intIn(e.reshufflesUsed, 0, 1_000_000) && isBool(e.deckEmpty), "deck flags");

  const awaiting = e.awaiting === null ? null : rebuildAwaiting(e.awaiting, isId, idList);
  need(Array.isArray(e.queue) && e.queue.length <= 64, "queue");
  const queue = (e.queue as unknown[]).map((st) => rebuildStep(st, isId, idOrNull));
  need(intIn(e.nextBatch, 1, 1_000_000), "nextBatch");
  const winner = idOrNull(e.winner);
  let winReason: GameState["winReason"] = null;
  if (e.winReason !== null) {
    need(typeof e.winReason === "string" && WIN_REASONS.has(e.winReason), "winReason");
    winReason = e.winReason as GameState["winReason"];
  }

  return {
    engineVersion: ENGINE_VERSION,
    seed: e.seed,
    rngState: e.rngState,
    forcedDice: [], // test-only scripting never survives a save
    settings,
    board,
    players,
    phase: e.phase as GameState["phase"],
    rolloff,
    turnOrder,
    currentIdx: e.currentIdx,
    round: e.round,
    turnNumber: e.turnNumber,
    turn,
    deck,
    discard,
    reshufflesUsed: e.reshufflesUsed,
    deckEmpty: e.deckEmpty,
    awaiting,
    queue,
    nextBatch: e.nextBatch,
    winner,
    winReason,
  };
}

function rebuildPlayer(p: unknown, i: number): SC2.PlayerState {
  need(isObj(p), "player");
  need(p.id === `p${i}`, "player id");
  need(typeof p.nickname === "string" && p.nickname.length >= 1 && p.nickname.length <= 20, "player nickname");
  need(isBool(p.isBot), "isBot");
  need(p.botLevel === null || p.botLevel === "easy" || p.botLevel === "sneaky", "botLevel");
  need(typeof p.shipDesign === "string" && DESIGNS.has(p.shipDesign), "shipDesign");
  need(typeof p.colorScheme === "string" && COLORS.has(p.colorScheme), "colorScheme");
  need(p.ability === null || (typeof p.ability === "string" && ABILITIES.has(p.ability)), "ability");
  need(intIn(p.abilityUses, 0, 9) && intIn(p.position, 0, 100) && intIn(p.lostTurns, 0, 3), "player numbers");
  need(intIn(p.extraTurns, 0, 50) && intIn(p.sixSevenCount, 0, 255) && intIn(p.lastRollTotal, 0, 18), "player counters");
  need(isBool(p.shield) && isBool(p.spaceSuit) && isBool(p.gone), "player flags");
  return {
    id: p.id,
    nickname: p.nickname,
    isBot: p.isBot,
    botLevel: p.botLevel as SC2.PlayerState["botLevel"],
    shipDesign: p.shipDesign as SC2.PlayerState["shipDesign"],
    colorScheme: p.colorScheme as SC2.PlayerState["colorScheme"],
    ability: p.ability as SC2.PlayerState["ability"],
    abilityUses: p.abilityUses,
    position: p.position,
    lostTurns: p.lostTurns,
    extraTurns: p.extraTurns,
    shield: p.shield,
    spaceSuit: p.spaceSuit,
    sixSevenCount: p.sixSevenCount,
    lastRollTotal: p.lastRollTotal,
    gone: p.gone,
  };
}

function rebuildAwaiting(a: unknown, isId: (x: unknown) => x is string, idList: (x: unknown) => string[]): Awaiting {
  need(isObj(a) && typeof a.kind === "string" && AWAIT_KINDS.has(a.kind as Awaiting["kind"]), "awaiting kind");
  need(isId(a.playerId), "awaiting player");
  const playerId = a.playerId;
  const card = () => {
    need(intIn(a.card, 1, 41), "awaiting card");
    return a.card as number;
  };
  switch (a.kind as Awaiting["kind"]) {
    case "action":
      return { kind: "action", playerId };
    case "roll":
      return { kind: "roll", playerId, card: card() };
    case "choose_player": {
      const out: Awaiting = { kind: "choose_player", playerId, card: card(), eligible: idList(a.eligible) };
      if (a.destination !== undefined) {
        need(intIn(a.destination, 0, 99), "destination");
        out.destination = a.destination;
      }
      return out;
    }
    case "choose_players": {
      const eligible = idList(a.eligible);
      need(intIn(a.count, 1, eligible.length), "count");
      return { kind: "choose_players", playerId, card: card(), eligible, count: a.count as number };
    }
    case "choose_option": {
      need(Array.isArray(a.options) && a.options.length >= 1 && a.options.length <= 4, "options");
      const options = (a.options as unknown[]).map((o) => {
        need(o === "6" || o === "7" || o === "spread" || o === "focus", "option");
        return o as string;
      });
      const out: Awaiting = { kind: "choose_option", playerId, card: card(), options };
      if (a.targetId !== undefined) {
        need(isId(a.targetId), "option target");
        out.targetId = a.targetId;
      }
      return out;
    }
    case "reorder": {
      need(Array.isArray(a.peek) && a.peek.length >= 2 && a.peek.length <= 5 && a.peek.every((c) => intIn(c, 1, 41)), "peek");
      return { kind: "reorder", playerId, card: card(), peek: (a.peek as number[]).slice() };
    }
    case "shield": {
      need(typeof a.threat === "string" && THREATS.has(a.threat), "threat");
      need(a.by === null || isId(a.by), "shield by");
      need(a.defaultAnswer === "block" || a.defaultAnswer === "keep", "defaultAnswer");
      const out: Awaiting = {
        kind: "shield",
        playerId,
        threat: a.threat as SC2.ThreatKind,
        by: a.by as string | null,
        defaultAnswer: a.defaultAnswer,
      };
      if (a.card !== undefined) out.card = card();
      if (a.ability !== undefined) {
        need(typeof a.ability === "string" && ABILITIES.has(a.ability), "shield ability");
        out.ability = a.ability as SC2AbilityId;
      }
      if (a.amount !== undefined) {
        need(intIn(a.amount, -100, 100), "shield amount");
        out.amount = a.amount;
      }
      return out;
    }
  }
}

function rebuildStep(st: unknown, isId: (x: unknown) => x is string, idOrNull: (x: unknown) => string | null): Step {
  need(isObj(st) && typeof st.op === "string" && STEP_OPS.has(st.op as Step["op"]), "step op");
  const op = st.op as Step["op"];
  if (op === "end_step") {
    need(isBool(st.bonus), "end_step");
    return { op, bonus: st.bonus };
  }
  if (op === "resume_turn") return { op };
  need(isId(st.player), "step player");
  // Shared StepSource fields + the optional batch / shield answer.
  const src: { by: string | null; card?: number; ability?: SC2AbilityId; batch?: number; shield?: "block" | "keep" } = {
    by: idOrNull(st.by ?? null),
  };
  if (st.card !== undefined) {
    need(intIn(st.card, 1, 41), "step card");
    src.card = st.card;
  }
  if (st.ability !== undefined) {
    need(typeof st.ability === "string" && ABILITIES.has(st.ability), "step ability");
    src.ability = st.ability as SC2AbilityId;
  }
  if (st.batch !== undefined) {
    need(intIn(st.batch, 1, 1_000_000), "step batch");
    src.batch = st.batch;
  }
  if (st.shield !== undefined) {
    need(st.shield === "block" || st.shield === "keep", "step shield");
    src.shield = st.shield;
  }
  const player = st.player;
  switch (op) {
    case "move": {
      need(intIn(st.delta, -200, 200), "move delta");
      need(typeof st.reason === "string" && MOVE_REASONS.has(st.reason), "move reason");
      const out: Step = { op, player, delta: st.delta, reason: st.reason as SC2.MoveReason, ...src };
      if (st.viaDice !== undefined) {
        need(isBool(st.viaDice), "viaDice");
        out.viaDice = st.viaDice;
      }
      if (st.suit !== undefined) {
        need(isBool(st.suit), "suit");
        out.suit = st.suit;
      }
      return out;
    }
    case "teleport":
      need(intIn(st.dest, 0, 100), "teleport dest");
      return { op, player, dest: st.dest, ...src };
    case "lose_turns":
      need(intIn(st.amount, 1, 3), "lose_turns amount");
      return { op, player, amount: st.amount, ...src };
    case "swap":
      need(isId(st.target), "swap target");
      return { op, player, target: st.target, ...src };
    case "land":
      need(isBool(st.viaDice), "land viaDice");
      return { op, player, viaDice: st.viaDice, ...src };
    case "hole":
      return { op, player, ...src };
    case "bump":
      return { op, player, ...src };
  }
  throw new RejectSave("step");
}
