/**
 * The 152 tiles. A tile is a small number, its KIND: the four 5-bams are all 4.
 * Two tiles of a kind can't be told apart, exactly like on a table, so nobody can
 * follow a tile they passed around the table.
 */
export type Tile = number;
export type Suit = "bam" | "crak" | "dot";

export const SUITS: readonly Suit[] = ["bam", "crak", "dot"];
/** Kinds 0-8 bams 1-9, 9-17 craks 1-9, 18-26 dots 1-9, then these: */
export const NORTH = 27;
export const EAST = 28;
export const WEST = 29;
export const SOUTH = 30;
/** Dragons in suit order: green goes with bams, red with craks, white (soap) with dots. */
export const GREEN = 31;
export const RED = 32;
/** The white dragon, which is also the zero. */
export const WHITE = 33;
export const FLOWER = 34;
export const JOKER = 35;
/** How many different kinds there are, jokers included. */
export const KINDS = 36;
export const TOTAL_TILES = 152;

export const WINDS: readonly Tile[] = [NORTH, EAST, WEST, SOUTH];
export const DRAGONS: readonly Tile[] = [GREEN, RED, WHITE];

/** How many of a kind are in the set. */
export function copies(tile: Tile): number {
  return tile === FLOWER || tile === JOKER ? 8 : 4;
}

/** The number tile `n` (1-9) of a suit. */
export function numberTile(suit: Suit, n: number): Tile {
  return SUITS.indexOf(suit) * 9 + n - 1;
}

export function dragonOf(suit: Suit): Tile {
  return GREEN + SUITS.indexOf(suit);
}

export function isTile(x: unknown): x is Tile {
  return typeof x === "number" && Number.isInteger(x) && x >= 0 && x < KINDS;
}

export type TileInfo =
  | { type: "number"; suit: Suit; n: number }
  | { type: "wind"; wind: "north" | "east" | "west" | "south" }
  | { type: "dragon"; dragon: "green" | "red" | "white"; suit: Suit }
  | { type: "flower" }
  | { type: "joker" };

/** What a tile is, for drawing it. */
export function tileInfo(tile: Tile): TileInfo {
  if (tile < NORTH) return { type: "number", suit: SUITS[Math.floor(tile / 9)]!, n: (tile % 9) + 1 };
  if (tile < GREEN) return { type: "wind", wind: (["north", "east", "west", "south"] as const)[tile - NORTH]! };
  if (tile < FLOWER) return { type: "dragon", dragon: (["green", "red", "white"] as const)[tile - GREEN]!, suit: SUITS[tile - GREEN]! };
  return { type: tile === FLOWER ? "flower" : "joker" };
}

const SUIT_WORD: Record<Suit, string> = { bam: "bam", crak: "crak", dot: "dot" };

/** "5 bam", "north wind", "soap", "flower", "joker". */
export function tileName(tile: Tile): string {
  const t = tileInfo(tile);
  switch (t.type) {
    case "number":
      return `${t.n} ${SUIT_WORD[t.suit]}`;
    case "wind":
      return `${t.wind} wind`;
    case "dragon":
      return t.dragon === "white" ? "soap" : `${t.dragon} dragon`;
    default:
      return t.type;
  }
}

/** "a 5 bam", "an east wind", "two 5 bams", "three soaps". */
export function countName(tile: Tile, n: number): string {
  const name = tileName(tile);
  if (n === 1) return `${/^[aeiou8]/.test(name) ? "an" : "a"} ${name}`;
  return `${NUMBER_WORDS[n] ?? n} ${name}s`;
}
export const NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];

/** One of every tile in the box, in a fixed order. */
export function fullSet(): Tile[] {
  const set: Tile[] = [];
  for (let t = 0; t < KINDS; t++) for (let i = 0; i < copies(t); i++) set.push(t);
  return set;
}

/** How many of each kind are in a list (an array of length KINDS). */
export function countTiles(tiles: readonly Tile[]): number[] {
  const counts = new Array<number>(KINDS).fill(0);
  for (const t of tiles) counts[t]!++;
  return counts;
}

/** Take tiles out of a list. Null if they aren't all there; the list itself isn't changed. */
export function without(rack: readonly Tile[], tiles: readonly Tile[]): Tile[] | null {
  const left = [...rack];
  for (const t of tiles) {
    const i = left.lastIndexOf(t);
    if (i < 0) return null;
    left.splice(i, 1);
  }
  return left;
}
