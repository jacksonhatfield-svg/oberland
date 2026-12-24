// Two more ways to see the ride, laid over the chase camera, which keeps running underneath and keeps steering the look:
//  - 'first': through the rider's eyes. Flips, spins and barrel rolls turn the picture, unless the system asks for less motion.
//  - 'second': from in front, looking back at the rider.
// A tap switches and stays; holding the key is a glance that ends when it is let go.
import * as THREE from 'three';
import { link } from './character.js';

const V = THREE.Vector3, clamp = THREE.MathUtils.clamp, damp = (rate, dt) => 1 - Math.exp(-rate * dt), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const calm = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null, GLANCE_MS = 350, UP = new V(0, 1, 0);
const _f = new V(), _p = new V(), _a = new V(), _q = new THREE.Quaternion();

/** Draw the rider without head, neck and collar, which would hang in front of the eyes. */
function headless(rider, on) {
  rider.model.traverse((o) => {
    if (!o.isSkinnedMesh) return; const G = o.geometry, u = G.userData;
    if (!u.whole) {
      const I = G.index, si = G.attributes.skinIndex, sw = G.attributes.skinWeight, P = G.attributes.position, throat = rider.rest.Neck.y - 0.05, out = [], up = new Set(o.skeleton.bones.flatMap((b, i) => (/(Head|Neck)$/.test(b.name) || /(Head|Neck)$/.test(b.parent?.name || '') ? [i] : [])));
      const high = (v) => { let w = 0; for (let k = 0; k < 4; k++) if (up.has(si.getComponent(v, k))) w += sw.getComponent(v, k); return w > 0.08 || (P.getY(v) > throat && Math.abs(P.getX(v)) < 0.17); };
      for (let i = 0; i < I.count; i += 3) { const a = I.getX(i), b = I.getX(i + 1), c = I.getX(i + 2); if (!high(a) && !high(b) && !high(c)) out.push(a, b, c); }
      u.whole = I; u.body = new THREE.BufferAttribute(new I.array.constructor(out), 1);
    }
    G.setIndex(on ? u.body : u.whole);
  });
}

export class PointOfView {
  constructor(camera, chase, terrain) { this.camera = camera; this.chase = chase; this.terrain = terrain; this.mode = 'chase'; this.before = 'chase'; this.pressed = 0; this.near = camera.near; this.eye = new V(); this.spin = this.flip = this.roll = 0; this.active = null; }

  key(mode, down) {
    if (down) { if (this.carried) return; this.before = this.mode; this.mode = this.mode === mode ? 'chase' : mode; this.pressed = performance.now(); this.chase.sinceLook = 10; this.fresh = true; }
    else if (this.mode === mode && performance.now() - this.pressed > GLANCE_MS) { this.mode = this.before; this.fresh = true; }
  }

  /** What the chase camera should aim for while another view is up. */
  hint(hints, player) {
    if (this.mode === 'chase' || hints.autoYaw == null) return;
    hints.autoRate = this.mode === 'first' ? 7 : 4;
    if (this.mode === 'first') { const v = player.vel; const slide = player.sportId === 'ski' || player.sportId === 'board'; hints.autoPitch = clamp((slide ? 0.28 : 0.05) - (v.y / Math.max(Math.hypot(v.x, v.z), 10)) * 0.75, -0.4, 1); }
    if (this.fresh) { this.chase.yaw = hints.autoYaw; if (this.mode === 'first') this.chase.pitch = hints.autoPitch; }
  }

  /** After the chase camera. Lifts, trains, seats and crashes have views of their own. */
  update(dt, player, world) {
    this.carried = !!world.riding; const vis = player.vis || {}, rider = link.rider, mode = world.riding || vis.crash || vis.pose === 'tumble' || !rider ? 'chase' : this.mode, c = this.camera, chase = this.chase, first = mode === 'first';
    if (this.active !== mode) { this.fresh = true; if (rider) headless(rider, first); if (this.active === 'first') { c.near = this.near; c.userData.near = 0; c.updateProjectionMatrix(); } this.active = mode; }
    if (mode === 'chase') { this.fresh = false; return; }
    if (first) this._first(dt, player, rider, chase, c); else this._second(player, world, chase, c);
    rider.root.visible = true; c.updateMatrixWorld(); this.fresh = false;
  }

  _first(dt, player, rider, chase, c) {
    const jet = player.sportId === 'superman', cut = this.fresh, k = (r) => (cut ? 1 : damp(r, dt)), still = calm?.matches, onto = (key, to, r) => { this[key] = still ? 0 : wrap(this[key] + wrap(to - this[key]) * k(r)); };
    const air = !player.onGround; onto('spin', air && !jet ? player.spinA || 0 : 0, air ? 40 : 7); onto('flip', air && player.flipT < 1 ? player.flipA || 0 : 0, air ? 40 : 7); onto('roll', jet ? player.rollA || 0 : 0, 40);
    rider.root.updateMatrixWorld(true); const head = rider.bones.Head; head.getWorldPosition(_p).sub(rider.root.position); if (cut) this.eye.copy(_p); else this.eye.lerp(_p, k(28));
    const yaw = chase.yaw + this.spin, pitch = clamp(chase.pitch - (chase.sinceLook > 9 && player.sportId === 'walk' ? 0.12 : 0), -1.4, 1.4), cp = Math.cos(pitch); _f.set(Math.sin(yaw) * cp, -Math.sin(pitch), Math.cos(yaw) * cp);
    const p = c.position.copy(rider.root.position).add(this.eye).add(_a.set(0, 0.09, 0).applyQuaternion(head.getWorldQuaternion(_q))).addScaledVector(_f, -0.06); p.y = Math.max(p.y, this.terrain.height(p.x, p.z) + 0.3);
    c.up.copy(UP); c.lookAt(_a.copy(p).add(_f)); if (!still) c.rotateZ(-chase.roll.x * 1.7);
    if (this.flip) c.quaternion.premultiply(_q.setFromAxisAngle(_a.set(Math.cos(chase.yaw), 0, -Math.sin(chase.yaw)), this.flip));
    if (this.roll) c.quaternion.premultiply(_q.setFromAxisAngle(_f, this.roll));
    c.near = c.userData.near = 0.16; c.fov = clamp(80 + (chase.fov.x - 62) * 0.6, 76, 92); c.updateProjectionMatrix();
  }

  _second(player, world, chase, c) {
    const v = chase.vel, hs = Math.hypot(v.x, v.z), prone = player.vis.anchor === 'hips', focus = _p.copy(chase.target); focus.y += prone ? 0.15 : 1.05;
    _f.set(Math.sin(chase.yaw), clamp(v.y / Math.max(hs, 6), -0.9, 0.4) * 0.85 - 0.02, Math.cos(chase.yaw)).normalize();
    const dist = clamp(chase.dist.x * 0.85, 3.2, 9), reach = Math.max(1.3, dist * chase._probe(focus, _f, dist, world)), p = c.position.copy(focus).addScaledVector(_f, reach);
    p.y = Math.max(p.y, this.terrain.height(p.x, p.z) + 0.55, this.terrain.height(p.x + v.x * 0.1, p.z + v.z * 0.1) + 0.5);
    c.up.copy(UP); focus.y += prone ? 0 : 0.35; c.lookAt(focus); c.fov = clamp(chase.fov.x - 6, 40, 74); c.updateProjectionMatrix();
  }
}
