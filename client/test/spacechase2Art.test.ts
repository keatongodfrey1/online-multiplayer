// Space Chase (v2) pixel art: every design the game draws from art has all 13
// colors on disk, and every color has its flame strip.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SC2_COLOR_SCHEMES } from "@backbone/shared/games/spacechase2/constants";
import { SHIP_ART } from "../src/games/spacechase2/shipArt.js";

const PUBLIC = fileURLToPath(new URL("../public/games/spacechase2/", import.meta.url));

describe("space chase 2 art files", () => {
  it("has a ship image for every color of every design listed in SHIP_ART", () => {
    const designs = Object.keys(SHIP_ART);
    assert.ok(designs.length > 0);
    for (const d of designs) {
      for (const c of SC2_COLOR_SCHEMES) assert.ok(existsSync(`${PUBLIC}ships/ship_${d}_${c}.png`), `ship_${d}_${c}.png`);
      for (const n of SHIP_ART[d as keyof typeof SHIP_ART]!) assert.ok(n.x > 0 && n.x < 1024 && n.y > 512 && n.y < 1024, `${d} nozzle on the ship's lower half`);
    }
  });

  it("has a flame strip for every color", () => {
    for (const c of SC2_COLOR_SCHEMES) assert.ok(existsSync(`${PUBLIC}flames/flame_${c}_3f.png`), `flame_${c}_3f.png`);
  });
});
