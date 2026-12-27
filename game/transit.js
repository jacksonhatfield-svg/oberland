// Getting carried: calling, boarding and riding cable cars, chairlifts and trains, and leaving them again, politely or not.
import * as THREE from 'three';
import { CAR, CHAIR } from './transit/site.js';
import { pace } from './transit/timetable.js';
import { COACH, FUNICULAR, SEAT, tier } from './transit/stock.js';
import { sportById } from './sports/index.js';
import { crash, resetVis } from './sports/common.js';

const { clamp } = THREE.MathUtils, LIMIT = 56, HURRY = 2.2; // no ride between two stops lasts much longer than LIMIT seconds; Shift goes HURRY times as fast
const CABIN = -CAR.hang + 0.19, PERCH = -CHAIR.hang + 0.56, NOUN = { 'cable car': 'cable car', chairlift: 'chair', train: 'train' };
const v = new THREE.Vector3(), w = new THREE.Vector3(), q = new THREE.Quaternion(), eu = new THREE.Euler();
const place = () => ({ pos: new THREE.Vector3(), quat: new THREE.Quaternion(), yaw: 0, speed: 0, way: 1, s: 0 });

export class Transit {
  constructor(scene, world, data, game) {
    this.game = game; this.world = world; this.prompt = null; world.riding = null; const lifts = (this.lifts = world.lifts); this.rail = lifts.rail; this.lines = lifts.lines;
    /** Everywhere to get on or off: { name, kind, line, pos, yaw, spot: { pos, yaw } }. */
    this.stations = this.lines.flatMap((line) => line.stations.map((s) => Object.assign(s, { line, kind: line.kind, spot: this._spot(line, s) })));
    /** Everything that moves on a rope or rail: { kind, pos, speed }, kept up to date for the map and the sound. */
    this.vehicles = [...lifts.cars, ...this.rail.cars]; for (const c of this.vehicles) c.kind = c.line.kind; this.sources = this.vehicles; // `level` says how loud each one is
    this.ride = null; this.call = null; this.queue = null; this.here = null; this.look = 0; this.behind = 0; this.car = place(); this.shift = new THREE.Vector3(); this._next = { i: 0, legs: 0 }; this._quick = { v: 0, a: 0, dwell: 0 }; this._prompt = { key: 'E', text: '', note: '' }; this._crowd(world.crowd);
    const leave = () => { this.call = null; this.queue = null; if (this.ride) this._let(); };
    world.events.on('spawn', leave); world.events.on('rewind', leave); world.events.on('sport', () => { if (this.ride && game.player.pos.distanceToSquared(this.car.pos) < 400) this._jump(game.player); leave(); }); // a change of sport aboard means out of the door; from further off it is somebody travelling
    for (const line of this.lines) if (line.table) for (let i = 0; i < 40; i++) line.table.advance(0.5);
  }
  setQuality() {}
  /** Put the clocks of the railways on, by as little as will do, so that no train is within `r` metres of a place between `from` and `to` seconds from now. For a moment when nobody sees them jump. */
  keepClear(x, z, r, from, to) {
    for (const line of this.lines) {
      const { track, table: t } = line; if (!track || track.cable || this.ride?.line === line) continue; const s = track.nearest(x, z), i = Math.round(s / 2); if (Math.hypot(track.x[i] - x, track.z[i] - z) > 60) continue;
      const near = r + track.train / 2, was = [t.k, t.u, t.v, t.wait], busy = []; for (let q = 0; q < 900; q++) { busy.push(t.trains.some((_, k) => Math.abs(t.at(k) - s) < near)); t.advance(1); } [t.k, t.u, t.v, t.wait] = was;
      let on = 0; while (on + to < 900 && busy.slice(on + from, on + to).includes(true)) on++; if (on + to < 900) for (let q = 0; q < on; q++) t.advance(1);
    }
  }

  // ---------------------------------------------------------------- stations

  /** Firm, open, fairly level ground beside a station, and which way to face there. */
  _spot(line, st) {
    const { terrain, collision } = this.world, tries = [], add = (x, z, yaw, bias) => tries.push([x, z, yaw, bias]);
    if (line.track) for (const side of st.side) for (const a of [0, 4, -4, 8, -8]) { const p = this._beside(line.track, line.track.stops[st.index].s + a, side, line.track.spread(line.track.stops[st.index].s) + 3.3); add(p.x, p.z, st.yaw, Math.abs(a) * 0.05 + (side === st.side[0] ? 0 : 0.3)); }
    else {
      const e = line.ends[st.index], G = line.spec, at = (r, u, turn, bias) => add(e.back.x + e.dir.x * u - e.dir.z * r, e.back.z + e.dir.z * u + e.dir.x * r, e.yaw + turn, bias);
      if (G === CHAIR) { at(-2.3, -3.5, Math.PI, 0); at(2.3, -3.5, Math.PI, 0.2); at(5.6, 2, -Math.PI / 2, 0.4); at(-5.6, 7, Math.PI / 2, 0.6); at(0, 10, 0, 1); }
      else { at(0, 14.6, 0, 0); at(3, 14.6, 0, 0.1); at(-3, 14.6, 0, 0.1); at(0, -3.4, Math.PI, 0.5); at(9, 6, -Math.PI / 2, 0.6); at(-9, 6, Math.PI / 2, 0.6); at(9, 12, -Math.PI / 2, 0.8); at(-9, 12, Math.PI / 2, 0.8); at(0, 1.2, 0, 3); }
    }
    let best = null, cost = 1e9; const near = { id: -1, kind: null, distance: 0 };
    for (const [x, z, yaw, bias] of tries) {
      const y = terrain.height(x, z); let c = bias + Math.abs(y - st.pos.y) * 0.8, rough = 0; for (let i = 0; i < 8; i++) rough = Math.max(rough, Math.abs(terrain.height(x + Math.sin(i * 0.785) * 1.6, z + Math.cos(i * 0.785) * 1.6) - y)); c += rough * 2;
      collision.nearest(v.set(x, y, z), 1.6, near); if (near.id >= 0) c += 4; if (this.lifts._roof(x, z, 0.4) > y) c += 20; if (this.rail.tracks.some((t) => { const s = t.nearest(x, z), i = Math.round(s / 2); return Math.hypot(t.x[i] - x, t.z[i] - z) < t.spread(s) + 2.3; })) c += 8;
      if (c < cost) { cost = c; best = { pos: new THREE.Vector3(x, y, z), yaw }; }
    }
    return best;
  }
  _beside(t, s, side, across) { t.at(s, 0, v); t.at(Math.min(t.length, s + 2), 0, w); w.sub(t.at(Math.max(0, s - 2), 0, new THREE.Vector3())); const l = Math.hypot(w.x, w.z) || 1; return { x: v.x - (w.z / l) * side * across, z: v.z + (w.x / l) * side * across }; }

  /** The station the player is at, or null, and for a railway on which side of the line: that decides the direction. */
  _at(p) {
    let best = null, d = 1e9;
    for (const s of this.stations) {
      const dx = p.x - s.pos.x, dz = p.z - s.pos.z, r = dx * dx + dz * dz; if (r > 1600 || r > d || Math.abs(p.y - s.pos.y) > 6 || (s.kind === 'chairlift' && s.index)) continue;
      if (s.kind === 'train') { const t = s.line.track, stop = t.stops[s.index].s, at = t.nearest(p.x, p.z), i = Math.round(at / 2); if (Math.abs(at - stop) > s.half + 3 || Math.hypot(t.x[i] - p.x, t.z[i] - p.z) > t.spread(at) + 7.5) continue; } else if (r > (s.kind === 'chairlift' ? 121 : 240)) continue;
      d = r; best = s;
    }
    return best;
  }
  /** Direction of travel wanted at a stop between the ends: trains keep right, so it is the platform one stands on. */
  _way(st, p) {
    if (st.kind !== 'train' || !st.up || !st.down) return 0; const t = st.line.track, s = t.nearest(p.x, p.z), i = clamp(Math.round(s / 2), 1, t.n - 2); return -(p.x - t.x[i]) * (t.z[i + 1] - t.z[i - 1]) + (p.z - t.z[i]) * (t.x[i + 1] - t.x[i - 1]) >= 0 ? 1 : -1;
  }
  _toward(st, way) { return st.kind === 'train' ? (way > 0 || !st.down ? st.up : st.down) : st.up || 'the top'; }

  /** People waiting where there is usually somebody. */
  _crowd(out) {
    const put = (x, z, yaw, i, group) => { const y = this.world.terrain.height(x, z); if (this.lifts._roof(x, z, 0.5) < y) out.push({ x, y, z, yaw, pose: 'stand', prop: i % 2 ? 'skis' : null, group }); };
    this.stations.forEach((s, n) => {
      if (s.kind === 'train') { const t = s.line.track, stop = t.stops[s.index].s, many = ['Lauterbrunnen', 'Wengen', 'Mürren', 'Grütschalp'].includes(s.name) ? 4 : 1; for (let i = 0; i < many; i++) { const side = s.side[i % s.side.length], p = this._beside(t, clamp(stop - s.half * 0.6 + i * 2.7 + (i % 2) * 0.6, 1, t.length - 1), side, t.spread(stop) + 3.9 + (i % 2) * 0.5); put(p.x, p.z, s.yaw + (side === s.side[0] ? Math.PI : 0) + Math.sin(i * 5 + n) * 0.7, i + n, `platform-${n}`); } }
      else if (s.kind === 'cable car') { const e = s.line.ends[s.index]; for (let i = 0; i < 2; i++) { const r = -5.2 + i * 1.1, u = 14.2 + i * 0.5; put(e.back.x + e.dir.x * u - e.dir.z * r, e.back.z + e.dir.z * u + e.dir.x * r, e.yaw + Math.PI + (i ? -0.7 : 0.8), i + n, `lift-${n}`); } }
      else if (s.index === 0) { const e = s.line.ends[0]; put(e.back.x - e.dir.z * -6.4 + e.dir.x * 5, e.back.z + e.dir.x * -6.4 + e.dir.z * 5, e.yaw - 1.2, 1, `lift-${n}`); }
    });
  }

  // ---------------------------------------------------------------- every step

  step(player, inp, dt) {
    this.behind -= dt; this._advance(dt);
    if (this.ride) return this._carry(player, inp, dt);
    if (this.queue) return this._line(player, inp, dt);
    this._struck(player, dt); const p = player.pos;
    if ((this.look -= dt) <= 0) { this.look = 0.1; this.here = player.onGround && player.stun <= 0 ? this._at(p) : null; }
    const st = this.here, slow = Math.hypot(player.vel.x, player.vel.z) < 11; let use = !!st && slow && player.onGround && player.stun <= 0 && inp.pressed.has('action');
    if (this.call) {
      const { line, station } = this.call; if (st !== station) { if (p.distanceToSquared(station.pos) > 1600) this._cancel(); } else if (use) { this._cancel(); use = false; }
      if (this.call && !inp.moveX && !inp.moveY && !inp.jump) { if (player.vel.lengthSq() < 0.5) player.vel.set(0, 0, 0); else player.vel.multiplyScalar(Math.exp(-8 * dt)); } // poles in: nobody slides away while waiting
      if (this.call && player.onGround && st === station) { this.call.way = this._way(st, p); const i = line.table.standing(st.index, this.call.way); if (i >= 0) { this._cancel(); this._board(player, line, i, st); return true; } }
    }
    if (use && !this.call) {
      if (st.kind === 'chairlift') { this._join(st.line, st); return this._line(player, inp, dt); }
      const way = this._way(st, p), i = st.line.table.standing(st.index, way); if (i >= 0) { this._board(player, st.line, i, st); return true; } this.call = { line: st.line, station: st, way, wait: 0 };
    }
    this.prompt = st && slow ? this._offer(st, p) : null; return false;
  }

  _say(key, text, note = '') { const o = this._prompt; o.key = key; o.text = text; o.note = note; return o; }
  _offer(st, p) {
    const noun = NOUN[st.kind]; if (st.kind === 'chairlift') return this._say('E', 'Take the chairlift', 'to the top');
    if (this.call && this.call.station === st) return this._say('E', 'Stop waiting', `${noun} in ${Math.max(1, Math.ceil(this.call.eta || 1))} s`);
    const way = this._way(st, p); return this._say('E', st.line.table.standing(st.index, way) >= 0 ? `Board the ${noun}` : `Call the ${noun}`, `to ${this._toward(st, way)}`);
  }
  _cancel() { const t = this.call?.line.table; if (t) { t.fast = null; t.ref = -1; } this.call = null; }

  /** Move every line on by dt. */
  _advance(dt) {
    const c = this.call; if (c) this._hurry(c, dt);
    for (const l of this.lines) {
      if (l.table) l.table.advance(dt);
      else { const aim = l.fast || l.spec.speed; l.v += clamp(aim - l.v, -7 * dt, 4 * dt); l.shift = (l.shift + l.v * dt) % l.loop.length; }
    }
  }
  /** Someone has called: bring the next one quickly, and skip the part of its way that nobody can see. */
  _hurry(c, dt) {
    const t = c.line.table, { i, legs } = t.next(c.station.index, c.way, this._next), rail = !!c.line.track, near = rail ? 320 : 700; t.ref = i; t.fast = this._quick; t.fast.dwell = 0.4; t.fast.v = rail ? 50 : 80; t.fast.a = rail ? 5 : 8; if (t.wait > 0.4 && legs > 0) t.wait = 0.4;
    c.eta = legs ? t.eta(i) + (legs - 1) * 20 : t.wait; if (legs < 1 || (c.wait -= dt) > 0) return; c.wait = 0.25;
    const left = legs > 1 ? 1e9 : (1 - t.u) * t.leg(i), k = t.k, u = t.u, me = this.game.player.pos; if (left <= near) return;
    const far = () => { for (let n = 0; n < t.trains.length; n++) { this._where(c.line, n, v); if (v.distanceToSquared(me) < (near * 0.5) ** 2 && n !== i) return false; } this._where(c.line, i, v); return v.distanceToSquared(me) > (near * 0.55) ** 2; };
    if (!far()) return; t.k = (k + legs - 1) % t.period; t.u = Math.max(0, 1 - near / t.leg(i)); if (far()) { t.wait = 0; t.v = t.fast.v; } else { t.k = k; t.u = u; }
  }
  _where(line, i, out) { return line.track ? line.track.at(line.table.at(i), 0, out) : line.lanes[i].at(line.table.at(i), out); }

  // ---------------------------------------------------------------- the chairlift queue

  _join(line, station) { let j = 0, wait = 1e9; for (let i = 0; i < line.chairs; i++) { const d = (((CHAIR.load - i * line.gap - line.shift) % line.loop.length) + line.loop.length) % line.loop.length; if (d > 3 && d < wait) { wait = d; j = i; } } this.queue = { line, station, i: j, left: wait }; }
  /** Shuffle to where the chair will come, turn uphill, sit down. */
  _line(player, inp, dt) {
    const o = this.queue, { line } = o, p = player.pos; o.left -= line.v * dt; line.fast = 5; const s = CHAIR.load, spot = line.lanes[0].at(s, w), t = Math.max(0.02, o.left / Math.max(line.v, 0.5)), dx = spot.x - p.x, dz = spot.z - p.z, k = Math.min(1, (dt / t) * 1.6); this.prompt = null;
    if (o.left <= 0) { this.queue = null; this._board(player, line, o.i, o.station); return true; }
    player.vel.set((dx * k) / dt, 0, (dz * k) / dt); if (player.vel.length() > 6) player.vel.setLength(6); p.addScaledVector(player.vel, dt); p.y = this.world.terrain.height(p.x, p.z); player.onGround = true; this.world.agl = 0;
    const yaw = line.stations[0].yaw; player.yaw += Math.atan2(Math.sin(yaw - player.yaw), Math.cos(yaw - player.yaw)) * Math.min(1, 5 * dt); player.quat.setFromEuler(eu.set(0, player.yaw, 0)); const gear = player.vis.gear; resetVis(player, dt); this._pose(player, gear === 'ski' || gear === 'board' ? gear : 'stand'); return true;
  }

  // ---------------------------------------------------------------- aboard

  _board(player, line, i, st) {
    const kind = line.loop ? 'chair' : line.kind, r = (this.ride = { line, i, kind, st, seat: new THREE.Vector3(), way: 0, time: 0 }); this.prompt = null; this.call = this.queue = null; if (line.table) { line.table.ref = i; line.table.wait = Math.min(line.table.wait, 2); } this._window(line, i, r);
    this.world.riding = { kind, name: line.name, from: st.name, to: '', progress: 0, eta: 0, camera: this._camera(r) }; player.onGround = true; player.stun = 0; player.charge = 0; player.crash = null; this.last = null; this._seat(r); this._settle(player, 1 / 120); player.yaw = this.car.yaw; player.vel.set(0, 0, 0); this.world.events.emit('board', { kind, name: line.name }); this._carryPose(player, 1 / 120);
  }
  /** Which side of a train has the view: the one where the ground falls away. */
  _window(line, i, r) {
    if (!line.track) return; const t = line.track, T = this.world.terrain, a = line.table.at(i), b = t.stops[line.table.to(i)].s; let sum = 0;
    for (let k = 0; k <= 12; k++) { const s = a + ((b - a) * k) / 12, l = this._beside(t, s, 1, 45), m = this._beside(t, s, -1, 45); sum += T.height(m.x, m.z) - T.height(l.x, l.z); }
    r.side = sum >= 0 ? -1 : 1; // the car's own +x is on the left of increasing distance
  }
  /** Seat in the vehicle's frame. Trains do not turn round at the end of the line, so the seat opposite faces forward again. */
  _seat(r) {
    if (r.kind === 'cable car') r.seat.set(-0.45, CABIN, r.line.table.dir(r.i) * (r.i ? -1 : 1) * 1.0);
    else if (r.kind === 'chair') r.seat.set(-0.02, PERCH, 0.06);
    else if (r.line.track.cable) { const t = tier(2, 0.44, 0.42); r.seat.set(r.side * 0.78, t[1], t[2]); }
    else r.seat.set(r.side * 0.86, SEAT, 1.75 - r.line.table.dir(r.i) * 0.52);
  }
  /** Who else is in the carriage: seats as [x, y, z, facing] in its own frame, none of them on or in front of the player's window. Life puts people in them. */
  _company(r) {
    const seats = [], { cable } = r.line.track, m = r.side, own = r.seat.z; if (cable) { for (const [i, x] of [[0, -m * 0.62], [1, m * 0.74], [3, -m * 0.8], [3, m * 0.7]]) { const t = tier(i, 0.44, 0.42); seats.push([x, t[1], t[2], 0]); } }
    else for (const [b, e, x] of [[1, 0, m * 0.98], [0, 1, m * 0.62], [0, -1, m * 0.96], [-1, 1, -m * 0.9], [-1, -1, m * 0.7], [2, 1, -m * 0.64], [2, 0, m * 0.94], [-2, -1, -m * 0.8]]) { const f = e || (own > b * 1.75 ? 1 : -1), z = b * 1.75 - f * 0.52; if (Math.abs(z - own) > 0.4 || x * m < 0) seats.push([x, SEAT, z, f > 0 ? 0 : Math.PI]); }
    return { seats, car: this.car, shift: this.shift };
  }
  _camera(r) {
    const s = r.seat, c = { id: r, quat: this.car.quat, yaw: 0, local: s, focus: [0, 0, 0], box: null, look: [0, 0.1], dist: 5, fov: 66, near: 0.14, head: 1.6, outside: false, open: false, height: 2.2, away: 13 }; // away: how far off the view from outside is
    this._seat(r);
    if (r.kind === 'cable car') { c.box = [-1.0, 1.0, CABIN + 0.75, CABIN + 2.05, -1.72, 1.72]; c.focus = [0, CABIN + 1.62, 0]; c.look = [r.line.table.dir(r.i) * (r.i ? -1 : 1) > 0 ? 0.12 : Math.PI + 0.12, 0.1]; }
    else if (r.kind === 'chair') { c.box = [-3.1, 1.55, PERCH + 0.35, PERCH + 2.25, -4.5, 4.5]; c.focus = [-0.2, PERCH + 0.95, 0]; c.look = [-0.42, 0.07]; c.near = 0.3; c.head = 0.7; c.open = true; c.dist = 4.3; c.away = 7; }
    else if (r.line.track.cable) { const y = s.y; c.box = [-0.98, 0.98, y + 0.4, y + 1.3, s.z - 1, s.z + 1]; c.focus = [s.x * 0.5, y + 0.75, s.z + 0.5]; c.look = [r.side * 1.5, 0.03]; c.head = 0.72; c.dist = 2; c.away = 17; c.fov = 56; } // the benches all face uphill, and the windows slope with the car
    else { const flip = r.line.table.dir(r.i) > 0 ? 0 : Math.PI, y = SEAT; c.box = [-0.98, 0.98, y + 0.4, y + 1.5, s.z - 2.1, s.z + 2.1]; c.focus = [s.x * 0.5, y + 0.8, s.z + (flip ? -0.5 : 0.5)]; c.look = [flip + r.side * (flip ? -1 : 1) * 1.2, 0.12]; c.head = 0.72; c.dist = 2; c.away = 17; c.fov = 52; }
    return c;
  }

  /** Put the player into the seat and keep position, velocity and heading true. */
  _settle(player, dt) {
    const r = this.ride, c = this.car, p = player.pos; (r.line.track ? this.rail.place(r.line, r.i, Math.min(1, r.line.track.cars - 1), c) : this.lifts.place(r.line, r.i, c));
    v.copy(r.seat).applyQuaternion(c.quat).add(c.pos); if (this.last) player.vel.subVectors(v, p).divideScalar(dt); else { player.vel.set(0, 0, 0); this.last = c; }
    p.copy(v); this.world.riding.camera.yaw = c.yaw; this.world.agl = Math.max(0, p.y - this.world.terrain.height(p.x, p.z));
  }

  _carry(player, inp, dt) {
    const r = this.ride, { line } = r, R = this.world.riding, T = line.table, cam = R.camera, hurry = inp.boost ? HURRY : 1; r.time += dt; let gone = 0, stop = null;
    if (T) { // the timetable has already moved on by this step
      const f = this._quick; f.v = pace(T.leg(r.i), LIMIT, 5, 12) * hurry; f.a = inp.boost ? 9 : 5; f.dwell = 7; T.fast = f; T.ref = r.i;
      const way = T.dir(r.i); if (r.way !== way) { r.way = way; if (r.kind === 'train') { const l = this._camera(r); cam.focus = l.focus; cam.box = l.box; this.last = null; R.company = this._company(r); } } // the seat opposite looks ahead again
      if (T.docked) { stop = line.stations[T.from(r.i)]; if (stop !== r.st) { r.st = stop; R.from = stop.name; } } R.to = line.stations[T.to(r.i)].name; R.progress = T.u; R.eta = T.eta(r.i);
    } else {
      const top = line.lanes[0].length - CHAIR.load; this.lifts.place(line, r.i, this.car); gone = this.car.s; line.fast = Math.min(pace(top, LIMIT, 4, 6) * hurry, Math.sqrt(8 * Math.max(0, top - gone)) + CHAIR.speed);
      R.to = line.stations[1].name; R.progress = clamp((gone - CHAIR.load) / (top - CHAIR.load), 0, 1); R.eta = Math.max(0, top - gone) / Math.max(line.v, 4) + 0.5; if (gone >= top && gone < top + 30) { this._alight(player, line.stations[1]); return true; }
    }
    if (r.kind === 'cable car') this._stroll(player, inp, dt, r);
    this._settle(player, dt); if (inp.pressed.has('sink')) r.outside = !r.outside; cam.outside = !!r.outside && !(line.track && line.track.inTunnel(this.car.s, 40)); r.near ??= cam.dist; cam.dist = cam.outside ? cam.away : r.near; this._carryPose(player, dt);
    const off = r.time > 0.4 && (inp.pressed.has('action') || inp.pressed.has('jump')), view = r.outside ? 'C: view from inside' : 'C: view from outside';
    if (stop) { this.prompt = this._say('E', 'Get off', stop.name); if (off || r.wish) this._alight(player, stop); }
    else if (r.kind === 'train') { if (off) r.wish = !r.wish; this.prompt = r.wish ? this._say('Shift', 'Go faster', 'getting off at the next stop') : this._say('E', 'Get off at the next stop', r.time % 10 < 5 ? 'Shift: go faster' : view); }
    else { this.prompt = this._say('E', 'Jump off', view); if (off) { this._jump(player); this._let(); } }
    return true;
  }
  /** A few steps up and down the cabin; standing still, turn towards what the player looks at. */
  _stroll(player, inp, dt, r) {
    const yaw = this.world.camYaw, s = r.seat, m = Math.hypot(inp.moveX, inp.moveY); r.walk = m > 0.1; if (r.walk) {
      const sp = (1.3 * dt) / Math.max(1, m); v.set(Math.sin(yaw) * inp.moveY - Math.cos(yaw) * inp.moveX, 0, Math.cos(yaw) * inp.moveY + Math.sin(yaw) * inp.moveX).multiplyScalar(sp); r.turn = Math.atan2(v.x, v.z); v.applyQuaternion(q.copy(this.car.quat).invert()); s.x = clamp(s.x + v.x, -0.95, 0.95); s.z = clamp(s.z + v.z, -1.45, 1.45);
    } else r.turn = yaw;
    player.yaw += Math.atan2(Math.sin(r.turn - player.yaw), Math.cos(r.turn - player.yaw)) * Math.min(1, (r.walk ? 9 : 2.5) * dt);
  }
  /** Skis stay on for a chair; for anything else they are put away. */
  _carryPose(player, dt) {
    const r = this.ride; if (r.kind !== 'chair') player.vis.gear = null; const cabin = r.kind === 'cable car'; resetVis(player, dt); player.onGround = true;
    if (cabin) player.quat.setFromEuler(eu.set(0, player.yaw, 0)); else { const back = r.kind === 'train' && !r.line.track.cable && r.line.table.dir(r.i) < 0; player.yaw = this.car.yaw + (back ? Math.PI : 0); player.quat.copy(this.car.quat); if (r.line.track?.cable) player.quat.setFromEuler(eu.set(0, player.yaw, 0)); else if (back) player.quat.multiply(TURN); }
    this._pose(player, cabin ? (r.walk ? null : 'stand') : 'sit'); if (cabin && r.walk) { const g = (player.gait ||= { idle: 1, walk: 0, run: 0 }); g.idle = 0.1; g.walk = 0.9; g.run = 0; player.vis.anim = g; player.vis.animSpeed = 0.8; }
  }
  _pose(player, pose) { const o = player.vis; o.pose = pose; o.anchor = 'feet'; o.anim = null; o.load = 0.5; player.params.crouch = 0.1; player.params.lean = 0; player.normal.set(0, 1, 0); }

  /** Forget the ride; the line goes back to its everyday pace. */
  _let() { const { line } = this.ride; if (line.table) { line.table.fast = null; line.table.ref = -1; } else line.fast = 0; this.ride = null; this.last = null; this.world.riding = null; this.prompt = null; this.look = 0.6; this.here = null; }
  _alight(player, st) {
    const { kind } = this.ride, slide = player.sportId === 'ski' || player.sportId === 'board', k = slide && kind === 'chair' ? 4 : 0.5; this._let();
    player.pos.copy(st.spot.pos); player.yaw = st.spot.yaw; player.vel.set(Math.sin(player.yaw) * k, 0, Math.cos(player.yaw) * k); this._land(player, true); this.world.events.emit('alight', { kind, name: st.name });
  }
  /** Out of the door on the outer side, or off the front of a chair, with a sensible share of the vehicle's speed. */
  _jump(player) {
    const { kind, line } = this.ride, c = this.car, hs = Math.hypot(player.vel.x, player.vel.z), cap = kind === 'cable car' ? 34 : kind === 'chair' ? 7 : 0, k = hs > cap ? cap / hs : 1;
    if (kind === 'train') { const t = line.track, side = this.ride.side < 0 ? 1 : -1, p = this._beside(t, c.s, side, t.spread(c.s) + 3.2); player.pos.set(p.x, player.pos.y, p.z); const g = this.world.terrain.height(p.x, p.z); if (g > player.pos.y - 2.6) player.pos.y = g; }
    else player.pos.copy(c.pos).add(v.set(kind === 'chair' ? 0 : -2.5, kind === 'chair' ? PERCH - 0.3 : CABIN + 0.1, kind === 'chair' ? 1.1 : 0).applyQuaternion(c.quat));
    player.vel.multiplyScalar(k).add(v.set(kind === 'cable car' ? -2.5 : 0, 0, 0).applyQuaternion(c.quat)); player.vel.y += kind === 'cable car' ? 1.2 : 0; if (hs * k > 1) player.yaw = Math.atan2(player.vel.x, player.vel.z);
    this._land(player, player.pos.y - this.world.terrain.height(player.pos.x, player.pos.z) < 0.05); this.world.events.emit('alight', { kind, name: line.name }); if (!player.onGround) this.world.events.emit('jump', {});
  }
  /** Hand the player back to the sport, on the ground or in the air. */
  _land(player, ground) { player.onGround = ground; player.air = 0.3; player.drawY = NaN; player.stun = 0; sportById(player.sportId).enter(player, this.world); player.onGround = ground; if (!ground) player.air = 0.3; }

  // ---------------------------------------------------------------- trains are heavy

  _struck(player, dt) {
    const p = player.pos;
    for (const c of this.rail.cars) {
      const dx = p.x - c.pos.x, dz = p.z - c.pos.z; if (dx * dx + dz * dz > 90 || p.y > c.pos.y + 3.6 || p.y < c.pos.y - 1.9) continue;
      const sin = Math.sin(c.yaw), cos = Math.cos(c.yaw), along = dx * sin + dz * cos, side = dx * cos - dz * sin, L = c.line.spec.half + 0.35, W = c.line.spec.wide + 0.38; if (Math.abs(along) > L || Math.abs(side) > W) continue;
      const g = side >= 0 ? 1 : -1, front = L - Math.abs(along) < W - Math.abs(side) && Math.sign(along) === Math.sign(c.v || along), n = w.set(cos * g, 0, -sin * g), hit = Math.abs(c.v) > 2.5 || -player.vel.dot(n) > 7;
      p.x += n.x * (W - Math.abs(side) + 0.02); p.z += n.z * (W - Math.abs(side) + 0.02); p.y = Math.max(p.y, this.world.terrain.height(p.x, p.z)); const into = player.vel.dot(n); if (into < 0) player.vel.addScaledVector(n, -into);
      if (hit && crash(player, this.world, 'train', Math.max(Math.abs(c.v), player.vel.length()), n)) { player.vel.addScaledVector(n, 5); player.vel.x += sin * c.v * (front ? 0.7 : 0.3); player.vel.z += cos * c.v * (front ? 0.7 : 0.3); player.vel.y += 2.5; player.onGround = false; }
      return;
    }
  }

  // ---------------------------------------------------------------- drawing

  update(dt, time, view, camera) {
    // menus and the title have no steps, yet the valley goes on; while playing the steps do all the work and this stays near zero
    this.behind += dt; if (this.behind > 0.06) { const d = Math.min(0.2, this.behind); this.behind = 0; if (!this.ride && !this.queue) this._advance(d); } else if (this.behind < -0.06) this.behind = -0.06;
    let mine = null; if (this.ride) { this.shift.subVectors(view.pos, this.game.player.pos); mine = this; this.line = this.ride.line; this.i = this.ride.i; }
    this.lifts.draw(camera, mine); this.rail.update(camera, mine); for (const c of this.sources) c.level = this.ride && c.line === this.ride.line && c.i === this.ride.i ? 0 : clamp(c.speed / 6, 0, 1); // the one you are in has its own sound
  }
}
const TURN = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
