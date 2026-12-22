// Deck helpers shared by engine.ts and attack.ts (kept here to avoid an
// engine <-> attack import cycle). Both decks reshuffle their own discard when
// empty, using the game's deterministic RNG stream.

import { WF_FACE_UP, WF_STACK_IDS } from "../constants.js";
import { rand, shuffleInPlace } from "./rng.js";
import type { Card, CardKind, GameState, SplashCard } from "./types.js";

/** Route a played card to the right pile: main-deck cards (ids 1..mainIdMax) and
 *  resolved Events go to the main discard (they reshuffle back — D3); shop/big/
 *  injected cards go to the usedPile (removed from circulation, never recycled). */
export function discardCard(s: GameState, card: Card): void {
  if (card.kind === "event" || (card.id >= 1 && card.id <= s.mainIdMax)) s.mainDiscard.push(card);
  else s.usedPile.push(card);
}

/** Draw one card from the main deck, reshuffling the discard if needed.
 *  Returns null only if the entire main pool is somehow exhausted. */
export function drawMainCard(s: GameState): Card | null {
  if (s.mainDeck.length === 0) {
    if (s.mainDiscard.length === 0) return null;
    s.mainDeck = s.mainDiscard;
    s.mainDiscard = [];
    shuffleInPlace(s.mainDeck, s);
  }
  return s.mainDeck.pop() ?? null;
}

/** Take one card of a kind out of the main deck, or its discard; null if there is none. */
export function takeOfKind(s: GameState, kind: CardKind): Card | null {
  for (const pile of [s.mainDeck, s.mainDiscard]) {
    const i = pile.findIndex((c) => c.kind === kind);
    if (i >= 0) return pile.splice(i, 1)[0]!;
  }
  return null;
}

/** Take a face-down card from the bottom of a random stall (or the last face-up ones once
 *  that is all that's left); null if the shop is empty. Only the receiver learns which. */
export function takeMysteryGear(s: GameState): Card | null {
  const stocked = WF_STACK_IDS.filter((st) => s.stacks[st].length > 0);
  const hidden = stocked.filter((st) => s.stacks[st].length > WF_FACE_UP);
  const from = hidden.length > 0 ? hidden : stocked;
  if (from.length === 0) return null;
  return s.stacks[from[Math.floor(rand(s) * from.length)]!].shift()!;
}

/** Flip the top Splash card (reshuffling its discard if empty). The flipped card
 *  is immediately discarded — it never enters a hand. */
export function flipSplash(s: GameState): SplashCard {
  if (s.splashPile.length === 0) {
    s.splashPile = s.splashDiscard;
    s.splashDiscard = [];
    shuffleInPlace(s.splashPile, s);
  }
  const card = s.splashPile.pop();
  if (card === undefined) throw new Error("splash pile empty (splashHit + splashMiss must be >= 1)");
  s.splashDiscard.push(card);
  return card;
}
