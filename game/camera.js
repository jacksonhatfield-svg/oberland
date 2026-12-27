// The chase camera. It frames each sport on purpose: it looks where the rider is going, rolls gently into carves, sinks on landings,
// drops low in a tuck and close to the snow as the speed grows, backs off in the air and under the canopy, and keeps clear of ground, trees and walls.
// While the player is carried (world.riding), its camera object asks for one of two other views:
//  - a vehicle: { id, quat, yaw, local, focus, box, look, dist, fov, near, outside }. The eye stays inside `box` (vehicle frame: x0, x1, y0, y1, z0, z1),
//    behind `focus` and opposite to where the player looks; the look turns with the vehicle. `local` is where the player stands in that frame. `outside` follows from the open air instead.
//  - a seat: { eye, target, blend }. World points: where the camera rests and what it looks at at first; it gets there in `blend` seconds. The mouse looks around from the eye. Without an eye the chase camera carries on.
import * as THREE from 'three';
import { link } from './character.js';

const V = THREE.Vector3, clamp = THREE.MathUtils.clamp, damp = (rate, dt) => 1 - Math.exp(-rate * dt), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), smooth = THREE.MathUtils.smoothstep;
/** Exact critically damped spring; s = { x, v }. Behaves the same at 30, 60 or 120 Hz. */
const spring = (s, target, w, dt) => { const d = s.x - target, q = (s.v + w * d) * dt, e = Math.exp(-w * dt); s.v = (s.v - w * q) * e; return (s.x = target + (d + q) * e); };
const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)');
const IDLE = { lookX: 0, lookY: 0, wheel: 0 };

export class ChaseCamera {
  constructor(camera, terrain) {
    this.camera = camera; this.terrain = terrain; this.yaw = Math.PI / 2; this.pitch = 0.22; this.zoom = 1; this.sinceLook = 10; this.shake = 0; this.time = 0;
    this.target = new V(); this.vel = new V(); this.last = new V(); this.yawRate = 0;
    const s = (x) => ({ x, v: 0 }); this.dist = s(6); this.height = s(1.5); this.fov = s(60); this.roll = s(0); this.lift = s(0); this.boom = s(0); this.dip = s(0); this.clear = 1; this.air = 0; this.fall = 0; this.crash = 0; this.lx = s(0); this.ly = s(0); this.lz = s(0);
    this._dir = new V(); this._p = new V(); this._focus = new V(); this._look = new V(); this._ahead = new V(); this._d = new V(); this._l = new V(); this._q = new THREE.Quaternion();
    this.ride = null; this.rideYaw = 0; this.near = camera.near; this.seat = 0; this.from = new V();
  }
  snap(player) {
    this.target.copy(player.pos); this.last.copy(player.pos); this.vel.copy(player.vel); this.yaw = player.yaw; this.sinceLook = 10; this.yawRate = 0; this.clear = 1; this.air = this.fall = 0;
    for (const s of [this.roll, this.lift, this.boom, this.dip, this.lx, this.ly, this.lz]) s.x = s.v = 0; this.cut = true; this.ride = null;
  }

  update(dt, player, input, hints, world) {
    dt = Math.max(dt, 1e-4); this.time += dt; input ||= IDLE; const vis = player.vis || {}, pose = vis.pose, calm = still && still.matches ? 0.25 : 1, k = (r) => damp(r, dt);
    if (input.lookX || input.lookY) this.sinceLook = 0; else this.sinceLook += dt;
    this.yaw -= input.lookX; this.pitch = clamp(this.pitch + input.lookY, -1.35, 1.45); this.zoom = clamp(this.zoom * (1 + input.wheel * 0.12), 0.45, 4);

    // --- carried: turn with the vehicle, and sit inside it unless asked to look from outside
    if (hints.box) {
      if (this.ride !== hints.id) { this.ride = hints.id; this.yaw = hints.yaw + hints.look[0]; this.pitch = hints.look[1]; this.zoom = 1; this.cut = true; this.out = !!hints.outside; } else this.yaw += wrap(hints.yaw - this.rideYaw);
      if (this.out !== !!hints.outside) { this.out = !!hints.outside; this.cut = true; this.last.copy(player.pos); this.target.copy(player.pos); this.vel.copy(player.vel); this.pitch = this.out ? 0.16 : hints.look[1]; }
      this.rideYaw = hints.yaw; if (!this.out) return this._inside(player, hints);
    } else if (hints.eye) return this._seated(dt, player, hints);
    else if (this.ride) { this.ride = null; this.cut = true; this.last.copy(player.pos); this.target.copy(player.pos); this.vel.copy(player.vel); }
    if (this.camera.near !== this.near) { this.camera.near = this.near; this.camera.updateProjectionMatrix(); }

    // --- where the rider is and how it moves, taken from what is drawn: no lag at speed, no drift while paused
    const d = this._d.subVectors(player.pos, this.last); this.last.copy(player.pos);
    if (d.length() > 60 && d.length() / dt > 500) { this.target.copy(player.pos); this.vel.copy(player.vel); this.cut = true; } else { this.vel.lerp(d.multiplyScalar(1 / dt), k(9)); this.target.addScaledVector(this.vel, dt); }
    const p = this._p.copy(player.pos), crashed = !!vis.crash || pose === 'tumble'; this.crash += ((crashed ? 1 : 0) - this.crash) * k(crashed ? 6 : 2.5);
    if (link.rider && this.crash > 0.01) p.lerp(this._look.copy(link.rider.worldHip).add(link.rider.root.position).setY(link.rider.worldHip.y + link.rider.root.position.y - 0.7), this.crash); // follow the body, not the simulation
    this.target.x += (p.x - this.target.x) * k(20); this.target.z += (p.z - this.target.z) * k(20); this.target.y += (p.y - this.target.y) * k(player.onGround ? 13 : 22); // terrain chatter is softened a little
    const speed = this.vel.length(), hs = Math.hypot(this.vel.x, this.vel.z), airborne = vis.airTime ?? (player.onGround ? 0 : player.air ?? 0), slide = pose === 'ski' || pose === 'board';
    const flying = slide && airborne > 0.12; this.air += ((flying ? clamp(airborne * 1.4, 0, 1) : 0) - this.air) * k(flying ? 3.5 : 2.6); if (flying) this.fall = Math.min(this.fall, this.vel.y);
    if (!flying && this.fall < -2.5) { this.dip.v -= Math.min(15, -this.fall * 0.9) * calm; this.fall = 0; } else if (!flying) this.fall = 0;

    // --- framing for the moment
    const tuck = slide ? vis.tuck ?? clamp(((vis.params?.crouch ?? 0.3) - 0.45) * 2, 0, 1) : 0, chute = pose === 'chute', wing = pose === 'wing', jet = pose === 'superman', boost = vis.boost || 0, agl = world ? player.pos.y - this.terrain.height(player.pos.x, player.pos.z) : 0, pace = slide ? smooth(speed, 10, 32) * (1 - this.air) : 0;
    let dist = hints.dist ?? 6, height = hints.height ?? 1.5, fov = hints.fov ?? 60, ahead = 0.16, stiff = 4;
    if (slide) { dist = dist * 0.76 - 0.8 * tuck + 1.7 * this.air + clamp(speed * 0.012, 0, 0.5); height += -0.4 * tuck + 0.25 * this.air - 0.4 * pace - 0.14 * Math.abs(vis.edge ?? 0) * clamp(vis.load ?? 0, 0, 1.2); dist -= 0.5 * pace; fov += 6 * pace; ahead = 0.2 + 0.1 * tuck; }
    else if (chute) { dist = 12; height = 3.2; stiff = 1.6; ahead = 0.1; }
    else if (wing) { dist = dist * 0.66 + clamp((speed - 35) * 0.03, 0, 1); ahead = 0.1; }
    else if (jet) { dist = 5.6 + clamp(speed * 0.008, 0, 1.6); ahead = 0.02; }
    else if (pose === 'pogo') { dist += clamp(agl * 0.06, 0, 5); ahead = 0.12; }
    if (this.crash > 0.01) { dist = dist + (5.2 - dist) * this.crash; height = height + (0.9 - height) * this.crash; ahead *= 1 - this.crash; }
    fov += Math.min(16, speed * (hints.fovKick ?? 0.16) * 0.75) + boost * 5 + tuck * 3 - this.crash * 4;
    if (this.cut) { this.dist.x = dist * this.zoom; this.height.x = height; this.fov.x = fov; this.dist.v = this.height.v = this.fov.v = 0; }
    spring(this.dist, dist * this.zoom, stiff, dt); spring(this.height, height, stiff + 1, dt); spring(this.fov, clamp(fov, 40, 82), 3.5, dt); spring(this.dip, 0, 9, dt);

    // --- swing round behind the direction of travel once the player lets go of the mouse
    if (hints.autoYaw != null && !hints.box && this.sinceLook > 1.4 && !crashed) {
      const w = (hints.autoRate ?? 2) * 1.5 * smooth(this.sinceLook, 1.4, 2.6), e = wrap(this.yaw - hints.autoYaw), q = (this.yawRate + w * e) * dt, x = Math.exp(-w * dt); this.yawRate = (this.yawRate - w * q) * x; this.yaw = hints.autoYaw + (e + q) * x;
      if (hints.autoPitch != null) this.pitch += ((chute ? clamp(hints.autoPitch, 0.02, 0.3) : hints.autoPitch - 0.05 * tuck - 0.05 * pace) - this.pitch) * k(1.6);
    } else this.yawRate = 0;

    // --- boom: focus point above the rider, camera behind it
    const pitch = clamp(this.pitch + this.boom.x, -1.4, 1.5), cp = Math.cos(pitch), dir = this._dir.set(-Math.sin(this.yaw) * cp, Math.sin(pitch), -Math.cos(this.yaw) * cp), focus = this._focus.copy(this.target); focus.y += this.height.x + this.dip.x * 0.35;
    const here = this._probe(focus, dir, this.dist.x, world), soon = hs > 6 ? this._probe(this._ahead.copy(focus).addScaledVector(this.vel, 0.3), dir, this.dist.x, world) : here, goal = Math.min(here, soon);
    spring(this.boom, goal < 0.7 && this.pitch < 0.8 ? 0.32 * (1 - goal) / 0.3 * 0.6 : 0, 2.5, dt); // blocked: rise over the obstacle first
    this.clear += (goal - this.clear) * k(goal < this.clear ? 11 : 2.2); if (this.cut) this.clear = here; this.clear = Math.min(this.clear, here);
    const c = this.camera, reach = Math.max(0.6, this.dist.x * this.clear), pos = c.position.copy(focus).addScaledVector(dir, reach);
    const floor = Math.max(this.terrain.height(pos.x, pos.z), this.terrain.height(pos.x + this.vel.x * 0.12, pos.z + this.vel.z * 0.12)) + 0.65, need = Math.max(0, floor - pos.y); if (need > this.lift.x || this.cut) { this.lift.x += (need - this.lift.x) * (this.cut ? 1 : k(16)); this.lift.v = 0; } else spring(this.lift, need, 5, dt);
    pos.y += this.lift.x; { const T = this.terrain, w = 0.9; pos.y = Math.max(pos.y, T.height(pos.x, pos.z) + 0.38, Math.max(T.height(pos.x + w, pos.z), T.height(pos.x - w, pos.z), T.height(pos.x, pos.z + w), T.height(pos.x, pos.z - w)) + 0.2); } pos.y += this.dip.x * 0.4; // clear of a steep bank beside it as well

    // --- look a little ahead along the velocity, so turns open up before the rider reaches them
    const side = -(this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw)), lead = this.sinceLook > 1 ? 1 : 0, m = clamp(speed * ahead, 0, 5) / Math.max(speed, 1) * lead;
    spring(this.lx, this.vel.x * m, 5, dt); spring(this.ly, clamp(this.vel.y * m * 0.6, -2.5, 1.2), 4, dt); spring(this.lz, this.vel.z * m, 5, dt);
    const look = this._look.set(focus.x + this.lx.x, focus.y + this.ly.x, focus.z + this.lz.x); if (look.distanceToSquared(pos) < 0.5) look.copy(focus);

    // --- horizon: a few degrees into a carve, more with the wing, always eased
    const edge = clamp(vis.edge ?? 0, -1, 1) * (vis.switch ? -1 : 1), bank = slide && !flying ? edge * 0.15 * clamp(speed / 16, 0, 1) : wing ? edge * 0.26 : jet ? edge * 0.2 : chute ? edge * 0.08 : 0;
    spring(this.roll, (bank + clamp(side * 0.002, -0.03, 0.03)) * calm * (1 - this.crash), 3.6, dt);
    c.up.set(0, 1, 0); c.lookAt(look); if (Math.abs(this.roll.x) > 1e-4) c.rotateZ(-this.roll.x);
    if (this.shake > 0.002) { const a = this.shake * 0.05 * calm, t = this.time; c.rotateX(a * (Math.sin(t * 61) + 0.5 * Math.sin(t * 97 + 1))); c.rotateY(a * 0.7 * (Math.sin(t * 53 + 2) + 0.5 * Math.sin(t * 89))); this.shake *= Math.exp(-7 * dt); }
    if (Math.abs(c.fov - this.fov.x) > 0.02) { c.fov = this.fov.x; c.updateProjectionMatrix(); }
    c.updateMatrixWorld(); this.cut = false;
    if (link.rider) link.rider.root.visible = pos.distanceToSquared(focus) > 0.8; // pressed right against a wall: look past the rider, not from inside it
  }

  _lens(fov, near) { const c = this.camera; if (Math.abs(c.fov - fov) > 0.02 || c.near !== near) { c.fov = fov; c.near = near; c.updateProjectionMatrix(); } this.fov.x = fov; this.fov.v = 0; }

  /** Inside a vehicle: from the focus, back against the view until a wall, so the whole width of the windows is in the picture. */
  _inside(player, hints) {
    const c = this.camera, cp = Math.cos(this.pitch), f = this._dir.set(Math.sin(this.yaw) * cp, -Math.sin(this.pitch), Math.cos(this.yaw) * cp), l = this._l.copy(f).applyQuaternion(this._q.copy(hints.quat).invert()), [fx, fy, fz] = hints.focus, b = hints.box;
    let t = hints.dist * this.zoom; const wall = (v, p, lo, hi) => { if (v > 1e-4) t = Math.min(t, (p - lo) / v); else if (v < -1e-4) t = Math.min(t, (p - hi) / v); };
    wall(l.x, fx, b[0], b[1]); wall(l.y, fy, b[2], b[3]); wall(l.z, fz, b[4], b[5]); t = Math.max(0, t);
    const p = c.position.set(fx - l.x * t, fy - l.y * t, fz - l.z * t).sub(hints.local).applyQuaternion(hints.quat).add(player.pos); p.y = Math.max(p.y, hints.open ? this.terrain.height(p.x, p.z) + 0.5 : -1e9);
    this._lens(hints.fov * (this.zoom < 1 ? 0.6 + 0.4 * this.zoom : 1), hints.near); c.up.set(0, 1, 0); c.lookAt(this._look.copy(p).add(f)); c.updateMatrixWorld(); this.last.copy(player.pos); this.target.copy(player.pos); this.vel.copy(player.vel); this.roll.x = this.roll.v = 0;
    if (link.rider) link.rider.root.visible = this._look.copy(player.pos).setY(player.pos.y + hints.head).distanceToSquared(p) > 0.3; // never from inside the head
  }

  /** In a chair somewhere: glide to the given eye, then look around from it. */
  _seated(dt, player, hints) {
    const c = this.camera, d = this._dir.copy(hints.target || player.pos).sub(hints.eye), flat = Math.max(1e-3, Math.hypot(d.x, d.z));
    if (this.ride !== hints.eye) { this.ride = hints.eye; this.seat = 0; this.from.copy(c.position); this.yaw0 = this.yaw; this.pitch0 = this.pitch; this.sinceLook = 10; }
    const was = this.seat; this.seat = Math.min(1, this.seat + dt / Math.max(0.05, hints.blend ?? 1.2)); const k = this.seat * this.seat * (3 - 2 * this.seat);
    if (was < 1) { this.yaw = this.yaw0 + wrap(Math.atan2(d.x, d.z) - this.yaw0) * k; this.pitch = this.pitch0 + (-Math.atan2(d.y, flat) - this.pitch0) * k; }
    this.pitch = clamp(this.pitch, -1.2, 1.2); const cp = Math.cos(this.pitch), p = c.position.lerpVectors(this.from, hints.eye, k); if (k < 1) p.y = Math.max(p.y, this.terrain.height(p.x, p.z) + 0.4);
    spring(this.fov, clamp((hints.fov ?? 55) * Math.min(1.15, 0.5 + 0.5 * this.zoom), 25, 75), 4, dt); this._lens(this.fov.x, 0.12); c.up.set(0, 1, 0); c.lookAt(this._look.set(p.x + Math.sin(this.yaw) * cp, p.y - Math.sin(this.pitch), p.z + Math.cos(this.yaw) * cp)); c.updateMatrixWorld();
    this.last.copy(player.pos); this.target.copy(player.pos); this.vel.set(0, 0, 0); if (link.rider) link.rider.root.visible = true;
  }

  /** Fraction of the boom that is clear. A slope only lifts the camera (see floor); a cliff, a wall or a roof in the way shortens the boom. */
  _probe(from, dir, dist, world) {
    let f = 1; const T = this.terrain; for (let i = 1; i <= 8; i++) { const d = dist * i / 8, x = from.x + dir.x * d, z = from.z + dir.z * d; if (from.y + dir.y * d < T.height(x, z) - 3) { f = (i - 1) / 8; break; } }
    f = world.collision.built(from, this._d.copy(from).addScaledVector(dir, dist), 0.45, f); // trees need no avoiding: crowns dissolve around the lens
    return clamp(f * dist < 1 ? 1 / dist : f, 0.08, 1);
  }
}
