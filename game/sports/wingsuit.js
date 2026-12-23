// Wingsuit. You steer the flight path, not the wing: neutral glides at 17 degrees, W dives, S trades speed for height.
// Drag is lowest near the neutral speed (parasitic drag rises with speed, induced drag as you slow down), so holding the
// flare can never out-glide leaving the stick alone, and there is no stall to fall out of. Space or E opens the canopy.
import * as THREE from 'three';
import { G, UP, fwd, right, damp, clamp, groundUnder, normalOf, fallTime, walkStep, axesQuat, frameQuat, resetVis, crash, tumble, strike } from './common.js';

const DEG = Math.PI / 180, NEUTRAL = -17 * DEG, DIVE = -60 * DEG, CLIMB = 30 * DEG, ROLL = 1.15, SKIM = 25, RINGS = [5, 11, 18, SKIM];
const V_NEUTRAL = 45, K0 = 0.00036, KI = 3 * K0 * V_NEUTRAL ** 4, K_DIVE = 0.00085, K_FLARE = 0.0004;
const g = { h: 0, d: 0, sx: 0, sz: 0, roof: false }, hit = { nx: 0, nz: 0, kind: null };
const b = new THREE.Vector3(), u = new THREE.Vector3(), r0 = new THREE.Vector3(), tmp = new THREE.Vector3();

/** Distance to the nearest rock or ground around a flyer, from height samples below and out to the sides; SKIM if none is close. */
function rockDistance(world, pos) {
  const T = world.terrain, { x, y, z } = pos; let best = SKIM;
  T.normal(x, z, tmp, 4); best = Math.min(best, (y - T.height(x, z)) * Math.max(0.15, tmp.y));
  for (let i = 0; i < 8; i++) {
    const dx = Math.sin(i * 0.7854), dz = Math.cos(i * 0.7854); let last = y - T.height(x, z), at = 0;
    for (let j = 0; j < 4 && at < best; j++) { const r = RINGS[j], c = y - T.height(x + dx * r, z + dz * r); if (c < 0) { best = Math.min(best, at + ((r - at) * last) / (last - c)); break; } last = c; at = r; }
  }
  return Math.max(0, best);
}

function skim(p, dt, world) {
  p.proxT -= dt;
  if (p.proxT <= 0) {
    p.proxT += 1 / 30; const d = p.flyTime < 1.5 ? SKIM : rockDistance(world, p.pos), was = p.rockD; p.rockD = d;
    if (d < p.rockMin) p.rockMin = d;
    else if (p.rockMin < 14 && d > p.rockMin + 3) { if (p.callT <= 0) { world.flow.near('rock', p.rockMin); p.callT = 1.5; } p.rockMin = SKIM; } // report each pass at its closest point
    if (d < SKIM && was < SKIM) { const k = 1 - d / SKIM; world.flow.add('skim', 'Skim', (120 * k * k) / 30, (20 * k * k) / 30, true); }
    // seconds to impact on the present course
    p.landIn = 6; for (let t = 0.25; t <= 6; t += 0.25) if (p.pos.y + p.vel.y * t < world.surface.height(p.pos.x + p.vel.x * t, p.pos.z + p.vel.z * t)) { p.landIn = t; break; }
    // suggest the canopy once the ground has been in the way for 0.4 s, and stop once it has been clear for as long; the first seconds off an edge always point at the ground
    p.low = p.flyTime < 5 ? 0 : clamp(p.low + (p.landIn < 4 ? 1 / 30 : p.landIn > 5 ? -1 / 30 : 0), 0, 0.41); if (p.low >= 0.4) p.pull = true; else if (p.low <= 0) p.pull = false;
  }
  p.callT -= dt; p.prox += (clamp(1 - p.rockD / SKIM, 0, 1) - p.prox) * damp(6, dt);
}

function fly(p, inp, dt, world) {
  const { pos, vel } = p, x0 = pos.x, z0 = pos.z, y0 = pos.y;
  p.flyTime += dt; p.air = p.flyTime; const open = clamp(p.flyTime / 1.4, 0, 1);
  let V = Math.max(vel.length(), 0.5), hs = Math.hypot(vel.x, vel.z); if (hs > 1.5) p.yaw = Math.atan2(vel.x, vel.z);
  let path = Math.asin(clamp(vel.y / V, -1, 1));
  p.stick += (inp.moveY - p.stick) * damp(7, dt); p.roll += (inp.moveX * ROLL - p.roll) * damp(4.5, dt);
  const dive = Math.max(0, p.stick), flare = Math.max(0, -p.stick), bank = Math.abs(p.roll) / ROLL, boost = world.flow.boost(inp.boost, 20, dt);

  const settled = Math.min(1, p.flyTime / 5), load = (p.gload < 1 ? Math.max(0.2, p.gload * p.gload) : 1) + 0.4 * bank * bank, // unloading the wing in a dive sheds drag
    drag = (K0 + K_DIVE * dive + K_FLARE * flare) * V * V + ((KI * load) / (V * V)) * (1 - 0.6 * dive + 0.35 * flare) * Math.min(1, (V / 26) ** 4) * (0.35 + 0.65 * settled);
  // the wing can only hold a path its speed supports: slow down and the nose drops to where gravity balances the drag
  const hold = -Math.max(Math.asin(clamp((drag / G) * 1.04, 0, 0.94)), 1.45 * (1 - V / 30)), able = clamp((V - 28) / 12, 0, 1);
  const rest = NEUTRAL + clamp((V - V_NEUTRAL) * 0.025, -0.75, 0.25) - 0.4 * (1 - settled); // hands off, the suit settles at its best speed; fresh off an edge it dives to find it
  let aim = dive ? rest + (DIVE - rest) * dive : rest + (CLIMB - rest) * flare; aim = Math.min(aim, hold + (aim - hold) * able * able * (3 - 2 * able));
  const air = 0.05 * V * V, drop = (-G * Math.cos(path)) / V, pull = clamp((aim - path) * 2.4, drop - Math.min(12, air * 0.4) / V, drop + Math.min(46, air) / V), bend = drop + (pull - drop) * open; path = clamp(path + bend * dt, -1.5, 1.2);
  const turn = (Math.min(1.1, 17 / V) * Math.sin(p.roll)) / Math.sin(ROLL) * open; p.yaw -= turn * dt;
  V = Math.max(2, V + (-G * Math.sin(path) - drag * (0.35 + 0.65 * open) + (boost ? 8 : 0)) * dt);
  hs = V * Math.cos(path); vel.set(Math.sin(p.yaw) * hs, V * Math.sin(path), Math.cos(p.yaw) * hs);
  pos.addScaledVector(vel, dt);
  p.gload = Math.hypot((V * bend) / G + Math.cos(path), (V * turn) / G);

  if (world.collision.move(x0, z0, pos, 0.5, hit) && strike(p, world, hit, V)) return;
  groundUnder(world, pos.x, pos.z, y0 + 0.6, g); normalOf(g, p.normal);
  if (pos.y <= g.d + 0.25) {
    const into = -vel.dot(p.normal); pos.y = g.d + 0.25; const leaving = into <= 0 || p.flyTime < 0.5;
    if (!leaving && into > Math.max(5, V * 0.22)) { if (crash(p, world, g.roof ? 'building' : 'rock', V, p.normal)) return; }
    const scrape = !(p.touch > 0); p.touch = 0.3; if (into > 0) vel.addScaledVector(p.normal, into * 1.15); if (scrape && !leaving) vel.multiplyScalar(0.85); // belly skim
    if (!leaving && V < (p.normal.y > 0.75 ? 24 : 8)) { pos.y = g.d; p.onGround = true; p.mode = 'ground'; vel.multiplyScalar(0.4); vel.y = 0; world.events.emit('land', { impact: Math.max(3, into), air: p.flyTime }); return; }
  }
  skim(p, dt, world); if (p.pull) p.prompt = 'canopy';
  if (p.flyTime > 0.6 && (inp.pressed.has('jump') || inp.pressed.has('action'))) { p.mode = 'chute'; p.flareLeft = 1; world.flow.boost(false, 0, 0); world.events.emit('chute', {}); }

  world.agl = pos.y - g.d; world.glide = hs / Math.max(0.5, -vel.y);
  // the body rides a little nose-up of the path, more so in the flare
  const body = path + 0.1 + 0.3 * flare * able - 0.05 * dive, cp = Math.cos(body), sp = Math.sin(body), sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
  b.set(sy * cp, sp, cy * cp); right(p.yaw, r0); u.set(-sy * sp, cp, -cy * sp).multiplyScalar(Math.cos(p.roll)).addScaledVector(r0, Math.sin(p.roll));
  axesQuat(p.quat, b, tmp.copy(u).negate());
  const v = p.vis; v.pose = 'wing'; v.anchor = 'hips'; v.gear = 'wing'; v.anim = null; p.params.spread = open * (1 - 0.45 * dive);
  v.edge = p.roll / ROLL; v.load = clamp(p.gload / 2, 0, 1.5); v.airTime = p.flyTime; v.predictedAir = p.flyTime + p.landIn; v.tuck = dive; v.brake = flare; v.boost = boost ? 1 : 0; v.prox = p.prox;
}

function canopy(p, inp, dt, world) {
  const { pos, vel } = p, x0 = pos.x, z0 = pos.z, y0 = pos.y;
  p.flyTime += dt; p.yaw -= inp.moveX * 0.95 * dt; p.roll += (inp.moveX * 0.5 - p.roll) * damp(3, dt); p.stick += (inp.moveY - p.stick) * damp(4, dt);
  // the flare is a one-off: it cuts the sink for a second or two, then has to be let up to recover
  const hands = Math.max(0, -p.stick), dive = Math.max(0, p.stick); p.flareLeft = clamp(p.flareLeft + (hands > 0.5 ? -0.45 : 0.3) * dt, 0, 1); const flare = hands * Math.min(1, p.flareLeft * 3);
  const fs = 11 - 5 * hands + 7 * dive, sink = -4.8 + 3.8 * flare - 1.4 * (hands - flare) - 3.5 * dive - 2 * Math.abs(p.roll), k = damp(1.8, dt), hs = Math.hypot(vel.x, vel.z);
  vel.x += (Math.sin(p.yaw) * fs - vel.x) * k; vel.z += (Math.cos(p.yaw) * fs - vel.z) * k; vel.y += (sink - vel.y) * damp(2.4, dt); pos.addScaledVector(vel, dt);
  if (world.collision.move(x0, z0, pos, 0.4, hit)) { if (strike(p, world, hit, vel.length())) return; const out = Math.atan2(vel.x, vel.z); if (hs > 1) p.yaw += Math.atan2(Math.sin(out - p.yaw), Math.cos(out - p.yaw)) * damp(6, dt); }
  groundUnder(world, pos.x, pos.z, y0 + 0.6, g); normalOf(g, p.normal);
  if (pos.y <= g.d) {
    pos.y = g.d; const impact = -vel.dot(p.normal); p.onGround = true; p.mode = 'ground'; p.drawY = NaN;
    if (impact > 14 && crash(p, world, 'landing', impact, p.normal)) return;
    vel.multiplyScalar(0.7); vel.y = 0; world.events.emit('land', { impact: Math.max(1, impact), chute: true, clean: impact < 3.2, air: p.flyTime });
    world.flow.add('land', impact < 3.2 ? 'Soft landing' : 'Canopy landing', impact < 3.2 ? 250 : 100, 8);
  }
  world.agl = pos.y - g.d; frameQuat(p.quat, p.yaw, UP, p.roll * 0.7, -0.25 * hands);
  const v = p.vis; v.pose = 'chute'; v.anchor = 'feet'; v.gear = 'chute'; v.anim = null; p.params.lean = -p.roll; v.edge = clamp(p.roll / 0.5, -1, 1); v.load = 0.5; v.airTime = p.flyTime; v.brake = hands;
}

export const wingsuit = {
  id: 'wingsuit', name: 'Wingsuit', key: '4',
  hint: 'On a cliff: Space to jump · W dive for speed · S swap speed for height · A/D bank · Shift boost · Space or E canopy',
  camera: { dist: 8.5, height: 0.6, fov: 68, fovKick: 0.22, follow: 3.2 },
  enter(p, world) {
    p.sportId = 'wingsuit'; p.vis.gear = 'wing'; p.stun = 0; p.roll = p.stick = p.flyTime = p.prox = p.proxT = p.callT = p.air = p.low = 0; p.pull = false; p.rockD = p.rockMin = SKIM; p.flareLeft = 1; p.landIn = 6; p.gload = 1; world.carve = 0;
    p.mode = !p.onGround && (p.pos.y - world.terrain.height(p.pos.x, p.pos.z) > 6 || fallTime(world, p.pos.x, Math.max(p.pos.y, world.surface.height(p.pos.x, p.pos.z)) + 0.5, p.pos.z, p.vel, p.vel.y, 3) > 1.5) ? 'fly' : 'ground';
    const hs = Math.hypot(p.vel.x, p.vel.z);
    if (p.mode === 'fly' && hs > 3) {
      p.yaw = Math.atan2(p.vel.x, p.vel.z);
      if (p.pos.y - world.terrain.height(p.pos.x, p.pos.z) < 10) { p.vel.y = Math.max(p.vel.y, 0) + 5; p.vel.addScaledVector(fwd(p.yaw, tmp), 5); } // opened right off the lip: leap clear of it
    }
  },
  update(p, inp, dt, world) {
    resetVis(p, dt);
    if (p.stun > 0) {
      if (tumble(p, inp, dt, world)) return;
      const high = p.pos.y - world.terrain.height(p.pos.x, p.pos.z) > 20; p.mode = high ? 'fly' : 'ground'; p.flyTime = 0.4; if (!high) p.vel.multiplyScalar(0.5);
    }
    if (p.mode === 'fly') fly(p, inp, dt, world);
    else if (p.mode === 'chute') canopy(p, inp, dt, world);
    else {
      const jump = p.onGround && inp.pressed.has('jump');
      if (jump) { p.vel.addScaledVector(fwd(p.yaw, tmp), 9); p.vel.y = 4.2; p.onGround = false; p.air = 0; world.events.emit('jump', {}); }
      walkStep(p, inp, dt, world, NO_JUMP); p.vis.gear = 'wing'; p.prompt = null;
      if (!p.onGround && p.vel.y < -2 && p.stun <= 0 && p.pos.y - world.terrain.height(p.pos.x, p.pos.z) > 6) { p.mode = 'fly'; p.flyTime = p.roll = p.stick = p.low = 0; p.pull = false; p.rockD = p.rockMin = SKIM; world.events.emit('exit', {}); }
    }
    if (p.stun > 0) tumble(p, inp, 0, world);
  },
  stat(p, world) {
    if (p.mode === 'fly') return p.prompt === 'canopy' ? `Space: open the canopy · ${Math.round(world.agl)} m` : `glide ${world.glide > 0 && world.glide < 20 ? world.glide.toFixed(1) : '–'} : 1 · ${Math.round(world.agl)} m above ground`;
    return p.mode === 'chute' ? (world.agl < 25 ? 'S to flare for the landing' : 'under canopy') : 'find an edge and jump';
  },
};
const NO_JUMP = { noJump: true };
