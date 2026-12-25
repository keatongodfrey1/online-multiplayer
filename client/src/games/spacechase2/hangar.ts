/**
 * The hangar: everything between the main menu and the race, as full screens.
 *
 *   ship -> color -> ability -> crew (the launch bay) -> race
 *
 * The three pickers share one painted room: the choice sits in the big bay and
 * the next ones wait in the small bays. Swipe, scroll, tap a bay, use the
 * arrows or the arrow keys. From the crew screen the host opens the race
 * rules, the card deck and saved races, each its own screen.
 */
import type { Room } from "@colyseus/sdk";
import {
  type BaseState,
  LobbyMsg,
  SC2_ABILITIES,
  SC2_ABILITY_INFO,
  SC2_CARD_INFO,
  SC2_COLOR_INFO,
  SC2_COLOR_SCHEMES,
  SC2_SETTINGS,
  SC2_SHIP_DESIGNS,
  SC2_SHIP_INFO,
  type SC2AbilityId,
  type SC2ColorScheme,
  SC2Msg,
  type SC2Player,
  type SC2ShipDesign,
  type SC2State,
} from "@backbone/shared";
import type { GameView, GameViewContext } from "../../framework/GameView.js";
import { escapeAttr, escapeHtml } from "../../framework/dom.js";
import { flashToast } from "../../framework/turnAlert.js";
import { loadSaveSlots, writeSaveSlots } from "../../framework/saveSlots.js";
import { DEMO_ART, demoHtml, playDemo } from "./abilityDemo.js";
import { ART, cardArt, shipSvg } from "./boardSvg.js";
import { artButton, icon } from "./menuButton.js";
import { around } from "./menuParts.js";
import { clearPausedRace, loadPausedRace, movePausedRace, SAVES_KEY, takeReopening } from "./saves.js";
import { installAudioUnlock, play, wantMusic } from "./sfx.js";

type Picker = "ship" | "color" | "ability";
type Page = Picker | "crew" | "rules" | "deck" | "saves";

const FIELD = { ship: "shipDesign", color: "colorScheme", ability: "ability" } as const;
const TITLE: Record<Page, string> = {
  ship: "Select ship",
  color: "Select color",
  ability: "Select ability",
  crew: "Launch bay",
  rules: "Race rules",
  deck: "Card deck",
  saves: "Saved races",
};
/** A swipe this far (px) moves to the next choice. */
const SWIPE_PX = 45;
const DECK_SIZE = 41;

export class HangarScreen implements GameView {
  private room!: Room<any, BaseState>;
  private ctx!: GameViewContext;
  private el!: HTMLElement;
  private page: Page = "ship";
  /** What's in the big bay on each picker (sent to the room only on Select). */
  private pick = { ship: "" as SC2ShipDesign, color: "" as SC2ColorScheme, ability: "" as SC2AbilityId };
  private painted = "";
  /** A picker's choice is on its way to the room: move on once it comes back. */
  private waiting: Picker | "" = "";
  /** The crew member whose controls are open (host only). */
  private openBay = "";
  /** The rule whose explanation is showing. */
  private rule = "turnLimit";
  private asking: "leave" | "launch" | "" = "";
  private note = "";
  private offLoadFailed?: () => void;
  private dragFrom: { x: number; id: number } | null = null;
  private dragged = false;
  private wheelAt = 0;

  private get state(): SC2State {
    return this.room.state as unknown as SC2State;
  }
  private crew(): SC2Player[] {
    return ([...this.state.players.values()] as unknown as SC2Player[]).sort((a, b) => a.seat - b.seat);
  }
  private me(): SC2Player | undefined {
    return this.crew().find((p) => p.sessionId === this.ctx.mySessionId);
  }
  private isHost(): boolean {
    return this.state.hostSessionId === this.ctx.mySessionId;
  }

  mount(root: HTMLElement, room: Room<any, BaseState>, ctx: GameViewContext): void {
    this.room = room;
    this.ctx = ctx;
    this.el = document.createElement("div");
    root.appendChild(this.el);
    const me = this.me();
    if (me) this.pick = { ship: me.shipDesign as SC2ShipDesign, color: me.colorScheme as SC2ColorScheme, ability: me.ability as SC2AbilityId };
    // Back from a refresh, or a saved race that already says who flies what.
    if (me?.ready || this.state.loadedSave) this.page = "crew";
    this.el.addEventListener("click", this.onClick);
    this.el.addEventListener("pointerdown", this.onDown);
    this.el.addEventListener("pointermove", this.onMove);
    this.el.addEventListener("pointerup", this.onUp);
    this.el.addEventListener("pointercancel", this.onUp);
    this.el.addEventListener("wheel", this.onWheel, { passive: true });
    document.addEventListener("keydown", this.onKey);
    room.onStateChange(this.onState);
    this.offLoadFailed = room.onMessage(SC2Msg.LOAD_FAILED, () => {
      play("bad");
      flashToast(root, "That saved race can't be opened.");
    });
    for (const src of DEMO_ART) new Image().src = src;
    installAudioUnlock();
    wantMusic(true);
    const race = takeReopening();
    if (race && this.isHost()) {
      this.page = "crew";
      this.loadPaused();
    }
    this.paint();
  }

  /** Carry on with the race that was saved when it was paused. */
  private loadPaused(): void {
    const race = loadPausedRace();
    if (!race) return;
    this.room.send(LobbyMsg.LOAD, race.save);
    movePausedRace(this.state.roomCode);
  }

  unmount(): void {
    document.removeEventListener("keydown", this.onKey);
    this.room.onStateChange.remove(this.onState);
    this.offLoadFailed?.();
    wantMusic(false);
    this.el.remove();
  }

  private onState = (): void => {
    const me = this.me();
    if (!me) return;
    if (this.state.loadedSave && this.page !== "crew") {
      this.waiting = "";
      this.page = "crew";
    } else if (this.page === "ability" && !this.state.config.abilitiesOn) this.finishPicks();
    if (this.waiting) {
      const p = this.waiting;
      if (me[FIELD[p]] === this.pick[p]) this.next(p);
      else if (this.takenBy(p, this.pick[p])) this.waiting = ""; // someone was faster: the bay now says who
    }
    if (this.openBay && !this.state.players.has(this.openBay)) this.openBay = "";
    if (!this.isHost() && this.page === "saves") this.page = "crew";
    if (this.asking === "launch" && (!this.isHost() || !this.mustAsk())) this.asking = "";
    this.paint();
  };

  // ---- choosing ------------------------------------------------------------

  private list(p: Picker): readonly string[] {
    return p === "ship" ? SC2_SHIP_DESIGNS : p === "color" ? SC2_COLOR_SCHEMES : SC2_ABILITIES;
  }

  /** A saved race is waiting: who still has to join before it can launch? */
  private stagedLine(): string {
    if (!this.hostFlies()) return `Saved race. Its pilots are ${escapeHtml(names([...this.state.savedPilots]))}. To open it, host with one of those names.`;
    const missing = this.missing();
    return missing.length ? `Not here yet: ${escapeHtml(names(missing))}. This race has a new code: send it to them.` : "Saved race loaded. Everyone's here!";
  }

  /** Pilots of the staged saved race who aren't here: a computer flies for them. */
  private missing(): string[] {
    if (!this.state.loadedSave) return [];
    const here = new Set(this.crew().map((p) => p.nickname.toLowerCase()));
    return [...this.state.savedPilots].filter((n) => !here.has(n.toLowerCase()));
  }

  /** People the race can't start with: still choosing, or with no ship in the saved race. (The room has the same rule.) */
  private leftOut(): SC2Player[] {
    const pilots = this.state.loadedSave ? new Set([...this.state.savedPilots].map((n) => n.toLowerCase())) : null;
    return this.crew().filter((p) => !p.isBot && !p.isHost && (pilots ? !pilots.has(p.nickname.toLowerCase()) : !p.ready));
  }

  private hostFlies(): boolean {
    const host = this.crew().find((p) => p.isHost)?.nickname.toLowerCase() ?? "";
    return !this.state.loadedSave || [...this.state.savedPilots].some((n) => n.toLowerCase() === host);
  }

  private mustAsk(): boolean {
    return this.missing().length > 0 || this.leftOut().length > 0;
  }

  /** Who already has this color or ability ("" = it's free). Ships can be shared. */
  private takenBy(p: Picker, value: string): string {
    if (p === "ship" || (p === "ability" && this.state.config.duplicateAbilities)) return "";
    return this.crew().find((o) => o.sessionId !== this.ctx.mySessionId && o[FIELD[p]] === value)?.nickname ?? "";
  }

  /** `dragged` is how far (px) a swipe had already pulled the bay. */
  private move(by: number, dragged = 0): void {
    const p = this.page;
    if ((p !== "ship" && p !== "color" && p !== "ability") || this.waiting || this.asking || !by) return;
    (this.pick as Record<Picker, string>)[p] = around(this.list(p), this.pick[p] as string, by);
    play("hop", 3);
    this.paint();
    const from = by > 0 ? "from-right" : "from-left";
    for (const b of this.el.querySelectorAll("button.sc2-bay > *")) b.classList.add(from);
    this.settle(dragged + Math.sign(by) * this.bayWidth());
  }

  private bayWidth(): number {
    return this.el.querySelector<HTMLElement>(".sc2-bay.reel")?.offsetWidth ?? 0;
  }

  /** Let the big bay's row of ships roll from `px` off centre to rest. */
  private settle(px: number): void {
    this.el.classList.remove("settling");
    this.el.style.setProperty("--drag", `${px}px`);
    void this.el.offsetWidth; // start from there, not from wherever it was
    this.el.classList.add("settling");
    this.el.style.setProperty("--drag", "0px");
  }

  private select(): void {
    const p = this.page as Picker;
    if (this.waiting || this.takenBy(p, this.pick[p])) return;
    play("good");
    if (this.me()?.[FIELD[p]] === this.pick[p]) this.next(p);
    else {
      this.waiting = p;
      this.room.send(SC2Msg.PICK, { [FIELD[p]]: this.pick[p] });
    }
    this.paint();
  }

  private next(p: Picker): void {
    this.waiting = "";
    if (p === "ship") {
      // Start on a color nobody has.
      this.page = "color";
      this.pick.color = (this.me()?.colorScheme ?? this.pick.color) as SC2ColorScheme;
    } else if (p === "color" && this.state.config.abilitiesOn) {
      this.page = "ability";
      this.pick.ability = (this.me()?.ability || this.pick.ability) as SC2AbilityId;
    } else this.finishPicks();
  }

  private finishPicks(): void {
    this.waiting = "";
    this.page = "crew";
    this.room.send(SC2Msg.PICK, { ready: true });
  }

  private back(): void {
    play("tick");
    this.asking = "";
    this.openBay = "";
    if (this.page === "color") this.page = "ship";
    else if (this.page === "ability") this.page = "color";
    else if (this.page === "deck") this.page = "rules";
    else if (this.page === "rules" || this.page === "saves") this.page = "crew";
    else this.asking = "leave";
    this.paint();
  }

  // ---- input ---------------------------------------------------------------

  private onClick = (ev: Event): void => {
    if (this.dragged) {
      this.dragged = false; // the end of a swipe isn't a tap
      return;
    }
    const btn = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-go]");
    if (!btn || btn.disabled) return;
    const { go, value } = btn.dataset;
    switch (go) {
      case "step":
        return this.move(Number(value));
      case "select":
        return this.select();
      case "back":
        return this.back();
      case "stay":
        this.asking = "";
        break;
      case "leave":
        return this.ctx.leave();
      case "reship":
        this.page = "ship";
        this.room.send(SC2Msg.PICK, { ready: false });
        break;
      case "rules":
      case "deck":
      case "saves":
        this.page = go;
        break;
      case "launch":
        if (this.mustAsk()) {
          this.asking = "launch";
          break;
        }
        play("warp");
        return this.room.send(LobbyMsg.START, {});
      case "launchnow": {
        const ids = this.leftOut().map((p) => p.sessionId);
        this.asking = "";
        play("warp");
        if (ids.length) this.room.send(SC2Msg.LEAVE_BEHIND, { ids });
        this.room.send(LobbyMsg.START, {});
        return this.paint();
      }
      case "copy":
        return void this.copyLink();
      case "bay":
        this.openBay = this.openBay === value ? "" : value!;
        break;
      case "addbot":
        play("good");
        return this.room.send(LobbyMsg.ADD_BOT, { level: "easy" });
      case "botlevel": {
        const bot = this.state.players.get(value!) as unknown as SC2Player | undefined;
        if (bot) this.room.send(SC2Msg.PICK, { sessionId: value, botLevel: bot.botLevel === "sneaky" ? "easy" : "sneaky" });
        return play("tick");
      }
      case "kick":
        this.openBay = "";
        return this.room.send(LobbyMsg.KICK, { sessionId: value });
      case "rule":
        this.rule = value!;
        break;
      case "less":
      case "more":
        return this.changeRule(value!, go === "more" ? 1 : -1);
      case "card": {
        const off = new Set([...this.state.config.disabledCards]);
        if (!off.delete(Number(value))) off.add(Number(value));
        this.room.send(SC2Msg.CONFIG, { key: "disabledCards", value: [...off] });
        return play("card");
      }
      case "allcards":
        return this.room.send(SC2Msg.CONFIG, { key: "disabledCards", value: [] });
      case "load": {
        const slot = loadSaveSlots(SAVES_KEY).find((s) => s.id === value);
        if (slot) this.room.send(LobbyMsg.LOAD, slot.save);
        return play("good");
      }
      case "loadpaused":
        this.loadPaused();
        return play("good");
      case "erasepaused":
        clearPausedRace();
        break;
      case "unload":
        return this.room.send(LobbyMsg.LOAD, null);
      case "erase":
        writeSaveSlots(SAVES_KEY, loadSaveSlots(SAVES_KEY).filter((s) => s.id !== value));
        break;
      default:
        return;
    }
    play("tick");
    this.paint();
  };

  private changeRule(key: string, dir: number): void {
    const s = SC2_SETTINGS.find((x) => x.key === key);
    if (!s || !this.isHost()) return;
    this.rule = key;
    const cur = this.ruleValue(key);
    let value: unknown = cur;
    if (s.kind === "number") value = Math.min(s.max, Math.max(s.min, (cur as number) + dir * s.step));
    else if (s.kind === "bool") value = !cur;
    else if (s.kind === "choice") value = s.options[Math.min(s.options.length - 1, Math.max(0, s.options.findIndex((o) => o.value === cur) + dir))]!.value;
    play("tick");
    if (value !== cur) this.room.send(SC2Msg.CONFIG, { key, value });
    this.paint();
  }

  private ruleValue(key: string): unknown {
    const c = this.state.config;
    if (key === "deckReshuffles") return c.deckReshuffles < 0 ? "unlimited" : c.deckReshuffles;
    return (c as unknown as Record<string, unknown>)[key];
  }

  /** A carousel: the ships in the big bay follow the finger, and letting go past SWIPE_PX moves on. */
  private onDown = (ev: PointerEvent): void => {
    this.dragged = false;
    if (!(ev.target as HTMLElement).closest(".sc2-bays-stage")) return;
    if (this.waiting || this.asking) return;
    if (this.page === "ship" || this.page === "color" || this.page === "ability") this.dragFrom = { x: ev.clientX, id: ev.pointerId };
  };
  private onMove = (ev: PointerEvent): void => {
    if (this.dragFrom?.id !== ev.pointerId) return;
    const dx = ev.clientX - this.dragFrom.x;
    if (Math.abs(dx) > 8) this.dragged = true;
    this.el.classList.remove("settling");
    this.el.style.setProperty("--drag", `${this.pull(dx)}px`);
  };
  private onUp = (ev: PointerEvent): void => {
    if (this.dragFrom?.id !== ev.pointerId) return;
    const dx = ev.clientX - this.dragFrom.x;
    this.dragFrom = null;
    if (ev.type === "pointerup" && Math.abs(dx) >= SWIPE_PX) this.move(dx < 0 ? 1 : -1, this.pull(dx));
    else this.settle(this.pull(dx));
  };
  private pull(dx: number): number {
    const w = this.bayWidth();
    return Math.max(-w, Math.min(w, dx));
  }
  private onWheel = (ev: WheelEvent): void => {
    const d = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
    // One notch (or one trackpad flick) is one ship.
    if (Math.abs(d) < 8 || ev.timeStamp - this.wheelAt < 220) return;
    this.wheelAt = ev.timeStamp;
    this.move(d > 0 ? 1 : -1);
  };
  private onKey = (ev: KeyboardEvent): void => {
    if (ev.key === "Escape") return this.back();
    if (ev.key === "ArrowRight") this.move(1);
    else if (ev.key === "ArrowLeft") this.move(-1);
    else if (ev.key === "Enter" && (this.page === "ship" || this.page === "color" || this.page === "ability") && !this.asking) {
      if ((document.activeElement as HTMLElement | null)?.dataset?.go) return; // that button has it
      this.select();
    }
  };

  private async copyLink(): Promise<void> {
    const url = `${location.origin}${location.pathname}?code=${encodeURIComponent(this.state.roomCode)}`;
    let ok = false;
    try {
      await navigator.clipboard.writeText(url);
      ok = true;
    } catch {
      try {
        await navigator.share({ text: url });
        ok = true;
      } catch {
        /* no clipboard and no share sheet: the code is on screen */
      }
    }
    play(ok ? "good" : "bad");
    this.note = ok ? "Copied!" : "Read them the code";
    this.paint();
    setTimeout(() => {
      this.note = "";
      if (this.el.isConnected) this.paint();
    }, 2000);
  }

  // ---- drawing -------------------------------------------------------------

  private paint(): void {
    if (!this.me()) return;
    const p = this.page;
    const body = p === "ship" || p === "color" || p === "ability" ? this.pickerHtml(p) : p === "crew" ? this.crewHtml() : this.consoleHtml(p);
    const html = body + (this.asking === "leave" ? this.leaveHtml() : this.asking === "launch" ? this.launchHtml() : "");
    if (html === this.painted) return;
    this.painted = html;
    const scroll = this.el.querySelector(".sc2-scroll")?.scrollTop ?? 0;
    const had = this.el.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    const focus = had?.dataset.go ? `[data-go="${had.dataset.go}"]${had.dataset.value ? `[data-value="${CSS.escape(had.dataset.value)}"]` : ""}` : "";
    this.el.className = `sc2-screen sc2-hangarscreen ${p}`;
    this.el.innerHTML = html;
    const sc = this.el.querySelector(".sc2-scroll");
    if (sc) sc.scrollTop = scroll;
    // Only the scene in the middle plays; its neighbours wait on their best moment.
    const calm = matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.el.querySelectorAll<HTMLElement>(".sc2-demo").forEach((d, i) => playDemo(d, calm || i !== 1));
    if (focus) this.el.querySelector<HTMLElement>(focus)?.focus({ preventScroll: true });
  }

  /** The painted room with its sign lettered and something in each bay. */
  private roomHtml(title: string, bays: string): string {
    return `<div class="sc2-backwall" aria-hidden="true"></div>
      <h1 class="sc2-sr">${title}</h1>
      <div class="sc2-bays-stage"><div class="sc2-sign" aria-hidden="true"><span class="sc2-chrome">${title}</span></div>${bays}</div>`;
  }

  private pickerHtml(p: Picker): string {
    const all = this.list(p);
    const cur = this.pick[p] as string;
    const look = (v: string, big: boolean): string => {
      if (p === "ability" && big) return demoHtml(v as SC2AbilityId, this.pick.ship, this.pick.color, shipSvg);
      if (p === "ability") return `<img class="sc2-bayicon" src="${ART}/ui/ability_${v}.webp" alt="" width="128" height="128" draggable="false">`;
      return bayShip(p === "ship" ? v : this.pick.ship, p === "ship" ? this.pick.color : v, big);
    };
    const name = (v: string): string =>
      p === "ship" ? SC2_SHIP_INFO[v as SC2ShipDesign].label : p === "color" ? SC2_COLOR_INFO[v as SC2ColorScheme].label : SC2_ABILITY_INFO[v as SC2AbilityId].label;
    const by = this.takenBy(p, cur);
    // The big bay is a carousel: the one before and the one after wait just out of sight.
    const cell = (v: string, big: boolean, at = 0): string => {
      const off = this.takenBy(p, v);
      return `<div class="sc2-bayin ${off ? "taken" : ""}" style="--at:${at}">${look(v, big)}${off ? `<b class="sc2-stamp">Taken</b>` : ""}</div>`;
    };
    let bays = `<div class="sc2-bay big reel">${[-1, 0, 1].map((at) => cell(around(all, cur, at), true, at)).join("")}</div>`;
    for (let i = 1; i <= 5; i++) {
      const v = around(all, cur, i);
      const off = this.takenBy(p, v);
      bays += `<button class="sc2-bay b${i}" data-go="step" data-value="${i}" aria-label="${escapeAttr(name(v) + (off ? `, taken by ${off}` : ""))}">${cell(v, false)}</button>`;
    }
    const pips = all.map((v) => `<i class="${v === cur ? "on" : ""}"></i>`).join("");
    const select = `<button class="sc2-framebtn sc2-go" data-go="select" ${by || this.waiting ? "disabled" : ""}>Select</button>`;
    const back = `<button class="sc2-framebtn" data-go="back">${p === "ship" ? "Leave" : "Back"}</button>`;
    // Colors show no name or swatches: the ship itself says it all (screen readers still get the name).
    const plate =
      p === "color"
        ? `<span class="sc2-sr" aria-live="polite">${escapeHtml(name(cur))}</span>${select}`
        : `<div class="sc2-nameplate" aria-live="polite"><b>${escapeHtml(name(cur))}</b><span class="sc2-pips" aria-hidden="true">${pips}</span></div>`;
    const line = by ? `${escapeHtml(by)} is flying with this one.` : p === "ability" ? `<span>${escapeHtml(SC2_ABILITY_INFO[cur as SC2AbilityId].desc)}</span>${usesHtml(SC2_ABILITY_INFO[cur as SC2AbilityId].uses)}` : "";
    return `${this.roomHtml(TITLE[p], bays)}
      <div class="sc2-hud">
        <div class="sc2-picker">
          <button class="sc2-arrow left" data-go="step" data-value="-1" aria-label="Previous"></button>
          ${plate}
          <button class="sc2-arrow" data-go="step" data-value="1" aria-label="Next"></button>
        </div>
        ${p === "ship" ? "" : `<p class="sc2-hudline">${line}</p>`}
        <div class="sc2-hudbtns">
          ${back}${p === "color" ? "" : select}
        </div>
      </div>`;
  }

  private crewHtml(): string {
    const s = this.state;
    const me = this.me()!;
    const host = this.isHost();
    const others = this.crew().filter((p) => p !== me);
    const staged = !!s.loadedSave;
    let bays = `<div class="sc2-bay big"><div class="sc2-bayin">${bayShip(me.shipDesign, me.colorScheme, true)}</div></div>`;
    for (let i = 1; i <= 5; i++) {
      const p = others[i - 1];
      if (p) {
        const status = !p.connected ? "Lost signal" : p.isBot ? (p.botLevel === "sneaky" ? "Sneaky CPU" : "Easy CPU") : p.ready || staged ? "Ready" : "Choosing";
        const inner = `<div class="sc2-bayin">${bayShip(p.shipDesign, p.colorScheme, false)}</div><span class="sc2-baytag ${status === "Choosing" || !p.connected ? "wait" : ""}"><b>${escapeHtml(p.nickname)}</b>${status}</span>`;
        bays += host
          ? `<button class="sc2-bay b${i} ${this.openBay === p.sessionId ? "open" : ""}" data-go="bay" data-value="${escapeAttr(p.sessionId)}" aria-label="${escapeAttr(`${p.nickname}, ${status}. Options`)}">${inner}</button>`
          : `<div class="sc2-bay b${i}">${inner}</div>`;
      } else if (i <= s.maxPlayers - 1) {
        bays +=
          host && !staged
            ? `<button class="sc2-bay b${i} empty" data-go="addbot" data-value="${i}" aria-label="Add a computer player"><span class="sc2-plus">+</span><span class="sc2-baytag">Add CPU</span></button>`
            : `<div class="sc2-bay b${i} empty"><span class="sc2-baytag">Open</span></div>`;
      }
    }
    const open = host ? others.find((p) => p.sessionId === this.openBay) : undefined;
    const need = s.minPlayers - s.players.size;
    const choosing = others.filter((p) => !p.isBot && !p.ready && !staged).length;
    const hostName = this.crew().find((p) => p.isHost)?.nickname ?? "the host";
    const line = staged
      ? this.stagedLine()
      : need > 0
        ? "Share the code with a friend, or add a CPU."
        : choosing
          ? `${choosing} pilot${choosing === 1 ? " is" : "s are"} still choosing.`
          : host
            ? "Everyone's ready!"
            : `Waiting for ${escapeHtml(hostName)} to launch.`;
    const controls = open
      ? `<div class="sc2-hudbtns"><b class="sc2-hudname">${escapeHtml(open.nickname)}</b>
          ${open.isBot && !staged ? `<button class="sc2-framebtn" data-go="botlevel" data-value="${escapeAttr(open.sessionId)}">${open.botLevel === "sneaky" ? "Sneaky" : "Easy"}</button>` : ""}
          <button class="sc2-framebtn sc2-danger" data-go="kick" data-value="${escapeAttr(open.sessionId)}">Remove</button>
          <button class="sc2-framebtn" data-go="bay" data-value="${escapeAttr(open.sessionId)}">Done</button></div>`
      : `<div class="sc2-hudbtns">
          <button class="sc2-framebtn" data-go="back">Leave</button>
          ${staged ? (host ? `<button class="sc2-framebtn" data-go="unload">Cancel race</button>` : "") : `<button class="sc2-framebtn" data-go="reship">My ship</button><button class="sc2-framebtn" data-go="rules">Rules</button>`}
          ${host && !staged && (loadSaveSlots(SAVES_KEY).length || loadPausedRace()) ? `<button class="sc2-framebtn" data-go="saves">${icon("icon_save", 24)} Saved</button>` : ""}
        </div>`;
    return `${this.roomHtml(TITLE.crew, bays)}
      <div class="sc2-hud">
        <div class="sc2-coderow"><span>Code</span><b class="sc2-code">${escapeHtml(s.roomCode)}</b><button class="sc2-framebtn" data-go="copy">${this.note || "Copy link"}</button></div>
        <p class="sc2-hudline">${line}</p>
        ${host ? artButton("launch", "launch", "Launch", staged ? !this.hostFlies() : need > 0) : ""}
        ${controls}
      </div>`;
  }

  /** Rules, deck and saved races: read on the control room's big screen. */
  private consoleHtml(p: "rules" | "deck" | "saves"): string {
    const host = this.isHost();
    const c = this.state.config;
    const off = new Set([...c.disabledCards]);
    let body = "";
    let line = "";
    let extra = "";
    if (p === "rules") {
      const rows = SC2_SETTINGS.map((s) => {
        let ctl: string;
        if (s.kind === "cardList") ctl = `<button class="sc2-framebtn" data-go="deck" aria-label="Card deck">${DECK_SIZE - off.size} of ${DECK_SIZE}</button>`;
        else if (s.kind === "bool") {
          const on = this.ruleValue(s.key) === true;
          ctl = `<button class="sc2-switch" role="switch" aria-checked="${on}" aria-label="${escapeAttr(s.label)}" data-go="more" data-value="${s.key}" ${host ? "" : "disabled"}></button>`;
        } else {
          const v = this.ruleValue(s.key);
          const text = s.kind === "number" ? String(v) : (s.options.find((o) => o.value === v)?.label ?? String(v));
          const at = s.kind === "number" ? [v === s.min, v === s.max] : [s.options[0]!.value === v, s.options[s.options.length - 1]!.value === v];
          ctl = `<span class="sc2-step"><button class="sc2-arrow left" data-go="less" data-value="${s.key}" aria-label="Less: ${escapeAttr(s.label)}" ${!host || at[0] ? "disabled" : ""}></button><b>${escapeHtml(text)}</b><button class="sc2-arrow" data-go="more" data-value="${s.key}" aria-label="More: ${escapeAttr(s.label)}" ${!host || at[1] ? "disabled" : ""}></button></span>`;
        }
        return `<div class="sc2-rule ${this.rule === s.key ? "on" : ""}"><button class="sc2-rulename" data-go="rule" data-value="${s.key}">${escapeHtml(s.label)}</button>${ctl}</div>`;
      }).join("");
      body = `<div class="sc2-rules">${rows}</div>`;
      line = SC2_SETTINGS.find((s) => s.key === this.rule)?.hint ?? "";
      if (!host) line = `${line} The host sets the rules.`;
    } else if (p === "deck") {
      body = `<div class="sc2-deckgrid">${Object.values(SC2_CARD_INFO)
        .sort((a, b) => a.id - b.id)
        .map(
          (k) =>
            `<button class="sc2-minicard ${off.has(k.id) ? "off" : ""}" data-go="card" data-value="${k.id}" aria-pressed="${!off.has(k.id)}" ${host ? "" : "disabled"}><img src="${cardArt(k.id)}" alt="" loading="lazy" draggable="false"><span>${escapeHtml(k.name)}${k.copies > 1 ? ` x${k.copies}` : ""}</span></button>`,
        )
        .join("")}</div>`;
      line = host ? `${DECK_SIZE - off.size} of ${DECK_SIZE} cards are in. Tap a card to take it out or put it back.` : `${DECK_SIZE - off.size} of ${DECK_SIZE} cards are in.`;
      if (host && off.size) extra = `<button class="sc2-framebtn" data-go="allcards">All cards in</button>`;
    } else {
      const slots = loadSaveSlots(SAVES_KEY);
      const paused = loadPausedRace();
      const pausedRow = paused
        ? `<div class="sc2-saverow"><span><b>Paused race</b>${escapeHtml(paused.label.replace(" — ", ", "))}<br>${escapeHtml(when(paused.savedAt))}</span><button class="sc2-framebtn" data-go="loadpaused">Load</button><button class="sc2-framebtn sc2-danger" data-go="erasepaused">Delete</button></div>`
        : "";
      body = `<div class="sc2-savelist">${pausedRow}${slots
        .map(
          (s) =>
            `<div class="sc2-saverow"><span><b>${escapeHtml(s.label.replace(" — ", ", "))}</b>${escapeHtml(new Date(s.savedAt).toLocaleDateString())}</span><button class="sc2-framebtn" data-go="load" data-value="${escapeAttr(s.id)}">Load</button><button class="sc2-framebtn sc2-danger" data-go="erase" data-value="${escapeAttr(s.id)}">Delete</button></div>`,
        )
        .join("")}</div>`;
      line = slots.length || paused ? "Load one, then have the pilots join with the same names. A computer flies for anyone missing." : "No saved races.";
    }
    return `<div class="sc2-console" aria-hidden="true"></div>
      <div class="sc2-consolepanel wide"><h1 class="sc2-chrome">${TITLE[p]}</h1>
        <div class="sc2-scroll">${body}</div>
        <p class="sc2-hudline">${escapeHtml(line)}</p>
        <div class="sc2-hudbtns">${extra}<button class="sc2-framebtn sc2-go" data-go="back">Done</button></div>
      </div>`;
  }

  /** "Start without them?": who, and what happens to them. */
  private launchHtml(): string {
    const missing = this.missing();
    const out = this.leftOut();
    const staged = !!this.state.loadedSave;
    const all = names([...missing, ...out.map((p) => p.nickname)]);
    const alone = !staged && this.state.players.size - out.length < this.state.minPlayers;
    const why: string[] = [];
    if (missing.length) why.push(`A computer flies for ${names(missing)}.`);
    if (out.length) why.push(staged ? `${names(out.map((p) => p.nickname))} ${out.length === 1 ? "has" : "have"} no ship in this race.` : `${names(out.map((p) => p.nickname))} ${out.length === 1 ? "is" : "are"} still choosing.`);
    if (alone) why.push("Without them you'd race alone. Add a CPU, or wait.");
    const title = alone ? "Not enough pilots" : `Start without ${all}?`;
    return `<div class="sc2-ask" role="alertdialog" aria-label="${escapeAttr(title)}"><div class="sc2-modal"><h2 class="sc2-chrome">${escapeHtml(title)}</h2>
      ${why.map((w) => `<p>${escapeHtml(w)}</p>`).join("")}
      <div class="sc2-hudbtns"><button class="sc2-framebtn" data-go="stay">Wait</button>${alone ? "" : `<button class="sc2-framebtn sc2-go" data-go="launchnow">Start</button>`}</div></div></div>`;
  }

  private leaveHtml(): string {
    return `<div class="sc2-ask" role="alertdialog" aria-label="Leave the hangar?"><div class="sc2-modal"><h2 class="sc2-chrome">Leave the hangar?</h2>
      <div class="sc2-hudbtns"><button class="sc2-framebtn" data-go="stay">Stay</button><button class="sc2-framebtn sc2-danger" data-go="leave">Leave</button></div></div></div>`;
  }
}

/** "Ben", "Ben and Cy", "Ben, Cy and Dee". */
export function names(list: string[]): string {
  return list.length < 2 ? (list[0] ?? "") : `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}

/** When a race was saved, in this device's own style. */
export function when(at: number): string {
  return new Date(at).toLocaleString(undefined, { weekday: "short", hour: "numeric", minute: "2-digit", month: "short", day: "numeric" });
}

/** One light per use, like the lights on a ship's tag in the race. */
function usesHtml(uses: number | null): string {
  const light = `<img src="${ART}/ui/ui_charge_pip_on.png" alt="" width="16" height="16">`;
  return `<span class="sc2-uses">${light.repeat(uses ?? 1)}<b>${uses === null ? "Always on" : `${uses} uses`}</b></span>`;
}

export function bayShip(design: string, scheme: string, big: boolean): string {
  return `<svg class="sc2-bayship" viewBox="-36 -36 72 72" aria-hidden="true">${shipSvg(design, scheme, big)}</svg>`;
}
