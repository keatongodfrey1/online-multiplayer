/**
 * Cards that may not be public, such as a League card the owner has permission to use here.
 *
 * They live in one file that only the running server reads: MAHJONGG_CARD_FILE, else
 * /etc/secrets/mahjongg-card.json (a Render "secret file"). NEVER put a real one in this
 * repository, a test, a log or a message. No file: that choice simply isn't there.
 *
 *   { "id": "example", "name": "Example 2030", "year": 2030, "until": "2031-04-01", "sections": [
 *       { "name": "2468", "hands": [ { "groups": "4:F 3:2a 3:4b 4:6a", "x": "X", "points": 25, "note": "any 2 suits" } ] } ] }
 *
 * or a list of those, one per year. `until` is the first day it's no longer the current card
 * (both may be left out). The lobby offers the current one first. How `groups` is written: shared/src/games/mahjongg/engine/card.ts.
 * `groups` may be a list ("or" versions), `numbers` may limit n, `note` is only for whoever types it in.
 *
 * Problems are reported by section and line number alone, never with what the line says.
 */
import { readFileSync } from "node:fs";
import { MahjonggEngine as M } from "@backbone/shared";

const DEFAULT_FILE = "/etc/secrets/mahjongg-card.json";

export interface LoadedCards {
  cards: M.SecretCardInfo[];
  problems: string[];
}

/** Read the file and make its cards playable. A card with any problem is left out completely. */
export function loadSecretCards(file = process.env.MAHJONGG_CARD_FILE || DEFAULT_FILE): LoadedCards {
  M.removeSecretCards();
  let raw: unknown;
  try {
    raw = JSON.parse(readFileSync(file, "utf8"));
  } catch (error) {
    // The message of a JSON error can quote the file, so don't pass it on.
    const missing = (error as { code?: string }).code === "ENOENT";
    return { cards: [], problems: missing ? [] : ["the card file can't be read"] };
  }
  const problems: string[] = [];
  (Array.isArray(raw) ? raw : [raw]).forEach((data, i) => {
    const { card, problems: wrong } = checkCard(data);
    problems.push(...wrong.map((p) => `card ${i + 1}, ${p}`));
    if (!card || wrong.length) return;
    try {
      const { year = 0, until = "" } = data as { year?: number; until?: string };
      M.addSecretCard(card, { year, until });
    } catch {
      problems.push(`card ${i + 1}, its id is taken`);
    }
  });
  return { cards: M.listSecretCards(), problems };
}

export function checkCard(data: unknown): { card: M.Card | null; problems: string[] } {
  const problems: string[] = [];
  const { id, name, sections } = (data ?? {}) as { id?: unknown; name?: unknown; sections?: unknown };
  if (typeof id !== "string" || !/^[a-z0-9-]{1,30}$/.test(id)) problems.push("id: small letters, digits and dashes only");
  if (typeof name !== "string" || !name || name.length > 40) problems.push("name: 1 to 40 letters");
  const { year, until } = (data ?? {}) as { year?: unknown; until?: unknown };
  if (year !== undefined && !(Number.isInteger(year) && (year as number) > 1900 && (year as number) < 3000)) problems.push("year: four digits");
  if (until !== undefined && !(typeof until === "string" && /^\d{4}-\d\d-\d\d$/.test(until) && !Number.isNaN(Date.parse(until)))) problems.push("until: a date like 2031-04-01");
  if (!Array.isArray(sections) || !sections.length) return { card: null, problems: [...problems, "no sections"] };
  const built: M.CardData["sections"] = sections.map((s: unknown, i) => {
    const section = (s ?? {}) as { name?: unknown; hands?: unknown };
    const at = `section ${i + 1}`;
    if (typeof section.name !== "string" || !section.name || section.name.length > 40) problems.push(`${at}: its name is missing`);
    if (!Array.isArray(section.hands) || !section.hands.length) problems.push(`${at}: no lines`);
    const hands = (Array.isArray(section.hands) ? section.hands : []).map((h: unknown, k): M.HandLine => {
      const line = (h ?? {}) as { groups?: unknown; x?: unknown; points?: unknown; numbers?: unknown };
      const where = `${at}, line ${k + 1}`;
      const texts = (Array.isArray(line.groups) ? line.groups : [line.groups]) as unknown[];
      const numbers = Array.isArray(line.numbers) ? line.numbers.filter((x): x is number => Number.isInteger(x)) : undefined;
      if (line.x !== "X" && line.x !== "C") problems.push(`${where}: X or C is missing`);
      if (typeof line.points !== "number" || !Number.isInteger(line.points) || line.points < 5 || line.points > 200) problems.push(`${where}: points`);
      const good = texts.length > 0 && texts.every((text, v) => {
        const which = texts.length > 1 ? `${where}, version ${v + 1}` : where;
        try {
          const groups = M.parseGroups(String(text));
          const tiles = groups.reduce((n, g) => n + g.count, 0);
          if (tiles !== 14) problems.push(`${which}: ${tiles} tiles, not 14`);
          else if (!M.expand("", [groups], numbers).length) problems.push(`${which}: can't be made from one set`);
          else return true;
        } catch {
          problems.push(`${which}: not written the right way`);
        }
        return false;
      });
      // Only the place identifies a line outside the server. No name, no tip, no note.
      return { id: `${i + 1}-${k + 1}`, name: "", groups: good ? (texts as string[]) : "4:F 4:1a 4:2a 2:3a", ...(numbers ? { numbers } : {}), concealed: line.x === "C", points: Number(line.points), note: "", tip: "" };
    });
    return { id: `s${i + 1}`, name: String(section.name), about: "", hands };
  });
  if (problems.length) return { card: null, problems };
  return { card: M.buildCard({ id: id as string, name: name as string, about: "", sections: built }, true), problems };
}
