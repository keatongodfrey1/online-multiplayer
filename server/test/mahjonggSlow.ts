/**
 * A second matcher that is slow but easy to believe. It shares nothing with the engine's
 * but the way a hand is written: it reads the notation again, tries every number, wind
 * and suit order, and puts tiles into places one at a time.
 */
import { MahjonggEngine as M } from "@backbone/shared";

const SUIT_START = { bam: 0, crak: 9, dot: 18 };
const DRAGON = { bam: 31, crak: 32, dot: 33 };
type Suit = keyof typeof SUIT_START;
export type Group = { tile: number; count: number };

/** Every way to make a hand, repeats included. */
export function slowWays(notation: string): Group[][] {
  const ways: Group[][] = [];
  const suits: Suit[] = ["bam", "crak", "dot"];
  for (let n = 1; n <= 9; n++)
    for (const wind of [27, 28, 29, 30])
      for (const a of suits)
        for (const b of suits)
          for (const c of suits) {
            if (a === b || b === c || a === c) continue;
            const groups = notation.split(" ").map((token): Group => {
              const [count, what] = token.split(":") as [string, string];
              const suit = { a, b, c }[what.slice(-1)] as Suit;
              const fixed: Record<string, number> = { F: 34, "0": 33, N: 27, E: 28, W: 29, S: 30, V: wind };
              let tile = fixed[what];
              if (tile === undefined && what[0] === "D") tile = DRAGON[suit];
              if (tile === undefined) {
                const number = what[0] === "n" ? n + Number(what.slice(1, -1) || 0) : Number(what[0]);
                tile = number <= 9 ? SUIT_START[suit] + number - 1 : -1;
              }
              return { count: Number(count), tile };
            });
            if (groups.every((g) => g.tile >= 0) && fitsInTheBox(groups)) ways.push(groups);
          }
  return ways;
}

/** Lay the hand out from one box: real tiles while they last, then jokers where they're allowed. */
export function fitsInTheBox(groups: Group[]): boolean {
  const box = M.fullSet();
  const take = (t: number) => {
    const i = box.indexOf(t);
    if (i >= 0) box.splice(i, 1);
    return i >= 0;
  };
  for (const g of groups.filter((g) => g.count <= 2)) for (let i = 0; i < g.count; i++) if (!take(g.tile)) return false;
  for (const g of groups.filter((g) => g.count > 2)) for (let i = 0; i < g.count; i++) if (!take(g.tile) && !take(35)) return false;
  return true;
}

/** The most tiles of the rack that can lie in the open groups at once (matching each tile to a place). */
export function mostPlaced(rack: number[], groups: Group[]): number {
  const places = groups.flatMap((g) => new Array(g.count).fill(g) as Group[]);
  const holder = new Array<number>(places.length).fill(-1);
  const fits = (tile: number, p: Group) => tile === p.tile || (tile === 35 && p.count >= 3);
  const seat = (i: number, tried: Set<number>): boolean => {
    for (let p = 0; p < places.length; p++) {
      if (tried.has(p) || !fits(rack[i]!, places[p]!)) continue;
      tried.add(p);
      if (holder[p]! < 0 || seat(holder[p]!, tried)) {
        holder[p] = i;
        return true;
      }
    }
    return false;
  };
  let placed = 0;
  for (let i = 0; i < rack.length; i++) if (seat(i, new Set())) placed++;
  return placed;
}

/** The distance from a rack to one hand, or null if the exposures don't fit it. */
export function slowDistance(ways: Group[][], concealed: boolean, rack: number[], exposures: { tile: number; tiles: number[] }[]): number | null {
  if (concealed && exposures.length) return null;
  let best: number | null = null;
  for (const way of ways) {
    // Every way to lay the exposures on different groups.
    const tryPlace = (left: Group[], todo: typeof exposures): void => {
      if (!todo.length) {
        const total = left.reduce((n, g) => n + g.count, 0);
        const d = total - mostPlaced(rack, left);
        if (best === null || d < best) best = d;
        return;
      }
      const e = todo[0]!;
      left.forEach((g, i) => {
        if (g.tile === e.tile && g.count === e.tiles.length) tryPlace([...left.slice(0, i), ...left.slice(i + 1)], todo.slice(1));
      });
    };
    tryPlace(way, exposures);
  }
  return best;
}
