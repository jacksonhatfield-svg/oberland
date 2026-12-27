// Skiing and snowboarding. Turning rotates your speed instead of scrubbing it: the edges swing the direction of travel
// towards the heading, so linked turns are as fast as a straight line and clean ones pay a little back. The rider leaves
// the snow only when flying the current velocity forward gives a jump worth having, which keeps small bumps quiet.
import * as THREE from 'three';
import { G, UP, damp, clamp, wrap, groundUnder, normalOf, fallTime, peak, frameQuat, lerpAngle, resetVis, crash, tumble, strike, want, opens } from './common.js';
import { startAir, airTricks, scoreAir } from './tricks.js';

const PI = Math.PI, DEG = PI / 180, STEP_BACK = 1.5;
const g = { h: 0, d: 0, sx: 0, sz: 0, roof: false }, hit = { nx: 0, nz: 0, kind: null }, up = new THREE.Vector3();
const LEAN = 0.62, LEAN_RATE = 6.5; // the most the body tips into a turn (36 degrees), and how briskly it gets there: a tap is a shift of weight, not a full carve
const HORIZON = 2, LEGS = 6, AIR_DODGE = 7, AIR_STEER = 11, HARD = 24, BACKWARDS = 2.5, HANDS_OFF = 0.8, WITH = 0.35, THROWS = 0.8, LATE = 0.35, STEEP = 1.3, ACROSS = 1.5, SWING = 6, HALT = 4.5; // seconds skied tail first before the rider turns round again, and HANDS_OFF: how soon he does once A, D and Space are let go; the grade on which edges still hold somebody standing; how far from the fall line they stand; how fast the body swings across for a stop, in radians a second; the speed below which a stop, once begun, finishes itself; WITH: seconds before the jump in which a trick key may already go down; THROWS: seconds of fall behind a lip from which on a jump held ready goes off by itself; LATE: seconds behind the lip in which letting go still counts

// What sets one pair apart from another, as factors on the handling below. Two figures are for hard snow and for deep snow. Grat and Plangge are 1 throughout.
// turn: rate at low speed. lat: hold at high speed. edge: how briskly it goes over. grip: how soon the travel follows the tips. mu, drag: glide. push: skating and climbing.
// kick: pay for a clean change of edge. land: how crooked and how hard a landing it forgives. back: what is left of turn and grip when it runs tail first.
const SAME = { turn: 1, lat: 1, edge: 1, grip: [1, 1], mu: [1, 1], drag: 1, pop: 1, spin: 1, flip: 1, push: 1, skins: false, kick: 1, land: 1, back: 1 };
export const HANDLING = {
  grat: SAME,
  direkt: { ...SAME, turn: 1.12, lat: 1.3, edge: 1.45, grip: [1.5, 0.7], mu: [0.8, 2.8], drag: 0.8, pop: 0.85, spin: 0.8, flip: 0.9, push: 0.8, kick: 1.6, land: 0.9, back: 0.7 },
  guxa: { ...SAME, turn: 0.84, lat: 0.94, edge: 0.72, grip: [0.65, 1.2], mu: [1.05, 0.35], drag: 0.92, spin: 0.85, flip: 0.9, push: 0.9, land: 1.15, back: 0.85 },
  gumpi: { ...SAME, turn: 1.04, lat: 0.95, edge: 1.15, grip: [0.95, 0.95], mu: [1.1, 1.15], drag: 1.12, pop: 1.25, spin: 1.35, flip: 1.25, push: 0.9, land: 1.15, back: 1.1 },
  fell: { ...SAME, lat: 0.93, edge: 1.1, grip: [0.88, 1], mu: [1.05, 0.95], drag: 1.12, pop: 0.95, spin: 0.9, push: 1.9, skins: true, back: 0.8 },
  plangge: SAME,
  bretzeli: { ...SAME, turn: 1.12, lat: 0.98, edge: 1.3, grip: [0.95, 0.95], mu: [1.1, 1.15], drag: 1.12, pop: 1.22, spin: 1.35, flip: 1.25, push: 0.9, land: 1.15, back: 1.1 },
  schwalbe: { ...SAME, turn: 0.86, lat: 1.02, edge: 0.75, grip: [0.7, 1.25], mu: [1.05, 0.35], drag: 0.92, spin: 0.78, flip: 0.85, push: 0.9, land: 1.1, back: 0.6 },
};
const SKATE = 8, CLIMB = 6, HOLDS = 0.7, SLIPS = 0.95; // m/s that legs alone reach on the flat, and on skins uphill; the grade skins hold on, and the one where they let go

/** Drawn height for a rider `c` metres above the smooth surface: true to the snow when close, true to the flight when high. */
const drawn = (c, gap) => { const k = clamp(c / 4, 0, 1); return c + gap * (1 - k * k * (3 - 2 * k)); };

/** 0 on hard snow, 1 in deep: it lies well above the snow line, and not on faces steep enough to shed it. */
const deepAt = (world, x, z, y, grade) => world.terrain.snowAt(x, z, y - 150) * clamp((1.05 - grade) / 0.35, 0, 1);
const between = (pair, k) => pair[0] + (pair[1] - pair[0]) * k;

function makeSlide(cfg) {
  const feel = (world) => HANDLING[world.pair?.[cfg.id]] || SAME;

  /** Seconds before the path held by `steer` meets a trunk or a wall, up to the horizon. */
  function clearTime(p, world, steer, dir, v, rate) {
    const C = world.collision, leg = HORIZON / LEGS; let { x, z } = p.pos, d = dir;
    for (let i = 0; i < LEGS; i++) {
      d -= steer * rate * leg * (i ? 1 : 0.35); // the first leg is mostly spent getting onto the edge
      const dx = Math.sin(d), dz = Math.cos(d), f = C.clearance(x, z, dx, dz, v * leg, 0.95); if (f < v * leg - 1e-3) return i * leg + f / v;
      x += dx * v * leg; z += dz * v * leg;
    }
    return HORIZON;
  }

  /** Keep the rider's line if it is clear; otherwise blend towards the nearest one that is. Looks again 20 times a second. */
  function assist(p, world, steer, dir, v, rate, dt) {
    p.lookT -= dt;
    if (p.lookT <= 0) {
      p.lookT += 0.05; p.dodgeK = p.hemmed = 0;
      const mine = v > 3 ? clearTime(p, world, steer, dir, v, rate) : HORIZON;
      if (mine < HORIZON) {
        let best = mine, pick = steer;
        for (let s = -1; s <= 1; s += 0.25) { const score = clearTime(p, world, s, dir, v, rate) - 0.12 * Math.abs(s - steer) + (Math.abs(s - p.dodge) < 0.2 ? 0.1 : 0); if (score > best + 0.02) { best = score; pick = s; } }
        p.dodge = pick; p.dodgeK = clamp(1.6 - mine / HORIZON, 0, 1); p.hemmed = clamp(1.4 - best / 0.8, 0, 1); // nowhere to go: scrub speed too
      } else p.dodge = steer;
    }
    return steer + (p.dodge - steer) * p.dodgeK;
  }

  /** Stopped across the slope, the edges hold: nobody slides off until they push off, jump, or turn the tips downhill themselves. True while it holds. */
  function stand(p, inp, dt, world) {
    const grade = Math.hypot(g.sx, g.sz), fall = Math.atan2(-g.sx, -g.sz); if (grade > STEEP || inp.moveY > 0 || inp.boost || inp.jump || inp.released.has('jump')) return (p.parked = p.rolled = false);
    if (Math.abs(inp.moveX) >= 0.1) {
      const off = wrap(p.yaw - fall), to = -Math.sign(inp.moveX); p.across = 0;
      if (grade > 0.04 && off * to > 0.75 && !(inp.brake || inp.moveY < 0)) { p.yaw = lerpAngle(p.yaw, fall + to, damp(5, dt)); if (off * to < 1.15) return (p.parked = p.rolled = false); } // already facing the side asked for: set off that way instead of turning on the spot to look uphill
      else p.yaw -= inp.moveX * 1.9 * dt;
    } else if (p.across && grade > 0.04) p.yaw = lerpAngle(p.yaw, fall + p.across * ACROSS, damp(7, dt));
    if (!p.across && grade > 0.04 && Math.abs(wrap(p.yaw - fall)) < 0.75) { if (inp.brake || inp.moveY < 0) p.across = Math.sign(wrap(p.yaw - fall)) || p.stopSide || 1; else return (p.parked = p.rolled = false); }
    p.vel.set(0, 0, 0); p.lastVy = 0; p.restT += dt; p.steer *= 1 - damp(12, dt); p.lean *= 1 - damp(6, dt); p.leanV = 0; p.force += (0.5 - p.force) * damp(8, dt); p.slip *= 1 - damp(14, dt); p.stop *= 1 - damp(9, dt); p.stopYaw = 0; p.edgeSide = p.edgeT = p.edgeSkid = 0; world.carve = 0; return true;
  }

  function ride(p, inp, dt, world) {
    if (p.parked) { groundUnder(world, p.pos.x, p.pos.z, p.pos.y + 0.6, g); world.flow.boost(false, 0, dt); if (stand(p, inp, dt, world)) return; }
    const { pos, vel } = p, S = world.surface, k = feel(world), back = p.switch ? k.back : 1;
    let v = vel.length(), dir = Math.hypot(vel.x, vel.z) > 0.2 ? Math.atan2(vel.x, vel.z) : p.yaw;
    const x0 = pos.x, z0 = pos.z;
    groundUnder(world, x0, z0, pos.y + 0.6, g);
    if (inp.brake || inp.moveY < 0) p.halt = true; else if (v > HALT || inp.moveY > 0 || Math.abs(inp.moveX) >= 0.1 || inp.boost || inp.jump || inp.released.has('jump')) p.halt = false; // S let go when he has all but stopped still means stop
    const snow = g.roof ? 0.6 : world.terrain.snowAt(x0, z0, pos.y), brake = p.halt, boost = world.flow.boost(inp.boost, 16, dt);

    // steering: heading first, then the edges bring the direction of travel round to it
    const grade = Math.hypot(g.sx, g.sz), steering = Math.abs(inp.moveX) >= 0.1, groomed = (world.groomed = g.roof || !world.terrain.groomed ? 0 : world.terrain.groomed(x0, z0) * snow), deep = g.roof ? 0 : deepAt(world, x0, z0, pos.y, grade) * (1 - groomed);
    const most = Math.min(cfg.turn * k.turn * back * (brake ? 1.1 : 1) * (inp.boost ? 0.8 : 1), (cfg.lat * k.lat * (brake ? 1.3 : 1)) / Math.max(v, 1));
    const want = assist(p, world, inp.moveX, dir, v, most, dt), own = Math.abs(inp.moveX) >= 0.1 && inp.moveX * p.steer >= 0; p.endT = own ? 0.35 : p.endT - dt; const ends = !own && p.endT > 0; p.steer += (want - p.steer) * damp((ends ? 40 : 12) * k.edge, dt); // a turn ends when the key does, far quicker than it began
    const rate = p.steer * most; p.yaw -= rate * dt; if (ends && !brake && v > 8) p.yaw += wrap(dir - p.yaw) * damp(16, dt); // and the tips come back to the way he is going, instead of drawing it further round
    if (world.lure && (p.lureT = (p.lureT || 0) - dt) <= 0) { p.lureT = 0.1; p.lureA = world.lure(p); } if (world.lure && p.lureA && !steering && !brake) { const a = (p.lureA * dt) / Math.max(v, 8); p.yaw -= a; dir -= a; } // hands off just before a gate: the skis run between its flags
    const climbs = k.skins && inp.moveY > 0 && g.sx * Math.sin(p.yaw) + g.sz * Math.cos(p.yaw) > 0.05;
    if (v < 4 && !climbs && (!steering || p.touch > 0) && grade > 0.04 && !brake) { // at rest, let the tips drift downhill so you always get going
      let to = Math.atan2(-g.sx, -g.sz);
      if (p.touch > 0) { const a = Math.atan2(p.wallX, p.wallZ), side = Math.sign(wrap(to - a)) || 1; if (Math.abs(wrap(to - a)) > PI / 2) to = a + side * 1.45; } // round the wall you are leaning on
      p.yaw = lerpAngle(p.yaw, to, damp(steering ? 6 : 2.5, dt));
    }
    if (steering && !brake && inp.moveY <= 0 && v < 14 && grade > 0.04 && !(p.touch > 0)) { // too slow to carry a turn uphill: a held key becomes a traverse, not a pirouette
      const fall = Math.atan2(-g.sx, -g.sz), o = wrap(p.yaw - fall), most = 1.15 + Math.max(0, v - 7) * 0.28; if (Math.abs(o) > most) p.yaw = fall + Math.sign(o) * Math.max(most, Math.abs(o) - 5 * dt);
    }
    const off = wrap(p.yaw - dir), hold = cfg.grip * between(k.grip, deep) * back, grip = brake && v > 4 ? hold * 0.4 : hold, swing = off * damp(grip, dt); dir += swing;
    const dx = Math.sin(dir), dz = Math.cos(dir), rise = g.sx * dx + g.sz * dz, c = 1 / Math.hypot(1, rise), skid = Math.max(0, Math.abs(off) - 0.3);

    // a carve held for 0.45 s and then rolled onto the other edge gives a kick
    const side = Math.abs(p.steer) > 0.4 ? Math.sign(p.steer) : 0;
    if (side && side !== p.edgeSide) {
      if (p.edgeT > 0.45 && !brake && v > 7) {
        const quality = Math.min(1, p.edgeT) * (1 - Math.min(1, p.edgeSkid / p.edgeT / 0.25)); v += 1.2 * k.kick * quality * Math.max(0, 1 - v / 45);
        if (quality > 0.3) { world.flow.add('carve', 'Carve', Math.round(20 * quality), 5 * quality, true); world.events.emit('carve', { quality }); }
      }
      p.edgeSide = side; p.edgeT = p.edgeSkid = 0;
    } else if (side) { p.edgeT += dt; p.edgeSkid += skid * dt; }

    const mu = cfg.muGrass + (cfg.muSnow * between(k.mu, deep) * (1 - 0.25 * groomed) - cfg.muGrass) * snow, drag = (cfg.drag + (cfg.dragTuck - cfg.drag) * p.tuck) * k.drag;
    let a = -G * rise * c - mu * G * c - drag * v * v - 12 * Math.sin(Math.min(skid, 1.5));
    if (brake) { a -= 14 * (0.4 + 0.6 * snow) * (steering && v > 8 ? 0.7 : 1); /* braking into a turn is for making the turn, not for standing still in it */ if (inp.brake && cfg.drift && side && v > 9) { a += 7; world.flow.fill(9 * dt); } }
    a -= 11 * p.hemmed; if (boost) a += 6; if ((inp.moveY > 0 || steering && !brake) && v < (climbs && rise > 0.15 ? CLIMB : SKATE)) a += 4 * (k.skins ? 1 + (k.push - 1) * clamp((SLIPS - rise) / (SLIPS - HOLDS), 0, 1) : k.push); // skating
    v = Math.max(0, v + a * dt);
    if (v > 2.5) p.rolled = true; if ((p.rolled || brake) && v < 0.9 && grade <= STEEP && !(p.touch > 0) && inp.moveY <= 0 && !inp.jump && (brake || (!steering && grade > 0.04 && Math.abs(wrap(p.yaw - Math.atan2(-g.sx, -g.sz))) > 1))) { // come to rest: stay as you stand, skis across the hill
      p.parked = true; p.restT = 0; p.yaw += p.stopYaw; p.stopYaw = 0; p.across = Math.sign(wrap(p.yaw - Math.atan2(-g.sx, -g.sz))) || p.stopSide || 1; stand(p, inp, dt, world); return;
    }

    // launch: fly the velocity we arrived with forward against the ground ahead
    const behind = (S.height(x0, z0) - S.height(x0 - dx * STEP_BACK, z0 - dz * STEP_BACK)) / STEP_BACK, lip = g.roof ? rise : behind, cb = 1 / Math.hypot(1, lip);
    p.rideT += dt; vel.set(dx * v * cb, v * lip * cb, dz * v * cb);
    if (inp.jump) p.charge = Math.min(1, p.charge + dt * 1.7);
    const pop = inp.released.has('jump'); if (inp.jump) p.jumpT += dt; else if (!pop) p.jumpT = 0; if (!inp.jump && !pop) p.charge = 0; // focus lost mid-charge: forget it
    let go = pop, fall = 0;
    if (!go && !g.roof && v > 7 && p.rideT > 0.25) { fall = fallTime(world, x0, g.h, z0, vel, vel.y, 4); go = fall >= 0.4 && peak.clear >= 0.3; }
    if (go) { if (pop || inp.jump && p.charge > 0.3 && fall >= THROWS) hop(p, world); // held as far as the lip, it goes off there: nobody has to hit the moment at 120 km/h
      launch(p, inp, world); return; }

    const hs = v * c * dt; pos.x += dx * hs; pos.z += dz * hs; vel.set(dx * v * c, v * rise * c, dz * v * c);
    if (world.collision.move(x0, z0, pos, 0.35, hit)) {
      p.wallX = hit.nx; p.wallZ = hit.nz; vel.y = 0;
      if (strike(p, world, hit, v)) return;
      const along = Math.hypot(vel.x, vel.z); if (along > 0.3 && Math.sin(p.yaw) * hit.nx + Math.cos(p.yaw) * hit.nz < 0) p.yaw = lerpAngle(p.yaw, Math.atan2(vel.x, vel.z), damp(20, dt));
      if (along < 2 && !brake) { vel.x += hit.nx * 0.4 + Math.sin(p.yaw) * 3 * dt; vel.z += hit.nz * 0.4 + Math.cos(p.yaw) * 3 * dt; }
    }
    if (caught(p, world, x0, z0)) p.yaw = lerpAngle(p.yaw, Math.atan2(vel.x, vel.z), 0.5);
    const y0 = pos.y, wasRoof = g.roof; groundUnder(world, pos.x, pos.z, y0 + 0.6, g);
    if (wasRoof && !g.roof && g.d < y0 - 0.5) { launch(p, inp, world); return; }
    pos.y = p.drawY = g.d; p.sy = g.h; normalOf(g, p.normal);

    const lat = (swing / dt) * v, lift = clamp((vel.y - p.lastVy) / Math.max(dt, 0.004), -G, 25); p.lastVy = vel.y;
    p.force += (Math.hypot(p.normal.y * G + lift, lat) / (2 * G) - p.force) * damp(14, dt);
    { const to = LEAN * clamp(Math.atan2(rate * v, G) * 0.95, -1, 1), d = p.lean - to, n = LEAN_RATE * k.edge * (own ? 1 : 1.7), q = (p.leanV + n * d) * dt, e = Math.exp(-n * dt); p.leanV = (p.leanV - n * q) * e; p.lean = to + (d + q) * e; } // critically damped
    const slip = clamp(Math.abs(off) / 0.8 + p.stop * Math.min(1, v / 6), 0, 1); p.slip += (slip - p.slip) * damp(14, dt);
    p.stop += ((brake ? 1 : 0) - p.stop) * damp(9, dt); if (p.stop < 0.15) p.stopSide = steering ? Math.sign(inp.moveX) : side || p.stopSide; // which way the body goes across is settled as the stop begins
    p.stopYaw += clamp(-p.stopSide * Math.max(0, 1.3 - Math.abs(off)) * p.stop - p.stopYaw, -SWING * dt, SWING * dt);
    world.carve = clamp(p.slip * 0.8 + Math.abs(p.lean / LEAN) * 0.7, 0, 1) * Math.min(1, v / 10);
  }

  /** The nets beside the run give, and turn him back along the piste. */
  function caught(p, world, x0, z0) { const into = world.collision.nets?.hold(x0, z0, p.pos, p.vel, p.netT > 0); if (!into) return false; if (into > 1 && !(p.netT > 0)) world.events.emit('net', { power: into }); p.netT = p.touch = 0.4; const v = Math.hypot(p.vel.x, p.vel.z) || 1; p.wallX = -p.vel.z / v; p.wallZ = p.vel.x / v; return true; }

  /** Pop: from 4 m/s for a tap to the full height after a 0.6 s charge. */
  function hop(p, world) { p.vel.y += (cfg.pop[0] + (cfg.pop[1] - cfg.pop[0]) * p.charge) * feel(world).pop; p.popped = true; p.charge = 0; world.events.emit('jump', {}); }

  /** How long the keys have been pressed the way they are now. */
  function hands(p, inp, dt) { const x = Math.abs(inp.moveX) > 0.5 ? Math.sign(inp.moveX) : 0, y = Math.abs(inp.moveY) > 0.5 ? Math.sign(inp.moveY) : 0; if (x !== p.keyX) { p.keyX = x; p.keyXT = 0; } else p.keyXT += dt; if (y !== p.keyY) { p.keyY = y; p.keyYT = 0; } else p.keyYT += dt; }

  function launch(p, inp, world) {
    p.onGround = false; p.parked = p.halt = false; p.sy = g.h; p.wasSwitch = p.switch; p.landT = 0.15; if (!inp.jump) p.charge = 0; p.meant = inp.jump; startAir(p); p.edgeT = p.edgeSkid = 0; // over a mere bump a charge is kept
    p.flipReady = Math.abs(inp.moveY) < 0.3 || p.popped && p.keyYT < Math.min(WITH, p.jumpT - 0.08); p.spinReady = Math.abs(inp.moveX) < 0.3 || p.popped && p.keyXT < Math.min(WITH, p.jumpT - 0.08); // a trick key that goes down at the end of the charge, by a hand a little early, is meant for the trick
    p.landIn = fallTime(world, p.pos.x, p.sy, p.pos.z, p.vel, p.vel.y, 12, G, 0.02);
  }

  function fly(p, inp, dt, world) {
    const { pos, vel } = p, x0 = pos.x, z0 = pos.z, y0 = pos.y, k = feel(world);
    p.air += dt; p.landIn -= dt;
    world.flow.boost(inp.boost, 0, dt);
    if (inp.released.has('jump') && !p.popped && p.air < LATE) { hop(p, world); p.landT = 0; } // late off the lip still counts
    p.landT -= dt; if (p.landT <= 0) { p.landT = 0.15; p.landIn = fallTime(world, x0, p.sy, z0, vel, vel.y, 12, G, 0.02); }
    if (inp.pressed.has('jump') || inp.pressed.has('action')) p.meant = true; if (p.grabbing || inp.pressed.has('action')) p.flipReady = p.spinReady = p.flipReady || p.spinReady || p.air > 0.12; // who grabs, or presses Space off a natural lip, wants tricks, and with E a key held since the snow counts too
    airTricks(p, inp, dt, cfg.spin * k.spin, k.flip, !p.popped && !p.meant); if (p.late) { p.late = false; if (!p.told) world.events.emit('late', {}); p.told = true; }
    if (world.keep && (p.keepT = (p.keepT || 0) - dt) <= 0) { p.keepT = 0.1; p.keepA = world.keep(p); } // on the run a flight that would come down beside the piste is bent back over it
    if (world.keep && p.keepA) { const hs = Math.max(8, Math.hypot(vel.x, vel.z)), a = (p.keepA * dt) / hs, c = Math.cos(a), s = Math.sin(a), vx = vel.x; vel.x = vx * c - vel.z * s; vel.z = vel.z * c + vx * s; }
    if (world.onRun && Math.abs(inp.moveX) > 0.5 && !(world.keep && p.keepA * inp.moveX < 0)) { const hs = Math.hypot(vel.x, vel.z), a = (inp.moveX * AIR_STEER * dt) / Math.max(hs, 8), c = Math.cos(a), s = Math.sin(a), vx = vel.x; vel.x = vx * c - vel.z * s; vel.z = vel.z * c + vx * s; } // and there A and D bend it as well, by more than a g, whether or not they also spin him: nobody has to watch himself sail off the piste for two seconds with a key held down. Towards an edge they bend it no further than the piste goes: a spin is not a way into the net
    if (world.lure && (p.lureT = (p.lureT || 0) - dt) <= 0) { p.lureT = 0.1; p.lureA = world.lure(p); } if (world.lure && p.lureA && !p.keepA) { const hs = Math.max(8, Math.hypot(vel.x, vel.z)), a = (p.lureA * dt) / hs, c = Math.cos(a), s = Math.sin(a), vx = vel.x; vel.x = vx * c - vel.z * s; vel.z = vel.z * c + vx * s; } // a trick and the gate behind it do not shut each other out
    if (p.landIn < 1.6 && pos.y - g.d < 14) { // lean the flight away from trunks as well, more gently than on snow
      const hs = Math.hypot(vel.x, vel.z), rate = AIR_DODGE / Math.max(hs, 5), a = -assist(p, world, 0, Math.atan2(vel.x, vel.z), hs, rate, dt) * rate * dt, c = Math.cos(a), s = Math.sin(a), vx = vel.x; vel.x = vx * c + vel.z * s; vel.z = vel.z * c - vx * s;
    }
    pos.x += vel.x * dt; pos.z += vel.z * dt; p.sy += vel.y * dt - 0.5 * G * dt * dt; vel.y -= G * dt;
    const v = vel.length(); if (v > 60) vel.multiplyScalar(1 - (v - 60) * 0.02 * dt);
    if (world.collision.move(x0, z0, pos, 0.35, hit) && strike(p, world, hit, v)) return; caught(p, world, x0, z0);
    groundUnder(world, pos.x, pos.z, y0 + 0.6, g);
    if (g.roof) { pos.y = p.sy; if (p.sy <= g.h) { land(p, world); return; } } else {
      if (p.air < 0.15 && p.sy < g.h) p.sy = g.h; else if (p.sy <= g.h) { land(p, world); return; }
      pos.y = g.h + drawn(p.sy - g.h, g.d - g.h); if (pos.y < g.d) pos.y = g.d;
    }
    p.drawY = pos.y; normalOf(g, p.normal);
    p.yaw = lerpAngle(p.yaw, Math.hypot(vel.x, vel.z) > 1 ? Math.atan2(vel.x, vel.z) : p.yaw, damp(4, dt));
    p.lean *= 1 - damp(4, dt); p.leanV = 0; p.force *= 1 - damp(14, dt); p.slip *= 1 - damp(14, dt); p.stop *= 1 - damp(9, dt); p.stopYaw *= 1 - damp(9, dt); world.carve = 0;
    if (p.air > 0.3 && p.landIn > (world.suitAt ?? 2.2)) { p.prompt = 'wingsuit'; if (opens(inp)) p.ask = 'wingsuit'; }
  }

  function award(p, world, clean) { const t = scoreAir(p, clean, p.wasSwitch); if (!t) return; t.again = world.flow.times(t.name); t.points = Math.round(t.points / (1 + 0.6 * t.again)); t.got = world.flow.add('trick', t.name, t.points, t.flow); world.events.emit('trick', t); }

  function land(p, world) {
    const { pos, vel } = p; normalOf(g, p.normal); pos.y = p.drawY = g.d; p.sy = g.h; p.onGround = true; p.rideT = 0; p.popped = p.told = false;
    const speed = vel.length(), hv = Math.hypot(vel.x, vel.z), impact = -vel.dot(p.normal), travel = hv > 1 ? Math.atan2(vel.x, vel.z) : p.yaw;
    // pointing backwards is as good as forwards; what counts is how far off the line the skis are
    const off = wrap(p.yaw + p.spinA - travel), odd = Math.abs(off) > PI / 2, spinErr = odd ? wrap(off - PI) : off, flipErr = wrap(p.flipA), err = Math.max(Math.abs(spinErr), Math.abs(flipErr)), { land: ease } = feel(world), hard = HARD * ease * (world.onRun ? 1.3 : 1); // on the run a great flight may end hard without being a fall
    if (impact > hard || err > 80 * DEG * ease) { p.switch = false; startAir(p); crash(p, world, impact > hard ? 'landing' : 'trick', impact > hard ? impact : speed, p.normal); if (p.stun > 0) return; }
    const clean = impact <= 15 * ease && err <= 60 * DEG * ease, rise = g.sx * Math.sin(travel) + g.sz * Math.cos(travel);
    const v = Math.max((hv + vel.y * rise) / Math.hypot(1, rise), 0.85 * Math.min(hv, speed)) * (clean ? 1 : 0.75), c = 1 / Math.hypot(1, rise);
    vel.set(Math.sin(travel) * v * c, v * rise * c, Math.cos(travel) * v * c); p.lastVy = vel.y;
    if (odd) p.switch = !p.switch;
    p.yaw = travel; p.landYaw = spinErr; p.landFlip = flipErr; p.squat = clamp(impact / 8, 0.1, 1.15); p.force = clamp(impact / 9, 0.3, 1.5); p.wobble = clean ? 0 : 1;
    if (p.air > 0.25) {
      world.events.emit('land', { impact, air: p.air, clean }); if (impact > 3) world.events.emit('buffet', { power: Math.min(0.35, impact * 0.026) });
      award(p, world, clean);
    }
    startAir(p);
  }

  function present(p, inp, dt, world) {
    const v = p.vis, q = p.params, air = !p.onGround;
    if (!cfg.drift) { p.about = Math.max(0, p.about - dt / 0.5); p.backT = p.switch ? p.backT + (air || inp.jump ? 0 : Math.abs(inp.moveX) > 0.1 ? 0.5 * dt : dt) : 0; /* not while he gathers himself for a jump, later while he is busy steering */ p.offT = p.switch && !air && !inp.jump && Math.abs(inp.moveX) <= 0.1 ? (p.offT || 0) + dt : 0; /* and soon once the hands are off: that is what the plate tells him to do */ if (p.backT > BACKWARDS || p.offT > HANDS_OFF) { p.switch = false; p.about = 1; p.offT = 0; } }
    p.tuck += ((inp.boost && !inp.brake ? 1 : 0) - p.tuck) * damp(7, dt); p.squat *= 1 - damp(6, dt); p.landYaw *= 1 - damp(10, dt); p.landFlip *= 1 - damp(12, dt); p.wobble *= 1 - damp(3, dt); p.grab *= air ? 1 : 1 - damp(14, dt);
    p.crouch += (clamp((air ? 0.4 : 0.28) + p.tuck * 0.6 + (inp.jump ? 0.2 + p.charge * 0.45 : 0) + p.squat * 0.6 + (p.grab || 0) * 0.5, 0, 1) - p.crouch) * damp(12, dt);
    const flip = p.flipT < 1 ? p.flipA : p.landFlip, spin = p.spinA + p.landYaw; p.turnAbout += ((air && (flip || Math.abs(spin) > 0.1) ? 0.95 : 0) - p.turnAbout) * damp(air ? 14 : 25, dt);
    up.copy(p.normal).lerp(UP, air ? 1 : 0.35); p.upV.lerp(up, damp(air ? 3 : 14, dt)).normalize();
    const roll = p.lean + Math.sin(p.wobble * 14) * p.wobble * 0.35;
    frameQuat(p.quat, p.yaw, p.upV, roll, flip - 0.22 * p.stop, spin + p.stopYaw + cfg.stanceYaw + (p.switch ? PI : 0) + PI * p.about * p.about * (3 - 2 * p.about));
    q.crouch = p.crouch; q.lean = -p.lean;
    v.pose = cfg.pose; v.anchor = 'feet'; v.anim = null; v.gear = cfg.gear;
    v.pivot = p.turnAbout; v.edge = clamp(p.lean / LEAN + 0.6 * p.stop * p.stopSide, -1, 1) * (p.switch ? -1 : 1); v.load = air ? 0 : clamp(p.force, 0, 1.5); v.slip = p.slip;
    v.airTime = air ? p.air : 0; v.predictedAir = air ? p.air + Math.max(0, p.landIn) : 0; v.grab = air ? p.grab : 0; v.switch = p.switch;
    v.brake = p.stop; v.tuck = p.tuck; v.boost = world.flow.boosting && !air ? 1 : 0;
    // chatter of the skis: the lens trembles a little with the speed, and never from braking (S must feel steady)
    p.buffT = (p.buffT || 0) - dt; if (!air && !p.halt && p.buffT <= 0) { p.buffT = 0.09; const power = 0.06 * clamp((p.vel.length() - 17) / 18, 0, 1) * (1 - 0.4 * (world.groomed || 0)); if (power > 0.015) world.events.emit('buffet', { power }); }
  }

  return {
    ...cfg,
    /** Off for another sport in the air, into the wingsuit off a cliff: what was done until then counts. */
    leave(p, world) {
      if (p.onGround || p.stun > 0) return; if (p.flipT < 1 && p.flipT > 0.35) p.flips += p.flipDir; p.flipT = 1; if (!p.flips && Math.abs(p.spinA) < 2 && p.grabT <= 0.25) return; award(p, world, true);
    },
    enter(p, world) {
      p.netT = p.keepA = p.keepT = p.lureA = p.lureT = p.endT = p.jumpT = 0; p.told = false; p.sportId = cfg.id; p.vis.gear = cfg.gear; p.stun = 0; p.upV ||= new THREE.Vector3(0, 1, 0); p.upV.set(0, 1, 0);
      p.keyX = p.keyY = p.keyXT = p.keyYT = p.steer = p.lean = p.leanV = p.charge = p.slip = p.stop = p.stopYaw = p.tuck = p.squat = p.landYaw = p.landFlip = p.wobble = p.turnAbout = 0; p.stopSide = 1; p.crouch = 0.3; p.force = 0.5;
      p.edgeSide = p.edgeT = p.edgeSkid = p.dodge = p.dodgeK = p.hemmed = p.lookT = p.wallX = p.wallZ = p.rideT = 0; p.lastVy = p.vel.y; p.switch = p.wasSwitch = p.popped = p.parked = p.rolled = p.halt = false; p.across = 0; p.about = p.backT = 0; p.ask = null; p.drawY = NaN;
      startAir(p); p.landT = 0; p.landIn = 0; p.flipReady = p.spinReady = false; world.carve = 0;
      if (Math.hypot(p.vel.x, p.vel.z) > 1) p.yaw = Math.atan2(p.vel.x, p.vel.z);
    },
    update(p, inp, dt, world) {
      resetVis(p, dt); p.netT = Math.max(0, p.netT - dt);
      if (p.stun > 0) { world.carve = 0; p.rolled = p.parked = false; if (tumble(p, inp, dt, world)) return; }
      if (p.pos.y !== p.drawY) { // someone else moved us: pick up the smooth surface again
        groundUnder(world, p.pos.x, p.pos.z, p.pos.y + 0.6, g); const c = p.pos.y - g.d; if (p.onGround && c > 0.6) { p.onGround = false; startAir(p); p.landT = 0; }
        p.sy = g.roof ? p.pos.y : g.h + Math.max(0, c); normalOf(g, p.normal); p.lastVy = p.vel.y;
        if (p.onGround) { const vn = p.vel.dot(p.normal); p.vel.addScaledVector(p.normal, -vn); }
      }
      hands(p, inp, dt); if (p.onGround) ride(p, inp, dt, world); else fly(p, inp, dt, world);
      if (p.stun > 0) { tumble(p, inp, 0, world); return; }
      present(p, inp, dt, world);
      if (p.ask) { const s = p.ask; p.ask = null; want(world, s); }
    },
    stat(p) { return p.stun > 0 ? '' : p.prompt === 'wingsuit' ? 'F: open the wingsuit' : p.onGround ? '' : `air ${p.air.toFixed(1)} s`; },
  };
}

const camera = { dist: 6.4, height: 2.15, fov: 62, fovKick: 0.3, follow: 7 }; // high enough to see over his head where the next bend goes, and close behind every turn: a lens that comes round half a second later looks like skis that go on turning
export const ski = makeSlide({
  id: 'ski', name: 'Ski', key: '2', gear: 'ski', pose: 'ski', stanceYaw: 0, camera,
  hint: 'A/D carve · Space hold and release to jump · Shift tuck, then boost with Flow · S brake · in the air W/S flip, A/D spin, E grab, F opens the wingsuit',
  turn: 2.6, lat: 20, grip: 7, muSnow: 0.028, muGrass: 0.11, drag: 0.0042, dragTuck: 0.0025, pop: [4, 8], spin: 5.4, drift: false,
});
export const board = makeSlide({
  id: 'board', name: 'Snowboard', key: '3', gear: 'board', pose: 'board', stanceYaw: -PI / 2 + 0.25, camera,
  hint: 'A/D carve · Space hold and release to ollie · Shift tuck, then boost with Flow · Q drift, S brake · in the air W/S flip, A/D spin, E grab, F opens the wingsuit',
  turn: 2.3, lat: 17, grip: 5, muSnow: 0.03, muGrass: 0.12, drag: 0.0042, dragTuck: 0.0026, pop: [5, 9.5], spin: 6.2, drift: true,
});
