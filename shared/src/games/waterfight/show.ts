/**
 * What players SEE after each move, as a list of beats with how long each takes.
 *
 * Shared on purpose: the client plays these beats, and the room waits for them before a
 * computer player moves or a clock starts, so nobody's screen falls behind the game.
 * Pure, and built only from public information.
 */
import type { GameEvent } from "./engine/types.js";

export type BeatKind =
  | "flip" | "miss" | "throw" | "big" | "flood" | "soaker" | "power" | "dodge" | "block" | "react"
  | "hit" | "soak" | "save" | "heal" | "support" | "event" | "fighter" | "shop" | "draw"
  | "turn" | "roll" | "comeback" | "sudden";

export interface Beat {
  kind: BeatKind;
  ms: number;
  /** Who does it (or who it happens to, for hit, soak, save, heal and block). -1 = nobody. */
  seat: number;
  target: number;
  amount: number;
  /** The public card, event or fighter behind it ("" = none). For hit and soak: what did it. */
  detail: string;
  /** Everyone it happens to at the same moment. */
  seats: number[];
  /** Worth stopping the game for: a comic page instead of a quick splash. Only one in each chain. */
  big: boolean;
}

/** Public facts around the move that its events don't carry. */
export interface ShowContext {
  /** The splash card drawn by this move. */
  flip?: "hit" | "miss" | "";
  /** The missed throw can still be saved, so it hasn't gone wide yet. */
  saving?: boolean;
  /** The move decided whether to save a missed throw. */
  wasSaving?: boolean;
  /** The attack already on its way before this move ("basic", "mega", ...). */
  attack?: string;
  /** This attack or event already had its comic page (see `pagedAfter`). */
  paged?: boolean;
}

const MS: Record<BeatKind, number> = {
  flip: 1100, miss: 950, throw: 650, big: 1350, flood: 1600, soaker: 1500, power: 950, dodge: 800, block: 1150, react: 1400,
  hit: 1150, soak: 3100, save: 1800, heal: 850, support: 1700, event: 2300, fighter: 1800, shop: 1250, draw: 450,
  turn: 600, roll: 500, comeback: 2300, sudden: 2700,
};
/** A hit big enough for the panels. */
const BIG_HIT_MS = 2500;
/** Somebody soaked later in the same chain: a quick splash and their Storm Cloud. */
const QUICK_SOAK_MS = 1800;

const KIND: Record<string, BeatKind> = {
  damage: "hit", soak: "soak", save: "save", heal: "heal", support: "support", event: "event", fighter: "fighter",
  shop: "shop", draw: "draw", turn: "turn", roll: "roll", comeback: "comeback", suddendeath: "sudden",
  soaker: "soaker", power: "power", dodge: "dodge", defend: "block", react: "react",
};
const STARTS_CHAIN = new Set(["attack", "event", "turn"]);
const BIG_ATTACKS = new Set(["mega", "giant", "golden", "flashflood"]);

export function beatsOf(events: readonly GameEvent[], ctx: ShowContext = {}): Beat[] {
  const out: Beat[] = [];
  const beat = (kind: BeatKind, b: Partial<Beat> = {}): Beat => {
    const made = { kind, ms: MS[kind], seat: -1, target: -1, amount: 0, detail: "", seats: [], big: false, ...b };
    out.push(made);
    return made;
  };
  if (ctx.flip) {
    beat("flip", { detail: ctx.flip });
    if (ctx.flip === "miss" && !ctx.saving) beat("miss");
  } else if (ctx.wasSaving && !events.some((e) => e.kind === "power")) beat("miss");

  let attack = ctx.attack ?? "";
  let paged = !!ctx.paged;
  /** The event card being carried out: it caused whatever follows it. */
  let event = "";
  for (const e of events) {
    const from = { seat: e.seat, target: e.target, amount: e.amount, detail: e.detailKind };
    if (STARTS_CHAIN.has(e.kind)) paged = false;
    if (e.kind === "attack") {
      attack = e.detailKind === "balloon" ? "basic" : e.detailKind || "flashflood";
      beat(attack === "flashflood" ? "flood" : attack === "basic" ? "throw" : "big", { ...from, detail: attack });
      continue;
    }
    const kind = KIND[e.kind];
    if (!kind) continue;
    if (kind === "event") event = e.detailKind;
    // The event's own card already says what it does.
    if (event && ((kind === "support" && !e.detailKind) || kind === "draw")) continue;
    if (kind === "hit" || kind === "heal") {
      const last = out[out.length - 1];
      if (event && last?.kind === kind) {
        last.seats.push(e.seat);
        continue;
      }
      const big = !paged && kind === "hit" && !event && (e.amount >= 2 || BIG_ATTACKS.has(attack));
      beat(kind, { ...from, detail: kind === "hit" ? event || attack : "", seats: [e.seat], big, ...(big ? { ms: BIG_HIT_MS } : {}) });
      paged ||= big;
    } else if (kind === "soak") {
      beat(kind, { ...from, detail: event || attack, seats: [e.seat], big: !paged, ...(paged ? { ms: QUICK_SOAK_MS } : {}) });
      paged = true;
    }
    else beat(kind, from);
  }
  return out;
}

/** Whether the current chain has had its page once these beats are over. A new attack, event or
 *  turn starts a new chain. */
export function pagedAfter(beats: readonly Beat[], before: boolean): boolean {
  let paged = before;
  for (const b of beats) {
    if (b.kind === "throw" || b.kind === "big" || b.kind === "flood" || b.kind === "event" || b.kind === "turn") paged = false;
    if (b.big) paged = true;
  }
  return paged;
}

export const showMs = (beats: readonly Beat[]): number => beats.reduce((n, b) => n + b.ms, 0);
