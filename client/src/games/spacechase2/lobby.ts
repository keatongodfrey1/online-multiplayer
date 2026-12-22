/**
 * Space Chase lobby (hangar picks + host settings) and the end-of-game
 * summary. Rendered by the framework outside the game view, so all CSS for
 * these lives globally in style.css.
 */
import type { Room } from "@colyseus/sdk";
import {
  type BaseState,
  EndReason,
  LobbyMsg,
  SC2_ABILITIES,
  SC2_ABILITY_INFO,
  SC2_CARD_INFO,
  SC2_COLOR_INFO,
  SC2_COLOR_SCHEMES,
  SC2_SETTINGS,
  SC2_SHIP_DESIGNS,
  SC2_SHIP_INFO,
  type SC2ColorScheme,
  SC2Msg,
  type SC2Player,
  type SC2State,
} from "@backbone/shared";
import type { LobbySettingsContext } from "../../framework/GameView.js";
import { escapeAttr, escapeHtml } from "../../framework/dom.js";
import { infoButton, wireInfoButtons } from "../../framework/infoPopover.js";
import { renderSaveSlots } from "../../framework/saveSlots.js";
import { ART, shipSvg } from "./boardSvg.js";
import { openHowToPlay } from "./howToPlay.js";

export const SAVES_KEY = "spacechase2-saves";

export function colorOf(scheme: string) {
  return SC2_COLOR_INFO[scheme as SC2ColorScheme] ?? SC2_COLOR_INFO.cobalt_dart;
}
export function spaceLabel(n: number): string {
  return n <= 0 ? "Start" : n >= 100 ? "Finish" : `Space ${n}`;
}

/** An ability's picture (decorative: its name is always next to it). */
export function abilityIcon(id: string, size = 32): string {
  return id ? `<img class="sc2-icon" src="${ART}/ui/ability_${id}.webp" alt="" width="${size}" height="${size}">` : "";
}

// ---------------------------------------------------------------------------
// Lobby: hangar picks + host settings (CSS is global in style.css)
// ---------------------------------------------------------------------------

export function renderSpaceChase2LobbySettings(container: HTMLElement, room: Room<any, BaseState>, ctx: LobbySettingsContext): void {
  const state = room.state as unknown as SC2State;
  const players = [...state.players.values()] as unknown as SC2Player[];
  const me = players.find((p) => p.sessionId === ctx.mySessionId);
  const cfg = state.config;
  const others = players.filter((p) => p.sessionId !== ctx.mySessionId);
  const staged = !!state.loadedSave;

  const hangar = me && !staged ? renderHangar(me, others, cfg.abilitiesOn, cfg.duplicateAbilities) : "";

  const dis = ctx.isHost && !staged ? "" : "disabled";
  const rows = SC2_SETTINGS.filter((s) => s.kind !== "cardList")
    .map((s) => {
      let valueText = "";
      let control = "";
      if (s.kind === "bool") {
        const on = (cfg as unknown as Record<string, boolean>)[s.key] === true;
        control = `<button class="sc2-toggle ${on ? "on" : ""}" data-toggle="${s.key}" ${dis} aria-pressed="${on}">${on ? "On" : "Off"}</button>`;
      } else {
        if (s.kind === "number") valueText = String((cfg as unknown as Record<string, number>)[s.key]);
        else {
          const raw = s.key === "deckReshuffles" ? (cfg.deckReshuffles < 0 ? "unlimited" : cfg.deckReshuffles) : (cfg as unknown as Record<string, unknown>)[s.key];
          valueText = s.options.find((o) => o.value === raw)?.label ?? String(raw);
        }
        control = `<span class="wf-stepper">
          <button data-step="${s.key}" data-dir="-1" ${dis} aria-label="Less ${escapeAttr(s.label)}">−</button>
          <b class="wf-val">${escapeHtml(valueText)}</b>
          <button data-step="${s.key}" data-dir="1" ${dis} aria-label="More ${escapeAttr(s.label)}">+</button>
        </span>`;
      }
      return `<div class="wf-setrow"><span class="wf-setlabel">${escapeHtml(s.label)}${infoButton(s.hint, s.label)}</span>${control}</div>`;
    })
    .join("");

  const off = new Set([...cfg.disabledCards]);
  const cards = Object.values(SC2_CARD_INFO)
    .sort((a, b) => a.id - b.id)
    .map(
      (c) =>
        `<button class="sc2-cardchip ${off.has(c.id) ? "off" : ""}" data-card="${c.id}" ${dis} aria-pressed="${!off.has(c.id)}">${escapeHtml(c.name)}${c.copies > 1 ? ` ×${c.copies}` : ""}</button>`,
    )
    .join("");
  const cardEditor = `<details class="sc2-cardeditor"><summary>Card editor (${41 - off.size} of 41 cards on)${infoButton("Tap a card to turn it on or off. Turning off 6-7 removes both copies.", "Card editor")}</summary><div class="sc2-cardgrid">${cards}</div></details>`;

  const bots = players.filter((p) => p.isBot);
  const botRows = bots
    .map(
      (b) => `<div class="sc2-botrow"><span><img class="sc2-icon" src="${ART}/ui/icon_cpu.png" alt="" width="32" height="32"> ${escapeHtml(b.nickname)}</span>
      <button class="sc2-framebtn sc2-botlevel ${b.botLevel === "sneaky" ? "on" : ""}" data-botlevel="${escapeAttr(b.sessionId)}" ${ctx.isHost ? "" : "disabled"}>${b.botLevel === "sneaky" ? "Sneaky" : "Easy"}</button></div>`,
    )
    .join("");
  const seatsLeft = state.maxPlayers - state.players.size;
  const addBots =
    ctx.isHost && seatsLeft > 0 && !staged
      ? `<div class="sc2-btns"><button class="sc2-framebtn" data-addbot="easy">+ Easy computer</button><button class="sc2-framebtn" data-addbot="sneaky">+ Sneaky computer</button></div>`
      : "";

  container.innerHTML = `<div class="sc2-lobby">
    <div class="sc2-brand"><img src="${ART}/ui/logo.webp" alt="Space Chase" width="1000" height="350">
      <button class="sc2-howtobtn" data-howto-open aria-label="How to play"></button></div>
    ${hangar}
    <h3 class="sc2-h">Game settings</h3>
    <div class="wf-setgrid">${rows}</div>
    ${cardEditor}
    ${botRows ? `<div class="sc2-bots">${botRows}</div>` : ""}
    ${addBots}
    ${ctx.isHost ? "" : '<div class="wf-lobby-note">The host sets the game settings.</div>'}
    <div class="sc2-saves-block"></div>
  </div>`;
  wireInfoButtons(container);
  container.querySelector<HTMLElement>("[data-howto-open]")!.addEventListener("click", (ev) => openHowToPlay(ev.currentTarget as HTMLElement));
  // The shared lobby decorates these two with emoji, which clash with the pixel art.
  const screen = container.closest(".lobby-screen");
  for (const [sel, words] of [[".lobby-invite-h", "Invite your friends"], [".lobby-copy", "Copy link"]] as const) {
    const el = screen?.querySelector(sel);
    if (el) el.textContent = words;
  }
  renderSaveSlots(container.querySelector<HTMLElement>(".sc2-saves-block")!, room, { key: SAVES_KEY, isHost: ctx.isHost, loadedSave: state.loadedSave });

  const sendConfig = (key: string, value: unknown) => room.send(SC2Msg.CONFIG, { key, value });
  container.querySelectorAll<HTMLButtonElement>("[data-pick]").forEach((btn) =>
    btn.addEventListener("click", () => room.send(SC2Msg.PICK, { [btn.dataset.pick!]: btn.dataset.value })),
  );
  if (ctx.isHost) {
    container.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const s = SC2_SETTINGS.find((x) => x.key === btn.dataset.step);
        const c = (room.state as unknown as SC2State).config;
        const dir = Number(btn.dataset.dir);
        if (!s) return;
        if (s.kind === "number") {
          const cur = (c as unknown as Record<string, number>)[s.key]!;
          const next = Math.min(s.max, Math.max(s.min, cur + dir * s.step));
          if (next !== cur) sendConfig(s.key, next);
        } else if (s.kind === "choice") {
          const raw = s.key === "deckReshuffles" ? (c.deckReshuffles < 0 ? "unlimited" : c.deckReshuffles) : (c as unknown as Record<string, unknown>)[s.key];
          const i = s.options.findIndex((o) => o.value === raw);
          const j = Math.min(s.options.length - 1, Math.max(0, i + dir));
          if (j !== i) sendConfig(s.key, s.options[j]!.value);
        }
      }),
    );
    container.querySelectorAll<HTMLButtonElement>("[data-toggle]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const key = btn.dataset.toggle!;
        sendConfig(key, !(room.state as unknown as SC2State).config[key as "abilitiesOn"]);
      }),
    );
    container.querySelectorAll<HTMLButtonElement>("[data-card]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const id = Number(btn.dataset.card);
        const cur = new Set([...(room.state as unknown as SC2State).config.disabledCards]);
        if (cur.has(id)) cur.delete(id);
        else cur.add(id);
        sendConfig("disabledCards", [...cur]);
      }),
    );
    container.querySelectorAll<HTMLButtonElement>("[data-botlevel]").forEach((btn) =>
      btn.addEventListener("click", () => {
        const bot = (room.state as unknown as SC2State).players.get(btn.dataset.botlevel!) as unknown as SC2Player | undefined;
        if (bot) room.send(SC2Msg.PICK, { sessionId: bot.sessionId, botLevel: bot.botLevel === "sneaky" ? "easy" : "sneaky" });
      }),
    );
    container.querySelectorAll<HTMLButtonElement>("[data-addbot]").forEach((btn) =>
      btn.addEventListener("click", () => room.send(LobbyMsg.ADD_BOT, { level: btn.dataset.addbot })),
    );
  }
}

function renderHangar(me: SC2Player, others: SC2Player[], abilitiesOn: boolean, dupes: boolean): string {
  const takenColors = new Map(others.map((p) => [p.colorScheme, p.nickname]));
  const takenAbilities = new Map(others.map((p) => [p.ability, p.nickname]));
  const designs = SC2_SHIP_DESIGNS.map(
    (d) =>
      `<button class="sc2-chip sc2-shippick ${me.shipDesign === d ? "picked" : ""}" data-pick="shipDesign" data-value="${d}" aria-pressed="${me.shipDesign === d}"><svg viewBox="-34 -34 68 68" aria-hidden="true">${shipSvg(d, me.colorScheme)}</svg>${escapeHtml(SC2_SHIP_INFO[d].label)}</button>`,
  ).join("");
  const colors = SC2_COLOR_SCHEMES.map((c) => {
    const info = SC2_COLOR_INFO[c];
    const by = takenColors.get(c);
    const label = by ? `${info.label} (taken by ${by})` : info.label;
    return `<button class="sc2-colorchip ${me.colorScheme === c ? "picked" : ""}" data-pick="colorScheme" data-value="${c}" ${by ? "disabled" : ""}
      aria-pressed="${me.colorScheme === c}" aria-label="${escapeAttr(label)}"><span class="sc2-swatch" style="background:${info.primary};border-color:${info.sub}"></span><span>${escapeHtml(info.label)}</span></button>`;
  }).join("");
  const abilities = abilitiesOn
    ? SC2_ABILITIES.map((a) => {
        const info = SC2_ABILITY_INFO[a];
        const by = !dupes ? takenAbilities.get(a) : undefined;
        return `<span class="sc2-abilitypick"><button class="sc2-chip sc2-abilitychip ${me.ability === a ? "picked" : ""}" data-pick="ability" data-value="${a}" ${by ? "disabled" : ""}
          aria-pressed="${me.ability === a}" aria-label="${escapeAttr(by ? `${info.label} (taken by ${by})` : info.label)}">${abilityIcon(a, 44)}<span>${escapeHtml(info.label)}</span></button>${infoButton(info.desc, info.label)}</span>`;
      }).join("")
    : "";
  const shipName = SC2_SHIP_INFO[me.shipDesign as keyof typeof SC2_SHIP_INFO]?.label ?? "";
  const colorName = SC2_COLOR_INFO[me.colorScheme as SC2ColorScheme]?.label ?? "";
  // The painted hangar: your ship in the big bay, everyone else in the five small ones.
  const bays = others
    .slice(0, 5)
    .map((p, i) => `<div class="sc2-hbay b${i + 1}"><svg viewBox="-36 -36 72 72" aria-hidden="true">${shipSvg(p.shipDesign, p.colorScheme)}</svg><span>${escapeHtml(p.nickname)}</span></div>`)
    .join("");
  return `<div class="sc2-hangar">
    <div class="sc2-hangarpic" aria-label="Select ship" role="group">
      <div class="sc2-hbay me"><svg viewBox="-36 -36 72 72" class="sc2-bayship" role="img" aria-label="${escapeAttr(`${shipName} in ${colorName}`)}">${shipSvg(me.shipDesign, me.colorScheme)}</svg></div>${bays}
    </div>
    <div class="sc2-plate"><b>${escapeHtml(shipName)}</b> ${escapeHtml(colorName)}</div>
    <h3 class="sc2-h">Ship</h3><div class="sc2-chips sc2-shipgrid">${designs}</div>
    <h3 class="sc2-h">Color</h3><div class="sc2-chips">${colors}</div>
    ${abilitiesOn ? `<h3 class="sc2-h">Ability</h3><div class="sc2-chips sc2-abilitygrid">${abilities}</div>` : ""}
  </div>`;
}

// ---------------------------------------------------------------------------
// Game-over summary (ended screen)
// ---------------------------------------------------------------------------

export function renderSpaceChase2GameSummary(container: HTMLElement, room: Room<any, BaseState>): void {
  const state = room.state as unknown as SC2State;
  const ships = [...(state.ships ?? [])];
  if (ships.length === 0) return;
  const order = state.result?.standings?.length ? [...state.result.standings] : ships.sort((a, b) => b.position - a.position).map((s) => s.id);
  const abandoned = state.endReason === EndReason.ABANDONED;
  const placed = order.map((id) => ships.find((x) => x.id === id)).filter((s) => !!s);
  // The top four stand on the painted podium; the list below has everyone.
  const podium = abandoned
    ? ""
    : `<div class="sc2-podium" aria-hidden="true">${placed
        .slice(0, 4)
        .map((s, i) => `<div class="sc2-stand p${i + 1}">${i === 0 ? `<img src="${ART}/ui/ui_crown.png" alt="" width="128" height="96">` : ""}<svg viewBox="-36 -36 72 72">${shipSvg(s.shipDesign, s.colorScheme)}</svg></div>`)
        .join("")}</div>`;
  const rows = placed
    .map(
      (s, i) => `<li class="sc2-shiprow"><div class="sc2-tagbar"><svg viewBox="-34 -34 68 68" class="sc2-rowship" aria-hidden="true">${shipSvg(s.shipDesign, s.colorScheme)}</svg>
        <b class="sc2-shipname">${i + 1}. ${escapeHtml(s.nickname)}</b>
        <span class="sc2-pos">${escapeHtml(spaceLabel(s.position))}</span></div></li>`,
    )
    .join("");
  container.innerHTML = `<div class="sc2-summary">${podium}<ul class="sc2-ships">${rows}</ul></div>`;
}
