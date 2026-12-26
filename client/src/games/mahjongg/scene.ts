/** Drawing the table: every part is a piece of HTML made from the picture and the plan. */
import { MahjonggEngine as M } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import { listed } from "./controls.js";
import type { Box, Plan, Spot } from "./layout.js";
import { fromMe, type Picture, seenTiles, WHERE } from "./picture.js";
import { face, type Mood } from "./people.js";
import { BACK, capital, groupTiles, inOrder, tileHtml } from "./tiles.js";

export const ART = "/games/mahjongg";
export const at = (b: Box | Spot, more = ""): string => `style="left:${b[0]}px;top:${b[1]}px;${b.length > 2 ? `width:${b[2]}px;height:${b[3]}px;` : ""}${more}"`;
export const btn = (go: string, label: string, look = "", data = ""): string => `<button type="button" class="btn ${look}" data-go="${go}" ${data}>${label}</button>`;
/** "+25", "−50". */
export const signed = (n: number): string => (n > 0 ? `+${n}` : n < 0 ? `−${-n}` : "0");

const place = (p: Plan, picture: string): string =>
  `background-image:url(${ART}/${picture}.webp);background-size:${p.shape === "wide" || p.shape === "low" ? `auto ${p.bg.h}px;background-position:50% ${p.bg.y}px` : `100% auto;background-position:0 ${p.bg.y}px`}`;
/** The terrace. After a win the light turns golden: the same view, painted in the evening, comes up over it. */
export function backdrop(p: Plan, evening: "" | "coming" | "here" = ""): string {
  const gold = !evening ? "" : p.shape === "low" ? `<div class="dusk ${evening === "here" ? "set" : ""}"></div>` : `<div class="bg evening ${evening === "here" ? "set" : ""}" style="${place(p, `evening_${p.shape}`)}"></div>`;
  return `<div class="bg" style="${place(p, `terrace_${p.shape}`)}"></div>${gold}
    <img class="frond" src="${ART}/fronds.webp" alt="">${p.shape === "ipad" ? `<div class="edge" style="top:${p.rack[1] + p.w * 0.62}px;height:${p.w * 2}px"></div>` : ""}`;
}

const ICON = {
  menu: '<path d="M5 8h14M5 12h14M5 16h14"/>',
  card: '<path d="M5 4h9l5 5v11H5zM14 4v5h5M8 13h8M8 16.500h6"/>',
  help: '<path d="M8.500 9a3.500 3.500 0 1 1 5.200 3.100c-1.200.7-1.700 1.300-1.700 2.900M12 18.600v.2"/>',
  back: '<path d="M14.500 6 8.500 12l6 6"/>',
};
export const round = (go: string, icon: keyof typeof ICON, label: string, spot?: Spot): string =>
  `<button type="button" class="round" data-go="${go}" aria-label="${label}" ${spot ? at(spot) : ""}><svg viewBox="0 0 24 24" aria-hidden="true">${ICON[icon]}</svg></button>`;
export const corners = (p: Plan): string => round("menu", "menu", "Menu", p.corners.menu) + round("card", "card", "The card", p.corners.card) + round("help", "help", "Quick help", p.corners.help);

/** How a computer player looks right now. */
export function moodOf(pic: Picture, seat: M.Seat, over: boolean): Mood {
  if (over) return pic.result?.win ? (pic.result.win.seat === seat ? "delighted" : "rueful") : "calm";
  if (pic.seats[seat]!.dead) return "rueful";
  return !pic.live && pic.phase === "TURN" && pic.turn === seat ? "thinking" : "calm";
}

/** The small line on a place card: what matters most about this player now. */
function standing(pic: Picture, seat: M.Seat, over: boolean): string {
  const s = pic.seats[seat]!;
  if (over) return `${s.score < 0 ? `−${-s.score}` : s.score} pts`;
  if (s.dead) return "out";
  if (s.away) return "away";
  if (pic.phase === "CHARLESTON" || pic.phase === "COURTESY" || pic.phase === "VOTE") return s.choosing ? "choosing" : "ready";
  return WHERE[fromMe(pic.me, seat)];
}

export function seatHtml(p: Plan, pic: Picture, seat: M.Seat, over: boolean): string {
  const tipped = over && pic.result?.win?.seat === seat; // those tiles lie on the table now
  const s = tipped ? { ...pic.seats[seat]!, exposures: [], count: 0 } : pic.seats[seat]!;
  const rel = fromMe(pic.me, seat) as 1 | 2 | 3;
  const { x, y, at: side } = p.seats[rel];
  const on = !over && (pic.live ? pic.live.from === seat : (pic.phase === "TURN" || pic.phase === "DRAW") && pic.turn === seat);
  const groups = s.exposures.map((e) => groupTiles(e.tiles));
  const label = `${escapeHtml(s.name)}, ${WHERE[rel]}, ${standing(pic, seat, over)}. ${groups.length ? `Showing ${groups.map((g) => g.map(M.tileName).join(", ")).join("; ")}` : "Nothing showing"}`;
  const portrait = p.walls && s.computer ? face(s.name, moodOf(pic, seat, over)) : "";
  const name = `<span class="nm ${on ? "on" : ""} ${portrait ? "painted" : ""}" style="max-width:${p.shape === "tall" ? Math.max(70, p.W - 14.9 * p.mw - 34) : p.shape === "low" ? 80 : portrait ? 172 : 130}px">${portrait}<b>${escapeHtml(s.name)}</b>${pic.east === seat ? '<em aria-label="East">E</em>' : ""}<small>${standing(pic, seat, over)}</small></span>`;
  const back = tileHtml(BACK).repeat(Math.max(0, s.count));
  if (side === "side") {
    const right = rel === 1;
    const bw = 22;
    const height = p.row - 12 - y;
    const room = height - (p.sw * 1.34 + 9) * 2 - 42;
    const edge = right ? "right" : "left";
    return `<button type="button" class="seat" data-seat="${seat}" aria-label="${label}" style="${edge}:26px;top:${y}px;width:${p.W * 0.215}px;height:${height}px;display:block">
      <span class="shelf slant" ${tipped ? "hidden" : ""} style="--w:${bw}px;--g:.5px;position:absolute;left:0;top:0;width:${s.count * (bw + 0.5) + 9}px;transform-origin:0 0;transform:${slant(p, s.count, bw, room, right)}">${back}</span>
      <span class="under" style="${edge}:0;top:${room + 4}px;align-items:flex-${right ? "end" : "start"}">${name}<span class="exs" style="--w:${p.sw}px;justify-content:flex-${right ? "end" : "start"}">${groups.map((g) => `<span class="grp">${g.map((t) => tileHtml(t, { lie: true, quiet: true })).join("")}</span>`).join("")}</span></span></button>`;
  }
  const up = groups.map((g) => g.map((t) => tileHtml(t, { quiet: true })).join("")).join('<span class="gap"></span>');
  const place = side === "center" ? `left:${x}px;transform:translateX(-50%)` : side === "right" ? `right:${p.W - x}px;flex-direction:row-reverse` : `left:${x}px`;
  return `<button type="button" class="seat" data-seat="${seat}" aria-label="${label}" style="top:${y}px;${place}">${name}<span class="shelf" style="--w:${p.mw}px;--g:.6px${s.count + s.exposures.length ? "" : `;width:${13 * (p.mw + 0.6) + p.mw * 0.4}px`}">${up}${up && back ? '<span class="gap"></span>' : ""}${back}</span></button>`;
}

/** The racks at the sides run away from you, as in the painting. */
function slant(p: Plan, n: number, bw: number, H: number, right: boolean): string {
  const w = n * (bw + 0.5) + 9;
  const h = bw * 1.25;
  const W = p.W * 0.215;
  const f = Math.max(0.12, n / 13);
  const m = Math.max(0.75, Math.min(1, H / 215));
  const near = h * 2 * m;
  const far = h * 1.02 * m;
  const X = W * 0.7;
  const y0 = H - near - 9 * m;
  // Fewer tiles make a shorter rack, from the near end.
  const xe = 14 + (X - 14) * f;
  const ye = y0 * (1 - f);
  const he = near + (far - near) * f;
  const q: Spot[] = right ? [[W - xe, ye], [W - 14, y0], [W - 14, y0 + near], [W - xe, ye + he]] : [[14, y0], [xe, ye], [xe, ye + he], [14, y0 + near]];
  return `matrix3d(${quadMatrix(w, h, q)})`;
}
/** The matrix that puts a w by h box onto four points. */
function quadMatrix(w: number, h: number, to: Spot[]): string {
  const from: Spot[] = [[0, 0], [w, 0], [w, h], [0, h]];
  const m: number[][] = [];
  from.forEach(([a, c], i) => {
    const [d, e] = to[i]!;
    m.push([a, c, 1, 0, 0, 0, -d * a, -d * c, d], [0, 0, 0, a, c, 1, -e * a, -e * c, e]);
  });
  for (let i = 0; i < 8; i++) {
    let k = i;
    for (let j = i; j < 8; j++) if (Math.abs(m[j]![i]!) > Math.abs(m[k]![i]!)) k = j;
    [m[i], m[k]] = [m[k]!, m[i]!];
    for (let j = 0; j < 8; j++) {
      if (j === i) continue;
      const f = m[j]![i]! / m[i]![i]!;
      for (let l = i; l < 9; l++) m[j]![l]! -= f * m[i]![l]!;
    }
  }
  const v = m.map((r, i) => r[8]! / r[i]!);
  return [v[0], v[3], 0, v[6], v[1], v[4], 0, v[7], 0, 0, 1, 0, v[2], v[5], 0, 1].map((x) => Number(x!.toFixed(7))).join();
}

// ---- used tiles ---------------------------------------------------------------------

const ROWS: readonly M.Tile[] = [...[0, 9, 18].flatMap((s, i) => [...Array(9).keys()].map((n) => s + n).concat(M.dragonOf(M.SUITS[i]!))), ...M.WINDS, M.FLOWER, M.JOKER];
const LETTER: Record<number, string> = { 27: "N", 28: "E", 29: "W", 30: "S", 31: "G", 32: "R", 33: "0", 34: "F", 35: "J" };
const COLOR = (t: M.Tile): string => (t < 9 || t === M.GREEN ? "b" : t < 18 || t === M.RED ? "c" : t < 27 || t === M.WHITE ? "d" : "");

export function floorHtml(p: Plan, pic: Picture, loose: boolean, canDraw: boolean): string {
  const [x, y, w, h] = p.floor;
  const words = canDraw ? "Tap the wall" : `${pic.wall} in the wall`;
  const pile = p.walls ? "" : `<span class="stack" style="--w:21px">${[0, 1, 2].map((i) => tileHtml(BACK, { style: `left:${i * 12}px;top:${i % 2}px` })).join("")}</span>`;
  const wall = `<button type="button" class="wall ${canDraw ? "go" : ""}" ${canDraw ? 'data-go="draw"' : "disabled"} aria-label="${pic.wall} tiles in the wall">${pile}<span>${words}</span></button>`;
  const used = pic.discards.filter((d, i) => d.calledBy < 0 && !(pic.live && i === pic.discards.length - 1));
  if (loose) {
    const wide = p.shape === "wide";
    const tw = Math.min(wide ? 37 : 40, h / 4.6);
    const X = wide ? p.W * 0.47 : w;
    const cols = Math.floor((X - 20) / (tw * 1.26));
    const down = Math.min(tw * 1.42, (h - tw * 1.3) / 3);
    const tiles = used.map((d, i) => {
      const { col, row, layer, a, b, c } = scatter(i, cols);
      const half = layer % 2 ? 0.5 : 0;
      return tileHtml(d.tile, { face: "p", lie: true, data: `data-used="${d.tile}"`, style: `left:${10 + (Math.min(cols - 1, col + half)) * tw * 1.26 + a * 7}px;top:${Math.min(3, row + half) * down + b * 7}px;transform:rotate(${c * 30 - 15}deg)` });
    });
    return `<div class="loose" style="left:${p.W / 2 - X / 2}px;top:${y}px;width:${X}px;height:${h}px;--w:${tw}px">${tiles.join("")}</div>
      <div class="floor" style="left:${wide ? p.note[0] + p.note[2] + 8 : p.W - 146}px;top:${wide ? p.note[1] + 14 : p.mine[1] + 4}px;width:140px;height:40px;grid-template-columns:repeat(4,1fr)">${wall}</div>`;
  }
  const seen = seenTiles(pic);
  const cells = ROWS.map((t) => {
    const n = seen[t]!;
    return `<span class="ce ${COLOR(t)}" data-cell="${t}" role="img" aria-label="${M.tileName(t)}: ${n} used">${n ? `${tileHtml(t, { lie: true, quiet: true })}<s>${"<i></i>".repeat(Math.min(n, 8))}</s>` : `<u>${LETTER[t] ?? (t % 9) + 1}</u>`}</span>`;
  });
  return `<div class="floor" data-go="used" style="left:${x}px;top:${y}px;width:${w}px;height:${h}px;--w:${p.fw}px;grid-auto-rows:${h / 4}px">${cells.join("")}${wall}</div>`;
}

const slots = new Map<number, { i: number; a: number; b: number; c: number }[]>();
/** Where the i-th loose tile lands: from the middle outwards, then a second layer between the first. It never moves again. */
function scatter(i: number, cols: number): { col: number; row: number; layer: number; a: number; b: number; c: number } {
  const n = cols * 4;
  let list = slots.get(cols);
  if (!list) {
    let r = 5;
    const next = () => (r = (r * 16807) % 2147483647) / 2147483647;
    list = Array.from({ length: n }, (_, k) => ({ i: k, far: Math.hypot((k % cols) - cols / 2 + 0.5, (Math.floor(k / cols) - 1.5) * 1.8) + next() * 2.4, a: next(), b: next(), c: next() })).sort((x, y) => x.far - y.far);
    slots.set(cols, list);
  }
  const s = list[i % n]!;
  return { col: s.i % cols, row: Math.floor(s.i / cols), layer: Math.floor(i / n), a: s.a, b: s.b, c: s.c };
}

// ---- my side ----------------------------------------------------------------------------

export function mineHtml(p: Plan, groups: readonly M.Exposure[], canChange: boolean): string {
  const last = groups.length - 1;
  return `<div class="mine" ${at(p.mine, `--w:${p.mineW}px`)}>${groups
    .map((e, i) => {
      const tiles = groupTiles(e.tiles).map((t) => tileHtml(t, { lie: true, quiet: true })).join("");
      const say = `Your group: ${groupTiles(e.tiles).map(M.tileName).join(", ")}`;
      return canChange && i === last ? `<button type="button" class="grp change" data-go="change" aria-label="${say}. Change it">${tiles}</button>` : `<span class="grp" role="img" aria-label="${say}">${tiles}</span>`;
    })
    .join("")}</div>`;
}

export interface RackLook {
  picked: readonly number[];
  can: boolean;
  words: boolean;
  /** Small paper ribbons, by place in the rack. */
  ribbons: ReadonlyMap<number, string>;
}
export function rackHtml(p: Plan, tiles: readonly M.Tile[], o: RackLook): string {
  const each = tiles.map((t, i) => {
    const up = o.picked.includes(i);
    const rib = o.ribbons.get(i);
    return `<button type="button" data-i="${i}" class="${up ? "up" : ""}" aria-pressed="${up}" aria-label="${M.tileName(t)}${rib ? `, ${rib}` : ""}" ${o.can ? "" : 'aria-disabled="true"'}>${tileHtml(t, { face: o.words ? "l" : "p", quiet: true, ...(rib && !up ? { ribbon: rib } : {}) })}</button>`;
  });
  const cut = p.rows === 2 ? Math.ceil(Math.max(13, tiles.length) / 2) : 99;
  const across = p.rows === 2 ? 7 : Math.max(13, tiles.length);
  const shelf = (list: string[]) => `<div class="shelf" style="--w:${p.w}px;--g:${p.gap}px;width:${across * (p.w + p.gap) + p.w * 0.36}px;justify-content:${p.rows === 2 ? "flex-start" : "center"}">${list.join("")}</div>`;
  return `<div class="rack" role="group" aria-label="Your tiles" style="left:0;top:${p.rack[1]}px;width:${p.W}px;row-gap:${p.rows === 2 ? p.w * 0.36 + 7 : 0}px;align-content:start">${shelf(each.slice(0, cut))}${p.rows === 2 ? shelf(each.slice(cut)) : ""}</div>`;
}

// ---- the end of a hand ---------------------------------------------------------------------

/** "Junie put down the last tile and pays 50. Mae and Otis pay 25 each." */
export function whoPays(r: M.HandResult, names: readonly string[], me: M.Seat): string {
  const say = (seat: M.Seat) => (seat === me ? "you" : names[seat]!);
  const pay = (seats: M.Seat[], n: number) => `${capital(listed(seats.map(say)))} ${seats.length > 1 || seats[0] === me ? "pay" : "pays"} ${n}${seats.length > 1 ? " each" : ""}.`;
  const seats = [0, 1, 2, 3].filter((s) => r.paid[s]! < 0);
  const w = r.win;
  if (!w) return seats.map((s) => pay([s], -r.paid[s]!)).join(" ");
  const rest = seats.filter((s) => s !== w.from);
  const first = w.from >= 0 ? `${capital(say(w.from))} put down the last tile and ${w.from === me ? "pay" : "pays"} ${-r.paid[w.from]!}. ` : `${w.byExchange ? "The last tile came from a joker swap" : "The last tile came from the wall"}, so everyone pays double. `;
  return first + [...new Set(rest.map((s) => -r.paid[s]!))].map((n) => pay(rest.filter((s) => -r.paid[s]! === n), n)).join(" ");
}

export function overHtml(p: Plan, pic: Picture, fresh: boolean, buttons: string, note: string): string {
  const r = pic.result;
  if (!r) return "";
  const names = pic.seats.map((s) => s.name);
  const { shape } = p;
  const top = shape === "low" ? 58 : shape === "wide" ? p.far + 16 : p.seats[1].y + p.mw * 1.25 + 22;
  // Stay on the cloth: not across the table's painted edge.
  const bottom = shape === "ipad" ? p.H - p.rack[1] - p.w * 0.62 + 14 : 0;
  const big = shape === "low" ? 44 : shape === "tall" ? p.W * 0.145 : shape === "ipad" ? 96 : Math.min(104, p.H * 0.12);
  const w = r.win;
  if (!w) {
    const title = r.kind === "WALL" ? "A wall game" : "Hand over";
    const text = r.kind === "WALL" ? "The tiles ran out and nobody won, so nobody pays." : `Only ${r.alive === pic.me ? "you are" : `${escapeHtml(names[r.alive]!)} is`} still in. ${escapeHtml(whoPays(r, names, pic.me))}`;
    return `<div class="win quiet ${fresh ? "" : "still"}" style="--big:${big * 0.8}px;top:${top}px;bottom:${bottom}px"><h1>${title}</h1><div class="orn"></div><div class="tale">${text}${note ? `<br>${note}` : ""}</div><div class="go">${buttons}</div></div>`;
  }
  const tw = shape === "tall" ? Math.min(46, (p.W - 46) / 7.5, ((p.H - top - big - 240) / 3 - 12) / 1.25) : shape === "low" ? Math.min(48, (p.W - 60) / 16) : shape === "ipad" ? Math.min(72, (p.W - 90) / 7.6) : Math.min(64, (p.W * 0.68) / 15.5, p.H * 0.085);
  let i = 0;
  const hand = w.groups.map((g) => `<span class="grp">${Array.from({ length: g.count }, (_, k) => tileHtml(k < g.count - g.jokers ? g.tile : M.JOKER, { face: "p", lie: true, style: `--i:${i++}` })).join("")}</span>`).join("");
  const petals = Array.from({ length: 12 }, (_, k) => `<i class="petal" style="--p:${k % 5};left:${(k * 37 + 9) % 100}%;--s:${9 + ((k * 5) % 8)}px;--d:${(9 + ((k * 1.7) % 6)).toFixed(1)}s;--l:${((k * 1.9) % 9).toFixed(1)}s;--x:${(k % 2 ? -1 : 1) * (40 + ((k * 13) % 70))}px"></i>`).join("");
  const portrait = pic.seats[w.seat]!.computer ? face(names[w.seat]!, "delighted") : "";
  const mine = w.seat === pic.me;
  const extra = w.jokerless ? " No jokers, so it counts double." : w.forgotJokerless && mine ? " It had no jokers, but nobody said so, so it doesn't count double." : "";
  return `<div class="petals" aria-hidden="true">${petals}</div><div class="win ${fresh ? "" : "still"}" style="--w:${tw}px;--big:${big}px;top:${top}px;bottom:${bottom}px"><h1>Mah Jongg</h1><div class="orn"></div>
    <div class="hand">${hand}</div>
    <div class="tale ${portrait ? "painted" : ""}">${portrait}<span><b>${mine ? "You win" : `${escapeHtml(names[w.seat]!)} wins`}: ${escapeHtml(w.handName)}</b>${w.points} points.${extra} ${escapeHtml(whoPays(r, names, pic.me))}${note ? `<br>${note}` : ""}</span></div><div class="go">${buttons}</div></div>`;
}

export { inOrder };
