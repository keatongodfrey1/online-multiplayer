/**
 * SpaceChase2Room - the thin Colyseus adapter over the pure Space Chase engine.
 *
 * The engine (SpaceChase2Engine) is the ONLY source of truth and is never
 * synced; the schema is a top-down projection (ships, the current prompt, deck
 * counts) plus a seq'd public event stream the view animates from. The engine
 * owns turn order and every prompt, so there is no TurnManager: the room routes
 * ACTION messages to whoever the engine is waiting on and runs one timer that
 * plays for bots, dropped-out players and timed-out choices.
 *
 * Lobby: each player picks a ship design, a color (one per player) and an
 * ability (one per player unless "Duplicate abilities" is on). The host sets
 * the game settings from the SC2_SETTINGS descriptor table.
 */
import type { Client } from "colyseus";
import type { Delayed } from "@colyseus/timer";
import {
  EndReason,
  Phase,
  SC2_ABILITIES,
  SC2_COLOR_SCHEMES,
  SC2_CARD_WAIT_MS,
  SC2_HISTORY_TYPES,
  SC2_SHIP_DESIGNS,
  SC2Event,
  SC2HistoryEntry,
  SC2Link,
  SC2Msg,
  SC2Player,
  SC2Ship,
  SC2State,
  SpaceChase2Engine as SC2,
  sc2CardMinMs,
  sc2EventMs,
  type SC2AbilityId,
  type SC2ColorScheme,
  type SC2Settings,
  type SC2ShipDesign,
  type SeatOption,
} from "@backbone/shared";
import { BaseGameRoom, type FrameworkSaveSeat } from "../../framework/BaseGameRoom.js";
import { describeEvent } from "./eventText.js";
import { parseAction, parseConfig, parsePick } from "./sanitize.js";
import { HISTORY_CAP, type ParsedSave, parseSave, serializeSave } from "./save.js";

type GameState = SC2.GameState;
type GameEvent = SC2.GameEvent;
type Action = SC2.Action;

/** Cap on the synced event stream (enough for a reconnect catch-up). */
const EVENTS_CAP = 40;
const HISTORY_TYPES = new Set<string>(SC2_HISTORY_TYPES);
/** How long a computer "thinks" after the animations finish, by game speed. */
const BOT_DELAY_MS: Record<string, number> = { normal: 900, fast: 500, turbo: 200 };

export class SpaceChase2Room extends BaseGameRoom<SC2State> {
  state = new SC2State();
  readonly minPlayers = 2;
  readonly maxPlayers = 6;
  override supportsBots = true;
  override allowLateJoin = true;
  override supportsReclaim = true;
  protected override supportsSaves = true;
  protected override botNicknames = ["Nova", "Comet", "Orbit", "Blaze", "Rocket", "Zap"];

  /** Server-only source of truth. */
  public engine!: GameState;
  /** sessionId by engine player index ("" = left for good: a computer flies the ship). */
  public seatOrder: string[] = [];
  /** Framework seat by engine player index (for "win:<seat>"). */
  public frameworkSeatByIndex: number[] = [];
  /** Overrides the game-speed bot delay (tests). */
  public botDelayOverrideMs: number | null = null;
  /** A dropped-out (disconnected) player's turn is flown for them after this long. */
  public dropGraceMs = 8000;
  /** How long the end-of-game winner beat holds before the standings screen. */
  public revealHoldMs = 12_000;
  /** How long a paused race waits for people who are disconnected (a dinner break). */
  public pauseGraceSeconds = 2 * 60 * 60;
  /** Scales the on-screen time the room waits for (tests set 0). */
  public animationScale = 1;

  /** Tests only: let the room's creator choose the dice. Never on for real players. */
  static allowSeed = false;
  private seedOption?: number;
  private botRng: () => number = Math.random;
  private autoTimer?: Delayed;
  private resultTimer?: Delayed;
  /** When each player who must act gets played for (epoch ms). */
  private dueAt = new Map<string, number>();
  /** Until when the clients are still animating what already happened (epoch ms). */
  private busyUntil = 0;
  /** When the game was paused (epoch ms), 0 = running. The game's own clock stops here. */
  private pausedAt = 0;
  private eventSeq = 0;
  /** Where the history is up to (see SC2HistoryEntry). */
  private histRound = 0;
  private histTurn = 0;
  private histOwner = "";
  /** The card a person is reading: everyone waits for their OK until `end` (game clock). */
  private reading: { seq: number; id: string; earliest: number; end: number } | null = null;
  /** Players who have moved on from the winner's screen. */
  private continued = new Set<string>();
  /** The Satellite peek last sent to each session (re-sent on reconnect). */
  private lastPeek = new Map<string, { card: number; peek: number[] }>();

  protected createPlayer(): SC2Player {
    const p = new SC2Player();
    const taken = [...this.state.players.values()] as SC2Player[];
    p.shipDesign = SC2_SHIP_DESIGNS.find((d) => !taken.some((t) => t.shipDesign === d)) ?? SC2_SHIP_DESIGNS[0]!;
    p.colorScheme = SC2_COLOR_SCHEMES.find((c) => !taken.some((t) => t.colorScheme === c)) ?? SC2_COLOR_SCHEMES[0]!;
    p.ability = SC2_ABILITIES.find((a) => !taken.some((t) => t.ability === a)) ?? SC2_ABILITIES[0]!;
    return p;
  }

  protected override onRoomCreate(options: unknown): void {
    const seed = (options as { seed?: unknown } | null)?.seed;
    if (SpaceChase2Room.allowSeed && typeof seed === "number" && Number.isFinite(seed)) this.seedOption = seed >>> 0;
    this.onMessage(SC2Msg.ACTION, (client, payload) => this.handleAction(client, payload));
    this.onMessage(SC2Msg.CONFIG, (client, payload) => this.handleConfig(client, payload));
    this.onMessage(SC2Msg.PICK, (client, payload) => this.handlePick(client, payload));
    this.onMessage(SC2Msg.CONTINUE, (client) => this.handleContinue(client));
    this.onMessage(SC2Msg.CARD_OK, (client) => this.handleCardOk(client));
    this.onMessage(SC2Msg.LEAVE_BEHIND, (client, payload) => this.handleLeaveBehind(client, payload));
    this.onMessage(SC2Msg.PAUSE, (client, payload) => this.handlePause(client, payload));
  }

  private lobbyPlayers(): SC2Player[] {
    return ([...this.state.players.values()] as SC2Player[]).sort((a, b) => a.seat - b.seat);
  }

  // ---- lobby: settings + picks ---------------------------------------------

  private handleConfig(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.LOBBY) return;
    if (client.sessionId !== this.state.hostSessionId) return;
    if (this.state.loadedSave) return; // a staged save carries its own settings
    const parsed = parseConfig(payload);
    if (!parsed) return;
    const c = this.state.config;
    switch (parsed.key) {
      case "deckReshuffles":
        c.deckReshuffles = parsed.value === "unlimited" ? -1 : parsed.value;
        break;
      case "disabledCards":
        c.disabledCards.clear();
        for (const id of parsed.value) c.disabledCards.push(id);
        break;
      default:
        (c as unknown as Record<string, unknown>)[parsed.key] = parsed.value;
    }
    this.fixAbilityPicks();
  }

  /** Give everyone a distinct ability again when duplicates are turned off. */
  private fixAbilityPicks(): void {
    if (this.state.config.duplicateAbilities) return;
    const used = new Set<string>();
    for (const p of this.lobbyPlayers()) {
      if (!p.ability || used.has(p.ability)) p.ability = SC2_ABILITIES.find((a) => !used.has(a)) ?? p.ability;
      used.add(p.ability);
    }
  }

  private handlePick(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.LOBBY) return;
    const pick = parsePick(payload);
    if (!pick) return;
    const targetId = pick.sessionId ?? client.sessionId;
    const target = this.state.players.get(targetId) as SC2Player | undefined;
    if (!target) return;
    if (targetId !== client.sessionId && !(target.isBot && client.sessionId === this.state.hostSessionId)) return;
    const others = this.lobbyPlayers().filter((p) => p.sessionId !== targetId);
    if (pick.shipDesign) target.shipDesign = pick.shipDesign;
    if (pick.colorScheme && !others.some((p) => p.colorScheme === pick.colorScheme)) target.colorScheme = pick.colorScheme;
    if (pick.ability && (this.state.config.duplicateAbilities || !others.some((p) => p.ability === pick.ability))) {
      target.ability = pick.ability;
    }
    if (pick.botLevel && target.isBot) target.botLevel = pick.botLevel;
    if (pick.ready !== undefined && !target.isBot) target.ready = pick.ready;
  }

  protected override onBotAdded(bot: SC2Player, options: unknown): void {
    const level = (options as { level?: unknown; difficulty?: unknown } | null) ?? {};
    bot.ready = true;
    bot.botLevel = level.level === "sneaky" || level.difficulty === "sneaky" ? "sneaky" : "easy";
  }

  /**
   * A bot's color can clash with a person's after a saved race (it came with
   * the save), and a race can't start like that: people keep theirs.
   */
  private fixColorPicks(): void {
    const all = this.lobbyPlayers();
    const used = new Set<string>();
    for (const p of [...all.filter((x) => !x.isBot), ...all.filter((x) => x.isBot)]) {
      if (used.has(p.colorScheme)) p.colorScheme = SC2_COLOR_SCHEMES.find((c) => !used.has(c)) ?? p.colorScheme;
      used.add(p.colorScheme);
    }
  }

  /** People (never the host) the race can't start with: still choosing, or with no ship in the saved race. */
  private notReady(): SC2Player[] {
    const pilots = this.stagedPilots();
    return this.lobbyPlayers().filter(
      (p) => !p.isBot && p.sessionId !== this.state.hostSessionId && (pilots ? !pilots.has(p.nickname.toLowerCase()) : !p.ready),
    );
  }

  /** The people in the staged saved race, by lower-case name (null = no save staged). */
  private stagedPilots(): Set<string> | null {
    const load = this.pendingLoad?.payload as ParsedSave | undefined;
    return load ? new Set(load.seats.filter((s) => !s.isBot).map((s) => s.nickname.toLowerCase())) : null;
  }

  private handleLeaveBehind(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.LOBBY || client.sessionId !== this.state.hostSessionId) return;
    const ids = (payload as { ids?: unknown } | null)?.ids;
    if (!Array.isArray(ids)) return;
    for (const p of this.notReady()) if (ids.includes(p.sessionId)) this.leaveBehind(p.sessionId, "started");
  }

  /**
   * Nobody is pulled into a race half way through choosing. A saved race starts
   * without the people who aren't here (a computer flies for them), but the host
   * has to be one of its pilots.
   */
  protected override canStartGame(): boolean {
    const pilots = this.stagedPilots();
    const host = this.state.players.get(this.state.hostSessionId);
    if (pilots && !pilots.has(host?.nickname.toLowerCase() ?? "")) return false;
    return this.notReady().length === 0;
  }

  private settingsFromConfig(): Partial<SC2Settings> {
    const c = this.state.config;
    return {
      turnLimit: c.turnLimit,
      deckReshuffles: c.deckReshuffles < 0 ? "unlimited" : c.deckReshuffles,
      abilitiesOn: c.abilitiesOn,
      duplicateAbilities: c.duplicateAbilities,
      doublesRollAgain: c.doublesRollAgain,
      boardLayout: c.boardLayout === "random" ? "random" : "classic",
      disabledCards: [...c.disabledCards],
      choiceTimerSeconds: c.choiceTimerSeconds,
      gameSpeed: c.gameSpeed === "fast" || c.gameSpeed === "turbo" ? c.gameSpeed : "normal",
    };
  }

  private writeConfig(s: SC2Settings): void {
    const c = this.state.config;
    c.turnLimit = s.turnLimit;
    c.deckReshuffles = s.deckReshuffles === "unlimited" ? -1 : s.deckReshuffles;
    c.abilitiesOn = s.abilitiesOn;
    c.duplicateAbilities = s.duplicateAbilities;
    c.doublesRollAgain = s.doublesRollAgain;
    c.boardLayout = s.boardLayout;
    c.disabledCards.clear();
    for (const id of s.disabledCards) c.disabledCards.push(id);
    c.choiceTimerSeconds = s.choiceTimerSeconds;
    c.gameSpeed = s.gameSpeed;
  }

  // ---- start / rematch -----------------------------------------------------

  protected onGameStart(): void {
    // The State (events, log, result) is reused across rematches: reset it all.
    this.state.events.clear();
    this.state.history.clear();
    this.state.cardOkSeq = 0;
    this.eventSeq = 0;
    this.histRound = 0;
    this.histTurn = 0;
    this.histOwner = "";
    this.reading = null;
    this.continued.clear();
    this.dueAt.clear();
    this.busyUntil = 0;
    this.clearPause();
    this.lastPeek.clear();
    this.resetResult();
    const players = this.lobbyPlayers();
    const seed = this.seedOption ?? (Math.floor(Math.random() * 0xffffffff) >>> 0);
    const load = this.pendingLoad?.payload as ParsedSave | undefined;
    this.pendingLoad = undefined;

    if (load) {
      this.engine = load.engine;
      for (const h of load.history) {
        const { dice, ...rest } = h;
        const entry = Object.assign(new SC2HistoryEntry(), rest);
        entry.dice.push(...dice);
        this.state.history.push(entry);
      }
      const last = load.history[load.history.length - 1];
      this.histRound = load.engine.round;
      this.histTurn = last?.turn ?? 0;
      this.histOwner = load.engine.turn?.playerId ?? "";
      // "" = not here (they had left before the save, or haven't come back): a computer flies it.
      this.seatOrder = load.seats.map((s, i) => {
        const p = players.find((x) => x.isBot === s.isBot && x.nickname.toLowerCase() === s.nickname.toLowerCase());
        if (!p) return "";
        // They fly the saved ship, so that's what a rematch starts from too.
        const ship = load.engine.players[i]!;
        p.shipDesign = ship.shipDesign;
        p.colorScheme = ship.colorScheme;
        p.ability = ship.ability ?? "";
        return p.sessionId;
      });
    } else {
      this.fixAbilityPicks();
      this.fixColorPicks();
      const settings = this.settingsFromConfig();
      const config: SC2.GameConfig = {
        settings,
        players: players.map((p, i) => ({
          id: `p${i}`,
          nickname: p.nickname,
          isBot: p.isBot,
          ...(p.isBot ? { botLevel: p.botLevel === "sneaky" ? ("sneaky" as const) : ("easy" as const) } : {}),
          shipDesign: p.shipDesign as SC2ShipDesign,
          colorScheme: p.colorScheme as SC2ColorScheme,
          ability: settings.abilitiesOn ? ((p.ability || null) as SC2AbilityId | null) : null,
        })),
      };
      this.engine = SC2.createGame(config, seed);
      this.seatOrder = players.map((p) => p.sessionId);
    }
    this.frameworkSeatByIndex = this.seatOrder.map((sid, i) => this.state.players.get(sid)?.seat ?? i);
    this.botRng = SC2.mulberry32((seed ^ 0x9e3779b9) >>> 0);

    this.state.ships.clear();
    this.engine.players.forEach((p, i) => {
      const ship = new SC2Ship();
      ship.id = p.id;
      ship.nickname = load ? (load.seats[i]?.nickname ?? p.nickname) : p.nickname;
      this.state.ships.push(ship);
      // Keep the engine's names in step with the room (a save may predate a rename).
      p.nickname = ship.nickname;
    });
    this.state.tubes.clear();
    this.state.holes.clear();
    for (const l of this.engine.board.tubes) this.state.tubes.push(Object.assign(new SC2Link(), { from: l.from, to: l.to }));
    for (const l of this.engine.board.holes) this.state.holes.push(Object.assign(new SC2Link(), { from: l.from, to: l.to }));
    this.afterApply([], null);
  }

  // ---- save / resume -------------------------------------------------------

  protected override isGameOver(): boolean {
    return !this.engine || this.engine.phase === "over";
  }

  protected override loadedSaveTurnLabel(parsed: unknown): number {
    return Math.max(1, (parsed as ParsedSave).engine.round);
  }

  protected override onSaveStaged(parsed: unknown): void {
    const save = parsed as ParsedSave;
    this.writeConfig(save.engine.settings);
    syncList(this.state.savedPilots, save.seats.filter((s) => !s.isBot).map((s) => s.nickname));
  }

  protected override onLoadedBotSeated(bot: SC2Player, savedSeat: FrameworkSaveSeat): void {
    const load = this.pendingLoad?.payload as ParsedSave | undefined;
    const i = load?.seats.findIndex((s) => s.isBot && s.nickname.toLowerCase() === savedSeat.nickname.toLowerCase()) ?? -1;
    const p = i >= 0 ? load!.engine.players[i] : undefined;
    bot.botLevel = load?.seats[i]?.botLevel ?? "easy";
    bot.ready = true;
    if (p) {
      bot.shipDesign = p.shipDesign;
      bot.colorScheme = p.colorScheme;
      bot.ability = p.ability ?? "";
    }
  }

  protected override parseSave(raw: unknown): ParsedSave | null {
    const parsed = parseSave(raw);
    if (!parsed) this.clients.getById(this.state.hostSessionId)?.send(SC2Msg.LOAD_FAILED, {});
    return parsed;
  }

  protected override serializeSave(): object | null {
    if (!this.engine || this.state.result.pending) return null;
    return serializeSave({
      engine: this.engine,
      history: [...this.state.history].map((h) => ({
        round: h.round,
        turn: h.turn,
        owner: h.owner,
        type: h.type,
        player: h.player,
        target: h.target,
        card: h.card,
        from: h.from,
        to: h.to,
        amount: h.amount,
        dice: [...h.dice],
        detail: h.detail,
      })),
      seats: this.engine.players.map((p, i) => {
        const sid = this.seatOrder[i] ?? "";
        const lp = sid ? (this.state.players.get(sid) as SC2Player | undefined) : undefined;
        const seat: { nickname: string; isBot: boolean; gone: boolean; botLevel?: "easy" | "sneaky" } = {
          nickname: this.state.ships[i]?.nickname ?? p.nickname,
          isBot: p.isBot,
          gone: !lp,
        };
        if (p.isBot) seat.botLevel = p.botLevel ?? "easy";
        return seat;
      }),
    });
  }

  // ---- game actions --------------------------------------------------------

  private idOfSession(sessionId: string): string | null {
    const i = this.seatOrder.indexOf(sessionId);
    return i >= 0 ? `p${i}` : null;
  }

  private sessionOfId(id: string): string {
    return this.seatOrder[Number(id.slice(1))] ?? "";
  }

  private handleAction(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.PLAYING || !this.engine || this.engine.phase === "over" || this.pausedAt) return;
    const id = this.idOfSession(client.sessionId);
    if (!id || !SC2.playersToAct(this.engine).includes(id)) return;
    const action = parseAction(payload, id);
    if (!action || !SC2.isLegalAction(this.engine, action)) return;
    this.apply(action);
  }

  private apply(action: Action): void {
    let res: SC2.ApplyResult;
    try {
      res = SC2.applyAction(this.engine, action);
    } catch {
      return; // defense in depth: a bad apply never crashes the room
    }
    this.engine = res.state;
    this.afterApply(res.events, action.playerId);
  }

  /** The single funnel every apply goes through (human, bot, timeout, start). */
  private afterApply(events: GameEvent[], actedBy: string | null): void {
    this.appendEvents(events);
    this.forwardPeek();
    this.syncFromEngine();
    if (this.engine.phase === "over") {
      if (!this.state.result.pending) this.beginResultReveal();
      return;
    }
    this.scheduleAuto(actedBy);
  }

  private shipName(id: string | null | undefined): string {
    if (!id) return "The board";
    const i = Number(id.slice(1));
    return this.state.ships[i]?.nickname || this.engine.players[i]?.nickname || "A player";
  }

  /** Publish the events and push back `busyUntil` by the time they take to show. */
  private appendEvents(events: GameEvent[]): void {
    let ms = 0;
    for (const e of events) {
      const row = describeEvent(e, (id) => this.shipName(id));
      if (!row) continue;
      const speed = this.engine.settings.gameSpeed;
      const reader = row.type === "CARD_DRAWN" && this.isHere(row.player);
      if (reader) row.amount = SC2_CARD_WAIT_MS[speed] ?? SC2_CARD_WAIT_MS.normal;
      this.pushEvent(row);
      if (reader) {
        const start = Math.max(this.gameNow(), this.busyUntil) + ms * this.animationScale;
        this.reading = {
          seq: this.eventSeq,
          id: row.player,
          earliest: start + sc2CardMinMs(speed) * this.animationScale,
          end: start + sc2EventMs(row, speed) * this.animationScale,
        };
      }
      ms += sc2EventMs(row, speed);
    }
    if (ms > 0) this.busyUntil = Math.max(this.gameNow(), this.busyUntil) + ms * this.animationScale;
  }

  private pushEvent(row: ReturnType<typeof describeEvent> & object): void {
    const ev = new SC2Event();
    ev.seq = ++this.eventSeq;
    ev.type = row.type;
    ev.player = row.player;
    ev.target = row.target;
    ev.card = row.card;
    ev.from = row.from;
    ev.to = row.to;
    ev.amount = row.amount;
    for (const d of row.dice) ev.dice.push(d);
    ev.detail = row.detail;
    ev.text = row.text;
    this.state.events.push(ev);
    while (this.state.events.length > EVENTS_CAP) this.state.events.shift();
    this.addHistory(row);
  }

  private addHistory(row: ReturnType<typeof describeEvent> & object): void {
    if (row.type === "ROUND_START") this.histRound = row.amount;
    if (row.type === "TURN_SKIPPED" || (row.type === "TURN_START" && row.detail !== "doubles")) {
      this.histTurn++;
      this.histOwner = row.player;
    }
    if (!HISTORY_TYPES.has(row.type)) return;
    const h = new SC2HistoryEntry();
    h.seq = this.eventSeq;
    h.round = this.histRound;
    h.turn = this.histTurn;
    h.owner = this.histOwner;
    h.type = row.type;
    h.player = row.player;
    h.target = row.target;
    h.card = row.card;
    h.from = row.from;
    h.to = row.to;
    h.amount = row.type === "CARD_DRAWN" ? 0 : row.amount;
    for (const d of row.dice) h.dice.push(d);
    h.detail = row.detail;
    this.state.history.push(h);
    while (this.state.history.length > HISTORY_CAP) this.state.history.shift();
  }

  /** A connected person (not a computer) is flying this ship. */
  private isHere(id: string): boolean {
    return !this.isComputer(id) && !!this.state.players.get(this.sessionOfId(id))?.connected;
  }

  /** The drawer has read their card: nobody waits any longer than the card's shortest showing. */
  private handleCardOk(client: Client): void {
    const r = this.reading;
    if (!r || this.pausedAt || this.idOfSession(client.sessionId) !== r.id) return;
    this.reading = null;
    this.state.cardOkSeq = r.seq;
    const saved = r.end - Math.max(this.gameNow(), r.earliest);
    if (saved <= 0) return;
    this.busyUntil -= saved;
    for (const [k, t] of this.dueAt) this.dueAt.set(k, t - saved);
    if (this.state.result.pending) this.scheduleResultEnd();
    else this.scheduleAuto(null);
  }

  /** The Satellite peek goes ONLY to the drawer (never into synced state or the log). */
  private forwardPeek(): void {
    const aw = this.engine.awaiting;
    if (aw?.kind !== "reorder") {
      this.lastPeek.clear();
      return;
    }
    const sid = this.sessionOfId(aw.playerId);
    if (!sid) return;
    const payload = { card: aw.card, peek: aw.peek.slice() };
    const prev = this.lastPeek.get(sid);
    if (prev && prev.card === payload.card && prev.peek.join() === payload.peek.join()) return;
    this.lastPeek.set(sid, payload);
    this.clients.getById(sid)?.send(SC2Msg.PEEK, payload);
  }

  // ---- pause ---------------------------------------------------------------

  /** The game's clock: real time, except that it stands still while paused. */
  private gameNow(): number {
    return this.pausedAt || Date.now();
  }

  /** Anyone in the race can pause it, and anyone can resume it (so nobody can hold it hostage). */
  private handlePause(client: Client, payload: unknown): void {
    if (this.state.phase !== Phase.PLAYING || !this.engine || this.engine.phase === "over") return;
    const id = this.idOfSession(client.sessionId);
    const on = (payload as { on?: unknown } | null)?.on;
    if (!id || typeof on !== "boolean" || on === !!this.pausedAt) return;
    this.setPaused(on ? id : "");
    this.scheduleAuto(null);
  }

  /** Stop the clocks for ship `id`, or ("") start them again. */
  private setPaused(id: string): void {
    if (id) {
      this.pausedAt = Date.now();
      this.state.pausedBy = id;
    } else {
      // Push every clock back by the length of the pause, so nobody loses time to it.
      const late = Date.now() - this.pausedAt;
      this.busyUntil += late;
      if (this.reading) {
        this.reading.earliest += late;
        this.reading.end += late;
      }
      for (const [k, t] of this.dueAt) this.dueAt.set(k, t + late);
      this.clearPause();
    }
    this.restartGraceTimers(); // a paused race waits much longer (graceSecondsInGame)
  }

  private clearPause(): void {
    this.pausedAt = 0;
    this.state.pausedBy = "";
  }

  // ---- auto-play: bots, dropouts, timeouts ---------------------------------

  private botDelay(): number {
    return this.botDelayOverrideMs ?? BOT_DELAY_MS[this.engine.settings.gameSpeed] ?? BOT_DELAY_MS.normal!;
  }

  /** Is a computer flying this ship (a bot, a player who left, or a dropped connection)? */
  private isComputer(id: string): boolean {
    const p = this.engine.players[Number(id.slice(1))];
    if (p?.isBot) return true;
    const sid = this.sessionOfId(id);
    return !sid || !this.state.players.has(sid);
  }

  private delayFor(id: string): number {
    if (this.isComputer(id)) return this.botDelay();
    const lp = this.state.players.get(this.sessionOfId(id));
    if (lp && !lp.connected) return this.dropGraceMs;
    const secs = this.engine.settings.choiceTimerSeconds;
    return secs > 0 ? secs * 1000 : Infinity;
  }

  private scheduleAuto(actedBy: string | null): void {
    this.autoTimer?.clear();
    this.autoTimer = undefined;
    if (this.state.phase !== Phase.PLAYING || !this.engine || this.engine.phase === "over") return;
    const toAct = SC2.playersToAct(this.engine);
    const now = this.gameNow();
    // Clocks start once the screens have finished showing what just happened.
    const base = Math.max(now, this.busyUntil);
    for (const id of [...this.dueAt.keys()]) if (!toAct.includes(id)) this.dueAt.delete(id);
    for (const id of toAct) {
      // A fresh clock for each new decision; a player still mid-decision keeps theirs.
      if (!this.dueAt.has(id) || id === actedBy) this.dueAt.set(id, base + this.delayFor(id));
    }
    // A computer acts a short "think" after the animations, even inside a human's window.
    for (const id of toAct) {
      if (this.isComputer(id)) this.dueAt.set(id, base + this.botDelay());
    }
    let humanDeadline = Infinity;
    for (const id of toAct) {
      const lp = this.state.players.get(this.sessionOfId(id));
      if (!this.isComputer(id) && lp?.connected) humanDeadline = Math.min(humanDeadline, this.dueAt.get(id)!);
    }
    this.state.actionDeadline = Number.isFinite(humanDeadline) && !this.pausedAt ? humanDeadline : 0;
    if (this.pausedAt) return; // resuming schedules again
    const next = Math.min(...toAct.map((id) => this.dueAt.get(id)!));
    if (!Number.isFinite(next)) return; // timer off: wait for the humans
    this.autoTimer = this.clock.setTimeout(() => this.autoPlay(), Math.max(0, next - now));
  }

  private autoPlay(): void {
    this.autoTimer = undefined;
    if (this.state.phase !== Phase.PLAYING || !this.engine || this.engine.phase === "over") return;
    const now = Date.now();
    const toAct = SC2.playersToAct(this.engine);
    const id = toAct
      .filter((x) => (this.dueAt.get(x) ?? Infinity) <= now + 5)
      .sort((a, b) => this.dueAt.get(a)! - this.dueAt.get(b)!)[0];
    if (!id) {
      this.scheduleAuto(null);
      return;
    }
    this.dueAt.delete(id);
    const lp = this.state.players.get(this.sessionOfId(id));
    // A connected human who ran out of time gets the safe default; anyone the
    // computer is flying (bot, left, dropped) gets a bot's choice (Easy for humans).
    const action =
      this.isComputer(id) || !lp?.connected
        ? SC2.chooseBotAction(this.engine, id, this.botRng)
        : SC2.defaultAction(this.engine, id, this.botRng);
    if (!action) {
      this.scheduleAuto(null);
      return;
    }
    this.apply(action);
  }

  // ---- end of game ---------------------------------------------------------

  private beginResultReveal(): void {
    this.autoTimer?.clear();
    this.autoTimer = undefined;
    this.state.actionDeadline = 0;
    const r = this.state.result;
    r.pending = true;
    r.winner = this.engine.winner ?? "";
    r.reason = this.engine.winReason ?? "";
    r.standings.clear();
    for (const id of SC2.standings(this.engine)) r.standings.push(id);
    this.continued.clear();
    this.scheduleResultEnd();
  }

  /** The winner's screen gets its full time, counted from when the last move has finished showing. */
  private scheduleResultEnd(): void {
    this.resultTimer?.clear();
    const now = Date.now();
    this.state.result.deadline = Math.max(now, this.busyUntil) + this.revealHoldMs;
    this.resultTimer = this.clock.setTimeout(() => this.finishGame(), this.state.result.deadline - now);
  }

  /** Everyone still here has seen the winner: no need to wait out the clock. */
  private finishIfAllContinued(): void {
    if (!this.state.result.pending) return;
    const here = this.seatOrder.filter((sid) => {
      const p = sid ? this.state.players.get(sid) : undefined;
      return !!p && !p.isBot && p.connected;
    });
    // Nobody connected (a refresh in a race against computers): leave it to the timer.
    if (here.length && here.every((sid) => this.continued.has(sid))) this.finishGame();
  }

  private handleContinue(client: Client): void {
    if (this.state.phase !== Phase.PLAYING || !this.state.result.pending) return;
    if (!this.idOfSession(client.sessionId)) return; // seated players only
    this.continued.add(client.sessionId);
    this.finishIfAllContinued();
  }

  private finishGame(): void {
    this.resultTimer?.clear();
    this.resultTimer = undefined;
    if (this.state.phase !== Phase.PLAYING) return; // idempotent (Continue vs timer)
    const w = this.engine.winner;
    if (w) this.endGame(this.winBySeat(this.frameworkSeatByIndex[Number(w.slice(1))] ?? 0));
    else this.endGame(EndReason.DRAW);
  }

  private resetResult(): void {
    const r = this.state.result;
    r.pending = false;
    r.winner = "";
    r.reason = "";
    r.standings.clear();
    r.deadline = 0;
  }

  // ---- projection ----------------------------------------------------------

  private syncFromEngine(): void {
    const e = this.engine;
    this.state.gamePhase = e.phase;
    e.players.forEach((p, i) => {
      const ship = this.state.ships[i];
      if (!ship) return;
      const sid = this.seatOrder[i] ?? "";
      const lp = sid ? this.state.players.get(sid) : undefined;
      ship.sessionId = lp ? sid : "";
      ship.shipDesign = p.shipDesign;
      ship.colorScheme = p.colorScheme;
      ship.ability = p.ability ?? "";
      ship.abilityUses = p.abilityUses;
      ship.position = p.position;
      ship.lostTurns = p.lostTurns;
      ship.extraTurns = p.extraTurns;
      ship.shield = p.shield;
      ship.spaceSuit = p.spaceSuit;
      ship.sixSevenCount = p.sixSevenCount;
      ship.isBot = p.isBot;
      ship.botLevel = p.botLevel ?? "";
      ship.autopilot = !p.isBot && (!lp || !lp.connected);
      const rolls = e.rolloff.rolls[p.id] ?? [];
      if (rolls.length !== ship.rolloffRolls.length || rolls.some((v, k) => ship.rolloffRolls[k] !== v)) {
        ship.rolloffRolls.clear();
        for (const v of rolls) ship.rolloffRolls.push(v);
      }
    });
    syncList(this.state.rolloffPending, e.phase === "rolloff" ? e.rolloff.pending : []);
    syncList(this.state.turnOrder, e.turnOrder);
    const cur = e.phase === "playing" ? (e.turn?.playerId ?? "") : "";
    this.state.currentPlayer = cur;
    this.state.currentTurn = cur ? this.sessionOfId(cur) : "";
    this.state.round = e.round;
    this.state.turnNumber = e.turnNumber;
    this.state.turnKind = e.phase === "playing" ? (e.turn?.kind ?? "") : "";
    this.state.doublesStreak = e.turn?.doublesStreak ?? 0;
    this.state.abilityUsed = e.turn?.abilityUsed ?? false;
    this.state.deckCount = e.deck.length;
    this.state.discardCount = e.discard.length;
    this.state.topDiscard = e.discard[e.discard.length - 1] ?? 0;
    this.state.reshufflesUsed = e.reshufflesUsed;
    this.state.deckEmpty = e.deck.length === 0;

    // The prompt: every field written every sync (reset when it doesn't apply).
    const aw = e.phase === "playing" ? e.awaiting : null;
    const pr = this.state.prompt;
    pr.kind = aw?.kind ?? "";
    pr.playerId = aw?.playerId ?? "";
    pr.card = aw && "card" in aw && aw.card ? aw.card : 0;
    syncList(pr.eligible, aw && (aw.kind === "choose_player" || aw.kind === "choose_players") ? aw.eligible : []);
    pr.count = aw?.kind === "choose_players" ? aw.count : 0;
    syncList(pr.options, aw?.kind === "choose_option" ? aw.options : []);
    pr.targetId = aw?.kind === "choose_option" ? (aw.targetId ?? "") : "";
    pr.destination = aw?.kind === "choose_player" ? (aw.destination ?? 0) : 0;
    pr.peekCount = aw?.kind === "reorder" ? aw.peek.length : 0;
    pr.threat = aw?.kind === "shield" ? aw.threat : "";
    pr.by = aw?.kind === "shield" ? (aw.by ?? "") : "";
    pr.amount = aw?.kind === "shield" ? (aw.amount ?? 0) : 0;
    pr.ability = aw?.kind === "shield" ? (aw.ability ?? "") : "";
    pr.defaultAnswer = aw?.kind === "shield" ? aw.defaultAnswer : "";
    if (e.phase !== "over") this.resetResult();
  }

  // ---- connections ---------------------------------------------------------

  protected override onPlayerDropped(player: SC2Player): void {
    if (this.state.phase !== Phase.PLAYING || !this.engine) return;
    this.finishIfAllContinued();
    if (this.engine.phase === "over") return;
    const id = this.idOfSession(player.sessionId);
    // A dropped player's pending choice is flown for them after a short grace.
    const base = Math.max(this.gameNow(), this.busyUntil);
    if (id && this.dueAt.has(id)) this.dueAt.set(id, Math.min(this.dueAt.get(id)!, base + this.dropGraceMs));
    this.syncFromEngine();
    this.scheduleAuto(null);
  }

  protected override onPlayerReconnected(player: SC2Player): void {
    if (this.state.phase !== Phase.PLAYING || !this.engine) return;
    const id = this.idOfSession(player.sessionId);
    if (id) this.dueAt.delete(id); // back in control: a fresh clock for their choice
    this.syncFromEngine();
    this.scheduleAuto(null);
  }

  /** Re-send the Satellite peek to its owner after a refresh (it isn't synced state). */
  protected override syncPrivate(client: Client): void {
    const payload = this.lastPeek.get(client.sessionId);
    if (payload) client.send(SC2Msg.PEEK, payload);
  }

  /** A break can be long, and nobody is held up by it: a paused race keeps everyone's ship. */
  protected override graceSecondsInGame(): number {
    return this.pausedAt ? this.pauseGraceSeconds : super.graceSecondsInGame();
  }

  /** The race flies on with a computer in the empty ship, as long as one person is still here. */
  protected override endsWhenPlayerLeaves(): boolean {
    return ![...this.state.players.values()].some((p) => !p.isBot);
  }

  /** A saved race can have ships whose players left: those need nobody in the lobby. */
  protected override playersToStart(): number {
    return this.pendingLoad ? 1 : this.minPlayers;
  }

  protected override onPlayerLeftForGood(player: SC2Player): void {
    if (this.state.phase === Phase.PLAYING) this.finishIfAllContinued();
    if (this.state.phase !== Phase.PLAYING || !this.engine || this.engine.phase === "over") return;
    const i = this.seatOrder.indexOf(player.sessionId);
    if (i < 0) return;
    this.seatOrder[i] = ""; // a computer (Easy) flies the ship from here
    if (this.state.pausedBy === `p${i}`) this.setPaused(""); // nobody is left waiting on their pause
    this.lastPeek.delete(player.sessionId);
    if (this.endsWhenPlayerLeaves()) return; // nobody left: the framework ends it "abandoned"
    this.pushEvent({
      type: "PLAYER_LEFT",
      player: `p${i}`,
      target: "",
      card: 0,
      from: 0,
      to: 0,
      amount: 0,
      dice: [],
      detail: "",
      text: `${this.shipName(`p${i}`)} left the game. A computer flies their ship now.`,
    });
    this.syncFromEngine();
    this.scheduleAuto(null);
  }

  /** The host decides who takes over a ship whose pilot left. */
  protected override claimableSeats(): SeatOption[] {
    if (!this.engine || this.engine.phase === "over") return [];
    return this.seatOrder.flatMap((sid, i) =>
      sid === "" && !this.engine.players[i]?.isBot ? [{ index: i, nickname: this.state.ships[i]?.nickname ?? "" }] : []
    );
  }

  protected override findReclaimableSeat(newcomer?: SC2Player): number {
    return this.ownOrFirst(this.claimableSeats(), newcomer);
  }

  protected override seatForHandover(oldSessionId: string, newSessionId: string): number {
    const peek = this.lastPeek.get(oldSessionId);
    this.lastPeek.delete(oldSessionId);
    if (peek) this.lastPeek.set(newSessionId, peek);
    return this.seatOrder.indexOf(oldSessionId);
  }

  protected override reclaimSeat(i: number, player: SC2Player): void {
    const ship = this.state.ships[i];
    const p = this.engine.players[i];
    if (!ship || !p) return;
    this.seatOrder[i] = player.sessionId;
    this.frameworkSeatByIndex[i] = player.seat;
    ship.nickname = player.nickname;
    p.nickname = player.nickname;
    player.shipDesign = p.shipDesign;
    player.colorScheme = p.colorScheme;
    player.ability = p.ability ?? "";
    this.dueAt.delete(p.id);
    this.afterApply([], null);
  }

  protected override onGameEnded(): void {
    this.autoTimer?.clear();
    this.autoTimer = undefined;
    this.resultTimer?.clear();
    this.resultTimer = undefined;
    this.dueAt.clear();
    this.clearPause();
    this.lastPeek.clear();
    this.state.actionDeadline = 0;
    this.state.currentPlayer = "";
    this.state.currentTurn = "";
    this.state.prompt.kind = "";
    this.state.prompt.playerId = "";
    this.state.result.pending = false;
    this.state.result.deadline = 0;
  }
}

/** Overwrite a synced string list only when it actually changed. */
function syncList(dst: { length: number; clear(): void; push(...v: string[]): number; [i: number]: string }, src: readonly string[]): void {
  if (dst.length === src.length && src.every((v, i) => dst[i] === v)) return;
  dst.clear();
  for (const v of src) dst.push(v);
}
