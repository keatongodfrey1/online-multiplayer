/**
 * Coming back to a dropped player's seat from another device. The owner's rule
 * (December 2026): the host has to approve, or another player while the host is
 * the one who is away.
 */
import assert from "node:assert";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { defineRoom, defineServer } from "colyseus";
import { JoinError, LobbyMsg, PerfectPalaceEngine, PerfectPalaceMsg, Phase, ServerMsg } from "@backbone/shared";
import { CatanRoom } from "../src/games/catan/CatanRoom.js";
import { PerfectPalaceRoom } from "../src/games/perfectpalace/PerfectPalaceRoom.js";
import { SpaceChase2Room } from "../src/games/spacechase2/SpaceChase2Room.js";
import { SplendorRoom } from "../src/games/splendor/SplendorRoom.js";
import { WaterFightRoom } from "../src/games/waterfight/WaterFightRoom.js";
import { sleep, until } from "./StubRoom.js";

const GAMES = {
  splendor: SplendorRoom,
  catan: CatanRoom,
  perfectpalace: PerfectPalaceRoom,
  waterfight: WaterFightRoom,
  spacechase2: SpaceChase2Room,
};
const ID = "a".repeat(32);
const OTHER_ID = "b".repeat(32);

function makeConfig() {
  return defineServer({
    rooms: Object.fromEntries(Object.entries(GAMES).map(([k, R]) => [k, defineRoom(R)])) as any,
  });
}

describe("coming back on another device", () => {
  let colyseus: ColyseusTestServer<any>;
  before(async () => {
    colyseus = await boot(makeConfig());
  });
  after(async () => colyseus.shutdown());
  beforeEach(async () => await colyseus.cleanup());

  async function table(game: string, names: string[], setup: (room: any) => void = () => {}) {
    const room = (await colyseus.createRoom(game, {})) as any;
    const clients: any[] = [];
    for (const nickname of names) {
      const c = (await colyseus.connectTo(room, { nickname })) as any;
      c.reconnection.enabled = false;
      c.onMessage("*", () => {});
      c.asked = [];
      c.onMessage(ServerMsg.SEAT_REQUEST, (p: { nickname: string }) => c.asked.push(p.nickname));
      clients.push(c);
    }
    setup(room);
    clients[0].send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    return { room, clients };
  }
  const drop = async (room: any, c: any) => {
    await c.leave(false);
    await until(() => room.state.players.get(c.sessionId)?.connected === false);
  };
  const join = async (room: any, nickname: string, askId?: string) => {
    const c = (await colyseus.sdk.joinById(room.roomId, { nickname, askId })) as any;
    c.reconnection.enabled = false;
    c.onMessage("*", () => {});
    return c;
  };
  const refused = (p: Promise<unknown>, code: number, text?: RegExp) =>
    assert.rejects(p, (e: any) => {
      assert.strictEqual(e.code, code, e.message);
      if (text) assert.match(e.message, text);
      return true;
    });
  /** Ask, have `approver` say yes, and come in. */
  const returnTo = async (room: any, nickname: string, approver: any) => {
    await refused(join(room, nickname, ID), JoinError.SEAT_WAITING);
    await until(() => approver.asked.includes(nickname));
    approver.send(LobbyMsg.SEAT_ANSWER, { nickname, allow: true });
    await sleep(60);
    return join(room, nickname, ID);
  };

  for (const game of Object.keys(GAMES)) {
    for (const names of [["Ann", "Ben"], ["Ann", "Ben", "Cal", "Dee"]]) {
      it(`${game} (${names.length}p): the host lets Ben back into his own seat`, async () => {
        const { room, clients } = await table(game, names);
        const [ann, ben, , dee] = clients;
        if (dee) await drop(room, dee); // a second empty chair must not be mixed up with Ben's
        await drop(room, ben);
        const order: string[] = [...room.seatOrder];

        const back = await returnTo(room, "Ben", ann);
        await sleep(60);
        assert.strictEqual(room.state.phase, Phase.PLAYING);
        assert.strictEqual(room.state.players.size, names.length);
        assert.deepStrictEqual([...room.seatOrder], order.map((id) => (id === ben.sessionId ? back.sessionId : id)));
        assert.ok(!JSON.stringify(room.state.toJSON()).includes(ben.sessionId), "nothing points at the old device");
        await assert.rejects(colyseus.sdk.reconnect(ben.reconnectionToken), "the old device is out");
        assert.strictEqual(room.state.players.size, names.length);
      });
    }
  }

  it("typing a dropped player's name is not enough", async () => {
    const { room, clients } = await table("catan", ["Ann", "Ben", "Cal"]);
    const [ann, ben, cal] = clients;
    await drop(room, ben);
    await refused(join(room, "ben"), JoinError.SEAT_HELD, /Ben is in this game/);
    await refused(join(room, "Ben", "short"), JoinError.SEAT_HELD);
    assert.deepStrictEqual(ann.asked, [], "nobody is bothered before they say it's them");

    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING, /Ann/);
    await until(() => ann.asked.length === 1);
    assert.deepStrictEqual(cal.asked, [], "only the host is asked");
    cal.send(LobbyMsg.SEAT_ANSWER, { nickname: "Ben", allow: true }); // not Cal's to give
    for (const bad of [null, "x", {}, { nickname: "Ben" }, { nickname: 1, allow: true }]) ann.send(LobbyMsg.SEAT_ANSWER, bad);
    await sleep(60);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING);

    ann.send(LobbyMsg.SEAT_ANSWER, { nickname: "Ben", allow: true });
    await sleep(60);
    await refused(join(room, "Ben", OTHER_ID), JoinError.SEAT_DENIED, /already asking/); // the yes was for ID
    await join(room, "Ben", ID);
    assert.strictEqual(room.state.players.size, 3);
  });

  it("no means no, and asking again straight away doesn't pester the host", async () => {
    const { room, clients } = await table("splendor", ["Ann", "Ben"]);
    const [ann, ben] = clients;
    await drop(room, ben);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING);
    await until(() => ann.asked.length === 1);
    ann.send(LobbyMsg.SEAT_ANSWER, { nickname: "Ben", allow: false });
    await sleep(60);
    await refused(join(room, "Ben", ID), JoinError.SEAT_DENIED);
    await refused(join(room, "Ben", OTHER_ID), JoinError.SEAT_DENIED);
    await sleep(60);
    assert.strictEqual(ann.asked.length, 1);
    const own = (await colyseus.sdk.reconnect(ben.reconnectionToken)) as any; // his own device still works
    own.onMessage("*", () => {});
    await until(() => room.state.players.get(ben.sessionId).connected);
  });

  it("when the host is the one who dropped, the next player decides, and the host stays host", async () => {
    const { room, clients } = await table("waterfight", ["Ann", "Ben", "Cal"]);
    const [ann, ben, cal] = clients;
    await drop(room, ann);
    const back = await returnTo(room, "Ann", ben);
    assert.deepStrictEqual(cal.asked, []);
    assert.strictEqual(room.state.hostSessionId, back.sessionId);
    assert.strictEqual(room.state.players.get(back.sessionId).isHost, true);
  });

  it("says so when nobody is there to answer", async () => {
    const { room, clients } = await table("splendor", ["Ann", "Ben"]);
    for (const c of clients) await drop(room, c);
    await refused(join(room, "Ann", ID), JoinError.SEAT_DENIED, /Nobody is there/);
  });

  it("a full table, and a name still in use, are refused as before", async () => {
    const { room } = await table("splendor", ["Ann", "Ben", "Cal", "Dee"]);
    await refused(join(room, "Eve"), JoinError.ROOM_FULL);
    await refused(join(room, "ben", ID), JoinError.DUPLICATE_NICKNAME);
  });

  it("the hidden hand, the turn and its clock come back too", async () => {
    const catan = await table("catan", ["Ann", "Ben"]);
    const i = catan.room.seatOrder.indexOf(catan.clients[1].sessionId);
    await drop(catan.room, catan.clients[1]);
    const ben = await returnTo(catan.room, "Ben", catan.clients[0]);
    await until(() => !!ben.state.seats?.[i]?.hand);
    assert.ok(!ben.state.seats[1 - i].hand, "and only his own");

    const { room, clients } = await table("splendor", ["Ann", "Ben"], (r) => (r.state.turnSeconds = 2));
    const cur = clients.find((c) => c.sessionId === room.turns.current())!;
    const name = room.state.players.get(cur.sessionId).nickname;
    await drop(room, cur);
    const back = await returnTo(room, name, clients.find((c) => c !== cur)!);
    assert.strictEqual(room.turns.current(), back.sessionId, "still their turn");
    assert.strictEqual(room.state.currentTurn, back.sessionId);
    assert.ok(room.state.turnDeadline > 0, "the turn clock runs again");
    await until(() => room.state.currentTurn !== back.sessionId, 4000); // and can run out
  });

  it("perfect palace: the paused turn clock runs again", async () => {
    const { room, clients } = await table("perfectpalace", ["Ann", "Ben"], (r) => (r.state.turnSeconds = 60));
    for (let n = 0; n < 40 && room.state.turnDeadline === 0; n++) {
      const e = room.engine;
      const seat = e.players.findIndex((p: any) => (e.phase === "initial-roll" ? p.initialRoll == null : !p.mappingLocked));
      if (seat >= 0) {
        const c = clients.find((x) => x.sessionId === room.seatOrder[seat])!;
        c.send(PerfectPalaceMsg.ACTION, PerfectPalaceEngine.chooseAction(e, e.players[seat].id));
      }
      await until(() => room.engine !== e, 1000).catch(() => {});
    }
    assert.ok(room.state.turnDeadline > 0, "reached a timed turn");
    const cur = clients.find((c) => c.sessionId === room.seatOrder[room.currentSeatIndex()])!;
    const name = room.state.players.get(cur.sessionId).nickname;
    await drop(room, cur);
    assert.strictEqual(room.state.turnDeadline, 0);
    await returnTo(room, name, clients.find((c) => c !== cur)!);
    assert.ok(room.state.turnDeadline > 0);
  });
});
