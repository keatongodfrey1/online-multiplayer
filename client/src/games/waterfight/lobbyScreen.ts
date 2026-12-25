/**
 * From the menu to the fight, one full screen at a time:
 *   mode (the host) -> your fighter -> the ready room
 * plus saved fights. Choices are swiped like a carousel and only sent when picked.
 */
import type { Room } from "@colyseus/sdk";
import { type BaseState, LobbyMsg, WaterFightMsg, type WaterFightPlayer, type WaterFightState } from "@backbone/shared";
import {
  FIGHTER_IDS, FIGHTERS, fighterUses, usesLabel, WF_MODE_IDS, WF_MODES, type WFMode,
} from "@backbone/shared/games/waterfight/constants";
import type { GameView, GameViewContext } from "../../framework/GameView.js";
import { loadSaveSlots, writeSaveSlots } from "../../framework/saveSlots.js";
import { lettering } from "./art.js";
import { icon } from "./cardArt.js";
import { demo, heroShot, loadFront, modeShow } from "./front.js";
import { installAudio, play, wantMusic } from "./sfx.js";
import { ask, closeSheets, iconArrow, openHowToPlay, openSettings, sheetOpen } from "./sheets.js";
import { stage, type Stage } from "./stage.js";
import { loadingHtml } from "./titleScreen.js";
import { around, btn, escapeHtml, iconBtn, onSwipe, paint, tapped } from "./ui.js";

export const SAVES_KEY = "waterfight-saves";
type Page = "mode" | "fighter" | "room" | "saves";
type FighterId = (typeof FIGHTER_IDS)[number];

export class LobbyScreen implements GameView {
  private room!: Room<any, BaseState>;
  private ctx!: GameViewContext;
  private el!: HTMLElement;
  private ui!: HTMLElement;
  private s: Stage = stage();
  private page: Page = "mode";
  private ready = false;
  private mode: WFMode = "normal";
  private fighter: FighterId = "striker";
  /** Picked and on its way: move on when the room agrees. */
  private waiting = false;
  private staged = "";
  private copied = 0;
  private unswipe?: () => void;

  private get state(): WaterFightState {
    return this.room.state as unknown as WaterFightState;
  }
  private players(): WaterFightPlayer[] {
    return ([...this.state.players.values()] as unknown as WaterFightPlayer[]).sort((a, b) => a.seat - b.seat);
  }
  private me(): WaterFightPlayer | undefined {
    return this.players().find((p) => p.sessionId === this.ctx.mySessionId);
  }
  private get host(): boolean {
    return this.state.hostSessionId === this.ctx.mySessionId;
  }
  private takenBy(id: string): string {
    return this.players().find((p) => p.fighter === id && p.sessionId !== this.ctx.mySessionId)?.nickname ?? "";
  }

  mount(root: HTMLElement, room: Room<any, BaseState>, ctx: GameViewContext): void {
    this.room = room;
    this.ctx = ctx;
    this.el = document.createElement("div");
    this.el.className = "wf wf-lobbyscreen";
    this.el.innerHTML = `<div class="wf-ui">${loadingHtml("Filling balloons")}</div>`;
    root.appendChild(this.el);
    this.ui = this.el.querySelector<HTMLElement>(".wf-ui")!;
    this.mode = this.state.mode as WFMode;
    const mine = this.me()?.fighter as FighterId | "";
    this.fighter = mine || FIGHTER_IDS.find((f) => !this.takenBy(f)) || "striker";
    this.page = mine || this.state.loadedSave ? "room" : this.host ? "mode" : this.state.fighters ? "fighter" : "room";
    this.s.attach(this.el);
    this.s.onResize = () => this.scenery(0);
    this.s.onDraw = () => this.follow();
    this.el.addEventListener("click", this.onClick);
    document.addEventListener("keydown", this.onKey);
    this.unswipe = onSwipe(this.el, (d) => this.turn(d));
    room.onStateChange(this.onState);
    installAudio();
    wantMusic(true);
    void loadFront((u) => this.ui.querySelector<HTMLElement>(".wf-load i")?.style.setProperty("--p", String(u))).then(() => {
      if (!this.el.isConnected) return;
      this.ready = true;
      this.scenery(0);
      this.draw();
    });
  }

  unmount(): void {
    this.room.onStateChange.remove(this.onState);
    document.removeEventListener("keydown", this.onKey);
    this.unswipe?.();
    closeSheets();
    wantMusic(false);
    this.s.detach(this.el);
    this.el.remove();
  }

  private onState = (): void => {
    if (!this.ready) return;
    const { state } = this;
    if (state.loadedSave && this.page !== "room") return this.goTo("room");
    if (this.page === "saves" && !this.host) return this.goTo("room");
    if (this.page === "fighter" && !state.fighters) return this.goTo("room");
    if (this.waiting) {
      if (this.page === "mode" && state.mode === this.mode) return this.goTo(state.fighters ? "fighter" : "room");
      if (this.page === "fighter" && this.me()?.fighter === this.fighter) return this.goTo("room");
      if (this.page === "fighter" && this.takenBy(this.fighter)) this.waiting = false;
    }
    // Somebody took, or let go of, the fighter on show.
    const staged = this.stageKey();
    if (staged !== this.staged) this.scenery(0);
    this.draw();
  };

  private goTo(page: Page, from: 0 | 1 | -1 = 0): void {
    this.page = page;
    this.waiting = false;
    this.scenery(from);
    this.draw();
  }

  // ---- the arena behind each step ---------------------------------------------------

  private stageKey(): string {
    if (this.page === "mode") return `mode ${this.mode}`;
    if (this.page === "fighter") return `fighter ${this.fighter} ${!!this.takenBy(this.fighter)}`;
    return `room ${this.players().map((p) => `${p.sessionId}:${p.fighter}`).join()} ${this.state.fighters}`;
  }

  private scenery(from: 0 | 1 | -1): void {
    if (!this.ready) return;
    this.staged = this.stageKey();
    const { s } = this;
    if (this.page === "mode") return void modeShow(s, this.mode);
    if (this.page === "fighter") {
      const [a, b] = heroShot(s, this.fighter, from, !!this.takenBy(this.fighter));
      return void demo(s, a, b);
    }
    s.clear();
    s.dock = 0;
    s.gloomTo = 0;
    const list = this.players();
    s.cast(
      list.map((p, i) => {
        const [x, y, h] = this.spot(i, list.length);
        const stand = s.tall && y < s.H * 0.6 ? s.H * 0.635 : 0;
        return { id: p.sessionId, fighter: p.fighter || ["striker", "guardian", "speedster", "trickster", "survivor"][i]!, x, y, h, face: x < s.W / 2 ? 1 : -1, pose: "ready", shadow: !p.fighter, glow: "", cloud: false, stand };
      }),
      0.35,
    );
  }

  private spot(i: number, n: number): [number, number, number] {
    const { W, H, tall } = this.s;
    if (tall) {
      const at: [number, number, number][] = [[0.29, 0.745, 540], [0.74, 0.72, 500], [0.17, 0.47, 360], [0.5, 0.44, 350], [0.83, 0.47, 360]];
      return [W * at[i]![0], H * at[i]![1], at[i]![2]];
    }
    const rank = [0, 1, -1, 2, -2][i]!;
    const shift = n % 2 === 0 ? -0.5 : 0;
    return [W * (0.5 + (rank + shift) * Math.min(0.2, 0.86 / n)), H * (0.77 - Math.abs(rank + shift) * 0.018), n > 3 ? 500 : 540];
  }

  /** Name tags stay on their fighters while the arena moves: on the screen, and never over each other. */
  private follow(): void {
    if (this.page !== "room") return;
    const tags = [...this.ui.querySelectorAll<HTMLElement>(".wf-spot")].flatMap((tag) => {
      const a = this.s.actor(tag.dataset.id!);
      if (!a) return [];
      const box = tag.firstElementChild as HTMLElement;
      return [{ tag, at: this.s.toScreen(a.x, a.y - a.h * 0.04), w: box.offsetWidth, h: box.offsetHeight }];
    });
    const placed: { x: number; y: number; w: number; h: number }[] = [];
    const floor = (this.ui.querySelector(".wf-readybar")?.getBoundingClientRect().top ?? innerHeight) - 8; // above the buttons
    for (const { tag, at, w, h } of tags) {
      const x = Math.max(w / 2 + 6, Math.min(innerWidth - w / 2 - 6, at[0]));
      let y = Math.min(at[1], floor);
      for (const p of [...placed].sort((a, b) => b.y - a.y))
        if (Math.abs(p.x - x) < (p.w + w) / 2 + 4 && y > p.y - p.h - 4 && y - h < p.y + 4) y = p.y - p.h - 4;
      placed.push({ x, y, w, h });
      tag.style.transform = `translate(${Math.round(x)}px, ${Math.round(y)}px) translateY(-100%)`;
    }
  }

  // ---- the words and buttons over it ---------------------------------------------------

  private draw(): void {
    if (!this.ready) return;
    paint(this.ui, { mode: () => this.modeHtml(), fighter: () => this.fighterHtml(), room: () => this.roomHtml(), saves: () => this.savesHtml() }[this.page]());
    this.follow();
  }

  private modeHtml(): string {
    const m = WF_MODES[this.mode];
    const art = lettering(`mode_${this.mode}`);
    return `<div class="wf-corner l">${btn("Leave", "leave", { cls: "small dark" })}</div>
      <h1 class="wf-heading wf-ink">Pick a mode</h1>${iconArrow("prev", "wf-arrow")}${iconArrow("next", "wf-arrow")}
      <div class="wf-mode">${art ? `<img class="wf-lettering" src="${art}" alt="${m.label}">` : `<h2 class="wf-ink">${m.label}</h2>`}
        <p class="wf-strip">${escapeHtml(m.desc)}</p>${this.dots(WF_MODE_IDS, this.mode)}
        ${btn("Play this", "pick", { cls: "big", off: this.waiting })}</div>`;
  }

  private dots(all: readonly string[], at: string): string {
    return `<div class="wf-dots" aria-hidden="true">${all.map((x) => `<i class="${x === at ? "on" : ""}"></i>`).join("")}</div>`;
  }

  private fighterHtml(): string {
    const f = FIGHTERS[this.fighter];
    const taker = this.takenBy(this.fighter);
    const name = lettering(`name_${f.name.toLowerCase()}`);
    const art = lettering(`move_${f.move.toLowerCase().replace(/ /g, "_")}`);
    // How many people will play isn't settled yet, so say both when it matters.
    const id = this.fighter;
    const uses = `Works ${usesLabel(fighterUses(id, 3))}${fighterUses(id, 3) > fighterUses(id, 2) ? ", or once with 2 players" : ""}.`;
    return `<div class="wf-corner l">${btn(this.host ? "Back" : "Leave", this.host ? "tomode" : "leave", { cls: "small dark" })}</div>
      <h1 class="wf-heading wf-ink">Pick your fighter</h1>${iconArrow("prev", "wf-arrow")}${iconArrow("next", "wf-arrow")}
      ${taker ? `<div class="wf-taken wf-ink">${escapeHtml(taker)}'s!</div>` : ""}
      <div class="wf-pick" aria-live="polite">${name ? `<h2><img class="wf-lettering name" src="${name}" alt="${f.name}"></h2>` : `<h2 class="wf-ink">${f.name}</h2>`}
        ${art ? `<img class="wf-lettering" src="${art}" alt="${f.move}">` : `<h3 class="wf-ink">${f.move}</h3>`}
        <p class="wf-strip">${escapeHtml(f.desc)} <span class="uses">${uses}</span></p>
        <div class="row">${btn(taker ? "Taken" : "Pick me", "pick", { cls: "big", off: !!taker || this.waiting })}${this.dots(FIGHTER_IDS, this.fighter)}</div></div>`;
  }

  private roomHtml(): string {
    const { state, host } = this;
    const list = this.players();
    const tags = list.map((p) => {
      const mine = p.sessionId === this.ctx.mySessionId;
      const can = mine ? state.fighters && !state.loadedSave : host && !(state.loadedSave && p.isBot);
      const what = p.fighter ? FIGHTERS[p.fighter as FighterId].name : p.easy ? "Easy" : state.fighters ? "Mystery" : "Ready";
      const text = `${escapeHtml(p.nickname)}${p.connected ? "" : " (away)"}<small>${mine && can ? (p.fighter ? "Change fighter" : "Pick a fighter") : what}</small>`;
      return `<div class="wf-spot" data-id="${escapeHtml(p.sessionId)}">${mine && can
        ? `<button type="button" class="who wf-strip me" data-go="tofighter">${text}</button>`
        : `<div class="who wf-strip ${mine ? "me" : ""}">${p.isBot ? icon("bot") : ""}<span>${text}</span>${can ? `<button type="button" class="out" data-go="kick" data-v="${escapeHtml(p.sessionId)}" aria-label="Remove ${escapeHtml(p.nickname)}">${icon("cross")}</button>` : ""}</div>`}</div>`;
    }).join("");
    const short = state.loadedSave ? 0 : state.minPlayers - list.length; // a saved fight brings computer players for empty seats
    const missing = this.missing();
    const extra = this.extra();
    const saves = host && !state.loadedSave && loadSaveSlots(SAVES_KEY).length;
    return `<h1 class="wf-sr">Ready room</h1><div class="wf-corner l">${btn("Leave", "leave", { cls: "small dark" })}</div>
      <div class="wf-corner r">${iconBtn("help", "howto", "How to play")}${iconBtn("gear", "settings", "Settings")}</div>
      <button type="button" class="wf-code wf-shade" data-go="copy" aria-label="Room code ${escapeHtml(state.roomCode)}. Copy the invite link"><b class="wf-ink">${escapeHtml(state.roomCode)}</b>${this.copied ? "Invite link copied!" : "Tap to copy the invite link"}</button>
      ${tags}
      <div class="wf-readybar">
        ${state.loadedSave ? `<p class="wf-strip">${missing ? `Saved fight. Waiting for ${escapeHtml(missing)} to join.` : extra ? `Saved fight. ${escapeHtml(extra)} wasn't in it and has to leave first.` : "Saved fight loaded. Everyone's here!"}</p>${host ? btn("Forget it", "unload", { cls: "small dark" }) : ""}` : ""}
        ${host && !state.loadedSave
          ? `${btn(`${WF_MODES[state.mode as WFMode].label} mode`, "tomode", { cls: "small purple" })}${btn(`Fighter moves ${state.fighters ? "on" : "off"}`, "powers", { cls: `small ${state.fighters ? "blue" : "dark"}`, pressed: state.fighters })}${saves ? btn("Saved fights", "tosaves", { cls: "small blue" }) : ""}
             ${list.length < state.maxPlayers ? `${btn("+ Normal computer", "addbot", { cls: "small cyan" })}${btn("+ Easy computer", "addbot", { value: "easy", cls: "small yellow" })}` : ""}` : ""}
        ${host ? btn(short > 0 ? "Need 2 to fight" : "Fight!", "start", { cls: "big", off: short > 0 || !!missing || !!extra }) : `<p class="wf-strip wf-waiting">${WF_MODES[state.mode as WFMode].label} mode. Waiting for ${escapeHtml(list.find((p) => p.sessionId === state.hostSessionId)?.nickname ?? "the host")} to start.</p>`}
      </div>`;
  }

  /** A saved fight is waiting, and these people weren't in it. */
  private extra(): string {
    const saved = this.state.loadedSave.split("Players needed: ")[1];
    if (!saved) return "";
    const need = new Set(saved.toLowerCase().split(", "));
    return this.players().filter((p) => !p.isBot && !need.has(p.nickname.toLowerCase())).map((p) => p.nickname).join(", ");
  }

  /** A saved fight is waiting: who still has to join? */
  private missing(): string {
    const here = new Set(this.players().map((p) => p.nickname.toLowerCase()));
    const need = (this.state.loadedSave.split("Players needed: ")[1] ?? "").split(", ");
    return need.filter((n) => n && !here.has(n.toLowerCase())).join(", ");
  }

  private savesHtml(): string {
    const rows = loadSaveSlots(SAVES_KEY).map((x) => `<div class="wf-row wf-strip"><span>${escapeHtml(x.label.replace(" — ", ", "))}<small>${new Date(x.savedAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}</small></span>
      <span class="wf-step">${btn("Play", "load", { value: x.id, cls: "small" })}${btn("Delete", "erase", { value: x.id, cls: "small dark" })}</span></div>`).join("");
    return `<div class="wf-savespage hit"><h1 class="wf-ink">Saved fights</h1><div class="wf-saves">${rows || `<p class="wf-strip">Nothing saved.</p>`}</div>${btn("Back", "toroom", { cls: "cyan" })}</div>`;
  }

  // ---- input -----------------------------------------------------------------------

  private turn(by: 1 | -1): void {
    if (!this.ready || this.waiting) return;
    if (this.page === "mode") this.mode = around(WF_MODE_IDS, this.mode, by);
    else if (this.page === "fighter") this.fighter = around(FIGHTER_IDS, this.fighter, by);
    else return;
    play("swipe");
    this.scenery(by);
    this.draw();
  }

  private pick(): void {
    if (this.waiting) return;
    play("go");
    if (this.page === "mode") {
      if (this.state.mode === this.mode) return this.goTo(this.me()?.fighter || !this.state.fighters ? "room" : "fighter", 1);
      this.waiting = true;
      this.room.send(WaterFightMsg.CONFIG, { mode: this.mode });
    } else if (this.page === "fighter") {
      if (this.me()?.fighter === this.fighter) return this.goTo("room");
      if (this.takenBy(this.fighter)) return;
      this.waiting = true;
      this.room.send(WaterFightMsg.FIGHTER, { fighter: this.fighter });
    }
    this.draw();
  }

  private onClick = (ev: Event): void => {
    const t = tapped(ev);
    if (!t || !this.ready) return;
    const { go, v } = t;
    if (go === "prev" || go === "next") return this.turn(go === "next" ? 1 : -1);
    if (go === "pick") return this.pick();
    play(go === "start" ? "go" : go === "addbot" ? "coin" : "tick");
    switch (go) {
      case "tomode":
        this.mode = this.state.mode as WFMode;
        return this.goTo("mode");
      case "tofighter":
        return this.goTo("fighter", 1);
      case "toroom":
        return this.goTo("room");
      case "tosaves":
        return this.goTo("saves");
      case "powers":
        return void this.room.send(WaterFightMsg.CONFIG, { fighters: !this.state.fighters });
      case "addbot":
        return void this.room.send(LobbyMsg.ADD_BOT, { easy: v === "easy" });
      case "kick": {
        const p = this.players().find((x) => x.sessionId === v);
        if (p?.isBot) this.room.send(LobbyMsg.KICK, { sessionId: v });
        else if (p) ask(`Remove ${p.nickname}?`, "", "Remove", () => this.room.send(LobbyMsg.KICK, { sessionId: v }));
        return;
      }
      case "start":
        return void this.room.send(LobbyMsg.START, {});
      case "load": {
        const slot = loadSaveSlots(SAVES_KEY).find((x) => x.id === v);
        if (slot) this.room.send(LobbyMsg.LOAD, slot.save);
        return;
      }
      case "erase":
        writeSaveSlots(SAVES_KEY, loadSaveSlots(SAVES_KEY).filter((x) => x.id !== v));
        return this.draw();
      case "unload":
        return void this.room.send(LobbyMsg.LOAD, null);
      case "copy":
        return void this.copy();
      case "howto":
        return openHowToPlay();
      case "settings":
        return openSettings();
      case "leave":
        ask("Leave this room?", "", "Leave", () => this.ctx.leave());
    }
  };

  private async copy(): Promise<void> {
    const url = `${location.origin}${location.pathname}?code=${this.state.roomCode}`;
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      return; // no clipboard here: the code itself is on the screen
    }
    this.copied = Date.now();
    this.draw();
    setTimeout(() => {
      this.copied = 0;
      if (this.el.isConnected) this.draw();
    }, 2000);
  }

  private onKey = (ev: KeyboardEvent): void => {
    if (sheetOpen() || (this.page !== "mode" && this.page !== "fighter")) return;
    if (ev.key === "ArrowRight" || ev.key === "ArrowLeft") this.turn(ev.key === "ArrowRight" ? 1 : -1);
    else if (ev.key === "Enter" && !(ev.target as HTMLElement).closest?.("button")) this.pick();
  };
}
