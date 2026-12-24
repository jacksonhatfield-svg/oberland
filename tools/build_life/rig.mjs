// Poses as world-space bone turns on the shared skeleton, and the table of bone rows the graphics card reads.
import { V, Q, fbx, THREE } from './source.mjs';

/** A skeleton whose bones all rest unturned: names in order (parents first), parent map and rest positions. */
export class Rig {
  constructor(names, parent, rest) { this.names = names; this.parent = parent; this.rest = rest; this.legs = {}; }
  pose(hip = this.rest[this.names[0]]) { return { r: Object.fromEntries(this.names.map((n) => [n, new Q()])), hip: hip.clone() }; }
  copy(p) { return { r: Object.fromEntries(Object.entries(p.r).map(([n, q]) => [n, q.clone()])), hip: p.hip.clone() }; }
  /** Joint positions of a pose. */
  joints(p) { const at = {}; for (const n of this.names) { const b = this.parent[n]; at[n] = b ? this.rest[n].clone().sub(this.rest[b]).applyQuaternion(p.r[b]).add(at[b]) : p.hip.clone(); } return at; }
  kids(n) { return this.names.filter((m) => { for (let b = m; b; b = this.parent[b]) if (b === n) return true; return false; }); }
  /** Turn a bone and everything below it about a world axis. */
  turn(p, n, axis, angle) { const q = new Q().setFromAxisAngle(axis, angle); for (const m of this.kids(n)) p.r[m].premultiply(q); return p; }
  mix(a, b, k, only = this.names) { const o = this.copy(a); for (const n of only) o.r[n].slerp(b.r[n], k); if (only.includes(this.names[0])) o.hip.lerp(b.hip, k); return o; }
  /** Two-bone reach: puts joint c on `goal` with joint b towards `pole`; what hangs below c keeps its turn. */
  reach(p, [a, b, c], goal, pole) {
    const at = this.joints(p), l1 = this.rest[b].distanceTo(this.rest[a]), l2 = this.rest[c].distanceTo(this.rest[b]), d = goal.clone().sub(at[a]), D = Math.min(Math.max(d.length(), Math.abs(l1 - l2) + 0.02), (l1 + l2) * 0.999); d.normalize();
    const along = (D * D + l1 * l1 - l2 * l2) / (2 * D), side = pole.clone().addScaledVector(d, -pole.dot(d)).normalize(), mid = at[a].clone().addScaledVector(d, along).addScaledVector(side, Math.sqrt(Math.max(0, l1 * l1 - along * along))), end = at[a].clone().addScaledVector(d, D);
    // the bend axis stays the bend axis: each bone is turned by the frame (direction, hinge) from rest to the goal
    const frame = (dir, hinge) => { const y = dir.clone().normalize(), z = hinge.clone().addScaledVector(y, -hinge.dot(y)).normalize(); return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V().crossVectors(y, z), y, z)); };
    const restDir = (x, y) => this.rest[y].clone().sub(this.rest[x]), restHinge = this.hinge(a, b, c), hinge = new V().crossVectors(mid.clone().sub(at[a]), end.clone().sub(mid)); if (hinge.lengthSq() < 1e-8) hinge.crossVectors(d, side);
    for (const [x, y, dir] of [[a, b, mid.clone().sub(at[a])], [b, c, end.clone().sub(mid)]]) p.r[x].copy(frame(dir, hinge)).multiply(frame(restDir(x, y), restHinge).invert());
    return p;
  }
  hinge(a, b, c) { return this.legs[a] || new V().crossVectors(this.rest[b].clone().sub(this.rest[a]), this.rest[c].clone().sub(this.rest[b])).normalize(); }
}

/** Motion capture on the shared skeleton. at(t) returns a pose with any walking travel removed. */
export function motion(file, rig, source, restTurn) {
  const o = fbx(file), a = o.animations[0], by = {}; o.traverse((x) => { by[x.name] = x; });
  const tracks = a.tracks.map((t) => { const [node, prop] = t.name.split(/\.(?=[^.]+$)/); return [o.getObjectByName(node), prop, t.createInterpolant()]; }), root = a.tracks.find((t) => t.name === 'Bip01.position').values, n = root.length, drift = new V(root[n - 3] - root[0], 0, root[n - 1] - root[2]), hips = rig.names[0];
  return { dur: a.duration, stride: drift.length() / 100, at(t) {
    for (const [node, prop, it] of tracks) { const r = it.evaluate(t); if (prop === 'quaternion') node.quaternion.fromArray(r).normalize(); else if (prop === 'position') node.position.fromArray(r); } o.updateMatrixWorld(true);
    const p = rig.pose(); for (const b of rig.names) p.r[b].copy(by[source[b]].getWorldQuaternion(new Q())).multiply(restTurn[b].clone().invert());
    by[source[hips]].getWorldPosition(p.hip).addScaledVector(drift, -t / a.duration).multiplyScalar(0.01); p.hip.x -= root[0] * 0.01; p.hip.z -= root[2] * 0.01; return p;
  } };
}

const LIMBS = [['LeftArm', 'LeftForeArm'], ['LeftForeArm', 'LeftHand'], ['RightArm', 'RightForeArm'], ['RightForeArm', 'RightHand']];
/** An arm that is almost straight has no telling which way its elbow points, and the solver may then turn it half round from one frame to the next. Where that happens, carry the turn of the first frame along instead. */
function untwist(list, bone, axis) {
  const at = list.map((p) => p.r[bone]); if (!at.some((q, i) => i && q.angleTo(at[i - 1]) > 0.9)) return; const dir = (q) => axis.clone().applyQuaternion(q), step = new Q(), out = [at[0].clone()];
  for (let i = 1; i < at.length; i++) out.push(step.setFromUnitVectors(dir(out[i - 1]), dir(at[i])).clone().multiply(out[i - 1])); const n = at.length, home = step.setFromUnitVectors(dir(out[n - 1]), dir(at[0])).clone().multiply(out[n - 1]), left = home.invert().multiply(at[0]), miss = 2 * Math.atan2(new V(left.x, left.y, left.z).dot(axis), left.w), turn = Math.atan2(Math.sin(miss), Math.cos(miss));
  out.forEach((q, i) => at[i].copy(q.multiply(step.setFromAxisAngle(axis, turn * i / n))));
}

/** Rows of bone transforms: turn, then move, so that p' = turn(p) + move. Bone 31 never moves. */
export const WIDTH = 32, BELLOWS = 30; // bone 30 is free on people, and moves the far end of the accordion
export class Table {
  constructor() { this.rows = []; this.clips = {}; }
  /** frames: poses. A looping clip repeats its first frame at the end so that filtering between rows never jumps. */
  add(name, rig, frames, fps, loop = true) {
    const first = this.rows.length, list = loop ? [...frames, frames[0]] : frames; let old;
    if (rig.rest.RightForeArm) for (const [bone, child] of LIMBS) untwist(frames, bone, rig.rest[child].clone().sub(rig.rest[bone]).normalize());
    for (const p of list) { const at = rig.joints(p), row = Array.from({ length: WIDTH }, () => ({ q: new Q(), t: new V() })); rig.names.forEach((n, i) => { const q = p.r[n].clone(); if (old && old[i].q.dot(q) < 0) q.set(-q.x, -q.y, -q.z, -q.w); row[i] = { q, t: at[n].clone().sub(rig.rest[n].clone().applyQuaternion(q)) }; }); this.rows.push(row); old = row; }
    this.clips[name] = [first, list.length - 1, fps]; return this;
  }
}
/** Pose a mesh with one row, for checking and for shapes that are frozen in the build. */
export function skin(mesh, rig, row) {
  const m = mesh.clone(), q = new V(); m.v.forEach((x) => { const p = new V(), n = new V(); let s = 0; for (const b in x.w) { const f = b === 'Root' ? null : row[rig.names.indexOf(b)], k = x.w[b]; s += k; if (!f) { p.addScaledVector(x.p, k); n.addScaledVector(x.n, k); continue; } p.addScaledVector(q.copy(x.p).applyQuaternion(f.q).add(f.t), k); n.addScaledVector(q.copy(x.n).applyQuaternion(f.q), k); } x.p = p.multiplyScalar(1 / s); x.n = n.normalize(); }); return m;
}
