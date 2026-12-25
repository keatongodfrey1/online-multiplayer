/**
 * Tic-Tac-Toe (the Fade version) - shared schema + messages.
 * The rules are in fade.ts; the room copies each move into this state.
 */
import { type } from "@colyseus/schema";
import { BasePlayer, BaseState } from "../../state.js";

export * from "./fade.js";

export const TICTACTOE = "tictactoe";

/** Client -> server messages. */
export const TicTacToeMsg = {
  /** Place a mark. Payload: { cell: 0-8 } (row by row). */
  MOVE: "ttt/move",
} as const;

export interface TicTacToeMovePayload {
  cell: number;
}

/** Seconds per turn. When they run out the game places a mark for the player. */
export const TTT_TURN_SECONDS = 15;
/** How long the winning line (or a dud round) stays up before what comes next. */
export const TTT_ROUND_PAUSE_MS = 2600;

/** What the last round came to (TicTacToeState.roundResult). */
export const RoundResult = { PLAYING: "", X: "x", O: "o", DUD: "dud" } as const;

export class TicTacToePlayer extends BasePlayer {
  /** Rounds won this match. */
  @type("uint8") score = 0;
  /** Computer players only: "easy" | "medium" | "hard". */
  @type("string") level = "";
}

export class TicTacToeState extends BaseState {
  /** Each side's squares as digits, oldest first ("048"). X is seat 0. */
  @type("string") xMarks = "";
  @type("string") oMarks = "";
  /** sessionId of the player to move; "" between rounds. */
  @type("string") currentTurn = "";
  /** 1-based. From round 2 the board opens with two marks each. */
  @type("uint8") round = 0;
  /** RoundResult: how the round on the board ended, "" while it is being played. */
  @type("string") roundResult = "";
  /** Marks still to place before the round ends with nobody scoring. */
  @type("uint8") marksLeft = 0;
  /** Seconds the player to move has left. Stands still while they are disconnected. */
  @type("uint8") secondsLeft = 0;
  /** The newest mark's square and the one that vanished for it, as digits; "" = none. */
  @type("string") lastCell = "";
  @type("string") goneCell = "";
}
