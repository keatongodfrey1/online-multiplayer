/**
 * How sharp the arena is drawn. A device that can't keep up gets a smaller picture, and gets the
 * sharp one back once things run smoothly. 30 pictures a second is normal (phones saving their
 * battery run at that), so only slower than that counts as slow.
 */
const SLOW = 0.045;
const STEP = 0.8;
const LOWEST = 0.55;
/** Seconds of smooth running before trying a sharper picture. */
const PATIENCE = 4;

export class Tuner {
  quality = 1;
  private slow = 0;
  private smooth = 0;
  private patience = PATIENCE;
  private sinceRaise = Infinity;

  /** Tell it how long the last picture took, in seconds. True when the sharpness should change. */
  took(sec: number): boolean {
    this.sinceRaise += sec;
    this.slow = this.slow * 0.96 + (sec > SLOW ? 0.04 : 0);
    this.smooth = this.slow < 0.05 ? this.smooth + sec : 0;
    if (this.slow > 0.6 && this.quality > LOWEST) {
      // Too sharp for this device after all: wait longer before trying again.
      if (this.sinceRaise < 15) this.patience = Math.min(120, this.patience * 3);
      this.quality *= STEP;
      this.slow = this.smooth = 0;
      return true;
    }
    if (this.quality < 1 && this.smooth > this.patience) {
      this.quality = Math.min(1, this.quality / STEP);
      this.slow = this.smooth = this.sinceRaise = 0;
      return true;
    }
    return false;
  }
}
