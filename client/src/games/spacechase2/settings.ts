/**
 * This device's settings: sound levels, the turn chime and full screen. Opened
 * from the main menu, the pause menu and the gear beside the board. Lives on
 * document.body so a redraw underneath never closes it.
 */
import { isMuted, setMuted, turnChime } from "../../framework/turnAlert.js";
import { icon } from "./menuButton.js";
import { getMusicVolume, getSfxVolume, play, setMusicVolume, setSfxVolume, VOLUME_MAX } from "./sfx.js";

let host: HTMLElement | null = null;
let opener: HTMLElement | null = null;

export function isSettingsOpen(): boolean {
  return !!host;
}

export function openSettings(from?: HTMLElement): void {
  if (host) return;
  opener = from ?? null;
  host = document.createElement("div");
  host.className = "sc2-settings-host";
  host.innerHTML = `<div class="sc2-screen sc2-settings" role="dialog" aria-modal="true" aria-label="Settings">
      <div class="sc2-console" aria-hidden="true"></div>
      <div class="sc2-consolepanel">
        <h2 class="sc2-chrome">Settings</h2>
        ${slider("music", "Music", getMusicVolume())}
        ${slider("sfx", "Sound effects", getSfxVolume())}
        ${toggle("chime", `${bell()} Your turn chime`, !isMuted())}
        ${document.fullscreenEnabled ? toggle("full", "Full screen", !!document.fullscreenElement) : ""}
        <button class="sc2-framebtn" data-set="done">Done</button>
      </div>
    </div>`;
  host.addEventListener("input", onInput);
  host.addEventListener("change", onChange);
  host.addEventListener("click", onClick);
  document.addEventListener("keydown", onKey, true);
  document.addEventListener("fullscreenchange", onFull);
  document.body.appendChild(host);
  host.querySelector<HTMLElement>("input")?.focus();
}

export function closeSettings(): void {
  if (!host) return;
  document.removeEventListener("keydown", onKey, true);
  document.removeEventListener("fullscreenchange", onFull);
  host.remove();
  host = null;
  if (opener?.isConnected) opener.focus();
  opener = null;
}

/** The bell beside the chime switch: ringing, or crossed out. */
const bell = (): string => `<span class="sc2-bell">${icon(isMuted() ? "icon_bell_off" : "icon_bell_on", 32)}</span>`;

function slider(id: string, label: string, v: number): string {
  return `<label class="sc2-setrow"><span>${label}</span>
    <span class="sc2-slider"><input type="range" min="0" max="${VOLUME_MAX}" step="1" value="${v}" data-set="${id}" style="--v:${v / VOLUME_MAX}"><b>${v}</b></span></label>`;
}

function toggle(id: string, label: string, on: boolean): string {
  return `<div class="sc2-setrow"><span>${label}</span>
    <button class="sc2-switch" role="switch" aria-checked="${on}" aria-label="${label.replace(/<[^>]+>/g, "").trim()}" data-set="${id}"></button></div>`;
}

function onInput(ev: Event): void {
  const el = ev.target as HTMLInputElement;
  const v = Number(el.value);
  el.style.setProperty("--v", String(v / VOLUME_MAX));
  el.nextElementSibling!.textContent = String(v);
  if (el.dataset.set === "music") setMusicVolume(v);
  else setSfxVolume(v);
}

/** Let go of the effects slider: hear what that level sounds like. */
function onChange(ev: Event): void {
  if ((ev.target as HTMLElement).dataset.set === "sfx") play("good");
}

function onClick(ev: Event): void {
  const btn = (ev.target as HTMLElement).closest<HTMLElement>("button[data-set]");
  if (!btn) return;
  play("tick");
  switch (btn.dataset.set) {
    case "done":
      return closeSettings();
    case "chime":
      setMuted(!isMuted());
      btn.setAttribute("aria-checked", String(!isMuted()));
      btn.parentElement!.querySelector(".sc2-bell")!.outerHTML = bell();
      return turnChime();
    case "full":
      void (document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {});
  }
}

function onFull(): void {
  host?.querySelector('[data-set="full"]')?.setAttribute("aria-checked", String(!!document.fullscreenElement));
}

function onKey(ev: KeyboardEvent): void {
  if (ev.key !== "Escape") return;
  ev.stopPropagation(); // only this layer closes, not the menu under it
  closeSettings();
}
