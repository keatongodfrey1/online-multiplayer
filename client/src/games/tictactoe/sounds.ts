/** Fade's sounds, made with oscillators (no files). They follow the shared mute setting. */
import { isMuted } from "../../framework/turnAlert.js";

let audio: AudioContext | undefined;

/** Browsers only allow sound after a tap, so call this from one. */
export function unlockSound(): void {
  try {
    audio ??= new AudioContext();
    void audio.resume();
  } catch {
    // no sound here
  }
}

function tone(from: number, to: number, seconds: number, type: OscillatorType, volume: number, delay = 0): void {
  if (!audio || audio.state !== "running" || isMuted()) return;
  const osc = audio.createOscillator();
  const gain = audio.createGain();
  const t = audio.currentTime + delay;
  osc.type = type;
  osc.frequency.setValueAtTime(from, t);
  osc.frequency.exponentialRampToValueAtTime(to, t + seconds);
  gain.gain.setValueAtTime(volume, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + seconds);
  osc.connect(gain).connect(audio.destination);
  osc.start(t);
  osc.stop(t + seconds);
}

/** delay is in seconds. */
export const sounds = {
  land(side: number, delay = 0): void {
    if (side === 0) {
      tone(150, 60, 0.18, "sine", 0.3, delay);
      tone(1200, 500, 0.12, "sawtooth", 0.04, delay);
    } else {
      tone(130, 70, 0.18, "sine", 0.25, delay);
      tone(420, 640, 0.3, "sine", 0.12, delay);
    }
  },
  vanish(delay = 0): void {
    tone(520, 90, 0.4, "triangle", 0.08, delay);
  },
  no(): void {
    tone(120, 100, 0.12, "square", 0.04);
  },
  tick(): void {
    tone(700, 650, 0.05, "square", 0.03);
  },
  win(): void {
    [262, 330, 392, 523].forEach((f, i) => tone(f, f, 0.45, "triangle", 0.12, i * 0.11));
  },
  lose(): void {
    [294, 247, 196].forEach((f, i) => tone(f, f, 0.4, "triangle", 0.09, i * 0.14));
  },
  dud(): void {
    tone(180, 90, 0.5, "triangle", 0.12);
  },
};
