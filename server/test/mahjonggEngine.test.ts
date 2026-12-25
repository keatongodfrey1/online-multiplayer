/** American mah jongg: the cards, the matcher, the rules and the computer players. */
import assert from "node:assert/strict";
import { MahjonggEngine as M } from "@backbone/shared";
import { type Group, slowDistance, slowWays } from "./mahjonggSlow.js";

const NAMES = ["Ann", "Ben", "Cat", "Dan"];
const SAFE: M.GameOptions = { cardId: "lantern", hands: 1, safetyNet: true };
const STRICT: M.GameOptions = { ...SAFE, safetyNet: false };
const J = M.JOKER;
const F = M.FLOWER;
const bam = (n: number) => M.numberTile("bam", n);
const crak = (n: number) => M.numberTile("crak", n);
const dot = (n: number) => M.numberTile("dot", n);
const many = (tile: M.Tile, n: number): M.Tile[] => new Array(n).fill(tile);

function ok(s: M.GameState, seat: number, action: M.Action): M.GameState {
  const r = M.act(s, seat, action);
  assert.ok(r.ok, r.ok ? "" : `${action.type} refused: ${r.reason.text}`);
  M.assertInvariants(r.state);
  return r.state;
}
function no(s: M.GameState, seat: number, action: M.Action, code: M.ReasonCode): void {
  const r = M.act(s, seat, action);
  assert.ok(!r.ok, `${action.type} was allowed`);
  assert.equal(r.reason.code, code);
  assert.ok(r.reason.text.length > 10 && /[.!]$/.test(r.reason.text), r.reason.text);
}
function settle(s: M.GameState): M.GameState {
  const next = M.settle(s);
  M.assertInvariants(next);
  return next;
}
/** Let everyone who is still asked let the tile go, and settle. */
function letGo(s: M.GameState): M.GameState {
  for (const seat of M.waitingFor(s)) s = ok(s, seat, { type: "SKIP" });
  return settle(s);
}

/** A game after the Charleston, East (seat 0) to discard, with the racks you give and the next draws you give. */
function table(racks: (M.Tile[] | undefined)[], opts: { options?: Partial<M.GameOptions>; draws?: M.Tile[]; exposures?: M.Exposure[][] } = {}): M.GameState {
  const s = M.createGame(NAMES, 5, { ...SAFE, ...opts.options });
  s.east = 0;
  s.phase = "TURN";
  s.charleston.step = 2;
  s.turn = { seat: 0, via: "DEAL", drawn: -1, exchanged: false };
  const box = M.fullSet();
  const take = (t: M.Tile) => {
    const i = box.indexOf(t);
    assert.ok(i >= 0, `no ${M.tileName(t)} left for this test`);
    box.splice(i, 1);
    return t;
  };
  s.seats.forEach((p, i) => {
    p.exposures = (opts.exposures?.[i] ?? []).map((e) => ({ ...e, tiles: e.tiles.map(take) }));
    p.rack = (racks[i] ?? []).map(take);
  });
  const draws = (opts.draws ?? []).map(take);
  s.seats.forEach((p, i) => {
    const want = (i === 0 ? 14 : 13) - p.exposures.reduce((n, e) => n + e.tiles.length, 0);
    // Fill up with tiles that don't help: never jokers or flowers.
    while (p.rack.length < want) {
      const at = box.findIndex((t, j) => t !== J && t !== F && !p.rack.includes(t) && box.indexOf(t) === j && (t + i) % 3 === 0);
      p.rack.push(...box.splice(at >= 0 ? at : box.findIndex((t) => t !== J && t !== F), 1));
    }
  });
  s.wall = [...box, ...draws.reverse()];
  s.events = [];
  M.assertInvariants(s);
  return s;
}

// Hands used below, all on the Lantern Card.
const PETALS = [...many(F, 4), ...many(bam(1), 3), ...many(crak(2), 4), ...many(dot(3), 3)];
const TWIN_STEPS = [1, 2, 3].flatMap((n) => [bam(n), bam(n), crak(n), crak(n)]).concat(M.WHITE, M.WHITE);

describe("mah jongg cards", () => {
  it("are well formed: 14 tiles, possible, all different", () => {
    assert.deepEqual(M.validateMahjonggData(), []);
    assert.deepEqual(M.CARDS.map((c) => [c.id, c.hands.length]), [["first-light", 14], ["lantern", 50]]);
    for (const c of M.CARDS) assert.ok(c.hands.some((h) => h.concealed) && c.hands.some((h) => h.noJokers));
  });

  it("have exactly the ways a slow reading of the notation finds, each with 14 tiles from one box", () => {
    const key = (g: Group[]) => g.map((x) => `${x.tile}x${x.count}`).sort().join(" ");
    for (const h of M.CARDS.flatMap((c) => c.hands)) {
      const slow = new Set(slowWays(h.notation).map(key));
      assert.deepEqual(new Set(h.ways.map((w) => key(w.groups))), slow, h.id);
      assert.equal(h.ways.length, slow.size, h.id);
      for (const w of h.ways) assert.equal(w.groups.reduce((n, g) => n + g.count, 0), 14);
    }
  });

  it("catch a mistyped card", () => {
    const bad = M.buildCard({ id: "bad", name: "", about: "", sections: [{ id: "x", name: "", about: "", hands: [
      { id: "short", name: "Short", groups: "4:F 3:1a", points: 25, tip: "." },
      { id: "one", name: "One", groups: "4:F 4:1a 4:2a 2:3a", points: 25, tip: "." },
      { id: "two", name: "Two", groups: "2:3b 4:2b 4:1b 4:F", points: 25, tip: "." },
    ] }] });
    const problems = M.validateMahjonggData([bad]);
    assert.ok(problems.some((p) => p.includes("not 14")) && problems.some((p) => p.includes("same tiles")), problems.join("; "));
    assert.throws(() => M.parseGroups("4:9d"));
  });
});

describe("mah jongg matcher", () => {
  /** A random rack near a random hand, sometimes with exposures. */
  function randomRack(card: M.Card, rng: { rng: number }) {
    const hand = card.hands[M.randInt(rng, card.hands.length)]!;
    const way = hand.ways[M.randInt(rng, hand.ways.length)]!;
    const box = M.shuffle(M.fullSet(), rng);
    const take = (t: M.Tile): M.Tile | null => {
      const i = box.indexOf(t);
      return i < 0 ? null : box.splice(i, 1)[0]!;
    };
    const exposures: M.Exposure[] = [];
    const rack: M.Tile[] = [];
    const show = !hand.concealed && M.rand(rng) < 0.6;
    for (const g of way.groups) {
      const real = g.count >= 3 ? M.randInt(rng, 3) : 0;
      const tiles: M.Tile[] = [];
      for (let i = 0; i < g.count; i++) {
        const t = (i < g.count - real ? take(g.tile) : null) ?? (g.count >= 3 ? take(J) : null);
        if (t !== null) tiles.push(t);
      }
      const shown = exposures.reduce((n, e) => n + e.tiles.length, 0);
      if (show && shown + g.count < 13 && g.count >= 3 && tiles.length === g.count && tiles.includes(g.tile) && M.rand(rng) < 0.5) exposures.push({ tile: g.tile, tiles, from: 0 });
      else rack.push(...tiles);
    }
    // Spoil some of it, then fill up to 13 or 14.
    for (let i = M.randInt(rng, 7); i > 0 && rack.length; i--) rack.splice(M.randInt(rng, rack.length), 1);
    const size = 13 + M.randInt(rng, 2) - exposures.reduce((n, e) => n + e.tiles.length, 0);
    while (rack.length > size) rack.pop();
    while (rack.length < size) rack.push(box.pop()!);
    return { rack, exposures };
  }

  it("agrees with the slow one on random racks, for every hand on both cards", function () {
    this.timeout(60_000);
    const racks = Number(process.env.MJ_RACKS ?? 80);
    const rng = { rng: Number(process.env.MJ_SEED ?? 20) };
    for (const card of M.CARDS) {
      const slow = card.hands.map((h) => ({ h, ways: slowWays(h.notation) }));
      for (let i = 0; i < racks; i++) {
        const { rack, exposures } = randomRack(card, rng);
        const counts = M.countTiles(rack);
        const fast = new Map<string, number>();
        for (const need of M.openNeeds(card, exposures)) {
          fast.set(need.hand.id, Math.min(fast.get(need.hand.id) ?? 99, M.distance(need, counts)));
        }
        let best = 0;
        for (const { h, ways } of slow) {
          const d = slowDistance(ways, h.concealed, rack, exposures);
          assert.equal(fast.get(h.id) ?? null, d, `${h.id}: ${rack.map(M.tileName)} + ${JSON.stringify(exposures)}`);
          if (d === 0) best = Math.max(best, h.points);
        }
        const held = rack.length + exposures.reduce((n, e) => n + e.tiles.length, 0);
        const match = M.findMatch(card, rack, exposures);
        assert.equal(match?.hand.points ?? 0, held === 14 ? best : 0);
        if (match) checkGroups(match, rack, exposures);
      }
    }
  });

  function checkGroups(match: M.Match, rack: M.Tile[], exposures: M.Exposure[]) {
    const laid = match.groups.flatMap((g) => [...many(g.tile, g.count - g.jokers), ...many(J, g.jokers)]);
    const held = [...rack, ...exposures.flatMap((e) => e.tiles)];
    assert.deepEqual(laid.sort((a, b) => a - b), held.sort((a, b) => a - b));
    for (const g of match.groups) assert.ok(g.jokers >= 0 && (g.count >= 3 || g.jokers === 0));
  }

  it("never puts a joker in a pair or a single", () => {
    const card = M.getCard("lantern");
    assert.equal(M.findMatch(card, TWIN_STEPS, [])?.hand.id, "twin-steps");
    assert.equal(M.findMatch(card, [...TWIN_STEPS.slice(1), J], []), null);
    const kite = [...many(M.NORTH, 4), ...many(M.GREEN, 4), ...many(M.RED, 3), ...many(F, 3)];
    assert.equal(M.findMatch(card, kite, [])?.hand.id, "kite");
    assert.equal(M.findMatch(card, [...kite.slice(6), ...many(J, 6)], [])?.groups.reduce((n, g) => n + g.jokers, 0), 6);
  });
});

describe("mah jongg deal and Charleston", () => {
  it("deals 14 to East and 13 to the others, from 152 tiles", () => {
    for (let seed = 0; seed < 30; seed++) {
      const s = M.createGame(NAMES, seed, SAFE);
      M.assertInvariants(s);
      assert.deepEqual(s.seats.map((p) => p.rack.length), [0, 1, 2, 3].map((x) => (x === s.east ? 14 : 13)));
      assert.equal(s.wall.length, 152 - 53);
      assert.deepEqual(M.createGame(NAMES, seed, SAFE), s);
      const roll = s.events.find((e) => e.type === "ROLLED_FOR_EAST")!;
      assert.equal(roll.type === "ROLLED_FOR_EAST" && roll.rolls.at(-1)![s.east], roll.type === "ROLLED_FOR_EAST" && Math.max(...roll.rolls.at(-1)!));
    }
  });

  /** Three non-jokers per seat, the first ones it has. */
  const three = (s: M.GameState, seat: number, n = 3) => s.seats[seat]!.rack.filter((t) => t !== J).slice(0, n);
  const passAll = (s: M.GameState, sizes = [3, 3, 3, 3]) => {
    const gave = M.SEATS.map((x) => three(s, x, sizes[x]));
    for (const x of M.SEATS) s = ok(s, x, { type: "PASS", tiles: gave[x]! });
    return { s, gave };
  };

  it("passes right, across, left, then left, across, right", () => {
    let s = M.createGame(NAMES, 3, SAFE);
    const jumps = [1, 2, 3, 3, 2, 1];
    for (let step = 0; step < 6; step++) {
      if (step === 3) for (const x of M.SEATS) s = ok(s, x, { type: "VOTE", again: true });
      assert.equal(s.charleston.step, step);
      const r = passAll(s);
      s = r.s;
      for (const x of M.SEATS) {
        const p = s.seats[(x + jumps[step]!) % 4]!.passes.at(-1)!;
        assert.equal(p.from, x);
        assert.deepEqual(p.got, r.gave[x]);
      }
    }
    assert.equal(s.phase, "COURTESY");
  });

  it("lets you change your three until everyone has chosen", () => {
    let s = M.createGame(NAMES, 3, SAFE);
    s = ok(s, 1, { type: "PASS", tiles: three(s, 1) });
    const other = s.seats[1]!.rack.filter((t) => t !== J).slice(-3);
    s = ok(s, 1, { type: "PASS", tiles: other });
    assert.deepEqual(M.viewOf(s, 1).answer, { type: "PASS", tiles: other });
    assert.deepEqual(M.waitingFor(s), [0, 2, 3]);
  });

  it("refuses jokers, wrong numbers and tiles you don't have", () => {
    const s = M.createGame(NAMES, 3, SAFE);
    const p = s.seats[2]!;
    p.rack[0] = J;
    no(s, 2, { type: "PASS", tiles: [J, p.rack[1]!, p.rack[2]!] }, "JOKER_PASS");
    no(s, 2, { type: "PASS", tiles: p.rack.slice(1, 5) }, "WRONG_COUNT");
    no(s, 2, { type: "PASS", tiles: p.rack.slice(1, 3) }, "NO_BLIND");
    const foreign = M.fullSet().find((t) => t !== J && !p.rack.includes(t))!;
    no(s, 2, { type: "PASS", tiles: [foreign, p.rack[1]!, p.rack[2]!] }, "NOT_IN_RACK");
    no(s, 2, { type: "DISCARD", tile: p.rack[1]! }, "NOT_NOW");
  });

  it("blind passes only on the last pass of each Charleston; the arriving tiles go on unseen", () => {
    for (const sizes of [[3, 1, 3, 3], [0, 3, 0, 3], [3, 0, 0, 0], [2, 2, 1, 2], [0, 0, 0, 0], [1, 0, 1, 0]]) {
      let s = M.createGame(NAMES, 11, SAFE);
      s = passAll(passAll(s).s).s;
      no(M.createGame(NAMES, 11, SAFE), 0, { type: "PASS", tiles: [] }, "NO_BLIND");
      const before = s.seats.map((p) => p.rack.length);
      const r = passAll(s, sizes);
      s = r.s;
      const flow = Math.max(...sizes);
      assert.deepEqual(s.seats.map((p) => p.rack.length), before);
      s.seats.forEach((p, x) => {
        const pass = p.passes.at(-1)!;
        assert.deepEqual(pass.gave, r.gave[x]);
        assert.equal(pass.got.length, sizes[x]); // what isn't kept is passed on without being shown
      });
      const event = s.events.find((e) => e.type === "PASSED")!;
      assert.equal(event.type === "PASSED" && event.count, flow);
      // Everything given stays among the players.
      assert.deepEqual(r.gave.flat().sort(), s.seats.flatMap((p) => p.passes.at(-1)!.got).sort());
    }
  });

  it("one 'stop' cancels the second Charleston, but not the courtesy pass", () => {
    let s = M.createGame(NAMES, 4, SAFE);
    for (let i = 0; i < 3; i++) s = passAll(s).s;
    assert.equal(s.phase, "VOTE");
    s = ok(s, 0, { type: "VOTE", again: true });
    s = ok(s, 3, { type: "VOTE", again: false });
    assert.equal(s.phase, "COURTESY");
    assert.deepEqual(s.events, [{ type: "VOTED", again: false, stoppedBy: [3] }]);
  });

  it("courtesy: the smaller number wins, first choices go, jokers never", () => {
    let s = M.createGame(NAMES, 4, SAFE);
    for (let i = 0; i < 3; i++) s = passAll(s).s;
    s = ok(s, 0, { type: "VOTE", again: false });
    s.seats[1]!.rack.push(J);
    no(s, 1, { type: "COURTESY", tiles: [J] }, "JOKER_PASS");
    s.seats[1]!.rack.pop();
    const [a, b, c, d] = [three(s, 0, 3), three(s, 1, 0), three(s, 2, 1), three(s, 3, 2)];
    [a, b, c, d].forEach((tiles, x) => (s = ok(s, x, { type: "COURTESY", tiles })));
    assert.deepEqual(s.seats[0]!.passes.at(-1), { step: 6, to: 2, from: 2, gave: a.slice(0, 1), got: c });
    assert.equal(s.seats[1]!.passes.length, 3);
    assert.equal(s.phase, "TURN");
    assert.equal(s.turn.seat, s.east);
  });

  it("East may declare a dealt hand before the Charleston; nobody else, and nothing less", () => {
    const s = table([PETALS]);
    s.phase = "CHARLESTON";
    s.charleston.step = 0;
    no(s, 1, { type: "MAHJONGG" }, "NOT_NOW");
    const won = ok(s, 0, { type: "MAHJONGG" });
    assert.equal(won.result!.win!.selfPicked, true);
    assert.deepEqual(won.result!.paid, [300, -100, -100, -100]); // 25, self-picked, no jokers
    s.seats[0]!.rack = [...s.seats[0]!.rack.slice(1), s.wall.shift()!];
    no(s, 0, { type: "MAHJONGG" }, "NOT_NOW");
  });
});

describe("mah jongg calls", () => {
  it("East starts by discarding; the next player draws once everyone has answered", () => {
    let s = table([[bam(9)], many(bam(9), 2)], { draws: [crak(7)] });
    s = ok(s, 0, { type: "DISCARD", tile: bam(9) });
    assert.deepEqual(M.waitingFor(s), [1]);
    assert.throws(() => M.settle(s));
    s = letGo(s);
    assert.equal(s.turn.seat, 1);
    assert.equal(s.seats[1]!.rack.at(-1), crak(7));
    no(s, 2, { type: "DISCARD", tile: s.seats[2]!.rack[0]! }, "NOT_YOUR_TURN");
    no(s, 1, { type: "SKIP" }, "NOT_NOW");
  });

  it("a call skips the players between, and play goes on from the caller", () => {
    let s = table([[dot(3)], undefined, undefined, [dot(3), dot(3), J]], { draws: [crak(7)] });
    s = ok(s, 0, { type: "DISCARD", tile: dot(3) });
    s = ok(s, 3, { type: "CALL", tiles: [dot(3), dot(3)] });
    for (const x of M.waitingFor(s)) s = ok(s, x, { type: "SKIP" });
    s = settle(s);
    assert.deepEqual(s.seats[3]!.exposures, [{ tile: dot(3), tiles: many(dot(3), 3), from: 0 }]);
    assert.equal(s.discards[0]!.calledBy, 3);
    assert.equal(s.wall.at(-1), crak(7), "a caller doesn't draw");
    // Change it until the discard: put the joker in too.
    s = ok(s, 3, { type: "CHANGE", tiles: [dot(3), dot(3), J] });
    assert.equal(s.seats[3]!.exposures[0]!.tiles.length, 4);
    no(s, 3, { type: "CHANGE", tiles: [dot(3)] }, "CALL_PAIR_ONLY");
    s = ok(s, 3, { type: "DISCARD", tile: s.seats[3]!.rack[0]! });
    no(s, 3, { type: "CHANGE", tiles: [dot(3), dot(3)] }, "NOT_NOW");
    s = letGo(s);
    assert.equal(s.turn.seat, 0);
  });

  it("two jokers with the called tile are enough; a pair, a mixed set and a joker discard aren't", () => {
    let s = table([[M.EAST, J], [J, J, M.EAST, M.WEST]]);
    const jokerOut = ok(s, 0, { type: "DISCARD", tile: J });
    assert.equal(jokerOut.phase, "TURN", "nobody is asked about a joker");
    assert.equal(jokerOut.turn.seat, 1);
    s = ok(s, 0, { type: "DISCARD", tile: M.EAST });
    no(s, 1, { type: "CALL", tiles: [M.EAST] }, "CALL_PAIR_ONLY");
    no(s, 1, { type: "CALL", tiles: [M.WEST, J] }, "CALL_MIXED");
    no(s, 1, { type: "CALL", tiles: [M.EAST, M.EAST] }, "NOT_IN_RACK");
    no(s, 1, { type: "MAHJONGG" }, "NOT_MAHJONGG");
    no(s, 0, { type: "CALL", tiles: [J, J] }, "NOT_ASKED");
    ok(s, 1, { type: "CALL", tiles: [J, M.EAST, J] });
  });

  it("the safety net stops a group no hand can use, or only a concealed one", () => {
    let s = table([[bam(1)], many(J, 5)], { options: { cardId: "first-light" } });
    s = ok(s, 0, { type: "DISCARD", tile: bam(1) });
    no(s, 1, { type: "CALL", tiles: many(J, 4) }, "NO_HAND"); // a quint: none on this card
    ok(s, 1, { type: "CALL", tiles: many(J, 2) });
    // Six pungs can't all be in one hand.
    const shown = [{ tile: M.NORTH, tiles: many(M.NORTH, 4), from: 2 }];
    let t = table([[bam(1)], [bam(1), bam(1)]], { exposures: [[], shown] });
    t = ok(t, 0, { type: "DISCARD", tile: bam(1) });
    no(t, 1, { type: "CALL", tiles: [bam(1), bam(1)] }, "NO_HAND");
  });

  it("mah jongg beats an exposure, then the next in turn wins, whatever order the answers come in", () => {
    const wants = PETALS.slice(0, 13); // needs a 3 dot
    const racks = [[dot(3)], [dot(3), J, J], wants, undefined];
    const orders = [[1, 2], [2, 1]];
    for (const order of orders) {
      let s = ok(table(racks), 0, { type: "DISCARD", tile: dot(3) });
      for (const x of order) s = ok(s, x, x === 2 ? { type: "MAHJONGG" } : { type: "CALL", tiles: [dot(3), J] });
      s = settle(s);
      assert.equal(s.result!.win!.seat, 2);
      assert.ok(s.events.some((e) => e.type === "OUTRANKED" && e.seat === 1 && e.why === "MAHJONGG"));
    }
    // Two exposures.
    for (const order of [[1, 3], [3, 1]]) {
      let s = ok(table([[dot(3)], [dot(3), J, J], undefined, [dot(3), J, J]]), 0, { type: "DISCARD", tile: dot(3) });
      for (const x of order) s = ok(s, x, { type: "CALL", tiles: [J, J] });
      assert.equal(settle(s).turn.seat, 1);
    }
    // Two mah jonggs: 2 plays before 3. (Both wait for the same soap.)
    const waiting = (a: M.Suit, b: M.Suit) => [1, 2, 3].flatMap((n) => [M.numberTile(a, n), M.numberTile(a, n), M.numberTile(b, n), M.numberTile(b, n)]).concat(M.WHITE);
    let s = ok(table([[M.WHITE], undefined, waiting("bam", "crak"), waiting("bam", "crak")]), 0, { type: "DISCARD", tile: M.WHITE });
    s = ok(s, 3, { type: "MAHJONGG" });
    assert.equal(M.canSettle(s), false, "seat 2 has the better right, so the game waits");
    s = settle(ok(s, 2, { type: "MAHJONGG" }));
    assert.equal(s.result!.win!.seat, 2);
  });

  it("doesn't wait for an answer that couldn't change anything", () => {
    let s = ok(table([[dot(3)], [dot(3), J, J], undefined, [dot(3), J, J]]), 0, { type: "DISCARD", tile: dot(3) });
    s = ok(s, 1, { type: "CALL", tiles: [J, J] });
    assert.deepEqual(M.waitingFor(s), [3]);
    assert.equal(M.canSettle(s), true);
  });

  it("a pair, or a concealed hand's last tile, may be called for mah jongg only", () => {
    let s = ok(table([[M.WHITE], TWIN_STEPS.slice(0, 13)]), 0, { type: "DISCARD", tile: M.WHITE });
    no(s, 1, { type: "CALL", tiles: [M.WHITE] }, "CALL_PAIR_ONLY");
    s = letGoExcept(s, 1, { type: "MAHJONGG" });
    const { win, paid } = s.result!;
    assert.equal(win!.handId, "twin-steps");
    assert.equal(win!.jokerless, false, "jokerless doesn't count when jokers can't be used");
    assert.deepEqual(paid, [-150, 300, -75, -75]);
  });
});

function letGoExcept(s: M.GameState, seat: number, action: M.Action): M.GameState {
  s = ok(s, seat, action);
  for (const x of M.waitingFor(s)) s = ok(s, x, { type: "SKIP" });
  return settle(s);
}

describe("mah jongg joker exchange", () => {
  const shown = [{ tile: bam(5), tiles: [bam(5), bam(5), J], from: 1 }];

  it("on your turn, from any rack, as often as you like", () => {
    let s = table([[bam(5), dot(4)]], { exposures: [[], [], shown, [{ tile: dot(4), tiles: [dot(4), J, J], from: 0 }]] });
    no(s, 1, { type: "EXCHANGE", seat: 2, exposure: 0, tile: bam(5) }, "NOT_YOUR_TURN");
    no(s, 0, { type: "EXCHANGE", seat: 2, exposure: 0, tile: dot(4) }, "WRONG_TILE");
    no(s, 0, { type: "EXCHANGE", seat: 1, exposure: 0, tile: bam(5) }, "NO_JOKER_THERE");
    assert.equal(M.exchangeOptions(M.viewOf(s, 0)).length, 2);
    s = ok(s, 0, { type: "EXCHANGE", seat: 2, exposure: 0, tile: bam(5) });
    s = ok(s, 0, { type: "EXCHANGE", seat: 3, exposure: 0, tile: dot(4) });
    assert.equal(s.seats[0]!.rack.filter((t) => t === J).length, 2);
    assert.deepEqual(s.seats[2]!.exposures[0]!.tiles, many(bam(5), 3));
    no(s, 0, { type: "EXCHANGE", seat: 2, exposure: 0, tile: bam(5) }, "NO_JOKER_THERE");
  });

  it("from your own rack too, and it fixes a group you just called", () => {
    let s = table([[M.EAST], [M.EAST, J, J, bam(5)]], { exposures: [[], [{ tile: bam(5), tiles: [bam(5), bam(5), J], from: 0 }]] });
    s = letGoExcept(ok(s, 0, { type: "DISCARD", tile: M.EAST }), 1, { type: "CALL", tiles: [M.EAST, J, J] });
    s = ok(s, 1, { type: "EXCHANGE", seat: 1, exposure: 0, tile: bam(5) });
    no(s, 1, { type: "CHANGE", tiles: [M.EAST, J] }, "NOTHING_TO_CHANGE");
  });

  it("completing your hand that way is self-picked, and jokerless counts if none are left", () => {
    // Needs one joker for the last flower; has the 5 bam to get it.
    const rack = [...PETALS.slice(1), bam(5)];
    let s = table([rack], { exposures: [[], [], shown] });
    no(s, 0, { type: "MAHJONGG" }, "NOT_MAHJONGG");
    s = ok(s, 0, { type: "EXCHANGE", seat: 2, exposure: 0, tile: bam(5) });
    s = ok(s, 0, { type: "MAHJONGG" });
    const { win, paid } = s.result!;
    assert.deepEqual([win!.selfPicked, win!.byExchange, win!.jokerless], [true, true, false]);
    assert.deepEqual(paid, [150, -50, -50, -50]);
  });
});

describe("mah jongg points and the match", () => {
  it("pays by the table in RULES.md", () => {
    const pay = (from: number, jokerless: boolean) => M.payments({ seat: 1, points: 30, from, jokerless });
    assert.deepEqual(pay(3, false), [-30, 120, -30, -60]);
    assert.deepEqual(pay(-1, false), [-60, 180, -60, -60]);
    assert.deepEqual(pay(3, true), [-60, 240, -60, -120]);
    assert.deepEqual(pay(-1, true), [-120, 360, -120, -120]);
  });

  it("winning after a call, before discarding, still counts as that player's discard", () => {
    let s = table([[dot(3)], PETALS.slice(0, 13)]);
    s = letGoExcept(ok(s, 0, { type: "DISCARD", tile: dot(3) }), 1, { type: "CALL", tiles: [dot(3), dot(3)] });
    s = ok(s, 1, { type: "MAHJONGG" });
    assert.equal(s.result!.win!.from, 0);
    assert.deepEqual(s.result!.paid, [-100, 200, -50, -50]);
  });

  it("an empty wall ends the hand, after the last discard could still be called", () => {
    let s = table([[bam(9)], [bam(9), bam(9)]]);
    // Everything left in the wall goes to the discards.
    s.discards = s.wall.map((tile) => ({ seat: 3, tile, calledBy: -1 }));
    s.wall = [];
    s = ok(s, 0, { type: "DISCARD", tile: bam(9) });
    assert.equal(s.phase, "CALL");
    s = letGo(s);
    assert.equal(s.result!.kind, "WALL");
    assert.deepEqual(s.seats.map((p) => p.score), [0, 0, 0, 0]);
  });

  it("moves the deal to the right after every hand, and ends after the last", () => {
    let s = table([PETALS], { options: { hands: 4 } });
    s = ok(s, 0, { type: "MAHJONGG" });
    for (let hand = 2; hand <= 4; hand++) {
      for (const x of M.SEATS) s = ok(s, x, { type: "READY" });
      assert.deepEqual([s.hand, s.east, s.phase], [hand, hand - 1, "CHARLESTON"]);
      s = playOut(s);
    }
    for (const x of M.SEATS) s = ok(s, x, { type: "READY" });
    assert.equal(s.phase, "MATCH_OVER");
    assert.equal(s.history.length, 4);
    for (const x of M.SEATS) assert.equal(s.history.reduce((n, h) => n + h.paid[x]!, 0), s.seats[x]!.score);
    no(s, 0, { type: "READY" }, "NOT_NOW");
  });

  it("most points win; then most mah jonggs; then they share it", () => {
    const who = (rows: [number, number][]) => M.winners({ seats: rows.map(([score, wins]) => ({ score, wins }) as M.SeatState) });
    assert.deepEqual(who([[0, 9], [50, 1], [-60, 0], [10, 0]]), [1]);
    assert.deepEqual(who([[50, 2], [50, 1], [-100, 0], [0, 0]]), [0]);
    assert.deepEqual(who([[0, 0], [0, 0], [0, 0], [0, 0]]), [0, 1, 2, 3]);
  });
});

/** Computer players finish the hand. */
function playOut(s: M.GameState, level: M.BotLevel = "medium", each?: (s: M.GameState) => void): M.GameState {
  const start = s.hand;
  for (let i = 0; s.phase !== "HAND_OVER" && s.hand === start; i++) {
    assert.ok(i < 2000, "the hand never ends");
    if (M.canSettle(s)) s = settle(s);
    else {
      const seat = M.waitingFor(s)[0]!;
      s = ok(s, seat, M.botAction(s, seat, level));
    }
    each?.(s);
  }
  return s;
}

describe("mah jongg strict table", () => {
  const strict = (racks: (M.Tile[] | undefined)[], more: Parameters<typeof table>[1] = {}) => table(racks, { ...more, options: STRICT });

  it("a false mah jongg kills the hand, shows it, and play goes on to the right", () => {
    let s = strict([[M.EAST]]);
    const rack = [...s.seats[0]!.rack];
    s = ok(s, 0, { type: "MAHJONGG" });
    assert.ok(s.seats[0]!.dead);
    assert.deepEqual(s.events.slice(0, 2), [{ type: "FALSE_MAHJONGG", seat: 0, tiles: rack }, { type: "DIED", seat: 0, by: 0, why: "FALSE_MAHJONGG" }]);
    assert.equal(s.turn.seat, 1);
    no(s, 0, { type: "CHALLENGE", seat: 1 }, "DEAD");
    // The dead player is passed over, and still pays.
    s = playOut(s, "hard", (x) => assert.notEqual(x.phase === "TURN" && x.turn.seat, 0));
    if (s.result!.win) assert.ok(s.result!.paid[0]! < 0);
  });

  it("on a discard, somebody else may still win with the tile, but not expose it", () => {
    const racks = [[dot(3)], undefined, [dot(3), J, J], PETALS.slice(0, 13)];
    let s = ok(strict(racks), 0, { type: "DISCARD", tile: dot(3) });
    assert.deepEqual(M.waitingFor(s), [1, 2, 3], "a strict table asks everybody");
    s = ok(s, 1, { type: "MAHJONGG" });
    s = ok(s, 2, { type: "CALL", tiles: [J, J] });
    const wins = settle(ok(s, 3, { type: "MAHJONGG" }));
    assert.equal(wins.result!.win!.seat, 3);
    assert.ok(wins.seats[1]!.dead);
    const skips = settle(ok(s, 3, { type: "SKIP" }));
    assert.deepEqual([skips.turn.seat, skips.turn.via], [2, "DRAW"], "the next player to the right of the mistake draws");
  });

  it("a challenge is judged by what everyone can see: right kills the hand, wrong costs 50", () => {
    const bad = [{ tile: bam(2), tiles: [bam(2), bam(3), bam(4)], from: 0 }];
    const good = [{ tile: bam(5), tiles: [bam(5), J, J], from: 0 }];
    let s = strict([], { exposures: [[], [...good, ...bad], good.map(() => ({ tile: crak(5), tiles: many(crak(5), 3), from: 0 }))] });
    no(s, 1, { type: "CHALLENGE", seat: 1 }, "BAD_REQUEST");
    no(s, 1, { type: "CHALLENGE", seat: 3 }, "BAD_REQUEST"); // shows nothing
    s = ok(s, 3, { type: "CHALLENGE", seat: 2 });
    assert.deepEqual(s.seats.map((p) => p.score), [0, 0, 50, -50]);
    s = ok(s, 3, { type: "CHALLENGE", seat: 1 });
    assert.ok(s.seats[1]!.dead);
    assert.equal(s.seats[1]!.exposures.length, 1, "the right exposure stays, with its jokers");
    assert.ok(s.seats[1]!.rack.includes(bam(3)));
    no(s, 2, { type: "CHALLENGE", seat: 1 }, "BAD_REQUEST");
    no(table([]), 0, { type: "CHALLENGE", seat: 1 }, "SAFETY_NET");
  });

  it("a concealed-only group goes back completely, jokers too", () => {
    const only = [{ tile: M.WHITE, tiles: [M.WHITE, M.WHITE, J, J, J, J], from: 0 }];
    let s = strict([], { exposures: [[], only] });
    s = ok(s, 0, { type: "CHALLENGE", seat: 1 });
    assert.equal(s.seats[1]!.exposures.length, 0);
  });

  it("challenging the player whose turn it is passes the turn on", () => {
    let s = strict([], { exposures: [[{ tile: bam(2), tiles: [bam(2), bam(3), bam(4)], from: 3 }]] });
    s = ok(s, 2, { type: "CHALLENGE", seat: 0 });
    assert.equal(s.turn.seat, 1);
  });

  it("the last live hand is paid double by whoever made the last mistake", () => {
    let s = strict([]);
    s = ok(s, 0, { type: "MAHJONGG" });
    s = ok(s, 1, { type: "MAHJONGG" });
    s = ok(s, 2, { type: "MAHJONGG" });
    assert.equal(s.result!.kind, "LAST_ALIVE");
    assert.deepEqual([s.result!.alive, s.result!.mistakeBy], [3, 2]);
    assert.ok(s.result!.paid[3]! >= 50 && s.result!.paid[2] === -s.result!.paid[3]!);
  });
});

describe("mah jongg whole games", () => {
  /** Any legal action, and at a strict table plenty of mistakes. */
  function randomAction(s: M.GameState, seat: number, rng: { rng: number }): M.Action {
    const view = M.viewOf(s, seat);
    const some = (n: number) => M.shuffle(view.rack.filter((t) => t !== J), rng).slice(0, n);
    switch (s.phase) {
      case "CHARLESTON":
        return { type: "PASS", tiles: some(M.BLIND_PASSES.includes(s.charleston.step) ? M.randInt(rng, 4) : 3) };
      case "VOTE":
        return { type: "VOTE", again: M.rand(rng) < 0.8 };
      case "COURTESY":
        return { type: "COURTESY", tiles: some(M.randInt(rng, 4)) };
      case "CALL": {
        const calls = M.callOptions(view);
        if (M.rand(rng) < 0.02) return { type: "MAHJONGG" };
        if (calls.length && M.rand(rng) < 0.6) return { type: "CALL", tiles: calls[M.randInt(rng, calls.length)]! };
        if (!s.options.safetyNet && M.rand(rng) < 0.05) return { type: "CALL", tiles: some(1 + M.randInt(rng, 5)) };
        return { type: "SKIP" };
      }
      case "TURN": {
        const swaps = M.exchangeOptions(view);
        if (swaps.length && M.rand(rng) < 0.7) return swaps[M.randInt(rng, swaps.length)]!;
        if (M.rand(rng) < 0.01 || M.winningMatch(view)) return { type: "MAHJONGG" };
        return { type: "DISCARD", tile: view.rack[M.randInt(rng, view.rack.length)]! };
      }
      default:
        return { type: "READY" };
    }
  }

  for (const options of [SAFE, STRICT, { ...SAFE, cardId: "first-light" }]) {
    it(`never break or stop, with random play (${options.cardId}, ${options.safetyNet ? "safe" : "strict"})`, function () {
      this.timeout(30_000);
      const kinds = new Set<string>();
      for (let seed = 1; seed <= 40; seed++) {
        const s = M.createGame(NAMES, seed, { ...options, hands: 4 });
        const rng = { rng: seed };
        for (let i = 0; s.phase !== "MATCH_OVER"; i++) {
          assert.ok(i < 6000, "the match never ends");
          if (M.canSettle(s)) M.settleInPlace(s);
          else {
            const asked = M.waitingFor(s);
            const seat = asked[M.randInt(rng, asked.length)]!;
            const challenge: M.Action = { type: "CHALLENGE", seat: M.randInt(rng, 4) };
            if (M.rand(rng) >= 0.01 || M.actInPlace(s, seat, challenge)) {
              if (M.actInPlace(s, seat, randomAction(s, seat, rng))) M.actInPlace(s, seat, M.idleAction(s, seat));
            }
          }
          M.assertInvariants(s);
          if (s.result) kinds.add(s.result.kind);
        }
      }
      assert.ok(kinds.has("WALL") && (options.safetyNet || kinds.has("LAST_ALIVE")), [...kinds].join());
    });
  }

  it("computer players of every level finish hands by the rules, on both cards", function () {
    this.timeout(30_000);
    for (const level of ["easy", "medium", "hard"] as const)
      for (const cardId of ["first-light", "lantern"])
        for (let seed = 1; seed <= 3; seed++) playOut(M.createGame(NAMES, seed, { cardId, hands: 1, safetyNet: seed % 2 === 0 }), level);
  });

  it("nobody's decision, advice or reason depends on anything hidden", function () {
    this.timeout(30_000);
    const rng = { rng: 99 };
    let looks = 0;
    for (let seed = 1; seed <= 6; seed++) {
      playOut(M.createGame(NAMES, seed, { ...SAFE, safetyNet: seed % 2 === 0 }), "medium", (s) => {
        if (M.rand(rng) > 0.12) return;
        for (const seat of M.waitingFor(s)) {
          // Shuffle everything this seat can't see.
          const other = structuredClone(s);
          const hidden = M.shuffle([...other.wall, ...other.seats.flatMap((p, i) => (i === seat ? [] : p.rack))], rng);
          other.seats.forEach((p, i) => {
            if (i !== seat) {
              p.rack = hidden.splice(0, p.rack.length);
              p.passes = [];
            }
          });
          other.wall = hidden;
          other.rng = 1;
          assert.deepEqual(M.viewOf(other, seat), M.viewOf(s, seat));
          for (const level of ["easy", "medium", "hard"] as const) assert.deepEqual(M.botAction(other, seat, level), M.botAction(s, seat, level));
          assert.deepEqual(M.suggest(M.viewOf(other, seat)), M.suggest(M.viewOf(s, seat)));
          looks++;
        }
        // And no event may show a tile that isn't face up.
        for (const e of s.events) if (e.type === "DREW" || e.type === "PASSED" || e.type === "COURTESY") assert.ok(!("tile" in e) && !("tiles" in e));
      });
    }
    assert.ok(looks > 100, `${looks}`);
  });
});

describe("mah jongg helper", () => {
  const viewWith = (rack: M.Tile[], more: Parameters<typeof table>[1] = {}) => M.viewOf(table([rack], more), 0);

  it("names the best hands with exact distances and what's missing", () => {
    const [best] = M.bestHands(viewWith([...PETALS.slice(1, 13), M.SOUTH, M.NORTH]));
    assert.equal(best!.hand.id, "petals");
    assert.equal(best!.distance, 2);
    assert.deepEqual(best!.missing.map((m) => [m.tile, m.count, m.jokerOk]), [[F, 1, true], [dot(3), 1, true]]);
    assert.equal(best!.score, 100);
    assert.match(best!.why, /two more tiles/);
  });

  it("agrees with the matcher on every hand it names", () => {
    for (let seed = 1; seed < 15; seed++) {
      const s = M.createGame(NAMES, seed, SAFE);
      for (const seat of M.SEATS) {
        const view = M.viewOf(s, seat);
        for (const o of M.bestHands(view, 8)) {
          const need = M.openNeeds(M.getCard("lantern"), []).find((n) => n.way === o.way)!;
          assert.equal(o.distance, M.distance(need, M.countTiles(view.rack)), o.hand.id);
          assert.equal(o.groups.reduce((n, g) => n + g.have, 0), 14 - o.distance);
        }
      }
    }
  });

  it("keeps jokers, and lets go of what no good hand uses", () => {
    const rack = [...PETALS.slice(0, 12), J, M.SOUTH];
    const view = viewWith(rack);
    const advice = M.tileAdvice(view);
    assert.equal(advice.find((a) => a.tile === J)!.verdict, "keep");
    assert.equal(advice.find((a) => a.tile === F)!.verdict, "keep");
    assert.equal(advice.find((a) => a.tile === M.SOUTH)!.verdict, "let go");
    // Needs one more: a 3 dot or a joker. Only the south wind is spare.
    assert.deepEqual(M.suggest(view)!.action, { type: "DISCARD", tile: M.SOUTH });
  });

  it("always suggests something allowed, with a reason", () => {
    for (let seed = 1; seed <= 8; seed++) {
      playOut(M.createGame(NAMES, seed, SAFE), seed % 2 ? "easy" : "hard", (s) => {
        for (const seat of M.waitingFor(s)) {
          const view = M.viewOf(s, seat);
          const tip = M.suggest(view)!;
          assert.equal(M.whyNot(view, tip.action), null, JSON.stringify(tip));
          assert.ok(/[.!]$/.test(tip.why), tip.why);
          assert.equal(M.whyNot(view, M.idleAction(s, seat)), null);
        }
      });
    }
  });

  it("says mah jongg when it is, on your turn and on a discard", () => {
    assert.equal(M.suggest(viewWith(PETALS))!.action.type, "MAHJONGG");
    const s = ok(table([[dot(3)], PETALS.slice(0, 13)]), 0, { type: "DISCARD", tile: dot(3) });
    assert.equal(M.callAdvice(M.viewOf(s, 1))!.action.type, "MAHJONGG");
  });

  it("says what a call gives up", () => {
    // Two away from a concealed hand of pairs: calling would throw it away.
    const s = ok(table([[bam(3)], [...TWIN_STEPS.slice(0, 12), M.NORTH]]), 0, { type: "DISCARD", tile: bam(3) });
    const advice = M.callAdvice(M.viewOf(s, 1));
    assert.ok(advice && !advice.worthIt);
    assert.ok(advice.givesUp.some((h) => h.id === "twin-steps"));
  });

  it("warns about tiles that fit what somebody shows", () => {
    const shown = [
      { tile: bam(1), tiles: many(bam(1), 3), from: 0 },
      { tile: F, tiles: many(F, 4), from: 0 },
      { tile: crak(2), tiles: many(crak(2), 4), from: 0 },
    ];
    const view = viewWith([dot(3), M.SOUTH], { exposures: [[], shown] });
    const hot = M.discardRisk(view, dot(3));
    assert.equal(hot.level, "high");
    assert.deepEqual(hot.seats, [1]);
    assert.match(hot.why, /Ben/);
    assert.equal(M.discardRisk(view, M.SOUTH).level, "safe");
    assert.equal(M.discardRisk(view, J).level, "safe");
  });

  it("suggests taking a joker, unless the tile is needed as a pair", () => {
    const shown = [{ tile: bam(5), tiles: [bam(5), J, J], from: 1 }];
    const [swap] = M.exchangeAdvice(viewWith([bam(5), ...PETALS.slice(0, 11)], { exposures: [[], [], shown] }));
    assert.ok(swap!.worthIt);
    assert.deepEqual(swap!.action, { type: "EXCHANGE", seat: 2, exposure: 0, tile: bam(5) });
  });
});

describe("mah jongg messages", () => {
  it("rebuilds actions, and drops anything else", () => {
    assert.deepEqual(M.parseAction({ type: "PASS", tiles: [1, 2, 3], extra: 1 }), { type: "PASS", tiles: [1, 2, 3] });
    assert.deepEqual(M.parseAction({ type: "EXCHANGE", seat: 1, exposure: 0, tile: 4 }), { type: "EXCHANGE", seat: 1, exposure: 0, tile: 4 });
    for (const bad of [null, 1, "PASS", {}, { type: "WIN" }, { type: "PASS" }, { type: "PASS", tiles: [1, 99] }, { type: "PASS", tiles: [1, 1, 1, 1, 1, 1] },
      { type: "DISCARD", tile: 1.5 }, { type: "DISCARD", tile: "4" }, { type: "VOTE", again: 1 }, { type: "CHALLENGE", seat: 4 }, { type: "constructor" }])
      assert.equal(M.parseAction(bad), null, JSON.stringify(bad));
  });
});
