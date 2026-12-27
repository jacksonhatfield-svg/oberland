// Puts a head on the rider: node tools/build_rider/join.mjs   (writes public/models/rider.glb)
// The body is tools/build_life/skier.glb, as tools/build_rider.mjs makes it: a helmet, goggles and a neck tube with next to no face between them. The head is head.glb beside this
// file: Rocketbox Male_Adult_06 with the m011 pictures, a short beard and a winter's tan, on the same skeleton. Here the body's strip of face and the plugs that closed its hollow
// helmet go, the tube comes down from the mouth to the neck, and the head's corners and pictures join the body's, so it is still one mesh and one sheet. The sheet grows a column:
// the body's pictures keep their 1536 points of width, the head's stand to the right of them, 512 wide.
// The triangles are put in three runs, told in the mesh's extras: `head` (what helmet and goggles hide: drawn only when the helmet is off), everything else, and `helmet` (drawn only when it is on).
import { readFileSync, writeFileSync } from 'fs';
import { fileURLToPath } from 'url';
import { createRequire } from 'module';
const root = fileURLToPath(new URL('../..', import.meta.url)), sharp = createRequire(import.meta.url)('sharp'), TAU = Math.PI * 2, OLD = 1536, WIDE = 2048, HIGH = 1024;
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), mix = (a, b, t) => a + (b - a) * t, step = (a, b, x) => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
const open = (f) => { const b = readFileSync(f), len = b.readUInt32LE(12), j = JSON.parse(b.subarray(20, 20 + len)), bin = b.subarray(28 + len); return { j, bin, bytes: (v) => bin.subarray(j.bufferViews[v].byteOffset || 0, (j.bufferViews[v].byteOffset || 0) + j.bufferViews[v].byteLength),
  read(i) { const a = j.accessors[i], v = j.bufferViews[a.bufferView], n = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }[a.type], size = { 5120: 1, 5121: 1, 5123: 2, 5126: 4 }[a.componentType], unit = a.normalized ? { 5120: 127, 5121: 255, 5123: 65535 }[a.componentType] : 1, stride = v.byteStride || n * size, get = { 5120: 'readInt8', 5121: 'readUInt8', 5123: 'readUInt16LE', 5126: 'readFloatLE' }[a.componentType];
    return Array.from({ length: a.count }, (_, k) => Array.from({ length: n }, (_, c) => bin[get]((v.byteOffset || 0) + (a.byteOffset || 0) + k * stride + c * size) / unit)); } }; };
const body = open(root + 'tools/build_life/skier.glb'), head = open(root + 'tools/build_rider/head.glb'), prim = body.j.meshes[0].primitives[0], hp = head.j.meshes[0].primitives[0];
const names = body.j.skins[0].joints.map((n) => body.j.nodes[n].name), HEAD = names.indexOf('Head'), NECK = names.indexOf('Neck'), CHEST = names.indexOf('Spine2'); if (head.j.nodes[0].extras.joints.join() !== names.join()) throw new Error('the head was made for another skeleton');

// ---------------------------------------------------------------- the body: corners with their place on the sheet in points
const verts = (() => { const P = body.read(prim.attributes.POSITION), N = body.read(prim.attributes.NORMAL), U = body.read(prim.attributes.TEXCOORD_0), J = body.read(prim.attributes.JOINTS_0), W = body.read(prim.attributes.WEIGHTS_0); return P.map((p, i) => ({ p, n: N[i], uv: [U[i][0] * OLD, U[i][1] * HIGH], j: J[i], w: W[i] })); })();
const I = body.read(prim.indices).flat(), tris = []; for (let i = 0; i < I.length; i += 3) tris.push([I[i], I[i + 1], I[i + 2]]);
const on = (t, u0, u1, v0, v1) => t.every((k) => { const [u, v] = verts[k].uv; return u > u0 && u < u1 && v > v0 && v < v1; });
const face = (t) => on(t, 1022, OLD + 1, -1, 384), gear = (t) => on(t, 1348, 1532, 388, 472), plug = (t) => gear(t) && t.every((k) => Math.abs(verts[k].p[1] - 1.655) < 2e-4 || verts[k].p[1] < 1.62), shell = (t) => on(t, 1022, 1346, 382, 706) || gear(t);
// the tube was a grid of 36 by 9, laid out on the sheet by its own two numbers: it is drawn again, lower. Its top sits under the chin and a little higher behind
{ const NU = 36, NV = 9, at = new Map(); verts.forEach((q, k) => { const [u, v] = q.uv; if (u > 1028 && u < 1532 && v > 898 && v < 1020) at.set(`${Math.round((u - 1030) / 500 * NU)},${Math.round((v - 900) / 118 * NV)}`, k); }); if (at.size !== (NU + 1) * (NV + 1)) throw new Error(`the tube has ${at.size} corners`);
  const where = (i, j) => { const u = i / NU, w = j / NV, th = u * TAU, c = Math.cos(th), up = 1 - w, top = mix(1.574, 1.547, step(-0.3, 0.8, c)), y = mix(mix(1.5, 1.49, w), top, up), lip = 0.004 * step(0.75, 1, up), fold = 0.0022 * Math.sin(w * 19 + Math.sin(th * 2) * 1.5) * (1 - up * 0.4), deep = step(0.72, 1, w);
    return [Math.sin(th) * (mix(0.078, 0.087, up) + lip + fold + 0.045 * deep), y - 0.075 * deep - 0.003 * Math.cos(th * 3) * up, 0.012 + c * ((c > 0 ? mix(0.084, 0.081, up) : mix(0.078, 0.088, up)) + lip + fold + (c > 0 ? 0.016 : 0.03) * deep)]; };
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const q = verts[at.get(`${i},${j}`)], p = where(i, j), a = sub(where(i + 1, j), where(i - 1, j)), b = sub(where(i, Math.min(NV, j + 1)), where(i, Math.max(0, j - 1))), n = [b[1] * a[2] - b[2] * a[1], b[2] * a[0] - b[0] * a[2], b[0] * a[1] - b[1] * a[0]], l = Math.hypot(...n) || 1, out = n[0] * p[0] + n[2] * (p[2] - 0.012) < 0 ? -1 : 1;
    q.p = p; q.n = n.map((x) => x * out / l); const t = 0.55 * step(1.5, 1.6, p[1]), d = step(1.5, 1.45, p[1]); q.j = [NECK, d > 0 ? CHEST : HEAD, 0, 0]; q.w = [d > 0 ? 1 - d : 1 - t, d > 0 ? d : t, 0, 0]; } }

// ---------------------------------------------------------------- the head: what the helmet and the goggles cover is drawn only without them
const HC = [0, 1.712, 0.008], brim = (th) => { const a = Math.abs(((th + Math.PI) % TAU + TAU) % TAU - Math.PI); return mix(mix(1.744, 1.622, step(0.85, 1.32, a)), 1.628, step(1.9, 2.7, a)); };
const covered = (q) => { const [x, y, z] = q.p, th = Math.atan2(x, z - HC[2]), a = Math.abs(th); return y > brim(th) + 0.012 || (a > 1.3 && y > 1.63) || (a < 1.0 && y > 1.668 && y < 1.725); };
const first = verts.length; { const P = head.read(hp.attributes.POSITION), N = head.read(hp.attributes.NORMAL), U = head.read(hp.attributes.TEXCOORD_0), J = head.read(hp.attributes.JOINTS_0), W = head.read(hp.attributes.WEIGHTS_0); P.forEach((p, i) => verts.push({ p, n: N[i], uv: [OLD + U[i][0] * (WIDE - OLD), U[i][1] * HIGH], j: J[i], w: W[i] })); }
const skull = []; { const H = head.read(hp.indices).flat(); for (let i = 0; i < H.length; i += 3) skull.push([H[i] + first, H[i + 1] + first, H[i + 2] + first]); }
const under = skull.filter((t) => t.every((k) => covered(verts[k]))), shown = skull.filter((t) => !t.every((k) => covered(verts[k]))), kept = tris.filter((t) => !face(t) && !plug(t)), helmet = kept.filter(shell), rest = kept.filter((t) => !shell(t));
const order = [...under, ...rest, ...shown, ...helmet], used = new Map(), list = []; const index = order.flat().map((k) => { let i = used.get(k); if (i === undefined) { used.set(k, (i = list.length)); list.push(verts[k]); } return i; });
console.log(`body ${tris.length} triangles, ${tris.length - kept.length} of face and plugs dropped; head ${skull.length}, of which ${under.length} under the helmet; with the helmet on ${rest.length + shown.length + helmet.length}, off ${under.length + rest.length + shown.length}; ${list.length} corners`);

// ---------------------------------------------------------------- the sheet
const raw = async (buf, w, h, ch) => sharp(buf).resize(w, h, { fit: 'fill' }).toColourspace('srgb').removeAlpha().raw().toBuffer().then((d) => (ch === 3 ? d : d));
const images = []; for (const [k, scale, quality] of [[0, 1, 90], [1, 1, 86], [2, 0.5, 74]]) {
  const W = WIDE * scale, H = HIGH * scale, w = OLD * scale, a = await raw(body.bytes(body.j.images[k].bufferView), w, H), b = await raw(head.bytes(head.j.images[k].bufferView), W - w, H), out = Buffer.alloc(W * H * 3);
  for (let y = 0; y < H; y++) { a.copy(out, y * W * 3, y * w * 3, (y + 1) * w * 3); b.copy(out, (y * W + w) * 3, y * (W - w) * 3, (y + 1) * (W - w) * 3); }
  images.push(await sharp(out, { raw: { width: W, height: H, channels: 3 } }).webp({ quality, effort: 6, smartSubsample: true }).toBuffer());
}

// ---------------------------------------------------------------- written out as the body was, with the new corners in place of the old
const data = body.j.bufferViews.map((_, v) => Buffer.from(body.bytes(v))), set = (i, buf, count, more = {}) => { const a = body.j.accessors[i]; data[a.bufferView] = buf; a.count = count; delete a.byteOffset; Object.assign(a, more); };
const lo = [9, 9, 9], hi = [-9, -9, -9]; for (const q of list) for (let c = 0; c < 3; c++) { lo[c] = Math.min(lo[c], q.p[c]); hi[c] = Math.max(hi[c], q.p[c]); }
const n = list.length, nor = Buffer.alloc(n * 4), wts = Buffer.alloc(n * 4);
list.forEach((q, i) => { const l = Math.hypot(...q.n) || 1; for (let c = 0; c < 3; c++) nor.writeInt8(Math.round(q.n[c] / l * 127), i * 4 + c); const w = q.w.map((x) => Math.round(x * 255)); w[w.indexOf(Math.max(...w))] += 255 - w.reduce((s, x) => s + x, 0); for (let c = 0; c < 4; c++) wts[i * 4 + c] = w[c]; });
set(prim.attributes.POSITION, Buffer.from(new Float32Array(list.flatMap((q) => q.p)).buffer), n, { min: lo, max: hi }); set(prim.attributes.NORMAL, nor, n);
set(prim.attributes.TEXCOORD_0, Buffer.from(new Uint16Array(list.flatMap((q) => [clamp(Math.round(q.uv[0] / WIDE * 65535), 0, 65535), clamp(Math.round(q.uv[1] / HIGH * 65535), 0, 65535)])).buffer), n);
set(prim.attributes.JOINTS_0, Buffer.from(list.flatMap((q) => q.j.map((b, c) => (q.w[c] > 0 ? b : 0)))), n); set(prim.attributes.WEIGHTS_0, wts, n); set(prim.indices, Buffer.from(new Uint16Array(index).buffer), index.length);
prim.extras = { head: under.length * 3, helmet: helmet.length * 3 }; body.j.images.forEach((im, k) => { data[im.bufferView] = images[k]; });
{ const lens = body.j.meshes[0].primitives[1], U = body.read(lens.attributes.TEXCOORD_0); set(lens.attributes.TEXCOORD_0, Buffer.from(new Uint16Array(U.flatMap(([u, v]) => [Math.round(u * OLD / WIDE * 65535), Math.round(v * 65535)])).buffer), U.length); }
let offset = 0; const chunks = []; body.j.bufferViews.forEach((v, i) => { const pad = (4 - (offset % 4)) % 4; chunks.push(Buffer.alloc(pad), data[i]); offset += pad; v.byteOffset = offset; v.byteLength = data[i].length; offset += data[i].length; }); chunks.push(Buffer.alloc((4 - (offset % 4)) % 4)); const bin = Buffer.concat(chunks);
body.j.buffers = [{ byteLength: bin.length }]; body.j.asset.copyright = 'Body, head and motion: Microsoft Rocketbox, (c) 2020 Microsoft, MIT licence';
let js = Buffer.from(JSON.stringify(body.j)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 0x20)]); const top = Buffer.alloc(12), jh = Buffer.alloc(8), bh = Buffer.alloc(8);
top.writeUInt32LE(0x46546c67, 0); top.writeUInt32LE(2, 4); top.writeUInt32LE(28 + js.length + bin.length, 8); jh.writeUInt32LE(js.length, 0); jh.writeUInt32LE(0x4e4f534a, 4); bh.writeUInt32LE(bin.length, 0); bh.writeUInt32LE(0x004e4942, 4);
writeFileSync(root + 'public/models/rider.glb', Buffer.concat([top, jh, js, bh, bin])); console.log(`rider.glb ${((28 + js.length + bin.length) / 1024).toFixed(0)} KB; pictures ${images.map((b) => (b.length / 1024).toFixed(0)).join(', ')} KB`);
