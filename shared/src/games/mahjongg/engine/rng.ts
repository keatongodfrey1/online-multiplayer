/**
 * Random numbers.
 *
 * The game's own dice and shuffles come from ChaCha20 with a 256-bit key. It has to be that
 * strong: with a small seed, a player could try every seed until one gives the public dice
 * and their own rack, and would then know every other rack and the wall. The key and the
 * place in the stream live in GameState, so a saved game goes on exactly the same.
 */
export interface Dice {
  /** Eight 32-bit numbers. Hidden, like the wall. */
  key: number[];
  /** How many numbers have been taken. */
  used: number;
}

/** A key from one number, for tests and prepared games. A real table needs eight random numbers. */
export function keyFrom(seed: number | readonly number[]): number[] {
  if (typeof seed !== "number") {
    if (seed.length !== 8) throw new Error("a key is eight numbers");
    return seed.map((x) => x >>> 0);
  }
  const small = { rng: seed >>> 0 };
  return Array.from({ length: 8 }, () => Math.floor(rand(small) * 4294967296));
}

const words = new Uint32Array(16);
const start = new Uint32Array(16);

function quarter(a: number, b: number, c: number, d: number): void {
  const mix = (x: number, y: number, z: number, by: number) => {
    words[x]! += words[y]!;
    const v = words[z]! ^ words[x]!;
    words[z] = (v << by) | (v >>> (32 - by));
  };
  mix(a, b, d, 16);
  mix(c, d, b, 12);
  mix(a, b, d, 8);
  mix(c, d, b, 7);
}

/** The next number in [0, 1) of the game's own dice. */
export function roll(s: { random: Dice }): number {
  const { key, used } = s.random;
  start.set([0x61707865, 0x3320646e, 0x79622d32, 0x6b206574, ...key, used >>> 4, 0, 0, 0]);
  words.set(start);
  for (let i = 0; i < 10; i++) {
    quarter(0, 4, 8, 12);
    quarter(1, 5, 9, 13);
    quarter(2, 6, 10, 14);
    quarter(3, 7, 11, 15);
    quarter(0, 5, 10, 15);
    quarter(1, 6, 11, 12);
    quarter(2, 7, 8, 13);
    quarter(3, 4, 9, 14);
  }
  const at = used & 15;
  s.random.used++;
  return ((words[at]! + start[at]!) >>> 0) / 4294967296;
}

export function rollInt(s: { random: Dice }, n: number): number {
  return Math.floor(roll(s) * n);
}

/** A small, quick generator (mulberry32) where nothing is secret: computer players' whims, tests. */
export function rand(s: { rng: number }): number {
  const a = (s.rng + 0x6d2b79f5) | 0;
  s.rng = a >>> 0;
  let t = Math.imul(a ^ (a >>> 15), 1 | a);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

export function randInt(s: { rng: number }, n: number): number {
  return Math.floor(rand(s) * n);
}

/** Fisher-Yates, in place. `next(n)` gives a number from 0 to n - 1. */
export function shuffleWith<T>(list: T[], next: (n: number) => number): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = next(i + 1);
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}
export const shuffle = <T>(list: T[], s: { rng: number }): T[] => shuffleWith(list, (n) => randInt(s, n));
