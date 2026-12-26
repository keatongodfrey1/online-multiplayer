/**
 * What is allowed, and why not. Works from a SeatView, so the browser can ask the same
 * question before sending anything, and gets the same words the server would use.
 */
import { findCard } from "./cards.js";
import { nextAlive } from "./view.js";
import { findMatch, isGoodExposure, openNeeds } from "./matcher.js";
import { countName, isTile, JOKER, NUMBER_WORDS, type Tile, tileName, without } from "./tiles.js";
import { type Action, BLIND_PASSES, type Exposure, type Reason, type ReasonCode, type SeatView } from "./types.js";

const no = (code: ReasonCode, text: string): Reason => ({ code, text });

/** Null if you may do it; otherwise the reason. */
export function whyNot(view: SeatView, action: Action): Reason | null {
  const me = view.seats[view.seat]!;
  if (view.phase === "MATCH_OVER") return no("NOT_NOW", "The match is over.");
  if (action.type === "READY") {
    if (view.phase !== "HAND_OVER") return no("NOT_NOW", "This hand isn't over yet.");
    return view.asked ? null : no("ALREADY_ANSWERED", "You're ready. The others are still looking.");
  }
  if (view.phase === "HAND_OVER") return no("NOT_NOW", "This hand is over. Tap Ready for the next one.");
  if (me.dead) return no("DEAD", "Your hand is dead, so you sit out until the next hand.");
  if (action.type === "CHALLENGE") return whyNotChallenge(view, action.seat);

  switch (view.phase) {
    case "CHARLESTON":
      if (action.type === "PASS") return whyNotPass(view, action.tiles);
      if (action.type === "MAHJONGG" && view.charlestonStep === 0 && !view.passes.length && view.seat === view.east && winningMatch(view)) return null;
      return no("NOT_NOW", "Everyone is passing tiles. Choose three to pass.");
    case "VOTE":
      if (action.type !== "VOTE") return no("NOT_NOW", "First decide together whether to do the second Charleston.");
      return view.asked || view.answer ? null : no("ALREADY_ANSWERED", "You've already answered.");
    case "COURTESY":
      if (action.type !== "COURTESY") return no("NOT_NOW", "Choose 0 to 3 tiles for the player across from you.");
      if (action.tiles.length > 3) return no("WRONG_COUNT", "You can pass up to three tiles across.");
      return tilesToPass(view, action.tiles);
    case "CALL":
      return whyNotAnswer(view, action);
    case "DRAW":
      if (action.type === "TAKE_BACK") {
        if (view.discards[view.discards.length - 1]?.seat !== view.seat || view.turn.seat === view.seat) return no("NOT_NOW", "That isn't your discard.");
        return view.options.safetyNet ? null : no("TOO_LATE", "At an Official table a tile that's down stays down.");
      }
      if (action.type !== "DRAW") return no("NOT_NOW", view.turn.seat === view.seat ? "Draw a tile first." : `Wait for ${view.seats[view.turn.seat]!.name} to draw.`);
      return view.turn.seat === view.seat ? null : no("NOT_YOUR_TURN", `It's ${view.seats[view.turn.seat]!.name}'s turn to draw.`);
    case "TURN":
      return whyNotTurn(view, action);
  }
}

function tilesToPass(view: SeatView, tiles: Tile[]): Reason | null {
  if (tiles.includes(JOKER)) return no("JOKER_PASS", "Jokers can never be passed. Keep it: it's the most useful tile there is.");
  return whyNotInRack(view, tiles);
}

function whyNotInRack(view: SeatView, tiles: Tile[]): Reason | null {
  if (without(view.rack, tiles)) return null;
  return no("NOT_IN_RACK", "You don't have those tiles in your rack.");
}

function whyNotPass(view: SeatView, tiles: Tile[]): Reason | null {
  if (tiles.length > 3) return no("WRONG_COUNT", "Pass three tiles, no more.");
  if (tiles.length < 3 && !BLIND_PASSES.includes(view.charlestonStep)) {
    return no("NO_BLIND", "Pass three tiles. You may only pass fewer, and send arriving tiles on unseen, on the last pass of a Charleston.");
  }
  return tilesToPass(view, tiles);
}

function whyNotAnswer(view: SeatView, action: Action): Reason | null {
  const { window } = view;
  if (!window) return no("NOT_NOW", "There's no tile to call.");
  switch (action.type) {
    case "CALL":
    case "MAHJONGG":
    case "SKIP":
      break;
    case "TAKE_BACK":
      if (window.from !== view.seat) return no("NOT_NOW", "That isn't your discard.");
      return view.options.safetyNet ? null : no("TOO_LATE", "At an Official table a tile that's down stays down.");
    case "WAIT":
      if (window.from === view.seat) return no("NOT_ASKED", "You discarded this tile, so there's nothing to think about.");
      return window.waits[view.seat] ? no("ALREADY_ANSWERED", "You've already asked everyone to wait.") : null;
    case "DRAW":
      return nextAlive(view.seats, window.from) === view.seat ? null : no("NOT_YOUR_TURN", "You're not the next to draw.");
    default:
      return no("NOT_NOW", "A tile was just discarded. Wait until everyone has decided about it.");
  }
  if (window.from === view.seat) return no("NOT_ASKED", "You discarded this tile, so you can't call it.");
  if (action.type === "SKIP") return view.asked || view.answer ? null : no("NOT_ASKED", "There's nothing for you to decide.");
  if (action.type === "MAHJONGG") {
    if (!judge(view) || winningMatch(view)) return null;
    return no("NOT_MAHJONGG", `With the ${tileName(window.tile)}, ${notYet(view, [...view.rack, window.tile])}`);
  }
  return whyNotExpose(view, window.tile, action.tiles, view.rack, view.seats[view.seat]!.exposures);
}

/** Can these rack tiles go down with the called tile? `rack` is what they may come from. */
function whyNotExpose(view: SeatView, called: Tile, tiles: Tile[], rack: Tile[], earlier: readonly Exposure[]): Reason | null {
  if (called === JOKER) return no("JOKER_DISCARDED", "A discarded joker is dead. Nobody can call it.");
  if (!without(rack, tiles)) return no("NOT_IN_RACK", "You don't have those tiles in your rack.");
  if (tiles.length < 1 || tiles.length > 5) return no("BAD_REQUEST", "Choose the tiles from your rack that go with it.");
  if (tiles.length === rack.length) return no("CALL_TOO_BIG", "Keep a tile to discard. If this completes your hand, say mah jongg instead.");
  if (!view.options.safetyNet) return null; // a strict table lets you get it wrong
  const name = tileName(called);
  const wrong = tiles.find((t) => t !== called && t !== JOKER);
  if (wrong !== undefined) return no("CALL_MIXED", `A called group must be all the same tile. You can add ${name}s and jokers, not ${countName(wrong, 1)}.`);
  if (tiles.length < 2) return no("CALL_PAIR_ONLY", "You can't call a tile for a pair or a single, unless it gives you mah jongg. A called group needs at least three.");
  const exposure = { tile: called, tiles: [called, ...tiles] };
  const card = findCard(view.options.cardId);
  if (!card || openNeeds(card, [...earlier, exposure]).length) return null; // no card here: the server decides
  if (card.secret) return no("NO_HAND", "That group doesn't fit a hand you may still call for. Check the line on your card, and its X or C.");
  const size = NUMBER_WORDS[exposure.tiles.length]!;
  const hidden = card.hands.some((h) => h.concealed && h.ways.some((w) => w.groups.some((g) => g.tile === called && g.count === exposure.tiles.length)));
  if (!earlier.length && hidden) {
    return no("CONCEALED_ONLY", `Only concealed hands use ${size} ${name}s, and those may not call anything but their last tile.`);
  }
  return no(
    "NO_HAND",
    earlier.length
      ? `No hand on the card has ${size} ${name}s together with what you've already shown.`
      : `No hand on the card uses a group of ${size} ${name}s.`
  );
}

function whyNotTurn(view: SeatView, action: Action): Reason | null {
  if (view.turn.seat !== view.seat) return no("NOT_YOUR_TURN", `It's ${view.seats[view.turn.seat]!.name}'s turn.`);
  const mine = view.seats[view.seat]!.exposures;
  switch (action.type) {
    case "DISCARD":
      return whyNotInRack(view, [action.tile]);
    case "MAHJONGG":
      if (!judge(view) || winningMatch(view)) return null;
      return no("NOT_MAHJONGG", `Not yet: ${notYet(view, view.rack)}`);
    case "CHANGE": {
      if (view.turn.via !== "CALL") return no("NOTHING_TO_CHANGE", "You can only change a group you called this turn. Earlier ones are fixed.");
      const last = mine[mine.length - 1]!;
      const jokers = [...view.rack, ...last.tiles].filter((t) => t === JOKER).length - view.turn.gotJokers;
      if (action.tiles.filter((t) => t === JOKER).length > jokers) return no("NEW_JOKER", "A joker you've just exchanged can't go into the group you called this turn.");
      return whyNotExpose(view, last.tile, action.tiles, [...view.rack, ...last.tiles.slice(1)], mine.slice(0, -1));
    }
    case "EXCHANGE": {
      const target = view.seats[action.seat]?.exposures[action.exposure];
      if (!target || !target.tiles.includes(JOKER)) return no("NO_JOKER_THERE", "There's no joker in that group.");
      if (!isGoodExposure(target)) return no("WRONG_TILE", "That group is a mistake, so its jokers can't be exchanged.");
      if (action.tile !== target.tile) return no("WRONG_TILE", `That joker stands for ${countName(target.tile, 1)}. Only the real tile can take its place.`);
      if (!view.rack.includes(action.tile)) return no("NOT_IN_RACK", `You need ${countName(target.tile, 1)} in your rack to take that joker.`);
      return null;
    }
    case "CALL":
    case "SKIP":
    case "WAIT":
      return no("NOT_NOW", "There's no discard to call right now.");
    case "DRAW":
      return no("NOT_NOW", "You already have 14 tiles. Discard one.");
    case "UNCALL":
      if (view.turn.via !== "CALL") return no("NOTHING_TO_CHANGE", "You haven't called a tile this turn.");
      if (!view.options.safetyNet) return no("TOO_LATE", "At an Official table a call stands once your tiles are on show.");
      return view.turn.gotJokers ? no("TOO_LATE", "You've swapped a joker since, so the call stands.") : null;
    case "TAKE_BACK":
      return no("TOO_LATE", "The others have already decided about it.");
    default:
      return no("NOT_NOW", "The Charleston is over.");
  }
}

function whyNotChallenge(view: SeatView, seat: number): Reason | null {
  if (view.options.safetyNet) return no("SAFETY_NET", "At this table the game itself prevents mistakes, so no hand can be dead.");
  if (view.phase !== "TURN" && view.phase !== "CALL" && view.phase !== "DRAW") return no("NOT_NOW", "You can only do that while tiles are being discarded.");
  const target = view.seats[seat];
  if (!target || seat === view.seat) return no("BAD_REQUEST", "You can't declare your own hand dead.");
  if (target.dead) return no("BAD_REQUEST", "That hand is dead already.");
  if (view.phase === "TURN" && view.turn.seat === seat && view.turn.via === "CALL") return no("NOT_NOW", `${target.name} may still put that group right until they discard.`);
  if (!target.exposures.length) return no("BAD_REQUEST", `${target.name} hasn't shown any tiles, so there's nothing to go by.`);
  return null;
}

/** Does the game itself check a mah jongg before it's declared? Only at a Learning table, and only where the card is. */
const judge = (view: SeatView) => view.options.safetyNet && findCard(view.options.cardId) !== undefined;

/** The hand this player would win with right now: with the discard during a call, else as they are. */
export function winningMatch(view: SeatView, named?: string) {
  const card = findCard(view.options.cardId);
  if (!card) return null;
  const rack = view.phase === "CALL" && view.window ? [...view.rack, view.window.tile] : view.rack;
  if (view.phase === "CALL" && view.window?.tile === JOKER) return null;
  return findMatch(card, rack, view.seats[view.seat]!.exposures, named);
}

function notYet(view: SeatView, rack: Tile[]): string {
  const held = rack.length + view.seats[view.seat]!.exposures.reduce((n, e) => n + e.tiles.length, 0);
  return held === 14 ? "your 14 tiles don't match any hand on the card." : "you need 14 tiles that match a hand on the card.";
}

/** Every group you could make with a tile somebody discarded, biggest use of real tiles first. */
export function callOptions(view: SeatView): Tile[][] {
  const { window } = view;
  if (!window || window.from === view.seat || window.tile === JOKER || view.seats[view.seat]!.dead) return [];
  const real = view.rack.filter((t) => t === window.tile).length;
  const jokers = view.rack.filter((t) => t === JOKER).length;
  const options: Tile[][] = [];
  const safe: SeatView = { ...view, options: { ...view.options, safetyNet: true } };
  for (let size = 2; size <= 5; size++) {
    for (let r = Math.min(real, size); r >= Math.max(0, size - jokers); r--) {
      const tiles = [...new Array<Tile>(r).fill(window.tile), ...new Array<Tile>(size - r).fill(JOKER)];
      if (whyNotExpose(safe, window.tile, tiles, view.rack, view.seats[view.seat]!.exposures)) break;
      options.push(tiles);
    }
  }
  return options;
}

/** Joker exchanges you could make right now. */
export function exchangeOptions(view: SeatView): Extract<Action, { type: "EXCHANGE" }>[] {
  if (view.phase !== "TURN" || view.turn.seat !== view.seat || view.seats[view.seat]!.dead) return [];
  return view.seats.flatMap((p, seat) =>
    p.exposures.flatMap((e, exposure) =>
      isGoodExposure(e) && e.tiles.includes(JOKER) && view.rack.includes(e.tile) ? [{ type: "EXCHANGE" as const, seat, exposure, tile: e.tile }] : []
    )
  );
}

const TYPES = ["PASS", "VOTE", "COURTESY", "DISCARD", "CALL", "SKIP", "WAIT", "DRAW", "TAKE_BACK", "UNCALL", "MAHJONGG", "CHANGE", "EXCHANGE", "CHALLENGE", "READY"];

/** Rebuild an action from anything a client sent; null if it isn't one. */
export function parseAction(raw: unknown): Action | null {
  if (typeof raw !== "object" || raw === null) return null;
  const { type, tiles, tile, seat, exposure, again, handId, jokerless } = raw as Record<string, unknown>;
  if (typeof type !== "string" || !TYPES.includes(type)) return null;
  const isSmall = (x: unknown): x is number => typeof x === "number" && Number.isInteger(x) && x >= 0 && x < 8;
  switch (type) {
    case "PASS":
    case "COURTESY":
    case "CALL":
    case "CHANGE":
      return Array.isArray(tiles) && tiles.length <= 5 && tiles.every(isTile) ? { type, tiles: [...tiles] } : null;
    case "VOTE":
      return typeof again === "boolean" ? { type, again } : null;
    case "DISCARD":
      return isTile(tile) ? { type, tile } : null;
    case "EXCHANGE":
      return isTile(tile) && isSmall(seat) && isSmall(exposure) ? { type, seat, exposure, tile } : null;
    case "CHALLENGE":
      return isSmall(seat) && seat < 4 ? { type, seat } : null;
    case "MAHJONGG":
      return { type, ...(typeof handId === "string" && handId.length <= 40 ? { handId } : {}), ...(jokerless === true ? { jokerless } : {}) };
    default:
      return { type } as Action;
  }
}
