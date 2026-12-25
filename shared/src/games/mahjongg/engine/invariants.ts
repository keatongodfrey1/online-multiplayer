/** Things that must always be true. Tests run this after every action; loading a save runs it once. */
import { canSettle, waitingFor } from "./engine.js";
import { isGoodExposure } from "./matcher.js";
import { copies, countTiles, JOKER, KINDS, TOTAL_TILES } from "./tiles.js";
import type { GameState } from "./types.js";

export function assertInvariants(s: GameState): void {
  const fail = (what: string): never => {
    throw new Error(`mah jongg invariant: ${what} (hand ${s.hand}, ${s.phase})`);
  };
  // Every tile is in exactly one place.
  const loose = s.discards.filter((d) => d.calledBy < 0).map((d) => d.tile);
  const all = [...s.wall, ...loose, ...s.seats.flatMap((p) => [...p.rack, ...p.exposures.flatMap((e) => e.tiles)])];
  if (all.length !== TOTAL_TILES) fail(`${all.length} tiles`);
  const counts = countTiles(all);
  for (let t = 0; t < KINDS; t++) if (counts[t] !== copies(t)) fail(`${counts[t]} of tile ${t}`);

  if (s.seats.reduce((n, p) => n + p.score, 0) !== 0) fail("scores don't add up to 0");
  if (s.hand < 1 || s.hand > s.options.hands) fail("hand number");
  if (s.options.safetyNet && s.seats.some((p) => p.dead)) fail("a dead hand at a safe table");

  const over = s.phase === "HAND_OVER" || s.phase === "MATCH_OVER";
  if (over !== (s.result !== null)) fail("result");
  if ((s.phase === "CALL") !== (s.window !== null)) fail("window");
  const passing = s.phase === "CHARLESTON" || s.phase === "VOTE" || s.phase === "COURTESY";
  s.seats.forEach((p, seat) => {
    if (s.options.safetyNet && !p.exposures.every(isGoodExposure)) fail("a wrong exposure at a safe table");
    if (p.dead || over) return;
    const held = p.rack.length + p.exposures.reduce((n, e) => n + e.tiles.length, 0);
    const want = (passing ? seat === s.east : s.phase === "TURN" && s.turn.seat === seat) ? 14 : 13;
    if (held !== want) fail(`seat ${seat} holds ${held}, not ${want}`);
  });
  if ((s.phase === "TURN" || s.phase === "DRAW") && s.seats[s.turn.seat]!.dead) fail("a dead player's turn");
  if (s.window) {
    if (s.window.tile === JOKER) fail("a window nobody can use");
    if (s.discards[s.discards.length - 1]?.tile !== s.window.tile) fail("the window isn't about the last discard");
    if (s.window.asked.some((x) => x === s.window!.from || s.seats[x]!.dead)) fail("asking the wrong player");
  }
  if (s.phase === "DRAW" && !s.wall.length) fail("nothing to draw");
  if (s.phase !== "MATCH_OVER" && !waitingFor(s).length && !canSettle(s)) fail("nobody can act");
}
