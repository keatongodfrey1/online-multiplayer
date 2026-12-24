/**
 * Everything a player can press during the fight: the hand, the few choices that matter right
 * now, and the shop. Tapping a card only lifts it and says what it does. Playing it always
 * takes a second tap, on a target or on a button.
 */
import { FIGHTERS } from "@backbone/shared/games/waterfight/constants";
import { cardFace, icon } from "./cardArt.js";
import { play } from "./sfx.js";
import { inTheAir, myMoment, piles, rivals, type Seat, seatOf, type Table } from "./table.js";
import {
  type AttackBase, attackBases, attackChoices, type AttackExtra, attackExtras, coinsOf, coinValue, stalls, suggestSale, supportsIn, TARGETED_SUPPORTS,
} from "./turn.js";
import { btn, escapeHtml, iconBtn, paint } from "./ui.js";
import { cardDesc, cardName, explain, fighterInfo } from "./words.js";

const EXTRAS: ReadonlySet<string> = new Set(["soaker", "launcher", "triplesplash", "splashzone"]);
const STALLS = { defense: "Defense Depot", mischief: "Mischief Market", attack: "Attack Arsenal" } as const;
const MOVE = "move:";
/** What aiming at somebody would do right now. */
type Aim = Map<number, () => void>;

export class Prompt {
  /** The lifted card: a card kind, or "move:<fighter>" for the signature move. */
  private pick = "";
  private extras = new Set<AttackExtra>();
  /** Choosing who a Redirect goes to, or a second throw with the Soaker. */
  private mode = "";
  /** Somebody whose name was tapped, to read about them. */
  private about = -1;
  private drop = new Set<number>();
  private shopOpen = false;
  private vip = false;
  private look = 0;
  private buying = new Set<number>();
  private selling = new Set<number>();
  private moment = "";
  private sent = 0;
  private t?: Table;
  private busy = false;
  private aim: Aim = new Map();
  private say: HTMLElement;
  private acts: HTMLElement;
  private hand: HTMLElement;
  private mine: HTMLElement;
  private shop: HTMLElement;

  constructor(private dock: HTMLElement, private post: (kind: "move" | "resolve", payload: object) => void, private redraw: () => void) {
    dock.innerHTML = `<div class="wf-ask"><div class="wf-say"></div><div class="wf-acts"></div></div><div class="wf-side"></div><div class="wf-hand" role="group" aria-label="Your hand"></div><div class="wf-shop" hidden></div>`;
    const at = (c: string): HTMLElement => dock.querySelector<HTMLElement>(`.${c}`)!;
    this.say = at("wf-say");
    this.acts = at("wf-acts");
    this.mine = at("wf-side");
    this.hand = at("wf-hand");
    this.shop = at("wf-shop");
  }

  // ---- working out what is possible ----------------------------------------------------------

  private get live(): boolean {
    return !!this.t && !this.busy && myMoment(this.t) && !this.sent;
  }
  private get myTurn(): boolean {
    return this.live && this.t!.waiting === "MOVE";
  }
  private me(): Seat | undefined {
    return this.t && seatOf(this.t, this.t.me);
  }
  private has(kind: string): boolean {
    return !!this.t?.hand.some((c) => c.kind === kind);
  }
  private get base(): AttackBase | undefined {
    return attackBases(this.t?.hand ?? []).find((b) => b === this.pick);
  }
  private canShop(): boolean {
    const m = this.me();
    return this.myTurn && !!m && !m.out && !this.t!.shopped && !m.noShop;
  }
  /** Could this card in hand do something at this moment? */
  private usable(kind: string): boolean {
    const t = this.t!;
    if (!this.live) return false;
    switch (t.waiting) {
      case "MOVE":
        if (this.me()?.out) return false;
        if (attackBases(t.hand).includes(kind as AttackBase)) return true;
        if (EXTRAS.has(kind)) return this.hosts(kind as AttackExtra).length > 0;
        if (supportsIn(t.hand).includes(kind)) return !t.supportUsed;
        return kind === "treasure" && this.canShop();
      case "DEFEND":
        return kind === "wild" || kind === "umbrella" || (kind === "miss" && !t.attack.soaker);
      case "POWER_SAVE":
      case "ATTACKER_RESPOND":
        return kind === "hit" || kind === "wild";
      case "REACT":
        return kind === "towel" || (t.pending !== "SUPPORT" && (kind === "redirect" || kind === "watertrap"));
      case "EXTRA_THROW":
        return kind === "balloon" || kind === "soaker";
      default:
        return t.waiting === "DISCARD";
    }
  }
  private extrasFor(base: AttackBase): AttackExtra[] {
    const t = this.t!;
    const m = this.me()!;
    return attackExtras(t.hand, base, { opponents: rivals(t).length, suddenDeath: t.sudden, sureHit: m.sure || m.cannonball });
  }
  /** Attacks in hand that this add-on goes with. */
  private hosts(extra: AttackExtra): AttackBase[] {
    return attackBases(this.t!.hand).filter((b) => this.extrasFor(b).includes(extra));
  }

  /** Forget half-made choices once their moment has passed, and drop cards that are gone. */
  private tidy(t: Table): void {
    const key = `${t.turnCount}:${t.waiting}:${myMoment(t)}`;
    if (key !== this.moment) {
      this.moment = key;
      this.mode = "";
      this.extras.clear();
      this.drop.clear();
      this.sent = 0;
      if (myMoment(t)) {
        this.pick = "";
        this.about = -1;
        if (t.waiting !== "MOVE") this.closeShop();
      } else if (!this.pickIsCard()) this.pick = "";
      this.vip = false;
      this.buying.clear();
      this.selling.clear();
    }
    if (this.pickIsCard() && !this.has(this.pick)) this.pick = "";
    if (t.shopped) this.buying.clear();
    for (const id of this.buying) if (!t.shop.some((c) => c.id === id)) this.buying.delete(id);
    for (const id of this.selling) if (!t.hand.some((c) => c.id === id)) this.selling.delete(id);
    for (const id of this.drop) if (!t.hand.some((c) => c.id === id)) this.drop.delete(id);
    if (this.base) {
      const ok = this.extrasFor(this.base);
      for (const x of this.extras) if (!ok.includes(x)) this.extras.delete(x);
    } else this.extras.clear();
  }
  private pickIsCard(): boolean {
    return !!this.pick && !this.pick.startsWith(MOVE);
  }

  // ---- drawing ---------------------------------------------------------------------------------

  /** Draws the controls for this table and says who can be aimed at. */
  draw(t: Table, busy: boolean): Set<number> {
    this.t = t;
    this.busy = busy;
    if (!busy) this.tidy(t);
    this.aim = this.aims();
    const { say, acts } = this.message();
    const me = this.me();
    paint(this.say, say);
    paint(this.acts, acts);
    paint(this.mine, me && !t.result ? this.sideHtml(me) : "");
    this.drawHand();
    this.dock.classList.toggle("live", this.live);
    this.dock.classList.toggle("done", !!t.result);
    this.drawShop();
    return new Set(this.aim.keys());
  }

  private aims(): Aim {
    const out: Aim = new Map();
    if (!this.live) return out;
    const t = this.t!;
    const them = rivals(t);
    if (t.waiting === "EXTRA_THROW") {
      for (const o of them) out.set(o.seat, () => this.answer({ kind: "EXTRA", action: "throw", target: o.seat, ...(this.mode === "soaker" ? { soaker: true } : {}) }));
    } else if (t.waiting === "REACT" && this.mode === "redirect") {
      for (const o of them) if (o.seat !== t.me) out.set(o.seat, () => this.answer({ kind: "REACT", action: "redirect", target: o.seat }));
    } else if (t.waiting === "MOVE" && !this.me()?.out) {
      const f = this.pick.startsWith(MOVE) ? fighterInfo(this.pick.slice(MOVE.length)) : undefined;
      if (f?.needs === "opponent") for (const o of them) out.set(o.seat, () => this.move({ kind: "FIGHTER", target: o.seat }));
      else if (TARGETED_SUPPORTS.has(this.pick) && !t.supportUsed) for (const o of them) out.set(o.seat, () => this.move({ kind: "PLAY_SUPPORT", support: this.pick, target: o.seat }));
      else if (this.base) {
        const choices = attackChoices(this.base, this.extras, them.map((o) => ({ seat: o.seat, name: o.name })));
        // One choice for everybody: tapping anybody does it.
        if (choices.length === 1) for (const o of them) out.set(o.seat, () => this.move(choices[0]!.move));
        else if (!this.extras.has("triplesplash")) them.forEach((o, i) => out.set(o.seat, () => this.move(choices[i]!.move)));
      }
    }
    return out;
  }

  private strip(title: string, text = "", cls = ""): string {
    const clock = this.live && this.t!.deadline > 0 ? `<span class="wf-clock">${icon("clock")}<b>${Math.max(0, Math.ceil((this.t!.deadline - Date.now()) / 1000))}</b></span>` : "";
    return `<div class="wf-strip ${cls}"><div><b>${title}</b>${text ? `<span>${text}</span>` : ""}</div>${clock}</div>`;
  }

  private message(): { say: string; acts: string } {
    const t = this.t!;
    const e = escapeHtml;
    if (t.result) return { say: "", acts: "" };
    const name = (seat: number): string => e(seatOf(t, seat)?.name ?? "them");
    if (this.sent) return { say: "", acts: "" };
    if (!this.live) {
      if (this.pickIsCard()) return { say: this.strip(e(cardName(this.pick)), e(cardDesc(this.pick))), acts: "" };
      if (this.about >= 0) return { say: this.aboutHtml(), acts: "" };
      if (this.busy || !t.waiting) return { say: "", acts: "" };
      if (t.waiting === "ROLL") return { say: this.strip("Waiting for the others to roll…"), acts: "" };
      const who = t.waitingOn[0] ?? t.turnSeat;
      const does = { MOVE: "is choosing", SPLASH_DRAW: "is drawing the splash", POWER_SAVE: "missed" }[t.waiting] ?? "is reacting";
      return { say: this.strip(`${name(who)} ${does}…`, "", "quiet"), acts: "" };
    }
    const use = (kind: string, label: string, payload: object, cls = ""): string => btn(`${icon(kind, "", this.me()?.fighter)}${label}`, "answer", { value: JSON.stringify(payload), cls });
    if (this.pickIsCard() && t.waiting !== "MOVE") {
      const m = this.answers(use, name);
      return { say: this.strip(e(cardName(this.pick)), e(cardDesc(this.pick))), acts: m.acts };
    }
    if (t.waiting === "MOVE") return this.turnMessage();
    return this.answers(use, name);
  }

  /** The choices when the game asks something, instead of a turn. */
  private answers(use: (kind: string, label: string, payload: object, cls?: string) => string, name: (seat: number) => string): { say: string; acts: string } {
    const t = this.t!;
    const a = t.attack;
    switch (t.waiting) {
      case "ROLL":
        return { say: this.strip(this.me()?.roll ? "Tie! Roll again" : "Who goes first?", "Highest roll goes first. Everyone else starts with 1 extra card."), acts: use("dice", "Roll the dice", { kind: "ROLL" }, "big dice") };
      case "SPLASH_DRAW":
        return { say: this.strip("Did it hit?"), acts: use("cards", "Draw the splash card", { kind: "DRAW_SPLASH" }, "big") };
      case "POWER_SAVE":
        return {
          say: this.strip("Missed! Save it?", `Turn the miss into a hit on ${name(a.at)}`),
          acts: (this.has("hit") ? use("hit", "Power Throw", { kind: "POWER_SAVE", use: "hit" }, "orange") : "") + (this.has("wild") ? use("wild", "Wild", { kind: "POWER_SAVE", use: "wild_hit" }, "purple") : "") + use("cross", "Let it miss", { kind: "POWER_SAVE", use: "pass" }, "dark"),
        };
      case "DEFEND": {
        const m = this.me()!;
        const wall = m.fighter === "guardian" && m.uses > 0;
        const what = a.kind && a.kind !== "basic" ? cardName(a.kind) : "balloon";
        return {
          say: this.strip("Incoming!", `${name(a.by)}'s ${what}: ${a.damage} damage${a.blocks > 1 ? `, takes ${a.blocks} Dodges` : ""}${a.soaker ? ". Soaker: Dodges don't work" : ""}`, "alert"),
          acts: (this.has("miss") && !a.soaker ? use("miss", "Dodge", { kind: "DEFEND", defense: "miss" }, "cyan") : "")
            + (this.has("umbrella") ? use("umbrella", "Umbrella", { kind: "DEFEND", defense: "umbrella" }, "blue") : "")
            + (this.has("wild") ? use("wild", "Wild", { kind: "DEFEND", defense: "wild_miss" }, "purple") : "")
            + (wall ? use("guardian", FIGHTERS.guardian.move, { kind: "DEFEND", defense: "wall" }, "blue") : "")
            + use("heart", `Take the hit (-${a.damage})`, { kind: "DEFEND", defense: "pass" }, "dark"),
        };
      }
      case "ATTACKER_RESPOND":
        return {
          say: this.strip(`${name(a.at)} is blocking it!`, "Push through the block?"),
          acts: (this.has("hit") ? use("hit", "Power Throw", { kind: "ATTACKER_RESPOND", respond: "hit" }, "orange") : "") + (this.has("wild") ? use("wild", "Wild", { kind: "ATTACKER_RESPOND", respond: "wild_hit" }, "purple") : "") + use("cross", "Let them block it", { kind: "ATTACKER_RESPOND", respond: "pass" }, "dark"),
        };
      case "REACT": {
        const support = t.pending === "SUPPORT";
        const air = inTheAir(t, -1);
        const kind = support ? t.pendingCard : (air?.kind ?? t.pendingCard);
        const x = kind && kind !== "basic" ? explain(kind) : undefined;
        if (this.mode === "redirect") return { say: this.strip("Redirect", "Tap who it goes to instead"), acts: btn("Back", "back", { cls: "dark" }) };
        return {
          say: this.strip(x ? `Incoming ${escapeHtml(x.name)}!` : "Incoming balloon!", x ? escapeHtml(x.desc) : "", "alert"),
          acts: (this.has("towel") ? use("towel", "Towel", { kind: "REACT", action: "towel" }, "yellow") : "")
            + (!support && this.has("redirect") && rivals(t).length ? btn(`${icon("redirect")}Redirect`, "redirect", { cls: "purple" }) : "")
            + (!support && this.has("watertrap") ? use("watertrap", "Water Trap", { kind: "REACT", action: "watertrap" }, "cyan") : "")
            + use("cross", "Let it through", { kind: "REACT", action: "pass" }, "dark"),
        };
      }
      case "EXTRA_THROW":
        return {
          say: this.strip("Throw again!", "Tap who to throw at"),
          acts: (this.has("soaker") ? btn(`${icon("soaker")}Soaker`, "soakermode", { cls: this.mode === "soaker" ? "yellow" : "purple", pressed: this.mode === "soaker" }) : "") + use("cross", "No thanks", { kind: "EXTRA", action: "pass" }, "dark"),
        };
      case "DISCARD":
        return { say: this.strip("Too many cards!", `Tap ${t.discard} to throw away`), acts: btn(`Discard ${this.drop.size}/${t.discard}`, "discard", { cls: "big", off: this.drop.size !== t.discard }) };
      default:
        return { say: "", acts: "" };
    }
  }

  private turnMessage(): { say: string; acts: string } {
    const t = this.t!;
    const m = this.me()!;
    const e = escapeHtml;
    if (m.out) {
      return {
        say: this.strip("Storm Cloud!", m.comebackUsed ? "" : `Land ${Math.max(1, 2 - m.stormHits)} more to get back in`),
        acts: btn(`${icon("balloon")}Splash a random player`, "use", { value: JSON.stringify({ kind: "STORM_THROW" }), cls: "big" }),
      };
    }
    if (this.pick.startsWith(MOVE)) {
      const f = fighterInfo(m.fighter)!;
      const text = `${e(f.desc)} <em>${m.uses} left.</em>`;
      if (f.needs === "opponent") return { say: this.strip(f.move, `${text} Tap who.`), acts: "" };
      if (f.needs === "shopcard") return { say: this.strip(f.move, text), acts: btn(`${icon("shop")}Choose a card`, "vip", { cls: "big yellow" }) };
      return { say: this.strip(f.move, text), acts: btn(`${icon(m.fighter)}Use it`, "use", { value: JSON.stringify({ kind: "FIGHTER" }), cls: "big yellow" }) };
    }
    if (this.about >= 0 && !this.pick) return { say: this.aboutHtml(), acts: "" };
    if (!this.pick) return { say: this.strip("Your turn!", this.has("balloon") ? "Pick a balloon, then tap someone." : "Pick a card."), acts: "" };

    const kind = this.pick;
    const about = (hint: string): string => this.strip(e(cardName(kind)), `${e(kind === "balloon" && m.cannonball ? "Cannonball: 2 damage, can't miss." : cardDesc(kind))}${hint ? ` <em>${hint}</em>` : ""}`);
    if (this.base) {
      const extras = this.extrasFor(this.base);
      const toggles = extras.map((x) => btn(`${icon(x)}${e(cardName(x))}`, "extra", { value: x, cls: `small add ${this.extras.has(x) ? "yellow" : "purple"}`, pressed: this.extras.has(x) })).join("");
      const choices = attackChoices(this.base, this.extras, rivals(t).map((o) => ({ seat: o.seat, name: o.name })));
      const spread = this.base === "flashflood" || this.extras.has("splashzone") || this.extras.has("triplesplash");
      const go = spread ? choices.map((c) => btn(e(c.label), "use", { value: JSON.stringify(c.move), cls: "" })).join("") : "";
      const added = [...this.extras].map((x) => e(cardDesc(x))).join(" ");
      return { say: this.extras.size ? this.strip(`${e(cardName(kind))} + ${[...this.extras].map((x) => e(cardName(x))).join(" + ")}`, `${added} <em>${spread ? "" : "Tap who."}</em>`) : about(spread ? "" : "Tap who."), acts: toggles + go };
    }
    if (EXTRAS.has(kind)) {
      const hosts = this.hosts(kind as AttackExtra);
      return { say: about(""), acts: hosts.map((b) => btn(`${icon(b)}Add to ${e(cardName(b))}`, "addto", { value: `${b}:${kind}`, cls: "purple" })).join("") };
    }
    if (supportsIn(t.hand).includes(kind)) {
      if (t.supportUsed) return { say: about("One support card per turn."), acts: "" };
      if (TARGETED_SUPPORTS.has(kind)) return { say: about("Tap who."), acts: "" };
      return { say: about(""), acts: btn(`${icon(kind)}Use it`, "use", { value: JSON.stringify({ kind: "PLAY_SUPPORT", support: kind }), cls: "big cyan" }) };
    }
    if (kind === "treasure" && this.canShop()) return { say: about(""), acts: btn(`${icon("shop")}Go shopping`, "shop", { cls: "cyan" }) };
    return { say: about(""), acts: "" };
  }

  /** What anyone may know about a player. */
  private aboutHtml(): string {
    const s = seatOf(this.t!, this.about);
    if (!s) return "";
    const f = fighterInfo(s.fighter);
    const now = [s.freeze ? "Draws only 1 card next turn." : "", s.noShop ? "Can't shop next turn." : "", s.cannonball ? "Next throw does 2 and can't miss." : s.sure ? "Next throw can't miss." : ""].filter(Boolean).join(" ");
    return this.strip(escapeHtml(s.seat === this.t!.me ? "You" : s.name) + (f ? `, ${f.name}` : ""), `${f ? `${f.move}: ${escapeHtml(f.desc)} <em>${s.uses} left.</em> ` : `${s.cards} cards. `}${now}`);
  }

  private sideHtml(m: Seat): string {
    const t = this.t!;
    const f = fighterInfo(m.fighter);
    const turn = this.myTurn && !m.out;
    const canMove = turn && !!f && f.when === "free" && m.uses > 0 && !t.fighterMoved;
    return `${f ? `<button type="button" class="wf-key ${canMove ? "on" : ""} ${this.pick.startsWith(MOVE) ? "sel" : ""}" data-go="fighter">${icon(m.fighter)}<b>${escapeHtml(f.move)}</b><i>${m.uses}</i></button>` : ""}
      <button type="button" class="wf-key ${this.canShop() && coinsOf(t.hand) >= t.cost ? "on" : ""}" data-go="shop">${icon("shop")}<b>Shop</b><i class="coins">${coinsOf(t.hand)}</i></button>
      ${turn ? `<button type="button" class="wf-key pass" data-go="pass">${icon("pass")}<b>Pass +1 card</b></button>` : ""}`;
  }

  private drawHand(): void {
    const t = this.t!;
    const loose = this.live && t.waiting === "DISCARD";
    const list = piles(t.hand);
    this.hand.style.setProperty("--n", String(Math.max(1, list.length)));
    this.hand.classList.toggle("crowded", list.length > 7);
    this.hand.classList.toggle("choosing", !!this.pick || loose);
    const cards = t.me < 0 || t.result ? [] : list;
    // Cards stay the same elements from one drawing to the next, so they glide instead of blinking.
    const old = new Map([...this.hand.children].map((e) => [(e as HTMLElement).dataset.v!, e as HTMLElement]));
    cards.forEach(({ kind, ids }, i) => {
      const gone = ids.filter((id) => this.drop.has(id)).length;
      const on = loose ? gone > 0 : this.pick === kind;
      const dim = this.live && t.waiting !== "ROLL" && t.waiting !== "SPLASH_DRAW" && !this.usable(kind);
      const k = cards.length > 1 ? i / (cards.length - 1) - 0.5 : 0;
      const e = old.get(kind) ?? document.createElement("button");
      old.delete(kind);
      if (!e.dataset.v) {
        (e as HTMLButtonElement).type = "button";
        e.dataset.v = kind;
        e.innerHTML = `${cardFace(kind, this.me()?.fighter)}<i class="many"></i>`;
      }
      e.dataset.go = loose ? "drop" : "card";
      e.className = `wf-card${on ? " sel" : ""}${dim ? " dim" : ""}`;
      e.style.setProperty("--r", `${(k * 9).toFixed(1)}deg`);
      e.style.setProperty("--d", (k * k * 4).toFixed(2));
      e.setAttribute("aria-pressed", String(on));
      e.setAttribute("aria-label", `${cardName(kind)}${ids.length > 1 ? `, ${ids.length} of them` : ""}${gone ? `, throwing away ${gone}` : ""}`);
      const n = e.querySelector<HTMLElement>(".many")!;
      n.textContent = gone ? `-${gone}` : String(ids.length);
      n.hidden = !gone && ids.length < 2;
      if (this.hand.children[i] !== e) this.hand.insertBefore(e, this.hand.children[i] ?? null);
    });
    for (const e of old.values()) e.remove();
  }

  /** Tapping a pile marks one more of its cards, and none again once all are marked. */
  private more(marked: Set<number>, kind: string, limit = Infinity): void {
    const ids = this.t!.hand.filter((c) => c.kind === kind).map((c) => c.id);
    const next = ids.find((id) => !marked.has(id));
    if (next !== undefined && marked.size < limit) marked.add(next);
    else for (const id of ids) marked.delete(id);
  }

  // ---- the shop ----------------------------------------------------------------------------------

  private drawShop(): void {
    this.shop.hidden = !this.shopOpen;
    if (!this.shopOpen) return void paint(this.shop, "");
    const t = this.t!;
    const m = this.me();
    const coins = coinsOf(t.hand);
    const open = this.canShop() && coins >= t.cost && !this.vip;
    const cost = this.buying.size * t.cost;
    const paying = coinsOf(t.hand.filter((c) => this.selling.has(c.id)));
    const shelf = stalls(t.shop).map(({ id, cards }) => `<section class="${id}"><h3 class="wf-ink">${STALLS[id]}</h3><div>${cards.map((c) =>
      `<button type="button" class="wf-card ${this.buying.has(c.id) || this.look === c.id ? "sel" : ""} ${this.buying.has(c.id) ? "bought" : ""}" data-go="shelf" data-v="${c.id}" aria-pressed="${this.buying.has(c.id)}" aria-label="${escapeHtml(cardName(c.kind))}">${cardFace(c.kind)}${this.buying.has(c.id) ? `<i class="tick">${icon("check")}</i>` : ""}</button>`).join("") || `<p>Sold out</p>`}</div></section>`).join("");
    const seen = t.shop.find((c) => c.id === this.look);
    const status = this.vip ? "Tap any card to take it for free."
      : this.myTurn && m?.noShop ? "Lemonade Spill: no shopping this turn."
      : this.myTurn && t.shopped ? "You've shopped this turn."
      : this.myTurn && !open ? `Cards cost ${t.cost} coins. You have ${coins} coins in your hand.`
      : open ? "Tap a card to buy it." : "You can shop on your turn.";
    const sell = open && this.buying.size
      ? `<div class="sell"><span>You pay with</span>${piles(t.hand).filter((p) => coinValue(p.kind) > 0).map(({ kind, ids }) => {
          const n = ids.filter((id) => this.selling.has(id)).length;
          return `<button type="button" class="wf-card ${n ? "sel" : "dim"}" data-go="sell" data-v="${kind}" aria-pressed="${n > 0}" aria-label="${escapeHtml(cardName(kind))}, ${coinValue(kind)} coins each, paying with ${n} of ${ids.length}">${cardFace(kind, this.me()?.fighter)}<i class="many">${n}/${ids.length}</i></button>`;
        }).join("")}</div>` : "";
    const extra = paying - cost;
    const act = this.vip
      ? btn(seen ? `Take ${escapeHtml(cardName(seen.kind))}` : "Pick a card", "take", { cls: "big yellow", off: !seen })
      : open && this.buying.size
        ? btn(extra < 0 ? `${-extra} coins short` : `Buy ${this.buying.size} for ${paying}`, "buy", { cls: "big", off: extra < 0 }) : "";
    paint(this.shop, `<header><h2 class="wf-ink">Shop</h2><p class="wf-strip"><span class="coin">${icon("coin")}<b>${t.cost}</b> each</span><span class="coin">You have <b>${coins}</b></span></p>${iconBtn("cross", "closeshop", "Close the shop")}</header>
      <div class="shelf">${shelf}</div>
      <footer><div class="wf-strip info">${seen ? `<b>${escapeHtml(cardName(seen.kind))}</b> ${escapeHtml(cardDesc(seen.kind))}` : status}${extra > 0 && this.buying.size ? `<em>${extra} wasted, no change given</em>` : ""}</div>${sell}${act}</footer>`);
  }
  private closeShop(): void {
    this.shopOpen = false;
    this.vip = false;
    this.look = 0;
    this.buying.clear();
    this.selling.clear();
  }

  // ---- input ---------------------------------------------------------------------------------------

  private move(payload: object): void {
    this.go("move", payload);
  }
  private answer(payload: object): void {
    this.go("resolve", payload);
  }
  private go(kind: "move" | "resolve", payload: object): void {
    play("go");
    this.closeShop();
    this.pick = "";
    this.about = -1;
    this.mode = "";
    this.sent = Date.now();
    const mine = this.sent;
    this.post(kind, payload);
    // Should the room say no, give the choice back.
    setTimeout(() => {
      if (this.sent !== mine) return;
      this.sent = 0;
      this.redraw();
    }, 1600);
    this.redraw();
  }
  /** The room moved on, so a sent choice has been heard. */
  answered(): void {
    this.sent = 0;
  }

  /** Close whatever is open. False when there was nothing. */
  back(): boolean {
    if (this.shopOpen) this.closeShop();
    else if (this.pick || this.mode || this.about >= 0) {
      this.pick = "";
      this.mode = "";
      this.about = -1;
    } else return false;
    this.redraw();
    return true;
  }

  tap(go: string, v: string): void {
    const t = this.t;
    if (!t) return;
    const quiet = (): void => play("tick");
    switch (go) {
      case "seat": {
        const seat = Number(v);
        const hit = this.aim.get(seat);
        if (hit) return hit();
        quiet();
        this.about = this.about === seat ? -1 : seat;
        this.pick = "";
        break;
      }
      case "card":
        play("card");
        this.pick = this.pick === v ? "" : v;
        this.about = -1;
        this.extras.clear();
        break;
      case "drop": {
        play("card");
        this.more(this.drop, v, t.discard);
        break;
      }
      case "discard":
        return this.answer({ kind: "DISCARD", cardIds: [...this.drop] });
      case "extra": {
        quiet();
        const x = v as AttackExtra;
        if (!this.extras.delete(x)) {
          // One way to spread per throw.
          if (x === "triplesplash") this.extras.delete("splashzone");
          if (x === "splashzone") this.extras.delete("triplesplash");
          this.extras.add(x);
        }
        break;
      }
      case "addto": {
        play("card");
        const [base, x] = v.split(":");
        this.pick = base!;
        this.extras = new Set([x as AttackExtra]);
        break;
      }
      case "fighter": {
        quiet();
        const m = this.me();
        const f = m && fighterInfo(m.fighter);
        if (!m || !f) return;
        if (this.myTurn && !m.out && f.when === "free" && m.uses > 0 && !t.fighterMoved) this.pick = this.pick.startsWith(MOVE) ? "" : MOVE + m.fighter;
        else {
          this.pick = "";
          this.about = this.about === m.seat ? -1 : m.seat;
        }
        break;
      }
      case "pass":
        return this.move({ kind: "END_TURN" });
      case "use":
        return this.live ? this.move(JSON.parse(v) as object) : undefined;
      case "answer":
        return this.live ? this.answer(JSON.parse(v) as object) : undefined;
      case "redirect":
      case "soakermode": {
        quiet();
        const to = go === "redirect" ? "redirect" : "soaker";
        this.mode = this.mode === to ? "" : to;
        this.pick = "";
        break;
      }
      case "back":
        quiet();
        this.back();
        return;
      case "vip":
      case "shop":
        play("swipe");
        this.closeShop();
        this.shopOpen = true;
        this.vip = go === "vip";
        this.pick = "";
        break;
      case "closeshop":
        quiet();
        this.closeShop();
        break;
      case "shelf": {
        play("card");
        const id = Number(v);
        const buy = this.canShop() && !this.vip && coinsOf(t.hand) >= t.cost;
        if (buy) {
          if (!this.buying.delete(id)) this.buying.add(id);
          this.selling = new Set(suggestSale(t.hand, this.buying.size * t.cost) ?? t.hand.filter((c) => coinValue(c.kind) > 0).map((c) => c.id));
          this.look = this.buying.has(id) ? id : 0;
        } else this.look = this.look === id ? 0 : id;
        break;
      }
      case "sell": {
        play("coin");
        this.more(this.selling, v);
        break;
      }
      case "take":
        return this.look ? this.move({ kind: "FIGHTER", cardId: this.look }) : undefined;
      case "buy":
        play("coin");
        return this.move({ kind: "SHOP", sellIds: [...this.selling], buyIds: [...this.buying] });
      default:
        return;
    }
    this.redraw();
  }
}
