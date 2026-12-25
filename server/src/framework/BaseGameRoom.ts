/**
 * BaseGameRoom - the multiplayer backbone every game room extends.
 *
 * Handles everything that is the same for every game:
 *  - join-by-code (the roomId is the 4-letter code), private rooms
 *  - nickname validation, seat assignment, host role + host migration
 *  - lobby -> playing -> ended lifecycle, host-only start, kick, rematch
 *  - disconnect grace periods and seat-preserving reconnection
 *  - room disposal + code release
 *
 * A game subclass provides:
 *  - `state = new ItsOwnState()` (extending BaseState)
 *  - minPlayers / maxPlayers (+ optional allowLateJoin, grace periods)
 *  - createPlayer(seat)  - returns its BasePlayer subtype
 *  - onGameStart()       - MUST fully (re)initialize the game; it is also
 *                          called again on rematch.
 *  - its own onMessage handlers for game moves (register in onRoomCreate)
 *
 * See ADDING_A_GAME.md for the full recipe.
 */
import { Room, type Client, CloseCode, ServerError } from "colyseus";
import {
  type BasePlayer,
  type BaseState,
  ConnectionMsg,
  EndReason,
  JoinError,
  type JoinOptions,
  KEEPALIVE_INTERVAL_MS,
  LobbyMsg,
  NICKNAME_MAX_LENGTH,
  NICKNAME_MIN_LENGTH,
  Phase,
  type SeatOption,
  ServerMsg,
} from "@backbone/shared";
import { OPEN, SeatAsks } from "./SeatAsks.js";
import { cleanNickname, nicknameKey } from "./nickname.js";
import { generateUniqueRoomCode, releaseRoomCode } from "./roomCodes.js";
import "./encoderConfig.js"; // side effect: raise the schema encode buffer (see file)

/**
 * The seat lineup a save carries, used by the framework to gate the resume
 * start and re-seat bots. A game's own SaveSeat is structurally compatible
 * (it may add fields like a bot difficulty, which the game reads itself).
 */
export interface FrameworkSaveSeat {
  nickname: string;
  isBot: boolean;
  /** Had left for good when saved; stays ghost-played on resume. */
  gone: boolean;
}

/** The random ids a device sends: anything else is treated as absent. */
const asSecret = (raw: unknown): string => (typeof raw === "string" && /^[0-9a-f]{32}$/.test(raw) ? raw : "");

export abstract class BaseGameRoom<TState extends BaseState = BaseState> extends Room<{
  state: TState;
}> {
  // ---- per-game configuration -------------------------------------------
  abstract readonly minPlayers: number;
  abstract readonly maxPlayers: number;
  /** Allow joining while a game is in progress (e.g. drop-in arena games). */
  allowLateJoin = false;
  /**
   * Allow the host to seat AI players from the lobby (LobbyMsg.ADD_BOT).
   * The framework only manages the roster entry - playing the bot's turns
   * is entirely the game room's job (key its logic off player.isBot).
   */
  supportsBots = false;
  /**
   * Opt in to save/resume: the host can snapshot a game mid-play and resume
   * it from the lobby. The framework owns the orchestration (SAVE/LOAD
   * messages, the lineup-gated start, bot re-seating); the game implements
   * serializeSave/parseSave/isGameOver/loadedSaveTurnLabel (+ optional
   * onSaveStaged/onLoadedBotSeated/onBotRemoved). See ADDING_A_GAME.md.
   */
  protected supportsSaves = false;
  /**
   * Opt in to mid-game seat reclaim: with allowLateJoin, a newcomer with the
   * room code takes over an autopilot seat. The game implements
   * findReclaimableSeat + reclaimSeat; the framework owns the join policy and
   * the clean rejection when no seat is open.
   */
  protected supportsReclaim = false;
  /** A validated save staged in the lobby, consumed by the next startGame(). */
  protected pendingLoad?: { seats: FrameworkSaveSeat[]; payload: unknown };
  /** Names handed to bots in order; override for themed names. */
  protected botNicknames = ["Botty", "Chip", "Gizmo", "Pixel", "Widget", "Sprocket"];
  /**
   * Seconds a disconnected player's seat is held during a game. 3 minutes is
   * forgiving for real tablets that lock their screen mid-game; it only
   * affects abnormal drops (a consented Leave removes the seat immediately).
   */
  reconnectionGraceSeconds = 180;
  /** Seconds a disconnected player's seat is held in the lobby. */
  lobbyGraceSeconds = 30;
  /** How long people who haven't voted for a rematch get before they can be skipped. */
  rematchSkipSeconds = 15;
  /**
   * Total seconds each player may be disconnected per game, across all their
   * drops. Leave undefined for no total (each drop then gets the full grace
   * period): long games on tablets that fall asleep want that. Set it for short
   * games, where dropping on purpose would otherwise stall the turn clock.
   */
  protected awayBudgetSeconds?: number;
  /** A drop is always held at least this long, so a page refresh never costs the seat. */
  protected minGraceSeconds = 10;
  /** When a leaver ends the game and one player is left, does that player win? */
  protected lastPlayerWins = false;

  // ---- per-game hooks ----------------------------------------------------
  /** Create this game's player object (a BasePlayer subclass instance). */
  protected abstract createPlayer(seat: number): BasePlayer;
  /**
   * Start (or restart, on rematch) the game. Must fully initialize all
   * game-specific state. Phase is already "playing" when this is called.
   */
  protected abstract onGameStart(): void;
  /** Game-specific room setup (register game message handlers here). */
  protected onRoomCreate(options: unknown): void {}
  /**
   * A player joined while the game is in progress (allowLateJoin only). The
   * default implements seat reclaim for games with supportsReclaim: bind the
   * newcomer to a vacated seat, or reject cleanly when none is open. A game
   * can override this for other late-join behavior (e.g. drop-in arenas).
   */
  protected onPlayerJoinedMidGame(player: BasePlayer): void {
    if (!this.supportsReclaim) return;
    const seatIndex = this.findReclaimableSeat(player);
    if (seatIndex < 0) {
      // onJoin already inserted the player; undo it and reject so the SDK
      // surfaces a friendly home-screen message instead of a half-join.
      this.state.players.delete(player.sessionId);
      throw new ServerError(JoinError.GAME_IN_PROGRESS, "This game is already underway with no open seat.");
    }
    this.reclaimSeat(seatIndex, player);
  }
  /** A player disconnected (may still reconnect within the grace period). */
  protected onPlayerDropped(player: BasePlayer): void {}
  /** A dropped player came back. */
  protected onPlayerReconnected(player: BasePlayer): void {}
  /** A player left for good (kicked, quit, or grace period expired). */
  protected onPlayerLeftForGood(player: BasePlayer): void {}
  /**
   * A bot was just seated (LobbyMsg.ADD_BOT). The game may inspect the
   * message payload (e.g. a difficulty choice) and adjust the bot entry.
   */
  protected onBotAdded(bot: BasePlayer, options: unknown): void {}
  /**
   * Game veto for starting (host pressed Start, player count already
   * satisfied). The default holds the lobby while a saved game is staged
   * until the exact saved lineup is present (matching humans by nickname,
   * the right number of bots). A game rarely needs to override this.
   */
  protected canStartGame(): boolean {
    if (!this.pendingLoad) return true;
    const required = new Set(
      this.pendingLoad.seats.filter((s) => !s.isBot && !s.gone).map((s) => s.nickname.toLowerCase())
    );
    const humans = [...this.state.players.values()].filter((p) => !p.isBot);
    if (humans.length !== required.size) return false;
    if (!humans.every((p) => required.has(p.nickname.toLowerCase()))) return false;
    const requiredBots = this.pendingLoad.seats.filter((s) => s.isBot && !s.gone).length;
    return this.state.players.size - humans.length === requiredBots;
  }

  /** Fewest players a start needs. A game may let a loaded save start with fewer. */
  protected playersToStart(): number {
    return this.minPlayers;
  }
  /**
   * Someone left for good mid-game: is that the end of it? By default a game
   * below minPlayers is over. A game that flies on without them (a computer
   * takes the seat) can override this.
   */
  protected endsWhenPlayerLeaves(): boolean {
    return this.state.players.size < this.minPlayers;
  }
  /**
   * Seconds to hold a disconnected player's seat right now, mid-game. A game
   * can hold it longer at times (a paused race); it then calls
   * restartGraceTimers() whenever the answer changes.
   */
  protected graceSecondsInGame(): number {
    return this.reconnectionGraceSeconds;
  }

  // ---- save/resume hooks (reached only when supportsSaves) ---------------
  /** Build the save blob for the host to store (null = not saveable now). */
  protected serializeSave(): object | null {
    return null;
  }
  /** Validate an untrusted save blob; return null to reject it silently. */
  protected parseSave(raw: unknown): { seats: FrameworkSaveSeat[] } | null {
    return null;
  }
  /** Is the game finished? (engine.over vs winner !== null, per game.) */
  protected isGameOver(): boolean {
    return false;
  }
  /** The 1-based turn number shown in the "resuming…" banner. */
  protected loadedSaveTurnLabel(parsed: unknown): number {
    return 1;
  }
  /** A save was just staged: restore any lobby-config it carried. */
  protected onSaveStaged(parsed: unknown): void {}
  /** A bot from the save was just re-seated (e.g. restore its difficulty). */
  protected onLoadedBotSeated(bot: BasePlayer, savedSeat: FrameworkSaveSeat): void {}
  /** A bot is being removed in the lobby (e.g. clear per-bot game state). */
  protected onBotRemoved(sessionId: string): void {}

  // ---- seat-reclaim hooks (reached only when supportsReclaim) ------------
  /** Engine-seat index of a seat this newcomer may take over (their own by name, ideally), or -1 if none. */
  protected findReclaimableSeat(newcomer?: BasePlayer): number {
    return -1;
  }
  /** Bind the newcomer to the seat (rebind mappings, re-grant private view). */
  protected reclaimSeat(seatIndex: number, player: BasePlayer): void {}
  /**
   * A dropped player was let back in on another device. Return their seat index
   * (or -1) after moving anything keyed by the old sessionId; reclaimSeat then
   * binds the new one. Their seat never goes to autopilot in between.
   */
  protected seatForHandover(oldSessionId: string, newSessionId: string): number {
    return -1;
  }
  /**
   * The seats nobody holds any more (their players left for good), for games
   * where the host decides who gets them; reclaimSeat then binds the one they
   * picked. Null = the game lets anyone with the code take the seat
   * findReclaimableSeat names, without asking.
   */
  protected claimableSeats(): SeatOption[] | null {
    return null;
  }
  /**
   * Re-send private data (anything delivered via client.send rather than
   * synced state) to a client that just reconnected. State synced via
   * schema - including StateView-filtered fields - needs no handling here.
   */
  protected syncPrivate(client: Client): void {}

  /** Open requests to be let into a seat. */
  protected readonly seatAsks = new SeatAsks({
    approvers: () => this.approvers(),
    show: (sessionId, payload) => this.clients.getById(sessionId)?.send(ServerMsg.SEAT_REQUEST, payload),
    hide: (sessionId, id) => this.clients.getById(sessionId)?.send(ServerMsg.SEAT_REQUEST_OVER, { id }),
  });
  /** Each player's browser (JoinOptions.deviceId). Private: never sync, save or log these. */
  private devices = new Map<string, string>();
  /** The browsers of people who left this game for good, by nicknameKey. */
  private leaverDevices = new Map<string, string>();
  /** The browsers a seat was moved away from, by nicknameKey. */
  private movedDevices = new Map<string, Set<string>>();
  /** Everyone who has had a seat in this game, by nicknameKey. */
  private humansThisGame = new Set<string>();

  /** Pending reconnection handles, so a kick can cancel one. */
  private pendingReconnections = new Map<string, { reject: Function }>();
  /** When each held seat is given up; restarted if a game starts meanwhile. */
  private graceTimers = new Map<string, ReturnType<typeof setTimeout>>();
  /** Milliseconds each player has been away this game (see awayBudgetSeconds). */
  private awayMs = new Map<string, number>();
  /** When the current game started. */
  private startedAt = 0;

  /** Counts down to rematchSkippable (see updateRematchSkip). */
  private rematchSkipTimer?: { clear(): void };

  /** Server->client keepalive timer (see ConnectionMsg); stopped on dispose. */
  private keepAlive?: ReturnType<typeof setInterval>;

  // ---- lifecycle (final - subclasses use the hooks above) ----------------

  async onCreate(options: unknown) {
    this.roomId = await generateUniqueRoomCode(this.presence);
    this.state.roomCode = this.roomId;
    this.state.minPlayers = this.minPlayers;
    this.state.maxPlayers = this.maxPlayers;
    // One spare connection, so that onJoin itself decides at a full table: a
    // dropped player may be asking for their own seat back.
    this.maxClients = this.maxPlayers + 1;
    // Joining is by code only; keep the room out of generic matchmaking.
    await this.setPrivate();
    // A client flooding messages gets disconnected by the transport.
    this.maxMessagesPerSecond = 60;

    this.onMessage(LobbyMsg.START, (client) => this.handleStart(client));
    this.onMessage(LobbyMsg.KICK, (client, payload: { sessionId?: string }) =>
      this.handleKick(client, payload)
    );
    this.onMessage(LobbyMsg.REMATCH, (client) => this.handleRematch(client));
    this.onMessage(LobbyMsg.REMATCH_SKIP, (client) => this.handleRematchSkip(client));
    this.onMessage(LobbyMsg.SEAT_ANSWER, (client, payload) => this.seatAsks.answer(client.sessionId, payload));
    this.onMessage(LobbyMsg.ADD_BOT, (client, payload) => this.handleAddBot(client, payload));
    if (this.supportsSaves) {
      this.onMessage(LobbyMsg.SAVE, (client) => this.handleSave(client));
      this.onMessage(LobbyMsg.LOAD, (client, payload) => this.handleLoad(client, payload));
    }

    // Connection keepalive (see ConnectionMsg). A quiet WebSocket can be
    // idle-closed by hosting proxies seconds after connecting, so we keep both
    // halves of the socket warm with tiny app-level messages:
    //  - upstream: the client sends HEARTBEAT on an interval; this handler just
    //    accepts it (receiving the bytes is the whole point - it resets the
    //    proxy's idle timer for the client->server direction).
    //  - downstream: we broadcast KEEPALIVE on the same interval below.
    this.onMessage(ConnectionMsg.HEARTBEAT, () => {});

    // unref() so a lingering timer never holds the process open (e.g. tests).
    this.keepAlive = setInterval(
      () => this.broadcast(ConnectionMsg.KEEPALIVE),
      KEEPALIVE_INTERVAL_MS
    );
    this.keepAlive.unref?.();

    this.onRoomCreate(options);
  }

  /**
   * Platform-wide crash-safety net. Colyseus does NOT wrap room callbacks in
   * try/catch UNLESS this hook is defined (it checks for it in the Room
   * constructor); once defined, every onMessage handler, the simulation tick,
   * and clock timers are auto-wrapped and any uncaught throw is routed here
   * instead of tearing the room down — which would drop every player at the
   * table. We log and swallow: the one offending message/tick is dropped, state
   * stays consistent (engine reducers assign only on success, so a throw leaves
   * the prior state intact), and play continues. Games still validate input up
   * front; this is the backstop for the throw that slips past or an engine bug.
   */
  onUncaughtException(error: Error, methodName: string): void {
    // A refused join ("name taken", "waiting for Ann") is an answer, not a crash.
    if (methodName === "onJoin" && (error.cause ?? error) instanceof ServerError) return;
    console.error(
      `[room ${this.roomId}] uncaught exception in ${methodName}: ${error?.message ?? String(error)}`,
      error?.stack ?? "",
    );
  }

  onJoin(client: Client, options?: Partial<JoinOptions>) {
    const nickname = this.validateNickname(options?.nickname);
    const askId = asSecret(options?.askId);
    const deviceId = asSecret(options?.deviceId);
    const closed = askId && this.seatAsks.closedReason(askId);
    if (closed) throw new ServerError(JoinError.SEAT_DENIED, closed);

    if (this.state.phase === Phase.ENDED) {
      throw new ServerError(
        JoinError.GAME_IN_PROGRESS,
        "This game has already finished. Ask the host for a new code."
      );
    }
    const joiningMidGame = this.state.phase === Phase.PLAYING;
    if (joiningMidGame && !this.allowLateJoin) {
      throw new ServerError(
        JoinError.GAME_IN_PROGRESS,
        "This game has already started."
      );
    }
    for (const existing of this.state.players.values()) {
      if (nicknameKey(existing.nickname) === nicknameKey(nickname)) {
        if (joiningMidGame && this.supportsReclaim && !existing.connected && !existing.isBot) {
          this.checkMayReturn(existing, askId, deviceId); // throws unless it's theirs
          this.handOverSeat(existing, client, nickname, deviceId);
          return;
        }
        if (deviceId && this.movedDevices.get(nicknameKey(nickname))?.has(deviceId)) {
          throw new ServerError(JoinError.SEAT_MOVED, "You're playing this game on another device now.");
        }
        throw new ServerError(
          JoinError.DUPLICATE_NICKNAME,
          `Someone here is already called "${existing.nickname}". Pick another name.`
        );
      }
    }

    if (this.state.players.size >= this.maxPlayers) {
      throw new ServerError(JoinError.ROOM_FULL, "This game is full.");
    }

    const open = joiningMidGame && this.supportsReclaim ? this.claimableSeats() : null;
    const taking = open?.length ? this.checkMayTakeSeat(open, nickname, askId, deviceId) : -1;

    const seat = this.lowestFreeSeat();
    const player = this.createPlayer(seat);
    player.sessionId = client.sessionId;
    player.nickname = nickname;
    player.seat = seat;
    player.connected = true;
    player.isHost = this.state.players.size === 0;
    if (player.isHost) {
      this.state.hostSessionId = client.sessionId;
    }
    this.state.players.set(client.sessionId, player);

    if (deviceId) this.devices.set(client.sessionId, deviceId);
    if (taking >= 0) {
      this.reclaimSeat(taking, player);
    } else if (joiningMidGame) {
      this.onPlayerJoinedMidGame(player);
    }
    if (joiningMidGame) this.humansThisGame.add(nicknameKey(nickname));
  }

  /**
   * Colyseus asks this when somebody comes back with a token. If the old
   * connection still looks alive (a second tab, or a refresh the server hasn't
   * noticed) it closes that one, so say why first.
   */
  override checkReconnectionToken(token: string) {
    this.clients.find((c) => c.reconnectionToken === token)?.send(ServerMsg.MOVED, {});
    return this.replaceConnection(token);
  }

  /**
   * The page's own automatic reconnect comes here without the check above. If the
   * signal vanished without a goodbye, the old connection still looks open (we
   * can't ping it, see transport.ts), and Colyseus would wait 15 seconds for it
   * to close and then give up. The token proves it's the same player, so let the
   * old one go now. No MOVED message: this is the same page coming back.
   */
  override hasReservedSeat(sessionId: string, token?: string): boolean {
    if (token && this.clients.getById(sessionId)?.reconnectionToken === token) this.replaceConnection(token);
    return super.hasReservedSeat(sessionId, token);
  }

  /**
   * Let go of the connection that holds this token, to make room for a new one.
   * Colyseus closes the old client a moment later, and by then its `ref` may
   * already be the NEW socket, so tie its leave() to the socket it has now.
   */
  private replaceConnection(token: string) {
    const old = this.clients.find((c) => c.reconnectionToken === token);
    if (old) {
      const socket = old.ref as unknown as { close(code?: number, reason?: string): void };
      old.leave = (code?: number, reason?: string) => socket.close(code, reason);
    }
    return super.checkReconnectionToken(token);
  }

  /**
   * Don't wait here for the player to come back. When Colyseus closes a
   * connection itself, it does so only once this returns, and by then the old
   * client object would point at the player's NEW connection and close that.
   */
  onDrop(client: Client, code?: number) {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;

    player.connected = false;
    this.onPlayerDropped(player);

    // "manual": we time the grace period ourselves, so that a game starting
    // while someone is away can give them the in-game grace instead.
    const { sessionId } = client;
    const reconnection = this.allowReconnection(client, "manual");
    this.pendingReconnections.set(sessionId, reconnection);
    this.armGraceTimer(sessionId);
    const droppedAt = Date.now();
    const settled = () => {
      const away = Date.now() - Math.max(droppedAt, this.startedAt);
      this.awayMs.set(sessionId, (this.awayMs.get(sessionId) ?? 0) + away);
      // They may have dropped again already: that drop has its own timer.
      if (this.pendingReconnections.get(sessionId) !== reconnection) return;
      clearTimeout(this.graceTimers.get(sessionId));
      this.graceTimers.delete(sessionId);
      this.pendingReconnections.delete(sessionId);
    };
    reconnection.then(settled, () => {
      // Grace period expired, the player was kicked, or the room is
      // disposing. onLeave performs the permanent removal too;
      // removePlayerForGood is idempotent either way.
      settled();
      this.removePlayerForGood(sessionId);
    });
    // Success is handled by onReconnect().
  }

  /** (Re)start the countdown on a disconnected player's held seat. */
  private armGraceTimer(sessionId: string): void {
    clearTimeout(this.graceTimers.get(sessionId));
    let seconds = this.lobbyGraceSeconds;
    if (this.state.phase === Phase.PLAYING) {
      seconds = this.graceSecondsInGame();
      if (this.awayBudgetSeconds !== undefined) {
        const left = this.awayBudgetSeconds - (this.awayMs.get(sessionId) ?? 0) / 1000;
        seconds = Math.min(seconds, Math.max(this.minGraceSeconds, left));
      }
    }
    this.graceTimers.set(
      sessionId,
      setTimeout(() => this.pendingReconnections.get(sessionId)?.reject(new Error("grace over")), seconds * 1000)
    );
  }

  /** Count again from now for everyone who is disconnected (the time allowed has changed). */
  protected restartGraceTimers(): void {
    for (const sessionId of this.graceTimers.keys()) this.armGraceTimer(sessionId);
  }

  onReconnect(client: Client) {
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    player.connected = true;
    this.seatAsks.close(`${player.nickname} came back on their first device.`, client.sessionId);
    this.onPlayerReconnected(player);
    this.syncPrivate(client);
  }

  onLeave(client: Client, code?: number) {
    this.removePlayerForGood(client.sessionId);
  }

  async onDispose() {
    if (this.keepAlive) clearInterval(this.keepAlive);
    for (const timer of this.graceTimers.values()) clearTimeout(timer);
    await releaseRoomCode(this.presence, this.roomId);
  }

  // ---- framework actions -------------------------------------------------

  /** End the game. reason: "win:<seat>" | "draw" | "abandoned" (EndReason). */
  protected endGame(reason: string): void {
    if (this.state.phase !== Phase.PLAYING) return;
    this.state.phase = Phase.ENDED;
    const [last] = [...this.state.players.values()];
    const lastStanding = this.lastPlayerWins && this.state.players.size === 1 && last;
    this.state.endReason = reason === EndReason.ABANDONED && lastStanding ? this.winBySeat(last.seat) : reason;
    this.state.winnerName = "";
    for (const p of this.state.players.values()) {
      if (this.state.endReason === this.winBySeat(p.seat)) this.state.winnerName = p.nickname;
    }
    this.seatAsks.close("That game has ended.");
    this.onGameEnded();
  }

  /** Optional hook: stop timers/loops when the game ends. */
  protected onGameEnded(): void {}

  protected winBySeat(seat: number): string {
    return `${EndReason.WIN_PREFIX}${seat}`;
  }

  // ---- internals ----------------------------------------------------------

  private startGame(): void {
    this.state.endReason = "";
    this.state.winnerName = "";
    this.seatAsks.reset();
    this.leaverDevices.clear();
    this.movedDevices.clear();
    this.rememberHumans();
    this.clearRematchSkip();
    this.state.loadedSave = ""; // a staged save is consumed by onGameStart
    for (const player of this.state.players.values()) {
      player.wantsRematch = false;
    }
    this.state.phase = Phase.PLAYING;
    this.startedAt = Date.now();
    this.awayMs.clear();
    // Someone may have dropped in the lobby or on the results: their seat now
    // gets the in-game grace period, not what was left of the short one.
    this.restartGraceTimers();
    if (!this.allowLateJoin) {
      void this.lock();
    }
    this.onGameStart();
  }

  private handleStart(client: Client): void {
    if (this.state.phase !== Phase.LOBBY) return;
    if (client.sessionId !== this.state.hostSessionId) return;
    if (this.state.players.size < this.playersToStart()) return;
    if (!this.canStartGame()) return;
    this.startGame();
  }

  private handleKick(client: Client, payload: { sessionId?: string }): void {
    if (this.state.phase !== Phase.LOBBY) return;
    if (client.sessionId !== this.state.hostSessionId) return;
    const targetId = payload?.sessionId;
    if (!targetId || targetId === client.sessionId) return;
    if (!this.state.players.has(targetId)) return;

    this.ejectPlayer(targetId, {});
  }

  /** Remove someone for good, connected or not, without letting them resume. */
  private ejectPlayer(targetId: string, payload: { reason?: string }): void {
    const target = this.clients.getById(targetId);
    if (target) {
      target.send(ServerMsg.KICKED, payload);
      // Consented close: the kicked player may not reconnect into the seat.
      target.leave(CloseCode.CONSENTED);
    } else {
      // Target is currently disconnected (inside its grace period):
      // cancel the pending reconnection so it cannot rejoin the seat.
      const pending = this.pendingReconnections.get(targetId);
      if (pending) {
        pending.reject(new Error("kicked"));
      } else {
        this.removePlayerForGood(targetId);
      }
    }
  }

  private handleRematch(client: Client): void {
    if (this.state.phase !== Phase.ENDED) return;
    const player = this.state.players.get(client.sessionId);
    if (!player) return;
    player.wantsRematch = true;

    if (this.state.players.size < this.minPlayers) return;
    for (const p of this.state.players.values()) {
      if (!p.wantsRematch && !p.isBot) {
        // bots are always up for another
        this.updateRematchSkip();
        return;
      }
    }
    this.startGame();
  }

  /**
   * One person who wandered off must not block the rematch: once enough others
   * have voted, start a countdown after which they can go ahead without them.
   */
  private updateRematchSkip(): void {
    let ready = 0;
    let voted = false;
    let missing = false;
    for (const p of this.state.players.values()) {
      if (p.isBot || p.wantsRematch) ready++;
      else missing = true;
      if (p.wantsRematch) voted = true;
    }
    if (this.state.phase !== Phase.ENDED || !voted || !missing || ready < this.minPlayers) {
      this.clearRematchSkip();
      return;
    }
    if (this.rematchSkipTimer || this.state.rematchSkippable) return;
    this.rematchSkipTimer = this.clock.setTimeout(() => {
      this.rematchSkipTimer = undefined;
      this.state.rematchSkippable = true;
    }, this.rematchSkipSeconds * 1000);
  }

  private clearRematchSkip(): void {
    this.rematchSkipTimer?.clear();
    this.rematchSkipTimer = undefined;
    this.state.rematchSkippable = false;
  }

  private handleRematchSkip(client: Client): void {
    if (this.state.phase !== Phase.ENDED || !this.state.rematchSkippable) return;
    if (!this.state.players.get(client.sessionId)?.wantsRematch) return;
    const missing = [...this.state.players.values()].filter((p) => !p.isBot && !p.wantsRematch);
    for (const p of missing) this.leaveBehind(p.sessionId, "rematch"); // the last one starts the game
  }

  /**
   * Go on without someone: they are told why (`reason`, worded in RoomScreen)
   * and are out of the roster by the time this returns.
   */
  protected leaveBehind(sessionId: string, reason: "rematch" | "started"): void {
    this.ejectPlayer(sessionId, { reason });
    this.removePlayerForGood(sessionId);
  }

  /** claimableSeats, in a running game where the host decides; else none. */
  private openSeats(): SeatOption[] {
    return (this.state.phase === Phase.PLAYING && this.supportsReclaim && this.claimableSeats()) || [];
  }

  /** For findReclaimableSeat: the newcomer's own seat if it's among the empty ones, else the first. */
  protected ownOrFirst(open: SeatOption[], newcomer?: BasePlayer): number {
    const key = newcomer && nicknameKey(newcomer.nickname);
    return (open.find((s) => nicknameKey(s.nickname) === key) ?? open[0])?.index ?? -1;
  }

  /** Who has a seat as this game starts, including people a loaded save was waiting for. */
  private rememberHumans(): void {
    const saved = this.pendingLoad?.seats.filter((s) => !s.isBot).map((s) => s.nickname) ?? [];
    const here = [...this.state.players.values()].filter((p) => !p.isBot).map((p) => p.nickname);
    this.humansThisGame = new Set([...saved, ...here].map(nicknameKey));
  }

  // ---- a seat in a running game (supportsReclaim) --------------------------

  /** Ask order for a seat request: the host, then the others by seat. */
  private approvers(): BasePlayer[] {
    return [...this.state.players.values()]
      .filter((p) => p.connected && !p.isBot)
      .sort((a, b) => Number(b.isHost) - Number(a.isHost) || a.seat - b.seat);
  }

  /** Nobody else ever sat at this table, only computers: there is no one to ask and nothing to protect. */
  private isOnlyHuman(nickname: string): boolean {
    return [...this.humansThisGame].every((key) => key === nicknameKey(nickname));
  }

  /**
   * Someone joined under the name of a player who has dropped. Throws unless
   * they may have that seat: it is their own device, or somebody said yes.
   */
  private checkMayReturn(old: BasePlayer, askId: string, deviceId: string): void {
    if (deviceId && this.devices.get(old.sessionId) === deviceId) return;
    if (this.isOnlyHuman(old.nickname)) return;
    if (!askId) {
      throw new ServerError(JoinError.SEAT_HELD, `${old.nickname} is in this game but lost the connection. Is that you?`);
    }
    this.seatAsks.check(askId, old.nickname, old.sessionId, []);
  }

  /** Someone new to a running game wants an empty seat. Returns which one they get, or throws. */
  private checkMayTakeSeat(open: SeatOption[], nickname: string, askId: string, deviceId: string): number {
    const key = nicknameKey(nickname);
    const own = open.find((s) => nicknameKey(s.nickname) === key);
    if (own && ((deviceId && this.leaverDevices.get(key) === deviceId) || this.isOnlyHuman(nickname))) return own.index;
    if (!askId) {
      throw new ServerError(JoinError.SEAT_OPEN, "This game has started, but it has an empty seat. Ask to take it?");
    }
    const options = own ? [own, ...open.filter((s) => s !== own)] : open;
    const { seat } = this.seatAsks.check(askId, nickname, OPEN, options);
    // Still empty, and still the same leaver's: it may have changed hands since the yes.
    if (!seat || !open.some((s) => s.index === seat.index && s.nickname === seat.nickname)) {
      throw new ServerError(JoinError.SEAT_DENIED, "That seat was just taken. Try again.");
    }
    return seat.index;
  }

  /** Give a dropped player's seat, role and place in the game to their new connection. */
  private handOverSeat(old: BasePlayer, client: Client, nickname: string, deviceId: string): void {
    const index = this.seatForHandover(old.sessionId, client.sessionId);
    if (index < 0) throw new ServerError(JoinError.GAME_IN_PROGRESS, "That seat can't be taken back right now.");
    const player = this.createPlayer(old.seat);
    player.sessionId = client.sessionId;
    player.nickname = nickname;
    player.seat = old.seat;
    player.connected = true;
    player.isHost = old.isHost;
    if (old.isHost) this.state.hostSessionId = client.sessionId;
    this.state.players.delete(old.sessionId);
    this.state.players.set(client.sessionId, player);
    this.reclaimSeat(index, player);
    this.onPlayerReconnected(player); // clocks paused by the drop run again
    this.syncPrivate(client);
    const oldDevice = this.devices.get(old.sessionId);
    this.devices.delete(old.sessionId);
    const moved = this.movedDevices.get(nicknameKey(nickname)) ?? new Set<string>();
    if (oldDevice) moved.add(oldDevice);
    moved.delete(deviceId); // back and forth is fine
    this.movedDevices.set(nicknameKey(nickname), moved);
    if (deviceId) this.devices.set(client.sessionId, deviceId);
    // The old device can no longer resume; its removal is a no-op by now.
    this.pendingReconnections.get(old.sessionId)?.reject(new Error("replaced"));
  }

  // ---- save/resume orchestration (supportsSaves) -------------------------

  /** Host requests a mid-game snapshot; the blob goes to the host's browser. */
  private handleSave(client: Client): void {
    if (this.state.phase !== Phase.PLAYING || this.isGameOver()) return;
    if (client.sessionId !== this.state.hostSessionId) return;
    const blob = this.serializeSave();
    if (blob) client.send(ServerMsg.SAVE_DATA, blob);
  }

  /**
   * Host stages a saved game in the lobby (null clears it). The blob is
   * validated by the game's parseSave; saved bots are re-seated, and the
   * start is then gated (canStartGame) until the saved humans return.
   */
  private handleLoad(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.LOBBY) return;
    if (client.sessionId !== this.state.hostSessionId) return;
    if (payload === null || payload === undefined) {
      this.pendingLoad = undefined;
      this.state.loadedSave = "";
      this.removeBots();
      return;
    }
    const parsed = this.parseSave(payload);
    if (!parsed) return; // corrupt or tampered: ignore silently
    this.pendingLoad = { seats: parsed.seats, payload: parsed };
    this.onSaveStaged(parsed); // game restores its lobby config (timer, variant, ...)
    this.removeBots();
    for (const seat of parsed.seats) {
      if (!seat.isBot || seat.gone) continue;
      if (this.state.players.size >= this.maxPlayers) break;
      const bot = this.seatBot(seat.nickname);
      this.onLoadedBotSeated(bot, seat);
    }
    const humans = parsed.seats.filter((s) => !s.isBot && !s.gone).map((s) => s.nickname);
    this.state.loadedSave = `Resuming a saved game (turn ${this.loadedSaveTurnLabel(parsed)}). Players needed: ${humans.join(", ")}`;
  }

  /** Remove every bot from the roster (lobby load path). */
  protected removeBots(): void {
    for (const player of [...this.state.players.values()]) {
      if (!player.isBot) continue;
      this.onBotRemoved(player.sessionId);
      this.state.players.delete(player.sessionId);
    }
  }

  /** Host seats an AI player (lobby only, games with supportsBots). */
  private handleAddBot(client: Client, options: unknown): void {
    if (!this.supportsBots) return;
    if (this.state.phase !== Phase.LOBBY) return;
    if (client.sessionId !== this.state.hostSessionId) return;
    if (this.state.players.size >= this.maxPlayers) return;
    this.onBotAdded(this.seatBot(), options);
  }

  /**
   * Seat a bot player directly (also used by games restoring a saved
   * lineup). The caller is responsible for capacity/phase checks.
   */
  protected seatBot(nickname?: string): BasePlayer {
    const seat = this.lowestFreeSeat();
    const bot = this.createPlayer(seat);
    bot.sessionId = this.nextBotSessionId();
    bot.nickname = nickname ?? this.nextBotNickname();
    bot.seat = seat;
    bot.connected = true; // a bot is never "away"
    bot.isBot = true;
    this.state.players.set(bot.sessionId, bot);
    return bot;
  }

  /** "bot:N" - colons never appear in real Colyseus session ids. */
  private nextBotSessionId(): string {
    let n = 1;
    while (this.state.players.has(`bot:${n}`)) n++;
    return `bot:${n}`;
  }

  private nextBotNickname(): string {
    const taken = new Set<string>();
    for (const p of this.state.players.values()) taken.add(p.nickname.toLowerCase());
    for (const name of this.botNicknames) {
      if (!taken.has(name.toLowerCase())) return name;
    }
    let n = 1;
    while (taken.has(`bot ${n}`)) n++;
    return `Bot ${n}`;
  }

  private removePlayerForGood(sessionId: string): void {
    const player = this.state.players.get(sessionId);
    if (!player) return;
    this.state.players.delete(sessionId);
    const device = this.devices.get(sessionId);
    this.devices.delete(sessionId);
    if (device && this.state.phase === Phase.PLAYING) this.leaverDevices.set(nicknameKey(player.nickname), device);

    if (this.state.hostSessionId === sessionId) {
      this.migrateHost();
    }

    const emptyBefore = new Set(this.openSeats().map((s) => s.index));
    this.onPlayerLeftForGood(player);
    const theirs = this.openSeats().find((s) => !emptyBefore.has(s.index));
    if (theirs) this.seatAsks.becameEmpty(sessionId, theirs);

    if (this.state.phase === Phase.PLAYING && this.endsWhenPlayerLeaves()) {
      this.endGame(EndReason.ABANDONED);
    }
    // A pending rematch may now be unanimous among the remaining players.
    if (this.state.phase === Phase.ENDED && this.state.players.size >= this.minPlayers) {
      let humans = 0;
      let all = true;
      for (const p of this.state.players.values()) {
        if (p.isBot) continue; // bots are always up for another
        humans++;
        if (!p.wantsRematch) all = false;
      }
      if (all && humans > 0) this.startGame();
    }
    if (this.state.phase === Phase.ENDED) this.updateRematchSkip();
  }

  private migrateHost(): void {
    let next: BasePlayer | undefined;
    for (const p of this.state.players.values()) {
      if (p.isBot) continue; // a bot can't run the lobby
      if (!next || p.seat < next.seat) next = p;
    }
    if (next) {
      next.isHost = true;
      this.state.hostSessionId = next.sessionId;
    } else {
      this.state.hostSessionId = "";
    }
  }

  private lowestFreeSeat(): number {
    const taken = new Set<number>();
    for (const p of this.state.players.values()) taken.add(p.seat);
    let seat = 0;
    while (taken.has(seat)) seat++;
    return seat;
  }

  private validateNickname(raw: unknown): string {
    const nickname = typeof raw === "string" ? cleanNickname(raw) : "";
    if (
      nickname.length < NICKNAME_MIN_LENGTH ||
      nickname.length > NICKNAME_MAX_LENGTH
    ) {
      throw new ServerError(
        JoinError.INVALID_NICKNAME,
        `Nicknames must be ${NICKNAME_MIN_LENGTH}-${NICKNAME_MAX_LENGTH} characters.`
      );
    }
    return nickname;
  }
}
