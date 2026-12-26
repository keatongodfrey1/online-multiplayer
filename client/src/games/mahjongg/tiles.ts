/** Drawing a tile: a painted body with its engraved face printed on it. The faces are one picture, in engine order. */
import { MahjonggEngine as M } from "@backbone/shared";

/** p: plain, l: with its word, m: small, with a big number and the sign of its suit. */
export type Face = "p" | "l" | "m";
export interface TileLook {
  face?: Face;
  /** Lying on the cloth instead of standing in a rack. */
  lie?: boolean;
  cls?: string;
  style?: string;
  data?: string;
  /** A small paper ribbon on it. */
  ribbon?: string;
  /** Leave it out for a screen reader (something around it says it already). */
  quiet?: boolean;
}
export const BACK = -1;

/** What a player says when it's put down: "two bam", "soap", "north". */
export function spoken(tile: M.Tile): string {
  const t = M.tileInfo(tile);
  if (t.type === "number") return `${M.NUMBER_WORDS[t.n]} ${t.suit}`;
  return M.tileName(tile).replace(/ (wind|dragon)$/, "");
}
/** Text for a page, also inside an attribute. Works without a page, so tests can read the result. */
export const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
export const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

export function tileHtml(tile: M.Tile, look: TileLook = {}): string {
  const { face = "m", lie, cls = "", style = "", data = "", ribbon, quiet } = look;
  const at = `${style ? `style="${style}"` : ""} ${data}`;
  if (tile === BACK) return `<span class="t back ${cls}" ${at}><i></i></span>`;
  const label = quiet ? 'aria-hidden="true"' : `role="img" aria-label="${M.tileName(tile)}"`;
  return `<span class="t ${face} ${lie ? "lie" : ""} ${cls}" ${at} ${label}><i></i><b style="background-position:${(tile % 9) * 12.5}% ${(Math.floor(tile / 9) * 100) / 3}%"></b>${ribbon ? `<span class="rib">${ribbon}</span>` : ""}</span>`;
}

/** How a rack is put in order: flowers, jokers, then suits, winds and dragons. */
export function rackOrder(tile: M.Tile): number {
  return tile === M.FLOWER ? -2 : tile === M.JOKER ? -1 : tile;
}
export const inOrder = (rack: readonly M.Tile[]): M.Tile[] => [...rack].sort((a, b) => rackOrder(a) - rackOrder(b));
/** A group with its real tiles first and the jokers after them. */
export const groupTiles = (tiles: readonly M.Tile[]): M.Tile[] => [...tiles].sort((a, b) => Number(a === M.JOKER) - Number(b === M.JOKER));
