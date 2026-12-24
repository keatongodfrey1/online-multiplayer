/**
 * Tic-Tac-Toe room (the Fade version): first to three rounds, two players, one
 * of whom can be a computer. The rules live in shared/.../tictactoe/fade.ts;
 * this room owns whose turn it is, the clock, the match and the computer's pace.
 */
import type { Client, Delayed } from "colyseus";
import {
  type BasePlayer,
  botCell,
  EndReason,
  FADE_LEVELS,
  FADE_MAX_ROUNDS,
  FADE_ROUND_CAP,
  FADE_WINS_NEEDED,
  type FadeLevel,
  type FadeRound,
  legalCells,
  openRound,
  Phase,
  place,
  RoundResult,
  scrambledRound,
  type Side,
  TICTACTOE,
  TicTacToeMsg,
  TicTacToePlayer,
  TicTacToeState,
  TTT_ROUND_PAUSE_MS,
  TTT_TURN_SECONDS,
} from "@backbone/shared";
import { BaseGameRoom } from "../../framework/BaseGameRoom.js";

/** Total time a player may be disconnected per match, against another person. */
const AWAY_SECONDS = 120;

export class TicTacToeRoom extends BaseGameRoom<TicTacToeState> {
  state = new TicTacToeState();
  readonly minPlayers = 2;
  readonly maxPlayers = 2;
  override supportsBots = true;
  // Quitting (or staying away too long) hands the win to the other player.
  protected override lastPlayerWins = true;

  /** The round being played; the synced state is a copy of it. */
  private fade: FadeRound = openRound(0);
  private matches = 0;
  /** The computer's next move, or the pause between rounds. */
  private pending?: Delayed;
  private ticker?: Delayed;

  // Pacing, as fields so tests can shorten them.
  private turnSeconds = TTT_TURN_SECONDS;
  private secondMs = 1000;
  private roundPauseMs = TTT_ROUND_PAUSE_MS;
  private botThinkMs = 900;
  /** Extra time for the four opening marks of a scrambled round to land. */
  private scrambleMs = 1900;

  protected createPlayer(): TicTacToePlayer {
    return new TicTacToePlayer();
  }

  protected override onRoomCreate(): void {
    this.onMessage(TicTacToeMsg.MOVE, (client, payload: unknown) => this.handleMove(client, payload));
  }

  protected override onBotAdded(bot: BasePlayer, options: unknown): void {
    const asked = (options as { level?: unknown } | null | undefined)?.level;
    (bot as TicTacToePlayer).level = FADE_LEVELS.find((level) => level === asked) ?? "easy";
  }

  protected onGameStart(): void {
    // Full re-init - this also runs on rematch.
    this.stopTimers();
    for (const p of this.players()) p.score = 0;
    // Nobody is kept waiting by someone who is away from a game with a computer.
    this.awayBudgetSeconds = this.players().some((p) => p.isBot) ? undefined : AWAY_SECONDS;
    this.state.round = 0;
    this.matches++;
    this.ticker = this.clock.setInterval(() => this.tick(), this.secondMs);
    this.startRound();
  }

  protected override onGameEnded(): void {
    this.stopTimers();
    this.state.currentTurn = "";
    this.state.secondsLeft = 0;
  }

  private stopTimers(): void {
    this.pending?.clear();
    this.ticker?.clear();
  }

  // ---- rounds ---------------------------------------------------------------

  private startRound(): void {
    this.state.round++;
    // The starter changes every round, and every match.
    const starter = ((this.state.round + this.matches) % 2) as Side;
    const scrambled = this.state.round > 1;
    this.fade = scrambled ? scrambledRound(starter) : openRound(starter);
    this.state.roundResult = RoundResult.PLAYING;
    this.state.lastCell = "";
    this.state.goneCell = "";
    this.beginTurn(scrambled ? this.scrambleMs : 0);
  }

  private beginTurn(delayMs = 0): void {
    this.showBoard();
    const player = this.playerAt(this.fade.turn);
    this.state.currentTurn = player?.sessionId ?? "";
    this.state.secondsLeft = this.turnSeconds + Math.ceil(delayMs / 1000);
    if (!player?.isBot) return;
    this.pending = this.clock.setTimeout(
      () => this.play(botCell(this.fade, player.level as FadeLevel)),
      this.botThinkMs + delayMs
    );
  }

  /** Once a second: the clock of the player to move, unless they are away. */
  private tick(): void {
    const player = this.state.players.get(this.state.currentTurn);
    if (!player || player.isBot || !player.connected) return;
    if (this.state.secondsLeft > 0) this.state.secondsLeft--;
    if (this.state.secondsLeft > 0) return;
    // Out of time: the game places a mark. (Skipping would be an advantage.)
    const cells = legalCells(this.fade);
    this.play(cells[Math.floor(Math.random() * cells.length)]!);
  }

  private handleMove(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.PLAYING) return;
    if (this.state.currentTurn !== client.sessionId) return;
    const cell = (payload as { cell?: unknown } | null | undefined)?.cell;
    if (typeof cell !== "number" || !legalCells(this.fade).includes(cell)) return;
    this.play(cell);
  }

  private play(cell: number): void {
    const side = this.fade.turn;
    const { round, gone, line, dud } = place(this.fade, cell);
    this.fade = round;
    this.state.lastCell = String(cell);
    this.state.goneCell = gone < 0 ? "" : String(gone);
    if (!line && !dud) return this.beginTurn();

    this.showBoard();
    this.state.currentTurn = "";
    this.state.secondsLeft = 0;
    this.state.roundResult = dud ? RoundResult.DUD : side === 0 ? RoundResult.X : RoundResult.O;
    if (line) this.playerAt(side)!.score++;

    const outcome = this.matchOutcome();
    if (outcome) this.endGame(outcome);
    else this.pending = this.clock.setTimeout(() => this.startRound(), this.roundPauseMs);
  }

  /** The end reason once the match is decided. */
  private matchOutcome(): string | undefined {
    const [x, o] = [this.playerAt(0)?.score ?? 0, this.playerAt(1)?.score ?? 0];
    if (Math.max(x, o) < FADE_WINS_NEEDED && this.state.round < FADE_MAX_ROUNDS) return undefined;
    return x === o ? EndReason.DRAW : this.winBySeat(x > o ? 0 : 1);
  }

  private showBoard(): void {
    this.state.xMarks = this.fade.marks[0].join("");
    this.state.oMarks = this.fade.marks[1].join("");
    this.state.marksLeft = FADE_ROUND_CAP - this.fade.placed;
  }

  // ---- players --------------------------------------------------------------

  private players(): TicTacToePlayer[] {
    return [...this.state.players.values()] as TicTacToePlayer[];
  }

  private playerAt(seat: number): TicTacToePlayer | undefined {
    return this.players().find((p) => p.seat === seat);
  }
}

export { TICTACTOE };
