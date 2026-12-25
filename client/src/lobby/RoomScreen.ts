/**
 * Room screen - the generic chrome around every game:
 *  - header with the share code and a leave button
 *  - lobby: live roster, host start/kick controls
 *  - playing: hands the #game-root element to the game's view
 *  - ended: result banner + rematch votes
 *  - "Reconnecting..." overlay during connection drops, and a way back in if
 *    that fails (never a silent trip to the home screen)
 *
 * All of it renders from BaseState, so it works for every game.
 */
import { CloseCode, type Room } from "@colyseus/sdk";
import {
  type BasePlayer,
  type BaseState,
  EndReason,
  LobbyMsg,
  Phase,
  type SeatAnswerPayload,
  type SeatRequestPayload,
  ServerMsg,
} from "@backbone/shared";
import type { GameDefinition, GameView } from "../framework/GameView.js";
import { closeInfoPopover } from "../framework/infoPopover.js";
import { escapeAttr, escapeHtml } from "../framework/dom.js";

export interface RoomScreenHandlers {
  /** Player chose to leave (or was kicked / room closed). */
  onExit(notice?: string): void;
  /** Try to get back in after the connection was lost. Resolves to a function that shows the game. */
  rejoin(): Promise<() => void>;
}

/** Avatar background colours, picked by seat so a player's colour is stable. */
const AVATAR_PALETTE = ["#5b8cff", "#e3b341", "#41c98a", "#e35d6a", "#a98bff", "#3fb6c9"];

export class RoomScreen {
  private root?: HTMLElement;
  private view?: GameView;
  private mountedPhase = "";
  private leaving = false;
  /** Hides the "let them in?" question once the requests stop. */
  private askTimer?: ReturnType<typeof setTimeout>;
  private answeredAsk = 0;
  /** Running while a finished game's board stays up (GameDefinition.endingHoldMs). */
  private holdTimer?: ReturnType<typeof setTimeout>;
  /** Everyone seen here, by seat, so the results can still name someone who has left. */
  private names = new Map<number, string>();

  constructor(
    private room: Room<any, BaseState>,
    private game: GameDefinition,
    private handlers: RoomScreenHandlers
  ) {}

  mount(root: HTMLElement): void {
    this.root = root;
    const own = !!this.game.ownScreens;
    root.innerHTML = `
      <div class="room ${own ? "own-screens" : ""}">
        ${own ? "" : `<header class="room-header">
          <div>
            <span class="game-name">${escapeHtml(this.game.displayName)}</span>
            <span class="room-code" title="Share this code">${escapeHtml(this.room.roomId)}</span>
          </div>
          <button id="leave-btn" class="subtle">Leave</button>
        </header>`}
        <div id="phase-root"></div>
        <div id="seat-request" class="seat-request" role="alertdialog" aria-label="Let a player in" hidden></div>
        <div id="reconnect-overlay" class="overlay" hidden>
          <div class="overlay-box" role="alertdialog" aria-label="Connection"></div>
        </div>
      </div>
    `;

    root.querySelector<HTMLButtonElement>("#leave-btn")?.addEventListener("click", () => {
      if (this.room.state.phase === Phase.PLAYING) {
        if (!confirm("Leave the game? Your seat will be given up.")) return;
      }
      this.exitToHome();
    });

    this.room.onStateChange(() => this.render());

    // A genuine connection drop shows the overlay - unless we are deliberately
    // leaving, in which case we are already on our way home.
    this.room.onDrop(() => {
      if (!this.leaving) this.showReconnecting();
    });
    this.room.onReconnect(() => {
      this.setOverlay(false);
      this.render();
    });

    // The same player opened the game somewhere else in this browser.
    this.room.onMessage(ServerMsg.MOVED, () =>
      this.exitToHome("You're playing this game in another tab. To play here instead, refresh this page.")
    );

    // Kicked by the host. The KICKED message is reliable, but the socket close
    // that follows is not: hosting proxies can turn the server's clean close
    // into an abnormal one, which the SDK would treat as a dropped connection
    // ("Reconnecting..."). So act on the message and head home now.
    this.room.onMessage(ServerMsg.KICKED, (payload?: { reason?: string }) =>
      this.exitToHome(
        payload?.reason === "rematch"
          ? "The others started a new game without you."
          : payload?.reason === "started"
            ? "The host started the game without you."
            : "You were removed from the game by the host."
      )
    );

    this.room.onMessage(ServerMsg.SEAT_REQUEST, (ask: SeatRequestPayload) => this.showSeatRequest(ask));
    this.room.onMessage(ServerMsg.SEAT_REQUEST_OVER, ({ id }: { id: number }) => {
      const el = this.root?.querySelector<HTMLElement>("#seat-request");
      if (el?.dataset.id === String(id)) el.hidden = true;
    });

    this.room.onLeave((code) => {
      if (code === CloseCode.CONSENTED || code === CloseCode.NORMAL_CLOSURE) this.exitToHome();
      else if (!this.leaving) this.showLost();
    });

    this.render();
  }

  /**
   * Leave the room and return to the arcade - from the Leave button, a
   * kick, or the server closing the connection. We go home on the user's
   * INTENT rather than waiting for the socket to close, because hosting proxies
   * can mangle the server's clean "consented" close into an abnormal one; the
   * SDK would then treat a deliberate leave as a dropped connection and show
   * "Reconnecting...". Disabling reconnection also stops the SDK retrying a
   * room we are done with (and lets the eventual close resolve as a clean
   * leave, which tears the connection down). Idempotent.
   */
  private exitToHome(notice?: string): void {
    if (this.leaving) return;
    this.leaving = true;
    this.room.reconnection.enabled = false;
    void this.room.leave(true);
    this.teardownView();
    this.handlers.onExit(notice);
  }

  /**
   * Someone wants a seat in this game. The request repeats while they wait, so
   * the question also goes away soon after they give up.
   */
  private showSeatRequest(ask: SeatRequestPayload): void {
    const el = this.root?.querySelector<HTMLElement>("#seat-request");
    if (!el || this.answeredAsk === ask.id) return;
    clearTimeout(this.askTimer);
    this.askTimer = setTimeout(() => (el.hidden = true), 6000);
    const shown = JSON.stringify(ask);
    if (!el.hidden && el.dataset.shown === shown) return;
    el.dataset.shown = shown;
    el.dataset.id = String(ask.id);
    el.hidden = false;
    const reply = (allow: boolean, seat?: number): void => {
      const answer: SeatAnswerPayload = { id: ask.id, allow, seat };
      this.room.send(LobbyMsg.SEAT_ANSWER, answer);
      this.answeredAsk = ask.id; // one more request may already be on its way
      el.hidden = true;
    };
    if (this.game.drawSeatRequest) {
      el.className = "";
      this.game.drawSeatRequest(el, ask, reply);
      return;
    }
    const who = `<b>${escapeHtml(ask.nickname)}</b>`;
    const seats = ask.seats ?? [];
    const line = !ask.seats
      ? `${who} wants to come back on another device. They'll get the same seat and cards.`
      : seats.length === 1
        ? `${who} wants to join and take ${escapeHtml(seats[0]!.nickname)}'s empty seat.`
        : `${who} wants to join. Which empty seat do they get?`;
    const yes =
      seats.length > 1
        ? seats.map((s) => `<button class="primary" data-seat="${s.index}">${escapeHtml(s.nickname)}'s</button>`).join("")
        : `<button class="primary" data-seat="${seats[0]?.index ?? ""}">Let them in</button>`;
    el.innerHTML = `<p>${line}</p><div class="overlay-btns">${yes}<button class="subtle" data-no>No</button></div>`;
    el.querySelectorAll<HTMLButtonElement>("button").forEach((btn) =>
      btn.addEventListener("click", () => {
        const { seat } = btn.dataset;
        reply(seat !== undefined, seat ? Number(seat) : undefined);
      })
    );
  }

  private showReconnecting(): void {
    const box = this.setOverlay(true);
    if (!box || box.dataset.state === "reconnecting") return;
    box.dataset.state = "reconnecting";
    box.innerHTML = `<p>Reconnecting&hellip;</p><button class="subtle">Leave</button>`;
    box.querySelector("button")!.addEventListener("click", () => this.exitToHome());
  }

  /** The page has stopped trying. Say so, and offer the way back in. */
  private showLost(problem = ""): void {
    const box = this.setOverlay(true);
    if (!box) return;
    box.dataset.state = "lost";
    box.innerHTML = `<p><b>You lost the connection.</b></p>
      <p>${problem ? escapeHtml(problem) : `Check your internet, then get back into game ${escapeHtml(this.room.roomId)}.`}</p>
      <div class="overlay-btns"><button class="primary" data-lost="rejoin">Rejoin</button><button class="subtle" data-lost="leave">Leave</button></div>`;
    box.querySelector('[data-lost="leave"]')!.addEventListener("click", () => this.exitToHome());
    const again = box.querySelector<HTMLButtonElement>('[data-lost="rejoin"]')!;
    again.focus();
    again.addEventListener("click", async () => {
      again.disabled = true;
      again.textContent = "Rejoining…";
      try {
        const enter = await this.handlers.rejoin();
        if (this.leaving) return;
        this.leaving = true;
        this.teardownView();
        enter();
      } catch (error) {
        if (!this.leaving) this.showLost((error as Error).message);
      }
    });
  }

  /** Full re-render of the phase area; cheap at lobby scale. */
  private render(): void {
    // The ⓘ hint popover lives on document.body and anchors to a lobby button
    // that this re-render is about to destroy. Close it first so it can't orphan.
    closeInfoPopover();
    if (!this.root) return;
    const state = this.room.state;
    if (!state || !state.players) return; // first state not arrived yet
    if (state.phase === Phase.LOBBY) this.names.clear(); // only people who were in the game count
    state.players.forEach((p: BasePlayer) => this.names.set(p.seat, p.nickname));
    const phaseRoot = this.root.querySelector<HTMLElement>("#phase-root")!;

    const own = this.game.ownScreens;
    if (own) {
      if (this.mountedPhase === state.phase) return;
      this.mountedPhase = state.phase;
      this.teardownView();
      phaseRoot.innerHTML = `<div id="game-root"></div>`;
      this.view = state.phase === Phase.LOBBY ? own.lobby() : state.phase === Phase.ENDED ? own.results() : this.game.createView();
      this.view.mount(phaseRoot.querySelector<HTMLElement>("#game-root")!, this.room, {
        mySessionId: this.room.sessionId,
        leave: () => this.exitToHome(),
      });
      return;
    }

    if (this.holdingEnding(state)) return;

    if (state.phase === Phase.PLAYING) {
      if (this.mountedPhase !== Phase.PLAYING) {
        this.mountedPhase = Phase.PLAYING;
        this.teardownView();
        phaseRoot.innerHTML = `<div id="game-root"></div><div id="status-bar"></div>`;
        this.view = this.game.createView();
        this.view.mount(phaseRoot.querySelector<HTMLElement>("#game-root")!, this.room, {
          mySessionId: this.room.sessionId,
          leave: () => this.exitToHome(),
        });
      }
      this.renderStatusBar();
      return;
    }

    this.mountedPhase = state.phase;
    this.teardownView();
    if (state.phase === Phase.LOBBY) {
      this.renderLobby(phaseRoot);
    } else if (state.phase === Phase.ENDED) {
      this.renderEnded(phaseRoot);
    }
  }

  /** The game just ended in front of this player: leave the board up for a moment. */
  private holdingEnding(state: BaseState): boolean {
    if (state.phase !== Phase.ENDED) {
      if (this.holdTimer !== undefined) this.mountedPhase = Phase.ENDED; // a rematch needs a fresh view
      this.stopHold();
      return false;
    }
    if (this.holdTimer !== undefined) return true;
    const ms = this.game.endingHoldMs;
    if (!ms || this.mountedPhase !== Phase.PLAYING || state.players.size < state.minPlayers) return false;
    this.holdTimer = setTimeout(() => {
      this.stopHold();
      this.mountedPhase = Phase.ENDED;
      this.render();
    }, ms);
    return true;
  }

  private stopHold(): void {
    clearTimeout(this.holdTimer);
    this.holdTimer = undefined;
  }

  private renderLobby(phaseRoot: HTMLElement): void {
    const state = this.room.state;
    const me = state.players.get(this.room.sessionId);
    const isHost = !!me?.isHost;
    const players = this.sortedPlayers();
    const enough = players.length >= state.minPlayers;
    // Only games that ship a settings renderer get a "Game setup" card; without
    // this guard TicTacToe / Dot Arena would show an empty titled box.
    const hasSettings = typeof this.game.renderLobbySettings === "function";

    phaseRoot.innerHTML = `
      <div class="lobby-screen">
        <div class="lobby-card lobby-invite">
          <div class="lobby-invite-text">
            <div class="lobby-invite-h">Invite your friends 💌</div>
            <div class="lobby-invite-s">They open the same web address and type this code to join.</div>
          </div>
          <div class="codepill">
            <div class="lobby-code">${escapeHtml(state.roomCode)}</div>
            <button id="copy-link" type="button" class="lobby-copy">📋 Copy link</button>
          </div>
        </div>

        <div class="lobby-card">
          <div class="lobby-section-label">
            <span>Players</span><span>${players.length} / ${state.maxPlayers}</span>
          </div>
          <div class="lobby-players">
            ${players.map((p, i) => this.playerRow(p, i, isHost)).join("")}
          </div>
        </div>

        ${
          hasSettings
            ? `<div class="lobby-card">
                 <div class="lobby-section-label">
                   <span>Game setup</span><span>${isHost ? "host sets the dials" : ""}</span>
                 </div>
                 <div id="lobby-settings"></div>
               </div>`
            : ""
        }

        ${
          isHost
            ? `<button id="start-btn" class="lobby-start" ${enough ? "" : "disabled"}>
                 ${enough ? "▶  Start game" : `Waiting for players (need ${state.minPlayers})`}
               </button>`
            : `<p class="lobby-wait">Waiting for the host to start&hellip;</p>`
        }
      </div>
    `;

    if (hasSettings) {
      const settingsEl = phaseRoot.querySelector<HTMLElement>("#lobby-settings");
      if (settingsEl) {
        this.game.renderLobbySettings!(settingsEl, this.room, {
          mySessionId: this.room.sessionId,
          isHost,
        });
      }
    }

    phaseRoot.querySelector<HTMLButtonElement>("#copy-link")?.addEventListener("click", (e) => {
      void this.copyInviteLink(e.currentTarget as HTMLButtonElement, state.roomCode);
    });
    phaseRoot.querySelector<HTMLButtonElement>("#start-btn")?.addEventListener("click", () => {
      this.room.send(LobbyMsg.START, {});
    });
    phaseRoot.querySelectorAll<HTMLButtonElement>(".kick").forEach((btn) => {
      btn.addEventListener("click", () => {
        this.room.send(LobbyMsg.KICK, { sessionId: btn.dataset.session });
      });
    });
  }

  /** One roster row: colour avatar + name + YOU/HOST/AI/reconnecting badges + kick. */
  private playerRow(p: BasePlayer, index: number, isHost: boolean): string {
    const me = p.sessionId === this.room.sessionId;
    const color = this.game.seatColor?.(p.seat, index) ?? AVATAR_PALETTE[p.seat % AVATAR_PALETTE.length];
    const nm = (p.nickname ?? "").trim();
    // [...nm][0] is code-point aware so an emoji first letter isn't split into a
    // lone surrogate (which would render as a "�" in the avatar).
    const initial = escapeHtml(([...nm][0] || "?").toUpperCase());
    const badges =
      (me ? `<span class="lobby-badge lobby-badge-you">YOU</span>` : "") +
      (p.isHost ? `<span class="lobby-badge lobby-badge-host">HOST</span>` : "") +
      (p.isBot ? `<span class="lobby-badge lobby-badge-ai">🤖 AI</span>` : "") +
      (!p.connected ? `<span class="lobby-badge lobby-badge-warn">reconnecting&hellip;</span>` : "");
    const kick =
      isHost && !me
        ? `<button class="kick" data-session="${escapeAttr(p.sessionId)}" aria-label="Remove ${escapeAttr(nm)}">Kick</button>`
        : "";
    return `<div class="lobby-player${p.connected ? "" : " lobby-player--off"}">
      <div class="lobby-avatar" style="background:${color}">${initial}</div>
      <span class="lobby-player-name">${escapeHtml(nm)}</span>
      ${badges}
      ${kick}
    </div>`;
  }

  /**
   * Copy a one-tap join link for this room. The link points at the CLIENT origin
   * (where this app is served) so opening it pre-fills the join code. Clipboard
   * is blocked in insecure contexts (a LAN http dev server), so fall back to the
   * iOS share sheet, then to a read-the-code-aloud prompt (the code is on screen).
   */
  private async copyInviteLink(btn: HTMLButtonElement, code: string): Promise<void> {
    const url = `${location.origin}${location.pathname}?code=${encodeURIComponent(code)}`;
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      /* clipboard unavailable — try the share sheet below */
    }
    if (!ok && typeof navigator.share === "function") {
      try {
        await navigator.share({ text: url });
        ok = true;
      } catch {
        /* user dismissed the share sheet */
      }
    }
    btn.textContent = ok ? "Copied ✓" : "Couldn't copy — read the code aloud";
    setTimeout(() => {
      if (btn.isConnected) btn.textContent = "📋 Copy link";
    }, 2200);
  }

  private renderEnded(phaseRoot: HTMLElement): void {
    const state = this.room.state;
    const players = this.sortedPlayers();
    const votes = players.filter((p) => p.wantsRematch).length;
    const iVoted = !!state.players.get(this.room.sessionId)?.wantsRematch;

    const missing = players.filter((p) => !p.isBot && !p.wantsRematch).map((p) => p.nickname);
    const canSkip = iVoted && state.rematchSkippable && missing.length > 0;

    const reason = state.endReason;
    // Below the minimum nobody can vote a new game in, so don't offer one.
    const enough = players.length >= state.minPlayers;
    const here = new Set(players.map((p) => p.seat));
    const gone = [...this.names].filter(([seat]) => !here.has(seat)).map(([, name]) => name);
    const icon = reason.startsWith(EndReason.WIN_PREFIX)
      ? this.iWon()
        ? "🏆"
        : "🏁"
      : reason === EndReason.DRAW
        ? "🤝"
        : "🏁";

    phaseRoot.innerHTML = `
      <div class="lobby-screen results-screen">
        <div class="lobby-card results-card">
          <div class="results-trophy">${icon}</div>
          <h2 class="results-title">${escapeHtml(this.endReasonText())}</h2>
          <div id="game-summary"></div>
          ${
            enough
              ? `<button id="rematch-btn" class="lobby-start" ${iVoted && !canSkip ? "disabled" : ""}>
                   ${
                     canSkip
                       ? `▶  Start without ${escapeHtml(missing.join(", "))}`
                       : iVoted
                         ? "Waiting for the others&hellip;"
                         : "▶  Play again"
                   }
                 </button>
                 <p class="results-votes">${votes}/${players.length} want a rematch</p>`
              : `<p class="results-votes">${gone.length ? `${escapeHtml(gone.join(" and "))} left the game.` : "Not enough players left to play again."}</p>
          <button id="done-btn" class="lobby-start">Back to the arcade</button>`
          }
        </div>
      </div>
    `;
    this.game.renderGameSummary?.(
      phaseRoot.querySelector<HTMLElement>("#game-summary")!,
      this.room,
      { mySessionId: this.room.sessionId, leave: () => this.exitToHome() }
    );
    phaseRoot.querySelector<HTMLButtonElement>("#rematch-btn")?.addEventListener("click", () => {
      this.room.send(canSkip ? LobbyMsg.REMATCH_SKIP : LobbyMsg.REMATCH, {});
    });
    phaseRoot.querySelector<HTMLButtonElement>("#done-btn")?.addEventListener("click", () => this.exitToHome());
  }

  /** Connection badges shown under the game while playing. */
  private renderStatusBar(): void {
    const bar = this.root?.querySelector<HTMLElement>("#status-bar");
    if (!bar) return;
    const away = this.sortedPlayers().filter((p) => !p.connected);
    bar.innerHTML = away.length
      ? away
          .map(
            (p) => `<span class="badge warn">${escapeHtml(p.nickname)} reconnecting&hellip;</span>`
          )
          .join(" ")
      : "";
  }

  private winningSeat(): number {
    const reason = this.room.state.endReason;
    return reason.startsWith(EndReason.WIN_PREFIX) ? Number(reason.slice(EndReason.WIN_PREFIX.length)) : -1;
  }

  private iWon(): boolean {
    return this.room.state.players.get(this.room.sessionId)?.seat === this.winningSeat();
  }

  private endReasonText(): string {
    const reason = this.room.state.endReason;
    if (reason.startsWith(EndReason.WIN_PREFIX)) {
      if (this.iWon()) return "You win!";
      const winner = this.room.state.winnerName || this.names.get(this.winningSeat());
      return winner ? `${winner} wins!` : "Game over";
    }
    if (reason === EndReason.DRAW) return "It's a draw!";
    if (reason === EndReason.ABANDONED) return "Game over - not enough players left.";
    return "Game over";
  }

  private sortedPlayers(): BasePlayer[] {
    const players: BasePlayer[] = [];
    this.room.state.players.forEach((p: BasePlayer) => players.push(p));
    return players.sort((a, b) => a.seat - b.seat);
  }

  /** Returns the box inside it, for the message. */
  private setOverlay(visible: boolean): HTMLElement | null {
    const overlay = this.root?.querySelector<HTMLElement>("#reconnect-overlay");
    if (!overlay) return null;
    overlay.hidden = !visible;
    const box = overlay.querySelector<HTMLElement>(".overlay-box");
    if (!visible && box) delete box.dataset.state;
    return box;
  }

  private teardownView(): void {
    // Covers phase changes (LOBBY→PLAYING) and leaving: drop any open hint popover
    // so it can't linger over the game or the arcade.
    closeInfoPopover();
    this.stopHold();
    this.view?.unmount();
    this.view = undefined;
  }
}
