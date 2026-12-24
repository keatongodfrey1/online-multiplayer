/**
 * Regression tests for bugs that live in the shared framework, so every game
 * had them: found in the Dot Arena review, December 2026.
 */
import assert from "node:assert";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { defineRoom, defineServer } from "colyseus";
import { ArenaMsg, ConnectionMsg, LobbyMsg, PaperIoMsg, PerfectPalaceEngine, PerfectPalaceMsg, Phase, ServerMsg } from "@backbone/shared";
import { ArenaRoom } from "../src/games/arena/ArenaRoom.js";
import { CatanRoom } from "../src/games/catan/CatanRoom.js";
import { PaperIoRoom } from "../src/games/paperio/PaperIoRoom.js";
import { PerfectPalaceRoom } from "../src/games/perfectpalace/PerfectPalaceRoom.js";
import { SpaceChase2Room } from "../src/games/spacechase2/SpaceChase2Room.js";
import { SplendorRoom } from "../src/games/splendor/SplendorRoom.js";
import { WaterFightRoom } from "../src/games/waterfight/WaterFightRoom.js";
import { sleep, StubRoom, until } from "./StubRoom.js";

class SlowStub extends StubRoom {
  override reconnectionGraceSeconds = 30;
  override rematchSkipSeconds = 0.2;
  finish(seat: number) {
    this.endGame(this.winBySeat(seat));
  }
}

const RECLAIM = {
  splendor: SplendorRoom,
  catan: CatanRoom,
  perfectpalace: PerfectPalaceRoom,
  waterfight: WaterFightRoom,
  spacechase2: SpaceChase2Room,
};

function makeConfig() {
  return defineServer({
    rooms: {
      stub: defineRoom(SlowStub),
      arena: defineRoom(ArenaRoom),
      paperio: defineRoom(PaperIoRoom),
      ...Object.fromEntries(Object.entries(RECLAIM).map(([k, R]) => [k, defineRoom(R)])),
    } as any,
  });
}

describe("shared fixes", () => {
  let colyseus: ColyseusTestServer<any>;
  before(async () => {
    colyseus = await boot(makeConfig());
  });
  after(async () => colyseus.shutdown());
  beforeEach(async () => await colyseus.cleanup());

  async function table(game: string, names: string[], setup: (room: any) => void = () => {}) {
    const room = (await colyseus.createRoom(game, {})) as any;
    const clients = [];
    for (const nickname of names) clients.push((await colyseus.connectTo(room, { nickname })) as any);
    for (const c of clients) c.onMessage("*", () => {});
    setup(room);
    clients[0].send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    return { room, clients };
  }

  for (const game of ["arena", "paperio"]) {
    it(`${game}: waiting on the results screen does not get you dropped`, async () => {
      const { room, clients } = await table(game, ["Ann", "Ben"]);
      room.endGame("draw");
      const before = room.clock.elapsedTime;
      // Far more keepalives than the per-second limit, spread over > 1 second.
      const limit = room.maxMessagesPerSecond;
      room.maxMessagesPerSecond = 30;
      for (let i = 0; i < 60; i++) {
        clients[0].send(ConnectionMsg.HEARTBEAT);
        await sleep(40);
      }
      room.maxMessagesPerSecond = limit;
      assert.ok(room.clock.elapsedTime > before + 1000, "the room clock keeps running");
      assert.strictEqual(room.state.players.get(clients[0].sessionId).connected, true);
    });
  }

  it("a backlog of steering after a wifi hiccup is absorbed", async () => {
    const { room, clients } = await table("paperio", ["Ann", "Ben"]);
    for (let i = 0; i < 200; i++) clients[1].send(PaperIoMsg.STEER, { heading: i / 50 });
    await sleep(300);
    assert.strictEqual(room.state.players.get(clients[1].sessionId).connected, true);
  });

  it("a client dropped for flooding hears about it and keeps its seat when it returns", async () => {
    const { room, clients } = await table("arena", ["Ann", "Ben"]);
    const ben = clients[1];
    ben.reconnection.enabled = false; // drive the return by hand
    const token = ben.reconnectionToken;
    let closed = false;
    ben.onLeave(() => (closed = true));
    for (let i = 0; i < 400; i++) ben.send(ArenaMsg.INPUT, { dx: 1, dy: 0 });
    await until(() => closed); // used to sit on a frozen screen for 3 minutes
    assert.strictEqual(room.state.players.get(ben.sessionId).connected, false);

    const back = (await colyseus.sdk.reconnect(token)) as any;
    back.onMessage("*", () => {});
    await sleep(300); // the library's late close used to hit the new connection
    assert.strictEqual(room.state.players.get(ben.sessionId)?.connected, true);
    assert.ok(back.connection.isOpen);
  });

  it("remembers the winner's name after they leave the results", async () => {
    const { room, clients } = await table("stub", ["Ann", "Ben", "Cal"]);
    room.finish(0);
    await clients[0].leave();
    await until(() => room.state.players.size === 2);
    assert.strictEqual(room.state.winnerName, "Ann");
  });

  it("lets voters start without an idle player, but only after a wait", async () => {
    const { room, clients } = await table("stub", ["Ann", "Ben", "Cal"]);
    let why = "";
    clients[2].onMessage(ServerMsg.KICKED, (p: { reason: string }) => (why = p.reason));
    room.finish(0);
    clients[0].send(LobbyMsg.REMATCH, {});
    await sleep(350);
    assert.strictEqual(room.state.rematchSkippable, false, "one vote of three is not a game");

    clients[1].send(LobbyMsg.REMATCH, {});
    await until(() => room.state.players.get(clients[1].sessionId).wantsRematch);
    clients[1].send(LobbyMsg.REMATCH_SKIP, {});
    await sleep(60);
    assert.strictEqual(room.state.phase, Phase.ENDED, "too early to skip anyone");

    await until(() => room.state.rematchSkippable);
    clients[2].send(LobbyMsg.REMATCH_SKIP, {}); // someone who hasn't voted can't
    await sleep(60);
    assert.strictEqual(room.state.players.size, 3);

    clients[0].send(LobbyMsg.REMATCH_SKIP, {});
    await until(() => room.state.phase === Phase.PLAYING);
    assert.strictEqual(room.state.players.size, 2);
    assert.strictEqual(room.state.rematchSkippable, false);
    await until(() => why === "rematch");
  });

  it("a full table says so", async () => {
    const { room } = await table("splendor", ["Ann", "Ben", "Cal", "Dee"]);
    await assert.rejects(colyseus.sdk.joinById(room.roomId, { nickname: "Eve" }), /full/);
  });

  it("nobody can take the name of someone who is still connected", async () => {
    const { room } = await table("splendor", ["Ann", "Ben"]);
    await assert.rejects(colyseus.sdk.joinById(room.roomId, { nickname: "ben" }), /already called/);
  });

  for (const game of Object.keys(RECLAIM)) {
    // Two players: the hardest case, as the table may never dip below the minimum.
    for (const names of [["Ann", "Ben"], ["Ann", "Ben", "Cal", "Dee"]]) {
      it(`${game} (${names.length}p): back on another device with the same name`, async () => {
        const { room, clients } = await table(game, names);
        // Ann is the host and usually first to act; Ben's own seat must not be used.
        for (const c of clients.slice(0, 2)) {
          c.reconnection.enabled = false;
          await c.leave(false);
        }
        const [ann, ben] = clients;
        await until(() => !room.state.players.get(ann.sessionId).connected && !room.state.players.get(ben.sessionId).connected);
        const order: string[] = [...room.seatOrder];

        const back = (await colyseus.sdk.joinById(room.roomId, { nickname: "Ann" })) as any;
        back.onMessage("*", () => {});
        await sleep(150);
        assert.strictEqual(room.state.phase, Phase.PLAYING);
        assert.strictEqual(room.state.players.size, names.length);
        assert.strictEqual(room.state.hostSessionId, back.sessionId, "still the host");
        assert.deepStrictEqual(
          [...room.seatOrder],
          order.map((id) => (id === ann.sessionId ? back.sessionId : id)),
          "Ann's own seat, nobody else's"
        );
        assert.ok(
          !JSON.stringify(room.state.toJSON()).includes(ann.sessionId),
          "nothing in the game still points at the old device"
        );
        await assert.rejects(colyseus.sdk.reconnect(ann.reconnectionToken), "the old device is out");
        assert.strictEqual(room.state.players.size, names.length);
      });
    }
  }

  it("the seat comes back with its hidden hand and its turn", async () => {
    const { room, clients } = await table("catan", ["Ann", "Ben"]);
    const [ann] = clients;
    const i = room.seatOrder.indexOf(ann.sessionId);
    ann.reconnection.enabled = false;
    await ann.leave(false);
    await until(() => !room.state.players.get(ann.sessionId).connected);
    const back = (await colyseus.sdk.joinById(room.roomId, { nickname: "Ann" })) as any;
    back.onMessage("*", () => {});
    await sleep(150);
    assert.ok(back.state.seats[i].hand, "own hand visible");
    assert.strictEqual(room.state.seats[i].gone, false);

    const s = await table("splendor", ["Ann", "Ben"], (r) => (r.state.turnSeconds = 2));
    const cur = s.clients.find((c) => c.sessionId === s.room.turns.current())!;
    const name = s.room.state.players.get(cur.sessionId).nickname;
    cur.reconnection.enabled = false;
    await cur.leave(false);
    await until(() => !s.room.state.players.get(cur.sessionId).connected);
    const again = (await colyseus.sdk.joinById(s.room.roomId, { nickname: name })) as any;
    again.onMessage("*", () => {});
    assert.strictEqual(s.room.turns.current(), again.sessionId, "still their turn");
    assert.strictEqual(s.room.state.currentTurn, again.sessionId);
    assert.ok(s.room.state.turnDeadline > 0, "the turn clock runs again");
    await until(() => s.room.state.currentTurn !== again.sessionId, 4000); // and can run out
  });

  it("perfect palace: the paused turn clock runs again too", async () => {
    const { room, clients } = await table("perfectpalace", ["Ann", "Ben"], (r) => (r.state.turnSeconds = 60));
    // Play the real setup (opening roll, secret card) up to the first timed turn.
    for (let i = 0; i < 40 && room.state.turnDeadline === 0; i++) {
      const e = room.engine;
      const seat = e.players.findIndex((p: any) =>
        e.phase === "initial-roll" ? p.initialRoll == null : !p.mappingLocked
      );
      if (seat >= 0) {
        const c = clients.find((x) => x.sessionId === room.seatOrder[seat])!;
        c.send(PerfectPalaceMsg.ACTION, PerfectPalaceEngine.chooseAction(e, e.players[seat].id));
      }
      await until(() => room.engine !== e, 1000).catch(() => {});
    }
    assert.ok(room.state.turnDeadline > 0, "reached a timed turn");
    for (const c of clients) c.reconnection.enabled = false;
    await clients[0].leave(false);
    await clients[1].leave(false);
    await until(() => room.state.turnDeadline === 0);
    for (const nickname of ["Ann", "Ben"]) {
      const c = (await colyseus.sdk.joinById(room.roomId, { nickname })) as any;
      c.onMessage("*", () => {});
    }
    await until(() => room.state.turnDeadline > 0);
  });
});
