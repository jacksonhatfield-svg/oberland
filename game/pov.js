// Two more ways to see the ride, laid over the chase camera, which keeps running underneath and keeps steering the look:
//  - 'first': through the rider's eyes. Flips, spins and barrel rolls turn the picture, unless the system asks for less motion.
//  - 'second': from in front, looking back at the rider.
// A tap switches and stays; holding the key is a glance that ends when it is let go.
import * as THREE from 'three';
import { link } from './character.js';
import { INK } from './gear.js';

const V = THREE.Vector3, clamp = THREE.MathUtils.clamp, damp = (rate, dt) => 1 - Math.exp(-rate * dt), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const calm = typeof matchMedia !== 'undefined' ? matchMedia('(prefers-reduced-motion: reduce)') : null, GLANCE_MS = 350, UP = new V(0, 1, 0);
const _f = new V(), _u = new V(), _p = new V(), _a = new V(), _b = new V(), _d = new V(), _n = new V(), _q = new THREE.Quaternion(), _r = new THREE.Quaternion(), _s = new THREE.Quaternion();
const LEVEL = { ski: 0.31, board: 0.42, pogo: 0.57 }, WIDE = { board: 7, pogo: 7, wingsuit: 6 }, BEHIND = { wingsuit: 0.16 }, TURN = 1.15; // how far down the eyes rest on level ground: skis, the nose of the board and the handlebar stay in the picture, with a little help from the lens
// BEHIND: metres further back, as from a camera on the helmet, so that both hands and the leading edge of the wing are in the picture
const COLLAR = { at: [0, 1.505, -0.015], r: [0.108, 0.07, 0.108] }, HEAD = { at: [0, 1.71, 0.01], r: [0.115, 0.15, 0.14] };
// what the eyes keep clear of, as bones with a thickness
const SOLID = [['LeftArm', 'RightArm', 0.135], ['Neck', 'Spine2', 0.13], ['Spine2', 'Hips', 0.16], ['LeftArm', 'LeftForeArm', 0.08], ['RightArm', 'RightForeArm', 0.08], ['LeftForeArm', 'LeftHand', 0.06], ['RightForeArm', 'RightHand', 0.06]], CLEAR = 0.2;

/** Draw the rider without head and neck, which are where the eyes are, and close the collar they leave open. */
function headless(rider, on) {
  rider.model.traverse((o) => {
    if (!o.isSkinnedMesh) return; const G = o.geometry, u = G.userData;
    if (!u.whole) {
      const I = G.index, si = G.attributes.skinIndex, sw = G.attributes.skinWeight, up = new Set(o.skeleton.bones.flatMap((b, i) => (/^(Head|Neck)$/.test(b.name) ? [i] : []))), out = [];
      const high = (v) => { let w = 0; for (let k = 0; k < 4; k++) if (up.has(si.getComponent(v, k))) w += sw.getComponent(v, k); return w > 0.5; };
      for (let i = 0; i < I.count; i += 3) { const a = I.getX(i), b = I.getX(i + 1), c = I.getX(i + 2); if (!high(a) && !high(b) && !high(c)) out.push(a, b, c); }
      u.whole = I; u.body = new THREE.BufferAttribute(new I.array.constructor(out), 1);
    }
    G.setIndex(on ? u.body : u.whole);
    if (o === rider.skin) rider.helmet(!rider.gear.hat.visible);
  });
  rider.collar.visible = rider.shade.visible = on;
}
/** What stands in for the missing head: a dome of fleece inside the collar, and a shape nobody sees that keeps a head on the rider's shadow. */
function standIn(rider) {
  const add = (bone, { at, r }, material) => { const g = new THREE.SphereGeometry(1, 16, 8), o = rider.rest[bone]; g.scale(...r); g.translate(at[0] - o.x, at[1] - o.y, at[2] - o.z); const m = new THREE.Mesh(g, material); m.visible = false; rider.bones[bone].add(m); return m; };
  const m = add('Spine2', COLLAR, rider.gear.pack.material), n = m.geometry.attributes.position.count, c = [...new THREE.Color(INK).toArray(), 0.9]; m.receiveShadow = true; rider.collar = m;
  m.geometry.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 4).map((_, i) => c[i % 4]), 4)); m.geometry.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2).fill(0.9985), 2));
  rider.shade = add('Head', HEAD, new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false })); rider.shade.castShadow = true;
}

export class PointOfView {
  constructor(camera, chase, terrain) { this.camera = camera; this.chase = chase; this.terrain = terrain; this.mode = 'chase'; this.before = 'chase'; this.pressed = 0; this.near = camera.near; this.eye = new V(); this.spin = this.flip = this.roll = 0; this.active = null; standIn(link.rider); }

  key(mode, down) {
    if (down) { if (this.carried) return; this.before = this.mode; this.mode = this.mode === mode ? 'chase' : mode; this.pressed = performance.now(); this.chase.sinceLook = 10; this.fresh = true; }
    else if (this.mode === mode && performance.now() - this.pressed > GLANCE_MS) { this.mode = this.before; this.fresh = true; }
  }

  /** Another camera looks at the rider for a while, who needs his head for it. */
  lend(on) { if (this.active === 'first') { headless(link.rider, !on); link.rider.root.visible = true; } }

  /** What the chase camera should aim for while another view is up. */
  hint(hints, player) {
    if (this.mode === 'chase') return; const first = this.mode === 'first', level = LEVEL[player.sportId] ?? 0.05;
    if (first && player.sportId === 'walk' && !this.carried && player.onGround && player.stun <= 0 && player.vel.lengthSq() < 0.5) { const r = wrap(this.chase.yaw - player.yaw), over = Math.abs(r) - TURN; if (over > 0) player.yaw += Math.sign(r) * over; } // standing: the feet follow once the neck and shoulders have turned as far as they like
    if (hints.autoYaw == null) { if (this.fresh && first) this.chase.pitch = Math.max(this.chase.pitch, level); return; }
    hints.autoRate = first ? 7 : 4;
    if (first) { const v = player.vel; hints.autoPitch = clamp(level - (v.y / Math.max(Math.hypot(v.x, v.z), 10)) * 0.75, -0.4, 1); }
    if (this.fresh) { this.chase.yaw = hints.autoYaw; if (first) this.chase.pitch = hints.autoPitch; }
  }

  /** After the chase camera. Lifts, trains, seats and crashes have views of their own. */
  update(dt, player, world) {
    this.carried = !!world.riding; const vis = player.vis || {}, rider = link.rider, mode = world.riding || vis.crash || vis.pose === 'tumble' || !rider ? 'chase' : this.mode, c = this.camera, chase = this.chase, first = mode === 'first';
    if (this.active !== mode) { this.fresh = true; if (rider) { headless(rider, first); rider.gaze = null; } if (this.active === 'first') { c.near = this.near; c.userData.near = 0; c.updateProjectionMatrix(); } this.active = mode; }
    if (mode === 'chase') { this.fresh = false; return; }
    if (first) this._first(dt, player, rider, chase, c); else this._second(player, world, chase, c);
    rider.root.visible = !(first && calm?.matches && !player.onGround && Math.abs(player.flipA || 0) + Math.abs(player.spinA || 0) > 0.3); c.updateMatrixWorld(); this.fresh = false;
  }

  _first(dt, player, rider, chase, c) {
    const jet = player.sportId === 'superman' || player.sportId === 'supersonic', cut = this.fresh, k = (r) => (cut ? 1 : damp(r, dt)), still = calm?.matches, onto = (key, to, r) => { this[key] = still ? 0 : wrap(this[key] + wrap(to - this[key]) * k(r)); };
    const air = !player.onGround; onto('spin', air && !jet ? player.spinA || 0 : 0, air ? 40 : 7); onto('flip', air && player.flipT < 1 ? player.flipA || 0 : 0, air ? 40 : 7); onto('roll', jet || player.sportId === 'wingsuit' ? player.rollA || 0 : 0, 40);
    // which way the head points: the look, a little of the horizon's roll, then whatever the whole body is doing
    const yaw = chase.yaw + this.spin, turned = player.yaw + this.spin, low = 1.4 - 0.8 * THREE.MathUtils.smoothstep(Math.abs(wrap(yaw - turned)), 1.3, 2.1), pitch = clamp(chase.pitch - (chase.sinceLook > 9 && player.sportId === 'walk' ? 0.12 : 0), -1.4, low), cp = Math.cos(pitch); // nobody can look straight down his own back
    _f.set(Math.sin(yaw) * cp, -Math.sin(pitch), Math.cos(yaw) * cp);
    c.up.copy(UP); c.position.set(0, 0, 0); c.lookAt(_f); if (!still) c.rotateZ(-chase.roll.x * 1.7);
    if (this.flip) c.quaternion.premultiply(_q.setFromAxisAngle(_a.set(Math.cos(turned), 0, -Math.sin(turned)), this.flip));
    if (this.roll) c.quaternion.premultiply(_q.setFromAxisAngle(_f, this.roll));
    // the skull turns on the neck, and the eyes sit in front of it: looking down carries them out over the chest
    rider.gaze = yaw; const root = rider.root, turn = _r.copy(root.quaternion).invert(); rider.bones.Head.getWorldPosition(_p).sub(root.position).applyQuaternion(turn); if (cut) this.eye.copy(_p); else this.eye.lerp(_p, k(28));
    _f.set(0, 0, -1).applyQuaternion(c.quaternion); _u.set(0, 1, 0).applyQuaternion(c.quaternion); rider.bones.Spine2.getWorldQuaternion(_q); const down = clamp(-_a.copy(_f).applyQuaternion(turn).y, 0, 1), eye = _p.copy(this.eye).applyQuaternion(root.quaternion).add(root.position);
    // in the chest's own frame the eyes go out over it, or back over the shoulder blades when looking behind, but hardly to the side and never down into the collar
    _d.copy(_f).multiplyScalar(0.1).addScaledVector(_u, 0.085 + 0.16 * down * down * (3 - 2 * down)).applyQuaternion(_s.copy(_q).invert()); const back = clamp(-_d.z * 8, 0, 1); _d.set(_d.x * 0.35, Math.max(_d.y, 0.05 + 0.06 * back), _d.z - 0.07 * back); eye.add(_d.applyQuaternion(_q)).addScaledVector(_f, player.vis.pose === 'wing' ? -(BEHIND[player.sportId] || 0) : 0); const near = this._clear(rider, eye);
    const p = c.position.copy(eye); p.y = Math.max(p.y, this.terrain.height(p.x, p.z) + 0.3);
    c.near = c.userData.near = near; c.fov = clamp(80 + (chase.fov.x - 62) * 0.6, 76, 92) + (WIDE[player.sportId] ?? 0); c.updateProjectionMatrix();
  }

  /** Slide the eye off the rider's own shoulders, back and arms, as far as they are in the picture. Returns how near the picture has to begin to show what is left without cutting it. */
  _clear(rider, eye) {
    let near = 0.16;
    for (let pass = 0; pass < 4; pass++) for (const [from, to, thick] of SOLID) {
      _a.setFromMatrixPosition(rider.bones[from].matrixWorld); _b.setFromMatrixPosition(rider.bones[to].matrixWorld).sub(_a); const t = clamp(_d.subVectors(eye, _a).dot(_b) / Math.max(_b.lengthSq(), 1e-6), 0, 1);
      _n.copy(eye).sub(_a).addScaledVector(_b, -t); const d = _n.length(); if (d < 1e-3) continue; _n.divideScalar(d); const seen = THREE.MathUtils.smoothstep(-_n.dot(_f), -0.2, 0.6), need = thick + 0.02 + CLEAR * seen;
      if (pass === 3) near = Math.min(near, 0.16 - (0.16 - clamp((d - thick) * 0.36, 0.03, 0.16)) * Math.min(1, seen * 3)); else if (d < need) eye.addScaledVector(_n, need - d);
    }
    return near;
  }

  _second(player, world, chase, c) {
    const v = chase.vel, hs = Math.hypot(v.x, v.z), prone = player.vis.anchor === 'hips', focus = _p.copy(chase.target); focus.y += prone ? 0.15 : 1.05;
    _f.set(Math.sin(chase.yaw), clamp(v.y / Math.max(hs, 6), -0.9, 0.4) * 0.85 - 0.02, Math.cos(chase.yaw)).normalize();
    const dist = clamp(chase.dist.x * 0.85, 3.2, 9), reach = Math.max(1.3, dist * chase._probe(focus, _f, dist, world)), p = c.position.copy(focus).addScaledVector(_f, reach);
    p.y = Math.max(p.y, this.terrain.height(p.x, p.z) + 0.55, this.terrain.height(p.x + v.x * 0.1, p.z + v.z * 0.1) + 0.5);
    c.up.copy(UP); focus.y += prone ? 0 : 0.35; c.lookAt(focus); c.fov = clamp(chase.fov.x - 6, 40, 74); c.updateProjectionMatrix();
  }
}
