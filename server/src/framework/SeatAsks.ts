/**
 * Who may take a seat in a running game. Anyone with the room code can type any
 * name, and a seat comes with its hidden cards, so somebody in the game has to
 * say yes first (the owner's rule). This keeps the open requests; BaseGameRoom
 * decides when one is needed and hands over the seat.
 *
 * The asking device JOINS AGAIN every 2 seconds with the same secret askId
 * rather than waiting inside one join: a client that hasn't joined gets no
 * keepalives, and the hosting proxy cuts quiet connections. It also means a
 * refreshed or new approver is asked again without any bookkeeping.
 */
import { ServerError } from "colyseus";
import { type BasePlayer, JoinError, type SeatOption, type SeatRequestPayload } from "@backbone/shared";

import { nicknameKey } from "./nickname.js";

/** The asking device has given up when it stays silent this long. */
const SILENCE_MS = 8000;
/** After a no, how long before the same seat can be asked for again. */
const COOLDOWN_MS = 30_000;
/** At most this many new requests per room per minute, so nobody can pester the host. */
const MAX_PER_MINUTE = 6;

/** SeatAsks target: any seat nobody holds, rather than one dropped player's. */
export const OPEN = "open";

interface Ask {
  id: number;
  askId: string;
  nickname: string;
  /** What is asked for: one dropped player's seat (their sessionId), or OPEN. */
  target: string;
  seats: SeatOption[];
  /** Their own dropped seat, once its hold ran out: the only empty seat this may still get. */
  ownSeat?: SeatOption;
  /** Who has been shown the question, so may answer, and the seats it offered them. */
  asked: Map<string, SeatOption[]>;
  startedAt: number;
  lastSeen: number;
  /** Set once settled; the asking device picks it up on its next try. */
  yes?: { seat?: SeatOption };
  no?: string;
}

export interface SeatAskHost {
  /** Connected people, the first one to ask at the front. */
  approvers(): BasePlayer[];
  show(sessionId: string, payload: SeatRequestPayload): void;
  /** The question is settled or gone: stop showing it. */
  hide(sessionId: string, id: number): void;
}

export class SeatAsks {
  /** Seconds until everybody is asked, not only the host. */
  everyoneAfterSeconds = 20;
  /** Seconds until the asker is told nobody answered. */
  giveUpAfterSeconds = 45;

  private asks = new Map<string, Ask>();
  private cooldown = new Map<string, number>();
  private started: number[] = [];
  private nextId = 1;

  constructor(private host: SeatAskHost) {}

  /**
   * One try by the asking device. Returns once somebody has said yes (with the
   * seat they picked, if there was a choice); throws the answer so far otherwise.
   *
   * A yes is for the name and the seat the approver saw, nothing else: a page
   * that changes either under the same askId loses the request and the yes.
   */
  check(askId: string, nickname: string, target: string, seats: SeatOption[]): { seat?: SeatOption } {
    const now = Date.now();
    this.forgetSilent(now);
    let ask = this.asks.get(askId);
    if (ask && (nicknameKey(ask.nickname) !== nicknameKey(nickname) || (ask.target !== target && !(ask.ownSeat && target === OPEN)))) {
      this.hideFrom(ask);
      this.refuse(ask, "Something changed while you were waiting. Try again.");
    }
    if (ask?.yes) {
      this.asks.delete(askId);
      return ask.ownSeat ? { seat: ask.ownSeat } : ask.yes;
    }
    if (ask?.no) this.refuse(ask, ask.no);

    if (!ask) {
      if ((this.cooldown.get(target) ?? 0) > now) {
        throw new ServerError(JoinError.SEAT_DENIED, "They said no. Check with them, then try again in a moment.");
      }
      for (const other of this.asks.values()) {
        if (other.target === target && !other.yes && !other.no) {
          throw new ServerError(JoinError.SEAT_DENIED, "Someone else is already asking for that seat. Try again in a moment.");
        }
      }
      this.started = this.started.filter((t) => t > now - 60_000);
      if (this.started.length >= MAX_PER_MINUTE) {
        throw new ServerError(JoinError.SEAT_DENIED, "That game has been asked too many times. Wait a minute, then try again.");
      }
      this.started.push(now);
      ask = { id: this.nextId++, askId, nickname, target, seats, asked: new Map(), startedAt: now, lastSeen: now };
      this.asks.set(askId, ask);
    }
    ask.lastSeen = now;
    ask.seats = ask.ownSeat ? [] : seats; // for their own seat there is nothing to pick

    const here = this.host.approvers();
    const waited = (now - ask.startedAt) / 1000;
    if (here.length === 0) {
      this.settle(ask, "Nobody is there to let you in. Open the game on the device you started on, or try again later.");
    } else if (waited >= this.giveUpAfterSeconds) {
      this.settle(ask, "Nobody answered. Let them know you're waiting, then try again.");
    }
    if (ask.no) this.refuse(ask, ask.no);

    const everyone = waited >= this.everyoneAfterSeconds;
    for (const p of everyone ? here : here.slice(0, 1)) {
      ask.asked.set(p.sessionId, ask.seats);
      this.host.show(p.sessionId, { id: ask.id, nickname, seats: ask.seats.length ? ask.seats : undefined });
    }
    throw new ServerError(
      JoinError.SEAT_WAITING,
      `Waiting for ${everyone && here.length > 1 ? "someone in the game" : here[0]!.nickname} to let you in.`
    );
  }

  /** Somebody in the game answered. Anything that doesn't fit an open question is ignored. */
  answer(sessionId: string, payload: unknown): void {
    const { id, allow, seat } = (payload ?? {}) as { id?: unknown; allow?: unknown; seat?: unknown };
    if (typeof allow !== "boolean") return;
    for (const ask of this.asks.values()) {
      const shown = ask.asked.get(sessionId);
      if (ask.id !== id || ask.yes || ask.no || !shown) continue;
      if (allow) {
        const picked = shown.find((s) => s.index === seat);
        if (shown.length && !picked) return;
        ask.yes = { seat: picked };
        this.hideFrom(ask);
      } else {
        this.cooldown.set(ask.target, Date.now() + COOLDOWN_MS);
        this.settle(ask, "They said no. Check with them, then try again in a moment.");
      }
    }
  }

  /** What was asked for is gone (the player came back, the game ended): tell both sides. */
  close(message: string, target?: string): void {
    for (const ask of this.asks.values()) {
      if ((target === undefined || ask.target === target) && !ask.no) {
        ask.yes = undefined;
        this.settle(ask, message);
      }
    }
  }

  /** A dropped player's hold ran out while someone was asking for that very seat. */
  becameEmpty(target: string, seat: SeatOption): void {
    for (const ask of this.asks.values()) if (ask.target === target) ask.ownSeat = seat;
  }

  /** The outcome waiting for this device, if its request was closed. */
  closedReason(askId: string): string | undefined {
    const no = this.asks.get(askId)?.no;
    if (no) this.asks.delete(askId);
    return no;
  }

  /** A new game: nothing from the last one counts. */
  reset(): void {
    this.close("That game has ended.");
    this.cooldown.clear();
  }

  private settle(ask: Ask, no: string): void {
    ask.no = no;
    this.hideFrom(ask);
  }

  private hideFrom(ask: Ask): void {
    for (const sessionId of ask.asked.keys()) this.host.hide(sessionId, ask.id);
  }

  private refuse(ask: Ask, message: string): never {
    this.asks.delete(ask.askId);
    throw new ServerError(JoinError.SEAT_DENIED, message);
  }

  private forgetSilent(now: number): void {
    for (const [key, ask] of this.asks) {
      if (now - ask.lastSeen <= SILENCE_MS) continue;
      if (!ask.yes && !ask.no) this.hideFrom(ask);
      this.asks.delete(key);
    }
  }
}
