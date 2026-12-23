// A wipeout: fifteen points joined by sticks (verlet), thrown with the rider's speed and allowed to bounce and slide on the snow.
import * as THREE from 'three';
import { K } from './poses.js';

const V = THREE.Vector3, clamp = THREE.MathUtils.clamp;
// joints that become points; the pelvis and chest are the midpoints that hold the box together
const P = ['Hips', 'Neck', 'Head', 'LeftArm', 'RightArm', 'LeftForeArm', 'RightForeArm', 'LeftHand', 'RightHand', 'LeftUpLeg', 'RightUpLeg', 'LeftLeg', 'RightLeg', 'LeftFoot', 'RightFoot'], I = Object.fromEntries(P.map((n, i) => [n, i]));
const STICKS = [['Hips', 'Neck'], ['LeftArm', 'RightArm'], ['LeftUpLeg', 'RightUpLeg'], ['Hips', 'LeftUpLeg'], ['Hips', 'RightUpLeg'], ['Neck', 'LeftArm'], ['Neck', 'RightArm'], ['LeftArm', 'LeftUpLeg'], ['RightArm', 'RightUpLeg'], ['LeftArm', 'RightUpLeg'], ['RightArm', 'LeftUpLeg'], ['Neck', 'Head'],
  ['LeftArm', 'LeftForeArm'], ['LeftForeArm', 'LeftHand'], ['RightArm', 'RightForeArm'], ['RightForeArm', 'RightHand'], ['LeftUpLeg', 'LeftLeg'], ['LeftLeg', 'LeftFoot'], ['RightUpLeg', 'RightLeg'], ['RightLeg', 'RightFoot']];
const APART = [['Head', 'LeftArm', 0.2], ['Head', 'RightArm', 0.2], ['LeftHand', 'Hips', 0.24], ['RightHand', 'Hips', 0.24], ['LeftHand', 'LeftArm', 0.2], ['RightHand', 'RightArm', 0.2], ['LeftFoot', 'LeftUpLeg', 0.32], ['RightFoot', 'RightUpLeg', 0.32], ['LeftLeg', 'Neck', 0.36], ['RightLeg', 'Neck', 0.36], ['LeftFoot', 'RightFoot', 0.18], ['LeftLeg', 'RightLeg', 0.2], ['LeftHand', 'RightHand', 0.16], ['LeftForeArm', 'Neck', 0.22], ['RightForeArm', 'Neck', 0.22]];
const SIZE = { Hips: 0.13, Neck: 0.13, Head: 0.13, LeftUpLeg: 0.12, RightUpLeg: 0.12, LeftArm: 0.1, RightArm: 0.1 };
const _a = new V(), _b = new V(), _c = new V(), _x = new V(), _y = new V(), _z = new V(), _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _i = new THREE.Quaternion();
const STEP = 1 / 120;

export class Ragdoll {
  constructor(rider) {
    this.rider = rider; this.p = P.map(() => new V()); this.o = P.map(() => new V()); this.l = P.map(() => new V()); this.r = P.map((n) => SIZE[n] || 0.06); this.acc = 0; this.g = new V(); this.k = new V();
    this.sticks = STICKS.map(([a, b]) => [I[a], I[b], rider.rest[a].distanceTo(rider.rest[b])]); this.apart = APART.map(([a, b, d]) => [I[a], I[b], d]);
  }
  start(vis, crash) {
    const R = this.rider, speed = clamp(R.vel.length(), 3, 30), spin = clamp(speed * 0.32, 2, 7); _z.copy(R.vel).normalize(); if (_z.lengthSq() < 0.5) _z.set(0, 0, 1); _x.crossVectors(new V(0, 1, 0), _z).normalize(); if (_x.lengthSq() < 0.5) _x.set(1, 0, 0);
    _x.addScaledVector(_z, (Math.random() - 0.5) * 0.9).normalize(); const c = R.bones.Hips.getWorldPosition(_c);
    P.forEach((n, i) => { R.bones[n].getWorldPosition(this.p[i]); _a.copy(this.p[i]).sub(c); _b.crossVectors(_x, _a).multiplyScalar(spin).add(R.vel.lengthSq() > 900 ? _a.copy(R.vel).setLength(30) : R.vel); _b.y += 1.6; _b.x += (Math.random() - 0.5) * 2; _b.z += (Math.random() - 0.5) * 2; this.o[i].copy(this.p[i]).addScaledVector(_b, -STEP); }); this.acc = 0;
  }
  step(dt, vis, w) {
    const R = this.rider, n = R.normal, root = R.root.position, p = this.p, o = this.o;
    this.acc = Math.min(this.acc + dt, 0.05); const lift = vis.anchor === 'hips' ? 0.9 : 0; // height of the root above the snow
    while (this.acc >= STEP) { this.acc -= STEP;
      for (let i = 0; i < p.length; i++) { _a.subVectors(p[i], o[i]).multiplyScalar(0.9985); if (_a.lengthSq() > 0.12) _a.setLength(0.34); o[i].copy(p[i]); p[i].add(_a); p[i].y -= 9.81 * STEP * STEP; }
      // the simulated rider keeps moving underneath: stay with it, loosely
      _b.copy(root); _b.y += 0.35 - lift; _a.subVectors(_b, p[0]); const d = _a.length(), k = d > 0.5 ? Math.min(0.2, (d - 0.5) * 0.08) : 0; if (k) { _a.multiplyScalar(k); for (let i = 0; i < p.length; i++) { p[i].add(_a); o[i].addScaledVector(_a, 0.85); } }
      for (let it = 0; it < 5; it++) {
        for (const [a, b, L] of this.sticks) { _a.subVectors(p[b], p[a]); const D = _a.length() || 1e-4; _a.multiplyScalar((D - L) / D * 0.5); p[a].add(_a); p[b].sub(_a); }
        for (const [a, b, L] of this.apart) { _a.subVectors(p[b], p[a]); const D = _a.length() || 1e-4; if (D < L) { _a.multiplyScalar((D - L) / D * 0.5); p[a].add(_a); p[b].sub(_a); } }
        for (let i = 0; i < p.length; i++) { const q = p[i], g = (w ? w.terrain.height(q.x, q.z) : root.y - lift - ((q.x - root.x) * n.x + (q.z - root.z) * n.z) / Math.max(0.3, n.y)) + this.r[i]; if (q.y < g) { q.y = g; o[i].lerp(_a.set(q.x, o[i].y, q.z), 0.035); o[i].y += (g - o[i].y) * 0.7; } }
      }
    }
  }
  /** Turn the points back into bone rotations in the rider's frame. */
  pose() {
    const R = this.rider, inv = _i.copy(R.root.quaternion).invert(), l = this.l, rot = R.rot, at = (n) => l[I[n]]; for (let i = 0; i < l.length; i++) l[i].copy(this.p[i]).sub(R.root.position).applyQuaternion(inv);
    const frame = (out, L, r, up0, up1) => { _x.subVectors(at(L), at(r)); _y.subVectors(at(up1), at(up0)); if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0); _x.normalize(); _y.addScaledVector(_x, -_y.dot(_x)); if (_y.lengthSq() < 1e-6) _y.set(0, 1, 0); _y.normalize(); _z.crossVectors(_x, _y); return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); };
    frame(rot.Hips, 'LeftUpLeg', 'RightUpLeg', 'Hips', 'Neck'); frame(rot.Spine2, 'LeftArm', 'RightArm', 'Hips', 'Neck'); R.hip.copy(at('Hips'));
    _a.subVectors(at('Head'), at('Neck')).normalize(); _b.set(0, 1, 0).applyQuaternion(rot.Spine2); rot.Head.copy(_q.setFromUnitVectors(_b, _a)).multiply(rot.Spine2); R._trunk();
    for (const S of ['Left', 'Right']) {
      const bend = (a, b, c, rest) => { _a.subVectors(at(c), at(a)); _b.subVectors(at(b), at(a)); const q = _a.lengthSq() || 1e-6; _b.addScaledVector(_a, -_b.dot(_a) / q); if (_b.lengthSq() < 0.0016) _b.copy(rest); return _b.normalize(); };
      _c.copy(bend(S + 'UpLeg', S + 'Leg', S + 'Foot', _y.set(0, 0, 1).applyQuaternion(rot.Hips))); R._ik(S, R.LEG, this.g.copy(at(S + 'Foot')), this.k.copy(_c)); rot[S + 'Foot'].copy(rot[S + 'Leg']); rot[S + 'Toe'].copy(rot[S + 'Leg']);
      _c.copy(bend(S + 'Arm', S + 'ForeArm', S + 'Hand', _y.set(0, 0, -1).applyQuaternion(rot.Spine2))); R._ik(S, R.ARM, this.g.copy(at(S + 'Hand')), this.k.copy(_c)); R.x[K.grip] = R.x[K.grip + 1] = 0; R.x[K.curl] = R.x[K.curl + 1] = 0.3; R._hand(S, S === 'Left' ? 1 : -1);
    }
  }
}
