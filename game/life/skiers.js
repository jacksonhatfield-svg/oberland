// Other people on the snow: linked turns down the runs from the lifts, giving way to you and to each other.
import { Course, GATES } from '../run/course.js';
import { JUMPS } from '../earth/run.js';
import { ink, dress, dice, blocked, clearWay, clamp, ease, wrap, TAU } from './stage.js';

const SKIS = 256, BOARD = 512, PACK = 128, RANGE = 1100, FROM = 180, TO = 2690, STEP = 9;
export const SKIER_LIMIT = { low: 12, medium: 18, high: 25 };
const JACKETS = [0xb5402a, 0x2a5f8a, 0xd0a030, 0x2f6a4f, 0x6a3a6a, 0xc8c4b8, 0x30343c, 0x1f7a80, 0xc0602c, 0x7f8f3a].map(ink), TROUSERS = [0x1b1d22, 0x2b3648, 0x4a4a48, 0x6a5a40, 0x8a8a84].map(ink), HELMET = [0x1c1d20, 0xd8d6d0, 0x3a4a5a, 0x7a2a24].map(ink), SKI = [0x1f5f9a, 0xc0392b, 0xe0b030, 0x2c2f33, 0x2f8a6a, 0xd8d4c8].map(ink), SKIN = ink(0xd2a084);

/** The run as other people ride it: from below the first jump to the big wedge, round the jumps on the right, past the gates of the race on the side they leave free, and off beside the poles at the end. */
function race() {
  const c = new Course(), n = Math.floor((TO - FROM) / STEP), out = { x: new Float32Array(n), z: new Float32Array(n), ax: new Float32Array(n), az: new Float32Array(n), w: new Float32Array(n), n }, near = (d, flat, end) => 1 - Math.max(0, Math.min(1, (d - flat) / (end - flat)));
  for (let i = 0; i < n; i++) { const s = FROM + i * STEP, q = c.point(s), by = Math.max(0, ...JUMPS.map((j) => near(Math.abs(s - j.s), 30, 80))), off = by * (q.half - 3), end = near(TO - s, 0, 70), r0 = off + (q.half + 5 - off) * end; let sum = 0, to = 0, gate = 0; for (const [at, mid] of GATES) { const d = Math.abs(s - at), k = Math.max(0, 1 - d / 70) ** 2; sum += k; to += k * -Math.sign(mid) * (q.half - 4.5); gate = Math.max(gate, near(d, 45, 95)); } // and past each gate of the race on the side it leaves free, in a narrow file: its lane is the player's
    const r = r0 + ((sum ? to / sum : 0) - r0) * gate * (1 - end); out.x[i] = q.x - Math.cos(q.yaw) * r; out.z[i] = q.z + Math.sin(q.yaw) * r; out.w[i] = (q.half - 3 - (q.half - 5) * Math.max(by, end)) * (1 - gate) + 3 * gate; }
  for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), l = Math.hypot(out.x[b] - out.x[a], out.z[b] - out.z[a]) || 1; out.ax[i] = (out.x[b] - out.x[a]) / l; out.az[i] = (out.z[b] - out.z[a]) / l; } return out;
}

export class Skiers {
  constructor(stage, world, far) { this.stage = stage; this.world = world; this.cast = stage.cast('skier', SKIER_LIMIT.high); this.far = far; this.near = []; this.all = []; this.count = SKIER_LIMIT.medium; this.tick = 0; this.fresh = true; }
  open(head) {
    this.runs = head.runs.map((r) => { let first = 0, last = r.w.length; const at = (i) => blocked(this.world, r.p[i * 2] / 10, r.p[i * 2 + 1] / 10, 5); while (at(first)) first++; while (at(last - 1)) last--; // on the snow, not in the lift hall
      const n = last - first, x = new Float32Array(n), z = new Float32Array(n); for (let i = 0; i < n; i++) { x[i] = r.p[(first + i) * 2] / 10; z[i] = r.p[(first + i) * 2 + 1] / 10; } clearWay(this.world, x, z, 5, 24); const ax = new Float32Array(n), az = new Float32Array(n); for (let i = 0; i < n; i++) { const a = Math.max(0, i - 1), b = Math.min(n - 1, i + 1), l = Math.hypot(x[b] - x[a], z[b] - z[a]) || 1; ax[i] = (x[b] - x[a]) / l; az[i] = (z[b] - z[a]) / l; } return { x, z, ax, az, n, w: Float32Array.from(r.w.slice(first, last)) }; });
    this.race = race(); this.all = Array.from({ length: SKIER_LIMIT.high }, (_, i) => {
      const r = dice(i * 6007 + 91); r(); const board = r() < 0.3, one = (l) => l[Math.floor(r() * l.length)];
      return { ...dress(), r, board, clip: board ? 'board' : 'ski', flags: (board ? BOARD : SKIS) | (r() < 0.3 ? PACK : 0), tint: [one(JACKETS), one(TROUSERS), one(HELMET), SKIN], accent: one(SKI), run: null, s: 0, v: 0, cruise: 8 + r() * 7, wave: 26 + r() * 18, swing: 3.5 + r() * 4.5, phase: r() * TAU, off: 0, dodge: 0, give: 0, x: 0, y: 0, z: 0, yaw: 0, lean: 0, pitch: 0, slow: 0, still: 0, size: 0.94 + r() * 0.09 };
    });
  }
  /** Somewhere on a run, near enough to matter and where nobody sees them appear. */
  place(k, you, near) {
    const T = this.world.terrain, S = this.stage; k.run = null;
    for (let t = 0; t < 6; t++) {
      const run = this.onRun && k.r() < 0.6 ? this.race : this.runs[Math.floor(k.r() * this.runs.length)], i = Math.floor(k.r() * (run.n - 12)), x = run.x[i], z = run.z[i], d = Math.hypot(x - you.pos.x, z - you.pos.z), y = T.height(x, z);
      if (d > RANGE * 0.8 || d < 45 || T.snowAt(x, z, y) < 0.55 || (!near && d < 420 && S.sees(x, y + 1, z, 3))) continue;
      k.run = run; k.s = i; k.v = k.cruise * 0.8; k.off = k.dodge = k.give = 0; k.still = 0; k.set = false; return;
    }
  }
  move(k, you, dt, turnFor) {
    const T = this.world.terrain, w = k.run, i = Math.min(w.n - 2, k.s | 0), f = k.s - i, dx = w.x[i + 1] - w.x[i], dz = w.z[i + 1] - w.z[i], l = Math.hypot(dx, dz) || 1, ux = w.ax[i] + (w.ax[i + 1] - w.ax[i]) * f, uz = w.az[i] + (w.az[i + 1] - w.az[i]) * f, wide = w.w[i] + (w.w[i + 1] - w.w[i]) * f;
    if (turnFor) { // look ahead now and then: someone in the way slows you down
      k.slow = 0; for (const o of this.all) if (o !== k && o.run === w && o.s > k.s && (o.s - k.s) * l < 14 && Math.abs(o.x - k.x) + Math.abs(o.z - k.z) < 14) k.slow = 1;
    }
    const swing = Math.max(0.6, Math.min(k.swing, wide - 1.5)), grade = clamp((T.height(w.x[i], w.z[i]) - T.height(w.x[i + 1], w.z[i + 1])) / l, -0.1, 0.8), end = k.s > w.n - 8 || T.snowAt(k.x, k.z, k.y) < 0.3, want = end ? 0 : k.cruise * clamp(0.55 + grade * 1.6, 0.45, 1.35) * (k.slow ? 0.55 : 1);
    k.v += clamp(want - k.v, -4 * dt, 2.2 * dt);
    const turn = Math.cos(k.phase), along = k.v * (1 - 0.18 * Math.abs(turn)); k.phase += along / k.wave * TAU * dt; k.s = Math.min(w.n - 1.001, k.s + along * dt / l); if (k.v < 0.3) k.still += dt;
    // give way: whoever is on the run ahead is passed four metres clear, on the side with more room
    const rx = you.pos.x - k.x, rz = you.pos.z - k.z, d = Math.hypot(rx, rz), close = d < 32 && Math.abs(you.pos.y - k.y) < 9 && rx * ux + rz * uz > -4; if (close) { const at = k.off + rz * ux - rx * uz, side = k.give > 0.2 ? Math.sign(k.dodge - at) || 1 : k.off > at ? 1 : -1, to = at + side * 4.2; k.dodge = Math.abs(to) > wide + 1.5 ? at - side * 4.2 : to; }
    k.give += ((close ? 1 : 0) - k.give) * ease(close ? 1.8 : 0.8, dt); const swung = Math.sin(k.phase) * swing; k.off = swung + (clamp(k.dodge, -wide - 5, wide + 5) - swung) * k.give;
    const off = k.off, tx = w.x[i] + dx * f - uz * off, tz = w.z[i] + dz * f + ux * off, mx = tx - k.x, mz = tz - k.z, m = Math.hypot(mx, mz); k.x = tx; k.z = tz;
    const y = T.height(tx, tz); if (k.set && dt > 0 && m > 0.01 * dt) { const heading = Math.atan2(mx, mz), dy = wrap(heading - k.yaw) * ease(9, dt); k.yaw += dy; const rate = clamp(-dy / dt * k.v / 9.8, -1.2, 1.2) * 0.62; k.lean += (rate - k.lean) * ease(6, dt); } else if (!k.set) { k.yaw = Math.atan2(dx, dz); k.set = true; k.lean = 0; }
    // skis bridge a dip as long as they are, and a tilted ski or board stands on its edge
    const s = Math.sin(k.yaw), c = Math.cos(k.yaw), back = T.height(tx - s * 0.8, tz - c * 0.8), fore = T.height(tx + s * 0.8, tz + c * 0.8), g = Math.atan2(back - fore, 1.6); k.y = y + 0.05 + clamp((back + fore) / 2 - y, 0, 0.2) * 0.8 + Math.abs(k.lean) * (k.board ? 0.13 : 0.05); const side = Math.atan2(T.height(tx + c * 0.5, tz - s * 0.5) - T.height(tx - c * 0.5, tz + s * 0.5), 1); k.pitch = g; k.roll = side * 0.55;
  }
  update(dt, time, you) {
    if (!this.runs) return; const S = this.stage, P = this.world.particles, n = this.count, fresh = this.fresh; this.tick++; this.near.length = 0;
    for (let i = 0; i < n; i++) {
      const k = this.all[i];
      if (fresh) k.run = null; // you have just arrived somewhere else
      if (!k.run) { if (fresh || (this.tick + i) % 20 === 0) this.place(k, you, fresh); if (!k.run) continue; }
      this.move(k, you, dt, (this.tick + i) % 12 === 0);
      const d = S.far2(k.x, k.y, k.z), gone = Math.hypot(k.x - you.pos.x, k.z - you.pos.z), seen = S.sees(k.x, k.y + 1, k.z, 3);
      if (gone > RANGE || (k.still > 6 && (!seen || gone > 250))) { k.run = null; continue; }
      if (!seen) continue;
      k.row = S.at(k.clip, 0.5 + k.lean / 1.7); k.look = clamp(-k.lean * 0.6, -0.5, 0.5);
      if (d < 95 * 95) this.near.push(k); (d < 95 * 95 ? this.cast : this.far).add(k.x, k.y, k.z, k.yaw, k.pitch, k.roll, k.size, k);
      const spray = Math.abs(k.lean) * k.v; if (dt > 0 && d < 160 * 160 && spray > 3 && k.r() < dt * spray * 3.2) { const o = Math.sign(k.lean), c = Math.cos(k.yaw), s = Math.sin(k.yaw); P.spawn(k.x - s * 0.3, k.y + 0.08, k.z - c * 0.3, c * o * 1.6 + s * k.v * 0.4, 1.1 + k.r(), -s * o * 1.6 + c * k.v * 0.4, 0.2 + k.r() * 0.35, 0.6 + k.r() * 0.7, 0.4); }
    }
    this.fresh = false;
  }
  /** Those close by are drawn in detail but cast the simple body's shadow. */
  shadows() { for (const k of this.near) this.far.add(k.x, k.y, k.z, k.yaw, k.pitch, k.roll, k.size, k); }
}
