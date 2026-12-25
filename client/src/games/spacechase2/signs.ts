/**
 * Where the board's little signs go: "up to 63" beside each boost tube's start,
 * "down to 27" beside each black hole, and each ship's name tag. All of them
 * are placed so they never cover a space number. Pure math, unit tested.
 */
import { curvePoint, getTrack, linkCurve, PAD_COUNT, PAD_SIZE, type Pt, WORLD_W } from "./track.js";

export interface SignLink {
  from: number;
  to: number;
}
export interface Sign extends SignLink {
  up: boolean;
  /** Centre of the sign. */
  x: number;
  y: number;
}
export const SIGN_W = 94;
export const SIGN_H = 42;
export const TAG_W = 104;
export const TAG_H = 30;
/** The progress bar covers the right edge of the board on narrow screens. */
const RIGHT = WORLD_W - 95;

interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** Gap between two boxes given by their centres (negative when they overlap). */
export function gap(a: Box, b: Box): number {
  const dx = Math.abs(a.x - b.x) - (a.w + b.w) / 2;
  const dy = Math.abs(a.y - b.y) - (a.h + b.h) / 2;
  return dx > 0 && dy > 0 ? Math.hypot(dx, dy) : Math.max(dx, dy);
}

const padBox = (n: number): Box => {
  const p = getTrack().pads[n]!;
  const size = PAD_SIZE + 8;
  return { x: p.x, y: p.y, w: size, h: size };
};

/** The clearest place for a w x h box beside pad n that doesn't cover it. */
function bestSpot(n: number, w: number, h: number, avoid: Box[], curves: Pt[]): Pt {
  const p = padBox(n);
  const sideX = p.w / 2 + w / 2 + 4;
  const sideY = p.h / 2 + h / 2 + 4;
  const spots: Pt[] = [];
  for (const dy of [0, -12, 12, -24, 24, -36, 36]) spots.push({ x: p.x + sideX, y: p.y + dy }, { x: p.x - sideX, y: p.y + dy });
  for (const dx of [0, -20, 20, -40, 40, -60, 60]) spots.push({ x: p.x + dx, y: p.y - sideY }, { x: p.x + dx, y: p.y + sideY });
  // Further out, for when every close spot is taken (shuffled boards crowd some corners).
  const close = spots.length;
  for (const out of [16, 34, 56, 80])
    for (const d of [0, -24, 24, -48, 48, -72, 72])
      spots.push(
        { x: p.x + sideX + out, y: p.y + d },
        { x: p.x - sideX - out, y: p.y + d },
        { x: p.x + d, y: p.y - sideY - out },
        { x: p.x + d, y: p.y + sideY + out },
      );
  const near: Box[] = [...avoid];
  for (let k = Math.max(1, n - 25); k <= Math.min(PAD_COUNT - 1, n + 25); k++) if (k !== n) near.push(padBox(k));
  let best = spots[0]!;
  let bestScore = -Infinity;
  spots.forEach((s, i) => {
    const box = { ...s, w, h };
    let clear = 24;
    for (const o of near) clear = Math.min(clear, gap(box, o));
    let score = clear < 0 ? clear * 20 - 60 : clear;
    for (const c of curves) if (Math.abs(c.x - s.x) < w / 2 && Math.abs(c.y - s.y) < h / 2) score -= 4;
    if (s.x + w / 2 > RIGHT || s.x - w / 2 < 6) score -= 200;
    score -= i < close ? i * 0.05 : 30 + (i - close) * 0.05; // only when nothing close fits
    if (score > bestScore) {
      bestScore = score;
      best = s;
    }
  });
  return best;
}

export function placeSigns(tubes: SignLink[], holes: SignLink[]): Sign[] {
  const curves: Pt[] = [];
  for (const [list, kind] of [[tubes, "tube"], [holes, "hole"]] as const)
    for (const l of list) for (let u = 0; u <= 1; u += 0.02) curves.push(curvePoint(linkCurve(l.from, l.to, kind), u));
  const out: Sign[] = [];
  const links = [...tubes.map((l) => ({ ...l, up: true })), ...holes.map((l) => ({ ...l, up: false }))].sort((a, b) => a.from - b.from);
  for (const l of links) {
    const taken = out.map((s) => ({ x: s.x, y: s.y, w: SIGN_W, h: SIGN_H }));
    out.push({ from: l.from, to: l.to, up: l.up, ...bestSpot(l.from, SIGN_W, SIGN_H, taken, curves) });
  }
  return out;
}

/** Name tag position (relative to the ship) for a ship resting on `space`. */
export function tagOffset(space: number, signs: Sign[], slot = 0): Pt {
  // Parked side by side on the dock: every other tag sits a row lower.
  if (space <= 0) return { x: 0, y: 52 + (slot % 2) * (TAG_H + 3) };
  if (space >= PAD_COUNT) return { x: 0, y: 52 };
  const p = getTrack().pads[space]!;
  const s = bestSpot(space, TAG_W, TAG_H, signs.map((q) => ({ x: q.x, y: q.y, w: SIGN_W, h: SIGN_H })), []);
  return { x: s.x - p.x, y: s.y - p.y };
}
