/**
 * The interface every game's client view implements. The framework
 * (main.ts) owns the lobby and game-over chrome; the view owns only the
 * in-game UI. mount() is called when phase becomes "playing"; unmount()
 * when the game ends or the player leaves. A rematch mounts a FRESH view.
 */
import type { Room } from "@colyseus/sdk";
import type { BaseState, SeatRequestPayload } from "@backbone/shared";

export interface GameViewContext {
  mySessionId: string;
  /** Give up this player's seat and leave the room (for a game's own menu; ask first). */
  leave(): void;
}

/** What a game's own title screen can do (see GameDefinition.openTitleScreen). */
export interface TitleScreenContext {
  /** The name this device used last ("" = none yet). */
  nickname: string;
  /** "title" when arriving from Game Night; "menu" when coming back from a room. */
  startAt: "title" | "menu";
  /** Something to tell the player ("You were removed from the game by the host."). */
  notice?: string;
  /** The game this page can't get back into, because the server no longer has it (see GameDefinition.hasCopy). */
  lostCode?: string;
  /** Create a room / join one by code. Success replaces the screen; failure rejects with a readable message. */
  create(nickname: string): Promise<void>;
  join(code: string, nickname: string): Promise<void>;
  /** Back to the arcade. */
  quit(): void;
}

export interface GameView {
  mount(root: HTMLElement, room: Room<any, BaseState>, ctx: GameViewContext): void;
  unmount(): void;
}

export interface LobbySettingsContext {
  mySessionId: string;
  /** Whether this client is the host (only the host's controls should be live). */
  isHost: boolean;
}

/** What a game registers so the framework can list and launch it. */
export interface GameDefinition {
  /** Room name registered on the server (app.config.ts key). */
  gameType: string;
  /** Name shown in the "create a game" menu. */
  displayName: string;
  /** Short description for the create menu. */
  description: string;
  /**
   * Optional front door: the game's own title screen and main menu, shown
   * between Game Night and the lobby, and again after leaving a room. Returns
   * its cleanup. Without one, Game Night creates the room straight away.
   */
  openTitleScreen?(root: HTMLElement, ctx: TitleScreenContext): () => void;
  /**
   * Does this device have its own copy of game `code`? If a page can't get back
   * into it because the server no longer has it, the player then goes to the
   * game's title screen (lostCode), which can offer the copy.
   */
  hasCopy?(code: string): boolean;
  /** What to tell a player whose game the server no longer has (and who has no copy). */
  goneNotice?: string;
  /**
   * Optional full-screen lobby and results, drawn entirely by the game: Game
   * Night then shows no page, header or card of its own around it, in any
   * phase. Each is a GameView mounted once for its phase, so it keeps its own
   * place and redraws itself from room.onStateChange. New games should have
   * this. (renderLobbySettings and renderGameSummary are for games without it.)
   */
  ownScreens?: { lobby(): GameView; results(): GameView };
  /**
   * The color a player has in the game, so the lobby can show the same one.
   * `index` is their place among the players, in seat order.
   */
  seatColor?(seat: number, index: number): string;
  /**
   * Keep the game's view on screen this long after the game ends, before the
   * results, so everyone sees how it was won. The view must be able to draw the
   * ended phase. (For games without ownScreens.)
   */
  endingHoldMs?: number;
  /**
   * Optional: draw the "let them in?" question in the game's own style, into
   * `el` (empty or holding the last one, on top of the game). Redrawn when the
   * request changes; hidden by the framework once it is settled. Without
   * `ask.seats` a dropped player wants their own seat back; otherwise reply with
   * the index of the one you give. Default: a plain banner.
   */
  drawSeatRequest?(el: HTMLElement, ask: SeatRequestPayload, reply: (allow: boolean, seat?: number) => void): void;
  /** Factory - a fresh view per mounted game. */
  createView(): GameView;
  /**
   * Optional game-specific settings UI shown in the lobby (e.g. a turn-timer
   * picker). Called on every lobby re-render with an empty container; read
   * current values from room.state and send changes as game messages (the
   * server validates - host-only, lobby-only). Non-hosts should see the
   * settings read-only.
   */
  renderLobbySettings?(
    container: HTMLElement,
    room: Room<any, BaseState>,
    ctx: LobbySettingsContext
  ): void;
  /**
   * Optional game-over summary rendered on the ended screen, above the
   * rematch button (e.g. a final score table). Called on every ended-phase
   * re-render with an empty container; read from room.state.
   */
  renderGameSummary?(container: HTMLElement, room: Room<any, BaseState>, ctx: GameViewContext): void;
}
