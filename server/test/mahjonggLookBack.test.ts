import assert from "node:assert/strict";
import { MahjonggEngine as M, type MahjonggLookBack } from "@backbone/shared";
import { type Decision, isWhole, moments, replay } from "../../client/src/games/mahjongg/lookback.js";

const NAMES = ["Ann", "Junie", "Mae", "Otis"];
/** Play a hand and keep Ann's record of it the way the room does. */
function play(seed: number, cardId: string, sloppy: number): { lb: MahjonggLookBack; real: { view: M.SeatView; did: M.Action }[]; end: M.GameState } {
  let s = M.createGame(NAMES, seed, { cardId, hands: 1, safetyNet: true });
  const dice = { rng: seed * 31 + 7 };
  const lb: MahjonggLookBack = { hand: 1, dealt: [...s.seats[0]!.rack], draws: [], passes: [], events: [...s.events] };
  const real: { view: M.SeatView; did: M.Action }[] = [];
  const keep = () => {
    for (const e of s.events) if (e.type === "DREW" && e.seat === 0) lb.draws.push(s.seats[0]!.rack.at(-1)!);
    lb.events.push(...structuredClone(s.events));
  };
  for (let i = 0; i < 3000 && s.phase !== "HAND_OVER"; i++) {
    if (M.canSettle(s)) {
      s = M.settle(s);
      keep();
      continue;
    }
    const seat = M.waitingFor(s)[0]!;
    const view = M.viewOf(s, seat);
    let a = M.botAction(s, seat, "medium");
    if (seat === 0 && M.rand(dice) < sloppy) {
      if (a.type === "DISCARD") a = { type: "DISCARD", tile: view.rack[M.randInt(dice, view.rack.length)]! };
      if (a.type === "CALL" || a.type === "MAHJONGG") a = view.phase === "CALL" ? { type: "SKIP" } : a;
    }
    if (seat === 0 && a.type === "DISCARD") real.push({ view: structuredClone(view), did: a });
    let r = M.act(s, seat, a);
    assert.ok(r.ok);
    s = r.state;
    keep();
    // Now and then a slip: taken back, and put down again.
    if (a.type === "DISCARD" && seat === 0 && M.rand(dice) < 0.15) {
      r = M.act(s, 0, { type: "TAKE_BACK" });
      if (r.ok) {
        s = r.state;
        keep();
        real.pop();
      }
    }
    if (s.phase === "TURN" && s.turn.via === "CALL" && M.rand(dice) < 0.1) {
      r = M.act(s, s.turn.seat, { type: "UNCALL" });
      if (r.ok) {
        s = r.state;
        keep();
      }
    }
  }
  lb.passes = s.seats[0]!.passes;
  return { lb, real, end: s };
}
const sorted = (t: readonly number[]) => [...t].sort((a, b) => a - b);

describe("mah jongg look back", () => {
  it("replays every choice with exactly what you could see then", () => {
    let n = 0;
    for (let seed = 1; seed <= 40; seed++) {
      const { lb, real, end } = play(seed, seed % 2 ? M.STARTER_CARD : M.FULL_CARD, 0.2);
      const { decisions, end: last } = replay(lb, 0, NAMES, end.options);
      const mine = decisions.filter((d): d is Decision & { did: { type: "DISCARD"; tile: number } } => d.did.type === "DISCARD");
      assert.equal(mine.length, real.length, `seed ${seed}`);
      mine.forEach((d, i) => {
        n++;
        const v = real[i]!.view;
        assert.deepEqual(d.did, real[i]!.did);
        assert.deepEqual([sorted(d.view.rack), d.view.wallCount, d.view.discards, d.view.turn.seat], [sorted(v.rack), v.wallCount, v.discards, v.turn.seat]);
        assert.deepEqual(d.view.seats.map((x) => [x.exposures, x.count]), v.seats.map((x) => [x.exposures, x.count]));
      });
      if (end.result?.win?.seat !== 0) assert.deepEqual(sorted(last.rack), sorted(end.seats[0]!.rack));
    }
    assert.ok(n > 300);
  });

  it("knows when a hand's story isn't whole", () => {
    const { lb } = play(3, M.STARTER_CARD, 0);
    assert.ok(isWhole(lb));
    // Saved in the middle and continued: the room starts its record anew.
    assert.ok(!isWhole({ ...lb, dealt: [], draws: lb.draws.slice(-2), events: lb.events.slice(60) }));
  });

  it("tells at most three moments, in words that fit, and never blames luck on you", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed <= 60; seed++) {
      const { lb, end } = play(seed, seed % 2 ? M.STARTER_CARD : M.FULL_CARD, seed % 3 ? 0.35 : 0);
      const list = moments(lb, 0, NAMES, end.options);
      assert.ok(list.length <= 3);
      const win = end.result?.win;
      if (win?.seat !== 0) assert.ok(list.length >= 1, "there's always how it ended");
      for (const m of list) {
        seen.add(m.kind);
        assert.ok(m.text.length <= 260 && m.title.length <= 60, `${m.text.length} ${m.text}`);
        assert.ok(!/undefined|NaN|\.\./.test(m.title + m.text + m.when), m.text);
        if (m.better !== null) assert.ok(m.rack.includes(m.better) && m.better !== m.mark);
        if (m.kind === "luck") assert.equal(m.better, null);
        if (m.mark !== null && !m.theirs) assert.ok(m.rack.includes(m.mark));
      }
    }
    assert.deepEqual([...seen].sort(), ["choice", "good", "luck"]);
  });
});
