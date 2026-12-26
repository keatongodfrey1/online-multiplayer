/**
 * Four short games to practise one thing at a time. Every question comes from a real position
 * and the engine is the judge, so the answers are the ones the table would give.
 */
import { MahjonggEngine as M } from "@backbone/shared";
import { listed } from "./controls.js";
import type { Option } from "./lessons.js";

export type PracticeId = "keep" | "call" | "joker" | "missing";
export const PRACTICE: readonly { id: PracticeId; name: string; about: string; stamp: M.Tile }[] = [
  { id: "call", name: "May I call this?", about: "Somebody puts a tile down. Is it yours to take?", stamp: 13 },
  { id: "joker", name: "Joker or no joker?", about: "Where a joker may stand in, and where it never may.", stamp: M.JOKER },
  { id: "missing", name: "What's missing?", about: "A line from the card, your tiles, and one gap.", stamp: M.WHITE },
  { id: "keep", name: "Keep or let go?", about: "Which tiles belong to your best hands?", stamp: M.FLOWER },
];
export const ROUND = 8;

export interface Question {
  say: string;
  /** My rack, or the tiles it's about. */
  rack?: M.Tile[];
  /** Groups I already show. */
  shown?: M.Tile[][];
  /** The tile in question. */
  tile?: M.Tile;
  /** A line of the card, and the group in it that's meant. */
  line?: { hand: M.HandDef; group: number };
  options: Option[];
}
type Dice = { rng: number };
const pickOne = <X>(list: readonly X[], d: Dice): X => list[M.randInt(d, list.length)]!;

/** `had`: hands this round has already asked about. None comes twice. */
export function question(id: PracticeId, d: Dice, cardId = M.STARTER_CARD, had: readonly string[] = []): Question {
  return { call: callQuestion, joker: jokerQuestion, missing: missingQuestion, keep: keepQuestion }[id](d, cardId, had);
}

/** Play a table forward by computers until `stop` likes what seat 0 sees. */
function position(d: Dice, cardId: string, stop: (v: M.SeatView) => boolean): M.SeatView {
  for (;;) {
    let s = M.createGame(["You", "Junie", "Mae", "Otis"], M.randInt(d, 2 ** 31 - 1), { cardId, hands: 1, safetyNet: true });
    for (let i = 0; i < 900 && s.phase !== "HAND_OVER"; i++) {
      const view = M.viewOf(s, 0);
      if (stop(view)) return view;
      if (M.canSettle(s)) {
        s = M.settle(s);
        continue;
      }
      const seat = M.waitingFor(s)[0]!;
      const r = M.act(s, seat, M.botAction(s, seat, "medium"));
      if (!r.ok) break;
      s = r.state;
    }
  }
}

function callQuestion(d: Dice, cardId: string): Question {
  // Half of them you may call, and the others are tempting: you hold that tile, or a joker.
  const yes = M.rand(d) < 0.5;
  let skip = M.randInt(d, 3);
  const view = position(d, cardId, (v) => {
    if (v.phase !== "CALL" || !v.window || v.window.from === 0 || v.window.tile === M.JOKER) return false;
    const may = M.callOptions(v).length > 0 || !!M.winningMatch(v);
    const tempting = v.rack.includes(v.window.tile) || v.rack.includes(M.JOKER);
    return may === yes && tempting && skip-- <= 0;
  });
  const { tile, from } = view.window!;
  const options = M.callOptions(view);
  const win = M.winningMatch(view);
  const same = view.rack.filter((t) => t === tile).length;
  const jokers = view.rack.filter((t) => t === M.JOKER).length;
  const holds = `You hold ${same ? M.countName(tile, same) : "none of them"}${jokers ? ` and ${M.countName(M.JOKER, jokers)}` : ""}.`;
  const try_ = [...Array<M.Tile>(Math.min(same, 3)).fill(tile), ...Array<M.Tile>(Math.min(jokers, Math.max(0, 2 - same))).fill(M.JOKER)];
  const why = win
    ? "It completes your hand, and for mah jongg you may take any tile."
    : options.length
      ? `${holds} Together that makes a group of three or more${usedBy(view, options)}.`
      : same + jokers < 2
        ? `${holds} That makes only a pair, and a pair can't be called, except to win.`
        : `${holds} ${M.whyNot(view, { type: "CALL", tiles: try_ })?.text ?? "No hand on the card uses that group."}`;
  return {
    say: `${view.seats[from]!.name} puts down ${M.countName(tile, 1)}. May you call it?`,
    rack: view.rack, shown: view.seats[0]!.exposures.map((e) => e.tiles), tile,
    options: [{ label: "I may", right: yes, why }, { label: "Not this one", right: !yes, why }],
  };
}

/** ", as in First Steps": a hand that wants a group like that, the closest one first. */
function usedBy(view: M.SeatView, options: readonly M.Tile[][]): string {
  const sizes = options.map((o) => o.length + 1);
  const hand = M.bestHands(view, 99).find((h) => h.groups.some((g) => g.tile === view.window!.tile && sizes.includes(g.count)));
  return hand ? `, as in ${hand.hand.name}` : ", and a hand on the card uses it";
}

const fresh = (hands: readonly M.HandDef[], had: readonly string[]) => (hands.some((h) => !had.includes(h.id)) ? hands.filter((h) => !had.includes(h.id)) : hands);

function jokerQuestion(d: Dice, cardId: string, had: readonly string[]): Question {
  const card = M.getCard(cardId);
  // Lines with a pair or a single in them come up more often: that's where it gets interesting.
  const some = card.hands.filter((h) => h.groups.some((g) => g.count < 3));
  const hand = M.rand(d) < 0.7 && some.some((h) => !had.includes(h.id)) ? pickOne(fresh(some, had), d) : pickOne(fresh(card.hands, had), d);
  const printed = hand.printed[0]!;
  const small = printed.map((_, i) => i).filter((i) => !bigGroup(printed[i]!));
  const big = printed.map((_, i) => i).filter((i) => bigGroup(printed[i]!));
  const group = small.length && (!big.length || M.rand(d) < 0.5) ? pickOne(small, d) : pickOne(big, d);
  const may = bigGroup(printed[group]!);
  const text = printed[group]!.map((x) => x.text).join("");
  const why = may ? `${text} is a group of ${M.NUMBER_WORDS[text.length]}. From three up, jokers are welcome.` : new Set(text).size > 1 ? `${text} is a row of single tiles, not a group. Singles must be real.` : text.length === 1 ? "A single tile must be real." : `${text} is a pair. Both tiles of a pair must be real.`;
  return { say: "Look at the marked part of this line. May a joker stand in there?", line: { hand, group }, options: [{ label: "Joker is fine", right: may, why }, { label: "Real tiles only", right: !may, why }] };
}
/** One printed group of three or more of the same: the only place for jokers. */
const bigGroup = (g: readonly M.LinePiece[]): boolean => {
  const text = g.map((x) => x.text).join("");
  return text.length >= 3 && new Set(text).size === 1;
};

/** Why this dragon and no other, when the line decides it. */
function whyDragon(hand: M.HandDef, gap: number): string {
  const ref = hand.groups[gap]!.tile;
  if (ref.type !== "dragon") return "";
  const others = hand.groups.filter((_, i) => i !== gap).map((g) => g.tile);
  if (others.some((t) => t.type !== "dragon" && "suit" in t && t.suit === ref.suit)) return " Its line is the numbers' line, so it's their own dragon: green with bam, red with crak, soap with dot.";
  const suits = new Set(others.flatMap((t) => ("suit" in t ? [t.suit] : [])));
  if (suits.size < 2) return "";
  return others.some((t) => t.type === "dragon") ? " Each line under a D is another dragon, and the other two are used already." : " The numbers use the other two suits, and this dragon belongs to the third: green to bam, red to crak, soap to dot.";
}

function missingQuestion(d: Dice, cardId: string, had: readonly string[]): Question {
  const hand = pickOne(fresh(M.getCard(cardId).hands, had), d);
  const way = pickOne(hand.ways, d);
  const gap = pickOne(way.groups.map((_, i) => i), d);
  const tile = way.groups[gap]!.tile;
  const rack = way.groups.flatMap((g, i) => Array<M.Tile>(i === gap ? g.count - 1 : g.count).fill(g.tile));
  // The others are near misses, and none of them may complete the hand in some other way.
  const info = M.tileInfo(tile);
  const near = [...(info.type === "number" ? [0, 9, 18].map((s) => s + info.n - 1).concat([tile - 1, tile + 1].filter((t) => t >= 0 && t < 27 && Math.floor(t / 9) === Math.floor(tile / 9))) : [...M.WINDS, ...M.DRAGONS, M.FLOWER]), ...rack];
  const fits = (t: M.Tile) => !!M.findMatch(M.getCard(cardId), [...rack, t], [], hand.id);
  const wrong = M.shuffle([...new Set(near)].filter((t) => t !== tile && !fits(t)), d).slice(0, 3);
  const have = way.groups[gap]!.count - 1;
  const why = `The line needs ${M.countName(tile, way.groups[gap]!.count)}, and you have ${have ? M.NUMBER_WORDS[have] : "none"}.${whyDragon(hand, gap)}`;
  return {
    say: `You're making ${hand.name}, one tile to go. Which one is it?`, line: { hand, group: -1 }, rack,
    options: M.shuffle([{ tiles: [[tile]], right: true, why }, ...wrong.map((t) => ({ tiles: [[t]], right: false, why: `Go along the line, group by group. You have enough ${t === M.FLOWER ? "flowers" : "of those"}, or it doesn't need any.` }))], d),
  };
}

function keepQuestion(d: Dice, cardId: string): Question {
  for (;;) {
    let n = 2 + M.randInt(d, 3);
    const view = position(d, cardId, (v) => v.phase === "CHARLESTON" && v.asked && v.passes.length === n % 3 && n-- >= 0);
    const advice = M.tileAdvice(view).filter((t) => t.verdict !== "maybe");
    const want = M.rand(d) < 0.5 ? "keep" : "let go";
    const some = advice.filter((t) => t.verdict === want);
    if (!some.length) continue;
    const t = pickOne(some, d);
    const best = M.bestHands(view, 2).map((h) => h.hand.name);
    const why = t.verdict === "keep" ? t.why : `${t.why} Those are ${listed(best)}.`;
    return { say: `Would you keep the ${M.tileName(t.tile)}?`, rack: view.rack, tile: t.tile, options: [{ label: "Keep it", right: want === "keep", why }, { label: "Let it go", right: want !== "keep", why }] };
  }
}
