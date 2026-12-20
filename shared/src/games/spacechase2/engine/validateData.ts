/**
 * Static data checks for Space Chase (v2): the card table, the classic board,
 * ships / colors / abilities. Returns a list of problems (empty = valid).
 */
import {
  SC2_ABILITIES,
  SC2_ABILITY_INFO,
  SC2_CARD_INFO,
  SC2_CARD_KEYS,
  SC2_CARD_TARGET_SPACES,
  SC2_CLASSIC_BOARD,
  SC2_COLOR_SCHEMES,
  SC2_SEND_OR_GO_DESTINATION,
  SC2_SETTINGS,
  SC2_SHIP_DESIGNS,
} from "../constants.js";
import { validateBoard } from "./board.js";
import { buildDeck } from "./engine.js";

export function validateSpaceChase2Data(): string[] {
  const errs: string[] = [];
  const ids = SC2_CARD_KEYS.map((k) => SC2_CARD_INFO[k].id).sort((a, b) => a - b);
  if (ids.length !== 41) errs.push(`expected 41 cards, got ${ids.length}`);
  ids.forEach((id, i) => {
    if (id !== i + 1) errs.push(`card ids must be 1..41 (found ${id} at ${i})`);
  });
  for (const k of SC2_CARD_KEYS) {
    const c = SC2_CARD_INFO[k];
    if (!c.name || !c.text) errs.push(`card ${k} missing name/text`);
    const want = k === "six_seven" ? 2 : 1;
    if (c.copies !== want) errs.push(`card ${k} should have ${want} copies`);
  }
  if (buildDeck().length !== 42) errs.push("full deck should be 42 cards");
  const targets = new Set(SC2_CARD_TARGET_SPACES);
  for (const d of Object.values(SC2_SEND_OR_GO_DESTINATION)) if (!targets.has(d!)) errs.push(`destination ${d} not a target space`);
  for (const d of [6, 7, 20, 80, 67]) if (!targets.has(d)) errs.push(`card target ${d} missing`);
  errs.push(...validateBoard(SC2_CLASSIC_BOARD).map((e) => `classic board: ${e}`));
  if (SC2_SHIP_DESIGNS.length !== 9) errs.push("expected 9 ship designs");
  if (SC2_COLOR_SCHEMES.length !== 13) errs.push("expected 13 color schemes");
  if (SC2_ABILITIES.length !== 6) errs.push("expected 6 abilities");
  for (const a of SC2_ABILITIES) if (!SC2_ABILITY_INFO[a].desc) errs.push(`ability ${a} missing desc`);
  const keys = new Set(SC2_SETTINGS.map((s) => s.key));
  if (keys.size !== SC2_SETTINGS.length) errs.push("duplicate setting key");
  return errs;
}
