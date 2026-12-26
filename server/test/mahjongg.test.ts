/** The mah jongg table over real connections: secrets, fairness, clocks, coming and going, saves. */
import assert from "node:assert/strict";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { defineRoom, defineServer } from "colyseus";
import { LobbyMsg, MAHJONGG, MAHJONGG_EMBLEMS, MahjonggEngine as M, type MahjonggMine, MahjonggMsg, type MahjonggState, parseHistory, parseMine, parseResult, Phase, seatViewOf, ServerMsg } from "@backbone/shared";
import { MahjonggRoom } from "../src/games/mahjongg/MahjonggRoom.js";
import { checkCard, loadSecretCards } from "../src/games/mahjongg/privateCard.js";
import { checkSave, parseSave, type ParsedSave, serializeSave } from "../src/games/mahjongg/save.js";
import { makeTransport } from "../src/transport.js";
import { letIn, sleep, until } from "./StubRoom.js";

const makeConfig = () => defineServer({ transport: makeTransport(), rooms: { [MAHJONGG]: defineRoom(MahjonggRoom) } });
const dot = (n: number) => M.numberTile("dot", n);

describe("mah jongg saves", () => {
  const wrap = (engine: M.GameState): ParsedSave => ({
    engine,
    seats: engine.seats.map((p, i) => ({ nickname: p.name, isBot: i > 0, gone: false, level: "hard" })),
    config: { ...engine.options, clock: "none", level: "easy" },
  });
  const throughBrowser = (save: ParsedSave) => parseSave(JSON.parse(JSON.stringify(serializeSave(save))));

  it("open at every step of whole games, and play on exactly the same", function () {
    this.timeout(60_000);
    let steps = 0;
    for (const [seed, safetyNet] of [[1, true], [2, false], [3, true]] as const) {
      let s = M.createGame(["Ann", "Ben", "Cat", "Dan"], seed, { cardId: seed === 3 ? "lantern" : "first-light", hands: 4, safetyNet });
      while (s.phase !== "MATCH_OVER") {
        const save = wrap(s);
        const back = throughBrowser(save);
        assert.ok(back, `hand ${s.hand}, ${s.phase}`);
        assert.deepEqual(back, { ...save, engine: { ...s, events: [] } });
        const from = steps++ % 2 ? back.engine : s;
        if (M.canSettle(from)) s = M.settle(from);
        else {
          const seat = M.waitingFor(from)[0]!;
          const r = M.act(from, seat, M.botAction(from, seat, seed === 2 ? "easy" : "medium"));
          assert.ok(r.ok);
          s = r.state;
        }
      }
    }
    assert.ok(steps > 1000);
  });

  it("can't be read or changed on the host's device", () => {
    const s = M.createGame(["Ann", "Ben", "Cat", "Dan"], 5, { cardId: "lantern", hands: 4, safetyNet: true });
    const blob = serializeSave(wrap(s));
    assert.deepEqual(Object.keys(blob).sort(), ["game", "hand", "hands", "locked", "seats", "version"]);
    assert.ok(!Buffer.from(blob.locked, "base64").toString("latin1").includes("rack"));
    const changed = Buffer.from(blob.locked, "base64");
    changed[60]! ^= 1;
    for (const bad of [null, 5, {}, { ...blob, version: 0 }, { ...blob, locked: changed.toString("base64") }, { ...blob, locked: "" }, { ...blob, locked: 7 }]) assert.equal(parseSave(bad), null);
    process.env.MAHJONGG_SAVE_KEY = "another key";
    assert.equal(parseSave(blob), null);
    delete process.env.MAHJONGG_SAVE_KEY;
    assert.ok(parseSave(blob));
    // A real server without a key of its own doesn't save at all.
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    assert.equal(parseSave(blob), null);
    process.env.NODE_ENV = env;
  });

  it("are checked even if somebody has the key", () => {
    const good = () => JSON.parse(JSON.stringify(wrap(M.createGame(["Ann", "Ben", "Cat", "Dan"], 5, { cardId: "lantern", hands: 4, safetyNet: true }))));
    checkSave(good());
    const spoil: ((s: any) => void)[] = [
      (s) => (s.engine.seats[0].rack[0] = 35),
      (s) => s.engine.wall.pop(),
      (s) => (s.engine.seats[1].score = 500),
      (s) => Object.assign(s.engine, { phase: "TURN", turn: { ...s.engine.turn, seat: (s.engine.east + 1) % 4 } }),
      (s) => (s.engine.phase = "<img>"),
      (s) => (s.config.cardId = "constructor"),
      (s) => (s.config.hands = 3),
      (s) => (s.engine.options.safetyNet = false),
      (s) => (s.engine.charleston.chosen[0] = [35, 35, 35]),
      (s) => (s.engine.window = { from: 0, tile: 1, asked: [1], answers: [null, null, null, null] }),
      (s) => s.seats.pop(),
      (s) => (s.seats[0].level = "impossible"),
      (s) => (s.engine.version = 99),
    ];
    for (const f of spoil) {
      const s = good();
      f(s);
      assert.throws(() => checkSave(s), f.toString());
    }
  });
});

describe("mah jongg room", function () {
  this.timeout(20_000);
  let colyseus: ColyseusTestServer;
  before(async () => (colyseus = await boot(makeConfig())));
  after(async () => colyseus.shutdown());
  beforeEach(async () => colyseus.cleanup());

  async function start(names: string[], config: object = {}, seed = 7) {
    const room = (await colyseus.createRoom(MAHJONGG, { seed })) as unknown as MahjonggRoom & { roomId: string };
    room.botDelayMs = 4;
    room.beatMs = 8;
    (room as any).setPatchRate(8);
    const people: any[] = [];
    for (const nickname of names) people.push(await colyseus.connectTo(room as any, { nickname }));
    const refused: M.Reason[][] = people.map((p, i) => {
      p.onMessage("*", () => {});
      listen(p);
      p.onMessage(MahjonggMsg.REFUSED, (r: M.Reason) => refused[i]!.push(r));
      return [];
    });
    if (Object.keys(config).length) {
      people[0]!.send(MahjonggMsg.CONFIG, config);
      await sleep(30);
    }
    people[0]!.send(LobbyMsg.START);
    await until(() => people.every((p) => (p.state as unknown as MahjonggState).step === "CHARLESTON" && !!seatViewOf(p.state as any, p.sessionId)));
    return { room, people, refused };
  }
  const st = (p: any) => p.state as MahjonggState;
  const newest = new Map<any, MahjonggMine>();
  function listen(p: any) {
    p.onMessage(MahjonggMsg.MINE, (m: MahjonggMine) => newest.set(p, m));
  }
  const see = (p: any) => seatViewOf(st(p), p.sessionId, newest.get(p))!;
  const act = (p: any, action: M.Action) => p.send(MahjonggMsg.ACT, action);

  /** Everyone follows the helper until `done`. */
  async function play(room: MahjonggRoom, people: any[], done: () => boolean, ms = 15_000) {
    const end = Date.now() + ms;
    const last = new Map<any, string>();
    while (!done()) {
      assert.ok(Date.now() < end, `stuck in ${room.engine?.phase}, hand ${room.engine?.hand}`);
      for (const p of people) {
        const view = st(p).phase === Phase.PLAYING ? see(p) : null;
        if (!view?.asked) continue;
        const key = JSON.stringify([view.phase, view.charlestonStep, view.discards.length, view.rack, view.hand]);
        if (last.get(p) === key) continue;
        last.set(p, key);
        act(p, M.suggest(view)!.action);
      }
      await sleep(3);
    }
  }

  /** Put a made-up position on the table: racks for the seats you name, the rest dealt around them. */
  function setTable(room: MahjonggRoom, racks: M.Tile[][], turnSeat = 0) {
    const e = room.engine!;
    const box = M.fullSet();
    const take = (t: M.Tile) => box.splice(box.indexOf(t), 1)[0]!;
    e.seats.forEach((p, i) => Object.assign(p, { rack: (racks[i] ?? []).map(take), exposures: [], passes: [] }));
    e.seats.forEach((p, i) => {
      while (p.rack.length < (i === turnSeat ? 14 : 13)) p.rack.push(...box.splice(box.findIndex((t) => t < M.FLOWER && !p.rack.includes(t)), 1));
    });
    Object.assign(e, { wall: box, phase: "TURN", east: turnSeat, discards: [], window: null, turn: { seat: turnSeat, via: "DEAL", drawn: -1, exchanged: false } });
    M.assertInvariants(e);
    (room as any).afterChange();
  }

  it("a called tile can be let go again at a learning table", async () => {
    const { room, people, refused } = await start(["Ann", "Ben", "Cat", "Dan"], { safetyNet: true });
    const [ann, ben] = people;
    const d9 = dot(9);
    setTable(room, [[d9], [d9, d9]]);
    act(ann, { type: "DISCARD", tile: d9 });
    await until(() => see(ben).asked && see(ben).phase === "CALL");
    act(ben, { type: "CALL", tiles: [d9, d9] });
    await until(() => see(ben).phase === "TURN" && see(ben).seats[1]!.exposures.length === 1);
    act(ben, { type: "UNCALL" });
    await until(() => room.engine!.seats[1]!.exposures.length === 0);
    await until(() => room.engine!.phase === "DRAW" && room.engine!.turn.seat === 1);
    assert.equal(room.engine!.seats[1]!.rack.filter((t) => t === d9).length, 2);
    assert.ok([...st(ann).events].some((e) => e.data.includes("UNCALLED")));
    assert.deepEqual(refused[1], []);
    for (const p of people) await p.leave();
  });

  it("a discard can be taken back until the next person draws, and a computer gives you a moment", async () => {
    const { room, people, refused } = await start(["Ann", "Ben", "Cat", "Dan"], { safetyNet: true });
    const d9 = dot(9);
    setTable(room, [[d9]]);
    act(people[0], { type: "DISCARD", tile: d9 });
    await until(() => room.engine!.phase === "DRAW");
    await sleep(60); // a person is next: no hurry
    act(people[0], { type: "TAKE_BACK" });
    await until(() => room.engine!.phase === "TURN" && room.engine!.turn.seat === 0 && !room.engine!.discards.length);
    assert.deepEqual(refused[0], []);
    for (const p of people) await p.leave();
  });

  it("one person and three computers play a whole match; the browser sees exactly its own SeatView", async () => {
    const { room, people: [ann], refused } = await start(["Ann"], { hands: 4, cardId: "first-light", level: "medium" });
    assert.equal(st(ann).seats.length, 4);
    assert.equal([...st(ann).seats].filter((s) => s.computer).length, 3);
    assert.ok([...st(ann).players.values()].filter((p) => p.isBot).every((p) => (p as any).level === "medium"));
    let same = 0;
    const seat = room.seatOrder.indexOf(ann.sessionId);
    ann.onStateChange(() => {
      const mine = see(ann);
      if (!room.engine || st(ann).phase !== Phase.PLAYING || !mine) return;
      const truth = JSON.parse(JSON.stringify(M.viewOf(room.engine, seat)));
      if (JSON.stringify(mine) === JSON.stringify(truth)) same++;
    });
    await play(room, [ann], () => st(ann).phase === Phase.ENDED, 18_000);
    assert.ok(same > 100, `${same}`);
    assert.equal(parseHistory(st(ann)).length, 4);
    assert.deepEqual(refused[0], []);
    const [winner, ...tied] = M.winners(room.engine!);
    if (!tied.length) assert.equal(st(ann).winnerName, room.engine!.seats[winner!]!.name);
    // A rematch starts clean.
    ann.send(LobbyMsg.REMATCH);
    await until(() => st(ann).phase === Phase.PLAYING && st(ann).hand === 1 && !!see(ann));
    assert.ok([...st(ann).seats].every((s) => s.score === 0 && !s.exposures.length));
    assert.equal(st(ann).discards.length, 0);
    assert.equal(parseHistory(st(ann)).length, 0);
    assert.equal(st(ann).players.size, 4);
  });

  /** Keep every byte this client receives from now on. */
  function record(client: any): string[] {
    const got: string[] = [];
    const { events } = client.connection;
    const old = events.onmessage;
    events.onmessage = (e: MessageEvent) => {
      got.push(Buffer.from(e.data as ArrayBuffer).toString("latin1"));
      return old(e);
    };
    return got;
  }
  /** After each change, note what each person's own rack is: only those may turn up in their traffic. */
  function watch(room: MahjonggRoom) {
    const racks = new Map<string, Set<string>>();
    const old = (room as any).sync.bind(room);
    (room as any).sync = () => {
      room.seatOrder.forEach((id, i) => {
        if (id) racks.set(id, (racks.get(id) ?? new Set()).add(JSON.stringify(room.engine!.seats[i]!.rack)));
      });
      old();
    };
    return racks;
  }
  function checkTraffic(got: string[], own: Set<string>, least = 10) {
    const all = got.join("\n");
    const found = [...all.matchAll(/"rack":(\[[\d,]*\])/g)].map((m) => m[1]!);
    assert.ok(found.length >= least, `${found.length} racks`);
    for (const rack of found) assert.ok(own.has(rack), "somebody else's rack was sent");
    assert.ok(!/"wall"|"answers"|"random"|"drawNext"|"chosen"|"drawn"/.test(all), "something hidden was sent");
    // The word "asked" is only ever about yourself, inside `mine`.
    assert.equal([...all.matchAll(/"asked":/g)].length, found.length);
  }

  for (const safetyNet of [true, false]) {
    it(`nothing hidden ever reaches a client: whole games, a refresh, a new device, a leaver, a rematch (${safetyNet ? "Learning" : "Official"})`, async () => {
      const { room, people: [ann, ben, cat] } = await start(["Ann", "Ben", "Cat"], { hands: 1, cardId: "first-light", safetyNet });
      room.engine!.options.hands = 1;
      const racks = watch(room);
      const got = [ann, ben, cat].map(record);
      await play(room, [ann, ben, cat], () => room.engine!.discards.length > 6);
      // Cat leaves for good and hears nothing more; her traffic so far was only her own.
      const catId = cat.sessionId;
      await cat.leave();
      const heard = got[2]!.length;
      // Ben refreshes.
      const { reconnectionToken } = ben;
      const benId = ben.sessionId;
      ben.connection.close(4010);
      await until(() => !room.state.players.get(benId)?.connected);
      const back: any = await colyseus.sdk.reconnect(reconnectionToken);
      back.onMessage("*", () => {});
      const gotBack = record(back);
      await until(() => !!see(back));
      // Zoe is let into Cat's seat.
      const zoe = await letIn(colyseus.sdk, room, ann, "Zoe", 2);
      zoe.onMessage("*", () => {});
      const gotZoe = record(zoe);
      await until(() => !!see(zoe));
      await play(room, [ann, back, zoe], () => room.engine!.phase === "HAND_OVER");
      const now = [ann, back, zoe];
      for (const p of now) st(p).seats.forEach((s) => assert.equal(!!s.mine, s.sessionId === p.sessionId));
      ann.send(MahjonggMsg.LOOK_BACK);
      for (const p of now) act(p, { type: "READY" });
      await until(() => now.every((p) => st(p).phase === Phase.ENDED));
      for (const p of now) p.send(LobbyMsg.REMATCH);
      await until(() => now.every((p) => st(p).phase === Phase.PLAYING && !!see(p)));
      await sleep(60);
      checkTraffic(got[0]!, racks.get(ann.sessionId)!);
      checkTraffic([...got[1]!, ...gotBack], racks.get(benId)!);
      checkTraffic(got[2]!.slice(0, heard), racks.get(catId)!, 5);
      checkTraffic(gotZoe, racks.get(zoe.sessionId)!, 3);
      assert.ok(got[2]!.length <= heard + 2, "somebody who left still gets the game");
    });
  }

  it("a hidden answer can't be noticed by anybody else", async () => {
    const { room, people } = await start(["Ann", "Ben", "Cat", "Dan"]);
    room.beatMs = 400;
    setTable(room, [[dot(3)], [dot(3), dot(3)]]);
    act(people[0], { type: "DISCARD", tile: dot(3) });
    await until(() => see(people[1]).asked && st(people[3]).step === "CALL");
    await sleep(40);
    const before = JSON.stringify(st(people[3]).toJSON());
    const bytes = record(people[3]);
    act(people[1], { type: "SKIP" });
    await until(() => see(people[1]).answer?.type === "SKIP");
    await sleep(60);
    assert.equal(JSON.stringify(st(people[3]).toJSON()), before);
    assert.deepEqual(bytes.filter((b) => !b.includes("keepalive")), [], "not even an empty update");
    assert.equal(st(people[3]).step, "CALL");
  });

  it("says why an action isn't allowed, and ignores rubbish", async () => {
    const { room, people: [ann], refused } = await start(["Ann"]);
    act(ann, { type: "DISCARD", tile: 0 });
    ann.send(MahjonggMsg.ACT, { type: "PASS", tiles: "all" });
    ann.send(MahjonggMsg.ACT, null);
    act(ann, { type: "PASS", tiles: see(ann).rack.slice(0, 2) });
    await until(() => refused[0]!.length === 4);
    assert.deepEqual(refused[0]!.map((r) => r.code), ["NOT_NOW", "BAD_REQUEST", "BAD_REQUEST", "NO_BLIND"]);
    assert.equal(room.engine!.charleston.chosen[room.seatOrder.indexOf(ann.sessionId)], null);
  });

  it("everyone passes at once; the table shows who is still choosing, not what", async () => {
    const { room, people } = await start(["Ann", "Ben", "Cat", "Dan"]);
    for (const p of people.slice(0, 3)) act(p, M.suggest(see(p))!.action);
    await until(() => [...st(people[3]).seats].filter((s) => s.choosing).length === 1);
    assert.equal(st(people[3]).seats[3]!.choosing, true);
    assert.deepEqual(see(people[0]).answer!.type, "PASS");
    act(people[3], M.suggest(see(people[3]))!.action);
    await until(() => st(people[0]).charlestonStep === 1);
    assert.equal(see(people[1]).passes[0]!.from, 0);
    assert.equal(room.engine!.charleston.step, 1);
  });

  it("the rules decide a discard, not who taps first", async () => {
    const { room, people, refused } = await start(["Ann", "Ben", "Cat", "Dan"]);
    room.beatMs = 60;
    const J = M.JOKER;
    setTable(room, [[dot(3)], [dot(3), J, J], [], [dot(3), J, J]]);
    await until(() => st(people[0]).step === "TURN");
    act(people[0], { type: "DISCARD", tile: dot(3) });
    await until(() => see(people[3]).asked);
    // The state shows a tile to decide about, and nothing about who could use it.
    assert.ok([...st(people[2]).seats].every((s) => !s.choosing));
    assert.equal(see(people[2]).asked, false);
    act(people[3], { type: "CALL", tiles: [J, J] });
    await until(() => see(people[3]).answer?.type === "CALL");
    await sleep(120);
    assert.equal(st(people[0]).step, "CALL", "Ben plays sooner, so the game waits for him");
    act(people[1], { type: "CALL", tiles: [dot(3), J] });
    await until(() => st(people[0]).step === "TURN");
    assert.equal(st(people[0]).turnSeat, 1);
    assert.deepEqual([...st(people[2]).seats[1]!.exposures[0]!.tiles], [dot(3), dot(3), J]);
    act(people[3], { type: "CALL", tiles: [J, J] });
    await until(() => refused[3]!.length === 1);
  });

  it("every discard lies there for the same beat, even when nobody can use it", async () => {
    const { room, people } = await start(["Ann", "Ben", "Cat", "Dan"]);
    room.beatMs = 250;
    setTable(room, [[M.SOUTH]]);
    room.engine!.seats.forEach((p, i) => assert.ok(i === 0 || !p.rack.includes(M.JOKER)));
    act(people[0], { type: "DISCARD", tile: M.SOUTH });
    await until(() => st(people[1]).step === "CALL");
    await sleep(120);
    assert.equal(st(people[1]).windowTile, M.SOUTH);
    await until(() => st(people[1]).step === "DRAW");
    assert.equal(st(people[1]).turnSeat, 1);
    act(people[1], { type: "DRAW" });
    await until(() => see(people[1]).rack.length === 14);
  });

  it("'only ask me about tiles that help' lets the others go by itself", async () => {
    const { room, people: [ann, ben] } = await start(["Ann", "Ben", "Cat", "Dan"]);
    // Ben collects pairs; calling a third 3 would ruin that.
    const pairs = [1, 2, 3].flatMap((n) => [M.numberTile("bam", n), M.numberTile("bam", n), dot(n), dot(n)]);
    ben.send(MahjonggMsg.ASK, { ask: "helpful" });
    await until(() => (st(ann).players.get(ben.sessionId) as any).ask === "helpful");
    setTable(room, [[dot(3)], pairs]);
    room.engine!.seats.forEach((p) => assert.ok(!p.rack.includes(M.JOKER)));
    act(ann, { type: "DISCARD", tile: dot(3) });
    await until(() => st(ann).step === "DRAW" && st(ann).turnSeat === 1);
    assert.equal(st(ann).discards.length, 1);
  });

  it("a refresh keeps your rack; a drop is played for after a while; the seat stays yours", async () => {
    const { room, people: [ann, ben] } = await start(["Ann", "Ben"]);
    room.awayWaitMs = 200;
    const rack = see(ben).rack;
    const { reconnectionToken } = ben;
    ben.connection.close(4010);
    await until(() => !st(ann).players.get(ben.sessionId)!.connected);
    act(ann, M.suggest(see(ann))!.action);
    await sleep(80);
    assert.equal(room.engine!.charleston.step, 0, "it waits a little for Ben");
    await until(() => room.engine!.charleston.step === 1);
    const back = await colyseus.sdk.reconnect(reconnectionToken);
    back.onMessage("*", () => {});
    await until(() => !!see(back));
    assert.equal(see(back).seat, 1);
    assert.equal(see(back).rack.length, rack.length);
    assert.equal(see(back).passes.length, 1);
  });

  it("when somebody leaves, a computer plays on; a newcomer needs the host's yes", async () => {
    const { room, people: [ann, ben] } = await start(["Ann", "Ben"]);
    await ben.leave();
    await until(() => st(ann).seats[1]!.computer);
    assert.equal(st(ann).phase, Phase.PLAYING);
    assert.equal(st(ann).seats[1]!.sessionId, "");
    act(ann, M.suggest(see(ann))!.action);
    await until(() => st(ann).charlestonStep === 1);
    await assert.rejects(colyseus.sdk.joinById(room.roomId, { nickname: "Eve" }));
    const eve = await letIn(colyseus.sdk, room, ann, "Eve", 1);
    eve.onMessage("*", () => {});
    await until(() => !!see(eve));
    assert.equal(see(eve).seat, 1);
    assert.deepEqual(see(eve).rack, room.engine!.seats[1]!.rack);
    assert.equal(st(ann).seats[1]!.nickname, "Eve");
    assert.equal(st(ann).seats[1]!.computer, false);
  });

  it("the table ends when the last person leaves", async () => {
    const { room, people: [ann] } = await start(["Ann"]);
    await ann.leave();
    await until(() => room.state.phase === Phase.ENDED);
    assert.equal(room.state.endReason, "abandoned");
  });

  it("pausing stops the clock and every move, for everyone", async () => {
    const { room, people: [ann, ben], refused } = await start(["Ann", "Ben"], { clock: "quick" });
    (room as any).askedAt -= 36_500; // one second left of the 37.5 to pass
    (room as any).refresh();
    ben.send(MahjonggMsg.PAUSE, { on: true });
    await until(() => st(ann).pausedBy === ben.sessionId);
    act(ann, M.suggest(see(ann))!.action);
    await until(() => refused[0]!.length === 1);
    assert.match(refused[0]![0]!.text, /paused/);
    await sleep(1300);
    assert.equal(room.engine!.charleston.step, 0);
    const left = st(ann).deadline - st(ann).now;
    assert.ok(left > 0 && left < 1200, `${left}`);
    ann.send(MahjonggMsg.PAUSE, { on: false });
    await until(() => st(ann).pausedBy === "");
    await until(() => room.engine!.charleston.step === 1, 3000); // time ran out: the helper's three went
  });

  it("a learning table has no clock, and nothing moves while nobody is connected", async () => {
    const { room, people: [ann] } = await start(["Ann"]);
    assert.equal(st(ann).deadline, 0);
    (room as any).askedAt -= 3_600_000;
    (room as any).refresh();
    await sleep(100);
    assert.equal(room.engine!.charleston.step, 0);
    setTable(room, [], 1); // a computer's turn, but Ann is about to vanish
    room.botDelayMs = 100;
    (room as any).refresh();
    ann.connection.close(4010);
    await until(() => !room.state.players.get(ann.sessionId)!.connected);
    const count = room.engine!.discards.length;
    await sleep(250);
    assert.ok(room.engine!.discards.length <= count);
  });

  it("strict tables let you get it wrong, over the wire", async () => {
    const { room, people: [ann, ben] } = await start(["Ann", "Ben", "Cat", "Dan"], { safetyNet: false });
    setTable(room, [[dot(3)], [dot(4), dot(5)]]);
    act(ann, { type: "DISCARD", tile: dot(3) });
    await until(() => see(ben).asked);
    act(ben, { type: "CALL", tiles: [dot(4), dot(5)] });
    await until(() => see(ben).answer !== null);
    for (const p of [2, 3]) room.engine!.window!.answers[p] = { type: "SKIP" };
    (room as any).refresh();
    await until(() => st(ann).turnSeat === 1);
    act(ann, { type: "CHALLENGE", seat: 1 }); // too soon: Ben may still put it right
    await sleep(40);
    assert.equal(st(ann).seats[1]!.dead, false);
    act(ben, { type: "DISCARD", tile: see(ben).rack[0]! });
    await until(() => st(ann).step === "CALL");
    act(ann, { type: "CHALLENGE", seat: 1 });
    await until(() => st(ann).seats[1]!.dead);
    act(ann, { type: "CHALLENGE", seat: 2 }); // shows nothing: refused
    await sleep(40);
    assert.equal(st(ann).seats[2]!.dead, false);
  });

  it("only the host changes the table, only in the lobby, only to real settings", async () => {
    const room = (await colyseus.createRoom(MAHJONGG, {})) as any;
    const ann: any = await colyseus.connectTo(room, { nickname: "Ann" });
    const ben: any = await colyseus.connectTo(room, { nickname: "Ben" });
    ann.send(MahjonggMsg.CONFIG, { hands: 8, cardId: "constructor", clock: "toString", level: "god", safetyNet: "no" });
    ben.send(MahjonggMsg.CONFIG, { hands: 16 });
    ann.send(LobbyMsg.ADD_BOT, { level: "hard" });
    await until(() => room.state.players.size === 3 && room.state.config.hands === 8);
    await sleep(40);
    assert.deepEqual(room.state.config.toJSON(), { cardId: "first-light", hands: 8, safetyNet: true, clock: "none", level: "easy" });
    const bot = [...room.state.players.values()].find((p: any) => p.isBot);
    assert.equal(bot.level, "hard");
    ann.send(MahjonggMsg.LEVEL, { sessionId: bot.sessionId, level: "medium" });
    await until(() => bot.level === "medium");
    ann.send(LobbyMsg.START);
    await until(() => room.state.phase === Phase.PLAYING);
    ann.send(MahjonggMsg.CONFIG, { hands: 1 });
    await sleep(40);
    assert.equal(room.state.config.hands, 8);
  });

  it("everybody picks their own emblem, and only a real one", async () => {
    const room = (await colyseus.createRoom(MAHJONGG, {})) as any;
    const ann: any = await colyseus.connectTo(room, { nickname: "Ann" });
    const ben: any = await colyseus.connectTo(room, { nickname: "Ben" });
    ann.send(MahjonggMsg.EMBLEM, { tile: 5 });
    ann.send(MahjonggMsg.EMBLEM, null);
    ben.send(MahjonggMsg.EMBLEM, { tile: 33 });
    await until(() => room.state.players.get(ben.sessionId).emblem === 33);
    assert.equal(room.state.players.get(ann.sessionId).emblem, 34);
    const cal: any = await colyseus.connectTo(room, { nickname: "Cal" });
    assert.equal(room.state.players.get(cal.sessionId).emblem, 0, "a newcomer gets a free one");
  });

  it("computers play as themselves when the host likes that, each with their own emblem", async () => {
    const { room } = await start(["Ann"], { level: "themselves" });
    const bots = [...room.state.players.values()].filter((p: any) => p.isBot) as any[];
    assert.deepEqual(bots.map((b) => [b.nickname, b.level]), [["Junie", "easy"], ["Mae", "medium"], ["Otis", "hard"]]);
    const emblems = [...room.state.players.values()].map((p: any) => p.emblem);
    assert.equal(new Set(emblems).size, 4);
    assert.ok(bots.every((b) => !MAHJONGG_EMBLEMS.includes(b.emblem)));
  });

  it("the host saves mid-game and opens it at a new table", async () => {
    const { room, people: [ann] } = await start(["Ann"], { hands: 4, clock: "relaxed", level: "hard" });
    await play(room, [ann], () => room.engine!.discards.length > 5);
    ann.send(MahjonggMsg.PAUSE, { on: true });
    await until(() => st(ann).pausedBy !== "");
    let blob: any;
    ann.onMessage(ServerMsg.SAVE_DATA, (b: any) => (blob = b));
    ann.send(LobbyMsg.SAVE);
    await until(() => !!blob);
    const before = structuredClone(room.engine!);

    const next = (await colyseus.createRoom(MAHJONGG, {})) as any as MahjonggRoom;
    next.botDelayMs = 60_000;
    next.beatMs = 60_000;
    const again: any = await colyseus.connectTo(next as any, { nickname: "Ann" });
    again.onMessage("*", () => {});
    again.send(LobbyMsg.LOAD, { ...blob, locked: blob.locked.slice(4) });
    await sleep(40);
    assert.equal(next.state.loadedSave, "");
    again.send(LobbyMsg.LOAD, blob);
    await until(() => next.state.loadedSave !== "");
    assert.equal(next.state.players.size, 4);
    assert.equal(next.state.config.clock, "relaxed");
    again.send(LobbyMsg.START);
    await until(() => !!st(again).step && !!see(again));
    assert.deepEqual(next.engine, before);
    assert.deepEqual(see(again).rack, before.seats[see(again).seat]!.rack);
    assert.equal(parseMine(st(again).seats[1])?.rack, undefined);
  });

  it("'wait' holds a discard for a while, for everybody to see", async () => {
    const { room, people } = await start(["Ann", "Ben", "Cat", "Dan"]);
    room.beatMs = 100;
    room.holdMs = 500;
    setTable(room, [[M.SOUTH]]);
    act(people[0], { type: "DISCARD", tile: M.SOUTH });
    await until(() => st(people[2]).step === "CALL");
    act(people[2], { type: "WAIT" });
    await until(() => st(people[0]).windowWaits[2] === true);
    await sleep(200);
    assert.equal(st(people[0]).step, "CALL");
    await until(() => st(people[0]).step === "DRAW");
  });

  it("looks back at your own hand only", async () => {
    const { room, people: [ann, ben] } = await start(["Ann", "Ben"], { cardId: "first-light" });
    let back = undefined as any;
    ann.onMessage(MahjonggMsg.LOOK_BACK, (x: any) => (back = x));
    ann.send(MahjonggMsg.LOOK_BACK);
    await sleep(40);
    assert.ok(!back, "not while the hand is on");
    await play(room, [ann, ben], () => room.engine!.phase === "HAND_OVER");
    ann.send(MahjonggMsg.LOOK_BACK);
    await until(() => !!back);
    assert.equal(back.dealt.length, room.engine!.east === see(ann).seat ? 14 : 13);
    assert.equal(back.draws.length, back.events.filter((e: any) => e.type === "DREW" && e.seat === see(ann).seat).length);
    assert.equal(back.events.at(-1).type, "HAND_OVER");
    assert.ok(back.passes.length >= 3);
  });

  it("a League card stays on the server: its lines are never sent, the helper answers about your own rack", async () => {
    const line = (groups: string) => ({ groups, x: "X", points: 25 });
    M.addSecretCard(checkCard({ id: "made-up", name: "Made-up", sections: [{ name: "First Part", hands: [line("4:F 3:na 4:n+1b 3:n+2c"), line("4:na 4:nb 3:nc 3:F"), line("4:na 3:n+1a 3:n+1b 4:n+2b")] }] }).card!);
    try {
      const room = (await colyseus.createRoom(MAHJONGG, { seed: 3 })) as any as MahjonggRoom;
      Object.assign(room, { botDelayMs: 3, beatMs: 6 });
      (room as any).setPatchRate(8);
      const ann: any = await colyseus.connectTo(room as any, { nickname: "Ann" });
      ann.onMessage("*", () => {});
      listen(ann);
      let help: M.Help | null = null;
      ann.onMessage(MahjonggMsg.HELP, (h: M.Help) => (help = h));
      const got = record(ann);
      await until(() => JSON.parse(st(ann).secretCards ?? "[]")[0]?.id === "made-up");
      ann.send(MahjonggMsg.CONFIG, { cardId: "made-up", level: "medium" });
      await until(() => st(ann).secretCard);
      ann.send(LobbyMsg.START);
      await sleep(40);
      assert.equal(st(ann).phase, Phase.LOBBY, "first say that you own the card");
      ann.send(MahjonggMsg.OWN_CARD, { have: true });
      ann.send(LobbyMsg.START);
      await until(() => st(ann).phase === Phase.PLAYING && !!see(ann));
      const end = Date.now() + 12_000;
      const over = () => room.engine!.phase === "HAND_OVER" || room.engine!.phase === "MATCH_OVER";
      while (!over()) {
        assert.ok(Date.now() < end);
        if (see(ann).asked) {
          help = null;
          ann.send(MahjonggMsg.HELP);
          await until(() => help !== null);
          // The table may have gone on while the help was on its way: then there's nothing to do, or only "ready".
          const action = help!.suggestion?.action;
          if (action && !over()) act(ann, action);
        }
        await sleep(12);
      }
      await sleep(30);
      const all = got.join("");
      for (const secret of ["n+1", "4:F", '"ways"', '"missing"', '"notation"', '"printed"', '"tip"']) assert.ok(!all.includes(secret), secret);
      assert.match(all, /First Part, line [123]/);
      const win = parseResult(st(ann))!.win;
      if (win) assert.match(win.handName, /^First Part, line [123]$/);
      // A save says which card, not what's on it; without the card it doesn't open.
      const blob = (room as any).serializeSave();
      assert.ok(parseSave(blob));
      M.removeSecretCards();
      assert.equal(parseSave(blob), null);
    } finally {
      M.removeSecretCards();
    }
  });

  it("reads the card file, and does without it", () => {
    const dir = mkdtempSync(join(tmpdir(), "mj-"));
    const file = join(dir, "card.json");
    assert.deepEqual(loadSecretCards(file), { cards: [], problems: [] });
    writeFileSync(file, '{ "id": "x", oops 4:F 3:1a');
    assert.deepEqual(loadSecretCards(file).problems, ["the card file can't be read"]);
    const card = (id: string, points: number, more = {}) => ({ id, name: `Card ${id}`, ...more, sections: [{ name: "Part", hands: [{ groups: "4:F 4:1a 4:2a 2:3a", x: "C", points }] }] });
    writeFileSync(file, JSON.stringify([card("one", 25), card("two", 0), card("lantern", 25)]));
    const { cards, problems } = loadSecretCards(file);
    assert.deepEqual(cards, [{ id: "one", name: "Card one", year: 0, until: "" }]);
    assert.deepEqual(problems, ["card 2, section 1, line 1: points", "card 3, its id is taken"]);
    writeFileSync(file, JSON.stringify([card("old", 25, { year: 2030, until: "2031-04-01" }), card("next", 25, { year: 2031, until: "2032-04-01" }), card("bad", 25, { until: "spring" })]));
    assert.deepEqual(loadSecretCards(file).problems, ["card 3, until: a date like 2031-04-01"]);
    assert.deepEqual(M.listSecretCards("2030-12-25").map((c) => c.id), ["next", "old"]);
    assert.deepEqual(M.listSecretCards("2031-04-01").map((c) => c.id), ["next", "old"]);
    assert.deepEqual(M.listSecretCards("2032-05-01").map((c) => c.id), ["next", "old"]);
    M.removeSecretCards();
    rmSync(dir, { recursive: true });
  });

  it("alone with computers, a sleeping tablet keeps the table for longer", async () => {
    const { room, people: [ann] } = await start(["Ann"]);
    room.reconnectionGraceSeconds = 0.2;
    const { reconnectionToken } = ann;
    ann.connection.close(4010);
    await sleep(500);
    assert.equal(room.state.phase, Phase.PLAYING);
    const back: any = await colyseus.sdk.reconnect(reconnectionToken);
    back.onMessage("*", () => {});
    await until(() => !!see(back));
  });

  it("somebody who dropped before the start doesn't hold up the table", async () => {
    const room = (await colyseus.createRoom(MAHJONGG, { seed: 3 })) as any as MahjonggRoom;
    Object.assign(room, { botDelayMs: 4, beatMs: 8, awayWaitMs: 100 });
    const ann: any = await colyseus.connectTo(room as any, { nickname: "Ann" });
    const ben: any = await colyseus.connectTo(room as any, { nickname: "Ben" });
    for (const p of [ann, ben]) p.onMessage("*", () => {});
    ben.connection.close(4010);
    await until(() => !room.state.players.get(ben.sessionId)!.connected);
    ann.send(LobbyMsg.START);
    await until(() => !!see(ann));
    act(ann, M.suggest(see(ann))!.action);
    await until(() => room.engine!.charleston.step === 1);
  });

  it("refreshing again and again doesn't beat the clock", async () => {
    const { room, people: [, ben] } = await start(["Ann", "Ben"], { clock: "quick" });
    room.awayWaitMs = 300;
    (room as any).askedAt -= 60_000;
    let last = ben;
    const from = Date.now();
    while (room.engine!.charleston.chosen[1] === null && room.engine!.charleston.step === 0) {
      assert.ok(Date.now() - from < 1500, "still waiting for Ben");
      const { reconnectionToken } = last;
      last.connection.close(4010);
      await until(() => !room.state.players.get(ben.sessionId)!.connected);
      last = await colyseus.sdk.reconnect(reconnectionToken);
      last.onMessage("*", () => {});
      await sleep(40);
    }
  });

  it("a win from a leaver's old seat isn't credited to a newcomer", async () => {
    const { room, people: [ann, ben, cat] } = await start(["Ann", "Ben", "Cat"]);
    await ben.leave();
    await cat.leave();
    await until(() => st(ann).seats[1]!.computer && st(ann).seats[2]!.computer);
    const zoe = await letIn(colyseus.sdk, room, ann, "Zoe", 2);
    zoe.onMessage("*", () => {});
    await until(() => !!see(zoe));
    const petals = [...new Array(4).fill(M.FLOWER), 0, 0, 0, 10, 10, 10, 10, 20, 20, 20];
    setTable(room, [[], petals], 1); // the computer in Ben's old seat wins
    await until(() => room.engine!.phase === "HAND_OVER");
    act(ann, { type: "READY" });
    act(zoe, { type: "READY" });
    await until(() => st(zoe).phase === Phase.ENDED);
    assert.equal(st(zoe).winnerName, "Ben");
    assert.notEqual(st(zoe).endReason, `win:${st(zoe).players.get(zoe.sessionId)!.seat}`);
  });

  it("shows how a hand ended until everyone is ready", async () => {
    const { room, people: [ann, ben] } = await start(["Ann", "Ben"], { hands: 4 });
    const petals = [...new Array(4).fill(M.FLOWER), 0, 0, 0, 10, 10, 10, 10, 20, 20, 20];
    setTable(room, [petals]);
    act(ann, { type: "MAHJONGG" });
    await until(() => st(ben).step === "HAND_OVER");
    const result = parseResult(st(ben))!;
    assert.equal(result.win!.handId, "petals");
    assert.deepEqual([...st(ben).seats].map((s) => s.score), result.paid);
    act(ann, { type: "READY" });
    await sleep(60);
    assert.equal(st(ben).step, "HAND_OVER");
    act(ben, { type: "READY" });
    await until(() => st(ben).hand === 2);
    assert.equal(st(ben).east, 1);
    assert.equal(st(ben).result, "");
  });
});
