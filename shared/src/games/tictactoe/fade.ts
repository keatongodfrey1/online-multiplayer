/**
 * Fade - the rules of Tic-Tac-Toe's new version, and its computer players.
 * Pure: no Colyseus, no clock. The room and the tests both drive it.
 *
 * Each side keeps three marks; placing a fourth makes their oldest vanish, so
 * the board never fills up. Three in a row wins the round.
 */

/** A side in the round: 0 is X (seat 0), 1 is O (seat 1). */
export type Side = 0 | 1;

export interface FadeRound {
  /** Each side's squares (0-8, row by row), oldest first, at most three. */
  readonly marks: readonly [readonly number[], readonly number[]];
  readonly turn: Side;
  /** Marks placed by the players this round (a scramble's four don't count). */
  readonly placed: number;
}

export interface FadeMove {
  round: FadeRound;
  /** The square whose mark vanished, or -1. */
  gone: number;
  /** The winning line, if this move made one. */
  line?: readonly [number, number, number];
  /** Nobody won and the round's marks are used up. */
  dud: boolean;
}

export const FADE_MARKS = 3;
/** After this many marks with no line, nobody scores the round. */
export const FADE_ROUND_CAP = 30;
export const FADE_WINS_NEEDED = 3;
export const FADE_MAX_ROUNDS = 7;

/** All 8 winning lines. */
export const FADE_LINES: ReadonlyArray<readonly [number, number, number]> = [
  [0, 1, 2],
  [3, 4, 5],
  [6, 7, 8],
  [0, 3, 6],
  [1, 4, 7],
  [2, 5, 8],
  [0, 4, 8],
  [2, 4, 6],
];

/** An empty board. */
export function openRound(starter: Side): FadeRound {
  return { marks: [[], []], turn: starter, placed: 0 };
}

/**
 * Every four-mark opening, up to turning and flipping the board, from which
 * neither side can force a win. Found by solving all 66,682 positions; a test
 * solves them again. Digits: the starter's two squares (oldest first), then the
 * other side's two.
 */
export const FAIR_STARTS = (
  "0127 0172 0216 0241 0271 0418 0428 0482 0516 0523 0532 0536 0538 0576 0583 " +
  "0584 0824 0841 0845 1024 1026 1052 1062 1305 1328 1350 1365 1378 1382 1385 " +
  "1470 1608 1643 1645 1653 1658 1670 1673 1674 1675 1684 1764 4085 4107 4167 " +
  "4173"
).split(" ");

/** Where each square goes under the board's eight turns and flips. */
export const SYMMETRIES: ReadonlyArray<readonly number[]> = [
  [0, 1, 2, 3, 4, 5, 6, 7, 8],
  [2, 1, 0, 5, 4, 3, 8, 7, 6],
  [6, 7, 8, 3, 4, 5, 0, 1, 2],
  [8, 7, 6, 5, 4, 3, 2, 1, 0],
  [0, 3, 6, 1, 4, 7, 2, 5, 8],
  [2, 5, 8, 1, 4, 7, 0, 3, 6],
  [6, 3, 0, 7, 4, 1, 8, 5, 2],
  [8, 5, 2, 7, 4, 1, 6, 3, 0],
];

type Random = () => number;
const pick = <T>(list: readonly T[], random: Random): T => list[Math.floor(random() * list.length)]!;

/** A round that opens with two marks each already on the board. */
export function scrambledRound(starter: Side, random: Random = Math.random): FadeRound {
  const turn = pick(SYMMETRIES, random);
  const [a, b, c, d] = [...pick(FAIR_STARTS, random)].map((digit) => turn[Number(digit)]!);
  const own = [a!, b!];
  const other = [c!, d!];
  return { marks: starter === 0 ? [own, other] : [other, own], turn: starter, placed: 0 };
}

/**
 * Squares the side to move may take. The very first mark on an empty board has
 * to be the middle or a corner: opening on an edge is a forced win.
 */
export function legalCells(round: FadeRound): number[] {
  const [x, o] = round.marks;
  const cells: number[] = [];
  const first = x.length + o.length === 0;
  for (let c = 0; c < 9; c++) {
    if (x.includes(c) || o.includes(c)) continue;
    if (first && c % 2 === 1) continue;
    cells.push(c);
  }
  return cells;
}

export function winningLine(marks: readonly number[]): readonly [number, number, number] | undefined {
  return marks.length < 3 ? undefined : FADE_LINES.find((line) => line.every((c) => marks.includes(c)));
}

/** Play a legal square for the side to move. The caller checks legality. */
export function place(round: FadeRound, cell: number): FadeMove {
  const me = round.turn;
  const mine = [...round.marks[me], cell];
  const gone = mine.length > FADE_MARKS ? mine.shift()! : -1;
  const placed = round.placed + 1;
  const line = winningLine(mine);
  return {
    round: {
      marks: me === 0 ? [mine, round.marks[1]] : [round.marks[0], mine],
      turn: me === 0 ? 1 : 0,
      placed,
    },
    gone,
    line,
    dud: !line && placed >= FADE_ROUND_CAP,
  };
}

// ---- computer players -------------------------------------------------------

export const FADE_LEVELS = ["easy", "medium", "hard"] as const;
export type FadeLevel = (typeof FADE_LEVELS)[number];

/** How often each level plays without looking, and how many moves ahead it looks. */
const BRAINS: Record<FadeLevel, { slip: number; depth: number }> = {
  easy: { slip: 0.35, depth: 2 },
  medium: { slip: 0.12, depth: 2 },
  hard: { slip: 0, depth: 6 },
};

const BITS = FADE_LINES.map(([a, b, c]) => (1 << a) | (1 << b) | (1 << c));
const makesLine = (mask: number): boolean => BITS.some((line) => (mask & line) === line);
const maskOf = (cells: readonly number[]): number => cells.reduce((m, c) => m | (1 << c), 0);

/**
 * How the side to move stands, looking `depth` moves ahead: above 0 = they can
 * force a win, below 0 = they are lost, 0 = neither. The sooner it happens the
 * further from 0, so a lost player holds out as long as they can.
 */
function outlook(mine: readonly number[], theirs: readonly number[], depth: number): number {
  const free = 0x1ff & ~(maskOf(mine) | maskOf(theirs));
  const kept = mine.length === FADE_MARKS ? mine.slice(1) : mine;
  const keptMask = maskOf(kept);
  for (let c = 0; c < 9; c++) if ((free >> c) & 1 && makesLine(keptMask | (1 << c))) return depth;
  if (depth <= 1) return 0;
  let best = -Infinity;
  for (let c = 0; c < 9; c++) {
    if ((free >> c) & 1) best = Math.max(best, -outlook(theirs, [...kept, c], depth - 1));
  }
  return best;
}

/** The square a computer player takes. */
export function botCell(round: FadeRound, level: FadeLevel, random: Random = Math.random): number {
  const cells = legalCells(round);
  const { slip, depth } = BRAINS[level];
  if (random() < slip) return pick(cells, random);
  let best = -Infinity;
  let good: number[] = [];
  for (const cell of cells) {
    const move = place(round, cell);
    const { marks, turn } = move.round;
    const value = move.line ? depth : -outlook(marks[turn], marks[turn === 0 ? 1 : 0], depth - 1);
    if (value > best) {
      best = value;
      good = [];
    }
    if (value === best) good.push(cell);
  }
  return pick(good, random);
}
