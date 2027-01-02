/**
 * Look back at a hand that's over: at most three moments that mattered, each judged only by what
 * you could know then. Choice and luck are kept apart. Private, and worked out on this device from
 * your own record. Pure, so the tests can compare every replayed moment with the real game.
 */
import { MahjonggEngine as M, type MahjonggLookBack } from "@backbone/shared";
import { listed } from "./controls.js";
import { capital } from "./tiles.js";

export interface Decision {
  /** The table exactly as you saw it. */
  view: M.SeatView;
  did: { type: "DISCARD"; tile: M.Tile } | { type: "CALL"; tiles: M.Tile[] } | { type: "SKIP" };
  /** Your how-manieth turn it was. */
  turn: number;
}

const words = (n: number): string => M.NUMBER_WORDS[n] ?? String(n);
const toGo = (n: number): string => (n ? `${words(n)} to go` : "complete");

/** Every discard you made and every tile you could have called, with the view you had. */
export function replay(lb: MahjonggLookBack, me: M.Seat, names: readonly string[], options: M.GameOptions): { decisions: Decision[]; end: M.SeatView } {
  let rack = [...lb.dealt];
  for (const p of lb.passes) rack = [...(M.without(rack, p.gave) ?? rack), ...p.got];
  const draws = [...lb.draws];
  const dealt = lb.events.find((e) => e.type === "DEALT");
  const east = dealt?.type === "DEALT" ? dealt.east : 0;
  const shown: M.Exposure[][] = [[], [], [], []];
  const discards: M.Discard[] = [];
  let wall = M.TOTAL_TILES - 53;
  let turn: M.SeatView["turn"] = { seat: east, via: "DEAL", gotJokers: 0 };
  let turns = 0;
  const decisions: Decision[] = [];
  let open: Decision | null = null;
  const view = (phase: M.Phase, window: M.SeatView["window"] = null): M.SeatView => ({
    seat: me, options, phase, hand: lb.hand, east, wallCount: wall, rack: [...rack], passes: lb.passes,
    seats: names.map((name, i) => ({ name, exposures: shown[i]!.map((e) => ({ ...e, tiles: [...e.tiles] })), count: i === me ? rack.length : 13 - shown[i]!.reduce((n, e) => n + e.tiles.length, 0) + (phase === "TURN" && turn.seat === i ? 1 : 0), dead: false, score: 0 })),
    discards: discards.map((d) => ({ ...d })), charlestonStep: 0, turn: { ...turn }, window, asked: true, answer: null,
  });
  for (const e of lb.events) {
    switch (e.type) {
      case "DREW":
        wall--;
        turn = { seat: e.seat, via: "DRAW", gotJokers: 0 };
        if (e.seat === me && draws.length) rack.push(draws.shift()!);
        break;
      case "DISCARDED": {
        if (e.seat === me) {
          decisions.push({ view: view("TURN"), did: { type: "DISCARD", tile: e.tile }, turn: ++turns });
          rack = M.without(rack, [e.tile]) ?? rack;
        }
        discards.push({ seat: e.seat, tile: e.tile, calledBy: -1 });
        open = null;
        if (e.seat !== me && e.tile !== M.JOKER) {
          const v = view("CALL", { from: e.seat, tile: e.tile, waits: [false, false, false, false] });
          if (M.callOptions(v).length || M.winningMatch(v)) decisions.push((open = { view: v, did: { type: "SKIP" }, turn: turns }));
        }
        break;
      }
      case "TOOK_BACK": {
        discards.pop();
        if (e.seat !== me) {
          if (open) decisions.pop();
          break;
        }
        rack.push(e.tile);
        decisions.pop();
        turns--;
        break;
      }
      case "OUTRANKED":
        // You did ask for it.
        if (e.seat === me && open) decisions.splice(decisions.indexOf(open), 1);
        break;
      case "CALLED":
        shown[e.seat]!.push({ tile: e.tile, tiles: [...e.tiles], from: e.from });
        discards[discards.length - 1]!.calledBy = e.seat;
        turn = { seat: e.seat, via: "CALL", gotJokers: 0 };
        if (e.seat === me) {
          rack = M.without(rack, e.tiles.slice(1)) ?? rack;
          if (open) open.did = { type: "CALL", tiles: e.tiles.slice(1) };
        }
        break;
      case "UNCALLED": {
        const back = shown[e.seat]!.pop();
        discards[discards.length - 1]!.calledBy = -1;
        turn = { seat: e.from, via: "DRAW", gotJokers: 0 };
        if (e.seat === me) {
          rack.push(...(back?.tiles.slice(1) ?? []));
          if (open) open.did = { type: "SKIP" };
        }
        break;
      }
      case "CHANGED": {
        const x = shown[e.seat]![e.exposure];
        if (!x) break;
        if (e.seat === me) rack = M.without([...rack, ...x.tiles.slice(1)], e.tiles.slice(1)) ?? rack;
        x.tiles = [...e.tiles];
        break;
      }
      case "EXCHANGED": {
        const x = shown[e.owner]![e.exposure];
        if (x) x.tiles[x.tiles.lastIndexOf(M.JOKER)] = e.tile;
        if (e.seat === me) rack = [...(M.without(rack, [e.tile]) ?? rack), M.JOKER];
        if (turn.seat === e.seat) turn.gotJokers++;
        break;
      }
    }
  }
  return { decisions, end: view("TURN") };
}

export interface Moment {
  kind: "good" | "choice" | "luck" | "end";
  title: string;
  text: string;
  /** "This was with 71 tiles left in the wall" */
  when: string;
  /** What you held, and the groups you already had on show. */
  rack: M.Tile[];
  shown: M.Tile[][];
  /** The tile that went, and the one that could have gone instead. */
  mark: M.Tile | null;
  better: M.Tile | null;
  /** The tile somebody else had put down, and whose it was. */
  theirs?: { tile: M.Tile; name: string };
  /** The group it became, or would have become. */
  group?: M.Tile[];
  /** The hand it's about, with your tiles in it. */
  hand: M.HandOption | null;
}

/** The nearest hand after this. */
const nearest = (v: M.SeatView): M.HandOption | undefined => M.bestHands(v, 1)[0];
const without = (v: M.SeatView, tile: M.Tile): M.SeatView => ({ ...v, rack: M.without(v.rack, [tile]) ?? v.rack });
const called = (v: M.SeatView, tiles: readonly M.Tile[]): M.SeatView => {
  const { tile, from } = v.window!;
  return { ...v, phase: "TURN", window: null, rack: M.without(v.rack, tiles) ?? v.rack, discards: v.discards.slice(0, -1), seats: v.seats.map((s, i) => (i === v.seat ? { ...s, exposures: [...s.exposures, { tile, tiles: [tile, ...tiles], from }] } : s)) };
};
const left = (n: number): string => (n ? `${n === 1 ? "one tile" : `${n} tiles`} left in the wall` : "no tiles left in the wall");
const when = (d: Decision): string => `This was with ${left(d.view.wallCount)}`;
const held = (v: M.SeatView): Pick<Moment, "rack" | "shown"> => ({ rack: v.rack, shown: v.seats[v.seat]!.exposures.map((e) => e.tiles) });
/** "three 5 dots", without "a" for a single one: "one 5 dot". */
const some = (tile: M.Tile, n: number): string => (n === 1 ? `one ${M.tileName(tile)}` : M.countName(tile, n));

/** How much worse a choice has to be before it's worth talking about. */
const MATTERS = 0.4;
/** Further away than this, one tile more or less hardly matters yet. */
const NEAR = 6;

interface Weighed {
  /** Below zero: something you did well. */
  weight: number;
  at: number;
  moment: Moment;
}
function choices(decisions: readonly Decision[]): Weighed[] {
  return decisions.flatMap((d, at): Weighed[] => {
    const { view } = d;
    const base = { ...held(view), when: when(d), mark: null, better: null };
    if (d.did.type === "DISCARD") {
      const { tile } = d.did;
      if (tile === M.JOKER || M.winningMatch(view)) return [];
      const list = M.rankDiscards(view, { care: 0 });
      const top = list[0];
      const mine = list.find((x) => x.tile === tile);
      if (!top || !mine || top.tile === tile || !top.value) return [];
      const loss = 1 - mine.value / top.value;
      const [a, b] = [nearest(without(view, tile)), nearest(without(view, top.tile))];
      if (loss < MATTERS || !b || b.distance > NEAR || (a && a.distance <= b.distance)) return [];
      // Of the tiles that were just as good to let go, the one that's plainest to see: alone, and in none of your good hands.
      const good = M.bestHands(view, 5);
      const plain = (t: M.Tile) => good.filter((o) => o.groups.some((g) => g.tile === t && !g.exposed)).length * 10 + view.rack.filter((x) => x === t).length;
      const better = list.filter((x) => x.tile !== tile && x.value >= top.value * 0.85 && !needs(b, x.tile) && nearest(without(view, x.tile))?.distance === b.distance).sort((x, y) => plain(x.tile) - plain(y.tile))[0]?.tile ?? top.tile;
      // Playing it safe is a choice of its own, not a slip.
      if (M.discardRisk(view, better).amount - M.discardRisk(view, tile).amount > 0.08) return [];
      const [mineNow, wanted] = [view.rack.filter((t) => t === tile).length, needs(b, tile)];
      const why = wanted ? `${b.hand.name} wants ${some(tile, wanted)}${mineNow > 1 ? `, and you had ${M.NUMBER_WORDS[mineNow]}` : ""}.` : `It was worth more than it looked.`;
      const other = needs(b, better) ? "" : ` It has no place for the ${M.tileName(better)}, so that one could have gone.`;
      return [{ weight: loss, at, moment: { ...base, kind: "choice", title: `The ${M.tileName(tile)}, or the ${M.tileName(better)}?`, text: `${why}${other} Before a tile goes, check it against your line of the card.`, mark: tile, better, hand: b } }];
    }
    const advice = M.callAdvice(view);
    if (!advice) return [];
    const { tile, from } = view.window!;
    const theirs = { tile, name: view.seats[from]!.name };
    const win = M.winningMatch(view);
    if (d.did.type === "SKIP") {
      if (win) return [{ weight: 2, at, moment: { ...base, theirs, kind: "choice", title: "That was mah jongg!", text: `With the ${M.tileName(tile)} you had all fourteen. It's easy to miss. Count your tiles each time somebody puts one down.`, hand: nearest(view) ?? null } }];
      if (!advice.worthIt || advice.action.type !== "CALL") return [];
      const [now, then] = [nearest(view), nearest(called(view, advice.action.tiles))];
      if (!now || !then || then.distance >= now.distance || then.distance > NEAR) return [];
      return [{ weight: 0.45, at, moment: { ...base, theirs, kind: "choice", title: `Call the ${M.tileName(tile)}, or wait?`, text: `You let it go. With yours it would have been a group that ${then.hand.name} needs, and one tile closer.`, group: [tile, ...advice.action.tiles], hand: now } }];
    }
    const [now, then] = [nearest(view), nearest(called(view, d.did.tiles))];
    const size = d.did.tiles.length + 1;
    if (advice.worthIt && now && then && then.distance < now.distance) return [{ weight: -0.5 - 1 / (1 + then.distance), at, moment: { ...base, theirs, kind: "good", title: `You called the ${M.tileName(tile)}`, text: `A good call! It became a group of ${M.NUMBER_WORDS[size]}${d.did.tiles.includes(M.JOKER) ? " with the help of a joker" : ""}, and that's just what your line, ${then.hand.name}, asks for.`, group: [tile, ...d.did.tiles], hand: then } }];
    if (!advice.worthIt && advice.givesUp.length && then && now && then.distance > now.distance) return [{ weight: 0.5, at, moment: { ...base, theirs, kind: "choice", title: `Call the ${M.tileName(tile)}, or wait?`, text: `You called it. A group on show has to fit your hand, and after this one ${listed(advice.givesUp.slice(0, 2).map((h) => h.name))} ${advice.givesUp.length > 1 ? "were" : "was"} out of reach.`, hand: now } }];
    return [];
  });
}
/** How many of this tile the hand wants from your rack or the wall. */
const needs = (o: M.HandOption, tile: M.Tile): number => o.groups.reduce((n, g) => n + (g.tile === tile && !g.exposed ? g.count : 0), 0);

/** How it ended. Luck is only called luck when you were close. */
function ending(lb: MahjonggLookBack, me: M.Seat, names: readonly string[], decisions: readonly Decision[], end: M.SeatView): Moment | null {
  const last = lb.events.find((e) => e.type === "HAND_OVER");
  if (last?.type !== "HAND_OVER") return null;
  const { win, kind } = last.result;
  if (win?.seat === me) return null;
  const best = nearest(end) ?? null;
  const close = !!best && best.distance <= 3;
  const state = !best ? "Your tiles couldn't become a hand any more. That happens." : close ? `You were nearly there: ${toGo(best.distance)}. Still missing: ${listed(best.missing.map((m) => some(m.tile, m.count)))}.` : `The line you were closest to, ${best.hand.name}, was still ${toGo(best.distance)}. Some hands just don't come together.`;
  const base = { ...held(end), mark: null, better: null, hand: best, when: `The hand ended with ${left(end.wallCount)}` };
  if (win && win.from === me) {
    const d = [...decisions].reverse().find((x): x is Decision & { did: { type: "DISCARD"; tile: M.Tile } } => x.did.type === "DISCARD");
    if (!d) return null;
    const { view, did } = d;
    const risk = M.discardRisk(view, did.tile);
    const risky = risk.level === "medium" || risk.level === "high";
    const safer = risky ? M.rankDiscards(view, { care: 0 }).map((x) => ({ ...x, risk: M.discardRisk(view, x.tile) })).filter((x) => x.tile !== did.tile && (x.risk.level === "safe" || x.risk.level === "low")).sort((a, b) => b.value - a.value)[0] : undefined;
    const title = `${names[win.seat]!} won with your ${M.tileName(did.tile)}`;
    if (safer) return { ...base, ...held(view), kind: "choice", title, text: `${risk.why} The ${M.tileName(safer.tile)} was safer. Late in a hand, look at what the others show before you put a tile down.`, when: when(d), mark: did.tile, better: safer.tile, hand: null };
    return { ...base, ...held(view), kind: "luck", title, text: "There was little to warn you: it could have been any tile.", when: when(d), mark: did.tile, hand: null };
  }
  const title = win ? (win.from < 0 ? `${names[win.seat]!} drew the winning tile` : `${names[win.seat]!} won with ${names[win.from]!}'s tile`) : kind === "WALL" ? "The wall ran out" : "The hand ended";
  return { ...base, kind: close ? "luck" : "end", title, text: state };
}

/** A hand that was saved and continued later: the first part of its story is lost. */
export const isWhole = (lb: MahjonggLookBack): boolean => lb.dealt.length >= 13 && lb.events.some((e) => e.type === "DEALT");

/** At most three moments, in the order they happened. */
export function moments(lb: MahjonggLookBack, me: M.Seat, names: readonly string[], options: M.GameOptions): Moment[] {
  const { decisions, end } = replay(lb, me, names, options);
  const all = choices(decisions);
  const last = ending(lb, me, names, decisions, end);
  const room = last ? 2 : 3;
  const poor = all.filter((x) => x.weight > 0).sort((a, b) => b.weight - a.weight);
  const good = all.filter((x) => x.weight < 0).sort((a, b) => a.weight - b.weight);
  // One good one belongs in it whenever there is one, and it comes first.
  const picked = [...good.slice(0, 1), ...poor.slice(0, good.length ? room - 1 : room).sort((a, b) => a.at - b.at)];
  return [...picked.map((x) => x.moment), ...(last ? [last] : [])].map((m) => ({ ...m, title: capital(m.title) }));
}
