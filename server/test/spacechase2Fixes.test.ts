// Space Chase (v2): one test per bug from the December 2026 review, plus the
// movement history. Each failed on the code before the fix.
import assert from "node:assert/strict";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { defineRoom, defineServer } from "colyseus";
import { LobbyMsg, Phase, SC2_CARD_INFO, SC2Msg, type SC2Player, ServerMsg, SPACE_CHASE_2, SpaceChase2Engine as SC2 } from "@backbone/shared";
import { describeEvent } from "../src/games/spacechase2/eventText.js";
import { parseSave, serializeSave } from "../src/games/spacechase2/save.js";
import { SpaceChase2Room } from "../src/games/spacechase2/SpaceChase2Room.js";
import { makeTransport, MAX_MESSAGE_BYTES } from "../src/transport.js";
import { sleep, until } from "./StubRoom.js";

const CARD = (k: keyof typeof SC2_CARD_INFO) => SC2_CARD_INFO[k].id;
const makeConfig = () => defineServer({ transport: makeTransport(), rooms: { [SPACE_CHASE_2]: defineRoom(SpaceChase2Room) } });
/** The browser player `i` is on. */
const deviceOf = (i: number) => String(i).padStart(32, "0");

type SdkRoom = Awaited<ReturnType<ColyseusTestServer["connectTo"]>>;

/** A race in progress with p0 to act, everyone on Start. */
function race(n = 2): SC2.GameState {
  const looks = ["cobalt_dart", "solar_gold", "turbo_teal"] as const;
  let s = SC2.createGame(
    {
      players: Array.from({ length: n }, (_, i) => ({
        id: `p${i}`,
        nickname: `P${i}`,
        shipDesign: "star_lance" as const,
        colorScheme: looks[i]!,
        ability: null,
      })),
      settings: { abilitiesOn: false },
    },
    5,
  );
  s.forcedDice.push(...[6, 6, 5, 5, 4, 4].slice(0, n * 2));
  for (let i = 0; i < n; i++) s = SC2.applyAction(s, { type: "ROLLOFF", playerId: `p${i}` }).state;
  return s;
}
function topCard(e: SC2.GameState, id: number): void {
  for (const pile of [e.deck, e.discard]) if (pile.includes(id)) pile.splice(pile.indexOf(id), 1);
  e.deck.push(id);
}
const texts = (events: SC2.GameEvent[]) => events.map((e) => describeEvent(e, (id) => (id ?? "").toUpperCase())?.text).filter(Boolean) as string[];
function draw(s: SC2.GameState, card: keyof typeof SC2_CARD_INFO): SC2.ApplyResult {
  topCard(s, CARD(card));
  return SC2.applyAction(s, { type: "DRAW", playerId: "p0" });
}

describe("spacechase2 review fixes - rules", () => {
  it("8: a timeout never sends you backward; an attack picks a random other player", () => {
    const s = race(3);
    s.players[0]!.position = 90;
    const back = draw(s, "space_permit").state;
    assert.equal(back.awaiting?.kind, "choose_player");
    const a = SC2.defaultAction(back, "p0") as { targetId: string };
    assert.notEqual(a.targetId, "p0", "from 90, space 30 is a punishment");
    const t = race(3);
    t.players[0]!.position = 3;
    const ahead = draw(t, "space_permit").state;
    assert.equal((SC2.defaultAction(ahead, "p0") as { targetId: string }).targetId, "p0", "from 3 it helps");
    const u = race(3);
    const attack = draw(u, "blaster").state;
    const picks = new Set([0, 0.99].map((r) => (SC2.defaultAction(attack, "p0", () => r) as { targetId: string }).targetId));
    assert.deepEqual([...picks].sort(), ["p1", "p2"]);
  });

  it("10: a hit on a ship at Start says it is safe", () => {
    const mid = draw(race(), "blaster").state;
    const hit = SC2.applyAction(mid, { type: "CHOOSE_PLAYER", playerId: "p0", targetId: "p1" });
    assert.ok(texts(hit.events).includes("P1 is safe on Start."));
    assert.ok(texts(draw(race(), "asteroid").events).includes("P0 is safe on Start."));
    assert.equal(texts(draw(race(), "meteor_shower").events).filter((t) => t.includes("safe on Start")).length, 1);
    const some = race();
    some.players[1]!.position = 30;
    assert.ok(!texts(draw(some, "meteor_shower").events).some((t) => t.includes("safe")), "somebody moved: no need to say it");
  });

  it("17: a block is announced once", () => {
    const s = race();
    const i = s.deck.indexOf(CARD("shield_generator"));
    s.deck.splice(i, 1);
    s.players[1]!.shield = true;
    s.players[1]!.position = 40;
    const mid = SC2.applyAction(draw(s, "blaster").state, { type: "CHOOSE_PLAYER", playerId: "p0", targetId: "p1" }).state;
    const done = SC2.applyAction(mid, { type: "SHIELD", playerId: "p1", answer: "block" });
    assert.equal(texts(done.events).filter((t) => t.includes("Shield Generator")).length, 1);
  });

  it("18: no more 'loses 0 turns'", () => {
    const text = texts([{ type: "LOSE_TURNS", player: "p1", amount: 0, total: 3, by: "p0" }])[0]!;
    assert.equal(text, "P1 is already losing 3 turns.");
  });

  it("19: a swap between two ships on Start is not a swap", () => {
    const first = draw(race(), "worm_hole");
    const events = first.state.awaiting?.kind === "choose_player" ? SC2.applyAction(first.state, { type: "CHOOSE_PLAYER", playerId: "p0", targetId: "p1" }).events : first.events;
    assert.ok(!events.some((e) => e.type === "SWAP"));
    assert.ok(texts(events).some((t) => t.includes("nothing to swap")));
  });

  it("6: a save loads after a third 6-7 card", () => {
    const s = race();
    s.players[0]!.sixSevenCount = 3;
    const seats = s.players.map((p) => ({ nickname: p.nickname, isBot: false, gone: false }));
    assert.ok(parseSave(JSON.parse(JSON.stringify(serializeSave({ engine: s, seats })))));
  });

  it("history in a save: old saves load without one, a tampered one is dropped", () => {
    const s = race();
    const seats = s.players.map((p) => ({ nickname: p.nickname, isBot: false, gone: false }));
    const entry = { round: 1, turn: 1, owner: "p0", type: "DICE", player: "p0", target: "", card: 0, from: 0, to: 0, amount: 5, dice: [2, 3], detail: "move" };
    const blob = JSON.parse(JSON.stringify(serializeSave({ engine: s, seats, history: [entry] })));
    assert.deepEqual(parseSave(blob)!.history, [entry]);
    const old = JSON.parse(JSON.stringify(blob));
    delete old.history;
    assert.deepEqual(parseSave(old)!.history, []);
    for (const bad of [{ ...entry, type: "HACK" }, { ...entry, player: "p9" }, { ...entry, detail: "<img>" }, { ...entry, dice: [9] }]) {
      const got = parseSave({ ...blob, history: [bad] });
      assert.ok(got, "the race itself still loads");
      assert.deepEqual(got!.history, []);
    }
  });
});

describe("spacechase2 review fixes - room", () => {
  let colyseus: ColyseusTestServer<any>;
  before(async () => {
    colyseus = await boot(makeConfig());
  });
  after(async () => colyseus.shutdown());
  beforeEach(async () => await colyseus.cleanup());

  async function started(humans: number, tune?: (r: SpaceChase2Room) => void) {
    const room = (await colyseus.createRoom(SPACE_CHASE_2, {})) as unknown as SpaceChase2Room;
    const clients: SdkRoom[] = [];
    for (let i = 0; i < humans; i++) clients.push(await colyseus.connectTo(room as any, { nickname: `Player${i}`, deviceId: deviceOf(i) }));
    room.botDelayOverrideMs = 20;
    room.animationScale = 0;
    room.state.config.choiceTimerSeconds = 0;
    tune?.(room);
    for (const c of clients) c.send(SC2Msg.PICK, { ready: true });
    await until(() => [...room.state.players.values()].every((p) => (p as SC2Player).ready));
    clients[0]!.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING && !!room.engine);
    room.engine.forcedDice.push(...[6, 6, 5, 5, 4, 4].slice(0, humans * 2));
    // One at a time: messages from different connections can arrive in any order.
    for (const c of clients) {
      const before = room.engine;
      c.send(SC2Msg.ACTION, { type: "ROLLOFF" });
      await until(() => room.engine !== before);
    }
    await until(() => room.engine.phase === "playing");
    return { room, clients };
  }

  it("3: a 2-player race flies on when one leaves, and they get their ship back", async () => {
    const { room, clients } = await started(2);
    await clients[1]!.leave(true);
    await until(() => room.state.players.size === 1);
    await sleep(100);
    assert.equal(room.state.phase, Phase.PLAYING);
    assert.equal(room.state.ships[1]!.autopilot, true);
    room.engine.forcedDice.push(1, 2); // no doubles: the turn passes to the empty ship
    clients[0]!.send(SC2Msg.ACTION, { type: "ROLL" });
    await until(() => [...room.state.events].some((e) => e.player === "p1" && (e.type === "DICE" || e.type === "CARD_DRAWN")), 4000);
    const back = await colyseus.connectTo(room as any, { nickname: "Player1", deviceId: deviceOf(1) });
    await until(() => room.state.ships[1]!.sessionId === back.sessionId);
  });

  it("3: the race is over once nobody is left, and a save of it can start with one person", async () => {
    const { room, clients } = await started(2);
    await clients[1]!.leave(true);
    await until(() => room.state.players.size === 1);
    let blob: unknown = null;
    clients[0]!.onMessage(ServerMsg.SAVE_DATA, (m) => (blob = m));
    clients[0]!.send(LobbyMsg.SAVE, {});
    await until(() => blob !== null);
    const room2 = (await colyseus.createRoom(SPACE_CHASE_2, {})) as unknown as SpaceChase2Room;
    const host = await colyseus.connectTo(room2 as any, { nickname: "Player0" });
    host.send(LobbyMsg.START, {});
    await sleep(80);
    assert.equal(room2.state.phase, Phase.LOBBY, "a new race still needs 2");
    host.send(LobbyMsg.LOAD, blob);
    await until(() => room2.state.loadedSave !== "");
    host.send(LobbyMsg.START, {});
    await until(() => room2.state.phase === Phase.PLAYING);
    assert.ok(room2.state.history.length > 0, "the history came along");
  });

  it("6: the host is told when a save can't be opened", async () => {
    const room = (await colyseus.createRoom(SPACE_CHASE_2, {})) as unknown as SpaceChase2Room;
    const host = await colyseus.connectTo(room as any, { nickname: "Player0" });
    let told = false;
    host.onMessage("spacechase2/load-failed", () => (told = true));
    host.send(LobbyMsg.LOAD, { version: 1 });
    await until(() => told);
  });

  it("a full-length save, with the longest history, still loads over the wire", async () => {
    const { room, clients } = await started(2);
    for (let i = 0; i < 300; i++) (room as any).pushEvent({ type: "MOVE", player: "p1", target: "", card: CARD("the_moon"), from: 45, to: 50, amount: 0, dice: [], detail: "card", text: "" });
    let blob: any = null;
    clients[0]!.onMessage(ServerMsg.SAVE_DATA, (m) => (blob = m));
    clients[0]!.send(LobbyMsg.SAVE, {});
    await until(() => blob !== null);
    assert.equal(blob.history.length, 240);
    const size = JSON.stringify(blob).length;
    assert.ok(size > 4096 && size < MAX_MESSAGE_BYTES / 2, `plenty of room to spare (${size})`);
    const room2 = (await colyseus.createRoom(SPACE_CHASE_2, {})) as unknown as SpaceChase2Room;
    const host = await colyseus.connectTo(room2 as any, { nickname: "Player0" });
    host.send(LobbyMsg.LOAD, blob);
    await until(() => room2.state.loadedSave !== "");
    assert.equal(room2.state.players.size, 1, "still connected");
  });

  // Who else may take the other empty ship is up to the host: see seatReturn.test.ts.
  it("coming back gets you your own ship, not the first empty one", async () => {
    const { room, clients } = await started(3);
    await clients[1]!.leave(true);
    await clients[2]!.leave(true);
    await until(() => room.state.players.size === 1);
    const back = await colyseus.connectTo(room as any, { nickname: "player2", deviceId: deviceOf(2) });
    await until(() => room.state.ships[2]!.sessionId === back.sessionId);
    assert.equal(room.state.ships[1]!.sessionId, "");
    await assert.rejects(colyseus.sdk.joinById(room.roomId, { nickname: "Someone" }), /Ask to take it/);
    assert.equal(room.state.ships[1]!.sessionId, "");
  });

  it("4: a refresh on the winner's screen doesn't end it when nobody else is there", async () => {
    const { room, clients } = await started(2, (r) => (r.revealHoldMs = 1500));
    await clients[1]!.leave(true);
    await until(() => room.state.players.size === 1);
    room.engine.players[0]!.position = 96;
    topCard(room.engine, CARD("the_moon"));
    clients[0]!.send(SC2Msg.ACTION, { type: "DRAW" });
    await until(() => room.state.result.pending);
    await clients[0]!.leave(false);
    await until(() => ![...room.state.players.values()][0]!.connected);
    await sleep(150);
    assert.equal(room.state.result.pending, true);
  });

  it("4: the winner's screen gets its full time after the winning move has been shown", async () => {
    const { room, clients } = await started(2, (r) => (r.revealHoldMs = 1500));
    room.animationScale = 1;
    room.engine.players[0]!.position = 96;
    topCard(room.engine, CARD("the_moon"));
    const t0 = Date.now();
    clients[0]!.send(SC2Msg.ACTION, { type: "DRAW" });
    await until(() => room.state.result.pending);
    const wait = room.state.result.deadline - t0;
    assert.ok(wait > 8000 + 1500, `the card, the move, then the full hold (got ${wait})`);
    clients[0]!.send("spacechase2/card-ok", {});
    await until(() => room.state.result.deadline - t0 < wait - 4000);
    assert.ok(room.state.result.deadline - t0 >= 2800 + 1500, "never less than the card's shortest showing");
  });

  it("4: nobody can hold the others up: the beat still runs out", async () => {
    const { room, clients } = await started(2, (r) => (r.revealHoldMs = 300));
    room.engine.players[0]!.position = 96;
    topCard(room.engine, CARD("the_moon"));
    clients[0]!.send(SC2Msg.ACTION, { type: "DRAW" });
    await until(() => room.state.result.pending);
    await until(() => room.state.phase === Phase.ENDED, 2000);
  });

  it("12: a card waits for its drawer, for a short while, and for nobody else", async () => {
    const { room, clients } = await started(2, (r) => (r.state.config.choiceTimerSeconds = 30));
    room.animationScale = 1;
    topCard(room.engine, CARD("the_moon"));
    clients[0]!.send(SC2Msg.ACTION, { type: "DRAW" });
    await until(() => room.state.events.some((e) => e.type === "CARD_DRAWN"));
    const drawn = [...room.state.events].find((e) => e.type === "CARD_DRAWN")!;
    assert.equal(drawn.amount, 8000);
    await sleep(60);
    const before = room.state.actionDeadline;
    clients[1]!.send("spacechase2/card-ok", {});
    await sleep(80);
    assert.equal(room.state.actionDeadline, before, "only the drawer can say OK");
    clients[0]!.send("spacechase2/card-ok", {});
    await until(() => (room.state as any).cardOkSeq === drawn.seq);
    assert.ok(before - room.state.actionDeadline > 4000, "the next player's clock starts sooner");
  });

  it("13: a deck with nothing to draw counts as empty", async () => {
    const { room, clients } = await started(2);
    room.engine.deck.splice(0);
    room.engine.discard.splice(0);
    clients[0]!.send(SC2Msg.ACTION, { type: "ROLL" });
    await until(() => room.state.ships[0]!.position > 0);
    assert.equal(room.state.deckEmpty, true);
  });

  it("20: the room's creator can't choose the dice", async () => {
    const was = SpaceChase2Room.allowSeed;
    SpaceChase2Room.allowSeed = false;
    try {
      const seeds = new Set<number>();
      for (let i = 0; i < 2; i++) {
        const room = (await colyseus.createRoom(SPACE_CHASE_2, { seed: 7 })) as unknown as SpaceChase2Room;
        const a = await colyseus.connectTo(room as any, { nickname: "A" });
        const b = await colyseus.connectTo(room as any, { nickname: "B" });
        for (const c of [a, b]) c.send(SC2Msg.PICK, { ready: true });
        await until(() => [...room.state.players.values()].every((p) => (p as SC2Player).ready));
        a.send(LobbyMsg.START, {});
        await until(() => !!room.engine);
        seeds.add(room.engine.seed);
      }
      assert.equal(seeds.size, 2);
    } finally {
      SpaceChase2Room.allowSeed = was;
    }
  });

  it("history: filed by round and turn, reaches clients, survives a refresh, stays bounded", async () => {
    const { room, clients } = await started(2);
    room.engine.forcedDice.push(1, 1, 1, 2);
    clients[0]!.send(SC2Msg.ACTION, { type: "ROLL" });
    await until(() => room.engine.players[0]!.position === 2);
    clients[0]!.send(SC2Msg.ACTION, { type: "ROLL" });
    await until(() => room.engine.turn!.playerId === "p1");
    const mine = [...room.state.history].filter((h) => h.owner === "p0" && h.round === 1);
    assert.deepEqual(mine.filter((h) => h.type === "DICE").map((h) => [...h.dice]), [[1, 1], [1, 2]]);
    assert.equal(new Set(mine.map((h) => h.turn)).size, 1, "a bonus roll is the same turn");
    const seen = () => [...((clients[1]!.state as any).history ?? [])].map((h: any) => `${h.seq}${h.type}`).join();
    const truth = () => [...room.state.history].map((h) => `${h.seq}${h.type}`).join();
    await until(() => seen() === truth());
    // A long race: the oldest lines drop off and every client agrees on the rest.
    for (let i = 0; i < 300; i++) (room as any).pushEvent({ type: "TURN_SKIPPED", player: "p1", target: "", card: 0, from: 0, to: 0, amount: 0, dice: [], detail: "", text: "" });
    await until(() => seen() === truth(), 4000);
    assert.equal(room.state.history.length, 240);
  });
});
