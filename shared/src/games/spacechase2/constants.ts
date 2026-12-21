/**
 * Space Chase (v2) - static game data: settings descriptor table, board,
 * the 41 cards, ships, color schemes and ship abilities.
 *
 * Source of truth for the rules: the Space-Chase repo's design/GAME_DESIGN.md.
 * This file holds DATA only (no rules logic) so the room, the lobby UI, the
 * help screen and the engine all read one table and can never drift.
 */

export const SPACE_CHASE_2 = "spacechase2";
export const SC2_DISPLAY_NAME = "Space Chase";
export const SC2_DESCRIPTION = "Total galactic racing chaos.";

export const SC2_MIN_PLAYERS = 2;
export const SC2_MAX_PLAYERS = 6;

/** Position 0 = START (off the board). Reaching or passing this wins. */
export const SC2_START = 0;
export const SC2_FINISH = 100;
/** Lost turns are capped at this many at a time. */
export const SC2_MAX_LOST_TURNS = 3;
/** Max dice rolls in a row from doubles (the 3rd doubles still moves, then the turn ends). */
export const SC2_MAX_ROLLS_IN_A_ROW = 3;

// ---------------------------------------------------------------------------
// Settings (descriptor table: drives server-side validation AND the lobby UI)
// ---------------------------------------------------------------------------

export type SC2Reshuffles = number | "unlimited";
export type SC2BoardLayout = "classic" | "random";
export type SC2GameSpeed = "normal" | "fast" | "turbo";

export interface SC2Settings {
  /** Rounds before the game ends on the turn limit (farthest wins). */
  turnLimit: number;
  /** How many times the discard pile is reshuffled into a new deck. */
  deckReshuffles: SC2Reshuffles;
  abilitiesOn: boolean;
  duplicateAbilities: boolean;
  doublesRollAgain: boolean;
  boardLayout: SC2BoardLayout;
  /** Card ids (1..41) turned off in the card editor. Turning off 30 removes both 6-7 copies. */
  disabledCards: number[];
  /** 0 = off. The engine only stores it (the room runs the timer). */
  choiceTimerSeconds: number;
  /** The engine only stores it (the client paces animations). */
  gameSpeed: SC2GameSpeed;
}

interface SC2SettingBase {
  key: keyof SC2Settings;
  label: string;
  /** Short helper text for the lobby (shown via the info button). */
  hint: string;
}
export interface SC2NumberSetting extends SC2SettingBase {
  kind: "number";
  default: number;
  min: number;
  max: number;
  step: number;
}
export interface SC2ChoiceSetting extends SC2SettingBase {
  kind: "choice";
  default: string | number;
  options: readonly { value: string | number; label: string }[];
}
export interface SC2BoolSetting extends SC2SettingBase {
  kind: "bool";
  default: boolean;
}
export interface SC2CardListSetting extends SC2SettingBase {
  kind: "cardList";
  default: readonly number[];
}
export type SC2Setting = SC2NumberSetting | SC2ChoiceSetting | SC2BoolSetting | SC2CardListSetting;

export const SC2_SETTINGS: readonly SC2Setting[] = [
  { key: "turnLimit", kind: "number", label: "Turn limit (rounds)", default: 25, min: 10, max: 50, step: 5, hint: "When this many rounds are done, the ship farthest along wins." },
  {
    key: "deckReshuffles",
    kind: "choice",
    label: "Deck reshuffles",
    default: 1,
    options: [
      { value: 0, label: "0" },
      { value: 1, label: "1" },
      { value: 2, label: "2" },
      { value: 3, label: "3" },
      { value: 4, label: "4" },
      { value: 5, label: "5" },
      { value: "unlimited", label: "Unlimited" },
    ],
    hint: "How many times used cards are shuffled back in. After that, an empty deck means dice only.",
  },
  { key: "abilitiesOn", kind: "bool", label: "Ship abilities", default: true, hint: "Each player picks a special power for their ship." },
  { key: "duplicateAbilities", kind: "bool", label: "Duplicate abilities", default: false, hint: "Let several players pick the same ability." },
  { key: "doublesRollAgain", kind: "bool", label: "Doubles roll again", default: true, hint: "Roll doubles and you get another turn (max 3 rolls in a row)." },
  {
    key: "boardLayout",
    kind: "choice",
    label: "Board layout",
    default: "classic",
    options: [
      { value: "classic", label: "Classic" },
      { value: "random", label: "Random" },
    ],
    hint: "Random shuffles where the boost tubes and black holes are.",
  },
  { key: "disabledCards", kind: "cardList", label: "Card editor", default: [], hint: "Turn any card on or off." },
  {
    key: "choiceTimerSeconds",
    kind: "choice",
    label: "Choice timer",
    default: 60,
    options: [
      { value: 0, label: "Off" },
      { value: 10, label: "10 s" },
      { value: 20, label: "20 s" },
      { value: 30, label: "30 s" },
      { value: 45, label: "45 s" },
      { value: 60, label: "60 s" },
    ],
    hint: "Time to make a choice. When it runs out, the game plays for you: it rolls, picks a random target, and keeps your Shield.",
  },
  {
    key: "gameSpeed",
    kind: "choice",
    label: "Game speed",
    default: "normal",
    options: [
      { value: "normal", label: "Normal" },
      { value: "fast", label: "Fast" },
      { value: "turbo", label: "Turbo" },
    ],
    hint: "How fast the animations play.",
  },
];

export function sc2SettingByKey(key: string): SC2Setting | undefined {
  return SC2_SETTINGS.find((s) => s.key === key);
}

export const SC2_DEFAULT_SETTINGS: SC2Settings = {
  turnLimit: 25,
  deckReshuffles: 1,
  abilitiesOn: true,
  duplicateAbilities: false,
  doublesRollAgain: true,
  boardLayout: "classic",
  disabledCards: [],
  choiceTimerSeconds: 60,
  gameSpeed: "normal",
};

// ---------------------------------------------------------------------------
// Board
// ---------------------------------------------------------------------------

export interface SC2Link {
  from: number;
  to: number;
}
export interface SC2Board {
  /** Boost tubes: forward. */
  tubes: SC2Link[];
  /** Black holes: back. */
  holes: SC2Link[];
}

/** Spaces cards send ships to: never a tube or black hole start/end. */
export const SC2_CARD_TARGET_SPACES: readonly number[] = [6, 7, 20, 30, 45, 52, 60, 66, 67, 70, 75, 80];

export const SC2_CLASSIC_BOARD: SC2Board = {
  tubes: [
    { from: 4, to: 18 },
    { from: 9, to: 31 },
    { from: 14, to: 26 },
    { from: 21, to: 42 },
    { from: 28, to: 50 },
    { from: 36, to: 55 },
    { from: 47, to: 63 },
    { from: 58, to: 79 },
    { from: 71, to: 92 },
    { from: 77, to: 89 },
  ],
  holes: [
    { from: 23, to: 8 },
    { from: 34, to: 15 },
    { from: 43, to: 22 },
    { from: 49, to: 27 },
    { from: 56, to: 37 },
    { from: 64, to: 44 },
    { from: 73, to: 54 },
    { from: 87, to: 62 },
    { from: 91, to: 72 },
    { from: 95, to: 76 },
    { from: 98, to: 78 },
  ],
};

export const SC2_TUBE_COUNT = 10;
export const SC2_HOLE_COUNT = 11;

// ---------------------------------------------------------------------------
// Cards (41 different, 42 in the deck: card 30 "6-7" has 2 copies)
// ---------------------------------------------------------------------------

export type SC2CardKey =
  | "the_moon"
  | "robotic_planet"
  | "space_dragon"
  | "space_credit"
  | "earth"
  | "cosmic_chaos"
  | "tidal_wave"
  | "rover"
  | "cosmic_thunder"
  | "asteroid"
  | "alien_fireball"
  | "alien_space_craft"
  | "time_bomb"
  | "meteor_shower"
  | "solar_flare"
  | "nuclear_bomb"
  | "blaster"
  | "alien_pirate"
  | "fighter_jet"
  | "black_hole"
  | "ion_space_bomb"
  | "space_kraken"
  | "white_hole"
  | "cosmic_space_spear"
  | "space_dice"
  | "space_permit"
  | "apollo_11"
  | "time_travel"
  | "shooting_star"
  | "six_seven"
  | "light_speed"
  | "nebula"
  | "ufo"
  | "time_loop"
  | "rocket"
  | "space_gun"
  | "alien_space_army"
  | "shield_generator"
  | "space_suit"
  | "satellite"
  | "worm_hole";

export interface SC2CardInfo {
  /** Card number 1..41 (the id stored in the deck). */
  id: number;
  name: string;
  /** The card's effect text, exactly as in GAME_DESIGN.md section 5. */
  text: string;
  /** Copies in the deck (2 for 6-7, else 1). */
  copies: number;
}

/** One shared card-info table (Record<Key> = compile-time completeness). */
export const SC2_CARD_INFO: Record<SC2CardKey, SC2CardInfo> = {
  the_moon: { id: 1, name: "The Moon", text: "Zero gravity! Go forward 5 spaces.", copies: 1 },
  robotic_planet: { id: 2, name: "Robotic Planet", text: "Roll the dice and move double.", copies: 1 },
  space_dragon: { id: 3, name: "Space Dragon", text: "Take a ride. Go forward 5 spaces.", copies: 1 },
  space_credit: { id: 4, name: "Space Credit", text: "Go forward 20 spaces.", copies: 1 },
  earth: { id: 5, name: "Earth", text: "Go forward 10 spaces.", copies: 1 },
  cosmic_chaos: { id: 6, name: "Cosmic Chaos", text: "Everyone goes forward 7 spaces.", copies: 1 },
  tidal_wave: { id: 7, name: "Tidal Wave of Cosmic Dust", text: "All players go forward 3 spaces.", copies: 1 },
  rover: { id: 8, name: "Rover", text: "All other players go forward 5. You go forward 7.", copies: 1 },
  cosmic_thunder: { id: 9, name: "Cosmic Thunder", text: "Lightning strikes the leader! The player in 1st place goes back 5.", copies: 1 },
  asteroid: { id: 10, name: "Asteroid", text: "Go back 3 spaces.", copies: 1 },
  alien_fireball: { id: 11, name: "Alien Fireball", text: "Go back 7 spaces.", copies: 1 },
  alien_space_craft: { id: 12, name: "Alien Space Craft", text: "You explode! Go back 20 spaces.", copies: 1 },
  time_bomb: { id: 13, name: "Time Bomb", text: "Back in time! Go back to Start.", copies: 1 },
  meteor_shower: { id: 14, name: "Meteor Shower", text: "Everyone goes back 5 spaces.", copies: 1 },
  solar_flare: { id: 15, name: "Solar Flare", text: "Every player ahead of you goes back 5 spaces.", copies: 1 },
  nuclear_bomb: { id: 16, name: "Nuclear Bomb", text: "BOOM! Send someone back to Start.", copies: 1 },
  blaster: { id: 17, name: "Blaster", text: "Make 1 player go back 3 spaces.", copies: 1 },
  alien_pirate: { id: 18, name: "Alien Pirate", text: "Choose 1 player to go back 10 spaces.", copies: 1 },
  fighter_jet: { id: 19, name: "Fighter Jet", text: "Make 1 player go back 3. You go forward 3.", copies: 1 },
  black_hole: { id: 20, name: "Black Hole", text: "Send another player back 15 spaces.", copies: 1 },
  ion_space_bomb: { id: 21, name: "Ion Space Bomb", text: "Shocked! Make 1 player lose a turn.", copies: 1 },
  space_kraken: { id: 22, name: "Space Kraken", text: "Choose 3 players to lose a turn, or 1 player to lose 3 turns.", copies: 1 },
  white_hole: { id: 23, name: "White Hole", text: "Choose: you go to Space 52, or send another player there.", copies: 1 },
  cosmic_space_spear: { id: 24, name: "Cosmic Space Spear", text: "Choose: you go to Space 60, or send another player there.", copies: 1 },
  space_dice: { id: 25, name: "Space Dice", text: "Choose: you go to Space 66, or send another player there.", copies: 1 },
  space_permit: { id: 26, name: "Space Permit", text: "Choose: you go to Space 30, or send another player there.", copies: 1 },
  apollo_11: { id: 27, name: "Apollo 11 Spaceship", text: "Choose: you go to Space 45, or send another player there.", copies: 1 },
  time_travel: { id: 28, name: "Time Travel", text: "Time warp! Roll one die. Odd: go to Space 20. Even: go to Space 80.", copies: 1 },
  shooting_star: { id: 29, name: "Shooting Star", text: "Choose: you go to Space 70, or send another player there.", copies: 1 },
  six_seven: { id: 30, name: "6-7", text: "Make someone go to Space 6 or 7. If this is your second 6-7 card, go to Space 67.", copies: 2 },
  light_speed: { id: 31, name: "Light Speed", text: "Take 2 extra turns.", copies: 1 },
  nebula: { id: 32, name: "Nebula", text: "Take 1 extra turn.", copies: 1 },
  ufo: { id: 33, name: "U.F.O.", text: "Beamed up! Choose: you go to Space 75, or send another player there.", copies: 1 },
  time_loop: { id: 34, name: "Time Loop", text: "Move your last roll again.", copies: 1 },
  rocket: { id: 35, name: "Rocket", text: "Jump just ahead of the nearest player in front of you. If you're in 1st, go forward 5.", copies: 1 },
  space_gun: { id: 36, name: "Space Gun", text: "Breaking news: your ship is down! Lose 2 turns.", copies: 1 },
  alien_space_army: { id: 37, name: "Alien Space Army", text: "Captured! Lose 3 turns.", copies: 1 },
  shield_generator: { id: 38, name: "Shield Generator", text: "Keep this card and roll. Play it any time to block 1 card or 1 black hole.", copies: 1 },
  space_suit: { id: 39, name: "Space Suit", text: "Keep this card and roll. Your next forward or back move from a card is doubled (if it moves everyone, only double it for you).", copies: 1 },
  satellite: { id: 40, name: "Satellite", text: "Look at the next 5 cards, put them in any order, then roll.", copies: 1 },
  worm_hole: { id: 41, name: "Worm Hole", text: "Teleport! Swap places with another player.", copies: 1 },
};

export const SC2_CARD_KEYS = Object.keys(SC2_CARD_INFO) as SC2CardKey[];

/** Card id -> key lookup (ids 1..41). */
export const SC2_CARD_KEY_BY_ID: Readonly<Record<number, SC2CardKey>> = Object.fromEntries(
  SC2_CARD_KEYS.map((k) => [SC2_CARD_INFO[k].id, k]),
) as Record<number, SC2CardKey>;

export function sc2CardKey(id: number): SC2CardKey {
  const k = SC2_CARD_KEY_BY_ID[id];
  if (!k) throw new Error(`unknown Space Chase card id ${id}`);
  return k;
}

export const SC2_CARD_ID = {
  SIX_SEVEN: 30,
  SHIELD_GENERATOR: 38,
  SPACE_SUIT: 39,
} as const;

/** "Choose: you go to Space X, or send another player there." cards -> destination. */
export const SC2_SEND_OR_GO_DESTINATION: Partial<Record<SC2CardKey, number>> = {
  white_hole: 52,
  cosmic_space_spear: 60,
  space_dice: 66,
  space_permit: 30,
  apollo_11: 45,
  shooting_star: 70,
  ufo: 75,
};

// ---------------------------------------------------------------------------
// Ships, color schemes
// ---------------------------------------------------------------------------

export type SC2ShipDesign =
  | "star_lance"
  | "aether_blade"
  | "apex_dart"
  | "prism_moth"
  | "valkyrie_spike"
  | "dart_wing"
  | "astro_comet"
  | "chunky_monkey"
  | "phantom_mantis";

export const SC2_SHIP_INFO: Record<SC2ShipDesign, { label: string; twinEngine: boolean }> = {
  star_lance: { label: "Star Lance", twinEngine: false },
  aether_blade: { label: "Aether Blade", twinEngine: false },
  apex_dart: { label: "Apex Dart", twinEngine: true },
  prism_moth: { label: "Prism Moth", twinEngine: false },
  valkyrie_spike: { label: "Valkyrie Spike", twinEngine: false },
  dart_wing: { label: "Dart Wing", twinEngine: false },
  astro_comet: { label: "Astro Comet", twinEngine: false },
  chunky_monkey: { label: "Chunky Monkey", twinEngine: true },
  phantom_mantis: { label: "Phantom Mantis", twinEngine: true },
};
export const SC2_SHIP_DESIGNS = Object.keys(SC2_SHIP_INFO) as SC2ShipDesign[];

export type SC2ColorScheme =
  | "cobalt_dart"
  | "crimson_white"
  | "solar_gold"
  | "nebula_phantom"
  | "blaze_orange"
  | "titanium_pearl"
  | "turbo_teal"
  | "cryo_ice"
  | "obsidian_plasma"
  | "solar_mint"
  | "plasma_berry"
  | "prism_lime"
  | "coral_rose";

export interface SC2ColorInfo {
  label: string;
  primary: string;
  sub: string;
  canopyBase: string;
  canopyGlint: string;
  flameCore: string;
  flameMid: string;
  flameEdge: string;
}

export const SC2_COLOR_INFO: Record<SC2ColorScheme, SC2ColorInfo> = {
  cobalt_dart: { label: "Cobalt Dart", primary: "#2589E6", sub: "#F5C518", canopyBase: "#38BDF8", canopyGlint: "#E0F2FE", flameCore: "#FFFFFF", flameMid: "#67E8F9", flameEdge: "#0284C7" },
  crimson_white: { label: "Crimson White", primary: "#D92626", sub: "#F8FAFC", canopyBase: "#38BDF8", canopyGlint: "#E0F2FE", flameCore: "#FFFFFF", flameMid: "#FCD34D", flameEdge: "#F97316" },
  solar_gold: { label: "Solar Gold", primary: "#F5B71A", sub: "#E87A1E", canopyBase: "#38BDF8", canopyGlint: "#E0F2FE", flameCore: "#FFFFFF", flameMid: "#FDE047", flameEdge: "#F97316" },
  nebula_phantom: { label: "Nebula Phantom", primary: "#9333EA", sub: "#5CE62E", canopyBase: "#14532D", canopyGlint: "#86EFAC", flameCore: "#FFFFFF", flameMid: "#F472B6", flameEdge: "#D946EF" },
  blaze_orange: { label: "Blaze Orange", primary: "#F26419", sub: "#A6340A", canopyBase: "#D97706", canopyGlint: "#FEF08A", flameCore: "#FFFFFF", flameMid: "#FDE047", flameEdge: "#EA580C" },
  titanium_pearl: { label: "Titanium Pearl", primary: "#E2E8F0", sub: "#F97316", canopyBase: "#38BDF8", canopyGlint: "#E0F2FE", flameCore: "#FFFFFF", flameMid: "#67E8F9", flameEdge: "#0284C7" },
  turbo_teal: { label: "Turbo Teal", primary: "#14B8A6", sub: "#F5882E", canopyBase: "#0D9488", canopyGlint: "#99F6E4", flameCore: "#FFFFFF", flameMid: "#22D3EE", flameEdge: "#0891B2" },
  cryo_ice: { label: "Cryo Ice", primary: "#A5D8FF", sub: "#4A7BA7", canopyBase: "#2563EB", canopyGlint: "#DBEAFE", flameCore: "#FFFFFF", flameMid: "#93C5FD", flameEdge: "#3B82F6" },
  obsidian_plasma: { label: "Obsidian Plasma", primary: "#1B2430", sub: "#4CE6FF", canopyBase: "#0284C7", canopyGlint: "#93C5FD", flameCore: "#FFFFFF", flameMid: "#38BDF8", flameEdge: "#0284C7" },
  solar_mint: { label: "Solar Mint", primary: "#2EBA87", sub: "#EDF2F7", canopyBase: "#0D9488", canopyGlint: "#CCFBF1", flameCore: "#FFFFFF", flameMid: "#5EEAD4", flameEdge: "#0D9488" },
  plasma_berry: { label: "Plasma Berry", primary: "#C7246B", sub: "#F2B830", canopyBase: "#86198F", canopyGlint: "#F5D0FE", flameCore: "#FFFFFF", flameMid: "#F472B6", flameEdge: "#C026D3" },
  prism_lime: { label: "Prism Lime", primary: "#B8E619", sub: "#4CE6FF", canopyBase: "#065F46", canopyGlint: "#6EE7B7", flameCore: "#FFFFFF", flameMid: "#FACC15", flameEdge: "#A3E635" },
  coral_rose: { label: "Coral Rose", primary: "#EE4B6A", sub: "#FCE4E4", canopyBase: "#475569", canopyGlint: "#CBD5E1", flameCore: "#FFFFFF", flameMid: "#FF9EAE", flameEdge: "#F43F5E" },
};
export const SC2_COLOR_SCHEMES = Object.keys(SC2_COLOR_INFO) as SC2ColorScheme[];

// ---------------------------------------------------------------------------
// Ship abilities (the 6 chosen ones)
// ---------------------------------------------------------------------------

export type SC2AbilityId = "afterburner" | "tube_rider" | "tractor_beam" | "black_hole_surfer" | "warp_swap" | "emp_blast";

export interface SC2AbilityInfo {
  label: string;
  desc: string;
  /** Uses per game; null = always on (passive). */
  uses: number | null;
  /** "roll" = an option when rolling; "free" = a free action at turn start; "passive" = automatic. */
  kind: "roll" | "free" | "passive";
}

export const SC2_ABILITY_INFO: Record<SC2AbilityId, SC2AbilityInfo> = {
  afterburner: { label: "Afterburner", desc: "Add a third die to your roll.", uses: 3, kind: "roll" },
  tube_rider: { label: "Tube Rider", desc: "If you stop 1 or 2 spaces before a boost tube, you slide into it.", uses: null, kind: "passive" },
  tractor_beam: { label: "Tractor Beam", desc: "Pull any ship back 10 spaces.", uses: 5, kind: "free" },
  black_hole_surfer: { label: "Black Hole Surfer", desc: "Black holes only drop you back 5 spaces.", uses: null, kind: "passive" },
  warp_swap: { label: "Warp Swap", desc: "Swap places with any ship up to 25 spaces ahead.", uses: 3, kind: "free" },
  emp_blast: { label: "EMP Blast", desc: "Every other ship loses 1 turn.", uses: 2, kind: "free" },
};
export const SC2_ABILITIES = Object.keys(SC2_ABILITY_INFO) as SC2AbilityId[];

/** Tractor Beam pull distance. */
export const SC2_TRACTOR_PULL = 10;
/** Warp Swap reach (ships 1..this many spaces ahead). */
export const SC2_WARP_SWAP_RANGE = 25;
/** Black Hole Surfer drop distance. */
export const SC2_SURFER_DROP = 5;

export type SC2BotLevel = "easy" | "sneaky";
