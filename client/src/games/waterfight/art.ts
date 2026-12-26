/** Which pictures exist, and loading them. A missing picture never breaks a screen. */
import { MANIFEST, type PoseArt } from "./artManifest.js";

export const ART = "/games/waterfight";

export type Pose = "ready" | "windup" | "throw" | "recoil" | "special" | "dodge" | "dodge_smear" | "hit" | "soaked" | "win" | "portrait";

/** What to use, in order, when a fighter has no drawing of a pose. Always ends at "ready". */
const INSTEAD: Record<Pose, readonly string[]> = {
  ready: [],
  windup: [],
  throw: ["fire"],
  recoil: ["fire", "throw"],
  special: ["fire", "throw", "windup"],
  dodge: [],
  dodge_smear: ["dodge"],
  hit: [],
  soaked: ["hit"],
  win: [],
  portrait: [],
};

export interface Drawing extends PoseArt {
  /** The fighter really has a drawing for this pose (otherwise the stage bends the ready one). */
  exact: boolean;
  url: string;
}

export function drawing(fighter: string, pose: Pose): Drawing {
  const who = MANIFEST.fighters[fighter] ? fighter : "striker";
  const { poses } = MANIFEST.fighters[who]!;
  const have = [pose, ...INSTEAD[pose], "ready"].find((p) => poses[p])!;
  return { ...poses[have]!, exact: have !== "ready" || pose === "ready", url: `${ART}/fighters/${who}_${have}.webp` };
}

/** The painted lettering for a word, or "" when it hasn't been made yet. */
export const lettering = (name: string): string => (MANIFEST.letters[name] ? `${ART}/letters/${name}.webp` : "");
export const letteringSize = (name: string): [number, number] => (MANIFEST.letters[name] as [number, number] | undefined) ?? [1000, 500];

/** A painted card, event, heart, coin or cloud, or "" when it hasn't been made yet. */
export const painting = (name: string): string => {
  const file = FILES.get(plain(name));
  return file ? `${ART}/pictures/${file}.webp` : "";
};
/** Events fill a wide panel, so iPads and computers get the bigger copy. */
export const eventPainting = (name: string): string => {
  const url = painting(name);
  return Math.min(innerWidth, innerHeight) >= 600 ? url.replace("/pictures/", "/wide/") : url;
};
/** The shop behind the cards: the whole of it, or just the middle stall on a screen held upright. */
export const shopScene = (): string => `${ART}/${innerWidth > innerHeight ? "shop" : "shop_tall"}.webp`;
/** card_card_swap and card_cardswap are the same picture. */
const plain = (name: string): string => name.replace(/_/g, "");
const FILES = new Map(Object.keys(MANIFEST.pictures).map((name) => [plain(name), name]));
export const paintingUrls = (): string[] => Object.keys(MANIFEST.pictures).map(painting);
/** Everything but the events, and then the events: they're the biggest, and none of them can come up first. */
export const cardUrls = (): string[] => paintingUrls().filter((u) => !u.includes("/event_"));
export const eventUrls = (): string[] => Object.keys(MANIFEST.pictures).filter((n) => n.startsWith("event_")).map(eventPainting);

const images = new Map<string, HTMLImageElement>();
/** The picture if it has loaded; otherwise starts loading it and returns nothing for now. */
export function picture(url: string): HTMLImageElement | undefined {
  let img = images.get(url);
  if (!img) {
    img = new Image();
    img.decoding = "async";
    img.src = url;
    images.set(url, img);
  }
  return img.complete && img.naturalWidth > 0 ? img : undefined;
}

/** Load pictures, telling how far along it is. Slow or broken ones never hold up the game for long. */
export async function preload(urls: readonly string[], progress?: (u: number) => void, limitMs = 9000): Promise<void> {
  const list = [...new Set(urls.filter(Boolean))];
  let done = 0;
  const one = (url: string) =>
    new Promise<void>((ok) => {
      const finish = () => {
        progress?.(++done / list.length);
        ok();
      };
      if (picture(url)) return finish();
      const img = images.get(url)!;
      if (img.complete) return finish();
      img.addEventListener("load", finish, { once: true });
      img.addEventListener("error", finish, { once: true });
    });
  await Promise.race([Promise.all(list.map(one)), new Promise((r) => setTimeout(r, limitMs))]);
}

export const poseUrls = (fighter: string): string[] => {
  const who = MANIFEST.fighters[fighter] ? fighter : "striker";
  return Object.keys(MANIFEST.fighters[who]!.poses).map((p) => `${ART}/fighters/${who}_${p}.webp`);
};
export const wordUrls = (): string[] => Object.keys(MANIFEST.letters).filter((n) => /^(word|move)_/.test(n)).map(lettering);

export async function loadFonts(): Promise<void> {
  await Promise.race([
    Promise.all([document.fonts.load('40px "WF Brush"'), document.fonts.load('italic 700 20px "WF Read"')]).catch(() => undefined),
    new Promise((r) => setTimeout(r, 4000)),
  ]);
}
