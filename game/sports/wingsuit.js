// Wingsuit: a small lift/drag model. You control pitch and bank; lift turns you, speed is traded for glide.
// Space (or E) throws the parachute, which you can steer down to a landing.
import * as THREE from 'three';
import { G, UP, fwd, right, damp, clamp, groundAt, walkStep, axesQuat, frameQuat, lerpAngle } from './common.js';

const b = new THREE.Vector3(), u = new THREE.Vector3(), up0 = new THREE.Vector3(), r0 = new THREE.Vector3(), vh = new THREE.Vector3(), l = new THREE.Vector3(), tmp = new THREE.Vector3();

export const wingsuit = {
  id: 'wingsuit', name: 'Wingsuit', key: '4',
  hint: 'On a cliff: Space to jump · W dive · S flare · A/D bank · Space or E parachute',
  camera: { dist: 8.5, height: 0.6, fov: 68, fovKick: 0.22, follow: 3.2 },
  enter(p, world) {
    p.vis.gear = 'wing'; p.pitch = -0.3; p.roll = 0; p.flyTime = 0;
    const agl = p.pos.y - world.terrain.height(p.pos.x, p.pos.z);
    p.mode = !p.onGround && agl > 4 ? 'fly' : 'ground';
    if (p.mode === 'fly' && p.vel.length() > 3) p.yaw = Math.atan2(p.vel.x, p.vel.z);
  },
  update(p, inp, dt, world) {
    if (p.stun > 0) { p.stun -= dt; }
    if (p.mode === 'ground') {
      const wasGround = p.onGround;
      walkStep(p, inp, dt, world, { noJump: true });
      p.vis.gear = 'wing';
      if (p.onGround && inp.pressed.has('jump')) { fwd(p.yaw, tmp); p.vel.addScaledVector(tmp, 9); p.vel.y = 4.2; p.onGround = false; }
      const agl = p.pos.y - world.terrain.height(p.pos.x, p.pos.z);
      if (!p.onGround && agl > 6 && p.vel.y < -2) { p.mode = 'fly'; p.flyTime = 0; p.pitch = -0.5; p.roll = 0; world.events.emit('exit', {}); }
      return;
    }
    if (p.mode === 'chute') {
      p.yaw -= inp.moveX * 0.95 * dt; p.roll += (inp.moveX * 0.5 - p.roll) * damp(3, dt);
      const flare = inp.moveY < 0 ? 1 : 0, dive = inp.moveY > 0 ? 1 : 0;
      fwd(p.yaw, tmp); const fs = 10 - flare * 5 + dive * 6, sink = -4.6 + flare * 2.6 - dive * 3.5 - Math.abs(p.roll) * 2;
      const k = damp(1.6, dt); p.vel.x += (tmp.x * fs - p.vel.x) * k; p.vel.z += (tmp.z * fs - p.vel.z) * k; p.vel.y += (sink - p.vel.y) * damp(2.2, dt);
      p.pos.addScaledVector(p.vel, dt);
      const g = groundAt(world, p.pos, 0.4);
      if (p.pos.y <= g) { p.pos.y = g; p.onGround = true; p.mode = 'ground'; p.vel.multiplyScalar(0.3); p.vel.y = 0; world.events.emit('land', { impact: 3, chute: true }); }
      frameQuat(p.quat, p.yaw, UP, -p.roll * 0.6, 0);
      p.vis.pose = 'chute'; p.vis.anchor = 'feet'; p.vis.gear = 'chute'; p.vis.params = { lean: -p.roll }; p.vis.anim = null;
      return;
    }
    // --- free flight
    p.flyTime += dt;
    const V = Math.max(p.vel.length(), 0.1); vh.copy(p.vel).multiplyScalar(1 / V);
    const hs = Math.hypot(p.vel.x, p.vel.z);
    if (hs > 2) p.yaw = lerpAngle(p.yaw, Math.atan2(p.vel.x, p.vel.z), damp(6, dt));
    const pitchT = inp.moveY > 0 ? -1.0 : inp.moveY < 0 ? 0.22 : -0.24;
    p.pitch += (pitchT - p.pitch) * damp(1.9, dt);
    p.roll += (inp.moveX * 1.05 - p.roll) * damp(3.2, dt);
    const cp = Math.cos(p.pitch), sp = Math.sin(p.pitch), sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
    b.set(sy * cp, sp, cy * cp); up0.set(-sy * sp, cp, -cy * sp); right(p.yaw, r0);
    u.copy(up0).multiplyScalar(Math.cos(p.roll)).addScaledVector(r0, Math.sin(p.roll));
    const alpha = Math.atan2(-vh.dot(u), Math.max(0.05, vh.dot(b)));
    let CL = clamp(0.32 + 3.1 * alpha, -0.5, 1.25); if (alpha > 0.42) CL *= Math.max(0.35, 1 - (alpha - 0.42) * 2.2); // stall
    const inflate = clamp(p.flyTime / 1.6, 0.15, 1);
    CL *= inflate; const CD = 0.055 + 0.40 * CL * CL + (1 - inflate) * 0.05;
    l.copy(u).addScaledVector(vh, -u.dot(vh)).normalize();
    const k = 0.0108 * V * V;
    p.vel.addScaledVector(l, k * CL * dt).addScaledVector(vh, -k * CD * dt); p.vel.y -= G * dt;
    p.pos.addScaledVector(p.vel, dt);
    const g = groundAt(world, p.pos, 0.5);
    if (p.pos.y <= g + 0.3) {
      p.pos.y = g; p.onGround = true; p.mode = 'ground';
      const sp2 = p.vel.length(); world.events.emit(sp2 > 16 ? 'crash' : 'land', { speed: sp2, impact: sp2 * 0.3 });
      p.vel.multiplyScalar(0.1); p.vel.y = 0; return;
    }
    if (p.flyTime > 0.6 && (inp.pressed.has('jump') || inp.pressed.has('action'))) { p.mode = 'chute'; p.vel.multiplyScalar(0.45); world.events.emit('chute', {}); }
    world.agl = p.pos.y - g; world.glide = hs / Math.max(0.5, -p.vel.y);
    axesQuat(p.quat, b, tmp.copy(u).negate());
    p.vis.pose = 'wing'; p.vis.anchor = 'hips'; p.vis.gear = 'wing'; p.vis.params = { spread: inflate * (inp.moveY > 0 ? 0.55 : 1) }; p.vis.anim = null;
  },
  stat(p, world) { return p.mode === 'fly' ? `glide ${world.glide > 0 && world.glide < 20 ? world.glide.toFixed(1) : '–'} : 1 · ${Math.round(world.agl)} m above ground` : p.mode === 'chute' ? 'under canopy' : 'find an edge and jump'; },
};
