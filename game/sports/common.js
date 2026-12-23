import * as THREE from 'three';

export const G = 9.81;
export const UP = new THREE.Vector3(0, 1, 0);
const _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _q = new THREE.Quaternion();

/** Unit forward vector for a heading (0 = +Z / south, increasing towards +X / east). */
export const fwd = (yaw, out = new THREE.Vector3()) => out.set(Math.sin(yaw), 0, Math.cos(yaw));
/** The rider's right-hand side for a heading. */
export const right = (yaw, out = new THREE.Vector3()) => out.set(-Math.cos(yaw), 0, Math.sin(yaw));
export const lerpAngle = (a, b, t) => a + (((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * t;
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const clamp = THREE.MathUtils.clamp;

/** Ground under a point: terrain, or a roof the point is above. Also pushes the point out of walls. */
export function groundAt(world, pos, radius = 0.4) {
  const t = world.terrain.height(pos.x, pos.z);
  world.buildings.hit = false;
  const roof = world.buildings.collide(pos, radius);
  if (roof > t) { world.groundNormal.set(0, 1, 0); world.onRoof = true; return roof; }
  world.onRoof = false; world.terrain.normal(pos.x, pos.z, world.groundNormal);
  return world.terrain.height(pos.x, pos.z);
}

/** Orientation with the rider's up along `up` and facing along `yaw` as closely as possible. */
export function frameQuat(out, yaw, up = UP, roll = 0, pitch = 0) {
  _y.copy(up).normalize(); fwd(yaw, _z); _z.addScaledVector(_y, -_z.dot(_y)).normalize(); _x.crossVectors(_y, _z);
  out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  if (pitch) out.multiply(_q.setFromAxisAngle(_n.set(1, 0, 0), pitch));
  if (roll) out.multiply(_q.setFromAxisAngle(_n.set(0, 0, 1), roll));
  return out;
}

/** Orientation from explicit body axes: `up` is the rider's head-ward axis (Y), `front` their chest-ward axis (Z). */
export function axesQuat(out, up, front) {
  _y.copy(up).normalize(); _z.copy(front).addScaledVector(_y, -front.dot(_y)).normalize(); _x.crossVectors(_y, _z);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

/** Keep the player inside the playable area. Returns true while pushing back. */
export function keepInside(world, p) {
  const s = world.terrain.size, m = 60; let hit = false;
  for (const a of ['x', 'z']) {
    if (p.pos[a] < m) { p.pos[a] = m; if (p.vel[a] < 0) p.vel[a] *= -0.3; hit = true; }
    if (p.pos[a] > s - m) { p.pos[a] = s - m; if (p.vel[a] > 0) p.vel[a] *= -0.3; hit = true; }
  }
  if (p.pos.y > 6500) { p.pos.y = 6500; if (p.vel.y > 0) p.vel.y = 0; }
  return hit;
}

/** Walking / running, shared by every sport when the rider is simply on foot. */
export function walkStep(p, inp, dt, world, opts = {}) {
  const cy = world.camYaw, f = fwd(cy), r = right(cy);
  const wish = f.multiplyScalar(inp.moveY).addScaledVector(r, inp.moveX); const wl = wish.length(); if (wl > 1) wish.multiplyScalar(1 / wl);
  const top = (inp.boost ? 8.5 : 3.4) * (opts.speed ?? 1);
  if (p.onGround) {
    const n = world.groundNormal, k = damp(12, dt);
    p.vel.x += (wish.x * top - p.vel.x) * k; p.vel.z += (wish.z * top - p.vel.z) * k; p.vel.y = 0;
    if (n.y < 0.62) { p.vel.x += n.x * 14 * dt; p.vel.z += n.z * 14 * dt; } // too steep to stand: slide
    if (inp.pressed.has('jump') && !opts.noJump) { p.vel.y = 5.4; p.onGround = false; }
  } else {
    p.vel.y -= G * dt; p.vel.x += wish.x * 4 * dt; p.vel.z += wish.z * 4 * dt;
  }
  const before = p.pos.y;
  p.pos.addScaledVector(p.vel, dt);
  const g = groundAt(world, p.pos, 0.35);
  if (p.pos.y <= g || (p.onGround && p.pos.y - g < 0.55)) {
    if (!p.onGround && p.vel.y < -9) world.events.emit('land', { impact: -p.vel.y });
    p.pos.y = g; p.vel.y = 0; p.onGround = true;
  } else p.onGround = false;
  const hs = Math.hypot(p.vel.x, p.vel.z);
  if (hs > 0.4) p.yaw = lerpAngle(p.yaw, Math.atan2(p.vel.x, p.vel.z), damp(10, dt));
  frameQuat(p.quat, p.yaw);
  const run = clamp((hs - 3) / 4, 0, 1), walk = clamp(hs / 2.2, 0, 1) * (1 - run);
  p.vis.pose = p.onGround ? null : 'fall'; p.vis.anchor = 'feet'; p.vis.params = {};
  p.vis.anim = { idle: 1 - walk - run, walk, run }; p.vis.animSpeed = run > 0.5 ? clamp(hs / 6.2, 0.8, 1.5) : clamp(hs / 1.7, 0.7, 1.6);
  return hs;
}
