/** Which ship designs have their pixel art, and where their engine nozzles are. */
import type { SC2ShipDesign } from "@backbone/shared/games/spacechase2/constants";

/**
 * Ship designs whose pixel art has arrived (all 13 colors each), with each
 * engine nozzle measured on the 1024 x 1024 art: centre x, bottom y, and a
 * flame size factor. Designs not listed here use the code-drawn stand-in.
 */
export const SHIP_ART: Partial<Record<SC2ShipDesign, { x: number; y: number; w: number }[]>> = {
  star_lance: [{ x: 511, y: 890, w: 0.8 }],
  aether_blade: [{ x: 511, y: 920, w: 0.7 }],
  apex_dart: [
    { x: 422, y: 905, w: 0.75 },
    { x: 600, y: 905, w: 0.75 },
  ],
  prism_moth: [{ x: 511, y: 945, w: 0.65 }],
  valkyrie_spike: [{ x: 511, y: 905, w: 0.7 }],
  dart_wing: [
    { x: 387, y: 873, w: 0.5 },
    { x: 510, y: 853, w: 0.8 },
    { x: 634, y: 873, w: 0.5 },
  ],
  astro_comet: [{ x: 512, y: 820, w: 1 }],
  chunky_monkey: [
    { x: 293, y: 842, w: 0.75 },
    { x: 511, y: 812, w: 0.95 },
    { x: 730, y: 842, w: 0.75 },
  ],
  phantom_mantis: [
    { x: 389, y: 879, w: 0.85 },
    { x: 633, y: 879, w: 0.85 },
  ],
};
