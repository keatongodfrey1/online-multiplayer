/** The front door: the terrace, "Sit down", what brings you here, your name and emblem, or a friend's code. */
import "./mahjongg.css";
import { MAHJONGG_EMBLEMS, MahjonggEngine as M, NICKNAME_MAX_LENGTH } from "@backbone/shared";
import { escapeAttr, escapeHtml } from "../../framework/dom.js";
import type { TitleScreenContext } from "../../framework/GameView.js";
import { CardPaper, printed, turnTo, watchFolds } from "./cardPaper.js";
import { type Choice, chooserHtml, wireReel } from "./chooser.js";
import { albumHtml } from "./albumPage.js";
import { album, emptyAlbum } from "./keepsakes.js";
import { paper, row, terrace, topBar } from "./front.js";
import { prefs, setPrefs } from "./prefs.js";
import { School } from "./school.js";
import { keptTable, keptTables, type Plan, planTable } from "./saves.js";
import { fetchAhead, upright } from "./people.js";
import { ART, btn, round } from "./scene.js";
import { helpSheet } from "./sheets.js";
import { tileHtml } from "./tiles.js";

type Page = "title" | "menu" | "name" | "code" | "opening";
const LAST = "mahjongg:last";
const lastWish = (): string => {
  try {
    return localStorage.getItem(LAST) ?? "learn";
  } catch {
    return "learn";
  }
};

export function openTitleScreen(root: HTMLElement, ctx: TitleScreenContext): () => void {
  let closed = false;
  let page: Page = ctx.startAt === "title" && !ctx.lostCode ? "title" : "menu";
  let name = ctx.nickname;
  let code = "";
  let error = ctx.notice ?? "";
  let wish = "";
  let reel = { move: (_: number) => undefined as void };
  let help = "";
  /** Which card lies open here, to look through ("" = none). */
  let cardId = "";
  /** The album: open, or asked whether to empty it. */
  let albumIs: "" | "open" | "sure" = "";
  let school: School | null = null;
  const card = new CardPaper(() => ({ cardId, view: null, helped: false }));
  const kept = (ctx.lostCode ? keptTable(ctx.lostCode) : undefined) ?? keptTables()[0];

  const el = document.createElement("div");
  el.className = "mj front";
  root.appendChild(el);

  const alert = () => `<p class="oops" role="alert">${escapeHtml(error)}</p>`;
  const menu = (): Choice[] => [
    ...(kept ? [{ id: "open", name: "Your table is still set", text: escapeHtml(kept.label), art: row([28, 30, 29, 27]), go: "Sit down again" }] : []),
    { id: "learn", name: "Teach me", text: prefs().done.length ? "Your postcard with the lessons, and little games to practise." : "Never played? Start here: short lessons, then a first hand with a coach.", art: `<span class="stamped">${paper("postcard", 142, 100)}${tileHtml(33, { face: "p", quiet: true })}</span>`, go: prefs().done.length ? "Go on learning" : "Teach me" },
    { id: "table", name: "Set a table", text: "With friends, with three computers, or some of each.", art: paper("place_card", 158, 105), go: "Set a table" },
    { id: "join", name: "Join a friend", text: "They have a code of four letters.", art: paper("invitation", 104, 115), go: "I have a code" },
    ...(album().hands.length ? [{ id: "album", name: "Hands I've won", text: `${album().hands.length === 1 ? "One hand" : `${album().hands.length} different hands`} so far, with the tiles you won with.`, art: paper("score_card", 74, 110), go: "Open the album" }] : []),
    { id: "card", name: "Look at the cards", text: "Every hand you can win with. Tap a line, and it's explained.", art: `<span class="lines3">${M.getCard(M.STARTER_CARD).hands.slice(0, 3).map((h) => printed(h)).join("")}</span>`, go: "Open the card" },
  ];
  const PAGES: Record<Page, () => string> = {
    title: () => `<main class="hello front1"><div class="name1"><h1>Mah Jongg</h1><div class="orn"></div></div>${row([33, 0, 34, 32, 31], 54)}${btn("in", "Sit down", "main")}${alert()}<p class="fine">Our own game and our own cards. Not affiliated with the National Mah Jongg League.</p></main>${topBar("Back to the arcade", false)}`,
    menu: () => `${chooserHtml("What brings you here?", menu(), "wish", `${alert()}<button type="button" class="iam" data-go="rename">${name ? `${prefs().emblem === null ? "" : tileHtml(prefs().emblem!, { face: "p", quiet: true })}<span>You are <b>${escapeHtml(name)}</b></span>` : "<span>Your name</span>"}</button>`)}${topBar("Back to the arcade")}`,
    name: () => `<form class="paperform"><div class="namecard"><img src="${ART}/place_card.webp" alt="" width="246" height="163"><b>${escapeHtml(name)}</b></div><label for="mj-name">Your name</label>
        <input id="mj-name" name="name" maxlength="${NICKNAME_MAX_LENGTH}" autocomplete="off" value="${escapeAttr(name)}">
        <p id="mj-em">Your tile</p><div class="emblems" role="group" aria-labelledby="mj-em">${MAHJONGG_EMBLEMS.map((t) => `<button type="button" data-go="emblem" data-v="${t}" aria-pressed="${t === prefs().emblem}" aria-label="${M.tileName(t)}">${tileHtml(t, { face: "p", quiet: true })}</button>`).join("")}</div>
        ${alert()}<button type="submit" class="btn main">${wish ? "Go on" : "That's me"}</button></form>${topBar("Back")}`,
    code: () => `<form class="paperform"><h1>Join a friend</h1><label for="mj-code">The four letters on their invitation</label>
        <input id="mj-code" class="code" name="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${escapeAttr(code)}">
        ${alert()}<button type="submit" class="btn main">Join the table</button></form>${topBar("Back")}`,
    opening: () => `<main class="hello wait"><div class="shuffle">${row([-1, -1, -1, -1], 44)}</div><p aria-live="polite">${wish === "join" ? "Finding your friend's table" : "Setting the table"}</p></main>`,
  };

  const show = (to: Page): void => {
    page = to;
    const sheetOf = (inner: string, broad = false) => `<div class="sheet ${broad ? "broad" : ""}"><div role="dialog" aria-modal="true" aria-label="Paper on the table"><div class="paper">${inner}</div>${round("close", "back", "Back").replace('class="round"', 'class="round close"')}</div></div>`;
    const [top, side] = [el.querySelector(".paper")?.scrollTop ?? 0, el.querySelector(".folds")?.scrollLeft ?? 0];
    const which = `<nav class="tabs">${[M.STARTER_CARD, M.FULL_CARD].map((id) => `<button type="button" class="opt" data-go="whichcard" data-v="${id}" aria-pressed="${id === cardId}">${M.getCard(id).name.replace(/^The | Card$/g, "")}</button>`).join("")}</nav>`;
    el.innerHTML = terrace(to) + PAGES[to]() + (cardId ? sheetOf(which + card.html().replace(/^<h2>.*?<\/h2>/, ""), true) : "") + (albumIs ? sheetOf(albumHtml(albumIs === "sure")) : "") + (help ? `<div class="sheet"><div role="dialog" aria-modal="true" aria-label="Quick help"><div class="paper">${helpSheet(help)}</div>${round("close", "back", "Back").replace('class="round"', 'class="round close"')}</div></div>` : "");
    if (to === "menu") reel = wireReel(el, kept && !wish ? "open" : wish || lastWish());
    if (cardId) {
      el.querySelector(".paper")!.scrollTop = top;
      el.querySelector(".folds")!.scrollLeft = side;
      watchFolds(el);
    }
    const input = el.querySelector("input");
    if (input && !help) {
      input.focus();
      input.setSelectionRange(input.value.length, input.value.length);
    }
  };
  const go = (to: Page): void => {
    error = "";
    show(to);
  };

  const enter = async (): Promise<void> => {
    if (!name) return go("name");
    const joining = wish === "join";
    if (joining && code.length !== 4) return go("code");
    show("opening");
    try {
      const p: Plan = wish === "open" && kept ? { do: "open", code: kept.id } : { do: "table" };
      planTable(joining ? null : p);
      await (joining ? ctx.join(code, name) : ctx.create(name));
    } catch (e) {
      planTable(null);
      if (closed) return;
      error = (e as Error).message || "Something went wrong. Try again.";
      show(joining ? "code" : "menu");
    }
  };

  const press = (d: DOMStringMap): void => {
    const { go: what, v = "" } = d;
    if (cardId && what && card.press(what, v)) return show(page);
    switch (what) {
      case "in":
        return go("menu");
      case "prev":
      case "next":
        return reel.move(what === "next" ? 1 : -1);
      case "fold":
        return turnTo(el, v);
      case "whichcard":
        cardId = v;
        return show(page);
      case "wish":
        if (v === "album") {
          albumIs = "open";
          wish = v;
          return show(page);
        }
        if (v === "card") {
          cardId = M.STARTER_CARD;
          wish = v;
          return show(page);
        }
        wish = v;
        try {
          if (v !== "open") localStorage.setItem(LAST, v);
        } catch {
          // it opens on "Teach me" again
        }
        if (v === "learn") {
          el.style.display = "none";
          const back = (to: () => void) => () => {
            school?.close();
            school = null;
            el.style.display = "";
            to();
          };
          school = new School(root, name, back(() => show("menu")), back(() => ((wish = "table"), void enter())));
          return;
        }
        return void enter();
      case "askempty":
        albumIs = "sure";
        return show(page);
      case "keepalbum":
        albumIs = "open";
        return show(page);
      case "emptyalbum":
        emptyAlbum();
        albumIs = "";
        wish = "";
        return show(page);
      case "rename":
        wish = "";
        return go("name");
      case "emblem":
        name = el.querySelector<HTMLInputElement>("#mj-name")?.value.trim() ?? name;
        setPrefs({ emblem: Number(v) });
        return show("name");
      case "help":
      case "helppage":
        help = v || "card";
        return show(page);
      case "close":
        help = "";
        cardId = "";
        albumIs = "";
        return show(page);
      case "back":
        if (page === "title" || page === "menu") return ctx.quit();
        wish = "";
        return go("menu");
    }
  };

  el.addEventListener("click", (ev) => {
    const b = (ev.target as HTMLElement).closest<HTMLElement>("[data-go]");
    if (b) press(b.dataset);
    else if (page === "title") press({ go: "in" });
    else if ((help || cardId || albumIs) && !(ev.target as HTMLElement).closest(".sheet > div")) press({ go: "close" });
  });
  el.addEventListener("input", (ev) => {
    const input = ev.target as HTMLInputElement;
    if (input.id === "mj-code") code = input.value = input.value.toUpperCase().replace(/[^A-Z]/g, "");
    else {
      name = input.value.trim();
      el.querySelector(".namecard b")!.textContent = name;
    }
  });
  el.addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (page === "name") {
      if (!name) {
        error = "Write your name first.";
        return show("name");
      }
      if (!wish) return go("menu");
    } else if (code.length !== 4) {
      error = "A code has four letters, like KXRT.";
      return show("code");
    }
    void enter();
  });
  const onKey = (ev: KeyboardEvent): void => {
    if (school) return;
    if (ev.key === "Escape") press({ go: help || cardId || albumIs ? "close" : "back" });
    else if (page === "menu" && !help && !cardId && !albumIs && (ev.key === "ArrowLeft" || ev.key === "ArrowRight")) reel.move(ev.key === "ArrowRight" ? 1 : -1);
  };
  document.addEventListener("keydown", onKey);
  show(page);
  // What comes next: the table from my chair, and who sits there.
  fetchAhead("junie", "mae", "otis", "postcard", "invitation", "place_card", upright() ? "terrace_ipad" : "terrace_wide");
  return () => {
    closed = true;
    school?.close();
    document.removeEventListener("keydown", onKey);
    el.remove();
  };
}
