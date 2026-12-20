/**
 * Structural invariants for the Space Chase (v2) engine. Throws on the first
 * violation. Run after EVERY applyAction / removePlayer in the tests and the
 * fuzz, and (later) as the final gate of the save validator.
 *
 *   1. config: unique ids + colors, abilities unique unless duplicates allowed;
 *   2. per-player ranges (position, lost turns <= 3, uses, kept cards);
 *   3. card conservation: deck + discard + kept cards = the full deck;
 *   4. no two ships at rest on the same board space (bumps keep them apart);
 *   5. board validity;
 *   6. phase-aware soft-lock detector: a running game always has someone who
 *      can act, and prompts are consistent with the step queue.
 */
import { SC2_ABILITY_INFO, SC2_CARD_ID, SC2_FINISH, SC2_MAX_LOST_TURNS } from "../constants.js";
import { validateBoard } from "./board.js";
import { buildDeck, legalActions } from "./engine.js";
import type { GameState } from "./types.js";

function fail(msg: string): never {
  throw new Error(`Space Chase invariant: ${msg}`);
}

export function assertInvariants(s: GameState): void {
  const ids = new Set<string>();
  const colors = new Set<string>();
  const abilities = new Set<string>();
  for (const p of s.players) {
    if (ids.has(p.id)) fail(`duplicate player id ${p.id}`);
    ids.add(p.id);
    if (colors.has(p.colorScheme)) fail(`color ${p.colorScheme} used twice`);
    colors.add(p.colorScheme);
    if (p.ability) {
      if (!s.settings.abilitiesOn) fail("ability set while abilities are off");
      if (!s.settings.duplicateAbilities && abilities.has(p.ability)) fail(`ability ${p.ability} used twice`);
      abilities.add(p.ability);
      const max = SC2_ABILITY_INFO[p.ability].uses ?? 0;
      if (p.abilityUses < 0 || p.abilityUses > max) fail(`${p.id} ability uses ${p.abilityUses} out of range`);
    } else if (p.abilityUses !== 0) fail(`${p.id} has uses but no ability`);
    if (!Number.isInteger(p.position) || p.position < 0 || p.position > SC2_FINISH) fail(`${p.id} position ${p.position}`);
    if (p.position >= SC2_FINISH && !(s.phase === "over" && s.winner === p.id)) fail(`${p.id} finished but is not the winner`);
    if (p.lostTurns < 0 || p.lostTurns > SC2_MAX_LOST_TURNS) fail(`${p.id} lostTurns ${p.lostTurns}`);
    if (p.extraTurns < 0) fail(`${p.id} extraTurns ${p.extraTurns}`);
    if (p.gone && (p.position !== 0 || p.shield || p.spaceSuit)) fail(`${p.id} left but still has a position or cards`);
  }
  if (s.players.length < 2 || s.players.length > 6) fail(`player count ${s.players.length}`);

  // --- card conservation ---
  const expected = buildDeck(s.settings.disabledCards);
  const actual = [...s.deck, ...s.discard];
  for (const p of s.players) {
    if (p.shield) actual.push(SC2_CARD_ID.SHIELD_GENERATOR);
    if (p.spaceSuit) actual.push(SC2_CARD_ID.SPACE_SUIT);
  }
  if (actual.length !== expected.length) fail(`card count ${actual.length} != ${expected.length}`);
  const a = actual.slice().sort((x, y) => x - y);
  const e = expected.slice().sort((x, y) => x - y);
  for (let i = 0; i < a.length; i++) if (a[i] !== e[i]) fail("card multiset changed");
  const r = s.settings.deckReshuffles;
  if (r !== "unlimited" && s.reshufflesUsed > r) fail("too many reshuffles");

  // --- no two ships at rest on one board space ---
  if (s.queue.length === 0) {
    const seen = new Map<number, string>();
    for (const p of s.players) {
      if (p.gone || p.position <= 0 || p.position >= SC2_FINISH) continue;
      const other = seen.get(p.position);
      if (other) fail(`${p.id} and ${other} share space ${p.position}`);
      seen.set(p.position, p.id);
    }
  }

  const boardErrs = validateBoard(s.board);
  if (boardErrs.length) fail(`bad board: ${boardErrs.join("; ")}`);

  // --- phase-aware soft-lock detector ---
  const live = s.players.filter((p) => !p.gone);
  if (s.phase === "over") {
    if (s.awaiting) fail("game over but still awaiting");
    if (s.queue.length) fail("game over with queued steps");
    if (s.winner !== null && !live.some((p) => p.id === s.winner)) fail("winner is not a live player");
    if (s.winner === null && s.winReason !== "abandoned") fail("no winner");
    return;
  }
  if (s.winner !== null) fail("winner set while playing");
  if (s.phase === "rolloff") {
    if (s.rolloff.pending.length === 0) fail("roll-off with nobody to roll");
    for (const id of s.rolloff.pending) if (!live.some((p) => p.id === id)) fail(`roll-off waits on ${id}`);
    return;
  }
  // playing
  if (live.length < 2) fail("playing with fewer than 2 players");
  for (const p of live) if (!s.turnOrder.includes(p.id)) fail(`${p.id} missing from turn order`);
  if (s.round < 1 || s.round > s.settings.turnLimit) fail(`round ${s.round}`);
  if (!s.turn) fail("playing without a current turn");
  const cur = s.players.find((p) => p.id === s.turn!.playerId);
  if (!cur || cur.gone) fail("current player missing");
  if (s.turnOrder[s.currentIdx] !== cur.id) fail("currentIdx does not point at the current player");
  const aw = s.awaiting;
  if (!aw) fail("playing but nobody is awaited");
  if (aw.kind === "shield") {
    if (s.queue.length === 0) fail("shield prompt without a pending step");
    const holder = s.players.find((p) => p.id === aw.playerId);
    if (!holder?.shield) fail("shield prompt for a player without a shield");
  } else {
    if (aw.playerId !== cur.id) fail("a non-current player is awaited outside a shield prompt");
    if (s.queue.length !== 0) fail(`prompt ${aw.kind} with queued steps`);
  }
  if (legalActions(s, aw.playerId).length === 0) fail(`soft-lock: ${aw.playerId} (${aw.kind}) has no legal action`);
}
