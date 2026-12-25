/** The password in front of mah jongg: over real connections, with the page's own code for asking. */
import assert from "node:assert/strict";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { defineRoom, defineServer, matchMaker } from "colyseus";
import { JoinError, LobbyMsg, MAHJONGG, type MahjonggState, Phase, ServerMsg, TICTACTOE } from "@backbone/shared";
import { withPassword } from "../../client/src/framework/password.js";
import { MahjonggRoom } from "../src/games/mahjongg/MahjonggRoom.js";
import { slow } from "../src/games/mahjongg/password.js";
import { TicTacToeRoom } from "../src/games/tictactoe/TicTacToeRoom.js";
import { makeTransport } from "../src/transport.js";
import { sleep, until } from "./StubRoom.js";

const RIGHT = "correct horse battery";

describe("mah jongg password", function () {
  this.timeout(20_000);
  let colyseus: ColyseusTestServer;
  const logged: string[] = [];
  const real = { log: console.log, error: console.error, warn: console.warn };
  /** This device's storage, as the page uses it. */
  let store: Map<string, string>;
  /** The password that went along with each try. */
  let sent: (string | undefined)[];

  before(async () => (colyseus = await boot(defineServer({ transport: makeTransport(), rooms: { [MAHJONGG]: defineRoom(MahjonggRoom), [TICTACTOE]: defineRoom(TicTacToeRoom) } }))));
  after(async () => colyseus.shutdown());
  beforeEach(async () => {
    await colyseus.cleanup();
    process.env.MAHJONGG_PASSWORD = RIGHT;
    slow.stepMs = 5;
    logged.length = 0;
    for (const k of ["log", "error", "warn"] as const) console[k] = (...x: unknown[]) => void logged.push(x.map((y) => (y instanceof Error ? `${y.message} ${y.stack}` : String(y))).join(" "));
    newDevice();
  });
  afterEach(() => {
    Object.assign(console, real);
    delete process.env.MAHJONGG_PASSWORD;
    assert.ok(!logged.some((l) => l.includes(RIGHT) || l.includes("guess")), "a password was logged");
  });

  function newDevice() {
    store = new Map();
    (globalThis as any).localStorage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v), removeItem: (k: string) => void store.delete(k) };
  }
  after(() => delete (globalThis as any).localStorage);

  const deviceIds = new Map<object, string>();
  /** What the page does: try, and answer the question when it's asked. */
  function page(answers: string[] = []) {
    const asked: string[] = [];
    const device = (deviceIds.get(store) ?? deviceIds.set(store, Math.random().toString(16).slice(2).padEnd(32, "0")).get(store))!;
    const ask = async (message: string) => (asked.push(message), answers.shift() ?? null);
    const options = (password: string | undefined, nickname: string, askId?: string) => {
      sent.push(password);
      return { nickname, deviceId: device, ...(askId ? { askId } : {}), ...(password ? { password } : {}) };
    };
    return {
      asked,
      create: (game: string, nickname: string) => withPassword((p) => colyseus.sdk.create(game, options(p, nickname)), ask)() as Promise<any>,
      joiner: (code: string, nickname: string) => withPassword((p, askId?: string) => colyseus.sdk.joinById(code, options(p, nickname, askId)), ask) as (askId?: string) => Promise<any>,
    };
  }
  beforeEach(() => (sent = []));
  const quiet = (r: any) => (r.onMessage("*", () => {}), r);
  const rooms = async () => (await matchMaker.query({})).length;

  it("the codes reach the browser, and a refused try makes no room", async () => {
    const tryIt = (o: object) => colyseus.sdk.create(MAHJONGG, { nickname: "Ann", ...o });
    await assert.rejects(tryIt({}), (e: any) => e.code === JoinError.PASSWORD_NEEDED && /password/.test(e.message));
    for (const password of ["guess", 5, {}, ["guess"], RIGHT + " "]) await assert.rejects(tryIt({ password }), (e: any) => e.code === JoinError.PASSWORD_WRONG && !e.message.includes("guess"));
    assert.equal(await rooms(), 0);
    const ann = quiet(await tryIt({ password: RIGHT }));
    assert.equal(await rooms(), 1);
    await assert.rejects(colyseus.sdk.joinById(ann.roomId, { nickname: "Ben" }), (e: any) => e.code === JoinError.PASSWORD_NEEDED);
    await until(() => ann.state.players?.size === 1);
    const room = colyseus.getRoomById(ann.roomId) as any;
    assert.ok(!JSON.stringify([room.state.toJSON(), room.metadata, room.options ?? null]).includes(RIGHT));
  });

  it("wrong tries get slower; the right one never does", async () => {
    slow.stepMs = 100;
    const time = async (password: string) => {
      const from = Date.now();
      await colyseus.sdk.create(MAHJONGG, { nickname: "Ann", password }).then(quiet, () => {});
      return Date.now() - from;
    };
    const times = [];
    for (let i = 0; i < 4; i++) times.push(await time("guess"));
    assert.ok(times[3]! > times[0]! + 150, times.join());
    assert.ok((await time(RIGHT)) < 150);
  });

  it("is asked once per device, for creating and for an invite link", async () => {
    const first = page(["guess", RIGHT]);
    const ann = quiet(await first.create(MAHJONGG, "Ann"));
    assert.deepEqual(first.asked, ["Mah jongg needs the family password.", "That isn't the password. Try again."]);
    const again = page();
    await (await again.create(MAHJONGG, "Ann")).leave();
    assert.deepEqual(again.asked, []);
    newDevice();
    const link = page([RIGHT]);
    quiet(await link.joiner(ann.roomId, "Ben")());
    assert.equal(link.asked.length, 1);
    await until(() => ann.state.players.size === 2);
  });

  it("asks again when the password has changed, and takes no for an answer", async () => {
    quiet(await page([RIGHT]).create(MAHJONGG, "Ann"));
    process.env.MAHJONGG_PASSWORD = "a new one";
    const p = page(["a new one"]);
    quiet(await p.create(MAHJONGG, "Ann"));
    assert.deepEqual(p.asked, ["The password has changed. Ask whoever runs the game for the new one."]);
    newDevice();
    await assert.rejects(page([]).create(MAHJONGG, "Eve"), /needs its password/);
    assert.equal(store.size, 0);
  });

  it("comes along when somebody asks for a seat: same device, another device, a newcomer", async () => {
    const ann = quiet(await page([RIGHT]).create(MAHJONGG, "Ann"));
    let question: any;
    ann.onMessage(ServerMsg.SEAT_REQUEST, (q: any) => (question = q));
    newDevice();
    const ben = quiet(await page([RIGHT]).joiner(ann.roomId, "Ben")());
    await until(() => ann.state.players.size === 2);
    ann.send(LobbyMsg.START);
    await until(() => ann.state.phase === Phase.PLAYING);
    const st = () => ann.state as MahjonggState;
    const seatOf = (name: string) => [...st().seats].find((s) => s.nickname === name);

    // Same device, by code and name.
    ben.connection.close(4010);
    await until(() => [...st().players.values()].some((p) => !p.connected));
    const same = page();
    const back = quiet(await same.joiner(ann.roomId, "Ben")());
    assert.deepEqual(same.asked, []);

    // Another device: it asks every few seconds, with the password each time.
    back.connection.close(4010);
    await until(() => [...st().players.values()].some((p) => !p.connected));
    newDevice();
    const other = page([RIGHT]);
    const join = other.joiner(ann.roomId, "Ben");
    const askId = "a".repeat(32);
    await assert.rejects(join(), (e: any) => e.code === JoinError.SEAT_HELD);
    await assert.rejects(join(askId), (e: any) => e.code === JoinError.SEAT_WAITING);
    await assert.rejects(join(askId), (e: any) => e.code === JoinError.SEAT_WAITING);
    assert.equal(other.asked.length, 1, "asked for the password once, not every time");
    await until(() => !!question);
    ann.send(LobbyMsg.SEAT_ANSWER, { id: question.id, allow: true });
    await sleep(60);
    const moved = quiet(await join(askId));
    await until(() => seatOf("Ben")?.sessionId === moved.sessionId);

    // A newcomer into an empty seat.
    await moved.leave();
    await until(() => seatOf("Ben")!.sessionId === "");
    question = undefined;
    newDevice();
    const zoe = page([RIGHT]);
    const come = zoe.joiner(ann.roomId, "Zoe");
    await assert.rejects(come(), (e: any) => e.code === JoinError.SEAT_OPEN);
    await assert.rejects(come(askId.replace(/a/g, "b")), (e: any) => e.code === JoinError.SEAT_WAITING);
    await until(() => !!question);
    ann.send(LobbyMsg.SEAT_ANSWER, { id: question.id, allow: true, seat: question.seats[0].index });
    await sleep(60);
    quiet(await come(askId.replace(/a/g, "b")));
    await until(() => !!seatOf("Zoe")?.sessionId);
  });

  it("a refresh, a second tab and a rematch need no password", async () => {
    let ann = quiet(await page([RIGHT]).create(MAHJONGG, "Ann"));
    process.env.MAHJONGG_PASSWORD = "changed meanwhile";
    ann.send(LobbyMsg.START);
    await until(() => ann.state.phase === Phase.PLAYING);
    const token = ann.reconnectionToken;
    ann = quiet(await colyseus.sdk.reconnect(token)); // a second tab takes over from the first
    await until(() => ann.state.phase === Phase.PLAYING);
    const room = colyseus.getRoomById(ann.roomId) as any;
    room.endGame("draw");
    await until(() => ann.state.phase === Phase.ENDED);
    ann.send(LobbyMsg.REMATCH);
    await until(() => ann.state.phase === Phase.PLAYING);
  });

  it("no other game asks for it, is sent it, or keeps it", async () => {
    quiet(await page([RIGHT]).create(MAHJONGG, "Ann")); // this device knows the password
    sent = [];
    const other = page();
    const ann = quiet(await other.create(TICTACTOE, "Ann"));
    quiet(await page().joiner(ann.roomId, "Ben")());
    assert.deepEqual(other.asked, []);
    assert.deepEqual(sent, [undefined, undefined]);
  });

  it("says plainly when a real site has no password yet", async () => {
    delete process.env.MAHJONGG_PASSWORD;
    const env = process.env.NODE_ENV;
    process.env.NODE_ENV = "production";
    try {
      const p = page();
      await assert.rejects(p.create(MAHJONGG, "Ann"), (e: any) => e.code === JoinError.NOT_SET_UP && /isn't set up/.test(e.message));
      assert.deepEqual(p.asked, []);
      quiet(await p.create(TICTACTOE, "Ann"));
    } finally {
      process.env.NODE_ENV = env;
      if (env === undefined) delete process.env.NODE_ENV;
    }
  });
});
