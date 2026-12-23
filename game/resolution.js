// Holds 60 fps by easing the render resolution between the limits of the current graphics preset.
// Browsers only report whole refresh intervals, so spare GPU time cannot be measured: it is found by trying a slightly
// higher resolution now and then, and trying less often each time that turns out to be too much.
const TARGET = 1 / 60, WINDOW = 40, SLOW = TARGET * 1.12, STEP = 0.05;

export class AdaptiveResolution {
  constructor(limits, dpr) { this.setLimits(limits, dpr); }
  setLimits({ min, start, max }, dpr = 1) {
    this.min = Math.min(min, dpr); this.max = Math.min(max, dpr); this.ratio = Math.min(start, dpr);
    this.wait = 5; this.stuck = 30; this.good = 0; this.probing = false; this.from = null; this.hold();
  }
  /** Ignore the next moments: a menu closed, the tab came back or the picture was just resized. */
  hold(seconds = 0.6) { this.skip = seconds; this.n = this.sum = 0; }
  /** Feed one frame time in seconds. Returns true when `ratio` changed. */
  sample(dt) {
    if (dt > 0.25) { this.hold(1); return false; }
    if (this.skip > 0) { this.skip -= dt; return false; }
    this.sum += dt; if (++this.n < WINDOW) return false;
    const mean = this.sum / this.n, seconds = this.sum; this.n = this.sum = 0;
    if (mean > SLOW) {
      this.good = 0;
      if (this.probing) { this.probing = false; this.wait = Math.min(120, this.wait * 2); return this._set(this.ratio - STEP); }
      if (!this.from) this.from = { ratio: this.ratio, mean, cuts: 0 };
      // two cuts without any gain mean the picture is not the bottleneck (a 30 Hz display, battery saver, a busy CPU)
      else if (this.from.cuts >= 2 && mean > this.from.mean * 0.93) { const r = this.from.ratio; this.from = null; const c = this._set(r); this.hold(this.stuck); this.stuck = Math.min(300, this.stuck * 3); return c; }
      this.from.cuts++;
      return this._set(this.ratio * Math.max(0.78, Math.min(0.95, Math.sqrt(TARGET / mean) + 0.03)));
    }
    this.from = null; this.good += seconds;
    if (this.probing && this.good > 6) this.probing = false;
    if (this.good < this.wait || this.ratio >= this.max) return false;
    this.good = 0; this.probing = true; return this._set(this.ratio + STEP);
  }
  _set(r) {
    r = Math.max(this.min, Math.min(this.max, Math.round(r / STEP) * STEP)); if (Math.abs(r - this.ratio) < 1e-3) return false;
    this.ratio = r; this.hold(); return true;
  }
}
