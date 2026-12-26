import assert from "node:assert/strict";
import { MahjonggEngine as M, seatViewOf } from "@backbone/shared";
import { breaksGoal, goalOf } from "../../client/src/games/mahjongg/cardPaper.js";
import { firstTime } from "../../client/src/games/mahjongg/firsts.js";
import { groupsAndPair, howClose, LESSONS, LITTLE, littleAway, PASS_RACK, T } from "../../client/src/games/mahjongg/lessons.js";
import { ME, preparedGame, stateFrom, worthAsking } from "../../client/src/games/mahjongg/localRoom.js";
import { PRACTICE, question } from "../../client/src/games/mahjongg/practice.js";

const hand = (id: string) => M.getHand(M.STARTER_CARD, id)!;
const matches = (id: string, tiles: M.Tile[]) => !!M.findMatch(M.getCard(M.STARTER_CARD), tiles, [], id);
const step = (id: string, i: number) => LESSONS.find((l) => l.id === id)!.steps[i]!;

describe("mah jongg lessons", () => {
  it("can all be finished, and every step has a way on", () => {
    for (const l of LESSONS)
      for (const s of l.steps) {
        const where = `${l.id}: ${"say" in s ? s.say : s.kind}`;
        if ("hand" in s && s.hand) assert.ok(hand(s.hand), where);
        if ("say" in s) assert.ok(s.say.length <= 235, `${s.say.length} ${where}`);
        if (s.kind === "choose") assert.equal(s.options.filter((o) => o.right).length, 1, where);
        if (s.kind === "sort") assert.ok(s.items.every((i) => s.trays[i.tray]), where);
        if (s.kind === "pick") {
          // Try every set of tiles of that size: at least one works, and not all do.
          const sets = (from: number, n: number): number[][] => (n ? s.tiles.flatMap((_, i) => (i < from ? [] : sets(i + 1, n - 1).map((r) => [i, ...r]))) : [[]]);
          const good = sets(0, s.count).filter((x) => s.ok(x.map((i) => s.tiles[i]!)));
          assert.ok(good.length && good.length < sets(0, s.count).length, where);
        }
      }
  });

  it("only teaches what the rules say", () => {
    const win = step("win", 0);
    assert.ok(win.kind === "reveal" && matches(win.hand, win.tiles.flat()));
    // Reading a line: whether the shown tiles fit it is decided by the card itself.
    const row = step("line", 3);
    assert.ok(row.kind === "choose");
    for (const o of row.options) assert.equal(matches(row.hand!, o.tiles!.flat()), o.right);
    const fits = (id: string, groups: M.Tile[][]) => hand(id).ways.some((w) => groups.every((g) => w.groups.some((x) => x.tile === g[0] && x.count === g.length)));
    for (const i of [0, 1]) {
      const s = step("line", i);
      assert.ok(s.kind === "choose");
      for (const o of s.options) assert.equal(fits(s.hand!, o.tiles!), o.right, o.why);
    }
    const other = step("line", 2);
    assert.ok(other.kind === "choose");
    for (const o of other.options) assert.equal(fits(other.hand!, [T("2c 2c 2c"), T("6c 6c 6c"), ...o.tiles!]), o.right, o.why);
    assert.ok(hand("quiet-steps").concealed);
    assert.equal(hand("first-steps").note.includes("any 4 numbers in a row"), true);
    assert.deepEqual(M.CARDS.map((c) => c.hands.length), [14, 50], "the last lesson says so");
    assert.equal(M.copies(M.FLOWER), 8);
    assert.equal(M.copies(M.JOKER), 8);
  });

  it("the pass lesson agrees with the helper", () => {
    const s = M.createGame(["a", "b", "c", "d"], 1, { cardId: M.STARTER_CARD, hands: 1, safetyNet: true });
    const view: M.SeatView = { ...M.viewOf(s, 0), rack: PASS_RACK, asked: true, charlestonStep: 0 };
    const advice = new Map(M.tileAdvice(view).map((a) => [a.tile, a.verdict]));
    const sort = step("pass", 1);
    assert.ok(sort.kind === "sort");
    for (const i of sort.items) assert.notEqual(advice.get(i.tile), i.tray === 0 ? "let go" : "keep", `${M.tileName(i.tile)}: ${advice.get(i.tile)}`);
    const pick = step("pass", 2);
    const tip = M.suggestPass(view).action;
    assert.ok(pick.kind === "pick" && tip.type === "PASS" && pick.ok(tip.tiles), JSON.stringify(tip));
    assert.equal(M.bestHands(view, 1)[0]!.hand.id, "first-steps");
  });

  it("the little hand is fair, counts right, and ends soon for anybody who keeps what matches", () => {
    assert.ok(groupsAndPair(T("2b 2b 2b E E E 7d 7d J 5c 5c 5c R R")));
    assert.ok(groupsAndPair(T("2b 2b 2b 2b E E E 7d 7d 7d 5c 5c R R")) === null, "a pair of 5 crak isn't a group");
    assert.ok(groupsAndPair(T("2b 2b 2b E E E 7d 7d 7d 5c 5c 5c R J")) === null, "no joker in the pair");
    assert.equal(LITTLE.rack.length, 13);
    const box = M.countTiles([...LITTLE.rack, ...LITTLE.wall]);
    box.forEach((n, t) => assert.ok(n <= M.copies(t), M.tileName(t)));
    let rack = [...LITTLE.rack];
    let turns = 0;
    for (const t of LITTLE.wall) {
      turns++;
      const all = [...rack, t];
      if (groupsAndPair(all)) break;
      rack = all.map((_, i) => all.filter((_, j) => j !== i)).sort((a, b) => littleAway(a) - littleAway(b))[0]!;
      assert.ok(littleAway(rack) >= 1);
    }
    assert.ok(groupsAndPair([...rack, LITTLE.wall[turns - 1]!]), "won");
    assert.ok(turns >= 5 && turns <= 12, `${turns} turns`);
  });

  it("the first real hand: following the coach wins, with a call and a joker swap on the way, and every new thing is explained", () => {
    let s = preparedGame("You");
    const did = new Set<string>();
    const told = new Set<string>();
    for (let i = 0; i < 2000 && s.phase !== "HAND_OVER"; i++) {
      if (M.canSettle(s)) {
        s = M.settle(s);
        continue;
      }
      const seat = M.waitingFor(s)[0]!;
      const view = M.viewOf(s, seat);
      // The local table shows exactly what the player may see, no more.
      const state = { ...stateFrom(s, 34, i + 1), config: s.options };
      assert.deepEqual(seatViewOf(state as any, ME), M.viewOf(s, 0));
      assert.ok([...(state.seats as any)].slice(1).every((x: any) => x.mine === ""));
      const action = seat ? M.botAction(s, seat, "easy") : M.suggest(view)!.action;
      if (!seat) {
        did.add(action.type);
        const first = firstTime(view, !M.whyNot(view, { type: "MAHJONGG" }), (id) => told.has(id));
        if (view.phase === "CALL" && action.type !== "SKIP") assert.ok(worthAsking(view), "a tile the coach would take is always asked about");
        if (first) told.add(first.id);
      }
      const r = M.act(s, seat, action);
      assert.ok(r.ok);
      s = r.state;
    }
    assert.equal(s.result?.win?.seat, 0);
    for (const a of ["PASS", "VOTE", "COURTESY", "DRAW", "DISCARD", "CALL", "EXCHANGE", "MAHJONGG"]) assert.ok(did.has(a), a);
    for (const t of ["pass", "blind", "vote", "courtesy", "draw", "down", "call", "called", "swap", "dots"]) assert.ok(told.has(t), t);
  });

  it("the lesson about taking a tile agrees with the rules", () => {
    const s0 = M.createGame(["a", "b", "c", "d"], 1, { cardId: M.FULL_CARD, hands: 1, safetyNet: true });
    const base = M.viewOf(s0, 0);
    const lesson = LESSONS.find((l) => l.id === "call")!;
    for (const i of [1, 2]) {
      const st = lesson.steps[i]!;
      assert.ok(st.kind === "choose");
      for (const o of st.options) {
        const tiles = o.tiles!.flat();
        const rack = [...tiles, ...T("N E W S 9b 9c 1b 2c 7c 8b 6c").slice(0, 13 - tiles.length)];
        const view: M.SeatView = { ...base, phase: "CALL", rack, window: { from: 1, tile: T("4d")[0]!, waits: [] }, asked: true, passes: [], discards: [{ seat: 1, tile: T("4d")[0]!, calledBy: -1 }] };
        assert.equal(M.callOptions(view).length > 0, o.right, o.why);
      }
    }
    const swap = lesson.steps.at(-1)!;
    assert.ok(swap.kind === "choose");
    for (const o of swap.options) {
      const seats = base.seats.map((x, i) => (i === 3 ? { ...x, exposures: [{ tile: o.tiles![0]![0]!, tiles: o.tiles![0]!, from: 0 }] } : x));
      const view: M.SeatView = { ...base, phase: "TURN", turn: { seat: 0, via: "DRAW", gotJokers: 0 }, rack: T("2b N E W S 9b 9c 1b 3c 7c 8b 6c 5d 5c"), seats };
      assert.equal(M.exchangeOptions(view).length > 0, o.right);
    }
    // And the points: 25 for a tile somebody put down, and for one from the wall.
    assert.deepEqual(M.payments({ seat: 0, points: 25, from: 3, jokerless: false }), [100, -25, -25, -50]);
    assert.deepEqual(M.payments({ seat: 0, points: 25, from: -1, jokerless: false }), [150, -50, -50, -50]);
  });

  it("names your goal, asks before a pair is broken, and says afterwards how close it was", () => {
    const s = M.createGame(["a", "b", "c", "d"], 1, { cardId: M.STARTER_CARD, hands: 1, safetyNet: true });
    s.phase = "TURN";
    s.turn = { ...s.turn, seat: 0 };
    s.seats[0]!.rack = T("3b 3b 3b 4b 4b 4b 5b 5b 5b 6b 6b F F 9d");
    const view = M.viewOf(s, 0);
    assert.deepEqual([goalOf(view)!.name, goalOf(view)!.away], ["First Steps", 1]);
    assert.equal(breaksGoal(view, M.FLOWER), "First Steps");
    assert.equal(breaksGoal(view, T("9d")[0]!), null);
    assert.equal(breaksGoal(view, T("6b")[0]!), null, "a joker could stand in for that one");
    s.seats[0]!.rack = T("3b 3b 3b 4b 4b 4b 5b 5b 5b 6b 6b 6b F");
    assert.equal(howClose(s), "You were one tile away from First Steps: you still needed a flower (for a pair or a single, so no joker).");
  });

  it("practice: the answers are the engine's", () => {
    for (const p of PRACTICE) {
      const dice = { rng: 4242 };
      const rights = new Set<string>();
      const n = p.id === "keep" || p.id === "call" ? 14 : 120;
      for (let i = 0; i < n; i++) {
        const q = question(p.id, dice);
        assert.equal(q.options.filter((o) => o.right).length, 1, JSON.stringify(q));
        rights.add(q.options.find((o) => o.right)!.label ?? "tile");
        for (const o of q.options) assert.ok(o.why.length > 10 && o.why.length < 260, o.why);
        if (p.id === "missing") {
          assert.ok(q.options.length >= 3, "enough to choose from");
          for (const o of q.options) assert.equal(matches(q.line!.hand.id, [...q.rack!, o.tiles![0]![0]!]), o.right);
        }
        if (p.id === "joker") {
          // Put a joker into a real way of making the hand, in that very place.
          const { hand: h, group } = q.line!;
          const text = h.printed[0]![group]!.map((x) => x.text).join("");
          const start = h.printed[0]!.slice(0, group).reduce((k, g) => k + g.map((x) => x.text).join("").length, 0);
          const tiles = h.ways[0]!.groups.flatMap((g) => Array<M.Tile>(g.count).fill(g.tile));
          tiles[start] = M.JOKER;
          assert.equal(matches(h.id, tiles), q.options[0]!.right, `${h.name} ${text}`);
        }
      }
      if (p.id !== "missing") assert.equal(rights.size, 2, `${p.id}: both answers come up`);
    }
  });
});
