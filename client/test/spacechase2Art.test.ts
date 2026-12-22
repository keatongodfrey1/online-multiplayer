// Space Chase (v2) art: every image the game can ask for is on disk.
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SC2_CARD_KEYS, SC2_COLOR_SCHEMES, SC2_SHIP_DESIGNS } from "@backbone/shared/games/spacechase2/constants";
import { TITLE_ART } from "../src/games/spacechase2/menuParts.js";
import { SHIP_ART } from "../src/games/spacechase2/shipArt.js";

const PUBLIC = fileURLToPath(new URL("../public/games/spacechase2/", import.meta.url));
const SRC = fileURLToPath(new URL("../src/", import.meta.url));
const has = (f: string) => assert.ok(existsSync(`${PUBLIC}${f}`), `missing ${f}`);

describe("space chase 2 art files", () => {
  it("has every ship in every color, a flame per color, and sensible nozzles", () => {
    for (const d of SC2_SHIP_DESIGNS) {
      for (const c of SC2_COLOR_SCHEMES) (has(`ships/ship_${d}_${c}.png`), has(`ships/big/ship_${d}_${c}.webp`));
      for (const n of SHIP_ART[d]) assert.ok(n.x > 0 && n.x < 1024 && n.y > 512 && n.y < 1024, `${d} nozzle on the ship's lower half`);
    }
    for (const c of SC2_COLOR_SCHEMES) has(`flames/flame_${c}_3f.png`);
  });

  it("has everything the loading screen waits for, and both faces of every painted button", () => {
    assert.ok(TITLE_ART.length > 5);
    for (const f of TITLE_ART) for (const shape of ["", "_portrait"]) has(f.replace("{}", shape));
    const dir = `${SRC}games/spacechase2/`;
    const code = readdirSync(dir).map((f) => readFileSync(dir + f, "utf8")).join("\n");
    const buttons = [...code.matchAll(/\b(?:artButton|art)\("[a-z-]+", "([a-z_]+)"/g)].map((m) => m[1]!);
    assert.ok(new Set(buttons).size >= 7, `found ${buttons}`);
    for (const b of buttons) (has(`ui/btn_${b}.png`), has(`ui/btn_${b}_hover.png`));
  });

  it("has an illustration for every card", () => {
    for (const k of SC2_CARD_KEYS) has(`cards/card_art_${k}.webp`);
  });

  it("has every file named in the styles and the board code", () => {
    const css = readFileSync(`${SRC}style.css`, "utf8");
    const fromCss = [...css.matchAll(/url\("\/games\/spacechase2\/([^"]+)"\)/g)].map((m) => m[1]!);
    assert.ok(fromCss.length > 15);
    for (const f of fromCss) has(f);
    const dir = `${SRC}games/spacechase2/`;
    const code = readdirSync(dir).map((f) => readFileSync(dir + f, "utf8")).join("\n");
    // Board pieces and icons are named as plain strings; anything built from a variable is covered below.
    const named = [...code.matchAll(/"((?:tile|catwalk|tube|meteor|finish|start)_[a-z0-9_]+\.(?:png|webp))"/g)].map((m) => m[1]!);
    assert.ok(named.length > 10);
    for (const f of named) has(`board/${f}`);
    for (const m of code.matchAll(/"((?:icon|status)_[a-z_]+)"/g)) has(`ui/${m[1]}.png`);
    for (const i of [1, 2, 3]) has(`board/tile_platform_${i}.png`);
    for (const i of [1, 2, 3, 4]) has(`board/station_chunk_${i}.png`);
    for (const i of [1, 2, 3, 4, 5, 6]) (has(`dice/die_${i}.png`), has(`dice/die_b_${i}.png`));
    for (const f of ["board/bg_space_far_portrait.webp", "board/bg_nebula_mid.webp", "board/bg_debris_near.webp", "ui/ui_turn_arrow_4f.png", "ui/ui_charge_pip_on.png", "ui/ui_charge_pip_off.png", "ui/ui_crown.png"]) has(f);
  });
});
