/** What one person likes, on this device: how much help, words on tiles, sound. Never sent to anybody. */
import { MAHJONGG_EMBLEMS, type MahjonggEngine as M } from "@backbone/shared";

export type CoachLevel = "guide" | "hints" | "off";
export interface Prefs {
  words: boolean;
  coach: CoachLevel;
  /** Used tiles: sorted while learning and on phones, a loose pile at official tables, or always one of them. */
  floor: "auto" | "sorted" | "loose";
  calm: boolean;
  /** The tile that stands for you, once you have chosen one. */
  emblem: M.Tile | null;
  /** Small explanations that have been given once. */
  told: string[];
}

const KEY = "mahjongg:prefs";
const FRESH: Prefs = { words: true, coach: "guide", floor: "auto", calm: false, emblem: null, told: [] };

export function parsePrefs(raw: string | null): Prefs {
  try {
    const x = JSON.parse(raw ?? "") as Partial<Prefs>;
    return {
      words: typeof x.words === "boolean" ? x.words : FRESH.words,
      coach: x.coach === "hints" || x.coach === "off" ? x.coach : "guide",
      floor: x.floor === "sorted" || x.floor === "loose" ? x.floor : "auto",
      calm: x.calm === true,
      emblem: MAHJONGG_EMBLEMS.includes(x.emblem as number) ? (x.emblem as number) : FRESH.emblem,
      told: Array.isArray(x.told) ? x.told.filter((t): t is string => typeof t === "string").slice(0, 60) : [],
    };
  } catch {
    return { ...FRESH, told: [] };
  }
}

let now: Prefs | undefined;
export function prefs(): Prefs {
  if (!now) {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      // storage blocked: the defaults will do
    }
    now = parsePrefs(raw);
  }
  return now;
}
export function setPrefs(change: Partial<Prefs>): void {
  now = { ...prefs(), ...change };
  try {
    localStorage.setItem(KEY, JSON.stringify(now));
  } catch {
    // they last until the page closes
  }
}
/** True the first time only. */
export function tellOnce(what: string): boolean {
  if (prefs().told.includes(what)) return false;
  setPrefs({ told: [...prefs().told, what] });
  return true;
}
export const isCalm = (): boolean => prefs().calm || (typeof matchMedia !== "undefined" && matchMedia("(prefers-reduced-motion: reduce)").matches);
