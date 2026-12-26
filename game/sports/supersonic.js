// Supersonic: a cape, no machine. A tap of Space lifts off; holding Space or Shift gathers strength and letting go is the take-off.
// In the air the rider goes where the player looks. W is quick, Shift breaks the sound barrier, S stops dead. Nothing here can kill:
// meeting rock at speed leaves a crater and costs a second. What happens is reported as one event, 'hero' { what, … }; game/hero.js shows it.
import * as THREE from 'three';
import { fwd, right, damp, clamp, wrap, lerpAngle, groundUnder, normalOf, walkStep, tumble, deflect, frameQuat, axesQuat, resetVis, want } from './common.js';

export const SOUND = 343, HIP = 0.92;
const CALM = 56, FAST = 250, SUPER = 1111, CEILING = 6200, RIM = 70, REST = 0.12; // m/s; metres; REST: how far the lens looks down when the player means straight ahead
const CLEAR = 90, ROUND = [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.4, -2.4]; // metres of the way up that are looked over before a launch, and how far round it may be
const TAP = 0.2, FULL = 1.1; // seconds a key is held: below one it is a tap, at the other nothing more is gained
const LOOK = [0.02, 0.045, 0.075, 0.11, 0.15, 0.195, 0.245, 0.3, 0.36, 0.43, 0.51, 0.6, 0.7, 0.8, 0.9, 1], AROUND = [0.22, 0.45, 0.72, 1.02, 1.35]; // where along the way ahead, and how far to either side, the ground is felt
const NONE = new Set(), foot = { moveX: 0, moveY: 0, boost: false, pressed: NONE, released: NONE }, STILL = { moveX: 0, moveY: 0, boost: false, pressed: NONE, released: NONE }, NO_JUMP = { noJump: true };
const g = { h: 0, d: 0, sx: 0, sz: 0, roof: false }, hit = { nx: 0, nz: 0, kind: null }, trunk = { id: -1, kind: null, distance: 0 };
const aim = new THREE.Vector3(), dir = new THREE.Vector3(), wish = new THREE.Vector3(), side = new THREE.Vector3(), front = new THREE.Vector3(), axis = new THREE.Vector3(), prev = new THREE.Vector3(), q2 = new THREE.Quaternion();
const ease = (x) => { x = clamp(x, 0, 1); return x * x * (3 - 2 * x); };
const tell = (world, what, p, more) => world.events.emit('hero', { what, x: p.pos.x, y: p.pos.y, z: p.pos.z, ...more });

/** The fastest each other sport can take over at, in m/s. */
const SANE = { walk: 4, ski: 32, board: 30, pogo: 12, wingsuit: 72, superman: 230 };
/** Leave the speed behind when another sport takes over. The wingsuit is also given enough to fly on. */
export function tame(p, id) {
  const top = SANE[id]; if (!top) return; const v = p.vel.length(); if (v > top) p.vel.multiplyScalar(top / v);
  if (id === 'wingsuit' && !p.onGround && v < 38) { fwd(p.yaw, p.vel).multiplyScalar(38); p.vel.y = -12; }
}

let worst = 0;
/** How steeply (radians) a flight from (x, y, z) towards `yaw` has to rise to clear everything on the next `reach` metres by `room`. `worst` is then how far off the steepest of it is. */
function steepest(T, x, y, z, yaw, reach, room) {
  const sx = Math.sin(yaw) * reach, sz = Math.cos(yaw) * reach; let most = -9;
  for (let i = 0; i < LOOK.length; i++) { const f = LOOK[i], k = (T.height(x + sx * f, z + sz * f) + room - y) / (f * reach); if (k > most) { most = k; worst = f * reach; } }
  return Math.atan(most);
}

/** Feel for rock ahead and at the sides, thirty times a second: which way round it, how much higher, and whether a wall is close enough to be pulled along by. */
function feel(p, world, v, yaw, pitch, room, dive) { // room: metres to keep under him. Hugging the ground he looks less far ahead, so that he follows its hollows
  const T = world.terrain, { x, y, z } = p.pos, reach = clamp(v * (room < 1 ? 0.55 : 1.35), 40, 1500), head = v > 20 ? Math.atan2(p.vel.x, p.vel.z) + clamp(wrap(yaw - Math.atan2(p.vel.x, p.vel.z)), -0.5, 0.5) : yaw;
  if (v > 40 && y - T.height(x, z) < 70) for (let i = 1; i < 5; i++) { // over a wood he keeps to the tops of the trees
    const f = v * 0.14 * i; axis.set(x + Math.sin(head) * f, 0, z + Math.cos(head) * f); axis.y = T.height(axis.x, axis.z); world.collision.nearest(axis, 5, trunk); if (trunk.kind === 'tree') room = Math.max(room, Math.abs(world.collision.tree[trunk.id * 3 + 2]) + 1.5);
  }
  const along = steepest(T, x, y, z, head, reach, room), late = along - Math.asin(clamp(p.vel.y / Math.max(v, 1), -1, 1)), soon = worst / Math.max(v, 1); let best = Math.max(0, steepest(T, x, y, z, yaw, reach, room) - pitch), way = 0, up = best;
  if (dive || v < 12) best = up = 0; // looking steeply down means it
  else {
    if (best > 0.02) for (const a of AROUND) for (let s = -1; s <= 1; s += 2) { const rise = Math.max(0, steepest(T, x, y, z, yaw + a * s, reach, room) - pitch), cost = rise + a * 0.5 - (a * s === p.wayTo ? 0.12 : 0); if (cost < best) { best = cost; way = a * s; up = rise; } }
    up = Math.max(up, Math.min(1.45, along) - pitch - Math.max(0, soon - 0.7) * 0.5); // and over what is still in front while the turn is being made
  }
  if (up < 0.6 && !dive && v > 12 && y - T.height(x, z) < 45 && world.collision.built) { // a house in the way: over it
    axis.copy(p.vel).multiplyScalar(clamp(90 / v, 0.25, 0.9)).add(p.pos); if (world.collision.built(p.pos, axis, 1.2) < 1) up = Math.max(up, 0.55 - pitch);
  }
  p.wayTo = way; p.upTo = up; p.rush = late > 0 && !dive && v > 60 ? clamp(late / Math.max(soon, 0.05) * 0.9, 0, 3.5) : 0; // how hard the turn has to be to miss it
  let near = 0; if (v > SOUND * 0.6) { const c = Math.cos(head), n = Math.sin(head); for (const d of [28, 52, 80]) for (let s = -1; s <= 1; s += 2) if (T.height(x - c * d * s, z + n * d * s) > y + 12) near = Math.max(near, 1 - (d - 28) / 80); }
  p.slingTo = near;
}

/** Where the player wants to go: the way they look, bent away from rock and, near the edge of the map, back towards the middle. */
function course(p, inp, dt, world, v, fast) {
  p.swing -= inp.moveX * (v > 20 ? 1.25 : 1.9) * dt; // A and D turn the view as well: game/hero.js hands the angle to the camera
  const yaw = world.camYaw + p.swing; let pitch = clamp(REST - world.camPitch, -1.45, 1.45); if (fast || inp.moveY > 0.05) pitch = clamp(pitch + ((inp.jump ? 1 : 0) - (inp.sink ? 1 : 0)) * 0.7, -1.45, 1.45);
  p.feelT -= dt; if (p.feelT <= 0) { p.feelT += 1 / 30; if (p.feelT < 0) p.feelT = 0; feel(p, world, v, yaw, pitch, inp.sink ? 0.5 : 2.5 + v * 0.022, REST - world.camPitch < -0.7); } // C hugs the snow
  const k = damp(9, dt); p.way += (p.wayTo - p.way) * k; p.up += (p.upTo - p.up) * damp(p.upTo > p.up ? 14 : 4, dt); p.sling += (p.slingTo - p.sling) * damp(3, dt);
  if (p.slingTo > 0.4 && !p.slung) { p.slung = true; tell(world, 'sling', p, { speed: v }); } else if (p.sling < 0.08) p.slung = false;
  const to = yaw + p.way, up = clamp(pitch + p.up, -1.45, 1.45), c = Math.cos(up); aim.set(Math.sin(to) * c, Math.sin(up), Math.cos(to) * c);
  // the edge of the map: from about one turning circle away the way out bends round, as if the valley pulled
  const size = world.terrain.size, reach = 240 + v * 1.15, { x, z } = p.pos; let bent = false;
  const bend = (at, a) => { const out = a < 0 ? at : size - at, k = 1 - (out - RIM) / reach; if (k <= 0 || a === 0) return a; const most = 1 - 2 * Math.min(1, k); if (Math.abs(a) <= most) return a; bent = true; return Math.sign(a) * most; };
  const ax = bend(x, aim.x), az = bend(z, aim.z);
  if (bent) { const flat = Math.hypot(aim.x, aim.z); if (Math.hypot(ax, az) < 0.3) { const l = Math.max(1, Math.hypot(size / 2 - x, size / 2 - z)); aim.x = (size / 2 - x) / l; aim.z = (size / 2 - z) / l; } else { aim.x = ax; aim.z = az; } const l = flat / Math.max(Math.hypot(aim.x, aim.z), 1e-3); aim.x *= l; aim.z *= l; }
  aim.normalize();
  if (v > 25 && (bent || Math.abs(p.way) > 0.03)) p.swing += clamp(wrap(Math.atan2(aim.x, aim.z) - yaw), -1.3, 1.3) * (bent ? 1.6 : 1) * dt; // the view comes round with the flight, or the two would argue
}

/** Rock, a roof or snow. Slow, it is a landing; flat, a skim that throws a trench; square, a crater. */
function touch(p, world, inp, v) {
  const { pos, vel } = p, n = normalOf(g, p.normal), into = Math.max(0, -vel.dot(n)), square = into / Math.max(v, 1e-3); pos.y = g.d; p.rollA = p.rollTo = p.rollV = 0;
  if (n.y < 0.55 && !g.roof) { // a wall
    if (into > 60 && square > 0.42) { tell(world, 'impact', p, { speed: v, power: clamp(into / 500, 0.2, 1), wall: true, nx: n.x, ny: n.y, nz: n.z }); vel.copy(n).multiplyScalar(9); p.daze = 0.7; p.surge = p.push = p.heat = 0; pos.addScaledVector(n, 0.4); }
    else { vel.addScaledVector(n, into * 1.05); pos.addScaledVector(n, 0.15); }
    return;
  }
  const going = (inp.moveY > 0.05 || inp.boost || p.surge > 0) && !inp.sink;
  if (v > 20 && square < 0.42 || going && into < 14) { // along the ground
    vel.addScaledVector(n, into * 1.04); if (into > 8) vel.multiplyScalar(0.94); pos.y = g.d + 0.12; p.low = 0.3;
    if (into > 12 && p.scrape <= 0) { p.scrape = 0.4; tell(world, 'skim', p, { speed: v }); } return;
  }
  p.onGround = true; vel.set(0, 0, 0); p.surge = p.push = p.heat = p.drop = 0;
  if (into < 13) { p.mode = 'ground'; world.events.emit('land', { impact: into * 0.6 }); return; }
  p.mode = 'kneel'; p.rest = into > 90 ? 1 : 0.85; tell(world, into > 90 ? 'impact' : 'touchdown', p, { speed: v, power: clamp(into / (into > 90 ? 500 : 90), 0.2, 1), nx: n.x, ny: n.y, nz: n.z });
}

/** Move by the velocity in paces short enough that neither a ridge nor a wall can slip between two of them. */
function travel(p, inp, dt, world) {
  const { pos, vel } = p, T = world.terrain, v = vel.length(), clear = pos.y - T.height(pos.x, pos.z), n = clear > v * dt * 3 + 80 ? 1 : Math.max(1, Math.ceil(v * dt / 2)), h = dt / n; p.low -= dt;
  for (let i = 0; i < n; i++) {
    prev.copy(pos); pos.addScaledVector(vel, h);
    if (n > 1 || clear < 80) {
      if (v < 45) { if (world.collision.move(prev.x, prev.z, pos, 0.45, hit)) deflect(vel, hit, 1); }
      else { // at speed a trunk is only so much matchwood, but a house stands
        const f = world.collision.built(prev, pos, 0.55); if (f < 1) {
          pos.lerpVectors(prev, pos, Math.max(0, f - 0.05)); dir.copy(vel).multiplyScalar(-1 / v); const roof = world.collision.roof(pos.x, pos.z, pos.y + 1.4, null);
          if (roof > pos.y - 1.4 && vel.y < -v * 0.3) { groundUnder(world, pos.x, pos.z, pos.y + 1.4, g); touch(p, world, inp, v); return; }
          tell(world, 'impact', p, { speed: v, power: clamp(v / 700, 0.2, 0.7), wall: true, built: true, nx: dir.x, ny: dir.y, nz: dir.z }); vel.copy(dir).multiplyScalar(9); p.daze = 0.7; p.surge = p.push = p.heat = 0; return;
        }
      }
    }
    groundUnder(world, pos.x, pos.z, prev.y + 0.6, g); if (pos.y <= g.d) { touch(p, world, inp, v); if (p.onGround || p.daze > 0) return; }
  }
}

function fly(p, inp, dt, world) {
  const { pos, vel } = p, T = world.terrain; let v = vel.length(); p.air += dt; p.scrape -= dt; p.daze = Math.max(0, p.daze - dt); p.surge = Math.max(0, p.surge - dt);
  if (p.daze > 0) { vel.multiplyScalar(1 - damp(2.2, dt)); vel.y -= 5 * dt; travel(p, STILL, dt, world); return; }
  if (inp.pressed.has('suit')) want(world, 'wingsuit');
  const go = Math.max(0, inp.moveY), back = Math.max(0, -inp.moveY), fast = (inp.boost || p.surge > 0) && back < 0.1; course(p, inp, dt, world, v, fast);

  // the pull of Shift takes a breath to arrive when he starts from a hover: that breath is the silence before the bang
  p.push = clamp(p.push + (fast ? dt / (v < 90 && p.surge <= 0 ? 0.5 : 0.22) : -dt / 0.35), 0, 1); if (fast && !p.fast) { p.fast = true; if (v < SOUND) tell(world, 'draw', p, { speed: v }); } else if (!fast) p.fast = false;
  p.heat = clamp(p.heat + (fast ? dt * 2 : go > 0.6 ? dt / 5 : -dt / 1.5), 0, 1); if (back) p.heat = 0;
  const top = back > 0.1 ? 0 : fast ? (p.surge > 0 && !inp.boost ? p.surgeTop : SUPER) * (1 + 0.28 * p.sling) : go > 0.05 ? (CALM + (FAST - CALM) * ease(p.heat * 1.25 - 0.25)) * go : 0;
  if (top > 0 || v > 60 && back < 0.1 && !(inp.sink && Math.hypot(vel.x, vel.z) < 40)) {
    if (v > 1.5) dir.copy(vel).multiplyScalar(1 / v); else dir.copy(aim);
    const turn = Math.acos(clamp(dir.dot(aim), -1, 1)), rate = (v < 60 ? 3.4 : v < FAST ? 3.4 - 1.5 * (v - 60) / (FAST - 60) : 1.9 - 0.75 * Math.min(1, (v - FAST) / (SUPER - FAST))) * (1 + 0.6 * Math.min(1, p.up + Math.abs(p.way)) + 0.35 * p.sling + p.rush), bend = Math.min(turn, Math.min(rate, turn * 7) * dt);
    if (turn > 1e-4) { axis.crossVectors(dir, aim); if (axis.lengthSq() < 1e-8) axis.set(0, 1, 0); dir.applyAxisAngle(axis.normalize(), bend).normalize(); }
    const goal = top * (1 - 0.55 * ease((turn - 0.12) / 1.5)); // a hard turn is paid for in speed, which makes it tighter still
    if (v < goal) v = Math.min(goal, v + (fast ? 60 + 1500 * p.push * p.push : go > 0 ? 50 + 45 * p.heat : 0) * clamp((goal - v) / Math.min(160, goal * 0.3), 0.12, 1) * dt); else v += (goal - v) * damp(top === 0 ? 0.9 : fast ? 2.2 : 1.5, dt);
    vel.copy(dir).multiplyScalar(v);
  } else { // hovering, or stopping
    const cy = world.camYaw + p.swing, room = pos.y - T.height(pos.x, pos.z); p.drop = inp.sink ? p.drop + dt : 0; p.lift = Math.max(0, p.lift - dt);
    wish.set(0, inp.jump ? 30 : inp.sink ? -Math.min(22 + 62 * ease(p.drop - 0.8), p.drop < 0.9 ? 3 + room * 1.5 : 200) : p.lift > 0 ? 7 : 0, 0); if (back && v < 26) wish.addScaledVector(fwd(cy, side), -15 * back); if (!back && v < 26) wish.addScaledVector(right(cy, side), inp.moveX * 6);
    if (v > 90 && back > 0.1 && !p.stopped) { p.stopped = true; tell(world, 'stop', p, { speed: v }); } else if (v < 40) p.stopped = false;
    vel.lerp(wish, damp(back > 0.1 && v > 26 ? 8 : 3.2, dt));
  }
  // soft walls behind the bend: neither the edge nor the ceiling is ever touched
  const size = T.size; vel.x = clamp(vel.x, -(pos.x - RIM) * 2.5, (size - RIM - pos.x) * 2.5); vel.z = clamp(vel.z, -(pos.z - RIM) * 2.5, (size - RIM - pos.z) * 2.5); vel.y = Math.min(vel.y, (CEILING - pos.y) * 1.2);

  // barrel roll, as on the jet wing: a tap is one turn with a sidestep, a held key keeps going
  const tap = (inp.pressed.has('action') ? 1 : 0) - (inp.pressed.has('brake') ? 1 : 0), held = (inp.action ? 1 : 0) - (inp.brake ? 1 : 0), left = p.rollTo - p.rollA;
  if (p.prone > 0.5 && (tap && Math.abs(left) < 2.5 || held && held * left > 0.01 && Math.abs(left) < 2)) { if (tap) world.events.emit('roll', { side: tap }); p.rollTo += Math.PI * 2 * (tap || held); }
  if (p.rollTo !== p.rollA) { const l = p.rollTo - p.rollA; p.rollV += (Math.sign(l) * Math.min(Math.abs(l) * 6, 11) - p.rollV) * damp(14, dt); p.rollA += p.rollV * dt; vel.addScaledVector(right(p.yaw, side), p.rollV * 1.8 * dt); if (Math.abs(p.rollTo - p.rollA) < 0.004) p.rollA = p.rollTo = p.rollV = 0; }

  const was = p.last; travel(p, inp, dt, world); v = vel.length(); p.last = v;
  if (was < SOUND && v >= SOUND) { if (!p.boomed) { p.boomed = true; dir.copy(vel).multiplyScalar(1 / v); tell(world, 'boom', p, { speed: v, nx: dir.x, ny: dir.y, nz: dir.z }); } } else if (v < SOUND * 0.8) p.boomed = false;
}

/** Up and away along the look, or as steeply as the slope ahead, the railing in front and the houses behind it ask for; with a wall in his face, round it. */
function leave(p, world, power) {
  const look = world.camYaw + p.swing, T = world.terrain, C = world.collision, { pos } = p, v = 70 + 130 * power, off = C.roof(pos.x, pos.z, pos.y + 12, null) > pos.y + 0.6 ? 0.7 : 1.9; let best = -1, up = 0, way = 0;
  prev.copy(pos); prev.y += off;
  for (const turn of ROUND) {
    const yaw = look + turn, sx = Math.sin(yaw) * CLEAR, sz = Math.cos(yaw) * CLEAR;
    for (let a = clamp(Math.max(REST - world.camPitch, 0.3, steepest(T, pos.x, pos.y + 1, pos.z, yaw, 320, 3) + 0.08), 0.3, 1.45); a < 1.5 && best < 1; a += 0.05) {
      const c = Math.cos(a); axis.set(prev.x + sx * c, prev.y + Math.sin(a) * CLEAR, prev.z + sz * c); const f = C.built ? C.built(prev, axis, 0.7) : 1; if (f > best) { best = f; up = a; way = turn; }
    }
    if (best === 1) break;
  }
  const yaw = look + way, c = Math.cos(up);
  p.vel.set(Math.sin(yaw) * c, Math.sin(up), Math.cos(yaw) * c).multiplyScalar(v); p.up = Math.max(0, up - (REST - world.camPitch)); p.upTo = p.up; p.way = p.wayTo = way; p.feelT = 0.12; air(p); p.surge = 0.35 + 0.95 * power; p.surgeTop = FAST + (SUPER - FAST) * ease(power * 1.3 - 0.2); p.push = 0.2 + 0.2 * power; p.yaw = yaw; p.fast = true;
  tell(world, 'launch', p, { power, nx: p.normal.x, ny: p.normal.y, nz: p.normal.z }); pos.y += off; p.last = v;
}
function air(p) { p.mode = 'fly'; p.onGround = false; p.air = 0; p.wait = ''; p.gather = 0; p.rest = 0; }

function onFoot(p, inp, dt, world) {
  if (p.mode === 'kneel') { p.rest -= dt; if (p.rest <= 0 || p.rest < 0.3 && inp.moveY > 0.5) p.mode = 'ground'; }
  if (p.onGround && !p.wait && (p.mode === 'ground' || p.rest < 0.55)) for (const k of ['jump', 'boost']) if (inp.pressed.has(k)) { p.wait = k; p.gather = 0; p.mode = 'ground'; break; }
  if (p.wait) {
    p.swing -= inp.moveX * 1.4 * dt;
    if (inp[p.wait]) { const was = p.gather; p.gather += dt; if (was < TAP && p.gather >= TAP) tell(world, 'gather', p); if (was < FULL && p.gather >= FULL) tell(world, 'full', p); }
    else if (inp.released.has(p.wait)) { const held = p.gather; if (held < TAP) { air(p); p.vel.y = 7; p.lift = 0.42; tell(world, 'lift', p); } else leave(p, world, clamp((held - TAP) / (FULL - TAP), 0, 1)); return; }
    else { p.wait = ''; if (p.gather >= TAP) tell(world, 'calm', p); p.gather = 0; } // the key went without being let go: focus was lost
  }
  const still = !!p.wait || p.mode === 'kneel'; p.stride = still || inp.moveY <= 0.5 ? 0 : p.stride + dt; foot.moveX = inp.moveX; foot.moveY = inp.moveY; foot.boost = p.stride > 0.8; // a walk turns into a run by itself, since Shift is taken
  walkStep(p, still ? STILL : foot, dt, world, NO_JUMP); p.prompt = null; if (still && p.wait) p.yaw = lerpAngle(p.yaw, world.camYaw + p.swing, damp(7, dt));
  if (!p.onGround && (p.air > 0.22 || p.vel.y < -4)) { const { x, y, z } = p.vel; air(p); p.vel.set(x * 0.5, y * 0.3, z * 0.5); } // over an edge he simply stands in the air
}

function show(p, dt, world) {
  const { vel } = p, v = p.vis, speed = vel.length(), hs = Math.hypot(vel.x, vel.z), flying = p.mode === 'fly', before = p.yaw;
  v.anchor = 'feet'; v.gear = 'hero'; v.boost = flying ? p.push : 0; v.tuck = clamp(p.gather / FULL, 0, 1); v.prox = clamp(p.sling, 0, 1);
  if (!flying) {
    p.prone = p.flare = p.bank = 0; if (p.wait && p.gather > TAP * 0.5) { v.pose = 'heroGather'; v.anim = null; } else if (p.mode === 'kneel') { v.pose = 'heroKneel'; v.anim = null; v.brake = clamp(p.rest * 2.4, 0, 1); }
    frameQuat(p.quat, p.yaw); world.agl = Math.max(0, p.onGround ? 0 : p.pos.y - world.terrain.height(p.pos.x, p.pos.z)); return;
  }
  const led = hs > 5 && (speed > 26 || vel.x * Math.sin(world.camYaw) + vel.z * Math.cos(world.camYaw) > 0); // backing away he still faces the way he looks
  p.yaw = lerpAngle(p.yaw, led ? Math.atan2(vel.x, vel.z) : world.camYaw + p.swing, damp(led ? 14 : 5, dt));
  const easing = speed - p.shown; p.shown += easing * damp(10, dt); // falling speed throws the body upright, feet first, cape forward
  p.flare += (clamp(easing * -0.012, 0, 1) - p.flare) * damp(easing < -4 ? 16 : 4, dt); p.bank += (clamp(-wrap(p.yaw - before) / Math.max(dt, 1e-3) * Math.min(1, speed / 40) * 0.7, -1, 1) - p.bank) * damp(5, dt);
  p.prone += ((p.daze > 0 ? 0.2 : clamp((speed - 12) / 26, 0, 1) * (1 - p.flare)) - p.prone) * damp(p.push > 0.3 ? 11 : 6, dt);
  frameQuat(p.quat, p.yaw, undefined, 0, -0.55 * p.flare + (p.daze > 0 ? -0.5 * p.daze : 0));
  if (p.prone > 0.01 && speed > 0.5) {
    dir.copy(vel).multiplyScalar(1 / speed); front.set(0, -1, 0).addScaledVector(right(p.yaw, side), -p.bank * 1.3); if (Math.abs(dir.y) > 0.97) front.addScaledVector(fwd(p.yaw, side), Math.sign(dir.y));
    axesQuat(q2, dir, front); p.quat.slerp(q2, ease(p.prone)); if (p.rollA) p.quat.premultiply(q2.setFromAxisAngle(dir, p.rollA));
  }
  world.agl = Math.max(0, p.pos.y - g.d); v.pose = p.prone > 0.45 ? 'heroFly' : 'heroHover'; v.anim = null; v.pivot = HIP; v.airTime = p.air; v.predictedAir = p.air + 9; v.edge = p.bank; v.brake = clamp(p.flare, 0, 1);
}

export const supersonic = {
  id: 'supersonic', name: 'Supersonic', key: '7',
  hint: 'Space tap to lift off · hold Space or Shift, let go to launch · W fly · Shift supersonic · S stop · Q/E roll · C down',
  camera: { dist: 7, height: 1.1, fov: 62, fovKick: 0.02 },
  enter(p, world) {
    p.sportId = 'supersonic'; p.vis.gear = 'hero'; p.wait = ''; p.slung = p.stopped = p.fast = false; p.stun = p.gather = p.swing = p.way = p.wayTo = p.up = p.upTo = p.sling = p.slingTo = p.feelT = p.rush = p.push = p.heat = p.surge = p.drop = p.lift = p.daze = p.rest = p.stride = p.scrape = p.low = p.air = p.rollA = p.rollTo = p.rollV = p.bank = p.flare = 0;
    p.surgeTop = SUPER; const v = p.vel.length(); if (v > SUPER) p.vel.multiplyScalar(SUPER / v); p.shown = p.last = Math.min(v, SUPER); p.boomed = v > SOUND; p.prone = clamp((v - 12) / 26, 0, 1); world.carve = 0;
    if (!p.onGround && p.pos.y - world.terrain.height(p.pos.x, p.pos.z) > 2.5) air(p); else p.mode = 'ground';
  },
  leave(p, world, id) { tame(p, id); },
  update(p, inp, dt, world) {
    resetVis(p, dt); if (p.stun > 0) { if (tumble(p, inp, dt, world)) return; p.mode = p.onGround ? 'ground' : 'fly'; } // only a train can do that
    if (p.mode === 'fly') fly(p, inp, dt, world); else onFoot(p, inp, dt, world);
    show(p, dt, world);
  },
  stat(p, world) { return p.onGround ? 'Space to lift off' : `${Math.round(world.agl)} m above ground`; },
};
