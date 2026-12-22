// Pure-logic tests for the arcade: which machines stand on the floor and where.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { CABINETS, cleanCode, machines, marquee, offset, place } from "../src/arcade/cabinets.js";

const game = (gameType: string) => ({ gameType, displayName: `The ${gameType} game` });

describe("arcade machines", () => {
  it("every machine's pictures and clips exist", () => {
    for (const c of CABINETS) {
      if (c.art) assert.ok(existsSync(`public/arcade/${c.art}.webp`), c.art);
      if (c.attract) for (const e of ["webp", "webm", "mp4"]) assert.ok(existsSync(`public/arcade/${c.attract}.${e}`), `${c.attract}.${e}`);
    }
  });
  it("leaves out the old Space Chase, and games this client doesn't have", () => {
    const row = machines([game("spacechase"), game("tictactoe"), game("spacechase2")]);
    assert.deepEqual(row.map((c) => c.gameType), ["spacechase2", "tictactoe"]);
  });
  it("a game nobody painted a cabinet for still gets a machine", () => {
    assert.deepEqual(machines([game("chess")]), [{ gameType: "chess", name: "The chess game", players: "" }]);
  });
  it("the row is a loop: the last machine is next to the first", () => {
    assert.equal(offset(7, 0, 8), -1);
    assert.equal(offset(0, 7, 8), 1);
    assert.equal(offset(3, 19, 8), 0);
    assert.equal(offset(2, -6, 8), 0);
    assert.equal(offset(1, 0.5, 8), 0.5);
  });
  it("the machine in the middle is biggest and brightest, and both sides match", () => {
    const [mid, side, far] = [place(0, 0.9), place(1, 0.9), place(2, 0.9)];
    assert.deepEqual(mid, { x: 0, y: 0, scale: 1, light: 1 });
    assert.ok(side.scale < mid.scale && side.light < mid.light && far.light < side.light && far.x > side.x);
    assert.equal(place(-1, 0.9).x, -side.x);
  });
  it("splits long names into even lines that fit the name board", () => {
    assert.deepEqual(marquee("The Perfect Palace").lines, ["The Perfect", "Palace"]);
    assert.deepEqual(marquee("Catan").lines, ["Catan"]);
    for (const c of CABINETS) {
      const m = marquee(c.name);
      assert.ok(Math.max(...m.lines.map((l) => l.length)) * m.size <= 140.01, c.name);
    }
  });
  it("cleans up a typed or pasted code", () => {
    assert.equal(cleanCode(" kx-rt9 "), "KXRT");
    assert.equal(cleanCode("abcdef"), "ABCD");
  });
});
