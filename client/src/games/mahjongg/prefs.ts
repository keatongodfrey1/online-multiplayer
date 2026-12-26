/** What one person likes, on this device: how much help, words on tiles, sound. Never sent to anybody. */
import { MAHJONGG_EMBLEMS, type MahjonggEngine as M } from "@backbone/shared";

export type CoachLevel = "guide" | "hints" | "off";
/** Help printed over the card's plain lines. */
export type CardLayer = "names" | "tiles" | "togo" | "lines";
const LAYERS: readonly CardLayer[] = ["names", "tiles", "togo", "lines"];
/** You can watch two hands at a time. More would only be the card again. */
const MOST_PINS = 2;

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
  /** Layers of the card somebody has taken off. */
  off: CardLayer[];
  /** Pinned hands, by card. */
  pins: Record<string, string[]>;
  /** Lessons and practice games that have their stamp. */
  done: string[];
}

const KEY = "mahjongg:prefs";
const FRESH: Prefs = { words: true, coach: "guide", floor: "auto", calm: false, emblem: null, told: [], off: [], pins: {}, done: [] };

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
      off: Array.isArray(x.off) ? LAYERS.filter((l) => x.off!.includes(l)) : [],
      pins: readPins(x.pins),
      done: Array.isArray(x.done) ? x.done.filter((t): t is string => typeof t === "string").slice(0, 40) : [],
    };
  } catch {
    return { ...FRESH, told: [], off: [], pins: {}, done: [] };
  }
}

function readPins(raw: unknown): Record<string, string[]> {
  if (typeof raw !== "object" || raw === null) return {};
  return Object.fromEntries(Object.entries(raw).flatMap(([card, ids]) => (Array.isArray(ids) ? [[card, ids.filter((i): i is string => typeof i === "string").slice(0, MOST_PINS)]] : [])));
}
/** In the lessons' own hand, pins live only as long as that hand does. */
let lent: string[] | null = null;
export const lendPins = (on: boolean): void => void (lent = on ? [] : null);
export const pinsOn = (cardId: string): readonly string[] => lent ?? prefs().pins[cardId] ?? [];
/** Go for this hand, and no other. Null: none. */
export function setAim(cardId: string, handId: string | null): void {
  const pins = handId ? [handId] : [];
  if (lent) lent = pins;
  else setPrefs({ pins: { ...prefs().pins, [cardId]: pins } });
}
/** Pin a hand, or take its pin off. A third one takes the place of the oldest. */
export function setPin(cardId: string, handId: string): void {
  const had = pinsOn(cardId);
  const pins = had.includes(handId) ? had.filter((x) => x !== handId) : [...had, handId].slice(-MOST_PINS);
  if (lent) lent = pins;
  else setPrefs({ pins: { ...prefs().pins, [cardId]: pins } });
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
