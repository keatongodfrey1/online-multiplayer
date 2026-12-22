/**
 * Water Fight view — renders the synced schema and sends raw engine Move /
 * Resolution JSON. The server validates everything; the option-gating mirrored
 * here only exists to show the right buttons. The engine is never on the client,
 * so the view reads only the public projection + this seat's own @view() hand.
 */
import type { Room } from "@colyseus/sdk";
import {
  type BaseState,
  CARD_INFO,
  COIN_VALUES,
  EVENT_LABELS,
  FIGHTER_IDS,
  fighterUses,
  FIGHTERS,
  type FighterInfo,
  usesLabel,
  LobbyMsg,
  Phase,
  WaterFightMsg,
  WF_MODE_IDS,
  WF_MODES,
  type WaterFightPlayer,
  type WaterFightSeat,
  type WaterFightState,
} from "@backbone/shared";
import type { GameView, GameViewContext, LobbySettingsContext } from "../../framework/GameView.js";
import { escapeAttr, escapeHtml } from "../../framework/dom.js";
import { flashToast, isMuted, setMuted, turnChime } from "../../framework/turnAlert.js";
import { hookSaveData, renderSaveSlots } from "../../framework/saveSlots.js";
import {
  cardDesc,
  cardEmoji,
  cardName,
  flourishContent,
  FLOURISH_QUEUE_MAX,
  FLOURISH_TOTAL_MS,
  flourishTone,
  pickFlourish,
} from "./flourish.js";
import {
  type AttackBase,
  type AttackExtra,
  attackBases,
  attackChoices,
  attackExtras,
  coinsOf,
  coinValue,
  stalls,
  suggestSale,
  supportsIn,
  TARGETED_SUPPORTS,
} from "./turn.js";

const WF_SAVES_KEY = "waterfight-saves";
/** How long the HIT/MISS splash reveal stays on screen. */
const SPLASH_REVEAL_MS = 2600;
/** More new events than this in one sync = a reconnect catch-up → snap (no toast-storm). */
const EVENT_BURST_SKIP = 10;
/** How long each queued toast shows before the next (flashToast is a singleton). */
const TOAST_MS = 1500;
/** Max pending toasts — bots act faster than TOAST_MS, so an unbounded queue would lag
 *  arbitrarily far behind real state; keep only the most recent few (older ones are stale). */
const TOAST_QUEUE_MAX = 3;
const wfTurnLabel = (blob: any): number => (blob?.engine?.turnCount ?? 0) + 1;

// Labels + one-line descriptions both come from the shared CARD_INFO table (single
// source of truth — the hand tiles, tap-to-review modal, and ❓ Help all read it).
const CARD_LABELS: Record<string, string> = Object.fromEntries(
  Object.entries(CARD_INFO).map(([k, v]) => [k, v.label]),
);
/** Which shop stack a card belongs to → drives the card-tile category color band. */
const cardCategory = (kind: string): string => CARD_INFO[kind as keyof typeof CARD_INFO]?.stack ?? "basic";
/** Friendly name for a finishing-blow `means` (an attack kind or a damaging Event).
 *  CARD_INFO keys a plain throw as `balloon`, not `basic`, so remap it; events use
 *  EVENT_LABELS; anything unmapped falls back to a generic "an Event". */
const getMeansLabel = (means: string): string => {
  if (means === "basic") return "a water balloon";
  if (CARD_INFO[means as keyof typeof CARD_INFO]) return cardName(means);
  return EVENT_LABELS[means as keyof typeof EVENT_LABELS] ?? "an Event";
};
const fighterOf = (kind: string): FighterInfo | undefined => (FIGHTERS as Record<string, FighterInfo>)[kind];
/** The shop stalls, as the shelf and the card details name them. */
const STALL_NAMES: Record<string, string> = {
  defense: "🛡 Defense Depot", mischief: "😈 Mischief Market", attack: "🌊 Attack Arsenal",
};
const NUDGE_KEY = "waterfight-card-hint-seen";

// In-game styles only (injected by mount(), present during PLAYING). The lobby
// stepper/settings rules live in the GLOBAL style.css — the lobby renders this
// game's settings while this view is unmounted, so an inline <style> wouldn't apply.
// In-game styles, injected by mount() and present only during PLAYING. Category
// band colors (basic/defense/mischief/attack) are the through-line that teaches new
// players — they repeat on card tiles, the help legend, and the detail modal accent.
const STYLE = `
.wf { font-family: system-ui, sans-serif; display: flex; flex-direction: column; gap: 14px; color: var(--text); }
@media (min-width: 900px) {
  .wf { display: grid; grid-template-columns: 1fr minmax(280px, 340px); gap: 18px; align-items: start; }
}
.wf-main { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.wf-side { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.wf-head { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.wf-banner { flex: 1; padding: 12px 16px; border-radius: 12px; background: var(--card); color: var(--text); font-weight: 600; font-size: 15px; border-left: 4px solid transparent; }
.wf-banner.act { background: #1d3a2a; border-left-color: var(--ok); }
.wf-banner.defend { background: #3a1d22; border-left-color: var(--danger); }
.wf-banner.act.rise { animation: wf-pulse 0.9s ease-out; }
.wf-banner .atk-chip { display: inline-block; margin-top: 6px; font-size: 13px; font-weight: 700; color: #ffd9dd; background: #4a232b; border: 1px solid var(--danger); border-radius: 99px; padding: 2px 10px; }
.wf-banner .wf-countdown { font-weight: 800; color: var(--warn); white-space: nowrap; }
.wf-banner.sudden { background: #3a1d22; border-left-color: var(--danger); font-weight: 700; }
@keyframes wf-pulse { 0% { box-shadow: 0 0 0 0 #41c98a66; } 100% { box-shadow: 0 0 0 10px #41c98a00; } }
.wf-controls { display: flex; gap: 8px; }
.wf-ic { width: 44px; height: 44px; border-radius: 10px; border: 1px solid #353a4f; background: #191c28; color: var(--text); font-size: 18px; cursor: pointer; display: flex; align-items: center; justify-content: center; }
.wf-ic.help { border-color: var(--accent); color: var(--accent); }
.wf-reveal { padding: 10px 12px; border-radius: 10px; background: var(--card); border: 1px solid var(--warn); color: var(--text); font-size: 13px; display: flex; gap: 8px; align-items: center; flex-wrap: wrap; }
.wf-reveal button { padding: 4px 10px; min-height: 32px; }
.wf-splash { max-width: 560px; margin: 0 auto; padding: 12px 14px; border-radius: 10px; font-weight: 800; font-size: 16px; text-align: center; color: var(--text); animation: wf-pop 0.25s ease-out; }
.wf-splash.hit { background: #3a1d22; border: 1px solid var(--danger); }
.wf-splash.miss { background: #1d2740; border: 1px solid var(--accent); }
@keyframes wf-pop { from { transform: scale(0.82); opacity: 0; } to { transform: scale(1); opacity: 1; } }
/* Centered explanatory flourish — the public "show + explain" channel. Fixed overlay in the
   upper third, its whole band kept ABOVE the personal turn-toast (fixed at top 45%, ~41–49%)
   so the toast never paints over the flourish's effect line. ~2.6s hold. */
.wf-event-host { position: fixed; top: 22%; left: 0; right: 0; z-index: 60; display: flex; justify-content: center; padding: 0 16px; pointer-events: none; }
.wf-event-host:empty { display: none; }
.wf-flourish { max-width: 340px; box-sizing: border-box; padding: 14px 20px; border-radius: 14px; text-align: center; color: var(--text); background: rgba(31, 34, 48, 0.96); border: 1px solid var(--line); box-shadow: 0 12px 40px #000a; animation: wf-flourish-anim ${FLOURISH_TOTAL_MS}ms ease-out forwards; }
.wf-flourish.danger { border-color: var(--danger); }
.wf-flourish.ok { border-color: var(--ok); }
.wf-flourish.warn { border-color: var(--warn); }
.wf-flourish.accent { border-color: var(--accent); }
.wf-fl-emoji { font-size: 34px; line-height: 1; }
.wf-fl-name { font-size: 19px; font-weight: 800; margin-top: 3px; }
.wf-fl-desc { font-size: 14px; color: var(--muted); margin-top: 2px; }
.wf-fl-line { font-size: 18px; font-weight: 800; }
.wf-flourish.warn .wf-fl-name, .wf-flourish.warn .wf-fl-line { color: var(--warn); }
@keyframes wf-flourish-anim { 0% { opacity: 0; transform: scale(0.86); } 10% { opacity: 1; transform: scale(1); } 84% { opacity: 1; transform: scale(1); } 100% { opacity: 0; transform: scale(1); } }
/* Respect reduced-motion: same hold + fade, no scale/pop. */
@media (prefers-reduced-motion: reduce) { .wf-flourish { animation-name: wf-flourish-fade; } }
@keyframes wf-flourish-fade { 0% { opacity: 0; } 10% { opacity: 1; } 84% { opacity: 1; } 100% { opacity: 0; } }
.wf-result-host:empty { display: none; }
.wf-result-backdrop { position: fixed; inset: 0; z-index: 95; display: flex; align-items: center; justify-content: center; padding: 20px; background: rgba(10, 12, 20, 0.74); animation: wf-fade 0.25s ease-out; }
@keyframes wf-fade { from { opacity: 0; } to { opacity: 1; } }
.wf-result-card { max-width: 460px; width: 100%; background: var(--card); border: 1px solid #353a4f; border-top: 5px solid var(--accent); border-radius: 16px; padding: 26px 22px; text-align: center; color: var(--text); box-shadow: 0 18px 50px #000a; animation: wf-pop 0.3s ease-out; }
.wf-rs-title { font-size: 26px; font-weight: 800; margin-bottom: 6px; }
.wf-rs-reason { font-size: 15px; color: var(--muted); margin-bottom: 12px; }
.wf-rs-sudden { font-size: 13px; font-weight: 700; color: var(--warn); margin-bottom: 10px; }
.wf-rs-blow { font-size: 15px; color: var(--text); background: #191c28; border: 1px solid #353a4f; border-radius: 10px; padding: 10px 12px; margin: 0 0 16px; }
.wf-rs-sub { font-size: 13px; color: var(--muted); margin: 0 0 16px; }
.wf-rs-go { min-height: 48px; min-width: 160px; padding: 12px 22px; font-size: 16px; font-weight: 700; border: none; border-radius: 12px; background: var(--accent); color: #fff; cursor: pointer; }
.wf-rs-go:hover { background: var(--accent-press); }
.wf-label { font-size: 11px; text-transform: uppercase; letter-spacing: 0.12em; color: var(--muted); margin: 2px 0 -2px; }
.wf-seats { display: flex; flex-wrap: wrap; gap: 10px; }
.wf-seat { flex: 1 1 140px; border: 1px solid #353a4f; border-radius: 12px; padding: 10px 12px; min-width: 130px; background: var(--card); }
.wf-seat.turn { border-color: var(--accent); box-shadow: 0 0 0 2px #5b8cff33; }
.wf-seat.out { opacity: 0.55; }
.wf-seat .nm { font-weight: 700; font-size: 15px; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.wf-seat .lives { font-size: 17px; margin: 6px 0 4px; }
.wf-seat .tags { font-size: 12px; color: var(--muted); }
.wf-decks { font-size: 13px; color: var(--muted); background: var(--card); border: 1px solid #353a4f; border-radius: 12px; padding: 12px 14px; display: grid; grid-template-columns: 1fr 1fr; gap: 7px 14px; }
.wf-decks b { color: var(--text); }
.wf-hand { display: flex; flex-wrap: wrap; gap: 10px; }
@media (max-width: 760px) { .wf-hand { display: grid; grid-template-columns: repeat(4, 1fr); gap: 8px; } .wf-hand .wf-card { width: auto; min-width: 0; min-height: 88px; padding: 10px 4px 8px; } }
.wf-card { position: relative; width: 92px; min-height: 112px; flex: 0 0 auto; border: 1px solid #353a4f; border-top: 4px solid #7f8aa8; border-radius: 11px; padding: 12px 8px 10px; background: var(--card); color: var(--text); display: flex; flex-direction: column; align-items: center; gap: 6px; cursor: pointer; transition: transform 0.12s, border-color 0.12s, box-shadow 0.12s; }
.wf-card:hover { transform: translateY(-3px); box-shadow: 0 6px 16px #0006; }
.wf-card .ce { font-size: 28px; line-height: 1; }
.wf-card .cn { font-weight: 700; font-size: 12px; text-align: center; }
.wf-card .ci { position: absolute; top: 4px; right: 4px; width: 26px; height: 26px; display: flex; align-items: center; justify-content: center; color: var(--muted); font-size: 13px; opacity: 0.75; }
.wf-card.cat-defense { border-top-color: var(--accent); }
.wf-card.cat-mischief { border-top-color: #b07bff; }
.wf-card.cat-attack { border-top-color: var(--warn); }
.wf-card.sel { background: var(--warn); border-color: var(--warn); color: var(--bg); }
.wf-card.sel .cn { color: var(--bg); }
.wf-shelf .wf-card { min-height: 84px; }
.wf-card .cc { font-size: 11px; font-weight: 700; }
.wf-panel { background: var(--card); border: 1px solid #353a4f; border-radius: 12px; padding: 12px 14px; display: flex; flex-direction: column; gap: 10px; }
.wf-panel h4 { margin: 0; font-size: 13px; }
.wf-note { font-size: 13px; color: var(--muted); }
.wf-note.row { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.wf-note .warn { color: var(--warn); }
.wf-roll { display: flex; justify-content: space-between; font-size: 16px; }
.wf-stalls { display: flex; flex-wrap: wrap; gap: 14px; }
.wf-stall { display: flex; flex-direction: column; gap: 8px; }
.wf-stall h4 { font-size: 12px; color: var(--muted); }
.wf-shelf { display: flex; gap: 8px; }
.wf-actions .wf-chip { background: transparent; color: var(--text); border-color: #4a5170; max-width: 240px; text-align: left; }
.wf-actions .wf-chip.on { border-color: var(--warn); box-shadow: 0 0 0 2px #e3b34155; }
.wf-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.wf-actions button { min-height: 44px; padding: 10px 14px; border-radius: 10px; border: 1px solid var(--accent); background: var(--accent); color: #fff; cursor: pointer; font-size: 14px; font-weight: 600; display: inline-flex; flex-direction: column; align-items: flex-start; gap: 1px; }
.wf-actions button.ghost { background: transparent; color: var(--accent); font-weight: 500; }
.wf-actions button.draw { background: var(--warn); border-color: var(--warn); color: #241c00; font-weight: 800; font-size: 15px; box-shadow: 0 0 0 3px #e3b34122; }
.wf-actions button.primary { font-size: 15px; font-weight: 700; }
.wf-actions button .gloss { font-size: 11px; font-weight: 500; opacity: 0.85; }
.wf-actions button:disabled { opacity: 0.5; cursor: default; }
.wf-log { font-size: 13px; color: #cfd4e4; background: var(--card); border: 1px solid #353a4f; border-radius: 12px; padding: 12px 14px; max-height: 320px; overflow-y: auto; display: flex; flex-direction: column; gap: 6px; line-height: 1.35; }
.wf-log .ln b { color: var(--text); }
.wf-nudge { font-size: 13px; color: var(--muted); background: #191c28; border: 1px dashed #3a4470; border-radius: 10px; padding: 9px 12px; display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.wf-nudge button { background: none; border: none; color: var(--muted); cursor: pointer; font-size: 16px; min-width: 32px; }
/* ---- modal (dark, NOT the light .pp-modal skin) ---- */
.wf-modal-backdrop { position: fixed; inset: 0; z-index: 70; background: rgba(0,0,0,0.6); display: flex; align-items: center; justify-content: center; padding: 16px; }
.wf-modal { background: var(--card); border: 1px solid #353a4f; border-radius: 16px; max-width: 300px; width: 100%; position: relative; box-shadow: 0 18px 50px #000a; animation: wf-pop 0.2s ease-out; }
.wf-modal.help { max-width: 400px; max-height: 80vh; display: flex; flex-direction: column; }
.wf-modal .x { position: absolute; top: 8px; right: 12px; background: none; border: none; color: var(--muted); font-size: 20px; cursor: pointer; min-width: 32px; min-height: 32px; }
.wf-cd { padding: 22px 20px; text-align: center; }
.wf-cd .ce { font-size: 52px; }
.wf-cd .nm { font-weight: 800; font-size: 20px; margin-top: 8px; }
.wf-cd .stack { display: inline-block; margin: 10px 0; font-size: 11px; font-weight: 700; color: #cdd6ff; background: #26305a; border: 1px solid #3a478a; padding: 3px 11px; border-radius: 99px; }
.wf-cd .desc { font-size: 15px; line-height: 1.5; color: #d4d9e8; }
.wf-mh { display: flex; align-items: center; justify-content: space-between; padding: 14px 18px; border-bottom: 1px solid #353a4f; }
.wf-mh h2 { font-size: 17px; margin: 0; }
.wf-mbody { padding: 14px 18px 18px; overflow-y: auto; }
.wf-flow { font-size: 13px; color: #cfd4e4; line-height: 1.5; background: #191c28; border: 1px solid #353a4f; border-radius: 10px; padding: 11px 13px; margin-bottom: 16px; }
.wf-grp { margin-bottom: 14px; }
.wf-grp h4 { font-size: 12px; text-transform: uppercase; letter-spacing: 0.08em; color: var(--muted); margin: 0 0 8px; display: flex; align-items: center; gap: 7px; }
.wf-grp .gd { width: 10px; height: 10px; border-radius: 3px; }
.wf-grp .row { display: flex; gap: 10px; align-items: flex-start; padding: 6px 0; border-bottom: 1px solid #222636; }
.wf-grp .row:last-child { border-bottom: none; }
.wf-grp .row .re { font-size: 19px; width: 26px; text-align: center; flex: 0 0 auto; }
.wf-grp .row .rt { font-weight: 700; font-size: 13px; width: 108px; flex: 0 0 auto; }
.wf-grp .row .rd { font-size: 12.5px; color: var(--muted); line-height: 1.35; }
`;

function countKind(hand: { kind: string }[], kind: string): number {
  return hand.reduce((n, c) => n + (c.kind === kind ? 1 : 0), 0);
}

/** Bold every player nickname inside a log line, scan-ably. Scans the RAW line and
 *  escapes name vs. non-name segments SEPARATELY, so it never re-scans inserted <b>
 *  tags or HTML entities — a 1-char name like "b" or a name that's a substring of
 *  another can't corrupt the markup (the round-1 split/join approach could). Exported
 *  for testing. */
export function emphasizeNames(line: string, seatNames: readonly string[]): string {
  const names = [...new Set(seatNames.filter((n) => n && n.trim().length > 0))]
    .sort((a, b) => b.length - a.length); // longest-first so "Bob" wins over "b"
  if (names.length === 0) return escapeHtml(line);
  const alnum = (c: string | undefined) => c !== undefined && /[A-Za-z0-9]/.test(c);
  let out = "";
  let plain = "";
  const flush = () => { if (plain) { out += escapeHtml(plain); plain = ""; } };
  let i = 0;
  outer: while (i < line.length) {
    for (const n of names) {
      // Only bold a whole-word match — a 1-char or word-like nickname ("a", "hit")
      // must not bold the letters inside "spl-a-sh" / "draws Event: ...".
      if (line.startsWith(n, i) && !alnum(line[i - 1]) && !alnum(line[i + n.length])) {
        flush();
        out += `<b>${escapeHtml(n)}</b>`;
        i += n.length;
        continue outer;
      }
    }
    plain += line[i++];
  }
  flush();
  return out;
}

export class WaterFightView implements GameView {
  private root?: HTMLElement;
  private room?: Room<any, WaterFightState>;
  private ctx?: GameViewContext;
  private readonly onState = () => this.render();
  private readonly onClick = (ev: Event) => this.handleClick(ev);
  private wasMyMoment = false;
  private discardSel = new Set<number>();
  /** What the player is putting together on their turn; thrown away when the moment passes. */
  private momentKey = "";
  private base?: AttackBase;
  private extras = new Set<AttackExtra>();
  private support?: string;
  private buying = new Set<number>();
  private selling = new Set<number>();
  /** Picking a target or a free card for the fighter's move. */
  private fighterOpen = false;
  /** The last private peek (Goggles / Sneaky Peek), shown until dismissed/acted. */
  private reveal?: { kind: string; ofSeat: number; cards: { id: number; kind: string }[] };
  /** Splash-flip reveal: shown briefly when a NEW flip (rising lastSplashSeq) lands.
   *  Rendered into its own DOM node (not the rebuilt .wf) so the pop animation only
   *  fires once per draw, not on every state delta. */
  private splashReveal?: { seq: number; verdict: string; target: number; until: number };
  private splashTimer?: ReturnType<typeof setTimeout>;
  /** Highest splash seq we've already shown — seeded from current state on mount so a
   *  refresh/resume/late-join into a game that already threw never replays a stale flip. */
  private lastSeenSplashSeq = 0;
  /** Highest event-stream seq toasted — primed on mount (no replay on reconnect). */
  private lastEventSeq = 0;
  /** Last private-reveal payload already toasted (kind + card ids) — so a reconnect
   *  re-send of the same "you lost X" doesn't re-fire the toast as if it were fresh. */
  private lastRevealToastKey = "";
  /** Toast queue — now reserved for PERSONAL/private lines only (you bought/lost/drew);
   *  the public per-reduce moment is the centered flourish (below). */
  private toastQueue: string[] = [];
  private toastTimer?: ReturnType<typeof setTimeout>;
  /** Centered explanatory-flourish queue (the public "show + explain" channel, ~2.6s each;
   *  painted into the guarded `.wf-event-host`, never by render()). */
  private flourishQueue: { kind: string; text: string; detailKind: string }[] = [];
  private flourishTimer?: ReturnType<typeof setTimeout>;
  /** Drives the reaction-timer countdown text (updates the .wf-countdown node in place). */
  private actionTimer?: ReturnType<typeof setInterval>;
  /** Open modal: a card-detail (by kind) or the ❓ Help legend. Static content, so the
   *  guarded modal-host paints it only when this identity changes (survives opponent deltas). */
  private cardDetail?: { kind: string };
  private showRules = false;
  /** First-run "tap a card" hint, dismissed for good once seen (localStorage). */
  private nudgeSeen = (() => { try { return localStorage.getItem(NUDGE_KEY) === "1"; } catch { return false; } })();

  mount(root: HTMLElement, room: Room<any, BaseState>, ctx: GameViewContext): void {
    this.root = root;
    this.room = room as unknown as Room<any, WaterFightState>;
    this.ctx = ctx;
    this.lastSeenSplashSeq = this.room.state.lastSplashSeq ?? 0; // seed BEFORE first render
    this.lastEventSeq = this.maxEventSeq(); // prime so a refresh/late-join never replays the stream
    root.innerHTML = `<style>${STYLE}</style><div class="wf-event-host" aria-live="polite"></div><div class="wf-splash-host"></div><div class="wf-modal-host"></div><div class="wf-result-host"></div><div class="wf"></div>`;
    root.addEventListener("click", this.onClick);
    this.room.onStateChange(this.onState);
    this.room.onMessage(WaterFightMsg.REVEAL, (payload: { kind: string; ofSeat: number; cards: { id: number; kind: string }[] }) => {
      if (!this.root) return; // ignore if this view has since unmounted
      this.reveal = payload;
      // Private specifics (your own lost/gained cards) → a private toast only you see.
      // The server re-sends the last reveal on reconnect to restore the panel; dedupe by
      // payload so a refresh doesn't re-toast a stale "you lost X" as if it were fresh.
      if (payload.kind === "lost" || payload.kind === "drew") {
        const key = `${payload.kind}:${payload.cards.map((c) => c.id).sort().join(",")}`;
        if (key !== this.lastRevealToastKey) {
          this.lastRevealToastKey = key;
          const names = payload.cards.map((c) => cardName(c.kind)).join(", ");
          const verb = payload.kind === "lost" ? "😖 You lost" : "🎁 You got";
          if (names) this.enqueueToast(`${verb}: ${names}`);
        }
      }
      this.render();
    });
    hookSaveData(this.room, WF_SAVES_KEY, wfTurnLabel, () => flashToast(root, "Saved ✓"));
    this.actionTimer = setInterval(() => this.tickCountdown(), 250); // ticks the reaction timer
    this.render();
  }

  private maxEventSeq(): number {
    let m = 0;
    for (const e of [...(this.room?.state.events ?? [])]) m = Math.max(m, e.seq);
    return m;
  }

  /** Diff the synced event stream for NEW moments and play ONE explanatory flourish per
   *  reduce. Snap on a reconnect burst. Reconnection-safe (lastEventSeq primed on mount). */
  private consumeEvents(state: WaterFightState): void {
    const fresh = [...state.events].filter((e) => e.seq > this.lastEventSeq);
    if (fresh.length === 0) return;
    this.lastEventSeq = fresh[fresh.length - 1]!.seq;
    if (fresh.length > EVENT_BURST_SKIP) return; // reconnect catch-up: snap, no flourish-storm
    // Group consecutive events into per-reduce batches (a reduce is a contiguous seq
    // run) and play ONE flourish per batch (so a multi-target reduce → one summary).
    let batch: typeof fresh = [];
    let prev = -1;
    for (const e of fresh) {
      if (prev >= 0 && e.seq !== prev + 1 && batch.length) { this.flourishBatch(batch); batch = []; }
      batch.push(e);
      prev = e.seq;
    }
    if (batch.length) this.flourishBatch(batch);
  }

  /** One flourish per reduce = the highest-priority FLOURISH-worthy event (turn excluded). */
  private flourishBatch(batch: { kind: string; text: string; detailKind: string }[]): void {
    const best = pickFlourish(batch);
    if (best) this.enqueueFlourish(best);
  }

  private enqueueToast(text: string): void {
    this.toastQueue.push(text);
    // Cap the backlog: if reduces arrive faster than toasts drain (bots, cascades), drop
    // the oldest so toasts track recent state instead of lagging minutes behind.
    if (this.toastQueue.length > TOAST_QUEUE_MAX) {
      this.toastQueue.splice(0, this.toastQueue.length - TOAST_QUEUE_MAX);
    }
    if (!this.toastTimer) this.pumpToast();
  }

  private pumpToast(): void {
    const next = this.toastQueue.shift();
    if (!next || !this.root) { this.toastTimer = undefined; return; }
    flashToast(this.root, next);
    this.toastTimer = setTimeout(() => this.pumpToast(), TOAST_MS);
  }

  private enqueueFlourish(ev: { kind: string; text: string; detailKind: string }): void {
    this.flourishQueue.push(ev);
    // Each flourish is ~2.6s; under bot pacing the queue would back up. Keep the newest few.
    if (this.flourishQueue.length > FLOURISH_QUEUE_MAX) {
      this.flourishQueue.splice(0, this.flourishQueue.length - FLOURISH_QUEUE_MAX);
    }
    if (!this.flourishTimer) this.pumpFlourish();
  }

  /** Paint the next flourish into the guarded `.wf-event-host` (a fresh node → its CSS
   *  animation runs once), then drain the queue after the full hold. */
  private pumpFlourish(): void {
    const next = this.flourishQueue.shift();
    const host = this.root?.querySelector<HTMLElement>(".wf-event-host");
    if (!next || !host) { this.flourishTimer = undefined; if (host) host.innerHTML = ""; return; }
    const tone = flourishTone(next.kind, next.detailKind);
    const c = flourishContent(next);
    host.innerHTML =
      "line" in c
        ? `<div class="wf-flourish ${tone}"><div class="wf-fl-line">${escapeHtml(c.line)}</div></div>`
        : `<div class="wf-flourish ${tone}"><div class="wf-fl-emoji">${c.emoji}</div><div class="wf-fl-name">${escapeHtml(c.name)}</div>${c.desc ? `<div class="wf-fl-desc">${escapeHtml(c.desc)}</div>` : ""}</div>`;
    this.flourishTimer = setTimeout(() => this.pumpFlourish(), FLOURISH_TOTAL_MS);
  }

  /** Update the reaction-timer countdown text in place (no full re-render). */
  private tickCountdown(): void {
    const el = this.root?.querySelector<HTMLElement>(".wf-countdown");
    if (!el) return;
    const deadline = Number(el.dataset.deadline || "0");
    const left = Math.max(0, Math.ceil((deadline - Date.now()) / 1000));
    el.textContent = left > 0 ? `⏱ ${left}s` : "⏱ …";
  }

  unmount(): void {
    this.room?.onStateChange.remove(this.onState);
    this.root?.removeEventListener("click", this.onClick);
    if (this.splashTimer) clearTimeout(this.splashTimer);
    this.splashTimer = undefined;
    if (this.toastTimer) clearTimeout(this.toastTimer);
    this.toastTimer = undefined;
    this.toastQueue = [];
    if (this.flourishTimer) clearTimeout(this.flourishTimer);
    this.flourishTimer = undefined;
    this.flourishQueue = [];
    if (this.actionTimer) clearInterval(this.actionTimer);
    this.actionTimer = undefined;
    this.splashReveal = undefined;
    this.cardDetail = undefined;
    this.showRules = false;
    this.root = undefined;
    this.room = undefined;
  }

  private mySeatIndex(state: WaterFightState): number {
    const seats = [...state.seats];
    return seats.findIndex((s) => s.sessionId === this.ctx!.mySessionId);
  }

  private handleClick(ev: Event): void {
    // Backdrop click closes any open modal — MUST be first, before the [data-act]
    // lookup (the backdrop has no data-act, so it would otherwise be ignored).
    if ((ev.target as HTMLElement | null)?.classList.contains("wf-modal-backdrop")) {
      this.cardDetail = undefined;
      this.showRules = false;
      this.render();
      return;
    }
    const el = (ev.target as HTMLElement | null)?.closest<HTMLElement>("[data-act]");
    if (!el || !this.room) return;
    const room = this.room;
    const d = el.dataset;
    switch (d.act) {
      case "review":
        this.cardDetail = { kind: d.kind ?? "" };
        this.render();
        return;
      case "rules":
        this.showRules = true;
        this.render();
        return;
      case "close-modal":
        this.cardDetail = undefined;
        this.showRules = false;
        this.render();
        return;
      case "dismiss-nudge":
        this.nudgeSeen = true;
        try { localStorage.setItem(NUDGE_KEY, "1"); } catch { /* ignore */ }
        this.render();
        return;
      case "mute":
        setMuted(!isMuted());
        this.render();
        return;
      case "save":
        room.send(LobbyMsg.SAVE, {});
        return;
      case "dismiss-reveal":
        this.reveal = undefined;
        this.render();
        return;
      case "move": // every finished choice carries the move it stands for
        room.send(WaterFightMsg.MOVE, JSON.parse(d.move!));
        return;
      case "resolve":
        room.send(WaterFightMsg.RESOLVE, JSON.parse(d.move!));
        return;
      case "base":
        this.base = d.kind as AttackBase;
        this.extras.clear();
        this.render();
        return;
      case "extra": {
        const x = d.kind as AttackExtra;
        if (!this.extras.delete(x)) {
          // One way to spread per throw.
          if (x === "triplesplash") this.extras.delete("splashzone");
          if (x === "splashzone") this.extras.delete("triplesplash");
          this.extras.add(x);
        }
        this.render();
        return;
      }
      case "support":
        this.support = this.support === d.kind ? undefined : d.kind;
        this.render();
        return;
      case "fighter":
        this.fighterOpen = !this.fighterOpen;
        this.render();
        return;
      case "buy": {
        const id = Number(d.id);
        if (!this.buying.delete(id)) this.buying.add(id);
        const hand = [...([...room.state.seats].find((s) => s.sessionId === this.ctx!.mySessionId)?.hand ?? [])];
        this.selling = new Set(suggestSale(hand, this.buying.size * room.state.shopCost) ?? hand.filter((c) => coinValue(c.kind) > 0).map((c) => c.id));
        this.render();
        return;
      }
      case "sell": {
        const id = Number(d.id);
        if (!this.selling.delete(id)) this.selling.add(id);
        this.render();
        return;
      }
      case "continue":
        room.send(WaterFightMsg.CONTINUE, {});
        return;
      case "togglecard": {
        const id = Number(d.id);
        if (this.discardSel.has(id)) this.discardSel.delete(id);
        else this.discardSel.add(id);
        this.render();
        return;
      }
      case "discard":
        room.send(WaterFightMsg.RESOLVE, { kind: "DISCARD", cardIds: [...this.discardSel] });
        this.discardSel.clear();
        return;
    }
  }

  private render(): void {
    if (!this.root || !this.room || !this.ctx) return;
    const state = this.room.state;
    this.consumeEvents(state); // toast any NEW public moments (runs every state change)
    const wrap = this.root.querySelector<HTMLElement>(".wf");
    if (!wrap || state.phase !== Phase.PLAYING) {
      if (wrap && state.phase !== Phase.PLAYING) wrap.innerHTML = "";
      this.cardDetail = undefined; // never leave a modal over the game-over screen
      this.showRules = false;
      this.renderSplash();
      this.renderModal();
      this.renderResult(state);
      return;
    }
    this.detectSplash(state);
    const seats = [...state.seats];
    const mySeat = this.mySeatIndex(state);
    const awaiting = [...state.awaitingSeats];
    const myMoment = mySeat >= 0 && awaiting.includes(mySeat) && state.awaitingKind !== "";

    // turn alert + auto-close any open modal on the rising edge of "my moment to act",
    // so an incoming attack / my turn surfaces the action buttons.
    if (myMoment && !this.wasMyMoment) {
      this.cardDetail = undefined;
      this.showRules = false;
      turnChime();
      flashToast(this.root, this.momentLabel(state));
    }
    this.wasMyMoment = myMoment;
    this.tidyChoices(state, seats, mySeat, myMoment);

    const isHost = state.hostSessionId === this.ctx.mySessionId;
    const header = `<div class="wf-head">${this.renderBanner(state, myMoment)}<div class="wf-controls">${
      isHost && !state.result.pending ? `<button class="wf-ic" data-act="save" title="Save game">💾</button>` : ""
    }<button class="wf-ic" data-act="mute" title="Sound">${isMuted() ? "🔕" : "🔔"}</button>` +
      `<button class="wf-ic help" data-act="rules" title="How to play">❓</button></div></div>`;

    const main = [
      header,
      state.suddenDeath ? `<div class="wf-banner sudden">⚡ SUDDEN-DEATH! Single-target hits only.</div>` : "",
      this.renderReveal(seats),
      `<div class="wf-label">Players</div>`,
      this.renderSeats(state, seats, mySeat),
      state.awaitingKind === "ROLL" ? this.renderRolls(seats, myMoment) : "",
      myMoment && state.awaitingKind !== "ROLL" ? `<div class="wf-label">Your move</div>${this.renderActions(state, seats, mySeat)}` : "",
      `<div class="wf-label">Your hand · ${this.buying.size > 0 ? "tap Treasure or Balloons to choose what you sell" : myMoment && state.awaitingKind === "DISCARD" ? "tap the cards to discard" : "tap a card to learn it"}</div>`,
      this.renderHand(state, seats, mySeat, myMoment),
      state.awaitingKind === "ROLL" ? "" : this.renderShop(state, seats, mySeat, myMoment),
      this.renderNudge(),
    ].join("");

    const side = [
      `<div class="wf-label">Game log</div>`,
      this.renderLog(state),
      this.renderDecks(state),
    ].join("");

    wrap.innerHTML = `<div class="wf-main">${main}</div><div class="wf-side">${side}</div>`;
    this.renderSplash();
    this.renderModal();
    this.renderResult(state);
  }

  /** Paint the end-of-game victory overlay into its guarded host. Splash-first: hold
   *  the overlay back while a final HIT/MISS splash is still on screen (only a basic
   *  throw ever arms one; every other kill paints immediately). The splash timer's
   *  re-render calls us again when it clears. Level-driven (result.pending), so a
   *  mid-beat refresh reconstructs it. */
  private renderResult(state: WaterFightState): void {
    const host = this.root?.querySelector<HTMLElement>(".wf-result-host");
    if (!host) return;
    const r = state.result;
    const show = state.phase === Phase.PLAYING && r.pending && !this.splashReveal;
    const key = show ? `${r.winnerSeat}|${r.endKind}|${r.draw ? "d" : ""}` : "";
    if (host.dataset.key === key) return; // unchanged — don't restart the animation
    host.dataset.key = key;
    if (!show) { host.innerHTML = ""; return; }
    host.innerHTML = this.renderResultOverlay(state);
    host.querySelector<HTMLElement>(".wf-rs-go")?.focus(); // a11y: focus Continue once on paint
  }

  private renderResultOverlay(state: WaterFightState): string {
    const r = state.result;
    const seats = [...state.seats];
    const nick = (seat: number): string => escapeHtml(seats.find((s) => s.seat === seat)?.nickname ?? `Seat ${seat + 1}`);
    const title = r.draw ? "It's a draw!" : `👑 ${nick(r.winnerSeat)} wins!`;
    const reasons: Record<string, string> = {
      "last-standing": "Last one standing",
      cap: "Turn limit reached. Most hearts wins",
      draw: "No winner",
    };
    const reason = reasons[r.endKind] ?? "";
    const sudden = state.suddenDeath ? `<div class="wf-rs-sudden">⚡ Sudden-Death decided it</div>` : "";
    return `<div class="wf-result-backdrop" role="alert" aria-live="polite">
      <div class="wf-result-card">
        <div class="wf-rs-title">${title}</div>
        <div class="wf-rs-reason">${escapeHtml(reason)}</div>
        ${sudden}
        ${this.renderBlowLine(state)}
        <button class="wf-rs-go" data-act="continue" aria-label="Continue to results">Continue →</button>
      </div>
    </div>`;
  }

  /** The "finishing blow" line, naming the card. Impersonal for an Event kill
   *  (no thrower), special-cased for a bounce self-soak, omitted for a turn-cap end. */
  private renderBlowLine(state: WaterFightState): string {
    const r = state.result;
    if (r.endKind === "cap") return `<div class="wf-rs-sub">(no final soak, the clock ran out)</div>`;
    if (!r.blowMeans) return "";
    const seats = [...state.seats];
    const nick = (seat: number): string => escapeHtml(seats.find((s) => s.seat === seat)?.nickname ?? `Seat ${seat + 1}`);
    const label = escapeHtml(getMeansLabel(r.blowMeans));
    const victim = nick(r.blowVictim);
    if (r.blowAttacker < 0) return `<div class="wf-rs-blow">${victim} was soaked by ${label}</div>`;
    if (r.blowAttacker === r.blowVictim) return `<div class="wf-rs-blow">${victim}'s attack bounced back and soaked them with ${label}</div>`;
    return `<div class="wf-rs-blow">${nick(r.blowAttacker)} soaked ${victim} with ${label}</div>`;
  }

  /** Paint the dark card-detail / Help modal into its own host node, only when the
   *  modal identity changes (static content → survives opponents' state deltas). */
  private renderModal(): void {
    const host = this.root?.querySelector<HTMLElement>(".wf-modal-host");
    if (!host) return;
    const key = this.showRules ? "rules" : this.cardDetail ? `card:${this.cardDetail.kind}` : "";
    if (host.dataset.key === key) return;
    host.dataset.key = key;
    if (!key) { host.innerHTML = ""; return; }
    host.innerHTML = `<div class="wf-modal-backdrop">${this.showRules ? this.renderRulesModal() : this.renderCardDetail()}</div>`;
  }

  /** One-time "tap a card" hint for first-timers (push, not pull). */
  private renderNudge(): string {
    if (this.nudgeSeen) return "";
    return `<div class="wf-nudge"><span>👆 Tap any card to see what it does. ❓ up top explains the whole game.</span><button data-act="dismiss-nudge" title="Got it">✕</button></div>`;
  }

  private renderCardDetail(): string {
    const kind = this.cardDetail?.kind ?? "";
    const stack = cardCategory(kind);
    return `<div class="wf-modal"><button class="x" data-act="close-modal" title="Close">✕</button>
      <div class="wf-cd"><div class="ce">${cardEmoji(kind)}</div>
        <div class="nm">${escapeHtml(cardName(kind))}</div>
        <div class="stack">${STALL_NAMES[stack] ?? "🎴 Main deck"}</div>
        <div class="desc">${escapeHtml(cardDesc(kind)) || "—"}</div></div></div>`;
  }

  private renderRulesModal(): string {
    const groups: { id: string; title: string; color: string }[] = [
      { id: "basic", title: "Main deck", color: "#7f8aa8" },
      { id: "defense", title: STALL_NAMES.defense!, color: "var(--accent)" },
      { id: "mischief", title: STALL_NAMES.mischief!, color: "#b07bff" },
      { id: "attack", title: STALL_NAMES.attack!, color: "var(--warn)" },
    ];
    const sections = groups.map((g) => {
      const rows = Object.keys(CARD_INFO)
        .filter((k) => cardCategory(k) === g.id)
        .map((k) => `<div class="row"><span class="re">${cardEmoji(k)}</span><span class="rt">${escapeHtml(cardName(k))}</span><span class="rd">${escapeHtml(cardDesc(k))}</span></div>`)
        .join("");
      return `<div class="wf-grp"><h4><span class="gd" style="background:${g.color}"></span>${g.title}</h4>${rows}</div>`;
    }).join("");
    return `<div class="wf-modal help"><div class="wf-mh"><h2>📖 How to play</h2><button class="x" data-act="close-modal" title="Close">✕</button></div>
      <div class="wf-mbody">
        <div class="wf-flow"><b>Be the last one with hearts.</b> On your turn you draw 2 cards. Then, in any order, you can play <b>one Support card</b>, visit the <b>shop once</b> and use your <b>fighter's move once</b>. Finish by <b>attacking</b>, or <b>pass</b> and draw 1 more card.</div>
        <div class="wf-flow"><b>Throwing.</b> Draw a splash card to see if you hit. If you miss, a Power Throw can still save it. If you hit, the other player can block with a Dodge, and you can push through with a Power Throw. Big attacks never miss.</div>
        <div class="wf-flow"><b>The shop.</b> Everyone sees the cards for sale. Each costs ${this.room?.state.shopCost ?? 4} coins. Sell cards from your hand to pay: Treasure is ${COIN_VALUES.treasure} coins, a Balloon ${COIN_VALUES.balloon}, a Wild ${COIN_VALUES.wild}. You don't get change.</div>
        <div class="wf-flow"><b>Storm Clouds.</b> Lose your last heart and you become a Storm Cloud. Each turn you throw a free balloon at a random player. Land 2 and you're back in with 1 heart. That works once per game.</div>
        ${[...(this.room?.state.seats ?? [])].some((s) => s.fighter) ? `<div class="wf-grp"><h4>Fighters</h4>${FIGHTER_IDS.map((id) => {
          const f = FIGHTERS[id];
          return `<div class="row"><span class="re">${f.emoji}</span><span class="rt">${f.name}</span><span class="rd"><b>${f.move}</b> (${usesLabel(fighterUses(id, this.room!.state.seats.length))}): ${escapeHtml(f.desc)}</span></div>`;
        }).join("")}</div>` : ""}
        ${sections}
      </div></div>`;
  }

  /** Arm a transient HIT/MISS reveal when a NEW Splash flip lands (seq rose). */
  private detectSplash(state: WaterFightState): void {
    if (state.lastSplashSeq > this.lastSeenSplashSeq) {
      this.lastSeenSplashSeq = state.lastSplashSeq;
      this.splashReveal = {
        seq: state.lastSplashSeq,
        verdict: state.lastSplashVerdict,
        target: state.lastSplashTarget,
        until: Date.now() + SPLASH_REVEAL_MS,
      };
      if (this.splashTimer) clearTimeout(this.splashTimer);
      this.splashTimer = setTimeout(() => {
        this.splashReveal = undefined;
        this.render();
      }, SPLASH_REVEAL_MS);
    } else if (this.splashReveal && Date.now() >= this.splashReveal.until) {
      this.splashReveal = undefined; // safety net if the timer was superseded
    }
  }

  /** Paint the splash reveal into its OWN node, only when it changes — so the pop
   *  animation fires once per draw, not on every unrelated state delta. */
  private renderSplash(): void {
    const host = this.root?.querySelector<HTMLElement>(".wf-splash-host");
    if (!host) return;
    const r = this.splashReveal;
    const key = r ? String(r.seq) : "";
    if (host.dataset.seq === key) return; // unchanged — leave the (possibly animating) node
    host.dataset.seq = key;
    if (!r) {
      host.innerHTML = "";
      return;
    }
    const seats = [...(this.room?.state.seats ?? [])];
    const who = escapeHtml(seats.find((s) => s.seat === r.target)?.nickname ?? `Seat ${r.target + 1}`);
    const label = r.verdict === "hit" ? `💥 SPLASH on ${who}: HIT!` : `💦 SPLASH on ${who}: MISS`;
    host.innerHTML = `<div class="wf-splash ${r.verdict === "hit" ? "hit" : "miss"}">${label}</div>`;
  }

  private momentLabel(state: WaterFightState): string {
    switch (state.awaitingKind) {
      case "ROLL": return "Roll to see who goes first!";
      case "POWER_SAVE": return "Missed! Save it?";
      case "MOVE": return "Your turn!";
      case "DEFEND": return "Defend!";
      case "ATTACKER_RESPOND": return "Push your attack?";
      case "REACT": return "React!";
      case "EXTRA_THROW": return "Throw again?";
      case "SPLASH_DRAW": return "Draw the Splash card!";
      case "DISCARD": return "Discard down";
      default: return "Your move";
    }
  }

  private renderReveal(seats: WaterFightSeat[]): string {
    if (!this.reveal) return "";
    const cards = this.reveal.cards.map((c) => CARD_LABELS[c.kind] ?? escapeHtml(c.kind)).join(" · ");
    const dismiss = `<button data-act="dismiss-reveal" class="ghost">dismiss</button>`;
    if (this.reveal.kind === "lost") // private: the specific cards an effect took from you
      return `<div class="wf-reveal">😖 <b>You lost:</b> ${cards || "(nothing)"} ${dismiss}</div>`;
    if (this.reveal.kind === "drew") // private: the specific cards you just drew
      return `<div class="wf-reveal">🎁 <b>You got:</b> ${cards || "(nothing)"} ${dismiss}</div>`;
    const who =
      this.reveal.kind === "hand"
        ? `${escapeHtml(seats.find((s) => s.seat === this.reveal!.ofSeat)?.nickname ?? "Opponent")}'s hand`
        : "Top of the draw pile";
    return `<div class="wf-reveal">👀 <b>${who}:</b> ${cards || "(empty)"} ${dismiss}</div>`;
  }

  private renderBanner(state: WaterFightState, myMoment: boolean): string {
    let msg: string;
    if (myMoment) msg = this.momentLabel(state);
    else if (state.awaitingKind === "ROLL") msg = "Waiting for the others to roll…";
    else {
      const who = [...state.seats].find((s) => s.seat === (state.awaitingSeats[0] ?? state.turnSeat));
      const verb =
        state.awaitingKind === "MOVE" ? "is choosing"
        : state.awaitingKind === "SPLASH_DRAW" ? "is drawing the splash"
        : state.awaitingKind === "POWER_SAVE" ? "missed"
        : "is reacting";
      msg = `${escapeHtml(who?.nickname ?? "Someone")} ${verb}…`;
    }
    const danger = myMoment && (state.awaitingKind === "DEFEND" || state.awaitingKind === "REACT");
    const cls = myMoment ? (danger ? "defend rise" : "act rise") : "";
    const atkName = state.attackKind === "basic" ? "balloon" : cardName(state.attackKind);
    // Name the incoming card: an attack shows its kind+block; a targeted SUPPORT now
    // names the specific card + its one-line effect (the kind is public; the lost card isn't).
    const chip = state.attackActive
      ? `<br><span class="atk-chip">💥 incoming ${escapeHtml(atkName)} · ${state.attackDamage} damage${state.attackBlockNumber > 1 ? ` · takes ${state.attackBlockNumber} Dodges` : ""}${state.attackSoaker ? " · Soaker: Dodges don't work" : ""}</span>`
      : state.pendingKind === "SUPPORT" && state.pendingCardKind
        ? `<br><span class="atk-chip">🔔 incoming ${escapeHtml(cardName(state.pendingCardKind))}: ${escapeHtml(cardDesc(state.pendingCardKind))}</span>`
        : "";
    // Visible reaction/turn-timer countdown (the ticker updates .wf-countdown in place).
    const countdown =
      myMoment && state.actionDeadline > 0
        ? ` <span class="wf-countdown" data-deadline="${state.actionDeadline}">⏱ ${Math.max(0, Math.ceil((state.actionDeadline - Date.now()) / 1000))}s</span>`
        : "";
    return `<div class="wf-banner ${cls}">${escapeHtml(msg)}${countdown}${chip}</div>`;
  }

  private renderSeats(state: WaterFightState, seats: WaterFightSeat[], mySeat: number): string {
    return `<div class="wf-seats">${seats
      .map((s) => {
        const cls = ["wf-seat"];
        if (s.seat === state.turnSeat && !state.attackActive && state.awaitingKind !== "ROLL") cls.push("turn");
        if (s.out && !s.stormCloud) cls.push("out");
        const hearts = s.out ? (s.stormCloud ? (s.comebackUsed ? "⛈️ Storm Cloud" : `⛈️ ${s.stormHits}/2 hits to return`) : "💀 out") : "❤️".repeat(s.lives) || "—";
        const tags = [
          s.seat === mySeat ? "you" : "",
          s.freezeOut ? "❄️" : "",
          s.noShop ? "🚫shop" : "",
          s.cannonball ? "☄️" : "",
          s.sureShot ? "🍃 can't miss" : "",
          s.quickHands ? "👟" : "",
          s.gone ? "🤖" : "",
        ].filter(Boolean).join(" ");
        return `<div class="${cls.join(" ")}">
          <div class="nm">${escapeHtml(s.nickname || `Seat ${s.seat + 1}`)}</div>
          <div class="lives">${hearts}</div>
          ${s.fighter ? `<div class="tags">${fighterOf(s.fighter)?.emoji ?? ""} ${fighterOf(s.fighter)?.name ?? ""} · ${s.fighterUses} left</div>` : ""}
          <div class="tags">🂠 ${s.handCount}${tags ? " · " + tags : ""}</div>
        </div>`;
      })
      .join("")}</div>`;
  }

  private renderDecks(state: WaterFightState): string {
    return `<div class="wf-decks">
      <span>Draw deck <b>${state.mainDeckCount}</b></span>
      <span>Splash <b>${state.splashPileCount}/${state.splashPileCount + state.splashDiscardCount}</b></span>
      <span>Discard <b>${state.mainDiscardCount}</b></span>
      <span>Turn <b>${state.turnCount}</b></span>
      <span>🛡 Shop cards <b>${[...state.stackCounts].reduce((a, b) => a + b, 0)}</b></span>
    </div>`;
  }

  private renderHand(state: WaterFightState, seats: WaterFightSeat[], mySeat: number, myMoment: boolean): string {
    if (mySeat < 0) return "";
    const hand = [...(seats[mySeat]?.hand ?? [])];
    if (hand.length === 0) return `<div class="wf-hand"><em>(no cards)</em></div>`;
    const picking = myMoment && state.awaitingKind === "DISCARD";
    return `<div class="wf-hand">${hand
      .map((c) => {
        const selling = this.buying.size > 0 && coinValue(c.kind) > 0;
        const sel = this.discardSel.has(c.id) || (selling && this.selling.has(c.id));
        const cls = ["wf-card", `cat-${cardCategory(c.kind)}`];
        if (sel) cls.push("sel");
        // During DISCARD the tile toggles selection; the ⓘ child still opens review.
        // Otherwise the whole tile opens the review modal.
        const tileAct = selling ? `data-act="sell" data-id="${c.id}"` : picking ? `data-act="togglecard" data-id="${c.id}"` : `data-act="review" data-kind="${escapeAttr(c.kind)}"`;
        const info = picking || selling ? `<span class="ci" data-act="review" data-kind="${escapeAttr(c.kind)}">ⓘ</span>` : `<span class="ci">ⓘ</span>`;
        return `<div class="${cls.join(" ")}" ${tileAct}>${info}<span class="ce">${cardEmoji(c.kind)}</span><span class="cn">${escapeHtml(cardName(c.kind))}</span>${selling ? `<span class="cc">🪙 ${coinValue(c.kind)}</span>` : ""}</div>`;
      })
      .join("")}</div>`;
  }

  /** Forget half-made choices once their moment has passed, and drop cards that are gone. */
  private tidyChoices(state: WaterFightState, seats: WaterFightSeat[], mySeat: number, myMoment: boolean): void {
    const key = `${state.turnCount}:${state.awaitingKind}:${myMoment}`;
    if (key !== this.momentKey) {
      this.momentKey = key;
      this.base = undefined;
      this.extras.clear();
      this.support = undefined;
      this.fighterOpen = false;
      this.buying.clear();
      this.selling.clear();
      this.discardSel.clear();
    }
    const hand = [...(seats[mySeat]?.hand ?? [])];
    const bases = attackBases(hand);
    if (!this.base || !bases.includes(this.base)) this.base = bases[0];
    for (const x of this.extras) if (!hand.some((c) => c.kind === x)) this.extras.delete(x);
    if (this.support && (state.supportUsed || !hand.some((c) => c.kind === this.support))) this.support = undefined;
    if (state.shopped) this.buying.clear();
    for (const id of this.buying) if (![...state.shop].some((c) => c.id === id)) this.buying.delete(id);
    for (const id of this.selling) if (!hand.some((c) => c.id === id)) this.selling.delete(id);
  }

  /** The opening roll: everyone's dice, and your button. */
  private renderRolls(seats: WaterFightSeat[], myMoment: boolean): string {
    const rows = seats
      .map((s) => {
        const waiting = [...this.room!.state.awaitingSeats].includes(s.seat);
        return `<div class="wf-roll"><b>${escapeHtml(s.nickname)}</b><span>${s.roll ? `🎲 ${s.roll}` : ""}${waiting ? (s.roll ? " · tie, roll again" : " …") : ""}</span></div>`;
      })
      .join("");
    const go = myMoment ? `<div class="wf-actions"><button data-act="resolve" data-move='{"kind":"ROLL"}' class="draw">🎲 Roll the dice</button></div>` : "";
    return `<div class="wf-panel">${rows}${go}<div class="wf-note">Highest roll goes first. Everyone else starts with 1 extra card.</div></div>`;
  }

  /** The shelf everyone can see. On your turn, tap cards to buy them. */
  private renderShop(state: WaterFightState, seats: WaterFightSeat[], mySeat: number, myMoment: boolean): string {
    const me = seats[mySeat];
    const hand = [...(me?.hand ?? [])];
    const myTurn = !!me && myMoment && state.awaitingKind === "MOVE" && !me.out;
    const vip = myTurn && this.fighterOpen && !state.fighterMoved && fighterOf(me.fighter)?.needs === "shopcard";
    const open = myTurn && !state.shopped && !me.noShop && coinsOf(hand) >= state.shopCost;
    const shelf = stalls([...state.shop])
      .map(({ id, cards }) => `<div class="wf-stall"><h4>${STALL_NAMES[id]}</h4><div class="wf-shelf">${
        cards.map((c) => {
          const act = vip
            ? `data-act="move" data-move="${escapeAttr(JSON.stringify({ kind: "FIGHTER", cardId: c.id }))}"`
            : open
              ? `data-act="buy" data-id="${c.id}"`
              : `data-act="review" data-kind="${escapeAttr(c.kind)}"`;
          return `<div class="wf-card cat-${id}${this.buying.has(c.id) ? " sel" : ""}" ${act}><span class="ci" data-act="review" data-kind="${escapeAttr(c.kind)}">ⓘ</span><span class="ce">${cardEmoji(c.kind)}</span><span class="cn">${escapeHtml(cardName(c.kind))}</span></div>`;
        }).join("") || "<em>Sold out</em>"
      }</div></div>`)
      .join("");
    let status = "";
    if (vip) status = "Tap any card to take it for free.";
    else if (myTurn && me.noShop) status = "Lemonade Spill: no shopping this turn.";
    else if (myTurn && state.shopped) status = "You've shopped this turn.";
    else if (myTurn && !open) status = `Cards cost ${state.shopCost} coins. You have ${coinsOf(hand)} coins in your hand.`;
    else if (open && this.buying.size === 0) status = `Cards cost ${state.shopCost} coins. You have ${coinsOf(hand)} to spend. Tap a card to buy it.`;
    else if (open) {
      const cost = this.buying.size * state.shopCost;
      const paying = coinsOf(hand.filter((c) => this.selling.has(c.id)));
      const extra = paying - cost;
      const move = { kind: "SHOP", sellIds: [...this.selling], buyIds: [...this.buying] };
      status = `<span>Cost <b>${cost}</b> · Selling <b>${paying}</b> coins${extra > 0 ? ` · <span class="warn">${extra} wasted, no change given</span>` : ""}</span>
        <span class="wf-actions"><button data-act="move" data-move="${escapeAttr(JSON.stringify(move))}" ${extra < 0 ? "disabled" : ""}>${extra < 0 ? `${-extra} coins short` : `Buy ${this.buying.size}`}</button></span>`;
    }
    return `<div class="wf-label">Shop · ${state.shopCost} coins each</div><div class="wf-panel"><div class="wf-stalls">${shelf}</div>${status ? `<div class="wf-note row">${status}</div>` : ""}</div>`;
  }

  private renderActions(state: WaterFightState, seats: WaterFightSeat[], mySeat: number): string {
    const me = seats[mySeat]!;
    const hand = [...me.hand];
    const opponents = seats.filter((s) => !s.out && s.seat !== mySeat).map((s) => ({ seat: s.seat, name: s.nickname }));
    const has = (k: string) => hand.some((c) => c.kind === k);
    /** A button that sends a move (on your turn) or an answer (any other time). */
    const send = (move: object, label: string, gloss = "", ghost = false) =>
      `<button data-act="${state.awaitingKind === "MOVE" ? "move" : "resolve"}" data-move="${escapeAttr(JSON.stringify(move))}" class="${ghost ? "ghost" : ""}">${escapeHtml(label)}${gloss ? `<span class="gloss">${escapeHtml(gloss)}</span>` : ""}</button>`;
    const row = (buttons: string[]) => `<div class="wf-actions">${buttons.join("")}</div>`;

    switch (state.awaitingKind) {
      case "SPLASH_DRAW":
        return row([`<button data-act="resolve" data-move='{"kind":"DRAW_SPLASH"}' class="draw">🎴 Draw the splash card</button>`]);
      case "POWER_SAVE": {
        const at = seats[state.attackTarget]?.nickname ?? "them";
        return row([
          ...(has("hit") ? [send({ kind: "POWER_SAVE", use: "hit" }, "💥 Power Throw", `Turn the miss into a hit on ${at}`)] : []),
          ...(has("wild") ? [send({ kind: "POWER_SAVE", use: "wild_hit" }, "🃏 Wild", `Turn the miss into a hit on ${at}`)] : []),
          send({ kind: "POWER_SAVE", use: "pass" }, "Let it miss", "", true),
        ]);
      }
      case "MOVE":
        return this.renderMyTurn(state, me, hand, opponents, send, row);
      case "DEFEND": {
        const f = me.fighter === "guardian" && me.fighterUses > 0 ? FIGHTERS.guardian : undefined;
        return row([
          ...(has("miss") && !state.attackSoaker ? [send({ kind: "DEFEND", defense: "miss" }, "🛡 Dodge", cardDesc("miss"))] : []),
          ...(has("umbrella") ? [send({ kind: "DEFEND", defense: "umbrella" }, "☂️ Umbrella", cardDesc("umbrella"))] : []),
          ...(has("wild") ? [send({ kind: "DEFEND", defense: "wild_miss" }, "🃏 Wild", "Dodge that nothing can answer")] : []),
          ...(f ? [send({ kind: "DEFEND", defense: "wall" }, `${f.emoji} ${f.move}`, f.desc)] : []),
          send({ kind: "DEFEND", defense: "pass" }, `Take the hit (-${state.attackDamage})`, "", true),
        ]);
      }
      case "ATTACKER_RESPOND":
        return row([
          ...(has("hit") ? [send({ kind: "ATTACKER_RESPOND", respond: "hit" }, "💥 Power Throw", "Push through the block")] : []),
          ...(has("wild") ? [send({ kind: "ATTACKER_RESPOND", respond: "wild_hit" }, "🃏 Wild", "Push through, and nothing can answer it")] : []),
          send({ kind: "ATTACKER_RESPOND", respond: "pass" }, "Let them block it", "", true),
        ]);
      case "REACT": {
        const attack = state.pendingKind !== "SUPPORT";
        return row([
          ...(has("towel") ? [send({ kind: "REACT", action: "towel" }, "🧻 Towel", cardDesc("towel"))] : []),
          ...(attack && has("redirect") ? opponents.map((o) => send({ kind: "REACT", action: "redirect", target: o.seat }, `↪️ Redirect → ${o.name}`, cardDesc("redirect"))) : []),
          ...(attack && has("watertrap") ? [send({ kind: "REACT", action: "watertrap" }, "🪤 Water Trap", cardDesc("watertrap"))] : []),
          send({ kind: "REACT", action: "pass" }, "Let it through", "", true),
        ]);
      }
      case "EXTRA_THROW":
        return row([
          ...opponents.flatMap((o) => [
            send({ kind: "EXTRA", action: "throw", target: o.seat }, `💧 Throw again → ${o.name}`),
            ...(has("soaker") ? [send({ kind: "EXTRA", action: "throw", target: o.seat, soaker: true }, `🚿 With Soaker → ${o.name}`)] : []),
          ]),
          send({ kind: "EXTRA", action: "pass" }, "No thanks", "", true),
        ]);
      case "DISCARD": {
        const ready = this.discardSel.size === state.discardCount;
        return row([`<button data-act="discard" ${ready ? "" : "disabled"}>Discard ${this.discardSel.size}/${state.discardCount}</button>`]);
      }
      default:
        return "";
    }
  }

  /** Your turn: pick an attack, then what to add to it, then who gets it. Support cards and
   *  the fighter's move sit beside it, because neither ends the turn. */
  private renderMyTurn(
    state: WaterFightState,
    me: WaterFightSeat,
    hand: { id: number; kind: string }[],
    opponents: { seat: number; name: string }[],
    send: (move: object, label: string, gloss?: string, ghost?: boolean) => string,
    row: (buttons: string[]) => string,
  ): string {
    if (me.stormCloud) {
      return row([send({ kind: "STORM_THROW" }, "💦 Splash a random player", me.comebackUsed ? "" : `Land ${2 - me.stormHits} more to get back in`)]);
    }
    const chip = (act: string, kind: string, label: string, on: boolean, gloss = "") =>
      `<button class="wf-chip${on ? " on" : ""}" data-act="${act}" data-kind="${escapeAttr(kind)}">${escapeHtml(label)}${gloss ? `<span class="gloss">${escapeHtml(gloss)}</span>` : ""}</button>`;
    const panel = (title: string, body: string) => `<div class="wf-panel"><h4>${title}</h4>${body}</div>`;
    const parts: string[] = [];

    const bases = attackBases(hand);
    if (this.base && opponents.length > 0) {
      const label = (b: string) => CARD_LABELS[b] ?? b;
      const extras = attackExtras(hand, this.base, { opponents: opponents.length, suddenDeath: state.suddenDeath, sureHit: me.sureShot || me.cannonball });
      for (const x of this.extras) if (!extras.includes(x)) this.extras.delete(x);
      const aim = attackChoices(this.base, this.extras, opponents);
      parts.push(panel("Attack", [
        row(bases.map((b) => chip("base", b, label(b), b === this.base, b === "balloon" && me.cannonball ? "Cannonball: 2 damage, can't miss" : cardDesc(b)))),
        extras.length ? `<div class="wf-note">Add to it</div>${row(extras.map((x) => chip("extra", x, label(x), this.extras.has(x), cardDesc(x))))}` : "",
        `<div class="wf-note">Throw at</div>${row(aim.map((a) => send(a.move, `🎯 ${a.label}`)))}`,
      ].join("")));
    }

    const f = fighterOf(me.fighter);
    if (f && f.when === "free" && me.fighterUses > 0 && !state.fighterMoved) {
      const gloss = `${f.desc} ${me.fighterUses} left.`;
      const body = !f.needs
        ? row([send({ kind: "FIGHTER" }, `${f.emoji} ${f.move}`, gloss)])
        : row([chip("fighter", me.fighter, `${f.emoji} ${f.move}`, this.fighterOpen, gloss)]) +
          (!this.fighterOpen ? "" : f.needs === "opponent"
            ? row(opponents.map((o) => send({ kind: "FIGHTER", target: o.seat }, `🎯 ${o.name}`)))
            : `<div class="wf-note">Tap a card in the shop to take it.</div>`);
      parts.push(panel(`Your move: ${f.name}`, body));
    }

    const supports = state.supportUsed ? [] : supportsIn(hand);
    if (supports.length > 0) {
      parts.push(panel("Support card (one per turn)", row(supports.map((k) =>
        TARGETED_SUPPORTS.has(k)
          ? chip("support", k, CARD_LABELS[k] ?? k, this.support === k, cardDesc(k))
          : send({ kind: "PLAY_SUPPORT", support: k }, CARD_LABELS[k] ?? k, cardDesc(k), true),
      )) + (this.support ? `<div class="wf-note">Use it on</div>${row(opponents.map((o) => send({ kind: "PLAY_SUPPORT", support: this.support, target: o.seat }, `🎯 ${o.name}`)))}` : "")));
    }

    parts.push(row([send({ kind: "END_TURN" }, "Pass", "Skip your attack and draw a card", true)]));
    return parts.join("");
  }

  private renderLog(state: WaterFightState): string {
    const names = [...state.seats].map((s) => s.nickname);
    const lines = [...state.log].slice(-16).reverse();
    return `<div class="wf-log">${lines.map((l) => `<div class="ln">${emphasizeNames(l, names)}</div>`).join("")}</div>`;
  }
}

// ---- lobby choices ----

export function renderWaterFightLobbySettings(
  container: HTMLElement,
  room: Room<any, BaseState>,
  ctx: LobbySettingsContext,
): void {
  const state = room.state as unknown as WaterFightState;
  const players = [...state.players.values()] as WaterFightPlayer[];
  const mine = players.find((p) => p.sessionId === ctx.mySessionId)?.fighter ?? "";
  const dis = ctx.isHost ? "" : "disabled";
  const pick = (attr: string, on: boolean, title: string, sub: string, off = "") =>
    `<button class="wf-pick${on ? " on" : ""}" ${attr} aria-pressed="${on}" ${off}><b>${title}</b><span>${escapeHtml(sub)}</span></button>`;
  const modes = WF_MODE_IDS.map((id) => pick(`data-mode="${id}"`, state.mode === id, WF_MODES[id].label, WF_MODES[id].desc, dis)).join("");
  const fighters = !state.fighters ? "" : `<h4>Pick your fighter</h4><div class="wf-picks">${FIGHTER_IDS.map((id) => {
    const f = FIGHTERS[id];
    const taker = players.find((p) => p.fighter === id && p.sessionId !== ctx.mySessionId);
    return pick(`data-fighter="${id}"`, mine === id, `${f.emoji} ${f.name}`, taker ? `Taken by ${taker.nickname}` : `${f.move} (${usesLabel(fighterUses(id, players.length))}): ${f.desc}`, taker ? "disabled" : "");
  }).join("")}</div><div class="wf-lobby-note">Didn't pick? You get a random one.</div>`;
  const addBot = ctx.isHost && state.players.size < state.maxPlayers ? `<button class="wf-add-bot" data-addbot>+ Add a computer player</button>` : "";
  container.innerHTML = `<div class="wf-lobby">
    <div class="wf-picks modes">${modes}</div>
    ${pick("data-powers", state.fighters, `Fighters ${state.fighters ? "on" : "off"}`, "Everyone gets a fighter with a special move.", dis)}
    ${fighters}
    ${addBot}
    ${ctx.isHost ? "" : '<div class="wf-lobby-note">The host picks the mode.</div>'}
    <div class="wf-saves-block"></div>
  </div>`;

  renderSaveSlots(container.querySelector<HTMLElement>(".wf-saves-block")!, room, {
    key: WF_SAVES_KEY,
    isHost: ctx.isHost,
    loadedSave: state.loadedSave,
  });
  const on = (selector: string, run: (el: HTMLElement) => void) =>
    container.querySelectorAll<HTMLElement>(selector).forEach((el) => el.addEventListener("click", () => run(el)));
  on("[data-mode]", (el) => room.send(WaterFightMsg.CONFIG, { mode: el.dataset.mode }));
  on("[data-powers]", () => room.send(WaterFightMsg.CONFIG, { fighters: !state.fighters }));
  on("[data-fighter]", (el) => room.send(WaterFightMsg.FIGHTER, { fighter: el.dataset.fighter === mine ? "" : el.dataset.fighter }));
  on("[data-addbot]", () => room.send(LobbyMsg.ADD_BOT, {}));
}

// ---- game-over summary ----

export function renderWaterFightGameSummary(
  container: HTMLElement,
  room: Room<any, BaseState>,
): void {
  const state = room.state as unknown as WaterFightState;
  const seats = [...state.seats];
  if (seats.length === 0) return;
  const winner = seats.find((s) => !s.out);
  const rows = seats
    .slice()
    .sort((a, b) => Number(b.lives) - Number(a.lives))
    .map((s) => {
      const status = !s.out ? `${s.lives} ❤️` : s.stormCloud ? "Storm Cloud" : "soaked";
      const crown = winner && s.seat === winner.seat ? "👑 " : "";
      return `<tr><td>${crown}${escapeHtml(s.nickname || `Seat ${s.seat + 1}`)}</td><td>${status}</td></tr>`;
    })
    .join("");
  container.innerHTML = `<table class="wf-summary"><tbody>${rows}</tbody></table>`;
}
