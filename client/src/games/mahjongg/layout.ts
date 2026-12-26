/**
 * Where everything lies on the table, for every kind of screen. Pure numbers, so a test can
 * check that the fullest table fits. Seats are counted from you: 1 right, 2 across, 3 left.
 */
export type Shape = "tall" | "low" | "ipad" | "wide";
export type Spot = [x: number, y: number];
export type Box = [x: number, y: number, w: number, h: number];
export interface WallLine {
  /** Near and far walls: the middle, the length, the thickness. */
  flat?: { cx: number; y: number; w: number; s: number };
  /** Side walls: they run away from you. */
  run?: { far: Spot; near: Spot; wf: number; wn: number };
}
export interface Plan {
  shape: Shape;
  W: number;
  H: number;
  /** The far edge of the table. */
  far: number;
  /** How the painting is placed so that its table edge lies there. */
  bg: { h: number; y: number };
  /** Your tiles: how wide, in how many rows, and the space between two. */
  w: number;
  rows: 1 | 2;
  gap: number;
  rack: Spot;
  /** Everyone's small tiles. */
  mw: number;
  /** Side players' groups on a wide screen. */
  sw: number;
  /** The line of buttons and your own groups on a wide screen. */
  row: number;
  seats: Record<1 | 2 | 3, { x: number; y: number; at: "left" | "right" | "center" | "side" }>;
  floor: Box;
  fw: number;
  mine: Spot;
  mineW: number;
  note: Box;
  acts: Box;
  live: { x: number; y: number; w: number };
  /** Pinned hands, at the top. */
  pins: { x: number; y: number; w: number };
  corners: { menu: Spot; card: Spot; help: Spot };
  walls: Record<0 | 1 | 2 | 3, WallLine> | null;
}

/** How much of the rack shows under the tiles. */
const ledge = (w: number): number => w * 0.36;

export function shapeOf(W: number, H: number): Shape {
  return W > H ? (H < 560 ? "low" : "wide") : W > 600 ? "ipad" : "tall";
}

export function plan(W: number, H: number): Plan {
  const shape = shapeOf(W, H);
  const base = { shape, W, H, sw: 0, row: 0, walls: null, gap: 3 };
  if (shape === "tall") {
    const k = W / 390;
    const m = 8;
    const short = Math.max(0, 650 - H);
    const spare = Math.max(0, H - 664);
    const w = Math.min(56 * k, (W - 44) / 7, Math.max(44, (H - 470) / 3.05));
    const y = H - ((w * 1.25 + ledge(w)) * 2 + 9) - 7;
    const far = Math.max(64, 112 * k - 8 + Math.min(8, spare * 0.2) - short * 0.8);
    const mw = Math.min(24.5 * k, (W - 108) / 14.6);
    const a = far - mw * 1.25 + 9;
    const st = mw * 1.25 + 12.5 + Math.min(9, spare * 0.05);
    const f0 = a + st * 3 - 1;
    const ac = y - 53;
    const nh = short ? 50 : 58;
    const mh = mw * 1.34;
    const fh = Math.max(short > 60 ? 108 : 116, Math.min(200, ac - nh - mh - 20 - f0));
    const left = (ac - nh - mh - fh - f0) / 3;
    return {
      ...base, far, bg: { h: 900 * k, y: far - 112 * k }, w, rows: 2, rack: [0, y], mw,
      seats: { 2: { x: W / 2, y: a, at: "center" }, 3: { x: m, y: a + st, at: "left" }, 1: { x: W - m, y: a + st * 2, at: "right" } },
      floor: [m, f0, W - m * 2, fh], fw: Math.min(24, fh / 4 / 1.42), mine: [m + 4, f0 + fh + left], mineW: mw,
      note: [m + 6, ac - nh - 7, W - m * 2 - 12, nh], acts: [m + 2, ac, W - m * 2 - 4, 44], live: { x: W / 2, y: f0 + fh / 2, w: 64 },
      pins: { x: 58, y: 10, w: W - 164 },
      corners: { menu: [10, 8], card: [W - 102, 8], help: [W - 54, 8] },
    };
  }
  if (shape === "low") {
    const k = W / 844;
    const small = W < 720;
    const w = Math.min(60, (W - (small ? 33.5 : 82)) / (small ? 14.36 : 14));
    const y = H - (w * 1.25 + ledge(w)) - 9;
    const mw = Math.min(23.5, (W * 0.49 - 98) / 14.9);
    const st = Math.max(38.5, mw * 1.25 + 11);
    const far = Math.min(66, 74 * k);
    const a = far - mw * 1.25 + 8;
    // This painting's table starts at 25% of its height. Close enough that the used tiles all lie on the cloth, not over the plants.
    const lowH = Math.max((H - far) / 0.75, (W * 1.78) / 2.2);
    const half = W * 0.49;
    const nh = 48;
    const ny = y - nh - 9;
    const fh = ny - far - 14;
    return {
      ...base, gap: small ? 1.5 : 3, far, bg: { h: lowH, y: far - lowH * 0.25 }, w, rows: 1, rack: [0, y], mw,
      seats: { 2: { x: 12, y: a, at: "left" }, 3: { x: 12, y: a + st, at: "left" }, 1: { x: 12, y: a + st * 2, at: "left" } },
      floor: [half + 8, far + 6, W - half - 18, fh], fw: Math.min(23, fh / 4 / 1.42), mine: [16, a + st * 3 + 4], mineW: mw,
      note: [17, ny, W * 0.5 - 22, nh], acts: [W * 0.5 + 4, ny + 2, W * 0.5 - 16, 44], live: { x: half + (W - half) / 2, y: far + (ny - far) / 2, w: 58 },
      pins: { x: 12, y: 4, w: W - 172 },
      corners: { menu: [W - 152, 8], card: [W - 102, 8], help: [W - 54, 8] },
    };
  }
  if (shape === "ipad") {
    const w = Math.min(60, (W - 110) / 14);
    const y = H - (w * 1.25 + ledge(w)) - 20;
    const mw = 40;
    const far = (190 * W) / 768;
    const st = mw * 1.25 + 22;
    const a = far - mw * 1.25 + 12;
    const f0 = a + st * 3 + 30;
    const nh = 70;
    const ny = y - 66 - nh;
    const my = ny - 64;
    const fh = Math.max(150, my - f0 - 40);
    return {
      ...base, far, bg: { h: (1180 * W) / 768, y: 0 }, w, rows: 1, rack: [0, y], mw,
      seats: { 2: { x: W / 2, y: a, at: "center" }, 3: { x: 22, y: a + st, at: "left" }, 1: { x: W - 22, y: a + st * 2, at: "right" } },
      floor: [96, f0, W - 192, fh], fw: Math.min(40, fh / 4 / 1.4), mine: [40, my], mineW: mw,
      note: [W / 2 - 290, ny, 580, nh], acts: [34, y - 60, W - 68, 44], live: { x: W / 2, y: f0 + fh / 2, w: 88 },
      pins: { x: 74, y: 18, w: W - 198 },
      corners: { menu: [18, 16], card: [W - 114, 16], help: [W - 62, 16] },
      walls: {
        2: { flat: { cx: W / 2, y: f0 - 24, w: W * 0.6, s: 14 } },
        0: { flat: { cx: W / 2, y: f0 + fh + 8, w: W * 0.68, s: 17 } },
        3: { run: { far: [84, f0 - 8], near: [44, f0 + fh + 22], wf: 20, wn: 27 } },
        1: { run: { far: [W - 84, f0 - 8], near: [W - 44, f0 + fh + 22], wf: 20, wn: 27 } },
      },
    };
  }
  const w = Math.min(68, (W - 160) / 14, (H - 330) / 5);
  const rk = w * 1.25 + ledge(w);
  const y = H - rk - 14;
  const mw = Math.min(36, W * 0.031);
  const far = Math.max(96, Math.min(H * 0.267, H - (rk + 14) - 392));
  const row = y - 60;
  const nh = 66;
  const ny = row - 46 - nh;
  const f0 = far + 44;
  const fh = ny - f0 - 10;
  const nw = Math.min(500, W * 0.43);
  // The painting's table runs from 38.25% to 87% of its height; its near edge lies behind your rack.
  const bgH = Math.max((y + w * 0.62 - far) / 0.488, (H - far) / 0.6175, W / 1.777);
  return {
    ...base, far, bg: { h: bgH, y: far - bgH * 0.3825 }, w, rows: 1, rack: [0, y], mw, sw: Math.min(30, W * 0.026), row,
    seats: { 2: { x: W / 2, y: far - mw * 1.25 + 12, at: "center" }, 3: { x: 26, y: far + 18, at: "side" }, 1: { x: W - 26, y: far + 18, at: "side" } },
    floor: [W * 0.27, f0, W * 0.46, fh], fw: Math.min(40, fh / 4 / 1.4), mine: [44, row - 6], mineW: Math.min(42, (W - 500) / 15),
    note: [W / 2 - nw / 2, ny, nw, nh], acts: [W - 540, row, 500, 44], live: { x: W / 2, y: f0 + fh / 2, w: Math.min(92, fh * 0.58) },
    pins: { x: 78, y: 20, w: W - 204 },
    corners: { menu: [20, 18], card: [W - 116, 18], help: [W - 64, 18] },
    walls: {
      2: { flat: { cx: W / 2, y: far + 20, w: W * 0.4, s: 13 } },
      0: { flat: { cx: W / 2, y: ny + nh + 10, w: W * 0.44, s: 18 } },
      3: { run: { far: [W * 0.248, far + 34], near: [W * 0.155, ny + 12], wf: 17, wn: 34 } },
      1: { run: { far: [W * 0.752, far + 34], near: [W * 0.845, ny + 12], wf: 17, wn: 34 } },
    },
  };
}
