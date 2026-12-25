/**
 * How close a rack is to every hand on a card: the heart of the game.
 *
 * Every way to make every hand is written out beforehand (Card.hands[].ways: every suit,
 * number and wind), so "how close?" is a count per way. Within one way it's simple:
 *   1. real tiles go to pairs and singles first, because jokers can't,
 *   2. what's left of them goes to the big groups,
 *   3. jokers fill what the big groups still miss.
 * The tests check it against a slow second version that tries every tile in every place.
 */
import type { Card, HandDef, Way, WayGroup } from "./card.js";
import { countTiles, FLOWER, JOKER, KINDS, type Tile } from "./tiles.js";
import type { Exposure } from "./types.js";

/** What a way still needs from the rack, after the exposures have been placed in it. */
export interface Need {
  hand: HandDef;
  way: Way;
  /** The groups not exposed yet. */
  groups: WayGroup[];
  /** For each different tile: how many must be real (pairs, singles) and how many may be jokers. */
  tiles: Tile[];
  real: number[];
  any: number[];
  /** How many tiles that is altogether. */
  total: number;
}

/** Is it a proper group: three to six of the called tile, jokers included? */
export function isGoodExposure(e: Pick<Exposure, "tile" | "tiles">): boolean {
  return e.tiles.length >= 3 && e.tiles.length <= 6 && e.tiles.every((t) => t === e.tile || t === JOKER);
}

/** Fit exposed groups into a way. Null if one has no place. */
function placeExposures(way: Way, exposures: readonly Pick<Exposure, "tile" | "tiles">[]): WayGroup[] | null {
  const left = [...way.groups];
  for (const e of exposures) {
    const i = left.findIndex((g) => g.tile === e.tile && g.count === e.tiles.length);
    if (i < 0) return null;
    left.splice(i, 1);
  }
  return left;
}

function needOf(hand: HandDef, way: Way, groups: WayGroup[]): Need {
  const tiles: Tile[] = [];
  const real: number[] = [];
  const any: number[] = [];
  let total = 0;
  for (const g of groups) {
    let i = tiles.indexOf(g.tile);
    if (i < 0) {
      i = tiles.push(g.tile) - 1;
      real.push(0);
      any.push(0);
    }
    if (g.count < 3) real[i]! += g.count;
    else any[i]! += g.count;
    total += g.count;
  }
  return { hand, way, groups, tiles, real, any, total };
}

/** Every way of a card, and the ways left open by exposures asked about lately. */
const fresh = new WeakMap<Card, Need[]>();
const recent = new Map<string, Need[]>();

/** Every way that these exposures leave open. None: the hand can't be won. */
export function openNeeds(card: Card, exposures: readonly Pick<Exposure, "tile" | "tiles">[]): Need[] {
  let all = fresh.get(card);
  if (!all) {
    all = card.hands.flatMap((hand) => hand.ways.map((way) => needOf(hand, way, way.groups)));
    fresh.set(card, all);
  }
  if (!exposures.length) return all;
  if (!exposures.every(isGoodExposure)) return [];
  const key = `${card.id}|${card.hands.length}|${exposures.map((e) => e.tile * 10 + e.tiles.length).sort().join()}`;
  const known = recent.get(key);
  if (known) return known;
  const open: Need[] = [];
  for (const { hand, way } of all) {
    if (hand.concealed) continue;
    const groups = placeExposures(way, exposures);
    if (groups) open.push(needOf(hand, way, groups));
  }
  if (recent.size > 2000) recent.clear();
  recent.set(key, open);
  return open;
}

/** How many tiles short of this way a rack is. `counts` is countTiles(rack). 0 = complete. */
export function distance(need: Need, counts: readonly number[]): number {
  let have = 0;
  let gaps = 0; // places a joker could fill
  for (let i = 0; i < need.tiles.length; i++) {
    const r = counts[need.tiles[i]!]!;
    const real = need.real[i]!;
    const any = need.any[i]!;
    if (r <= real) {
      have += r;
      gaps += any;
    } else {
      const spare = Math.min(r - real, any);
      have += real + spare;
      gaps += any - spare;
    }
  }
  return need.total - have - Math.min(gaps, counts[JOKER]!);
}

/** The shortest distance to any hand on the card (14 if no hand is open). */
export function closest(needs: readonly Need[], counts: readonly number[]): number {
  let best = 14;
  for (const n of needs) best = Math.min(best, distance(n, counts));
  return best;
}

export interface Match {
  hand: HandDef;
  way: Way;
  /** All groups of the hand in card order, with how many jokers stand in each. */
  groups: (WayGroup & { jokers: number })[];
}

/** The hand these 14 tiles make, or null: the one named, else the one worth most. */
export function findMatch(card: Card, rack: readonly Tile[], exposures: readonly Exposure[], named?: string): Match | null {
  const held = rack.length + exposures.reduce((n, e) => n + e.tiles.length, 0);
  if (held !== 14) return null;
  const counts = countTiles(rack);
  let best: Need | null = null;
  const worth = (n: Need) => (n.hand.id === named ? Infinity : n.hand.points);
  for (const need of openNeeds(card, exposures)) {
    if ((!best || worth(need) > worth(best)) && distance(need, counts) === 0) best = need;
  }
  return best && { hand: best.hand, way: best.way, groups: arrange(best.way, rack, exposures) };
}

/** Sort a complete hand into its groups. */
function arrange(way: Way, rack: readonly Tile[], exposures: readonly Exposure[]): Match["groups"] {
  const counts = countTiles(rack);
  const shown = [...exposures];
  const groups = way.groups.map((g) => {
    const i = shown.findIndex((e) => e.tile === g.tile && e.tiles.length === g.count);
    const jokers = i < 0 ? -1 : shown.splice(i, 1)[0]!.tiles.filter((t) => t === JOKER).length;
    return { ...g, jokers };
  });
  // Pairs and singles take their real tiles first.
  for (const g of groups) if (g.jokers < 0 && g.count < 3) (counts[g.tile]! -= g.count), (g.jokers = 0);
  for (const g of groups) {
    if (g.jokers >= 0) continue;
    const real = Math.min(g.count, counts[g.tile]!);
    counts[g.tile]! -= real;
    g.jokers = g.count - real;
  }
  return groups;
}

/**
 * Can this way still be finished, going by the tiles that are gone? `gone[t]` counts the
 * copies that lie where nobody can get them any more (discards, and other exposures);
 * `loose` is how many jokers could still turn up, exposed ones included.
 */
export function stillPossible(need: Need, counts: readonly number[], gone: readonly number[], loose: number): boolean {
  let jokers = 0;
  for (let i = 0; i < need.tiles.length; i++) {
    const t = need.tiles[i]!;
    const reach = Math.max(counts[t]!, (t === FLOWER ? 8 : 4) - gone[t]!);
    if (reach < need.real[i]!) return false;
    const short = need.real[i]! + need.any[i]! - reach;
    if (short > 0) jokers += short;
  }
  return jokers <= loose;
}

/** Tiles everybody can see: discards and exposures (jokers too). */
export function visibleTiles(discards: readonly { tile: Tile; calledBy: number }[], exposures: readonly Exposure[]): number[] {
  const seen = new Array<number>(KINDS).fill(0);
  for (const d of discards) if (d.calledBy < 0) seen[d.tile]!++;
  for (const e of exposures) for (const t of e.tiles) seen[t]!++;
  return seen;
}
