/**
 * Base schema classes every game's state extends.
 *
 * These are @colyseus/schema classes: the server mutates them and Colyseus
 * automatically syncs changes to every connected client. The client imports
 * them for typing (and they are safe to import at runtime - the client SDK
 * already bundles @colyseus/schema).
 */
import { MapSchema, Schema, type } from "@colyseus/schema";

export class BasePlayer extends Schema {
  /** Colyseus session id - the key into BaseState.players. */
  @type("string") sessionId = "";
  @type("string") nickname = "";
  /** Stable 0-based seat index; survives reconnection. */
  @type("uint8") seat = 0;
  @type("boolean") connected = true;
  @type("boolean") isHost = false;
  /** True while this player has voted to play again (ended phase only). */
  @type("boolean") wantsRematch = false;
  /** Server-driven AI player (no client behind it). The game supplies the brain. */
  @type("boolean") isBot = false;
}

export class BaseState extends Schema {
  /** "lobby" | "playing" | "ended" - see Phase in protocol.ts. */
  @type("string") phase = "lobby";
  /** All players, keyed by sessionId. */
  @type({ map: BasePlayer }) players = new MapSchema<BasePlayer>();
  @type("string") hostSessionId = "";
  /** Why the game ended: "win:<seat>" | "draw" | "abandoned" | "". */
  @type("string") endReason = "";
  /**
   * The winner's nickname, stamped when the game ends. Show this rather than
   * looking the seat up in `players`: the winner may leave the results screen.
   */
  @type("string") winnerName = "";
  /** Ended phase: enough people voted a while ago, so the rest can be skipped. */
  @type("boolean") rematchSkippable = false;
  /** The 4-letter join code (also the Colyseus roomId), mirrored for UI. */
  @type("string") roomCode = "";
  /** Player count limits, mirrored from the room config for lobby UI. */
  @type("uint8") minPlayers = 0;
  @type("uint8") maxPlayers = 0;
  /**
   * Lobby banner while a saved game is staged for resume (games with
   * supportsSaves); "" when none. Set by the framework's load handler.
   */
  @type("string") loadedSave = "";
}
