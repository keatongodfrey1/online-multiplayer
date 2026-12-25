/** Checks every card: a mistyped hand fails a test instead of spoiling a game. */
import { type Card, parseGroups, wayKey } from "./card.js";
import { CARDS } from "./cards.js";
import { copies } from "./tiles.js";

export function validateMahjonggData(cards: readonly Card[] = CARDS): string[] {
  const problems: string[] = [];
  const cardIds = new Set<string>();
  const hands = new Map<string, string>();
  for (const card of cards) {
    if (cardIds.has(card.id)) problems.push(`two cards called ${card.id}`);
    cardIds.add(card.id);
    const ids = new Set<string>();
    const names = new Set<string>();
    const ways = new Map<string, string>();
    for (const h of card.hands) {
      const at = `${card.id}/${h.id}`;
      if (ids.has(h.id) || names.has(h.name)) problems.push(`${at}: id or name used twice`);
      ids.add(h.id);
      names.add(h.name);
      if (h.notation.some((text) => parseGroups(text).reduce((n, g) => n + g.count, 0) !== 14)) problems.push(`${at}: not 14 tiles`);
      if (!h.ways.length) problems.push(`${at}: can't be made from the set`);
      if (h.noJokers && !h.concealed) problems.push(`${at}: only pairs and singles, so nothing can be exposed`);
      if (h.points < 25 || h.points % 5) problems.push(`${at}: ${h.points} points`);
      if (!h.tip) problems.push(`${at}: no tip`);
      // The same id on two cards must be the same hand.
      const text = `${h.notation.join("/")}|${h.concealed}|${h.points}|${h.name}`;
      if ((hands.get(h.id) ?? text) !== text) problems.push(`${at}: different on another card`);
      hands.set(h.id, text);
      for (const w of h.ways) {
        const key = wayKey(w.groups);
        const other = ways.get(key);
        if (other) problems.push(`${at}: the same tiles as ${other}`);
        ways.set(key, h.id);
        for (const g of w.groups) if (g.count < 3 && g.count > copies(g.tile)) problems.push(`${at}: too many real tiles`);
      }
    }
  }
  return problems;
}
