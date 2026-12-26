/** Before the deal: which card, how official, how long; then the set table with everybody's place cards. */
import "./mahjongg.css";
import type { Room } from "@colyseus/sdk";
import {
  computerLevel, LobbyMsg, MAHJONGG_COMPUTERS, type MahjonggClock, type MahjonggComputers, type MahjonggConfig, MahjonggEngine as M, type MahjonggLevel, MAHJONGG_CARD_IDS, MAHJONGG_EMBLEMS, MAHJONGG_LEVELS, MahjonggMsg, type MahjonggPlayer, type MahjonggState,
} from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import type { GameView, GameViewContext } from "../../framework/GameView.js";
import { type Choice, chooserHtml, wireReel } from "./chooser.js";
import { listed } from "./controls.js";
import { paper, placeCard, row, terrace, topBar } from "./front.js";
import { face } from "./people.js";
import { LEAGUE_CREDIT, leagueLink } from "./league.js";
import { prefs, setPrefs } from "./prefs.js";
import { forgetTable, keepTable, keptTable, takePlan } from "./saves.js";
import { btn, round } from "./scene.js";
import { LEVEL_WORDS, neededFrom, tableLine } from "./words.js";
import { printed } from "./cardPaper.js";
import { helpSheet } from "./sheets.js";
import { tileHtml } from "./tiles.js";

/** "league": what everybody confirms before a table with a League card opens. */
type Page = "league" | "card" | "rules" | "length" | "table";
const ORDER: readonly Page[] = ["card", "rules", "length", "table"];
const COMPUTERS = Object.keys(MAHJONGG_COMPUTERS);
/** How the free chairs play, as the host picks it. */
const PLAY: [MahjonggComputers, string][] = [["easy", "All gently"], ["themselves", "As themselves"], ["hard", "All sharply"]];

/** On a narrow screen every computer's card has it on two lines, not only the ones where it doesn't fit. */
const plays = (level: MahjonggLevel): string => `<span class="part">computer<i>, </i></span><span class="part">${LEVEL_WORDS[level][1]}</span>`;

export class LobbyScreen implements GameView {
  private room!: Room<any, MahjonggState>;
  private ctx!: GameViewContext;
  private el!: HTMLElement;
  private page: Page = "table";
  private reel = { move: (_: number) => undefined as void };
  private painted = "";
  private sheet = "";
  private note = "";

  mount(root: HTMLElement, room: Room<any, any>, ctx: GameViewContext): void {
    this.room = room;
    this.ctx = ctx;
    this.el = document.createElement("div");
    this.el.className = "mj front";
    root.appendChild(this.el);
    const plan = takePlan();
    if (plan?.do === "table") this.page = "card";
    if (plan?.do === "open") {
      const kept = keptTable(plan.code);
      if (kept) {
        room.send(LobbyMsg.LOAD, kept.save);
        keepTable(room.state.roomCode, kept.save); // it lives in this room now
        forgetTable(plan.code);
      }
    }
    const { emblem } = prefs();
    if (emblem !== null) room.send(MahjonggMsg.EMBLEM, { tile: emblem });
    this.el.addEventListener("click", this.onClick);
    document.addEventListener("keydown", this.onKey);
    room.onStateChange(this.paint);
    this.paint();
  }
  unmount(): void {
    document.removeEventListener("keydown", this.onKey);
    this.room.onStateChange.remove(this.paint);
    this.el.remove();
  }

  private get state(): MahjonggState {
    return this.room.state;
  }
  private people(): MahjonggPlayer[] {
    return ([...this.state.players.values()] as MahjonggPlayer[]).sort((a, b) => a.seat - b.seat);
  }
  private isHost(): boolean {
    return this.state.hostSessionId === this.ctx.mySessionId;
  }
  /** Computers that will fill the chairs nobody took. */
  private fillers(): string[] {
    const taken = new Set(this.people().map((p) => p.nickname.toLowerCase()));
    return COMPUTERS.filter((n) => !taken.has(n.toLowerCase())).slice(0, 4 - this.people().length);
  }
  private secret(id = this.state.config.cardId): (M.SecretCardInfo & { title: string }) | null {
    const c = (JSON.parse(this.state.secretCards || "[]") as M.SecretCardInfo[]).find((x) => x.id === id);
    return c ? { ...c, title: `${c.name}${c.year && !c.name.includes(String(c.year)) ? ` ${c.year}` : ""}` } : null;
  }
  private me(): MahjonggPlayer | undefined {
    return this.state.players.get(this.ctx.mySessionId) as MahjonggPlayer | undefined;
  }
  /** People who still have to say that they hold the card. */
  private without(): string[] {
    return this.state.secretCard ? this.people().filter((p) => !p.isBot && !p.hasCard).map((p) => p.nickname) : [];
  }
  private missing(): string[] {
    const here = new Set(this.people().map((p) => p.nickname.toLowerCase()));
    return neededFrom(this.state.loadedSave).filter((n) => !here.has(n.toLowerCase()));
  }

  private choices(): { title: string; now: string; list: Choice[] } {
    const { config } = this.state;
    if (this.page === "card") {
      const about = (id: string): Choice => {
        const card = M.getCard(id);
        return { id, name: card.name, text: `${escapeHtml(card.about)}`, art: `<span class="lines3">${card.hands.slice(0, 3).map((h) => printed(h)).join("")}</span>`, go: "Play with this card" };
      };
      const league = (JSON.parse(this.state.secretCards || "[]") as M.SecretCardInfo[]).map((c): Choice => ({
        id: c.id, name: escapeHtml(this.secret(c.id)!.title), go: "Play with League cards", art: paper("card_closed", 78, 112),
        text: "Everybody holds their own League card. The game never shows it, but it knows the lines, so computers can play and mistakes are caught.",
      }));
      return { title: "Which card?", now: config.cardId, list: [...MAHJONGG_CARD_IDS.map(about), ...league] };
    }
    if (this.page === "rules")
      return {
        title: "How official?",
        now: config.safetyNet ? "learning" : "official",
        list: [
          { id: "learning", name: "Learning table", art: row([31, 32, 33]), go: "Learn as we play", text: "<ul><li>The official rules, with help on top</li><li>The game catches mistakes and says why</li><li>You may take back a tile you put down</li></ul>" },
          { id: "official", name: "Official rules", art: row([28, 30, 29, 27], 42), go: "Play it official", text: "<ul><li>Nobody warns you: a wrong mah jongg ends your hand</li><li>You call dead hands, and you say “jokerless”</li><li>No coach and no taking back</li></ul>" },
        ],
      };
    const n = (hands: number, tile: number[], text: string): Choice => ({ id: String(hands), name: hands === 1 ? "One hand" : `${{ 4: "Four", 8: "Eight", 16: "Sixteen" }[hands]} hands`, art: row(tile, tile.length > 3 ? 42 : 46), text, go: hands === 1 ? "One hand" : `${{ 4: "Four", 8: "Eight", 16: "Sixteen" }[hands]} hands` });
    return { title: "How long?", now: String(config.hands), list: [n(1, [28], "Good for a first evening."), n(4, [28, 30, 29, 27], "Everyone is East once."), n(8, [1, 10, 19], "Everyone is East twice."), n(16, [34, 34, 34], "A whole afternoon.")] };
  }

  private paint = (): void => {
    if (!this.state.players?.size) return;
    if (this.page !== "table" && this.page !== "league" && (!this.isHost() || this.state.loadedSave)) this.page = "table";
    // Everybody, on their own device, before the table opens. The host first chooses the rest.
    const mustSay = this.state.secretCard && !!this.me() && !this.me()!.hasCard;
    if (mustSay && this.page === "table") this.page = "league";
    if (!this.state.secretCard && this.page === "league") this.page = "table";
    let html: string;
    let now = "";
    if (this.page === "table") html = this.tableHtml();
    else if (this.page === "league") html = this.leagueHtml();
    else {
      const c = this.choices();
      now = c.now;
      html = `${chooserHtml(c.title, c.list, "choose", this.page === "length" ? this.clockRow() : "")}${topBar("Back")}`;
    }
    html = terrace(this.page) + html + this.sheetHtml();
    if (html === this.painted) return;
    const reelAt = this.el.querySelector(".pick.now")?.getAttribute("data-id");
    const samePage = this.el.dataset.page === this.page;
    this.painted = html;
    this.el.dataset.page = this.page;
    this.el.innerHTML = html;
    if (this.page !== "table" && this.page !== "league") this.reel = wireReel(this.el, (samePage && reelAt) || now);
  };

  private leagueHtml(): string {
    const c = this.secret();
    return `<form class="paperform league"><div class="paper"><h1>Your own card</h1>${paper("card_open", 178, 120)}
      <p>This table plays with <b>${escapeHtml(c?.title ?? "the League's card")}</b>. Everyone needs their own copy, bought from the National Mah Jongg League. You read the lines there; the game never shows them.</p>
      <p class="fine">${escapeHtml(LEAGUE_CREDIT)}</p>${leagueLink()}</div>
      <div class="row">${this.isHost() ? btn("othercard", "Another card") : ""}${btn("havecard", "I have that card", "main").replace('type="button"', 'type="submit"')}</div></form>${topBar("Leave the table")}`;
  }

  private clockRow(): string {
    const { clock } = this.state.config;
    const o = (v: MahjonggClock, label: string) => `<button type="button" class="opt" data-go="clock" data-v="${v}" aria-pressed="${v === clock}">${label}</button>`;
    return `<div class="under-reel" role="group" aria-label="Clock"><span>Clock</span>${o("none", "None")}${o("relaxed", "Relaxed, a minute a turn")}${o("quick", "Quick, 25 seconds")}</div>`;
  }

  private tableHtml(): string {
    const s = this.state;
    const all = this.people();
    const me = all.findIndex((p) => p.sessionId === this.ctx.mySessionId);
    const host = this.isHost();
    const fill = s.loadedSave ? [] : this.fillers();
    const seat = (k: number): string => {
      const i = (Math.max(0, me) + k) % 4;
      const p = all[i];
      const cls = `s${k}`;
      if (!p) {
        const name = fill[i - all.length];
        if (!name) return placeCard({ name: "Free", line: "nobody yet", emblem: null, cls: `${cls} empty` });
        return placeCard({ name, line: plays(computerLevel(name, s.config.level)), emblem: MAHJONGG_COMPUTERS[name]!.emblem, face: face(name), cls: `${cls} empty`, ...(host ? { go: "chair", v: name } : {}) });
      }
      const line = p.isBot ? plays(p.level) : [p.sessionId === this.ctx.mySessionId ? "you" : p.connected ? "here" : "away", p.isHost ? "host" : "", s.secretCard ? (p.hasCard ? "has the card" : "no card yet") : ""].filter(Boolean).join(", ");
      const mine = p.sessionId === this.ctx.mySessionId;
      return placeCard({ name: p.nickname, line, emblem: p.emblem, face: p.isBot ? face(p.nickname) : "", cls, ...(mine || host ? { go: "who", v: p.sessionId } : {}) });
    };
    const missing = this.missing();
    const noCard = this.without();
    const hostName = all.find((p) => p.isHost)?.nickname ?? "the host";
    const middle = s.loadedSave
      ? `<p>${missing.length ? `Your table is still set. Still to come: ${escapeHtml(listed(missing))}.` : "Your table is still set, and everyone is here."}</p>`
      : `${noCard.length ? `<p class="lead">Waiting until ${escapeHtml(listed(noCard))} ${noCard.length > 1 ? "have" : "has"} the card</p>` : ""}<p>${escapeHtml(tableLine(s.config, this.secret()?.title))}.</p>`;
    return `<main class="settable">${[2, 3, 1, 0].map(seat).join("")}
      <section class="invite"><p class="lead">Friends join with this ${s.loadedSave && missing.length ? "new " : ""}code</p><h1 class="bigcode" aria-label="Code ${s.roomCode.split("").join(" ")}">${escapeHtml(s.roomCode)}</h1>
        <button type="button" class="link" data-go="copy">${this.note || "Copy the invitation"}</button>${middle}
        <div class="row">${host ? `${s.loadedSave ? btn("clearsave", "New table") : btn("changetable", "Change")}${btn("start", "Start", "main", missing.length || noCard.length ? "disabled" : "")}` : `<p class="lead" aria-live="polite">Waiting for ${escapeHtml(hostName)} to start</p>`}</div></section></main>${topBar("Leave the table")}`;
  }

  private sheetHtml(): string {
    if (!this.sheet) return "";
    const [kind, v = ""] = this.sheet.split("|");
    const levels = (go: string, now: string) => `<div class="opts">${MAHJONGG_LEVELS.map((l) => `<button type="button" class="opt" data-go="${go}" data-v="${v}|${l}" aria-pressed="${l === now}">${LEVEL_WORDS[l][0]}</button>`).join("")}</div>`;
    let inner = "";
    if (kind === "help") inner = helpSheet(v);
    if (kind === "leave") inner = `<h2>Leave the table?</h2><p>${this.isHost() ? "Somebody else who is here becomes the host." : "You can come back with the same code."}</p><div class="row">${btn("leavenow", "Leave")}</div>`;
    if (kind === "chair") inner = `<div class="who1">${face(v)}<h2>${v}'s chair</h2></div><p>A friend can sit here until you start. Otherwise ${v} plays, a computer. How should the computers on free chairs play?</p><div class="opts">${PLAY.map(([id, label]) => `<button type="button" class="opt" data-go="fill" data-v="${id}" aria-pressed="${id === this.state.config.level}">${label}</button>`).join("")}</div><p class="also">As themselves: Junie plays gently, Mae steadily, Otis sharply.</p>`;
    if (kind === "who") {
      const p = this.state.players.get(v) as MahjonggPlayer | undefined;
      if (!p) return "";
      if (p.sessionId === this.ctx.mySessionId) inner = `<h2>Your tile</h2><p>It stands for you at the table.</p><div class="emblems">${MAHJONGG_EMBLEMS.map((t) => `<button type="button" data-go="emblem" data-v="${t}" aria-pressed="${t === p.emblem}" aria-label="${M.tileName(t)}">${tileHtml(t, { face: "p", quiet: true })}</button>`).join("")}</div>`;
      else if (p.isBot) inner = `<div class="who1">${face(p.nickname)}<h2>${escapeHtml(p.nickname)}</h2></div><p>A computer. It sees only its own tiles, and never the wall or yours. How should it play?</p>${levels("level", p.level)}<div class="row">${btn("kick", "Free this chair", "", `data-v="${p.sessionId}"`)}</div>`;
      else inner = `<h2>${escapeHtml(p.nickname)}</h2><div class="row">${btn("kick", "Ask them to leave", "", `data-v="${p.sessionId}"`)}</div>`;
    }
    return `<div class="sheet"><div role="dialog" aria-modal="true"><div class="paper">${inner}</div>${round("close", "back", "Back").replace('class="round"', 'class="round close"')}</div></div>`;
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape" && this.sheet) {
      this.sheet = "";
      this.paint();
    } else if (this.page !== "table" && !this.sheet && (e.key === "ArrowLeft" || e.key === "ArrowRight")) this.reel.move(e.key === "ArrowRight" ? 1 : -1);
  };

  private onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement;
    if (target.closest("a")) return;
    if (target.closest("form")) ev.preventDefault();
    const b = target.closest<HTMLButtonElement>("[data-go]:not(:disabled)");
    if (!b) {
      if (this.sheet && !target.closest(".sheet > div")) this.sheet = "";
      return this.paint();
    }
    const { go, v = "" } = b.dataset;
    const config = (c: Partial<MahjonggConfig>) => this.room.send(MahjonggMsg.CONFIG, c);
    switch (go) {
      case "prev":
      case "next":
        return this.reel.move(go === "next" ? 1 : -1);
      case "choose":
        if (this.page === "card") config({ cardId: v });
        else if (this.page === "rules") {
          const safetyNet = v === "learning";
          // Gentle company while learning, everybody as themselves at an official table. The host can change it.
          config({ safetyNet, ...(safetyNet !== this.state.config.safetyNet ? { level: safetyNet ? "easy" : "themselves" } : {}) });
        }
        else config({ hands: Number(v) });
        this.page = ORDER[ORDER.indexOf(this.page) + 1]!;
        break;
      case "clock":
        return config({ clock: v as MahjonggClock });
      case "back":
        if (this.page === "table" || this.page === "league" || this.page === "card") {
          if (this.page === "card" && this.el.dataset.came === "table") this.page = "table";
          else this.sheet = "leave";
        } else this.page = ORDER[ORDER.indexOf(this.page) - 1]!;
        break;
      case "havecard":
        this.room.send(MahjonggMsg.OWN_CARD, { have: true });
        this.page = "table";
        return;
      case "othercard":
      case "changetable":
        this.el.dataset.came = "table";
        this.page = "card";
        break;
      case "clearsave":
        this.room.send(LobbyMsg.LOAD, null);
        this.page = "card";
        break;
      case "start":
        return this.room.send(LobbyMsg.START, {});
      case "copy":
        return void this.copy();
      case "chair":
        this.sheet = `chair|${v}`;
        break;
      case "who":
        this.sheet = `who|${v}`;
        break;
      case "fill":
        config({ level: v as MahjonggComputers });
        this.sheet = "";
        break;
      case "level": {
        const [sessionId, level] = v.split("|");
        this.room.send(MahjonggMsg.LEVEL, { sessionId, level });
        this.sheet = "";
        break;
      }
      case "kick":
        this.room.send(LobbyMsg.KICK, { sessionId: v });
        this.sheet = "";
        break;
      case "emblem":
        setPrefs({ emblem: Number(v) });
        this.room.send(MahjonggMsg.EMBLEM, { tile: Number(v) });
        this.sheet = "";
        break;
      case "help":
      case "helppage":
        this.sheet = `help|${v || "turn"}`;
        break;
      case "close":
        this.sheet = "";
        break;
      case "leavenow":
        return this.ctx.leave();
    }
    this.paint();
  };

  private async copy(): Promise<void> {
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
        // the code is on the screen
      }
    }
    this.note = ok ? "Copied. Send it to your friends" : "Read them the four letters";
    this.paint();
    setTimeout(() => {
      this.note = "";
      if (this.el.isConnected) this.paint();
    }, 2600);
  }
}
