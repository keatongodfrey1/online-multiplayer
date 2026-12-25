/**
 * Plays thousands of mah jongg hands and reports how the cards and the computer players do.
 *
 *   npx tsx scripts/mahjongg-sim.mts <card> <hands> <seat0,seat1,seat2,seat3> [firstSeed]
 *
 * Players: easy, medium, hard (the game's computer players), and two stand-ins for a person:
 *   novice   somebody new: goes for the hand it has most tiles for, sticks with it, ignores
 *            what has been discarded, and overlooks 3 calls in 10
 *   learner  the same person, but does what the helper says 9 times in 10
 * Prints one line of JSON.
 */
import * as M from "../shared/src/games/mahjongg/engine/index.js";

type Kind = M.BotLevel | "novice" | "learner";
const [cardId = "lantern", hands = "200", who = "medium,medium,medium,medium", first = "1"] = process.argv.slice(2);
const kinds = who.split(",") as Kind[];
/** TUNE='{"callable":9}' tries other numbers for every medium and hard player; TUNE_SEATS=0,2 only for those seats. */
const tune = JSON.parse(process.env.TUNE ?? "{}") as Partial<typeof M.TUNING>;
const tuned = (process.env.TUNE_SEATS ?? "0,1,2,3").split(",").map(Number);
const usual = { ...M.TUNING };

function novice(view: M.SeatView, rng: { rng: number }): M.Action {
  const luck = () => M.rand(rng);
  const pick = <T,>(list: T[]) => list[Math.floor(luck() * list.length)]!;
  if (view.phase === "VOTE") return { type: "VOTE", again: true };
  if (view.phase === "HAND_OVER") return { type: "READY" };
  if (view.phase === "DRAW") return { type: "DRAW" };
  if (view.phase === "COURTESY") return { type: "COURTESY", tiles: [] };
  if (M.winningMatch(view)) return { type: "MAHJONGG" };
  const counts = M.countTiles(view.rack);
  let goal: M.Need | null = null;
  let near = 99;
  for (const n of M.openNeeds(M.getCard(view.options.cardId), view.seats[view.seat]!.exposures)) {
    const d = M.distance(n, counts) - n.hand.points / 1000;
    if (d < near) [near, goal] = [d, n];
  }
  const wants = (t: M.Tile) => (goal ? goal.groups.reduce((n, g) => n + (g.tile === t ? g.count : 0), 0) : 0);
  const spare: M.Tile[] = [];
  const left = new Map<M.Tile, number>();
  for (const t of view.rack) {
    if (t === M.JOKER) continue;
    const w = left.get(t) ?? wants(t);
    if (w <= 0) spare.push(t);
    left.set(t, w - 1);
  }
  const rest = view.rack.filter((t) => t !== M.JOKER);
  if (view.phase === "CHARLESTON") {
    const pass: M.Tile[] = [];
    while (pass.length < 3 && spare.length) pass.push(...spare.splice(Math.floor(luck() * spare.length), 1));
    while (pass.length < 3) pass.push(pick(M.without(rest, pass)!));
    return { type: "PASS", tiles: pass };
  }
  if (view.phase === "CALL") {
    const group = goal?.groups.find((g) => g.tile === view.window!.tile && g.count >= 3);
    const call = M.callOptions(view).find((o) => o.length + 1 === group?.count);
    return call && !goal!.hand.concealed && luck() < 0.7 ? { type: "CALL", tiles: call } : { type: "SKIP" };
  }
  const swap = M.exchangeOptions(view)[0];
  if (swap && luck() < 0.5) return swap;
  return { type: "DISCARD", tile: spare.length ? pick(spare) : rest.length ? pick(rest) : M.JOKER };
}

const out = {
  card: cardId, players: kinds, hands: 0, walls: 0, wins: {} as Record<string, number>, winsBySeat: [0, 0, 0, 0], points: [0, 0, 0, 0],
  selfPicked: 0, jokerless: 0, exposedWins: 0, turns: [] as number[], calls: 0, exchanges: 0, asked: [0, 0, 0, 0], second: 0, startDistance: [] as number[], endDistance: [] as number[],
};
for (let i = 0; i < Number(hands); i++) {
  const s = M.createGame(["A", "B", "C", "D"], Number(first) + i, { cardId, hands: 1, safetyNet: true });
  const rng = { rng: (Number(first) + i) * 2654435761 >>> 0 };
  let discards = 0;
  let measured = false;
  const note = () => {
    for (const e of s.events) {
      if (e.type === "DISCARDED") discards++;
      if (e.type === "CALLED") out.calls++;
      if (e.type === "EXCHANGED") out.exchanges++;
      if (e.type === "VOTED" && e.again) out.second++;
    }
  };
  while (s.phase !== "HAND_OVER") {
    if (M.canSettle(s)) {
      M.settleInPlace(s);
      note();
      continue;
    }
    if (s.phase === "TURN" && !measured) {
      measured = true;
      for (const p of s.seats) out.startDistance.push(M.closest(M.openNeeds(M.getCard(cardId), []), M.countTiles(p.rack)));
    }
    for (const seat of M.waitingFor(s)) {
      if (!M.isAsked(s, seat)) continue;
      const kind = kinds[seat]!;
      const view = M.viewOf(s, seat);
      if (s.phase === "CALL") out.asked[seat]!++;
      Object.assign(M.TUNING, usual, tuned.includes(seat) ? tune : {});
      const action =
        kind === "novice" ? novice(view, rng)
        : kind === "learner" ? (M.rand(rng) < 0.9 ? M.suggest(view)!.action : novice(view, rng))
        : M.botAction(s, seat, kind);
      const refused = M.actInPlace(s, seat, action);
      if (refused) throw new Error(`${kind} tried ${JSON.stringify(action)} in ${s.phase}: ${refused.text}`);
      note();
    }
  }
  out.hands++;
  out.turns.push(discards);
  const win = s.result!.win;
  s.seats.forEach((p, x) => (out.points[x]! += p.score));
  if (!win) {
    out.walls++;
    for (const p of s.seats) out.endDistance.push(M.closest(M.openNeeds(M.getCard(cardId), p.exposures), M.countTiles(p.rack)));
  }
  else {
    out.wins[win.handId] = (out.wins[win.handId] ?? 0) + 1;
    out.winsBySeat[win.seat]!++;
    if (win.selfPicked) out.selfPicked++;
    if (win.jokerless) out.jokerless++;
    if (s.seats[win.seat]!.exposures.length) out.exposedWins++;
  }
}
const mean = (a: number[]) => (a.length ? +(a.reduce((x, y) => x + y, 0) / a.length).toFixed(2) : 0);
const sorted = [...out.turns].sort((a, b) => a - b);
console.log(JSON.stringify({
  ...out,
  turns: { mean: mean(out.turns), p10: sorted[Math.floor(sorted.length * 0.1)], median: sorted[Math.floor(sorted.length / 2)], p90: sorted[Math.floor(sorted.length * 0.9)] },
  startDistance: mean(out.startDistance), endDistance: mean(out.endDistance),
}));
