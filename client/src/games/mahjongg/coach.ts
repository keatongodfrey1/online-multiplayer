/**
 * The coach: asks first, shows when asked to, and can always say why. It works from the
 * engine's helper (`Help`), which only knows what this player can see.
 */
import { MahjonggEngine as M } from "@backbone/shared";
import { aimed, callFor, goalOf, switchTo, toGoWords } from "./aim.js";
import { listed, passFrom, passTo } from "./controls.js";
import type { CoachLevel } from "./prefs.js";
import { capital, spoken } from "./tiles.js";

export interface Advice {
  ask: string;
  show: string;
  why: string;
  /** Tiles it would let go: they get a small "spare" ribbon after "Show me". */
  spare: M.Tile[];
}

/** "two souths and a 6 dot" */
const many = (tiles: readonly M.Tile[]) => listed([...new Set(tiles)].map((t) => M.countName(t, tiles.filter((x) => x === t).length)));

/** Does the coach have a question here? Cheap: the helper itself isn't needed for it. */
export function question(view: M.SeatView, win: boolean, goal: { name: string; away: number } | null = null): string {
  const name = (seat: M.Seat) => view.seats[seat]!.name;
  if (!view.asked && !(view.phase === "TURN" && view.turn.seat === view.seat)) return "";
  if (view.seats[view.seat]!.dead) return "";
  switch (view.phase) {
    case "CHARLESTON": {
      if (win) return "Look closely before you pass. What do these 14 tiles make?";
      const way = M.PASSES[view.charlestonStep]!;
      const to = `${name(passTo(view.seat, view.charlestonStep))}, ${way === "across" ? "across from you" : `on your ${way}`}`;
      if (M.BLIND_PASSES.includes(view.charlestonStep)) return `Up to three for ${to}. For each one you keep, a new one goes on unseen.`;
      return view.charlestonStep ? `Now three for ${to}. Which ones fit least?` : `Three for ${to}. Which ones have no friends in your hand?`;
    }
    case "VOTE":
      return "Do you still need better tiles? If one person stops, everyone stops.";
    case "COURTESY":
      return `Last trade, with ${name((view.seat + 2) % 4)} across: none to three. The lower number counts.`;
    case "DRAW":
      return "Your turn. It starts with a tile from the wall.";
    case "TURN":
      if (win) return "Count your tiles, then look at the card. What do you have?";
      if (goal) return `${goal.name}: ${toGoWords(goal.away)}. Which tile helps you least?`;
      return view.turn.via === "CALL" ? "Everyone sees your group now. Which tile helps you least?" : "Which tile helps you least now?";
    case "CALL": {
      const { from, tile } = view.window!;
      if (win) return `Count your tiles with ${name(from)}'s ${M.tileName(tile)}. What do you have?`;
      const have = view.rack.filter((t) => t === tile).length;
      return `${name(from)} put down ${M.countName(tile, 1)}. You hold ${have ? M.NUMBER_WORDS[have] : "only jokers for it"}. Do you want it?`;
    }
    default:
      return "";
  }
}

/** `calls`: the groups I may call the discard for. `open`: the card is ours, so hands may be named. */
export function adviceFrom(view: M.SeatView, help: M.Help | null, win: boolean, calls: readonly M.Tile[][] = [], open = true): Advice | null {
  const ask = question(view, win);
  if (!ask || !help) return null;
  if (!help.alive) return { ask: "No hand on the card can be finished any more. You can still keep the others from winning.", show: help.suggestion ? showing(help.suggestion.action) : "", why: "Put down tiles you've already seen used: they help nobody.", spare: spareOf(help.suggestion) };
  const s = help.suggestion && open && !win ? aimed(view, help.suggestion) : help.suggestion;
  if (!s) return { ask, show: "", why: "", spare: [] };
  const call = view.phase === "CALL" && open && !win ? callFor(view, calls) : null;
  if (call) return { ask, show: call.show, why: call.why, spare: [] };
  const show = view.phase === "CALL" && !win && help.call ? (help.call.worthIt ? "Yes. Call it." : "You can let this one go.") : showing(s.action);
  // Which hands a call gives up only means something once you know them all by name.
  return { ask, show, why: s.why.replace(/ It gives up .*$/, "").replace(/ Pass .* go on unseen\.$/, ""), spare: spareOf(s) };
}

function spareOf(s: M.Suggestion | null): M.Tile[] {
  if (s?.action.type === "PASS" || s?.action.type === "COURTESY") return s.action.tiles;
  return s?.action.type === "DISCARD" ? [s.action.tile] : [];
}

function showing(action: M.Action): string {
  switch (action.type) {
    case "PASS":
      if (action.tiles.length === 3) return `These could go: ${many(action.tiles)}.`;
      return action.tiles.length ? `Pass ${many(action.tiles)}, and send on the rest unseen.` : "Keep all of yours, and send on three unseen.";
    case "VOTE":
      return action.again ? "Once more could help you." : "You could stop here.";
    case "COURTESY":
      return action.tiles.length ? `You could offer ${many(action.tiles)}.` : "Offer none. Your tiles belong together.";
    case "DISCARD":
      return `${capital(M.tileName(action.tile))} can go.`;
    case "DRAW":
      return "Tap the wall, or the button.";
    case "MAHJONGG":
      return "That's all fourteen. Say mah jongg!";
    case "EXCHANGE":
      return `There's a joker you can have for your ${spoken(action.tile)}.`;
    default:
      return "";
  }
}

/** Another hand has become clearly better than the one you chose. */
export function switchAsk(view: M.SeatView): { ask: string; to: string } | null {
  if (view.phase !== "TURN" || view.turn.seat !== view.seat) return null;
  const s = switchTo(view);
  if (!s) return null;
  const { name, id } = s.to.hand;
  return { to: id, ask: s.fromAway === null ? `${s.from} can't be finished any more. Aim for ${name} now? It's ${toGoWords(s.to.distance)}.` : `Switch to ${name}? It's only ${toGoWords(s.to.distance)}, and ${s.from} is still ${M.NUMBER_WORDS[s.fromAway]}.` };
}
/** The hand a question on my turn names. */
export const goalIn = (view: M.SeatView): { name: string; away: number } | null => (view.phase === "TURN" ? goalOf(view) : null);

/** After a pass: what came, and from whom. */
export function arrived(view: M.SeatView): string {
  const last = view.passes[view.passes.length - 1];
  if (!last) return "";
  const from = last.step > 5 ? (view.seat + 2) % 4 : passFrom(view.seat, last.step);
  const seen = last.got.length ? many(last.got) : "";
  return seen ? `${view.seats[from]!.name} passed you ${seen}.` : "";
}

/** Does this person want the question itself, or only an offer of help? */
export const speaks = (level: CoachLevel, official: boolean): boolean => level !== "off" && !official;
