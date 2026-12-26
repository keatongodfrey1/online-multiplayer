/**
 * The card on the table: the hands closest to your tiles, and the whole card, folded in three.
 * The plain line is always there. Names, real tiles, "to go" and the lines under suits are
 * layers over it that each person takes off one by one, until they read a card like any other.
 */
import { MahjonggEngine as M } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import { type Filter, FILTERS, fits, folds, readHand, tilesIn } from "./cardText.js";
import { type CardLayer, pinsOn, prefs, setPin, setPrefs } from "./prefs.js";
import { tileHtml } from "./tiles.js";

const LAYERS: readonly [CardLayer, string][] = [["names", "Hand names"], ["tiles", "Real tiles"], ["togo", "How many to go"], ["lines", "Lines under suits"]];
const INK = ["one", "two", "three"];

/** A hand as printed: letters and numbers, with a line under each suit so color is never the only sign. */
export function printed(hand: Pick<M.HandDef, "printed">, version = 0): string {
  return `<span class="print">${hand.printed[version]!.map((g) => `<span>${g.map((x) => `<b class="${x.suit ? INK["abc".indexOf(x.suit)] : ""}">${x.text}</b>`).join("")}</span>`).join(" ")}</span>`;
}
/** Every hand that can still be made, best first. Remembered, because the table asks again with every movement. */
let last: { key: string; list: M.HandOption[] } = { key: "", list: [] };
export function rated(view: M.SeatView): M.HandOption[] {
  const mine = view.seats.map((s) => s.exposures.map((e) => e.tiles.join(".")).join("/")).join("|");
  const key = [view.options.cardId, view.seat, view.hand, view.rack.join("."), view.discards.length, view.phase === "CALL", mine].join("_");
  if (key !== last.key) last = { key, list: M.bestHands(view, 99) };
  return last.list;
}
/** What the coach may call your goal: your best hand, by name. Null on a card without names. */
export function goalOf(view: M.SeatView): { name: string; away: number; hand: M.HandOption } | null {
  const best = rated(view)[0];
  return best?.hand.name ? { name: best.hand.name, away: best.distance, hand: best } : null;
}
/** Would putting this tile down take a real tile from your goal that no joker can replace? */
export function breaksGoal(view: M.SeatView, tile: M.Tile): string | null {
  const goal = goalOf(view);
  if (!goal || goal.away > 4 || tile === M.JOKER) return null;
  const needs = goal.hand.groups.filter((g) => g.tile === tile && !g.exposed);
  const small = needs.filter((g) => g.count < 3).reduce((n, g) => n + g.count, 0);
  const wanted = needs.reduce((n, g) => n + g.count, 0);
  return small && view.rack.filter((t) => t === tile).length <= wanted ? goal.name : null;
}
const toGo = (n: number) => (n ? `${n} to go` : "complete");
const chip = (go: string, v: string, label: string, on: boolean) => `<button type="button" class="opt" data-go="${go}" data-v="${v}" aria-pressed="${on}">${label}</button>`;

export class CardPaper {
  /** "near": closest to my tiles; "whole": as you'd hold it. */
  page: "near" | "whole" = "near";
  private open = "";
  private filter: Filter = "all";
  /** Which row of choices is open. */
  private drawer: "" | "layers" | "filters" = "";

  /** `view` when somebody holds tiles; `helped` when this table helps with them. */
  constructor(private at: () => { cardId: string; view: M.SeatView | null; helped: boolean }) {}

  /** Open it at one hand. */
  show(handId: string): void {
    this.page = "near";
    this.filter = "pinned";
    this.open = handId;
  }

  /** Did this tap belong to the card? */
  press(go: string, v: string): boolean {
    switch (go) {
      case "cardpage":
        this.page = v as "near" | "whole";
        this.open = "";
        return true;
      case "line":
        this.open = this.open === v ? "" : v;
        return true;
      case "filters":
        this.drawer = this.drawer === "filters" ? "" : "filters";
        return true;
      case "filter":
        this.filter = v as Filter;
        this.drawer = "";
        return true;
      case "layers":
        this.drawer = this.drawer === "layers" ? "" : "layers";
        return true;
      case "layer": {
        const layer = v as CardLayer;
        const off = prefs().off;
        setPrefs({ off: off.includes(layer) ? off.filter((x) => x !== layer) : [...off, layer] });
        return true;
      }
      case "pin":
        setPin(this.at().cardId, v);
        return true;
      default:
        return false;
    }
  }

  html(): string {
    const { cardId, view, helped } = this.at();
    const card = M.findCard(cardId);
    // A League card: the browser never has it, and if it ever did, it still wouldn't be shown.
    if (!card || card.secret) return "<h2>The card</h2><p>This table plays with a card you hold in your own hand.</p>";
    const options = helped && view ? rated(view) : [];
    const near = options.length > 0 && this.page === "near";
    const off = (l: CardLayer) => prefs().off.includes(l);
    const pins = pinsOn(cardId);
    const best = new Map(options.map((o) => [o.hand.id, o]));

    const line = (h: M.HandDef): string => {
      const o = best.get(h.id);
      const open = this.open === h.id;
      const dead = helped && !!view && !o;
      const told = o && !off("togo") ? `<em class="togo ${o.distance < 4 ? "almost" : ""}">${toGo(o.distance)}</em>` : "";
      const shows = o && !off("tiles") && (near || open);
      const tiles = shows ? this.tiles(o) : open && !off("tiles") ? this.example(h) : "";
      return `<div class="hand1 ${open ? "open" : ""} ${dead ? "gone" : ""}"><button type="button" class="linebtn" data-go="line" data-v="${h.id}" aria-expanded="${open}"${dead ? ' aria-description="Not possible any more"' : ""}>
          <span class="lt">${h.printed.map((_, i) => printed(h, i)).join('<span class="or">or</span>')}${h.note ? `<small>(${escapeHtml(h.note)})</small>` : ""}</span><span class="rt"><i>${h.concealed ? "C" : "X"} ${h.points}</i>${told}</span></button>
        ${off("names") ? "" : `<span class="hname">${escapeHtml(h.name)}${pins.includes(h.id) ? ", pinned" : ""}</span>`}${tiles}${open ? this.explain(h, o, pins.includes(h.id)) : ""}</div>`;
    };

    const tabs = options.length ? `<nav class="tabs">${chip("cardpage", "near", "Closest to my tiles", near)}${chip("cardpage", "whole", "The whole card", !near)}</nav>` : "";
    const layers = `<button type="button" class="link" data-go="layers" aria-expanded="${this.drawer === "layers"}">Card help</button>`;
    const layerRow = this.drawer === "layers" ? `<div class="opts layers" role="group" aria-label="Card help">${LAYERS.filter(([l]) => l !== "togo" || options.length).map(([l, label]) => chip("layer", l, label, !off(l))).join("")}</div><p class="tiny">Take these off one by one, and you'll read any card.</p>` : "";
    if (near) {
      const list = options.filter((o) => fits(o.hand, this.filter, pins));
      const shown = this.filter === "all" ? list.slice(0, 8) : list;
      return `<h2>${escapeHtml(card.name)}</h2>${tabs}<div class="cardbar"><button type="button" class="link" data-go="filters" aria-expanded="${this.drawer === "filters"}">Show: ${FILTERS.find(([f]) => f === this.filter)![1]}</button>${layers}</div>${layerRow}${this.drawer === "filters" ? `<div class="opts filters" role="group" aria-label="Show">${FILTERS.filter(([f]) => f !== "pinned" || pins.length).map(([f, label]) => chip("filter", f, label, f === this.filter)).join("")}</div>` : ""}<p class="tiny">Best chances first. Tap any line and it's explained in plain words.</p>
        ${shown.map((o) => line(o.hand)).join("") || "<p>None of those can be made with your tiles now.</p>"}<p class="tiny">A hidden hand or one with many pairs stands lower, even with fewer tiles to go: you can't call for those.</p>`;
    }
    const panel = (sections: M.CardSection[]) => `<div class="fold">${sections.map((s) => `<section><h3>${escapeHtml(s.name)}</h3>${s.hands.map(line).join("")}</section>`).join("")}</div>`;
    return `<h2>${escapeHtml(card.name)}</h2>${tabs}<div class="cardbar"><nav class="opts turn" aria-label="Pages of the card">${["Left", "Middle", "Right"].map((n, i) => `<button type="button" class="opt" data-go="fold" data-v="${i}" aria-label="${n} page" aria-pressed="${i === 0}">${n}</button>`).join("")}</nav>${layers}</div>${layerRow}<p class="tiny">Tap any line and it's explained in plain words.${options.length ? " Pale lines can't be made any more with your tiles." : ""}</p><div class="folds ${off("lines") ? "nolines" : ""}">${folds(card).map(panel).join("")}</div>`;
  }

  private tiles(o: M.HandOption): string {
    return `<div class="grps mine1">${tilesIn(o).map((g) => `<span class="grp">${g.map((t) => tileHtml(t.tile, { lie: true, cls: t.have ? "" : "miss" })).join("")}</span>`).join("")}</div>`;
  }
  private example(h: M.HandDef): string {
    return `<div class="grps mine1">${h.ways[0]!.groups.map((g) => `<span class="grp">${tileHtml(g.tile, { lie: true }).repeat(g.count)}</span>`).join("")}</div>`;
  }
  private explain(h: M.HandDef, o: M.HandOption | undefined, pinned: boolean): string {
    return `<div class="reading"><p><b>${escapeHtml(h.tip)}</b></p>${o ? `<p>${escapeHtml(o.why)}</p>` : ""}<ul>${readHand(h).map((r) => `<li>${r.text}</li>`).join("")}</ul><button type="button" class="link" data-go="pin" data-v="${h.id}">${pinned ? "Take the pin off" : "Pin this hand to the table"}</button></div>`;
  }
}

/** Keep "Left, Middle, Right" in step with the page that's showing, however it got there. */
export function watchFolds(root: HTMLElement): void {
  const folds = root.querySelector<HTMLElement>(".folds");
  if (!folds) return;
  const mark = () => {
    const at = Math.round(folds.scrollLeft / Math.max(1, folds.clientWidth));
    root.querySelectorAll('[data-go="fold"]').forEach((b, i) => b.setAttribute("aria-pressed", String(i === at)));
  };
  folds.addEventListener("scroll", mark, { passive: true });
  mark();
}
/** On a small screen the card shows one page at a time. */
export function turnTo(root: HTMLElement, page: string): void {
  const folds = root.querySelector<HTMLElement>(".folds");
  const to = folds?.children[Number(page)] as HTMLElement | undefined;
  if (folds && to) folds.scrollTo({ left: to.offsetLeft - folds.offsetLeft, behavior: "smooth" });
}

/** Your pinned hands, small, at the top of the table. */
export function pinsHtml(cardId: string, view: M.SeatView | null, helped: boolean, box: { x: number; y: number; w: number }): string {
  const card = M.findCard(cardId);
  const pins = card && !card.secret ? pinsOn(cardId).flatMap((id) => card.hands.find((h) => h.id === id) ?? []) : [];
  if (!pins.length) return "";
  const best = helped && view ? rated(view) : [];
  const names = !prefs().off.includes("names");
  return `<div class="pins" style="left:${box.x}px;top:${box.y}px;width:${box.w}px">${pins
    .map((h) => {
      const o = best.find((x) => x.hand.id === h.id);
      const count = !helped || prefs().off.includes("togo") ? "" : `<em>${o ? o.distance : "×"}</em>`;
      return `<button type="button" class="pinned" data-go="pinned" data-v="${h.id}" aria-label="Pinned: ${escapeHtml(h.name)}${o ? `, ${toGo(o.distance)}` : ""}"><span>${names ? escapeHtml(h.name) : h.printed[0]!.map((g) => g.map((x) => x.text).join("")).join(" ")}</span>${count}</button>`;
    })
    .join("")}</div>`;
}
