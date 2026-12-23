// The ridiculous pogo stick. A timing game: press Space as the tip touches down and every bounce is higher than the last;
// miss and you drop a level. Shift spends Flow on one enormous bounce.
import * as THREE from 'three';
import { G, UP, fwd, right, damp, clamp, groundUnder, normalOf, fallTime, frameQuat, lerpAngle, resetVis, deflect } from './common.js';
import { startAir, airTricks, scoreAir } from './tricks.js';

const GRAV = G * 1.5, BASE = 9, STEP = 1.22, LEVELS = 7, WINDOW = 0.12, CAP = 60;
const wish = new THREE.Vector3(), n = new THREE.Vector3(), r = new THREE.Vector3(), g = { h: 0, d: 0, sx: 0, sz: 0, roof: false }, hit = { nx: 0, nz: 0, kind: null };
const power = (level) => BASE * STEP ** level;

function landing(p, world) { p.landT = 0.1; const c = Math.max(0.02, p.pos.y - g.d); p.landIn = fallTime(world, p.pos.x, g.h, p.pos.z, p.vel, p.vel.y, 12, GRAV, c); }

/** A well-timed press: one level up. It may arrive just after contact, when the spring is already on its way. */
function hitBeat(p, world, error) {
  p.level = Math.min(LEVELS, p.level + 1); p.beat = 'hit'; const perfect = error < 0.05;
  world.flow.add('beat', perfect ? 'Perfect bounce' : 'In time', 15 + p.level * 10 + (perfect ? 20 : 0), perfect ? 8 : 5, true);
  return perfect ? 'perfect' : 'good';
}

export const pogo = {
  id: 'pogo', name: 'Pogo', key: '6',
  hint: 'WASD lean · tap Space as you touch down to bounce higher · Shift spends Flow on a huge bounce · when high, tap W/S to flip, A/D to spin',
  camera: { dist: 7, height: 1.4, fov: 62, fovKick: 0.25 },
  enter(p, world) { p.sportId = 'pogo'; p.vis.gear = 'pogo'; p.stun = p.level = p.squash = p.landFlip = p.landT = p.landIn = 0; p.peakY = p.pos.y; p.pressT = p.sinceHit = 9; p.beat = null; p.big = false; startAir(p); p.onGround = false; if (p.vel.y === 0) p.vel.y = 5; world.carve = 0; },
  update(p, inp, dt, world) {
    resetVis(p, dt); const { pos, vel } = p, x0 = pos.x, z0 = pos.z, y0 = pos.y, cy = world.camYaw;
    fwd(cy, wish).multiplyScalar(inp.moveY).addScaledVector(right(cy, r), inp.moveX); if (wish.lengthSq() > 1) wish.normalize();
    p.air += dt; p.pressT += dt; p.sinceHit += dt; p.landIn -= dt; p.landT -= dt;
    const hd = Math.exp(-0.5 * dt); vel.x = (vel.x + wish.x * 9 * dt) * hd; vel.z = (vel.z + wish.z * 9 * dt) * hd;
    pos.addScaledVector(vel, dt); pos.y -= 0.5 * GRAV * dt * dt; vel.y -= GRAV * dt;
    if (world.collision.move(x0, z0, pos, 0.4, hit)) { deflect(vel, hit, 0.8); vel.x += hit.nx * 2; vel.z += hit.nz * 2; }
    groundUnder(world, pos.x, pos.z, y0 + 0.6, g); normalOf(g, p.normal);
    if (p.landT <= 0) landing(p, world);
    p.peakY = Math.max(p.peakY, pos.y);

    if (inp.pressed.has('jump') && p.beat !== 'hit') {
      if (p.sinceHit <= WINDOW && p.beat === 'late') { // just after contact: top the bounce up
        const was = power(p.level); p.level = p.levelBefore; const timing = hitBeat(p, world, p.sinceHit); vel.y += power(p.level) - was; p.landT = 0; world.events.emit('bounce', { power: clamp(power(p.level) / 40, 0.2, 1.6), timing, level: p.level });
      } else if (p.beat === null && p.landIn < 0.5) { p.pressT = 0; p.beat = 'early'; }
    }
    const roomy = p.peakY - g.d > 5; if (roomy) airTricks(p, inp, dt, 5.6);

    if (pos.y <= g.d) {
      pos.y = g.d; n.copy(p.normal); const vn = Math.min(0, vel.dot(n)); vel.addScaledVector(n, -vn); vel.x *= 0.82; vel.z *= 0.82;
      const inTime = p.beat === 'early' && p.pressT <= WINDOW; let timing = 'miss'; p.levelBefore = p.level;
      if (inTime) timing = hitBeat(p, world, p.pressT); else { p.beat = p.beat === 'early' ? 'hit' : 'late'; p.level = Math.max(0, p.level - 1); } // one press per bounce, so mashing does not pay
      let up = Math.max(power(p.level), Math.min(36, -vn * 0.45)); const big = inp.boost && world.flow.spend(35); if (big) up = Math.min(CAP, Math.max(46, up * 1.8)); if (big !== p.big) { p.big = big; world.events.emit('boost', { on: big }); }
      vel.addScaledVector(r.copy(n).lerp(UP, 0.65).normalize(), up).addScaledVector(wish, 2.5 + up * 0.1);
      const height = p.peakY - g.d, t = scoreAir(p, true, false); if (t && (height > 12 || t.flips || t.spin)) { t.height = height; world.flow.add('trick', t.name, t.points, Math.min(20, t.points / 25)); world.events.emit('trick', t); }
      world.events.emit('bounce', { power: clamp(up / 40, 0.2, 1.6), timing, level: p.level });
      p.yaw += p.spinA; startAir(p); p.squash = 1; p.sinceHit = 0; p.peakY = g.d; pos.y = g.d + 0.001; landing(p, world);
    }
    if (p.beat === 'late' && p.sinceHit > WINDOW) p.beat = null; else if (p.beat === 'hit' && p.sinceHit > WINDOW && p.landIn > 0.5) p.beat = null;

    p.squash = Math.max(0, p.squash - dt * 5);
    const hs = Math.hypot(vel.x, vel.z), flip = p.flipT < 1 ? p.flipA : 0; p.yaw = lerpAngle(p.yaw, hs > 1.5 ? Math.atan2(vel.x, vel.z) : cy, damp(5, dt));
    frameQuat(p.quat, p.yaw, UP, 0, clamp(hs / 30, 0, 0.45) + flip, p.spinA);
    const near = p.landIn < 0.25 && vel.y < 0 ? 0.4 : 0, crouch = clamp(Math.max(p.squash, near), 0, 1), v = p.vis;
    v.pose = 'pogo'; v.anchor = 'feet'; v.gear = 'pogo'; v.anim = null; p.params.crouch = crouch; v.sole = 0.48 - crouch * 0.3; v.boost = p.big ? 1 : 0; v.squash = 1 - p.squash * 0.18 + clamp(vel.y / 200, -0.05, 0.12);
    v.pivot = flip ? 1 : 0; v.load = p.squash * 1.5; v.airTime = p.air; v.predictedAir = p.air + Math.max(0, p.landIn); v.grab = p.grab; world.agl = pos.y - g.d;
  },
  stat(p, world) { return world.agl > 12 ? `${Math.round(world.agl)} m up` : p.level > 0 ? `bounce ×${p.level + 1}` : 'tap Space as you touch down'; },
};
