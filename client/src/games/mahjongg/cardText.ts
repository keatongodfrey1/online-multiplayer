/** Reading a line of the card in plain words, and finding hands. Pure, and tested against every hand of both cards. */
import { MahjonggEngine as M } from "@backbone/shared";
import { capital } from "./tiles.js";
import { listed } from "./controls.js";

/** A group as it's printed: "222", "FF", "DDD". */
export const printedGroup = (g: readonly M.LinePiece[]): string => g.map((x) => x.text).join("");

const suitsOf = (h: M.HandDef): number => new Set(h.groups.flatMap((g) => ("suit" in g.tile ? [g.tile.suit] : []))).size;
const has = (h: M.HandDef, ...types: M.TileRef["type"][]): boolean => h.groups.some((g) => types.includes(g.tile.type));

/** What the line says, one short sentence at a time, in the order you'd explain it to a friend. */
export function readHand(h: M.HandDef): { about: "suits" | "numbers" | "dragons" | "jokers" | "calling" | "points"; text: string }[] {
  const out: ReturnType<typeof readHand> = [];
  const line = h.printed[0]!;
  const suits = suitsOf(h);
  const numbered = has(h, "number", "run", "other", "oneOf");
  // Only dragons have suits here: then the dragons' own sentence says it all.
  if (numbered && suits === 1) out.push({ about: "suits", text: "Everything with a line under it is one suit: bam, crak or dot, as you like." });
  if (numbered && suits > 1) out.push({ about: "suits", text: `${suits === 2 ? "Two" : "Three"} different suits, any you like. The same line underneath means the same suit.` });

  const steps = Math.max(0, ...h.groups.map((g) => (g.tile.type === "run" ? g.tile.plus : 0)));
  if (has(h, "run") && !steps) out.push({ about: "numbers", text: "1 stands for any number. Pick one, and use it everywhere in the hand." });
  if (steps) {
    const row = (from: number) => Array.from({ length: steps + 1 }, (_, i) => from + i).join(", ");
    out.push({ about: "numbers", text: `The numbers only show the pattern. ${row(1)} may as well be ${row(9 - steps - (steps > 6 ? 0 : 2))}.` });
  }
  if (has(h, "number") && !has(h, "run", "other", "oneOf")) out.push({ about: "numbers", text: "These exact numbers, no others." });
  if (has(h, "zero")) out.push({ about: "numbers", text: "0 is a soap, the white dragon." });

  if (has(h, "dragon")) {
    const dragons = h.groups.flatMap((g) => (g.tile.type === "dragon" ? [g.tile.suit] : []));
    const own = dragons.filter((suit) => h.groups.some((o) => o.tile.type !== "dragon" && "suit" in o.tile && o.tile.suit === suit));
    const goes = "green goes with bam, red with crak, soap with dot.";
    const text = !numbered
      ? "D is a dragon: green, red or soap. Different lines mean different dragons."
      : !own.length
        ? `D is a dragon. Its line isn't the numbers' line, so take another suit's dragon: ${goes}`
        : own.length < dragons.length
          ? `D is a dragon. One has the numbers' line, so it's their own dragon: ${goes} The other is either of the two dragons that are left.`
          : `D is a dragon. It belongs to the numbers with the same line: ${goes}`;
    out.push({ about: "dragons", text });
  }
  if (has(h, "anyWind")) out.push({ about: "dragons", text: "The wind is only an example. Any one wind will do." });
  if (["N", "E", "W", "S"].every((w) => h.groups.some((g) => g.count === 1 && g.tile.type === "wind" && g.tile.wind === w))) out.push({ about: "dragons", text: "NEWS is one of each wind." });

  const small = [...new Set(line.flatMap((g) => smallParts(g)))];
  if (h.noJokers) out.push({ about: "jokers", text: "Only pairs and single tiles, so jokers can't help." });
  else if (small.length) out.push({ about: "jokers", text: `Jokers fit in every group of three or more, but not in ${listed(small)}.` });
  else out.push({ about: "jokers", text: "Jokers fit in every group." });

  const most = Math.max(0, ...h.groups.map((g) => (g.tile.type === "flower" ? 0 : g.count)));
  if (most > 4) out.push({ about: "jokers", text: `There are only four of each tile, so ${M.NUMBER_WORDS[most]} of one always need${most === 5 ? "s at least one joker" : "s at least two jokers"}.` });

  out.push(h.concealed ? { about: "calling", text: "C means concealed: keep it hidden. The only tile you may call is the last one." } : { about: "calling", text: h.noJokers ? "X means you may call, but a pair or a single can only be called for the last tile." : "X means you may call tiles for its groups of three or more, and any last tile for mah jongg." });
  out.push({ about: "points", text: `${capital(String(h.points))} points.` });
  return out;
}

/** The pairs and singles in one printed group: "NEWS" and "2027" are four singles. */
function smallParts(g: readonly M.LinePiece[]): string[] {
  const text = printedGroup(g);
  if (/^(.)\1*$/.test(text)) return text.length < 3 ? [text] : [];
  return [text];
}

export type Filter = "all" | "one" | "several" | "flowers" | "honors" | "open" | "pinned";
export const FILTERS: readonly [Filter, string][] = [["all", "All"], ["one", "One suit"], ["several", "Several suits"], ["flowers", "Flowers"], ["honors", "Winds and dragons"], ["open", "May be called"], ["pinned", "Pinned"]];
export function fits(h: M.HandDef, f: Filter, pins: readonly string[]): boolean {
  switch (f) {
    case "one":
      return suitsOf(h) === 1;
    case "several":
      return suitsOf(h) > 1;
    case "flowers":
      return has(h, "flower");
    case "honors":
      return has(h, "dragon", "anyDragon", "wind", "anyWind");
    case "open":
      return !h.concealed;
    case "pinned":
      return pins.includes(h.id);
    default:
      return true;
  }
}

/** The card folded in three, sections kept whole and the panels about equally long. */
export function folds(card: M.Card): M.CardSection[][] {
  const size = (s: M.CardSection) => s.hands.length + 1.2;
  const all = card.sections;
  let best: M.CardSection[][] = [all as M.CardSection[], [], []];
  let least = Infinity;
  for (let i = 1; i < all.length - 1; i++)
    for (let j = i + 1; j < all.length; j++) {
      const three = [all.slice(0, i), all.slice(i, j), all.slice(j)];
      const longest = Math.max(...three.map((p) => p.reduce((n, s) => n + size(s), 0)));
      if (longest < least) [least, best] = [longest, three];
    }
  return best;
}

/** Your tiles in a hand: solid ones you have, faded ones you still need. */
export function tilesIn(o: M.HandOption): { tile: M.Tile; have: boolean }[][] {
  return o.groups.map((g) => Array.from({ length: g.count }, (_, k) => ({ tile: k >= g.have - g.jokers && k < g.have ? M.JOKER : g.tile, have: k < g.have })));
}
