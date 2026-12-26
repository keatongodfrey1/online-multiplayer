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
  kind: "choice" | "good" | "luck";
  title: string;
  text: string;
  /** "Your turn 4, 71 tiles left in the wall" */
  when: string;
  /** What you held, the tile it's about, and the one that would have been better. */
  rack: M.Tile[];
  mark: M.Tile | null;
  /** The marked tile was somebody else's, on the table. */
  theirs?: boolean;
  better: M.Tile | null;
}

/** The nearest hand after this, as "First Steps, three to go". */
const nearest = (v: M.SeatView): M.HandOption | undefined => M.bestHands(v, 1)[0];
const without = (v: M.SeatView, tile: M.Tile): M.SeatView => ({ ...v, rack: M.without(v.rack, [tile]) ?? v.rack });
const called = (v: M.SeatView, tiles: readonly M.Tile[]): M.SeatView => {
  const { tile, from } = v.window!;
  return { ...v, phase: "TURN", window: null, rack: M.without(v.rack, tiles) ?? v.rack, discards: v.discards.slice(0, -1), seats: v.seats.map((s, i) => (i === v.seat ? { ...s, exposures: [...s.exposures, { tile, tiles: [tile, ...tiles], from }] } : s)) };
};
const left = (n: number): string => (n ? `${n === 1 ? "one tile" : `${n} tiles`} left in the wall` : "the wall was empty");
const when = (d: Decision): string => `${d.did.type === "DISCARD" ? `Your turn ${d.turn}` : `${d.view.seats[d.view.window!.from]!.name} put down ${M.countName(d.view.window!.tile, 1)}`}, ${left(d.view.wallCount)}`;

/** How much worse a choice has to be before it's worth talking about. */
const MATTERS = 0.4;

interface Weighed {
  /** Below zero: something you did well. */
  weight: number;
  at: number;
  moment: Moment;
}
function choices(decisions: readonly Decision[]): Weighed[] {
  return decisions.flatMap((d, at): Weighed[] => {
    const { view } = d;
    if (d.did.type === "DISCARD") {
      const { tile } = d.did;
      if (tile === M.JOKER || M.winningMatch(view)) return [];
      const list = M.rankDiscards(view, { care: 0 });
      const best = list[0];
      const mine = list.find((x) => x.tile === tile);
      if (!best || !mine || best.tile === tile || !best.value) return [];
      // Playing it safe is a choice of its own, not a slip.
      if (M.discardRisk(view, best.tile).amount - M.discardRisk(view, tile).amount > 0.08) return [];
      const loss = 1 - mine.value / best.value;
      const [a, b] = [nearest(without(view, tile)), nearest(without(view, best.tile))];
      if (loss < MATTERS || !b || (a && a.distance <= b.distance)) return [];
      const after = a ? `it left you ${toGo(a.distance)} at best` : "after it no hand could be finished any more";
      return [{ weight: loss, at, moment: { kind: "choice", title: `You let the ${M.tileName(tile)} go`, text: `Your tiles needed it: ${after}. If the ${M.tileName(best.tile)} had gone instead, ${b.hand.name} would have been ${toGo(b.distance)}.`, when: when(d), rack: view.rack, mark: tile, better: best.tile } }];
    }
    const advice = M.callAdvice(view);
    if (!advice) return [];
    const { tile } = view.window!;
    if (d.did.type === "SKIP") {
      if (M.winningMatch(view)) return [{ weight: 2, at, moment: { kind: "choice", title: "That was mah jongg", text: `With the ${M.tileName(tile)} your tiles were complete: ${M.winningMatch(view)!.hand.name}. Count your tiles each time somebody puts one down.`, when: when(d), rack: view.rack, mark: tile, theirs: true, better: null } }];
      if (!advice.worthIt || advice.action.type !== "CALL") return [];
      const [now, then] = [nearest(view), nearest(called(view, advice.action.tiles))];
      if (!now || !then || then.distance >= now.distance) return [];
      return [{ weight: 0.45, at, moment: { kind: "choice", title: `You didn't take the ${M.tileName(tile)}`, text: `With it, ${then.hand.name} would have been ${toGo(then.distance)}. You had been ${toGo(now.distance)}.`, when: when(d), rack: view.rack, mark: tile, theirs: true, better: null } }];
    }
    const [now, then] = [nearest(view), nearest(called(view, d.did.tiles))];
    if (advice.worthIt && now && then && then.distance < now.distance) return [{ weight: -0.5 - 1 / (1 + then.distance), at, moment: { kind: "good", title: `You took the ${M.tileName(tile)}`, text: `A good call: you were ${toGo(now.distance)}, and after it ${then.hand.name} was ${toGo(then.distance)}.`, when: when(d), rack: view.rack, mark: tile, theirs: true, better: null } }];
    if (!advice.worthIt && advice.givesUp.length && then && now && then.distance > now.distance) return [{ weight: 0.5, at, moment: { kind: "choice", title: `You called the ${M.tileName(tile)}`, text: `Groups on show must fit your hand. After this one ${listed(advice.givesUp.slice(0, 2).map((h) => h.name))} ${advice.givesUp.length > 1 ? "were" : "was"} no longer possible, and the nearest hand was ${toGo(then.distance)} instead of ${toGo(now.distance)}.`, when: when(d), rack: view.rack, mark: tile, theirs: true, better: null } }];
    return [];
  });
}

/** How it ended for you, and whether you could have known. */
function ending(lb: MahjonggLookBack, me: M.Seat, names: readonly string[], decisions: readonly Decision[], end: M.SeatView): Moment | null {
  const last = lb.events.find((e) => e.type === "HAND_OVER");
  if (last?.type !== "HAND_OVER") return null;
  const { win, kind } = last.result;
  const best = nearest(end);
  const close = best ? `You were ${best.distance === 1 ? "one tile" : `${words(best.distance)} tiles`} away from ${best.hand.name}: ${listed(best.missing.map((m) => M.countName(m.tile, m.count)))}.` : "Your tiles couldn't become a hand any more.";
  const base = { rack: end.rack, better: null, when: `At the end, ${left(end.wallCount)}` };
  if (win?.seat === me) return null;
  if (win && win.from === me) {
    const d = [...decisions].reverse().find((x) => x.did.type === "DISCARD");
    if (!d || d.did.type !== "DISCARD") return null;
    const risk = M.discardRisk(d.view, d.did.tile);
    const risky = risk.level === "medium" || risk.level === "high";
    const safer = risky ? M.rankDiscards(d.view, { care: 0 }).map((x) => ({ ...x, risk: M.discardRisk(d.view, x.tile) })).filter((x) => x.risk.level === "safe" || x.risk.level === "low").sort((a, b) => b.value - a.value)[0] : undefined;
    if (risky && safer) return { kind: "choice", title: `${names[win.seat]!} won with your ${M.tileName(win.tile)}`, text: `${risk.why} The ${M.tileName(safer.tile)} would have been safer.`, when: when(d), rack: d.view.rack, mark: d.did.tile, better: safer.tile };
    return { kind: "luck", title: `${names[win.seat]!} won with your ${M.tileName(win.tile)}`, text: `There was little to warn you. ${close}`, when: when(d), rack: d.view.rack, mark: d.did.tile, better: null };
  }
  const title = win ? (win.from < 0 ? `${names[win.seat]!} drew the winning tile` : `${names[win.seat]!} won with ${names[win.from]!}'s tile`) : kind === "WALL" ? "The wall ran out" : "The hand ended";
  return { ...base, kind: "luck", title, text: `${win ? "That part was luck." : kind === "WALL" ? "It happens often, to good players too." : ""} ${close}`.trim(), mark: null };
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
  // One good one belongs in it whenever there is one.
  const picked = [...poor.slice(0, good.length ? room - 1 : room), ...good].slice(0, room).sort((a, b) => a.at - b.at);
  return [...picked.map((x) => x.moment), ...(last ? [last] : [])].map((m) => ({ ...m, title: capital(m.title) }));
}
