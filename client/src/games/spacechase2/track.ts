/**
 * The race track's geometry: 100 pads laid out along a winding route that
 * climbs up the screen (Start dock at the bottom, finish gate at the top), plus
 * the curves boost tubes and black-hole trails follow. Pure math, no DOM: the
 * board renderer and the ship animator both read from here, and it is unit
 * tested (pads never overlap, the route always climbs).
 *
 * World units: the track is WORLD_W wide; y grows downward (SVG), so space 1
 * sits near the bottom and space 100 near the top.
 */

export const WORLD_W = 1000;
export const PAD_COUNT = 100;
/** Pad size (square, world units). */
export const PAD_SIZE = 56;

export interface Pt {
  x: number;
  y: number;
}

export interface Track {
  /** World height. */
  height: number;
  /** pads[n] = centre of space n (1..100); pads[0] = the Start dock centre. */
  pads: Pt[];
  /** Direction of travel at each pad, radians (0 = pointing up the screen). */
  heading: number[];
  /** The route as an SVG path through every pad, Start dock first. */
  routePath: string;
}

/** Start dock art (960 x 480) at world scale, with a row of six landing pads. */
export const DOCK_W = 620;
export const DOCK_H = 310;
/** The landing pads on the dock art: first pad's centre, spacing and row height (fractions). */
const DOCK_PAD_X0 = 0.15;
const DOCK_PAD_STEP = 0.1397;
export const DOCK_PAD_Y = 0.536;
const DOCK_PADS = 6;
/** Finish gate size, and how far its centre sits above space 99. */
export const GATE_SIZE = 300;
const GATE_GAP = 200;

const TOP_MARGIN = 400;
const BOTTOM_MARGIN = 420;
/** Height the route climbs from space 1 to space 100. */
const CLIMB = 5200;

/** The winding centre line: x as a function of progress t in [0,1]. */
function routeX(t: number): number {
  return WORLD_W / 2 + 315 * Math.sin(2 * Math.PI * (t * 3.25 + 0.06)) + 55 * Math.sin(2 * Math.PI * (t * 7.1 + 0.3));
}

let cached: Track | null = null;

/** Build (once) and return the track geometry. */
export function getTrack(): Track {
  if (cached) return cached;
  const height = TOP_MARGIN + CLIMB + BOTTOM_MARGIN;
  const yAt = (t: number) => height - BOTTOM_MARGIN - t * CLIMB;

  // Sample the curve finely, then place pads at equal distances along it.
  const N = 6000;
  const pts: Pt[] = [];
  const cum: number[] = [0];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    pts.push({ x: routeX(t), y: yAt(t) });
    if (i > 0) cum.push(cum[i - 1]! + Math.hypot(pts[i]!.x - pts[i - 1]!.x, pts[i]!.y - pts[i - 1]!.y));
  }
  const total = cum[N]!;
  const pads: Pt[] = [];
  let j = 0;
  for (let k = 0; k < PAD_COUNT; k++) {
    const target = (k / (PAD_COUNT - 1)) * total;
    while (j < N && cum[j + 1]! < target) j++;
    const seg = cum[j + 1]! - cum[j]! || 1;
    const f = Math.min(1, Math.max(0, (target - cum[j]!) / seg));
    const a = pts[j]!;
    const b = pts[Math.min(N, j + 1)]!;
    pads.push({ x: a.x + (b.x - a.x) * f, y: a.y + (b.y - a.y) * f });
  }
  // Space 100 is the finish gate: lift it clear of the last pads so its ring doesn't cover them.
  const last = pads[PAD_COUNT - 2]!;
  pads[PAD_COUNT - 1] = { x: Math.min(WORLD_W - 190, Math.max(190, last.x)), y: last.y - GATE_GAP };
  const first = pads[0]!;
  const half = DOCK_W / 2 + 10;
  const dock: Pt = { x: Math.min(WORLD_W - half, Math.max(half, first.x - 60)), y: first.y + 235 };
  const all = [dock, ...pads];

  const heading = all.map((p, i) => {
    const next = all[Math.min(all.length - 1, i + 1)]!;
    const prev = all[Math.max(0, i - 1)]!;
    const dx = (i < all.length - 1 ? next.x - p.x : p.x - prev.x) || 0;
    const dy = (i < all.length - 1 ? next.y - p.y : p.y - prev.y) || -1;
    return Math.atan2(dx, -dy);
  });
  heading[0] = 0; // parked ships point straight up the dock

  const routePath = all.map((p, i) => `${i === 0 ? "M" : "L"}${p.x.toFixed(1)} ${p.y.toFixed(1)}`).join(" ");
  cached = { height, pads: all, heading, routePath };
  return cached;
}

/** A cubic Bezier from pad `a` to pad `b`, bowed out to one side so it doesn't lie on the route. */
export interface Curve {
  p0: Pt;
  c1: Pt;
  c2: Pt;
  p1: Pt;
}

const curveCache = new Map<string, Curve>();

/**
 * Curve for a boost tube or a black-hole trail. It bows out to whichever side
 * keeps it farthest from the other pads (tubes prefer one side, trails the
 * other when both are equally clear), so links don't run over the route.
 */
export function linkCurve(from: number, to: number, kind: "tube" | "hole"): Curve {
  const key = `${from}-${to}-${kind}`;
  const hit = curveCache.get(key);
  if (hit) return hit;
  const t = getTrack();
  const p0 = t.pads[from]!;
  const p1 = t.pads[to]!;
  const dx = p1.x - p0.x;
  const dy = p1.y - p0.y;
  const len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len;
  const ny = dx / len;
  const base = Math.min(260, 70 + len * 0.22);
  const lo = Math.min(from, to);
  const hi = Math.max(from, to);
  let best: Curve | null = null;
  let bestScore = -Infinity;
  const prefer = kind === "tube" ? 1 : -1;
  for (const side of [prefer, -prefer]) {
    // Even bows of several sizes, plus lopsided ones (bulging near one end).
    const shapes: [number, number][] = [
      [base, base],
      [base * 1.6, base * 1.6],
      [base * 0.5, base * 0.5],
      [base * 2.2, base * 2.2],
      [base * 0.25, base * 0.25],
      [base * 2, base * 0.4],
      [base * 0.4, base * 2],
    ];
    for (const [b1, b2] of shapes) {
      const bow = b1 === b2 ? b1 : -1;
      const c: Curve = {
        p0,
        c1: { x: clampX(p0.x + dx * 0.25 + side * nx * b1), y: p0.y + dy * 0.25 + side * ny * b1 },
        c2: { x: clampX(p0.x + dx * 0.75 + side * nx * b2), y: p0.y + dy * 0.75 + side * ny * b2 },
        p1,
      };
      // Clearance: the closest any point of the curve comes to a pad it doesn't start or end on.
      let clear = Infinity;
      for (let u = 0.08; u <= 0.92; u += 0.04) {
        const q = curvePoint(c, u);
        for (let n = 1; n < t.pads.length; n++) {
          if (Math.abs(n - lo) <= 1 || Math.abs(n - hi) <= 1) continue;
          clear = Math.min(clear, Math.hypot(q.x - t.pads[n]!.x, q.y - t.pads[n]!.y));
        }
      }
      // Small nudge toward the preferred side and a normal bow, so ties look consistent.
      const score = Math.min(clear, 140) + (side === prefer ? 4 : 0) + (bow === base ? 2 : 0);
      if (score > bestScore) {
        bestScore = score;
        best = c;
      }
    }
  }
  curveCache.set(key, best!);
  return best!;
}

function clampX(x: number): number {
  return Math.min(WORLD_W - 30, Math.max(30, x));
}

export function curvePath(c: Curve): string {
  const f = (p: Pt) => `${p.x.toFixed(1)} ${p.y.toFixed(1)}`;
  return `M${f(c.p0)} C${f(c.c1)} ${f(c.c2)} ${f(c.p1)}`;
}

/** Point on a cubic Bezier at u in [0,1]. */
export function curvePoint(c: Curve, u: number): Pt {
  const v = 1 - u;
  const a = v * v * v;
  const b = 3 * v * v * u;
  const d = 3 * v * u * u;
  const e = u * u * u;
  return { x: a * c.p0.x + b * c.c1.x + d * c.c2.x + e * c.p1.x, y: a * c.p0.y + b * c.c1.y + d * c.c2.y + e * c.p1.y };
}

/** Heading (radians, 0 = up) of a Bezier at u. */
export function curveHeading(c: Curve, u: number): number {
  const p = curvePoint(c, Math.max(0, u - 0.01));
  const q = curvePoint(c, Math.min(1, u + 0.01));
  return Math.atan2(q.x - p.x, -(q.y - p.y));
}

/** Centre of landing pad `slot` when `count` ships use the dock (kept to the middle pads). */
export function dockPoint(slot: number, count: number): Pt {
  const dock = getTrack().pads[0]!;
  const pad = Math.min(DOCK_PADS - 1, Math.floor((DOCK_PADS - Math.min(DOCK_PADS, count)) / 2) + slot);
  return { x: dock.x + (DOCK_PAD_X0 + DOCK_PAD_STEP * pad - 0.5) * DOCK_W, y: dock.y };
}

/**
 * Where a ship rests on space n: its own landing pad at Start, else the pad's
 * centre, nudged apart if ships share it (the finish can hold more than one).
 */
export function restPoint(space: number, slot: number, count: number): Pt {
  if (space <= 0) return dockPoint(slot, count);
  const p = getTrack().pads[Math.min(PAD_COUNT, space)]!;
  if (count <= 1) return p;
  return { x: p.x + (slot - (count - 1) / 2) * 34, y: p.y + (slot % 2) * 8 };
}

/** Evenly spaced points along a curve, from `start` in from one end to `end` short of the other. */
export function alongCurve(c: Curve, start: number, end: number, step: number): { p: Pt; heading: number; s: number }[] {
  const N = 240;
  const len: number[] = [0];
  let prev = curvePoint(c, 0);
  for (let i = 1; i <= N; i++) {
    const q = curvePoint(c, i / N);
    len.push(len[i - 1]! + Math.hypot(q.x - prev.x, q.y - prev.y));
    prev = q;
  }
  const total = len[N]!;
  const out: { p: Pt; heading: number; s: number }[] = [];
  let j = 0;
  for (let s = start; s <= total - end + 0.01; s += step) {
    while (j < N - 1 && len[j + 1]! < s) j++;
    const u = (j + Math.min(1, Math.max(0, (s - len[j]!) / (len[j + 1]! - len[j]! || 1)))) / N;
    out.push({ p: curvePoint(c, u), heading: curveHeading(c, u), s });
  }
  return out;
}

export function curveLength(c: Curve): number {
  let total = 0;
  let prev = curvePoint(c, 0);
  for (let i = 1; i <= 240; i++) {
    const q = curvePoint(c, i / 240);
    total += Math.hypot(q.x - prev.x, q.y - prev.y);
    prev = q;
  }
  return total;
}
