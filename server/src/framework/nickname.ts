/**
 * Nickname clean-up. Players are told apart by name, so a name must be visible
 * and must not look identical to another by hiding invisible characters in it.
 */

/** Characters that draw nothing: controls, format marks, blank fillers. */
const INVISIBLE = /[\p{Cc}\p{Cf}\u115F\u1160\u2800\u3164\uFFA0]/gu;
/** Joins emoji into one picture (a family, a pirate flag). Fine there, hidden anywhere else. */
const STRAY_JOINER =
  /(?<![\p{Extended_Pictographic}\p{Emoji_Modifier}\uFE0F])\u200D|\u200D(?!\p{Extended_Pictographic})/gu;

/** The name to show, with nothing hidden in it. "" when there is nothing to see. */
export function cleanNickname(raw: string): string {
  return raw
    .replace(INVISIBLE, (ch) => (ch === "\u200D" ? ch : ""))
    .replace(STRAY_JOINER, "")
    .replace(/\s+/gu, " ")
    .trim();
}

/** Two names with the same key would look the same to other players. */
export function nicknameKey(name: string): string {
  return cleanNickname(name).normalize("NFKC").toLowerCase();
}
