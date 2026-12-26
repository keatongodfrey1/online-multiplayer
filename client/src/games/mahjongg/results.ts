/** The score card: everybody's total, and every hand of the match. */
import "./mahjongg.css";
import type { Room } from "@colyseus/sdk";
import { EndReason, LobbyMsg, MAHJONGG_COMPUTERS, MahjonggEngine as M, type MahjonggPlayer, type MahjonggState, parseHistory } from "@backbone/shared";
import { escapeHtml } from "../../framework/dom.js";
import type { GameView, GameViewContext } from "../../framework/GameView.js";
import { terrace } from "./front.js";
import { face } from "./people.js";
import { listed } from "./controls.js";
import { forgetTable } from "./saves.js";
import { ART, btn, signed } from "./scene.js";
import { tileHtml } from "./tiles.js";

export class ResultsScreen implements GameView {
  private room!: Room<any, MahjonggState>;
  private ctx!: GameViewContext;
  private el!: HTMLElement;
  private painted = "";

  mount(root: HTMLElement, room: Room<any, any>, ctx: GameViewContext): void {
    this.room = room;
    this.ctx = ctx;
    this.el = document.createElement("div");
    this.el.className = "mj front evening";
    root.appendChild(this.el);
    this.el.addEventListener("click", this.onClick);
    room.onStateChange(this.paint);
    if (room.state.endReason !== EndReason.ABANDONED) forgetTable(room.state.roomCode);
    this.paint();
  }
  unmount(): void {
    this.room.onStateChange.remove(this.paint);
    this.el.remove();
  }

  private onClick = (ev: Event): void => {
    const go = (ev.target as HTMLElement).closest<HTMLButtonElement>("[data-go]:not(:disabled)")?.dataset.go;
    const s = this.room.state;
    if (go === "leavenow") this.ctx.leave();
    if (go === "rematch") this.room.send(s.rematchSkippable && s.players.get(this.ctx.mySessionId)?.wantsRematch ? LobbyMsg.REMATCH_SKIP : LobbyMsg.REMATCH, {});
  };

  private paint = (): void => {
    const s = this.room.state;
    const seats = [...s.seats];
    const me = seats.findIndex((x) => x.sessionId === this.ctx.mySessionId);
    const history = parseHistory(s);
    const order = seats.map((_, i) => i).sort((a, b) => seats[b]!.score - seats[a]!.score);
    const best = seats[order[0]!]?.score ?? 0;
    const firsts = order.filter((i) => seats[i]!.score === best);
    const abandoned = s.endReason === EndReason.ABANDONED;
    const title = abandoned ? "The table broke up" : history.every((h) => h.winner < 0) ? "Nobody won this time" : firsts.length > 1 ? "A shared first place" : firsts[0] === me ? "You win" : `${escapeHtml(seats[firsts[0]!]?.nickname ?? "")} wins`;
    const emblem = (i: number): M.Tile => {
      const p = s.players.get(seats[i]!.sessionId) as MahjonggPlayer | undefined;
      return p?.emblem ?? MAHJONGG_COMPUTERS[seats[i]!.nickname]?.emblem ?? M.FLOWER;
    };
    const isBot = (i: number) => (s.players.get(seats[i]!.sessionId) as MahjonggPlayer | undefined)?.isBot !== false;
    const picture = (i: number) => (isBot(i) ? face(seats[i]!.nickname, abandoned ? "calm" : firsts.includes(i) && history.some((h) => h.winner >= 0) ? "delighted" : seats[i]!.score < 0 ? "rueful" : "calm") : "") || tileHtml(emblem(i), { face: "p", quiet: true });
    const totals = order.map((i) => `<li class="${i === me ? "me" : ""}">${picture(i)}<b>${escapeHtml(seats[i]!.nickname)}</b><span>${seats[i]!.wins ? `${M.NUMBER_WORDS[seats[i]!.wins] ?? seats[i]!.wins} won` : ""}</span><strong>${signed(seats[i]!.score)}</strong></li>`).join("");
    const rows = history
      .map((h, n) => `<tr><th scope="row">${n + 1}</th><td>${h.winner >= 0 ? `${escapeHtml(seats[h.winner]?.nickname ?? "")}: ${escapeHtml(h.handName)}` : h.kind === "WALL" ? "Wall game" : "Nobody won"}</td>${seats.map((_, i) => `<td class="n">${signed(h.paid[i]!)}</td>`).join("")}</tr>`)
      .join("");
    const people = ([...s.players.values()] as MahjonggPlayer[]).filter((p) => !p.isBot);
    const iVoted = !!s.players.get(this.ctx.mySessionId)?.wantsRematch;
    const others = people.filter((p) => !p.wantsRematch && p.sessionId !== this.ctx.mySessionId).map((p) => p.nickname);
    const skip = iVoted && s.rematchSkippable && others.length > 0;
    const line = skip ? `Still waiting for ${listed(others)}. You can start without them.` : iVoted ? `Waiting for ${listed(others) || "the table"}` : people.some((p) => p.wantsRematch) ? "Your friends want to play again." : "";
    const html = `${terrace("results")}<main class="scorecard"><img class="pencil" src="${ART}/pencil.webp" alt="" width="210" height="14"><div class="paper"><h1>${title}</h1><div class="orn"></div><ol class="totals">${totals}</ol>
      ${history.length ? `<table><thead><tr><th scope="col">Hand</th><td></td>${seats.map((x) => `<th scope="col">${escapeHtml(x.nickname)}</th>`).join("")}</tr></thead><tbody>${rows}</tbody></table>` : ""}</div>
      <p class="line" aria-live="polite">${escapeHtml(line)}</p><div class="row">${btn("leavenow", "Leave")}${btn("rematch", skip ? "Start without them" : "Play again", "main", iVoted && !skip ? "disabled" : "")}</div></main>`;
    if (html === this.painted) return;
    this.painted = html;
    this.el.innerHTML = html;
  };
}
