// Space Chase (v2): the words of "may they have this ship?".
import assert from "node:assert/strict";
import { seatQuestion } from "../src/games/spacechase2/seatAsk.js";

const ships = [
  { index: 1, nickname: "Ben" },
  { index: 3, nickname: "Cy" },
];

describe("space chase 2 seat question", () => {
  it("knows a returning pilot from a newcomer, and offers a choice only when there is one", () => {
    assert.deepEqual(seatQuestion({ id: 1, nickname: "Ben" }), { text: "Ben is back on another device and wants their ship.", ships: [] });
    assert.deepEqual(seatQuestion({ id: 1, nickname: "cy", seats: ships }), { text: "cy is back and wants their ship.", ships: [ships[1]] });
    assert.deepEqual(seatQuestion({ id: 1, nickname: "Zoe", seats: [ships[0]!] }), { text: "Zoe wants to fly Ben's empty ship.", ships: [ships[0]] });
    assert.deepEqual(seatQuestion({ id: 1, nickname: "Zoe", seats: ships }), { text: "Zoe wants to fly. Which empty ship?", ships });
  });
});
