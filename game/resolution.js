// Holds 60 fps by easing the render resolution between the limits of the current graphics preset, and then leaves it alone.
// Browsers only report whole refresh intervals, so spare GPU time cannot be measured: it is found by trying a slightly higher
// resolution, and each size that turns out to be too much is left alone for twice as long as the one before.
const FRAMES = 40, STEP = 0.05, FIRST = 5, LONGEST = 480; // frames in a sample; seconds before a larger picture is tried, at first and at most
const SLOW = 1.12, LATE = 1.03; // too slow: one sample this far over the target, or a few seconds of it

/** Seconds between two refreshes of the display, seen while there is nothing to draw. Resolves to null in a hidden tab. */
export function displayPeriod() {
  return new Promise((done) => {
    const seen = []; let last = 0; const give = () => done(seen.length > 15 ? seen.sort((a, b) => a - b)[seen.length >> 2] : null), t = setTimeout(give, 4000);
    const tick = (now) => { if (last && now > last) seen.push((now - last) / 1000); last = now; if (seen.length < 60) requestAnimationFrame(tick); else { clearTimeout(t); give(); } }; requestAnimationFrame(tick);
  });
}

export class AdaptiveResolution {
  constructor(limits, dpr) { this.target = this.best = 1 / 60; this.setLimits(limits, dpr); }
  /** Tell it how often the display refreshes: a screen or a battery saver at 30 Hz is not a slow graphics card. */
  setDisplay(period) { if (period) this.target = this.best = Math.max(1 / 60, Math.min(1 / 20, period)); }
  setLimits({ min, start, max }, dpr = 1) {
    this.min = Math.min(min, dpr); this.max = Math.min(max, dpr); this.ratio = Math.min(start, dpr);
    this.wait = FIRST; this.good = 0; this.tried = false; this.from = null; this.trend = 0; this.hold();
  }
  /** Ignore the next moments: a menu closed, the tab came back or the picture was just resized. */
  hold(seconds = 0.6) { this.skip = seconds; this.n = this.sum = this.slow = 0; }
  /** Feed one frame time in seconds. Returns true when `ratio` changed. */
  sample(dt) {
    if (dt > 0.25) { this.hold(1); return false; }
    if (this.skip > 0) { this.skip -= dt; return false; }
    this.slow += Math.min(dt, this.target * 2); this.sum += dt; if (++this.n < FRAMES) return false; // a longer frame is a hitch and says nothing about the card
    const mean = this.slow / FRAMES, seconds = this.sum; this.n = this.sum = this.slow = 0; this.trend += (mean - this.trend) * 0.25; if (this.target > this.best && mean < Math.max(this.target * 0.85, this.best * 1.05)) { this.target = this.best; this.trend = mean; } // the display or the processor is quicker again
    if (mean > this.target * SLOW || this.trend > this.target * LATE) {
      this.good = 0; const over = this.tried; this.tried = false;
      if (over) { this.wait = Math.min(LONGEST, this.wait * 2); return this._set(this.ratio - STEP); }
      if (!this.from) this.from = { ratio: this.ratio, mean, cuts: 0 };
      // two cuts without any gain: the picture is not what takes the time. That pace is then the one to hold, at the size there was
      else if (this.from.cuts >= 2 && mean > this.from.mean * 0.93) { const { ratio } = this.from; this.from = null; this.target = Math.min(1 / 15, Math.max(mean, this.target)); return this._set(ratio); }
      if (!this.from.cuts++) this.wait = Math.min(LONGEST, this.wait * 2);
      return this._set(this.ratio * Math.max(0.78, Math.min(0.95, Math.sqrt(this.target / mean) + 0.03)));
    }
    this.from = null; this.good += seconds; if (this.tried && this.good > 6) this.tried = false;
    if (this.good < this.wait || this.ratio >= this.max - 1e-3) return false;
    this.good = 0; this.tried = true; return this._set(this.ratio + STEP);
  }
  _set(r) {
    r = Math.max(this.min, Math.min(this.max, Math.round(r / STEP) * STEP)); if (Math.abs(r - this.ratio) < 1e-3) return false;
    this.ratio = r; this.trend = 0; this.hold(); return true;
  }
}
