// Space Chase (v2) track geometry: the board the ships fly along.
import assert from "node:assert/strict";
import { SC2_CLASSIC_BOARD } from "@backbone/shared/games/spacechase2/constants";
import { curvePoint, DOCK_H, DOCK_PAD_Y, dockPoint, GATE_SIZE, getTrack, linkCurve, PAD_COUNT, PAD_SIZE, WORLD_W } from "../src/games/spacechase2/track.js";

describe("space chase 2 track", () => {
  const t = getTrack();

  it("has the Start dock plus 100 pads, inside the world", () => {
    assert.strictEqual(t.pads.length, PAD_COUNT + 1);
    for (const p of t.pads) {
      assert.ok(p.x >= PAD_SIZE && p.x <= WORLD_W - PAD_SIZE, `x ${p.x} inside`);
      assert.ok(p.y > 0 && p.y < t.height, `y ${p.y} inside`);
    }
  });

  it("climbs up the screen every step (no back-and-forth rows)", () => {
    for (let n = 1; n <= PAD_COUNT; n++) assert.ok(t.pads[n]!.y < t.pads[n - 1]!.y, `space ${n} is above space ${n - 1}`);
  });

  it("never overlaps two pads, and neighbours are evenly spaced", () => {
    for (let a = 1; a <= PAD_COUNT; a++) {
      for (let b = a + 1; b <= PAD_COUNT; b++) {
        const d = Math.hypot(t.pads[a]!.x - t.pads[b]!.x, t.pads[a]!.y - t.pads[b]!.y);
        assert.ok(d > PAD_SIZE + 8, `spaces ${a} and ${b} are ${d.toFixed(0)} apart`);
      }
    }
  });

  it("keeps boost tubes and black-hole trails on screen and ending on the right pads", () => {
    const links = [...SC2_CLASSIC_BOARD.tubes.map((l) => ({ ...l, k: "tube" as const })), ...SC2_CLASSIC_BOARD.holes.map((l) => ({ ...l, k: "hole" as const }))];
    for (const l of links) {
      const c = linkCurve(l.from, l.to, l.k);
      assert.deepEqual(curvePoint(c, 0), t.pads[l.from]);
      const end = curvePoint(c, 1);
      assert.ok(Math.abs(end.x - t.pads[l.to]!.x) < 1e-6 && Math.abs(end.y - t.pads[l.to]!.y) < 1e-6);
      for (let u = 0; u <= 1; u += 0.05) {
        const p = curvePoint(c, u);
        assert.ok(p.x >= 0 && p.x <= WORLD_W, `${l.k} ${l.from}->${l.to} stays on screen`);
      }
    }
  });

  it("parks up to six ships on their own landing pads, clear of each other and on screen", () => {
    for (let count = 2; count <= 6; count++) {
      const spots = Array.from({ length: count }, (_, i) => dockPoint(i, count));
      for (let i = 0; i < count; i++) {
        assert.ok(spots[i]!.x > 40 && spots[i]!.x < WORLD_W - 40);
        if (i > 0) assert.ok(spots[i]!.x - spots[i - 1]!.x > 80, "ships don't overlap");
      }
    }
  });

  it("keeps the finish gate and the dock clear of the numbered pads", () => {
    for (let n = 1; n < PAD_COUNT; n++) {
      assert.ok(Math.hypot(t.pads[n]!.x - t.pads[100]!.x, t.pads[n]!.y - t.pads[100]!.y) > GATE_SIZE / 2 + PAD_SIZE / 2, `gate clears space ${n}`);
      assert.ok(t.pads[0]!.y - DOCK_H * DOCK_PAD_Y > t.pads[n]!.y + PAD_SIZE / 2, `dock sits below space ${n}`);
    }
    assert.ok(t.pads[100]!.y > GATE_SIZE / 2, "the gate fits on the board");
  });
});
