/** One question, one full screen: the answers are cards on the table that you swipe through. */
import { round } from "./scene.js";

export interface Choice {
  id: string;
  name: string;
  text: string;
  /** Tiles, a printed line: whatever shows what it means. */
  art: string;
  /** The words on its button. */
  go: string;
  ready?: boolean;
}

export function chooserHtml(title: string, choices: readonly Choice[], action: string, below = ""): string {
  return `<section class="ask"><h1>${title}</h1><div class="reel" role="group" aria-label="${title}">${choices
    .map(
      (c) => `<article class="pick" data-id="${c.id}"><div class="art" aria-hidden="true">${c.art}</div><h2>${c.name}</h2><div class="say">${c.text}</div>
        <button type="button" class="btn main" data-go="${action}" data-v="${c.id}">${c.go}</button></article>`
    )
    .join("")}</div>${choices.length > 1 ? `<div class="step">${round("prev", "back", "The one before")}${round("next", "back", "The next one")}</div>` : ""}${below}</section>`;
}

/** Bring the reel to life: starts at `now`, and the arrows and arrow keys move it. */
export function wireReel(root: HTMLElement, now: string): { move(by: number): void } {
  const reel = root.querySelector<HTMLElement>(".reel");
  if (!reel) return { move: () => undefined };
  const cards = [...reel.querySelectorAll<HTMLElement>(".pick")];
  const mid = (c: HTMLElement) => c.offsetLeft + c.offsetWidth / 2 - reel.clientWidth / 2;
  const nearest = () => cards.reduce((best, c, i) => (Math.abs(mid(c) - reel.scrollLeft) < Math.abs(mid(cards[best]!) - reel.scrollLeft) ? i : best), 0);
  const mark = () => {
    const at = nearest();
    cards.forEach((c, i) => c.classList.toggle("now", i === at));
    root.querySelector<HTMLButtonElement>('[data-go="prev"]')?.toggleAttribute("disabled", at === 0);
    root.querySelector<HTMLButtonElement>('[data-go="next"]')?.toggleAttribute("disabled", at === cards.length - 1);
  };
  reel.addEventListener("scroll", mark, { passive: true });
  // Tapping a neighbour brings it to the middle.
  reel.addEventListener("click", (e) => {
    const c = (e.target as HTMLElement).closest<HTMLElement>(".pick");
    if (c && !c.classList.contains("now") && !(e.target as HTMLElement).closest("button")) reel.scrollTo({ left: mid(c), behavior: "smooth" });
  });
  const start = Math.max(0, cards.findIndex((c) => c.dataset.id === now));
  reel.scrollLeft = mid(cards[start]!);
  mark();
  return {
    move: (by) => {
      const to = cards[Math.max(0, Math.min(cards.length - 1, nearest() + by))]!;
      reel.scrollTo({ left: mid(to), behavior: "smooth" });
    },
  };
}
