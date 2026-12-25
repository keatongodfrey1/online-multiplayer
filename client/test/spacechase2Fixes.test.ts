// Space Chase (v2): the history's grouping, the board's signs, the pausable
// clock and the reconnect plan (December 2026 fixes).
import assert from "node:assert/strict";
import { SC2_CLASSIC_BOARD, SC2_CARD_INFO } from "@backbone/shared/games/spacechase2/constants";
import { generateRandomBoard } from "@backbone/shared/games/spacechase2/engine/index";
import { GameClock } from "../src/games/spacechase2/clock.js";
import { type HistoryLine, historyHtml, historySections } from "../src/games/spacechase2/history.js";
import { meLast } from "../src/games/spacechase2/picks.js";
import { gap, placeSigns, SIGN_H, SIGN_W, TAG_H, TAG_W, tagOffset } from "../src/games/spacechase2/signs.js";
import { getTrack, WORLD_W } from "../src/games/spacechase2/track.js";

const line = (o: Partial<HistoryLine>): HistoryLine => ({ round: 1, turn: 1, owner: "p0", type: "DICE", player: "p0", target: "", card: 0, from: 0, to: 0, amount: 0, dice: [], detail: "", ...o });
const look = { name: (id: string) => ({ p0: "Ava", p1: "Nova", p2: "<b>" })[id] ?? id, ship: (id: string) => `[${id}]`, die: (f: number) => `(${f})` };
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

// escapeHtml() needs a document; this is all it uses.
const g = globalThis as { document?: unknown };
class TextOnly {
  innerHTML = "";
  set textContent(t: string) {
    this.innerHTML = t.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
  }
}

describe("space chase 2 history", () => {
  let real: unknown;
  before(() => {
    real = g.document;
    g.document = { createElement: () => new TextOnly() };
  });
  after(() => {
    g.document = real;
  });

  const race = [
    line({ owner: "", round: 0, turn: 0, type: "ROLLOFF_ROLL", dice: [6, 5], amount: 11 }),
    line({ turn: 1, dice: [2, 3], amount: 5, detail: "move" }),
    line({ turn: 1, type: "MOVE", detail: "dice", from: 0, to: 5 }),
    line({ turn: 2, owner: "p1", player: "p1", type: "CARD_DRAWN", card: SC2_CARD_INFO.the_moon.id }),
    line({ turn: 2, owner: "p1", player: "p1", type: "MOVE", detail: "card", card: SC2_CARD_INFO.the_moon.id, from: 0, to: 5 }),
    line({ turn: 2, owner: "p1", player: "p0", target: "p1", type: "BUMP", from: 5 }),
  ];

  it("puts what happened since your last turn first, then each round, newest on top", () => {
    const titles = (current: string, me = "p0") => historySections(race, me, current).map((s) => s.title);
    assert.deepEqual(titles("p0"), ["Since your last turn", "Round 1", "Roll for first"]);
    assert.deepEqual(historySections(race, "p0", "p0")[0]!.turns.map((t) => t.owner), ["p1"]);
    assert.deepEqual(titles("p1", "p1"), ["Round 1", "Roll for first"], "no last turn yet");
    assert.deepEqual(titles("p0", ""), ["Round 1", "Roll for first"], "someone watching");
    // My own roll in progress doesn't count as my last turn.
    const mid = [...race, line({ turn: 3, dice: [1, 1], amount: 2, detail: "move" })];
    assert.deepEqual(historySections(mid, "p0", "p0")[0]!.turns.map((t) => t.turn), [3, 2]);
  });

  it("says who did what, from where to where", () => {
    const text = words(historyHtml(race, "p0", "p0", look));
    assert.ok(text.includes("Nova drew The Moon Start → 5"), text);
    assert.ok(text.includes("CRASH! Ava back to Start"), text);
    assert.ok(text.includes("Ava rolled (2)(3) Start → 5"), text);
  });

  it("escapes names", () => {
    assert.ok(!historyHtml([line({ owner: "p2", player: "p2", type: "TURN_SKIPPED" })], "", "", look).includes("<b><b>"));
  });
});

describe("space chase 2 picking a player", () => {
  it("puts your own ship last, keeps the others in order, and only offers it when the rules do", () => {
    assert.deepEqual(meLast(["p0", "p2", "p1"], "p0"), ["p2", "p1", "p0"]);
    assert.deepEqual(meLast(["p2", "p1"], "p0"), ["p2", "p1"]);
    assert.deepEqual(meLast(["p0"], "p0"), ["p0"]);
  });
});

describe("space chase 2 board signs", () => {
  const signs = placeSigns(SC2_CLASSIC_BOARD.tubes, SC2_CLASSIC_BOARD.holes);
  const pads = getTrack().pads.map((p, n) => ({ n, x: p.x, y: p.y, w: 56, h: 56 })).slice(1, 100);
  const box = (s: { x: number; y: number }) => ({ x: s.x, y: s.y, w: SIGN_W, h: SIGN_H });

  it("every tube and black hole has a sign, on screen, clear of every space and every other sign", () => {
    assert.equal(signs.length, SC2_CLASSIC_BOARD.tubes.length + SC2_CLASSIC_BOARD.holes.length);
    for (const s of signs) {
      assert.ok(s.x - SIGN_W / 2 >= 0 && s.x + SIGN_W / 2 <= WORLD_W, `sign ${s.from} on screen`);
      for (const p of pads) assert.ok(gap(box(s), p) >= 0, `sign ${s.from} covers space ${p.n}`);
      for (const o of signs) if (o !== s) assert.ok(gap(box(s), box(o)) >= 0, `signs ${s.from} and ${o.from}`);
    }
  });

  it("a ship's name tag never covers a space number or a sign", () => {
    for (const p of pads) {
      const o = tagOffset(p.n, signs);
      const tag = { x: p.x + o.x, y: p.y + o.y, w: TAG_W, h: TAG_H };
      for (const q of pads) assert.ok(gap(tag, q) >= 0, `tag on ${p.n} covers space ${q.n}`);
      for (const s of signs) assert.ok(gap(tag, box(s)) >= 0, `tag on ${p.n} covers sign ${s.from}`);
    }
  });
});

describe("space chase 2 signs on shuffled boards", () => {
  it("never cover a space, each other, or a name tag", function () {
    this.timeout(15000);
    const pads = getTrack().pads.map((p, n) => ({ n, x: p.x, y: p.y, w: 56, h: 56 })).slice(1, 100);
    const bad: string[] = [];
    for (let seed = 1; seed <= 40; seed++) {
      const board = generateRandomBoard({ rngState: seed * 7919 });
      const signs = placeSigns(board.tubes, board.holes).map((s) => ({ ...s, w: SIGN_W, h: SIGN_H }));
      signs.forEach((s, i) => {
        if (s.x - s.w / 2 < 0 || s.x + s.w / 2 > WORLD_W) bad.push(`${seed}: sign ${s.from} off screen`);
        for (const p of pads) if (gap(s, p) < 0) bad.push(`${seed}: sign ${s.from} covers space ${p.n}`);
        for (const o of signs.slice(i + 1)) if (gap(s, o) < 0) bad.push(`${seed}: signs ${s.from} and ${o.from}`);
      });
      for (const p of pads) {
        const o = tagOffset(p.n, signs);
        const tag = { x: p.x + o.x, y: p.y + o.y, w: TAG_W, h: TAG_H };
        for (const q of pads) if (gap(tag, q) < 0) bad.push(`${seed}: tag on ${p.n} covers space ${q.n}`);
        for (const s of signs) if (gap(tag, s) < 0) bad.push(`${seed}: tag on ${p.n} covers sign ${s.from}`);
      }
    }
    assert.deepEqual(bad, []);
  });
});

describe("space chase 2 clock", () => {
  it("stands still while paused", async () => {
    const c = new GameClock();
    let done = false;
    void c.sleep(60).then(() => (done = true));
    c.setPaused(true);
    const t = c.now();
    await new Promise((r) => setTimeout(r, 120));
    assert.equal(done, false);
    assert.equal(c.now(), t);
    c.setPaused(false);
    await new Promise((r) => setTimeout(r, 100));
    assert.equal(done, true);
  });
});
