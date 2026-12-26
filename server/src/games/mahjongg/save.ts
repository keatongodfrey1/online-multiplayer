/**
 * Saved mah jongg games.
 *
 * A save has to hold every rack and the whole wall, and it's kept in the host's browser.
 * So it's locked (AES-256-GCM): the host's device stores it but can't read it, and a
 * changed one doesn't open. Set MAHJONGG_SAVE_KEY on the server to a long random text.
 * A server for real games without it doesn't save at all: a key written in this public
 * repository would keep nobody out. Development servers use the one below.
 *
 * What comes out is checked field by field all the same.
 */
import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { MAHJONGG_CLOCKS, MAHJONGG_COMPUTERS_PLAY, MAHJONGG_HANDS, MAHJONGG_LEVELS, MahjonggEngine as M, type MahjonggClock, type MahjonggConfig, type MahjonggLevel } from "@backbone/shared";
import type { FrameworkSaveSeat } from "../../framework/BaseGameRoom.js";

export interface SaveSeat extends FrameworkSaveSeat {
  level: MahjonggLevel;
}
export interface ParsedSave {
  engine: M.GameState;
  /** By engine seat. */
  seats: SaveSeat[];
  config: MahjonggConfig;
}

/** What the host's browser stores. Only `locked` holds the game; the rest is for the list of saves. */
export interface SaveBlob {
  game: "mahjongg";
  version: number;
  hand: number;
  hands: number;
  seats: { nickname: string }[];
  locked: string;
}

/** Can this server keep a save secret? */
export const canSave = () => !!process.env.MAHJONGG_SAVE_KEY || process.env.NODE_ENV !== "production";
const key = () => createHash("sha256").update(process.env.MAHJONGG_SAVE_KEY || "only for development servers").digest();

export function serializeSave(save: ParsedSave): SaveBlob {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(), iv);
  const text = JSON.stringify({ ...save, engine: { ...save.engine, events: [] } });
  const body = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  return {
    game: "mahjongg",
    version: M.ENGINE_VERSION,
    hand: save.engine.hand,
    hands: save.engine.options.hands,
    seats: save.seats.map(({ nickname }) => ({ nickname })),
    locked: Buffer.concat([iv, cipher.getAuthTag(), body]).toString("base64"),
  };
}

export function parseSave(raw: unknown): ParsedSave | null {
  if (!canSave()) return null;
  try {
    const { game, version, locked } = raw as SaveBlob;
    if (game !== "mahjongg" || version !== M.ENGINE_VERSION || typeof locked !== "string" || locked.length > 100_000) return null;
    const bytes = Buffer.from(locked, "base64");
    const decipher = createDecipheriv("aes-256-gcm", key(), bytes.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(bytes.subarray(12, 28));
    const text = Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString("utf8");
    return checkSave(JSON.parse(text));
  } catch {
    return null; // damaged, changed, or locked with another key
  }
}

// ---- rebuilding, field by field ------------------------------------------------------

type Raw = Record<string, unknown>;
function bad(what: string): never {
  throw new Error(`bad save: ${what}`);
}
const obj = (x: unknown): Raw => (typeof x === "object" && x !== null && !Array.isArray(x) ? (x as Raw) : bad("object"));
const int = (x: unknown, min: number, max: number): number => (typeof x === "number" && Number.isInteger(x) && x >= min && x <= max ? x : bad(`number ${String(x)}`));
const bool = (x: unknown): boolean => (typeof x === "boolean" ? x : bad("boolean"));
const text = (x: unknown, max = 40): string => (typeof x === "string" && x.length <= max ? x : bad("text"));
const oneOf = <T>(x: unknown, list: readonly T[]): T => (list.includes(x as T) ? (x as T) : bad(`choice ${String(x)}`));
const list = <T>(x: unknown, each: (item: unknown) => T, max: number, exactly?: number): T[] =>
  Array.isArray(x) && x.length <= max && (exactly === undefined || x.length === exactly) ? x.map(each) : bad("list");
const four = <T>(x: unknown, each: (item: unknown) => T): T[] => list(x, each, 4, 4);
const orNull = <T>(x: unknown, each: (item: unknown) => T): T | null => (x === null ? null : each(x));
const tile = (x: unknown): M.Tile => (M.isTile(x) ? x : bad("tile"));
const tiles = (max: number) => (x: unknown) => list(x, tile, max);
const seat = (x: unknown) => int(x, 0, 3);
const noSeat = (x: unknown) => int(x, -1, 3);
const score = (x: unknown) => int(x, -1_000_000, 1_000_000);

export function checkSave(raw: unknown): ParsedSave {
  const o = obj(raw);
  const c = obj(o.config);
  const config: MahjonggConfig = {
    cardId: M.isCardId(c.cardId) ? c.cardId : bad("card"),
    hands: oneOf(c.hands, MAHJONGG_HANDS),
    safetyNet: bool(c.safetyNet),
    clock: oneOf(c.clock, Object.keys(MAHJONGG_CLOCKS) as MahjonggClock[]),
    level: oneOf(c.level, MAHJONGG_COMPUTERS_PLAY),
  };
  const seats = four(o.seats, (x): SaveSeat => {
    const s = obj(x);
    return { nickname: text(s.nickname), isBot: bool(s.isBot), gone: bool(s.gone), level: oneOf(s.level, MAHJONGG_LEVELS) };
  });
  const engine = checkEngine(obj(o.engine), { cardId: config.cardId, hands: config.hands, safetyNet: config.safetyNet });
  M.assertInvariants(engine);
  // Somebody can go on from here.
  if (engine.phase === "MATCH_OVER") bad("finished match");
  for (const x of M.waitingFor(engine)) if (M.whyNot(M.viewOf(engine, x), M.idleAction(engine, x))) bad("stuck");
  return { engine, seats, config };
}

const checkTurn = (turn: Record<string, unknown>) => ({ seat: seat(turn.seat), via: oneOf(turn.via, ["DEAL", "DRAW", "CALL"] as const), drawn: int(turn.drawn, -1, M.KINDS - 1), gotJokers: int(turn.gotJokers, 0, 8), wasComplete: bool(turn.wasComplete), tookBack: bool(turn.tookBack) });
const checkWindow = (x: unknown): M.CallWindow => {
  const w = obj(x);
  return { from: seat(w.from), tile: tile(w.tile), asked: list(w.asked, seat, 3), answers: four(w.answers, (a) => orNull(a, checkAnswer)), waits: four(w.waits, bool), drawNext: bool(w.drawNext), undone: bool(w.undone ?? false) };
};

function checkEngine(e: Raw, options: M.GameOptions): M.GameState {
  if (e.version !== M.ENGINE_VERSION) bad("version");
  const given = obj(e.options);
  if (given.cardId !== options.cardId || given.hands !== options.hands || given.safetyNet !== options.safetyNet) bad("options");
  const ch = obj(e.charleston);
  const turn = obj(e.turn);
  const state: M.GameState = {
    version: M.ENGINE_VERSION,
    options,
    random: { key: list(obj(e.random).key, (x) => int(x, 0, 0xffffffff), 8, 8), used: int(obj(e.random).used, 0, 0x7fffffff) },
    phase: oneOf(e.phase, ["CHARLESTON", "VOTE", "COURTESY", "DRAW", "TURN", "CALL", "HAND_OVER", "MATCH_OVER"] as const),
    hand: int(e.hand, 1, 16),
    east: seat(e.east),
    dice: list(e.dice, (x) => int(x, 1, 6), 2, 2),
    wall: tiles(M.TOTAL_TILES)(e.wall),
    seats: four(e.seats, checkSeat),
    charleston: {
      step: int(ch.step, 0, 5),
      chosen: four(ch.chosen, (x) => orNull(x, tiles(3))),
      votes: four(ch.votes, (x) => orNull(x, bool)),
      secondStopped: bool(ch.secondStopped),
    },
    discards: list(e.discards, (x) => {
      const d = obj(x);
      return { seat: seat(d.seat), tile: tile(d.tile), calledBy: noSeat(d.calledBy) };
    }, M.TOTAL_TILES),
    turn: { ...checkTurn(turn), undo: orNull(turn.undo ?? null, (x) => ({ window: orNull(obj(x).window, checkWindow), turn: checkTurn(obj(obj(x).turn)) })) },
    window: orNull(e.window, checkWindow),
    ready: four(e.ready, bool),
    startScores: four(e.startScores, score),
    result: orNull(e.result, checkResult),
    history: list(e.history, (x) => {
      const h = obj(x);
      return { east: seat(h.east), kind: oneOf(h.kind, ["WIN", "WALL", "LAST_ALIVE"] as const), winner: noSeat(h.winner), handId: text(h.handId), handName: text(h.handName, 80), paid: four(h.paid, score) };
    }, 16),
    events: [],
  };
  // What the players had chosen must still be possible.
  state.charleston.chosen.forEach((chosen, x) => {
    if (chosen && (chosen.includes(M.JOKER) || !M.without(state.seats[x]!.rack, chosen))) bad("chosen tiles");
  });
  state.window?.answers.forEach((a, x) => {
    if (!a) return;
    if (!state.window!.asked.includes(x)) bad("answer from somebody not asked");
    if (M.whyNot(M.viewOf(state, x), a)) bad("answer");
  });
  if (state.phase === "TURN" && state.turn.via === "CALL" && !state.seats[state.turn.seat]!.exposures.length) bad("call");
  return state;
}

function checkSeat(x: unknown): M.SeatState {
  const p = obj(x);
  return {
    name: text(p.name),
    rack: tiles(20)(p.rack),
    exposures: list(p.exposures, (y) => {
      const e = obj(y);
      const shown = { tile: tile(e.tile), tiles: tiles(6)(e.tiles), from: seat(e.from) };
      if (shown.tiles.length < 2) bad("exposure");
      return shown;
    }, 6),
    dead: bool(p.dead),
    score: score(p.score),
    wins: int(p.wins, 0, 16),
    wrongChallenges: int(p.wrongChallenges, 0, 3),
    passes: list(p.passes, (y) => {
      const q = obj(y);
      return { step: int(q.step, 0, 6), to: seat(q.to), from: seat(q.from), gave: tiles(3)(q.gave), got: tiles(3)(q.got) };
    }, 7),
  };
}

function checkAnswer(x: unknown): M.Answer {
  const a = M.parseAction(x);
  return a && (a.type === "CALL" || a.type === "MAHJONGG" || a.type === "SKIP") ? a : bad("answer");
}

function checkResult(x: unknown): M.HandResult {
  const r = obj(x);
  return {
    kind: oneOf(r.kind, ["WIN", "WALL", "LAST_ALIVE"] as const),
    win: orNull(r.win, (y) => {
      const w = obj(y);
      return {
        seat: seat(w.seat),
        handId: text(w.handId),
        handName: text(w.handName, 80),
        groups: list(w.groups, (z) => {
          const g = obj(z);
          return { tile: tile(g.tile), count: int(g.count, 1, 6), jokers: int(g.jokers, 0, 6) };
        }, 14),
        points: int(w.points, 0, 500),
        selfPicked: bool(w.selfPicked),
        byExchange: bool(w.byExchange),
        jokerless: bool(w.jokerless),
        forgotJokerless: bool(w.forgotJokerless),
        from: noSeat(w.from),
        tile: int(w.tile, -1, M.KINDS - 1),
      };
    }),
    alive: noSeat(r.alive),
    mistakeBy: noSeat(r.mistakeBy),
    paid: four(r.paid, score),
  };
}
