// The chase camera. It frames each sport on purpose: it looks where the rider is going, rolls gently into carves, sinks on landings,
// drops low in a tuck, backs off in the air and under the canopy, and keeps clear of ground, trees and walls.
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
    this._dir = new V(); this._p = new V(); this._focus = new V(); this._look = new V(); this._ahead = new V(); this._d = new V();
  }
  snap(player) {
    this.target.copy(player.pos); this.last.copy(player.pos); this.vel.copy(player.vel); this.yaw = player.yaw; this.sinceLook = 10; this.yawRate = 0; this.clear = 1; this.air = this.fall = 0;
    for (const s of [this.roll, this.lift, this.boom, this.dip, this.lx, this.ly, this.lz]) s.x = s.v = 0; this.cut = true;
  }

  update(dt, player, input, hints, world) {
    dt = Math.max(dt, 1e-4); this.time += dt; input ||= IDLE; const vis = player.vis || {}, pose = vis.pose, calm = still && still.matches ? 0.25 : 1, k = (r) => damp(r, dt);
    if (input.lookX || input.lookY) this.sinceLook = 0; else this.sinceLook += dt;
    this.yaw -= input.lookX; this.pitch = clamp(this.pitch + input.lookY, -1.35, 1.45); this.zoom = clamp(this.zoom * (1 + input.wheel * 0.12), 0.45, 4);

    // --- where the rider is and how it moves, taken from what is drawn: no lag at speed, no drift while paused
    const d = this._d.subVectors(player.pos, this.last); this.last.copy(player.pos);
    if (d.length() > 60 && d.length() / dt > 500) { this.target.copy(player.pos); this.vel.copy(player.vel); this.cut = true; } else { this.vel.lerp(d.multiplyScalar(1 / dt), k(9)); this.target.addScaledVector(this.vel, dt); }
    const p = this._p.copy(player.pos), crashed = !!vis.crash || pose === 'tumble'; this.crash += ((crashed ? 1 : 0) - this.crash) * k(crashed ? 6 : 2.5);
    if (link.rider && this.crash > 0.01) p.lerp(this._look.copy(link.rider.worldHip).add(link.rider.root.position).setY(link.rider.worldHip.y + link.rider.root.position.y - 0.7), this.crash); // follow the body, not the simulation
    this.target.x += (p.x - this.target.x) * k(20); this.target.z += (p.z - this.target.z) * k(20); this.target.y += (p.y - this.target.y) * k(player.onGround ? 13 : 22); // terrain chatter is softened a little
    const speed = this.vel.length(), hs = Math.hypot(this.vel.x, this.vel.z), airborne = vis.airTime ?? (player.onGround ? 0 : player.air ?? 0), slide = pose === 'ski' || pose === 'board';
    const flying = slide && airborne > 0.12; this.air += ((flying ? clamp(airborne * 1.4, 0, 1) : 0) - this.air) * k(flying ? 3.5 : 2.6); if (flying) this.fall = Math.min(this.fall, this.vel.y);
    if (!flying && this.fall < -2.5) { this.dip.v -= Math.min(5, -this.fall * 0.28) * calm; this.fall = 0; } else if (!flying) this.fall = 0;

    // --- framing for the moment
    const tuck = slide ? vis.tuck ?? clamp(((vis.params?.crouch ?? 0.3) - 0.45) * 2, 0, 1) : 0, chute = pose === 'chute', wing = pose === 'wing', jet = pose === 'superman', boost = vis.boost || 0, agl = world ? player.pos.y - this.terrain.height(player.pos.x, player.pos.z) : 0;
    let dist = hints.dist ?? 6, height = hints.height ?? 1.5, fov = hints.fov ?? 60, ahead = 0.16, stiff = 4;
    if (slide) { dist = dist * 0.76 - 0.8 * tuck + 1.7 * this.air + clamp(speed * 0.012, 0, 0.5); height += -0.5 * tuck + 0.25 * this.air; ahead = 0.2 + 0.1 * tuck; }
    else if (chute) { dist = 12; height = 3.2; stiff = 1.6; ahead = 0.1; }
    else if (wing) { dist = dist * 0.66 + clamp((speed - 35) * 0.03, 0, 1); ahead = 0.1; }
    else if (jet) { dist = 5.6 + clamp(speed * 0.008, 0, 1.6); ahead = 0.02; }
    else if (pose === 'pogo') { dist += clamp(agl * 0.06, 0, 5); ahead = 0.12; }
    if (this.crash > 0.01) { dist = dist + (5.2 - dist) * this.crash; height = height + (0.9 - height) * this.crash; ahead *= 1 - this.crash; }
    fov += Math.min(16, speed * (hints.fovKick ?? 0.16) * 0.75) + boost * 5 + tuck * 3 - this.crash * 4;
    if (this.cut) { this.dist.x = dist * this.zoom; this.height.x = height; this.fov.x = fov; this.dist.v = this.height.v = this.fov.v = 0; }
    spring(this.dist, dist * this.zoom, stiff, dt); spring(this.height, height, stiff + 1, dt); spring(this.fov, clamp(fov, 40, 82), 3.5, dt); spring(this.dip, 0, 9, dt);

    // --- swing round behind the direction of travel once the player lets go of the mouse
    if (hints.autoYaw != null && this.sinceLook > 1.4 && !crashed) {
      const w = (hints.autoRate ?? 2) * 1.5 * smooth(this.sinceLook, 1.4, 2.6), e = wrap(this.yaw - hints.autoYaw), q = (this.yawRate + w * e) * dt, x = Math.exp(-w * dt); this.yawRate = (this.yawRate - w * q) * x; this.yaw = hints.autoYaw + (e + q) * x;
      if (hints.autoPitch != null) this.pitch += ((chute ? clamp(hints.autoPitch, 0.02, 0.3) : hints.autoPitch - 0.07 * tuck) - this.pitch) * k(1.6);
    } else this.yawRate = 0;

    // --- boom: focus point above the rider, camera behind it
    const pitch = clamp(this.pitch + this.boom.x, -1.4, 1.5), cp = Math.cos(pitch), dir = this._dir.set(-Math.sin(this.yaw) * cp, Math.sin(pitch), -Math.cos(this.yaw) * cp), focus = this._focus.copy(this.target); focus.y += this.height.x + this.dip.x * 0.35;
    const here = this._probe(focus, dir, this.dist.x, world), soon = hs > 6 ? this._probe(this._ahead.copy(focus).addScaledVector(this.vel, 0.3), dir, this.dist.x, world) : here, goal = Math.min(here, soon);
    spring(this.boom, goal < 0.7 && this.pitch < 0.8 ? 0.32 * (1 - goal) / 0.3 * 0.6 : 0, 2.5, dt); // blocked: rise over the obstacle first
    this.clear += (goal - this.clear) * k(goal < this.clear ? 11 : 2.2); if (this.cut) this.clear = here; this.clear = Math.min(this.clear, here);
    const c = this.camera, reach = Math.max(0.6, this.dist.x * this.clear), pos = c.position.copy(focus).addScaledVector(dir, reach);
    const floor = Math.max(this.terrain.height(pos.x, pos.z), this.terrain.height(pos.x + this.vel.x * 0.12, pos.z + this.vel.z * 0.12)) + 0.65, need = Math.max(0, floor - pos.y); if (need > this.lift.x || this.cut) { this.lift.x += (need - this.lift.x) * (this.cut ? 1 : k(16)); this.lift.v = 0; } else spring(this.lift, need, 5, dt);
    pos.y += this.lift.x; pos.y = Math.max(pos.y, this.terrain.height(pos.x, pos.z) + 0.38); pos.y += this.dip.x * 0.4;

    // --- look a little ahead along the velocity, so turns open up before the rider reaches them
    const side = -(this.vel.x * Math.cos(this.yaw) - this.vel.z * Math.sin(this.yaw)), lead = this.sinceLook > 1 ? 1 : 0, m = clamp(speed * ahead, 0, 5) / Math.max(speed, 1) * lead;
    spring(this.lx, this.vel.x * m, 5, dt); spring(this.ly, clamp(this.vel.y * m * 0.6, -2.5, 1.2), 4, dt); spring(this.lz, this.vel.z * m, 5, dt);
    const look = this._look.set(focus.x + this.lx.x, focus.y + this.ly.x, focus.z + this.lz.x); if (look.distanceToSquared(pos) < 0.5) look.copy(focus);

    // --- horizon: a few degrees into a carve, more with the wing, always eased
    const edge = clamp(vis.edge ?? -(vis.params?.lean ?? 0) / 0.6, -1, 1), bank = slide && !flying ? edge * 0.1 * clamp(speed / 16, 0, 1) : wing ? clamp(vis.edge ?? player.roll ?? 0, -1, 1) * 0.26 : jet ? clamp(vis.edge ?? -(player.bank ?? 0), -1, 1) * 0.2 : chute ? clamp(vis.edge ?? player.roll ?? 0, -1, 1) * 0.08 : 0;
    spring(this.roll, (bank + clamp(side * 0.002, -0.03, 0.03)) * calm * (1 - this.crash), 3.6, dt);
    c.up.set(0, 1, 0); c.lookAt(look); if (Math.abs(this.roll.x) > 1e-4) c.rotateZ(-this.roll.x);
    if (this.shake > 0.002) { const a = this.shake * 0.05 * calm, t = this.time; c.rotateX(a * (Math.sin(t * 61) + 0.5 * Math.sin(t * 97 + 1))); c.rotateY(a * 0.7 * (Math.sin(t * 53 + 2) + 0.5 * Math.sin(t * 89))); this.shake *= Math.exp(-7 * dt); }
    if (Math.abs(c.fov - this.fov.x) > 0.02) { c.fov = this.fov.x; c.updateProjectionMatrix(); }
    c.updateMatrixWorld(); this.cut = false;
    if (link.rider) link.rider.root.visible = pos.distanceToSquared(focus) > 0.8; // pressed right against a wall: look past the rider, not from inside it
  }

  /** Fraction of the boom that is clear. A slope only lifts the camera (see floor); a cliff or a roof edge in the way shortens the boom. */
  _probe(from, dir, dist, world) {
    let f = 1; const T = this.terrain; for (let i = 1; i <= 8; i++) { const d = dist * i / 8, x = from.x + dir.x * d, z = from.z + dir.z * d; if (from.y + dir.y * d < T.height(x, z) - 3) { f = (i - 1) / 8; break; } }
    if (world?.collision) f = Math.min(f, world.collision.segment(from, this._d.copy(from).addScaledVector(dir, dist), 0.45));
    return clamp(f * dist < 1 ? 1 / dist : f, 0.08, 1);
  }
}
