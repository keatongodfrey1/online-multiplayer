/**
 * American mah jongg: the engine, and what the room syncs.
 *
 * The rules are in ./engine (see design/mahjongg/RULES.md) and only the server runs a
 * game. Everybody gets the public table; a rack goes to its owner alone, in `mine`.
 */
import { ArraySchema, entity, Schema, type, view } from "@colyseus/schema";
import { BasePlayer, BaseState } from "../../state.js";
import { FULL_CARD, STARTER_CARD } from "./engine/cards.js";
import type { Action, GameEvent, HandRecord, HandResult, Pass, Phase, SeatView, Turn } from "./engine/types.js";

export * as MahjonggEngine from "./engine/index.js";

export const MAHJONGG = "mahjongg";

export const MahjonggMsg = {
  /** Client -> server: an engine Action. */
  ACT: "mahjongg/act",
  /**
   * Server -> that client: a MahjonggMine that's newer than the one in the state. While a
   * discard is being decided your own answer comes back this way, because even an empty state
   * update would tell the others that somebody answered. Keep the last one and give it to
   * seatViewOf.
   */
  MINE: "mahjongg/mine",
  /** Server -> that client: { code, text } why it wasn't allowed. */
  REFUSED: "mahjongg/refused",
  /** Host, in the lobby. Payload: Partial<MahjonggConfig>. */
  CONFIG: "mahjongg/config",
  /** Host, in the lobby. Payload: { sessionId, level }. A computer player's level. */
  LEVEL: "mahjongg/level",
  /** Yourself, any time. Payload: { ask: "all" | "helpful" }: which discards you're asked about. */
  ASK: "mahjongg/ask",
  /** Anyone seated. Payload: { on: boolean }. */
  PAUSE: "mahjongg/pause",
  /**
   * At a table with a secret card (state.secretCard) the browser can't run the helper. Send
   * this without payload, whenever `mine` changed and you want help; the answer comes as
   * HELP: a Help about the rack you really hold (or null).
   */
  HELP: "mahjongg/help",
  /** After a hand, without payload. The answer comes as LOOK_BACK: a MahjonggLookBack. */
  LOOK_BACK: "mahjongg/lookBack",
  /** Everybody at a table with a secret card, in the lobby: { have: boolean } "I own this card". */
  OWN_CARD: "mahjongg/ownCard",
  /** Yourself, any time. Payload: { tile }: the tile that stands for you, one of MAHJONGG_EMBLEMS. */
  EMBLEM: "mahjongg/emblem",
} as const;

export type MahjonggLevel = "easy" | "medium" | "hard";
export const MAHJONGG_LEVELS: readonly MahjonggLevel[] = ["easy", "medium", "hard"];
/** Seconds to decide: none at a learning table. */
export const MAHJONGG_CLOCKS = { none: 0, relaxed: 60, quick: 25 } as const;
export type MahjonggClock = keyof typeof MAHJONGG_CLOCKS;
export const MAHJONGG_HANDS: readonly number[] = [1, 4, 8, 16];

/** Tiles somebody can have as their emblem: flower, 1 bam, joker, soap, 1 dot, green, red, east. */
export const MAHJONGG_EMBLEMS: readonly number[] = [34, 0, 35, 33, 18, 31, 32, 28];

/** The computers, in the order they sit down. Level: how each plays as themselves. Their emblems are never a person's. */
export const MAHJONGG_COMPUTERS: Readonly<Record<string, { level: MahjonggLevel; emblem: number }>> = {
  Junie: { level: "easy", emblem: 22 },
  Mae: { level: "medium", emblem: 30 },
  Otis: { level: "hard", emblem: 7 },
  Pearl: { level: "easy", emblem: 19 },
  Clover: { level: "medium", emblem: 3 },
  Maple: { level: "hard", emblem: 29 },
};
/** How computers on free chairs play: all at one level, or each as themselves. */
export type MahjonggComputers = MahjonggLevel | "themselves";
export const MAHJONGG_COMPUTERS_PLAY: readonly MahjonggComputers[] = [...MAHJONGG_LEVELS, "themselves"];
export const computerLevel = (name: string, play: MahjonggComputers): MahjonggLevel => (play === "themselves" ? (MAHJONGG_COMPUTERS[name]?.level ?? "medium") : play);

export interface MahjonggConfig {
  cardId: string;
  hands: number;
  safetyNet: boolean;
  clock: MahjonggClock;
  /** For computers that fill empty seats when the game starts. */
  level: MahjonggComputers;
}

export class MahjonggConfigState extends Schema implements MahjonggConfig {
  @type("string") cardId: string = STARTER_CARD;
  @type("uint8") hands = 1;
  @type("boolean") safetyNet = true;
  @type("string") clock: MahjonggClock = "none";
  @type("string") level: MahjonggComputers = "easy";
}
export const MAHJONGG_CARD_IDS: readonly string[] = [STARTER_CARD, FULL_CARD];

/** Your own story of the hand that just ended. Only what you knew. */
export interface MahjonggLookBack {
  hand: number;
  /** What you were dealt, every tile you drew (in order), and your passes. */
  dealt: number[];
  draws: number[];
  passes: Pass[];
  /** Everything everybody saw, in order. */
  events: GameEvent[];
}

@entity
export class MahjonggPlayer extends BasePlayer {
  /** For a computer player. */
  @type("string") level: MahjonggLevel = "easy";
  @type("string") ask: "all" | "helpful" = "all";
  /** Has said that they own the League card this table plays with. */
  @type("boolean") hasCard = false;
  /** Their emblem. People have one from MAHJONGG_EMBLEMS: a free one until they choose. */
  @type("uint8") emblem = 34;
}

export class MahjonggExposure extends Schema {
  @type("uint8") tile = 0;
  @type(["uint8"]) tiles = new ArraySchema<number>();
  @type("uint8") from = 0;
}

export class MahjonggDiscard extends Schema {
  @type("uint8") seat = 0;
  @type("uint8") tile = 0;
  @type("int8") calledBy = -1;
}

/** What `mine` holds, as JSON. */
export interface MahjonggMine {
  /** Goes up with every change: the one with the higher number is newer. */
  n: number;
  rack: number[];
  passes: Pass[];
  /** The game is waiting for you. */
  asked: boolean;
  /** What you've sent while the others still choose (see SeatView.answer). */
  answer: Action | null;
  /** Learning tables: the groups you may call this discard for, and whether you can win right now. */
  calls: number[][];
  win: boolean;
  /** False when no hand on the card can be finished any more with your tiles. */
  alive: boolean;
}

export class MahjonggSeat extends Schema {
  /** Who sits here ("" = they left for good; a computer plays on). */
  @type("string") sessionId = "";
  @type("string") nickname = "";
  /** Played by the computer right now. */
  @type("boolean") computer = false;
  @type("string") level: MahjonggLevel = "medium";
  @type("int32") score = 0;
  @type("uint8") wins = 0;
  /** Tiles in the rack, not counting exposures. */
  @type("uint8") count = 0;
  @type("boolean") dead = false;
  @type([MahjonggExposure]) exposures = new ArraySchema<MahjonggExposure>();
  /** Everyone chooses at once and this seat isn't done. Never set while a discard is
   *  being decided: that would show who can use the tile. */
  @type("boolean") choosing = false;
  /** ONLY sent to the person in this seat: a MahjonggMine as JSON. */
  @view() @type("string") mine = "";
}

/** One line of the public event stream: show the ones with a higher seq than you've seen. */
export class MahjonggEvent extends Schema {
  @type("uint32") seq = 0;
  /** A GameEvent as JSON. */
  @type("string") data = "";
}

export class MahjonggState extends BaseState {
  /** Cards only the server has (League cards), as JSON: SecretCardInfo[], current ones first. Empty: none here. */
  @type("string") secretCards = "[]";
  /** This server can keep saves secret. If not, there's no saving: MAHJONGG_SAVE_KEY isn't set. */
  @type("boolean") canSave = true;
  /** This table plays with one of those: its lines are never sent. */
  @type("boolean") secretCard = false;
  @type(MahjonggConfigState) config = new MahjonggConfigState();
  @type([MahjonggSeat]) seats = new ArraySchema<MahjonggSeat>();
  /** The engine's phase ("" in the lobby). `phase` itself belongs to the framework. */
  @type("string") step: Phase | "" = "";
  @type("uint8") hand = 0;
  @type("uint8") east = 0;
  @type("uint8") wallCount = 0;
  @type("uint8") charlestonStep = 0;
  @type("uint8") turnSeat = 0;
  @type("string") turnVia: Turn["via"] = "DEAL";
  /** Jokers they got by exchange this turn. */
  @type("uint8") gotJokers = 0;
  /** The two dice of the deal: East breaks the wall there. */
  @type(["uint8"]) dice = new ArraySchema<number>();
  @type("int8") windowFrom = -1;
  @type("int8") windowTile = -1;
  /** Which seats said "wait" about it. */
  @type(["boolean"]) windowWaits = new ArraySchema<boolean>();
  @type([MahjonggDiscard]) discards = new ArraySchema<MahjonggDiscard>();
  @type([MahjonggEvent]) events = new ArraySchema<MahjonggEvent>();
  /** HandResult as JSON while a hand is over, else "". */
  @type("string") result = "";
  /** HandRecord[] as JSON. */
  @type("string") history = "[]";
  /** When the clock runs out (server time in ms), 0 = no clock. */
  @type("float64") deadline = 0;
  /** Server time when this was sent, to work out the seconds left. */
  @type("float64") now = 0;
  /** Session id of whoever paused, or "". */
  @type("string") pausedBy = "";
}

export function parseMine(seat: MahjonggSeat | undefined): MahjonggMine | null {
  return seat?.mine ? (JSON.parse(seat.mine) as MahjonggMine) : null;
}
export function parseEvent(event: MahjonggEvent): GameEvent {
  return JSON.parse(event.data) as GameEvent;
}
export function parseResult(state: MahjonggState): HandResult | null {
  return state.result ? (JSON.parse(state.result) as HandResult) : null;
}
export function parseHistory(state: MahjonggState): HandRecord[] {
  return JSON.parse(state.history || "[]") as HandRecord[];
}

/**
 * Your own SeatView, built in the browser from the synced state. Give it to the engine's
 * helper functions. Null until your rack has arrived. `newer`: the last MahjonggMsg.MINE.
 */
export function seatViewOf(state: MahjonggState, sessionId: string, newer: MahjonggMine | null = null): SeatView | null {
  if (!state?.seats) return null; // the first state hasn't arrived
  const seat = state.seats.findIndex((s) => s.sessionId === sessionId);
  const synced = parseMine(state.seats[seat]);
  const mine = synced && newer && newer.n > synced.n ? newer : synced;
  if (!mine || !state.step) return null;
  return {
    seat,
    options: { cardId: state.config.cardId, hands: state.config.hands, safetyNet: state.config.safetyNet },
    phase: state.step,
    hand: state.hand,
    east: state.east,
    wallCount: state.wallCount,
    rack: mine.rack,
    passes: mine.passes,
    seats: [...state.seats].map((s) => ({
      name: s.nickname,
      exposures: [...s.exposures].map((e) => ({ tile: e.tile, tiles: [...e.tiles], from: e.from })),
      count: s.count,
      dead: s.dead,
      score: s.score,
    })),
    discards: [...state.discards].map((d) => ({ seat: d.seat, tile: d.tile, calledBy: d.calledBy })),
    charlestonStep: state.charlestonStep,
    turn: { seat: state.turnSeat, via: state.turnVia, gotJokers: state.gotJokers },
    window: state.windowTile < 0 ? null : { from: state.windowFrom, tile: state.windowTile, waits: [0, 1, 2, 3].map((x) => state.windowWaits[x] ?? false) },
    asked: mine.asked,
    answer: mine.answer,
  };
}
