/**
 * The artist's effect strips (explosions, shields, warps...). Each strip is one
 * image with its frames side by side. On the board they are SVG, driven from the
 * view's frame loop; over the page (cards, cutscenes, victory) they are HTML,
 * played by CSS (`.sc2-spr`).
 */
const DIR = "/games/spacechase2/fx";

/** Frames, and one frame's height relative to its width. */
export const FX = {
  fx_afterburner_6f: { frames: 6, ratio: 2 },
  fx_blackhole_pull_8f: { frames: 8, ratio: 1 },
  fx_card_glow_6f: { frames: 6, ratio: 1.5 },
  fx_confetti_4f: { frames: 4, ratio: 1 },
  fx_emp_wave_8f: { frames: 8, ratio: 1 },
  fx_explosion_8f: { frames: 8, ratio: 1 },
  fx_fireworks_8f: { frames: 8, ratio: 1 },
  fx_landing_dust_4f: { frames: 4, ratio: 0.5 },
  fx_landing_marker_4f: { frames: 4, ratio: 1 },
  fx_shield_bubble_4f: { frames: 4, ratio: 1 },
  fx_smoke_6f: { frames: 6, ratio: 1 },
  fx_sparks_4f: { frames: 4, ratio: 1 },
  fx_surfer_shield_4f: { frames: 4, ratio: 1 },
  fx_tractor_beam_6f: { frames: 6, ratio: 4 },
  fx_tube_slide_4f: { frames: 4, ratio: 1 },
  fx_warp_flash_6f: { frames: 6, ratio: 1 },
  fx_warp_swap_6f: { frames: 6, ratio: 1 },
} as const;
export type FxName = keyof typeof FX;

export function fxUrl(name: FxName): string {
  return `${DIR}/${name}.webp`;
}

/** An HTML sprite that plays its strip (once, or looping). */
export function spriteHtml(name: FxName, o: { ms: number; loop?: boolean; delay?: number; style?: string; cls?: string }): string {
  const f = FX[name];
  return `<i class="sc2-spr${o.loop ? " loop" : ""}${o.cls ? ` ${o.cls}` : ""}" aria-hidden="true" style="--n:${f.frames};--ms:${o.ms}ms;animation-delay:${o.delay ?? 0}ms;aspect-ratio:${1 / f.ratio};background-image:url('${fxUrl(name)}');${o.style ?? ""}"></i>`;
}

/** Something an effect can ride along with (a ship sprite). */
interface Follow {
  x: number;
  y: number;
  angle: number;
}
export interface FxOptions {
  /** World-unit width of one frame. */
  size: number;
  ms: number;
  /** Play the strip over and over for `ms`, one pass every `loop` ms. */
  loop?: number;
  /** World-unit height, if not the art's own shape. */
  height?: number;
  angle?: number;
  /** Offset along the thing's own "down" (e.g. behind a ship). */
  behind?: number;
}
interface Live {
  g: SVGGElement;
  strip: SVGSVGElement;
  at: Follow;
  name: FxName;
  o: FxOptions;
  born: number;
}

/** Effects on the board, in world units. Call update() every animation frame. */
export class BoardFx {
  private live = new Set<Live>();
  constructor(
    private readonly layer: SVGGElement,
    private readonly now: () => number,
  ) {}

  /** Returns a function that ends the effect early. */
  spawn(name: FxName, at: { x: number; y: number; angle?: number }, o: FxOptions): () => void {
    const { frames, ratio } = FX[name];
    const h = o.height ?? o.size * ratio;
    const g = document.createElementNS("http://www.w3.org/2000/svg", "g");
    g.setAttribute("class", "sc2-fx1");
    g.innerHTML = `<svg x="${-o.size / 2}" y="${-h / 2 + (o.behind ?? 0)}" width="${o.size}" height="${h}" viewBox="0 0 1 ${ratio}" preserveAspectRatio="none" overflow="hidden"><image href="${fxUrl(name)}" width="${frames}" height="${ratio}" preserveAspectRatio="none"/></svg>`;
    const item: Live = { g, strip: g.firstElementChild as SVGSVGElement, at: at as Follow, name, o, born: this.now() };
    this.live.add(item);
    this.layer.appendChild(g);
    this.place(item, item.born);
    return () => this.end(item);
  }

  /** An effect is on the board right now. */
  get playing(): boolean {
    return this.live.size > 0;
  }

  update(): void {
    const now = this.now();
    for (const item of this.live) {
      if (now - item.born >= item.o.ms) this.end(item);
      else this.place(item, now);
    }
  }

  clear(): void {
    for (const item of this.live) this.end(item);
  }

  private place(item: Live, now: number): void {
    const { frames, ratio } = FX[item.name];
    const pass = item.o.loop ?? item.o.ms;
    const u = (Math.max(0, now - item.born) % pass) / pass;
    const frame = Math.min(frames - 1, Math.floor(u * frames));
    item.strip.setAttribute("viewBox", `${frame} 0 1 ${ratio}`);
    const deg = (((item.o.angle ?? (item.o.behind ? item.at.angle : 0)) || 0) * 180) / Math.PI;
    item.g.setAttribute("transform", `translate(${item.at.x.toFixed(1)} ${item.at.y.toFixed(1)}) rotate(${deg.toFixed(1)})`);
  }

  private end(item: Live): void {
    this.live.delete(item);
    item.g.remove();
  }
}
