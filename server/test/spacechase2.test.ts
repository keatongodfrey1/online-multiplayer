// Space Chase (v2) room - integration tests with real SDK clients.
// Covers: lobby picks + host settings, every engine action type over the wire
// (bots bypass sanitize, so these prove a human's message isn't dropped), the
// private Satellite peek, bots, dropouts, the choice timer, the end-of-game
// beat, rematch, and save/resume (including tampered blobs).
import assert from "node:assert/strict";
import { boot, type ColyseusTestServer } from "@colyseus/testing";
import { defineRoom, defineServer } from "colyseus";
import {
  EndReason,
  LobbyMsg,
  Phase,
  SC2_CARD_INFO,
  SC2Msg,
  type SC2Player,
  ServerMsg,
  SPACE_CHASE_2,
  SpaceChase2Engine,
} from "@backbone/shared";
import { SpaceChase2Room } from "../src/games/spacechase2/SpaceChase2Room.js";
import { ACTION_TYPES, parseAction, parsePick } from "../src/games/spacechase2/sanitize.js";
import { parseSave, serializeSave } from "../src/games/spacechase2/save.js";
import { sleep, until } from "./StubRoom.js";

SpaceChase2Room.allowSeed = true; // scripted dice: tests only

const { assertInvariants, chooseBotAction, createGame, mulberry32, playersToAct } = SpaceChase2Engine;
type GameState = SpaceChase2Engine.GameState;

const CARD = (k: keyof typeof SC2_CARD_INFO) => SC2_CARD_INFO[k].id;

// ---------------------------------------------------------------------------
// Pure: sanitize + save validator
// ---------------------------------------------------------------------------

describe("space chase 2 sanitize", () => {
  it("whitelists every engine action type and rejects junk", () => {
    const samples: Record<string, unknown> = {
      ROLLOFF: { type: "ROLLOFF" },
      ROLL: { type: "ROLL", afterburner: true },
      DRAW: { type: "DRAW" },
      ABILITY: { type: "ABILITY", ability: "tractor_beam", targetId: "p1" },
      CHOOSE_PLAYER: { type: "CHOOSE_PLAYER", targetId: "p1" },
      CHOOSE_PLAYERS: { type: "CHOOSE_PLAYERS", targetIds: ["p1", "p2"] },
      CHOOSE_OPTION: { type: "CHOOSE_OPTION", option: "7" },
      REORDER: { type: "REORDER", order: [1, 0, 2] },
      SHIELD: { type: "SHIELD", answer: "block" },
    };
    for (const t of ACTION_TYPES) {
      const a = parseAction(samples[t], "p0");
      assert.ok(a, `${t} parses`);
      assert.strictEqual(a!.type, t);
      assert.strictEqual(a!.playerId, "p0", "the room, not the client, says who acts");
    }
    assert.strictEqual(parseAction({ type: "ROLL", playerId: "p1" }, "p0")!.playerId, "p0", "a spoofed playerId is ignored");
    assert.strictEqual(parseAction(null, "p0"), null);
    assert.strictEqual(parseAction({ type: "NOPE" }, "p0"), null);
    assert.strictEqual(parseAction({ type: "ABILITY", ability: "afterburner" }, "p0"), null, "afterburner is a roll option, not a free action");
    assert.strictEqual(parseAction({ type: "ABILITY", ability: "tractor_beam" }, "p0"), null, "tractor needs a target");
    assert.strictEqual(parseAction({ type: "CHOOSE_PLAYER", targetId: "<img>" }, "p0"), null);
    assert.strictEqual(parseAction({ type: "CHOOSE_PLAYERS", targetIds: ["p1", "p1"] }, "p0"), null, "no repeats");
    assert.strictEqual(parseAction({ type: "REORDER", order: [0, 0, 1] }, "p0"), null, "order must be a permutation");
    assert.strictEqual(parseAction({ type: "REORDER", order: [0, 5] }, "p0"), null);
    assert.strictEqual(parseAction({ type: "SHIELD", answer: "maybe" }, "p0"), null);
    assert.strictEqual(parseAction({ type: "CHOOSE_OPTION", option: "8" }, "p0"), null);
  });

  it("a pick's ready flag must be a real boolean", () => {
    assert.strictEqual(parsePick({ ready: true })?.ready, true);
    assert.strictEqual(parsePick({ ready: "yes" })?.ready, undefined);
  });
});

function twoPlayerEngine(seed = 7): GameState {
  return createGame(
    {
      players: [
        { id: "p0", nickname: "Ann", shipDesign: "star_lance", colorScheme: "cobalt_dart", ability: "afterburner" },
        { id: "p1", nickname: "Ben", shipDesign: "dart_wing", colorScheme: "solar_gold", ability: "warp_swap" },
      ],
    },
    seed,
  );
}
const SEATS = [
  { nickname: "Ann", isBot: false, gone: false },
  { nickname: "Ben", isBot: false, gone: false },
];

describe("space chase 2 save validator", () => {
  function playedBlob(): any {
    let s = twoPlayerEngine();
    const rng = mulberry32(3);
    for (let i = 0; i < 40 && s.phase !== "over"; i++) {
      const id = playersToAct(s)[0]!;
      s = SpaceChase2Engine.applyAction(s, chooseBotAction(s, id, rng)!).state;
    }
    return JSON.parse(JSON.stringify(serializeSave({ engine: s, seats: SEATS })));
  }

  it("accepts a clean blob (fresh and mid-game) and drops test-only dice", () => {
    assert.ok(parseSave(JSON.parse(JSON.stringify(serializeSave({ engine: twoPlayerEngine(), seats: SEATS })))));
    const b = playedBlob();
    b.engine.forcedDice = [6, 6];
    const ok = parseSave(b);
    assert.ok(ok, "mid-game blob loads");
    assert.deepEqual(ok!.engine.forcedDice, []);
    assertInvariants(ok!.engine);
  });

  it("rejects tampered or inconsistent blobs", () => {
    const good = playedBlob();
    const tamper = (mut: (b: any) => void) => {
      const b = JSON.parse(JSON.stringify(good));
      mut(b);
      return parseSave(b);
    };
    assert.strictEqual(tamper((b) => (b.version = 99)), null, "save version");
    assert.strictEqual(tamper((b) => (b.engine.engineVersion = "x")), null, "engine version");
    assert.strictEqual(tamper((b) => (b.engine.players[0].colorScheme = "<script>")), null, "junk color");
    assert.strictEqual(tamper((b) => (b.engine.players[1].colorScheme = b.engine.players[0].colorScheme)), null, "shared color");
    assert.strictEqual(tamper((b) => (b.engine.players[0].lostTurns = 4)), null, "lost turns over the cap");
    assert.strictEqual(tamper((b) => b.engine.deck.push(1)), null, "an extra card");
    assert.strictEqual(tamper((b) => (b.engine.awaiting = { kind: "teleport", playerId: "p0" })), null, "unknown prompt kind");
    assert.strictEqual(tamper((b) => (b.engine.awaiting = null)), null, "a live game waiting on nobody");
    assert.strictEqual(tamper((b) => (b.engine.queue = [{ op: "explode", player: "p0" }])), null, "unknown step");
    assert.strictEqual(tamper((b) => (b.seats = [SEATS[0], SEATS[0]])), null, "two humans with one name");
    assert.strictEqual(tamper((b) => (b.seats = [SEATS[0]])), null, "seat count mismatch");
    assert.strictEqual(tamper((b) => (b.engine.players[0].nickname = "x".repeat(50))), null, "nickname too long");
  });
});

// ---------------------------------------------------------------------------
// Room
// ---------------------------------------------------------------------------

function makeConfig() {
  return defineServer({ rooms: { [SPACE_CHASE_2]: defineRoom(SpaceChase2Room) } });
}

type SdkRoom = import("@colyseus/sdk").Room<any, any>;

describe("space chase 2 room", () => {
  let colyseus: ColyseusTestServer<ReturnType<typeof makeConfig>>;

  before(async () => {
    colyseus = await boot(makeConfig());
  });
  after(async () => colyseus.shutdown());
  beforeEach(async () => await colyseus.cleanup());

  async function lobby(humans = 2, seed = 42, ready = true) {
    const room = (await colyseus.createRoom(SPACE_CHASE_2, { seed })) as unknown as SpaceChase2Room;
    const clients: SdkRoom[] = [];
    for (let i = 0; i < humans; i++) clients.push(await colyseus.connectTo(room as any, { nickname: `Player${i}` }));
    room.botDelayOverrideMs = 20;
    room.animationScale = 0; // don't wait for on-screen animations
    room.revealHoldMs = 60;
    room.state.config.choiceTimerSeconds = 0; // tests drive every choice
    if (!ready) return { room, clients };
    for (const c of clients) c.send(SC2Msg.PICK, { ready: true });
    await until(() => [...room.state.players.values()].every((p) => (p as SC2Player).ready));
    return { room, clients };
  }

  async function startedGame(humans = 2, seed = 42, beforeStart?: (room: SpaceChase2Room, clients: SdkRoom[]) => Promise<void> | void) {
    const { room, clients } = await lobby(humans, seed);
    await beforeStart?.(room, clients);
    clients[0]!.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING && !!room.engine);
    return { room, clients };
  }

  /** Everyone rolls off over the wire; p0 wins it (descending forced dice). */
  async function rollOff(room: SpaceChase2Room, clients: SdkRoom[]) {
    const n = room.engine.players.length;
    room.engine.forcedDice.push(...[6, 6, 6, 5, 5, 5, 5, 4, 4, 4, 4, 3].slice(0, n * 2));
    // One at a time: messages from different connections can arrive in any order.
    for (const c of clients) {
      const before = room.engine;
      c.send(SC2Msg.ACTION, { type: "ROLLOFF" });
      await until(() => room.engine !== before);
    }
    await until(() => room.engine.phase === "playing");
    assert.strictEqual(room.engine.turn!.playerId, "p0");
  }

  /** Send one action and wait until the engine moves on. */
  async function act(room: SpaceChase2Room, client: SdkRoom, payload: object) {
    const before = room.engine;
    client.send(SC2Msg.ACTION, payload);
    await until(() => room.engine !== before);
    assertInvariants(room.engine);
  }

  /** Put card `id` on top of the deck without breaking card conservation. */
  function topCard(room: SpaceChase2Room, id: number) {
    const e = room.engine;
    const i = e.deck.indexOf(id);
    if (i >= 0) e.deck.splice(i, 1);
    else e.discard.splice(e.discard.indexOf(id), 1);
    e.deck.push(id);
  }

  // ---- lobby ----

  it("gives every player distinct default picks and enforces unique colors", async () => {
    const { room, clients } = await lobby(3);
    const ps = [...room.state.players.values()] as any[];
    assert.strictEqual(new Set(ps.map((p) => p.colorScheme)).size, 3, "distinct colors");
    assert.strictEqual(new Set(ps.map((p) => p.ability)).size, 3, "distinct abilities");
    const [a, b] = clients;
    const pa = room.state.players.get(a!.sessionId) as any;
    const pb = room.state.players.get(b!.sessionId) as any;
    b!.send(SC2Msg.PICK, { colorScheme: pa.colorScheme }); // taken: ignored
    b!.send(SC2Msg.PICK, { colorScheme: "coral_rose", shipDesign: "chunky_monkey" });
    b!.send(SC2Msg.PICK, { ability: pa.ability }); // taken (duplicates off): ignored
    b!.send(SC2Msg.PICK, { sessionId: a!.sessionId, colorScheme: "prism_lime" }); // not theirs
    await until(() => pb.colorScheme === "coral_rose");
    await sleep(60);
    assert.strictEqual(pb.shipDesign, "chunky_monkey");
    assert.notStrictEqual(pb.ability, pa.ability);
    assert.notStrictEqual(pa.colorScheme, "prism_lime", "can't change someone else's ship");

    // Duplicates on: the same ability is allowed; turning it off splits them again.
    a!.send(SC2Msg.CONFIG, { key: "duplicateAbilities", value: true });
    await until(() => room.state.config.duplicateAbilities);
    b!.send(SC2Msg.PICK, { ability: pa.ability });
    await until(() => pb.ability === pa.ability);
    a!.send(SC2Msg.CONFIG, { key: "duplicateAbilities", value: false });
    await until(() => pb.ability !== pa.ability);
  });

  it("host settings are validated against the descriptor table", async () => {
    const { room, clients } = await lobby(2);
    const [host, guest] = clients;
    const c = room.state.config;
    guest!.send(SC2Msg.CONFIG, { key: "turnLimit", value: 40 }); // not the host
    host!.send(SC2Msg.CONFIG, { key: "turnLimit", value: 23 }); // snaps to a step of 5
    host!.send(SC2Msg.CONFIG, { key: "deckReshuffles", value: "unlimited" });
    host!.send(SC2Msg.CONFIG, { key: "choiceTimerSeconds", value: 45 });
    host!.send(SC2Msg.CONFIG, { key: "choiceTimerSeconds", value: 7 }); // not an option
    host!.send(SC2Msg.CONFIG, { key: "boardLayout", value: "random" });
    host!.send(SC2Msg.CONFIG, { key: "disabledCards", value: [13, 13, 99, 37] });
    host!.send(SC2Msg.CONFIG, { key: "nope", value: 1 });
    await until(() => c.disabledCards.length === 2);
    assert.strictEqual(c.turnLimit, 25);
    assert.strictEqual(c.deckReshuffles, -1);
    assert.strictEqual(c.choiceTimerSeconds, 45);
    assert.strictEqual(c.boardLayout, "random");
    assert.deepEqual([...c.disabledCards], [13, 37]);

    host!.send(LobbyMsg.START, {});
    await until(() => room.state.phase === Phase.PLAYING);
    assert.strictEqual(room.engine.settings.deckReshuffles, "unlimited");
    assert.ok(!room.engine.deck.includes(13) && !room.engine.deck.includes(37), "disabled cards left out");
    assert.strictEqual(room.state.holes.length, 11);
    assert.strictEqual(room.state.ships.length, 2);
    assert.strictEqual(room.state.gamePhase, "rolloff");
  });

  // ---- every action over the wire ----

  it("ROLLOFF + ROLL: the roll-off sets the order, then a roll moves the ship", async () => {
    const { room, clients } = await startedGame(2);
    await rollOff(room, clients);
    assert.deepEqual([...room.state.turnOrder], ["p0", "p1"]);
    assert.strictEqual(room.state.ships[0]!.rolloffRolls[0], 12);
    assert.strictEqual(room.state.currentTurn, clients[0]!.sessionId);
    assert.strictEqual(room.state.prompt.kind, "action");
    room.engine.forcedDice.push(1, 2);
    await act(room, clients[0]!, { type: "ROLL" });
    assert.strictEqual(room.engine.players[0]!.position, 3);
    assert.strictEqual(room.state.ships[0]!.position, 3);
    assert.strictEqual(room.state.currentPlayer, "p1", "no doubles: turn passes");
    assert.ok(room.state.events.some((e) => e.text.includes("Player0 rolled 1 + 2 = 3")), "the event names the player");
  });

  it("ROLL with Afterburner adds a third die", async () => {
    const { room, clients } = await startedGame(2);
    await rollOff(room, clients);
    const p0 = room.engine.players[0]!;
    assert.strictEqual(p0.ability, "afterburner", "first default ability");
    room.engine.forcedDice.push(1, 2, 3);
    await act(room, clients[0]!, { type: "ROLL", afterburner: true });
    assert.strictEqual(room.engine.players[0]!.position, 6);
    assert.strictEqual(room.engine.players[0]!.abilityUses, 2);
  });

  it("DRAW + CHOOSE_PLAYER + SHIELD: a blocked Blaster", async () => {
    const { room, clients } = await startedGame(2);
    await rollOff(room, clients);
    const e = room.engine;
    e.players[1]!.position = 30;
    topCard(room, CARD("shield_generator"));
    e.deck.pop();
    e.players[1]!.shield = true;
    topCard(room, CARD("blaster"));
    await act(room, clients[0]!, { type: "DRAW" });
    assert.strictEqual(room.state.prompt.kind, "choose_player");
    assert.ok(room.state.prompt.eligible.includes("p1"));
    await act(room, clients[0]!, { type: "CHOOSE_PLAYER", targetId: "p1" });
    assert.strictEqual(room.state.prompt.kind, "shield");
    assert.strictEqual(room.state.prompt.playerId, "p1", "the shield holder answers out of turn");
    assert.strictEqual(room.state.prompt.by, "p0");
    // The attacker can't answer for them.
    clients[0]!.send(SC2Msg.ACTION, { type: "SHIELD", answer: "keep" });
    await sleep(60);
    assert.strictEqual(room.engine.awaiting!.kind, "shield");
    await act(room, clients[1]!, { type: "SHIELD", answer: "block" });
    assert.strictEqual(room.engine.players[1]!.position, 30, "blocked");
    assert.strictEqual(room.engine.players[1]!.shield, false, "shield used up");
    assert.ok(room.state.events.some(({ text: l }) => l.includes("blocks it with the Shield Generator")));
  });

  it("CHOOSE_OPTION + CHOOSE_PLAYERS: Space Kraken spread", async () => {
    const { room, clients } = await startedGame(3);
    await rollOff(room, clients);
    topCard(room, CARD("space_kraken"));
    await act(room, clients[0]!, { type: "DRAW" });
    assert.strictEqual(room.state.prompt.kind, "choose_option");
    assert.deepEqual([...room.state.prompt.options].sort(), ["focus", "spread"]);
    await act(room, clients[0]!, { type: "CHOOSE_OPTION", option: "spread" });
    assert.strictEqual(room.state.prompt.kind, "choose_players");
    assert.strictEqual(room.state.prompt.count, 2);
    await act(room, clients[0]!, { type: "CHOOSE_PLAYERS", targetIds: ["p1", "p2"] });
    // Both sit out their next turn straight away, so check the events, not the counters.
    const lost = room.state.events.filter((ev) => ev.type === "LOSE_TURNS").map((ev) => ev.player);
    assert.deepEqual(lost.sort(), ["p1", "p2"]);
    const skipped = room.state.events.filter((ev) => ev.type === "TURN_SKIPPED").map((ev) => ev.player);
    assert.deepEqual(skipped.sort(), ["p1", "p2"]);
    assert.strictEqual(room.engine.turn!.playerId, "p0", "back to p0");
  });

  it("ABILITY: Tractor Beam, Warp Swap and EMP Blast over the wire", async () => {
    const { room, clients } = await startedGame(3);
    await rollOff(room, clients);
    const e = room.engine;
    // Default abilities follow the list order: p0 afterburner, p1 tube_rider, p2 tractor_beam.
    e.players[0]!.ability = "warp_swap";
    e.players[0]!.abilityUses = 3;
    e.players[0]!.position = 5;
    e.players[1]!.position = 20;
    await act(room, clients[0]!, { type: "ABILITY", ability: "warp_swap", targetId: "p1" });
    assert.strictEqual(room.engine.players[0]!.position, 20);
    assert.strictEqual(room.engine.players[1]!.position, 5);
    assert.strictEqual(room.state.prompt.kind, "action", "a free ability doesn't end the turn");
    assert.strictEqual(room.state.abilityUsed, true);
    room.engine.forcedDice.push(1, 2);
    await act(room, clients[0]!, { type: "ROLL" }); // p0 to 23? 20+3 = 23 is a black hole -> 8
    await until(() => room.engine.turn!.playerId === "p1");
    room.engine.forcedDice.push(1, 3);
    await act(room, clients[1]!, { type: "ROLL" });
    await until(() => room.engine.turn!.playerId === "p2");
    const target = room.engine.players[0]!;
    target.position = 40;
    await act(room, clients[2]!, { type: "ABILITY", ability: "tractor_beam", targetId: "p0" });
    assert.strictEqual(room.engine.players[0]!.position, 30);

    // EMP in a fresh game state for p2 next turn: give p2 the EMP.
    room.engine.players[2]!.ability = "emp_blast";
    room.engine.players[2]!.abilityUses = 2;
    room.engine.turn!.abilityUsed = false;
    await act(room, clients[2]!, { type: "ABILITY", ability: "emp_blast" });
    assert.strictEqual(room.engine.players[0]!.lostTurns, 1);
    assert.strictEqual(room.engine.players[1]!.lostTurns, 1);
  });

  it("REORDER: the Satellite peek goes only to the drawer, and survives a refresh", async () => {
    const { room, clients } = await startedGame(2);
    const [a, b] = clients;
    const peeks: { a: any[]; b: any[] } = { a: [], b: [] };
    a!.onMessage(SC2Msg.PEEK, (m) => peeks.a.push(m));
    b!.onMessage(SC2Msg.PEEK, (m) => peeks.b.push(m));
    await rollOff(room, clients);
    topCard(room, CARD("satellite"));
    const next5 = room.engine.deck.slice(-6, -1).reverse(); // the 5 under the Satellite, next draw first
    await act(room, a!, { type: "DRAW" });
    assert.strictEqual(room.state.prompt.kind, "reorder");
    assert.strictEqual(room.state.prompt.peekCount, 5);
    await until(() => peeks.a.length === 1);
    await sleep(60);
    assert.deepEqual(peeks.a[0].peek, next5);
    assert.strictEqual(peeks.b.length, 0, "the other player never sees the peek");
    const names = next5.map((id: number) => Object.values(SC2_CARD_INFO).find((c) => c.id === id)!.name);
    for (const n of names) assert.ok(!room.state.events.some(({ text: l }) => l.includes(n)), `peeked card ${n} stays out of the log`);

    // Refresh: the peek is re-sent privately.
    const token = a!.reconnectionToken;
    await a!.leave(false);
    await until(() => room.state.players.get(a!.sessionId)?.connected === false);
    const a2 = await colyseus.sdk.reconnect(token);
    const again: any[] = [];
    a2.onMessage(SC2Msg.PEEK, (m) => again.push(m));
    await until(() => again.length === 1);
    assert.deepEqual(again[0].peek, next5, "the peek is re-sent after a refresh");

    await act(room, a2 as SdkRoom, { type: "REORDER", order: [4, 3, 2, 1, 0] });
    assert.deepEqual(room.engine.deck.slice(-5).reverse(), next5.slice().reverse(), "new order, next draw first");
    assert.strictEqual(room.state.prompt.kind, "roll", "then roll");
  });

  it("ignores out-of-turn and malformed actions", async () => {
    const { room, clients } = await startedGame(2);
    await rollOff(room, clients);
    const before = room.engine;
    clients[1]!.send(SC2Msg.ACTION, { type: "ROLL" }); // not their turn
    clients[0]!.send(SC2Msg.ACTION, { type: "ROLLOFF" }); // wrong phase
    clients[0]!.send(SC2Msg.ACTION, { type: "CHOOSE_PLAYER", targetId: "p1" }); // no such prompt
    clients[0]!.send(SC2Msg.ACTION, "ROLL");
    clients[0]!.send(SC2Msg.ACTION, { type: "ABILITY", ability: "emp_blast" }); // p0 has Afterburner
    await sleep(120);
    assert.strictEqual(room.engine, before, "nothing changed");
  });

  // ---- automation ----

  it("the choice timer plays for an idle player", async () => {
    const { room, clients } = await startedGame(2);
    room.engine.forcedDice.push(6, 6, 5, 5);
    clients[0]!.send(SC2Msg.ACTION, { type: "ROLLOFF" });
    await until(() => room.engine.rolloff.pending.length === 1);
    room.engine.settings.choiceTimerSeconds = 0.1; // seconds (test-only)
    clients[1]!.send(SC2Msg.ACTION, { type: "ROLLOFF" });
    await until(() => room.engine.phase === "playing");
    assert.ok(room.state.actionDeadline > 0, "a countdown is shown");
    await until(() => room.engine.turn?.playerId === "p1" || room.engine.players[0]!.position > 0, 3000);
    assert.ok(room.state.events.some((ev) => ev.type === "DICE" && ev.player === "p0"), "the timeout rolled for p0");
  });

  it("plays a full game with a bot, the human acting over the wire", async function () {
    this.timeout(60_000);
    const { room, clients } = await startedGame(1, 9, async (r, cs) => {
      cs[0]!.send(LobbyMsg.ADD_BOT, { level: "sneaky" });
      await until(() => r.state.players.size === 2);
    });
    const human = clients[0]!;
    const bot = [...room.state.players.values()].find((p) => p.isBot) as any;
    assert.strictEqual(bot.botLevel, "sneaky");
    assert.strictEqual(room.engine.players[1]!.botLevel, "sneaky");
    const rng = mulberry32(5);
    let guard = 0;
    while (room.engine.phase !== "over") {
      assert.ok(++guard < 3000, "game did not finish");
      const before = room.engine;
      if (playersToAct(before).includes("p0")) {
        const a = chooseBotAction(before, "p0", rng)!;
        const { playerId: _p, ...payload } = a;
        human.send(SC2Msg.ACTION, payload);
      }
      await until(() => room.engine !== before, 5000);
      assertInvariants(room.engine);
    }
    assert.ok(room.state.result.pending || room.state.phase === Phase.ENDED, "the winner beat starts");
    await until(() => room.state.phase === Phase.ENDED, 3000);
    assert.ok(room.state.endReason.startsWith(EndReason.WIN_PREFIX));
  });

  it("a player who leaves is flown by the computer, and the game goes on", async function () {
    this.timeout(20_000);
    const { room, clients } = await startedGame(3);
    await rollOff(room, clients);
    await clients[2]!.leave(); // consented: gone for good
    await until(() => room.state.ships[2]!.sessionId === "");
    assert.strictEqual(room.state.ships[2]!.autopilot, true);
    assert.ok(room.state.events.some(({ text: l }) => l.includes("A computer flies their ship")));
    room.engine.forcedDice.push(1, 2);
    await act(room, clients[0]!, { type: "ROLL" });
    room.engine.forcedDice.push(1, 3);
    await act(room, clients[1]!, { type: "ROLL" });
    await until(() => room.engine.turn?.playerId === "p0" && room.engine.round === 2, 5000);
    assert.ok(room.state.events.some((ev) => ev.player === "p2" && ev.type !== "TURN_START"), "p2 took a turn on its own");
  });

  it("shows who has finished choosing a ship; computers are always ready", async () => {
    const { room, clients } = await lobby(2, 42, false);
    clients[0]!.send(LobbyMsg.ADD_BOT, {});
    await until(() => room.state.players.size === 3);
    const ready = () => [...room.state.players.values()].map((p: any) => p.ready);
    assert.deepStrictEqual(ready(), [false, false, true]);
    clients[1]!.send(SC2Msg.PICK, { ready: true });
    await until(() => ready()[1] === true);
    clients[1]!.send(SC2Msg.PICK, { ready: false });
    await until(() => ready()[1] === false);
  });

  it("pause stops the game for everyone, and the countdown carries on where it was", async function () {
    this.timeout(15_000);
    const { room, clients } = await startedGame(2, 42, (r) => {
      r.state.config.choiceTimerSeconds = 30;
    });
    await rollOff(room, clients);
    await until(() => room.state.actionDeadline > 0);
    const left = room.state.actionDeadline - Date.now();

    clients[1]!.send(SC2Msg.PAUSE, { on: "yes" });
    clients[1]!.send(SC2Msg.PAUSE, { on: true });
    await until(() => room.state.pausedBy === "p1");
    assert.strictEqual(room.state.actionDeadline, 0, "no countdown while paused");
    const before = room.engine;
    clients[0]!.send(SC2Msg.ACTION, { type: "ROLL" });
    await sleep(400);
    assert.strictEqual(room.engine, before, "nobody can act while paused");

    clients[0]!.send(SC2Msg.PAUSE, { on: false }); // anyone may resume
    await until(() => room.state.pausedBy === "");
    const after = room.state.actionDeadline - Date.now();
    assert.ok(Math.abs(after - left) < 250, `the pause cost nobody time (${left} then ${after})`);
    await act(room, clients[0]!, { type: "ROLL" });
  });

  it("computers wait out a pause, and a pause ends when the pauser leaves for good", async function () {
    this.timeout(15_000);
    const { room, clients } = await startedGame(2, 9, async (r, cs) => {
      cs[0]!.send(LobbyMsg.ADD_BOT, {});
      await until(() => r.state.players.size === 3);
      r.botDelayOverrideMs = 400;
    });
    clients[0]!.send(SC2Msg.PAUSE, { on: true });
    await until(() => room.state.pausedBy === "p0");
    const before = room.engine;
    await sleep(700);
    assert.strictEqual(room.engine, before, "the computer didn't roll");
    await clients[0]!.leave();
    await until(() => room.state.pausedBy === "", 5000);
    await until(() => room.engine !== before, 5000);
  });

  it("someone only watching can't pause the race", async () => {
    const { room, clients } = await startedGame(2);
    room.state.ships[1]!.sessionId = "";
    (room as any).seatOrder[1] = "";
    clients[1]!.send(SC2Msg.PAUSE, { on: true });
    await sleep(100);
    assert.strictEqual(room.state.pausedBy, "");
  });

  it("waits for the animations before a computer acts or a countdown starts", async function () {
    this.timeout(15_000);
    const { room, clients } = await startedGame(1, 9, async (r, cs) => {
      cs[0]!.send(LobbyMsg.ADD_BOT, {});
      await until(() => r.state.players.size === 2);
      // Real on-screen timing from the very first decision (set before the start,
      // or the bot's first roll is already scheduled on the test's zero timing).
      r.animationScale = 1;
      r.botDelayOverrideMs = 1000; // long enough that the human's roll-off always lands first
      r.state.config.gameSpeed = "turbo";
      r.state.config.choiceTimerSeconds = 30;
    });
    room.engine.forcedDice.push(6, 6, 2, 1);
    clients[0]!.send(SC2Msg.ACTION, { type: "ROLLOFF" });
    // The bot rolls after the human's roll-off dice have been shown, not straight away.
    await sleep(150);
    assert.strictEqual(room.engine.rolloff.pending.length, 1, "the bot hasn't rolled during the dice animation");
    await until(() => room.engine.phase === "playing", 5000);
    const shown = Date.now();
    // The human's countdown starts after the turn-order animation, so it's more than the 30 s timer away.
    assert.ok(room.state.actionDeadline - shown > 30_000, "countdown starts after the animations");
    room.engine.forcedDice.push(1, 2);
    const before = room.engine;
    clients[0]!.send(SC2Msg.ACTION, { type: "ROLL" });
    await until(() => room.engine !== before);
    await sleep(200);
    assert.strictEqual(room.engine.turn!.playerId, "p1", "bot's turn");
    assert.strictEqual(room.engine.players[1]!.position, 0, "the bot waits while the human's roll and move play out");
    await until(() => room.engine.players[1]!.position > 0 || room.engine.turn!.playerId === "p0", 6000);
  });

  // ---- ending, rematch, saves ----

  it("holds a winner beat, then ends with the winner; rematch starts fresh", async () => {
    const { room, clients } = await startedGame(2);
    room.revealHoldMs = 5000; // long: the Continue tap ends it
    await rollOff(room, clients);
    room.engine.players[0]!.position = 94;
    room.engine.forcedDice.push(3, 4);
    clients[0]!.send(SC2Msg.ACTION, { type: "ROLL" });
    await until(() => room.state.result.pending);
    assert.strictEqual(room.state.phase, Phase.PLAYING, "the beat holds the game screen");
    assert.strictEqual(room.state.result.winner, "p0");
    assert.strictEqual(room.state.result.reason, "finish");
    assert.deepEqual([...room.state.result.standings], ["p0", "p1"]);
    clients[1]!.send(SC2Msg.CONTINUE, {});
    await sleep(120);
    assert.strictEqual(room.state.phase, Phase.PLAYING, "one player moving on doesn't end it for the winner");
    clients[0]!.send(SC2Msg.CONTINUE, {});
    await until(() => room.state.phase === Phase.ENDED);
    assert.strictEqual(room.state.endReason, `${EndReason.WIN_PREFIX}0`);

    for (const c of clients) c.send(LobbyMsg.REMATCH, {});
    await until(() => room.state.phase === Phase.PLAYING);
    assert.strictEqual(room.engine.phase, "rolloff");
    assert.strictEqual(room.state.result.pending, false);
    assert.strictEqual(room.state.ships[0]!.position, 0);
    assert.strictEqual(room.state.ships[0]!.rolloffRolls.length, 0);
    assert.strictEqual(room.state.events.length, 0, "the event stream starts over");
  });

  it("saves mid-game and resumes in a new room", async () => {
    const { room, clients } = await startedGame(1, 11, async (r, cs) => {
      cs[0]!.send(LobbyMsg.ADD_BOT, {});
      await until(() => r.state.players.size === 2);
    });
    const host = clients[0]!;
    host.send(SC2Msg.ACTION, { type: "ROLLOFF" });
    await until(() => room.engine.phase === "playing");
    let blob: unknown = null;
    host.onMessage(ServerMsg.SAVE_DATA, (m) => (blob = m));
    host.send(LobbyMsg.SAVE, {});
    await until(() => blob !== null);
    const parsed = parseSave(JSON.parse(JSON.stringify(blob)));
    assert.ok(parsed, "the room's own save validates");

    const room2 = (await colyseus.createRoom(SPACE_CHASE_2, {})) as unknown as SpaceChase2Room;
    const h2 = await colyseus.connectTo(room2 as any, { nickname: "Player0" });
    room2.botDelayOverrideMs = 20;
    room2.animationScale = 0;
    h2.send(LobbyMsg.LOAD, blob);
    await until(() => room2.state.loadedSave !== "" && room2.state.players.size === 2);
    h2.send(LobbyMsg.START, {});
    await until(() => room2.state.phase === Phase.PLAYING && !!room2.engine);
    assert.strictEqual(room2.engine.phase, "playing");
    assert.deepEqual(room2.engine.turnOrder, parsed!.engine.turnOrder);
    assert.strictEqual(room2.state.ships[0]!.sessionId, h2.sessionId, "the human is back in their seat");
  });
});
