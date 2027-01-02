/**
 * Hands you've won: a small album on this device only. Nothing of it is ever sent anywhere.
 * For our own cards it remembers the tiles of the last win. For a League card only where the
 * line stands ("Rows, line 1"), never what it asks for or which tiles made it.
 */
import { MahjonggEngine as M } from "@backbone/shared";

export interface Keepsake {
  /** The card's id, and its name when it isn't one of ours. */
  card: string;
  cardName: string;
  hand: string;
  /** Its name, or its place on a League card. */
  name: string;
  wins: number;
  jokerless: number;
  /** Days, "2026-12-26". */
  first: string;
  last: string;
  /** Ours only: the groups of the last win, jokers and all. */
  tiles: M.Tile[][];
}
interface Album {
  hands: Keepsake[];
  /** The last win that went in, so that a refresh doesn't count it twice. */
  seen: string;
}

const KEY = "mahjongg:album";
const MOST = 200;
const DAY = /^\d{4}-\d\d-\d\d$/;
const count = (x: unknown): number => (Number.isInteger(x) && (x as number) > 0 ? Math.min(x as number, 9999) : 0);

/** Whatever lies in the browser's storage, only what makes sense is taken from it. */
export function parseAlbum(raw: string | null): Album {
  try {
    const x = JSON.parse(raw ?? "") as { hands?: unknown; seen?: unknown };
    const hands = (Array.isArray(x.hands) ? x.hands : []).slice(0, MOST).flatMap((h: Partial<Keepsake> | null): Keepsake[] => {
      if (!h || typeof h.card !== "string" || typeof h.hand !== "string" || typeof h.name !== "string" || !count(h.wins)) return [];
      const ours = M.CARDS.some((c) => c.id === h.card);
      if (ours && !M.getHand(h.card, h.hand)) return [];
      const tiles = ours && Array.isArray(h.tiles) && h.tiles.every((g) => Array.isArray(g) && g.every((t) => Number.isInteger(t) && t >= 0 && t < M.KINDS)) && h.tiles.flat().length === 14 ? h.tiles : [];
      const day = (d: unknown) => (typeof d === "string" && DAY.test(d) ? d : "");
      return [{ card: h.card.slice(0, 40), cardName: String(h.cardName ?? "").slice(0, 60), hand: h.hand.slice(0, 40), name: h.name.slice(0, 80), wins: count(h.wins), jokerless: count(h.jokerless), first: day(h.first), last: day(h.last), tiles }];
    });
    return { hands, seen: typeof x.seen === "string" ? x.seen.slice(0, 300) : "" };
  } catch {
    return { hands: [], seen: "" };
  }
}

let now: Album | undefined;
export function album(): Album {
  if (!now) {
    let raw: string | null = null;
    try {
      raw = localStorage.getItem(KEY);
    } catch {
      // storage blocked: an empty album
    }
    now = parseAlbum(raw);
  }
  return now;
}
function write(a: Album): void {
  now = a;
  try {
    localStorage.setItem(KEY, JSON.stringify(a));
  } catch {
    // full or blocked: it lasts until the page closes, and nobody is bothered about it
  }
}
export const emptyAlbum = (): void => write({ hands: [], seen: album().seen });

/** Put a win in. `once` names this very win. Returns true if it's the first time with this hand. */
export function keepWin(win: M.Win, card: { id: string; name: string; secret: boolean }, once: string, day = today()): boolean {
  const { hands, seen } = album();
  if (seen === once) return false;
  const old = hands.find((h) => h.card === card.id && h.hand === win.handId);
  const kept: Keepsake = {
    card: card.id, cardName: card.name, hand: win.handId, name: win.handName, wins: (old?.wins ?? 0) + 1, jokerless: (old?.jokerless ?? 0) + (win.jokerless ? 1 : 0),
    first: old?.first || day, last: day,
    tiles: card.secret ? [] : win.groups.map((g) => Array.from({ length: g.count }, (_, k) => (k < g.count - g.jokers ? g.tile : M.JOKER))),
  };
  write({ hands: [kept, ...hands.filter((h) => h !== old)].slice(0, MOST), seen: once });
  return !old;
}
/** The day here, not in Greenwich. */
export function today(d = new Date()): string {
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, "0"), String(d.getDate()).padStart(2, "0")].join("-");
}
