// Reading the sources for the living things: Rocketbox FBX files, their textures, and the rider that is already in the game.
import { readFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
export const root = fileURLToPath(new URL('../..', import.meta.url)), sharp = createRequire(import.meta.url)('sharp');
globalThis.window = globalThis.self = globalThis;
const ink = new Proxy(() => ink, { get: (t, k) => (k === Symbol.toPrimitive ? () => 0 : ink), set: () => true });
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(v) {} }), createElement: () => ({ getContext: () => ink }) };
export const THREE = await import(root + 'node_modules/three/build/three.module.js');
const { FBXLoader } = await import(root + 'node_modules/three/examples/jsm/loaders/FBXLoader.js');
export const V = THREE.Vector3, Q = THREE.Quaternion, SRC = process.argv[2];
export const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
export const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

const quiet = (fn) => { const w = console.warn; console.warn = () => {}; try { return fn(); } finally { console.warn = w; } };
export const fbx = (f) => { const b = readFileSync(`${SRC}/${f}`), o = quiet(() => new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), '')); o.updateMatrixWorld(true); return o; };
export const tga = (f) => {
  const b = readFileSync(`${SRC}/${f}`), w = b.readUInt16LE(12), h = b.readUInt16LE(14), n = b[16] >> 3, o = 18 + b[0], up = !(b[17] & 32), d = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = o + ((up ? h - 1 - y : y) * w + x) * n, j = (y * w + x) * 3; d[j] = b[i + 2]; d[j + 1] = b[i + 1]; d[j + 2] = b[i]; }
  return { w, h, d };
};
/** Scale an image to w x h and return raw RGB. */
export const scaled = async ({ w, h, d }, W, H) => sharp(d, { raw: { width: w, height: h, channels: 3 } }).resize(W, H, { fit: 'fill', kernel: 'lanczos3' }).raw().toBuffer();

/** One skinned FBX as a triangle soup in metres: { p, n, uv: [u, v], w: { bone: weight }, mat }, with bones folded into the names of `fold(bone)`. */
export function soup(file, fold) {
  const o = fbx(file); let skin; const src = {}; o.traverse((x) => { if (x.isSkinnedMesh) skin = x; if (x.isBone) src[x.name] = x; });
  const g = skin.geometry, A = g.attributes, nm = new THREE.Matrix3().getNormalMatrix(skin.matrixWorld), names = [].concat(skin.material).map((m) => m.name);
  const bone = skin.skeleton.bones.map((b) => { let q = b; while (q && fold(q.name) === undefined) q = q.parent; return fold(q ? q.name : ''); }), out = [];
  const groups = g.groups.length ? g.groups : [{ start: 0, count: A.position.count, materialIndex: 0 }];
  for (const r of groups) for (let i = r.start; i < r.start + r.count; i++) {
    const w = {}; for (let j = 0; j < 4; j++) { const x = A.skinWeight.getComponent(i, j); if (x > 0) { const b = bone[A.skinIndex.getComponent(i, j)]; w[b] = (w[b] || 0) + x; } }
    out.push({ p: new V().fromBufferAttribute(A.position, i).applyMatrix4(skin.matrixWorld).multiplyScalar(0.01), n: new V().fromBufferAttribute(A.normal, i).applyMatrix3(nm).normalize(), uv: [A.uv.getX(i), 1 - A.uv.getY(i)], w, mat: names[r.materialIndex] });
  }
  return { verts: out, at: (n) => src[n].getWorldPosition(new V()).multiplyScalar(0.01), turn: (n) => src[n].getWorldQuaternion(new Q()), has: (n) => !!src[n] };
}

/** The rider's mesh, skeleton and colour sheet, taken from the finished model. */
export async function rider() {
  const b = readFileSync(root + 'tools/build_life/skier.glb'), len = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + len)), bin = b.subarray(28 + len);
  const read = (i) => { const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], T = { 5120: Int8Array, 5121: Uint8Array, 5123: Uint16Array, 5126: Float32Array }[a.componentType], unit = a.normalized ? { 5120: 127, 5121: 255, 5123: 65535 }[a.componentType] : 1, stride = v.byteStride || n * T.BYTES_PER_ELEMENT, get = { 5120: 'readInt8', 5121: 'readUInt8', 5123: 'readUInt16LE', 5126: 'readFloatLE' }[a.componentType];
    return Array.from({ length: a.count }, (_, k) => Array.from({ length: n }, (_, c) => bin[get]((v.byteOffset || 0) + (a.byteOffset || 0) + k * stride + c * T.BYTES_PER_ELEMENT) / unit)); };
  const joints = j.skins[0].joints.map((n) => j.nodes[n]), names = joints.map((n) => n.name), parent = {}, rest = {};
  joints.forEach((n) => (n.children || []).forEach((c) => { parent[j.nodes[c].name] = n.name; }));
  for (const n of joints) { const p = new V().fromArray(n.translation); if (parent[n.name]) p.add(rest[parent[n.name]]); rest[n.name] = p; }
  const soups = j.meshes[0].primitives.map((pr) => { const [P, N, U, J, W] = ['POSITION', 'NORMAL', 'TEXCOORD_0', 'JOINTS_0', 'WEIGHTS_0'].map((k) => read(pr.attributes[k])); return read(pr.indices).map(([i]) => { const w = {}; J[i].forEach((b, k) => { if (W[i][k]) w[names[b]] = (w[names[b]] || 0) + W[i][k]; }); return { p: new V(...P[i]), n: new V(...N[i]), uv: U[i], w }; }); });
  const im = j.images[0], v = j.bufferViews[im.bufferView], { data, info } = await sharp(bin.subarray(v.byteOffset, v.byteOffset + v.byteLength)).removeAlpha().raw().toBuffer({ resolveWithObject: true });
  return { names, parent, rest, body: soups[0], lens: soups[1], image: { w: info.width, h: info.height, d: data } };
}
