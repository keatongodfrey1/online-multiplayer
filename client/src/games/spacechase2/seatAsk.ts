/**
 * "Zoe wants to fly Ben's empty ship.": the question the host (or, if the host
 * is away or slow, anyone racing) answers before somebody takes over a ship. The
 * framework decides who is asked and when; this only draws it, over the board or
 * the pause screen, clear of the buttons there.
 */
import type { SeatRequestPayload } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import { play } from "./sfx.js";

/** What to say, and the ships to offer (more than one: the answer picks). */
export function seatQuestion(ask: SeatRequestPayload): { text: string; ships: { index: number; nickname: string }[] } {
  const who = ask.nickname;
  // A dropped pilot on another device: it can only be their own ship.
  if (!ask.seats) return { text: `${who} is back on another device and wants their ship.`, ships: [] };
  const own = ask.seats.find((s) => s.nickname.toLowerCase() === who.toLowerCase());
  if (own) return { text: `${who} is back and wants their ship.`, ships: [own] };
  if (ask.seats.length === 1) return { text: `${who} wants to fly ${ask.seats[0]!.nickname}'s empty ship.`, ships: ask.seats };
  return { text: `${who} wants to fly. Which empty ship?`, ships: ask.seats };
}

export function drawSeatRequest(el: HTMLElement, ask: SeatRequestPayload, reply: (allow: boolean, seat?: number) => void): void {
  const { text, ships } = seatQuestion(ask);
  const yes =
    ships.length > 1
      ? ships.map((s) => `<button class="sc2-framebtn sc2-go" data-ship="${s.index}"><span>${escapeHtml(s.nickname)}</span></button>`).join("")
      : `<button class="sc2-framebtn sc2-go" data-ship="${ships[0]?.index ?? ""}">Let them in</button>`;
  el.className = `sc2-seatask${ships.length > 1 ? " many" : ""}`;
  el.innerHTML = `<p aria-live="assertive">${escapeHtml(text)}</p><div class="sc2-hudbtns">${yes}<button class="sc2-framebtn sc2-danger" data-no>No</button></div>`;
  el.querySelectorAll<HTMLButtonElement>("[data-ship]").forEach((b) =>
    b.addEventListener("click", () => {
      play("good");
      reply(true, b.dataset.ship ? Number(b.dataset.ship) : undefined);
    }),
  );
  el.querySelector("[data-no]")!.addEventListener("click", () => {
    play("tick");
    reply(false);
  });
  play("good");
}
