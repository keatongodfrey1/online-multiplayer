/**
 * The card on the table: the hands closest to your tiles, and the whole card, folded in three.
 * The plain line is always there. Names, real tiles, "to go" and the lines under suits are
 * layers over it that each person takes off one by one, until they read a card like any other.
 */
import { MahjonggEngine as M } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import { choices, goalOf, rated } from "./aim.js";
import { type Filter, FILTERS, fits, folds, readHand, tilesIn } from "./cardText.js";
import { type CardLayer, pinsOn, prefs, setPin, setPrefs } from "./prefs.js";
import { btn } from "./scene.js";
import { tileHtml } from "./tiles.js";

const LAYERS: readonly [CardLayer, string][] = [["names", "Hand names"], ["tiles", "Real tiles"], ["togo", "How many to go"], ["lines", "Lines under suits"]];
const INK = ["one", "two", "three"];

/** A hand as printed: letters and numbers, with a line under each suit so color is never the only sign. */
export function printed(hand: Pick<M.HandDef, "printed">, version = 0): string {
  return `<span class="print">${hand.printed[version]!.map((g) => `<span>${g.map((x) => `<b class="${x.suit ? INK["abc".indexOf(x.suit)] : ""}">${x.text}</b>`).join("")}</span>`).join(" ")}</span>`;
}
/** A hand with your tiles in it. The pale ones are still missing. */
export const tilesHtml = (o: M.HandOption): string => `<div class="grps mine1">${tilesIn(o).map((g) => `<span class="grp">${g.map((t) => tileHtml(t.tile, { lie: true, cls: t.have ? "" : "miss" })).join("")}</span>`).join("")}</div>`;
/** After the passing: which hand will it be? */
export function aimSheet(view: M.SeatView): string {
  const list = choices(view);
  const h2 = "<h2>Which hand will you aim for?</h2>";
  if (!list.length) return `${h2}<p>No hand on the card can be finished with these tiles any more.</p>`;
  return `${h2}<p>${list.length > 1 ? "These suit your tiles best." : "This one suits your tiles best."} The pale tiles are the ones you still need.</p>${list
    .map(({ hand: o, why }, i) => `<section class="aim"><div class="aimtop"><h3>${escapeHtml(o.hand.name)}</h3>${btn("aim", "Aim for this one", i ? "" : "main", `data-v="${o.hand.id}" aria-label="Aim for this one: ${escapeHtml(o.hand.name)}"`)}</div>${tilesHtml(o)}<p>${escapeHtml(why)}</p></section>`)
    .join("")}<p class="also">You may change your mind whenever you like, and nobody else knows.</p>`;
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
      // The hand you chose stays on top: everything else here is measured against it.
      const goal = goalOf(view!);
      if (goal?.chosen && list.includes(goal.hand)) list.unshift(...list.splice(list.indexOf(goal.hand), 1));
      const shown = this.filter === "all" ? list.slice(0, 8) : list;
      return `<h2>${escapeHtml(card.name)}</h2>${tabs}<div class="cardbar"><button type="button" class="link" data-go="filters" aria-expanded="${this.drawer === "filters"}">Show: ${FILTERS.find(([f]) => f === this.filter)![1]}</button>${layers}</div>${layerRow}${this.drawer === "filters" ? `<div class="opts filters" role="group" aria-label="Show">${FILTERS.filter(([f]) => f !== "pinned" || pins.length).map(([f, label]) => chip("filter", f, label, f === this.filter)).join("")}</div>` : ""}<p class="tiny">${goal?.chosen ? "Your hand, then the best chances." : "Best chances first."} Tap any line and it's explained in plain words.</p>
        ${shown.map((o) => line(o.hand)).join("") || "<p>None of those can be made with your tiles now.</p>"}<p class="tiny">A hidden hand or one with many pairs stands lower, even with fewer tiles to go: you can't call for those.</p>`;
    }
    const panel = (sections: M.CardSection[]) => `<div class="fold">${sections.map((s) => `<section><h3>${escapeHtml(s.name)}</h3>${s.hands.map(line).join("")}</section>`).join("")}</div>`;
    return `<h2>${escapeHtml(card.name)}</h2>${tabs}<div class="cardbar"><nav class="opts turn" aria-label="Pages of the card">${["Left", "Middle", "Right"].map((n, i) => `<button type="button" class="opt" data-go="fold" data-v="${i}" aria-label="${n} page" aria-pressed="${i === 0}">${n}</button>`).join("")}</nav>${layers}</div>${layerRow}<p class="tiny">Tap any line and it's explained in plain words.${options.length ? " Pale lines can't be made any more with your tiles." : ""}</p><div class="folds ${off("lines") ? "nolines" : ""}">${folds(card).map(panel).join("")}</div>`;
  }

  private tiles(o: M.HandOption): string {
    return tilesHtml(o);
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
