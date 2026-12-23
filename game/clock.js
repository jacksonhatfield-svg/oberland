// Fixed-rate physics with interpolated drawing: the simulation always advances in 1/120 s steps, whatever the display does.
import * as THREE from 'three';

export const STEP = 1 / 120;
const MAX_STEPS = 12; // never simulate more than 0.1 s per frame: a long hitch slows time instead of spiralling

export class FixedClock {
  /** `body` is { pos, quat }; `view` receives the pose to draw. */
  constructor(body, view) { this.body = body; this.view = view; this.p0 = new THREE.Vector3(); this.q0 = new THREE.Quaternion(); this.acc = 0; this.reset(); }
  /** Forget the previous pose, after a teleport or a rewind. */
  reset() { this.p0.copy(this.body.pos); this.q0.copy(this.body.quat); this.acc = 0; this.view.pos.copy(this.p0); this.view.quat.copy(this.q0); }
  advance(dt, step) {
    this.acc += dt; let n = Math.floor(this.acc / STEP + 1e-6);
    if (n > MAX_STEPS) { this.acc = STEP * MAX_STEPS; n = MAX_STEPS; }
    for (let i = 0; i < n; i++) { this.p0.copy(this.body.pos); this.q0.copy(this.body.quat); step(STEP); }
    this.acc = Math.max(0, this.acc - n * STEP);
    this.blend(); return n;
  }
  blend() {
    const { pos, quat, vel } = this.body, a = Math.min(1, this.acc / STEP);
    // a step longer than the velocity explains is a jump cut, not motion
    const reach = 2 + vel.length() * STEP * 4;
    if (this.p0.distanceToSquared(pos) > reach * reach) { this.p0.copy(pos); this.q0.copy(quat); }
    this.view.pos.lerpVectors(this.p0, pos, a); this.view.quat.slerpQuaternions(this.q0, quat, a);
  }
}
