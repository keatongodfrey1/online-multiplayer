import assert from "node:assert/strict";
import { MahjonggEngine as M, type MahjonggState } from "@backbone/shared";
import { adviceFrom, question } from "../../client/src/games/mahjongg/coach.js";
import { controlsFor, lineFor, passFrom, passTo } from "../../client/src/games/mahjongg/controls.js";
import { pair } from "../../client/src/games/mahjongg/dice.js";
import { type Plan, plan } from "../../client/src/games/mahjongg/layout.js";
import { neededFrom, tableLine } from "../../client/src/games/mahjongg/words.js";
import { after, keepsLive, type Picture, pictureOf, seenTiles, settled } from "../../client/src/games/mahjongg/picture.js";
import { parsePrefs } from "../../client/src/games/mahjongg/prefs.js";
import { whoPays } from "../../client/src/games/mahjongg/scene.js";
import { seatQuestion } from "../../client/src/games/mahjongg/seatAsk.js";
import { inOrder } from "../../client/src/games/mahjongg/tiles.js";
import { stacks } from "../../client/src/games/mahjongg/walls.js";

const NAMES = ["Ann", "Junie", "Mae", "Otis"];
/** The few fields of the synced state that the picture reads. */
function stateOf(s: M.GameState): MahjonggState {
  const waiting = M.waitingFor(s);
  return {
    dice: s.dice, result: s.result ? JSON.stringify(s.result) : "",
    seats: s.seats.map((_, i) => ({ sessionId: `p${i}`, choosing: waiting.includes(i) && s.phase !== "TURN" && s.phase !== "CALL" })),
    players: new Map(NAMES.map((_, i) => [`p${i}`, { connected: true, isBot: i > 0, emblem: 34 }])),
  } as unknown as MahjonggState;
}
const see = (s: M.GameState, me: M.Seat) => pictureOf(stateOf(s), M.viewOf(s, me));

/** A whole match by computers; `each` gets the state after every change, and its events. */
function match(seed: number, options: Partial<M.GameOptions>, each: (s: M.GameState, events: M.GameEvent[]) => void): void {
  let s = M.createGame(NAMES, seed, { cardId: M.STARTER_CARD, hands: 2, safetyNet: true, ...options });
  each(s, s.events);
  for (let i = 0; i < 5000 && s.phase !== "MATCH_OVER"; i++) {
    if (M.canSettle(s)) s = M.settle(s);
    else {
      const seat = M.waitingFor(s)[0]!;
      const r = M.act(s, seat, M.botAction(s, seat, "medium"));
      assert.ok(r.ok);
      s = r.state;
    }
    each(s, s.events);
  }
  assert.equal(s.phase, "MATCH_OVER");
}

describe("mah jongg, the table on the screen", () => {
  it("shows the same as the state after playing the events one by one", () => {
    for (const me of [0, 2]) {
      let shown: Picture | null = null;
      match(11 + me, {}, (s, events) => {
        const end = see(s, me);
        shown ??= end;
        for (const e of events) {
          if (shown.live && !keepsLive(shown, e)) shown = settled(shown);
          shown = after(shown, e, end);
        }
        if (shown.live && !end.live) shown = settled(shown);
        const pub = (p: Picture) => ({ wall: p.wall, live: p.live, discards: p.discards, seats: p.seats.map((x) => [x.count, x.exposures]), mine: inOrder(p.drawn === null ? p.rack : [...p.rack, p.drawn]) });
        assert.deepEqual(pub(shown), pub(end), JSON.stringify(events));
        shown = end;
      });
    }
  });

  it("always leaves whoever is asked something to do, and nobody else", () => {
    for (const safetyNet of [true, false])
      match(5, { safetyNet, cardId: M.FULL_CARD, hands: 1 }, (s) => {
        for (const seat of [0, 1, 2, 3]) {
          const view = M.viewOf(s, seat);
          const c = controlsFor(view, { picked: [], calls: safetyNet ? M.callOptions(view) : [], win: safetyNet && !M.whyNot(view, { type: "MAHJONGG" }), choosing: M.waitingFor(s), tookBack: false, paused: false });
          if (view.phase === "HAND_OVER" || view.phase === "MATCH_OVER") continue;
          assert.equal(c.mine, view.asked && !view.seats[seat]!.dead, view.phase);
          if (c.mine) assert.ok(c.buttons.length, view.phase);
          assert.ok(c.hint || view.phase === "CALL");
          assert.ok(c.buttons.length <= 4);
        }
      });
  });

  it("the coach asks in lines that fit on a phone, and its advice is always allowed", () => {
    let asked = 0;
    match(23, { hands: 1 }, (s) => {
      for (const seat of M.waitingFor(s)) {
        const view = M.viewOf(s, seat);
        const win = !M.whyNot(view, { type: "MAHJONGG" });
        const ask = question(view, win);
        if (!ask) continue;
        asked++;
        assert.ok(ask.length <= 100, `${ask.length}: ${ask}`);
        const help = M.help(view);
        const a = adviceFrom(view, help, win);
        assert.ok(a?.show, view.phase);
        assert.ok(a.why);
        if (help?.suggestion) assert.equal(M.whyNot(view, help.suggestion.action), null);
      }
    });
    assert.ok(asked > 20);
  });

  it("passes go to the right person and come from the right one", () => {
    assert.deepEqual([0, 1, 2, 3, 4, 5].map((step) => passTo(0, step)), [1, 2, 3, 3, 2, 1]);
    assert.deepEqual([0, 1, 2, 3, 4, 5].map((step) => passFrom(0, step)), [3, 2, 1, 1, 2, 3]);
    for (let step = 0; step < 6; step++) for (let me = 0; me < 4; me++) assert.equal(passFrom(passTo(me, step), step), me);
  });

  it("the walls hold exactly the tiles that are left", () => {
    for (const left of [152, 99, 98, 37, 1, 0]) {
      const w = stacks(left, 2, [3, 5]);
      assert.deepEqual(w.map((x) => x.length), [19, 19, 19, 19]);
      assert.equal(w.flat().reduce((n, x) => n + x.h, 0), left);
      assert.equal(w.flat().filter((x) => x.next).length, left ? 1 : 0);
    }
  });

  it("everything has its own place on every kind of screen", () => {
    const sizes: [number, number][] = [[360, 560], [375, 667], [390, 664], [430, 932], [667, 375], [844, 390], [932, 430], [744, 1133], [768, 1024], [1024, 768], [1133, 744], [1180, 620], [1180, 820], [1440, 900], [1920, 1080]];
    for (const [W, H] of sizes) {
      const p: Plan = plan(W, H);
      const say = `${W}x${H}`;
      const [, fy, , fh] = p.floor;
      assert.ok(p.w >= (W < 400 || H < 400 ? 42 : 44), `${say}: tiles ${p.w}`);
      assert.ok(fy > p.far && fh > 90, `${say}: used tiles`);
      assert.ok(fy + fh <= p.note[1] + 1, `${say}: note`);
      assert.ok(p.note[1] + p.note[3] <= p.rack[1], `${say}: rack`);
      assert.ok(p.rack[1] + p.w * 1.25 <= H, `${say}: rack on the screen`);
    }
  });

  it("two dice always make the total that was rolled", () => {
    for (let total = 2; total <= 12; total++)
      for (let seat = 0; seat < 4; seat++) {
        const [a, b] = pair(total, seat);
        assert.equal(a + b, total);
        assert.ok(a >= 1 && a <= 6 && b >= 1 && b <= 6, `${total}`);
      }
  });

  it("counts what everybody can see, but not the tile still being decided", () => {
    match(3, { hands: 1 }, (s) => {
      const p = see(s, 0);
      if (!p.live) return;
      assert.equal(seenTiles({ ...p, live: null })[p.live.tile]! - seenTiles(p)[p.live.tile]!, 1);
    });
  });

  it("says who pays, and why something happened", () => {
    const win = { seat: 1, from: 0, byExchange: false } as M.Win;
    assert.equal(whoPays({ kind: "WIN", win, alive: -1, mistakeBy: -1, paid: [-50, 100, -25, -25] }, NAMES, 0), "You put down the last tile and pay 50. Mae and Otis pay 25 each.");
    assert.equal(whoPays({ kind: "WIN", win: { ...win, from: -1 }, alive: -1, mistakeBy: -1, paid: [-50, 150, -50, -50] }, NAMES, 1), "The last tile came from the wall, so everyone pays double. Ann, Mae and Otis pay 50 each.");
    const name = (s: number) => NAMES[s]!;
    assert.match(lineFor({ type: "VOTED", again: false, stoppedBy: [0, 2] }, name, 0), /^You and Mae stopped/);
    assert.equal(lineFor({ type: "DREW", seat: 1 }, name, 0), "");
  });

  it("reads what a device remembers without trusting it", () => {
    assert.equal(parsePrefs("not json").coach, "guide");
    assert.deepEqual(parsePrefs('{"words":false,"emblem":5,"floor":"up","told":[1,"dots"]}'), { words: false, coach: "guide", floor: "auto", calm: false, emblem: null, told: ["dots"] });
  });

  it("the lobby says what will be played and who is still to come", () => {
    assert.equal(tableLine({ cardId: "first-light", safetyNet: true, hands: 1, clock: "none" }), "The First Light Card, learning table, one hand, no clock");
    assert.equal(tableLine({ cardId: "lantern", safetyNet: false, hands: 16, clock: "quick" }), "The Lantern Card, official rules, sixteen hands, a quick clock");
    assert.deepEqual(neededFrom("Resuming a saved game (turn 2). Players needed: Ann, Ben"), ["Ann", "Ben"]);
    assert.deepEqual(neededFrom(""), []);
  });

  it("asks for the right chair", () => {
    const seats = [{ index: 1, nickname: "Ben" }, { index: 2, nickname: "Cal" }];
    assert.deepEqual(seatQuestion({ id: 1, nickname: "ben", seats }).seats, [seats[0]]);
    assert.equal(seatQuestion({ id: 1, nickname: "Zoe", seats: [seats[1]!] }).text, "Zoe would like to take Cal's empty chair.");
  });
});
