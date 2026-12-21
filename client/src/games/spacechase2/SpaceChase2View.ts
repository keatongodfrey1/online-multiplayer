/**
 * Space Chase (v2) in-game view + lobby hangar/settings + game-over summary.
 *
 * Phase 2 view: every rule, prompt and moment works and is shown, on a
 * placeholder board (a numbered 10 x 10 track). Phase 3 swaps in the pixel-art
 * board, ships and screens; the data flow here stays the same.
 *
 * Renders from room.state only and sends SC2Msg.ACTION for every decision.
 * Show, don't hide: each public event is read out in a banner (queued, paced by
 * the game speed); a drawn card opens a card panel (the drawer taps OK,
 * everyone else's closes on its own); the winner gets a held reveal before the
 * standings. The Satellite peek arrives privately (SC2Msg.PEEK) and is shown
 * only to the drawer.
 */
import type { Room } from "@colyseus/sdk";
import {
  type BaseState,
  EndReason,
  LobbyMsg,
  SC2_ABILITIES,
  SC2_ABILITY_INFO,
  SC2_CARD_INFO,
  SC2_CARD_KEY_BY_ID,
  SC2_COLOR_INFO,
  SC2_COLOR_SCHEMES,
  SC2_SETTINGS,
  SC2_SHIP_DESIGNS,
  SC2_SHIP_INFO,
  SC2_WARP_SWAP_RANGE,
  type SC2AbilityId,
  type SC2ColorScheme,
  type SC2Event,
  SC2Msg,
  type SC2PeekPayload,
  type SC2Player,
  type SC2Ship,
  type SC2ShipDesign,
  type SC2State,
} from "@backbone/shared";
import type { GameView, GameViewContext, LobbySettingsContext } from "../../framework/GameView.js";
import { escapeAttr, escapeHtml } from "../../framework/dom.js";
import { infoButton, wireInfoButtons } from "../../framework/infoPopover.js";
import { hookSaveData, renderSaveSlots } from "../../framework/saveSlots.js";
import { flashToast, isMuted, setMuted, turnChime } from "../../framework/turnAlert.js";

const SAVES_KEY = "spacechase2-saves";
const saveTurnLabel = (blob: any) => Math.max(1, Number(blob?.engine?.round) || 1);

/** How long each banner line stays up, by game speed. */
const BANNER_MS: Record<string, number> = { normal: 2400, fast: 1500, turbo: 800 };
const BANNER_QUEUE_CAP = 6;
/** Watchers' card panel closes on its own after this; the drawer taps OK. */
const CARD_AUTO_CLOSE_MS = 2600;
const CARD_SAFETY_MS = 12_000;
const DIE = ["", "⚀", "⚁", "⚂", "⚃", "⚄", "⚅"];

function cardInfo(id: number) {
  const key = SC2_CARD_KEY_BY_ID[id];
  return key ? SC2_CARD_INFO[key] : undefined;
}
function colorOf(scheme: string) {
  return SC2_COLOR_INFO[scheme as SC2ColorScheme] ?? SC2_COLOR_INFO.cobalt_dart;
}
function spaceLabel(n: number): string {
  return n <= 0 ? "Start" : n >= 100 ? "Finish" : `Space ${n}`;
}

export class SpaceChase2View implements GameView {
  private root!: HTMLElement;
  private room!: Room<any, BaseState>;
  private me = "";
  private gameEl!: HTMLElement;
  private cardHost!: HTMLElement;
  private resultHost!: HTMLElement;
  private unbinds: (() => void)[] = [];
  private tick?: ReturnType<typeof setInterval>;
  private lastSeq = 0;
  private wasMyMove = false;
  private peek: SC2PeekPayload | null = null;
  /** The drawer's working order for the Satellite (indexes into peek.peek). */
  private peekOrder: number[] = [];
  /** Space Kraken "spread": the ships picked so far. */
  private picked = new Set<string>();
  private bannerQueue: { text: string; dice: number[] }[] = [];
  private bannerTimer?: ReturnType<typeof setTimeout>;
  private bannerNow: { text: string; dice: number[] } | null = null;
  private cardTimer?: ReturnType<typeof setTimeout>;
  private lastDice: { who: string; dice: number[]; total: number } | null = null;

  private get state(): SC2State {
    return this.room.state as unknown as SC2State;
  }

  mount(root: HTMLElement, room: Room<any, BaseState>, ctx: GameViewContext): void {
    this.root = root;
    this.room = room;
    this.me = ctx.mySessionId;
    root.innerHTML = `<div class="sc2"></div><div class="sc2-card-host"></div><div class="sc2-result-host"></div>`;
    this.gameEl = root.querySelector<HTMLElement>(".sc2")!;
    this.cardHost = root.querySelector<HTMLElement>(".sc2-card-host")!;
    this.resultHost = root.querySelector<HTMLElement>(".sc2-result-host")!;
    // Prime on the newest event so a refresh/remount never replays history.
    this.lastSeq = this.maxSeq();
    this.gameEl.addEventListener("click", this.onClick);
    this.cardHost.addEventListener("click", this.onClick);
    this.resultHost.addEventListener("click", this.onClick);
    this.room.onStateChange(this.onState);
    this.unbinds.push(
      this.room.onMessage(SC2Msg.PEEK, (p: SC2PeekPayload) => {
        this.peek = p;
        this.peekOrder = p.peek.map((_, i) => i);
        this.render();
      }),
    );
    hookSaveData(room, SAVES_KEY, saveTurnLabel, () => flashToast(this.root, "Game saved ✓"));
    this.tick = setInterval(() => this.updateCountdown(), 500);
    this.render();
  }

  unmount(): void {
    this.room?.onStateChange.remove(this.onState);
    for (const u of this.unbinds) u();
    this.unbinds = [];
    if (this.tick) clearInterval(this.tick);
    if (this.bannerTimer) clearTimeout(this.bannerTimer);
    if (this.cardTimer) clearTimeout(this.cardTimer);
    this.gameEl?.removeEventListener("click", this.onClick);
    this.cardHost?.removeEventListener("click", this.onClick);
    this.resultHost?.removeEventListener("click", this.onClick);
  }

  private onState = (): void => {
    this.consumeEvents();
    this.render();
  };

  // ---- identity helpers ----

  private ships(): SC2Ship[] {
    return [...(this.state.ships ?? [])];
  }
  private ship(id: string): SC2Ship | undefined {
    return this.ships().find((s) => s.id === id);
  }
  private myShip(): SC2Ship | undefined {
    return this.ships().find((s) => s.sessionId === this.me);
  }
  private name(id: string): string {
    return this.ship(id)?.nickname ?? "?";
  }
  private maxSeq(): number {
    let m = 0;
    for (const e of this.state.events ?? []) m = Math.max(m, e.seq);
    return m;
  }
  private speed(): string {
    return this.state.config?.gameSpeed || "normal";
  }

  // ---- events -> banner + card panel ----

  private consumeEvents(): void {
    const fresh = [...(this.state.events ?? [])].filter((e) => e.seq > this.lastSeq);
    if (fresh.length === 0) return;
    this.lastSeq = fresh[fresh.length - 1]!.seq;
    // Burst after a reconnect: don't replay a storm, just show where things stand.
    const show = fresh.length > 12 ? fresh.slice(-1) : fresh;
    for (const e of show) this.onEvent(e);
  }

  private onEvent(e: SC2Event): void {
    if (e.type === "DICE" || e.type === "ROLLOFF_ROLL") {
      this.lastDice = { who: e.player, dice: [...e.dice], total: e.amount };
    }
    if (e.type === "CARD_DRAWN") this.showCard(e);
    if (e.type === "SATELLITE_REORDERED" && e.player === this.myShip()?.id) this.peek = null;
    // Turn starts are implied by the status line; everything else gets a banner.
    if (e.type === "TURN_START" && e.detail === "normal") return;
    this.bannerQueue.push({ text: e.text, dice: e.type === "DICE" || e.type === "ROLLOFF_ROLL" ? [...e.dice] : [] });
    while (this.bannerQueue.length > BANNER_QUEUE_CAP) this.bannerQueue.shift();
    if (!this.bannerNow) this.nextBanner();
  }

  private nextBanner(): void {
    this.bannerNow = this.bannerQueue.shift() ?? null;
    this.paintBanner();
    if (!this.bannerNow) return;
    this.bannerTimer = setTimeout(() => this.nextBanner(), BANNER_MS[this.speed()] ?? BANNER_MS.normal);
  }

  private paintBanner(): void {
    const el = this.gameEl.querySelector<HTMLElement>(".sc2-banner");
    if (!el) return;
    const b = this.bannerNow;
    el.innerHTML = b
      ? `${b.dice.length ? `<span class="sc2-dice">${b.dice.map((d) => DIE[d] ?? d).join(" ")}</span>` : ""}<span>${escapeHtml(b.text)}</span>`
      : `<span class="muted">${escapeHtml(this.statusLine())}</span>`;
    el.classList.toggle("live", !!b);
  }

  private showCard(e: SC2Event): void {
    const info = cardInfo(e.card);
    if (!info) return;
    const mine = e.player === this.myShip()?.id;
    this.cardHost.dataset.key = String(e.seq);
    this.cardHost.innerHTML = `<div class="sc2-modal-backdrop">
      <div class="sc2-modal sc2-cardpanel" role="dialog" aria-label="${escapeAttr(info.name)}">
        <div class="sc2-cardpanel-who">${escapeHtml(this.name(e.player))} drew</div>
        <div class="sc2-cardpanel-name">${escapeHtml(info.name)}</div>
        <div class="sc2-cardpanel-text">${escapeHtml(info.text)}</div>
        ${mine ? `<button data-act="card-ok">OK</button>` : ""}
      </div></div>`;
    if (this.cardTimer) clearTimeout(this.cardTimer);
    this.cardTimer = setTimeout(() => this.closeCard(), mine ? CARD_SAFETY_MS : CARD_AUTO_CLOSE_MS);
  }

  private closeCard(): void {
    if (this.cardTimer) clearTimeout(this.cardTimer);
    this.cardHost.innerHTML = "";
    delete this.cardHost.dataset.key;
  }

  // ---- input ----

  private onClick = (ev: Event): void => {
    const btn = (ev.target as HTMLElement).closest<HTMLElement>("[data-act]");
    if (!btn || (btn as HTMLButtonElement).disabled) return;
    const act = btn.dataset.act!;
    const send = (payload: object) => this.room.send(SC2Msg.ACTION, payload);
    switch (act) {
      case "rolloff":
        return send({ type: "ROLLOFF" });
      case "roll":
        return send({ type: "ROLL" });
      case "afterburner":
        return send({ type: "ROLL", afterburner: true });
      case "draw":
        return send({ type: "DRAW" });
      case "ability":
        return send({ type: "ABILITY", ability: btn.dataset.ability, ...(btn.dataset.target ? { targetId: btn.dataset.target } : {}) });
      case "choose":
        return send({ type: "CHOOSE_PLAYER", targetId: btn.dataset.target });
      case "toggle-pick": {
        const id = btn.dataset.target!;
        if (this.picked.has(id)) this.picked.delete(id);
        else if (this.picked.size < this.state.prompt.count) this.picked.add(id);
        return this.render();
      }
      case "confirm-picks":
        send({ type: "CHOOSE_PLAYERS", targetIds: [...this.picked] });
        this.picked.clear();
        return;
      case "option":
        return send({ type: "CHOOSE_OPTION", option: btn.dataset.option });
      case "peek-up":
      case "peek-down": {
        const i = Number(btn.dataset.index);
        const j = act === "peek-up" ? i - 1 : i + 1;
        if (j < 0 || j >= this.peekOrder.length) return;
        [this.peekOrder[i], this.peekOrder[j]] = [this.peekOrder[j]!, this.peekOrder[i]!];
        return this.render();
      }
      case "peek-done":
        return send({ type: "REORDER", order: this.peekOrder.slice() });
      case "shield":
        return send({ type: "SHIELD", answer: btn.dataset.answer });
      case "card-ok":
        return this.closeCard();
      case "continue":
        return this.room.send(SC2Msg.CONTINUE, {});
      case "save":
        return this.room.send(LobbyMsg.SAVE, {});
      case "mute":
        setMuted(!isMuted());
        return this.render();
    }
  };

  // ---- render ----

  private isMyMove(): boolean {
    const mine = this.myShip();
    if (!mine) return false;
    if (this.state.result?.pending) return false;
    if (this.state.gamePhase === "rolloff") return [...this.state.rolloffPending].includes(mine.id);
    return this.state.prompt.kind !== "" && this.state.prompt.playerId === mine.id;
  }

  private statusLine(): string {
    const s = this.state;
    if (s.gamePhase === "rolloff") return "Roll-off: highest roll goes first.";
    if (s.gamePhase === "over") return "Race over!";
    const cur = this.ship(s.currentPlayer);
    return cur ? `Round ${s.round} of ${s.config.turnLimit} · ${cur.nickname}'s turn` : "";
  }

  private render(): void {
    if (!this.gameEl) return;
    const myMove = this.isMyMove();
    if (myMove && !this.wasMyMove) {
      turnChime();
      flashToast(this.root, "Your turn!");
    }
    this.wasMyMove = myMove;
    if (this.state.prompt.kind !== "choose_players") this.picked.clear();

    const isHost = this.state.hostSessionId === this.me;
    this.gameEl.innerHTML = `
      <div class="sc2-main">
        <div class="sc2-banner" aria-live="polite"></div>
        ${this.renderBoard()}
      </div>
      <div class="sc2-side">
        <div class="sc2-topbar">
          <span class="sc2-status">${escapeHtml(this.statusLine())}</span>
          <span class="sc2-topbtns">
            ${isHost && this.state.gamePhase === "playing" && !this.state.result.pending ? `<button class="subtle sc2-ic" data-act="save" aria-label="Save game">💾</button>` : ""}
            <button class="subtle sc2-ic" data-act="mute" aria-label="${isMuted() ? "Turn sounds on" : "Turn sounds off"}">${isMuted() ? "🔕" : "🔔"}</button>
          </span>
        </div>
        <div class="sc2-prompt ${myMove ? "mine" : ""}">${this.renderPrompt()}<div class="sc2-countdown"></div></div>
        ${this.renderLastRoll()}
        ${this.renderShips()}
        ${this.renderDeck()}
        ${this.renderLog()}
      </div>`;
    wireInfoButtons(this.gameEl);
    this.paintBanner();
    this.updateCountdown();
    this.renderResult();
  }

  /** Placeholder track: 10 x 10, snaking up from space 1 (bottom left) to 100. */
  private renderBoard(): string {
    const tubes = new Map<number, number>();
    const holes = new Map<number, number>();
    for (const l of this.state.tubes ?? []) tubes.set(l.from, l.to);
    for (const l of this.state.holes ?? []) holes.set(l.from, l.to);
    const shipsAt = new Map<number, SC2Ship[]>();
    for (const s of this.ships()) {
      const list = shipsAt.get(s.position) ?? [];
      list.push(s);
      shipsAt.set(s.position, list);
    }
    const token = (s: SC2Ship) => {
      const c = colorOf(s.colorScheme);
      const me = s.sessionId === this.me ? " me" : "";
      const turn = s.id === this.state.currentPlayer ? " turn" : "";
      return `<span class="sc2-token${me}${turn}" style="background:${c.primary};border-color:${c.sub}" aria-label="${escapeAttr(s.nickname)}">${escapeHtml(s.nickname.slice(0, 1).toUpperCase())}</span>`;
    };
    const cells: string[] = [];
    for (let row = 9; row >= 0; row--) {
      const nums = Array.from({ length: 10 }, (_, k) => row * 10 + k + 1);
      if (row % 2 === 1) nums.reverse();
      for (const n of nums) {
        const t = tubes.get(n);
        const h = holes.get(n);
        const cls = t ? "tube" : h ? "hole" : n === 100 ? "finish" : "";
        const mark = t ? `<span class="sc2-mark">🚀${t}</span>` : h ? `<span class="sc2-mark">🕳️${h}</span>` : "";
        const here = shipsAt.get(n) ?? [];
        cells.push(`<div class="sc2-cell ${cls}"><span class="sc2-num">${n}</span>${mark}<span class="sc2-tokens">${here.map(token).join("")}</span></div>`);
      }
    }
    const atStart = shipsAt.get(0) ?? [];
    return `<div class="sc2-board-wrap">
      <div class="sc2-board" role="img" aria-label="Race track, spaces 1 to 100">${cells.join("")}</div>
      <div class="sc2-start"><b>Start</b> ${atStart.map(token).join("") || '<span class="muted">empty</span>'}</div>
      <div class="sc2-legend muted">🚀 boost tube (forward) · 🕳️ black hole (back) · placeholder board, art comes next</div>
    </div>`;
  }

  private renderLastRoll(): string {
    const d = this.lastDice;
    if (!d) return "";
    return `<div class="sc2-lastroll"><span class="sc2-dice">${d.dice.map((x) => DIE[x] ?? x).join(" ")}</span> ${escapeHtml(this.name(d.who))} rolled ${d.total}</div>`;
  }

  private renderShips(): string {
    const order = this.state.turnOrder.length ? [...this.state.turnOrder] : this.ships().map((s) => s.id);
    const rows = order.map((id) => {
      const s = this.ship(id);
      if (!s) return "";
      const c = colorOf(s.colorScheme);
      const ab = s.ability ? SC2_ABILITY_INFO[s.ability as SC2AbilityId] : undefined;
      const badges = [
        s.shield ? `<span class="badge ok">🛡️ Shield</span>` : "",
        s.spaceSuit ? `<span class="badge ok">🧑‍🚀 Suit</span>` : "",
        s.lostTurns ? `<span class="badge warn">⏸ ${s.lostTurns} lost</span>` : "",
        s.extraTurns ? `<span class="badge">⏩ ${s.extraTurns} extra</span>` : "",
        s.isBot ? `<span class="badge">🤖 ${s.botLevel === "sneaky" ? "Sneaky" : "Easy"}</span>` : "",
        s.autopilot ? `<span class="badge warn">🤖 Autopilot</span>` : "",
      ].join("");
      const rolls = this.state.gamePhase === "rolloff" && s.rolloffRolls.length ? ` · rolled ${[...s.rolloffRolls].join(", ")}` : "";
      const abText = ab ? `${ab.label}${ab.uses !== null ? ` (${s.abilityUses} left)` : ""}` : "";
      return `<li class="sc2-shiprow ${s.id === this.state.currentPlayer ? "turn" : ""} ${s.sessionId === this.me ? "me" : ""}">
        <span class="sc2-swatch" style="background:${c.primary};border-color:${c.sub}"></span>
        <span class="sc2-shipname"><b>${escapeHtml(s.nickname)}</b> <span class="muted">${escapeHtml(SC2_SHIP_INFO[s.shipDesign as SC2ShipDesign]?.label ?? "")}${rolls}</span>
          ${ab ? `<span class="sc2-ability">${escapeHtml(abText)}${infoButton(ab.desc, ab.label)}</span>` : ""}
          <span class="sc2-badges">${badges}</span></span>
        <span class="sc2-pos">${escapeHtml(spaceLabel(s.position))}</span>
      </li>`;
    });
    return `<ul class="sc2-ships">${rows.join("")}</ul>`;
  }

  private renderDeck(): string {
    const s = this.state;
    const top = cardInfo(s.topDiscard);
    const left = s.config.deckReshuffles < 0 ? "unlimited" : String(Math.max(0, s.config.deckReshuffles - s.reshufflesUsed));
    return `<div class="sc2-deck">
      <span>🂠 Deck: <b>${s.deckCount}</b>${s.deckEmpty ? " (empty: dice only)" : ""} · reshuffles left: ${left}</span>
      ${top ? `<span class="muted">Last card: ${escapeHtml(top.name)}${infoButton(top.text, top.name)}</span>` : ""}
    </div>`;
  }

  private renderLog(): string {
    const lines = [...(this.state.log ?? [])].slice(-12).reverse();
    return `<details class="sc2-log"><summary>Game log</summary><ol>${lines.map((l) => `<li>${escapeHtml(l)}</li>`).join("")}</ol></details>`;
  }

  private renderPrompt(): string {
    const s = this.state;
    const mine = this.myShip();
    if (s.result?.pending) return `<p>The race is over!</p>`;
    if (s.gamePhase === "rolloff") {
      const waiting = [...s.rolloffPending];
      if (mine && waiting.includes(mine.id)) {
        return `<p><b>Roll to see who goes first.</b> Highest roll starts; ties roll again.</p><button class="primary" data-act="rolloff">🎲 Roll</button>`;
      }
      return `<p>Waiting for ${escapeHtml(waiting.map((id) => this.name(id)).join(", "))} to roll…</p>`;
    }
    const pr = s.prompt;
    if (!pr.kind) return `<p class="muted">…</p>`;
    const actor = this.name(pr.playerId);
    if (!mine || pr.playerId !== mine.id) return `<p>Waiting for <b>${escapeHtml(actor)}</b> ${this.waitingVerb(pr.kind)}…</p>`;
    const card = cardInfo(pr.card);
    const cardLine = card ? `<p class="sc2-prompt-card"><b>${escapeHtml(card.name)}:</b> ${escapeHtml(card.text)}</p>` : "";
    switch (pr.kind) {
      case "action":
        return `<p><b>Your turn.</b> Roll the dice or draw a card.</p>
          <div class="sc2-btns">
            <button class="primary" data-act="roll">🎲 Roll dice</button>
            <button data-act="draw" ${s.deckEmpty ? "disabled" : ""}>🂠 Draw a card</button>
            ${this.afterburnerButton(mine)}
          </div>${this.freeAbilityButtons(mine)}`;
      case "roll":
        return `${cardLine}<p>Now roll the dice.</p><div class="sc2-btns"><button class="primary" data-act="roll">🎲 Roll dice</button>${this.afterburnerButton(mine)}</div>`;
      case "choose_player": {
        const eligible = [...pr.eligible];
        const btns = eligible
          .map((id) => {
            const label =
              id === mine.id
                ? pr.destination
                  ? `Go myself to space ${pr.destination}`
                  : "Me"
                : pr.destination
                  ? `Send ${this.name(id)} to space ${pr.destination}`
                  : this.name(id);
            return `<button data-act="choose" data-target="${escapeAttr(id)}">${escapeHtml(label)} <span class="muted">(${escapeHtml(spaceLabel(this.ship(id)?.position ?? 0))})</span></button>`;
          })
          .join("");
        return `${cardLine}<p>Pick a player.</p><div class="sc2-btns col">${btns}</div>`;
      }
      case "choose_players": {
        const btns = [...pr.eligible]
          .map(
            (id) =>
              `<button data-act="toggle-pick" data-target="${escapeAttr(id)}" class="${this.picked.has(id) ? "picked" : ""}" aria-pressed="${this.picked.has(id)}">${this.picked.has(id) ? "✓ " : ""}${escapeHtml(id === mine.id ? "Me" : this.name(id))}</button>`,
          )
          .join("");
        return `${cardLine}<p>Pick ${pr.count} player${pr.count === 1 ? "" : "s"} to lose a turn (${this.picked.size}/${pr.count}).</p>
          <div class="sc2-btns">${btns}</div>
          <button class="primary" data-act="confirm-picks" ${this.picked.size === pr.count ? "" : "disabled"}>Confirm</button>`;
      }
      case "choose_option": {
        const label = (o: string) =>
          o === "spread" ? "3 players lose a turn" : o === "focus" ? "1 player loses 3 turns" : `Send ${this.name(pr.targetId)} to space ${o}`;
        return `${cardLine}<p>Choose one.</p><div class="sc2-btns col">${[...pr.options]
          .map((o) => `<button data-act="option" data-option="${escapeAttr(o)}">${escapeHtml(label(o))}</button>`)
          .join("")}</div>`;
      }
      case "reorder": {
        if (!this.peek) return `${cardLine}<p>Looking at the next cards…</p>`;
        const rows = this.peekOrder
          .map((pi, i) => {
            const c = cardInfo(this.peek!.peek[pi]!);
            return `<li><span class="sc2-peek-n">${i + 1}</span><span class="sc2-peek-name">${escapeHtml(c?.name ?? "?")}${c ? infoButton(c.text, c.name) : ""}</span>
              <button class="sc2-ic" data-act="peek-up" data-index="${i}" ${i === 0 ? "disabled" : ""} aria-label="Move up">▲</button>
              <button class="sc2-ic" data-act="peek-down" data-index="${i}" ${i === this.peekOrder.length - 1 ? "disabled" : ""} aria-label="Move down">▼</button></li>`;
          })
          .join("");
        return `${cardLine}<p><b>Secret!</b> Only you see these. Put them in order: #1 is drawn next.</p>
          <ol class="sc2-peek">${rows}</ol><button class="primary" data-act="peek-done">Done, then roll</button>`;
      }
      case "shield":
        return `<p><b>${escapeHtml(this.threatText())}</b></p><p>Use your Shield Generator to block it, or keep it for later?</p>
          <div class="sc2-btns"><button class="primary" data-act="shield" data-answer="block">🛡️ Block it</button>
          <button data-act="shield" data-answer="keep">Keep my shield</button></div>`;
    }
    return "";
  }

  private waitingVerb(kind: string): string {
    switch (kind) {
      case "action":
        return "to roll or draw";
      case "roll":
        return "to roll";
      case "shield":
        return "to decide whether to use their Shield";
      case "reorder":
        return "to sort the next cards";
      default:
        return "to choose";
    }
  }

  private threatText(): string {
    const pr = this.state.prompt;
    const by = pr.by ? this.name(pr.by) : "";
    const what = cardInfo(pr.card)?.name ?? (pr.ability ? SC2_ABILITY_INFO[pr.ability as SC2AbilityId]?.label : "");
    const src = by ? `${by}${what ? `'s ${what}` : ""}` : what || "Something";
    switch (pr.threat) {
      case "move":
        return `${src} will send you back ${Math.abs(pr.amount)} spaces!`;
      case "teleport":
        return `${src} will send you to ${spaceLabel(pr.amount)}!`;
      case "lose_turns":
        return `${src} will make you lose ${pr.amount} turn${pr.amount === 1 ? "" : "s"}!`;
      case "swap":
        return `${src} will swap places with you!`;
      case "black_hole":
        return `You're falling into a black hole!`;
      default:
        return `${src} is coming for you!`;
    }
  }

  private afterburnerButton(mine: SC2Ship): string {
    if (mine.ability !== "afterburner" || mine.abilityUses <= 0) return "";
    return `<button data-act="afterburner">🔥 Roll with Afterburner (${mine.abilityUses} left)</button>`;
  }

  private freeAbilityButtons(mine: SC2Ship): string {
    const ab = mine.ability as SC2AbilityId;
    if (!ab || SC2_ABILITY_INFO[ab]?.kind !== "free" || mine.abilityUses <= 0 || this.state.abilityUsed) return "";
    const info = SC2_ABILITY_INFO[ab];
    const head = `<p class="sc2-free">Free move: <b>${escapeHtml(info.label)}</b> (${mine.abilityUses} left)${infoButton(info.desc, info.label)}</p>`;
    if (ab === "emp_blast") return `${head}<button data-act="ability" data-ability="emp_blast">⚡ EMP Blast</button>`;
    const others = this.ships().filter((s) => s.id !== mine.id && s.position > 0 && s.position < 100);
    const targets =
      ab === "warp_swap"
        ? others.filter((s) => s.position > mine.position && s.position - mine.position <= SC2_WARP_SWAP_RANGE)
        : others;
    if (targets.length === 0) return `${head}<p class="muted">No ship in range right now.</p>`;
    const verb = ab === "warp_swap" ? "Swap with" : "Pull back";
    return `${head}<div class="sc2-btns">${targets
      .map(
        (t) =>
          `<button data-act="ability" data-ability="${ab}" data-target="${escapeAttr(t.id)}">${verb} ${escapeHtml(t.nickname)} <span class="muted">(${t.position})</span></button>`,
      )
      .join("")}</div>`;
  }

  private updateCountdown(): void {
    const el = this.gameEl?.querySelector<HTMLElement>(".sc2-countdown");
    if (!el) return;
    const d = this.state.actionDeadline;
    const left = d > 0 ? Math.ceil((d - Date.now()) / 1000) : 0;
    el.textContent = left > 0 ? `⏱ ${left}s` : "";
    el.classList.toggle("urgent", left > 0 && left <= 10);
  }

  // ---- end-of-game beat (guarded sibling host, repainted only when it changes) ----

  private renderResult(): void {
    const r = this.state.result;
    if (!r?.pending) {
      if (this.resultHost.dataset.key) {
        this.resultHost.innerHTML = "";
        delete this.resultHost.dataset.key;
      }
      return;
    }
    const key = `${r.winner}|${r.reason}`;
    if (this.resultHost.dataset.key === key) return;
    this.resultHost.dataset.key = key;
    this.closeCard();
    const w = this.ship(r.winner);
    const why =
      r.reason === "finish"
        ? "crossed the finish line first!"
        : r.reason === "turn_limit"
          ? `was farthest along when the ${this.state.config.turnLimit} rounds ran out!`
          : "is the last ship flying!";
    const rows = [...r.standings]
      .map((id, i) => `<li><b>${i + 1}.</b> ${escapeHtml(this.name(id))} <span class="muted">${escapeHtml(spaceLabel(this.ship(id)?.position ?? 0))}</span></li>`)
      .join("");
    const seated = !!this.myShip();
    this.resultHost.innerHTML = `<div class="sc2-modal-backdrop">
      <div class="sc2-modal sc2-result" role="dialog" aria-label="Winner">
        <div class="sc2-result-trophy">🏆</div>
        <div class="sc2-result-name">${escapeHtml(w?.nickname ?? "Nobody")} wins!</div>
        <p>${escapeHtml(w?.nickname ?? "")} ${escapeHtml(why)}</p>
        <ol class="sc2-standings">${rows}</ol>
        ${seated ? `<button class="primary" data-act="continue">Continue →</button>` : ""}
      </div></div>`;
  }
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
      (b) => `<div class="sc2-botrow"><span>🤖 ${escapeHtml(b.nickname)}</span>
      <button class="sc2-toggle ${b.botLevel === "sneaky" ? "on" : ""}" data-botlevel="${escapeAttr(b.sessionId)}" ${ctx.isHost ? "" : "disabled"}>${b.botLevel === "sneaky" ? "Sneaky" : "Easy"}</button></div>`,
    )
    .join("");
  const seatsLeft = state.maxPlayers - state.players.size;
  const addBots =
    ctx.isHost && seatsLeft > 0 && !staged
      ? `<div class="sc2-btns"><button class="wf-add-bot" data-addbot="easy">+ Computer (Easy)</button><button class="wf-add-bot" data-addbot="sneaky">+ Computer (Sneaky)</button></div>`
      : "";

  container.innerHTML = `<div class="sc2-lobby">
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
      `<button class="sc2-chip ${me.shipDesign === d ? "picked" : ""}" data-pick="shipDesign" data-value="${d}" aria-pressed="${me.shipDesign === d}">${escapeHtml(SC2_SHIP_INFO[d].label)}</button>`,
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
        return `<span class="sc2-abilitypick"><button class="sc2-chip ${me.ability === a ? "picked" : ""}" data-pick="ability" data-value="${a}" ${by ? "disabled" : ""}
          aria-pressed="${me.ability === a}" aria-label="${escapeAttr(by ? `${info.label} (taken by ${by})` : info.label)}">${escapeHtml(info.label)}</button>${infoButton(info.desc, info.label)}</span>`;
      }).join("")
    : "";
  const c = SC2_COLOR_INFO[me.colorScheme as SC2ColorScheme];
  return `<div class="sc2-hangar">
    <h3 class="sc2-h">Your ship <span class="sc2-swatch big" style="background:${c?.primary};border-color:${c?.sub}"></span></h3>
    <div class="sc2-pickrow"><span class="muted">Design</span><div class="sc2-chips">${designs}</div></div>
    <div class="sc2-pickrow"><span class="muted">Color</span><div class="sc2-chips">${colors}</div></div>
    ${abilitiesOn ? `<div class="sc2-pickrow"><span class="muted">Ability</span><div class="sc2-chips">${abilities}</div></div>` : ""}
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
  const rows = order
    .map((id, i) => {
      const s = ships.find((x) => x.id === id);
      if (!s) return "";
      const c = colorOf(s.colorScheme);
      return `<li class="sc2-shiprow"><span class="sc2-swatch" style="background:${c.primary};border-color:${c.sub}"></span>
        <span class="sc2-shipname"><b>${!abandoned && i === 0 ? "🏆 " : `${i + 1}. `}${escapeHtml(s.nickname)}</b></span>
        <span class="sc2-pos">${escapeHtml(spaceLabel(s.position))}</span></li>`;
    })
    .join("");
  container.innerHTML = `<ul class="sc2-ships sc2-summary">${rows}</ul>`;
}
