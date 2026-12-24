/**
 * How long each public game moment takes to show on screen, shared by the
 * client (it paces its animations by this) and the room (it waits this long
 * before a computer acts or a player's countdown starts). One table, so the
 * two can never drift apart.
 */
export type SC2Speed = "normal" | "fast" | "turbo";

export const SC2_SPEED_FACTOR: Record<SC2Speed, number> = { normal: 1, fast: 0.6, turbo: 0.3 };

/** How long the dice tumble before they land; the rest of the roll's time shows the result. */
export const SC2_TUMBLE_SHARE = 0.4;

/**
 * The longest a card stays up for a person to read before the race moves on
 * without their OK. Everyone waits together, so it is kept short.
 */
export const SC2_CARD_WAIT_MS: Record<SC2Speed, number> = { normal: 8000, fast: 6000, turbo: 4000 };

/** Per-space hop time when a ship moves along the track (normal speed). */
export const SC2_HOP_MS = 170;
/** Longest a single hop-by-hop move may take (normal speed). */
export const SC2_MAX_HOP_MOVE_MS = 4000;

/** The fields of a public event that its timing depends on. */
export interface SC2PacedEvent {
  type: string;
  from: number;
  to: number;
  /** MOVE: the move reason ("dice", "card", "tube", "black_hole", ...). */
  detail: string;
  /** LOSE_TURNS: how many. CARD_DRAWN: the longest it may stay up (already at game speed). */
  amount?: number;
}

const FIXED_MS: Record<string, number> = {
  ROLLOFF_ROLL: 1800,
  ROLLOFF_TIE: 1500,
  TURN_ORDER: 2000,
  ROUND_START: 900,
  FINAL_ROUND: 1600,
  TURN_START: 250,
  TURN_SKIPPED: 1300,
  DICE: 2100,
  DOUBLES: 1100,
  BUMP: 1600,
  SWAP: 1200,
  CARD_DRAWN: 2800,
  CARD_KEPT: 900,
  KEPT_CARD_USED: 900,
  SUIT_DOUBLED: 1100,
  LOSE_TURNS: 1100,
  EXTRA_TURNS: 1100,
  ABILITY: 1400,
  CHOICE: 900,
  BLOCK: 1500,
  SHIELD_KEPT: 900,
  SATELLITE_REORDERED: 1000,
  NO_EFFECT: 1100,
  DECK_RESHUFFLED: 1500,
  DECK_EMPTY: 1500,
  TIEBREAK_START: 1500,
  PLAYER_LEFT: 1500,
  GAME_OVER: 1500,
};

/** Normal-speed time for a MOVE, by how the ship travels. */
export function sc2MoveMs(from: number, to: number, reason: string): number {
  switch (reason) {
    case "tube":
      return 1300;
    case "black_hole":
    case "black_hole_surfer":
      return 1500;
    case "teleport":
      return 900;
    case "tube_rider":
      return 600;
    default: {
      const hops = Math.abs(to - from);
      if (hops === 0) return 300;
      return Math.min(SC2_MAX_HOP_MOVE_MS, 250 + hops * SC2_HOP_MS);
    }
  }
}

/** Full-screen scenes, saved for the big moments so they stay exciting. */
export type SC2Cutscene = "back_to_start" | "black_hole" | "boost_tube" | "emp_blast" | "ship_down" | "teleport";
export const SC2_CUTSCENE_MS = 1700;
/** A tube ride or black-hole fall this long gets a scene. */
export const SC2_BIG_RIDE = 20;

/** The scene that plays before an event's board animation, or null (always null on Turbo). */
export function sc2CutsceneFor(e: SC2PacedEvent, speed: string): SC2Cutscene | null {
  if (speed === "turbo") return null;
  switch (e.type) {
    case "BUMP":
      return "back_to_start";
    case "SWAP":
      return "teleport";
    case "ABILITY":
      return e.detail === "emp_blast" ? "emp_blast" : null;
    case "LOSE_TURNS":
      return (e.amount ?? 0) >= 2 ? "ship_down" : null;
    case "MOVE":
      if (e.detail === "teleport" && e.to <= 0 && e.from > 0) return "back_to_start";
      if (Math.abs(e.to - e.from) < SC2_BIG_RIDE) return null;
      return e.detail === "tube" ? "boost_tube" : e.detail === "black_hole" ? "black_hole" : null;
    default:
      return null;
  }
}

/** On-screen time for one event at the given game speed (ms). */
export function sc2EventMs(e: SC2PacedEvent, speed: string): number {
  const board = e.type === "MOVE" ? sc2MoveMs(e.from, e.to, e.detail) : (FIXED_MS[e.type] ?? 900);
  if (e.type === "CARD_DRAWN" && (e.amount ?? 0) > 0) return Math.max(e.amount!, sc2CardMinMs(speed));
  const base = board + (sc2CutsceneFor(e, speed) ? SC2_CUTSCENE_MS : 0);
  return Math.round(base * (SC2_SPEED_FACTOR[speed as SC2Speed] ?? 1));
}

/** Every card stays up at least this long, however fast its drawer says OK. */
export function sc2CardMinMs(speed: string): number {
  return Math.round(FIXED_MS.CARD_DRAWN! * (SC2_SPEED_FACTOR[speed as SC2Speed] ?? 1));
}
