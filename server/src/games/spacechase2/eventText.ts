/**
 * Turns engine events into the public event stream + log lines, with player
 * NAMES (never "p0"). Everything here is public: the engine never puts the
 * Satellite peek or the deck order in an event.
 */
import {
  SC2_ABILITY_INFO,
  SC2_CARD_INFO,
  sc2CardKey,
  type SC2AbilityId,
  SpaceChase2Engine as SC2,
} from "@backbone/shared";

type GameEvent = SC2.GameEvent;

/** The flat, public row the room copies into an SC2Event. */
export interface EventRow {
  type: string;
  player: string;
  target: string;
  card: number;
  from: number;
  to: number;
  amount: number;
  dice: number[];
  detail: string;
  text: string;
}

function cardName(id: number | undefined): string {
  if (!id) return "";
  try {
    return SC2_CARD_INFO[sc2CardKey(id)].name;
  } catch {
    return "a card";
  }
}
function cardText(id: number): string {
  try {
    return SC2_CARD_INFO[sc2CardKey(id)].text;
  } catch {
    return "";
  }
}
function abilityName(a: SC2AbilityId | undefined): string {
  return a ? SC2_ABILITY_INFO[a].label : "";
}
function space(n: number): string {
  if (n <= 0) return "Start";
  if (n >= 100) return "the finish";
  return `space ${n}`;
}
function turns(n: number): string {
  return n === 1 ? "1 turn" : `${n} turns`;
}
function list(names: string[]): string {
  if (names.length <= 1) return names.join("");
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}
/** "with the Blaster" / "with Tractor Beam" suffix for an attributed effect. */
function via(card?: number, ability?: SC2AbilityId): string {
  if (card) return ` (${cardName(card)})`;
  if (ability) return ` (${abilityName(ability)})`;
  return "";
}

/**
 * Build the public row for one engine event, or null for events that only
 * matter to the engine (PROMPT: the prompt itself is synced as state).
 */
export function describeEvent(e: GameEvent, name: (id: string | null | undefined) => string): EventRow | null {
  const row: EventRow = { type: e.type, player: "", target: "", card: 0, from: 0, to: 0, amount: 0, dice: [], detail: "", text: "" };
  switch (e.type) {
    case "ROLLOFF_ROLL":
      row.player = e.player;
      row.dice = e.dice.slice();
      row.amount = e.total;
      row.text = `${name(e.player)} rolled ${e.dice.join(" + ")} = ${e.total} to see who goes first.`;
      return row;
    case "ROLLOFF_TIE":
      row.amount = e.total;
      row.detail = e.players.join(",");
      row.text = `${list(e.players.map(name))} tied with ${e.total}. Roll again!`;
      return row;
    case "TURN_ORDER":
      row.detail = e.order.join(",");
      row.player = e.order[0] ?? "";
      row.text = `${name(e.order[0])} goes first! Turn order: ${e.order.map(name).join(", ")}.`;
      return row;
    case "ROUND_START":
      row.amount = e.round;
      row.text = `Round ${e.round} of ${e.turnLimit}.`;
      return row;
    case "FINAL_ROUND":
      row.amount = e.round;
      row.text = `Final round! When it ends, the ship farthest along wins.`;
      return row;
    case "TURN_START":
      row.player = e.player;
      row.detail = e.kind;
      row.amount = e.round;
      row.text =
        e.kind === "extra" ? `${name(e.player)} takes an extra turn.` : e.kind === "doubles" ? `${name(e.player)} rolls again.` : `${name(e.player)}'s turn.`;
      return row;
    case "TURN_SKIPPED":
      row.player = e.player;
      row.amount = e.lostTurnsLeft;
      row.text = `${name(e.player)} sits out this turn${e.lostTurnsLeft > 0 ? ` (${turns(e.lostTurnsLeft)} still to lose)` : ""}.`;
      return row;
    case "DICE": {
      row.player = e.player;
      row.dice = e.dice.slice();
      row.amount = e.total;
      row.detail = e.purpose;
      const faces = e.dice.length > 1 ? `${e.dice.join(" + ")} = ${e.total}` : `${e.total}`;
      const ab = e.afterburner ? " with Afterburner" : "";
      row.text =
        e.purpose === "robotic_planet"
          ? `${name(e.player)} rolled ${faces} for Robotic Planet: move double!`
          : e.purpose === "time_travel"
            ? `${name(e.player)} rolled ${faces} for Time Travel: ${e.total % 2 === 1 ? "odd, to space 20" : "even, to space 80"}.`
            : e.purpose === "tiebreak"
              ? `${name(e.player)} rolled ${faces} in the tie-breaker.`
              : `${name(e.player)} rolled ${faces}${ab}.`;
      return row;
    }
    case "DOUBLES":
      row.player = e.player;
      row.amount = e.streak;
      row.detail = e.bonusTurn ? "bonus" : "capped";
      row.text = e.bonusTurn ? `Doubles! ${name(e.player)} gets another turn.` : `Doubles, but that's ${e.streak} rolls in a row: turn over.`;
      return row;
    case "MOVE": {
      row.player = e.player;
      row.target = e.by ?? "";
      row.from = e.from;
      row.to = e.to;
      row.card = e.card ?? 0;
      row.detail = e.reason;
      const p = name(e.player);
      switch (e.reason) {
        case "tube":
          row.text = `${p} rides a boost tube from ${space(e.from)} to ${space(e.to)}!`;
          break;
        case "black_hole":
          row.text = `${p} falls into a black hole: ${space(e.from)} down to ${space(e.to)}.`;
          break;
        case "black_hole_surfer":
          row.text = `${p} surfs the black hole and only drops to ${space(e.to)}.`;
          break;
        case "tube_rider":
          row.text = `${p} slides into the boost tube at ${space(e.to)}.`;
          break;
        case "tractor_beam":
          row.text = `${name(e.by)}'s Tractor Beam pulls ${p} back from ${space(e.from)} to ${space(e.to)}.`;
          break;
        case "teleport":
          row.text = `${p} warps from ${space(e.from)} to ${space(e.to)}${via(e.card, e.ability)}.`;
          break;
        default:
          row.text =
            e.to > e.from
              ? `${p} moves forward from ${space(e.from)} to ${space(e.to)}${via(e.card)}.`
              : e.to < e.from
                ? `${p} goes back from ${space(e.from)} to ${space(e.to)}${via(e.card)}.`
                : `${p} stays on ${space(e.to)}.`;
      }
      return row;
    }
    case "BUMP":
      row.player = e.player;
      row.target = e.by;
      row.from = e.from;
      row.text = `CRASH! ${name(e.by)} landed on ${name(e.player)} and bumped them back to Start!`;
      return row;
    case "SWAP":
      row.player = e.player;
      row.target = e.target;
      row.from = e.playerFrom;
      row.to = e.targetFrom;
      row.card = e.card ?? 0;
      row.detail = e.ability ?? "";
      row.text = `${name(e.player)} and ${name(e.target)} swap places${via(e.card, e.ability)}: ${space(e.playerFrom)} and ${space(e.targetFrom)}.`;
      return row;
    case "CARD_DRAWN":
      row.player = e.player;
      row.card = e.card;
      row.detail = e.key;
      row.text = `${name(e.player)} drew ${e.name}: ${cardText(e.card)}`;
      return row;
    case "CARD_KEPT":
      row.player = e.player;
      row.card = e.card;
      row.text = `${name(e.player)} keeps the ${cardName(e.card)} for later.`;
      return row;
    case "KEPT_CARD_USED":
      // The BLOCK event just before it already said so.
      if (sc2CardKey(e.card) === "shield_generator") return null;
      row.player = e.player;
      row.card = e.card;
      row.text = `${name(e.player)} uses the ${cardName(e.card)}.`;
      return row;
    case "SUIT_DOUBLED":
      row.player = e.player;
      row.amount = e.doubled;
      row.from = e.base;
      row.text = `Space Suit! ${name(e.player)}'s move doubles from ${Math.abs(e.base)} to ${Math.abs(e.doubled)} spaces.`;
      return row;
    case "LOSE_TURNS":
      row.player = e.player;
      row.target = e.by ?? "";
      row.amount = e.amount;
      row.card = e.card ?? 0;
      row.detail = e.ability ?? "";
      row.text = e.amount <= 0 ? `${name(e.player)} is already losing ${turns(e.total)}.` : `${name(e.player)} loses ${turns(e.amount)}${via(e.card, e.ability)}${e.total > e.amount ? ` (${turns(e.total)} to sit out)` : ""}.`;
      return row;
    case "EXTRA_TURNS":
      row.player = e.player;
      row.amount = e.amount;
      row.text = `${name(e.player)} gets ${e.amount === 1 ? "an extra turn" : `${e.amount} extra turns`}!`;
      return row;
    case "ABILITY": {
      row.player = e.player;
      row.target = e.target ?? "";
      row.amount = e.usesLeft;
      row.detail = e.ability;
      const info = SC2_ABILITY_INFO[e.ability];
      const on = e.target ? ` on ${name(e.target)}` : "";
      const left = info.uses !== null ? ` (${e.usesLeft} left)` : "";
      row.text = `${name(e.player)} uses ${info.label}${on}${left}: ${info.desc}`;
      return row;
    }
    case "PROMPT":
      return null;
    case "CHOICE": {
      row.player = e.player;
      row.target = e.target ?? "";
      row.card = e.card;
      row.detail = e.choice;
      const c = cardName(e.card);
      const p = name(e.player);
      if (e.choice === "spread") {
        row.text = e.targets
          ? `${p} picks ${list(e.targets.map(name))} to lose a turn (${c}).`
          : `${p} chooses: 3 players lose a turn (${c}).`;
      } else if (e.choice === "focus") {
        row.text = `${p} chooses: 1 player loses 3 turns (${c}).`;
      } else if (e.choice === "6" || e.choice === "7") {
        row.text = `${p} sends ${name(e.target)} to space ${e.choice} (${c}).`;
      } else if (e.choice === "self") {
        row.text = `${p} picks themself (${c}).`;
      } else {
        row.text = `${p} picks ${name(e.target)} (${c}).`;
      }
      return row;
    }
    case "BLOCK":
      row.player = e.player;
      row.target = e.by ?? "";
      row.card = e.card ?? 0;
      row.detail = e.threat;
      row.text = `${name(e.player)} blocks it with the Shield Generator!`;
      return row;
    case "SHIELD_KEPT":
      row.player = e.player;
      row.detail = e.threat;
      row.text = `${name(e.player)} keeps the Shield Generator for a bigger hit.`;
      return row;
    case "SATELLITE_REORDERED":
      row.player = e.player;
      row.amount = e.count;
      row.text = `${name(e.player)} looked at the next ${e.count} cards and put them in a secret order.`;
      return row;
    case "NO_EFFECT":
      row.player = e.player;
      row.card = e.card ?? 0;
      row.detail = e.reason;
      row.text =
        e.reason === "on_start"
          ? `${name(e.player)} is safe on Start.`
          : e.reason === "all_on_start"
            ? `Everyone is safe on Start.`
            : e.reason === "both_on_start"
              ? `Both ships are on Start, so there is nothing to swap.`
              : `${e.card ? cardName(e.card) : "That"} has no effect: ${e.reason}.`;
      return row;
    case "DECK_RESHUFFLED":
      row.amount = e.deckSize;
      row.detail = String(e.reshufflesLeft);
      row.text =
        e.reshufflesLeft === "unlimited"
          ? `The used cards are shuffled into a new deck.`
          : `The used cards are shuffled into a new deck (${e.reshufflesLeft} reshuffle${e.reshufflesLeft === 1 ? "" : "s"} left).`;
      return row;
    case "DECK_EMPTY":
      row.text = `The deck is empty: dice only from now on!`;
      return row;
    case "TIEBREAK_START":
      row.amount = e.position;
      row.detail = e.players.join(",");
      row.text = `It's a tie at ${space(e.position)}! ${list(e.players.map(name))} roll to break it.`;
      return row;
    case "PLAYER_LEFT":
      row.player = e.player;
      row.text = `${name(e.player)} left the game.`;
      return row;
    case "GAME_OVER": {
      row.player = e.winner ?? "";
      row.detail = e.reason;
      row.text =
        e.winner === null
          ? `Game over.`
          : e.reason === "finish"
            ? `${name(e.winner)} crosses the finish line and wins!`
            : e.reason === "turn_limit"
              ? `Time's up! ${name(e.winner)} is farthest along and wins!`
              : `${name(e.winner)} is the last ship flying and wins!`;
      return row;
    }
  }
}
