// Builds the rider's body from Microsoft Rocketbox sources (MIT): one skinned mesh, one atlas, three clips. It is written to tools/build_life/skier.glb, which the skiers on the
// pistes are made from as it is; tools/build_rider/join.mjs then gives it a head and writes public/models/rider.glb.
//   node tools/build_rider.mjs <source folder> && node tools/build_rider/join.mjs
// The folder needs Fire_Male_01.fbx, m138_{body,head}_{color,normal}.tga, m_idle_breathe_01.max.fbx,
// m_walk_neutral.max.fbx and m_run_neutral.max.fbx from https://github.com/microsoft/Microsoft-Rocketbox.
// Every bone is rewritten with an identity rest rotation, so the game poses the rider with plain world-space
// rotations. Clothing is painted in object space (metres on the body), so panels and zips cross UV seams cleanly.
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const root = fileURLToPath(new URL('..', import.meta.url)), sharp = createRequire(import.meta.url)('sharp');
globalThis.window = globalThis.self = globalThis;
globalThis.document = { createElementNS: () => ({ addEventListener() {}, removeEventListener() {}, set src(v) {} }) };
const THREE = await import(root + 'node_modules/three/build/three.module.js');
const { FBXLoader } = await import(root + 'node_modules/three/examples/jsm/loaders/FBXLoader.js');
const SRC = process.argv[2], V = THREE.Vector3, Q = THREE.Quaternion;
const fbx = (f) => { const b = readFileSync(`${SRC}/${f}`), o = new FBXLoader().parse(b.buffer.slice(b.byteOffset, b.byteOffset + b.length), ''); o.updateMatrixWorld(true); return o; };
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t;
const step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };

// ---------------------------------------------------------------- skeleton
// name, parent, Rocketbox bones folded into it (the first one gives the joint position)
const BONES = [
  ['Hips', null, ['Pelvis', 'Bip01']], ['Spine', 'Hips', ['Spine']], ['Spine1', 'Spine', ['Spine1']], ['Spine2', 'Spine1', ['Spine2']], ['Neck', 'Spine2', ['Neck']], ['Head', 'Neck', ['Head']],
  ...['L', 'R'].flatMap((s) => { const S = s === 'L' ? 'Left' : 'Right', a = (n) => `${s}_${n}`; return [
    [S + 'Shoulder', 'Spine2', [a('Clavicle')]], [S + 'Arm', S + 'Shoulder', [a('UpperArm')]], [S + 'ForeArm', S + 'Arm', [a('Forearm')]], [S + 'Hand', S + 'ForeArm', [a('Hand')]],
    [S + 'Thumb', S + 'Hand', [a('Finger0')]], [S + 'ThumbTip', S + 'Thumb', [a('Finger01'), a('Finger02')]],
    [S + 'Fingers', S + 'Hand', [a('Finger2'), a('Finger1'), a('Finger3'), a('Finger4')]],
    [S + 'FingerTips', S + 'Fingers', ['1', '2', '3', '4'].flatMap((k) => [a(`Finger${k}1`), a(`Finger${k}2`)]).sort((x, y) => (x.endsWith('21') ? -1 : 0) - (y.endsWith('21') ? -1 : 0))],
    [S + 'UpLeg', 'Hips', [a('Thigh')]], [S + 'Leg', S + 'UpLeg', [a('Calf')]], [S + 'Foot', S + 'Leg', [a('Foot')]], [S + 'Toe', S + 'Foot', [a('Toe0')]],
  ]; }),
];
const B = Object.fromEntries(BONES.map(([n], i) => [n, i]));
const model = fbx('Fire_Male_01.fbx'); let skin; const src = {};
model.traverse((o) => { if (o.isSkinnedMesh) skin = o; if (o.isBone) src[o.name.replace('Bip01_', '')] = o; });
const folded = {}; BONES.forEach(([, , list], i) => list.forEach((n) => { folded[n] = i; }));
const boneIndex = skin.skeleton.bones.map((b) => { let o = b; while (folded[o.name.replace('Bip01_', '')] === undefined) o = o.parent; return folded[o.name.replace('Bip01_', '')]; });
const restQ = {}, restP = BONES.map(([, , [n]]) => src[n].getWorldPosition(new V()).multiplyScalar(0.01));
for (const n in src) restQ[n] = src[n].getWorldQuaternion(new Q());

// ---------------------------------------------------------------- geometry
const W = 1536, H = 1024, SS = 2; // atlas, painted at 2x and reduced
const verts = [], lens = []; let tris = [], lensTris = [];
const PART = { jacket: 0, sleeve: 1, trousers: 2, glove: 3, boot: 4, face: 5, helmet: 6, frame: 7, strap: 8, tube: 9, hood: 10 };
const PARTS = Object.keys(PART);
const g = skin.geometry, gp = g.attributes.position, gn = g.attributes.normal, gu = g.attributes.uv, gi = g.attributes.skinIndex, gw = g.attributes.skinWeight;
const nm = new THREE.Matrix3().getNormalMatrix(skin.matrixWorld), v = new V(), n = new V();
const seen = new Map();
for (let t = 0; t < 19188; t += 3) {
  const head = t >= 10032, u = [0, 1, 2].map((k) => [gu.getX(t + k), 1 - gu.getY(t + k)]), cx = (u[0][0] + u[1][0] + u[2][0]) / 3, cy = (u[0][1] + u[1][1] + u[2][1]) / 3;
  if (head && cy > 0.7) continue; if (head && cx < 0.12 && cy > 0.62) continue; // eyeballs, teeth and tongue sit behind the goggles and closed lips
  const hand = cy > 0.868 && (cx < 0.215 || cx > 0.785), leg = cy < 0.46 && (cx < 0.3 || cx > 0.7), sleeve = cy > 0.52 && cy < 0.868 && (cx < 0.285 || cx > 0.715) && !(cy > 0.72 && ((cx > 0.245 && cx < 0.31) || (cx > 0.695 && cx < 0.755)));
  const boot = !hand && cy > 0.72 && ((cx > 0.2 && cx < 0.395) || (cx > 0.605 && cx < 0.8)) && !sleeve;
  const part = head ? PART.face : hand ? PART.glove : leg ? PART.trousers : sleeve ? PART.sleeve : boot ? PART.boot : cy > 0.84 && cy < 0.935 ? PART.tube : PART.jacket;
  const idx = [];
  for (let k = 0; k < 3; k++) {
    const i = t + k; v.fromBufferAttribute(gp, i).applyMatrix4(skin.matrixWorld).multiplyScalar(0.01); n.fromBufferAttribute(gn, i).applyMatrix3(nm).normalize();
    const w = {}; for (let j = 0; j < 4; j++) { const x = gw.getComponent(i, j); if (x > 0) { const b = boneIndex[gi.getComponent(i, j)]; w[b] = (w[b] || 0) + x; } }
    const uv = head ? [1024 + u[k][0] * 512, u[k][1] * 512] : [u[k][0] * 1024, u[k][1] * 1024];
    const key = [...v.toArray(), ...n.toArray(), ...uv].map((x) => x.toFixed(4)).join();
    let id = seen.get(key); if (id === undefined) { id = verts.length; seen.set(key, id); verts.push({ p: v.clone(), n: n.clone(), uv, w, part }); }
    idx.push(id);
  }
  tris.push(idx);
}
// the mouth, chin and neck go under a pulled-up neck tube; anything the helmet and goggles hide is dropped below
const HEAD = { [B.Head]: 1 };
/** Add a grid of (nu+1) x (nv+1) points: f(u, v) -> { p, uv: [px, py] }. Normals are averaged from the faces. */
function grid(nu, nv, f, part, w = HEAD, out = verts, faces = tris, flip = false) {
  const base = out.length;
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const r = f(i / nu, j / nv); out.push({ p: r.p, n: new V(), uv: r.uv, w: r.w || w, part }); }
  const own = [];
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = base + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; for (const q of [[a, c, b], [b, c, d]]) { const T = flip ? [q[0], q[2], q[1]] : q; if (new V().subVectors(out[T[1]].p, out[T[0]].p).cross(new V().subVectors(out[T[2]].p, out[T[0]].p)).lengthSq() > 1e-14) own.push(T); } }
  const at = new Map(), k = (p) => p.toArray().map((x) => Math.round(x * 5e3)).join();
  for (const [a, b, c] of own) { const N = new V().subVectors(out[b].p, out[a].p).cross(new V().subVectors(out[c].p, out[a].p)); for (const i of [a, b, c]) { const s = k(out[i].p); at.set(s, (at.get(s) || new V()).add(N)); } }
  for (let i = base; i < out.length; i++) { out[i].n.copy(at.get(k(out[i].p)) || new V(0, 1, 0)).normalize(); }
  faces.push(...own);
}
const TAU = Math.PI * 2;
// helmet: a fitted shell that drops over the ears and nape, open at the face. th 0 = front, positive towards +x
const HC = new V(0, 1.712, 0.008);
const brim = (th) => { const a = Math.abs(((th + Math.PI) % TAU + TAU) % TAU - Math.PI); // lower edge height for an azimuth
  return mix(mix(1.744, 1.622, step(0.85, 1.32, a)), 1.628, step(1.9, 2.7, a)); };
const shell = (th, y, off = 0) => { // point on the shell at a height
  const s = clamp((y - HC.y) / (y > HC.y ? 0.146 : 0.2), -1, 1), r = Math.pow(1 - Math.abs(s) ** 2.15, 0.5), c = Math.cos(th), sn = Math.sin(th);
  const rx = 0.112 + off, rz = (c > 0 ? 0.137 : 0.139) + off, q = Math.pow(Math.abs(sn / rx) ** 2.25 + Math.abs(c / rz) ** 2.25, -1 / 2.25);
  return new V(sn * q * r, y + (y > HC.y ? off * Math.abs(s) : 0), HC.z + c * q * r); };
const helmetUv = (p, th, y) => { const f = clamp((1.86 - y) / 0.26) ** 0.62 * 156; return [1024 + 160 + Math.sin(th) * f, 384 + 160 + Math.cos(th) * f]; };
grid(56, 17, (a, b) => { const th = -a * TAU, lo = brim(th), top = 1.858;
  if (b > 0.94) { const p = shell(th, lo + 0.002, -0.017); return { p, uv: helmetUv(p, th, 1.6) }; }
  const t = Math.min(1, b / 0.88), y = top - (top - lo) * (1 - Math.cos(t * Math.PI / 2)) ** 0.93 - (b > 0.88 ? 0.003 : 0), p = shell(th, y, b > 0.88 ? -0.004 : 0);
  // a small visor lip over the goggles
  const fr = step(0.95, 0.2, Math.abs(((th + Math.PI) % TAU + TAU) % TAU - Math.PI)) * step(0.72, 1, t); p.z += fr * 0.011; return { p, uv: helmetUv(p, th, y) }; }, PART.helmet, HEAD, verts, tris, true);
// goggles: outline is a rounded rectangle with a nose notch, wrapped round the face
const gog = (a, b, off) => { const th = a * 1.12, notch = 0.017 * Math.exp(-((a / 0.2) ** 2)) * (b < 0 ? -b : 0), y = 1.693 + b * 0.0435 + notch - Math.abs(a) ** 3 * 0.004;
  return new V(Math.sin(th) * (0.094 + off), y, 0.034 + Math.cos(th) * (0.098 + off) - b * b * 0.006); };
const ring = (t, s) => { const c = Math.cos(t), q = Math.sin(t), r = Math.pow(Math.abs(c) ** 3 + Math.abs(q) ** 3, -1 / 3); return [c * r * s, q * r * s]; };
const FRAME = [[1.13, -0.016], [1.12, 0.004], [1.07, 0.0125], [1.0, 0.0125], [0.95, 0.008], [0.93, 0.002]];
grid(48, FRAME.length - 1, (u, w) => { const [s, off] = FRAME[Math.round(w * (FRAME.length - 1))], [a, b] = ring(-u * TAU, s); return { p: gog(a, b, off), uv: [1350 + u * 180, 390 + w * 40] }; }, PART.frame);
grid(48, 5, (u, w) => { const s = 0.95 * (1 - w), [a, b] = ring(-u * TAU, s); return { p: gog(a, b, 0.0065 + 0.0055 * (1 - s * s)), uv: [0, 0] }; }, PART.frame, HEAD, lens, lensTris);
// strap from the frame round the back of the helmet
grid(40, 3, (u, w) => { const th = 1.24 + u * (TAU - 2.48), y = 1.712 + Math.cos(th) * 0.004 + (0.5 - w) * 0.036, e = w === 0 || w === 1 ? -0.001 : 0.004; return { p: shell(th, y, e), uv: [1350 + u * 180, 440 + w * 30] }; }, PART.strap);
// hood: gathered fabric lying behind the collar
const HOOD_W = { [B.Spine2]: 0.8, [B.Neck]: 0.2 };
grid(28, 12, (u, w) => { const a = (u - 0.5) * 3.7, back = Math.cos(a * 0.5), t = w * TAU, r = 0.012 + 0.034 * back ** 0.8, R = 0.098 + 0.024 * back;
  const drop = 0.018 + 0.05 * back; const c = new V(Math.sin(a) * R, 1.545 - drop - 0.018 * back, -0.012 - Math.cos(a) * (R + 0.004));
  const o = new V(Math.sin(a), 0, -Math.cos(a)).multiplyScalar(Math.cos(t) * r * 0.85); o.y = Math.sin(t) * r * (1.15 + 0.35 * back); return { p: c.add(o), uv: [1030 + u * 500, 712 + w * 180] }; }, PART.hood, HOOD_W);
// neck tube: a soft cylinder from inside the collar to just under the lower lip
grid(36, 9, (u, w) => { const th = u * TAU, c = Math.cos(th), y = mix(mix(1.5, 1.49, w), mix(1.61, 1.63, step(-0.2, 1, c)), 1 - w), up = 1 - w;
  const rx = mix(0.071, 0.081, up), rz = c > 0 ? mix(0.084, 0.136, step(0.3, 0.8, up)) : 0.078, zc = 0.012, fold = 0.0022 * Math.sin(w * 19 + Math.sin(th * 2) * 1.5) * (1 - up * 0.4);
  const deep = step(0.72, 1, w); return { p: new V(Math.sin(th) * (rx + fold + 0.045 * deep), y - 0.075 * deep - 0.004 * Math.cos(th * 3) * up, zc + c * (rz + fold + (c > 0 ? 0.016 : 0.03) * deep)), uv: [1030 + u * 500, 900 + w * 118] }; }, PART.tube);
for (const q of verts) if (q.part === PART.tube && q.uv[0] > 1024) { const t = step(1.52, 1.6, q.p.y); const d = step(1.5, 1.45, q.p.y); q.w = d > 0 ? { [B.Neck]: 1 - d, [B.Spine2]: d } : { [B.Neck]: 1 - t, [B.Head]: t }; }
// a dark plug closes the tube and the helmet opening, so nobody can look through a hollow head
grid(20, 1, (u, w) => { const th = u * TAU; return { p: new V(Math.sin(th) * 0.09 * w, 1.6 + 0.012 * (1 - w), 0.02 + Math.cos(th) * (Math.cos(th) > 0 ? 0.09 : 0.075) * w), uv: [1440 + Math.sin(th) * w * 12, 410 + Math.cos(th) * w * 12], w: HEAD }; }, PART.frame);
grid(24, 1, (u, w) => { const th = -u * TAU; return { p: new V(Math.sin(th) * 0.095 * w, 1.655, -0.005 + Math.cos(th) * 0.115 * w), uv: [1480 + Math.sin(th) * w * 12, 410 + Math.cos(th) * w * 12] }; }, PART.frame);
// drop skin hidden by the helmet, goggles and tube
const hidden = (q) => { const { p } = verts[q], th = Math.atan2(p.x, p.z - HC.z), a = Math.abs(th); return p.y > brim(th) + 0.012 || (a > 1.3 && p.y > 1.63) || (a < 1.0 && p.y > 1.668 && p.y < 1.725) || p.y < 1.575; };
tris = tris.filter((t) => verts[t[0]].part !== PART.face || !t.every(hidden));
for (const q of verts) if (q.part === PART.face && q.p.y < 1.62) q.p.addScaledVector(q.n, -0.006 * step(1.62, 1.6, q.p.y));

// ---------------------------------------------------------------- ambient occlusion per vertex
{
  const all = tris.map((t) => t.map((i) => verts[i].p)), e1 = new V(), e2 = new V(), h = new V(), s = new V(), q = new V(), at = new Map();
  const boxes = all.map((t) => { const b = new THREE.Box3().setFromPoints(t); return [b.getCenter(new V()), b.getSize(new V()).length() / 2]; });
  const dirs = Array.from({ length: 40 }, (_, i) => { const y = 1 - (i + 0.5) / 20, r = Math.sqrt(1 - y * y), a = i * 2.39996; return new V(Math.cos(a) * r, y, Math.sin(a) * r); });
  const MAX = 0.3;
  for (const vt of verts) {
    const key = [...vt.p.toArray(), ...vt.n.toArray()].map((x) => x.toFixed(2)).join(); if (at.has(key)) { vt.ao = at.get(key); continue; }
    const o = vt.p.clone().addScaledVector(vt.n, 0.006), near = all.filter((_, i) => boxes[i][0].distanceTo(o) < MAX + boxes[i][1]); let sum = 0, tot = 0;
    for (const d of dirs) { const c = d.dot(vt.n); if (c < 0.08) continue; tot += c; let best = MAX;
      for (const [a, b, cc] of near) { e1.subVectors(b, a); e2.subVectors(cc, a); h.crossVectors(d, e2); const det = e1.dot(h); if (Math.abs(det) < 1e-12) continue; const f = 1 / det; s.subVectors(o, a); const uu = f * s.dot(h); if (uu < 0 || uu > 1) continue; q.crossVectors(s, e1); const vv = f * d.dot(q); if (vv < 0 || uu + vv > 1) continue; const t = f * e2.dot(q); if (t > 1e-4 && t < best) best = t; }
      sum += c * Math.sqrt(best / MAX); }
    vt.ao = tot ? sum / tot : 1; at.set(key, vt.ao);
  }
}

// ---------------------------------------------------------------- paint
const tga = (f) => { const b = readFileSync(`${SRC}/${f}`), w = b.readUInt16LE(12), h = b.readUInt16LE(14), bpp = b[16] >> 3, o = 18 + b[0], up = !(b[17] & 32), out = new Uint8Array(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = o + ((up ? h - 1 - y : y) * w + x) * bpp, j = (y * w + x) * 3; out[j] = b[i + 2]; out[j + 1] = b[i + 1]; out[j + 2] = b[i]; } return { w, h, d: out }; };
const bodyN = tga('m138_body_normal.tga'), headC = tga('m138_head_color.tga'), headN = tga('m138_head_normal.tga');
const sample = (t, x, y, out) => { const i = (Math.min(t.h - 1, Math.max(0, y | 0)) * t.w + Math.min(t.w - 1, Math.max(0, x | 0))) * 3; out[0] = t.d[i]; out[1] = t.d[i + 1]; out[2] = t.d[i + 2]; return out; };
// creases: how strongly the fabric folds inwards, from the divergence of the source normal map
const crease = new Float32Array(bodyN.w * bodyN.h);
{ const { w, h, d } = bodyN, X = (x, y) => d[(y * w + x) * 3], Y = (x, y) => d[(y * w + x) * 3 + 1], R = 5; for (let y = R; y < h - R; y++) for (let x = R; x < w - R; x++) crease[y * w + x] = -((X(x + R, y) - X(x - R, y)) - (Y(x, y + R) - Y(x, y - R))) / 255; }
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
const lat = Float32Array.from({ length: 4096 }, rnd);
const noise = (x, y, z) => { const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), f = [x - xi, y - yi, z - zi].map((t) => t * t * (3 - 2 * t)); let r = 0; for (let i = 0; i < 8; i++) { const a = i & 1, b = (i >> 1) & 1, c = i >> 2; r += lat[(((xi + a) * 73) ^ ((yi + b) * 179) ^ ((zi + c) * 283)) & 4095] * (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (c ? f[2] : 1 - f[2]); } return r; };

const RED = [198, 45, 32], INK = [31, 37, 47], BONE = [231, 224, 207], SLATE = [58, 67, 80], TAN = [176, 122, 70], BLACK = [20, 22, 25];
const c = { r: 0, g: 0, b: 0, rough: 0.7, h: 0 };
const over = (col, a, rough, h) => { if (a <= 0) return; c.r = mix(c.r, col[0], a); c.g = mix(c.g, col[1], a); c.b = mix(c.b, col[2], a); if (rough !== undefined) c.rough = mix(c.rough, rough, a); if (h !== undefined) c.h = mix(c.h, h, a); };
const line = (d, w, soft = 0.0012) => 1 - step(w - soft, w + soft, Math.abs(d));
const band = (x, a, b, soft = 0.0012) => step(a - soft, a + soft, x) * (1 - step(b - soft, b + soft, x));
const seg = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)); return Math.hypot(px - ax - dx * t, py - ay - dy * t); };
const zip = (d, pull) => { over(INK, line(d, 0.0075), 0.75, 0.0009); over(BLACK, line(d, 0.0022), 0.35, 0.0004); if (pull < 0.006) over(BONE, 1, 0.4, 0.003); };
const seam = (d) => { c.h -= 0.0006 * line(d, 0.0014); const k = 1 - 0.28 * line(d, 0.0016); c.r *= k; c.g *= k; c.b *= k; };
const mark = (x, y, s) => { x /= s; y /= s; return Math.abs(x) < 1 && y > 0 && y < 1 ? Math.max(band(y - (1 - Math.abs(x + 0.18) * 1.5) + 0.62, 0.3, 0.62, 0.05), band(y - (0.72 - Math.abs(x - 0.42) * 1.5) + 0.5, 0.26, 0.5, 0.05)) : 0; }; // two ridgelines
const ARM_A = restP[B.LeftArm], ARM_D = restP[B.LeftHand].clone().sub(ARM_A), ARM_L = ARM_D.length(); ARM_D.normalize();
const yokeLine = (ax) => 1.352 + Math.min(ax, 0.2) * 0.2;
const PAINT = {
  jacket(p, n) {
    const ax = Math.abs(p.x), front = n.z > 0;
    c.rough = 0.62; over(RED, 1);
    over(INK, step(0.147, 0.151, ax + (p.y - 1.2) * 0.12) * step(1.36, 1.35, p.y), 0.7); // side stretch panels
    const yoke = p.y - yokeLine(ax); over(INK, step(-0.001, 0.001, yoke), 0.72); over(BONE, line(yoke + 0.004, 0.0035), 0.6); 
    if (!front) seam(p.x); seam(p.y - 1.17);
    over(INK, step(0.905, 0.9, p.y), 0.75, 0.0012);
    if (front) {
      over(mix(0, 1, step(-0.02, 0.02, yoke)) > 0.5 ? INK : RED, line(p.x, 0.021), undefined, 0.0025); zip(p.x, Math.hypot(p.x, p.y - 1.44));
      const s = seg(ax, p.y, 0.125, 1.0, 0.142, 1.13); zip(s, Math.hypot(ax - 0.142, p.y - 1.13)); // hand pockets
      if (p.x < 0) zip(seg(ax, p.y, 0.058, 1.345, 0.062, 1.24), Math.hypot(ax - 0.058, p.y - 1.342)); else over(INK, mark(p.x - 0.082, p.y - 1.305, 0.026));
    }
    // backpack harness, painted with height so it presses into the jacket
    const run = 0.092 + step(1.3, 1.1, p.y) * 0.05, strap = line(ax - run, 0.021, 0.002) * step(1.06, 1.1, p.y);
    if (front || p.y > 1.4) { over(BLACK, strap, 0.8, 0.007); over(SLATE, strap * line(Math.abs(ax - run) - 0.013, 0.0015), 0.7); }
    if (front) { const st = line(p.y - 1.315, 0.008) * step(run, run - 0.01, ax); over(BLACK, st, 0.6, 0.008); over(BONE, st * line(p.x, 0.016), 0.4, 0.012); }
    const belt = line(p.y - (1.005 + (front ? 0 : 0.02)), 0.017, 0.002); over(BLACK, belt, 0.75, 0.006); if (front) over(BONE, belt * line(p.x, 0.022), 0.4, 0.011);
  },
  sleeve(p, n) {
    const s = Math.sign(p.x), q = v.set(Math.abs(p.x), p.y, p.z).sub(ARM_A), t = q.dot(ARM_D) / ARM_L, out = (n.x * s * 0.7 + n.y * 0.7);
    c.rough = 0.62; over(RED, 1);
    const yoke = p.y - yokeLine(Math.abs(p.x)); over(INK, step(-0.001, 0.001, yoke), 0.72); over(BONE, line(yoke + 0.004, 0.0035), 0.6);
    const cut = t - 0.62 + p.z * 0.9; seam(cut); over(INK, step(0, 0.006, cut) * step(-0.05, -0.02, -out), 0.72);
    over(BLACK, step(0.955, 0.96, t), 0.8, 0.0015); over(BONE, line(t - 0.945, 0.004, 0.002), 0.6);
    if (s > 0) over(BONE, mark(p.z + 0.02, p.y - 1.285, 0.028) * step(0.35, 0.5, out), 0.6);
  },
  trousers(p, n) {
    const s = Math.sign(p.x), ax = Math.abs(p.x), out = n.x * s;
    c.rough = 0.74; over(INK, 1);
    over(SLATE, step(0.40, 0.41, p.y) * step(0.62, 0.61, p.y + n.z * 0) * step(0.1, 0.35, n.z), 0.8); // knee panels
    seam(p.y - 0.405); seam(p.y - 0.62);
    if (out > 0.3) { const d = p.z + 0.012 - (p.y - 0.5) * 0.02; const vent = line(d, 0.0085) * step(0.32, 0.33, p.y); over(RED, vent, 0.6, 0.001); if (p.y > 0.32) zip(Math.abs(d) < 0.004 ? d : 1, Math.hypot(d, p.y - 0.8)); }
    if (n.z > 0.1 && ax > 0.05) { const e = Math.max(Math.abs(p.y - 0.735) - 0.07, 0) + Math.max(Math.abs(ax - 0.125) - 0.05, 0); if (e < 0.004) seam(Math.max(Math.abs(p.y - 0.735) - 0.07, Math.abs(ax - 0.125) - 0.05)); over(BLACK, line(p.y - 0.795, 0.011) * step(0.05, 0.045, Math.abs(ax - 0.125)), 0.8, 0.0015); }
    over(BLACK, step(0.27, 0.262, p.y - Math.max(0, -out) * 0.05), 0.55); // scuff guard
    over(RED, line(p.y - 0.265 - Math.max(0, -out) * 0.05, 0.003), 0.6);
  },
  glove(p, n) { const s = Math.sign(p.x), back = n.x * s; c.rough = 0.66; over(BLACK, 1); over(TAN, step(0.05, 0.25, back + n.y * 0.3), 0.6); const t = v.set(Math.abs(p.x), p.y, p.z).sub(ARM_A).dot(ARM_D) / ARM_L; over(BLACK, step(1.05, 1.04, t), 0.8); over(RED, line(t - 1.045, 0.006, 0.002), 0.6); },
  boot(p) { c.rough = 0.58; over(BLACK, 1); over(SLATE, step(0.03, 0.034, p.y) * step(0.075, 0.07, p.y), 0.55); over(BONE, line(p.y - 0.03, 0.0035, 0.0015), 0.5); over(RED, line(p.y - 0.098, 0.005), 0.6); },
  tube(p, n) { c.rough = 0.92; over(INK, 1); if (p.y > 1.48) { over(BONE, line(p.y - 1.6 - n.z * 0.012, 0.0026) * 0.9); c.h += 0.0006 * Math.sin(p.y * 900 + p.x * 200); } },
  hood(p, n) { c.rough = 0.72; over(INK, 1); seam(p.x); over(BONE, line(Math.abs(p.x) - 0.03, 0.002) * step(0, 0.2, n.y), 0.6); },
  helmet(p, n) {
    const ax = Math.abs(p.x), th = Math.atan2(p.x, p.z - HC.z), lo = brim(th);
    c.rough = 0.5; over(BONE, 1); over(INK, step(-0.002, 0.002, 1.698 + p.z * 0.06 - p.y), 0.72); // darker lower shell and ear pads
    over(INK, line(p.x, 0.017) * step(1.78, 1.79, p.y), 0.6); over(RED, line(ax - 0.0205, 0.0022) * step(1.78, 1.79, p.y), 0.5);
    if (p.y > 1.78) for (const [x, z, l] of [[0.045, 0.045, 0.026], [0.046, -0.03, 0.03], [0.074, 0.01, 0.024]]) { const d = Math.hypot(ax - x, Math.max(0, Math.abs(p.z - z) - l)); over(BLACK, step(0.0085, 0.0065, d), 0.9, -0.006); c.h -= 0.0015 * step(0.013, 0.009, d) * step(0.0065, 0.0085, d); }
    over(BLACK, step(0.007, 0.004, p.y - lo), 0.8); if (n.y < -0.35 || p.y < lo) over(BLACK, 1, 0.95);
  },
  frame() { c.rough = 0.45; over(BLACK, 1); },
  strap(p) { c.rough = 0.85; over(INK, 1); const m = Math.abs(p.y - 1.712 - Math.cos(Math.atan2(p.x, p.z)) * 0.004); over(RED, line(m - 0.011, 0.0018), 0.8); c.h = 0.002; },
};
const w2 = W * SS, h2 = H * SS, N = w2 * h2, col = new Float32Array(N * 3), rough = new Float32Array(N), hgt = new Float32Array(N), nrm = new Float32Array(N * 2), scale = new Float32Array(N), part = new Uint8Array(N).fill(255);
const s3 = [0, 0, 0], P = new V(), NN = new V();
for (const t of tris) {
  const [a, b, d] = t.map((i) => verts[i]), [ax, ay, bx, by, dx, dy] = [a, b, d].flatMap((q) => q.uv.map((x) => x * SS)), den = (by - dy) * (ax - dx) + (dx - bx) * (ay - dy); if (Math.abs(den) < 1e-9) continue;
  const area = new V().subVectors(b.p, a.p).cross(new V().subVectors(d.p, a.p)).length(), mpp = Math.sqrt(area / Math.abs(den)) || 1e-3, name = PARTS[a.part], pid = a.part;
  for (let y = Math.max(0, Math.floor(Math.min(ay, by, dy))); y <= Math.min(h2 - 1, Math.ceil(Math.max(ay, by, dy))); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, dx))); x <= Math.min(w2 - 1, Math.ceil(Math.max(ax, bx, dx))); x++) {
    const l0 = ((by - dy) * (x + 0.5 - dx) + (dx - bx) * (y + 0.5 - dy)) / den, l1 = ((dy - ay) * (x + 0.5 - dx) + (ax - dx) * (y + 0.5 - dy)) / den, l2 = 1 - l0 - l1; if (l0 < -1e-3 || l1 < -1e-3 || l2 < -1e-3) continue;
    P.copy(a.p).multiplyScalar(l0).addScaledVector(b.p, l1).addScaledVector(d.p, l2); NN.copy(a.n).multiplyScalar(l0).addScaledVector(b.n, l1).addScaledVector(d.n, l2).normalize();
    const i = y * w2 + x, u = x / SS, w = y / SS; c.r = c.g = c.b = 0; c.rough = 0.7; c.h = 0; let nx = 0, ny = 0, fold = 0;
    if (name === 'face') {
      const X = (u - 1024) * 4, Y = w * 4; sample(headC, X, Y, s3); c.r = clamp(s3[0] * 1.12 + 6, 0, 255); c.g = clamp(s3[1] * 1.05 + 4, 0, 255); c.b = s3[2] * 1.02; c.rough = 0.55; if (P.y > 1.70 || Math.abs(Math.atan2(P.x, P.z)) > 1.15) over(BLACK, 0.8);
      sample(headN, X, Y, s3); nx = s3[0] / 127.5 - 1; ny = s3[1] / 127.5 - 1;
    } else {
      PAINT[name](P, NN);
      if (u < 1024) { const X = u * 2, Y = w * 2; sample(bodyN, X, Y, s3); const crest = name === 'sleeve' && Y > 1040 && Y < 1330 && (Math.abs(X - 318) < 95 || Math.abs(X - 1730) < 95) ? 0.12 : 1; nx = (s3[0] / 127.5 - 1) * crest; ny = (s3[1] / 127.5 - 1) * crest; fold = crease[(Y | 0) * bodyN.w + (X | 0)] * crest; }
    }
    const grain = 0.94 + 0.12 * noise(P.x * 38, P.y * 38, P.z * 38), wear = 0.95 + 0.1 * noise(P.x * 7 + 9, P.y * 7, P.z * 7);
    const occ = l0 * a.ao + l1 * b.ao + l2 * d.ao, k = grain * wear * (0.42 + 0.58 * occ) * (1 - clamp(fold * 0.75, -0.16, 0.42));
    col[i * 3] = c.r * k; col[i * 3 + 1] = c.g * k; col[i * 3 + 2] = c.b * k; rough[i] = clamp(c.rough + (grain - 1) * 0.5); hgt[i] = c.h; nrm[i * 2] = nx; nrm[i * 2 + 1] = ny; scale[i] = mpp; part[i] = pid;
  }
}
// painted height -> tangent-space slope added to the source folds
const nOut = new Float32Array(N * 3);
for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) {
  const i = y * w2 + x; if (part[i] === 255) { nOut[i * 3] = nOut[i * 3 + 1] = 0; nOut[i * 3 + 2] = 1; continue; }
  const at = (xx, yy) => { const j = clamp(yy, 0, h2 - 1) * w2 + clamp(xx, 0, w2 - 1); return part[j] === part[i] ? hgt[j] : hgt[i]; };
  const gx = (at(x + 1, y) - at(x - 1, y)) / (2 * scale[i]), gy = (at(x, y + 1) - at(x, y - 1)) / (2 * scale[i]);
  const nx = nrm[i * 2] - clamp(gx, -1.4, 1.4), ny = nrm[i * 2 + 1] + clamp(gy, -1.4, 1.4), l = Math.hypot(nx, ny, 1); nOut[i * 3] = nx / l; nOut[i * 3 + 1] = ny / l; nOut[i * 3 + 2] = 1 / l;
}
// reduce, then bleed colours into the gutters so mip levels do not pick up black
const reduce = (data, ch, enc) => { const out = new Float32Array(W * H * ch), hit = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const s = new Array(ch).fill(0); let k = 0; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const q = (y * SS + j) * w2 + x * SS + i; if (part[q] === 255) continue; k++; for (let a = 0; a < ch; a++) s[a] += data[q * ch + a]; } if (k) { hit[y * W + x] = 1; for (let a = 0; a < ch; a++) out[(y * W + x) * ch + a] = s[a] / k; } }
  for (let r = 0; r < 14; r++) { const prev = hit.slice(); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = y * W + x; if (prev[i]) continue; let k = 0; const s = new Array(ch).fill(0); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const X = x + a, Y = y + b; if (X < 0 || Y < 0 || X >= W || Y >= H || !prev[Y * W + X]) continue; k++; for (let m = 0; m < ch; m++) s[m] += out[(Y * W + X) * ch + m]; } if (k) { hit[i] = 1; for (let m = 0; m < ch; m++) out[i * ch + m] = s[m] / k; } } }
  return Buffer.from(Uint8Array.from({ length: W * H * 3 }, (_, i) => { const p = (i / 3) | 0; return clamp(Math.round(hit[p] ? enc(out, p, i % 3) : enc(null, p, i % 3)), 0, 255); })); };
const webp = (buf, quality, size) => sharp(buf, { raw: { width: W, height: H, channels: 3 } }).resize(size ? { width: size } : undefined).webp({ quality, effort: 6, smartSubsample: true }).toBuffer();
const images = [
  await webp(reduce(col, 3, (o, p, k) => (o ? o[p * 3 + k] : 30)), 88),
  await webp(reduce(nOut, 3, (o, p, k) => (o ? o[p * 3 + k] * 127.5 + 127.5 : k === 2 ? 255 : 127.5)), 82),
  await webp(reduce(rough, 1, (o, p, k) => (k === 1 ? (o ? o[p] * 255 : 180) : 0)), 70, 768),
];

// ---------------------------------------------------------------- clips, retargeted onto the identity-rest skeleton
const BODY = BONES.filter(([b]) => !/Thumb|Finger/.test(b)).map(([b]) => b);
function clip(name, file) {
  const o = fbx(file), a = o.animations[0], by = {}; o.traverse((x) => { by[x.name.replace('Bip01_', '')] = x; });
  const tracks = a.tracks.map((t) => { const [node, prop] = t.name.split(/\.(?=[^.]+$)/); return [o.getObjectByName(node), prop, t.createInterpolant(), t.getValueSize()]; });
  const root0 = a.tracks.find((t) => t.name === 'Bip01.position'), dur = a.duration, frames = Math.round(dur * 30), drift = new V().fromArray(root0.values, root0.values.length - 3).sub(new V().fromArray(root0.values, 0));
  const hips = [], quats = BODY.map(() => []), q = new Q(), pw = new Q();
  for (let f = 0; f <= frames; f++) {
    const t = (f % frames) / frames * dur; // the last key repeats the first so the loop is seamless
    for (const [node, prop, it] of tracks) { const r = it.evaluate(t); if (prop === 'quaternion') node.quaternion.fromArray(r).normalize(); else if (prop === 'position') node.position.fromArray(r); }
    o.updateMatrixWorld(true);
    const delta = (b) => by[BONES[B[b]][2][0]].getWorldQuaternion(new Q()).multiply(restQ[BONES[B[b]][2][0]].clone().invert());
    BODY.forEach((b, i) => { const par = BONES[B[b]][1]; q.copy(delta(b)); if (par) q.premultiply(pw.copy(delta(par)).invert()); const s = quats[i]; if (s.length && s[s.length - 4] * q.x + s[s.length - 3] * q.y + s[s.length - 2] * q.z + s[s.length - 1] * q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); s.push(q.x, q.y, q.z, q.w); });
    const p = by.Pelvis.getWorldPosition(new V()).addScaledVector(drift, -t / dur).multiplyScalar(0.01); p.x -= root0.values[0] * 0.01; p.z -= root0.values[2] * 0.01; hips.push(...p.toArray());
  }
  console.log(name, dur.toFixed(3), 's, stride', (drift.length() / 100).toFixed(3), 'm'); return { name, dur, frames, hips, quats };
}
const clips = [clip('idle', 'm_idle_breathe_01.max.fbx'), clip('walk', 'm_walk_neutral.max.fbx'), clip('run', 'm_run_neutral.max.fbx')];

// ---------------------------------------------------------------- GLB
const views = [], accessors = [], chunks = []; let offset = 0;
const view = (buf, target) => { const pad = (4 - (buf.length % 4)) % 4; views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) }); chunks.push(buf, Buffer.alloc(pad)); offset += buf.length + pad; return views.length - 1; };
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5126: Float32Array };
const accessor = (values, ct, type, extra = {}, target) => { const T = TYPES[ct], a = values instanceof T ? values : T.from(values), size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type]; accessors.push({ bufferView: view(Buffer.from(a.buffer, a.byteOffset, a.byteLength), target), componentType: ct, count: a.length / size, type, ...extra }); return accessors.length - 1; };
const mesh = (list, faces, material) => { // drop unused vertices, then pack
  const map = new Map(), use = []; const index = faces.flat().map((i) => { if (!map.has(i)) { map.set(i, use.length); use.push(list[i]); } return map.get(i); });
  const pos = use.flatMap((q) => q.p.toArray()), joints = [], weights = [];
  for (const q of use) { const e = Object.entries(q.w).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = e.reduce((s, x) => s + x[1], 0); let left = 255; for (let k = 0; k < 4; k++) { const x = e[k]; joints.push(x ? +x[0] : 0); const val = x ? Math.round(x[1] / sum * 255) : 0; weights.push(val); left -= val; } weights[weights.length - 4] += left; }
  const lo = [0, 1, 2].map((k) => Math.min(...use.map((q) => q.p.getComponent(k)))), hi = [0, 1, 2].map((k) => Math.max(...use.map((q) => q.p.getComponent(k))));
  console.log('mesh', use.length, 'vertices', faces.length, 'triangles');
  return { attributes: { POSITION: accessor(pos, 5126, 'VEC3', { min: lo, max: hi }, 34962), NORMAL: accessor(use.flatMap((q) => [...q.n.toArray().map((x) => Math.round(x * 127)), 0]), 5120, 'VEC4', { normalized: true }, 34962), TEXCOORD_0: accessor(use.flatMap((q) => [q.uv[0] / W * 65535, q.uv[1] / H * 65535].map(Math.round)), 5123, 'VEC2', { normalized: true }, 34962), JOINTS_0: accessor(joints, 5121, 'VEC4', {}, 34962), WEIGHTS_0: accessor(weights, 5121, 'VEC4', { normalized: true }, 34962) }, indices: accessor(index, 5123, 'SCALAR', {}, 34963), material };
};
const prims = [mesh(verts, tris, 0), mesh(lens, lensTris, 1)];
// NORMAL must be VEC3: keep the 4-byte stride and declare three components
for (const p of prims) { const a = accessors[p.attributes.NORMAL]; a.type = 'VEC3'; views[a.bufferView].byteStride = 4; }
const nodes = BONES.map(([name, par], i) => ({ name, translation: restP[i].clone().sub(par ? restP[B[par]] : new V()).toArray().map((x) => +x.toFixed(5)), children: BONES.flatMap(([, q], j) => (q === name ? [j] : [])) })).map((o) => (o.children.length ? o : { name: o.name, translation: o.translation }));
const ibm = accessor(BONES.flatMap((_, i) => new THREE.Matrix4().makeTranslation(-restP[i].x, -restP[i].y, -restP[i].z).elements), 5126, 'MAT4');
const animations = clips.map((k) => { const input = accessor(Array.from({ length: k.frames + 1 }, (_, i) => i / k.frames * k.dur), 5126, 'SCALAR', { min: [0], max: [k.dur] });
  const samplers = [{ input, output: accessor(k.hips, 5126, 'VEC3') }, ...k.quats.map((q) => ({ input, output: accessor(q.map((x) => Math.round(x * 32767)), 5122, 'VEC4', { normalized: true }) }))];
  return { name: k.name, samplers, channels: [{ sampler: 0, target: { node: B.Hips, path: 'translation' } }, ...BODY.map((b, i) => ({ sampler: i + 1, target: { node: B[b], path: 'rotation' } }))] }; });
const imgs = images.map((b) => ({ bufferView: view(b), mimeType: 'image/webp' }));
const json = {
  asset: { version: '2.0', generator: 'oberland build_rider', copyright: 'Body and motion: Microsoft Rocketbox, (c) 2020 Microsoft, MIT licence' }, extensionsUsed: ['EXT_texture_webp', 'KHR_mesh_quantization'], extensionsRequired: ['EXT_texture_webp', 'KHR_mesh_quantization'],
  scene: 0, scenes: [{ nodes: [0, BONES.length] }], nodes: [...nodes, { name: 'rider', mesh: 0, skin: 0 }], meshes: [{ name: 'rider', primitives: prims }], skins: [{ joints: BONES.map((_, i) => i), inverseBindMatrices: ibm, skeleton: 0 }],
  materials: [{ name: 'rider', pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 }, metallicFactor: 0 }, normalTexture: { index: 1 } }, { name: 'lens', pbrMetallicRoughness: { baseColorFactor: [0.3, 0.1, 0.03, 1], metallicFactor: 1, roughnessFactor: 0.08 } }],
  textures: imgs.map((_, i) => ({ sampler: 0, extensions: { EXT_texture_webp: { source: i } } })), images: imgs, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }], animations, accessors, bufferViews: views, buffers: [{ byteLength: offset }],
};
let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]); const bin = Buffer.concat(chunks), head = Buffer.alloc(20), bh = Buffer.alloc(8);
head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + js.length + bin.length, 8); head.writeUInt32LE(js.length, 12); head.write('JSON', 16); bh.writeUInt32LE(bin.length, 0); bh.write('BIN\0', 4);
writeFileSync(root + 'tools/build_life/skier.glb', Buffer.concat([head, js, bh, bin]));
console.log('rider.glb', ((28 + js.length + bin.length) / 1024).toFixed(0), 'KB; textures', images.map((b) => (b.length / 1024).toFixed(0)).join(' + '), 'KB');
