/**
 * Pictures of cards, events and buttons: the paintings, and inked drawings for the buttons and the
 * fighters' moves, which have none. Nothing else shows a card. No emoji anywhere.
 */
import { CARD_INFO, EVENT_NAMES } from "@backbone/shared/games/waterfight/constants";
import { painting } from "./art.js";
import { cardName, explain } from "./words.js";

const K = "#150628";
const RED = "#ff3b3b";
const DARKRED = "#b5123a";
const BLUE = "#1f7bff";
const CY = "#00e5ff";
const YE = "#ffe14a";
const OR = "#ff8a1e";
const GR = "#46e08a";
const PK = "#ff2f7d";
const W = "#fff";
const WT = "#bdf1ff";
const SK = "#e9a56f";

/** A water balloon, the shape most of the game is about. */
const bal = (x: number, y: number, r: number, c = RED, d = DARKRED): string =>
  `<g transform="translate(${x} ${y}) scale(${r / 30})"><path d="M-7 27l-7 13 14-4 13 5-6-14z" fill="${d}"/><path d="M0-31c19 0 30 14 30 30S16 30 0 30-30 16-30-1s11-30 30-30z" fill="${c}"/><path d="M26-12c5 24-14 42-38 38-9-2-14-8-14-8 30 6 48-8 52-30z" fill="${d}" stroke="none"/><path d="M-19-9c2-8 7-12 14-13" stroke="#fff" stroke-width="6" fill="none"/></g>`;
const splash = (x: number, y: number, s: number, c = WT): string =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0-40l8 21 20-15-6 22 25-3-18 15 18 13-24 1 7 21-20-12L2 45l-9-22-20 13 6-22-26 1 19-15-18-14 24-1-6-20 20 12z" fill="${c}"/>`;
const star = (x: number, y: number, s: number, c = YE): string =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0-30l8 20 22 1-17 14 6 21L0 14l-19 12 6-21-17-14 22-1z" fill="${c}"/>`;
const card = (x: number, y: number, rot: number, c = PK): string =>
  `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-15" y="-21" width="30" height="42" rx="3" fill="${c}"/><path d="M0-9C5-1 7 2 7 6A7 7 0 0 1-7 6C-7 2-5-1 0-9z" fill="${WT}" stroke-width="3"/></g>`;
const hand = (x: number, y: number, s: number, rot = 0): string =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M-14 40v-18c-10-6-14-14-16-24-1-5 6-7 8-2l5 9v-32c0-7 9-7 9 0v-6c0-7 9-7 9 0v6c0-7 9-7 9 1v8c0-6 8-6 8 1v25c0 9-4 13-8 18v14z" fill="${SK}"/><path d="M-8-3v14M1-3v14M10 0v11" fill="none" stroke-width="3.5"/></g>`;
const heartShape = (x: number, y: number, s: number, c = "#ff3b5c"): string =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 30C-48 0-34-32-14-29-5-27 0-18 0-18S5-27 14-29C34-32 48 0 0 30z" fill="${c}"/><path transform="translate(${x} ${y}) scale(${s})" d="M-20-9c0-6 3-9 7-10" fill="none" stroke="#fff" stroke-width="6"/>`;

const ICONS: Record<string, string> = {
  // ---- fighters' moves ----
  striker: `${splash(56, 50, 1.12, OR)}${bal(50, 50, 28)}`,
  guardian: `<path d="M12 86V30l12-14 12 12 14-16 14 16 12-12 12 14v56z" fill="${BLUE}"/><path d="M28 80V44M44 80V36M60 80V40M76 80V48" stroke="${WT}" fill="none"/>`,
  trickster: `${card(66, 34, 16)}${hand(38, 58, 0.95, 40)}`,
  speedster: `<path d="M4 34h24M0 50h20M4 66h22" fill="none"/>${bal(48, 40, 19)}${bal(74, 62, 19, YE, "#c46a00")}`,
  survivor: `${heartShape(50, 52, 1.2)}`,
  tycoon: `<path d="M8 34l80-10 5 34-79 14z" fill="${YE}"/>${star(34, 50, 0.6, W)}<path d="M54 42l28-4M56 54l22-3" fill="none"/>`,
  // ---- controls ----
  target: `<circle cx="50" cy="50" r="34" fill="none" stroke-width="20"/><circle cx="50" cy="50" r="34" fill="none" stroke="${YE}" stroke-width="10"/><path d="M50 0v30M50 70v30M0 50h30M70 50h30" stroke-width="18"/><path d="M50 2v26M50 72v26M2 50h26M72 50h26" stroke="${YE}" stroke-width="8"/>`,
  dice: `<path d="M14 30L60 14l26 40-46 32z" fill="${W}"/>${[[34, 40], [50, 50], [66, 60], [60, 32], [38, 66]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${PK}"/>`).join("")}`,
  pass: `<path d="M12 20l34 30-34 30zM48 20l34 30-34 30z" fill="${YE}"/>`,
  cards: `${card(34, 54, -16, CY)}${card(62, 50, 12, PK)}`,
  shop: `<path d="M16 44h68v44H16z" fill="#fff"/><path d="M8 20h84l4 24c-8 10-18 10-23 0-5 10-18 10-23 0-5 10-18 10-23 0-5 10-15 10-23 0z" fill="${PK}"/><path d="M31 20l-4 24M50 20v24M69 20l4 24" fill="none"/><path d="M28 60h18v28H28z" fill="${CY}"/><path d="M54 60h20v14H54z" fill="${YE}"/>`,
  help: `<path d="M10 14l78-6 4 70-34 3-10 15-8-13-28 2z" fill="${CY}"/><path d="M34 34c0-18 32-18 32 0 0 12-16 10-16 23" fill="none" stroke-width="18"/><path d="M34 34c0-18 32-18 32 0 0 12-16 10-16 23" fill="none" stroke="#fff" stroke-width="8"/><circle cx="50" cy="69" r="6" fill="#fff"/>`,
  gear: `<path d="M42 6h16l3 13 11 5 12-7 11 12-8 11 4 11 13 3-1 15-13 2-6 10 6 12-13 9-10-9-11 2-6 12-15-4 1-13-9-7-13 4-7-13 10-9-1-11-11-8 6-14 13 2 8-8-3-12z" fill="${CY}" transform="translate(4 3) scale(.92)"/><circle cx="50" cy="50" r="14" fill="${W}"/>`,
  pause: `<path d="M24 16h18v68H24zM58 16h18v68H58z" fill="#fff"/>`,
  clock: `<circle cx="50" cy="52" r="36" fill="#fff"/><path d="M50 28v26l16 10" fill="none"/><path d="M40 6h20v10H40z" fill="${PK}"/>`,
  lock: `<path d="M30 46V30c0-24 40-24 40 0v16" fill="none"/><path d="M18 44h64v42H18z" fill="${YE}"/>`,
  bot: `<path d="M50 18V8" fill="none"/><circle cx="50" cy="8" r="6" fill="${RED}"/><rect x="16" y="20" width="68" height="56" rx="10" fill="#9fb2d9"/><rect x="26" y="34" width="48" height="20" rx="6" fill="${K}"/><circle cx="38" cy="44" r="6" fill="${CY}" stroke="none"/><circle cx="62" cy="44" r="6" fill="${CY}" stroke="none"/><path d="M34 65h32" fill="none"/>`,
  cross: `<path d="M20 12l30 24 28-26 14 14-26 28 24 28-14 14-28-26-28 26-14-16 26-28L8 26z" fill="${RED}"/>`,
  check: `<path d="M12 54l14-14 16 16 34-40 14 13-47 56z" fill="${GR}"/>`,
};

/** The file name of a card's or event's painting, made from the name players see. */
export const paintingName = (kind: string): string => {
  const fixed: Record<string, string> = { heart: "heart_full", heartless: "heart_empty", coin: "coin", skull: "storm_cloud", hit: "card_power_throw", striker: "", splashhit: "splash_hit", splashmiss: "splash_miss" };
  if (kind in fixed) return fixed[kind]!;
  const slug = (explain(kind)?.name ?? "").toLowerCase().replace("&", "and").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return kind in EVENT_NAMES ? `event_${slug}` : `card_${slug}`;
};
const drawn = (name: string, cls: string): string =>
  `<svg class="wf-ico ${cls}" viewBox="-4 -4 108 108" aria-hidden="true"><g stroke="${K}" stroke-width="5.500" stroke-linejoin="round" stroke-linecap="round">${ICONS[name] ?? ICONS.cards}</g></svg>`;
/** A picture of a card, event or button: painted when there is one, inked by hand otherwise. */
export const icon = (name: string, cls = "", fighter = ""): string => {
  // A Dodge shows whoever is dodging, when they have a fighter.
  const art = (name === "miss" && fighter && painting(`card_dodge_${fighter}`)) || painting(paintingName(name));
  return art ? `<img class="wf-ico ${cls}" src="${art}" alt="" draggable="false">` : drawn(name, cls);
};

/** What a card is for, which decides its color. */
export type Family = "attack" | "defense" | "mischief" | "power" | "treasure";
export function family(kind: string): Family {
  const stack = CARD_INFO[kind as keyof typeof CARD_INFO]?.stack;
  if (stack) return stack;
  if (kind === "balloon") return "attack";
  if (kind === "miss") return "defense";
  return kind === "treasure" ? "treasure" : "power";
}

/** The printed front of a card (no text to read except its name; one tap explains it). */
export const cardFace = (kind: string, fighter = ""): string =>
  `<span class="wf-face ${family(kind)}"><span class="wf-face-in">${icon(kind, "", fighter)}<b>${cardName(kind)}</b></span></span>`;
/** Face down. The painting has its own border, so it fills the whole card. */
export const cardBackFace = (): string => `<span class="wf-face back"><img src="${painting("card_back")}" alt="" draggable="false"></span>`;
