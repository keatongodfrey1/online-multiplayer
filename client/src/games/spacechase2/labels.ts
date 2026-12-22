/** Small wording and picture helpers shared by this game's screens. */
import { SC2_COLOR_INFO, type SC2ColorScheme } from "@backbone/shared";
import { ART } from "./boardSvg.js";

export const SAVES_KEY = "spacechase2-saves";

export function colorOf(scheme: string) {
  return SC2_COLOR_INFO[scheme as SC2ColorScheme] ?? SC2_COLOR_INFO.cobalt_dart;
}
export function spaceLabel(n: number): string {
  return n <= 0 ? "Start" : n >= 100 ? "Finish" : `Space ${n}`;
}
export function ordinal(n: number): string {
  return n === 1 ? "1st" : n === 2 ? "2nd" : n === 3 ? "3rd" : `${n}th`;
}

/** An ability's picture (decorative: its name is always next to it). */
export function abilityIcon(id: string, size = 32): string {
  return id ? `<img class="sc2-icon" src="${ART}/ui/ability_${id}.webp" alt="" width="${size}" height="${size}">` : "";
}
