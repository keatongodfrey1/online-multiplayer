/**
 * The table. The server is always ahead: its events wait in a queue and are played one by one,
 * so everybody sees tiles move (see picture.ts). When the queue is empty the screen equals the
 * state, and the buttons for what I can do now appear. A tap while something moves finishes
 * that movement, and nothing else.
 */
import "./mahjongg.css";
import type { Room } from "@colyseus/sdk";
import {
  LobbyMsg, MahjonggEngine as M, type MahjonggLookBack, type MahjonggMine, MahjonggMsg, type MahjonggPlayer, type MahjonggState, parseEvent, parseMine, Phase, seatViewOf, ServerMsg,
} from "@backbone/shared";
import type { GameView, GameViewContext } from "../../framework/GameView.js";
import { setMuted } from "../../framework/turnAlert.js";
import { afterPassing, goalOf, handsFor, setsBack, usedUp } from "./aim.js";
import { type Advice, adviceFrom, arrived, goalIn, question, speaks, switchAsk } from "./coach.js";
import { type Controls, controlsFor, lineFor, listed, passFrom, passTo } from "./controls.js";
import { firstTime } from "./firsts.js";
import { diceHtml, openingHtml } from "./dice.js";
import { type Plan, plan } from "./layout.js";
import { Motion, type Place } from "./motion.js";
import { after, fromMe, keepsLive, type Picture, pictureOf, seenTiles, settled } from "./picture.js";
import { type CoachLevel, isCalm, pinsOn, prefs, setAim, setPrefs, tellOnce } from "./prefs.js";
import { face, fetchAhead } from "./people.js";
import { ART, at, backdrop, btn, corners, floorHtml, mineHtml, moodOf, overHtml, rackHtml, round, seatHtml } from "./scene.js";
import { aimSheet, CardPaper, pinsHtml, turnTo, watchFolds } from "./cardPaper.js";
import { leaguePins, LeaguePaper } from "./league.js";
import { blindSheet, changeOptions, groupsSheet, helpPage, helpSheet, leaveSheet, lookBackSheet, menuSheet, seatSheet, sureSheet, swapsSheet } from "./sheets.js";
import { BACK, capital, esc, inOrder, spoken, tileHtml } from "./tiles.js";
import { isWhole, type Moment, moments } from "./lookback.js";
import { keepWin } from "./keepsakes.js";
import { keepTable } from "./saves.js";
import { listenForTaps, play, type Sound } from "./sounds.js";
import { stacks, wallsHtml } from "./walls.js";

/** More events than this waiting: skip ahead instead of showing them all. */
const TOO_FAR_BEHIND = 9;
const WAIT = "Wait, please";
const OPENED = "mahjongg:opened";
const REGIONS = ["back", "walls", "seats", "floor", "mine", "note", "acts", "rack", "live", "drawn", "over", "fx", "words", "corners", "pins", "pause", "sheet"] as const;
type Region = (typeof REGIONS)[number];
type SheetKind = "" | "menu" | "card" | "help" | "seat" | "swaps" | "call" | "change" | "leave" | "sure" | "first" | "aim" | "lookback";

export class TableView implements GameView {
  private room!: Room<any, MahjonggState>;
  private ctx!: GameViewContext;
  private el!: HTMLElement;
  private stage!: HTMLElement;
  private live!: HTMLElement;
  private at = {} as Record<Region, HTMLElement>;
  private html = new Map<Region, string>();
  private P!: Plan;
  private motion = new Motion(() => this.at.fx ?? null);
  private off: (() => void)[] = [];
  private closed = false;

  private shown: Picture | null = null;
  private queue: M.GameEvent[] = [];
  private seq = 0;
  private playing = false;
  /** The discard is still on its way, so it isn't drawn in its place yet. */
  private onItsWay = false;
  /** During the deal: how many tiles everybody has so far (-1: all). */
  private dealt = -1;
  private wallsIn = true;
  /** Everybody is rolling for East: only the cloth and the dice. */
  private rolling = false;
  private overIsNew = false;
  private words: { seat: M.Seat; text: string } | null = null;

  private newest: MahjonggMine | null = null;
  private controls: Controls | null = null;
  /** Places in my rack (as shown) that are picked, and which have just arrived. */
  private picked: number[] = [];
  private fresh = new Set<number>();
  private pickedFor = "";
  private sentFor = "";
  private sentTimer?: ReturnType<typeof setTimeout>;
  private tookBackIn = "";
  private uncalledIn = "";
  /** When the buttons last changed: a tap meant for the old ones mustn't press a new one. */
  private newButtons = 0;
  /** What I offered in the last trade, to say why there was none. */
  private offered = 0;
  /** The hand I'm going for as I last saw it, and what the coach has said about it. */
  private lastGoal: { id: string; hand: number; away: number; rack: M.Tile[] } | null = null;
  private toldScarce = new Set<string>();

  private stageOfCoach: 0 | 1 | 2 = 0;
  private advice: Advice | null = null;
  private helpFor = "";
  private help: M.Help | null = null;
  private places: M.Help | null = null;
  private message = "";
  private messageTimer?: ReturnType<typeof setTimeout>;

  private sheet: SheetKind = "";
  private sheetArg = "";
  /** The moments of the hand that's just over; null until the server has told my story. */
  private story: { hand: number; list: Moment[] | "lost" } | null = null;
  private jokerless = false;
  private league = new LeaguePaper(() => {
    const view = this.view();
    return { view, help: view && this.helped() ? this.placesNow(view) : null, helped: this.helped(), name: this.cardName(), cardId: this.state.config.cardId };
  });
  private warned = new Set<M.Tile>();
  /** In which hand I was asked what to aim for, and which better hands I turned down. */
  private aimAsked = 0;
  private stayed = new Set<string>();
  private card = new CardPaper(() => ({ cardId: this.state.config.cardId, view: this.view(), helped: this.helped() }));
  /** Leaving as soon as the table is kept. */
  private leaving = false;
  private returnTo: string | null = null;
  private clockOffset = 0;
  private lastNow = 0;
  /** This win is new in my album. */
  private firstWith = "";

  // ---- coming and going -------------------------------------------------------------------

  /** `firsts`: explain everything the first time it comes up (the guided hand). `hold`: let that table wait. */
  constructor(private o: { firsts?: boolean; hold?: (on: boolean) => void } = {}) {}

  mount(root: HTMLElement, room: Room<any, any>, ctx: GameViewContext): void {
    this.room = room;
    this.ctx = ctx;
    this.el = document.createElement("div");
    this.el.className = "mj";
    this.el.innerHTML = `<div class="stage">${REGIONS.map((r) => `<div class="${r === "fx" ? "fx" : "region"}" data-r="${r}"></div>`).join("")}</div><p class="sr" aria-live="polite"></p>`;
    root.appendChild(this.el);
    this.stage = this.el.querySelector(".stage")!;
    this.live = this.el.querySelector(".sr")!;
    for (const r of REGIONS) this.at[r] = this.el.querySelector(`[data-r="${r}"]`)!;
    this.P = plan(this.el.clientWidth || innerWidth, this.el.clientHeight || innerHeight);

    fetchAhead("junie", "mae", "otis", "petals", ...(this.P.shape === "low" ? [] : [`evening_${this.P.shape}`]));
    this.el.addEventListener("click", this.onClick);
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape" && this.sheet) this.closeSheet();
    };
    document.addEventListener("keydown", onKey);
    const sizes = new ResizeObserver(() => this.resized());
    sizes.observe(this.el);
    this.off.push(listenForTaps());
    room.onStateChange(this.onState);
    const seen = () => document.hidden && this.motion.finish();
    document.addEventListener("visibilitychange", seen);
    this.off.push(
      () => document.removeEventListener("keydown", onKey),
      () => document.removeEventListener("visibilitychange", seen),
      () => sizes.disconnect(),
      () => room.onStateChange.remove(this.onState),
      room.onMessage(MahjonggMsg.REFUSED, (r: M.Reason) => {
        this.sentFor = "";
        this.say(r.text);
        this.paint();
      }),
      room.onMessage(MahjonggMsg.HELP, (h: M.Help | null) => {
        this.help = h;
        this.think();
        if (this.state.secretCard && !this.playing) this.paint();
      }),
      room.onMessage(MahjonggMsg.LOOK_BACK, (lb: MahjonggLookBack) => {
        const pic = this.shown;
        if (!pic || this.state.secretCard) return;
        const { cardId, hands, safetyNet } = this.state.config;
        this.story = { hand: lb.hand, list: !isWhole(lb) ? "lost" : moments(lb, pic.me, pic.seats.map((x) => x.name), { cardId, hands, safetyNet }) };
        if (this.sheet === "lookback") this.paintSheet();
      }),
      room.onMessage(MahjonggMsg.MINE, (m: MahjonggMine) => {
        this.newest = m;
        this.sentFor = "";
        if (!this.playing) this.paint();
      }),
      room.onMessage(ServerMsg.SAVE_DATA, (save: unknown) => {
        const kept = keepTable(this.state.roomCode, save);
        if (this.leaving && kept) return this.ctx.leave();
        if (!this.state.pausedBy) this.say(kept ? "Saved on this device. You'll find it when you come back." : "This browser doesn't keep saved games.");
      })
    );
    this.onState();
  }

  unmount(): void {
    this.closed = true;
    this.motion.finish();
    clearTimeout(this.messageTimer);
    clearTimeout(this.sentTimer);
    for (const f of this.off) f();
    this.el.remove();
  }

  private resized(): void {
    const [w, h] = [this.el.clientWidth, this.el.clientHeight];
    if (!w || !h || (w === this.P.W && h === this.P.H)) return;
    this.P = plan(w, h);
    this.motion.finish();
    this.paint();
  }

  // ---- what the server says --------------------------------------------------------------------

  private get state(): MahjonggState {
    return this.room.state;
  }
  private me(): MahjonggPlayer | undefined {
    return this.state.players.get(this.ctx.mySessionId) as MahjonggPlayer | undefined;
  }
  private view(): M.SeatView | null {
    return seatViewOf(this.state, this.ctx.mySessionId, this.newest);
  }
  private mine(): MahjonggMine | null {
    const synced = parseMine([...this.state.seats].find((s) => s.sessionId === this.ctx.mySessionId));
    return synced && this.newest && this.newest.n > synced.n ? this.newest : synced;
  }
  private target(): Picture | null {
    const view = this.view();
    return view && pictureOf(this.state, view);
  }

  private onState = (): void => {
    if (this.closed || this.state.phase !== Phase.PLAYING) return;
    const target = this.target();
    if (!target) return;
    if (this.state.now !== this.lastNow) {
      this.lastNow = this.state.now;
      this.clockOffset = this.state.now - Date.now();
    }
    const events = [...this.state.events];
    if (!this.shown) {
      this.shown = target;
      this.seq = events.at(-1)?.seq ?? 0;
      const opening = this.openingEvents();
      if (opening.length) this.queue.push(...opening);
    } else {
      for (const e of events) if (e.seq > this.seq) this.queue.push(parseEvent(e));
      this.seq = Math.max(this.seq, events.at(-1)?.seq ?? 0);
    }
    this.sentFor = "";
    void this.pump();
  };

  /** The deal, if this is the first time anybody on this device sees it. */
  private openingEvents(): M.GameEvent[] {
    const first = [...this.state.events].filter((e) => e.seq <= 2).map(parseEvent);
    const fresh = first.some((e) => e.type === "DEALT") && this.state.step === "CHARLESTON" && this.state.charlestonStep === 0;
    if (!fresh) return [];
    const key = `${this.state.roomCode}:${JSON.stringify(first)}`;
    try {
      if (sessionStorage.getItem(OPENED) === key) return [];
      sessionStorage.setItem(OPENED, key);
    } catch {
      // then a refresh shows it again
    }
    return first;
  }

  // ---- playing events one by one -----------------------------------------------------------------

  private async pump(): Promise<void> {
    if (this.playing || this.closed) return;
    this.playing = true;
    try {
      for (;;) {
        if (this.closed) return;
        const e = this.queue.shift();
        if (e) {
          if (document.hidden || this.queue.length >= TOO_FAR_BEHIND) {
            this.queue = [];
            break;
          }
          this.motion.rush = this.queue.length > 4;
          await this.play(e);
          continue;
        }
        const target = this.target();
        // A discard nobody took goes away without an event of its own.
        if (this.shown?.live && target && !target.live) await this.putAway();
        if (!this.queue.length) break;
      }
    } finally {
      this.playing = false;
      this.motion.rush = false;
    }
    this.catchUp();
  }

  /** Make the screen equal to the state. */
  private catchUp(): void {
    const target = this.target();
    if (!target || this.closed) return;
    this.motion.clear();
    this.onItsWay = false;
    this.dealt = -1;
    this.rolling = false;
    this.wallsIn = true;
    this.words = null;
    const before = this.shown;
    this.shown = target;
    if (before && inOrder(before.rack).join() !== inOrder(target.rack).join()) {
      this.picked = [];
      this.fresh.clear();
    }
    this.paint();
    const c = this.controls;
    if (c?.mine && this.pickedFor !== c.question + "!") {
      this.pickedFor = c.question + "!";
      if (this.shown.phase === "DRAW" || this.shown.phase === "CALL") play("turn");
    }
    if (!this.playing) this.watchGoal();
    this.papers();
  }

  /** Things about your hand that change without your doing: the coach says so when it happens. */
  private watchGoal(): void {
    const view = this.view();
    if (!view || !this.helped() || this.coach() !== "guide" || this.state.secretCard || !afterPassing(view)) return;
    const goal = goalOf(view);
    const was = this.lastGoal;
    this.lastGoal = goal?.chosen ? { id: goal.hand.hand.id, hand: view.hand, away: goal.away, rack: [...view.rack] } : null;
    if (!goal?.chosen) return;
    const words = usedUp(goal, was && was.id === goal.hand.hand.id && was.hand === view.hand && M.without(view.rack, was.rack) ? was.away : null);
    if (!words || this.toldScarce.has(`${view.hand}.${words}`)) return;
    this.toldScarce.add(`${view.hand}.${words}`);
    this.say(words, 6000);
  }

  /** Papers that come by themselves: which hand to aim for, and in the guided hand whatever is new. */
  private papers(): void {
    const view = this.view();
    if (!view || this.playing || this.sheet) return;
    if (this.aimAsked !== view.hand && afterPassing(view)) {
      this.aimAsked = view.hand;
      // Coming back late in a hand isn't the moment for it.
      if (this.helped() && this.coach() === "guide" && !this.state.secretCard && !pinsOn(view.options.cardId).length && view.discards.length < 6) return this.openSheet("aim");
    }
    if (!this.o.firsts || (!this.controls?.mine && !afterPassing(view))) return;
    const first = firstTime(view, this.mine()?.win ?? false, (id) => prefs().told.includes(`first:${id}`));
    if (first && tellOnce(`first:${first.id}`)) this.openSheet("first", first.id);
  }

  private name(seat: M.Seat): string {
    return this.shown!.seats[seat]!.name;
  }

  private async play(e: M.GameEvent): Promise<void> {
    if (this.shown!.live && !keepsLive(this.shown!, e)) await this.putAway();
    const line = lineFor(e, (s) => this.name(s), this.shown!.me);
    if (line) this.say(line);
    switch (e.type) {
      case "ROLLED_FOR_EAST":
        return this.rollForEast(e);
      case "DEALT":
        return this.deal(e);
      case "PASSED":
        return this.pass(e.step);
      case "VOTED":
        this.advance(e);
        return this.coach() === "guide" ? this.untilTapped(line) : this.motion.wait(1500);
      case "COURTESY":
        await this.courtesy(e);
        return line ? this.untilTapped(e.count ? line : `${this.offered ? `${this.name((this.shown!.me + 2) % 4)} offered none` : "You offered none"}, so there's no trade.`) : undefined;
      case "DREW":
        return this.draw(e.seat, e);
      case "DISCARDED":
        return this.discard(e);
      case "WAITED":
        this.advance(e);
        this.speak(e.seat, WAIT);
        this.hear("bell");
        return this.motion.wait(900);
      case "CALLED":
        return this.call(e);
      case "TOOK_BACK":
        return this.takeBack(e);
      case "UNCALLED":
        if (e.seat === this.shown!.me) this.uncalledIn = this.callKey();
        this.advance(e);
        this.speak(e.seat, "I'll leave it after all");
        return this.motion.wait(1100);
      case "OUTRANKED":
        this.speak(e.seat, "I wanted that");
        return this.motion.wait(1300);
      case "CHANGED":
        this.advance(e);
        return this.motion.wait(500);
      case "EXCHANGED":
        await this.exchange(e);
        this.groupOrMine(e.owner, e.exposure)[this.shown!.seats[e.owner]!.exposures[e.exposure]!.tiles.filter((t) => t !== M.JOKER).length - 1]?.classList.add("lit");
        // Your own swap you've just made yourself: once explained is enough.
        return e.seat !== this.shown!.me || this.o.firsts ? this.untilTapped(line) : undefined;
      case "FALSE_MAHJONGG":
        return this.falseWin(e);
      case "DIED":
      case "BAD_CHALLENGE":
        this.advance(e);
        return this.motion.wait(2200);
      case "HAND_OVER":
        return this.handOver(e);
      case "MATCH_OVER":
        return;
    }
  }

  /** Something worth reading: with the coach it stays until a tap, in the guided hand as long as it takes. */
  private async untilTapped(text: string): Promise<void> {
    if (this.coach() !== "guide") return;
    this.motion.rush = false;
    this.o.hold?.(true);
    clearTimeout(this.messageTimer);
    this.message = text;
    this.paintNote();
    this.set("acts", `<div class="acts" ${at(this.P.acts)}><span class="hint">Tap to go on</span></div>`);
    await this.motion.wait(this.o.firsts ? 90000 : 5000);
    this.motion.rush = false;
    this.message = "";
    this.o.hold?.(false);
  }

  private advance(e: M.GameEvent): void {
    this.shown = after(this.shown!, e, this.target() ?? this.shown!);
    this.paint();
  }

  // ---- places ----------------------------------------------------------------------------------

  private spot(el: Element | null | undefined): Place | null {
    if (!el) return null;
    const a = el.getBoundingClientRect();
    if (!a.width) return null;
    const b = this.stage.getBoundingClientRect();
    return { x: a.left - b.left, y: a.top - b.top, w: a.width };
  }
  private seatSpot(seat: M.Seat): Place {
    const { P } = this;
    const rel = fromMe(this.shown!.me, seat);
    if (rel === 0) return { x: P.W / 2 - P.w / 2, y: P.rack[1] - P.w * 1.4, w: P.w };
    const r = this.stage.querySelector(`[data-seat="${seat}"] .shelf`);
    const s = this.spot(r);
    if (!s) return { x: P.W / 2, y: P.far, w: P.mw };
    return { x: s.x + s.w / 2 - P.mw / 2, y: s.y + (P.seats[rel].at === "side" ? P.H * 0.13 : 0), w: P.mw };
  }
  private wallSpot(): Place {
    const { P } = this;
    const { next } = this.walls();
    if (next) return { x: next[0] - 13, y: next[1] - 6, w: 26 };
    return this.spot(this.stage.querySelector(".wall .t:last-child")) ?? { x: P.W / 2 - 12, y: P.live.y, w: 24 };
  }
  private liveSpot(): Place {
    const { x, y, w } = this.P.live;
    return { x: x - w / 2, y: y - w * 0.7, w };
  }
  private drawnSpot(): Place {
    const { P } = this;
    const w = P.w * 1.12;
    return { x: P.acts[0] + 6, y: P.acts[1] + 44 - w * 1.25 - 4, w };
  }
  private rackTile(i: number): Element | null {
    return this.at.rack.querySelector(`[data-i="${i}"] .t`);
  }
  /** Which places in my rack hold these tiles: the picked ones first. */
  private placesOf(tiles: readonly M.Tile[]): number[] {
    const rack = this.rack();
    const used = new Set<number>();
    return tiles.map((t) => {
      const i = this.picked.find((k) => rack[k] === t && !used.has(k)) ?? rack.findIndex((x, k) => x === t && !used.has(k));
      used.add(i);
      return i;
    });
  }
  private rack(): M.Tile[] {
    return inOrder(this.shown!.rack);
  }
  private hide(el: Element | null | undefined, on = true): void {
    const box = el?.closest<HTMLElement>("button, .t");
    if (box) box.style.visibility = on ? "hidden" : "";
  }

  // ---- the movements ------------------------------------------------------------------------------

  /** A sound belongs to a movement you see: when things go by at once, they go by silently. */
  private hear(what: Sound): void {
    if (!this.motion.rush) play(what);
  }

  private speak(seat: M.Seat, text: string): void {
    this.words = { seat, text };
    this.live.textContent = `${seat === this.shown!.me ? "You" : this.name(seat)}: ${text}`;
    this.paintWords();
  }

  private async rollForEast(e: Extract<M.GameEvent, { type: "ROLLED_FOR_EAST" }>): Promise<void> {
    const pic = this.shown!;
    this.wallsIn = false;
    this.dealt = 0;
    this.rolling = true;
    this.motion.clear();
    this.paint();
    const show = (round: number, rolled: boolean, done: boolean) => this.set("over", openingHtml(this.P, pic, e.rolls[round]!, { rolled, east: done ? e.east : -1, again: round > 0 }));
    show(0, false, false);
    await this.motion.wait(7000); // a tap ends it
    this.motion.rush = false;
    for (let i = 0; i < e.rolls.length; i++) {
      show(i, true, false);
      this.hear("dice");
      await this.motion.wait(1500);
      this.motion.rush = false;
      const last = i === e.rolls.length - 1;
      show(i, true, last);
      await this.motion.wait(last ? 2200 : 1300);
      this.motion.rush = false;
    }
    this.rolling = false;
    this.set("over", "");
  }

  private async deal(e: Extract<M.GameEvent, { type: "DEALT" }>): Promise<void> {
    const target = this.target()!;
    // The hand may be further already: show the deal, not what came after it.
    this.shown = { ...target, hand: e.hand, east: e.east, dice: [...e.dice], live: null, discards: [], result: null, wall: M.TOTAL_TILES, phase: "CHARLESTON", drawn: null, seats: target.seats.map((s, i) => ({ ...s, exposures: [], dead: false, count: i === e.east ? 14 : 13 })) };
    this.overIsNew = false;
    this.dealt = 0;
    this.wallsIn = false;
    this.paint();
    await this.motion.wait(60);
    this.wallsIn = true;
    this.paint();
    this.hear("shuffle");
    await this.motion.wait(700);
    const [a = 1, b = 1] = e.dice;
    this.set("over", `<div class="broke" ${at([this.P.floor[0], this.P.floor[1], this.P.floor[2], this.P.floor[3]])}>${diceHtml([a, b], true)}<p>${e.east === target.me ? "You are" : `${capital(this.name(e.east))} is`} East and rolled ${a + b}. The wall opens there.</p></div>`);
    this.hear("dice");
    await this.motion.wait(1700);
    this.set("over", "");
    for (const n of [4, 8, 12, 14]) {
      const flights = [0, 1, 2, 3].flatMap((k) => {
        const seat = (e.east + k) % 4;
        const to = this.seatSpot(seat);
        return [0, 1].map((j) => this.motion.glide(BACK, this.wallSpot(), { ...to, x: to.x + (j - 0.5) * to.w }, { ms: 420, delay: k * 90 + j * 40 }));
      });
      await Promise.all(flights);
      this.at.fx.replaceChildren();
      this.hear("stack");
      this.dealt = n === 14 ? -1 : n;
      const given = n === 14 ? 53 : n * 4;
      this.shown = { ...this.shown, wall: M.TOTAL_TILES - given };
      this.paint();
      await this.motion.wait(90);
    }
  }

  private async pass(step: number): Promise<void> {
    const before = this.shown!;
    const me = before.me;
    const target = this.target()!;
    const mine = this.view()?.passes.find((p) => p.step === step);
    const gave = mine?.gave ?? [];
    const { P } = this;
    const from = this.placesOf(gave).map((i) => this.spot(this.rackTile(i)));
    const flat = (seat: M.Seat, k: number): Place => {
      const s = this.seatSpot(seat);
      return { ...s, x: s.x + (k - 1) * s.w * 1.05 };
    };
    const mid = (k: number): Place => ({ x: P.W / 2 + (k - 1.5) * P.w * 1.04, y: P.rack[1] - P.w * 1.5, w: P.w });
    const over = [0, 1, 2].map((k): Place => (from[k] ? { ...from[k]!, y: from[k]!.y - P.w * 0.62 } : mid(k)));
    this.placesOf(gave).forEach((i) => this.hide(this.rackTile(i)));
    this.set("acts", "");
    this.set("note", "");
    await Promise.all(gave.map((t, k) => this.motion.flip(t, from[k]!, over[k]!, { ms: 460, delay: k * 60 })));
    this.at.fx.replaceChildren();
    const legs: Promise<void>[] = [];
    for (let seat = 0; seat < 4; seat++)
      for (let k = 0; k < 3; k++) {
        const to = passTo(seat, step);
        legs.push(this.motion.glide(BACK, seat === me ? over[k]! : flat(seat, k), to === me ? mid(k) : flat(to, k), { ms: 1250, delay: k * 70 }));
      }
    await Promise.all(legs);
    this.at.fx.replaceChildren();
    // Only this pass: the state may be further already.
    const rack = step === this.view()?.passes.at(-1)?.step ? target.rack : [...(M.without(before.rack, gave) ?? before.rack), ...(mine?.got ?? [])];
    await this.arrive({ ...target, rack: [...rack], phase: "CHARLESTON" }, mine?.got ?? [], mid);
    const text = this.view() && step === this.view()!.passes.at(-1)?.step ? arrived(this.view()!) : "";
    if (text && gave.length === 3) this.say(text, 4200);
    else if (mine) this.say(`${this.name(passFrom(me, step))} passed you ${mine.got.length ? M.NUMBER_WORDS[mine.got.length] : "nothing you kept"}. The rest went on unseen.`, 4200);
  }

  private async courtesy(e: Extract<M.GameEvent, { type: "COURTESY" }>): Promise<void> {
    const me = this.shown!.me;
    if (e.a !== me && e.b !== me) {
      const [a, b] = [this.seatSpot(e.a), this.seatSpot(e.b)];
      await Promise.all(Array.from({ length: e.count }, (_, k) => [this.motion.glide(BACK, a, b, { ms: 1000, delay: k * 80 }), this.motion.glide(BACK, b, a, { ms: 1000, delay: k * 80 })]).flat());
      return;
    }
    const mine = this.view()?.passes.find((p) => p.step === 6);
    const other = this.seatSpot(e.a === me ? e.b : e.a);
    const { P } = this;
    const mid = (k: number): Place => ({ x: P.W / 2 + (k - 1.5) * P.w * 1.04, y: P.rack[1] - P.w * 1.5, w: P.w });
    const places = this.placesOf(mine?.gave ?? []);
    const from = places.map((i) => this.spot(this.rackTile(i)));
    places.forEach((i) => this.hide(this.rackTile(i)));
    this.set("acts", "");
    await Promise.all([...from.map((f, k) => this.motion.glide(BACK, f, other, { ms: 1000, delay: k * 80 })), ...(mine?.got ?? []).map((_, k) => this.motion.glide(BACK, other, mid(k), { ms: 1000, delay: k * 80 }))]);
    this.at.fx.replaceChildren();
    await this.arrive({ ...this.target()!, live: null, discards: [], drawn: null }, mine?.got ?? [], mid);
  }

  /** Tiles somebody passed me turn over into my rack. */
  private async arrive(next: Picture, got: readonly M.Tile[], from: (k: number) => Place): Promise<void> {
    this.shown = next;
    this.picked = [];
    this.fresh = new Set(this.placesOf(got));
    this.paint();
    const spots = [...this.fresh].map((i) => this.rackTile(i));
    spots.forEach((s) => this.hide(s));
    await Promise.all(got.map((t, k) => this.motion.flip(t, from(k), this.spot(spots[k]), { ms: 760, delay: k * 90, up: true })));
    if (got.length) this.hear("group");
    spots.forEach((s) => this.hide(s, false));
    this.at.fx.replaceChildren();
  }

  private async draw(seat: M.Seat, e: M.GameEvent): Promise<void> {
    const from = this.wallSpot();
    if (seat !== this.shown!.me) {
      this.advance(e);
      return this.motion.glide(BACK, from, this.seatSpot(seat), { ms: 460 }).then(() => {
        this.hear("far");
        this.at.fx.replaceChildren();
      });
    }
    this.set("acts", "");
    this.set("note", "");
    const next = after(this.shown!, e, this.target()!);
    const tile = next.drawn;
    this.shown = { ...next, drawn: null };
    this.paint();
    await this.motion.glide(BACK, from, this.drawnSpot(), { ms: 560 });
    if (tile === null) return;
    this.shown = next;
    this.at.fx.replaceChildren();
    this.paint();
    const t = this.at.drawn.querySelector(".t");
    if (!isCalm() && !this.motion.rush) t?.animate([{ transform: "perspective(400px) rotateY(88deg)" }, { transform: "none" }], { duration: 340, easing: "ease-out" });
    this.live.textContent = `You drew ${M.countName(tile, 1)}`;
    await this.motion.wait(1000);
    // On the rack with it.
    const start = this.spot(this.at.drawn.querySelector(".t"));
    this.shown = { ...this.shown!, rack: [...this.shown!.rack, tile], drawn: null };
    this.picked = [];
    const i = this.rack().lastIndexOf(tile);
    this.fresh = new Set([i]);
    this.paint();
    const place = this.rackTile(i);
    this.hide(place);
    await this.motion.glide(tile, start, this.spot(place), { ms: 480, stand: true });
    this.hear("rack");
    this.hide(place, false);
    this.at.fx.replaceChildren();
  }

  private async discard(e: Extract<M.GameEvent, { type: "DISCARDED" }>): Promise<void> {
    const mine = e.seat === this.shown!.me;
    const from = mine ? this.spot(this.rackTile(this.placesOf([e.tile])[0]!)) : this.seatSpot(e.seat);
    this.onItsWay = true;
    this.picked = [];
    this.fresh.clear();
    this.advance(e);
    this.speak(e.seat, spoken(e.tile));
    await this.motion.glide(e.tile, from, this.liveSpot(), { ms: 680 });
    this.hear("cloth");
    this.onItsWay = false;
    this.paint();
    this.at.fx.replaceChildren();
    if (e.tile === M.JOKER) this.say("A joker that's put down is out of the game. Nobody can call it.");
    await this.motion.wait(260);
  }

  /** Nobody took it: to the used tiles. */
  private async putAway(): Promise<void> {
    const tile = this.shown!.live!.tile;
    const from = this.spot(this.at.live.querySelector(".t"));
    this.words = null;
    this.paintWords();
    const count = seenTiles({ ...this.shown!, live: null })[tile]!;
    const cell = this.spot(this.at.floor.querySelector(`[data-cell="${tile}"]`));
    const to: Place = cell ? { x: cell.x + cell.w / 2 - this.P.fw / 2, y: cell.y + 2, w: this.P.fw } : { x: this.P.live.x - 20, y: this.P.live.y - 10, w: 40 };
    this.onItsWay = true;
    this.paint();
    await this.motion.glide(tile, from, to, { ms: 520, face: cell ? "m" : "p" });
    this.onItsWay = false;
    this.shown = settled(this.shown!);
    this.at.fx.replaceChildren();
    this.paint();
    if (cell && count > 1 && !this.shown.official && tellOnce("dots")) this.say(`${capital(M.NUMBER_WORDS[count]!)} brass dots: everyone can see ${M.countName(tile, count)} now. ${tile === M.FLOWER ? "There are eight flowers." : "Four dots means that tile is gone."}`, 6500);
  }

  private async call(e: Extract<M.GameEvent, { type: "CALLED" }>): Promise<void> {
    const me = this.shown!.me;
    const own = e.seat === me;
    const tiles = [e.tile, ...e.tiles.slice(1)];
    const start = [this.spot(this.at.live.querySelector(".t")), ...(own ? this.placesOf(tiles.slice(1)).map((i) => this.spot(this.rackTile(i))) : tiles.slice(1).map(() => this.seatSpot(e.seat)))];
    this.speak(e.seat, "I want that");
    this.set("acts", "");
    await this.motion.wait(own ? 200 : 800);
    this.picked = [];
    this.fresh.clear();
    this.advance(e);
    this.speak(e.seat, "I want that");
    const box = own ? this.at.mine.querySelector(".mine > :last-child") : this.groupOf(e.seat, this.shown!.seats[e.seat]!.exposures.length - 1);
    const to = box instanceof Array ? box : [...(box?.children ?? [])];
    const spots = to.map((t) => this.spot(t));
    to.forEach((t) => ((t as HTMLElement).style.visibility = "hidden"));
    await Promise.all(tiles.map((t, i) => this.motion.glide(t, start[i]!, spots[i] ?? null, { ms: 700, delay: i * 90, face: "m" })));
    this.hear("group");
    to.forEach((t) => ((t as HTMLElement).style.visibility = ""));
    this.at.fx.replaceChildren();
    await this.motion.wait(300);
    this.words = null;
    this.paintWords();
  }

  /** The tiles of somebody's group number `n` as they're drawn on their rack. */
  private groupOf(seat: M.Seat, n: number): Element[] {
    const all = [...this.at.seats.querySelectorAll(`[data-seat="${seat}"] .t:not(.back)`)];
    const groups = this.shown!.seats[seat]!.exposures;
    const skip = groups.slice(0, n).reduce((k, g) => k + g.tiles.length, 0);
    return all.slice(skip, skip + (groups[n]?.tiles.length ?? 0));
  }

  private groupOrMine(seat: M.Seat, n: number): Element[] {
    return seat === this.shown!.me ? [...(this.at.mine.querySelectorAll(".mine > *")[n]?.children ?? [])] : this.groupOf(seat, n);
  }

  private async takeBack(e: Extract<M.GameEvent, { type: "TOOK_BACK" }>): Promise<void> {
    const own = e.seat === this.shown!.me;
    if (own) this.tookBackIn = this.turnKey();
    // It may be among the used tiles already.
    const from = this.spot(this.at.live.querySelector(".t") ?? this.at.floor.querySelector(`[data-cell="${e.tile}"] .t`));
    this.words = null;
    this.advance(e);
    const place = own ? this.rackTile(this.placesOf([e.tile])[0]!) : null;
    if (place) this.hide(place);
    await this.motion.glide(e.tile, from, own ? this.spot(place) : this.seatSpot(e.seat), { ms: 560, stand: true });
    this.hear(own ? "rack" : "far");
    if (place) this.hide(place, false);
    this.at.fx.replaceChildren();
    if (!own) this.say(`${this.name(e.seat)} took that one back.`);
  }

  private async exchange(e: Extract<M.GameEvent, { type: "EXCHANGED" }>): Promise<void> {
    const me = this.shown!.me;
    const groupTile = (): Element | null => {
      const list = this.groupOrMine(e.owner, e.exposure);
      const real = this.shown!.seats[e.owner]!.exposures[e.exposure]!.tiles.filter((t) => t !== M.JOKER).length;
      return list[real] ?? null; // jokers stand last
    };
    const joker = this.spot(groupTile());
    const own = e.seat === me;
    const from = own ? this.spot(this.rackTile(this.placesOf([e.tile])[0]!)) : this.seatSpot(e.seat);
    this.speak(e.seat, "I'll swap for that joker");
    await this.motion.wait(500);
    this.picked = [];
    this.advance(e);
    const place = own ? this.rackTile(this.rack().indexOf(M.JOKER)) : null;
    if (place) this.hide(place);
    await Promise.all([this.motion.glide(e.tile, from, joker, { ms: 820, face: "m" }), this.motion.glide(M.JOKER, joker, own ? this.spot(place) : this.seatSpot(e.seat), { ms: 820, delay: 120 })]);
    this.hear("stack");
    if (place) this.hide(place, false);
    this.at.fx.replaceChildren();
    this.words = null;
    this.paintWords();
  }

  private async falseWin(e: Extract<M.GameEvent, { type: "FALSE_MAHJONGG" }>): Promise<void> {
    this.speak(e.seat, "Mah jongg!");
    const { P } = this;
    const w = Math.min(44, (P.W - 40) / 7.4);
    this.set("over", `<div class="laid" style="--w:${w}px;top:${P.floor[1]}px">${inOrder(e.tiles).map((t) => tileHtml(t, { face: "p", lie: true })).join("")}</div>`);
    await this.motion.wait(4200);
    this.set("over", "");
    this.words = null;
    this.paintWords();
  }

  private async handOver(e: Extract<M.GameEvent, { type: "HAND_OVER" }>): Promise<void> {
    const w = e.result.win;
    this.set("acts", "");
    this.set("note", "");
    if (w) {
      this.speak(w.seat, "Mah jongg!");
      this.hear("win");
      await this.motion.wait(1500);
    } else await this.motion.wait(600);
    this.words = null;
    this.shown = { ...this.target()!, live: null, phase: "HAND_OVER", result: e.result };
    this.overIsNew = true;
    this.motion.clear();
    this.paint();
    this.live.textContent = w ? `Mah jongg! ${w.seat === this.shown.me ? "You win" : `${this.name(w.seat)} wins`} with ${w.handName}, ${w.points} points.` : "The hand is over. Nobody won.";
    this.overIsNew = false; // drawn once with its entrance; `set` leaves it alone as long as nothing changes
  }

  // ---- drawing -------------------------------------------------------------------------------------

  private set(r: Region, html: string): void {
    if (this.html.get(r) === html) return;
    this.html.set(r, html);
    const box = this.at[r];
    const had = box.contains(document.activeElement) ? keyOf(document.activeElement as HTMLElement) : null;
    box.innerHTML = html;
    if (had) box.querySelector<HTMLElement>(had)?.focus({ preventScroll: true });
  }

  private walls() {
    const pic = this.shown!;
    return wallsHtml(this.P, stacks(pic.wall, pic.east, pic.dice), !!this.controls?.wall);
  }
  private isOver(): boolean {
    return this.shown!.phase === "HAND_OVER" || this.shown!.phase === "MATCH_OVER";
  }
  private loose(): boolean {
    if (!this.P.walls) return false;
    const { floor } = prefs();
    return floor === "loose" || (floor === "auto" && this.shown!.official);
  }
  private callKey(): string {
    return `${this.shown!.hand}.${this.shown!.discards.length}`;
  }
  private turnKey(): string {
    return `${this.shown!.hand}.${this.shown!.wall}`;
  }

  private paint(): void {
    const pic = this.shown;
    if (!pic || this.closed) return;
    const { P } = this;
    const view = this.playing ? null : this.view();
    const mine = this.mine();
    const over = this.isOver();
    // A goal belongs to the tiles you hold: it ends with the hand.
    if (over && pinsOn(this.state.config.cardId).length) setAim(this.state.config.cardId, null);
    if (over) {
      this.stayed.clear();
      this.warned.clear();
    }
    this.stage.classList.toggle("big", !!P.walls);
    this.stage.classList.toggle("tight", P.shape === "low" || (P.shape === "tall" && P.H < 720));
    this.stage.classList.toggle("flat", P.shape === "low");
    this.stage.classList.toggle("over", over);

    this.controls = view
      ? controlsFor(view, {
          picked: this.pickedTiles(), calls: mine?.calls ?? [], win: mine?.win ?? false, tookBack: this.tookBackIn === this.turnKey(), uncalled: this.uncalledIn === this.callKey(), paused: !!this.state.pausedBy,
          choosing: pic.seats.flatMap((s, i) => (s.choosing && !s.computer ? [i] : [])),
        })
      : null;
    const c = this.controls;
    if (c && c.question !== this.pickedFor.replace(/!$/, "")) {
      const came = this.pickedFor;
      this.pickedFor = c.question;
      this.newButtons = performance.now();
      this.picked = [];
      this.stageOfCoach = 0;
      this.advice = null;
      if (came && this.sheet && !["menu", "leave", "help", "card", "aim", "lookback"].includes(this.sheet)) this.closeSheet();
      if (c.hint) return this.paint(); // the picked tiles belonged to the last question
    }

    this.set("back", backdrop(P, over && pic.result?.win ? (this.overIsNew ? "coming" : "here") : ""));
    this.set("corners", corners(P));
    this.set("pins", over || this.rolling ? "" : this.state.secretCard ? this.leaguePins() : pinsHtml(this.state.config.cardId, this.view(), this.helped(), P.pins));
    this.set("walls", over || !this.wallsIn ? "" : this.walls().html);
    const counted = this.dealt < 0 ? pic : { ...pic, seats: pic.seats.map((s) => ({ ...s, count: Math.min(s.count, this.dealt) })) };
    this.set("seats", this.rolling || (over && P.shape === "low") ? "" : [2, 3, 1].map((k) => seatHtml(P, counted, (pic.me + k) % 4, over)).join(""));
    if (over) {
      for (const r of ["floor", "mine", "note", "acts", "rack", "live", "drawn"] as const) this.set(r, "");
      this.paintOver();
    } else {
      if (!this.playing) this.set("over", "");
      this.set("floor", this.dealt >= 0 ? "" : floorHtml(P, pic, this.loose(), !!c?.wall));
      this.set("mine", mineHtml(P, pic.seats[pic.me]!.exposures, !!c?.mine && pic.phase === "TURN" && this.state.turnVia === "CALL"));
      this.set("live", pic.live && !this.onItsWay ? `<div class="live" style="left:${P.live.x - P.live.w / 2}px;top:${P.live.y - P.live.w * 0.7}px;--w:${P.live.w}px">${tileHtml(pic.live.tile, { face: prefs().words ? "l" : "p", lie: true })}</div>` : "");
      const d = this.drawnSpot();
      this.set("drawn", pic.drawn === null ? "" : `<div class="drawn" style="left:${d.x}px;top:${d.y}px;--w:${d.w}px">${tileHtml(pic.drawn, { face: prefs().words ? "l" : "p", lie: true })}</div>`);
      this.set("rack", this.rolling ? "" : this.rackNow());
      this.paintActs();
      this.paintNote();
    }
    this.paintWords();
    this.paintPause();
    if (this.sheet) this.paintSheet();
  }

  private rackNow(): string {
    const all = this.rack();
    const tiles = this.dealt < 0 ? all : inOrder(this.shown!.rack.slice(0, this.dealt));
    const ribbons = new Map<number, string>();
    if (this.advice && this.stageOfCoach > 0) {
      const left = [...this.advice.spare];
      tiles.forEach((t, i) => {
        const k = left.indexOf(t);
        if (k >= 0) {
          left.splice(k, 1);
          ribbons.set(i, "spare");
        }
      });
    }
    for (const i of this.fresh) if (!ribbons.has(i)) ribbons.set(i, "new");
    return rackHtml(this.P, tiles, { picked: this.picked, can: !!this.controls?.pick, words: prefs().words, ribbons });
  }

  /** Is the last tile on the table mine, and can I still have it back? */
  private maySlip(): boolean {
    const pic = this.shown!;
    return this.playing && !pic.official && (pic.phase === "CALL" || pic.phase === "DRAW") && pic.discards.at(-1)?.seat === pic.me && pic.discards.at(-1)!.calledBy < 0 && this.tookBackIn !== this.turnKey();
  }

  private paintActs(): void {
    const c = this.controls;
    const { P } = this;
    // A slip can be taken back from the moment the tile leaves your hand, also while things still move.
    if (!c) return this.set("acts", this.maySlip() ? `<div class="acts" ${at(P.acts)}><span class="hint"></span>${btn("takeback", "Take it back")}</div>` : "");
    const pic = this.shown!;
    let hint = c.hint;
    if (pic.live) {
      const others = pic.live.waits.flatMap((w, i) => (w && i !== pic.me ? [this.name(i)] : []));
      if (pic.live.waits[pic.me]) hint = "The table waits for you";
      else if (others.length && !c.mine) hint = `${others[0]} asked for a moment`;
    }
    const sent = this.sentFor === c.question;
    const buttons = sent ? "" : c.buttons.map((b) => btn(b.go, b.label, b.look ?? "")).join("");
    const crowded = c.buttons.length > 3 || (c.buttons.length > 2 && P.shape !== "wide" && P.shape !== "ipad");
    if (c.buttons.length > 3 && P.shape === "tall") hint = ""; // the speech bubble and the coach say it too
    const { deadline } = this.state;
    const left = deadline ? deadline - (Date.now() + this.clockOffset) : 0;
    const clock = deadline && left > 0 && !this.state.pausedBy ? `<i class="clock" data-until="${deadline}"></i>` : "";
    const before = this.at.acts.querySelector(".clock")?.getAttribute("data-until");
    this.set("acts", `<div class="acts ${crowded ? "crowded" : ""}" ${at(P.acts)}><span class="hint">${esc(hint)}</span>${buttons}${clock}</div>`);
    const line = this.at.acts.querySelector<HTMLElement>(".clock");
    if (line && (before !== String(deadline) || !line.getAnimations().length)) {
      const whole = Math.max(left, this.clockSeconds() * 1000);
      line.animate([{ transform: `scaleX(${left / whole})` }, { transform: "scaleX(0)" }], { duration: left, fill: "forwards" });
    }
  }
  private clockSeconds(): number {
    return (this.state.deadline - this.state.now) / 1000;
  }

  private coach(): CoachLevel {
    return speaks(prefs().coach, !this.state.config.safetyNet) ? prefs().coach : "off";
  }

  private paintNote(): void {
    const { P } = this;
    const view = this.controls ? this.view() : null;
    let html = "";
    const [x, y, w, h] = P.note;
    // A long explanation makes the paper grow upwards.
    const box = (inner: string) => `<div class="note ${inner.replace(/<[^>]*>/g, "").length > 92 ? "long" : ""}" style="left:${x}px;bottom:${P.H - y - h}px;width:${w}px;min-height:${h}px">${inner}</div>`;
    const level = this.coach();
    const asks = view && level !== "off" && this.sentFor !== this.controls!.question ? question(view, this.mine()?.win ?? false, this.state.secretCard ? null : goalIn(view)) : "";
    const other = asks && level === "guide" && !this.stageOfCoach && !this.mine()?.win && !this.state.secretCard ? switchAsk(view!) : null;
    if (this.message) html = box(`<p>${esc(this.message)}</p>`);
    else if (other && !this.stayed.has(other.to)) html = box(`<p>${esc(other.ask)}</p><div class="ln"><button type="button" data-go="aim" data-v="${other.to}">Switch</button><button type="button" data-go="stay" data-v="${other.to}">Stay</button></div>`);
    else if (asks) {
      const s = this.stageOfCoach;
      const text = s === 0 || !this.advice ? (level === "guide" ? asks : "Your move. Help is here if you want it.") : s === 1 ? this.advice.show : view!.phase === "CALL" ? this.advice.why : `${this.advice.show} ${this.advice.why}`;
      const more = s === 0 ? '<button type="button" data-go="show">Show me</button>' : "";
      const why = s < 2 && !(s === 0 && level === "hints") ? '<button type="button" data-go="why">Why?</button>' : "";
      html = box(`<p>${esc(text)}</p><div class="ln">${more}${why}</div>`);
    }
    this.set("note", html);
  }

  private paintWords(): void {
    const w = this.words;
    if (!w || this.isOver()) return this.set("words", "");
    const seat = this.shown!.seats[w.seat]!;
    const portrait = !this.P.walls && seat.computer && w.seat !== this.shown!.me ? face(seat.name, moodOf(this.shown!, w.seat, false)) : "";
    const bell = w.text === WAIT ? `<img src="${ART}/bell.webp" alt="" width="34" height="35">` : "";
    const html = `<div class="words ${portrait ? "painted" : ""}">${portrait}${bell}${esc(w.text)}</div>`;
    const key = `${html}<!--${w.seat}.${this.P.W}x${this.P.H}-->`;
    if (this.html.get("words") === key) return;
    this.set("words", key);
    const e = this.at.words.firstElementChild as HTMLElement;
    const { P } = this;
    const rel = fromMe(this.shown!.me, w.seat);
    const r = this.spot(rel ? this.at.seats.querySelector(`[data-seat="${w.seat}"] .nm`) : null);
    const wide = e.offsetWidth;
    let [x, y] = [P.W / 2 - wide / 2, P.rack[1] - 100];
    if (r) [x, y] = P.shape === "low" ? [r.x + r.w + 16, r.y - 3] : [Math.max(10, Math.min(P.W - wide - 10, r.x + r.w / 2 - wide / 2)), r.y + 42];
    e.style.left = `${x}px`;
    e.style.top = `${y}px`;
  }

  private paintOver(): void {
    const pic = this.shown!;
    const view = this.view();
    const last = this.state.hand >= this.state.config.hands;
    const done = view && !view.asked;
    const waiting = pic.seats.filter((s, i) => s.choosing && !s.computer && i !== pic.me).map((s) => s.name);
    const button = done || this.playing ? "" : btn("ready", this.o.firsts ? "Go on" : last ? "The score card" : "Next hand", "main") + (this.state.secretCard ? "" : btn("lookback", "Look back"));
    const win = pic.result?.win;
    if (win?.seat === pic.me) {
      const { cardId } = this.state.config;
      const secret = this.state.secretCard;
      const once = JSON.stringify([this.state.roomCode, this.state.hand, win.handId, win.tile, win.from, pic.seats.map((x) => x.score)]);
      if (keepWin(win, { id: cardId, name: secret ? this.cardName() : (M.findCard(cardId)?.name ?? ""), secret }, once)) this.firstWith = once;
      this.firstWith = this.firstWith === once ? once : "";
    }
    const note = done ? (waiting.length ? `Waiting for ${esc(listed(waiting))}` : "One moment") : win?.seat === pic.me && this.firstWith ? "Your first win with this hand. It's in your album now." : "";
    this.set("over", overHtml(this.P, pic, this.overIsNew, button, note));
  }

  private paintPause(): void {
    const by = this.state.pausedBy;
    if (!by) return this.set("pause", "");
    const who = by === this.ctx.mySessionId ? "You paused the game" : `${esc((this.state.players.get(by) as MahjonggPlayer | undefined)?.nickname ?? "Somebody")} paused the game`;
    this.set("pause", `<div class="sheet"><div role="dialog" aria-label="Paused"><h2>A short break</h2><p>${who}. Nothing happens until somebody goes on. The table is kept for two hours.</p><div class="row">${btn("goon", "Go on", "main")}${btn("leave", "Leave the table")}</div></div></div>`);
  }

  // ---- papers on top -------------------------------------------------------------------------------

  private openSheet(kind: SheetKind, arg = ""): void {
    if (kind === "aim" || kind === "first") this.o.hold?.(true);
    this.returnTo = document.activeElement instanceof HTMLElement ? keyOf(document.activeElement) : null;
    this.sheet = kind;
    this.sheetArg = arg;
    this.paintSheet();
    this.at.sheet.querySelector<HTMLElement>(kind === "first" || kind === "aim" ? ".btn" : ".close")?.focus({ preventScroll: true });
  }
  private closeSheet(): void {
    if (this.sheet === "aim" || this.sheet === "first") {
      this.o.hold?.(false);
      queueMicrotask(() => this.closed || this.papers());
    }
    this.sheet = "";
    this.sheetArg = "";
    this.set("sheet", "");
    if (this.returnTo) this.stage.querySelector<HTMLElement>(this.returnTo)?.focus({ preventScroll: true });
  }
  private paintSheet(): void {
    const view = this.view();
    const pic = this.shown;
    if (!view || !pic) return;
    const inner = (): string => {
      switch (this.sheet) {
        case "menu":
          return menuSheet(this.state, this.me(), !!this.P.walls, this.state.secretCard ? this.cardName() : "");
        case "leave":
          return leaveSheet([...this.state.players.values()].filter((p) => !p.isBot).length < 2, !!this.me()?.isHost && this.state.canSave);
        case "card":
          return this.state.secretCard ? this.league.html() : this.card.html();
        case "help":
          return helpSheet(this.sheetArg);
        case "seat":
          return seatSheet(pic, view, Number(this.sheetArg));
        case "swaps":
          return swapsSheet(view);
        case "call":
          return groupsSheet("Which group?", `You take the ${M.tileName(view.window?.tile ?? 0)}. These tiles would go with it, on show for everyone.`, view.window?.tile ?? 0, this.goalFirst(view, this.callChoices(view)), "callwith", (o) => this.uses(view, o));
        case "change": {
          const last = view.seats[view.seat]!.exposures.at(-1);
          const options = changeOptions(view);
          return groupsSheet("Change this group", options.length ? "Until you put a tile down, you may still change the group you've just called." : "There's no other way to make this group with the tiles you hold.", last?.tile ?? 0, options, "changeto");
        }
        case "first": {
          const first = firstTime(view, this.mine()?.win ?? false, (id) => id !== this.sheetArg && prefs().told.includes(`first:${id}`));
          return first ? `<h2>${first.title}</h2><p>${first.text}</p><div class="row">${btn("close", "Good", "main")}</div>` : "";
        }
        case "lookback":
          return lookBackSheet(this.story?.hand === this.state.hand ? this.story.list : null, Number(this.sheetArg) || 0);
        case "aim":
          return aimSheet(view);
        case "sure":
          if (this.sheetArg === "blind") return blindSheet(this.picked.length);
          if (this.sheetArg === "joker") return sureSheet("Put down a joker?", "Nobody can call it, so it's a very safe tile. But it's also the most useful tile you have.", "jokeranyway", "Put it down");
          if (this.sheetArg.startsWith("goal ")) {
            const tile = Number(this.sheetArg.slice(5));
            return sureSheet("Let that one go?", setsBack(view, tile, true) ?? "", "goalanyway", `Put down the ${M.tileName(tile)}`, "").replace('data-go="goalanyway"', `data-go="goalanyway" data-v="${tile}"`);
          }
          return sureSheet("Say mah jongg?", "With official rules nobody checks first. If your 14 tiles don't match a hand on the card, your hand is dead.", "mahjonggsure", "Mah jongg", `<label class="tick"><input type="checkbox" data-jokerless ${this.jokerless ? "checked" : ""}> <span>Say “jokerless” too: there's no joker in it</span></label>`);
        default:
          return "";
      }
    };
    const scroll = this.at.sheet.querySelector(".paper")?.scrollTop ?? 0;
    const fold = this.at.sheet.querySelector(".folds")?.scrollLeft ?? 0;
    this.set("sheet", `<div class="sheet ${this.sheet === "card" ? "broad" : ""}"><div role="dialog" aria-modal="true" aria-label="Paper on the table"><div class="paper">${inner()}</div>${round("close", "back", "Back to the table").replace('class="round"', 'class="round close"')}</div></div>`);
    const paper = this.at.sheet.querySelector(".paper");
    if (paper) paper.scrollTop = scroll;
    const folds = paper?.querySelector(".folds");
    if (folds) folds.scrollLeft = fold;
    watchFolds(this.at.sheet);
  }

  /** Does this table count and suggest for me? Not with official rules, and not between hands. */
  private helped(): boolean {
    return this.state.config.safetyNet && !!this.shown && !this.isOver() && !this.shown.seats[this.shown.me]!.dead;
  }

  /** A line in the coach's place, for a moment. */
  private say(text: string, ms = 3600): void {
    this.message = text;
    this.live.textContent = text;
    clearTimeout(this.messageTimer);
    this.messageTimer = setTimeout(() => {
      this.message = "";
      if (!this.closed && this.shown && !this.isOver()) this.paintNote();
    }, ms);
    if (this.shown && !this.isOver()) this.paintNote();
  }

  private cardName(): string {
    const card = (JSON.parse(this.state.secretCards) as M.SecretCardInfo[]).find((c) => c.id === this.state.config.cardId);
    return card ? `${card.name}${card.year && !card.name.includes(String(card.year)) ? ` ${card.year}` : ""}` : "your own card";
  }
  /** Places on a League card: the last ones the server told, until its new answer is here. */
  private placesNow(view: M.SeatView): M.Help | null {
    return (this.places = this.helpNow(view) ?? this.places);
  }
  private leaguePins(): string {
    const { cardId } = this.state.config;
    const view = this.view();
    const help = view && this.helped() && pinsOn(cardId).length ? this.placesNow(view) : null;
    return leaguePins(cardId, help, this.helped(), this.P.pins);
  }

  // ---- help ---------------------------------------------------------------------------------------------

  private helpNow(view: M.SeatView): M.Help | null {
    const key = `${this.controls?.question}|${view.rack.join()}|${view.asked}|${view.seats[view.seat]!.exposures.length}`;
    if (this.state.secretCard) {
      if (key !== this.helpFor) {
        this.helpFor = key;
        this.help = null;
        this.room.send(MahjonggMsg.HELP);
      }
      return this.help;
    }
    if (key !== this.helpFor) {
      this.helpFor = key;
      this.help = M.help(view);
    }
    return this.help;
  }
  private think(): void {
    const view = this.view();
    if (!view || !this.stageOfCoach) return;
    this.advice = adviceFrom(view, this.helpNow(view), this.mine()?.win ?? false, this.callChoices(view), !this.state.secretCard);
    this.paint();
  }

  // ---- what I do -------------------------------------------------------------------------------------------

  private pickedTiles(): M.Tile[] {
    const rack = this.rack();
    return this.picked.flatMap((i) => (rack[i] === undefined ? [] : [rack[i]!]));
  }
  private callChoices(view: M.SeatView): M.Tile[][] {
    return view.options.safetyNet ? (this.mine()?.calls ?? []) : M.callOptions(view);
  }

  /** The group your own hand wants comes first. */
  private goalFirst(view: M.SeatView, options: M.Tile[][]): M.Tile[][] {
    if (this.state.secretCard || !this.helped()) return options;
    const mine = goalOf(view)?.name ?? "";
    const wanted = new Set(options.filter((o) => handsFor(view, o).includes(mine)));
    return [...options.filter((o) => wanted.has(o)), ...options.filter((o) => !wanted.has(o))];
  }

  /** What this group would be for, among your better hands. */
  private uses(view: M.SeatView, tiles: readonly M.Tile[]): string {
    if (this.state.secretCard || !this.helped()) return "";
    const names = handsFor(view, tiles);
    return names.length ? `For ${names.join(" or ")}` : "Not for your best hands";
  }

  private act(action: M.Action): void {
    const view = this.view();
    if (!view || !this.controls) return;
    const no = M.whyNot(view, action);
    // The browser knows the rules too, so a slip is explained at once. The server still decides.
    if (no && no.code !== "NOT_ASKED") return this.say(no.text, 6000);
    this.sentFor = this.controls.question;
    clearTimeout(this.sentTimer);
    this.sentTimer = setTimeout(() => {
      this.sentFor = "";
      if (!this.playing) this.paint();
    }, 2500);
    this.message = "";
    this.room.send(MahjonggMsg.ACT, action);
    this.paint();
  }

  private onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement;
    const box = target.closest<HTMLInputElement>("[data-jokerless]");
    if (box) {
      this.jokerless = box.checked;
      return;
    }
    const b = target.closest<HTMLElement>("[data-go],[data-i],[data-seat]");
    if (this.sheet && !target.closest(".sheet > div")) return this.closeSheet();
    const always = b?.dataset.go && ["menu", "help", "card", "pinned", "cardpage", "line", "filter", "filters", "layers", "layer", "pin", "fold", "used", "idea", "further", "fewer", "keepit", "checkit", "pinplace", "helppage", "close", "pause", "goon", "leave", "leavenow", "keepandleave", "save", "words", "coach", "ask", "floor", "sound", "calm"].includes(b.dataset.go);
    if (this.playing && b?.dataset.go === "takeback") return this.room.send(MahjonggMsg.ACT, { type: "TAKE_BACK" });
    if (this.playing && !always) {
      this.motion.rush = true;
      this.motion.finish();
      return;
    }
    if (b?.closest(".acts") && b.dataset.go !== "takeback" && performance.now() - this.newButtons < 500) return;
    if (b) this.press(b.dataset);
  };

  private press(d: DOMStringMap): void {
    if (d.i !== undefined) return this.pick(Number(d.i));
    if (d.seat !== undefined) return this.openSheet("seat", d.seat);
    const view = this.view();
    const { go, v = "" } = d;
    const tiles = this.pickedTiles();
    const official = !this.state.config.safetyNet;
    const again = () => {
      this.paint();
      if (this.sheet) this.paintSheet();
    };
    if (go && (this.state.secretCard ? this.league : this.card).press(go, v)) return again();
    switch (go) {
      // The table
      case "needthree":
        return this.say("Choose three tiles first.");
      case "askblind":
        return this.openSheet("sure", "blind");
      case "aim": {
        const cardId = this.state.config.cardId;
        setAim(cardId, v);
        this.closeSheet();
        this.say(`${M.getHand(cardId, v)?.name ?? "It"} is pinned at the top now. The number there says how many tiles it still needs.`, 5200);
        return this.paint();
      }
      case "stay":
        this.stayed.add(v);
        return this.paint();
      case "blindsure":
        this.closeSheet();
        return this.act({ type: "PASS", tiles });
      case "pass":
        return this.act({ type: "PASS", tiles });
      case "uncall":
        return this.act({ type: "UNCALL" });
      case "courtesy":
        this.offered = tiles.length;
        return this.act({ type: "COURTESY", tiles });
      case "again":
      case "stop":
        return this.act({ type: "VOTE", again: go === "again" });
      case "draw":
        return this.act({ type: "DRAW" });
      case "discard":
        if (!tiles.length) return this.say("Tap one of your tiles first.");
        if (tiles[0] === M.JOKER) return this.openSheet("sure", "joker");
        // One friendly question before the hand you're going for loses a tile it needs.
        if (view && this.helped() && this.coach() !== "off" && !this.state.secretCard && !this.warned.has(tiles[0]!) && setsBack(view, tiles[0]!, !!this.o.firsts)) {
          this.warned.add(tiles[0]!);
          return this.openSheet("sure", `goal ${tiles[0]}`);
        }
        return this.act({ type: "DISCARD", tile: tiles[0]! });
      case "goalanyway":
        this.closeSheet();
        return this.act({ type: "DISCARD", tile: Number(v) });
      case "jokeranyway":
        this.closeSheet();
        return this.act({ type: "DISCARD", tile: M.JOKER });
      case "skip":
        return this.act({ type: "SKIP" });
      case "wait":
        return this.act({ type: "WAIT" });
      case "takeback":
        return this.act({ type: "TAKE_BACK" });
      case "call": {
        if (!view) return;
        if (tiles.length) return this.act({ type: "CALL", tiles });
        const options = this.callChoices(view);
        if (!options.length) return this.say("Tap the tiles in your rack that go with it, then call it.");
        if (options.length === 1) return this.act({ type: "CALL", tiles: options[0]! });
        return this.openSheet("call");
      }
      case "callwith":
        this.closeSheet();
        return this.act({ type: "CALL", tiles: v.split(",").map(Number) });
      case "change":
        return this.openSheet("change");
      case "changeto":
        this.closeSheet();
        return this.act({ type: "CHANGE", tiles: v.split(",").map(Number) });
      case "swaps":
        return this.openSheet("swaps");
      case "swap":
        this.closeSheet();
        return this.act(JSON.parse(v) as M.Action);
      case "challenge":
        this.closeSheet();
        return this.act({ type: "CHALLENGE", seat: Number(v) });
      case "mahjongg":
        if (official) {
          this.jokerless = false;
          return this.openSheet("sure", "mahjongg");
        }
        return this.act({ type: "MAHJONGG" });
      case "mahjonggsure": {
        const { jokerless } = this;
        this.closeSheet();
        return this.act({ type: "MAHJONGG", ...(jokerless ? { jokerless } : {}) });
      }
      case "lookback":
        if (this.story?.hand !== this.state.hand) this.room.send(MahjonggMsg.LOOK_BACK);
        return this.openSheet("lookback", "0");
      case "moment":
        this.sheetArg = v;
        this.paintSheet();
        this.at.sheet.querySelector(".paper")?.scrollTo(0, 0);
        return;
      case "ready":
        if (this.sheet) this.closeSheet();
        return this.act({ type: "READY" });
      // The coach
      case "show":
      case "why":
        this.message = "";
        this.stageOfCoach = go === "show" ? 1 : 2;
        return this.think();
      // Papers
      case "menu":
      case "card":
        return this.openSheet(go);
      case "fold":
        return turnTo(this.at.sheet, v);
      case "pinned":
        this.card.show(v);
        return this.openSheet("card");
      case "help":
        return this.openSheet("help", helpPage(view));
      case "used":
        return this.openSheet("help", "used");
      case "helppage":
        this.sheetArg = v;
        return this.paintSheet();
      case "close":
        return this.closeSheet();
      case "pause":
      case "goon":
        this.closeSheet();
        this.room.send(MahjonggMsg.PAUSE, { on: go === "pause" });
        // The server forgets a table nobody has been at for a long while: keep a copy here.
        if (go === "pause" && this.me()?.isHost && this.state.canSave) this.room.send(LobbyMsg.SAVE, {});
        return;
      case "save":
        this.closeSheet();
        return this.room.send(LobbyMsg.SAVE, {});
      case "leave":
        return this.openSheet("leave");
      case "keepandleave":
        this.leaving = true;
        return this.room.send(LobbyMsg.SAVE, {});
      case "leavenow":
        return this.ctx.leave();
      // Settings
      case "words":
      case "calm":
        setPrefs({ [go]: v === "1" });
        return again();
      case "coach":
        setPrefs({ coach: v as CoachLevel });
        return again();
      case "floor":
        setPrefs({ floor: v as "auto" });
        return again();
      case "sound":
        setMuted(v !== "1");
        return again();
      case "ask":
        this.room.send(MahjonggMsg.ASK, { ask: v });
        return;
    }
  }

  private pick(i: number): void {
    const c = this.controls;
    const tile = this.rack()[i];
    if (!c?.pick || tile === undefined || this.sentFor === c.question) return;
    const passing = this.shown!.phase === "CHARLESTON" || this.shown!.phase === "COURTESY";
    if (passing && tile === M.JOKER) return this.say(M.whyNot(this.view()!, { type: "PASS", tiles: [M.JOKER] })?.code === "JOKER_PASS" ? M.whyNot(this.view()!, { type: "PASS", tiles: [M.JOKER] })!.text : "Jokers can never be passed.", 5000);
    this.fresh.clear();
    this.picked = this.picked.includes(i) ? this.picked.filter((x) => x !== i) : c.pick === 1 ? [i] : [...this.picked, i].slice(-c.pick);
    this.lift();
  }

  /** Raise and lower tiles without drawing the rack again, so they glide. */
  private lift(): void {
    for (const b of this.at.rack.querySelectorAll<HTMLElement>("[data-i]")) {
      const up = this.picked.includes(Number(b.dataset.i));
      b.classList.toggle("up", up);
      b.setAttribute("aria-pressed", String(up));
      const rib = b.querySelector(".rib");
      if (rib && (up || rib.textContent === "new")) rib.remove();
    }
    this.html.set("rack", this.rackNow()); // what's there already looks like this
    this.paint();
  }
}

/** How to find this button again after its part of the table was drawn anew. */
function keyOf(el: HTMLElement): string | null {
  const { i, go, v, seat } = el.dataset;
  if (i !== undefined) return `[data-i="${i}"]`;
  if (seat !== undefined) return `[data-seat="${seat}"]`;
  return go ? `[data-go="${go}"]${v === undefined || v.includes('"') ? "" : `[data-v="${v}"]`}` : null;
}
