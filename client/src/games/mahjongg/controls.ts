/**
 * What I can do right now: the line of words and the buttons under the table, and how many
 * tiles I may pick. Pure, from what the server says, so it can be tested without a screen.
 */
import { MahjonggEngine as M } from "@backbone/shared";
import { capital, spoken } from "./tiles.js";

export interface Button {
  /** What a tap does (see TableView.press). */
  go: string;
  label: string;
  look?: "main" | "wait" | "notyet";
}
export interface Controls {
  /** Changes with every new question: picked tiles belong to one question. */
  question: string;
  hint: string;
  buttons: Button[];
  /** How many tiles of my rack may be picked (0: none). */
  pick: number;
  /** The wall can be tapped. */
  wall: boolean;
  /** It's up to me. */
  mine: boolean;
}
export interface Around {
  picked: readonly M.Tile[];
  /** From MahjonggMine: groups I may call this discard for, and whether I can win now. */
  calls: readonly M.Tile[][];
  win: boolean;
  /** Seats still choosing while everyone chooses at once. */
  choosing: readonly M.Seat[];
  /** Taking a discard back works once a turn. */
  tookBack: boolean;
  /** So does letting go of a called tile. */
  uncalled: boolean;
  paused: boolean;
}

export const listed = (words: readonly string[]): string => (words.length < 2 ? (words[0] ?? "") : `${words.slice(0, -1).join(", ")} and ${words[words.length - 1]}`);
const STEP: Record<M.PassDirection, number> = { right: 1, across: 2, left: 3 };
export const passTo = (me: M.Seat, step: number): M.Seat => (me + STEP[M.PASSES[step] ?? "across"]) % 4;
export const passFrom = (me: M.Seat, step: number): M.Seat => (me + 4 - STEP[M.PASSES[step] ?? "across"]) % 4;

export function controlsFor(view: M.SeatView, a: Around): Controls {
  const { seat: me, phase, window: win } = view;
  const official = !view.options.safetyNet;
  const name = (seat: M.Seat) => view.seats[seat]!.name;
  const n = a.picked.length;
  const c: Controls = {
    question: [view.hand, phase, phase === "CHARLESTON" ? view.charlestonStep : 0, view.discards.length, view.turn.seat, view.turn.via].join(),
    hint: "", buttons: [], pick: 0, wall: false, mine: false,
  };
  if (a.paused) return { ...c, hint: "Paused" };
  if (phase === "HAND_OVER" || phase === "MATCH_OVER") return c;
  if (view.seats[me]!.dead) return { ...c, hint: "Your hand is dead. You sit out until the next one." };

  const others = a.choosing.filter((s) => s !== me).map(name);
  const waiting = others.length ? `Waiting for ${listed(others)}` : "One moment";
  const mayStill = view.asked || view.answer !== null;
  switch (phase) {
    case "CHARLESTON": {
      const blind = M.BLIND_PASSES.includes(view.charlestonStep);
      const sent = view.answer?.type === "PASS" && same(view.answer.tiles, a.picked);
      c.pick = mayStill ? 3 : 0;
      c.mine = view.asked;
      if (sent || !mayStill) c.hint = waiting;
      else {
        c.hint = blind ? `Up to three for ${name(passTo(me, view.charlestonStep))}` : `Choose three for ${name(passTo(me, view.charlestonStep))}`;
        const label = blind && n < 3 ? (n ? `Pass ${n} and ${3 - n} unseen` : "Pass three unseen") : `Pass ${n} of 3`;
        c.buttons.push(n === 3 ? { go: "pass", label: "Pass three", look: "main" } : blind ? { go: "askblind", label } : { go: "needthree", label, look: "notyet" });
      }
      if (a.win || (official && me === view.east && view.charlestonStep === 0 && !view.passes.length && view.rack.length === 14)) c.buttons.unshift({ go: "mahjongg", label: "Mah jongg" });
      return c;
    }
    case "VOTE":
      c.mine = view.asked;
      c.hint = view.asked ? "Pass three more times?" : waiting;
      if (view.asked) c.buttons.push({ go: "stop", label: "Stop here" }, { go: "again", label: "Once more" });
      return c;
    case "COURTESY": {
      const sent = view.answer?.type === "COURTESY" && same(view.answer.tiles, a.picked);
      c.pick = mayStill ? 3 : 0;
      c.mine = view.asked;
      c.hint = sent || !mayStill ? waiting : `Trade with ${name((me + 2) % 4)}?`;
      if (!sent && mayStill) c.buttons.push({ go: "courtesy", label: n ? `Offer ${M.NUMBER_WORDS[n]}` : "Offer none", look: "main" });
      return c;
    }
    case "DRAW":
      if (view.turn.seat !== me) {
        const mine = !official && !a.tookBack && view.discards.at(-1)?.seat === me;
        return { ...c, hint: `${name(view.turn.seat)} draws`, buttons: mine ? [{ go: "takeback", label: "Take it back" }] : [] };
      }
      return { ...c, hint: "Your turn", wall: true, mine: true, buttons: [{ go: "draw", label: "Draw a tile", look: "main" }] };
    case "TURN": {
      if (view.turn.seat !== me) return { ...c, hint: `${name(view.turn.seat)} is thinking` };
      c.mine = true;
      c.pick = 1;
      c.hint = view.turn.via === "CALL" ? "Now put one down" : "Your turn";
      if (a.win || official) c.buttons.push({ go: "mahjongg", label: "Mah jongg", ...(a.win && !n ? { look: "main" as const } : {}) });
      if (!official && M.exchangeOptions(view).length) c.buttons.push({ go: "swaps", label: "Swap a joker" });
      if (!official && view.turn.via === "CALL" && !view.turn.gotJokers && !a.uncalled) c.buttons.push({ go: "uncall", label: "Undo the call" });
      c.buttons.push({ go: "discard", label: "Put it down", ...(n ? { look: "main" as const } : {}) });
      return c;
    }
    case "CALL": {
      const tile = win!.tile;
      if (win!.from === me) {
        c.hint = `You put down ${spoken(tile)}`;
        if (!official && !a.tookBack) c.buttons.push({ go: "takeback", label: "Take it back" });
        return c;
      }
      c.hint = `${name(win!.from)}: ${spoken(tile)}`;
      if (!view.asked) {
        if (view.answer && view.answer.type !== "SKIP") c.hint = "You want that one";
        return c;
      }
      c.mine = true;
      c.buttons.push({ go: "skip", label: "Let it go" });
      if (!win!.waits[me]) c.buttons.push({ go: "wait", label: "Wait", look: "wait" });
      if (tile === M.JOKER) return c;
      if (official) c.pick = 5;
      if (a.calls.length || official) c.buttons.push({ go: "call", label: "Call it" });
      if (a.win || official) c.buttons.push({ go: "mahjongg", label: "Mah jongg" });
      return c;
    }
  }
}

const key = (tiles: readonly M.Tile[]) => [...tiles].sort((x, y) => x - y).join();
export const same = (a: readonly M.Tile[], b: readonly M.Tile[]): boolean => key(a) === key(b);

/** One line about what just happened that a player wouldn't understand from the movement alone. */
export function lineFor(e: M.GameEvent, name: (seat: M.Seat) => string, me: M.Seat): string {
  const who = (seat: M.Seat) => (seat === me ? "you" : name(seat));
  switch (e.type) {
    case "OUTRANKED":
      return e.why === "MAHJONGG" ? `${capital(who(e.seat))} wanted that tile too, but mah jongg goes first.` : `${capital(who(e.seat))} wanted that tile too, but ${who(e.by)} would have played sooner.`;
    case "VOTED":
      if (e.again) return "Everyone said yes. Three more passes, the other way round: left, across, right.";
      return `${capital(listed(e.stoppedBy.map(who)))} stopped the passing. One no is enough.`;
    case "COURTESY":
      if (e.a !== me && e.b !== me) return "";
      return e.count ? `You traded ${M.NUMBER_WORDS[e.count]} with ${name(e.a === me ? e.b : e.a)}.` : `No trade with ${name(e.a === me ? e.b : e.a)} this time.`;
    case "EXCHANGED":
      return `${capital(who(e.seat))} gave the real ${M.tileName(e.tile)} and took the joker that stood for it. On your turn, you may do that on any rack.`;
    case "UNCALLED":
      return e.seat === me ? "Your tiles are back in your rack." : `${name(e.seat)} let the ${M.tileName(e.tile)} go after all.`;
    case "FALSE_MAHJONGG":
      return `${capital(who(e.seat))} said mah jongg, but the tiles don't match a hand on the card.`;
    case "DIED":
      return e.why === "FALSE_MAHJONGG" ? `${e.seat === me ? "Your" : `${name(e.seat)}'s`} hand is dead now.` : `${capital(who(e.by))} called ${e.seat === me ? "your" : `${name(e.seat)}'s`} hand dead, and that was right.`;
    case "BAD_CHALLENGE":
      return `${capital(who(e.seat))} called ${e.target === me ? "your" : `${name(e.target)}'s`} hand dead, but it can still win. That costs ${e.points} points.`;
    default:
      return "";
  }
}
