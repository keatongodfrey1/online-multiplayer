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

describe("space chase 2 board, dice and UI art", () => {
  it("has every file the board, dice tray and UI styles load", () => {
    const files = [
      "board/bg_space_far_portrait.webp",
      "board/bg_nebula_mid.webp",
      "board/bg_debris_near.webp",
      ...[1, 2, 3, 4].map((i) => `board/station_chunk_${i}.png`),
      ...[1, 2, 3, 4, 5, 6].flatMap((i) => [`dice/die_${i}.png`, `dice/die_b_${i}.png`]),
      "dice/die_roll_8f.png",
      ...[
        "ui_panel", "ui_button_blank", "ui_button_blank_hover", "ui_button_blank_pressed", "ui_button_blank_disabled",
        "ui_toggle_on", "ui_toggle_off", "ui_arrow_left", "ui_arrow_right", "ui_checkbox_on", "ui_checkbox_off",
        "ui_bay_selected_frame", "ui_plate", "ui_charge_pip_on", "ui_charge_pip_off", "ui_journey_bar", "ui_turn_arrow_4f",
      ].map((n) => `ui/${n}.png`),
    ];
    for (const f of files) assert.ok(existsSync(`${PUBLIC}${f}`), f);
  });
});
