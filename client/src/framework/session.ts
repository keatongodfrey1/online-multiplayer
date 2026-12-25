/**
 * Device-side session persistence so a page refresh (or phone returning
 * from the lock screen) can resume the same seat in the same game.
 *
 * Stored after every successful create/join/reconnect; cleared when the
 * player leaves on purpose or the session is no longer valid.
 */

const SESSION_KEY = "backbone:session";
const NICKNAME_KEY = "backbone:nickname";
const DEVICE_KEY = "backbone:device";

/** 32 random hex digits: nobody can guess them. */
export function randomSecret(): string {
  return [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, "0")).join("");
}

let device = "";
/**
 * A random id for this browser. It lets a player back into their own seat
 * without asking, so it goes to the server only, and only when joining.
 */
export function deviceId(): string {
  if (device) return device;
  try {
    device = localStorage.getItem(DEVICE_KEY) ?? "";
    if (!device) localStorage.setItem(DEVICE_KEY, (device = randomSecret()));
  } catch {
    device ||= randomSecret(); // storage blocked: good until this page closes
  }
  return device;
}

export interface StoredSession {
  reconnectionToken: string;
  code: string;
  gameType: string;
  nickname: string;
}

export function saveSession(session: StoredSession): void {
  try {
    localStorage.setItem(SESSION_KEY, JSON.stringify(session));
  } catch {
    // Private browsing modes can block storage; resume just won't work.
  }
}

export function loadSession(): StoredSession | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as StoredSession;
    if (!parsed.reconnectionToken || !parsed.code || !parsed.gameType) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

/**
 * Forget the stored game. Tabs share the storage, so a tab that is leaving
 * passes its own token: if the game has moved to another tab, that tab's
 * session stays.
 */
export function clearSession(onlyToken?: string): void {
  try {
    if (onlyToken && (loadSession()?.reconnectionToken ?? onlyToken) !== onlyToken) return;
    localStorage.removeItem(SESSION_KEY);
  } catch {
    /* ignore */
  }
}

/** Remember the last nickname for convenience (pre-fills the forms). */
export function saveNickname(nickname: string): void {
  try {
    localStorage.setItem(NICKNAME_KEY, nickname);
  } catch {
    /* ignore */
  }
}

export function loadNickname(): string {
  try {
    return localStorage.getItem(NICKNAME_KEY) ?? "";
  } catch {
    return "";
  }
}
