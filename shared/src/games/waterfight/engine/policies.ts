// Decision policies for bots and fuzz tests. Each uses its OWN PRNG so it never
// perturbs the game's deterministic RNG stream.

import { coinValue, faceUpCards, legalMoves, legalResolutions, livingSeats, minimalSell, validateMove } from "./engine.js";
import type { BigKind, CardKind, Defense, GameState, Move, PlayerState, Resolution, Spread, SupportKind } from "./types.js";

export interface Policy {
  /** Choose the active player's Main Action (always >= 1 option: END_TURN). */
  move(s: GameState): Move;
  /** Choose an out-of-turn ladder response. */
  resolve(s: GameState): Resolution;
}

function lcg(seed: number): () => number {
  let a = (seed >>> 0) || 0x9e3779b9;
  return () => {
    a = (Math.imul(a, 1664525) + 1013904223) >>> 0;
    return a / 4294967296;
  };
}

/** End-of-turn forced discard: drop the first `need` cards (any valid set works). */
function discardResolution(s: GameState): Resolution {
  const seat = s.awaiting.seats[0]!;
  const hand = s.players[seat]!.hand;
  const need = hand.length - s.options.handLimit;
  return { kind: "DISCARD", cardIds: hand.slice(0, need).map((c) => c.id) };
}

/** Picks uniformly at random among legal options. */
export class RandomPolicy implements Policy {
  private rng: () => number;
  constructor(seed: number) {
    this.rng = lcg(seed);
  }
  private pick<T>(arr: T[]): T {
    return arr[Math.floor(this.rng() * arr.length)]!;
  }
  move(s: GameState): Move {
    return this.pick(legalMoves(s));
  }
  resolve(s: GameState): Resolution {
    if (s.awaiting.kind === "DISCARD") return discardResolution(s);
    return this.pick(legalResolutions(s));
  }
}

/** How much a bot wants each shop card (support cards that depend on the moment are
 *  adjusted in `worth`). */
const CARD_WORTH: Partial<Record<CardKind, number>> = {
  golden: 10, giant: 9, splashzone: 9, flashflood: 9, triplesplash: 8, mega: 8, rapidfire: 7, soaker: 6, launcher: 6,
  umbrella: 8, watertrap: 8, lifeguard: 8, redirect: 7, firstaid: 6, towel: 5,
  backpack: 7, switcheroo: 5, sabotage: 5, pickpocket: 5, needle: 4, cardswap: 3,
  lemonadespill: 3, freezeout: 3, hiddenstash: 3, goggles: 1, sneakypeek: 1,
};
/** What to throw away first at the hand limit (lowest goes first). Extra copies count less. */
const KEEP_WORTH: Partial<Record<CardKind, [first: number, dropPerCopy: number]>> = {
  treasure: [4, 1], hit: [6, 1.5], balloon: [8, 1.5], miss: [9, 1.5], wild: [10, 0],
};

/** The computer player. It plays every card in the game, shops, uses its fighter's move, and
 *  attacks whoever is doing best more often than not. It only looks at
 *  what a person in its seat could see: the table, hand sizes and its own hand. */
export class SmartPolicy implements Policy {
  private rng: () => number;
  /** `easy`: holds back. It shops and uses its fighter less, keeps its attacks plain, and often
   *  lets a throw through or a block stand. */
  constructor(seed: number, private easy = false) {
    this.rng = lcg(seed ^ 0x55555555);
  }
  /** An Easy player often doesn't think of it. */
  private forgets(chance: number): boolean {
    return this.easy && this.rng() < chance;
  }

  private best<T>(items: readonly T[], score: (t: T) => number): T | undefined {
    let top: T | undefined;
    let topScore = -Infinity;
    for (const t of items) {
      const v = score(t) + this.rng() * 0.01; // random tie-break
      if (v > topScore) [top, topScore] = [t, v];
    }
    return top;
  }

  private opponents(s: GameState, me: number): PlayerState[] {
    return livingSeats(s).filter((t) => t !== me).map((t) => s.players[t]!);
  }

  /** Whoever has the most hearts is a fair target, so nobody is out early; the dice keep it
   *  from being the same player every time. */
  private victim(s: GameState, me: number): number {
    return this.best(this.opponents(s, me), (p) => p.lives + this.rng() * 3)!.seat;
  }

  private worth(s: GameState, me: PlayerState, kind: CardKind): number {
    const base = CARD_WORTH[kind] ?? 0;
    if (kind === "firstaid" && me.lives < s.options.startingLives) return base + 5 - me.lives;
    if ((kind === "splashzone" || kind === "triplesplash" || kind === "flashflood") && this.opponents(s, me.seat).length < 2) return 2;
    return me.hand.some((c) => c.kind === kind) ? base - 2 : base; // variety beats a second copy
  }

  move(s: GameState): Move {
    const me = s.players[s.turnSeat]!;
    const legal = legalMoves(s);
    if (me.stormCloud) return legal.find((m) => m.kind === "STORM_THROW") ?? { kind: "END_TURN" };
    return this.support(s, me) ?? this.shop(s, me) ?? this.fighter(s, me) ?? this.attack(s, me);
  }

  private support(s: GameState, me: PlayerState): Move | undefined {
    if (s.supportUsed || this.forgets(0.6)) return undefined;
    const rich = this.best(this.opponents(s, me.seat), (p) => p.hand.length)!; // fullest hand
    const cards = rich.hand.length;
    const junk = count(me, "treasure") + count(me, "hit");
    const plans: [SupportKind, boolean, boolean][] = [
      // card, worth playing now, needs a target
      ["firstaid", me.lives < s.options.startingLives, false],
      ["backpack", true, false],
      ["switcheroo", cards >= me.hand.length + 2, true],
      ["sabotage", cards >= 2, true],
      ["needle", cards >= 3, true],
      ["pickpocket", cards >= 2, true],
      ["freezeout", true, true],
      ["lemonadespill", cards >= 1, true],
      ["hiddenstash", s.mainDiscard.some((c) => c.kind === "treasure"), false],
      ["cardswap", cards >= 2 && junk >= me.hand.length / 2, true],
      ["goggles", true, false],
      ["sneakypeek", true, true],
    ];
    const plan = plans.find(([kind, now]) => now && count(me, kind) > 0);
    if (!plan) return undefined;
    return { kind: "PLAY_SUPPORT", support: plan[0], ...(plan[2] ? { target: rich.seat } : {}) };
  }

  /** Spend Treasure (and Balloons past the first two) on the best cards showing. */
  private shop(s: GameState, me: PlayerState): Move | undefined {
    if (s.shopped || me.statuses.noShop || this.forgets(0.6)) return undefined;
    const balloons = me.hand.filter((c) => c.kind === "balloon").slice(2);
    const spare = [...me.hand.filter((c) => c.kind === "treasure"), ...balloons];
    const coins = spare.reduce((n, c) => n + coinValue(c.kind), 0);
    const wanted = faceUpCards(s)
      .filter((c) => this.worth(s, me, c.kind) >= 3)
      .sort((a, b) => this.worth(s, me, b.kind) - this.worth(s, me, a.kind))
      .slice(0, Math.floor(coins / s.options.shopCost));
    if (wanted.length === 0) return undefined;
    const sellIds = minimalSell({ ...me, hand: spare }, wanted.length * s.options.shopCost)!;
    return { kind: "SHOP", sellIds, buyIds: wanted.map((c) => c.id) };
  }

  private fighter(s: GameState, me: PlayerState): Move | undefined {
    if (!me.fighter || me.fighterUses <= 0 || s.fighterMoved || this.forgets(0.6)) return undefined;
    const canAttack = count(me, "balloon") > 0;
    switch (me.fighter) {
      case "striker":
        // Cannonball is for a throw, so not on a turn with something bigger to play.
        return !this.bigInHand(me) && count(me, "flashflood") === 0 ? { kind: "FIGHTER" } : undefined;
      case "speedster":
        return canAttack || this.bigInHand(me) ? { kind: "FIGHTER" } : undefined;
      case "survivor":
        return me.lives < s.options.startingLives ? { kind: "FIGHTER" } : undefined;
      case "trickster": {
        const rich = this.best(this.opponents(s, me.seat), (p) => p.hand.length)!;
        return rich.hand.length >= 3 && me.hand.length + 2 <= s.options.handLimit ? { kind: "FIGHTER", target: rich.seat } : undefined;
      }
      case "tycoon": {
        const card = this.best(faceUpCards(s), (c) => this.worth(s, me, c.kind));
        return card && this.worth(s, me, card.kind) >= 9 ? { kind: "FIGHTER", cardId: card.id } : undefined;
      }
      case "guardian":
        return undefined; // Water Wall answers an attack
    }
  }

  private bigInHand(me: PlayerState): BigKind | undefined {
    return (["golden", "giant", "mega"] as const).find((k) => count(me, k) > 0);
  }

  private attack(s: GameState, me: PlayerState): Move {
    const target = this.victim(s, me.seat);
    const others = this.opponents(s, me.seat).filter((p) => p.seat !== target);
    let spread: Spread | undefined;
    if (others.length > 0 && s.phase === "playing") {
      if (count(me, "splashzone") > 0) spread = { modifier: "splashzone", extraTargets: [] };
      else if (count(me, "triplesplash") > 0) spread = { modifier: "triplesplash", extraTargets: others.slice(0, 2).map((p) => p.seat) };
    }
    const soaker = count(me, "soaker") > 0;
    const extras = (withSoaker: boolean) => ({ ...(withSoaker ? { soaker: true } : {}), ...(spread ? { spread } : {}) });
    const tries: Move[] = [];
    if (this.easy) {
      const plain: Move = { kind: "THROW", target };
      if (this.forgets(0.1)) return { kind: "END_TURN" };
      if (this.forgets(0.7) && isLegal(s, plain)) return plain;
    }
    if (count(me, "flashflood") > 0 && others.length > 0 && s.phase === "playing") tries.push({ kind: "FLASH_FLOOD" });
    const big = this.bigInHand(me);
    if (big) tries.push({ kind: "PLAY_BIG", big, target, ...extras(soaker) });
    if (count(me, "balloon") > 0) {
      const sure = me.statuses.cannonball || me.statuses.sureShot;
      const launcher = !sure && count(me, "launcher") > 0;
      // A Soaker is wasted on a throw that misses, so save it for one likely to land.
      const landing = sure || launcher || count(me, "hit") > 0;
      tries.push({ kind: "THROW", target, ...(launcher ? { launcher: true } : {}), ...extras(soaker && landing) });
      tries.push({ kind: "THROW", target });
    }
    tries.push({ kind: "FLASH_FLOOD" }, { kind: "END_TURN" });
    return tries.find((m) => isLegal(s, m))!;
  }

  resolve(s: GameState): Resolution {
    const legal = s.awaiting.kind === "DISCARD" ? [] : legalResolutions(s);
    const seat = s.awaiting.seats[0]!;
    const me = s.players[seat]!;
    const atk = s.awaiting.attack;
    /** The first of these that is legal. */
    const pick = (...wanted: Resolution[]): Resolution =>
      wanted.find((w) => legal.some((l) => JSON.stringify(l) === JSON.stringify(w))) ?? legal[0]!;
    const skip = legal[0]!; // passing always comes first
    if ((s.awaiting.kind === "POWER_SAVE" || s.awaiting.kind === "ATTACKER_RESPOND" || s.awaiting.kind === "REACT" || s.awaiting.kind === "EXTRA_THROW") && this.forgets(0.6)) return skip;
    if (s.awaiting.kind === "DEFEND" && this.forgets(0.6)) return skip;
    switch (s.awaiting.kind) {
      case "DISCARD": {
        const seen: Partial<Record<CardKind, number>> = {};
        const keep = me.hand.map((c) => {
          const copies = (seen[c.kind] = (seen[c.kind] ?? 0) + 1) - 1;
          const [first, drop] = KEEP_WORTH[c.kind] ?? [this.worth(s, me, c.kind) + 3, 1];
          return { id: c.id, value: first - drop * copies };
        });
        keep.sort((a, b) => a.value - b.value);
        return { kind: "DISCARD", cardIds: keep.slice(0, me.hand.length - s.options.handLimit).map((k) => k.id) };
      }
      case "POWER_SAVE": {
        const kill = s.players[s.pendingFlip!.target]!.lives <= (s.pendingFlip!.damage ?? 1);
        return pick({ kind: "POWER_SAVE", use: "hit" }, { kind: "POWER_SAVE", use: kill ? "wild_hit" : "pass" });
      }
      case "ATTACKER_RESPOND": {
        const kill = s.players[atk!.targets[atk!.targetIdx]!]!.lives <= atk!.damage;
        return pick({ kind: "ATTACKER_RESPOND", respond: "hit" }, { kind: "ATTACKER_RESPOND", respond: kill ? "wild_hit" : "pass" });
      }
      case "DEFEND": {
        const danger = atk!.damage >= 2 || me.lives <= atk!.damage;
        const need = atk!.blockNumber - atk!.missBlocks;
        const enough = count(me, "miss") >= need; // a Dodge that can't finish the block is wasted
        const order: Defense[] = danger
          ? ["wall", "umbrella", "wild_miss", ...(enough ? ["miss" as const] : [])]
          : [...(enough ? ["miss" as const] : []), "umbrella", "wall", "wild_miss"];
        // In danger with only one Dodge to beat, an ordinary Dodge still goes first.
        if (danger && enough && need === 1 && atk!.damage < 2) order.unshift("miss");
        return pick(...order.map((defense): Resolution => ({ kind: "DEFEND", defense })), { kind: "DEFEND", defense: "pass" });
      }
      case "REACT": {
        const pass: Resolution = { kind: "REACT", action: "pass" };
        const support = !atk && s.pending?.kind === "SUPPORT" ? s.pending.support! : undefined;
        if (support) {
          const nasty = support === "sabotage" || support === "switcheroo" || support === "needle";
          return nasty ? pick({ kind: "REACT", action: "towel" }, pass) : pass;
        }
        const redirects = legal.filter((r) => r.kind === "REACT" && r.action === "redirect");
        const redirect = this.best(redirects, (r) => -s.players[(r as { target: number }).target]!.lives);
        return pick({ kind: "REACT", action: "watertrap" }, redirect ?? pass, { kind: "REACT", action: "towel" }, pass);
      }
      case "EXTRA_THROW": {
        const target = this.victim(s, seat);
        return pick({ kind: "EXTRA", action: "throw", target }, { kind: "EXTRA", action: "pass" });
      }
      default:
        return legal[0]!; // ROLL, DRAW_SPLASH
    }
  }
}

function count(p: PlayerState, kind: CardKind): number {
  return p.hand.reduce((n, c) => n + (c.kind === kind ? 1 : 0), 0);
}

function isLegal(s: GameState, m: Move): boolean {
  try {
    validateMove(s, m);
    return true;
  } catch {
    return false;
  }
}
