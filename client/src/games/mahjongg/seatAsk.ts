/** Somebody asks for a seat in the running game: a place card held out to whoever may answer. */
import type { SeatRequestPayload } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import { btn } from "./scene.js";

export function seatQuestion(ask: SeatRequestPayload): { text: string; seats: { index: number; nickname: string }[] } {
  const who = ask.nickname;
  if (!ask.seats) return { text: `${who} is back on another device and wants their seat.`, seats: [] };
  const own = ask.seats.find((s) => s.nickname.toLowerCase() === who.toLowerCase());
  if (own) return { text: `${who} is back and wants their seat.`, seats: [own] };
  if (ask.seats.length === 1) return { text: `${who} would like to take ${ask.seats[0]!.nickname}'s empty chair.`, seats: ask.seats };
  return { text: `${who} would like to sit down. Which chair?`, seats: ask.seats };
}

export function drawSeatRequest(el: HTMLElement, ask: SeatRequestPayload, reply: (allow: boolean, seat?: number) => void): void {
  const { text, seats } = seatQuestion(ask);
  const yes = seats.length > 1 ? seats.map((s) => btn("in", escapeHtml(s.nickname), "", `data-v="${s.index}"`)).join("") : btn("in", "Welcome them", "main", `data-v="${seats[0]?.index ?? ""}"`);
  el.className = "mj-seatask";
  el.innerHTML = `<div class="mj"><p aria-live="assertive">${escapeHtml(text)}</p><div class="row">${btn("no", "Not now")}${yes}</div></div>`;
  el.onclick = (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>("[data-go]");
    if (b) reply(b.dataset.go === "in", b.dataset.go === "in" && b.dataset.v ? Number(b.dataset.v) : undefined);
  };
}
