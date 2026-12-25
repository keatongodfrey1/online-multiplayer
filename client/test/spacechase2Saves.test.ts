// Space Chase (v2): the race kept on the host's device when it is paused.
import assert from "node:assert/strict";
import { ServerMsg } from "@backbone/shared/protocol";

const store = new Map<string, string>();
let full = false;
(globalThis as any).localStorage = {
  getItem: (k: string) => store.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (full) throw new Error("QuotaExceededError");
    store.set(k, v);
  },
  removeItem: (k: string) => store.delete(k),
};
const S = await import("../src/games/spacechase2/saves.js");
const { loadSaveSlots } = await import("../src/framework/saveSlots.js");

const save = (round: number) => ({ seats: [{ nickname: "Ava" }, { nickname: "Ben" }], engine: { round } });
function room(code = "ABCD") {
  let answer = (_: unknown) => {};
  const r: any = {
    roomId: code,
    sessionId: "s1",
    state: { players: new Map([["s1", { nickname: "Ava" }]]) },
    onMessage: (type: string, cb: (m: unknown) => void) => void (type === ServerMsg.SAVE_DATA && (answer = cb)),
    send: () => {},
  };
  return { r, answer: (m: unknown) => answer(m) };
}

describe("space chase 2 saves on this device", () => {
  beforeEach(() => {
    store.clear();
    full = false;
  });

  it("keeps one paused race, replaced each time, apart from races saved by hand", () => {
    const { r, answer } = room();
    const got: string[] = [];
    S.hookSaves(r, (kind, ok) => got.push(`${kind} ${ok}`));
    S.askForSave(r, "hand");
    S.askForSave(r, "paused");
    answer(save(2)); // answered in the order asked
    answer(save(3));
    S.askForSave(r, "paused");
    answer(save(9));
    assert.deepEqual(got, ["hand true", "paused true", "paused true"]);
    assert.equal(loadSaveSlots("spacechase2-saves").length, 1);
    assert.match(loadSaveSlots("spacechase2-saves")[0]!.label, /turn 2/);
    const kept = S.loadPausedRace()!;
    assert.deepEqual([kept.code, kept.host, kept.label], ["ABCD", "Ava", "Ava, Ben — turn 9"]);
  });

  it("says so when the device can't keep it", () => {
    const { r, answer } = room();
    const got: string[] = [];
    S.hookSaves(r, (kind, ok) => got.push(`${kind} ${ok}`));
    full = true;
    S.askForSave(r, "paused");
    answer(save(2));
    S.askForSave(r, "hand");
    answer(save(2));
    assert.deepEqual(got, ["paused false", "hand false"]);
  });

  it("a rematch's new screen hears about saves too", () => {
    const { r, answer } = room();
    const got: string[] = [];
    S.hookSaves(r, () => got.push("old"));
    S.hookSaves(r, () => got.push("new"));
    S.askForSave(r, "hand");
    answer(save(1));
    assert.deepEqual(got, ["new"]);
  });

  it("is cleared only by its own race, and follows it to a new room", () => {
    const { r, answer } = room();
    S.hookSaves(r, () => {});
    S.askForSave(r, "paused");
    answer(save(4));
    S.clearPausedRace("WXYZ");
    assert.ok(S.loadPausedRace(), "another race finishing leaves it alone");
    S.movePausedRace("EFGH");
    S.clearPausedRace("ABCD");
    assert.equal(S.loadPausedRace()!.code, "EFGH");
    S.clearPausedRace("EFGH");
    assert.equal(S.loadPausedRace(), null);
  });
});
