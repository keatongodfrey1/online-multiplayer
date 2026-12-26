/** Junie, Mae and Otis: painted, in four moods. People keep their engraved tile. */
import { ART } from "./scene.js";

export type Mood = "calm" | "thinking" | "delighted" | "rueful";
const MOODS: readonly Mood[] = ["calm", "thinking", "delighted", "rueful"];
const PAINTED: readonly string[] = ["Junie", "Mae", "Otis"];

/** A computer's portrait, or "" for anybody without one. Only call it for computers: a person may be called Mae too. */
export function face(name: string, mood: Mood = "calm", cls = ""): string {
  if (!PAINTED.includes(name)) return "";
  return `<span class="face ${cls}" aria-hidden="true" style="background-image:url(${ART}/${name.toLowerCase()}.webp);background-position:${(MOODS.indexOf(mood) * 100) / 3}% 0"></span>`;
}

/** Fetch pictures ahead, so they're there when they're needed. A slow or missing one holds nothing up. */
export function fetchAhead(...names: string[]): void {
  for (const n of names) new Image().src = `${ART}/${n}.webp`;
}
/** Which way round the big pictures are needed on this screen. */
export const upright = (): boolean => window.innerHeight >= window.innerWidth;
