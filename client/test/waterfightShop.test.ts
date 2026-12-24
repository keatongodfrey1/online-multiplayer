/**
 * The shop has to fit on every screen: closing it, paying and buying must always be in reach.
 * This draws the real shop with the real styles in Chrome, with the fullest hand and the longest words.
 */
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { promisify } from "node:util";
import { CARD_INFO, COIN_VALUES } from "@backbone/shared/games/waterfight/constants";
import { type ShopPage, shopHtml } from "../src/games/waterfight/shop.js";
import { cardDesc } from "../src/games/waterfight/words.js";

const CHROME = [process.env.CHROME_BIN, "/opt/pw-browsers/chromium", "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser",
  "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"].find((p) => p && existsSync(p));
/** Width, height, then the notch and home bar: top, right, bottom, left. */
const SCREENS = [
  [320, 568], [360, 640], [375, 667], [390, 664], [390, 844], [390, 844, 47, 0, 34, 0], [430, 932],
  [568, 320], [667, 375], [664, 390], [844, 390], [844, 390, 0, 47, 21, 47], [932, 430],
  [744, 1133], [768, 1024], [820, 1180], [1024, 768], [1133, 744], [1180, 820], [1440, 900],
];

/** Two cards from every stall, the longest descriptions first, and a full hand with a pile of everything worth coins. */
function pages(): Record<string, ShopPage> {
  const kinds = Object.keys(CARD_INFO) as (keyof typeof CARD_INFO)[];
  const longest = (stack: string): string[] => kinds.filter((k) => CARD_INFO[k].stack === stack).sort((a, b) => cardDesc(b).length - cardDesc(a).length).slice(0, 2);
  const shelf = ["defense", "mischief", "attack"].flatMap(longest).map((kind, i) => ({ id: 100 + i, kind }));
  const hand = ["balloon", "balloon", "balloon", "treasure", "treasure", "treasure", "wild", "wild"].map((kind, i) => ({ id: i + 1, kind }));
  assert.equal(shelf.length, 6);
  assert.equal(new Set(hand.map((c) => c.kind)).size, Object.keys(COIN_VALUES).length, "a pile of everything worth coins");
  const look = [...shelf].sort((a, b) => cardDesc(b.kind).length - cardDesc(a.kind).length)[0]!.id;
  const base: ShopPage = { shelf, hand, cost: 5, fighter: "striker", open: true, vip: false, look: 0, buying: new Set(), selling: new Set(), status: "Cards cost 5 coins. You have 12 coins in your hand." };
  return {
    browsing: base,
    buying: { ...base, look, buying: new Set([look]), selling: new Set(hand.map((c) => c.id)) },
    short: { ...base, look, buying: new Set(shelf.map((c) => c.id)) },
    vip: { ...base, look, vip: true, open: false },
  };
}

/** Runs inside the page: everything that is cut off, covered or too small to tap. */
function measure(): string[] {
  const bad: string[] = [];
  for (const f of document.querySelectorAll("iframe")) {
    const d = f.contentDocument!;
    const [w, h] = [f.clientWidth, f.clientHeight];
    const [t = 0, r = 0, b = 0, l = 0] = f.dataset.edge!.split(",").map(Number);
    const all = [...d.querySelectorAll<HTMLElement>("button, header h2, header p, h3, .info")];
    const say = (e: HTMLElement, why: string): number => bad.push(`${f.title}: "${(e.getAttribute("aria-label") ?? e.textContent!).slice(0, 24)}" ${why}`);
    const box = (e: HTMLElement): DOMRect => (e.querySelector(".wf-face") ?? e).getBoundingClientRect();
    all.forEach((e, i) => {
      const a = box(e);
      if (a.left < l - 1 || a.top < t - 1 || a.right > w - r + 1 || a.bottom > h - b + 1) say(e, `is cut off (${[a.left, a.top, a.right, a.bottom].map(Math.round)})`);
      if (e.tagName === "BUTTON" && (a.width < 43.5 || a.height < 43.5)) say(e, `is too small to tap (${Math.round(a.width)}x${Math.round(a.height)})`);
      if (e.scrollWidth > e.clientWidth + 1 && !e.matches("button, h2, h3")) say(e, "has words cut off");
      for (const o of all.slice(i + 1)) {
        const c = box(o);
        if (a.left + 3 < c.right && c.left + 3 < a.right && a.top + 3 < c.bottom && c.top + 3 < a.bottom) say(e, `is covered by "${(o.getAttribute("aria-label") ?? o.textContent!).slice(0, 24)}"`);
      }
    });
  }
  return bad;
}

describe("water fight shop", () => {
  it("keeps every button on the screen, on every size of screen", async function () {
    this.timeout(60_000);
    if (!CHROME) {
      assert.ok(!process.env.CI, "this check needs Chrome");
      this.skip();
    }
    const dir = new URL("../src/games/waterfight/", import.meta.url).pathname;
    const pub = new URL("../public", import.meta.url).pathname;
    const css = readFileSync(`${dir}waterfight.css`, "utf8").replace(/url\("(\/games[^"]+woff2)"\)/g, (_, u: string) => `url("data:font/woff2;base64,${readFileSync(pub + u).toString("base64")}")`);
    const quote = (s: string): string => s.replace(/&/g, "&amp;").replace(/"/g, "&quot;");
    // The framework's escapeHtml borrows a page element; this stands in for it outside a browser.
    const g = globalThis as { document?: unknown };
    const before = g.document;
    g.document = { createElement: () => ({ textContent: "", get innerHTML(): string { return this.textContent.replace(/&/g, "&amp;").replace(/</g, "&lt;"); } }) };
    const made = Object.entries(pages()).map(([name, page]) => [name, shopHtml(page)] as const);
    g.document = before;
    const frames = SCREENS.flatMap(([w, h, ...edge]) => made.map(([name, html]) => {
      const inset = edge.length ? `<style>.wf{${["t", "r", "b", "l"].map((k, i) => `--edge-${k}:${Math.max(edge[i]!, 10)}px!important`).join(";")}}</style>` : "";
      const doc = `<!doctype html><script>document.head.append(parent.document.getElementById("css").cloneNode(true))</script>${inset}<div class="wf"><div class="wf-ui wf-fight"><div class="wf-dock live"><div class="wf-shop">${html.replace(/src="\//g, `src="file://${pub}/`)}</div></div></div></div>`;
      return `<iframe title="${w}x${h}${edge.length ? " with a notch" : ""} ${name}" data-edge="${edge}" style="border:0;width:${w}px;height:${h}px" srcdoc="${quote(doc)}"></iframe>`;
    }));
    const tmp = mkdtempSync(join(tmpdir(), "wf-shop-"));
    try {
      const file = join(tmp, "shop.html");
      // tsx may wrap functions in a helper called __name, which the page does not have.
      writeFileSync(file, `<!doctype html><meta charset="utf-8"><style id="css">${css}</style>${frames.join("")}<script>var __name=(f)=>f;onload=()=>{document.body.innerHTML+="";};</script>`
        .replace(`document.body.innerHTML+="";`, `const fonts=[...document.querySelectorAll("iframe")].map((f)=>f.contentDocument.fonts.ready);Promise.all(fonts).then(()=>{const r=(${measure})();const p=document.createElement("pre");p.id="result";p.textContent=JSON.stringify(r);document.body.append(p)});`));
      const args = ["--headless", "--no-sandbox", "--disable-gpu", "--disable-background-networking", "--disable-component-update", "--allow-file-access-from-files", "--virtual-time-budget=8000", "--window-size=1600,1200", `--user-data-dir=${join(tmp, "p")}`];
      if (process.env.SHOP_SHOT) writeFileSync(process.env.SHOP_SHOT, readFileSync(file));
      const { stdout } = await promisify(execFile)(CHROME, [...args, "--dump-dom", `file://${file}`], { maxBuffer: 1 << 27, timeout: 50_000 });
      const found = /<pre id="result">([^]*?)<\/pre>/.exec(stdout)?.[1];
      assert.ok(found, "the page was not measured");
      assert.deepEqual(JSON.parse(found.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&")), []);
    } finally {
      rmSync(tmp, { recursive: true, force: true });
    }
  });
});
