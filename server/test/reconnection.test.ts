import assert from "node:assert";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { LobbyMsg, Phase } from "@backbone/shared";
import { makeTestAppConfig, sleep, until, type StubRoom } from "./StubRoom.js";

describe("reconnection", () => {
  let colyseus: ColyseusTestServer<ReturnType<typeof makeTestAppConfig>>;

  before(async () => {
    colyseus = await boot(makeTestAppConfig());
  });
  after(async () => colyseus.shutdown());
  beforeEach(async () => await colyseus.cleanup());

  async function startedGame() {
    const room = (await colyseus.createRoom("stub", {})) as unknown as StubRoom;
    const host = await colyseus.connectTo(room, { nickname: "Alice" });
    const guest = await colyseus.connectTo(room, { nickname: "Bob" });
    host.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    return { room, host, guest };
  }

  it("marks a dropped player disconnected and restores the seat on reconnect", async () => {
    const { room, guest } = await startedGame();
    const token = guest.reconnectionToken;
    const guestSessionId = guest.sessionId;
    const guestSeat = room.state.players.get(guestSessionId)?.seat;

    await guest.leave(false); // abnormal/non-consented leave
    await room.waitForNextPatch();
    assert.strictEqual(
      room.state.players.get(guestSessionId)?.connected,
      false,
      "player should be marked disconnected during the grace period"
    );
    assert.strictEqual(room.state.players.size, 2, "seat must be held");

    const rejoined = await colyseus.sdk.reconnect(token);
    await room.waitForNextPatch();
    assert.strictEqual(rejoined.sessionId, guestSessionId, "same session");
    const player = room.state.players.get(guestSessionId);
    assert.strictEqual(player?.connected, true);
    assert.strictEqual(player?.seat, guestSeat, "same seat after reconnect");
    assert.strictEqual(room.state.phase, Phase.PLAYING, "game still running");
  });

  it("lets a player back in while their old connection still looks open", async () => {
    const { room, guest } = await startedGame();
    guest.reconnection.enabled = false;
    let oldClosed = false;
    guest.onLeave(() => (oldClosed = true));

    const again = await colyseus.sdk.reconnect(guest.reconnectionToken);
    let newClosed = false;
    again.reconnection.enabled = false;
    again.onLeave(() => (newClosed = true));
    await until(() => oldClosed);
    await sleep(300);

    assert.strictEqual(newClosed, false, "the new connection stays");
    assert.strictEqual(again.sessionId, guest.sessionId);
    assert.strictEqual(room.state.players.get(again.sessionId)?.connected, true);
    assert.strictEqual(room.state.phase, Phase.PLAYING);
    assert.strictEqual(room.clients.length, 2);

    // And it can be done again from there (the first tab taking the seat back).
    const third = await colyseus.sdk.reconnect(again.reconnectionToken);
    await until(() => newClosed);
    await sleep(300);
    assert.strictEqual(room.state.players.get(third.sessionId)?.connected, true);
    assert.strictEqual(room.state.phase, Phase.PLAYING);
  });

  it("reconnects by itself after Wi-Fi vanished without a goodbye", async () => {
    const { room, guest } = await startedGame();
    guest.reconnection.minUptime = 0;
    let back = false;
    let gone = false;
    guest.onReconnect(() => (back = true));
    guest.onLeave(() => (gone = true));
    // The page thinks it dropped; the server never heard its old socket close.
    const events = (guest.connection as any).transport.ws;
    events.onclose({ code: 1006, reason: "" });
    events.onclose = null;
    await until(() => back, 5000);
    await sleep(300);
    assert.strictEqual(gone, false);
    assert.strictEqual(room.clients.length, 2);
    assert.strictEqual(room.state.players.get(guest.sessionId)?.connected, true);
    assert.strictEqual(room.state.phase, Phase.PLAYING);
  });

  it("removes the player for good when the grace period expires", async () => {
    const { room, guest } = await startedGame();
    const guestSessionId = guest.sessionId;

    await guest.leave(false);
    await room.waitForNextPatch();
    assert.strictEqual(room.state.players.get(guestSessionId)?.connected, false);

    // StubRoom grace is 1 second; wait past it.
    await new Promise((r) => setTimeout(r, 1600));

    assert.ok(!room.state.players.has(guestSessionId), "seat freed after grace");
    // 2-player minimum no longer met -> game ends as abandoned.
    assert.strictEqual(room.state.phase, Phase.ENDED);
    assert.strictEqual(room.state.endReason, "abandoned");
  });

  it("rejects reconnection after the grace period expired", async () => {
    const { room, guest } = await startedGame();
    const token = guest.reconnectionToken;

    await guest.leave(false);
    await new Promise((r) => setTimeout(r, 1600));

    await assert.rejects(colyseus.sdk.reconnect(token));
    assert.strictEqual(room.state.phase, Phase.ENDED);
  });

  it("kicking a disconnected player cancels their pending reconnection", async () => {
    const room = (await colyseus.createRoom("stub", {})) as unknown as StubRoom;
    const host = await colyseus.connectTo(room, { nickname: "Alice" });
    const guest = await colyseus.connectTo(room, { nickname: "Bob" });
    const token = guest.reconnectionToken;
    const guestSessionId = guest.sessionId;

    await guest.leave(false); // drops into lobby grace period
    await room.waitForNextPatch();
    assert.strictEqual(room.state.players.get(guestSessionId)?.connected, false);

    host.send(LobbyMsg.KICK, { sessionId: guestSessionId });
    await until(() => !room.state.players.has(guestSessionId));
    await assert.rejects(colyseus.sdk.reconnect(token));
  });

  it("a consented leave does not hold the seat", async () => {
    const { room, guest } = await startedGame();
    const guestSessionId = guest.sessionId;

    await guest.leave(true);
    await room.waitForNextPatch();

    assert.ok(!room.state.players.has(guestSessionId));
    assert.strictEqual(room.state.phase, Phase.ENDED, "abandoned below minPlayers");
  });
});
