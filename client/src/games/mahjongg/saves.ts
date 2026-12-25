/**
 * Tables that are kept on this device: one per table, replaced whenever that table is saved
 * again (by hand, or when its host pauses). The blob is locked by the server; only names and
 * the hand number can be read.
 */
import { loadSaveSlots, type SaveSlot, writeSaveSlots } from "../../framework/saveSlots.js";

const KEY = "mahjongg-saves";
interface Blob {
  hand?: number;
  hands?: number;
  seats?: { nickname?: string }[];
}

export const keptTables = (): SaveSlot[] => loadSaveSlots(KEY);
export const keptTable = (code: string): SaveSlot | undefined => keptTables().find((s) => s.id === code);
export function forgetTable(code: string): void {
  if (keptTable(code)) writeSaveSlots(KEY, keptTables().filter((s) => s.id !== code));
}
/** False if the browser didn't keep it. */
export function keepTable(code: string, save: unknown): boolean {
  const { hand = 1, hands = 1, seats = [] } = (save ?? {}) as Blob;
  const label = `${seats.map((s) => s.nickname ?? "?").join(", ")}. Hand ${hand} of ${hands}`;
  writeSaveSlots(KEY, [{ id: code, label, savedAt: Date.now(), save }, ...keptTables().filter((s) => s.id !== code)]);
  return !!keptTable(code);
}

/** Between the title and the lobby of the room it opens: what the host came for. */
export type Plan = { do: "learn" } | { do: "table" } | { do: "open"; code: string };
let next: Plan | null = null;
export function planTable(p: Plan | null): void {
  next = p;
}
export function takePlan(): Plan | null {
  const p = next;
  next = null;
  return p;
}
