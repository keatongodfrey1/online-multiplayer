/** What every screen away from the table shares: the terrace behind it, and small pieces of stationery. */
import type { MahjonggEngine as M } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import { ART, round } from "./scene.js";
import { tileHtml } from "./tiles.js";

export const terrace = (cls = ""): string => `<div class="terrace on-${cls}"></div><img class="frond" src="${ART}/fronds.webp" alt="">`;
/** A piece of painted stationery, for a card's picture. Its size is fixed, so nothing moves when it arrives. */
export const paper = (name: "card_closed" | "card_open" | "invitation" | "place_card" | "postcard" | "score_card", w: number, h: number): string => `<img src="${ART}/${name}.webp" alt="" width="${w}" height="${h}">`;
export const topBar = (back: string | null, help = true): string => `${back ? round("back", "back", back).replace('class="round"', 'class="round tl"') : ""}${help ? round("help", "help", "Quick help").replace('class="round"', 'class="round tr"') : ""}`;

/** Tiles standing in a row, for a card's picture. */
export const row = (tiles: readonly M.Tile[], w = 46, face: "p" | "l" = "p"): string => `<span class="tilerow" style="--w:${w}px">${tiles.map((t) => tileHtml(t, { face, quiet: true })).join("")}</span>`;

export const placeCard = (o: { name: string; line: string; emblem: M.Tile | null; face?: string; go?: string; v?: string; cls?: string; label?: string }): string => {
  const inner = `<span class="em">${o.face ? o.face : o.emblem === null ? "" : tileHtml(o.emblem, { face: "p", quiet: true })}</span><span class="who"><b>${escapeHtml(o.name)}</b><small>${o.line}</small></span>`;
  return o.go
    ? `<button type="button" class="place ${o.cls ?? ""}" data-go="${o.go}" data-v="${o.v ?? ""}">${inner}</button>`
    : `<div class="place ${o.cls ?? ""}">${inner}</div>`;
};
