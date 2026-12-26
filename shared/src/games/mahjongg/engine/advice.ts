/**
 * The helper: what a kind, experienced player sitting behind you would say, with reasons.
 * Everything here takes a SeatView, so it knows only what you could know yourself: your
 * rack, what lies face up, and the tiles you passed. The computer players use it too.
 *
 * It needs the card, so for a secret one (a League table) it runs on the server. Then it
 * never says what a line asks for: only which of your own tiles to keep, how close you are,
 * and where to look on the card in your hand. help() is the form to send or show.
 */
import { callIt, type HandDef, placeOf, type Way, type WayGroup } from "./card.js";
import { findCard, getCard } from "./cards.js";
import { callOptions, exchangeOptions, whyNot, winningMatch } from "./legal.js";
import { closest, distance, type Match, type Need, openNeeds, stillPossible } from "./matcher.js";
import { copies, countName, countTiles, JOKER, KINDS, NUMBER_WORDS, type Tile, tileName, without } from "./tiles.js";
import { type Action, BLIND_PASSES, type Seat, type SeatView } from "./types.js";
import { goneTiles, unseen } from "./view.js";

// ---- how good is a rack? --------------------------------------------------------

/**
 * How hard the missing tiles are to get. The numbers were found by letting versions of the
 * computer player play each other (scripts/mahjongg-sim.mts). Bigger = harder.
 */
export const TUNING = {
  /** A group that can be finished by calling. */
  callable: 7,
  /** A big group in a concealed hand. */
  hidden: 14,
  /** Singles and pairs: only by drawing. */
  real: 13,
  /** Each further copy of the same tile is this much harder again. */
  again: 0.5,
  /** How much points count next to speed. */
  points: 0.35,
  /** What the hands besides the best one add. */
  others: 0.25,
  /** How much better a call must be than waiting. */
  call: 1.35,
};

interface Outlook {
  view: SeatView;
  /** Only the ways that can still be finished. */
  needs: Need[];
  unseen: number[];
  /** Harder to finish as the wall runs out. */
  late: number;
}

const known = new WeakMap<SeatView, Outlook>();

function outlook(view: SeatView, exposures = view.seats[view.seat]!.exposures): Outlook {
  const old = exposures === view.seats[view.seat]!.exposures ? known.get(view) : undefined;
  if (old) return old;
  const { gone, loose } = goneTiles(view);
  const own = exposures.reduce((n, e) => n + e.tiles.filter((t) => t === JOKER).length, 0);
  const none = new Array<number>(KINDS).fill(0); // what's in your rack isn't gone, so it needn't be counted
  const o = {
    view,
    needs: openNeeds(getCard(view.options.cardId), exposures).filter((n) => stillPossible(n, none, gone, loose - own)),
    unseen: unseen(view),
    late: 1 / Math.min(1, 0.15 + view.wallCount / 85),
  };
  if (exposures === view.seats[view.seat]!.exposures) known.set(view, o);
  return o;
}

const gap = new Float64Array(16);

/** Roughly how likely a way is to be finished, times what it's worth. Only good for comparing. */
function promise(o: Outlook, need: Need, counts: readonly number[]): number {
  let p = need.hand.points ** TUNING.points;
  let gaps = 0;
  const kReal = TUNING.real * o.late;
  const kBig = (need.hand.concealed ? TUNING.hidden : TUNING.callable) * o.late;
  const jokersOut = 0.5 * o.unseen[JOKER]!;
  for (let i = 0; i < need.tiles.length; i++) {
    const t = need.tiles[i]!;
    const have = counts[t]!;
    const real = need.real[i]!;
    let left = o.unseen[t]!;
    let nth = 1;
    for (let m = real - have; m > 0; m--, left--, nth += TUNING.again) {
      if (left <= 0) return 0;
      p *= left / (left + kReal * nth);
    }
    for (let m = need.any[i]! - Math.max(0, have - real); m > 0; m--, left--, nth += TUNING.again) {
      const reach = Math.max(left, 0) + jokersOut;
      gap[gaps++] = reach / (reach + kBig * nth);
    }
  }
  // Jokers in hand go where the tiles are hardest to get.
  for (let j = Math.min(counts[JOKER]!, gaps); j > 0; j--) {
    let worst = 0;
    for (let i = 1; i < gaps; i++) if (gap[i]! < gap[worst]!) worst = i;
    gap[worst] = 1;
  }
  for (let i = 0; i < gaps; i++) p *= gap[i]!;
  return p;
}

/** Ways this much further off than the nearest one don't count. */
const REACH = 2;

/** The promise of a whole rack: its best hand, and a little for every other one still in reach. */
function rackValue(o: Outlook, counts: readonly number[]): number {
  return valuesWithout(o, counts, [])[0]!;
}

/** The rack's value as it is, then without each of `kinds`. */
function valuesWithout(o: Outlook, counts: readonly number[], kinds: readonly Tile[]): number[] {
  const near = o.needs.map((n) => distance(n, counts));
  const limit = near.reduce((a, b) => Math.min(a, b), 14) + REACH;
  const sum = new Array<number>(kinds.length + 1).fill(0);
  const top = new Array<number>(kinds.length + 1).fill(0);
  const less = [...counts];
  for (let i = 0; i < o.needs.length; i++) {
    if (near[i]! > limit) continue;
    const need = o.needs[i]!;
    const p = promise(o, need, counts);
    for (let k = 0; k <= kinds.length; k++) {
      let q = p;
      if (k) {
        const t = kinds[k - 1]!;
        const at = need.tiles.indexOf(t);
        if (at >= 0 && counts[t]! <= need.real[at]! + need.any[at]!) {
          less[t]!--;
          q = promise(o, need, less);
          less[t]!++;
        }
      }
      sum[k]! += q;
      if (q > top[k]!) top[k] = q;
    }
  }
  return sum.map((x, k) => top[k]! + TUNING.others * (x - top[k]!));
}

/** What the rack is worth without each of its tiles (jokers left out), best to let go first. */
function rateDiscards(o: Outlook, rack: readonly Tile[]): { tile: Tile; value: number }[] {
  const kinds = [...new Set(rack)].filter((t) => t !== JOKER);
  const values = valuesWithout(o, countTiles(rack), kinds);
  return kinds.map((tile, i) => ({ tile, value: values[i + 1]! })).sort((a, b) => b.value - a.value || a.tile - b.tile);
}

// ---- your best hands --------------------------------------------------------------

export interface MissingTile {
  tile: Tile;
  count: number;
  /** Jokers may stand in. */
  jokerOk: boolean;
  /** Copies you can't see yet: in the wall or on someone's rack. */
  unseen: number;
}

export interface HandOption {
  hand: HandDef;
  /** The best suits, number and wind for your tiles. */
  way: Way;
  /** The hand's groups in card order; `have` of each group are yours already, `jokers` of those are jokers. */
  groups: (WayGroup & { have: number; jokers: number; exposed: boolean })[];
  /** How many tiles you still need. */
  distance: number;
  missing: MissingTile[];
  /** 0 to 100, compared with your best hand. Not a percentage of winning. */
  score: number;
  why: string;
}

/** The best few hands for your tiles, best first. Empty when none can be finished any more. */
export function bestHands(view: SeatView, limit = 5): HandOption[] {
  const o = outlook(view);
  const counts = countTiles(view.rack);
  const best = new Map<string, { need: Need; value: number }>();
  for (const need of o.needs) {
    const value = promise(o, need, counts);
    const old = best.get(need.hand.id);
    if (value > 0 && (!old || value > old.value)) best.set(need.hand.id, { need, value });
  }
  const list = [...best.values()].sort((a, b) => b.value - a.value).slice(0, limit);
  const top = list[0]?.value ?? 1;
  return list.map(({ need, value }) => explain(view, o, need, Math.max(1, Math.round((100 * value) / top))));
}

function explain(view: SeatView, o: Outlook, need: Need, score: number): HandOption {
  const counts = countTiles(view.rack);
  const shown = [...view.seats[view.seat]!.exposures];
  const groups: HandOption["groups"] = need.way.groups.map((g) => {
    const i = shown.findIndex((e) => e.tile === g.tile && e.tiles.length === g.count);
    const e = i < 0 ? null : shown.splice(i, 1)[0]!;
    return { ...g, have: e ? g.count : 0, jokers: e ? e.tiles.filter((t) => t === JOKER).length : 0, exposed: !!e };
  });
  const open = groups.filter((g) => !g.exposed);
  for (const g of [...open].sort((a, b) => Number(a.count >= 3) - Number(b.count >= 3))) {
    g.have = Math.min(g.count, counts[g.tile]!);
    counts[g.tile]! -= g.have;
  }
  for (const g of open) {
    if (g.count < 3) continue;
    g.jokers = Math.min(g.count - g.have, counts[JOKER]!);
    counts[JOKER]! -= g.jokers;
    g.have += g.jokers;
  }
  const missing: MissingTile[] = [];
  for (const g of open) {
    if (g.have === g.count) continue;
    const jokerOk = g.count >= 3;
    const same = missing.find((m) => m.tile === g.tile && m.jokerOk === jokerOk);
    if (same) same.count += g.count - g.have;
    else missing.push({ tile: g.tile, count: g.count - g.have, jokerOk, unseen: o.unseen[g.tile]! });
  }
  const away = missing.reduce((n, m) => n + m.count, 0);
  if (getCard(view.options.cardId).secret) {
    const why = away ? `You need ${countWord(away, "more tile")}. Read that line on your card.` : "It's complete!";
    return { hand: need.hand, way: need.way, groups, distance: away, missing, score, why };
  }
  const jokers = groups.reduce((n, g) => n + g.jokers, 0);
  const bits = [away === 0 ? "It's complete!" : `You need ${countWord(away, "more tile")}.`];
  const scarce = missing.find((m) => m.unseen <= m.count && (!m.jokerOk || m.unseen < m.count));
  if (away && scarce) bits.push(scarce.unseen < scarce.count ? `Only a joker can finish the ${tileName(scarce.tile)}s now.` : `Watch out: hardly any ${tileName(scarce.tile)}s are left.`);
  else if (missing.length && missing.every((m) => m.jokerOk) && !need.hand.concealed) bits.push("Jokers and called tiles can fill every gap.");
  else if (missing.some((m) => !m.jokerOk)) bits.push("Its pairs or singles can't use jokers.");
  if (jokers && away) bits.push(`${jokers === 1 ? "Your joker is" : "Your jokers are"} already working in it.`);
  if (need.hand.concealed) bits.push("It's concealed: you can only call the last tile.");
  return { hand: need.hand, way: need.way, groups, distance: away, missing, score, why: bits.join(" ") };
}

const countWord = (n: number, noun: string) => `${NUMBER_WORDS[n] ?? n} ${noun}${n === 1 ? "" : "s"}`;
const listWords = (words: string[]) => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);

/** Can any hand on the card still be finished with these tiles, going by what you can see? */
export function canStillWin(view: SeatView): boolean {
  return outlook(view).needs.length > 0;
}

// ---- which tiles to keep -------------------------------------------------------------

export interface TileAdvice {
  tile: Tile;
  verdict: "keep" | "maybe" | "let go";
  /** Which of your best hands use it. */
  usedBy: HandDef[];
  why: string;
}

/** One line for each different tile in your rack, in rack order. */
export function tileAdvice(view: SeatView): TileAdvice[] {
  const { secret } = getCard(view.options.cardId);
  const hands = bestHands(view, 4);
  const counts = countTiles(view.rack);
  return [...new Set(view.rack)].map((tile) => {
    if (tile === JOKER) return { tile, verdict: "keep", usedBy: [], why: "Always keep a joker. It can be any tile in a group of three or more." };
    const using = hands.filter((h) => h.groups.some((g) => g.tile === tile && !g.exposed));
    const usedBy = using.map((h) => h.hand);
    if (!using.length) return { tile, verdict: "let go", usedBy, why: "None of your best hands use it." };
    const wants = (h: HandOption) => h.groups.reduce((n, g) => n + (g.tile === tile && !g.exposed ? g.count : 0), 0);
    if (using.includes(hands[0]!)) {
      const extra = counts[tile]! - wants(hands[0]!);
      if (extra > 0 && secret) return { tile, verdict: "maybe", usedBy, why: `You have more of these than ${callIt(hands[0]!.hand)} can use.` };
      if (extra > 0) return { tile, verdict: "maybe", usedBy, why: `${hands[0]!.hand.name} only needs ${NUMBER_WORDS[wants(hands[0]!)]}, so you have ${NUMBER_WORDS[extra]} to spare.` };
      return { tile, verdict: "keep", usedBy, why: using.length > 1 ? `Part of ${listWords(using.map((h) => callIt(h.hand)))}.` : `Part of ${callIt(using[0]!.hand)}, your best hand.` };
    }
    return { tile, verdict: "maybe", usedBy, why: `Not in your best hand, but ${listWords(using.map((h) => callIt(h.hand)))} could use it.` };
  });
}

// ---- risk ------------------------------------------------------------------------------

export interface Risk {
  level: "safe" | "low" | "medium" | "high";
  /** 0 to 1, for comparing tiles. */
  amount: number;
  /** Who it could help. */
  seats: Seat[];
  why: string;
}

/** What another player could still be making, going by what everybody sees. */
const guesses = new WeakMap<SeatView, Need[][]>();

function couldBeMaking(view: SeatView): Need[][] {
  let all = guesses.get(view);
  if (!all) {
    const { gone, loose } = goneTiles(view);
    const none = new Array<number>(KINDS).fill(0);
    all = view.seats.map((p, seat) => {
      if (seat === view.seat || p.dead) return [];
      const own = p.exposures.reduce((n, e) => n + e.tiles.filter((t) => t === JOKER).length, 0);
      return openNeeds(getCard(view.options.cardId), p.exposures).filter((n) => stillPossible(n, none, gone, loose - own));
    });
    guesses.set(view, all);
  }
  return all;
}

/** Could this tile, discarded now, give somebody mah jongg? */
export function discardRisk(view: SeatView, tile: Tile): Risk {
  if (tile === JOKER) return { level: "safe", amount: 0, seats: [], why: "Nobody can call a joker. It's the safest discard, but also your most useful tile." };
  const making = couldBeMaking(view);
  let amount = 0;
  let worst: { seat: Seat; share: number; shown: number } | null = null;
  const seats: Seat[] = [];
  view.seats.forEach((p, seat) => {
    if (seat === view.seat || p.dead) return;
    const shown = p.exposures.reduce((n, e) => n + e.tiles.length, 0);
    const open = making[seat]!;
    if (!open.length) return;
    const share = open.filter((n) => n.tiles.includes(tile)).length / open.length;
    // How close they probably are: what they've shown, and how long the game has gone on.
    const ready = Math.min(1, (shown / 11) ** 2 + Math.max(0, 0.35 * (1 - view.wallCount / 60)));
    const danger = share * ready;
    if (share > 0 && shown > 0) seats.push(seat);
    amount = 1 - (1 - amount) * (1 - danger);
    if (!worst || danger > worst.share * Math.min(1, (worst.shown / 11) ** 2)) worst = { seat, share, shown };
  });
  const out = copies(tile) - unseen(view)[tile]!;
  if (out >= copies(tile) - 1) amount *= 0.35; // they'd need it as a single tile, or with jokers
  const level = amount < 0.03 ? "safe" : amount < 0.12 ? "low" : amount < 0.35 ? "medium" : "high";
  const w = worst as { seat: Seat; share: number; shown: number } | null;
  const name = w && w.shown ? view.seats[w.seat]!.name : "";
  const why =
    level === "safe" ? "Very unlikely to help anyone right now."
    : name && getCard(view.options.cardId).secret ? `${name} has shown ${countWord(w!.shown, "tile")} and may be waiting for it.`
    : name && w!.share > 0 ? `${name} has shown ${countWord(w!.shown, "tile")}, and ${w!.share > 0.6 ? "most" : w!.share > 0.25 ? "some" : "a few"} of the hands that fit use this one.`
    : view.wallCount < 40 ? "It's late, so somebody may be waiting for it."
    : "Nobody has shown much yet.";
  return { level, amount, seats, why };
}

// ---- what to do now ----------------------------------------------------------------------

export interface Suggestion {
  action: Action;
  why: string;
}

/** How careful to be with discards: 0 never thinks of the others. */
export interface Style {
  care: number;
}
export const HELPER_STYLE: Style = { care: 0.8 };

/** Three tiles to pass, or fewer on a blind pass when your rack is too good to break up. */
export function suggestPass(view: SeatView): Suggestion {
  const blind = BLIND_PASSES.includes(view.charlestonStep);
  const { tiles, losses } = leastUseful(view, 3);
  let n = 3;
  if (blind) while (n > 0 && losses[n - 1]! > 0.35) n--;
  const pass = tiles.slice(0, n);
  const names = listWords(pass.map((t) => countName(t, 1)));
  const why =
    n === 3 ? `${names[0]!.toUpperCase()}${names.slice(1)} fit your best hands least.`
    : n === 0 ? "Everything you have is useful. Pass blind: send the arriving tiles straight on."
    : `Your other tiles all help you. Pass ${names} and let ${n === 2 ? "one arriving tile" : "two arriving tiles"} go on unseen.`;
  return { action: { type: "PASS", tiles: pass }, why };
}

/** The tiles your rack misses least, and how much of its promise each one costs (0-1). */
function leastUseful(view: SeatView, n: number): { tiles: Tile[]; losses: number[] } {
  const o = outlook(view);
  let rack = view.rack;
  const start = rackValue(o, countTiles(rack)) || 1e-9;
  let before = start;
  const tiles: Tile[] = [];
  const losses: number[] = [];
  while (tiles.length < n) {
    const pick = rateDiscards(o, rack)[0];
    if (!pick) break;
    tiles.push(pick.tile);
    losses.push(1 - pick.value / (before || 1e-9));
    before = pick.value;
    rack = without(rack, [pick.tile])!;
  }
  return { tiles, losses };
}

export function suggestVote(view: SeatView): Suggestion {
  const { losses } = leastUseful(view, 3);
  const again = losses.reduce((a, b) => a + b, 0) < 0.75;
  return {
    action: { type: "VOTE", again },
    why: again ? "You still have tiles you don't need, so three more passes should help." : "Your tiles work well together. Passing more would break them up.",
  };
}

export function suggestCourtesy(view: SeatView): Suggestion {
  const { tiles, losses } = leastUseful(view, 3);
  let n = 0;
  while (n < 3 && losses[n]! < 0.2) n++;
  const pass = tiles.slice(0, n);
  return {
    action: { type: "COURTESY", tiles: pass },
    why: n ? `You can spare ${listWords(pass.map((t) => countName(t, 1)))}.` : "You don't have a tile to spare, so pass none.",
  };
}

const NO_RISK: Risk = { level: "safe", amount: 0, seats: [], why: "" };

/** Every tile you could discard, best first, with its risk. */
export function rankDiscards(view: SeatView, style: Style = HELPER_STYLE): { tile: Tile; value: number; risk: Risk }[] {
  const o = outlook(view);
  const rated = rateDiscards(o, view.rack);
  const top = rated[0]?.value || 1e-9;
  const near = closest(o.needs, countTiles(view.rack));
  // The further you are from winning, the more it pays to play safe.
  const care = style.care * (0.35 + 0.16 * Math.min(near, 6));
  return rated
    .map(({ tile, value }) => ({ tile, value: value / top, risk: care ? discardRisk(view, tile) : NO_RISK }))
    .sort((a, b) => b.value - care * b.risk.amount - (a.value - care * a.risk.amount));
}

export function suggestDiscard(view: SeatView, style: Style = HELPER_STYLE): Suggestion & { risk: Risk } {
  const list = rankDiscards(view, style);
  const pick = list[0];
  if (!pick) return { action: { type: "DISCARD", tile: JOKER }, why: "You only have jokers left to discard.", risk: discardRisk(view, JOKER) };
  const useful = [...list].sort((a, b) => b.value - a.value)[0]!;
  const why =
    !outlook(view).needs.length
      ? "The tiles for every hand you could make are gone, so you can't win this one. Just throw what helps the others least."
      : useful.tile !== pick.tile && useful.risk.amount > pick.risk.amount
      ? `You need the ${tileName(useful.tile)} even less, but that one could help ${useful.risk.seats.length ? listWords(useful.risk.seats.map((s) => view.seats[s]!.name)) : "somebody"}. This is safer.`
      : bestHands(view, 3).every((h) => !h.groups.some((g) => g.tile === pick.tile && !g.exposed))
        ? "None of your best hands need it."
        : "Of all your tiles, you'll miss this one least.";
  return { action: { type: "DISCARD", tile: pick.tile }, why, risk: pick.risk };
}

/** Declare the hand by name, and say "jokerless" when it is. */
export function claimFor(win: Match): Extract<Action, { type: "MAHJONGG" }> {
  const jokerless = !win.hand.noJokers && win.groups.every((g) => !g.jokers);
  return { type: "MAHJONGG", handId: win.hand.id, ...(jokerless ? { jokerless } : {}) };
}
const sayIt = (win: Match) => (claimFor(win).jokerless ? "Say mah jongg, and say jokerless too: that doubles the points!" : "That's mah jongg!");

export interface CallAdvice extends Suggestion {
  /** Is calling better than waiting? */
  worthIt: boolean;
  /** Hands you could still make now, but not after this call. */
  givesUp: HandDef[];
}

/** The discard on the table: call it, win with it, or let it go? Null if you can't use it. */
export function callAdvice(view: SeatView, eager = 1): CallAdvice | null {
  const win = winningMatch(view);
  if (view.phase !== "CALL" || !view.window || view.window.from === view.seat) return null;
  if (win) return { action: claimFor(win), worthIt: true, givesUp: [], why: `It completes ${callIt(win.hand)}. ${sayIt(win)}` };
  const options = callOptions(view);
  if (!options.length) return null;
  const { tile, from } = view.window;
  const now = outlook(view);
  const before = rackValue(now, countTiles(view.rack));
  let best: { tiles: Tile[]; value: number; needs: Need[]; away: number } | null = null;
  for (const tiles of options) {
    const exposures = [...view.seats[view.seat]!.exposures, { tile, tiles: [tile, ...tiles], from }];
    // The tile on the table isn't gone: it would be yours.
    const o = outlook({ ...view, discards: view.discards.slice(0, -1) }, exposures);
    const rest = without(view.rack, tiles)!;
    const value = rateDiscards(o, rest)[0]?.value ?? 0;
    if (!best || value > best.value) best = { tiles, value, needs: o.needs, away: closest(o.needs, countTiles(rest)) };
  }
  const left = new Set(best!.needs.map((n) => n.hand.id));
  const givesUp = bestHands(view, 4).filter((h) => !left.has(h.hand.id)).map((h) => h.hand);
  // Waiting is worth something too: your next draw may help, and nobody learns what you're making.
  const worthIt = best!.value * eager > before * TUNING.call;
  const size = NUMBER_WORDS[best!.tiles.length + 1];
  const lost = givesUp.length ? ` It gives up ${listWords(givesUp.map(callIt))}.` : "";
  return {
    action: worthIt ? { type: "CALL", tiles: best!.tiles } : { type: "SKIP" },
    worthIt,
    givesUp,
    why: worthIt
      ? `Call it for a group of ${size}: ${best!.away < closest(now.needs, countTiles(view.rack)) ? "that brings you closer" : "that suits your most promising hands"}.${lost}`
      : `Let it go. You could make a group of ${size}, but it wouldn't help your best hands enough.${lost}`,
  };
}

export interface ExchangeAdvice extends Suggestion {
  action: Extract<Action, { type: "EXCHANGE" }>;
  worthIt: boolean;
}

/** Joker exchanges you can make now, best first. */
export function exchangeAdvice(view: SeatView): ExchangeAdvice[] {
  const o = outlook(view);
  const now = rackValue(o, countTiles(view.rack));
  return exchangeOptions(view)
    .map((action) => {
      const value = rackValue(o, countTiles([...without(view.rack, [action.tile])!, JOKER]));
      const whose = action.seat === view.seat ? "your own rack" : `${view.seats[action.seat]!.name}'s rack`;
      const worthIt = value >= now;
      const why = worthIt
        ? `Give your ${tileName(action.tile)} and take the joker from ${whose}. A joker fits more hands.`
        : `You could take the joker from ${whose}, but your best hand needs that real ${tileName(action.tile)}.`;
      return { action, worthIt, why, value };
    })
    .sort((a, b) => b.value - a.value)
    .map(({ action, worthIt, why }) => ({ action, worthIt, why }));
}

/** The one thing the helper would do now, and why. Null when it isn't up to you. */
export function suggest(view: SeatView, style: Style = HELPER_STYLE): Suggestion | null {
  const s = view.asked ? suggestion(view, style) : null;
  // Only these two: the advice behind it holds whole hands, and this may be sent.
  return s && { action: s.action, why: s.why };
}

function suggestion(view: SeatView, style: Style): Suggestion | null {
  switch (view.phase) {
    case "CHARLESTON":
      if (!whyNot(view, { type: "MAHJONGG" })) return { action: claimFor(winningMatch(view)!), why: "You were dealt a complete hand. That almost never happens!" };
      return suggestPass(view);
    case "VOTE":
      return suggestVote(view);
    case "COURTESY":
      return suggestCourtesy(view);
    case "CALL":
      return callAdvice(view) ?? { action: { type: "SKIP" }, why: "You can't use this tile." };
    case "DRAW":
      return { action: { type: "DRAW" }, why: "Nobody took the discard. Draw your tile from the wall." };
    case "TURN": {
      const win = winningMatch(view);
      if (win) return { action: claimFor(win), why: `Your 14 tiles make ${callIt(win.hand)}. ${sayIt(win)}` };
      const swap = exchangeAdvice(view).find((x) => x.worthIt);
      return swap ?? suggestDiscard(view, style);
    }
    case "HAND_OVER":
      return { action: { type: "READY" }, why: "On to the next hand." };
    default:
      return null;
  }
}

// ---- all of it at once ----------------------------------------------------------------------

export interface HelpHand {
  id: string;
  /** Our name for it, or "" on a card without names. */
  name: string;
  /** "Consecutive Run, line 3". */
  place: string;
  sectionName: string;
  line: number;
  distance: number;
  score: number;
  why: string;
  /** Everything about the hand. Null for a secret card. */
  detail: HandOption | null;
}

/** Everything the helper has to say to one player now. Plain data. */
export interface Help {
  suggestion: Suggestion | null;
  hands: HelpHand[];
  tiles: { tile: Tile; verdict: TileAdvice["verdict"]; why: string; usedBy: string[] }[];
  call: { worthIt: boolean; why: string; givesUp: string[] } | null;
  exchanges: ExchangeAdvice[];
  /** On your turn: how risky each tile would be to discard. */
  risks: { tile: Tile; level: Risk["level"]; why: string }[];
  /** False when no hand on the card can be finished any more. */
  alive: boolean;
}

/**
 * The whole helper for one player. With an open card the browser can call this itself. For
 * a secret card the server does, about the rack that player really holds, and sends the result.
 */
export function help(view: SeatView): Help | null {
  const card = findCard(view.options.cardId);
  if (!card) return null;
  const playing = view.phase !== "HAND_OVER" && view.phase !== "MATCH_OVER" && !view.seats[view.seat]!.dead;
  const hands = playing ? bestHands(view, card.secret ? 3 : 5) : [];
  const call = playing ? callAdvice(view) : null;
  const myTurn = playing && view.phase === "TURN" && view.turn.seat === view.seat;
  return {
    suggestion: suggest(view),
    hands: hands.map((o) => ({
      id: o.hand.id,
      name: o.hand.name,
      place: placeOf(o.hand),
      sectionName: o.hand.sectionName,
      line: o.hand.line,
      distance: o.distance,
      score: o.score,
      why: o.why,
      detail: card.secret ? null : o,
    })),
    tiles: playing ? tileAdvice(view).map((t) => ({ tile: t.tile, verdict: t.verdict, why: t.why, usedBy: t.usedBy.map((h) => h.id) })) : [],
    call: call && { worthIt: call.worthIt, why: call.why, givesUp: call.givesUp.map((h) => h.id) },
    exchanges: playing ? exchangeAdvice(view).map(({ action, worthIt, why }) => ({ action, worthIt, why })) : [],
    risks: myTurn ? [...new Set(view.rack)].map((tile) => discardRisk(view, tile)).map(({ level, why }, i) => ({ tile: [...new Set(view.rack)][i]!, level, why })) : [],
    alive: !playing || hands.length > 0,
  };
}
