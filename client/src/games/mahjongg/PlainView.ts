/**
 * A plain working table, only for testing the rules. It's registered on development
 * servers and never shown to players. The real screens replace it.
 */
import type { Room } from "@colyseus/sdk";
import {
  LobbyMsg, MAHJONGG_CARD_IDS, MAHJONGG_CLOCKS, MAHJONGG_HANDS, MAHJONGG_LEVELS, MahjonggEngine as M, type MahjonggMine, MahjonggMsg, type MahjonggPlayer, type MahjonggState, parseEvent, parseResult, seatViewOf,
} from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import type { GameView, GameViewContext, LobbySettingsContext } from "../../framework/GameView.js";
import { hookSaveData, renderSaveSlots } from "../../framework/saveSlots.js";
import { flashToast } from "../../framework/turnAlert.js";

const SAVES = "mahjongg-saves";
const cap = (s: string) => s[0]!.toUpperCase() + s.slice(1);

export function renderPlainSettings(el: HTMLElement, room: Room<any, any>, ctx: LobbySettingsContext): void {
  const { config, loadedSave, secretCards, secretCard, players } = room.state as MahjonggState;
  const cards = [...MAHJONGG_CARD_IDS, ...(JSON.parse(secretCards) as { id: string }[]).map((c) => c.id)];
  const pick = (key: string, label: string, options: readonly (string | number | boolean)[], now: unknown) =>
    `<label style="display:block;margin:8px 0">${label} <select data-key="${key}" ${ctx.isHost ? "" : "disabled"} style="min-height:44px">${options
      .map((o) => `<option value='${JSON.stringify(o)}' ${o === now ? "selected" : ""}>${o}</option>`)
      .join("")}</select></label>`;
  el.innerHTML = `${pick("cardId", "Card", cards, config.cardId)}${pick("hands", "Hands", MAHJONGG_HANDS, config.hands)}
    ${pick("safetyNet", "Safety net", [true, false], config.safetyNet)}${pick("clock", "Clock", Object.keys(MAHJONGG_CLOCKS), config.clock)}
    ${pick("level", "Computers", MAHJONGG_LEVELS, config.level)}<p>${M.NOT_AFFILIATED}</p>${secretCard ? `<label><input type="checkbox" data-own ${(players.get(ctx.mySessionId) as MahjonggPlayer | undefined)?.hasCard ? "checked" : ""}> I own this card</label>` : ""}<div data-saves></div>`;
  el.querySelector<HTMLInputElement>("[data-own]")?.addEventListener("change", (e) => room.send(MahjonggMsg.OWN_CARD, { have: (e.target as HTMLInputElement).checked }));
  el.querySelectorAll<HTMLSelectElement>("select").forEach((s) => (s.onchange = () => room.send(MahjonggMsg.CONFIG, { [s.dataset.key!]: JSON.parse(s.value) })));
  renderSaveSlots(el.querySelector<HTMLElement>("[data-saves]")!, room, { key: SAVES, isHost: ctx.isHost, loadedSave });
}

export class PlainView implements GameView {
  private root!: HTMLElement;
  private room!: Room<any, MahjonggState>;
  private me = "";
  /** Places in the rack that are tapped. */
  private picked = new Set<number>();
  private question = "";
  private html = "";
  private help: M.Help | null = null;
  private askedHelp = "";
  private mine: MahjonggMine | null = null;
  private off: (() => void)[] = [];

  mount(root: HTMLElement, room: Room<any, any>, ctx: GameViewContext): void {
    this.root = root;
    this.room = room;
    this.me = ctx.mySessionId;
    const draw = () => this.draw();
    room.onStateChange(draw);
    this.off.push(() => room.onStateChange.remove(draw));
    this.off.push(room.onMessage(MahjonggMsg.REFUSED, (r: M.Reason) => flashToast(root, r.text)));
    this.off.push(room.onMessage(MahjonggMsg.HELP, (h: M.Help | null) => {
      this.help = h;
      this.draw();
    }));
    this.off.push(room.onMessage(MahjonggMsg.MINE, (m: MahjonggMine) => {
      this.mine = m;
      this.draw();
    }));
    hookSaveData(room, SAVES, (blob: { hand?: number }) => blob?.hand ?? 1, () => flashToast(root, "Saved"));
    root.onclick = (e) => this.click((e.target as HTMLElement).closest<HTMLElement>("[data-do]"));
    draw();
  }

  unmount(): void {
    this.root.onclick = null;
    for (const f of this.off) f();
  }

  private act(action: M.Action): void {
    this.room.send(MahjonggMsg.ACT, action);
    this.picked.clear();
  }

  private click(el: HTMLElement | null): void {
    const view = seatViewOf(this.room.state, this.me, this.mine);
    if (!el || !view) return;
    const what = el.dataset.do!;
    const tiles = [...this.picked].map((i) => view.rack[i]!);
    if (what === "tile") {
      const i = Number(el.dataset.i);
      if (!this.picked.delete(i)) this.picked.add(i);
    } else if (what === "json") this.act(JSON.parse(el.dataset.action!) as M.Action);
    else if (what === "DISCARD") tiles.length === 1 && this.act({ type: "DISCARD", tile: tiles[0]! });
    else if (what === "save") this.room.send(LobbyMsg.SAVE, {});
    else if (what === "pause") this.room.send(MahjonggMsg.PAUSE, { on: !this.room.state.pausedBy });
    else this.act({ type: what as "PASS" | "COURTESY" | "CALL" | "CHANGE", tiles });
    this.draw();
  }

  private draw(): void {
    const st = this.room.state;
    const view = seatViewOf(st, this.me, this.mine);
    if (!view) return;
    const question = [view.hand, view.phase, view.charlestonStep, view.discards.length, view.rack.length].join();
    if (question !== this.question) {
      this.question = question;
      this.picked.clear();
    }
    const name = (seat: number) => escapeHtml(view.seats[seat]?.name ?? "?");
    const button = (action: M.Action, label: string) => `<button data-do="json" data-action='${JSON.stringify(action)}'>${escapeHtml(label)}</button>`;
    const send = (type: string, label: string) => `<button data-do="${type}">${label}</button>`;
    const buttons: string[] = [];
    if (view.asked || view.answer) {
      if (view.phase === "CHARLESTON") buttons.push(send("PASS", `Pass ${M.PASSES[view.charlestonStep]!}`));
      if (view.phase === "VOTE") buttons.push(button({ type: "VOTE", again: true }, "Second Charleston"), button({ type: "VOTE", again: false }, "Stop"));
      if (view.phase === "COURTESY") buttons.push(send("COURTESY", "Courtesy pass"));
      if (view.phase === "CALL") {
        buttons.push(button({ type: "SKIP" }, "Let it go"));
        for (const tiles of M.callOptions(view)) buttons.push(button({ type: "CALL", tiles }, `Call with ${tiles.map(M.tileName).join(", ")}`));
        if (!view.options.safetyNet) buttons.push(send("CALL", "Call with the tapped tiles"));
        buttons.push(button({ type: "MAHJONGG" }, "Mah jongg"));
      }
      if (view.phase === "DRAW") buttons.push(button({ type: "DRAW" }, "Draw"));
      if (view.phase === "TURN") {
        buttons.push(send("DISCARD", "Discard"), button({ type: "MAHJONGG" }, "Mah jongg"));
        if (view.turn.via === "CALL") buttons.push(send("CHANGE", "Change the group"));
        for (const x of M.exchangeOptions(view)) buttons.push(button(x, `Take the joker from ${view.seats[x.seat]!.name}'s ${M.tileName(x.tile)}s`));
      }
      if (view.phase === "HAND_OVER") buttons.push(button({ type: "READY" }, "Ready"));
    }
    if (view.phase === "CALL" && view.window!.from !== view.seat && !view.window!.waits[view.seat]) buttons.push(button({ type: "WAIT" }, "Wait!"));
    if (view.phase === "CALL" && view.window!.from === view.seat && view.options.safetyNet) buttons.push(button({ type: "TAKE_BACK" }, "Take it back"));
    if (!view.options.safetyNet) view.seats.forEach((p, seat) => seat !== view.seat && p.exposures.length && !p.dead && buttons.push(button({ type: "CHALLENGE", seat }, `${p.name}'s hand is dead`)));
    const help = st.secretCard ? this.help : M.help(view);
    if (st.secretCard && question !== this.askedHelp) {
      this.askedHelp = question;
      this.room.send(MahjonggMsg.HELP);
    }
    const tip = help?.suggestion;
    const result = parseResult(st);
    const words = (tiles: number[]) => tiles.map(M.tileName).join(", ");
    const win = result?.win;
    const html = `<div style="padding:12px;display:grid;gap:10px;text-align:left">
      <b>Hand ${view.hand} of ${view.options.hands} · ${view.phase} · ${name(view.east)} is East · ${view.wallCount} in the wall${st.pausedBy ? " · PAUSED" : ""}</b>
      ${view.seats.map((p, i) => `<div>${view.turn.seat === i && view.phase === "TURN" ? "▶ " : ""}${name(i)}${i === view.seat ? " (you)" : ""}: ${p.score} points, ${p.count} tiles${st.seats[i]!.computer ? ", computer" : ""}${st.seats[i]!.choosing ? ", choosing" : ""}${p.dead ? ", DEAD" : ""}${p.exposures.map((e) => ` [${words(e.tiles)}]`).join("")}</div>`).join("")}
      <div>Discards: ${words(view.discards.filter((d) => d.calledBy < 0).map((d) => d.tile))}</div>
      ${view.window ? `<b>${name(view.window.from)} discarded ${M.tileName(view.window.tile)}</b>` : ""}
      ${result ? `<b>${win ? `${name(win.seat)} won with ${escapeHtml(win.handName)}${win.selfPicked ? ", self-picked" : ""}${win.jokerless ? ", jokerless" : ""}` : result.kind === "WALL" ? "Nobody won" : `Only ${name(result.alive)} is left`}: ${result.paid.join(" / ")}</b>` : ""}
      <div style="display:flex;flex-wrap:wrap;gap:6px">${view.rack.map((t, i) => `<button data-do="tile" data-i="${i}" style="${this.picked.has(i) ? "outline:3px solid var(--accent)" : ""}">${M.tileName(t)}</button>`).join("")}</div>
      <div style="display:flex;flex-wrap:wrap;gap:6px">${buttons.join("")}</div>
      ${tip ? `<div data-tip>${cap(tip.action.type.toLowerCase())}: ${escapeHtml(tip.why)} ${button(tip.action, "Do that")}</div>` : ""}
      ${(help?.hands ?? []).slice(0, 3).map((h) => `<div>${escapeHtml(h.name || h.place)} (${h.distance} away): ${escapeHtml(h.why)}${h.detail ? ` <code>${h.detail.hand.printed[0]!.map((g) => g.map((x) => x.text).join("")).join(" ")}</code> (${h.detail.hand.note}) ${h.detail.hand.concealed ? "C" : "X"} ${h.detail.hand.points}` : ""}</div>`).join("")}
      <details><summary>Last events</summary>${[...st.events].slice(-8).map((e) => `<div>${escapeHtml(JSON.stringify(parseEvent(e)))}</div>`).join("")}</details>
      <div>${send("pause", st.pausedBy ? "Go on" : "Pause")} ${st.canSave ? send("save", "Save") : "Saving is off: the server has no save key yet."}</div></div>`;
    if (html === this.html) return;
    this.html = html;
    const open = this.root.querySelector("details")?.open;
    this.root.innerHTML = html;
    if (open) this.root.querySelector("details")!.open = true;
  }
}
