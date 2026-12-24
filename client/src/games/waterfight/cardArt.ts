/**
 * Inked drawings for every card, event and button. They stand in until painted cards exist, and
 * they are the only place pictures of cards come from. No emoji anywhere.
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
const PU = "#8a3ff0";
const PK = "#ff2f7d";
const W = "#fff";
const WT = "#bdf1ff";
const SK = "#e9a56f";

/** A water balloon, the shape most of the game is about. */
const bal = (x: number, y: number, r: number, c = RED, d = DARKRED): string =>
  `<g transform="translate(${x} ${y}) scale(${r / 30})"><path d="M-7 27l-7 13 14-4 13 5-6-14z" fill="${d}"/><path d="M0-31c19 0 30 14 30 30S16 30 0 30-30 16-30-1s11-30 30-30z" fill="${c}"/><path d="M26-12c5 24-14 42-38 38-9-2-14-8-14-8 30 6 48-8 52-30z" fill="${d}" stroke="none"/><path d="M-19-9c2-8 7-12 14-13" stroke="#fff" stroke-width="6" fill="none"/></g>`;
const splash = (x: number, y: number, s: number, c = WT): string =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0-40l8 21 20-15-6 22 25-3-18 15 18 13-24 1 7 21-20-12L2 45l-9-22-20 13 6-22-26 1 19-15-18-14 24-1-6-20 20 12z" fill="${c}"/>`;
const drop = (x: number, y: number, s: number, c = CY): string =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0-18C8-6 13 1 13 8A13 13 0 0 1-13 8C-13 1-8-6 0-18z" fill="${c}"/>`;
const gem = (x: number, y: number, s: number, c = CY, d = "#0a9fd0"): string =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-20-22h40l16 18L0 34-36-4z" fill="${c}"/><path d="M-36-4h72L0 34z" fill="${d}"/><path d="M-20-22L-11-4 0 34 11-4 20-22M-11-4L0-22 11-4" fill="none" stroke-width="3.5"/></g>`;
const star = (x: number, y: number, s: number, c = YE): string =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0-30l8 20 22 1-17 14 6 21L0 14l-19 12 6-21-17-14 22-1z" fill="${c}"/>`;
const card = (x: number, y: number, rot: number, c = PK): string =>
  `<g transform="translate(${x} ${y}) rotate(${rot})"><rect x="-15" y="-21" width="30" height="42" rx="3" fill="${c}"/><path d="M0-9C5-1 7 2 7 6A7 7 0 0 1-7 6C-7 2-5-1 0-9z" fill="${WT}" stroke-width="3"/></g>`;
const hand = (x: number, y: number, s: number, rot = 0): string =>
  `<g transform="translate(${x} ${y}) rotate(${rot}) scale(${s})"><path d="M-14 40v-18c-10-6-14-14-16-24-1-5 6-7 8-2l5 9v-32c0-7 9-7 9 0v-6c0-7 9-7 9 0v6c0-7 9-7 9 1v8c0-6 8-6 8 1v25c0 9-4 13-8 18v14z" fill="${SK}"/><path d="M-8-3v14M1-3v14M10 0v11" fill="none" stroke-width="3.5"/></g>`;
const arrow = (d: string, c = YE): string => `<path d="${d}" fill="none" stroke="${K}" stroke-width="20" stroke-linecap="butt"/><path d="${d}" fill="none" stroke="${c}" stroke-width="10" stroke-linecap="butt"/>`;
const head = (x: number, y: number, rot: number, c = YE): string => `<path transform="translate(${x} ${y}) rotate(${rot})" d="M-3-17L20 0-3 17z" fill="${c}"/>`;
const eye = (x: number, y: number, s: number, c = CY): string =>
  `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-30 0C-14-22 14-22 30 0 14 22-14 22-30 0z" fill="#fff"/><circle r="12" fill="${c}"/><circle r="5" fill="${K}" stroke="none"/></g>`;
const cloudy = (x: number, y: number, s: number, c = "#c9d6ff"): string =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M-28 16C-44 16-44-6-28-7-28-26-4-30 3-17 16-27 34-16 29-2 44 0 42 16 28 16z" fill="${c}"/>`;
const boltShape = (x: number, y: number, s: number, c = YE): string => `<path transform="translate(${x} ${y}) scale(${s})" d="M8-34L-18 5h15L-9 36 20-7H4L16-34z" fill="${c}"/>`;
const sun = (x: number, y: number, s: number): string =>
  `<g transform="translate(${x} ${y}) scale(${s})">${[0, 45, 90, 135, 180, 225, 270, 315].map((a) => `<path transform="rotate(${a})" d="M-7-25L0-43l7 18z" fill="${OR}"/>`).join("")}<circle r="23" fill="${YE}"/></g>`;
const heartShape = (x: number, y: number, s: number, c = "#ff3b5c"): string =>
  `<path transform="translate(${x} ${y}) scale(${s})" d="M0 30C-48 0-34-32-14-29-5-27 0-18 0-18S5-27 14-29C34-32 48 0 0 30z" fill="${c}"/><path transform="translate(${x} ${y}) scale(${s})" d="M-20-9c0-6 3-9 7-10" fill="none" stroke="#fff" stroke-width="6"/>`;
const waveShape = (y: number, c = BLUE): string => `<path d="M4 ${y + 38}V${y + 12}C16 ${y - 20} 44 ${y - 26} 60 ${y - 4}c-14-4-24 4-20 16 14 12 40 12 56-2v28z" fill="${c}"/><path d="M12 ${y + 8}C22 ${y - 10} 38 ${y - 14} 50 ${y - 8}" fill="none" stroke="#fff" stroke-width="6"/>`;
const chest = `<path d="M14 48h72v34H14z" fill="#b5651d"/><path d="M14 48c0-34 72-34 72 0z" fill="#d98a35"/><path d="M42 42h16v18H42z" fill="${YE}"/><path d="M14 48h28M58 48h28" fill="none"/>`;
const box = (c = "#d98a35", d = "#a85f1c"): string => `<path d="M12 40l38-14 38 14-38 15z" fill="${c}"/><path d="M12 40v32l38 16V55z" fill="${d}"/><path d="M88 40v32L50 88V55z" fill="${c}"/><path d="M31 33l38 15v13" fill="none" stroke="${YE}" stroke-width="6"/>`;
const bucket = `<path d="M20 34h60l-8 50H28z" fill="#9fb2d9"/><ellipse cx="50" cy="34" rx="30" ry="9" fill="${CY}"/><path d="M21 33C22 4 78 4 79 33" fill="none"/>`;
const umbrella = `<path d="M50 46v34c0 12 17 12 17 0" fill="none" stroke="${K}" stroke-width="13"/><path d="M50 46v34c0 12 17 12 17 0" fill="none" stroke="${YE}" stroke-width="5"/><path d="M8 50C10 4 90 4 92 50c-8-9-20-9-28 0-8-9-20-9-28 0-8-9-20-9-28 0z" fill="${BLUE}"/><path d="M36 50C36 30 42 20 50 15c8 5 14 15 14 35-8-9-20-9-28 0z" fill="${CY}"/>`;
const ice = (x: number, y: number, s: number): string => `<g transform="translate(${x} ${y}) scale(${s})" fill="none">${[["#150628", 17], ["#e9fbff", 8]].map(([c, w]) => `<path stroke="${c}" stroke-width="${w}" d="M0-34V34M-29-17L29 17M-29 17L29-17M-9-30L0-21 9-30M-9 30L0 21 9 30M-30-6l12-3-3-13M30 6L18 9l3 13M-30 6l12 3-3 13M30-6L18-9l3-13"/>`).join("")}</g>`;

const ICONS: Record<string, string> = {
  balloon: bal(50, 48, 34),
  miss: `<path d="M20 86l10-34 14 6-6 28z" fill="${PK}" opacity=".9"/><circle cx="35" cy="34" r="13" fill="${PK}"/><path d="M36 86l12-36 16 7-8 29z" fill="${CY}"/><circle cx="56" cy="32" r="13" fill="${CY}"/><path d="M52 86l14-37 18 8-10 29z" fill="${W}"/><circle cx="76" cy="30" r="14" fill="${W}"/><path d="M4 22h18M2 40h14M4 58h12" fill="none"/>`,
  hit: `${splash(54, 50, 1.05, OR)}<path d="M8 66l16-28 34-12 26 14 3 24-22 16-30-2z" fill="${SK}"/><path d="M58 28l-4 20 32 0M53 48l-3 16 36-2M30 36l10 20-10 10" fill="none"/>`,
  treasure: gem(50, 47, 1.12),
  wild: `${splash(50, 50, 1.08, PU)}${star(50, 50, 1.12)}`,
  event: `${cloudy(50, 36, 1.05)}${boltShape(50, 66, 0.72)}`,
  umbrella,
  backpack: `<path d="M34 28C34 4 66 4 66 28" fill="none"/><path d="M20 42c0-24 60-24 60 0v44H20z" fill="${RED}"/><path d="M30 58h40v28H30z" fill="${DARKRED}"/><path d="M20 46c20 12 40 12 60 0" fill="none"/><path d="M44 50h12v14H44z" fill="${YE}"/>`,
  firstaid: `<path d="M36 26c0-14 28-14 28 0" fill="none"/><rect x="12" y="26" width="76" height="56" rx="7" fill="#fff"/><path d="M42 36h16v11h11v15H58v11H42V62H31V47h11z" fill="${RED}"/>`,
  towel: `<path d="M12 28C30 14 52 36 86 18l4 38C60 74 40 50 18 68z" fill="${YE}"/><path d="M15 44c22-14 44 10 74-8M17 56c22-14 44 8 73-8" fill="none" stroke="${PK}" stroke-width="6"/><path d="M20 70l-3 16M32 66l-1 16" fill="none"/>`,
  goggles: `<path d="M4 44c10-10 82-10 92 0v14H4z" fill="${PK}"/><path d="M12 34h34l4 9 4-9h34v26c0 9-26 13-30 0l-8-8-8 8c-4 13-30 9-30 0z" fill="#33306b"/><path d="M19 41h21v15c-4 6-18 6-21 0zM60 41h21v15c-4 6-18 6-21 0z" fill="${CY}"/><path d="M24 52l8-9M65 52l8-9" stroke="#fff" fill="none"/>`,
  needle: `<g transform="rotate(38 50 50)"><path d="M50 2l5 58H45z" fill="#d9e4f5"/><circle cx="50" cy="70" r="17" fill="${PK}"/><path d="M42 64c2-4 5-6 9-6" stroke="#fff" fill="none"/></g><path d="M66 12l8-8M78 22l12-3M76 36l12 6" fill="none"/>`,
  lifeguard: `<circle cx="50" cy="50" r="38" fill="#fff"/><path d="M34 15.500A38 38 0 0 1 66 15.500L57 34a17 17 0 0 0-14 0zM84.500 34a38 38 0 0 1 0 32L66 57a17 17 0 0 0 0-14zM66 84.500a38 38 0 0 1-32 0L43 66a17 17 0 0 0 14 0zM15.500 66a38 38 0 0 1 0-32L34 43a17 17 0 0 0 0 14z" fill="${RED}"/><circle cx="50" cy="50" r="17" fill="${BLUE}"/>`,
  pickpocket: `${gem(60, 62, 0.8)}${hand(42, 42, 0.95, 160)}`,
  sabotage: `<circle cx="46" cy="58" r="31" fill="#33306b"/><path d="M60 26l14 12-8 9-15-12z" fill="#6c67b5"/><path d="M68 30C74 14 84 14 88 20" fill="none"/>${star(88, 20, 0.5)}<path d="M28 52c2-9 8-14 15-15" stroke="#fff" fill="none"/>`,
  cardswap: `${card(28, 34, -12, CY)}${card(72, 66, 12, PK)}${arrow("M48 20C66 14 78 22 80 34")}${head(80, 33, 88)}${arrow("M52 80C34 86 22 78 20 66")}${head(20, 67, -92)}`,
  freezeout: ice(50, 50, 1.2),
  hiddenstash: `${box()}${gem(50, 24, 0.6)}`,
  redirect: `${bal(24, 66, 20)}${arrow("M34 34C44 14 66 14 70 46", CY)}${head(70, 48, 88, CY)}<path d="M52 84h38" fill="none"/>`,
  lemonadespill: `<path d="M50 20l34 14-14 44-36-12z" fill="#d7f5ff"/><path d="M46 38l32 12-9 26-34-11z" fill="${YE}"/><path d="M6 88c0-14 22-22 40-18 14 4 40 2 44 18z" fill="${YE}"/><circle cx="24" cy="30" r="15" fill="${YE}"/><path d="M24 17v26M12 24l24 12M12 36l24-12" stroke-width="3" fill="none"/>`,
  sneakypeek: `${card(30, 30, -14, PU)}${card(70, 30, 14, PU)}${eye(50, 60, 1.35)}`,
  watertrap: `<path d="M8 80C8 30 92 30 92 80z" fill="${BLUE}"/><path d="M8 80l9-18 9 16 8-24 10 22 6-26 7 26 9-22 9 24 8-16 9 18z" fill="#fff"/>${bal(50, 28, 17)}`,
  switcheroo: `${arrow("M18 58C10 20 60 2 82 36", CY)}${head(84, 38, 62, CY)}${arrow("M82 44C90 82 40 98 18 64", PK)}${head(16, 62, -118, PK)}${card(50, 50, 0, YE)}`,
  mega: `${splash(50, 52, 1.1)}${bal(50, 47, 34)}`,
  launcher: `<g transform="rotate(-18 50 50)"><path d="M8 40h64v26H8z" fill="${OR}"/><path d="M72 34h16v38H72z" fill="#33306b"/><path d="M26 66h14l-3 22H22z" fill="#33306b"/><path d="M50 66h10v14H50z" fill="${YE}"/><path d="M20 28h34v12H20z" fill="${CY}"/></g>`,
  triplesplash: `${bal(26, 62, 19)}${bal(74, 62, 19, "#2f7dff", "#1a2fae")}${bal(50, 32, 22, YE, "#c46a00")}`,
  golden: `${star(50, 50, 1.55, W)}${bal(50, 48, 30, "#ffc21a", "#c46a00")}`,
  rapidfire: `${bal(72, 50, 20)}${boltShape(34, 48, 1.15)}`,
  splashzone: `<ellipse cx="50" cy="62" rx="45" ry="26" fill="${BLUE}"/><ellipse cx="50" cy="60" rx="29" ry="16" fill="${WT}"/><ellipse cx="50" cy="58" rx="13" ry="7" fill="${BLUE}"/>${bal(50, 30, 18)}${drop(18, 34, 0.7)}${drop(82, 34, 0.7)}`,
  giant: `${bal(50, 48, 42, "#a24bff", "#5a17a8")}`,
  soaker: `<path d="M14 30h48v20H14z" fill="${GR}"/><path d="M22 14h34c6 0 6 16 0 16H22c-6 0-6-16 0-16z" fill="${CY}"/><path d="M62 33h18v13H62z" fill="${OR}"/><path d="M20 50h18l-6 32H14z" fill="${GR}"/><path d="M42 50h12v13H42z" fill="${YE}"/>${drop(91, 40, 0.5)}`,
  flashflood: waveShape(48),
  // ---- events ----
  mudslide: `${waveShape(48, "#a05a2c")}`,
  stormsurge: `${cloudy(50, 28, 1)}${waveShape(62)}`,
  heatwave: `${sun(50, 40, 0.95)}<path d="M18 84c8-10 14 6 22-3s14 6 22-3 12 4 20-3" fill="none"/>`,
  downpour: `${cloudy(50, 34, 1.15)}${drop(28, 72, 0.75)}${drop(50, 82, 0.75)}${drop(72, 72, 0.75)}`,
  tidalwave: waveShape(48, "#0f8fe0"),
  lightning: boltShape(50, 50, 1.3),
  targetedstorm: `<circle cx="50" cy="56" r="34" fill="${RED}"/><circle cx="50" cy="56" r="21" fill="#fff"/><circle cx="50" cy="56" r="8" fill="${RED}"/>${boltShape(58, 32, 0.95)}`,
  sunbreak: `${sun(58, 38, 0.95)}${cloudy(40, 66, 0.95, W)}`,
  rainbow: `<g fill="none">${[[42, K, 13], [42, RED, 9], [33, YE, 9], [24, GR, 9], [15, CY, 9]].map(([r, c, w]) => `<path d="M${50 - +r!} 74A${r} ${r} 0 0 1 ${50 + +r!} 74" stroke="${c}" stroke-width="${w}"/>`).join("")}</g>${cloudy(20, 74, 0.45, W)}${cloudy(80, 74, 0.45, W)}`,
  waterparkpass: `<path d="M8 32l80-8 4 18c-8 2-8 12 1 14l3 18-80 6-3-16c8-3 8-13-1-15z" fill="${YE}"/>${drop(38, 50, 0.95)}<path d="M62 32l6 42" fill="none" stroke-dasharray="6 6"/>`,
  treasurechest: `${chest}${gem(50, 22, 0.5)}`,
  supplycache: box(PU, "#5a17a8"),
  supplydrop: `<path d="M10 40C12-2 88-2 90 40c-8-8-18-8-26 0-8-8-20-8-28 0-8-8-18-8-26 0z" fill="${PK}"/><path d="M12 40l28 26M88 40L60 66M36 40l8 24M64 40l-8 24" fill="none" stroke-width="3.5"/><path d="M34 62h32v28H34z" fill="#d98a35"/><path d="M50 62v28" stroke="${YE}" fill="none"/>`,
  leakybucket: `${bucket}${drop(22, 78, 0.65)}${drop(82, 86, 0.6)}`,
  springcleaning: `<path d="M74 8L48 50" stroke-width="15" fill="none"/><path d="M74 8L48 50" stroke="${OR}" stroke-width="6" fill="none"/><path d="M32 44l32 18-14 32C32 94 16 84 10 74z" fill="${YE}"/><path d="M28 58L18 78M40 64l-8 22M52 70l-6 22" fill="none" stroke-width="3.5"/>`,
  lostandfound: `<path d="M62 62l26 26" stroke-width="20" fill="none"/><path d="M62 62l26 26" stroke="${OR}" stroke-width="10" fill="none"/><circle cx="42" cy="42" r="31" fill="${WT}"/>${card(42, 42, 8)}`,
  calmwaters: `<circle cx="50" cy="38" r="24" fill="${YE}"/><path d="M4 58c16-12 30 10 46 0s30 10 46 0v32H4z" fill="${BLUE}"/><path d="M16 74c10-6 16 4 26 0M56 78c10-6 18 4 28 0" stroke="${WT}" fill="none"/>`,
  falsealarm: `<path d="M50 12c26 0 24 30 26 44l10 14H14l10-14c2-14 0-44 26-44z" fill="${YE}"/><path d="M40 74c0 14 20 14 20 0z" fill="${OR}"/><path d="M16 12l68 76" stroke-width="15" fill="none"/><path d="M16 12l68 76" stroke="${PK}" stroke-width="7" fill="none"/>`,
  gentlebreeze: `<g fill="none">${[[K, 15], [WT, 7]].map(([c, w]) => `<path stroke="${c}" stroke-width="${w}" d="M8 36h50c18 0 18-24 2-24-9 0-12 7-10 12M8 54h72c18 0 18 24 2 24-9 0-12-7-10-12M8 72h32c14 0 14 18 2 18-7 0-9-5-8-9"/>`).join("")}</g>`,
  // ---- fighters' moves ----
  striker: `${splash(56, 50, 1.12, OR)}${bal(50, 50, 28)}`,
  guardian: `<path d="M12 86V30l12-14 12 12 14-16 14 16 12-12 12 14v56z" fill="${BLUE}"/><path d="M28 80V44M44 80V36M60 80V40M76 80V48" stroke="${WT}" fill="none"/>`,
  trickster: `${card(66, 34, 16)}${hand(38, 58, 0.95, 40)}`,
  speedster: `<path d="M4 34h24M0 50h20M4 66h22" fill="none"/>${bal(48, 40, 19)}${bal(74, 62, 19, YE, "#c46a00")}`,
  survivor: `${heartShape(50, 52, 1.2)}`,
  tycoon: `<path d="M8 34l80-10 5 34-79 14z" fill="${YE}"/>${star(34, 50, 0.6, W)}<path d="M54 42l28-4M56 54l22-3" fill="none"/>`,
  // ---- controls ----
  splashhit: `${splash(50, 50, 1.18, OR)}${bal(50, 46, 24)}`,
  splashmiss: `${drop(28, 40, 0.9)}${drop(72, 34, 0.7)}${drop(60, 72, 0.9)}<path d="M18 82L84 16" fill="none" stroke-width="18"/><path d="M18 82L84 16" fill="none" stroke="#fff" stroke-width="8"/>`,
  target: `<circle cx="50" cy="50" r="34" fill="none" stroke-width="20"/><circle cx="50" cy="50" r="34" fill="none" stroke="${YE}" stroke-width="10"/><path d="M50 0v30M50 70v30M0 50h30M70 50h30" stroke-width="18"/><path d="M50 2v26M50 72v26M2 50h26M72 50h26" stroke="${YE}" stroke-width="8"/>`,
  dice: `<path d="M14 30L60 14l26 40-46 32z" fill="${W}"/>${[[34, 40], [50, 50], [66, 60], [60, 32], [38, 66]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="4" fill="${PK}"/>`).join("")}`,
  pass: `<path d="M12 20l34 30-34 30zM48 20l34 30-34 30z" fill="${YE}"/>`,
  heart: heartShape(50, 50, 1.3),
  heartless: heartShape(50, 50, 1.3, "#5a4a7a"),
  coin: `<circle cx="50" cy="50" r="38" fill="${YE}"/><circle cx="50" cy="50" r="26" fill="${OR}"/>${drop(50, 51, 1.05, W)}`,
  cards: `${card(34, 54, -16, CY)}${card(62, 50, 12, PK)}`,
  shop: `<path d="M16 44h68v44H16z" fill="#fff"/><path d="M8 20h84l4 24c-8 10-18 10-23 0-5 10-18 10-23 0-5 10-18 10-23 0-5 10-15 10-23 0z" fill="${PK}"/><path d="M31 20l-4 24M50 20v24M69 20l4 24" fill="none"/><path d="M28 60h18v28H28z" fill="${CY}"/><path d="M54 60h20v14H54z" fill="${YE}"/>`,
  help: `<path d="M10 14l78-6 4 70-34 3-10 15-8-13-28 2z" fill="${CY}"/><path d="M34 34c0-18 32-18 32 0 0 12-16 10-16 23" fill="none" stroke-width="18"/><path d="M34 34c0-18 32-18 32 0 0 12-16 10-16 23" fill="none" stroke="#fff" stroke-width="8"/><circle cx="50" cy="69" r="6" fill="#fff"/>`,
  gear: `<path d="M42 6h16l3 13 11 5 12-7 11 12-8 11 4 11 13 3-1 15-13 2-6 10 6 12-13 9-10-9-11 2-6 12-15-4 1-13-9-7-13 4-7-13 10-9-1-11-11-8 6-14 13 2 8-8-3-12z" fill="${CY}" transform="translate(4 3) scale(.92)"/><circle cx="50" cy="50" r="14" fill="${W}"/>`,
  pause: `<path d="M24 16h18v68H24zM58 16h18v68H58z" fill="#fff"/>`,
  skull: `${cloudy(50, 46, 1.2, "#5f4bb6")}${boltShape(50, 76, 0.6)}`,
  clock: `<circle cx="50" cy="52" r="36" fill="#fff"/><path d="M50 28v26l16 10" fill="none"/><path d="M40 6h20v10H40z" fill="${PK}"/>`,
  lock: `<path d="M30 46V30c0-24 40-24 40 0v16" fill="none"/><path d="M18 44h64v42H18z" fill="${YE}"/>`,
  bot: `<path d="M50 18V8" fill="none"/><circle cx="50" cy="8" r="6" fill="${RED}"/><rect x="16" y="20" width="68" height="56" rx="10" fill="#9fb2d9"/><rect x="26" y="34" width="48" height="20" rx="6" fill="${K}"/><circle cx="38" cy="44" r="6" fill="${CY}" stroke="none"/><circle cx="62" cy="44" r="6" fill="${CY}" stroke="none"/><path d="M34 65h32" fill="none"/>`,
  cross: `<path d="M20 12l30 24 28-26 14 14-26 28 24 28-14 14-28-26-28 26-14-16 26-28L8 26z" fill="${RED}"/>`,
  check: `<path d="M12 54l14-14 16 16 34-40 14 13-47 56z" fill="${GR}"/>`,
};

/** The file name of a card's or event's painting, made from the name players see. */
const paintingName = (kind: string): string => {
  const fixed: Record<string, string> = { heart: "heart_full", heartless: "heart_empty", coin: "coin", skull: "storm_cloud", hit: "card_power_throw", striker: "", splashhit: "splash_hit", splashmiss: "splash_miss" };
  if (kind in fixed) return fixed[kind]!;
  const slug = (explain(kind)?.name ?? "").toLowerCase().replace("&", "and").replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
  return kind in EVENT_NAMES ? `event_${slug}` : `card_${slug}`;
};
const drawn = (name: string, cls: string): string =>
  `<svg class="wf-ico ${cls}" viewBox="-4 -4 108 108" aria-hidden="true"><g stroke="${K}" stroke-width="5.500" stroke-linejoin="round" stroke-linecap="round">${ICONS[name] ?? ICONS.wild}</g></svg>`;
/** A picture of a card, event or button: painted when there is one, inked by hand until then. */
export const icon = (name: string, cls = "", fighter = ""): string => {
  // A Dodge shows whoever is dodging, when they have a fighter.
  const art = (name === "miss" && fighter && painting(`card_dodge_${fighter}`)) || painting(paintingName(name));
  return art ? `<img class="wf-ico ${art.includes("/event_") ? "scene" : ""} ${cls}" src="${art}" alt="" draggable="false">` : drawn(name, cls);
};
export const hasIcon = (name: string): boolean => name in ICONS;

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
export const cardBackFace = (): string => `<span class="wf-face back"><span class="wf-face-in">${drawn("balloon", "")}</span></span>`;
