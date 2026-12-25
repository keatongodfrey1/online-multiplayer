/**
 * Draws the race track (built in code, per GAME_DESIGN 7a: "build it from
 * pieces, not one painted image") and the ships, as SVG. The pieces are the artist's pixel art (client/public/games/spacechase2),
 * laid out along the geometry in track.ts.
 */
import { SC2_CARD_KEY_BY_ID, SC2_COLOR_INFO, type SC2ShipDesign } from "@backbone/shared";
import { SHIP_ART } from "./shipArt.js";
import {
  alongCurve,
  curveLength,
  curvePath,
  curvePoint,
  DOCK_H,
  DOCK_PAD_Y,
  DOCK_W,
  GATE_SIZE,
  getTrack,
  linkCurve,
  PAD_COUNT,
  PAD_SIZE,
  WORLD_W,
} from "./track.js";
import { placeSigns, SIGN_H, SIGN_W } from "./signs.js";

/** Where the art lives (Vite serves client/public at the site root). */
export const ART = "/games/spacechase2";

export const PAL = { void: "#10101A", lightHi: "#F2F6FB" };

export interface Link {
  from: number;
  to: number;
}

/** Background tiles at world scale (the art is 1080 wide; the world is 1000). */
const FAR_TILE_H = (WORLD_W * 1920) / 1080;
const LAYER_TILE_H = (WORLD_W * 1215) / 1080;
/** How far each parallax layer drifts against the camera (the view moves them). */
export const PARALLAX = { mid: 0.35, near: -0.18 };

function tiles(href: string, tileH: number, from: number, to: number): string {
  const out: string[] = [];
  for (let y = Math.floor(from / tileH) * tileH; y < to; y += tileH) {
    out.push(`<image href="${href}" x="0" y="${y.toFixed(1)}" width="${WORLD_W}" height="${(tileH + 1).toFixed(1)}" preserveAspectRatio="none"/>`);
  }
  return out.join("");
}

/**
 * Spots beside the route for the decorative station pieces: well clear of
 * every pad, boost tube and black-hole trail, and spread out up the board.
 */
function stationSpots(tubes: Link[], holes: Link[]): { x: number; y: number }[] {
  const t = getTrack();
  const obstacles: { x: number; y: number }[] = [...t.pads];
  for (const l of tubes) for (let u = 0; u <= 1; u += 0.05) obstacles.push(curvePoint(linkCurve(l.from, l.to, "tube"), u));
  for (const l of holes) for (let u = 0; u <= 1; u += 0.05) obstacles.push(curvePoint(linkCurve(l.from, l.to, "hole"), u));
  const spots: { x: number; y: number; clear: number }[] = [];
  for (let y = 300; y < t.height - 350; y += 40) {
    for (let x = 150; x <= WORLD_W - 150; x += 40) {
      let clear = Infinity;
      for (const o of obstacles) clear = Math.min(clear, Math.hypot(o.x - x, o.y - y));
      if (clear > 190) spots.push({ x, y, clear });
    }
  }
  spots.sort((a, b) => b.clear - a.clear);
  const picked: { x: number; y: number }[] = [];
  for (const s of spots) {
    if (picked.every((p) => Math.abs(p.y - s.y) > 700)) picked.push(s);
    if (picked.length >= 7) break;
  }
  return picked.sort((a, b) => b.y - a.y);
}

/** Height of one board band. The view hides bands that are off screen, to keep scrolling smooth. */
export const BAND_H = 400;

/** One layer of the board, split into bands by height. */
class Layer {
  private bands = new Map<number, string[]>();
  add(y: number, svg: string): void {
    const b = Math.floor(y / BAND_H);
    const list = this.bands.get(b);
    if (list) list.push(svg);
    else this.bands.set(b, [svg]);
  }
  html(): string {
    return [...this.bands].map(([b, items]) => `<g class="sc2-band" data-band="${b}">${items.join("")}</g>`).join("");
  }
}

const deg = (rad: number) => ((rad * 180) / Math.PI).toFixed(1);

/** An art piece centred on a point and turned to a heading. */
function piece(file: string, x: number, y: number, w: number, h: number, angle = "0"): string {
  return `<image href="${ART}/board/${file}" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${angle})" x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" preserveAspectRatio="none"/>`;
}

/** A looping strip animation, centred on a point: `frames` square frames side by side. */
function strip(file: string, cls: string, x: number, y: number, size: number, px: number, frames: number): string {
  return `<svg x="${(x - size / 2).toFixed(1)}" y="${(y - size / 2).toFixed(1)}" width="${size}" height="${size}" viewBox="0 0 ${px} ${px}" overflow="hidden"><image class="${cls}" href="${ART}/board/${file}" width="${px * frames}" height="${px}"/></svg>`;
}

/** Plain pads: the art fills 102 of 128 px, so this draws a pad PAD_SIZE wide. */
const TILE = (PAD_SIZE * 128) / 102;
/** Boost, crater and black-hole pads are a little larger so they stand out. */
const SPECIAL = 64;
const SPECIAL_TILE = (SPECIAL * 128) / 102;
const HOLE_TILE = (SPECIAL * 128) / 122;
/** Boost tube: 28 wide in the world (44 px in the art). */
const TUBE_K = 28 / 44;
/** Meteor trail: 17 wide in the world (35 px in the art). */
const TRAIL_K = 17 / 35;

/** The whole static board as SVG markup (ships are added separately). */
export function boardSvg(tubes: Link[], holes: Link[]): string {
  const t = getTrack();
  const H = t.height;
  const bg = `${ART}/board`;
  const far = tiles(`${bg}/bg_space_far_portrait.webp`, FAR_TILE_H, 0, H);
  // Parallax layers drift by up to PARALLAX x the camera travel, so they cover extra height.
  const mid = `<g class="sc2-bg-mid">${tiles(`${bg}/bg_nebula_mid.webp`, LAYER_TILE_H, -H * 0.4, H * 1.1)}</g>`;
  const near = `<g class="sc2-bg-near">${tiles(`${bg}/bg_debris_near.webp`, LAYER_TILE_H, -H * 0.1, H * 1.3)}</g>`;

  const stations = new Layer();
  stationSpots(tubes, holes).forEach((p, i) => stations.add(p.y, piece(`station_chunk_${(i % 4) + 1}.png`, p.x, p.y, 240, 160)));

  // Catwalk from the dock, between every pad, and up to the gate.
  const route = new Layer();
  for (let n = 0; n < PAD_COUNT; n++) {
    const a = t.pads[n]!;
    const b = t.pads[n + 1]!;
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    const angle = deg(Math.atan2(b.x - a.x, -(b.y - a.y)));
    const count = Math.max(1, Math.round(len / 72));
    for (let k = 0; k < count; k++) {
      const f = (k + 0.5) / count;
      const y = a.y + (b.y - a.y) * f;
      route.add(y, piece("catwalk_straight.png", a.x + (b.x - a.x) * f, y, 72, len / count + 4, angle));
    }
  }

  // Black-hole trails: a stream of fire falling to a meteor just short of the crater.
  const trails = new Layer();
  const slice = 64 * TRAIL_K;
  for (const l of holes) {
    const c = linkCurve(l.from, l.to, "hole");
    for (const q of alongCurve(c, 38, 66, slice)) trails.add(q.p.y, piece("meteor_slice.png", q.p.x, q.p.y, slice, slice + 1.5, deg(q.heading + Math.PI)));
    const head = alongCurve(c, curveLength(c) - 62, 0, 1e9)[0];
    if (head) trails.add(head.p.y, piece("meteor_head.png", head.p.x, head.p.y, 58, 58, deg(head.heading + Math.PI)));
  }

  // Boost tubes: short glass sections along the curve, a collar at each end, and light running through.
  const tubeLayer = new Layer();
  const flows: string[] = [];
  const glass = 64 * TUBE_K;
  const cap = 128 * TUBE_K;
  for (const l of tubes) {
    const c = linkCurve(l.from, l.to, "tube");
    for (const q of alongCurve(c, 60, 50, glass)) tubeLayer.add(q.p.y, piece("tube_slice.png", q.p.x, q.p.y, glass, glass + 2, deg(q.heading)));
    // In the art, "tube_top" has its collar at the bottom, so it is the lower end.
    const [a] = alongCurve(c, 62, 0, 1e9);
    const [b] = alongCurve(c, curveLength(c) - 62, 0, 1e9);
    if (a) tubeLayer.add(a.p.y, piece("tube_top.png", a.p.x, a.p.y, cap, cap, deg(a.heading)));
    if (b) tubeLayer.add(b.p.y, piece("tube_bottom.png", b.p.x, b.p.y, cap, cap, deg(b.heading)));
    const ys = alongCurve(c, 20, 0, 60).map((q) => q.p.y);
    flows.push(`<path class="sc2-tube-flow" data-top="${Math.min(...ys).toFixed(0)}" data-bottom="${Math.max(...ys).toFixed(0)}" d="${curvePath(c)}" stroke="${PAL.lightHi}" stroke-opacity="0.7" stroke-width="5" fill="none" stroke-dasharray="10 30"/>`);
  }

  const holeStarts = new Set(holes.map((h) => h.from));
  const holeEnds = new Set(holes.map((h) => h.to));
  const tubeStarts = new Set(tubes.map((x) => x.from));
  const tubeEnds = new Set(tubes.map((x) => x.to));
  // Starts glow (cyan goes up, orange goes down); the places they lead to are dimmed.
  const lit = (x: number, y: number, way: "up" | "down") =>
    `<rect class="sc2-lit ${way}" x="${(x - SPECIAL / 2 + 1).toFixed(1)}" y="${(y - SPECIAL / 2 + 1).toFixed(1)}" width="${SPECIAL - 2}" height="${SPECIAL - 2}"/>`;
  const dim = (svg: string) => `<g opacity="0.72">${svg}</g>`;
  const pads = new Layer();
  const specials = new Layer();
  for (let n = 1; n < PAD_COUNT; n++) {
    const p = t.pads[n]!;
    const num = (y: number) => `<text class="sc2-padnum" x="${p.x.toFixed(1)}" y="${(p.y + y).toFixed(1)}" text-anchor="middle">${n}</text>`;
    // On special pads the number sits low, so it doesn't cover the ring, vortex or crater.
    if (holeStarts.has(n)) specials.add(p.y, strip("tile_blackhole_entry_8f.png", "sc2-strip-hole", p.x, p.y, HOLE_TILE, 128, 8) + lit(p.x, p.y, "down") + num(28));
    else if (tubeStarts.has(n)) specials.add(p.y, piece("tile_boost_entry.png", p.x, p.y, SPECIAL_TILE, SPECIAL_TILE) + lit(p.x, p.y, "up") + num(28));
    else if (tubeEnds.has(n)) specials.add(p.y, dim(piece("tile_boost_exit.png", p.x, p.y, SPECIAL_TILE, SPECIAL_TILE)) + num(28));
    else if (holeEnds.has(n)) specials.add(p.y, dim(piece("tile_crater.png", p.x, p.y, SPECIAL_TILE, SPECIAL_TILE)) + num(28));
    else pads.add(p.y, piece(`tile_platform_${(n % 3) + 1}.png`, p.x, p.y, TILE, TILE) + num(7));
  }

  // A sign beside every start: where it takes you, and whether that's up or down.
  const signs = new Layer();
  for (const s of placeSigns(tubes, holes)) {
    const arrow = s.up ? "M10 31 L21 11 L32 31Z" : "M10 12 L32 12 L21 32Z";
    signs.add(
      s.y,
      `<g class="sc2-sign ${s.up ? "up" : "down"}" transform="translate(${(s.x - SIGN_W / 2).toFixed(1)} ${(s.y - SIGN_H / 2).toFixed(1)})"><rect width="${SIGN_W}" height="${SIGN_H}"/><path d="${arrow}"/><text x="61" y="32" text-anchor="middle">${s.to}</text></g>`,
    );
  }

  const ends = new Layer();
  const fin = t.pads[PAD_COUNT]!;
  // The gate's glowing core sits a little below the middle of its frame.
  ends.add(fin.y, `${strip("finish_gate_8f.webp", "sc2-strip-gate", fin.x, fin.y - GATE_SIZE * 0.03, GATE_SIZE, 320, 8)}<text class="sc2-gatelabel" x="${fin.x.toFixed(1)}" y="${(fin.y + GATE_SIZE / 2 + 12).toFixed(1)}" text-anchor="middle">FINISH · 100</text>`);
  const dock = t.pads[0]!;
  const dockTop = dock.y - DOCK_H * DOCK_PAD_Y;
  ends.add(
    dock.y,
    `${piece("start_dock.png", dock.x, dockTop + DOCK_H / 2, DOCK_W, DOCK_H)}<text class="sc2-docklabel" x="${dock.x.toFixed(1)}" y="${(dockTop + DOCK_H + 16).toFixed(1)}" text-anchor="middle">START DOCK</text>`,
  );

  return `<rect x="0" y="0" width="${WORLD_W}" height="${H}" fill="${PAL.void}"/>
    <g class="sc2-bg">${far}${mid}${near}</g>${stations.html()}${route.html()}
    <g class="sc2-trails">${trails.html()}</g>${tubeLayer.html()}<g>${flows.join("")}</g>${pads.html()}${specials.html()}${signs.html()}${ends.html()}`;
}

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

/** A ship sprite pointing up, centred on (0,0), in the player's colors, with a flame on every nozzle. */
/** A card's illustration. */
export function cardArt(id: number): string {
  return `${ART}/cards/card_art_${SC2_CARD_KEY_BY_ID[id]}.webp`;
}

/** `big` uses the larger picture (for a ship shown close up). */
export function shipSvg(design: string, scheme: string, big = false): string {
  const d = design in SHIP_ART ? (design as SC2ShipDesign) : "star_lance";
  const c = scheme in SC2_COLOR_INFO ? scheme : "cobalt_dart";
  const h = SHIP_SIZE / 2;
  return `<g class="sc2-shipart">${SHIP_ART[d].map((n) => flameStrip(c, n.x, n.y, n.w)).join("")}<image href="${ART}/ships/${big ? `big/ship_${d}_${c}.webp` : `ship_${d}_${c}.png`}" x="${-h}" y="${-h}" width="${SHIP_SIZE}" height="${SHIP_SIZE}"/></g>`;
}
