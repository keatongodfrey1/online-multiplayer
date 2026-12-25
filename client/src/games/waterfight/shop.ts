/** What the shop shows. Only the page itself: choosing and paying is in prompt.ts. */
import { cardFace, icon } from "./cardArt.js";
import { piles } from "./table.js";
import { coinsOf, coinValue, type HandCard, stalls } from "./turn.js";
import { btn, escapeHtml, iconBtn } from "./ui.js";
import { cardDesc, cardName } from "./words.js";

const STALLS = { defense: "Defense Depot", mischief: "Mischief Market", attack: "Attack Arsenal" } as const;

export interface ShopPage {
  shelf: readonly HandCard[];
  hand: readonly HandCard[];
  cost: number;
  fighter: string;
  /** This player can buy right now. */
  open: boolean;
  /** Taking one card for free (VIP Pass). */
  vip: boolean;
  look: number;
  buying: ReadonlySet<number>;
  selling: ReadonlySet<number>;
  status: string;
}

export function shopHtml(s: ShopPage): string {
  const buying = s.open && s.buying.size > 0;
  const paying = coinsOf(s.hand.filter((c) => s.selling.has(c.id)));
  const extra = paying - s.buying.size * s.cost;
  const seen = s.shelf.find((c) => c.id === s.look);
  const shelf = stalls(s.shelf).map(({ id, cards }) => `<section class="${id}"><h3 class="wf-ink">${STALLS[id]}</h3><div>${cards.map((c) => {
    const mine = s.buying.has(c.id);
    return `<button type="button" class="wf-card ${mine || s.look === c.id ? "sel" : ""} ${mine ? "bought" : ""}" data-go="shelf" data-v="${c.id}" aria-pressed="${mine}" aria-label="${escapeHtml(cardName(c.kind))}">${cardFace(c.kind)}${mine ? `<i class="tick">${icon("check")}</i>` : ""}</button>`;
  }).join("") || `<p>Sold out</p>`}</div></section>`).join("");
  const sell = buying
    ? `<div class="sell"><span>You pay with</span>${piles(s.hand).filter((p) => coinValue(p.kind) > 0).map(({ kind, ids }) => {
        const n = ids.filter((id) => s.selling.has(id)).length;
        return `<button type="button" class="wf-card ${n ? "sel" : "dim"}" data-go="sell" data-v="${kind}" aria-pressed="${n > 0}" aria-label="${escapeHtml(cardName(kind))}, ${coinValue(kind)} coins each, paying with ${n} of ${ids.length}">${cardFace(kind, s.fighter)}<i class="many">${n}/${ids.length}</i></button>`;
      }).join("")}</div>` : "";
  const act = s.vip
    ? btn(seen ? `Take ${escapeHtml(cardName(seen.kind))}` : "Pick a card", "take", { cls: "big yellow", off: !seen })
    : buying ? btn(extra < 0 ? `${-extra} coins short` : `Buy ${s.buying.size} for ${paying}`, "buy", { cls: "big", off: extra < 0 }) : "";
  return `<header><h2 class="wf-ink">Shop</h2><p class="wf-strip"><span class="coin">${icon("coin")}<b>${s.cost}</b> each</span><span class="coin">You have <b>${coinsOf(s.hand)}</b></span></p>${iconBtn("cross", "closeshop", "Close the shop")}</header>
      <div class="shelf">${shelf}</div>
      <footer><div class="wf-strip info">${seen ? `<b>${escapeHtml(cardName(seen.kind))}</b> ${escapeHtml(cardDesc(seen.kind))}` : s.status}${extra > 0 && buying ? `<em>${extra} wasted, no change given</em>` : ""}</div>${sell}${act}</footer>`;
}
