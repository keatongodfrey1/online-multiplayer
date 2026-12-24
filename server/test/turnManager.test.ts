import assert from "node:assert";
import type { Room } from "colyseus";
import { TurnManager } from "../src/framework/TurnManager.js";

/** A clock moved by hand, with the two parts of room.clock that TurnManager uses. */
function fakeRoom() {
  let pending: { at: number; run: () => void } | undefined;
  const clock = {
    currentTime: 0,
    setTimeout(run: () => void, ms: number) {
      const mine = { at: clock.currentTime + ms, run };
      pending = mine;
      return { clear: () => void (pending === mine && (pending = undefined)) };
    },
  };
  const pass = (ms: number) => {
    clock.currentTime += ms;
    if (pending && pending.at <= clock.currentTime) {
      const due = pending;
      pending = undefined;
      due.run();
    }
  };
  return { room: { clock } as unknown as Room, pass };
}

describe("TurnManager clock", () => {
  it("keeps only the time that was left, however often it is paused", () => {
    const { room, pass } = fakeRoom();
    const seen: string[] = [];
    const turns = new TurnManager(room, { turnSeconds: 60, onTurnChange: (id) => seen.push(id) });
    turns.start(["ann", "ben"]);
    pass(40_000);
    for (let i = 0; i < 3; i++) {
      turns.pause();
      pass(5_000); // away: doesn't count
      turns.resume();
      pass(1_000);
    }
    assert.deepStrictEqual(seen, ["ann"], "43 s used");
    pass(16_900);
    assert.deepStrictEqual(seen, ["ann"], "59.9 s used");
    pass(200);
    assert.deepStrictEqual(seen, ["ann", "ben"], "60 s used");
  });
});
