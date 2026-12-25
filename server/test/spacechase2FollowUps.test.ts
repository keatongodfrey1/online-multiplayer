// Space Chase (v2): the follow-up fixes from the second review (breaks, saved
// races with people missing, launching too early). Each fails on the old code.
import assert from "node:assert/strict";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { defineRoom, defineServer } from "colyseus";
import { JoinError, LobbyMsg, Phase, SC2Msg, type SC2Player, type SeatRequestPayload, ServerMsg, SPACE_CHASE_2 } from "@backbone/shared";
import { SpaceChase2Room } from "../src/games/spacechase2/SpaceChase2Room.js";
import { makeTransport } from "../src/transport.js";
import { sleep, until } from "./StubRoom.js";

const makeConfig = () => defineServer({ transport: makeTransport(), rooms: { [SPACE_CHASE_2]: defineRoom(SpaceChase2Room) } });
type SdkRoom = Awaited<ReturnType<ColyseusTestServer["connectTo"]>>;

describe("spacechase2 follow-up fixes", () => {
  let colyseus: ColyseusTestServer<any>;
  before(async () => {
    colyseus = await boot(makeConfig());
  });
  after(async () => colyseus.shutdown());
  beforeEach(async () => await colyseus.cleanup());

  async function hangar(names: string[], ready = names) {
    const room = (await colyseus.createRoom(SPACE_CHASE_2, {})) as unknown as SpaceChase2Room;
    room.botDelayOverrideMs = 20;
    room.animationScale = 0;
    room.revealHoldMs = 50;
    room.state.config.choiceTimerSeconds = 0;
    const by: Record<string, SdkRoom> = {};
    for (const n of names) by[n] = await colyseus.connectTo(room as any, { nickname: n });
    for (const n of ready) by[n]!.send(SC2Msg.PICK, { ready: true });
    const player = (n: string) => [...room.state.players.values()].find((p) => p.nickname === n) as SC2Player | undefined;
    await until(() => ready.every((n) => player(n)?.ready));
    return { room, by, player };
  }
  async function racing(names: string[], bots = 0) {
    const h = await hangar(names);
    for (let i = 0; i < bots; i++) h.by[names[0]!]!.send(LobbyMsg.ADD_BOT, {});
    await until(() => h.room.state.players.size === names.length + bots);
    h.by[names[0]!]!.send(LobbyMsg.START, {});
    await until(() => h.room.state.phase === Phase.PLAYING && !!h.room.engine);
    return h;
  }
  async function saveOf(host: SdkRoom): Promise<any> {
    let blob: unknown = null;
    host.onMessage(ServerMsg.SAVE_DATA, (m) => (blob = m));
    host.send(LobbyMsg.SAVE, {});
    await until(() => blob !== null);
    return blob;
  }
  async function staged(names: string[], blob: unknown) {
    const h = await hangar(names, []);
    h.by[names[0]!]!.send(LobbyMsg.LOAD, blob);
    await until(() => h.room.state.loadedSave !== "");
    return h;
  }
  const reasons = (c: SdkRoom) => {
    const got: string[] = [];
    c.onMessage(ServerMsg.KICKED, (m: { reason?: string }) => got.push(m?.reason ?? ""));
    return got;
  };

  it("23: a rematch after a saved race starts, though a computer had the same color", async () => {
    const first = await hangar(["Ava"]);
    first.by.Ava!.send(SC2Msg.PICK, { colorScheme: "solar_gold" });
    await until(() => first.player("Ava")!.colorScheme === "solar_gold");
    first.by.Ava!.send(LobbyMsg.ADD_BOT, {}); // gets the first free color, the one a newcomer starts with
    await until(() => first.room.state.players.size === 2);
    first.by.Ava!.send(LobbyMsg.START, {});
    await until(() => !!first.room.engine);
    const { room, by, player } = await staged(["Ava"], await saveOf(by0(first)));
    by.Ava!.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    assert.equal(player("Ava")!.colorScheme, "solar_gold", "she flies the saved ship");
    // Even with a clash still in the roster (a race loaded before this fix), people keep their color.
    const bot = [...room.state.players.values()].find((p) => p.isBot) as SC2Player;
    bot.colorScheme = player("Ava")!.colorScheme;
    const old = room.engine;
    (room as any).endGame("draw");
    by.Ava!.send(LobbyMsg.REMATCH, {});
    await until(() => room.state.phase === Phase.PLAYING && room.engine !== old);
    assert.equal(player("Ava")!.colorScheme, "solar_gold");
    assert.notEqual(bot.colorScheme, "solar_gold");
  });
  const by0 = (h: { by: Record<string, SdkRoom> }) => Object.values(h.by)[0]!;

  it("24: a paused race waits for everyone to come back; a running one keeps the short wait", async () => {
    const { room, by } = await racing(["Ava", "Ben"]);
    room.reconnectionGraceSeconds = 0.3;
    room.pauseGraceSeconds = 30;
    by.Ben!.send(SC2Msg.PAUSE, { on: true });
    await until(() => room.state.pausedBy !== "");
    const tokens = [by.Ava!.reconnectionToken, by.Ben!.reconnectionToken];
    await by.Ava!.leave(false);
    await by.Ben!.leave(false);
    await sleep(900);
    assert.equal(room.state.phase, Phase.PLAYING, "still there after the usual wait");
    assert.equal(room.state.players.size, 2);
    const ava = await colyseus.sdk.reconnect(tokens[0]!);
    await until(() => room.state.players.get(ava.sessionId)!.connected);
    assert.equal(room.state.pausedBy, "p1", "and still paused");
    // Racing on without Ben: now he gets the usual wait, then a computer flies for him.
    ava.send(SC2Msg.PAUSE, { on: false });
    await until(() => room.state.players.size === 1, 3000);
    assert.equal(room.state.phase, Phase.PLAYING);
    assert.equal(room.state.ships[1]!.sessionId, "");
  });

  it("24: someone who dropped out before the pause is kept for the long wait too", async () => {
    const { room, by } = await racing(["Ava", "Ben"]);
    room.reconnectionGraceSeconds = 0.6;
    const token = by.Ben!.reconnectionToken;
    await by.Ben!.leave(false);
    await until(() => ![...room.state.players.values()].every((p) => p.connected));
    by.Ava!.send(SC2Msg.PAUSE, { on: true });
    await sleep(1100);
    assert.equal(room.state.players.size, 2);
    const ben = await colyseus.sdk.reconnect(token);
    await until(() => room.state.players.get(ben.sessionId)!.connected);
  });

  it("25: a saved race starts with people missing, and a computer flies their ships", async () => {
    const saved = await racing(["Ava", "Ben", "Cy"], 1);
    const blob = await saveOf(saved.by.Ava!);
    const { room, by } = await staged(["Ava", "Cy"], blob);
    assert.deepEqual([...room.state.savedPilots], ["Ava", "Ben", "Cy"]);
    by.Ava!.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    const [ava, ben, cy, bot] = [...room.state.ships];
    assert.equal(ava!.sessionId, by.Ava!.sessionId);
    assert.equal(cy!.sessionId, by.Cy!.sessionId);
    assert.equal(ben!.sessionId, "");
    assert.equal(ben!.autopilot, true);
    assert.equal(bot!.isBot, true);
    // The computer plays Ben's part, so the race gets going.
    by.Ava!.send(SC2Msg.ACTION, { type: "ROLLOFF" });
    by.Cy!.send(SC2Msg.ACTION, { type: "ROLLOFF" });
    await until(() => (room.engine.rolloff.rolls.p1?.length ?? 0) > 0);
  });

  it("25: someone who had left before the save gets their ship back from the lobby", async () => {
    const saved = await racing(["Ava", "Ben", "Cy"]);
    await saved.by.Ben!.leave(true);
    await until(() => saved.room.state.players.size === 2);
    const { room, by } = await staged(["Ava", "Ben"], await saveOf(saved.by.Ava!));
    by.Ava!.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    assert.equal(room.state.ships[1]!.sessionId, by.Ben!.sessionId);
  });

  it("25: someone with no ship in the saved race is left behind only when the host says so", async () => {
    const saved = await racing(["Ava", "Ben"]);
    const { room, by, player } = await staged(["Ava", "Ben", "Zed"], await saveOf(saved.by.Ava!));
    const why = reasons(by.Zed!);
    by.Ava!.send(LobbyMsg.START, {});
    await sleep(150);
    assert.equal(room.state.phase, Phase.LOBBY);
    by.Ava!.send(SC2Msg.LEAVE_BEHIND, { ids: [by.Zed!.sessionId, by.Ben!.sessionId] });
    by.Ava!.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING && why.length > 0);
    assert.deepEqual(why, ["started"]);
    assert.ok(player("Ben"), "Ben has a ship, so he can't be left behind");
    assert.equal(room.state.players.size, 2);
  });

  it("25: the host has to be one of the saved pilots", async () => {
    const saved = await racing(["Ava", "Ben"]);
    const { room, by } = await staged(["Dad", "Ben"], await saveOf(saved.by.Ava!));
    by.Dad!.send(LobbyMsg.START, {});
    await sleep(150);
    assert.equal(room.state.phase, Phase.LOBBY);
  });

  it("26: a pilot missing from a saved race comes back late with the host's yes, and a paused race stays paused", async () => {
    const saved = await racing(["Ava", "Ben"], 1);
    const { room, by } = await staged(["Ava"], await saveOf(saved.by.Ava!));
    by.Ava!.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    const asked: SeatRequestPayload[] = [];
    by.Ava!.onMessage(ServerMsg.SEAT_REQUEST, (a: SeatRequestPayload) => asked.push(a));
    by.Ava!.onMessage(ServerMsg.SEAT_REQUEST_OVER, () => {});
    by.Ava!.send(SC2Msg.PAUSE, { on: true });
    await until(() => room.state.pausedBy !== "");
    const askId = "a".repeat(32);
    const come = () => colyseus.sdk.joinById(room.roomId, { nickname: "Ben", askId });
    const waiting = (e: any) => e.code === JoinError.SEAT_WAITING;
    await assert.rejects(come(), waiting);
    await until(() => asked.length > 0);
    assert.deepEqual(asked[0]!.seats, [{ index: 1, nickname: "Ben" }], "his ship, never the computer player's");
    by.Ava!.send(LobbyMsg.SEAT_ANSWER, { id: asked[0]!.id, allow: true, seat: 1 });
    await sleep(80);
    const ben = await come();
    await until(() => room.state.ships[1]!.sessionId === ben.sessionId);
    assert.equal(room.state.pausedBy, "p0");
  });

  it("27: nobody still choosing is pulled in; the host can go without them", async () => {
    const { room, by, player } = await hangar(["Ava", "Ben", "Cy"], ["Ava", "Ben"]);
    const cy = reasons(by.Cy!);
    const ben = reasons(by.Ben!);
    by.Ava!.send(LobbyMsg.START, {});
    await sleep(150);
    assert.equal(room.state.phase, Phase.LOBBY);
    by.Ben!.send(SC2Msg.LEAVE_BEHIND, { ids: [by.Cy!.sessionId] }); // not the host
    await sleep(100);
    assert.ok(player("Cy"));
    by.Ava!.send(SC2Msg.LEAVE_BEHIND, { ids: [by.Ben!.sessionId, by.Cy!.sessionId] });
    by.Ava!.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING && cy.length > 0);
    assert.deepEqual(cy, ["started"]);
    assert.deepEqual(ben, [], "Ben was ready");
    assert.deepEqual([...room.state.ships].map((s) => s.nickname), ["Ava", "Ben"]);
  });
});
