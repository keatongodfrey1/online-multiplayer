/**
 * The race's own clock for on-screen animations: real time, except that it
 * stands still while the race is paused, so a ship half way through a move
 * waits there with everything else.
 */
interface Wait {
  due: number;
  timer?: ReturnType<typeof setTimeout>;
  done: () => void;
}

export class GameClock {
  /** Time spent paused so far. */
  private lag = 0;
  private stoppedAt = 0;
  private waits = new Set<Wait>();

  now(): number {
    return (this.stoppedAt || performance.now()) - this.lag;
  }

  setPaused(on: boolean): void {
    if (on === !!this.stoppedAt) return;
    if (on) {
      this.stoppedAt = performance.now();
      for (const w of this.waits) clearTimeout(w.timer);
    } else {
      this.lag += performance.now() - this.stoppedAt;
      this.stoppedAt = 0;
      for (const w of this.waits) this.arm(w);
    }
  }

  sleep(ms: number): Promise<void> {
    return this.wait(ms).over;
  }

  /** A sleep that can also be ended early. */
  wait(ms: number): { over: Promise<void>; end: () => void } {
    let end = () => {};
    const over = new Promise<void>((resolve) => {
      const w: Wait = { due: this.now() + Math.max(0, ms), done: () => {} };
      w.done = end = () => {
        clearTimeout(w.timer);
        this.waits.delete(w);
        resolve();
      };
      this.waits.add(w);
      if (!this.stoppedAt) this.arm(w);
    });
    return { over, end };
  }

  private arm(w: Wait): void {
    w.timer = setTimeout(w.done, Math.max(0, w.due - this.now()));
  }
}
