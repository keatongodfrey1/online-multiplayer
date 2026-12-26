import assert from "node:assert/strict";
import { MahjonggEngine as M, type MahjonggState } from "@backbone/shared";
import { aimed } from "../../client/src/games/mahjongg/aim.js";
import { adviceFrom, goalIn, question } from "../../client/src/games/mahjongg/coach.js";
import { CardPaper, pinsHtml } from "../../client/src/games/mahjongg/cardPaper.js";
import { fits, FILTERS, folds, printedGroup, readHand, tilesIn } from "../../client/src/games/mahjongg/cardText.js";
import { fitting, LeaguePaper, leaguePins, lookAt } from "../../client/src/games/mahjongg/league.js";
import { controlsFor, lineFor, passFrom, passTo } from "../../client/src/games/mahjongg/controls.js";
import { pair } from "../../client/src/games/mahjongg/dice.js";
import { type Plan, plan } from "../../client/src/games/mahjongg/layout.js";
import { neededFrom, tableLine } from "../../client/src/games/mahjongg/words.js";
import { after, keepsLive, type Picture, pictureOf, seenTiles, settled } from "../../client/src/games/mahjongg/picture.js";
import { parsePrefs, setPin } from "../../client/src/games/mahjongg/prefs.js";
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
          const c = controlsFor(view, { picked: [], calls: safetyNet ? M.callOptions(view) : [], win: safetyNet && !M.whyNot(view, { type: "MAHJONGG" }), choosing: M.waitingFor(s), tookBack: false, uncalled: false, paused: false });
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
        const ask = question(view, win, goalIn(view));
        if (!ask) continue;
        asked++;
        assert.ok(ask.length <= 100, `${ask.length}: ${ask}`);
        const help = M.help(view);
        const a = adviceFrom(view, help, win, M.callOptions(view));
        assert.ok(a?.show, view.phase);
        assert.ok(a.why);
        if (help?.suggestion) {
          assert.equal(M.whyNot(view, help.suggestion.action), null);
          assert.equal(M.whyNot(view, win ? help.suggestion.action : aimed(view, help.suggestion).action), null);
        }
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
    assert.deepEqual(parsePrefs('{"words":false,"emblem":5,"floor":"up","told":[1,"dots"]}'), { words: false, coach: "guide", floor: "auto", calm: false, emblem: null, told: ["dots"], off: [], pins: {}, done: [] });
  });

  it("keeps at most two pins a card, and only real layers", () => {
    const p = parsePrefs('{"off":["names","x"],"pins":{"lantern":["a","b","c"],"first-light":"no"}}');
    assert.deepEqual([p.off, p.pins], [["names"], { lantern: ["a", "b"] }]);
  });

  it("reads every line of both cards truthfully", () => {
    for (const card of M.CARDS)
      for (const h of card.hands) {
        const all = readHand(h);
        const say = (about: string) => all.filter((r) => r.about === about).map((r) => r.text).join(" ");
        const why = `${h.name}: ${JSON.stringify(all)}`;
        // How many suits: count them in every way the hand can be made.
        const suits = Math.max(...h.ways.map((w) => Object.keys(w.suits).length));
        const numbered = h.ways[0]!.groups.some((g) => g.tile < 27);
        if (!numbered) assert.equal(say("suits"), "", why);
        else assert.match(say("suits") || "none", { 0: /none/, 1: /one suit/, 2: /^Two different/, 3: /^Three different/ }[suits]!, why);
        // Do the numbers slide?
        const numbers = (w: M.Way) => w.groups.flatMap((g) => (M.tileInfo(g.tile).type === "number" ? [(g.tile % 9) + 1] : [])).join();
        const kinds = new Set(h.ways.map(numbers));
        const exact = /exact numbers/.test(say("numbers"));
        if (numbers(h.ways[0]!)) assert.equal(exact, kinds.size === 1, why);
        if (/may as well be/.test(say("numbers"))) {
          const other = say("numbers").match(/be ([\d, ]+)\./)![1]!.split(", ").map(Number);
          assert.ok(other.at(-1)! <= 9, why);
          assert.ok(h.ways.some((w) => other.every((n) => numbers(w).includes(String(n)))), why);
        }
        // "It belongs to the numbers with the same line": then every dragon there matches a suit in the hand.
        if (/belongs to the numbers/.test(say("dragons"))) assert.ok(h.ways.every((w) => w.groups.some((g) => M.DRAGONS.includes(g.tile) && w.groups.some((o) => o.tile < 27 && M.dragonOf(M.SUITS[Math.floor(o.tile / 9)]!) === g.tile))), why);
        if (/another suit's dragon/.test(say("dragons"))) assert.ok(h.ways.every((w) => w.groups.every((g) => !M.DRAGONS.includes(g.tile) || !w.groups.some((o) => o.tile < 27 && M.dragonOf(M.SUITS[Math.floor(o.tile / 9)]!) === g.tile))), why);
        if (/either of the two dragons/.test(say("dragons")))
          assert.ok(h.ways.every((w) => { const d = w.groups.filter((g) => M.DRAGONS.includes(g.tile)).map((g) => w.groups.some((o) => o.tile < 27 && M.dragonOf(M.SUITS[Math.floor(o.tile / 9)]!) === g.tile)); return d.length === 2 && d.includes(true) && d.includes(false); }), why);
        // Five of a tile there aren't five of.
        const most = Math.max(...h.ways[0]!.groups.map((g) => g.count - M.copies(g.tile)));
        assert.equal(/at least one joker/.test(say("jokers")), most === 1, why);
        assert.equal(/at least two jokers/.test(say("jokers")), most === 2, why);
        // Jokers: exactly the groups under three are named.
        const small = h.printed[0]!.map(printedGroup).filter((g) => !/^(.)\1{2,}$/.test(g));
        if (h.noJokers) assert.match(say("jokers"), /can't help/, why);
        else for (const g of small) assert.ok(say("jokers").includes(g), why);
        assert.equal(h.groups.every((g) => g.count < 3), h.noJokers, why);
        assert.match(say("calling"), h.concealed ? /^C / : /^X /, why);
        assert.match(say("points"), new RegExp(`^${h.points} points`));
      }
  });

  it("never shows anything of a secret card, even if the browser had it", () => {
    const secret = M.buildCard({ id: "made-up", name: "Made-up", about: "", sections: [{ id: "p", name: "Part One", about: "", hands: [{ id: "h", name: "Hidden Name", groups: "4:F 4:1a 4:2a 2:3a", points: 35, tip: "A hidden tip" }] }] }, true);
    M.addSecretCard(secret);
    try {
      const s = M.createGame(NAMES, 3, { cardId: "made-up", hands: 1, safetyNet: true });
      const view = M.viewOf(s, 0);
      for (const [page, open] of [["near", ""], ["whole", ""], ["whole", "h"]] as const) {
        const paper = new CardPaper(() => ({ cardId: "made-up", view, helped: true }));
        paper.press("cardpage", page);
        if (open) paper.press("line", open);
        assert.equal(paper.html(), "<h2>The card</h2><p>This table plays with a card you hold in your own hand.</p>");
      }
      setPin("made-up", "h");
      assert.equal(pinsHtml("made-up", view, true, { x: 0, y: 0, w: 100 }), "");
    } finally {
      M.removeSecretCards();
    }
  });

  it("a League table gives directions and never a line, a note, points or a tile you don't hold", () => {
    const groups = "4:F 3:na 4:n+1b 3:n+2c";
    M.addSecretCard(M.buildCard({ id: "made-up", name: "Made-up", about: "", sections: [{ id: "p", name: "Rows", about: "", hands: ["4:na 3:n+1a 3:n+1b 4:n+2b", groups, "4:na 4:nb 3:nc 3:F"].map((g, i) => ({ id: `h${i}`, name: "", groups: g, points: 35 + i, tip: "" })) }] }, true));
    try {
      let steps = 0;
      match(17, { cardId: "made-up", hands: 1 }, (s) => {
        if (s.phase === "HAND_OVER" || s.phase === "MATCH_OVER" || s.discards.length % 6) return;
        const view = M.viewOf(s, 0);
        const help = JSON.parse(JSON.stringify(M.help(view))) as M.Help; // as it arrives from the server
        if (!help?.hands.length) return;
        const paper = new LeaguePaper(() => ({ view, help, helped: true, name: "Made-up 2030", cardId: "made-up" }));
        const mine = new Set(view.rack.map(M.tileName));
        for (let step = 0; step < 4; step++) {
          steps++;
          if (step === 3) {
            paper.press("keepit", "0");
            paper.press("checkit", "");
          }
          const html = paper.html();
          const text = html.replace(/<p class="also">.*$/, "").replace(/<[^>]*aria-label="([^"]*)"[^>]*>/g, " $1 ").replace(/<[^>]+>/g, " ");
          for (let t = 0; t < M.KINDS; t++) {
            const name = M.tileName(t);
            // "1 dot" also stands in "11 dot"s of no kind; whole names only.
            if (!mine.has(name)) assert.ok(!new RegExp(`(^|[^0-9a-z])${name}([^a-z]|$)`).test(text), `${name} in: ${text}`);
          }
          for (const secret of ["35", "36", "37", "4:F", "n+1", "111", "222", "FFFF", "3 numbers in a row"]) assert.ok(!text.includes(secret), secret);
          assert.equal(/Rows/.test(text), step > 0, "the section only when asked for");
          paper.press("further", "");
        }
        assert.ok(fitting(help, help.hands[0]!.id).every((t) => view.rack.includes(t)));
      });
      assert.ok(steps > 20);
      setPin("made-up", "Rows, line 2");
      const pins = leaguePins("made-up", null, true, { x: 0, y: 0, w: 9 });
      assert.match(pins, /Rows, line 2/);
      const quiet = new LeaguePaper(() => ({ view: null, help: null, helped: false, name: "Made-up 2030", cardId: "made-up" })).html();
      assert.match(quiet, /never shows it/);
      assert.match(quiet, /not affiliated with or endorsed by/);
    } finally {
      M.removeSecretCards();
    }
  });

  it("says something true about your own tiles", () => {
    const n = (suit: number, ...x: number[]) => x.map((v) => suit * 9 + v - 1);
    assert.match(lookAt([...n(0, 2, 4, 6, 8), ...n(1, 2, 4, 6, 8), ...n(2, 2, 6), 27, 34, 35]), /even/);
    assert.match(lookAt([27, 28, 29, 30, 31, 32, 33, 34, 34, ...n(0, 1, 5, 9), 35]), /winds and dragons/);
    assert.match(lookAt([...n(0, 5, 5, 5), ...n(1, 5, 5), ...n(2, 5, 1, 9, 3), 27, 34, 34, 35]), /One number/);
    assert.match(lookAt([...n(0, 3, 4, 5), ...n(1, 3, 4, 5, 4), ...n(2, 9, 1), 27, 34, 34, 35]), /close together/);
    assert.equal(lookAt([...n(0, 1, 4, 8), ...n(1, 2, 6), ...n(2, 9), 27, 28, 31, 32, 34, 34, 35]), "");
  });

  it("folds each card in three and loses nothing; every filter finds something", () => {
    for (const card of M.CARDS) {
      const three = folds(card);
      assert.equal(three.length, 3);
      assert.ok(three.every((p) => p.length));
      assert.deepEqual(three.flat().flatMap((s) => s.hands.map((h) => h.id)), card.hands.map((h) => h.id));
      for (const [f] of FILTERS) assert.ok(card.hands.some((h) => fits(h, f, [card.hands[3]!.id])), f);
    }
  });

  it("shows as many missing tiles as it says there are to go", () => {
    match(8, { hands: 1, cardId: M.FULL_CARD }, (s) => {
      if (s.phase !== "TURN" || s.discards.length % 9) return;
      for (const o of M.bestHands(M.viewOf(s, 0), 99)) assert.equal(tilesIn(o).flat().filter((t) => !t.have).length, o.distance, o.hand.name);
    });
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
