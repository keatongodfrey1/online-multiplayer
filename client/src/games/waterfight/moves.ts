/**
 * Everything the fighters can be seen doing: throws, splashes, dodges, blocks, weather and the
 * comic panels. Each returns a promise that ends with the scene. Used by the fight and by the
 * short demos on the fighter select, so a move looks the same in both.
 */
import { drawing, lettering, letteringSize, painting, picture } from "./art.js";
import {
  BALLOONS, balloon, BASIC, bolt, burst, cardBack, clamp, cloud, CYAN, drop, drops, easeBack, easeIn, easeOut, heart, INK, lerp, ORANGE,
  path, PINK, PURPLE, rays, rng, SKY, splat, sunburst, WATER, wave, YELLOW,
} from "./ink.js";
import type { Actor, Look, Stage } from "./stage.js";

type G = CanvasRenderingContext2D;
/** A little list of looks, one per drawing, holding the last. */
const reel = (list: Partial<Look>[]) => (t: number): Partial<Look> => list[Math.min(list.length - 1, Math.floor(t * 12 + 1e-3))]!;
const wait = (s: Stage, sec: number) => s.wait(sec);

const SIZE: Record<string, number> = { basic: 0.075, mega: 0.13, giant: 0.17, golden: 0.115, flashflood: 0.13 };

/** A balloon in the air. It can hang there while somebody decides what to do about it. */
export class Flight {
  private from: [number, number];
  private to: [number, number];
  private e = 0;
  private goal = { from: 0, to: 0, t0: 0, dur: 1 };
  private clear: () => void;
  private readonly r: number;
  x = 0;
  y = 0;

  constructor(private s: Stage, by: Actor, at: Actor, private kind: string) {
    this.from = s.muzzle(by);
    this.to = s.chest(at);
    this.r = (SIZE[kind] ?? 0.075) * Math.max(520, (by.h + at.h) / 2);
    this.goal.t0 = s.now;
    // Bobbing in the air while somebody decides takes no more than the fighters breathing does.
    this.clear = s.lasting("front", (g) => this.draw(g), () => s.now < this.goal.t0 + this.goal.dur + 0.05);
  }

  private spot(e: number): [number, number] {
    const arc = Math.abs(this.to[0] - this.from[0]) * 0.13 + 30;
    return [lerp(this.from[0], this.to[0], e), lerp(this.from[1], this.to[1], e) - Math.sin(e * Math.PI) * arc];
  }

  private draw(g: G): void {
    const { s, goal } = this;
    const k = clamp((s.now - goal.t0) / goal.dur);
    this.e = lerp(goal.from, goal.to, k);
    const [x, y] = this.spot(this.e);
    const [ax, ay] = this.spot(this.e + 0.02);
    const moving = k < 1;
    this.x = x;
    this.y = y + (moving ? 0 : Math.sin(s.now * 3) * 7);
    const near = lerp(0.62, 1, easeOut(this.e * 1.5));
    balloon(g, this.x, this.y, this.r * near, s.frame, Math.atan2(ay - y, ax - x), moving ? 1 : 0.42, BALLOONS[this.kind] ?? BASIC, this.kind === "basic" ? picture(painting("card_balloon")) : undefined);
  }

  /** Fly on to this far along the path (0 = thrower, 1 = target, more = past them). */
  go(e: number, dur: number): Promise<void> {
    this.goal = { from: this.e, to: e, t0: this.s.now, dur };
    return wait(this.s, dur);
  }
  /** Turn toward somebody else from wherever it is now. */
  turn(at: [number, number]): void {
    this.from = [this.x, this.y];
    this.to = at;
    this.e = 0;
    this.goal = { from: 0, to: 0, t0: this.s.now, dur: 0.01 };
  }
  /** Landed, blocked or gone wide: take it off the stage, so the arena can rest. */
  end(): void {
    this.clear();
  }
}

// ---- words -------------------------------------------------------------------

/** A huge painted word. Uses the lettering art when it exists, the brush font when it doesn't. */
export function word(s: Stage, name: string, text: string, o: { x?: number; y?: number; w?: number; dur?: number; rot?: number; color?: string } = {}): Promise<void> {
  const { x = s.W / 2, y = s.H * (s.tall ? 0.3 : 0.33), w = s.tall ? 760 : 820, dur = 1, rot = -0.05, color = "#fff" } = o;
  if (s.loop) return s.wait(dur);
  const url = lettering(name);
  return s.effect(dur, "screen", (g, t, _k) => {
    const pop = easeOut(t / 0.13);
    const leave = easeIn((t - dur + 0.16) / 0.16);
    const q = rng(s.seed(8));
    const size = lerp(1.5, 1, pop) * (1 + 0.014 * (s.frame % 2));
    g.globalAlpha = clamp(pop * 1.4) * (1 - leave);
    g.translate(x + (q() - 0.5) * 5, y + (q() - 0.5) * 5 - leave * 90);
    g.rotate(rot);
    g.scale(size, size);
    const img = url ? picture(url) : undefined;
    if (img) {
      const [iw, ih] = letteringSize(name);
      const h = Math.min((w * ih) / iw, s.H * 0.42);
      const ww = (h * iw) / ih;
      g.drawImage(img, -ww / 2, -h / 2, ww, h);
    } else brush(g, text, 0, 0, Math.min(210, (w * 1.75) / Math.max(4, text.length)), color);
  });
}

/** A word that plays while everybody's name is up. Names are drawn over words, so it goes below them:
 *  lower and smaller when somebody stands halfway down an upright screen. */
export const underNames = (s: Stage): { y: number; w: number } =>
  !s.tall ? { y: s.H * 0.5, w: 680 } : s.actors.length > 4 ? { y: s.H * 0.535, w: 520 } : { y: s.H * 0.44, w: 660 };

/** "WATER TRAP!" is painted in word_water_trap. */
const wordFile = (text: string): string => `word_${text.toLowerCase().replace(/[^a-z]+/g, "_").replace(/_$/, "")}`;

/** Brush lettering with ink and split colors, for words that haven't been painted. */
export function brush(g: G, text: string, x: number, y: number, size: number, fill = "#fff", side = PINK): void {
  g.save();
  g.translate(x, y);
  g.font = `${size}px "WF Brush", sans-serif`;
  g.textAlign = "center";
  g.textBaseline = "middle";
  g.lineJoin = "round";
  const o = size * 0.045;
  g.lineWidth = size * 0.2;
  g.strokeStyle = INK;
  g.strokeText(text, o, o * 1.4);
  g.strokeText(text, 0, 0);
  g.fillStyle = CYAN;
  g.fillText(text, -o, -o * 0.5);
  g.fillStyle = side;
  g.fillText(text, o, o * 0.7);
  g.fillStyle = fill;
  g.fillText(text, 0, 0);
  g.restore();
}

// ---- attacks -----------------------------------------------------------------

/** Point the camera between two spots. */
function aim(s: Stage, a: [number, number], b: [number, number], z: number, dur: number, lead = 0.6): void {
  s.camera(lerp(a[0], b[0], lead), lerp(a[1], b[1], lead), z, dur);
}

/** Wound up and waiting, for as long as it takes. */
export function windup(s: Stage, a: Actor): void {
  s.perform(a, 1e9, (t) => ({ pose: "windup", sy: t < 0.09 ? 0.97 : 0.985 + 0.01 * (Math.floor(t * 4) % 2), lean: t < 0.09 ? 0 : -6 - 3 * (Math.floor(t * 4) % 2) }));
}

export function relax(a: Actor): void {
  a.act = undefined;
}

/** Everything at the moment the water leaves: flash, drops, the thrower's follow-through. */
function muzzleFlash(s: Stage, a: Actor, size: number): void {
  const [x, y] = s.muzzle(a);
  const seed = s.seed(2);
  void s.effect(0.4, "front", (g, t, _k) => {
    const f = Math.floor(t * 12);
    burst(g, x, y, ([170, 250, 210, 110][f] ?? 60) * size, 11, seed + f, ORANGE, 9, 0.42);
    burst(g, x, y, ([110, 170, 130, 60][f] ?? 30) * size, 9, seed + f + 9, "#ffb52e", 0, 0.45);
    drops(g, x, y, t, seed, 14, 330 * size);
  });
}

/** Only Striker's signature drawing is a shot. The others show a move of their own. */
const bigShot = (a: Actor): "throw" | "special" => (a.fighter === "striker" ? "special" : "throw");

function shoot(s: Stage, a: Actor, pose: "throw" | "special" = "throw"): void {
  s.perform(a, 0.75, (t) =>
    t < 0.25
      ? { pose, dx: 22 * (1 - t * 3), lean: t < 0.09 ? 14 : 5, sx: t < 0.09 ? 1.05 : 1.01 }
      : { pose: "recoil", lean: -8 * (1 - t), dx: -10 * (0.75 - t) },
  );
}

/** Wind up and let fly. The balloon is left hanging partway, for whatever happens next. */
export async function throwAt(s: Stage, a: Actor, b: Actor, kind = "basic"): Promise<Flight> {
  const big = kind !== "basic";
  const wound = !!a.act && a.act.dur > 1e8;
  if (!wound) windup(s, a);
  if (big) {
    s.camera(s.muzzle(a)[0], s.muzzle(a)[1] + a.h * 0.1, 1.16, 0.4);
    s.hot(0.7, 0.4, ...s.muzzle(a));
    await wait(s, 0.55);
  } else if (!wound) await wait(s, 0.22);
  shoot(s, a, big ? bigShot(a) : "throw");
  muzzleFlash(s, a, (big ? 0.6 : 0.5) * clamp(a.h / 620, 0.55, 1.2));
  s.jolt(big ? 18 : 7, big ? 9 : 4);
  const f = new Flight(s, a, b, kind);
  aim(s, s.muzzle(a), s.chest(b), big ? (s.tall ? 1.14 : 1.24) : 1.07, big ? 0.7 : 0.45);
  if (big) s.hot(0.9, 0.3, ...mid(s.muzzle(a), s.chest(b)));
  await f.go(big ? 0.62 : 0.66, big ? 0.72 : 0.38);
  return f;
}
const mid = (a: [number, number], b: [number, number]): [number, number] => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];

/** `core` "" leaves out the red star: under a comic page it would be one flash too many. */
function splashOn(s: Stage, x: number, y: number, size: number, core = "#ff3b3b"): void {
  const n = s.seed(4);
  if (s.calm) size *= 0.7;
  void s.effect(0.75, "front", (g, t, _k) => {
    const f = Math.floor(t * 12);
    if (f < 4) {
      const r = (core ? [190, 290, 330, 250] : [220, 300, 330, 340])[f]! * size;
      splat(g, x, y, r * 1.12, n, SKY, 12);
      splat(g, x, y, r * 0.8, n + 36, core ? "#fff" : "#d8f6ff", 0);
      if (f < 3 && core) burst(g, x, y, r * 0.36, 9, 5, core, 7, 0.55);
    }
    drops(g, x, y, t * 0.95 + 0.04, n + 8, 24, 470 * size);
  });
}

function reel_hit(s: Stage, b: Actor, dur: number): void {
  b.wetUntil = s.now + dur + 2.2;
  s.perform(b, dur, (t) => {
    const k = clamp(1 - t / dur);
    return t < dur * 0.6 ? { pose: "hit", dx: -26 * easeOut(t * 5), lean: -10 * k, sx: t < 0.1 ? 0.9 : 1, sy: t < 0.1 ? 1.04 : 1 } : { pose: "ready", dx: -26 * (k / 0.4), sy: 0.95 + 0.05 * (1 - k), lean: 14 * Math.cos(t * 26) * k };
  });
}

/** A balloon lands. Quick, and the game goes on. */
export async function hit(s: Stage, b: Actor, flight: Flight | undefined, amount: number, soaked = false): Promise<void> {
  if (flight) await flight.go(0.97, 0.13);
  const [x, y] = s.chest(b);
  flight?.end();
  s.jolt(15, 11);
  splashOn(s, x, y, 0.68 * clamp(b.h / 560, 0.62, 1.15));
  reel_hit(s, b, 0.85);
  const [wx, wy] = clear(s, x, y - b.h * 0.34, 245);
  void word(s, soaked ? "word_soaked" : "word_splash", soaked ? "SOAKED!" : "SPLASH!", { x: wx, y: wy, w: s.tall ? 410 : 440, dur: 0.85, rot: -0.09 });
  loseHearts(s, b, amount);
  await wait(s, 0.95);
}

/** Keep a word on the screen: turn a world spot into a screen one with room around it. */
function clear(s: Stage, x: number, y: number, room: number): [number, number] {
  const [px, py] = s.toScreen(x, y);
  return [clamp(px * s.unit, room, s.W - room), clamp(py * s.unit, 130, s.H - 160)];
}

function loseHearts(s: Stage, b: Actor, amount: number): void {
  const [x, y] = s.head(b);
  void s.effect(0.95, "front", (g, t, k) => {
    g.globalAlpha = 1 - easeIn(k);
    for (let i = 0; i < amount; i++) {
      const px = x + (i - (amount - 1) / 2) * 70;
      const py = y - 20 - 60 * easeOut(t * 3) + 150 * k * k;
      // each heart cracks in two
      for (const side of [-1, 1]) {
        g.save();
        g.translate(px + side * k * 26, py);
        g.rotate(side * k * 0.5);
        g.beginPath();
        g.rect(side < 0 ? -60 : 0, -60, 60, 120);
        g.clip();
        heart(g, 0, 0, 27, true);
        g.restore();
      }
    }
  });
}

/** Dodge: colored copies trail behind. */
export async function dodge(s: Stage, b: Actor, flight: Flight | undefined, say = true): Promise<void> {
  const near = flight?.go(0.86, 0.12);
  s.perform(b, 0.8, reel([{ pose: "dodge_smear", dx: -30, sx: 1.1 }, { pose: "dodge_smear", dx: -75 }, ...Array(5).fill({ pose: "dodge", dx: -92 }), { pose: "dodge", dx: -70 }, { pose: "ready", dx: -34, sy: 0.96 }, { pose: "ready", dx: -8 }]));
  void s.effect(0.6, "back", (g, t, k) => {
    g.globalAlpha = 0.85 * (1 - k);
    for (const [c, o] of [[PURPLE, 0.95], [PINK, 0.62], [CYAN, 0.3]] as const) s.ghost(g, b, 92 * b.face * o * clamp(t * 8), c);
  });
  s.jolt(3, 8);
  await near;
  const past = flight?.go(2.1, 0.42).then(() => flight.end());
  if (say) {
    const [x, y] = clear(s, s.head(b)[0], s.head(b)[1] + b.h * 0.12, 285);
    void word(s, "word_dodged", "DODGED!", { x, y, w: s.tall ? 470 : 500, dur: 0.75 });
  }
  await Promise.all([past, wait(s, 0.7)]);
}

/** Missed: it sails wide. */
export async function miss(s: Stage, a: Actor, b: Actor, flight?: Flight): Promise<void> {
  if (!flight) {
    shoot(s, a);
    muzzleFlash(s, a, 0.5 * clamp(a.h / 620, 0.55, 1.2));
    flight = new Flight(s, a, b, "basic");
    [flight.x, flight.y] = s.muzzle(a);
  }
  const [x, y] = s.chest(b);
  flight.turn([x + (b.x > a.x ? 1 : -1) * b.h * 0.2, y - b.h * 0.62]);
  void word(s, "word_missed", "MISSED!", { w: s.tall ? 560 : 560, dur: 0.95, y: s.H * (s.tall ? 0.26 : 0.28) });
  s.home(0.8);
  await flight.go(2, 0.8);
  flight.end();
  await wait(s, 0.15);
}

/** Something solid gets in the way. */
export async function block(s: Stage, b: Actor, flight: Flight | undefined, how: string): Promise<void> {
  if (how === "miss" || how === "wild_miss") return dodge(s, b, flight);
  const [x, y] = s.chest(b);
  const wall = how === "wall";
  const t0 = s.now;
  s.perform(b, 1.1, (t) => ({ pose: wall ? "special" : "ready", sy: t < 0.17 ? 0.94 : 0.98, lean: 8 }));
  void s.effect(1.15, "front", (g, t, k) => {
    const up = easeBack(t / 0.2);
    const out = easeIn((k - 0.8) / 0.2);
    if (wall) waterWall(g, x + b.face * b.h * 0.33, b.y, b.h * 1.12 * up * (1 - out), b.h * 0.34, s.frame);
    else umbrella(g, x + b.face * b.h * 0.2, y - b.h * 0.04, b.h * 0.33 * up * (1 - out), b.face);
  });
  if (wall) void word(s, "move_water_wall", "WATER WALL", { dur: 1.1, w: s.tall ? 620 : 640 });
  await wait(s, 0.16);
  await flight?.go(0.8, 0.12);
  if (flight) {
    splashOn(s, flight.x, flight.y, 0.6 * clamp(b.h / 560, 0.62, 1.1));
    flight.end();
    s.jolt(9, 6);
  }
  if (!wall) {
    const [wx, wy] = clear(s, s.head(b)[0], s.head(b)[1] + b.h * 0.05, 285);
    void word(s, "word_blocked", "BLOCKED!", { x: wx, y: wy, w: 470, dur: 0.8, color: YELLOW });
  }
  await wait(s, Math.max(0, 1.2 - (s.now - t0)));
}

function umbrella(g: G, x: number, y: number, r: number, face: number): void {
  if (r < 4) return;
  g.save();
  g.translate(x, y);
  g.scale(face, 1);
  g.rotate(1.2);
  g.lineJoin = g.lineCap = "round";
  g.strokeStyle = INK;
  g.lineWidth = r * 0.12;
  g.beginPath();
  g.moveTo(0, -r * 0.2);
  g.lineTo(0, r * 1.05);
  g.stroke();
  const ribs = 5;
  for (let i = 0; i < ribs; i++) {
    const a = Math.PI + (i / ribs) * Math.PI;
    const b = Math.PI + ((i + 1) / ribs) * Math.PI;
    g.beginPath();
    g.moveTo(0, -r * 0.98);
    g.quadraticCurveTo(Math.cos(a) * r * 0.9, Math.sin(a) * r * 0.9 - r * 0.2, Math.cos(a) * r * 1.1, Math.sin(a) * r * 0.1);
    const m = (a + b) / 2;
    g.quadraticCurveTo(Math.cos(m) * r * 0.95, -r * 0.22, Math.cos(b) * r * 1.1, Math.sin(b) * r * 0.1);
    g.quadraticCurveTo(Math.cos(b) * r * 0.9, Math.sin(b) * r * 0.9 - r * 0.2, 0, -r * 0.98);
    g.fillStyle = i % 2 ? "#1f6be0" : CYAN;
    g.fill();
    g.lineWidth = r * 0.07;
    g.stroke();
  }
  g.restore();
}

function waterWall(g: G, x: number, y: number, h: number, w: number, frame: number): void {
  if (h < 5) return;
  const q = rng(frame * 17 + 3);
  const shape = (inset: number): void => {
    const pts: [number, number][] = [];
    for (let i = 0; i <= 8; i++) pts.push([x - w / 2 + inset + (q() - 0.5) * 12, y - (h * i) / 8]);
    for (let i = 0; i <= 6; i++) pts.push([x - w / 2 + inset + ((w - inset * 2) * i) / 6, y - h - (i % 2 ? 55 : 8) + inset - q() * 16]);
    for (let i = 8; i >= 0; i--) pts.push([x + w / 2 - inset + (q() - 0.5) * 12, y - (h * i) / 8]);
    path(g, pts);
  };
  g.lineJoin = "round";
  shape(0);
  g.fillStyle = WATER;
  g.fill();
  g.lineWidth = 12;
  g.strokeStyle = INK;
  g.stroke();
  shape(16);
  g.fillStyle = "#27b4ee";
  g.fill();
  g.strokeStyle = WATER;
  g.lineWidth = 6;
  for (let i = 0; i < 4; i++) {
    const xx = x - w * 0.3 + i * w * 0.2;
    const o = q() * 40;
    g.beginPath();
    g.moveTo(xx, y - 20 - o);
    g.lineTo(xx + 5, y - h * 0.75 + o);
    g.stroke();
  }
  splat(g, x, y - 6, w * 0.62, frame, WATER, 8);
}

/** Power Throw: the balloon catches fire, so to speak. */
export async function power(s: Stage, a: Actor, b: Actor, flight: Flight | undefined): Promise<Flight> {
  s.hot(1, 0.15, ...s.chest(b));
  s.jolt(16, 12);
  const f = flight ?? new Flight(s, a, b, "basic");
  if (!flight) shoot(s, a, bigShot(a));
  f.turn(s.chest(b));
  void word(s, "word_power_throw", "POWER THROW!", { w: s.tall ? 700 : 720, dur: 0.9 });
  aim(s, s.chest(a), s.chest(b), 1.15, 0.4, 0.75);
  void s.effect(0.9, "front", (g, _t, _k) => burst(g, f.x, f.y, 150, 13, s.seed(5), ORANGE, 8, 0.6));
  await wait(s, 0.55);
  void f.go(0.5, 0.35);
  await wait(s, 0.35);
  return f;
}

/** Redirect or Water Trap: the balloon changes its mind. */
export async function reroute(s: Stage, by: Actor, to: Actor, flight: Flight | undefined, from: Actor, text: string): Promise<Flight> {
  const f = flight ?? new Flight(s, from, by, "basic");
  await f.go(0.82, 0.14);
  burstAt(s, f.x, f.y, 170, CYAN);
  s.jolt(10, 9);
  s.perform(by, 0.6, reel([{ pose: "throw", dx: 20 }, { pose: "throw", dx: 12 }, { pose: "recoil" }]));
  f.turn(s.chest(to));
  void word(s, wordFile(text), text, { dur: 1, color: YELLOW, ...underNames(s) });
  aim(s, s.chest(by), s.chest(to), 1.05, 0.5);
  await f.go(0.55, 0.45);
  await wait(s, 0.4);
  return f;
}
function burstAt(s: Stage, x: number, y: number, r: number, color: string): void {
  void s.effect(0.3, "front", (g, t, _k) => burst(g, x, y, r * [0.7, 1, 0.8, 0.5][Math.min(3, Math.floor(t * 12))]!, 11, s.seed(3), color, 8, 0.45));
}

/** An attack is called off. */
export async function cancel(s: Stage, b: Actor, flight: Flight | undefined, text: string): Promise<void> {
  await flight?.go(0.85, 0.12);
  s.perform(b, 0.7, reel([{ pose: "windup" }, { pose: "throw", dx: 20 }, { pose: "throw", dx: 8 }, { pose: "recoil" }]));
  if (flight) {
    burstAt(s, flight.x, flight.y, 160, "#fff");
    flight.end();
  }
  s.jolt(6, 6);
  await word(s, wordFile(text), text, { dur: 1.1, ...underNames(s) });
}

/** Flash Flood: a wall of water through everybody. */
export async function flood(s: Stage, a: Actor | undefined, everyone: Actor[]): Promise<void> {
  if (a) s.perform(a, 1.5, reel([{ pose: "windup" }, { pose: "windup" }, { pose: "windup" }, { pose: bigShot(a), dx: 18 }]));
  s.camera(s.W / 2, s.H * 0.5, 1.05, 0.5);
  await wait(s, 0.35);
  await waveThrough(s, everyone, 1.4);
  await wait(s, 0.35); // let the water settle before the first splash
}

async function waveThrough(s: Stage, everyone: Actor[], dur: number, colors?: [string, string, string]): Promise<void> {
  s.jolt(12, 6);
  let done = 0;
  const xs = [...everyone].sort((p, r) => r.x - p.x);
  await s.effect(dur, "front", (g, _t, k) => {
    if (s.calm) {
      // The water just rises and sinks, see-through.
      g.globalAlpha = 0.45 * Math.sin(k * Math.PI);
      g.fillStyle = colors?.[1] ?? "#0f5cc0";
      g.fillRect(-s.W, s.H * (1 - 0.7 * Math.sin(k * Math.PI)), s.W * 3, s.H * 2);
      if (k > 0.4) while (done < xs.length) reel_hit(s, xs[done++]!, 0.9);
      return;
    }
    const x = lerp(s.W * 1.15, -s.W * 2.15, k);
    wave(g, x, s.W, s.H * (1 - s.dock * 0.6), s.frame, colors);
    while (done < xs.length && x < xs[done]!.x) reel_hit(s, xs[done++]!, 0.9);
  });
}

// ---- the panels ----------------------------------------------------------------

interface Panel {
  p: [number, number][];
  from: [number, number];
  show: "face" | "burst" | "thrower" | "eyes";
}
const WIDE: Panel[] = [
  { p: [[0, 0], [0.47, 0], [0.585, 0.56], [0, 0.67]], from: [-1, -0.3], show: "face" },
  { p: [[0.485, 0], [1, 0], [1, 0.74], [0.655, 0.8]], from: [1, -0.4], show: "burst" },
  { p: [[0, 0.69], [0.59, 0.578], [0.66, 0.98], [0.665, 1], [0, 1]], from: [-0.6, 1], show: "thrower" },
  { p: [[0.66, 0.822], [1, 0.762], [1, 1], [0.688, 1]], from: [1, 0.8], show: "eyes" },
];
const TALL: Panel[] = [
  { p: [[0, 0], [1, 0], [1, 0.27], [0, 0.36]], from: [-1, -0.2], show: "face" },
  { p: [[0, 0.372], [1, 0.282], [1, 0.665], [0, 0.735]], from: [1, 0], show: "burst" },
  { p: [[0, 0.747], [1, 0.677], [1, 1], [0, 1]], from: [-0.4, 1], show: "thrower" },
];

/** The screen cracks into comic panels. `by` is missing when the weather did it. */
export async function panels(s: Stage, b: Actor, by: Actor | undefined, w: { name: string; text: string; dur: number }): Promise<void> {
  const set = s.tall ? TALL : WIDE;
  const stay = w.dur - 0.32;
  void wait(s, 0.3).then(() => word(s, w.name, w.text, { x: s.W / 2, y: s.H * (s.tall ? 0.36 : 0.55), w: s.tall ? 820 : 980, dur: stay, rot: -0.07 }));
  await s.effect(w.dur, "screen", (g, t, _k) => {
    const { W, H } = s;
    const leave = easeIn((t - stay) / 0.3);
    // No black screen in between: going from the white splash to ink and back is a flash of its own.
    set.forEach((pn, i) => {
      if (t < i * 0.09) return;
      const k = easeOut((t - i * 0.09) / 0.3); // slides in once: bouncing would sweep its bright edge back and forth
      const pts = pn.p.map(([x, y]): [number, number] => [x * W, y * H]);
      const xs = pts.map((a) => a[0]);
      const ys = pts.map((a) => a[1]);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      const pw = Math.max(...xs) - x;
      const ph = Math.max(...ys) - y;
      g.save();
      // It slides in and fades out: a page flying off sweeps its bright edges across everything again.
      g.translate(pn.from[0] * W * (1 - k), pn.from[1] * H * (1 - k));
      g.globalAlpha = 1 - clamp(leave);
      path(g, pts);
      g.save();
      g.clip();
      const zoom = 1 + 0.05 * clamp(t / stay);
      drawPanel(s, g, pn.show, b, by, x, y, pw, ph, zoom);
      g.restore();
      path(g, pts);
      g.lineJoin = "miter";
      g.lineWidth = 20;
      g.strokeStyle = INK;
      g.stroke();
      g.lineWidth = 9;
      g.strokeStyle = "#fff";
      g.stroke();
      g.restore();
    });
  });
}

const COLD: [string, string, string, string] = ["#b9f4ff", "#19b6ff", "#2f55e8", "#2a0f7a"];

/** How tall a pose is next to the fighter standing up: crouching shouldn't hide a face. */
const low = (fighter: string, pose: "throw" | "hit"): number => drawing(fighter, pose).h / drawing(fighter, "ready").h;

function drawPanel(s: Stage, g: G, show: Panel["show"], b: Actor, by: Actor | undefined, x: number, y: number, w: number, h: number, zoom: number): void {
  const cx = x + w / 2;
  const cy = y + h / 2;
  g.save();
  g.translate(cx, cy);
  g.scale(zoom, zoom);
  g.translate(-cx, -cy);
  const jump = Math.floor(s.frame / 4) % 2;
  if (show === "thrower" && by) {
    sunburst(g, cx, cy, s.frame * 0.004, s.W, s.H);
    rays(g, cx, cy, s.steadySeed(3), 0.6, s.W + s.H, [INK, PURPLE, "#fff"]);
    const F = h * (s.tall ? 2 : 2.5);
    s.figure(g, by.fighter, "throw", x + w * 0.42, y + h * (s.tall ? 0.12 : 0.2) + F * low(by.fighter, "throw"), F, by.face, 10 * jump);
  } else if (show === "thrower" || show === "burst") {
    sunburst(g, cx, cy, s.frame * 0.004, s.W, s.H, COLD);
    rays(g, cx, cy, s.steadySeed(3), 0.5, s.W + s.H, ["#fff", CYAN, INK]);
    const r = Math.min(w, h) * 0.4;
    const n = Math.floor(s.frame / 7);
    splat(g, cx, cy, r * 1.25, n, SKY, 12);
    splat(g, cx, cy, r * 0.96, n + 40, "#fff", 0);
    burst(g, cx, cy, r * 0.42, 10, n + 3, show === "burst" ? "#ff3b3b" : YELLOW, 9, 0.5);
    drops(g, cx, cy, 0.28, 12, 22, r * 2.1);
  } else {
    sunburst(g, cx, cy, s.frame * 0.004, s.W, s.H, COLD);
    if (show === "face") rays(g, cx, cy, s.steadySeed(3), 0.5, s.W + s.H, ["#fff", CYAN, PURPLE]);
    const close = drawing(b.fighter, "portrait");
    if (show === "face") s.figure(g, b.fighter, "hit", x + w * 0.5 + jump * 5, y + h * (0.1 + 1.75 * low(b.fighter, "hit")), h * 1.75, b.face);
    else if (!close.exact) s.figure(g, b.fighter, "ready", x + w * 0.5, y + h * 5.38, h * 5.4, b.face);
    else {
      // Right up close: the eyes sit a bit above the middle of every portrait.
      const tall = Math.max(h * 2.4, w * 1.25);
      s.figure(g, b.fighter, "portrait", x + w * 0.5, y + h * 0.5 + tall * 0.67, (tall * drawing(b.fighter, "ready").h) / close.h, b.face);
    }
    if (show === "face") {
      const side = -b.face;
      splat(g, x + w * (side < 0 ? 0.92 : 0.08), y + h * 0.62, h * 0.4, 77 + Math.floor(s.frame / 7), WATER, 10);
      drops(g, x + w * (side < 0 ? 0.8 : 0.2), y + h * 0.55, 0.2 + 0.02 * jump, 31, 20, h * 0.85);
    }
  }
  g.restore();
}

/** A big hit: freeze, then the comic page. */
export async function bigHit(s: Stage, b: Actor, by: Actor | undefined, flight: Flight | undefined, amount: number, soaked: boolean): Promise<void> {
  // Players who asked for less flashing get the quick splash instead of the page.
  if (s.calm) {
    await hit(s, b, flight, amount, soaked);
    if (soaked) b.pose = "soaked";
    return;
  }
  if (flight) await flight.go(0.97, 0.16);
  const [x, y] = s.chest(b);
  s.camera(x, y, s.tall ? 1.2 : 1.45, 0.1);
  s.jolt(20, 16);
  splashOn(s, x, y, 1.05 * clamp(b.h / 560, 0.7, 1.15), "");
  flight?.end();
  s.perform(b, 0.4, () => ({ pose: "hit", dx: -20, sx: 0.92, sy: 1.04 }));
  await wait(s, 0.24);
  const show = panels(s, b, by, soaked ? { name: "word_soaked", text: "SOAKED!", dur: 2.25 } : { name: "word_splash", text: "SPLASH!", dur: 1.6 });
  await wait(s, 0.4);
  // Behind the panels, get the arena ready for when they fly off.
  s.home(0.1);
  if (soaked) b.pose = "soaked";
  b.wetUntil = s.now + 5;
  await show;
  if (!soaked) {
    loseHearts(s, b, amount);
    s.perform(b, 0.6, (t) => ({ pose: "ready", sy: 0.94 + 0.1 * t, lean: 26 * (1 - t / 0.6) * Math.cos(t * 26) }));
  }
  await wait(s, soaked ? 0.25 : 0.2);
}

// ---- cards, hearts, weather and signature moves ------------------------------------

export type Spot = [number, number];

/** Face-down cards fly from one place to another. */
export function fly(s: Stage, from: Spot, to: Spot, n: number, size = 92): Promise<void> {
  const back = picture(painting("card_back"));
  const each = 0.4;
  const gap = Math.min(0.1, 0.4 / Math.max(1, n));
  return s.effect(each + gap * (n - 1), "front", (g, t, _k) => {
    for (let i = 0; i < n; i++) {
      const k = clamp((t - i * gap) / each);
      if (k <= 0 || k >= 1) continue;
      const e = easeOut(k);
      cardBack(g, lerp(from[0], to[0], e), lerp(from[1], to[1], e) - Math.sin(e * Math.PI) * 110, size * lerp(0.8, 1, Math.sin(k * Math.PI)), (1 - e) * 5 * (i % 2 ? 1 : -1) + (i - n / 2) * 0.1, back);
    }
  });
}
/** Where new cards come from: over the pool, out of sight. */
export const deckSpot = (s: Stage): Spot => [s.W / 2, -90];

export function heal(s: Stage, a: Actor, amount = 1): Promise<void> {
  const [x, y] = s.chest(a);
  s.perform(a, 0.8, (t) => ({ pose: "ready", sy: 1 + 0.05 * Math.sin(Math.min(1, t / 0.4) * Math.PI) }));
  return s.effect(0.85, "front", (g, t, k) => {
    g.globalAlpha = 1 - easeIn((k - 0.6) / 0.4);
    const r = lerp(0.3, 1, easeBack(t / 0.25));
    if (t < 0.25) burst(g, x, y - a.h * 0.1, a.h * 0.34, 12, s.seed(4), "#7dff9b", 0, 0.6);
    for (let i = 0; i < amount; i++) heart(g, x + (i - (amount - 1) / 2) * 90, y - a.h * 0.1 - 110 * easeOut(k), 44 * r, true);
    const q = rng(33);
    for (let i = 0; i < 8; i++) {
      const xx = x + (q() - 0.5) * a.h * 0.5;
      const yy = a.y - q() * a.h * 0.5 - 180 * k;
      g.fillStyle = "#7dff9b";
      g.strokeStyle = INK;
      g.lineWidth = 5;
      path(g, [[xx - 7, yy - 20], [xx + 7, yy - 20], [xx + 7, yy - 7], [xx + 20, yy - 7], [xx + 20, yy + 7], [xx + 7, yy + 7], [xx + 7, yy + 20], [xx - 7, yy + 20], [xx - 7, yy + 7], [xx - 20, yy + 7], [xx - 20, yy - 7], [xx - 7, yy - 7]]);
      g.stroke();
      g.fill();
    }
  });
}

/** Strike a pose with the sky on fire: how every signature move starts. */
export async function signature(s: Stage, a: Actor, name: string, text: string, dur = 1.35): Promise<void> {
  const [x, y] = s.chest(a);
  s.camera(x, y - a.h * 0.06, a.h > 640 ? 1.12 : 1.4, 0.3);
  s.hot(1, 0.2, x, y);
  s.jolt(8, 8);
  s.perform(a, dur, reel([{ pose: "windup", sy: 0.95 }, { pose: "windup" }, { pose: "special", dx: 14, sy: 1.04 }, { pose: "special", dx: 8 }]));
  await word(s, `move_${name}`, text, { dur, w: s.tall ? 780 : 820, y: s.H * (s.tall ? 0.22 : 0.24) });
  s.hot(0, 0.3);
  s.home(0.45);
}

/** What the weather does, behind and in front of the fighters. */
export function weather(s: Stage, event: string, everyone: Actor[], struck: Actor[]): Promise<void> {
  const sky = (color: string, a: number, dur: number) =>
    s.effect(dur, "back", (g, _t, k) => {
      g.globalAlpha = a * Math.sin(Math.min(1, k * 1.15) * Math.PI) ** 0.5;
      g.fillStyle = color;
      g.fillRect(-s.W, -s.H, s.W * 3, s.H * 3);
    });
  switch (event) {
    case "tidalwave":
      return waveThrough(s, everyone, 1.6);
    case "mudslide":
      return waveThrough(s, everyone, 1.6, ["#a05a2c", "#6b3518", "#e8b888"]);
    case "stormsurge":
    case "lightning":
    case "targetedstorm": {
      void sky("#1a0f4a", 0.75, 1.9);
      return (async () => {
        await wait(s, 0.7);
        for (const a of struck.length ? struck : []) {
          const [x, y] = s.chest(a);
          const n = s.seed(1);
          s.flash();
          s.jolt(18, 14);
          if (event === "stormsurge") splashOn(s, x, y, 1);
          reel_hit(s, a, 0.9);
          void s.effect(0.42, "front", (g, t, _k) => {
            if (event === "stormsurge") return;
            bolt(g, x, y, n + Math.floor(t * 12) * 3, 30);
            burst(g, x, y, 150, 13, n + Math.floor(t * 12), YELLOW, 9, 0.45);
          });
        }
        await wait(s, 0.9);
      })();
    }
    case "downpour":
    case "leakybucket":
      void sky("#1f3f9a", 0.5, 1.7);
      return s.effect(1.7, "front", (g, t, _k) => {
        const q = rng(12);
        for (let i = 0; i < 46; i++) {
          const x = q() * s.W * 1.2;
          const y = ((q() * s.H + Math.floor(t * 12) * (90 + q() * 60)) % (s.H + 120)) - 60;
          drop(g, x - y * 0.12, y, 11 + q() * 9, Math.PI / 2 + 0.12, i % 3 ? SKY : WATER);
        }
      });
    case "heatwave":
    case "sunbreak":
    case "waterparkpass":
      s.hot(0.95, 0.4, s.W * 0.5, s.H * 0.2);
      return wait(s, 1.4).then(() => s.hot(0, 0.4));
    case "rainbow":
      return s.effect(1.8, "back", (g, t, k) => {
        const grow = easeOut(t / 0.6);
        g.globalAlpha = 1 - easeIn((k - 0.75) / 0.25);
        g.lineCap = "butt";
        [INK, "#ff3b5c", ORANGE, YELLOW, "#46e08a", CYAN, "#7b4bff", INK].forEach((c, i) => {
          g.beginPath();
          g.arc(s.W / 2, s.H * (s.tall ? 0.5 : 0.78), s.W * 0.5 - i * 26, Math.PI, Math.PI + Math.PI * grow);
          g.lineWidth = 27;
          g.strokeStyle = c;
          g.stroke();
        });
      });
    case "gentlebreeze":
    case "calmwaters":
      return s.effect(1.6, "front", (g, t, k) => {
        g.lineCap = "round";
        const q = rng(5);
        for (let i = 0; i < 9; i++) {
          const y = s.H * (0.12 + q() * 0.6);
          const x = lerp(-400, s.W + 300, clamp(t / 1.3 - q() * 0.3));
          g.globalAlpha = Math.sin(k * Math.PI);
          for (const [c, l] of [[INK, 17], [WATER, 9]] as const) {
            g.beginPath();
            g.moveTo(x - 320, y);
            g.quadraticCurveTo(x - 140, y - 40, x, y);
            g.bezierCurveTo(x + 70, y + 20, x + 70, y - 60, x + 10, y - 40);
            g.lineWidth = l;
            g.strokeStyle = c;
            g.stroke();
          }
        }
      });
    default:
      s.hot(0.6, 0.4, s.W * 0.5, s.H * 0.35);
      return wait(s, 1.2).then(() => s.hot(0, 0.4));
  }
}

/** Storm Cloud: a thunderhead rolls in and picks the soaked fighter up. */
export async function cloudIn(s: Stage, a: Actor): Promise<void> {
  const from = a.x < s.W / 2 ? -300 : s.W + 300;
  await s.effect(0.55, "front", (g, t, _k) => cloud(g, lerp(from, a.x, easeOut(t / 0.5)), a.y - a.h * 0.12, a.h * 0.62, s.frame, picture(painting("storm_cloud"))));
  a.cloud = true;
  a.pose = "ready";
  s.jolt(8, 6);
}

/** The winner stands in the light, everything bursting behind. */
export function celebrate(s: Stage, a: Actor): void {
  a.pose = "win";
  s.lasting("front", (g, t) => {
    const q = rng(71);
    for (let i = 0; i < 26; i++) {
      const x = q() * s.W;
      const y = ((q() * s.H * 1.3 + Math.floor(t * 12) * (9 + q() * 14)) % (s.H * 1.2)) - 80;
      const c = [PINK, CYAN, YELLOW, ORANGE][i % 4]!;
      const r = 13 + q() * 10;
      g.save();
      g.translate(x, y);
      g.rotate(Math.floor(t * 12) * 0.2 + i);
      path(g, [[-r, -r * 0.5], [r, -r * 0.4], [r * 0.8, r * 0.5], [-r * 0.9, r * 0.4]]);
      g.lineWidth = 6;
      g.strokeStyle = INK;
      g.stroke();
      g.fillStyle = c;
      g.fill();
      g.restore();
    }
  }, () => false);
}
