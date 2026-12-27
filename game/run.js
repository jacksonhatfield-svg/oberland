// The run: Start puts you on the Bietenhorn in the light of noon, and three minutes later you stand on a meadow in Lauterbrunnen. This ties the line and the rules
// (game/run/) to the game: the light it is ridden in, what marks the way, a few cues for the camera and the ears, and events for the plates:
//   run { what: 'start', name, line, height } | { what: 'beat', id, title, n, time } | { what: 'finish', time, drop, away, fastest } | { what: 'abort', why }
// and it listens for { what: 'again' }. The valley stays open: who rides somewhere else is shown the way back, and after a while left in peace.
// In a room (together.js) the run is the same ride in the room's light, weather and snow: it changes none of them, for the rider or for anybody else.
import * as THREE from 'three';
import { START, SNOW, LAND, RIM, LIP, DAY, HOUR, LIGHTS, GATES } from './run/course.js';
import { Tracker } from './run/tracker.js';
import { Marks } from './run/marks.js';
import { shared } from './lighting.js';
import { load, save, number } from './settings.js';

const { clamp, smoothstep } = THREE.MathUtils, ease = (rate, dt) => 1 - Math.exp(-rate * dt), still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)');
const FAR_OFF = 45; // metres beside the piste from which on a light stands on it: nearer than that its blue lines are in sight
const STILL = 2.2, NAME = 'Bietenhorn', TO_LIP = 480, LINE = 'Follow the blue lines 3.2 km to the cliff, jump off it and fly down to the meadow'; // how long the rider stands at the start before skiing off unasked; how far before the lip the screen says what comes

export class Run {
  constructor(game, { scene, world, fx, data }) {
    this.game = game; this.world = world; this.light = null; this.snow = null; this.starting = false; this.left = 9; this.low = this.high = this.down = this.hush = this.wide = this.hold = 0; this.wake = false;
    this.fresh = !game.scripted && load('hour') == null && !new URLSearchParams(location.search).has('t'); // a first visit: the title shows the evening, and riding begins at noon
    this.track = new Tracker((what, more) => (what === 'gate' || what === 'light' ? this._through(what, more) : what === 'miss' ? this._missed() : this._say(what, more))); this.marks = new Marks(scene, world.terrain, fx);
    const on = (type, fn) => game.events.on(type, fn);
    on('spawn', () => this._spawned()); on('run', (r) => { if (r.what === 'again') this.start(); }); on('restored', () => { this.light = null; }); on('together', () => { if (this.shared) this._ground(null); }); on('rewind', () => { this.track.hurt = 99; }); // the crash it takes back never happened
    on('chute', () => { if (this.on) this.bells = 5; });
  }
  get on() { return this.track.on; }
  /** The hour and the snow line are a room's, not this rider's to move. */
  get best() { return number(load('run.best'), 1, 1e5, null); }
  get shared() { return !!this.game.together?.shares; }
  get prompt() {
    const { track: t } = this, { player: p } = this.game; if (!t.on || (p.stun > 0 && !t.fell)) return null;
    if (t.offer) return t.fell ? (this._edge ||= { key: 'R', text: 'Back to the cliff', note: 'hold to start again' }) : t.to ? { key: 'R', text: 'Back to the piste', to: t.to } : (this._up ||= { key: 'R', text: 'Put me back on the piste', note: 'your points stay' });
    if (t.pull(p)) return (this._pull ||= { key: 'Space', text: 'Open the parachute', note: '' });
    if (t.flown && p.mode === 'chute') return (this._over ||= { key: 'A', key2: 'D', text: 'Steer', note: 'or let go, and it flies to the target' }); // one thing from the opening to the flare: nothing here may contradict what the wing does by itself
    if (t.race && this.rode < 3 && !(this.game.hud.hud.keysT > 0)) { this._gate ||= { text: 'Ski through the gates', to: { x: 0, z: 0 } }; this._gate.to.x = t.race.x; this._gate.to.z = t.race.z; return this._gate; }
    if (!t.flown && p.onGround && t.s > LIP - TO_LIP && t.s < LIP) { const w = (this._leap ||= { text: 'Jump off the cliff', to: {} }), q = t.course.point(t.s + 70); w.to.x = q.x; w.to.z = q.z; w.to.far = LIP - t.s; return w; } // along the piste, not across the wood, and in the last metres out over the edge rather than across to its middle; and what comes is said before it comes: a drop with nothing behind it looks like a mistake
    if (t.flown && p.mode === 'fly' && t.low(p)) return (this._lift ||= { key: 'S', text: 'Lift', note: 'to reach the meadow' });
    if (t.flown && p.mode !== 'chute') return t.goal.light ? ((this._light ||= { text: 'Fly through the light', to: null }).to = t.goal, this._light) : (this._meadow ||= { text: 'The meadow', to: { x: LAND.x, z: LAND.z } });
    return null;
  }

  /** What this run has brought so far. */
  get points() { const f = this.world.flow; return Math.round(f.total - this.had); }

  /** Through a gate or a light: each in a row is worth more than the last. */
  _through(what, { row, n }) {
    const gate = what === 'gate', got = this.world.flow.add(what, gate ? 'Gate' : 'Light', gate ? 100 * Math.min(row, 10) : 250 * n, gate ? 6 : 10); if (gate) this.rode++;
    this.game.hud.hud.did(gate ? `Gate ${n} of ${GATES.length}${row > 1 ? `, ${row} in a row` : ''}` : `Light ${n} of ${LIGHTS.length}`, got); this.game.audio?.chime(gate ? 1 : 2);
  }

  /** Said once, plainly: a count that only starts again leaves people guessing. */
  _missed() { this.game.hud.hud.toast('Gate missed'); this.game.audio?.miss(); }

  /** Behind the loading sheet: the light of the run, ready to be put up in one frame. */
  prepare() { const { sky } = this.game, now = sky.keep(); sky.setHour(HOUR, true); this.light = sky.keep(); sky.recall(now); sky.forget(now); }
  start() { this.starting = true; this.game.place(START); }
  /** Every start somewhere comes through here, holding R included. At the start of the run it begins, anywhere else it is over. */
  _spawned() {
    const { game, track } = this, p = game.player; if (this.moving) return; this.hold = 0; const here = this.starting || (track.on || this.done) && Math.hypot(p.pos.x - START.x, p.pos.z - START.z) < 2; this.starting = false; track.stop('left'); this.done = false;
    if (!here) { this._ground(null); if (this.shared) { /* the room has its own time */ } else if (this.wake) game.setHour(DAY.from); else if (this.fresh && game.state !== 'loading') game.setHour(DAY.play); else return; this.wake = this.fresh = false; return; }
    if (!this.shared) { this._ground(SNOW); this._sun(); } this.wake = this.fresh = false; this.left = 9; this.low = this.high = this.down = this.hush = 0; this.wide = 1; this.turn = this.gone = false; this.rode = 0; this.world.flow.value = 0; this.had = this.world.flow.total; track.start(p); this.hold = STILL; game.chase.pitch = 0.62; game.transit.keepClear(RIM.x, RIM.z, 80, 80, 170); this.marks.gather(game.life?.birds);
  }
  _sun() { const { sky } = this.game; if (this.light && sky.grey < 0.02) sky.recall(this.light); else this.game.setHour(HOUR); }
  /** The snow lies lower for the run. What the player has set comes back with the next start somewhere else, never while they look. */
  _ground(line) { const { terrain } = this.world; if (line == null) { if (this.snow != null) terrain.snowLine = shared.uSnowLine.value = this.snow; this.snow = null; return; } this.snow ??= terrain.snowLine; terrain.snowLine = shared.uSnowLine.value = line; }

  _say(what, more) {
    const out = { type: 'run', what, name: NAME, line: LINE, ...more };
    if (what === 'finish') { const was = number(load('run.best'), 1, 1e5, null), first = was == null, faster = !first && more.time < was; if (first || faster) save('run.best', more.time.toFixed(2)); out.fastest = first || faster ? more.time : was; this.done = true;
      out.points = this.points; const most = number(load('run.points'), 0, 1e9, 0); if (out.points > most) save('run.points', String(out.points)); out.most = most; out.was = was; }
    if (what === 'abort') this.done = more.why !== 'left';
    this.game.events.emit('run', out);
  }

  /** R pressed: true if it was taken to go back to the line. */
  back() { const t = this.track; if (!t.on || !t.offer) return false; const fell = t.fell; this.moving = true; this.game.place(t.back(), true); this.moving = false; if (fell) { this.gone = this.turn = false; this.left = 9; this.game.transit.keepClear(RIM.x, RIM.z, 80, 2, 20); } return true; }

  step(p, dt, inp) {
    const t = this.track; if (this.hold > 0 && t.on) { // a still, wide moment at the top, over with the first key
      this.hold = inp && (Math.abs(inp.moveX) + Math.abs(inp.moveY) > 0.2 || inp.boost || inp.jump || inp.brake) ? 0 : this.hold - dt; const go = this.hold > 0 ? 0 : START.speed;
      p.pos.x = START.x; p.pos.z = START.z; p.pos.y = this.world.terrain.height(START.x, START.z); p.onGround = true; p.vel.set(Math.sin(START.yaw) * go, 0, Math.cos(START.yaw) * go); p.yaw = START.yaw; return;
    }
    if (t.on) t.step(p, dt, this.game.sport.id); t.tell(this.world, p); if (!t.on) return; this.left += dt; if (!this.gone && t.s > LIP - 40 && !p.onGround && p.air > 0.2) { this.gone = true; this.left = 0; }
    if (t.flown) { const at = t.goal, to = Math.atan2(at.x - p.pos.x, at.z - p.pos.z), way = Math.atan2(p.vel.x, p.vel.z), off = Math.abs(Math.atan2(Math.sin(to - way), Math.cos(to - way))); this.turn = p.flyTime > 1.5 && (this.turn ? off > 0.35 : off > 0.9); }
    if (this.bells > 0 && (this.bells -= dt) <= 0) this.game.events.emit('bells', {});
  }
  /** Per frame while riding. The clock stands still on the run, see HOUR. */
  update(dt, p) {
    const t = this.track, { world } = this; this.game.hud?.store?.setRace(t.on); this.marks.update(p, !t.on ? null : t.flown ? (p.onGround || p.pos.y < 1150 && Math.hypot(p.pos.x - LAND.x, p.pos.z - LAND.z) < 60 ? null : t.goal) : t.lost && t.beside > FAR_OFF ? t.to : null, dt, t.flown);
    // the air goes quiet at the top of a long jump, for a moment off the wall, and under the canopy
    const flying = t.on && !p.onGround, top = flying && !t.flown && (p.air ?? 0) > 0.45 ? 0.75 * (1 - smoothstep(Math.abs(p.vel.y), 2, 11)) : 0, out = flying && this.left < 1.6 ? 0.85 * (1 - smoothstep(this.left, 0.7, 1.6)) : 0;
    this.hush += (Math.max(top, out, flying && p.mode === 'chute' ? 0.45 : 0) - this.hush) * ease(6, dt); world.hush = this.hush;
  }
  /** A little on top of the chase camera: further back at the start, lower through the gun barrel, wide and tipped over the edge as the wall falls away. */
  camera(dt, view, cam) {
    const t = this.track, { game } = this, much = still?.matches ? 0 : clamp(game.settings.get('shake') / 100, 0.4, 1); if (game.scripted && !t.on) return;
    if (!(this.hold > 0)) this.wide = Math.max(0, this.wide - dt / 2.6); const notch = t.on && !t.flown ? smoothstep(t.s, 940, 1020) * (1 - smoothstep(t.s, 1340, 1420)) : 0, out = t.on && this.left < 4 ? smoothstep(this.left, 0, 0.7) * (1 - smoothstep(this.left, 1.6, 4)) : 0; this.low += (notch - this.low) * ease(3, dt); this.high += (out - this.high) * ease(5, dt); const { player: p } = game, T = this.world.terrain;
    this._target(dt, cam, t.on && t.flown && p.mode === 'chute', T);
    const w = this.wide * this.wide * (3 - 2 * this.wide); if (much === 0 || w + this.low + this.high < 0.004) return; const pos = cam.position;
    if (w > 0.002) { _d.subVectors(pos, view.pos).setY(0).normalize(); pos.addScaledVector(_d, 7 * w * much); pos.y += 2.2 * w * much; } pos.y -= 0.4 * this.low * much;
    pos.y = Math.max(pos.y, T.height(pos.x, pos.z) + 0.6 + 2.4 * w * much); cam.rotateX(-0.2 * this.high * much); cam.fov += (10 * this.high - 4 * this.low) * much; cam.updateProjectionMatrix(); cam.updateMatrixWorld();
  }
  /** Under the canopy the target stays in the picture, wherever the canopy points and however steeply it comes down: the camera turns and tips by as much as that takes, and no more. It is where to look, not a movement of the picture for its own sake, so it does not go by the setting for that. */
  _target(dt, cam, under, T) {
    this.down += ((under ? 1 : 0) - this.down) * ease(under ? 4 : 1.6, dt); if (this.down < 0.004) { this.aside = this.tip = 0; return; }
    cam.updateMatrixWorld(); _d.set(LAND.x, T.height(LAND.x, LAND.z), LAND.z); cam.worldToLocal(_d); const side = Math.atan2(_d.x, -_d.z), up = Math.atan2(_d.y, Math.hypot(_d.x, _d.z));
    this.aside = (this.aside || 0) + ((side - clamp(side, -SIDE, SIDE)) * this.down - (this.aside || 0)) * ease(5, dt); this.tip = (this.tip || 0) + ((up - clamp(up, -BELOW, ABOVE)) * this.down - (this.tip || 0)) * ease(5, dt);
    cam.rotateOnWorldAxis(UP, -this.aside); cam.rotateX(this.tip); cam.updateMatrixWorld();
  }
  /** What the clock on the wall should say next, when it runs by itself. In the evening it waits, and the next start somewhere is in the morning. */
  tick(h) { const next = h + 1 / 60; if (h <= DAY.to && next > DAY.to) { this.wake = true; return h; } return next > 22 ? 5 : next; }
}
const _d = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0), SIDE = 0.42, BELOW = 0.18, ABOVE = 0.3; // how far from the middle of the picture the target may stand, in radians: clear of the plates along the bottom
