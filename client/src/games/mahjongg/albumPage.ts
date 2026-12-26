/** "Hands I've won": the album, as a paper on the menu. */
import { MahjonggEngine as M } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import { printed } from "./cardPaper.js";
import { album, type Keepsake } from "./keepsakes.js";
import { btn } from "./scene.js";
import { capital, tileHtml } from "./tiles.js";

const day = (d: string): string => {
  const [y, m, n] = d.split("-").map(Number);
  return d ? new Date(y!, m! - 1, n).toLocaleDateString(undefined, { day: "numeric", month: "long", year: "numeric" }) : "";
};
const times = (n: number): string => (n === 1 ? "once" : n === 2 ? "twice" : `${M.NUMBER_WORDS[n] ?? n} times`);

function entry(k: Keepsake): string {
  const hand = M.getHand(k.card, k.hand);
  const tiles = k.tiles.length ? `<div class="grps mine1">${k.tiles.map((g) => `<span class="grp">${g.map((t) => tileHtml(t, { lie: true })).join("")}</span>`).join("")}</div>` : "";
  const more = [`Won ${times(k.wins)}`, k.jokerless ? `${k.jokerless === k.wins ? "" : `${times(k.jokerless)} `}without a joker` : ""].filter(Boolean).join(", ");
  return `<section class="kept"><h3>${escapeHtml(hand?.name ?? k.name)}</h3>${hand ? printed(hand) : ""}${tiles}<p class="tiny">${more}${k.last ? `, ${k.wins > 1 ? "last " : ""}on ${escapeHtml(day(k.last))}` : ""}.</p></section>`;
}

export function albumHtml(sure: boolean): string {
  const { hands } = album();
  const h2 = "<h2>Hands I've won</h2>";
  if (!hands.length) return `${h2}<p>Your album is empty. The next hand you win goes in here.</p>`;
  if (sure) return `${h2}<p>Empty the whole album? It's only on this device, so it can't be brought back.</p><div class="row">${btn("emptyalbum", "Empty it", "main")}${btn("keepalbum", "Keep it")}</div>`;
  const cards = [...new Set(hands.map((h) => h.card))];
  return `${h2}${cards
    .map((id) => {
      const mine = hands.filter((h) => h.card === id);
      const card = M.CARDS.find((c) => c.id === id);
      return `<h3 class="from">${escapeHtml(card?.name ?? mine[0]!.cardName)}</h3><p class="tiny">${card ? `${capital(M.NUMBER_WORDS[mine.length] ?? String(mine.length))} of its ${card.hands.length} hands so far.` : "Only where the line stands. The tiles are on your own card."}</p>${mine.map(entry).join("")}`;
    })
    .join("")}<p class="tiny">The album is on this device only.</p><button type="button" class="link" data-go="askempty">Empty the album</button>`;
}
