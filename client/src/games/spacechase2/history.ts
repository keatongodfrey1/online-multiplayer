/**
 * The movement history: who did what, newest first. "Since your last turn" is
 * always at the top (it's the question you have when you look back at the
 * screen), then each round. Built from the synced SC2HistoryEntry list; the
 * view passes only what has already played on the board.
 */
import { SC2_ABILITY_INFO, SC2_CARD_INFO, SC2_CARD_KEY_BY_ID, type SC2AbilityId } from "@backbone/shared/games/spacechase2/constants";
import { escapeHtml } from "../../framework/dom.js";

export interface HistoryLine {
  round: number;
  turn: number;
  owner: string;
  type: string;
  player: string;
  target: string;
  card: number;
  from: number;
  to: number;
  amount: number;
  dice: Iterable<number>;
  detail: string;
}
export interface HistoryTurn {
  turn: number;
  owner: string;
  round: number;
  lines: HistoryLine[];
}
export interface HistorySection {
  title: string;
  turns: HistoryTurn[];
}

/** Group the lines (oldest first) into sections and turns (newest first). */
export function historySections(lines: HistoryLine[], me: string, current: string): HistorySection[] {
  const turns: HistoryTurn[] = [];
  const rolloff: HistoryTurn[] = [];
  for (const l of lines) {
    if (!l.owner) {
      rolloff.push({ turn: 0, owner: l.player, round: 0, lines: [l] });
      continue;
    }
    const last = turns[turns.length - 1];
    if (last && last.turn === l.turn) last.lines.push(l);
    else turns.push({ turn: l.turn, owner: l.owner, round: l.round, lines: [l] });
  }
  turns.reverse();
  // Skip the turn I'm in the middle of, then find the one before it.
  const start = me && current === me && turns[0]?.owner === me ? 1 : 0;
  const mine = me ? turns.findIndex((t, i) => i >= start && t.owner === me) : -1;
  const out: HistorySection[] = [];
  if (mine > 0) out.push({ title: "Since your last turn", turns: turns.slice(0, mine) });
  for (const t of mine > 0 ? turns.slice(mine) : turns) {
    const title = `Round ${t.round}`;
    const sec = out[out.length - 1];
    if (sec?.title === title) sec.turns.push(t);
    else out.push({ title, turns: [t] });
  }
  if (rolloff.length) out.push({ title: "Roll for first", turns: rolloff });
  return out;
}

export interface HistoryLook {
  name: (id: string) => string;
  /** A ship's picture. */
  ship: (id: string) => string;
  /** One small die. */
  die: (face: number, index: number) => string;
}

const place = (n: number) => (n <= 0 ? "Start" : n >= 100 ? "Finish" : String(n));
const cardName = (id: number) => {
  const key = SC2_CARD_KEY_BY_ID[id];
  return key ? SC2_CARD_INFO[key].name : "a card";
};
function chip(from: number, to: number, label = "", cls = ""): string {
  const words = `${label ? `${label} ` : ""}${place(from)} → ${place(to)}`;
  return `<span class="sc2-hop ${cls || (to >= from ? "up" : "down")}">${words}</span>`;
}

function turnHtml(t: HistoryTurn, look: HistoryLook): string {
  const who = (id: string) => `<b>${escapeHtml(look.name(id))}</b>`;
  const rows: string[] = [];
  const ls = t.lines;
  for (let i = 0; i < ls.length; i++) {
    const e = ls[i]!;
    switch (e.type) {
      case "ROLLOFF_ROLL":
      case "DICE": {
        let html = `${who(e.player)} rolled ${[...e.dice].map(look.die).join("")}`;
        if (e.type === "ROLLOFF_ROLL") html += ` <em>${e.amount}</em>`;
        if (ls[i + 1]?.type === "DOUBLES") {
          html += ` <em>Doubles!</em>`;
          i++;
        }
        const m = ls[i + 1];
        if (m?.type === "MOVE" && m.player === e.player && (m.detail === "dice" || m.detail === "card")) {
          html += ` ${chip(m.from, m.to)}`;
          i++;
        }
        rows.push(html);
        break;
      }
      case "CARD_DRAWN": {
        let html = `${who(e.player)} drew <em>${escapeHtml(cardName(e.card))}</em>`;
        const n = ls[i + 1];
        if (n?.type === "CARD_KEPT") {
          html += " and kept it";
          i++;
        } else if (n?.type === "MOVE" && n.player === e.player && n.card === e.card) {
          html += ` ${chip(n.from, n.to)}`;
          i++;
        }
        rows.push(html);
        break;
      }
      case "MOVE":
        if (e.detail === "tube") rows.push(chip(e.from, e.to, "Boost tube", "tube"));
        else if (e.detail === "black_hole") rows.push(chip(e.from, e.to, "Black hole", "hole"));
        else if (e.detail === "black_hole_surfer") rows.push(chip(e.from, e.to, "Surfed a black hole", "hole"));
        else if (e.detail === "tube_rider") rows.push(chip(e.from, e.to, "Tube Rider", "tube"));
        else rows.push(`${who(e.player)} ${chip(e.from, e.to)}`);
        if (e.player !== t.owner && !rows[rows.length - 1]!.startsWith("<b>")) rows.push(`${who(e.player)} ${rows.pop()!}`);
        break;
      case "BUMP":
        rows.push(`<strong>CRASH! ${escapeHtml(look.name(e.player))} back to Start</strong>`);
        break;
      case "SWAP":
        rows.push(`${who(e.player)} ${chip(e.from, e.to, "", "swap")} ${who(e.target)} ${chip(e.to, e.from, "", "swap")}`);
        break;
      case "LOSE_TURNS":
        if (e.amount > 0) rows.push(`${who(e.player)} loses ${e.amount === 1 ? "a turn" : `${e.amount} turns`}`);
        break;
      case "TURN_SKIPPED":
        rows.push(`${who(e.player)} sat out this turn`);
        break;
      case "EXTRA_TURNS":
        rows.push(`${who(e.player)} gets ${e.amount === 1 ? "an extra turn" : `${e.amount} extra turns`}`);
        break;
      case "ABILITY": {
        if (e.detail === "tube_rider" || e.detail === "black_hole_surfer") break; // the move says it
        const label = SC2_ABILITY_INFO[e.detail as SC2AbilityId]?.label ?? "an ability";
        rows.push(`${who(e.player)} used <em>${escapeHtml(label)}</em>${e.target ? ` on ${who(e.target)}` : ""}`);
        break;
      }
      case "BLOCK":
        rows.push(`${who(e.player)} blocked it with a shield`);
        break;
      case "CARD_KEPT":
        rows.push(`${who(e.player)} kept <em>${escapeHtml(cardName(e.card))}</em>`);
        break;
      case "NO_EFFECT":
        rows.push(
          e.detail === "on_start"
            ? `${who(e.player)} was safe on Start`
            : e.detail === "all_on_start"
              ? "Everyone was safe on Start"
              : e.detail === "both_on_start"
                ? "Both on Start, nothing to swap"
                : "No effect",
        );
        break;
      case "DECK_EMPTY":
        rows.push("The deck is empty");
        break;
      case "PLAYER_LEFT":
        // This can land in anyone's turn, so it carries the picture of the ship it's about.
        rows.push(`<span class="sc2-leftship">${look.ship(e.player)}</span>${who(e.player)} left. A computer flies on.`);
        break;
      case "GAME_OVER":
        if (e.player) rows.push(`${who(e.player)} <em>wins!</em>`);
        break;
    }
  }
  if (!rows.length) return "";
  return `<li>${look.ship(t.owner)}<div>${rows.map((r) => `<p>${r}</p>`).join("")}</div></li>`;
}

export function historyHtml(lines: HistoryLine[], me: string, current: string, look: HistoryLook): string {
  const secs = historySections(lines, me, current)
    .map((s) => ({ title: s.title, html: s.turns.map((t) => turnHtml(t, look)).join("") }))
    .filter((s) => s.html);
  if (!secs.length) return `<h3>History</h3><p class="muted">Every move of the race shows up here.</p>`;
  return secs.map((s) => `<h3>${s.title}</h3><ol>${s.html}</ol>`).join("");
}
