/**
 * Our own cards of winning hands. Written for this game: they are NOT the National
 * Mah Jongg League's card, or anybody else's, and must never be checked against or
 * filled from one. They speak the same language on purpose: the usual sections, notes and
 * X and C, so that somebody who can read ours can read a real one. The format is explained in card.ts.
 */
import { buildCard, type Card, type CardData, type HandLine } from "./card.js";

export const NOT_AFFILIATED =
  "This game and its cards are our own. They aren't affiliated with, or endorsed by, the National Mah Jongg League. To play in a League game you need the League's current card.";

/** The year in "This Year" (four digits: any zero is a soap). */
export const CARD_YEAR = 2027;

/** Hands on both cards, so what you learn on the small card still works on the big one. */
const SHARED = {
  petals: { id: "petals", name: "Petals and Steps", groups: "4:F 3:na 4:n+1b 3:n+2c", points: 25, tip: "Three numbers in a row, each in a different suit, with four flowers." },
  handoff: { id: "handoff", name: "The Handoff", groups: "4:na 3:n+1a 3:n+1b 4:n+2b", points: 25, tip: "Start in one suit, then hand over to another at the middle number." },
  lookalikes: { id: "triplets", name: "Triplets", groups: "4:na 4:nb 3:nc 3:F", points: 25, tip: "The same number in all three suits, with three flowers." },
  twoDragons: { id: "two-dragons", name: "Two Dragons", groups: "3:na 3:nb 4:Da 4:Db", points: 30, tip: "One number in two suits, each with the dragon of its own suit." },
  leapfrog: { id: "leapfrog", name: "Leapfrog", groups: "2:F 3:2a 3:4b 3:6a 3:8b", points: 25, tip: "2, 4, 6, 8, hopping between two suits." },
  evenSplit: { id: "even-split", name: "Even Split", groups: "3:2a 3:4a 3:6b 3:8b 2:Dc", points: 30, tip: "2 and 4 in one suit, 6 and 8 in another, and the third suit's dragons." },
  oddEnds: { id: "odd-ends", name: "Odd Ends", groups: "3:1a 3:3a 2:5c 3:7b 3:9b", points: 30, tip: "1s and 3s in one suit, 7s and 9s in another, and a pair of 5s in the third." },
  threeSixNine: { id: "tea-for-three", name: "Tea for Three", groups: "3:3a 4:6b 3:9c 4:F", points: 25, tip: "3, 6 and 9, each in its own suit, with four flowers." },
  crosswind: { id: "crosswind", name: "Crosswind", groups: "4:E 4:W 3:na 3:nb", points: 30, tip: "East and West, with one number in two suits." },
} satisfies Record<string, HandLine>;

const LANTERN: CardData = {
  id: "lantern",
  name: "The Lantern Card",
  about: "The full card: 50 hands in nine sections.",
  sections: [
    {
      id: "year",
      name: String(CARD_YEAR),
      about: "Hands that spell the year. The soap is the zero.",
      hands: [
        { id: "fireworks", name: "Fireworks", groups: "4:F 1:2a 1:0 1:2a 1:7a 3:2b 3:7c", points: 35, tip: "The year in one suit, then its 2s and 7s in the other two." },
        { id: "midnight", name: "Midnight", groups: "4:0 2:2a 3:7a 2:2b 3:7b", points: 40, tip: "All four soaps as zeros, with 2s and 7s in two suits." },
        { id: "new-calendar", name: "New Calendar", groups: "4:F 2:2a 2:0 2:7a 2:2b 2:7b", concealed: true, points: 50, tip: "Pairs of the year's digits in two suits. Hidden until you win." },
      ],
    },
    {
      id: "evens",
      name: "2468",
      about: "Only 2, 4, 6 and 8.",
      hands: [
        SHARED.leapfrog,
        { id: "middle-ground", name: "Middle Ground", groups: "3:4a 3:6a 4:Da 4:Db", points: 30, tip: "4s and 6s in one suit, their dragon, and one more dragon." },
        { id: "bookends", name: "Bookends", groups: "4:F 3:2a 3:8a 4:Db", points: 30, tip: "2s and 8s of one suit, with the dragon of another." },
        SHARED.evenSplit,
        { id: "double-six", name: "Double Six", groups: "2:F 3:6a 3:6b 3:2c 3:4c", points: 30, tip: "6s in two suits. The third suit has 2s and 4s." },
        { id: "even-pour", name: "Even Pour", groups: "3:2a 3:4a 3:6a 3:8a 2:0", concealed: true, points: 40, tip: "2, 4, 6, 8 all in one suit, and a pair of soaps." },
      ],
    },
    {
      id: "alike",
      name: "Any Like Numbers",
      about: "One number, in more than one suit. Pick any number.",
      hands: [
        SHARED.lookalikes,
        SHARED.twoDragons,
        { id: "third-wheel", name: "Third Wheel", groups: "4:na 4:nb 2:nc 4:Dc", points: 30, tip: "One number in all three suits, with the dragon of the pair's suit." },
        { id: "compass", name: "Compass", groups: "4:na 4:nb 2:nc 1:N 1:E 1:W 1:S", points: 40, tip: "One number in all three suits, and one of each wind." },
        { id: "bouquet", name: "Bouquet", groups: "2:na 2:nb 2:nc 4:F 4:Da", concealed: true, points: 45, tip: "Three pairs of one number, flowers and a dragon." },
      ],
    },
    {
      id: "fives",
      name: "Quints",
      about: "Groups of five or six. There are only four of most tiles, so you need jokers.",
      hands: [
        { id: "two-hands", name: "Two Hands", groups: "5:na 5:n+1b 4:F", points: 40, tip: "Two neighbours in different suits, five of each." },
        { id: "gale", name: "Gale", groups: "5:V 5:Da 4:na", points: 45, tip: "Five of a wind and five of a dragon, with a number in the dragon's suit." },
        { id: "bridge", name: "The Bridge", groups: "2:na 5:n+1a 5:n+2a 2:n+3a", points: 50, tip: "Four in a row in one suit. The pairs at the ends need real tiles." },
        { id: "garland", name: "Garland", groups: "5:F 4:na 5:n+1a", points: 40, tip: "Five flowers. There are eight in the set, so they're easier than they look." },
        { id: "six-pack", name: "Six Pack", groups: "6:na 4:nb 4:F", points: 45, tip: "Six of one tile: that's at least two jokers." },
      ],
    },
    {
      id: "steps",
      name: "Consecutive Run",
      about: "Numbers in a row. Start on any number that fits.",
      hands: [
        SHARED.petals,
        SHARED.handoff,
        { id: "garden-path", name: "Garden Path", groups: "4:na 4:n+1a 3:n+2b 3:n+3b", points: 25, tip: "Four numbers in a row, two in one suit and two in another." },
        { id: "borrowed-dragon", name: "Borrowed Dragon", groups: "2:na 4:n+1a 4:n+2a 4:Db", points: 30, tip: "Three in a row in one suit, with a dragon that isn't theirs." },
        { id: "valley", name: "The Valley", groups: "3:na 2:n+1a 4:n+2a 2:n+3a 3:n+4a", points: 35, tip: "Five numbers in a row in one suit, with two pairs." },
        { id: "spiral-stairs", name: "Spiral Stairs", groups: "4:na 3:n+1b 4:n+2c 3:n+3a", points: 30, tip: "Four in a row, taking the suits in turn." },
        { id: "zigzag", name: "Zigzag", groups: "4:na 2:n+1b 4:n+2a 4:Db", points: 30, tip: "The middle number and the dragon share the other suit." },
        { id: "straight-up", name: "Straight Up", groups: "4:na 3:n+1a 3:n+2a 4:n+3a", concealed: true, points: 40, tip: "Four in a row in one suit, hidden until you win." },
      ],
    },
    {
      id: "odds",
      name: "13579",
      about: "Only 1, 3, 5, 7 and 9.",
      hands: [
        SHARED.oddEnds,
        { id: "high-low", name: "High and Low", groups: "2:F 3:1a 3:5b 3:9a 3:Dc", points: 25, tip: "1s and 9s around 5s of another suit, with the third suit's dragon." },
        { id: "inner-odds", name: "Inner Odds", groups: "2:F 3:3a 3:5b 3:7c 3:Da", points: 30, tip: "3, 5 and 7, one suit each, with the dragon of the 3s." },
        { id: "five-spot", name: "Five Spot", groups: "3:5a 3:5b 4:1c 4:9c", points: 30, tip: "5s in two suits. The third suit has 1s and 9s." },
        { id: "low-road", name: "Low Road", groups: "3:1a 4:3a 4:5a 3:Da", points: 30, tip: "1, 3, 5 and their own dragon, all one suit." },
        { id: "odd-ladder", name: "Odd Ladder", groups: "3:1a 2:3a 4:5a 2:7a 3:9a", concealed: true, points: 50, tip: "Every odd number in one suit." },
      ],
    },
    {
      id: "honors",
      name: "Winds and Dragons",
      about: "Winds and dragons.",
      hands: [
        SHARED.crosswind,
        { id: "poles", name: "Two Poles", groups: "3:N 3:S 4:Da 4:Db", points: 30, tip: "North and South, with any two dragons." },
        { id: "dragon-parade", name: "Dragon Parade", groups: "4:Da 4:Db 3:Dc 3:V", points: 30, tip: "All three dragons, and any one wind." },
        { id: "tailwind", name: "Tailwind", groups: "4:V 2:F 4:na 4:n+1a", points: 25, tip: "Any one wind behind two numbers in a row." },
        { id: "calm-seas", name: "Calm Seas", groups: "3:N 2:E 2:W 3:S 4:F", points: 35, tip: "All four winds, with four flowers." },
        { id: "kite", name: "The Kite", groups: "4:V 4:Da 3:Db 3:F", points: 25, tip: "One wind, two dragons, three flowers." },
        { id: "weather-vane", name: "Weather Vane", groups: "2:N 2:E 2:W 2:S 3:Da 3:Db", concealed: true, points: 45, tip: "A pair of every wind and two dragons." },
      ],
    },
    {
      id: "threes",
      name: "369",
      about: "Only 3, 6 and 9.",
      hands: [
        SHARED.threeSixNine,
        { id: "waltz", name: "Waltz", groups: "2:F 3:3a 3:6a 3:9a 3:Db", points: 25, tip: "3, 6, 9 in one suit, with another suit's dragon." },
        { id: "round-dance", name: "Round Dance", groups: "4:3a 4:3b 3:6c 3:9c", points: 30, tip: "3s in two suits. The third suit has 6s and 9s." },
        { id: "change-partners", name: "Change Partners", groups: "3:3a 4:6a 4:6b 3:9b", points: 30, tip: "Swap suits on the 6." },
        { id: "mirror-dance", name: "Mirror Dance", groups: "2:3a 3:6a 2:9a 2:3b 3:6b 2:9b", concealed: true, points: 50, tip: "The same steps in two suits." },
      ],
    },
    {
      id: "pairs",
      name: "Singles and Pairs",
      about: "Only pairs and single tiles. Jokers can't help here, so these are worth the most.",
      hands: [
        { id: "twin-steps", name: "Twin Steps", groups: "2:na 2:n+1a 2:n+2a 2:nb 2:n+1b 2:n+2b 2:Dc", concealed: true, points: 75, tip: "The same three pairs in two suits, and the third suit's dragons." },
        { id: "outer-ring", name: "Outer Ring", groups: "2:F 2:1a 2:9a 2:1b 2:9b 2:1c 2:9c", concealed: true, points: 75, tip: "A pair of every 1 and every 9." },
        { id: "four-corners", name: "Four Corners", groups: "2:N 2:E 2:W 2:S 2:na 2:nb 2:nc", concealed: true, points: 75, tip: "A pair of each wind, and one number in all three suits." },
        { id: "long-road", name: "The Long Road", groups: "1:1a 1:2a 1:3a 1:4a 1:5a 1:6a 1:7a 1:8a 1:9a 1:Da 1:N 1:E 1:W 1:S", concealed: true, points: 60, tip: "One of everything in a suit, its dragon, and one of each wind." },
        { id: "even-winds", name: "Even Winds", groups: "2:2a 2:4a 2:6b 2:8b 2:Dc 1:N 1:E 1:W 1:S", concealed: true, points: 60, tip: "Even pairs in two suits, the third suit's dragons, and one of each wind." },
      ],
    },
  ],
};

const FIRST_LIGHT: CardData = {
  id: "first-light",
  name: "The First Light Card",
  about: "A small card for learning: 14 friendly hands, written like the big ones. Nine of them are on the big card too.",
  sections: [
    {
      id: "evens",
      name: "2468",
      about: "Only 2, 4, 6 and 8.",
      hands: [SHARED.leapfrog, SHARED.evenSplit],
    },
    {
      id: "alike",
      name: "Any Like Numbers",
      about: "One number, in more than one suit. Pick any number.",
      hands: [SHARED.lookalikes, SHARED.twoDragons],
    },
    {
      id: "steps",
      name: "Consecutive Run",
      about: "Numbers in a row. Start on any number that fits.",
      hands: [
        SHARED.petals,
        SHARED.handoff,
        { id: "first-steps", name: "First Steps", groups: "3:na 3:n+1a 3:n+2a 3:n+3a 2:F", points: 25, tip: "Four numbers in a row, three of each, all in one suit." },
        { id: "quiet-steps", name: "Quiet Steps", groups: "3:na 3:n+1a 3:n+2a 3:Da 2:F", concealed: true, points: 35, tip: "Hidden: you may not call anything until the very last tile." },
      ],
    },
    {
      id: "odds",
      name: "13579",
      about: "Only 1, 3, 5, 7 and 9.",
      hands: [
        SHARED.oddEnds,
        { id: "odd-trio", name: "Odd Trio", groups: "4:1a 3:5b 4:9c 3:F", points: 25, tip: "1, 5 and 9, one suit each, with three flowers." },
      ],
    },
    {
      id: "honors",
      name: "Winds and Dragons",
      about: "Winds and dragons.",
      hands: [
        SHARED.crosswind,
        { id: "dragon-garden", name: "Dragon Garden", groups: "4:F 4:Da 3:Db 3:Dc", points: 30, tip: "All three dragons, with four flowers." },
      ],
    },
    {
      id: "threes",
      name: "369",
      about: "Only 3, 6 and 9.",
      hands: [SHARED.threeSixNine],
    },
    {
      id: "pairs",
      name: "Singles and Pairs",
      about: "Only pairs and single tiles. Jokers can't help here, so these are the hardest and worth the most.",
      hands: [
        { id: "seven-pairs", name: "Seven Pairs", groups: "2:na 2:n+1a 2:n+2a 2:nb 2:n+1b 2:n+2b 2:F", concealed: true, points: 60, tip: "Only pairs, so jokers can't help. Worth trying when you're dealt many pairs." },
      ],
    },
  ],
};

/** Our own cards, open to everybody. */
export const CARDS: readonly Card[] = [buildCard(FIRST_LIGHT), buildCard(LANTERN)];
export const STARTER_CARD = "first-light";
export const FULL_CARD = "lantern";

/** Cards only this server has. Always empty in a browser. */
const secretCards = new Map<string, { card: Card; info: SecretCardInfo }>();
/** What everybody may know about such a card. */
export interface SecretCardInfo {
  id: string;
  name: string;
  /** 0: not given. */
  year: number;
  /** The first day it's no longer the current card, "2031-04-01", or "". */
  until: string;
}
export function addSecretCard(card: Card, { year = 0, until = "" } = {}): void {
  if (!card.secret || CARDS.some((c) => c.id === card.id)) throw new Error("not a secret card");
  secretCards.set(card.id, { card, info: { id: card.id, name: card.name, year, until } });
}
export function removeSecretCards(): void {
  secretCards.clear();
}

/** The current ones first, the newest before older ones. */
export function listSecretCards(today = new Date().toISOString().slice(0, 10)): SecretCardInfo[] {
  const over = (c: SecretCardInfo) => Number(c.until !== "" && c.until <= today);
  return [...secretCards.values()].map((c) => c.info).sort((a, b) => over(a) - over(b) || b.year - a.year);
}

/** The card, if this side has it. A browser never has the card of a League table. */
export function findCard(id: string): Card | undefined {
  return CARDS.find((c) => c.id === id) ?? secretCards.get(id)?.card;
}
export function getCard(id: string): Card {
  const card = findCard(id);
  if (!card) throw new Error(`no such card here: ${id}`);
  return card;
}
export function isCardId(id: unknown): id is string {
  return typeof id === "string" && findCard(id) !== undefined;
}
export function getHand(cardId: string, handId: string) {
  return findCard(cardId)?.hands.find((h) => h.id === handId);
}
