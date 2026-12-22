/**
 * Space Chase sound: short synthesized effects (dice, hops, tubes, black
 * holes, crashes, cards, shields, fanfare) and a quiet looping space-arcade
 * music bed, all made with WebAudio, so there are no sound files to load.
 *
 * Audio is gesture-gated (browser autoplay rules): nothing plays until the
 * player's first tap/key on the page unlocks the AudioContext. Effects asked
 * for before that are silently skipped, never queued. Sound effects and music
 * have separate per-device volumes, 0 to 10 (saved in localStorage).
 */

const SFX_KEY = "sc2-sfx";
const MUSIC_KEY = "sc2-music";

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let sfxBus: GainNode | null = null;
let musicBus: GainNode | null = null;
let musicGain: GainNode | null = null;
let musicTimer: ReturnType<typeof setInterval> | null = null;
let musicStep = 0;
let unlocked = false;
let installed = false;

export const VOLUME_MAX = 10;
const DEFAULT_VOLUME = 7;

/** A saved volume. "on" / "off" is what this device saved when these were switches. */
export function parseVolume(raw: string | null): number {
  if (raw === "off") return 0;
  const n = raw === null || raw === "on" || raw === "" ? NaN : Number(raw);
  return Number.isFinite(n) ? Math.min(VOLUME_MAX, Math.max(0, Math.round(n))) : DEFAULT_VOLUME;
}
function readPref(key: string): number {
  try {
    return parseVolume(localStorage.getItem(key));
  } catch {
    return DEFAULT_VOLUME;
  }
}
function writePref(key: string, v: number): void {
  try {
    localStorage.setItem(key, String(v));
  } catch {
    /* private mode: keep the in-memory choice */
  }
}
/** Loudness by step: squared, because ears hear equal steps that way. The default step is 1. */
const gainFor = (v: number) => (v / DEFAULT_VOLUME) ** 2;

let sfxVolume = readPref(SFX_KEY);
let musicVolume = readPref(MUSIC_KEY);

export function getSfxVolume(): number {
  return sfxVolume;
}
export function getMusicVolume(): number {
  return musicVolume;
}
export function setSfxVolume(v: number): void {
  sfxVolume = parseVolume(String(v));
  writePref(SFX_KEY, sfxVolume);
  if (sfxBus) sfxBus.gain.value = gainFor(sfxVolume);
}
export function setMusicVolume(v: number): void {
  musicVolume = parseVolume(String(v));
  writePref(MUSIC_KEY, musicVolume);
  if (musicBus) musicBus.gain.value = gainFor(musicVolume);
  if (musicVolume > 0) startMusic();
  else stopMusic();
}

/** Call on mount: the first real gesture unlocks audio (and starts the music if it's on). */
export function installAudioUnlock(): void {
  if (installed) return;
  installed = true;
  const unlock = () => {
    if (unlocked) return;
    try {
      const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AC) return;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = 0.5;
      master.connect(ctx.destination);
      sfxBus = ctx.createGain();
      sfxBus.gain.value = gainFor(sfxVolume);
      sfxBus.connect(master);
      musicBus = ctx.createGain();
      musicBus.gain.value = gainFor(musicVolume);
      musicBus.connect(master);
      void ctx.resume();
      unlocked = true;
      if (musicWanted) startMusic();
    } catch {
      /* no audio on this device */
    }
  };
  for (const ev of ["pointerdown", "keydown", "touchstart"]) window.addEventListener(ev, unlock, { once: false, passive: true });
}

function ready(): AudioContext | null {
  return unlocked && ctx && master ? ctx : null;
}

function tone(freq: number, dur: number, opts: { type?: OscillatorType; vol?: number; to?: number; delay?: number; dest?: AudioNode } = {}): void {
  const c = ready();
  if (!c) return;
  const t0 = c.currentTime + (opts.delay ?? 0);
  const o = c.createOscillator();
  const g = c.createGain();
  o.type = opts.type ?? "square";
  o.frequency.setValueAtTime(freq, t0);
  if (opts.to) o.frequency.exponentialRampToValueAtTime(Math.max(20, opts.to), t0 + dur);
  g.gain.setValueAtTime(opts.vol ?? 0.12, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  o.connect(g).connect(opts.dest ?? sfxBus!);
  o.start(t0);
  o.stop(t0 + dur + 0.02);
}

function noise(dur: number, opts: { vol?: number; delay?: number; lowpass?: number; highpass?: number } = {}): void {
  const c = ready();
  if (!c) return;
  const t0 = c.currentTime + (opts.delay ?? 0);
  const len = Math.max(1, Math.floor(c.sampleRate * dur));
  const buf = c.createBuffer(1, len, c.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len);
  const src = c.createBufferSource();
  src.buffer = buf;
  let node: AudioNode = src;
  if (opts.lowpass) {
    const f = c.createBiquadFilter();
    f.type = "lowpass";
    f.frequency.value = opts.lowpass;
    node.connect(f);
    node = f;
  }
  if (opts.highpass) {
    const f = c.createBiquadFilter();
    f.type = "highpass";
    f.frequency.value = opts.highpass;
    node.connect(f);
    node = f;
  }
  const g = c.createGain();
  g.gain.setValueAtTime(opts.vol ?? 0.2, t0);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  node.connect(g).connect(sfxBus!);
  src.start(t0);
}

export type Sfx = "dice" | "hop" | "tube" | "hole" | "crash" | "card" | "shield" | "warp" | "zap" | "bad" | "good" | "win" | "tick";

/** Play one effect (no-op when effects are at 0 or audio isn't unlocked yet). */
export function play(s: Sfx, n = 0): void {
  if (!sfxVolume || !ready()) return;
  switch (s) {
    case "dice":
      for (let i = 0; i < 6; i++) noise(0.05, { vol: 0.25, delay: i * 0.09 + Math.random() * 0.03, highpass: 1800 });
      break;
    case "hop":
      tone(420 + (n % 8) * 30, 0.07, { type: "square", vol: 0.06 });
      break;
    case "tube":
      tone(220, 0.9, { type: "sawtooth", vol: 0.08, to: 1400 });
      noise(0.9, { vol: 0.06, highpass: 2500 });
      break;
    case "hole":
      tone(700, 1.2, { type: "triangle", vol: 0.14, to: 60 });
      tone(705, 1.2, { type: "square", vol: 0.04, to: 55 });
      break;
    case "crash":
      noise(0.6, { vol: 0.5, lowpass: 900 });
      tone(90, 0.5, { type: "sine", vol: 0.35, to: 35 });
      break;
    case "card":
      noise(0.18, { vol: 0.12, highpass: 3000 });
      tone(660, 0.12, { type: "triangle", vol: 0.08, delay: 0.12 });
      tone(990, 0.16, { type: "triangle", vol: 0.08, delay: 0.2 });
      break;
    case "shield":
      tone(1320, 0.5, { type: "triangle", vol: 0.12 });
      tone(1980, 0.4, { type: "sine", vol: 0.06, delay: 0.03 });
      break;
    case "warp":
      tone(300, 0.4, { type: "sine", vol: 0.12, to: 1600 });
      tone(1600, 0.4, { type: "sine", vol: 0.08, to: 300, delay: 0.35 });
      break;
    case "zap":
      tone(1800, 0.35, { type: "sawtooth", vol: 0.07, to: 120 });
      break;
    case "bad":
      tone(330, 0.18, { type: "square", vol: 0.08 });
      tone(247, 0.3, { type: "square", vol: 0.08, delay: 0.17 });
      break;
    case "good":
      tone(523, 0.12, { type: "square", vol: 0.07 });
      tone(784, 0.2, { type: "square", vol: 0.07, delay: 0.1 });
      break;
    case "win":
      [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, i === 5 ? 0.6 : 0.16, { type: "square", vol: 0.08, delay: i * 0.14 }));
      break;
    case "tick":
      tone(1200, 0.03, { type: "square", vol: 0.04 });
      break;
  }
}

// ---- music: a slow minor arpeggio + bass, quiet, looping ----

let musicWanted = false;
const SCALE = [220, 261.63, 293.66, 329.63, 392, 440, 523.25];
const BASS = [110, 110, 87.31, 98];
const PATTERN = [0, 2, 4, 2, 5, 4, 2, 1, 0, 2, 4, 6, 5, 4, 2, 4];

/** A Space Chase screen wants music, or the player has left for Game Night; it plays only if it's turned up and unlocked. */
export function wantMusic(on: boolean): void {
  musicWanted = on;
  if (on) startMusic();
  else stopMusic();
}

function startMusic(): void {
  const c = ready();
  if (!c || musicTimer || !musicWanted || !musicVolume) return;
  musicGain = c.createGain();
  musicGain.gain.value = 0.18;
  musicGain.connect(musicBus!);
  const stepMs = 260;
  musicTimer = setInterval(() => {
    if (!musicGain) return;
    const i = musicStep++;
    const bar = Math.floor(i / 16) % BASS.length;
    tone(SCALE[PATTERN[i % 16]!]! * (bar === 2 ? 0.84 : 1), 0.22, { type: "triangle", vol: 0.18, dest: musicGain });
    if (i % 8 === 0) tone(BASS[bar]!, 1.9, { type: "sine", vol: 0.35, dest: musicGain });
  }, stepMs);
}

function stopMusic(): void {
  if (musicTimer) clearInterval(musicTimer);
  musicTimer = null;
  if (musicGain) {
    try {
      musicGain.disconnect();
    } catch {
      /* already gone */
    }
  }
  musicGain = null;
}
