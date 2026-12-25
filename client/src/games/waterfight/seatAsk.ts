/**
 * "Ben is back on another device and wants their seat.": the question the host (or, if the host
 * is away or slow, anyone in the fight) answers. The framework decides who is asked and when; this
 * only draws it, in the top corner away from your hand, the answers and the pause button.
 */
import type { SeatRequestPayload } from "@backbone/shared";
import { play } from "./sfx.js";
import { btn, escapeHtml, tapped } from "./ui.js";

/** What to ask, and the seats to choose from when there is more than one. */
export function seatQuestion(ask: SeatRequestPayload): { text: string; seats: { index: number; nickname: string }[] } {
  const who = ask.nickname;
  if (!ask.seats) return { text: `${who} is back on another device and wants their seat.`, seats: [] };
  const own = ask.seats.find((s) => s.nickname.toLowerCase() === who.toLowerCase());
  if (own) return { text: `${who} is back and wants their seat.`, seats: [own] };
  if (ask.seats.length === 1) return { text: `${who} wants ${ask.seats[0]!.nickname}'s empty seat.`, seats: ask.seats };
  return { text: `${who} wants to join. Which empty seat?`, seats: ask.seats };
}

export function drawSeatRequest(el: HTMLElement, ask: SeatRequestPayload, reply: (allow: boolean, seat?: number) => void): void {
  const { text, seats } = seatQuestion(ask);
  const yes = seats.length > 1
    ? seats.map((s) => btn(escapeHtml(s.nickname), "letin", { value: s.index, cls: "small cyan" })).join("")
    : btn("Let them in", "letin", { value: seats[0]?.index ?? "", cls: "small cyan" });
  el.className = "wf wf-seatask";
  el.innerHTML = `<div class="wf-strip"><p aria-live="assertive">${escapeHtml(text)}</p><div class="row">${yes}${btn("No", "keepout", { cls: "small dark" })}</div></div>`;
  el.onclick = (ev) => {
    const t = tapped(ev);
    if (!t) return;
    play(t.go === "letin" ? "go" : "tick");
    reply(t.go === "letin", t.go === "letin" && t.v !== "" ? Number(t.v) : undefined);
  };
  play("card");
}
