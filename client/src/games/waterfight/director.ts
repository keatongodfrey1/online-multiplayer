/** Acts out each beat of the fight in the arena, and keeps the picture right in between. */
import { type Beat } from "@backbone/shared/games/waterfight/show";
import { fighterInfo } from "./words.js";
import { INK } from "./ink.js";
import { lettering } from "./art.js";
import {
  bigHit, block, brush, cancel, celebrate, cloudIn, deckSpot, Flight, flood, fly, heal, hit, miss, power, relax, reroute, signature, throwAt, weather, word,
} from "./moves.js";
import { play } from "./sfx.js";
import type { Actor, Stage } from "./stage.js";
import { inTheAir, lookOf, type Seat, type Table } from "./table.js";

/** The words and cards that go over the pictures. The view draws them. */
export interface Captions {
  /** A card, event or move with its name and effect, for this long on the stage clock. */
  banner(kind: string, who: string, seconds: number, tone?: "event" | "played" | "move", fighter?: string, more?: string): void;
  flip(verdict: string): void;
  rolled(seat: number, total: number): void;
  hearts(seat: number, change: number): void;
  /** Clear the names (1), or everything (2), out of the way of a big moment. */
  cinema(level: 0 | 1 | 2): void;
}

const BRIGHT: ReadonlySet<Beat["kind"]> = new Set(["throw", "big", "flood", "hit", "soak", "power", "save", "event"]);

export const actorId = (seat: number): string => `seat${seat}`;

/** Where everybody stands: you up close, the others across the pool. */
export function places(t: Table, W: number, H: number, tall: boolean): { seat: Seat; x: number; y: number; h: number; face: 1 | -1; stand: number }[] {
  const from = Math.max(0, t.seats.findIndex((s) => s.seat === t.me));
  const order = t.seats.map((_, i) => t.seats[(from + i) % t.seats.length]!);
  const n = order.length - 1;
  const wide: [number, number, number][][] = [
    [],
    [[0.74, 0.86, 600]],
    [[0.58, 0.82, 510], [0.86, 0.86, 550]],
    [[0.49, 0.81, 455], [0.7, 0.83, 480], [0.9, 0.86, 510]],
    [[0.44, 0.8, 420], [0.6, 0.815, 440], [0.76, 0.83, 460], [0.92, 0.85, 480]],
  ];
  const high: [number, number, number][][] = [
    [],
    [[0.7, 0.5, 0.29]],
    [[0.32, 0.41, 0.21], [0.76, 0.49, 0.26]],
    [[0.2, 0.385, 0.19], [0.53, 0.37, 0.185], [0.83, 0.49, 0.24]],
    [[0.16, 0.375, 0.175], [0.5, 0.36, 0.17], [0.84, 0.375, 0.175], [0.74, 0.585, 0.19]],
  ];
  return order.map((seat, i) => {
    if (i === 0) return { seat, x: tall ? W * 0.27 : Math.max(210, W * 0.17), y: tall ? H * 0.8 : H + 30, h: tall ? Math.min(640, H * 0.345) : 740, face: 1, stand: 0 };
    const [x, y, h] = (tall ? high : wide)[n]![i - 1]!;
    return { seat, x: W * x, y: H * y, h: tall ? h * H : h, face: -1, stand: tall ? H * 0.635 : 0 };
  });
}

export class Director {
  private flight?: Flight;
  private flightAt = -1;
  /** Who the latest attack came from. */
  private thrower = -1;

  constructor(private s: Stage, private cap: Captions) {}

  private who(seat: number): Actor | undefined {
    return this.s.actor(actorId(seat));
  }

  /** Forget anything that was in the air (after the stage was cleared). */
  reset(): void {
    this.flight = undefined;
    this.flightAt = -1;
  }

  /** Put everyone where they belong. */
  cast(t: Table, glide = 0): void {
    const { s } = this;
    s.loop = false;
    s.dock = 0;
    s.gloomTo = t.sudden ? 0.85 : 0;
    s.cast(
      places(t, s.W, s.H, s.tall).map((p) => ({ id: actorId(p.seat.seat), fighter: lookOf(p.seat), x: p.x, y: p.y, h: p.h, face: p.face, stand: p.stand, shadow: false, hidden: false })),
      glide,
    );
  }

  /** The picture for a quiet moment: who is a cloud, who is out, and what hangs in the air. */
  settle(t: Table): void {
    const { s } = this;
    s.gloomTo = t.sudden ? 0.85 : 0;
    for (const seat of t.seats) {
      const a = this.who(seat.seat);
      if (!a) continue;
      a.cloud = seat.cloud;
      a.pose = seat.out && !seat.cloud ? "soaked" : "ready";
    }
    if (t.attack.active || t.waiting === "SPLASH_DRAW") this.thrower = t.attack.by;
    const air = inTheAir(t, this.thrower);
    if (!air || air.kind === "flashflood") {
      this.flight?.end();
      this.reset();
      for (const a of s.actors) if (a.act && a.act.dur > 1e8) relax(a);
      s.hot(0, 0.4);
      if (!t.result) s.home(0.6);
      return;
    }
    const by = this.who(air.by);
    const at = this.who(air.at);
    if (!by || !at) return;
    if (this.flight && this.flightAt !== air.at) this.dropFlight();
    if (!this.flight) {
      this.flight = new Flight(s, by, at, air.kind);
      this.flightAt = air.at;
      void this.flight.go(0.62, 0.3);
    }
    if (t.waiting === "ATTACKER_RESPOND") return;
    // Everyone's eyes on the balloon.
    const [bx, by2] = s.chest(by);
    const [ax, ay] = s.chest(at);
    s.camera(bx + (ax - bx) * 0.6, by2 + (ay - by2) * 0.6, s.tall ? 1.05 : t.seats.length > 3 ? 1 : 1.08, 0.8); // with a crowd, moving in would push somebody off the edge
  }

  private dropFlight(): void {
    this.flight?.end();
    this.reset();
  }
  private take(): Flight | undefined {
    const f = this.flight;
    this.reset();
    return f;
  }
  /** The balloon for this hit, throwing one from midway when the throw itself wasn't shown (the
   *  second target of a spread). */
  private incoming(at: number, kind: string): Flight | undefined {
    if (this.flight && this.flightAt === at) return this.take();
    this.dropFlight();
    const a = this.who(this.thrower);
    const b = this.who(at);
    if (!a || !b || a === b || kind === "flashflood") return undefined;
    return new Flight(this.s, a, b, kind || "basic");
  }

  /** Play one beat, with the names and buttons out of the way when it needs the whole screen. */
  async beat(b: Beat, next: Table, name: (seat: number) => string): Promise<void> {
    const page = b.big && !this.s.calm;
    const full = b.kind === "sudden" || page;
    // Attacks and splashes always play at their own speed, however far behind the pictures are:
    // hurried along, they turn into flashing.
    const hurry = this.s.hurry;
    const bright = BRIGHT.has(b.kind);
    if (bright) this.s.speed(1);
    this.cap.cinema(full ? 2 : b.kind === "fighter" || b.kind === "comeback" ? 1 : 0);
    await this.act(b, next, name);
    if (bright) this.s.speed(hurry);
    this.cap.cinema(0);
    if (!this.flight) this.s.hot(0, 0.4);
  }

  /** `next` is the table once this batch is over; `name` names a seat. */
  private async act(b: Beat, next: Table, name: (seat: number) => string): Promise<void> {
    const { s, cap } = this;
    const sec = b.ms / 1000;
    const a = this.who(b.seat);
    const at = this.who(b.target);
    const everyone = s.actors.filter((x) => !next.seats.find((p) => actorId(p.seat) === x.id)?.out || b.seats.some((q) => actorId(q) === x.id));
    switch (b.kind) {
      case "roll":
        play("roll");
        cap.rolled(b.seat, b.amount);
        if (a) s.perform(a, 0.4, (t) => ({ pose: "throw", dx: 10 * (1 - t) }));
        return s.wait(sec);
      case "turn": {
        const mine = b.seat === next.me;
        if (!mine) return s.wait(Math.min(sec, 0.45));
        play("turn");
        return word(s, "word_your_turn", "YOUR TURN!", { dur: sec, w: s.tall ? 760 : 700, y: s.H * (s.tall ? 0.6 : 0.4) });
      }
      case "draw":
        if (!a) return;
        play("card");
        return fly(s, deckSpot(s), s.chest(a), Math.max(1, Math.min(5, b.amount || 1)));
      case "throw":
      case "big": {
        this.thrower = b.seat;
        this.dropFlight();
        if (!a || !at) return s.wait(sec);
        const kind = b.kind === "big" ? b.detail : "basic";
        if (kind !== "basic") cap.banner(kind, `${name(b.seat)} attacks ${name(b.target)}`, sec);
        play(kind === "basic" ? "throw" : "big");
        this.flight = await throwAt(s, a, at, kind);
        this.flightAt = b.target;
        return;
      }
      case "soaker": {
        // The one it is aimed at (or anyone, when it hits several) needs to know what it does to them.
        const mine = b.target === next.me || (b.target < 0 && b.seat !== next.me);
        play("block");
        cap.banner("soaker", name(b.seat), sec, "played", "", mine ? "Your Dodges don't work." : "");
        return s.wait(sec);
      }
      case "flood":
        this.thrower = b.seat;
        this.dropFlight();
        cap.banner("flashflood", `${name(b.seat)} attacks everyone`, sec);
        play("wave");
        return flood(s, a, everyone.filter((x) => x !== a));
      case "flip":
        play("card");
        cap.flip(b.detail);
        return s.wait(sec);
      case "miss": {
        const by = this.who(this.thrower);
        const to = this.who(this.flightAt);
        if (!by || !to) return s.wait(0.4);
        play("dodge");
        return miss(s, by, to, this.take());
      }
      case "power": {
        this.thrower = b.seat;
        if (!a || !at) return s.wait(sec);
        play("big");
        this.flight = await power(s, a, at, this.take());
        this.flightAt = b.target;
        return;
      }
      case "dodge": {
        // Going for it. How it ends is up to the thrower now.
        if (!a) return;
        play("swipe");
        void this.flight?.go(0.8, 0.3);
        s.perform(a, 1e9, (t) => ({ pose: t < 0.17 ? "dodge_smear" : "dodge", dx: t < 0.17 ? -50 : -80 }));
        s.jolt(4, 7);
        return s.wait(sec);
      }
      case "block": {
        if (!a) return;
        if (a.act && a.act.dur > 1e8) relax(a);
        const how = b.detail === "umbrella" ? "umbrella" : b.detail === "guardian" ? "wall" : "miss";
        play(how === "miss" ? "dodge" : "block");
        // The game keeps it secret when the card was really a Wild, which works as a Dodge: same card for both.
        if (how === "miss") cap.banner("miss", name(b.seat), sec, "played", next.seats.find((p) => p.seat === b.seat)?.fighter);
        return block(s, a, this.incoming(b.seat, "basic"), how);
      }
      case "react": {
        if (!a) return;
        play("block");
        cap.banner(b.detail, name(b.seat), sec);
        if (b.detail === "towel" || !at) {
          const f = this.take();
          await cancel(s, a, f, "TOWEL!");
          s.home(0.3);
          return;
        }
        const from = this.who(this.thrower) ?? a;
        if (b.detail === "watertrap") this.thrower = b.seat;
        this.flight = await reroute(s, a, at, this.take(), from, b.detail === "redirect" ? "REDIRECT!" : "WATER TRAP!");
        this.flightAt = b.target;
        return;
      }
      case "hit": {
        const weatherDid = this.isEvent;
        for (const seat of b.seats) cap.hearts(seat, -b.amount);
        if (weatherDid) return s.wait(Math.min(sec, 0.5));
        if (!a) return;
        if (a.act && a.act.dur > 1e8) relax(a);
        play("splash");
        const f = this.incoming(b.seat, b.detail);
        if (b.big) await bigHit(s, a, this.who(this.thrower), f, b.amount, false);
        else await hit(s, a, f, b.amount);
        return;
      }
      case "soak": {
        cap.hearts(b.seat, -9);
        if (!a) return;
        play("soak");
        const thrower = this.isEvent ? undefined : this.who(this.thrower);
        if (!b.big) {
          await hit(s, a, this.isEvent ? undefined : this.incoming(b.seat, b.detail), 1, true);
          a.pose = "soaked";
        } else await bigHit(s, a, thrower === a ? undefined : thrower, this.isEvent ? undefined : this.incoming(b.seat, b.detail), 1, true);
        if (next.seats.find((p) => p.seat === b.seat)?.cloud) void cloudIn(s, a);
        return;
      }
      case "save": {
        if (!a) return;
        // The hit that would have soaked them, and then the save.
        cap.hearts(b.seat, -9);
        if (!this.isEvent) {
          play("splash");
          await hit(s, a, this.incoming(b.seat, "basic"), 1);
        }
        play("heal");
        cap.banner("lifeguard", name(b.seat), sec);
        void heal(s, a);
        cap.hearts(b.seat, 1);
        return word(s, "word_saved", "SAVED!", { dur: 0.85, w: 560, y: s.H * 0.5 });
      }
      case "heal":
        play("heal");
        for (const seat of b.seats) {
          cap.hearts(seat, 1);
          const x = this.who(seat);
          if (x) void heal(s, x);
        }
        return s.wait(0.85);
      case "support": {
        if (!a) return s.wait(sec);
        play("card");
        cap.banner(b.detail, at ? `${name(b.seat)} plays it on ${name(b.target)}` : name(b.seat), sec);
        s.perform(a, 0.7, (t) => (t < 0.25 ? { pose: "windup" } : { pose: "throw", dx: 12 }));
        await s.wait(0.55);
        if (at) await this.mischief(b.detail, a, at);
        else if (b.detail === "goggles") await s.wait(0.3);
        else if (b.detail !== "firstaid") await fly(s, deckSpot(s), s.chest(a), 2);
        return s.wait(Math.max(0, sec - 1.3));
      }
      case "event": {
        this.isEvent = true;
        this.dropFlight();
        const loud: Record<string, "wave" | "thunder" | "heal"> = { tidalwave: "wave", mudslide: "wave", lightning: "thunder", stormsurge: "thunder", targetedstorm: "thunder", sunbreak: "heal", rainbow: "heal", waterparkpass: "heal" };
        play(loud[b.detail] ?? "card");
        cap.banner(b.detail, name(b.seat), sec, "event");
        await s.wait(0.5);
        const struck = this.struck.map((q) => this.who(q)).filter((x): x is Actor => !!x);
        await weather(s, b.detail, everyone, struck);
        return;
      }
      case "fighter": {
        const f = fighterInfo(b.detail);
        if (!a || !f) return;
        play("go");
        cap.banner(b.detail, name(b.seat), sec, "move");
        await signature(s, a, f.move.toLowerCase().replace(/ /g, "_"), f.move.toUpperCase(), 1.25);
        if (at) await fly(s, s.chest(at), s.chest(a), 1, 120);
        else if (b.detail === "tycoon" || b.detail === "speedster") await fly(s, deckSpot(s), s.chest(a), 1, 120);
        return;
      }
      case "shop":
        if (!a) return;
        play("coin");
        await fly(s, s.chest(a), [s.W / 2, -90], 1);
        await fly(s, deckSpot(s), s.chest(a), Math.max(1, b.amount));
        return s.wait(0.4);
      case "comeback":
        if (!a) return;
        play("win");
        s.hot(1, 0.3, ...s.chest(a));
        a.cloud = false;
        a.pose = "ready";
        cap.hearts(b.seat, 1);
        void heal(s, a);
        await word(s, "word_comeback", "BACK IN!", { dur: 1.7, w: s.tall ? 760 : 780, color: "#ffe14a" });
        s.hot(0, 0.4);
        return;
      case "sudden":
        play("thunder");
        s.gloomTo = 0.85;
        s.jolt(16, 14);
        void s.effect(2.2, "screen", (g, t, k) => {
          const h = s.H * 0.09 * Math.min(1, t * 6) * (k > 0.9 ? (1 - k) * 10 : 1);
          g.fillStyle = INK;
          g.fillRect(0, 0, s.W, h);
          g.fillRect(0, s.H - h, s.W, h);
        });
        await word(s, "word_sudden_death", "SUDDEN-DEATH!", { dur: 2.3, w: s.tall ? 820 : 940 });
    }
  }

  /** Set by the view before a batch: whom the event card in it hits, if there is one. */
  private struck: number[] = [];
  private isEvent = false;
  startBatch(beats: readonly Beat[]): void {
    this.isEvent = false;
    this.struck = beats.some((b) => b.kind === "event") ? beats.filter((b) => b.kind === "hit" || b.kind === "soak").flatMap((b) => b.seats) : [];
  }

  /** A support card doing its thing to somebody. */
  private async mischief(kind: string, a: Actor, b: Actor): Promise<void> {
    const { s } = this;
    const [from, to] = [s.chest(b), s.chest(a)];
    const away: [number, number] = [b.x + b.h * 0.2, b.y + 40];
    s.perform(b, 0.7, (t) => ({ pose: "hit", dx: -14 * (1 - t) }));
    s.jolt(6, 7);
    switch (kind) {
      case "pickpocket":
        return fly(s, from, to, 1);
      case "cardswap":
      case "switcheroo": {
        const n = kind === "cardswap" ? 2 : 4;
        void fly(s, to, from, n);
        return fly(s, from, to, n);
      }
      case "sneakypeek":
        return s.wait(0.5);
      case "freezeout":
        b.wetUntil = s.now + 2;
        if (lettering("word_brr")) return word(s, "word_brr", "BRR!", { x: from[0], y: from[1], w: b.h * 0.7, dur: 0.7 });
        return s.effect(0.7, "front", (g, t, k) => {
          g.globalAlpha = 1 - k;
          brush(g, "BRR!", from[0], from[1] - 60 * t, b.h * 0.2, "#bdf1ff");
        });
      default:
        return fly(s, from, away, kind === "lemonadespill" ? 1 : 2);
    }
  }

  /** The last one standing takes the arena. */
  async win(t: Table): Promise<void> {
    this.cap.cinema(1);
    const { s } = this;
    this.dropFlight();
    const a = t.result && !t.result.draw ? this.who(t.result.winner) : undefined;
    play("win");
    if (a) {
      const [x, y] = s.chest(a);
      relax(a);
      s.camera(x, y - a.h * 0.05, s.tall ? 1.18 : a.h > 640 ? 1.1 : 1.35, 0.7);
      s.hot(0.8, 0.6, x, y);
      celebrate(s, a);
    }
    await word(s, a ? "word_winner" : "word_draw", a ? "WINNER!" : "DRAW!", { dur: 1.7, w: s.tall ? 800 : 860, y: s.H * (s.tall ? 0.24 : 0.28) });
  }
}
