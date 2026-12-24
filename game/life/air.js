// Life in the air: a flock of Alpine choughs that belongs to the cliff edges, eagles, paragliders circling in the lift, and wingsuit flyers who go off the big wall now and then.
import { ink, dress, dice, clamp, ease, wrap, TAU } from './stage.js';

export const AIR_LIMIT = { low: { birds: 10, gliders: 5, reach: 2200 }, medium: { birds: 18, gliders: 8, reach: 3200 }, high: { birds: 24, gliders: 11, reach: 4500 } };
const SPREAD = 4096, PERCHED = 2048;
const FABRIC = [0xd8402a, 0xf0b428, 0x2a7ac0, 0x3f9a4a, 0xe8e4da, 0xe06a28, 0x7a3a8a, 0x1f8a90].map(ink), DARK = [0x22252b, 0x2b3648, 0x3a3a3c].map(ink), SKIN = ink(0xd2a084);

export class Birds {
  constructor(stage, world) {
    this.stage = stage; this.world = world; this.cast = stage.cast('chough', AIR_LIMIT.high.birds); this.eagle = stage.cast('eagle', 2); this.count = AIR_LIMIT.medium.birds; this.home = null; this.homes = []; this.calls = { kind: 'choughs', pos: stage.eye.clone(), level: 0 }; this.fresh = true; this.alarm = 0;
    const r = dice(4242); this.all = Array.from({ length: AIR_LIMIT.high.birds }, (_, i) => ({ ...dress({ flags: SPREAD }), r, i, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, yaw: 0, pitch: 0, roll: 0, a: r() * TAU, wide: 0.55 + r() * 0.75, high: r(), turn: r() < 0.5 ? 1 : -1, beat: r() * 9, flap: 0, sit: 0, perch: null, wait: r() * 20, fright: 0, size: 0.95 + r() * 0.12 }));
    this.pair = [0, 1].map((i) => ({ ...dress(), a: i * 2.1, x: 0, y: 0, z: 0, flap: 0 }));
  }
  open(head, crowd) {
    const T = this.world.terrain; this.homes = head.choughs.map((h) => ({ x: h.x, y: h.y, z: h.z, at: h.at.map(([x, z]) => ({ x, z, y: T.height(x, z) })) }));
    // the flock knows where people eat: with a terrace on the cliff, that is where it hangs about
    const bar = crowd.filter((c) => c.prop === 'beer'); if (bar.length > 2) { const x = bar.reduce((s, c) => s + c.x, 0) / bar.length, y = bar.reduce((s, c) => s + c.y, 0) / bar.length, z = bar.reduce((s, c) => s + c.z, 0) / bar.length, near = this.homes.reduce((a, b) => (Math.hypot(a.x - x, a.z - z) < Math.hypot(b.x - x, b.z - z) ? a : b)); this.homes.push({ x: x + 34, y: y + 9, z, at: Math.hypot(near.x - x, near.z - z) < 350 ? near.at : [] }); }
  }
  /** Two or three of them come to the rail and look at the plates. */
  invite(spots) { if (!this.home || !spots) return false; let n = 0; for (const b of this.all.slice(0, this.count)) { if (n === 3) break; const p = spots.find((q) => !q.taken); if (!p) break; if (b.perch || b.fright) continue; b.perch = p; p.taken = true; b.wait = 40; n++; } return n > 0; }
  settle(b, h) { b.x = h.x + Math.sin(b.a) * 14 * b.wide; b.z = h.z + Math.cos(b.a) * 14 * b.wide; b.y = h.y + b.high * 9; b.vx = Math.cos(b.a) * 9 * b.turn; b.vz = -Math.sin(b.a) * 9 * b.turn; b.vy = 0; if (b.perch) b.perch.taken = false; b.perch = null; b.sit = 0; b.fright = 0; b.wait = 3 + b.r() * 22; if (b.i < h.at.length * 0.7 && !h.at[b.i].taken) { b.perch = h.at[b.i]; b.perch.taken = true; b.sit = 1; b.x = b.perch.x; b.y = b.perch.y; b.z = b.perch.z; b.yaw = b.a; b.wait = 15 + b.r() * 40; } }
  leave(b) { b.sit = 0; if (b.perch) b.perch.taken = false; b.perch = null; b.wait = 14 + b.r() * 26; b.vy = 3.2; b.vx = Math.sin(b.yaw) * 3; b.vz = Math.cos(b.yaw) * 3; }
  fly(b, h, you, speed, time, dt, still) {
    const S = this.stage, dx = b.x - you.pos.x, dy = b.y - you.pos.y - 1, dz = b.z - you.pos.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 0.01; b.fright = Math.max(0, b.fright - dt);
    if (d < (b.perch?.tame ? 1.2 + speed : b.sit ? 5 + Math.min(16, speed * 0.7) : speed > 7 ? 15 : 4)) { if (b.sit) this.leave(b); if (!b.fright) { this.alarm = 1; b.vx += dx / d * 7 + you.vel.x * 0.12 + (b.r() - 0.5) * 6; b.vy += Math.abs(dy) / d * 4 + 1.5 + b.r() * 3; b.vz += dz / d * 7 + you.vel.z * 0.12 + (b.r() - 0.5) * 6; } b.fright = 2 + b.r() * 1.6; }
    b.wait -= dt;
    if (b.sit) { if (b.wait < 0 && !still) this.leave(b); else { b.flags = PERCHED; b.mix = 0; b.row = S.row('choughsit', time * 0.8 + b.beat * 3); b.pitch = b.roll = 0; b.y = b.perch.y; return; } }
    if (b.wait < 0 && !b.perch && !b.fright) { const p = h.at[Math.floor(b.r() * h.at.length)]; if (p && !p.taken && Math.hypot(p.x - you.pos.x, p.z - you.pos.z) > 9) { b.perch = p; p.taken = true; } else b.wait = 6 + b.r() * 10; }
    // the flock wanders about its home together, and inside it each bird chases a point of its own
    b.a += b.turn * dt * 0.75 / b.wide; const wide = 9 * b.wide * (1 + 0.35 * Math.sin(time * 0.11 + b.i)); let tx = h.x + Math.sin(time * 0.17) * 20 + Math.sin(b.a) * wide, tz = h.z + Math.cos(time * 0.13) * 30 + Math.cos(b.a) * wide * 1.3, ty = h.y + 5 * Math.sin(time * 0.21) + b.high * 8 + 2.5 * Math.sin(time * 0.5 + b.i * 1.7), pull = 1.4, top = 11;
    if (b.perch && !b.fright) { tx = b.perch.x; ty = b.perch.y + 0.03; tz = b.perch.z; const l = Math.hypot(tx - b.x, tz - b.z); ty += Math.min(6, l * 0.28); top = clamp(l * 1.1, 1.2, 10); pull = 2.6; if (l < 0.5 && b.y - b.perch.y < 0.4) { b.sit = 1; b.vx = b.vy = b.vz = 0; b.x = tx; b.z = tz; b.wait = 12 + b.r() * 40; return; } }
    const ax = tx - b.x, ay = ty - b.y, az = tz - b.z, l = Math.sqrt(ax * ax + ay * ay + az * az) + 0.01, go = b.fright ? 14 : Math.min(top, 5 + l * 0.35), k = ease(b.fright ? 0.7 : pull, dt); if (b.perch && !b.fright) { b.vx += (ax / l * Math.min(go, top) - b.vx) * k; b.vz += (az / l * Math.min(go, top) - b.vz) * k; } else { b.vx += (ax / l * go - b.vx) * k; b.vz += (az / l * go - b.vz) * k; } b.vy += (clamp(ay * 0.8, -5, 3.4) - b.vy) * k;
    b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt; const floor = this.world.terrain.height(b.x, b.z) + (b.perch ? 0.02 : 2.5); if (b.y < floor) { b.y += (floor - b.y) * ease(8, dt); b.vy = Math.max(b.vy, 1); }
    const flat = Math.hypot(b.vx, b.vz), yaw = Math.atan2(b.vx, b.vz), turn = wrap(yaw - b.yaw) * ease(7, dt); b.yaw += turn; if (dt > 0) b.roll += (clamp(turn / dt * flat / 9.8, -1.1, 1.1) * -0.8 - b.roll) * ease(5, dt); b.pitch = -Math.atan2(b.vy, flat + 1.5) * 0.6;
    const work = b.fright || b.vy > 0.6 || flat < 5 ? 1 : Math.sin(time * 0.7 + b.i * 2.3) > 0.35 ? 1 : 0; b.flap += (work - b.flap) * ease(5, dt); b.beat += dt * (b.fright ? 1.5 : 1); b.flags = b.perch && !b.fright && flat < 4 ? SPREAD | PERCHED : SPREAD;
    b.row = S.row('choughglide', time + b.i); b.row2 = S.row('choughflap', b.beat); b.mix = b.flap;
  }
  update(dt, time, you, night) {
    const S = this.stage; this.alarm = Math.max(0, this.alarm - dt * 0.5); this.calls.level = 0; if (!this.homes.length) return;
    let h = null, m = 850 * 850; for (const q of this.homes) { const d = S.far2(q.x, q.y, q.z); if (d <= m) { m = d; h = q; } } // the last of two equal ones wins, which is the terrace
    if (h && night < 0.6) {
      if (h !== this.home && (!this.home || this.fresh || S.far2(this.home.x, this.home.y, this.home.z) > 500 * 500)) { this.home = h; for (const b of this.all) this.settle(b, h); }
      const speed = you.vel.length(), H = this.home; let x = 0, y = 0, z = 0;
      for (let i = 0; i < this.count; i++) { const b = this.all[i]; this.fly(b, H, you, speed, time, dt, dt === 0); x += b.x; y += b.y; z += b.z; if (S.far2(b.x, b.y, b.z) < 480 * 480 && S.sees(b.x, b.y, b.z, 1.5)) this.cast.add(b.x, b.y, b.z, b.yaw, b.pitch, b.roll, b.size * 1.1, b); }
      this.calls.pos.set(x / this.count, y / this.count, z / this.count); this.calls.level = clamp(1.1 - Math.sqrt(S.far2(this.calls.pos.x, this.calls.pos.y, this.calls.pos.z)) / 260, 0, 1) * (0.5 + 0.5 * this.alarm);
    } else if (!h) this.home = null;
    this.fresh = false;
    // a pair of eagles over whichever part of the valley you are in, on long flat circles
    const cx = Math.round(S.eye.x / 1100) * 1100 + 260, cz = Math.round(S.eye.z / 1100) * 1100 + 180, T = this.world.terrain, rock = Math.max(T.height(cx, cz), T.height(cx - 160, cz), T.height(cx + 160, cz), T.height(cx, cz - 160), T.height(cx, cz + 160));
    for (let i = 0; i < 2; i++) {
      const e = this.pair[i], R = 105 + i * 45, w = 11 / R; e.a = time * w + i * 2.4; const n = Math.sin(time * 0.05 + i * 2) > 0.8 ? 1 : 0; e.flap += (n - e.flap) * ease(2, dt); const x = cx + Math.sin(e.a) * R, z = cz + Math.cos(e.a) * R, y = rock + 95 + i * 28 + 22 * Math.sin(time * 0.04 + i * 3);
      if (night > 0.6 || S.far2(x, y, z) > 900 * 900 || !S.sees(x, y, z, 3)) continue; e.row = S.row('eagleglide', time + i * 2); e.row2 = S.row('eagleflap', time); e.mix = e.flap; this.eagle.add(x, y, z, e.a + Math.PI / 2, 0.02, -0.28, 1, e);
    }
  }
}

export class Flyers {
  constructor(stage, world) { this.stage = stage; this.world = world; this.canopy = stage.cast('paraglider', AIR_LIMIT.high.gliders + 3); this.suit = stage.cast('wingsuit', 3); this.count = AIR_LIMIT.medium.gliders; this.reach = AIR_LIMIT.medium.reach; this.gliders = []; this.jumpers = []; this.air = []; this.next = 6; }
  open(head) {
    const r = dice(977), one = (l) => l[Math.floor(r() * l.length)]; this.air = head.air; this.flights = head.flights;
    this.gliders = Array.from({ length: AIR_LIMIT.high.gliders }, (_, i) => { const main = one(FABRIC); let second = one(FABRIC); if (second === main) second = FABRIC[4]; return { ...dress({ tint: [main, one(DARK), DARK[0], SKIN], accent: second }), i, column: -1, t: r() * 900, wide: 0.45 + r() * 0.55, high: r(), side: 0, lift: 0 }; });
    this.jumpers = [0, 1, 2].map((i) => ({ ...dress({ tint: [FABRIC[(i * 3) % 8], DARK[i], DARK[0], SKIN], accent: FABRIC[(i * 3 + 2) % 8] }), i, path: null, s: 0, v: 0, x: 0, y: 0, z: 0, yaw: 0, pitch: 0, roll: 0, open: 0, a: 0 }));
  }
  soar(g, dt, time, you) {
    const [x0, z0, R, y0] = this.air[g.column], r = R * g.wide, turn = z0 % 300 ? 1 : -1; g.t += dt; const w = 9.5 / r, a = turn * g.t * w + g.i, wave = 0.5 + 0.5 * Math.sin(g.t * 0.011 + g.high * TAU); let x = x0 + Math.sin(a) * r, z = z0 + Math.cos(a) * r, y = y0 + 20 + wave * 270 + Math.sin(g.t * 0.4) * 1.5;
    // rules of the air: they make room for anyone flying straight at them
    const dx = x - you.pos.x, dy = y + 3 - you.pos.y, dz = z - you.pos.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz), near = d < 90 ? 1 - d / 90 : 0; g.lift += ((near ? (dy > 0 ? 34 : -34) * near : 0) - g.lift) * ease(0.9, dt); y += g.lift;
    if (this.stage.far2(x, y, z) > this.reach * this.reach || !this.stage.sees(x, y + 3, z, 8)) return; const slope = turn * Math.atan2(9.5 * w, 9.8); this.canopy.add(x, y, z, a + turn * Math.PI / 2, -0.03 + 0.02 * Math.sin(g.t * 0.7), -slope * 1.1, 1, g);
  }
  launch(j, you) {
    const f = this.flights[Math.floor(Math.random() * this.flights.length)], a = f[0], e = f[f.length - 1], d = Math.hypot(a[0] - you.pos.x, a[2] - you.pos.z); if (d > 2400 || d < 60 || Math.hypot(e[0] - you.pos.x, e[2] - you.pos.z) < 220) return; j.path = f; j.s = 0; j.v = 6; j.open = 0; j.a = 0; j.set = false;
  }
  jump(j, dt, time) {
    const S = this.stage, f = j.path;
    if (!j.open) {
      j.v += (47 - j.v) * ease(0.35, dt); j.s += j.v * dt / 47; const i = Math.min(f.length - 2, j.s | 0), k = clamp(j.s - i, 0, 1), A = f[i], B = f[i + 1], x = A[0] + (B[0] - A[0]) * k, y = A[1] + (B[1] - A[1]) * k, z = A[2] + (B[2] - A[2]) * k, dx = B[0] - A[0], dy = B[1] - A[1], dz = B[2] - A[2], yaw = Math.atan2(dx, dz);
      if (!j.set) { j.set = true; j.x = x; j.y = y; j.z = z; j.yaw = yaw; j.pitch = 0.5; j.roll = 0; } const q = ease(3, dt); j.x += (x - j.x) * q; j.y += (y - j.y) * q; j.z += (z - j.z) * q; const turn = wrap(yaw - j.yaw) * ease(1.6, dt); j.yaw += turn; if (dt > 0) j.roll += (clamp(turn / dt * -3, -0.8, 0.8) - j.roll) * ease(2, dt); j.pitch += (Math.atan2(-dy, Math.hypot(dx, dz)) - j.pitch) * ease(2, dt);
      if (j.s >= f.length - 1.02) { j.open = 0.01; j.cx = j.x; j.cz = j.z; }
      if (S.far2(j.x, j.y, j.z) < 1700 * 1700 && S.sees(j.x, j.y, j.z, 3)) this.suit.add(j.x, j.y, j.z, j.yaw, Math.PI / 2 + j.pitch - 0.12, j.roll, 1, j); return;
    }
    // canopy open: a slow spiral down to the meadows, packed up once nobody is close enough to see it go
    j.open = Math.min(1, j.open + dt * 0.7); j.a += dt * 0.24; const sp = 9, turn = 0.24 + 0.1 * Math.sin(j.a); j.yaw += turn * dt; j.x += Math.sin(j.yaw) * sp * dt; j.z += Math.cos(j.yaw) * sp * dt; j.y -= (4.2 - 1.2 * j.open) * dt; const agl = j.y - this.world.terrain.height(j.x, j.z), d = S.far2(j.x, j.y, j.z);
    if (agl < 1 || (agl < 60 && d > 500 * 500)) { j.path = null; return; } if (d < this.reach * this.reach && S.sees(j.x, j.y + 3, j.z, 8)) this.canopy.add(j.x, j.y, j.z, j.yaw, 0, -turn * 0.9, 0.35 + 0.65 * j.open, j);
  }
  update(dt, time, you, night, weather) {
    if (!this.air.length) return; const S = this.stage, fine = night < 0.4 && weather !== 'snow' && weather !== 'fog';
    if (fine) for (let i = 0; i < this.count; i++) {
      const g = this.gliders[i];
      if (g.column < 0 || Math.hypot(this.air[g.column][0] - S.eye.x, this.air[g.column][1] - S.eye.z) > this.reach * 1.15) { // two or three share a column of rising air, at different heights and all turning the same way
        let k = -1, m = 1e9; this.air.forEach((c, n) => { const d = Math.hypot(c[0] - S.eye.x, c[1] - S.eye.z), full = this.gliders.reduce((s, o) => s + (o !== g && o.column === n), 0), q = Math.abs(d - 900) + full * 420 + ((n * 37 + i * 91) % 17) * 45; if (q < m) { m = q; k = n; } }); g.column = k;
      }
      this.soar(g, dt, time, you);
    }
    this.next -= dt; if (this.next < 0) { this.next = 9 + Math.random() * 22; const j = this.jumpers.find((q) => !q.path); if (j && fine) this.launch(j, you); }
    for (const j of this.jumpers) if (j.path) this.jump(j, dt, time);
  }
}
