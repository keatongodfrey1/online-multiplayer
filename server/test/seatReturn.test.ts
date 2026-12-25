/**
 * Coming back to a dropped player's seat from another device. The owner's rule
 * (December 2026): the host has to approve, or another player while the host is
 * the one who is away.
 */
import assert from "node:assert";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { defineRoom, defineServer } from "colyseus";
import { JoinError, LobbyMsg, PerfectPalaceEngine, PerfectPalaceMsg, Phase, type SeatRequestPayload, ServerMsg } from "@backbone/shared";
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
/** The browser each person starts on. */
const device = (nickname: string) => nickname.charCodeAt(0).toString(16).padStart(32, "d");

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
      const c = (await colyseus.connectTo(room, { nickname, deviceId: device(nickname) })) as any;
      c.reconnection.enabled = false;
      c.onMessage("*", () => {});
      c.asked = [];
      c.over = [];
      c.onMessage(ServerMsg.SEAT_REQUEST, (p: SeatRequestPayload) => c.asked.push(p));
      c.onMessage(ServerMsg.SEAT_REQUEST_OVER, (p: { id: number }) => c.over.push(p.id));
      clients.push(c);
    }
    setup(room);
    for (const p of room.state.players.values()) if ("ready" in p) p.ready = true; // done choosing (Space Chase)
    clients[0].send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    return { room, clients };
  }
  const drop = async (room: any, c: any) => {
    await c.leave(false);
    await until(() => room.state.players.get(c.sessionId)?.connected === false);
  };
  const join = async (room: any, nickname: string, askId?: string, deviceId?: string) => {
    const c = (await colyseus.sdk.joinById(room.roomId, { nickname, askId, deviceId })) as any;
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
  const say = async (c: any, allow: boolean, seat?: number) => {
    await until(() => c.asked.length > 0);
    c.send(LobbyMsg.SEAT_ANSWER, { id: c.asked.at(-1).id, allow, seat });
    await sleep(60);
  };
  /** Ask, have `approver` say yes, and come in. */
  const returnTo = async (room: any, nickname: string, approver: any) => {
    await refused(join(room, nickname, ID), JoinError.SEAT_WAITING);
    await until(() => approver.asked.some((a: SeatRequestPayload) => a.nickname === nickname));
    await say(approver, true);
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
    const { id } = ann.asked[0];
    cal.send(LobbyMsg.SEAT_ANSWER, { id, allow: true }); // not Cal's to give
    for (const bad of [null, "x", {}, { id }, { allow: true }, { id: id + 1, allow: true }, { id, allow: "yes" }]) ann.send(LobbyMsg.SEAT_ANSWER, bad);
    await sleep(60);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING);

    await refused(join(room, "Ben", OTHER_ID), JoinError.SEAT_DENIED, /already asking/);
    await say(ann, true);
    await refused(join(room, "Ben", OTHER_ID), JoinError.SEAT_WAITING); // the yes was for ID
    await join(room, "Ben", ID);
    assert.strictEqual(room.state.players.size, 3);
  });

  it("no means no, and asking again straight away doesn't pester the host", async () => {
    const { room, clients } = await table("splendor", ["Ann", "Ben"]);
    const [ann, ben] = clients;
    await drop(room, ben);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING);
    await until(() => ann.asked.length === 1);
    await say(ann, false);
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

  it("the same browser gets its seat back without asking, by name and id together", async () => {
    const { room, clients } = await table("catan", ["Ann", "Ben", "Cal"]);
    const [ann, ben, cal] = clients;
    await drop(room, ben);
    await drop(room, cal);
    await refused(join(room, "Ben", undefined, device("Cal")), JoinError.SEAT_HELD); // a brother's name on a shared tablet
    for (const bad of [undefined, "", "d", device("Ben").toUpperCase(), device("Ben") + "0"]) {
      await refused(join(room, "Ben", undefined, bad), JoinError.SEAT_HELD);
    }
    const back = await join(room, "Ben", undefined, device("Ben"));
    assert.ok(room.seatOrder.includes(back.sessionId));
    assert.deepStrictEqual(ann.asked, []);
  });

  it("device ids stay on the server", async () => {
    const said: string[] = [];
    const real = { log: console.log, error: console.error, warn: console.warn, info: console.info };
    for (const k of ["log", "error", "warn", "info"] as const) console[k] = (...a: unknown[]) => void said.push(a.map((x) => (x instanceof Error ? x.stack : JSON.stringify(x))).join(" "));
    try {
      const { room, clients } = await table("catan", ["Ann", "Ben", "Cal"]);
      const heard: string[] = [];
      clients[0].onMessage("*", (_t: unknown, m: unknown) => heard.push(JSON.stringify(m)));
      await drop(room, clients[1]);
      await refused(join(room, "Ben", ID, OTHER_ID), JoinError.SEAT_WAITING);
      await say(clients[0], true);
      await join(room, "Ben", ID, OTHER_ID);
      const everything = JSON.stringify([room.state.toJSON(), room.serializeSave(), clients[0].asked, heard, said]);
      for (const secret of [device("Ann"), device("Ben"), ID, OTHER_ID]) assert.ok(!everything.includes(secret));
    } finally {
      Object.assign(console, real);
    }
  });

  for (const [game, names] of [["catan", 4], ["spacechase2", 6]] as const) {
    it(`${game}: a full table of ${names} still lets the dropped player ask`, async () => {
      const { room, clients } = await table(game, ["Ann", "Ben", "Cal", "Dee", "Eli", "Fay"].slice(0, names));
      await refused(join(room, "Zoe"), JoinError.ROOM_FULL);
      await drop(room, clients.at(-1));
      const last = ["Dee", "Fay"][names === 4 ? 0 : 1]!;
      await returnTo(room, last, clients[0]);
      assert.strictEqual(room.state.players.size, names);
      await refused(join(room, "Zoe"), JoinError.ROOM_FULL);
    });
  }

  it("coming back on the first device settles the question for both sides", async () => {
    const { room, clients } = await table("waterfight", ["Ann", "Ben"]);
    const [ann, ben] = clients;
    await drop(room, ben);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING);
    await until(() => ann.asked.length === 1);
    const own = (await colyseus.sdk.reconnect(ben.reconnectionToken)) as any;
    own.onMessage("*", () => {});
    await until(() => ann.over.includes(ann.asked[0].id));
    await refused(join(room, "Ben", ID), JoinError.SEAT_DENIED, /came back on their first device/);
    ann.send(LobbyMsg.SEAT_ANSWER, { id: ann.asked[0].id, allow: true }); // too late
    await sleep(60);
    await refused(join(room, "Ben", ID), JoinError.DUPLICATE_NICKNAME);
  });

  it("a refreshed approver is asked again, and if they go the next one is", async () => {
    const { room, clients } = await table("catan", ["Ann", "Ben", "Cal"]);
    const [ann, ben, cal] = clients;
    await drop(room, ben);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING, /Ann/);
    await drop(room, ann); // refreshing
    const fresh = (await colyseus.sdk.reconnect(ann.reconnectionToken)) as any;
    fresh.asked = [];
    fresh.reconnection.enabled = false;
    fresh.onMessage("*", () => {});
    fresh.onMessage(ServerMsg.SEAT_REQUEST, (p: SeatRequestPayload) => fresh.asked.push(p));
    await until(() => room.state.players.get(ann.sessionId).connected);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING, /Ann/);
    await until(() => fresh.asked.length === 1);
    await fresh.leave();
    await until(() => room.state.players.size === 2);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING, /Cal/);
    await say(cal, true);
    await join(room, "Ben", ID);
  });

  it("after a while everybody is asked, and in the end the asker is told nobody answered", async () => {
    const { room, clients } = await table("catan", ["Ann", "Ben", "Cal"]);
    room.seatAsks.everyoneAfterSeconds = 0.2;
    room.seatAsks.giveUpAfterSeconds = 0.6;
    await drop(room, clients[1]);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING, /Ann/);
    assert.strictEqual(clients[2].asked.length, 0);
    await sleep(250);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING, /someone in the game/);
    await until(() => clients[2].asked.length === 1);
    await sleep(400);
    await refused(join(room, "Ben", ID), JoinError.SEAT_DENIED, /Nobody answered/);
    await until(() => clients[0].over.length === 1 && clients[2].over.length === 1);
    await refused(join(room, "Ben", OTHER_ID), JoinError.SEAT_WAITING); // and may try again
    await say(clients[2], true).catch(() => {});
  });

  it("the host can't be pestered: a few new requests a minute per game", async () => {
    const { room, clients } = await table("catan", ["Ann", "Ben"]);
    room.seatAsks.giveUpAfterSeconds = 0;
    await drop(room, clients[1]);
    const id = (n: number) => String(n).padStart(32, "0");
    for (let n = 0; n < 6; n++) await refused(join(room, "Ben", id(n)), JoinError.SEAT_DENIED, /Nobody answered/);
    await refused(join(room, "Ben", id(7)), JoinError.SEAT_DENIED, /too many times/);
  });

  it("a yes for a game that has ended lets nobody in", async () => {
    const { room, clients } = await table("catan", ["Ann", "Ben", "Cal"]);
    await drop(room, clients[1]);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING);
    await say(clients[0], true);
    room.endGame("draw");
    await refused(join(room, "Ben", ID), JoinError.SEAT_DENIED, /ended/);
    await refused(join(room, "Ben", ID), JoinError.GAME_IN_PROGRESS, /finished/);
  });

  it("the old device is told where the seat went and can't get in", async () => {
    const { room, clients } = await table("catan", ["Ann", "Ben"]);
    const [ann, ben] = clients;
    const oldHand = ben.state;
    await drop(room, ben);
    await refused(join(room, "Ben", ID, OTHER_ID), JoinError.SEAT_WAITING);
    await say(ann, true);
    await join(room, "Ben", ID, OTHER_ID);
    const before = JSON.stringify(oldHand.toJSON());
    await assert.rejects(colyseus.sdk.reconnect(ben.reconnectionToken));
    await refused(join(room, "Ben", undefined, device("Ben")), JoinError.SEAT_MOVED, /another device/);
    await sleep(150);
    assert.strictEqual(JSON.stringify(oldHand.toJSON()), before, "nothing more reached it");
  });

  it("water fight: a fighter comes back on another device to their own hand only, and the old device gets nothing more", async () => {
    const { room, clients } = await table("waterfight", ["Ann", "Ben", "Cal"], (r) => {
      r.state.turnSeconds = r.state.reactionSeconds = 0;
      r.awayWaitMs = 60_000;
    });
    const [ann, ben] = clients;
    const i = room.seatOrder.indexOf(ben.sessionId);
    const old = ben.state;
    const reveals: unknown[] = [];
    ben.onMessage("waterfight/reveal", (p: unknown) => reveals.push(p));
    await drop(room, ben);
    const before = [JSON.stringify(old.toJSON()), reveals.length];
    const back = await returnTo(room, "Ben", ann);
    const kinds = (x: any) => [...x].map((c: any) => c.kind);
    await until(() => back.state.seats?.[i]?.hand?.length > 0);
    assert.deepStrictEqual(kinds(back.state.seats[i].hand), room.engine.players[i].hand.map((c: any) => c.kind), "the same cards");
    for (const j of [0, 1, 2]) if (j !== i) assert.ok(!back.state.seats[j].hand?.length, "nobody else's");
    // A card dealt from here on reaches the new device and not the old one.
    room.engine.players[i].hand.push({ id: 9001, kind: "umbrella" });
    room.syncFromEngine();
    await until(() => kinds(back.state.seats[i].hand).includes("umbrella"));
    await assert.rejects(colyseus.sdk.reconnect(ben.reconnectionToken));
    assert.deepStrictEqual([JSON.stringify(old.toJSON()), reveals.length], before, "nothing more reached the old device");
    assert.strictEqual(room.state.seats[i].gone, false);
    assert.strictEqual(room.lostAt.size, 0, "and nobody counts as away");
  });

  it("a yes for Ben can't be used to take Cal's seat", async () => {
    const { room, clients } = await table("catan", ["Ann", "Ben", "Cal", "Dee"]);
    const [ann, ben, cal] = clients;
    await drop(room, ben);
    await drop(room, cal);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING);
    await say(ann, true);
    await refused(join(room, "Cal", ID), JoinError.SEAT_DENIED);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING); // and the yes is spent
    assert.ok(room.seatOrder.includes(cal.sessionId) && room.seatOrder.includes(ben.sessionId));
  });

  it("the name can't be switched while the question is open", async () => {
    const { room, clients } = await table("catan", ["Ann", "Ben", "Cal", "Dee"]);
    const [ann, ben, cal] = clients;
    await drop(room, ben);
    await drop(room, cal);
    await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING);
    await until(() => ann.asked.length === 1);
    const { id } = ann.asked[0];
    await refused(join(room, "Cal", ID), JoinError.SEAT_DENIED);
    await until(() => ann.over.includes(id));
    ann.send(LobbyMsg.SEAT_ANSWER, { id, allow: true });
    await sleep(60);
    await refused(join(room, "Cal", ID), JoinError.SEAT_WAITING); // a new question, under Cal's own name
    await until(() => ann.asked.length === 2);
    assert.notStrictEqual(ann.asked[1].id, id);
    assert.deepStrictEqual(ann.asked.map((a: SeatRequestPayload) => a.nickname), ["Ben", "Cal"]);
  });

  for (const game of Object.keys(GAMES)) {
    it(`${game}: if the hold runs out while someone waits, they get their own seat and no other`, async () => {
      const { room, clients } = await table(game, ["Ann", "Ben", "Cal", "Dee"]);
      const [ann, ...others] = clients;
      // Seats are dealt at random in some games: leave the EARLIER one empty, as "the first" is the wrong answer.
      const at = (c: any) => room.seatOrder.indexOf(c.sessionId);
      const [gone, back1] = others.slice(0, 2).sort((x, y) => at(x) - at(y));
      const [cals, seat] = [at(gone), at(back1)];
      const name = room.state.players.get(back1.sessionId).nickname;
      await gone.leave();
      await drop(room, back1);
      await refused(join(room, name, ID), JoinError.SEAT_WAITING);
      await until(() => ann.asked.length === 1);
      room.pendingReconnections.get(back1.sessionId).reject(new Error("grace over"));
      await until(() => room.state.players.size === 2);
      await refused(join(room, name, ID), JoinError.SEAT_WAITING);
      await say(ann, true, cals); // a page can't be tricked into giving another one
      const back = await join(room, name, ID);
      assert.strictEqual(room.seatOrder[seat], back.sessionId);
      assert.notStrictEqual(room.seatOrder[cals], back.sessionId);
    });
  }

  it("alone against computers, a player gets back in from any device", async () => {
    const room = (await colyseus.createRoom("splendor", {})) as any;
    const ann = (await colyseus.connectTo(room, { nickname: "Ann", deviceId: device("Ann") })) as any;
    ann.reconnection.enabled = false;
    ann.onMessage("*", () => {});
    ann.send(LobbyMsg.ADD_BOT, {});
    await until(() => room.state.players.size === 2);
    ann.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    await drop(room, ann);
    await refused(join(room, "Bob", ID), JoinError.GAME_IN_PROGRESS); // someone else gets nothing
    await join(room, "Ann");
    assert.strictEqual(room.state.phase, Phase.PLAYING);
  });

  /** Splendor and Catan keep the leaver's session in seatOrder; the others blank it. */
  const isEmpty = (room: any, i: number): boolean => !room.state.players.has(room.seatOrder[i]);
  const emptySeat = (room: any): number => room.seatOrder.findIndex((_: string, i: number) => isEmpty(room, i));
  /** Whose seat it was last, as everyone sees it. */
  const holder = (room: any, i: number): string => (room.state.ships ?? room.state.seats)[i].nickname;

  for (const game of Object.keys(GAMES)) describe(`${game}: seats whose player left for good`, () => {
    async function race(leavers: number) {
      const t = await table(game, ["Ann", "Ben", "Cal", "Dee"]);
      for (const c of t.clients.slice(1, 1 + leavers)) await c.leave();
      await until(() => t.room.state.players.size === 4 - leavers);
      return t;
    }

    it("nobody takes one unless the host says so", async () => {
      const { room, clients } = await race(1);
      const ben = emptySeat(room);
      await refused(join(room, "Zoe"), JoinError.SEAT_OPEN);
      await refused(join(room, "Ben"), JoinError.SEAT_OPEN); // his name alone is not enough either
      await refused(join(room, "Zoe", ID), JoinError.SEAT_WAITING);
      await until(() => clients[0].asked.length === 1);
      assert.deepStrictEqual(clients[0].asked[0].seats, [{ index: ben, nickname: "Ben" }]);
      await say(clients[0], true, ben);
      const zoe = await join(room, "Zoe", ID);
      assert.strictEqual(room.seatOrder[ben], zoe.sessionId);
      assert.strictEqual(holder(room, ben), "Zoe");
    });

    it("with several, the host picks; a seat that isn't empty can't be given", async () => {
      const { room, clients } = await race(2);
      await refused(join(room, "Zoe", ID), JoinError.SEAT_WAITING);
      await until(() => clients[0].asked.length === 1);
      const seats = clients[0].asked[0].seats as { index: number; nickname: string }[];
      assert.deepStrictEqual(seats.map((s) => s.nickname).sort(), ["Ben", "Cal"]);
      const taken = room.seatOrder.indexOf(clients[0].sessionId);
      await say(clients[0], true, taken);
      await say(clients[0], true);
      await refused(join(room, "Zoe", ID), JoinError.SEAT_WAITING);
      const cal = seats.find((s) => s.nickname === "Cal")!.index;
      await say(clients[0], true, cal);
      const zoe = await join(room, "Zoe", ID);
      assert.strictEqual(room.seatOrder[cal], zoe.sessionId);
    });

    it("a yes for an empty ship can't be used for a dropped pilot's", async () => {
      const { room, clients } = await race(1);
      const [ann, , cal] = clients;
      await drop(room, cal);
      await refused(join(room, "Zoe", ID), JoinError.SEAT_WAITING);
      await until(() => ann.asked.length === 1);
      await say(ann, true, ann.asked[0].seats[0].index);
      await refused(join(room, "Cal", ID), JoinError.SEAT_DENIED);
      assert.ok(room.seatOrder.includes(cal.sessionId));
      await refused(join(room, "Zoe", ID), JoinError.SEAT_WAITING);
    });

    it("the host's pick only counts for the ship they were shown", async () => {
      const { room, clients } = await race(1);
      const [ann, , cal] = clients;
      const cals = room.seatOrder.indexOf(cal.sessionId);
      await refused(join(room, "Zoe", ID), JoinError.SEAT_WAITING);
      await until(() => ann.asked.length === 1);
      await cal.leave(); // empty now, but Ann's question doesn't offer it yet
      await until(() => isEmpty(room, cals));
      await say(ann, true, cals);
      await refused(join(room, "Zoe", ID), JoinError.SEAT_WAITING);
      await until(() => ann.asked.length === 2);
      await say(ann, true, cals);
      const zoe = await join(room, "Zoe", ID);
      assert.strictEqual(room.seatOrder[cals], zoe.sessionId);
    });

    it("the pilot who left comes straight back on the same browser, to their own ship", async () => {
      const { room, clients } = await race(2);
      const back = await join(room, "Cal", undefined, device("Cal"));
      const i = room.seatOrder.indexOf(back.sessionId);
      assert.strictEqual(holder(room, i), "Cal");
      assert.deepStrictEqual(clients[0].asked, []);
    });

    it("a yes for a dropped pilot still counts if their hold runs out just then", async () => {
      const { room, clients } = await table(game, ["Ann", "Ben", "Cal"]);
      const i = room.seatOrder.indexOf(clients[1].sessionId);
      await drop(room, clients[1]);
      await refused(join(room, "Ben", ID), JoinError.SEAT_WAITING);
      await say(clients[0], true);
      room.pendingReconnections.get(clients[1].sessionId).reject(new Error("grace over"));
      await until(() => room.state.players.size === 2);
      const ben = await join(room, "Ben", ID);
      assert.strictEqual(room.seatOrder[i], ben.sessionId);
    });

    it("nothing of the game reaches a stranger before the yes, and after a no they are out", async () => {
      const { room, clients } = await race(1);
      const sent: string[] = [];
      const real = room.sendFullState.bind(room);
      room.sendFullState = (c: any) => (sent.push(c.sessionId), real(c));
      const here = room.clients.length;
      await refused(join(room, "Zoe", ID), JoinError.SEAT_WAITING);
      room.state.roomCode = room.state.roomCode; // and nothing goes out with the next patches
      await sleep(120);
      assert.strictEqual(room.clients.length, here, "a stranger who waits isn't in the room");
      await say(clients[0], false);
      await refused(join(room, "Zoe", ID), JoinError.SEAT_DENIED, /no/);
      await refused(join(room, "Zoe", OTHER_ID), JoinError.SEAT_DENIED, /no/);
      assert.deepStrictEqual(sent, []);
      assert.strictEqual(room.state.players.size, 3);
    });

    it("Zoe has Ben's seat, Ben returns: he doesn't get Cal's unless the host gives it", async () => {
      const { room, clients } = await race(2);
      const [ann] = clients;
      await refused(join(room, "Zoe", ID), JoinError.SEAT_WAITING);
      await until(() => ann.asked.length === 1);
      const at = (name: string) => ann.asked[0].seats.find((x: { nickname: string }) => x.nickname === name).index;
      const [bens, cals] = [at("Ben"), at("Cal")];
      await say(ann, true, bens);
      const zoe = await join(room, "Zoe", ID);

      // His own browser and name used to be enough for his own seat. That one is Zoe's now.
      await refused(join(room, "Ben", undefined, device("Ben")), JoinError.SEAT_OPEN);
      await refused(join(room, "Ben", OTHER_ID, device("Ben")), JoinError.SEAT_WAITING);
      await until(() => ann.asked.length === 2);
      assert.deepStrictEqual(ann.asked[1].seats, [{ index: cals, nickname: "Cal" }]);
      assert.ok(isEmpty(room, cals));
      await say(ann, true, cals);
      const ben = await join(room, "Ben", OTHER_ID, device("Ben"));
      assert.strictEqual(room.seatOrder[cals], ben.sessionId);
      assert.strictEqual(room.seatOrder[bens], zoe.sessionId);
    });

    it("the host leaves on their own turn or not: the next host decides", async () => {
      const { room, clients } = await table(game, ["Ann", "Ben", "Cal", "Dee"]);
      const [ann, ben] = clients;
      const seat = room.seatOrder.indexOf(ann.sessionId);
      await ann.leave();
      await until(() => room.state.hostSessionId === ben.sessionId);
      await refused(join(room, "Zoe", ID), JoinError.SEAT_WAITING, /Ben/);
      await until(() => ben.asked.length === 1);
      await say(ben, true, seat);
      const zoe = await join(room, "Zoe", ID);
      assert.strictEqual(room.seatOrder[seat], zoe.sessionId);
      assert.strictEqual(room.state.hostSessionId, ben.sessionId, "Ben stays the host");
    });

    it("whoever's turn it is leaves, and the newcomer can play on", async () => {
      const { room, clients } = await table(game, ["Ann", "Ben", "Cal", "Dee"]);
      const gone = clients.find((c) => c.sessionId === room.state.currentTurn) ?? clients[1];
      const seat = room.seatOrder.indexOf(gone.sessionId);
      await gone.leave();
      await until(() => room.state.players.size === 3);
      const host = clients.find((c) => c.sessionId === room.state.hostSessionId);
      await refused(join(room, "Zoe", ID), JoinError.SEAT_WAITING);
      await until(() => host.asked.length === 1);
      await say(host, true, seat);
      const zoe = await join(room, "Zoe", ID);
      assert.strictEqual(room.seatOrder[seat], zoe.sessionId);
      assert.strictEqual(room.state.phase, Phase.PLAYING);
      assert.ok(!JSON.stringify(room.state.toJSON()).includes(gone.sessionId), "nothing points at the leaver");
      if (room.turns) assert.ok(room.turns.order.includes(zoe.sessionId), "back in the turn order");
    });

    it("a saved game opened with an empty seat", async () => {
      const { room, clients } = await race(1);
      const seat = emptySeat(room);
      // A Catan save made during the opening roll doesn't load, empty seat or not.
      for (let n = 0; n < 40 && room.engine.phase === "rollForOrder"; n++) {
        for (const c of clients.filter((x) => room.state.players.has(x.sessionId))) c.send("catan/action", { type: "rollForOrder" });
        await sleep(50);
      }
      let blob: unknown;
      clients[0].onMessage(ServerMsg.SAVE_DATA, (m: unknown) => (blob = m));
      clients[0].send(LobbyMsg.SAVE, {});
      await until(() => blob !== undefined);
      const loaded = await table(game, ["Ann", "Cal", "Dee"], (r) => {
        r.handleLoad(r.clients.find((c: any) => c.sessionId === r.state.hostSessionId), JSON.parse(JSON.stringify(blob)));
        assert.notStrictEqual(r.state.loadedSave, "", "the save was accepted");
      });
      const ann = loaded.clients[0];
      assert.ok(isEmpty(loaded.room, seat));
      // Nobody's browser is on record for it, so even Ben has to be let in.
      await refused(join(loaded.room, "Ben", undefined, device("Ben")), JoinError.SEAT_OPEN);
      await refused(join(loaded.room, "Ben", ID, device("Ben")), JoinError.SEAT_WAITING);
      await until(() => ann.asked.length === 1);
      assert.deepStrictEqual(ann.asked[0].seats, [{ index: seat, nickname: "Ben" }]);
      await say(ann, true, seat);
      const ben = await join(loaded.room, "Ben", ID, device("Ben"));
      assert.strictEqual(loaded.room.seatOrder[seat], ben.sessionId);
    });
  });

  it("space chase: works while the race is paused", async () => {
    const { room, clients } = await table("spacechase2", ["Ann", "Ben", "Cal"]);
    room.setPaused(`p${room.seatOrder.indexOf(clients[0].sessionId)}`);
    const paused = room.state.pausedBy;
    assert.ok(paused);
    await drop(room, clients[1]);
    await returnTo(room, "Ben", clients[0]);
    assert.strictEqual(room.state.pausedBy, paused, "and stays paused");
  });
});
