/**
 * The fight itself. The arena plays what happened (director.ts); this draws the names, hearts,
 * hand and choices over it, one choice at a time.
 *
 * Every change in the game becomes a batch: its beats play in order, and only then do the
 * hearts, hands and buttons catch up. A screen that falls behind speeds up, or skips ahead.
 */
import type { Room } from "@colyseus/sdk";
import { type BaseState, LobbyMsg, Phase, WaterFightMsg, type WaterFightState } from "@backbone/shared";
import { type Beat, beatsOf, pagedAfter, showMs } from "@backbone/shared/games/waterfight/show";
import type { GameView, GameViewContext } from "../../framework/GameView.js";
import { hookSaveData } from "../../framework/saveSlots.js";
import { clockChime, turnChime } from "../../framework/turnAlert.js";
import { eventPainting } from "./art.js";
import { cardBackFace, cardFace, icon, paintingName } from "./cardArt.js";
import { actorId, type Captions, Director } from "./director.js";
import { loadFront } from "./front.js";
import { SAVES_KEY } from "./lobbyScreen.js";
import { Prompt } from "./prompt.js";
import { installAudio, play, wantMusic } from "./sfx.js";
import { closeSheets, openPause, plain, sheetOpen } from "./sheets.js";
import { stage, type Stage } from "./stage.js";
import { ending as howItEnded, myMoment, seatOf, type Seat, type Table, tableOf } from "./table.js";
import { loadingHtml } from "./titleScreen.js";
import { btn, escapeHtml, hearts, iconBtn, paint, tapped } from "./ui.js";
import { TurnCall } from "./turnCall.js";
import { cardName, explain, short } from "./words.js";

interface Peek {
  kind: string;
  ofSeat: number;
  cards: { id: number; kind: string }[];
}
interface Batch {
  beats: Beat[];
  table: Table;
  /** What was bought: the shop beat only counts the cards. */
  bought: string;
}
const SEEN_KEY = "wf-peek-seen";

export class FightView implements GameView, Captions {
  private room!: Room<any, BaseState>;
  private ctx!: GameViewContext;
  private el!: HTMLElement;
  private tags!: HTMLElement;
  private dock!: HTMLElement;
  private over!: HTMLElement;
  private s: Stage = stage();
  private director = new Director(this.s, this);
  private prompt!: Prompt;
  private ready = false;
  private queue: Batch[] = [];
  private running = 0;
  private runs = 0;
  /** What the screen shows, and the newest there is. */
  private shown!: Table;
  private latest!: Table;
  private lastSeq = 0;
  /** The attack or event being played out has had its one comic page. */
  private paged = false;
  private dice = new Map<number, number>();
  private changed = new Map<number, number>();
  private call = new TurnCall(turnChime, document);
  private hurried = 0;
  private timer?: ReturnType<typeof setInterval>;
  private offReveal?: () => void;
  private mountedAt = Date.now();
  /** Somebody has had a turn: before that, nobody's name lights up. */
  private begun = false;
  private endShown = false;
  private endEl?: HTMLElement;

  private get state(): WaterFightState {
    return this.room.state as unknown as WaterFightState;
  }

  mount(root: HTMLElement, room: Room<any, BaseState>, ctx: GameViewContext): void {
    this.room = room;
    this.ctx = ctx;
    this.el = document.createElement("div");
    this.el.className = "wf wf-fight";
    this.el.innerHTML = `<h1 class="wf-sr">Water Fight</h1><div class="wf-ui wf-tags"></div><div class="wf-ui wf-dock"></div><div class="wf-ui wf-over" aria-live="polite"></div>
      <div class="wf-corner r">${iconBtn("pause", "pause", "Game menu")}</div><div class="wf-ui wf-loading">${loadingHtml("Into the arena")}</div>`;
    root.appendChild(this.el);
    this.tags = this.el.querySelector<HTMLElement>(".wf-tags")!;
    this.dock = this.el.querySelector<HTMLElement>(".wf-dock")!;
    this.over = this.el.querySelector<HTMLElement>(".wf-over")!;
    this.prompt = new Prompt(this.dock, (msg, payload) => this.send(msg, payload), () => this.draw());
    // Start from now: joining or refreshing never replays what already happened.
    this.latest = this.shown = tableOf(this.state, ctx.mySessionId);
    this.lastSeq = Math.max(0, ...[...this.state.events].map((e) => e.seq));
    this.s.attach(this.el);
    this.s.onResize = () => {
      this.director.cast(this.shown);
      this.draw();
    };
    this.s.onDraw = () => this.follow();
    this.el.addEventListener("click", this.onClick);
    document.addEventListener("keydown", this.onKey);
    document.addEventListener("visibilitychange", this.onVisible);
    room.onStateChange(this.onState);
    this.offReveal = room.onMessage(WaterFightMsg.REVEAL, (p: Peek) => this.onPeek(p)) as unknown as () => void;
    hookSaveData(room, SAVES_KEY, (blob) => (blob?.engine?.turnCount ?? 0) + 1, () => undefined);
    this.timer = setInterval(() => this.tick(), 250);
    installAudio();
    wantMusic(true);
    void loadFront((u) => this.el.querySelector<HTMLElement>(".wf-load i")?.style.setProperty("--p", String(u))).then(() => {
      if (!this.el.isConnected) return;
      this.el.querySelector(".wf-loading")?.remove();
      this.ready = true;
      this.s.clear();
      this.director.reset();
      this.latest = tableOf(this.state, ctx.mySessionId);
      // The opening rolls are part of the show even if they landed while loading.
      if (this.latest.turnCount > 0 || this.latest.waiting !== "ROLL") this.catchUp();
      else {
        this.shown = this.latest;
        this.lastSeq = Math.max(this.lastSeq, ...[...this.state.events].map((e) => e.seq));
        for (const s of this.shown.seats) if (s.roll) this.dice.set(s.seat, s.roll);
      }
      this.director.cast(this.shown);
      this.settle(this.latest);
    });
  }

  unmount(): void {
    this.running = 0;
    this.runs++;
    if (this.timer) clearInterval(this.timer);
    this.room.onStateChange.remove(this.onState);
    this.offReveal?.();
    document.removeEventListener("keydown", this.onKey);
    document.removeEventListener("visibilitychange", this.onVisible);
    closeSheets();
    this.call.stop();
    wantMusic(false);
    this.s.speed(1);
    this.s.detach(this.el);
    this.el.remove();
  }

  // ---- keeping up with the game -----------------------------------------------------------

  private onState = (): void => {
    if (!this.ready || this.state.phase !== Phase.PLAYING) return;
    const before = this.latest;
    const table = tableOf(this.state, this.ctx.mySessionId);
    this.latest = table;
    const fresh = [...this.state.events].filter((e) => e.seq > this.lastSeq);
    if (fresh.length) this.lastSeq = Math.max(...fresh.map((e) => e.seq));
    const beats = beatsOf(fresh.map((e) => ({ kind: e.kind, seat: e.seat, target: e.target, amount: e.amount, text: e.text, detailKind: e.detailKind })) as Parameters<typeof beatsOf>[0], {
      flip: table.flipSeq !== before.flipSeq ? (table.flip as "hit" | "miss" | "") : "",
      saving: table.waiting === "POWER_SAVE",
      wasSaving: before.waiting === "POWER_SAVE" && table.waiting !== "POWER_SAVE",
      attack: before.attack.kind || before.pendingCard,
      paged: this.paged,
    });
    this.paged = pagedAfter(beats, this.paged);
    this.prompt.answered();
    const left = table.seats.filter((s) => s.gone && before.seats.some((x) => x.seat === s.seat && !x.gone));
    if (left.length && !document.hidden) this.note(`${left.map((s) => s.name).join(" and ")} left. A computer player takes over.`, 2.8, "bot", "left");
    if (before.seats.length !== table.seats.length) this.director.cast(table);
    const tail = this.queue[this.queue.length - 1];
    if (!beats.length && tail) tail.table = table;
    else this.queue.push({ beats, table, bought: fresh.filter((e) => e.kind === "shop").map((e) => plain(e.text)).join(" ") });
    if (document.hidden) {
      // Nothing plays while nobody is looking, but this is exactly when they need the chime.
      this.call.see(this.question(table));
      return;
    }
    const behind = this.queue.reduce((n, b) => n + showMs(b.beats), 0);
    if (behind > 14000) this.catchUp();
    else {
      this.s.speed(behind > 4500 ? 1.25 : 1); // never faster: quick cuts turn into flashing
      void this.run();
    }
  };

  /** Skip straight to now. */
  private catchUp(): void {
    this.runs++;
    this.running = 0;
    this.queue = [];
    this.s.clear();
    this.s.speed(1);
    this.director.reset();
    this.dice.clear();
    this.changed.clear();
    this.over.replaceChildren();
    this.cinema(0);
    this.lastSeq = Math.max(this.lastSeq, ...[...this.state.events].map((e) => e.seq));
    this.latest = tableOf(this.state, this.ctx.mySessionId);
    this.settle(this.latest);
  }

  private onVisible = (): void => {
    if (!document.hidden && this.ready && this.queue.length) this.catchUp();
  };

  private async run(): Promise<void> {
    if (this.running) return;
    const me = (this.running = ++this.runs);
    while (this.queue.length) {
      const b = this.queue.shift()!;
      if (b.beats.length) {
        // Cards that left my hand are gone at once; new ones wait until they've been dealt.
        const now = new Set(b.table.hand.map((c) => c.id));
        this.shown = { ...this.shown, hand: this.shown.hand.filter((c) => now.has(c.id)), waiting: "", waitingOn: [], deadline: 0 };
        this.director.startBatch(b.beats);
        const names = (seat: number): string => this.nameOf(seat, b.table);
        for (const beat of b.beats) {
          if (beat.kind !== "roll" && beat.kind !== "turn") this.dice.clear();
          if (beat.kind === "turn") this.begun = true;
          if (beat.kind === "turn") this.shown = { ...this.shown, turnSeat: beat.seat, turnCount: b.table.turnCount };
          if (beat.kind === "shop" && b.bought) this.note(b.bought, beat.ms / 1000);
          this.draw();
          await this.director.beat(beat, b.table, names);
          if (me !== this.running) return;
        }
      }
      if (b.table.result && !this.endShown) {
        this.shown = { ...b.table, waiting: "" };
        this.draw();
        this.endShown = true;
        await this.director.win(b.table);
        if (me !== this.running) return;
      }
      this.settle(b.table);
    }
    this.s.speed(1);
    this.running = 0;
    // Only now is it anybody's move.
    this.draw();
  }

  private question(t: Table): string {
    return myMoment(t) ? `${t.turnCount}:${t.waiting}:${t.discard}` : "";
  }

  private settle(t: Table): void {
    this.shown = t;
    this.changed.clear();
    if (t.waiting !== "ROLL") {
      this.begun = true;
      this.dice.clear();
    }
    if (t.result && !this.endShown) {
      this.endShown = true;
      void this.director.win(t);
    }
    this.director.settle(t);
    if (this.call.see(this.question(t))) {
      this.hurried = 0;
      if (t.waiting === "DEFEND" || t.waiting === "REACT") play("bad");
    }
    this.draw();
  }

  // ---- talking to the room ------------------------------------------------------------------

  private send(kind: "move" | "resolve", payload: object): void {
    this.room.send(kind === "move" ? WaterFightMsg.MOVE : WaterFightMsg.RESOLVE, payload);
  }

  /** Clears "You got" and "You lost" out of the way of an event. */
  private putAway: () => void = () => undefined;
  /** Cards only I can see: a peek, or what I just lost or got. */
  private onPeek(p: Peek): void {
    const key = `${p.kind}:${p.ofSeat}:${p.cards.map((c) => c.id).join()}`;
    let seen = "";
    try {
      seen = sessionStorage.getItem(SEEN_KEY) ?? "";
      sessionStorage.setItem(SEEN_KEY, key);
    } catch {
      /* private mode: it may show once more after a refresh */
    }
    // The room sends the last one again after a refresh.
    if (!p.cards.length || (seen === key && Date.now() - this.mountedAt < 5000)) return;
    const faces = p.cards.map((c) => cardFace(c.kind, this.fighterOf(p.kind === "hand" ? p.ofSeat : this.shown.me))).join("");
    const peek = p.kind === "deck-top" || p.kind === "hand";
    const title = p.kind === "deck-top" ? "Next in the draw pile" : p.kind === "hand" ? `${escapeHtml(this.nameOf(p.ofSeat))}'s hand` : p.kind === "lost" ? "You lost" : "You got";
    const el = document.createElement("div");
    el.className = `wf-peek ${peek ? "hold hit" : ""} ${p.kind}`;
    el.innerHTML = `<h2 class="wf-ink">${title}</h2><div class="faces">${faces}</div>${peek ? `<p class="wf-strip">Only you can see this.</p>${btn("Got it", "unpeek", { cls: "big" })}` : ""}`;
    if (peek) this.el.querySelector(".wf-peek")?.remove();
    // Once whatever caused it has been seen.
    const show = (): void => {
      if (!this.el.isConnected) return;
      // An event that costs or brings a card has the middle of the screen first.
      if (this.over.querySelector(".wf-banner.event") || (!peek && this.el.querySelector(".wf-peek"))) return void setTimeout(show, 100);
      this.el.appendChild(el);
      if (peek) return;
      const since = Date.now();
      const over = setTimeout(() => el.remove(), 2600);
      this.putAway = () => {
        if (!el.isConnected) return;
        clearTimeout(over);
        el.remove();
        // Hardly seen yet: again, once the event is over.
        if (Date.now() - since < 1500) setTimeout(show, 100);
      };
    };
    setTimeout(show, peek ? 1500 : 700);
  }

  // ---- captions over the pictures (called by the director) -------------------------------------

  private nameOf(seat: number, t: Table = this.shown): string {
    return seat === t.me ? "You" : (seatOf(t, seat)?.name ?? "Someone");
  }

  private overlay(cls: string, html: string, seconds: number): void {
    const el = document.createElement("div");
    el.className = cls;
    el.innerHTML = html;
    this.over.querySelectorAll(`.${cls.split(" ")[0]}`).forEach((x) => x.remove());
    this.over.appendChild(el);
    void this.s.wait(seconds).then(() => el.remove());
  }
  private fighterOf(seat: number): string {
    return seatOf(this.shown, seat)?.fighter ?? "";
  }
  banner(kind: string, who: string, seconds: number, tone: "event" | "played" | "move" = "played", fighter = "", more = ""): void {
    const x = explain(kind);
    if (!x) return;
    // "Chip attacks You" reads wrong.
    const line = who.replace(/^You (\w+)s\b/, "You $1").replace(/ on You$/, " on you").replace(/attacks You$/, "attacks you").replace(/^You play/, "You play");
    if (tone === "event") {
      this.putAway();
      return this.overlay("wf-banner event", `<div class="panel"><img src="${eventPainting(paintingName(kind))}" alt="" draggable="false"></div><div class="wf-strip"><small>${escapeHtml(line)} ${who === "You" ? "draw" : "draws"} an event</small><b>${escapeHtml(x.name)}</b><span>${escapeHtml(x.desc)}</span></div>`, Math.max(seconds, 1.4));
    }
    const pic = tone === "played" ? cardFace(kind, fighter) : "";
    this.overlay(`wf-banner ${tone}`, `${pic}<div class="wf-strip"><small>${escapeHtml(line)}</small>${tone === "move" ? "" : `<b>${escapeHtml(x.name)}</b>`}<span>${escapeHtml(x.desc)}</span>${more ? `<em>${escapeHtml(more)}</em>` : ""}</div>`, Math.max(seconds, 1.4));
  }
  private note(text: string, seconds: number, pic = "shop", cls = ""): void {
    this.overlay(`wf-banner note ${cls}`, `<span class="big-ico">${icon(pic)}</span><div class="wf-strip"><b>${escapeHtml(text)}</b></div>`, seconds);
  }
  flip(verdict: string): void {
    const yes = verdict === "hit";
    this.over.querySelector(".wf-flip")?.remove();
    this.overlay("wf-flip", `<div class="turner"><div class="side a">${cardBackFace()}</div><div class="side b ${verdict}"><span class="wf-face ${yes ? "attack" : "defense"}"><span class="wf-face-in">${icon(yes ? "splashhit" : "splashmiss")}<b>${yes ? "Hit!" : "Miss!"}</b></span></span></div></div>`, 1.3);
    setTimeout(() => play(yes ? "go" : "bad"), 420);
  }
  cinema(level: 0 | 1 | 2): void {
    this.el.dataset.cinema = String(level);
  }
  rolled(seat: number, total: number): void {
    this.dice.set(seat, total);
    this.draw();
  }
  hearts(seat: number, change: number): void {
    const s = seatOf(this.shown, seat);
    if (!s) return;
    const lives = change === -9 ? 0 : Math.max(0, Math.min(Math.max(s.lives, this.shown.maxLives), s.lives + change));
    this.shown = { ...this.shown, seats: this.shown.seats.map((x) => (x.seat === seat ? { ...x, lives } : x)) };
    this.changed.set(seat, change);
    this.draw();
  }

  // ---- drawing -----------------------------------------------------------------------------

  private draw(): void {
    if (!this.ready) return;
    const t = this.shown;
    this.el.classList.toggle("sudden", t.sudden);
    const aim = this.prompt.draw(t, !!this.running);
    const skip = this.prompt.skipped();
    for (const s of t.seats) {
      const a = this.s.actor(actorId(s.seat));
      if (!a) continue;
      const glow = aim.has(s.seat) && s.seat !== skip ? "#ffe14a" : "";
      if (a.glow !== glow) a.glow = glow;
    }
    // One tag each, kept in place so nothing blinks while the rest changes.
    const have = new Map([...this.tags.children].map((x) => [(x as HTMLElement).dataset.seat, x as HTMLElement]));
    for (const s of t.seats) {
      let tag = have.get(String(s.seat));
      if (!tag) {
        tag = document.createElement("div");
        tag.dataset.seat = String(s.seat);
        this.tags.appendChild(tag);
      }
      have.delete(String(s.seat));
      const mine = s.seat === t.me;
      const turn = s.seat === t.turnSeat && this.begun && !t.result;
      tag.className = `wf-tag ${mine ? "me" : ""} ${turn ? "turn" : ""} ${aim.has(s.seat) ? "aim" : ""} ${s.seat === skip ? "skip" : ""} ${s.out && !s.cloud ? "gone" : ""} ${this.changed.has(s.seat) ? (this.changed.get(s.seat)! < 0 ? "ouch" : "yay") : ""}`;
      paint(tag, this.tagHtml(s, t, mine, s.seat === skip));
    }
    for (const gone of have.values()) gone.remove();
    this.el.classList.toggle("many", t.seats.length > 3 || this.slim);
    paint(this.ending(), t.result && !this.running ? this.endHtml(t) : "");
    this.follow();
  }
  private ending(): HTMLElement {
    if (!this.endEl) {
      this.endEl = document.createElement("div");
      this.endEl.className = "wf-ui";
      this.el.appendChild(this.endEl);
    }
    return this.endEl;
  }

  private tagHtml(s: Seat, t: Table, mine: boolean, skip = false): string {
    const life = s.out
      ? s.cloud ? `<span class="storm">${icon("skull")}${s.comebackUsed ? "Storm Cloud" : `${s.stormHits}/2 hits`}</span>` : `<span class="storm">Soaked</span>`
      : `${hearts(s.lives, Math.max(t.maxLives, s.lives))}<span class="few">${icon("heart")}${s.lives}</span>`;
    const marks = [
      s.freeze ? "freezeout" : "", s.noShop ? "lemonadespill" : "", s.cannonball ? "striker" : s.sure ? "gentlebreeze" : "", s.quick ? "speedster" : "",
    ].filter(Boolean).map((k) => icon(k)).join("");
    const roll = this.dice.get(s.seat);
    const dice = roll ? `<span class="wf-dice" aria-label="Rolled ${roll}">${pair(roll).map(die).join("")}<b class="wf-ink">${roll}</b></span>` : "";
    const wait = t.waiting === "ROLL" && t.waitingOn.includes(s.seat) && !roll ? `<span class="wf-dice wait">${die(1)}${die(6)}</span>` : "";
    const body = `<span class="nm">${s.bot && !mine ? icon("bot") : ""}${escapeHtml(mine ? "You" : short(s.name, 11))}</span>${life}${mine ? "" : s.away ? `<em class="away">away</em>` : `<span class="count" aria-label="${s.cards} cards">${icon("cards")}${s.cards}</span>`}${marks ? `<span class="marks">${marks}</span>` : ""}`;
    return `${dice || wait}<button type="button" class="tagbtn wf-strip" data-go="seat" data-v="${s.seat}" aria-label="${escapeHtml(mine ? "You" : s.name)}, ${s.lives} hearts, ${s.cards} cards">${body}</button>${mine ? "" : `<button type="button" class="bodybtn" tabindex="-1" aria-hidden="true" data-go="seat" data-v="${s.seat}"></button>`}<i class="aimer" aria-hidden="true">${icon(skip ? "cross" : "target")}</i>`;
  }

  private endHtml(t: Table): string {
    const e = howItEnded(t.result!, (seat) => (seat === t.me ? "You" : (seatOf(t, seat)?.name ?? "Someone")), (k) => explain(k)?.name ?? (k === "basic" ? "a balloon" : cardName(k)));
    const title = e.title.replace(/^You wins/, "You win");
    const blow = e.blow.replace(/^You was/, "You were").replace(/^You's/, "Your").replace(/ soaked You /, " soaked you ");
    return `<div class="wf-end"><h2 class="wf-ink">${escapeHtml(title)}</h2><p class="wf-strip">${escapeHtml(e.why)}${blow ? `<br>${escapeHtml(blow)}` : ""}</p>${btn("Continue", "continue", { cls: "big" })}</div>`;
  }

  /** A phone held upright: whatever the number of players, the question goes to the top. */
  private get slim(): boolean {
    return this.el.clientWidth <= 500 && this.el.clientHeight >= 500;
  }
  /** Names stay over heads while everything moves. */
  private steps = new WeakMap<HTMLElement, number>();
  private follow(): void {
    const { s } = this;
    // On a phone held sideways the pause button is level with the names.
    const flat = this.el.clientHeight < 500;
    const wide = this.el.clientWidth;
    const crowd = this.slim;
    // While a played card is on show, the names under it step down. (Under an event they are hidden.)
    const card = this.over.querySelector<HTMLElement>(".wf-banner:not(.move, .left, .event)");
    const mid = card && getComputedStyle(card).translate.startsWith("-50%");
    const from = card ? card.offsetLeft - (mid ? card.offsetWidth / 2 : 0) : 0;
    // Names also stay out from under a question at the top, and "let them in?".
    const above = [this.dock.querySelector(".wf-say .wf-strip"), document.querySelector(".wf-seatask:not([hidden])")]
      .flatMap((e) => (e ? [e.getBoundingClientRect()] : [])).filter((r) => r.width > 0 && r.top < this.el.clientHeight * 0.2);
    if (card) above.push({ left: from, right: from + card.offsetWidth, bottom: card.offsetTop + card.offsetHeight } as DOMRect);
    const put: { tag: HTMLElement; hx: number; x: number; y: number; half: number; tall: number; fy: number }[] = [];
    for (const tag of this.tags.children as unknown as Iterable<HTMLElement>) {
      const a = s.actor(actorId(Number(tag.dataset.seat)));
      if (!a || tag.classList.contains("me")) continue;
      const [hx, hy] = s.toScreen(s.head(a)[0], s.head(a)[1]);
      const [, fy] = s.toScreen(a.x, a.y);
      const btn = tag.querySelector<HTMLElement>(".tagbtn");
      const half = (btn?.offsetWidth || 120) / 2;
      const tall = btn?.offsetHeight || 46;
      const x = Math.max(half + 6, Math.min(wide - 6 - half, hx));
      // On a phone held sideways, or with a crowd on a phone held upright, the top line belongs to the question and the pause button.
      const top = flat ? (x + half > wide - 72 ? 66 : 54) : crowd ? 76 : 8;
      const free = Math.max(tall + top, hy - 4);
      const want = Math.max(0, ...above.filter((r) => x + half > r.left && x - half < r.right).map((r) => r.bottom + tall + 5 - free));
      const step = this.steps.get(tag) ?? 0;
      this.steps.set(tag, Math.abs(want - step) < 1 ? want : step + (want - step) * 0.3);
      put.push({ tag, hx, fy, half, tall, x, y: free + this.steps.get(tag)! });
    }
    // Side by side, a name never covers the next one: the left one gives way.
    put.sort((p, q) => q.hx - p.hx);
    put.forEach((p, i) => {
      for (const q of put.slice(0, i))
        if (Math.abs(p.y - q.y) < Math.min(p.tall, q.tall)) p.x = Math.max(p.half + 6, Math.min(p.x, q.x - q.half - p.half - 2));
      p.tag.style.transform = `translate(${Math.round(p.x)}px, ${Math.round(p.y)}px)`;
      p.tag.style.setProperty("--body", `${Math.round(Math.max(60, p.fy - p.y))}px`);
      p.tag.style.setProperty("--off", `${Math.round(p.hx - p.x)}px`);
    });
  }

  private tick(): void {
    if (!this.ready) return;
    const left = Math.max(0, Math.ceil((this.shown.deadline - Date.now()) / 1000));
    const el = this.dock.querySelector<HTMLElement>(".wf-clock b");
    if (!el) return;
    const text = String(left);
    if (el.textContent !== text) {
      el.textContent = text;
      el.parentElement!.classList.toggle("late", left <= 5);
      if (!sheetOpen() && left <= 5 && left > 0) play("hurry");
      if (left === 15 && this.shown.waiting === "MOVE" && this.hurried !== this.shown.turnCount) {
        this.hurried = this.shown.turnCount;
        clockChime();
      }
    }
  }

  /** What leaving does to the fight. */
  private leaving(): string {
    const others = [...this.state.players.values()].some((p) => !p.isBot && p.sessionId !== this.ctx.mySessionId);
    return others ? `A computer player takes over for you. You can come back with the code ${this.state.roomCode}.` : "You're the only person here, so the fight ends.";
  }

  // ---- input -------------------------------------------------------------------------------

  private onClick = (ev: Event): void => {
    const t = tapped(ev);
    if (!t || !this.ready) return;
    if (t.go === "pause") {
      play("tick");
      return openPause({
        save: this.state.hostSessionId === this.ctx.mySessionId && !this.latest.result ? () => this.room.send(LobbyMsg.SAVE, {}) : undefined,
        log: () => [...this.state.log], cost: this.state.shopCost, leaving: this.leaving(), leave: () => this.ctx.leave(),
      });
    }
    if (t.go === "continue") {
      play("go");
      (t.el as HTMLButtonElement).disabled = true;
      return void this.room.send(WaterFightMsg.CONTINUE, {});
    }
    if (t.go === "unpeek") {
      play("tick");
      return this.el.querySelector(".wf-peek")?.remove();
    }
    this.prompt.tap(t.go, t.v);
  };

  private onKey = (ev: KeyboardEvent): void => {
    if (sheetOpen() || !this.ready || ev.key !== "Escape") return;
    if (!this.prompt.back()) this.el.querySelector<HTMLElement>('[data-go="pause"]')?.click();
  };
}

/** Two dice that add up to a roll. */
const pair = (total: number): [number, number] => [Math.ceil(total / 2), Math.floor(total / 2)];
const PIPS: Record<number, [number, number][]> = {
  1: [[50, 50]], 2: [[28, 28], [72, 72]], 3: [[26, 26], [50, 50], [74, 74]], 4: [[28, 28], [72, 28], [28, 72], [72, 72]],
  5: [[27, 27], [73, 27], [50, 50], [27, 73], [73, 73]], 6: [[28, 24], [72, 24], [28, 50], [72, 50], [28, 76], [72, 76]],
};
const die = (n: number): string =>
  `<svg viewBox="-6 -6 112 112" aria-hidden="true"><path d="M8 6L94 0l6 92-90 8z" fill="#fff" stroke="#150628" stroke-width="11" stroke-linejoin="round"/>${(PIPS[n] ?? []).map(([x, y]) => `<circle cx="${x}" cy="${y}" r="9.5" fill="#ff2f7d"/>`).join("")}</svg>`;
