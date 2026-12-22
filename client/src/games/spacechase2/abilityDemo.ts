/**
 * The ability picker's little screen: each ability acted out on a loop, with
 * the player's own ship in the lead. A scene is a 100 x 120 drawing plus, for
 * each part that moves, where it is and when. Free of the synced state so tests
 * can load it.
 */
import type { SC2AbilityId } from "@backbone/shared";
import { FX, type FxName, fxUrl } from "./fx.js";

const DIR = "/games/spacechase2";
const PAD = 26;
const SHIP = 33;
/** The four spaces of an up-and-down stretch of track, top to bottom. */
const ROW = [15, 43, 71, 99] as const;

/** Seconds, then where the part is. What's left out is normal size, upright and visible. */
type Key = readonly [at: number, x: number, y: number, more?: { size?: number; turn?: number; show?: number; dead?: boolean; jump?: boolean }];
interface Part {
  svg: string;
  keys?: readonly Key[];
  /** A picture strip played inside the part: `frames` over from..to seconds, `times` over. */
  strip?: { frames: number; w: number; from: number; to: number; times: number };
}
interface Scene {
  /** Seconds in one loop. */
  loop: number;
  /** The moment that tells the story in one picture (reduced motion, and a scene still sliding in). */
  still: number;
  parts: readonly Part[];
}
/** Draws a ship centred on 0,0, about 72 units across. */
export type DrawShip = (design: string, scheme: string) => string;

const img = (file: string, x: number, y: number, w: number, h = w): string => `<image href="${DIR}/${file}" x="${x - w / 2}" y="${y - h / 2}" width="${w}" height="${h}" preserveAspectRatio="none"/>`;
const pads = (at: readonly (readonly [number, number])[]): Part => ({ svg: at.map(([x, y], i) => img(`board/tile_platform_${(i % 3) + 1}.png`, x, y, PAD)).join("") });
const still = (file: string, x: number, y: number, w = PAD): Part => ({ svg: img(file, x, y, w) });

/** One frame's window onto a strip of pictures; the strip slides behind it. */
function strip(url: string, frames: number, w: number, h: number, from: number, to: number, keys: readonly Key[], times = 1): Part {
  return {
    svg: `<svg x="${-w / 2}" y="${-h / 2}" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><image data-strip href="${url}" width="${w * frames}" height="${h}" preserveAspectRatio="none"/></svg>`,
    keys,
    strip: { frames, w, from, to, times },
  };
}
/** An effect that shows only while it plays. */
function fx(name: FxName, x: number, y: number, w: number, from: number, to: number, times = 1): Part {
  const f = FX[name];
  return strip(fxUrl(name), f.frames, w, w * f.ratio, from, to, [[0, x, y, { show: 0 }], [from, x, y, { jump: true }], [to, x, y, { show: 0, jump: true }]], times);
}
/** The big orange result, popping up and drifting. */
const says = (text: string, x: number, y: number, from: number, to: number): Part => ({
  svg: `<text class="sc2-demosay" text-anchor="middle">${text}</text>`,
  keys: [[0, x, y + 5, { show: 0, size: 0.5 }], [from, x, y + 5, { show: 0, size: 0.5 }], [from + 0.2, x, y, { size: 1.2 }], [from + 0.35, x, y], [to - 0.2, x, y - 3], [to, x, y - 4, { show: 0 }]],
});

/** The scenes. `me` and `them` are finished ship drawings. */
function scene(id: SC2AbilityId, me: (label: "left" | "below") => string, them: readonly string[]): Scene {
  const column = (x: number): Part => pads(ROW.map((y) => [x, y] as const));
  switch (id) {
    // Two dice land, a third comes in on fire, and the ship goes further than two dice could take it.
    case "afterburner": {
      const die = (n: number, y: number, from: number, to: number, face: string): Part[] => [
        strip(`${DIR}/dice/die_roll_8f.png`, 8, 28, 28, from, to, [[0, 26, y, { show: 0 }], [from, 26, y, { jump: true }], [to, 26, y, { show: 0, jump: true }]], n),
        { svg: img(`dice/${face}.png`, 0, 0, 27), keys: [[0, 26, y, { show: 0 }], [to, 26, y, { size: 1.2, jump: true }], [to + 0.15, 26, y]] },
      ];
      const go = 2.3;
      const fly: Key[] = [[0, 73, ROW[3]], [go, 73, ROW[3]], [go + 0.65, 73, ROW[0]]];
      return {
        loop: 4.2,
        still: 2.55,
        parts: [
          column(73),
          ...die(1, 20, 0.3, 0.95, "die_4"),
          ...die(1, 54, 0.3, 1.05, "die_b_3"),
          strip(fxUrl("fx_afterburner_6f"), 6, 22, 44, 1.25, 2, [[0, 26, 150, { show: 0 }], [1.25, 26, 150, { jump: true }], [1.65, 26, 112], [2, 26, 112, { show: 0 }]], 2),
          ...die(1, 90, 1.25, 1.85, "die_6"),
          fx("fx_warp_flash_6f", 26, 90, 60, 1.75, 2.25),
          strip(fxUrl("fx_afterburner_6f"), 6, 20, 40, go, go + 0.75, [[0, 73, 128, { show: 0 }], [go, 73, 128, { jump: true }], [go + 0.65, 73, ROW[0] + 29], [go + 0.75, 73, ROW[0] + 29, { show: 0 }]], 2),
          { svg: me("below"), keys: fly },
        ],
      };
    }
    // It stops one space short, slides over anyway, and up it goes.
    case "tube_rider": {
      const [low, high] = [ROW[3], ROW[0]];
      const glass = [38, 57, 76].map((y) => img("board/tube_slice.png", 80, y, 20)).join("");
      return {
        loop: 4,
        still: 1.75,
        parts: [
          pads([[20, low], [50, low], [50, high]]),
          still("board/tile_boost_entry.png", 80, low),
          still("board/tile_boost_exit.png", 80, high),
          { svg: `${glass}${img("board/tube_top.png", 80, 80, 40)}${img("board/tube_bottom.png", 80, 34, 40)}` },
          fx("fx_tube_slide_4f", 66, low, 42, 1.45, 2.05),
          fx("fx_tube_slide_4f", 80, high, 50, 2.6, 3.1),
          { svg: me("below"), keys: [[0, 20, low], [0.5, 20, low], [0.72, 35, low - 9], [0.95, 50, low], [1.5, 50, low], [1.95, 80, low], [2.15, 80, low], [2.7, 80, high]] },
        ],
      };
    }
    case "tractor_beam": {
      const [x, from, to] = [50, ROW[0], ROW[2]];
      return {
        loop: 3.6,
        still: 1.75,
        parts: [
          column(x),
          // The beam's far end follows the ship it holds.
          {
            svg: `<svg x="-15" y="-100" width="30" height="100" viewBox="0 0 30 100"><image data-strip href="${fxUrl("fx_tractor_beam_6f")}" width="180" height="100" preserveAspectRatio="none"/></svg>`,
            keys: [[0, x, ROW[3] - 8, { show: 0 }], [0.6, x, ROW[3] - 8, { jump: true, size: 0.7 }], [1.05, x, ROW[3] - 8, { size: 0.7 }], [2, x, ROW[3] - 8, { size: 0.16 }], [2.1, x, ROW[3] - 8, { show: 0, size: 0.16 }]],
            strip: { frames: 6, w: 30, from: 0.6, to: 2.1, times: 3 },
          },
          { svg: me("left"), keys: [[0, x, ROW[3]]] },
          { svg: them[0]!, keys: [[0, x, from], [1.05, x, from], [2, x, to]] },
          says("-10", 83, 46, 1.55, 3.4),
        ],
      };
    }
    // Side by side: the other ship is dragged right down, yours barely moves.
    case "black_hole_surfer": {
      const [l, r] = [26, 74];
      const hole = `${DIR}/board/tile_blackhole_entry_8f.png`;
      const hop = (x: number): Key[] => [[0, x, ROW[1]], [0.5, x, ROW[1]], [0.85, x, ROW[0]], [1.4, x, ROW[0]]];
      return {
        loop: 4,
        still: 2.35,
        parts: [
          pads([l, r].flatMap((x) => ROW.slice(1).map((y) => [x, y] as const))),
          ...[l, r].map((x) => strip(hole, 8, PAD, PAD, 0, 4, [[0, x, ROW[0]]], 4)),
          ...[l, r].map((x) => fx("fx_blackhole_pull_8f", x, ROW[0], 46, 0.8, 1.7)),
          { svg: them[0]!, keys: [...hop(l), [2.3, l, ROW[3], { turn: 720 }]] },
          { svg: me("below"), keys: [...hop(r), [1.8, r, ROW[1]]] },
          strip(fxUrl("fx_surfer_shield_4f"), 4, 42, 42, 0.8, 2.2, [[0, r, ROW[0], { show: 0 }], [0.8, r, ROW[0], { jump: true }], [1.4, r, ROW[0]], [1.8, r, ROW[1]], [2.1, r, ROW[1]], [2.2, r, ROW[1], { show: 0 }]], 3),
          says("-5", 74, 86, 1.75, 3.8),
        ],
      };
    }
    case "warp_swap": {
      const [x, top, low] = [50, ROW[0], ROW[3]];
      const swap = (from: number, to: number): Key[] => [[0, x, from], [1.15, x, from], [1.45, x, from, { size: 0.1 }], [1.46, x, to, { size: 0.1, jump: true }], [1.8, x, to]];
      return {
        loop: 3.6,
        still: 2.2,
        parts: [
          column(x),
          { svg: them[0]!, keys: swap(top, low) },
          { svg: me("left"), keys: swap(low, top) },
          fx("fx_warp_swap_6f", x, top, 74, 0.95, 1.95),
          fx("fx_warp_swap_6f", x, low, 74, 0.95, 1.95),
        ],
      };
    }
    case "emp_blast": {
      const at = [[19, 20], [81, 20], [19, 103], [81, 103]] as const;
      return {
        loop: 3.8,
        still: 2.3,
        parts: [
          pads([[50, 52], ...at]),
          ...at.map(([x, y], i): Part => ({ svg: them[i]!, keys: [[0, x, y], [1.35, x, y], [1.45, x - 2, y, { dead: true }], [1.55, x + 2, y, { dead: true }], [1.65, x, y, { dead: true }]] })),
          { svg: me("left"), keys: [[0, 50, 52]] },
          fx("fx_emp_wave_8f", 50, 52, 150, 0.8, 1.8),
          ...at.map(([x, y]): Part => ({ svg: img("ui/status_lost_turn.png", 0, 0, 17), keys: [[0, x, y, { show: 0 }], [1.6, x, y, { show: 0, size: 0.4 }], [1.8, x, y, { size: 1.25 }], [1.95, x, y]] })),
          says("-1 turn", 50, 87, 1.8, 3.6),
        ],
      };
    }
  }
}

/** Ships for the others: never the player's own design or color. */
const RIVALS = [
  ["dart_wing", "crimson_white"],
  ["valkyrie_spike", "solar_gold"],
  ["phantom_mantis", "nebula_phantom"],
  ["aether_blade", "blaze_orange"],
  ["astro_comet", "solar_mint"],
] as const;

function build(id: SC2AbilityId, design: string, scheme: string, draw: DrawShip): Scene {
  const ship = (d: string, c: string) => `<g transform="scale(${SHIP / 72})">${draw(d, c)}</g>`;
  const you = { left: `<text class="sc2-demoyou" x="-16" y="4" text-anchor="end">You</text>`, below: `<text class="sc2-demoyou" y="21" text-anchor="middle">You</text>` };
  const others = RIVALS.filter(([d, c]) => d !== design && c !== scheme).map(([d, c]) => ship(d, c));
  return scene(id, (label) => ship(design, scheme) + you[label], [...others, ...others]);
}

/** Pictures to fetch before the ability screen opens. */
export const DEMO_ART = (["fx_afterburner_6f", "fx_warp_flash_6f", "fx_tube_slide_4f", "fx_tractor_beam_6f", "fx_blackhole_pull_8f", "fx_surfer_shield_4f", "fx_warp_swap_6f", "fx_emp_wave_8f"] as const)
  .map(fxUrl)
  .concat(["dice/die_roll_8f.png", "dice/die_4.png", "dice/die_b_3.png", "dice/die_6.png", "ui/status_lost_turn.png", "ui/ui_charge_pip_on.png"].map((f) => `${DIR}/${f}`))
  .concat(["platform_1", "platform_2", "platform_3", "boost_entry", "boost_exit", "blackhole_entry_8f"].map((f) => `${DIR}/board/tile_${f}.png`))
  .concat(["slice", "top", "bottom"].map((f) => `${DIR}/board/tube_${f}.png`));

/** The scene's drawing. It needs `playDemo` to put its parts in place. */
export function demoHtml(id: SC2AbilityId, design: string, scheme: string, draw: DrawShip): string {
  const parts = build(id, design, scheme, draw).parts.map((p, i) => `<g ${p.keys ? `data-part="${i}"` : ""}>${p.svg}</g>`).join("");
  return `<div class="sc2-demo" data-demo="${id}" aria-hidden="true"><svg viewBox="0 0 100 120"><defs><linearGradient id="sc2-demohot" x2="0" y2="1"><stop stop-color="#ffe9a8"/><stop offset=".5" stop-color="#ff7a3c"/><stop offset="1" stop-color="#c0201a"/></linearGradient></defs>${parts}</svg></div>`;
}

/** Run a scene, or with `hold` freeze it on its telling moment. */
export function playDemo(el: HTMLElement, hold: boolean): void {
  const { loop, still, parts } = build(el.dataset.demo as SC2AbilityId, "", "", () => "");
  const beam = el.dataset.demo === "tractor_beam";
  const run = (node: Element, frames: Keyframe[]): void => {
    const a = node.animate(frames, { duration: loop * 1000, iterations: Infinity });
    if (!hold) return;
    a.pause();
    a.currentTime = still * 1000;
  };
  for (const node of el.querySelectorAll("[data-part]")) {
    const part = parts[Number(node.getAttribute("data-part"))]!;
    run(node, partFrames(part.keys!, loop, beam && !!part.strip));
    const pic = node.querySelector("[data-strip]");
    if (pic && part.strip) run(pic, stripFrames(part.strip, loop));
  }
  // The loop's seam: everything fades out and back in.
  if (!hold) run(el.firstElementChild!, [{ opacity: 0 }, { opacity: 1, offset: 0.05 }, { opacity: 1, offset: 0.95 }, { opacity: 0 }]);
}

/** `stretch`: size only changes the length (the beam). */
function partFrames(keys: readonly Key[], loop: number, stretch: boolean): Keyframe[] {
  const out = keys.map(([at, x, y, m = {}], i): Keyframe => ({
    offset: at / loop,
    transform: `translate(${x}px, ${y}px) rotate(${m.turn ?? 0}deg) scale(${stretch ? 1 : (m.size ?? 1)}, ${m.size ?? 1})`,
    opacity: m.show ?? 1,
    filter: m.dead ? "grayscale(0.8) brightness(0.5)" : "grayscale(0) brightness(1)",
    easing: keys[i + 1]?.[3]?.jump ? "step-end" : "ease-in-out",
  }));
  return [...out, { ...out.at(-1)!, offset: 1 }];
}

function stripFrames(s: NonNullable<Part["strip"]>, loop: number): Keyframe[] {
  const n = s.frames * s.times;
  const out: Keyframe[] = [{ offset: 0, transform: "translateX(0px)", easing: "step-end" }];
  for (let i = 0; i < n; i++) out.push({ offset: (s.from + ((s.to - s.from) * i) / n) / loop, transform: `translateX(${-(i % s.frames) * s.w}px)`, easing: "step-end" });
  return [...out, { ...out.at(-1)!, offset: 1 }];
}

/** For the tests: every scene's timing and pictures. */
export function demoCheck(id: SC2AbilityId): { loop: number; still: number; times: number[][]; html: string } {
  const s = build(id, "star_lance", "cobalt_dart", () => "");
  return { loop: s.loop, still: s.still, times: s.parts.flatMap((p) => [...(p.keys ? [p.keys.map((k) => k[0])] : []), ...(p.strip ? [[p.strip.from, p.strip.to]] : [])]), html: demoHtml(id, "star_lance", "cobalt_dart", () => "") };
}
