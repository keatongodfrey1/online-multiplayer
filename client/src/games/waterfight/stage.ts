/**
 * The arena: one canvas behind every Water Fight screen, from the title to the results.
 *
 * It is drawn like a printed comic. Fighters and effects change 12 times a second, the camera
 * moves smoothly, and the dots stay put on the screen. The world is always 900 units on its
 * short side, so nothing here knows about phones or laptops except `tall`.
 *
 * Screens put fighters on it (`cast`), and scenes in moves.ts animate them. Everything runs on
 * the stage's own clock, which can be hurried along when the game gets ahead of the pictures.
 */
import "./waterfight.css"; // every screen draws on the stage, so the styles come with it
import { ART, drawing, painting, picture, type Pose } from "./art.js";
import { clamp, cloud, easeBoth, easeOut, INK, lerp, CYAN, PINK, rng, sunburst, rays } from "./ink.js";
import { isCalm } from "./motion.js";
import { Printer } from "./print.js";
import { Tuner } from "./tuner.js";

const FPS = 12;
type G = CanvasRenderingContext2D;

/** How a fighter is bent this drawing. `lean` is toward whoever they face, in 1/650ths of their height. */
export interface Look {
  pose: Pose;
  lean: number;
  bow: number;
  sx: number;
  sy: number;
  rot: number;
  dx: number;
  dy: number;
}
const STRAIGHT: Look = { pose: "ready", lean: 0, bow: 0, sx: 1, sy: 1, rot: 0, dx: 0, dy: 0 };

/** How to bend the ready drawing when the real pose hasn't been drawn yet. */
const BENT: Record<Pose, Partial<Look>> = {
  ready: {},
  portrait: {},
  windup: { sy: 0.92, sx: 1.04, lean: -58 },
  throw: { sy: 0.95, sx: 1.06, lean: 88, rot: 0.06 },
  recoil: { sy: 0.97, lean: -22 },
  special: { sy: 0.95, sx: 1.07, lean: 96, rot: 0.07 },
  dodge: { sy: 0.92, lean: -78, rot: -0.12 },
  dodge_smear: { sx: 1.24, lean: -60 },
  hit: { sy: 1.03, sx: 0.88, lean: -84, rot: -0.07 },
  soaked: { sy: 0.88, sx: 1.06, lean: -26, bow: 16 },
  win: { sy: 1.03, lean: 10 },
};

export interface Actor {
  id: string;
  fighter: string;
  /** Where the feet are, and how tall the fighter stands. */
  x: number;
  y: number;
  h: number;
  /** 1 = facing right, -1 = facing left. */
  face: 1 | -1;
  pose: Pose;
  /** Riding a Storm Cloud. */
  cloud: boolean;
  /** Not in play: drawn as a shadow. */
  shadow: boolean;
  /** Dripping until this moment. */
  wetUntil: number;
  /** An outline glows around a fighter you can aim at. */
  glow: string;
  hidden: boolean;
  /** Standing on a tower whose legs reach down to here (0 = on the ground). */
  stand: number;
  /** So neighbors don't breathe in step. */
  offset: number;
  act?: { t0: number; dur: number; look: (t: number) => Partial<Look> };
  move?: { t0: number; dur: number; from: [number, number, number]; to: [number, number, number] };
}

interface Effect {
  t0: number;
  dur: number;
  layer: "back" | "front" | "screen";
  draw: (g: G, t: number, k: number) => void;
  done: () => void;
  /** False while it holds still: then 12 pictures a second will do. */
  moving?: () => boolean;
}

interface Sprite {
  canvas: HTMLCanvasElement;
  key: string;
}

export class Stage {
  W = 1600;
  H = 900;
  tall = false;
  /** Seconds on the stage clock. */
  now = 0;
  /** How much of the bottom of the screen the controls cover (0 to 1). */
  dock = 0;
  /** Scenes that play over and over (menus): no flashes and no big words. */
  loop = false;
  /** The player asked for less motion and flashing. */
  get calm(): boolean {
    return isCalm();
  }
  readonly canvas = document.createElement("canvas");
  actors: Actor[] = [];
  /** Called after each drawing, so name tags can follow their fighters. */
  onDraw?: () => void;
  onResize?: () => void;
  /** Extra impact for this moment; each fades by itself. */
  private shake = 0;
  private split = 0;
  private flashUntil = -1;
  /** The hot sky of a big moment, 0 to 1, and where it comes from. */
  private heat = { from: 0, to: 0, t0: 0, dur: 1, x: 800, y: 400 };
  private cam = { x: 800, y: 450, z: 1 };
  private camMove?: { t0: number; dur: number; from: [number, number, number]; to: [number, number, number] };
  private gloom = 0;
  gloomTo = 0;

  private page = document.createElement("canvas");
  private g = this.page.getContext("2d", { alpha: false })!;
  private printer: Printer;
  private effects: Effect[] = [];
  private sprites = new Map<string, Sprite>();
  private spare = document.createElement("canvas");
  private S = 1;
  private cssScale = 1;
  private tuner = new Tuner();
  private host: HTMLElement | null = null;
  private raf = 0;
  private last = 0;
  private drawn = -1;
  private dirty = true;
  private speedNow = 1;

  constructor() {
    this.canvas.className = "wf-stage";
    this.canvas.setAttribute("aria-hidden", "true");
    this.printer = new Printer(this.canvas);
    addEventListener("resize", () => this.host && this.measure());
  }

  /** Show the arena at the back of this screen. */
  attach(host: HTMLElement): void {
    this.host = host;
    host.prepend(this.canvas);
    this.measure();
    if (!this.raf) {
      this.last = performance.now();
      this.raf = requestAnimationFrame(this.tick);
    }
  }

  /** The next screen may already have taken the arena over, in which case this does nothing. */
  detach(host: HTMLElement): void {
    if (this.host !== host) return;
    this.host = null;
    this.onDraw = this.onResize = undefined;
    this.clear();
    cancelAnimationFrame(this.raf);
    this.raf = 0;
    this.canvas.remove();
  }

  /** Drop everything that is playing and put the camera back. A scene cut off here never
   *  carries on: its promise just never ends, so nothing can leak into the next scene. */
  clear(): void {
    this.effects = [];
    this.heat = { ...this.heat, from: 0, to: 0 };
    this.shake = this.split = 0;
    this.flashUntil = -1;
    this.camMove = undefined;
    this.cam = { x: this.W / 2, y: this.H / 2, z: 1 };
    for (const a of this.actors) a.act = a.move = undefined;
    this.dirty = true;
  }

  private measure(): void {
    const w = this.host?.clientWidth || innerWidth || 1280;
    const h = this.host?.clientHeight || innerHeight || 720;
    this.tall = h > w * 1.1;
    this.W = this.tall ? 900 : (900 * w) / h;
    this.H = this.tall ? (900 * h) / w : 900;
    this.cssScale = Math.min(w, h) / 900;
    this.S = Math.min(Math.min(devicePixelRatio || 1, 2) * this.cssScale, 1.25) * this.tuner.quality;
    this.canvas.width = this.page.width = Math.round(this.W * this.S);
    this.canvas.height = this.page.height = Math.round(this.H * this.S);
    this.camMove = undefined;
    this.cam = { x: this.W / 2, y: this.H / 2, z: 1 };
    this.sprites.clear();
    this.dirty = true;
    this.onResize?.();
  }

  /** Pixels on the page for a spot in the world, through the camera. */
  toScreen(x: number, y: number): [number, number] {
    const { z } = this.cam;
    const [cx, cy] = this.camAt();
    return [((x - cx) * z + this.W / 2) * this.cssScale, ((y - cy) * z + this.H / 2) * this.cssScale];
  }
  /** World units for one pixel on the page. */
  get unit(): number {
    return 1 / this.cssScale;
  }

  // ---- fighters ------------------------------------------------------------

  /** Who is on the stage. Fighters who stay keep whatever they are doing. */
  cast(list: (Partial<Actor> & Pick<Actor, "id" | "fighter" | "x" | "y" | "h" | "face">)[], glide = 0): void {
    this.actors = list.map((want, i) => {
      const old = this.actors.find((a) => a.id === want.id);
      const a: Actor = old ?? { pose: "ready", cloud: false, shadow: false, wetUntil: -1, glow: "", hidden: false, stand: 0, offset: i * 0.37, ...want };
      const from = this.place(a);
      Object.assign(a, want);
      if (old && glide > 0 && (from[0] !== a.x || from[1] !== a.y || from[2] !== a.h)) a.move = { t0: this.now, dur: glide, from, to: [a.x, a.y, a.h] };
      else a.move = undefined;
      return a;
    });
    for (const id of this.sprites.keys()) if (!this.actors.some((a) => a.id === id)) this.sprites.delete(id);
    this.dirty = true;
  }
  actor(id: string): Actor | undefined {
    return this.actors.find((a) => a.id === id);
  }
  private place(a: Actor): [number, number, number] {
    const m = a.move;
    if (!m) return [a.x, a.y, a.h];
    const k = easeOut((this.now - m.t0) / m.dur);
    return [lerp(m.from[0], m.to[0], k), lerp(m.from[1], m.to[1], k), lerp(m.from[2], m.to[2], k)];
  }

  /** Animate one fighter for a while. `look` gets seconds since the start, in 12ths. */
  perform(a: Actor, dur: number, look: (t: number) => Partial<Look>): void {
    a.act = { t0: this.now, dur, look };
    this.dirty = true;
  }

  look(a: Actor): Look {
    const f = Math.floor((this.now + a.offset) * FPS) % 16;
    const breath = [0, 1, 2, 3, 4, 5, 5, 6, 6, 5, 5, 4, 3, 2, 1, 0][f]! / 6;
    const base: Look = { ...STRAIGHT, pose: a.pose, sy: 1 + breath * 0.012, sx: 1 - breath * 0.006, lean: breath * 7 };
    const act = a.act && this.now - a.act.t0 < a.act.dur ? a.act.look(Math.floor((this.now - a.act.t0) * FPS + 1e-4) / FPS) : undefined;
    const look: Look = act ? { ...STRAIGHT, pose: a.pose, ...act } : base;
    if (!drawing(a.fighter, look.pose).exact) {
      const b = { ...STRAIGHT, ...BENT[look.pose] };
      look.lean += b.lean;
      look.bow += b.bow;
      look.sx *= b.sx;
      look.sy *= b.sy;
      look.rot += b.rot;
    }
    return look;
  }

  /** The water comes out here. */
  muzzle(a: Actor, pose: Pose = "throw"): [number, number] {
    const d = drawing(a.fighter, pose);
    const [x, y, h] = this.place(a);
    const s = h / drawing(a.fighter, "ready").h;
    const lift = a.cloud ? h * CLOUD_LIFT : 0;
    if (!d.exact) return [x + a.face * h * 0.3, y - h * 0.7 - lift];
    return [x + a.face * (d.foot - d.mx) * s, y - (d.h - d.my) * s - lift];
  }
  /** Where to aim at a fighter, and where their head is. */
  chest(a: Actor): [number, number] {
    const [x, y, h] = this.place(a);
    return [x, y - h * (a.cloud ? 0.62 + CLOUD_LIFT : 0.62)];
  }
  head(a: Actor): [number, number] {
    const [x, y, h] = this.place(a);
    return [x, y - h * (a.cloud ? 1 + CLOUD_LIFT : 1.02)];
  }

  // ---- time, camera and impact ---------------------------------------------

  wait(seconds: number): Promise<void> {
    return this.effect(seconds, "back", () => undefined);
  }
  effect(dur: number, layer: Effect["layer"], draw: Effect["draw"]): Promise<void> {
    this.dirty = true;
    return new Promise((done) => {
      if (!this.host) return;
      this.effects.push({ t0: this.now, dur, layer, draw, done });
    });
  }
  /** Something that stays until it is taken away: the returned function does that. */
  lasting(layer: Effect["layer"], draw: Effect["draw"], moving: () => boolean): () => void {
    const e: Effect = { t0: this.now, dur: Infinity, layer, draw, done: () => undefined, moving };
    this.dirty = true;
    if (this.host) this.effects.push(e);
    return () => {
      this.effects = this.effects.filter((x) => x !== e);
      this.dirty = true;
    };
  }
  /** Run faster while the pictures are behind the game. */
  get hurry(): number {
    return this.speedNow;
  }
  speed(times: number): void {
    this.speedNow = times;
  }

  camera(x: number, y: number, z: number, dur = 0.5): void {
    if (this.calm) z = lerp(1, z, 0.35);
    this.camMove = { t0: this.now, dur: Math.max(0.001, dur), from: [this.cam.x, this.cam.y, this.cam.z], to: [x, y, z] };
  }
  home(dur = 0.6): void {
    this.camera(this.W / 2, this.H / 2, 1, dur);
  }
  jolt(shake: number, split: number): void {
    this.shake = Math.max(this.shake, this.calm ? 0 : shake);
    this.split = Math.max(this.split, this.calm ? split * 0.25 : split);
  }
  /** Two colors for an instant. Never for players who asked for less motion. */
  flash(): void {
    if (!this.calm && !this.loop) this.flashUntil = this.now + 0.09;
  }
  /** Heat up the sky behind a big moment (1), or cool it down again (0). */
  hot(to: number, dur = 0.3, x = this.heat.x, y = this.heat.y): void {
    this.heat = { from: this.heatNow(), to, t0: this.now, dur, x, y };
  }
  private heatNow(): number {
    const h = this.heat;
    return lerp(h.from, h.to, clamp((this.now - h.t0) / h.dur));
  }
  /** Which drawing we're on. Effects use it to change 12 times a second. */
  get frame(): number {
    return Math.floor(this.now * FPS + 1e-4);
  }
  seed(n = 0): number {
    return (this.frame * 7919 + n * 104729 + 17) >>> 0;
  }
  /** For things that cover a lot of the screen. Those change about once a second, and never for
   *  players who asked for less flashing: big shapes jumping about 12 times a second is a strobe. */
  steadySeed(n = 0): number {
    return ((this.calm ? 0 : Math.floor(this.frame / 14)) * 7919 + n * 104729 + 17) >>> 0;
  }

  // ---- drawing -------------------------------------------------------------

  private tick = (at: number): void => {
    this.raf = requestAnimationFrame(this.tick);
    // A slow device skips drawings rather than playing the fight in slow motion.
    const real = Math.min(0.14, (at - this.last) / 1000);
    this.last = at;
    this.advance(real * this.speedNow);
    this.tune(real);
  };

  /** A smaller picture on a device that can't keep up, and the sharp one again when it can. */
  private tune(real: number): void {
    const busy = !!this.camMove || this.effects.some((e) => !e.moving || e.moving());
    if (!busy || document.hidden) return;
    if (this.tuner.took(real)) {
      const cam = { ...this.cam };
      const move = this.camMove;
      const cb = this.onResize;
      this.onResize = undefined;
      this.measure();
      this.onResize = cb;
      this.cam = cam;
      this.camMove = move;
      // Resizing wiped the page, so draw it again before anybody sees.
      this.dirty = true;
      this.advance(0);
    }
  }

  advance(dt: number): void {
    this.now += dt;
    for (const e of this.effects.filter((x) => this.now >= x.t0 + x.dur)) {
      this.effects.splice(this.effects.indexOf(e), 1);
      e.done();
    }
    const m = this.camMove;
    if (m) {
      const k = (this.now - m.t0) / m.dur;
      const e = m.dur > 0.9 ? easeBoth(k) : easeOut(k);
      this.cam = { x: lerp(m.from[0], m.to[0], e), y: lerp(m.from[1], m.to[1], e), z: lerp(m.from[2], m.to[2], e) };
      if (k >= 1) this.camMove = undefined;
    }
    const fade = Math.exp(-dt * 7);
    this.shake = this.shake < 0.5 ? 0 : this.shake * fade;
    this.split = this.split < 0.3 ? 0 : this.split * Math.exp(-dt * 4.5);
    this.gloom += clamp(this.gloomTo - this.gloom, -dt, dt);
    const moving = !!this.camMove || this.effects.some((e) => (e.moving ? e.moving() : e.draw.length > 0)) || this.shake > 0 || this.split > 0 || this.now < this.heat.t0 + this.heat.dur + 0.05 || this.actors.some((a) => a.move && this.now < a.move.t0 + a.move.dur + 0.1);
    // Nothing smooth going on: 12 pictures a second is all there is to see.
    if (!moving && !this.dirty && this.frame === this.drawn) return;
    this.dirty = false;
    this.drawn = this.frame;
    this.draw();
    this.onDraw?.();
  }

  private camAt(): [number, number] {
    const { x, y, z } = this.cam;
    return [clamp(x, this.W / 2 / z, this.W - this.W / 2 / z), clamp(y, this.H / 2 / z, this.H - this.H / 2 / z)];
  }

  private draw(): void {
    const { g, W, H, S, cam } = this;
    const q = rng(this.seed(1));
    const kx = (q() - 0.5) * 2 * this.shake;
    const ky = (q() - 0.5) * 2 * this.shake;
    const [cx, cy] = this.camAt();
    const heat = this.heatNow();
    g.setTransform(S, 0, 0, S, 0, 0);
    g.globalAlpha = 1;
    g.fillStyle = INK;
    g.fillRect(0, 0, W, H);
    g.save();
    g.translate(W / 2 + kx, H / 2 + ky);
    g.scale(cam.z, cam.z);
    g.translate(-cx, -cy);

    const floor = H * (1 - this.dock);
    const arena = picture(`${ART}/arena.webp`);
    if (arena) {
      const k = Math.max((W + 60) / arena.width, (floor + 30) / arena.height);
      const w = arena.width * k;
      const h = arena.height * k;
      g.drawImage(arena, (W - w) / 2 + (cx - W / 2) * 0.17, floor - h + 15, w, h);
    }
    if (this.gloom > 0.01) {
      g.globalAlpha = this.gloom * 0.62;
      g.fillStyle = "#1c1050";
      g.fillRect(-W, -H, W * 3, H * 3);
      g.globalAlpha = 1;
    }
    if (heat > 0) {
      g.save();
      g.globalCompositeOperation = "overlay";
      g.globalAlpha = heat * 0.6;
      sunburst(g, this.heat.x, this.heat.y, this.frame * 0.004, W, H);
      g.restore();
      rays(g, this.heat.x, this.heat.y, this.steadySeed(3), heat * (this.calm ? 0.3 : 1), W + H);
    }
    this.layer("back");
    for (const a of [...this.actors].sort((p, r) => p.y - r.y)) if (!a.hidden) this.drawActor(a);
    this.layer("front");
    g.restore();
    this.layer("screen");
    this.printer.print(this.page, { split: this.calm ? 1 : 1.2 + this.split, dots: 0.55 + heat * 0.4, flash: this.now < this.flashUntil ? 1 : 0 }, this.canvas.height / (this.tall ? 210 : 120));
  }

  private layer(name: Effect["layer"]): void {
    for (const e of this.effects) {
      if (e.layer !== name || !e.draw.length) continue;
      const t = this.now - e.t0;
      this.g.save();
      e.draw(this.g, t, clamp(t / e.dur));
      this.g.restore();
    }
  }

  private drawActor(a: Actor): void {
    const { g } = this;
    const look = this.look(a);
    const [x, y, h] = this.place(a);
    const px = x + look.dx * a.face;
    const lift = a.cloud ? h * CLOUD_LIFT + Math.sin(this.frame * 0.35 + a.offset * 9) * 6 : 0;
    if (a.stand > y) tower(g, x, y, h, a.stand);
    g.save();
    g.globalAlpha = 0.45;
    g.fillStyle = INK;
    g.beginPath();
    g.ellipse(px, y - 4, h * 0.27, h * 0.032, 0, 0, 7);
    g.fill();
    g.restore();
    const s = this.sprite(a, look, h);
    if (s) g.drawImage(s.canvas, px - h * PAD_X, y + look.dy - lift - h * PAD_TOP, h * PAD_X * 2, h * (PAD_TOP + PAD_LOW));
    if (a.cloud) cloud(g, px, y - lift + h * 0.02, h * 0.62, this.frame, picture(painting("storm_cloud")));
    if (this.now < a.wetUntil) drips(g, px, y - lift, h, this.frame, a.offset);
  }

  /** The bent, outlined fighter as one picture, redone only when the drawing changes. */
  private sprite(a: Actor, look: Look, h: number): Sprite | undefined {
    const d = drawing(a.fighter, look.pose);
    const img = picture(d.url) ?? picture(drawing(a.fighter, "ready").url);
    if (!img) {
      this.dirty = true;
      return undefined;
    }
    const px = Math.min(1100, Math.round(h * this.S * Math.max(1, Math.min(1.4, this.cam.z))));
    const key = [d.url, img.width, Math.round(px / 24), a.face, a.shadow, a.glow, look.lean.toFixed(1), look.bow.toFixed(1), look.sx.toFixed(3), look.sy.toFixed(3), look.rot.toFixed(3)].join();
    let s = this.sprites.get(a.id);
    if (s?.key === key) return s;
    if (!s) this.sprites.set(a.id, (s = { canvas: document.createElement("canvas"), key: "" }));
    s.key = key;
    const cw = Math.ceil(px * PAD_X * 2);
    const ch = Math.ceil(px * (PAD_TOP + PAD_LOW));
    for (const c of [s.canvas, this.spare]) {
      c.width = cw;
      c.height = ch;
    }
    // The puppet goes on the spare sheet, then onto the sprite in each color.
    const p = this.spare.getContext("2d")!;
    const scale = px / drawing(a.fighter, "ready").h;
    const ih = d.h * scale;
    const iw = d.w * scale;
    const unit = px / 650;
    const lean = look.lean * unit * a.face;
    const bow = look.bow * unit * a.face;
    const n = Math.abs(look.lean) > 45 ? 130 : 46;
    const flip = -a.face;
    p.translate(cw / 2, px * PAD_TOP);
    p.rotate(look.rot * a.face);
    p.scale(flip * look.sx, look.sy);
    const straight = Math.abs(lean) < 0.5 && Math.abs(bow) < 0.5;
    for (let i = 0; i < (straight ? 1 : n); i++) {
      const m = straight ? 1 : n;
      const k = 1 - i / m;
      const dx = (lean * k * k + bow * Math.sin(k * Math.PI)) * flip;
      p.drawImage(img, 0, (img.height * i) / m, img.width, straight ? img.height : img.height / m + 1, -d.foot * scale + dx, -ih * k, iw, straight ? ih : ih / m + 1.2);
    }
    const out = s.canvas.getContext("2d")!;
    const e = 4.5 * this.S;
    const stamp = (color: string, dx: number, dy: number, alpha = 1): void => {
      p.setTransform(1, 0, 0, 1, 0, 0);
      p.globalCompositeOperation = "source-in";
      p.fillStyle = color;
      p.fillRect(0, 0, cw, ch);
      out.globalAlpha = alpha;
      out.drawImage(this.spare, dx, dy);
      out.globalAlpha = 1;
    };
    if (a.shadow) {
      stamp(CYAN, -e, 0);
      stamp(PINK, e, 0);
      stamp("#24104a", 0, 0);
      return s;
    }
    // Keep the full-color drawing, stamp the colored copies behind it, then put it back on top.
    out.drawImage(this.spare, 0, 0);
    out.globalCompositeOperation = "destination-over";
    if (a.glow) {
      for (const [dx, dy] of [[-1, 0], [1, 0], [0, -1], [0, 1], [-0.7, -0.7], [0.7, -0.7], [0.7, 0.7], [-0.7, 0.7]] as const) stamp(a.glow, dx * e * 2, dy * e * 2);
    } else {
      stamp(PINK, e, 2);
      stamp(CYAN, -e, 0);
    }
    out.globalCompositeOperation = "source-over";
    return s;
  }

  /** Draw a fighter anywhere, for comic panels and colored trails. `y` is where the feet go. */
  figure(g: G, fighter: string, pose: Pose, x: number, y: number, h: number, face: 1 | -1, lean = 0): void {
    const d = drawing(fighter, pose);
    const img = picture(d.url) ?? picture(drawing(fighter, "ready").url);
    if (!img) return;
    const b = d.exact ? STRAIGHT : { ...STRAIGHT, ...BENT[pose] };
    const s = h / drawing(fighter, "ready").h;
    const n = 110;
    const total = ((b.lean + lean) * h) / 650;
    g.save();
    g.translate(x, y);
    g.rotate(b.rot * face);
    g.scale(-face * b.sx, b.sy);
    for (let i = 0; i < n; i++) {
      const k = 1 - i / n;
      g.drawImage(img, 0, (img.height * i) / n, img.width, img.height / n + 1, -d.foot * s - total * k * k, -d.h * s * k, d.w * s, (d.h * s) / n + 1.2);
    }
    g.restore();
  }

  /** The fighter's last drawing in one flat color (dodge trails). */
  ghost(g: G, a: Actor, dx: number, color: string): void {
    const s = this.sprites.get(a.id);
    if (!s) return;
    const [x, y, h] = this.place(a);
    const c = this.spare;
    c.width = s.canvas.width;
    c.height = s.canvas.height;
    const p = c.getContext("2d")!;
    p.drawImage(s.canvas, 0, 0);
    p.globalCompositeOperation = "source-in";
    p.fillStyle = color;
    p.fillRect(0, 0, c.width, c.height);
    const lift = a.cloud ? h * CLOUD_LIFT : 0;
    g.drawImage(c, x + dx - h * PAD_X, y - lift - h * PAD_TOP, h * PAD_X * 2, h * (PAD_TOP + PAD_LOW));
  }
}

const CLOUD_LIFT = 0.16;
/** Room around a fighter's sprite, in fighter heights: wide enough for the deepest lean. */
const PAD_X = 0.72;
const PAD_TOP = 1.14;
const PAD_LOW = 0.08;

/** A lifeguard tower, for fighters who would otherwise be standing in the sky. */
function tower(g: G, x: number, y: number, h: number, ground: number): void {
  const w = h * 0.5;
  const slab = h * 0.085;
  g.save();
  g.lineJoin = g.lineCap = "round";
  const beam = (x1: number, y1: number, x2: number, y2: number, wide: number, color: string): void => {
    for (const [c, l] of [[INK, wide + 9], [color, wide]] as const) {
      g.strokeStyle = c;
      g.lineWidth = l;
      g.beginPath();
      g.moveTo(x1, y1);
      g.lineTo(x2, y2);
      g.stroke();
    }
  };
  const [l, r] = [x - w * 0.36, x + w * 0.36];
  const floors = Math.max(1, Math.round((ground - y) / (h * 0.55)));
  for (let i = 0; i < floors; i++) {
    const [a, b] = [lerp(y, ground, i / floors), lerp(y, ground, (i + 1) / floors)];
    const [sa, sb] = [1 + 0.35 * (i / floors), 1 + 0.35 * ((i + 1) / floors)];
    beam(x - w * 0.36 * sa, a, x + w * 0.36 * sb, b, 8, "#1b6f9c");
    beam(x + w * 0.36 * sa, a, x - w * 0.36 * sb, b, 8, "#1b6f9c");
  }
  beam(l, y, x - w * 0.36 * 1.35, ground, 15, "#2aa7c9");
  beam(r, y, x + w * 0.36 * 1.35, ground, 15, "#2aa7c9");
  const plank = (y1: number, y2: number, wide: number, color: string): void => {
    g.beginPath();
    g.moveTo(x - wide, y1);
    g.lineTo(x + wide, y1 - 5);
    g.lineTo(x + wide * 0.97, y2 - 3);
    g.lineTo(x - wide * 0.98, y2);
    g.closePath();
    g.fillStyle = color;
    g.lineWidth = 9;
    g.strokeStyle = INK;
    g.stroke();
    g.fill();
  };
  plank(y - slab * 0.55, y + slab * 0.35, w * 0.62, "#5b2bb0");
  plank(y + slab * 0.35, y + slab, w * 0.62, "#ff2f7d");
  g.fillStyle = "#ffe14a";
  for (let i = -3; i <= 3; i++) g.fillRect(x + i * w * 0.17 - 7, y + slab * 0.5, 14, slab * 0.32);
  g.restore();
}

function drips(g: G, x: number, y: number, h: number, frame: number, offset: number): void {
  for (let i = 0; i < 7; i++) {
    const q = rng(i * 991 + Math.floor(offset * 100));
    const dx = (q() - 0.5) * h * 0.34;
    const start = 0.25 + q() * 0.5;
    const k = ((frame + Math.floor(q() * 12)) % 12) / 12;
    const yy = y - h * start + k * k * h * start;
    g.beginPath();
    g.ellipse(x + dx, yy, 4, 9, 0, 0, 7);
    g.fillStyle = "#bff2ff";
    g.fill();
    g.lineWidth = 3;
    g.strokeStyle = INK;
    g.stroke();
  }
}

let shared: Stage | undefined;
/** One arena for the whole game: moving from the title to the fight never blinks. */
export const stage = (): Stage => (shared ??= new Stage());
