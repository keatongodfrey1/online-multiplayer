/** Seeded random numbers. The whole 32-bit state lives in GameState, so a saved game goes on exactly the same. */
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

/** Fisher-Yates, in place. */
export function shuffle<T>(list: T[], s: { rng: number }): T[] {
  for (let i = list.length - 1; i > 0; i--) {
    const j = randInt(s, i + 1);
    [list[i], list[j]] = [list[j]!, list[i]!];
  }
  return list;
}
