/**
 * Game Night's front door: an arcade at night with a machine for every game.
 * Swipe along the row, press START and the screen swallows you. A friend's
 * code goes in the coin panel. Nothing here scrolls and nothing is a form.
 */
import { NICKNAME_MAX_LENGTH } from "@backbone/shared";
import { escapeAttr, escapeHtml } from "../framework/dom.js";
import { games } from "../games/registry.js";
import { BODY, cleanCode, MARQUEE, machines, marquee, offset, PAINTING, place, SCREEN, type Cabinet } from "./cabinets.js";
import "./arcade.css";

export interface ArcadeContext {
  nickname: string;
  /** Why the player is back here, if something went wrong. */
  notice?: string;
  /** A friend's code from an invite link. */
  code?: string;
  /** The game the player just left: the view pulls back out of its screen. */
  from?: string;
  saveName(name: string): void;
  /** Open a game. Rejects with an ArcadeProblem or an Error the player can read. */
  start(gameType: string, nickname: string): Promise<void>;
  join(code: string, nickname: string): Promise<void>;
}

/** A refusal that a different name would fix. */
export class NameProblem extends Error {}

const ART = "/arcade";
/** The sign's bulbs, in % of the sign, clockwise from the top left. */
const BULBS = [
  [12.5, 16.8], [27.7, 16.8], [34.5, 16.8], [65.5, 16.8], [72.2, 16.8], [87.5, 16.8],
  [98.7, 37.2], [98.7, 47.5], [98.7, 57.8], [98.7, 68.1], [98.7, 78.3],
  [85.9, 97.7], [79.1, 97.7], [72.2, 97.7], [65.4, 97.7], [34.5, 97.7], [27.7, 97.7], [20.9, 97.7], [14, 97.7],
  [1.3, 78.3], [1.3, 68.1], [1.3, 57.8], [1.3, 47.5], [1.3, 37.2],
] as const;
/** Longest the lights stay off waiting for pictures. */
const LIGHTS_ON_MS = 4000;
/** A press that moves less than this is a tap. */
const TAP_PX = 8;

/** The machine the player last stood at, so coming back finds it. */
let lastGame = "";

export function openArcade(root: HTMLElement, ctx: ArcadeContext): () => void {
  const row = machines(games);
  const n = row.length;
  const still = window.matchMedia("(prefers-reduced-motion: reduce)");
  let name = ctx.nickname;
  let code = ctx.code ?? "";
  let pos = Math.max(0, row.findIndex((c) => c.gameType === (ctx.from ?? lastGame)));
  let target = pos;
  let raf = 0;
  let busy = false;
  let closed = false;
  /** What happens once there's a name: open the machine, or join with the code. */
  let next: "start" | "join" | "" = "";

  root.innerHTML = "";
  const el = document.createElement("div");
  el.className = "arc dark";
  el.innerHTML = `
    <div class="arc-world">
      <div class="arc-room"></div>
      <div class="arc-sign" role="img" aria-label="Game Night">${BULBS.map(([x, y], i) => `<i style="left:${x}%;top:${y}%;--i:${i % 4}"></i>`).join("")}</div>
      <div class="arc-row">${row.map(cabinetHtml).join("")}</div>
    </div>
    <div class="arc-hud">
      <button class="arc-arrow left" data-do="prev" aria-label="Previous game"></button>
      <button class="arc-arrow right" data-do="next" aria-label="Next game"></button>
      <p class="arc-note" role="alert" hidden></p>
      <div class="arc-go"><p class="arc-players" aria-live="polite"></p><button class="arc-start" data-do="start"></button></div>
      <button class="arc-tag" data-do="name"><small>Player</small><span class="arc-plate"></span></button>
      <button class="arc-codebtn" data-do="code"><small>Friend's code</small><span class="arc-panel">${windows("")}</span></button>
    </div>
    <div class="arc-over" hidden></div>
    <div class="arc-black" hidden><p>Loading</p></div>`;
  root.appendChild(el);

  const $ = <T extends HTMLElement>(sel: string) => el.querySelector<T>(sel)!;
  const world = $(".arc-world");
  const over = $(".arc-over");
  const black = $(".arc-black");
  const hud = $(".arc-hud");
  const cabs = [...el.querySelectorAll<HTMLElement>(".arc-cab")];
  const middle = () => ((Math.round(target) % n) + n) % n;

  // ---- the row

  const draw = (): void => {
    const wide = el.clientWidth > el.clientHeight;
    cabs.forEach((cab, i) => {
      const d = offset(i, pos, n);
      const p = place(d, wide ? 0.95 : 0.84);
      cab.style.visibility = Math.abs(d) < 3.7 ? "visible" : "hidden";
      cab.style.zIndex = String(20 - Math.round(Math.abs(d) * 4));
      cab.style.transform = `translate(${(p.x * 100 - 50).toFixed(2)}%, ${((-p.y * 100 * BODY.w) / BODY.h).toFixed(2)}%) scale(${p.scale.toFixed(4)})`;
      cab.style.setProperty("--light", p.light.toFixed(3));
    });
    // The room leans a touch the other way while the row turns.
    world.style.setProperty("--lean", (-Math.sin(pos * Math.PI * 2) * 0.8).toFixed(3));
  };

  /** The machine in the middle is the only one that plays. */
  const settle = (): void => {
    const at = middle();
    cabs.forEach((cab, i) => {
      cab.classList.toggle("on", i === at);
      const video = cab.querySelector("video");
      if (!video) return;
      if (i === at && !still.matches && !document.hidden) void video.play().catch(() => {});
      else video.pause();
    });
    const c = row[at]!;
    lastGame = c.gameType;
    $(".arc-players").innerHTML = `<span class="arc-sr">${escapeHtml(c.name)}. </span>${c.players ? `${c.players} players` : ""}`;
    $(".arc-start").setAttribute("aria-label", `Start ${c.name}`);
  };

  const turnTo = (to: number): void => {
    target = to;
    settle();
    if (still.matches) {
      pos = target;
      return draw();
    }
    cancelAnimationFrame(raf);
    let last = performance.now();
    const step = (now: number): void => {
      pos += (target - pos) * (1 - Math.exp(-(now - last) / 95));
      last = now;
      if (Math.abs(target - pos) < 0.002) {
        // Back to a small number, so the loop never drifts.
        pos = target = middle();
        return draw();
      }
      draw();
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
  };

  let drag: { id: number; x: number; from: number; moved: boolean; vx: number; t: number; px: number } | undefined;
  const rowEl = $(".arc-row");
  rowEl.addEventListener("pointerdown", (ev) => {
    if (busy || (ev.pointerType === "mouse" && ev.button !== 0)) return;
    cancelAnimationFrame(raf);
    drag = { id: ev.pointerId, x: ev.clientX, from: pos, moved: false, vx: 0, t: ev.timeStamp, px: ev.clientX };
  });
  rowEl.addEventListener("pointermove", (ev) => {
    if (!drag || ev.pointerId !== drag.id) return;
    const dx = ev.clientX - drag.x;
    if (!drag.moved && Math.abs(dx) < TAP_PX) return;
    if (!drag.moved) rowEl.setPointerCapture(ev.pointerId);
    drag.moved = true;
    const dt = Math.max(1, ev.timeStamp - drag.t);
    drag.vx = drag.vx * 0.6 + ((ev.clientX - drag.px) / dt) * 0.4;
    drag.t = ev.timeStamp;
    drag.px = ev.clientX;
    pos = drag.from - dx / (cabs[0]!.offsetWidth * 0.84);
    draw();
  });
  const drop = (ev: PointerEvent): void => {
    if (!drag || ev.pointerId !== drag.id) return;
    const d = drag;
    drag = undefined;
    if (!d.moved) {
      const cab = (document.elementFromPoint(ev.clientX, ev.clientY) as HTMLElement | null)?.closest<HTMLElement>(".arc-cab");
      if (cab && ev.type === "pointerup") pick(cabs.indexOf(cab));
      else turnTo(Math.round(pos));
      return;
    }
    // A flick or a short, clear swipe goes at least one machine along.
    const thrown = Math.round(pos - d.vx * 0.35);
    const start = Math.round(d.from);
    const went = pos - d.from;
    turnTo(thrown === start && (Math.abs(d.vx) > 0.35 || Math.abs(went) > 0.16) ? start + Math.sign(went) : thrown);
  };
  rowEl.addEventListener("pointerup", drop);
  rowEl.addEventListener("pointercancel", drop);

  let wheeled = 0;
  el.addEventListener(
    "wheel",
    (ev) => {
      ev.preventDefault();
      const by = Math.abs(ev.deltaX) > Math.abs(ev.deltaY) ? ev.deltaX : ev.deltaY;
      if (busy || !over.hidden || Math.abs(by) < 8 || ev.timeStamp - wheeled < 260) return;
      wheeled = ev.timeStamp;
      turnTo(Math.round(target) + Math.sign(by));
    },
    { passive: false }
  );

  /** Tap the machine in front to play it, any other to bring it here. */
  const pick = (i: number): void => {
    const d = offset(i, Math.round(target), n);
    if (d) turnTo(Math.round(target) + d);
    else void start();
  };

  // ---- into the machine

  /** The move that puts the middle machine's screen over the whole window. */
  const inside = (): string => {
    const was = world.style.transform;
    world.style.transform = "none";
    const r = cabs[middle()]!.querySelector(".arc-crt")!.getBoundingClientRect();
    world.style.transform = was;
    const w = el.clientWidth;
    const h = el.clientHeight;
    const s = Math.max(w / r.width, h / r.height) * 1.04;
    return `translate(${w / 2 - (r.left + r.width / 2) * s}px, ${h / 2 - (r.top + r.height / 2) * s}px) scale(${s})`;
  };

  const dive = async (): Promise<void> => {
    hud.classList.add("away");
    if (!still.matches) {
      const zoom = world.animate([{ transform: "none" }, { transform: inside() }], { duration: 720, easing: "cubic-bezier(.65,0,.75,.35)", fill: "forwards" });
      await zoom.finished.catch(() => {});
    }
    black.hidden = false;
  };

  const surface = (): void => {
    const zoomed = world.getAnimations();
    const from = still.matches ? "" : inside();
    zoomed.forEach((a) => a.cancel());
    black.hidden = true;
    hud.classList.remove("away");
    if (from) world.animate([{ transform: from }, { transform: "none" }], { duration: 620, easing: "cubic-bezier(.2,.7,.3,1)" });
  };

  const start = async (): Promise<void> => {
    if (busy) return;
    const c = row[middle()]!;
    const own = games.find((g) => g.gameType === c.gameType)?.openTitleScreen;
    // A game with its own title screen asks for the name itself.
    if (!name && !own) {
      next = "start";
      return showName();
    }
    busy = true;
    note("");
    shut();
    await dive();
    if (closed) return;
    try {
      await ctx.start(c.gameType, name);
    } catch (e) {
      busy = false;
      if (closed) return;
      surface();
      if (e instanceof NameProblem) {
        next = "start";
        showName(e.message);
      } else note(words(e));
    }
  };

  const join = async (): Promise<void> => {
    if (busy) return;
    if (code.length < 4) return showCode();
    if (!name) {
      next = "join";
      return showName();
    }
    busy = true;
    over.classList.add("working");
    say("Finding your friend");
    try {
      await ctx.join(code, name);
    } catch (e) {
      busy = false;
      if (closed) return;
      over.classList.remove("working");
      if (e instanceof NameProblem) {
        next = "join";
        return showName(e.message);
      }
      code = "";
      showCode(words(e));
    }
  };

  // ---- the two things a player types

  let back: HTMLElement | null = null;
  const openOver = (kind: string, html: string): void => {
    if (over.hidden) back = document.activeElement as HTMLElement | null;
    over.className = `arc-over ${kind}`;
    over.innerHTML = html;
    over.hidden = false;
    hud.inert = true;
    const input = over.querySelector("input")!;
    input.focus({ preventScroll: true });
    input.setSelectionRange(input.value.length, input.value.length);
  };
  const shut = (): void => {
    over.hidden = true;
    over.innerHTML = "";
    hud.inert = false;
    hudText();
    back?.focus({ preventScroll: true });
  };
  const say = (text: string, bad = false): void => {
    const p = over.querySelector<HTMLElement>(".arc-say");
    if (!p) return note(bad ? text : "");
    p.textContent = text;
    p.classList.toggle("bad", bad);
  };

  const showName = (problem = ""): void => {
    const invited = next === "join";
    openOver(
      "name",
      `<form class="arc-ask" role="dialog" aria-modal="true" aria-label="Your name">
        <h2 class="arc-neon">${invited ? "Your friend is waiting" : "Who's playing?"}</h2>
        <span class="arc-plate wide"><input id="arc-name" name="name" maxlength="${NICKNAME_MAX_LENGTH}" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="go" aria-label="Your name" placeholder="Your name" value="${escapeAttr(name)}"></span>
        <p class="arc-say ${problem ? "bad" : ""}" role="status">${escapeHtml(problem || (invited ? `Game code ${code}` : ""))}</p>
        <div class="arc-asks"><button type="button" class="arc-plate" data-do="back">Back</button><button type="submit" class="arc-press-btn">${next === "join" ? "Join" : next === "start" ? "Play" : "Done"}</button></div>
      </form>`
    );
  };

  const showCode = (problem = ""): void => {
    openOver(
      "code",
      `<form class="arc-ask" role="dialog" aria-modal="true" aria-label="Friend's code">
        <h2 class="arc-neon">Insert code</h2>
        <label class="arc-panel big">${windows(code)}<input id="arc-code" name="code" autocomplete="off" autocapitalize="characters" spellcheck="false" enterkeyhint="go" aria-label="Friend's 4-letter code" value="${escapeAttr(code)}"></label>
        <p class="arc-say ${problem ? "bad" : ""}" role="status">${escapeHtml(problem || "Type the 4 letters on your friend's screen")}</p>
        <div class="arc-asks"><button type="button" class="arc-plate" data-do="back">Back</button></div>
      </form>`
    );
  };

  over.addEventListener("input", (ev) => {
    const input = ev.target as HTMLInputElement;
    if (input.id !== "arc-code") return;
    code = input.value = cleanCode(input.value);
    over.querySelectorAll(".arc-panel b").forEach((b, i) => fill(b as HTMLElement, code, i));
    // The fourth letter is the coin dropping.
    if (code.length === 4) void join();
  });
  over.addEventListener("submit", (ev) => {
    ev.preventDefault();
    if (busy) return;
    const box = over.querySelector<HTMLInputElement>("#arc-name");
    if (!box) return void (code.length === 4 ? join() : say("Codes are 4 letters", true));
    const typed = box.value.trim();
    if (!typed) return say("Type your name first", true);
    name = typed;
    ctx.saveName(name);
    if (next === "start") void start();
    else if (next === "join") void join();
    else shut();
  });

  // ---- buttons and keys

  const hudText = (): void => {
    $(".arc-tag .arc-plate").textContent = name || "Add name";
  };
  let noteTimer: ReturnType<typeof setTimeout> | undefined;
  const note = (text: string): void => {
    clearTimeout(noteTimer);
    const p = $(".arc-note");
    p.textContent = text;
    p.hidden = !text;
    if (text) noteTimer = setTimeout(() => (p.hidden = true), 7000);
  };

  const does: Record<string, () => void> = {
    prev: () => turnTo(Math.round(target) - 1),
    next: () => turnTo(Math.round(target) + 1),
    start: () => void start(),
    name: () => {
      next = "";
      showName();
    },
    code: () => showCode(),
    back: () => {
      code = "";
      next = "";
      shut();
    },
  };
  el.addEventListener("click", (ev) => {
    const what = (ev.target as HTMLElement).closest<HTMLElement>("[data-do]")?.dataset.do;
    if (what && !busy) does[what]!();
  });
  const onKey = (ev: KeyboardEvent): void => {
    if (busy || ev.metaKey || ev.ctrlKey || ev.altKey) return;
    if (!over.hidden) {
      if (ev.key === "Escape") does.back!();
      return;
    }
    if (ev.key === "ArrowLeft") does.prev!();
    else if (ev.key === "ArrowRight") does.next!();
    else if ((ev.key === "Enter" || ev.key === " ") && !(document.activeElement as HTMLElement)?.dataset.do) {
      ev.preventDefault();
      void start();
    }
  };
  document.addEventListener("keydown", onKey);
  document.addEventListener("visibilitychange", settle);
  window.addEventListener("resize", draw);

  // ---- opening time

  draw();
  settle();
  hudText();
  void lightsOn([0, 1, n - 1].map((d) => cabs[(middle() + d) % n]!)).then(() => {
    if (closed) return;
    el.classList.remove("dark");
    if (ctx.from) surface();
    if (ctx.notice) note(ctx.notice);
    if (code) {
      next = "join";
      showName();
    }
  });

  return () => {
    closed = true;
    cancelAnimationFrame(raf);
    clearTimeout(noteTimer);
    document.removeEventListener("keydown", onKey);
    document.removeEventListener("visibilitychange", settle);
    window.removeEventListener("resize", draw);
    el.remove();
  };
}

const words = (e: unknown): string => (e as Error)?.message || "Something went wrong. Try again.";

const pct = (part: number, whole: number) => `${((part / whole) * 100).toFixed(3)}%`;

function cabinetHtml(c: Cabinet): string {
  const box = (r: typeof SCREEN) => `left:${pct(r.x, BODY.w)};top:${pct(r.y, BODY.h)};width:${pct(r.w, BODY.w)};height:${pct(r.h, BODY.h)}`;
  const m = marquee(c.name);
  const still = `${ART}/${c.attract}.webp`;
  const shows = c.clip
    ? `<video muted loop playsinline preload="none" poster="${still}" disablepictureinpicture tabindex="-1"><source src="${ART}/${c.attract}.webm" type="video/webm"><source src="${ART}/${c.attract}.mp4" type="video/mp4"></video>`
    : c.attract
      ? `<img class="arc-still" src="${still}" alt="" draggable="false"><em class="arc-press">Press start</em>`
      : `<span class="arc-insert"><b>${m.lines.map(escapeHtml).join("<br>")}</b><em>Press start</em></span>`;
  const body = `${ART}/${c.art ?? "cabinet_space_chase"}.webp`;
  return `<div class="arc-cab" aria-hidden="true">
      <span class="arc-crt" style="${box(SCREEN)}">${shows}<i></i></span>
      <img class="arc-body" style="${box(PAINTING)}" src="${body}" alt="" draggable="false">
      ${c.art ? "" : `<span class="arc-marquee" style="${box(MARQUEE)};--size:${m.size.toFixed(2)}">${m.lines.map(escapeHtml).join("<br>")}</span>`}
      <span class="arc-shine"><img style="${box(PAINTING)}" src="${body}" alt="" draggable="false"></span>
    </div>`;
}

/** The coin panel's four windows, with a cursor waiting in the next empty one. */
function windows(code: string): string {
  return [0, 1, 2, 3].map((i) => `<b class="${i === code.length ? "wait" : ""}" style="--n:${i}">${code[i] ?? ""}</b>`).join("");
}
function fill(b: HTMLElement, code: string, i: number): void {
  b.textContent = code[i] ?? "";
  b.classList.toggle("wait", i === code.length);
}

/** The lights come on once the room, the sign and the machines in front are painted. */
async function lightsOn(front: HTMLElement[]): Promise<void> {
  const tall = window.innerWidth < window.innerHeight;
  const load = (src: string) => {
    const img = new Image();
    img.src = src;
    return img.decode().catch(() => {}); // a missing picture never locks the door
  };
  const art = [`${ART}/room${tall ? "_portrait" : ""}.webp`, `${ART}/sign.webp`, `${ART}/btn_start.webp`, ...front.map((cab) => cab.querySelector<HTMLImageElement>(".arc-body")!.src)];
  await Promise.race([Promise.all([...art.map(load), document.fonts?.load('20px "SC2 Title"'), document.fonts?.load('20px "SC2 Text"')]), new Promise((r) => setTimeout(r, LIGHTS_ON_MS))]);
}
