/**
 * Whitelist sanitizers for Space Chase client messages. We never trust the
 * client object: we read named fields, check each against its allowed set and
 * build a fresh value (or return null). The engine then checks LEGALITY; this
 * layer only guarantees a well-typed value.
 *
 * Every engine Action type must be listed in parseAction, or the message is
 * silently dropped over the wire (bots bypass this, so the room tests cover
 * each type with a real client).
 */
import {
  SC2_ABILITIES,
  SC2_COLOR_SCHEMES,
  SC2_SETTINGS,
  SC2_SHIP_DESIGNS,
  type SC2Settings,
  SpaceChase2Engine as SC2,
} from "@backbone/shared";

type Action = SC2.Action;

/** Every action type the wire accepts (kept in step with the engine's Action union). */
export const ACTION_TYPES = [
  "ROLLOFF",
  "ROLL",
  "DRAW",
  "ABILITY",
  "CHOOSE_PLAYER",
  "CHOOSE_PLAYERS",
  "CHOOSE_OPTION",
  "REORDER",
  "SHIELD",
] as const satisfies readonly SC2.ActionType[];

const FREE_ABILITIES = ["tractor_beam", "warp_swap", "emp_blast"] as const;
const OPTIONS = ["6", "7", "spread", "focus"] as const;

function isObj(x: unknown): x is Record<string, unknown> {
  return typeof x === "object" && x !== null && !Array.isArray(x);
}
function inSet<T extends readonly string[]>(set: T, x: unknown): x is T[number] {
  return typeof x === "string" && (set as readonly string[]).includes(x);
}
/** Engine player ids are short ("p0".."p5"); anything else can't be a target. */
function isPlayerId(x: unknown): x is string {
  return typeof x === "string" && /^p[0-9]$/.test(x);
}

/** Rebuild a clean engine Action for `playerId` from an untrusted payload (null = reject). */
export function parseAction(payload: unknown, playerId: string): Action | null {
  if (!isObj(payload)) return null;
  switch (payload.type) {
    case "ROLLOFF":
      return { type: "ROLLOFF", playerId };
    case "ROLL":
      return payload.afterburner === true ? { type: "ROLL", playerId, afterburner: true } : { type: "ROLL", playerId };
    case "DRAW":
      return { type: "DRAW", playerId };
    case "ABILITY": {
      if (!inSet(FREE_ABILITIES, payload.ability)) return null;
      if (payload.ability === "emp_blast") return { type: "ABILITY", playerId, ability: "emp_blast" };
      if (!isPlayerId(payload.targetId)) return null;
      return { type: "ABILITY", playerId, ability: payload.ability, targetId: payload.targetId };
    }
    case "CHOOSE_PLAYER":
      return isPlayerId(payload.targetId) ? { type: "CHOOSE_PLAYER", playerId, targetId: payload.targetId } : null;
    case "CHOOSE_PLAYERS": {
      const t = payload.targetIds;
      if (!Array.isArray(t) || t.length < 1 || t.length > 6 || !t.every(isPlayerId)) return null;
      if (new Set(t).size !== t.length) return null;
      return { type: "CHOOSE_PLAYERS", playerId, targetIds: [...t] };
    }
    case "CHOOSE_OPTION":
      return inSet(OPTIONS, payload.option) ? { type: "CHOOSE_OPTION", playerId, option: payload.option } : null;
    case "REORDER": {
      const o = payload.order;
      if (!Array.isArray(o) || o.length < 1 || o.length > 5) return null;
      if (!o.every((i) => Number.isInteger(i) && i >= 0 && i < o.length)) return null;
      if (new Set(o).size !== o.length) return null;
      return { type: "REORDER", playerId, order: (o as number[]).slice() };
    }
    case "SHIELD":
      return payload.answer === "block" || payload.answer === "keep" ? { type: "SHIELD", playerId, answer: payload.answer } : null;
    default:
      return null;
  }
}

export interface ParsedPick {
  sessionId?: string;
  shipDesign?: string;
  colorScheme?: string;
  /** "" = no ability. */
  ability?: string;
  botLevel?: "easy" | "sneaky";
  ready?: boolean;
}

/** Rebuild a lobby pick (each field optional; unknown values are dropped, not guessed). */
export function parsePick(payload: unknown): ParsedPick | null {
  if (!isObj(payload)) return null;
  const out: ParsedPick = {};
  if (typeof payload.sessionId === "string" && payload.sessionId.length <= 64) out.sessionId = payload.sessionId;
  if (inSet(SC2_SHIP_DESIGNS, payload.shipDesign)) out.shipDesign = payload.shipDesign;
  if (inSet(SC2_COLOR_SCHEMES, payload.colorScheme)) out.colorScheme = payload.colorScheme;
  if (inSet(SC2_ABILITIES, payload.ability)) out.ability = payload.ability;
  if (payload.botLevel === "easy" || payload.botLevel === "sneaky") out.botLevel = payload.botLevel;
  if (typeof payload.ready === "boolean") out.ready = payload.ready;
  return out;
}

export type ParsedConfig = { [K in keyof SC2Settings]: { key: K; value: SC2Settings[K] } }[keyof SC2Settings];

/** Rebuild a host settings change, checked against the SC2_SETTINGS descriptor table. */
export function parseConfig(payload: unknown): ParsedConfig | null {
  if (!isObj(payload) || typeof payload.key !== "string") return null;
  const setting = SC2_SETTINGS.find((s) => s.key === payload.key);
  if (!setting) return null;
  const v = payload.value;
  switch (setting.kind) {
    case "number": {
      if (typeof v !== "number" || !Number.isFinite(v)) return null;
      const stepped = Math.round((v - setting.min) / setting.step) * setting.step + setting.min;
      const value = Math.min(setting.max, Math.max(setting.min, stepped));
      return { key: setting.key, value } as ParsedConfig;
    }
    case "choice": {
      const opt = setting.options.find((o) => o.value === v);
      return opt ? ({ key: setting.key, value: opt.value } as ParsedConfig) : null;
    }
    case "bool":
      return typeof v === "boolean" ? ({ key: setting.key, value: v } as ParsedConfig) : null;
    case "cardList": {
      if (!Array.isArray(v) || v.length > 41) return null;
      const ids = [...new Set(v.filter((x): x is number => Number.isInteger(x) && x >= 1 && x <= 41))].sort((a, b) => a - b);
      return { key: setting.key, value: ids } as ParsedConfig;
    }
  }
}
