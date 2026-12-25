/** The pause screen every player sees while the game is stopped (the room holds all the clocks). */
import { escapeHtml } from "../../framework/dom.js";
import { ART } from "./boardSvg.js";
import { icon } from "./menuButton.js";

export function pauseHtml(o: { by: string; mine: boolean; code: string; canSave: boolean; canResume: boolean; leaving: boolean; kept: string }): string {
  const art = (act: string, name: string, label: string) =>
    `<button class="sc2-menubtn" data-act="${act}" aria-label="${label}" style="--art:url(${ART}/ui/btn_${name}.png);--hover:url(${ART}/ui/btn_${name}_hover.png)"></button>`;
  const body = o.leaving
    ? `<h2 class="sc2-chrome">Leave the race?</h2>
       <p>A computer will fly your ship. You can come back with the code <b>${escapeHtml(o.code)}</b>.</p>
       <button class="sc2-framebtn" data-act="leave-no">Keep racing</button>
       <button class="sc2-framebtn sc2-danger" data-act="leave-yes">Leave</button>`
    : `<h2 class="sc2-chrome">Paused</h2>
       ${o.by ? `<p>${o.mine ? "You" : escapeHtml(o.by)} paused the game for everyone.</p>` : ""}
       ${o.kept === "yes" ? `<p class="sc2-kept">Saved on this device. Safe to take a break.</p>` : o.kept === "no" ? `<p class="sc2-kept bad" role="alert">This device has no room to save the race. Keep this screen on, or it could be lost.</p>` : ""}
       ${o.canResume ? art("resume", "resume", "Resume") : ""}${art("settings", "settings", "Settings")}${art("howto", "how_to_play", "How to play")}
       ${o.canSave ? `<button class="sc2-framebtn" data-act="save">${icon("icon_save", 28)} Save game</button>` : ""}
       ${art("leave", "main_menu", "Main menu")}
       <p class="sc2-pausecode">Game code <b>${escapeHtml(o.code)}</b></p>`;
  return `<div class="sc2-screen sc2-pause" role="dialog" aria-modal="true" aria-label="Paused"><div class="sc2-pausebox">${body}</div></div>`;
}
