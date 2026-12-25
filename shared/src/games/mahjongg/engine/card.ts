/**
 * The format of a card of winning hands, and what a line on it means in real tiles.
 *
 * A card is only data, so another one can be added without touching the rules. Our own are
 * in cards.ts; a card that mustn't be public is a file only the server reads (see
 * server/src/games/mahjongg/privateCard.ts). A hand is written as groups:
 *
 *   "4:F 3:2a 3:4b 4:6a"   four flowers, three 2s, three 4s of another suit, four 6s of the first suit
 *
 * Each group is COUNT:TILE.
 *   2a      the number 2 in suit a. Letters a, b, c are three DIFFERENT suits, any you like.
 *   na      any number, the same one everywhere in the hand; n+1a is the next number up, and so on.
 *           `numbers` can limit it, for example to the odd ones.
 *   ma      a second free number, different from n
 *   [246]a  any one of these numbers, for this group alone
 *   Da      the dragon that belongs to suit a (written with another letter: an opposite dragon)
 *   D Dx Dy any dragon, whatever the suits are; Dx and Dy are two different ones
 *   0       soap used as a zero (no suit)
 *   N E W S a wind          V U  any one wind; V and U are two different ones
 *   F       a flower
 *
 * A line that may be made in two or more ways ("or" on a card) is a list of such texts.
 * Groups of 3 or more may use jokers. Groups of 1 and 2 never.
 */
import { copies, EAST, FLOWER, dragonOf, DRAGONS, NORTH, numberTile, SOUTH, type Suit, SUITS, type Tile, WEST, WHITE, WINDS } from "./tiles.js";

export type SuitLetter = "a" | "b" | "c";

export type TileRef =
  | { type: "number"; n: number; suit: SuitLetter }
  /** The hand's chosen number plus `plus`. */
  | { type: "run"; plus: number; suit: SuitLetter }
  /** The hand's second chosen number. */
  | { type: "other"; plus: number; suit: SuitLetter }
  | { type: "oneOf"; numbers: number[]; suit: SuitLetter }
  | { type: "dragon"; suit: SuitLetter }
  /** 0: any dragon; 1: any, but not the same as 0. */
  | { type: "anyDragon"; which: 0 | 1 }
  | { type: "zero" }
  | { type: "wind"; wind: "N" | "E" | "W" | "S" }
  | { type: "anyWind"; which: 0 | 1 }
  | { type: "flower" };

export interface HandGroup {
  count: number;
  tile: TileRef;
}

/** A hand as it's written in cards.ts. */
export interface HandLine {
  /** Never changes and never gets reused: saves and statistics point at it. */
  id: string;
  /** Our own name for the hand: a help for learners, real cards don't have them. */
  name: string;
  groups: string | string[];
  /** The only numbers "n" may be. */
  numbers?: number[];
  /** Concealed: nothing may be called except the last tile. */
  concealed?: boolean;
  points: number;
  /** The short note in brackets. Worked out from the groups when it's left out. */
  note?: string;
  /** One plain sentence for a person who is learning. */
  tip: string;
}

/** A piece of a printed line. Pieces of one group stand together: "2027", "NEWS", "333". */
export interface LinePiece {
  text: string;
  /** Same letter = same suit; print each letter in its own color. */
  suit: SuitLetter | null;
}

export interface HandDef extends Omit<HandLine, "groups" | "concealed" | "note"> {
  /** The section's id and name, and the place in it, counted from 1. */
  section: string;
  sectionName: string;
  line: number;
  notation: string[];
  /** The groups of the (first) version of the line. */
  groups: HandGroup[];
  /** The line as cards write it, one list of pieces per group, for each version. */
  printed: LinePiece[][][];
  note: string;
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
  /** The lines may not be shown or sent to anybody: only the server has them. */
  secret: boolean;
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
  /** Which version of the line, counted from 0. */
  version: number;
}

const WIND_TILE = { N: NORTH, E: EAST, W: WEST, S: SOUTH } as const;

const TOKEN = /^([1-6]):(?:(F)|(0)|([VU])|([NEWS])|D([abcxy]?)|([1-9])([abc])|\[([1-9]+)\]([abc])|([nm])(?:\+([1-8]))?([abc]))$/;

export function parseGroups(notation: string): HandGroup[] {
  return notation.split(/\s+/).map((token) => {
    const m = TOKEN.exec(token);
    if (!m) throw new Error(`bad group "${token}" in "${notation}"`);
    const count = Number(m[1]);
    let tile: TileRef;
    if (m[2]) tile = { type: "flower" };
    else if (m[3]) tile = { type: "zero" };
    else if (m[4]) tile = { type: "anyWind", which: m[4] === "V" ? 0 : 1 };
    else if (m[5]) tile = { type: "wind", wind: m[5] as "N" };
    else if (m[6] !== undefined) tile = "abc".includes(m[6]) && m[6] ? { type: "dragon", suit: m[6] as SuitLetter } : { type: "anyDragon", which: m[6] === "y" ? 1 : 0 };
    else if (m[7]) tile = { type: "number", n: Number(m[7]), suit: m[8] as SuitLetter };
    else if (m[9]) tile = { type: "oneOf", numbers: [...m[9]].map(Number), suit: m[10] as SuitLetter };
    else tile = { type: m[11] === "n" ? "run" : "other", plus: Number(m[12] ?? 0), suit: m[13] as SuitLetter };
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

/** Every way to make a hand, without repeats. `versions` are the line's "or" versions. */
export function expand(handId: string, versions: readonly (readonly HandGroup[])[], limit?: readonly number[]): Way[] {
  const seen = new Set<string>();
  const ways: Way[] = [];
  versions.forEach((groups, version) => {
    const has = (type: TileRef["type"], which?: number) => groups.some((g) => g.tile.type === type && (which === undefined || (g.tile as { which?: number }).which === which));
    const starts = (type: "run" | "other") => {
      if (!has(type)) return [0];
      const top = Math.max(...groups.map((g) => (g.tile.type === type ? g.tile.plus : 0)));
      return Array.from({ length: 9 - top }, (_, i) => i + 1);
    };
    const pairsOf = (all: readonly Tile[], type: "anyWind" | "anyDragon"): Tile[][] =>
      (has(type, 0) ? all : [-1]).flatMap((x) => (has(type, 1) ? all.filter((y) => y !== x) : [-1]).map((y) => [x, y]));
    const letters = new Set(groups.flatMap((g) => ("suit" in g.tile ? [g.tile.suit] : [])));
    for (const n of starts("run").filter((x) => !x || !limit || limit.includes(x)))
      for (const m of starts("other").filter((x) => !x || x !== n))
        for (const winds of pairsOf(WINDS, "anyWind"))
          for (const dragons of pairsOf(DRAGONS, "anyDragon"))
            for (const order of SUIT_ORDERS) {
              const suits: Way["suits"] = {};
              for (const l of letters) suits[l] = order["abc".indexOf(l)]!;
              // Groups with a choice of their own multiply the ways.
              let made: WayGroup[][] = [[]];
              for (const { count, tile } of groups) {
                const tiles = tile.type === "oneOf" ? tile.numbers.map((x) => numberTile(suits[tile.suit]!, x)) : [realTile(tile, suits, n, m, winds, dragons)];
                made = made.flatMap((done) => tiles.map((t) => [...done, { count, tile: t }]));
              }
              for (const real of made) {
                const key = wayKey(real);
                if (seen.has(key) || !canBeBuilt(real)) continue;
                seen.add(key);
                ways.push({ handId, groups: real, suits, n, version });
              }
            }
  });
  return ways;
}

function realTile(ref: Exclude<TileRef, { type: "oneOf" }>, suits: Way["suits"], n: number, m: number, winds: Tile[], dragons: Tile[]): Tile {
  switch (ref.type) {
    case "number":
      return numberTile(suits[ref.suit]!, ref.n);
    case "run":
      return numberTile(suits[ref.suit]!, n + ref.plus);
    case "other":
      return numberTile(suits[ref.suit]!, m + ref.plus);
    case "dragon":
      return dragonOf(suits[ref.suit]!);
    case "anyDragon":
      return dragons[ref.which]!;
    case "zero":
      return WHITE;
    case "wind":
      return WIND_TILE[ref.wind];
    case "anyWind":
      return winds[ref.which]!;
    case "flower":
      return FLOWER;
  }
}

/** The line as it's written on a card. Free numbers are printed with an example, starting at 1. */
export function printLine(groups: readonly HandGroup[]): LinePiece[][] {
  const line: LinePiece[][] = [];
  let single = false;
  for (const { count, tile } of groups) {
    const suit = "suit" in tile ? tile.suit : null;
    const letter =
      tile.type === "number" ? String(tile.n)
      : tile.type === "run" ? String(1 + tile.plus)
      : tile.type === "other" ? String(5 + tile.plus)
      : tile.type === "oneOf" ? String(tile.numbers[0])
      : tile.type === "zero" ? "0"
      : tile.type === "wind" ? tile.wind
      : tile.type === "anyWind" ? "NS"[tile.which]!
      : tile.type === "flower" ? "F"
      : "D";
    // Single tiles in a row are one word: NEWS, or a year.
    const same = count === 1 && single && line[line.length - 1]!;
    const word = letter.repeat(count);
    if (same) {
      const last = same[same.length - 1]!;
      if (last.suit === suit) last.text += word;
      else same.push({ text: word, suit });
    } else line.push([{ text: word, suit }]);
    single = count === 1;
  }
  return line;
}

/** The note in brackets: what may be chosen freely. */
export function noteFor(groups: readonly HandGroup[], numbers?: readonly number[]): string {
  const suits = new Set(groups.flatMap((g) => ("suit" in g.tile ? [g.tile.suit] : [])));
  const inSuits = new Set(groups.flatMap((g) => ("suit" in g.tile && g.tile.type !== "dragon" ? [g.tile.suit] : [])));
  const runs = new Set(groups.flatMap((g) => (g.tile.type === "run" ? [g.tile.plus] : [])));
  const notes: string[] = [];
  if (inSuits.size) notes.push(["any 1 suit", "any 2 suits", "any 3 suits"][suits.size - 1]!);
  else if (suits.size) notes.push(suits.size === 3 ? "all 3 dragons" : `any ${suits.size} dragon${suits.size > 1 ? "s" : ""}`);
  const kind = !numbers ? "" : numbers.every((x) => x % 2) ? "odd " : numbers.every((x) => x % 2 === 0) ? "even " : "";
  if (runs.size > 1) notes.push(`any ${runs.size} numbers in a row`);
  else if (runs.size) notes.push(inSuits.size > 1 ? `any like ${kind}number` : `any ${kind}number`);
  const dragons = groups.flatMap((g) => (g.tile.type === "dragon" ? [g.tile.suit] : []));
  if (inSuits.size && dragons.length) {
    const matching = dragons.filter((d) => inSuits.has(d)).length;
    notes.push(matching === dragons.length ? (dragons.length > 1 ? "matching dragons" : "matching dragon") : matching ? "matching and opposite dragon" : dragons.length > 1 ? "opposite dragons" : "opposite dragon");
  }
  if (groups.some((g) => g.tile.type === "anyDragon")) notes.push("any dragon");
  if (groups.some((g) => g.tile.type === "anyWind")) notes.push("any wind");
  return notes.join(", ");
}

/** The same for two ways that need exactly the same groups. */
export function wayKey(groups: readonly WayGroup[]): string {
  return groups
    .map((g) => g.tile * 10 + g.count)
    .sort((a, b) => a - b)
    .join(",");
}

export function buildCard(data: CardData, secret = false): Card {
  const sections = data.sections.map((s) => ({
    ...s,
    hands: s.hands.map((line, i): HandDef => {
      const notation = typeof line.groups === "string" ? [line.groups] : line.groups;
      const versions = notation.map(parseGroups);
      const groups = versions[0]!;
      return {
        ...line,
        section: s.id,
        sectionName: s.name,
        line: i + 1,
        notation,
        groups,
        printed: versions.map(printLine),
        note: line.note ?? noteFor(groups, line.numbers),
        concealed: line.concealed === true,
        noJokers: versions.every((v) => v.every((g) => g.count < 3)),
        ways: expand(line.id, versions, line.numbers),
      };
    }),
  }));
  return { id: data.id, name: data.name, about: data.about, sections, hands: sections.flatMap((s) => s.hands), secret };
}

/** Where a hand stands on its card: "Consecutive Run, line 3". */
export function placeOf(hand: Pick<HandDef, "sectionName" | "line">): string {
  return `${hand.sectionName}, line ${hand.line}`;
}

/** What to call a hand in a sentence. On a secret card a hand has no name, only its place. */
export function callIt(hand: Pick<HandDef, "name" | "sectionName" | "line">): string {
  return hand.name || placeOf(hand);
}
