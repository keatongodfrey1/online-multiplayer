/**
 * Water Fight sound, made with WebAudio so there is nothing to download: splashes, throws,
 * thunder, and a bouncy beat. Nothing plays until the first tap (browsers insist), and each
 * device keeps its own volumes, 0 to 10.
 */
export const VOLUME_MAX = 10;
const NORMAL = 7;
type Bus = "sfx" | "music";
const KEY: Record<Bus, string> = { sfx: "wf-sfx", music: "wf-music" };

function read(bus: Bus): number {
  try {
    const raw = localStorage.getItem(KEY[bus]);
    const n = Number(raw);
    return raw === null || !Number.isFinite(n) ? NORMAL : Math.min(VOLUME_MAX, Math.max(0, Math.round(n)));
  } catch {
    return NORMAL;
  }
}
const volume: Record<Bus, number> = { sfx: read("sfx"), music: read("music") };
const loud = (v: number): number => (v / NORMAL) ** 2;

let ctx: AudioContext | undefined;
const bus: Partial<Record<Bus, GainNode>> = {};
let noiseBuf: AudioBuffer | undefined;

export const getVolume = (b: Bus): number => volume[b];
export function setVolume(b: Bus, v: number): void {
  volume[b] = Math.min(VOLUME_MAX, Math.max(0, Math.round(v)));
  try {
    localStorage.setItem(KEY[b], String(volume[b]));
  } catch {
    /* private mode: lasts until the page closes */
  }
  if (bus[b]) bus[b]!.gain.value = loud(volume[b]);
  if (b === "music") beat();
}

let installed = false;
export function installAudio(): void {
  if (installed) return;
  installed = true;
  const unlock = (): void => {
    try {
      ctx ??= new AudioContext();
      if (!bus.sfx) {
        for (const b of ["sfx", "music"] as const) {
          bus[b] = ctx.createGain();
          bus[b]!.gain.value = loud(volume[b]);
          bus[b]!.connect(ctx.destination);
        }
        noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
        const d = noiseBuf.getChannelData(0);
        for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      }
      if (ctx.state === "suspended") void ctx.resume().then(beat);
      else beat();
    } catch {
      /* no sound on this device */
    }
  };
  for (const ev of ["pointerdown", "keydown"]) addEventListener(ev, unlock, { passive: true });
  document.addEventListener("visibilitychange", beat);
}

const on = (): boolean => !!ctx && ctx.state === "running" && !document.hidden;

function tone(f: number, dur: number, o: { type?: OscillatorType; vol?: number; to?: number; at?: number; out?: Bus } = {}): void {
  const t = ctx!.currentTime + (o.at ?? 0);
  const osc = ctx!.createOscillator();
  const g = ctx!.createGain();
  osc.type = o.type ?? "triangle";
  osc.frequency.setValueAtTime(f, t);
  if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  g.gain.setValueAtTime(0.0001, t);
  g.gain.exponentialRampToValueAtTime(o.vol ?? 0.12, t + 0.008);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  osc.connect(g).connect(bus[o.out ?? "sfx"]!);
  osc.start(t);
  osc.stop(t + dur + 0.03);
}

/** Filtered noise sliding from one pitch to another: water, wind and thunder are all this. */
function rush(dur: number, o: { vol?: number; from: number; to: number; q?: number; at?: number; type?: BiquadFilterType; out?: Bus }): void {
  const t = ctx!.currentTime + (o.at ?? 0);
  const src = ctx!.createBufferSource();
  src.buffer = noiseBuf!;
  src.loop = true;
  const f = ctx!.createBiquadFilter();
  f.type = o.type ?? "bandpass";
  f.Q.value = o.q ?? 0.8;
  f.frequency.setValueAtTime(o.from, t);
  f.frequency.exponentialRampToValueAtTime(o.to, t + dur);
  const g = ctx!.createGain();
  g.gain.setValueAtTime(o.vol ?? 0.25, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  src.connect(f).connect(g).connect(bus[o.out ?? "sfx"]!);
  src.start(t, Math.random());
  src.stop(t + dur + 0.02);
}

const SOUNDS = {
  tick: () => tone(900, 0.05, { type: "square", vol: 0.03 }),
  swipe: () => rush(0.16, { from: 900, to: 3200, vol: 0.12 }),
  go: () => {
    tone(330, 0.1, { type: "square", vol: 0.06 });
    tone(660, 0.22, { type: "square", vol: 0.06, at: 0.08 });
    rush(0.3, { from: 500, to: 4000, vol: 0.12, at: 0.05 });
  },
  bad: () => {
    tone(220, 0.14, { type: "square", vol: 0.06 });
    tone(165, 0.24, { type: "square", vol: 0.06, at: 0.13 });
  },
  card: () => rush(0.12, { from: 2600, to: 5200, vol: 0.12 }),
  coin: () => {
    tone(1320, 0.09, { vol: 0.09 });
    tone(1760, 0.26, { vol: 0.09, at: 0.07 });
  },
  throw: () => {
    rush(0.35, { from: 400, to: 2600, vol: 0.28 });
    tone(150, 0.16, { type: "sine", vol: 0.3, to: 60 });
  },
  big: () => {
    tone(120, 0.5, { type: "sawtooth", vol: 0.12, to: 40 });
    rush(0.8, { from: 200, to: 3000, vol: 0.4 });
  },
  splash: () => {
    rush(0.5, { from: 3200, to: 500, vol: 0.5, q: 0.4 });
    tone(320, 0.14, { type: "sine", vol: 0.3, to: 80 });
    for (let i = 0; i < 5; i++) tone(700 + Math.random() * 900, 0.06, { type: "sine", vol: 0.05, to: 1900, at: 0.15 + i * 0.06 });
  },
  soak: () => {
    rush(1.1, { from: 4200, to: 220, vol: 0.7, q: 0.3 });
    tone(200, 0.6, { type: "sine", vol: 0.45, to: 38 });
    [440, 392, 330, 262].forEach((f, i) => tone(f, 0.24, { type: "square", vol: 0.05, at: 0.6 + i * 0.2 }));
  },
  dodge: () => {
    rush(0.22, { from: 4200, to: 900, vol: 0.2 });
    tone(520, 0.16, { to: 1300, vol: 0.09 });
  },
  block: () => {
    tone(170, 0.18, { type: "square", vol: 0.12, to: 110 });
    rush(0.25, { from: 1800, to: 700, vol: 0.3 });
  },
  heal: () => [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.25, { at: i * 0.07, vol: 0.09 })),
  thunder: () => {
    rush(0.12, { from: 5000, to: 2000, vol: 0.6, type: "highpass" });
    rush(1.3, { from: 420, to: 60, vol: 0.9, type: "lowpass" });
  },
  wave: () => rush(1.5, { from: 250, to: 1900, vol: 0.6, q: 0.3 }),
  roll: () => {
    for (let i = 0; i < 6; i++) tone(240 + Math.random() * 300, 0.05, { type: "square", vol: 0.05, at: i * 0.07 });
  },
  turn: () => {
    tone(659, 0.14, { type: "square", vol: 0.05 });
    tone(880, 0.14, { type: "square", vol: 0.05, at: 0.11 });
    tone(1319, 0.34, { type: "square", vol: 0.05, at: 0.22 });
  },
  hurry: () => tone(1100, 0.06, { type: "square", vol: 0.05 }),
  win: () => [392, 523, 659, 784, 659, 784, 1047].forEach((f, i) => tone(f, i === 6 ? 0.8 : 0.17, { type: "square", vol: 0.07, at: i * 0.13 })),
};
export type Sfx = keyof typeof SOUNDS;
export function play(name: Sfx): void {
  if (volume.sfx && on() && bus.sfx) SOUNDS[name]();
}

// ---- the beat: bass, claps and a slide-guitar kind of hook, 4 bars around ----
let wanted = false;
let timer: ReturnType<typeof setInterval> | undefined;
let step = 0;
let next = 0;
const STEP = 60 / 118 / 4;
const ROOT = [110, 110, 146.83, 98];
const HOOK: (number | 0)[] = [4, 0, 0, 5, 0, 4, 0, 0, 2, 0, 0, 1, 0, 2, 0, 0, 4, 0, 0, 5, 0, 7, 0, 0, 5, 0, 4, 0, 2, 0, 0, 0];
const SCALE = [220, 261.63, 293.66, 329.63, 392, 440, 523.25, 587.33];

export function wantMusic(yes: boolean): void {
  wanted = yes;
  beat();
}
function beat(): void {
  const go = wanted && volume.music > 0 && on() && !!bus.music;
  if (!go && timer) {
    clearInterval(timer);
    timer = undefined;
  } else if (go && !timer) {
    next = ctx!.currentTime + 0.06;
    timer = setInterval(() => {
      while (next < ctx!.currentTime + 0.18) {
        const at = Math.max(0, next - ctx!.currentTime);
        const i = step++ % 64;
        const root = ROOT[Math.floor(i / 16)]!;
        const s = i % 16;
        if (s === 0 || s === 6 || s === 10) tone(root / 2, 0.2, { type: "sawtooth", vol: 0.05, at, out: "music" });
        if (s === 0 || s === 8) tone(120, 0.12, { type: "sine", vol: 0.2, to: 42, at, out: "music" });
        if (s === 4 || s === 12) rush(0.09, { from: 1800, to: 1300, vol: 0.07, at, out: "music" });
        if (s % 2 === 0) rush(0.03, { from: 8000, to: 7000, vol: 0.018, at, out: "music" });
        const h = HOOK[i % 32]!;
        if (h) tone(SCALE[h]! * (Math.floor(i / 16) === 3 ? 0.89 : 1), 0.22, { type: "square", vol: 0.018, at, out: "music" });
        next += STEP;
      }
    }, 60);
  }
}
