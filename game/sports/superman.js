// Free flight: point the camera, hold W, and go. Shift is very fast, and eases off by itself as the ground comes up.
import * as THREE from 'three';
import { fwd, right, damp, clamp, wrap, groundUnder, normalOf, frameQuat, axesQuat, lerpAngle, resetVis, deflect } from './common.js';

const CRUISE = 58, FAST = 230, TURN = Math.PI * 2;
const wish = new THREE.Vector3(), tmp = new THREE.Vector3(), front = new THREE.Vector3(), q2 = new THREE.Quaternion(), r = new THREE.Vector3();
const g = { h: 0, d: 0, sx: 0, sz: 0, roof: false }, hit = { nx: 0, nz: 0, kind: null };

export const superman = {
  id: 'superman', name: 'Fly', key: '5',
  hint: 'W fly where you look · A/D strafe · Space up · C down · Shift boost · Q/E barrel roll',
  camera: { dist: 7.5, height: 0.8, fov: 66, fovKick: 0.1 },
  enter(p, world) { p.sportId = 'superman'; p.vis.gear = 'cape'; p.stun = p.prone = p.bank = p.rush = p.scrapeT = p.air = p.rollA = p.rollTo = p.rollV = 0; world.carve = 0; },
  update(p, inp, dt, world) {
    resetVis(p, dt); const { pos, vel } = p, x0 = pos.x, z0 = pos.z, y0 = pos.y;
    const cy = world.camYaw, cp = Math.cos(world.camPitch); // the camera looks down when it sits above the rider
    right(cy, r); wish.set(Math.sin(cy) * cp, -Math.sin(world.camPitch), Math.cos(cy) * cp).multiplyScalar(inp.moveY).addScaledVector(r, inp.moveX * 0.7); wish.y += (inp.jump ? 1 : 0) - (inp.sink ? 1 : 0);
    const wl = wish.length(); if (wl > 1) wish.multiplyScalar(1 / wl);
    const was = p.rush > 0.05; p.rush = clamp(p.rush + (inp.boost && wl > 0.05 ? dt / 0.6 : -dt / 0.8), 0, 1); if (p.rush > 0.05 !== was) world.events.emit('boost', { on: !was });
    let top = CRUISE + (FAST - CRUISE) * p.rush * p.rush * (3 - 2 * p.rush);
    if (vel.lengthSq() > CRUISE * CRUISE) for (let t = 0.15; t <= 1.5; t += 0.15) if (pos.y + vel.y * t < world.terrain.height(pos.x + vel.x * t, pos.z + vel.z * t) + 1) { top = Math.min(top, CRUISE * 0.7 + (FAST - CRUISE * 0.7) * (t / 1.5)); break; }
    if (p.onGround && wl < 0.05) vel.multiplyScalar(1 - damp(10, dt));
    else {
      const k = damp(wl > 0.05 ? (vel.lengthSq() > top * top ? 3.5 : 1.9) : 2.4, dt);
      vel.x += (wish.x * top - vel.x) * k; vel.y += (wish.y * top - vel.y) * k; vel.z += (wish.z * top - vel.z) * k;
    }
    // barrel roll: a tap is one full turn with a sidestep, a held key keeps going
    const turn = (inp.pressed.has('action') ? 1 : 0) - (inp.pressed.has('brake') ? 1 : 0), held = (inp.action ? 1 : 0) - (inp.brake ? 1 : 0);
    if (p.onGround) p.rollA = p.rollTo = p.rollV = 0;
    else if (p.prone > 0.5 && (turn && Math.abs(p.rollTo - p.rollA) < 2.5 || held && held * (p.rollTo - p.rollA) > 0.01 && Math.abs(p.rollTo - p.rollA) < 2)) { if (turn) world.events.emit('roll', { side: turn }); p.rollTo += TURN * (turn || held); }
    if (p.rollTo !== p.rollA) {
      const left = p.rollTo - p.rollA; p.rollV += (Math.sign(left) * Math.min(Math.abs(left) * 6, 11) - p.rollV) * damp(14, dt); p.rollA += p.rollV * dt; vel.addScaledVector(r, p.rollV * 1.8 * dt);
      if (Math.abs(p.rollTo - p.rollA) < 0.004) p.rollA = p.rollTo = p.rollV = 0;
    }
    pos.addScaledVector(vel, dt); p.scrapeT -= dt;
    if (world.collision.move(x0, z0, pos, 0.5, hit)) deflect(vel, hit, 1);
    groundUnder(world, pos.x, pos.z, y0 + 0.6, g); normalOf(g, p.normal);
    if (pos.y <= g.d) {
      const into = -vel.dot(p.normal); pos.y = g.d; p.onGround = true; if (into > 0) vel.addScaledVector(p.normal, into);
      if (vel.length() + into > 40 && p.scrapeT <= 0) { p.scrapeT = 0.5; world.events.emit('land', { impact: clamp(into * 0.5, 2, 12) }); }
      vel.multiplyScalar(1 - damp(wl > 0.05 ? 1.5 : 6, dt));
    } else p.onGround = false;
    const speed = vel.length(), hs = Math.hypot(vel.x, vel.z), before = p.yaw; p.air = p.onGround ? 0 : p.air + dt;
    p.yaw = lerpAngle(p.yaw, hs > 3 ? Math.atan2(vel.x, vel.z) : cy, damp(6, dt));
    p.bank += (clamp((-wrap(p.yaw - before) / Math.max(dt, 1e-3)) * Math.min(1, speed / 30) * 0.5, -1, 1) - p.bank) * damp(4, dt);
    p.prone += ((p.onGround ? 0 : clamp((speed - 5) / 18, 0, 1)) - p.prone) * damp(5, dt);
    frameQuat(p.quat, p.yaw);
    if (p.prone > 0.01 && speed > 0.5) {
      tmp.copy(vel).multiplyScalar(1 / speed); front.set(0, -1, 0).addScaledVector(right(p.yaw, r), -p.bank); if (Math.abs(tmp.y) > 0.97) front.addScaledVector(fwd(p.yaw, r), Math.sign(tmp.y));
      axesQuat(q2, tmp, front); p.quat.slerp(q2, p.prone); if (p.rollA) p.quat.premultiply(q2.setFromAxisAngle(tmp, p.rollA));
    }
    world.agl = pos.y - g.d;
    const v = p.vis, a = (p.gait ||= { idle: 1, walk: 0, run: 0 }), run = clamp((hs - 3) / 4, 0, 1), move = p.onGround && speed > 0.6;
    v.anchor = 'hips'; v.gear = 'cape'; v.boost = p.rush; v.airTime = p.air; v.edge = p.bank; v.load = p.onGround ? 0.5 : 0;
    if (p.onGround) { v.pose = null; a.idle = move ? 0 : 1; a.walk = move ? 1 - run : 0; a.run = move ? run : 0; v.anim = a; v.animSpeed = 1; } else { v.pose = p.prone > 0.5 ? 'superman' : 'hover'; v.anim = null; }
  },
  stat(p, world) { return p.onGround ? 'hold Space to take off' : `${Math.round(world.agl)} m above ground`; },
};
