import assert from "node:assert/strict";
import { attackBases, attackChoices, attackExtras, coinsOf, stalls, suggestSale, supportsIn } from "../src/games/waterfight/turn.js";

const hand = (...kinds: string[]) => kinds.map((kind, i) => ({ id: i + 1, kind }));
const at = { opponents: 3, suddenDeath: false, sureHit: false };
const three = [{ seat: 1, name: "Ana" }, { seat: 2, name: "Ben" }, { seat: 4, name: "Cy" }];
const four = [...three, { seat: 3, name: "Di" }];

describe("water fight turn: shopping", () => {
  it("sells Treasure first, then Balloons, and the Wild last", () => {
    const h = hand("wild", "balloon", "treasure", "miss", "balloon", "treasure");
    assert.equal(coinsOf(h), 11);
    assert.deepEqual(suggestSale(h, 4), [3, 6]);
    assert.deepEqual(suggestSale(h, 5), [3, 6, 2]);
    assert.deepEqual(suggestSale(h, 8), [3, 6, 2, 5, 1]);
    assert.equal(suggestSale(h, 12), null);
  });

  it("sorts the shelf into its stalls", () => {
    const s = stalls(hand("mega", "umbrella", "sabotage", "towel"));
    assert.deepEqual(s.map((x) => [x.id, x.cards.map((c) => c.kind)]), [["defense", ["umbrella", "towel"]], ["mischief", ["sabotage"]], ["attack", ["mega"]]]);
  });
});

describe("water fight turn: attacking", () => {
  it("offers only cards that attack, and only add-ons that would do something", () => {
    const h = hand("balloon", "giant", "miss", "soaker", "launcher", "triplesplash", "splashzone");
    assert.deepEqual(attackBases(h), ["balloon", "giant"]);
    assert.deepEqual(attackExtras(h, "balloon", at), ["soaker", "launcher", "triplesplash", "splashzone"]);
    assert.deepEqual(attackExtras(h, "giant", at), ["soaker", "triplesplash", "splashzone"], "big attacks never miss");
    assert.deepEqual(attackExtras(h, "balloon", { ...at, sureHit: true }), ["soaker", "triplesplash", "splashzone"]);
    assert.deepEqual(attackExtras(h, "balloon", { ...at, suddenDeath: true }), ["soaker", "launcher"]);
    assert.deepEqual(attackExtras(h, "balloon", { ...at, opponents: 1 }), ["soaker", "launcher"]);
    assert.deepEqual(attackExtras(h, "flashflood", at), []);
  });

  it("builds the move for each way to aim", () => {
    assert.deepEqual(attackChoices("balloon", new Set(["launcher", "soaker"]), three)[1], {
      label: "Ben",
      move: { kind: "THROW", target: 2, soaker: true, launcher: true },
    });
    assert.deepEqual(attackChoices("mega", new Set(["splashzone"]), three), [
      { label: "Everyone", move: { kind: "PLAY_BIG", big: "mega", target: 1, spread: { modifier: "splashzone", extraTargets: [] } } },
    ]);
    assert.deepEqual(attackChoices("flashflood", new Set(), three), [{ label: "Everyone", move: { kind: "FLASH_FLOOD" } }]);
  });

  it("Triple Splash lets you choose who to leave out when there are 4 opponents", () => {
    assert.equal(attackChoices("balloon", new Set(["triplesplash"]), three).length, 1);
    const c = attackChoices("balloon", new Set(["triplesplash"]), four);
    assert.deepEqual(c.map((x) => x.label), ["Everyone but Ana", "Everyone but Ben", "Everyone but Cy", "Everyone but Di"]);
    assert.deepEqual(c[1]!.move, { kind: "THROW", target: 1, spread: { modifier: "triplesplash", extraTargets: [4, 3] } });
  });

  it("lists each Support card once", () => {
    assert.deepEqual(supportsIn(hand("goggles", "needle", "goggles", "balloon")), ["needle", "goggles"]);
  });
});
