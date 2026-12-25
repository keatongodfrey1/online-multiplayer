/**
 * The table as one screen sees it, copied out of the synced state so a scene can play while the
 * game has already moved on. No Colyseus types here, so tests can build one by hand.
 */
import type { HandCard } from "./turn.js";

export interface Seat {
  seat: number;
  name: string;
  lives: number;
  out: boolean;
  cloud: boolean;
  cards: number;
  freeze: boolean;
  noShop: boolean;
  sure: boolean;
  cannonball: boolean;
  quick: boolean;
  stormHits: number;
  comebackUsed: boolean;
  fighter: string;
  uses: number;
  roll: number;
  gone: boolean;
  bot: boolean;
  /** Lost their connection, and may be back any moment. */
  away: boolean;
}

export interface Table {
  /** My seat, or -1 when only watching. */
  me: number;
  seats: Seat[];
  hand: HandCard[];
  shop: HandCard[];
  turnSeat: number;
  turnCount: number;
  waiting: string;
  waitingOn: number[];
  discard: number;
  supportUsed: boolean;
  shopped: boolean;
  fighterMoved: boolean;
  attack: { active: boolean; kind: string; by: number; at: number; blocks: number; damage: number; soaker: boolean; blocked: number };
  pending: string;
  pendingCard: string;
  flipSeq: number;
  flip: string;
  sudden: boolean;
  deadline: number;
  maxLives: number;
  cost: number;
  result?: { winner: number; draw: boolean; how: string; by: number; victim: number; means: string };
}

/** Everybody has a drawing, even when fighters are switched off. */
const CAST = ["striker", "guardian", "speedster", "trickster", "survivor"];
export const lookOf = (s: Pick<Seat, "fighter" | "seat">): string => s.fighter || CAST[s.seat % CAST.length]!;

type Loose = Record<string, any>;
/** `state` is the synced WaterFightState (or anything shaped like it). */
export function tableOf(state: Loose, mySession: string): Table {
  const raw = [...state.seats] as Loose[];
  const mine = raw.find((s) => s.sessionId === mySession);
  const r = state.result;
  return {
    me: mine?.seat ?? -1,
    seats: raw.map((s) => ({
      seat: s.seat, name: s.nickname || `Player ${s.seat + 1}`, lives: s.lives, out: s.out, cloud: s.stormCloud, cards: s.handCount,
      freeze: s.freezeOut, noShop: s.noShop, sure: s.sureShot, cannonball: s.cannonball, quick: s.quickHands, stormHits: s.stormHits,
      comebackUsed: s.comebackUsed, fighter: s.fighter, uses: s.fighterUses, roll: s.roll, gone: s.gone,
      bot: s.gone || !!state.players?.get(s.sessionId)?.isBot,
      away: !s.gone && state.players?.get(s.sessionId)?.connected === false,
    })),
    hand: [...(mine?.hand ?? [])].map((c: Loose) => ({ id: c.id, kind: c.kind })),
    shop: [...state.shop].map((c: Loose) => ({ id: c.id, kind: c.kind })),
    turnSeat: state.turnSeat, turnCount: state.turnCount, waiting: state.awaitingKind, waitingOn: [...state.awaitingSeats],
    discard: state.discardCount, supportUsed: state.supportUsed, shopped: state.shopped, fighterMoved: state.fighterMoved,
    attack: {
      active: state.attackActive, kind: state.attackKind, by: state.attackerSeat, at: state.attackTarget,
      blocks: state.attackBlockNumber, damage: state.attackDamage, soaker: state.attackSoaker, blocked: state.attackBlocked ?? 0,
    },
    pending: state.pendingKind, pendingCard: state.pendingCardKind,
    flipSeq: state.lastSplashSeq, flip: state.lastSplashVerdict,
    sudden: state.suddenDeath, deadline: state.actionDeadline, maxLives: state.maxLives, cost: state.shopCost,
    ...(r?.pending ? { result: { winner: r.winnerSeat, draw: r.draw, how: r.endKind, by: r.blowAttacker, victim: r.blowVictim, means: r.blowMeans } } : {}),
  };
}

export const myMoment = (t: Table): boolean => t.me >= 0 && t.waitingOn.includes(t.me) && !!t.waiting && !t.result;
export const seatOf = (t: Table, seat: number): Seat | undefined => t.seats.find((s) => s.seat === seat);
/** Everyone I could aim at. */
export const rivals = (t: Table): Seat[] => t.seats.filter((s) => !s.out && s.seat !== t.me);

/** The throw that is in the air while somebody decides, if any. `last` is who the latest attack
 *  came from: a reaction window doesn't name the thrower. */
export function inTheAir(t: Table, last: number): { by: number; at: number; kind: string } | undefined {
  const a = t.attack;
  switch (t.waiting) {
    case "SPLASH_DRAW":
    case "POWER_SAVE":
      return { by: a.by, at: a.at, kind: "basic" };
    case "DEFEND":
    case "ATTACKER_RESPOND":
      return { by: a.by, at: a.at, kind: a.kind || "basic" };
    case "REACT": {
      if (t.pending === "SUPPORT") return undefined;
      const at = t.waitingOn[0] ?? -1;
      const by = a.active ? a.by : last;
      if (at < 0 || by < 0) return undefined;
      return { by, at, kind: a.active ? a.kind || "basic" : t.pending === "PLAY_BIG" ? t.pendingCard || "mega" : "basic" };
    }
    default:
      return undefined;
  }
}

/** Cards that look the same share one spot in the hand, in a steady order. */
export const ORDER = ["balloon", "giant", "mega", "golden", "flashflood", "soaker", "launcher", "triplesplash", "splashzone", "rapidfire", "hit", "miss", "umbrella", "wild", "towel", "redirect", "watertrap", "lifeguard", "firstaid", "backpack", "goggles", "hiddenstash", "needle", "pickpocket", "sabotage", "cardswap", "freezeout", "lemonadespill", "sneakypeek", "switcheroo", "treasure"];
const rank = (kind: string): number => (ORDER.indexOf(kind) + 99) % 99;
export function piles(hand: readonly HandCard[]): { kind: string; ids: number[] }[] {
  const out = new Map<string, number[]>();
  for (const c of hand) out.set(c.kind, [...(out.get(c.kind) ?? []), c.id]);
  return [...out].map(([kind, ids]) => ({ kind, ids })).sort((a, b) => rank(a.kind) - rank(b.kind));
}

/** Best first: whoever is still standing, then by hearts, then Storm Clouds. */
export function standings(seats: readonly Seat[], winner = -1): Seat[] {
  const score = (s: Seat): number => (s.seat === winner ? 1000 : 0) + (s.out ? 0 : 100 + s.lives) + (s.cloud ? 1 : 0);
  return [...seats].sort((a, b) => score(b) - score(a) || a.seat - b.seat);
}
/** How the fight ended, in the words the game already uses. */
export function ending(r: NonNullable<Table["result"]>, nameOf: (seat: number) => string, meansName: (kind: string) => string): { title: string; why: string; blow: string } {
  const why = { "last-standing": "Last one standing", cap: "Turn limit reached. Most hearts wins", draw: "No winner" }[r.how] ?? "";
  const means = r.means && meansName(r.means);
  const victim = nameOf(r.victim);
  const blow = !means || r.how === "cap" ? ""
    : r.by < 0 ? `${victim} was soaked by ${means}`
    : r.by === r.victim ? `${victim}'s attack bounced back and soaked them with ${means}`
    : `${nameOf(r.by)} soaked ${victim} with ${means}`;
  return { title: r.draw ? "It's a draw!" : `${nameOf(r.winner)} wins!`, why, blow };
}
