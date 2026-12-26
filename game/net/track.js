// A rider seen from afar. Their states arrive eight times a second at best, unevenly, and each says when it was true by the sender's own
// clock. This keeps the last few and answers where they were a moment ago: drawn slightly in the past, the way between two states is always
// known, so a friend glides instead of hopping. Plain numbers only; Node checks it in tools/rooms.mjs.
import { snapshot } from './wire.js';

const KEEP = 12, BEHIND = 160, AHEAD = 0.25, LONG = 400, RUN_IN = 150, LOST = 6000; // ms drawn behind the newest state; seconds a rider may run on past it; a gap that was standing still, and the ms before its end that moving takes; ms of silence that mean gone
const copy = (a, o) => { o.t = a.t; o.flags = a.flags; o.x = a.x; o.y = a.y; o.z = a.z; o.vx = a.vx; o.vy = a.vy; o.vz = a.vz; o.qx = a.qx; o.qy = a.qy; o.qz = a.qz; o.qw = a.qw; o.yaw = a.yaw; o.sport = a.sport; o.pose = a.pose; o.gear = a.gear; o.riding = a.riding; o.kind = a.kind; o.s.set(a.s); return o; };

export class Track {
  constructor() { this.ring = Array.from({ length: KEEP }, snapshot); this.n = 0; this.head = 0; this.base = Infinity; this.jitter = 0; this.heard = -Infinity; }
  get delay() { return BEHIND + Math.min(200, this.jitter * 2); }
  /** The i-th newest state kept: 0 is the last to arrive. */
  _at(i) { return this.ring[(this.head - 1 - i + KEEP * 2) % KEEP]; }
  clear() { this.n = 0; this.base = Infinity; this.jitter = 0; }
  /** Keep a state that arrived at `now` (ms on this machine's clock). */
  add(s, now) {
    this.heard = now; if (this.n) { const newest = this._at(0); if (s.t < newest.t - 2000) this.clear(); else if (s.t <= newest.t) return; } // the sender began again, or said the same thing twice
    const lead = now - s.t; // their clock against ours, plus the journey: the smallest seen is the journey at its quickest
    this.base = Math.min(lead, this.base + 0.5); this.jitter += (Math.min(400, lead - this.base) - this.jitter) * 0.1;
    copy(s, this.ring[this.head]); this.head = (this.head + 1) % KEEP; this.n = Math.min(KEEP, this.n + 1);
  }
  quiet(now) { return now - this.heard > LOST; }
  /** Where the rider was, as drawn at `now`, into the snapshot `o`. False while nothing has arrived. */
  at(now, o) {
    if (!this.n) return false; const T = now - this.base - this.delay, newest = this._at(0);
    if (T >= newest.t) { const dt = Math.min(AHEAD, (T - newest.t) / 1000); copy(newest, o); o.x += o.vx * dt; o.y += o.vy * dt; o.z += o.vz * dt; return true; }
    let i = 1; while (i < this.n && this._at(i).t > T) i++; if (i >= this.n) { copy(this._at(this.n - 1), o); return true; }
    const a = this._at(i), b = this._at(i - 1); copy(a, o); let from = a.t; const gap = b.t - a.t;
    const far = Math.hypot(b.x - a.x, b.y - a.y, b.z - a.z), reach = 12 + (Math.hypot(a.vx, a.vy, a.vz) + Math.hypot(b.vx, b.vy, b.vz)) * 0.5 * (gap / 1000) * 3;
    if (far > reach) return true; // moved by a map, a rewind or a start: there, and then here
    if (gap > LONG) { from = b.t - RUN_IN; if (T <= from) return true; } // they stood; whatever happened, happened at the end
    const span = b.t - from, u = (T - from) / span, h = span / 1000, u2 = u * u, u3 = u2 * u, h00 = 2 * u3 - 3 * u2 + 1, h10 = u3 - 2 * u2 + u, h01 = -2 * u3 + 3 * u2, h11 = u3 - u2;
    o.x = h00 * a.x + h10 * h * a.vx + h01 * b.x + h11 * h * b.vx; o.y = h00 * a.y + h10 * h * a.vy + h01 * b.y + h11 * h * b.vy; o.z = h00 * a.z + h10 * h * a.vz + h01 * b.z + h11 * h * b.vz;
    o.vx = a.vx + (b.vx - a.vx) * u; o.vy = a.vy + (b.vy - a.vy) * u; o.vz = a.vz + (b.vz - a.vz) * u;
    const way = a.qx * b.qx + a.qy * b.qy + a.qz * b.qz + a.qw * b.qw < 0 ? -1 : 1; o.qx = a.qx + (way * b.qx - a.qx) * u; o.qy = a.qy + (way * b.qy - a.qy) * u; o.qz = a.qz + (way * b.qz - a.qz) * u; o.qw = a.qw + (way * b.qw - a.qw) * u;
    const n = Math.hypot(o.qx, o.qy, o.qz, o.qw) || 1; o.qx /= n; o.qy /= n; o.qz /= n; o.qw /= n;
    o.yaw = a.yaw + Math.atan2(Math.sin(b.yaw - a.yaw), Math.cos(b.yaw - a.yaw)) * u; for (let k = 0; k < o.s.length; k++) o.s[k] = a.s[k] + (b.s[k] - a.s[k]) * u;
    o.t = T; return true;
  }
}
