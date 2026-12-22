// Shared tuning constants used by BOTH the server engine and the client view.
// Kept OUT of engine/ (and free of engine imports) so the view can import these
// without pulling the whole server-only engine into the client bundle. The
// engine imports these from `../constants.js`; the schema index re-exports them.

// Type-only imports erase at runtime, so constants.ts stays engine-free.
import type { CardKind, EventKind, FighterKind, StackId, SupportKind } from "./engine/types.js";

/** Coins earned by selling each kind at the shop (D4 economy). */
export const COIN_VALUES = { balloon: 1, treasure: 2, wild: 5 } as const;

/** The three shop stacks in canonical order. This single tuple drives the engine
 *  iteration order, the schema's stackCounts[] indices, the sanitizer whitelist,
 *  and the client's buy buttons — so reordering is a one-line change. */
export const WF_STACK_IDS = ["defense", "mischief", "attack"] as const;

/** How many cards each shop stall shows face up. */
export const WF_FACE_UP = 2;

/** The three ways to play, in place of a page of number settings. Each is a complete set of
 *  engine options, so the lobby never has to explain a dial. */
export const WF_MODES = {
  quick: { label: "Quick", desc: "3 lives. Fast and fierce.", options: { startingLives: 3, eventDensity: 6, startingGear: 1, shopCost: 4 } },
  normal: { label: "Normal", desc: "4 lives. The full water fight.", options: { startingLives: 4, eventDensity: 8, startingGear: 1, shopCost: 4 } },
  chaos: { label: "Chaos", desc: "4 lives, every event, 3 free shop cards each and a cheaper shop.", options: { startingLives: 4, eventDensity: 19, startingGear: 3, shopCost: 3 } },
} as const;
export type WFMode = keyof typeof WF_MODES;
export const WF_MODE_IDS = Object.keys(WF_MODES) as WFMode[];
export const WF_DEFAULT_MODE: WFMode = "normal";
/** Time for your turn and for a reaction. When it runs out you pass (and still draw a card). */
export const WF_TURN_SECONDS = 45;
export const WF_REACTION_SECONDS = 15;

/** The fighters. Each has one signature move with a set number of uses per game. */
export interface FighterInfo {
  name: string;
  emoji: string;
  move: string;
  desc: string;
  uses: number;
  /** "free" = used on your turn before you attack; "defend" = used when you are attacked. */
  when: "free" | "defend";
  /** What the player has to pick when using it. */
  needs?: "opponent" | "shopcard";
}
export const FIGHTERS: Record<FighterKind, FighterInfo> = {
  striker: { name: "Striker", emoji: "☄️", move: "Cannonball", desc: "Gain 2 Balloons. Your next throw this turn can't miss and does 2 damage.", uses: 2, when: "free" },
  guardian: { name: "Guardian", emoji: "🧱", move: "Water Wall", desc: "Block any attack. Nothing can push through it.", uses: 1, when: "defend" },
  trickster: { name: "Trickster", emoji: "🦝", move: "Sticky Fingers", desc: "Steal a random card from one player.", uses: 2, when: "free", needs: "opponent" },
  speedster: { name: "Speedster", emoji: "👟", move: "Quick Hands", desc: "Draw a card. After your attack this turn, throw a free balloon.", uses: 2, when: "free" },
  survivor: { name: "Survivor", emoji: "❤️‍🔥", move: "Second Wind", desc: "Heal 1 life.", uses: 1, when: "free" },
  tycoon: { name: "Tycoon", emoji: "🎩", move: "VIP Pass", desc: "Take any face-up shop card for free.", uses: 2, when: "free", needs: "shopcard" },
};
/** How many times a fighter's move works in a game. One-on-one, extra throws are worth far
 *  more than a block or a heal, so there every move works once. */
export const fighterUses = (fighter: FighterKind, players: number): number => (players === 2 ? 1 : FIGHTERS[fighter].uses);

export const usesLabel = (uses: number): string => (uses === 1 ? "once a game" : `${uses} times a game`);

export const FIGHTER_IDS = Object.keys(FIGHTERS) as FighterKind[];

/** Player-facing info for EVERY card kind: an emoji+name label, a one-line
 *  beginner description, and (for shop cards) which stack it comes from. The
 *  single source of truth for the hand tiles, the tap-to-review modal, and the
 *  ❓ Help card legend — so the three surfaces can never drift. Typed as a full
 *  `Record<CardKind, …>`, so adding a card kind without a description fails
 *  `npm run typecheck`. `stack` is omitted for main-deck cards (incl. `event`). */
export interface CardInfo {
  label: string;
  desc: string;
  stack?: StackId;
}
export const CARD_INFO: Record<CardKind, CardInfo> = {
  // ---- main deck (no stack) ----
  balloon: { label: "💧 Balloon", desc: "Your basic attack. Throw it to splash an opponent." },
  // The engine still calls these two "miss" and "hit". Players see Dodge and Power Throw, so
  // they can't be mixed up with the splash draw, which is the only thing called a hit or a miss.
  miss: { label: "🛡 Dodge", desc: "Dodge one incoming balloon." },
  hit: { label: "💥 Power Throw", desc: "Push your attack through a block, or turn a missed throw into a hit." },
  treasure: { label: "💎 Treasure", desc: "Worth coins when you sell it at the shop." },
  wild: { label: "🃏 Wild", desc: "Works as a Dodge or a Power Throw, and nothing can answer it." },
  event: { label: "🎲 Event", desc: "A surprise that happens the moment you draw it." },
  // ---- 🛡 Defense Depot ----
  umbrella: { label: "☂️ Umbrella", desc: "Fully blocks a normal balloon throw.", stack: "defense" },
  backpack: { label: "🎒 Backpack", desc: "Draw 2 cards right now.", stack: "defense" },
  firstaid: { label: "➕ First Aid", desc: "Heal 1 life (up to your starting lives).", stack: "defense" },
  towel: { label: "🧻 Towel", desc: "Cancel an attack or support card aimed at you.", stack: "defense" },
  goggles: { label: "🥽 Goggles", desc: "Peek at the top 3 cards of the draw pile.", stack: "defense" },
  needle: { label: "📌 Needle", desc: "An opponent discards all of their balloons.", stack: "defense" },
  lifeguard: { label: "🛟 Lifeguard", desc: "Auto-saves you once: when you'd be soaked, bounce back to 1 life.", stack: "defense" },
  // ---- 😈 Mischief Market ----
  pickpocket: { label: "🫳 Pickpocket", desc: "Steal a Treasure from an opponent's hand.", stack: "mischief" },
  sabotage: { label: "💣 Sabotage", desc: "An opponent discards 2 random cards.", stack: "mischief" },
  cardswap: { label: "🔄 Card Swap", desc: "Randomly trade up to 2 cards with an opponent.", stack: "mischief" },
  freezeout: { label: "❄️ Freeze Out", desc: "An opponent draws only 1 card next turn instead of 2.", stack: "mischief" },
  hiddenstash: { label: "📦 Hidden Stash", desc: "Pull up to 2 Treasures from the discard pile into your hand.", stack: "mischief" },
  redirect: { label: "↪️ Redirect", desc: "Send an incoming attack at a different player.", stack: "mischief" },
  lemonadespill: { label: "🍋 Lemonade Spill", desc: "An opponent discards 1 card and can't shop next turn.", stack: "mischief" },
  sneakypeek: { label: "👀 Sneaky Peek", desc: "Secretly look at an opponent's whole hand.", stack: "mischief" },
  watertrap: { label: "🪤 Water Trap", desc: "Bounce an attack back at whoever threw it.", stack: "mischief" },
  switcheroo: { label: "🌀 Switcheroo", desc: "Swap your entire hand with an opponent's.", stack: "mischief" },
  // ---- 🌊 Attack Arsenal ----
  mega: { label: "🌊 Mega", desc: "Big attack. Needs 2 blocks to stop, and skips the splash draw.", stack: "attack" },
  launcher: { label: "🔫 Launcher", desc: "Add to a throw so it can't miss. No splash draw needed.", stack: "attack" },
  triplesplash: { label: "💦 Triple Splash", desc: "Throw at up to 3 opponents at once.", stack: "attack" },
  golden: { label: "🏆 Golden", desc: "Big attack that draws you 2 cards, hit or miss.", stack: "attack" },
  rapidfire: { label: "⚡ Rapid Fire", desc: "After your attack, throw another balloon.", stack: "attack" },
  splashzone: { label: "🌐 Splash Zone", desc: "Throw at every opponent at once.", stack: "attack" },
  giant: { label: "🗿 Giant", desc: "Big attack. Deals 2 damage, needs 1 block to stop.", stack: "attack" },
  soaker: { label: "🚿 Soaker", desc: "Add to a throw so the target's Dodge cards don't work.", stack: "attack" },
  flashflood: { label: "🌧 Flash Flood", desc: "Soak every opponent for 2 (each can block once).", stack: "attack" },
};

/** Friendly labels for the EventKinds that can be a finishing blow (they deal
 *  damage via `damageSeat`). The other events never soak anyone, so they can
 *  never be a `finalBlow.means` — omitting them keeps the save whitelist tight.
 *  The end-of-game reveal maps a `finalBlow.means` of one of these to its label. */
export const EVENT_LABELS: Partial<Record<EventKind, string>> = {
  stormsurge: "🌊 Storm Surge",
  tidalwave: "🌊 Tidal Wave",
  lightning: "⚡ Lightning",
  targetedstorm: "⚡ Targeted Storm",
};

/** Friendly name for EVERY Event kind — drives the public "X drew <Event>" toast.
 *  Complete `Record` so a new EventKind without a name fails `npm run typecheck`. */
export const EVENT_NAMES: Record<EventKind, string> = {
  mudslide: "Mudslide", stormsurge: "Storm Surge", heatwave: "Heatwave",
  downpour: "Downpour", tidalwave: "Tidal Wave", lightning: "Lightning",
  targetedstorm: "Targeted Storm", sunbreak: "Sunbreak", rainbow: "Rainbow",
  waterparkpass: "Water Park Pass", treasurechest: "Treasure Chest",
  supplycache: "Supply Cache", supplydrop: "Supply Drop", leakybucket: "Leaky Bucket",
  springcleaning: "Spring Cleaning", lostandfound: "Lost & Found",
  calmwaters: "Calm Waters", falsealarm: "False Alarm", gentlebreeze: "Gentle Breeze",
};

/** One-line player-facing EFFECT for EVERY Event kind — so a drawn Event explains itself
 *  ("Tidal Wave: everyone takes 1 damage"), not just names itself. Complete `Record` so a
 *  new EventKind without an effect line fails `npm run typecheck`. Keep each a single short
 *  clause (match CARD_INFO `desc` length). Mirrors the engine's `resolveEvent` switch. */
export const EVENT_DESCRIPTIONS: Record<EventKind, string> = {
  mudslide: "Everyone passes 1 random card to the next player.",
  stormsurge: "The player with the most cards takes 1 damage.",
  heatwave: "Everyone loses 1 Balloon.",
  downpour: "Everyone gains 1 Balloon.",
  tidalwave: "Everyone takes 1 damage.",
  lightning: "The player with the most lives takes 1 damage.",
  targetedstorm: "One random opponent takes 1 damage.",
  sunbreak: "Every player heals 1 life.",
  rainbow: "The player with the fewest lives heals 1 life.",
  waterparkpass: "You heal 1 life.",
  treasurechest: "You gain 2 Treasure cards.",
  supplycache: "You get a free mystery shop card.",
  supplydrop: "Everyone gains 1 Treasure card.",
  leakybucket: "You discard 1 random card.",
  springcleaning: "Everyone discards 1 random card.",
  lostandfound: "Take 1 random card from each opponent.",
  calmwaters: "You draw 2 more cards.",
  falsealarm: "The shop swaps every face-up card for a new one.",
  gentlebreeze: "Your next throw can't miss.",
};

/** A themed emoji for EVERY Event kind, so the event flourish shows "🌈 Rainbow" not a
 *  generic die for the 12 non-damaging events (EVENT_LABELS only covers the 7 that soak).
 *  Complete `Record` → a new EventKind without an emoji fails `npm run typecheck`. */
export const EVENT_EMOJI: Record<EventKind, string> = {
  mudslide: "🟤", stormsurge: "🌀", heatwave: "☀️", downpour: "🌧️", tidalwave: "🌊",
  lightning: "⚡", targetedstorm: "🎯", sunbreak: "🌤️", rainbow: "🌈",
  waterparkpass: "🎟️", treasurechest: "💎", supplycache: "📦", supplydrop: "🎁",
  leakybucket: "🪣", springcleaning: "🧹", lostandfound: "🔎",
  calmwaters: "😌", falsealarm: "🔕", gentlebreeze: "🍃",
};

/** The color band a flourish is tinted with — `danger` (red, harm), `ok` (green, benefit),
 *  `warn` (yellow, Sudden-Death), `accent` (blue, neutral). Color only REINFORCES the emoji +
 *  word; meaning never rests on it alone. */
export type FlourishTone = "danger" | "ok" | "warn" | "accent";

/** Per-support tint so a card played AT you reads as a threat (red) and one that helps its
 *  player reads as a benefit (green); utility/2-way plays stay neutral. A complete
 *  `Record<SupportKind>` → a new support without a tone fails `npm run typecheck`. */
export const SUPPORT_TONE: Record<SupportKind, FlourishTone> = {
  sabotage: "danger", needle: "danger", pickpocket: "danger", lemonadespill: "danger", freezeout: "danger",
  firstaid: "ok", backpack: "ok", hiddenstash: "ok",
  goggles: "accent", sneakypeek: "accent", cardswap: "accent", switcheroo: "accent",
};

/** Per-event tint (harm = red, heal/gain = green, dud = neutral). A complete
 *  `Record<EventKind>` → adding an event without a tone fails typecheck (this is the
 *  compile-time completeness the old hand-kept `DAMAGING_EVENTS`/`HEALING_EVENTS` sets lacked). */
export const EVENT_TONE: Record<EventKind, FlourishTone> = {
  mudslide: "accent", stormsurge: "danger", heatwave: "danger", downpour: "ok", tidalwave: "danger",
  lightning: "danger", targetedstorm: "danger", leakybucket: "danger", springcleaning: "danger",
  sunbreak: "ok", rainbow: "ok", waterparkpass: "ok",
  treasurechest: "ok", supplycache: "ok", supplydrop: "ok", lostandfound: "ok",
  calmwaters: "ok", falsealarm: "accent", gentlebreeze: "ok",
};
