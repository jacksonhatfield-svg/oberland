// The rider: a clothed Rocketbox body posed by springs and two-bone IK, mocap for being on foot, and a loose-limbed ragdoll for wipeouts.
// Every bone of the model has an identity rest rotation (see tools/build_rider.mjs), so a bone's rotation is simply how far it has turned from standing.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { patchLit } from './lighting.js';
import { assetUrl } from './data.js';
import { buildGear, BOARD_STAND } from './gear.js';
import { POSES, K, SIZE, OMEGA, TABLE, poleAxis } from './poses.js';
import { Ragdoll } from './ragdoll.js';

/** Shared with the effects: the world the rider touches and the rider itself (contact points, wing tips, nozzles). */
export const link = { world: null, rider: null, warm: { dir: new THREE.Vector3(0, 1, 0), col: new THREE.Color(0, 0, 0) } }; // warm: lamplight falling on the rider, set by whoever owns the lamps

const V = THREE.Vector3, Q = THREE.Quaternion, E = THREE.Euler, clamp = THREE.MathUtils.clamp, lerp = THREE.MathUtils.lerp, UP = new V(0, 1, 0);
const LEG = ['UpLeg', 'Leg', 'Foot'], ARM = ['Arm', 'ForeArm', 'Hand'], SIDES = [['Left', 1], ['Right', -1]];
const _a = new V(), _b = new V(), _c = new V(), _d = new V(), _e = new V(), _f = new V(), _p = new V(), _x = new V(), _y = new V(), _z = new V(), _m = new THREE.Matrix4(), _q = new Q(), _r = new Q(), _u = new Q(), _w = new Q(), _eu = new E();
const damp = (rate, dt) => 1 - Math.exp(-rate * dt);
const euler = (out, p, k) => out.setFromEuler(_eu.set(p[k], p[k + 1], p[k + 2], 'YXZ'));
/** Rotation whose Y axis is `dir` and whose Z axis is as close as possible to `pole`. */
function aim(out, dir, pole) {
  _y.copy(dir); if (_y.lengthSq() < 1e-10) _y.set(0, -1, 0); _y.normalize(); _z.copy(pole).addScaledVector(_y, -pole.dot(_y)); if (_z.lengthSq() < 1e-8) { _z.set(1, 0, 0).addScaledVector(_y, -_y.x); if (_z.lengthSq() < 1e-8) _z.set(0, 0, 1); }
  _z.normalize(); _x.crossVectors(_y, _z); return out.setFromRotationMatrix(_m.makeBasis(_x, _y, _z));
}

/** The rider, with an untouched copy of the model put by for anyone who joins: see `twin`. */
export async function loadCharacter() { const gltf = await new GLTFLoader().loadAsync(assetUrl('/models/rider.glb')), spare = cloneSkinned(gltf.scene), rider = new Character(gltf); rider.spare = { scene: spare, animations: gltf.animations }; return rider; }
/**
 * Another rider of the same make, for somebody else to be. It shares the model's mesh and builds everything that can differ from one rider to the
 * next: bones, gear, the picture its clothes are dyed in, and how much of the helmet is drawn. `link.rider` stays the player's own.
 */
export function twin(rider) {
  const mine = link.rider, scene = cloneSkinned(rider.spare.scene);
  scene.traverse((o) => { if (!o.isSkinnedMesh) return; const from = o.geometry, g = new THREE.BufferGeometry(); for (const k in from.attributes) g.setAttribute(k, from.attributes[k]); g.setIndex(from.index); g.userData = { ...from.userData }; g.boundingSphere = from.boundingSphere; g.boundingBox = from.boundingBox; o.geometry = g; });
  const other = new Character({ scene, animations: rider.spare.animations }); link.rider = mine;
  const map = other.skin.material.map, own = map.clone(); own.source = new THREE.Source(map.image); own.needsUpdate = true; other.skin.material.map = own;
  return other;
}

export class Character {
  constructor(gltf) {
    this.root = new THREE.Group(); this.model = new THREE.Group(); this.model.add(gltf.scene); this.root.add(this.model);
    this.bones = {}; this.names = []; this.parent = {}; gltf.scene.updateMatrixWorld(true);
    gltf.scene.traverse((o) => { if (o.isBone) { this.bones[o.name] = o; this.names.push(o.name); this.parent[o.name] = o.parent.isBone ? o.parent.name : null; } });
    gltf.scene.traverse((o) => { if (!o.isSkinnedMesh) return; o.castShadow = o.receiveShadow = true; o.frustumCulled = false; this._material(o); if (o.material.map) this.skin = o; else this.lens = o; });
    const B = this.bones, at = (n) => B[n].getWorldPosition(new V());
    this.rest = Object.fromEntries(this.names.map((n) => [n, at(n)]));
    this.len = {}; this.aimRest = {}; // limb lengths and rest frames for the IK
    for (const [S] of SIDES) for (const [list, pole] of [[LEG, new V(0, 0, 1)], [ARM, new V(0, 0, -1)]]) for (const i of [0, 1]) { const n = S + list[i], d = this.rest[S + list[i + 1]].clone().sub(this.rest[n]); this.len[n] = d.length(); this.aimRest[n] = aim(new Q(), d, pole).invert(); }
    this.gripRest = {}; this.fingerDir = {};
    for (const [S] of SIDES) { const f = this.rest[S + 'Fingers'].clone().sub(this.rest[S + 'Hand']).normalize(); this.fingerDir[S] = f; this.gripRest[S] = aim(new Q(), f, new V(0, 0, 1)).invert(); }

    this.rot = Object.fromEntries(this.names.map((n) => [n, new Q()])); this.loc = Object.fromEntries(this.names.map((n) => [n, new Q()])); this.pos = Object.fromEntries(this.names.map((n) => [n, this.rest[n].clone()]));
    this.old = Object.fromEntries(this.names.map((n) => [n, new Q()])); this.oldHip = new V(); this.hip = new V(); this.oldHipQ = new Q(); this.worldHip = new V(); this.worldHipQ = new Q(); this.blend = 0; this.blendTime = 0.25; this.source = ''; this.fresh = true;
    this.x = new Float32Array(SIZE); this.v = new Float32Array(SIZE); this.t = new Float32Array(SIZE);
    this.clips = {}; for (const c of gltf.animations) this.clips[c.name] = { dur: c.duration, tracks: c.tracks.map((k) => { const [bone, prop] = k.name.split('.'); return { bone, hip: prop === 'position', at: k.createInterpolant() }; }) };
    this.weights = { idle: 1, walk: 0, run: 0 }; this.phase = 0; this.idleTime = 0; this.stride = 1; this.tread = [new V(), new V()];
    this.s = { time: 0, speed: 0, crouch: 0.3, lean: 0, extra: 0, edge: 0, nx: 0, nz: 0, load: 1, tuck: 0, brake: 0, air: 0, reach: 0, grab: 0, look: 0, sw: 0, trick: 0, kind: 0, wob: 0, prox: 0, rough: 0, dip: 0, ax: 0, az: 0, spread: 1, flare: 0, boost: 0, sole: 0.5, pop: 0, track: 0, sip: 0, clink: 0, hold: 1, airTime: 0, ay: 0, bob: 0, dist: 0, fixL: new V(), fixR: new V(), fix: 0 };
    this.normal = new V(0, 1, 0); this.snow = new V(0, 1, 0); this.last = new V(); this.vel = new V(); this.acc = new V(); this.ground = 0; this.since = 0; this.dip = 0; this.dipV = 0; this.plant = { side: 1, t: 1 }; this.open = 0; this.inflate = 0; this.fold = 1; this.power = 0; this.gaze = null; this.twist = 0;
    this.LEG = LEG; this.ARM = ARM; this.ragdoll = new Ragdoll(this); this._mount(); link.rider = this;
  }

  _material(o) {
    if (o.material.name === 'lens') { o.material = patchLit(new THREE.MeshPhysicalMaterial({ color: 0xffa04a, roughness: 0.05, metalness: 1, iridescence: 1, iridescenceIOR: 1.8, iridescenceThicknessMinimum: 260, iridescenceThicknessMaximum: 260 }), { key: 'lens' }); return; }
    const { map, normalMap, normalScale, roughnessMap } = o.material; for (const t of [map, normalMap]) t.anisotropy = 4;
    // a soft fabric sheen at grazing angles keeps the folds readable against snow
    o.material = patchLit(new THREE.MeshStandardMaterial({ map, normalMap, normalScale, roughnessMap, metalness: 0 }), { key: 'rider', ...WARM, fragmentRough: 'diffuseColor.rgb += diffuseColor.rgb * 0.35 * pow( clamp( 1.0 - abs( dot( normalize( vNormal ), normalize( vViewPosition ) ) ), 0.0, 1.0 ), 3.0 );' });
  }

  _mount() {
    const g = (this.gear = buildGear()), B = this.bones; this.sole = {}; this.palm = {};
    for (const [S, sg] of SIDES) {
      const foot = this.rest[S + 'Foot'], toe = this.rest[S + 'Toe'], s = (this.sole[S] = new THREE.Object3D()); s.position.set(0, -foot.y, 0); s.rotation.y = Math.atan2(toe.x - foot.x, toe.z - foot.z); B[S + 'Foot'].add(s);
      s.add(sg > 0 ? g.bootL : g.bootR, sg > 0 ? g.skiL : g.skiR);
      // the grip frame: +Z runs up a held pole, out past the thumb
      const h = (this.palm[S] = new THREE.Object3D()); h.position.copy(this.rest[S + 'Fingers']).sub(this.rest[S + 'Hand']).multiplyScalar(0.92).add(_a.set(-sg * 0.034, -0.02, 0)); B[S + 'Hand'].add(h); h.quaternion.copy(this.gripRest[S]).invert(); h.add(sg > 0 ? g.poleL : g.poleR);
    }
    B.Spine2.add(g.pack, g.jet); g.jet.position.set(0, -0.06, -0.2); this.model.add(g.board, g.pogo, g.chute, g.wing.mesh);
    this.loose = [g.skiL, g.skiR, g.board, g.poleL, g.poleR].map((o) => ({ o, home: o.parent, pos: new V(), quat: new Q(), vel: new V(), spin: new V(), len: o === g.board ? 0.7 : 0.8, free: false, back: 0 }));
    this.joints = Object.fromEntries(['LeftArm', 'LeftForeArm', 'LeftHand', 'RightArm', 'RightForeArm', 'RightHand', 'LeftUpLeg', 'LeftLeg', 'LeftFoot', 'RightUpLeg', 'RightLeg', 'RightFoot'].map((n) => [n, new V()])); this.back = new V(0, 0, -1);
    this.glass = beerGlass(); this.palm.Right.add(this.glass);
    // for the bar the helmet comes off. The model's triangles come in three runs (tools/build_rider/join.mjs): the head under the helmet, everything else, and the helmet
    this.shell = this.skin.geometry; g.hat.geometry.translate(-this.rest.Head.x, -this.rest.Head.y, -this.rest.Head.z); B.Head.add(g.hat); this.helmet(true);
    for (const o of [g.skiL, g.skiR, g.bootL, g.bootR, g.poleL, g.poleR, g.board, g.pogo, g.chute, g.jet, g.wing.mesh, this.glass]) o.visible = false;
  }

  /** On, or off with a knitted hat in its place. Seen through the rider's own eyes there is no head to draw at all (pov.js), and the list of triangles is another. */
  helmet(on) { const G = this.shell, { head, helmet, body } = G.userData; if (G.index === body) G.setDrawRange(0, Infinity); else G.setDrawRange(on ? head : 0, G.index.count - (on ? head : helmet)); this.gear.hat.visible = !on; this.lens.visible = on; }

  /** vis: see the contract in sports/. Everything is optional; missing values fall back to calm defaults. */
  update(dt, vis) {
    dt = Math.max(dt, 1e-4); this._sense(dt, vis);
    const crash = vis.crash || (vis.pose === 'tumble' ? TUMBLE : null), source = crash ? 'ragdoll' : vis.pose ? 'pose' : 'clip', rootQ = _r.copy(this.root.quaternion);
    if (source !== this.source) {
      if (this.source) { // freeze what is on screen in world space and fade it out over the new motion
        for (const n of this.names) this.old[n].copy(this.bones[n].quaternion); this.oldHip.copy(this.worldHip); this.oldHipQ.copy(this.worldHipQ); this.blend = 1; this.blendTime = crash ? 0.06 : this.source === 'ragdoll' ? 0.5 : 0.24;
      }
      if (source === 'pose') this.fresh = true; if (crash) { this.ragdoll.start(vis, crash); this._release(vis.gear); } else if (this.source === 'ragdoll') this._recall(); this.source = source;
    }
    if (source === 'ragdoll') { this.ragdoll.step(dt, vis, link.world); this.ragdoll.pose(); }
    else if (source === 'pose') this._pose(dt, vis); else this._clip(dt, vis);

    // character-space rotations -> bone-local, blended with the frozen pose while a change of motion fades in
    for (const n of this.names) { const p = this.parent[n]; this.loc[n].copy(this.rot[n]); if (p) this.loc[n].premultiply(_q.copy(this.rot[p]).invert()); }
    const hip = _p.copy(this.hip), hipQ = _u.copy(this.rot.Hips), k = this.blend > 0 ? this.blend * this.blend * (3 - 2 * this.blend) : 0; this.blend = Math.max(0, this.blend - dt / this.blendTime);
    if (k > 0) { // the frozen hips are stored in world space, relative to the root position
      const inv = rootQ.invert(); hip.lerp(_a.copy(this.oldHip).applyQuaternion(inv), k); hipQ.slerp(inv.multiply(this.oldHipQ), k); for (const n of this.names) if (n !== 'Hips') this.loc[n].slerp(this.old[n], k);
    }
    const B = this.bones; B.Hips.position.copy(hip); B.Hips.quaternion.copy(hipQ); for (const n of this.names) if (n !== 'Hips') B[n].quaternion.copy(this.loc[n]);
    rootQ.copy(this.root.quaternion); this.worldHip.copy(hip).applyQuaternion(rootQ); this.worldHipQ.copy(rootQ).multiply(hipQ);
    const sq = vis.squash ?? 1; this.model.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    this.root.updateMatrixWorld(true); this._gear(dt, vis);
  }

  /** Read the sport's signals and the rider's own motion into the state the poses use. */
  _sense(dt, vis) {
    const s = this.s, p = vis.params || {}, root = this.root, k = (r) => damp(r, dt), toward = (key, v, r) => { s[key] += (v - s[key]) * k(r); };
    s.time = vis.time ?? s.time + dt; s.speed = vis.speed || 0;
    // velocity from the drawn position, so it is zero while paused; teleports are ignored
    _a.copy(root.position).sub(this.last).multiplyScalar(1 / dt); this.last.copy(root.position); if (_a.length() > 400) _a.copy(this.vel); _b.copy(this.vel); this.vel.lerp(_a, k(18)); this.acc.lerp(_b.subVectors(this.vel, _b).multiplyScalar(1 / dt).clampLength(0, 40), k(8));
    const inv = _q.copy(root.quaternion).invert(); _c.copy(this.acc).applyQuaternion(inv); s.ax = clamp(_c.x, -20, 20); s.az = clamp(_c.z, -20, 20); s.ay = clamp(_c.y, -12, 12);
    const air = vis.airTime ?? 0, flying = air > 0.05 && vis.pose !== 'chute' && vis.pose !== 'wing'; s.airTime = air;
    toward('air', flying ? 1 : 0, flying ? 9 : 16); const left = (vis.predictedAir ?? air + 9) - air; toward('reach', flying && left < 0.32 ? 1 : 0, 12); s.pop = flying && air < 0.35 ? 1 : 0;
    if (!flying && this.ground < 0) this.dipV += Math.min(9, 2.5 - this.ground * 5); this.ground = flying ? -Math.min(air, 1.2) : 1; // landing: throw the body into its suspension
    this.since = flying ? 0 : this.since + dt; if (this.since > 0.6 && (vis.pose === 'ski' || vis.pose === 'board')) this.dipV += s.ay * 1.6 * (1 - clamp(Math.abs(s.lean) / 0.22, 0, 1)) * Math.min(dt, 0.03); // sliding straight on, the legs take up the ground as well; a landing and a turn are left as they were
    if (!flying) s.dist += s.speed * dt;
    this.dipV += (-140 * this.dip - 17 * this.dipV) * Math.min(dt, 0.03); this.dip = clamp(this.dip + this.dipV * Math.min(dt, 0.03), -0.25, 1); s.dip = Math.max(0, this.dip); s.bob = this.dip;
    toward('tuck', vis.tuck ?? clamp(((p.crouch ?? 0.3) - 0.45) * 2, 0, 1), 8); toward('crouch', clamp(Math.max((p.crouch ?? 0.3) + (vis.pose === 'ski' || vis.pose === 'board' ? 0.2 * clamp(s.speed / 16, 0, 1) : 0), s.tuck * 0.95), 0, 1.1), 14); toward('load', clamp(vis.load ?? 1, 0, 1.6), 16); toward('brake', vis.brake ?? 0, 9);
    toward('grab', vis.grab ?? 0, 9); toward('sw', vis.switch ? 1 : 0, 6); s.eyes ??= 0; toward('eyes', vis.eyes ? 1 : 0, 14); toward('spread', p.spread ?? 1, 6); toward('flare', vis.pose === 'chute' || vis.pose === 'wing' ? vis.brake ?? 0 : 0, 5); toward('boost', vis.boost ?? 0, 6); toward('rough', flying ? 0 : clamp(s.speed / 34 - 0.15, 0, 1), 5); s.sole = vis.sole ?? 0.48; s.fix = 0; s.sip = vis.sip || 0; s.clink = vis.clink || 0; s.hold = vis.hold ?? 1;

    s.trick = vis.trick || 0; s.kind = vis.kind || 0; s.wob = vis.wob || 0; s.prox = vis.prox || 0; // the wingsuit's own

    // the snow in the rider's frame
    const slide = vis.pose === 'ski' || vis.pose === 'board';
    this.normal.lerp(vis.normal || UP, k(22)); if (this.normal.lengthSq() < 0.01) this.normal.set(0, 1, 0); this.normal.normalize(); this.snow.lerp(vis.snow || this.normal, k(22)); if (this.snow.lengthSq() < 0.01) this.snow.copy(this.normal); this.snow.normalize();
    const n = _a.copy(vis.normal ? this.snow : _b.set(0, 1, 0).applyQuaternion(root.quaternion)).applyQuaternion(inv), ny = Math.max(0.3, n.y); s.nx = clamp(n.x / ny, -1.2, 1.2); s.nz = clamp(n.z / ny, -1.2, 1.2);
    // lean: the sport may roll the whole rider, or only report an edge angle; work out how much the pose still has to add
    const edge = clamp(vis.edge ?? -(p.lean ?? 0) / 0.6, -1, 1), total = edge * (slide ? 0.6 : 0.72), neutral = _b.copy(vis.normal ? this.normal : UP).lerp(UP, 0.35).normalize().applyQuaternion(inv), carried = vis.pose === 'board' ? Math.atan2(-neutral.z, neutral.y) : Math.atan2(neutral.x, neutral.y);
    toward('lean', total, 12); toward('extra', vis.edge === undefined || flying ? 0 : clamp(total - carried, -0.7, 0.7), 12); toward('edge', slide ? clamp(total * 0.95, -0.8, 0.8) : 0, 14);
    toward('look', clamp(-edge, -1, 1), 4);
    // some boards are carried at a constant angle to the line of travel: learn it slowly and turn the board (not the rider) onto the line
    if (vis.pose === 'board' && !flying && this.vel.lengthSq() > 9 && s.brake < 0.1) { _c.copy(this.vel).applyQuaternion(inv); toward('track', clamp(Math.atan2(-_c.z * Math.sign(_c.x || 1), Math.abs(_c.x) + 1e-3), -0.3, 0.3), 1.2); }
    // pole plant on the change of edge
    const side = Math.abs(edge) > 0.12 ? Math.sign(edge) : 0; if (side && side !== this.plant.side) { this.plant.side = side; if (!flying && s.speed > 4 && s.tuck < 0.4) this.plant.t = 0; } this.plant.t = Math.min(1, this.plant.t + dt / 0.42);
  }

  _pose(dt, vis) {
    const { t, x, v, s } = this; (POSES[vis.pose] || POSES.stand)(t, s);
    if (vis.pose === 'ski') for (const [S, sg] of SIDES) { // aim the poles from where the hands are now
      const o = sg > 0 ? K.gL : K.gR, h = this.pos[S + 'Hand'], plant = this.plant.side === -sg ? Math.sin(Math.PI * this.plant.t) : 0;
      poleAxis(_a, sg, h.y + s.nx * h.x + s.nz * h.z, s, plant); t[o] = _a.x; t[o + 1] = _a.y; t[o + 2] = _a.z; if (plant) { const H = sg > 0 ? K.hL : K.hR; t[H + 2] += 0.13 * plant; t[H + 1] += 0.05 * plant; }
    }
    if (this.fresh) { x.set(t); v.fill(0); this.fresh = false; }
    else for (let i = 0; i < SIZE; i++) { const w = OMEGA[i], d = x[i] - t[i], q = (v[i] + w * d) * dt, e = Math.exp(-w * dt); v[i] = (v[i] - w * q) * e; x[i] = t[i] + (d + q) * e; } // critically damped, exact at any frame rate

    const R = this.rot, P = this.pos; this.hip.set(x[K.hip], x[K.hip + 1], x[K.hip + 2]);
    euler(R.Hips, x, K.hipR); euler(R.Spine2, x, K.chest); euler(R.Head, x, K.head); if (this._turn(dt, TWIST[vis.pose] ?? 0.6)) R.Spine2.multiply(_q.setFromAxisAngle(UP, this.twist)); this._trunk(); if (vis.pose === 'drink') this._lift(vis.level ?? 1);
    for (const [S, sg] of SIDES) {
      const f = sg > 0 ? K.fL : K.fR, r = sg > 0 ? K.fLR : K.fRR, foot = R[S + 'Foot'], sole = this.sole[S];
      euler(foot, x, r).multiply(_q.copy(sole.quaternion).invert()); // x holds the sole; the ankle sits above it
      _a.set(x[f], x[f + 1], x[f + 2]).add(_b.set(0, -sole.position.y, 0).applyQuaternion(foot)); this._ik(S, LEG, _a, _c.set(x[sg > 0 ? K.kL : K.kR], 0, 1).applyQuaternion(_q.copy(R.Hips).slerp(foot, 0.5))); R[S + 'Toe'].copy(foot);
      // arms: chest-relative target, blended to a grab or a fixed handle
      const h = sg > 0 ? K.hL : K.hR, el = sg > 0 ? K.eL : K.eR; _a.set(x[h], x[h + 1] + 0.12, x[h + 2]).applyQuaternion(R.Spine2).add(P.Spine2);
      if (s.fix) this._palmTo(S, _a, sg > 0 ? s.fixL : s.fixR); else if (s.grab > 0.01 && sg < 0 && s.air > 0.1) this._grab(vis.pose, _a);
      this._ik(S, ARM, _a, _c.set(x[el], x[el + 1], x[el + 2]).applyQuaternion(R.Spine2)); this._hand(S, sg);
    }
  }

  /** Through the rider's eyes the neck turns first and past a comfortable angle the shoulders follow, by at most `most`. `gaze` is the heading looked along, or null. */
  _turn(dt, most) {
    let to = 0;
    if (this.gaze !== null && most) {
      _a.set(Math.sin(this.gaze), 0, Math.cos(this.gaze)).applyQuaternion(_q.copy(this.root.quaternion).invert()); _b.set(0, 0, 1).applyQuaternion(this.rot.Spine2);
      let r = Math.atan2(_a.x, _a.z) - Math.atan2(_b.x, _b.z); r = Math.atan2(Math.sin(r), Math.cos(r)); if (Math.abs(r) > 2.4 && r * this.twist < 0) r -= Math.sign(r) * Math.PI * 2; // straight behind: keep to the side it came from
      to = Math.sign(r) * clamp((Math.abs(r) - 0.45) * 0.75, 0, most);
    }
    this.twist += (to - this.twist) * damp(8, dt); return Math.abs(this.twist) > 1e-3;
  }

  /** Spine, neck and shoulder roots from the hips, chest and head rotations. */
  _trunk() {
    const R = this.rot, P = this.pos; P.Hips.copy(this.hip); R.Spine.copy(R.Hips).slerp(R.Spine2, 0.38); R.Spine1.copy(R.Hips).slerp(R.Spine2, 0.75); R.Neck.copy(R.Spine2).slerp(R.Head, 0.5);
    for (const n of ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head', 'LeftShoulder', 'RightShoulder', 'LeftUpLeg', 'RightUpLeg']) this._joint(n);
  }
  _joint(n) { const p = this.parent[n]; return this.pos[n].copy(this.rest[n]).sub(this.rest[p]).applyQuaternion(this.rot[p]).add(this.pos[p]); }

  /** Two-bone IK: hip-knee-ankle or shoulder-elbow-wrist. `goal` is where the last joint goes, `pole` where the middle one points. */
  _ik(S, list, goal, pole) {
    const a = S + list[0], b = S + list[1], c = S + list[2], R = this.rot, P = this.pos;
    if (list === ARM) { const sh = S + 'Shoulder', sg = S === 'Left' ? 1 : -1; R[sh].copy(R.Spine2); this._joint(a); const up = _d.copy(goal).sub(P[a]).applyQuaternion(_q.copy(R.Spine2).invert()).normalize(); R[sh].multiply(_q.setFromAxisAngle(_e.set(0, 0, 1), sg * clamp(up.y + 0.25, 0, 1.2) * 0.42)).multiply(_q.setFromAxisAngle(_e.set(0, 1, 0), -sg * clamp(up.z, -0.6, 1) * 0.28)); }
    this._joint(a); const l1 = this.len[a], l2 = this.len[b], d = _d.copy(goal).sub(P[a]), D = clamp(d.length(), Math.abs(l1 - l2) + 0.09, (l1 + l2) * 0.998); if (d.lengthSq() < 1e-8) d.set(0, -1, 0); d.normalize();
    const along = (D * D + l1 * l1 - l2 * l2) / (2 * D), out = Math.sqrt(Math.max(0, l1 * l1 - along * along)); _e.copy(pole).addScaledVector(d, -pole.dot(d)); if (_e.lengthSq() < 1e-6) _e.set(d.y, -d.x, 0.01); _e.normalize();
    P[b].copy(P[a]).addScaledVector(d, along).addScaledVector(_e, out); P[c].copy(P[a]).addScaledVector(d, D);
    aim(R[a], _f.subVectors(P[b], P[a]), _e).multiply(this.aimRest[a]); aim(R[b], _f.subVectors(P[c], P[b]), _e).multiply(this.aimRest[b]);
  }

  _hand(S, sg) {
    const R = this.rot, x = this.x, h = R[S + 'Hand'].copy(R[S + 'ForeArm']), grip = x[K.grip + (sg > 0 ? 0 : 1)], g = sg > 0 ? K.gL : K.gR, w = Math.abs(grip);
    if (w > 0.01) { _a.copy(this.fingerDir[S]).applyQuaternion(h); _b.set(x[g], x[g + 1], x[g + 2]).multiplyScalar(Math.sign(grip)); _c.copy(_b).normalize(); _a.addScaledVector(_c, -_a.dot(_c)); aim(_q, _a, _b).multiply(this.gripRest[S]); const far = h.angleTo(_q), most = lerp(4, 1.15, this.s.air); h.slerp(_q, Math.min(1, w) * Math.min(1, most / Math.max(far, 1e-3))); } // in the air a wrist bends only as far as a wrist goes, and the pole goes with the fist
    const curl = x[K.curl + (sg > 0 ? 0 : 1)], roll = (n, a, b) => R[n].copy(h).multiply(_q.setFromAxisAngle(_d.set(b, 0, 1).normalize(), a)); // fingers fold about the axis that runs through the fist
    roll(S + 'Fingers', -sg * curl * 1.15, 0.15 * sg); R[S + 'FingerTips'].copy(R[S + 'Fingers']).multiply(_q.setFromAxisAngle(_d.set(0.15 * sg, 0, 1).normalize(), -sg * curl * 1.7)); R[S + 'Thumb'].copy(h).multiply(_q.setFromAxisAngle(_d.set(0, 1, 0), -sg * curl * 0.5)); R[S + 'ThumbTip'].copy(R[S + 'Thumb']).multiply(_q.setFromAxisAngle(_d.set(0, 0, 1), -sg * curl * 0.5));
  }
  /** Where the right hand is: beside the glass on the table, round it, at the lips, or held out to the right for a neighbour's. The glass tips further the emptier it gets. */
  _lift(level) {
    const { s, x } = this, tip = s.sip * (0.5 + 0.75 * (1 - level)), c = Math.cos(tip), q = Math.sin(tip), to = s.fixR, arc = Math.sin(Math.PI * s.sip) * 0.05;
    _a.set(0.0, 0.055, 0.128).applyQuaternion(this.rot.Head).add(this.pos.Head); _a.y -= 0.075 * c; _a.z += 0.075 * q + 0.034 * c; // the rim, not the hand, meets the lips
    to.set(-0.2, TABLE + 0.02, 0.4).lerp(GLASS, s.hold).lerp(_a, s.sip).lerp(TOAST, s.clink); to.z += arc; x[K.gR] = -0.1 * s.clink; x[K.gR + 1] = c; x[K.gR + 2] = -q;
  }
  /** Move a wrist goal so that the palm, not the wrist, lands on a point. */
  _palmTo(S, goal, at) { return goal.copy(at).sub(_b.copy(this.palm[S].position).applyQuaternion(this.rot[S + 'Hand'])); }
  _grab(pose, goal) { // right hand to the board's toe edge, or to the outside of the right ski
    const f = this.pos.RightFoot, l = this.pos.LeftFoot, k = this.s.grab * this.s.air; if (pose === 'board') _b.copy(f).lerp(l, 0.42).add(_c.set(0, -0.05, 0.12)); else _b.copy(f).add(_c.set(-0.05, 0.0, 0.1)); goal.lerp(_b, k * k * (3 - 2 * k));
  }

  _clip(dt, vis) {
    const w = vis.anim || IDLE, W = this.weights, R = this.rot, P = this.pos, s = this.s; let sum = 0; for (const n in W) { W[n] += ((w[n] || 0) - W[n]) * damp(9, dt); sum += W[n]; }
    const move = W.walk + W.run, speed = Math.hypot(this.vel.x, this.vel.z), base = move > 0.01 ? (W.walk * STRIDE.walk + W.run * STRIDE.run) / move : STRIDE.walk, going = Math.min(1, move / Math.max(sum, 1e-4)), run = W.run / Math.max(sum, 1e-4), still = 1 - going, T = this.idleTime;
    // longer strides, not frantic ones, at a sprint; short ones on a slope, uphill most of all, and never quicker than legs go
    const up = clamp(-s.nz, -1, 1), short = 1 / (1 + (up > 0 ? 1.7 : 1) * Math.abs(up) + 0.5 * Math.abs(s.nx)); this.stride += (clamp(speed / (base * 1.75), 1, 1.42) * short - this.stride) * damp(7, dt); const big = this.stride;
    this.phase = (this.phase + Math.min(speed / (base * big), 2.1 + 0.8 * run) * dt) % 1; this.idleTime += dt; for (const n of BODY) R[n].set(0, 0, 0, 0); this.hip.set(0, 0, 0);
    for (const n in W) { const c = this.clips[n], k = W[n] / Math.max(sum, 1e-4); if (k < 0.002) continue; const at = n === 'idle' ? this.idleTime % c.dur : this.phase * c.dur;
      for (const tr of c.tracks) { const r = tr.at.evaluate(at); if (tr.hip) { this.hip.x += r[0] * k; this.hip.y += r[1] * k; this.hip.z += r[2] * k; continue; } const q = R[tr.bone], sg = q.x * r[0] + q.y * r[1] + q.z * r[2] + q.w * r[3] < 0 ? -k : k; q.set(q.x + r[0] * sg, q.y + r[1] * sg, q.z + r[2] * sg, q.w + r[3] * sg); } }
    for (const n of BODY) { const q = R[n].normalize(); if (/UpLeg$/.test(n)) q.slerp(_q.identity(), 1 - big); const p = this.parent[n]; if (p) q.premultiply(R[p]); } // clips are bone-local
    // where the clip puts the feet is where they tread. A stride made longer or shorter would leave the walker floating or wading, so the lower foot goes back on the floor and the hips with it
    this.hip.y -= s.dip * 0.2; P.Hips.copy(this.hip); for (const n of BODY) if (this.parent[n]) this._joint(n);
    const ankle = this.rest.LeftFoot.y, off = (Math.min(P.LeftFoot.y, P.RightFoot.y) - ankle) * going * (1 - run), swing = SIDES.map(([S], i) => { this.tread[i].copy(P[S + 'Foot']).y = Math.max(ankle * 0.85, P[S + 'Foot'].y - off); _a.set(0, -1, 0).applyQuaternion(R[S + 'UpLeg']); return Math.atan2(_a.z, -_a.y); }); this.hip.y -= off;
    // the trunk leans into the speed and into the hill, the shoulders turn against the hips, and standing still the weight goes from one leg to the other
    const lean = clamp(speed / 60, 0, 0.12) + clamp((up > 0 ? 0.45 : 0.18) * up, -0.1, 0.36) * (0.35 + 0.65 * going), twist = 0.2 * (swing[0] - swing[1]) * going * (1 - 0.5 * run), ease = still * clamp(1.4 * (Math.sin(T * 0.42) + 0.35 * Math.sin(T * 0.97 + 1)), -1, 1);
    for (const n of ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'LeftShoulder', 'RightShoulder']) R[n].premultiply(_q.setFromAxisAngle(_a.set(1, 0, 0), lean));
    this.hip.x -= 0.024 * ease; this.hip.y -= 0.008 * Math.abs(ease); R.Hips.premultiply(_q.setFromAxisAngle(_a.set(0, 0, 1), 0.045 * ease)); R.Spine.premultiply(_q.setFromAxisAngle(_a, 0.02 * ease)); for (const n of ['Neck', 'Head']) R[n].premultiply(_q.setFromAxisAngle(UP, (n === 'Head' ? 0.26 : 0.13) * still * Math.sin(T * 0.23)));
    for (const n of UPPER) if (n !== 'Neck' && n !== 'Head') R[n].premultiply(_q.setFromAxisAngle(UP, twist * (n === 'Spine' ? 0.35 : n === 'Spine1' ? 0.7 : 1)));
    if (this._turn(dt, 0.85)) for (const n of UPPER) R[n].premultiply(_q.setFromAxisAngle(UP, this.twist * (n === 'Spine' ? 0.35 : n === 'Spine1' ? 0.7 : 1)));
    // arms: at rest the clip's own, hung a little bent and clear of the body. On the move they are not the clip's, whose swing a longer stride cannot scale: each is set from the other side's leg.
    // Walking the hand stays below the belt, with the elbow a little bent all the way and more in front; running the elbow is square and the hand goes between hip and chest
    SIDES.forEach(([S, sg], i) => {
      _q.setFromAxisAngle(_a.set(1, 0, 0), -0.05 * still).multiply(_u.setFromAxisAngle(_b.set(0, 0, 1), sg * 0.07 * still)); _u.setFromAxisAngle(_a, -0.2 * still).multiply(_q); R[S + 'Arm'].premultiply(_q); R[S + 'ForeArm'].premultiply(_u); R[S + 'Hand'].premultiply(_u); if (going < 0.01) return;
      const a = clamp(lerp(0.3, 0.45, run) * (swing[1 - i] - swing[i]), -lerp(0.24, 0.5, run), lerp(0.28, 0.45, run)) + lerp(0.02, -0.12, run), front = clamp(a / 0.28, -1, 1), b = a + lerp(0.44 + 0.08 * front, 1.5 + 0.15 * front, run), out = lerp(0.09, 0.16, run);
      aim(_u, _a.set(sg * out, -Math.cos(a), Math.sin(a)), _c.set(sg * 0.3, 0, -1)).multiply(this.aimRest[S + 'Arm']); aim(_w, _b.set(sg * (out * 0.4 - lerp(0.05, 0.28, run) * (0.5 + 0.5 * front)), -Math.cos(b), Math.sin(b)), _c).multiply(this.aimRest[S + 'ForeArm']);
      _q.setFromAxisAngle(UP, twist + this.twist); R[S + 'Arm'].slerp(_u.premultiply(_q), going); _w.premultiply(_q); R[S + 'ForeArm'].slerp(_w, going); R[S + 'Hand'].slerp(_w, going); });
    P.Hips.copy(this.hip); for (const n of BODY) if (this.parent[n]) this._joint(n);
    // put each foot on the slope instead of a flat floor
    const dy = this.tread.map((p) => clamp(-(s.nx * p.x + s.nz * p.z), -0.3, 0.3)), drop = Math.min(dy[0], dy[1], 0);
    this.hip.y += drop; for (const n of BODY) P[n].y += drop;
    SIDES.forEach(([S], i) => { const foot = R[S + 'Foot'], low = this.tread[i].y < 0.16; _a.copy(this.tread[i]); _a.y += dy[i]; _c.set(0, 0, 1).applyQuaternion(R[S + 'UpLeg']); _u.copy(foot); this._ik(S, LEG, _a, _c); foot.copy(_u); if (low) foot.premultiply(_q.setFromEuler(_eu.set(Math.atan(s.nz) * 0.8, 0, -Math.atan(s.nx) * 0.8))); });
    for (const [S, sg] of SIDES) { R[S + 'Toe'].copy(R[S + 'Foot']); this.x[K.grip] = this.x[K.grip + 1] = 0; this.x[K.curl] = this.x[K.curl + 1] = 0.3 + 0.4 * W.run; _u.copy(R[S + 'Hand']); this._hand(S, sg); const d = _u.multiply(_q.copy(R[S + 'Hand']).invert()); for (const n of ['Hand', 'Fingers', 'FingerTips', 'Thumb', 'ThumbTip']) R[S + n].premultiply(d); }
  }

  // ---- gear
  _release(kind) { // skis, board and poles come off and go their own way
    const g = this.gear; for (const l of this.loose) { const on = kind === 'ski' ? l.o !== g.board : kind === 'board' ? l.o === g.board : false; if (!on || l.free) continue; l.o.updateWorldMatrix(true, false); l.o.matrixWorld.decompose(l.pos, l.quat, _a); l.free = true; l.back = 0; this.root.add(l.o);
      l.vel.copy(this.vel).multiplyScalar(0.55 + 0.35 * Math.random()).add(_b.set(Math.random() - 0.5, 0.5 + Math.random() * 0.6, Math.random() - 0.5).multiplyScalar(3.5)); l.spin.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(14); }
  }
  _recall() { for (const l of this.loose) if (l.free) l.back = 1e-3; }
  _loose(dt) {
    const w = link.world, inv = _r.copy(this.root.quaternion).invert();
    for (const l of this.loose) { if (!l.free) continue;
      l.vel.y -= 9.8 * dt; l.vel.multiplyScalar(1 - 0.4 * dt); l.pos.addScaledVector(l.vel, dt); const sp = l.spin.length(); if (sp > 0.01) l.quat.premultiply(_q.setFromAxisAngle(_a.copy(l.spin).divideScalar(sp), sp * dt)).normalize();
      const g = w ? w.terrain.height(l.pos.x, l.pos.z) : this.root.position.y; if (l.pos.y < g + 0.05) { l.pos.y = g + 0.05; if (l.vel.y < 0) l.vel.y *= -0.3; l.vel.multiplyScalar(Math.exp(-1.6 * dt)); // settle flat onto the snow
        _a.set(0, 1, 0).applyQuaternion(l.quat); _b.copy(this.normal); if (_a.dot(_b) < 0) _b.negate(); l.quat.premultiply(_q.setFromUnitVectors(_a, _b).slerp(_u.identity(), 1 - damp(7, dt))); l.spin.multiplyScalar(Math.exp(-5 * dt)); }
      if (l.back) { l.back = Math.min(1, l.back + dt / 0.4); l.home.updateWorldMatrix(true, false); l.home.matrixWorld.decompose(_a, _q, _b); const k = l.back * l.back; l.pos.lerp(_a, k); l.quat.slerp(_q, k); if (l.back >= 1) { l.free = false; l.back = 0; l.home.add(l.o); l.o.position.set(0, 0, 0); l.o.quaternion.identity(); continue; } }
      l.o.position.copy(l.pos).sub(this.root.position).applyQuaternion(inv); l.o.quaternion.copy(inv).multiply(l.quat);
    }
  }

  _gear(dt, vis) {
    const g = this.gear, kind = vis.gear, s = this.s, model = this.model, local = (o, out) => model.worldToLocal(o.getWorldPosition(out)), ski = kind === 'ski', suit = kind === 'wing' || kind === 'chute', jet = kind === 'cape' || kind === 'jet';
    g.skiL.visible = g.skiR.visible = g.bootL.visible = g.bootR.visible = g.poleL.visible = g.poleR.visible = ski; g.board.visible = kind === 'board'; g.pogo.visible = kind === 'pogo'; g.wing.mesh.visible = suit; g.jet.visible = jet; g.pack.visible = !jet && !vis.eyes && vis.pose !== 'drink' && vis.pose !== 'sit'; const bar = vis.pose === 'drink'; this.glass.visible = bar;
    if (bar !== g.hat.visible) this.helmet(!bar);
    if (bar) { const held = s.hold > 0.99, home = held ? this.palm.Right : model, o = this.glass; o.fill(clamp(vis.level ?? 1, 0, 1)); if (o.parent !== home) { home.add(o); if (held) o.position.set(0, 0, 0); else o.position.copy(GLASS); o.rotation.x = held ? Math.PI / 2 : 0; } } // it stands on the table until a hand is round it
    this._loose(dt);
    if (g.board.visible && !this.loose[2].free) { // across the two soles
      local(this.sole.Left, _a); local(this.sole.Right, _b); g.board.position.copy(_a).add(_b).multiplyScalar(0.5); _c.subVectors(_a, _b); this.sole.Right.getWorldQuaternion(_q); _d.set(0, 1, 0).applyQuaternion(_q).applyQuaternion(model.getWorldQuaternion(_u).invert());
      if (_c.lengthSq() > 1e-6) { _x.copy(_c).normalize(); _z.crossVectors(_x, _d); if (_z.lengthSq() > 1e-6) { _z.normalize(); _y.crossVectors(_z, _x); g.board.quaternion.setFromRotationMatrix(_m.makeBasis(_x, _y, _z)); } }
      if (s.air < 0.5 && this.source === 'pose') g.board.position.y = Math.min(g.board.position.y, BOARD_STAND + 0.02); }
    if (g.pogo.visible) { local(this.sole.Left, _a); local(this.sole.Right, _b); g.pogo.position.addVectors(_a, _b).multiplyScalar(0.5); g.pogo.rotation.x = 0.1; const ext = Math.max(0.09, g.pogo.position.y / Math.cos(0.1)); g.pogoRod.scale.y = Math.max(0.01, ext - 0.03); g.pogoCoil.position.y = -0.05; g.pogoCoil.scale.y = Math.max(0.05, ext - 0.12); g.pogoTip.position.y = -ext; }
    if (suit) { for (const n in this.joints) local(this.bones[n], this.joints[n]); this.back.set(0, 0, -1).applyQuaternion(this.rot.Spine1); const fly = vis.pose === 'wing'; this.inflate = this.inflate + ((fly ? 0.35 + 0.65 * s.spread : 0.06) - this.inflate) * damp(3, dt); g.wing.update(this.joints, this.back, this.inflate, fly ? s.speed : 3, s.time, fly ? s.load + 0.5 * s.prox : 0.5); }
    const under = kind === 'chute'; this.open = under ? Math.min(1, this.open + dt / 1.9) : 0; g.chute.visible = under;
    if (under) { // snivel, then cells fill from the middle out with a surge at the end
      const o = this.open, e = 1 - (1 - o) ** 2, wide = clamp((o - 0.18) / 0.72, 0, 1), w = 0.1 + 0.9 * wide * wide * (3 - 2 * wide) + Math.sin(o * 9) * 0.05 * (1 - o), y = 0.35 + 0.65 * Math.min(1, o * 3.2); g.chute.scale.set(Math.max(0.05, w), y, 0.22 + 0.78 * wide);
      g.chute.rotation.set(-0.06 * s.flare + (1 - e) * -0.5 + Math.sin(s.time * 1.1) * 0.012, 0, s.lean * 0.3 + Math.sin(s.time * 0.83) * 0.015); g.canopy.scale.setScalar(1 + 0.006 * Math.sin(s.time * 11)); }
    if (jet) { const flying = vis.pose === 'superman' || vis.pose === 'hover'; this.fold += ((flying ? 0 : 1) - this.fold) * damp(flying ? 6 : 3.5, dt); const a = this.fold * 1.72, roll = s.lean * 0.05; g.jetL.rotation.y = a + roll; g.jetR.rotation.y = -a + roll;
      this.power += ((vis.pose === 'hover' ? 0.45 : vis.pose === 'superman' ? 0.55 + 0.45 * Math.max(s.boost, clamp((s.speed - 60) / 90, 0, 1)) : 0) - this.power) * damp(5, dt); g.jetFlame.visible = this.power > 0.02; const u = g.jetFlame.material.uniforms; u.uPower.value = this.power; u.uTime.value = s.time; }
  }
}
/** Lamplight as one direction and one colour, worked out per frame for the spot the rider stands on. */
const WARM = { uniforms: { uWarmDir: { value: link.warm.dir }, uWarmCol: { value: link.warm.col } }, fragmentPars: 'uniform vec3 uWarmDir, uWarmCol;', fragmentEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * uWarmCol * ( 0.25 + 0.75 * max( dot( unit( vWNrm ), uWarmDir ), 0.0 ) );' };

/** A tall glass in the frame of the palm, where +Z runs up out of the fist. `fill(level)` sets how much beer is left; the foam rides on top. */
function beerGlass() {
  const g = new THREE.Group(), H = 0.15, turn = (pts, m) => { const o = new THREE.Mesh(new THREE.LatheGeometry(pts.map(([r, y]) => new THREE.Vector2(r, y)), 20), m); g.add(o); return o; }, r = (y) => 0.031 + 0.008 * y / H;
  const beer = turn([[0, 0.012], [r(0), 0.012], [r(H * 0.9), H * 0.9], [0, H * 0.9]], patchLit(new THREE.MeshStandardMaterial({ color: 0xf09408, roughness: 0.3, emissive: 0xd06a00, emissiveIntensity: 0.4 }), { key: 'beer', ...WARM })), foam = turn([[0, 0], [0.034, 0], [0.0365, 0.012], [0.033, 0.021], [0.018, 0.026], [0, 0.027]], patchLit(new THREE.MeshStandardMaterial({ color: 0xfff4dc, roughness: 0.9 }), { key: 'foam', ...WARM }));
  const shell = turn([[0, 0], [0.034, 0], [0.034, 0.006], [0.0335, 0.012], [r(H) + 0.002, H], [r(H), H], [0.032, 0.014], [0, 0.012]], patchLit(new THREE.MeshStandardMaterial({ color: 0xb4c4cc, roughness: 0.05, transparent: true, opacity: 0.13, depthWrite: false }), { key: 'glass-prop' })); shell.renderOrder = 2; beer.castShadow = true;
  g.rotation.x = Math.PI / 2; for (const o of g.children) o.position.y = -0.075; // the hand closes round the middle
  g.fill = (level) => { beer.visible = foam.visible = level > 0.02; beer.scale.y = Math.max(0.02, level); beer.position.y = -0.075 + 0.012 * (1 - level); foam.position.y = -0.075 + 0.012 + (H * 0.9 - 0.012) * level; foam.scale.set(0.86 + 0.14 * level, 0.35 + 0.65 * level, 0.86 + 0.14 * level); };
  return g;
}
const GLASS = new V(-0.33, TABLE + 0.075, 0.5), TOAST = new V(-0.46, TABLE + 0.375, 0.52); // the middle of the glass, seen from the seat
const TUMBLE = { t: 0, speed: 12, kind: 'fall' }, IDLE = { idle: 1 }, STRIDE = { walk: 1.496, run: 2.357 };
const TWIST = { ski: 0.8, board: 0.8, pogo: 0.3, chute: 0.25, wing: 0, superman: 0, hover: 0.5 };
const BODY = ['Hips', 'Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand', 'UpLeg', 'Leg', 'Foot', 'Toe'].map((n) => s + n))];
const UPPER = ['Spine', 'Spine1', 'Spine2', 'Neck', 'Head', ...['Left', 'Right'].flatMap((s) => ['Shoulder', 'Arm', 'ForeArm', 'Hand'].map((n) => s + n))];
