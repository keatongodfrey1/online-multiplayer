/**
 * Board helpers: classic layout, the seeded Random layout generator and a
 * validator used by tests + invariants.
 *
 * Board rules: 10 boost tubes (forward) + 11 black holes (back). No two
 * tube/hole endpoints share a space (so no overlaps and no chains: an end is
 * never another start), none sits on a card target space, on 1 or on 100.
 */
import {
  SC2_CARD_TARGET_SPACES,
  SC2_CLASSIC_BOARD,
  SC2_FINISH,
  SC2_HOLE_COUNT,
  SC2_TUBE_COUNT,
  type SC2Board,
  type SC2Link,
} from "../constants.js";
import { randInt, shuffleInPlace } from "./rng.js";

export function cloneBoard(b: SC2Board): SC2Board {
  return { tubes: b.tubes.map((t) => ({ ...t })), holes: b.holes.map((h) => ({ ...h })) };
}

export function tubeAt(board: SC2Board, space: number): SC2Link | undefined {
  return board.tubes.find((t) => t.from === space);
}
export function holeAt(board: SC2Board, space: number): SC2Link | undefined {
  return board.holes.find((h) => h.from === space);
}

/** Lowest / highest space a tube or hole endpoint may use. */
const MIN_SPACE = 2;
const MAX_SPACE = SC2_FINISH - 1;

/** Returns a list of problems (empty = valid). */
export function validateBoard(board: SC2Board): string[] {
  const errs: string[] = [];
  if (board.tubes.length !== SC2_TUBE_COUNT) errs.push(`expected ${SC2_TUBE_COUNT} tubes, got ${board.tubes.length}`);
  if (board.holes.length !== SC2_HOLE_COUNT) errs.push(`expected ${SC2_HOLE_COUNT} black holes, got ${board.holes.length}`);
  const seen = new Set<number>();
  const targets = new Set(SC2_CARD_TARGET_SPACES);
  const check = (n: number, what: string) => {
    if (!Number.isInteger(n) || n < MIN_SPACE || n > MAX_SPACE) errs.push(`${what} ${n} out of range`);
    if (targets.has(n)) errs.push(`${what} ${n} is a card target space`);
    if (seen.has(n)) errs.push(`${what} ${n} reuses a space (overlap or chain)`);
    seen.add(n);
  };
  for (const t of board.tubes) {
    if (!(t.to > t.from)) errs.push(`tube ${t.from}->${t.to} does not go forward`);
    check(t.from, "tube start");
    check(t.to, "tube end");
  }
  for (const h of board.holes) {
    if (!(h.to < h.from)) errs.push(`black hole ${h.from}->${h.to} does not go back`);
    check(h.from, "black hole start");
    check(h.to, "black hole end");
  }
  return errs;
}

/** Sum of tube lengths / hole lengths (for "similar total distance" checks). */
export function boardDistances(board: SC2Board): { tubes: number; holes: number } {
  return {
    tubes: board.tubes.reduce((a, t) => a + (t.to - t.from), 0),
    holes: board.holes.reduce((a, h) => a + (h.from - h.to), 0),
  };
}

/** Jitter lengths in pairs (+d / -d) so the total stays exactly the classic total. */
function jitteredLengths(holder: { rngState: number }, base: number[]): number[] {
  const out = base.slice();
  shuffleInPlace(holder, out);
  for (let i = 0; i + 1 < out.length; i += 2) {
    const d = randInt(holder, 7) - 3; // -3..+3
    if (out[i]! + d >= 8 && out[i + 1]! - d >= 8) {
      out[i] = out[i]! + d;
      out[i + 1] = out[i + 1]! - d;
    }
  }
  return out;
}

/**
 * Generate a Random layout, deterministic from the rng stream. Tube and hole
 * lengths are the classic ones shuffled and jittered in pairs, so the total
 * boost and total drop distances match the classic board exactly.
 */
export function generateRandomBoard(holder: { rngState: number }): SC2Board {
  const tubeLens = SC2_CLASSIC_BOARD.tubes.map((t) => t.to - t.from);
  const holeLens = SC2_CLASSIC_BOARD.holes.map((h) => h.from - h.to);
  const targets = new Set(SC2_CARD_TARGET_SPACES);

  for (let attempt = 0; attempt < 500; attempt++) {
    const tl = jitteredLengths(holder, tubeLens);
    const hl = jitteredLengths(holder, holeLens);
    const used = new Set<number>();
    const free = (n: number) => n >= MIN_SPACE && n <= MAX_SPACE && !targets.has(n) && !used.has(n);
    const tubes: SC2Link[] = [];
    const holes: SC2Link[] = [];
    let ok = true;
    // Interleave placement so neither kind hogs the board.
    const jobs: { kind: "tube" | "hole"; len: number }[] = [
      ...tl.map((len) => ({ kind: "tube" as const, len })),
      ...hl.map((len) => ({ kind: "hole" as const, len })),
    ];
    shuffleInPlace(holder, jobs);
    for (const job of jobs) {
      const cands: number[] = [];
      for (let s = MIN_SPACE; s <= MAX_SPACE; s++) {
        const e = job.kind === "tube" ? s + job.len : s - job.len;
        if (free(s) && free(e)) cands.push(s);
      }
      if (cands.length === 0) {
        ok = false;
        break;
      }
      const s = cands[randInt(holder, cands.length)]!;
      const e = job.kind === "tube" ? s + job.len : s - job.len;
      used.add(s);
      used.add(e);
      (job.kind === "tube" ? tubes : holes).push({ from: s, to: e });
    }
    if (!ok) continue;
    tubes.sort((a, b) => a.from - b.from);
    holes.sort((a, b) => a.from - b.from);
    const board = { tubes, holes };
    if (validateBoard(board).length === 0) return board;
  }
  // Practically unreachable; the classic board is always a valid fallback.
  return cloneBoard(SC2_CLASSIC_BOARD);
}
