/**
 * Draws the race track (built in code, per GAME_DESIGN 7a: "build it from
 * pieces, not one painted image") and the ships, as SVG in the style-guide
 * palette. These are code-drawn stand-ins until the pixel-art tiles and ship
 * sprites arrive; the layout and animation don't change when they do.
 *
 * Palette: Midnight Void #10101A, Cosmic Purple #4B2671, Station Steel
 * #64748B, Electric Cyan #4CE6FF (good: boosts), Crimson Hazard #E63E31
 * (danger: black holes), Steel White pad lights #D6E0EC / #F2F6FB / #9AA8BA.
 */
import { SC2_COLOR_INFO, SC2_SHIP_INFO, type SC2ColorScheme, type SC2ShipDesign } from "@backbone/shared";
import { SHIP_ART } from "./shipArt.js";
import { curvePath, getTrack, linkCurve, PAD_COUNT, PAD_SIZE, WORLD_W } from "./track.js";

export const PAL = {
  void: "#10101A",
  purple: "#4B2671",
  steel: "#64748B",
  cyan: "#4CE6FF",
  crimson: "#E63E31",
  light: "#D6E0EC",
  lightHi: "#F2F6FB",
  lightLo: "#9AA8BA",
};

/** Small seeded PRNG so the starfield is the same on every device. */
function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Link {
  from: number;
  to: number;
}

/** The whole static board as SVG markup (ships are added separately). */
export function boardSvg(tubes: Link[], holes: Link[]): string {
  const t = getTrack();
  const H = t.height;
  const rnd = seeded(20261221);

  const stars: string[] = [];
  for (let i = 0; i < 420; i++) {
    const s = rnd() < 0.85 ? 2 : rnd() < 0.7 ? 4 : 6;
    const c = rnd() < 0.15 ? PAL.cyan : rnd() < 0.2 ? "#B9A2E8" : PAL.lightHi;
    stars.push(`<rect x="${(rnd() * WORLD_W).toFixed(0)}" y="${(rnd() * H).toFixed(0)}" width="${s}" height="${s}" fill="${c}" opacity="${(0.35 + rnd() * 0.6).toFixed(2)}"/>`);
  }
  const nebulae: string[] = [];
  for (let i = 0; i < 9; i++) {
    const cx = rnd() * WORLD_W;
    const cy = (i / 9) * H + rnd() * 400;
    const r = 220 + rnd() * 260;
    nebulae.push(`<circle cx="${cx.toFixed(0)}" cy="${cy.toFixed(0)}" r="${r.toFixed(0)}" fill="${PAL.purple}" opacity="0.22"/>`);
    nebulae.push(`<circle cx="${(cx + 60).toFixed(0)}" cy="${(cy - 40).toFixed(0)}" r="${(r * 0.55).toFixed(0)}" fill="${PAL.purple}" opacity="0.18"/>`);
  }

  const tubeSvg = tubes
    .map((l) => {
      const d = curvePath(linkCurve(l.from, l.to, "tube"));
      return `<g class="sc2-tube">
        <path d="${d}" stroke="${PAL.cyan}" stroke-opacity="0.18" stroke-width="40" fill="none" stroke-linecap="round"/>
        <path d="${d}" stroke="${PAL.void}" stroke-width="26" fill="none" stroke-linecap="round"/>
        <path d="${d}" stroke="#0E4A5C" stroke-width="20" fill="none" stroke-linecap="round"/>
        <path class="sc2-tube-flow" d="${d}" stroke="${PAL.cyan}" stroke-width="6" fill="none" stroke-dasharray="18 22" stroke-linecap="square"/>
      </g>`;
    })
    .join("");

  const trailSvg = holes
    .map((l) => {
      const c = linkCurve(l.from, l.to, "hole");
      const end = c.p1;
      return `<g class="sc2-trail">
        <path d="${curvePath(c)}" stroke="${PAL.crimson}" stroke-opacity="0.75" stroke-width="7" fill="none" stroke-dasharray="12 14"/>
        <circle cx="${end.x.toFixed(1)}" cy="${end.y.toFixed(1)}" r="38" fill="none" stroke="${PAL.crimson}" stroke-opacity="0.5" stroke-width="4" stroke-dasharray="6 8"/>
      </g>`;
    })
    .join("");

  const holeStarts = new Set(holes.map((h) => h.from));
  const tubeStarts = new Set(tubes.map((x) => x.from));
  const half = PAD_SIZE / 2;
  const pads: string[] = [];
  for (let n = 1; n < PAD_COUNT; n++) {
    const p = t.pads[n]!;
    const variant = n % 3;
    const face = variant === 0 ? "#2B3343" : variant === 1 ? "#2F3848" : "#283040";
    const lights = [
      [-half + 5, -half + 5],
      [half - 11, -half + 5],
      [-half + 5, half - 11],
      [half - 11, half - 11],
    ]
      .map(([x, y]) => `<rect x="${x}" y="${y}" width="6" height="6" fill="${PAL.light}"/><rect x="${x}" y="${y}" width="3" height="3" fill="${PAL.lightHi}"/>`)
      .join("");
    const vortex = holeStarts.has(n)
      ? `<g class="sc2-vortex"><circle r="40" fill="${PAL.purple}" opacity="0.85"/><path d="M0 -34 A34 34 0 0 1 34 0 M0 34 A34 34 0 0 1 -34 0" stroke="${PAL.crimson}" stroke-width="7" fill="none"/><path d="M-20 -6 A20 20 0 0 1 14 -14 M20 6 A20 20 0 0 1 -14 14" stroke="#FF9A3C" stroke-width="5" fill="none"/><circle r="8" fill="${PAL.lightHi}"/></g>`
      : "";
    const ring = tubeStarts.has(n) ? `<rect x="${-half - 5}" y="${-half - 5}" width="${PAD_SIZE + 10}" height="${PAD_SIZE + 10}" fill="none" stroke="${PAL.cyan}" stroke-width="4"/>` : "";
    pads.push(`<g transform="translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})">
      <rect x="${-half}" y="${-half}" width="${PAD_SIZE}" height="${PAD_SIZE}" fill="${PAL.void}"/>
      <rect x="${-half + 3}" y="${-half + 3}" width="${PAD_SIZE - 6}" height="${PAD_SIZE - 6}" fill="${face}"/>
      <rect x="${-half + 3}" y="${-half + 3}" width="${PAD_SIZE - 6}" height="4" fill="#4A5568"/>
      <rect x="${-half + 3}" y="${-half + 3}" width="4" height="${PAD_SIZE - 6}" fill="#4A5568"/>
      <rect x="${-half + 3}" y="${half - 7}" width="${PAD_SIZE - 6}" height="4" fill="#1A202C"/>
      ${lights}${ring}${vortex}
      <text class="sc2-padnum" y="7" text-anchor="middle">${n}</text>
    </g>`);
  }

  const fin = t.pads[PAD_COUNT]!;
  const finish = `<g transform="translate(${fin.x.toFixed(1)} ${fin.y.toFixed(1)})">
    <circle r="92" fill="${PAL.purple}" opacity="0.5"/>
    <circle class="sc2-gate" r="74" fill="none" stroke="${PAL.cyan}" stroke-width="12" stroke-dasharray="26 12"/>
    <circle r="56" fill="${PAL.void}" stroke="${PAL.lightHi}" stroke-width="4"/>
    <circle r="40" fill="${PAL.cyan}" opacity="0.35"/>
    <circle r="16" fill="${PAL.lightHi}"/>
    <text class="sc2-gatelabel" y="-104" text-anchor="middle">FINISH · 100</text>
  </g>`;

  const dock = t.pads[0]!;
  const dockSvg = `<g transform="translate(${dock.x.toFixed(1)} ${dock.y.toFixed(1)})">
    <rect x="-200" y="-46" width="400" height="92" fill="${PAL.void}"/>
    <rect x="-196" y="-42" width="392" height="84" fill="#2B3343"/>
    <rect x="-196" y="-42" width="392" height="6" fill="#4A5568"/>
    ${[-180, -110, -40, 30, 100, 170].map((x) => `<rect x="${x}" y="30" width="14" height="6" fill="#F5B71A"/><rect x="${x + 14}" y="30" width="14" height="6" fill="${PAL.void}"/>`).join("")}
    <text class="sc2-docklabel" y="-58" text-anchor="middle">START DOCK</text>
  </g>`;

  const route = `<path d="${t.routePath}" stroke="${PAL.void}" stroke-width="30" fill="none" stroke-linejoin="round"/>
    <path d="${t.routePath}" stroke="${PAL.steel}" stroke-width="20" fill="none" stroke-linejoin="round"/>
    <path d="${t.routePath}" stroke="${PAL.lightLo}" stroke-width="2" fill="none" stroke-dasharray="4 10"/>`;

  return `<rect x="0" y="0" width="${WORLD_W}" height="${H}" fill="${PAL.void}"/>
    <g>${nebulae.join("")}</g><g>${stars.join("")}</g>
    ${route}${trailSvg}${tubeSvg}${dockSvg}${pads.join("")}${finish}`;
}

/** Where the art lives (Vite serves client/public at the site root). */
const ART = "/games/spacechase2";
/** Ship sprite size in world units (the art is 1024 x 1024, ship centred). */
const SHIP_SIZE = 72;

/** One flame (3-frame strip, 128 x 256 per frame) hanging below a nozzle, animated by CSS. */
function flameStrip(scheme: string, x: number, y: number, w: number): string {
  const k = SHIP_SIZE / 1024;
  const width = 150 * w * k;
  const cx = (x - 512) * k;
  const top = (y - 512) * k - 2;
  return `<svg x="${(cx - width / 2).toFixed(2)}" y="${top.toFixed(2)}" width="${width.toFixed(2)}" height="${(width * 2).toFixed(2)}" viewBox="0 0 128 256" overflow="hidden"><image class="sc2-flamestrip" href="${ART}/flames/flame_${scheme}_3f.png" width="384" height="256" preserveAspectRatio="none"/></svg>`;
}

/**
 * A ship sprite pointing up, centred on (0,0), in the player's color scheme:
 * the pixel art (plus its flames) when it has arrived, else a code-drawn
 * stand-in.
 */
export function shipSvg(design: string, scheme: string): string {
  const nozzles = SHIP_ART[design as SC2ShipDesign];
  if (nozzles && scheme in SC2_COLOR_INFO) {
    const h = SHIP_SIZE / 2;
    return `<g class="sc2-shipart">${nozzles.map((n) => flameStrip(scheme, n.x, n.y, n.w)).join("")}<image class="sc2-shipimg" href="${ART}/ships/ship_${design}_${scheme}.png" x="${-h}" y="${-h}" width="${SHIP_SIZE}" height="${SHIP_SIZE}"/></g>`;
  }
  return codeShipSvg(design, scheme);
}

/** The code-drawn stand-in for designs whose art hasn't arrived yet. */
function codeShipSvg(design: string, scheme: string): string {
  const c = SC2_COLOR_INFO[scheme as SC2ColorScheme] ?? SC2_COLOR_INFO.cobalt_dart;
  const twin = SC2_SHIP_INFO[design as SC2ShipDesign]?.twinEngine ?? false;
  const flame = (x: number) =>
    `<g class="sc2-flame" transform="translate(${x} 0)"><polygon points="-5,16 5,16 0,34" fill="${c.flameEdge}"/><polygon points="-3,16 3,16 0,28" fill="${c.flameMid}"/><polygon points="-1.5,16 1.5,16 0,22" fill="${c.flameCore}"/></g>`;
  const flames = twin ? flame(-6) + flame(6) : flame(0);
  const o = PAL.void;
  return `<g class="sc2-shipart">
    ${flames}
    <polygon points="-10,0 -26,16 -24,20 -10,14" fill="${c.sub}" stroke="${o}" stroke-width="2"/>
    <polygon points="10,0 26,16 24,20 10,14" fill="${c.sub}" stroke="${o}" stroke-width="2"/>
    <polygon points="0,-28 10,-8 10,16 -10,16 -10,-8" fill="${c.primary}" stroke="${o}" stroke-width="2.5"/>
    <rect x="-3" y="-2" width="6" height="18" fill="${c.sub}"/>
    <polygon points="0,-20 5,-9 0,-2 -5,-9" fill="${c.canopyBase}" stroke="${o}" stroke-width="1.5"/>
    <rect x="-2" y="-16" width="2" height="4" fill="${c.canopyGlint}"/>
  </g>`;
}
