// Game setup: build the initial GameState (decks, players, opening turn).

import { fighterUses, WF_STACK_IDS } from "../constants.js";
import { buildEventCards, buildMainDeck, buildStacks, ENGINE_VERSION, EVENT_KINDS, EVENT_TOTAL, mainDeckSize } from "./data.js";
import { beginPlay } from "./engine.js";
import { takeMysteryGear, takeOfKind } from "./deck.js";
import { shuffleInPlace } from "./rng.js";
import {
  DEFAULT_OPTIONS,
  FighterKind,
  GameOptions,
  GameState,
  PlayerState,
  SplashCard,
} from "./types.js";

export function createGame(
  playerCount: number,
  seed: number,
  options?: Partial<GameOptions>,
  /** Real player nicknames by seat (for log readability). Falls back to "Player N".
   *  Passed in here so names exist before the opening draw can log an Event. */
  names?: string[],
  /** Chosen fighter by seat; leave out to play without fighters. */
  fighters?: (FighterKind | null)[],
): GameState {
  if (playerCount < 2 || playerCount > 5) throw new Error("playerCount must be 2..5");
  const opts: GameOptions = { ...DEFAULT_OPTIONS, ...(options ?? {}) };
  if (opts.splashHit + opts.splashMiss < 1) throw new Error("splash pile must have >= 1 card");
  if (opts.startingLives < 1) throw new Error("startingLives must be >= 1");
  if (opts.eventDensity < 0 || opts.eventDensity > EVENT_TOTAL) throw new Error(`eventDensity must be 0..${EVENT_TOTAL}`);
  if (opts.mainHit < 0 || opts.mainMiss < 0) throw new Error("mainHit/mainMiss must be >= 0");
  if (opts.stormDraw < 0 || opts.stormThrows < 0 || opts.maxReactions < 0) throw new Error("storm/maxReactions must be >= 0");

  const players: PlayerState[] = [];
  for (let i = 0; i < playerCount; i++) {
    players.push({
      seat: i,
      name: names?.[i]?.trim() || `Player ${i + 1}`,
      lives: opts.startingLives,
      hand: [],
      out: false,
      stormCloud: false,
      statuses: { freezeOut: false, noShop: false, sureShot: false, cannonball: false, quickHands: false },
      stormHits: 0,
      comebackUsed: false,
      fighter: fighters?.[i] ?? null,
      fighterUses: fighters?.[i] ? fighterUses(fighters[i]!, playerCount) : 0,
    });
  }

  const splashPile: SplashCard[] = [
    ...Array.from<SplashCard>({ length: opts.splashHit }).fill("hit"),
    ...Array.from<SplashCard>({ length: opts.splashMiss }).fill("miss"),
  ];

  const s: GameState = {
    engineVersion: ENGINE_VERSION,
    seed,
    rngState: seed >>> 0,
    options: opts,
    mainIdMax: mainDeckSize(opts.mainHit, opts.mainMiss),
    players,
    mainDeck: buildMainDeck(opts.mainHit, opts.mainMiss),
    mainDiscard: [],
    usedPile: [],
    stacks: buildStacks(playerCount),
    splashPile,
    splashDiscard: [],
    phase: "playing",
    turnSeat: 0,
    supportUsed: false,
    shopped: false,
    fighterMoved: false,
    rolls: players.map(() => []),
    stormThrowsUsed: 0,
    pending: null,
    pendingFlip: null,
    awaiting: { seats: [0], kind: "MOVE" },
    turnCount: 0,
    over: false,
    winner: null,
    endReason: null,
    log: [],
    lastSplash: null,
    finalBlow: null,
    reveals: [],
    events: [],
  };

  // Deal from the still-event-free deck, so a starting hand can never hold an Event.
  // Everyone gets a Balloon and a Dodge, so nobody starts unable to attack or defend.
  // beginPlay gives everyone but the first player 1 more.
  shuffleInPlace(s.mainDeck, s);
  for (const id of WF_STACK_IDS) shuffleInPlace(s.stacks[id], s);
  for (const p of s.players) {
    for (const kind of ["balloon", "miss"] as const) {
      const card = p.hand.length < opts.startingHand ? takeOfKind(s, kind) : null;
      if (card) p.hand.push(card);
    }
    while (p.hand.length < opts.startingHand && s.mainDeck.length > 0) p.hand.push(s.mainDeck.pop()!);
  }
  for (let i = 0; i < opts.startingGear; i++) {
    for (const p of s.players) {
      const gear = takeMysteryGear(s);
      if (gear) p.hand.push(gear);
    }
  }

  // Seed a random subset of the 19 Events (D3): shuffle the roster, take the
  // first `eventDensity`, and mix those event cards into the main deck.
  if (opts.eventDensity > 0) {
    const roster = [...EVENT_KINDS];
    shuffleInPlace(roster, s);
    s.mainDeck.push(...buildEventCards(roster.slice(0, opts.eventDensity)));
  }
  shuffleInPlace(s.mainDeck, s);
  shuffleInPlace(s.splashPile, s);
  if (opts.openingRoll) s.awaiting = { seats: players.map((p) => p.seat), kind: "ROLL" };
  else beginPlay(s, 0);
  return s;
}
