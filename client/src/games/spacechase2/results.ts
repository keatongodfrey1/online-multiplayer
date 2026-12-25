/** Final standings: the full-screen podium after a race, with Rematch and Main Menu. */
import type { Room } from "@colyseus/sdk";
import { type BaseState, EndReason, LobbyMsg, type SC2Ship, type SC2State } from "@backbone/shared";
import type { GameView, GameViewContext } from "../../framework/GameView.js";
import { escapeHtml } from "../../framework/dom.js";
import { ART } from "./boardSvg.js";
import { bayShip } from "./hangar.js";
import { ordinal, spaceLabel } from "./labels.js";
import { artButton } from "./menuButton.js";
import { clearPausedRace } from "./saves.js";
import { installAudioUnlock, play, wantMusic } from "./sfx.js";

export class ResultsScreen implements GameView {
  private room!: Room<any, BaseState>;
  private ctx!: GameViewContext;
  private el!: HTMLElement;
  private painted = "";

  mount(root: HTMLElement, room: Room<any, BaseState>, ctx: GameViewContext): void {
    this.room = room;
    this.ctx = ctx;
    this.el = document.createElement("div");
    this.el.className = "sc2-screen sc2-results";
    root.appendChild(this.el);
    this.el.addEventListener("click", this.onClick);
    room.onStateChange(this.paint);
    installAudioUnlock();
    wantMusic(true);
    if (room.state.endReason !== EndReason.ABANDONED) clearPausedRace(room.state.roomCode);
    this.paint();
  }

  unmount(): void {
    this.room.onStateChange.remove(this.paint);
    wantMusic(false);
    this.el.remove();
  }

  private onClick = (ev: Event): void => {
    const go = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-go]:not(:disabled)")?.dataset.go;
    if (go === "rematch") {
      play("good");
      const s = this.room.state;
      const skip = s.rematchSkippable && !!s.players.get(this.ctx.mySessionId)?.wantsRematch;
      this.room.send(skip ? LobbyMsg.REMATCH_SKIP : LobbyMsg.REMATCH, {});
    } else if (go === "menu") {
      play("tick");
      this.ctx.leave();
    }
  };

  private paint = (): void => {
    const s = this.room.state as unknown as SC2State;
    const ships = [...(s.ships ?? [])] as SC2Ship[];
    const order = s.result?.standings?.length ? [...s.result.standings] : [...ships].sort((a, b) => b.position - a.position).map((x) => x.id);
    const placed = order.map((id) => ships.find((x) => x.id === id)).filter((x): x is SC2Ship => !!x);
    const abandoned = s.endReason === EndReason.ABANDONED;
    // The painted podium has room for four; everyone else is listed under it.
    const podium = placed
      .slice(0, 4)
      .map((p, i) => `<div class="sc2-stand p${i + 1}">${i === 0 && !abandoned ? `<img src="${ART}/ui/ui_crown.png" alt="" width="128" height="96">` : ""}${bayShip(p.shipDesign, p.colorScheme, true)}</div>`)
      .join("");
    const rows = placed
      .map((p, i) => `<li class="${p.sessionId === this.ctx.mySessionId ? "me" : ""}"><b>${ordinal(i + 1)}</b><span>${escapeHtml(p.nickname)}</span><em>${escapeHtml(spaceLabel(p.position))}</em></li>`)
      .join("");
    const people = [...s.players.values()].filter((p) => !p.isBot);
    const voted = people.filter((p) => p.wantsRematch).length;
    const iVoted = !!s.players.get(this.ctx.mySessionId)?.wantsRematch;
    const enough = s.players.size >= s.minPlayers;
    const missing = people.filter((p) => !p.wantsRematch).map((p) => p.nickname).join(", ");
    const canSkip = iVoted && s.rematchSkippable && missing !== "";
    const line = canSkip ? `Still waiting for ${missing}. Press Rematch to race without them.` : abandoned || !enough ? "Not enough pilots left to race." : iVoted ? `Waiting for the others (${voted} of ${people.length} in).` : voted ? `${voted} of ${people.length} want a rematch.` : "";
    const html = `<div class="sc2-backwall" aria-hidden="true"></div><h1 class="sc2-sr">Final standings</h1>
      <div class="sc2-podium-stage" aria-hidden="true">${podium}</div>
      <div class="sc2-hud"><ol class="sc2-places">${rows}</ol>
        <p class="sc2-hudline" aria-live="polite">${escapeHtml(line)}</p>
        <div class="sc2-hudbtns">${artButton("rematch", "rematch", "Rematch", (iVoted && !canSkip) || !enough)}${artButton("menu", "main_menu", "Main menu")}</div>
      </div>`;
    if (html === this.painted) return;
    this.painted = html;
    this.el.innerHTML = html;
  };
}
