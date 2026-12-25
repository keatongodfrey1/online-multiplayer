/**
 * The computer players. They get a SeatView, nothing else, and send the same actions a
 * person would. They keep no memory of their own, so a saved game needs nothing extra.
 *
 *   easy    plays like somebody who has just learned: picks a hand it likes, forgets to look at
 *           the table, misses calls, and often throws a useful tile
 *   medium  mostly follows the helper, but never thinks about what the others need, and slips now and then
 *   hard    follows the helper and watches the others
 */
import { bestHands, callAdvice, claimFor, exchangeAdvice, rankDiscards, suggest, suggestPass } from "./advice.js";
import { whyNot, winningMatch } from "./legal.js";
import { rand } from "./rng.js";
import { JOKER, type Tile, without } from "./tiles.js";
import type { Action, GameState, Seat, SeatView } from "./types.js";
import { handLooksAlive, viewOf } from "./view.js";

export type BotLevel = "easy" | "medium" | "hard";

/** What a computer player does now. The same state always gives the same answer. */
export function botAction(s: GameState, seat: Seat, level: BotLevel): Action {
  // Its dice come from what it can see itself, never from the hidden part of the state.
  const view = viewOf(s, seat);
  let seed = 2166136261;
  for (const x of [s.hand, seat, view.charlestonStep, view.discards.length, view.window?.tile ?? -1, ...view.rack]) seed = Math.imul(seed ^ (x + 1), 16777619);
  return chooseAction(view, level, { rng: seed >>> 0 });
}

export function chooseAction(view: SeatView, level: BotLevel, dice: { rng: number }): Action {
  if (level !== "easy" && !view.options.safetyNet && (view.phase === "TURN" || view.phase === "DRAW" || view.phase === "CALL")) {
    const dead = view.seats.findIndex((_, x) => !whyNot(view, { type: "CHALLENGE", seat: x }) && !handLooksAlive(view, x));
    if (dead >= 0) return { type: "CHALLENGE", seat: dead };
  }
  if (level === "easy") return easy(view, dice);
  if (level === "medium") return medium(view, dice);
  return suggest(view, { care: 1 })?.action ?? { type: "SKIP" };
}

function medium(view: SeatView, dice: { rng: number }): Action {
  const best = suggest(view, { care: 0 })?.action ?? { type: "SKIP" };
  const slip = rand(dice);
  if (best.type === "DISCARD" && slip < 0.13) {
    const list = rankDiscards(view, { care: 0 });
    const other = list[1 + Math.floor(rand(dice) * 3)];
    return other ? { type: "DISCARD", tile: other.tile } : best;
  }
  if (best.type === "CALL" && slip < 0.15) return { type: "SKIP" };
  return best;
}

function easy(view: SeatView, dice: { rng: number }): Action {
  const luck = () => rand(dice);
  switch (view.phase) {
    case "CHARLESTON": {
      const pass = suggestPass(view).action as Extract<Action, { type: "PASS" }>;
      if (pass.tiles.length < 3 || luck() < 0.5) return fill(view, pass.tiles, luck);
      return fill(view, pass.tiles.slice(0, 2), luck);
    }
    case "VOTE":
      return { type: "VOTE", again: luck() < 0.7 };
    case "COURTESY":
      return { type: "COURTESY", tiles: [] };
    case "CALL": {
      const win = winningMatch(view);
      if (win) return claimFor(win);
      const call = callAdvice(view, 1.2);
      return call?.worthIt && luck() < 0.7 ? call.action : { type: "SKIP" };
    }
    case "DRAW":
      return { type: "DRAW" };
    case "TURN": {
      const win = winningMatch(view);
      if (win) return claimFor(win);
      const swap = exchangeAdvice(view)[0];
      if (swap?.worthIt && luck() < 0.4) return swap.action;
      // Usually lets go of something its favourite hand doesn't use; sometimes anything at all.
      const favourite = bestHands(view, 1)[0];
      const spare = view.rack.filter((t) => t !== JOKER && !favourite?.groups.some((g) => g.tile === t && !g.exposed));
      const others = view.rack.filter((t) => t !== JOKER);
      const from = spare.length && luck() < 0.93 ? spare : others.length ? others : view.rack;
      return { type: "DISCARD", tile: from[Math.floor(luck() * from.length)]! };
    }
    default:
      return { type: "READY" };
  }
}

/** Make it three tiles with random ones: beginners don't pass blind. */
function fill(view: SeatView, tiles: Tile[], luck: () => number): Action {
  const pass = [...tiles];
  const rest = without(view.rack, pass)!.filter((t) => t !== JOKER);
  while (pass.length < 3) pass.push(rest.splice(Math.floor(luck() * rest.length), 1)[0]!);
  return { type: "PASS", tiles: pass };
}

/**
 * What the game does for a person whose time is up or who is away. At a Learning table it
 * won't throw away a mah jongg; at an Official one nobody can declare for you.
 */
export function idleAction(s: GameState, seat: Seat): Action {
  const view = viewOf(s, seat);
  const win = view.options.safetyNet && (view.phase === "CALL" || view.phase === "TURN") ? winningMatch(view) : null;
  if (win) return claimFor(win);
  switch (view.phase) {
    case "COURTESY":
      return { type: "COURTESY", tiles: [] };
    case "VOTE":
      return { type: "VOTE", again: false };
    case "CALL":
      return { type: "SKIP" };
    case "DRAW":
      return { type: "DRAW" };
    case "TURN":
      return { type: "DISCARD", tile: rankDiscards(view)[0]?.tile ?? JOKER };
    case "CHARLESTON":
      return suggestPass(view).action;
    default:
      return { type: "READY" };
  }
}
