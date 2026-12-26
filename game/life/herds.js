// Animals on the ground: cows with bells and sheep on the green meadows, ibex on their ledges.
import { dress, dice, clamp, ease, wrap, TAU } from './stage.js';
import { MEADOW } from '../earth/landing.js';

export const HERD_LIMIT = { low: { share: 0.6, far: 420 }, medium: { share: 1, far: 650 }, high: { share: 1, far: 950 } };
const KINDS = { cow: { size: 0.98, shy: 5, walks: true, graze: 'cowgraze', stand: 'cowstand', wander: [14, 40] }, sheep: { size: 0.82, shy: 4, walks: false, graze: 'sheepgraze', stand: 'sheepstand', wander: [6, 18] }, ibex: { size: 1.12, shy: 0, walks: false, graze: 'ibexgraze', stand: 'ibexstand', wander: [10, 30] } };

export class Herds {
  constructor(stage, world) { this.stage = stage; this.world = world; this.casts = { cow: stage.cast('cow', 24, true), sheep: stage.cast('sheep', 16, true), ibex: stage.cast('ibex', 12, true) }; this.herds = []; this.share = 1; this.far = 650; this.sources = []; }
  open(head) {
    const T = this.world.terrain;
    for (const [kind, list] of [['cow', [...head.cows, MEADOW.herd]], ['sheep', head.sheep], ['ibex', head.ibex]]) for (const h of list) {
      const r = dice(Math.round(h.x * 7 + h.z)); r(); const spots = h.at.map(([x, z]) => ({ x, z, free: false })), keep = kind === 'cow' ? Math.max(1, spots.length - 2) : spots.length; // two spots stay empty so that there is somewhere to go
      const all = spots.slice(0, keep).map((s) => { const y = T.height(s.x, s.z); return { ...dress(), r, x: s.x, y, z: s.z, spot: s, yaw: r() * TAU, pitch: 0, roll: 0, phase: r(), shift: r() * 40, head: 0, act: r() < 0.7 ? 0 : 1, wait: r() * 25, move: 0, size: KINDS[kind].size * (0.93 + r() * 0.12), set: false }; });
      spots.slice(keep).forEach((s) => { s.free = true; });
      const source = kind === 'ibex' ? null : { kind: kind === 'cow' ? 'cows' : 'sheep', pos: this.stage.eye.clone().set(h.x, T.height(h.x, h.z), h.z), level: 0 }; if (source) this.sources.push(source);
      this.herds.push({ kind, x: h.x, z: h.z, y: T.height(h.x, h.z), spots, all, source });
    }
  }
  lie(a, L) { const T = this.world.terrain, s = Math.sin(a.yaw), c = Math.cos(a.yaw); a.y = T.height(a.x, a.z); a.pitch = Math.atan2(T.height(a.x - s * L, a.z - c * L) - T.height(a.x + s * L, a.z + c * L), 2 * L); a.roll = Math.atan2(T.height(a.x + c * 0.4, a.z - s * 0.4) - T.height(a.x - c * 0.4, a.z + s * 0.4), 0.8) * 0.4; }
  step(a, h, K, you, dt) {
    const dx = you.pos.x - a.x, dz = you.pos.z - a.z, d2 = dx * dx + dz * dz, near = d2 < 144 && Math.abs(you.pos.y - a.y) < 5, speed = Math.hypot(you.vel.x, you.vel.z);
    if (!a.set) { a.set = true; this.lie(a, 0.6); }
    a.wait -= dt; if (near && a.act === 0 && (speed > 3 || d2 < 25)) { a.act = 1; a.wait = 4 + a.r() * 4; } // heads up when somebody comes
    if (K.walks && a.act < 2 && ((near && d2 < K.shy * K.shy) || (a.wait < 0 && a.r() < 0.35))) { // move on to a free spot, away from whoever is pushing in
      let best = null, m = -1e9; for (const s of h.spots) if (s.free) { const q = (d2 < 144 ? Math.hypot(s.x - you.pos.x, s.z - you.pos.z) : 0) - Math.hypot(s.x - a.x, s.z - a.z) * 0.6; if (q > m) { m = q; best = s; } }
      if (best) { a.spot.free = true; best.free = false; a.spot = best; a.act = 2; }
    }
    if (a.act === 2) {
      const tx = a.spot.x - a.x, tz = a.spot.z - a.z, l = Math.hypot(tx, tz), brisk = near && d2 < 36 ? 1.5 : 1, v = 0.85 * brisk * a.move; if (l < 0.5) { a.act = a.r() < 0.7 ? 0 : 1; a.wait = K.wander[0] + a.r() * K.wander[1]; }
      const turn = wrap(Math.atan2(tx, tz) - a.yaw); a.yaw += clamp(turn, -0.7 * dt, 0.7 * dt); const go = v * Math.max(0.15, Math.cos(clamp(turn, -1.5, 1.5))) * dt; a.x += Math.sin(a.yaw) * go; a.z += Math.cos(a.yaw) * go; a.phase += go / 1.25 / 0.64 * a.size; this.lie(a, 0.6);
    } else if (a.wait < 0) { a.act = a.act ? 0 : a.r() < 0.6 ? 1 : 0; a.wait = K.wander[0] * (a.act ? 0.5 : 1) + a.r() * K.wander[1]; }
    a.move += ((a.act === 2 ? 1 : 0) - a.move) * ease(3, dt); a.head = a.head + ((a.act ? 1 : 0) - a.head) * ease(1.8, dt);
    const look = near && a.head > 0.7 ? clamp(wrap(Math.atan2(dx, dz) - a.yaw), -0.7, 0.7) : 0; a.look += (look - a.look) * ease(2.5, dt);
  }
  update(dt, time, you) {
    const S = this.stage, T = this.world.terrain;
    for (const h of this.herds) {
      const K = KINDS[h.kind], d = S.far2(h.x, h.y, h.z), cast = this.casts[h.kind]; if (h.source) h.source.level = 0; if (d > this.far * this.far) continue;
      if (h.kind !== 'ibex' && T.snowAt(h.x, h.z, h.y) > 0.2) continue; // under snow they are in the barn
      if (h.source) h.source.level = clamp(1 - Math.sqrt(d) / 320, 0, 1); const n = Math.ceil(h.all.length * this.share);
      for (let i = 0; i < n; i++) {
        const a = h.all[i]; this.step(a, h, K, you, dt); if (!S.sees(a.x, a.y + 0.7, a.z, 4)) continue;
        a.row = S.row(K.graze, time * 0.9 + a.shift); a.row2 = S.row(K.stand, time + a.shift); a.mix = a.head;
        if (a.move > 0.02) { a.row = a.row2; const c = S.clips.cowwalk; a.row2 = S.row('cowwalk', a.phase * c[1] / c[2]); a.mix = a.move; }
        cast.add(a.x, a.y - 0.02, a.z, a.yaw, a.pitch, a.roll, a.size, a);
      }
    }
  }
}
