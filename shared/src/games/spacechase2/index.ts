/**
 * Space Chase (v2, internal id "spacechase2") - shared package.
 *
 * The rules live in the pure, server-only engine (./engine/, namespaced as
 * SpaceChase2Engine). The schema classes + message constants below are the
 * PUBLIC projection synced to clients: ship positions and kept cards (public by
 * design), the current prompt, deck COUNTS (never the order), and a seq'd event
 * stream the view animates from. The one secret, the Satellite peek, goes only
 * to the drawer via the private SC2Msg.PEEK message.
 */
import { ArraySchema, Schema, type } from "@colyseus/schema";
import { BasePlayer, BaseState } from "../../state.js";

export * from "./constants.js";
export * from "./pacing.js";
export * as SpaceChase2Engine from "./engine/index.js";

export const SC2Msg = {
  /**
   * A game action from the acting player. Payload (the room fills in who):
   *   { type: "ROLLOFF" }
   *   { type: "ROLL", afterburner?: boolean }
   *   { type: "DRAW" }
   *   { type: "ABILITY", ability: "tractor_beam" | "warp_swap" | "emp_blast", targetId?: string }
   *   { type: "CHOOSE_PLAYER", targetId: string }
   *   { type: "CHOOSE_PLAYERS", targetIds: string[] }
   *   { type: "CHOOSE_OPTION", option: string }
   *   { type: "REORDER", order: number[] }   (indexes into the private peek)
   *   { type: "SHIELD", answer: "block" | "keep" }
   */
  ACTION: "spacechase2/action",
  /** Pause or resume the game for everyone; any player in the race may do either. Payload: { on: boolean }. */
  PAUSE: "spacechase2/pause",
  /** Host-only, lobby-only. Payload: { key: keyof SC2Settings, value } (see SC2_SETTINGS). */
  CONFIG: "spacechase2/config",
  /**
   * Lobby-only ship picks. Payload: { shipDesign?, colorScheme?, ability?, botLevel?, sessionId? }.
   * A player changes their own picks; the host may also change a bot's (sessionId = the bot).
   * Colors are always one per player; abilities too unless "Duplicate abilities" is on.
   */
  PICK: "spacechase2/pick",
  /**
   * Any seated player, during the end-of-game reveal beat: I've seen it. That player goes on to
   * the standings; the race itself ends once every connected player has (or the beat runs out).
   */
  CONTINUE: "spacechase2/continue",
  /** The player who drew the card on show: I've read it. Nobody else has to wait any longer. */
  CARD_OK: "spacechase2/card-ok",
  /**
   * Host-only, lobby-only, sent just before LobbyMsg.START: go without these people. Payload:
   * { ids: string[] } (sessionIds). Only people the race can't start with are removed: still
   * choosing, or not in the saved race.
   */
  LEAVE_BEHIND: "spacechase2/leave-behind",
  /** Server -> the host: the saved race couldn't be opened. */
  LOAD_FAILED: "spacechase2/load-failed",
  /** Server -> ONE client: the Satellite peek. Payload: { card: number, peek: number[] } (next draw first). */
  PEEK: "spacechase2/peek",
} as const;

export interface SC2PeekPayload {
  card: number;
  peek: number[];
}

/** A lobby player plus their hangar picks. */
export class SC2Player extends BasePlayer {
  @type("string") shipDesign = "";
  @type("string") colorScheme = "";
  /** "" = none (abilities off). */
  @type("string") ability = "";
  /** Bots only: "easy" | "sneaky". */
  @type("string") botLevel = "";
  /** Lobby: finished choosing a ship, color and ability (the others see "Choosing" until then). */
  @type("boolean") ready = false;
}

/** The host's game settings (mirrors SC2Settings; deckReshuffles -1 = unlimited). */
export class SC2Config extends Schema {
  @type("uint8") turnLimit = 25;
  @type("int8") deckReshuffles = 1;
  @type("boolean") abilitiesOn = true;
  @type("boolean") duplicateAbilities = false;
  @type("boolean") doublesRollAgain = true;
  @type("string") boardLayout = "classic";
  @type(["uint8"]) disabledCards = new ArraySchema<number>();
  @type("uint8") choiceTimerSeconds = 60;
  @type("string") gameSpeed = "normal";
}

/** One boost tube (forward) or black hole (back). */
export class SC2Link extends Schema {
  @type("uint8") from = 0;
  @type("uint8") to = 0;
}

/** One ship in the race (everything here is public). */
export class SC2Ship extends Schema {
  /** Engine player id ("p0".."p5"); events refer to ships by this id. */
  @type("string") id = "";
  /** The seated player's sessionId ("" = left for good; a bot flies it). */
  @type("string") sessionId = "";
  @type("string") nickname = "";
  @type("string") shipDesign = "";
  @type("string") colorScheme = "";
  @type("string") ability = "";
  @type("uint8") abilityUses = 0;
  /** 0 = START (off the board), 1..99 on the board, 100 = finished. */
  @type("uint8") position = 0;
  @type("uint8") lostTurns = 0;
  @type("uint8") extraTurns = 0;
  /** Holding the Shield Generator (kept cards are visible to all). */
  @type("boolean") shield = false;
  /** Holding the Space Suit. */
  @type("boolean") spaceSuit = false;
  @type("uint8") sixSevenCount = 0;
  @type("boolean") isBot = false;
  @type("string") botLevel = "";
  /** A computer is flying this ship for a player who dropped out or left. */
  @type("boolean") autopilot = false;
  /** This ship's roll-off totals (re-rolls on a tie append). */
  @type(["uint8"]) rolloffRolls = new ArraySchema<number>();
}

/**
 * The decision the game is waiting on (mirrors the engine's `awaiting`).
 * Fields that don't apply to the current kind are reset to their defaults.
 */
export class SC2Prompt extends Schema {
  /** "" | "action" | "roll" | "choose_player" | "choose_players" | "choose_option" | "reorder" | "shield". */
  @type("string") kind = "";
  /** Engine id of the player who must answer. */
  @type("string") playerId = "";
  /** The card being resolved (0 = none). */
  @type("uint8") card = 0;
  /** choose_player / choose_players: who may be picked. */
  @type(["string"]) eligible = new ArraySchema<string>();
  /** choose_players: how many to pick. */
  @type("uint8") count = 0;
  /** choose_option: the options ("6"/"7", or "spread"/"focus"). */
  @type(["string"]) options = new ArraySchema<string>();
  /** choose_option (6-7): the ship being sent. */
  @type("string") targetId = "";
  /** choose_player on a "you go or send" card: the destination space (0 = none). */
  @type("uint8") destination = 0;
  /** reorder: how many cards are being peeked (the cards themselves are private). */
  @type("uint8") peekCount = 0;
  /** shield: "move" | "teleport" | "lose_turns" | "swap" | "black_hole". */
  @type("string") threat = "";
  /** shield: who is attacking ("" = the board). */
  @type("string") by = "";
  /** shield: spaces back / turns lost / destination space. */
  @type("int16") amount = 0;
  /** shield: the ability behind the threat ("" = none). */
  @type("string") ability = "";
  /** shield: the answer used if the timer runs out ("keep"). */
  @type("string") defaultAnswer = "";
}

/**
 * One PUBLIC game moment for the view to animate and toast. Flat primitives
 * plus a server-built `text` line that already names the players. Never
 * carries the Satellite peek or the deck order.
 */
export class SC2Event extends Schema {
  /** Room-owned monotonic id; the view animates each seq once (primed on mount). */
  @type("uint32") seq = 0;
  /** The engine event type ("DICE", "MOVE", "CARD_DRAWN", "BUMP", ...). */
  @type("string") type = "";
  /** Engine id of the main ship involved ("" = none). */
  @type("string") player = "";
  /** Engine id of the other ship involved ("" = none). */
  @type("string") target = "";
  /** Card id involved (0 = none). */
  @type("uint8") card = 0;
  /** MOVE: from / to spaces. */
  @type("int16") from = 0;
  @type("int16") to = 0;
  /** DICE total, turns lost, uses left, etc. CARD_DRAWN: the longest it stays up (ms), 0 = the usual time. */
  @type("int16") amount = 0;
  /** Die faces for DICE / ROLLOFF_ROLL. */
  @type(["uint8"]) dice = new ArraySchema<number>();
  /** Extra detail (move reason, ability id, threat, choice, win reason...). */
  @type("string") detail = "";
  /** Human-readable line ("Tristan drew Space Credit: go forward 20 spaces."). */
  @type("string") text = "";
}

/** What the history shows. Anything else (prompts, turn starts...) is only animated. */
export const SC2_HISTORY_TYPES = [
  "ROLLOFF_ROLL",
  "TURN_SKIPPED",
  "DICE",
  "DOUBLES",
  "MOVE",
  "BUMP",
  "SWAP",
  "CARD_DRAWN",
  "CARD_KEPT",
  "LOSE_TURNS",
  "EXTRA_TURNS",
  "ABILITY",
  "BLOCK",
  "NO_EFFECT",
  "DECK_EMPTY",
  "PLAYER_LEFT",
  "GAME_OVER",
] as const;

/**
 * One line of the movement history. Like SC2Event but kept much longer, filed
 * under the turn it happened in, and with no text (the view words it), so it
 * can travel inside a save without anyone being able to put words in it.
 */
export class SC2HistoryEntry extends Schema {
  /** The SC2Event this came from: the view shows it once that has played (0 = from a loaded save). */
  @type("uint32") seq = 0;
  @type("uint8") round = 0;
  /** Counts up with each player's turn (a doubles bonus roll stays in the same one). */
  @type("uint16") turn = 0;
  /** Whose turn it was ("" = the roll for first). */
  @type("string") owner = "";
  @type("string") type = "";
  @type("string") player = "";
  @type("string") target = "";
  @type("uint8") card = 0;
  @type("int16") from = 0;
  @type("int16") to = 0;
  @type("int16") amount = 0;
  @type(["uint8"]) dice = new ArraySchema<number>();
  @type("string") detail = "";
}

/** The end-of-game beat: the room holds phase=PLAYING briefly so the view can show the win. */
export class SC2Result extends Schema {
  @type("boolean") pending = false;
  /** Engine id of the winner ("" = no winner). */
  @type("string") winner = "";
  /** "finish" | "turn_limit" | "last_standing" | "abandoned". */
  @type("string") reason = "";
  /** Engine ids, 1st place first. */
  @type(["string"]) standings = new ArraySchema<string>();
  /** Epoch ms the beat auto-advances (cosmetic; the server timer decides). */
  @type("float64") deadline = 0;
}

export class SC2State extends BaseState {
  @type(SC2Config) config = new SC2Config();
  /** Lobby, with a saved race staged (loadedSave set): the people who were flying in it. */
  @type(["string"]) savedPilots = new ArraySchema<string>();

  // ---- board ----
  @type([SC2Link]) tubes = new ArraySchema<SC2Link>();
  @type([SC2Link]) holes = new ArraySchema<SC2Link>();

  // ---- race ----
  @type([SC2Ship]) ships = new ArraySchema<SC2Ship>();
  /** "" (lobby) | "rolloff" | "playing" | "over". */
  @type("string") gamePhase = "";
  /** Roll-off: engine ids who still need to roll this round. */
  @type(["string"]) rolloffPending = new ArraySchema<string>();
  /** Engine ids in turn order (empty until the roll-off is decided). */
  @type(["string"]) turnOrder = new ArraySchema<string>();
  /** Engine id whose turn it is ("" = none). */
  @type("string") currentPlayer = "";
  /** sessionId of that player (for turn alerts). */
  @type("string") currentTurn = "";
  @type("uint8") round = 0;
  @type("uint16") turnNumber = 0;
  /** "normal" | "doubles" | "extra" | "". */
  @type("string") turnKind = "";
  @type("uint8") doublesStreak = 0;
  /** A free ability was already used this turn. */
  @type("boolean") abilityUsed = false;
  @type(SC2Prompt) prompt = new SC2Prompt();

  // ---- deck (counts only; the order is server-only) ----
  @type("uint8") deckCount = 0;
  @type("uint8") discardCount = 0;
  /** The last card drawn (public), 0 = none. */
  @type("uint8") topDiscard = 0;
  @type("uint8") reshufflesUsed = 0;
  /** No card can be drawn right now (used up, all turned off, or all being held). */
  @type("boolean") deckEmpty = false;

  // ---- feedback ----
  @type([SC2Event]) events = new ArraySchema<SC2Event>();
  /** The movement history, oldest first. */
  @type([SC2HistoryEntry]) history = new ArraySchema<SC2HistoryEntry>();
  /** seq of the newest CARD_DRAWN its drawer has finished reading. */
  @type("uint32") cardOkSeq = 0;
  @type(SC2Result) result = new SC2Result();
  /** Epoch ms the current choice times out (0 = no countdown). */
  @type("float64") actionDeadline = 0;
  /** Engine id of whoever paused the game ("" = running). Stops every clock for everyone. */
  @type("string") pausedBy = "";
}
