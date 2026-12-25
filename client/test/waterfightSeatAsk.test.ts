import assert from "node:assert/strict";
import { seatQuestion } from "../src/games/waterfight/seatAsk.js";

describe("water fight, letting somebody in", () => {
  it("asks for the right seat", () => {
    const [ben, cal] = [{ index: 1, nickname: "Ben" }, { index: 2, nickname: "Cal" }];
    assert.deepEqual(seatQuestion({ id: 1, nickname: "Ben" }), { text: "Ben is back on another device and wants their seat.", seats: [] });
    assert.deepEqual(seatQuestion({ id: 1, nickname: "ben", seats: [cal, ben] }).seats, [ben], "their own seat, whatever the capitals");
    assert.equal(seatQuestion({ id: 1, nickname: "Zoe", seats: [cal] }).text, "Zoe wants Cal's empty seat.");
    assert.deepEqual(seatQuestion({ id: 1, nickname: "Zoe", seats: [ben, cal] }).seats, [ben, cal], "the host picks");
  });
});
