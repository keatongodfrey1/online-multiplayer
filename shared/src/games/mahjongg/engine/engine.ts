/**
 * The game itself. createGame() deals, act() applies one player's action. Everything
 * random comes from the seed, so the same seed and actions always give the same game.
 * The rules, with sources: design/mahjongg/RULES.md.
 */
import { getCard } from "./cards.js";
import { callIt } from "./card.js";
import { callOptions, whyNot, winningMatch } from "./legal.js";
import { closest, distance, isGoodExposure, openNeeds } from "./matcher.js";
import { keyFrom, rollInt, shuffleWith } from "./rng.js";
import { countTiles, fullSet, JOKER, type Tile, without } from "./tiles.js";
import {
  type Action, type ActResult, type Answer, type CallWindow, type Claim, ENGINE_VERSION, type Exposure, type GameEvent, type GameOptions, type GameState,
  type HandResult, PASSES, type Reason, type Seat, type Setup, type Turn, type Win,
} from "./types.js";
import { handLooksAlive, isAsked, nextAlive, rightOf, turnsAfter, viewOf } from "./view.js";

export const SEATS: readonly Seat[] = [0, 1, 2, 3];
/** What a wrong "your hand is dead" costs: twice the cheapest hand on the card. */
export function challengePoints(cardId: string): number {
  return 2 * Math.min(...getCard(cardId).hands.map((h) => h.points));
}

/**
 * A new match. `seed`: eight random 32-bit numbers at a real table (see rng.ts); one number is fine for tests. With `setup`, the first hand is
 * dealt exactly as prepared.
 */
export function createGame(names: readonly string[], seed: number | readonly number[], options: GameOptions, setup: Setup = {}): GameState {
  if (names.length !== 4) throw new Error("mah jongg needs 4 seats");
  const s: GameState = {
    version: ENGINE_VERSION,
    options: { ...options },
    random: { key: keyFrom(seed), used: 0 },
    phase: "CHARLESTON",
    hand: 0,
    east: 0,
    dice: [],
    wall: [],
    seats: names.map((name) => ({ name, rack: [], exposures: [], dead: false, score: 0, wins: 0, wrongChallenges: 0, passes: [] })),
    charleston: { step: 0, chosen: [null, null, null, null], votes: [null, null, null, null], secondStopped: false },
    discards: [],
    turn: newTurn(0, "DEAL"),
    window: null,
    ready: [false, false, false, false],
    startScores: [0, 0, 0, 0],
    result: null,
    history: [],
    events: [],
  };
  s.east = setup.east ?? rollForEast(s);
  deal(s, setup.tiles);
  return s;
}

const newTurn = (seat: Seat, via: Turn["via"], drawn: Tile = -1): Turn => ({ seat, via, drawn, gotJokers: 0, wasComplete: false, tookBack: false, undo: null });

const die = (s: GameState) => 1 + rollInt(s, 6);

function rollForEast(s: GameState): Seat {
  const rolls: number[][] = [];
  let still = [...SEATS];
  while (still.length > 1) {
    const row = SEATS.map((seat) => (still.includes(seat) ? die(s) + die(s) : 0));
    rolls.push(row);
    const best = Math.max(...row);
    still = still.filter((seat) => row[seat] === best);
  }
  s.events.push({ type: "ROLLED_FOR_EAST", rolls, east: still[0]! });
  return still[0]!;
}

function deal(s: GameState, tiles?: readonly Tile[]): void {
  if (tiles && [...tiles].sort((a, b) => a - b).join() !== fullSet().join()) throw new Error("a prepared deal needs exactly the 152 tiles of the set");
  s.hand++;
  s.dice = [die(s), die(s)];
  s.wall = tiles ? [...tiles].reverse() : shuffleWith(fullSet(), (n) => rollInt(s, n));
  const order = SEATS.map((i) => (s.east + i) % 4);
  for (const p of s.seats) Object.assign(p, { rack: [], exposures: [], dead: false, wrongChallenges: 0, passes: [] });
  const take = (seat: Seat, n: number) => s.seats[seat]!.rack.push(...s.wall.splice(-n).reverse());
  for (let round = 0; round < 3; round++) for (const seat of order) take(seat, 4);
  for (const seat of order) take(seat, 1);
  take(s.east, 1);
  for (const p of s.seats) p.rack.sort((a, b) => a - b);
  s.phase = "CHARLESTON";
  s.charleston = { step: 0, chosen: [null, null, null, null], votes: [null, null, null, null], secondStopped: false };
  s.discards = [];
  s.turn = newTurn(s.east, "DEAL");
  s.window = null;
  s.ready = [false, false, false, false];
  s.result = null;
  s.startScores = s.seats.map((p) => p.score);
  s.events.push({ type: "DEALT", hand: s.hand, east: s.east, dice: s.dice });
}

/** Whose answer the game is waiting for. Nobody's while a discard is ready to be settled. */
export function waitingFor(s: GameState): Seat[] {
  return SEATS.filter((seat) => isAsked(s, seat));
}

/** The one refusal that depends on what the player can't see. */
function refusal(s: GameState, seat: Seat, action: Action): Reason | null {
  const reason = whyNot(viewOf(s, seat), action);
  if (!reason && action.type === "CHALLENGE" && s.seats[seat]!.wrongChallenges >= 3) return { code: "TOO_LATE", text: "You've been wrong three times this hand. That's enough." };
  if (!reason && action.type === "UNCALL" && !s.turn.undo?.window) return { code: "TOO_LATE", text: "You can let go of a called tile once." };
  if (reason || action.type !== "TAKE_BACK") return reason;
  const mine = s.window ? s.turn : s.turn.undo?.turn;
  if (mine?.tookBack) return { code: "TOO_LATE", text: "You can take back a discard once in a turn." };
  const w = s.window;
  return !mine || (w && (w.drawNext || w.answers.some((a) => a && a.type !== "SKIP") || w.waits.some(Boolean))) ? { code: "TOO_LATE", text: "Too late: the others are already going on." } : null;
}

/** Apply an action to a copy of the state. The state you pass in never changes. */
export function act(s: GameState, seat: Seat, action: Action): ActResult {
  const reason = refusal(s, seat, action);
  if (reason) return { ok: false, reason };
  const next = structuredClone(s);
  apply(next, seat, action);
  return { ok: true, state: next };
}

/** The same, changing the state itself (for simulations). Returns the reason if it isn't allowed. */
export function actInPlace(s: GameState, seat: Seat, action: Action): Reason | null {
  const reason = refusal(s, seat, action);
  if (!reason) apply(s, seat, action);
  return reason;
}

function apply(s: GameState, seat: Seat, action: Action): void {
  s.events = [];
  const me = s.seats[seat]!;
  switch (action.type) {
    case "PASS":
      s.charleston.chosen[seat] = [...action.tiles];
      if (s.charleston.chosen.every((c) => c)) passTiles(s);
      return;
    case "VOTE":
      s.charleston.votes[seat] = action.again;
      return countVotes(s);
    case "COURTESY":
      s.charleston.chosen[seat] = [...action.tiles];
      if (s.charleston.chosen.every((c) => c)) courtesy(s);
      return;
    case "DISCARD":
      return discard(s, seat, action.tile);
    case "DRAW":
      if (s.phase === "DRAW") return draw(s);
      s.window!.drawNext = true;
      if (s.window!.asked.includes(seat)) s.window!.answers[seat] = { type: "SKIP" };
      return;
    case "WAIT": {
      const w = s.window!;
      w.waits[seat] = true;
      w.answers[seat] = null;
      if (!w.asked.includes(seat)) w.asked = SEATS.filter((x) => x === seat || w.asked.includes(x));
      if (nextAlive(s.seats, w.from) === seat) w.drawNext = false;
      s.events.push({ type: "WAITED", seat });
      return;
    }
    case "TAKE_BACK": {
      const { tile } = s.discards.pop()!;
      me.rack.push(tile);
      s.turn = { ...(s.window ? s.turn : s.turn.undo!.turn), tookBack: true, undo: null };
      s.window = null;
      s.phase = "TURN";
      s.events.push({ type: "TOOK_BACK", seat, tile });
      return;
    }
    case "UNCALL": {
      const { window, turn } = s.turn.undo!;
      const e = me.exposures.pop()!;
      me.rack.push(...e.tiles.slice(1));
      s.discards[s.discards.length - 1]!.calledBy = -1;
      // As if they had said no from the start: whoever else wanted it still may.
      s.window = { ...window!, answers: window!.answers.map((a, i) => (i === seat ? { type: "SKIP" } : a)), undone: true };
      s.turn = { ...turn, undo: null };
      s.phase = "CALL";
      s.events.push({ type: "UNCALLED", seat, from: window!.from, tile: window!.tile, exposure: me.exposures.length });
      return;
    }
    case "CALL":
    case "SKIP":
      s.window!.answers[seat] = action.type === "CALL" ? { type: "CALL", tiles: [...action.tiles] } : { type: "SKIP" };
      return;
    case "MAHJONGG":
      if (s.phase === "CALL") {
        s.window!.answers[seat] = { ...action };
        return;
      }
      if (declare(s, seat, action)) return;
      if (!s.result) nextTurn(s, seat);
      return;
    case "CHANGE": {
      const e = me.exposures[me.exposures.length - 1]!;
      me.rack = without([...me.rack, ...e.tiles.slice(1)], action.tiles)!;
      e.tiles = [e.tile, ...action.tiles];
      s.turn.wasComplete ||= s.turn.gotJokers === 0 && winningMatch(viewOf(s, seat)) !== null;
      s.events.push({ type: "CHANGED", seat, tiles: [...e.tiles], exposure: me.exposures.length - 1 });
      return;
    }
    case "EXCHANGE": {
      const e = s.seats[action.seat]!.exposures[action.exposure]!;
      e.tiles[e.tiles.lastIndexOf(JOKER)] = action.tile;
      me.rack = [...without(me.rack, [action.tile])!, JOKER];
      s.turn.gotJokers++;
      s.events.push({ type: "EXCHANGED", seat, owner: action.seat, exposure: action.exposure, tile: action.tile });
      return;
    }
    case "CHALLENGE":
      return challenge(s, seat, action.seat);
    case "READY":
      s.ready[seat] = true;
      if (s.ready.every(Boolean)) nextHand(s);
      return;
  }
}

// ---- the Charleston ---------------------------------------------------------

function passTiles(s: GameState): void {
  const { step } = s.charleston;
  const chosen = s.charleston.chosen as Tile[][];
  const direction = PASSES[step]!;
  const jump = direction === "right" ? 1 : direction === "across" ? 2 : 3;
  // If nobody passes three of their own, the blind tiles they all owe each other cancel out.
  const flow = Math.max(...chosen.map((c) => c.length));
  const racks = SEATS.map((seat) => without(s.seats[seat]!.rack, chosen[seat]!)!);
  const sent: Tile[][] = chosen.map((c) => [...c]);
  const kept: Tile[][] = [[], [], [], []];
  const done = [false, false, false, false];
  // Follow the tiles round from a player who passes only their own.
  for (const first of SEATS.filter((seat) => chosen[seat]!.length === flow)) {
    let from = first;
    do {
      const to = (from + jump) % 4;
      if (done[to]) break;
      done[to] = true;
      const arriving = [...sent[from]!];
      if (to !== first) {
        while (sent[to]!.length < flow) sent[to]!.push(...arriving.splice(rollInt(s, arriving.length), 1));
      }
      kept[to] = arriving;
      from = to;
    } while (from !== first);
  }
  for (const seat of SEATS) {
    const p = s.seats[seat]!;
    p.rack = [...racks[seat]!, ...kept[seat]!];
    p.passes.push({ step, to: (seat + jump) % 4, from: (seat - jump + 4) % 4, gave: [...chosen[seat]!], got: [...kept[seat]!] });
  }
  s.events.push({ type: "PASSED", step, direction, count: flow });
  s.charleston.chosen = [null, null, null, null];
  if (step === 2) s.phase = "VOTE";
  else if (step === 5 && !flow) startPlay(s); // nobody has a tile to spare: no courtesy pass either
  else if (step === 5) s.phase = "COURTESY";
  else s.charleston.step++;
}

function countVotes(s: GameState): void {
  const { votes } = s.charleston;
  const stoppedBy = SEATS.filter((seat) => votes[seat] === false);
  if (stoppedBy.length) {
    s.phase = "COURTESY";
    s.charleston.secondStopped = true;
  } else if (votes.every((v) => v)) {
    s.phase = "CHARLESTON";
    s.charleston.step = 3;
  } else return;
  s.events.push({ type: "VOTED", again: !stoppedBy.length, stoppedBy });
}

function courtesy(s: GameState): void {
  const chosen = s.charleston.chosen as Tile[][];
  for (const a of [0, 1]) {
    const b = a + 2;
    const count = Math.min(chosen[a]!.length, chosen[b]!.length);
    const gives = [a, b].map((seat) => chosen[seat]!.slice(0, count));
    [a, b].forEach((seat, i) => {
      const p = s.seats[seat]!;
      p.rack = [...without(p.rack, gives[i]!)!, ...gives[1 - i]!];
      if (count) p.passes.push({ step: 6, to: i ? a : b, from: i ? a : b, gave: gives[i]!, got: [...gives[1 - i]!] });
    });
    s.events.push({ type: "COURTESY", a, b, count });
  }
  s.charleston.chosen = [null, null, null, null];
  startPlay(s);
}

/** East begins by discarding, without drawing. */
function startPlay(s: GameState): void {
  s.phase = "TURN";
  s.turn = newTurn(s.east, "DEAL");
}

// ---- turns and calls ----------------------------------------------------------

/** It's the turn of the next living player to the right of `after`; an empty wall ends the hand. */
function nextTurn(s: GameState, after: Seat): void {
  const eager = s.window?.drawNext === true && s.window.from === after;
  s.window = null;
  if (!s.wall.length) return endHand(s, { kind: "WALL", win: null, alive: -1, mistakeBy: -1, paid: [0, 0, 0, 0] });
  s.phase = "DRAW";
  const { undo: _, ...before } = s.turn;
  s.turn = newTurn(nextAlive(s.seats, after), "DRAW");
  if (s.options.safetyNet && before.seat === after) s.turn.undo = { window: null, turn: before };
  if (eager) draw(s);
}

function draw(s: GameState): void {
  const { seat } = s.turn;
  const tile = s.wall.pop()!;
  s.seats[seat]!.rack.push(tile);
  s.phase = "TURN";
  s.turn = newTurn(seat, "DRAW", tile);
  s.events.push({ type: "DREW", seat });
}

function discard(s: GameState, seat: Seat, tile: Tile): void {
  const p = s.seats[seat]!;
  p.rack = without(p.rack, [tile])!;
  s.discards.push({ seat, tile, calledBy: -1 });
  s.events.push({ type: "DISCARDED", seat, tile });
  if (tile === JOKER) return nextTurn(s, seat);
  s.phase = "CALL";
  s.window = { from: seat, tile, asked: [], answers: [null, null, null, null], waits: [false, false, false, false], drawNext: false, undone: false };
  s.window.asked = SEATS.filter((other) => {
    if (other === seat || s.seats[other]!.dead) return false;
    if (!s.options.safetyNet) return true; // anyone may get it wrong
    const view = viewOf(s, other);
    return winningMatch(view) !== null || callOptions(view).length > 0;
  });
}

/** Lower is stronger: mah jongg before exposures, then whose turn comes first. */
const rank = (from: Seat, seat: Seat, type: Answer["type"]) => turnsAfter(from, seat) + (type === "MAHJONGG" ? 0 : 10);

/** Everyone who claims the discard, strongest first. */
function claimsOn(w: CallWindow) {
  return w.asked
    .flatMap((seat) => {
      const a = w.answers[seat];
      return a && a.type !== "SKIP" ? [{ seat, a, rank: rank(w.from, seat, a.type) }] : [];
    })
    .sort((x, y) => x.rank - y.rank);
}

/**
 * Is it decided who gets the discard, whatever the missing answers are? True at once when
 * nobody could use it. Then call settle(). Whoever runs the game may wait a moment first,
 * and should wait equally long every time: a pause that is only there when somebody can
 * use the tile would give that away. Until then everybody may still change their answer.
 */
export function canSettle(s: GameState): boolean {
  const w = s.window;
  if (!w) return false;
  const best = claimsOn(w)[0];
  return w.asked.every((seat) => {
    if (w.answers[seat]) return true;
    // Strict tables: a false mah jongg passes the tile on, so everybody's answer counts.
    if (!best || !s.options.safetyNet) return false;
    const mayWin = winningMatch(viewOf(s, seat)) !== null;
    return rank(w.from, seat, mayWin ? "MAHJONGG" : "CALL") > best.rank;
  });
}

/** Give the discard to whoever has the best right to it, or let the next player draw. */
export function settle(s: GameState): GameState {
  const next = structuredClone(s);
  settleInPlace(next);
  return next;
}

/** The order the answers came in never matters. */
export function settleInPlace(s: GameState): void {
  if (!canSettle(s)) throw new Error("the discard isn't decided yet");
  s.events = [];
  const w = s.window!;
  const claims = claimsOn(w);
  const outranked = (by: Seat) => {
    for (const c of claims) {
      if (c.seat === by || s.seats[c.seat]!.dead) continue;
      const why = c.a.type === "CALL" && claims.find((x) => x.seat === by)!.a.type === "MAHJONGG" ? "MAHJONGG" : "NEXT_IN_TURN";
      s.events.push({ type: "OUTRANKED", seat: c.seat, by, why });
    }
  };
  let last = w.from;
  for (const c of claims) {
    if (c.a.type !== "MAHJONGG") break;
    if (declare(s, c.seat, c.a)) return outranked(c.seat);
    if (s.result) return; // that mistake ended the hand
    last = c.seat;
  }
  const call = last === w.from ? claims[0] : undefined; // after a false mah jongg it can't be taken for an exposure
  if (!call || call.a.type !== "CALL") return nextTurn(s, last);
  const p = s.seats[call.seat]!;
  p.rack = without(p.rack, call.a.tiles)!;
  p.exposures.push({ tile: w.tile, tiles: [w.tile, ...call.a.tiles], from: w.from });
  s.discards[s.discards.length - 1]!.calledBy = call.seat;
  s.window = null;
  s.phase = "TURN";
  const { undo: _, ...before } = s.turn;
  s.turn = newTurn(call.seat, "CALL");
  if (s.options.safetyNet && !w.undone) s.turn.undo = { window: w, turn: before };
  s.turn.wasComplete = winningMatch(viewOf(s, call.seat)) !== null;
  const exposure = p.exposures.length - 1;
  s.events.push({ type: "CALLED", seat: call.seat, from: w.from, tile: w.tile, tiles: [...p.exposures[exposure]!.tiles], exposure });
  outranked(call.seat);
}

// ---- winning and dying ---------------------------------------------------------

/** Say mah jongg. True if it is; if not, the hand is dead (only strict tables get here). */
function declare(s: GameState, seat: Seat, claim: Claim): boolean {
  const view = viewOf(s, seat);
  const match = winningMatch(view, claim.handId);
  const p = s.seats[seat]!;
  const w = s.window;
  if (!match) {
    s.events.push({ type: "FALSE_MAHJONGG", seat, tiles: [...p.rack] });
    kill(s, seat, seat, "FALSE_MAHJONGG");
    return false;
  }
  // A joker exchange makes it self-picked, unless the called tile had completed the hand already.
  const byExchange = !w && s.turn.gotJokers > 0 && !s.turn.wasComplete;
  const called = !w && s.turn.via === "CALL" && !byExchange ? p.exposures[p.exposures.length - 1]! : null;
  const from = w ? w.from : called ? called.from : -1;
  if (w) {
    p.rack.push(w.tile);
    s.discards[s.discards.length - 1]!.calledBy = seat;
  }
  const clean = !match.hand.noJokers && match.groups.every((g) => !g.jokers);
  const win: Win = {
    seat,
    handId: match.hand.id,
    handName: callIt(match.hand),
    groups: match.groups,
    points: match.hand.points,
    selfPicked: from < 0,
    byExchange,
    jokerless: clean && (s.options.safetyNet || claim.jokerless === true),
    forgotJokerless: clean && !s.options.safetyNet && claim.jokerless !== true,
    from,
    tile: w ? w.tile : called ? called.tile : byExchange ? JOKER : s.turn.drawn,
  };
  p.wins++;
  endHand(s, { kind: "WIN", win, alive: -1, mistakeBy: -1, paid: payments(win) });
  return true;
}

/** Who pays what: see RULES.md, section 9. */
export function payments(win: Pick<Win, "seat" | "points" | "from" | "jokerless">): number[] {
  const paid = SEATS.map((seat) => (seat === win.seat ? 0 : -win.points * (win.from < 0 || seat === win.from ? 2 : 1) * (win.jokerless ? 2 : 1)));
  paid[win.seat] = -paid.reduce((a, b) => a + b, 0);
  return paid.map((n) => n || 0);
}

function kill(s: GameState, seat: Seat, by: Seat, why: Extract<GameEvent, { type: "DIED" }>["why"]): void {
  const p = s.seats[seat]!;
  const card = getCard(s.options.cardId);
  // Only what was wrong goes back into the rack. Exposures that were right stay up, with their jokers.
  const right: Exposure[] = [];
  for (const e of p.exposures) {
    if (openNeeds(card, [...right, e]).length) right.push(e);
    else p.rack.push(...e.tiles);
  }
  p.exposures = right;
  p.dead = true;
  s.events.push({ type: "DIED", seat, by, why });
  const alive = SEATS.filter((x) => !s.seats[x]!.dead);
  if (alive.length > 1) return;
  // One live hand left. After a false mah jongg they get double the hand it was nearest to; else nothing.
  const paid = [0, 0, 0, 0];
  if (why === "FALSE_MAHJONGG") {
    const counts = countTiles(p.rack);
    const needs = openNeeds(card, p.exposures);
    const near = closest(needs, counts);
    const points = Math.min(...needs.filter((n) => distance(n, counts) === near).map((n) => n.hand.points));
    paid[seat] = -2 * points;
    paid[alive[0]!] = 2 * points;
  }
  endHand(s, { kind: "LAST_ALIVE", win: null, alive: alive[0]!, mistakeBy: seat, paid });
}

function challenge(s: GameState, by: Seat, target: Seat): void {
  if (handLooksAlive(viewOf(s, by), target)) {
    const points = challengePoints(s.options.cardId);
    s.seats[by]!.wrongChallenges++;
    s.seats[by]!.score -= points;
    s.seats[target]!.score += points;
    s.events.push({ type: "BAD_CHALLENGE", seat: by, target, points });
    return;
  }
  kill(s, target, by, s.seats[target]!.exposures.every(isGoodExposure) ? "IMPOSSIBLE" : "BAD_EXPOSURE");
  if (s.result) return;
  if ((s.phase === "TURN" || s.phase === "DRAW") && s.turn.seat === target) nextTurn(s, target);
  else if (s.phase === "CALL") {
    const w = s.window!;
    w.asked = w.asked.filter((x) => x !== target);
    if (w.drawNext && nextAlive([...s.seats.map((p, x) => ({ dead: p.dead && x !== target }))], w.from) === target) w.drawNext = false;
    w.answers[target] = null;
  }
}

// ---- the end of a hand and of the match -------------------------------------------

function endHand(s: GameState, result: HandResult): void {
  s.window = null;
  s.phase = "HAND_OVER";
  s.result = result;
  s.seats.forEach((p, i) => (p.score += result.paid[i]!));
  s.history.push({
    east: s.east,
    kind: result.kind,
    winner: result.win?.seat ?? -1,
    handId: result.win?.handId ?? "",
    handName: result.win?.handName ?? "",
    paid: s.seats.map((p, i) => p.score - s.startScores[i]!),
  });
  s.events.push({ type: "HAND_OVER", result });
}

function nextHand(s: GameState): void {
  if (s.hand >= s.options.hands) {
    s.phase = "MATCH_OVER";
    s.events.push({ type: "MATCH_OVER", winners: winners(s) });
    return;
  }
  s.east = rightOf(s.east); // always, whoever won
  deal(s);
}

/** Most points; then most mah jonggs; then they share it. */
export function winners(s: Pick<GameState, "seats">): Seat[] {
  const order = [...SEATS].sort((a, b) => s.seats[b]!.score - s.seats[a]!.score || s.seats[b]!.wins - s.seats[a]!.wins);
  const top = s.seats[order[0]!]!;
  return order.filter((x) => s.seats[x]!.score === top.score && s.seats[x]!.wins === top.wins).sort();
}

