import assert from "node:assert";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { defineRoom, defineServer } from "colyseus";
import {
  EndReason,
  LobbyMsg,
  Phase,
  RoundResult,
  TICTACTOE,
  TicTacToeMsg,
  type FadeRound,
  type TicTacToePlayer,
} from "@backbone/shared";
import { TicTacToeRoom } from "../src/games/tictactoe/TicTacToeRoom.js";
import { sleep, until } from "./StubRoom.js";

function makeConfig() {
  return defineServer({
    rooms: { [TICTACTOE]: defineRoom(TicTacToeRoom) },
  });
}

/** The room's private parts the tests reach into: the round, and the pacing. */
interface Inside {
  fade: FadeRound;
  turnSeconds: number;
  secondMs: number;
  roundPauseMs: number;
  botThinkMs: number;
  scrambleMs: number;
  awayBudgetSeconds?: number;
  minGraceSeconds: number;
}
const inside = (room: TicTacToeRoom) => room as unknown as Inside;

describe("tic-tac-toe", () => {
  let colyseus: ColyseusTestServer<ReturnType<typeof makeConfig>>;

  before(async () => {
    colyseus = await boot(makeConfig());
  });
  after(async () => colyseus.shutdown());
  beforeEach(async () => await colyseus.cleanup());

  /** Ann is X (seat 0), Ben is O. Pauses are short unless a test says otherwise. */
  async function startedGame(pacing: Partial<Inside> = {}) {
    const room = (await colyseus.createRoom(TICTACTOE, {})) as unknown as TicTacToeRoom;
    Object.assign(room, { roundPauseMs: 60, scrambleMs: 0, ...pacing });
    const x = await colyseus.connectTo(room, { nickname: "Ann" });
    const o = await colyseus.connectTo(room, { nickname: "Ben" });
    x.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    return { room, x, o };
  }
  type Seat = Awaited<ReturnType<typeof startedGame>>["x"];
  const score = (room: TicTacToeRoom, who: Seat) =>
    (room.state.players.get(who.sessionId) as TicTacToePlayer).score;

  async function move(room: TicTacToeRoom, who: Seat, cell: number) {
    const left = room.state.marksLeft;
    await until(() => room.state.currentTurn === who.sessionId);
    who.send(TicTacToeMsg.MOVE, { cell });
    await until(() => room.state.marksLeft < left);
  }

  /** Set the board so that `who` wins the round with their next mark, and play it. */
  async function winRound(room: TicTacToeRoom, who: Seat) {
    const seat = room.state.players.get(who.sessionId)!.seat;
    const nearly = [0, 1];
    const other = [3, 7];
    inside(room).fade = { marks: seat === 0 ? [nearly, other] : [other, nearly], turn: seat as 0 | 1, placed: 4 };
    room.state.currentTurn = who.sessionId;
    who.send(TicTacToeMsg.MOVE, { cell: 2 });
    await until(() => room.state.roundResult !== RoundResult.PLAYING);
  }

  it("plays a round over the wire: marks vanish in order, a line scores, the next round opens scrambled", async () => {
    const { room, x, o } = await startedGame();
    assert.strictEqual(room.state.currentTurn, x.sessionId, "the host goes first");
    await move(room, x, 0);
    await move(room, o, 1);
    await move(room, x, 4);
    await move(room, o, 8);
    await move(room, x, 7);
    await move(room, o, 2);
    assert.strictEqual(room.state.xMarks as string, "047");
    await move(room, x, 6);
    assert.strictEqual(room.state.xMarks as string, "476");
    assert.strictEqual(room.state.goneCell, "0");
    assert.strictEqual(room.state.lastCell, "6");
    await move(room, o, 5); // 8, 2, 5: a column
    assert.strictEqual(room.state.roundResult, RoundResult.O as string);
    assert.strictEqual(score(room, o), 1);
    assert.strictEqual(room.state.currentTurn, "", "nobody moves between rounds");

    await until(() => room.state.round === 2);
    assert.strictEqual(room.state.xMarks.length, 2);
    assert.strictEqual(room.state.oMarks.length, 2);
    assert.strictEqual(room.state.currentTurn, o.sessionId, "players take turns starting");
  });

  it("ignores moves out of turn, on taken squares, on a barred opening, and junk", async () => {
    const { room, x, o } = await startedGame();
    o.send(TicTacToeMsg.MOVE, { cell: 0 });
    for (const bad of [{ cell: 1 }, { cell: 99 }, { cell: -1 }, { cell: 1.5 }, { cell: "0" }, { cell: NaN }, {}, null, "x", []]) {
      x.send(TicTacToeMsg.MOVE, bad as never);
    }
    await sleep(100);
    assert.strictEqual(room.state.xMarks + room.state.oMarks, "", "board untouched");

    await move(room, x, 4);
    o.send(TicTacToeMsg.MOVE, { cell: 4 });
    x.send(TicTacToeMsg.MOVE, { cell: 0 });
    await sleep(100);
    assert.strictEqual(room.state.xMarks, "4");
    assert.strictEqual(room.state.oMarks, "");
    assert.strictEqual(room.state.currentTurn, o.sessionId);
  });

  it("the first to three rounds wins the match, and a rematch starts clean with the other player first", async () => {
    const { room, x, o } = await startedGame();
    for (const [who, round] of [[x, 1], [o, 2], [x, 3], [x, 4]] as const) {
      await until(() => room.state.round === round && room.state.roundResult === RoundResult.PLAYING);
      await winRound(room, who);
    }
    await until(() => room.state.phase === Phase.ENDED);
    assert.strictEqual(room.state.endReason, `${EndReason.WIN_PREFIX}0`);
    assert.strictEqual(score(room, x), 3);
    assert.strictEqual(room.state.xMarks, "012", "the winning board stays for everyone to see");

    x.send(LobbyMsg.REMATCH, {});
    await sleep(80);
    assert.strictEqual(room.state.phase, Phase.ENDED, "one vote is not enough");
    o.send(LobbyMsg.REMATCH, {});
    await until(() => room.state.phase === Phase.PLAYING);
    assert.strictEqual(room.state.round, 1);
    assert.strictEqual(room.state.xMarks + room.state.oMarks + room.state.roundResult, "");
    assert.strictEqual(score(room, x) + score(room, o), 0);
    assert.strictEqual(room.state.currentTurn, o.sessionId);
  });

  it("nobody scores a round that runs out of marks, and seven rounds level is a draw", async () => {
    const { room, x, o } = await startedGame({ roundPauseMs: 80 });
    for (let round = 1; round <= 7; round++) {
      await until(() => room.state.round === round && room.state.roundResult === RoundResult.PLAYING);
      if (round < 3) {
        await winRound(room, round === 1 ? x : o);
        continue;
      }
      inside(room).fade = { marks: [[0, 1, 5], [3, 4, 8]], turn: 0, placed: 29 };
      room.state.currentTurn = x.sessionId;
      x.send(TicTacToeMsg.MOVE, { cell: 7 });
      await until(() => room.state.roundResult === RoundResult.DUD);
    }
    await until(() => room.state.phase === Phase.ENDED);
    assert.strictEqual(room.state.endReason, EndReason.DRAW);
    assert.strictEqual(score(room, x), 1);
  });

  it("places a mark for a player who runs out of time", async () => {
    const { room, o } = await startedGame({ turnSeconds: 3, secondMs: 60 });
    assert.strictEqual(room.state.secondsLeft, 3);
    await until(() => room.state.xMarks.length === 1);
    assert.strictEqual(room.state.currentTurn, o.sessionId);
    assert.strictEqual(Number(room.state.xMarks) % 2, 0, "a legal opening");
  });

  it("stops the clock for a player who is away, including one who dropped before their turn", async () => {
    const { room, x, o } = await startedGame({ turnSeconds: 4, secondMs: 60 });
    const token = o.reconnectionToken;
    await o.leave(false);
    await until(() => room.state.players.get(o.sessionId)?.connected === false);
    await move(room, x, 0);
    await sleep(500);
    assert.strictEqual(room.state.currentTurn, o.sessionId, "still waiting for them");
    assert.strictEqual(room.state.secondsLeft, 4);

    await colyseus.sdk.reconnect(token);
    await until(() => room.state.oMarks.length === 1); // now it runs, and runs out
  });

  it("refreshing doesn't refill the clock", async () => {
    const { room, x } = await startedGame({ turnSeconds: 15, secondMs: 50 });
    await until(() => room.state.secondsLeft <= 10);
    const token = x.reconnectionToken;
    await x.leave(false);
    await colyseus.sdk.reconnect(token);
    await sleep(60);
    assert.ok(room.state.secondsLeft <= 10);
  });

  it("gives the match to the player who stays when someone quits", async () => {
    const { room, o } = await startedGame();
    await o.leave(true); // consented quit
    await until(() => room.state.phase === Phase.ENDED);
    assert.strictEqual(room.state.endReason, `${EndReason.WIN_PREFIX}0`);
    assert.strictEqual(room.state.currentTurn, "", "turn cleared after game end");
  });

  it("quitting between rounds ends it too, and no new round starts", async () => {
    const { room, x, o } = await startedGame({ roundPauseMs: 150 });
    await winRound(room, x);
    await x.leave(true);
    await until(() => room.state.phase === Phase.ENDED);
    assert.strictEqual(room.state.endReason, `${EndReason.WIN_PREFIX}${room.state.players.get(o.sessionId)!.seat}`);
    await sleep(250);
    assert.strictEqual(room.state.round, 1);
  });

  it("ends a game stalled by dropping over and over", async () => {
    const { room, x, o } = await startedGame();
    Object.assign(room, { awayBudgetSeconds: 0.6, minGraceSeconds: 0.1 });
    const token = x.reconnectionToken;
    await x.leave(false);
    await sleep(400); // within the budget
    const back = await colyseus.sdk.reconnect(token);
    await until(() => room.state.players.get(x.sessionId)?.connected === true);
    assert.strictEqual(room.state.phase, Phase.PLAYING);
    const dropped = Date.now();
    await back.leave(false);
    await until(() => room.state.phase === Phase.ENDED);
    assert.ok(Date.now() - dropped < 500, "only what was left of the budget");
    assert.strictEqual(room.state.endReason, `${EndReason.WIN_PREFIX}${room.state.players.get(o.sessionId)!.seat}`);
  });

  it("moving to a second tab is not quitting and costs no away time", async () => {
    const { room, x, o } = await startedGame();
    Object.assign(room, { awayBudgetSeconds: 0.3, minGraceSeconds: 0.1 });
    let tab = o;
    for (let i = 0; i < 3; i++) {
      // The old tab is still connected, as when the site is opened again.
      tab.reconnection.enabled = false;
      tab = (await colyseus.sdk.reconnect(tab.reconnectionToken)) as typeof o;
      await sleep(250);
      assert.strictEqual(room.state.phase, Phase.PLAYING);
      assert.strictEqual(room.state.players.get(o.sessionId)?.connected, true);
    }
    await move(room, x, 0);
    await move(room, tab, 4);
    assert.strictEqual(room.state.oMarks, "4");
  });

  it("plays whole matches against a computer, which is always up for another", async () => {
    const room = (await colyseus.createRoom(TICTACTOE, {})) as unknown as TicTacToeRoom;
    // The person never taps, so the clock plays for them.
    Object.assign(room, { roundPauseMs: 5, scrambleMs: 0, botThinkMs: 5, turnSeconds: 1, secondMs: 5 });
    const ann = await colyseus.connectTo(room, { nickname: "Ann" });
    ann.send(LobbyMsg.ADD_BOT, { level: "hard" });
    await until(() => room.state.players.size === 2);
    ann.send(LobbyMsg.START, {});
    for (let match = 0; match < 2; match++) {
      await until(() => room.state.phase === Phase.ENDED, 10_000);
      assert.match(room.state.endReason, /^(win:[01]|draw)$/);
      assert.strictEqual(inside(room).awayBudgetSeconds, undefined, "a computer doesn't mind waiting");
      ann.send(LobbyMsg.REMATCH, {});
      await until(() => room.state.phase === Phase.PLAYING);
    }
  });

  it("takes a computer's level from the host, and falls back to easy", async () => {
    for (const [asked, given] of [[{ level: "medium" }, "medium"], [{ level: "genius" }, "easy"], [null, "easy"]] as const) {
      const room = (await colyseus.createRoom(TICTACTOE, {})) as unknown as TicTacToeRoom;
      const host = await colyseus.connectTo(room, { nickname: "Ann" });
      host.send(LobbyMsg.ADD_BOT, asked);
      await until(() => room.state.players.size === 2);
      const bot = [...room.state.players.values()].find((p) => p.isBot) as TicTacToePlayer;
      assert.strictEqual(bot.level, given);
    }
  });
});
