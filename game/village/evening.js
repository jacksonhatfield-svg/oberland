// What goes on at the bar while you sit there: the waiter on his rounds, the band after six, and small things now and then that are worth looking up for.
import * as THREE from 'three';
import { wrap } from '../sports/common.js';

const { clamp } = THREE.MathUtils, PACE = 1.35, F = 0.35, damp = (r, dt) => 1 - Math.exp(-r * dt);
const HOME = [-2.62, 2.3, 0.5], ALLEY = [-0.7, 3.1]; // by the door, and the way between the fire and the barrels
// where he stands to serve each seat, at the guest's left shoulder where he is out of the picture, and how he gets there
const ROUTES = { rail: [ALLEY, [0.1, 5.3], [2.5, 7.2], [2.12, 8.47, -0.55]], corner: [ALLEY, [-0.9, 6.5], [-3.87, 6.78, -0.25]], fire: [[-3.1, 2.05], [-3.55, 2.14, -0.4]] };
const EAST = 1.5, GLOW_FROM = 17.5, GLOW_TO = 17.98; // where the Eiger stands from here, and when the last sun is on it
export const EVENING = 17.9;

export class Evening {
  constructor(game, world, place) {
    this.game = game; this.world = world; this.home = place.site.home; const yaw = (this.yaw = place.wall[0][3]); this.c = Math.cos(yaw); this.s = Math.sin(yaw); this.perches = place.perches;
    this.waiter = world.waiter = { x: 0, y: this.home[1] + F, z: 0, yaw: 0, serve: 0, move: 0, gone: 0 }; world.band = { on: false, beat: 0, meter: 3 }; world.spectacle = { t: 0, yaw: EAST };
    this.way = []; this.leg = 0; this.along = 0; this.order = null; this._stand(HOME); this.sat = 0; this.next = 25; this.last = null; this.shown = false; this.snowing = false; this.random = Math.random;
  }
  get playing() { const h = this.game.sky.hour; return h >= EVENING || h < 1; }
  _stand([x, z, yaw]) { this.x = x; this.z = z; this.face = yaw; this._place(); }
  _place() { const w = this.waiter; w.x = this.home[0] + this.x * this.c + this.z * this.s; w.z = this.home[2] - this.x * this.s + this.z * this.c; w.yaw = this.yaw + this.face; }

  /** Somebody at a seat would like something: `done` is called when it stands on the table. */
  call(seat, done) {
    const way = ROUTES[seat.id]; this.order = { done, t: 0 }; this.way = way; this.leg = 0; const cam = this.game.chase.camera, dx = this.waiter.x - cam.position.x, dz = this.waiter.z - cam.position.z, e = cam.matrixWorldInverse.elements, ahead = -(e[2] * dx + e[10] * dz);
    if (ahead < 0) { const [x, z] = way[way.length - 2]; this.leg = way.length - 1; this.x = x; this.z = z; } // behind your back he is on his way already
  }
  /** You left before it came. */
  cancel() { if (this.order) { this.order = null; this.way = this._back(); this.leg = 0; } }
  _back() { return this.way.slice(0, -1).reverse().concat([HOME]); }

  /** On the fixed step, so that he keeps time with the seat. */
  step(dt) {
    const w = this.waiter, to = this.way[this.leg]; let go = 0;
    if (to) {
      const dx = to[0] - this.x, dz = to[1] - this.z, d = Math.hypot(dx, dz), last = this.leg === this.way.length - 1; go = last ? clamp(d * 1.8, 0.35, PACE) : PACE;
      if (d < Math.max(0.03, go * dt)) { this.x = to[0]; this.z = to[1]; this.leg++; if (last) { this.way = this.order ? this.way : []; go = 0; } } else { this.x += dx / d * go * dt; this.z += dz / d * go * dt; this.face += wrap(Math.atan2(dx, dz) - this.face) * damp(7, dt); w.gone += go * dt; }
    }
    const o = this.order; if (o && !to) { o.t += dt; const end = this.way[this.way.length - 1][2]; this.face += wrap(end - this.face) * damp(8, dt); w.serve = clamp(o.t / 0.45, 0, 1) * clamp((1.5 - o.t) / 0.4, 0, 1); if (o.t > 0.75 && o.done) { o.done(); o.done = null; } if (o.t > 1.5) { this.order = null; this.way = this._back(); this.leg = 0; } } else w.serve = Math.max(0, w.serve - dt * 3);
    if (!to && !o) this.face += wrap(HOME[2] - this.face) * damp(4, dt); w.move += ((go > 0.1 ? 1 : 0) - w.move) * damp(9, dt); this._place();
  }

  update(dt, seat) {
    const { world, game } = this, { band, spectacle } = world, h = game.sky.hour; band.on = this.playing; if (!band.heard) band.beat += dt * 1.9; // while the sound is off they play on
    if (this.last != null && Math.abs(h - this.last) > 0.3) this.shown = false; this.last = h; spectacle.t = Math.max(0, spectacle.t - dt);
    if (!seat) { if (this.sat) { this.sat = 0; if (this.snowing) { this.snowing = false; world.weather?.set(game.settings.get('weather')); } } return; }
    if (!this.sat) this.next = 14 + this.random() * 14; this.sat += dt;
    if (!this.shown && h > GLOW_FROM && h < GLOW_TO && this.sat > 6) { this.shown = true; spectacle.t = 15; game.events.emit('hush', { seconds: 11 }); return; } // the summits burn, and everybody stops talking
    if ((this.next -= dt) > 0 || spectacle.t) return; this.next = 26 + this.random() * 34;
    const day = h > 7 && h < 17.8, pick = this.random(), snow = this.sat > 200 && !this.snowing && game.settings.get('weather') === 'clear' && !day;
    if (snow && pick < 0.5) { this.snowing = true; world.weather?.set('snow'); } else if (pick < 0.3) game.events.emit('bells', {}); else if (pick < 0.62 && world.life?.people.raise(seat)) { /* a neighbour drinks to you */ } else if (day && world.life?.birds.invite(this.perches)) { /* choughs on the rail */ } else { world.life?.people.laugh(seat); game.events.emit('laugh', {}); }
  }
}
