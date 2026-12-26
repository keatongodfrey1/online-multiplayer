/**
 * Which hand are you going for? One answer for the whole table: the pin, the card and the coach
 * all speak about the hand this module names, so they can never contradict each other. It's the
 * hand you chose (pinned), or as long as you haven't, the one your tiles suit best.
 */
import { MahjonggEngine as M } from "@backbone/shared";
import { listed } from "./controls.js";
import { pinsOn } from "./prefs.js";
import { capital } from "./tiles.js";

/** Every hand that can still be made, best first. Remembered, because the table asks again with every movement. */
let last: { key: string; list: M.HandOption[] } = { key: "", list: [] };
export function rated(view: M.SeatView): M.HandOption[] {
  const mine = view.seats.map((s) => s.exposures.map((e) => e.tiles.join(".")).join("/")).join("|");
  const key = [view.options.cardId, view.seat, view.hand, view.rack.join("."), view.discards.length, view.wallCount, view.passes.length, view.phase === "CALL", mine].join("_");
  if (key !== last.key) last = { key, list: M.bestHands(view, 99) };
  return last.list;
}

export interface Goal {
  name: string;
  away: number;
  hand: M.HandOption;
  /** You picked it yourself. */
  chosen: boolean;
}
/** The hand everything is about now. Null on a card without names, or when nothing can be made any more. */
export function goalOf(view: M.SeatView): Goal | null {
  const all = rated(view);
  const pins = pinsOn(view.options.cardId);
  const mine = all.find((o) => pins.includes(o.hand.id));
  const o = mine ?? all[0];
  return o?.hand.name ? { name: o.hand.name, away: o.distance, hand: o, chosen: !!mine } : null;
}
/** A hand you chose that can't be made any more. */
export function lostGoal(view: M.SeatView): string | null {
  const pins = pinsOn(view.options.cardId);
  if (!pins.length || rated(view).some((o) => pins.includes(o.hand.id))) return null;
  return M.getHand(view.options.cardId, pins.at(-1)!)?.name ?? null;
}

/** Another hand that is clearly better than the one you chose: two tiles closer, and more promising by far. */
export function switchTo(view: M.SeatView): { from: string; fromAway: number | null; to: M.HandOption } | null {
  const best = rated(view)[0];
  if (!best?.hand.name) return null;
  const lost = lostGoal(view);
  if (lost) return { from: lost, fromAway: null, to: best };
  const goal = goalOf(view)!;
  if (!goal.chosen || goal.hand === best || best.distance > goal.away - 2 || goal.hand.score > 50) return null;
  return { from: goal.name, fromAway: goal.away, to: best };
}

const words = (n: number): string => M.NUMBER_WORDS[n] ?? String(n);
export const toGoWords = (n: number): string => (n ? `${words(n)} to go` : "complete");

/** The moment to choose: the passing is over, and the hand isn't. */
export const afterPassing = (view: M.SeatView): boolean => view.phase === "TURN" || view.phase === "CALL" || view.phase === "DRAW";

/** Two or three hands to choose from, with one line each on what speaks for it, and against. */
export function choices(view: M.SeatView): { hand: M.HandOption; why: string }[] {
  const some = rated(view).slice(0, 3);
  const least = Math.min(...some.map((o) => o.distance));
  const alone = some.filter((o) => o.distance === least).length === 1;
  return some.map((o) => {
    const real = o.missing.filter((m) => !m.jokerOk);
    const near = `${capital(toGoWords(o.distance))}${o.distance === least && alone && some.length > 1 ? ", the fewest" : ""}.`;
    const how = o.hand.concealed
      ? `Hidden: you may not call for it, so it takes longer. It pays ${o.hand.points}.`
      : !real.length
        ? "You may call for every tile it still needs, and jokers fit too."
        : `It still needs ${listed(real.map((m) => (m.count > 1 ? M.countName(m.tile, m.count) : `a real ${M.tileName(m.tile)}`)))}. No joker can stand in there, and you may call for ${real.reduce((n, m) => n + m.count, 0) > 1 ? "them" : "it"} only as your very last tile.`;
    return { hand: o, why: `${near} ${how}` };
  });
}

// ---- which tiles it needs -------------------------------------------------------------------

/** How many tiles of each kind in my rack the hand uses. */
function used(o: M.HandOption): number[] {
  const n = new Array<number>(M.KINDS).fill(0);
  for (const g of o.groups) if (!g.exposed) n[g.tile]! += g.have - g.jokers;
  return n;
}
/** The tiles in this rack that the hand has no use for. Never a joker. */
export function spares(o: M.HandOption, rack: readonly M.Tile[]): M.Tile[] {
  const left = used(o);
  return rack.filter((t) => t !== M.JOKER && left[t]!-- <= 0);
}

/**
 * Would putting this tile down take your hand further away? Then what it costs, in words.
 * `any`: also ask about the hand your tiles suit best, before you've chosen one.
 */
export function setsBack(view: M.SeatView, tile: M.Tile, any = false): string | null {
  const goal = goalOf(view);
  if (!goal || !goal.away || (!goal.chosen && !any) || tile === M.JOKER) return null;
  const free = spares(goal.hand, view.rack);
  if (!free.length || free.includes(tile)) return null;
  const after = rated({ ...view, rack: M.without(view.rack, [tile])! }).find((o) => o.hand.id === goal.hand.hand.id);
  if (after && after.distance <= goal.away) return null;
  const small = goal.hand.groups.some((g) => g.tile === tile && !g.exposed && g.count < 3);
  const cost = after ? `Without it, you'd be ${words(after.distance)} to go instead of ${words(goal.away)}.` : "Without it, that hand can't be finished any more.";
  return `${goal.name} needs your ${M.tileName(tile)}. ${cost}${small ? " No joker can stand in for it there." : ""} You may still put it down, if you're after another hand.`;
}

/** Your hand has become harder without your doing: which words, if any. `was`: how far it was before. */
export function usedUp(goal: Goal, was: number | null): string {
  const scarce = goal.hand.why.match(/(Only a joker can finish|Watch out:)[^.]*\./)?.[0];
  const say = scarce ? ` ${scarce}` : "";
  if (was !== null && goal.away > was) return `${goal.name} is ${words(goal.away)} to go now, not ${words(was)}: tiles you were hoping for are used up.${say}`;
  return scarce ? `${goal.name}: ${scarce.charAt(0).toLowerCase()}${scarce.slice(1)}` : "";
}

/** The table as it would be after I called the tile with these. */
export function afterCall(view: M.SeatView, tiles: readonly M.Tile[]): M.SeatView {
  const { tile, from } = view.window!;
  const seats = view.seats.map((s, i) => (i === view.seat ? { ...s, exposures: [...s.exposures, { tile, tiles: [tile, ...tiles], from }] } : s));
  return { ...view, phase: "TURN", window: null, turn: { ...view.turn, seat: view.seat, via: "CALL" }, rack: M.without(view.rack, tiles) ?? view.rack, seats, discards: view.discards.slice(0, -1) };
}
/** Which of my better hands a called group would be for. Hidden hands never: a called group ends them. */
export function handsFor(view: M.SeatView, tiles: readonly M.Tile[]): string[] {
  const size = tiles.length + 1;
  const after = new Set(M.bestHands(afterCall(view, tiles), 99).map((o) => o.hand.id));
  const goal = goalOf(view)?.hand;
  const good = rated(view).slice(0, 6).filter((o) => !o.hand.concealed && after.has(o.hand.id) && o.groups.some((g) => !g.exposed && g.tile === view.window!.tile && g.count === size));
  return good.sort((a, b) => Number(b === goal) - Number(a === goal)).slice(0, 2).map((o) => o.hand.name);
}

// ---- the coach's advice, about that hand ----------------------------------------------------------

/** The least useful tiles first, one after another, those the goal has no use for before all others. */
function leastFor(view: M.SeatView, goal: M.HandOption, n: number, style: M.Style): M.Tile[] {
  const out: M.Tile[] = [];
  let rack = [...view.rack];
  const free = spares(goal, rack);
  while (out.length < n) {
    const order = M.rankDiscards({ ...view, rack }, style).map((r) => r.tile);
    const tile = order.find((t) => free.includes(t)) ?? order[0];
    if (tile === undefined) break;
    out.push(tile);
    if (free.includes(tile)) free.splice(free.indexOf(tile), 1);
    rack = M.without(rack, [tile])!;
  }
  return out;
}

/** The kinds of tile the hand uses, as you'd say them: "flowers", "7 craks". Pairs and more first. */
function kept(o: M.HandOption, rack: readonly M.Tile[]): string[] {
  const n = used(o);
  const kinds = [...new Set(rack)].filter((t) => n[t]! > 0).sort((a, b) => n[b]! - n[a]!).slice(0, 3);
  const name = (t: M.Tile) => (n[t]! > 1 ? M.countName(t, n[t]!).replace(/^\S+ /, "") : M.tileName(t));
  return [...(rack.includes(M.JOKER) ? ["joker"] : []), ...kinds.map(name)];
}

/** Of all the tiles your hand doesn't need, why this one goes first. The engine's own reasons, compared with the next one. */
function whyFirst(view: M.SeatView, hand: M.HandOption, tile: M.Tile, free: readonly M.Tile[]): string {
  const list = M.rankDiscards(view).filter((r) => free.includes(r.tile));
  const pick = list.find((r) => r.tile === tile);
  const others = list.filter((r) => r.tile !== tile);
  if (!pick || !others.length) return "";
  // It isn't the least useful one: then it's the safer one.
  const useless = [...others].sort((a, b) => b.value - a.value)[0]!;
  if (useless.value > pick.value && useless.risk.amount > pick.risk.amount) return ` You need the ${M.tileName(useless.tile)} even less, but that one could help ${useless.risk.seats.length ? listed(useless.risk.seats.map((x) => view.seats[x]!.name)) : "somebody"} more.`;
  // Something else in your rack is worth keeping for a second hand.
  const second = rated(view).slice(0, 5).filter((o) => o !== hand);
  const uses = (o: M.HandOption, t: M.Tile) => !spares(o, view.rack).includes(t);
  for (const o of second) {
    const keep = others.find((r) => r.value < pick.value && uses(o, r.tile));
    if (keep && !uses(o, tile)) return ` Neither does ${o.hand.name}, which could still use your ${M.tileName(keep.tile)}. So this one goes first.`;
  }
  const out = view.discards.filter((d) => d.tile === tile && d.calledBy < 0).length;
  if (out > 1) return ` ${capital(words(out))} are out already, so it hardly helps anybody.`;
  const also = second.find((o) => uses(o, tile));
  if (also) return ` ${also.hand.name} would, but it's further away.`;
  return " None of your other good hands does either.";
}

/** What the engine's helper suggests, turned to the hand you're going for. */
export function aimed(view: M.SeatView, s: M.Suggestion): M.Suggestion {
  const goal = goalOf(view);
  if (!goal) return s;
  const { name, hand } = goal;
  const kind = goal.chosen ? name : `${name}, your best hand so far`;
  const together = `They don't go with the others. Your ${listed(kept(hand, view.rack))} belong together.`;
  switch (s.action.type) {
    case "PASS":
    case "COURTESY": {
      const free = spares(hand, view.rack).length;
      const want = s.action.tiles.length;
      const mayFewer = s.action.type === "COURTESY" || M.BLIND_PASSES.includes(view.charlestonStep);
      const tiles = leastFor(view, hand, mayFewer ? Math.min(want, free) : want, { care: 0 });
      if (!tiles.length) return { action: { ...s.action, tiles }, why: goal.chosen ? `Everything you have fits ${kind}.` : "All your tiles go together well." };
      const not = tiles.length > 1 ? "They don't" : "It doesn't";
      return { action: { ...s.action, tiles }, why: tiles.length > free ? "Nearly all of your tiles go together. You'd miss these least." : goal.chosen ? `${not} fit ${kind}.` : together };
    }
    case "DISCARD": {
      const free = spares(hand, view.rack);
      const [tile] = leastFor(view, hand, 1, M.HELPER_STYLE);
      if (tile === undefined || !free.includes(tile)) return s;
      const wanted = used(hand)[tile]!;
      const doesnt = `${goal.chosen ? name : `${kind},`} doesn't need it.`;
      const spare = words(view.rack.filter((t) => t === tile).length - wanted);
      const why = `${wanted ? `${name} only needs ${words(wanted)} of them, so you have ${spare} to spare.` : doesnt}${whyFirst(view, hand, tile, free)}`;
      return { action: { type: "DISCARD", tile }, why };
    }
    case "EXCHANGE": {
      // Not if the hand needs that very tile: then the best discard instead.
      const after = M.bestHands({ ...view, rack: [...(M.without(view.rack, [s.action.tile]) ?? []), M.JOKER] }, 99).find((o) => o.hand.id === hand.hand.id);
      return after && after.distance <= goal.away ? s : aimed(view, M.suggestDiscard(view));
    }
    default:
      return s;
  }
}

/** Call it or not, judged by the hand you're going for. Null when the engine's own answer will do (a win, or no goal). */
export function callFor(view: M.SeatView, options: readonly M.Tile[][]): { call: boolean; tiles: M.Tile[]; show: string; why: string } | null {
  const goal = goalOf(view);
  if (!goal || !view.window || !options.length) return null;
  const tries = options.map((tiles) => {
    const all = M.bestHands(afterCall(view, tiles), 99);
    return { tiles: [...tiles], all, mine: all.find((o) => o.hand.id === goal.hand.hand.id) };
  });
  const good = tries.filter((x) => x.mine && x.mine.distance < goal.away).sort((a, b) => a.mine!.distance - b.mine!.distance || b.mine!.score - a.mine!.score)[0];
  if (good) return { call: true, tiles: good.tiles, show: "Yes. Call it.", why: `It brings ${goal.name} from ${words(goal.away)} to go down to ${words(good.mine!.distance)}.` };
  const reason = goal.hand.hand.concealed ? `${goal.name} is a hidden hand: a called group would end it.` : goal.hand.groups.some((g) => g.tile === view.window!.tile) ? `It wouldn't bring ${goal.name} any closer.` : `${goal.name} doesn't use it.`;
  const other = tries.flatMap((x) => x.all.slice(0, 1)).sort((a, b) => a.distance - b.distance)[0];
  const could = other && other.distance <= goal.away - 1 ? ` With it, ${other.hand.name} would be ${toGoWords(other.distance)}, so call it only if you'd rather switch.` : "";
  return { call: false, tiles: [], show: "You can let this one go.", why: reason + could };
}
