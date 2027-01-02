import assert from "node:assert/strict";
import { MahjonggEngine as M, type MahjonggLookBack } from "@backbone/shared";
import { album, emptyAlbum, keepWin, parseAlbum, today } from "../../client/src/games/mahjongg/keepsakes.js";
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
      if (list.some((m) => m.kind === "good")) assert.equal(list[0]!.kind, "good", "what went well comes first");
      for (const m of list) {
        seen.add(m.kind);
        assert.ok(m.text.length <= 260 && m.title.length <= 60, `${m.text.length} ${m.text}`);
        assert.ok(!/undefined|NaN|\.\./.test(m.title + m.text + m.when), m.text);
        if (m.better !== null) assert.ok(m.rack.includes(m.better) && m.better !== m.mark);
        if (m.kind === "luck" || m.kind === "end") assert.equal(m.better, null);
        if (m.kind === "luck" && m.hand) assert.ok(m.hand.distance <= 3, "luck only when you were close");
        if (m.mark !== null) assert.ok(m.rack.includes(m.mark));
        if (m.kind === "choice" && m.mark !== null && m.better !== null && m.hand) assert.ok(!m.hand.groups.some((g) => !g.exposed && g.tile === m.better) || m.text.indexOf("no place") < 0, "what is said about the other tile holds");
        assert.equal([...m.rack, ...m.shown.flat()].length >= 13, true, "all of your tiles are there");
        const wants = m.text.match(/wants (\w+)/);
        if (wants && m.hand) assert.equal(M.NUMBER_WORDS.indexOf(wants[1]!), m.hand.groups.reduce((n, g) => n + (g.tile === m.mark && !g.exposed ? g.count : 0), 0));
      }
    }
    assert.deepEqual([...seen].sort(), ["choice", "end", "good", "luck"]);
  });
});

describe("mah jongg album", () => {
  const win = (hand: string, more: Partial<M.Win> = {}): M.Win => {
    const h = M.getHand(M.STARTER_CARD, hand)!;
    return { seat: 0, handId: h.id, handName: h.name, groups: h.ways[0]!.groups.map((g, i) => ({ ...g, jokers: i ? 0 : 1 })), points: h.points, selfPicked: true, byExchange: false, jokerless: false, forgotJokerless: false, from: -1, tile: 3, ...more };
  };
  const ours = { id: M.STARTER_CARD, name: "The First Light Card", secret: false };

  it("keeps each hand once, counts, and never counts the same win twice", () => {
    emptyAlbum();
    assert.equal(keepWin(win("first-steps"), ours, "a", "2026-12-26"), true);
    assert.equal(keepWin(win("first-steps"), ours, "a", "2026-12-26"), false, "a refresh");
    assert.equal(keepWin(win("first-steps", { jokerless: true }), ours, "b", "2027-01-02"), false);
    assert.equal(keepWin(win("triplets"), ours, "c", "2027-01-03"), true);
    const [last, first] = album().hands;
    assert.deepEqual([last!.hand, first!.hand, first!.wins, first!.jokerless, first!.first, first!.last], ["triplets", "first-steps", 2, 1, "2026-12-26", "2027-01-02"]);
    assert.equal(first!.tiles.flat().length, 14);
    assert.equal(first!.tiles.flat().filter((t) => t === M.JOKER).length, 1);
    assert.match(today(), /^\d{4}-\d\d-\d\d$/);
    assert.deepEqual(parseAlbum(JSON.stringify(album())), album(), "comes back as it was");
    emptyAlbum();
    assert.equal(album().hands.length, 0);
  });

  it("a League win keeps only where the line stands", () => {
    emptyAlbum();
    keepWin(win("first-steps", { handId: "1-3", handName: "Rows, line 3" }), { id: "made-up", name: "Made-up card 2030", secret: true }, "x", "2030-05-01");
    const text = JSON.stringify(album().hands);
    assert.ok(text.includes("Rows, line 3") && text.includes('"tiles":[]'));
    // And tiles somebody writes into the storage for such a card are thrown away.
    assert.deepEqual(parseAlbum(text.replace('"tiles":[]', '"tiles":[[1,1]]').replace(/^/, '{"hands":').concat("}")).hands[0]!.tiles, []);
    emptyAlbum();
  });

  it("nonsense in the storage gives an empty album, not an error", () => {
    for (const raw of [null, "", "{", "5", "null", "[]", '{"hands":5}', '{"hands":[null,5,{"card":1}]}', '{"hands":[{"card":"first-light","hand":"nope","name":"x","wins":1}]}', '{"hands":[{"card":"first-light","hand":"first-steps","name":"x","wins":-3}]}']) assert.deepEqual(parseAlbum(raw).hands, [], String(raw));
    const odd = parseAlbum('{"hands":[{"card":"first-light","hand":"first-steps","name":"<b>","wins":2,"tiles":[[99]],"last":"soon"}]}').hands[0]!;
    assert.deepEqual([odd.tiles, odd.last, odd.wins], [[], "", 2]);
  });
});
