// Follows a rider down the run and says what has happened. No drawing and no sound, so tools/run.mjs can play it in Node.
import { BEATS, Course, EDGE, GLIDE, LAND, PULL, RIM, START, SUIT, hourAt } from './course.js';

const WIDE = [[2200, 120], [Infinity, 60]]; // how far beside the line still counts as on it, by metres along it
const LOST = 4, OFFER = 15, GIVE_UP = 55, REST = 12, LEAVE = 90, LONGEST = 1200, SHAKEN = 5, FLYING = 3; // seconds: off the line until an arrow shows the way, until R offers it, until the run ends by itself; standing still until R offers it, until it ends; how long after a crash coming to the ground is still that fall; in the air again for so long, it is forgotten
const BY_WAY = new Set(['ski', 'board', 'wingsuit', 'walk']);

export class Tracker {
  /** `say(what, detail)`: 'start', 'beat', 'finish' or 'abort'. */
  constructor(say) { this.say = say; this.course = new Course(); this.on = false; this.reset(); }
  reset() { this.time = this.out = this.idle = this.down = this.beat = this.s = this.good = this.way = 0; this.flown = this.fell = false; this.hurt = 99; this.y0 = 0; this.course.s = 0; this.offer = false; this.lost = false; this.hour = hourAt(0); }
  start(p) { this.reset(); this.on = true; this.y0 = p.pos.y; this.say('start', { height: Math.round(p.pos.y), length: Math.round(this.course.length) }); this._beat(0); }
  stop(why) { if (!this.on) return; this.on = this.offer = this.lost = false; this.say('abort', { why, time: this.time }); }
  _beat(i) { this.beat = i + 1; const { id, title } = BEATS[i]; this.say('beat', { id, title, n: i, time: this.time }); }

  /** One physics step. */
  step(p, dt, sport) {
    if (!this.on) return; this.time += dt; const { x, y, z } = p.pos, v = p.vel.length(), c = this.course;
    if (!BY_WAY.has(sport)) return this.stop('sport'); if (this.time > LONGEST) return this.stop('time');
    if (!this.flown) {
      c.find(x, z); const wide = WIDE.find(([s]) => c.s < s)[1], near = c.far < wide; if (near) { this.s = Math.max(this.s, Math.min(c.s, this.s + 60)); this.way = this.s; if (p.onGround && c.far < 25) this.good = c.s; }
      if (!p.onGround && (sport === 'wingsuit' || x > RIM.x + 46)) this.flown = true;
      this.out = near ? 0 : this.out + dt; this.idle = v < 1.2 && p.stun <= 0 ? this.idle + dt : 0;
      this.lost = this.out > LOST; this.offer = this.time > 6 && (this.out > OFFER || this.idle > REST);
      if (this.out > GIVE_UP) return this.stop('elsewhere'); if (this.idle > LEAVE) return this.stop('rest');
    } else {
      // falling down the wall is not a way to finish: whoever comes to the ground out of a crash goes back to the edge. A knock under the canopy is forgiven
      const hurt = p.stun > 0; this.hurt = hurt && p.mode !== 'chute' ? 0 : this.hurt + dt; if (p.onGround && this.hurt < SHAKEN) this.fell = true; else if (!p.onGround && this.hurt > FLYING) this.fell = false;
      this.lost = false; this.offer = this.fell; this.idle = this.fell ? this.idle + dt : 0; if (this.idle > GIVE_UP) return this.stop('rest');
      this.way = Math.max(this.way, c.length + Math.max(0, RIM.z - z)); this.down = p.onGround && !hurt && !this.fell && y < 1000 ? this.down + dt : 0;
      if (this.down > 0.5 || (this.down > 0 && v < 2)) { this.on = false; return this.say('finish', { time: this.time - this.down, drop: Math.round(this.y0 - y), away: Math.round(Math.hypot(x - LAND.x, z - LAND.z)) }); }
    }
    this.hour = Math.max(this.hour, hourAt(this.way));
    while (this.beat < BEATS.length) { const b = BEATS[this.beat]; if (b.s != null ? this.s >= b.s || this.flown : this.flown && z < b.z) this._beat(this.beat); else break; }
  }
  /** Where R puts back a rider who has left the line or come to rest: the last place on it, with some way on. */
  back() {
    if (this.fell) { this.flown = this.fell = this.offer = this.lost = false; this.hurt = 99; this.out = this.idle = this.down = 0; this.course.s = this.good = EDGE.s; const q = this.course.point(EDGE.s); return { x: q.x, z: q.z, yaw: q.yaw, sport: START.sport, speed: EDGE.speed }; }
    const q = this.course.point(Math.max(0, this.good - 15)); this.course.s = this.good; this.out = this.idle = 0; this.offer = this.lost = false; return { x: q.x, z: q.z, yaw: q.yaw, sport: START.sport, speed: Math.min(14, q.v * 0.5) };
  }
  /** Seconds of fall ahead before the wingsuit is offered, or nothing for what is usual: before the railway only a real cliff counts. */
  suitAt(p) { return this.on && !this.flown && !this.lost && p.pos.x < RIM.x + 14 ? SUIT : undefined; }
  /** The path a suit left alone takes, as an angle, or nothing for its usual one: towards Staubbach, so that who only steers comes past low and fast. It is a little steeper than usual at most, and comes in slowly: more feels like being pulled down. One touch of S and the height is the player's own (wingsuit.js). */
  glideAt(p) { if (!this.on || !this.flown || p.pos.z < GLIDE.z + 60 || !(p.flyTime > 3)) return undefined; const most = -0.3 - 0.075 * Math.min(1, (p.flyTime - 3) / 5); return Math.max(most, Math.atan2(GLIDE.y - p.pos.y, Math.hypot(GLIDE.x - p.pos.x, GLIDE.z - p.pos.z))); }
  /** Time for the canopy: from the fall on. */
  pull(p) { return this.on && this.flown && p.mode === 'fly' && !(p.stun > 0) && p.pos.z < PULL && p.pos.y < 1300; }
  /** The nearest place on the line further down, to point at. */
  ahead() { return this.course.point(Math.max(this.s, this.course.s) + 60); }
}
