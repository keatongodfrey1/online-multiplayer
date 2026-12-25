/**
 * Space Chase (v2) rules engine. Pure + deterministic: every public function
 * takes a state and returns a NEW state (the input is never mutated) plus an
 * ordered list of events describing everything that happened, so the UI can
 * animate it beat by beat.
 *
 * Resolution model: a turn action (ROLL / DRAW / ability) is expanded into a
 * queue of small steps (move, teleport, land, black hole, bump, lose turns,
 * swap, end of turn). The queue runs until it is empty, the game ends, or a
 * step needs a decision from someone (`awaiting`). The Shield Generator is
 * the main reason for this: whenever a shield holder is about to be hit by a
 * blockable effect, the queue pauses and asks THAT player "block or keep?".
 * Because steps are plain data, a paused game still serializes.
 *
 * Rules source: GAME_DESIGN.md (Space-Chase repo). Rulings decided here are
 * listed in the comment above each piece.
 */
import {
  SC2_ABILITY_INFO,
  SC2_CARD_ID,
  SC2_CARD_INFO,
  SC2_CARD_KEYS,
  SC2_CLASSIC_BOARD,
  SC2_COLOR_INFO,
  SC2_DEFAULT_SETTINGS,
  SC2_FINISH,
  SC2_MAX_LOST_TURNS,
  SC2_MAX_PLAYERS,
  SC2_MAX_ROLLS_IN_A_ROW,
  SC2_MIN_PLAYERS,
  SC2_SEND_OR_GO_DESTINATION,
  SC2_SHIP_INFO,
  SC2_SURFER_DROP,
  SC2_TRACTOR_PULL,
  SC2_WARP_SWAP_RANGE,
  sc2CardKey,
  type SC2Settings,
} from "../constants.js";
import { cloneBoard, generateRandomBoard, holeAt, tubeAt } from "./board.js";
import { randInt, shuffleInPlace } from "./rng.js";
import type {
  Action,
  ApplyResult,
  Awaiting,
  GameConfig,
  GameEvent,
  GameState,
  PlayerId,
  PlayerState,
  Step,
  ThreatKind,
  TurnInfo,
  WinReason,
} from "./types.js";

export const ENGINE_VERSION = "sc2-1";

export class IllegalActionError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "IllegalActionError";
  }
}

type Ev = GameEvent[];

function clone<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T;
}

// ---------------------------------------------------------------------------
// Settings + config
// ---------------------------------------------------------------------------

/** Fill defaults and clamp every setting into its legal range. */
export function normalizeSettings(partial: Partial<SC2Settings> = {}): SC2Settings {
  const d = SC2_DEFAULT_SETTINGS;
  const out: SC2Settings = { ...d, disabledCards: [] };
  const tl = Number(partial.turnLimit);
  if (Number.isFinite(tl)) out.turnLimit = Math.min(50, Math.max(10, Math.round(tl / 5) * 5));
  if (partial.deckReshuffles === "unlimited") out.deckReshuffles = "unlimited";
  else if (partial.deckReshuffles !== undefined && Number.isFinite(Number(partial.deckReshuffles))) {
    out.deckReshuffles = Math.min(5, Math.max(0, Math.floor(Number(partial.deckReshuffles))));
  }
  if (typeof partial.abilitiesOn === "boolean") out.abilitiesOn = partial.abilitiesOn;
  if (typeof partial.duplicateAbilities === "boolean") out.duplicateAbilities = partial.duplicateAbilities;
  if (typeof partial.doublesRollAgain === "boolean") out.doublesRollAgain = partial.doublesRollAgain;
  if (partial.boardLayout === "classic" || partial.boardLayout === "random") out.boardLayout = partial.boardLayout;
  if (Array.isArray(partial.disabledCards)) {
    const ids = new Set<number>();
    for (const x of partial.disabledCards) if (Number.isInteger(x) && x >= 1 && x <= 41) ids.add(x);
    out.disabledCards = [...ids].sort((a, b) => a - b);
  }
  if ([0, 10, 20, 30, 45, 60].includes(Number(partial.choiceTimerSeconds))) out.choiceTimerSeconds = Number(partial.choiceTimerSeconds);
  if (partial.gameSpeed === "normal" || partial.gameSpeed === "fast" || partial.gameSpeed === "turbo") out.gameSpeed = partial.gameSpeed;
  return out;
}

/** Problems with a game config (empty = valid). */
export function validateConfig(config: GameConfig): string[] {
  const errs: string[] = [];
  const ps = config.players ?? [];
  if (ps.length < SC2_MIN_PLAYERS || ps.length > SC2_MAX_PLAYERS) errs.push(`need ${SC2_MIN_PLAYERS}-${SC2_MAX_PLAYERS} players, got ${ps.length}`);
  const settings = normalizeSettings(config.settings);
  const ids = new Set<string>();
  const colors = new Set<string>();
  const abilities = new Set<string>();
  for (const p of ps) {
    if (!p.id) errs.push("player with empty id");
    if (ids.has(p.id)) errs.push(`duplicate player id ${p.id}`);
    ids.add(p.id);
    if (!(p.shipDesign in SC2_SHIP_INFO)) errs.push(`unknown ship ${p.shipDesign}`);
    if (!(p.colorScheme in SC2_COLOR_INFO)) errs.push(`unknown color scheme ${p.colorScheme}`);
    if (colors.has(p.colorScheme)) errs.push(`color scheme ${p.colorScheme} taken twice`);
    colors.add(p.colorScheme);
    if (settings.abilitiesOn && p.ability !== null) {
      if (!(p.ability in SC2_ABILITY_INFO)) errs.push(`unknown ability ${p.ability}`);
      if (!settings.duplicateAbilities && abilities.has(p.ability)) errs.push(`ability ${p.ability} taken twice`);
      abilities.add(p.ability);
    }
    if (p.isBot && p.botLevel !== undefined && p.botLevel !== "easy" && p.botLevel !== "sneaky") errs.push(`bad bot level ${String(p.botLevel)}`);
  }
  return errs;
}

/** The full deck for these settings: one of each card, two 6-7s, minus disabled cards. */
export function buildDeck(disabledCards: readonly number[] = []): number[] {
  const off = new Set(disabledCards);
  const deck: number[] = [];
  for (const k of SC2_CARD_KEYS) {
    const info = SC2_CARD_INFO[k];
    if (off.has(info.id)) continue;
    for (let c = 0; c < info.copies; c++) deck.push(info.id);
  }
  return deck;
}

export function createGame(config: GameConfig, seed: number): GameState {
  const errs = validateConfig(config);
  if (errs.length) throw new Error(`invalid Space Chase config: ${errs.join("; ")}`);
  const settings = normalizeSettings(config.settings);
  const s: GameState = {
    engineVersion: ENGINE_VERSION,
    seed: seed >>> 0,
    rngState: seed >>> 0,
    forcedDice: [],
    settings,
    board: cloneBoard(SC2_CLASSIC_BOARD),
    players: config.players.map((p) => {
      const ability = settings.abilitiesOn ? p.ability : null;
      return {
        id: p.id,
        nickname: p.nickname,
        isBot: !!p.isBot,
        botLevel: p.isBot ? (p.botLevel ?? "easy") : null,
        shipDesign: p.shipDesign,
        colorScheme: p.colorScheme,
        ability,
        abilityUses: ability ? (SC2_ABILITY_INFO[ability].uses ?? 0) : 0,
        position: 0,
        lostTurns: 0,
        extraTurns: 0,
        shield: false,
        spaceSuit: false,
        sixSevenCount: 0,
        lastRollTotal: 0,
        gone: false,
      };
    }),
    phase: "rolloff",
    rolloff: { pending: config.players.map((p) => p.id), rolls: Object.fromEntries(config.players.map((p) => [p.id, [] as number[]])) },
    turnOrder: [],
    currentIdx: 0,
    round: 0,
    turnNumber: 0,
    turn: null,
    deck: [],
    discard: [],
    reshufflesUsed: 0,
    deckEmpty: false,
    awaiting: null,
    queue: [],
    nextBatch: 1,
    winner: null,
    winReason: null,
  };
  if (settings.boardLayout === "random") s.board = generateRandomBoard(s);
  s.deck = buildDeck(settings.disabledCards);
  shuffleInPlace(s, s.deck);
  return s;
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

export function getPlayer(s: GameState, id: PlayerId): PlayerState {
  const p = s.players.find((x) => x.id === id);
  if (!p) throw new Error(`no player ${id}`);
  return p;
}
function findPlayer(s: GameState, id: PlayerId): PlayerState | undefined {
  return s.players.find((x) => x.id === id);
}
function livePlayers(s: GameState): PlayerState[] {
  return s.players.filter((p) => !p.gone);
}

/** Live player ids in turn order, starting with `start` (falls back to seat order before the roll-off). */
export function orderFrom(s: GameState, start: PlayerId): PlayerId[] {
  const base = s.turnOrder.length ? s.turnOrder : s.players.map((p) => p.id);
  const i = Math.max(0, base.indexOf(start));
  const out: PlayerId[] = [];
  for (let k = 0; k < base.length; k++) {
    const id = base[(i + k) % base.length]!;
    const p = findPlayer(s, id);
    if (p && !p.gone) out.push(id);
  }
  return out;
}

function rollDie(s: GameState): number {
  const f = s.forcedDice.shift();
  if (f !== undefined) return f;
  return 1 + randInt(s, 6);
}

export function currentPlayerId(s: GameState): PlayerId | null {
  return s.turn?.playerId ?? null;
}

/** Players sorted best-first: the winner (if any), then by position, then turn order. Gone players last. */
export function standings(s: GameState): PlayerId[] {
  const orderIdx = (id: PlayerId) => {
    const i = s.turnOrder.indexOf(id);
    return i < 0 ? 99 : i;
  };
  const sorted = s.players.slice().sort((a, b) => {
    if (a.gone !== b.gone) return a.gone ? 1 : -1;
    if (s.winner) {
      if (a.id === s.winner) return -1;
      if (b.id === s.winner) return 1;
    }
    if (b.position !== a.position) return b.position - a.position;
    return orderIdx(a.id) - orderIdx(b.id);
  });
  return sorted.map((p) => p.id);
}

function reshufflesLeft(s: GameState): number | "unlimited" {
  const r = s.settings.deckReshuffles;
  return r === "unlimited" ? "unlimited" : Math.max(0, r - s.reshufflesUsed);
}

/** When the deck runs out: reshuffle the discard if allowed, else mark the deck empty (dice only). */
function refillIfEmpty(s: GameState, ev: Ev): void {
  if (s.deck.length > 0) return;
  const left = reshufflesLeft(s);
  if (left === "unlimited" || left > 0) {
    if (s.discard.length === 0) return; // only kept cards are out; nothing to shuffle yet
    s.deck = s.discard;
    s.discard = [];
    shuffleInPlace(s, s.deck);
    s.reshufflesUsed++;
    ev.push({ type: "DECK_RESHUFFLED", reshufflesUsed: s.reshufflesUsed, reshufflesLeft: reshufflesLeft(s), deckSize: s.deck.length });
    return;
  }
  if (!s.deckEmpty) {
    s.deckEmpty = true;
    ev.push({ type: "DECK_EMPTY" });
  }
}

/** A kept card (Shield / Suit) is used up: back to the discard pile. */
function useKeptCard(s: GameState, p: PlayerState, card: number, ev: Ev): void {
  if (card === SC2_CARD_ID.SHIELD_GENERATOR) p.shield = false;
  else p.spaceSuit = false;
  s.discard.push(card);
  ev.push({ type: "KEPT_CARD_USED", player: p.id, card });
  refillIfEmpty(s, ev);
}

function setAwaiting(s: GameState, aw: Awaiting, ev: Ev): void {
  s.awaiting = aw;
  if (aw.kind !== "action") {
    const card = "card" in aw ? aw.card : undefined;
    ev.push(card !== undefined ? { type: "PROMPT", player: aw.playerId, prompt: aw.kind, card } : { type: "PROMPT", player: aw.playerId, prompt: aw.kind });
  }
}

// ---------------------------------------------------------------------------
// Game end
// ---------------------------------------------------------------------------

function endGame(s: GameState, winner: PlayerId | null, reason: WinReason, ev: Ev): void {
  s.phase = "over";
  s.winner = winner;
  s.winReason = reason;
  s.awaiting = null;
  s.queue = [];
  ev.push({ type: "GAME_OVER", winner, reason, standings: standings(s) });
}

/** Turn limit reached: farthest ship wins; tied leaders roll off (2 dice, re-roll ties). */
function endByTurnLimit(s: GameState, ev: Ev): void {
  const live = livePlayers(s);
  const best = Math.max(...live.map((p) => p.position));
  let contenders = orderFrom(s, s.turnOrder[0] ?? live[0]!.id).filter((id) => getPlayer(s, id).position === best);
  if (contenders.length > 1) {
    ev.push({ type: "TIEBREAK_START", players: contenders.slice(), position: best });
    for (let guard = 0; contenders.length > 1 && guard < 1000; guard++) {
      const totals = new Map<PlayerId, number>();
      for (const id of contenders) {
        const dice = [rollDie(s), rollDie(s)];
        const total = dice[0]! + dice[1]!;
        totals.set(id, total);
        ev.push({ type: "DICE", player: id, dice, total, doubles: dice[0] === dice[1], purpose: "tiebreak", afterburner: false });
      }
      const top = Math.max(...totals.values());
      contenders = contenders.filter((id) => totals.get(id) === top);
    }
  }
  endGame(s, contenders[0]!, "turn_limit", ev);
}

// ---------------------------------------------------------------------------
// Turn flow
// ---------------------------------------------------------------------------

function startRound(s: GameState, ev: Ev): void {
  ev.push({ type: "ROUND_START", round: s.round, turnLimit: s.settings.turnLimit });
  if (s.round === s.settings.turnLimit) ev.push({ type: "FINAL_ROUND", round: s.round });
}

function beginTurn(s: GameState, id: PlayerId, kind: TurnInfo["kind"], doublesStreak: number, ev: Ev): void {
  s.turn = { playerId: id, kind, doublesStreak, abilityUsed: false };
  s.turnNumber++;
  s.awaiting = { kind: "action", playerId: id };
  ev.push({ type: "TURN_START", player: id, kind, round: s.round });
}

/**
 * Pass the turn to the next player in the rotation. Wrapping past the end of
 * the turn order completes a round (the turn limit is checked there). A
 * player with lost turns has one removed and is skipped (that counts as
 * their turn for the round).
 */
function advanceToNext(s: GameState, ev: Ev): void {
  const n = s.turnOrder.length;
  let idx = s.currentIdx;
  for (let guard = 0; guard < 10000; guard++) {
    idx++;
    if (idx >= n) {
      idx = 0;
      if (s.round >= s.settings.turnLimit) {
        s.turn = null;
        endByTurnLimit(s, ev);
        return;
      }
      s.round++;
      startRound(s, ev);
    }
    const p = getPlayer(s, s.turnOrder[idx]!);
    if (p.gone) continue;
    s.currentIdx = idx;
    if (p.lostTurns > 0) {
      p.lostTurns--;
      ev.push({ type: "TURN_SKIPPED", player: p.id, lostTurnsLeft: p.lostTurns });
      continue;
    }
    beginTurn(s, p.id, "normal", 0, ev);
    return;
  }
  throw new Error("advanceToNext: no player can take a turn");
}

/**
 * End of a roll/draw. Doubles bonus first (same player, streak kept), then
 * card extra turns, then the next player. Ruling: extra turns are taken right
 * away; lost turns only skip turns in the normal rotation.
 */
function endStep(s: GameState, bonus: boolean, ev: Ev): void {
  const t = s.turn;
  if (!t) return advanceToNext(s, ev);
  const p = getPlayer(s, t.playerId);
  if (p.gone) return advanceToNext(s, ev);
  if (bonus) return beginTurn(s, p.id, "doubles", t.doublesStreak, ev);
  if (p.extraTurns > 0) {
    p.extraTurns--;
    return beginTurn(s, p.id, "extra", 0, ev);
  }
  advanceToNext(s, ev);
}

// ---------------------------------------------------------------------------
// Roll-off ("Who goes first?")
// ---------------------------------------------------------------------------

function resolveRolloff(s: GameState, ev: Ev): void {
  const ids = livePlayers(s).map((p) => p.id);
  const cmp = (a: PlayerId, b: PlayerId): number => {
    const ra = s.rolloff.rolls[a] ?? [];
    const rb = s.rolloff.rolls[b] ?? [];
    for (let i = 0; i < Math.max(ra.length, rb.length); i++) {
      const x = ra[i] ?? -1;
      const y = rb[i] ?? -1;
      if (x !== y) return y - x;
    }
    return 0;
  };
  const sorted = ids.slice().sort(cmp);
  const ties: PlayerId[][] = [];
  for (let i = 0; i < sorted.length; ) {
    let j = i + 1;
    while (j < sorted.length && cmp(sorted[i]!, sorted[j]!) === 0) j++;
    if (j - i > 1) ties.push(sorted.slice(i, j));
    i = j;
  }
  if (ties.length) {
    for (const g of ties) {
      const r = s.rolloff.rolls[g[0]!]!;
      ev.push({ type: "ROLLOFF_TIE", players: g, total: r[r.length - 1]! });
    }
    s.rolloff.pending = ties.flat();
    return;
  }
  s.rolloff.pending = [];
  s.turnOrder = sorted;
  ev.push({ type: "TURN_ORDER", order: sorted.slice() });
  s.phase = "playing";
  s.round = 1;
  s.currentIdx = 0;
  startRound(s, ev);
  beginTurn(s, sorted[0]!, "normal", 0, ev);
}

// ---------------------------------------------------------------------------
// The step queue
// ---------------------------------------------------------------------------

type BlockableStep = Extract<Step, { op: "move" | "teleport" | "lose_turns" | "swap" | "hole" }>;

function isBlockable(step: Step): step is BlockableStep {
  return step.op === "move" || step.op === "teleport" || step.op === "lose_turns" || step.op === "swap" || step.op === "hole";
}

function victimOf(step: BlockableStep): PlayerId {
  return step.op === "swap" ? step.target : step.player;
}

function threatOf(step: BlockableStep): ThreatKind {
  switch (step.op) {
    case "move":
      return "move";
    case "teleport":
      return "teleport";
    case "lose_turns":
      return "lose_turns";
    case "swap":
      return "swap";
    case "hole":
      return "black_hole";
  }
}

/**
 * Does this step need to ask its victim "block with Shield?" first?
 * Blockable: an effect caused by ANOTHER player that would move you back,
 * send you somewhere, make you lose turns or swap you (cards + Tractor Beam,
 * Warp Swap, EMP), or landing on a black hole (from any cause). Self-inflicted
 * effects are never blockable. No prompt when the effect would do nothing.
 */
function needsShieldPrompt(s: GameState, step: BlockableStep): boolean {
  if (step.shield !== undefined) return false;
  const victim = findPlayer(s, victimOf(step));
  if (!victim || victim.gone || !victim.shield) return false;
  if (step.op === "hole") return true;
  if (step.by === victim.id) return false;
  switch (step.op) {
    case "move":
      return step.delta < 0 && victim.position > 0;
    case "teleport":
      return step.dest !== victim.position;
    case "lose_turns":
      return victim.lostTurns < SC2_MAX_LOST_TURNS;
    case "swap": {
      const a = findPlayer(s, step.player);
      return !!a && a.position !== victim.position;
    }
  }
}

/** The step (this one, or for a batch the first member in turn order) still waiting on a shield answer. */
function pendingShieldStep(s: GameState, step: Step): BlockableStep | null {
  if (!isBlockable(step)) return null;
  const members: BlockableStep[] =
    step.batch !== undefined ? s.queue.filter((q): q is BlockableStep => isBlockable(q) && q.batch === step.batch) : [step];
  for (const m of members) if (needsShieldPrompt(s, m)) return m;
  return null;
}

function run(s: GameState, ev: Ev): void {
  for (let guard = 0; s.phase === "playing" && !s.awaiting && s.queue.length > 0; guard++) {
    if (guard > 10000) throw new Error("step queue did not settle");
    const step = s.queue[0]!;
    const ask = pendingShieldStep(s, step);
    if (ask) {
      const victim = victimOf(ask);
      const aw: Awaiting = { kind: "shield", playerId: victim, threat: threatOf(ask), by: ask.by, defaultAnswer: "keep" };
      if (ask.card !== undefined) aw.card = ask.card;
      if (ask.ability !== undefined) aw.ability = ask.ability;
      if (ask.op === "move") aw.amount = -ask.delta;
      else if (ask.op === "lose_turns") aw.amount = ask.amount;
      else if (ask.op === "teleport") aw.amount = ask.dest;
      setAwaiting(s, aw, ev);
      return;
    }
    s.queue.shift();
    execStep(s, step, ev);
  }
}

function block(s: GameState, step: BlockableStep, ev: Ev): void {
  const victim = getPlayer(s, victimOf(step));
  const e: GameEvent = { type: "BLOCK", player: victim.id, threat: threatOf(step), by: step.by };
  if (step.card !== undefined) e.card = step.card;
  if (step.ability !== undefined) e.ability = step.ability;
  ev.push(e);
  useKeptCard(s, victim, SC2_CARD_ID.SHIELD_GENERATOR, ev);
}

function moveEvent(p: PlayerState, from: number, step: { by: PlayerId | null; card?: number; ability?: SC2AbilityLike }, reason: Extract<GameEvent, { type: "MOVE" }>["reason"]): GameEvent {
  const e: Extract<GameEvent, { type: "MOVE" }> = { type: "MOVE", player: p.id, from, to: p.position, reason, by: step.by };
  if (step.card !== undefined) e.card = step.card;
  if (step.ability !== undefined) e.ability = step.ability;
  return e;
}
type SC2AbilityLike = NonNullable<PlayerState["ability"]>;

function execStep(s: GameState, step: Step, ev: Ev): void {
  switch (step.op) {
    case "move": {
      if (step.shield === "block") return block(s, step, ev);
      const p = findPlayer(s, step.player);
      if (!p || p.gone) return;
      let delta = step.delta;
      // The suit is only used up by a move that actually happens (not "back 3" while at START).
      if (step.suit && p.spaceSuit && delta !== 0 && !(delta < 0 && p.position === 0)) {
        ev.push({ type: "SUIT_DOUBLED", player: p.id, base: delta, doubled: delta * 2 });
        delta *= 2;
        useKeptCard(s, p, SC2_CARD_ID.SPACE_SUIT, ev);
      }
      const from = p.position;
      const to = Math.min(SC2_FINISH, Math.max(0, from + delta));
      if (to === from) {
        // Say so instead of doing nothing in silence. An "everyone goes back" card
        // speaks up only when it moved nobody at all.
        if (delta < 0 && from <= 0 && step.card !== undefined) {
          if (step.batch === undefined) ev.push(noEffect(p.id, step.card, "on_start"));
          else if (!s.queue.some((q) => "batch" in q && q.batch === step.batch) && !ev.some((e) => e.type === "MOVE" || e.type === "BLOCK")) {
            ev.push(noEffect(p.id, step.card, "all_on_start"));
          }
        }
        return;
      }
      p.position = to;
      ev.push(moveEvent(p, from, step, step.reason));
      if (to >= SC2_FINISH) return endGame(s, p.id, "finish", ev);
      if (to > 0) s.queue.unshift(landStep(step, !!step.viaDice));
      return;
    }
    case "teleport": {
      if (step.shield === "block") return block(s, step, ev);
      const p = findPlayer(s, step.player);
      if (!p || p.gone) return;
      const from = p.position;
      const to = Math.min(SC2_FINISH, Math.max(0, step.dest));
      if (to === from) {
        const e: GameEvent = { type: "NO_EFFECT", player: p.id, reason: to <= 0 ? "on_start" : `already on space ${to}` };
        if (step.card !== undefined) e.card = step.card;
        ev.push(e);
        return;
      }
      p.position = to;
      ev.push(moveEvent(p, from, step, "teleport"));
      if (to >= SC2_FINISH) return endGame(s, p.id, "finish", ev);
      if (to > 0) s.queue.unshift(landStep(step, false));
      return;
    }
    case "lose_turns": {
      if (step.shield === "block") return block(s, step, ev);
      const p = findPlayer(s, step.player);
      if (!p || p.gone) return;
      const before = p.lostTurns;
      p.lostTurns = Math.min(SC2_MAX_LOST_TURNS, before + step.amount);
      const e: GameEvent = { type: "LOSE_TURNS", player: p.id, amount: p.lostTurns - before, total: p.lostTurns, by: step.by };
      if (step.card !== undefined) e.card = step.card;
      if (step.ability !== undefined) e.ability = step.ability;
      ev.push(e);
      return;
    }
    case "swap": {
      if (step.shield === "block") return block(s, step, ev);
      const a = findPlayer(s, step.player);
      const b = findPlayer(s, step.target);
      if (!a || !b || a.gone || b.gone) return;
      if (a.position === b.position) {
        // Only possible on Start: nothing to swap, so no big scene.
        if (step.card !== undefined) ev.push(noEffect(a.id, step.card, "both_on_start"));
        return;
      }
      const e: GameEvent = { type: "SWAP", player: a.id, target: b.id, playerFrom: a.position, targetFrom: b.position };
      if (step.card !== undefined) e.card = step.card;
      if (step.ability !== undefined) e.ability = step.ability;
      const tmp = a.position;
      a.position = b.position;
      b.position = tmp;
      ev.push(e);
      // Swaps never bump and never trigger tubes / black holes.
      return;
    }
    case "land": {
      const p = findPlayer(s, step.player);
      if (!p || p.gone || p.position <= 0 || p.position >= SC2_FINISH) return;
      const src = { by: step.by, card: step.card, ability: step.ability };
      // Tube Rider: a dice move that stops 1-2 spaces short of a tube slides into it.
      if (step.viaDice && s.settings.abilitiesOn && p.ability === "tube_rider" && !tubeAt(s.board, p.position) && !holeAt(s.board, p.position)) {
        for (const k of [1, 2]) {
          if (tubeAt(s.board, p.position + k)) {
            const from = p.position;
            p.position += k;
            ev.push({ type: "ABILITY", player: p.id, ability: "tube_rider", usesLeft: 0 });
            ev.push(moveEvent(p, from, { by: p.id, ability: "tube_rider" }, "tube_rider"));
            break;
          }
        }
      }
      const tube = tubeAt(s.board, p.position);
      if (tube) {
        const from = p.position;
        p.position = tube.to;
        ev.push(moveEvent(p, from, src, "tube"));
        s.queue.unshift({ op: "bump", player: p.id, by: step.by });
        return;
      }
      if (holeAt(s.board, p.position)) {
        const h: Step = { op: "hole", player: p.id, by: step.by };
        if (step.card !== undefined) h.card = step.card;
        s.queue.unshift(h);
        return;
      }
      s.queue.unshift({ op: "bump", player: p.id, by: step.by });
      return;
    }
    case "hole": {
      const p = findPlayer(s, step.player);
      if (!p || p.gone) return;
      if (step.shield === "block") {
        block(s, step, ev);
        s.queue.unshift({ op: "bump", player: p.id, by: step.by });
        return;
      }
      const h = holeAt(s.board, p.position);
      if (!h) {
        s.queue.unshift({ op: "bump", player: p.id, by: step.by });
        return;
      }
      const from = p.position;
      const surfer = s.settings.abilitiesOn && p.ability === "black_hole_surfer";
      p.position = surfer ? Math.max(0, from - SC2_SURFER_DROP) : h.to;
      if (surfer) ev.push({ type: "ABILITY", player: p.id, ability: "black_hole_surfer", usesLeft: 0 });
      ev.push(moveEvent(p, from, { by: step.by, card: step.card }, surfer ? "black_hole_surfer" : "black_hole"));
      if (p.position > 0) s.queue.unshift({ op: "bump", player: p.id, by: step.by });
      return;
    }
    case "bump": {
      const p = findPlayer(s, step.player);
      if (!p || p.gone || p.position <= 0 || p.position >= SC2_FINISH) return;
      for (const o of s.players) {
        if (o.id === p.id || o.gone || o.position !== p.position) continue;
        const from = o.position;
        o.position = 0;
        ev.push({ type: "BUMP", player: o.id, by: p.id, from });
      }
      return;
    }
    case "end_step":
      return endStep(s, step.bonus, ev);
    case "resume_turn": {
      const t = s.turn;
      if (!t || getPlayer(s, t.playerId).gone) return advanceToNext(s, ev);
      s.awaiting = { kind: "action", playerId: t.playerId };
      return;
    }
  }
}

function landStep(src: { player: PlayerId; by: PlayerId | null; card?: number; ability?: SC2AbilityLike }, viaDice: boolean): Step {
  const st: Step = { op: "land", player: src.player, viaDice, by: src.by };
  if (src.card !== undefined) st.card = src.card;
  if (src.ability !== undefined) st.ability = src.ability;
  return st;
}

// ---------------------------------------------------------------------------
// Dice
// ---------------------------------------------------------------------------

/**
 * A normal roll (turn action, or the "...then roll" after a Shield / Suit /
 * Satellite card). Afterburner adds a 3rd die; doubles are judged on the two
 * normal dice only. The 3rd doubles in a row still moves but ends the turn.
 */
function doRoll(s: GameState, id: PlayerId, afterburner: boolean, ev: Ev): void {
  const p = getPlayer(s, id);
  const dice = [rollDie(s), rollDie(s)];
  if (afterburner) {
    p.abilityUses--;
    ev.push({ type: "ABILITY", player: id, ability: "afterburner", usesLeft: p.abilityUses });
    dice.push(rollDie(s));
  }
  const doubles = dice[0] === dice[1];
  const total = dice.reduce((a, b) => a + b, 0);
  ev.push({ type: "DICE", player: id, dice, total, doubles, purpose: "move", afterburner });
  p.lastRollTotal = total;
  let bonus = false;
  if (doubles && s.settings.doublesRollAgain && s.turn) {
    s.turn.doublesStreak++;
    bonus = s.turn.doublesStreak < SC2_MAX_ROLLS_IN_A_ROW;
    ev.push({ type: "DOUBLES", player: id, streak: s.turn.doublesStreak, bonusTurn: bonus });
  }
  s.queue.push({ op: "move", player: id, delta: total, reason: "dice", viaDice: true, by: id }, { op: "end_step", bonus });
}

// ---------------------------------------------------------------------------
// Cards
// ---------------------------------------------------------------------------

function drawCard(s: GameState, id: PlayerId, ev: Ev): void {
  const p = getPlayer(s, id);
  const card = s.deck.pop()!;
  const key = sc2CardKey(card);
  ev.push({ type: "CARD_DRAWN", player: id, card, key, name: SC2_CARD_INFO[key].name });
  if (card === SC2_CARD_ID.SHIELD_GENERATOR) {
    p.shield = true;
    ev.push({ type: "CARD_KEPT", player: id, card });
  } else if (card === SC2_CARD_ID.SPACE_SUIT) {
    p.spaceSuit = true;
    ev.push({ type: "CARD_KEPT", player: id, card });
  } else {
    s.discard.push(card);
  }
  refillIfEmpty(s, ev);
  resolveCard(s, id, card, ev);
}

function noEffect(id: PlayerId, card: number, reason: string): GameEvent {
  return { type: "NO_EFFECT", player: id, card, reason };
}

function resolveCard(s: GameState, id: PlayerId, card: number, ev: Ev): void {
  const key = sc2CardKey(card);
  const me = getPlayer(s, id);
  const q = s.queue;
  const live = orderFrom(s, id);
  const others = live.filter((x) => x !== id);
  const selfMove = (delta: number) => q.push({ op: "move", player: id, delta, reason: "card", by: id, card, suit: true });
  const everyone = (deltaFor: (pid: PlayerId) => number, who: PlayerId[]) => {
    const batch = s.nextBatch++;
    for (const pid of who) q.push({ op: "move", player: pid, delta: deltaFor(pid), reason: "card", by: id, card, suit: pid === id, batch });
  };
  const prompt = (aw: Awaiting) => setAwaiting(s, aw, ev);

  switch (key) {
    case "the_moon":
    case "space_dragon":
      selfMove(5);
      break;
    case "space_credit":
      selfMove(20);
      break;
    case "earth":
      selfMove(10);
      break;
    case "robotic_planet": {
      const dice = [rollDie(s), rollDie(s)];
      const total = dice[0]! + dice[1]!;
      ev.push({ type: "DICE", player: id, dice, total, doubles: dice[0] === dice[1], purpose: "robotic_planet", afterburner: false });
      selfMove(total * 2); // no doubles bonus for this roll
      break;
    }
    case "cosmic_chaos":
      everyone(() => 7, live);
      break;
    case "tidal_wave":
      everyone(() => 3, live);
      break;
    case "rover":
      everyone((pid) => (pid === id ? 7 : 5), live);
      break;
    case "cosmic_thunder": {
      const top = Math.max(...live.map((pid) => getPlayer(s, pid).position));
      if (top <= 0) {
        ev.push(noEffect(id, card, "nobody is on the board yet"));
        break;
      }
      everyone(() => -5, live.filter((pid) => getPlayer(s, pid).position === top));
      break;
    }
    case "asteroid":
      selfMove(-3);
      break;
    case "alien_fireball":
      selfMove(-7);
      break;
    case "alien_space_craft":
      selfMove(-20);
      break;
    case "time_bomb":
      q.push({ op: "teleport", player: id, dest: 0, by: id, card });
      break;
    case "meteor_shower":
      everyone(() => -5, live);
      break;
    case "solar_flare": {
      const ahead = live.filter((pid) => getPlayer(s, pid).position > me.position);
      if (!ahead.length) {
        ev.push(noEffect(id, card, "nobody is ahead of you"));
        break;
      }
      everyone(() => -5, ahead);
      break;
    }
    case "nuclear_bomb":
    case "blaster":
    case "alien_pirate":
    case "fighter_jet":
    case "ion_space_bomb":
      return prompt({ kind: "choose_player", playerId: id, card, eligible: live });
    case "black_hole":
    case "worm_hole":
      return prompt({ kind: "choose_player", playerId: id, card, eligible: others });
    case "space_kraken":
      return prompt({ kind: "choose_option", playerId: id, card, options: ["spread", "focus"] });
    case "white_hole":
    case "cosmic_space_spear":
    case "space_dice":
    case "space_permit":
    case "apollo_11":
    case "shooting_star":
    case "ufo":
      return prompt({ kind: "choose_player", playerId: id, card, eligible: live, destination: SC2_SEND_OR_GO_DESTINATION[key]! });
    case "time_travel": {
      const die = rollDie(s);
      ev.push({ type: "DICE", player: id, dice: [die], total: die, doubles: false, purpose: "time_travel", afterburner: false });
      q.push({ op: "teleport", player: id, dest: die % 2 === 1 ? 20 : 80, by: id, card });
      break;
    }
    case "six_seven":
      me.sixSevenCount++;
      if (me.sixSevenCount === 2) {
        q.push({ op: "teleport", player: id, dest: 67, by: id, card });
        break;
      }
      return prompt({ kind: "choose_player", playerId: id, card, eligible: live });
    case "light_speed":
    case "nebula": {
      const n = key === "light_speed" ? 2 : 1;
      me.extraTurns += n;
      ev.push({ type: "EXTRA_TURNS", player: id, amount: n, total: me.extraTurns });
      break;
    }
    case "time_loop":
      if (me.lastRollTotal > 0) selfMove(me.lastRollTotal);
      else ev.push(noEffect(id, card, "no roll to repeat yet"));
      break;
    case "rocket": {
      const ahead = others.map((pid) => getPlayer(s, pid)).filter((o) => o.position > me.position);
      if (!ahead.length) selfMove(5);
      else q.push({ op: "teleport", player: id, dest: Math.min(...ahead.map((o) => o.position)) + 1, by: id, card });
      break;
    }
    case "space_gun":
      q.push({ op: "lose_turns", player: id, amount: 2, by: id, card });
      break;
    case "alien_space_army":
      q.push({ op: "lose_turns", player: id, amount: 3, by: id, card });
      break;
    case "shield_generator":
    case "space_suit":
      return prompt({ kind: "roll", playerId: id, card });
    case "satellite": {
      const n = Math.min(5, s.deck.length);
      if (n >= 2) return prompt({ kind: "reorder", playerId: id, card, peek: s.deck.slice(-n).reverse() });
      ev.push(noEffect(id, card, n === 0 ? "the deck is empty" : "only one card left to look at"));
      return prompt({ kind: "roll", playerId: id, card });
    }
  }
  q.push({ op: "end_step", bonus: false });
}

/** A card's chosen-player answer. */
function resolveChosenPlayer(s: GameState, id: PlayerId, card: number, target: PlayerId, ev: Ev): void {
  const key = sc2CardKey(card);
  const q = s.queue;
  ev.push({ type: "CHOICE", player: id, card, choice: target === id ? "self" : "other", target });
  switch (key) {
    case "nuclear_bomb":
      q.push({ op: "teleport", player: target, dest: 0, by: id, card });
      break;
    case "blaster":
    case "alien_pirate":
    case "black_hole": {
      const n = key === "blaster" ? 3 : key === "alien_pirate" ? 10 : 15;
      q.push({ op: "move", player: target, delta: -n, reason: "card", by: id, card, suit: target === id });
      break;
    }
    case "fighter_jet":
      // Owner ruling: a Shield block only protects the target; the attacker still goes forward 3.
      q.push({ op: "move", player: target, delta: -3, reason: "card", by: id, card, suit: target === id });
      q.push({ op: "move", player: id, delta: 3, reason: "card", by: id, card, suit: true });
      break;
    case "ion_space_bomb":
      q.push({ op: "lose_turns", player: target, amount: 1, by: id, card });
      break;
    case "space_kraken":
      q.push({ op: "lose_turns", player: target, amount: 3, by: id, card });
      break;
    case "worm_hole":
      q.push({ op: "swap", player: id, target, by: id, card });
      break;
    case "six_seven":
      setAwaiting(s, { kind: "choose_option", playerId: id, card, options: ["6", "7"], targetId: target }, ev);
      return;
    default: {
      const dest = SC2_SEND_OR_GO_DESTINATION[key];
      if (dest === undefined) throw new Error(`card ${key} has no player choice`);
      q.push({ op: "teleport", player: target, dest, by: id, card });
    }
  }
  q.push({ op: "end_step", bonus: false });
}

// ---------------------------------------------------------------------------
// Validation + legal actions
// ---------------------------------------------------------------------------

function abilityReady(s: GameState, p: PlayerState, ability: SC2AbilityLike): boolean {
  return s.settings.abilitiesOn && p.ability === ability && p.abilityUses > 0;
}

function warpTargets(s: GameState, me: PlayerState): PlayerId[] {
  return orderFrom(s, me.id).filter((pid) => {
    if (pid === me.id) return false;
    const d = getPlayer(s, pid).position - me.position;
    return d >= 1 && d <= SC2_WARP_SWAP_RANGE;
  });
}
function tractorTargets(s: GameState, me: PlayerState): PlayerId[] {
  return orderFrom(s, me.id).filter((pid) => pid !== me.id && getPlayer(s, pid).position > 0);
}

/** Why `action` is illegal, or null when it is legal. */
export function whyIllegal(s: GameState, a: Action): string | null {
  if (s.phase === "over") return "the game is over";
  const p = findPlayer(s, a.playerId);
  if (!p) return "unknown player";
  if (p.gone) return "player has left";
  if (a.type === "ROLLOFF") {
    if (s.phase !== "rolloff") return "not in the roll-off";
    return s.rolloff.pending.includes(p.id) ? null : "you have already rolled";
  }
  if (s.phase !== "playing") return "the game has not started";
  const aw = s.awaiting;
  if (!aw || aw.playerId !== p.id) return "not your decision";
  switch (a.type) {
    case "ROLL":
      if (aw.kind !== "action" && aw.kind !== "roll") return "you can't roll now";
      if (a.afterburner && !abilityReady(s, p, "afterburner")) return "no Afterburner available";
      return null;
    case "DRAW":
      if (aw.kind !== "action") return "you can't draw now";
      return s.deck.length > 0 ? null : "the deck is empty";
    case "ABILITY": {
      if (aw.kind !== "action") return "abilities are used at the start of your turn";
      if (s.turn?.abilityUsed) return "ability already used this turn";
      if (a.ability !== "tractor_beam" && a.ability !== "warp_swap" && a.ability !== "emp_blast") return "not a free-action ability";
      if (!abilityReady(s, p, a.ability)) return "ability not available";
      if (a.ability === "emp_blast") return a.targetId === undefined ? null : "EMP has no target";
      const list = a.ability === "tractor_beam" ? tractorTargets(s, p) : warpTargets(s, p);
      return a.targetId !== undefined && list.includes(a.targetId) ? null : "bad target";
    }
    case "CHOOSE_PLAYER":
      if (aw.kind !== "choose_player") return "not choosing a player";
      return aw.eligible.includes(a.targetId) ? null : "bad target";
    case "CHOOSE_PLAYERS": {
      if (aw.kind !== "choose_players") return "not choosing players";
      if (!Array.isArray(a.targetIds) || a.targetIds.length !== aw.count) return `choose exactly ${aw.count}`;
      if (new Set(a.targetIds).size !== a.targetIds.length) return "duplicate target";
      return a.targetIds.every((t) => aw.eligible.includes(t)) ? null : "bad target";
    }
    case "CHOOSE_OPTION":
      if (aw.kind !== "choose_option") return "not choosing an option";
      return aw.options.includes(a.option) ? null : "bad option";
    case "REORDER": {
      if (aw.kind !== "reorder") return "not reordering";
      const n = aw.peek.length;
      if (!Array.isArray(a.order) || a.order.length !== n) return "order must list every card";
      const seen = new Set(a.order);
      if (seen.size !== n || a.order.some((i) => !Number.isInteger(i) || i < 0 || i >= n)) return "order must be a permutation";
      return null;
    }
    case "SHIELD":
      if (aw.kind !== "shield") return "no shield decision pending";
      return a.answer === "block" || a.answer === "keep" ? null : "answer block or keep";
  }
  return "unknown action";
}

export function isLegalAction(s: GameState, a: Action): boolean {
  return whyIllegal(s, a) === null;
}

function combinations<T>(arr: T[], k: number): T[][] {
  if (k === 0) return [[]];
  if (arr.length < k) return [];
  const [head, ...rest] = arr;
  return [...combinations(rest, k - 1).map((c) => [head!, ...c]), ...combinations(rest, k)];
}
function permutations(n: number): number[][] {
  if (n <= 1) return [Array.from({ length: n }, (_, i) => i)];
  const out: number[][] = [];
  for (const p of permutations(n - 1)) for (let i = 0; i <= p.length; i++) out.push([...p.slice(0, i), n - 1, ...p.slice(i)]);
  return out;
}

/** Every legal action for this player right now (empty when it isn't their decision). */
export function legalActions(s: GameState, playerId: PlayerId): Action[] {
  const p = findPlayer(s, playerId);
  if (!p || p.gone || s.phase === "over") return [];
  const cands: Action[] = [];
  if (s.phase === "rolloff") cands.push({ type: "ROLLOFF", playerId });
  const aw = s.awaiting;
  if (s.phase === "playing" && aw && aw.playerId === playerId) {
    switch (aw.kind) {
      case "action":
        cands.push({ type: "ROLL", playerId }, { type: "ROLL", playerId, afterburner: true }, { type: "DRAW", playerId });
        cands.push({ type: "ABILITY", playerId, ability: "emp_blast" });
        for (const t of tractorTargets(s, p)) cands.push({ type: "ABILITY", playerId, ability: "tractor_beam", targetId: t });
        for (const t of warpTargets(s, p)) cands.push({ type: "ABILITY", playerId, ability: "warp_swap", targetId: t });
        break;
      case "roll":
        cands.push({ type: "ROLL", playerId }, { type: "ROLL", playerId, afterburner: true });
        break;
      case "choose_player":
        for (const t of aw.eligible) cands.push({ type: "CHOOSE_PLAYER", playerId, targetId: t });
        break;
      case "choose_players":
        for (const c of combinations(aw.eligible, aw.count)) cands.push({ type: "CHOOSE_PLAYERS", playerId, targetIds: c });
        break;
      case "choose_option":
        for (const o of aw.options) cands.push({ type: "CHOOSE_OPTION", playerId, option: o });
        break;
      case "reorder":
        for (const o of permutations(aw.peek.length)) cands.push({ type: "REORDER", playerId, order: o });
        break;
      case "shield":
        cands.push({ type: "SHIELD", playerId, answer: "block" }, { type: "SHIELD", playerId, answer: "keep" });
        break;
    }
  }
  return cands.filter((a) => whyIllegal(s, a) === null);
}

/** Players who can act right now (several during the roll-off, else the awaited one). */
export function playersToAct(s: GameState): PlayerId[] {
  if (s.phase === "rolloff") return s.rolloff.pending.slice();
  if (s.phase === "playing" && s.awaiting) return [s.awaiting.playerId];
  return [];
}

/**
 * What to do for a player whose choice timer ran out: roll when it's a
 * roll/draw choice; otherwise a safe default. On "you or send" cards that is
 * going yourself, but only when it moves you forward; everywhere else a random
 * other player (`rng`), and the shield prompt's own default.
 */
export function defaultAction(s: GameState, playerId: PlayerId, rng: () => number = () => 0): Action | null {
  if (s.phase === "rolloff") return s.rolloff.pending.includes(playerId) ? { type: "ROLLOFF", playerId } : null;
  const aw = s.awaiting;
  if (s.phase !== "playing" || !aw || aw.playerId !== playerId) return null;
  const pick = (n: number) => Math.min(n - 1, Math.floor(rng() * n));
  switch (aw.kind) {
    case "action":
    case "roll":
      return { type: "ROLL", playerId };
    case "choose_player": {
      const others = aw.eligible.filter((x) => x !== playerId);
      // "You go, or send someone": go only if it helps. Never pick yourself for a bad thing.
      const helps = aw.destination !== undefined && aw.eligible.includes(playerId) && aw.destination > getPlayer(s, playerId).position;
      const targetId = helps || others.length === 0 ? (helps ? playerId : aw.eligible[0]!) : others[pick(others.length)]!;
      return { type: "CHOOSE_PLAYER", playerId, targetId };
    }
    case "choose_players": {
      const others = aw.eligible.filter((x) => x !== playerId);
      const pref: PlayerId[] = [];
      while (others.length) pref.push(...others.splice(pick(others.length), 1));
      pref.push(...aw.eligible.filter((x) => x === playerId));
      return { type: "CHOOSE_PLAYERS", playerId, targetIds: pref.slice(0, aw.count) };
    }
    case "choose_option":
      return { type: "CHOOSE_OPTION", playerId, option: aw.options[0]! };
    case "reorder":
      return { type: "REORDER", playerId, order: aw.peek.map((_, i) => i) };
    case "shield":
      return { type: "SHIELD", playerId, answer: aw.defaultAnswer };
  }
}

// ---------------------------------------------------------------------------
// applyAction
// ---------------------------------------------------------------------------

export function applyAction(state: GameState, action: Action): ApplyResult {
  const why = whyIllegal(state, action);
  if (why !== null) throw new IllegalActionError(`${action.type} by ${action.playerId}: ${why}`);
  const s = clone(state);
  const ev: Ev = [];
  const id = action.playerId;
  const p = getPlayer(s, id);

  switch (action.type) {
    case "ROLLOFF": {
      const dice = [rollDie(s), rollDie(s)];
      const total = dice[0]! + dice[1]!;
      const rolls = (s.rolloff.rolls[id] ??= []);
      rolls.push(total);
      s.rolloff.pending = s.rolloff.pending.filter((x) => x !== id);
      ev.push({ type: "ROLLOFF_ROLL", player: id, dice, total, attempt: rolls.length });
      if (s.rolloff.pending.length === 0) resolveRolloff(s, ev);
      break;
    }
    case "ROLL":
      s.awaiting = null;
      doRoll(s, id, !!action.afterburner, ev);
      break;
    case "DRAW":
      s.awaiting = null;
      drawCard(s, id, ev);
      break;
    case "ABILITY": {
      s.awaiting = null;
      s.turn!.abilityUsed = true;
      p.abilityUses--;
      const e: GameEvent = { type: "ABILITY", player: id, ability: action.ability, usesLeft: p.abilityUses };
      if (action.targetId !== undefined) e.target = action.targetId;
      ev.push(e);
      if (action.ability === "tractor_beam") {
        s.queue.push({ op: "move", player: action.targetId!, delta: -SC2_TRACTOR_PULL, reason: "tractor_beam", by: id, ability: "tractor_beam" });
      } else if (action.ability === "warp_swap") {
        s.queue.push({ op: "swap", player: id, target: action.targetId!, by: id, ability: "warp_swap" });
      } else {
        const batch = s.nextBatch++;
        for (const o of orderFrom(s, id)) if (o !== id) s.queue.push({ op: "lose_turns", player: o, amount: 1, by: id, ability: "emp_blast", batch });
      }
      s.queue.push({ op: "resume_turn" });
      break;
    }
    case "CHOOSE_PLAYER": {
      const aw = s.awaiting as Extract<Awaiting, { kind: "choose_player" }>;
      s.awaiting = null;
      resolveChosenPlayer(s, id, aw.card, action.targetId, ev);
      break;
    }
    case "CHOOSE_PLAYERS": {
      const aw = s.awaiting as Extract<Awaiting, { kind: "choose_players" }>;
      s.awaiting = null;
      const ordered = orderFrom(s, id).filter((x) => action.targetIds.includes(x));
      ev.push({ type: "CHOICE", player: id, card: aw.card, choice: "spread", targets: ordered });
      const batch = s.nextBatch++;
      for (const t of ordered) s.queue.push({ op: "lose_turns", player: t, amount: 1, by: id, card: aw.card, batch });
      s.queue.push({ op: "end_step", bonus: false });
      break;
    }
    case "CHOOSE_OPTION": {
      const aw = s.awaiting as Extract<Awaiting, { kind: "choose_option" }>;
      s.awaiting = null;
      const live = orderFrom(s, id);
      if (sc2CardKey(aw.card) === "space_kraken") {
        ev.push({ type: "CHOICE", player: id, card: aw.card, choice: action.option });
        if (action.option === "focus") {
          setAwaiting(s, { kind: "choose_player", playerId: id, card: aw.card, eligible: live }, ev);
        } else {
          const count = Math.min(3, live.length - 1);
          setAwaiting(s, { kind: "choose_players", playerId: id, card: aw.card, eligible: live, count }, ev);
        }
      } else {
        // 6-7: send the chosen player to space 6 or 7.
        ev.push({ type: "CHOICE", player: id, card: aw.card, choice: action.option, target: aw.targetId! });
        s.queue.push({ op: "teleport", player: aw.targetId!, dest: Number(action.option), by: id, card: aw.card });
        s.queue.push({ op: "end_step", bonus: false });
      }
      break;
    }
    case "REORDER": {
      const aw = s.awaiting as Extract<Awaiting, { kind: "reorder" }>;
      const n = aw.peek.length;
      const newPeek = action.order.map((i) => aw.peek[i]!);
      s.deck.splice(s.deck.length - n, n, ...newPeek.slice().reverse());
      ev.push({ type: "SATELLITE_REORDERED", player: id, count: n });
      setAwaiting(s, { kind: "roll", playerId: id, card: aw.card }, ev);
      break;
    }
    case "SHIELD": {
      const step = s.queue.length ? pendingShieldStep(s, s.queue[0]!) : null;
      if (!step || victimOf(step) !== id) throw new Error("shield prompt without a matching step");
      step.shield = action.answer;
      if (action.answer === "keep") ev.push({ type: "SHIELD_KEPT", player: id, threat: threatOf(step) });
      s.awaiting = null;
      break;
    }
  }
  run(s, ev);
  return { state: s, events: ev };
}

// ---------------------------------------------------------------------------
// A player leaves for good (room-driven: quit / kicked)
// ---------------------------------------------------------------------------

export function removePlayer(state: GameState, playerId: PlayerId): ApplyResult {
  const s = clone(state);
  const ev: Ev = [];
  const p = findPlayer(s, playerId);
  if (!p || p.gone) return { state: s, events: ev };
  p.gone = true;
  ev.push({ type: "PLAYER_LEFT", player: p.id });
  if (p.shield) {
    p.shield = false;
    s.discard.push(SC2_CARD_ID.SHIELD_GENERATOR);
  }
  if (p.spaceSuit) {
    p.spaceSuit = false;
    s.discard.push(SC2_CARD_ID.SPACE_SUIT);
  }
  p.position = 0;
  p.lostTurns = 0;
  p.extraTurns = 0;
  if (s.phase !== "over") refillIfEmpty(s, ev);
  if (s.phase === "over") return { state: s, events: ev };

  const live = livePlayers(s);
  if (live.length <= 1) {
    endGame(s, live[0]?.id ?? null, live.length === 1 ? "last_standing" : "abandoned", ev);
    return { state: s, events: ev };
  }
  if (s.phase === "rolloff") {
    s.rolloff.pending = s.rolloff.pending.filter((x) => x !== playerId);
    if (s.rolloff.pending.length === 0) resolveRolloff(s, ev);
    return { state: s, events: ev };
  }

  // Drop every queued effect on the leaver.
  s.queue = s.queue.filter((st) => {
    if (st.op === "end_step" || st.op === "resume_turn") return true;
    if (st.op === "swap") return st.player !== playerId && st.target !== playerId;
    return st.player !== playerId;
  });

  if (s.turn?.playerId === playerId) {
    s.queue = [];
    s.awaiting = null;
    advanceToNext(s, ev);
    return { state: s, events: ev };
  }
  const aw = s.awaiting;
  if (aw) {
    if (aw.kind === "shield") {
      // Re-ask from scratch: the queue may have changed (the leaver's steps were dropped).
      s.awaiting = null;
    } else if (aw.kind === "choose_player" || aw.kind === "choose_players") {
      aw.eligible = aw.eligible.filter((x) => x !== playerId);
      if (aw.kind === "choose_players") aw.count = Math.min(aw.count, aw.eligible.length);
      if (aw.eligible.length === 0 || (aw.kind === "choose_players" && aw.count === 0)) {
        s.awaiting = null;
        ev.push(noEffect(aw.playerId, aw.card, "no one left to target"));
        s.queue.push({ op: "end_step", bonus: false });
      }
    } else if (aw.kind === "choose_option" && aw.targetId === playerId) {
      s.awaiting = null;
      ev.push(noEffect(aw.playerId, aw.card, "the target left"));
      s.queue.push({ op: "end_step", bonus: false });
    }
  }
  run(s, ev);
  return { state: s, events: ev };
}
