import assert from "node:assert";
import {
  botCell,
  FADE_LEVELS,
  FADE_LINES,
  FADE_ROUND_CAP,
  type FadeLevel,
  type FadeRound,
  FAIR_STARTS,
  legalCells,
  openRound,
  place,
  scrambledRound,
  type Side,
  SYMMETRIES,
} from "@backbone/shared";

/** A small repeatable random source, so a failure can be run again. */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const play = (cells: number[], from: FadeRound = openRound(0)) =>
  cells.reduce((round, cell) => place(round, cell).round, from);

describe("Fade rules", () => {
  it("keeps three marks a side: the fourth makes the oldest vanish", () => {
    const three = play([0, 1, 4, 8, 7, 2]);
    assert.deepStrictEqual(three.marks, [[0, 4, 7], [1, 8, 2]]);
    const fourth = place(three, 3);
    assert.strictEqual(fourth.gone, 0);
    assert.deepStrictEqual(fourth.round.marks[0], [4, 7, 3]);
  });

  it("won't let a mark go on the square being vacated", () => {
    const three = play([0, 1, 4, 8, 7, 2]);
    assert.deepStrictEqual(legalCells(three), [3, 5, 6]);
  });

  it("doesn't count the vanishing mark towards a line", () => {
    // X has 0, 1, 5 and plays 2: 0-1-2 would be a line, but 0 is gone.
    const round: FadeRound = { marks: [[0, 1, 5], [3, 4, 8]], turn: 0, placed: 6 };
    const move = place(round, 2);
    assert.strictEqual(move.line, undefined);
    // With 5 the oldest it is a line.
    assert.deepStrictEqual(place({ ...round, marks: [[5, 0, 1], [3, 4, 8]] }, 2).line, [0, 1, 2]);
  });

  it("opens in the middle or a corner only, and only for the very first mark", () => {
    assert.deepStrictEqual(legalCells(openRound(1)), [0, 2, 4, 6, 8]);
    assert.strictEqual(legalCells(play([4])).length, 8);
  });

  it("ends a round with nobody scoring after the last mark, unless that mark wins", () => {
    const last: FadeRound = { marks: [[5, 0, 1], [3, 4, 8]], turn: 0, placed: FADE_ROUND_CAP - 1 };
    assert.strictEqual(place(last, 7).dud, true);
    assert.strictEqual(place(last, 2).dud, false);
    assert.strictEqual(place({ ...last, placed: FADE_ROUND_CAP - 2 }, 7).dud, false);
  });
});

/**
 * Solve every position from an empty board, edges included.
 * 1 = the side to move can force a win, -1 = they are lost, 0 = neither.
 */
function solve(): (mine: number[], theirs: number[]) => number {
  const bits = FADE_LINES.map((line) => line.reduce((m, c) => m | (1 << c), 0));
  const key = (mine: number[], theirs: number[]) => `${mine.join("")}|${theirs.join("")}`;
  const index = new Map([["|", 0]]);
  const next: number[][] = [];
  const value: number[] = [];
  const queue: [number[], number[]][] = [[[], []]];
  for (let i = 0; i < queue.length; i++) {
    const [mine, theirs] = queue[i]!;
    const kept = mine.length === 3 ? mine.slice(1) : mine;
    next[i] = [];
    value[i] = 0;
    for (let c = 0; c < 9; c++) {
      if (mine.includes(c) || theirs.includes(c)) continue;
      const now = [...kept, c];
      const mask = now.reduce((m, x) => m | (1 << x), 0);
      if (bits.some((line) => (mask & line) === line)) {
        value[i] = 1;
        continue;
      }
      const k = key(theirs, now);
      let at = index.get(k);
      if (at === undefined) {
        at = queue.length;
        index.set(k, at);
        queue.push([theirs, now]);
      }
      next[i]!.push(at);
    }
  }
  for (let changed = true; changed; ) {
    changed = false;
    for (let i = 0; i < queue.length; i++) {
      if (value[i] !== 0) continue;
      if (next[i]!.some((n) => value[n] === -1)) value[i] = 1;
      else if (next[i]!.every((n) => value[n] === 1)) value[i] = -1;
      else continue;
      changed = true;
    }
  }
  return (mine, theirs) => value[index.get(key(mine, theirs))!]!;
}

describe("Fade fairness, by solving the whole game", function () {
  this.timeout(30_000);
  let outcome: ReturnType<typeof solve>;
  before(() => {
    outcome = solve();
  });

  it("the banned edge openings are forced wins, and the allowed ones are not", () => {
    for (let c = 0; c < 9; c++) {
      assert.strictEqual(outcome([], [c]), c % 2 === 1 ? -1 : 0, `opening on ${c}, for the side that replies`);
    }
  });

  it("FAIR_STARTS is every balanced four-mark opening, once each", () => {
    const found = new Set<string>();
    for (let a = 0; a < 9; a++)
      for (let b = 0; b < 9; b++)
        for (let c = 0; c < 9; c++)
          for (let d = 0; d < 9; d++) {
            if (new Set([a, b, c, d]).size < 4 || outcome([a, b], [c, d]) !== 0) continue;
            found.add(SYMMETRIES.map((turn) => [a, b, c, d].map((x) => turn[x]).join("")).sort()[0]!);
          }
    assert.deepStrictEqual([...FAIR_STARTS].sort(), [...found].sort());
  });

  it("a scrambled round is always one of them, whoever starts", () => {
    const random = seeded(1);
    for (let i = 0; i < 500; i++) {
      const starter = (i % 2) as Side;
      const { marks, turn, placed } = scrambledRound(starter, random);
      assert.strictEqual(turn, starter);
      assert.strictEqual(placed, 0);
      assert.strictEqual(outcome([...marks[starter]], [...marks[starter === 0 ? 1 : 0]]), 0);
    }
  });
});

describe("Fade computer players", () => {
  /** Rounds won by each side, from fair starts, taking turns to go first. */
  function contest(x: FadeLevel, o: FadeLevel, rounds: number, seed: number): [number, number, number] {
    const random = seeded(seed);
    const tally: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < rounds; i++) {
      let round = i % 4 === 0 ? openRound((i % 8 ? 1 : 0) as Side) : scrambledRound((i % 2) as Side, random);
      for (;;) {
        const side = round.turn;
        const cell = botCell(round, side === 0 ? x : o, random);
        assert.ok(legalCells(round).includes(cell), "a legal square");
        const move = place(round, cell);
        round = move.round;
        assert.ok(round.marks[0].length <= 3 && round.marks[1].length <= 3);
        assert.strictEqual(new Set(round.marks.flat()).size, round.marks.flat().length, "no shared squares");
        if (move.line) tally[side]++;
        else if (move.dud) tally[2]++;
        else continue;
        break;
      }
    }
    return tally;
  }

  it("each level beats the one below", () => {
    for (const [strong, weak] of [["medium", "easy"], ["hard", "medium"]] as const) {
      const [a, b] = contest(strong, weak, 600, 7);
      assert.ok(a > b * 1.5, `${strong} ${a} - ${b} ${weak}`);
    }
  });

  it("equal players come out about even, and few rounds go unscored", () => {
    for (const level of FADE_LEVELS) {
      const [x, o, duds] = contest(level, level, 2000, 11);
      assert.ok(Math.abs(x - o) < 200, `${level}: ${x} - ${o}`);
      assert.ok(duds < 200, `${level}: ${duds} unscored of 2000`);
    }
  });

  it("takes a win, and blocks one", () => {
    const random = seeded(3);
    const win: FadeRound = { marks: [[8, 0, 1], [3, 4, 7]], turn: 0, placed: 6 };
    assert.strictEqual(botCell(win, "hard", random), 2);
    // O keeps 3 and 4 next turn, so 5 has to be stopped.
    const block: FadeRound = { marks: [[2, 0, 7], [8, 3, 4]], turn: 0, placed: 6 };
    for (let i = 0; i < 20; i++) assert.strictEqual(botCell(block, "hard", random), 5);
  });
});
