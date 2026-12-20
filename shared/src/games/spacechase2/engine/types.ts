// Core types for the Space Chase (v2) rules engine. Plain JSON data only:
// the whole GameState is serializable (saves) and every apply is pure.

import type {
  SC2AbilityId,
  SC2Board,
  SC2BotLevel,
  SC2CardKey,
  SC2ColorScheme,
  SC2Settings,
  SC2ShipDesign,
} from "../constants.js";

export type PlayerId = string;

// ---------------------------------------------------------------------------
// Config
// ---------------------------------------------------------------------------

export interface PlayerConfig {
  id: PlayerId;
  nickname: string;
  isBot?: boolean;
  botLevel?: SC2BotLevel;
  shipDesign: SC2ShipDesign;
  colorScheme: SC2ColorScheme;
  /** Ignored (forced null) when settings.abilitiesOn is false. */
  ability: SC2AbilityId | null;
}

export interface GameConfig {
  players: PlayerConfig[];
  settings?: Partial<SC2Settings>;
}

// ---------------------------------------------------------------------------
// State
// ---------------------------------------------------------------------------

export interface PlayerState {
  id: PlayerId;
  nickname: string;
  isBot: boolean;
  botLevel: SC2BotLevel | null;
  shipDesign: SC2ShipDesign;
  colorScheme: SC2ColorScheme;
  ability: SC2AbilityId | null;
  /** Uses left for a limited ability (0 for passives / none). */
  abilityUses: number;
  /** 0 = START (off the board), 1..99 on the board, 100 = finished. */
  position: number;
  /** Capped at 3. */
  lostTurns: number;
  extraTurns: number;
  /** Holding the Shield Generator card (public). */
  shield: boolean;
  /** Holding the Space Suit card (public). */
  spaceSuit: boolean;
  sixSevenCount: number;
  /** Total of this player's last normal dice roll (Time Loop source); 0 = none yet. */
  lastRollTotal: number;
  /** Left the game for good (skipped in the rotation, cannot win). */
  gone: boolean;
}

export type ShieldAnswer = "block" | "keep";
export type ThreatKind = "move" | "teleport" | "lose_turns" | "swap" | "black_hole";

export type MoveReason =
  | "dice"
  | "card"
  | "tube"
  | "black_hole"
  | "black_hole_surfer"
  | "tube_rider"
  | "tractor_beam";

/** Who/what caused a step: used for event attribution + the shield rule. */
interface StepSource {
  /** Player whose action caused this (null = nobody, e.g. the board). */
  by: PlayerId | null;
  card?: number;
  ability?: SC2AbilityId;
}

/**
 * One queued unit of resolution. Card / ability / dice effects are expanded
 * into a queue of steps that run in order; a step can pause the queue with an
 * `awaiting` prompt (the Shield "Block?" question, a black-hole landing) and
 * resume exactly where it stopped once answered. Steps are plain data so a
 * paused game still serializes.
 */
export type Step =
  | (StepSource & {
      op: "move";
      player: PlayerId;
      delta: number;
      reason: MoveReason;
      viaDice?: boolean;
      /** Eligible for the Space Suit doubling (the holder's own card move). */
      suit?: boolean;
      /** Steps of one multi-target effect share a batch: every shield holder is asked first. */
      batch?: number;
      shield?: ShieldAnswer;
      /** Skip this step if the previous blockable step was blocked (Fighter Jet). */
      skipIfBlocked?: boolean;
    })
  | (StepSource & { op: "teleport"; player: PlayerId; dest: number; batch?: number; shield?: ShieldAnswer })
  | (StepSource & { op: "lose_turns"; player: PlayerId; amount: number; batch?: number; shield?: ShieldAnswer })
  | (StepSource & { op: "swap"; player: PlayerId; target: PlayerId; batch?: number; shield?: ShieldAnswer })
  | (StepSource & { op: "land"; player: PlayerId; viaDice: boolean })
  | (StepSource & { op: "hole"; player: PlayerId; batch?: number; shield?: ShieldAnswer })
  | (StepSource & { op: "bump"; player: PlayerId })
  | { op: "end_step"; bonus: boolean }
  | { op: "resume_turn" };

export type Awaiting =
  /** Start of a turn: ROLL / DRAW / free ability actions. */
  | { kind: "action"; playerId: PlayerId }
  /** "...then roll" after Shield Generator / Space Suit / Satellite. */
  | { kind: "roll"; playerId: PlayerId; card: number }
  /** Pick one player from `eligible` (for "you go or send" cards, picking yourself = you go). */
  | { kind: "choose_player"; playerId: PlayerId; card: number; eligible: PlayerId[]; destination?: number }
  /** Pick exactly `count` distinct players (Space Kraken, 3-player mode). */
  | { kind: "choose_players"; playerId: PlayerId; card: number; eligible: PlayerId[]; count: number }
  /** Pick an option: 6-7 ("6"|"7", with the chosen target) or Kraken mode ("spread"|"focus"). */
  | { kind: "choose_option"; playerId: PlayerId; card: number; options: string[]; targetId?: PlayerId }
  /** Satellite: put the peeked cards (next-draw first) in a new order. SECRET to playerId. */
  | { kind: "reorder"; playerId: PlayerId; card: number; peek: number[] }
  /** A shield holder is about to be hit: block (use the shield) or keep it. */
  | {
      kind: "shield";
      playerId: PlayerId;
      threat: ThreatKind;
      by: PlayerId | null;
      card?: number;
      ability?: SC2AbilityId;
      /** move: spaces back; lose_turns: turns; teleport: destination space. */
      amount?: number;
      /** Answer to use if the choice timer runs out. */
      defaultAnswer: ShieldAnswer;
    };

export interface TurnInfo {
  playerId: PlayerId;
  kind: "normal" | "doubles" | "extra";
  /** Doubles rolled in a row during this player's current turn chain. */
  doublesStreak: number;
  /** A free ability (Tractor Beam / Warp Swap / EMP) was used this turn. */
  abilityUsed: boolean;
}

export interface RolloffState {
  /** Players who still need to roll in the current roll-off round. */
  pending: PlayerId[];
  /** Each player's roll-off totals, one per attempt (re-rolls append). */
  rolls: Record<PlayerId, number[]>;
}

export type GamePhase = "rolloff" | "playing" | "over";
export type WinReason = "finish" | "turn_limit" | "last_standing" | "abandoned";

export interface GameState {
  engineVersion: string;
  seed: number;
  /** mulberry32 accumulator (full 32-bit; never re-seeded from its own output). */
  rngState: number;
  /** Scripted die faces consumed before the rng (tests only). */
  forcedDice: number[];
  settings: SC2Settings;
  board: SC2Board;
  players: PlayerState[];
  phase: GamePhase;
  rolloff: RolloffState;
  /** Player ids in turn order (set by the roll-off). */
  turnOrder: PlayerId[];
  /** Index into turnOrder of the player whose turn it is. */
  currentIdx: number;
  /** Current round, 1-based (0 during the roll-off). */
  round: number;
  /** Increments every time a turn starts (incl. bonus / extra turns). */
  turnNumber: number;
  turn: TurnInfo | null;
  /** Draw pile; TOP = last element. Server-only (secret order). */
  deck: number[];
  discard: number[];
  reshufflesUsed: number;
  /** The deck ran out with no reshuffles left: dice only. */
  deckEmpty: boolean;
  awaiting: Awaiting | null;
  queue: Step[];
  nextBatch: number;
  /** Whether the most recent blockable step was blocked by a shield. */
  lastBlocked: boolean;
  winner: PlayerId | null;
  winReason: WinReason | null;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

export type Action =
  | { type: "ROLLOFF"; playerId: PlayerId }
  | { type: "ROLL"; playerId: PlayerId; afterburner?: boolean }
  | { type: "DRAW"; playerId: PlayerId }
  | { type: "ABILITY"; playerId: PlayerId; ability: "tractor_beam" | "warp_swap" | "emp_blast"; targetId?: PlayerId }
  | { type: "CHOOSE_PLAYER"; playerId: PlayerId; targetId: PlayerId }
  | { type: "CHOOSE_PLAYERS"; playerId: PlayerId; targetIds: PlayerId[] }
  | { type: "CHOOSE_OPTION"; playerId: PlayerId; option: string }
  | { type: "REORDER"; playerId: PlayerId; order: number[] }
  | { type: "SHIELD"; playerId: PlayerId; answer: ShieldAnswer };

export type ActionType = Action["type"];

// ---------------------------------------------------------------------------
// Events (ordered; the UI animates from these)
// ---------------------------------------------------------------------------

export type DicePurpose = "move" | "robotic_planet" | "time_travel" | "tiebreak";

export type GameEvent =
  | { type: "ROLLOFF_ROLL"; player: PlayerId; dice: number[]; total: number; attempt: number }
  | { type: "ROLLOFF_TIE"; players: PlayerId[]; total: number }
  | { type: "TURN_ORDER"; order: PlayerId[] }
  | { type: "ROUND_START"; round: number; turnLimit: number }
  | { type: "FINAL_ROUND"; round: number }
  | { type: "TURN_START"; player: PlayerId; kind: TurnInfo["kind"]; round: number }
  | { type: "TURN_SKIPPED"; player: PlayerId; lostTurnsLeft: number }
  | { type: "DICE"; player: PlayerId; dice: number[]; total: number; doubles: boolean; purpose: DicePurpose; afterburner: boolean }
  | { type: "DOUBLES"; player: PlayerId; streak: number; bonusTurn: boolean }
  | { type: "MOVE"; player: PlayerId; from: number; to: number; reason: MoveReason | "teleport"; by: PlayerId | null; card?: number; ability?: SC2AbilityId }
  | { type: "BUMP"; player: PlayerId; by: PlayerId; from: number }
  | { type: "SWAP"; player: PlayerId; target: PlayerId; playerFrom: number; targetFrom: number; card?: number; ability?: SC2AbilityId }
  | { type: "CARD_DRAWN"; player: PlayerId; card: number; key: SC2CardKey; name: string }
  | { type: "CARD_KEPT"; player: PlayerId; card: number }
  | { type: "KEPT_CARD_USED"; player: PlayerId; card: number }
  | { type: "SUIT_DOUBLED"; player: PlayerId; base: number; doubled: number }
  | { type: "LOSE_TURNS"; player: PlayerId; amount: number; total: number; by: PlayerId | null; card?: number; ability?: SC2AbilityId }
  | { type: "EXTRA_TURNS"; player: PlayerId; amount: number; total: number }
  | { type: "ABILITY"; player: PlayerId; ability: SC2AbilityId; target?: PlayerId; usesLeft: number }
  | { type: "PROMPT"; player: PlayerId; prompt: Awaiting["kind"]; card?: number }
  | { type: "CHOICE"; player: PlayerId; card: number; choice: string; target?: PlayerId; targets?: PlayerId[] }
  | { type: "BLOCK"; player: PlayerId; threat: ThreatKind; by: PlayerId | null; card?: number; ability?: SC2AbilityId }
  | { type: "SHIELD_KEPT"; player: PlayerId; threat: ThreatKind }
  | { type: "SATELLITE_REORDERED"; player: PlayerId; count: number }
  | { type: "NO_EFFECT"; player: PlayerId; card?: number; reason: string }
  | { type: "DECK_RESHUFFLED"; reshufflesUsed: number; reshufflesLeft: number | "unlimited"; deckSize: number }
  | { type: "DECK_EMPTY" }
  | { type: "TIEBREAK_START"; players: PlayerId[]; position: number }
  | { type: "PLAYER_LEFT"; player: PlayerId }
  | { type: "GAME_OVER"; winner: PlayerId | null; reason: WinReason; standings: PlayerId[] };

export type EventType = GameEvent["type"];

export interface ApplyResult {
  state: GameState;
  events: GameEvent[];
}
