/** How the table's settings are said. */
import { type MahjonggClock, type MahjonggConfig, MahjonggEngine as M, type MahjonggLevel } from "@backbone/shared";

export const LEVEL_WORDS: Record<MahjonggLevel, [string, string]> = {
  easy: ["Gently", "plays gently"],
  medium: ["Steadily", "plays steadily"],
  hard: ["Sharply", "plays sharply"],
};

const CLOCK_WORDS: Record<MahjonggClock, string> = { none: "no clock", relaxed: "a relaxed clock", quick: "a quick clock" };

/** "Players needed: Ann, Ben" from the framework's line about a staged save. */
export const neededFrom = (line: string): string[] => (line.split("Players needed: ")[1] ?? "").split(", ").filter(Boolean);
/** "The First Light Card, a learning table, one hand, no clock" */
export function tableLine(c: Pick<MahjonggConfig, "cardId" | "safetyNet" | "hands" | "clock">, secretName = "Your own card"): string {
  return `${M.findCard(c.cardId)?.name ?? secretName}, ${c.safetyNet ? "learning table" : "official rules"}, ${c.hands === 1 ? "one hand" : `${M.NUMBER_WORDS[c.hands] ?? "sixteen"} hands`}, ${CLOCK_WORDS[c.clock]}`;
}
