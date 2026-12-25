/**
 * GameClient - thin wrapper over the Colyseus SDK that adds:
 *  - create / join-by-code with nickname
 *  - session persistence + tryResume() after a page refresh
 *  - friendly error messages for the join failure cases
 */
import { ColyseusSDK, type Room } from "@colyseus/sdk";
import {
  ConnectionMsg,
  JoinError,
  type JoinOptions,
  KEEPALIVE_INTERVAL_MS,
  ROOM_CODE_REGEX,
  type BaseState,
} from "@backbone/shared";
import { withPassword } from "./password.js";
import { joinOrReturn } from "./seatReturn.js";
import {
  clearSession,
  deviceId,
  loadSession,
  saveNickname,
  saveSession,
} from "./session.js";

/**
 * In dev the Vite client (e.g. :5173) talks to the Colyseus server on
 * :2567 of the same host - which also works for phones on the same LAN.
 * In production both are served from one origin.
 */
export function defaultServerUrl(): string {
  if (import.meta.env.DEV) {
    return `${location.protocol}//${location.hostname}:2567`;
  }
  return location.origin;
}

/**
 * How hard the page tries to get back after a drop. The server holds a seat for
 * 180 seconds (reconnectionGraceSeconds), so keep trying for a little longer
 * than that: tries come 0.2 s, 0.4 s, 0.8 s... then 5 s apart.
 */
export const RECONNECT = { maxRetries: 42, delay: 100, minDelay: 100, maxDelay: 5000 };

export class GameClient {
  readonly sdk: ColyseusSDK;

  constructor(serverUrl: string = defaultServerUrl()) {
    this.sdk = new ColyseusSDK(serverUrl);
  }

  async create(gameType: string, nickname: string): Promise<Room<any, BaseState>> {
    const room = await withPassword((password) =>
      this.sdk.create<BaseState>(gameType, { nickname, deviceId: deviceId(), ...(password ? { password } : {}) } satisfies JoinOptions)
    )();
    this.persist(room, room.name || gameType, nickname);
    return room;
  }

  /** Join; if the name is a dropped player's, ask the people in the game for that seat. */
  private joinRoom(code: string, nickname: string): Promise<Room<any, BaseState>> {
    return joinOrReturn(
      withPassword((password, askId?: string) =>
        this.sdk.joinById<BaseState>(code, { nickname, askId, deviceId: deviceId(), ...(password ? { password } : {}) } satisfies JoinOptions)
      )
    );
  }

  /** Join by code. The game type comes back from the server (room.name). */
  async join(code: string, nickname: string): Promise<Room<any, BaseState>> {
    const normalized = code.trim().toUpperCase();
    if (!ROOM_CODE_REGEX.test(normalized)) {
      throw new Error("Codes are 4 letters, like KXRT.");
    }
    const room = await this.joinRoom(normalized, nickname);
    this.persist(room, room.name, nickname);
    return room;
  }

  /**
   * Try to resume the session stored on this device (page refresh, phone
   * coming back). Returns the room plus its gameType, or null if there is
   * nothing to resume / the game no longer exists.
   */
  async tryResume(): Promise<{ room: Room<any, BaseState>; gameType: string } | null> {
    const session = loadSession();
    if (!session) return null;
    try {
      const room = await this.sdk.reconnect<BaseState>(session.reconnectionToken);
      this.persist(room, session.gameType, session.nickname);
      return { room, gameType: session.gameType };
    } catch {
      clearSession();
      return null;
    }
  }

  /**
   * Back into the game after the page gave up reconnecting: the held seat if it
   * is still there, else by code and name (games that let you reclaim a seat).
   */
  async rejoin(): Promise<{ room: Room<any, BaseState>; gameType: string }> {
    const session = loadSession();
    if (!session) throw new Error("That game is over.");
    let room: Room<any, BaseState>;
    try {
      room = await this.sdk.reconnect<BaseState>(session.reconnectionToken);
    } catch {
      room = await this.joinRoom(session.code, session.nickname);
    }
    this.persist(room, session.gameType, session.nickname);
    return { room, gameType: session.gameType };
  }

  private persist(room: Room<any, BaseState>, gameType: string, nickname: string): void {
    // minUptime 0: a drop in the first seconds is a drop like any other.
    Object.assign(room.reconnection, RECONNECT, { minUptime: 0 });
    saveNickname(nickname);
    saveSession({
      reconnectionToken: room.reconnectionToken,
      code: room.roomId,
      gameType,
      nickname,
    });
    // The SDK's automatic reconnection refreshes the token after each
    // successful in-page reconnect; keep the stored copy current. It sets the
    // new token just after calling this, so save a moment later: the old token
    // no longer works, and a refresh with it would lose the seat.
    room.onReconnect(() => {
      queueMicrotask(() =>
        saveSession({
          reconnectionToken: room.reconnectionToken,
          code: room.roomId,
          gameType,
          nickname,
        })
      );
    });
    this.startHeartbeat(room);
  }

  /**
   * Keep the WebSocket from being idle-closed by hosting proxies (Render): a
   * player just sitting in the lobby sends nothing, so we send a tiny heartbeat
   * upstream on a short interval (the server warms the downstream half - see
   * BaseGameRoom). Runs for the life of the room; the SDK buffers sends across
   * brief reconnects, so we stop only when the room is left for good.
   */
  private startHeartbeat(room: Room<any, BaseState>): void {
    const timer = setInterval(() => {
      try {
        room.send(ConnectionMsg.HEARTBEAT);
      } catch {
        // The SDK can reject a send in the gap between drop and reconnect.
      }
    }, KEEPALIVE_INTERVAL_MS);
    room.onLeave(() => clearInterval(timer));
  }
}

/** The server answered, and has no such game (it ended, or the server restarted). */
export function isGameGone(error: unknown): boolean {
  const msg = ((error as { message?: string })?.message || "").toLowerCase();
  return msg.includes("not found") || msg.includes("no longer exists") || msg.includes("has been disposed");
}

/** Map a join failure to a message a player can act on. */
/** The server said no to the name, so asking for another one helps. */
export function isNameProblem(error: unknown): boolean {
  const code = (error as { code?: number })?.code;
  return code === JoinError.INVALID_NICKNAME || code === JoinError.DUPLICATE_NICKNAME;
}

export function friendlyJoinError(error: unknown): string {
  const e = error as { code?: number; message?: string };
  // Colyseus says this before the room can give its own, friendlier reason.
  if (/ is locked$/i.test(e?.message ?? "")) return "That game is full or has already started.";
  switch (e?.code) {
    case JoinError.INVALID_NICKNAME:
    case JoinError.DUPLICATE_NICKNAME:
    case JoinError.GAME_IN_PROGRESS:
    case JoinError.ROOM_FULL:
    case JoinError.SERVER_AT_CAPACITY:
    case JoinError.SEAT_DENIED:
    case JoinError.SEAT_MOVED:
    case JoinError.NOT_SET_UP:
      return e.message || "Could not join the game.";
    default:
      break;
  }
  const msg = (e?.message || "").toLowerCase();
  if (msg.includes("failed to fetch") || msg.includes("load failed") || msg.includes("networkerror")) {
    return "Can't reach the game. Check your internet and try again.";
  }
  if (msg.includes("not found") || msg.includes("locked") || msg.includes("no longer exists")) {
    return "Game not found. Check the code - or the game may have ended.";
  }
  if (e?.message && e.message.length < 120) {
    return e.message;
  }
  return "Could not join the game. Check the code and try again.";
}
