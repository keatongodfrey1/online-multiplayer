/** Which ship designs have their pixel art, and where their engine nozzles are. */
import type { SC2ShipDesign } from "@backbone/shared/games/spacechase2/constants";

/**
 * Ship designs whose pixel art has arrived (all 13 colors each), with each
 * engine nozzle measured on the 1024 x 1024 art: centre x, bottom y, and a
 * flame size factor. Designs not listed here use the code-drawn stand-in.
 */
export const SHIP_ART: Partial<Record<SC2ShipDesign, { x: number; y: number; w: number }[]>> = {
  astro_comet: [{ x: 512, y: 815, w: 1 }],
  chunky_monkey: [
    { x: 296, y: 836, w: 0.75 },
    { x: 512, y: 806, w: 0.95 },
    { x: 728, y: 836, w: 0.75 },
  ],
  dart_wing: [{ x: 512, y: 856, w: 0.8 }],
};
