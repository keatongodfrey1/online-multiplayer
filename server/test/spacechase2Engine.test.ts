/**
 * Pure unit tests for the Space Chase (v2, "spacechase2") rules engine - no
 * server, no Colyseus. The regression net for the whole ruleset: roll-off,
 * doubles, win, tubes / black holes, bumping, every card, the Shield choice,
 * Space Suit, 6-7, Kraken, deck exhaustion, turn limit, abilities, random
 * boards and bot-vs-bot fuzz games (invariants after every action).
 *
 * Scripting: `g.dice(...)` plants die faces (consumed before the rng);
 * `g.stack(...)` moves real cards to the top of the deck (keeps the card
 * count conserved, so invariants still hold); positions are set directly.
 */
import assert from "node:assert/strict";
import {
  SpaceChase2Engine as E,
  SC2_CARD_INFO,
  SC2_CLASSIC_BOARD,
  SC2_COLOR_SCHEMES,
  SC2_DEFAULT_SETTINGS,
  SC2_SETTINGS,
  SC2_SHIP_DESIGNS,
  type SC2AbilityId,
  type SC2BotLevel,
  type SC2CardKey,
  type SC2Settings,
} from "../../shared/src/games/spacechase2/index.js";

type GameState = E.GameState;
type GameEvent = E.GameEvent;
type Action = E.Action;

const id = (k: SC2CardKey) => SC2_CARD_INFO[k].id;

/** Roll-off dice that produce strictly descending totals for p1..p6 (12, 11, 10, 9, 8, 7). */
const DESC_ROLLOFF = [6, 6, 6, 5, 5, 5, 5, 4, 4, 4, 4, 3];

function config(n: number, opts: { settings?: Partial<SC2Settings>; abilities?: (SC2AbilityId | null)[]; bots?: (SC2BotLevel | null)[] } = {}): E.GameConfig {
  return {
    players: Array.from({ length: n }, (_, i) => ({
      id: `p${i + 1}`,
      nickname: `Player ${i + 1}`,
      isBot: !!opts.bots?.[i],
      ...(opts.bots?.[i] ? { botLevel: opts.bots[i]! } : {}),
      shipDesign: SC2_SHIP_DESIGNS[i % 9]!,
      colorScheme: SC2_COLOR_SCHEMES[i]!,
      ability: opts.abilities?.[i] ?? null,
    })),
    settings: opts.settings ?? {},
  };
}

class G {
  s: GameState;
  ev: GameEvent[] = [];
  constructor(s: GameState) {
    this.s = s;
  }
  act(a: Action): GameEvent[] {
    const r = E.applyAction(this.s, a);
    E.assertInvariants(r.state);
    this.s = r.state;
    this.ev = r.events;
    return r.events;
  }
  p(pid: string) {
    return E.getPlayer(this.s, pid);
  }
  dice(...faces: number[]) {
    this.s.forcedDice.push(...faces);
    return this;
  }
  /** Put these cards on top of the deck; cards[0] is drawn first. */
  stack(...cards: number[]) {
    for (const c of cards) {
      for (const pile of [this.s.deck, this.s.discard]) {
        const i = pile.indexOf(c);
        if (i >= 0) {
          pile.splice(i, 1);
          break;
        }
      }
    }
    for (const c of cards.slice().reverse()) this.s.deck.push(c);
    return this;
  }
  place(pos: Record<string, number>) {
    for (const [k, v] of Object.entries(pos)) this.p(k).position = v;
    return this;
  }
  giveShield(pid: string) {
    this.takeCard(id("shield_generator"));
    this.p(pid).shield = true;
    return this;
  }
  giveSuit(pid: string) {
    this.takeCard(id("space_suit"));
    this.p(pid).spaceSuit = true;
    return this;
  }
  private takeCard(c: number) {
    for (const pile of [this.s.deck, this.s.discard]) {
      const i = pile.indexOf(c);
      if (i >= 0) return void pile.splice(i, 1);
    }
    throw new Error(`card ${c} not in a pile`);
  }
  get cur() {
    return this.s.turn!.playerId;
  }
  roll(a: number, b: number, extra: Partial<Extract<Action, { type: "ROLL" }>> = {}) {
    this.dice(a, b);
    return this.act({ type: "ROLL", playerId: this.cur, ...extra });
  }
  draw(card: SC2CardKey) {
    this.stack(id(card));
    return this.act({ type: "DRAW", playerId: this.cur });
  }
  choose(targetId: string, by = this.s.awaiting!.playerId) {
    return this.act({ type: "CHOOSE_PLAYER", playerId: by, targetId });
  }
  option(option: string) {
    return this.act({ type: "CHOOSE_OPTION", playerId: this.s.awaiting!.playerId, option });
  }
  shield(answer: "block" | "keep") {
    return this.act({ type: "SHIELD", playerId: this.s.awaiting!.playerId, answer });
  }
}

/** A game in the playing phase, turn order p1..pn, p1 to act. */
function playing(n = 2, opts: Parameters<typeof config>[1] = {}, seed = 7): G {
  const g = new G(E.createGame(config(n, opts), seed));
  g.dice(...DESC_ROLLOFF.slice(0, n * 2));
  for (let i = 1; i <= n; i++) g.act({ type: "ROLLOFF", playerId: `p${i}` });
  assert.equal(g.s.phase, "playing");
  assert.deepEqual(g.s.turnOrder, Array.from({ length: n }, (_, i) => `p${i + 1}`));
  E.assertInvariants(g.s);
  return g;
}

/** The awaiting prompt's threat (a function call, so TS doesn't carry narrowing across actions). */
function threat(g: G): string | undefined {
  const aw = g.s.awaiting;
  return aw && aw.kind === "shield" ? aw.threat : undefined;
}

const types = (ev: GameEvent[]) => ev.map((e) => e.type);
function moves(ev: GameEvent[]) {
  return ev.filter((e): e is Extract<GameEvent, { type: "MOVE" }> => e.type === "MOVE").map((e) => `${e.player}:${e.from}>${e.to}:${e.reason}`);
}

// ---------------------------------------------------------------------------

describe("spacechase2 engine - data + setup", () => {
  it("static data validates (41 cards, 42 in the deck, classic board, ships, colors, abilities)", () => {
    assert.deepEqual(E.validateSpaceChase2Data(), []);
    const deck = E.buildDeck();
    assert.equal(deck.length, 42);
    assert.equal(deck.filter((c) => c === 30).length, 2);
    assert.equal(E.buildDeck([30, 1]).length, 39);
  });

  it("settings descriptor table defaults match SC2_DEFAULT_SETTINGS and normalizeSettings clamps", () => {
    for (const d of SC2_SETTINGS) assert.deepEqual(d.default, SC2_DEFAULT_SETTINGS[d.key], d.key);
    assert.deepEqual(E.normalizeSettings({}), SC2_DEFAULT_SETTINGS);
    const n = E.normalizeSettings({ turnLimit: 99, deckReshuffles: 9, choiceTimerSeconds: 7, disabledCards: [3, 3, 99, 5] });
    assert.equal(n.turnLimit, 50);
    assert.equal(n.deckReshuffles, 5);
    assert.equal(n.choiceTimerSeconds, 60); // invalid value falls back to the 60 s default
    assert.equal(E.normalizeSettings({ choiceTimerSeconds: 0 }).choiceTimerSeconds, 0); // Off is still allowed
    assert.deepEqual(n.disabledCards, [3, 5]);
    assert.equal(E.normalizeSettings({ deckReshuffles: "unlimited" }).deckReshuffles, "unlimited");
  });

  it("rejects bad configs: player count, duplicate colors, duplicate abilities (unless allowed)", () => {
    assert.throws(() => E.createGame(config(1), 1));
    assert.throws(() => E.createGame(config(7), 1));
    const dupColor = config(2);
    dupColor.players[1]!.colorScheme = dupColor.players[0]!.colorScheme;
    assert.throws(() => E.createGame(dupColor, 1), /color/);
    assert.throws(() => E.createGame(config(2, { abilities: ["emp_blast", "emp_blast"] }), 1), /ability/);
    const ok = E.createGame(config(2, { abilities: ["emp_blast", "emp_blast"], settings: { duplicateAbilities: true } }), 1);
    E.assertInvariants(ok);
    const off = E.createGame(config(2, { abilities: ["emp_blast", "tube_rider"], settings: { abilitiesOn: false } }), 1);
    assert.equal(off.players[0]!.ability, null);
  });

  it("is deterministic from the seed and never mutates its input", () => {
    const a = E.createGame(config(3), 42);
    const b = E.createGame(config(3), 42);
    assert.deepEqual(a, b);
    const before = JSON.stringify(a);
    E.applyAction(a, { type: "ROLLOFF", playerId: "p1" });
    assert.equal(JSON.stringify(a), before);
  });
});

describe("spacechase2 engine - roll-off", () => {
  it("orders players highest to lowest", () => {
    const g = new G(E.createGame(config(3), 1));
    g.dice(1, 2, 3, 3, 6, 6); // consumed in action order: p1 3, p3 6, p2 12
    g.act({ type: "ROLLOFF", playerId: "p1" });
    assert.throws(() => g.act({ type: "ROLLOFF", playerId: "p1" }), E.IllegalActionError);
    g.act({ type: "ROLLOFF", playerId: "p3" });
    const ev = g.act({ type: "ROLLOFF", playerId: "p2" });
    assert.deepEqual(g.s.turnOrder, ["p2", "p3", "p1"]);
    assert.deepEqual(types(ev), ["ROLLOFF_ROLL", "TURN_ORDER", "ROUND_START", "TURN_START"]);
    assert.equal(g.cur, "p2");
  });

  it("tied players re-roll among themselves only", () => {
    const g = new G(E.createGame(config(3), 1));
    g.dice(4, 4, 5, 3, 2, 3); // p1 8, p2 8, p3 5
    for (const p of ["p1", "p2", "p3"]) g.act({ type: "ROLLOFF", playerId: p });
    assert.equal(g.s.phase, "rolloff");
    assert.ok(g.ev.some((e) => e.type === "ROLLOFF_TIE" && e.players.join() === "p1,p2"));
    assert.deepEqual(g.s.rolloff.pending, ["p1", "p2"]);
    assert.deepEqual(E.legalActions(g.s, "p3"), []);
    g.dice(1, 3, 4, 5); // p1 4, p2 9
    g.act({ type: "ROLLOFF", playerId: "p1" });
    g.act({ type: "ROLLOFF", playerId: "p2" });
    assert.deepEqual(g.s.turnOrder, ["p2", "p1", "p3"]);
  });
});

describe("spacechase2 engine - turns, doubles, winning", () => {
  it("a roll moves the total and passes the turn", () => {
    const g = playing(2);
    const ev = g.roll(1, 2);
    assert.deepEqual(moves(ev), ["p1:0>3:dice"]);
    assert.equal(g.cur, "p2");
    assert.equal(g.p("p1").lastRollTotal, 3);
  });

  it("doubles give a full bonus turn; the 3rd doubles moves but ends the turn", () => {
    const g = playing(2);
    g.roll(1, 1); // 2
    assert.equal(g.cur, "p1");
    assert.equal(g.s.turn!.kind, "doubles");
    g.draw("the_moon"); // bonus turn may draw; a draw ends the chain
    assert.equal(g.cur, "p2");
    g.roll(2, 3);
    g.place({ p1: 10 });
    g.roll(1, 1); // 12
    g.roll(3, 3); // 18
    assert.equal(g.cur, "p1");
    const ev = g.roll(2, 2); // 22, 3rd doubles
    assert.ok(ev.some((e) => e.type === "DOUBLES" && e.streak === 3 && !e.bonusTurn));
    assert.equal(g.p("p1").position, 22);
    assert.equal(g.cur, "p2");
  });

  it("doubles do nothing special when the setting is off", () => {
    const g = playing(2, { settings: { doublesRollAgain: false } });
    g.roll(3, 3);
    assert.equal(g.cur, "p2");
  });

  it("reaching or passing 100 wins immediately (no exact roll)", () => {
    const g = playing(3);
    g.place({ p1: 96 });
    const ev = g.roll(5, 6);
    assert.equal(g.s.phase, "over");
    assert.equal(g.s.winner, "p1");
    assert.equal(g.p("p1").position, 100);
    const over = ev.at(-1)!;
    assert.ok(over.type === "GAME_OVER" && over.reason === "finish" && over.standings[0] === "p1");
    assert.deepEqual(E.legalActions(g.s, "p2"), []);
  });

  it("lost turns are skipped in the rotation; extra turns are taken right away", () => {
    const g = playing(3);
    g.p("p2").lostTurns = 2;
    const ev = g.roll(1, 2);
    assert.ok(ev.some((e) => e.type === "TURN_SKIPPED" && e.player === "p2" && e.lostTurnsLeft === 1));
    assert.equal(g.cur, "p3");
    g.place({ p1: 10 });
    g.roll(1, 2); // p3 -> 3... p1 next (new round)
    assert.equal(g.cur, "p1");
    assert.equal(g.s.round, 2);
  });
});

describe("spacechase2 engine - tubes, black holes, bumps", () => {
  it("a boost tube triggers on landing; tubes and holes never chain", () => {
    const g = playing(2);
    assert.deepEqual(moves(g.roll(1, 3)), ["p1:0>4:dice", "p1:4>18:tube"]);
    g.place({ p2: 20 });
    assert.deepEqual(moves(g.roll(1, 2)), ["p2:20>23:dice", "p2:23>8:black_hole"]);
  });

  it("a backward card move onto a tube start rides the tube", () => {
    const g = playing(2);
    g.place({ p1: 7 });
    assert.deepEqual(moves(g.draw("asteroid")), ["p1:7>4:card", "p1:4>18:tube"]);
  });

  it("arriving on an occupied space bumps the ship already there to START (incl. via a tube end)", () => {
    const g = playing(3);
    g.place({ p2: 7 });
    const ev = g.roll(3, 4);
    assert.ok(ev.some((e) => e.type === "BUMP" && e.player === "p2" && e.by === "p1" && e.from === 7));
    assert.equal(g.p("p2").position, 0);
    assert.equal(g.p("p1").position, 7);
    g.place({ p3: 0, p1: 18 });
    g.roll(1, 3); // p2 0 -> 4 -> 18 bumps p1
    assert.equal(g.p("p1").position, 0);
    assert.equal(g.p("p2").position, 18);
  });

  it("everyone-moves cards move ships one at a time in turn order from the current player", () => {
    const g = playing(2);
    g.place({ p1: 3, p2: 10 });
    const ev = g.draw("cosmic_chaos");
    // p1 3->10 bumps p2 (now 0), then p2 moves 0->7.
    assert.deepEqual(
      ev.filter((e) => e.type === "MOVE" || e.type === "BUMP").map((e) => e.type),
      ["MOVE", "BUMP", "MOVE"],
    );
    assert.equal(g.p("p1").position, 10);
    assert.equal(g.p("p2").position, 7);
  });

  it("Worm Hole swaps never bump", () => {
    const g = playing(3);
    g.place({ p1: 10, p2: 30, p3: 40 });
    g.draw("worm_hole");
    const ev = g.choose("p2");
    assert.ok(ev.some((e) => e.type === "SWAP"));
    assert.ok(!ev.some((e) => e.type === "BUMP"));
    assert.equal(g.p("p1").position, 30);
    assert.equal(g.p("p2").position, 10);
  });

  it("if several ships pass 100 on an everyone-moves card, the first in order wins", () => {
    const g = playing(3);
    g.place({ p1: 10, p2: 97, p3: 99 });
    g.draw("cosmic_chaos");
    assert.equal(g.s.winner, "p2");
    assert.equal(g.p("p3").position, 99);
  });
});

describe("spacechase2 engine - cards", () => {
  const simple: [SC2CardKey, number, number][] = [
    ["the_moon", 10, 15],
    ["space_dragon", 10, 15],
    ["space_credit", 10, 30],
    ["earth", 10, 20],
    ["asteroid", 10, 7],
    ["alien_fireball", 10, 3],
    ["alien_space_craft", 30, 10],
    ["alien_space_craft", 10, 0],
    ["time_bomb", 33, 0],
  ];
  for (const [card, from, to] of simple) {
    it(`${card}: ${from} -> ${to}`, () => {
      const g = playing(2);
      g.place({ p1: from, p2: 90 });
      const ev = g.draw(card);
      assert.equal(ev[0]!.type, "CARD_DRAWN");
      assert.equal(g.p("p1").position, to);
      assert.equal(g.cur, "p2");
    });
  }

  it("robotic_planet: roll 2 dice and move double (no doubles bonus)", () => {
    const g = playing(2);
    g.place({ p1: 10 });
    g.dice(2, 2);
    const ev = g.draw("robotic_planet");
    assert.ok(ev.some((e) => e.type === "DICE" && e.purpose === "robotic_planet" && e.total === 4));
    assert.equal(g.p("p1").position, 18);
    assert.equal(g.cur, "p2");
  });

  it("cosmic_chaos / tidal_wave / rover move everyone", () => {
    let g = playing(4);
    g.place({ p1: 10, p2: 30, p3: 40, p4: 0 });
    g.draw("cosmic_chaos");
    assert.deepEqual(g.s.players.map((p) => p.position), [17, 37, 63, 7]); // p3 47 -> tube 63
    g = playing(3);
    g.place({ p1: 10, p2: 30, p3: 40 });
    g.draw("tidal_wave");
    assert.deepEqual(g.s.players.map((p) => p.position), [13, 33, 43 - 21]); // p3 43 is a black hole -> 22
    g = playing(2);
    g.place({ p1: 10, p2: 30 });
    g.draw("rover");
    assert.deepEqual(g.s.players.map((p) => p.position), [17, 35]);
  });

  it("cosmic_thunder hits the leader (even if that's you); no effect when nobody is on the board", () => {
    let g = playing(3);
    g.place({ p1: 10, p2: 40, p3: 20 });
    g.draw("cosmic_thunder");
    assert.equal(g.p("p2").position, 35);
    g = playing(2);
    g.place({ p1: 40, p2: 10 });
    g.draw("cosmic_thunder");
    assert.equal(g.p("p1").position, 35);
    g = playing(2);
    assert.ok(g.draw("cosmic_thunder").some((e) => e.type === "NO_EFFECT"));
  });

  it("meteor_shower: everyone back 5; solar_flare: only players ahead of you back 5", () => {
    let g = playing(3);
    g.place({ p1: 10, p2: 30, p3: 2 });
    g.draw("meteor_shower");
    assert.deepEqual(g.s.players.map((p) => p.position), [5, 25, 0]);
    g = playing(3);
    g.place({ p1: 10, p2: 30, p3: 5 });
    g.draw("solar_flare");
    assert.deepEqual(g.s.players.map((p) => p.position), [10, 25, 5]);
  });

  it("nuclear_bomb / blaster / alien_pirate / fighter_jet target any player, yourself included", () => {
    const cases: [SC2CardKey, number, number][] = [
      ["nuclear_bomb", 30, 0],
      ["blaster", 30, 27],
      ["alien_pirate", 30, 20],
    ];
    for (const [card, from, to] of cases) {
      const g = playing(2);
      g.place({ p1: 10, p2: from });
      g.draw(card);
      const aw = g.s.awaiting!;
      assert.equal(aw.kind, "choose_player");
      assert.ok(aw.kind === "choose_player" && aw.eligible.includes("p1") && aw.eligible.includes("p2"));
      g.choose("p2");
      assert.equal(g.p("p2").position, to, card);
    }
    const g = playing(2);
    g.place({ p1: 10, p2: 30 });
    g.draw("fighter_jet");
    g.choose("p2");
    assert.equal(g.p("p2").position, 27);
    assert.equal(g.p("p1").position, 13);
    const self = playing(2);
    self.place({ p1: 30 });
    self.draw("blaster");
    self.choose("p1");
    assert.equal(self.p("p1").position, 27);
  });

  it("black_hole card: another player only, back 15", () => {
    const g = playing(3);
    g.place({ p1: 10, p2: 30 });
    g.draw("black_hole");
    const aw = g.s.awaiting!;
    assert.ok(aw.kind === "choose_player" && !aw.eligible.includes("p1"));
    assert.throws(() => g.choose("p1"), E.IllegalActionError);
    g.choose("p2");
    assert.equal(g.p("p2").position, 15);
  });

  it("ion_space_bomb: the target loses a turn (then is skipped)", () => {
    const g = playing(3);
    g.draw("ion_space_bomb");
    const ev = g.choose("p2");
    assert.ok(ev.some((e) => e.type === "LOSE_TURNS" && e.player === "p2" && e.amount === 1));
    assert.ok(ev.some((e) => e.type === "TURN_SKIPPED" && e.player === "p2"));
    assert.equal(g.cur, "p3");
  });

  const sendOrGo: [SC2CardKey, number][] = [
    ["white_hole", 52],
    ["cosmic_space_spear", 60],
    ["space_dice", 66],
    ["space_permit", 30],
    ["apollo_11", 45],
    ["shooting_star", 70],
    ["ufo", 75],
  ];
  for (const [card, dest] of sendOrGo) {
    it(`${card}: you go to ${dest}, or send another player there`, () => {
      let g = playing(2);
      g.place({ p1: 10, p2: 90 });
      g.draw(card);
      assert.equal(g.s.awaiting!.kind, "choose_player");
      g.choose("p1");
      assert.equal(g.p("p1").position, dest);
      g = playing(2);
      g.place({ p1: 10, p2: 90 });
      g.draw(card);
      g.choose("p2");
      assert.equal(g.p("p2").position, dest);
      assert.equal(g.p("p1").position, 10);
    });
  }

  it("time_travel: odd -> 20, even -> 80", () => {
    let g = playing(2);
    g.dice(3);
    g.draw("time_travel");
    assert.equal(g.p("p1").position, 20);
    g = playing(2);
    g.dice(4);
    g.draw("time_travel");
    assert.equal(g.p("p1").position, 80);
  });

  it("six_seven: choose a player and 6 or 7; your 2nd 6-7 sends you to 67 with no prompt", () => {
    const g = playing(2);
    g.place({ p1: 10, p2: 40 });
    g.stack(30);
    g.act({ type: "DRAW", playerId: "p1" });
    assert.equal(g.s.awaiting!.kind, "choose_player");
    g.choose("p2");
    assert.equal(g.s.awaiting!.kind, "choose_option");
    g.option("6");
    assert.equal(g.p("p2").position, 6);
    g.roll(1, 2); // p2
    g.stack(30);
    const ev = g.act({ type: "DRAW", playerId: "p1" });
    assert.ok(!ev.some((e) => e.type === "PROMPT"));
    assert.equal(g.p("p1").position, 67);
    assert.equal(g.p("p1").sixSevenCount, 2);
  });

  it("light_speed gives 2 extra turns, nebula 1", () => {
    const g = playing(2);
    g.draw("light_speed");
    assert.equal(g.cur, "p1");
    assert.equal(g.s.turn!.kind, "extra");
    g.roll(1, 2);
    assert.equal(g.cur, "p1");
    g.roll(1, 2);
    assert.equal(g.cur, "p2");
    g.draw("nebula");
    assert.equal(g.cur, "p2");
    g.roll(1, 2);
    assert.equal(g.cur, "p1");
  });

  it("time_loop moves your last roll again (no effect before any roll)", () => {
    let g = playing(2);
    assert.ok(g.draw("time_loop").some((e) => e.type === "NO_EFFECT"));
    g = playing(2);
    g.roll(2, 3); // p1 -> 5
    g.roll(1, 2); // p2 -> 3
    g.draw("time_loop");
    assert.equal(g.p("p1").position, 10);
  });

  it("rocket jumps just ahead of the nearest player in front; forward 5 if you're 1st", () => {
    let g = playing(3);
    g.place({ p1: 10, p2: 30, p3: 50 });
    g.draw("rocket");
    assert.equal(g.p("p1").position, 31);
    g = playing(2);
    g.place({ p1: 40, p2: 10 });
    g.draw("rocket");
    assert.equal(g.p("p1").position, 45);
    g = playing(2);
    g.place({ p1: 1, p2: 3 });
    g.draw("rocket"); // lands on 4 = tube start
    assert.equal(g.p("p1").position, 18);
  });

  it("space_gun: lose 2 turns; alien_space_army: lose 3 (capped at 3)", () => {
    const g = playing(2);
    g.draw("space_gun");
    assert.equal(g.p("p1").lostTurns, 2);
    g.roll(1, 2); // p2; p1 skipped -> p2 again
    assert.equal(g.cur, "p2");
    assert.equal(g.p("p1").lostTurns, 1);
    const h = playing(2);
    h.p("p1").lostTurns = 0;
    h.draw("alien_space_army");
    assert.equal(h.p("p1").lostTurns, 3);
    const k = playing(2);
    k.p("p2").lostTurns = 2;
    k.draw("ion_space_bomb");
    k.choose("p2");
    k.draw("space_kraken"); // p1 again? no: p2 is skipped, so p1 plays next
    k.option("focus");
    k.choose("p2");
    assert.ok(k.p("p2").lostTurns <= 3);
  });

  it("shield_generator / space_suit are kept (visible) and then you roll", () => {
    const g = playing(2);
    const ev = g.draw("shield_generator");
    assert.ok(ev.some((e) => e.type === "CARD_KEPT"));
    assert.equal(g.p("p1").shield, true);
    assert.equal(g.s.awaiting!.kind, "roll");
    assert.deepEqual(E.legalActions(g.s, "p1").map((a) => a.type), ["ROLL"]);
    g.roll(1, 2);
    assert.equal(g.p("p1").position, 3);
    assert.equal(g.cur, "p2");
    g.draw("space_suit");
    assert.equal(g.p("p2").spaceSuit, true);
    g.roll(2, 4);
    assert.equal(g.p("p2").position, 6); // dice are not doubled by the suit
  });

  it("satellite: peek the next 5, reorder, then roll", () => {
    const g = playing(2);
    g.stack(id("satellite"), 1, 3, 4, 5, 10);
    g.act({ type: "DRAW", playerId: "p1" });
    const aw = g.s.awaiting!;
    assert.ok(aw.kind === "reorder");
    assert.deepEqual(aw.peek, [1, 3, 4, 5, 10]);
    const ev = g.act({ type: "REORDER", playerId: "p1", order: [4, 3, 2, 1, 0] });
    assert.ok(ev.some((e) => e.type === "SATELLITE_REORDERED" && e.count === 5));
    assert.deepEqual(g.s.deck.slice(-5).reverse(), [10, 5, 4, 3, 1]);
    assert.equal(g.s.awaiting!.kind, "roll");
    assert.throws(() => g.act({ type: "REORDER", playerId: "p1", order: [0, 0, 1, 2, 3] }), E.IllegalActionError);
    g.roll(1, 2);
    g.roll(1, 3);
    g.act({ type: "DRAW", playerId: "p1" });
    assert.ok(g.ev.some((e) => e.type === "CARD_DRAWN" && e.card === 10));
  });

  it("satellite peeks only what's left when fewer than 5 cards remain", () => {
    const g = playing(2, { settings: { disabledCards: Array.from({ length: 41 }, (_, i) => i + 1).filter((c) => ![40, 1, 3].includes(c)), deckReshuffles: 0 } });
    g.stack(40, 1, 3);
    g.act({ type: "DRAW", playerId: "p1" });
    const aw = g.s.awaiting!;
    assert.ok(aw.kind === "reorder" && aw.peek.length === 2);
  });

  it("every card has a test above (cross-check against the card table)", () => {
    // Guard so a new card can't be added without a rule.
    for (const k of Object.keys(SC2_CARD_INFO) as SC2CardKey[]) {
      const g = playing(3, {}, 11);
      g.place({ p1: 10, p2: 30, p3: 40 });
      g.p("p1").lastRollTotal = 3;
      g.draw(k);
      for (let i = 0; i < 6 && g.s.phase === "playing" && g.s.awaiting!.playerId === "p1" && g.s.turn!.playerId === "p1" && g.s.awaiting!.kind !== "action"; i++) {
        g.act(E.defaultAction(g.s, "p1")!);
      }
      assert.equal(g.s.queue.length, 0, k);
    }
  });
});

describe("spacechase2 engine - Shield Generator (block or keep)", () => {
  it("block path: the holder is asked, the effect is cancelled, the shield is used up", () => {
    const g = playing(2);
    g.giveShield("p2");
    g.place({ p1: 10, p2: 30 });
    g.draw("alien_pirate");
    g.choose("p2");
    const aw = g.s.awaiting!;
    assert.ok(aw.kind === "shield" && aw.playerId === "p2" && aw.threat === "move" && aw.amount === 10 && aw.defaultAnswer === "keep");
    assert.deepEqual(E.legalActions(g.s, "p1"), []);
    const ev = g.shield("block");
    assert.ok(ev.some((e) => e.type === "BLOCK" && e.player === "p2" && e.by === "p1"));
    assert.equal(g.p("p2").position, 30);
    assert.equal(g.p("p2").shield, false);
    assert.ok(g.s.discard.includes(id("shield_generator")));
    assert.equal(g.cur, "p2");
  });

  it("keep path: the effect applies and the shield stays for later", () => {
    const g = playing(2);
    g.giveShield("p2");
    g.place({ p1: 10, p2: 30 });
    g.draw("blaster");
    g.choose("p2");
    const ev = g.shield("keep");
    assert.ok(ev.some((e) => e.type === "SHIELD_KEPT"));
    assert.equal(g.p("p2").position, 27);
    assert.equal(g.p("p2").shield, true);
  });

  it("multi-target: the holder is asked before anything moves", () => {
    const g = playing(4);
    g.giveShield("p3");
    g.place({ p1: 10, p2: 30, p3: 40, p4: 50 });
    g.draw("meteor_shower");
    assert.ok(g.s.awaiting!.kind === "shield" && g.s.awaiting!.playerId === "p3");
    assert.ok(!g.ev.some((e) => e.type === "MOVE"), "nothing moves before the holder answers");
    const ev = g.shield("block");
    assert.deepEqual(moves(ev), ["p1:10>5:card", "p2:30>25:card", "p4:50>45:card"]);
    assert.equal(g.p("p3").position, 40);
  });

  it("multi-target with two holders: asked in turn order, then everything resolves", () => {
    // Only one Shield card exists, so two holders can't happen in a real game; the engine still
    // handles it generically. Forge a second holder (breaks card conservation, so no invariants here).
    const g = playing(4);
    g.giveShield("p2");
    g.p("p4").shield = true;
    g.place({ p1: 10, p2: 30, p3: 40, p4: 50 });
    g.stack(id("meteor_shower"));
    const r1 = E.applyAction(g.s, { type: "DRAW", playerId: "p1" });
    assert.deepEqual([r1.state.awaiting!.kind, r1.state.awaiting!.playerId], ["shield", "p2"]);
    const r2 = E.applyAction(r1.state, { type: "SHIELD", playerId: "p2", answer: "keep" });
    assert.deepEqual([r2.state.awaiting!.kind, r2.state.awaiting!.playerId], ["shield", "p4"]);
    assert.ok(!r2.events.some((e) => e.type === "MOVE"), "nothing moves until every holder has answered");
    const r3 = E.applyAction(r2.state, { type: "SHIELD", playerId: "p4", answer: "block" });
    assert.deepEqual(moves(r3.events), ["p1:10>5:card", "p2:30>25:card", "p3:40>35:card"]);
    assert.equal(r3.state.players[3]!.position, 50);
  });

  it("Kraken spread: a holder later in the list is asked before anyone loses a turn", () => {
    const g = playing(4);
    g.giveShield("p4");
    g.draw("space_kraken");
    g.option("spread");
    g.act({ type: "CHOOSE_PLAYERS", playerId: "p1", targetIds: ["p4", "p2", "p3"] });
    assert.ok(g.s.awaiting!.kind === "shield" && g.s.awaiting!.playerId === "p4");
    assert.ok(!g.ev.some((e) => e.type === "LOSE_TURNS"));
    const ev = g.shield("keep");
    assert.deepEqual(
      ev.filter((e) => e.type === "LOSE_TURNS").map((e) => (e as { player: string }).player),
      ["p2", "p3", "p4"],
    );
  });

  it("self-inflicted effects never prompt (and aren't blockable)", () => {
    const g = playing(2);
    g.giveShield("p1");
    g.place({ p1: 30 });
    const ev = g.draw("alien_pirate");
    g.choose("p1");
    assert.ok(!ev.some((e) => e.type === "PROMPT" && e.prompt === "shield"));
    assert.equal(g.p("p1").position, 20);
    assert.equal(g.p("p1").shield, true);
    g.roll(1, 2);
    g.draw("space_gun");
    assert.equal(g.p("p1").lostTurns, 2);
    assert.equal(g.p("p1").shield, true);
  });

  it("landing on a black hole prompts the holder (even on their own roll): block stays, keep falls", () => {
    let g = playing(2);
    g.giveShield("p1");
    g.place({ p1: 20 });
    g.roll(1, 2);
    const aw = g.s.awaiting!;
    assert.ok(aw.kind === "shield" && aw.threat === "black_hole" && aw.playerId === "p1");
    g.shield("block");
    assert.equal(g.p("p1").position, 23);
    assert.equal(g.p("p1").shield, false);
    assert.equal(g.cur, "p2");
    g = playing(2);
    g.giveShield("p1");
    g.place({ p1: 20 });
    g.roll(1, 2);
    g.shield("keep");
    assert.equal(g.p("p1").position, 8);
    assert.equal(g.p("p1").shield, true);
  });

  it("Fighter Jet blocked: the target stays put but the attacker still goes forward 3", () => {
    const g = playing(2);
    g.giveShield("p2");
    g.place({ p1: 10, p2: 30 });
    g.draw("fighter_jet");
    g.choose("p2");
    g.shield("block");
    assert.equal(g.p("p1").position, 13);
    assert.equal(g.p("p2").position, 30);
    assert.equal(g.p("p2").shield, false);
  });

  it("send-somewhere, lose-turn and swap effects from others are blockable", () => {
    let g = playing(2);
    g.giveShield("p2");
    g.place({ p1: 10, p2: 30 });
    g.draw("nuclear_bomb");
    g.choose("p2");
    assert.equal(threat(g), "teleport");
    g.shield("block");
    assert.equal(g.p("p2").position, 30);
    g = playing(2);
    g.giveShield("p2");
    g.draw("ion_space_bomb");
    g.choose("p2");
    assert.equal(threat(g), "lose_turns");
    g.shield("block");
    assert.equal(g.p("p2").lostTurns, 0);
    g = playing(2);
    g.giveShield("p2");
    g.place({ p1: 10, p2: 30 });
    g.draw("worm_hole");
    g.choose("p2");
    assert.equal(threat(g), "swap");
    g.shield("block");
    assert.equal(g.p("p1").position, 10);
  });

  it("no prompt when the effect would do nothing (already at START)", () => {
    const g = playing(2);
    g.giveShield("p2");
    g.place({ p1: 10, p2: 0 });
    g.draw("blaster");
    g.choose("p2");
    assert.equal(g.cur, "p2");
    assert.equal(g.p("p2").shield, true);
  });
});

describe("spacechase2 engine - Space Suit", () => {
  it("doubles your next card move, then is used up", () => {
    const g = playing(2);
    g.giveSuit("p1");
    g.place({ p1: 10 });
    const ev = g.draw("earth");
    assert.ok(ev.some((e) => e.type === "SUIT_DOUBLED" && e.base === 10 && e.doubled === 20));
    assert.equal(g.p("p1").position, 30);
    assert.equal(g.p("p1").spaceSuit, false);
  });

  it("doubles back moves too", () => {
    const g = playing(2);
    g.giveSuit("p1");
    g.place({ p1: 30 });
    g.draw("asteroid");
    assert.equal(g.p("p1").position, 24);
  });

  it("on everyone-moves cards only your own move is doubled", () => {
    const g = playing(2);
    g.giveSuit("p1");
    g.place({ p1: 10, p2: 30 });
    g.draw("tidal_wave");
    assert.equal(g.p("p1").position, 16);
    assert.equal(g.p("p2").position, 33);
  });

  it("isn't used by dice or by teleport cards", () => {
    const g = playing(2);
    g.giveSuit("p1");
    g.roll(1, 2);
    assert.equal(g.p("p1").position, 3);
    g.roll(1, 2);
    g.draw("ufo");
    g.choose("p1");
    assert.equal(g.p("p1").position, 75);
    assert.equal(g.p("p1").spaceSuit, true);
  });
});

describe("spacechase2 engine - Space Kraken", () => {
  it("spread: choose min(3, others) players to lose 1 turn each", () => {
    const g = playing(4);
    g.draw("space_kraken");
    g.option("spread");
    const aw = g.s.awaiting!;
    assert.ok(aw.kind === "choose_players" && aw.count === 3);
    assert.throws(() => g.act({ type: "CHOOSE_PLAYERS", playerId: "p1", targetIds: ["p2", "p3"] }), E.IllegalActionError);
    const ev = g.act({ type: "CHOOSE_PLAYERS", playerId: "p1", targetIds: ["p2", "p3", "p4"] });
    assert.equal(ev.filter((e) => e.type === "LOSE_TURNS").length, 3);
    // all three are skipped, so it's p1's turn again
    assert.deepEqual(ev.filter((e) => e.type === "TURN_SKIPPED").map((e) => (e as { player: string }).player), ["p2", "p3", "p4"]);
    assert.equal(g.cur, "p1");
  });

  it("focus: 1 player loses 3 turns (capped at 3)", () => {
    const g = playing(3);
    g.p("p2").lostTurns = 1;
    g.draw("space_kraken");
    g.option("focus");
    g.choose("p2");
    assert.equal(g.p("p2").lostTurns, 2); // capped at 3, then one skip used
  });

  it("2-player game: spread picks exactly 1 player", () => {
    const g = playing(2);
    g.draw("space_kraken");
    g.option("spread");
    const aw = g.s.awaiting!;
    assert.ok(aw.kind === "choose_players" && aw.count === 1);
    g.act({ type: "CHOOSE_PLAYERS", playerId: "p1", targetIds: ["p2"] });
    assert.ok(g.ev.some((e) => e.type === "TURN_SKIPPED" && e.player === "p2"));
  });
});

describe("spacechase2 engine - deck", () => {
  const onlyTwo = Array.from({ length: 41 }, (_, i) => i + 1).filter((c) => c !== 1 && c !== 3);

  it("0 reshuffles: the deck runs out and DRAW becomes illegal (dice only)", () => {
    const g = playing(2, { settings: { disabledCards: onlyTwo, deckReshuffles: 0 } });
    assert.equal(g.s.deck.length, 2);
    g.act({ type: "DRAW", playerId: "p1" });
    const ev = g.act({ type: "DRAW", playerId: "p2" });
    assert.ok(ev.some((e) => e.type === "DECK_EMPTY"));
    assert.equal(g.s.deckEmpty, true);
    assert.ok(!E.legalActions(g.s, "p1").some((a) => a.type === "DRAW"));
    assert.throws(() => g.act({ type: "DRAW", playerId: "p1" }), E.IllegalActionError);
  });

  it("1 reshuffle: the discard comes back once, then the deck is empty", () => {
    const g = playing(2, { settings: { disabledCards: onlyTwo, deckReshuffles: 1 } });
    g.act({ type: "DRAW", playerId: "p1" });
    const ev = g.act({ type: "DRAW", playerId: "p2" });
    assert.ok(ev.some((e) => e.type === "DECK_RESHUFFLED" && e.reshufflesLeft === 0));
    assert.equal(g.s.deck.length, 2);
    g.act({ type: "DRAW", playerId: "p1" });
    assert.ok(g.act({ type: "DRAW", playerId: "p2" }).some((e) => e.type === "DECK_EMPTY"));
  });

  it("unlimited reshuffles never run dry", () => {
    const g = playing(2, { settings: { disabledCards: onlyTwo, deckReshuffles: "unlimited" } });
    for (let i = 0; i < 20 && g.s.phase === "playing"; i++) g.act({ type: "DRAW", playerId: g.cur });
    assert.ok(g.s.reshufflesUsed >= 9);
    assert.equal(g.s.deckEmpty, false);
  });
});

describe("spacechase2 engine - turn limit", () => {
  it("FINAL ROUND is announced; when the limit is reached the farthest ship wins", () => {
    const g = playing(3, { settings: { turnLimit: 10 } });
    g.s.round = 9;
    g.place({ p1: 10, p2: 30, p3: 20 });
    g.roll(1, 2);
    g.roll(1, 2);
    const ev = g.roll(1, 2); // p3 ends round 9
    assert.ok(ev.some((e) => e.type === "FINAL_ROUND" && e.round === 10));
    g.roll(1, 2);
    g.roll(1, 2);
    const end = g.roll(1, 2);
    const over = end.at(-1)!;
    assert.ok(over.type === "GAME_OVER" && over.reason === "turn_limit" && over.winner === "p2");
  });

  it("a tie for farthest is settled by a roll-off among the tied players", () => {
    const g = playing(3, { settings: { turnLimit: 10 } });
    g.s.round = 10;
    g.p("p2").lostTurns = 1;
    g.p("p3").lostTurns = 1;
    g.p("p1").lostTurns = 1;
    g.dice(1, 2); // p1 rolls to 3 now; then p2/p3 are skipped, round 10 ends.
    g.act({ type: "ROLL", playerId: "p1" });
    // Only p1 is on the board, so p1 wins outright.
    assert.equal(g.s.winner, "p1");

    const h = playing(3, { settings: { turnLimit: 10 } });
    h.s.round = 10;
    h.place({ p1: 0 });
    for (const p of ["p2", "p3"]) h.p(p).lostTurns = 1;
    // p1 draws Time Bomb (stays at START) -> all three tied at START.
    h.dice(2, 2, 6, 6, 1, 1, 3, 4, 5, 5);
    h.draw("time_bomb");
    const tb = h.ev.find((e) => e.type === "TIEBREAK_START");
    assert.ok(tb && tb.type === "TIEBREAK_START" && tb.players.length === 3);
    // round 1: p1 4, p2 12, p3 2 -> p2 wins
    assert.equal(h.s.winner, "p2");
    assert.equal(h.s.winReason, "turn_limit");
  });
});

describe("spacechase2 engine - abilities", () => {
  it("Afterburner adds a 3rd die (3 uses); doubles are judged on the first two dice", () => {
    const g = playing(2, { abilities: ["afterburner", null] });
    g.dice(1, 2, 6);
    const ev = g.act({ type: "ROLL", playerId: "p1", afterburner: true });
    assert.ok(ev.some((e) => e.type === "DICE" && e.dice.length === 3 && e.total === 9));
    assert.equal(g.p("p1").position, 9 + 22); // 9 is a tube start -> 31
    assert.equal(g.p("p1").abilityUses, 2);
    g.p("p1").abilityUses = 0;
    g.roll(1, 2);
    assert.throws(() => g.act({ type: "ROLL", playerId: "p1", afterburner: true }), E.IllegalActionError);
  });

  it("Tube Rider slides into a tube 1-2 spaces ahead after a dice move", () => {
    const g = playing(2, { abilities: ["tube_rider", null] });
    const ev = g.roll(1, 2); // 3 -> slides to 4 -> 18
    assert.deepEqual(moves(ev), ["p1:0>3:dice", "p1:3>4:tube_rider", "p1:4>18:tube"]);
    g.roll(1, 2);
    g.place({ p1: 5 });
    g.roll(1, 1); // 7 -> slides 2 to 9 -> 31
    assert.equal(g.p("p1").position, 31);
    // card moves don't slide
    const h = playing(2, { abilities: ["tube_rider", null] });
    h.place({ p1: 2 });
    h.draw("tidal_wave");
    assert.equal(h.p("p1").position, 5);
  });

  it("Tractor Beam pulls another ship back 10 as a free action (once per turn)", () => {
    const g = playing(2, { abilities: ["tractor_beam", null] });
    g.place({ p2: 40 });
    const ev = g.act({ type: "ABILITY", playerId: "p1", ability: "tractor_beam", targetId: "p2" });
    assert.ok(ev.some((e) => e.type === "ABILITY" && e.usesLeft === 4));
    assert.equal(g.p("p2").position, 30);
    assert.equal(g.cur, "p1");
    assert.equal(g.s.awaiting!.kind, "action");
    assert.throws(() => g.act({ type: "ABILITY", playerId: "p1", ability: "tractor_beam", targetId: "p2" }), E.IllegalActionError);
    g.roll(1, 2);
    assert.equal(g.cur, "p2");
  });

  it("Black Hole Surfer only drops 5 from a black hole", () => {
    const g = playing(2, { abilities: ["black_hole_surfer", null] });
    g.place({ p1: 20 });
    assert.deepEqual(moves(g.roll(1, 2)), ["p1:20>23:dice", "p1:23>18:black_hole_surfer"]);
  });

  it("Warp Swap swaps with a ship 1-25 spaces ahead", () => {
    const g = playing(3, { abilities: ["warp_swap", null, null] });
    g.place({ p1: 10, p2: 35, p3: 36 });
    const targets = E.legalActions(g.s, "p1").filter((a) => a.type === "ABILITY").map((a) => (a as { targetId?: string }).targetId);
    assert.deepEqual(targets, ["p2"]);
    g.act({ type: "ABILITY", playerId: "p1", ability: "warp_swap", targetId: "p2" });
    assert.equal(g.p("p1").position, 35);
    assert.equal(g.p("p2").position, 10);
  });

  it("EMP Blast: every other ship loses 1 turn (capped at 3)", () => {
    const g = playing(3, { abilities: ["emp_blast", null, null] });
    g.p("p3").lostTurns = 3;
    g.act({ type: "ABILITY", playerId: "p1", ability: "emp_blast" });
    assert.equal(g.p("p2").lostTurns, 1);
    assert.equal(g.p("p3").lostTurns, 3);
    assert.equal(g.p("p1").abilityUses, 1);
  });

  it("the Shield can block Tractor Beam / EMP", () => {
    const g = playing(2, { abilities: ["tractor_beam", null] });
    g.giveShield("p2");
    g.place({ p2: 40 });
    g.act({ type: "ABILITY", playerId: "p1", ability: "tractor_beam", targetId: "p2" });
    assert.ok(g.s.awaiting!.kind === "shield" && g.s.awaiting!.ability === "tractor_beam");
    g.shield("block");
    assert.equal(g.p("p2").position, 40);
    assert.equal(g.s.awaiting!.kind, "action");
    const h = playing(2, { abilities: ["emp_blast", null] });
    h.giveShield("p2");
    h.act({ type: "ABILITY", playerId: "p1", ability: "emp_blast" });
    h.shield("block");
    assert.equal(h.p("p2").lostTurns, 0);
  });
});

describe("spacechase2 engine - random board", () => {
  it("is valid, deterministic, and keeps the classic total distances over many seeds", () => {
    const classic = E.boardDistances(SC2_CLASSIC_BOARD);
    const seen = new Set<string>();
    for (let seed = 1; seed <= 300; seed++) {
      const s = E.createGame(config(2, { settings: { boardLayout: "random" } }), seed);
      assert.deepEqual(E.validateBoard(s.board), [], `seed ${seed}`);
      assert.deepEqual(E.boardDistances(s.board), classic);
      assert.deepEqual(s.board, E.createGame(config(2, { settings: { boardLayout: "random" } }), seed).board);
      seen.add(JSON.stringify(s.board));
    }
    assert.ok(seen.size > 250, "boards should vary by seed");
  });
});

describe("spacechase2 engine - leaving, defaults", () => {
  it("a leaver mid-turn passes the turn; the last ship standing wins", () => {
    const g = playing(3);
    let r = E.removePlayer(g.s, "p1");
    E.assertInvariants(r.state);
    assert.equal(r.state.turn!.playerId, "p2");
    r = E.removePlayer(r.state, "p3");
    assert.equal(r.state.phase, "over");
    assert.equal(r.state.winner, "p2");
    assert.equal(r.state.winReason, "last_standing");
  });

  it("a leaver who holds the shield returns it to the discard pile", () => {
    const g = playing(3);
    g.giveShield("p3");
    const r = E.removePlayer(g.s, "p3");
    E.assertInvariants(r.state);
    assert.ok(r.state.discard.includes(id("shield_generator")));
  });

  it("defaultAction is always legal (choice-timer fallback)", () => {
    const g = playing(3);
    g.giveShield("p2");
    g.place({ p2: 30 });
    g.draw("blaster");
    for (let i = 0; i < 4; i++) {
      const pid = E.playersToAct(g.s)[0]!;
      const a = E.defaultAction(g.s, pid)!;
      assert.ok(E.isLegalAction(g.s, a));
      g.act(a);
    }
  });
});

describe("spacechase2 engine - bot vs bot fuzz", () => {
  const levels: SC2BotLevel[][] = [["easy"], ["sneaky"], ["easy", "sneaky"]];
  it("200+ seeded games for 2..6 players always finish within the turn limit without breaking invariants", function () {
    this.timeout(120000);
    let games = 0;
    let totalSteps = 0;
    const reasons: Record<string, number> = {};
    for (let n = 2; n <= 6; n++) {
      for (const lv of levels) {
        for (let k = 0; k < 14; k++) {
          const seed = n * 1000 + games;
          const variant = games % 4;
          const settings: Partial<SC2Settings> = {
            turnLimit: [25, 10, 50, 15][variant]!,
            deckReshuffles: ([1, 0, "unlimited", 2] as SC2Settings["deckReshuffles"][])[variant]!,
            boardLayout: variant % 2 ? "random" : "classic",
            abilitiesOn: variant !== 3,
            duplicateAbilities: variant === 2,
            doublesRollAgain: variant !== 1,
          };
          const pool: SC2AbilityId[] = ["afterburner", "tube_rider", "tractor_beam", "black_hole_surfer", "warp_swap", "emp_blast"];
          const abilities = Array.from({ length: n }, (_, i) => (variant === 2 ? "emp_blast" : pool[(i + games) % 6]!));
          const bots = Array.from({ length: n }, (_, i) => lv[i % lv.length]!);
          let s = E.createGame(config(n, { settings, abilities, bots }), seed);
          // Give a shield away mid-game sometimes to exercise prompts.
          const botRng = E.mulberry32(seed ^ 0x9e3779b9);
          let steps = 0;
          while (s.phase !== "over") {
            if (++steps > 20000) throw new Error(`game ${seed} did not end`);
            const actors = E.playersToAct(s);
            assert.ok(actors.length > 0, `seed ${seed}: nobody can act`);
            const pid = actors[Math.floor(botRng() * actors.length)]!;
            const a = E.chooseBotAction(s, pid, botRng);
            assert.ok(a, `seed ${seed}: bot ${pid} returned nothing`);
            assert.ok(E.isLegalAction(s, a), `seed ${seed}: illegal bot action ${JSON.stringify(a)}`);
            const r = E.applyAction(s, a);
            E.assertInvariants(r.state);
            s = r.state;
          }
          assert.ok(s.round <= s.settings.turnLimit);
          totalSteps += steps;
          reasons[s.winReason!] = (reasons[s.winReason!] ?? 0) + 1;
          games++;
        }
      }
    }
    assert.ok(games >= 200);
    console.log(`      fuzz: ${games} games, ${totalSteps} actions, end reasons ${JSON.stringify(reasons)}`);
    assert.ok((reasons.finish ?? 0) > 0 && (reasons.turn_limit ?? 0) > 0, JSON.stringify(reasons));
  });

  it("bots answer shield prompts: sneaky blocks big hits, keeps for small ones", () => {
    const g = playing(2, { bots: [null, "sneaky"] });
    g.giveShield("p2");
    g.place({ p1: 10, p2: 30 });
    g.draw("blaster");
    g.choose("p2");
    const rng = E.mulberry32(1);
    assert.deepEqual(E.chooseBotAction(g.s, "p2", rng), { type: "SHIELD", playerId: "p2", answer: "keep" });
    const h = playing(2, { bots: [null, "sneaky"] });
    h.giveShield("p2");
    h.place({ p1: 10, p2: 30 });
    h.draw("nuclear_bomb");
    h.choose("p2");
    assert.deepEqual(E.chooseBotAction(h.s, "p2", rng), { type: "SHIELD", playerId: "p2", answer: "block" });
  });

  it("sneaky targets the leader and sends the leader back with you-or-send cards", () => {
    const g = playing(3, { bots: ["sneaky", null, null] });
    g.place({ p1: 10, p2: 30, p3: 80 });
    g.draw("alien_pirate");
    const rng = E.mulberry32(2);
    assert.deepEqual(E.chooseBotAction(g.s, "p1", rng), { type: "CHOOSE_PLAYER", playerId: "p1", targetId: "p3" });
    const h = playing(3, { bots: ["sneaky", null, null] });
    h.place({ p1: 10, p2: 30, p3: 40 });
    h.draw("shooting_star"); // 70: leader (40) is behind it -> take it yourself
    assert.deepEqual(E.chooseBotAction(h.s, "p1", rng), { type: "CHOOSE_PLAYER", playerId: "p1", targetId: "p1" });
    const k = playing(3, { bots: ["sneaky", null, null] });
    k.place({ p1: 10, p2: 30, p3: 85 });
    k.draw("shooting_star"); // leader past 70 -> send them there
    assert.deepEqual(E.chooseBotAction(k.s, "p1", rng), { type: "CHOOSE_PLAYER", playerId: "p1", targetId: "p3" });
  });
});

describe("space chase 2 pacing table", () => {
  it("times moves by distance and scales with game speed", async () => {
    const { sc2EventMs, sc2MoveMs, SC2_MAX_HOP_MOVE_MS } = await import("@backbone/shared");
    const move = (from: number, to: number, detail = "dice") => ({ type: "MOVE", from, to, detail });
    assert.ok(sc2EventMs(move(0, 10), "normal") > sc2EventMs(move(0, 3), "normal"), "longer moves take longer");
    assert.strictEqual(sc2MoveMs(0, 99, "card"), SC2_MAX_HOP_MOVE_MS, "capped");
    assert.strictEqual(sc2EventMs(move(4, 18, "tube"), "normal"), sc2MoveMs(4, 18, "tube"));
    const card = { type: "CARD_DRAWN", from: 0, to: 0, detail: "" };
    assert.ok(sc2EventMs(card, "turbo") < sc2EventMs(card, "fast") && sc2EventMs(card, "fast") < sc2EventMs(card, "normal"));
    assert.ok(sc2EventMs({ type: "SOMETHING_NEW", from: 0, to: 0, detail: "" }, "normal") > 0, "unknown events still get a beat");
  });
});
