/**
 * The front door: loading, press start, the menu, and getting into a room. One step per screen.
 * Leaving a room comes back to the menu.
 */
import { NICKNAME_MAX_LENGTH } from "@backbone/shared";
import type { TitleScreenContext } from "../../framework/GameView.js";
import { gang, loadFront, logo } from "./front.js";
import { installAudio, play, wantMusic } from "./sfx.js";
import { closeSheets, openHowToPlay, openSettings, sheetOpen } from "./sheets.js";
import { stage } from "./stage.js";
import { btn, escapeAttr, escapeHtml, tapped } from "./ui.js";

type Page = "loading" | "title" | "menu" | "name" | "code";
let loaded = false;

export const loadingHtml = (words: string, endless = false): string =>
  `<div class="wf-load ${endless ? "endless" : ""}" role="status"><b>${escapeHtml(words)}…</b><i></i></div>`;

export function openTitleScreen(root: HTMLElement, ctx: TitleScreenContext): () => void {
  const s = stage();
  const el = document.createElement("div");
  el.className = "wf wf-front";
  el.innerHTML = `<div class="wf-ui"></div>`;
  root.appendChild(el);
  const ui = el.querySelector<HTMLElement>(".wf-ui")!;
  let page: Page = "loading";
  let closed = false;
  let busy = false;
  let error = ctx.notice ?? "";
  let name = ctx.nickname;
  let code = "";
  /** What the name is for: starting a game or joining one. */
  let next: "create" | "code" = "create";
  installAudio();
  wantMusic(true);

  const alert = (): string => `<p class="wf-error wf-strip" role="alert" ${error ? "" : "hidden"}>${escapeHtml(error)}</p>`;
  const html: Record<Page, () => string> = {
    loading: () => loadingHtml("Filling balloons"),
    title: () => `<h1 class="wf-sr">Water Fight</h1><div class="wf-start">${btn("Press start", "start", { cls: "big" })}</div>`,
    menu: () => `<h1 class="wf-sr">Water Fight</h1><nav class="wf-menu" aria-label="Main menu">${alert()}
        ${btn("Start a fight", "create", { cls: "big" })}${btn("Join a friend", "join", { cls: "big cyan" })}${btn("How to play", "howto", { cls: "purple" })}${btn("Settings", "settings", { cls: "blue" })}${btn("Quit to Game Night", "quit", { cls: "dark small" })}</nav>`,
    name: () => `<div class="wf-menu wf-form"><label class="wf-ink" for="wf-name">Your name</label>
        <input class="wf-input" id="wf-name" maxlength="${NICKNAME_MAX_LENGTH}" autocomplete="off" spellcheck="false" enterkeyhint="go" value="${escapeAttr(name)}" placeholder="Name">
        ${alert()}${btn(next === "create" ? "Let's go" : "Next", "go", { cls: "big" })}</div><div class="wf-corner l">${btn("Back", "menu", { cls: "small dark" })}</div>`,
    code: () => `<div class="wf-menu wf-form"><label class="wf-ink" for="wf-codebox">Your friend's code</label>
        <input class="wf-input code" id="wf-codebox" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" value="${escapeAttr(code)}" placeholder="ABCD">
        ${alert()}${btn("Jump in", "go", { cls: "big" })}</div><div class="wf-corner l">${btn("Back", "menu", { cls: "small dark" })}</div>`,
  };

  const scenery = (): void => {
    if (page === "loading") return;
    s.clear();
    gang(s, page !== "title", 0.5);
    logo(s, () => page !== "title");
  };
  const show = (to: Page): void => {
    page = to;
    ui.innerHTML = html[to]();
    scenery();
    const input = ui.querySelector<HTMLInputElement>("input");
    if (input) input.focus({ preventScroll: true });
    else if (to === "title") ui.querySelector<HTMLElement>("button")?.focus({ preventScroll: true });
  };
  const fail = (text: string): void => {
    error = text;
    play("bad");
    const p = ui.querySelector<HTMLElement>(".wf-error");
    if (p) {
      p.textContent = text;
      p.hidden = false;
    }
    ui.querySelector<HTMLElement>("input")?.focus({ preventScroll: true });
  };
  const connect = async (join: boolean): Promise<void> => {
    if (busy) return;
    busy = true;
    error = "";
    play("go");
    ui.innerHTML = loadingHtml(join ? "Jumping in" : "Opening the park", true);
    try {
      await (join ? ctx.join(code, name) : ctx.create(name));
    } catch (e) {
      busy = false;
      if (closed) return;
      error = (e as Error).message || "Something went wrong. Try again.";
      play("bad");
      show(join ? "code" : "name");
    }
  };
  const submit = (): void => {
    if (page === "name") {
      if (!name) return fail("Type your name first.");
      error = "";
      if (next === "create") return void connect(false);
      play("go");
      return show("code");
    }
    if (code.length !== 4) return fail("Codes are 4 letters, like KXRT.");
    void connect(true);
  };
  const go = (to: string): void => {
    if (busy) return;
    if (to === "go") return submit();
    if (to === "howto") return play("tick"), openHowToPlay();
    if (to === "settings") return play("tick"), openSettings();
    if (to === "quit") return play("tick"), ctx.quit();
    if (to !== "menu" || page !== "title") error = "";
    play(to === "start" ? "go" : "tick");
    if (to === "start" || to === "menu") return show("menu");
    next = to === "join" ? "code" : "create";
    show("name");
  };

  el.addEventListener("click", (ev) => {
    if (page === "title") go("start"); // the whole screen is the start button
    else {
      const t = tapped(ev);
      if (t) go(t.go);
    }
  });
  el.addEventListener("input", (ev) => {
    const input = ev.target as HTMLInputElement;
    if (input.id === "wf-codebox") code = input.value = input.value.toUpperCase().replace(/[^A-Z]/g, "");
    else name = input.value.trim();
  });
  const onKey = (ev: KeyboardEvent): void => {
    if (sheetOpen() || busy) return;
    if (page === "title" && !ev.metaKey && !ev.ctrlKey && !ev.altKey && ev.key !== "Tab") {
      ev.preventDefault();
      go("start");
    } else if ((page === "name" || page === "code") && ev.key === "Enter" && (ev.target as HTMLElement).tagName === "INPUT") {
      ev.preventDefault();
      submit();
    } else if ((page === "name" || page === "code") && ev.key === "Escape") go("menu");
    else if (page === "menu" && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) {
      const all = [...ui.querySelectorAll<HTMLElement>("nav button")];
      const at = all.indexOf(document.activeElement as HTMLElement);
      all[at < 0 ? 0 : (at + (ev.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]!.focus();
      ev.preventDefault();
    }
  };
  document.addEventListener("keydown", onKey);
  s.attach(el);
  s.onResize = scenery;

  const first: Page = ctx.startAt === "title" ? "title" : "menu";
  if (loaded) show(first);
  else {
    ui.innerHTML = html.loading();
    void loadFront((u) => ui.querySelector<HTMLElement>(".wf-load i")?.style.setProperty("--p", String(u))).then(() => {
      loaded = true;
      if (!closed) show(first);
    });
  }
  return () => {
    closed = true;
    document.removeEventListener("keydown", onKey);
    closeSheets();
    wantMusic(false);
    s.detach(el);
    el.remove();
  };
}
