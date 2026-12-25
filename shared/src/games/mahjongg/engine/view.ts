/** What one person at the table can fairly see, and what follows from it. */
import { getCard } from "./cards.js";
import { openNeeds, visibleTiles } from "./matcher.js";
import { copies, JOKER, KINDS, type Tile } from "./tiles.js";
import type { Action, GameState, Seat, SeatView } from "./types.js";

export const rightOf = (seat: Seat): Seat => (seat + 1) % 4;
/** 1 = plays next after `from`, 2, 3. */
export const turnsAfter = (from: Seat, seat: Seat): number => (seat - from + 4) % 4;

export function isAsked(s: GameState, seat: Seat): boolean {
  switch (s.phase) {
    case "CHARLESTON":
    case "COURTESY":
      return !s.charleston.chosen[seat];
    case "VOTE":
      return s.charleston.votes[seat] === null;
    case "DRAW":
    case "TURN":
      return s.turn.seat === seat;
    case "CALL":
      return s.window!.asked.includes(seat) && !s.window!.answers[seat];
    case "HAND_OVER":
      return !s.ready[seat];
    default:
      return false;
  }
}

function answerOf(s: GameState, seat: Seat): Action | null {
  const tiles = s.charleston.chosen[seat];
  if (s.phase === "CHARLESTON") return tiles ? { type: "PASS", tiles } : null;
  if (s.phase === "COURTESY") return tiles ? { type: "COURTESY", tiles } : null;
  if (s.phase === "VOTE") return s.charleston.votes[seat] === null ? null : { type: "VOTE", again: s.charleston.votes[seat]! };
  if (s.phase === "CALL") return s.window!.answers[seat] ?? null;
  return null;
}

/** The ONLY door from the hidden state to a player, a helper or a computer player. */
export function viewOf(s: GameState, seat: Seat): SeatView {
  const me = s.seats[seat]!;
  return {
    seat,
    options: s.options,
    phase: s.phase,
    hand: s.hand,
    east: s.east,
    wallCount: s.wall.length,
    rack: me.rack,
    passes: me.passes,
    seats: s.seats.map((p) => ({ name: p.name, exposures: p.exposures, count: p.rack.length, dead: p.dead, score: p.score })),
    discards: s.discards,
    charlestonStep: s.charleston.step,
    turn: { seat: s.turn.seat, via: s.turn.via, gotJokers: s.turn.gotJokers },
    window: s.window && { from: s.window.from, tile: s.window.tile, waits: s.window.waits },
    asked: isAsked(s, seat),
    answer: answerOf(s, seat),
  };
}

/**
 * How many copies of each kind you can't see: they're in the wall or on somebody's rack.
 * A tile you passed on isn't in your rack any more, so it counts as unseen.
 */
export function unseen(view: SeatView): number[] {
  const seen = visibleTiles(view.discards, view.seats.flatMap((p) => p.exposures));
  for (const t of view.rack) seen[t]!++;
  return Array.from({ length: KINDS }, (_, t) => copies(t) - seen[t]!);
}

/** Tiles nobody can get any more, and the jokers that can still turn up. */
export function goneTiles(view: Pick<SeatView, "seats" | "discards">): { gone: number[]; loose: number } {
  const gone = visibleTiles(view.discards, view.seats.flatMap((p) => p.exposures));
  const loose = copies(JOKER) - view.discards.filter((d) => d.tile === JOKER).length;
  return { gone, loose };
}

/** The next living player to the right. */
export function nextAlive(seats: readonly { dead: boolean }[], after: Seat): Seat {
  let seat = rightOf(after);
  while (seats[seat]!.dead && seat !== after) seat = rightOf(seat);
  return seat;
}

/**
 * From what everybody can see: can this player's hand still be won? It's dead when the
 * exposures fit no hand, or when every hand they fit needs a pair or a single whose tiles
 * already lie on the table. Groups of three or more never count: jokers could fill them.
 */
export function handLooksAlive(view: Pick<SeatView, "seats" | "discards" | "options" | "window">, seat: Seat): boolean {
  // The tile everybody is deciding about isn't gone yet: it may be just what they need.
  const open = view.window && view.window.from !== seat;
  const seen = visibleTiles(open ? view.discards.slice(0, -1) : view.discards, view.seats.flatMap((p) => p.exposures));
  return openNeeds(getCard(view.options.cardId), view.seats[seat]!.exposures).some((need) => need.tiles.every((t, i) => copies(t) - seen[t]! >= need.real[i]!));
}
