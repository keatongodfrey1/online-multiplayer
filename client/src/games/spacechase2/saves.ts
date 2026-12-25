/**
 * Saved races on this device. Two kinds, kept apart:
 *   - races the host saved by hand (the framework's save slots, SAVES_KEY);
 *   - one "paused race", saved by itself whenever a race is paused, because the
 *     server forgets every race when it goes to sleep (nobody connected for a
 *     while, e.g. dinner). It is replaced each time, and never touches the others.
 */
import type { Room } from "@colyseus/sdk";
import { LobbyMsg, ServerMsg } from "@backbone/shared/protocol";
import { loadSaveSlots, writeSaveSlots } from "../../framework/saveSlots.js";

/** Races saved by hand (the framework's slots). */
export const SAVES_KEY = "spacechase2-saves";
const PAUSED_KEY = "spacechase2-paused-race";
/** A save the server never sent (the race had just ended) is forgotten after this long. */
const ANSWER_MS = 8000;

export interface PausedRace {
  /** The room it was (or is now) being raced in. */
  code: string;
  /** The host's name in it: a saved race only opens for one of its pilots. */
  host: string;
  label: string;
  savedAt: number;
  save: unknown;
}
export type SaveKind = "hand" | "paused";

export function loadPausedRace(): PausedRace | null {
  try {
    const p = JSON.parse(localStorage.getItem(PAUSED_KEY) ?? "null") as PausedRace | null;
    return p && typeof p.code === "string" && p.save ? p : null;
  } catch {
    return null;
  }
}

/** False if the browser didn't keep it (storage full or turned off). */
function storePausedRace(race: PausedRace): boolean {
  try {
    localStorage.setItem(PAUSED_KEY, JSON.stringify(race));
    return loadPausedRace()?.savedAt === race.savedAt;
  } catch {
    return false;
  }
}

/** The race is finished (or thrown away): with a code, only if it's that race. */
export function clearPausedRace(code?: string): void {
  try {
    if (!code || loadPausedRace()?.code === code) localStorage.removeItem(PAUSED_KEY);
  } catch {
    /* no storage: nothing to clear */
  }
}

/** It is being raced again, in a new room. */
export function movePausedRace(code: string): void {
  const p = loadPausedRace();
  if (p) storePausedRace({ ...p, code });
}

function labelOf(save: unknown): string {
  const blob = save as { seats?: { nickname?: string }[]; engine?: { round?: number } } | null;
  const names = (blob?.seats ?? []).map((s) => s?.nickname ?? "?").join(", ");
  return `${names} — turn ${Math.max(1, Number(blob?.engine?.round) || 1)}`;
}

function storeByHand(save: unknown): boolean {
  const id = `${Date.now()}-${Math.floor(Math.random() * 1e6)}`;
  writeSaveSlots(SAVES_KEY, [{ id, label: labelOf(save), savedAt: Date.now(), save }, ...loadSaveSlots(SAVES_KEY)]);
  return loadSaveSlots(SAVES_KEY)[0]?.id === id;
}

interface Hook {
  asked: { kind: SaveKind; at: number }[];
  done: (kind: SaveKind, ok: boolean) => void;
}
const hooks = new WeakMap<object, Hook>();

/**
 * Store the saves this room sends and report each to the view on show. The
 * handler is added once per room (a rematch mounts a new view on the same room).
 */
export function hookSaves(room: Room<any, any>, done: Hook["done"]): void {
  const old = hooks.get(room);
  if (old) {
    old.done = done;
    return;
  }
  const hook: Hook = { asked: [], done };
  hooks.set(room, hook);
  room.onMessage(ServerMsg.SAVE_DATA, (save: unknown) => {
    const now = Date.now();
    hook.asked = hook.asked.filter((a) => now - a.at < ANSWER_MS);
    const kind = hook.asked.shift()?.kind ?? "hand"; // answered in the order asked
    const me = room.state?.players?.get(room.sessionId)?.nickname ?? "";
    const ok = kind === "hand" ? storeByHand(save) : storePausedRace({ code: room.roomId, host: me, label: labelOf(save), savedAt: now, save });
    hook.done(kind, ok);
  });
}

export function askForSave(room: Room<any, any>, kind: SaveKind): void {
  hooks.get(room)?.asked.push({ kind, at: Date.now() });
  room.send(LobbyMsg.SAVE, {});
}

/** Picked from the menu: the hangar loads it as soon as it opens. */
let reopening = false;
export function reopenPausedRace(): void {
  reopening = true;
}
export function takeReopening(): PausedRace | null {
  const race = reopening ? loadPausedRace() : null;
  reopening = false;
  return race;
}
