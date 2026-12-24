// A seat at the rail: sit down, a glass arrives, sip it, touch glasses with whoever is next to you, order another, wait for the light to go gold.
import * as THREE from 'three';
import { frameQuat, resetVis, wrap } from '../sports/common.js';
import { link } from '../character.js';
import { NAMES } from './plan.js';
import { DARK_BEER, LAGER, PUNCH } from './glass.js';

const { smoothstep, clamp } = THREE.MathUtils, still = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : { matches: false };
const SIPS = 5, SIP = 2.9, CLINK = 2.3, SIT = 0.8, NEAR = 2.3, NO_KEYS = { pressed: new Set() };
const GOLD = 17.85, LIGHTS = 19.2; // the last sun on the summits, and the lamps after it
const _eye = new THREE.Vector3(), _to = new THREE.Vector3(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const VIEW = 1.5, FROM = { rail: -0.72, corner: 2.86, fire: 0.95 }; // where the camera settles: with the fire or the band in the picture and the glass in reach. While the light changes it turns due east, to the Eiger, the Mönch and the Jungfrau
const say = (key, text, note) => ({ key, text, note });
const ASK = say('E', 'Sit down for a drink', NAMES.bar), CHEERS = say('E', 'Touch glasses'), SIPPING = say('E', 'Take a sip'), WAITING = say('Space', 'Stand up', 'Your drink is on its way'), NOTE = { gold: 'Q to wait for sunset, Space to stand up', lights: 'Q to wait for the lights, Space to stand up', none: 'Space to stand up' };
const DRINKS = [LAGER, DARK_BEER, PUNCH], MORE = ['Order another lager', 'Order a dark beer', 'Order a hot punch'].map((text) => say('E', text, 'Q for something else, Space to stand up'));

export class Seats {
  /** `soft` holds how strong the steam over each seat's glass is. */
  constructor(game, world, seats, evening, soft) {
    this.game = game; this.world = world; this.seats = seats; this.evening = evening; this.soft = soft; this.prompt = null; this.at = null; this.time = 0; this.merry = 0; this.level = 0; this.rounds = 0; this.drink = this.want = LAGER; this.served = false; this.shift = 0; this.eyes = false; this.look = 0; this.busy = null; this.busyT = 0; this.moveT = 0; this.wait = null; this.close = false;
    this.from = new THREE.Vector3(); this.riding = { kind: 'seat', name: NAMES.bar, from: null, to: null, progress: 0, eta: 0, camera: { dist: 2.2, height: 1.14, fov: 50, fovKick: 0 } };
    const up = () => { if (this.at) this.leave(); }; for (const e of ['spawn', 'sport']) game.events.on(e, up); for (const e of ['spawn', 'rewind']) game.events.on(e, () => { up(); this.merry = 0; });
  }
  leave() { this._steam(0); this.evening.cancel(); this.at = null; this.wait = null; this.prompt = null; this.world.riding = null; this.busy = null; this.served = false; this.eyes = false; this.game.events.emit('alight', { kind: 'seat', name: NAMES.bar }); }
  _steam(k) { const { soft, at } = this; if (at && soft.array[at.steam * 4 + 2] !== k) { soft.array[at.steam * 4 + 2] = k; soft.needsUpdate = true; } }

  step(player, inp, dt) {
    this.time += dt; if (this.at) { this._sit(player, inp, dt); return true; } // the key that stands you up does not make you jump as well
    this.prompt = null; if (this.merry > 0) { this.merry = Math.max(0, this.merry - dt / 60); this._sway(player, inp); }
    if (!player.onGround || player.stun > 0 || player.vel.lengthSq() > 25) return false;
    for (const s of this.seats) if (Math.abs(player.pos.y - s.y) < 1 && (player.pos.x - s.x) ** 2 + (player.pos.z - s.z) ** 2 < NEAR * NEAR) { this.prompt = ASK; if (inp.pressed.has('action')) { this._take(s, player); return true; } break; }
    return false;
  }
  _take(s, player) {
    this.at = s; this.t = 0; this.moveT = 0; this.from.copy(player.pos); this.fromYaw = player.yaw; this.level = 0; this.served = false; this._order(); this.world.riding = this.riding; this.world.onRoof = true; this.settled = false; this.game.events.emit('board', { kind: 'seat', name: NAMES.bar });
  }
  _do(what, seconds) { this.busy = what; this.busyT = 0; this.busyFor = seconds; }
  _order() {
    this._do('order', Infinity); this.evening.call(this.at, () => { this.drink = this.want; this.sips = 0; this.level = 1; this.touched = false; this.served = true; this.busy = null; this._steam(this.drink === PUNCH ? 0.6 : 0); this.game.events.emit('served', {}); });
  }

  _sit(player, inp, dt) {
    const s = this.at, v = player.vis, { events } = this.game; this.t += dt; const k = smoothstep(this.t, 0, SIT);
    resetVis(player, dt); player.pos.set(this.from.x + (s.x - this.from.x) * k, this.from.y + (s.y - this.from.y) * k, this.from.z + (s.z - this.from.z) * k); player.vel.set(0, 0, 0); player.onGround = true; player.yaw = this.fromYaw + wrap(s.yaw - this.fromYaw) * k; frameQuat(player.quat, player.yaw);
    this.world.agl = 0; this.world.onRoof = true; this.world.riding = this.riding; const empty = this.served && this.sips === SIPS;
    // what the hands are doing
    let sip = 0, clink = 0, hold = 0; if (this.busy && this.busy !== 'order') {
      this.busyT += dt; const f = Math.min(1, this.busyT / this.busyFor), was = this.level; hold = smoothstep(f, 0, 0.15) * (1 - smoothstep(f, 0.88, 1)); // reach for it first, and put it back
      if (this.busy === 'sip') { sip = smoothstep(f, 0.17, 0.42) * (1 - smoothstep(f, 0.64, 0.87)); this.level = Math.min(was, 1 - (this.sips - 1 + smoothstep(f, 0.42, 0.64)) / SIPS); }
      else { clink = smoothstep(f, 0.17, 0.48) * (1 - smoothstep(f, 0.62, 0.87)); if (f > 0.5 && !this.touched) { this.touched = true; events.emit('cheers', {}); } }
      if (f === 1) { if (this.busy === 'sip' && this.sips === SIPS) { this.level = 0; this._steam(0); this.rounds++; this.merry = clamp(this.merry + (this.rounds > 1 ? 0.34 : 0), 0, 1); } this.busy = null; }
    } else if (!this.busy && this.t > SIT) {
      if (inp.pressed.has('action')) { if (empty) this._order(); else if (!this.touched) this._do('clink', CLINK); else { this.sips++; this._do('sip', SIP); } }
      else if (empty && inp.pressed.has('brake')) this.want = DRINKS[(DRINKS.indexOf(this.want) + 1) % DRINKS.length];
    }
    v.pose = 'drink'; v.anchor = 'feet'; v.gear = null; v.anim = null; v.sip = sip * (this.eyes ? 0.42 : 1); /* through your own eyes a glass at the mouth is only a sleeve in the way */ v.clink = clink; v.hold = hold; v.level = Math.max(0, this.level);
    if (!empty || this.busy) this._wait(inp, dt); else if (this.wait) this._wait(NO_KEYS, dt);
    const p = this.t < SIT ? null : this.busy === 'order' ? WAITING : this.busy ? null : empty ? MORE[DRINKS.indexOf(this.want)] : this.touched ? SIPPING : CHEERS; if (p === SIPPING || p === CHEERS) p.note = this.wait ? 'Space to stand up' : NOTE[this._next()]; this.prompt = p;
    this.moveT = Math.abs(inp.moveX) + Math.abs(inp.moveY) > 0.5 ? this.moveT + dt : 0; if (this.t > SIT && (inp.pressed.has('jump') || this.moveT > 0.18)) { player.pos.set(s.out[0], s.out[1], s.out[2]); this.leave(); }
  }
  /** The next kind of light worth waiting for from here. */
  _next() { const h = this.game.sky.hour; return h > 9 && h < GOLD - 0.35 ? 'gold' : h >= GOLD - 0.35 && h < LIGHTS - 0.3 ? 'lights' : 'none'; }
  _wait(inp, dt) {
    const { sky } = this.game; if (inp.pressed.has('brake') && !this.wait) { const n = this._next(); if (n !== 'none') { const to = n === 'gold' ? GOLD : LIGHTS; this.wait = { from: sky.hour, to, t: 0, for: 3 + (to - sky.hour) * 1.15, last: sky.hour, since: 0 }; if (!this.eyes) this.settled = false; } }
    const w = this.wait; if (!w) return; if (Math.abs(sky.hour - w.last) > 0.3) { this.wait = null; return; } // somebody else has turned the clock
    w.t += dt; w.since += dt; const f = Math.min(1, w.t / w.for), h = w.from + (w.to - w.from) * f * f * (3 - 2 * f); // each step bakes all the light again, so a few a second and no more
    if (w.since > 0.16 && (Math.abs(h - w.last) > 0.03 || f === 1)) { w.since = 0; w.last = h; this.game.setHour(h); } if (f === 1) this.wait = null;
  }

  get steady() { return this.game.settings.get('shake') < 20 || still.matches; }
  _sway(player, inp) { if (this.steady || this.game.sport?.id !== 'walk' || !player.onGround) return; const k = Math.min(1, this.merry * 1.4) * Math.hypot(inp.moveX, inp.moveY); inp.moveX = clamp(inp.moveX + k * 0.42 * Math.sin(this.time * 1.35) * (0.7 + 0.3 * Math.sin(this.time * 0.47)), -1, 1); }

  /** The key for first person works at the table as well. True while somebody sits there, since the view is then ours. */
  key(first, down) { if (!this.at) return false; if (down && (first || this.eyes)) { this.eyes = !this.eyes; this.game.chase.sinceLook = 1; this.settled = false; this.t = Math.min(this.t, 1); } return true; }

  /** Give the head back, and let the picture push the near plane out again. */
  release(camera) { if (!this.close) return; this.close = false; camera.userData.near = 0; link.rider?.bones.Head.scale.setScalar(1); }

  /** Settle the picture: over the shoulder with the mountains beside the rider, or through the rider's eyes with the glass in front, and a gentle roll after a few glasses. */
  frame(dt, camera) {
    const { chase } = this.game; if (this.game.state !== 'playing' || !chase) return; const on = !!this.at, rider = link.rider;
    if (on && !this.settled) { if (chase.sinceLook < 0.1 && this.t > 0.4) this.settled = true; const k = 1 - Math.exp(-3.2 * dt), yaw = this.eyes ? this.at.yaw - 0.13 : this.wait ? VIEW : FROM[this.at.id]; chase.yaw += wrap(yaw - chase.yaw) * k; chase.pitch += ((this.eyes ? 0.47 : 0.085) - chase.pitch) * k; if (this.t > 2.6 && !this.wait) this.settled = true; }
    this.look += ((this.eyes && on ? 1 : 0) - this.look) * (1 - Math.exp(-5 * dt)); if (!on) this.look = 0;
    this.shift += ((on ? 0.74 : 0) - this.shift) * (1 - Math.exp(-2.6 * dt)); const roll = this.merry > 0 && !this.steady ? Math.min(1, this.merry * 1.4) * 0.016 : 0; if (this.look <= 0.01) this.release(camera);
    if (this.shift < 0.002 && !roll) return; camera.translateX(this.shift);
    if (this.look > 0.01 && rider) { // cap and goggles would hang into the picture, so the head shrinks to nothing
      const yaw = this.at.yaw + clamp(wrap(chase.yaw - this.at.yaw), -1.5, 1.5), drinks = this.game.player.vis.sip || 0, pitch = clamp(chase.pitch + 0.55 * drinks, -0.7, 1.0), c = Math.cos(pitch); rider.bones.Head.getWorldPosition(_eye); _eye.x += Math.sin(this.at.yaw) * 0.11; _eye.z += Math.cos(this.at.yaw) * 0.11; _eye.y += 0.1;
      _m.lookAt(_eye, _to.set(_eye.x + Math.sin(yaw) * c, _eye.y - Math.sin(pitch), _eye.z + Math.cos(yaw) * c), camera.up); camera.position.lerp(_eye, this.look); camera.quaternion.slerp(_q.setFromRotationMatrix(_m), this.look); camera.near = camera.userData.near = 0.16; this.close = true; rider.bones.Head.scale.setScalar(this.look > 0.4 ? 0.001 : 1); camera.fov = camera.fov + (70 - camera.fov) * this.look; camera.updateProjectionMatrix();
    }
    if (roll) { camera.rotateZ(roll * Math.sin(this.time * 0.9)); camera.rotateX(roll * 0.45 * Math.sin(this.time * 0.63 + 1)); } camera.updateMatrixWorld();
  }
}
