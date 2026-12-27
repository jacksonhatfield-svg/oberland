// The nets beside the run: where they stand, for whoever draws them (game/pistes.js), and what they do to somebody who rides into one. No three.js.
import { BANNERS, Course, LIP } from './course.js';

const BEND = 210, HOLDS = 330, BEFORE = 24, AFTER = 78, OUT = 4.5, TOP = 1.5, CELL = 16; // a bend tighter than this has boards; one tighter than HOLDS has nets on its outside, from so many metres BEFORE it to so many AFTER, because nobody leaves the piste in a bend, but behind it; metres they stand outside the edge; the height that clears them
export { BEND };
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** Lengths of net along the run: { a, b: [x, y, z], side: 1 if they stand on the rider's right }. `H(x, z)` is the ground. */
export function netting(H) {
  const c = new Course(), on = (s, side, out) => { const q = c.point(s), w = side * (q.half + out); return [q.x - Math.cos(q.yaw) * w, q.z + Math.sin(q.yaw) * w]; }, bend = (s) => wrap(c.point(s + 14).yaw - c.point(s - 14).yaw) / 28, at = (s, side) => { const [x, z] = on(s, side, OUT); return [x, H(x, z), z]; }, out = [];
  for (let s = 30; s < LIP - 60; s += 6) for (const side of [1, -1]) { // round the outside of a bend, and wherever a fall would not stop beside the run
    const k = Math.max(...[-AFTER, -52, -26, 0, BEFORE].map((d) => bend(s + d) * side)), [a, b, d] = [2, 16, 35].map((o) => on(s, side, o)), y = H(...a), drop = y - H(...b) > 7 && y - H(...d) > 14; if (k > 1 / HOLDS || BANNERS.some(([at]) => Math.abs(at - s) < 16) || drop || side > 0 && s < 420) out.push({ a: at(s, side), b: at(s + 6, side), side, s });
  }
  return out;
}

export class Nets {
  constructor(terrain) { this.cells = new Map(); this.terrain = terrain; this.add(netting((x, z) => terrain.height(x, z))); }
  add(list) { for (const n of list) { const seen = new Set(); for (const f of [0, 0.5, 1]) { const k = this._key(n.a[0] + (n.b[0] - n.a[0]) * f, n.a[2] + (n.b[2] - n.a[2]) * f); if (seen.has(k)) continue; seen.add(k); if (this.cells.has(k)) this.cells.get(k).push(n); else this.cells.set(k, [n]); } } }
  _key(x, z) { return Math.floor(x / CELL) * 4096 + Math.floor(z / CELL); }
  /** Holds somebody who comes from the snow side and is not above the net: he is caught, turned along it and loses what he brought with him across. From behind anybody may slip under. `again`: he is still leaning on it, which costs no more. Returns how hard it was, in m/s, or 0. */
  hold(x0, z0, pos, vel, again = false) {
    const i = Math.floor(pos.x / CELL), j = Math.floor(pos.z / CELL);
    for (let u = i - 1; u <= i + 1; u++) for (let v = j - 1; v <= j + 1; v++) for (const { a, b, side } of this.cells.get(u * 4096 + v) || []) {
      const ex = b[0] - a[0], ez = b[2] - a[2], L = Math.hypot(ex, ez), nx = (side * ez) / L, nz = (-side * ex) / L; // towards the snow
      const d1 = (pos.x - a[0]) * nx + (pos.z - a[2]) * nz - 0.4, d0 = (x0 - a[0]) * nx + (z0 - a[2]) * nz - 0.4; if (d1 >= 0 || d0 < -0.45) continue;
      const t = ((pos.x - a[0]) * ex + (pos.z - a[2]) * ez) / (L * L); if (t < -0.02 || t > 1.02 || pos.y > a[1] + (b[1] - a[1]) * t + TOP) continue;
      const into = -(vel.x * nx + vel.z * nz); pos.x -= nx * d1; pos.z -= nz * d1; if (into <= 0) continue;
      const hs = Math.hypot(vel.x, vel.z), keep = again ? 1 : 1 - 0.3 * (into / hs), back = into + Math.min(2.5, 0.25 * into); vel.x = (vel.x + nx * back) * keep; vel.z = (vel.z + nz * back) * keep; return into;
    }
    return 0;
  }
}
