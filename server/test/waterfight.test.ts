// Water Fight room — integration tests (real SDK clients via @colyseus/testing).
// Mirrors splendor.test.ts: full game to a win, illegal/out-of-turn ignored,
// rematch reset, and hidden-hand @view() survives a refresh.
import assert from "node:assert/strict";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { defineRoom, defineServer } from "colyseus";
import { beatsOf, EndReason, LobbyMsg, Phase, ServerMsg, WATER_FIGHT, WaterFightEngine, WaterFightMsg, WF_MODES } from "@backbone/shared";
import { WaterFightRoom } from "../src/games/waterfight/WaterFightRoom.js";
import { parseSave, serializeSave } from "../src/games/waterfight/save.js";
import { letIn, sleep, until } from "./StubRoom.js";

const { RandomPolicy, assertInvariants, createGame } = WaterFightEngine;

// ---- save-blob validator (pure; no Colyseus harness needed) ----
describe("water fight save validator", () => {
  function validBlob(): any {
    const engine = createGame(2, 7);
    return serializeSave({
      engine,
      seats: [
        { nickname: "A", isBot: false, gone: false },
        { nickname: "B", isBot: false, gone: false },
      ],
      options: { mode: "normal", fighters: true },
    });
  }

  it("accepts a clean blob and rejects tampered/inconsistent ones", () => {
    const good = validBlob();
    assert.ok(parseSave(good), "a clean blob validates");
    const tamper = (mut: (b: any) => void): unknown => {
      const b = JSON.parse(JSON.stringify(good));
      mut(b);
      return parseSave(b);
    };
    // XSS source: a card kind that isn't a real CardKind
    assert.strictEqual(tamper((b) => (b.engine.players[0].hand = [{ id: 1, kind: "<img src=x onerror=alert(1)>" }])), null, "junk card kind rejected");
    // soft-lock: DEFEND await with no attack object
    assert.strictEqual(tamper((b) => (b.engine.awaiting = { seats: [1], kind: "DEFEND" })), null, "DEFEND without an attack rejected");
    // soft-lock: DISCARD await with nothing to discard
    assert.strictEqual(tamper((b) => (b.engine.awaiting = { seats: [0], kind: "DISCARD" })), null, "DISCARD with hand <= limit rejected");
    // desync: a MOVE await that doesn't head the turn seat
    assert.strictEqual(tamper((b) => { b.engine.turnSeat = 0; b.engine.awaiting = { seats: [1], kind: "MOVE" }; }), null, "MOVE/turn desync rejected");
    // soft-lock: a bogus pending support kind
    assert.strictEqual(tamper((b) => { b.engine.awaiting = { seats: [1], kind: "REACT" }; b.engine.pending = { kind: "SUPPORT", attacker: 0, target: 1, support: "bogus", redirectedSeats: [] }; }), null, "bogus pending support rejected");
    // soft-lock: a live game awaiting nobody
    assert.strictEqual(tamper((b) => { b.engine.over = false; b.engine.awaiting = { seats: [], kind: "GAME_OVER" }; }), null, "live game awaiting nobody rejected");
    // a throw waiting on a rescue with no throw
    assert.strictEqual(tamper((b) => (b.engine.awaiting = { seats: [0], kind: "POWER_SAVE" })), null, "POWER_SAVE without a throw rejected");
    // made-up fighters, extra uses, unknown events, unknown modes
    assert.strictEqual(tamper((b) => (b.engine.players[0].fighter = "constructor")), null, "bogus fighter rejected");
    assert.strictEqual(tamper((b) => Object.assign(b.engine.players[0], { fighter: "guardian", fighterUses: 99 })), null, "extra fighter uses rejected");
    assert.strictEqual(tamper((b) => (b.engine.mainDeck.find((c: any) => c.kind === "event").event = "meteor")), null, "bogus event rejected");
    assert.strictEqual(tamper((b) => (b.options.mode = "toString")), null, "bogus mode rejected");
    // version mismatch
    assert.strictEqual(tamper((b) => (b.engine.engineVersion = "9.9.9")), null, "engine version mismatch rejected");
  });

  it("accepts a game saved during the opening roll or a Storm Cloud's attack", () => {
    const save = (engine: WaterFightEngine.GameState) =>
      parseSave(JSON.parse(JSON.stringify(serializeSave({ engine, seats: [0, 1, 2].map((i) => ({ nickname: `P${i}`, isBot: false, gone: false })), options: { mode: "normal", fighters: true } }))));
    const rolling = WaterFightEngine.applyRoll(createGame(3, 7, { openingRoll: true }, undefined, ["striker", "guardian", "tycoon"]), 1).state;
    const back = save(rolling)!;
    assert.deepEqual(back.engine.awaiting, { seats: [0, 2], kind: "ROLL" });
    assert.deepEqual(back.engine.rolls, rolling.rolls);
    assert.equal(back.engine.players[1]!.fighter, "guardian");
    const g = createGame(3, 7);
    Object.assign(g.players[0]!, { lives: 0, out: true, stormCloud: true });
    g.splashPile.push(g.splashPile.splice(g.splashPile.lastIndexOf("hit"), 1)[0]!);
    let r = WaterFightEngine.applyMove(g, { kind: "STORM_THROW" });
    r = WaterFightEngine.applyResolution(r.state, { kind: "DRAW_SPLASH" });
    assert.equal(r.awaiting.kind, "DEFEND", "everyone starts with a Dodge");
    assert.ok(save(r.state));
  });

  it("round-trips a finalBlow and coerces a bogus means to null (cosmetic, never rejects the load)", () => {
    const overBlob = (means: unknown): any => {
      const b = JSON.parse(JSON.stringify(validBlob()));
      b.engine.over = true;
      b.engine.winner = 0;
      b.engine.endReason = "last-standing";
      b.engine.awaiting = { seats: [], kind: "GAME_OVER" };
      b.engine.players[1].lives = 0;
      b.engine.players[1].out = true;
      b.engine.players[1].stormCloud = true; // a normal-play soak becomes a Storm Cloud
      b.engine.finalBlow = { attacker: 0, victim: 1, means };
      return b;
    };
    const ok = parseSave(overBlob("basic")) as any;
    assert.ok(ok, "an over-engine blob with a valid finalBlow loads");
    assert.deepEqual(ok.engine.finalBlow, { attacker: 0, victim: 1, means: "basic" });
    const ok2 = parseSave(overBlob("<script>")) as any;
    assert.ok(ok2, "a bogus means still loads (not rejected)");
    assert.strictEqual(ok2.engine.finalBlow, null, "bogus means coerced to null");
  });
});

function makeConfig() {
  return defineServer({
    rooms: { [WATER_FIGHT]: defineRoom(WaterFightRoom) },
  });
}

describe("water fight room", () => {
  let colyseus: ColyseusTestServer<ReturnType<typeof makeConfig>>;

  before(async () => {
    colyseus = await boot(makeConfig());
  });
  after(async () => colyseus.shutdown());
  beforeEach(async () => await colyseus.cleanup());

  async function startedGame(seed = 42, playerCount = 2, beforeStart?: (room: WaterFightRoom) => void) {
    const room = (await colyseus.createRoom(WATER_FIGHT, { seed })) as unknown as WaterFightRoom;
    const clients = [];
    for (let i = 0; i < playerCount; i++) {
      clients.push(await colyseus.connectTo(room, { nickname: `Player${i}` }));
    }
    // Turn off the auto-pass timers so the test fully drives every decision.
    room.state.turnSeconds = 0;
    room.state.reactionSeconds = 0;
    // Shrink the end-of-game reveal beat so tests that drive to a win reach ENDED
    // quickly via the auto-advance timer (a test observing the beat re-raises it).
    room.revealHoldMs = 40;
    room.awayWaitMs = 100; // and the wait for someone who dropped
    // A bare table: seat 0 starts with 2 cards, no Events, 3 lives, no fighters, and every
    // prompt is asked. The real opening has its own tests below.
    room.rules = { eventDensity: 0, startingLives: 3, startingHand: 0, startingGear: 0, passDraw: 0, autoPass: false };
    room.state.fighters = false;
    beforeStart?.(room);
    clients[0]!.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    return { room, clients };
  }

  /** Replace a seat's hand with cards of these kinds. */
  const deal = (room: WaterFightRoom, seat: number, kinds: string[]): void => {
    room.engine.players[seat]!.hand = kinds.map((kind, i) => ({ id: 20000 + seat * 100 + i, kind })) as never;
  };

  it("plays a full 2p game to a win (driven by a policy)", async function () {
    this.timeout(60000);
    const { room, clients } = await startedGame(7);
    const policy = new RandomPolicy(1);
    const bySession = new Map(clients.map((c) => [c.sessionId, c]));

    let guard = 0;
    // Drive on the ENGINE (not phase): on game-over the room holds phase=PLAYING for
    // the reveal beat, so a phase-based loop would run a body with no awaited seat.
    while (!room.engine.over) {
      assert.ok(++guard < 6000, "game did not terminate");
      const prev = room.engine;
      const seat = prev.awaiting.seats[0]!;
      const actor = bySession.get(room.seatOrder[seat]!)!;
      if (prev.awaiting.kind === "MOVE") {
        actor.send(WaterFightMsg.MOVE, policy.move(prev));
      } else {
        actor.send(WaterFightMsg.RESOLVE, policy.resolve(prev));
      }
      await until(() => room.engine !== prev || room.engine.over, 5000);
      assertInvariants(room.engine);
    }

    // The reveal beat holds, then auto-advances (revealHoldMs=40 from startedGame).
    await until(() => room.state.phase === Phase.ENDED);
    assert.strictEqual(room.state.phase, Phase.ENDED);
    assert.ok(
      room.state.endReason.startsWith(EndReason.WIN_PREFIX) || room.state.endReason === EndReason.DRAW,
      `unexpected endReason ${room.state.endReason}`,
    );
    assert.strictEqual(room.state.currentTurn, "", "turn cleared after game end");
  });

  it("ignores illegal and out-of-turn messages", async () => {
    const { room, clients } = await startedGame(5);
    const a = clients[0]!;
    const b = clients[1]!;
    const before = room.engine;
    // seat 0 is the opening turn; b acting + garbage payloads must do nothing
    b.send(WaterFightMsg.MOVE, { kind: "THROW", target: 0 });
    a.send(WaterFightMsg.MOVE, {});
    a.send(WaterFightMsg.MOVE, { kind: "NOPE" });
    a.send(WaterFightMsg.MOVE, { kind: "THROW", target: 0 }); // target self
    a.send(WaterFightMsg.RESOLVE, { kind: "DEFEND", defense: "miss" }); // not awaiting a resolution
    await sleep(120);
    assert.strictEqual(room.engine, before, "engine untouched by garbage / out-of-turn input");
    assert.strictEqual(room.state.currentTurn, a.sessionId, "still seat 0's turn");

    // A legal move from the right player advances the engine.
    a.send(WaterFightMsg.MOVE, { kind: "END_TURN" });
    await until(() => room.engine !== before);
    assert.strictEqual(room.state.turnSeat, 1, "turn advanced to seat 1");
  });

  it("hides each hand from opponents, including across a refresh", async () => {
    const { room, clients } = await startedGame(11, 2);
    const a = clients[0]!;
    const b = clients[1]!;
    const aState = () => a.state as unknown as { seats: { hand: { length: number }; handCount: number }[] };
    const bState = () => b.state as unknown as { seats: { hand: { length: number }; handCount: number }[] };

    await until(() => room.engine.players[0]!.hand.length === 2);
    await until(() => (aState().seats?.at(0)?.hand?.length ?? 0) === 2);
    assert.strictEqual(aState().seats.at(0)!.handCount, 2, "public count visible to owner");
    await until(() => bState().seats?.at(0)?.handCount === 2);
    assert.strictEqual(bState().seats.at(0)!.hand?.length ?? 0, 0, "opponent sees no card identities");

    // Refresh-style reconnect of the owner.
    const token = a.reconnectionToken;
    const aSessionId = a.sessionId;
    await a.leave(false);
    await until(() => room.state.players.get(aSessionId)?.connected === false);
    const a2 = await colyseus.sdk.reconnect(token);
    const a2State = () => a2.state as unknown as { seats: { hand: { length: number } }[] };
    await until(() => (a2State().seats?.at(0)?.hand?.length ?? 0) === 2, 5000);
    assert.strictEqual(bState().seats.at(0)!.hand?.length ?? 0, 0, "opponent still blind after the refresh");
  });

  it("rematch fully resets the game", async () => {
    const { room, clients } = await startedGame(3);
    const a = clients[0]!;
    const b = clients[1]!;

    // Force a quick finish: seat 1 at 1 life, seat 0 throws a guaranteed hit.
    room.engine.players[1]!.lives = 1;
    room.engine.players[0]!.hand = [{ id: 10000, kind: "balloon" }];
    room.engine.players[1]!.hand = [];
    room.engine.splashPile = ["hit", "hit"];
    a.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW");
    a.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await until(() => room.engine.awaiting.kind === "DEFEND");
    b.send(WaterFightMsg.RESOLVE, { kind: "DEFEND", defense: "pass" });
    await until(() => room.state.phase === Phase.ENDED);
    assert.strictEqual(room.state.endReason, `${EndReason.WIN_PREFIX}0`);

    const oldEngine = room.engine;
    a.send(LobbyMsg.REMATCH, {});
    b.send(LobbyMsg.REMATCH, {});
    await until(() => room.state.phase === Phase.PLAYING);
    assert.notStrictEqual(room.engine, oldEngine, "fresh engine");
    assert.strictEqual(room.engine.players[0]!.lives, 3, "lives reset");
    assert.strictEqual(room.engine.players[1]!.lives, 3);
    assert.strictEqual(room.state.currentTurn, a.sessionId, "seat 0 starts again");
  });

  // ---- end-of-game reveal beat ----

  /** Drive seat 0 to soak seat 1 (game over), returning once the engine is over. */
  async function driveToWin(
    room: WaterFightRoom,
    a: { send: (t: string, p: unknown) => void },
    b: { send: (t: string, p: unknown) => void },
  ): Promise<void> {
    room.engine.players[1]!.lives = 1;
    room.engine.players[0]!.hand = [{ id: 10000, kind: "balloon" }] as never;
    room.engine.players[1]!.hand = [] as never;
    room.engine.splashPile = ["hit", "hit"];
    a.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW");
    a.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await until(() => room.engine.awaiting.kind === "DEFEND");
    b.send(WaterFightMsg.RESOLVE, { kind: "DEFEND", defense: "pass" });
    await until(() => room.engine.over);
  }

  it("holds a reveal beat (phase PLAYING) at game-over, then CONTINUE advances to ENDED", async () => {
    const { room, clients } = await startedGame(3);
    const [a, b] = clients;
    room.revealHoldMs = 5000; // observe the beat; CONTINUE will advance it early
    await driveToWin(room, a!, b!);
    await until(() => room.state.result.pending);
    assert.strictEqual(room.state.phase, Phase.PLAYING, "phase held during the beat");
    assert.ok(room.engine.over, "engine is over while the beat holds");
    assert.strictEqual(room.state.result.winnerSeat, 0, "winner projected");
    assert.strictEqual(room.state.result.endKind, "last-standing");
    assert.strictEqual(room.state.result.blowMeans, "basic", "the finishing card is named");
    assert.strictEqual(room.state.result.blowAttacker, 0);
    assert.strictEqual(room.state.result.blowVictim, 1);

    a!.send(WaterFightMsg.CONTINUE, {});
    await until(() => room.state.phase === Phase.ENDED);
    assert.ok(room.state.endReason.startsWith(EndReason.WIN_PREFIX), "ended on a win");
    assert.strictEqual(room.state.result.pending, false, "beat cleared at ENDED");
  });

  it("auto-advances the reveal beat when nobody taps Continue", async () => {
    const { room, clients } = await startedGame(3);
    const [a, b] = clients;
    room.revealHoldMs = 60; // short timer; NO Continue sent (covers bot/idle tables)
    await driveToWin(room, a!, b!);
    await until(() => room.state.phase === Phase.ENDED, 3000);
    assert.ok(room.state.endReason.startsWith(EndReason.WIN_PREFIX), "ended via the auto-advance timer");
  });

  it("ignores CONTINUE when there is no reveal beat", async () => {
    const { room, clients } = await startedGame(3);
    const before = room.engine;
    clients[0]!.send(WaterFightMsg.CONTINUE, {}); // game not over -> no-op
    await sleep(120);
    assert.strictEqual(room.engine, before, "engine untouched");
    assert.strictEqual(room.state.phase, Phase.PLAYING, "still playing");
  });

  it("reconstructs the reveal beat for a player who refreshes mid-beat", async () => {
    const { room, clients } = await startedGame(3);
    const [a, b] = clients;
    room.revealHoldMs = 5000;
    await driveToWin(room, a!, b!);
    await until(() => room.state.result.pending);
    const token = b!.reconnectionToken;
    const bId = b!.sessionId;
    await b!.leave(false);
    await until(() => room.state.players.get(bId)?.connected === false);
    const b2 = await colyseus.sdk.reconnect(token);
    const b2State = () => b2.state as unknown as { phase: string; result: { pending: boolean; winnerSeat: number } };
    await until(() => b2State().result?.pending === true, 5000);
    assert.strictEqual(b2State().phase, Phase.PLAYING, "reconnector still sees the beat");
    assert.strictEqual(b2State().result.winnerSeat, 0, "winner synced to the reconnector");
    b2.send(WaterFightMsg.CONTINUE, {}); // the reconnected client can still advance
    await until(() => room.state.phase === Phase.ENDED);
  });

  it("a rematch clears the reveal result fields", async () => {
    const { room, clients } = await startedGame(3);
    const [a, b] = clients;
    await driveToWin(room, a!, b!);
    await until(() => room.state.phase === Phase.ENDED); // revealHoldMs=40 auto-advances
    a!.send(LobbyMsg.REMATCH, {});
    b!.send(LobbyMsg.REMATCH, {});
    await until(() => room.state.phase === Phase.PLAYING);
    assert.strictEqual(room.state.result.pending, false, "pending reset");
    assert.strictEqual(room.state.result.endKind, "", "endKind reset");
    assert.strictEqual(room.state.result.blowMeans, "", "blowMeans reset");
    assert.strictEqual(room.state.result.blowAttacker, -1, "blowAttacker reset");
  });

  it("the chosen mode and fighter setting carry into a rematch", async () => {
    const { room, clients } = await startedGame(3, 2, (r) => {
      r.state.mode = "quick";
      r.state.fighters = true;
      r.rules = { autoPass: false, eventDensity: 0, startingHand: 0, startingGear: 0 };
    });
    const [a, b] = clients;
    assert.strictEqual(room.engine.players[0]!.lives, WF_MODES.quick.options.startingLives);
    const fighter = room.engine.players[0]!.fighter;
    assert.ok(fighter, "a fighter was dealt to someone who didn't pick");
    room.engine.players[1]!.fighter = null; // no Water Wall in the way
    room.engine.players[1]!.fighterUses = 0;
    await driveToWin(room, a!, b!);
    await until(() => room.state.phase === Phase.ENDED);
    a!.send(LobbyMsg.REMATCH, {});
    b!.send(LobbyMsg.REMATCH, {});
    await until(() => room.state.phase === Phase.PLAYING);
    assert.strictEqual(room.state.maxLives, 3);
    assert.ok(room.engine.players.every((p) => p.lives === 3 && p.fighter));
  });

  it("with 2 players, the fight goes on against a computer when one leaves, and they can come back once the host lets them", async function () {
    this.timeout(12_000);
    const { room, clients } = await startedGame(42, 2, (r) => {
      r.botDelayMs = 5;
    });
    await clients[1]!.leave(true);
    await until(() => room.state.seats[1]!.gone);
    assert.strictEqual(room.state.phase, Phase.PLAYING);
    assert.ok(room.engine.log.some((l) => /Player1 left/.test(l)));
    deal(room, 1, ["balloon", "balloon"]);
    clients[0]!.send(WaterFightMsg.MOVE, { kind: "END_TURN" });
    await until(() => [...room.state.events].some((e) => e.kind === "attack" && e.seat === 1), 4000);
    const back = await letIn(colyseus.sdk, room, clients[0], "Player1", 1);
    await until(() => room.state.seats[1]!.sessionId === back.sessionId);
    assert.strictEqual(room.state.seats[1]!.gone, false);
    assert.strictEqual(room.state.seats[1]!.nickname, "Player1");
  });

  it("everyone who left gets their own seat back, whoever returns first", async () => {
    const { room, clients } = await startedGame(42, 3);
    await clients[1]!.leave(true);
    await clients[2]!.leave(true);
    await until(() => room.state.seats[1]!.gone && room.state.seats[2]!.gone);
    assert.strictEqual(room.state.phase, Phase.PLAYING);
    const back = await letIn(colyseus.sdk, room, clients[0], "player2", 2);
    await until(() => room.state.seats[2]!.sessionId === back.sessionId);
    assert.ok(room.state.seats[1]!.gone, "the other seat still waits for its own player");
  });

  it("someone leaves in the middle of an attack on them, and a newcomer takes over the seat", async () => {
    const { room, clients } = await startedGame(42, 3, (r) => {
      r.botDelayMs = 5;
    });
    deal(room, 0, ["balloon"]);
    deal(room, 1, []);
    room.engine.splashPile = ["hit", "hit"];
    clients[0]!.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW");
    clients[0]!.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await until(() => room.engine.awaiting.kind === "DEFEND" && room.engine.awaiting.seats.includes(1));
    await clients[1]!.leave(true);
    await until(() => room.engine.awaiting.kind !== "DEFEND", 4000); // the computer answers for them
    const zoe = await letIn(colyseus.sdk, room, clients[0], "Zoe", 1);
    assert.strictEqual(room.state.seats[1]!.sessionId, zoe.sessionId);
    assert.strictEqual(room.state.seats[1]!.nickname, "Zoe");
    await until(() => zoe.state?.seats?.at(1)?.hand !== undefined);
    assert.strictEqual(room.state.phase, Phase.PLAYING);
  });

  it("the fight ends when nobody but computer players is left", async () => {
    const room = (await colyseus.createRoom(WATER_FIGHT, { seed: 3 })) as unknown as WaterFightRoom;
    const a = await colyseus.connectTo(room, { nickname: "Ann" });
    const b = await colyseus.connectTo(room, { nickname: "Ben" });
    a.send(LobbyMsg.ADD_BOT, {});
    await until(() => room.state.players.size === 3);
    a.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    await a.leave(true);
    await until(() => room.state.players.size === 2);
    assert.strictEqual(room.state.phase, Phase.PLAYING, "Ben is still here");
    await b.leave(true);
    await until(() => room.state.phase === Phase.ENDED);
    assert.strictEqual(room.state.endReason, EndReason.ABANDONED);
    assert.strictEqual(room.state.result.pending, false, "no ending to show anybody");
  });

  it("a fight saved after somebody left can be opened by the one who stayed", async () => {
    const { room, clients } = await startedGame(42, 2);
    await clients[1]!.leave(true);
    await until(() => room.state.seats[1]!.gone);
    let blob: any;
    clients[0]!.onMessage(ServerMsg.SAVE_DATA, (x) => (blob = x));
    clients[0]!.send(LobbyMsg.SAVE, {});
    await until(() => !!blob);
    const again = (await colyseus.createRoom(WATER_FIGHT, {})) as unknown as WaterFightRoom;
    const host = await colyseus.connectTo(again, { nickname: "Player0" });
    host.send(LobbyMsg.START, {});
    await sleep(80);
    assert.strictEqual(again.state.phase, Phase.LOBBY, "a new fight still needs 2");
    host.send(LobbyMsg.LOAD, blob);
    await until(() => again.state.loadedSave !== "");
    host.send(LobbyMsg.START, {});
    await until(() => again.state.phase === Phase.PLAYING);
    assert.ok(again.state.seats[1]!.gone);
  });

  // ---- Phase D: the reaction sub-phase over the wire ----

  /** Drive seat 0 into a guaranteed-Hit basic throw at seat 1, opening the
   *  defender's DEFEND ladder. Returns once the engine awaits seat 1's DEFEND. */
  async function openDefendLadder(
    room: WaterFightRoom,
    a: { send: (t: string, p: unknown) => void },
    attackerHand: { id: number; kind: string }[],
    defenderHand: { id: number; kind: string }[],
  ): Promise<void> {
    room.engine.players[0]!.hand = attackerHand as never;
    room.engine.players[1]!.hand = defenderHand as never;
    room.engine.splashPile = ["hit", "hit", "hit"];
    a.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    // The throw now waits for the attacker (seat 0) to flip the Splash Pile.
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW" && room.engine.awaiting.seats[0] === 0);
    a.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await until(() => room.engine.awaiting.kind === "DEFEND" && room.engine.awaiting.seats[0] === 1);
  }

  it("accepts a reaction ONLY from the awaited (non-current) seat", async () => {
    const { room, clients } = await startedGame(31, 3);
    const [a, b, c] = clients as [typeof clients[0], typeof clients[0], typeof clients[0]];
    await openDefendLadder(room, a!, [{ id: 10000, kind: "balloon" }], [{ id: 10001, kind: "miss" }]);

    const before = room.engine;
    a!.send(WaterFightMsg.RESOLVE, { kind: "DEFEND", defense: "miss" }); // attacker, not awaited
    c!.send(WaterFightMsg.RESOLVE, { kind: "DEFEND", defense: "miss" }); // bystander, not awaited
    await sleep(120);
    assert.strictEqual(room.engine, before, "only the awaited defender may resolve");

    b!.send(WaterFightMsg.RESOLVE, { kind: "DEFEND", defense: "miss" }); // the awaited defender
    await until(() => room.engine !== before);
    assert.strictEqual(room.engine.awaiting.kind, "ATTACKER_RESPOND", "the ladder advanced to the attacker");
    assert.strictEqual(room.engine.awaiting.seats[0], 0);
  });

  it("runs the full alternating ladder over the wire", async () => {
    const { room, clients } = await startedGame(33);
    const [a, b] = clients;
    await openDefendLadder(room, a!, [{ id: 10000, kind: "balloon" }, { id: 10002, kind: "hit" }], [{ id: 10001, kind: "miss" }]);

    b!.send(WaterFightMsg.RESOLVE, { kind: "DEFEND", defense: "miss" });
    await until(() => room.engine.awaiting.kind === "ATTACKER_RESPOND");
    a!.send(WaterFightMsg.RESOLVE, { kind: "ATTACKER_RESPOND", respond: "hit" });
    await until(() => room.engine.awaiting.kind === "DEFEND");
    b!.send(WaterFightMsg.RESOLVE, { kind: "DEFEND", defense: "pass" });
    await until(() => room.engine.players[1]!.lives === 2);
    assert.strictEqual(room.engine.players[1]!.lives, 2, "Hit cancelled the block -> the throw landed");
  });

  it("opens a Towel window; only the target may cancel", async () => {
    const { room, clients } = await startedGame(35, 3);
    const [a, b, c] = clients as [typeof clients[0], typeof clients[0], typeof clients[0]];
    room.engine.players[0]!.hand = [{ id: 10000, kind: "balloon" }] as never;
    room.engine.players[1]!.hand = [{ id: 10001, kind: "towel" }] as never;
    room.engine.splashPile = ["hit", "hit"];
    a!.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "REACT" && room.engine.awaiting.seats[0] === 1);

    const before = room.engine;
    c!.send(WaterFightMsg.RESOLVE, { kind: "REACT", action: "towel" }); // bystander cannot
    await sleep(100);
    assert.strictEqual(room.engine, before, "only the target may react");

    b!.send(WaterFightMsg.RESOLVE, { kind: "REACT", action: "towel" });
    await until(() => room.engine.awaiting.kind !== "REACT");
    assert.strictEqual(room.engine.players[1]!.lives, 3, "Towel cancelled the throw — no damage");
  });

  it("the reaction timer auto-passes an idle defender", async function () {
    this.timeout(8000);
    const { room, clients } = await startedGame(37);
    const [a] = clients;
    room.state.reactionSeconds = 1; // 1s auto-pass
    await openDefendLadder(room, a!, [{ id: 10000, kind: "balloon" }], []);
    // The defender never responds; the room auto-passes after ~1s.
    await until(() => room.engine.players[1]!.lives === 2, 5000);
    assert.strictEqual(room.engine.turnSeat, 1, "the throw landed and the turn advanced, unattended");
  });

  it("keeps the defender's hand private during a reaction", async () => {
    const { room, clients } = await startedGame(39);
    const [a, b] = clients;
    await openDefendLadder(room, a!, [{ id: 10000, kind: "balloon" }], [{ id: 10001, kind: "miss" }]);
    type SeatsView = { seats: { hand: { length: number; at(i: number): { kind: string } | undefined }; handCount: number }[] };
    const aState = () => a!.state as unknown as SeatsView;
    const bState = () => b!.state as unknown as SeatsView;
    await until(() => bState().seats?.at(1)?.hand?.at(0)?.kind === "miss", 3000);
    assert.strictEqual(bState().seats.at(1)!.hand.at(0)!.kind ?? "", "miss", "the defender sees their own Miss");
    assert.strictEqual(aState().seats.at(1)!.hand?.length ?? 0, 0, "the attacker cannot see the defender's hand");
    assert.ok((aState().seats.at(1)!.handCount ?? 0) >= 1, "but knows the size");
  });

  it("saves and resumes a game (validated blob), and rejects a tampered one", async () => {
    const { room, clients } = await startedGame(45);
    const [a] = clients;
    a!.send(WaterFightMsg.MOVE, { kind: "END_TURN" });
    await until(() => room.engine.turnCount === 1);

    let saved: any = null;
    a!.onMessage(ServerMsg.SAVE_DATA, (blob: unknown) => {
      saved = blob;
    });
    a!.send(LobbyMsg.SAVE, {});
    await until(() => saved !== null);
    assert.ok(parseSave(saved), "the produced blob validates");
    assert.strictEqual(parseSave({ v: 1, seats: [], options: {}, engine: { engineVersion: "x" } }), null, "tampered blob rejected");
    const savedTurnCount = saved.engine.turnCount;

    // Resume in a fresh room with the same lineup.
    const room2 = (await colyseus.createRoom(WATER_FIGHT, {})) as unknown as WaterFightRoom;
    const c0 = await colyseus.connectTo(room2, { nickname: "Player0" });
    await colyseus.connectTo(room2, { nickname: "Player1" });
    c0.send(LobbyMsg.LOAD, saved);
    await until(() => room2.state.loadedSave !== "");
    c0.send(LobbyMsg.START, {});
    await until(() => room2.state.phase === Phase.PLAYING);
    assert.strictEqual(room2.engine.turnCount, savedTurnCount, "resumed at the saved turn");
    assert.deepStrictEqual(room2.engine.events, [], "the event stream is ephemeral — never resumed from a save");
    assertInvariants(room2.engine);
  });

  it("CONFIG is host-only, lobby-only, and takes only real modes", async () => {
    const room = (await colyseus.createRoom(WATER_FIGHT, {})) as unknown as WaterFightRoom;
    const host = await colyseus.connectTo(room, { nickname: "Host" });
    const other = await colyseus.connectTo(room, { nickname: "Other" });
    assert.strictEqual(room.state.mode, "normal");

    other.send(WaterFightMsg.CONFIG, { mode: "chaos", fighters: false }); // not the host
    host.send(WaterFightMsg.CONFIG, { mode: "toString", fighters: "no" });
    await sleep(100);
    assert.strictEqual(room.state.mode, "normal");
    assert.strictEqual(room.state.fighters, true);

    host.send(WaterFightMsg.CONFIG, { mode: "chaos" });
    host.send(WaterFightMsg.CONFIG, { fighters: false });
    await until(() => room.state.mode === "chaos" && !room.state.fighters);

    host.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    assert.strictEqual(room.engine.options.eventDensity, 19);
    assert.ok(room.engine.players.every((p) => p.fighter === null));
    assert.strictEqual(room.state.shopCost, 3);
    host.send(WaterFightMsg.CONFIG, { mode: "quick" }); // mid-game
    await sleep(100);
    assert.strictEqual(room.state.mode, "chaos", "CONFIG is ignored once playing");
  });

  it("each fighter goes to one player; the rest are dealt from what's left", async () => {
    const room = (await colyseus.createRoom(WATER_FIGHT, {})) as unknown as WaterFightRoom;
    const a = await colyseus.connectTo(room, { nickname: "A" });
    const b = await colyseus.connectTo(room, { nickname: "B" });
    const pick = (c: { sessionId: string }) => (room.state.players.get(c.sessionId) as unknown as { fighter: string }).fighter;
    a.send(WaterFightMsg.FIGHTER, { fighter: "guardian" });
    await until(() => pick(a) === "guardian");
    b.send(WaterFightMsg.FIGHTER, { fighter: "guardian" }); // taken
    b.send(WaterFightMsg.FIGHTER, { fighter: "wizard" }); // no such fighter
    await sleep(100);
    assert.strictEqual(pick(b), "");
    b.send(WaterFightMsg.FIGHTER, { fighter: "tycoon" });
    await until(() => pick(b) === "tycoon");
    b.send(WaterFightMsg.FIGHTER, { fighter: "" }); // changed their mind
    await until(() => pick(b) === "");
    a.send(LobbyMsg.ADD_BOT, {});
    a.send(LobbyMsg.ADD_BOT, {});
    a.send(LobbyMsg.ADD_BOT, {});
    await until(() => room.state.players.size === 5);
    a.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    const got = room.engine.players.map((p) => p.fighter);
    assert.strictEqual(got[0], "guardian");
    assert.strictEqual(new Set(got).size, 5);
    assert.ok(!got.includes(null));
    assert.strictEqual(room.state.seats[0]!.fighter, "guardian", "synced for everyone to see");
  });

  it("everyone rolls for first at once: people in any order, computers on their own, the clock for the rest", async () => {
    const room = (await colyseus.createRoom(WATER_FIGHT, { seed: 12 })) as unknown as WaterFightRoom;
    const a = await colyseus.connectTo(room, { nickname: "A" });
    const b = await colyseus.connectTo(room, { nickname: "B" });
    const c = await colyseus.connectTo(room, { nickname: "C" });
    a.send(LobbyMsg.ADD_BOT, {});
    await until(() => room.state.players.size === 4);
    room.botDelayMs = 20;
    a.send(LobbyMsg.START, {});
    await until(() => room.state.awaitingKind === "ROLL");
    b.send(WaterFightMsg.RESOLVE, { kind: "ROLL" }); // not first in line
    await until(() => room.state.seats[1]!.roll >= 2);
    await until(() => room.state.seats[3]!.roll >= 2); // the computer didn't wait for A and C
    assert.ok(room.engine.rolls[0]!.length === 0 && room.engine.rolls[2]!.length === 0);
    b.send(WaterFightMsg.RESOLVE, { kind: "ROLL" }); // no second go
    await sleep(60);
    assert.strictEqual(room.engine.rolls[1]!.length, 1);
    // A and C sit there: one timer rolls for both (and for any tie after it).
    assert.ok(room.state.actionDeadline > 0);
    room.state.reactionSeconds = 0.05 as number;
    c.send(WaterFightMsg.RESOLVE, { kind: "ROLL" }); // re-arms the clock with the short time
    await until(() => room.engine.awaiting.kind === "MOVE");
    const top = Math.max(...room.engine.rolls.map((r) => r[0]!));
    assert.strictEqual(room.engine.rolls[room.engine.turnSeat]![0], top);
  });

  it("shop, fighter move and attack in one turn over the wire, with the shop shelf synced", async () => {
    const { room, clients } = await startedGame(19, 2);
    const a = clients[0]!;
    assert.deepStrictEqual([...room.state.shop].map((c) => c.id), WaterFightEngine.faceUpCards(room.engine).map((c) => c.id));
    Object.assign(room.engine.players[0]!, { fighter: "striker", fighterUses: 1 });
    room.engine.players[0]!.hand = [{ id: 10000, kind: "treasure" }, { id: 10001, kind: "treasure" }];
    room.engine.players[1]!.hand = [];
    const want = room.state.shop[3]!.id;
    a.send(WaterFightMsg.MOVE, { kind: "SHOP", sellIds: [10000, 10001], buyIds: [want] });
    await until(() => room.state.shopped);
    assert.ok(room.engine.players[0]!.hand.some((c) => c.id === want));
    assert.ok(![...room.state.shop].some((c) => c.id === want), "a new card took its place");
    a.send(WaterFightMsg.MOVE, { kind: "FIGHTER" });
    await until(() => room.state.seats[0]!.cannonball);
    a.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "DEFEND");
    assert.strictEqual(room.state.attackDamage, 2);
  });

  it("a missed throw waits for a rescue, and can be saved and resumed there", async () => {
    const { room, clients } = await startedGame(29);
    const a = clients[0]!;
    for (const kind of ["balloon", "hit"]) {
      const i = room.engine.mainDeck.findIndex((c) => c.kind === kind);
      room.engine.players[0]!.hand.push(room.engine.mainDeck.splice(i, 1)[0]!);
    }
    const last = room.engine.splashPile.lastIndexOf("miss");
    room.engine.splashPile.push(room.engine.splashPile.splice(last, 1)[0]!);
    a.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW");
    a.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await until(() => room.state.awaitingKind === "POWER_SAVE");
    assert.strictEqual(room.state.attackTarget, 1, "the prompt can name the target");
    let saved: any = null;
    a.onMessage(ServerMsg.SAVE_DATA, (blob: unknown) => (saved = blob));
    a.send(LobbyMsg.SAVE, {});
    await until(() => saved !== null);
    assert.strictEqual(parseSave(saved)!.engine.awaiting.kind, "POWER_SAVE");
    a.send(WaterFightMsg.RESOLVE, { kind: "POWER_SAVE", use: "hit" });
    await until(() => room.engine.awaiting.kind === "DEFEND");
  });

  it("a defender who disconnects mid-reaction is auto-passed (the table never stalls)", async function () {
    this.timeout(8000);
    const { room, clients } = await startedGame(51);
    const [a, b] = clients;
    await openDefendLadder(room, a!, [{ id: 10000, kind: "balloon" }], []);
    assert.strictEqual(room.engine.awaiting.kind, "DEFEND");
    await b!.leave(false); // the awaited defender drops
    await until(() => room.engine.players[1]!.lives === 2, 5000); // auto-passed -> the throw lands
    assert.notStrictEqual(room.engine.awaiting.kind, "DEFEND", "the reaction resolved without the defender");
  });

  it("saves and resumes a mid-attack (DEFEND) state", async () => {
    const { room, clients } = await startedGame(53);
    const [a] = clients;
    // Give seat 0 a REAL balloon from the deck (preserves conservation) + force a Hit,
    // so the saved blob passes the validator's assertInvariants gate.
    const idx = room.engine.mainDeck.findIndex((c) => c.kind === "balloon");
    room.engine.players[0]!.hand.push(room.engine.mainDeck.splice(idx, 1)[0]!);
    room.engine.splashPile[room.engine.splashPile.length - 1] = "hit"; // force the flip, keep the count
    a!.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW");
    a!.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await until(() => room.engine.awaiting.kind === "DEFEND" && room.engine.awaiting.seats[0] === 1);

    let saved: any = null;
    a!.onMessage(ServerMsg.SAVE_DATA, (blob: unknown) => (saved = blob));
    a!.send(LobbyMsg.SAVE, {});
    await until(() => saved !== null);
    const parsed = parseSave(saved);
    assert.ok(parsed, "the mid-attack blob validates");
    assert.strictEqual(parsed!.engine.awaiting.kind, "DEFEND");
    assert.ok(parsed!.engine.awaiting.attack, "the open attack is preserved");

    const room2 = (await colyseus.createRoom(WATER_FIGHT, {})) as unknown as WaterFightRoom;
    const c0 = await colyseus.connectTo(room2, { nickname: "Player0" });
    await colyseus.connectTo(room2, { nickname: "Player1" });
    c0.send(LobbyMsg.LOAD, saved);
    await until(() => room2.state.loadedSave !== "");
    c0.send(LobbyMsg.START, {});
    await until(() => room2.state.phase === Phase.PLAYING);
    assert.strictEqual(room2.engine.awaiting.kind, "DEFEND", "resumed mid-ladder");
    assert.strictEqual(room2.engine.awaiting.seats[0], 1, "the defender is still the awaited seat");
  });

  it("re-sends the last peek to a reconnecting peeker (syncPrivate)", async () => {
    const { room, clients } = await startedGame(64, 2);
    const a = clients[0]!;
    let reveals = 0;
    a.onMessage(WaterFightMsg.REVEAL, () => (reveals += 1));
    room.engine.players[0]!.hand.push({ id: 10001, kind: "goggles" });
    a.send(WaterFightMsg.MOVE, { kind: "PLAY_SUPPORT", support: "goggles" });
    await until(() => reveals === 1);

    // Refresh-style reconnect: the peeker should re-receive its last peek.
    const token = a.reconnectionToken;
    const aSessionId = a.sessionId;
    await a.leave(false);
    await until(() => room.state.players.get(aSessionId)?.connected === false);
    const a2 = await colyseus.sdk.reconnect(token);
    let re: any = null;
    a2.onMessage(WaterFightMsg.REVEAL, (p: unknown) => (re = p));
    await until(() => re !== null, 5000);
    assert.strictEqual(re.kind, "deck-top", "the reconnecting peeker re-receives its last peek");
    assert.strictEqual(re.cards.length, 3);
  });

  it("saves and resumes a mid-AoE (per-target reaction) state", async () => {
    const { room, clients } = await startedGame(57, 3);
    const a = clients[0]!;
    // Move a real Splash Zone (shop) + balloon (deck) into seat 0 — both conservation-preserving,
    // so the saved blob passes the validator's assertInvariants gate.
    const sz = room.engine.stacks.attack.findIndex((c) => c.kind === "splashzone");
    room.engine.players[0]!.hand.push(room.engine.stacks.attack.splice(sz, 1)[0]!);
    const bi = room.engine.mainDeck.findIndex((c) => c.kind === "balloon");
    room.engine.players[0]!.hand.push(room.engine.mainDeck.splice(bi, 1)[0]!);
    room.engine.splashPile[room.engine.splashPile.length - 1] = "hit"; // force the flip, keep the count
    a.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1, spread: { modifier: "splashzone", extraTargets: [] } });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW");
    a.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await until(() => room.engine.awaiting.attack?.perTargetReactions === true);

    let saved: any = null;
    a.onMessage(ServerMsg.SAVE_DATA, (blob: unknown) => (saved = blob));
    a.send(LobbyMsg.SAVE, {});
    await until(() => saved !== null);
    const parsed = parseSave(saved);
    assert.ok(parsed, "the mid-AoE blob validates");
    assert.strictEqual(parsed!.engine.awaiting.attack!.perTargetReactions, true, "the per-target flag survives");
    assert.ok(Array.isArray(parsed!.engine.awaiting.attack!.redirectedSeats), "redirectedSeats restored");

    const room2 = (await colyseus.createRoom(WATER_FIGHT, {})) as unknown as WaterFightRoom;
    const c0 = await colyseus.connectTo(room2, { nickname: "Player0" });
    await colyseus.connectTo(room2, { nickname: "Player1" });
    await colyseus.connectTo(room2, { nickname: "Player2" });
    c0.send(LobbyMsg.LOAD, saved);
    await until(() => room2.state.loadedSave !== "");
    c0.send(LobbyMsg.START, {});
    await until(() => room2.state.phase === Phase.PLAYING);
    assert.strictEqual(room2.engine.awaiting.attack!.perTargetReactions, true, "resumed the multi-target attack");
    assert.strictEqual(room2.engine.awaiting.attack!.targets.length, 2, "both splash targets preserved");
  });

  it("the attacker's DRAW_SPLASH flips over the wire; a bystander's is ignored", async () => {
    // Regression guard for the sanitizer: a human's DRAW_SPLASH must reach the engine
    // (bots bypass the sanitizer, so a bot-only test would miss a dropped human payload).
    const { room, clients } = await startedGame(71);
    const a = clients[0]!;
    const b = clients[1]!;
    room.engine.players[0]!.hand = [{ id: 10000, kind: "balloon" }] as never;
    room.engine.players[1]!.hand = [] as never;
    room.engine.splashPile = ["hit", "hit"];
    a.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW" && room.engine.awaiting.seats[0] === 0);
    const seqBefore = room.state.lastSplashSeq;

    // A non-attacker's draw is ignored (not the awaited seat).
    b.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await sleep(120);
    assert.strictEqual(room.engine.awaiting.kind, "SPLASH_DRAW", "bystander draw did nothing");

    // The attacker's draw flips: the synced reveal advances and the ladder opens.
    a.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await until(() => room.engine.awaiting.kind === "DEFEND");
    assert.strictEqual(room.state.lastSplashVerdict, "hit", "verdict synced to clients");
    assert.ok(room.state.lastSplashSeq > seqBefore, "lastSplashSeq advanced");
    await until(() => (a.state as unknown as { lastSplashSeq: number }).lastSplashSeq > seqBefore);
  });

  it("saves and resumes a mid-SPLASH_DRAW state", async () => {
    const { room, clients } = await startedGame(73);
    const a = clients[0]!;
    // Real balloon from the deck (conservation) + forced Hit so the blob passes the validator.
    const idx = room.engine.mainDeck.findIndex((c) => c.kind === "balloon");
    room.engine.players[0]!.hand.push(room.engine.mainDeck.splice(idx, 1)[0]!);
    room.engine.splashPile[room.engine.splashPile.length - 1] = "hit";
    a.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW" && room.engine.awaiting.seats[0] === 0);

    let saved: any = null;
    a.onMessage(ServerMsg.SAVE_DATA, (blob: unknown) => (saved = blob));
    a.send(LobbyMsg.SAVE, {});
    await until(() => saved !== null);
    const parsed = parseSave(saved);
    assert.ok(parsed, "the mid-SPLASH_DRAW blob validates");
    assert.strictEqual(parsed!.engine.awaiting.kind, "SPLASH_DRAW");
    assert.ok(parsed!.engine.pendingFlip, "the committed throw (pendingFlip) is preserved");
    assert.strictEqual(parsed!.engine.pendingFlip!.attacker, 0);

    const room2 = (await colyseus.createRoom(WATER_FIGHT, {})) as unknown as WaterFightRoom;
    const c0 = await colyseus.connectTo(room2, { nickname: "Player0" });
    await colyseus.connectTo(room2, { nickname: "Player1" });
    c0.send(LobbyMsg.LOAD, saved);
    await until(() => room2.state.loadedSave !== "");
    c0.send(LobbyMsg.START, {});
    await until(() => room2.state.phase === Phase.PLAYING);
    assert.strictEqual(room2.engine.awaiting.kind, "SPLASH_DRAW", "resumed awaiting the draw");
    // And the resumed draw still works.
    c0.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await until(() => room2.engine.awaiting.kind === "DEFEND");
  });

  it("rematch clears the stale Splash reveal (seq resets so the next game's draws show)", async () => {
    const { room, clients } = await startedGame(3);
    const [a, b] = clients;
    // Quick finish: a flipped Hit soaks seat 1, which populates lastSplash*.
    room.engine.players[1]!.lives = 1;
    room.engine.players[0]!.hand = [{ id: 10000, kind: "balloon" }] as never;
    room.engine.players[1]!.hand = [] as never;
    room.engine.splashPile = ["hit", "hit"];
    a!.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW");
    a!.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await until(() => room.engine.awaiting.kind === "DEFEND");
    b!.send(WaterFightMsg.RESOLVE, { kind: "DEFEND", defense: "pass" });
    await until(() => room.state.phase === Phase.ENDED);
    assert.ok(room.state.lastSplashSeq > 0, "a flip happened in game 1");

    a!.send(LobbyMsg.REMATCH, {});
    b!.send(LobbyMsg.REMATCH, {});
    await until(() => room.state.phase === Phase.PLAYING);
    assert.strictEqual(room.state.lastSplashSeq, 0, "seq reset — the new game's first flip (seq 1) will be > what a fresh client seeds");
    assert.strictEqual(room.state.lastSplashVerdict, "", "no stale HIT/MISS verdict carried into the rematch");
  });

  it("an attacker who disconnects at SPLASH_DRAW is auto-drawn (the table never stalls)", async function () {
    this.timeout(8000);
    const { room, clients } = await startedGame(81);
    const a = clients[0]!;
    room.engine.players[0]!.hand = [{ id: 10000, kind: "balloon" }] as never;
    room.engine.players[1]!.hand = [] as never;
    room.engine.splashPile = ["hit", "hit"];
    a.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW" && room.engine.awaiting.seats[0] === 0);
    await a.leave(false); // attacker drops mid-draw -> becomes an auto seat
    await until(() => room.engine.awaiting.kind === "DEFEND", 5000); // applyGentle auto-drew -> ladder opened
    assert.strictEqual(room.engine.awaiting.seats[0], 1);
  });

  it("the synced log shows player nicknames, not 'seat N'", async () => {
    const { room, clients } = await startedGame(91);
    const a = clients[0]!;
    room.engine.players[0]!.hand = [{ id: 10000, kind: "balloon" }] as never;
    room.engine.players[1]!.hand = [] as never;
    room.engine.splashPile = ["hit", "hit"];
    a.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW");
    a.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await until(() => [...room.state.log].some((l) => l.includes("throws at")));
    const line = [...room.state.log].find((l) => l.includes("throws at"))!;
    assert.ok(line.includes("Player0") && line.includes("Player1"), `nicknames in log: ${line}`);
    assert.ok(!line.includes("seat "), `no raw seat index: ${line}`);
  });

  it("a game against a bot reaches a winner (the bot self-advances)", async function () {
    this.timeout(60000);
    const room = (await colyseus.createRoom(WATER_FIGHT, { seed: 88 })) as unknown as WaterFightRoom;
    const host = await colyseus.connectTo(room, { nickname: "Human" });
    host.send(LobbyMsg.ADD_BOT, {});
    await until(() => room.state.players.size === 2);
    room.botDelayMs = 5;
    room.revealHoldMs = 5; // auto-advance the reveal beat fast (no human taps Continue)
    room.state.turnSeconds = 0;
    room.state.reactionSeconds = 0;
    host.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);

    const policy = new RandomPolicy(3);
    let guard = 0;
    while (room.state.phase === Phase.PLAYING && ++guard < 6000) {
      const prev = room.engine;
      const seat = prev.awaiting.seats[0] ?? -1;
      if (seat >= 0 && room.seatOrder[seat] === host.sessionId) {
        // drive only the human's seat; the bot seat self-advances via the room timer
        if (prev.awaiting.kind === "MOVE") host.send(WaterFightMsg.MOVE, policy.move(prev));
        else host.send(WaterFightMsg.RESOLVE, policy.resolve(prev));
      }
      await until(() => room.engine !== prev || room.state.phase !== Phase.PLAYING, 4000).catch(() => {});
    }
    assert.strictEqual(room.state.phase, Phase.ENDED, "the game reached a winner with the bot self-driving");
    assert.ok(
      room.state.endReason.startsWith(EndReason.WIN_PREFIX) || room.state.endReason === EndReason.DRAW,
      `unexpected endReason ${room.state.endReason}`,
    );
  });

  it("forwards a Goggles peek to the peeker only", async () => {
    const { room, clients } = await startedGame(61, 2);
    const [a, b] = clients;
    let aReveal: any = null;
    let bReveal: any = null;
    a!.onMessage(WaterFightMsg.REVEAL, (p: unknown) => (aReveal = p));
    b!.onMessage(WaterFightMsg.REVEAL, (p: unknown) => (bReveal = p));
    room.engine.players[0]!.hand.push({ id: 10001, kind: "goggles" });
    a!.send(WaterFightMsg.MOVE, { kind: "PLAY_SUPPORT", support: "goggles" });
    await until(() => aReveal !== null);
    assert.strictEqual(aReveal.kind, "deck-top");
    assert.strictEqual(aReveal.cards.length, 3, "the peeker sees the top 3");
    await sleep(80);
    assert.strictEqual(bReveal, null, "the opponent never receives the peek");
  });

  it("syncs the public event stream with a strictly increasing seq", async () => {
    const { room, clients } = await startedGame(71, 2);
    const a = clients[0]!;
    room.engine.players[0]!.hand = [{ id: 10000, kind: "balloon" }] as never;
    a.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => [...room.state.events].some((e) => e.kind === "attack"));
    const seqs = [...room.state.events].map((e) => e.seq);
    assert.ok(seqs.length > 0, "events synced");
    for (let i = 1; i < seqs.length; i++) assert.ok(seqs[i]! > seqs[i - 1]!, "seq strictly increases");
  });

  it("names the incoming SUPPORT card on the React window (pendingCardKind)", async () => {
    const { room, clients } = await startedGame(73, 2);
    const a = clients[0]!;
    room.engine.players[0]!.hand = [{ id: 10000, kind: "sabotage" }] as never;
    room.engine.players[1]!.hand = [{ id: 10001, kind: "towel" }] as never; // a towel → the REACT window stays open
    a.send(WaterFightMsg.MOVE, { kind: "PLAY_SUPPORT", support: "sabotage", target: 1 });
    await until(() => room.engine.awaiting.kind === "REACT" && room.engine.awaiting.seats[0] === 1);
    assert.strictEqual(room.state.pendingKind, "SUPPORT");
    assert.strictEqual(room.state.pendingCardKind, "sabotage", "the React banner can name the incoming card");
  });

  it("two-tier secrecy: a Sabotage victim privately learns the lost cards; the attacker does not", async () => {
    const { room, clients } = await startedGame(75, 3);
    const [a, b, c] = clients as [typeof clients[0], typeof clients[0], typeof clients[0]];
    let aReveal: any = null;
    let bReveal: any = null;
    let cReveal: any = null;
    a!.onMessage(WaterFightMsg.REVEAL, (p: unknown) => (aReveal = p));
    b!.onMessage(WaterFightMsg.REVEAL, (p: unknown) => (bReveal = p));
    c!.onMessage(WaterFightMsg.REVEAL, (p: unknown) => (cReveal = p));
    room.engine.players[0]!.hand = [{ id: 10000, kind: "sabotage" }] as never;
    room.engine.players[1]!.hand = [{ id: 10001, kind: "mega" }, { id: 10002, kind: "giant" }] as never; // no towel → resolves
    a!.send(WaterFightMsg.MOVE, { kind: "PLAY_SUPPORT", support: "sabotage", target: 1 });
    await until(() => bReveal !== null);
    assert.strictEqual(bReveal.kind, "lost", "the victim privately learns what was lost");
    assert.strictEqual(bReveal.cards.length, 2);
    await sleep(80);
    assert.strictEqual(aReveal, null, "the attacker never sees the victim's specific cards");
    assert.strictEqual(cReveal, null, "a spectator never sees them either");
    // ...and the PUBLIC stream named only the action, not the cards.
    const pub = [...room.state.events].find((e) => e.kind === "support");
    assert.ok(pub && !/\b(mega|giant)\b/i.test(pub.text), "no secret card kind in the public event");
  });

  it("a rematch clears the event stream and restarts the seq", async () => {
    const { room, clients } = await startedGame(77);
    const [a, b] = clients;
    await driveToWin(room, a!, b!);
    await until(() => room.state.phase === Phase.ENDED);
    a!.send(LobbyMsg.REMATCH, {});
    b!.send(LobbyMsg.REMATCH, {});
    await until(() => room.state.phase === Phase.PLAYING);
    const seqs = [...room.state.events].map((e) => e.seq);
    assert.ok(seqs.every((s) => s <= 5), "game-2's stream restarts low (seq reset), not continuing game-1");
  });

  it("forwards a Sneaky Peek (opponent's hand) to the peeker only", async () => {
    const { room, clients } = await startedGame(63, 2);
    const [a, b] = clients;
    let aReveal: any = null;
    let bReveal: any = null;
    a!.onMessage(WaterFightMsg.REVEAL, (p: unknown) => (aReveal = p));
    b!.onMessage(WaterFightMsg.REVEAL, (p: unknown) => (bReveal = p));
    room.engine.players[0]!.hand.push({ id: 10001, kind: "sneakypeek" });
    room.engine.players[1]!.hand = [{ id: 20001, kind: "miss" }];
    a!.send(WaterFightMsg.MOVE, { kind: "PLAY_SUPPORT", support: "sneakypeek", target: 1 });
    await until(() => aReveal !== null);
    assert.strictEqual(aReveal.kind, "hand");
    assert.strictEqual(aReveal.ofSeat, 1, "the peeker sees whose hand it is");
    await sleep(80);
    assert.strictEqual(bReveal, null, "the peeked opponent receives nothing");
  });

  it("auto-advances a bot seat without any client input", async () => {
    const room = (await colyseus.createRoom(WATER_FIGHT, { seed: 21 })) as unknown as WaterFightRoom;
    const host = await colyseus.connectTo(room, { nickname: "Human" });
    host.send(LobbyMsg.ADD_BOT, {});
    await until(() => room.state.players.size === 2);
    room.state.turnSeconds = 0;
    room.state.reactionSeconds = 1; // pass for the human if the bot attacks them
    room.botDelayMs = 20;
    room.rules = {}; // the human starts
    host.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    // The human ends their turn; the bot seat must then act on its own.
    const beforeBot = room.engine;
    host.send(WaterFightMsg.MOVE, { kind: "END_TURN" });
    await until(() => room.engine !== beforeBot && room.engine.turnSeat === 0, 8000);
    assert.ok(room.engine.turnCount >= 1, "the bot took at least one turn unattended");
    // The bot path applies the engine through the same funnel, so its moves MUST also
    // feed the synced event stream (bots bypass sanitize and per-site patches alike).
    const events = [...room.state.events];
    assert.ok(events.length > 0, "the bot's unattended turn emitted public events");
    assert.ok(
      events.some((e) => e.kind === "turn" || e.kind === "attack"),
      "the bot's turn/attack surfaced on the public stream",
    );
  });

  it("a bot's auto-block feeds the synced stream (the funnel covers bot DEFEND, not just bot MOVE)", async () => {
    const room = (await colyseus.createRoom(WATER_FIGHT, { seed: 4 })) as unknown as WaterFightRoom;
    const host = await colyseus.connectTo(room, { nickname: "Human" });
    host.send(LobbyMsg.ADD_BOT, {});
    await until(() => room.state.players.size === 2);
    room.state.turnSeconds = 0;
    room.state.reactionSeconds = 0;
    room.botDelayMs = 20;
    room.rules = {};
    room.state.fighters = false;
    host.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    // Force the human (seat 0) to be the active mover with a balloon; the bot (seat 1) holds an
    // Umbrella and will block with it; force HIT.
    room.engine.turnSeat = 0;
    room.engine.awaiting = { seats: [0], kind: "MOVE" } as never;
    room.engine.players[0]!.hand = [{ id: 10000, kind: "balloon" }] as never;
    room.engine.players[1]!.hand = [{ id: 10001, kind: "umbrella" }] as never;
    room.engine.splashPile = ["hit", "hit"] as never;
    host.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW"); // the human attacker flips
    host.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    // HIT → the bot gets a DEFEND window → the room plays the Umbrella block, whose
    // `defend` event MUST reach the synced stream (bot RESOLVE path → afterApply → appendEvents).
    await until(() => [...room.state.events].some((e) => e.kind === "defend"), 8000);
    const def = [...room.state.events].find((e) => e.kind === "defend");
    assert.ok(def, "the bot's auto-block emitted a defend on the public stream");
    assert.strictEqual(def!.detailKind, "umbrella");
  });

  // ---- the review's fixes ----

  const nextSplash = (room: WaterFightRoom, verdict: "hit" | "miss"): void => {
    room.engine.splashPile[room.engine.splashPile.length - 1] = verdict;
  };

  it("someone watching can't tell a Dodge from a Wild: same messages, same waits", async function () {
    this.timeout(20_000);
    const watch = async (card: "miss" | "wild") => {
      const { room, clients } = await startedGame(11, 3, (r) => {
        r.rules = { ...r.rules, autoPass: true };
      });
      deal(room, 0, ["balloon"]);
      deal(room, 1, [card, "umbrella"]);
      deal(room, 2, []);
      nextSplash(room, "hit");
      clients[0]!.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
      await until(() => room.engine.awaiting.kind === "SPLASH_DRAW");
      clients[0]!.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
      await until(() => room.engine.awaiting.kind === "DEFEND");
      const third = clients[2]!.state as any;
      await until(() => third.awaitingKind === "DEFEND");
      // Everything the third player's screen is told from here on, patch by patch.
      const seen: unknown[] = [];
      const from = Math.max(...[...third.events].map((e: any) => e.seq));
      clients[2]!.onStateChange((st: any) =>
        seen.push({
          events: [...st.events].filter((e: any) => e.seq > from).map((e: any) => [e.kind, e.seat, e.target, e.amount, e.text, e.detailKind]),
          waiting: [st.awaitingKind, ...st.awaitingSeats], turn: st.turnSeat, log: [...st.log],
          piles: [st.mainDeckCount, st.mainDiscardCount + st.usedPileCount], hands: [...st.seats].map((x: any) => x.handCount), attack: [st.attackActive, st.attackKind],
        }),
      );
      clients[1]!.send(WaterFightMsg.RESOLVE, { kind: "DEFEND", defense: card === "miss" ? "miss" : "wild_miss" });
      await until(() => seen.length > 0);
      await sleep(150);
      return { seen, wait: (room as unknown as { showingMs: number }).showingMs };
    };
    const [dodge, wild] = [await watch("miss"), await watch("wild")];
    assert.deepEqual(wild, dodge);
    assert.ok(JSON.stringify(dodge.seen).includes("is blocking it"));
  });

  it("says how many Dodges a Mega still needs", async () => {
    const { room, clients } = await startedGame(11, 2);
    deal(room, 0, ["mega"]);
    deal(room, 1, ["miss", "miss"]);
    clients[0]!.send(WaterFightMsg.MOVE, { kind: "PLAY_BIG", big: "mega", target: 1 });
    await until(() => room.state.awaitingKind === "DEFEND");
    assert.deepEqual([room.state.attackBlockNumber, room.state.attackBlocked], [2, 0]);
    clients[1]!.send(WaterFightMsg.RESOLVE, { kind: "DEFEND", defense: "miss" });
    await until(() => room.state.attackBlocked === 1);
    assert.equal(room.state.awaitingKind, "DEFEND", "one more to go");
  });

  it("a dropped player gets a while before their turn is passed, and keeps it by coming back", async () => {
    const { room, clients } = await startedGame(42, 3, (r) => {
      r.state.turnSeconds = 45;
      r.botDelayMs = 5;
      r.awayWaitMs = 500;
    });
    assert.equal(room.engine.turnSeat, 0);
    const token = clients[0]!.reconnectionToken;
    await clients[0]!.leave(false);
    await until(() => room.state.players.get(clients[0]!.sessionId)?.connected === false);
    await sleep(200);
    assert.equal(room.engine.turnSeat, 0, "not passed at once");
    const back = await colyseus.sdk.reconnect(token);
    await until(() => room.state.players.get(clients[0]!.sessionId)?.connected === true);
    await sleep(500);
    assert.equal(room.engine.turnSeat, 0, "still their turn after coming back");
    await back.leave(false);
    await until(() => room.engine.turnSeat === 1, 3000);
  });

  it("someone else dropping or coming back leaves the current player's clock alone", async () => {
    const { room, clients } = await startedGame(42, 3, (r) => {
      r.state.turnSeconds = 45;
    });
    const deadline = room.state.actionDeadline;
    assert.ok(deadline > 0);
    await sleep(60);
    const token = clients[2]!.reconnectionToken;
    await clients[2]!.leave(false);
    await until(() => room.state.players.get(clients[2]!.sessionId)?.connected === false);
    assert.equal(room.state.actionDeadline, deadline);
    const back = await colyseus.sdk.reconnect(token);
    await until(() => room.state.players.get(clients[2]!.sessionId)?.connected === true);
    assert.equal(room.state.actionDeadline, deadline);
    await back.leave(); // for good this time
    await until(() => room.state.seats[2]!.gone);
    assert.equal(room.state.actionDeadline, deadline);
  });

  it("a real computer player takes an empty seat: it throws, and it blocks", async function () {
    this.timeout(10_000);
    const { room, clients } = await startedGame(42, 3, (r) => {
      r.botDelayMs = 5;
    });
    await clients[1]!.leave();
    await until(() => room.state.seats[1]!.gone);
    deal(room, 0, ["balloon"]);
    deal(room, 1, ["miss", "balloon"]);
    nextSplash(room, "hit");
    clients[0]!.send(WaterFightMsg.MOVE, { kind: "THROW", target: 1 });
    await until(() => room.engine.awaiting.kind === "SPLASH_DRAW");
    clients[0]!.send(WaterFightMsg.RESOLVE, { kind: "DRAW_SPLASH" });
    await until(() => room.engine.awaiting.kind === "ATTACKER_RESPOND"); // every prompt is asked at this bare table
    clients[0]!.send(WaterFightMsg.RESOLVE, { kind: "ATTACKER_RESPOND", respond: "pass" });
    await until(() => [...room.state.events].some((e) => e.kind === "attack" && e.seat === 1), 4000);
    assert.equal(room.engine.players[1]!.lives, 3, "it blocked");
  });

  it("the winner keeps the win when the loser leaves during the ending", async () => {
    const { room, clients } = await startedGame(42, 2);
    room.revealHoldMs = 300;
    deal(room, 0, ["giant"]);
    deal(room, 1, []);
    room.engine.players[1]!.lives = 1;
    clients[0]!.send(WaterFightMsg.MOVE, { kind: "PLAY_BIG", big: "giant", target: 1 });
    await until(() => room.state.awaitingKind === "DEFEND");
    clients[1]!.send(WaterFightMsg.RESOLVE, { kind: "DEFEND", defense: "pass" });
    await until(() => room.state.result.pending);
    await clients[1]!.leave();
    await until(() => room.state.players.size === 1);
    assert.equal(room.state.phase, Phase.PLAYING, "the ending plays on");
    await until(() => room.state.phase === Phase.ENDED);
    assert.equal(room.state.endReason, `${EndReason.WIN_PREFIX}0`);
  });

  it("the host can add an Easy computer player, and a save remembers it", async () => {
    const room = (await colyseus.createRoom(WATER_FIGHT, { seed: 3 })) as unknown as WaterFightRoom;
    const host = await colyseus.connectTo(room, { nickname: "Ann" });
    host.send(LobbyMsg.ADD_BOT, { easy: true });
    host.send(LobbyMsg.ADD_BOT, { easy: "yes" });
    await until(() => room.state.players.size === 3);
    const bots = () => ([...room.state.players.values()] as any[]).filter((p) => p.isBot).map((p) => p.easy);
    assert.deepEqual(bots(), [true, false], "only a real true counts");
    room.state.turnSeconds = 0;
    host.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    let blob: any;
    host.onMessage(ServerMsg.SAVE_DATA, (b) => (blob = b));
    host.send(LobbyMsg.SAVE, {});
    await until(() => !!blob);
    const again = (await colyseus.createRoom(WATER_FIGHT, {})) as unknown as WaterFightRoom;
    const h2 = await colyseus.connectTo(again, { nickname: "Ann" });
    h2.send(LobbyMsg.LOAD, blob);
    await until(() => again.state.players.size === 3);
    assert.deepEqual(([...again.state.players.values()] as any[]).filter((p) => p.isBot).map((p) => p.easy), [true, false]);
  });

  it("a long fight's save stays small and still opens", () => {
    let g = createGame(5, 4, {}, ["Christopher", "Alexandria", "Maximilian", "Bartholomew", "Seraphina"]);
    g.log = Array.from({ length: 200 }, (_, i) => `Bartholomew throws at Maximilian: splash hit ${i}`);
    const blob = serializeSave({ engine: g, seats: g.players.map((p) => ({ nickname: p.name, isBot: false, gone: false })), options: { mode: "normal", fighters: true } });
    const json = JSON.stringify(blob);
    assert.ok(json.length < 9_000, `${json.length} characters`);
    const back = parseSave(JSON.parse(json))!;
    assert.ok(back);
    assert.equal(back.engine.log.at(-1), g.log.at(-1), "the newest lines are the ones kept");
  });
});

describe("water fight show: what the screens play after a move", () => {
  const { applyMove, applyResolution } = WaterFightEngine;
  const e = (kind: string, seat = 0, target = -1, amount = 0, detailKind = "") => ({ kind, seat, target, amount, text: "x", detailKind });
  const kinds = (b: ReturnType<typeof beatsOf>) => b.map((x) => x.kind);

  it("shows the splash card first, then what it led to", () => {
    assert.deepEqual(kinds(beatsOf([e("damage", 1, -1, 1), e("turn", 1)], { flip: "hit", attack: "basic" })), ["flip", "hit", "turn"]);
    assert.deepEqual(kinds(beatsOf([e("turn", 1)], { flip: "miss" })), ["flip", "miss", "turn"]);
    assert.deepEqual(kinds(beatsOf([], { flip: "miss", saving: true })), ["flip"], "it can still be saved");
    assert.deepEqual(kinds(beatsOf([e("turn", 1)], { wasSaving: true })), ["miss", "turn"], "and then wasn't");
    assert.deepEqual(kinds(beatsOf([e("power", 0, 1)], { wasSaving: true })), ["power"]);
  });

  it("keeps the panels for big hits and soaks, and plays one splash for a whole table", () => {
    assert.equal(beatsOf([e("damage", 1, -1, 1)], { attack: "basic" })[0]!.big, false);
    assert.equal(beatsOf([e("damage", 1, -1, 2)], { attack: "basic" })[0]!.big, true, "Cannonball");
    assert.equal(beatsOf([e("damage", 1, -1, 1)], { attack: "mega" })[0]!.big, true);
    const wave = beatsOf([e("event", 0, -1, 0, "tidalwave"), e("damage", 0, -1, 1), e("damage", 1, -1, 1), e("soak", 2)]);
    assert.deepEqual(kinds(wave), ["event", "hit", "soak"]);
    assert.deepEqual(wave[1]!.seats, [0, 1]);
    assert.equal(wave[2]!.detail, "tidalwave");
  });

  it("the engine announces a block that can be pushed through, and the push, without naming the cards", () => {
    const s = createGame(2, 3);
    s.players[0]!.hand = [{ id: 901, kind: "balloon" }, { id: 902, kind: "hit" }];
    s.players[1]!.hand = [{ id: 903, kind: "miss" }, { id: 904, kind: "miss" }];
    s.players[0]!.statuses.sureShot = true;
    let r = applyMove(s, { kind: "THROW", target: 1 });
    assert.equal(r.awaiting.kind, "DEFEND");
    r = applyResolution(r.state, { kind: "DEFEND", defense: "miss" });
    assert.deepEqual(r.events.map((x) => [x.kind, x.seat, x.detailKind]), [["dodge", 1, ""]]);
    r = applyResolution(r.state, { kind: "ATTACKER_RESPOND", respond: "hit" });
    assert.deepEqual(r.events.map((x) => [x.kind, x.seat, x.target]), [["power", 0, 1]]);
  });
});
