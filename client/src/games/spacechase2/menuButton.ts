/** The painted menu buttons (PLAY, SETTINGS, LAUNCH...): the words are in the art, so each needs a label. */
import { ART } from "./boardSvg.js";

export function artButton(go: string, art: string, label: string, disabled = false): string {
  return `<button class="sc2-menubtn" data-go="${go}" aria-label="${label}" ${disabled ? "disabled" : ""} style="--art:url(${ART}/ui/btn_${art}.png);--hover:url(${ART}/ui/btn_${art}_hover.png)"></button>`;
}

/** One of the kit's small icons. */
export function icon(name: string, size = 20): string {
  return `<img class="sc2-icon" src="${ART}/ui/${name}.png" alt="" width="${size}" height="${size}">`;
}
