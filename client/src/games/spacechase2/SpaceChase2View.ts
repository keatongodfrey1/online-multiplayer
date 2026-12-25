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
import { meLast } from "./picks.js";
import {
  type BaseState,
  SC2_ABILITY_INFO,
  SC2_CARD_INFO,
  SC2_CARD_KEY_BY_ID,
  SC2_SHIP_INFO,
  SC2_WARP_SWAP_RANGE,
  SC2_CUTSCENE_MS,
  SC2_SPEED_FACTOR,
  type SC2AbilityId,
  type SC2Event,
  SC2Msg,
  type SC2PeekPayload,
  type SC2Ship,
  type SC2ShipDesign,
  type SC2Speed,
  type SC2State,
  SC2_TUMBLE_SHARE,
  sc2CardMinMs,
  sc2CutsceneFor,
  sc2EventMs,
} from "@backbone/shared";
import type { GameView, GameViewContext } from "../../framework/GameView.js";
import { escapeAttr, escapeHtml } from "../../framework/dom.js";
import { infoButton, wireInfoButtons } from "../../framework/infoPopover.js";
import { flashToast, turnChime } from "../../framework/turnAlert.js";
import { cardTextHtml, headlineHtml } from "./cardFace.js";
import { type BannerName, bannerImg, cutsceneHtml, preloadScenes } from "./cutscene.js";
import { BoardFx, spriteHtml } from "./fx.js";
import { GameClock } from "./clock.js";
import { historyHtml } from "./history.js";
import { closeHowToPlay, openHowToPlay } from "./howToPlay.js";
import { ART, BAND_H, boardSvg, cardArt, PARALLAX, shipSvg } from "./boardSvg.js";
import { abilityIcon, colorOf, ordinal, spaceLabel } from "./labels.js";
import { icon } from "./menuButton.js";
import { pauseHtml } from "./pauseMenu.js";
import { placeSigns, type Sign, TAG_H, TAG_W, tagOffset } from "./signs.js";
import { askForSave, clearPausedRace, hookSaves } from "./saves.js";
import { closeSettings, isSettingsOpen, openSettings } from "./settings.js";
import { installAudioUnlock, play, wantMusic } from "./sfx.js";
import { type Curve, curveHeading, curvePoint, dockPoint, getTrack, linkCurve, type Pt, restPoint, WORLD_W } from "./track.js";

/** More than this many events waiting (a tab that fell far behind): jump to now. One long turn can reach the twenties. */
const BURST_SNAP = 40;
/** After sending a choice, ignore more taps until the server answers (or this long, if it never does). */
const LOCK_MS = 2000;
/** This many frames with nothing new to draw, and the board rests. */
const REST_AFTER = 20;
/** People who ask their device for less motion get fades instead of flying. */
const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

/** A small pixel-art icon (decorative: the words next to it carry the meaning). */
/** One of the artist's labeled buttons (the words are in the art, so they go in the aria-label too). */
function artButton(act: string, art: "roll_dice" | "draw_card", label: string, disabled = false): string {
  return `<button class="sc2-artbtn ${art}" data-act="${act}" aria-label="${label}" ${disabled ? "disabled" : ""}></button>`;
}

function cardInfo(id: number) {
  const key = SC2_CARD_KEY_BY_ID[id];
  return key ? SC2_CARD_INFO[key] : undefined;
}
/** Step a line of text down until it fits its box (card titles run from "6-7" to "Tidal Wave of Cosmic Dust"). */
function fitText(box: HTMLElement | null, el: HTMLElement | null, tall = false): void {
  if (!box || !el) return;
  el.style.fontSize = "";
  let px = parseFloat(getComputedStyle(el).fontSize);
  const over = () => (tall ? box.scrollHeight > box.clientHeight + 1 : el.offsetWidth > box.clientWidth);
  while (over() && px > 9) el.style.fontSize = `${(px -= 0.5)}px`;
}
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
  /** Its name tag, and where that sits relative to the ship. */
  tag: SVGGElement | null;
  tagAt: Pt;
}

/** What the panels show: the race as of the last event played, never ahead of the board. */
interface Seen {
  phase: string;
  round: number;
  current: string;
  deckCount: number;
  topDiscard: number;
  reshufflesUsed: number;
  ships: Map<string, { shield: boolean; spaceSuit: boolean; lostTurns: number; extraTurns: number; abilityUses: number }>;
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
  /** Effects over the ships, and on the ground under them. */
  private fx!: BoardFx;
  private groundFx!: BoardFx;
  private sceneHost!: HTMLElement;
  private cardHost!: HTMLElement;
  private resultHost!: HTMLElement;
  private pauseHost!: HTMLElement;
  private leaveRoom!: () => void;
  /** Someone only watching can't pause the race: the button opens the menu for them alone. */
  private menuOpen = false;
  /** The pause menu is asking "Leave the race?". */
  private leaving = false;
  /** Host: has this pause been saved on this device? ("" = not asked yet) */
  private kept: "" | "asked" | "yes" | "no" = "";
  /** What is open over the board (phones). */
  private panel: "" | "crew" | "history" = "";
  private clock = new GameClock();
  private seen: Seen = { phase: "", round: 0, current: "", deckCount: 0, topDiscard: 0, reshufflesUsed: 0, ships: new Map() };
  /** The newest event that has played: the history shows nothing later. */
  private playedSeq = 0;
  /** Looking around the board instead of following the race: a height, or a ship to keep in view. */
  private look: { y: number } | { ship: string } | null = null;
  private drag: { id: number; y: number; cam: number; moved: boolean } | null = null;
  private signs: Sign[] = [];
  private tagSpots = new Map<number, Pt>();
  /** A choice is on its way to the server. */
  private lock: { seq: number; until: number } | null = null;
  /** The turn whose YOUR TURN banner has been shown. */
  private announced = 0;
  /** Just reconnected: show now, don't replay what was missed. */
  private catchUp = false;
  /** This player has moved on from the winner's screen. */
  private continued = false;
  /** Last markup put into each part of the panel, so nothing is rebuilt under a finger or a focus ring. */
  private painted = new WeakMap<Element, string>();
  private pressed = false;
  private unbinds: (() => void)[] = [];
  private tick?: ReturnType<typeof setInterval>;
  /** The next frame to draw (0 = nothing is moving, so the board rests: see frame()). */
  private raf = 0;
  /** Frames in a row that changed nothing. */
  private still = 0;
  private resized?: ResizeObserver;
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
  private reordering = false;
  private picked = new Set<string>();
  private banner = "";
  private bannerLive = false;
  private lastDice: { who: string; dice: number[]; total: number } | null = null;
  private card: { seq: number; mine: boolean; due: number; earliest: number; end: () => void } | null = null;
  /** The ship whose last roll used Afterburner: its next move leaves a fire trail. */
  private burning = "";

  private get state(): SC2State {
    return this.room.state as unknown as SC2State;
  }

  // ---- lifecycle -----------------------------------------------------------

  mount(root: HTMLElement, room: Room<any, BaseState>, ctx: GameViewContext): void {
    this.root = root;
    this.room = room;
    this.me = ctx.mySessionId;
    this.leaveRoom = () => ctx.leave();
    root.innerHTML = `<div class="sc2">
        <div class="sc2-main">
          <div class="sc2-stage">
            <div class="sc2-banner" aria-live="polite"></div>
            <div class="sc2-topbtns"><button class="sc2-ic" data-act="settings" aria-label="Settings">${icon("icon_settings", 32)}</button><button class="sc2-ic" data-act="pause" aria-label="Pause">${icon("icon_pause", 32)}</button></div>
            <svg class="sc2-svg" xmlns="http://www.w3.org/2000/svg" role="img" aria-label="Race track"><g class="sc2-world"></g><g class="sc2-ground"></g><g class="sc2-ships"></g><g class="sc2-fx"></g></svg>
            <div class="sc2-rail" aria-hidden="true"></div>
            <div class="sc2-dicetray" hidden></div>
            <button class="sc2-framebtn sc2-lookback" data-act="follow" hidden>Back to the race</button>
            <div class="sc2-rolloff" hidden></div>
          </div>
        </div>
        <div class="sc2-side">
          <div class="sc2-prompt"><div class="sc2-prompt-body"></div><div class="sc2-countdown"></div></div>
          <div class="sc2-quick"><div class="sc2-lastroll"></div><button class="sc2-framebtn" data-act="history">History</button><button class="sc2-framebtn" data-act="crew">Crew</button></div>
          <div class="sc2-strip"></div>
          <div class="sc2-details">
            <div class="sc2-crew"></div>
            <div class="sc2-table"><div class="sc2-lastroll"></div><div class="sc2-deck"></div></div>
            <div class="sc2-history" role="region" aria-label="History" tabindex="0"></div>
            <button class="sc2-framebtn sc2-panelback" data-act="close-panel">Back to the race</button>
          </div>
        </div>
      </div><div class="sc2-scene-host"></div><div class="sc2-card-host"></div><div class="sc2-result-host"></div><div class="sc2-pause-host"></div>`;
    closeHowToPlay();
    this.stageEl = root.querySelector<HTMLElement>(".sc2-stage")!;
    this.sideEl = root.querySelector<HTMLElement>(".sc2-side")!;
    this.svg = root.querySelector<SVGSVGElement>(".sc2-svg")!;
    this.shipLayer = root.querySelector<SVGGElement>(".sc2-ships")!;
    this.fxLayer = root.querySelector<SVGGElement>(".sc2-fx")!;
    this.fx = new BoardFx(this.fxLayer, () => this.clock.now());
    this.groundFx = new BoardFx(root.querySelector<SVGGElement>(".sc2-ground")!, () => this.clock.now());
    this.sceneHost = root.querySelector<HTMLElement>(".sc2-scene-host")!;
    this.cardHost = root.querySelector<HTMLElement>(".sc2-card-host")!;
    this.resultHost = root.querySelector<HTMLElement>(".sc2-result-host")!;
    this.pauseHost = root.querySelector<HTMLElement>(".sc2-pause-host")!;
    for (const el of [this.sideEl, this.cardHost, this.resultHost, this.stageEl, this.pauseHost]) el.addEventListener("click", this.onClick);
    document.addEventListener("keydown", this.onKey);
    this.svg.addEventListener("pointerdown", this.onDragStart);
    this.svg.addEventListener("pointermove", this.onDragMove);
    for (const t of ["pointerup", "pointercancel"] as const) this.svg.addEventListener(t, this.onDragEnd);
    this.svg.addEventListener("wheel", this.onWheel, { passive: false });
    this.sideEl.addEventListener("pointerdown", this.onPress);
    for (const t of ["pointerup", "pointercancel"] as const) document.addEventListener(t, this.onRelease);

    // Prime on the newest event so a refresh never replays history; show ships where they are.
    this.lastSeq = this.maxSeq();
    this.snapToState();
    const last = [...(this.state.history ?? [])].reverse().find((h) => h.type === "DICE" && h.detail !== "tiebreak");
    if (last) this.lastDice = { who: last.player, dice: [...last.dice], total: last.amount };

    this.room.onStateChange(this.onState);
    this.room.onReconnect(this.onReconnect);
    this.unbinds.push(
      this.room.onMessage(SC2Msg.PEEK, (p: SC2PeekPayload) => {
        this.peek = p;
        this.peekOrder = p.peek.map((_, i) => i);
        this.renderSide();
      }),
    );
    hookSaves(room, (kind, ok) => {
      if (kind === "paused") {
        this.kept = ok ? "yes" : "no";
        this.renderPause();
      } else flashToast(this.root, ok ? "Game saved!" : "Not saved: this device has no room for it.");
    });
    document.addEventListener("visibilitychange", this.onVisibility);
    installAudioUnlock();
    wantMusic(true);
    preloadScenes();
    this.tick = setInterval(() => this.updateCountdown(), 500);
    this.resized = new ResizeObserver(() => this.wake());
    this.resized.observe(this.svg);
    this.wake();
    this.renderAll();
    this.keepPausedRace();
  }

  unmount(): void {
    this.destroyed = true;
    this.epoch++;
    this.room?.onStateChange.remove(this.onState);
    this.room?.onReconnect.remove(this.onReconnect);
    for (const t of ["pointerup", "pointercancel"] as const) document.removeEventListener(t, this.onRelease);
    for (const u of this.unbinds) u();
    this.unbinds = [];
    if (this.tick) clearInterval(this.tick);
    cancelAnimationFrame(this.raf);
    this.resized?.disconnect();
    document.removeEventListener("visibilitychange", this.onVisibility);
    wantMusic(false);
    closeHowToPlay();
    closeSettings();
    document.removeEventListener("keydown", this.onKey);
    for (const el of [this.sideEl, this.cardHost, this.resultHost, this.stageEl, this.pauseHost]) el?.removeEventListener("click", this.onClick);
  }

  private onReconnect = (): void => {
    this.catchUp = true;
  };

  private onState = (): void => {
    this.wake();
    this.clock.setPaused(this.state.pausedBy !== "");
    this.root.classList.toggle("sc2-paused", this.state.pausedBy !== "");
    this.ensureBoard();
    this.syncShipSprites();
    const fresh = [...(this.state.events ?? [])].filter((e) => e.seq > this.lastSeq);
    if (fresh.length) {
      this.lastSeq = fresh[fresh.length - 1]!.seq;
      if (this.catchUp || fresh.length + this.queue.length > BURST_SNAP || document.hidden) this.snapToState();
      else {
        this.queue.push(...fresh);
        void this.runQueue();
      }
    }
    this.catchUp = false;
    this.keepPausedRace();
    // The drawer has read the card: nobody waits any longer (but everyone gets a moment with it).
    const c = this.card;
    if (c && !c.mine && this.state.cardOkSeq >= c.seq) {
      c.seq = Infinity;
      c.due = Math.min(c.due, Math.max(this.clock.now(), c.earliest));
      void this.clock.sleep(c.due - this.clock.now()).then(c.end);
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
    this.signs = placeSigns([...this.state.tubes], [...this.state.holes]);
    this.tagSpots.clear();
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
        sp = { x: p.x, y: p.y, angle: 0, scale: 1, opacity: 1, el, rot: el, tag: null, tagAt: { x: 0, y: 48 } };
        this.sprites.set(s.id, sp);
        this.shipLayer.appendChild(el);
      }
      if (sp.el.dataset.key !== key) {
        sp.el.dataset.key = key;
        const c = colorOf(s.colorScheme);
        const me = s.sessionId === this.me;
        sp.el.innerHTML = `<g class="sc2-rot">${shipSvg(s.shipDesign, s.colorScheme)}</g>
          <g class="sc2-tag${me ? " me" : ""}"><rect x="${-TAG_W / 2}" y="${-TAG_H / 2}" width="${TAG_W}" height="${TAG_H}" fill="#10101A" stroke="${c.primary}" stroke-width="3"/><text y="9" text-anchor="middle">${escapeHtml(s.nickname.slice(0, 10))}</text></g>`;
        sp.rot = sp.el.querySelector<SVGGElement>(".sc2-rot")!;
        sp.tag = sp.el.querySelector<SVGGElement>(".sc2-tag");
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
    this.burning = "";
    this.hideDice();
    this.closeCard();
    this.sceneHost.innerHTML = "";
    this.stageEl.classList.remove("shake");
    this.root.querySelectorAll(".sc2-bigbanner").forEach((b) => b.remove());
    this.fx.clear();
    this.groundFx.clear();
    this.ensureBoard();
    this.syncShipSprites();
    for (const s of this.ships()) this.shown.set(s.id, s.position);
    this.placeAtRest();
    for (const sp of this.sprites.values()) this.easeTag(sp, 1);
    this.playedSeq = this.lastSeq;
    this.takeSeen();
    this.banner = "";
    this.bannerLive = false;
  }

  /** The panels catch up with the real state (only when nothing is waiting to be shown). */
  private takeSeen(): void {
    const s = this.state;
    this.seen = {
      phase: s.gamePhase,
      round: s.round,
      current: s.currentPlayer,
      deckCount: s.deckCount,
      topDiscard: s.topDiscard,
      reshufflesUsed: s.reshufflesUsed,
      ships: new Map(
        this.ships().map((p) => [p.id, { shield: p.shield, spaceSuit: p.spaceSuit, lostTurns: p.lostTurns, extraTurns: p.extraTurns, abilityUses: p.abilityUses }]),
      ),
    };
  }

  /** An event has played: the panels may now show what it did. */
  private see(e: SC2Event): void {
    this.playedSeq = Math.max(this.playedSeq, e.seq);
    const seen = this.seen;
    const p = seen.ships.get(e.player);
    switch (e.type) {
      case "TURN_ORDER":
        seen.phase = "playing";
        break;
      case "ROUND_START":
        seen.round = e.amount;
        break;
      case "TURN_START":
        seen.current = e.player;
        if (p && e.detail === "extra") p.extraTurns = Math.max(0, p.extraTurns - 1);
        break;
      case "TURN_SKIPPED":
        seen.current = e.player;
        if (p) p.lostTurns = e.amount;
        break;
      case "CARD_DRAWN":
        seen.deckCount = Math.max(0, seen.deckCount - 1);
        seen.topDiscard = e.card;
        break;
      case "CARD_KEPT":
        if (p && SC2_CARD_KEY_BY_ID[e.card] === "shield_generator") p.shield = true;
        else if (p) p.spaceSuit = true;
        break;
      case "SUIT_DOUBLED":
        if (p) p.spaceSuit = false;
        break;
      case "BLOCK":
        if (p) p.shield = false;
        break;
      case "LOSE_TURNS":
        if (p) p.lostTurns += e.amount;
        break;
      case "EXTRA_TURNS":
        if (p) p.extraTurns += e.amount;
        break;
      case "ABILITY":
        if (p) p.abilityUses = e.amount;
        break;
      case "DECK_RESHUFFLED":
        seen.deckCount = e.amount;
        seen.topDiscard = 0;
        seen.reshufflesUsed++;
        break;
    }
  }

  /** Slide a ship's name tag to the clear side of its space. */
  private easeTag(sp: Sprite, k = 0.2): void {
    const id = [...this.sprites].find(([, v]) => v === sp)?.[0] ?? "";
    const space = this.shown.get(id) ?? 0;
    let at = space <= 0 ? tagOffset(0, [], [...this.sprites.keys()].indexOf(id)) : this.tagSpots.get(space);
    if (!at) this.tagSpots.set(space, (at = tagOffset(space, this.signs)));
    // Ships sharing a space (after a swap, or at the finish) stack their tags.
    const same = space > 0 ? [...this.shown].filter(([, n]) => n === space).map(([i]) => i).sort() : [id];
    const y = at.y + Math.max(0, same.indexOf(id)) * (TAG_H + 4);
    if (Math.abs(at.x - sp.tagAt.x) + Math.abs(y - sp.tagAt.y) < 0.05 && sp.tag?.hasAttribute("transform")) return; // settled
    sp.tagAt.x += (at.x - sp.tagAt.x) * k;
    sp.tagAt.y += (y - sp.tagAt.y) * k;
    if (sp.tag) this.put(sp.tag, "transform", `translate(${sp.tagAt.x.toFixed(1)} ${sp.tagAt.y.toFixed(1)})`);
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

  /** Something may move: start drawing again if the board was resting. */
  private wake(): void {
    this.still = 0;
    if (!this.raf && !this.destroyed) this.raf = requestAnimationFrame(this.frame);
  }

  /** Write an attribute only if it changed (and so keep drawing). */
  private put(el: Element, name: string, value: string): void {
    if (el.getAttribute(name) === value) return;
    el.setAttribute(name, value);
    this.still = 0;
  }

  /**
   * One frame: draw sprites, move the camera, update the progress rail. It runs
   * while anything is moving, then rests (waiting for a choice, or paused) until
   * wake(), so an idle game doesn't drain the battery.
   */
  private frame = (): void => {
    this.raf = 0;
    if (this.destroyed) return;
    this.still++;
    for (const sp of this.sprites.values()) {
      this.easeTag(sp);
      this.put(sp.el, "transform", `translate(${sp.x.toFixed(1)} ${sp.y.toFixed(1)}) scale(${sp.scale.toFixed(3)})`);
      this.put(sp.el, "opacity", sp.opacity.toFixed(2));
      this.put(sp.rot, "transform", `rotate(${((sp.angle * 180) / Math.PI).toFixed(1)})`);
    }
    this.fx.update();
    this.groundFx.update();
    this.paintCardTimer();
    this.moveCamera();
    this.paintRail();
    const playing = (this.busy() || this.fx.playing || this.groundFx.playing) && this.state.pausedBy === "";
    if (playing || this.drag || this.still < REST_AFTER) this.raf = requestAnimationFrame(this.frame);
  };

  private moveCamera(): void {
    const rect = this.svg.getBoundingClientRect();
    if (rect.width < 10) return;
    const t = getTrack();
    const viewH = (WORLD_W * rect.height) / rect.width;
    const look = this.look;
    const focus =
      (look && "ship" in look ? this.sprites.get(look.ship) : undefined) ??
      this.sprites.get(this.focusId) ??
      this.sprites.get(this.seen.current) ??
      this.sprites.get(this.myShip()?.id ?? "") ??
      [...this.sprites.values()][0];
    const fy = focus ? focus.y : t.height;
    const target = Math.min(t.height - viewH, Math.max(0, look && "y" in look ? look.y : fy - viewH * 0.55));
    if (look && "y" in look) look.y = target; // stop at the ends of the board
    this.camY = this.camY < 0 || this.drag ? target : this.camY + (target - this.camY) * (look && "y" in look ? 0.35 : 0.08);
    const back = this.stageEl.querySelector<HTMLElement>(".sc2-lookback")!;
    if (back.hidden === !!look) back.hidden = !look;
    this.put(this.svg, "viewBox", `0 ${this.camY.toFixed(1)} ${WORLD_W} ${viewH.toFixed(1)}`);
    // Parallax: the nebula and debris layers drift against the camera for depth.
    const mid = this.svg.querySelector(".sc2-bg-mid");
    const near = this.svg.querySelector(".sc2-bg-near");
    if (mid) this.put(mid, "transform", `translate(0 ${(this.camY * PARALLAX.mid).toFixed(1)})`);
    if (near) this.put(near, "transform", `translate(0 ${(this.camY * PARALLAX.near).toFixed(1)})`);
    this.showBands(this.camY, this.camY + viewH);
    this.placeTurnArrow();
  }

  // ---- looking around ------------------------------------------------------

  /** World units per screen pixel. */
  private zoom(): number {
    return WORLD_W / Math.max(1, this.svg.getBoundingClientRect().width);
  }
  private onDragStart = (ev: PointerEvent): void => {
    if (ev.button !== 0 || this.drag) return;
    this.drag = { id: ev.pointerId, y: ev.clientY, cam: this.camY, moved: false };
  };
  private onDragMove = (ev: PointerEvent): void => {
    const d = this.drag;
    if (!d || ev.pointerId !== d.id) return;
    if (!ev.buttons) return this.onDragEnd(ev); // let go over something else (a card opened on top)
    const dy = ev.clientY - d.y;
    if (!d.moved && Math.abs(dy) < 6) return;
    if (!d.moved) {
      d.moved = true;
      this.svg.setPointerCapture(ev.pointerId);
      this.svg.classList.add("dragging");
    }
    this.look = { y: d.cam - dy * this.zoom() };
    this.wake();
  };
  private onDragEnd = (ev: PointerEvent): void => {
    if (ev.pointerId !== this.drag?.id) return;
    this.drag = null;
    this.svg.classList.remove("dragging");
  };
  private onWheel = (ev: WheelEvent): void => {
    ev.preventDefault();
    const from = this.look && "y" in this.look ? this.look.y : this.camY;
    this.look = { y: from + ev.deltaY * (ev.deltaMode === 1 ? 30 : 1) * this.zoom() };
    this.wake();
  };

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
    // Light only runs through the tubes in view: a moving picture off screen still costs battery.
    for (const f of this.svg.querySelectorAll<SVGElement>(".sc2-tube-flow")) {
      const near = Number(f.dataset.bottom) >= from * BAND_H && Number(f.dataset.top) <= (to + 1) * BAND_H;
      f.style.display = near ? "" : "none";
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
    const sp = this.sprites.get(this.seen.current);
    const show = !!sp && !this.busy() && this.state.gamePhase === "playing" && !this.state.result?.pending;
    this.put(arrow, "visibility", show ? "visible" : "hidden");
    if (sp) this.put(arrow, "transform", `translate(${sp.x.toFixed(1)} ${(sp.y - 46).toFixed(1)})`);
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
      if (dot.dataset.color !== s.colorScheme) {
        dot.dataset.color = s.colorScheme;
        dot.style.background = c.primary;
        dot.style.borderColor = c.sub;
      }
      // The bar's open channel runs from 5% to 95% of the art (metal caps at both ends).
      const at = `${(5 + (this.shown.get(s.id) ?? s.position) * 0.9).toFixed(1)}%`;
      if (dot.dataset.at !== at) {
        dot.dataset.at = at;
        dot.style.bottom = at;
      }
      const turn = s.id === this.seen.current;
      if (dot.classList.contains("turn") !== turn) dot.classList.toggle("turn", turn);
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
      if (epoch !== this.epoch || this.destroyed) return;
      this.see(e);
      this.current = null;
      this.renderAll();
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
    const stale = () => epoch !== this.epoch || this.destroyed;
    const dice = e.type === "DICE" || e.type === "ROLLOFF_ROLL";
    if (e.type === "TURN_START" || e.type === "ROUND_START") {
      this.see(e); // whose turn it is comes before what they do
      this.renderAll();
    }
    // A roll is only named once the dice have landed.
    if (dice) this.setBanner(`${this.name(e.player)} rolls…`);
    else if (!(e.type === "TURN_START" && e.detail === "normal")) this.setBanner(e.text);
    const sleep = (ms: number) => this.clock.sleep(ms);
    const scene = sc2CutsceneFor(e, this.speed());
    const sceneMs = scene ? SC2_CUTSCENE_MS * (SC2_SPEED_FACTOR[this.speed() as SC2Speed] ?? 1) : 0;
    const budget = sc2EventMs(e, this.speed()) - sceneMs;
    if (scene) {
      const cast = [e.player, e.type === "SWAP" ? e.target : ""].map((id) => this.ship(id)).filter((s) => !!s);
      play(scene === "back_to_start" ? "crash" : scene === "black_hole" ? "hole" : scene === "boost_tube" ? "tube" : scene === "ship_down" ? "bad" : scene === "emp_blast" ? "zap" : "warp");
      this.sceneHost.innerHTML = cutsceneHtml(scene, cast.map((s) => shipSvg(s.shipDesign, s.colorScheme)), e.text, sceneMs);
      await sleep(sceneMs);
      if (stale()) return;
      this.sceneHost.innerHTML = "";
    } else {
      const art = bannerFor(e);
      if (art) this.bigBanner(art, budget);
    }
    switch (e.type) {
      case "DICE":
      case "ROLLOFF_ROLL":
        if (e.type === "DICE") this.focusId = e.player;
        play("dice");
        await this.rollDice(e, budget, stale);
        this.burning = e.type === "DICE" && e.dice.length === 3 ? e.player : "";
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
        this.fxAt(e.player, "fx_shield_bubble_4f", 150, budget, 480);
        await sleep(budget);
        break;
      case "LOSE_TURNS":
      case "TURN_SKIPPED":
        play("bad");
        this.focusId = e.player;
        this.fxAt(e.player, e.type === "LOSE_TURNS" ? "fx_sparks_4f" : "fx_smoke_6f", 120, Math.min(budget, 1000));
        await sleep(budget);
        break;
      case "EXTRA_TURNS":
      case "DOUBLES":
        play("good");
        await sleep(budget);
        break;
      case "ABILITY":
        play(e.detail === "emp_blast" ? "zap" : e.detail === "warp_swap" ? "warp" : "zap");
        if (e.detail === "emp_blast") this.fxAt(e.player, "fx_emp_wave_8f", 900, Math.min(budget, 1100));
        await sleep(budget);
        break;
      case "GAME_OVER":
        play("win");
        await sleep(budget);
        break;
      default:
        await sleep(budget);
    }
  }

  /** One of the artist's big title banners, slammed onto the board for a moment. */
  private bigBanner(name: BannerName, ms: number, onPage = false): void {
    // On the page instead when the board is scrolled away (phones).
    const box = this.stageEl.getBoundingClientRect();
    const host = onPage || box.top + box.height * 0.32 < 60 ? this.root : this.stageEl;
    host.querySelector(".sc2-bigbanner")?.remove();
    const el = document.createElement("div");
    el.className = "sc2-bigbanner";
    el.style.setProperty("--ms", `${Math.max(500, ms)}ms`);
    el.setAttribute("aria-hidden", "true"); // the status line says it in words
    el.innerHTML = bannerImg(name);
    host.appendChild(el);
    void this.clock.sleep(Math.max(500, ms)).then(() => el.remove());
  }

  /** Play an effect strip centered on a ship, following it. */
  private fxAt(id: string, name: Parameters<BoardFx["spawn"]>[0], size: number, ms: number, loop?: number): () => void {
    const sp = this.sprites.get(id);
    return sp ? this.fx.spawn(name, sp, { size, ms, loop }) : () => {};
  }

  private setBanner(text: string): void {
    this.banner = text;
    this.bannerLive = true;
    this.paintBanner();
  }

  /** Run fn(u) for u from 0 to 1 over ms (stops early on a snap). */
  private tween(ms: number, stale: () => boolean, fn: (u: number) => void): Promise<void> {
    return new Promise((resolve) => {
      const t0 = this.clock.now();
      const step = () => {
        if (stale()) return resolve();
        const u = Math.min(1, (this.clock.now() - t0) / Math.max(1, ms));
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
    if (calm()) {
      await this.tween(budget / 2, stale, (u) => (sp.opacity = 1 - u));
      done();
      return this.tween(budget / 2, stale, (u) => (sp.opacity = u));
    }
    if (reason === "tube" || reason === "black_hole" || reason === "black_hole_surfer") {
      const curve = linkCurve(from, to, reason === "tube" ? "tube" : "hole");
      if (reason === "tube") {
        play("tube");
        const end = this.fxAt(e.player, "fx_tube_slide_4f", 130, budget, 260);
        await this.tween(budget, stale, (u) => this.alongCurve(sp, curve, easeInOut(u), 0.85));
        end();
        if (!stale()) this.fx.spawn("fx_warp_flash_6f", { x: sp.x, y: sp.y }, { size: 170, ms: 420 });
      } else {
        play("hole");
        const spin = budget * 0.4;
        const a0 = sp.angle;
        if (reason === "black_hole_surfer") this.fxAt(e.player, "fx_surfer_shield_4f", 130, budget, 320);
        else this.groundFx.spawn("fx_blackhole_pull_8f", { x: sp.x, y: sp.y }, { size: 190, ms: spin * 1.3, loop: 520 });
        await this.tween(spin, stale, (u) => {
          sp.angle = a0 + u * Math.PI * 5;
          sp.scale = 1 - u * 0.6;
        });
        await this.tween(budget - spin, stale, (u) => this.alongCurve(sp, curve, easeInOut(u), 0.4 + u * 0.6));
        if (!stale()) this.dust(sp);
      }
      return done();
    }
    if (reason === "teleport") {
      play("warp");
      this.fx.spawn("fx_warp_flash_6f", { x: sp.x, y: sp.y }, { size: 190, ms: budget / 2 });
      await this.tween(budget / 2, stale, (u) => {
        sp.scale = 1 - u;
        sp.opacity = 1 - u;
      });
      this.shown.set(e.player, to);
      const p = to <= 0 ? this.homePad(e.player) : t.pads[Math.min(100, to)]!;
      sp.x = p.x;
      sp.y = p.y;
      if (!stale()) this.fx.spawn("fx_warp_flash_6f", { x: p.x, y: p.y }, { size: 190, ms: budget / 2 });
      await this.tween(budget / 2, stale, (u) => {
        sp.scale = u;
        sp.opacity = u;
      });
      return done();
    }
    // Hop space by space (dice, cards, tube rider, tractor beam).
    const hops = Math.abs(to - from);
    if (hops === 0) {
      await this.clock.sleep(budget);
      return done();
    }
    if (reason === "tractor_beam") {
      play("zap");
      this.beam(e.target, sp, budget);
    }
    const dir = to > from ? 1 : -1;
    const per = Math.max(30, (budget - 150) / hops);
    const at = (n: number): Pt => (n <= 0 ? this.homePad(e.player) : t.pads[Math.min(100, n)]!);
    // A ring on the pad it's headed for, and fire behind it if Afterburner was lit.
    const endMarker = this.groundFx.spawn("fx_landing_marker_4f", at(to), { size: 104, ms: budget, loop: 480 });
    const endFire = this.burning === e.player ? this.groundFx.spawn("fx_afterburner_6f", sp, { size: 56, ms: budget, loop: 420, behind: 62 }) : () => {};
    this.burning = "";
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
    endMarker();
    endFire();
    if (!stale()) this.dust(sp);
    await this.clock.sleep(150);
    done();
  }

  private dust(at: Pt): void {
    this.groundFx.spawn("fx_landing_dust_4f", { x: at.x, y: at.y + 14 }, { size: 130, ms: 380 });
  }

  /** The Tractor Beam, from the ship pulling (or from off screen, if it's far away) to its target. */
  private beam(by: string, target: Sprite, ms: number): void {
    const from = this.sprites.get(by);
    const dx = from ? from.x - target.x : 0;
    const dy = from ? from.y - target.y : -400;
    const dist = Math.max(1, Math.hypot(dx, dy));
    const len = Math.min(600, Math.max(120, dist));
    const mid = { x: target.x + (dx / dist) * (len / 2), y: target.y + (dy / dist) * (len / 2) };
    this.fx.spawn("fx_tractor_beam_6f", mid, { size: 70, height: len, ms: Math.min(ms, 900), loop: 450, angle: Math.atan2(dx, -dy) });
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
    // The scene (if there was one) already made the noise.
    if (this.speed() === "turbo") play("crash");
    if (calm()) {
      await this.tween(budget / 2, stale, (u) => (sp.opacity = 1 - u));
      this.shown.set(id, 0);
      this.placeAtRest();
      return this.tween(budget / 2, stale, (u) => (sp.opacity = u));
    }
    this.stageEl.classList.add("shake");
    this.fx.spawn("fx_explosion_8f", { x: sp.x, y: sp.y }, { size: 260, ms: 700 });
    this.groundFx.spawn("fx_smoke_6f", { x: sp.x, y: sp.y - 20 }, { size: 150, ms: 1100 });
    await this.clock.sleep(budget * 0.35);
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
    this.stageEl.classList.remove("shake");
    this.shown.set(id, 0);
    this.placeAtRest();
  }

  private async animateSwap(a: string, b: string, aFrom: number, bFrom: number, budget: number, stale: () => boolean): Promise<void> {
    const sa = this.sprites.get(a);
    const sb = this.sprites.get(b);
    if (!sa || !sb) return;
    play("warp");
    this.focusId = a;
    for (const s of [sa, sb]) this.fx.spawn("fx_warp_swap_6f", { x: s.x, y: s.y }, { size: 210, ms: budget });
    const fade = (u: number) => {
      for (const s of [sa, sb]) {
        s.opacity = u;
        if (!calm()) s.scale = u;
      }
    };
    await this.tween(budget / 2, stale, (u) => fade(1 - u));
    this.shown.set(a, bFrom);
    this.shown.set(b, aFrom);
    this.placeAtRest();
    await this.tween(budget / 2, stale, (u) => fade(u));
    this.placeAtRest();
  }

  // ---- dice tray -----------------------------------------------------------

  /** Big dice in the middle of the board: tumble, land, then hold with the sum. */
  private async rollDice(e: SC2Event, budget: number, stale: () => boolean): Promise<void> {
    const tray = this.stageEl.querySelector<HTMLElement>(".sc2-dicetray")!;
    const final = [...e.dice];
    const who = escapeHtml(this.name(e.player));
    tray.hidden = false;
    const tumble = budget * SC2_TUMBLE_SHARE;
    // Holds the panel at its widest, so it doesn't jump when the total appears.
    const room = `<div class="sc2-dicewho sc2-diceroom" aria-hidden="true">${who}: 88 + 12 = Finish!</div>`;
    // Each die plays the tumble strip (a little out of step), then lands on its face.
    tray.innerHTML = `<div class="sc2-dicerow">${final.map((_, i) => `<span class="sc2-dieroll" style="animation-delay:-${i * 110}ms" aria-hidden="true"></span>`).join("")}<span class="sc2-dicetotal" aria-hidden="true"></span></div><div class="sc2-dicewho">${who} rolls…</div>${room}`;
    await this.clock.sleep(tumble);
    if (stale()) return this.hideDice();
    const from = this.shown.get(e.player) ?? 0;
    const to = from + e.amount;
    // An ordinary roll says where it leads: "20 + 5 = 25".
    const sum = e.detail === "move" ? `${who}: ${from <= 0 ? `Start to ${to}` : `${from} + ${e.amount} = ${to >= 100 ? "Finish!" : to}`}` : who;
    tray.innerHTML = `<div class="sc2-dicerow landed">${final.map((d, i) => dieHtml(d, i)).join("")}<span class="sc2-dicetotal">${e.amount}</span></div><div class="sc2-dicewho">${sum}</div>${room}`;
    this.setBanner(e.text);
    // Now (dice landed) the panels may name the result too.
    this.see(e);
    this.lastDice = { who: e.player, dice: final, total: e.amount };
    this.renderAll();
    await this.clock.sleep(budget - tumble);
    this.hideDice();
  }

  private hideDice(): void {
    const tray = this.stageEl?.querySelector<HTMLElement>(".sc2-dicetray");
    if (tray) tray.hidden = true;
  }

  // ---- card reveal ---------------------------------------------------------

  private async showCard(e: SC2Event, budget: number): Promise<void> {
    const info = cardInfo(e.card);
    if (!info) return this.clock.sleep(budget);
    const mine = e.player === this.myShip()?.id;
    play("card");
    const key = SC2_CARD_KEY_BY_ID[e.card]!;
    this.cardHost.innerHTML = `<div class="sc2-modal-backdrop sc2-cardstage">
      <div class="sc2-card-who">${escapeHtml(this.name(e.player))} drew</div>
      <div class="sc2-card3d" role="dialog" aria-label="${escapeAttr(info.name)}">
        ${spriteHtml("fx_card_glow_6f", { ms: 800, cls: "sc2-cardglow" })}
        <div class="sc2-card-inner">
          <div class="sc2-card-back"></div>
          <div class="sc2-card-front">
            <img class="sc2-card-art" src="${cardArt(e.card)}" alt="">
            <div class="sc2-card-name"><span class="sc2-chrome">${escapeHtml(info.name)}</span></div>
            <div class="sc2-card-text"><div class="sc2-heads" aria-hidden="true">${headlineHtml(key)}</div><p>${cardTextHtml(info.text)}</p></div>
          </div>
        </div>
      </div>
      <div class="sc2-card-foot">${mine ? `<button class="sc2-framebtn" data-act="card-ok">OK</button>` : e.amount > 0 ? `<span>${escapeHtml(this.name(e.player))} is reading…</span>` : ""}
        ${e.amount > 0 ? `<span class="sc2-card-left" aria-hidden="true"></span>` : ""}</div>
    </div>`;
    this.fitCard();
    void document.fonts?.ready.then(() => this.fitCard());
    // A person reads it at their own pace, for a short while; everyone else waits with them.
    const wait = this.clock.wait(budget);
    const now = this.clock.now();
    const read = !mine && this.state.cardOkSeq >= e.seq;
    this.card = { seq: e.seq, mine, due: now + budget, earliest: now + sc2CardMinMs(this.speed()), end: wait.end };
    if (read) void this.clock.sleep(sc2CardMinMs(this.speed())).then(wait.end);
    await wait.over;
    this.closeCard();
  }

  /** The seconds left on a card someone is reading. */
  private paintCardTimer(): void {
    const el = this.card && this.cardHost.querySelector<HTMLElement>(".sc2-card-left");
    if (!el) return;
    const text = String(Math.max(0, Math.ceil((this.card!.due - this.clock.now()) / 1000)));
    if (el.textContent !== text) el.textContent = text;
  }

  /** Size the title, the big result and the rule to the frame's windows. */
  private fitCard(): void {
    const q = (sel: string) => this.cardHost.querySelector<HTMLElement>(sel);
    fitText(q(".sc2-card-name"), q(".sc2-card-name span"));
    fitText(q(".sc2-card-text"), q(".sc2-heads"));
    fitText(q(".sc2-card-text"), q(".sc2-card-text p"), true);
  }

  private closeCard(): void {
    if (this.cardHost) this.cardHost.innerHTML = "";
    const card = this.card;
    this.card = null;
    card?.end();
  }

  // ---- input ---------------------------------------------------------------

  private onClick = (ev: Event): void => {
    this.wake();
    const btn = (ev.target as HTMLElement).closest<HTMLElement>("[data-act]");
    if (!btn || (btn as HTMLButtonElement).disabled) return;
    if ((ev.target as HTMLElement).closest(".fw-info")) return;
    const act = btn.dataset.act!;
    const send = (payload: object) => this.send(payload);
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
        return send({ type: "CHOOSE_PLAYERS", targetIds: [...this.picked] });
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
        return send({ type: "REORDER", order: this.peekOrder.slice() });
      case "shield":
        return send({ type: "SHIELD", answer: btn.dataset.answer });
      case "card-ok":
        this.room.send(SC2Msg.CARD_OK, {});
        return this.closeCard();
      case "continue":
        this.continued = true;
        this.room.send(SC2Msg.CONTINUE, {});
        return this.updateCountdown();
      case "howto":
        return openHowToPlay(btn);
      case "save":
        return askForSave(this.room, "hand");
      case "settings":
        play("tick");
        return openSettings(btn);
      case "pause":
        return this.setPause(true);
      case "resume":
        return this.setPause(false);
      case "leave":
      case "leave-no":
        play("tick");
        this.leaving = act === "leave";
        return this.renderPause();
      case "leave-yes":
        return this.leaveRoom();
      case "crew":
      case "history":
      case "close-panel":
        this.panel = act === "close-panel" || this.panel === act ? "" : act;
        play("tick");
        this.renderSide();
        if (this.panel) this.sideEl.querySelector(".sc2-details")!.scrollTop = 0;
        return;
      case "look":
        this.look = { ship: btn.dataset.target! };
        this.panel = "";
        play("tick");
        return this.renderSide();
      case "follow":
        this.look = null;
        return play("tick");
    }
  };

  /** One choice at a time: a quick second tap must not spend the next roll. */
  private send(payload: object): void {
    if (this.locked()) return;
    this.lock = { seq: this.maxSeq(), until: performance.now() + LOCK_MS };
    this.room.send(SC2Msg.ACTION, payload);
    // They've moved: YOUR TURN must not hang over what comes next.
    this.root.querySelectorAll(":scope > .sc2-bigbanner").forEach((b) => b.remove());
    this.renderSide();
    setTimeout(() => !this.destroyed && this.renderSide(), LOCK_MS + 20);
  }
  private locked(): boolean {
    if (this.lock && (performance.now() > this.lock.until || this.maxSeq() > this.lock.seq)) this.lock = null;
    return !!this.lock;
  }

  /** Don't rebuild a button while a finger is on it, or the tap is lost. */
  private onPress = (): void => {
    this.pressed = true;
  };
  private onRelease = (): void => {
    if (!this.pressed) return;
    // After the click that follows this release.
    setTimeout(() => {
      this.pressed = false;
      if (!this.destroyed) this.renderSide();
    }, 0);
  };

  private onKey = (ev: KeyboardEvent): void => {
    if (isSettingsOpen() || document.querySelector(".sc2-howto-host")) return;
    if (ev.key === "Escape" && this.panel) {
      this.panel = "";
      return this.renderSide();
    }
    if (ev.key === "Escape" || ev.key === "p" || ev.key === "P") this.setPause(!this.isPaused());
  };

  // ---- pause ---------------------------------------------------------------

  /**
   * The server forgets every race when it goes to sleep, and a break is when that
   * happens. So whoever paused it, the host's page keeps a copy (also when the
   * host comes back to a race that's already paused).
   */
  private keepPausedRace(): void {
    const s = this.state;
    if (s.result?.pending) return clearPausedRace(s.roomCode); // over: nothing left to come back to
    if (s.pausedBy === "") this.kept = "";
    else if (this.kept === "" && s.hostSessionId === this.me) {
      this.kept = "asked";
      askForSave(this.room, "paused");
    }
  }

  private isPaused(): boolean {
    return this.menuOpen || this.state.pausedBy !== "";
  }

  private setPause(on: boolean): void {
    if (this.state.result?.pending || this.state.gamePhase === "over") return;
    play(on ? "bad" : "good");
    this.leaving = false;
    this.menuOpen = on && !this.myShip();
    if (this.myShip()) this.room.send(SC2Msg.PAUSE, { on });
    this.renderPause();
  }

  private renderPause(): void {
    const s = this.state;
    const html =
      this.isPaused() && !s.result?.pending
        ? pauseHtml({
            by: this.menuOpen ? "" : this.name(s.pausedBy),
            mine: this.ship(s.pausedBy)?.sessionId === this.me,
            code: s.roomCode,
            canSave: s.hostSessionId === this.me && s.gamePhase === "playing",
            canResume: this.menuOpen || !!this.myShip(),
            leaving: this.leaving,
            kept: s.hostSessionId === this.me ? this.kept : "",
          })
        : "";
    if (this.pauseHost.dataset.html === html) return;
    this.pauseHost.dataset.html = html;
    this.pauseHost.innerHTML = html;
    if (!html) this.leaving = false;
    else this.pauseHost.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  }

  // ---- render --------------------------------------------------------------

  private renderAll(): void {
    if (this.destroyed || !this.sideEl) return;
    if (!this.busy()) {
      this.playedSeq = this.lastSeq;
      this.takeSeen();
    }
    this.paintBanner();
    this.renderRolloff();
    this.renderSide();
    this.renderResult();
    this.renderPause();
  }

  /** It's my decision AND everything before it has finished playing. */
  private isMyMove(): boolean {
    const mine = this.myShip();
    if (!mine || this.state.result?.pending) return false;
    if (this.state.gamePhase === "rolloff") {
      // Everyone rolls at once, so other people's dice don't hold mine up (a tie or my own roll does).
      const mineToo = (e: SC2Event | null) => !!e && (e.type === "ROLLOFF_TIE" || (e.type === "ROLLOFF_ROLL" && e.player === mine.id));
      return [...this.state.rolloffPending].includes(mine.id) && !mineToo(this.current) && !this.queue.some(mineToo);
    }
    return !this.busy() && this.state.prompt.kind !== "" && this.state.prompt.playerId === mine.id;
  }

  private statusLine(): string {
    const s = this.seen;
    if (s.phase === "rolloff") return "Who goes first? Highest roll starts.";
    if (s.phase === "over") return "Race over!";
    const cur = this.ship(s.current);
    return cur ? `Round ${s.round} of ${this.state.config.turnLimit} · ${cur.nickname}'s turn` : "";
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
    const show = this.seen.phase === "rolloff" || this.showOrder;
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
            : (!this.busy() && pending.has(s.id)) || unplayed > 0 || rolls.length === 0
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
    this.paint(el, `${this.showOrder ? `<div class="sc2-rolloff-title sc2-chrome">Turn order</div>` : bannerImg("who_goes_first")}<div class="sc2-bays">${bays}</div>`);
  }

  /** Change part of the page only if it differs, keeping the keyboard's place. */
  private paint(el: HTMLElement, html: string): void {
    if (this.painted.get(el) === html) return;
    if (this.pressed && this.sideEl.contains(el)) return; // onRelease repaints
    const focus = el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : null;
    this.painted.set(el, html);
    el.innerHTML = html;
    wireInfoButtons(el);
    if (focus?.act) {
      const same = [...el.querySelectorAll<HTMLElement>("[data-act]")].find((b) => {
        const d = b.dataset;
        return d.act === focus.act && d.target === focus.target && d.index === focus.index && d.option === focus.option && d.answer === focus.answer;
      });
      same?.focus({ preventScroll: true });
    }
  }

  /** The newest turn start: one YOUR TURN banner each, however many questions the turn asks. */
  private turnSeq(): number {
    let m = 0;
    for (const e of this.state.events ?? []) if (e.type === "TURN_START") m = Math.max(m, e.seq);
    return m;
  }

  private announce(): void {
    turnChime();
    // On a phone the panel may be covering the board: my move closes it.
    this.look = null;
    const s = this.state;
    if (s.gamePhase !== "playing" || s.prompt.kind !== "action") return;
    const turn = this.turnSeq();
    if (turn === this.announced && turn) return;
    this.announced = turn;
    this.bigBanner(s.doublesStreak > 0 ? "roll_again" : "your_turn", 1500, true);
  }

  private renderSide(): void {
    if (!this.sideEl) return;
    const myMove = this.isMyMove();
    if (myMove && !this.wasMyMove) this.announce();
    this.wasMyMove = myMove;
    if (this.state.prompt.kind !== "choose_players") this.picked.clear();
    // The cards arrive just before the prompt that asks about them, so only forget them once it has been answered.
    const reordering = this.state.prompt.kind === "reorder";
    if (this.reordering && !reordering) this.peek = null;
    this.reordering = reordering;
    this.stageEl.querySelector<HTMLElement>(".sc2-topbtns")!.hidden = this.raceOver();
    const part = (sel: string) => this.sideEl.querySelector<HTMLElement>(sel)!;
    const prompt = part(".sc2-prompt");
    prompt.classList.toggle("mine", myMove);
    prompt.classList.toggle("sent", myMove && this.locked());
    this.paint(part(".sc2-prompt-body"), this.renderPrompt(myMove));
    const roll = this.renderLastRoll();
    for (const el of this.sideEl.querySelectorAll<HTMLElement>(".sc2-lastroll")) this.paint(el, roll);
    this.paint(part(".sc2-strip"), this.renderStrip());
    this.paint(part(".sc2-crew"), this.renderShips());
    this.paint(part(".sc2-deck"), this.renderDeck());
    this.paint(part(".sc2-history"), this.renderHistory());
    const details = part(".sc2-details");
    details.classList.toggle("open", this.panel !== "");
    details.dataset.panel = this.panel;
    part(".sc2-panelback").textContent = myMove ? "Your move! Back to the race" : "Back to the race";
    this.updateCountdown();
  }

  private renderLastRoll(): string {
    const d = this.lastDice;
    if (!d) return `<span class="muted">No rolls yet</span>`;
    return `${this.thumb(d.who)}${d.dice.map((x, i) => dieHtml(x, i, true)).join("")}<b>${d.total}</b><span class="sc2-sr">${escapeHtml(this.name(d.who))} rolled ${d.total}</span>`;
  }

  private crewOrder(): string[] {
    return this.state.turnOrder.length ? [...this.state.turnOrder] : this.ships().map((s) => s.id);
  }

  /** Everyone's ship and space on one line (phones). Tapping one finds that ship on the board. */
  private renderStrip(): string {
    const cells = this.crewOrder().map((id) => {
      const s = this.ship(id);
      if (!s) return "";
      const has = this.seen.ships.get(id) ?? s;
      const flag = has.lostTurns ? "status_lost_turn" : has.shield ? "status_shield" : has.spaceSuit ? "status_space_suit" : "";
      const at = this.shown.get(id) ?? s.position;
      return `<button data-act="look" data-target="${escapeAttr(id)}" aria-label="${escapeAttr(`Find ${s.nickname}, ${spaceLabel(at)}`)}" class="sc2-mini ${id === this.seen.current ? "turn" : ""} ${s.sessionId === this.me ? "me" : ""}"><svg viewBox="-34 -34 68 68" aria-hidden="true">${shipSvg(s.shipDesign, s.colorScheme)}</svg><span>${at}</span>${flag ? icon(flag, 16) : ""}</button>`;
    });
    return cells.join("");
  }

  private renderShips(): string {
    const order = this.crewOrder();
    const rows = order.map((id) => {
      const s = this.ship(id);
      if (!s) return "";
      const ab = s.ability ? SC2_ABILITY_INFO[s.ability as SC2AbilityId] : undefined;
      const has = this.seen.ships.get(id) ?? s;
      const badges = [
        has.shield ? `<span class="badge ok">${icon("status_shield")} <i>Shield</i></span>` : "",
        has.spaceSuit ? `<span class="badge ok">${icon("status_space_suit")} <i>Suit</i></span>` : "",
        has.lostTurns ? `<span class="badge warn">${icon("status_lost_turn")} ${has.lostTurns} <i>lost</i></span>` : "",
        has.extraTurns ? `<span class="badge">${icon("status_extra_turn")} ${has.extraTurns} <i>extra</i></span>` : "",
        s.isBot ? `<span class="badge">${icon("icon_cpu")} <i>${s.botLevel === "sneaky" ? "Sneaky" : "Easy"}</i></span>` : "",
        s.autopilot ? `<span class="badge warn">${icon("icon_cpu")} <i>Autopilot</i></span>` : "",
      ].join("");
      const pips =
        ab && ab.uses !== null
          ? `<span class="sc2-pips" aria-label="${has.abilityUses} of ${ab.uses} uses left">${Array.from({ length: ab.uses }, (_, k) => `<img src="${ART}/ui/ui_charge_pip_${k < has.abilityUses ? "on" : "off"}.png" alt="" width="16" height="16">`).join("")}</span>`
          : "";
      const pos = this.shown.get(s.id) ?? s.position;
      return `<li class="sc2-shiprow ${s.id === this.seen.current ? "turn" : ""} ${s.sessionId === this.me ? "me" : ""}">
        <button class="sc2-tagbar" data-act="look" data-target="${escapeAttr(s.id)}" aria-label="${escapeAttr(`Find ${s.nickname}, ${spaceLabel(pos)}`)}">
          <svg viewBox="-34 -34 68 68" class="sc2-rowship" aria-hidden="true">${shipSvg(s.shipDesign, s.colorScheme)}</svg>
          <b class="sc2-shipname">${escapeHtml(s.nickname)}</b>
          <span class="sc2-pos">${posHtml(pos)}</span>
        </button>
        <div class="sc2-tagsub">
          ${ab ? `<span class="sc2-ability">${abilityIcon(s.ability, 28)}<i>${escapeHtml(ab.label)}</i>${pips}${infoButton(ab.desc, ab.label)}</span>` : ""}
          <span class="sc2-badges">${badges}</span>
        </div>
      </li>`;
    });
    // A full crew gets one line each, so the history always has room.
    return `<ul class="sc2-ships ${order.length > 3 ? "compact" : ""}">${rows.join("")}</ul>`;
  }

  private renderDeck(): string {
    const s = this.seen;
    const reshuffles = this.state.config.deckReshuffles;
    const top = cardInfo(s.topDiscard);
    const left = reshuffles < 0 ? "unlimited" : String(Math.max(0, reshuffles - s.reshufflesUsed));
    return `<span class="sc2-deckpile"><img src="${ART}/cards/card_back.webp" alt="" width="28" height="42"><span><b>${s.deckCount}</b> card${s.deckCount === 1 ? "" : "s"} left${s.deckCount === 0 ? "<br>Dice only!" : `<br><span class="muted">Reshuffles: ${left}</span>`}</span></span>
      ${top ? `<span class="sc2-deckpile"><img src="${cardArt(s.topDiscard)}" alt="" width="50" height="42"><span><span class="muted">Last card</span><br>${escapeHtml(top.name)}${infoButton(top.text, top.name)}</span></span>` : ""}`;
  }

  /** Everything that has happened so far, and nothing the board hasn't shown yet. */
  private renderHistory(): string {
    const lines = [...(this.state.history ?? [])].filter((h) => h.seq <= this.playedSeq);
    return historyHtml(lines, this.myShip()?.id ?? "", this.seen.phase === "over" ? "" : this.seen.current, {
      name: (id) => this.name(id),
      ship: (id) => this.thumb(id),
      die: (f, i) => dieHtml(f, i, true),
    });
  }

  /** Over, and the winning move has played: never give the finish away early. */
  private raceOver(): boolean {
    return !!this.state.result?.pending && !this.busy();
  }

  private renderPrompt(myMove: boolean): string {
    const s = this.state;
    const mine = this.myShip();
    if (this.raceOver()) return `<p>The race is over!</p>`;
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
        const btns = meLast(pr.eligible, mine.id)
          .map((id) => {
            const label =
              id === mine.id
                ? pr.destination
                  ? `Go myself to space ${pr.destination}`
                  : "Me"
                : pr.destination
                  ? `Send ${this.name(id)} to space ${pr.destination}`
                  : this.name(id);
            return `<button data-act="choose" data-target="${escapeAttr(id)}">${this.thumb(id)}<span>${escapeHtml(label)} <span class="muted">(${escapeHtml(spaceLabel(this.ship(id)?.position ?? 0))})</span></span></button>`;
          })
          .join("");
        return `${cardLine}<p>Pick a player.</p><div class="sc2-btns col">${btns}</div>`;
      }
      case "choose_players": {
        const btns = meLast(pr.eligible, mine.id)
          .map(
            (id) =>
              `<button data-act="toggle-pick" data-target="${escapeAttr(id)}" class="${this.picked.has(id) ? "picked" : ""}" aria-pressed="${this.picked.has(id)}"><img class="sc2-icon" src="${ART}/ui/ui_checkbox_${this.picked.has(id) ? "on" : "off"}.png" alt="" width="24" height="24">${this.thumb(id)}${escapeHtml(id === mine.id ? "Me" : this.name(id))}</button>`,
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
              <button class="sc2-arrow up" data-act="peek-up" data-index="${i}" ${i === 0 ? "disabled" : ""} aria-label="Move up"></button>
              <button class="sc2-arrow down" data-act="peek-down" data-index="${i}" ${i === this.peekOrder.length - 1 ? "disabled" : ""} aria-label="Move down"></button></li>`;
          })
          .join("");
        return `${cardLine}<p><b>Secret!</b> Only you see these. Put them in order: #1 is drawn next.</p>
          <ol class="sc2-peek">${rows}</ol><button class="primary" data-act="peek-done">Done, then roll</button>`;
      }
      case "shield":
        return `<p><b>${escapeHtml(this.threatText())}</b></p><p>Use your Shield Generator to block it, or keep it for later?</p>
          <div class="sc2-btns"><button class="primary" data-act="shield" data-answer="block">${icon("status_shield", 28)} Block it</button>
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
    return `<button data-act="afterburner">${abilityIcon("afterburner")} Roll with Afterburner (${mine.abilityUses} left)</button>`;
  }

  /** A ship's picture for a button that picks it. */
  private thumb(id: string): string {
    const s = this.ship(id);
    return s ? `<svg viewBox="-34 -34 68 68" class="sc2-thumb" aria-hidden="true">${shipSvg(s.shipDesign, s.colorScheme)}</svg>` : "";
  }

  private freeAbilityButtons(mine: SC2Ship): string {
    const ab = mine.ability as SC2AbilityId;
    if (!ab || SC2_ABILITY_INFO[ab]?.kind !== "free" || mine.abilityUses <= 0 || this.state.abilityUsed) return "";
    const info = SC2_ABILITY_INFO[ab];
    const head = `<p class="sc2-free">Free move: <b>${escapeHtml(info.label)}</b> (${mine.abilityUses} left)${infoButton(info.desc, info.label)}</p>`;
    if (ab === "emp_blast") return `${head}<button data-act="ability" data-ability="emp_blast">${abilityIcon("emp_blast")} EMP Blast</button>`;
    const others = this.ships().filter((s) => s.id !== mine.id && s.position > 0 && s.position < 100);
    const targets =
      ab === "warp_swap" ? others.filter((s) => s.position > mine.position && s.position - mine.position <= SC2_WARP_SWAP_RANGE) : others;
    if (targets.length === 0) return `${head}<p class="muted">No ship in range right now.</p>`;
    const verb = ab === "warp_swap" ? "Swap with" : "Pull back";
    // With a long list on a phone the verb is said once, above two columns of names.
    return `${head}<p class="sc2-verb-once" aria-hidden="true">${verb}:</p><div class="sc2-btns sc2-targets">${targets
      .map((t) => `<button data-act="ability" data-ability="${ab}" data-target="${escapeAttr(t.id)}">${abilityIcon(ab)}<span><span class="sc2-verb">${verb} </span>${escapeHtml(t.nickname)} <span class="muted">(${t.position})</span></span></button>`)
      .join("")}</div>`;
  }

  private updateCountdown(): void {
    const el = this.sideEl?.querySelector<HTMLElement>(".sc2-countdown");
    if (!el) return;
    const go = this.resultHost.querySelector<HTMLButtonElement>('[data-act="continue"]');
    if (go && this.continued) {
      const wait = Math.max(0, Math.ceil((this.state.result.deadline - Date.now()) / 1000));
      go.disabled = true;
      go.textContent = `Waiting for the others… ${wait}`;
    }
    const d = this.state.actionDeadline;
    const left = d > 0 && !this.busy() ? Math.ceil((d - Date.now()) / 1000) : 0;
    this.paint(el, left > 0 ? `${icon("icon_timer", 26)} ${left}s` : "");
    if (el.classList.contains("urgent") !== (left > 0 && left <= 10)) el.classList.toggle("urgent");
  }

  // ---- end-of-game beat (guarded sibling host) -----------------------------

  private renderResult(): void {
    const r = this.state.result;
    // Let the final moves play out before the winner card covers the board.
    if (!r?.pending || this.busy()) {
      if (!r?.pending && this.resultHost.dataset.key) {
        this.resultHost.innerHTML = "";
        delete this.resultHost.dataset.key;
        this.continued = false;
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
      .map((id, i) => `<li>${this.thumb(id)}<b>${ordinal(i + 1)}</b> <span class="sc2-standname">${escapeHtml(this.name(id))}</span> <span class="muted">${escapeHtml(spaceLabel(this.ship(id)?.position ?? 0))}</span></li>`)
      .join("");
    const seated = !!this.myShip();
    const bursts = [[14, 16, 0], [82, 12, 500], [24, 46, 950], [76, 42, 1350]]
      .map(([x, y, d]) => spriteHtml("fx_fireworks_8f", { ms: 1700, loop: true, delay: d, cls: "sc2-firework", style: `left:${x}%;top:${y}%` }))
      .join("");
    const confetti = [6, 26, 48, 68, 88]
      .map((x, i) => spriteHtml("fx_confetti_4f", { ms: 700, loop: true, delay: i * -190, cls: "sc2-confetti", style: `left:${x}%;--fall:${2.6 + (i % 3) * 0.7}s` }))
      .join("");
    this.resultHost.innerHTML = `<div class="sc2-victory" role="dialog" aria-label="Victory! ${escapeAttr(w?.nickname ?? "Nobody")} wins">
      <div class="sc2-victory-scene">${bursts}
        ${w ? `<div class="sc2-winner"><img class="sc2-crown" src="${ART}/ui/ui_crown.png" alt="" width="128" height="96"><svg viewBox="-40 -40 80 80" class="sc2-winship" aria-hidden="true">${shipSvg(w.shipDesign, w.colorScheme)}</svg></div>` : ""}
      </div>${confetti}
      <div class="sc2-victory-foot">
        <div class="sc2-result-name sc2-chrome">${escapeHtml(w?.nickname ?? "Nobody")} wins!</div>
        <p>${escapeHtml(w?.nickname ?? "")} ${escapeHtml(why)}</p>
        <ol class="sc2-standings">${rows}</ol>
        ${seated ? `<button class="sc2-framebtn" data-act="continue">Continue</button>` : ""}
      </div></div>`;
  }
}

/** Which title banner an event slams onto the board (when it has no full-screen scene). */
function bannerFor(e: SC2Event): BannerName | null {
  switch (e.type) {
    case "DOUBLES":
      return e.detail === "bonus" ? "doubles" : null;
    case "BUMP":
      return "boom";
    case "SWAP":
      return "swapped";
    case "FINAL_ROUND":
      return "final_round";
    case "DECK_RESHUFFLED":
      return "deck_reshuffled";
    case "DECK_EMPTY":
      return "deck_empty";
    case "ROLLOFF_TIE":
    case "TIEBREAK_START":
      return "tie_roll_again";
    case "LOSE_TURNS":
      return e.amount >= 2 ? "ship_down" : null;
    case "GAME_OVER":
      return e.detail === "turn_limit" ? "times_up" : null;
    case "MOVE":
      return e.detail === "black_hole" ? "black_hole" : e.detail === "teleport" ? "warp" : null;
    default:
      return null;
  }
}

/** "Space 42" with the number big; Start and Finish as words. */
function posHtml(n: number): string {
  return n <= 0 || n >= 100 ? `<b>${spaceLabel(n)}</b>` : `Space <b>${n}</b>`;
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

/** A die face from the dice art: the first die gunmetal, the second purple (so two dice read apart). */
function dieHtml(face: number, index = 0, small = false): string {
  const f = Math.max(1, Math.min(6, face));
  const set = index === 1 ? "die_b_" : "die_";
  return `<img class="sc2-die${small ? " small" : ""}" src="${ART}/dice/${set}${f}.png" alt="${f}" width="64" height="64">`;
}
