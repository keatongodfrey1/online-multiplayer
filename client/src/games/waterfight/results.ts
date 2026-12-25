/** After the fight: the winner in the light, everybody else dripping, and who came where. */
import type { Room } from "@colyseus/sdk";
import { type BaseState, EndReason, LobbyMsg, type WaterFightState } from "@backbone/shared";
import type { GameView, GameViewContext } from "../../framework/GameView.js";
import { icon } from "./cardArt.js";
import { loadFront } from "./front.js";
import { celebrate } from "./moves.js";
import { installAudio, play, wantMusic } from "./sfx.js";
import { closeSheets } from "./sheets.js";
import { stage, type Stage } from "./stage.js";
import { lookOf, type Seat, standings, tableOf } from "./table.js";
import { btn, escapeHtml, hearts, paint, tapped } from "./ui.js";
import { short } from "./words.js";

export class ResultsScreen implements GameView {
  private room!: Room<any, BaseState>;
  private ctx!: GameViewContext;
  private el!: HTMLElement;
  private ui!: HTMLElement;
  private s: Stage = stage();
  private order: Seat[] = [];
  private winner = -1;

  mount(root: HTMLElement, room: Room<any, BaseState>, ctx: GameViewContext): void {
    this.room = room;
    this.ctx = ctx;
    this.el = document.createElement("div");
    this.el.className = "wf wf-results";
    this.el.innerHTML = `<div class="wf-ui"></div>`;
    root.appendChild(this.el);
    this.ui = this.el.querySelector<HTMLElement>(".wf-ui")!;
    const t = tableOf(room.state, ctx.mySessionId);
    const r = (room.state as unknown as WaterFightState).result;
    const alive = t.seats.filter((x) => !x.out);
    this.winner = r?.pending || r?.endKind ? (r.draw ? -1 : r.winnerSeat) : alive.length === 1 ? alive[0]!.seat : -1;
    this.order = standings(t.seats, this.winner);
    this.s.attach(this.el);
    this.s.onResize = () => this.scenery();
    this.el.addEventListener("click", this.onClick);
    room.onStateChange(this.draw);
    installAudio();
    wantMusic(true);
    void loadFront(() => undefined).then(() => {
      if (this.el.isConnected) this.scenery();
    });
    this.draw();
  }

  unmount(): void {
    this.room.onStateChange.remove(this.draw);
    closeSheets();
    wantMusic(false);
    this.s.detach(this.el);
    this.el.remove();
  }

  private scenery(): void {
    const { s } = this;
    const { W, H, tall } = s;
    s.clear();
    s.loop = false;
    s.dock = 0;
    s.gloomTo = 0;
    // The winner up front; the rest behind, soaked.
    const back: [number, number, number][] = tall
      ? [[0.15, 0.47, 0.21], [0.87, 0.47, 0.21], [0.3, 0.41, 0.17], [0.73, 0.41, 0.17]]
      : [[0.1, 0.86, 440], [0.52, 0.86, 440], [0.2, 0.78, 380], [0.44, 0.78, 380]];
    s.cast(this.order.map((p, i) => {
      const front = 0.78 - 0.055 * (this.order.length - 2);
      const [x, y, h] = i === 0 ? (tall ? [0.52, front, front - 0.24] : [0.31, 1.06, 760]) : back[i - 1]!;
      return { id: `seat${p.seat}`, fighter: lookOf(p), x: W * x!, y: H * y!, h: tall ? H * h! : h!, face: x! < 0.5 ? 1 : -1, stand: tall && i > 0 ? H * 0.635 : 0, pose: p.out ? "soaked" : "ready", cloud: false, shadow: false, hidden: false, glow: "", wetUntil: p.out ? 1e12 : -1 };
    }));
    const first = this.order[0] && s.actor(`seat${this.order[0].seat}`);
    if (first && this.winner >= 0) {
      s.hot(0.75, 0.6, ...s.chest(first));
      celebrate(s, first);
    }
  }

  private onClick = (ev: Event): void => {
    const t = tapped(ev);
    if (t?.go === "rematch") {
      play("go");
      const st = this.room.state;
      const skip = st.rematchSkippable && !!st.players.get(this.ctx.mySessionId)?.wantsRematch;
      this.room.send(skip ? LobbyMsg.REMATCH_SKIP : LobbyMsg.REMATCH, {});
    } else if (t?.go === "leave") {
      play("tick");
      this.ctx.leave();
    }
  };

  private draw = (): void => {
    const st = this.room.state as unknown as WaterFightState;
    const me = tableOf(st, this.ctx.mySessionId).me;
    const people = [...st.players.values()].filter((p) => !p.isBot);
    const voted = people.filter((p) => p.wantsRematch).length;
    const mine = !!st.players.get(this.ctx.mySessionId)?.wantsRematch;
    const left = st.endReason === EndReason.ABANDONED;
    const enough = st.players.size >= st.minPlayers;
    const won = this.order.find((s) => s.seat === this.winner);
    const title = left ? "Fight over!" : !won ? "It's a draw!" : won.seat === me ? "You win!" : `${short(won.name, 14)} wins!`;
    // Somebody wandered off: whoever is ready can go ahead without them.
    const idle = people.filter((p) => !p.wantsRematch).map((p) => short(p.nickname, 14)).join(", ");
    const skip = mine && st.rematchSkippable && !!idle;
    const line = skip ? `Still waiting for ${idle}. Tap Rematch to fight without them.` : !enough || left ? "Not enough players left." : mine ? `Waiting for the others (${voted} of ${people.length} in).` : voted ? `${voted} of ${people.length} want a rematch.` : "";
    const rows = this.order.map((s, i) => `<li class="wf-strip ${s.seat === me ? "me" : ""}"><b class="wf-ink">${i + 1}</b><span>${escapeHtml(s.seat === me ? "You" : s.name)}</span>${s.out ? `<em>${s.cloud ? `${icon("skull")}Storm Cloud` : "Soaked"}</em>` : hearts(s.lives, s.lives)}</li>`).join("");
    paint(this.ui, `<div class="wf-final"><h1 class="wf-ink">${escapeHtml(title)}</h1><ol>${rows}</ol>${line ? `<p class="wf-strip wf-waiting" aria-live="polite">${escapeHtml(line)}</p>` : ""}
      <div class="row">${enough && !left ? btn("Rematch", "rematch", { cls: "big", off: mine && !skip }) : ""}${btn("Main menu", "leave", { cls: enough && !left ? "cyan" : "big" })}</div></div>`);
  };
}
