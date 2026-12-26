// Reading the Rocketbox sources, and the rider's skeleton: every Rocketbox adult has the same one, so clothes, hands and heads can be taken from different people.
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
export const root = fileURLToPath(new URL('../..', import.meta.url)), SRC = process.argv[2];
globalThis.window = globalThis.self = globalThis; globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(v) {} }) };
export const THREE = await import(root + 'node_modules/three/build/three.module.js');
const { FBXLoader } = await import(root + 'node_modules/three/examples/jsm/loaders/FBXLoader.js');
export const V = THREE.Vector3, Q = THREE.Quaternion;
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
export const fbx = (f) => { const b = readFileSync(`${SRC}/${f}`), o = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); o.updateMatrixWorld(true); return o; };
/** An uncompressed TGA as { w, h, n: channels, d }. */
export const tga = (f) => { const b = readFileSync(`${SRC}/${f}`), w = b.readUInt16LE(12), h = b.readUInt16LE(14), n = b[16] >> 3, o = 18 + b[0], up = !(b[17] & 32), d = new Uint8Array(w * h * n); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = o + ((up ? h - 1 - y : y) * w + x) * n, j = (y * w + x) * n; d[j] = b[i + 2]; d[j + 1] = b[i + 1]; d[j + 2] = b[i]; if (n > 3) d[j + 3] = b[i + 3]; } return { w, h, n, d }; };

// name, parent, Rocketbox bones folded into it (the first one gives the joint position)
export const BONES = [
  ['Hips', null, ['Pelvis', 'Bip01']], ['Spine', 'Hips', ['Spine']], ['Spine1', 'Spine', ['Spine1']], ['Spine2', 'Spine1', ['Spine2']], ['Neck', 'Spine2', ['Neck']], ['Head', 'Neck', ['Head']],
  ...['L', 'R'].flatMap((s) => { const S = s === 'L' ? 'Left' : 'Right', a = (n) => `${s}_${n}`; return [
    [S + 'Shoulder', 'Spine2', [a('Clavicle')]], [S + 'Arm', S + 'Shoulder', [a('UpperArm')]], [S + 'ForeArm', S + 'Arm', [a('Forearm')]], [S + 'Hand', S + 'ForeArm', [a('Hand')]],
    [S + 'Thumb', S + 'Hand', [a('Finger0')]], [S + 'ThumbTip', S + 'Thumb', [a('Finger01'), a('Finger02')]],
    [S + 'Fingers', S + 'Hand', [a('Finger2'), a('Finger1'), a('Finger3'), a('Finger4')]],
    [S + 'FingerTips', S + 'Fingers', ['1', '2', '3', '4'].flatMap((k) => [a(`Finger${k}1`), a(`Finger${k}2`)]).sort((x, y) => (x.endsWith('21') ? -1 : 0) - (y.endsWith('21') ? -1 : 0))],
    [S + 'UpLeg', 'Hips', [a('Thigh')]], [S + 'Leg', S + 'UpLeg', [a('Calf')]], [S + 'Foot', S + 'Leg', [a('Foot')]], [S + 'Toe', S + 'Foot', [a('Toe0')]],
  ]; }),
  // small joints the poses know nothing about: the character moves them by itself, after everything else
  ['_LidL', 'Head', ['LEyeBlinkTop']], ['_LidR', 'Head', ['REyeBlinkTop']], ['_EyeL', 'Head', ['LEye']], ['_EyeR', 'Head', ['REye']],
  ['_Hood', 'Spine2', []], ['_StringL', 'Spine2', []], ['_StringR', 'Spine2', []], ['_Hem', 'Hips', []],
];
export const B = Object.fromEntries(BONES.map(([n], i) => [n, i]));
const folded = {}; BONES.forEach(([, , list], i) => list.forEach((n) => { folded[n] = i; }));

/** A clothed person: { soup(material) -> corners, joints, turn } in metres, feet at the origin, facing +z. */
export function person(file) {
  const o = fbx(file); let skin; const src = {}; o.traverse((x) => { if (x.isSkinnedMesh) skin = x; if (x.isBone) src[x.name.replace('Bip01_', '')] = x; });
  const bone = skin.skeleton.bones.map((b) => { let q = b; while (folded[q.name.replace('Bip01_', '')] === undefined) q = q.parent; return folded[q.name.replace('Bip01_', '')]; });
  const g = skin.geometry, A = g.attributes, nm = new THREE.Matrix3().getNormalMatrix(skin.matrixWorld), names = [].concat(skin.material).map((m) => m.name);
  const corners = []; for (const r of g.groups) for (let i = r.start; i < r.start + r.count; i++) { const w = {}; for (let j = 0; j < 4; j++) { const x = A.skinWeight.getComponent(i, j); if (x > 0) { const b = bone[A.skinIndex.getComponent(i, j)]; w[b] = (w[b] || 0) + x; } }
    corners.push({ p: new V().fromBufferAttribute(A.position, i).applyMatrix4(skin.matrixWorld).multiplyScalar(0.01).toArray(), n: new V().fromBufferAttribute(A.normal, i).applyMatrix3(nm).normalize().toArray(), uv: [A.uv.getX(i), 1 - A.uv.getY(i)], w, mat: names[r.materialIndex].replace(/^m\d+_/, '') }); }
  return { corners, at: (n) => src[n].getWorldPosition(new V()).multiplyScalar(0.01), turn: (n) => src[n].getWorldQuaternion(new Q()), names: Object.keys(src) };
}
/** Whole triangles for which `keep` holds: keep([x, y, z] middle, [u, v] middle, corners). */
export const pick = (corners, keep) => { const out = []; for (let i = 0; i < corners.length; i += 3) { const t = corners.slice(i, i + 3), m = [0, 1, 2].map((k) => (t[0].p[k] + t[1].p[k] + t[2].p[k]) / 3), u = [0, 1].map((k) => (t[0].uv[k] + t[1].uv[k] + t[2].uv[k]) / 3); if (keep(m, u, t)) out.push(...t); } return out; };
