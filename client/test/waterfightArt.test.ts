import assert from "node:assert/strict";
import { existsSync, readdirSync } from "node:fs";
import { CARD_INFO, FIGHTER_IDS, FIGHTERS } from "@backbone/shared/games/waterfight/constants";
import { EVENT_KINDS } from "@backbone/shared/games/waterfight/engine/data";
import { drawing, lettering, paintingUrls, type Pose, poseUrls } from "../src/games/waterfight/art.js";
import { MANIFEST } from "../src/games/waterfight/artManifest.js";
import { cardBackFace, cardFace, icon } from "../src/games/waterfight/cardArt.js";
import { ending, inTheAir, ORDER, piles, type Seat, standings, type Table } from "../src/games/waterfight/table.js";
import { explain } from "../src/games/waterfight/words.js";

const PUBLIC = new URL("../public", import.meta.url).pathname;
const POSES: Pose[] = ["ready", "windup", "throw", "recoil", "special", "dodge", "dodge_smear", "hit", "soaked", "win", "portrait"];

describe("water fight art", () => {
  it("has a picture on disk for everything the list promises, and lists every picture", () => {
    const urls = [...FIGHTER_IDS.flatMap(poseUrls), ...Object.keys(MANIFEST.letters).map(lettering), ...paintingUrls()];
    for (const u of urls) assert.ok(existsSync(PUBLIC + u), u);
    const onDisk = ["fighters", "letters", "pictures"].flatMap((d) => readdirSync(`${PUBLIC}/games/waterfight/${d}`).map((f) => `/games/waterfight/${d}/${f}`));
    assert.deepEqual(onDisk.sort(), [...urls].sort());
    const events = paintingUrls().filter((u) => u.includes("/event_")).map((u) => u.split("/").pop());
    assert.deepEqual(readdirSync(`${PUBLIC}/games/waterfight/wide`).sort(), events.sort(), "a big copy of every event");
    for (const scene of ["arena", "shop", "shop_tall"]) assert.ok(existsSync(`${PUBLIC}/games/waterfight/${scene}.webp`), scene);
  });

  it("finds a drawing for every pose of every fighter", () => {
    for (const f of FIGHTER_IDS) for (const p of POSES) assert.ok(existsSync(PUBLIC + drawing(f, p).url), `${f} ${p}`);
  });

  it("draws every pose at the same scale, whatever size its file was", () => {
    for (const f of FIGHTER_IDS)
      for (const p of POSES) if (p !== "portrait") assert.ok(drawing(f, p).h > 600 && drawing(f, p).h < 1300, `${f} ${p} is ${drawing(f, p).h} tall`);
  });

  it("has painted names and moves for every fighter", () => {
    for (const f of FIGHTER_IDS) {
      assert.ok(lettering(`name_${f}`), f);
      assert.ok(lettering(`move_${FIGHTERS[f].move.toLowerCase().replace(/ /g, "_")}`), FIGHTERS[f].move);
    }
  });

  it("uses the painting for the cards that have one", () => {
    for (const [kind, name] of [["balloon", "card_balloon"], ["miss", "card_dodge"], ["treasure", "card_treasure"], ["wild", "card_wild"], ["event", "card_event"], ["cardswap", "card_cardswap"], ["firstaid", "card_firstaid"]] as const)
      assert.ok(cardFace(kind).includes(`${name}.webp`), kind);
  });

  it("has a painting for every card and event, both splash cards and the back: nothing is left to a stand-in", () => {
    for (const k of [...Object.keys(CARD_INFO), ...EVENT_KINDS, "splashhit", "splashmiss", "heart", "heartless", "coin", "skull"]) assert.match(icon(k), /<img/, k);
    assert.ok(cardBackFace().includes("card_back.webp"));
    assert.ok(icon("hit").includes("card_power_throw.webp"), "the Power Throw card is not the Hit splash card");
  });

  it("has every word the fight shouts", () => {
    for (const w of ["your_turn", "splash", "soaked", "dodged", "missed", "blocked", "power_throw", "sudden_death", "winner", "saved", "redirect", "water_trap", "towel", "brr", "draw"]) assert.ok(lettering(`word_${w}`), w);
  });

  it("puts each fighter on their own Dodge card, and nobody's on it when fighters are off", () => {
    for (const f of FIGHTER_IDS) {
      assert.ok(cardFace("miss", f).includes(`card_dodge_${f}.webp`), f);
      assert.equal(cardFace("balloon", f), cardFace("balloon"), "only the Dodge card is personal");
    }
    assert.ok(cardFace("miss", "").includes("card_dodge.webp"));
  });

  it("draws and explains every card and event without emoji", () => {
    for (const k of [...ORDER, ...EVENT_KINDS]) {
      const face = ORDER.includes(k) ? cardFace(k) : icon(k);
      assert.match(face, /<svg|<img[^>]+src="\/games/, k);
      assert.doesNotMatch(face, /\p{Extended_Pictographic}/u, k);
      assert.ok(explain(k)?.desc, k);
      assert.doesNotMatch(explain(k)!.name + explain(k)!.desc, /\p{Extended_Pictographic}/u, k);
    }
  });
});

const seat = (n: number, more: Partial<Seat> = {}): Seat => ({
  seat: n, name: `P${n}`, lives: 3, out: false, cloud: false, cards: 5, freeze: false, noShop: false, sure: false, cannonball: false, quick: false,
  stormHits: 0, comebackUsed: false, fighter: "striker", uses: 1, roll: 0, gone: false, bot: false, ...more,
});

describe("water fight table", () => {
  it("piles the same cards together in a steady order", () => {
    const hand = ["treasure", "balloon", "miss", "balloon"].map((kind, i) => ({ id: i + 1, kind }));
    assert.deepEqual(piles(hand), [{ kind: "balloon", ids: [2, 4] }, { kind: "miss", ids: [3] }, { kind: "treasure", ids: [1] }]);
  });

  it("knows what hangs in the air while somebody decides", () => {
    const attack = { active: true, kind: "mega", by: 1, at: 2, blocks: 2, damage: 1, soaker: false };
    const t = (more: Partial<Table>): Table => ({ waiting: "MOVE", waitingOn: [2], pending: "", pendingCard: "", attack, ...more }) as Table;
    assert.equal(inTheAir(t({}), 1), undefined);
    assert.deepEqual(inTheAir(t({ waiting: "DEFEND" }), -1), { by: 1, at: 2, kind: "mega" });
    assert.deepEqual(inTheAir(t({ waiting: "SPLASH_DRAW" }), -1), { by: 1, at: 2, kind: "basic" });
    assert.equal(inTheAir(t({ waiting: "REACT", pending: "SUPPORT" }), 1), undefined);
  });

  it("puts the winner first, then hearts, then Storm Clouds", () => {
    const all = [seat(0, { out: true, lives: 0 }), seat(1, { out: true, lives: 0, cloud: true }), seat(2, { lives: 1 }), seat(3, { lives: 1 })];
    assert.deepEqual(standings(all, 3).map((s) => s.seat), [3, 2, 1, 0]);
  });

  it("says how it ended", () => {
    const name = (n: number): string => `P${n}`;
    const say = (r: object) => ending({ winner: 1, draw: false, how: "last-standing", by: 1, victim: 2, means: "mega", ...r }, name, () => "Mega");
    assert.deepEqual(say({}), { title: "P1 wins!", why: "Last one standing", blow: "P1 soaked P2 with Mega" });
    assert.equal(say({ by: -1 }).blow, "P2 was soaked by Mega");
    assert.equal(say({ draw: true, how: "draw" }).title, "It's a draw!");
  });
});
