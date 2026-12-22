/**
 * Full-screen scenes for the big moments (shared/…/pacing.ts decides which and
 * how long, so the room waits for them too). Letterboxed like a film: the
 * painted scene, the real ships flying through it, the banner, and a caption.
 */
import type { SC2Cutscene } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import { type FxName, spriteHtml } from "./fx.js";

const DIR = "/games/spacechase2";

export type BannerName =
  | "black_hole" | "boom" | "deck_empty" | "deck_reshuffled" | "doubles" | "final_round" | "roll_again"
  | "ship_down" | "swapped" | "tie_roll_again" | "times_up" | "warp" | "who_goes_first" | "your_turn";

/** The words in each banner, for screen readers. */
const BANNER_ALT: Partial<Record<BannerName, string>> = { who_goes_first: "Who goes first?", tie_roll_again: "Tie! Roll again" };

export function bannerImg(name: BannerName, cls = ""): string {
  const alt = BANNER_ALT[name] ?? `${name.replace(/_/g, " ")}!`;
  return `<img class="sc2-bannerart ${cls}" src="${DIR}/banners/banner_${name}.webp" alt="${alt}" width="800" height="200">`;
}

const SCENES: Record<SC2Cutscene, { banner: BannerName; fx: { name: FxName; cls: string; loops: number }[] }> = {
  back_to_start: { banner: "boom", fx: [{ name: "fx_explosion_8f", cls: "mid", loops: 1 }] },
  black_hole: { banner: "black_hole", fx: [] },
  boost_tube: { banner: "warp", fx: [{ name: "fx_tube_slide_4f", cls: "ride", loops: 4 }] },
  emp_blast: { banner: "boom", fx: [{ name: "fx_emp_wave_8f", cls: "wave", loops: 2 }] },
  ship_down: { banner: "ship_down", fx: [{ name: "fx_smoke_6f", cls: "smoke", loops: 2 }, { name: "fx_sparks_4f", cls: "sparks", loops: 3 }] },
  teleport: { banner: "swapped", fx: [{ name: "fx_warp_flash_6f", cls: "gate-a", loops: 1 }, { name: "fx_warp_flash_6f", cls: "gate-b", loops: 1 }] },
};

export function cutsceneHtml(kind: SC2Cutscene, ships: string[], caption: string, ms: number): string {
  const s = SCENES[kind];
  const tall = window.innerWidth < window.innerHeight;
  // An EMP is a blast, but nobody goes BOOM: the painted ring says it.
  const banner = kind === "emp_blast" ? "" : bannerImg(s.banner);
  return `<div class="sc2-letterbox" style="--ms:${ms}ms"><div class="sc2-cutscene ${kind} ${tall ? "tall" : "wide"}">
      <img class="sc2-scenebg" src="${sceneUrl(kind, tall)}" alt="">
      ${ships.map((svg, i) => `<svg viewBox="-40 -40 80 80" class="sc2-sceneship ${i ? "b" : "a"}" aria-hidden="true">${svg}</svg>`).join("")}
      ${s.fx.map((f) => spriteHtml(f.name, { ms: ms / f.loops, loop: f.loops > 1, cls: `sc2-scenefx ${f.cls}` })).join("")}
      ${banner}
    </div><p class="sc2-caption" aria-hidden="true">${escapeHtml(caption)}</p></div>`;
}

export function sceneUrl(kind: SC2Cutscene, tall: boolean): string {
  return `${DIR}/screens/cutscene_${kind}${tall ? "_portrait" : ""}.webp`;
}

/** Fetch the scenes and banners quietly after the board is up, so none pops in late. */
export function preloadScenes(): void {
  const tall = window.innerWidth < window.innerHeight;
  const urls = [
    ...(["your_turn", "doubles", "roll_again", "boom", "black_hole", "warp", "swapped", "ship_down"] as BannerName[]).map((b) => `${DIR}/banners/banner_${b}.webp`),
    ...(Object.keys(SCENES) as SC2Cutscene[]).map((k) => sceneUrl(k, tall)),
  ];
  for (const u of urls) {
    const img = new Image();
    img.fetchPriority = "low";
    img.src = u;
  }
}
