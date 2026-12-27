// Wingsuit. You steer the flight path, not the wing: neutral glides at 17 degrees, W dives, S lifts. Lifting spends speed on height, the more speed the
// steeper; when it is spent the suit floats on level at FLOAT for as long as S is held. It never sinks while the player asks it to rise, and there is no stall.
// Space or E opens the canopy.
// C goes over: backwards by itself or with S, forwards with W, round the long axis with A or D. A tap is one turn that finishes by itself; held, it turns
// tighter and is let go as the horizon comes back. Let go late it wobbles, held on it goes round again. The wing is folded meanwhile, so it costs height.
import * as THREE from 'three';
import { G, UP, fwd, right, damp, clamp, groundUnder, normalOf, fallTime, walkStep, axesQuat, frameQuat, resetVis, crash, tumble, strike } from './common.js';

const DEG = Math.PI / 180, NEUTRAL = -17 * DEG, DIVE = -60 * DEG, CLIMB = 30 * DEG, ROLL = 1.15, SKIM = 25, FEEL = 45, RINGS = [5, 11, 18, SKIM, FEEL], TAU = Math.PI * 2;
const V_NEUTRAL = 45, K0 = 0.00036, KI = 3 * K0 * V_NEUTRAL ** 4, K_DIVE = 0.00085, K_OVER = 0.006;
const FLOAT = 28, LEVEL = 2 * DEG; // m/s and path once a long pull has used up the speed
const EASE = 0.17, LIGHT = 36, GENTLE = -23 * DEG; // S let go: how fast the nose may come down again (radians a second), the speed the suit finds back by itself, and the steepest it goes to find it
const FLIP = 0.86, ROLLS = 1.2, LATE = 0.24; // turns a second, and how much of a turn too far still counts as letting go late
const g = { h: 0, d: 0, sx: 0, sz: 0, roof: false }, hit = { nx: 0, nz: 0, kind: null };
const b = new THREE.Vector3(), u = new THREE.Vector3(), r0 = new THREE.Vector3(), tmp = new THREE.Vector3(), q = new THREE.Quaternion();

/** Distance to the nearest rock or ground around a flyer, from height samples below and out to the sides; FEEL if none is close. */
function rockDistance(world, pos) {
  const T = world.terrain, { x, y, z } = pos; let best = FEEL;
  T.normal(x, z, tmp, 4); best = Math.min(best, (y - T.height(x, z)) * Math.max(0.15, tmp.y));
  for (let i = 0; i < 8; i++) {
    const dx = Math.sin(i * 0.7854), dz = Math.cos(i * 0.7854); let last = y - T.height(x, z), at = 0;
    for (let j = 0; j < RINGS.length && at < best; j++) { const r = RINGS[j], c = y - T.height(x + dx * r, z + dz * r); if (c < 0) { best = Math.min(best, at + ((r - at) * last) / (last - c)); break; } last = c; at = r; }
  }
  return Math.max(0, best);
}

function skim(p, dt, world) {
  p.proxT -= dt;
  if (p.proxT <= 0) {
    p.proxT += 1 / 30; const all = p.flyTime < 1.5 ? FEEL : rockDistance(world, p.pos), d = Math.min(SKIM, all), was = p.rockD; p.rockD = d; p.felt = 1 - all / FEEL;
    if (d < p.rockMin) p.rockMin = d;
    else if (p.rockMin < 14 && d > p.rockMin + 3) { if (p.callT <= 0) { world.flow.near('rock', p.rockMin); p.callT = 1.5; } p.rockMin = SKIM; } // report each pass at its closest point
    if (d < SKIM && was < SKIM && !p.trick) { const k = 1 - d / SKIM; p.skimmed += world.flow.add('skim', 'Skim', (620 * k ** 1.5) / 30, (20 * k * k) / 30, true); p.skimT = 1.2; p.skimNear = Math.min(p.skimNear, d); }
    // seconds to impact on the present course
    p.landIn = 6; for (let t = 0.25; t <= 6; t += 0.25) if (p.pos.y + p.vel.y * t < world.surface.height(p.pos.x + p.vel.x * t, p.pos.z + p.vel.z * t)) { p.landIn = t; break; }
    // suggest the canopy once the ground has been in the way for 0.4 s, and stop once it has been clear for as long; the first seconds off an edge always point at the ground
    p.low = p.flyTime < 5 ? 0 : clamp(p.low + (p.landIn < 4 ? 1 / 30 : p.landIn > 5 ? -1 / 30 : 0), 0, 0.41); if (p.low >= 0.4) p.pull = true; else if (p.low <= 0) p.pull = false;
  }
  if (p.skimT > 0 && (p.skimT -= dt) <= 0) { if (p.skimmed >= 60) world.events.emit('skimmed', { points: p.skimmed, near: Math.max(1, Math.round(p.skimNear)) }); p.skimmed = 0; p.skimNear = SKIM; } // the rock has been left behind: what it brought
  p.callT -= dt; p.prox += (clamp(1 - p.rockD / SKIM, 0, 1) - p.prox) * damp(6, dt);
  p.feel += (p.felt * clamp((p.vel.length() - 15) / 30, 0, 1) - p.feel) * damp(5, dt);
}

/** Is there air enough below the coming arc for `secs` seconds of falling with the wing folded? */
function room(p, world, secs) {
  for (let t = 0.2; t <= secs; t += 0.2) if (p.pos.y + p.vel.y * t - 3.6 * t * t < world.surface.height(p.pos.x + p.vel.x * t, p.pos.z + p.vel.z * t) + 8) return false;
  return true;
}
/** Everything about a trick at rest. */
function level(p) { p.trick = p.turned = p.turnV = p.turnT = p.wob = p.flipA = p.rollA = p.spinA = 0; p.goal = p.fold = p.flipT = 1; p.settling = p.letGo = p.chuteNext = false; p.stuck = false; p.nearest = SKIM; }

/** Flips and rolls. p.trick is -1 back, 1 front, 2 or -2 a roll to the right or left; p.turned counts turns from the start, or from level once it is caught. */
function goOver(p, inp, dt, world, V) {
  p.wob *= Math.exp(-1.9 * dt);
  if (!p.trick) {
    p.fold += (1 - p.fold) * damp(3, dt); if (!inp.pressed.has('sink') || p.flyTime < 1.5 || V < 22) return;
    const round = Math.abs(inp.moveX) > 0.5 && Math.abs(inp.moveX) > Math.abs(inp.moveY); if (!room(p, world, round ? 2 : 3)) { world.events.emit('low', {}); return; }
    level(p); p.trick = round ? 2 * Math.sign(inp.moveX) : inp.moveY > 0.5 ? 1 : -1; world.events.emit('roll', { side: round ? Math.sign(inp.moveX) : 0.2 }); world.events.emit('buffet', { power: 0.22 });
  }
  const round = Math.abs(p.trick) === 2; p.turnT += dt; if (!inp.sink && !p.letGo) { p.letGo = true; p.stuck = p.goal - p.turned < 0.35; } // let go as the horizon comes back, it stops dead and is worth more
  if (!p.settling) {
    const left = p.goal - p.turned, base = round ? ROLLS : FLIP, short = p.chuteNext || p.landIn < Math.max(0, left) / base + 0.7, out = p.letGo || short; // no time left: tuck tight, get round, come out
    const want = (p.turnT < 0.14 ? 0.2 : out && left < 0.2 ? 0.45 + 0.55 * clamp(left / 0.2, 0, 1) : 1) * base * (short ? 1.7 : p.letGo ? 0.94 : 1.08);
    p.turnV += (want - p.turnV) * damp(11, dt); p.turned += p.turnV * dt; p.nearest = Math.min(p.nearest, p.rockD); p.fold += ((round ? 0.5 : 0.16) - p.fold) * damp(p.turnT < 0.2 ? 1 : 9, dt);
    if (p.turned >= p.goal) {
      const late = p.turned - p.goal > 0.07 && p.letGo && !short;
      if (out || late) caught(p, world, late); else if (p.turned > p.goal + LATE) { if (room(p, world, round ? 2 : 3)) { p.goal++; world.events.emit('roll', { side: round ? Math.sign(p.trick) : 0.2 }); } else caught(p, world, false); }
    }
  } else { // caught: the body swings back to level, further past it the later it was let go
    p.turnV += (-p.turned * 60 - p.turnV * (p.wob > 0.3 ? 5.5 : 12)) * dt; p.turned += p.turnV * dt; p.fold += (1 - p.fold) * damp(p.wob > 0.3 ? 2 : 3.6, dt);
    if (Math.abs(p.turned) < 0.003 && Math.abs(p.turnV) < 0.02) { const { fold, wob } = p; level(p); p.fold = fold; p.wob = wob; return; }
  }
  const a = Math.sign(p.trick) * TAU * p.turned; if (round) p.rollA = a; else { p.flipA = a; p.flipT = 0.5; }
}
function caught(p, world, late) {
  const n = p.goal, round = Math.abs(p.trick) === 2, name = `${['', '', 'Double ', 'Triple '][n] ?? n + 'x '}${round ? 'Barrel roll' : p.trick > 0 ? 'Frontflip' : 'Backflip'}`, close = 1 - p.nearest / SKIM;
  const again = world.flow.times(name), points = Math.round((round ? 150 : 300) * n * (0.75 + 0.25 * n) * (1 + 2.5 * close) * (late ? 0.5 : p.stuck ? 1.25 : 1) / (1 + 0.6 * again)); // beside the rock it is worth over three times as much
  const got = world.flow.add('trick', name, points, Math.min(30, points / 20)); world.events.emit('trick', { got, again, name: late ? `Wobbly ${name.toLowerCase()}` : p.nearest < 15 ? `${name}, ${Math.max(1, Math.round(p.nearest))} m from the rock` : name, points, flips: round ? 0 : n, rolls: round ? n : 0, spin: 0, air: p.turnT, clean: !late });
  p.turned -= n; p.settling = true; p.wob = late ? 1 : 0.12; if (late) world.events.emit('buffet', { power: 0.3 });
}

function fly(p, inp, dt, world) {
  const { pos, vel } = p, x0 = pos.x, z0 = pos.z, y0 = pos.y;
  p.flyTime += dt; p.air = p.flyTime;
  let V = Math.max(vel.length(), 0.5), hs = Math.hypot(vel.x, vel.z); if (hs > 1.5) p.yaw = Math.atan2(vel.x, vel.z);
  let path = Math.asin(clamp(vel.y / V, -1, 1));
  goOver(p, inp, dt, world, V); const busy = p.trick && !p.settling, f = p.fold;
  p.stick += ((busy ? 0 : inp.moveY) - p.stick) * damp(inp.moveY < 0 ? 13 : 7, dt); p.roll += ((busy ? 0 : inp.moveX * ROLL) + p.wob * 1.1 * Math.sin(p.flyTime * 8.5) - p.roll) * damp(Math.abs(inp.moveX) < 0.1 || inp.moveX * p.roll < 0 ? 8.5 : 4.5, dt); // it levels out as soon as the key is let go
  const dive = Math.max(0, p.stick), flare = Math.max(0, -p.stick), bank = Math.abs(p.roll) / ROLL, boost = world.flow.boost(inp.boost, 20, dt), open = clamp((p.flyTime / 1.4) * (1 + 2.4 * flare), 0, 1); // who wants up right after the leap gets the wing at once

  const settled = Math.min(1, p.flyTime / 5), load = (p.gload < 1 ? Math.max(0.2, p.gload * p.gload) : 1) + 0.4 * bank * bank, // unloading the wing in a dive sheds drag
    drag = ((K0 + K_DIVE * dive) * V * V + ((KI * load) / (V * V)) * (1 - 0.6 * dive) * Math.min(1, (V / 26) ** 4) * (0.35 + 0.65 * settled)) * (1 - 0.35 * flare); // a pull turns nearly all of the speed into height
  // the wing can only hold a path its speed supports: slow down and the nose drops to where gravity balances the drag
  const hold = -Math.max(Math.asin(clamp((drag / G) * 1.04, 0, 0.94)), 1.45 * (1 - V / 30)), able = clamp((V - 28) / 12, 0, 1);
  const rest = NEUTRAL + clamp((V - V_NEUTRAL) * 0.025, -0.75, 0.25) - 0.4 * (1 - settled); // hands off, the suit settles at its best speed; fresh off an edge it dives to find it
  if (flare > 0.2) p.own = true; // the player has taken the height into their own hands
  let easy = rest; if (world.glideAt != null && !p.own) easy = Math.min(clamp(world.glideAt, -0.6, NEUTRAL), rest); // on the run the way down is laid for a suit left alone
  let aim = dive ? rest + (DIVE - rest) * dive : easy; aim = Math.min(aim, hold + (aim - hold) * able * able * (3 - 2 * able)); const mild = p.own && !dive; if (mild) aim = Math.max(aim, GENTLE); if (flare) aim += (LEVEL + (CLIMB - LEVEL) * clamp((V - FLOAT) / 22, 0, 1) - aim) * flare;
  const air = 0.05 * V * V, drop = (-G * Math.cos(path)) / V, pull = clamp((aim - path) * (2.4 + 2.4 * flare), Math.max(drop - Math.min(12, air * 0.4) / V, mild ? -EASE : -9), drop + Math.min(46 + 8 * flare, Math.max(air, 24 * flare)) / V), bend = drop + (pull - drop) * open * f + (busy && p.turnT < 0.32 ? Math.sin((Math.PI * p.turnT) / 0.32) * (p.trick === -1 ? 0.95 : 0.5) : 0); path = clamp(path + bend * dt, -1.5, 1.2);
  const turn = (Math.min(1.1, 17 / V) * Math.sin(p.roll)) / Math.sin(ROLL) * open * f; p.yaw -= turn * dt;
  let push = -G * Math.sin(path) - drag * (0.35 + 0.65 * open * f) - K_OVER * V * V * (1 - f) + (boost ? 8 : 0); if (mild && !busy) push = Math.max(push, flare > 0.2 ? (FLOAT - V) * 1.5 * flare : (LIGHT - V) * 0.7);
  V = Math.max(2, V + push * dt); // folded and broadside to the air for half of the turn
  hs = V * Math.cos(path); vel.set(Math.sin(p.yaw) * hs, V * Math.sin(path), Math.cos(p.yaw) * hs);
  pos.addScaledVector(vel, dt); if (p.rollA && busy) pos.addScaledVector(right(p.yaw, r0), Math.sign(p.trick) * p.turnV * 5 * dt); // a barrel roll steps aside
  p.gload = Math.hypot((V * bend) / G + Math.cos(path), (V * turn) / G);

  if (world.collision.move(x0, z0, pos, 0.5, hit) && strike(p, world, hit, V)) return;
  groundUnder(world, pos.x, pos.z, y0 + 0.6, g); normalOf(g, p.normal);
  if (pos.y <= g.d + 0.25) {
    const into = -vel.dot(p.normal); pos.y = g.d + 0.25; const leaving = into <= 0 || p.flyTime < 0.5;
    if (!leaving && (into > Math.max(5, V * 0.22) || (busy && Math.cos(TAU * p.turned) < 0.6))) { if (crash(p, world, g.roof ? 'building' : 'rock', V, p.normal)) return; }
    const scrape = !(p.touch > 0); p.touch = 0.3; if (into > 0) vel.addScaledVector(p.normal, into * 1.15); if (scrape && !leaving) vel.multiplyScalar(0.85); // belly skim
    if (!leaving && V < (p.normal.y > 0.75 ? 24 : 8)) { pos.y = g.d; level(p); p.onGround = true; p.mode = 'ground'; vel.multiplyScalar(0.4); vel.y = 0; world.events.emit('land', { impact: Math.max(3, into), air: p.flyTime }); return; }
  }
  skim(p, dt, world); if (p.pull) p.prompt = 'canopy';
  if (p.flyTime > 0.6 && (inp.pressed.has('jump') || inp.pressed.has('action'))) p.chuteNext = true;
  if (p.chuteNext && (!p.trick || (p.settling && Math.abs(p.turned) < 0.1))) { level(p); p.mode = 'chute'; p.flareLeft = 1; p.chuteT = 0; world.flow.boost(false, 0, 0); world.events.emit('chute', {}); }

  world.agl = pos.y - g.d; world.glide = hs / Math.max(0.5, -vel.y);
  // the body rides a little nose-up of the path, more so in the flare
  const body = path + 0.1 + 0.3 * flare * able - 0.05 * dive, cp = Math.cos(body), sp = Math.sin(body), sy = Math.sin(p.yaw), cy = Math.cos(p.yaw);
  b.set(sy * cp, sp, cy * cp); right(p.yaw, r0); u.set(-sy * sp, cp, -cy * sp).multiplyScalar(Math.cos(p.roll)).addScaledVector(r0, Math.sin(p.roll));
  axesQuat(q, b, tmp.copy(u).negate());
  if (p.flyTime < 1.2) p.quat.slerp(q, damp(5 / (1.2 - p.flyTime), dt)); else p.quat.copy(q); // tips over into the wind instead of snapping flat
  if (p.flipA) p.quat.premultiply(q.setFromAxisAngle(right(p.yaw, r0).negate(), p.flipA)); if (p.rollA) p.quat.premultiply(q.setFromAxisAngle(b, p.rollA));
  const v = p.vis; v.pose = 'wing'; v.anchor = 'hips'; v.gear = 'wing'; v.anim = null; p.params.spread = open * (1 - 0.3 * dive);
  v.edge = p.roll / ROLL; v.load = clamp(p.gload / 2, 0, 1.5); v.airTime = p.flyTime; v.predictedAir = p.flyTime + p.landIn; v.tuck = dive; v.brake = flare; v.boost = boost ? 1 : 0; v.prox = Math.max(p.prox, clamp(p.feel, 0, 1));
  v.trick = busy ? clamp((1 - f) / (Math.abs(p.trick) === 2 ? 0.5 : 0.84), 0, 1) : 0; v.kind = p.trick; v.wob = p.wob;
  // what the camera and the hands feel: a light buffeting from speed and from rock close by, never from pulling up, and the lens comes in lower and wider
  const fast = clamp((V - 40) / 32, 0, 1); p.buffT = (p.buffT || 0) - dt;
  if (p.buffT <= 0) { p.buffT = 0.09; const power = 0.03 * fast + 0.1 * p.feel * p.feel; if (power > 0.02) world.events.emit('buffet', { power }); }
  const cam = wingsuit.camera, over = busy ? 1 : 0; cam.dist = CAM.dist - 1.6 * p.feel - 0.9 * fast + 0.8 * over; cam.height = CAM.height - 0.22 * p.feel + 0.1 * p.feel * Math.sin(p.flyTime * 5.3); cam.fov = CAM.fov + 6 * p.feel + 3 * fast + 2 * over;
}

/** Hands off on the run, the canopy flies itself to the target: straight at it and steeply down while it is high, no faster forward than the height takes, right over it in a turn
    on the spot, and flat for the last metres. Never round it at a distance. Gives the pull on the lines (1 is all a hand can pull), the speed over the ground and the sink. */
function approach(p, to, world, floor) {
  const { pos, yaw } = p, dx = to.x - pos.x, dz = to.z - pos.z, d = Math.hypot(dx, dz), h = Math.max(0, pos.y - world.terrain.height(to.x, to.z)), low = Math.min(h, pos.y - floor), e = Math.atan2(Math.sin(yaw - Math.atan2(dx, dz)), Math.cos(yaw - Math.atan2(dx, dz)));
  const steep = STEEP * clamp((low - LAST) / (HIGH - LAST), 0, 1) ** 2 * (3 - 2 * clamp((low - LAST) / (HIGH - LAST), 0, 1)), left = Math.min(h, LAST) / SINK + clamp(h - LAST, 0, HIGH - LAST) / (SINK + STEEP * 0.5) + Math.max(0, h - HIGH) / (SINK + STEEP); // seconds to the ground at its steepest
  const need = d / Math.max(left, 0.4), far = need > REACH ? REACH / need : 1; // too far for that: it sinks more slowly, down to its best glide
  WAY.turn = clamp(e * 2.4, -1.7, 1.7) * Math.min(1, d / 5); WAY.fs = clamp(need, 3, REACH) * (1 - 0.5 * clamp(Math.abs(e) - 0.5, 0, 1)); WAY.sink = -Math.max(SINK, (SINK + steep) * far); return WAY;
}
const SINK = 4.8, STEEP = 19, REACH = 18, HIGH = 36, LAST = 5, WAY = { turn: 0, fs: 0, sink: 0 }; // m/s down in quiet flight, how much more at its steepest, the most it makes over the ground; above HIGH metres it comes down steeply, and the LAST are flown as a hand would

function canopy(p, inp, dt, world) {
  const { pos, vel } = p, x0 = pos.x, z0 = pos.z, y0 = pos.y;
  p.free = Math.abs(inp.moveX) > 0.1 ? 0 : p.free + dt; const own = !world.landAt || p.free <= 0.4, way = own ? null : approach(p, world.landAt, world, g.d), turn = way ? way.turn : inp.moveX, self = way && !inp.moveY; // S and W stay the player's while it steers itself
  p.flyTime += dt; p.yaw -= turn * 0.95 * dt; p.roll += (clamp(turn, -1.2, 1.2) * 0.5 - p.roll) * damp(3, dt); p.stick += (inp.moveY - p.stick) * damp(4, dt);
  // the flare is a one-off: it cuts the sink for a second or two, then has to be let up to recover
  const hands = Math.max(0, -p.stick), dive = Math.max(0, p.stick); p.flareLeft = clamp(p.flareLeft + (hands > 0.5 ? -0.45 : 0.3) * dt, 0, 1); const flare = hands * Math.min(1, p.flareLeft * 3), hs0 = Math.hypot(vel.x, vel.z); // high up it flies fast and sinks fast, so that nobody hangs there waiting
  const high = clamp(((world.agl || 0) - 18) / 45, 0, 1), fs = self ? way.fs : 11 + 6 * high - 5 * hands + 7 * dive, sink = self ? way.sink : -SINK - 2.4 * high + 3.8 * flare - 1.4 * (hands - flare) - 3.5 * dive - 2 * Math.abs(p.roll), k = damp(hs0 > fs + 4 ? (self ? 1.1 : 0.75) : 1.8, dt), hs = Math.hypot(vel.x, vel.z);
  vel.x += (Math.sin(p.yaw) * fs - vel.x) * k; vel.z += (Math.cos(p.yaw) * fs - vel.z) * k; vel.y += (sink - vel.y) * damp(2.4, dt); pos.addScaledVector(vel, dt);
  if (world.collision.move(x0, z0, pos, 0.4, hit)) { if (strike(p, world, hit, vel.length())) return; const out = Math.atan2(vel.x, vel.z); if (hs > 1) p.yaw += Math.atan2(Math.sin(out - p.yaw), Math.cos(out - p.yaw)) * damp(6, dt); }
  groundUnder(world, pos.x, pos.z, y0 + 0.6, g); normalOf(g, p.normal);
  if (pos.y <= g.d) {
    pos.y = g.d; const impact = -vel.dot(p.normal); p.onGround = true; p.mode = 'ground'; p.drawY = NaN;
    if (impact > 14 && crash(p, world, 'landing', impact, p.normal)) return;
    vel.multiplyScalar(0.7); vel.y = 0; const on = Math.hypot(vel.x, vel.z); if (on > STEPS) vel.multiplyScalar(STEPS / on); p.down = p.walked = 0; /* a step or two, not a slide across the grass */ world.events.emit('land', { impact: Math.max(1, impact), chute: true, clean: impact < 3.2, air: p.flyTime });
    world.flow.add('land', impact < 3.2 ? 'Soft landing' : 'Canopy landing', impact < 3.2 ? 250 : 100, 8);
  }
  world.agl = pos.y - g.d; p.chuteT = (p.chuteT || 0) + dt; // the opening pulls the shoulders up and the legs swing through underneath
  const t = p.chuteT, swing = t < 3.5 ? -0.5 * Math.exp(-1.5 * t) * Math.sin(3.4 * t) : 0; frameQuat(q, p.yaw, UP, p.roll * 0.7, swing - 0.25 * hands); if (t < 0.8) p.quat.slerp(q, damp(4 / (0.8 - t), dt)); else p.quat.copy(q);
  const v = p.vis; v.pose = 'chute'; v.anchor = 'feet'; v.gear = 'chute'; v.anim = null; p.params.lean = -p.roll; v.edge = clamp(p.roll / 0.5, -1, 1); v.load = 0.5; v.airTime = p.flyTime; v.brake = hands;
}

/** Down under the canopy. It falls behind and lies on the grass until the rider walks off (game/fx.js draws that from vis.down and vis.furl), the suit and the harness are off, and the rider has a moment of his own before standing at ease. */
function landed(p, dt) {
  p.down += dt; p.walked += Math.hypot(p.vel.x, p.vel.z) * dt; const v = p.vis; v.gear = null; v.down = p.down; v.furl = clamp((p.walked - 4) / 3, 0, 1);
  if (p.down < GLAD && p.onGround) { v.pose = 'landed'; v.anim = null; v.trick = p.down / GLAD; }
}
const STEPS = 2.2, GLAD = 1.7; // m/s over the grass at the most after touching down, and how long the moment lasts

const CAM = { dist: 7.8, height: 0.6, fov: 68, fovKick: 0.22, follow: 3.8 }; // the camera on a quiet glide; `fly` moves its own copy
export const wingsuit = {
  id: 'wingsuit', name: 'Wingsuit', key: '4',
  hint: 'On a cliff: Space to jump · W dive for speed · S lift · A/D bank · C backflip, with W a front flip, with A or D a barrel roll · Shift boost · Space or E canopy',
  camera: { ...CAM },
  enter(p, world) {
    p.sportId = 'wingsuit'; level(p); p.down = p.vis.down = -1; p.feel = p.felt = p.chuteT = 0; p.vis.gear = 'wing'; p.stun = 0; p.roll = p.stick = p.flyTime = p.prox = p.proxT = p.callT = p.air = p.low = 0; p.pull = p.own = false; p.rockD = p.rockMin = SKIM; p.flareLeft = 1; p.landIn = 6; p.gload = 1; p.skimT = p.skimmed = p.free = 0; p.skimNear = SKIM; world.carve = 0;
    p.mode = !p.onGround && (p.pos.y - world.terrain.height(p.pos.x, p.pos.z) > 6 || fallTime(world, p.pos.x, Math.max(p.pos.y, world.surface.height(p.pos.x, p.pos.z)) + 0.5, p.pos.z, p.vel, p.vel.y, 3) > 1.5) ? 'fly' : 'ground';
    const hs = Math.hypot(p.vel.x, p.vel.z);
    if (p.mode === 'fly' && hs > 3) {
      p.yaw = Math.atan2(p.vel.x, p.vel.z);
      if (p.pos.y - world.terrain.height(p.pos.x, p.pos.z) < 10) { p.vel.y = Math.max(p.vel.y, 0) + 5; p.vel.addScaledVector(fwd(p.yaw, tmp), 5); } // opened right off the lip: leap clear of it
      else if (world.onRun) p.vel.addScaledVector(fwd(p.yaw, tmp), Math.max(0, Math.min(9, 36 - hs))); // off the cliff of the run the suit catches the air with a push, so that whoever came slowly also clears the ledges
    }
  },
  leave: level,
  update(p, inp, dt, world) {
    resetVis(p, dt); p.vis.trick = p.vis.kind = p.vis.wob = 0; p.vis.down = -1; if (p.stun > 0 || p.mode !== 'fly') Object.assign(this.camera, CAM);
    if (p.stun > 0) {
      if (p.trick) level(p);
      if (tumble(p, inp, dt, world)) return;
      const high = p.pos.y - world.terrain.height(p.pos.x, p.pos.z) > 20; p.mode = high ? 'fly' : 'ground'; p.flyTime = 0.4; if (!high) p.vel.multiplyScalar(0.5);
    }
    if (p.mode === 'fly') fly(p, inp, dt, world);
    else if (p.mode === 'chute') canopy(p, inp, dt, world);
    else {
      const jump = p.onGround && inp.pressed.has('jump');
      if (jump) { p.vel.addScaledVector(fwd(p.yaw, tmp), 9); p.vel.y = 4.2; p.onGround = false; p.air = 0; world.events.emit('jump', {}); }
      walkStep(p, inp, dt, world, NO_JUMP); p.vis.gear = 'wing'; p.prompt = null; if (p.down >= 0 && !jump) landed(p, dt); else p.down = -1;
      if (!p.onGround && p.vel.y < -2 && p.stun <= 0 && p.pos.y - world.terrain.height(p.pos.x, p.pos.z) > 6) { level(p); p.down = -1; p.mode = 'fly'; p.flyTime = p.roll = p.stick = p.low = p.feel = p.felt = 0; p.pull = p.own = false; p.rockD = p.rockMin = SKIM; world.events.emit('exit', {}); }
    }
    if (p.stun > 0) tumble(p, inp, 0, world);
  },
  stat(p, world) {
    if (p.mode === 'fly') return p.prompt === 'canopy' ? `Space: open the canopy · ${Math.round(world.agl)} m` : `glide ${world.glide > 0 && world.glide < 20 ? world.glide.toFixed(1) : '–'} : 1 · ${Math.round(world.agl)} m above ground`;
    return p.mode === 'chute' ? (world.agl < 25 ? 'S to flare for the landing' : 'under canopy') : 'find an edge and jump';
  },
};
const NO_JUMP = { noJump: true };
