/**
 * The four walls, 19 stacks long and two high. East's dice say where they are broken, and
 * tiles come off clockwise from there. Which tile lies where nobody knows, not even the
 * server: only how many are left is real.
 */
import type { Plan, Spot } from "./layout.js";

const STACKS = 76;
export interface Stack {
  h: 0 | 1 | 2;
  next: boolean;
}
/** Each wall by the seat it stands in front of (counted from me), from that player's right hand on. */
export function stacks(left: number, east: number, dice: readonly number[]): Stack[][] {
  const taken = Math.max(0, STACKS * 2 - left);
  const broken = ((dice[0] ?? 1) + (dice[1] ?? 1)) % STACKS;
  const h = new Array<number>(STACKS).fill(2);
  for (let k = 0; k < taken; k++) h[(broken + (k >> 1)) % STACKS]!--;
  const next = (broken + (taken >> 1)) % STACKS;
  const walls: Stack[][] = [[], [], [], []];
  for (let k = 0; k < STACKS; k++) walls[(((east - Math.floor(k / 19)) % 4) + 4) % 4]!.push({ h: h[k] as 0 | 1 | 2, next: left > 0 && k === next });
  return walls;
}

type P = readonly [number, number];
const poly = (points: readonly P[], fill: string, more = ""): string =>
  `<path d="M${points.map(([x, y]) => `${x.toFixed(1)} ${y.toFixed(1)}`).join("L")}Z" fill="${fill}" ${more}/>`;
const LIT = "#fbf3e3";
const SHADE = "#e9dcc3";
const CORAL = "#e08a74";
const TOP = "url(#mj-wt)";
const SHADOW = "#5b3a2030";
const edge = 'stroke="#c0654f" stroke-width=".6"';
const seam = 'stroke="#c9b58f" stroke-width=".45"';

/** The walls as one drawing, and where the next tile comes from. */
export function wallsHtml(p: Plan, walls: Stack[][], canDraw: boolean): { html: string; next: Spot | null } {
  if (!p.walls) return { html: "", next: null };
  let next: Spot | null = null;
  const flat = (seat: 0 | 2): string => {
    const { cx, y, w, s } = p.walls![seat].flat!;
    const u = w / 19;
    return walls[seat]!.map((c, pos) => {
      if (!c.h) return "";
      const x = cx - w / 2 + (seat === 0 ? 18 - pos : pos) * u;
      const one = s * 0.62;
      const b = y + s * 1.75;
      const t = b - c.h * one;
      const d = s * 0.52;
      let o = poly([[x + 2, b - 2], [x + u + 4, b - 2], [x + u + 7, b + 4], [x + 5, b + 4]], SHADOW) + poly([[x + 0.6, t], [x + u - 0.6, t], [x + u - 1.2, t - d], [x + 1.2, t - d]], TOP, edge);
      for (let l = 0; l < c.h; l++) {
        const y1 = t + l * one;
        o += poly([[x + 0.6, y1], [x + u - 0.6, y1], [x + u - 0.6, y1 + s * 0.17], [x + 0.6, y1 + s * 0.17]], CORAL);
        o += poly([[x + 0.6, y1 + s * 0.17], [x + u - 0.6, y1 + s * 0.17], [x + u - 0.6, y1 + one], [x + 0.6, y1 + one]], l ? SHADE : LIT, seam);
      }
      if (c.next) next = [x + u / 2, t - d];
      return `<g ${c.next ? 'class="nx"' : ""}>${o}</g>`;
    }).join("");
  };
  const run = (seat: 1 | 3): string => {
    const { far, near, wf, wn } = p.walls![seat].run!;
    const L = seat === 3 ? 1 : -1;
    const q = wn / wf;
    // Evenly spaced on the table, so further apart the nearer they are.
    const at = (v: number): readonly [number, number, number] => {
      const t = v / (v + (1 - v) * q);
      return [far[0] + (near[0] - far[0]) * t, far[1] + (near[1] - far[1]) * t, wf + (wn - wf) * t];
    };
    let o = "";
    for (let i = 0; i < 19; i++) {
      const c = walls[seat]![seat === 3 ? 18 - i : i]!;
      if (!c.h) continue;
      const A = at(i / 19);
      const B = at((i + 1) / 19);
      const y = (P0: readonly [number, number, number], l: number, k: number) => P0[1] - (c.h - l - k) * P0[2] * 0.36;
      const [a0, a1, b0, b1] = [A[0], A[0] + L * A[2], B[0], B[0] + L * B[2]];
      let g = poly([[a1, A[1]], [b1, B[1]], [b1 + L * B[2] * 0.28, B[1] + 2], [a1 + L * A[2] * 0.28, A[1] + 2]], SHADOW);
      for (let l = 0; l < c.h; l++) {
        g += poly([[a1, y(A, l, 0)], [b1, y(B, l, 0)], [b1, y(B, l, 0.3)], [a1, y(A, l, 0.3)]], CORAL) + poly([[a1, y(A, l, 0.3)], [b1, y(B, l, 0.3)], [b1, y(B, l, 1)], [a1, y(A, l, 1)]], SHADE, seam);
        g += poly([[b0, y(B, l, 0)], [b1, y(B, l, 0)], [b1, y(B, l, 0.3)], [b0, y(B, l, 0.3)]], CORAL) + poly([[b0, y(B, l, 0.3)], [b1, y(B, l, 0.3)], [b1, y(B, l, 1)], [b0, y(B, l, 1)]], LIT, seam);
      }
      g += poly([[a0, y(A, 0, 0)], [a1, y(A, 0, 0)], [b1, y(B, 0, 0)], [b0, y(B, 0, 0)]], TOP, edge);
      if (c.next) next = [(b0 + b1) / 2, (y(A, 0, 0) + y(B, 0, 0)) / 2];
      o += `<g ${c.next ? 'class="nx"' : ""}>${g}</g>`;
    }
    return o;
  };
  const drawing = flat(2) + run(3) + run(1) + flat(0);
  const tap = canDraw && next ? `<circle data-do="draw" cx="${next[0]}" cy="${next[1] + 8}" r="34" fill="#fff" fill-opacity="0"/>` : "";
  return {
    next,
    html: `<svg class="walls ${canDraw ? "go" : ""}" width="${p.W}" height="${p.H}" viewBox="0 0 ${p.W} ${p.H}" aria-hidden="true"><defs><linearGradient id="mj-wt" x2="0" y2="1"><stop stop-color="#f4ac95"/><stop offset="1" stop-color="#e68f78"/></linearGradient></defs>${drawing}${tap}</svg>`,
  };
}
