/**
 * Tic-Tac-Toe view (the Fade version). Draws the synced state and sends one
 * message; everything that moves is worked out from what changed since the last
 * patch, so a refresh shows the same board without replaying anything.
 *
 * The temple board is a stand-in until the painted art and Fade's own
 * full-screen screens arrive.
 */
import type { Room } from "@colyseus/sdk";
import {
  type BaseState,
  FADE_MARKS,
  FADE_WINS_NEEDED,
  type FadeRound,
  legalCells,
  LobbyMsg,
  Phase,
  RoundResult,
  type Side,
  TicTacToeMsg,
  type TicTacToePlayer,
  type TicTacToeState,
  winningLine,
} from "@backbone/shared";
import type { GameView, GameViewContext, LobbySettingsContext } from "../../framework/GameView.js";
import { escapeHtml } from "../../framework/dom.js";
import { isMuted, setMuted, turnChime } from "../../framework/turnAlert.js";
import { PIECE_DEFS, PIECES } from "./pieces.js";
import { sounds, unlockSound } from "./sounds.js";
import "./tictactoe.css";

type TttRoom = Room<any, TicTacToeState>;

const CELL_NAMES = [
  "Top left", "Top middle", "Top right",
  "Middle left", "Centre", "Middle right",
  "Bottom left", "Bottom middle", "Bottom right",
];
const LEVEL_NAMES: Record<string, string> = { easy: "Easy", medium: "Medium", hard: "Hard" };
/** Between the four opening marks of a scrambled round. */
const DROP_MS = 380;
const LOW_SECONDS = 5;

const digits = (text: string): number[] => [...text].map(Number);
const stillPlease = (): boolean => matchMedia("(prefers-reduced-motion: reduce)").matches;

export class TicTacToeView implements GameView {
  private root?: HTMLElement;
  private room?: TttRoom;
  private ctx?: GameViewContext;
  private cells: HTMLButtonElement[] = [];
  private timers: ReturnType<typeof setTimeout>[] = [];
  /** What the last draw showed, to tell what is new. */
  private seen?: { round: number; marksLeft: number; result: string; turn: string; seconds: number };
  /** Opening marks of a scrambled round that haven't dropped in yet. */
  private hidden = new Set<number>();
  /** The square just tapped, until the server answers. */
  private sent = -1;
  private hint = "";
  /** Has this player seen one of their own marks vanish yet? */
  private taught = false;
  private readonly onState = () => this.render();

  mount(root: HTMLElement, room: Room<any, BaseState>, ctx: GameViewContext): void {
    this.root = root;
    this.room = room as unknown as TttRoom;
    this.ctx = ctx;
    root.innerHTML = `
      <div class="ttt">
        ${PIECE_DEFS}
        <div class="ttt-side">
          <div class="ttt-pods">${[0, 1].map((s) => `<div class="ttt-pod" data-side="${s}"><i>${PIECES[s]}</i><b></b><small></small><span class="ttt-pips">${"<u></u>".repeat(FADE_WINS_NEEDED)}</span></div>`).join("")}</div>
          <p class="ttt-say" id="ttt-status"></p>
          <div class="ttt-clock" aria-hidden="true"><i></i><b></b></div>
          <p class="ttt-heard" role="status"></p>
        </div>
        <div class="ttt-slab">
          <div class="ttt-grid" role="group" aria-label="Board">${CELL_NAMES.map((_, c) => `<button type="button" class="ttt-cell" data-cell="${c}" tabindex="${c === 4 ? 0 : -1}"></button>`).join("")}</div>
          <svg class="ttt-beam" viewBox="0 0 300 300" aria-hidden="true"></svg>
          <div class="ttt-fx" aria-hidden="true"></div>
        </div>
        <button type="button" class="ttt-mute"></button>
      </div>`;
    this.cells = [...root.querySelectorAll<HTMLButtonElement>(".ttt-cell")];
    const grid = this.$(".ttt-grid");
    grid.addEventListener("click", (e) => {
      const cell = (e.target as HTMLElement).closest<HTMLElement>(".ttt-cell");
      if (cell) this.tap(Number(cell.dataset.cell));
    });
    grid.addEventListener("keydown", (e) => this.arrow(e));
    root.addEventListener("pointerdown", unlockSound);
    root.addEventListener("keydown", unlockSound);
    const mute = this.$<HTMLButtonElement>(".ttt-mute");
    const showMute = () => (mute.textContent = isMuted() ? "Sound off" : "Sound on");
    mute.addEventListener("click", () => {
      setMuted(!isMuted());
      showMute();
    });
    showMute();
    this.room.onStateChange(this.onState);
    this.render();
  }

  unmount(): void {
    this.room?.onStateChange.remove(this.onState);
    this.root?.removeEventListener("pointerdown", unlockSound);
    this.root?.removeEventListener("keydown", unlockSound);
    this.clearTimers();
    this.root = undefined;
    this.room = undefined;
  }

  // ---- input ----------------------------------------------------------------

  private tap(cell: number): void {
    const state = this.room?.state;
    if (!state || !this.root) return;
    if (this.canTake(cell)) {
      this.sent = cell;
      this.hint = "";
      this.room!.send(TicTacToeMsg.MOVE, { cell });
      this.render();
      return;
    }
    if (state.currentTurn !== this.ctx!.mySessionId || this.sent >= 0) return;
    sounds.no();
    const button = this.cells[cell]!;
    button.classList.add("nope");
    this.later(() => button.classList.remove("nope"), 250);
    if (!state.xMarks && !state.oMarks) this.hint = "Start in the middle or a corner";
    this.render();
  }

  /** Arrow keys move between squares; focus never leaves the board after a move. */
  private arrow(e: KeyboardEvent): void {
    const step = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [-1, 0], ArrowDown: [1, 0] }[e.key];
    if (!step) return;
    e.preventDefault();
    const from = Number((e.target as HTMLElement).dataset.cell);
    const row = Math.floor(from / 3) + step[0]!;
    const col = (from % 3) + step[1]!;
    if (row < 0 || row > 2 || col < 0 || col > 2) return;
    this.cells.forEach((c) => (c.tabIndex = -1));
    const to = this.cells[row * 3 + col]!;
    to.tabIndex = 0;
    to.focus();
  }

  private asRound(state: TicTacToeState): FadeRound {
    const turn = (state.players.get(state.currentTurn)?.seat ?? 0) as Side;
    return { marks: [digits(state.xMarks), digits(state.oMarks)], turn, placed: 0 };
  }

  private canTake(cell: number): boolean {
    const state = this.room!.state;
    return (
      state.phase === Phase.PLAYING &&
      state.currentTurn === this.ctx!.mySessionId &&
      this.sent < 0 &&
      this.hidden.size === 0 &&
      legalCells(this.asRound(state)).includes(cell)
    );
  }

  // ---- drawing --------------------------------------------------------------

  private render(): void {
    const state = this.room?.state;
    if (!this.root || !state?.players || !state.round) return;
    const before = this.seen;
    this.seen = {
      round: state.round,
      marksLeft: state.marksLeft,
      result: state.roundResult,
      turn: state.currentTurn,
      seconds: state.secondsLeft,
    };
    const newRound = !!before && before.round !== state.round;
    const newMark = !!before && !newRound && state.marksLeft < before.marksLeft;
    if (newRound || newMark) {
      this.sent = -1;
      this.hint = "";
    }
    if (newRound) this.dropOpeningMarks(state);
    this.drawCells(state);
    this.drawPods(state);
    this.drawClock(state);
    if (newMark) this.playMark(state);
    if (state.roundResult && state.roundResult !== before?.result) this.playResult(state, !!before);
    this.say(state, newRound, newMark);

    const mine = state.currentTurn === this.ctx!.mySessionId;
    const rival = [...state.players.values()].find((p) => p.sessionId !== this.ctx!.mySessionId);
    if (before && mine && before.turn !== state.currentTurn && !rival?.isBot) turnChime();
    if (before && mine && state.secondsLeft < before.seconds && state.secondsLeft <= LOW_SECONDS) sounds.tick();
  }

  private drawCells(state: TicTacToeState): void {
    const marks = [digits(state.xMarks), digits(state.oMarks)];
    const line = winningLine(marks[0]!) ?? winningLine(marks[1]!);
    const playing = !state.roundResult;
    this.cells.forEach((button, c) => {
      const side = this.hidden.has(c) ? -1 : marks.findIndex((m) => m.includes(c));
      const key = side < 0 ? "" : String(side);
      if (button.dataset.side !== key) {
        button.dataset.side = key;
        button.innerHTML = side < 0 ? "" : PIECES[side]!;
      }
      const next = playing && side >= 0 && marks[side]!.length === FADE_MARKS && marks[side]![0] === c;
      const theirTurn = state.players.get(state.currentTurn)?.seat;
      const open = this.canTake(c);
      button.classList.toggle("next", next);
      button.classList.toggle("now", next && side === theirTurn);
      button.classList.toggle("new", side >= 0 && String(c) === state.lastCell);
      button.classList.toggle("won", line?.includes(c) ?? false);
      button.classList.toggle("open", open);
      button.classList.toggle("sent", this.sent === c);
      button.setAttribute("aria-disabled", String(!open));
      button.setAttribute("aria-label", `${CELL_NAMES[c]}, ${side < 0 ? "empty" : side ? "O" : "X"}${next ? ", vanishes next" : ""}`);
    });
  }

  private drawPods(state: TicTacToeState): void {
    this.root!.querySelectorAll<HTMLElement>(".ttt-pod").forEach((pod) => {
      const side = Number(pod.dataset.side);
      const player = this.at(side);
      const me = player?.sessionId === this.ctx!.mySessionId;
      pod.classList.toggle("on", !!player && player.sessionId === state.currentTurn);
      pod.querySelector("b")!.textContent = player?.nickname ?? "";
      pod.querySelector("small")!.textContent = me ? "You" : player?.isBot ? (LEVEL_NAMES[player.level] ?? "") : "";
      pod.querySelectorAll("u").forEach((pip, i) => pip.classList.toggle("lit", i < (player?.score ?? 0)));
    });
  }

  private drawClock(state: TicTacToeState): void {
    const clock = this.$(".ttt-clock");
    const player = state.players.get(state.currentTurn);
    const running = !!player && !player.isBot && state.secondsLeft > 0;
    clock.classList.toggle("off", !running);
    clock.classList.toggle("low", running && state.secondsLeft <= LOW_SECONDS);
    clock.classList.toggle("held", running && !player!.connected);
    clock.querySelector("b")!.textContent = running ? String(state.secondsLeft) : "";
    clock.querySelector<HTMLElement>("i")!.style.width = `${Math.min(100, (state.secondsLeft / 15) * 100)}%`;
  }

  private say(state: TicTacToeState, newRound: boolean, newMark: boolean): void {
    const me = this.me();
    const mover = state.players.get(state.currentTurn) as TicTacToePlayer | undefined;
    const mySide = me?.seat ?? -1;
    let text: string;
    if (state.roundResult === RoundResult.DUD) text = "Out of marks. Nobody scores!";
    else if (state.roundResult) {
      const side = state.roundResult === RoundResult.X ? 0 : 1;
      text = side === mySide ? "Three in a row! You score!" : `${this.at(side)?.nickname ?? "They"} got three in a row`;
    } else if (this.hidden.size) text = `Round ${state.round}. Head start: two marks each!`;
    else if (this.hint) text = this.hint;
    else if (mover && mover.sessionId === me?.sessionId) {
      const myMarks = mySide === 0 ? state.xMarks : state.oMarks;
      const left = state.marksLeft <= 6 ? `${state.marksLeft} marks left. ` : "";
      const full = myMarks.length === FADE_MARKS;
      text =
        left +
        (!state.xMarks && !state.oMarks
          ? "Your turn: middle or a corner"
          : full && !this.taught
            ? "Only 3 each! Your oldest breaks"
            : "Your turn");
    } else text = mover ? `${mover.nickname}'s turn` : "";
    this.$(".ttt-say").textContent = text;

    // For screen readers: what happened, then whose turn it is.
    if (!newRound && !newMark && !state.roundResult && this.$(".ttt-heard").textContent) return;
    const cell = CELL_NAMES[Number(state.lastCell)];
    const mark = digits(state.xMarks).includes(Number(state.lastCell)) ? "X" : "O";
    const names = (cells: string) => digits(cells).map((c) => CELL_NAMES[c]).join(" and ");
    const news = newRound
      ? `Round ${state.round}. X on ${names(state.xMarks)}. O on ${names(state.oMarks)}. `
      : newMark
        ? `${mark} on ${cell}. ${state.goneCell ? `${CELL_NAMES[Number(state.goneCell)]} vanished. ` : ""}`
        : "";
    const heard = `${news}${this.hidden.size ? (mover?.sessionId === me?.sessionId ? "Your turn" : `${mover?.nickname}'s turn`) : text}`;
    if (this.$(".ttt-heard").textContent !== heard) this.$(".ttt-heard").textContent = heard;
  }

  // ---- moments --------------------------------------------------------------

  /** A new mark lands, then the old one it replaced breaks up. */
  private playMark(state: TicTacToeState): void {
    const cell = Number(state.lastCell);
    const side = digits(state.xMarks).includes(cell) ? 0 : 1;
    this.land(cell, side);
    if (!state.goneCell) return;
    if (side === this.me()?.seat) this.taught = true;
    const gone = Number(state.goneCell);
    sounds.vanish(0.3);
    if (stillPlease()) return;
    const box = this.boxOf(gone);
    const ghost = document.createElement("div");
    ghost.className = "ttt-ghost";
    ghost.innerHTML = PIECES[side]!;
    ghost.style.cssText = `left:${box.x}px;top:${box.y}px;width:${box.w}px;height:${box.w}px`;
    this.$(".ttt-fx").append(ghost);
    this.later(() => this.sparks(gone, side, 16), 380);
    this.later(() => ghost.remove(), 700);
  }

  private land(cell: number, side: number): void {
    const button = this.cells[cell]!;
    button.classList.remove("land");
    void button.offsetWidth; // restart the animation
    button.classList.add("land");
    this.later(() => button.classList.remove("land"), 400);
    sounds.land(side, stillPlease() ? 0 : 0.12);
    this.shake();
  }

  /** Rounds from the second on: the opening marks drop in one at a time. */
  private dropOpeningMarks(state: TicTacToeState): void {
    this.clearTimers();
    this.$(".ttt-beam").innerHTML = "";
    this.$(".ttt-fx").innerHTML = "";
    const x = digits(state.xMarks);
    const o = digits(state.oMarks);
    this.hidden = new Set([...x, ...o]);
    [x[0], o[0], x[1], o[1]].forEach((cell, i) => {
      if (cell === undefined) return;
      this.later(() => {
        this.hidden.delete(cell);
        this.render();
        this.land(cell, i % 2);
      }, DROP_MS * (i + 1));
    });
  }

  private playResult(state: TicTacToeState, live: boolean): void {
    if (state.roundResult === RoundResult.DUD) {
      if (live) sounds.dud();
      return;
    }
    const side = state.roundResult === RoundResult.X ? 0 : 1;
    const line = winningLine(digits(side === 0 ? state.xMarks : state.oMarks));
    if (!line) return;
    const show = () => {
      const at = (c: number) => [(c % 3) * 100 + 50, Math.floor(c / 3) * 100 + 50] as const;
      const [a, b] = [at(line[0]), at(line[2])];
      const over = [(b[0] - a[0]) * 0.17, (b[1] - a[1]) * 0.17];
      const path = `x1="${a[0] - over[0]!}" y1="${a[1] - over[1]!}" x2="${b[0] + over[0]!}" y2="${b[1] + over[1]!}" pathLength="1"`;
      this.$(".ttt-beam").innerHTML = `<line class="s${side}" ${path}/><line class="core" ${path}/>`;
      if (!live) return;
      line.forEach((c, i) => this.later(() => this.sparks(c, side, 14), i * 110));
      this.shake();
      if (side === this.me()?.seat) sounds.win();
      else sounds.lose();
    };
    if (live) this.later(show, 480); // let the last mark land first
    else show();
  }

  private sparks(cell: number, side: number, count: number): void {
    if (stillPlease() || !this.root) return;
    const box = this.boxOf(cell);
    for (let i = 0; i < count; i++) {
      const bit = document.createElement("i");
      const angle = Math.random() * Math.PI * 2;
      const far = box.w * (0.3 + Math.random() * 0.6);
      bit.className = `s${side}`;
      bit.style.cssText = `left:${box.x + box.w / 2}px;top:${box.y + box.w / 2}px;--x:${Math.cos(angle) * far}px;--y:${Math.sin(angle) * far}px`;
      bit.addEventListener("animationend", () => bit.remove());
      this.$(".ttt-fx").append(bit);
    }
  }

  private shake(): void {
    const slab = this.$(".ttt-slab");
    slab.classList.remove("shake");
    void slab.offsetWidth;
    slab.classList.add("shake");
  }

  /** Where a square sits inside the slab, unaffected by page zoom. */
  private boxOf(cell: number): { x: number; y: number; w: number } {
    const b = this.cells[cell]!;
    return { x: b.offsetLeft, y: b.offsetTop, w: b.offsetWidth };
  }

  // ---- small helpers --------------------------------------------------------

  private me(): TicTacToePlayer | undefined {
    return this.room!.state.players.get(this.ctx!.mySessionId) as TicTacToePlayer | undefined;
  }

  private at(side: number): TicTacToePlayer | undefined {
    return [...this.room!.state.players.values()].find((p) => p.seat === side) as TicTacToePlayer | undefined;
  }

  private $<T extends HTMLElement = HTMLElement>(selector: string): T {
    return this.root!.querySelector<T>(selector)!;
  }

  private later(run: () => void, ms: number): void {
    this.timers.push(setTimeout(() => this.root && run(), ms));
  }

  private clearTimers(): void {
    this.timers.forEach(clearTimeout);
    this.timers = [];
    this.hidden.clear();
  }
}

/** Lobby: the host can play against the computer. */
export function renderTicTacToeLobbySettings(
  container: HTMLElement,
  room: Room<any, BaseState>,
  ctx: LobbySettingsContext
): void {
  const players = [...room.state.players.values()] as TicTacToePlayer[];
  const bot = players.find((p) => p.isBot);
  if (bot) {
    container.innerHTML = `<p class="ttt-lobby-line">${escapeHtml(bot.nickname)} plays at <b>${LEVEL_NAMES[bot.level] ?? ""}</b>. First to ${FADE_WINS_NEEDED} rounds wins.</p>`;
    return;
  }
  const open = players.length < room.state.maxPlayers;
  container.innerHTML = `
    <p class="ttt-lobby-line">You each get three marks. Place a fourth and your oldest breaks. First to ${FADE_WINS_NEEDED} rounds wins.</p>
    ${
      ctx.isHost && open
        ? `<p class="ttt-lobby-line"><b>Play the computer</b></p>
           <div class="ttt-levels">${Object.entries(LEVEL_NAMES).map(([level, name]) => `<button type="button" data-level="${level}">${name}</button>`).join("")}</div>`
        : ""
    }`;
  container.querySelectorAll<HTMLButtonElement>("[data-level]").forEach((button) =>
    button.addEventListener("click", () => room.send(LobbyMsg.ADD_BOT, { level: button.dataset.level }))
  );
}

/** Results: the match score. */
export function renderTicTacToeSummary(container: HTMLElement, room: Room<any, BaseState>): void {
  const players = ([...room.state.players.values()] as TicTacToePlayer[]).sort((a, b) => a.seat - b.seat);
  if (players.length < 2) return;
  container.innerHTML = `<p class="ttt-final">${players.map((p) => `<span>${escapeHtml(p.nickname)} <b>${p.score}</b></span>`).join("")}</p>`;
}
