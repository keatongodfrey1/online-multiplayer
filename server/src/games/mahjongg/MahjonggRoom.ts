/**
 * MahjonggRoom - the table around the mah jongg engine.
 *
 * The engine is the only truth and never leaves the server. Everybody gets the public
 * table; each rack goes to its owner alone (MahjonggSeat.mine). There are always four
 * seats: computers fill the ones nobody took, and take over from people who leave.
 *
 * Nobody's speed matters: the engine collects the answers about a discard and decides by
 * the rules. This room only says how long to wait, and waits the same short beat after
 * every discard, so that a pause never shows that somebody could use the tile.
 */
import type { Client } from "colyseus";
import type { Delayed } from "@colyseus/timer";
import {
  EndReason, MAHJONGG_CARD_IDS, MAHJONGG_CLOCKS, MAHJONGG_HANDS, MAHJONGG_LEVELS, MahjonggDiscard, MahjonggEngine as M, MahjonggEvent, MahjonggExposure,
  type MahjonggClock, type MahjonggLevel, type MahjonggMine, MahjonggMsg, MahjonggPlayer, MahjonggSeat, MahjonggState, Phase, type SeatOption,
} from "@backbone/shared";
import { BaseGameRoom } from "../../framework/BaseGameRoom.js";
import { grantPrivateView, revokePrivateView } from "../../framework/privateState.js";
import { type ParsedSave, parseSave, type SaveSeat, serializeSave } from "./save.js";

const EVENTS_CAP = 40;
/** How long a table that is paused, or that nobody can see, keeps everyone's seat. */
const PAUSED_GRACE_SECONDS = 2 * 60 * 60;

/** Seconds per kind of decision, as a share of the table's clock. */
const SHARE: Record<M.Phase, number> = { CHARLESTON: 1.5, VOTE: 0.75, COURTESY: 1, TURN: 1, CALL: 0.4, HAND_OVER: 1.5, MATCH_OVER: 1 };

export class MahjonggRoom extends BaseGameRoom<MahjonggState> {
  state = new MahjonggState();
  readonly minPlayers = 1;
  readonly maxPlayers = 4;
  override supportsBots = true;
  override allowLateJoin = true;
  override supportsReclaim = true;
  protected override supportsSaves = true;
  protected override botNicknames = ["Opal", "Jade", "Willow", "Clover", "Pearl", "Maple"];

  /** Server only: racks, wall and all. */
  public engine: M.GameState | null = null;
  /** Session id by engine seat ("" = left for good). */
  public seatOrder: string[] = [];
  /** Their framework seats, for "win:<seat>": the winner may have left by then. */
  private frameworkSeats: number[] = [];
  private levels: MahjonggLevel[] = [];
  private seedOption?: number;

  /** How long a computer player thinks. Public so tests can shorten these. */
  public botDelayMs = 1100;
  /** Every discard lies on the table this long before anything happens to it. */
  public beatMs = 1300;
  /** How long the table waits for somebody whose connection dropped before playing for them. */
  public awayWaitMs = 15_000;

  private timer?: Delayed;
  private eventSeq = 0;
  private granted = new Map<string, MahjonggSeat>();
  private lostAt = new Map<string, number>();
  private backAt = new Map<string, number>();
  /** When the current question was put (table time), and which question it is. */
  private askedAt = 0;
  private question = "";
  /** Table time stands still while the game is paused or nobody is connected. */
  private stoppedAt = 0;
  private lostTime = 0;

  protected createPlayer(): MahjonggPlayer {
    return new MahjonggPlayer();
  }

  private people(): MahjonggPlayer[] {
    return ([...this.state.players.values()] as MahjonggPlayer[]).sort((a, b) => a.seat - b.seat);
  }

  protected override onRoomCreate(options: unknown): void {
    const seed = (options as { seed?: unknown } | null)?.seed;
    if (typeof seed === "number" && Number.isFinite(seed) && process.env.NODE_ENV !== "production") this.seedOption = seed >>> 0;
    this.onMessage(MahjonggMsg.ACT, (client, payload) => this.handleAct(client, payload));
    this.onMessage(MahjonggMsg.CONFIG, (client, payload) => this.handleConfig(client, payload));
    this.onMessage(MahjonggMsg.LEVEL, (client, payload) => this.handleLevel(client, payload));
    this.onMessage(MahjonggMsg.ASK, (client, payload) => this.handleAsk(client, payload));
    this.onMessage(MahjonggMsg.PAUSE, (client, payload) => this.handlePause(client, payload));
  }

  // ---- the lobby ---------------------------------------------------------------

  private handleConfig(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.LOBBY || client.sessionId !== this.state.hostSessionId || this.state.loadedSave) return;
    if (typeof payload !== "object" || payload === null) return;
    const { cardId, hands, safetyNet, clock, level } = payload as Record<string, unknown>;
    const c = this.state.config;
    if (MAHJONGG_CARD_IDS.includes(cardId as string)) c.cardId = cardId as string;
    if (MAHJONGG_HANDS.includes(hands as number)) c.hands = hands as number;
    if (typeof safetyNet === "boolean") c.safetyNet = safetyNet;
    if (typeof clock === "string" && Object.hasOwn(MAHJONGG_CLOCKS, clock)) c.clock = clock as MahjonggClock;
    if (MAHJONGG_LEVELS.includes(level as MahjonggLevel)) c.level = level as MahjonggLevel;
  }

  private handleLevel(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.LOBBY || client.sessionId !== this.state.hostSessionId) return;
    const { sessionId, level } = (payload ?? {}) as Record<string, unknown>;
    const bot = this.state.players.get(String(sessionId)) as MahjonggPlayer | undefined;
    if (bot?.isBot && MAHJONGG_LEVELS.includes(level as MahjonggLevel)) bot.level = level as MahjonggLevel;
  }

  private handleAsk(client: Client, payload: unknown): void {
    const player = this.state.players.get(client.sessionId) as MahjonggPlayer | undefined;
    const ask = (payload as { ask?: unknown } | null)?.ask;
    if (!player || (ask !== "all" && ask !== "helpful")) return;
    player.ask = ask;
    if (this.playing()) this.refresh();
  }

  protected override onBotAdded(bot: MahjonggPlayer, options: unknown): void {
    const level = (options as { level?: unknown } | null)?.level;
    bot.level = MAHJONGG_LEVELS.includes(level as MahjonggLevel) ? (level as MahjonggLevel) : this.state.config.level;
  }

  // ---- start and saves ------------------------------------------------------------

  protected onGameStart(): void {
    const load = this.pendingLoad?.payload as ParsedSave | undefined;
    this.pendingLoad = undefined;
    if (load) {
      const here = this.people();
      const same = (a: string, b: string) => a.toLowerCase() === b.toLowerCase();
      this.engine = load.engine;
      this.seatOrder = load.seats.map((s) => (s.gone ? "" : (here.find((p) => p.isBot === s.isBot && same(p.nickname, s.nickname))?.sessionId ?? "")));
      this.levels = load.seats.map((s) => s.level);
    } else {
      while (this.state.players.size < this.maxPlayers) this.onBotAdded(this.seatBot() as MahjonggPlayer, null);
      const { cardId, hands, safetyNet } = this.state.config;
      const here = this.people();
      const seed = this.seedOption ?? Math.floor(Math.random() * 0x100000000);
      this.engine = M.createGame(here.map((p) => p.nickname), seed, { cardId, hands, safetyNet });
      this.seatOrder = here.map((p) => p.sessionId);
      this.levels = here.map((p) => (p.isBot ? p.level : "medium"));
    }
    this.frameworkSeats = this.seatOrder.map((id) => this.state.players.get(id)?.seat ?? -1);

    // The state object is used again on a rematch, so start it clean.
    for (const [id, seat] of this.granted) this.revoke(id, seat);
    this.state.seats.clear();
    this.state.events.clear();
    this.state.discards.clear();
    this.eventSeq = 0;
    this.question = "";
    this.stoppedAt = 0;
    this.lostTime = 0;
    this.state.pausedBy = "";
    this.backAt.clear();
    this.seatOrder.forEach((id, i) => {
      const seat = new MahjonggSeat();
      seat.sessionId = id;
      seat.nickname = this.engine!.seats[i]!.name;
      this.state.seats.push(seat);
      this.grant(id, seat);
    });
    this.afterChange();
  }

  protected override isGameOver(): boolean {
    return !this.engine || this.engine.phase === "MATCH_OVER";
  }
  protected override parseSave(raw: unknown): ParsedSave | null {
    return parseSave(raw);
  }
  protected override loadedSaveTurnLabel(parsed: unknown): number {
    return (parsed as ParsedSave).engine.hand;
  }
  protected override onSaveStaged(parsed: unknown): void {
    this.state.config.assign((parsed as ParsedSave).config);
  }
  protected override onLoadedBotSeated(bot: MahjonggPlayer, saved: SaveSeat): void {
    bot.level = saved.level;
  }
  protected override serializeSave(): object | null {
    if (!this.engine) return null;
    const { cardId, hands, safetyNet, clock, level } = this.state.config;
    return serializeSave({
      engine: this.engine,
      seats: this.seatOrder.map((id, i): SaveSeat => {
        const p = this.state.players.get(id || "-");
        return { nickname: this.engine!.seats[i]!.name, isBot: p?.isBot === true, gone: !p, level: this.levels[i]! };
      }),
      config: { cardId, hands, safetyNet, clock, level },
    });
  }

  // ---- playing --------------------------------------------------------------------

  private playing(): boolean {
    return this.state.phase === Phase.PLAYING && this.engine !== null && this.engine.phase !== "MATCH_OVER";
  }

  private handleAct(client: Client, payload: unknown): void {
    if (!this.playing()) return;
    const seat = this.seatOrder.indexOf(client.sessionId);
    if (seat < 0) return;
    const refuse = (reason: M.Reason) => client.send(MahjonggMsg.REFUSED, reason);
    if (this.state.pausedBy) return refuse({ code: "NOT_NOW", text: "The game is paused." });
    const action = M.parseAction(payload);
    if (!action) return refuse({ code: "BAD_REQUEST", text: "That didn't come through. Try again." });
    const result = M.act(this.engine!, seat, action);
    if (!result.ok) return refuse(result.reason);
    this.engine = result.state;
    this.afterChange();
  }

  /** Every change to the engine ends here. */
  private afterChange(): void {
    const e = this.engine!;
    for (const event of e.events) {
      const row = new MahjonggEvent();
      row.seq = ++this.eventSeq;
      row.data = JSON.stringify(event);
      this.state.events.push(row);
    }
    while (this.state.events.length > EVENTS_CAP) this.state.events.shift();
    e.events = [];
    const question = [e.hand, e.phase, e.charleston.step, e.discards.length, e.turn.seat, e.turn.via].join();
    if (question !== this.question) {
      this.question = question;
      this.askedAt = this.tableTime();
    }
    if (e.phase === "MATCH_OVER") {
      this.sync();
      const [winner, ...others] = M.winners(e);
      this.endGame(others.length ? EndReason.DRAW : this.winBySeat(this.frameworkSeats[winner!]!));
      if (!others.length) this.state.winnerName = e.seats[winner!]!.name; // even if they've left since
      return;
    }
    this.refresh();
  }

  /** Something around the game changed (somebody came, went, or changed a setting). */
  private refresh(): void {
    this.sync();
    this.schedule();
  }

  private playerAt(seat: number): MahjonggPlayer | undefined {
    return this.state.players.get(this.seatOrder[seat] || "-") as MahjonggPlayer | undefined;
  }
  private isComputer(seat: number): boolean {
    return this.playerAt(seat)?.isBot !== false;
  }

  /** Set to "only ask me about tiles that help", and this one doesn't. */
  private isLeftAlone(seat: number): boolean {
    if (this.engine!.phase !== "CALL" || this.playerAt(seat)?.ask !== "helpful") return false;
    return !M.callAdvice(M.viewOf(this.engine!, seat))?.worthIt;
  }

  // ---- time -------------------------------------------------------------------------

  private tableTime(): number {
    return (this.stoppedAt || Date.now()) - this.lostTime;
  }

  /** Stop the clocks while the game is paused, or while no person is connected to see it. */
  private updateStopped(): void {
    const anyone = this.people().some((p) => !p.isBot && p.connected);
    const stop = this.state.pausedBy !== "" || !anyone;
    if (stop && !this.stoppedAt) this.stoppedAt = Date.now();
    else if (!stop && this.stoppedAt) {
      this.lostTime += Date.now() - this.stoppedAt;
      this.stoppedAt = 0;
    }
  }

  private secondsFor(phase: M.Phase): number {
    return MAHJONGG_CLOCKS[this.state.config.clock] * SHARE[phase];
  }

  /** When this person's clock runs out, in table time (Infinity: no clock). */
  private clockEnds(seat: number): number {
    const seconds = this.secondsFor(this.engine!.phase);
    if (!seconds) return Infinity;
    // Somebody who has just come back gets a moment to look around.
    return Math.max(this.askedAt + seconds * 1000, (this.backAt.get(this.seatOrder[seat]!) ?? -Infinity) + this.awayWaitMs);
  }

  /** When the game stops waiting for this seat and plays for it, in table time. */
  private actsAt(seat: number): number {
    const beat = this.engine!.phase === "CALL" ? this.beatMs : this.botDelayMs;
    if (this.isComputer(seat)) {
      // Computers choosing at the same time don't all finish at once.
      const together = this.engine!.phase === "CHARLESTON" || this.engine!.phase === "COURTESY" || this.engine!.phase === "VOTE";
      return this.askedAt + beat * (together ? 1 + seat * 0.4 : 1);
    }
    if (this.isLeftAlone(seat)) return this.askedAt + beat;
    const lost = this.lostAt.get(this.seatOrder[seat]!);
    return Math.min(this.clockEnds(seat), lost === undefined ? Infinity : Math.max(lost + this.awayWaitMs, this.askedAt + beat));
  }

  private schedule(): void {
    this.timer?.clear();
    this.timer = undefined;
    this.updateStopped();
    if (!this.playing() || this.stoppedAt) return;
    const e = this.engine!;
    let at = M.canSettle(e) ? this.askedAt + this.beatMs : Infinity;
    if (at === Infinity) for (const seat of M.waitingFor(e)) at = Math.min(at, this.actsAt(seat));
    if (at < Infinity) this.timer = this.clock.setTimeout(() => this.tick(), Math.max(0, at - this.tableTime()));
  }

  /** Do the one thing that is due, then look again. */
  private tick(): void {
    this.timer = undefined;
    if (!this.playing() || this.stoppedAt) return;
    const e = this.engine!;
    const now = this.tableTime() + 5;
    if (M.canSettle(e)) {
      if (now >= this.askedAt + this.beatMs) {
        this.engine = M.settle(e);
        return this.afterChange();
      }
      return this.schedule();
    }
    const seat = M.waitingFor(e).filter((x) => this.actsAt(x) <= now).sort((a, b) => this.actsAt(a) - this.actsAt(b))[0];
    if (seat === undefined) return this.schedule();
    const action: M.Action = this.isComputer(seat) ? M.botAction(e, seat, this.levels[seat]!) : this.isLeftAlone(seat) ? { type: "SKIP" } : M.idleAction(e, seat);
    let result = M.act(e, seat, action);
    if (!result.ok) result = M.act(e, seat, M.idleAction(e, seat)); // can't happen; never let the table hang on it
    if (!result.ok) throw new Error(`mah jongg: nothing to do for seat ${seat}: ${result.reason.text}`);
    this.engine = result.state;
    this.afterChange();
  }

  private handlePause(client: Client, payload: unknown): void {
    const on = (payload as { on?: unknown } | null)?.on;
    if (!this.playing() || typeof on !== "boolean" || on === (this.state.pausedBy !== "") || !this.seatOrder.includes(client.sessionId)) return;
    this.state.pausedBy = on ? client.sessionId : "";
    this.refresh();
    this.restartGraceTimers();
  }

  protected override graceSecondsInGame(): number {
    return this.state.pausedBy ? PAUSED_GRACE_SECONDS : this.reconnectionGraceSeconds;
  }

  // ---- what everybody sees, and what only you see -----------------------------------------

  private grant(sessionId: string, seat: MahjonggSeat): void {
    const client = sessionId ? this.clients.getById(sessionId) : undefined;
    if (!client) return; // granted when they come back
    const old = this.granted.get(sessionId);
    if (old && old !== seat) revokePrivateView(client, old);
    grantPrivateView(client, seat);
    this.granted.set(sessionId, seat);
  }
  private revoke(sessionId: string, seat: MahjonggSeat): void {
    const client = this.clients.getById(sessionId);
    if (client) revokePrivateView(client, seat);
    this.granted.delete(sessionId);
  }

  private sync(): void {
    const e = this.engine!;
    const st = this.state;
    this.updateStopped();
    st.step = e.phase;
    st.hand = e.hand;
    st.east = e.east;
    st.wallCount = e.wall.length;
    st.charlestonStep = e.charleston.step;
    st.turnSeat = e.turn.seat;
    st.turnVia = e.turn.via;
    st.exchanged = e.turn.exchanged;
    st.windowFrom = e.window?.from ?? -1;
    st.windowTile = e.window?.tile ?? -1;
    st.result = e.result ? JSON.stringify(e.result) : "";
    st.history = JSON.stringify(e.history);

    if (e.discards.length < st.discards.length) st.discards.clear();
    e.discards.forEach((d, i) => {
      if (!st.discards[i]) st.discards.push(new MahjonggDiscard().assign(d));
      else if (st.discards[i]!.calledBy !== d.calledBy) st.discards[i]!.calledBy = d.calledBy;
    });

    // Never who is being asked about a discard: that would show who can use it.
    const together = e.phase !== "TURN" && e.phase !== "CALL";
    e.seats.forEach((p, i) => {
      const seat = st.seats[i]!;
      const view = M.viewOf(e, i);
      seat.sessionId = this.seatOrder[i]!;
      seat.nickname = p.name;
      seat.computer = this.isComputer(i);
      seat.level = this.levels[i]!;
      seat.score = p.score;
      seat.wins = p.wins;
      seat.count = p.rack.length;
      seat.dead = p.dead;
      seat.choosing = together && view.asked;
      const same = seat.exposures.length === p.exposures.length && p.exposures.every((x, k) => seat.exposures[k]!.tile === x.tile && [...seat.exposures[k]!.tiles].join() === x.tiles.join());
      if (!same) {
        seat.exposures.clear();
        for (const x of p.exposures) {
          const row = new MahjonggExposure();
          row.tile = x.tile;
          row.from = x.from;
          row.tiles.push(...x.tiles);
          seat.exposures.push(row);
        }
      }
      const mine: MahjonggMine = { rack: view.rack, passes: view.passes, asked: view.asked && !this.isLeftAlone(i), answer: view.answer };
      seat.mine = this.isComputer(i) ? "" : JSON.stringify(mine);
    });

    // One clock for the whole table. It's shown for a discard even when nobody is asked.
    const seconds = this.playing() ? this.secondsFor(e.phase) : 0;
    st.deadline = seconds ? this.askedAt + seconds * 1000 + this.lostTime : 0;
    st.now = this.stoppedAt || Date.now();
  }

  // ---- coming and going ----------------------------------------------------------------

  protected override onPlayerDropped(player: MahjonggPlayer): void {
    if (!this.playing()) return;
    this.updateStopped();
    this.lostAt.set(player.sessionId, this.tableTime());
    this.schedule();
  }

  protected override onPlayerReconnected(player: MahjonggPlayer): void {
    this.lostAt.delete(player.sessionId);
    if (!this.playing()) return;
    this.updateStopped();
    this.backAt.set(player.sessionId, this.tableTime());
    const seat = this.seatOrder.indexOf(player.sessionId);
    if (seat >= 0) this.grant(player.sessionId, this.state.seats[seat]!);
    this.refresh();
  }

  protected override onPlayerLeftForGood(player: MahjonggPlayer): void {
    this.granted.delete(player.sessionId);
    this.lostAt.delete(player.sessionId);
    this.backAt.delete(player.sessionId);
    if (!this.playing()) return;
    const seat = this.seatOrder.indexOf(player.sessionId);
    if (seat < 0) return;
    this.seatOrder[seat] = ""; // a computer plays on; somebody may still take the seat back
    this.levels[seat] = "medium";
    if (this.state.pausedBy === player.sessionId) {
      this.state.pausedBy = "";
      this.restartGraceTimers();
    }
    if (!this.endsWhenPlayerLeaves()) this.refresh();
  }

  /** Computers fill every empty seat, so the game goes on while one person is left. */
  protected override endsWhenPlayerLeaves(): boolean {
    return !this.people().some((p) => !p.isBot);
  }

  protected override claimableSeats(): SeatOption[] {
    if (!this.playing()) return [];
    return this.seatOrder.flatMap((id, index) => (id ? [] : [{ index, nickname: this.engine!.seats[index]!.name }]));
  }

  protected override seatForHandover(oldSessionId: string, newSessionId: string): number {
    this.granted.delete(oldSessionId);
    this.lostAt.delete(oldSessionId);
    if (this.state.pausedBy === oldSessionId) this.state.pausedBy = newSessionId;
    return this.seatOrder.indexOf(oldSessionId);
  }

  protected override reclaimSeat(seat: number, player: MahjonggPlayer): void {
    this.seatOrder[seat] = player.sessionId;
    this.frameworkSeats[seat] = player.seat;
    this.engine!.seats[seat]!.name = player.nickname;
    this.updateStopped();
    this.backAt.set(player.sessionId, this.tableTime());
    this.grant(player.sessionId, this.state.seats[seat]!);
    this.refresh();
  }

  protected override onGameEnded(): void {
    this.timer?.clear();
    this.timer = undefined;
    this.state.deadline = 0;
    this.state.pausedBy = "";
  }
}
