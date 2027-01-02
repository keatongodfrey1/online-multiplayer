/**
 * A table without a server, for the first real hand: the real rules, three computers, and the
 * same state and messages the real room sends, so the same TableView plays on it.
 */
import type { Room } from "@colyseus/sdk";
import { MAHJONGG_COMPUTERS, MahjonggEngine as M, type MahjonggLookBack, type MahjonggMine, MahjonggMsg, type MahjonggState, Phase } from "@backbone/shared";
import { callFor } from "./aim.js";

/** Every tile in the order it's taken. Chosen so that a first hand goes well, whichever of the two best hands you aim for; the screen says so. */
const PREPARED = "frbnin8iqg1qx8jwfjcup0vxah4g2xcekad8fzkprvyzz955qgtdb6otcwai0h6yweujldtps4zszfbyrmmed107q2mky96iszvbokvoyya934np5l4hmne5jgyu26l3t08l2wy3z3z77cur191x7hos";
const SEED = 11207;
const EAST = 2;
export const ME = "me";
const COMPUTERS = ["Junie", "Mae", "Otis"];

export const preparedGame = (name: string): M.GameState =>
  M.createGame([name, ...COMPUTERS], SEED, { cardId: M.STARTER_CARD, hands: 1, safetyNet: true }, { east: EAST, tiles: [...PREPARED].map((c) => parseInt(c, 36)) });

export function worthAsking(view: M.SeatView): boolean {
  const { tile } = view.window!;
  if (!M.whyNot(view, { type: "MAHJONGG" })) return true;
  if (callFor(view, M.callOptions(view))?.call || M.callAdvice(view)?.worthIt) return true;
  const held = view.rack.filter((t) => t === tile).length;
  return M.bestHands(view, 3).some((h) => h.groups.some((g) => g.tile === tile && !g.exposed && g.count > 2 && g.count > held));
}

/** What the real room would sync, as a plain object. Only the learner's own seat gets a rack. */
export function stateFrom(s: M.GameState, emblem: M.Tile, told: number): Partial<MahjonggState> {
  const together = s.phase !== "TURN" && s.phase !== "CALL";
  return {
    step: s.phase, hand: s.hand, east: s.east, wallCount: s.wall.length, charlestonStep: s.charleston.step, turnSeat: s.turn.seat, turnVia: s.turn.via, gotJokers: s.turn.gotJokers,
    windowFrom: s.window?.from ?? -1, windowTile: s.window?.tile ?? -1, result: s.result ? JSON.stringify(s.result) : "", history: JSON.stringify(s.history),
    dice: [...s.dice], windowWaits: [...(s.window?.waits ?? [])], discards: s.discards.map((d) => ({ ...d })),
    players: new Map(s.seats.map((p, i) => [i ? `c${i}` : ME, { sessionId: i ? `c${i}` : ME, nickname: p.name, seat: i, isBot: i > 0, connected: true, isHost: i === 0, ask: "all", level: "easy", emblem: i ? (MAHJONGG_COMPUTERS[p.name]?.emblem ?? 34) : emblem }])),
    seats: s.seats.map((p, i) => {
      const view = M.viewOf(s, i);
      const mine: MahjonggMine | null = i ? null : { n: told, rack: view.rack, passes: view.passes, asked: view.asked, answer: view.answer, calls: M.callOptions(view), win: !M.whyNot(view, { type: "MAHJONGG" }), alive: M.canStillWin(view) };
      return { sessionId: i ? `c${i}` : ME, nickname: p.name, computer: i > 0, level: "easy", score: p.score, wins: p.wins, count: p.rack.length, dead: p.dead, exposures: p.exposures.map((e) => ({ ...e, tiles: [...e.tiles] })), choosing: together && view.asked, mine: mine ? JSON.stringify(mine) : "" };
    }),
  } as unknown as Partial<MahjonggState>;
}

/** How long computers think and a discard lies there. Slower than at a real table: it's a first time. */
const THINK_MS = 1300;
const BEAT_MS = 1700;

export class LocalRoom {
  readonly sessionId = ME;
  readonly state: MahjonggState;
  private engine: M.GameState;
  private listeners = new Set<() => void>();
  private handlers = new Map<string, (payload: unknown) => void>();
  private timer?: ReturnType<typeof setTimeout>;
  private seq = 0;
  private told = 0;
  private held = false;
  /** The learner's own record, for looking back. */
  private story: MahjonggLookBack;
  /** Called with the finished game when the learner taps past the last screen. */
  onOver: (s: M.GameState) => void = () => undefined;
  readonly onStateChange = Object.assign((f: () => void) => void this.listeners.add(f), { remove: (f: () => void) => void this.listeners.delete(f) });

  constructor(name: string, private emblem: M.Tile) {
    this.engine = preparedGame(name);
    this.story = { hand: 1, dealt: [...this.engine.seats[0]!.rack], draws: [], passes: [], events: [] };
    this.state = { phase: Phase.PLAYING, roomCode: "LEARN", hostSessionId: ME, canSave: false, secretCard: false, secretCards: "[]", loadedSave: "", pausedBy: "", deadline: 0, now: Date.now(), events: [], config: { cardId: M.STARTER_CARD, hands: 1, safetyNet: true, clock: "none", level: "easy" } } as unknown as MahjonggState;
    this.sync();
  }
  /** What a view expects. It only ever uses the parts that are here. */
  asRoom(): Room<any, any> {
    return this as unknown as Room<any, any>;
  }
  onMessage(type: string, f: (payload: unknown) => void): () => void {
    this.handlers.set(type, f);
    return () => void this.handlers.delete(type);
  }
  send(type: string, payload?: unknown): void {
    if (type === MahjonggMsg.PAUSE) {
      this.state.pausedBy = (payload as { on: boolean }).on ? ME : "";
      this.changed();
    }
    if (type === MahjonggMsg.LOOK_BACK && this.engine.result) return this.handlers.get(MahjonggMsg.LOOK_BACK)?.({ ...this.story, passes: this.engine.seats[0]!.passes } satisfies MahjonggLookBack);
    if (type !== MahjonggMsg.ACT || this.state.pausedBy) return;
    const r = M.act(this.engine, 0, payload as M.Action);
    if (!r.ok) return void this.handlers.get(MahjonggMsg.REFUSED)?.(r.reason);
    this.engine = r.state;
    if (this.engine.phase === "MATCH_OVER") return this.onOver(this.engine);
    this.letGo();
    this.sync();
    this.changed();
  }
  /** Something is being read: the computers wait. */
  hold(on: boolean): void {
    this.held = on;
    this.plan();
  }
  start(): void {
    this.plan();
  }
  close(): void {
    clearTimeout(this.timer);
    this.listeners.clear();
    this.handlers.clear();
  }

  private sync(): void {
    const events = [...(this.state.events as unknown as { seq: number; data: string }[]), ...this.engine.events.map((e) => ({ seq: ++this.seq, data: JSON.stringify(e) }))].slice(-40);
    for (const e of this.engine.events) if (e.type === "DREW" && e.seat === 0) this.story.draws.push(this.engine.seats[0]!.rack.at(-1)!);
    this.story.events.push(...this.engine.events);
    this.engine.events = [];
    Object.assign(this.state, stateFrom(this.engine, this.emblem, ++this.told), { events });
  }
  private changed(): void {
    for (const f of this.listeners) f();
    this.plan();
  }
  /** In a first hand you're only asked about a tile that one of your three best hands could use. */
  private letGo(): void {
    if (this.engine.phase !== "CALL" || !M.waitingFor(this.engine).includes(0) || worthAsking(M.viewOf(this.engine, 0))) return;
    const r = M.act(this.engine, 0, { type: "SKIP" });
    if (r.ok) this.engine = r.state;
  }
  private plan(): void {
    clearTimeout(this.timer);
    if (this.state.pausedBy || this.held) return;
    const s = this.engine;
    const others = M.waitingFor(s).filter((x) => x > 0);
    if (s.phase === "HAND_OVER" && !others.length) return;
    if (!others.length && !M.canSettle(s)) return;
    this.timer = setTimeout(() => this.move(), s.phase === "CALL" ? BEAT_MS : s.phase === "DRAW" ? THINK_MS * (s.turn.undo?.turn.seat === 0 && !s.turn.undo.turn.tookBack ? 1 : 0.4) : THINK_MS);
  }
  private move(): void {
    let s = this.engine;
    const others = M.waitingFor(s).filter((x) => x > 0);
    // Everybody who decides about a discard, or who's ready, does so at once. Otherwise one at a time.
    for (const seat of s.phase === "CALL" || s.phase === "HAND_OVER" ? others : others.slice(0, 1)) {
      const r = M.act(s, seat, M.botAction(s, seat, "easy"));
      if (r.ok) s = r.state;
    }
    if (M.canSettle(s)) s = M.settle(s);
    this.engine = s;
    if (s.phase === "MATCH_OVER") return this.onOver(s);
    this.letGo();
    this.sync();
    this.changed();
  }
}
