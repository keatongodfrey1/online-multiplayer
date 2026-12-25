/** What every screen away from the table shares: the terrace behind it, and small pieces of stationery. */
import type { MahjonggEngine as M } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import { ART, round } from "./scene.js";
import { tileHtml } from "./tiles.js";

export const terrace = (cls = ""): string => `<div class="terrace on-${cls}"></div><img class="frond" src="${ART}/fronds.webp" alt="">`;
export const topBar = (back: string | null, help = true): string => `${back ? round("back", "back", back).replace('class="round"', 'class="round tl"') : ""}${help ? round("help", "help", "Quick help").replace('class="round"', 'class="round tr"') : ""}`;

/** Tiles standing in a row, for a card's picture. */
export const row = (tiles: readonly M.Tile[], w = 46, face: "p" | "l" = "p"): string => `<span class="tilerow" style="--w:${w}px">${tiles.map((t) => tileHtml(t, { face, quiet: true })).join("")}</span>`;

export const placeCard = (o: { name: string; line: string; emblem: M.Tile | null; go?: string; v?: string; cls?: string; label?: string }): string => {
  const inner = `<span class="em">${o.emblem === null ? "" : tileHtml(o.emblem, { face: "p", quiet: true })}</span><span class="who"><b>${escapeHtml(o.name)}</b><small>${o.line}</small></span>`;
  return o.go
    ? `<button type="button" class="place ${o.cls ?? ""}" data-go="${o.go}" data-v="${o.v ?? ""}">${inner}</button>`
    : `<div class="place ${o.cls ?? ""}">${inner}</div>`;
};
/** Computers get the emblem that suits them until their portraits are painted. */
export const COMPUTER_EMBLEM: Record<string, M.Tile> = { Junie: 34, Mae: 28, Otis: 18 };
