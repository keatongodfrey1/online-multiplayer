/** Small pieces every Water Fight screen shares. */
import { escapeAttr, escapeHtml } from "../../framework/dom.js";
import { icon } from "./cardArt.js";
import "./waterfight.css";

export { escapeAttr, escapeHtml };

/** An inked, slanted button. `label` is HTML. Clicks are handled by each screen through data-go. */
export function btn(label: string, go: string, o: { cls?: string; value?: string | number; off?: boolean; aria?: string; pressed?: boolean } = {}): string {
  return `<button type="button" class="wf-btn ${o.cls ?? ""}" data-go="${go}"${o.value !== undefined ? ` data-v="${escapeAttr(String(o.value))}"` : ""}${o.off ? " disabled" : ""}${o.aria ? ` aria-label="${escapeAttr(o.aria)}"` : ""}${o.pressed !== undefined ? ` aria-pressed="${o.pressed}"` : ""}><span>${label}</span></button>`;
}
/** A round-ish icon button for the corners. */
export const iconBtn = (name: string, go: string, aria: string, cls = ""): string =>
  `<button type="button" class="wf-iconbtn ${cls}" data-go="${go}" aria-label="${escapeAttr(aria)}">${icon(name)}</button>`;

export const hearts = (now: number, max: number): string =>
  `<span class="wf-hearts" role="img" aria-label="${now} of ${max} lives">${Array.from({ length: Math.max(now, max) }, (_, i) => `<i class="${i < now ? "on" : ""}">${icon(i < now ? "heart" : "heartless")}</i>`).join("")}</span>`;

/** Redraw a piece of the screen only when it changed, so taps and animations aren't cut off. */
export function paint(el: HTMLElement, html: string): boolean {
  const e = el as HTMLElement & { __html?: string };
  if (e.__html === html) return false;
  e.__html = html;
  const focus = el.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset : undefined;
  const key = focus?.go ? `[data-go="${CSS.escape(focus.go)}"]${focus.v !== undefined ? `[data-v="${CSS.escape(focus.v)}"]` : ""}` : "";
  el.innerHTML = html;
  if (key) el.querySelector<HTMLElement>(key)?.focus({ preventScroll: true });
  return true;
}

/** Swipe left or right anywhere on `el`; `drag` follows the finger. Returns its cleanup. */
export function onSwipe(el: HTMLElement, move: (dir: 1 | -1) => void, drag?: (px: number) => void): () => void {
  let from: { x: number; y: number; id: number } | undefined;
  let swiped = false;
  const down = (e: PointerEvent): void => {
    swiped = false;
    if (e.isPrimary) from = { x: e.clientX, y: e.clientY, id: e.pointerId };
  };
  const moved = (e: PointerEvent): void => {
    if (from?.id === e.pointerId) drag?.(e.clientX - from.x);
  };
  const up = (e: PointerEvent): void => {
    if (from?.id !== e.pointerId) return;
    const dx = e.clientX - from.x;
    const far = Math.abs(dx) > 45 && Math.abs(dx) > Math.abs(e.clientY - from.y);
    from = undefined;
    drag?.(0);
    if (far && e.type === "pointerup") {
      swiped = true;
      move(dx < 0 ? 1 : -1);
    }
  };
  // the end of a swipe isn't a tap
  const click = (e: MouseEvent): void => {
    if (!swiped) return;
    swiped = false;
    e.stopPropagation();
    e.preventDefault();
  };
  let wheelAt = 0;
  const wheel = (e: WheelEvent): void => {
    if (Math.abs(e.deltaX) < 24 || Math.abs(e.deltaX) < Math.abs(e.deltaY) || e.timeStamp - wheelAt < 420) return;
    wheelAt = e.timeStamp;
    move(e.deltaX > 0 ? 1 : -1);
  };
  el.addEventListener("pointerdown", down);
  el.addEventListener("pointermove", moved);
  el.addEventListener("pointerup", up);
  el.addEventListener("pointercancel", up);
  el.addEventListener("click", click, true);
  el.addEventListener("wheel", wheel, { passive: true });
  return () => {
    el.removeEventListener("pointerdown", down);
    el.removeEventListener("pointermove", moved);
    el.removeEventListener("pointerup", up);
    el.removeEventListener("pointercancel", up);
    el.removeEventListener("click", click, true);
    el.removeEventListener("wheel", wheel);
  };
}

/** Which button was tapped, if any. */
export function tapped(ev: Event): { go: string; v: string; el: HTMLElement } | undefined {
  const el = (ev.target as HTMLElement).closest<HTMLElement>("[data-go]");
  if (!el || (el as HTMLButtonElement).disabled) return undefined;
  return { go: el.dataset.go!, v: el.dataset.v ?? "", el };
}
export const around = <T>(list: readonly T[], at: T, by: number): T => list[(list.indexOf(at) + by + list.length * 2) % list.length]!;
