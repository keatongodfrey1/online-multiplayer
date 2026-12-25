/**
 * Client entry point.
 * Boot order: try to resume a stored session (page refresh / phone coming
 * back) -> otherwise show the arcade. Once in a room, RoomScreen owns
 * the UI until the player leaves.
 */
import type { Room } from "@colyseus/sdk";
import { type BaseState, JoinError } from "@backbone/shared";
import { NameProblem, openArcade } from "./arcade/arcadeScreen.js";
import { GameClient, friendlyJoinError, isGameGone, isNameProblem } from "./framework/GameClient.js";
import type { GameDefinition } from "./framework/GameView.js";
import { clearSession, loadNickname, loadSession, saveNickname, saveSession } from "./framework/session.js";
import { installWakeUpHandler } from "./framework/wakeUp.js";
import { getGame } from "./games/registry.js";
import { RoomScreen } from "./lobby/RoomScreen.js";
import "./style.css";

const app = document.getElementById("app")!;
const client = new GameClient();

/** The room currently on screen (for the slept-tablet wake-up check). */
let currentRoom: Room<any, BaseState> | undefined;
installWakeUpHandler(() => currentRoom);

/** Cleanup for the arcade or the game title screen on show, if any. */
let closeFront: (() => void) | undefined;

function leaveFront(): void {
  closeFront?.();
  closeFront = undefined;
}

/** A game's own title screen (only for games that have one). */
function showTitle(game: GameDefinition, startAt: "title" | "menu", notice?: string, lostCode?: string): void {
  leaveFront();
  app.innerHTML = "";
  const enter = async (open: () => Promise<Room<any, BaseState>>): Promise<void> => {
    let room: Room<any, BaseState>;
    try {
      room = await open();
    } catch (error) {
      throw new Error(friendlyJoinError(error));
    }
    enterRoom(room, room.name || game.gameType);
  };
  closeFront = game.openTitleScreen!(app, {
    nickname: loadNickname(),
    startAt,
    notice,
    lostCode,
    create: (nickname) => enter(() => client.create(game.gameType, nickname)),
    join: (code, nickname) => enter(() => client.join(code, nickname)),
    quit: () => showHome({ from: game.gameType }),
  });
}

/** Something the player can read, and whether a different name would fix it. */
function joinProblem(error: unknown): Error {
  const message = friendlyJoinError(error);
  return isNameProblem(error) ? new NameProblem(message) : new Error(message);
}

function showHome(why: { notice?: string; code?: string; from?: string } = {}): void {
  leaveFront();
  closeFront = openArcade(app, {
    ...why,
    nickname: loadNickname(),
    saveName: saveNickname,
    async start(gameType, nickname) {
      const game = getGame(gameType);
      if (game?.openTitleScreen) return showTitle(game, "title");
      try {
        enterRoom(await client.create(gameType, nickname), gameType);
      } catch (error) {
        throw joinProblem(error);
      }
    },
    async join(code, nickname) {
      try {
        const room = await client.join(code, nickname);
        enterRoom(room, room.name);
      } catch (error) {
        throw joinProblem(error);
      }
    },
  });
}

/**
 * Read a one-tap invite code from the URL (?code=XXXX), normalise it to the
 * 4-letter room-code shape, and strip the param from the address bar so it is
 * consumed exactly once (a later refresh resumes the live session instead).
 * Returns "" when absent or unusable.
 */
function takeInviteCode(): string {
  const params = new URLSearchParams(location.search);
  if (!params.has("code")) return "";
  const code = (params.get("code") ?? "").toUpperCase().replace(/[^A-Z]/g, "").slice(0, 4);
  params.delete("code");
  const qs = params.toString();
  history.replaceState(null, "", `${location.pathname}${qs ? `?${qs}` : ""}${location.hash}`);
  return code;
}

function enterRoom(room: Room<any, BaseState>, gameType: string): void {
  const game = getGame(gameType);
  if (!game) {
    // Unknown game (e.g. stale client build): bail out gracefully.
    void room.leave(true);
    clearSession();
    showHome({ notice: "That game type is not available in this client." });
    return;
  }
  leaveFront();
  currentRoom = room;
  const screen = new RoomScreen(room, game, {
    onExit(notice) {
      currentRoom = undefined;
      clearSession(room.reconnectionToken);
      if (game.openTitleScreen) showTitle(game, "menu", notice);
      else showHome({ notice, from: gameType });
    },
    async rejoin() {
      try {
        const back = await client.rejoin();
        return () => enterRoom(back.room, back.gameType);
      } catch (error) {
        const offer = offerCopy(error, room.roomId, gameType);
        if (offer) return offer;
        throw new Error((isGameGone(error) && game.goneNotice) || friendlyJoinError(error));
      }
    },
  });
  screen.mount(app);
}

/** The server has lost this game, but the game kept a copy on this device: how to show that (else null). */
function offerCopy(error: unknown, code: string, gameType: string): (() => void) | null {
  const game = getGame(gameType);
  if (!isGameGone(error) || !game?.openTitleScreen || !game.hasCopy?.(code)) return null;
  return () => {
    currentRoom = undefined;
    clearSession();
    showTitle(game, "menu", undefined, code);
  };
}

/** The page was refreshed (or reloaded itself after a sleep), rather than opened fresh. */
function isReload(): boolean {
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  return nav?.type === "reload";
}

async function boot(): Promise<void> {
  app.innerHTML = `<div class="boot">Connecting&hellip;</div>`;
  // Consume + strip any invite ?code= up front: a refresh resumes the live session,
  // so the param must never re-trigger a join. Resume wins over the invite code.
  const inviteCode = takeInviteCode();
  const before = loadSession();
  let resumed = await client.tryResume();
  let moved = "";
  let gone = "";
  if (!resumed && before && !inviteCode && (isReload() || getGame(before.gameType)?.hasCopy?.(before.code))) {
    // The held seat has gone, but some games let you take it back by name.
    saveSession(before);
    try {
      resumed = await client.rejoin();
    } catch (error) {
      const offer = offerCopy(error, before.code, before.gameType);
      if (offer) return offer();
      if ((error as { code?: number }).code === JoinError.SEAT_MOVED) moved = (error as Error).message;
      else if (isGameGone(error)) gone = getGame(before.gameType)?.goneNotice ?? "";
      clearSession();
    }
  }
  if (resumed) {
    enterRoom(resumed.room, resumed.gameType);
  } else if (before && !inviteCode && isReload()) {
    // They were in a game a moment ago: say what happened, with the code ready.
    showHome(
      moved
        ? { notice: moved }
        : gone
          ? { notice: gone, from: before.gameType }
          : { code: before.code, notice: `You lost the connection to game ${before.code}. Join again to get back in, if it's still going.` }
    );
  } else {
    showHome({ code: inviteCode || undefined });
  }
}

void boot();
