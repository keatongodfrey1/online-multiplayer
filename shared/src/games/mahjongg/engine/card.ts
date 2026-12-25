/**
 * The format of a card of winning hands, and what a line on it means in real tiles.
 *
 * A card is only data (see cards.ts), so another one can be added without touching
 * the rules. A hand is written as groups:
 *
 *   "4:F 3:2a 3:4b 4:6a"   four flowers, three 2s, three 4s of another suit, four 6s of the first suit
 *
 * Each group is COUNT:TILE.
 *   2a      the number 2 in suit a. Letters a, b, c are three DIFFERENT suits, any you like.
 *   na      any number, the same one everywhere in the hand; n+1a is the next number up, and so on.
 *   Da      the dragon that belongs to suit a
 *   0       soap used as a zero (no suit)
 *   N E W S a wind          V  any one wind, the same one everywhere in the hand
 *   F       a flower
 *
 * Groups of 3 or more may use jokers. Groups of 1 and 2 never.
 */
import { copies, EAST, FLOWER, dragonOf, NORTH, numberTile, SOUTH, type Suit, SUITS, type Tile, WEST, WHITE, WINDS } from "./tiles.js";

export type SuitLetter = "a" | "b" | "c";

export type TileRef =
  | { type: "number"; n: number; suit: SuitLetter }
  /** The hand's chosen number plus `plus`. */
  | { type: "run"; plus: number; suit: SuitLetter }
  | { type: "dragon"; suit: SuitLetter }
  | { type: "zero" }
  | { type: "wind"; wind: "N" | "E" | "W" | "S" }
  | { type: "anyWind" }
  | { type: "flower" };

export interface HandGroup {
  count: number;
  tile: TileRef;
}

/** A hand as it's written in cards.ts. */
export interface HandLine {
  /** Never changes and never gets reused: saves and statistics point at it. */
  id: string;
  /** Our own name for the hand. */
  name: string;
  groups: string;
  /** Concealed: nothing may be called except the last tile. */
  concealed?: boolean;
  points: number;
  /** One plain sentence for a person who is learning. */
  tip: string;
}

export interface HandDef extends Omit<HandLine, "groups" | "concealed"> {
  section: string;
  notation: string;
  groups: HandGroup[];
  concealed: boolean;
  /** Only singles and pairs: no jokers can be used, and "jokerless" pays nothing extra. */
  noJokers: boolean;
  /** Every way to make it in real tiles. */
  ways: Way[];
}

export interface CardSection {
  id: string;
  name: string;
  /** One plain sentence about what the hands have in common. */
  about: string;
  hands: HandDef[];
}

export interface Card {
  id: string;
  name: string;
  about: string;
  sections: CardSection[];
  /** Every hand, in card order. */
  hands: HandDef[];
}

export interface CardData {
  id: string;
  name: string;
  about: string;
  sections: { id: string; name: string; about: string; hands: HandLine[] }[];
}

/** One group of a hand in real tiles. */
export interface WayGroup {
  tile: Tile;
  count: number;
}

/** One way to make a hand: which suits, which number, which wind. */
export interface Way {
  handId: string;
  /** In the order they're written on the card. */
  groups: WayGroup[];
  suits: Partial<Record<SuitLetter, Suit>>;
  /** The number chosen for "n", or 0. */
  n: number;
}

const WIND_TILE = { N: NORTH, E: EAST, W: WEST, S: SOUTH } as const;

export function parseGroups(notation: string): HandGroup[] {
  return notation.split(/\s+/).map((token) => {
    const m = /^([1-6]):(?:(F)|(0)|(V)|([NEWS])|D([abc])|([1-9])([abc])|n(?:\+([1-8]))?([abc]))$/.exec(token);
    if (!m) throw new Error(`bad group "${token}" in "${notation}"`);
    const count = Number(m[1]);
    let tile: TileRef;
    if (m[2]) tile = { type: "flower" };
    else if (m[3]) tile = { type: "zero" };
    else if (m[4]) tile = { type: "anyWind" };
    else if (m[5]) tile = { type: "wind", wind: m[5] as "N" };
    else if (m[6]) tile = { type: "dragon", suit: m[6] as SuitLetter };
    else if (m[7]) tile = { type: "number", n: Number(m[7]), suit: m[8] as SuitLetter };
    else tile = { type: "run", plus: Number(m[9] ?? 0), suit: m[10] as SuitLetter };
    return { count, tile };
  });
}

const SUIT_ORDERS: Suit[][] = [
  [0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0],
].map((order) => order.map((i) => SUITS[i]!));

/** Can these groups be built from one box of tiles? Pairs and singles need real tiles; jokers help the rest. */
export function canBeBuilt(groups: readonly WayGroup[]): boolean {
  const need = new Map<Tile, { real: number; all: number }>();
  for (const g of groups) {
    const n = need.get(g.tile) ?? { real: 0, all: 0 };
    n.all += g.count;
    if (g.count < 3) n.real += g.count;
    need.set(g.tile, n);
  }
  let jokers = 0;
  for (const [tile, n] of need) {
    if (n.real > copies(tile)) return false;
    jokers += Math.max(0, n.all - copies(tile));
  }
  return jokers <= 8;
}

/** Every way to make a hand, without repeats. */
export function expand(handId: string, groups: readonly HandGroup[]): Way[] {
  const has = (type: TileRef["type"]) => groups.some((g) => g.tile.type === type);
  const top = Math.max(0, ...groups.map((g) => (g.tile.type === "run" ? g.tile.plus : 0)));
  const numbers = has("run") ? Array.from({ length: 9 - top }, (_, i) => i + 1) : [0];
  const winds = has("anyWind") ? WINDS : [NORTH];
  const letters = new Set(groups.flatMap((g) => ("suit" in g.tile ? [g.tile.suit] : [])));
  const seen = new Set<string>();
  const ways: Way[] = [];
  for (const n of numbers) {
    for (const wind of winds) {
      for (const order of SUIT_ORDERS) {
        const suits: Way["suits"] = {};
        for (const l of letters) suits[l] = order["abc".indexOf(l)]!;
        const real = groups.map(({ count, tile }): WayGroup => ({ count, tile: realTile(tile, suits, n, wind) }));
        const key = wayKey(real);
        if (seen.has(key) || !canBeBuilt(real)) continue;
        seen.add(key);
        ways.push({ handId, groups: real, suits, n });
      }
    }
  }
  return ways;
}

function realTile(ref: TileRef, suits: Way["suits"], n: number, wind: Tile): Tile {
  switch (ref.type) {
    case "number":
      return numberTile(suits[ref.suit]!, ref.n);
    case "run":
      return numberTile(suits[ref.suit]!, n + ref.plus);
    case "dragon":
      return dragonOf(suits[ref.suit]!);
    case "zero":
      return WHITE;
    case "wind":
      return WIND_TILE[ref.wind];
    case "anyWind":
      return wind;
    case "flower":
      return FLOWER;
  }
}

/** The same for two ways that need exactly the same groups. */
export function wayKey(groups: readonly WayGroup[]): string {
  return groups
    .map((g) => g.tile * 10 + g.count)
    .sort((a, b) => a - b)
    .join(",");
}

export function buildCard(data: CardData): Card {
  const sections = data.sections.map((s) => ({
    ...s,
    hands: s.hands.map((line): HandDef => {
      const groups = parseGroups(line.groups);
      return {
        ...line,
        section: s.id,
        notation: line.groups,
        groups,
        concealed: line.concealed === true,
        noJokers: groups.every((g) => g.count < 3),
        ways: expand(line.id, groups),
      };
    }),
  }));
  return { id: data.id, name: data.name, about: data.about, sections, hands: sections.flatMap((s) => s.hands) };
}
