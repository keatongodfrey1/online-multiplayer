/**
 * The full-screen pages that open over any Water Fight screen: pause, settings, how to play, the
 * fight so far, and "are you sure". They live on the page body, so a redraw underneath never
 * closes one.
 */
import { isCalm, setCalm } from "./motion.js";
import { CARD_INFO, COIN_VALUES } from "@backbone/shared/games/waterfight/constants";
import { isMuted, setMuted, turnChime } from "../../framework/turnAlert.js";
import { cardFace } from "./cardArt.js";
import { getVolume, play, setVolume, VOLUME_MAX } from "./sfx.js";
import { around, btn, escapeHtml, iconBtn, onSwipe, tapped } from "./ui.js";
import { cardDesc, cardName } from "./words.js";
import { icon } from "./cardArt.js";

interface Sheet {
  el: HTMLElement;
  close(): void;
}
const open: Sheet[] = [];

/** `act` gets each tapped button and says whether the sheet should be redrawn. */
export function openSheet(label: string, html: () => string, act: (go: string, v: string, sheet: Sheet) => boolean | void, onSwipeTo?: (dir: 1 | -1) => void): Sheet {
  const from = document.activeElement as HTMLElement | null;
  const el = document.createElement("div");
  el.className = "wf wf-sheet";
  el.setAttribute("role", "dialog");
  el.setAttribute("aria-modal", "true");
  el.setAttribute("aria-label", label);
  const draw = (): void => {
    el.innerHTML = `<div class="in">${html()}</div>`;
  };
  const stop = onSwipeTo
    ? onSwipe(el, (d) => {
        onSwipeTo(d);
        draw();
      })
    : undefined;
  const sheet: Sheet = {
    el,
    close() {
      stop?.();
      el.remove();
      const i = open.indexOf(sheet);
      if (i >= 0) open.splice(i, 1);
      if (from?.isConnected) from.focus({ preventScroll: true });
    },
  };
  el.addEventListener("click", (ev) => {
    const t = tapped(ev);
    if (!t) return;
    play("tick");
    if (t.go === "close") return sheet.close();
    if (act(t.go, t.v, sheet) && el.isConnected) {
      draw();
      el.querySelector<HTMLElement>(`[data-go="${t.go}"]${t.v ? `[data-v="${t.v}"]` : ""}`)?.focus({ preventScroll: true });
    }
  });
  open.push(sheet);
  document.body.appendChild(el);
  draw();
  el.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  return sheet;
}
export const sheetOpen = (): boolean => open.length > 0;
export function closeSheets(): void {
  for (const s of [...open]) s.close();
}
document.addEventListener("keydown", (ev) => {
  const top = open[open.length - 1];
  if (!top) return;
  if (ev.key === "Escape") {
    ev.stopImmediatePropagation();
    top.close();
  } else if (ev.key === "Tab") {
    const all = [...top.el.querySelectorAll<HTMLElement>("button:not([disabled])")];
    const at = all.indexOf(document.activeElement as HTMLElement);
    const to = ev.shiftKey ? at - 1 : at + 1;
    if (to < 0 || to >= all.length || at < 0) {
      ev.preventDefault();
      all[to < 0 ? all.length - 1 : 0]?.focus();
    }
  }
}, true);

// ---- settings ------------------------------------------------------------------

export function openSettings(): void {
  const level = (id: "music" | "sfx", name: string): string => `<div class="wf-row wf-strip"><span>${name}</span><span class="wf-step">
      ${btn("&minus;", "less", { value: id, cls: "small cyan", aria: `${name} down`, off: getVolume(id) <= 0 })}<b>${getVolume(id)}</b>
      ${btn("+", "more", { value: id, cls: "small cyan", aria: `${name} up`, off: getVolume(id) >= VOLUME_MAX })}</span></div>`;
  const flip = (id: string, name: string, yes: boolean): string =>
    `<div class="wf-row wf-strip"><span>${name}</span>${btn(yes ? "On" : "Off", id, { cls: `small ${yes ? "yellow" : "dark"}`, pressed: yes, aria: name })}</div>`;
  openSheet(
    "Settings",
    () => `<h2 class="wf-ink">Settings</h2><div class="wf-rows">${level("music", "Music")}${level("sfx", "Sound effects")}
      ${flip("chime", "Chime when it's my turn", !isMuted())}
      ${flip("calm", "Less motion and flashing", isCalm())}
      ${document.fullscreenEnabled ? flip("full", "Full screen", !!document.fullscreenElement) : ""}</div>${btn("Done", "close", { cls: "big" })}`,
    (go, v, sheet) => {
      if (go === "less" || go === "more") {
        const id = v as "music" | "sfx";
        setVolume(id, getVolume(id) + (go === "more" ? 1 : -1));
        if (id === "sfx") play("splash");
      } else if (go === "chime") {
        setMuted(!isMuted());
        turnChime();
      } else if (go === "calm") setCalm(!isCalm());
      else if (go === "full") {
        void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen())
          .catch(() => undefined)
          .then(() => sheet.el.querySelector('[data-go="full"] span')?.replaceChildren(document.fullscreenElement ? "On" : "Off"));
      }
      return true;
    },
  );
}

// ---- how to play ---------------------------------------------------------------

type Group = "basic" | "defense" | "mischief" | "attack";
const GROUPS: [Group, string][] = [["basic", "Main deck"], ["defense", "Defense Depot"], ["mischief", "Mischief Market"], ["attack", "Attack Arsenal"]];
const inGroup = (g: Group): string[] => Object.entries(CARD_INFO).filter(([, i]) => (i.stack ?? "basic") === g).map(([k]) => k);

/** `cost` is the shop price in this mode. */
export function openHowToPlay(cost?: number): void {
  const tip = (pic: string, title: string, text: string): string => `<div class="tip wf-strip">${icon(pic)}<span><b>${title}</b><br>${text}</span></div>`;
  // Every page fits its screen without scrolling, so a phone gets fewer things on each.
  const small = matchMedia("(max-width: 500px), (max-height: 500px)").matches;
  const tips = [
    tip("heart", "Be the last one with hearts", "Soak everyone else before they soak you."),
    tip("cards", "Your turn", "You draw 2 cards. In any order, you can play one Support card, visit the shop once and use your fighter's move once. Finish by attacking, or pass and draw 1 more card."),
    tip("balloon", "Throwing", "Pick a balloon, then tap someone. Draw a splash card to see if you hit."),
    tip("hit", "Missed?", "A Power Throw can still save it."),
    tip("miss", "Under attack?", "Block with a Dodge. The thrower can push through with a Power Throw. Big attacks never miss."),
    tip("shop", "The shop", `Everyone sees the cards for sale. ${cost ? `Each costs ${cost} coins. ` : ""}Sell cards from your hand to pay: Treasure is ${COIN_VALUES.treasure} coins, a Balloon ${COIN_VALUES.balloon}, a Wild ${COIN_VALUES.wild}. You don't get change.`),
    tip("skull", "Storm Clouds", "Lose your last heart and you become a Storm Cloud. Each turn you throw a free balloon at a random player. Land 2 and you're back in with 1 heart. That works once per game."),
  ];
  const pages: (() => string)[] = [
    ...(small ? [[0, 2], [2, 4], [4, 6], [6, 7]] : [[0, 3], [3, 5], [5, 7]]).map(([a, b]) => () => tips.slice(a, b).join("")),
    ...GROUPS.flatMap(([g, name]) => {
      const all = inGroup(g);
      const count = Math.ceil(all.length / (small ? 4 : 6)); // the pages share the cards evenly
      const each = Math.ceil(all.length / count);
      return Array.from({ length: count }, (_, n) => () => `<h3 class="wf-ink wf-legendhead">${name}</h3><div class="wf-legend">${all.slice(n * each, (n + 1) * each).map((k) => `<div>${cardFace(k)}<p><b>${escapeHtml(cardName(k))}</b> ${escapeHtml(cardDesc(k))}</p></div>`).join("")}</div>`);
    }),
  ];
  let at = 0;
  const go = (d: number): void => {
    at = around([...pages.keys()], at, d);
    play("swipe");
  };
  const s = openSheet(
    "How to play",
    () => `<h2 class="wf-ink">How to play</h2><div class="wf-tips">${pages[at]!()}</div>
      <div class="wf-foot"><div class="wf-pager">${iconArrow("prev")}<span class="wf-dots">${pages.map((_, i) => `<i class="${i === at ? "on" : ""}"></i>`).join("")}</span>${iconArrow("next")}</div>${btn("Got it", "close", { cls: "big" })}</div>`,
    (a) => {
      go(a === "next" ? 1 : -1);
      s.el.scrollTop = 0;
      return true;
    },
    go,
  );
}
export const iconArrow = (dir: "prev" | "next", cls = ""): string =>
  `<button type="button" class="${cls || "wf-pagebtn"} ${dir}" data-go="${dir}" aria-label="${dir === "prev" ? "Previous" : "Next"}"><svg viewBox="0 0 64 84" aria-hidden="true"><path d="${dir === "prev" ? "M56 6L8 40l44 38-12-37z" : "M8 6l48 34-44 38 12-37z"}" fill="#ffe14a" stroke="#150628" stroke-width="8" stroke-linejoin="round"/></svg></button>`;

// ---- pause, log and questions -----------------------------------------------------

export function openPause(o: { save?: () => void; log: () => string[]; cost: number; two: boolean; leave: () => void }): void {
  let saved = false;
  openSheet(
    "Game menu",
    () => `<h2 class="wf-ink">Time out</h2><div class="wf-menucol">${btn("Keep playing", "close", { cls: "big" })}${btn("How to play", "howto", { cls: "cyan" })}${btn("What happened", "log", { cls: "purple" })}${btn("Settings", "settings", { cls: "blue" })}
      ${o.save ? btn(saved ? "Saved!" : "Save this game", "save", { cls: "yellow", off: saved }) : ""}${btn("Leave the fight", "leave", { cls: "dark" })}
      <p class="wf-strip wf-waiting">The fight keeps going while this is open.</p></div>`,
    (go) => {
      if (go === "howto") openHowToPlay(o.cost);
      else if (go === "settings") openSettings();
      else if (go === "log") openLog(o.log());
      else if (go === "save") {
        o.save!();
        saved = true;
        return true;
      } else if (go === "leave") ask("Leave the fight?", o.two ? "With 2 players, that ends the fight." : "A computer player takes over for you.", "Leave", o.leave);
    },
  );
}
/** The log lines carry emoji for other uses; the comic draws its own pictures. */
export const plain = (s: string): string => s.replace(/[\p{Extended_Pictographic}\u{FE0F}\u{200D}]/gu, "").replace(/\s+/g, " ").trim();
function openLog(lines: string[]): void {
  openSheet("What happened", () => `<h2 class="wf-ink">What happened</h2><div class="wf-log">${[...lines].reverse().map((l) => `<p class="wf-strip">${escapeHtml(plain(l))}</p>`).join("") || "<p>Nothing yet!</p>"}</div>${btn("Back", "close")}`, () => undefined);
}
export function ask(title: string, text: string, yes: string, then: () => void): void {
  openSheet(title, () => `<div class="wf-menucol"><h2 class="wf-ink">${escapeHtml(title)}</h2>${text ? `<p class="wf-strip">${escapeHtml(text)}</p>` : ""}${btn(escapeHtml(yes), "yes")}${btn("Stay", "close", { cls: "cyan" })}</div>`, (_g, _v, s) => {
    s.close();
    then();
  });
}
export { iconBtn };
