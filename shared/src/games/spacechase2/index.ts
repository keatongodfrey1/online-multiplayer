/**
 * Space Chase (v2, internal id "spacechase2") - shared package. Constants are
 * exported flat; the pure rules engine is namespaced under SpaceChase2Engine.
 * Not wired into shared/src/index.ts or the server yet (phase 1: engine only).
 */
export * from "./constants.js";
export * as SpaceChase2Engine from "./engine/index.js";
