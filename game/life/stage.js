// Everything alive shares one material, one colour sheet and one table of poses. Each kind of body is one instanced mesh, moved entirely by the graphics card:
// an instance carries where it is, which rows of the table to show, whose colours to wear and which extras (hat, skis, glass) to put on.
import * as THREE from 'three';
import { patchLit } from '../lighting.js';
import { assetUrl } from '../data.js';
import { glow, LAMP_GLSL, LAMPS } from '../village/light.js';

const WIDTH = 32, UNIT = 2000, IDLE = [0, 1, 1];
const pause = (ms) => new Promise((r) => setTimeout(r, ms));
const getBytes = async (path) => { for (let k = 0; ; k++) { try { const r = await fetch(assetUrl(path)); if (!r.ok) throw new Error(`Could not load ${path} (${r.status})`); return new Uint8Array(await r.arrayBuffer()); } catch (e) { if (k >= 2) throw e; await pause(600 * (k + 1) ** 2); } } };
const getImage = async (path) => { const url = URL.createObjectURL(new Blob([await getBytes(path)], { type: 'image/webp' })), img = new Image(); try { img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); } };

/** Unpack what tools/build_life.mjs wrote. */
function unpack(raw) {
  const size = new DataView(raw.buffer, raw.byteOffset, 4).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(raw.subarray(4, 4 + size))), buf = raw.buffer.slice(raw.byteOffset + 4 + size, raw.byteOffset + raw.byteLength);
  let o = 0; const take = (T, n) => { const a = new T(buf, o, n); o += Math.ceil(a.byteLength / 4) * 4; return a; };
  for (const m of head.meshes) Object.assign(m, { index: take(Uint16Array, m.t * 3), position: take(Int16Array, m.v * 4), normal: take(Int8Array, m.v * 4), uv: take(Uint16Array, m.v * 2), paint: take(Uint8Array, m.v * 4), bone: take(Uint8Array, m.v * 4), weight: take(Uint8Array, m.v * 4) });
  // poses: 32 bones to a row, a turn and a move each, as half floats so that the card can blend neighbouring rows
  const R = WIDTH * 7, n = head.rows * R, q = take(Uint8Array, n * 2), table = new Uint16Array(head.rows * WIDTH * 8), half = THREE.DataUtils.toHalfFloat, one = half(1);
  for (let c = 0, k = 0; c < R; c++) { const b = (c / 7) | 0, j = c % 7, at = b * 8 + j, by = j < 4 ? 32767 : 8000; for (let y = 0, v = 0; y < head.rows; y++, k++) { const z = q[k] | (q[n + k] << 8); v = (v + ((z >>> 1) ^ -(z & 1))) << 16 >> 16; table[y * WIDTH * 8 + at] = half(v / by); } }
  for (let i = 7; i < table.length; i += 8) table[i] = one;
  return { head, table };
}
let assets = null, loading = null;
/** Fetch the bodies once. Resolves to false when they cannot be had: the valley is then empty but playable. */
export function loadLife() {
  return (loading ||= Promise.all([getBytes('/life/life.bin.gz').then(async (b) => (b[0] === 0x1f && b[1] === 0x8b ? new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new DecompressionStream('gzip'))).arrayBuffer()) : b)), getImage('/life/coats.webp'), getImage('/life/tints.webp')])
    .then(([raw, coats, tints]) => { assets = { ...unpack(raw), coats, tints }; return true; }).catch((err) => { console.error(err); loading = null; return false; }));
}

const VERTEX = /* glsl */ `
uniform highp sampler2D uPoses; uniform float uRows; uniform vec3 uHead;
attribute vec4 aPaint, aBone, aWeight, aAnim, aTint, aMore;
varying vec3 vPaint; flat varying vec3 vJacket, vTrousers, vHair, vSkin; flat varying float vBlink;
vec4 pose_(float bone, float part, float row){ return texture2D(uPoses, vec2((bone * 2.0 + part + 0.5) / 64.0, (row + 0.5) / uRows)); }
vec3 turn_(vec4 q, vec3 v){ return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v); }
vec3 colour_(float c){ vec3 k = vec3(floor(c / 65536.0), floor(mod(c, 65536.0) / 256.0), mod(c, 256.0)) / 255.0; return k * k; }
void bone_(float b, float w, float row, inout vec3 p, inout vec3 n, vec3 p0, vec3 n0){
  if (w < 0.004) return; vec4 q = pose_(b, 0.0, row); q *= inversesqrt(max(dot(q, q), 1e-6)); p += w * (turn_(q, p0) + pose_(b, 1.0, row).xyz); n += w * turn_(q, n0); }
void body_(out vec3 P, out vec3 N){
  vec3 p = position / ${UNIT.toFixed(1)}, n = normal; int flags = int(aMore.x + 0.5), part = int(aBone.w + 0.5);
  if (part == 10) { if ((flags & 2) != 0) p = uHead + (p - uHead) * 0.88; } // hair lies flat under a hat
  else if (part == 17) { if ((flags & 18) != 0) { P = vec3(0.0); N = vec3(0.0, 1.0, 0.0); return; } } // a bun is let down, or under the hat
  else if (part > 0 && (flags >> part & 1) == 0) { P = vec3(0.0); N = vec3(0.0, 1.0, 0.0); return; }
  float a = aAnim.w * aWeight.w; if (a != 0.0) { float s = sin(a), c = cos(a); vec2 o = vec2(0.0, aMore.z), d = p.xz - o; p.xz = o + vec2(d.x * c + d.y * s, d.y * c - d.x * s); n.xz = vec2(n.x * c + n.z * s, n.z * c - n.x * s); } // looking round
  P = vec3(0.0); N = vec3(0.0); bone_(aBone.x, aWeight.x, aAnim.x, P, N, p, n); bone_(aBone.y, aWeight.y, aAnim.x, P, N, p, n); bone_(aBone.z, aWeight.z, aAnim.x, P, N, p, n);
  if (aAnim.z > 0.002) { vec3 P2 = vec3(0.0), N2 = vec3(0.0); bone_(aBone.x, aWeight.x, aAnim.y, P2, N2, p, n); bone_(aBone.y, aWeight.y, aAnim.y, P2, N2, p, n); bone_(aBone.z, aWeight.z, aAnim.y, P2, N2, p, n); P = mix(P, P2, aAnim.z); N = mix(N, N2, aAnim.z); }
  N = dot(N, N) > 1e-8 ? N : vec3(0.0, 1.0, 0.0);
}`;
const COLOURS = /* glsl */ `vBlink = aMore.w; vPaint = aPaint.rgb * aPaint.rgb * 2.0; float slot_ = aPaint.a * 255.0; vJacket = colour_(slot_ > 3.5 ? aTint.y : slot_ > 2.5 || slot_ < 0.5 ? aTint.x : slot_ > 1.5 ? aTint.z : aMore.y); vTrousers = colour_(aTint.y); vHair = colour_(aTint.z); vSkin = colour_(aTint.w);`;
// an eye is shut by giving the ball the colour of the lid
const FRAGMENT = /* glsl */ `{ vec3 t_ = texture2D(uTints, vCoat).rgb; float s_ = min(t_.r, t_.g), j_ = t_.r - s_, l_ = t_.g - s_;
  diffuseColor.rgb = texture2D(uCoats, vCoat).rgb * (1.0 + j_ * (2.0 * vJacket - 1.0) + l_ * (2.0 * vTrousers - 1.0) + t_.b * (2.0 * vHair - 1.0) + s_ * (2.0 * vSkin - 1.0)) * vPaint;
  if (vBlink > 0.5) { vec2 e_ = vCoat * vec2(4.0, 3.0); if (e_.x < 3.0 && e_.y > 1.0 && e_.y < 2.0) { e_ = fract(e_); if (e_.x < 0.36 && e_.y > 0.58) diffuseColor.rgb = vSkin * 0.8; } } }`;

/** Colour packed into one number, as the square roots of its linear parts. */
export const ink = (hex) => { const c = new THREE.Color(hex); return Math.round(Math.sqrt(c.r) * 255) * 65536 + Math.round(Math.sqrt(c.g) * 255) * 256 + Math.round(Math.sqrt(c.b) * 255); };
export const PLAINLY = [ink(0xffffff), ink(0xffffff), ink(0xffffff), ink(0xffffff)];

const _p = new THREE.Vector3(), _q = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _t = new THREE.Vector3(), ONE = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0), num = THREE.DataUtils.fromHalfFloat;
const _s = new THREE.Sphere(), _m = new THREE.Matrix4(), _f = new THREE.Frustum();

/** One kind of body, drawn many times. */
class Cast {
  constructor(stage, name, max, shadow) {
    const g = new THREE.BufferGeometry(), m = (this.mesh = new THREE.InstancedMesh(g, stage.material, max)); this.name = name; this.max = max; this.stage = stage; this.n = 0;
    const blank = (n, T, norm) => new THREE.BufferAttribute(new T(n * 3), n, norm); g.setAttribute('position', blank(4, Int16Array, false)); g.setAttribute('normal', blank(4, Int8Array, true)); g.setAttribute('uv', blank(2, Uint16Array, true)); g.setAttribute('aPaint', blank(4, Uint8Array, true)); g.setAttribute('aBone', blank(4, Uint8Array, false)); g.setAttribute('aWeight', blank(4, Uint8Array, true));
    this.own = ['aAnim', 'aTint', 'aMore'].map((n) => { const a = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute(n, a); return a; });
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = true; m.castShadow = shadow; m.customDepthMaterial = stage.depth; m.count = 0; m.visible = false; m.name = name; this.headZ = 0;
  }
  fill(a) {
    const g = new THREE.BufferGeometry(), set = (n, x, size, norm) => g.setAttribute(n, new THREE.BufferAttribute(x, size, norm));
    set('position', a.position, 4, false); set('normal', a.normal, 4, true); set('uv', a.uv, 2, true); set('aPaint', a.paint, 4, true); set('aBone', a.bone, 4, false); set('aWeight', a.weight, 4, true); g.setIndex(new THREE.BufferAttribute(a.index, 1));
    ['aAnim', 'aTint', 'aMore'].forEach((n, i) => g.setAttribute(n, this.own[i])); this.mesh.geometry.dispose(); this.mesh.geometry = g; this.headZ = a.head[2]; this.ready = true;
  }
  /** Add one for this frame. Returns false when the kind is full. */
  add(x, y, z, yaw, pitch, roll, scale, a) {
    const i = this.n; if (i >= this.max || !this.ready) return false; this.n++;
    const sy = Math.sin(yaw), cy = Math.cos(yaw), sx = Math.sin(pitch), cx = Math.cos(pitch), sz = Math.sin(roll), cz = Math.cos(roll), M = this.mesh.instanceMatrix.array, o = i * 16, [A, T, O] = this.own, k = i * 4, f = scale;
    M[o] = (cy * cz + sy * sx * sz) * f; M[o + 1] = cx * sz * f; M[o + 2] = (-sy * cz + cy * sx * sz) * f; M[o + 3] = 0;
    M[o + 4] = (-cy * sz + sy * sx * cz) * f; M[o + 5] = cx * cz * f; M[o + 6] = (sy * sz + cy * sx * cz) * f; M[o + 7] = 0;
    M[o + 8] = sy * cx * f; M[o + 9] = -sx * f; M[o + 10] = cy * cx * f; M[o + 11] = 0; M[o + 12] = x; M[o + 13] = y; M[o + 14] = z; M[o + 15] = 1;
    A.array[k] = a.row; A.array[k + 1] = a.row2; A.array[k + 2] = a.mix; A.array[k + 3] = a.look; const t = a.tint; T.array[k] = t[0]; T.array[k + 1] = t[1]; T.array[k + 2] = t[2]; T.array[k + 3] = t[3]; O.array[k] = a.flags; O.array[k + 1] = a.accent; O.array[k + 2] = this.headZ; O.array[k + 3] = a.blink || 0;
    return true;
  }
  begin() { this.n = 0; this.shown = -1; }
  /** From here on, what is added only casts a shadow. */
  shadowsOnly() { this.shown = this.n; }
  end() {
    const m = this.mesh, n = this.n; m.visible = n > 0; m.count = this.shown < 0 ? n : this.shown; if (!n) return;
    for (const a of [m.instanceMatrix, ...this.own]) { a.clearUpdateRanges(); a.addUpdateRange(0, n * a.itemSize); a.needsUpdate = true; }
  }
}

export class Stage {
  constructor(scene) {
    this.group = new THREE.Group(); this.group.name = 'life'; scene.add(this.group); this.casts = {}; this.clips = {}; this.ready = false; this.grip = new THREE.Matrix4(); this.eye = new THREE.Vector3(); this.reach = 1;
    const tex = (srgb) => { const t = new THREE.Texture(); t.flipY = false; t.anisotropy = 4; t.minFilter = THREE.LinearMipmapLinearFilter; if (srgb) t.colorSpace = THREE.SRGBColorSpace; return t; };
    this.coats = tex(true); this.tints = tex(false); this.poses = new THREE.DataTexture(new Uint16Array(WIDTH * 8), WIDTH * 2, 1, THREE.RGBAFormat, THREE.HalfFloatType);
    const uniforms = (this.uniforms = { uPoses: { value: this.poses }, uRows: { value: 1 }, uCoats: { value: this.coats }, uTints: { value: this.tints }, uHead: { value: new THREE.Vector3(0, 1.72, 0) }, ...glow, uLamp: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, -1e4, 0, 0)) } });
    const skin = (m, key) => { const base = m.onBeforeCompile; m.customProgramCacheKey = () => key; m.onBeforeCompile = (s, r) => { base?.call(m, s, r); Object.assign(s.uniforms, uniforms); s.vertexShader = s.vertexShader.replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvec3 lifeP; body_(lifeP, objectNormal);'); }; return m; };
    this.material = skin(patchLit(new THREE.MeshStandardMaterial({ roughness: 0.82, metalness: 0 }), { key: 'life', vertexPars: `${VERTEX}\nvarying vec2 vCoat; varying vec3 vLamps; ${LAMP_GLSL}`, vertexAfter: 'vLamps = uGlow > 0.06 ? lampLight( vWPos, vWNrm ) : vec3( 0.0 );', fragmentEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * vLamps;', vertex: `transformed = lifeP; vCoat = uv; ${COLOURS}`, fragmentPars: 'uniform sampler2D uCoats, uTints; varying vec2 vCoat; varying vec3 vPaint, vLamps; flat varying vec3 vJacket, vTrousers, vHair, vSkin; flat varying float vBlink;', fragmentColor: FRAGMENT }), 'life');
    this.depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.BasicDepthPacking }); this.depth.customProgramCacheKey = () => 'life-depth';
    this.depth.onBeforeCompile = (s) => { Object.assign(s.uniforms, uniforms); s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX.replace(/varying vec3 vPaint;.*\n/, '\n')}`).replace('#include <begin_vertex>', 'vec3 transformed, lifeN; body_(transformed, lifeN);'); };
  }
  cast(name, max, shadow = false) { const c = (this.casts[name] = new Cast(this, name, max, shadow)); this.group.add(c.mesh); return c; }
  /** Hand over the bodies, now or when they arrive. `then` runs once with the header: clips, streets, runs and places. */
  open(then) {
    const go = () => {
      const { head, table, coats, tints } = assets; for (const m of head.meshes) this.casts[m.name]?.fill(m);
      const t = new THREE.DataTexture(table, WIDTH * 2, head.rows, THREE.RGBAFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; this.poses.dispose(); this.poses = this.uniforms.uPoses.value = t; this.uniforms.uRows.value = head.rows;
      const man = head.meshes.find((m) => m.name === 'man').head; this.uniforms.uHead.value.set(man[0], man[1] + 0.07, man[2]);
      this.coats.image = coats; this.coats.needsUpdate = true; this.tints.image = tints; this.tints.needsUpdate = true; this.clips = head.clips; this.stride = head.stride; this.table = table; this.hand = head.hand; this.grip.compose(_p.fromArray(head.grip), _q.fromArray(head.grip, 3), ONE); this.ready = true; then(head);
    };
    if (assets) go(); else loadLife().then((ok) => { if (ok) go(); });
  }
  begin(camera) { this.eye.setFromMatrixPosition(camera.matrixWorld); _f.setFromProjectionMatrix(_m.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)); for (const k in this.casts) this.casts[k].begin(); }
  end() { for (const k in this.casts) this.casts[k].end(); }
  sees(x, y, z, r) { _s.center.set(x, y, z); _s.radius = r; return _f.intersectsSphere(_s); }
  /** Squared distance from the camera. */
  far2(x, y, z) { const e = this.eye; return (x - e.x) ** 2 + (y - e.y) ** 2 + (z - e.z) ** 2; }
  /** Row of a looping clip after `t` seconds. */
  row(clip, t) { const [a, n, fps] = this.clips[clip] || IDLE, f = (t * fps) % n; return a + (f < 0 ? f + n : f); }
  /** One bone between two rows: its turn and its move, blended as the card does it. */
  _bone(bone, row, q, t) {
    const T = this.table, y = Math.floor(row), f = row - y, o = y * WIDTH * 8 + bone * 8, n = f > 0.001 ? o + WIDTH * 8 : o, v = (k) => { const a = num(T[o + k]); return a + (num(T[n + k]) - a) * f; };
    q.set(v(0), v(1), v(2), v(3)); t.set(v(4), v(5), v(6));
  }
  /** Where the glass in somebody's right hand stands, as the card will draw it. `a` is what was given to Cast.add. */
  glassAt(x, y, z, yaw, scale, a, out) {
    this._bone(this.hand, a.row, _q, _p); if (a.mix > 0.002) { this._bone(this.hand, a.row2, _q2, _t); _q.slerp(_q2, a.mix); _p.lerp(_t, a.mix); } _q.normalize();
    out.compose(_p, _q, ONE).multiply(this.grip); _m.compose(_t.set(x, y, z), _q2.setFromAxisAngle(UP, yaw), ONE); _m.scale(_s.center.setScalar(scale)); return out.premultiply(_m);
  }
  /** Row of a clip that is a range, k from 0 to 1. */
  at(clip, k) { const [a, n] = this.clips[clip] || IDLE; return a + Math.min(1, Math.max(0, k)) * n; }
}
/** What an instance needs besides its place. */
export const dress = (o = {}) => ({ row: 0, row2: 0, mix: 0, look: 0, blink: 0, tint: PLAINLY, flags: 0, accent: PLAINLY[0], ...o });
/** A repeatable stream of random numbers. */
const probe = { x: 0, y: 0, z: 0 }, near = { id: -1, kind: null, distance: 0 };
/** Too close to a wall, or under a roof, or on the rails: the houses and halls that stand are the judge, since the ways were worked out before the stations were built. */
export function blocked(world, x, z, room) {
  if (world.reserved(x, z)) return true; const y = world.terrain.height(x, z), C = world.collision; probe.x = x; probe.y = y; probe.z = z; if (C.nearest(probe, room, near).kind === 'building') return true;
  for (let i = 0; i < 9; i++) { const r = i ? room : 0; if (C.roof(x + Math.sin(i * 0.785) * r, z + Math.cos(i * 0.785) * r, y + 60) > y + 0.6) return true; } return false;
}
/** The nearest spot with `room`, or the same one if there is none within `reach`. */
export function clearSpot(world, x, z, room, reach) {
  for (let k = 0; k < 200; k++) { const r = reach * Math.sqrt(k / 200), X = x + Math.sin(k * 2.4) * r, Z = z + Math.cos(k * 2.4) * r; if (!blocked(world, X, Z, room)) return [X, Z]; } return [x, z];
}
/** Shift the inner points of a way sideways, up to `reach`, until each has `room`. */
export function clearWay(world, x, z, room, reach) {
  for (let i = 1; i < x.length - 1; i++) if (blocked(world, x[i], z[i], room)) {
    const dx = x[i + 1] - x[i - 1], dz = z[i + 1] - z[i - 1], l = Math.hypot(dx, dz) || 1;
    for (let k = 1; k <= 20; k++) { const o = (k + 1 >> 1) * (k & 1 ? 1 : -1) * reach / 10, X = x[i] - dz / l * o, Z = z[i] + dx / l * o; if (!blocked(world, X, Z, room)) { x[i] = X; z[i] = Z; break; } }
  }
}
export const dice = (s) => () => (s = (s * 16807) % 2147483647) / 2147483647;
export const TAU = Math.PI * 2, clamp = (x, a, b) => Math.min(b, Math.max(a, x)), ease = (rate, dt) => 1 - Math.exp(-rate * dt), wrap = (a) => a - TAU * Math.round(a / TAU);
