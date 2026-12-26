/**
 * The public types of the American mah jongg engine.
 *
 * Seats are 0-3. The player on your RIGHT is seat + 1, and plays after you.
 *
 * GameState is the server's whole truth, hidden tiles included. It must never be sent
 * to anyone. SeatView is what ONE person at the table can fairly see. The helper, the
 * computer players and "why can't I do that?" work from a SeatView only, so none of
 * them can cheat, and the browser can run them too (the room's synced state is enough
 * to build your own SeatView: see seatViewOf in ../index.ts).
 */
import type { WayGroup } from "./card.js";
import type { Dice } from "./rng.js";
import type { Tile } from "./tiles.js";

/** Saves from another version are refused. Change it when old saves can't be played on. */
export const ENGINE_VERSION = 1;

export type Seat = number;

export interface GameOptions {
  /** Which card of hands (cards.ts). */
  cardId: string;
  /** Hands in the match: 1, 4, 8 or 16. */
  hands: number;
  /**
   * true: a Learning table. The official rules, with help on top: the game stops mistakes and
   * says why, notices "jokerless" by itself, and lets you take back a discard.
   * false: Official rules. False calls, dead hands and every penalty happen.
   */
  safetyNet: boolean;
}

export type Phase =
  /** Everyone chooses three tiles at the same time (see Charleston.step). */
  | "CHARLESTON"
  /** Everyone says whether they want the second Charleston. */
  | "VOTE"
  /** Everyone chooses 0 to 3 tiles for the player across. */
  | "COURTESY"
  /** Nobody took the discard. The next player draws from the wall. */
  | "DRAW"
  /** One player holds 14 tiles: exchange, change an exposure, declare, or discard. */
  | "TURN"
  /** A tile was discarded. Everyone in `window.asked` calls it or lets it go; then it's settled (canSettle, settle). */
  | "CALL"
  /** The hand is over. Everyone says they're ready for the next one. */
  | "HAND_OVER"
  | "MATCH_OVER";

export type PassDirection = "right" | "across" | "left";
/** The six passes in order: 0-2 the first Charleston, 3-5 the second. */
export const PASSES: readonly PassDirection[] = ["right", "across", "left", "left", "across", "right"];
/** You may pass blind on these (the last pass of each Charleston). */
export const BLIND_PASSES: readonly number[] = [2, 5];

/** What a player can send. Tiles are always tiles from their own rack. */
export type Action =
  /** Charleston: three tiles, or fewer on a blind pass (the rest comes from the arriving tiles, unseen). */
  | { type: "PASS"; tiles: Tile[] }
  | { type: "VOTE"; again: boolean }
  /** 0 to 3 tiles, the ones you most want to pass first. */
  | { type: "COURTESY"; tiles: Tile[] }
  | { type: "DISCARD"; tile: Tile }
  /** Call the discard for an exposure: the tiles from your rack that go with it. */
  | { type: "CALL"; tiles: Tile[] }
  | { type: "SKIP" }
  /** "Wait!": hold the discard open while you think. Anybody may say it, once per discard. */
  | { type: "WAIT" }
  /** Take the next tile from the wall. Said while others still decide, it means "I don't want that discard". */
  | { type: "DRAW" }
  /** Learning tables: take back your discard until somebody calls it or the next player draws. */
  | { type: "TAKE_BACK" }
  /** Learning tables: let go of the tile you've just called, before you put one down. */
  | { type: "UNCALL" }
  /**
   * On your turn, or on a discard. Name the hand (left out: the best one your tiles make).
   * At an Official table a hand without jokers only pays more if you say so.
   */
  | { type: "MAHJONGG"; handId?: string; jokerless?: boolean }
  /** After a call, before you discard: all the tiles from your rack that should be with it now. */
  | { type: "CHANGE"; tiles: Tile[] }
  /** Give `tile` and take the joker from exposure number `exposure` of `seat`. */
  | { type: "EXCHANGE"; seat: Seat; exposure: number; tile: Tile }
  /** Strict tables: "your hand is dead". */
  | { type: "CHALLENGE"; seat: Seat }
  /** On to the next hand. */
  | { type: "READY" };

export type ActionType = Action["type"];

/** Why something isn't allowed, in words for the player. */
export interface Reason {
  code: ReasonCode;
  text: string;
}

export type ReasonCode =
  | "NOT_NOW"
  | "NOT_YOUR_TURN"
  | "ALREADY_ANSWERED"
  | "NOT_ASKED"
  | "DEAD"
  | "NOT_IN_RACK"
  | "WRONG_COUNT"
  | "JOKER_PASS"
  | "NO_BLIND"
  | "JOKER_DISCARDED"
  | "CALL_TOO_SMALL"
  | "CALL_TOO_BIG"
  | "CALL_MIXED"
  | "CALL_PAIR_ONLY"
  | "NO_HAND"
  | "CONCEALED_ONLY"
  | "NOT_MAHJONGG"
  | "NO_JOKER_THERE"
  | "WRONG_TILE"
  | "NOTHING_TO_CHANGE"
  | "NEW_JOKER"
  | "TOO_LATE"
  | "SAFETY_NET"
  | "BAD_REQUEST";

/** A group face up on a rack. */
export interface Exposure {
  /** The tile that was called, so what the group is meant to be. */
  tile: Tile;
  /** What lies there: `tile`s and jokers (or anything, if somebody got it wrong at a strict table). */
  tiles: Tile[];
  /** Whose discard it was. */
  from: Seat;
}

export interface Discard {
  seat: Seat;
  tile: Tile;
  /** Who called it, or -1. A called tile lies in an exposure now. */
  calledBy: Seat;
}

export interface Pass {
  /** 0-5 as in PASSES; 6 is the courtesy pass. */
  step: number;
  to: Seat;
  from: Seat;
  /** Your own tiles that went. */
  gave: Tile[];
  /** What arrived and stayed (tiles passed on blind are never seen). */
  got: Tile[];
}

export interface Win {
  seat: Seat;
  handId: string;
  /** Its name, or on a secret card its place: "Consecutive Run, line 3". */
  handName: string;
  /** The 14 tiles sorted into the hand's groups; `jokers` of each group are jokers. */
  groups: (WayGroup & { jokers: number })[];
  points: number;
  selfPicked: boolean;
  /** Won with a tile from a joker exchange (counts as self-picked). */
  byExchange: boolean;
  /** No jokers, it counts for this hand, and it was announced (or noticed, at a Learning table). */
  jokerless: boolean;
  /** Official tables: it was jokerless, but the winner didn't say so. */
  forgotJokerless: boolean;
  /** Who discarded the winning tile, or -1. */
  from: Seat;
  /** The tile that finished it (-1: dealt that way). */
  tile: Tile;
}

export interface HandResult {
  kind: "WIN" | "WALL" | "LAST_ALIVE";
  win: Win | null;
  /** LAST_ALIVE: the one player whose hand isn't dead, and whose mistake ended it. Paid only after a false mah jongg. */
  alive: Seat;
  mistakeBy: Seat;
  /** Points each seat won or lost by this result (always adds up to 0). */
  paid: number[];
}

export interface HandRecord {
  east: Seat;
  kind: HandResult["kind"];
  winner: Seat;
  handId: string;
  handName: string;
  /** Every point that changed in this hand, wrong challenges included. */
  paid: number[];
}

/**
 * Things to show, in order. All of them are PUBLIC and go to everybody, so never put a
 * hidden tile in one. What only you may know (the tile you drew, what you were passed)
 * is in your own SeatView: the last tile of `rack`, and `passes`.
 */
export type GameEvent =
  /** Everybody rolls for the first deal. One row per round of rolling (0: not rolling any more). */
  | { type: "ROLLED_FOR_EAST"; rolls: number[][]; east: Seat }
  | { type: "DEALT"; hand: number; east: Seat; dice: number[] }
  /** Everyone passed `count` tiles. */
  | { type: "PASSED"; step: number; direction: PassDirection; count: number }
  | { type: "VOTED"; again: boolean; stoppedBy: Seat[] }
  | { type: "COURTESY"; a: Seat; b: Seat; count: number }
  | { type: "DREW"; seat: Seat }
  | { type: "DISCARDED"; seat: Seat; tile: Tile }
  | { type: "WAITED"; seat: Seat }
  | { type: "TOOK_BACK"; seat: Seat; tile: Tile }
  /** Let a called tile go after all: the group goes back into the rack, and the others may still have the tile. */
  | { type: "UNCALLED"; seat: Seat; from: Seat; tile: Tile; exposure: number }
  | { type: "CALLED"; seat: Seat; from: Seat; tile: Tile; tiles: Tile[]; exposure: number }
  /** Wanted it too, but somebody else had the better right. */
  | { type: "OUTRANKED"; seat: Seat; by: Seat; why: "MAHJONGG" | "NEXT_IN_TURN" }
  | { type: "CHANGED"; seat: Seat; tiles: Tile[]; exposure: number }
  | { type: "EXCHANGED"; seat: Seat; owner: Seat; exposure: number; tile: Tile }
  | { type: "FALSE_MAHJONGG"; seat: Seat; tiles: Tile[] }
  | { type: "DIED"; seat: Seat; by: Seat; why: "FALSE_MAHJONGG" | "IMPOSSIBLE" | "BAD_EXPOSURE" }
  | { type: "BAD_CHALLENGE"; seat: Seat; target: Seat; points: number }
  | { type: "HAND_OVER"; result: HandResult }
  | { type: "MATCH_OVER"; winners: Seat[] };

export interface SeatState {
  name: string;
  /** Hidden. A drawn tile is always last. */
  rack: Tile[];
  exposures: Exposure[];
  dead: boolean;
  score: number;
  /** Hands won in this match. */
  wins: number;
  /** Wrong "your hand is dead" calls in this hand. */
  wrongChallenges: number;
  /** Hidden: this player's own passes in this hand. */
  passes: Pass[];
}

export interface Charleston {
  /** 0-5, see PASSES. */
  step: number;
  /** Hidden: what each seat chose (null: still choosing). */
  chosen: (Tile[] | null)[];
  votes: (boolean | null)[];
  secondStopped: boolean;
}

export type Claim = Extract<Action, { type: "MAHJONGG" }>;
export type Answer = { type: "CALL"; tiles: Tile[] } | Claim | { type: "SKIP" };

export interface CallWindow {
  from: Seat;
  tile: Tile;
  /** Hidden: who could use the tile, so who the game is asking. */
  asked: Seat[];
  /** Hidden until it's settled. */
  answers: (Answer | null)[];
  /** Who said "wait". Public. */
  waits: boolean[];
  /** The next player has already tapped the wall. Hidden: it would show they don't want the tile. */
  drawNext: boolean;
  /** Somebody has let this tile go after calling it. That works once. */
  undone: boolean;
}

export interface Turn {
  seat: Seat;
  /** How they got their 14th tile. */
  via: "DEAL" | "DRAW" | "CALL";
  /** The hidden tile they drew (-1 after a call, and before drawing). */
  drawn: Tile;
  /** Jokers they got by exchange this turn. */
  gotJokers: number;
  /** The called tile already completed their hand, so its discarder pays, whatever they exchange afterwards. */
  wasComplete: boolean;
  /** Has taken back a discard this turn. */
  tookBack: boolean;
  /** Hidden. At a Learning table, how things were before a call, or before a discard nobody took (`window`: null), in case it was a slip. */
  undo: { window: CallWindow | null; turn: Omit<Turn, "undo"> } | null;
}

export interface GameState {
  version: number;
  options: GameOptions;
  /** Hidden: whoever knows this knows every tile. */
  random: Dice;
  phase: Phase;
  /** 1 for the first hand of the match. */
  hand: number;
  east: Seat;
  dice: number[];
  /** Hidden. The next tile drawn is the LAST one. */
  wall: Tile[];
  seats: SeatState[];
  charleston: Charleston;
  discards: Discard[];
  turn: Turn;
  window: CallWindow | null;
  ready: boolean[];
  /** Scores when this hand began. */
  startScores: number[];
  result: HandResult | null;
  history: HandRecord[];
  /** What the last action caused. Emptied at the start of every action. */
  events: GameEvent[];
}

/** What one player can fairly see. */
export interface SeatView {
  seat: Seat;
  options: GameOptions;
  phase: Phase;
  hand: number;
  east: Seat;
  /** Tiles left in the wall. */
  wallCount: number;
  /** Your own tiles; a drawn tile is last. */
  rack: Tile[];
  /** Your own passes in this hand. */
  passes: Pass[];
  seats: { name: string; exposures: Exposure[]; count: number; dead: boolean; score: number }[];
  discards: Discard[];
  charlestonStep: number;
  /** Whose turn it is, how they got their last tile, and whether they exchanged a joker. */
  turn: { seat: Seat; via: Turn["via"]; gotJokers: number };
  /** The discard everybody is deciding about, and who said "wait". */
  window: { from: Seat; tile: Tile; waits: boolean[] } | null;
  /** The game is waiting for YOU. */
  asked: boolean;
  /** What you've already sent while the others still choose. You may send another until everyone has. */
  answer: Action | null;
}

/** A prepared deal, for the guided first hand. */
export interface Setup {
  east?: Seat;
  /** All 152 tiles in the order they're taken: East's first four, and so on. */
  tiles?: Tile[];
}

export type ActResult = { ok: true; state: GameState } | { ok: false; reason: Reason };
