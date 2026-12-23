// The rider: a rigged humanoid (three.js "Xbot", Mixamo skeleton) with keyframed walk/run and a procedural
// pose solver for the sports, plus all the gear (skis, board, wingsuit membranes, cape, pogo stick, parachute).
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { patchLit } from './lighting.js';

// [bone, child used to define its direction, pose key]
const CHAIN = [
  ['Hips', 'Spine', 'hips'], ['Spine', 'Spine1', 'spine'], ['Spine1', 'Spine2', 'spine'], ['Spine2', 'Neck', 'chest'], ['Neck', 'Head', 'head'], ['Head', 'HeadTop_End', 'head'],
  ['LeftShoulder', null, null], ['LeftArm', 'LeftForeArm', 'lArm'], ['LeftForeArm', 'LeftHand', 'lFore'], ['LeftHand', 'LeftHandMiddle1', 'lFore'],
  ['RightShoulder', null, null], ['RightArm', 'RightForeArm', 'rArm'], ['RightForeArm', 'RightHand', 'rFore'], ['RightHand', 'RightHandMiddle1', 'rFore'],
  ['LeftUpLeg', 'LeftLeg', 'lThigh'], ['LeftLeg', 'LeftFoot', 'lShin'], ['LeftFoot', 'LeftToeBase', 'lFoot'],
  ['RightUpLeg', 'RightLeg', 'rThigh'], ['RightLeg', 'RightFoot', 'rShin'], ['RightFoot', 'RightToeBase', 'rFoot'],
];
const KEYS = ['hips', 'spine', 'chest', 'head', 'lArm', 'lFore', 'rArm', 'rFore', 'lThigh', 'lShin', 'lFoot', 'rThigh', 'rShin', 'rFoot'];

/** Build a full pose from the left side; right side mirrors unless given. Directions are in character space: +Y up, +Z forward, +X left. */
function pose(p) {
  const out = { hips: [0, 1, 0], spine: [0, 1, 0], head: [0, 1, 0.05], lFoot: [0.05, -0.25, 1], ...p };
  out.chest ??= out.spine;
  for (const k of ['Arm', 'Fore', 'Thigh', 'Shin', 'Foot']) out['r' + k] ??= [-out['l' + k][0], out['l' + k][1], out['l' + k][2]];
  return out;
}
const sc = (a) => [0, Math.cos(a), Math.sin(a)];

export const POSES = {
  stand: () => pose({ lArm: [0.22, -0.97, 0.02], lFore: [0.12, -0.98, 0.12], lThigh: [0.06, -1, 0.02], lShin: [0.03, -1, -0.03] }),
  ski: ({ crouch = 0.3, lean = 0 }) => pose({
    hips: sc(0.1 + 0.25 * crouch), spine: sc(0.38 + 0.55 * crouch), head: sc(0.05 - 0.25 * crouch),
    lArm: [0.42 - lean * 0.2, -0.78, 0.5 + crouch * 0.3], lFore: [0.05, -0.2 + crouch * 0.5, 0.95], rArm: [-0.42 - lean * 0.2, -0.78, 0.5 + crouch * 0.3], rFore: [-0.05, -0.2 + crouch * 0.5, 0.95],
    lThigh: [0.1 + lean * 0.25, -Math.cos(0.65 + 0.55 * crouch), Math.sin(0.65 + 0.55 * crouch)], lShin: [lean * 0.25, -Math.cos(0.5 + 0.4 * crouch), -Math.sin(0.5 + 0.4 * crouch)],
    rThigh: [-0.1 + lean * 0.25, -Math.cos(0.65 + 0.55 * crouch), Math.sin(0.65 + 0.55 * crouch)], rShin: [lean * 0.25, -Math.cos(0.5 + 0.4 * crouch), -Math.sin(0.5 + 0.4 * crouch)],
    lFoot: [0, -0.05, 1],
  }),
  board: ({ crouch = 0.3, lean = 0 }) => pose({
    spine: [0, 0.93, 0.25 + 0.3 * crouch + lean * 0.3], head: [0.5, 0.85, 0.1],
    lArm: [0.85, -0.4 + lean * 0.3, 0.25], lFore: [0.8, -0.5, 0.3], rArm: [-0.8, -0.45 - lean * 0.3, 0.3], rFore: [-0.6, -0.6, 0.5],
    lThigh: [0.42, -0.82 + 0.2 * crouch, 0.38 + 0.3 * crouch], lShin: [0.02, -0.9, -0.36 - 0.3 * crouch], lFoot: [0.25, -0.05, 1],
    rThigh: [-0.42, -0.82 + 0.2 * crouch, 0.38 + 0.3 * crouch], rShin: [-0.02, -0.9, -0.36 - 0.3 * crouch], rFoot: [-0.25, -0.05, 1],
  }),
  wing: ({ spread = 1 }) => pose({
    head: [0, 0.78, -0.62], lArm: [0.55 + 0.3 * spread, -0.85 + 0.35 * spread, 0.02], lFore: [0.5 + 0.38 * spread, -0.86 + 0.4 * spread, 0.06],
    lThigh: [0.06 + 0.2 * spread, -0.98, 0], lShin: [0.05 + 0.18 * spread, -0.98, -0.06], lFoot: [0.1, -1, 0.1],
  }),
  superman: () => pose({
    head: [0, 0.74, -0.67], rArm: [-0.06, 1, 0.06], rFore: [0.02, 1, 0.05], lArm: [0.28, -0.95, 0.06], lFore: [0.1, -0.98, 0.14],
    lThigh: [0.05, -1, -0.03], lShin: [0.04, -1, -0.07], lFoot: [0, -1, 0.12],
  }),
  hover: () => pose({
    lArm: [0.42, -0.9, 0.05], lFore: [0.3, -0.92, 0.2], lThigh: [0.08, -0.93, 0.36], lShin: [0.02, -0.9, -0.42], rThigh: [-0.06, -1, 0.02], rShin: [-0.03, -1, -0.05], lFoot: [0, -0.8, 0.6], rFoot: [0, -0.8, 0.6],
  }),
  pogo: ({ crouch = 0.2 }) => pose({
    spine: sc(0.16 + 0.2 * crouch), lArm: [0.28, -0.86, 0.42], lFore: [-0.42, -0.5 + 0.3 * crouch, 0.76],
    lThigh: [0.13, -Math.cos(0.3 + 0.9 * crouch), Math.sin(0.3 + 0.9 * crouch)], lShin: [0, -Math.cos(0.25 + 0.8 * crouch), -Math.sin(0.25 + 0.8 * crouch)], lFoot: [0.15, -0.05, 1],
  }),
  fall: () => pose({ spine: sc(-0.1), lArm: [0.72, 0.5, 0.2], lFore: [0.5, 0.82, 0.25], lThigh: [0.2, -0.9, 0.38], lShin: [0.08, -0.85, -0.5] }),
  chute: () => pose({ lArm: [0.36, 0.9, 0.16], lFore: [0.08, 1, 0.1], lThigh: [0.1, -0.9, 0.42], lShin: [0.02, -0.98, -0.15] }),
  tumble: () => pose({ spine: sc(0.7), head: sc(0.6), lArm: [0.5, -0.3, 0.8], lFore: [-0.3, 0.3, 0.9], lThigh: [0.2, -0.2, 0.95], lShin: [0.05, -0.9, -0.4] }),
};

export async function loadCharacter(baseUrl = '') {
  const gltf = await new GLTFLoader().loadAsync(baseUrl + '/models/Xbot.glb');
  return new Character(gltf);
}

export class Character {
  constructor(gltf) {
    this.root = new THREE.Group();          // world position + orientation of the rider
    this.model = gltf.scene; this.root.add(this.model);
    this.bones = {}; this.skinned = [];
    this.model.traverse((o) => {
      if (o.isBone) this.bones[o.name.replace('mixamorig', '')] = o;
      if (o.isSkinnedMesh) { o.castShadow = true; o.receiveShadow = true; o.frustumCulled = false; this.skinned.push(o); }
    });
    const suit = { Beta_Surface: [0xd4431f, 0.62], Beta_Joints: [0x15181d, 0.5] };
    for (const m of this.skinned) {
      const [c, r] = suit[m.material.name] || [0xd4431f, 0.6];
      m.material = patchLit(new THREE.MeshStandardMaterial({ color: c, roughness: r, metalness: 0.05 }), { key: 'rider' });
    }
    // bind-pose reference frames
    this.model.updateMatrixWorld(true);
    const q = new THREE.Quaternion(), a = new THREE.Vector3(), b = new THREE.Vector3();
    this.rest = {};
    for (const [name, child] of CHAIN) {
      const bone = this.bones[name];
      const restQ = bone.getWorldQuaternion(new THREE.Quaternion());
      const dir = child ? this.bones[child].getWorldPosition(b).clone().sub(bone.getWorldPosition(a)).normalize() : null;
      this.rest[name] = { q: restQ, dir, local: bone.quaternion.clone(), parentQ: bone.parent.isBone ? null : bone.parent.getWorldQuaternion(new THREE.Quaternion()) };
    }
    this.hipsRest = this.bones.Hips.position.clone();
    this.cur = null; this.dirs = {}; for (const k of KEYS) this.dirs[k] = new THREE.Vector3(0, 1, 0);
    this.posed = false;

    this.mixer = new THREE.AnimationMixer(this.model); this.actions = {};
    for (const clip of gltf.animations) if (['idle', 'walk', 'run'].includes(clip.name)) { const act = this.mixer.clipAction(clip); act.play(); act.setEffectiveWeight(clip.name === 'idle' ? 1 : 0); this.actions[clip.name] = act; }
    this.weights = { idle: 1, walk: 0, run: 0 };
    this._buildGear();
    this._v = new THREE.Vector3(); this._v2 = new THREE.Vector3(); this._q = new THREE.Quaternion(); this._q2 = new THREE.Quaternion(); this._map = new Map();
  }

  _buildGear() {
    const std = (color, rough = 0.5, metal = 0.1, extra = {}) => patchLit(new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra }), { key: 'gear' + (extra.side ?? '') });
    const g = (this.gear = {});
    // helmet and goggles ride on the head bone (bone space is in centimetres)
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(11.4, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.6), std(0x1b2026, 0.35, 0.2)); helmet.position.set(0, 8.6, 1.2);
    const goggles = new THREE.Mesh(new THREE.CylinderGeometry(10.4, 10.4, 4.2, 18, 1, true, -0.95, 1.9), std(0xe8962a, 0.08, 0.7)); goggles.position.set(0, 7.2, 2.2);
    helmet.castShadow = true; this.bones.Head.add(helmet, goggles);

    const ski = () => {
      const s = new THREE.Shape(); s.moveTo(-0.045, -0.85); s.lineTo(0.045, -0.85); s.lineTo(0.05, 0.7); s.quadraticCurveTo(0.04, 0.9, 0, 0.93); s.quadraticCurveTo(-0.04, 0.9, -0.05, 0.7); s.closePath();
      const geo = new THREE.ExtrudeGeometry(s, { depth: 0.018, bevelEnabled: false }); geo.rotateX(Math.PI / 2);
      const p = geo.attributes.position; for (let i = 0; i < p.count; i++) { const z = p.getZ(i); if (z > 0.6) p.setY(i, p.getY(i) + (z - 0.6) ** 2 * 0.9); }
      geo.computeVertexNormals(); const m = new THREE.Mesh(geo, std(0x12161b, 0.3, 0.3)); m.castShadow = true; return m;
    };
    g.skiL = ski(); g.skiR = ski();
    const pole = () => { const m = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.006, 1.15, 6).translate(0, -0.55, 0), std(0xbfc4c8, 0.3, 0.8)); m.castShadow = true; return m; };
    g.poleL = pole(); g.poleR = pole();
    const bs = new THREE.Shape(); const bw = 0.135, bl = 0.62;
    bs.moveTo(-bl, -bw); bs.lineTo(bl, -bw); bs.absarc(bl, 0, bw, -Math.PI / 2, Math.PI / 2, false); bs.lineTo(-bl, bw); bs.absarc(-bl, 0, bw, Math.PI / 2, Math.PI * 1.5, false);
    const bgeo = new THREE.ExtrudeGeometry(bs, { depth: 0.02, bevelEnabled: false }); bgeo.rotateX(Math.PI / 2);
    { const p = bgeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = Math.abs(p.getX(i)); if (x > 0.55) p.setY(i, p.getY(i) + (x - 0.55) ** 2 * 1.4); } bgeo.computeVertexNormals(); }
    g.board = new THREE.Mesh(bgeo, std(0x1e6fb8, 0.3, 0.2)); g.board.castShadow = true;

    // wingsuit membranes: rebuilt every frame from the skeleton
    const wg = new THREE.BufferGeometry(); wg.setAttribute('position', new THREE.BufferAttribute(new Float32Array(15 * 3), 3).setUsage(THREE.DynamicDrawUsage));
    wg.setIndex([0, 1, 2, 1, 3, 2, 4, 6, 5, 5, 6, 7, 8, 9, 10, 2, 3, 11, 6, 12, 7]);
    g.wing = new THREE.Mesh(wg, std(0x1a1d22, 0.7, 0, { side: THREE.DoubleSide })); g.wing.castShadow = true; g.wing.frustumCulled = false;

    const cg = new THREE.PlaneGeometry(0.62, 1.3, 6, 10); this._capeRest = cg.attributes.position.array.slice();
    g.cape = new THREE.Mesh(cg, std(0xb8121b, 0.55, 0, { side: THREE.DoubleSide })); g.cape.castShadow = true; g.cape.frustumCulled = false;

    const pogo = new THREE.Group();
    const steel = std(0xd8dde2, 0.25, 0.9), red = std(0xe3271c, 0.4, 0.2), rubber = std(0x111315, 0.8, 0);
    const shaft = g.pogoShaft = new THREE.Mesh(new THREE.CylinderGeometry(0.028, 0.028, 1.15, 10).translate(0, 0.62, 0), red);
    const bar = g.pogoBar = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8).rotateZ(Math.PI / 2).translate(0, 1.2, 0), rubber);
    const pegs = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.035, 0.11).translate(0, 0.06, 0), steel);
    g.pogoRod = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 8).translate(0, -0.2, 0), steel);
    const spring = new THREE.Mesh(new THREE.TorusGeometry(0.045, 0.011, 6, 14).rotateX(Math.PI / 2), steel);
    g.pogoSpring = new THREE.Group(); for (let i = 0; i < 7; i++) { const s = spring.clone(); s.position.y = -i * 0.055; g.pogoSpring.add(s); }
    g.pogoTip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), rubber);
    pogo.add(shaft, bar, pegs, g.pogoRod, g.pogoSpring, g.pogoTip); pogo.traverse((o) => { if (o.isMesh) o.castShadow = true; }); g.pogo = pogo;

    const chute = new THREE.Group();
    const cgeo = new THREE.PlaneGeometry(8.4, 3.2, 14, 3); cgeo.rotateX(-Math.PI / 2);
    { const p = cgeo.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i) / 4.2; p.setY(i, 7.6 - x * x * 1.7 + Math.cos(p.getZ(i) / 1.6 * 1.4) * 0.22 + Math.abs(Math.sin(x * 10.5)) * 0.1); } cgeo.computeVertexNormals(); }
    const canopy = new THREE.Mesh(cgeo, std(0xf2a11b, 0.6, 0, { side: THREE.DoubleSide })); canopy.castShadow = true;
    const lp = []; for (let i = -3; i <= 3; i++) for (const z of [-1.3, 1.3]) { const x = i * 1.3; lp.push(x * 0.04 + Math.sign(i || 1) * 0.2, 1.5, 0, x, 7.6 - (x / 4.2) ** 2 * 1.7, z); }
    chute.add(canopy, new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)), new THREE.LineBasicMaterial({ color: 0x202428 })));
    g.chute = chute;

    for (const k of ['skiL', 'skiR', 'poleL', 'poleR', 'board', 'wing', 'cape', 'pogo', 'chute']) { g[k].visible = false; this.root.add(g[k]); }
  }

  /** Position of a bone in rider space (the frame of this.root). */
  _local(name, out) { return this.root.worldToLocal(this.bones[name].getWorldPosition(out)); }

  /**
   * vis: { anim: {idle,walk,run weights}|null, pose: fn-name, params, gear, anchor: 'feet'|'hips', squash, time, speed }
   */
  update(dt, vis) {
    const g = this.gear, B = this.bones;
    if (vis.pose) {
      const target = POSES[vis.pose](vis.params || {});
      if (!this.posed) { // seed from wherever the animation left the limbs, so the change of pose is smooth
        this.root.updateMatrixWorld(true);
        for (const [name, child, key] of CHAIN) if (child && key && (name !== 'Spine1' && name !== 'Head' && !name.endsWith('Hand'))) {
          this._local(child, this._v).sub(this._local(name, this._v2)).normalize(); this.dirs[key].copy(this._v);
        }
        this.posed = true; B.Hips.position.copy(this.hipsRest);
      }
      const k = 1 - Math.exp(-(vis.snap ? 60 : 11) * dt);
      for (const key of KEYS) { const t = target[key]; this.dirs[key].lerp(this._v.set(t[0], t[1], t[2]).normalize(), k).normalize(); }
      const cur = this._map; cur.clear();
      for (const [name, child, key] of CHAIN) {
        const bone = B[name], r = this.rest[name], pq = r.parentQ || cur.get(bone.parent);
        if (key && r.dir) {
          const q = new THREE.Quaternion().setFromUnitVectors(r.dir, this.dirs[key]).multiply(r.q);
          bone.quaternion.copy(this._q.copy(pq).invert()).multiply(q); cur.set(bone, q);
        } else { bone.quaternion.copy(r.local); cur.set(bone, new THREE.Quaternion().copy(pq).multiply(r.local)); }
      }
    } else {
      this.posed = false;
      const w = vis.anim || { idle: 1, walk: 0, run: 0 };
      for (const n of ['idle', 'walk', 'run']) { this.weights[n] += ((w[n] || 0) - this.weights[n]) * (1 - Math.exp(-10 * dt)); this.actions[n]?.setEffectiveWeight(this.weights[n]); }
      this.mixer.timeScale = vis.animSpeed ?? 1; this.mixer.update(dt);
      B.Hips.position.x = this.hipsRest.x; B.Hips.position.z = this.hipsRest.z;
    }
    const sq = vis.squash ?? 1; this.model.scale.set(1 / Math.sqrt(sq), sq, 1 / Math.sqrt(sq));
    // anchor the model inside the rider frame
    this.model.position.set(0, 0, 0); this.root.updateMatrixWorld(true);
    if (vis.pose) {
      if (vis.anchor === 'hips') { this._local('Hips', this._v); this.model.position.set(-this._v.x, -this._v.y, -this._v.z); }
      else { const l = this._local('LeftToeBase', this._v).y, r = this._local('RightToeBase', this._v2).y, l2 = this._local('LeftFoot', this._v).y - 0.09, r2 = this._local('RightFoot', this._v2).y - 0.09;
        this.model.position.y = -Math.min(l, r, l2, r2) + (vis.sole ?? 0.03); }
      this.root.updateMatrixWorld(true);
    }
    this._gear(dt, vis);
  }

  _gear(dt, vis) {
    const g = this.gear, gear = vis.gear, v = this._v;
    const show = (k, on) => { g[k].visible = on; return on; };
    const skis = gear === 'ski';
    for (const [k, foot, side] of [['skiL', 'LeftFoot', 1], ['skiR', 'RightFoot', -1]]) if (show(k, skis)) { this._local(foot, v); g[k].position.set(v.x, 0.0, v.z + 0.12); g[k].rotation.set(0, 0, 0); }
    for (const [k, hand, s] of [['poleL', 'LeftHand', 1], ['poleR', 'RightHand', -1]]) if (show(k, skis)) { this._local(hand, v); g[k].position.copy(v); g[k].rotation.set(0.75 + (vis.params?.crouch ?? 0) * 0.5, 0, s * 0.12); }
    if (show('board', gear === 'board')) { this._local('LeftFoot', v); this._local('RightFoot', this._v2); g.board.position.set((v.x + this._v2.x) / 2, 0.0, (v.z + this._v2.z) / 2 + 0.06); }
    if (show('wing', gear === 'wing')) {
      const p = g.wing.geometry.attributes.position, set = (i, name, ox = 0, oy = 0) => { this._local(name, v); p.setXYZ(i, v.x + ox, v.y + oy, v.z - 0.02); };
      set(0, 'LeftArm'); set(1, 'LeftHand'); set(2, 'LeftUpLeg', 0.06); set(3, 'LeftLeg', 0.05);
      set(4, 'RightArm'); set(5, 'RightHand'); set(6, 'RightUpLeg', -0.06); set(7, 'RightLeg', -0.05);
      set(8, 'Hips', 0, -0.12); set(9, 'LeftFoot'); set(10, 'RightFoot'); set(11, 'LeftFoot'); set(12, 'RightFoot');
      p.needsUpdate = true; g.wing.geometry.computeVertexNormals();
    }
    if (show('cape', gear === 'cape')) {
      const p = g.cape.geometry.attributes.position, rest = this._capeRest, t = vis.time || 0, sp = Math.min(1, (vis.speed || 0) / 40);
      this._local('Neck', v); const nx = v.x, ny = v.y, nz = v.z;
      for (let i = 0; i < p.count; i++) {
        const x = rest[i * 3], d = 0.65 - rest[i * 3 + 1]; // d: distance down the cape from the shoulders
        const wave = Math.sin(t * (6 + sp * 14) - d * 5 + x * 3) * (0.02 + 0.07 * sp) * d;
        p.setXYZ(i, nx + x * (0.75 + d * 0.25), ny - 0.04 - d * (0.96 + 0.04 * sp), nz - 0.1 - d * (0.22 - 0.16 * sp) + wave);
      }
      p.needsUpdate = true; g.cape.geometry.computeVertexNormals();
    }
    if (show('pogo', gear === 'pogo')) {
      this._local('LeftFoot', v); this._local('RightFoot', this._v2); const c = vis.params?.crouch ?? 0, ext = 0.42 - c * 0.3;
      g.pogo.position.set((v.x + this._v2.x) / 2, ext, (v.z + this._v2.z) / 2 + 0.05);
      this._local('LeftHand', v); this._local('RightHand', this._v2); const hy = (v.y + this._v2.y) / 2 - ext, hz = (v.z + this._v2.z) / 2 - g.pogo.position.z;
      g.pogo.rotation.x = Math.atan2(hz, hy) * 0.9; g.pogoBar.position.y = Math.hypot(hy, hz) - 1.2; g.pogoShaft.scale.y = Math.hypot(hy, hz) / 1.2;
      g.pogoRod.scale.y = ext / 0.42; g.pogoTip.position.y = -ext + 0.03; g.pogoSpring.scale.y = Math.max(0.2, ext / 0.42); g.pogoSpring.position.y = -0.02;
    }
    if (show('chute', gear === 'chute')) { g.chute.rotation.z = (vis.params?.lean ?? 0) * 0.25; }
  }
}
