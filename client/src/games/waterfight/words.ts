/** Names and descriptions as players read them, without the emoji the shared tables carry. */
import {
  CARD_INFO, EVENT_DESCRIPTIONS, EVENT_NAMES, type FighterInfo, FIGHTERS,
} from "@backbone/shared/games/waterfight/constants";

export const cardName = (kind: string): string => CARD_INFO[kind as keyof typeof CARD_INFO]?.label.split(" ").slice(1).join(" ") || kind;
export const cardDesc = (kind: string): string => CARD_INFO[kind as keyof typeof CARD_INFO]?.desc ?? "";
export const fighterInfo = (id: string): FighterInfo | undefined => (FIGHTERS as Record<string, FighterInfo>)[id];

/** The name and effect of any public card, event or fighter's move. */
export function explain(kind: string): { name: string; desc: string } | undefined {
  const f = fighterInfo(kind);
  if (f) return { name: f.move, desc: f.desc };
  const ev = kind as keyof typeof EVENT_NAMES;
  if (EVENT_NAMES[ev]) return { name: EVENT_NAMES[ev], desc: EVENT_DESCRIPTIONS[ev] };
  return CARD_INFO[kind as keyof typeof CARD_INFO] ? { name: cardName(kind), desc: cardDesc(kind) } : undefined;
}
/** Two "Sam"s in a room, or a name too long for its tag. */
export const short = (name: string, max = 10): string => (name.length > max ? `${name.slice(0, max - 1)}…` : name);
