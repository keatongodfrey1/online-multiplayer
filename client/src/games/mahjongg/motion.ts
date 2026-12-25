/**
 * Everything that moves on the table. Each movement belongs to the step that started it; when
 * that step is over (the player is ahead, the screen turned, the view closed) `finish` ends
 * them all at once, so nothing can hang or change a table that is already further.
 */
import type { MahjonggEngine as M } from "@backbone/shared";
import { isCalm } from "./prefs.js";
import { BACK, tileHtml, type Face } from "./tiles.js";

export interface Place {
  x: number;
  y: number;
  w: number;
}
const EASE = "cubic-bezier(.33,.02,.18,1)";
const put = (p: { x: number; y: number }, k: number, more = "") => `translate(${p.x}px,${p.y}px) scale(${k}) ${more}`;

export class Motion {
  private running = new Set<() => void>();
  /** Somebody tapped ahead: the rest of this step goes by at once. */
  rush = false;
  face: Face = "l";

  constructor(private layer: () => HTMLElement | null) {}

  get busy(): boolean {
    return this.running.size > 0;
  }
  finish(): void {
    for (const end of [...this.running]) end();
  }
  clear(): void {
    this.finish();
    this.layer()?.replaceChildren();
  }

  private hold(ms: number, start?: (end: () => void) => void, finish?: () => void): Promise<void> {
    return new Promise((done) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      const end = () => {
        if (!this.running.delete(end)) return;
        clearTimeout(timer);
        finish?.();
        done();
      };
      this.running.add(end);
      start?.(end);
      timer = setTimeout(end, ms);
    });
  }
  wait(ms: number): Promise<void> {
    return this.hold(this.rush ? 0 : isCalm() ? ms * 0.7 : ms);
  }

  /** Move a drawing; it stays where it ends until `clear`. */
  fly(html: string, w: number, frames: Keyframe[], ms: number, delay = 0): { done: Promise<void>; el: Element | null } {
    const layer = this.layer();
    if (!layer) return { done: Promise.resolve(), el: null };
    const box = document.createElement("div");
    box.innerHTML = html;
    const el = box.firstElementChild as HTMLElement;
    el.style.setProperty("--w", `${w}px`);
    layer.append(el);
    const k = this.rush || isCalm() ? 0 : 1;
    const time = Math.max(1, ms * k);
    const a = el.animate(frames, { duration: time, delay: delay * k, easing: EASE, fill: "both" });
    const done = this.hold(time + delay * k + 40, (end) => (a.onfinish = end), () => {
      try {
        a.finish();
      } catch {
        // already gone
      }
    });
    return { done, el };
  }

  glide(tile: M.Tile, from: Place | null, to: Place | null, o: { ms?: number; delay?: number; face?: Face; stand?: boolean } = {}): Promise<void> {
    if (!from || !to) return Promise.resolve();
    const { ms = 620, delay = 0, face = this.face, stand } = o;
    const r = from.w / to.w;
    const mid = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2 - Math.min(26, Math.abs(to.x - from.x) * 0.05 + 10) };
    return this.fly(tileHtml(tile, { face, lie: tile !== BACK && !stand, quiet: true }), to.w, [{ transform: put(from, r) }, { transform: put(mid, ((r + 1) / 2) * 1.04), offset: 0.5 }, { transform: put(to, 1) }], ms, delay).done;
  }

  /** Turn a tile over on its way: face up to face down, or the other way round. */
  async flip(tile: M.Tile, from: Place | null, to: Place | null, o: { ms?: number; delay?: number; up?: boolean } = {}): Promise<void> {
    if (!from || !to) return;
    const { ms = 520, delay = 0, up } = o;
    const half = { x: (from.x + to.x) / 2, y: (from.y + to.y) / 2, w: (from.w + to.w) / 2 };
    const draw = (t: M.Tile) => tileHtml(t, { face: this.face, quiet: true });
    const edgeOn = (w: number) => put({ x: half.x + half.w * 0.48, y: half.y }, half.w / w, "scaleX(.04)");
    const first = this.fly(draw(up ? BACK : tile), from.w, [{ transform: put(from, 1) }, { transform: edgeOn(from.w) }], ms / 2, delay);
    await first.done;
    first.el?.remove();
    await this.fly(draw(up ? tile : BACK), to.w, [{ transform: edgeOn(to.w) }, { transform: put(to, 1) }], ms / 2).done;
  }
}
