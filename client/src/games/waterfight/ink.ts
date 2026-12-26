/** Effects drawn like ink on a comic page. Pure canvas drawing: no state, no timing. */
export const INK = "#150628";
export const PINK = "#ff2f7d";
export const ORANGE = "#ff8a1e";
export const PURPLE = "#6a1fc4";
export const CYAN = "#00e5ff";
export const YELLOW = "#ffe14a";
export const WATER = "#e9fbff";
export const SKY = "#8fdcf5";

type G = CanvasRenderingContext2D;
type Pt = readonly [number, number];

export const clamp = (v: number, a = 0, b = 1): number => Math.max(a, Math.min(b, v));
export const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
export const easeOut = (k: number): number => 1 - (1 - clamp(k)) ** 3;
export const easeIn = (k: number): number => clamp(k) ** 3;
export const easeBoth = (k: number): number => ((k = clamp(k)), k < 0.5 ? 4 * k ** 3 : 1 - (-2 * k + 2) ** 3 / 2);
export const easeBack = (k: number): number => ((k = clamp(k) - 1), 1 + 2.7 * k * k * k + 1.7 * k * k);

/** The same "random" numbers for the same seed, so a drawing holds still until it is redrawn. */
export const rng = (seed: number) => (): number => {
  seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
  return seed / 4294967296;
};

export function path(g: G, pts: readonly Pt[]): void {
  g.beginPath();
  pts.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y)));
  g.closePath();
}

export function burst(g: G, x: number, y: number, r: number, points: number, seed: number, fill: string, line = 9, inner = 0.5): void {
  const q = rng(seed);
  const p: Pt[] = [];
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + (q() - 0.5) * 0.16;
    const d = i % 2 ? r * (inner + q() * 0.13) : r * (0.75 + q() * 0.45);
    p.push([x + Math.cos(a) * d, y + Math.sin(a) * d]);
  }
  path(g, p);
  g.fillStyle = fill;
  g.fill();
  if (line) {
    g.lineWidth = line;
    g.lineJoin = "round";
    g.strokeStyle = INK;
    g.stroke();
  }
}

/** A wet burst: long and short tongues of water that curve in to the middle. */
export function splat(g: G, x: number, y: number, r: number, seed: number, fill: string, edge: number): void {
  const q = rng(seed);
  const n = 21;
  const p: Pt[] = [];
  for (let i = 0; i < n; i++) p.push([((i + (q() - 0.5) * 0.7) / n) * Math.PI * 2, r * (i % 3 === 0 ? 0.95 + q() * 0.5 : 0.5 + q() * 0.35)]);
  g.beginPath();
  p.forEach(([a, d], i) => {
    const b = p[(i + n - 1) % n]![0];
    const c = p[(i + 1) % n]![0];
    const lo = i ? (a + b) / 2 : (a + b - Math.PI * 2) / 2;
    const hi = i < n - 1 ? (a + c) / 2 : (a + c + Math.PI * 2) / 2;
    const v = r * 0.42;
    const m = r * 0.5;
    if (!i) g.moveTo(x + Math.cos(lo) * v, y + Math.sin(lo) * v);
    g.quadraticCurveTo(x + Math.cos(a - 0.05) * m, y + Math.sin(a - 0.05) * m, x + Math.cos(a) * d, y + Math.sin(a) * d);
    g.quadraticCurveTo(x + Math.cos(a + 0.05) * m, y + Math.sin(a + 0.05) * m, x + Math.cos(hi) * v, y + Math.sin(hi) * v);
  });
  g.closePath();
  g.fillStyle = fill;
  g.fill();
  if (edge) {
    g.lineWidth = edge;
    g.strokeStyle = INK;
    g.lineJoin = "round";
    g.stroke();
  }
}

export function drop(g: G, x: number, y: number, r: number, dir: number, fill: string): void {
  g.save();
  g.translate(x, y);
  g.rotate(dir);
  g.beginPath();
  g.moveTo(-r * 2.3, 0);
  g.quadraticCurveTo(0, -r * 0.95, r * 0.7, 0);
  g.quadraticCurveTo(0, r * 0.95, -r * 2.3, 0);
  g.fillStyle = fill;
  g.fill();
  g.lineWidth = Math.min(5, r * 0.4);
  g.strokeStyle = INK;
  g.stroke();
  g.restore();
}

/** Drops thrown out from a point and falling. */
export function drops(g: G, x: number, y: number, age: number, seed: number, n: number, power: number, color = WATER): void {
  const q = rng(seed);
  for (let i = 0; i < n; i++) {
    const a = q() * Math.PI * 2;
    const v = power * (0.35 + q() * 0.9);
    const r = (9 + q() * 24) * (1 - age * 0.75);
    if (r < 2) continue;
    drop(g, x + Math.cos(a) * v * easeOut(age * 1.5), y + Math.sin(a) * v * easeOut(age * 1.5) + 520 * age * age, r, Math.atan2(Math.sin(a) * v + 1040 * age, Math.cos(a) * v), i % 4 ? color : SKY);
  }
}

/** Energy lines rushing out of a point. */
export function rays(g: G, x: number, y: number, seed: number, power: number, reach: number, colors: readonly string[] = [INK, PURPLE, PINK]): void {
  const q = rng(seed);
  for (let i = 0; i < 44 * power; i++) {
    const a = q() * Math.PI * 2;
    const w = 0.004 + q() * 0.016;
    const d = reach * lerp(0.3, 0.17, power * q());
    path(g, [[x + Math.cos(a) * d, y + Math.sin(a) * d], [x + Math.cos(a - w) * reach, y + Math.sin(a - w) * reach], [x + Math.cos(a + w) * reach, y + Math.sin(a + w) * reach]]);
    g.fillStyle = colors[i % colors.length]!;
    g.fill();
  }
}

/** The hot sky behind a big moment. */
export function sunburst(g: G, x: number, y: number, turn: number, W: number, H: number, hue: readonly [string, string, string, string] = ["#ffb02e", "#ff5a4d", "#ff2f8d", "#5b17b8"]): void {
  const G2 = g.createRadialGradient(x, y, 0, x, y, Math.max(W, H) * 0.8);
  hue.forEach((c, i) => G2.addColorStop([0, 0.3, 0.6, 1][i]!, c));
  g.fillStyle = G2;
  g.fillRect(-W, -H, W * 3, H * 3);
  const q = rng(9);
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2 + q() * 0.2 + turn;
    const w = 0.05 + q() * 0.07;
    path(g, [[x, y], [x + Math.cos(a - w) * 3000, y + Math.sin(a - w) * 3000], [x + Math.cos(a + w) * 3000, y + Math.sin(a + w) * 3000]]);
    g.fillStyle = i % 2 ? `${hue[2]}66` : `${hue[0]}55`;
    g.fill();
  }
}

export interface BalloonLook {
  main: string;
  dark: string;
  dots: string;
  /** Steel bands around it, for the ones that need holding together. */
  bands?: string;
}
/** The basic balloon is blue, like its painted card. */
export const BASIC: BalloonLook = { main: "#2f9dff", dark: "#1550b8", dots: "#8fdcff" };
export const BALLOONS: Record<string, BalloonLook> = {
  basic: BASIC,
  mega: { main: "#2c6fd6", dark: "#12306f", dots: "#8fc0ff", bands: "#39404f" },
  giant: { main: "#a24bff", dark: "#5a17a8", dots: "#d79bff" },
  golden: { main: "#ffc21a", dark: "#c46a00", dots: "#fff19a" },
  flashflood: { main: "#19c8e8", dark: "#0a5fae", dots: "#a9f4ff" },
};

/** `frame` is the drawing number: the balloon wobbles from one drawing to the next. */
export function balloon(g: G, x: number, y: number, r: number, frame: number, dir: number, speed: number, look: BalloonLook = BASIC, art?: HTMLImageElement): void {
  const sq = 1 + 0.1 * (frame % 2 ? 1 : -1) * Math.min(1, speed + 0.25);
  if (speed > 0) {
    const q = rng(frame * 7919 + 5);
    g.save();
    g.translate(x, y);
    g.rotate(dir);
    for (let i = 0; i < 9; i++) {
      const yy = (i - 4) * r * 0.23;
      const l = r * (2.4 + q() * 3.2) * speed;
      const h = r * (0.05 + q() * 0.12);
      path(g, [[r * 0.2, yy - h], [-l, yy], [r * 0.2, yy + h]]);
      g.fillStyle = [WATER, look.main, YELLOW, CYAN][i % 4]!;
      g.fill();
    }
    g.restore();
  }
  g.save();
  g.translate(x, y);
  g.rotate(dir + (frame % 4) * 0.07);
  g.scale(sq * 1.1, (Math.cos(dir) < 0 ? -1 : 1) / sq); // the shine stays on top either way
  if (art) {
    // The painting flies down and to the left, its water trailing behind: turn it level, centered on
    // the balloon itself. A new card_balloon painting may need these four numbers changed.
    const [cx, cy, wide, tilt] = [0.32, 0.67, 0.54, 0.62];
    const k = (r * 2) / (art.width * wide);
    g.scale(-1, 1);
    g.rotate(tilt);
    g.drawImage(art, -art.width * k * cx, -art.height * k * cy, art.width * k, art.height * k);
    g.restore();
    return;
  }
  const line = clamp(r * 0.12, 4, 12);
  g.lineJoin = "round";
  g.strokeStyle = INK;
  path(g, [[-r * 0.9, 0], [-r * 1.32, -r * 0.26], [-r * 1.24, r * 0.24]]);
  g.fillStyle = look.dark;
  g.fill();
  g.lineWidth = line * 0.8;
  g.stroke();
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.fillStyle = look.main;
  g.fill();
  g.save();
  g.clip();
  g.beginPath();
  g.arc(-r * 0.3, -r * 0.34, r * 1.12, 0, 7);
  g.arc(0, 0, r * 1.6, 0, 7, true);
  g.fillStyle = look.dark;
  g.fill();
  g.fillStyle = look.dots;
  for (let i = 0; i < 7; i++)
    for (let j = 0; j < 5; j++) {
      g.beginPath();
      g.arc(-r * 0.75 + i * r * 0.17 + (j % 2) * r * 0.085, -r * 0.75 + j * r * 0.15, r * 0.05 * (1 - j * 0.13), 0, 7);
      g.fill();
    }
  if (look.bands) {
    for (const [x, w] of [[-0.42, 0.26], [0.42, 0.26]] as const) {
      g.beginPath();
      g.ellipse(x * r, 0, r * w, r * 1.02, 0, -Math.PI / 2, Math.PI / 2, x < 0);
      g.strokeStyle = INK;
      g.lineWidth = r * 0.27;
      g.stroke();
      g.strokeStyle = look.bands;
      g.lineWidth = r * 0.17;
      g.stroke();
      g.fillStyle = "#c9d3e6";
      for (const a of [-1, -0.4, 0.2, 0.8]) {
        g.beginPath();
        g.arc(x * r + Math.sign(x) * Math.cos(a) * r * w, Math.sin(a) * r * 1.02, r * 0.045, 0, 7);
        g.fill();
      }
    }
  }
  g.restore();
  g.beginPath();
  g.ellipse(r * 0.34, -r * 0.46, r * 0.26, r * 0.11, 0.6, 0, 7);
  g.fillStyle = "#fff";
  g.fill();
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.lineWidth = line;
  g.stroke();
  g.restore();
}

export function heart(g: G, x: number, y: number, r: number, full: boolean): void {
  g.beginPath();
  g.moveTo(x, y + r);
  g.bezierCurveTo(x - r * 1.7, y - r * 0.2, x - r * 0.9, y - r * 1.4, x, y - r * 0.45);
  g.bezierCurveTo(x + r * 0.9, y - r * 1.4, x + r * 1.7, y - r * 0.2, x, y + r);
  g.fillStyle = full ? "#ff3b5c" : "#3b1a63";
  g.fill();
  g.lineWidth = r * 0.24;
  g.lineJoin = "round";
  g.strokeStyle = INK;
  g.stroke();
  if (!full) return;
  g.beginPath();
  g.ellipse(x - r * 0.42, y - r * 0.42, r * 0.2, r * 0.13, -0.6, 0, 7);
  g.fillStyle = "#fff";
  g.fill();
}

/** A forked bolt from the sky down to a point. */
export function bolt(g: G, x: number, y: number, seed: number, width: number): void {
  const q = rng(seed);
  const pts: Pt[] = [];
  const top = -80;
  const n = 7;
  for (let i = 0; i <= n; i++) pts.push([x + (i === n ? 0 : (q() - 0.5) * 190 + (n - i) * 14), lerp(top, y, i / n)]);
  const side = (s: number): Pt[] => pts.map(([px, py], i) => [px + s * width * (1 - i / n) + s * (i === n ? 0 : 5), py]);
  path(g, [...side(-1), ...side(1).reverse()]);
  g.lineJoin = "miter";
  g.lineWidth = 16;
  g.strokeStyle = INK;
  g.stroke();
  g.fillStyle = YELLOW;
  g.fill();
  path(g, [...pts.map(([px, py], i): Pt => [px - width * 0.4 * (1 - i / n), py]), ...pts.map(([px, py], i): Pt => [px + width * 0.4 * (1 - i / n), py]).reverse()]);
  g.fillStyle = "#fff";
  g.fill();
}

/** A wall of water with a curling, foaming crest. `x` is its front edge, moving left. */
export function wave(g: G, x: number, W: number, H: number, frame: number, colors: readonly [string, string, string] = ["#1aa7e0", "#0f5cc0", "#9be3f7"]): void {
  // The lip and the strokes change shape four times a second: any faster and so much light water flickers.
  const q = rng(Math.floor(frame / 3) * 31 + 7);
  const top = H * 0.2;
  const crest = (dx: number, dy: number, wob: number): void => {
    g.beginPath();
    // the back slopes away to nothing, so it leaves like water and not like a wall
    g.moveTo(x - dx + W * 2.1, H + 60);
    g.bezierCurveTo(x - dx + W * 1.75, H * 0.86, x - dx + W * 1.6, top + dy + 150, x - dx + W * 1.3, top + dy + 60);
    g.bezierCurveTo(x + dx + W * 0.7, top + dy - 60, x + dx + W * 0.4, top + dy - 40, x + dx + 120, top + dy + 40);
    // the lip, broken into fingers
    let py = top + dy + 40;
    let px = x + dx + 120;
    for (let i = 0; i < 6; i++) {
      const nx = px - 30 - q() * wob;
      const ny = py + 34 + q() * 18;
      g.quadraticCurveTo(nx - 60, py - 6, nx, ny);
      g.quadraticCurveTo(nx + 40, ny - 4, nx + 26, ny + 14);
      px = nx + 26;
      py = ny + 14;
    }
    g.bezierCurveTo(px + 190, py + 60, px + 150, H * 0.75, x + dx - 40, H + 60);
    g.closePath();
  };
  g.lineJoin = "round";
  g.strokeStyle = INK;
  crest(0, 0, 46);
  g.fillStyle = colors[2];
  g.fill();
  g.lineWidth = 16;
  g.stroke();
  crest(34, 26, 30); // a thin bright edge: a wide white one sweeping by is a flash
  g.fillStyle = colors[0];
  g.fill();
  crest(190, 120, 24);
  g.fillStyle = colors[1];
  g.fill();
  // currents sweeping up and over: long brush strokes, deep ones first, then light, then foam
  g.save();
  g.clip();
  const deep = "rgb(21 6 40 / 0.34)";
  for (let i = 0; i < 26; i++) {
    const foam = i > 19;
    const xx = x + 150 + ((i * 0.755) % 1) * W * 1.55;
    const yy = top + 190 + ((i * 0.57 + 0.015) % 1) * (H - top - 120);
    const l = (foam ? 240 : 380) + ((i * 0.37) % 1) * 320;
    const fat = (foam ? 8 : 34) + ((i * 0.61) % 1) * (foam ? 9 : 46);
    g.fillStyle = i < 9 ? deep : foam ? colors[2] : colors[0];
    g.beginPath();
    g.moveTo(xx, yy);
    g.bezierCurveTo(xx + l * 0.3, yy - fat * 3.4, xx + l * 0.7, yy - fat * 2.2, xx + l, yy + fat);
    g.bezierCurveTo(xx + l * 0.7, yy - fat * 0.7, xx + l * 0.35, yy - fat * 1.7, xx, yy);
    g.fill();
  }
  // printed dots fading up from the deep end
  g.fillStyle = deep;
  for (let r = 0; r < 9; r++)
    for (let c = 0; c < W / 26 + 2; c++) {
      g.beginPath();
      g.arc(c * 26 + (r % 2) * 13, H - r * 24, 11 - r * 1.15, 0, 7);
      g.fill();
    }
  g.restore();
  // foam breaking along the top
  g.lineWidth = 8;
  g.fillStyle = colors[2];
  for (const pass of [0, 1]) {
    const p = rng(Math.floor(frame / 3) * 31 + 99);
    for (let i = 0; i < 40; i++) {
      const back = Math.max(0, (i - 27) / 13);
      const xx = x + 90 + (Math.min(i, 27) / 27) * W * 1.24 + back * W * 0.72;
      const yy = top + 60 - Math.sin(Math.min(1, i / 9) * 1.5) * 90 + p() * 26 + (Math.min(i, 27) / 27) * 70 + (H - top) * 0.92 * back ** 1.35;
      const r = 16 + p() * 24;
      g.beginPath();
      g.arc(xx, yy, r, 0, 7);
      if (pass) g.fill();
      else g.stroke();
    }
  }
  drops(g, x + 90, top + 170, 0.2 + q() * 0.1, frame, 16, 330, colors[2]);
}

/** The back of a card, for cards that fly from one player to another. */
export function cardBack(g: G, x: number, y: number, h: number, rot: number, art?: HTMLImageElement): void {
  const w = h * 0.7;
  g.save();
  g.translate(x, y);
  g.rotate(rot);
  if (art) {
    g.imageSmoothingQuality = "high"; // it is painted about four times this big
    g.drawImage(art, -w / 2, -h / 2, w, h);
    return g.restore();
  }
  path(g, [[-w / 2, -h / 2 + 4], [w / 2 - 3, -h / 2], [w / 2, h / 2 - 3], [-w / 2 + 4, h / 2]]);
  g.fillStyle = PINK;
  g.fill();
  g.lineWidth = h * 0.075;
  g.lineJoin = "round";
  g.strokeStyle = INK;
  g.stroke();
  drop(g, 0, h * 0.06, h * 0.17, Math.PI / 2, WATER);
  g.restore();
}

/** A thunderhead for a player to ride, about `w` wide, its middle at (x, y). */
export function cloud(g: G, x: number, y: number, w: number, frame: number, art?: HTMLImageElement): void {
  if (art) {
    const h = (w * 1.5 * art.height) / art.width;
    return void g.drawImage(art, x - w * 0.75, y - h * 0.42 + (frame % 6 < 3 ? 0 : 4), w * 1.5, h);
  }
  const r = w / 5;
  const puffs: [number, number, number][] = [[-1.7, 0.25, 0.8], [-0.9, -0.3, 1.05], [0.1, -0.5, 1.2], [1.1, -0.2, 1], [1.8, 0.3, 0.75], [0.9, 0.5, 0.85], [-0.2, 0.55, 0.95], [-1, 0.5, 0.8]];
  const bob = frame % 6 < 3 ? 0 : 3;
  for (const pass of [0, 1, 2]) {
    g.beginPath();
    for (const [px, py, pr] of puffs) {
      const k = pass === 0 ? r * pr + 9 : pass === 1 ? r * pr : r * pr * 0.72;
      g.moveTo(x + px * r + k, y + py * r + bob);
      g.arc(x + px * r - (pass === 2 ? r * 0.12 : 0), y + py * r + bob - (pass === 2 ? r * 0.2 : 0), k, 0, 7);
    }
    g.fillStyle = [INK, "#3a2a7a", "#5f4bb6"][pass]!;
    g.fill();
  }
}
