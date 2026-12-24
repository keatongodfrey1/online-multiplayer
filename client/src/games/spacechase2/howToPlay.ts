/** The How to Play guide: five picture panels. Lives on document.body, because the lobby redraws itself on every change. */
import { escapeHtml } from "../../framework/dom.js";

const DIR = "/games/spacechase2";

export const HOW_TO_PLAY = [
  {
    img: "how_to_play_1_dice",
    title: "Race to 100",
    text: "Everyone rolls to see who goes first. Then race from the Start dock to space 100. The first ship there wins!",
  },
  {
    img: "how_to_play_2_roll_or_draw",
    title: "Roll or draw",
    text: "On your turn, roll the dice or draw a card. Roll doubles and you go again, up to 3 rolls in a row.",
  },
  {
    img: "how_to_play_3_boost_tube",
    title: "Boost tubes",
    text: "Stop on a glowing blue pad and a boost tube shoots you ahead.",
  },
  {
    img: "how_to_play_4_black_hole",
    title: "Watch out!",
    text: "Stop on a black hole and you fall back. If a ship lands on yours, BOOM! You go back to Start.",
  },
  {
    img: "how_to_play_5_abilities",
    title: "Ship abilities",
    text: "Pick a special power for your ship. The blue lights by your name show how many uses you have left.",
  },
] as const;

let host: HTMLElement | null = null;
let page = 0;
let opener: HTMLElement | null = null;

export function openHowToPlay(from?: HTMLElement): void {
  if (host) return;
  opener = from ?? null;
  page = 0;
  host = document.createElement("div");
  host.className = "sc2-howto-host";
  host.addEventListener("click", onClick);
  document.addEventListener("keydown", onKey);
  document.body.appendChild(host);
  paint();
}

export function closeHowToPlay(): void {
  if (!host) return;
  document.removeEventListener("keydown", onKey);
  host.remove();
  host = null;
  if (opener?.isConnected) opener.focus();
  opener = null;
}

function go(to: number): void {
  page = Math.min(HOW_TO_PLAY.length - 1, Math.max(0, to));
  paint();
}

function onClick(ev: Event): void {
  const t = ev.target as HTMLElement;
  const act = t.closest<HTMLElement>("[data-howto]")?.dataset.howto;
  if (act === "close" || t.classList.contains("sc2-modal-backdrop")) closeHowToPlay();
  else if (act === "next") go(page + 1);
  else if (act === "prev") go(page - 1);
}

function onKey(ev: KeyboardEvent): void {
  if (ev.key === "Escape") closeHowToPlay();
  else if (ev.key === "ArrowRight") go(page + 1);
  else if (ev.key === "ArrowLeft") go(page - 1);
}

function paint(): void {
  if (!host) return;
  const p = HOW_TO_PLAY[page]!;
  const last = page === HOW_TO_PLAY.length - 1;
  host.innerHTML = `<div class="sc2-modal-backdrop">
    <div class="sc2-modal sc2-howto" role="dialog" aria-modal="true" aria-label="How to play">
      <button class="sc2-close" data-howto="close" aria-label="Close"></button>
      <img src="${DIR}/screens/${p.img}.webp" alt="" width="960" height="540">
      <h2 class="sc2-chrome">${escapeHtml(p.title)}</h2>
      <p>${escapeHtml(p.text)}</p>
      <div class="sc2-howto-nav">
        <button class="sc2-arrow left" data-howto="prev" aria-label="Back" ${page === 0 ? "disabled" : ""}></button>
        <span aria-label="Page ${page + 1} of ${HOW_TO_PLAY.length}">${HOW_TO_PLAY.map((_, i) => `<img src="${DIR}/ui/ui_charge_pip_${i === page ? "on" : "off"}.png" alt="" width="18" height="18">`).join("")}</span>
        ${last ? `<button class="sc2-framebtn" data-howto="close">Got it!</button>` : `<button class="sc2-arrow" data-howto="next" aria-label="Next"></button>`}
      </div>
    </div></div>`;
  host.querySelector<HTMLElement>(last ? ".sc2-framebtn" : '[data-howto="next"]')?.focus({ preventScroll: true });
  host.querySelector(".sc2-modal-backdrop")!.scrollTop = 0;
}
