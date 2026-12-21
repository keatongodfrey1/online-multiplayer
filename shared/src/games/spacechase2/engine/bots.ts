/**
 * Computer players. `chooseBotAction` always returns one of
 * legalActions(state, playerId) (or null when the bot has nothing to do).
 *
 * The bot's randomness comes from a SEPARATE rng the caller passes in, so a
 * bot's choices never disturb the game's own dice / shuffle stream.
 *
 *   Easy:   50/50 roll vs draw, random targets and choices, rarely uses abilities.
 *   Sneaky: draws when 10+ behind the leader (and the deck has cards), else
 *           rolls; attacks the leader; sends the leader back with "you or
 *           send" cards when the leader is past that space, otherwise takes
 *           the jump itself when it's a gain; uses Tractor Beam / EMP / Warp
 *           Swap when someone is far ahead; uses Afterburner when behind;
 *           blocks big hits with the shield and keeps it for small ones.
 */
import { SC2_SEND_OR_GO_DESTINATION, sc2CardKey, type SC2CardKey } from "../constants.js";
import { getPlayer, legalActions, orderFrom } from "./engine.js";
import type { Action, GameState, PlayerId, PlayerState } from "./types.js";

function pick<T>(arr: readonly T[], rng: () => number): T {
  return arr[Math.floor(rng() * arr.length)]!;
}

/** The other live player with the highest position (ties: earliest in turn order). */
function leaderOther(s: GameState, me: PlayerId): PlayerState | undefined {
  let best: PlayerState | undefined;
  for (const id of orderFrom(s, me)) {
    if (id === me) continue;
    const p = getPlayer(s, id);
    if (!best || p.position > best.position) best = p;
  }
  return best;
}

/** Rough value of a card for whoever draws it next (Satellite ordering). Higher = better. */
const CARD_VALUE: Partial<Record<SC2CardKey, number>> = {
  space_credit: 9, light_speed: 9, rocket: 7, earth: 7, nebula: 6, robotic_planet: 7, rover: 5,
  shooting_star: 6, ufo: 6, space_dice: 6, cosmic_space_spear: 5, white_hole: 5, alien_pirate: 5,
  nuclear_bomb: 6, black_hole: 5, space_kraken: 5, worm_hole: 4, shield_generator: 5, space_suit: 3,
  satellite: 3, the_moon: 3, space_dragon: 3, cosmic_chaos: 3, time_loop: 3, fighter_jet: 3,
  blaster: 2, ion_space_bomb: 3, solar_flare: 2, cosmic_thunder: 1, tidal_wave: 1, apollo_11: 3,
  space_permit: 2, time_travel: 3, six_seven: 3, meteor_shower: 0, asteroid: -2, alien_fireball: -4,
  alien_space_craft: -8, time_bomb: -9, space_gun: -6, alien_space_army: -8,
};

export function chooseBotAction(s: GameState, playerId: PlayerId, rng: () => number): Action | null {
  const legal = legalActions(s, playerId);
  if (legal.length === 0) return null;
  if (legal.length === 1) return legal[0]!;
  const me = getPlayer(s, playerId);
  const level = me.botLevel ?? "easy";
  return level === "sneaky" ? sneaky(s, me, legal, rng) : easy(s, me, legal, rng);
}

function easy(s: GameState, me: PlayerState, legal: Action[], rng: () => number): Action {
  const aw = s.awaiting;
  if (!aw) return legal[0]!;
  switch (aw.kind) {
    case "action": {
      const abilities = legal.filter((a) => a.type === "ABILITY");
      if (abilities.length && rng() < 0.1) return pick(abilities, rng);
      const draw = legal.find((a) => a.type === "DRAW");
      if (draw && rng() < 0.5) return draw;
      return rollChoice(legal, rng() < 0.1);
    }
    case "roll":
      return rollChoice(legal, rng() < 0.1);
    case "choose_player": {
      // "You or send" cards: anyone (picking yourself = take the jump). Attacks: rather not hit yourself.
      if (aw.destination !== undefined) return pick(legal, rng);
      const others = legal.filter((a) => a.type === "CHOOSE_PLAYER" && a.targetId !== me.id);
      return pick(others.length ? others : legal, rng);
    }
    case "choose_players": {
      const others = legal.filter((a) => a.type === "CHOOSE_PLAYERS" && !a.targetIds.includes(me.id));
      return pick(others.length ? others : legal, rng);
    }
    case "reorder":
      return legal.find((a) => a.type === "REORDER" && a.order.every((v, i) => v === i)) ?? legal[0]!;
    default:
      return pick(legal, rng);
  }
}

function rollChoice(legal: Action[], afterburner: boolean): Action {
  const ab = legal.find((a) => a.type === "ROLL" && a.afterburner);
  if (afterburner && ab) return ab;
  return legal.find((a) => a.type === "ROLL" && !a.afterburner) ?? legal[0]!;
}

function sneaky(s: GameState, me: PlayerState, legal: Action[], rng: () => number): Action {
  const aw = s.awaiting!;
  const leader = leaderOther(s, me.id);
  const gap = leader ? leader.position - me.position : 0;
  const find = (pred: (a: Action) => boolean) => legal.find(pred);

  switch (aw.kind) {
    case "action": {
      const othersAhead = orderFrom(s, me.id).filter((id) => id !== me.id && getPlayer(s, id).position > me.position).length;
      // Free abilities first (they don't end the turn).
      const warp = legal.filter((a): a is Extract<Action, { type: "ABILITY" }> => a.type === "ABILITY" && a.ability === "warp_swap");
      if (warp.length) {
        const best = warp.reduce((b, a) => (getPlayer(s, a.targetId!).position > getPlayer(s, b.targetId!).position ? a : b));
        if (getPlayer(s, best.targetId!).position - me.position >= 8) return best;
      }
      if (leader && gap >= 10) {
        const tb = find((a) => a.type === "ABILITY" && a.ability === "tractor_beam" && a.targetId === leader.id);
        if (tb) return tb;
      }
      const emp = find((a) => a.type === "ABILITY" && a.ability === "emp_blast");
      if (emp && (gap >= 15 || othersAhead >= 2)) return emp;
      const draw = find((a) => a.type === "DRAW");
      if (draw && gap >= 10) return draw;
      return rollChoice(legal, gap > 0);
    }
    case "roll":
      return rollChoice(legal, gap > 0);
    case "choose_player": {
      const key = sc2CardKey(aw.card);
      const target = (id: PlayerId) => find((a) => a.type === "CHOOSE_PLAYER" && a.targetId === id);
      const dest = SC2_SEND_OR_GO_DESTINATION[key];
      if (dest !== undefined) {
        if (leader && leader.position > dest) return target(leader.id) ?? legal[0]!;
        if (dest > me.position) return target(me.id) ?? legal[0]!;
        // Nobody benefits from being sent back: give the smallest gift (closest other below the space).
        if (leader) return target(leader.id) ?? legal[0]!;
        return legal[0]!;
      }
      if (key === "worm_hole" || key === "six_seven" || leader) {
        if (leader) {
          const t = target(leader.id);
          if (t) return t;
        }
      }
      const others = legal.filter((a) => a.type === "CHOOSE_PLAYER" && a.targetId !== me.id);
      return others[0] ?? legal[0]!;
    }
    case "choose_players": {
      // Hit the players furthest ahead, never yourself if avoidable.
      const ranked = orderFrom(s, me.id)
        .filter((id) => id !== me.id)
        .sort((x, y) => getPlayer(s, y).position - getPlayer(s, x).position);
      const want = new Set(ranked.slice(0, aw.count));
      return find((a) => a.type === "CHOOSE_PLAYERS" && a.targetIds.every((t) => want.has(t))) ?? legal[0]!;
    }
    case "choose_option": {
      if (sc2CardKey(aw.card) === "space_kraken") {
        const opt = leader && gap >= 10 ? "focus" : "spread";
        return find((a) => a.type === "CHOOSE_OPTION" && a.option === opt) ?? legal[0]!;
      }
      // 6-7: 6 is further back for an opponent; 7 if (somehow) it's yourself.
      const opt = aw.targetId === me.id ? "7" : "6";
      return find((a) => a.type === "CHOOSE_OPTION" && a.option === opt) ?? legal[0]!;
    }
    case "reorder": {
      const order = aw.peek
        .map((card, i) => ({ i, v: CARD_VALUE[sc2CardKey(card)] ?? 0 }))
        .sort((x, y) => y.v - x.v || x.i - y.i)
        .map((x) => x.i);
      return find((a) => a.type === "REORDER" && a.order.join() === order.join()) ?? legal[0]!;
    }
    case "shield": {
      const big = isBigHit(s, me, aw);
      return find((a) => a.type === "SHIELD" && a.answer === (big ? "block" : "keep")) ?? legal[0]!;
    }
  }
  void rng;
  return legal[0]!;
}

/** Sneaky blocks: back to START, back 10+, lose 2+ turns, black holes, being swapped/pulled back while ahead. */
function isBigHit(s: GameState, me: PlayerState, aw: Extract<NonNullable<GameState["awaiting"]>, { kind: "shield" }>): boolean {
  switch (aw.threat) {
    case "black_hole":
      return true;
    case "teleport":
      return (aw.amount ?? 0) === 0 || me.position - (aw.amount ?? 0) >= 10;
    case "move":
      return (aw.amount ?? 0) >= 10;
    case "lose_turns":
      return (aw.amount ?? 0) >= 2;
    case "swap": {
      const by = aw.by ? getPlayer(s, aw.by) : undefined;
      return !!by && by.position < me.position;
    }
  }
}
