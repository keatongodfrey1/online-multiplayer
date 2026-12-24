import assert from "node:assert";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { ConnectionMsg, LobbyMsg, Phase, ServerMsg } from "@backbone/shared";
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

  it("reconnects by itself after Wi-Fi vanished without a goodbye", async () => {
    const { room, host, guest } = await startedGame();
    guest.reconnection.minUptime = 0;
    let back = false;
    let gone = false;
    let moved = false;
    guest.onMessage(ServerMsg.MOVED, () => (moved = true));
    const seat = room.state.players.get(guest.sessionId)?.seat;
    guest.onReconnect(() => (back = true));
    guest.onLeave(() => (gone = true));
    // The page thinks it dropped; the server never heard its old socket close.
    const events = (guest.connection as any).transport.ws;
    events.onclose({ code: 1006, reason: "" });
    events.onclose = null;
    await until(() => back, 5000);
    await sleep(300);
    assert.strictEqual(gone, false);
    assert.strictEqual(moved, false, "same page: nothing about another tab");
    assert.strictEqual(room.state.players.get(guest.sessionId)?.seat, seat, "same seat");
    assert.ok(guest.connection.isOpen && host.connection.isOpen, "nobody is thrown out");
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

  it("gives a player who dropped in the lobby the in-game grace once the game starts", async () => {
    const room = (await colyseus.createRoom("stub", {})) as unknown as StubRoom;
    room.lobbyGraceSeconds = 0.4;
    room.reconnectionGraceSeconds = 5;
    const host = await colyseus.connectTo(room, { nickname: "Alice" });
    const guest = await colyseus.connectTo(room, { nickname: "Bob" });
    const token = guest.reconnectionToken;
    await guest.leave(false);
    await until(() => room.state.players.get(guest.sessionId)?.connected === false);
    host.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    await sleep(800);
    assert.strictEqual(room.state.phase, Phase.PLAYING, "the lobby's short grace no longer applies");
    await colyseus.sdk.reconnect(token);
    await until(() => room.state.players.get(guest.sessionId)?.connected === true);
  });

  it("does the same for a player who voted for a rematch and then dropped", async () => {
    const { room, host, guest } = await startedGame();
    room.lobbyGraceSeconds = 0.4;
    room.reconnectionGraceSeconds = 5;
    (room as unknown as { endGame(reason: string): void }).endGame("draw");
    guest.send(LobbyMsg.REMATCH, {});
    await until(() => room.state.players.get(guest.sessionId)?.wantsRematch === true);
    await guest.leave(false);
    await until(() => room.state.players.get(guest.sessionId)?.connected === false);
    host.send(LobbyMsg.REMATCH, {});
    await until(() => room.state.phase === Phase.PLAYING);
    await sleep(800);
    assert.strictEqual(room.state.phase, Phase.PLAYING);
  });

  it("a consented leave does not hold the seat", async () => {
    const { room, guest } = await startedGame();
    const guestSessionId = guest.sessionId;

    await guest.leave(true);
    await room.waitForNextPatch();

    assert.ok(!room.state.players.has(guestSessionId));
    assert.strictEqual(room.state.phase, Phase.ENDED, "abandoned below minPlayers");
  });

  /** The same player shows up again while the old connection still looks alive. */
  it("moves the seat to a second tab, tells the first one, and keeps the game going", async () => {
    const { room, host, guest } = await startedGame();
    const seat = room.state.players.get(guest.sessionId)?.seat;
    let moved = false;
    let closed = false;
    guest.onMessage(ServerMsg.MOVED, () => (moved = true));
    guest.onLeave(() => (closed = true));

    const secondTab = await colyseus.sdk.reconnect(guest.reconnectionToken);
    let secondClosed = false;
    secondTab.onLeave(() => (secondClosed = true));
    secondTab.onDrop(() => (secondClosed = true));
    await until(() => closed);
    await sleep(300);

    assert.ok(moved, "the first tab is told why it was closed");
    assert.ok(!secondClosed, "the second tab stays connected");
    assert.strictEqual(room.clients.length, 2);
    const player = room.state.players.get(guest.sessionId);
    assert.strictEqual(player?.connected, true);
    assert.strictEqual(player?.seat, seat, "same seat");
    assert.strictEqual(room.state.phase, Phase.PLAYING, "nobody else's game ends");

    // And back again, then a clean leave: the seat rules still work afterwards.
    const firstTabAgain = await colyseus.sdk.reconnect(secondTab.reconnectionToken);
    await until(() => secondClosed);
    assert.strictEqual(room.state.players.get(guest.sessionId)?.connected, true);
    await firstTabAgain.leave(true);
    await until(() => !room.state.players.has(guest.sessionId));
    assert.strictEqual(room.state.phase, Phase.ENDED);
    assert.ok(host.connection.isOpen);
  });

  it("a player cut off for sending too much can come straight back", async () => {
    const { room, guest } = await startedGame();
    let closed = false;
    guest.onLeave(() => (closed = true));
    for (let i = 0; i < 80; i++) guest.send(ConnectionMsg.HEARTBEAT);
    await until(() => closed); // told at once, not after the grace period
    assert.strictEqual(room.state.players.get(guest.sessionId)?.connected, false, "seat held");

    const back = await colyseus.sdk.reconnect(guest.reconnectionToken);
    await sleep(300);
    assert.ok(back.connection.isOpen, "the new connection isn't closed in place of the old one");
    assert.strictEqual(room.state.players.get(guest.sessionId)?.connected, true);
  });

  it("frees the seat when a player who moved tabs then drops for good", async () => {
    const { room, guest } = await startedGame();
    const secondTab = await colyseus.sdk.reconnect(guest.reconnectionToken);
    await sleep(100);
    await secondTab.leave(false);
    await until(() => room.state.players.get(guest.sessionId)?.connected === false);
    await until(() => !room.state.players.has(guest.sessionId)); // StubRoom grace is 1 second
    assert.strictEqual(room.state.endReason, "abandoned");
  });

  it("a page whose signal vanished comes back by itself, though the old connection never closed", async () => {
    const { room, guest } = await startedGame();
    const seat = room.state.players.get(guest.sessionId)?.seat;
    let moved = false;
    let back = false;
    guest.onMessage(ServerMsg.MOVED, () => (moved = true));
    guest.onReconnect(() => (back = true));
    guest.reconnection.minUptime = 0;

    // The page sees the drop; the server hears nothing and keeps the old socket.
    const { ws } = (guest.connection as unknown as { transport: { ws: { onclose: ((e: object) => void) | null } } }).transport;
    const dropped = ws.onclose!;
    ws.onclose = null;
    dropped({ code: 1006, reason: "" });
    await until(() => back, 4000);
    await sleep(300);

    const player = room.state.players.get(guest.sessionId);
    assert.strictEqual(player?.connected, true);
    assert.strictEqual(player?.seat, seat, "same seat");
    assert.strictEqual(room.clients.length, 2, "the old connection is gone");
    assert.ok(!moved, "it isn't told that the game is in another tab");
    assert.strictEqual(room.state.phase, Phase.PLAYING);
  });
});
