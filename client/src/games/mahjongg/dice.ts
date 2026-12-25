/** Two ivory dice, and the roll that decides who is East. */
import type { MahjonggEngine as M } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import type { Plan } from "./layout.js";
import { fromMe, type Picture } from "./picture.js";
import { btn } from "./scene.js";

const PIPS: Record<number, number[]> = { 1: [5], 2: [1, 9], 3: [1, 5, 9], 4: [1, 3, 7, 9], 5: [1, 3, 5, 7, 9], 6: [1, 3, 4, 6, 7, 9] };
const die = (n: number, k: number, tumble: boolean) =>
  `<span class="die ${tumble ? "tumble" : ""}" style="--k:${k}">${n ? PIPS[n]!.map((p) => `<i style="grid-area:${Math.ceil(p / 3)}/${((p - 1) % 3) + 1}"></i>`).join("") : ""}</span>`;
export const diceHtml = ([a, b]: readonly [number, number], tumble: boolean): string => `<span class="dice" role="img" aria-label="${a && b ? `${a} and ${b}` : "Two dice"}">${die(a, 0, tumble)}${die(b, 1, tumble)}</span>`;

/** Split a total into two dice. Only the total is real: the server doesn't tell more. */
export function pair(total: number, seat: number): [number, number] {
  const low = Math.max(1, total - 6);
  const high = Math.min(6, total - 1);
  const a = low + (((total * 7 + seat * 3) % (high - low + 1)) + (high - low + 1)) % (high - low + 1);
  return [a, total - a];
}

export function openingHtml(p: Plan, pic: Picture, rolls: readonly number[], o: { rolled: boolean; east: M.Seat; again: boolean }): string {
  const place = (seat: number) => {
    const total = rolls[seat]!;
    const who = seat === pic.me ? "You" : pic.seats[seat]!.name;
    const show = o.rolled && total;
    return `<div class="roller r${fromMe(pic.me, seat)} ${o.east === seat ? "won" : ""}">${total ? diceHtml(show ? pair(total, seat) : [0, 0], !!show && o.east < 0) : ""}<span>${escapeHtml(who)}${show && o.east >= 0 ? `, ${total}` : ""}${o.east === seat ? "<em>E</em>" : ""}</span></div>`;
  };
  const words = o.east >= 0 ? `${o.east === pic.me ? "You are" : `${escapeHtml(pic.seats[o.east]!.name)} is`} East, and begins.` : o.again ? "The same number! Those players roll again." : "Everyone rolls. The highest is East, and begins.";
  const top = p.shape === "low" ? 0 : p.far * 0.5;
  return `<div class="opening" style="top:${top}px"><h2>Who is East?</h2><div class="rollers">${[0, 1, 2, 3].map((k) => place((pic.me + k) % 4)).join("")}</div><p>${words}</p>${o.rolled ? "" : btn("roll", "Roll", "main")}</div>`;
}
