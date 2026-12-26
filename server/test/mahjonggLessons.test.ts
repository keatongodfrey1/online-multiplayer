import assert from "node:assert/strict";
import { MahjonggEngine as M, seatViewOf } from "@backbone/shared";
import { afterCall, aimed, callFor, choices, goalOf, handsFor, rated, setsBack, spares, switchTo, usedUp } from "../../client/src/games/mahjongg/aim.js";
import { adviceFrom, question as asks, switchAsk } from "../../client/src/games/mahjongg/coach.js";
import { lendPins, parsePrefs, pinsOn, setAim } from "../../client/src/games/mahjongg/prefs.js";
import { firstTime } from "../../client/src/games/mahjongg/firsts.js";
import { CHOOSE_RACKS, groupsAndPair, howClose, LESSONS, LITTLE, littleAway, PASS_RACK, T } from "../../client/src/games/mahjongg/lessons.js";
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

  it("the first real hand: whichever of the two best hands you aim for, the coach leads to a win and never contradicts the number on the table", () => {
    for (const which of [0, 1]) {
      let s = preparedGame("You");
      lendPins(true);
      const did = new Set<string>();
      const told = new Set<string>();
      let aim = "";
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
        let action = seat ? M.botAction(s, seat, "easy") : M.suggest(view)!.action;
        if (!seat) {
          const win = !M.whyNot(view, { type: "MAHJONGG" });
          if (!aim && ["DRAW", "TURN", "CALL"].includes(view.phase)) {
            const two = choices(view);
            assert.deepEqual(two.slice(0, 2).map((c) => [c.hand.hand.name, c.hand.distance]), [["First Steps", 5], ["The Handoff", 5]], "a real choice");
            aim = two[which]!.hand.hand.id;
            setAim(M.STARTER_CARD, aim);
          }
          const goal = goalOf(view)!;
          if (aim) assert.equal(goal.hand.hand.id, aim, "the coach stays with your hand");
          const advice = adviceFrom(view, M.help(view), win, M.callOptions(view))!;
          if (!win) action = aimed(view, { action, why: "" }).action;
          if (view.phase === "CALL" && !win) {
            const c = callFor(view, M.callOptions(view));
            if (c) {
              action = c.call ? { type: "CALL", tiles: c.tiles } : { type: "SKIP" };
              assert.equal(advice.show, c.show);
              if (c.call) assert.ok(goalOf(afterCall(view, c.tiles))!.away < goal.away, "closer means closer");
            }
            if (action.type === "CALL") assert.ok(worthAsking(view), "a tile the coach would take is always asked about");
          }
          if (action.type === "DISCARD") assert.ok(spares(goal.hand, view.rack).includes(action.tile), "never a tile your hand needs");
          did.add(action.type);
          const first = firstTime(view, win, (id) => told.has(id));
          if (first) told.add(first.id);
        }
        const r = M.act(s, seat, action);
        assert.ok(r.ok);
        s = r.state;
      }
      lendPins(false);
      assert.deepEqual([s.result?.win?.seat, s.result?.win?.handId], [0, aim]);
      for (const a of ["PASS", "VOTE", "COURTESY", "DRAW", "DISCARD", "CALL", "EXCHANGE", "MAHJONGG"]) assert.ok(did.has(a), a);
      if (!which) for (const t of ["pass", "blind", "vote", "courtesy", "grid", "draw", "down", "call", "called", "swap", "dots"]) assert.ok(told.has(t), t);
    }
    assert.deepEqual([...pinsOn(M.STARTER_CARD)], [], "the lesson's pin ends with the lesson");
  });

  const at = (rack: string, more: Partial<M.SeatView> = {}): M.SeatView => {
    const s = M.createGame(["You", "Junie", "Mae", "Otis"], 1, { cardId: M.STARTER_CARD, hands: 1, safetyNet: true });
    return { ...M.viewOf(s, 0), phase: "TURN", turn: { seat: 0, via: "DRAW", gotJokers: 0 }, asked: true, passes: [], rack: T(rack), ...more };
  };
  const calling = (rack: string, tile: string): M.SeatView => {
    const t = T(tile)[0]!;
    return at(rack, { phase: "CALL", window: { from: 3, tile: t, waits: [] }, discards: [{ seat: 3, tile: t, calledBy: -1 }] });
  };

  it("a called group is never said to be for a hidden hand", () => {
    // Three 4 dots belong to First Steps and to Quiet Steps, but calling them ends Quiet Steps.
    const view = calling("F F 4d 4d 5d 5d 5d 6d 6d O O 7d N", "4d");
    assert.ok(rated(view).slice(0, 3).some((o) => o.hand.id === "quiet-steps"));
    assert.deepEqual(handsFor(view, T("4d 4d")), ["First Steps"]);
    let n = 0;
    for (let seed = 1; seed < 60; seed++) {
      let s = M.createGame(["a", "b", "c", "d"], seed, { cardId: M.STARTER_CARD, hands: 1, safetyNet: true });
      for (let i = 0; i < 200 && s.phase !== "HAND_OVER"; i++) {
        if (M.canSettle(s)) {
          s = M.settle(s);
          continue;
        }
        const seat = M.waitingFor(s)[0]!;
        const v = M.viewOf(s, seat);
        if (v.phase === "CALL" && v.window!.from !== seat)
          for (const tiles of M.callOptions(v)) for (const name of handsFor(v, tiles)) {
            n++;
            assert.ok(!M.getCard(M.STARTER_CARD).hands.find((h) => h.name === name)!.concealed);
          }
        const r = M.act(s, seat, M.botAction(s, seat, "easy"));
        assert.ok(r.ok);
        s = r.state;
      }
    }
    assert.ok(n > 20);
  });

  it("asks to switch when another hand is clearly better, or yours can't be made any more, and only then", () => {
    lendPins(true);
    const view = at("F F 3b 3b 3b 4b 4b 4b 5b 5b 6b 9d N 2c");
    assert.equal(switchTo(view), null, "nothing chosen yet");
    setAim(M.STARTER_CARD, "first-steps");
    assert.equal(switchTo(view), null);
    setAim(M.STARTER_CARD, "tea-for-three");
    assert.match(switchAsk(view)!.ask, /^Switch to First Steps\? It's only three to go, and Tea for Three is still \w+\.$/);
    assert.equal(switchAsk(view)!.to, "first-steps");
    assert.match(asks(view, false, goalOf(view)), /^Tea for Three: /, "until you switch, everything is about your hand");
    // A group on show ends every hidden hand.
    setAim(M.STARTER_CARD, "seven-pairs");
    const open = { ...view, rack: T("F F 4b 4b 4b 5b 5b 6b 9d N 2c"), seats: view.seats.map((x, i) => (i ? x : { ...x, exposures: [{ tile: T("3b")[0]!, tiles: T("3b 3b 3b"), from: 1 }] })) };
    assert.match(switchAsk(open)!.ask, /^Seven Pairs can't be finished any more\. Aim for First Steps now\?/);
    lendPins(false);
  });

  it("the lesson about choosing says what the helper says", () => {
    const lesson = LESSONS.find((l) => l.id === "choose")!;
    const first = M.bestHands({ ...at(""), rack: CHOOSE_RACKS[0]! }, 99);
    const away = (list: M.HandOption[], id: string) => list.find((o) => o.hand.id === id)!.distance;
    assert.deepEqual([first[0]!.hand.id, away(first, "leapfrog"), away(first, "first-steps")], ["leapfrog", 5, 9]);
    const second = M.bestHands({ ...at(""), rack: CHOOSE_RACKS[1]! }, 99);
    assert.deepEqual([second[0]!.hand.id, away(second, "first-steps"), away(second, "quiet-steps")], ["first-steps", 4, 3]);
    for (const [i, list] of [[1, first], [2, second]] as const) {
      const st = lesson.steps[i]!;
      assert.ok(st.kind === "choose" && st.options.find((o) => o.right)!.line === list[0]!.hand.id);
    }
    assert.ok(LESSONS.indexOf(lesson) === LESSONS.findIndex((l) => l.id === "hand") - 1, "right before the first real hand");
  });

  it("two people wanting one tile: the lesson's answers are the engine's", () => {
    // Otis (3) puts down; Junie (1) and Mae (2) want it.
    const s = M.createGame(["You", "Junie", "Mae", "Otis"], 1, { cardId: M.STARTER_CARD, hands: 1, safetyNet: true });
    const t = T("4b")[0]!;
    const table = (mae: string): M.GameState => ({
      ...s, phase: "CALL", turn: { ...s.turn, seat: 3 }, discards: [{ seat: 3, tile: t, calledBy: -1 }], window: { from: 3, tile: t, asked: [0, 1, 2], answers: [null, null, null, null], waits: [false, false, false, false], drawNext: false, undone: false },
      seats: s.seats.map((x, i) => ({ ...x, exposures: [], rack: i === 1 ? T("4b 4b F F 3b 3b 5b 5b 6b 9d N 2c 1c") : i === 2 ? T(mae) : x.rack })),
    });
    const by = (g: M.GameState, maeSays: M.Action): number => {
      let now = g;
      const answers: [number, M.Action][] = [[0, { type: "SKIP" }], [2, maeSays], [1, { type: "CALL", tiles: [t, t] }]];
      for (const [seat, a] of answers) {
        const r = M.act(now, seat, a);
        assert.ok(r.ok, JSON.stringify(r));
        now = r.state;
      }
      if (M.canSettle(now)) now = M.settle(now);
      return now.result?.win?.seat ?? now.turn.seat;
    };
    assert.equal(by(table("4b J F F 3b 3b 5b 5b 6b 9d N 2c 1c"), { type: "CALL", tiles: [t, M.JOKER] }), 1, "Junie comes sooner");
    assert.equal(by(table("4b J F F 3b 3b 3b 5b 5b 5b 6b 6b 6b"), { type: "MAHJONGG" }), 2, "mah jongg goes first");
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
    // "Matching dragon" in the lesson before the last letter of a line.
    const dragon = step("line", 4);
    assert.ok(dragon.kind === "choose");
    for (const o of dragon.options) assert.equal(hand("quiet-steps").ways.some((w) => w.groups.some((g) => g.tile === T("4c")[0]) && w.groups.some((g) => g.tile === o.tiles![0]![0])), o.right, o.why);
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
    // Before you've chosen, only the lessons ask; then any table with a coach does.
    assert.equal(setsBack(view, M.FLOWER), null);
    assert.match(setsBack(view, M.FLOWER, true)!, /^First Steps needs your flower\. Without it, you'd be two to go instead of one\. No joker can stand in/);
    assert.equal(setsBack(view, T("9d")[0]!, true), null);
    lendPins(true);
    setAim(M.STARTER_CARD, "first-steps");
    assert.match(setsBack(view, T("6b")[0]!)!, /two to go instead of one\. You may still/, "a joker could stand in for that one");
    lendPins(false);
    s.seats[0]!.rack = T("3b 3b 3b 4b 4b 4b 5b 5b 5b 6b 6b 6b F");
    assert.equal(howClose(s), "You were one tile away from First Steps: you still needed a flower (for a pair or a single, so no joker).");
  });

  it("says why this spare tile goes first, with reasons that hold", () => {
    const seen = new Set<string>();
    for (let seed = 1; seed < 40; seed++) {
      let s = M.createGame(["a", "b", "c", "d"], seed, { cardId: seed % 2 ? M.STARTER_CARD : M.FULL_CARD, hands: 1, safetyNet: true });
      for (let i = 0; i < 260 && s.phase !== "HAND_OVER"; i++) {
        if (M.canSettle(s)) {
          s = M.settle(s);
          continue;
        }
        const seat = M.waitingFor(s)[0]!;
        const v = M.viewOf(s, seat);
        let action = M.botAction(s, seat, "medium");
        if (action.type === "PASS" || (action.type === "DISCARD" && i % 5 === 0)) {
          const a = aimed(v, { action, why: "" });
          assert.equal(M.whyNot(v, a.action), null);
          assert.ok(a.why.length < 235, `${a.why.length} ${a.why}`);
          if (a.action.type === "PASS") assert.ok(!M.getCard(v.options.cardId).hands.some((h) => a.why.includes(h.name)), "no hand by name before one is chosen");
          const out = a.why.match(/(\w+) are out already/);
          if (out && a.action.type === "DISCARD") assert.equal(v.discards.filter((d) => d.tile === (a.action as { tile: number }).tile && d.calledBy < 0).length, M.NUMBER_WORDS.indexOf(out[1]!.toLowerCase()));
          const could = a.why.match(/Neither does (.+?), which could still use your (.+?)\./);
          if (could && a.action.type === "DISCARD") {
            const o = rated(v).find((x) => x.hand.name === could[1])!;
            assert.ok(!spares(o, v.rack).some((t) => M.tileName(t) === could[2]) && spares(o, v.rack).includes(a.action.tile));
          }
          for (const [k, re] of Object.entries({ could: /Neither does/, out: /out already/, safer: /could help/, together: /belong together/, none: /None of your other/ })) if (re.test(a.why)) seen.add(k);
          action = a.action;
        }
        const r = M.act(s, seat, action);
        assert.ok(r.ok);
        s = r.state;
      }
    }
    assert.deepEqual([...seen].sort(), ["could", "none", "out", "safer", "together"]);
  });

  it("tells you when your hand gets harder through no fault of yours", () => {
    const goal = goalOf(at("F F 3b 3b 3b 4b 4b 4b 5b 5b 6b 9d N 2c"))!;
    assert.equal(usedUp(goal, goal.away), "");
    assert.match(usedUp({ ...goal, away: 5 }, 4), /^First Steps is five to go now, not four: tiles you were hoping for are used up\.$/);
    // Three 6 bams on the table: only jokers can fill that group now.
    const dry = goalOf(at("F F 3b 3b 3b 4b 4b 4b 5b 5b 6b 9d N 2c", { discards: [1, 2, 3].map((seat) => ({ seat, tile: T("6b")[0]!, calledBy: -1 })) }))!;
    if (dry.name === "First Steps") assert.match(usedUp(dry, dry.away), /^First Steps: only a joker can finish the 6 bams now\.$/);
  });

  it("practice and lessons keep their stamps apart", () => {
    // "call" is a lesson and a practice game: finishing one used to stamp the other.
    assert.ok(LESSONS.some((l) => l.id === "call") && PRACTICE.some((p) => p.id === "call"));
    assert.deepEqual(parsePrefs(JSON.stringify({ done: ["call", "practice:call"] })).done, ["call", "practice:call"]);
  });

  it("practice: the answers are the engine's", () => {
    for (const p of PRACTICE) {
      const dice = { rng: 4242 };
      // A round never asks about the same line twice.
      if (p.id === "missing" || p.id === "joker") {
        const had: string[] = [];
        for (let i = 0; i < 8; i++) had.push(question(p.id, dice, M.STARTER_CARD, had).line!.hand.id);
        assert.equal(new Set(had).size, 8);
      }
      const rights = new Set<string>();
      const n = p.id === "keep" || p.id === "call" ? 14 : 120;
      for (let i = 0; i < n; i++) {
        const q = question(p.id, dice);
        assert.equal(q.options.filter((o) => o.right).length, 1, JSON.stringify(q));
        rights.add(q.options.find((o) => o.right)!.label ?? "tile");
        for (const o of q.options) assert.ok(o.why.length > 10 && o.why.length < 330, o.why);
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
