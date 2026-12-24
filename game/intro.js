// The film before the title: a few seconds each from around the valley, played live by the engine with its own riders.
// The riders here are doubles in a borrowed copy of the world, so the player, the flow, the stamps and the saved place never know.
// Every clip is set up and drawn once behind the loading sheet, light included; a cut then only puts back what is ready.
import * as THREE from 'three';
import { FixedClock } from './clock.js';
import { blankStep } from './input.js';
import { Flow } from './flow.js';
import { sportById } from './sports/index.js';
import { groundAt, frameQuat, resetVis } from './sports/common.js';
import { KINDS } from './weather.js';
import { REGION } from './ui/contours.js';
import { measure, titleView } from './ui/layout.js';

const { lerp, clamp, smoothstep, smootherstep } = THREE.MathUtils, V = THREE.Vector3;

// ---- points for the camera (`eye`) and for what it looks at (`aim`), worked out afresh every frame
/** A place on the map: metres east and south, and height above the sea. */
const at = (x, y, z) => (s, o) => o.set(x, y, z);
/** Moving with the rider: metres ahead, to the left and up. */
const by = (ahead, left, up) => (s, o) => s.beside(s.t, ahead, left, up, o, true);
/** Pinned to the rider as drawn, for speeds at which a hundredth of a second is ten metres. */
const on = (ahead, left, up) => (s, o) => s.along(s.actor.view.pos, Math.atan2(s.actor.p.vel.x, s.actor.p.vel.z), ahead, left, up, o);
/** Standing still, beside the spot the rider passes `when` seconds into the clip; `up` is above the snow there or, for a clip that sets off in the air, above the rider's way. */
const mark = (when, ahead, left, up) => (s, o) => { s.beside(when, ahead, left, up, o); if (s.clip.ride?.alt == null) o.y = s.ground(o.x, o.z) + up; return o; };
/** Moving with the clip's train or cable car, in its own frame. */
const car = (ahead, left, up) => (s, o) => s.along(s.car.pos, s.car.yaw, ahead, left, up, o);

/**
 * The film. One line is one clip:
 *   id, secs       name and length
 *   hour, weather  light and weather; clips that share both share one bake
 *   ride           { sport, x, z, yaw, speed, alt, from }: where the rider sets off, `from` seconds before the first frame; `alt` starts it in the air, sinking by `sink` of its speed
 *   held(t, i)     the controls at t seconds into the clip (negative before it), written into i
 *   eye, aim       a point, or two to travel between. lens: degrees, or two. roll: radians
 *   train          { line, i, k, u }: where a train or cable car is at the first frame
 *   seat           which seat of the bar the rider has taken, and `toast`, when the glasses meet
 */
export const CLIPS = [
  { id: 'dawn', secs: 1.9, hour: 7.4, weather: 'fog', eye: [at(5010, 1790, 3200), at(4930, 1640, 3520)], aim: [at(3780, 1600, 6800), at(3900, 1640, 6800)], lens: [41, 38] },
  { id: 'plume', secs: 0.9, hour: 8, ride: { sport: 'ski', x: 1306, z: 3886, yaw: 2, speed: 24, from: 1.65 }, held: (t, i) => { i.moveX = t < -0.25 ? 0.7 : -1; i.brake = t > 0.5; }, eye: mark(0.5, 1.5, -5, 0.4), aim: by(0, 0, 0.7), lens: [30, 38] },
  { id: 'cable car', secs: 1.0, hour: 8, train: { line: 'Mürren - Birg', i: 0, k: 0, u: 0.6 }, eye: [car(15, 13, -1), car(6, 15, 1)], aim: car(0, 0, -3.3), lens: 41 },
  { id: 'flip', secs: 0.95, hour: 17.4, ride: { sport: 'ski', x: 1597, z: 4073, yaw: 1, speed: 20, from: 2.35 }, held: (t, i) => { i.jump = t > -1.7 && t < -0.5; i.moveY = t > -0.25 && t < 2 ? -1 : 0; }, eye: mark(0.6, 11, 6, 1.2), aim: by(0, 0, 0.9), lens: [13, 16] },
  { id: 'wall', secs: 1.6, hour: 17.4, ride: { sport: 'wingsuit', x: 5022, z: 6120, alt: 1900, yaw: 2.9, speed: 42, from: 0.6 }, eye: [by(-4, 4, 0.8), by(-6.5, 2.5, 1.7)], aim: [by(3, 0, -0.2), by(12, 0, -1)], lens: [44, 52] },
  { id: 'supersonic', secs: 1.1, hour: 17.4, ride: { sport: 'supersonic', x: 4700, z: 7300, yaw: 3, alt: 1950, sink: 0, speed: 220, from: 1.4 }, held: (t, i) => { i.moveY = 1; i.boost = t > -0.9; }, eye: [on(5.5, 3, 0.9), on(-5.5, 1.8, 1.5)], aim: [on(0, 0, 0.5), on(4, 0, 0.3)], lens: [48, 62] },
  { id: 'bar', secs: 1.4, hour: 18.2, seat: 0, toast: 0.25, eye: [by(-2.3, -1.3, 1.15), by(-1.8, -0.9, 1.25)], aim: [by(3, 0.4, 0.95), by(3, 0.2, 1)], lens: [46, 42] },
];
const LEAD = 1.2, FILM = 1 / 60; // seconds played unseen before each first frame, so that snow, cloth and tracks are already in motion

const _a = new V(), _b = new V(), _c = new V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), NORTH = new V(0, 0, -1), UP = new V(0, 1, 0), BUTTONS = ['jump', 'boost', 'sink', 'brake', 'action'];
const SHEET = 1750, LENS = 40; // the height above the sea at which the last picture and the title's map agree, and the lens for it
/** The last clip: the player's own place and hour, the title view, then straight up until the valley lies like the map that is about to cover it. */
const HOME = { id: 'home', secs: 2.6, own: true, fly: (s, cam, k) => {
  s.low ||= { pos: cam.position.clone().sub(s.beside(0, 0, 0, 0, new V())), quat: cam.quaternion.clone(), fov: cam.fov, m: measure(innerWidth, innerHeight) };
  const { low } = s, { m } = low, v = (low.v ||= titleView(m.sheet, REGION)), turn = smootherstep(k, 0.06, 0.66), near = 1 - 0.85 * turn ** 3, from = s.beside(s.t, 0, 0, 0, _c, true).add(_a.set(low.pos.x * near, low.pos.y, low.pos.z * near)), high = m.h / 2 / v.s / Math.tan((LENS * Math.PI) / 360), top = SHEET + high, e = smootherstep(k, 0.15, 1), first = 4, up = first * (Math.pow(Math.max(2, (top - from.y) / first + 1), e) - 1), w = clamp(up / Math.max(1, top - from.y), 0, 1), side = w * w;
  cam.position.set(lerp(from.x, v.cx + (m.w / 2 - m.sheet.x - m.sheet.w / 2) / v.s, side), lerp(from.y, top, w), lerp(from.z, v.cz + (m.h / 2 - m.sheet.y - m.sheet.h / 2) / v.s, side));
  cam.position.y = Math.max(cam.position.y, s.ground(cam.position.x, cam.position.z) + 0.6); cam.quaternion.copy(low.quat).slerp(_q.setFromRotationMatrix(_m.lookAt(_a.set(0, 1, 0), _b.set(0, 0, 0), NORTH)), turn); return lerp(low.fov, LENS, smoothstep(e, 0.1, 0.9));
} };
const mix = (v, k) => (Array.isArray(v) ? lerp(v[0], v[1], k) : v);

export class Intro {
  /** `game` as in main.js; `parts`: { camera, world, fx, particles, character, drawRider, canvas, done }. */
  constructor(game, parts) {
    Object.assign(this, parts); this.game = game; this.on = this.ready = false; this.points = { at, by, mark, car }; this.n = -1; this.t = this.k = this.pads = 0; this.lights = new Map(); this.off = [];
    const w = this.world, h = {}, bus = { on: (k, f) => { (h[k] ||= []).push(f); return () => {}; }, emit: (k, d) => { for (const f of h[k] || []) f(d); } };
    // a copy that shares the ground, the houses and the trees, and keeps everything a sport writes to itself
    this.place = Object.assign(Object.create(w), { events: bus, flow: new Flow(bus), groundNormal: new V(0, 1, 0), riding: null, rewind: null, onRoof: false, agl: 0, glide: 0, carve: 0, camYaw: 0, camPitch: 0 });
    bus.on('land', (l) => this.fx._queue(clamp((l.impact ?? 4) / 11, 0.25, 1.5))); this.step = (dt) => this._step(dt);
    const calm = matchMedia('(prefers-reduced-motion: reduce)').matches; this.clips = calm ? [{ ...CLIPS[0], secs: 5, eye: CLIPS[0].eye[0], aim: CLIPS[0].aim[0] }] : [...CLIPS, HOME];
    this.car = { pos: new V(), quat: new THREE.Quaternion(), yaw: 0 };
  }

  // ---------------------------------------------------------------- behind the loading sheet

  /** One piece of the work a frame: the light of each hour, then every clip drawn once where nobody sees it. Sets `ready` at the end. */
  prepare() {
    if (this.ready) return; this.todo ||= this._list(); const job = this.todo.shift(); if (job) return job();
    this.ready = true; this.on = true; this.n = -1; this._cut(0);
  }
  _list() {
    const { sky, weather, transit, audio } = this.game, heard = navigator.userActivation?.hasBeenActive || navigator.getAutoplayPolicy?.('audiocontext') === 'allowed'; // browsers keep a page silent until it is touched
    const own = (this.own = { now: { ...weather.now }, fresh: weather.fresh, lines: transit.lines.map(({ table: t, v, shift }) => (t ? { k: t.k, u: t.u, v: t.v, wait: t.wait } : { v, shift })), light: null }), jobs = [() => { own.light = sky.keep(); if (heard) { audio.start(); this.loud = true; } }];
    for (const c of this.clips) { const key = this._key(c); if (key && !this.lights.has(key)) { this.lights.set(key, null); jobs.push(() => { sky.grey = KINDS[c.weather || 'clear'].grey; sky.setHour(c.hour, true); this.lights.set(key, sky.keep()); }); } }
    this.clips.forEach((c, i) => jobs.push(() => { c.actor = this._cast(c); this.on = true; this._cut(i); }, () => { c.actor = this._cast(c); }));
    return jobs;
  }
  _key(c) { return c.hour == null ? null : `${c.hour} ${KINDS[c.weather || 'clear'].grey}`; }

  /** The rider of a clip, played up to a moment before the first frame, and the way they will take from there. */
  _cast(c) {
    if (!c.ride && c.seat == null && !c.own) { const p = { pos: new V(), vel: new V(), quat: new THREE.Quaternion(), yaw: 0, onGround: false, stun: 0, vis: { crash: true } }; return { p, view: p, clock: null, t: 0, clip: c }; } // nobody in this one: only a point for the light to gather round
    if (!c.path) { const a = this._rider(c), n = Math.ceil((LEAD + c.secs + 1) / FILM), was = this.actor; c.path = new Float32Array(n * 3); this.actor = a; for (let i = 0; i < n; i++) { a.p.pos.toArray(c.path, i * 3); this._step(FILM / 2); this._step(FILM / 2); } this.actor = was; }
    return this._rider(c);
  }
  _rider(c) {
    const ride = c.ride || (c.own ? this._home() : { sport: 'walk', x: 0, z: 0, yaw: 0 }), a = { p: { pos: new V(ride.x, ride.alt ?? 0, ride.z), vel: new V(), quat: new THREE.Quaternion(), yaw: ride.yaw, onGround: ride.alt == null, stun: 0, charge: 0, vis: { gear: null }, mode: 'ground' }, inp: blankStep(), t: 0, clip: c, sport: sportById(ride.sport) }, { p } = a, from = Math.max(ride.from || 0, LEAD), was = this.actor;
    const v = ride.speed || 0; if (p.onGround) p.pos.y = groundAt(this.place, p.pos); p.vel.set(Math.sin(ride.yaw) * v, p.onGround ? 0 : -v * (ride.sink ?? 0.4), Math.cos(ride.yaw) * v); p.sport = ride.sport; a.view = Object.create(p); a.view.pos = new V(); a.view.quat = new THREE.Quaternion(); a.clock = new FixedClock(p, a.view);
    this.actor = a; this.place.flow.value = 100; a.sport.enter(p, this.place); if (!p.onGround) p.flyTime = 2; a.sport.update(p, a.inp, 1e-4, this.place);
    a.t = -from; while (a.t < -LEAD) this._step(FILM / 2); this.actor = was; return a;
  }
  /** The player's own double: what the last clip shows, wherever a saved visit left off. */
  _home() { const p = this.game.player, up = !p.onGround; return { sport: p.sportId, x: p.pos.x, z: p.pos.z, yaw: p.yaw, alt: up ? p.pos.y : undefined, speed: Math.hypot(p.vel.x, p.vel.z) }; }
  _step(dt) {
    const { actor: a, place: w } = this, { p, inp, clip } = a; a.t += dt; inp.pressed.clear(); inp.released.clear(); for (const b of BUTTONS) a[b] = inp[b]; inp.moveX = inp.moveY = 0; for (const b of BUTTONS) inp[b] = false; clip.held?.(a.t, inp);
    for (const b of BUTTONS) if (inp[b] !== a[b]) (inp[b] ? inp.pressed : inp.released).add(b); inp.boostAmount = +inp.boost; inp.brakeAmount = +inp.brake;
    p.vis.sole = undefined; p.vis.squash = 1; w.carve = 0; w.camYaw = clip.look ?? p.yaw; if (clip.seat != null) this._sit(p, clip, a.t, dt); else a.sport.update(p, inp, dt, w);
  }
  /** On a bench at the bar, glass coming up to meet the others. */
  _sit(p, clip, t, dt) {
    const seat = this.game.village.seats.seats[clip.seat], v = p.vis, w = this.place; resetVis(p, dt); p.pos.set(seat.x, seat.y, seat.z); p.vel.set(0, 0, 0); p.onGround = true; p.yaw = seat.yaw; frameQuat(p.quat, p.yaw); w.agl = 0; w.onRoof = true;
    v.pose = 'drink'; v.anchor = 'feet'; v.gear = v.anim = null; v.sip = 0; v.hold = 1; v.level = 0.92; v.clink = smoothstep(t, clip.toast ?? 0, (clip.toast ?? 0) + 0.55);
  }

  // ---------------------------------------------------------------- the cut, and each frame

  /** Put up clip `n` at its first frame: light, weather, line and rider are ready; the last second before it is played again so that nothing starts from rest. */
  _cut(n) {
    const { game, fx, camera, bars = [] } = this, { weather, transit, life } = game, c = (this.clip = this.clips[(this.n = n)]), a = (this.actor = c.actor); this.t = this.k = 0; this.low = null;
    this._light(c); this._clear(); this.character.root.visible = !!a.clock; this.place.flow.value = 100; if (c.seat != null) life.people.cheer(this._seated(c, a));
    if (c.train) { const l = (this.line = transit.lines.find((q) => q.name === c.train.line)), T = l.table; T.k = c.train.k; T.u = c.train.u; T.v = T.speed; T.wait = 0; this._couple(); }
    if (a.clock) { a.clock.reset(); this._play(LEAD); } if (c.own) { game.views.enterTitle(a.view.pos, game.sky.sunDir); game.views.title(0); camera.rotateX(-0.05); camera.fov = 54; camera.updateProjectionMatrix(); for (const b of bars) b.animate({ height: 0 }, { duration: 1300, delay: 300, easing: 'ease-in-out', fill: 'forwards' }); }
    this.shoot(); weather.leap = true; fx.cut = false;
  }
  _seated(c, a) { a.p.pos.copy(this.game.village.seats.seats[c.seat]); return a.p; }
  _light(c) {
    const { sky, weather } = this.game, key = this._key(c), kind = KINDS[c.weather || 'clear'], kept = c.own ? this.own.light : this.lights.get(key); if (kept) sky.recall(kept); else { sky.grey = kind.grey; sky.setHour(c.hour, true); }
    Object.assign(weather.now, c.own ? this.own.now : kind); weather.fresh = c.own ? this.own.fresh : 320 * kind.fall;
  }
  /** Nothing of the last clip stays: no tracks, no spray, no vapour; birds and other skiers gather round the new place. */
  _clear() {
    const { fx, particles, game: { life } } = this; for (const t of fx.tracks) { t.head = t.count = 0; t.on = false; t.mesh.geometry.setDrawRange(0, 0); } for (const h of fx.trails.hist) for (const q of h) q.a = 0;
    particles.data.fill(0); fx.burst = fx.fallen = 0; fx.carry.fill(0); fx.fresh = life.skiers.fresh = life.birds.fresh = true;
  }
  /** Run the clip on without drawing it. */
  _play(seconds) { const { actor: a, place, fx, particles, game, camera } = this; for (let n = Math.round(seconds / FILM); n > 0; n--) { a.clock.advance(FILM, this.step); this.drawRider(FILM, a.view, place); fx.update(FILM, a.view, place, game.sky, camera); particles.update(FILM, null); } }
  _couple() { const { line, game: { transit }, clip } = this; if (line.track) transit.rail.place(line, clip.train.i, 0, this.car); else transit.lifts.place(line, clip.train.i, this.car); }

  /** Move the clip on, before anything is drawn. */
  advance(dt) {
    if (this.held) return; const { game, actor: a, clip } = this, down = game.input.padDown.size; if (down > this.pads) { this.pads = down; return this.skip(); } this.pads = down;
    if (!game.hud.loading.gone && (this.wait = (this.wait || 0) + dt) < 4) return; // the first frame waits under the loading sheet until that is lifted
    if (this.t + dt >= clip.secs) return this.n + 1 < this.clips.length ? this._cut(this.n + 1) : this.stop(false);
    this.t += dt; if (a.clock) a.clock.advance(dt, this.step);
    if (clip.train) { const T = game.transit; T._advance(dt); T.behind = -dt; this._couple(); } // it moves in larger steps when nobody is looking
  }
  /** Point the camera. */
  shoot() {
    const { clip: c, camera: cam, actor: a } = this, k = (this.k = clamp(this.t / c.secs, 0, 1)); let fov;
    if (c.fly) fov = c.fly(this, cam, k); else {
      this._point(c.eye, k, cam.position); cam.position.y = Math.max(cam.position.y, this.ground(cam.position.x, cam.position.z) + 0.25); this._point(c.aim, k, _b); cam.quaternion.setFromRotationMatrix(_m.lookAt(cam.position, _b, UP)); if (c.roll) cam.rotateZ(mix(c.roll, k)); fov = mix(c.lens || 40, k);
      if (!a.clock) a.p.pos.copy(_b);
    }
    if (Math.abs(cam.fov - fov) > 1e-3) { cam.fov = fov; cam.updateProjectionMatrix(); } cam.updateMatrixWorld();
  }
  _point(p, k, o) { if (!Array.isArray(p)) return p(this, o); p[0](this, o); const { x, y, z } = o; p[1](this, o); return o.set(lerp(x, o.x, k), lerp(y, o.y, k), lerp(z, o.z, k)); }
  ground(x, z) { return this.world.terrain.height(x, z); }
  /** Beside the rider's way at time t; `smooth` rides along without the wobble of each turn. */
  beside(t, ahead, left, up, o, smooth) {
    const p = this.clip.path, n = p.length / 3, i = (t + LEAD) / FILM, get = (j, q) => { j = clamp(j, 0, n - 1.001); const f = Math.floor(j), g = j - f; return p[f * 3 + q] + (p[f * 3 + 3 + q] - p[f * 3 + q]) * g; }, yaw = Math.atan2(get(i + 24, 0) - get(i - 24, 0), get(i + 24, 2) - get(i - 24, 2));
    if (smooth) o.set((get(i - 9, 0) + get(i, 0) + get(i + 9, 0)) / 3, (get(i - 9, 1) + get(i, 1) + get(i + 9, 1)) / 3, (get(i - 9, 2) + get(i, 2) + get(i + 9, 2)) / 3); else o.set(get(i, 0), get(i, 1), get(i, 2)); return this.along(o, yaw, ahead, left, up, o);
  }
  along(p, yaw, ahead, left, up, o) { const s = Math.sin(yaw), c = Math.cos(yaw); return o.set(p.x + s * ahead + c * left, p.y + up, p.z + c * ahead - s * left); }

  // ---------------------------------------------------------------- beginning and end

  /** Any key, click or button goes straight to the title; the press itself is used up, so it cannot also press Start. */
  start() {
    if (this.loud) this.game.audio.setActive(true); let key = null; const eat = (e) => { e.preventDefault(); e.stopImmediatePropagation(); }, on = (ev, fn) => { addEventListener(ev, fn, { capture: true, passive: false }); this.off.push(() => removeEventListener(ev, fn, { capture: true })); };
    on('keydown', (e) => { if (e.metaKey || e.ctrlKey || e.altKey || /^(Meta|Control|Alt|Shift|F\d+)/.test(e.key)) return; eat(e); if (this.on) { key = e.code; this.skip(); } }); on('keyup', (e) => { if (e.code !== key) return; eat(e); this._deaf(); });
    for (const ev of ['mousedown', 'click', 'contextmenu']) on(ev, eat); on('pointerdown', (e) => { eat(e); this.skip(); }); on('pointerup', () => setTimeout(() => this._deaf(), 50));
    this.pads = this.game.input.padDown.size; this.off.push(this.game.events.on('restored', () => { this.lost = true; this.skip(); }));
    this.bars = ['top', 'bottom'].map((edge) => { const b = document.createElement('div'); b.style.cssText = `position:absolute;left:0;right:0;${edge}:0;height:clamp(0px,calc((100vh - 100vw / 2.39) / 2),11vh);background:#000;pointer-events:none`; this.canvas.after(b); return b; });
  }
  _deaf() { if (!this.on) for (const f of this.off.splice(0)) f(); }
  dispose() { for (const f of this.off.splice(0)) f(); for (const b of this.bars || []) b.remove(); }
  skip() { if (this.on && !this.held) this.stop(true); }
  /** Put everything back as it was and hand over to the title, whose sheet comes down over the last picture. */
  stop(early) {
    const { game: { sky, weather, transit, life, hud }, own, bars = [] } = this; this.on = false;
    if (this.lost) sky.setHour(own.light.hour, true); else sky.recall(own.light); for (const k of [own.light, ...this.lights.values()]) if (k) sky.forget(k); this.lights.clear();
    Object.assign(weather.now, own.now); weather.fresh = own.fresh; weather.leap = true; transit.lines.forEach((l, i) => Object.assign(l.table || l, own.lines[i])); for (const p of life.people.places) p.toast = -1;
    this._clear(); this.character.root.visible = true; this.actor = this.own = null; for (const c of this.clips) c.actor = c.path = null;
    this.done(); if (!early) this._deaf(); for (const b of bars) b.remove();
    const sheet = hud.screens.title.root; if (hud.covers) sheet.animate({ opacity: [0, 1] }, { duration: early ? 160 : 800, easing: 'ease-in-out' });
  }

  /** For scripts and pictures: hold the film `t` seconds into a clip. `clip` is a name from the list, or a clip of your own to try out. */
  still(clip, t = 0) {
    const c = typeof clip === 'string' ? this.clips.find((q) => q.id === clip) : clip, i = this.clips.indexOf(c); if (!this.own) { this._list(); this.lights.clear(); } if (c.own) this.own.light ||= this.game.sky.keep();
    c.path = null; c.actor = this._cast(c); this.held = this.on = true; if (i < 0) this.clips.push(c); this._cut(i < 0 ? this.clips.length - 1 : i);
    for (let n = Math.round(t / FILM); n > 0; n--) { this.t += FILM; if (c.train) { this.game.transit._advance(FILM); this._couple(); } if (this.actor.clock) this._play(FILM); } this.shoot();
  }
}
