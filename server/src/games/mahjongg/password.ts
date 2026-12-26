/**
 * The password in front of mah jongg (MAHJONGG_PASSWORD), checked before a room is made or
 * joined. In production the game doesn't open without one: a League card may only be used
 * behind it. The password is never put in an error, a log, the state or a save.
 */
import { createHash, timingSafeEqual } from "node:crypto";
import { ServerError } from "colyseus";
import { JoinError } from "@backbone/shared";

const hash = (text: string) => createHash("sha256").update(text).digest();

/** Wrong tries lately, by address. Only ever used to answer a wrong try more slowly. */
const wrong = new Map<string, { count: number; until: number }>();
const FORGET_MS = 10 * 60_000;
/** Public so tests can shorten it. */
export const slow = { stepMs: 400, mostMs: 5000 };

/** Throws unless the password is right. A right one is never slowed down, whoever was wrong before. */
export async function checkPassword(given: unknown, address: string): Promise<void> {
  const right = process.env.MAHJONGG_PASSWORD;
  if (!right) {
    if (process.env.NODE_ENV !== "production") return;
    throw new ServerError(JoinError.NOT_SET_UP, "Mah jongg isn't set up here yet: its password still has to be chosen. The lessons are open.");
  }
  if (given === undefined || given === null || given === "") throw new ServerError(JoinError.PASSWORD_NEEDED, "Mah jongg needs the family password.");
  if (typeof given === "string" && timingSafeEqual(hash(given), hash(right))) return;
  const now = Date.now();
  if (wrong.size > 1000) for (const [key, w] of wrong) if (w.until < now) wrong.delete(key);
  if (wrong.size > 5000) wrong.clear();
  const old = wrong.get(address);
  const count = old && old.until > now ? old.count + 1 : 1;
  wrong.set(address, { count, until: now + FORGET_MS });
  await new Promise((r) => setTimeout(r, Math.min(slow.stepMs * count, slow.mostMs)));
  throw new ServerError(JoinError.PASSWORD_WRONG, "That isn't the password. Try again.");
}
