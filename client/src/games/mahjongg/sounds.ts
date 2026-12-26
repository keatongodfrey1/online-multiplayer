/**
 * The table's sounds, made on the spot, so there is nothing to download: a tile on the cloth, a
 * tile on the rack, a soft shuffle, dice, a small bell, one clear note for your turn, and a few
 * warm ones for a win. All quiet. One switch turns them off (the same one as in every game).
 *
 * Nothing plays, and nothing is even set up, before the first tap. On an iPhone or iPad they
 * mix with music that's already playing and stay silent when the phone is on silent.
 */
import { isMuted } from "../../framework/turnAlert.js";

/** How loud all of it is together. */
const LEVEL = 0.5;
type Out = { ctx: BaseAudioContext; to: AudioNode; noise: AudioBuffer };

let out: (Out & { ctx: AudioContext }) | null = null;
let session: string | undefined;

/** Everything a sound needs on any kind of audio context (the checks draw them into a file). */
export function outlet(ctx: BaseAudioContext): Out {
  const to = ctx.createGain();
  to.gain.value = LEVEL;
  to.connect(ctx.destination);
  const noise = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * 0.5), ctx.sampleRate);
  const d = noise.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return { ctx, to, noise };
}

/** A pitch that starts at once and dies away. */
function ring(o: Out, at: number, freq: number, volume: number, seconds: number, attack = 0.001): void {
  const t = o.ctx.currentTime + at;
  const osc = o.ctx.createOscillator();
  const g = o.ctx.createGain();
  osc.frequency.value = freq;
  g.gain.setValueAtTime(0, t);
  g.gain.linearRampToValueAtTime(volume, t + attack);
  g.gain.exponentialRampToValueAtTime(0.0001, t + attack + seconds);
  osc.connect(g).connect(o.to);
  osc.start(t);
  osc.stop(t + attack + seconds + 0.02);
}
/** A short breath of noise: the touch itself. */
function touch(o: Out, at: number, freq: number, volume: number, seconds: number, q = 0.8): void {
  const t = o.ctx.currentTime + at;
  const src = o.ctx.createBufferSource();
  const f = o.ctx.createBiquadFilter();
  const g = o.ctx.createGain();
  src.buffer = o.noise;
  f.type = "bandpass";
  f.frequency.value = freq;
  f.Q.value = q;
  g.gain.setValueAtTime(volume, t);
  g.gain.exponentialRampToValueAtTime(0.0001, t + seconds);
  src.connect(f).connect(g).connect(o.to);
  src.start(t, Math.random() * 0.3, seconds + 0.02);
}

/** One tile put down. No two sound quite the same. `hard`: against wood or another tile, not on the cloth. */
function tile(o: Out, at: number, volume: number, hard = false): void {
  const k = 0.94 + Math.random() * 0.12;
  touch(o, at, 2600 * k, volume * 0.5, hard ? 0.012 : 0.022);
  ring(o, at, (hard ? 2150 : 1650) * k, volume * (hard ? 0.34 : 0.2), hard ? 0.045 : 0.03);
  ring(o, at, (hard ? 3480 : 2700) * k, volume * (hard ? 0.18 : 0.08), 0.026);
  ring(o, at, (hard ? 340 : 185) * k, volume * (hard ? 0.3 : 0.55), hard ? 0.05 : 0.075);
}

export type Sound = "cloth" | "rack" | "group" | "far" | "shuffle" | "stack" | "dice" | "bell" | "turn" | "win";
export function sound(o: Out, what: Sound): void {
  switch (what) {
    case "cloth":
      return tile(o, 0, 0.3);
    case "rack":
      return tile(o, 0, 0.18, true);
    case "group":
      return [0, 0.08, 0.17].forEach((at) => tile(o, at, 0.22, true));
    case "far":
      return tile(o, 0, 0.08);
    case "stack":
      return [0, 0.05].forEach((at) => tile(o, at, 0.11, true));
    case "shuffle":
      // Many tiles, all far away, swelling and calming down.
      for (let i = 0; i < 34; i++) tile(o, i * 0.034 + Math.random() * 0.03, 0.02 + 0.075 * Math.sin((Math.PI * (i + 1)) / 36), true);
      return;
    case "dice":
      return [0, 0.09, 0.2, 0.27, 0.39, 0.46].forEach((at, i) => {
        const v = 0.2 * 0.8 ** i;
        touch(o, at, 1500, v * 0.5, 0.016);
        ring(o, at, 980 + Math.random() * 160, v * 0.4, 0.035);
        ring(o, at, 260, v * 0.5, 0.06);
      });
    case "bell":
      ring(o, 0, 1568, 0.1, 0.9);
      ring(o, 0, 3150, 0.035, 0.5);
      return ring(o, 0, 4710, 0.014, 0.25);
    case "turn":
      ring(o, 0, 659.3, 0.12, 0.7, 0.008);
      return ring(o, 0, 1318.5, 0.026, 0.35, 0.008);
    case "win":
      return [523.3, 659.3, 784, 1046.5].forEach((f, i) => {
        ring(o, i * 0.17, f, 0.12, 1.1, 0.008);
        ring(o, i * 0.17, f * 2, 0.022, 0.5, 0.008);
      });
  }
}

/** Play it, if this device may and wants to. */
export function play(what: Sound): void {
  if (!out || out.ctx.state !== "running" || document.hidden || isMuted()) return;
  sound(out, what);
}

type Mixing = { audioSession?: { type: string }; userActivation?: { hasBeenActive: boolean } };
/** The first tap at a table: from now on there may be sound. */
function wake(): void {
  if (isMuted()) return; // the switch in the menu is a tap too
  try {
    const { audioSession } = navigator as Mixing;
    if (audioSession && session === undefined) {
      session = audioSession.type;
      audioSession.type = "ambient"; // never stops somebody's music
    }
    out ??= outlet(new AudioContext()) as Out & { ctx: AudioContext };
    if (out.ctx.state !== "running") void out.ctx.resume();
  } catch {
    // no sound on this device
  }
}
const TAPS = ["pointerup", "touchend", "keydown"] as const;
/** While a table is open. Returns how to stop. */
export function listenForTaps(): () => void {
  for (const e of TAPS) addEventListener(e, wake, { passive: true });
  // "Sit down" was a tap as well: then the deal is heard already.
  if ((navigator as Mixing).userActivation?.hasBeenActive) wake();
  return () => {
    for (const e of TAPS) removeEventListener(e, wake);
    void out?.ctx.close().catch(() => undefined);
    out = null;
    const { audioSession } = navigator as Mixing;
    if (audioSession && session !== undefined) audioSession.type = session;
    session = undefined;
  };
}
