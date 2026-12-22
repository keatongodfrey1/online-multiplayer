/**
 * Space Chase (v2) in-game view.
 *
 * The board is a winding route of 100 pads climbing up through space, built
 * once per game (track.ts + boardSvg.ts). Ships fly along it space by space,
 * shoot up boost tubes and get sucked into black holes. A camera follows the
 * action.
 *
 * Show, don't hide, in order: every public event goes into a queue and plays
 * one at a time (dice tumble, moves, card flips, CRASH!, banners), each taking
 * the time in the shared pacing table (pacing.ts), which the room also waits
 * for before a computer acts or a countdown starts. Ships are drawn from the
 * animation's positions, not the raw synced ones, so the board never runs
 * ahead of what players have seen; when the queue is empty the two are
 * reconciled. Your own choices appear only once the queue has finished.
 *
 * Renders from room.state, sends SC2Msg.ACTION. The Satellite peek arrives
 * privately (SC2Msg.PEEK) and is shown only to the drawer.
 */
import type { Room } from "@colyseus/sdk";
import {
  type BaseState,
  LobbyMsg,
  SC2_ABILITY_INFO,
  SC2_CARD_INFO,
  SC2_CARD_KEY_BY_ID,
  SC2_SHIP_INFO,
  SC2_WARP_SWAP_RANGE,
  type SC2AbilityId,
  type SC2Event,
  SC2Msg,
  type SC2PeekPayload,
  type SC2Ship,
  type SC2ShipDesign,
  type SC2State,
  sc2EventMs,
} from "@backbone/shared";
import type { GameView, GameViewContext } from "../../framework/GameView.js";
import { escapeAttr, escapeHtml } from "../../framework/dom.js";
import { infoButton, wireInfoButtons } from "../../framework/infoPopover.js";
import { hookSaveData } from "../../framework/saveSlots.js";
import { flashToast, isMuted, setMuted, turnChime } from "../../framework/turnAlert.js";
import { ART, BAND_H, boardSvg, PARALLAX, shipSvg } from "./boardSvg.js";
import { colorOf, SAVES_KEY, spaceLabel } from "./lobby.js";
import { installAudioUnlock, isMusicOn, isSfxOn, play, setMusicOn, setSfxOn, wantMusic } from "./sfx.js";
import { type Curve, curveHeading, curvePoint, dockPoint, getTrack, linkCurve, type Pt, restPoint, WORLD_W } from "./track.js";

export { renderSpaceChase2GameSummary, renderSpaceChase2LobbySettings } from "./lobby.js";

const saveTurnLabel = (blob: any) => Math.max(1, Number(blob?.engine?.round) || 1);
/** More than this many new events at once (a reconnect, a sleeping tab): jump to now. */
const BURST_SNAP = 14;
/** The drawer's card waits for OK, up to this long. */
const CARD_SAFETY_MS = 12_000;

/** The card's illustration. */
function cardArt(id: number): string {
  return `${ART}/cards/card_art_${SC2_CARD_KEY_BY_ID[id]}.webp`;
}
/** A small pixel-art icon (decorative: the words next to it carry the meaning). */
function icon(name: string, size = 20): string {
  return `<img class="sc2-icon" src="${ART}/ui/${name}.png" alt="" width="${size}" height="${size}">`;
}
/** One of the artist's labeled buttons (the words are in the art, so they go in the aria-label too). */
function artButton(act: string, art: "roll_dice" | "draw_card", label: string, disabled = false): string {
  return `<button class="sc2-artbtn ${art}" data-act="${act}" aria-label="${label}" ${disabled ? "disabled" : ""}></button>`;
}

function cardInfo(id: number) {
  const key = SC2_CARD_KEY_BY_ID[id];
  return key ? SC2_CARD_INFO[key] : undefined;
}
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, Math.max(0, ms)));
const easeInOut = (u: number) => (u < 0.5 ? 2 * u * u : 1 - Math.pow(-2 * u + 2, 2) / 2);

/** Where a ship sprite is drawn right now. */
interface Sprite {
  x: number;
  y: number;
  angle: number;
  scale: number;
  opacity: number;
  el: SVGGElement;
  rot: SVGGElement;
}

export class SpaceChase2View implements GameView {
  private root!: HTMLElement;
  private room!: Room<any, BaseState>;
  private me = "";
  private sideEl!: HTMLElement;
  private stageEl!: HTMLElement;
  private svg!: SVGSVGElement;
  private shipLayer!: SVGGElement;
  private fxLayer!: SVGGElement;
  private cardHost!: HTMLElement;
  private resultHost!: HTMLElement;
  private unbinds: (() => void)[] = [];
  private tick?: ReturnType<typeof setInterval>;
  private raf = 0;
  private destroyed = false;

  private lastSeq = 0;
  private queue: SC2Event[] = [];
  private running = false;
  /** The event playing right now. */
  private current: SC2Event | null = null;
  /** Bumped to abandon an in-flight animation (snap to now). */
  private epoch = 0;
  /** Space each ship is shown on (the animation's truth, not the synced one). */
  private shown = new Map<string, number>();
  private sprites = new Map<string, Sprite>();
  /** Ship the camera follows while something is moving. */
  private focusId = "";
  private camY = -1;
  private boardBuilt = false;
  /** Which board bands are showing (see showBands). */
  private bandKey = "";
  private showOrder = false;

  private wasMyMove = false;
  private peek: SC2PeekPayload | null = null;
  private peekOrder: number[] = [];
  private picked = new Set<string>();
  private banner = "";
  private bannerLive = false;
  private lastDice: { who: string; dice: number[]; total: number } | null = null;
  private cardOk: (() => void) | null = null;

  private get state(): SC2State {
    return this.room.state as unknown as SC2State;
  }

  // ---- lifecycle -----------------------------------------------------------

  mount(root: HTMLElement, room: Room<any, BaseState>, ctx: GameViewContext): void {
    this.root = root;
    this.room = room;
    this.me = ctx.mySessionId;
    root.innerHTML = `<div class="sc2">
        <div class="sc2-main">
          <div class="sc2-stage">
            <div class="sc2-banner" aria-live="polite"></div>
            <svg class="sc2-svg" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Race track"><g class="sc2-world"></g><g class="sc2-ships"></g><g class="sc2-fx"></g></svg>
            <div class="sc2-rail" aria-hidden="true"></div>
            <div class="sc2-dicetray" hidden></div>
            <div class="sc2-crash" hidden>CRASH!</div>
            <div class="sc2-rolloff" hidden></div>
          </div>
        </div>
        <div class="sc2-side"></div>
      </div><div class="sc2-card-host"></div><div class="sc2-result-host"></div>`;
    this.stageEl = root.querySelector<HTMLElement>(".sc2-stage")!;
    this.sideEl = root.querySelector<HTMLElement>(".sc2-side")!;
    this.svg = root.querySelector<SVGSVGElement>(".sc2-svg")!;
    this.shipLayer = root.querySelector<SVGGElement>(".sc2-ships")!;
    this.fxLayer = root.querySelector<SVGGElement>(".sc2-fx")!;
    this.cardHost = root.querySelector<HTMLElement>(".sc2-card-host")!;
    this.resultHost = root.querySelector<HTMLElement>(".sc2-result-host")!;
    for (const el of [this.sideEl, this.cardHost, this.resultHost, this.stageEl]) el.addEventListener("click", this.onClick);

    // Prime on the newest event so a refresh never replays history; show ships where they are.
    this.lastSeq = this.maxSeq();
    this.snapToState();

    this.room.onStateChange(this.onState);
    this.unbinds.push(
      this.room.onMessage(SC2Msg.PEEK, (p: SC2PeekPayload) => {
        this.peek = p;
        this.peekOrder = p.peek.map((_, i) => i);
        this.renderSide();
      }),
    );
    hookSaveData(room, SAVES_KEY, saveTurnLabel, () => flashToast(this.root, "Game saved ✓"));
    document.addEventListener("visibilitychange", this.onVisibility);
    installAudioUnlock();
    wantMusic(true);
    this.tick = setInterval(() => this.updateCountdown(), 500);
    this.raf = requestAnimationFrame(this.frame);
    this.renderAll();
  }

  unmount(): void {
    this.destroyed = true;
    this.epoch++;
    this.room?.onStateChange.remove(this.onState);
    for (const u of this.unbinds) u();
    this.unbinds = [];
    if (this.tick) clearInterval(this.tick);
    cancelAnimationFrame(this.raf);
    document.removeEventListener("visibilitychange", this.onVisibility);
    wantMusic(false);
    for (const el of [this.sideEl, this.cardHost, this.resultHost, this.stageEl]) el?.removeEventListener("click", this.onClick);
  }

  private onState = (): void => {
    this.ensureBoard();
    this.syncShipSprites();
    const fresh = [...(this.state.events ?? [])].filter((e) => e.seq > this.lastSeq);
    if (fresh.length) {
      this.lastSeq = fresh[fresh.length - 1]!.seq;
      if (fresh.length + this.queue.length > BURST_SNAP || document.hidden) this.snapToState();
      else {
        this.queue.push(...fresh);
        void this.runQueue();
      }
    }
    this.renderAll();
  };

  private onVisibility = (): void => {
    // Coming back to a tab that slept through the game: don't replay it, show now.
    if (!document.hidden && this.queue.length > 2) this.snapToState();
  };

  // ---- identity helpers ----------------------------------------------------

  private ships(): SC2Ship[] {
    return [...(this.state.ships ?? [])];
  }
  private ship(id: string): SC2Ship | undefined {
    return this.ships().find((s) => s.id === id);
  }
  private myShip(): SC2Ship | undefined {
    return this.ships().find((s) => s.sessionId === this.me);
  }
  private name(id: string): string {
    return this.ship(id)?.nickname ?? "?";
  }
  private maxSeq(): number {
    let m = 0;
    for (const e of this.state.events ?? []) m = Math.max(m, e.seq);
    return m;
  }
  private speed(): string {
    return this.state.config?.gameSpeed || "normal";
  }
  private busy(): boolean {
    return this.running || this.queue.length > 0;
  }

  // ---- board + sprites -----------------------------------------------------

  private ensureBoard(): void {
    if (this.boardBuilt || !this.state.tubes?.length) return;
    const world = this.svg.querySelector<SVGGElement>(".sc2-world")!;
    world.innerHTML = boardSvg(
      [...this.state.tubes].map((l) => ({ from: l.from, to: l.to })),
      [...this.state.holes].map((l) => ({ from: l.from, to: l.to })),
    );
    this.boardBuilt = true;
  }

  /** Create a sprite for each ship (once) and keep its art in its colors. */
  private syncShipSprites(): void {
    for (const s of this.ships()) {
      let sp = this.sprites.get(s.id);
      const key = `${s.shipDesign}|${s.colorScheme}|${s.nickname}|${s.sessionId === this.me}`;
      if (!sp) {
        const el = document.createElementNS("http://www.w3.org/2000/svg", "g");
        el.setAttribute("class", "sc2-ship");
        const p = restPoint(0, 0, 1);
        sp = { x: p.x, y: p.y, angle: 0, scale: 1, opacity: 1, el, rot: el };
        this.sprites.set(s.id, sp);
        this.shipLayer.appendChild(el);
      }
      if (sp.el.dataset.key !== key) {
        sp.el.dataset.key = key;
        const c = colorOf(s.colorScheme);
        const me = s.sessionId === this.me;
        sp.el.innerHTML = `<g class="sc2-rot">${shipSvg(s.shipDesign, s.colorScheme)}</g>
          <g class="sc2-tag${me ? " me" : ""}"><rect x="-40" y="34" width="80" height="22" fill="#10101A" stroke="${c.primary}" stroke-width="3"/><text y="50" text-anchor="middle">${escapeHtml(s.nickname.slice(0, 10))}</text></g>`;
        sp.rot = sp.el.querySelector<SVGGElement>(".sc2-rot")!;
      }
    }
  }

  /** A ship's own landing pad on the Start dock (the same one all game). */
  private homePad(id: string): Pt {
    const ids = this.ships().map((s) => s.id);
    return dockPoint(Math.max(0, ids.indexOf(id)), ids.length);
  }

  /** Put every ship where the synced state says, with no animation. */
  private snapToState(): void {
    this.epoch++;
    this.queue = [];
    this.running = false;
    this.focusId = "";
    this.showOrder = false;
    this.hideDice();
    this.closeCard();
    this.ensureBoard();
    this.syncShipSprites();
    for (const s of this.ships()) this.shown.set(s.id, s.position);
    this.placeAtRest();
    this.banner = "";
    this.bannerLive = false;
  }

  /** Move every idle sprite onto its shown space (spread out when ships share one). */
  private placeAtRest(except?: Set<string>): void {
    const t = getTrack();
    const bySpace = new Map<number, string[]>();
    for (const [id, pos] of this.shown) {
      const list = bySpace.get(pos) ?? [];
      list.push(id);
      bySpace.set(pos, list);
    }
    for (const [pos, ids] of bySpace) {
      ids.sort();
      ids.forEach((id, i) => {
        if (except?.has(id)) return;
        const sp = this.sprites.get(id);
        if (!sp) return;
        const p = pos <= 0 ? this.homePad(id) : restPoint(pos, i, ids.length);
        sp.x = p.x;
        sp.y = p.y;
        sp.angle = t.heading[Math.max(0, Math.min(100, pos))]!;
        sp.scale = 1;
        sp.opacity = 1;
      });
    }
  }

  /** Every animation frame: draw sprites, move the camera, update the progress rail. */
  private frame = (): void => {
    if (this.destroyed) return;
    for (const sp of this.sprites.values()) {
      sp.el.setAttribute("transform", `translate(${sp.x.toFixed(1)} ${sp.y.toFixed(1)}) scale(${sp.scale.toFixed(3)})`);
      sp.el.setAttribute("opacity", sp.opacity.toFixed(2));
      sp.rot.setAttribute("transform", `rotate(${((sp.angle * 180) / Math.PI).toFixed(1)})`);
    }
    this.moveCamera();
    this.paintRail();
    this.raf = requestAnimationFrame(this.frame);
  };

  private moveCamera(): void {
    const rect = this.svg.getBoundingClientRect();
    if (rect.width < 10) return;
    const t = getTrack();
    const viewH = (WORLD_W * rect.height) / rect.width;
    const focus =
      this.sprites.get(this.focusId) ??
      this.sprites.get(this.state.currentPlayer) ??
      this.sprites.get(this.myShip()?.id ?? "") ??
      [...this.sprites.values()][0];
    const fy = focus ? focus.y : t.height;
    const target = Math.min(t.height - viewH, Math.max(0, fy - viewH * 0.55));
    this.camY = this.camY < 0 ? target : this.camY + (target - this.camY) * 0.08;
    this.svg.setAttribute("viewBox", `0 ${this.camY.toFixed(1)} ${WORLD_W} ${viewH.toFixed(1)}`);
    // Parallax: the nebula and debris layers drift against the camera for depth.
    this.svg.querySelector(".sc2-bg-mid")?.setAttribute("transform", `translate(0 ${(this.camY * PARALLAX.mid).toFixed(1)})`);
    this.svg.querySelector(".sc2-bg-near")?.setAttribute("transform", `translate(0 ${(this.camY * PARALLAX.near).toFixed(1)})`);
    this.showBands(this.camY, this.camY + viewH);
    this.placeTurnArrow();
  }

  /** Draw only the parts of the board near the camera (the board is several screens tall). */
  private showBands(top: number, bottom: number): void {
    const from = Math.floor(top / BAND_H) - 1;
    const to = Math.floor(bottom / BAND_H) + 1;
    const key = `${from}:${to}:${this.boardBuilt}`;
    if (key === this.bandKey) return;
    this.bandKey = key;
    for (const g of this.svg.querySelectorAll<SVGGElement>(".sc2-band")) {
      const b = Number(g.dataset.band);
      g.style.display = b >= from && b <= to ? "" : "none";
    }
  }

  /** The bouncing arrow over whoever's turn it is (hidden while ships are moving). */
  private placeTurnArrow(): void {
    let arrow = this.fxLayer.querySelector<SVGGElement>(".sc2-turnarrow");
    if (!arrow) {
      arrow = document.createElementNS("http://www.w3.org/2000/svg", "g");
      arrow.setAttribute("class", "sc2-turnarrow");
      arrow.innerHTML = `<g class="sc2-turnarrow-bob"><svg x="-22" y="-44" width="44" height="44" viewBox="0 0 64 64" overflow="hidden"><image class="sc2-turnarrow-strip" href="${ART}/ui/ui_turn_arrow_4f.png" width="256" height="64"/></svg></g>`;
      this.fxLayer.appendChild(arrow);
    }
    const sp = this.sprites.get(this.state.currentPlayer);
    const show = !!sp && !this.busy() && this.state.gamePhase === "playing" && !this.state.result?.pending;
    arrow.setAttribute("visibility", show ? "visible" : "hidden");
    if (sp) arrow.setAttribute("transform", `translate(${sp.x.toFixed(1)} ${(sp.y - 46).toFixed(1)})`);
  }

  private paintRail(): void {
    const rail = this.stageEl.querySelector<HTMLElement>(".sc2-rail");
    if (!rail) return;
    if (!rail.dataset.built) {
      rail.dataset.built = "1";
      rail.innerHTML = `<span class="sc2-rail-top">100</span><span class="sc2-rail-bot">0</span>`;
    }
    for (const s of this.ships()) {
      let dot = rail.querySelector<HTMLElement>(`[data-ship="${s.id}"]`);
      if (!dot) {
        dot = document.createElement("span");
        dot.className = "sc2-rail-dot";
        dot.dataset.ship = s.id;
        rail.appendChild(dot);
      }
      const c = colorOf(s.colorScheme);
      dot.style.background = c.primary;
      dot.style.borderColor = c.sub;
      // The bar's open channel runs from 5% to 95% of the art (metal caps at both ends).
      dot.style.bottom = `${(5 + (this.shown.get(s.id) ?? s.position) * 0.9).toFixed(1)}%`;
      dot.classList.toggle("turn", s.id === this.state.currentPlayer);
    }
  }

  // ---- the animation queue -------------------------------------------------

  private async runQueue(): Promise<void> {
    if (this.running) return;
    this.running = true;
    const epoch = this.epoch;
    this.renderSide();
    while (this.queue.length && epoch === this.epoch && !this.destroyed) {
      const e = this.queue.shift()!;
      this.current = e;
      try {
        await this.playEvent(e, epoch);
      } catch {
        /* never let one animation stall the queue */
      }
      this.current = null;
    }
    if (epoch !== this.epoch || this.destroyed) return;
    this.running = false;
    this.focusId = "";
    // Reconcile: anything the events didn't explain (or a missed event) snaps to the truth.
    for (const s of this.ships()) this.shown.set(s.id, s.position);
    this.placeAtRest();
    this.bannerLive = false;
    this.renderAll();
  }

  private async playEvent(e: SC2Event, epoch: number): Promise<void> {
    const budget = sc2EventMs(e, this.speed());
    const stale = () => epoch !== this.epoch || this.destroyed;
    if (!(e.type === "TURN_START" && e.detail === "normal")) this.setBanner(e.text);
    switch (e.type) {
      case "DICE":
      case "ROLLOFF_ROLL":
        if (e.type === "DICE") this.focusId = e.player;
        play("dice");
        await this.rollDice([...e.dice], budget, stale);
        // Only now (dice landed) does the side panel name the result.
        this.lastDice = { who: e.player, dice: [...e.dice], total: e.amount };
        break;
      case "MOVE":
        await this.animateMove(e, budget, stale);
        break;
      case "BUMP":
        await this.animateBump(e.player, budget, stale);
        break;
      case "SWAP":
        await this.animateSwap(e.player, e.target, e.from, e.to, budget, stale);
        break;
      case "CARD_DRAWN":
        await this.showCard(e, budget);
        break;
      case "TURN_ORDER":
        this.showOrder = true;
        this.renderRolloff();
        play("good");
        await sleep(budget);
        this.showOrder = false;
        break;
      case "BLOCK":
        play("shield");
        this.flashFx(e.player, "shield");
        await sleep(budget);
        break;
      case "LOSE_TURNS":
      case "TURN_SKIPPED":
        play("bad");
        await sleep(budget);
        break;
      case "EXTRA_TURNS":
      case "DOUBLES":
        play("good");
        await sleep(budget);
        break;
      case "ABILITY":
        play(e.detail === "emp_blast" ? "zap" : e.detail === "warp_swap" ? "warp" : "zap");
        if (e.detail === "emp_blast") this.flashFx(e.player, "emp");
        await sleep(budget);
        break;
      case "GAME_OVER":
        play("win");
        await sleep(budget);
        break;
      default:
        await sleep(budget);
    }
    this.renderAll();
  }

  private setBanner(text: string): void {
    this.banner = text;
    this.bannerLive = true;
    this.paintBanner();
  }

  /** Run fn(u) for u from 0 to 1 over ms (stops early on a snap). */
  private tween(ms: number, stale: () => boolean, fn: (u: number) => void): Promise<void> {
    return new Promise((resolve) => {
      const t0 = performance.now();
      const step = () => {
        if (stale()) return resolve();
        const u = Math.min(1, (performance.now() - t0) / Math.max(1, ms));
        fn(u);
        if (u >= 1) resolve();
        else requestAnimationFrame(step);
      };
      step();
    });
  }

  private async animateMove(e: SC2Event, budget: number, stale: () => boolean): Promise<void> {
    const sp = this.sprites.get(e.player);
    if (!sp) return;
    this.focusId = e.player;
    const t = getTrack();
    const from = e.from;
    const to = e.to;
    const reason = e.detail;
    const done = () => {
      this.shown.set(e.player, to);
      this.placeAtRest();
    };
    if (reason === "tube" || reason === "black_hole" || reason === "black_hole_surfer") {
      const curve = linkCurve(from, to, reason === "tube" ? "tube" : "hole");
      if (reason === "tube") {
        play("tube");
        await this.tween(budget, stale, (u) => this.alongCurve(sp, curve, easeInOut(u), 0.85));
      } else {
        play("hole");
        const spin = budget * 0.4;
        const a0 = sp.angle;
        await this.tween(spin, stale, (u) => {
          sp.angle = a0 + u * Math.PI * 5;
          sp.scale = 1 - u * 0.6;
        });
        await this.tween(budget - spin, stale, (u) => this.alongCurve(sp, curve, easeInOut(u), 0.4 + u * 0.6));
      }
      return done();
    }
    if (reason === "teleport") {
      play("warp");
      await this.tween(budget / 2, stale, (u) => {
        sp.scale = 1 - u;
        sp.opacity = 1 - u;
      });
      this.shown.set(e.player, to);
      const p = to <= 0 ? this.homePad(e.player) : t.pads[Math.min(100, to)]!;
      sp.x = p.x;
      sp.y = p.y;
      await this.tween(budget / 2, stale, (u) => {
        sp.scale = u;
        sp.opacity = u;
      });
      return done();
    }
    // Hop space by space (dice, cards, tube rider, tractor beam).
    const hops = Math.abs(to - from);
    if (hops === 0) {
      await sleep(budget);
      return done();
    }
    if (reason === "tractor_beam") play("zap");
    const dir = to > from ? 1 : -1;
    const per = Math.max(30, (budget - 150) / hops);
    const at = (n: number): Pt => (n <= 0 ? this.homePad(e.player) : t.pads[Math.min(100, n)]!);
    for (let k = 0; k < hops && !stale(); k++) {
      const a = from + dir * k;
      const b = a + dir;
      const pa = at(a);
      const pb = at(b);
      play("hop", k);
      const heading = Math.atan2(pb.x - pa.x, -(pb.y - pa.y));
      await this.tween(per, stale, (u) => {
        sp.x = pa.x + (pb.x - pa.x) * u;
        sp.y = pa.y + (pb.y - pa.y) * u;
        sp.angle = heading;
        sp.scale = 1 + 0.28 * Math.sin(Math.PI * u);
      });
      this.shown.set(e.player, b);
    }
    await sleep(150);
    done();
  }

  private alongCurve(sp: Sprite, c: Curve, u: number, scale: number): void {
    const p = curvePoint(c, u);
    sp.x = p.x;
    sp.y = p.y;
    sp.angle = curveHeading(c, u);
    sp.scale = scale;
  }

  private async animateBump(id: string, budget: number, stale: () => boolean): Promise<void> {
    const sp = this.sprites.get(id);
    if (!sp) return;
    this.focusId = id;
    play("crash");
    this.crash(true);
    this.flashFx(id, "boom");
    await sleep(budget * 0.35);
    const start: Pt = { x: sp.x, y: sp.y };
    const dock = this.homePad(id);
    const a0 = sp.angle;
    await this.tween(budget * 0.6, stale, (u) => {
      const k = easeInOut(u);
      sp.x = start.x + (dock.x - start.x) * k;
      sp.y = start.y + (dock.y - start.y) * k - Math.sin(Math.PI * u) * 260;
      sp.angle = a0 + u * Math.PI * 6;
      sp.scale = 1 + Math.sin(Math.PI * u) * 0.4;
    });
    this.crash(false);
    this.shown.set(id, 0);
    this.placeAtRest();
  }

  private async animateSwap(a: string, b: string, aFrom: number, bFrom: number, budget: number, stale: () => boolean): Promise<void> {
    const sa = this.sprites.get(a);
    const sb = this.sprites.get(b);
    if (!sa || !sb) return;
    play("warp");
    this.focusId = a;
    const fade = (u: number) => {
      for (const s of [sa, sb]) {
        s.opacity = u;
        s.scale = u;
      }
    };
    await this.tween(budget / 2, stale, (u) => fade(1 - u));
    this.shown.set(a, bFrom);
    this.shown.set(b, aFrom);
    this.placeAtRest();
    await this.tween(budget / 2, stale, (u) => fade(u));
    this.placeAtRest();
  }

  /** A quick burst at a ship: shield bubble, EMP ring or explosion. */
  private flashFx(id: string, kind: "shield" | "emp" | "boom"): void {
    const sp = this.sprites.get(id);
    if (!sp) return;
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("transform", `translate(${sp.x.toFixed(1)} ${sp.y.toFixed(1)})`);
    g.setAttribute("class", `sc2-fx-${kind}`);
    g.innerHTML =
      kind === "shield"
        ? `<circle r="46" fill="#4CE6FF" fill-opacity="0.18" stroke="#4CE6FF" stroke-width="5"/>`
        : kind === "emp"
          ? `<circle r="30" fill="none" stroke="#4CE6FF" stroke-width="8"/>`
          : `<circle r="34" fill="#F5B71A"/><circle r="22" fill="#E63E31"/><circle r="10" fill="#F2F6FB"/>`;
    this.fxLayer.appendChild(g);
    setTimeout(() => g.remove(), 1400);
  }

  private crash(on: boolean): void {
    const el = this.stageEl.querySelector<HTMLElement>(".sc2-crash");
    if (el) el.hidden = !on;
    this.stageEl.classList.toggle("shake", on);
  }

  // ---- dice tray -----------------------------------------------------------

  private async rollDice(final: number[], budget: number, stale: () => boolean): Promise<void> {
    const tray = this.stageEl.querySelector<HTMLElement>(".sc2-dicetray")!;
    tray.hidden = false;
    const tumble = budget * 0.6;
    // Each die plays the tumble strip (a little out of step), then lands on its face.
    tray.innerHTML = final.map((_, i) => `<span class="sc2-dieroll" style="animation-delay:-${i * 110}ms" aria-hidden="true"></span>`).join("");
    await sleep(tumble);
    if (stale()) return this.hideDice();
    tray.innerHTML = final.map((d, i) => dieHtml(d, i)).join("") + `<span class="sc2-dicetotal">${final.reduce((a, b) => a + b, 0)}</span>`;
    await sleep(budget - tumble);
    this.hideDice();
  }

  private hideDice(): void {
    const tray = this.stageEl?.querySelector<HTMLElement>(".sc2-dicetray");
    if (tray) tray.hidden = true;
  }

  // ---- card reveal ---------------------------------------------------------

  private async showCard(e: SC2Event, budget: number): Promise<void> {
    const info = cardInfo(e.card);
    if (!info) return sleep(budget);
    const mine = e.player === this.myShip()?.id;
    play("card");
    // Long titles step down a size so they stay on one line of the frame.
    const size = info.name.length > 20 ? " long" : info.name.length > 14 ? " mid" : "";
    this.cardHost.innerHTML = `<div class="sc2-modal-backdrop sc2-cardstage">
      <div class="sc2-card-who">${escapeHtml(this.name(e.player))} drew</div>
      <div class="sc2-card3d" role="dialog" aria-label="${escapeAttr(info.name)}">
        <div class="sc2-card-inner">
          <div class="sc2-card-back"></div>
          <div class="sc2-card-front">
            <img class="sc2-card-art" src="${cardArt(e.card)}" alt="">
            <div class="sc2-card-name${size}">${escapeHtml(info.name)}</div>
            <div class="sc2-card-text">${escapeHtml(info.text)}</div>
          </div>
        </div>
      </div>
      ${mine ? `<button class="sc2-framebtn" data-act="card-ok">OK</button>` : ""}
    </div>`;
    if (mine) {
      // The drawer studies it as long as they like (up to a safety limit).
      await new Promise<void>((resolve) => {
        const timer = setTimeout(resolve, CARD_SAFETY_MS);
        this.cardOk = () => {
          clearTimeout(timer);
          resolve();
        };
      });
      this.cardOk = null;
    } else {
      await sleep(budget);
    }
    this.closeCard();
  }

  private closeCard(): void {
    if (this.cardHost) this.cardHost.innerHTML = "";
    const ok = this.cardOk;
    this.cardOk = null;
    ok?.();
  }

  // ---- input ---------------------------------------------------------------

  private onClick = (ev: Event): void => {
    const btn = (ev.target as HTMLElement).closest<HTMLElement>("[data-act]");
    if (!btn || (btn as HTMLButtonElement).disabled) return;
    const act = btn.dataset.act!;
    const send = (payload: object) => this.room.send(SC2Msg.ACTION, payload);
    switch (act) {
      case "rolloff":
        return send({ type: "ROLLOFF" });
      case "roll":
        return send({ type: "ROLL" });
      case "afterburner":
        return send({ type: "ROLL", afterburner: true });
      case "draw":
        return send({ type: "DRAW" });
      case "ability":
        return send({ type: "ABILITY", ability: btn.dataset.ability, ...(btn.dataset.target ? { targetId: btn.dataset.target } : {}) });
      case "choose":
        return send({ type: "CHOOSE_PLAYER", targetId: btn.dataset.target });
      case "toggle-pick": {
        const id = btn.dataset.target!;
        if (this.picked.has(id)) this.picked.delete(id);
        else if (this.picked.size < this.state.prompt.count) this.picked.add(id);
        return this.renderSide();
      }
      case "confirm-picks":
        send({ type: "CHOOSE_PLAYERS", targetIds: [...this.picked] });
        this.picked.clear();
        return;
      case "option":
        return send({ type: "CHOOSE_OPTION", option: btn.dataset.option });
      case "peek-up":
      case "peek-down": {
        const i = Number(btn.dataset.index);
        const j = act === "peek-up" ? i - 1 : i + 1;
        if (j < 0 || j >= this.peekOrder.length) return;
        [this.peekOrder[i], this.peekOrder[j]] = [this.peekOrder[j]!, this.peekOrder[i]!];
        return this.renderSide();
      }
      case "peek-done":
        this.peek = null;
        return send({ type: "REORDER", order: this.peekOrder.slice() });
      case "shield":
        return send({ type: "SHIELD", answer: btn.dataset.answer });
      case "card-ok":
        return this.closeCard();
      case "continue":
        return this.room.send(SC2Msg.CONTINUE, {});
      case "save":
        return this.room.send(LobbyMsg.SAVE, {});
      case "mute":
        setMuted(!isMuted());
        return this.renderSide();
      case "sfx":
        setSfxOn(!isSfxOn());
        return this.renderSide();
      case "music":
        setMusicOn(!isMusicOn());
        return this.renderSide();
    }
  };

  // ---- render --------------------------------------------------------------

  private renderAll(): void {
    if (this.destroyed || !this.sideEl) return;
    this.paintBanner();
    this.renderRolloff();
    this.renderSide();
    this.renderResult();
  }

  /** It's my decision AND everything before it has finished playing. */
  private isMyMove(): boolean {
    const mine = this.myShip();
    if (!mine || this.busy() || this.state.result?.pending) return false;
    if (this.state.gamePhase === "rolloff") return [...this.state.rolloffPending].includes(mine.id);
    return this.state.prompt.kind !== "" && this.state.prompt.playerId === mine.id;
  }

  private statusLine(): string {
    const s = this.state;
    if (s.gamePhase === "rolloff") return "Who goes first? Highest roll starts.";
    if (s.gamePhase === "over") return "Race over!";
    const cur = this.ship(s.currentPlayer);
    return cur ? `Round ${s.round} of ${s.config.turnLimit} · ${cur.nickname}'s turn` : "";
  }

  private paintBanner(): void {
    const el = this.stageEl?.querySelector<HTMLElement>(".sc2-banner");
    if (!el) return;
    el.textContent = this.bannerLive && this.banner ? this.banner : this.statusLine();
    el.classList.toggle("live", this.bannerLive && !!this.banner);
  }

  private renderRolloff(): void {
    const el = this.stageEl?.querySelector<HTMLElement>(".sc2-rolloff");
    if (!el) return;
    const show = this.state.gamePhase === "rolloff" || this.showOrder;
    el.hidden = !show;
    if (!show) return;
    const order = [...this.state.turnOrder];
    const pending = new Set(this.state.rolloffPending);
    // Once the order is known, line the bays up in it.
    const ships = this.showOrder ? this.ships().sort((a, b) => order.indexOf(a.id) - order.indexOf(b.id)) : this.ships();
    const bays = ships
      .map((s) => {
        // Don't reveal a roll before its dice have finished tumbling.
        const unplayed =
          this.queue.filter((e) => e.type === "ROLLOFF_ROLL" && e.player === s.id).length +
          (this.current?.type === "ROLLOFF_ROLL" && this.current.player === s.id ? 1 : 0);
        const all = [...s.rolloffRolls];
        const rolls = all.slice(0, Math.max(0, all.length - unplayed));
        const place = this.showOrder ? order.indexOf(s.id) : -1;
        const status =
          place >= 0
            ? `<b class="sc2-place">${ordinal(place + 1)}</b>`
            : pending.has(s.id) || unplayed > 0 || rolls.length === 0
              ? `<span class="muted">rolling…</span>`
              : `<b>${rolls[rolls.length - 1]}</b>`;
        return `<div class="sc2-baycell ${place === 0 ? "first" : ""}">
          <svg viewBox="-40 -40 80 80" class="sc2-bayship" aria-hidden="true">${shipSvg(s.shipDesign, s.colorScheme)}</svg>
          <div class="sc2-bayname">${escapeHtml(s.nickname)}</div>
          <div class="sc2-baystatus">${status}</div>
          ${rolls.length > 1 ? `<div class="muted sc2-bayrolls">rolls: ${rolls.join(", ")}</div>` : ""}
        </div>`;
      })
      .join("");
    el.innerHTML = `<div class="sc2-rolloff-title">${this.showOrder ? "Turn order" : "Who goes first?"}</div><div class="sc2-bays">${bays}</div>`;
  }

  private renderSide(): void {
    if (!this.sideEl) return;
    const myMove = this.isMyMove();
    if (myMove && !this.wasMyMove) {
      turnChime();
      flashToast(this.root, "Your turn!");
    }
    this.wasMyMove = myMove;
    if (this.state.prompt.kind !== "choose_players") this.picked.clear();
    const isHost = this.state.hostSessionId === this.me;
    this.sideEl.innerHTML = `
      <div class="sc2-topbar">
        <span class="sc2-status">${escapeHtml(this.statusLine())}</span>
        <span class="sc2-topbtns">
          ${isHost && this.state.gamePhase === "playing" && !this.state.result.pending ? `<button class="subtle sc2-ic" data-act="save" aria-label="Save game">💾</button>` : ""}
          <button class="subtle sc2-ic" data-act="sfx" aria-label="${isSfxOn() ? "Turn sound effects off" : "Turn sound effects on"}">${icon(isSfxOn() ? "icon_sound_on" : "icon_sound_off", 28)}</button>
          <button class="subtle sc2-ic" data-act="music" aria-label="${isMusicOn() ? "Turn music off" : "Turn music on"}">${icon(isMusicOn() ? "icon_music_on" : "icon_music_off", 28)}</button>
          <button class="subtle sc2-ic" data-act="mute" aria-label="${isMuted() ? "Turn the turn chime on" : "Turn the turn chime off"}">${isMuted() ? "🔕" : "🔔"}</button>
        </span>
      </div>
      <div class="sc2-prompt ${myMove ? "mine" : ""}">${this.renderPrompt(myMove)}<div class="sc2-countdown"></div></div>
      ${this.renderLastRoll()}
      ${this.renderShips()}
      ${this.renderDeck()}
      ${this.renderLog()}`;
    wireInfoButtons(this.sideEl);
    this.updateCountdown();
  }

  private renderLastRoll(): string {
    const d = this.lastDice;
    if (!d) return "";
    return `<div class="sc2-lastroll">${d.dice.map((x, i) => dieHtml(x, i, true)).join("")} <span>${escapeHtml(this.name(d.who))} rolled <b>${d.total}</b></span></div>`;
  }

  private renderShips(): string {
    const order = this.state.turnOrder.length ? [...this.state.turnOrder] : this.ships().map((s) => s.id);
    const rows = order.map((id) => {
      const s = this.ship(id);
      if (!s) return "";
      const ab = s.ability ? SC2_ABILITY_INFO[s.ability as SC2AbilityId] : undefined;
      const badges = [
        s.shield ? `<span class="badge ok">${icon("status_shield")} Shield</span>` : "",
        s.spaceSuit ? `<span class="badge ok">${icon("status_space_suit")} Suit</span>` : "",
        s.lostTurns ? `<span class="badge warn">${icon("status_lost_turn")} ${s.lostTurns} lost</span>` : "",
        s.extraTurns ? `<span class="badge">${icon("status_extra_turn")} ${s.extraTurns} extra</span>` : "",
        s.isBot ? `<span class="badge">${icon("icon_cpu")} ${s.botLevel === "sneaky" ? "Sneaky" : "Easy"}</span>` : "",
        s.autopilot ? `<span class="badge warn">${icon("icon_cpu")} Autopilot</span>` : "",
      ].join("");
      const abText = ab ? ab.label : "";
      const pips =
        ab && ab.uses !== null
          ? `<span class="sc2-pips" aria-label="${s.abilityUses} of ${ab.uses} uses left">${Array.from({ length: ab.uses }, (_, k) => `<img src="${ART}/ui/ui_charge_pip_${k < s.abilityUses ? "on" : "off"}.png" alt="" width="12" height="12">`).join("")}</span>`
          : "";
      const pos = this.shown.get(s.id) ?? s.position;
      return `<li class="sc2-shiprow ${s.id === this.state.currentPlayer ? "turn" : ""} ${s.sessionId === this.me ? "me" : ""}">
        <svg viewBox="-34 -34 68 68" class="sc2-rowship" aria-hidden="true">${shipSvg(s.shipDesign, s.colorScheme)}</svg>
        <span class="sc2-shipname"><b>${escapeHtml(s.nickname)}</b> <span class="muted">${escapeHtml(SC2_SHIP_INFO[s.shipDesign as SC2ShipDesign]?.label ?? "")}</span>
          ${ab ? `<span class="sc2-ability">${escapeHtml(abText)}${pips}${infoButton(ab.desc, ab.label)}</span>` : ""}
          <span class="sc2-badges">${badges}</span></span>
        <span class="sc2-pos">${escapeHtml(spaceLabel(pos))}</span>
      </li>`;
    });
    return `<ul class="sc2-ships">${rows.join("")}</ul>`;
  }

  private renderDeck(): string {
    const s = this.state;
    const top = cardInfo(s.topDiscard);
    const left = s.config.deckReshuffles < 0 ? "unlimited" : String(Math.max(0, s.config.deckReshuffles - s.reshufflesUsed));
    return `<div class="sc2-deck">
      <span>${icon("icon_deck", 24)} Deck: <b>${s.deckCount}</b>${s.deckEmpty ? " (empty: dice only)" : ""} · reshuffles left: ${left}</span>
      ${top ? `<span class="muted">Last card: ${escapeHtml(top.name)}${infoButton(top.text, top.name)}</span>` : ""}
    </div>`;
  }

  private renderLog(): string {
    const lines = [...(this.state.log ?? [])].slice(-12).reverse();
    return `<details class="sc2-log"><summary>Game log</summary><ol>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ol></details>`;
  }

  private renderPrompt(myMove: boolean): string {
    const s = this.state;
    const mine = this.myShip();
    if (s.result?.pending) return `<p>The race is over!</p>`;
    if (this.busy() && !myMove) return `<p class="muted">Watch the board…</p>`;
    if (s.gamePhase === "rolloff") {
      const waiting = [...s.rolloffPending];
      if (myMove) return `<p><b>Roll to see who goes first.</b> Highest roll starts; ties roll again.</p>${artButton("rolloff", "roll_dice", "Roll dice")}`;
      return `<p>Waiting for ${escapeHtml(waiting.map((id) => this.name(id)).join(", "))} to roll…</p>`;
    }
    const pr = s.prompt;
    if (!pr.kind) return `<p class="muted">…</p>`;
    if (!mine || !myMove) return `<p>Waiting for <b>${escapeHtml(this.name(pr.playerId))}</b> ${waitingVerb(pr.kind)}…</p>`;
    const card = cardInfo(pr.card);
    const cardLine = card ? `<p class="sc2-prompt-card"><b>${escapeHtml(card.name)}:</b> ${escapeHtml(card.text)}</p>` : "";
    switch (pr.kind) {
      case "action":
        return `<p><b>Your turn.</b> Roll the dice or draw a card.</p>
          <div class="sc2-btns">
            ${artButton("roll", "roll_dice", "Roll dice")}
            ${artButton("draw", "draw_card", "Draw a card", s.deckEmpty)}
            ${this.afterburnerButton(mine)}
          </div>${this.freeAbilityButtons(mine)}`;
      case "roll":
        return `${cardLine}<p>Now roll the dice.</p><div class="sc2-btns">${artButton("roll", "roll_dice", "Roll dice")}${this.afterburnerButton(mine)}</div>`;
      case "choose_player": {
        const btns = [...pr.eligible]
          .map((id) => {
            const label =
              id === mine.id
                ? pr.destination
                  ? `Go myself to space ${pr.destination}`
                  : "Me"
                : pr.destination
                  ? `Send ${this.name(id)} to space ${pr.destination}`
                  : this.name(id);
            return `<button data-act="choose" data-target="${escapeAttr(id)}">${escapeHtml(label)} <span class="muted">(${escapeHtml(spaceLabel(this.ship(id)?.position ?? 0))})</span></button>`;
          })
          .join("");
        return `${cardLine}<p>Pick a player.</p><div class="sc2-btns col">${btns}</div>`;
      }
      case "choose_players": {
        const btns = [...pr.eligible]
          .map(
            (id) =>
              `<button data-act="toggle-pick" data-target="${escapeAttr(id)}" class="${this.picked.has(id) ? "picked" : ""}" aria-pressed="${this.picked.has(id)}">${this.picked.has(id) ? "✓ " : ""}${escapeHtml(id === mine.id ? "Me" : this.name(id))}</button>`,
          )
          .join("");
        return `${cardLine}<p>Pick ${pr.count} player${pr.count === 1 ? "" : "s"} to lose a turn (${this.picked.size}/${pr.count}).</p>
          <div class="sc2-btns">${btns}</div>
          <button class="primary" data-act="confirm-picks" ${this.picked.size === pr.count ? "" : "disabled"}>Confirm</button>`;
      }
      case "choose_option": {
        const label = (o: string) =>
          o === "spread" ? "3 players lose a turn" : o === "focus" ? "1 player loses 3 turns" : `Send ${this.name(pr.targetId)} to space ${o}`;
        return `${cardLine}<p>Choose one.</p><div class="sc2-btns col">${[...pr.options]
          .map((o) => `<button data-act="option" data-option="${escapeAttr(o)}">${escapeHtml(label(o))}</button>`)
          .join("")}</div>`;
      }
      case "reorder": {
        if (!this.peek) return `${cardLine}<p>Looking at the next cards…</p>`;
        const rows = this.peekOrder
          .map((pi, i) => {
            const c = cardInfo(this.peek!.peek[pi]!);
            return `<li><span class="sc2-peek-n">${i + 1}</span><img class="sc2-peek-art" src="${cardArt(this.peek!.peek[pi]!)}" alt="" width="56" height="48"><span class="sc2-peek-name">${escapeHtml(c?.name ?? "?")}${c ? infoButton(c.text, c.name) : ""}</span>
              <button class="sc2-ic" data-act="peek-up" data-index="${i}" ${i === 0 ? "disabled" : ""} aria-label="Move up">▲</button>
              <button class="sc2-ic" data-act="peek-down" data-index="${i}" ${i === this.peekOrder.length - 1 ? "disabled" : ""} aria-label="Move down">▼</button></li>`;
          })
          .join("");
        return `${cardLine}<p><b>Secret!</b> Only you see these. Put them in order: #1 is drawn next.</p>
          <ol class="sc2-peek">${rows}</ol><button class="primary" data-act="peek-done">Done, then roll</button>`;
      }
      case "shield":
        return `<p><b>${escapeHtml(this.threatText())}</b></p><p>Use your Shield Generator to block it, or keep it for later?</p>
          <div class="sc2-btns"><button class="primary" data-act="shield" data-answer="block">🛡️ Block it</button>
          <button data-act="shield" data-answer="keep">Keep my shield</button></div>`;
    }
    return "";
  }

  private threatText(): string {
    const pr = this.state.prompt;
    const by = pr.by ? this.name(pr.by) : "";
    const what = cardInfo(pr.card)?.name ?? (pr.ability ? SC2_ABILITY_INFO[pr.ability as SC2AbilityId]?.label : "");
    const src = by ? `${by}${what ? `'s ${what}` : ""}` : what || "Something";
    switch (pr.threat) {
      case "move":
        return `${src} will send you back ${Math.abs(pr.amount)} spaces!`;
      case "teleport":
        return `${src} will send you to ${spaceLabel(pr.amount)}!`;
      case "lose_turns":
        return `${src} will make you lose ${pr.amount} turn${pr.amount === 1 ? "" : "s"}!`;
      case "swap":
        return `${src} will swap places with you!`;
      case "black_hole":
        return `You're falling into a black hole!`;
      default:
        return `${src} is coming for you!`;
    }
  }

  private afterburnerButton(mine: SC2Ship): string {
    if (mine.ability !== "afterburner" || mine.abilityUses <= 0) return "";
    return `<button data-act="afterburner">🔥 Roll with Afterburner (${mine.abilityUses} left)</button>`;
  }

  private freeAbilityButtons(mine: SC2Ship): string {
    const ab = mine.ability as SC2AbilityId;
    if (!ab || SC2_ABILITY_INFO[ab]?.kind !== "free" || mine.abilityUses <= 0 || this.state.abilityUsed) return "";
    const info = SC2_ABILITY_INFO[ab];
    const head = `<p class="sc2-free">Free move: <b>${escapeHtml(info.label)}</b> (${mine.abilityUses} left)${infoButton(info.desc, info.label)}</p>`;
    if (ab === "emp_blast") return `${head}<button data-act="ability" data-ability="emp_blast">⚡ EMP Blast</button>`;
    const others = this.ships().filter((s) => s.id !== mine.id && s.position > 0 && s.position < 100);
    const targets =
      ab === "warp_swap" ? others.filter((s) => s.position > mine.position && s.position - mine.position <= SC2_WARP_SWAP_RANGE) : others;
    if (targets.length === 0) return `${head}<p class="muted">No ship in range right now.</p>`;
    const verb = ab === "warp_swap" ? "Swap with" : "Pull back";
    return `${head}<div class="sc2-btns">${targets
      .map((t) => `<button data-act="ability" data-ability="${ab}" data-target="${escapeAttr(t.id)}">${verb} ${escapeHtml(t.nickname)} <span class="muted">(${t.position})</span></button>`)
      .join("")}</div>`;
  }

  private updateCountdown(): void {
    const el = this.sideEl?.querySelector<HTMLElement>(".sc2-countdown");
    if (!el) return;
    const d = this.state.actionDeadline;
    const left = d > 0 && !this.busy() ? Math.ceil((d - Date.now()) / 1000) : 0;
    el.textContent = left > 0 ? `⏱ ${left}s` : "";
    el.classList.toggle("urgent", left > 0 && left <= 10);
  }

  // ---- end-of-game beat (guarded sibling host) -----------------------------

  private renderResult(): void {
    const r = this.state.result;
    // Let the final moves play out before the winner card covers the board.
    if (!r?.pending || this.busy()) {
      if (!r?.pending && this.resultHost.dataset.key) {
        this.resultHost.innerHTML = "";
        delete this.resultHost.dataset.key;
      }
      return;
    }
    const key = `${r.winner}|${r.reason}`;
    if (this.resultHost.dataset.key === key) return;
    this.resultHost.dataset.key = key;
    this.closeCard();
    const w = this.ship(r.winner);
    const why =
      r.reason === "finish"
        ? "crossed the finish line first!"
        : r.reason === "turn_limit"
          ? `was farthest along when the ${this.state.config.turnLimit} rounds ran out!`
          : "is the last ship flying!";
    const rows = [...r.standings]
      .map((id, i) => `<li><b>${i + 1}.</b> ${escapeHtml(this.name(id))} <span class="muted">${escapeHtml(spaceLabel(this.ship(id)?.position ?? 0))}</span></li>`)
      .join("");
    const seated = !!this.myShip();
    this.resultHost.innerHTML = `<div class="sc2-modal-backdrop">
      <div class="sc2-modal sc2-result" role="dialog" aria-label="Winner">
        <div class="sc2-result-title">${r.reason === "turn_limit" ? "TIME'S UP!" : "VICTORY!"}</div>
        ${w ? `<img class="sc2-crown" src="${ART}/ui/ui_crown.png" alt="" width="96" height="72"><svg viewBox="-40 -40 80 80" class="sc2-winship" aria-hidden="true">${shipSvg(w.shipDesign, w.colorScheme)}</svg>` : ""}
        <div class="sc2-result-name">${escapeHtml(w?.nickname ?? "Nobody")} wins!</div>
        <p>${escapeHtml(w?.nickname ?? "")} ${escapeHtml(why)}</p>
        <ol class="sc2-standings">${rows}</ol>
        ${seated ? `<button class="sc2-framebtn" data-act="continue">Continue</button>` : ""}
      </div></div>`;
  }
}

function waitingVerb(kind: string): string {
  switch (kind) {
    case "action":
      return "to roll or draw";
    case "roll":
      return "to roll";
    case "shield":
      return "to decide whether to use their Shield";
    case "reorder":
      return "to sort the next cards";
    default:
      return "to choose";
  }
}

function ordinal(n: number): string {
  return n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
}

/** A die face from the dice art: the first die gunmetal, the second purple (so two dice read apart). */
function dieHtml(face: number, index = 0, small = false): string {
  const f = Math.max(1, Math.min(6, face));
  const set = index === 1 ? "die_b_" : "die_";
  return `<img class="sc2-die${small ? " small" : ""}" src="${ART}/dice/${set}${f}.png" alt="${f}" width="64" height="64">`;
}
