// Space Chase (v2) looks: card faces that match their rules, scenes the room waits for, and art on disk.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { SC2_ABILITIES, SC2_CARD_INFO, SC2_CARD_KEYS, SC2_SURFER_DROP, SC2_TRACTOR_PULL } from "@backbone/shared/games/spacechase2/constants";
import { SC2_CUTSCENE_MS, SC2_SPEED_FACTOR, sc2CutsceneFor, sc2EventMs } from "../../shared/src/games/spacechase2/pacing.js";
import { DEMO_ART, demoCheck } from "../src/games/spacechase2/abilityDemo.js";
import { CARD_HEADLINE, cardTextHtml, headlineHtml } from "../src/games/spacechase2/cardFace.js";
import { cutsceneHtml, sceneUrl } from "../src/games/spacechase2/cutscene.js";
import { FX, fxUrl } from "../src/games/spacechase2/fx.js";
import { HOW_TO_PLAY } from "../src/games/spacechase2/howToPlay.js";
import { around } from "../src/games/spacechase2/menuParts.js";
import { parseVolume } from "../src/games/spacechase2/sfx.js";
import { pixelIcon } from "../src/games/spacechase2/pixelIcons.js";

const PUBLIC = fileURLToPath(new URL("../public", import.meta.url));
const has = (url: string) => assert.ok(existsSync(PUBLIC + url), `missing ${url}`);
const ev = (type: string, o: object = {}) => ({ type, detail: "", from: 0, to: 0, amount: 0, dice: [], ...o }) as never;
const SCENES = ["back_to_start", "black_hole", "boost_tube", "emp_blast", "ship_down", "teleport"] as const;

// escapeHtml leans on the browser; this stands in for the one element it makes.
const g = globalThis as { document?: unknown; window?: unknown };
const real = { document: g.document, window: g.window };
class FakeDiv {
  innerHTML = "";
  set textContent(t: string) {
    this.innerHTML = t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
}
before(() => {
  g.document = { createElement: () => new FakeDiv() };
  g.window = { innerWidth: 400, innerHeight: 800 };
});
after(() => {
  g.document = real.document;
  g.window = real.window;
});

describe("space chase 2 menus", () => {
  it("the picker wraps around both ends", () => {
    const l = ["a", "b", "c"] as const;
    assert.deepStrictEqual([around(l, "c", 1), around(l, "a", -1), around(l, "a", 5), around(l, "b", 0)], ["a", "c", "c", "b"]);
  });

  it("every ability has a demo with its pictures on disk and its timing in order", () => {
    const fetched = new Set<string>(DEMO_ART);
    DEMO_ART.forEach(has);
    for (const id of SC2_ABILITIES) {
      const { loop, still, times, html } = demoCheck(id);
      assert.ok(still > 0 && still < loop, id);
      for (const t of times) assert.ok(t[0]! >= 0 && t.at(-1)! <= loop && t.every((x, i) => !i || x > t[i - 1]!), `${id}: ${t}`);
      const art = [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1]!);
      assert.ok(art.length > 2, id);
      for (const url of art) assert.ok(fetched.has(url), `${id} doesn't fetch ${url} first`);
    }
    assert.ok(demoCheck("tractor_beam").html.includes(`>-${SC2_TRACTOR_PULL}<`));
    assert.ok(demoCheck("black_hole_surfer").html.includes(`>-${SC2_SURFER_DROP}<`));
  });

  it("reads saved volumes, the old on/off switches, and junk", () => {
    assert.strictEqual(parseVolume("off"), 0);
    assert.strictEqual(parseVolume("4"), 4);
    assert.strictEqual(parseVolume("99"), 10);
    assert.strictEqual(parseVolume("-3"), 0);
    for (const v of [null, "on", "", "loud"]) assert.strictEqual(parseVolume(v), parseVolume(null));
  });
});

describe("space chase 2 card faces", () => {
  it("every card has a big result, and its numbers are in the card's own rule", () => {
    for (const k of SC2_CARD_KEYS) {
      assert.ok(CARD_HEADLINE[k]?.length, `${k} has a headline`);
      const rule = SC2_CARD_INFO[k].text;
      for (const [, big] of CARD_HEADLINE[k]) {
        // "x2" is written as "double"; "2 ships swap" and "a turn" are words.
        if (/^x2$/i.test(big)) assert.match(rule, /doubl/i, k);
        else for (const n of big.match(/\d+/g) ?? []) assert.match(rule, new RegExp(`\\b${n}\\b`), `${k}: ${big} vs "${rule}"`);
        if (/^[-−]/.test(big)) assert.match(rule, /back/i, `${k} goes back`);
      }
      assert.ok(headlineHtml(k).includes("sc2-head"));
    }
  });

  it("coloring the rule never changes its words", () => {
    for (const k of SC2_CARD_KEYS) {
      const plain = cardTextHtml(SC2_CARD_INFO[k].text).replace(/<[^>]+>/g, "").replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&amp;/g, "&");
      assert.strictEqual(plain, SC2_CARD_INFO[k].text);
    }
  });
});

describe("space chase 2 scenes", () => {
  it("plays a full-screen scene for the big moments only", () => {
    assert.strictEqual(sc2CutsceneFor(ev("BUMP"), "normal"), "back_to_start");
    assert.strictEqual(sc2CutsceneFor(ev("SWAP"), "normal"), "teleport");
    assert.strictEqual(sc2CutsceneFor(ev("ABILITY", { detail: "emp_blast" }), "normal"), "emp_blast");
    assert.strictEqual(sc2CutsceneFor(ev("LOSE_TURNS", { amount: 2 }), "normal"), "ship_down");
    assert.strictEqual(sc2CutsceneFor(ev("LOSE_TURNS", { amount: 1 }), "normal"), null);
    assert.strictEqual(sc2CutsceneFor(ev("MOVE", { detail: "roll", from: 3, to: 9 }), "normal"), null);
  });

  it("the room's wait includes the scene, scaled by speed, and turbo skips scenes", () => {
    for (const speed of ["normal", "fast"] as const) {
      const extra = sc2EventMs(ev("LOSE_TURNS", { amount: 2 }), speed) - sc2EventMs(ev("LOSE_TURNS", { amount: 1 }), speed);
      assert.ok(Math.abs(extra - SC2_CUTSCENE_MS * SC2_SPEED_FACTOR[speed]) < 2, `${speed}: ${extra}`);
    }
    for (const t of ["BUMP", "SWAP"]) assert.strictEqual(sc2CutsceneFor(ev(t), "turbo"), null);
  });

  it("every scene, banner, effect, ability icon and How to Play picture is on disk", () => {
    for (const k of SCENES) {
      has(sceneUrl(k, false));
      has(sceneUrl(k, true));
      for (const m of cutsceneHtml(k, [], "x", 100).matchAll(/src="([^"]+)"/g)) has(m[1]!);
    }
    for (const f of Object.keys(FX) as (keyof typeof FX)[]) has(fxUrl(f));
    for (const b of ["black_hole", "boom", "deck_empty", "deck_reshuffled", "doubles", "final_round", "roll_again", "ship_down", "swapped", "tie_roll_again", "times_up", "warp", "who_goes_first", "your_turn"]) has(`/games/spacechase2/banners/banner_${b}.webp`);
    for (const a of SC2_ABILITIES) has(`/games/spacechase2/ui/ability_${a}.webp`);
    assert.strictEqual(HOW_TO_PLAY.length, 5);
    for (const p of HOW_TO_PLAY) has(`/games/spacechase2/screens/${p.img}.webp`);
  });

  it("the stand-in icons are whole 14 by 14 pictures", () => {
    for (const n of ["save", "bell_on", "bell_off", "timer"] as const) {
      const xs = [...pixelIcon(n).matchAll(/<rect x="(\d+)" y="(\d+)"/g)];
      assert.ok(xs.length > 60 && xs.every((m) => +m[1]! < 14 && +m[2]! < 14), n);
    }
  });
});
