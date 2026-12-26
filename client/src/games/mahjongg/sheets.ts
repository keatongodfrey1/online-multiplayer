/** The papers that can lie on top of the table: menu, card, quick help, a player's rack, and choices. */
import { MahjonggEngine as M, type MahjonggPlayer, type MahjonggState } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import { isMuted } from "../../framework/turnAlert.js";
import type { Picture } from "./picture.js";
import { fromMe, WHERE } from "./picture.js";
import { face } from "./people.js";
import type { Moment } from "./lookback.js";
import { prefs } from "./prefs.js";
import { tilesHtml } from "./cardPaper.js";
import { btn } from "./scene.js";
import { capital, groupTiles, inOrder, tileHtml } from "./tiles.js";

const group = (tiles: readonly M.Tile[], face: "l" | "m" = "m") => `<span class="grp">${tiles.map((t) => tileHtml(t, { face, lie: true })).join("")}</span>`;
const row = (label: string, options: string) => `<div class="set"><span>${label}</span><span class="opts" role="group" aria-label="${label}">${options}</span></div>`;
const opt = (go: string, v: string, label: string, on: boolean) => `<button type="button" class="opt" data-go="${go}" data-v="${v}" aria-pressed="${on}">${label}</button>`;
const yesNo = (go: string, on: boolean) => opt(go, "1", "On", on) + opt(go, "0", "Off", !on);

export function settingsRows(ask: "all" | "helpful" | null, loosePossible: boolean, official: boolean): string {
  const p = prefs();
  return `${row("Words on tiles", yesNo("words", p.words))}
    ${official ? "" : row("Coach", opt("coach", "guide", "Guide me", p.coach === "guide") + opt("coach", "hints", "Only if I ask", p.coach === "hints") + opt("coach", "off", "Off", p.coach === "off"))}
    ${ask ? row("Ask me about", opt("ask", "all", "Every tile I can use", ask === "all") + opt("ask", "helpful", "Only good ones", ask === "helpful")) : ""}
    ${loosePossible ? row("Used tiles", opt("floor", "auto", "Table's choice", p.floor === "auto") + opt("floor", "sorted", "Sorted", p.floor === "sorted") + opt("floor", "loose", "Loose", p.floor === "loose")) : ""}
    ${row("Sound", yesNo("sound", !isMuted()))}
    ${row("Calmer movement", yesNo("calm", p.calm))}`;
}

export function menuSheet(state: MahjonggState, me: MahjonggPlayer | undefined, loosePossible: boolean, secretName = ""): string {
  const { hands, safetyNet, cardId } = state.config;
  const saves = me?.isHost && state.canSave ? btn("save", "Save this game") : "";
  return `<h2>The table</h2><p>${escapeHtml(secretName || (M.findCard(cardId)?.name ?? ""))}, ${safetyNet ? "learning table" : "official rules"}, hand ${state.hand} of ${hands}. Code ${escapeHtml(state.roomCode)}.</p>
    ${settingsRows(me?.ask ?? null, loosePossible, !safetyNet)}
    <div class="row">${btn("pause", "Pause")}${saves}${btn("leave", "Leave the table")}</div>`;
}

export function leaveSheet(alone: boolean, canKeep: boolean): string {
  const text = !alone ? "A computer plays on for you. You can come back with the same code, if the others say yes." : canKeep ? "You're the only person here, so this table ends. You can keep it on this device and go on another day." : "You're the only person here, so the game ends.";
  return `<h2>Leave the table?</h2><p>${text}</p><div class="row">${alone && canKeep ? btn("keepandleave", "Keep it for later", "main") + btn("leavenow", "Just leave") : btn("leavenow", "Leave")}</div>`;
}

/** What to say about somebody's rack, and what I can do there. */
export function seatSheet(pic: Picture, view: M.SeatView, seat: M.Seat): string {
  const s = pic.seats[seat]!;
  const swaps = M.exchangeOptions(view).filter((x) => x.seat === seat);
  const mayChallenge = !M.whyNot(view, { type: "CHALLENGE", seat });
  const where = seat === pic.me ? "you" : WHERE[fromMe(pic.me, seat)];
  return `<div class="who1">${s.computer && seat !== pic.me ? face(s.name) : ""}<h2>${escapeHtml(s.name)}</h2></div><p>${capital(where!)}${s.computer && seat !== pic.me ? ", a computer" : ""}${s.away ? ", away for a moment" : ""}. ${s.score < 0 ? `−${-s.score}` : s.score} points, ${s.count} tiles in the rack.${s.dead ? " This hand is dead." : ""}</p>
    ${s.exposures.length ? `<div class="grps" style="--w:46px">${s.exposures.map((e) => group(groupTiles(e.tiles), "l")).join("")}</div>` : "<p>Nothing showing yet. When a player calls a tile, the group stays on their rack for everyone to see.</p>"}
    ${swaps.length ? `<div class="row">${swaps.map((x) => swapButton(x)).join("")}</div>` : ""}
    ${mayChallenge ? `<p class="also">Official rules: if these tiles can't belong to any hand on the card, you may call the hand dead. If you're wrong, you pay.</p><div class="row">${btn("challenge", "This hand is dead", "", `data-v="${seat}"`)}</div>` : ""}`;
}
const swapButton = (x: Extract<M.Action, { type: "EXCHANGE" }>) => `<button type="button" class="choice" data-go="swap" data-v='${JSON.stringify(x)}'><span class="grps" style="--w:34px">${group([x.tile])}<span class="for">for</span>${group([M.JOKER])}</span></button>`;

export function swapsSheet(view: M.SeatView): string {
  return `<h2>Swap a joker</h2><p>Give the real tile and take the joker it stands for. Then you still put one tile down.</p>${M.exchangeOptions(view)
    .map((x) => `<div class="set"><span>${x.seat === view.seat ? "On your own rack" : `On ${escapeHtml(view.seats[x.seat]!.name)}'s rack`}</span>${swapButton(x)}</div>`)
    .join("")}`;
}

/** Which tiles go with the one you call. */
export function groupsSheet(title: string, text: string, called: M.Tile, options: readonly M.Tile[][], go: "callwith" | "changeto", use: (o: readonly M.Tile[]) => string = () => ""): string {
  return `<h2>${title}</h2><p>${text}</p><div class="stackup">${options.map((o) => `<button type="button" class="choice" data-go="${go}" data-v="${o.join()}" aria-label="${M.NUMBER_WORDS[o.length + 1]}: ${[called, ...o].map(M.tileName).join(", ")}"><span class="grps" style="--w:36px">${group(groupTiles([called, ...o]))}</span><small>${escapeHtml([use(o), o.includes(M.JOKER) ? "uses a joker" : ""].filter(Boolean).join(", "))}</small></button>`).join("")}</div>${options.some((o) => o.includes(M.JOKER)) && options.some((o) => !o.includes(M.JOKER)) ? '<p class="also">Real tiles first: a joker you keep can help somewhere else.</p>' : ""}`;
}

/** One moment of the hand that's over. Yours alone. */
export function lookBackSheet(list: readonly Moment[] | "lost" | null, at: number): string {
  const h2 = "<h2>Look back</h2>";
  if (!list) return `${h2}<p>One moment.</p>`;
  if (list === "lost") return `${h2}<p>This game was saved in the middle of the hand and continued later, so its first part isn't known any more. The next hand can be looked back at again.</p><div class="row">${btn("close", "Good", "main")}</div>`;
  const m = list[at];
  if (!m) return `${h2}<p>Nothing to talk about: you took your chances whenever they came. Well played!</p><div class="row">${btn("close", "Good", "main")}</div>`;
  const kinds = { choice: "A choice", good: "Well played", luck: "Luck", end: "The end" };
  const tabs = list.length > 1 ? `<nav class="tabs">${list.map((x, i) => opt("moment", String(i), kinds[x.kind], i === at)).join("")}</nav>` : "";
  const line = (label: string, inner: string) => `<div class="then"><small>${label}</small><span>${inner}</span></div>`;
  const big = (label: string, t: number) => `<figure>${tileHtml(t, { face: "l", lie: true })}<figcaption>${label}</figcaption></figure>`;
  const two = [m.mark === null ? "" : big("You put this down", m.mark), m.better === null ? "" : big("This one could go", m.better), m.theirs && !m.group ? big(`${escapeHtml(m.theirs.name)}'s tile`, m.theirs.tile) : ""].join("");
  return `${h2}<p class="tiny">Only you see this.</p>${tabs}<section class="moment"><h3>${escapeHtml(m.title)}</h3>${two ? `<div class="two">${two}</div>` : ""}<p>${escapeHtml(m.text)}</p>
    ${m.group && m.theirs ? line(`${escapeHtml(m.theirs.name)}'s tile, and yours`, group(groupTiles(m.group))) : ""}
    ${m.hand?.hand.name ? line(`Your line, ${escapeHtml(m.hand.hand.name)}. Pale: still missing`, tilesHtml(m.hand)) : ""}
    <details><summary>All my tiles then</summary>${line("In your rack", inOrder(m.rack).map((t) => tileHtml(t, { face: "m", lie: true })).join(""))}${m.shown.length ? line("Your groups on show", m.shown.map((g) => group(groupTiles(g))).join("")) : ""}<p class="tiny">${escapeHtml(m.when)}.</p></details></section>
    <div class="row">${at + 1 < list.length ? btn("moment", "Next", "main", `data-v="${at + 1}"`) : btn("close", "Done", "main")}</div>`;
}

/** Every sensible way to change the group I called this turn. */
export function changeOptions(view: M.SeatView): M.Tile[][] {
  const last = view.seats[view.seat]!.exposures.at(-1);
  if (!last) return [];
  const pool = [...view.rack, ...last.tiles.slice(1)];
  const real = pool.filter((t) => t === last.tile).length;
  const jokers = pool.filter((t) => t === M.JOKER).length;
  const now = groupTiles(last.tiles.slice(1)).join();
  const all: M.Tile[][] = [];
  for (let size = 2; size <= 5; size++)
    for (let r = Math.min(real, size); r >= Math.max(0, size - jokers); r--) {
      const tiles = [...Array<M.Tile>(r).fill(last.tile), ...Array<M.Tile>(size - r).fill(M.JOKER)];
      if (tiles.join() !== now && !M.whyNot(view, { type: "CHANGE", tiles })) all.push(tiles);
    }
  return all;
}

/** What a blind pass does, before it happens. */
export function blindSheet(own: number): string {
  const text = own
    ? `You pass ${M.NUMBER_WORDS[own]} of your own. ${own === 2 ? "One of the new tiles goes" : "Two of the new tiles go"} straight on, and you don't get to see ${own === 2 ? "it" : "them"}.`
    : "You keep all of your own tiles. The three new ones go straight on to the next player, and you don't get to see them. If you'd rather pass your own, go back and tap them.";
  return sureSheet("A blind pass?", text, "blindsure", own ? `Pass ${M.NUMBER_WORDS[own]}` : "Send them on");
}

export function sureSheet(title: string, text: string, go: string, label: string, more = ""): string {
  return `<h2>${title}</h2><p>${text}</p>${more}<div class="row">${btn(go, label, "main")}</div>`;
}

// ---- quick help ---------------------------------------------------------------------------

const t = (s: string): string => `<div class="grps" style="--w:32px">${s.split(" . ").map((g) => group(g.split(" ").map(Number))).join("")}</div>`;
const ink = (text: string, cls: string): string => `<span class="print"><b class="${cls}">${text}</b></span>`;
const ARROW: Record<M.PassDirection, string> = { right: "M4 12h15m-5-5 5 5-5 5", across: "M12 20V5m-5 5 5-5 5 5", left: "M20 12H5m5-5-5 5 5 5" };
const ways = (...d: M.PassDirection[]): string => `<div class="ways">${d.map((x) => `<span><svg viewBox="0 0 24 24" aria-hidden="true"><path d="${ARROW[x]}"/></svg>${x}</span>`).join("")}</div>`;
export const HELP: Record<string, [string, () => string]> = {
  turn: ["My turn", () => `<ol><li><b>Take</b> one tile from the wall. Now you hold 14.</li><li><b>Swap</b> for a joker if you can.</li><li><b>Say mah jongg</b> if your hand is complete. If not, <b>put down</b> one tile and say its name.</li></ol><p>Play goes to the right. If you called a tile, skip the first step, because the tile you called is your draw.</p>`],
  calling: ["Calling", () => `<p>You may call the tile that was just put down when it finishes:</p><ul><li><b>three or more of the same tile</b>, together with tiles you hold. Jokers can help.</li><li><b>your whole hand</b>, for mah jongg. Then any tile is fine, even for a pair.</li></ul>${t("3 3 3")}<p>Mah jongg beats any other call. Otherwise the tile goes to whoever would have played sooner. A joker that was put down can never be called.</p><p>Hands marked C stay hidden. They can call only the winning tile.</p>`],
  passing: ["Passing", () => `<p>Everyone passes three tiles at the same moment:</p>${ways("right", "across", "left")}<p>If nobody says stop, three more, the other way round:</p>${ways("left", "across", "right")}<ul><li>Never pass a joker.</li><li>On the third and sixth pass you may keep some of your own and send on new tiles you haven't looked at. That's a blind pass.</li><li>Last, trade zero to three tiles with the player across. The lower number counts.</li></ul>`],
  jokers: ["Jokers", () => `<p><b>Yes:</b> in any group of three or more of the same tile.</p>${t("24 24 35")}<p><b>No:</b> never in a pair, and never for a single tile.</p><p><b>Swap:</b> on your turn, after you take a tile, trade the real tile for a joker showing on any rack, even your own.</p>`],
  card: ["Reading the card", () => `<p>Every winning hand is a line on the card. Yours must match one of them exactly, with all 14 tiles.</p><dl><dt>${ink("222", "one")} ${ink("444", "two")}</dt><dd>Three 2s and three 4s. A different line underneath means a different suit, and you choose which suits.</dd><dt>${ink("111", "one")} ${ink("222", "one")} ${ink("333", "one")}</dt><dd>With “any 3 numbers in a row”, the numbers are only an example: 4, 5, 6 is fine too.</dd><dt>F, D, 0, NEWS</dt><dd>A flower, a dragon, a soap used as zero, and one of each wind.</dd><dt>X and C</dt><dd>X: you may call tiles for its groups, and any last tile for mah jongg. C: keep it hidden, and call only the very last tile.</dd><dt>25, 30, 35</dt><dd>What the hand is worth.</dd></dl><p>Open the card and tap any line: it's explained in plain words.</p>`],
  tiles: ["Tiles", () => `<p><b>Bam</b> has sticks, <b>crak</b> has Chinese writing, <b>dot</b> has rings. Each runs 1 to 9, four of each.</p>${t("0 4 . 9 13 . 18 22")}<p>1 bam is a bird. Each suit has its own dragon: green with bam, red with crak, soap with dot. Soap is also zero.</p>${t("31 32 33 . 34 35")}<p>All 8 flowers are the same. There are 8 jokers, and four of each wind.</p>`],
  used: ["Used tiles", () => `<p><b>Brass dots</b> beside a used tile show how many of it everyone can see, groups on racks included. Four dots means that tile is gone. Flowers and jokers have eight.</p><p>Look here before you wait for a tile, and before you put one down late in the hand: a tile that's already out is safer.</p>`],
  points: ["Points", () => `<ul><li><b>You win on a tile someone put down:</b> that player pays double, the others pay once.</li><li><b>You take the winning tile yourself:</b> everyone pays double.</li><li><b>No jokers in your winning hand:</b> everyone pays double again. With official rules you must say “jokerless”. Hands made only of singles and pairs don't get this.</li><li><b>Nobody wins:</b> nobody pays.</li></ul><p>Points only, never money.</p>`],
  words: ["Table talk", () => `<dl>${[["“Two bam”", "2 bam. Say every tile you put down."], ["“Soap”", "The white dragon."], ["The wall", "The face-down tiles nobody has yet."], ["“Wait”", "Give me a second to think. It isn't a promise."], ["Pung, kong, quint", "Three, four or five of the same tile."], ["Exposure", "A group you called, showing on your rack."], ["Hot tile", "A tile someone probably wants."], ["Wall game", "The tiles ran out and nobody won."]].map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join("")}</dl>`],
};
/** The page for this moment. */
export function helpPage(view: M.SeatView | null): string {
  const phase = view?.phase;
  if (view && phase === "TURN" && M.exchangeOptions(view).length) return "jokers";
  return phase === "CHARLESTON" || phase === "VOTE" || phase === "COURTESY" ? "passing" : phase === "CALL" ? "calling" : phase === "HAND_OVER" || phase === "MATCH_OVER" ? "points" : phase ? "turn" : "card";
}
export function helpSheet(page: string): string {
  return `<h2>Quick help</h2><nav class="tabs">${Object.entries(HELP).map(([k, v]) => `<button type="button" class="opt" data-go="helppage" data-v="${k}" aria-pressed="${k === page}">${v[0]}</button>`).join("")}</nav><div class="helptext">${HELP[page]![1]()}</div><p class="also">${escapeHtml(M.NOT_AFFILIATED)}</p>`;
}
