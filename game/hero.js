// Everything that shows and sounds when flying Supersonic: the cape, the poses, the camera that is left behind and catches up, and what air, snow and rock do about it.
// The sport itself (sports/supersonic.js) only flies and tells; this listens. Nothing here changes how it flies.
import * as THREE from 'three';
import { link } from './character.js';
import { POSES, K } from './poses.js';
import { Trails, Track } from './fx.js';
import { Cape } from './cape.js';
import { Blast } from './blast.js';
import { HeroSound } from './heroSound.js';
import { shared } from './lighting.js';
import { SOUND } from './sports/supersonic.js';

const V = THREE.Vector3, clamp = THREE.MathUtils.clamp, damp = (r, dt) => 1 - Math.exp(-r * dt), mix = (a, b, t) => a + (b - a) * t, ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); }, rnd = () => Math.random() - 0.5;
const _a = new V(), _b = new V(), _d = new V(), _n = new V(), UP = new V(0, 1, 0), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const still = matchMedia('(prefers-reduced-motion: reduce)');
const spring = (s, to, w, dt) => { const d = s.x - to, q = (s.v + w * d) * dt, e = Math.exp(-w * dt); s.v = (s.v - w * q) * e; s.x = to + (d + q) * e; };

const set = (t, k, x, y, z) => { t[k] = x; t[k + 1] = y; t[k + 2] = z; };
/** Standing at rest, for the poses below to start from. */
const rest = (t) => { t.fill(0); set(t, K.hip, 0, 0.9, 0); set(t, K.fL, 0.1, 0, 0); set(t, K.fR, -0.1, 0, 0); set(t, K.kL, 0.15, 0, 1); set(t, K.kR, -0.15, 0, 1); set(t, K.hL, 0.3, -0.42, 0.06); set(t, K.hR, -0.3, -0.42, 0.06); set(t, K.eL, 0.5, -0.4, -0.7); set(t, K.eR, -0.5, -0.4, -0.7); set(t, K.gL, 0, 1, 0); set(t, K.gR, 0, 1, 0); t[K.curl] = t[K.curl + 1] = 0.25; };
Object.assign(POSES, {
  heroGather(t, s) { // down over one foot, a fist on the snow, the other arm drawn back; he sinks and shivers as it builds
    rest(t); const c = s.tuck, j = 0.006 * c * c * Math.sin(s.time * 71), k = 0.005 * c * c * Math.sin(s.time * 93 + 1), low = 0.62 - 0.17 * ease(c * 1.6);
    set(t, K.hip, 0.02 + j, low, -0.1); set(t, K.hipR, 0.42, 0.12, 0); set(t, K.chest, 0.78 + 0.12 * c, 0.2, -0.05); set(t, K.head, 0.1 - 0.25 * c, 0.02, 0);
    set(t, K.fL, 0.17, 0, 0.24); set(t, K.fR, -0.16, 0.02, -0.34); set(t, K.fRR, 0.62, -0.1, 0); set(t, K.kL, 0.35, 0, 1); set(t, K.kR, -0.35, -0.25, 1);
    set(t, K.hL, 0.42, -0.02 + k, -0.42); set(t, K.eL, 0.5, 0.8, -0.4); set(t, K.hR, -0.12, -0.42 - 0.1 * c + k, 0.42); set(t, K.eR, -0.8, 0.1, -0.3); t[K.curl] = t[K.curl + 1] = 1;
  },
  heroKneel(t, s) { // landed: one knee and one fist down, the free arm out behind; the head comes up first, then the rest of him
    rest(t); const d = s.brake, u = 1 - d;
    set(t, K.hip, 0, mix(0.86, 0.43, d), -0.08 * d); set(t, K.hipR, 0.35 * d, 0.1 * d, 0); set(t, K.chest, 0.72 * d, 0.25 * d, 0.1 * d); set(t, K.head, -0.05 + 0.45 * Math.max(0, d - 0.7), 0, 0);
    set(t, K.fL, 0.15, 0, 0.3 * d); set(t, K.fR, -0.15, 0.03 * d, -0.42 * d); set(t, K.fRR, 1.15 * d, -0.1, 0); set(t, K.kL, 0.3, 0, 1); set(t, K.kR, -0.25, -0.9 * d, 1);
    set(t, K.hR, -0.1 - 0.2 * u, mix(-0.42, -0.5, d), mix(0.06, 0.36, d)); set(t, K.eR, -0.8, 0, -0.4); set(t, K.hL, mix(0.3, 0.6, d), mix(-0.42, 0.12, d), mix(0.06, -0.4, d)); set(t, K.eL, 0.3, 0.6 * d - 0.3, -0.7); t[K.curl + 1] = mix(0.25, 1, d); t[K.curl] = 0.3;
  },
  heroHover(t, s) { // standing on nothing: toes down, one knee a little bent, hands loose and open; thrown forward against a dead stop
    rest(t); const q = Math.sin(s.time * 1.3), r = Math.sin(s.time * 0.9 + 1), b = s.brake;
    set(t, K.hip, 0, 0.92, 0); set(t, K.hipR, 0.05 - 0.1 * b, 0, 0.015 * r); set(t, K.chest, -0.05 + 0.02 * q + 0.3 * b, 0, -0.02 * r); set(t, K.head, 0.13, 0, 0);
    set(t, K.fL, 0.1, 0.16 + 0.015 * q + 0.1 * b, -0.12 + 0.35 * b); set(t, K.fR, -0.09, 0.035 + 0.01 * r, -0.03 + 0.4 * b); set(t, K.fLR, 0.95 - 0.5 * b, 0.15, 0); set(t, K.fRR, 1.0 - 0.6 * b, -0.12, 0); set(t, K.kL, 0.22, 0, 1);
    set(t, K.hL, 0.36 + 0.14 * b, -0.36 + 0.015 * r + 0.24 * b, 0.05 + 0.25 * b); set(t, K.hR, -0.36 - 0.14 * b, -0.36 + 0.015 * q + 0.24 * b, 0.05 + 0.25 * b); t[K.curl] = t[K.curl + 1] = 0.3;
  },
  heroFly(t, s) { // flat out along the line of flight behind one fist; at full push everything draws in. Seen through his own eyes both arms are back
    rest(t); const p = s.eyes ? 1 : s.boost, q = s.eyes ? 1 : 0, w = s.lean, n = 0.004 + 0.007 * p, f = (k) => n * Math.sin(s.time * 47 + k);
    set(t, K.hip, 0, 0.92, 0); set(t, K.hipR, 0.04, 0, 0); set(t, K.chest, -0.12, 0.1 * (1 - p), w * 0.14); set(t, K.head, -0.72, -w * 0.45, 0);
    set(t, K.fL, 0.075 + f(1), 0.05, -0.1); set(t, K.fR, -0.075, mix(0.17, 0.05, p) + f(3), mix(-0.17, -0.09, p)); set(t, K.fLR, 1.4, 0.1, 0); set(t, K.fRR, 1.4, -0.1, 0); set(t, K.kL, 0.12, 0, 1); set(t, K.kR, -0.12, 0, 1);
    set(t, K.hL, mix(0.17 - 0.07 * p, 0.3, q) + f(5), mix(0.6, -0.4, q) + w * 0.05, mix(0.1, -0.12, q)); set(t, K.eL, 0.9, mix(0.1, -0.1, q), -0.5); set(t, K.hR, -0.3 + f(7), -0.4 - w * 0.08, mix(0.04, -0.12, p)); set(t, K.eR, -0.7, 0, -0.7); t[K.curl] = t[K.curl + 1] = 1;
  },
});

export class Hero {
  constructor(game, scene, world, fx, water) {
    this.game = game; this.world = world; this.scene = scene; this.water = water; this.cape = new Cape(link.rider); this.blast = new Blast(scene, world.terrain, fx.light); this.sound = new HeroSound(game.audio, world);
    this.trail = new Trails(fx.light, { n: 72, every: 0.034, gap: 95, wide: [0.07, 1.3], thick: 0.26, near: [5, 26], soft: 2 }); this.trench = new Track(fx.light, 700); scene.add(this.cape.mesh, this.trail.mesh, this.trench.mesh); this.tips = [new V(), new V()];
    this.last = new V(); this.vel = new V(); this.dir = new V(0, 0, 1); this.fresh = true; this.carry = 0; this.time = 0; this.cone = 0; this.punch = 0; this.quake = 0; this.wet = 0; this.wetT = 0; this.streak = 0; this.tear = 0; this.low = 0;
    // the camera's own state: how much of it is in charge, where it was left, and springs for distance, lens and roll
    this.on = 0; this.away = new V(); this.hold = 9; this.free = 1; this.dist = { x: 6, v: 0 }; this.fov = { x: 62, v: 0 }; this.roll = { x: 0, v: 0 }; this.rise = { x: 1.1, v: 0 }; this.lift = 0; this.snapTo = 0; this.eye = new V();
    const on = (k, f) => world.events.on(k, f), cut = () => { this.fresh = true; this.away.set(0, 0, 0); this.hold = 9; this.blast.clear(); this.trench.end(world.terrain); }; this.off = [on('hero', (e) => this._hear(e)), on('spawn', cut), on('rewind', cut), on('sport', () => { this.blast.lifting = 0; })];
  }

  /** How strongly the picture may move: the player's setting, and the system's wish for less motion. */
  get stir() { return this.game.settings.get('shake') / 100 * (still.matches ? 0.25 : 1); }

  _hear(e) {
    const { blast, world } = this, T = world.terrain, p = _d.set(e.x, e.y, e.z), n = _n.set(e.nx || 0, e.ny ?? 1, e.nz || 0), snow = T.snowAt(e.x, e.z, e.y), roof = world.onRoof; this.sound.hear(e);
    if (e.what === 'gather') this.quake = 0.12;
    if (e.what === 'launch') {
      const w = 0.3 + 0.7 * e.power; if (!roof) { blast.crack(p, n, 2.2 + 4.2 * w, 0.35 + 0.45 * w); blast.roll(e.x, e.z, 0.2 + 0.7 * w); this._burst(p, n, w, snow, 1.6); } blast.scatter(p, n, 0.3 + 0.5 * w, 10); blast.lift(p, 0); blast.open(_a.copy(p).addScaledVector(UP, 1.5), n, 9 + 16 * w, 0.7, 0.55 * w);
      this.hold = 0; this.free = 0; this.quake = 0.4 + 0.8 * w; this.punch = 1; this.snapTo = 1;
    } else if (e.what === 'boom') { blast.open(p, n, 46, 1.3, 0.8); this.cone = 1; this.punch = 1; this.quake = 1.3; this.dist.v += 14 * (still.matches ? 0.3 : 1); }
    else if (e.what === 'draw') this.snapTo = 0.6;
    else if (e.what === 'stop') { this.dist.v -= Math.min(16, e.speed * 0.02) * (still.matches ? 0.3 : 1); this.quake = Math.max(this.quake, 0.25 + e.speed / 2600); blast.open(_a.copy(p).addScaledVector(this.dir, 1), this.dir, 5 + e.speed * 0.012, 0.6, 0.5); this._burst(_a.copy(p).addScaledVector(this.dir, 2), this.dir, 0.12 + e.speed / 5000, 1, 0.4, true); }
    else if (e.what === 'impact' || e.what === 'touchdown') {
      const w = e.what === 'touchdown' ? 0.25 + 0.35 * e.power : 0.4 + 0.6 * e.power; if (!e.built && !roof) blast.crack(p, n, e.what === 'touchdown' ? 1.8 + 2.2 * e.power : 3.5 + 6.5 * e.power, 0.4 + 0.6 * w);
      if (n.y > 0.5) blast.roll(e.x, e.z, w); else blast.open(_a.copy(p).addScaledVector(n, 1), n, 6 + 18 * w, 0.8, 0.7); blast.scatter(p, n, w, Math.round(12 + 26 * w)); this._burst(p, n, w, e.built ? 0.6 : snow, 1); this.quake = 0.5 + 1.1 * w; this.away.multiplyScalar(0.3);
    } else if (e.what === 'skim') { this.quake = Math.max(this.quake, 0.35); this._burst(p, n, 0.3, snow, 0.8); }
    else if (e.what === 'lift') this._burst(p, n, 0.12, snow, 0.7);
  }

  /** Snow, or dust and chips where there is none, thrown from `p` round `n`. `mist`: cloud only. */
  _burst(p, n, w, snow, flat, mist = false) {
    const P = this.world.particles, count = Math.round(40 + 190 * w); for (let i = 0; i < count; i++) {
      _a.set(rnd(), rnd(), rnd()).normalize(); const k = _a.dot(n); _a.addScaledVector(n, -k).multiplyScalar(flat).addScaledVector(n, Math.abs(k) * 1.2 + 0.15); const white = Math.random() < snow, v = (3 + 24 * w) * (0.25 + 0.75 * Math.random()), o = 0.3 + 1.2 * w * Math.random();
      if (!mist && i % 3 === 0) P.spawn(p.x + _a.x * o, p.y + _a.y * o + 0.1, p.z + _a.z * o, _a.x * v * 1.5, _a.y * v * 1.5 + 2, _a.z * v * 1.5, white ? 0.03 + 0.05 * Math.random() * w : 0.05 + 0.13 * Math.random() * w, 1 + Math.random() * 1.6, 1, white ? true : 2);
      else P.spawn(p.x + _a.x * o, p.y + _a.y * o + 0.1, p.z + _a.z * o, _a.x * v, _a.y * v, _a.z * v, (0.5 + 3.4 * w) * (0.5 + 0.7 * Math.random()), 0.8 + Math.random() * (0.8 + 1.6 * w), 0.45 + (white ? 0 : 1));
    }
  }

  /**
   * The camera of this mode, laid over the chase camera, which goes on underneath. It is close and low while he gathers, stays where it is when he goes,
   * finds him with a long lens, then tears loose and catches up. At speed it is held in two hands.
   */
  camera(dt, view) {
    const { game, world } = this, chase = game.chase, player = game.player, T = world.terrain, vis = view.vis || {}, mine = game.sport.id === 'supersonic' && !world.riding && !vis.crash && vis.pose !== 'tumble';
    if (game.sport.id === 'supersonic' && player.swing) { chase.yaw += player.swing; player.swing = 0; } // what A and D have turned
    const calm = still.matches ? 0.3 : 1, rush = shared.uRush.value; rush.z = 0; dt = Math.max(dt, 1e-4); this.on = world.riding ? 0 : clamp(this.on + (mine ? dt / 0.5 : -dt / 0.7), 0, 1); if (this.on <= 0) return; if (this.fresh && mine) this.on = 1;
    const v = this.vel.length(), fast = clamp(v / 250, 0, 1), over = clamp((v - 250) / 750, 0, 1), gather = vis.pose === 'heroGather' ? vis.tuck : 0, kneel = vis.pose === 'heroKneel' ? 1 : 0;

    // left behind, then catching up: `free` is how much of his motion the camera is given
    this.hold += dt; if (this.hold > 0.2) this.free = Math.min(1, this.free + dt / 0.45); const give = ease(this.free); this.away.addScaledVector(this.vel, -dt * (1 - give)); this.away.multiplyScalar(Math.exp(-11 * give * dt)); this.away.clampLength(0, 55 * calm); const gone = this.away.length(); if (gone < 0.01) this.away.set(0, 0, 0);
    this.snapTo = Math.max(0, this.snapTo - dt * 1.6); this.punch *= Math.exp(-3.2 * dt);
    const long = clamp(gone / 45, 0, 1); let dist = 5.4 - 1.2 * fast - 0.5 * over - 1.5 * gather - 1.1 * kneel, fov = 60 + 11 * fast + 17 * over * (0.4 + 0.6 * calm) - 12 * gather - 4 * kneel - 36 * long * calm + 7 * this.punch * (1 - long) * calm, rise = 1.15 - 0.55 * this.low + 0.5 * fast + 0.1 * over - 0.55 * gather - 0.45 * kneel;
    if (this.fresh) { this.dist.x = dist * chase.zoom; this.fov.x = fov; this.rise.x = rise; this.dist.v = this.fov.v = this.rise.v = 0; this.lift = 0; }
    spring(this.dist, dist * chase.zoom, 5, dt); spring(this.fov, clamp(fov, 24, 92), 4 + 13 * long + 5 * this.snapTo, dt); spring(this.rise, rise, 5, dt); spring(this.roll, clamp(vis.edge || 0, -1, 1) * (0.12 + 0.2 * fast) * calm, 4, dt);

    const pitch = clamp(chase.pitch, -1.35, 1.45), cp = Math.cos(pitch), dir = _a.set(-Math.sin(chase.yaw) * cp, Math.sin(pitch), -Math.cos(chase.yaw) * cp), focus = _b.copy(view.pos); focus.y += this.rise.x;
    const clear = v < 60 ? chase._probe(focus, dir, this.dist.x, world) : 1, eye = this.eye.copy(focus).addScaledVector(dir, Math.max(0.9, this.dist.x * clear)).add(this.away);
    const floor = Math.max(T.height(eye.x, eye.z), T.height(eye.x + this.vel.x * 0.05, eye.z + this.vel.z * 0.05)) + 0.5 + Math.min(2, v * 0.004), need = Math.max(0, floor - eye.y); this.lift += (need - this.lift) * damp(need > this.lift ? 22 : 4, dt); eye.y = Math.max(eye.y + this.lift, T.height(eye.x, eye.z) + 0.4);
    if (gone > 0.01) focus.y -= Math.min(0.5, gone * 0.03) * this.rise.x; // from afar, look at him and not over his head
    _m.lookAt(eye, focus, UP); _q.setFromRotationMatrix(_m);

    // two hands: a slow drift, and a fast tremble that grows with speed and with every blow. Smooth noise, never a jump from frame to frame
    const cam = chase.camera, k = this.on * this.on * (3 - 2 * this.on), t = this.time, S = this.stir, slow = S * (0.0025 + 0.006 * fast + 0.012 * long), quick = S * (0.0006 * fast + 0.0036 * over * (0.6 + 0.4 * (vis.prox || 0)) + 0.0022 * gather * gather + 0.016 * Math.min(1.4, this.quake)); this.quake *= Math.exp(-3.4 * dt);
    cam.position.lerp(eye, k); cam.quaternion.slerp(_q, k); cam.rotateZ(-this.roll.x * k);
    cam.rotateX(k * (slow * (Math.sin(t * 2.3) + 0.6 * Math.sin(t * 5.1 + 1)) + quick * (Math.sin(t * 43) + 0.6 * Math.sin(t * 67 + 2)))); cam.rotateY(k * (slow * (Math.sin(t * 1.9 + 2) + 0.6 * Math.sin(t * 4.3)) + quick * 0.8 * (Math.sin(t * 37 + 1) + 0.6 * Math.sin(t * 71)))); cam.rotateZ(k * quick * 0.5 * Math.sin(t * 29));
    const lens = mix(cam.fov, this.fov.x, k); if (Math.abs(cam.fov - lens) > 0.01) { cam.fov = lens; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
    if (mine && v > 150) { _a.copy(this.dir).applyQuaternion(_q.copy(cam.quaternion).invert()); const h = Math.tan(cam.fov * 0.00872665), ahead = _a.z < -0.25; rush.set(vis.eyes || !ahead ? 0.5 : clamp(0.5 - _a.x / _a.z / (2 * h * cam.aspect), 0, 1), vis.eyes || !ahead ? 0.5 : clamp(0.5 - _a.y / _a.z / (2 * h), 0, 1), (0.022 * clamp((v - 150) / 200, 0, 1) + 0.05 * over + 0.03 * this.punch) * Math.min(1, this.stir * 1.6) * (1 - long) * k, cam.aspect); shared.uRushFar.value = 1e9; }
    if (mine) link.rider.root.visible = cam.position.distanceToSquared(focus) > 0.8;
  }

  update(dt, view) {
    const { world, blast, game } = this, T = world.terrain, vis = view.vis || {}, active = vis.gear === 'hero' && !world.riding, rider = link.rider, first = !!vis.eyes; this.time += dt; if (vis.gear === 'hero') rider.gear.pack.visible = false;
    _d.subVectors(view.pos, this.last); this.last.copy(view.pos); const jump = this.fresh || _d.length() > Math.max(20, dt * 1700); if (jump) { this.vel.copy(active ? game.player.vel : _d.set(0, 0, 0)); _d.set(0, 0, 0); } else if (dt > 0) this.vel.copy(_d).multiplyScalar(1 / dt); this.fresh = false;
    const moved = _d.length(), v = this.vel.length(), agl = view.pos.y - T.height(view.pos.x, view.pos.z); if (v > 3) this.dir.copy(this.vel).multiplyScalar(1 / v);
    this.cape.update(dt, active && !first, this.vel, Math.max(-9, -agl), this.time); if (jump) this.cape.fresh = true;
    blast.lift(view.pos, active && vis.pose === 'heroGather' && !world.onRoof ? clamp(vis.tuck, 0.02, 1) : 0); if (vis.pose === 'heroGather' && dt > 0) this._gather(dt, view.pos, vis.tuck); blast.update(dt);

    // cloud: a faint cone while he is over the speed of sound, a full one as he crosses it
    const mach = v / SOUND, near = Math.exp(-(((mach - 1) / 0.2) ** 2)); this.cone = Math.max(0, this.cone - dt / 0.9); blast.vapour(_a.copy(view.pos).addScaledVector(UP, 0.92), this.dir, active ? clamp(0.6 * near * vis.boost + 2.2 * this.cone + 0.4 * clamp((mach - 0.95) * 4, 0, 1), 0, 2.2) * (first ? 0 : 1) : 0, 0.62 + 0.5 * this.cone * (1 - this.cone));
    for (let i = 0; i < 2; i++) rider.bones[i ? 'RightFoot' : 'LeftFoot'].getWorldPosition(this.tips[i]); if (dt > 0) { const to = active && !jump ? clamp((v - 200) / 250, 0, 1) : 0; this.streak = Math.min(to, this.streak + dt * 2.2); this.trail.update(dt, this.tips, this.streak); }
    blast.stream(this.dir, active && !jump ? 0.25 * clamp((v - 180) / 420, 0, 1) * Math.min(1, 0.3 + this.stir) : 0, moved, v);
    this._rip(dt, view.pos, moved, v, agl, active && !jump, game.player.low > 0);
    this.sound.update(dt, active, v, agl, vis);
  }

  /** Strength gathering: loose snow creeps in along the ground and rises. */
  _gather(dt, p, w) {
    const P = this.world.particles, T = this.world.terrain, snow = T.snowAt(p.x, p.z, p.y); this.carry += dt * (14 + 85 * w); while (this.carry > 1) { this.carry--; const a = Math.random() * 6.2832, r = 0.8 + Math.random() * 3.4, x = p.x + Math.cos(a) * r, z = p.z + Math.sin(a) * r, y = T.height(x, z), white = Math.random() < snow, up = (0.8 + 2.6 * w) * (0.5 + Math.random());
      if (Math.random() < 0.55) P.spawn(x, y + 0.03, z, -Math.cos(a) * 0.6 * w, up + 2.2, -Math.sin(a) * 0.6 * w, white ? 0.016 + 0.02 * Math.random() : 0.03 + 0.03 * Math.random(), 0.6 + Math.random() * 0.7, 1, white ? true : 2); else P.spawn(x, y + 0.05, z, -Math.cos(a) * 1.6 * w, up, -Math.sin(a) * 1.6 * w, 0.3 + 0.7 * Math.random(), 0.7 + Math.random() * 0.8, (0.12 + 0.2 * w) + (white ? 0 : 1)); }
    this.quake = Math.max(this.quake, 0.1 * w * w);
  }

  /** Low and fast: the air he drags tears up what is under him, and a skim ploughs a trench. */
  _rip(dt, p, moved, v, agl, on, touching) {
    const T = this.world.terrain, P = this.world.particles, reach = 6 + Math.min(40, v * 0.055), deep = on && v > 25 && agl < reach && moved > 0 && !this.world.onRoof, sx = -this.dir.z, sz = this.dir.x, k = Math.hypot(sx, sz) || 1; const snow = deep ? T.snowAt(p.x, p.z, p.y) : 0;
    this.low += ((deep ? 1 - Math.max(0, agl) / reach : 0) - this.low) * damp(3, dt); const dig = deep && (touching || agl < 1) && snow > 0.3, tr = this.trench; if (dig) { const d = Math.hypot(p.x - tr.last.x, p.z - tr.last.z), n = Math.min(16, Math.ceil(d / 1.4)); if (!tr.on || d > 120) { tr.end(T); tr.add(T, p.x, p.z, sx / k, sz / k, 1.1, 0, 0); tr.on = true; tr.last.copy(p); } else if (d > 0.7) { for (let i = 1; i <= n; i++) { const f = i / n; tr.add(T, mix(tr.last.x, p.x, f), mix(tr.last.z, p.z, f), sx / k, sz / k, 0.9 + 0.35 * Math.sin(this.time * 9 + f * 3), 1, 1); } tr.last.copy(p); } } else tr.end(T); // further than he flies in one frame: he was put somewhere else, and the trench does not follow
    if (!deep) return; if ((this.wetT -= dt) <= 0) { this.wetT = 0.08; this.wet = this.water.inRiver(p.x, p.z) ? 1 : 0; }
    const near = 1 - Math.max(0, agl) / reach, big = Math.min(1, v / 500), count = Math.min(90, (moved * 5 + dt * 120) * near * (0.5 + 0.5 * near)); this.tear += count;
    while (this.tear > 1) {
      this.tear--; const f = Math.random(), s = Math.random() < 0.5 ? -1 : 1, out = (0.5 + (0.8 + 2.2 * big) * Math.random()) * s, ahead = 2.5 + 3 * big - moved * f, x = p.x + this.dir.x * ahead + sx / k * out, z = p.z + this.dir.z * ahead + sz / k * out, y = T.height(x, z), white = this.wet || Math.random() < snow, side = s * (3 + (5 + 14 * big) * Math.random()), up = (4 + (8 + 14 * big) * Math.random()) * (0.4 + near), drag = v * (0.35 + 0.6 * Math.random()); // much of it is pulled along behind him
      P.spawn(x, y + 0.1, z, sx / k * side + this.dir.x * drag, up, sz / k * side + this.dir.z * drag, (0.9 + (1.6 + 2.6 * big) * Math.random()) * (0.6 + 0.4 * near), 0.7 + Math.random() * 1.2, (white ? 0.95 : 0.45) * (0.45 + 0.55 * near) + (white ? 0 : 1)); if (Math.random() < 0.6) P.spawn(x, y + 0.1, z, sx / k * side * 1.4 + this.dir.x * drag, up * 1.3, sz / k * side * 1.4 + this.dir.z * drag, white ? 0.03 + 0.04 * Math.random() : 0.05, 0.8 + Math.random() * 0.8, 1, white ? true : 2);
    }
  }

  dispose() { for (const f of this.off) f(); this.sound.dispose(); this.blast.dispose(); this.cape.dispose(); for (const o of [this.trail, this.trench]) { o.mesh.geometry.dispose(); o.mesh.material.dispose(); } this.scene.remove(this.cape.mesh, this.trail.mesh, this.trench.mesh); }
}
