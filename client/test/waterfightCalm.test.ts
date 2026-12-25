import assert from "node:assert/strict";
import { beatsOf, pagedAfter, showMs } from "@backbone/shared/games/waterfight/show";
import { wantsCalm } from "../src/games/waterfight/motion.js";
import { Tuner } from "../src/games/waterfight/tuner.js";
import { TurnCall } from "../src/games/waterfight/turnCall.js";
import { attackChoices } from "../src/games/waterfight/turn.js";

type Events = Parameters<typeof beatsOf>[0];
const e = (kind: string, seat: number, amount = 0, detailKind = ""): Events[number] => ({ kind, seat, target: -1, amount, text: "", detailKind });

describe("water fight, calmer", () => {
  it("shows one comic page for a whole Flash Flood, even when somebody is soaked by it", () => {
    let paged = false;
    const moves: Events[] = [[e("attack", 0)], [e("damage", 1, 2)], [e("damage", 2, 2)], [e("soak", 3)], [e("damage", 4, 2), e("turn", 1)]];
    const beats = moves.map((events) => {
      const b = beatsOf(events, { attack: "flashflood", paged });
      paged = pagedAfter(b, paged);
      return b;
    });
    assert.equal(beats.flat().filter((b) => b.big).length, 1);
    assert.ok(beats.flat().find((b) => b.kind === "hit")!.big, "the first hit has the page");
    assert.ok(showMs(beats.flat()) < 11_000);
    assert.equal(paged, false, "the next turn starts fresh");
    assert.ok(beatsOf([e("attack", 1, 0, "giant"), e("damage", 2, 2)], { paged: true })[1]!.big, "and so does the next attack");
    const storm = beatsOf([e("event", 0, 0, "tidalwave"), e("soak", 1), e("soak", 2)]);
    assert.deepEqual(storm.map((b) => b.big), [false, true, false]);
  });

  it("follows the device's reduced motion setting until the player chooses", () => {
    assert.equal(wantsCalm(null, true), true);
    assert.equal(wantsCalm(null, false), false);
    assert.equal(wantsCalm("0", true), false);
    assert.equal(wantsCalm("1", false), true);
  });

  it("takes 30 pictures a second as normal, and gets sharp again after a slow spell", () => {
    const run = (t: Tuner, sec: number, each: number): void => {
      for (let i = 0; i < sec / each; i++) t.took(each);
    };
    const steady = new Tuner();
    run(steady, 60, 1 / 30);
    assert.equal(steady.quality, 1);
    const t = new Tuner();
    run(t, 6, 0.08);
    assert.ok(t.quality < 0.7, `slow: ${t.quality}`);
    run(t, 60, 1 / 30);
    assert.equal(t.quality, 1);
  });

  it("doesn't flip back and forth on a device that only copes with the smaller picture", () => {
    const t = new Tuner();
    let changes = 0;
    for (let sec = 0; sec < 300; ) {
      const each = t.quality > 0.9 ? 0.07 : 1 / 40;
      if (t.took(each)) changes++;
      sec += each;
    }
    assert.ok(changes < 14, `${changes} changes in 5 minutes`);
  });

  it("chimes once for each question and names the tab while one is waiting", () => {
    let chimes = 0;
    const tab = { title: "Game Night" };
    const call = new TurnCall(() => chimes++, tab);
    assert.equal(call.see(""), false);
    assert.equal(call.see("4:MOVE"), true);
    assert.equal(call.see("4:MOVE"), false, "the same question again");
    assert.deepEqual([chimes, tab.title], [1, "Your turn!"]);
    call.see("4:DEFEND");
    call.see("");
    assert.deepEqual([chimes, tab.title], [2, "Game Night"]);
    call.see("9:MOVE");
    call.stop();
    assert.equal(tab.title, "Game Night", "and never leaves its title behind");
  });

  it("Triple Splash with four opponents has one choice for each player to skip", () => {
    const four = [1, 2, 3, 4].map((seat) => ({ seat, name: `P${seat}` }));
    const choices = attackChoices("balloon", new Set(["triplesplash"]), four);
    choices.forEach((c, i) => assert.ok(!JSON.stringify(c.move).includes(`${i + 1},`) && (c.move as { target: number }).target !== i + 1, c.label));
    assert.equal(choices.length, 4);
  });
});
