/**
 * What a player can do on their turn, worked out from public state plus their own hand.
 * Pure (no DOM, no schema classes) so it can be tested, and so the screens only draw it.
 * The server checks every move again.
 */
import { CARD_INFO, COIN_VALUES } from "@backbone/shared/games/waterfight/constants";

export interface HandCard {
  id: number;
  kind: string;
}

export const coinValue = (kind: string): number => (COIN_VALUES as Record<string, number>)[kind] ?? 0;
export const coinsOf = (cards: readonly HandCard[]): number => cards.reduce((n, c) => n + coinValue(c.kind), 0);

/** A sale covering `cost`: Treasure first, then Balloons, and the Wild only if it takes it.
 *  Null when the hand isn't worth that much. The player can change it. */
export function suggestSale(hand: readonly HandCard[], cost: number): number[] | null {
  const ids: number[] = [];
  let coins = 0;
  for (const kind of ["treasure", "balloon", "wild"]) {
    for (const c of hand) {
      if (coins >= cost) return ids;
      if (c.kind !== kind) continue;
      ids.push(c.id);
      coins += coinValue(kind);
    }
  }
  return coins >= cost ? ids : null;
}

const BIGS = ["mega", "giant", "golden"] as const;
export type AttackBase = "balloon" | (typeof BIGS)[number] | "flashflood";
export type AttackExtra = "soaker" | "launcher" | "triplesplash" | "splashzone";

/** The cards in hand that can start an attack. */
export function attackBases(hand: readonly HandCard[]): AttackBase[] {
  return (["balloon", ...BIGS, "flashflood"] as const).filter((k) => hand.some((c) => c.kind === k));
}

/** The add-ons in hand that would do something for this attack. */
export function attackExtras(
  hand: readonly HandCard[],
  base: AttackBase,
  at: { opponents: number; suddenDeath: boolean; sureHit: boolean },
): AttackExtra[] {
  if (base === "flashflood") return [];
  return (["soaker", "launcher", "triplesplash", "splashzone"] as const).filter((k) => {
    if (!hand.some((c) => c.kind === k)) return false;
    if (k === "launcher") return base === "balloon" && !at.sureHit; // big attacks never miss anyway
    if (k === "soaker") return true;
    return at.opponents >= 2 && !at.suddenDeath; // Sudden-Death: single targets only
  });
}

export interface AttackChoice {
  label: string;
  move: object;
}

/** One button per way to aim the attack. */
export function attackChoices(
  base: AttackBase,
  extras: ReadonlySet<AttackExtra>,
  opponents: readonly { seat: number; name: string }[],
): AttackChoice[] {
  if (base === "flashflood") return [{ label: "Everyone", move: { kind: "FLASH_FLOOD" } }];
  const build = (target: number, spread?: { modifier: string; extraTargets: number[] }): object => ({
    ...(base === "balloon" ? { kind: "THROW" } : { kind: "PLAY_BIG", big: base }),
    target,
    ...(extras.has("soaker") ? { soaker: true } : {}),
    ...(extras.has("launcher") ? { launcher: true } : {}),
    ...(spread ? { spread } : {}),
  });
  const seats = opponents.map((o) => o.seat);
  if (extras.has("splashzone")) return [{ label: "Everyone", move: build(seats[0]!, { modifier: "splashzone", extraTargets: [] }) }];
  if (extras.has("triplesplash")) {
    const triple = (at: number[]) => build(at[0]!, { modifier: "triplesplash", extraTargets: at.slice(1) });
    if (seats.length <= 3) return [{ label: "Everyone", move: triple(seats) }];
    return opponents.map((o) => ({ label: `Everyone but ${o.name}`, move: triple(seats.filter((s) => s !== o.seat)) }));
  }
  return opponents.map((o) => ({ label: o.name, move: build(o.seat) }));
}

/** Support cards that need a player to aim at. */
export const TARGETED_SUPPORTS: ReadonlySet<string> = new Set([
  "needle", "pickpocket", "sabotage", "cardswap", "freezeout", "lemonadespill", "sneakypeek", "switcheroo",
]);
const SUPPORTS = [...TARGETED_SUPPORTS, "firstaid", "backpack", "hiddenstash", "goggles"];
/** The different Support cards in hand. */
export const supportsIn = (hand: readonly HandCard[]): string[] => SUPPORTS.filter((k) => hand.some((c) => c.kind === k));

/** The shop shelf, stall by stall. */
export function stalls<T extends { kind: string }>(shelf: readonly T[]): { id: "defense" | "mischief" | "attack"; cards: T[] }[] {
  return (["defense", "mischief", "attack"] as const).map((id) => ({
    id,
    cards: shelf.filter((c) => CARD_INFO[c.kind as keyof typeof CARD_INFO]?.stack === id),
  }));
}
