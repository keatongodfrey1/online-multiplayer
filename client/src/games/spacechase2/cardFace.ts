/**
 * What the front of a card says at a glance: the big result ("ALL SHIPS +3")
 * above the full rule, and the rule's key words in color.
 */
import type { SC2CardKey } from "@backbone/shared/games/spacechase2/constants";
import { escapeHtml } from "../../framework/dom.js";

/** good = cyan, bad = red, warp = violet (jumps and swaps). */
export type Tone = "good" | "bad" | "warp";
/** Small label, giant result, color. A card has one or two. */
export type Headline = readonly [who: string, big: string, tone: Tone];

const send = (space: number): Headline[] => [["Go or send to", String(space), "warp"]];

export const CARD_HEADLINE: Record<SC2CardKey, readonly Headline[]> = {
  the_moon: [["You", "+5", "good"]],
  robotic_planet: [["Your roll", "x2", "good"]],
  space_dragon: [["You", "+5", "good"]],
  space_credit: [["You", "+20", "good"]],
  earth: [["You", "+10", "good"]],
  cosmic_chaos: [["All ships", "+7", "good"]],
  tidal_wave: [["All ships", "+3", "good"]],
  rover: [
    ["You", "+7", "good"],
    ["Others", "+5", "good"],
  ],
  cosmic_thunder: [["1st place", "-5", "bad"]],
  asteroid: [["You", "-3", "bad"]],
  alien_fireball: [["You", "-7", "bad"]],
  alien_space_craft: [["You", "-20", "bad"]],
  time_bomb: [["You go to", "Start", "bad"]],
  meteor_shower: [["All ships", "-5", "bad"]],
  solar_flare: [["Ships ahead", "-5", "bad"]],
  nuclear_bomb: [["1 ship goes to", "Start", "bad"]],
  blaster: [["1 ship", "-3", "bad"]],
  alien_pirate: [["1 ship", "-10", "bad"]],
  fighter_jet: [
    ["You", "+3", "good"],
    ["1 ship", "-3", "bad"],
  ],
  black_hole: [["1 ship", "-15", "bad"]],
  ion_space_bomb: [["1 ship loses", "a turn", "bad"]],
  space_kraken: [["Turns lost", "3", "bad"]],
  white_hole: send(52),
  cosmic_space_spear: send(60),
  space_dice: send(66),
  space_permit: send(30),
  apollo_11: send(45),
  time_travel: [
    ["Odd", "20", "warp"],
    ["Even", "80", "warp"],
  ],
  shooting_star: send(70),
  six_seven: [["Send a ship to", "6-7", "warp"]],
  light_speed: [["Extra turns", "+2", "good"]],
  nebula: [["Extra turn", "+1", "good"]],
  ufo: send(75),
  time_loop: [["Last roll", "Again", "good"]],
  rocket: [["Jump", "Ahead", "good"]],
  space_gun: [["Turns lost", "2", "bad"]],
  alien_space_army: [["Turns lost", "3", "bad"]],
  shield_generator: [["Keep it to", "Block", "good"]],
  space_suit: [["Next card move", "x2", "good"]],
  satellite: [["Next cards", "5", "warp"]],
  worm_hole: [["2 ships", "Swap", "warp"]],
};

const KEY_WORDS: readonly [RegExp, Tone][] = [
  [/\b(?:go(?:es)? )?back(?: to Start| \d+(?: spaces)?)|\bloses? (?:a turn|\d+ turns)/gi, "bad"],
  [/\bforward \d+(?: spaces)?|\b\d+ extra turns?\b|\bdoubled?\b|\bblock 1 card or 1 black hole\b/gi, "good"],
  [/\bSpace \d+(?: or \d+)?|\bSwap places\b/g, "warp"],
];

/** The rule as HTML, with its key words colored. */
export function cardTextHtml(text: string): string {
  let html = escapeHtml(text);
  for (const [re, tone] of KEY_WORDS) html = html.replace(re, (m) => `<em class="${tone}">${m}</em>`);
  return html;
}

export function headlineHtml(key: SC2CardKey): string {
  return CARD_HEADLINE[key]
    .map(([who, big, tone]) => `<span class="sc2-head ${tone}"><i>${escapeHtml(who)}</i><b>${escapeHtml(big)}</b></span>`)
    .join("");
}
