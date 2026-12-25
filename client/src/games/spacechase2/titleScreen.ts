/**
 * The front door: loading, PRESS START and the main menu, between Game Night
 * and the lobby. Leaving a room comes back to the main menu.
 */
import { NICKNAME_MAX_LENGTH } from "@backbone/shared";
import { escapeAttr, escapeHtml } from "../../framework/dom.js";
import type { TitleScreenContext } from "../../framework/GameView.js";
import { ART } from "./boardSvg.js";
import { closeHowToPlay, openHowToPlay } from "./howToPlay.js";
import { artButton } from "./menuButton.js";
import { TITLE_ART } from "./menuParts.js";
import { loadPausedRace, reopenPausedRace } from "./saves.js";
import { closeSettings, isSettingsOpen, openSettings } from "./settings.js";
import { installAudioUnlock, play, wantMusic } from "./sfx.js";

/** Longest the loading screen waits for slow pictures before letting the player in. */
const LOAD_LIMIT_MS = 9000;
/** Shortest it stays up, so it never just flickers. */
const LOAD_MIN_MS = 900;

/** Loaded once per visit; coming back to the menu is instant. */
let loaded = false;

type Page = "loading" | "title" | "menu" | "play" | "paused";

export function openTitleScreen(root: HTMLElement, ctx: TitleScreenContext): () => void {
  let closed = false;
  let page: Page = "loading";
  let busy = false;
  let error = ctx.notice ?? "";
  let name = ctx.nickname;
  let code = "";
  /** The race this page couldn't get back into, if it was saved here when it was paused. */
  const lost = ctx.lostCode ? loadPausedRace() : null;
  installAudioUnlock();
  wantMusic(true);

  const el = document.createElement("div");
  root.appendChild(el);

  const show = (to: Page): void => {
    page = to;
    el.className = `sc2-screen sc2-front ${to === "play" || to === "paused" ? "menu play" : to === "title" ? "start" : to}`;
    el.innerHTML = PAGES[to]();
    if (to === "title") el.querySelector<HTMLElement>("button")!.focus({ preventScroll: true });
  };

  const alertHtml = () => `<p class="sc2-front-error" role="alert" ${error ? "" : "hidden"}>${escapeHtml(error)}</p>`;

  const PAGES: Record<Page, () => string> = {
    loading: () => loadingHtml("Loading"),
    title: () => `<div class="sc2-frontart" role="img" aria-label="Space Chase"></div>
      <div class="sc2-frontbtns"><div class="sc2-blink">${artButton("start", "press_start", "Press start")}</div></div>`,
    menu: () => `<div class="sc2-frontart" role="img" aria-label="Space Chase"></div>
      <nav class="sc2-frontbtns" aria-label="Main menu">${alertHtml()}
        ${artButton("play", "play", "Play")}${artButton("settings", "settings", "Settings")}${artButton("howto", "how_to_play", "How to play")}${artButton("quit", "quit", "Quit to Game Night")}
      </nav>`,
    paused: () => `<div class="sc2-frontart" role="img" aria-label="Space Chase"></div>
      <div class="sc2-frontbtns"><div class="sc2-playform sc2-pausedrace">
        <h2 class="sc2-chrome">Your race is saved</h2>
        <p>Race ${escapeHtml(ctx.lostCode ?? "")} stopped while everyone was away. This device kept a copy from when it was paused.</p>
        <p class="sc2-pausedwho">${escapeHtml(lost?.label.replace(" — ", ", ") ?? "")}</p>
        ${alertHtml()}
        <button class="sc2-framebtn sc2-go" type="button" data-go="reopen">Continue the race</button>
        <p class="sc2-pausedhint">You'll get a new code to share. A computer flies for anyone who isn't back.</p>
        <button class="sc2-framebtn" type="button" data-go="menu">Not now</button>
      </div></div>`,
    play: () => `<div class="sc2-frontart" role="img" aria-label="Space Chase"></div>
      <div class="sc2-frontbtns"><form class="sc2-playform">
        <label for="sc2-name">Pilot name</label>
        <input id="sc2-name" name="name" maxlength="${NICKNAME_MAX_LENGTH}" autocomplete="off" value="${escapeAttr(name)}" placeholder="Your name">
        <button class="sc2-framebtn" type="button" data-go="create">Start a new game</button>
        <label for="sc2-code">Or type a friend's code</label>
        <div class="sc2-coderow"><input id="sc2-code" name="code" maxlength="4" autocomplete="off" autocapitalize="characters" spellcheck="false" value="${escapeAttr(code)}" placeholder="CODE">
          <button class="sc2-framebtn" type="button" data-go="join">Join</button></div>
        ${alertHtml()}
        <button class="sc2-framebtn sc2-back" type="button" data-go="menu">Back</button>
      </form></div>`,
  };

  const fail = (message: string, focus?: string): void => {
    error = message;
    const p = el.querySelector<HTMLElement>(".sc2-front-error");
    if (p) {
      p.textContent = message;
      p.hidden = false;
    }
    play("bad");
    if (focus) el.querySelector<HTMLElement>(focus)?.focus();
  };

  /** A new room with the paused race in it (the hangar loads it on arrival). */
  const reopen = async (): Promise<void> => {
    if (busy || !lost) return;
    busy = true;
    error = "";
    play("warp");
    el.className = "sc2-screen sc2-front loading";
    el.innerHTML = loadingHtml("Opening your race", true);
    reopenPausedRace();
    try {
      await ctx.create(lost.host || name);
    } catch (e) {
      busy = false;
      if (closed) return;
      error = (e as Error).message || "Something went wrong. Try again.";
      play("bad");
      show("paused");
    }
  };

  const connect = async (join: boolean): Promise<void> => {
    if (busy) return;
    if (!name) return fail("Type your pilot name first.", "#sc2-name");
    if (join && code.length !== 4) return fail("Codes are 4 letters, like KXRT.", "#sc2-code");
    busy = true;
    error = "";
    play("warp");
    el.className = "sc2-screen sc2-front loading";
    el.innerHTML = loadingHtml(join ? "Joining your friend" : "Opening the hangar", true);
    try {
      await (join ? ctx.join(code, name) : ctx.create(name));
    } catch (e) {
      busy = false;
      if (closed) return;
      error = (e as Error).message || "Something went wrong. Try again.";
      play("bad");
      show("play");
    }
  };

  const go = (to: string, btn?: HTMLElement): void => {
    switch (to) {
      case "start":
        play("good");
        return show("menu");
      case "play":
      case "menu":
        play("tick");
        error = "";
        return show(to);
      case "settings":
        play("tick");
        return openSettings(btn);
      case "howto":
        play("tick");
        return openHowToPlay(btn);
      case "quit":
        play("tick");
        return ctx.quit();
      case "reopen":
        return void reopen();
      case "create":
      case "join":
        void connect(to === "join");
    }
  };

  el.addEventListener("click", (ev) => {
    const btn = (ev.target as HTMLElement).closest<HTMLElement>("[data-go]");
    // The whole title screen is the start button.
    if (page === "title") go("start");
    else if (btn) go(btn.dataset.go!, btn);
  });
  el.addEventListener("input", (ev) => {
    const input = ev.target as HTMLInputElement;
    if (input.id === "sc2-code") code = input.value = input.value.toUpperCase().replace(/[^A-Z]/g, "");
    else name = input.value.trim();
  });
  // Enter does the obvious thing for the box it's typed in.
  el.addEventListener("keydown", (ev) => {
    const id = (ev.target as HTMLElement).id;
    if (ev.key !== "Enter" || (id !== "sc2-code" && id !== "sc2-name")) return;
    ev.preventDefault();
    void connect(id === "sc2-code" || code.length === 4);
  });

  const onKey = (ev: KeyboardEvent): void => {
    if (isSettingsOpen() || document.querySelector(".sc2-howto-host")) return;
    if (page === "title" && !ev.metaKey && !ev.ctrlKey && !ev.altKey && ev.key !== "Tab") {
      ev.preventDefault();
      go("start");
    } else if (page === "play" && !busy && ev.key === "Escape") go("menu");
    else if (page === "menu" && (ev.key === "ArrowDown" || ev.key === "ArrowUp")) {
      const all = [...el.querySelectorAll<HTMLElement>(".sc2-menubtn")];
      const at = all.indexOf(document.activeElement as HTMLElement);
      all[at < 0 ? 0 : (at + (ev.key === "ArrowDown" ? 1 : all.length - 1)) % all.length]!.focus();
      ev.preventDefault();
    }
  };
  document.addEventListener("keydown", onKey);

  const first: Page = lost ? "paused" : ctx.startAt === "title" ? "title" : "menu";
  if (loaded) show(first);
  else {
    show("loading");
    void preload((u) => {
      const bar = el.querySelector<HTMLElement>(".sc2-loadbar");
      bar?.style.setProperty("--p", String(u));
      bar?.setAttribute("aria-valuenow", String(Math.round(u * 100)));
    }).then(() => {
      loaded = true;
      if (!closed) show(first);
    });
  }

  return () => {
    closed = true;
    document.removeEventListener("keydown", onKey);
    closeSettings();
    closeHowToPlay();
    wantMusic(false); // a room asks for it again straight away
    el.remove();
  };
}

function loadingHtml(words: string, endless = false): string {
  return `<div class="sc2-loadbox"><img src="${ART}/ui/logo.webp" alt="Space Chase" width="1000" height="350">
      <div class="sc2-loadbar ${endless ? "endless" : ""}" role="progressbar" aria-label="${escapeAttr(words)}" ${endless ? "" : 'aria-valuemin="0" aria-valuemax="100" aria-valuenow="0"'}><i></i></div>
      <p>${escapeHtml(words)}…</p></div>`;
}

/** Fetch the first screens' pictures, reporting how far along it is (0 to 1). */
async function preload(progress: (u: number) => void): Promise<void> {
  const tall = window.innerWidth < window.innerHeight;
  let done = 0;
  const one = (path: string): Promise<void> =>
    new Promise((resolve) => {
      const img = new Image();
      // A missing or slow picture never locks the door.
      img.onload = img.onerror = () => {
        progress(++done / TITLE_ART.length);
        resolve();
      };
      img.src = `${ART}/${path.replace("{}", tall ? "_portrait" : "")}`;
    });
  const wait = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));
  await Promise.all([Promise.race([Promise.all(TITLE_ART.map(one)), wait(LOAD_LIMIT_MS)]), wait(LOAD_MIN_MS)]);
}
