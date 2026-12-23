// The clocks that move everything. Vehicles of a line share one clock, so they meet where there are two tracks and never anywhere else.

/** Trains or cable cars shuttling between `stops` (distances along the line). `trains` are their places in the cycle: 0 starts at the first stop going out. */
export class Timetable {
  constructor(stops, trains, { speed, accel = 0.8, dwell = 20 }, seed = 0) {
    Object.assign(this, { stops, trains, speed, accel, dwell }); this.period = 2 * (stops.length - 1); this.k = seed % this.period; this.u = (seed * 0.37) % 1; this.v = 0; this.wait = 0;
    /** Set by whoever is waiting or riding: { v, a, dwell } replaces the everyday speed; `ref` is the train whose speed that is. */
    this.fast = null; this.ref = -1;
  }
  _stop(j) { j = ((j % this.period) + this.period) % this.period; return j < this.stops.length ? j : this.period - j; }
  from(i) { return this._stop(this.k + this.trains[i]); }
  to(i) { return this._stop(this.k + this.trains[i] + 1); }
  leg(i) { return Math.abs(this.stops[this.to(i)] - this.stops[this.from(i)]); }
  dir(i) { return Math.sign(this.stops[this.to(i)] - this.stops[this.from(i)]); }
  at(i) { const a = this.stops[this.from(i)]; return a + (this.stops[this.to(i)] - a) * this.u; }
  /** Metres per second along the line, signed. */
  velocity(i) { return this.dir(i) * this.v * (this.leg(i) / this.reach()); }
  reach() { if (this.ref >= 0) return this.leg(this.ref); let m = 1; for (let i = 0; i < this.trains.length; i++) m = Math.max(m, this.leg(i)); return m; }
  get docked() { return this.wait > 0; }
  /** Train that stands at a stop now and leaves it in direction `way` (0: either), or -1. */
  standing(stop, way = 0) { if (this.docked) for (let i = 0; i < this.trains.length; i++) if (this.from(i) === stop && (!way || this.dir(i) === way)) return i; return -1; }
  /** Next train to do so: fills out.i, and out.legs with the number of runs until it arrives, 0 when it stands there. */
  next(stop, way, out) { for (let m = this.docked ? 0 : 1; m < 2 * this.period + 2; m++) for (let i = 0; i < this.trains.length; i++) { const j = this.k + this.trains[i] + m; if (this._stop(j) === stop && (!way || Math.sign(this._stop(j + 1) - stop) === way)) { out.i = i; out.legs = m; return out; } } return out; }
  /** Seconds until train i reaches the end of its leg. */
  eta(i) { const f = this.fast || this, v = f.v && this.fast ? f.v : this.speed, a = this.fast ? f.a : this.accel, rem = (1 - this.u) * this.reach(), now = this.v; return Math.max(this.wait, 0) + rem / v + v / (2 * a) + Math.max(0, v - now) ** 2 / (2 * a * v); }

  advance(dt) {
    if (this.wait > 0) { this.wait -= dt; return; }
    const L = this.reach(), f = this.fast, a = f ? f.a : this.accel, rem = L * (1 - this.u), want = Math.min(f ? f.v : this.speed, Math.sqrt(2 * a * rem), rem * 1.1 + 0.12);
    this.v = want < this.v ? Math.max(want, this.v - 2.5 * a * dt) : Math.min(want, this.v + a * dt); this.u += (this.v * dt) / L;
    if (this.u >= 1 || rem < 0.002) { this.u = 0; this.v = 0; this.k = (this.k + 1) % this.period; this.wait = f ? f.dwell : this.dwell; }
  }
}

/** Speed that covers L metres in about `limit` seconds, or in less if the way is short. */
export function pace(L, limit, a, least) { const q = limit * limit - (4 * L) / a; return Math.max(least, q > 0 ? (a / 2) * (limit - Math.sqrt(q)) : (a * limit) / 2); }
