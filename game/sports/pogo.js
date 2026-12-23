// The ridiculous pogo stick: it never stops bouncing. Hold Space to load the spring, Shift to overdo it.
import * as THREE from 'three';
import { G, UP, fwd, right, damp, clamp, groundAt, frameQuat, lerpAngle } from './common.js';

const wish = new THREE.Vector3(), n = new THREE.Vector3(), tmp = new THREE.Vector3(), r = new THREE.Vector3();

export const pogo = {
  id: 'pogo', name: 'Pogo', key: '6',
  hint: 'WASD lean · hold Space to wind up a bigger bounce · Shift = absurd bounce · W/S in the air to flip',
  camera: { dist: 7, height: 1.4, fov: 62, fovKick: 0.25 },
  enter(p) { p.vis.gear = 'pogo'; p.charge = 0; p.squash = 0; p.flip = 0; p.air = 0; p.peak = p.pos.y; p.onGround = false; if (p.vel.y === 0) p.vel.y = 5; },
  update(p, inp, dt, world) {
    const cy = world.camYaw; fwd(cy, wish).multiplyScalar(inp.moveY).addScaledVector(right(cy, r), inp.moveX);
    if (wish.lengthSq() > 1) wish.normalize();
    p.air += dt;
    if (inp.jump) p.charge = Math.min(1, p.charge + dt * 1.1); else p.charge = Math.max(0, p.charge - dt * 2);
    p.vel.y -= G * 1.5 * dt;
    p.vel.x += wish.x * 9 * dt; p.vel.z += wish.z * 9 * dt;
    const hd = Math.exp(-0.5 * dt); p.vel.x *= hd; p.vel.z *= hd;
    p.pos.addScaledVector(p.vel, dt);
    const g = groundAt(world, p.pos, 0.3);
    const high = p.pos.y - g > 4;
    if (high && p.air > 0.35 && inp.moveY !== 0 && p.vel.y > -30) p.flip += inp.moveY * 7 * dt;
    else p.flip = lerpAngle(p.flip, Math.round(p.flip / (Math.PI * 2)) * Math.PI * 2, damp(9, dt));
    p.peak = Math.max(p.peak, p.pos.y);
    if (p.pos.y <= g) {
      p.pos.y = g; n.copy(world.groundNormal);
      const vn = Math.min(0, p.vel.dot(n)); p.vel.addScaledVector(n, -vn);
      p.vel.x *= 0.82; p.vel.z *= 0.82;
      let bounce = Math.max(6.2, -vn * 0.62);
      if (inp.jump) bounce = Math.max(bounce, 10 + p.charge * 17);
      if (inp.boost) bounce = Math.max(bounce * 1.7, 34 + p.charge * 26);
      bounce = Math.min(bounce, 85);
      p.vel.addScaledVector(tmp.copy(n).lerp(UP, 0.65).normalize(), bounce).addScaledVector(wish, 2.5 + bounce * 0.12);
      const flips = Math.round(Math.abs(p.flip) / (Math.PI * 2)), height = p.peak - g;
      if (height > 12 || flips > 0) world.events.emit('trick', { height, flips, air: p.air });
      world.events.emit('bounce', { power: clamp(bounce / 40, 0.2, 1.6) });
      if (world.terrain.snowAt(p.pos.x, p.pos.z, p.pos.y) > 0.3) for (let i = 0; i < 6 + bounce * 0.4; i++) world.particles.emit(p.pos, tmp.set(0, 1.2, 0), 2 + bounce * 0.08, 0.5);
      p.squash = 1; p.charge = 0; p.flip = 0; p.air = 0; p.peak = g;
    }
    p.squash = Math.max(0, p.squash - dt * 5);
    const hs = Math.hypot(p.vel.x, p.vel.z);
    p.yaw = lerpAngle(p.yaw, hs > 1.5 ? Math.atan2(p.vel.x, p.vel.z) : cy, damp(5, dt));
    const lean = clamp(hs / 30, 0, 0.45);
    frameQuat(p.quat, p.yaw, UP, 0, lean - p.flip);
    const crouch = clamp(Math.max(p.squash, p.charge * 0.8) + (p.pos.y - g < 0.6 && p.vel.y < 0 ? 0.5 : 0), 0, 1);
    p.vis.pose = 'pogo'; p.vis.anchor = 'feet'; p.vis.gear = 'pogo'; p.vis.params = { crouch }; p.vis.anim = null; p.vis.sole = 0.42 - crouch * 0.3 + 0.06;
    p.vis.squash = 1 - p.squash * 0.18 + clamp(p.vel.y / 200, -0.05, 0.12);
    world.agl = p.pos.y - g;
  },
  stat(p, world) { return p.charge > 0.05 ? `spring ${Math.round(p.charge * 100)}%` : world.agl > 6 ? `${Math.round(world.agl)} m up` : ''; },
};
