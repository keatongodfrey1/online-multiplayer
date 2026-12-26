/** "Teach me": a postcard with a stamp for every lesson, the lessons, the first real hand, and practice. */
import { MahjonggEngine as M } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import { printed } from "./cardPaper.js";
import { row, terrace, topBar } from "./front.js";
import { type Lesson, lessonAfter, LESSONS, LITTLE, littleAway, groupsAndPair, howClose, type Option, type Step } from "./lessons.js";
import { LocalRoom, ME } from "./localRoom.js";
import { PRACTICE, type PracticeId, question, type Question, ROUND } from "./practice.js";
import { lendPins, prefs, setPrefs } from "./prefs.js";
import { ART, btn, round } from "./scene.js";
import { TableView } from "./TableView.js";
import { BACK, capital, inOrder, spoken, tileHtml } from "./tiles.js";
import { helpSheet } from "./sheets.js";

const say = (s: string): string => `<p class="say" aria-live="polite">${escapeHtml(s)}</p>`;
/** "three 4 dots", or the tiles one by one. */
const groupWords = (g: readonly M.Tile[]): string => [...new Set(g)].map((t) => M.countName(t, g.filter((x) => x === t).length)).join(" and ");
const groupHtml = (tiles: readonly M.Tile[], lie = false) => `<span class="grp">${tiles.map((t) => tileHtml(t, { face: "l", lie })).join("")}</span>`;
/** Small tiles on a phone: big numbers instead of words nobody can read there. */
const rackFace = (): "m" | "l" => (window.innerWidth < 480 ? "m" : "l");
const groupsHtml = (groups: readonly (readonly M.Tile[])[], cls = "", lie = false) => `<div class="tiles ${cls}">${groups.map((g) => groupHtml(g, lie)).join("")}</div>`;
/** The first lesson shows only the numbers: the rest is explained in "Read one line". */
const bareLine = (hand: M.HandDef) => `<div class="cardline">${printed(hand)}</div>`;
const lineHtml = (hand: M.HandDef, group = -1) => `<div class="cardline ${group >= 0 ? `mark m${group}` : ""}">${printed(hand)}<span><small>${hand.note ? `(${escapeHtml(hand.note)})` : ""}</small><i>${hand.concealed ? "C" : "X"} ${hand.points}</i></span></div>`;
/** What a right answer starts with. */
const yes = (s: string): string => (/^(Yes|That's)\b/.test(s) ? s : `Yes! ${s}`);
/** Who comes after whom when a tile is put down. */
const seatsHtml = (names: readonly string[]): string => `<ol class="order">${names.map((n, i) => `<li class="${i ? "" : "from"}"><b>${n}</b><small>${i ? ["comes first", "then", "then"][i - 1] : "puts it down"}</small></li>`).join("")}</ol>`;
const handOf = (id: string) => M.getHand(M.STARTER_CARD, id)!;

export class School {
  private el: HTMLElement;
  private lesson: Lesson | null = null;
  private at = 0;
  /** What has been tapped in this step, what was said about it, and whether the step is done. */
  private picked: number[] = [];
  private tried = new Set<number>();
  private told = "";
  private done = false;
  private item = 0;
  private laid = false;
  private hand: M.Tile[] = [];
  private drawn: M.Tile | null = null;
  private wall = 0;
  private practice: { id: PracticeId; n: number; right: number; had: string[]; q: Question; dice: { rng: number } } | null = null;
  private help = "";
  private table: { view: TableView; room: LocalRoom } | null = null;
  private ending: M.GameState | null = null;
  private finished = false;

  /** `leave` goes back to the menu, `play` on to a real table. */
  constructor(private root: HTMLElement, private name: string, private leave: () => void, private play: () => void) {
    this.el = document.createElement("div");
    this.el.className = "mj front school";
    root.appendChild(this.el);
    this.el.addEventListener("click", this.onClick);
    document.addEventListener("keydown", this.onKey);
    this.paint();
  }
  close(): void {
    document.removeEventListener("keydown", this.onKey);
    this.closeTable();
    this.el.remove();
  }

  // ---- drawing ---------------------------------------------------------------------------------

  private paint(): void {
    const inner = this.practice ? this.practiceHtml() : this.lesson ? (this.finished ? this.finishedHtml() : this.stepHtml(this.lesson.steps[this.at]!)) : this.postcard();
    const paper = this.help ? `<div class="sheet"><div role="dialog" aria-modal="true" aria-label="Quick help"><div class="paper">${helpSheet(this.help)}</div>${round("close", "back", "Back").replace('class="round"', 'class="round close"')}</div></div>` : "";
    const key = keyOf(document.activeElement);
    this.el.innerHTML = `${terrace("school")}${inner}${topBar(this.lesson || this.practice ? "Back to the lessons" : "Back")}${paper}`;
    if (key) this.el.querySelector<HTMLElement>(key)?.focus({ preventScroll: true });
  }

  private postcard(): string {
    const { done } = prefs();
    const next = LESSONS.find((l) => !done.includes(l.id));
    const stamp = (id: string, name: string, about: string, tile: M.Tile, go: string, small: string) => {
      const got = done.includes(go === "practice" ? `practice:${id}` : id);
      return `<button type="button" class="stamp ${got ? "got" : ""} ${next?.id === id ? "next" : ""}" data-go="${go}" data-v="${id}"><span class="em">${tileHtml(tile, { face: "p", quiet: true })}</span><span><b>${name}</b><small>${about}</small></span><em>${got ? "Done" : small}</em></button>`;
    };
    return `<main class="postcard"><div class="paper"><h1>Learn to play</h1><p class="lead">${next ? (done.length ? "Go on where you were, or pick any lesson." : "Short lessons, one after the other. Stop whenever you like.") : "All stamped! Repeat any of them, or practise a little."}</p>
      ${next ? `<div class="row">${btn("lesson", done.length ? `Next: ${escapeHtml(next.name)}` : "Start", "main", `data-v="${next.id}"`)}</div>` : ""}
      <div class="stamps">${LESSONS.map((l) => stamp(l.id, l.name, l.about, l.stamp, "lesson", l.minutes)).join("")}</div>
      <h2>Practice</h2><div class="stamps">${PRACTICE.map((p) => stamp(p.id, p.name, p.about, p.stamp, "practice", "2 minutes")).join("")}</div></div></main>`;
  }

  private frame(body: string, foot: string): string {
    const l = this.lesson!;
    const beads = l.steps.length > 1 ? `<div class="beads" role="img" aria-label="Step ${this.at + 1} of ${l.steps.length}">${l.steps.map((_, i) => `<i class="${i < this.at ? "been" : i === this.at ? "now" : ""}"></i>`).join("")}</div>` : "";
    return `<main class="lesson"><h1>${escapeHtml(l.name)}</h1>${beads}<div class="board">${body}</div><div class="foot">${foot}</div></main>`;
  }
  private next(label = "Go on"): string {
    return btn("next", label, "main");
  }

  private stepHtml(s: Step): string {
    const told = this.told ? `<p class="told ${this.done ? "good" : ""}" aria-live="polite">${escapeHtml(this.told)}</p>` : "";
    switch (s.kind) {
      case "tell":
        return this.frame(`${say(s.say)}${s.hand ? (this.lesson!.id === "win" ? bareLine : lineHtml)(handOf(s.hand)) : ""}${s.tiles ? groupsHtml(s.tiles) : ""}${s.seats ? seatsHtml(s.seats) : ""}`, this.next(s.go));
      case "reveal":
        return this.frame(`${say(this.done ? s.then : s.say)}${this.done ? bareLine(handOf(s.hand)) : ""}${this.done ? groupsHtml(s.tiles, "tip", true) : `<div class="tiles standing">${tileHtml(BACK).repeat(14)}</div>`}`, this.done ? this.next() : btn("reveal", "Tip them over", "main"));
      case "pick":
        return this.frame(`${say(s.say)}<div class="tiles pickable">${s.tiles.map((t, i) => `<button type="button" data-go="tile" data-v="${i}" class="${this.picked.includes(i) ? "up" : ""}" aria-pressed="${this.picked.includes(i)}" aria-label="${M.tileName(t)}">${tileHtml(t, { face: s.plain && !this.done ? "p" : "l", quiet: true })}</button>`).join("")}</div>${told}`, this.done ? this.next() : "");
      case "choose":
        return this.frame(`${say(s.say)}${s.hand ? lineHtml(handOf(s.hand)) : ""}${s.show ? groupsHtml(s.show, "", true) : ""}${s.seats ? seatsHtml(s.seats) : ""}${s.rack ? `<div class="tiles small thirteen">${inOrder(s.rack).map((t) => tileHtml(t, { face: rackFace() })).join("")}</div>` : ""}${this.options(s.options)}${told}`, this.done ? this.next() : "");
      case "sort": {
        const item = s.items[this.item]!;
        const face = s.rack ? "l" : "p"; // the words would give the suit away
        const rack = s.rack ? `<div class="tiles small">${s.rack.map((t) => tileHtml(t, { face: rackFace(), cls: t === item.tile ? "lit" : "" })).join("")}</div>` : "";
        const lastOne = this.item === s.items.length - 1;
        return this.frame(`${say(s.say)}${rack}<div class="tiles big">${tileHtml(item.tile, { face })}</div>${this.done ? "" : `<div class="trays">${s.trays.map((t, i) => btn("tray", t, "", `data-v="${i}"`)).join("")}</div>`}${told}${this.done && lastOne ? say(s.done) : ""}`, this.done ? (lastOne ? this.next() : btn("nexttile", "Next tile", "main")) : `<span class="lead">${this.item + 1} of ${s.items.length}</span>`);
      }
      case "little": {
        const rack = inOrder(this.hand);
        const groups = groupsAndPair(this.drawn === null ? this.hand : [...this.hand, this.drawn]);
        if (this.done && groups && !this.laid)
          return this.frame(`${say(`${capital(M.countName(this.drawn!, 1))}! Count: four groups and a pair. That's it!`)}<div class="well"><span class="tiles big">${tileHtml(this.drawn!, { face: "l" })}</span></div><div class="tiles rackrow">${rack.map((t) => tileHtml(t, { face: "l" })).join("")}</div>`, btn("laydown", "Lay them down", "main"));
        if (this.done && groups) return this.frame(`${say("Your first hand. At a real table you would say “mah jongg” now.")}${groupsHtml(groups, "tip", true)}`, this.next());
        const away = littleAway(this.hand);
        const full = this.drawn !== null;
        return this.frame(
          `${say(this.told || s.say)}<div class="well">${full ? `<span class="tiles big pickable"><button type="button" data-go="tile" data-v="-1" class="${this.picked[0] === -1 ? "up" : ""}" aria-pressed="${this.picked[0] === -1}" aria-label="${M.tileName(this.drawn!)}, the new one">${tileHtml(this.drawn!, { face: "l", quiet: true })}</button></span>` : `<button type="button" class="pile" data-go="take" aria-label="Take a tile from the wall"><span class="tiles">${tileHtml(BACK).repeat(3)}</span><span>Tap the wall</span></button>`}</div>
          <div class="tiles pickable rackrow">${rack.map((t, i) => `<button type="button" data-go="tile" data-v="${i}" class="${this.picked.includes(i) ? "up" : ""}" aria-pressed="${this.picked.includes(i)}" aria-label="${M.tileName(t)}" ${full ? "" : "disabled"}>${tileHtml(t, { face: "l", quiet: true })}</button>`).join("")}</div>`,
          full && !this.picked.length ? '<span class="lead">Tap the tile you want to put down</span>' : `<span class="lead">${away} to go</span>${full ? btn(this.picked[0] === -1 ? "putnew" : "put", `Put down the ${M.tileName(this.picked[0] === -1 ? this.drawn! : rack[this.picked[0]!]!)}`, "main") : ""}`
        );
      }
      case "table":
        return this.frame(`${say("Now a whole hand at the table, with Junie, Mae and Otis. The tiles make a friendly start. After the passing you choose your hand. The coach asks a question at every step: tap “Show me” or “Why?” whenever you like.")}${row([28, 30, 29, 27], 48)}`, btn("sit", "Sit down", "main"));
    }
  }

  /** In a lesson the order changes from step to step, so the place never gives the answer away. */
  private options(list: readonly Option[]): string {
    const order = list.map((o, i) => ({ o, i }));
    if (this.lesson && this.at % 2) order.reverse();
    return `<div class="answers ${list[0]?.line ? "lines" : ""}">${order
      .map(({ o, i }) => `<button type="button" class="answer ${this.tried.has(i) ? (o.right ? "right" : "no") : ""}" data-go="answer" data-v="${i}" aria-label="${escapeHtml(o.label ?? (o.line ? handOf(o.line).name : o.tiles!.map((g) => groupWords(g)).join(", ")))}" ${this.done || (this.tried.has(i) && !o.right) ? "disabled" : ""}>${o.line ? `<b class="hname">${escapeHtml(handOf(o.line).name)}</b>${lineHtml(handOf(o.line))}` : ""}${o.tiles ? `<span class="tiles ${o.tiles.length > 3 ? "many" : ""}">${o.tiles.map((g) => groupHtml(g)).join("")}</span>` : ""}${o.label ? `<span>${escapeHtml(o.label)}</span>` : ""}</button>`)
      .join("")}</div>`;
  }

  private finishedHtml(): string {
    const l = this.lesson!;
    const after = lessonAfter(l.id);
    let words = after ? `Next: ${after.name.toLowerCase()}. ${after.about}` : "You know enough for a learning table: the coach stays with you there. Come back to practise whenever you like.";
    let title = "Stamped";
    let more = "";
    if (l.id === "hand" && this.ending) {
      const win = this.ending.result?.win;
      title = win?.seat === 0 ? "Mah jongg!" : "A whole hand";
      words = win?.seat === 0 ? `You won with ${win.handName}. You passed, drew, chose and finished a line of the card.` : `${win ? `${this.ending.seats[win.seat]!.name} finished first` : "The wall ran out before anybody finished"}. ${howClose(this.ending)} The same tiles are waiting if you'd like another try.`;
      more = btn("sit", "Play it once more");
    }
    return `<main class="lesson finished"><h1>${title}</h1><div class="bigstamp"><img class="bow" src="${ART}/bow.webp" alt="" width="96" height="54">${tileHtml(l.stamp, { face: "p", quiet: true })}</div>${say(words)}<div class="foot">${more}${after ? btn("lesson", "Next lesson", "main", `data-v="${after.id}"`) : btn("play", "Set a table", "main")}${btn("postcard", "All lessons")}</div></main>`;
  }

  private practiceHtml(): string {
    const p = this.practice!;
    const about = PRACTICE.find((x) => x.id === p.id)!;
    if (p.n >= ROUND) return `<main class="lesson finished"><h1>${p.right === ROUND ? "All eight" : `${capital(M.NUMBER_WORDS[p.right]!)} of ${M.NUMBER_WORDS[ROUND]}`}</h1><div class="bigstamp"><img class="bow" src="${ART}/bow.webp" alt="" width="96" height="54">${tileHtml(about.stamp, { face: "p", quiet: true })}</div>${say(p.right >= ROUND - 1 ? "You've got this one." : "Each one comes with its reason, so another round goes easier.")}<div class="foot">${btn("practice", "Another round", "main", `data-v="${p.id}"`)}${btn("postcard", "All lessons")}</div></main>`;
    const { q } = p;
    const told = this.told ? `<p class="told ${this.done ? "good" : ""}" aria-live="polite">${escapeHtml(this.told)}</p>` : "";
    const rack = q.rack ? `<div class="tiles small">${inOrder(q.rack).map((t) => tileHtml(t, { face: rackFace(), cls: p.id === "keep" && t === q.tile ? "lit" : "" })).join("")}</div>` : "";
    const shown = q.shown?.length ? `<p class="lead">Already on show</p>${groupsHtml(q.shown, "small", true)}` : "";
    return `<main class="lesson"><h1>${about.name}</h1><div class="beads" role="img" aria-label="Question ${p.n + 1} of ${ROUND}">${Array.from({ length: ROUND }, (_, i) => `<i class="${i < p.n ? "been" : i === p.n ? "now" : ""}"></i>`).join("")}</div>
      <div class="board">${say(q.say)}${q.line ? lineHtml(q.line.hand, q.line.group) : ""}${p.id === "call" ? `<div class="tiles big">${tileHtml(q.tile!, { face: "l" })}</div>` : ""}${rack}${shown}${this.options(q.options)}${told}</div><div class="foot">${this.done ? btn("nextq", "Go on", "main") : ""}</div></main>`;
  }

  // ---- what happens ---------------------------------------------------------------------------------

  private reset(): void {
    this.picked = [];
    this.tried.clear();
    this.told = "";
    this.done = false;
    this.item = 0;
    this.laid = false;
    if (this.lesson?.steps[this.at]?.kind === "little") {
      this.hand = [...LITTLE.rack];
      this.drawn = null;
      this.wall = 0;
    }
  }
  private stamp(id: string): void {
    if (!prefs().done.includes(id)) setPrefs({ done: [...prefs().done, id] });
  }
  private open(id: string): void {
    this.lesson = LESSONS.find((l) => l.id === id) ?? null;
    this.practice = null;
    this.finished = false;
    this.at = 0;
    this.reset();
  }

  private answer(list: readonly Option[], i: number): boolean {
    const o = list[i];
    if (!o || this.done) return false;
    const first = this.tried.size === 0;
    this.tried.add(i);
    this.told = o.right ? (this.practice ? `That's right. ${o.why}` : yes(o.why)) : o.why;
    this.done = o.right;
    return first && o.right;
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.key === "Escape" && !this.table) this.press("close");
  };
  private onClick = (ev: Event): void => {
    const target = ev.target as HTMLElement;
    const b = target.closest<HTMLButtonElement>("[data-go]:not(:disabled)");
    if (b) this.press(b.dataset.go!, b.dataset.v);
    else if (this.help && !target.closest(".sheet > div")) this.press("close");
  };

  private press(go: string, v = ""): void {
    const step = this.lesson?.steps[this.at];
    switch (go) {
      case "back":
        if (!this.lesson && !this.practice) return this.leave();
        this.lesson = this.practice = null;
        break;
      case "postcard":
        this.lesson = this.practice = null;
        break;
      case "play":
        return this.play();
      case "help":
      case "helppage":
        this.help = v || "tiles";
        break;
      case "close":
        this.help = "";
        break;
      case "lesson":
        this.open(v);
        break;
      case "next":
        if (++this.at >= this.lesson!.steps.length) {
          this.stamp(this.lesson!.id);
          this.finished = true;
        }
        this.reset();
        break;
      case "reveal":
        this.done = true;
        break;
      case "answer":
        if (this.practice) {
          if (this.answer(this.practice.q.options, Number(v))) this.practice.right++;
        } else if (step?.kind === "choose") this.answer(step.options, Number(v));
        break;
      case "tray":
        if (step?.kind === "sort") this.tray(step, Number(v));
        break;
      case "nexttile":
        this.item++;
        this.done = false;
        this.told = "";
        break;
      case "laydown":
        this.laid = true;
        break;
      case "tile":
        if (step?.kind === "pick") this.pick(step, Number(v));
        if (step?.kind === "little") this.picked = this.picked[0] === Number(v) ? [] : [Number(v)];
        break;
      case "take":
        this.drawn = LITTLE.wall[this.wall++ % LITTLE.wall.length]!;
        this.told = "";
        this.done = !!groupsAndPair([...this.hand, this.drawn]);
        if (!this.done) this.told = `${capital(M.countName(this.drawn, 1))}. Does it match something you have? Put down the tile that helps you least.`;
        break;
      case "put":
      case "putnew":
        this.putDown(go === "putnew" ? null : inOrder(this.hand)[this.picked[0]!]!);
        break;
      case "sit":
        return this.sit();
      case "practice":
        this.lesson = null;
        this.practice = { id: v as PracticeId, n: 0, right: 0, had: [], dice: { rng: (Math.random() * 2 ** 31) | 0 }, q: null as unknown as Question };
        this.practice.q = question(this.practice.id, this.practice.dice);
        this.practice.had.push(this.practice.q.line?.hand.id ?? "");
        this.reset();
        break;
      case "nextq": {
        const p = this.practice!;
        if (++p.n < ROUND) {
          p.q = question(p.id, p.dice, M.STARTER_CARD, p.had);
          p.had.push(p.q.line?.hand.id ?? "");
        } else this.stamp(`practice:${p.id}`); // a lesson has the same name as one of these
        this.reset();
        break;
      }
    }
    this.paint();
  }

  private pick(s: Extract<Step, { kind: "pick" }>, i: number): void {
    if (this.done) return;
    this.picked = this.picked.includes(i) ? this.picked.filter((x) => x !== i) : [...this.picked, i];
    this.told = "";
    if (this.picked.length < s.count) return;
    if (s.ok(this.picked.map((x) => s.tiles[x]!))) {
      this.done = true;
      this.told = yes(s.done);
    } else {
      this.told = s.nudge;
      this.picked = [];
    }
  }
  private tray(s: Extract<Step, { kind: "sort" }>, tray: number): void {
    const item = s.items[this.item]!;
    this.done = item.tray === tray;
    this.told = this.done ? yes(item.why) : `Have another look. ${item.why}`;
  }
  private putDown(tile: M.Tile | null): void {
    const gone = tile ?? this.drawn!;
    if (tile !== null) this.hand = [...M.without(this.hand, [tile])!, this.drawn!];
    this.drawn = null;
    this.picked = [];
    this.told = `“${capital(spoken(gone))}.” You say its name as you put it down. Now the wall again.`;
  }

  // ---- the first real hand ------------------------------------------------------------------------------

  private sit(): void {
    this.closeTable();
    if (this.lesson?.id !== "hand") this.open("hand");
    this.finished = false;
    setPrefs({ coach: "guide", words: true, told: prefs().told.filter((t) => !t.startsWith("first:") && t !== "dots") });
    const room = new LocalRoom(this.name || "You", prefs().emblem ?? M.FLOWER);
    lendPins(true);
    const view = new TableView({ firsts: true, hold: (on) => room.hold(on) });
    this.table = { view, room };
    this.el.style.display = "none";
    room.onOver = (s) => {
      this.ending = s;
      this.closeTable();
      this.stamp("hand");
      this.finished = true;
      this.paint();
    };
    view.mount(this.root, room.asRoom(), { mySessionId: ME, leave: () => (this.closeTable(), this.paint()) });
    room.start();
  }
  private closeTable(): void {
    this.table?.room.close();
    this.table?.view.unmount();
    this.table = null;
    lendPins(false);
    this.el.style.display = "";
  }
}

function keyOf(el: Element | null): string | null {
  const d = el instanceof HTMLElement ? el.dataset : {};
  return d.go ? `[data-go="${d.go}"]${d.v ? `[data-v="${d.v}"]` : ""}` : null;
}
