/**
 * Regression tests for bugs that live in the shared framework, so every game
 * had them: found in the Dot Arena review, December 2026.
 */
import assert from "node:assert";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { defineRoom, defineServer } from "colyseus";
import { ConnectionMsg, LobbyMsg, PaperIoMsg, Phase, ServerMsg } from "@backbone/shared";
import { ArenaRoom } from "../src/games/arena/ArenaRoom.js";
import { PaperIoRoom } from "../src/games/paperio/PaperIoRoom.js";
import { sleep, StubRoom, until } from "./StubRoom.js";

class SlowStub extends StubRoom {
  override reconnectionGraceSeconds = 30;
  override rematchSkipSeconds = 0.2;
  finish(seat: number) {
    this.endGame(this.winBySeat(seat));
  }
}

function makeConfig() {
  return defineServer({
    rooms: {
      stub: defineRoom(SlowStub),
      arena: defineRoom(ArenaRoom),
      paperio: defineRoom(PaperIoRoom),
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

  async function table(game: string, names: string[]) {
    const room = (await colyseus.createRoom(game, {})) as any;
    const clients = [];
    for (const nickname of names) clients.push((await colyseus.connectTo(room, { nickname })) as any);
    for (const c of clients) c.onMessage("*", () => {});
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

  it("remembers the winner's name after they leave the results", async () => {
    const { room, clients } = await table("stub", ["Ann", "Ben", "Cal"]);
    room.finish(0);
    await clients[0].leave();
    await until(() => room.state.players.size === 2);
    assert.strictEqual(room.state.winnerName, "Ann");
  });

  it("names the last player standing as the winner", async () => {
    const { room, clients } = await table("stub", ["Ann", "Ben"]);
    room.lastPlayerWins = true;
    await clients[0].leave();
    await until(() => room.state.phase === Phase.ENDED);
    assert.strictEqual(room.state.endReason, "win:1");
    assert.strictEqual(room.state.winnerName, "Ben");
  });

  it("skipping someone who has dropped: they are out, and a dropped voter keeps the in-game hold", async () => {
    const { room, clients } = await table("stub", ["Ann", "Ben", "Cal"]);
    for (const c of clients) c.reconnection.enabled = false;
    room.lobbyGraceSeconds = 1.2; // the short hold on the results screen
    room.finish(0);
    clients[0].send(LobbyMsg.REMATCH, {});
    clients[1].send(LobbyMsg.REMATCH, {});
    await until(() => room.state.rematchSkippable);
    const [voterToken, skippedToken] = [clients[1].reconnectionToken, clients[2].reconnectionToken];
    await clients[1].leave(false);
    await clients[2].leave(false);
    await until(() => [...room.state.players.values()].filter((p: any) => p.connected).length === 1);

    clients[0].send(LobbyMsg.REMATCH_SKIP, {});
    await until(() => room.state.phase === Phase.PLAYING);
    await assert.rejects(colyseus.sdk.reconnect(skippedToken), "the skipped player is out");
    await sleep(1400); // past the short hold: the in-game one took over
    assert.strictEqual(room.state.players.size, 2);
    const back = (await colyseus.sdk.reconnect(voterToken)) as any;
    back.onMessage("*", () => {});
    await until(() => room.state.players.get(clients[1].sessionId).connected);
    assert.strictEqual(room.state.phase, Phase.PLAYING);
  });

  it("no skipping when too few would be left to play", async () => {
    const { room, clients } = await table("stub", ["Ann", "Ben"]);
    room.finish(0);
    clients[0].send(LobbyMsg.REMATCH, {});
    await sleep(350);
    assert.strictEqual(room.state.rematchSkippable, false);
    clients[0].send(LobbyMsg.REMATCH_SKIP, {});
    await sleep(60);
    assert.strictEqual(room.state.players.size, 2);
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
});
