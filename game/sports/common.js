import * as THREE from 'three';

export const G = 9.81;
export const UP = new THREE.Vector3(0, 1, 0);
const _n = new THREE.Vector3(), _m = new THREE.Matrix4(), _x = new THREE.Vector3(), _y = new THREE.Vector3(), _z = new THREE.Vector3(), _q = new THREE.Quaternion();
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _slope = { sx: 0, sz: 0 }, _g = { h: 0, d: 0, sx: 0, sz: 0, roof: false }, _hit = { nx: 0, nz: 0, kind: null };

/** Unit forward vector for a heading (0 = +Z / south, increasing towards +X / east). */
export const fwd = (yaw, out = new THREE.Vector3()) => out.set(Math.sin(yaw), 0, Math.cos(yaw));
/** The rider's right-hand side for a heading. */
export const right = (yaw, out = new THREE.Vector3()) => out.set(-Math.cos(yaw), 0, Math.sin(yaw));
export const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
export const lerpAngle = (a, b, t) => a + wrap(b - a) * t;
export const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
export const clamp = THREE.MathUtils.clamp;

/**
 * What is under a point. `h`, `sx`, `sz` are the smoothed surface the physics rides on; `d` is the height that is drawn.
 * A roof counts when it is not above yMax, and is both at once.
 */
export function groundUnder(world, x, z, yMax, g) {
  world.surface.sample(x, z, g); g.d = world.terrain.height(x, z);
  const r = world.collision.roof(x, z, yMax, _slope);
  g.roof = r > g.d; if (g.roof) { g.h = g.d = r; g.sx = _slope.sx; g.sz = _slope.sz; }
  world.onRoof = g.roof;
  return g;
}
export const normalOf = (g, out) => out.set(-g.sx, 1, -g.sz).normalize();

/** Height to stand at. A point below the terrain (a teleport) lands on whatever is on top there. */
export function groundAt(world, pos) {
  const t = world.terrain.height(pos.x, pos.z);
  return groundUnder(world, pos.x, pos.z, pos.y < t - 5 ? Infinity : pos.y + 0.6, _g).d;
}

/** Seconds until a body thrown from height y (on the physics surface) comes down, up to `max`. `peak` reports its clearance. */
export const peak = { clear: 0 };
export function fallTime(world, x, y, z, vel, vy, max, g = G, lift = 0) {
  let last = lift, q = 0; peak.clear = 0;
  for (let t = 0.05; t < max; t += 0.05) {
    q = y + lift + vy * t - 0.5 * g * t * t - world.surface.height(x + vel.x * t, z + vel.z * t);
    if (q < 0) return t - 0.05 + 0.05 * (last > 0 ? last / (last - q) : 0);
    if (q > peak.clear) peak.clear = q; last = q;
  }
  return max;
}

/** Orientation with the rider's up along `up` and facing along `yaw` as closely as possible. */
export function frameQuat(out, yaw, up = UP, roll = 0, pitch = 0, twist = 0) {
  _y.copy(up).normalize(); fwd(yaw, _z); _z.addScaledVector(_y, -_z.dot(_y)); if (_z.lengthSq() < 1e-6) _z.set(0, 0, 1).addScaledVector(_y, -_y.z); _z.normalize(); _x.crossVectors(_y, _z);
  out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
  if (roll) out.multiply(_q.setFromAxisAngle(_n.set(0, 0, 1), roll));
  if (pitch) out.multiply(_q.setFromAxisAngle(_n.set(1, 0, 0), pitch));
  if (twist) out.multiply(_q.setFromAxisAngle(_n.set(0, 1, 0), twist));
  return out;
}

/** Orientation from explicit body axes: `up` is the rider's head-ward axis (Y), `front` their chest-ward axis (Z). */
export function axesQuat(out, up, front) {
  _y.copy(up).normalize(); _z.copy(front).addScaledVector(_y, -front.dot(_y)); if (_z.lengthSq() < 1e-6) _z.set(_y.y, -_y.x, 0); _z.normalize(); _x.crossVectors(_y, _z);
  return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

/** Keep the player inside the playable area. Returns true while pushing back. */
export function keepInside(world, p) {
  const s = world.terrain.size, m = 60, { pos, vel } = p; let hit = false;
  if (pos.x < m) { pos.x = m; if (vel.x < 0) vel.x *= -0.3; hit = true; } else if (pos.x > s - m) { pos.x = s - m; if (vel.x > 0) vel.x *= -0.3; hit = true; }
  if (pos.z < m) { pos.z = m; if (vel.z < 0) vel.z *= -0.3; hit = true; } else if (pos.z > s - m) { pos.z = s - m; if (vel.z > 0) vel.z *= -0.3; hit = true; }
  if (pos.y > 6500) { pos.y = 6500; if (vel.y > 0) vel.y = 0; }
  return hit;
}

/**
 * Start a step with every presentation field at rest; each sport then sets what applies to it.
 * edge: + leans to the rider's own right. load: 0.5 standing, 1 = 2 g. predictedAir: length of the whole jump.
 * pivot: metres above the feet to rotate about. switch: skis or board pointing backwards (already in player.quat).
 */
export function resetVis(p, dt) {
  const v = p.vis; p.normal ||= new THREE.Vector3(0, 1, 0); p.params ||= { crouch: 0.3, lean: 0, spread: 1 };
  v.pivot = v.edge = v.load = v.slip = v.airTime = v.predictedAir = v.grab = v.brake = v.tuck = v.boost = v.prox = 0;
  v.switch = false; v.crash = null; v.normal = p.normal; v.params = p.params; p.prompt = null;
  if (!(p.stun > 0)) p.crash = null;
  p.grace = Math.max(0, (p.grace || 0) - dt); p.touch = Math.max(0, (p.touch || 0) - dt);
}

/** Knock the player over. `n` (optional) is the direction out of whatever was hit. Returns false during the short grace after a crash. */
export function crash(p, world, kind, speed, n) {
  if (p.grace > 0 || p.stun > 0) return false;
  if (n) { const into = p.vel.dot(n); if (into < 0) p.vel.addScaledVector(n, -1.35 * into); }
  p.vel.multiplyScalar(0.6);
  p.stun = 0.55 + Math.min(0.45, speed / 70); p.crash = { t: 0, speed, kind }; p.charge = 0;
  world.flow.crash(); world.events.emit('crash', { speed, kind });
  return true;
}

/** Tumble and slide while p.stun runs down (a second at most). Jump gets you up sooner. Returns true while still down. */
export function tumble(p, inp, dt, world) {
  const c = p.crash; c.t += dt; p.stun -= dt; if (c.t > 0.35 && inp.pressed.has('jump')) p.stun = 0;
  const x0 = p.pos.x, z0 = p.pos.z, y0 = p.pos.y;
  p.pos.addScaledVector(p.vel, dt); p.pos.y -= 0.5 * G * dt * dt; p.vel.y -= G * dt;
  if (world.collision.move(x0, z0, p.pos, 0.35, _hit)) deflect(p.vel, _hit, 0.7);
  groundUnder(world, p.pos.x, p.pos.z, y0 + 0.6, _g);
  p.onGround = p.pos.y <= _g.d + 0.1;
  if (p.onGround) {
    p.pos.y = _g.d; normalOf(_g, p.normal); const vn = p.vel.dot(p.normal); if (vn < 0) p.vel.addScaledVector(p.normal, vn < -4 ? -1.3 * vn : -vn);
    const v = p.vel.length(); if (v > 0.01) p.vel.multiplyScalar(Math.max(0, v - 5 * dt) / v);
  }
  const hs = Math.hypot(p.vel.x, p.vel.z); if (hs > 1) p.yaw = Math.atan2(p.vel.x, p.vel.z);
  frameQuat(p.quat, p.yaw); // the rider's ragdoll supplies the tumbling
  p.vis.pose = 'tumble'; p.vis.anchor = 'hips'; p.vis.anim = null; p.vis.crash = c; p.vis.slip = p.onGround ? Math.min(1, hs / 12) : 0; p.vis.load = p.onGround ? 0.6 : 0;
  p.params.crouch = 0.8; p.params.lean = 0;
  if (p.stun > 0) return true;
  p.stun = 0; p.crash = null; p.grace = 0.8; p.drawY = NaN;
  return false;
}

/** Remove the part of a velocity that points into an obstacle, keeping `keep` of the rest. */
export function deflect(vel, hit, keep) { const into = vel.x * hit.nx + vel.z * hit.nz; if (into >= 0) return; vel.x = (vel.x - hit.nx * into) * keep; vel.z = (vel.z - hit.nz * into) * keep; }

/**
 * Shared airborne obstacle response: glancing blows slide and cost a little speed, square ones crash. Returns true on a crash.
 * p.touch counts down after contact, so scraping along a wall is only paid for once.
 */
export function strike(p, world, hit, v) {
  const into = -(p.vel.x * hit.nx + p.vel.z * hit.nz), hs = Math.hypot(p.vel.x, p.vel.z), fresh = !(p.touch > 0); p.touch = 0.3;
  if (into <= 0) return false;
  if (v > 10 && into > hs * 0.574 && crash(p, world, hit.kind, v, _n.set(hit.nx, 0, hit.nz))) return true; // 35 degrees
  deflect(p.vel, hit, fresh ? 0.85 : 1);
  return false;
}

/** Walking / running, shared by every sport when the rider is simply on foot. Slopes slow you from 25 degrees and stop you at 52. */
export function walkStep(p, inp, dt, world, opts) {
  const cy = world.camYaw, T = world.terrain, { pos, vel } = p;
  const wish = fwd(cy, _f).multiplyScalar(inp.moveY).addScaledVector(right(cy, _r), inp.moveX); let wl = wish.length(); if (wl > 1) { wish.multiplyScalar(1 / wl); wl = 1; }
  const top = inp.boost ? 8.5 : 3.4, y0 = pos.y, x0 = pos.x, z0 = pos.z;
  if (p.onGround) {
    p.air = 0; p.landIn = 0;
    if (wl > 0.05 && !world.onRoof) {
      const here = T.height(pos.x, pos.z); let k = climb((T.height(pos.x + (wish.x / wl) * 1.5, pos.z + (wish.z / wl) * 1.5) - here) / 1.5);
      if (k <= 0) { // too steep to go straight up: work along the contour instead
        world.surface.sample(pos.x, pos.z, _g); const g = Math.hypot(_g.sx, _g.sz) || 1, up = Math.max(0, (wish.x * _g.sx + wish.z * _g.sz) / g);
        wish.x -= (_g.sx / g) * up; wish.z -= (_g.sz / g) * up; wl = wish.length();
        k = wl > 0.1 ? 0.6 * climb((T.height(pos.x + (wish.x / wl) * 1.5, pos.z + (wish.z / wl) * 1.5) - here) / 1.5) : 0; if (k <= 0) vel.x = vel.z = 0;
      }
      wish.multiplyScalar(k);
    }
    const k = damp(12, dt); vel.x += (wish.x * top - vel.x) * k; vel.z += (wish.z * top - vel.z) * k; vel.y = 0;
    if (inp.pressed.has('jump') && !opts?.noJump) { vel.y = 5.4; p.onGround = false; world.events.emit('jump', {}); }
  } else {
    p.air += dt; vel.x += wish.x * 4 * dt; vel.z += wish.z * 4 * dt; pos.y -= 0.5 * G * dt * dt;
  }
  pos.addScaledVector(vel, dt); if (!p.onGround) vel.y -= G * dt;
  if (world.collision.move(x0, z0, pos, 0.35, _hit)) { if (p.onGround) deflect(vel, _hit, 1); else if (strike(p, world, _hit, vel.length())) return 0; }
  const g = groundUnder(world, pos.x, pos.z, y0 + 0.6, _g), hs = Math.hypot(vel.x, vel.z); normalOf(g, p.normal);
  if (p.onGround) {
    // stepping off an edge: the ground ahead drops away faster than anyone could walk down
    const drop = pos.y - g.d, ex = hs > 0.1 ? vel.x / hs : 0, ez = hs > 0.1 ? vel.z / hs : 0;
    if (drop > hs * dt * 1.6 + 0.02 && (drop > 0.6 || T.height(pos.x, pos.z) - T.height(pos.x + ex * 1.5, pos.z + ez * 1.5) > 2.8)) p.onGround = false;
    else pos.y = g.d;
  } else if (pos.y <= g.d) {
    pos.y = g.d; const vn = vel.dot(p.normal), steep = p.normal.y < 0.55 && !g.roof;
    if (vn < -13 && crash(p, world, 'landing', -vn, p.normal)) return 0;
    if (vn < 0) vel.addScaledVector(p.normal, -vn);
    if (!steep) { if (vn < -4) world.events.emit('land', { impact: -vn, air: p.air }); vel.y = 0; p.onGround = true; }
  }
  if (!p.onGround) {
    p.landT = (p.landT || 0) - dt; if (p.air < 0.02 || p.landT <= 0) { p.landT = 0.1; p.landIn = fallTime(world, pos.x, Math.max(pos.y, g.h) + 0.05, pos.z, vel, vel.y, 12); }
    p.vis.airTime = p.air; p.vis.predictedAir = p.air + p.landIn; if (p.landIn > 1.2) p.prompt = 'wingsuit';
  }
  if (hs > 0.4) p.yaw = lerpAngle(p.yaw, Math.atan2(vel.x, vel.z), damp(10, dt));
  frameQuat(p.quat, p.yaw);
  const run = clamp((hs - 3) / 4, 0, 1), walk = clamp(hs / 2.2, 0, 1) * (1 - run), a = (p.gait ||= { idle: 1, walk: 0, run: 0 });
  a.idle = 1 - walk - run; a.walk = walk; a.run = run;
  p.vis.pose = p.onGround ? null : 'fall'; p.vis.anchor = 'feet'; p.vis.anim = a; p.vis.animSpeed = run > 0.5 ? clamp(hs / 6.2, 0.8, 1.5) : clamp(hs / 1.7, 0.7, 1.6);
  p.vis.load = p.onGround ? 0.5 : 0;
  return hs;
}
/** Share of full speed on a rise of `s` metres per metre: 1 to 25 degrees, 0.4 at 45, 0 from 52. */
function climb(s) { const d = Math.atan(s) * 57.296; return d < 25 ? 1 : d < 45 ? 1 - 0.03 * (d - 25) : d < 52 ? (0.4 * (52 - d)) / 7 : 0; }

/** The wingsuit has a key of its own (F, or B on a gamepad), because Space is held and tapped for jumps and tricks. */
export const opens = (inp) => inp.pressed.has('suit') || inp.pressed.has('sink');
/** Ask for another sport (main.js listens): used to open the wingsuit when the ground falls away. */
export const want = (world, sport) => world.events.emit('want', { sport });
