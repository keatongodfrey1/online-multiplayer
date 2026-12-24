/**
 * Water Fight — shared engine namespace + Colyseus schema mirror.
 *
 * The rules live in the pure, server-only engine (./engine/). The schema classes
 * + message constants below are the PUBLIC projection synced to clients: deck
 * COUNTS (never the hidden order), each seat's public status, and the active
 * player's OWN hand via `@view()` (StateView-gated, owner-only). Mirrors
 * shared/src/games/splendor/index.ts.
 */
import { ArraySchema, entity, Schema, type, view } from "@colyseus/schema";
import { BasePlayer, BaseState } from "../../state.js";
import { WF_DEFAULT_MODE, WF_REACTION_SECONDS, WF_TURN_SECONDS } from "./constants.js";

export * as WaterFightEngine from "./engine/index.js";
export * from "./constants.js";
export * from "./show.js";

export const WATER_FIGHT = "waterfight";

export const WaterFightMsg = {
  /** A Main Action / Support (the active player). Payload: an engine Move. */
  MOVE: "waterfight/move",
  /** An out-of-turn reaction / chained sub-decision. Payload: an engine Resolution. */
  RESOLVE: "waterfight/resolve",
  /** Host-only, lobby-only. Payload: { mode?: WFMode, fighters?: boolean }. */
  CONFIG: "waterfight/config",
  /** Lobby-only: pick a fighter. Payload: { fighter: FighterKind | "" }. One player each. */
  FIGHTER: "waterfight/fighter",
  /** Server -> ONE client: a private peek or the cards you just gained or lost. Payload:
   *  { kind: "deck-top" | "hand" | "lost" | "drew", ofSeat: number, cards: {id,kind}[] }. */
  REVEAL: "waterfight/reveal",
  /** Any seated player, during the end-of-game reveal beat: advance to the standings
   *  screen now (otherwise a server timer auto-advances). No payload. */
  CONTINUE: "waterfight/continue",
} as const;

/** A single card (id + kind): in a seat's private hand, or face up in the shop. */
export class WaterFightCard extends Schema {
  /** Engine card id. */
  @type("uint16") id = 0;
  /** Engine CardKind (e.g. "balloon", "miss", "umbrella", "event"). */
  @type("string") kind = "";
}

@entity
export class WaterFightPlayer extends BasePlayer {
  /** Fighter picked in the lobby ("" = none yet, so one is dealt at random). */
  @type("string") fighter = "";
  /** A computer player that goes easy on people. */
  @type("boolean") easy = false;
}

/** The end-of-game "result reveal" beat: while `pending` is true the game is over
 *  in the engine but the room holds `phase=PLAYING` for a moment so the view can show
 *  who won / why / the finishing blow before the framework standings screen takes
 *  over. All PUBLIC (the outcome is public). Nested in its own schema to keep
 *  WaterFightState under the per-structure field cap. */
export class WaterFightResult extends Schema {
  /** The beat is in progress (game over, phase still PLAYING). */
  @type("boolean") pending = false;
  /** Engine seat of the winner (meaningful only when !draw). */
  @type("uint8") winnerSeat = 0;
  /** No single winner (turn cap with no survivor edge). */
  @type("boolean") draw = false;
  /** "last-standing" | "cap" | "draw". */
  @type("string") endKind = "";
  /** The finishing blow (for the named reveal line). -1 attacker = none/Event. */
  @type("int8") blowAttacker = -1;
  @type("uint8") blowVictim = 0;
  /** The specific finishing kind: an attack kind or a damaging EventKind ("" = none). */
  @type("string") blowMeans = "";
  /** Epoch ms the beat auto-advances (cosmetic countdown; the server timer is
   *  authoritative). */
  @type("float64") deadline = 0;
}

/** One PUBLIC consequential moment, surfaced as a transient toast on every client.
 *  FLAT PRIMITIVES + a pre-built GENERIC `text` — a card identity must NEVER appear
 *  (the stream is public; secret specifics go via the private REVEAL channel). */
export class WaterFightEvent extends Schema {
  /** Room-owned monotonic id; the client toasts each `seq` once (primed on mount). */
  @type("uint32") seq = 0;
  /** Routing key ("damage"|"soak"|"save"|"heal"|"event"|"support"|"attack"|"soaker"|"react"
   *  |"draw"|"suddendeath"|"turn"|"roll"|"power"|"dodge"|"comeback"|"fighter"|"shop"). */
  @type("string") kind = "";
  /** Actor seat, or -1. */
  @type("int8") seat = -1;
  /** Target seat, or -1. */
  @type("int8") target = -1;
  /** Kind-specific magnitude (damage/heal/draw count); 0 when N/A. */
  @type("uint16") amount = 0;
  /** PUBLIC, GENERIC, pre-built human line. */
  @type("string") text = "";
  /** The SPECIFIC public card/event/defense kind (so the client can show its name + effect);
   *  "" when none or secret. NEVER a hidden card identity. */
  @type("string") detailKind = "";
}

/** One seat's public status, plus the owner-only hand. */
export class WaterFightSeat extends Schema {
  @type("string") sessionId = "";
  @type("string") nickname = "";
  /** Engine seat index (0-based, stable for the game). */
  @type("uint8") seat = 0;
  @type("uint8") lives = 0;
  /** Soaked: not a living player, cannot win. */
  @type("boolean") out = false;
  /** Soft-eliminated (D5): plays from the sideline. */
  @type("boolean") stormCloud = false;
  /** Public hand size (the cards themselves are private). */
  @type("uint8") handCount = 0;
  /** Pending statuses (UI hints). */
  @type("boolean") freezeOut = false;
  @type("boolean") noShop = false;
  /** The next throw can't miss (Gentle Breeze), or can't miss and does 2 (Cannonball). */
  @type("boolean") sureShot = false;
  @type("boolean") cannonball = false;
  /** A free balloon is coming after this turn's attack (Quick Hands). */
  @type("boolean") quickHands = false;
  /** Hits landed as a Storm Cloud, and whether the one comeback is spent. */
  @type("uint8") stormHits = 0;
  @type("boolean") comebackUsed = false;
  /** FighterKind ("" = fighters are off) and uses left of its move. */
  @type("string") fighter = "";
  @type("uint8") fighterUses = 0;
  /** Latest opening roll (0 = not rolled). */
  @type("uint8") roll = 0;
  /** Left for good and on autopilot. */
  @type("boolean") gone = false;
  /** PRIVATE: synced only to this seat's owner via StateView (grantPrivateView). */
  @view() @type([WaterFightCard]) hand = new ArraySchema<WaterFightCard>();
}

export class WaterFightState extends BaseState {
  @type([WaterFightSeat]) seats = new ArraySchema<WaterFightSeat>();

  // ---- deck counts (public; the order/contents are server-only) ----
  @type("uint16") mainDeckCount = 0;
  @type("uint16") mainDiscardCount = 0;
  @type("uint16") splashPileCount = 0;
  @type("uint16") splashDiscardCount = 0;
  @type("uint16") usedPileCount = 0;
  /** Face-up shop cards, stall by stall (a card's stall is CARD_INFO[kind].stack). */
  @type([WaterFightCard]) shop = new ArraySchema<WaterFightCard>();
  /** The turn player has played their one Support card. */
  @type("boolean") supportUsed = false;
  /** The turn player has made their one shop visit. */
  @type("boolean") shopped = false;
  /** The turn player has used their fighter's move this turn. */
  @type("boolean") fighterMoved = false;
  /** [defense, mischief, attack] cards left, face up ones included. */
  @type(["uint8"]) stackCounts = new ArraySchema<number>(0, 0, 0);

  // ---- turn + awaiting ----
  /** Engine seat whose Main Action it is. */
  @type("uint8") turnSeat = 0;
  /** sessionId of the turn player (for turn alerts). */
  @type("string") currentTurn = "";
  /** ROLL | MOVE | REACT | DEFEND | ATTACKER_RESPOND | DISCARD | EXTRA_THROW | SPLASH_DRAW
   *  | POWER_SAVE | GAME_OVER. */
  @type("string") awaitingKind = "";
  /** Engine seats who may act right now (defenders/reactors may be non-current). */
  @type(["uint8"]) awaitingSeats = new ArraySchema<number>();
  /** How many cards the awaited DISCARD must drop (0 otherwise). */
  @type("uint8") discardCount = 0;

  // ---- attack mirror (so a defender can render the prompt; attackerSeat and attackTarget
  //      also name a throw waiting on its splash draw or a rescue) ----
  @type("boolean") attackActive = false;
  /** "basic" | "mega" | "giant" | "golden". */
  @type("string") attackKind = "";
  @type("uint8") attackerSeat = 0;
  @type("uint8") attackTarget = 0;
  @type("uint8") attackBlockNumber = 0;
  @type("uint8") attackDamage = 0;
  /** Soaker Cannon active — hand Miss is negated for this attack. */
  @type("boolean") attackSoaker = false;
  /** Dodges already played against this attack (a Mega takes two). */
  @type("uint8") attackBlocked = 0;
  /** During a REACT window: the kind of card being reacted to ("THROW"|"PLAY_BIG"|"SUPPORT"). */
  @type("string") pendingKind = "";
  /** The SPECIFIC incoming card kind (the support/big), so the React banner can name it
   *  ("incoming 💣 Sabotage"). "" when none. The kind is public; the resulting lost card
   *  stays secret. */
  @type("string") pendingCardKind = "";

  /** PUBLIC event stream — the room appends consequential moments with a monotonic seq;
   *  the client toasts each new one. Capped; reconnection-safe (client primes on mount). */
  @type([WaterFightEvent]) events = new ArraySchema<WaterFightEvent>();

  // ---- last Splash flip (the interactive hit/miss draw reveal) ----
  /** Advances on every flip so clients can detect a NEW draw (0 = none yet). */
  @type("uint16") lastSplashSeq = 0;
  /** "hit" | "miss" | "" (none yet). */
  @type("string") lastSplashVerdict = "";
  /** The seat that was splashed (named in the reveal banner). */
  @type("uint8") lastSplashTarget = 0;

  // ---- phase / progress ----
  @type("boolean") suddenDeath = false;
  @type("uint16") turnCount = 0;

  /** End-of-game reveal beat (see WaterFightResult). */
  @type(WaterFightResult) result = new WaterFightResult();

  // ---- timers ----
  @type("uint16") turnSeconds = WF_TURN_SECONDS;
  @type("uint16") reactionSeconds = WF_REACTION_SECONDS;
  /** Epoch ms the current awaited action auto-resolves (0 = no countdown). */
  @type("float64") actionDeadline = 0;

  // ---- lobby choices ----
  /** "quick" | "normal" | "chaos" (see WF_MODES). */
  @type("string") mode: string = WF_DEFAULT_MODE;
  /** Fighters and their signature moves on or off. */
  @type("boolean") fighters = true;

  // ---- the rules in force, from the mode (for the UI) ----
  @type("uint8") maxLives = 4;
  @type("uint8") shopCost = 4;

  // ---- capped synced log (eng-review decision 3A) ----
  @type(["string"]) log = new ArraySchema<string>();
}
