var MJ = (() => {
  var __defProp = Object.defineProperty;
  var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __hasOwnProp = Object.prototype.hasOwnProperty;
  var __export = (target, all) => {
    for (var name in all)
      __defProp(target, name, { get: all[name], enumerable: true });
  };
  var __copyProps = (to, from, except, desc) => {
    if (from && typeof from === "object" || typeof from === "function") {
      for (let key of __getOwnPropNames(from))
        if (!__hasOwnProp.call(to, key) && key !== except)
          __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
    }
    return to;
  };
  var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

  // entry.ts
  var entry_exports = {};
  __export(entry_exports, {
    act: () => act,
    assertInvariants: () => assertInvariants,
    bestHands: () => bestHands,
    callAdvice: () => callAdvice,
    callOptions: () => callOptions,
    canSettle: () => canSettle,
    createGame: () => createGame,
    fullSet: () => fullSet,
    getCard: () => getCard,
    settle: () => settle,
    suggest: () => suggest,
    suggestPass: () => suggestPass,
    tileAdvice: () => tileAdvice,
    tileName: () => tileName,
    viewOf: () => viewOf,
    waitingFor: () => waitingFor,
    whyNot: () => whyNot,
    winningMatch: () => winningMatch
  });

  // engine/mahjongg/engine/tiles.ts
  var SUITS = ["bam", "crak", "dot"];
  var NORTH = 27;
  var EAST = 28;
  var WEST = 29;
  var SOUTH = 30;
  var GREEN = 31;
  var RED = 32;
  var WHITE = 33;
  var FLOWER = 34;
  var JOKER = 35;
  var KINDS = 36;
  var TOTAL_TILES = 152;
  var WINDS = [NORTH, EAST, WEST, SOUTH];
  var DRAGONS = [GREEN, RED, WHITE];
  function copies(tile) {
    return tile === FLOWER || tile === JOKER ? 8 : 4;
  }
  function numberTile(suit, n) {
    return SUITS.indexOf(suit) * 9 + n - 1;
  }
  function dragonOf(suit) {
    return GREEN + SUITS.indexOf(suit);
  }
  function tileInfo(tile) {
    if (tile < NORTH) return { type: "number", suit: SUITS[Math.floor(tile / 9)], n: tile % 9 + 1 };
    if (tile < GREEN) return { type: "wind", wind: ["north", "east", "west", "south"][tile - NORTH] };
    if (tile < FLOWER) return { type: "dragon", dragon: ["green", "red", "white"][tile - GREEN], suit: SUITS[tile - GREEN] };
    return { type: tile === FLOWER ? "flower" : "joker" };
  }
  var SUIT_WORD = { bam: "bam", crak: "crak", dot: "dot" };
  function tileName(tile) {
    const t = tileInfo(tile);
    switch (t.type) {
      case "number":
        return `${t.n} ${SUIT_WORD[t.suit]}`;
      case "wind":
        return `${t.wind} wind`;
      case "dragon":
        return t.dragon === "white" ? "soap" : `${t.dragon} dragon`;
      default:
        return t.type;
    }
  }
  function countName(tile, n) {
    const name = tileName(tile);
    if (n === 1) return `${/^[aeiou8]/.test(name) ? "an" : "a"} ${name}`;
    return `${NUMBER_WORDS[n] ?? n} ${name}s`;
  }
  var NUMBER_WORDS = ["no", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten"];
  function fullSet() {
    const set = [];
    for (let t = 0; t < KINDS; t++) for (let i = 0; i < copies(t); i++) set.push(t);
    return set;
  }
  function countTiles(tiles) {
    const counts = new Array(KINDS).fill(0);
    for (const t of tiles) counts[t]++;
    return counts;
  }
  function without(rack, tiles) {
    const left = [...rack];
    for (const t of tiles) {
      const i = left.lastIndexOf(t);
      if (i < 0) return null;
      left.splice(i, 1);
    }
    return left;
  }

  // engine/mahjongg/engine/card.ts
  var WIND_TILE = { N: NORTH, E: EAST, W: WEST, S: SOUTH };
  var TOKEN = /^([1-6]):(?:(F)|(0)|([VU])|([NEWS])|D([abcxy]?)|([1-9])([abc])|\[([1-9]+)\]([abc])|([nm])(?:\+([1-8]))?([abc]))$/;
  function parseGroups(notation) {
    return notation.split(/\s+/).map((token) => {
      const m = TOKEN.exec(token);
      if (!m) throw new Error(`bad group "${token}" in "${notation}"`);
      const count = Number(m[1]);
      let tile;
      if (m[2]) tile = { type: "flower" };
      else if (m[3]) tile = { type: "zero" };
      else if (m[4]) tile = { type: "anyWind", which: m[4] === "V" ? 0 : 1 };
      else if (m[5]) tile = { type: "wind", wind: m[5] };
      else if (m[6] !== void 0) tile = "abc".includes(m[6]) && m[6] ? { type: "dragon", suit: m[6] } : { type: "anyDragon", which: m[6] === "y" ? 1 : 0 };
      else if (m[7]) tile = { type: "number", n: Number(m[7]), suit: m[8] };
      else if (m[9]) tile = { type: "oneOf", numbers: [...m[9]].map(Number), suit: m[10] };
      else tile = { type: m[11] === "n" ? "run" : "other", plus: Number(m[12] ?? 0), suit: m[13] };
      return { count, tile };
    });
  }
  var SUIT_ORDERS = [
    [0, 1, 2],
    [0, 2, 1],
    [1, 0, 2],
    [1, 2, 0],
    [2, 0, 1],
    [2, 1, 0]
  ].map((order) => order.map((i) => SUITS[i]));
  function canBeBuilt(groups) {
    const need = /* @__PURE__ */ new Map();
    for (const g of groups) {
      const n = need.get(g.tile) ?? { real: 0, all: 0 };
      n.all += g.count;
      if (g.count < 3) n.real += g.count;
      need.set(g.tile, n);
    }
    let jokers = 0;
    for (const [tile, n] of need) {
      if (n.real > copies(tile)) return false;
      jokers += Math.max(0, n.all - copies(tile));
    }
    return jokers <= 8;
  }
  function expand(handId, versions, limit) {
    const seen = /* @__PURE__ */ new Set();
    const ways = [];
    versions.forEach((groups, version) => {
      const has = (type, which) => groups.some((g) => g.tile.type === type && (which === void 0 || g.tile.which === which));
      const starts = (type) => {
        if (!has(type)) return [0];
        const top = Math.max(...groups.map((g) => g.tile.type === type ? g.tile.plus : 0));
        return Array.from({ length: 9 - top }, (_, i) => i + 1);
      };
      const pairsOf = (all, type) => (has(type, 0) ? all : [-1]).flatMap((x) => (has(type, 1) ? all.filter((y) => y !== x) : [-1]).map((y) => [x, y]));
      const letters = new Set(groups.flatMap((g) => "suit" in g.tile ? [g.tile.suit] : []));
      for (const n of starts("run").filter((x) => !x || !limit || limit.includes(x)))
        for (const m of starts("other").filter((x) => !x || x !== n))
          for (const winds of pairsOf(WINDS, "anyWind"))
            for (const dragons of pairsOf(DRAGONS, "anyDragon"))
              for (const order of SUIT_ORDERS) {
                const suits = {};
                for (const l of letters) suits[l] = order["abc".indexOf(l)];
                let made = [[]];
                for (const { count, tile } of groups) {
                  const tiles = tile.type === "oneOf" ? tile.numbers.map((x) => numberTile(suits[tile.suit], x)) : [realTile(tile, suits, n, m, winds, dragons)];
                  made = made.flatMap((done) => tiles.map((t) => [...done, { count, tile: t }]));
                }
                for (const real of made) {
                  const key = wayKey(real);
                  if (seen.has(key) || !canBeBuilt(real)) continue;
                  seen.add(key);
                  ways.push({ handId, groups: real, suits, n, version });
                }
              }
    });
    return ways;
  }
  function realTile(ref, suits, n, m, winds, dragons) {
    switch (ref.type) {
      case "number":
        return numberTile(suits[ref.suit], ref.n);
      case "run":
        return numberTile(suits[ref.suit], n + ref.plus);
      case "other":
        return numberTile(suits[ref.suit], m + ref.plus);
      case "dragon":
        return dragonOf(suits[ref.suit]);
      case "anyDragon":
        return dragons[ref.which];
      case "zero":
        return WHITE;
      case "wind":
        return WIND_TILE[ref.wind];
      case "anyWind":
        return winds[ref.which];
      case "flower":
        return FLOWER;
    }
  }
  function printLine(groups) {
    const line = [];
    let single = false;
    for (const { count, tile } of groups) {
      const suit = "suit" in tile ? tile.suit : null;
      const letter = tile.type === "number" ? String(tile.n) : tile.type === "run" ? String(1 + tile.plus) : tile.type === "other" ? String(5 + tile.plus) : tile.type === "oneOf" ? String(tile.numbers[0]) : tile.type === "zero" ? "0" : tile.type === "wind" ? tile.wind : tile.type === "anyWind" ? "NS"[tile.which] : tile.type === "flower" ? "F" : "D";
      const same = count === 1 && single && line[line.length - 1];
      const word = letter.repeat(count);
      if (same) {
        const last = same[same.length - 1];
        if (last.suit === suit) last.text += word;
        else same.push({ text: word, suit });
      } else line.push([{ text: word, suit }]);
      single = count === 1;
    }
    return line;
  }
  function noteFor(groups, numbers) {
    const suits = new Set(groups.flatMap((g) => "suit" in g.tile ? [g.tile.suit] : []));
    const inSuits = new Set(groups.flatMap((g) => "suit" in g.tile && g.tile.type !== "dragon" ? [g.tile.suit] : []));
    const runs = new Set(groups.flatMap((g) => g.tile.type === "run" ? [g.tile.plus] : []));
    const notes = [];
    if (inSuits.size) notes.push(["any 1 suit", "any 2 suits", "any 3 suits"][suits.size - 1]);
    else if (suits.size) notes.push(suits.size === 3 ? "all 3 dragons" : `any ${suits.size} dragon${suits.size > 1 ? "s" : ""}`);
    const kind = !numbers ? "" : numbers.every((x) => x % 2) ? "odd " : numbers.every((x) => x % 2 === 0) ? "even " : "";
    if (runs.size > 1) notes.push(`any ${runs.size} numbers in a row`);
    else if (runs.size) notes.push(inSuits.size > 1 ? `any like ${kind}number` : `any ${kind}number`);
    const dragons = groups.flatMap((g) => g.tile.type === "dragon" ? [g.tile.suit] : []);
    if (inSuits.size && dragons.length) {
      const matching = dragons.filter((d) => inSuits.has(d)).length;
      notes.push(matching === dragons.length ? dragons.length > 1 ? "matching dragons" : "matching dragon" : matching ? "matching and opposite dragon" : dragons.length > 1 ? "opposite dragons" : "opposite dragon");
    }
    if (groups.some((g) => g.tile.type === "anyDragon")) notes.push("any dragon");
    if (groups.some((g) => g.tile.type === "anyWind")) notes.push("any wind");
    return notes.join(", ");
  }
  function wayKey(groups) {
    return groups.map((g) => g.tile * 10 + g.count).sort((a, b) => a - b).join(",");
  }
  function buildCard(data, secret = false) {
    const sections = data.sections.map((s) => ({
      ...s,
      hands: s.hands.map((line, i) => {
        const notation = typeof line.groups === "string" ? [line.groups] : line.groups;
        const versions = notation.map(parseGroups);
        const groups = versions[0];
        return {
          ...line,
          section: s.id,
          sectionName: s.name,
          line: i + 1,
          notation,
          groups,
          printed: versions.map(printLine),
          note: line.note ?? noteFor(groups, line.numbers),
          concealed: line.concealed === true,
          noJokers: versions.every((v) => v.every((g) => g.count < 3)),
          ways: expand(line.id, versions, line.numbers)
        };
      })
    }));
    return { id: data.id, name: data.name, about: data.about, sections, hands: sections.flatMap((s) => s.hands), secret };
  }
  function placeOf(hand) {
    return `${hand.sectionName}, line ${hand.line}`;
  }
  function callIt(hand) {
    return hand.name || placeOf(hand);
  }

  // engine/mahjongg/engine/cards.ts
  var CARD_YEAR = 2027;
  var SHARED = {
    petals: { id: "petals", name: "Petals and Steps", groups: "4:F 3:na 4:n+1b 3:n+2c", points: 25, tip: "Three numbers in a row, each in a different suit, with four flowers." },
    handoff: { id: "handoff", name: "The Handoff", groups: "4:na 3:n+1a 3:n+1b 4:n+2b", points: 25, tip: "Start in one suit, then hand over to another at the middle number." },
    lookalikes: { id: "triplets", name: "Triplets", groups: "4:na 4:nb 3:nc 3:F", points: 25, tip: "The same number in all three suits, with three flowers." },
    twoDragons: { id: "two-dragons", name: "Two Dragons", groups: "3:na 3:nb 4:Da 4:Db", points: 30, tip: "One number in two suits, each with the dragon of its own suit." },
    leapfrog: { id: "leapfrog", name: "Leapfrog", groups: "2:F 3:2a 3:4b 3:6a 3:8b", points: 25, tip: "2, 4, 6, 8, hopping between two suits." },
    evenSplit: { id: "even-split", name: "Even Split", groups: "3:2a 3:4a 3:6b 3:8b 2:Dc", points: 30, tip: "2 and 4 in one suit, 6 and 8 in another, and the third suit's dragons." },
    oddEnds: { id: "odd-ends", name: "Odd Ends", groups: "3:1a 3:3a 2:5c 3:7b 3:9b", points: 30, tip: "Low odds in one suit, high odds in another, and a pair of 5s in the third." },
    threeSixNine: { id: "tea-for-three", name: "Tea for Three", groups: "3:3a 4:6b 3:9c 4:F", points: 25, tip: "3, 6 and 9, each in its own suit, with four flowers." },
    crosswind: { id: "crosswind", name: "Crosswind", groups: "4:E 4:W 3:na 3:nb", points: 30, tip: "East and West, with one number in two suits." }
  };
  var LANTERN = {
    id: "lantern",
    name: "The Lantern Card",
    about: "The full card: 50 hands in nine sections.",
    sections: [
      {
        id: "year",
        name: String(CARD_YEAR),
        about: "Hands that spell the year. The soap is the zero.",
        hands: [
          { id: "fireworks", name: "Fireworks", groups: "4:F 1:2a 1:0 1:2a 1:7a 3:2b 3:7c", points: 35, tip: "The year in one suit, then its 2s and 7s in the other two." },
          { id: "midnight", name: "Midnight", groups: "4:0 2:2a 3:7a 2:2b 3:7b", points: 40, tip: "All four soaps as zeros, with 2s and 7s in two suits." },
          { id: "new-calendar", name: "New Calendar", groups: "4:F 2:2a 2:0 2:7a 2:2b 2:7b", concealed: true, points: 50, tip: "Pairs of the year's digits in two suits. Hidden until you win." }
        ]
      },
      {
        id: "evens",
        name: "2468",
        about: "Only 2, 4, 6 and 8.",
        hands: [
          SHARED.leapfrog,
          { id: "middle-ground", name: "Middle Ground", groups: "3:4a 3:6a 4:Da 4:Db", points: 30, tip: "4s and 6s in one suit, their dragon, and one more dragon." },
          { id: "bookends", name: "Bookends", groups: "4:F 3:2a 3:8a 4:Db", points: 30, tip: "2s and 8s of one suit, with the dragon of another." },
          SHARED.evenSplit,
          { id: "double-six", name: "Double Six", groups: "2:F 3:6a 3:6b 3:2c 3:4c", points: 30, tip: "6s in two suits. The third suit has 2s and 4s." },
          { id: "even-pour", name: "Even Pour", groups: "3:2a 3:4a 3:6a 3:8a 2:0", concealed: true, points: 40, tip: "2, 4, 6, 8 all in one suit, and a pair of soaps." }
        ]
      },
      {
        id: "alike",
        name: "Any Like Numbers",
        about: "One number, in more than one suit. Pick any number.",
        hands: [
          SHARED.lookalikes,
          SHARED.twoDragons,
          { id: "third-wheel", name: "Third Wheel", groups: "4:na 4:nb 2:nc 4:Dc", points: 30, tip: "One number in all three suits, with the dragon of the pair's suit." },
          { id: "compass", name: "Compass", groups: "4:na 4:nb 2:nc 1:N 1:E 1:W 1:S", points: 40, tip: "One number in all three suits, and one of each wind." },
          { id: "bouquet", name: "Bouquet", groups: "2:na 2:nb 2:nc 4:F 4:Da", concealed: true, points: 45, tip: "Three pairs of one number, flowers and a dragon." }
        ]
      },
      {
        id: "fives",
        name: "Quints",
        about: "Groups of five or six. There are only four of most tiles, so you need jokers.",
        hands: [
          { id: "two-hands", name: "Two Hands", groups: "5:na 5:n+1b 4:F", points: 40, tip: "Two neighbours in different suits, five of each." },
          { id: "gale", name: "Gale", groups: "5:V 5:Da 4:na", points: 45, tip: "Five of a wind and five of a dragon, with a number in the dragon's suit." },
          { id: "bridge", name: "The Bridge", groups: "2:na 5:n+1a 5:n+2a 2:n+3a", points: 50, tip: "Four in a row in one suit. The pairs at the ends need real tiles." },
          { id: "garland", name: "Garland", groups: "5:F 4:na 5:n+1a", points: 40, tip: "Five flowers. There are eight in the set, so they're easier than they look." },
          { id: "six-pack", name: "Six Pack", groups: "6:na 4:nb 4:F", points: 45, tip: "Six of one tile: that's at least two jokers." }
        ]
      },
      {
        id: "steps",
        name: "Consecutive Run",
        about: "Numbers in a row. Start on any number that fits.",
        hands: [
          SHARED.petals,
          SHARED.handoff,
          { id: "garden-path", name: "Garden Path", groups: "4:na 4:n+1a 3:n+2b 3:n+3b", points: 25, tip: "Four numbers in a row, two in one suit and two in another." },
          { id: "borrowed-dragon", name: "Borrowed Dragon", groups: "2:na 4:n+1a 4:n+2a 4:Db", points: 30, tip: "Three in a row in one suit, with a dragon that isn't theirs." },
          { id: "valley", name: "The Valley", groups: "3:na 2:n+1a 4:n+2a 2:n+3a 3:n+4a", points: 35, tip: "Five numbers in a row in one suit, with two pairs." },
          { id: "spiral-stairs", name: "Spiral Stairs", groups: "4:na 3:n+1b 4:n+2c 3:n+3a", points: 30, tip: "Four in a row, taking the suits in turn." },
          { id: "zigzag", name: "Zigzag", groups: "4:na 2:n+1b 4:n+2a 4:Db", points: 30, tip: "The middle number and the dragon share the other suit." },
          { id: "straight-up", name: "Straight Up", groups: "4:na 3:n+1a 3:n+2a 4:n+3a", concealed: true, points: 40, tip: "Four in a row in one suit, hidden until you win." }
        ]
      },
      {
        id: "odds",
        name: "13579",
        about: "Only 1, 3, 5, 7 and 9.",
        hands: [
          SHARED.oddEnds,
          { id: "high-low", name: "High and Low", groups: "2:F 3:1a 3:5b 3:9a 3:Dc", points: 25, tip: "1s and 9s around 5s of another suit, with the third suit's dragon." },
          { id: "inner-odds", name: "Inner Odds", groups: "2:F 3:3a 3:5b 3:7c 3:Da", points: 30, tip: "3, 5 and 7, one suit each, with the dragon of the 3s." },
          { id: "five-spot", name: "Five Spot", groups: "3:5a 3:5b 4:1c 4:9c", points: 30, tip: "5s in two suits. The third suit has 1s and 9s." },
          { id: "low-road", name: "Low Road", groups: "3:1a 4:3a 4:5a 3:Da", points: 30, tip: "1, 3, 5 and their own dragon, all one suit." },
          { id: "odd-ladder", name: "Odd Ladder", groups: "3:1a 2:3a 4:5a 2:7a 3:9a", concealed: true, points: 50, tip: "Every odd number in one suit." }
        ]
      },
      {
        id: "honors",
        name: "Winds and Dragons",
        about: "Winds and dragons.",
        hands: [
          SHARED.crosswind,
          { id: "poles", name: "Two Poles", groups: "3:N 3:S 4:Da 4:Db", points: 30, tip: "North and South, with any two dragons." },
          { id: "dragon-parade", name: "Dragon Parade", groups: "4:Da 4:Db 3:Dc 3:V", points: 30, tip: "All three dragons, and any one wind." },
          { id: "tailwind", name: "Tailwind", groups: "4:V 2:F 4:na 4:n+1a", points: 25, tip: "Any one wind behind two numbers in a row." },
          { id: "calm-seas", name: "Calm Seas", groups: "3:N 2:E 2:W 3:S 4:F", points: 35, tip: "All four winds, with four flowers." },
          { id: "kite", name: "The Kite", groups: "4:V 4:Da 3:Db 3:F", points: 25, tip: "One wind, two dragons, three flowers." },
          { id: "weather-vane", name: "Weather Vane", groups: "2:N 2:E 2:W 2:S 3:Da 3:Db", concealed: true, points: 45, tip: "A pair of every wind and two dragons." }
        ]
      },
      {
        id: "threes",
        name: "369",
        about: "Only 3, 6 and 9.",
        hands: [
          SHARED.threeSixNine,
          { id: "waltz", name: "Waltz", groups: "2:F 3:3a 3:6a 3:9a 3:Db", points: 25, tip: "3, 6, 9 in one suit, with another suit's dragon." },
          { id: "round-dance", name: "Round Dance", groups: "4:3a 4:3b 3:6c 3:9c", points: 30, tip: "3s in two suits. The third suit has 6s and 9s." },
          { id: "change-partners", name: "Change Partners", groups: "3:3a 4:6a 4:6b 3:9b", points: 30, tip: "Swap suits on the 6." },
          { id: "mirror-dance", name: "Mirror Dance", groups: "2:3a 3:6a 2:9a 2:3b 3:6b 2:9b", concealed: true, points: 50, tip: "The same steps in two suits." }
        ]
      },
      {
        id: "pairs",
        name: "Singles and Pairs",
        about: "Only pairs and single tiles. Jokers can't help here, so these are worth the most.",
        hands: [
          { id: "twin-steps", name: "Twin Steps", groups: "2:na 2:n+1a 2:n+2a 2:nb 2:n+1b 2:n+2b 2:Dc", concealed: true, points: 75, tip: "The same three pairs in two suits, and the third suit's dragons." },
          { id: "outer-ring", name: "Outer Ring", groups: "2:F 2:1a 2:9a 2:1b 2:9b 2:1c 2:9c", concealed: true, points: 75, tip: "A pair of every 1 and every 9." },
          { id: "four-corners", name: "Four Corners", groups: "2:N 2:E 2:W 2:S 2:na 2:nb 2:nc", concealed: true, points: 75, tip: "A pair of each wind, and one number in all three suits." },
          { id: "long-road", name: "The Long Road", groups: "1:1a 1:2a 1:3a 1:4a 1:5a 1:6a 1:7a 1:8a 1:9a 1:Da 1:N 1:E 1:W 1:S", concealed: true, points: 60, tip: "One of everything in a suit, its dragon, and one of each wind." },
          { id: "even-winds", name: "Even Winds", groups: "2:2a 2:4a 2:6b 2:8b 2:Dc 1:N 1:E 1:W 1:S", concealed: true, points: 60, tip: "Even pairs in two suits, the third suit's dragons, and one of each wind." }
        ]
      }
    ]
  };
  var FIRST_LIGHT = {
    id: "first-light",
    name: "The First Light Card",
    about: "A small card for learning: 14 friendly hands, written like the big ones. Nine of them are on the big card too.",
    sections: [
      {
        id: "evens",
        name: "2468",
        about: "Only 2, 4, 6 and 8.",
        hands: [SHARED.leapfrog, SHARED.evenSplit]
      },
      {
        id: "alike",
        name: "Any Like Numbers",
        about: "One number, in more than one suit. Pick any number.",
        hands: [SHARED.lookalikes, SHARED.twoDragons]
      },
      {
        id: "steps",
        name: "Consecutive Run",
        about: "Numbers in a row. Start on any number that fits.",
        hands: [
          SHARED.petals,
          SHARED.handoff,
          { id: "first-steps", name: "First Steps", groups: "3:na 3:n+1a 3:n+2a 3:n+3a 2:F", points: 25, tip: "Four numbers in a row, three of each, all in one suit." },
          { id: "quiet-steps", name: "Quiet Steps", groups: "3:na 3:n+1a 3:n+2a 3:Da 2:F", concealed: true, points: 35, tip: "Hidden: you may not call anything until the very last tile." }
        ]
      },
      {
        id: "odds",
        name: "13579",
        about: "Only 1, 3, 5, 7 and 9.",
        hands: [
          SHARED.oddEnds,
          { id: "odd-trio", name: "Odd Trio", groups: "4:1a 3:5b 4:9c 3:F", points: 25, tip: "1, 5 and 9, one suit each, with three flowers." }
        ]
      },
      {
        id: "honors",
        name: "Winds and Dragons",
        about: "Winds and dragons.",
        hands: [
          SHARED.crosswind,
          { id: "dragon-garden", name: "Dragon Garden", groups: "4:F 4:Da 3:Db 3:Dc", points: 30, tip: "All three dragons, with four flowers." }
        ]
      },
      {
        id: "threes",
        name: "369",
        about: "Only 3, 6 and 9.",
        hands: [SHARED.threeSixNine]
      },
      {
        id: "pairs",
        name: "Singles and Pairs",
        about: "Only pairs and single tiles. Jokers can't help here, so these are the hardest and worth the most.",
        hands: [
          { id: "seven-pairs", name: "Seven Pairs", groups: "2:na 2:n+1a 2:n+2a 2:nb 2:n+1b 2:n+2b 2:F", concealed: true, points: 60, tip: "Only pairs, so jokers can't help. Worth trying when you're dealt many pairs." }
        ]
      }
    ]
  };
  var CARDS = [buildCard(FIRST_LIGHT), buildCard(LANTERN)];
  var secretCards = /* @__PURE__ */ new Map();
  function findCard(id) {
    return CARDS.find((c) => c.id === id) ?? secretCards.get(id);
  }
  function getCard(id) {
    const card = findCard(id);
    if (!card) throw new Error(`no such card here: ${id}`);
    return card;
  }

  // engine/mahjongg/engine/matcher.ts
  function isGoodExposure(e) {
    return e.tiles.length >= 3 && e.tiles.length <= 6 && e.tiles.every((t) => t === e.tile || t === JOKER);
  }
  function placeExposures(way, exposures) {
    const left = [...way.groups];
    for (const e of exposures) {
      const i = left.findIndex((g) => g.tile === e.tile && g.count === e.tiles.length);
      if (i < 0) return null;
      left.splice(i, 1);
    }
    return left;
  }
  function needOf(hand, way, groups) {
    const tiles = [];
    const real = [];
    const any = [];
    let total = 0;
    for (const g of groups) {
      let i = tiles.indexOf(g.tile);
      if (i < 0) {
        i = tiles.push(g.tile) - 1;
        real.push(0);
        any.push(0);
      }
      if (g.count < 3) real[i] += g.count;
      else any[i] += g.count;
      total += g.count;
    }
    return { hand, way, groups, tiles, real, any, total };
  }
  var fresh = /* @__PURE__ */ new WeakMap();
  var recent = /* @__PURE__ */ new Map();
  function openNeeds(card, exposures) {
    let all = fresh.get(card);
    if (!all) {
      all = card.hands.flatMap((hand) => hand.ways.map((way) => needOf(hand, way, way.groups)));
      fresh.set(card, all);
    }
    if (!exposures.length) return all;
    if (!exposures.every(isGoodExposure)) return [];
    const key = `${card.id}|${card.hands.length}|${exposures.map((e) => e.tile * 10 + e.tiles.length).sort().join()}`;
    const known2 = recent.get(key);
    if (known2) return known2;
    const open = [];
    for (const { hand, way } of all) {
      if (hand.concealed) continue;
      const groups = placeExposures(way, exposures);
      if (groups) open.push(needOf(hand, way, groups));
    }
    if (recent.size > 2e3) recent.clear();
    recent.set(key, open);
    return open;
  }
  function distance(need, counts) {
    let have = 0;
    let gaps = 0;
    for (let i = 0; i < need.tiles.length; i++) {
      const r = counts[need.tiles[i]];
      const real = need.real[i];
      const any = need.any[i];
      if (r <= real) {
        have += r;
        gaps += any;
      } else {
        const spare = Math.min(r - real, any);
        have += real + spare;
        gaps += any - spare;
      }
    }
    return need.total - have - Math.min(gaps, counts[JOKER]);
  }
  function closest(needs, counts) {
    let best = 14;
    for (const n of needs) best = Math.min(best, distance(n, counts));
    return best;
  }
  function findMatch(card, rack, exposures, named) {
    const held = rack.length + exposures.reduce((n, e) => n + e.tiles.length, 0);
    if (held !== 14) return null;
    const counts = countTiles(rack);
    let best = null;
    const worth = (n) => n.hand.id === named ? Infinity : n.hand.points;
    for (const need of openNeeds(card, exposures)) {
      if ((!best || worth(need) > worth(best)) && distance(need, counts) === 0) best = need;
    }
    return best && { hand: best.hand, way: best.way, groups: arrange(best.way, rack, exposures) };
  }
  function arrange(way, rack, exposures) {
    const counts = countTiles(rack);
    const shown = [...exposures];
    const groups = way.groups.map((g) => {
      const i = shown.findIndex((e) => e.tile === g.tile && e.tiles.length === g.count);
      const jokers = i < 0 ? -1 : shown.splice(i, 1)[0].tiles.filter((t) => t === JOKER).length;
      return { ...g, jokers };
    });
    for (const g of groups) if (g.jokers < 0 && g.count < 3) counts[g.tile] -= g.count, g.jokers = 0;
    for (const g of groups) {
      if (g.jokers >= 0) continue;
      const real = Math.min(g.count, counts[g.tile]);
      counts[g.tile] -= real;
      g.jokers = g.count - real;
    }
    return groups;
  }
  function stillPossible(need, counts, gone, loose) {
    let jokers = 0;
    for (let i = 0; i < need.tiles.length; i++) {
      const t = need.tiles[i];
      const reach = Math.max(counts[t], (t === FLOWER ? 8 : 4) - gone[t]);
      if (reach < need.real[i]) return false;
      const short = need.real[i] + need.any[i] - reach;
      if (short > 0) jokers += short;
    }
    return jokers <= loose;
  }
  function visibleTiles(discards, exposures) {
    const seen = new Array(KINDS).fill(0);
    for (const d of discards) if (d.calledBy < 0) seen[d.tile]++;
    for (const e of exposures) for (const t of e.tiles) seen[t]++;
    return seen;
  }

  // engine/mahjongg/engine/view.ts
  var rightOf = (seat) => (seat + 1) % 4;
  var turnsAfter = (from, seat) => (seat - from + 4) % 4;
  function isAsked(s, seat) {
    switch (s.phase) {
      case "CHARLESTON":
      case "COURTESY":
        return !s.charleston.chosen[seat];
      case "VOTE":
        return s.charleston.votes[seat] === null;
      case "DRAW":
      case "TURN":
        return s.turn.seat === seat;
      case "CALL":
        return s.window.asked.includes(seat) && !s.window.answers[seat];
      case "HAND_OVER":
        return !s.ready[seat];
      default:
        return false;
    }
  }
  function answerOf(s, seat) {
    const tiles = s.charleston.chosen[seat];
    if (s.phase === "CHARLESTON") return tiles ? { type: "PASS", tiles } : null;
    if (s.phase === "COURTESY") return tiles ? { type: "COURTESY", tiles } : null;
    if (s.phase === "VOTE") return s.charleston.votes[seat] === null ? null : { type: "VOTE", again: s.charleston.votes[seat] };
    if (s.phase === "CALL") return s.window.answers[seat] ?? null;
    return null;
  }
  function viewOf(s, seat) {
    const me = s.seats[seat];
    return {
      seat,
      options: s.options,
      phase: s.phase,
      hand: s.hand,
      east: s.east,
      wallCount: s.wall.length,
      rack: me.rack,
      passes: me.passes,
      seats: s.seats.map((p) => ({ name: p.name, exposures: p.exposures, count: p.rack.length, dead: p.dead, score: p.score })),
      discards: s.discards,
      charlestonStep: s.charleston.step,
      turn: { seat: s.turn.seat, via: s.turn.via, gotJokers: s.turn.gotJokers },
      window: s.window && { from: s.window.from, tile: s.window.tile, waits: s.window.waits },
      asked: isAsked(s, seat),
      answer: answerOf(s, seat)
    };
  }
  function unseen(view) {
    const seen = visibleTiles(view.discards, view.seats.flatMap((p) => p.exposures));
    for (const t of view.rack) seen[t]++;
    return Array.from({ length: KINDS }, (_, t) => copies(t) - seen[t]);
  }
  function goneTiles(view) {
    const gone = visibleTiles(view.discards, view.seats.flatMap((p) => p.exposures));
    const loose = copies(JOKER) - view.discards.filter((d) => d.tile === JOKER).length;
    return { gone, loose };
  }
  function nextAlive(seats, after) {
    let seat = rightOf(after);
    while (seats[seat].dead && seat !== after) seat = rightOf(seat);
    return seat;
  }
  function handLooksAlive(view, seat) {
    const open = view.window && view.window.from !== seat;
    const seen = visibleTiles(open ? view.discards.slice(0, -1) : view.discards, view.seats.flatMap((p) => p.exposures));
    return openNeeds(getCard(view.options.cardId), view.seats[seat].exposures).some((need) => need.tiles.every((t, i) => copies(t) - seen[t] >= need.real[i]));
  }

  // engine/mahjongg/engine/types.ts
  var ENGINE_VERSION = 1;
  var PASSES = ["right", "across", "left", "left", "across", "right"];
  var BLIND_PASSES = [2, 5];

  // engine/mahjongg/engine/legal.ts
  var no = (code, text) => ({ code, text });
  function whyNot(view, action) {
    const me = view.seats[view.seat];
    if (view.phase === "MATCH_OVER") return no("NOT_NOW", "The match is over.");
    if (action.type === "READY") {
      if (view.phase !== "HAND_OVER") return no("NOT_NOW", "This hand isn't over yet.");
      return view.asked ? null : no("ALREADY_ANSWERED", "You're ready. The others are still looking.");
    }
    if (view.phase === "HAND_OVER") return no("NOT_NOW", "This hand is over. Tap Ready for the next one.");
    if (me.dead) return no("DEAD", "Your hand is dead, so you sit out until the next hand.");
    if (action.type === "CHALLENGE") return whyNotChallenge(view, action.seat);
    switch (view.phase) {
      case "CHARLESTON":
        if (action.type === "PASS") return whyNotPass(view, action.tiles);
        if (action.type === "MAHJONGG" && view.charlestonStep === 0 && !view.passes.length && view.seat === view.east && winningMatch(view)) return null;
        return no("NOT_NOW", "Everyone is passing tiles. Choose three to pass.");
      case "VOTE":
        if (action.type !== "VOTE") return no("NOT_NOW", "First decide together whether to do the second Charleston.");
        return view.asked || view.answer ? null : no("ALREADY_ANSWERED", "You've already answered.");
      case "COURTESY":
        if (action.type !== "COURTESY") return no("NOT_NOW", "Choose 0 to 3 tiles for the player across from you.");
        if (action.tiles.length > 3) return no("WRONG_COUNT", "You can pass up to three tiles across.");
        return tilesToPass(view, action.tiles);
      case "CALL":
        return whyNotAnswer(view, action);
      case "DRAW":
        if (action.type !== "DRAW") return no("NOT_NOW", view.turn.seat === view.seat ? "Draw a tile first." : `Wait for ${view.seats[view.turn.seat].name} to draw.`);
        return view.turn.seat === view.seat ? null : no("NOT_YOUR_TURN", `It's ${view.seats[view.turn.seat].name}'s turn to draw.`);
      case "TURN":
        return whyNotTurn(view, action);
    }
  }
  function tilesToPass(view, tiles) {
    if (tiles.includes(JOKER)) return no("JOKER_PASS", "Jokers can never be passed. Keep it: it's the most useful tile there is.");
    return whyNotInRack(view, tiles);
  }
  function whyNotInRack(view, tiles) {
    if (without(view.rack, tiles)) return null;
    return no("NOT_IN_RACK", "You don't have those tiles in your rack.");
  }
  function whyNotPass(view, tiles) {
    if (tiles.length > 3) return no("WRONG_COUNT", "Pass three tiles, no more.");
    if (tiles.length < 3 && !BLIND_PASSES.includes(view.charlestonStep)) {
      return no("NO_BLIND", "Pass three tiles. You may only pass fewer, and send arriving tiles on unseen, on the last pass of a Charleston.");
    }
    return tilesToPass(view, tiles);
  }
  function whyNotAnswer(view, action) {
    const { window } = view;
    if (!window) return no("NOT_NOW", "There's no tile to call.");
    switch (action.type) {
      case "CALL":
      case "MAHJONGG":
      case "SKIP":
        break;
      case "TAKE_BACK":
        if (window.from !== view.seat) return no("NOT_NOW", "That isn't your discard.");
        return view.options.safetyNet ? null : no("TOO_LATE", "At an Official table a tile that's down stays down.");
      case "WAIT":
        if (window.from === view.seat) return no("NOT_ASKED", "You discarded this tile, so there's nothing to think about.");
        return window.waits[view.seat] ? no("ALREADY_ANSWERED", "You've already asked everyone to wait.") : null;
      case "DRAW":
        return nextAlive(view.seats, window.from) === view.seat ? null : no("NOT_YOUR_TURN", "You're not the next to draw.");
      default:
        return no("NOT_NOW", "A tile was just discarded. Wait until everyone has decided about it.");
    }
    if (window.from === view.seat) return no("NOT_ASKED", "You discarded this tile, so you can't call it.");
    if (action.type === "SKIP") return view.asked || view.answer ? null : no("NOT_ASKED", "There's nothing for you to decide.");
    if (action.type === "MAHJONGG") {
      if (!judge(view) || winningMatch(view)) return null;
      return no("NOT_MAHJONGG", `With the ${tileName(window.tile)}, ${notYet(view, [...view.rack, window.tile])}`);
    }
    return whyNotExpose(view, window.tile, action.tiles, view.rack, view.seats[view.seat].exposures);
  }
  function whyNotExpose(view, called, tiles, rack, earlier) {
    if (called === JOKER) return no("JOKER_DISCARDED", "A discarded joker is dead. Nobody can call it.");
    if (!without(rack, tiles)) return no("NOT_IN_RACK", "You don't have those tiles in your rack.");
    if (tiles.length < 1 || tiles.length > 5) return no("BAD_REQUEST", "Choose the tiles from your rack that go with it.");
    if (tiles.length === rack.length) return no("CALL_TOO_BIG", "Keep a tile to discard. If this completes your hand, say mah jongg instead.");
    if (!view.options.safetyNet) return null;
    const name = tileName(called);
    const wrong = tiles.find((t) => t !== called && t !== JOKER);
    if (wrong !== void 0) return no("CALL_MIXED", `A called group must be all the same tile. You can add ${name}s and jokers, not ${countName(wrong, 1)}.`);
    if (tiles.length < 2) return no("CALL_PAIR_ONLY", "You can't call a tile for a pair or a single, unless it gives you mah jongg. A called group needs at least three.");
    const exposure = { tile: called, tiles: [called, ...tiles] };
    const card = findCard(view.options.cardId);
    if (!card || openNeeds(card, [...earlier, exposure]).length) return null;
    if (card.secret) return no("NO_HAND", "That group doesn't fit a hand you may still call for. Check the line on your card, and its X or C.");
    const size = NUMBER_WORDS[exposure.tiles.length];
    const hidden = card.hands.some((h) => h.concealed && h.ways.some((w) => w.groups.some((g) => g.tile === called && g.count === exposure.tiles.length)));
    if (!earlier.length && hidden) {
      return no("CONCEALED_ONLY", `Only concealed hands use ${size} ${name}s, and those may not call anything but their last tile.`);
    }
    return no(
      "NO_HAND",
      earlier.length ? `No hand on the card has ${size} ${name}s together with what you've already shown.` : `No hand on the card uses a group of ${size} ${name}s.`
    );
  }
  function whyNotTurn(view, action) {
    if (view.turn.seat !== view.seat) return no("NOT_YOUR_TURN", `It's ${view.seats[view.turn.seat].name}'s turn.`);
    const mine = view.seats[view.seat].exposures;
    switch (action.type) {
      case "DISCARD":
        return whyNotInRack(view, [action.tile]);
      case "MAHJONGG":
        if (!judge(view) || winningMatch(view)) return null;
        return no("NOT_MAHJONGG", `Not yet: ${notYet(view, view.rack)}`);
      case "CHANGE": {
        if (view.turn.via !== "CALL") return no("NOTHING_TO_CHANGE", "You can only change a group you called this turn. Earlier ones are fixed.");
        const last = mine[mine.length - 1];
        const jokers = [...view.rack, ...last.tiles].filter((t) => t === JOKER).length - view.turn.gotJokers;
        if (action.tiles.filter((t) => t === JOKER).length > jokers) return no("NEW_JOKER", "A joker you've just exchanged can't go into the group you called this turn.");
        return whyNotExpose(view, last.tile, action.tiles, [...view.rack, ...last.tiles.slice(1)], mine.slice(0, -1));
      }
      case "EXCHANGE": {
        const target = view.seats[action.seat]?.exposures[action.exposure];
        if (!target || !target.tiles.includes(JOKER)) return no("NO_JOKER_THERE", "There's no joker in that group.");
        if (!isGoodExposure(target)) return no("WRONG_TILE", "That group is a mistake, so its jokers can't be exchanged.");
        if (action.tile !== target.tile) return no("WRONG_TILE", `That joker stands for ${countName(target.tile, 1)}. Only the real tile can take its place.`);
        if (!view.rack.includes(action.tile)) return no("NOT_IN_RACK", `You need ${countName(target.tile, 1)} in your rack to take that joker.`);
        return null;
      }
      case "CALL":
      case "SKIP":
      case "WAIT":
        return no("NOT_NOW", "There's no discard to call right now.");
      case "DRAW":
        return no("NOT_NOW", "You already have 14 tiles. Discard one.");
      case "TAKE_BACK":
        return no("TOO_LATE", "The others have already decided about it.");
      default:
        return no("NOT_NOW", "The Charleston is over.");
    }
  }
  function whyNotChallenge(view, seat) {
    if (view.options.safetyNet) return no("SAFETY_NET", "At this table the game itself prevents mistakes, so no hand can be dead.");
    if (view.phase !== "TURN" && view.phase !== "CALL" && view.phase !== "DRAW") return no("NOT_NOW", "You can only do that while tiles are being discarded.");
    const target = view.seats[seat];
    if (!target || seat === view.seat) return no("BAD_REQUEST", "You can't declare your own hand dead.");
    if (target.dead) return no("BAD_REQUEST", "That hand is dead already.");
    if (view.phase === "TURN" && view.turn.seat === seat && view.turn.via === "CALL") return no("NOT_NOW", `${target.name} may still put that group right until they discard.`);
    if (!target.exposures.length) return no("BAD_REQUEST", `${target.name} hasn't shown any tiles, so there's nothing to go by.`);
    return null;
  }
  var judge = (view) => view.options.safetyNet && findCard(view.options.cardId) !== void 0;
  function winningMatch(view, named) {
    const card = findCard(view.options.cardId);
    if (!card) return null;
    const rack = view.phase === "CALL" && view.window ? [...view.rack, view.window.tile] : view.rack;
    if (view.phase === "CALL" && view.window?.tile === JOKER) return null;
    return findMatch(card, rack, view.seats[view.seat].exposures, named);
  }
  function notYet(view, rack) {
    const held = rack.length + view.seats[view.seat].exposures.reduce((n, e) => n + e.tiles.length, 0);
    return held === 14 ? "your 14 tiles don't match any hand on the card." : "you need 14 tiles that match a hand on the card.";
  }
  function callOptions(view) {
    const { window } = view;
    if (!window || window.from === view.seat || window.tile === JOKER || view.seats[view.seat].dead) return [];
    const real = view.rack.filter((t) => t === window.tile).length;
    const jokers = view.rack.filter((t) => t === JOKER).length;
    const options = [];
    const safe = { ...view, options: { ...view.options, safetyNet: true } };
    for (let size = 2; size <= 5; size++) {
      for (let r = Math.min(real, size); r >= Math.max(0, size - jokers); r--) {
        const tiles = [...new Array(r).fill(window.tile), ...new Array(size - r).fill(JOKER)];
        if (whyNotExpose(safe, window.tile, tiles, view.rack, view.seats[view.seat].exposures)) break;
        options.push(tiles);
      }
    }
    return options;
  }
  function exchangeOptions(view) {
    if (view.phase !== "TURN" || view.turn.seat !== view.seat || view.seats[view.seat].dead) return [];
    return view.seats.flatMap(
      (p, seat) => p.exposures.flatMap(
        (e, exposure) => isGoodExposure(e) && e.tiles.includes(JOKER) && view.rack.includes(e.tile) ? [{ type: "EXCHANGE", seat, exposure, tile: e.tile }] : []
      )
    );
  }

  // engine/mahjongg/engine/rng.ts
  function keyFrom(seed) {
    if (typeof seed !== "number") {
      if (seed.length !== 8) throw new Error("a key is eight numbers");
      return seed.map((x) => x >>> 0);
    }
    const small = { rng: seed >>> 0 };
    return Array.from({ length: 8 }, () => Math.floor(rand(small) * 4294967296));
  }
  var words = new Uint32Array(16);
  var start = new Uint32Array(16);
  function quarter(a, b, c, d) {
    const mix = (x, y, z, by) => {
      words[x] += words[y];
      const v = words[z] ^ words[x];
      words[z] = v << by | v >>> 32 - by;
    };
    mix(a, b, d, 16);
    mix(c, d, b, 12);
    mix(a, b, d, 8);
    mix(c, d, b, 7);
  }
  function roll(s) {
    const { key, used } = s.random;
    start.set([1634760805, 857760878, 2036477234, 1797285236, ...key, used >>> 4, 0, 0, 0]);
    words.set(start);
    for (let i = 0; i < 10; i++) {
      quarter(0, 4, 8, 12);
      quarter(1, 5, 9, 13);
      quarter(2, 6, 10, 14);
      quarter(3, 7, 11, 15);
      quarter(0, 5, 10, 15);
      quarter(1, 6, 11, 12);
      quarter(2, 7, 8, 13);
      quarter(3, 4, 9, 14);
    }
    const at = used & 15;
    s.random.used++;
    return (words[at] + start[at] >>> 0) / 4294967296;
  }
  function rollInt(s, n) {
    return Math.floor(roll(s) * n);
  }
  function rand(s) {
    const a = s.rng + 1831565813 | 0;
    s.rng = a >>> 0;
    let t = Math.imul(a ^ a >>> 15, 1 | a);
    t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
    return ((t ^ t >>> 14) >>> 0) / 4294967296;
  }
  function shuffleWith(list, next) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = next(i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  // engine/mahjongg/engine/engine.ts
  var SEATS = [0, 1, 2, 3];
  function challengePoints(cardId) {
    return 2 * Math.min(...getCard(cardId).hands.map((h) => h.points));
  }
  function createGame(names, seed, options, setup = {}) {
    if (names.length !== 4) throw new Error("mah jongg needs 4 seats");
    const s = {
      version: ENGINE_VERSION,
      options: { ...options },
      random: { key: keyFrom(seed), used: 0 },
      phase: "CHARLESTON",
      hand: 0,
      east: 0,
      dice: [],
      wall: [],
      seats: names.map((name) => ({ name, rack: [], exposures: [], dead: false, score: 0, wins: 0, wrongChallenges: 0, passes: [] })),
      charleston: { step: 0, chosen: [null, null, null, null], votes: [null, null, null, null], secondStopped: false },
      discards: [],
      turn: newTurn(0, "DEAL"),
      window: null,
      ready: [false, false, false, false],
      startScores: [0, 0, 0, 0],
      result: null,
      history: [],
      events: []
    };
    s.east = setup.east ?? rollForEast(s);
    deal(s, setup.tiles);
    return s;
  }
  var newTurn = (seat, via, drawn = -1) => ({ seat, via, drawn, gotJokers: 0, wasComplete: false, tookBack: false });
  var die = (s) => 1 + rollInt(s, 6);
  function rollForEast(s) {
    const rolls = [];
    let still = [...SEATS];
    while (still.length > 1) {
      const row = SEATS.map((seat) => still.includes(seat) ? die(s) + die(s) : 0);
      rolls.push(row);
      const best = Math.max(...row);
      still = still.filter((seat) => row[seat] === best);
    }
    s.events.push({ type: "ROLLED_FOR_EAST", rolls, east: still[0] });
    return still[0];
  }
  function deal(s, tiles) {
    if (tiles && [...tiles].sort((a, b) => a - b).join() !== fullSet().join()) throw new Error("a prepared deal needs exactly the 152 tiles of the set");
    s.hand++;
    s.dice = [die(s), die(s)];
    s.wall = tiles ? [...tiles].reverse() : shuffleWith(fullSet(), (n) => rollInt(s, n));
    const order = SEATS.map((i) => (s.east + i) % 4);
    for (const p of s.seats) Object.assign(p, { rack: [], exposures: [], dead: false, wrongChallenges: 0, passes: [] });
    const take = (seat, n) => s.seats[seat].rack.push(...s.wall.splice(-n).reverse());
    for (let round = 0; round < 3; round++) for (const seat of order) take(seat, 4);
    for (const seat of order) take(seat, 1);
    take(s.east, 1);
    for (const p of s.seats) p.rack.sort((a, b) => a - b);
    s.phase = "CHARLESTON";
    s.charleston = { step: 0, chosen: [null, null, null, null], votes: [null, null, null, null], secondStopped: false };
    s.discards = [];
    s.turn = newTurn(s.east, "DEAL");
    s.window = null;
    s.ready = [false, false, false, false];
    s.result = null;
    s.startScores = s.seats.map((p) => p.score);
    s.events.push({ type: "DEALT", hand: s.hand, east: s.east, dice: s.dice });
  }
  function waitingFor(s) {
    return SEATS.filter((seat) => isAsked(s, seat));
  }
  function refusal(s, seat, action) {
    const reason = whyNot(viewOf(s, seat), action);
    if (!reason && action.type === "CHALLENGE" && s.seats[seat].wrongChallenges >= 3) return { code: "TOO_LATE", text: "You've been wrong three times this hand. That's enough." };
    if (reason || action.type !== "TAKE_BACK") return reason;
    if (s.turn.tookBack) return { code: "TOO_LATE", text: "You can take back a discard once in a turn." };
    const w = s.window;
    return w.drawNext || w.answers.some(Boolean) || w.waits.some(Boolean) ? { code: "TOO_LATE", text: "Too late: the others are already going on." } : null;
  }
  function act(s, seat, action) {
    const reason = refusal(s, seat, action);
    if (reason) return { ok: false, reason };
    const next = structuredClone(s);
    apply(next, seat, action);
    return { ok: true, state: next };
  }
  function apply(s, seat, action) {
    s.events = [];
    const me = s.seats[seat];
    switch (action.type) {
      case "PASS":
        s.charleston.chosen[seat] = [...action.tiles];
        if (s.charleston.chosen.every((c) => c)) passTiles(s);
        return;
      case "VOTE":
        s.charleston.votes[seat] = action.again;
        return countVotes(s);
      case "COURTESY":
        s.charleston.chosen[seat] = [...action.tiles];
        if (s.charleston.chosen.every((c) => c)) courtesy(s);
        return;
      case "DISCARD":
        return discard(s, seat, action.tile);
      case "DRAW":
        if (s.phase === "DRAW") return draw(s);
        s.window.drawNext = true;
        if (s.window.asked.includes(seat)) s.window.answers[seat] = { type: "SKIP" };
        return;
      case "WAIT": {
        const w = s.window;
        w.waits[seat] = true;
        w.answers[seat] = null;
        if (!w.asked.includes(seat)) w.asked = SEATS.filter((x) => x === seat || w.asked.includes(x));
        if (nextAlive(s.seats, w.from) === seat) w.drawNext = false;
        s.events.push({ type: "WAITED", seat });
        return;
      }
      case "TAKE_BACK": {
        const { tile } = s.discards.pop();
        me.rack.push(tile);
        s.window = null;
        s.phase = "TURN";
        s.turn.tookBack = true;
        s.events.push({ type: "TOOK_BACK", seat, tile });
        return;
      }
      case "CALL":
      case "SKIP":
        s.window.answers[seat] = action.type === "CALL" ? { type: "CALL", tiles: [...action.tiles] } : { type: "SKIP" };
        return;
      case "MAHJONGG":
        if (s.phase === "CALL") {
          s.window.answers[seat] = { ...action };
          return;
        }
        if (declare(s, seat, action)) return;
        if (!s.result) nextTurn(s, seat);
        return;
      case "CHANGE": {
        const e = me.exposures[me.exposures.length - 1];
        me.rack = without([...me.rack, ...e.tiles.slice(1)], action.tiles);
        e.tiles = [e.tile, ...action.tiles];
        s.turn.wasComplete ||= s.turn.gotJokers === 0 && winningMatch(viewOf(s, seat)) !== null;
        s.events.push({ type: "CHANGED", seat, tiles: [...e.tiles], exposure: me.exposures.length - 1 });
        return;
      }
      case "EXCHANGE": {
        const e = s.seats[action.seat].exposures[action.exposure];
        e.tiles[e.tiles.lastIndexOf(JOKER)] = action.tile;
        me.rack = [...without(me.rack, [action.tile]), JOKER];
        s.turn.gotJokers++;
        s.events.push({ type: "EXCHANGED", seat, owner: action.seat, exposure: action.exposure, tile: action.tile });
        return;
      }
      case "CHALLENGE":
        return challenge(s, seat, action.seat);
      case "READY":
        s.ready[seat] = true;
        if (s.ready.every(Boolean)) nextHand(s);
        return;
    }
  }
  function passTiles(s) {
    const { step } = s.charleston;
    const chosen = s.charleston.chosen;
    const direction = PASSES[step];
    const jump = direction === "right" ? 1 : direction === "across" ? 2 : 3;
    const flow = Math.max(...chosen.map((c) => c.length));
    const racks = SEATS.map((seat) => without(s.seats[seat].rack, chosen[seat]));
    const sent = chosen.map((c) => [...c]);
    const kept = [[], [], [], []];
    const done = [false, false, false, false];
    for (const first of SEATS.filter((seat) => chosen[seat].length === flow)) {
      let from = first;
      do {
        const to = (from + jump) % 4;
        if (done[to]) break;
        done[to] = true;
        const arriving = [...sent[from]];
        if (to !== first) {
          while (sent[to].length < flow) sent[to].push(...arriving.splice(rollInt(s, arriving.length), 1));
        }
        kept[to] = arriving;
        from = to;
      } while (from !== first);
    }
    for (const seat of SEATS) {
      const p = s.seats[seat];
      p.rack = [...racks[seat], ...kept[seat]];
      p.passes.push({ step, to: (seat + jump) % 4, from: (seat - jump + 4) % 4, gave: [...chosen[seat]], got: [...kept[seat]] });
    }
    s.events.push({ type: "PASSED", step, direction, count: flow });
    s.charleston.chosen = [null, null, null, null];
    if (step === 2) s.phase = "VOTE";
    else if (step === 5 && !flow) startPlay(s);
    else if (step === 5) s.phase = "COURTESY";
    else s.charleston.step++;
  }
  function countVotes(s) {
    const { votes } = s.charleston;
    const stoppedBy = SEATS.filter((seat) => votes[seat] === false);
    if (stoppedBy.length) {
      s.phase = "COURTESY";
      s.charleston.secondStopped = true;
    } else if (votes.every((v) => v)) {
      s.phase = "CHARLESTON";
      s.charleston.step = 3;
    } else return;
    s.events.push({ type: "VOTED", again: !stoppedBy.length, stoppedBy });
  }
  function courtesy(s) {
    const chosen = s.charleston.chosen;
    for (const a of [0, 1]) {
      const b = a + 2;
      const count = Math.min(chosen[a].length, chosen[b].length);
      const gives = [a, b].map((seat) => chosen[seat].slice(0, count));
      [a, b].forEach((seat, i) => {
        const p = s.seats[seat];
        p.rack = [...without(p.rack, gives[i]), ...gives[1 - i]];
        if (count) p.passes.push({ step: 6, to: i ? a : b, from: i ? a : b, gave: gives[i], got: [...gives[1 - i]] });
      });
      s.events.push({ type: "COURTESY", a, b, count });
    }
    s.charleston.chosen = [null, null, null, null];
    startPlay(s);
  }
  function startPlay(s) {
    s.phase = "TURN";
    s.turn = newTurn(s.east, "DEAL");
  }
  function nextTurn(s, after) {
    const eager = s.window?.drawNext === true && s.window.from === after;
    s.window = null;
    if (!s.wall.length) return endHand(s, { kind: "WALL", win: null, alive: -1, mistakeBy: -1, paid: [0, 0, 0, 0] });
    s.phase = "DRAW";
    s.turn = newTurn(nextAlive(s.seats, after), "DRAW");
    if (eager) draw(s);
  }
  function draw(s) {
    const { seat } = s.turn;
    const tile = s.wall.pop();
    s.seats[seat].rack.push(tile);
    s.phase = "TURN";
    s.turn = newTurn(seat, "DRAW", tile);
    s.events.push({ type: "DREW", seat });
  }
  function discard(s, seat, tile) {
    const p = s.seats[seat];
    p.rack = without(p.rack, [tile]);
    s.discards.push({ seat, tile, calledBy: -1 });
    s.events.push({ type: "DISCARDED", seat, tile });
    if (tile === JOKER) return nextTurn(s, seat);
    s.phase = "CALL";
    s.window = { from: seat, tile, asked: [], answers: [null, null, null, null], waits: [false, false, false, false], drawNext: false };
    s.window.asked = SEATS.filter((other) => {
      if (other === seat || s.seats[other].dead) return false;
      if (!s.options.safetyNet) return true;
      const view = viewOf(s, other);
      return winningMatch(view) !== null || callOptions(view).length > 0;
    });
  }
  var rank = (from, seat, type) => turnsAfter(from, seat) + (type === "MAHJONGG" ? 0 : 10);
  function claimsOn(w) {
    return w.asked.flatMap((seat) => {
      const a = w.answers[seat];
      return a && a.type !== "SKIP" ? [{ seat, a, rank: rank(w.from, seat, a.type) }] : [];
    }).sort((x, y) => x.rank - y.rank);
  }
  function canSettle(s) {
    const w = s.window;
    if (!w) return false;
    const best = claimsOn(w)[0];
    return w.asked.every((seat) => {
      if (w.answers[seat]) return true;
      if (!best || !s.options.safetyNet) return false;
      const mayWin = winningMatch(viewOf(s, seat)) !== null;
      return rank(w.from, seat, mayWin ? "MAHJONGG" : "CALL") > best.rank;
    });
  }
  function settle(s) {
    const next = structuredClone(s);
    settleInPlace(next);
    return next;
  }
  function settleInPlace(s) {
    if (!canSettle(s)) throw new Error("the discard isn't decided yet");
    s.events = [];
    const w = s.window;
    const claims = claimsOn(w);
    const outranked = (by) => {
      for (const c of claims) {
        if (c.seat === by || s.seats[c.seat].dead) continue;
        const why = c.a.type === "CALL" && claims.find((x) => x.seat === by).a.type === "MAHJONGG" ? "MAHJONGG" : "NEXT_IN_TURN";
        s.events.push({ type: "OUTRANKED", seat: c.seat, by, why });
      }
    };
    let last = w.from;
    for (const c of claims) {
      if (c.a.type !== "MAHJONGG") break;
      if (declare(s, c.seat, c.a)) return outranked(c.seat);
      if (s.result) return;
      last = c.seat;
    }
    const call = last === w.from ? claims[0] : void 0;
    if (!call || call.a.type !== "CALL") return nextTurn(s, last);
    const p = s.seats[call.seat];
    p.rack = without(p.rack, call.a.tiles);
    p.exposures.push({ tile: w.tile, tiles: [w.tile, ...call.a.tiles], from: w.from });
    s.discards[s.discards.length - 1].calledBy = call.seat;
    s.window = null;
    s.phase = "TURN";
    s.turn = newTurn(call.seat, "CALL");
    s.turn.wasComplete = winningMatch(viewOf(s, call.seat)) !== null;
    const exposure = p.exposures.length - 1;
    s.events.push({ type: "CALLED", seat: call.seat, from: w.from, tile: w.tile, tiles: [...p.exposures[exposure].tiles], exposure });
    outranked(call.seat);
  }
  function declare(s, seat, claim) {
    const view = viewOf(s, seat);
    const match = winningMatch(view, claim.handId);
    const p = s.seats[seat];
    const w = s.window;
    if (!match) {
      s.events.push({ type: "FALSE_MAHJONGG", seat, tiles: [...p.rack] });
      kill(s, seat, seat, "FALSE_MAHJONGG");
      return false;
    }
    const byExchange = !w && s.turn.gotJokers > 0 && !s.turn.wasComplete;
    const called = !w && s.turn.via === "CALL" && !byExchange ? p.exposures[p.exposures.length - 1] : null;
    const from = w ? w.from : called ? called.from : -1;
    if (w) {
      p.rack.push(w.tile);
      s.discards[s.discards.length - 1].calledBy = seat;
    }
    const clean = !match.hand.noJokers && match.groups.every((g) => !g.jokers);
    const win = {
      seat,
      handId: match.hand.id,
      handName: callIt(match.hand),
      groups: match.groups,
      points: match.hand.points,
      selfPicked: from < 0,
      byExchange,
      jokerless: clean && (s.options.safetyNet || claim.jokerless === true),
      forgotJokerless: clean && !s.options.safetyNet && claim.jokerless !== true,
      from,
      tile: w ? w.tile : called ? called.tile : byExchange ? JOKER : s.turn.drawn
    };
    p.wins++;
    endHand(s, { kind: "WIN", win, alive: -1, mistakeBy: -1, paid: payments(win) });
    return true;
  }
  function payments(win) {
    const paid = SEATS.map((seat) => seat === win.seat ? 0 : -win.points * (win.from < 0 || seat === win.from ? 2 : 1) * (win.jokerless ? 2 : 1));
    paid[win.seat] = -paid.reduce((a, b) => a + b, 0);
    return paid.map((n) => n || 0);
  }
  function kill(s, seat, by, why) {
    const p = s.seats[seat];
    const card = getCard(s.options.cardId);
    const right = [];
    for (const e of p.exposures) {
      if (openNeeds(card, [...right, e]).length) right.push(e);
      else p.rack.push(...e.tiles);
    }
    p.exposures = right;
    p.dead = true;
    s.events.push({ type: "DIED", seat, by, why });
    const alive = SEATS.filter((x) => !s.seats[x].dead);
    if (alive.length > 1) return;
    const paid = [0, 0, 0, 0];
    if (why === "FALSE_MAHJONGG") {
      const counts = countTiles(p.rack);
      const needs = openNeeds(card, p.exposures);
      const near = closest(needs, counts);
      const points = Math.min(...needs.filter((n) => distance(n, counts) === near).map((n) => n.hand.points));
      paid[seat] = -2 * points;
      paid[alive[0]] = 2 * points;
    }
    endHand(s, { kind: "LAST_ALIVE", win: null, alive: alive[0], mistakeBy: seat, paid });
  }
  function challenge(s, by, target) {
    if (handLooksAlive(viewOf(s, by), target)) {
      const points = challengePoints(s.options.cardId);
      s.seats[by].wrongChallenges++;
      s.seats[by].score -= points;
      s.seats[target].score += points;
      s.events.push({ type: "BAD_CHALLENGE", seat: by, target, points });
      return;
    }
    kill(s, target, by, s.seats[target].exposures.every(isGoodExposure) ? "IMPOSSIBLE" : "BAD_EXPOSURE");
    if (s.result) return;
    if ((s.phase === "TURN" || s.phase === "DRAW") && s.turn.seat === target) nextTurn(s, target);
    else if (s.phase === "CALL") {
      const w = s.window;
      w.asked = w.asked.filter((x) => x !== target);
      if (w.drawNext && nextAlive([...s.seats.map((p, x) => ({ dead: p.dead && x !== target }))], w.from) === target) w.drawNext = false;
      w.answers[target] = null;
    }
  }
  function endHand(s, result) {
    s.window = null;
    s.phase = "HAND_OVER";
    s.result = result;
    s.seats.forEach((p, i) => p.score += result.paid[i]);
    s.history.push({
      east: s.east,
      kind: result.kind,
      winner: result.win?.seat ?? -1,
      handId: result.win?.handId ?? "",
      handName: result.win?.handName ?? "",
      paid: s.seats.map((p, i) => p.score - s.startScores[i])
    });
    s.events.push({ type: "HAND_OVER", result });
  }
  function nextHand(s) {
    if (s.hand >= s.options.hands) {
      s.phase = "MATCH_OVER";
      s.events.push({ type: "MATCH_OVER", winners: winners(s) });
      return;
    }
    s.east = rightOf(s.east);
    deal(s);
  }
  function winners(s) {
    const order = [...SEATS].sort((a, b) => s.seats[b].score - s.seats[a].score || s.seats[b].wins - s.seats[a].wins);
    const top = s.seats[order[0]];
    return order.filter((x) => s.seats[x].score === top.score && s.seats[x].wins === top.wins).sort();
  }

  // engine/mahjongg/engine/invariants.ts
  function assertInvariants(s) {
    const fail = (what) => {
      throw new Error(`mah jongg invariant: ${what} (hand ${s.hand}, ${s.phase})`);
    };
    const loose = s.discards.filter((d) => d.calledBy < 0).map((d) => d.tile);
    const all = [...s.wall, ...loose, ...s.seats.flatMap((p) => [...p.rack, ...p.exposures.flatMap((e) => e.tiles)])];
    if (all.length !== TOTAL_TILES) fail(`${all.length} tiles`);
    const counts = countTiles(all);
    for (let t = 0; t < KINDS; t++) if (counts[t] !== copies(t)) fail(`${counts[t]} of tile ${t}`);
    if (s.seats.reduce((n, p) => n + p.score, 0) !== 0) fail("scores don't add up to 0");
    if (s.hand < 1 || s.hand > s.options.hands) fail("hand number");
    if (s.options.safetyNet && s.seats.some((p) => p.dead)) fail("a dead hand at a safe table");
    const over = s.phase === "HAND_OVER" || s.phase === "MATCH_OVER";
    if (over !== (s.result !== null)) fail("result");
    if (s.phase === "CALL" !== (s.window !== null)) fail("window");
    const passing = s.phase === "CHARLESTON" || s.phase === "VOTE" || s.phase === "COURTESY";
    s.seats.forEach((p, seat) => {
      if (s.options.safetyNet && !p.exposures.every(isGoodExposure)) fail("a wrong exposure at a safe table");
      if (p.dead || over) return;
      const held = p.rack.length + p.exposures.reduce((n, e) => n + e.tiles.length, 0);
      const want = (passing ? seat === s.east : s.phase === "TURN" && s.turn.seat === seat) ? 14 : 13;
      if (held !== want) fail(`seat ${seat} holds ${held}, not ${want}`);
    });
    if ((s.phase === "TURN" || s.phase === "DRAW") && s.seats[s.turn.seat].dead) fail("a dead player's turn");
    if (s.window) {
      if (s.window.tile === JOKER) fail("a window nobody can use");
      if (s.discards[s.discards.length - 1]?.tile !== s.window.tile) fail("the window isn't about the last discard");
      if (s.window.asked.some((x) => x === s.window.from || s.seats[x].dead)) fail("asking the wrong player");
    }
    if (s.phase === "DRAW" && !s.wall.length) fail("nothing to draw");
    if (s.phase !== "MATCH_OVER" && !waitingFor(s).length && !canSettle(s)) fail("nobody can act");
  }

  // engine/mahjongg/engine/advice.ts
  var TUNING = {
    /** A group that can be finished by calling. */
    callable: 7,
    /** A big group in a concealed hand. */
    hidden: 14,
    /** Singles and pairs: only by drawing. */
    real: 13,
    /** Each further copy of the same tile is this much harder again. */
    again: 0.5,
    /** How much points count next to speed. */
    points: 0.35,
    /** What the hands besides the best one add. */
    others: 0.25,
    /** How much better a call must be than waiting. */
    call: 1.35
  };
  var known = /* @__PURE__ */ new WeakMap();
  function outlook(view, exposures = view.seats[view.seat].exposures) {
    const old = exposures === view.seats[view.seat].exposures ? known.get(view) : void 0;
    if (old) return old;
    const { gone, loose } = goneTiles(view);
    const own = exposures.reduce((n, e) => n + e.tiles.filter((t) => t === JOKER).length, 0);
    const none = new Array(KINDS).fill(0);
    const o = {
      view,
      needs: openNeeds(getCard(view.options.cardId), exposures).filter((n) => stillPossible(n, none, gone, loose - own)),
      unseen: unseen(view),
      late: 1 / Math.min(1, 0.15 + view.wallCount / 85)
    };
    if (exposures === view.seats[view.seat].exposures) known.set(view, o);
    return o;
  }
  var gap = new Float64Array(16);
  function promise(o, need, counts) {
    let p = need.hand.points ** TUNING.points;
    let gaps = 0;
    const kReal = TUNING.real * o.late;
    const kBig = (need.hand.concealed ? TUNING.hidden : TUNING.callable) * o.late;
    const jokersOut = 0.5 * o.unseen[JOKER];
    for (let i = 0; i < need.tiles.length; i++) {
      const t = need.tiles[i];
      const have = counts[t];
      const real = need.real[i];
      let left = o.unseen[t];
      let nth = 1;
      for (let m = real - have; m > 0; m--, left--, nth += TUNING.again) {
        if (left <= 0) return 0;
        p *= left / (left + kReal * nth);
      }
      for (let m = need.any[i] - Math.max(0, have - real); m > 0; m--, left--, nth += TUNING.again) {
        const reach = Math.max(left, 0) + jokersOut;
        gap[gaps++] = reach / (reach + kBig * nth);
      }
    }
    for (let j = Math.min(counts[JOKER], gaps); j > 0; j--) {
      let worst = 0;
      for (let i = 1; i < gaps; i++) if (gap[i] < gap[worst]) worst = i;
      gap[worst] = 1;
    }
    for (let i = 0; i < gaps; i++) p *= gap[i];
    return p;
  }
  var REACH = 2;
  function rackValue(o, counts) {
    return valuesWithout(o, counts, [])[0];
  }
  function valuesWithout(o, counts, kinds) {
    const near = o.needs.map((n) => distance(n, counts));
    const limit = near.reduce((a, b) => Math.min(a, b), 14) + REACH;
    const sum = new Array(kinds.length + 1).fill(0);
    const top = new Array(kinds.length + 1).fill(0);
    const less = [...counts];
    for (let i = 0; i < o.needs.length; i++) {
      if (near[i] > limit) continue;
      const need = o.needs[i];
      const p = promise(o, need, counts);
      for (let k = 0; k <= kinds.length; k++) {
        let q = p;
        if (k) {
          const t = kinds[k - 1];
          const at = need.tiles.indexOf(t);
          if (at >= 0 && counts[t] <= need.real[at] + need.any[at]) {
            less[t]--;
            q = promise(o, need, less);
            less[t]++;
          }
        }
        sum[k] += q;
        if (q > top[k]) top[k] = q;
      }
    }
    return sum.map((x, k) => top[k] + TUNING.others * (x - top[k]));
  }
  function rateDiscards(o, rack) {
    const kinds = [...new Set(rack)].filter((t) => t !== JOKER);
    const values = valuesWithout(o, countTiles(rack), kinds);
    return kinds.map((tile, i) => ({ tile, value: values[i + 1] })).sort((a, b) => b.value - a.value || a.tile - b.tile);
  }
  function bestHands(view, limit = 5) {
    const o = outlook(view);
    const counts = countTiles(view.rack);
    const best = /* @__PURE__ */ new Map();
    for (const need of o.needs) {
      const value = promise(o, need, counts);
      const old = best.get(need.hand.id);
      if (value > 0 && (!old || value > old.value)) best.set(need.hand.id, { need, value });
    }
    const list = [...best.values()].sort((a, b) => b.value - a.value).slice(0, limit);
    const top = list[0]?.value ?? 1;
    return list.map(({ need, value }) => explain(view, o, need, Math.max(1, Math.round(100 * value / top))));
  }
  function explain(view, o, need, score) {
    const counts = countTiles(view.rack);
    const shown = [...view.seats[view.seat].exposures];
    const groups = need.way.groups.map((g) => {
      const i = shown.findIndex((e2) => e2.tile === g.tile && e2.tiles.length === g.count);
      const e = i < 0 ? null : shown.splice(i, 1)[0];
      return { ...g, have: e ? g.count : 0, jokers: e ? e.tiles.filter((t) => t === JOKER).length : 0, exposed: !!e };
    });
    const open = groups.filter((g) => !g.exposed);
    for (const g of [...open].sort((a, b) => Number(a.count >= 3) - Number(b.count >= 3))) {
      g.have = Math.min(g.count, counts[g.tile]);
      counts[g.tile] -= g.have;
    }
    for (const g of open) {
      if (g.count < 3) continue;
      g.jokers = Math.min(g.count - g.have, counts[JOKER]);
      counts[JOKER] -= g.jokers;
      g.have += g.jokers;
    }
    const missing = [];
    for (const g of open) {
      if (g.have === g.count) continue;
      const jokerOk = g.count >= 3;
      const same = missing.find((m) => m.tile === g.tile && m.jokerOk === jokerOk);
      if (same) same.count += g.count - g.have;
      else missing.push({ tile: g.tile, count: g.count - g.have, jokerOk, unseen: o.unseen[g.tile] });
    }
    const away = missing.reduce((n, m) => n + m.count, 0);
    if (getCard(view.options.cardId).secret) {
      const why = away ? `You need ${countWord(away, "more tile")}. Read that line on your card.` : "It's complete!";
      return { hand: need.hand, way: need.way, groups, distance: away, missing, score, why };
    }
    const jokers = groups.reduce((n, g) => n + g.jokers, 0);
    const bits = [away === 0 ? "It's complete!" : `You need ${countWord(away, "more tile")}.`];
    const scarce = missing.find((m) => m.unseen <= m.count && (!m.jokerOk || m.unseen < m.count));
    if (away && scarce) bits.push(scarce.unseen < scarce.count ? `Only a joker can finish the ${tileName(scarce.tile)}s now.` : `Watch out: hardly any ${tileName(scarce.tile)}s are left.`);
    else if (missing.length && missing.every((m) => m.jokerOk) && !need.hand.concealed) bits.push("Jokers and called tiles can fill every gap.");
    else if (missing.some((m) => !m.jokerOk)) bits.push("Its pairs or singles can't use jokers.");
    if (jokers && away) bits.push(`${jokers === 1 ? "Your joker is" : "Your jokers are"} already working in it.`);
    if (need.hand.concealed) bits.push("It's concealed: you can only call the last tile.");
    return { hand: need.hand, way: need.way, groups, distance: away, missing, score, why: bits.join(" ") };
  }
  var countWord = (n, noun) => `${NUMBER_WORDS[n] ?? n} ${noun}${n === 1 ? "" : "s"}`;
  var listWords = (words2) => words2.length < 2 ? words2[0] ?? "" : `${words2.slice(0, -1).join(", ")} and ${words2[words2.length - 1]}`;
  function tileAdvice(view) {
    const { secret } = getCard(view.options.cardId);
    const hands = bestHands(view, 4);
    const counts = countTiles(view.rack);
    return [...new Set(view.rack)].map((tile) => {
      if (tile === JOKER) return { tile, verdict: "keep", usedBy: [], why: "Always keep a joker. It can be any tile in a group of three or more." };
      const using = hands.filter((h) => h.groups.some((g) => g.tile === tile && !g.exposed));
      const usedBy = using.map((h) => h.hand);
      if (!using.length) return { tile, verdict: "let go", usedBy, why: "None of your best hands use it." };
      const wants = (h) => h.groups.reduce((n, g) => n + (g.tile === tile && !g.exposed ? g.count : 0), 0);
      if (using.includes(hands[0])) {
        const extra = counts[tile] - wants(hands[0]);
        if (extra > 0 && secret) return { tile, verdict: "maybe", usedBy, why: `You have more of these than ${callIt(hands[0].hand)} can use.` };
        if (extra > 0) return { tile, verdict: "maybe", usedBy, why: `${hands[0].hand.name} only needs ${NUMBER_WORDS[wants(hands[0])]}, so you have ${NUMBER_WORDS[extra]} to spare.` };
        return { tile, verdict: "keep", usedBy, why: using.length > 1 ? `Part of ${listWords(using.map((h) => callIt(h.hand)))}.` : `Part of ${callIt(using[0].hand)}, your best hand.` };
      }
      return { tile, verdict: "maybe", usedBy, why: `Not in your best hand, but ${listWords(using.map((h) => callIt(h.hand)))} could use it.` };
    });
  }
  var guesses = /* @__PURE__ */ new WeakMap();
  function couldBeMaking(view) {
    let all = guesses.get(view);
    if (!all) {
      const { gone, loose } = goneTiles(view);
      const none = new Array(KINDS).fill(0);
      all = view.seats.map((p, seat) => {
        if (seat === view.seat || p.dead) return [];
        const own = p.exposures.reduce((n, e) => n + e.tiles.filter((t) => t === JOKER).length, 0);
        return openNeeds(getCard(view.options.cardId), p.exposures).filter((n) => stillPossible(n, none, gone, loose - own));
      });
      guesses.set(view, all);
    }
    return all;
  }
  function discardRisk(view, tile) {
    if (tile === JOKER) return { level: "safe", amount: 0, seats: [], why: "Nobody can call a joker. It's the safest discard, but also your most useful tile." };
    const making = couldBeMaking(view);
    let amount = 0;
    let worst = null;
    const seats = [];
    view.seats.forEach((p, seat) => {
      if (seat === view.seat || p.dead) return;
      const shown = p.exposures.reduce((n, e) => n + e.tiles.length, 0);
      const open = making[seat];
      if (!open.length) return;
      const share = open.filter((n) => n.tiles.includes(tile)).length / open.length;
      const ready = Math.min(1, (shown / 11) ** 2 + Math.max(0, 0.35 * (1 - view.wallCount / 60)));
      const danger = share * ready;
      if (share > 0 && shown > 0) seats.push(seat);
      amount = 1 - (1 - amount) * (1 - danger);
      if (!worst || danger > worst.share * Math.min(1, (worst.shown / 11) ** 2)) worst = { seat, share, shown };
    });
    const out = copies(tile) - unseen(view)[tile];
    if (out >= copies(tile) - 1) amount *= 0.35;
    const level = amount < 0.03 ? "safe" : amount < 0.12 ? "low" : amount < 0.35 ? "medium" : "high";
    const w = worst;
    const name = w && w.shown ? view.seats[w.seat].name : "";
    const why = level === "safe" ? "Very unlikely to help anyone right now." : name && getCard(view.options.cardId).secret ? `${name} has shown ${countWord(w.shown, "tile")} and may be waiting for it.` : name && w.share > 0 ? `${name} has shown ${countWord(w.shown, "tile")}, and ${w.share > 0.6 ? "most" : w.share > 0.25 ? "some" : "a few"} of the hands that fit use this one.` : view.wallCount < 40 ? "It's late, so somebody may be waiting for it." : "Nobody has shown much yet.";
    return { level, amount, seats, why };
  }
  var HELPER_STYLE = { care: 0.8 };
  function suggestPass(view) {
    const blind = BLIND_PASSES.includes(view.charlestonStep);
    const { tiles, losses } = leastUseful(view, 3);
    let n = 3;
    if (blind) while (n > 0 && losses[n - 1] > 0.35) n--;
    const pass = tiles.slice(0, n);
    const names = listWords(pass.map((t) => countName(t, 1)));
    const why = n === 3 ? `Your best hands need ${names} the least.` : n === 0 ? "Everything you have is useful. Pass blind: send the arriving tiles straight on." : `Your other tiles all help you. Pass ${names} and let ${n === 2 ? "one arriving tile" : "two arriving tiles"} go on unseen.`;
    return { action: { type: "PASS", tiles: pass }, why };
  }
  function leastUseful(view, n) {
    const o = outlook(view);
    let rack = view.rack;
    const start2 = rackValue(o, countTiles(rack)) || 1e-9;
    let before = start2;
    const tiles = [];
    const losses = [];
    while (tiles.length < n) {
      const pick = rateDiscards(o, rack)[0];
      if (!pick) break;
      tiles.push(pick.tile);
      losses.push(1 - pick.value / (before || 1e-9));
      before = pick.value;
      rack = without(rack, [pick.tile]);
    }
    return { tiles, losses };
  }
  function suggestVote(view) {
    const { losses } = leastUseful(view, 3);
    const again = losses.reduce((a, b) => a + b, 0) < 0.75;
    return {
      action: { type: "VOTE", again },
      why: again ? "You still have tiles you don't need, so three more passes should help." : "Your tiles work well together. Passing more would break them up."
    };
  }
  function suggestCourtesy(view) {
    const { tiles, losses } = leastUseful(view, 3);
    let n = 0;
    while (n < 3 && losses[n] < 0.2) n++;
    const pass = tiles.slice(0, n);
    return {
      action: { type: "COURTESY", tiles: pass },
      why: n ? `You can spare ${listWords(pass.map((t) => countName(t, 1)))}.` : "You don't have a tile to spare, so pass none."
    };
  }
  var NO_RISK = { level: "safe", amount: 0, seats: [], why: "" };
  function rankDiscards(view, style = HELPER_STYLE) {
    const o = outlook(view);
    const rated = rateDiscards(o, view.rack);
    const top = rated[0]?.value || 1e-9;
    const near = closest(o.needs, countTiles(view.rack));
    const care = style.care * (0.35 + 0.16 * Math.min(near, 6));
    return rated.map(({ tile, value }) => ({ tile, value: value / top, risk: care ? discardRisk(view, tile) : NO_RISK })).sort((a, b) => b.value - care * b.risk.amount - (a.value - care * a.risk.amount));
  }
  function suggestDiscard(view, style = HELPER_STYLE) {
    const list = rankDiscards(view, style);
    const pick = list[0];
    if (!pick) return { action: { type: "DISCARD", tile: JOKER }, why: "You only have jokers left to discard.", risk: discardRisk(view, JOKER) };
    const useful = [...list].sort((a, b) => b.value - a.value)[0];
    const why = !outlook(view).needs.length ? "The tiles for every hand you could make are gone, so you can't win this one. Just throw what helps the others least." : useful.tile !== pick.tile && useful.risk.amount > pick.risk.amount ? `You need the ${tileName(useful.tile)} even less, but that one could help ${useful.risk.seats.length ? listWords(useful.risk.seats.map((s) => view.seats[s].name)) : "somebody"}. This is safer.` : bestHands(view, 3).every((h) => !h.groups.some((g) => g.tile === pick.tile && !g.exposed)) ? "None of your best hands need it." : "Of all your tiles, you'll miss this one least.";
    return { action: { type: "DISCARD", tile: pick.tile }, why, risk: pick.risk };
  }
  function claimFor(win) {
    const jokerless = !win.hand.noJokers && win.groups.every((g) => !g.jokers);
    return { type: "MAHJONGG", handId: win.hand.id, ...jokerless ? { jokerless } : {} };
  }
  var sayIt = (win) => claimFor(win).jokerless ? "Say mah jongg, and say jokerless too: that doubles the points!" : "That's mah jongg!";
  function callAdvice(view, eager = 1) {
    const win = winningMatch(view);
    if (view.phase !== "CALL" || !view.window || view.window.from === view.seat) return null;
    if (win) return { action: claimFor(win), worthIt: true, givesUp: [], why: `It completes ${callIt(win.hand)}. ${sayIt(win)}` };
    const options = callOptions(view);
    if (!options.length) return null;
    const { tile, from } = view.window;
    const now = outlook(view);
    const before = rackValue(now, countTiles(view.rack));
    let best = null;
    for (const tiles of options) {
      const exposures = [...view.seats[view.seat].exposures, { tile, tiles: [tile, ...tiles], from }];
      const o = outlook({ ...view, discards: view.discards.slice(0, -1) }, exposures);
      const rest = without(view.rack, tiles);
      const value = rateDiscards(o, rest)[0]?.value ?? 0;
      if (!best || value > best.value) best = { tiles, value, needs: o.needs, away: closest(o.needs, countTiles(rest)) };
    }
    const left = new Set(best.needs.map((n) => n.hand.id));
    const givesUp = bestHands(view, 4).filter((h) => !left.has(h.hand.id)).map((h) => h.hand);
    const worthIt = best.value * eager > before * TUNING.call;
    const size = NUMBER_WORDS[best.tiles.length + 1];
    const lost = givesUp.length ? ` It gives up ${listWords(givesUp.map(callIt))}.` : "";
    return {
      action: worthIt ? { type: "CALL", tiles: best.tiles } : { type: "SKIP" },
      worthIt,
      givesUp,
      why: worthIt ? `Call it for a group of ${size}: ${best.away < closest(now.needs, countTiles(view.rack)) ? "that brings you closer" : "that suits your most promising hands"}.${lost}` : `Let it go. You could make a group of ${size}, but it wouldn't help your best hands enough.${lost}`
    };
  }
  function exchangeAdvice(view) {
    const o = outlook(view);
    const now = rackValue(o, countTiles(view.rack));
    return exchangeOptions(view).map((action) => {
      const value = rackValue(o, countTiles([...without(view.rack, [action.tile]), JOKER]));
      const whose = action.seat === view.seat ? "your own rack" : `${view.seats[action.seat].name}'s rack`;
      const worthIt = value >= now;
      const why = worthIt ? `Give your ${tileName(action.tile)} and take the joker from ${whose}. A joker fits more hands.` : `You could take the joker from ${whose}, but your best hand needs that real ${tileName(action.tile)}.`;
      return { action, worthIt, why, value };
    }).sort((a, b) => b.value - a.value).map(({ action, worthIt, why }) => ({ action, worthIt, why }));
  }
  function suggest(view, style = HELPER_STYLE) {
    const s = view.asked ? suggestion(view, style) : null;
    return s && { action: s.action, why: s.why };
  }
  function suggestion(view, style) {
    switch (view.phase) {
      case "CHARLESTON":
        if (!whyNot(view, { type: "MAHJONGG" })) return { action: claimFor(winningMatch(view)), why: "You were dealt a complete hand. That almost never happens!" };
        return suggestPass(view);
      case "VOTE":
        return suggestVote(view);
      case "COURTESY":
        return suggestCourtesy(view);
      case "CALL":
        return callAdvice(view) ?? { action: { type: "SKIP" }, why: "You can't use this tile." };
      case "DRAW":
        return { action: { type: "DRAW" }, why: "Nobody took the discard. Draw your tile from the wall." };
      case "TURN": {
        const win = winningMatch(view);
        if (win) return { action: claimFor(win), why: `Your 14 tiles make ${callIt(win.hand)}. ${sayIt(win)}` };
        const swap = exchangeAdvice(view).find((x) => x.worthIt);
        return swap ?? suggestDiscard(view, style);
      }
      case "HAND_OVER":
        return { action: { type: "READY" }, why: "On to the next hand." };
      default:
        return null;
    }
  }
  return __toCommonJS(entry_exports);
})();
