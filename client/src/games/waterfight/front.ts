/** Who stands where on the screens before the fight, and the fighters showing off their moves. */
import { FIGHTER_IDS } from "@backbone/shared/games/waterfight/constants";
import { ART, cardUrls, eventUrls, lettering, loadFonts, picture, poseUrls, preload, shopScene, wordUrls } from "./art.js";
import { burst, clamp, CYAN, easeBack, easeOut, INK, lerp, ORANGE, path, PINK, PURPLE, rng, splat, WATER, YELLOW } from "./ink.js";
import { block, brush, fly, heal, hit, relax, throwAt, weather, windup } from "./moves.js";
import { play } from "./sfx.js";
import type { Actor, Stage } from "./stage.js";

export const HERO = "hero";

/** Everything the front screens need, and then the rest of the game's pictures. */
export async function loadFront(progress: (u: number) => void): Promise<void> {
  await loadFonts();
  await preload([`${ART}/arena.webp`, ...FIGHTER_IDS.map((f) => poseUrls(f).find((u) => u.endsWith("_ready.webp"))!), lettering("logo_stacked")], progress);
  void preload([...FIGHTER_IDS.flatMap(poseUrls), ...cardUrls(), ...wordUrls(), shopScene()], undefined, 60000).then(() => preload(eventUrls(), undefined, 60000));
}

const ORDER = ["guardian", "striker", "tycoon", "speedster", "trickster", "survivor"];
/** The whole gang, for the title and menu. */
export function gang(s: Stage, menu: boolean, glide = 0): void {
  const { W, H, tall } = s;
  s.dock = 0;
  s.gloomTo = 0;
  s.loop = true;
  const spots: [number, number, number, 1 | -1][] = tall
    ? [[0.2, 0.79, 560, 1], [0.44, 0.9, 760, 1], [0.86, 0.79, 560, -1], [0.72, 0.85, 640, -1], [0.33, 0.69, 440, 1], [0.6, 0.69, 440, -1]]
    : menu
      ? [[0.08, 0.99, 500, 1], [0.25, 1.16, 740, 1], [0.55, 0.92, 440, -1], [0.43, 1.05, 580, -1], [0.16, 0.86, 380, 1], [0.35, 0.86, 380, -1]]
      : [[0.23, 1.02, 520, 1], [0.4, 1.22, 700, 1], [0.78, 1.02, 520, -1], [0.61, 1.16, 620, -1], [0.1, 0.92, 450, 1], [0.9, 0.92, 450, -1]];
  s.cast(ORDER.map((fighter, i) => {
    const [x, y, h, face] = spots[i]!;
    return { id: `gang${i}`, fighter, x: W * x, y: H * (tall && menu ? y - 0.17 : y), h: h * (tall && menu ? 0.86 : 1), face, pose: "ready", glow: "", shadow: false, cloud: false };
  }), glide);
}

/** The logo, printed with the arena. A painted logo takes over as soon as there is one. */
export function logo(s: Stage, small: () => boolean): void {
  const t0 = s.now;
  s.lasting("screen", (g) => {
    const t = s.now - t0;
    const k = easeBack(t / 0.35);
    const { W, H, tall } = s;
    const m = small();
    const size = (tall ? 178 : Math.min(172, W * 0.12)) * (m && !tall ? 0.6 : 1);
    const x = m && !tall ? W * 0.29 : W / 2;
    const y = tall ? H * 0.17 : H * (m ? 0.185 : 0.245);
    const q = rng(s.seed(8));
    g.translate(x + (q() - 0.5) * 3, y + (q() - 0.5) * 3);
    g.scale(lerp(2.2, 1, clamp(k)), lerp(2.2, 1, clamp(k)));
    g.rotate(-0.06);
    const url = lettering("logo_stacked");
    const img = url ? picture(url) : undefined;
    if (img) {
      // Past the title there can be a Back button in the corner, so the logo hangs a little lower and smaller.
      const w = tall ? Math.min(size * 4.1, W * (m ? 0.74 : 0.86)) : ((m ? 0.31 : 0.42) * H * img.width) / img.height;
      if (tall && m) g.translate(0, Math.max(0, (68 / innerHeight) * H + (w * img.height) / img.width / 2 - y));
      g.drawImage(img, -w / 2, (-w * img.height) / img.width / 2, w, (w * img.height) / img.width);
      return;
    }
    const f = Math.floor(s.frame / 4);
    burst(g, size * 0.1, size * 0.05, size * 1.55, 15, 5 + (f % 3), PURPLE, 14, 0.62);
    splat(g, -size * 0.2, size * 0.2, size * 1.42, 60 + (f % 3), CYAN, 12);
    splat(g, -size * 0.2, size * 0.2, size * 1.1, 80 + (f % 3), WATER, 0);
    g.save();
    path(g, [[-size * 2, size * 0.98], [size * 2.05, size * 0.72], [size * 1.9, size * 0.92], [-size * 1.8, size * 1.2]]);
    g.fillStyle = PINK;
    g.strokeStyle = INK;
    g.lineWidth = 12;
    g.lineJoin = "round";
    g.stroke();
    g.fill();
    g.restore();
    brush(g, "WATER", -size * 0.24, -size * 0.36, size, "#fff", "#1f8fff");
    brush(g, "FIGHT!", size * 0.2, size * 0.5, size * 1.18, YELLOW, ORANGE);
  }, () => s.now - t0 < 0.4);
}

// ---- showing off ------------------------------------------------------------------

/** One fighter fills the screen, with somebody to try the move on. */
export function heroShot(s: Stage, fighter: string, from: 0 | 1 | -1, taken: boolean): [Actor, Actor] {
  const { W, H, tall } = s;
  s.clear();
  s.dock = 0;
  s.loop = true;
  s.gloomTo = taken ? 0.7 : 0;
  const foe = fighter === "guardian" || fighter === "survivor" ? "striker" : "guardian";
  const x = tall ? W * 0.36 : Math.min(W * 0.2, 400);
  s.cast([
    { id: HERO + fighter, fighter, x, y: tall ? H * 0.68 : H + 40, h: tall ? Math.min(900, H * 0.52) : 860, face: 1, shadow: taken, stand: 0 },
    { id: "foe", fighter: foe, x: tall ? W * 0.85 : W * 0.47, y: tall ? H * 0.5 : H * 0.73, h: tall ? 340 : 340, face: -1, pose: "ready", shadow: false, stand: tall ? H * 0.635 : 0 },
  ]);
  const [a, b] = s.actors as [Actor, Actor];
  if (from) {
    // They burst in from the side they were swiped from, colors trailing.
    s.perform(a, 0.5, (t) => {
      const k = easeOut(t / 0.34);
      return { pose: k < 0.9 ? "dodge_smear" : "ready", dx: from * a.face * W * 0.75 * (1 - k), sx: 1.35 - 0.35 * k, lean: -70 * (1 - k) * from };
    });
    void s.effect(0.34, "back", (g, _t, k) => {
      const q = rng(s.seed(4));
      for (let i = 0; i < 16; i++) {
        const y = a.y - a.h * (0.04 + q() * 0.9);
        const l = W * (0.3 + q() * 0.5);
        const w = 5 + q() * 20;
        const px = a.x + from * W * 0.75 * (1 - easeOut(k));
        path(g, [[px, y - w], [px + from * l, y], [px, y + w]]);
        g.fillStyle = [PINK, ORANGE, CYAN, INK, YELLOW][i % 5]!;
        g.fill();
      }
    });
    s.jolt(9, 8);
  }
  return [a, b];
}

/** The fighter's signature move, over and over, until the stage is cleared for the next one. */
export async function demo(s: Stage, a: Actor, b: Actor): Promise<void> {
  const steal = async (from: Actor, to: Actor): Promise<void> => {
    s.perform(to, 0.8, () => ({ pose: "throw", dx: 14 }));
    s.perform(from, 0.8, (t) => ({ pose: "ready", lean: -20 * Math.cos(t * 26) }));
    play("swipe");
    await fly(s, s.chest(from), s.chest(to), 1, 130);
  };
  await s.wait(1.1);
  for (;;) {
    switch (a.fighter) {
      case "striker": {
        const f = await throwAt(s, a, b, "giant");
        play("throw");
        await hit(s, b, f, 2);
        break;
      }
      case "guardian": {
        const f = await throwAt(s, b, a, "basic");
        await block(s, a, f, "wall");
        break;
      }
      case "trickster":
        windup(s, a);
        await s.wait(0.35);
        await steal(b, a);
        break;
      case "speedster":
        await fly(s, [a.x, -100], s.chest(a), 1, 130);
        for (let i = 0; i < 2; i++) {
          const f = await throwAt(s, a, b, "basic");
          await hit(s, b, f, 1);
        }
        break;
      case "survivor": {
        const f = await throwAt(s, b, a, "basic");
        await hit(s, a, f, 1);
        await s.wait(0.3);
        await heal(s, a);
        break;
      }
      default:
        relax(a);
        s.perform(a, 0.9, () => ({ pose: "special", dx: 10 }));
        await fly(s, [s.W * (s.tall ? 0.8 : 0.55), s.H * 0.3], s.chest(a), 1, 190);
    }
    s.home(0.5);
    await s.wait(1.5);
  }
}

/** What each mode feels like, acted out. */
export async function modeShow(s: Stage, mode: string): Promise<void> {
  const { W, H, tall } = s;
  s.clear();
  s.dock = 0;
  s.loop = true;
  s.gloomTo = mode === "chaos" ? 0.75 : 0;
  const who = { quick: ["striker", "speedster"], normal: ["striker", "guardian", "survivor"], chaos: ["trickster", "striker", "tycoon", "speedster"] }[mode] ?? ["striker", "guardian"];
  const y = tall ? H * 0.6 : H * 0.88;
  const h = tall ? 470 : 500;
  const xs = tall ? (who.length === 2 ? [0.25, 0.75] : who.length === 3 ? [0.2, 0.8, 0.5] : [0.14, 0.62, 0.38, 0.86]) : who.length === 2 ? [0.17, 0.83] : who.length === 3 ? [0.13, 0.86, 0.28] : [0.1, 0.77, 0.25, 0.91];
  s.cast(who.map((fighter, i) => ({ id: mode + i, fighter, x: W * xs[i]!, y: y - (i % 2) * 40, h: h * (i === 0 ? 1.12 : 1), face: xs[i]! < 0.5 ? 1 as const : -1 as const, pose: "ready" as const, glow: "", shadow: false, cloud: mode === "chaos" && i === 2 })));
  const list = [...s.actors];
  await s.wait(0.8);
  for (let n = 0; ; n++) {
    const a = list[n % list.length]!;
    const b = list[(n + 1) % list.length]!;
    if (mode === "chaos" && n % 3 === 1) {
      await weather(s, n % 2 ? "lightning" : "tidalwave", list, [b]);
    } else if (mode === "normal" && n % 3 === 2) await block(s, b, await throwAt(s, a, b, "basic"), "umbrella");
    else await hit(s, b, await throwAt(s, a, b, "basic"), 1);
    s.home(0.4);
    await s.wait(mode === "quick" ? 0.25 : 0.8);
  }
}
