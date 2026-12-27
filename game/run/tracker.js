// Follows a rider down the run and says what has happened. No drawing and no sound, so tools/run.mjs can play it in Node.
import { BEATS, Course, EDGE, GATE, GATES, GLIDE, LAND, LIGHTS, LIP, LIT, PULL, RIM, START, SUIT } from './course.js';

const BESIDE = 6, FLUNG = 25, GONE = 400; // metres outside the edge of the piste that still count as being on it, on the snow and in the air, and from the line where somebody is taken to be on a way of their own
const REACH = 170; // how far the way back may be; nobody is sent further than that, nor uphill: R is quicker
const LOST = 1, GIVE_UP = 55, LONGEST = 1200, SHAKEN = 5, FLYING = 3, MOVING = 1.2; // seconds: off the piste until the way back is shown, far away and moving until the run ends by itself, moving on the snow until it ends; how long after a crash coming to the ground is still that fall; in the air again for so long, it is forgotten; m/s below which somebody is standing: nothing ends because they stopped to look
const clamp = (v, a, b) => Math.max(a, Math.min(b, v)), BY_WAY = new Set(['ski', 'board', 'wingsuit', 'walk']);

const WIDE = 5, FIRM = 9; // metres inside the edge of the piste where a jump should come down, and how hard a flight is bent to get there, in m/s2
const SEEN = 1.5, AHEAD = 0.45, REACH_BY = 0.3; // a gate has been seen once it lay ahead for so many seconds, within so many radians of the way the rider was going, and near enough to the side to be steered into: so many metres across for every metre still to go
const HELP = 7, NEARLY = 7, SOON = 1.5; // how hard, in m/s2, a line that all but goes through the next gate is bent into it; by how many metres it may be out for that; and from how many seconds before
const ahead = new Course();

export class Tracker {
  /** `say(what, detail)`: 'start', 'beat', 'gate' or 'light' with how many in a row, 'miss' for a gate that somebody was going for, 'finish' or 'abort'. */
  constructor(say) { this.say = say; this.course = new Course(); this.on = false; this.reset(); }
  reset() { this.time = this.out = this.busy = this.away = this.idle = this.down = this.beat = this.s = this.good = this.way = 0; this.flown = this.fell = false; this.hurt = 99; this.y0 = 0; this.course.s = 0; this.offer = false; this.lost = false; this.gate = this.light = this.row = 0; this.beside = 0; this.sight = GATES.map(() => 0); this.taken = 0; }
  start(p) { this.reset(); this.on = true; this.y0 = p.pos.y; this.say('start', { height: Math.round(p.pos.y), length: Math.round(this.course.length) }); this._beat(0); }
  stop(why) { if (!this.on) return; this.on = this.offer = this.lost = false; this.say('abort', { why, time: this.time }); }
  _beat(i) { this.beat = i + 1; const { id, title } = BEATS[i]; this.say('beat', { id, title, n: i, time: this.time }); }

  /** One physics step. */
  step(p, dt, sport) {
    if (!this.on) return; this.time += dt; const { x, y, z } = p.pos, v = p.vel.length(), c = this.course;
    if (!BY_WAY.has(sport)) return this.stop('sport'); if (v > MOVING) this.busy += dt; if (this.busy > LONGEST) return this.stop('time');
    if (!this.flown) {
      const was = c.s, off = c.off; c.find(x, z, this.out > LOST); this._gates(was, off, c); this._see(p, dt, v); const beside = c.far - c.point(c.s).half, near = beside < (p.onGround ? BESIDE : FLUNG); this.beside = beside; if (near) { this.s = Math.max(this.s, Math.min(c.s, this.s + 60)); this.way = this.s; if (p.onGround && beside < 0) this.good = c.s; }
      if (!p.onGround && (sport === 'wingsuit' || x > RIM.x + 46)) this.flown = true;
      this.out = near ? 0 : this.out + dt; this.lost = this.offer = this.out > LOST; if (this.lost) { this._aim(p.pos); if (this.to) this.to.far = beside; } else this.to = null;
      this.away = c.far < GONE ? 0 : v > MOVING ? this.away + dt : this.away; if (this.away > GIVE_UP) return this.stop('elsewhere');
    } else {
      // falling down the wall is not a way to finish: whoever comes to the ground out of a crash goes back to the edge. A knock under the canopy is forgiven
      const hurt = p.stun > 0; this.hurt = hurt && p.mode !== 'chute' ? 0 : this.hurt + dt; if (p.onGround && this.hurt < SHAKEN) this.fell = true; else if (!p.onGround && this.hurt > FLYING) this.fell = false;
      this.lost = false; this.offer = this.fell; this.idle = this.fell ? this.idle + dt : 0; if (this.idle > GIVE_UP) return this.stop('rest');
      if (!p.onGround && !hurt) this._lights(x, z); this.way = Math.max(this.way, c.length + Math.max(0, RIM.z - z)); this.down = p.onGround && !hurt && !this.fell && y < 1000 ? this.down + dt : 0;
      if (this.down > 0.5 || (this.down > 0 && v < 2)) { this.on = false; return this.say('finish', { time: this.time - this.down, drop: Math.round(this.y0 - y), away: Math.round(Math.hypot(x - LAND.x, z - LAND.z)) }); }
    }
    while (this.beat < BEATS.length) { const b = BEATS[this.beat]; if (b.s != null ? this.s >= b.s || this.flown : this.flown && z < b.z) this._beat(this.beat); else break; }
  }
  /** Between two flags, or past them on the wrong side. In the air it counts as well. */
  _gates(was, off, { s, off: now }) {
    while (this.gate < GATES.length && GATES[this.gate][0] <= s) { const [at, mid] = GATES[this.gate++]; if (was > at || s - was > 20) continue; const o = off + (now - off) * ((at - was) / Math.max(1e-6, s - was)), by = Math.abs(o - mid) - GATE / 2 - 0.4, had = this.row; this.row = by < 0 ? had + 1 : 0; if (by < 0) { this.taken++; this.say('gate', { row: this.row, n: this.gate }); } else if ((had || by < NEARLY) && this.taken && this.sight[this.gate - 1] >= SEEN) this.say('miss', { row: had, n: this.gate }); }
  }
  /** How long each of the next two gates (they stand 60 m apart, so the one after is in sight too) has lain plainly ahead of a rider who could still have steered into it. Only such a gate can be missed out loud: one that came up behind a fall, from the side or out of reach is passed in silence, and so is every gate until the first has been taken, because whoever has not found out what they are learns nothing from being told off. */
  _see(p, dt, v) {
    if (this.lost || p.stun > 0 || v < 6) return; const c = this.course, way = Math.atan2(p.vel.x, p.vel.z);
    for (let k = this.gate; k < Math.min(GATES.length, this.gate + 2); k++) { const g = GATES[k], left = g[0] - c.s; if (left < 4 || left > 150) continue;
      const q = ahead.point(g[0]), gx = q.x - Math.cos(q.yaw) * g[1], gz = q.z + Math.sin(q.yaw) * g[1], to = Math.atan2(gx - p.pos.x, gz - p.pos.z), turn = Math.abs(Math.atan2(Math.sin(to - way), Math.cos(to - way)));
      if (turn < AHEAD && Math.abs(c.off - g[1]) < GATE / 2 + REACH_BY * left) this.sight[k] += dt; }
  }
  _lights(x, z) { while (this.light < LIGHTS.length) { const [lx, lz] = LIGHTS[this.light], hit = Math.hypot(lx - x, lz - z) < LIT; if (!hit && z > lz - 20) return; this.light++; if (hit) this.say('light', { n: this.light }); } }
  /** What to make for in the air: the next light along the wall, then the meadow. */
  get goal() { const l = LIGHTS[this.light]; return l ? (this._goal ||= LIGHTS.map(([x, z]) => ({ x, z, light: true })))[this.light] : LAND; }
  /** The next gate of the race, once it is near enough to be seen: { x, z, left }, or null. */
  get race() { const g = GATES[this.gate]; if (!this.on || this.flown || this.lost || !g || g[0] - this.s > 170) return null; const q = this.course.point(g[0]), r = (this._race ||= {}); r.x = q.x - Math.cos(q.yaw) * g[1]; r.z = q.z + Math.sin(q.yaw) * g[1]; r.left = g[0] - this.s; return r; }
  /** Where R puts back a rider who has left the line or come to rest: the last place on it, with some way on. */
  back() {
    if (this.fell) { this.flown = this.fell = this.offer = this.lost = false; this.hurt = 99; this.out = this.idle = this.down = 0; this.course.s = this.good = this.s = EDGE.s; this.light = 0; const q = this.course.point(EDGE.s); return { x: q.x, z: q.z, yaw: q.yaw, sport: START.sport, speed: EDGE.speed }; }
    const q = this.course.point(Math.max(0, this.good - 15)); this.course.s = this.good; this.s = Math.max(0, this.good - 15); this.row = 0; this.out = this.idle = this.away = 0; this.to = null; this.offer = this.lost = false; return { x: q.x, z: q.z, yaw: q.yaw, sport: START.sport, speed: Math.min(22, q.v * 0.7) };
  }
  /** Seconds of fall ahead before the wingsuit is offered, or nothing for what is usual: before the railway only a real cliff counts. */
  suitAt(p) { return this.on && !this.flown && !this.lost && p.pos.x < RIM.x + 14 ? SUIT : undefined; }
  /** What the ride itself goes by while the run is on (game/sports). */
  tell(world, p) { world.suitAt = this.suitAt(p); world.glideAt = this.glideAt(p); world.onRun = this.on; world.landAt = this.on && this.flown ? LAND : null; world.keep = this.on && !this.flown && !this.lost && this.s < LIP - 60 ? (this._keep ||= (q) => this.keep(q)) : null; world.lure = this.on && !this.flown && !this.lost ? (this._lure ||= (q) => this.lure(q)) : null; world.flow.again = this.on ? 0 : 100; }
  /** Which way, and how hard, to bend a jump that would come down beside the piste: m/s2 to the right, or 0. */
  keep(p) {
    const t = clamp(p.landIn, 0, 4); if (t < 0.25) return 0; ahead.s = this.course.s; ahead.find(p.pos.x + p.vel.x * t, p.pos.z + p.vel.z * t); if (ahead.far > 90) return 0;
    const over = Math.abs(ahead.off) - (ahead.point(ahead.s).half - WIDE); return over <= 0 ? 0 : -Math.sign(ahead.off) * Math.min(FIRM, (2 * over) / (t * t));
  }
  /** The same for the next gate of the race: whoever comes close to it with the hands off the keys, or in the air, is carried between the flags. */
  lure(p) {
    const g = this.on && !this.flown && GATES[this.gate]; if (!g) return 0; const c = this.course, left = g[0] - c.s, v = Math.hypot(p.vel.x, p.vel.z); if (v < 8 || left < 1 || left > v * SOON) return 0;
    const q = ahead.point(g[0]), rx = -Math.cos(q.yaw), rz = Math.sin(q.yaw), along = p.vel.x * Math.sin(q.yaw) + p.vel.z * Math.cos(q.yaw), dx = p.pos.x - q.x, dz = p.pos.z - q.z, t = -(dx * Math.sin(q.yaw) + dz * Math.cos(q.yaw)) / Math.max(along, 1); if (t < 0.12 || t > SOON * 1.3) return 0;
    const o = (dx + p.vel.x * t) * rx + (dz + p.vel.z * t) * rz - g[1], over = Math.abs(o) - (GATE / 2 - 1.4); return over <= 0 || over > NEARLY + 1.4 ? 0 : -Math.sign(o) * Math.min(HELP, (2 * over) / (t * t));
  }
  /** The path a suit left alone takes, as an angle, or nothing for its usual one: towards Staubbach, so that who only steers comes past low and fast. It is a little steeper than usual at most, and comes in slowly: more feels like being pulled down. One touch of S and the height is the player's own (wingsuit.js). */
  glideAt(p) { if (!this.on || !this.flown || p.pos.z < GLIDE.z + 60 || !(p.flyTime > 3)) return undefined; const most = -0.3 - 0.075 * Math.min(1, (p.flyTime - 3) / 5); return Math.max(most, Math.atan2(GLIDE.y - p.pos.y, Math.hypot(GLIDE.x - p.pos.x, GLIDE.z - p.pos.z))); }
  /** What lies ahead: { name, left, part }: the cliff while on the snow, then the meadow; metres still to go, and how much of that part is done. */
  ahead(p) { const a = (this._ahead ||= { name: '', left: 0, part: 0 }); if (!this.flown) { a.name = 'Cliff'; a.left = Math.max(0, LIP - this.s); a.part = this.s / LIP; } else { a.name = 'Meadow'; a.left = Math.hypot(LAND.x - p.pos.x, LAND.z - p.pos.z); a.part = 1 - Math.min(1, a.left / Math.hypot(LAND.x - RIM.x, LAND.z - RIM.z)); } return a; }
  /** Too low to glide as far as the meadow: only S helps. */
  low(p) { const d = Math.hypot(LAND.x - p.pos.x, LAND.z - p.pos.z); return p.mode === 'fly' && p.flyTime > 6 && d > 250 && p.pos.y - LAND.y < 0.2 * d; }
  /** Time for the canopy: from the fall on. */
  pull(p) { return this.on && this.flown && p.mode === 'fly' && !(p.stun > 0) && p.pos.z < PULL && p.pos.y < 1300; }
  /** A place on the piste to make for: ahead of the nearest one, not far, and downhill from here, so that it can be reached without climbing. It stays put until it has been passed or has become a bad one. Nothing where there is no such place. */
  _aim({ x, y, z }) {
    const c = this.course, fits = (q) => { const d = Math.hypot(q.x - x, q.z - z); return d < REACH && q.y < y - 0.06 * d; }; if (this.to && this.to.s > c.s + 20 && fits(this.to)) return;
    let s = Math.min(c.s + 50, EDGE.s), q = c.point(s); while (s < Math.min(c.s + 200, EDGE.s) && !fits(q)) q = c.point((s += 10)); this.to = fits(q) ? { ...q, s } : null;
  }
}
