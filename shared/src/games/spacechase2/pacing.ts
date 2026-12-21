/**
 * How long each public game moment takes to show on screen, shared by the
 * client (it paces its animations by this) and the room (it waits this long
 * before a computer acts or a player's countdown starts). One table, so the
 * two can never drift apart.
 */
export type SC2Speed = "normal" | "fast" | "turbo";

export const SC2_SPEED_FACTOR: Record<SC2Speed, number> = { normal: 1, fast: 0.6, turbo: 0.3 };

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
}

const FIXED_MS: Record<string, number> = {
  ROLLOFF_ROLL: 1400,
  ROLLOFF_TIE: 1500,
  TURN_ORDER: 2000,
  ROUND_START: 900,
  FINAL_ROUND: 1600,
  TURN_START: 250,
  TURN_SKIPPED: 1300,
  DICE: 1400,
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

/** On-screen time for one event at the given game speed (ms). */
export function sc2EventMs(e: SC2PacedEvent, speed: string): number {
  const base = e.type === "MOVE" ? sc2MoveMs(e.from, e.to, e.detail) : (FIXED_MS[e.type] ?? 900);
  return Math.round(base * (SC2_SPEED_FACTOR[speed as SC2Speed] ?? 1));
}
