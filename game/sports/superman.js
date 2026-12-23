// Free flight: point the camera, hold W, and go. Shift is very fast.
import * as THREE from 'three';
import { UP, fwd, right, damp, clamp, groundAt, frameQuat, axesQuat, lerpAngle } from './common.js';

const wish = new THREE.Vector3(), tmp = new THREE.Vector3(), front = new THREE.Vector3(), q2 = new THREE.Quaternion(), r = new THREE.Vector3();

export const superman = {
  id: 'superman', name: 'Fly', key: '5',
  hint: 'W fly where you look · A/D strafe · Space up · C down · Shift boost',
  camera: { dist: 7.5, height: 0.8, fov: 66, fovKick: 0.1 },
  enter(p) { p.vis.gear = 'cape'; p.prone = 0; p.bank = 0; },
  update(p, inp, dt, world) {
    const cy = world.camYaw, cpitch = world.camPitch;
    // camera forward, including pitch (the camera looks down when it sits above the rider)
    const cp = Math.cos(cpitch); tmp.set(Math.sin(cy) * cp, -Math.sin(cpitch), Math.cos(cy) * cp);
    right(cy, r);
    wish.copy(tmp).multiplyScalar(inp.moveY).addScaledVector(r, inp.moveX * 0.7); wish.y += (inp.jump ? 1 : 0) - (inp.sink ? 1 : 0);
    const wl = wish.length(); if (wl > 1) wish.multiplyScalar(1 / wl);
    const top = inp.boost ? 230 : 58;
    const g0 = world.terrain.height(p.pos.x, p.pos.z), agl = p.pos.y - g0;
    if (p.onGround && wl < 0.05) { p.vel.multiplyScalar(1 - damp(10, dt)); }
    else {
      const k = damp(wl > 0.05 ? (inp.boost ? 1.1 : 1.8) : 2.4, dt);
      p.vel.x += (wish.x * top - p.vel.x) * k; p.vel.y += (wish.y * top - p.vel.y) * k; p.vel.z += (wish.z * top - p.vel.z) * k;
    }
    p.pos.addScaledVector(p.vel, dt);
    const g = groundAt(world, p.pos, 0.5);
    if (p.pos.y <= g) { p.pos.y = g; if (p.vel.y < 0) p.vel.y = 0; p.onGround = true; if (p.vel.length() > 40) world.events.emit('land', { impact: 12 }); p.vel.multiplyScalar(1 - damp(6, dt)); }
    else p.onGround = false;
    const speed = p.vel.length(), hs = Math.hypot(p.vel.x, p.vel.z);
    const prevYaw = p.yaw;
    p.yaw = lerpAngle(p.yaw, hs > 3 ? Math.atan2(p.vel.x, p.vel.z) : cy, damp(6, dt));
    const yawRate = ((p.yaw - prevYaw + Math.PI * 3) % (Math.PI * 2) - Math.PI) / Math.max(dt, 1e-3);
    p.bank += (clamp(yawRate * Math.min(1, speed / 30) * 0.5, -1, 1) - p.bank) * damp(4, dt);
    p.prone += ((p.onGround ? 0 : clamp((speed - 5) / 18, 0, 1)) - p.prone) * damp(5, dt);
    frameQuat(p.quat, p.yaw, UP, 0, 0);
    if (p.prone > 0.01 && speed > 0.5) {
      tmp.copy(p.vel).normalize(); front.set(0, -1, 0).addScaledVector(right(p.yaw, r), p.bank);
      axesQuat(q2, tmp, front); p.quat.slerp(q2, p.prone);
    }
    world.agl = agl;
    if (p.onGround && speed > 0.6) { p.vis.pose = null; const run = clamp((hs - 3) / 4, 0, 1); p.vis.anim = { idle: 0, walk: 1 - run, run }; p.vis.animSpeed = 1; }
    else if (p.onGround) { p.vis.pose = null; p.vis.anim = { idle: 1 }; p.vis.animSpeed = 1; }
    else { p.vis.pose = p.prone > 0.5 ? 'superman' : 'hover'; p.vis.anchor = 'hips'; p.vis.anim = null; }
    p.vis.params = {}; p.vis.gear = 'cape';
  },
  stat(p, world) { return p.onGround ? 'hold Space to take off' : `${Math.round(world.agl)} m above ground`; },
};
