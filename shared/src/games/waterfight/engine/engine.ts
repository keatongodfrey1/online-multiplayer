// Pure, deterministic Water Fight rules engine (the full ruleset: turn flow,
// draws + Events, shop, Support/Mischief, big attacks + modifiers, reactions,
// Storm Cloud, Sudden-Death). All functions are pure: clone-then-mutate, no I/O,
// no wall clock, no Math.random (the RNG state lives in GameState). The attack
// ladder lives in attack.ts; this module owns the turn flow, draws, damage/soak/
// win, and the legal-move surface that policies (bots/fuzz) read.

import { advanceLadder, bigStats, currentTarget, openAttack, openTarget } from "./attack.js";
import { CARD_INFO, COIN_VALUES, EVENT_NAMES, FIGHTERS, WF_FACE_UP, WF_STACK_IDS } from "../constants.js";
import { DRAW_PER_TURN, FLASH_FLOOD_BLOCK, FLASH_FLOOD_DAMAGE } from "./data.js";
import { discardCard, drawMainCard, flipSplash, takeOfKind, takeMysteryGear } from "./deck.js";
import { rand } from "./rng.js";
import {
  ApplyResult,
  AttackKind,
  Awaiting,
  BigKind,
  Card,
  CardKind,
  EventKind,
  GameEvent,
  GameState,
  Move,
  PendingAction,
  PendingFlip,
  PlayerState,
  Resolution,
  Spread,
  StackId,
  SupportKind,
} from "./types.js";

const STACK_IDS: readonly StackId[] = WF_STACK_IDS;

/** Log-friendly player name for a seat index — falls back to "seat N" if a name
 *  was never set. The room populates real nicknames before any action is logged. */
function who(s: GameState, i: number): string {
  return s.players[i]?.name?.trim() || `seat ${i}`;
}

/** Keep the in-memory log bounded so structuredClone (per reduce) and the save
 *  blob don't grow with game length. Only the last ~80 are ever synced. */
const ENGINE_LOG_CAP = 200;

function clone<T>(x: T): T {
  return structuredClone(x);
}

/** Trim the log to the last ENGINE_LOG_CAP lines (called once per reduce). */
function trimLog(s: GameState): void {
  if (s.log.length > ENGINE_LOG_CAP) s.log.splice(0, s.log.length - ENGINE_LOG_CAP);
}

/** Support cards whose effect is implemented. Only these are offered by
 *  legalMoves, so a bot/fuzz never plays an unimplemented one. */
const SUPPORT_IMPLEMENTED: SupportKind[] = [
  "firstaid", "backpack", "hiddenstash", "goggles",
  "needle", "pickpocket", "sabotage", "cardswap", "freezeout", "lemonadespill", "sneakypeek", "switcheroo",
];
/** Supports that require an opponent target. */
const TARGETED_SUPPORTS = new Set<SupportKind>([
  "needle", "pickpocket", "sabotage", "cardswap", "freezeout", "lemonadespill", "sneakypeek", "switcheroo",
]);

export function livingSeats(s: GameState): number[] {
  return s.players.filter((p) => !p.out).map((p) => p.seat);
}

function handHas(p: PlayerState, kind: CardKind): boolean {
  return p.hand.some((c) => c.kind === kind);
}

/** What a card sells for (0 = the shop won't take it). */
export function coinValue(kind: CardKind): number {
  return (COIN_VALUES as Partial<Record<CardKind, number>>)[kind] ?? 0;
}

/** Every face-up shop card, next one up first within each stall. PUBLIC. */
export function faceUpCards(s: GameState): Card[] {
  return STACK_IDS.flatMap((st) => s.stacks[st].slice(-WF_FACE_UP).reverse());
}

/** Take a face-up card off its stall (the next card down turns face up). */
function takeFaceUp(s: GameState, id: number): Card {
  for (const st of STACK_IDS) {
    const i = s.stacks[st].findIndex((c) => c.id === id);
    if (i >= 0 && i >= s.stacks[st].length - WF_FACE_UP) return s.stacks[st].splice(i, 1)[0]!;
  }
  throw new Error(`card ${id} is not face up in the shop`);
}

/** The cheapest sale (Treasure, then Balloons, then the Wild) reaching `cost` coins;
 *  null if unaffordable. Used to offer SHOP moves; a player may sell any mix. */
export function minimalSell(p: PlayerState, cost: number): number[] | null {
  const ids: number[] = [];
  let coins = 0;
  for (const kind of ["treasure", "balloon", "wild"] as const) {
    for (const c of p.hand) {
      if (coins >= cost) break;
      if (c.kind !== kind) continue;
      ids.push(c.id);
      coins += COIN_VALUES[kind];
    }
  }
  return coins >= cost ? ids : null;
}

function actingSeat(s: GameState): number {
  return s.awaiting.seats[0] ?? -1;
}

// ---- turn flow --------------------------------------------------------------

/** Draw `n` cards from the main deck into a seat's hand. A drawn Event resolves
 *  immediately and counts as one of the draws (no replacement — D3/E5); drawing
 *  stops early if an Event ends the game or soaks the drawer. */
function drawCards(s: GameState, seat: number, n: number): void {
  const p = s.players[seat]!;
  for (let i = 0; i < n; i++) {
    if (s.over || p.out) return;
    const card = drawMainCard(s);
    if (!card) return;
    if (card.kind === "event") {
      discardCard(s, card); // resolved Events go to the main discard (reshuffle back — D3)
      resolveEvent(s, seat, card.event!);
      continue;
    }
    p.hand.push(card);
  }
}

/** Draw `n` cards and show the drawer (only them) what they got. */
function drawAndTell(s: GameState, seat: number, n: number): void {
  const p = s.players[seat]!;
  const before = new Set(p.hand.map((c) => c.id));
  drawCards(s, seat, n);
  recordPrivate(s, seat, "drew", p.hand.filter((c) => !before.has(c.id)));
}

/** Push a PUBLIC moment onto the per-reduce event stream. The room appends it to the
 *  synced stream with a seq → a transient toast on every client. `text` MUST be generic
 *  (names ok, never a card identity) — the stream is public to all. */
function emit(
  s: GameState,
  kind: string,
  seat: number,
  target: number,
  amount: number,
  text: string,
  detailKind = "", // the SPECIFIC public card/event/defense kind, when one drove this event
): void {
  s.events.push({ kind, seat, target, amount, text, detailKind });
}

/** Forward the SPECIFIC cards a one-directional effect removed from / added to `seat`'s
 *  hand to that owner ONLY (via the private reveal channel; never public/synced). Never
 *  used for 2-way swaps (cardSwap/switcheroo) — the diff there is ambiguous. */
function recordPrivate(s: GameState, seat: number, kind: "lost" | "drew", cards: Card[]): void {
  if (cards.length === 0) return;
  s.reveals.push({ seat, kind, cards: cards.map((c) => ({ ...c })) });
}

/** Apply `dmg` to one seat, with the automatic Lifeguard save (E10) and soak. */
function damageSeat(s: GameState, seat: number, dmg: number): void {
  const t = s.players[seat]!;
  if (t.out) return;
  t.lives = Math.max(0, t.lives - dmg);
  s.log.push(`${who(s, seat)} -${dmg} -> ${t.lives} lives`);
  if (t.lives <= 0) {
    if (handHas(t, "lifeguard")) {
      spendKind(s, seat, "lifeguard");
      t.lives = 1;
      s.log.push(`${who(s, seat)} saved by Lifeguard (-> 1 life)`);
      emit(s, "save", seat, -1, 0, `🛟 ${who(s, seat)} saved by Lifeguard!`);
    } else {
      t.out = true;
      if (s.phase !== "sudden-death") {
        t.stormCloud = true; // soft elimination (D5): keeps playing from the sideline
        s.log.push(`${who(s, seat)} SOAKED -> Storm Cloud`);
        emit(s, "soak", seat, -1, 0, `⛈️ ${who(s, seat)} soaked → Storm Cloud`);
      } else {
        s.log.push(`${who(s, seat)} SOAKED (out)`); // Sudden-Death: fully removed
        emit(s, "soak", seat, -1, 0, `💀 ${who(s, seat)} soaked!`);
      }
    }
  } else {
    emit(s, "damage", seat, -1, dmg, `${who(s, seat)} −${dmg} ❤️`); // non-lethal only
  }
}

/** Damage a seat and, IF this hit eliminates them (false->true `out` transition,
 *  so a Lifeguard save or non-fatal hit records nothing), capture the soak as the
 *  game's `finalBlow` for the victory reveal. `means` is the specific finishing kind
 *  (attack kind or damaging EventKind); `attacker` is null for an Event kill. */
function damageAndRecord(
  s: GameState,
  victim: number,
  dmg: number,
  attacker: number | null,
  means: string,
): void {
  const wasOut = s.players[victim]!.out;
  damageSeat(s, victim, dmg);
  if (!wasOut && s.players[victim]!.out) s.finalBlow = { attacker, victim, means };
}

/** Heal one seat by 1, capped at starting lives (E8). */
function healSeat(s: GameState, seat: number): void {
  const t = s.players[seat]!;
  if (t.out) return;
  const before = t.lives;
  t.lives = Math.min(s.options.startingLives, t.lives + 1);
  if (t.lives > before) emit(s, "heal", seat, -1, 1, `${who(s, seat)} +1 ❤️`);
}

/** Move `n` cards of a kind from the main deck/discard into a seat's hand. */
function gain(s: GameState, seat: number, kind: CardKind, n: number): void {
  const p = s.players[seat]!;
  const gained: Card[] = [];
  for (let i = 0; i < n; i++) {
    const c = takeOfKind(s, kind);
    if (!c) break;
    p.hand.push(c);
    gained.push(c);
  }
  recordPrivate(s, seat, "drew", gained); // specifics to the gainer only (count is public)
}

/** Table-wide damage. Suppressed entirely in Sudden-Death (E9). Otherwise, if a
 *  single source would soak EVERY living player at once, it triggers Sudden-Death
 *  and clamps each finalist to 1 life instead of wiping the table. */
function applyTableDamage(s: GameState, dmg: number, event: EventKind): void {
  if (s.phase === "sudden-death") return; // E9: multi-target/table damage deals nothing
  const living = livingSeats(s);
  const wouldSoak = living.filter((seat) => !handHas(s.players[seat]!, "lifeguard") && s.players[seat]!.lives <= dmg);
  if (living.length > 1 && wouldSoak.length === living.length) {
    enterSuddenDeath(s, living);
    return;
  }
  // attacker=null: a table Event has no thrower (the reveal renders it impersonally).
  for (const seat of living) damageAndRecord(s, seat, dmg, null, event);
}

/** Enter Sudden-Death (E9): clamp the tied finalists to 1 life. From here only
 *  single-target soaks happen, so the game ends with exactly one winner. */
function enterSuddenDeath(s: GameState, finalists: number[]): void {
  s.phase = "sudden-death";
  for (const seat of finalists) s.players[seat]!.lives = 1;
  s.log.push(`SUDDEN-DEATH: ${finalists.length} finalists clamped to 1 life`);
  emit(s, "suddendeath", -1, -1, finalists.length, `⚡ SUDDEN-DEATH! Single-target hits only.`);
}

/** End the game if <= 1 living remains. Returns true if it concluded. */
function concludeIfOver(s: GameState): boolean {
  if (s.over) return true;
  const living = livingSeats(s);
  if (living.length <= 1) {
    endGame(s, living[0] ?? leaderByLives(s), "last-standing");
    return true;
  }
  return false;
}

/** Lost and Found (E7): the drawer takes a random card from each living opponent. */
function lostAndFound(s: GameState, seat: number): void {
  const p = s.players[seat]!;
  const taken: Card[] = [];
  for (const t of livingSeats(s)) {
    if (t === seat) continue;
    const h = s.players[t]!.hand;
    if (h.length > 0) {
      const card = h.splice(Math.floor(rand(s) * h.length), 1)[0]!;
      p.hand.push(card);
      taken.push(card);
      recordPrivate(s, t, "lost", [card]); // each victim privately learns the card taken
    }
  }
  recordPrivate(s, seat, "drew", taken); // the drawer privately learns what they took
}

/** Resolve one Event immediately on draw (D3). All effects are self-contained
 *  (no awaiting), so this is safe to run inside a draw. */
function resolveEvent(s: GameState, drawer: number, event: EventKind): void {
  s.log.push(`${who(s, drawer)} draws ${EVENT_NAMES[event]}`);
  // Headline toast; damage/heal branches emit their own granular events (for the
  // record + PR2 anims) — the client collapses a reduce's batch to this headline.
  emit(s, "event", drawer, -1, 0, `🎲 ${who(s, drawer)} drew ${EVENT_NAMES[event]}`, event);
  switch (event) {
    case "tidalwave":
      applyTableDamage(s, 1, event);
      break;
    case "lightning": // anti-snowball: the life leader takes 1
    case "stormsurge": // ...or the player hoarding cards
    case "targetedstorm": {
      const living = livingSeats(s);
      const hit =
        event === "lightning" ? most(s, living, (p) => p.lives)
        : event === "stormsurge" ? most(s, living, (p) => p.hand.length)
        : most(s, living.filter((t) => t !== drawer), () => 0);
      if (hit !== null) damageAndRecord(s, hit, 1, null, event); // Event kill: no thrower
      break;
    }
    case "mudslide":
      passCards(s);
      break;
    case "heatwave":
      for (const t of livingSeats(s)) discardKind(s, t, "balloon");
      break;
    case "downpour":
      for (const t of livingSeats(s)) gain(s, t, "balloon", 1);
      break;
    case "sunbreak":
      for (const t of livingSeats(s)) healSeat(s, t);
      break;
    case "rainbow": {
      const low = most(s, livingSeats(s), (p) => -p.lives);
      if (low !== null) healSeat(s, low);
      break;
    }
    case "waterparkpass":
      healSeat(s, drawer);
      break;
    case "treasurechest":
      gain(s, drawer, "treasure", 2);
      emit(s, "draw", drawer, -1, 2, `💎 ${who(s, drawer)} gains 2 Treasure`);
      break;
    case "supplycache": {
      const gear = takeMysteryGear(s);
      if (gear) {
        s.players[drawer]!.hand.push(gear);
        recordPrivate(s, drawer, "drew", [gear]);
      }
      break;
    }
    case "supplydrop":
      for (const t of livingSeats(s)) gain(s, t, "treasure", 1);
      emit(s, "draw", -1, -1, 0, `💎 Everyone gains 1 Treasure`);
      break;
    case "leakybucket":
      discardRandom(s, drawer, 1);
      emit(s, "support", -1, drawer, 1, `🪣 ${who(s, drawer)} loses a card (Leaky Bucket)`);
      break;
    case "springcleaning":
      for (const t of livingSeats(s)) discardRandom(s, t, 1);
      emit(s, "support", -1, -1, 0, `🧹 Everyone discards a card (Spring Cleaning)`);
      break;
    case "lostandfound":
      lostAndFound(s, drawer);
      emit(s, "support", drawer, -1, 0, `🔎 ${who(s, drawer)} takes a card from everyone (Lost & Found)`);
      break;
    case "calmwaters":
      drawAndTell(s, drawer, 2);
      break;
    case "falsealarm": // the face-up cards go to the bottom of their stalls
      for (const st of STACK_IDS) s.stacks[st].unshift(...s.stacks[st].splice(-WF_FACE_UP));
      break;
    case "gentlebreeze":
      s.players[drawer]!.statuses.sureShot = true;
      break;
  }
  concludeIfOver(s);
}

/** A Storm Cloud's draw (D5): `stormDraw` cards per turn (default 1), up to the hand
 *  limit, so it has a hand to come back with. A drawn Event is discarded with no effect
 *  and still consumes the slot (E5). */
function drawStormCloud(s: GameState, seat: number): void {
  for (let i = 0; i < s.options.stormDraw; i++) {
    if (s.players[seat]!.hand.length >= s.options.handLimit) return;
    const card = drawMainCard(s);
    if (!card) return;
    if (card.kind === "event") {
      discardCard(s, card); // a Storm Cloud's Event has no effect
      continue;
    }
    s.players[seat]!.hand.push(card);
  }
}

/** Begin a seat's turn: apply pending statuses, draw, await their action. */
export function startTurn(s: GameState, seat: number): void {
  s.turnSeat = seat;
  s.supportUsed = false;
  s.shopped = false;
  s.fighterMoved = false;
  s.stormThrowsUsed = 0;
  emit(s, "turn", seat, -1, 0, s.turnCount === 0 ? `▶️ ${who(s, seat)} goes first!` : `▶️ ${who(s, seat)}'s turn`);
  const p = s.players[seat]!;
  if (p.stormCloud) {
    drawStormCloud(s, seat); // D5: draw 1, Events void
    s.awaiting = { seats: [seat], kind: "MOVE" };
    return;
  }
  const draw = p.statuses.freezeOut ? 1 : DRAW_PER_TURN; // Freeze Out
  p.statuses.freezeOut = false;
  drawCards(s, seat, draw); // may resolve Events (D3)
  if (s.over) return;
  if (s.players[seat]!.out) {
    advanceTurn(s); // an Event soaked the turn player on their opening draw
    return;
  }
  s.awaiting = { seats: [seat], kind: "MOVE" };
}

/** Discard `n` random cards from a seat's hand (uses the game RNG). */
function discardRandom(s: GameState, seat: number, n: number): void {
  const hand = s.players[seat]!.hand;
  const lost: Card[] = [];
  for (let i = 0; i < n && hand.length > 0; i++) {
    const card = hand.splice(Math.floor(rand(s) * hand.length), 1)[0]!;
    lost.push(card);
    discardCard(s, card);
  }
  recordPrivate(s, seat, "lost", lost); // specifics (which cards) to the victim only
}

/** Discard one card of a kind, if the seat has it. */
function discardKind(s: GameState, seat: number, kind: CardKind): void {
  const hand = s.players[seat]!.hand;
  const idx = hand.findIndex((c) => c.kind === kind);
  if (idx < 0) return;
  const [card] = hand.splice(idx, 1);
  discardCard(s, card!);
  recordPrivate(s, seat, "lost", [card!]);
}

/** Mudslide: every living player passes 1 random card to the next living player, all at once. */
function passCards(s: GameState): void {
  const living = livingSeats(s);
  const passed = living.map((seat) => {
    const h = s.players[seat]!.hand;
    return h.length > 0 ? h.splice(Math.floor(rand(s) * h.length), 1)[0]! : null;
  });
  passed.forEach((card, i) => {
    if (!card) return;
    const to = living[(i + 1) % living.length]!;
    s.players[to]!.hand.push(card);
    recordPrivate(s, living[i]!, "lost", [card]);
    recordPrivate(s, to, "drew", [card]);
  });
}

/** Move up to `n` random cards from one hand to another (Trickster). */
function stealRandom(s: GameState, thief: number, victim: number, n: number): void {
  const h = s.players[victim]!.hand;
  const taken: Card[] = [];
  for (let i = 0; i < n && h.length > 0; i++) taken.push(h.splice(Math.floor(rand(s) * h.length), 1)[0]!);
  s.players[thief]!.hand.push(...taken);
  recordPrivate(s, victim, "lost", taken);
  recordPrivate(s, thief, "drew", taken);
}

/** Swap up to 2 random cards each way between two hands (Card Swap). */
function cardSwap(s: GameState, a: number, b: number): void {
  const ha = s.players[a]!.hand;
  const hb = s.players[b]!.hand;
  for (let i = 0; i < 2; i++) {
    if (ha.length === 0 || hb.length === 0) break;
    const ca = ha.splice(Math.floor(rand(s) * ha.length), 1)[0]!;
    const cb = hb.splice(Math.floor(rand(s) * hb.length), 1)[0]!;
    ha.push(cb);
    hb.push(ca);
  }
}

/** Support card effects (run after any Towel reaction window has passed).
 *  "Their choice" discards are randomized here; peeks push to s.reveals. */
function applySupport(s: GameState, seat: number, support: SupportKind, target?: number): void {
  const p = s.players[seat]!;
  // PUBLIC generic toast: the support KIND + actor (+ target) is public; the SPECIFIC
  // card lost/drawn is secret and goes via recordPrivate below. NEVER name a card here.
  const label = CARD_INFO[support].label;
  emit(
    s,
    "support",
    seat,
    target ?? -1,
    0,
    target !== undefined
      ? `${who(s, seat)} used ${label} on ${who(s, target)}`
      : `${who(s, seat)} played ${label}`,
    support, // PUBLIC: the support KIND (its effect is public; the lost/drawn card is not)
  );
  switch (support) {
    case "firstaid":
      healSeat(s, seat); // E8: caps at starting lives + emits the +1 ❤️ heal event
      return;
    case "backpack":
      drawAndTell(s, seat, 2);
      return;
    case "hiddenstash": {
      const gained: Card[] = []; // search the discard, take up to 2 Treasure
      for (let i = s.mainDiscard.length - 1; i >= 0 && gained.length < 2; i--) {
        if (s.mainDiscard[i]!.kind === "treasure") {
          const c = s.mainDiscard.splice(i, 1)[0]!;
          p.hand.push(c);
          gained.push(c);
        }
      }
      recordPrivate(s, seat, "drew", gained);
      return;
    }
    case "needle": {
      const t = s.players[target!]!;
      const balloons = t.hand.filter((c) => c.kind === "balloon");
      t.hand = t.hand.filter((c) => c.kind !== "balloon");
      for (const c of balloons) discardCard(s, c);
      recordPrivate(s, target!, "lost", balloons); // the victim privately sees what was stripped
      return;
    }
    case "pickpocket": {
      const t = s.players[target!]!;
      const idx = t.hand.findIndex((c) => c.kind === "treasure");
      if (idx >= 0) {
        const stolen = t.hand.splice(idx, 1)[0]!;
        p.hand.push(stolen);
        recordPrivate(s, target!, "lost", [stolen]);
        recordPrivate(s, seat, "drew", [stolen]);
      }
      return;
    }
    case "sabotage":
      discardRandom(s, target!, 2); // emits the victim's private "lost" internally
      return;
    case "lemonadespill":
      discardRandom(s, target!, 1); // private "lost" internally
      s.players[target!]!.statuses.noShop = true;
      return;
    case "freezeout":
      s.players[target!]!.statuses.freezeOut = true;
      return;
    case "cardswap":
      cardSwap(s, seat, target!); // EXCLUDED from lost/drew (2-way) — owners see their @view hands
      return;
    case "switcheroo": {
      const t = s.players[target!]!; // EXCLUDED from lost/drew (whole-hand swap)
      const tmp = p.hand;
      p.hand = t.hand;
      t.hand = tmp;
      return;
    }
    case "goggles": {
      // Peek the top 3 of the draw pile (a peek, never a draw — Events don't fire,
      // and the cards stay on top for the next drawer). Reveal in draw order.
      s.reveals.push({ seat, kind: "deck-top", cards: s.mainDeck.slice(-3).reverse().map((c) => ({ ...c })) });
      return;
    }
    case "sneakypeek": {
      s.reveals.push({ seat, kind: "hand", ofSeat: target!, cards: s.players[target!]!.hand.map((c) => ({ ...c })) });
      return;
    }
    default:
      throw new Error(`support ${support} not implemented yet`);
  }
}

/** End the active player's turn: discard down to the hand limit, then advance.
 *  If the turn player soaked themselves (a bounced Water Trap), skip the discard. */
function endActiveTurn(s: GameState): void {
  if (s.over) return;
  const seat = s.turnSeat;
  if (!s.players[seat]!.out && s.players[seat]!.hand.length > s.options.handLimit) {
    s.awaiting = { seats: [seat], kind: "DISCARD" };
    return;
  }
  advanceTurn(s);
}

/** The seat scoring highest, ties broken at RANDOM so no seat is favored; null if none. */
function most(s: GameState, seats: number[], score: (p: PlayerState) => number): number | null {
  if (seats.length === 0) return null;
  const top = Math.max(...seats.map((t) => score(s.players[t]!)));
  const tied = seats.filter((t) => score(s.players[t]!) === top);
  return tied.length === 1 ? tied[0]! : tied[Math.floor(rand(s) * tied.length)]!;
}

function leaderByLives(s: GameState): number | null {
  return most(s, livingSeats(s), (p) => p.lives);
}

function endGame(s: GameState, winner: number | null, reason: GameState["endReason"]): void {
  s.over = true;
  s.winner = winner;
  s.endReason = reason;
  s.awaiting = { seats: [], kind: "GAME_OVER" };
  s.log.push(`game over: ${reason}, winner ${winner === null ? "no winner" : who(s, winner)}`);
}

/** Whether a seat takes a turn now: living players always; Storm Clouds in normal
 *  play (D5) but NOT in Sudden-Death (their splashes are suppressed — E9). */
function canActThisTurn(s: GameState, seat: number): boolean {
  const p = s.players[seat]!;
  if (s.phase === "sudden-death") return !p.out;
  return !p.out || p.stormCloud;
}

/** End the active player's turn and pass to the next seat that may act. */
function advanceTurn(s: GameState): void {
  if (s.over) return;
  const st = s.players[s.turnSeat]!.statuses;
  st.noShop = false; // the finishing player's Lemonade Spill lifts
  st.cannonball = false; // fighter moves last for one turn
  st.quickHands = false;
  s.turnCount += 1;
  if (s.turnCount > s.options.turnCap) {
    endGame(s, leaderByLives(s), "cap");
    return;
  }
  const N = s.players.length;
  let next = (s.turnSeat + 1) % N;
  for (let i = 0; i < N; i++) {
    if (canActThisTurn(s, next)) break;
    next = (next + 1) % N;
  }
  startTurn(s, next);
}

/** Remove one card of `kind` from a seat's hand to the discard/used pile. */
function spendKind(s: GameState, seat: number, kind: CardKind): void {
  const hand = s.players[seat]!.hand;
  const idx = hand.findIndex((c) => c.kind === kind);
  if (idx < 0) throw new Error(`seat ${seat} has no ${kind}`);
  discardCard(s, hand.splice(idx, 1)[0]!);
}

/** The seats a spread modifier hits (deduped, living opponents only, ≤3 for
 *  Triple Splash). The primary target leads; the rest inherit the one Hit (E3). */
function buildSpreadTargets(s: GameState, attacker: number, primary: number, spread: Spread): number[] {
  const opp = livingSeats(s).filter((t) => t !== attacker);
  if (spread.modifier === "splashzone") return [primary, ...opp.filter((t) => t !== primary)];
  const set = new Set<number>([primary, ...spread.extraTargets.filter((t) => opp.includes(t))]);
  return [...set].slice(0, 3);
}

/** After the whole attack resolves: Golden's draw, then an extra throw window
 *  (Quick Hands / Rapid Fire — E4) or end the turn. Bookkeeping belongs to the TURN
 *  player (who spent the Main Action), not the ladder attacker — a Water Trap may
 *  have swapped the ladder roles, but the turn and its extra throw still belong
 *  to the original mover. */
function afterAttack(s: GameState, kind: AttackKind): void {
  const owner = s.turnSeat;
  if (kind === "golden" && !s.players[owner]!.out) {
    const before = s.players[owner]!.hand.length;
    drawCards(s, owner, 2); // Golden draws 2 whether it hit or missed (E2)
    s.log.push(`${who(s, owner)} draws 2 (Golden)`);
    emit(s, "draw", owner, -1, 2, `🏆 ${who(s, owner)} draws 2 (Golden)`); // count public
    recordPrivate(s, owner, "drew", s.players[owner]!.hand.slice(before)); // identities private
    if (s.over) return; // a Golden-drawn Event ended the game
  }
  s.awaiting = { seats: [], kind: "GAME_OVER" }; // clears the attack
  const p = s.players[owner]!;
  if (!p.out && (p.statuses.quickHands || (handHas(p, "rapidfire") && handHas(p, "balloon"))) && livingSeats(s).length > 1) {
    s.awaiting = { seats: [owner], kind: "EXTRA_THROW" }; // E4: optional extra basic throw
    return;
  }
  // A Storm Cloud may splash again if its per-turn throw budget (D5 dial) remains. Someone
  // soaked by their own attack this turn has thrown nothing as a cloud: they start next turn.
  if (p.stormCloud && s.stormThrowsUsed > 0 && s.stormThrowsUsed < s.options.stormThrows && livingSeats(s).length > 0) {
    s.awaiting = { seats: [owner], kind: "MOVE" };
    return;
  }
  endActiveTurn(s);
}

/** Open an attack; for a multi-target attack, give the first target its own
 *  reaction window (each victim peels only its own instance — R3). */
function launchAttack(
  s: GameState,
  attacker: number,
  targets: number[],
  kind: AttackKind,
  blockNumber: number,
  damage: number,
  soaker: boolean,
  perTarget: boolean,
): void {
  openAttack(s, attacker, targets, kind, blockNumber, damage, soaker, perTarget);
  maybeReactWindow(s);
}

/** Convert the current target's DEFEND into a per-instance reaction window when
 *  it's a multi-target attack and that target can still peel (Towel/Redirect/
 *  Water Trap). Single-target attacks already reacted pre-flip, so this no-ops. */
function maybeReactWindow(s: GameState): void {
  const atk = s.awaiting.attack;
  if (!atk || !atk.perTargetReactions) return;
  const target = currentTarget(atk);
  if (!atk.redirectedSeats.includes(target) && hasUsefulReaction(s.players[target]!, "THROW")) {
    s.awaiting = { seats: [target], kind: "REACT", attack: atk };
  }
}

/** Advance to the next still-living target (its reaction window then ladder), or
 *  finish the attack. Win-checks after each target. */
function nextTargetOrFinish(s: GameState): void {
  const atk = s.awaiting.attack!;
  const living = livingSeats(s);
  if (living.length <= 1) {
    endGame(s, living[0] ?? null, "last-standing");
    return;
  }
  atk.targetIdx += 1; // skip any targets already soaked by an earlier instance
  while (atk.targetIdx < atk.targets.length && s.players[atk.targets[atk.targetIdx]!]!.out) atk.targetIdx += 1;
  if (atk.targetIdx < atk.targets.length) {
    openTarget(s);
    maybeReactWindow(s);
    return;
  }
  afterAttack(s, atk.kind);
}

/** A Storm Cloud's attack landed: count it, and bring the player back with 1 life once
 *  they reach options.comebackHits (once per game). */
function creditStorm(s: GameState, attacker: number): void {
  const p = s.players[attacker]!;
  if (!p.stormCloud || p.comebackUsed || s.options.comebackHits <= 0) return;
  p.stormHits += 1;
  if (p.stormHits < s.options.comebackHits) return;
  p.comebackUsed = true;
  p.stormCloud = false;
  p.out = false;
  p.lives = 1;
  s.log.push(`${who(s, attacker)} is BACK with 1 life`);
  emit(s, "comeback", attacker, -1, 0, `🌈 ${who(s, attacker)} is BACK in the fight!`);
}

/** Apply the current target's ladder result, then move on. */
function resolveTarget(s: GameState, hit: boolean): void {
  const atk = s.awaiting.attack!;
  const tSeat = currentTarget(atk);
  // E9: in Sudden-Death, multi-target attacks deal no damage (single-target only).
  const suppressed = s.phase === "sudden-death" && atk.targets.length > 1;
  // attacker is atk.attackerSeat post-swap (a pre-flip Water Trap may make the
  // reactor the attacker, so attacker === victim self-soaks are legal).
  if (hit && !suppressed) {
    damageAndRecord(s, tSeat, atk.damage, atk.attackerSeat, atk.kind);
    creditStorm(s, atk.attackerSeat); // before the win check: a comeback can save the game
  }
  else {
    s.log.push(`attack on ${who(s, tSeat)} ${hit ? "suppressed (Sudden-Death AoE)" : "missed"}`);
    // Surface a DEFENSIVE block. `resolveTarget` is only reached from the ladder, and every
    // ladder outcome with `!hit` is a successful defense (umbrella, enough Miss blocks, OR a
    // Wild-as-Miss) — so surface them all. EXCLUDE only a Sudden-Death AoE suppression (a hit
    // the engine voids); a plain splash-flip whiff never reaches here (it routes via afterAttack).
    if (!suppressed && !hit) {
      const dk = atk.umbrellaBlock ? "umbrella" : ""; // name the umbrella; Miss/Wild block is generic
      if (atk.wallBlock) emit(s, "defend", tSeat, -1, 0, `🧱 ${who(s, tSeat)} raises a Water Wall!`, "guardian");
      else emit(s, "defend", tSeat, -1, 0, dk ? `☂️ ${who(s, tSeat)} blocks with an Umbrella!` : `🛡️ ${who(s, tSeat)} blocks the throw!`, dk);
    }
  }
  nextTargetOrFinish(s);
}

const REACTION_CARDS: CardKind[] = ["towel", "redirect", "watertrap"];

/** Whether the target holds a reaction that COULD affect this action (Towel works
 *  on anything targeting; Redirect / Water Trap only on attacks). Lets the engine
 *  auto-pass (no window) when there is genuinely nothing to react with. */
function hasUsefulReaction(p: PlayerState, kind: PendingAction["kind"]): boolean {
  if (handHas(p, "towel")) return true;
  return kind !== "SUPPORT" && (handHas(p, "redirect") || handHas(p, "watertrap"));
}

/** Open the pre-effect reaction window for the target (E10/E11), or resolve the
 *  action immediately when the target has nothing to react with (auto-pass). */
function offerReaction(s: GameState, pending: PendingAction): void {
  s.pending = pending;
  const t = s.players[pending.target]!;
  if (!t.out && hasUsefulReaction(t, pending.kind)) {
    s.awaiting = { seats: [pending.target], kind: "REACT" };
    return;
  }
  resolvePending(s);
}

/** Resolve the attacker's interactive Splash flip (the DRAW_SPLASH action): flip the
 *  Splash Pile, record the verdict for the synced reveal, then resolve a Miss or open
 *  the ladder. Reads the committed throw from `s.pendingFlip`. A spread is consumed
 *  only on a Hit (E3) and opens per-target reaction windows. */
function resolveThrowFlip(s: GameState): void {
  const { attacker, target } = s.pendingFlip!;
  const verdict = flipSplash(s);
  s.lastSplash = { seq: (s.lastSplash?.seq ?? 0) + 1, attacker, target, verdict };
  s.log.push(`${who(s, attacker)} throws at ${who(s, target)}: splash ${verdict}`);
  if (verdict === "hit") {
    launchFlip(s);
    return;
  }
  const p = s.players[attacker]!;
  // Nobody wants to rescue a throw that was Redirected back at them.
  if (attacker !== target && (handHas(p, "hit") || handHas(p, "wild"))) {
    s.awaiting = { seats: [attacker], kind: "POWER_SAVE" }; // rescue it with a Power Throw?
    return;
  }
  s.pendingFlip = null;
  afterAttack(s, "basic"); // spread NOT consumed on a Miss
}

/** The committed throw connects: open the ladder against its target(s). */
function launchFlip(s: GameState): void {
  const { attacker, target, soaker, spread, damage } = s.pendingFlip!;
  s.pendingFlip = null;
  if (spread) {
    spendKind(s, attacker, spread.modifier);
    launchAttack(s, attacker, buildSpreadTargets(s, attacker, target, spread), "basic", 1, damage ?? 1, soaker, true);
  } else {
    launchAttack(s, attacker, [target], "basic", 1, damage ?? 1, soaker, false);
  }
}

/** Send a committed throw on its way: straight to the ladder if it can't miss, else to
 *  the interactive Splash flip: the ATTACKER must now DRAW_SPLASH
 *  to see hit/miss. (Replaces an immediate flip so the draw is a felt player action.) */
function armSplashDraw(s: GameState, flip: PendingFlip, sure: boolean): void {
  s.pendingFlip = flip;
  if (sure) {
    launchFlip(s);
    return;
  }
  const { attacker } = flip;
  s.awaiting = { seats: [attacker], kind: "SPLASH_DRAW" };
}

/** Execute a committed SINGLE-target action after its pre-flip reaction window
 *  passed (spread attacks skip pending — they open per-target windows instead). */
function resolvePending(s: GameState): void {
  const pa = s.pending!;
  s.pending = null;
  if (pa.kind === "SUPPORT") {
    applySupport(s, pa.attacker, pa.support!, pa.target);
    s.awaiting = { seats: [pa.attacker], kind: "MOVE" }; // Support does not end the turn
    return;
  }
  if (pa.kind === "THROW") {
    armSplashDraw(s, { attacker: pa.attacker, target: pa.target, soaker: !!pa.soaker, damage: pa.damage ?? 1 }, !!pa.sure);
    return;
  }
  // PLAY_BIG auto-connects (E2), single target
  const { blockNumber, damage } = bigStats(pa.big!);
  launchAttack(s, pa.attacker, [pa.target], pa.big!, blockNumber, damage, !!pa.soaker, false);
}

/** Commit a basic throw. Single-target: a pre-flip reaction window. Multi-target:
 *  no pre-flip window — each victim reacts to its own instance post-Hit (R3). */
function startThrow(
  s: GameState,
  attacker: number,
  target: number,
  { soaker = false, launcher = false, free = false, spread }: { soaker?: boolean; launcher?: boolean; free?: boolean; spread?: Spread },
): void {
  if (!free) spendKind(s, attacker, "balloon"); // Storm Clouds and Quick Hands throw for free
  if (launcher) spendKind(s, attacker, "launcher");
  const st = s.players[attacker]!.statuses;
  const damage = st.cannonball ? 2 : 1;
  const sure = launcher || st.cannonball || st.sureShot;
  st.cannonball = false;
  st.sureShot = false;
  if (soaker) spendKind(s, attacker, "soaker"); // R2: declared pre-flip (wasted on a Miss)
  emit(s, "attack", attacker, target, 0, `💧 ${who(s, attacker)} throws a balloon at ${who(s, target)}`, "balloon");
  if (soaker) tellSoaker(s, attacker, spread ? -1 : target);
  if (spread) armSplashDraw(s, { attacker, target, soaker, damage, spread }, sure);
  else offerReaction(s, { kind: "THROW", attacker, target, soaker, sure, damage, redirectedSeats: [] });
}

/** The Soaker is public the moment it is played: otherwise a Dodge that does nothing looks like a bug. */
function tellSoaker(s: GameState, attacker: number, target: number): void {
  const { label } = CARD_INFO.soaker;
  s.log.push(`${who(s, attacker)} adds a ${label}: Dodges don't work`);
  emit(s, "soaker", attacker, target, 0, `${who(s, attacker)} adds a ${label}`, "soaker");
}

/** Commit a big attack. Single-target: pre-flip reaction window. Multi-target:
 *  auto-connect straight into per-target reaction windows. */
function startBig(s: GameState, attacker: number, target: number, big: BigKind, soaker: boolean, spread?: Spread): void {
  spendKind(s, attacker, big);
  if (soaker) spendKind(s, attacker, "soaker");
  emit(s, "attack", attacker, target, 0, `${CARD_INFO[big].label}! ${who(s, attacker)} attacks ${who(s, target)}`, big);
  if (soaker) tellSoaker(s, attacker, spread ? -1 : target);
  const { blockNumber, damage } = bigStats(big);
  if (spread) {
    spendKind(s, attacker, spread.modifier);
    launchAttack(s, attacker, buildSpreadTargets(s, attacker, target, spread), big, blockNumber, damage, soaker, true);
  } else {
    offerReaction(s, { kind: "PLAY_BIG", attacker, target, big, soaker, redirectedSeats: [] });
  }
}

// ---- legal surface ----------------------------------------------------------

export function legalMoves(s: GameState): Move[] {
  if (s.over || s.awaiting.kind !== "MOVE") return [];
  const seat = s.turnSeat;
  const p = s.players[seat]!;
  if (p.stormCloud) {
    // D5: a Storm Cloud may only pass or splash a random living player.
    const moves: Move[] = [{ kind: "END_TURN" }];
    if (livingSeats(s).length > 0 && s.stormThrowsUsed < s.options.stormThrows) {
      moves.push({ kind: "STORM_THROW" });
    }
    return moves;
  }
  const opponents = livingSeats(s).filter((t) => t !== seat);
  const moves: Move[] = [{ kind: "END_TURN" }];
  if (!s.supportUsed) {
    for (const sup of SUPPORT_IMPLEMENTED) {
      if (!handHas(p, sup)) continue;
      if (TARGETED_SUPPORTS.has(sup)) {
        for (const t of opponents) moves.push({ kind: "PLAY_SUPPORT", support: sup, target: t });
      } else {
        moves.push({ kind: "PLAY_SUPPORT", support: sup });
      }
    }
  }
  if (handHas(p, "balloon")) {
    for (const t of opponents) {
      moves.push({ kind: "THROW", target: t });
      if (handHas(p, "soaker")) moves.push({ kind: "THROW", target: t, soaker: true }); // R2 pre-flip gamble
      if (handHas(p, "launcher")) moves.push({ kind: "THROW", target: t, launcher: true });
    }
    if (opponents.length >= 2) {
      // Spread variants (only meaningful with ≥2 opponents); primary leads the list.
      if (handHas(p, "splashzone")) {
        moves.push({ kind: "THROW", target: opponents[0]!, spread: { modifier: "splashzone", extraTargets: [] } });
      }
      if (handHas(p, "triplesplash")) {
        moves.push({ kind: "THROW", target: opponents[0]!, spread: { modifier: "triplesplash", extraTargets: opponents.slice(1, 3) } });
      }
    }
  }
  for (const big of ["mega", "giant", "golden"] as const) {
    if (handHas(p, big)) for (const t of opponents) moves.push({ kind: "PLAY_BIG", big, target: t });
  }
  if (handHas(p, "flashflood") && opponents.length > 0) moves.push({ kind: "FLASH_FLOOD" });
  const sellIds = minimalSell(p, s.options.shopCost);
  if (sellIds && !s.shopped && !p.statuses.noShop) {
    for (const c of faceUpCards(s)) moves.push({ kind: "SHOP", sellIds, buyIds: [c.id] });
  }
  if (p.fighter && p.fighterUses > 0 && !s.fighterMoved && FIGHTERS[p.fighter].when === "free") {
    const { needs } = FIGHTERS[p.fighter];
    if (needs === "opponent") for (const t of opponents) moves.push({ kind: "FIGHTER", target: t });
    else if (needs === "shopcard") for (const c of faceUpCards(s)) moves.push({ kind: "FIGHTER", cardId: c.id });
    else moves.push({ kind: "FIGHTER" });
  }
  return moves;
}

export function legalResolutions(s: GameState): Resolution[] {
  if (s.over) return [];
  const seat = actingSeat(s);
  if (seat < 0) return [];
  const p = s.players[seat]!;
  if (s.awaiting.kind === "ROLL") return [{ kind: "ROLL" }];
  if (s.awaiting.kind === "SPLASH_DRAW") return [{ kind: "DRAW_SPLASH" }]; // only the draw is legal
  if (s.awaiting.kind === "POWER_SAVE") {
    const out: Resolution[] = [{ kind: "POWER_SAVE", use: "pass" }];
    if (handHas(p, "hit")) out.push({ kind: "POWER_SAVE", use: "hit" });
    if (handHas(p, "wild")) out.push({ kind: "POWER_SAVE", use: "wild_hit" });
    return out;
  }
  if (s.awaiting.kind === "REACT") {
    const out: Resolution[] = [{ kind: "REACT", action: "pass" }];
    if (handHas(p, "towel")) out.push({ kind: "REACT", action: "towel" });
    // Mid-attack per-target reaction (attack set) vs pre-flip pending reaction.
    const atk = s.awaiting.attack;
    const attacker = atk ? atk.attackerSeat : s.pending!.attacker;
    const isSupport = !atk && s.pending!.kind === "SUPPORT";
    const redirected = atk ? atk.redirectedSeats : s.pending!.redirectedSeats;
    const canDiscrete = !isSupport && !redirected.includes(seat); // Redirect/Trap: attacks only, once/seat
    if (canDiscrete && handHas(p, "redirect")) {
      for (const t of livingSeats(s)) {
        if (t === seat) continue;
        if (atk && atk.targets.includes(t)) continue; // mid-attack: no redirect onto an existing splash target
        out.push({ kind: "REACT", action: "redirect", target: t });
      }
    }
    // Water Trap bounces to the attacker, so it is unavailable vs a Storm Cloud splash.
    if (canDiscrete && handHas(p, "watertrap") && !s.players[attacker]!.out) {
      out.push({ kind: "REACT", action: "watertrap" });
    }
    return out;
  }
  if (s.awaiting.kind === "DEFEND") {
    const out: Resolution[] = [{ kind: "DEFEND", defense: "pass" }];
    if (!s.awaiting.attack?.soaker && handHas(p, "miss")) out.push({ kind: "DEFEND", defense: "miss" }); // R2: Soaker negates hand-Miss
    if (handHas(p, "umbrella")) out.push({ kind: "DEFEND", defense: "umbrella" });
    if (handHas(p, "wild")) out.push({ kind: "DEFEND", defense: "wild_miss" });
    if (p.fighter === "guardian" && p.fighterUses > 0) out.push({ kind: "DEFEND", defense: "wall" });
    return out;
  }
  if (s.awaiting.kind === "ATTACKER_RESPOND") {
    const out: Resolution[] = [{ kind: "ATTACKER_RESPOND", respond: "pass" }];
    if (handHas(p, "hit")) out.push({ kind: "ATTACKER_RESPOND", respond: "hit" });
    if (handHas(p, "wild")) out.push({ kind: "ATTACKER_RESPOND", respond: "wild_hit" });
    return out;
  }
  if (s.awaiting.kind === "EXTRA_THROW") {
    const out: Resolution[] = [{ kind: "EXTRA", action: "pass" }];
    if (p.statuses.quickHands || handHas(p, "balloon")) {
      for (const t of livingSeats(s)) if (t !== seat) out.push({ kind: "EXTRA", action: "throw", target: t });
    }
    return out;
  }
  return [];
}

// ---- validation -------------------------------------------------------------

export function validateMove(s: GameState, move: Move): void {
  if (s.over) throw new Error("game over");
  if (s.awaiting.kind !== "MOVE") throw new Error("not awaiting a move");
  const seat = s.turnSeat;
  const p = s.players[seat]!;
  if (p.stormCloud) {
    if (move.kind === "END_TURN") return;
    if (move.kind !== "STORM_THROW") throw new Error("a Storm Cloud may only pass or splash");
    if (livingSeats(s).length === 0) throw new Error("no living target for the splash");
    if (s.stormThrowsUsed >= s.options.stormThrows) throw new Error("no Storm Cloud throws left this turn");
    return;
  }
  if (move.kind === "STORM_THROW") throw new Error("only a Storm Cloud may STORM_THROW");
  if (move.kind === "END_TURN") return;
  if (move.kind === "FLASH_FLOOD") {
    if (!handHas(p, "flashflood")) throw new Error("no Flash Flood in hand");
    if (livingSeats(s).filter((t) => t !== seat).length === 0) throw new Error("no opponents to flood");
    return;
  }
  if (move.kind === "PLAY_SUPPORT") {
    if (s.supportUsed) throw new Error("already used a Support this turn");
    if (!SUPPORT_IMPLEMENTED.includes(move.support)) throw new Error(`support ${move.support} not available`);
    if (!handHas(p, move.support)) throw new Error(`no ${move.support} in hand`);
    if (TARGETED_SUPPORTS.has(move.support)) {
      if (move.target === undefined || move.target === seat) throw new Error("invalid Support target");
      const t = s.players[move.target];
      if (!t || t.out) throw new Error("target not a living player");
    }
    return;
  }
  if (move.kind === "SHOP") {
    if (p.statuses.noShop) throw new Error("cannot Shop this turn (Lemonade Spill)");
    if (s.shopped) throw new Error("already visited the shop this turn");
    if (move.buyIds.length === 0) throw new Error("nothing to buy");
    if (new Set(move.buyIds).size !== move.buyIds.length || new Set(move.sellIds).size !== move.sellIds.length) throw new Error("duplicate card id");
    let coins = 0;
    for (const id of move.sellIds) {
      const card = p.hand.find((c) => c.id === id);
      const value = card ? coinValue(card.kind) : 0;
      if (value === 0) throw new Error(`cannot sell card ${id}`);
      coins += value;
    }
    if (coins < move.buyIds.length * s.options.shopCost) throw new Error("not enough coins");
    const up = faceUpCards(s);
    for (const id of move.buyIds) if (!up.some((c) => c.id === id)) throw new Error(`card ${id} is not face up in the shop`);
    return;
  }
  if (move.kind === "FIGHTER") {
    if (!p.fighter || FIGHTERS[p.fighter].when !== "free") throw new Error("no fighter move to use on your turn");
    if (p.fighterUses <= 0) throw new Error("fighter move already used");
    if (s.fighterMoved) throw new Error("one fighter move a turn");
    const { needs } = FIGHTERS[p.fighter];
    if (needs === "opponent") {
      const t = move.target === undefined || move.target === seat ? undefined : s.players[move.target];
      if (!t || t.out) throw new Error("target not a living player");
    }
    if (needs === "shopcard" && !faceUpCards(s).some((c) => c.id === move.cardId)) throw new Error("that card is not face up in the shop");
    return;
  }
  // THROW / PLAY_BIG (targeted)
  if (move.target === seat) throw new Error("cannot target yourself");
  const t = s.players[move.target];
  if (!t || t.out) throw new Error("target not a living player");
  if (move.kind === "THROW") {
    if (!handHas(p, "balloon")) throw new Error("no Water Balloon in hand");
    if (move.launcher && !handHas(p, "launcher")) throw new Error("no Launcher in hand");
  } else if (!handHas(p, move.big)) {
    throw new Error(`no ${move.big} in hand`);
  }
  if (move.soaker && !handHas(p, "soaker")) throw new Error("no Soaker Cannon in hand");
  if (move.spread) {
    if (!handHas(p, move.spread.modifier)) throw new Error(`no ${move.spread.modifier} in hand`);
    if (livingSeats(s).filter((x) => x !== seat).length < 2) throw new Error("spread needs >= 2 living opponents");
    for (const et of move.spread.extraTargets) {
      if (et === seat || !s.players[et] || s.players[et]!.out) throw new Error("invalid spread target");
    }
  }
}

function validateResolution(s: GameState, res: Resolution): void {
  if (s.over) throw new Error("game over");
  if (s.awaiting.kind === "DISCARD") {
    if (res.kind !== "DISCARD") throw new Error("must discard");
    const seat = actingSeat(s);
    const hand = s.players[seat]!.hand;
    const need = hand.length - s.options.handLimit;
    if (res.cardIds.length !== need) throw new Error(`must discard exactly ${need}`);
    if (new Set(res.cardIds).size !== res.cardIds.length) throw new Error("duplicate discard id");
    for (const id of res.cardIds) if (!hand.some((c) => c.id === id)) throw new Error(`card ${id} not in hand`);
    return;
  }
  if (res.kind === "DISCARD") throw new Error("not awaiting a discard");
  if (s.awaiting.kind === "REACT") {
    if (res.kind !== "REACT") throw new Error("must react");
    const reactor = actingSeat(s);
    const rp = s.players[reactor]!;
    const atk = s.awaiting.attack; // mid-attack per-target reaction vs pre-flip pending
    const attacker = atk ? atk.attackerSeat : s.pending!.attacker;
    const isSupport = !atk && s.pending!.kind === "SUPPORT";
    const redirected = atk ? atk.redirectedSeats : s.pending!.redirectedSeats;
    if (res.action === "pass") return;
    if (res.action === "towel") {
      if (!handHas(rp, "towel")) throw new Error("no Towel in hand");
      return;
    }
    if (isSupport) throw new Error("Redirect/Water Trap apply to attacks only");
    if (redirected.includes(reactor)) throw new Error("already used a discrete reaction this attack");
    if (res.action === "redirect") {
      if (!handHas(rp, "redirect")) throw new Error("no Redirect in hand");
      if (res.target === undefined || res.target === reactor) throw new Error("invalid Redirect target");
      const t = s.players[res.target];
      if (!t || t.out) throw new Error("Redirect target not a living player");
      // Mid-attack: never redirect onto a seat already in the splash list (it would
      // double-soak them); a non-targeted living player or the attacker is fine.
      if (atk && atk.targets.includes(res.target)) throw new Error("cannot redirect onto an existing splash target");
      return;
    }
    if (!handHas(rp, "watertrap")) throw new Error("no Water Trap in hand");
    if (s.players[attacker]!.out) throw new Error("cannot Water Trap a Storm Cloud's splash");
    return;
  }
  if (res.kind === "REACT") throw new Error("not awaiting a reaction");
  if (s.awaiting.kind === "EXTRA_THROW") {
    if (res.kind !== "EXTRA") throw new Error("must resolve the extra throw");
    if (res.action === "pass") return;
    const seat = actingSeat(s);
    const p = s.players[seat]!;
    if (res.target === undefined || res.target === seat) throw new Error("invalid extra-throw target");
    const t = s.players[res.target];
    if (!t || t.out) throw new Error("target not a living player");
    if (!p.statuses.quickHands && !handHas(p, "balloon")) throw new Error("no Water Balloon for the extra throw");
    if (res.soaker && !handHas(p, "soaker")) throw new Error("no Soaker Cannon in hand");
    return;
  }
  if (res.kind === "EXTRA") throw new Error("not awaiting an extra throw");
  // SPLASH_DRAW: only the attacker's DRAW_SPLASH is legal. Keep this branch + guard
  // BEFORE the legalResolutions() fallthrough below, whose matcher only accepts
  // DEFEND/ATTACKER_RESPOND (a DRAW_SPLASH would otherwise mis-report there).
  if (s.awaiting.kind === "SPLASH_DRAW") {
    if (res.kind !== "DRAW_SPLASH") throw new Error("must draw the splash");
    return;
  }
  if (res.kind === "DRAW_SPLASH") throw new Error("not awaiting a splash draw");
  if (s.awaiting.kind === "ROLL" || res.kind === "ROLL") {
    if (s.awaiting.kind !== res.kind) throw new Error("wrong time for the opening roll");
    return;
  }
  if (s.awaiting.kind === "POWER_SAVE" || res.kind === "POWER_SAVE") {
    if (res.kind !== "POWER_SAVE" || !legalResolutions(s).some((r) => r.kind === "POWER_SAVE" && r.use === res.use)) throw new Error("illegal rescue");
    return;
  }
  const allowed = legalResolutions(s);
  const ok = allowed.some((r) =>
    r.kind === res.kind &&
    (r.kind === "DEFEND"
      ? r.defense === (res as Extract<Resolution, { kind: "DEFEND" }>).defense
      : r.kind === "ATTACKER_RESPOND"
        ? r.respond === (res as Extract<Resolution, { kind: "ATTACKER_RESPOND" }>).respond
        : false),
  );
  if (!ok) throw new Error(`illegal resolution for await ${s.awaiting.kind}`);
}

export function isLegalMove(s: GameState, move: Move): boolean {
  try {
    validateMove(s, move);
    return true;
  } catch {
    return false;
  }
}

// ---- applying input ---------------------------------------------------------

/** Answer block and push prompts for whoever has nothing to play, so the table never waits
 *  on a choice with one option. Ends when someone has a real decision or the turn moves on. */
function skipEmptyPrompts(s: GameState): void {
  while (!s.over && (s.awaiting.kind === "DEFEND" || s.awaiting.kind === "ATTACKER_RESPOND")) {
    const atk = s.awaiting.attack!;
    // Never ask anyone to push through their own block (their throw came back at them).
    const own = s.awaiting.kind === "ATTACKER_RESPOND" && atk.attackerSeat === currentTarget(atk);
    const choices = legalResolutions(s);
    if (!own && (!s.options.autoPass || choices.length > 1)) return;
    const outcome = advanceLadder(s, choices[0]!); // always the pass
    if (outcome.resolved) resolveTarget(s, outcome.hit);
  }
}

export function applyMove(state: GameState, move: Move): ApplyResult {
  const r = reduceMove(state, move);
  skipEmptyPrompts(r.state);
  return { ...r, awaiting: r.state.awaiting };
}

export function applyResolution(state: GameState, res: Resolution): ApplyResult {
  if (res.kind === "ROLL") return applyRoll(state, actingSeat(state));
  const r = reduceResolution(state, res);
  skipEmptyPrompts(r.state);
  return { ...r, awaiting: r.state.awaiting };
}

/** One seat's opening roll (two dice). Everyone still to roll may go in any order; a tie
 *  for highest rolls again. The winner takes the first turn, everyone else an extra card. */
export function applyRoll(state: GameState, seat: number): ApplyResult {
  if (state.over || state.awaiting.kind !== "ROLL" || !state.awaiting.seats.includes(seat)) throw new Error("not awaiting this roll");
  const s = clone(state);
  s.reveals = [];
  s.events = [];
  const total = 2 + Math.floor(rand(s) * 6) + Math.floor(rand(s) * 6);
  s.rolls[seat]!.push(total);
  s.log.push(`${who(s, seat)} rolls ${total}`);
  emit(s, "roll", seat, -1, total, `🎲 ${who(s, seat)} rolls ${total}`);
  s.awaiting = { seats: s.awaiting.seats.filter((t) => t !== seat), kind: "ROLL" };
  if (s.awaiting.seats.length === 0) {
    // Only seats still tied for the lead rolled in the latest round.
    const round = Math.max(...s.rolls.map((r) => r.length));
    const inRound = s.players.map((p) => p.seat).filter((t) => s.rolls[t]!.length === round);
    const top = Math.max(...inRound.map((t) => s.rolls[t]![round - 1]!));
    const tied = inRound.filter((t) => s.rolls[t]![round - 1] === top);
    if (tied.length > 1) s.awaiting = { seats: tied, kind: "ROLL" };
    else beginPlay(s, tied[0]!);
  }
  return { state: s, awaiting: s.awaiting, events: s.events };
}

/** Start the game with `first` to play: everyone else gets 1 more card to even it out. */
export function beginPlay(s: GameState, first: number): void {
  for (const p of s.players) {
    if (p.seat === first) continue;
    // Never an Event: those only happen when drawn on a turn.
    let i = s.mainDeck.length - 1;
    while (i >= 0 && s.mainDeck[i]!.kind === "event") i -= 1;
    if (i >= 0) p.hand.push(s.mainDeck.splice(i, 1)[0]!);
  }
  startTurn(s, first);
}

function reduceMove(state: GameState, move: Move): ApplyResult {
  validateMove(state, move);
  const s = clone(state);
  trimLog(s);
  s.reveals = []; // a fresh reduce produces its own peeks
  s.events = []; // ...and its own public moments (granular; no coarse "moved" event)
  const seat = s.turnSeat;
  const events = s.events; // emit(...) helpers push onto s.events; returned as ApplyResult.events

  if (move.kind === "END_TURN") {
    const p = s.players[seat]!;
    if (!p.out && s.options.passDraw > 0) {
      emit(s, "draw", seat, -1, s.options.passDraw, `🎴 ${who(s, seat)} passes and draws a card`);
      drawAndTell(s, seat, s.options.passDraw); // may resolve an Event
    }
    endActiveTurn(s); // no-op if that Event ended the game
    return { state: s, awaiting: s.awaiting, events };
  }

  if (move.kind === "FIGHTER") {
    const p = s.players[seat]!;
    const f = FIGHTERS[p.fighter!];
    p.fighterUses -= 1;
    s.fighterMoved = true;
    emit(s, "fighter", seat, move.target ?? -1, 0, `${f.emoji} ${who(s, seat)} uses ${f.move}!`, p.fighter!);
    s.log.push(`${who(s, seat)} uses ${f.move}`);
    switch (p.fighter) {
      case "striker":
        gain(s, seat, "balloon", 2);
        p.statuses.cannonball = true;
        break;
      case "speedster":
        p.statuses.quickHands = true;
        drawAndTell(s, seat, 1); // may resolve an Event
        break;
      case "trickster":
        stealRandom(s, seat, move.target!, 1);
        break;
      case "survivor":
        healSeat(s, seat);
        break;
      case "tycoon":
        p.hand.push(takeFaceUp(s, move.cardId!));
        break;
    }
    if (p.out) endActiveTurn(s); // that Event soaked them; no-op if it ended the game
    return { state: s, awaiting: s.awaiting, events };
  }

  if (move.kind === "STORM_THROW") {
    // D5: the engine picks the target at random (no ganging up). The Storm Cloud
    // is the ladder attacker and may play Hit from its kept hand. The throw is free, so a
    // soaked player always has something to do.
    const targets = livingSeats(s);
    const target = targets[Math.floor(rand(s) * targets.length)]!;
    s.stormThrowsUsed += 1;
    s.log.push(`Storm Cloud ${who(s, seat)} splashes random target ${who(s, target)}`);
    startThrow(s, seat, target, { free: true });
    return { state: s, awaiting: s.awaiting, events };
  }

  if (move.kind === "FLASH_FLOOD") {
    // Auto-connects and soaks every opponent for 2 (blockable). Reuses the
    // multi-target machinery, so each opponent peels its own instance (R3) and
    // it is suppressed in Sudden-Death (multi-target).
    spendKind(s, seat, "flashflood");
    const targets = livingSeats(s).filter((t) => t !== seat);
    s.log.push(`${who(s, seat)} unleashes a Flash Flood on ${targets.length} opponents`);
    emit(s, "attack", seat, -1, 0, `🌧 ${who(s, seat)} unleashes a Flash Flood on everyone!`);
    launchAttack(s, seat, targets, "flashflood", FLASH_FLOOD_BLOCK, FLASH_FLOOD_DAMAGE, false, true);
    return { state: s, awaiting: s.awaiting, events };
  }

  if (move.kind === "PLAY_SUPPORT") {
    const supHand = s.players[seat]!.hand;
    const supIdx = supHand.findIndex((c) => c.kind === move.support);
    const [supCard] = supHand.splice(supIdx, 1);
    discardCard(s, supCard!);
    s.supportUsed = true;
    if (move.target !== undefined && TARGETED_SUPPORTS.has(move.support)) {
      // E11: a targeting Support opens a Towel window before it resolves.
      offerReaction(s, { kind: "SUPPORT", attacker: seat, target: move.target, support: move.support, redirectedSeats: [] });
    } else {
      applySupport(s, seat, move.support, move.target); // may draw (Backpack) -> resolve an Event
      if (s.over) {
        // game ended on a drawn Event; awaiting is already GAME_OVER
      } else if (s.players[seat]!.out) {
        endActiveTurn(s); // a Backpack-drawn Event soaked the player mid-turn
      } else {
        s.awaiting = { seats: [seat], kind: "MOVE" }; // Support does NOT end the turn
      }
    }
    return { state: s, awaiting: s.awaiting, events };
  }

  if (move.kind === "SHOP") {
    const hand = s.players[seat]!.hand;
    for (const id of move.sellIds) discardCard(s, hand.splice(hand.findIndex((c) => c.id === id), 1)[0]!);
    const bought = move.buyIds.map((id) => takeFaceUp(s, id));
    hand.push(...bought);
    s.shopped = true; // one visit per turn; the turn goes on
    // PUBLIC: the cards were face up, so everyone saw which ones went.
    const names = bought.map((c) => CARD_INFO[c.kind].label).join(", ");
    s.log.push(`${who(s, seat)} buys ${names}`);
    emit(s, "shop", seat, -1, bought.length, `🛍️ ${who(s, seat)} buys ${names}`, bought.length === 1 ? bought[0]!.kind : "");
    return { state: s, awaiting: s.awaiting, events };
  }

  // THROW / PLAY_BIG: spend the card(s) + modifiers, then run the attack machine.
  if (move.kind === "THROW") {
    startThrow(s, seat, move.target, move);
  } else {
    startBig(s, seat, move.target, move.big, !!move.soaker, move.spread);
  }
  return { state: s, awaiting: s.awaiting, events };
}

function reduceResolution(state: GameState, res: Resolution): ApplyResult {
  validateResolution(state, res);
  const s = clone(state);
  trimLog(s);
  s.reveals = [];
  s.events = [];
  const seat = actingSeat(s);
  const events = s.events; // emit(...) helpers push onto s.events; returned as ApplyResult.events
  if (res.kind === "DRAW_SPLASH") {
    resolveThrowFlip(s); // flip the committed throw in s.pendingFlip; resolves Miss/Hit
    return { state: s, awaiting: s.awaiting, events };
  }
  if (res.kind === "POWER_SAVE") {
    if (res.use === "pass") {
      s.pendingFlip = null;
      afterAttack(s, "basic");
    } else {
      spendKind(s, seat, res.use === "hit" ? "hit" : "wild");
      s.log.push(`${who(s, seat)} powers it through`);
      emit(s, "power", seat, s.pendingFlip!.target, 0, `💥 ${who(s, seat)} powers it through!`, "hit");
      launchFlip(s);
    }
    return { state: s, awaiting: s.awaiting, events };
  }
  if (res.kind === "DISCARD") {
    const hand = s.players[seat]!.hand;
    for (const id of res.cardIds) {
      const idx = hand.findIndex((c) => c.id === id);
      const [card] = hand.splice(idx, 1);
      discardCard(s, card!);
    }
    advanceTurn(s);
    return { state: s, awaiting: s.awaiting, events };
  }
  if (res.kind === "REACT") {
    // Per-target reaction DURING a multi-target attack (each victim peels only
    // its own instance — R3). Distinguished by an attack already in progress.
    if (s.awaiting.attack) {
      const atk = s.awaiting.attack;
      if (res.action === "pass") {
        s.awaiting = { seats: [currentTarget(atk)], kind: "DEFEND", attack: atk }; // to this target's ladder
        return { state: s, awaiting: s.awaiting, events };
      }
      if (res.action === "towel") {
        spendKind(s, seat, "towel");
        s.log.push(`${who(s, seat)} Towels their splash`);
        emit(s, "react", seat, -1, 0, `🧻 ${who(s, seat)} towels it away!`, "towel");
        nextTargetOrFinish(s); // THIS instance cancelled; the rest still land
        return { state: s, awaiting: s.awaiting, events };
      }
      atk.redirectedSeats.push(seat); // Redirect / Water Trap peel only this instance
      if (res.action === "redirect") {
        spendKind(s, seat, "redirect");
        atk.targets[atk.targetIdx] = res.target!;
        s.log.push(`${who(s, seat)} Redirects their splash to ${who(s, res.target!)}`);
        emit(s, "react", seat, res.target!, 0, `↪️ ${who(s, seat)} redirects it to ${who(s, res.target!)}!`, "redirect");
      } else {
        spendKind(s, seat, "watertrap");
        atk.targets[atk.targetIdx] = atk.attackerSeat; // bounce this instance to the attacker
        s.log.push(`${who(s, seat)} Water Traps their splash back at ${who(s, atk.attackerSeat)}`);
        emit(s, "react", seat, atk.attackerSeat, 0, `🪤 ${who(s, seat)} traps it back at ${who(s, atk.attackerSeat)}!`, "watertrap");
      }
      // The rerouted/bounced victim gets its OWN reaction window (bounded by the
      // once-per-seat redirectedSeats cap), mirroring the pre-flip pending path.
      s.awaiting = { seats: [currentTarget(atk)], kind: "DEFEND", attack: atk };
      maybeReactWindow(s);
      return { state: s, awaiting: s.awaiting, events };
    }
    const pa = s.pending!;
    if (res.action === "pass") {
      resolvePending(s);
      return { state: s, awaiting: s.awaiting, events };
    }
    if (res.action === "towel") {
      spendKind(s, seat, "towel"); // E11: cancel the targeting card outright
      s.log.push(`${who(s, seat)} Towels the ${pa.kind}`);
      emit(s, "react", seat, -1, 0, `🧻 ${who(s, seat)} towels it away!`, "towel");
      s.pending = null;
      if (pa.kind === "SUPPORT") s.awaiting = { seats: [pa.attacker], kind: "MOVE" };
      else afterAttack(s, pa.kind === "PLAY_BIG" ? pa.big! : "basic");
      return { state: s, awaiting: s.awaiting, events };
    }
    // Redirect / Water Trap on a SINGLE-target pre-flip pending: re-point or bounce
    // it, then re-open the window for the new target. (Spread attacks never use the
    // pending path — they open per-target windows directly.)
    pa.redirectedSeats.push(seat);
    if (res.action === "redirect") {
      spendKind(s, seat, "redirect");
      s.log.push(`${who(s, seat)} Redirects to ${who(s, res.target!)}`);
      emit(s, "react", seat, res.target!, 0, `↪️ ${who(s, seat)} redirects it to ${who(s, res.target!)}!`, "redirect");
      pa.target = res.target!;
    } else {
      spendKind(s, seat, "watertrap");
      s.log.push(`${who(s, seat)} Water Traps -> bounces to ${who(s, pa.attacker)}`);
      emit(s, "react", seat, pa.attacker, 0, `🪤 ${who(s, seat)} traps it back at ${who(s, pa.attacker)}!`, "watertrap");
      pa.target = pa.attacker; // the original attacker must now defend
      pa.attacker = seat; // the trapper's Hits resolve in the ladder
    }
    offerReaction(s, pa);
    return { state: s, awaiting: s.awaiting, events };
  }
  if (res.kind === "EXTRA") {
    if (res.action === "pass") {
      endActiveTurn(s); // E4: declined the extra throw
      return { state: s, awaiting: s.awaiting, events };
    }
    // Quick Hands goes first: its balloon is free. Otherwise spend a Rapid Fire.
    const { statuses } = s.players[seat]!;
    const free = statuses.quickHands;
    if (free) statuses.quickHands = false;
    else spendKind(s, seat, "rapidfire");
    startThrow(s, seat, res.target!, { soaker: res.soaker, free });
    return { state: s, awaiting: s.awaiting, events };
  }
  // Show the back and forth of a block, not only how it ends. Generic: which card stays secret.
  const { attackerSeat } = s.awaiting.attack!;
  if (res.kind === "ATTACKER_RESPOND" && res.respond !== "pass") {
    const target = currentTarget(s.awaiting.attack!);
    emit(s, "power", attackerSeat, target, 0, `💥 ${who(s, attackerSeat)} pushes through the block!`, "hit");
  }
  const outcome = advanceLadder(s, res);
  // A Wild ends the block at once and a Dodge doesn't, but nobody may see which it was, so both say this.
  const wild = res.kind === "DEFEND" && res.defense === "wild_miss";
  if (res.kind === "DEFEND" && (!outcome.resolved || wild)) emit(s, "dodge", seat, attackerSeat, 0, `🛡️ ${who(s, seat)} is blocking it!`);
  if (outcome.resolved) resolveTarget(s, outcome.hit);
  return { state: s, awaiting: s.awaiting, events };
}

export function isGameOver(s: GameState): boolean {
  return s.over;
}
