/**
 * The lessons, as data: what is said, which tiles lie there, and what counts as done. One idea
 * at a time, about 15 words. Nothing is ever "wrong": a slip gets its reason and another try.
 * Everything that claims something about the rules is checked against the engine in the tests.
 */
import { MahjonggEngine as M } from "@backbone/shared";

/** "3b" three bam, "3c" crak, "3d" dot, N E W S, G R O, F J. */
export const T = (s: string): M.Tile[] =>
  s.split(" ").filter(Boolean).map((x) => {
    const n = Number(x[0]);
    if (n && x[1]) return "bcd".indexOf(x[1]) * 9 + n - 1;
    return { N: M.NORTH, E: M.EAST, W: M.WEST, S: M.SOUTH, G: M.GREEN, R: M.RED, O: M.WHITE, F: M.FLOWER, J: M.JOKER }[x]!;
  });

export interface Option {
  /** Groups of tiles, or words. */
  tiles?: M.Tile[][];
  label?: string;
  /** A line of the card. */
  line?: string;
  right: boolean;
  /** Said when it's tapped: why, or why not. */
  why: string;
}
export type Step =
  | { kind: "tell"; say: string; tiles?: M.Tile[][]; hand?: string; seats?: string[]; go: string }
  /** The winning hand that tips over. */
  | { kind: "reveal"; say: string; then: string; hand: string; tiles: M.Tile[][] }
  /** Tap the right tiles. */
  | { kind: "pick"; say: string; tiles: M.Tile[]; count: number; ok: (picked: M.Tile[]) => boolean; done: string; nudge: string; hand?: string; /** Words on the tiles would give it away. */ plain?: boolean }
  | { kind: "choose"; say: string; options: Option[]; hand?: string; show?: M.Tile[][]; /** Who is asked before whom, round the table. */ seats?: string[]; rack?: M.Tile[] }
  /** One tile after another goes to its tray. */
  | { kind: "sort"; say: string; trays: string[]; items: { tile: M.Tile; tray: number; also?: number; why: string }[]; done: string; rack?: M.Tile[] }
  /** Draw and put down, alone with a prepared wall, until there are four groups and a pair. */
  | { kind: "little"; say: string }
  /** The first real hand, at the real table. */
  | { kind: "table" };

export interface Lesson {
  id: string;
  name: string;
  about: string;
  /** A tile on its stamp. */
  stamp: M.Tile;
  minutes: string;
  steps: Step[];
}

const allSame = (t: M.Tile[]) => t.every((x) => x === t[0]);

// ---- the little hand ------------------------------------------------------------------------

/** Four groups of three or more and a pair, with jokers only in the groups. (Not a real card hand: a first taste.) */
export function groupsAndPair(tiles: readonly M.Tile[]): M.Tile[][] | null {
  if (tiles.length !== 14) return null;
  const counts = M.countTiles(tiles);
  const kinds = [...new Set(tiles)].filter((t) => t !== M.JOKER);
  for (const pair of kinds.filter((t) => counts[t]! >= 2)) {
    const left = [...counts];
    left[pair]! -= 2;
    const rest = kinds.filter((t) => left[t]! > 0);
    if (rest.length > 4 || rest.length + Math.floor(left[M.JOKER]! / 3) < 4) continue;
    const short = rest.reduce((n, t) => n + Math.max(0, 3 - left[t]!), 0);
    if (short > left[M.JOKER]!) continue;
    let jokers = left[M.JOKER]!;
    const groups = rest.map((t) => {
      const add = Math.max(0, 3 - left[t]!);
      jokers -= add;
      return [...Array<M.Tile>(left[t]!).fill(t), ...Array<M.Tile>(add).fill(M.JOKER)];
    });
    if (groups.length === 4) groups[0]!.push(...Array<M.Tile>(jokers).fill(M.JOKER));
    return [...groups, [pair, pair]];
  }
  return null;
}
/** How many tiles it still needs. */
export function littleAway(tiles: readonly M.Tile[]): number {
  const counts = M.countTiles(tiles);
  const kinds = [...new Set(tiles)].filter((t) => t !== M.JOKER);
  let best = 14;
  for (const pair of kinds) {
    const have = Math.min(2, counts[pair]!);
    const sizes = kinds.map((t) => Math.min(3, counts[t]! - (t === pair ? have : 0))).sort((a, b) => b - a).slice(0, 4);
    const missing = 12 - sizes.reduce((n, x) => n + x, 0);
    best = Math.min(best, 2 - have + Math.max(0, missing - counts[M.JOKER]!));
  }
  return best;
}
export const LITTLE = {
  rack: T("2b 2b 2b 5c 5c 7d 7d E E R R 9b J"),
  /** Good tiles come quickly: this wall is prepared, and the lesson says so. */
  wall: T("4d 5c 1c N 7d 6b 3d E 8c R S 2c 5c F 4b 9d 7d G E 1d R W 3c 8b"),
};

// ---- the lessons ------------------------------------------------------------------------------

const FIRST_STEPS = T("1d 1d 1d 2d 2d 2d 3d 3d 3d 4d 4d 4d F F");
const cut = (t: M.Tile[], ...sizes: number[]) => sizes.map((n, i) => t.slice(sizes.slice(0, i).reduce((a, b) => a + b, 0), sizes.slice(0, i + 1).reduce((a, b) => a + b, 0)));
/** What the pass lesson holds: a good start toward First Steps, and four strays. */
export const PASS_RACK = T("F F J 3b 3b 4b 4b 5b 6b 9c N 2d G");

/** Two racks to choose a hand for. What is said about them is checked against the helper. */
export const CHOOSE_RACKS = [T("F F 2c 2c 2c 4d 6c 6c 8d 7c N E 5d"), T("F F 4d 4d 4d 5d 5d 6d 6d O O 7d N")];

export const LESSONS: Lesson[] = [
  {
    id: "win", name: "See a win", about: "What everybody at the table is after.", stamp: M.FLOWER, minutes: "1 minute",
    steps: [
      { kind: "reveal", say: "Fourteen tiles on a rack. Is this a winning hand? Tip them over and see.", then: "It is! Three 1s, three 2s, three 3s, three 4s and two flowers. That's exactly one line on the card.", hand: "first-steps", tiles: cut(FIRST_STEPS, 3, 3, 3, 3, 2) },
      { kind: "tell", say: "The card lists every hand that wins. Four players each try to match one line first. Then you say “mah jongg”.", hand: "first-steps", go: "How do I get there?" },
      { kind: "tell", say: "You hold 13 tiles. On your turn you take one and put one down. Little by little, your tiles become a hand.", tiles: [T("2d 2d 3d"), T("9c")], go: "Got it" },
      { kind: "choose", say: "How do you win?", options: [{ label: "By matching one line on the card with 14 tiles", right: true, why: "Yes. Every single tile has to fit that line." }, { label: "By collecting the most tiles", right: false, why: "Everybody always holds 13 between turns. It's about which ones." }, { label: "By getting rid of all your tiles", right: false, why: "You put one down each turn, but you also take one." }] },
    ],
  },
  {
    id: "tiles", name: "Meet the tiles", about: "Three suits, and the ones without numbers.", stamp: 0, minutes: "2 minutes",
    steps: [
      { kind: "tell", say: "Most tiles are numbers, 1 to 9, in three suits. Bam has bamboo sticks, crak has Chinese writing, dot has circles.", tiles: [T("4b"), T("4c"), T("4d")], go: "Let me sort some" },
      {
        kind: "sort", say: "Which suit is this one?", trays: ["Bam", "Crak", "Dot"], done: "That's all three suits. There are four of every tile.",
        items: [{ tile: T("5b")[0]!, tray: 0, why: "Sticks mean bam." }, { tile: T("3d")[0]!, tray: 2, why: "Circles mean dot." }, { tile: T("7c")[0]!, tray: 1, why: "Chinese writing means crak." }, { tile: T("8d")[0]!, tray: 2, why: "Circles mean dot." }, { tile: T("1b")[0]!, tray: 0, why: "Surprise: 1 bam is always a bird, not a stick. Look at the little sign in its corner." }, { tile: T("2c")[0]!, tray: 1, why: "Chinese writing means crak." }],
      },
      { kind: "tell", say: "Winds: north, east, west, south. Dragons: green, red and white. The white one is an empty frame, and everybody calls it “soap”.", tiles: [T("N E W S"), T("G R O")], go: "And the last two?" },
      { kind: "tell", say: "Flowers: eight of them, all the same. And eight jokers, the best tiles in the box.", tiles: [T("F F"), T("J")], go: "Test me" },
      { kind: "pick", say: "Tap the soap.", tiles: T("G 1d O 8b R"), count: 1, plain: true, ok: (t) => t[0] === M.WHITE, done: "That's soap, the white dragon. On the card it can also be a zero.", nudge: "Look for the empty frame." },
      { kind: "pick", say: "Tap the 1 bam.", tiles: T("2b F 1b 1c J"), count: 1, plain: true, ok: (t) => t[0] === 0, done: "The bird! Beginners often take it for a flower.", nudge: "It isn't a stick. It has feathers." },
    ],
  },
  {
    id: "groups", name: "Groups and jokers", about: "Pairs, threes and fours, and where a joker may help.", stamp: M.JOKER, minutes: "2 minutes",
    steps: [
      { kind: "pick", say: "Hands are made of groups of the same tile. Tap a pair: two exactly alike.", tiles: T("5d 5c 8b 5d R 2c"), count: 2, ok: allSame, done: "A pair. The number and the suit both have to match.", nudge: "Those aren't quite alike. Check the number and the suit." },
      { kind: "pick", say: "Now three of the same.", tiles: T("6c E 6b E 6c 9d E"), count: 3, ok: allSame, done: "Three of the same. Some people call that a pung.", nudge: "All three have to be exactly alike." },
      { kind: "tell", say: "A joker can be any tile, but only in a group of three or more. Here it's the third 7 dot.", tiles: [T("7d 7d J")], go: "Only three or more?" },
      { kind: "choose", say: "You have one joker. Which of these can it finish?", options: [{ tiles: [T("9b"), T("J")], right: false, why: "That would be a pair. Never a joker in a pair: both tiles must be real." }, { tiles: [T("2d 2d 2d"), T("J")], right: true, why: "Yes. With the joker that's four 2 dots." }] },
      { kind: "choose", say: "And here?", options: [{ tiles: [T("R"), T("J J")], right: true, why: "Yes! One real tile and two jokers is fine for a group of three." }, { tiles: [T("N E W"), T("J")], right: false, why: "North, East, West, South are four single tiles, not a group. No jokers there." }] },
    ],
  },
  {
    id: "little", name: "A little hand", about: "Draw, put down, win. No card yet.", stamp: 18, minutes: "3 minutes",
    steps: [
      { kind: "tell", say: "Your first hand, just you and the wall: the face-down tiles nobody has yet. Make four groups of three and one pair, any you like. That isn't a real card hand, only a first taste.", tiles: [T("2b 2b 2b"), T("E E E"), T("7d 7d J"), T("5c 5c 5c"), T("R R")], go: "Deal me in" },
      { kind: "little", say: "Tap the wall for a tile. Then put down the one that helps you least." },
      { kind: "tell", say: "That's the heart of the game: take one, put one down, get a little closer. At the table, three others do the same.", go: "What's next?" },
    ],
  },
  {
    id: "call", name: "Taking a tile", about: "Calling, and swapping for a joker.", stamp: 13, minutes: "3 minutes",
    steps: [
      { kind: "tell", say: "When somebody puts a tile down, you may take it instead of waiting for the wall. That's called “calling”. There's one condition.", tiles: [T("4d")], go: "Which one?" },
      { kind: "choose", say: "It must finish a group of three or more with tiles you hold. Somebody puts down a 4 dot. With which of these may you call?", show: [T("4d")], options: [{ tiles: [T("4d 4d")], right: true, why: "Yes: with theirs, that's three 4 dots." }, { tiles: [T("4d")], right: false, why: "That would only make a pair. A pair can't be called, unless it gives you mah jongg." }] },
      { kind: "choose", say: "And now? Remember what a joker can do.", show: [T("4d")], options: [{ tiles: [T("4d J")], right: true, why: "Yes. 4 dot, theirs and the joker: a group of three." }, { tiles: [T("3d 5d")], right: false, why: "3, 4, 5 looks nice, but a group is always the same tile." }] },
      { kind: "tell", say: "Called groups lie face up on your rack for everyone to see. You don't draw that turn. You just put one tile down, and play goes on from you.", tiles: [T("4d 4d J")], go: "What if two of us want it?" },
      { kind: "tell", say: "Being quick never matters. Play goes to the right, so after Otis comes you, then Junie, then Mae. If two of you want his tile, it goes to the one who comes sooner.", seats: ["Otis", "You", "Junie", "Mae"], go: "Always?" },
      { kind: "tell", say: "There's one exception: mah jongg. Whoever wins with the tile gets it, wherever they sit.", go: "Test me" },
      { kind: "choose", say: "Otis puts a tile down. Junie and Mae both want it for a group. Who gets it?", seats: ["Otis", "You", "Junie", "Mae"], options: [{ label: "Junie", right: true, why: "After Otis, Junie comes before Mae." }, { label: "Mae", right: false, why: "Count round from Otis: you, Junie, Mae. Junie comes sooner." }] },
      { kind: "choose", say: "The same tile, but now Mae needs it to win. Junie wants it for a group.", seats: ["Otis", "You", "Junie", "Mae"], options: [{ label: "Junie", right: false, why: "She does come sooner, but mah jongg goes first." }, { label: "Mae", right: true, why: "Mah jongg goes first, wherever you sit." }] },
      { kind: "tell", say: "One more trick. Otis shows two 7 dots and a joker, and you hold a real 7 dot. On your turn, give him the tile and take the joker.", tiles: [T("7d 7d J"), T("7d")], go: "Any joker?" },
      { kind: "choose", say: "It has to be the very tile the joker stands for. Which joker can you get with a 2 bam?", options: [{ tiles: [T("2b 2b J")], right: true, why: "Yes. The joker there stands for a 2 bam, and you have a real one." }, { tiles: [T("2c 2c J")], right: false, why: "That joker is a 2 crak. Your 2 bam can't replace it." }] },
    ],
  },
  {
    id: "line", name: "Read one line", about: "The secret language of the card.", stamp: M.WHITE, minutes: "2 minutes",
    steps: [
      { kind: "choose", say: "This is one line: 14 tiles. What could FF be?", hand: "leapfrog", options: [{ tiles: [T("F F")], right: true, why: "F is a flower, so FF is two flowers." }, { tiles: [T("4b 4b")], right: false, why: "Numbers are written as numbers. F is for flower." }] },
      { kind: "choose", say: "222 and 666 have the same line underneath. The same line means the same suit. Which fits?", hand: "leapfrog", options: [{ tiles: [T("2b 2b 2b"), T("6d 6d 6d")], right: false, why: "Bam and dot are different suits. These two must be the same." }, { tiles: [T("2c 2c 2c"), T("6c 6c 6c")], right: true, why: "Both crak. Bam and bam, or dot and dot, would be fine too." }] },
      { kind: "choose", say: "444 and 888 have another line, so another suit. Your 2s and 6s are crak. Which 4s can you use?", hand: "leapfrog", options: [{ tiles: [T("4c 4c 4c")], right: false, why: "Crak is taken by the 2s and 6s. A different line needs a different suit." }, { tiles: [T("4d 4d 4d")], right: true, why: "Dots. Bams would work as well, if the 8s are bams too." }] },
      { kind: "choose", say: "This line says “any 4 numbers in a row”. So the numbers are an example. Which would match?", hand: "first-steps", options: [{ tiles: [T("5d 5d 5d"), T("6d 6d 6d"), T("7d 7d 7d"), T("8d 8d 8d"), T("F F")], right: true, why: "5, 6, 7, 8 is four in a row, all in one suit." }, { tiles: [T("1d 1d 1d"), T("3d 3d 3d"), T("5d 5d 5d"), T("7d 7d 7d"), T("F F")], right: false, why: "1, 3, 5, 7 skips numbers. In a row means no gaps." }] },
      { kind: "choose", say: "D is a dragon, and every suit has its own: green belongs to bam, red to crak, soap to dot. Here DDD has the same line as the numbers. Your numbers are crak. Which dragon?", hand: "quiet-steps", options: [{ tiles: [T("G G G")], right: false, why: "Green belongs to bam. Your numbers are crak." }, { tiles: [T("R R R")], right: true, why: "Red goes with crak. The card calls that the “matching dragon”." }] },
      { kind: "choose", say: "The letter at the end is about taking tiles others put down. X: you may. C is for “concealed”. What could that mean?", hand: "quiet-steps", options: [{ label: "Keep it hidden: call only the very last tile", right: true, why: "Nobody sees your tiles until you win." }, { label: "Call as often as you like", right: false, why: "That's X. Concealed means hidden." }] },
      { kind: "tell", say: "The number after it is what the hand is worth. And that's a whole line read. At the table, tap any line and it's explained.", hand: "leapfrog", go: "I can read!" },
    ],
  },
  {
    id: "pass", name: "The first pass", about: "Before the game, everybody trades tiles.", stamp: M.EAST, minutes: "2 minutes",
    steps: [
      { kind: "tell", say: "Before the game, everybody passes three tiles to the right, then across, then left. It's called the Charleston, like the dance.", tiles: [T("9c N 2d")], go: "What do I pass?" },
      {
        kind: "sort", say: "Keep it, or let it go?", trays: ["Keep", "Go"], rack: PASS_RACK, done: "You kept what belongs together. That's all there is to it.",
        items: [{ tile: M.JOKER, tray: 0, why: "Always keep a joker. The rules don't even let you pass one." }, { tile: M.NORTH, tray: 1, why: "A lonely wind with no friends in this hand." }, { tile: T("4b")[0]!, tray: 0, why: "A pair, right between your 3s and your 5. Keep it." }, { tile: T("9c")[0]!, tray: 1, why: "Your only crak. Nothing here goes with it." }, { tile: M.FLOWER, tray: 0, why: "Two flowers are in many hands. Keep them." }, { tile: T("2d")[0]!, tray: 1, why: "Your only dot, and nothing near it." }],
      },
      { kind: "pick", say: "Now pass three to the player on your right.", tiles: PASS_RACK, count: 3, ok: (t) => t.every((x) => T("9c N 2d G").includes(x)), done: "Three strangers gone. At the same moment, three new tiles come from your left.", nudge: "One of those has friends here: flowers, the joker, and bams 3 to 6 belong together." },
      { kind: "tell", say: "Right, across, left. If all four want to, three more follow: left, across, right. Last, you may trade a few with the player across. Then East begins, the one with the red E.", go: "I'm ready" },
    ],
  },
  {
    id: "choose", name: "Choose a hand", about: "Which line to go for, and when to switch.", stamp: M.WEST, minutes: "2 minutes",
    steps: [
      { kind: "tell", say: "After the passing you choose a line to aim for. Don't search the whole card. Start with your tiles: which ones belong together?", tiles: CHOOSE_RACKS[0]!.map((t) => [t]), go: "Twos and sixes?" },
      { kind: "choose", say: "Right, and two flowers. Which of these hands uses more of your tiles?", rack: CHOOSE_RACKS[0]!, options: [{ line: "leapfrog", right: true, why: "It already uses nine of your tiles: five to go." }, { line: "first-steps", right: false, why: "Four numbers in a row, in one suit: only five of your tiles fit, so nine to go." }] },
      { kind: "choose", say: "New tiles. First Steps is four to go here, Quiet Steps only three. But look at the letter at the end. Which one is the better aim?", rack: CHOOSE_RACKS[1]!, options: [{ line: "quiet-steps", right: false, why: "It's one tile closer. But C means hidden: no calling, so nearly every tile must come from the wall. That usually takes longer." }, { line: "first-steps", right: true, why: "X: you may call, so the others' tiles help you too. That's worth more than one tile." }] },
      { kind: "choose", say: "You aim for one hand, and it's six to go. Then good tiles come, and another hand is only three to go. What now?", options: [{ label: "Switch to the other one", right: true, why: "Clearly closer is worth a switch, and nobody knows you did it. Only groups you've already called must fit the new hand too." }, { label: "Stay with the first one", right: false, why: "You never have to. Three tiles closer is a lot." }] },
      { kind: "tell", say: "In your first real hand you'll choose like this, right after the passing. The coach tells you what speaks for each hand, and asks when another one gets better.", go: "I'm ready" },
    ],
  },
  { id: "hand", name: "Your first real hand", about: "The real table, three gentle computers, and a coach.", stamp: M.RED, minutes: "10 minutes", steps: [{ kind: "table" }] },
  {
    id: "real", name: "Points, and a real card", about: "Who pays what, and what's new later.", stamp: M.GREEN, minutes: "2 minutes",
    steps: [
      { kind: "choose", say: "Your hand is worth 25, and Otis put down the tile you needed. What does he pay?", options: [{ label: "50, and the others 25 each", right: true, why: "Whoever puts down the winning tile pays double. Late in a hand, people think twice before they put a tile down." }, { label: "25, like everybody", right: false, why: "It's a little worse for him: the winning tile came from him." }] },
      { kind: "choose", say: "And if you take the winning tile from the wall yourself?", options: [{ label: "Everybody pays 50", right: true, why: "Nobody helped you, so all three pay double. A hand without any joker doubles once more: that's “jokerless”." }, { label: "Nobody pays", right: false, why: "You did it all alone. That's worth more, not less." }] },
      { kind: "tell", say: "Sometimes the wall runs out first. Then nobody wins and nobody pays. It happens often, to good players too.", go: "And real cards?" },
      { kind: "tell", say: "Our small card has 14 hands, our big one 50. Games by the National Mah Jongg League's rules use the League's own card, new every year. It uses the same signs, and everybody buys their own.", go: "What else is new there?" },
      { kind: "tell", say: "Nobody warns you there. A wrong “mah jongg” ends your hand, and you must say “jokerless” yourself. “Official rules” in this game plays exactly like that.", go: "Good to know" },
    ],
  },
];
export const lessonAfter = (id: string): Lesson | undefined => LESSONS[LESSONS.findIndex((l) => l.id === id) + 1];

/** Honest, and useful for the next time: how far it still was, and what was missing. */
export function howClose(s: M.GameState): string {
  const view: M.SeatView = { ...M.viewOf(s, 0), phase: "TURN" };
  const best = M.bestHands(view, 1)[0];
  if (!best) return "Your tiles couldn't become a hand any more. That happens when a group is on show that only few hands use.";
  const missing = best.missing.map((m) => `${M.countName(m.tile, m.count)}${m.jokerOk ? "" : m.count > 1 ? " (a pair, so no jokers)" : " (for a pair or a single, so no joker)"}`);
  return `You were ${M.NUMBER_WORDS[best.distance] ?? best.distance} ${best.distance === 1 ? "tile" : "tiles"} away from ${best.hand.name}: you still needed ${missing.length > 1 ? `${missing.slice(0, -1).join(", ")} and ${missing.at(-1)}` : missing[0]}.`;
}
