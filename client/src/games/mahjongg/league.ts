/**
 * A table with a League card. The card itself is never here: the server only says places on
 * it ("Consecutive Run, line 3"), how many tiles are still to go, and which of your OWN tiles
 * belong there. This paper gives directions, one step at a time, and you read the line on the
 * card in your hand. It never says what a line looks like or which tiles you still need.
 */
import { MahjonggEngine as M } from "@backbone/shared";
import { listed } from "./controls.js";
import { pinsOn, setPin } from "./prefs.js";
import { btn } from "./scene.js";
import { esc, inOrder, tileHtml } from "./tiles.js";

export const LEAGUE_SITE = "https://nationalmahjonggleague.org/";
export const LEAGUE_CREDIT = "The hands are the National Mah Jongg League's and are used here with its permission, in this private family game only. This game is not affiliated with or endorsed by the League.";
export const leagueLink = (): string => `<a class="link" href="${LEAGUE_SITE}" target="_blank" rel="noopener noreferrer">The League's website, where you can buy the card</a>`;

/** Something true about your own tiles that helps to choose a section, or "". No card is needed to see it. */
export function lookAt(rack: readonly M.Tile[]): string {
  const plain = rack.filter((t) => t !== M.JOKER);
  const numbers = plain.filter((t) => t < 27);
  const n = (t: M.Tile) => (t % 9) + 1;
  const count = (f: (t: M.Tile) => boolean) => plain.filter(f).length;
  const best = (kinds: readonly number[]) => Math.max(...kinds);
  const even = count((t) => t < 27 && n(t) % 2 === 0);
  const odd = numbers.length - even;
  const honors = count((t) => t >= 27 && t < M.FLOWER);
  const alike = best([1, 2, 3, 4, 5, 6, 7, 8, 9].map((x) => count((t) => t < 27 && n(t) === x)));
  const threes = count((t) => t < 27 && n(t) % 3 === 0);
  // Three numbers next to each other, whatever the suit.
  const run = best([1, 2, 3, 4, 5, 6, 7].map((x) => count((t) => t < 27 && n(t) >= x && n(t) <= x + 2)));
  if (honors >= 6) return "You hold a lot of winds and dragons.";
  if (alike >= 5) return "One number comes up again and again in your tiles.";
  if (even >= 7 && even >= odd * 2) return "Most of your numbers are even.";
  if (threes >= 7) return "You have many 3s, 6s and 9s.";
  if (odd >= 7 && odd >= even * 2) return "Most of your numbers are odd.";
  if (run >= 6) return "Many of your numbers lie close together.";
  return "";
}

/** A blank card with one bar lit. It shows where to look, and nothing of what's there. */
function blankCard(line: number): string {
  const bars = Math.max(6, line + 2);
  return `<div class="blank" role="img" aria-label="Line ${line}, counted from the top of that section"><b></b>${Array.from({ length: bars }, (_, i) => `<i class="${i + 1 === line ? "lit" : ""}"></i>`).join("")}</div>`;
}

export class LeaguePaper {
  /** Which of the server's ideas, and how far its directions have gone: tiles, section, line, check. */
  private idea = 0;
  private step: 0 | 1 | 2 | 3 = 0;
  private kept = new Set<number>();
  private checked = false;

  constructor(private at: () => { view: M.SeatView | null; help: M.Help | null; helped: boolean; name: string; cardId: string }) {}

  press(go: string, v: string): boolean {
    switch (go) {
      case "idea":
        this.idea = Number(v);
        this.step = Math.min(this.step, 2) as 0 | 1 | 2;
        this.forget();
        return true;
      case "further":
        this.step = Math.min(3, this.step + 1) as 1 | 2 | 3;
        this.forget();
        return true;
      case "fewer":
        this.step = 0;
        this.forget();
        return true;
      case "keepit": {
        const i = Number(v);
        if (!this.kept.delete(i)) this.kept.add(i);
        this.checked = false;
        return true;
      }
      case "checkit":
        this.checked = true;
        return true;
      case "pinplace":
        setPin(this.at().cardId, v);
        return true;
      default:
        return false;
    }
  }
  private forget(): void {
    this.kept.clear();
    this.checked = false;
  }

  html(): string {
    const { view, help, helped, name } = this.at();
    const foot = `<p class="also">${esc(LEAGUE_CREDIT)}</p>${leagueLink()}`;
    const head = `<h2>Your card</h2>`;
    if (!helped) return `${head}<p>This table plays with <b>${esc(name)}</b>. Read it on the card in your hand: the game never shows it. With official rules, and between hands, there are no directions either.</p>${foot}`;
    if (!view || !help) return `${head}<p>One moment. The game is looking for your closest lines.</p>${foot}`;
    const ideas = help.hands;
    if (!ideas.length) return `${head}<p>None of the lines can be finished any more with your tiles. You can still keep the others from winning.</p>${foot}`;
    const h = ideas[Math.min(this.idea, ideas.length - 1)]!;
    const tabs = `<nav class="tabs">${ideas.map((_, i) => `<button type="button" class="opt" data-go="idea" data-v="${i}" aria-pressed="${h === ideas[i]}">${["First idea", "Second", "Third"][i]}</button>`).join("")}</nav>`;
    const pinned = pinsOn(this.at().cardId).includes(h.place);
    const about = lookAt(view.rack);
    // One step at a time: what you've already found needn't be read again.
    const steps = [
      this.step === 0 ? `<p>${about ? `${about} Which section of your card is about that?` : "Your tiles could still go several ways. Which section of your card do they remind you of?"} Have a look before you go on.</p>` : "",
      this.step === 1 ? `<p>Try the section called <b>${esc(h.sectionName)}</b>. Which of its lines fits your tiles best?</p>` : "",
      this.step === 2 ? `<p><b>${esc(h.sectionName)}</b></p><div class="where">${blankCard(h.line)}<p>Line <b>${h.line}</b>, counted from the top of that section. ${h.distance ? `${h.distance} to go.` : "It's complete!"} At the end of the line stands an X or a C: that tells you whether you may call.</p></div>` : "",
      this.step > 2 ? this.check(view, help, h) : "",
    ].join("");
    const more = ["Which section?", "Which line?", "Which of my tiles fit?"][this.step];
    return `${head}${tabs}${steps}<div class="row">${more ? btn("further", more, "main") : ""}${this.step > 1 ? btn("pinplace", pinned ? "Take the pin off" : "Pin this line", "", `data-v="${esc(h.place)}"`) : ""}${this.step ? btn("fewer", "Start over") : ""}</div>${foot}`;
  }

  /** You read the line and pick your tiles; then you hear how that compares. Only ever about tiles you hold. */
  private check(view: M.SeatView, help: M.Help, h: M.HelpHand): string {
    const rack = inOrder(view.rack);
    const fits = fitting(help, h.id);
    const tiles = rack.map((t, i) => `<button type="button" data-go="keepit" data-v="${i}" class="${this.kept.has(i) ? "up" : ""}" aria-pressed="${this.kept.has(i)}" aria-label="${M.tileName(t)}">${tileHtml(t, { face: "l", quiet: true })}</button>`).join("");
    let told = "";
    if (this.checked) {
      const mine = [...new Set([...this.kept].map((i) => rack[i]!))];
      const missed = fits.filter((t) => !mine.includes(t) && rack.includes(t));
      const extra = mine.filter((t) => !fits.includes(t) && t !== M.JOKER);
      const names = (list: readonly M.Tile[]) => listed(list.map((t) => `the ${M.tileName(t)}`));
      told = `<p class="told ${missed.length || extra.length ? "" : "good"}" aria-live="polite">${
        !missed.length && !extra.length ? "Exactly. Those are the ones that fit." : `${missed.length ? `Look at ${names(missed)} again: ${missed.length > 1 ? "they belong" : "it belongs"} there too.` : ""} ${extra.length ? `And read the line once more for ${names(extra)}.` : ""}`
      }</p>`;
    }
    return `<p><b>${esc(h.place)}.</b> Read that line. Which of your tiles would you keep for it?</p><div class="tiles pickable small">${tiles}</div>${this.checked ? told : `<div class="row">${btn("checkit", "These ones")}</div>`}`;
  }
}

/** The tiles in my own rack that the server says belong to that line. */
export const fitting = (help: M.Help, handId: string): M.Tile[] => help.tiles.filter((t) => t.usedBy.includes(handId)).map((t) => t.tile);

/** Pinned places at the top of the table: "2468, line 3", and how many to go if it's among my closest. */
export function leaguePins(cardId: string, help: M.Help | null, helped: boolean, box: { x: number; y: number; w: number }): string {
  const pins = pinsOn(cardId);
  if (!pins.length) return "";
  return `<div class="pins" style="left:${box.x}px;top:${box.y}px;width:${box.w}px">${pins
    .map((place) => {
      const h = helped ? help?.hands.find((x) => x.place === place) : undefined;
      return `<button type="button" class="pinned" data-go="card" aria-label="Pinned: ${esc(place)}${h ? `, ${h.distance} to go` : ""}"><span>${esc(place)}</span>${h ? `<em>${h.distance}</em>` : ""}</button>`;
    })
    .join("")}</div>`;
}
