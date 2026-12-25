/**
 * WaterFightRoom — the thin Colyseus adapter over the pure Water Fight engine.
 *
 * The engine (WaterFightEngine) is the ONLY source of truth and is never synced;
 * the schema is a top-down projection (deck counts, public seat status, each
 * seat's OWN hand via @view). The engine owns turns AND out-of-turn awaiting
 * (defenders/reactors are non-current seats), so this room has NO TurnManager —
 * it routes MOVE/RESOLVE by membership in `engine.awaiting.seats`, and a single
 * `clock.setTimeout` auto-advances bot / vacated / disconnected / timed-out seats.
 */
import type { Client } from "colyseus";
import type { Delayed } from "@colyseus/timer";
import {
  beatsOf,
  EndReason,
  FIGHTER_IDS,
  pagedAfter,
  Phase,
  showMs,
  WaterFightCard,
  WaterFightEngine as WF,
  WaterFightEvent,
  WaterFightMsg,
  WaterFightPlayer,
  WaterFightSeat,
  WaterFightState,
  WF_MODE_IDS,
  WF_MODES,
  WF_STACK_IDS,
  type WFMode,
  type SeatOption,
} from "@backbone/shared";
import { BaseGameRoom } from "../../framework/BaseGameRoom.js";
import { grantPrivateView, revokePrivateView } from "../../framework/privateState.js";
import { parseMove, parseResolution } from "./sanitize.js";
import { type ParsedSave, parseSave, type SaveSeat, serializeSave } from "./save.js";

type GameState = WF.GameState;
type Policy = WF.Policy;
type EngineCard = WF.Card;
type Resolution = WF.Resolution;
type AwaitKind = WF.AwaitKind;

const LOG_CAP = 80;
/** Cap on the synced public event stream (kept small — Water Fight emits several per
 *  reduce; enough for a reconnect catch-up without bloating the full-state encode). */
const EVENTS_CAP = 30;
const NORMAL_PACE_MS = 700;
/** How long the table waits for someone whose connection dropped before passing for them. */
const AWAY_WAIT_MS = 15_000;

export class WaterFightRoom extends BaseGameRoom<WaterFightState> {
  state = new WaterFightState();
  readonly minPlayers = 2;
  readonly maxPlayers = 5;
  override supportsBots = true;
  override allowLateJoin = true;
  override supportsReclaim = true;
  protected override supportsSaves = true;

  /** Server-only source of truth. */
  public engine!: GameState;
  /** sessionId by engine seat ("" = vacated/autopilot). */
  public seatOrder: string[] = [];
  /** Framework seat index by engine seat (for "win:<seat>"). */
  public frameworkSeatByEngineSeat: number[] = [];

  /** The computer player for each engine seat: every bot, and whoever has left for good. */
  private brains = new Map<number, Policy>();
  private seed = 0;
  /** The table's pace: how long a computer player thinks. The time the screens need to show
   *  the last move is added on top and scales with it (so tests stay fast). */
  public botDelayMs = NORMAL_PACE_MS;
  /** The attack or event being played out has had its one comic page. */
  private paged = false;
  /** How long every screen is still busy showing the last move. */
  private showingMs = 0;
  /** Engine options on top of the chosen mode's (public so tests can set up a table). */
  public rules: Partial<WF.GameOptions> = { openingRoll: true };
  /** How long the end-of-game "result reveal" beat holds before auto-advancing to
   *  the standings screen. Long enough for the last hit to play out first (public so tests
   *  can shorten it, like botDelayMs). */
  public revealHoldMs = 15_000;
  /** Public so tests can shorten it, like botDelayMs. */
  public awayWaitMs = AWAY_WAIT_MS;
  /** When each dropped player was lost, and when the ones who came back did. */
  private lostAt = new Map<string, number>();
  private backAt = new Map<string, number>();
  /** When the current question was on everybody's screen. Its clock runs from here, whoever comes or goes. */
  private askedAt = 0;
  private autoTimer?: Delayed;
  /** Auto-advance timer for the result-reveal beat (a player tap can advance early). */
  private resultTimer?: Delayed;
  /** Room-owned monotonic id for the synced public event stream. */
  private eventSeq = 0;
  private seedOption?: number;
  /** The @view() hand array each session currently has granted. */
  private grantedHands = new Map<string, ReturnType<() => WaterFightSeat["hand"]>>();
  /** Last private peek per session, re-sent on reconnect (Goggles / Sneaky Peek). */
  private lastReveal = new Map<string, object>();

  protected createPlayer(): WaterFightPlayer {
    return new WaterFightPlayer();
  }

  private allPlayers(): WaterFightPlayer[] {
    return [...this.state.players.values()] as WaterFightPlayer[];
  }

  protected override onRoomCreate(options: unknown): void {
    const seed = (options as { seed?: unknown } | null)?.seed;
    if (typeof seed === "number" && Number.isFinite(seed)) this.seedOption = seed >>> 0;
    this.onMessage(WaterFightMsg.MOVE, (client, payload) => this.handleMove(client, payload));
    this.onMessage(WaterFightMsg.RESOLVE, (client, payload) => this.handleResolve(client, payload));
    this.onMessage(WaterFightMsg.CONFIG, (client, payload) => this.handleConfig(client, payload));
    this.onMessage(WaterFightMsg.FIGHTER, (client, payload) => this.handleFighter(client, payload));
    this.onMessage(WaterFightMsg.CONTINUE, (client) => this.handleContinue(client));
  }

  // ---- start / rematch ----------------------------------------------------

  protected onGameStart(): void {
    // Reset the public event stream — the State (and its events array) is reused across
    // rematches, so a stale stream would survive into the next game. afterApply() below
    // then appends the fresh game's "goes first" event.
    this.state.events.clear();
    this.eventSeq = 0;
    const players = this.allPlayers().sort((a, b) => a.seat - b.seat);
    const seed = this.seedOption ?? (Math.floor(Math.random() * 0xffffffff) >>> 0);
    const load = this.pendingLoad?.payload as ParsedSave | undefined;
    this.pendingLoad = undefined;

    if (load) {
      // Resume: reuse the validated engine, rebinding seats to the present
      // humans/bots by name; an unmatched saved seat stays vacated (autopilot).
      this.engine = load.engine;
      this.seatOrder = load.seats.map((s) =>
        s.gone ? "" : players.find((p) => p.isBot === s.isBot && p.nickname.toLowerCase() === s.nickname.toLowerCase())?.sessionId ?? "",
      );
      this.frameworkSeatByEngineSeat = this.seatOrder.map((sid) => players.find((p) => p.sessionId === sid)?.seat ?? -1);
    } else {
      const { options } = WF_MODES[this.state.mode as WFMode];
      this.engine = WF.createGame(
        players.length,
        seed,
        { ...options, ...this.rules },
        players.map((p) => p.nickname), // names → readable log
        this.state.fighters ? this.dealFighters(players, seed) : undefined,
      );
      this.seatOrder = players.map((p) => p.sessionId);
      this.frameworkSeatByEngineSeat = players.map((p) => p.seat);
    }

    this.seed = seed;
    this.paged = false;
    this.brains.clear();
    this.backAt.clear();

    this.state.seats.clear();
    this.grantedHands.clear();
    this.seatOrder.forEach((sid, i) => {
      const seat = new WaterFightSeat();
      seat.sessionId = sid;
      seat.seat = i;
      seat.nickname = load ? (load.seats[i]?.nickname ?? `Seat ${i + 1}`) : (this.state.players.get(sid)?.nickname ?? `Seat ${i + 1}`);
      if (!sid) seat.gone = true;
      this.state.seats.push(seat);
      if (sid) this.regrantHand(sid, seat.hand);
    });
    this.applyEngineNames(); // make the engine log read real nicknames (fresh + load)

    this.afterApply();
  }

  /** Mirror each seat's current nickname into the engine so log lines read names,
   *  not "seat N". Safe to call any time after the engine + seats exist (start,
   *  load, reclaim/rename) — guards a length mismatch or a missing seat. */
  private applyEngineNames(): void {
    if (!this.engine) return;
    this.state.seats.forEach((seat, i) => {
      const p = this.engine!.players[i];
      if (p && seat) p.name = seat.nickname;
    });
  }

  // ---- save / resume ------------------------------------------------------

  protected override isGameOver(): boolean {
    return !this.engine || this.engine.over;
  }

  protected override loadedSaveTurnLabel(parsed: unknown): number {
    return (parsed as ParsedSave).engine.turnCount + 1;
  }

  protected override onSaveStaged(parsed: unknown): void {
    const o = (parsed as ParsedSave).options;
    this.state.mode = o.mode;
    this.state.fighters = o.fighters;
  }

  protected override parseSave(raw: unknown): ParsedSave | null {
    return parseSave(raw);
  }

  protected override serializeSave(): object | null {
    return serializeSave({
      engine: this.engine,
      seats: this.seatOrder.map((sid, i) => {
        const p = sid ? this.state.players.get(sid) : undefined;
        const easy = (p as WaterFightPlayer | undefined)?.easy === true;
        return { nickname: this.state.seats[i]?.nickname ?? `Seat ${i + 1}`, isBot: p?.isBot === true, gone: !p, ...(easy ? { easy } : {}) };
      }),
      options: { mode: this.state.mode as WFMode, fighters: this.state.fighters },
    });
  }

  /** The host may ask for an Easy computer player. */
  protected override onBotAdded(bot: WaterFightPlayer, options: unknown): void {
    bot.easy = (options as { easy?: unknown } | null)?.easy === true;
  }
  protected override onLoadedBotSeated(bot: WaterFightPlayer, saved: SaveSeat): void {
    bot.easy = saved.easy === true;
  }

  // ---- message handlers ---------------------------------------------------

  private engineSeatOf(sessionId: string): number {
    return this.seatOrder.indexOf(sessionId);
  }

  private handleMove(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.PLAYING || !this.engine || this.engine.over) return;
    if (this.engine.awaiting.kind !== "MOVE") return;
    const seat = this.engineSeatOf(client.sessionId);
    if (seat < 0 || !this.engine.awaiting.seats.includes(seat)) return; // not the awaited mover
    const move = parseMove(payload);
    if (!move || !WF.isLegalMove(this.engine, move)) return;
    try {
      this.engine = WF.applyMove(this.engine, move).state;
    } catch {
      return; // defense-in-depth: never let a legal-looking-but-bad apply crash the room
    }
    this.afterApply();
  }

  private handleResolve(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.PLAYING || !this.engine || this.engine.over) return;
    const awaiting = this.engine.awaiting;
    if (awaiting.kind === "MOVE" || awaiting.kind === "GAME_OVER") return;
    const seat = this.engineSeatOf(client.sessionId);
    if (seat < 0 || !awaiting.seats.includes(seat)) return; // not an awaited reactor
    const res = parseResolution(payload);
    if (!res) return;
    try {
      this.engine = res.kind === "ROLL" ? WF.applyRoll(this.engine, seat).state : WF.applyResolution(this.engine, res).state;
    } catch {
      return; // illegal for the current await: reject silently
    }
    this.afterApply();
  }

  private handleConfig(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.LOBBY) return;
    if (client.sessionId !== this.state.hostSessionId) return;
    if (typeof payload !== "object" || payload === null) return;
    const { mode, fighters } = payload as { mode?: unknown; fighters?: unknown };
    if (WF_MODE_IDS.includes(mode as WFMode)) this.state.mode = mode as WFMode;
    if (typeof fighters === "boolean") this.state.fighters = fighters;
  }

  /** Lobby: pick a fighter nobody else has, or "" to let go of yours. */
  private handleFighter(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.LOBBY || typeof payload !== "object" || payload === null) return;
    const player = this.state.players.get(client.sessionId) as WaterFightPlayer | undefined;
    const { fighter } = payload as { fighter?: unknown };
    if (!player || (fighter !== "" && !FIGHTER_IDS.includes(fighter as WF.FighterKind))) return;
    if (fighter !== "" && this.allPlayers().some((p) => p !== player && p.fighter === fighter)) return;
    player.fighter = fighter as string;
  }

  /** Everyone's pick, with the free fighters dealt at random to anyone who didn't choose. */
  private dealFighters(players: WaterFightPlayer[], seed: number): WF.FighterKind[] {
    const free = FIGHTER_IDS.filter((f) => !players.some((p) => p.fighter === f));
    let x = seed >>> 0;
    return players.map((p) => {
      if (p.fighter) return p.fighter as WF.FighterKind;
      x = (Math.imul(x, 1664525) + 1013904223) >>> 0;
      return free.splice(Math.floor((x / 4294967296) * free.length), 1)[0]!;
    });
  }

  // ---- the funnel ---------------------------------------------------------

  /** Append this reduce's PUBLIC events to the synced stream with a monotonic seq, then
   *  trim. Mirrors SpaceChaseRoom.appendEvents. `text` is engine-built + generic; we copy
   *  only flat primitives — never a Move/Resolution or a card identity. */
  private appendEvents(events: WF.GameEvent[]): void {
    for (const e of events) {
      const row = new WaterFightEvent();
      row.seq = ++this.eventSeq;
      row.kind = e.kind;
      row.seat = e.seat;
      row.target = e.target;
      row.amount = e.amount;
      row.text = e.text;
      row.detailKind = e.detailKind;
      this.state.events.push(row);
    }
    while (this.state.events.length > EVENTS_CAP) this.state.events.shift();
  }

  /** The table changed without a move (someone left, or took a seat): show it, and leave the clock alone. */
  private refresh(): void {
    this.syncFromEngine();
    this.scheduleAuto();
  }

  private afterApply(): void {
    // Capture this reduce's public events ONCE, then clear so a later non-reduce
    // sync (reclaim/leave) can't re-append. Covers human, bot, gentle, AND the
    // createGame "goes first" event — the engine clears s.events at each reduce start.
    this.showingMs = this.showTime(this.engine.events);
    this.askedAt = Date.now() + this.showingMs;
    this.appendEvents(this.engine.events);
    this.engine.events = [];
    this.forwardReveals();
    this.syncFromEngine();
    if (this.engine.over) {
      // Hold phase=PLAYING for a beat so the view can show who won / why / the
      // finishing blow BEFORE the framework swaps to the standings screen. Arm once.
      if (!this.state.result.pending) this.beginResultReveal();
      return;
    }
    this.scheduleAuto();
  }

  /** How long the screens take to show this move. Runs before syncFromEngine, so `state` still
   *  holds what the table looked like before it. */
  private showTime(events: WF.GameEvent[]): number {
    const flip = this.engine.lastSplash;
    const beats = beatsOf(events, {
      flip: flip && flip.seq !== this.state.lastSplashSeq ? flip.verdict : "",
      saving: this.engine.awaiting.kind === "POWER_SAVE",
      wasSaving: this.state.awaitingKind === "POWER_SAVE",
      attack: this.state.attackKind || this.state.pendingCardKind,
      paged: this.paged,
    });
    this.paged = pagedAfter(beats, this.paged);
    return (showMs(beats) * this.botDelayMs) / NORMAL_PACE_MS;
  }

  /** Enter the end-of-game reveal beat: project the outcome to the synced `result`
   *  sub-object, keep phase=PLAYING, and arm the auto-advance timer (a Continue tap
   *  can flip early). The engine is already `over`, so every input/auto path no-ops. */
  private beginResultReveal(): void {
    this.autoTimer?.clear();
    this.autoTimer = undefined;
    this.state.actionDeadline = 0;
    const e = this.engine;
    const r = this.state.result;
    r.pending = true;
    r.draw = e.winner === null;
    r.winnerSeat = e.winner ?? 0;
    r.endKind = e.winner === null ? "draw" : (e.endReason ?? "");
    // A turn-cap end has no finishing soak; otherwise name the eliminating blow.
    const fb = e.endReason === "cap" ? null : e.finalBlow;
    r.blowAttacker = fb?.attacker ?? -1;
    r.blowVictim = fb?.victim ?? 0;
    r.blowMeans = fb?.means ?? "";
    r.deadline = Date.now() + this.revealHoldMs; // cosmetic; resultTimer is authoritative
    this.resultTimer = this.clock.setTimeout(() => this.finishGame(), this.revealHoldMs);
  }

  /** Any seated player advances the reveal beat to the standings screen now. */
  private handleContinue(client: Client): void {
    if (this.state.phase !== Phase.PLAYING || !this.engine || !this.engine.over) return;
    if (!this.state.result.pending) return;
    if (this.engineSeatOf(client.sessionId) < 0) return; // seated players only (no spectators/bots)
    this.resultTimer?.clear();
    this.resultTimer = undefined;
    this.finishGame();
  }

  /** Deliver this reduce's private peeks to their owners only (Goggles / Sneaky
   *  Peek), then clear them so a later non-apply afterApply can't re-send a stale one. */
  private forwardReveals(): void {
    for (const reveal of this.engine.reveals) {
      const sid = this.seatOrder[reveal.seat];
      if (!sid) continue;
      const payload = {
        kind: reveal.kind,
        ofSeat: reveal.ofSeat ?? -1,
        cards: reveal.cards.map((c) => ({ id: c.id, kind: c.kind })),
      };
      this.lastReveal.set(sid, payload);
      this.clients.getById(sid)?.send(WaterFightMsg.REVEAL, payload);
    }
    this.engine.reveals = [];
  }

  private finishGame(): void {
    this.resultTimer?.clear();
    this.resultTimer = undefined;
    this.autoTimer?.clear();
    this.autoTimer = undefined;
    if (this.state.phase !== Phase.PLAYING) return; // idempotent: a Continue/timer race no-ops the 2nd
    const w = this.engine.winner;
    if (w !== null && w >= 0) this.endGame(this.winBySeat(this.frameworkSeatByEngineSeat[w] ?? w));
    else this.endGame(EndReason.DRAW);
  }

  // ---- auto-advance (bots / vacated / away / idle) ------------------------

  /** Played by the computer: a bot, or a seat whose player left for good. */
  private isComputer(seat: number): boolean {
    const p = this.state.players.get(this.seatOrder[seat] || "-");
    return !p || p.isBot === true;
  }

  private brainOf(seat: number): Policy {
    let brain = this.brains.get(seat);
    if (!brain) {
      const p = this.state.players.get(this.seatOrder[seat] || "-") as WaterFightPlayer | undefined;
      brain = new WF.SmartPolicy((this.seed ^ ((seat + 1) * 0x5bd1e995)) >>> 0, p?.easy === true);
      this.brains.set(seat, brain);
    }
    return brain;
  }

  private timeoutSecondsFor(kind: AwaitKind): number {
    return kind === "MOVE" || kind === "DISCARD" ? this.state.turnSeconds : this.state.reactionSeconds;
  }

  /** When the game stops waiting for this seat and acts for it (Infinity = never). */
  private actsAt(seat: number): number {
    const soon = this.askedAt + this.botDelayMs;
    if (this.isComputer(seat)) return Math.max(soon, Date.now() + this.botDelayMs);
    const sid = this.seatOrder[seat]!;
    const lost = this.lostAt.get(sid);
    if (lost !== undefined) return Math.max(soon, lost + this.awayWaitMs);
    const ms = this.timeoutSecondsFor(this.engine.awaiting.kind) * 1000;
    if (ms <= 0) return Infinity; // timers off (tests): wait for the human
    // Someone who has just come back gets a moment to look around, even on an old clock.
    return Math.max(this.askedAt + ms, (this.backAt.get(sid) ?? 0) + this.awayWaitMs);
  }

  private scheduleAuto(): void {
    this.autoTimer?.clear();
    this.autoTimer = undefined;
    if (this.state.phase !== Phase.PLAYING || !this.engine || this.engine.over) return;
    // One seat, except for the opening roll, when everyone still to roll may go: first due, first served.
    let [seat, at] = [-1, Infinity];
    for (const s of this.engine.awaiting.seats) if (this.actsAt(s) < at) [seat, at] = [s, this.actsAt(s)];
    this.state.actionDeadline = seat < 0 || this.isComputer(seat) ? 0 : at;
    if (seat >= 0) this.autoTimer = this.clock.setTimeout(() => this.autoPlay(seat), Math.max(0, at - Date.now()));
  }

  /** Act for an awaited seat: the computer plays its own way, and anyone away or out of time
   *  passes (so they come back to the cards they left). */
  private autoPlay(seat: number): void {
    this.autoTimer = undefined;
    if (this.state.phase !== Phase.PLAYING || !this.engine || this.engine.over) return;
    const a = this.engine.awaiting;
    if (!a.seats.includes(seat)) return; // the table already moved on
    try {
      if (a.kind === "ROLL") {
        // Out of time: roll for everyone still holding the dice, not one per timer.
        const late = this.isComputer(seat) || this.lostAt.has(this.seatOrder[seat]!) ? [seat] : [...a.seats];
        for (const s of late) this.engine = this.rollFor(s);
      } else if (this.isComputer(seat)) {
        const brain = this.brainOf(seat);
        this.engine = (a.kind === "MOVE" ? WF.applyMove(this.engine, brain.move(this.engine)) : WF.applyResolution(this.engine, brain.resolve(this.engine))).state;
      } else {
        this.applyGentle(seat);
      }
    } catch {
      return;
    }
    this.afterApply();
  }

  /** One opening roll, keeping the events of the rolls before it in the same go. */
  private rollFor(seat: number): GameState {
    const earlier = this.engine.events;
    const next = WF.applyRoll(this.engine, seat).state;
    next.events = [...earlier, ...next.events];
    return next;
  }

  /** The safe "do nothing" decision for the current await (pass / END_TURN / discard). */
  private applyGentle(seat: number): void {
    const a = this.engine.awaiting;
    if (a.kind === "MOVE") {
      this.engine = WF.applyMove(this.engine, { kind: "END_TURN" }).state;
      return;
    }
    let res: Resolution;
    switch (a.kind) {
      case "REACT":
        res = { kind: "REACT", action: "pass" };
        break;
      case "DEFEND":
        res = { kind: "DEFEND", defense: "pass" };
        break;
      case "ATTACKER_RESPOND":
        res = { kind: "ATTACKER_RESPOND", respond: "pass" };
        break;
      case "EXTRA_THROW":
        res = { kind: "EXTRA", action: "pass" };
        break;
      case "POWER_SAVE":
        res = { kind: "POWER_SAVE", use: "pass" };
        break;
      case "SPLASH_DRAW":
        res = { kind: "DRAW_SPLASH" }; // a vacated/disconnected/idle attacker auto-flips
        break;
      case "DISCARD": {
        const hand = this.engine.players[seat]!.hand;
        const need = Math.max(0, hand.length - this.engine.options.handLimit);
        res = { kind: "DISCARD", cardIds: hand.slice(0, need).map((c) => c.id) };
        break;
      }
      default:
        return;
    }
    this.engine = WF.applyResolution(this.engine, res).state;
  }

  // ---- hidden hands -------------------------------------------------------

  /** Point a session's private view at its (stable) hand array, revoking a stale one. */
  private regrantHand(sessionId: string, hand: WaterFightSeat["hand"]): void {
    if (!sessionId) return;
    const client = this.clients.getById(sessionId);
    if (!client) return; // disconnected: re-granted in onPlayerReconnected
    const old = this.grantedHands.get(sessionId);
    if (old && old !== hand) revokePrivateView(client, old);
    grantPrivateView(client, hand);
    for (const card of hand) grantPrivateView(client, card);
    this.grantedHands.set(sessionId, hand);
  }

  /** Rebuild a seat's hand cards in place, granting each new card to its owner and
   *  revoking the old ones (diff-skips when nothing changed). A stolen/swapped card
   *  becomes a fresh instance under the new owner — never leaking to the old view. */
  private syncHand(seat: number, dst: WaterFightSeat["hand"], src: EngineCard[]): void {
    if (dst.length === src.length && src.every((c, i) => dst[i]?.id === c.id)) return;
    const sid = this.seatOrder[seat];
    const client = sid ? this.clients.getById(sid) : undefined;
    if (client?.view) for (const old of dst) revokePrivateView(client, old);
    dst.clear();
    for (const c of src) {
      const card = new WaterFightCard();
      card.id = c.id;
      card.kind = c.kind;
      dst.push(card);
      if (client?.view) grantPrivateView(client, card);
    }
  }

  // ---- projection ---------------------------------------------------------

  private syncFromEngine(): void {
    const e = this.engine;
    this.state.mainDeckCount = e.mainDeck.length;
    this.state.mainDiscardCount = e.mainDiscard.length;
    this.state.splashPileCount = e.splashPile.length;
    this.state.splashDiscardCount = e.splashDiscard.length;
    this.state.usedPileCount = e.usedPile.length;
    WF_STACK_IDS.forEach((id, i) => {
      this.state.stackCounts[i] = e.stacks[id].length;
    });
    const up = WF.faceUpCards(e);
    if (up.length !== this.state.shop.length || up.some((c, i) => this.state.shop[i]?.id !== c.id)) {
      this.state.shop.clear();
      for (const c of up) this.state.shop.push(new WaterFightCard().assign({ id: c.id, kind: c.kind }));
    }
    this.state.supportUsed = e.supportUsed;
    this.state.shopped = e.shopped;
    this.state.fighterMoved = e.fighterMoved;
    this.state.maxLives = e.options.startingLives;
    this.state.shopCost = e.options.shopCost;

    e.players.forEach((p, i) => {
      const seat = this.state.seats[i];
      if (!seat) return;
      seat.lives = p.lives;
      seat.out = p.out;
      seat.stormCloud = p.stormCloud;
      seat.handCount = p.hand.length;
      seat.freezeOut = p.statuses.freezeOut;
      seat.noShop = p.statuses.noShop;
      seat.sureShot = p.statuses.sureShot;
      seat.cannonball = p.statuses.cannonball;
      seat.quickHands = p.statuses.quickHands;
      seat.stormHits = p.stormHits;
      seat.comebackUsed = p.comebackUsed;
      seat.fighter = p.fighter ?? "";
      seat.fighterUses = p.fighterUses;
      seat.roll = e.rolls[i]?.at(-1) ?? 0;
      if (!this.seatOrder[i]) {
        seat.gone = true;
        seat.sessionId = "";
      }
      this.syncHand(i, seat.hand, p.hand);
    });

    const a = e.awaiting;
    this.state.turnSeat = e.turnSeat;
    this.state.currentTurn = e.over ? "" : (this.seatOrder[e.turnSeat] ?? "");
    this.state.awaitingKind = e.over ? "" : a.kind;
    this.state.awaitingSeats.clear();
    if (!e.over) for (const s of a.seats) this.state.awaitingSeats.push(s);
    this.state.discardCount =
      a.kind === "DISCARD" && a.seats[0] !== undefined
        ? Math.max(0, e.players[a.seats[0]]!.hand.length - e.options.handLimit)
        : 0;

    const atk = a.attack;
    this.state.attackActive = !!atk && !e.over;
    if (atk) {
      this.state.attackKind = atk.kind;
      this.state.attackerSeat = atk.attackerSeat;
      this.state.attackTarget = atk.targets[atk.targetIdx] ?? 0;
      this.state.attackBlockNumber = atk.blockNumber;
      this.state.attackDamage = atk.damage;
      this.state.attackSoaker = atk.soaker;
      this.state.attackBlocked = atk.missBlocks;
    } else {
      if (e.pendingFlip) {
        this.state.attackerSeat = e.pendingFlip.attacker;
        this.state.attackTarget = e.pendingFlip.target;
      }
      this.state.attackKind = "";
      this.state.attackBlockNumber = 0;
      this.state.attackDamage = 0;
      this.state.attackSoaker = false;
      this.state.attackBlocked = 0;
    }
    this.state.pendingKind = e.pending ? e.pending.kind : "";
    // The SPECIFIC incoming card kind, so the React banner can name it (the kind is
    // public; the resulting lost card stays secret). Unconditional → resets to "".
    this.state.pendingCardKind = e.pending ? (e.pending.support ?? e.pending.big ?? "") : "";

    // Mirror the last Splash flip so every client can show the HIT/MISS reveal.
    // ALWAYS project (reset to 0/"" when null) — the WaterFightState instance is
    // reused across games, so on a rematch/load a stale seq would otherwise suppress
    // the new game's reveals (client gates on lastSplashSeq rising past what it saw).
    const ls = e.lastSplash;
    this.state.lastSplashSeq = ls?.seq ?? 0;
    this.state.lastSplashVerdict = ls?.verdict ?? "";
    this.state.lastSplashTarget = ls?.target ?? 0;

    this.state.suddenDeath = e.phase === "sudden-death";
    this.state.turnCount = e.turnCount;

    // Reset the end-of-game reveal fields while the game is live (the State + its
    // `result` sub-object are reused across games — a stale result would otherwise
    // leak into a rematch and stop beginResultReveal from re-arming). When `over`,
    // leave them intact so the active beat (set by beginResultReveal) survives a sync.
    if (!e.over) this.resetResultFields();

    if (this.state.log.length !== Math.min(e.log.length, LOG_CAP) || e.log.length === 0) {
      this.state.log.clear();
      for (const line of e.log.slice(-LOG_CAP)) this.state.log.push(line);
    } else {
      const tail = e.log.slice(-LOG_CAP);
      if (tail.some((v, i) => this.state.log[i] !== v)) {
        this.state.log.clear();
        for (const line of tail) this.state.log.push(line);
      }
    }
  }

  /** Zero every end-of-game reveal field (the single edit point if one is added).
   *  Called every live sync so a prior game can't leak into a rematch. */
  private resetResultFields(): void {
    const r = this.state.result;
    r.pending = false;
    r.deadline = 0;
    r.endKind = "";
    r.draw = false;
    r.winnerSeat = 0;
    r.blowAttacker = -1;
    r.blowVictim = 0;
    r.blowMeans = "";
  }

  // ---- lifecycle hooks ----------------------------------------------------

  protected override onPlayerDropped(player: WaterFightPlayer): void {
    this.lostAt.set(player.sessionId, Date.now());
    this.scheduleAuto(); // if it's their move, the table waits a little and then passes for them
  }

  protected override onPlayerReconnected(player: WaterFightPlayer): void {
    this.lostAt.delete(player.sessionId);
    this.backAt.set(player.sessionId, Date.now());
    if (this.state.phase === Phase.PLAYING) {
      const seat = this.engineSeatOf(player.sessionId);
      if (seat >= 0) this.regrantHand(player.sessionId, this.state.seats[seat]!.hand);
    }
    this.scheduleAuto();
  }

  /** Re-send the last private peek to a client that just reconnected (its hand
   *  @view() is restored via schema; a one-shot Reveal message is not). */
  protected override syncPrivate(client: Client): void {
    const payload = this.lastReveal.get(client.sessionId);
    if (payload) client.send(WaterFightMsg.REVEAL, payload);
  }

  protected override onPlayerLeftForGood(player: WaterFightPlayer): void {
    this.grantedHands.delete(player.sessionId);
    this.lostAt.delete(player.sessionId);
    this.backAt.delete(player.sessionId);
    if (this.state.phase !== Phase.PLAYING || !this.engine || this.engine.over) return;
    const seat = this.engineSeatOf(player.sessionId);
    if (seat >= 0) {
      this.seatOrder[seat] = ""; // vacated: a computer player takes it from here
      this.brains.delete(seat);
      const s = this.state.seats[seat];
      if (s) {
        s.gone = true;
        s.sessionId = "";
      }
    }
    if (this.endsWhenPlayerLeaves()) return; // nobody left: the framework ends it "abandoned"
    if (seat >= 0) this.engine.log.push(`${player.nickname} left. A computer player takes over`);
    this.refresh();
  }

  /** The fight goes on with a computer in the empty seat, as long as one person is still here. */
  protected override endsWhenPlayerLeaves(): boolean {
    return ![...this.state.players.values()].some((p) => !p.isBot);
  }

  /** A saved fight can have seats whose players left: those need nobody in the lobby. */
  protected override playersToStart(): number {
    return this.pendingLoad ? 1 : this.minPlayers;
  }

  /** Someone leaving during the ending doesn't change who won: let it play out. */
  protected override endGame(reason: string): void {
    if (reason === EndReason.ABANDONED && this.engine?.over && this.state.result.pending) return;
    super.endGame(reason);
  }

  /** Seats whose player left for good: the host decides who takes one over. */
  protected override claimableSeats(): SeatOption[] {
    if (!this.engine || this.engine.over) return [];
    return this.seatOrder.flatMap((sid, index) =>
      sid === "" ? [{ index, nickname: this.state.seats[index]?.nickname ?? "" }] : []
    );
  }

  protected override seatForHandover(oldSessionId: string, newSessionId: string): number {
    this.grantedHands.delete(oldSessionId);
    this.lostAt.delete(oldSessionId);
    const reveal = this.lastReveal.get(oldSessionId);
    this.lastReveal.delete(oldSessionId);
    if (reveal) this.lastReveal.set(newSessionId, reveal);
    return this.engineSeatOf(oldSessionId);
  }

  protected override reclaimSeat(seat: number, player: WaterFightPlayer): void {
    const s = this.state.seats[seat];
    if (!s) return;
    this.seatOrder[seat] = player.sessionId;
    this.frameworkSeatByEngineSeat[seat] = player.seat;
    s.sessionId = player.sessionId;
    s.nickname = player.nickname;
    s.gone = false;
    this.applyEngineNames(); // the reclaimer's real name now shows in the log
    this.brains.delete(seat);
    this.backAt.set(player.sessionId, Date.now());
    this.regrantHand(player.sessionId, s.hand);
    this.refresh();
  }

  protected override onGameEnded(): void {
    this.autoTimer?.clear();
    this.autoTimer = undefined;
    // Clear the reveal beat on EVERY end path — incl. framework abandon, which flips
    // phase directly without going through finishGame and could leave a timer armed.
    this.resultTimer?.clear();
    this.resultTimer = undefined;
    this.lastReveal.clear();
    this.state.actionDeadline = 0;
    this.state.currentTurn = "";
    this.state.awaitingKind = "";
    this.state.awaitingSeats.clear();
    this.state.attackActive = false;
    this.state.result.pending = false;
    this.state.result.deadline = 0;
  }
}
