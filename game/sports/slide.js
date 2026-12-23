// Skiing and snowboarding share one edge-based model: gravity along the slope, strong sideways grip from the
// edges (which is what lets you carve), low friction on snow, and free rotation in the air for tricks.
import * as THREE from 'three';
import { G, UP, fwd, damp, clamp, groundAt, frameQuat, lerpAngle } from './common.js';

const f = new THREE.Vector3(), s = new THREE.Vector3(), n = new THREE.Vector3(), gT = new THREE.Vector3(), v0 = new THREE.Vector3(), tmp = new THREE.Vector3();

function makeSlide(cfg) {
  return {
    ...cfg,
    enter(p, world) {
      p.vis.gear = cfg.gear; p.air = 0; p.spin = 0; p.flip = 0; p.stun = 0; p.lean = 0; p.crouch = 0.3; p.charge = 0;
      const sp = Math.hypot(p.vel.x, p.vel.z); if (sp > 1) p.yaw = Math.atan2(p.vel.x, p.vel.z);
    },
    update(p, inp, dt, world) {
      const t = world.terrain; let carve = 0;
      const speed = p.vel.length();
      if (p.stun > 0) { p.stun -= dt; inp = { ...inp, moveX: 0, moveY: 0, jump: false, boost: false, brake: true, pressed: new Set(), released: new Set() }; }
      if (p.onGround) {
        n.copy(world.groundNormal);
        const turnRate = THREE.MathUtils.lerp(cfg.turnSlow, cfg.turnFast, clamp(speed / 28, 0, 1));
        p.yaw -= inp.moveX * turnRate * dt;
        gT.set(0, -G, 0).addScaledVector(n, G * n.y);
        // standing still across the slope: let the tips drift into the fall line so you always get going
        if (speed < 4 && Math.abs(inp.moveX) < 0.1 && gT.lengthSq() > 0.5 && p.stun <= 0 && !(inp.moveY < 0)) p.yaw = lerpAngle(p.yaw, Math.atan2(gT.x, gT.z), damp(1.6 * (1 - speed / 4), dt));
        fwd(p.yaw, f); f.addScaledVector(n, -f.dot(n)).normalize(); s.crossVectors(n, f);
        let vf = p.vel.dot(f), vs = p.vel.dot(s);
        gT.set(0, -G, 0).addScaledVector(n, G * n.y);
        const snow = world.onRoof ? 0.6 : t.snowAt(p.pos.x, p.pos.z, p.pos.y);
        const mu = THREE.MathUtils.lerp(cfg.muGrass, cfg.muSnow, snow);
        const tuck = inp.boost;
        let aF = gT.dot(f);
        const fr = mu * G * n.y;
        if (Math.abs(vf) < 0.25 && Math.abs(aF) < fr * 1.5 && inp.moveY <= 0) { vf = 0; aF = 0; } else aF -= Math.sign(vf || aF) * fr;
        aF -= (tuck ? 0.0013 : 0.0030) * vf * Math.abs(vf);
        if (inp.moveY > 0 && vf < 9) aF += 4.2;                       // skate / push off on the flat
        const braking = inp.moveY < 0 || inp.brake;
        if (braking) { const dec = Math.min(Math.abs(vf) / dt, 10 + snow * 3); aF -= Math.sign(vf) * dec; carve = Math.min(1, Math.abs(vf) / 10); }
        vf += aF * dt;
        vs += gT.dot(s) * dt * 0.25; const slip = Math.abs(vs); vs *= Math.exp(-cfg.grip * dt);
        carve = Math.max(carve, Math.min(1, slip / 3 + Math.abs(inp.moveX) * speed / 40));
        p.vel.copy(f).multiplyScalar(vf).addScaledVector(s, vs);
        // pop
        if (inp.jump) p.charge = Math.min(1, p.charge + dt * 1.6);
        if (inp.released.has('jump')) { p.vel.addScaledVector(tmp.copy(n).lerp(UP, 0.5).normalize(), 4.5 + p.charge * 5); p.onGround = false; p.charge = 0; world.events.emit('jump', {}); }
        v0.copy(p.pos); p.pos.addScaledVector(p.vel, dt);
        const g = groundAt(world, p.pos, 0.35);
        if (world.buildings.hit && speed > 9) { p.vel.multiplyScalar(0.25); p.stun = 1.3; world.events.emit('crash', { speed }); }
        const ballistic = p.pos.y - 0.5 * G * dt * dt;
        if (p.onGround && g < ballistic - 0.07 - speed * 0.0012) { /* the slope fell away: we are flying */ p.onGround = false; }
        else if (p.onGround) {
          p.pos.y = g; const vn = p.vel.dot(world.groundNormal); p.vel.addScaledVector(world.groundNormal, -vn);
          if (snow > 0.3 && (carve > 0.25 || speed > 14) && Math.random() < dt * 60 * Math.min(1, carve + speed / 60)) {
            world.particles.emit(p.pos, tmp.copy(p.vel).multiplyScalar(0.25).addScaledVector(s, -Math.sign(inp.moveX || vs) * 2.5 * carve).setY(1 + carve * 2), 1.5 + carve * 2, 0.45 + carve * 0.5);
          }
        }
        p.air = 0;
        p.lean += (clamp(-inp.moveX * Math.min(1, speed / 12) * 0.55, -0.6, 0.6) - p.lean) * damp(8, dt);
        p.crouch += (((tuck ? 0.95 : 0.3) + (inp.jump ? 0.45 : 0)) - p.crouch) * damp(9, dt);
        if (p.onGround) { p.spin = 0; p.flip = 0; }
      } else {
        p.air += dt;
        p.vel.y -= G * dt; p.vel.multiplyScalar(1 - 0.0012 * speed * dt);
        const spin = inp.moveX * 4.6 * dt; p.yaw -= spin; p.spin += Math.abs(spin);
        if (p.air > 0.3) { const fl = inp.moveY * 5.2 * dt; p.flip += fl; }
        p.pos.addScaledVector(p.vel, dt);
        const g = groundAt(world, p.pos, 0.35);
        if (p.pos.y <= g) {
          p.pos.y = g; n.copy(world.groundNormal);
          const vn = p.vel.dot(n), impact = -vn; p.vel.addScaledVector(n, -vn);
          const flipErr = Math.abs(((p.flip + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI);
          p.onGround = true;
          if (p.air > 0.25) {
            world.events.emit('land', { impact, air: p.air });
            if (impact > 19 || flipErr > 1.0) { p.stun = 1.6; p.vel.multiplyScalar(0.45); world.events.emit('crash', { speed: impact }); }
            else if (p.air > 0.9 || p.spin > 2.6) world.events.emit('trick', { air: p.air, spin: Math.round(p.spin / Math.PI) * 180, flips: Math.round(Math.abs(p.flip) / (Math.PI * 2)) });
            for (let i = 0; i < Math.min(30, impact * 2); i++) world.particles.emit(p.pos, tmp.set(0, 1.5, 0), 3 + impact * 0.2, 0.7);
          }
          // land along the direction of travel if we came down switch or sideways
          const hs = Math.hypot(p.vel.x, p.vel.z);
          if (hs > 4) { const travel = Math.atan2(p.vel.x, p.vel.z); const d = Math.abs(((p.yaw - travel + Math.PI * 3) % (Math.PI * 2)) - Math.PI); if (d > 0.5) p.yaw = lerpAngle(p.yaw, travel, 0.7); }
          p.flip = 0;
        }
        p.lean *= 1 - damp(3, dt); p.crouch += (0.55 - p.crouch) * damp(6, dt);
      }
      world.carve = carve * (p.onGround ? 1 : 0);
      // --- presentation
      const upDir = p.onGround ? tmp.copy(world.groundNormal).lerp(UP, 0.35).normalize() : UP;
      if (p.stun > 0) {
        frameQuat(p.quat, p.yaw + p.stun * 9, UP, Math.sin(p.stun * 7) * 1.2, p.stun * 6);
        p.vis.pose = 'tumble'; p.vis.anchor = 'hips'; p.vis.params = {};
      } else {
        frameQuat(p.quat, p.yaw + cfg.stanceYaw, upDir, cfg.stanceYaw ? 0 : -p.lean, (cfg.stanceYaw ? -p.lean * 0.8 : 0) + (cfg.stanceYaw ? 0 : -p.flip));
        if (cfg.stanceYaw && p.flip) p.quat.multiply(new THREE.Quaternion().setFromAxisAngle(tmp.set(0, 0, 1), -p.flip));
        p.vis.pose = cfg.pose; p.vis.anchor = 'feet'; p.vis.params = { crouch: p.crouch, lean: p.lean };
      }
      p.vis.anim = null;
    },
    stat(p) { return p.onGround ? '' : `air ${p.air.toFixed(1)} s`; },
  };
}

export const ski = makeSlide({
  id: 'ski', name: 'Ski', key: '2', gear: 'ski', pose: 'ski', stanceYaw: 0,
  hint: 'A/D carve · W push · S brake · Shift tuck · Space (hold, release) jump · A/D/W/S in the air to spin and flip',
  camera: { dist: 6.4, height: 1.5, fov: 62, fovKick: 0.3, follow: 2.6 },
  turnSlow: 2.5, turnFast: 1.15, grip: 9, muSnow: 0.03, muGrass: 0.11,
});
export const board = makeSlide({
  id: 'board', name: 'Snowboard', key: '3', gear: 'board', pose: 'board', stanceYaw: -Math.PI / 2 + 0.25,
  hint: 'A/D carve · W push · S brake · Shift tuck · Space (hold, release) ollie · A/D/W/S in the air to spin and flip',
  camera: { dist: 6.4, height: 1.5, fov: 62, fovKick: 0.3, follow: 2.6 },
  turnSlow: 2.2, turnFast: 1.0, grip: 6.5, muSnow: 0.035, muGrass: 0.12,
});
