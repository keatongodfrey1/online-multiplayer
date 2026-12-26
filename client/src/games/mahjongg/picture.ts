/**
 * What the screen shows right now. The server's state is always ahead: the table plays the
 * events one by one, and each one changes the picture here, so tiles can be seen to move.
 * After the last event the picture is simply made equal to the state.
 */
import { MahjonggEngine as M, type MahjonggState, parseResult } from "@backbone/shared";

export interface PictureSeat {
  name: string;
  exposures: M.Exposure[];
  count: number;
  score: number;
  dead: boolean;
  computer: boolean;
  away: boolean;
  choosing: boolean;
  emblem: M.Tile;
}
export interface Picture {
  me: M.Seat;
  phase: M.Phase;
  hand: number;
  hands: number;
  east: M.Seat;
  dice: number[];
  wall: number;
  seats: PictureSeat[];
  /** My rack, without the tile I have just drawn. */
  rack: M.Tile[];
  /** Drawn, and still lying in front of the rack. */
  drawn: M.Tile | null;
  discards: M.Discard[];
  turn: M.Seat;
  live: { from: M.Seat; tile: M.Tile; waits: boolean[] } | null;
  official: boolean;
  result: M.HandResult | null;
}

export function pictureOf(state: MahjonggState, view: M.SeatView): Picture {
  return {
    me: view.seat,
    phase: view.phase,
    hand: view.hand,
    hands: view.options.hands,
    east: view.east,
    dice: [...state.dice],
    wall: view.wallCount,
    seats: view.seats.map((s, i) => {
      const seat = state.seats[i]!;
      const player = state.players.get(seat.sessionId) as { connected: boolean; isBot: boolean; emblem?: number } | undefined;
      return {
        name: s.name, exposures: s.exposures.map((e) => ({ ...e, tiles: [...e.tiles] })), count: s.count, score: s.score, dead: s.dead,
        computer: player?.isBot !== false, away: player !== undefined && !player.connected, choosing: seat.choosing, emblem: player?.emblem ?? M.FLOWER,
      };
    }),
    rack: [...view.rack],
    drawn: null,
    discards: view.discards.map((d) => ({ ...d })),
    turn: view.turn.seat,
    live: view.window ? { ...view.window, waits: [...view.window.waits] } : null,
    official: !view.options.safetyNet,
    result: parseResult(state),
  };
}

/** The discard nobody took goes to its place among the used tiles. */
export function settled(p: Picture): Picture {
  return { ...p, live: null };
}

/** Does this event still belong to the discard that lies there, or must that one be put away first? */
export function keepsLive(p: Picture, e: M.GameEvent): boolean {
  if (e.type === "CALLED" || e.type === "TOOK_BACK" || e.type === "WAITED" || e.type === "OUTRANKED" || e.type === "FALSE_MAHJONGG" || e.type === "DIED" || e.type === "BAD_CHALLENGE") return true;
  return e.type === "HAND_OVER" && e.result.win !== null && e.result.win.from >= 0 && p.live !== null;
}

/** The picture after one event. `end` is the real state now: only it knows my own tiles. */
export function after(p: Picture, e: M.GameEvent, end: Picture): Picture {
  const seats = p.seats.map((s) => ({ ...s }));
  const next: Picture = { ...p, seats };
  switch (e.type) {
    case "DREW":
      next.wall--;
      next.turn = e.seat;
      next.live = null;
      next.phase = "TURN";
      seats[e.seat]!.count++;
      if (e.seat === p.me && end.rack.length > p.rack.length) next.drawn = end.rack[end.rack.length - 1]!;
      return next;
    case "DISCARDED": {
      seats[e.seat]!.count--;
      next.discards = [...p.discards, { seat: e.seat, tile: e.tile, calledBy: -1 }];
      next.live = e.tile === M.JOKER ? null : { from: e.seat, tile: e.tile, waits: [false, false, false, false] };
      next.phase = "CALL";
      if (e.seat === p.me) {
        const all = p.drawn === null ? p.rack : [...p.rack, p.drawn];
        next.rack = M.without(all, [e.tile]) ?? end.rack;
        next.drawn = null;
      }
      return next;
    }
    case "WAITED":
      if (p.live) next.live = { ...p.live, waits: p.live.waits.map((w, i) => w || i === e.seat) };
      return next;
    case "TOOK_BACK":
      seats[e.seat]!.count++;
      next.discards = p.discards.slice(0, -1);
      next.live = null;
      next.turn = e.seat;
      next.phase = "TURN";
      if (e.seat === p.me) next.rack = [...end.rack];
      return next;
    case "CALLED":
      seats[e.seat]!.exposures = [...seats[e.seat]!.exposures, { tile: e.tile, tiles: [...e.tiles], from: e.from }];
      seats[e.seat]!.count -= e.tiles.length - 1;
      next.discards = p.discards.map((d, i) => (i === p.discards.length - 1 ? { ...d, calledBy: e.seat } : d));
      next.live = null;
      next.turn = e.seat;
      next.phase = "TURN";
      if (e.seat === p.me) next.rack = M.without(p.rack, e.tiles.slice(1)) ?? [...end.rack];
      return next;
    case "UNCALLED": {
      const back = seats[e.seat]!.exposures.at(-1)?.tiles.length ?? 1;
      seats[e.seat]!.exposures = seats[e.seat]!.exposures.slice(0, -1);
      seats[e.seat]!.count += back - 1;
      next.discards = p.discards.map((d, i) => (i === p.discards.length - 1 ? { ...d, calledBy: -1 } : d));
      next.live = { from: e.from, tile: e.tile, waits: [false, false, false, false] };
      next.turn = e.from;
      next.phase = "CALL";
      if (e.seat === p.me) next.rack = [...end.rack];
      return next;
    }
    case "CHANGED": {
      const seat = seats[e.seat]!;
      const before = seat.exposures[e.exposure]?.tiles.length ?? e.tiles.length;
      seat.exposures = seat.exposures.map((x, i) => (i === e.exposure ? { ...x, tiles: [...e.tiles] } : x));
      seat.count += before - e.tiles.length;
      if (e.seat === p.me) next.rack = [...end.rack];
      return next;
    }
    case "EXCHANGED": {
      const owner = seats[e.owner]!;
      owner.exposures = owner.exposures.map((x, i) => {
        if (i !== e.exposure) return x;
        const at = x.tiles.lastIndexOf(M.JOKER);
        return { ...x, tiles: x.tiles.map((t, j) => (j === at ? e.tile : t)) };
      });
      if (e.seat === p.me) {
        next.rack = [...end.rack];
        next.drawn = null;
      }
      return next;
    }
    default:
      // Passes, the deal and the end of a hand change everything at once.
      return { ...end, live: keepsLive(p, e) ? (end.live ?? null) : null };
  }
}

/** Which seat this is from where I sit: 0 me, 1 right, 2 across, 3 left. */
export const fromMe = (me: M.Seat, seat: M.Seat): 0 | 1 | 2 | 3 => ((seat - me + 4) % 4) as 0 | 1 | 2 | 3;
export const WHERE = ["", "right", "across", "left"] as const;

/** How many of each kind everybody can see: used ones and the groups on racks. */
export function seenTiles(p: Picture): number[] {
  const seen = new Array<number>(M.KINDS).fill(0);
  p.discards.forEach((d, i) => d.calledBy < 0 && !(p.live && i === p.discards.length - 1) && seen[d.tile]!++);
  for (const s of p.seats) for (const e of s.exposures) for (const t of e.tiles) seen[t]!++;
  return seen;
}

/** Two or more of one kind are used by now: time to explain the brass dots. */
export function goneSoon(view: Pick<M.SeatView, "discards">): boolean {
  const used = M.countTiles(view.discards.filter((d) => d.calledBy < 0).map((d) => d.tile));
  return used.some((n) => n > 1);
}
