// The carpenter's shed: benches, railings, lanterns, strings of bulbs, shopfronts. Everything is drawn into a Site, in metres,
// in a local frame (x along the wall to the left when looking out, y up, z out of the wall), and becomes one mesh.
import * as THREE from 'three';
import { PAINT, STEEL, TIMBER, STONE, SLATS, LOGS } from '../kit.js';
import { PANE, CLOTH, WOOL, WAX, BULBS, EMBER, FIR, POWDER, SLATE, HALO, FLAME, SPARK, STEAM, CANDLE, BREATH } from './light.js';
import { Joinery } from './wood.js';
import { LAGER, PUNCH } from './glass.js';
import { SHADOW, RING, GOLD, UNDER } from './signs.js';

const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export const LARCH = 0x8a5a30, DARK = 0x4b301d, PLANK = 0x9a7046, IRON = 0x24272a, SNOW = 0xe9eff6, CREAM = 0xe8dfc8, RED = 0xa8261c, GREEN = 0x2f4a38, OCHRE = 0xd8a024;
const FLAGS = [RED, CREAM, OCHRE, GREEN];

/** Collects geometry, lamps, soft lights, printed things, glasses, fleeces, solid edges and people for one place, measured from `home`. */
export class Site {
  constructor(home) { this.home = home; this.k = new Joinery().settle(...home); this.glasses = []; this.fleeces = []; this.marks = []; this.candles = []; this.lamps = []; this.soft = []; this.signs = []; this.walls = []; this.floors = []; this.crowd = []; this.at(0, 0, 0, 0); }
  at(x, y, z, yaw = 0) { this.o = [x, y, z, Math.cos(yaw), Math.sin(yaw), yaw]; this.k.at(x, y, z, yaw); return this; }
  world(x, y, z) { const o = this.o; return [o[0] + x * o[3] + z * o[4], o[1] + y, o[2] - x * o[4] + z * o[3]]; }
  /** Draw `fn` in a frame of its own inside the current one. */
  sub(x, y, z, yaw, fn) { const o = this.o, [X, Y, Z] = this.world(x, y, z); this.at(X, Y, Z, o[5] + yaw); fn(this); this.at(o[0], o[1], o[2], o[5]); return this; }
  lamp(x, y, z, power) { this.lamps.push(new THREE.Vector4(...this.world(x, y, z), power)); return this; }
  glow(kind, x, y, z, size, strength, rise) { this.soft.push([kind, ...this.world(x, y, z), size, strength, rise]); return this; }
  sign(name, x, y, z, w, yaw = 0, more) { const [X, Y, Z] = this.world(x, y, z); this.signs.push({ name, x: X, y: Y, z: Z, w, yaw: this.o[5] + yaw, ...more }); return this; }
  mark(kind, x, y, z, w, d, strength, yaw = 0) { this.marks.push([kind, ...this.world(x, y + 0.002, z), w, d, strength, this.o[5] + yaw]); return this; }
  glass(kind, x, y, z, level, yaw = 0) { this.glasses.push([kind, ...this.world(x, y, z), level, this.o[5] + yaw]); return this; }
  person(x, y, z, yaw, pose, prop = null, group, more) { const [X, Y, Z] = this.world(x, y, z); this.crowd.push({ x: X, y: Y, z: Z, yaw: this.o[5] + yaw, pose, prop, group, ...more }); if (pose !== 'walk' && pose !== 'dog') this.glow(BREATH, x + 0.24 * Math.sin(yaw), y + (pose === 'sit' ? 0.72 : 1.56), z + 0.24 * Math.cos(yaw), 0.075, 0.42); return this; }
  /** A solid edge, from floor to top. */
  edge(x0, z0, x1, z1, lo, hi) { const a = this.world(x0, lo, z0), b = this.world(x1, hi, z1); this.walls.push([a[0], a[2], b[0], b[2], a[1], b[1]]); return this; }
  solid(x, z, w, d, lo, hi) { const a = x - w / 2, b = x + w / 2, c = z - d / 2, e = z + d / 2; return this.edge(a, c, b, c, lo, hi).edge(b, c, b, e, lo, hi).edge(b, e, a, e, lo, hi).edge(a, e, a, c, lo, hi); }
  /** A floor to walk on: corners in order, all at height y. */
  floor(y, ...xz) { this.floors.push(xz.map(([x, z]) => this.world(x, y, z))); return this; }
}

/** A smooth sheet: fn(u, v) gives points; u to the right and v up when seen from the front. */
export function surf(k, nu, nv, fn) {
  const base = k.count, e = 1e-3, a = new THREE.Vector3(), b = new THREE.Vector3(), q = new THREE.Vector3();
  for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
    const u = i / nu, v = j / nv, u0 = Math.max(0, u - e), u1 = Math.min(1, u + e), v0 = Math.max(0, v - e), v1 = Math.min(1, v + e);
    a.fromArray(fn(u1, v)).sub(q.fromArray(fn(u0, v))); b.fromArray(fn(u, v1)).sub(q.fromArray(fn(u, v0))); a.cross(b); if (a.lengthSq() < 1e-20) a.set(0, 1, 0); a.normalize();
    k._vert(...fn(u, v), a.x, a.y, a.z); if (i && j) { const c = base + j * (nu + 1) + i; k.i.push(c - nu - 2, c - nu - 1, c, c - nu - 2, c, c - 1); }
  }
  return k;
}
const ball = (k, x, y, z, rx, ry, rz, from = 0, to = 1, nu = 12, nv = 7) => surf(k, nu, nv, (u, v) => { const a = u * Math.PI * 2, b = Math.PI * (from + (to - from) * v - 0.5), c = Math.cos(b); return [x + Math.cos(a) * c * rx, y + Math.sin(b) * ry, z - Math.sin(a) * c * rz]; });

/** Snow lying along a rail or an edge, thicker here and thinner there. */
export function loaf(k, a, b, w, h, seed = 0, thaw = null) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, sx = dz / L, sz = -dx / L, n = Math.max(3, Math.ceil(L / (thaw ? 0.05 : 0.3)));
  k.mat(POWDER, SNOW, { rough: 1, snow: false });
  return surf(k, thaw ? 8 : 5, n, (u, v) => { const an = Math.PI * u, q = v * L; let end = Math.min(1, Math.min(v, 1 - v) * L / 0.14); if (thaw) for (const [c, r] of thaw) end = Math.min(end, Math.max(0, (Math.abs(q - c) - r * (0.8 + 0.2 * Math.sin(u * 5 + c * 9 + seed))) / 0.11)); end = Math.sqrt(end); const t = (0.7 + 0.22 * Math.sin(q * 2.9 + seed) + 0.16 * Math.sin(q * 7.3 + seed * 3) + (thaw ? 0.05 * Math.sin(q * 31 + u * 4) : 0)) * end, o = Math.cos(an) * w / 2 * (thaw ? end : 0.6 + 0.4 * end) * (0.92 + 0.1 * Math.sin(q * 5 + seed)); return [a[0] + dx * v + sx * o, a[1] + dy * v + (end ? Math.sin(an) ** 0.7 * h * t : -0.004), a[2] + dz * v + sz * o]; });
}
/** A heap of cleared snow. */
export function heap(s, x, z, rx, rz, h, y = 0, seed = 0) { s.k.mat(POWDER, SNOW, { rough: 1, snow: false }); surf(s.k, 16, 6, (u, v) => { const a = -u * Math.PI * 2, r = 1 - v, m = 1 + 0.16 * Math.sin(a * 3 + seed) + 0.1 * Math.sin(a * 5 + seed * 2); return [x + Math.cos(a) * rx * r * m, y - 0.12 + (h + 0.12) * (1 - r * r) ** 1.3 * (1 + 0.1 * Math.sin(a * 4 + r * 5 + seed)), z + Math.sin(a) * rz * r * m]; }); }

export function planks(s, x0, x1, z0, z1, y, step = 0.15) {
  const n = Math.max(1, Math.round((x1 - x0) / step)), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) { const h = hash(i, x0), t = 0.78 + 0.4 * h; s.k.mat(TIMBER, new THREE.Color(PLANK).multiplyScalar(t), { rough: 0.9, snow: false }); s.k.box(x0 + (i + 0.5) * w, y - 0.03 + 0.004 * h, (z0 + z1) / 2, w - 0.012, 0.055, z1 - z0); }
}

// half widths of one carved board, floor to rail: next to its neighbour the cut-outs read as hearts over tulips
const BOARD = [[0, 0.082], [0.1, 0.082], [0.18, 0.045], [0.26, 0.034], [0.4, 0.081], [0.46, 0.081], [0.55, 0.04], [0.65, 0.08], [0.74, 0.082]];
/** A chalet railing along the points [x, z]: carved boards between two rails, snow on top, posts at every corner. */
export function railing(s, y, pts, { gaps = [], posts = 0.98, thaw = {} } = {}) {
  const k = s.k; pts.forEach(([x, z], i) => { k.mat(TIMBER, DARK, { rough: 0.8 }); k.box(x, y + posts / 2, z, 0.13, posts, 0.13); k.mat(TIMBER, LARCH, { rough: 0.8 }); k.box(x, y + posts + 0.03, z, 0.18, 0.06, 0.18); ball(k.mat(POWDER, SNOW, { rough: 1, snow: false }), x, y + posts + 0.06, z, 0.09, 0.07, 0.09, 0.5, 1, 8, 3);
    if (!i) return; const [a, b] = pts[i - 1], L = Math.hypot(x - a, z - b), yaw = Math.atan2(-(z - b), x - a); if (gaps.includes(i)) return;
    s.edge(a, b, x, z, y, y + 0.98); s.sub(a, y, b, yaw, () => {
      k.mat(TIMBER, LARCH, { rough: 0.7, snow: false }); k.wet = thaw[i] ? 0.72 : 0.3; for (let c = 0, m = Math.ceil(L / 2.6); c < m; c++) k.box(L * (c + 0.5) / m, 0.925, 0, L / m - 0.004, 0.07, 0.17); k.wet = 0; k.box(L / 2, 0.1, 0, L, 0.08, 0.07).box(L / 2, 0.845, 0, L, 0.07, 0.07); loaf(k, [L - 0.1, 0.958, 0], [0.1, 0.958, 0], 0.15, 0.08, a * 3 + b, thaw[i]);
      const n = Math.max(1, Math.round((L - 0.12) / 0.185)), w = (L - 0.12) / n;
      for (let c = 0; c < n; c++) { const X = 0.06 + (c + 0.5) * w; k.mat(TIMBER, new THREE.Color(LARCH).multiplyScalar(0.72 + 0.3 * hash(c, a)), { rough: 0.85, snow: false });
        for (let j = 1; j < BOARD.length; j++) { const [h0, w0] = BOARD[j - 1], [h1, w1] = BOARD[j], y0 = h0 + 0.08, y1 = h1 + 0.08; for (const e of [1, -1]) { const f = 0.014 * e; k.quad([X - w0 * e, y0, f], [X + w0 * e, y0, f], [X + w1 * e, y1, f], [X - w1 * e, y1, f]); k.quad([X + w0 * e, y0, f], [X + w0 * e, y0, -f], [X + w1 * e, y1, -f], [X + w1 * e, y1, f]); } } }
    });
  });
}

/** A fleece thrown over a bench: hangs over the front and up over nothing in particular. */
export function fleece(s, x, y, z, w = 0.52, deep = 0.4, tone = CREAM) {
  const seed = x * 7 + z * 3, nu = 10, nv = 13, L = deep + 0.34, at = (u, v) => { const q = v * L - 0.16, edge = Math.sin(v * 11 + seed) * 0.025 + Math.sin(u * 13 + seed) * 0.02 * (v < 0.1 || v > 0.9 ? 1 : 0), fall = q < 0 ? q : q > deep ? deep - q : 0, Z = deep / 2 - Math.min(deep, Math.max(0, q)), side = (u - 0.5) * 2, lift = 0.012 * (1 - side ** 6) + 0.006 * Math.sin(u * 9 + v * 7 + seed), bend = Math.min(1, Math.abs(fall) / 0.05);
    return [x + side * (w / 2 + edge) * (1 - 0.12 * Math.abs(v * 2 - 1) ** 3), y + fall + lift * (1 - bend), z + Z + (fall < 0 ? (q < 0 ? 0.02 : -0.02) * bend : 0)]; };
  s.k.mat(WOOL, tone, { rough: 1, snow: false }); surf(s.k, nu, nv, at);
  const pos = [], nor = [], uv = [], e = 0.01, [cs, sn] = [s.o[3], s.o[4]], A = new THREE.Vector3(), B = new THREE.Vector3(), H = s.home; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv; A.fromArray(at(Math.min(1, u + e), v)).sub(B.fromArray(at(Math.max(0, u - e), v))); const C = new THREE.Vector3().fromArray(at(u, Math.min(1, v + e))).sub(B.fromArray(at(u, Math.max(0, v - e)))); A.cross(C).normalize(); const side = Math.max(Math.abs(u - 0.5) * 2 - 0.8, 0) * 3; A.x += side * Math.sign(u - 0.5); A.normalize(); const [X, Y, Z] = s.world(...at(u, v)); pos.push(X - H[0], Y - H[1], Z - H[2]); nor.push(A.x * cs + A.z * sn, A.y, -A.x * sn + A.z * cs); uv.push(u * w + seed, v * L); }
  s.fleeces.push({ nu, nv, pos, nor, uv, tone });
}
/** Plank bench along x with its seat at 0.46. */
export function bench(s, x, z, L, { y = 0, fleeces = [], back = false } = {}) {
  const k = s.k; k.mat(TIMBER, LARCH, { rough: 0.6, snow: false }); for (const o of [-0.1, 0.1]) k.box(x, y + 0.43, z + o, L, 0.055, 0.186); k.mat(TIMBER, DARK, { rough: 0.8, snow: false }); for (const e of [-1, 1]) { k.box(x + e * (L / 2 - 0.25), y + 0.2, z, 0.07, 0.42, 0.32); } k.box(x, y + 0.22, z, L - 0.5, 0.07, 0.04);
  if (back) { k.mat(TIMBER, LARCH, { rough: 0.8 }); for (const h of [0.66, 0.84]) k.box(x, y + h, z - 0.22 - (h - 0.6) * 0.2, L, 0.13, 0.03); for (const e of [-1, 1]) k.beam([x + e * (L / 2 - 0.25), y + 0.2, z - 0.15], [x + e * (L / 2 - 0.25), y + 0.92, z - 0.3], 0.06); }
  for (const f of fleeces) fleece(s, x + f, y + 0.46, z, 0.5, 0.38, hash(f, z) > 0.6 ? 0xb9a78a : CREAM); s.mark(UNDER, x, y, z, L / 2 + 0.3, 0.46, 0.62); s.solid(x, z, L, 0.4, y, y + 0.46);
}
export function table(s, x, z, w, d, { y = 0, h = 0.76, legs = true } = {}) {
  const k = s.k, n = Math.max(3, Math.round(d / 0.16)), m = w > 3 ? 2 : 1; for (let i = 0; i < n; i++) for (let j = 0; j < m; j++) { const cut = m > 1 ? (hash(i, w) - 0.5) * 0.9 : 0, a = j ? cut : -w / 2, b = j || m < 2 ? w / 2 : cut; k.mat(TIMBER, new THREE.Color(LARCH).multiplyScalar(0.95 + 0.4 * hash(i * 3 + j, x)), { rough: 0.6, snow: false }).box(x + (a + b) / 2, y + h - 0.025, z - d / 2 + (i + 0.5) * d / n, b - a - 0.002, 0.05, d / n - 0.004); }
  k.mat(TIMBER, DARK, { rough: 0.8, snow: false }).box(x, y + h - 0.09, z, w - 0.3, 0.08, d - 0.2); if (legs) { for (const e of [-1, 1]) { k.beam([x + e * (w / 2 - 0.3), y, z - d / 2 + 0.06], [x + e * (w / 2 - 0.3), y + h - 0.06, z + d * 0.18], 0.08); k.beam([x + e * (w / 2 - 0.3), y, z + d / 2 - 0.06], [x + e * (w / 2 - 0.3), y + h - 0.06, z - d * 0.18], 0.08); } s.mark(UNDER, x, y, z, w / 2 + 0.35, d / 2 + 0.35, 0.6); } s.solid(x, z, w, d, y, y + h);
}
/** Barrel to stand round. */
export function barrel(s, x, z, y = 0) {
  const k = s.k, S = 15, r = (v) => 0.27 + 0.058 * Math.sin(Math.PI * v); for (let i = 0; i < S; i++) { k.mat(TIMBER, new THREE.Color(0x7a4b26).multiplyScalar(0.8 + 0.4 * hash(i, x)), { rough: 0.6, snow: false }); const from = k.count, a0 = i / S * Math.PI * 2, half = Math.PI / S; surf(k, 2, 6, (u, v) => { const a = a0 + (u - 0.5) * 2 * half; return [x + Math.sin(a) * r(v), y + v * 0.95, z + Math.cos(a) * r(v)]; }); k._cut(from, new THREE.Vector3(x + Math.sin(a0) * 0.3, y + 0.475, z + Math.cos(a0) * 0.3), [new THREE.Vector3(0, 1, 0), new THREE.Vector3(Math.cos(a0), 0, -Math.sin(a0)), new THREE.Vector3(Math.sin(a0), 0, Math.cos(a0))], [0.6, 0.3 * half * 1.04, 0.2]); }
  k.mat(STEEL, 0x3a3532, { rough: 0.4, snow: false }); for (const h of [0.13, 0.31, 0.6, 0.78]) k.tube([x, y + h, z], [x, y + h + 0.045, z], r(h / 0.95) + 0.006, r((h + 0.045) / 0.95) + 0.006, 20, false);
  for (let i = 0; i < 5; i++) { k.mat(TIMBER, new THREE.Color(LARCH).multiplyScalar(0.86 + 0.3 * hash(i, z)), { rough: 0.33, snow: false }); const at = (j) => { const o = -0.41 + (i + j / 4) * 0.164; return [Math.sqrt(Math.max(0, 0.41 ** 2 - o * o)), z + o + (j ? j === 4 ? -0.002 : 0 : 0.002)]; }; for (let j = 0; j < 4; j++) { const [a, p] = at(j), [b, q] = at(j + 1); k.quad([x - b, y + 1, q], [x + b, y + 1, q], [x + a, y + 1, p], [x - a, y + 1, p]); } }
  k.mat(TIMBER, DARK, { rough: 0.5, snow: false }).tube([x, y + 0.945, z], [x, y + 0.999, z], 0.41, 0.41, 24); s.mark(UNDER, x, y, z, 0.55, 0.55, 0.6); s.solid(x, z, 0.6, 0.6, y, y + 1);
}
/** A glass standing on wood: on a mat, or in the ring that the last one left. */
export function beer(s, x, y, z, level = 0.8, kind = LAGER, mat = true) { if (mat) { s.sign('bar_mat', x + 0.006, y + 0.003, z - 0.004, 0.094, hash(x, z) * 6, { pitch: Math.PI / 2, snow: false }); s.mark(RING, x, y + 0.002, z, 0.034, 0.034, 0.5); } else s.mark(RING, x + 0.05, y, z + 0.03, 0.04, 0.04, 0.35); s.glass(kind, x, y + (mat ? 0.004 : 0), z, level, hash(z, x) * 6).mark(SHADOW, x, y + 0.001, z, 0.075, 0.075, 0.6).mark(GOLD, x + 0.03, y + 0.001, z - 0.05, 0.085, 0.11, 0.4 * level); if (kind === PUNCH) s.glow(STEAM, x, y + 0.13, z, 0.10, 0.26, 0.5); }
/** Enamel mug with something hot. */
export function mug(s, x, y, z, tone = RED) {
  const k = s.k, a = hash(x, z) * 6, c = Math.cos(a), n = Math.sin(a), at = (r, h) => [x + c * r, y + h, z + n * r]; k.mat(PAINT, tone, { rough: 0.33, snow: false }).tube([x, y, z], [x, y + 0.085, z], 0.037, 0.041, 14, false); k.tube(at(0.038, 0.068), at(0.063, 0.062), 0.0055, 0.0055, 5, false).tube(at(0.063, 0.062), at(0.063, 0.03), 0.0055, 0.0055, 5, false).tube(at(0.063, 0.03), at(0.037, 0.022), 0.0055, 0.0055, 5, false);
  k.mat(PAINT, 0x1c1a1a, { rough: 0.33, snow: false }).tube([x, y + 0.083, z], [x, y + 0.088, z], 0.0425, 0.0425, 14, false); k.mat(PAINT, 0x4a120c, { rough: 0, snow: false }).tube([x, y + 0.074, z], [x, y + 0.08, z], 0.0385, 0.0385, 12); s.glow(STEAM, x, y + 0.09, z, 0.09, 0.26, 0.5).mark(SHADOW, x, y, z, 0.075, 0.075, 0.6);
}
/** Storm lantern with a candle; `power` 0 leaves the lighting of its surroundings to a neighbour. */
export function lantern(s, x, y, z, power = 0, size = 1) {
  const k = s.k, q = 0.066 * size, h = 0.2 * size, m = 0.0055 * size; k.mat(STEEL, 0x5a4632, { rough: 0.33, snow: false }).box(x, y + 0.01 * size, z, q * 2.5, 0.02 * size, q * 2.5).box(x, y + 0.028 * size, z, q * 2.15, 0.018 * size, q * 2.15); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.box(x + a * q, y + h / 2 + 0.03 * size, z + b * q, m * 2, h, m * 2); for (const e of [-1, 1]) k.box(x + e * q, y + h * 0.42, z, m, m, q * 2).box(x, y + h * 0.42, z + e * q, q * 2, m, m);
  const t = y + h + 0.03 * size; k.mat(STEEL, 0x5a4632, { rough: 0.33 }).box(x, t, z, q * 2.5, 0.014 * size, q * 2.5).tube([x, t, z], [x, t + 0.05 * size, z], q * 1.45, q * 0.55, 4, false).tube([x, t + 0.05 * size, z], [x, t + 0.075 * size, z], q * 0.5, q * 0.42, 8).tube([x, t + 0.075 * size, z], [x, t + 0.086 * size, z], q * 0.62, q * 0.3, 8); for (let i = 0; i < 7; i++) { const a = i / 6 * Math.PI, b = Math.min(6, i + 1) / 6 * Math.PI, R = 0.036 * size; if (i < 6) k.tube([x + Math.cos(a) * R, t + 0.07 * size + Math.sin(a) * R * 1.3, z], [x + Math.cos(b) * R, t + 0.07 * size + Math.sin(b) * R * 1.3, z], 0.0028 * size, undefined, 4, false); }
  k.mat(WAX, CREAM, { rough: 0.33, snow: false }).tube([x, y + 0.037 * size, z], [x, y + 0.105 * size, z], q * 0.46, q * 0.43, 12); k.mat(PAINT, 0x120c08, { snow: false }).tube([x, y + 0.104 * size, z], [x, y + 0.114 * size, z], 0.0016 * size, undefined, 3, false); s.glow(CANDLE, x, y + 0.108 * size, z, 0.021 * size, 1).glow(HALO, x, y + 0.125 * size, z, 0.26 * size, 0.9); s.mark(SHADOW, x, y, z, q * 2.1, q * 2.1, 0.55);
  if (power) { s.lamp(x, y + 0.15 * size, z, power); s.candles.push(s.lamps.length - 1); }
}
/** A cable of warm bulbs from a to b; `flags` hangs bunting between them. */
export function string(s, a, b, { sag = 0.5, gap = 0.55, flags = false, bulbs = true, light = 0 } = {}) {
  const k = s.k, L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(6, Math.round(L / 0.9)), at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  k.mat(PAINT, 0x17191b, { rough: 0.9, snow: false }); for (let i = 0; i < n; i++) k.tube(at(i / n), at((i + 1) / n), 0.009, 0.009, 3, false);
  const m = Math.max(2, Math.round(L / gap)), dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L;
  for (let i = 0; i < m; i++) { const [x, y, z] = at((i + 0.5) / m); if (bulbs) { k.mat(PAINT, 0x17191b, { snow: false }).tube([x, y, z], [x, y - 0.045, z], 0.014, 0.018, 5, false); ball(k.mat(BULBS, CREAM, { snow: false }), x, y - 0.075, z, 0.024, 0.033, 0.024, 0, 1, 7, 5); s.glow(HALO, x, y - 0.075, z, 0.24, 0.85); }
    if (flags) { const q = at(i / m), hx = dx * 0.13, hz = dz * 0.13, tone = FLAGS[i % 4]; for (const e of [1, -1]) { k.mat(CLOTH, tone, { rough: 1, snow: true }); const c = k._vert(q[0] - hx * e, q[1], q[2] - hz * e, dz * -e, 0, dx * e); k._vert(q[0] + hx * e, q[1], q[2] + hz * e, dz * -e, 0, dx * e); k.mat(CLOTH, tone, { rough: 1, snow: false }); k._vert(q[0], q[1] - 0.34, q[2], dz * -e, 0, dx * e); k.i.push(c, c + 2, c + 1); } } }
  if (light) for (let i = 0; i < light; i++) s.lamp(...at((i + 0.5) / light), 0.5 * L / light / gap * 0.105);
}

/** One ski standing on its tail. */
export function ski(s, x, y, z, yaw, lean, tone, tip = CREAM, len = 1.75) { s.sub(x, y, z, yaw, () => { const k = s.k, b = Math.sin(lean), c = Math.cos(lean), p = (h, o = 0) => [0, h * c, -h * b + o]; k.mat(PAINT, tone, { rough: 0.35 }).beam(p(0), p(len * 0.66), 0.075, 0.016); k.mat(PAINT, tip, { rough: 0.35 }).beam(p(len * 0.66), p(len * 0.88), 0.08, 0.016).beam(p(len * 0.88), p(len * 0.96, 0.035), 0.075, 0.014).beam(p(len * 0.96, 0.035), p(len, 0.1), 0.045, 0.012); k.mat(STEEL, IRON, { rough: 0.5, snow: false }).beam(p(len * 0.4, 0.04), p(len * 0.5, 0.04), 0.06, 0.06).beam(p(len * 0.53, 0.03), p(len * 0.58, 0.03), 0.06, 0.05); }); }
export function board(s, x, y, z, yaw, lean, tone, band = CREAM, len = 1.52) { s.sub(x, y, z, yaw, () => { const k = s.k, b = Math.sin(lean), c = Math.cos(lean), W = (v) => 0.142 * Math.sqrt(Math.max(0, 1 - Math.max(0, (Math.abs(v * 2 - 1) - 0.76) / 0.24) ** 2.4)); for (const e of [1, -1]) for (const [v0, v1, col] of [[0, 0.3, tone], [0.3, 0.42, band], [0.42, 0.7, tone], [0.7, 0.74, band], [0.74, 1, tone]]) { k.mat(PAINT, col, { rough: 0.3, snow: false }); surf(k, 2, v0 === 0 || v1 === 1 ? 8 : 2, (u, v) => { const t = v0 + (v1 - v0) * v, h = t * len, bend = 0.09 * Math.max(0, (Math.abs(t * 2 - 1) - 0.8) / 0.2) ** 2; return [(u * 2 - 1) * W(t) * e, h * c, -h * b + e * 0.008 + bend]; }); } }); }
export function skis(s, x, y, z, yaw, lean, tone, tip) { ski(s, x, y, z, yaw, lean, tone, tip); ski(s, x + 0.1 * Math.cos(yaw), y, z - 0.1 * Math.sin(yaw), yaw + 0.06, lean + 0.03, tone, tip); }
/** Long rail with pairs of skis leaning on it. */
export function rack(s, x, z, L, sets, y = 0) { const k = s.k; k.mat(TIMBER, DARK, { rough: 0.8 }); for (const e of [-1, 1]) { k.beam([x + e * L / 2, y, z + 0.3], [x + e * L / 2, y + 1.15, z], 0.07); k.beam([x + e * L / 2, y, z - 0.3], [x + e * L / 2, y + 1.15, z], 0.07); } k.beam([x - L / 2 - 0.1, y + 1.15, z], [x + L / 2 + 0.1, y + 1.15, z], 0.08); sets.forEach(([tone, tip], i) => { const X = x - L / 2 + (i + 0.6) * L / (sets.length + 0.2); tip === null ? board(s, X, y + 0.02, z + 0.42, 0, 0.32, tone) : skis(s, X, y, z + 0.42, 0.05 * Math.sin(i * 4), 0.3, tone, tip); }); s.solid(x, z, L + 0.2, 0.7, y, y + 1.15); }

export function firewood(s, x, z, w, h, y = 0) {
  const k = s.k, R = 0.075; k.mat(PAINT, 0x0d0907, { rough: 1, snow: false }).box(x, y + h / 2, z - 0.04, w - 0.02, h - 0.02, 0.3); let row = 0; for (let Y = R; Y < h; Y += R * 1.72, row++) for (let X = -w / 2 + R + (row & 1 ? R : 0); X < w / 2 - R * 0.6; X += R * 2.03) { const q = hash(X * 9, Y * 7), r = R * (0.84 + 0.2 * q); k.mat(TIMBER, new THREE.Color(q > 0.75 ? 0xb08a5c : 0x9a7248).multiplyScalar(0.8 + 0.35 * hash(Y, X)), { rough: 1, snow: false }).tube([x + X, y + Y, z - 0.16], [x + X, y + Y, z + 0.2 + 0.03 * q], r, r, 7); }
  k.mat(TIMBER, DARK, { rough: 0.9, snow: false }); for (const e of [-1, 1]) k.box(x + e * (w / 2 + 0.04), y + h * 0.55, z, 0.07, h * 1.1, 0.46); loaf(k, [x - w / 2, y + h, z], [x + w / 2, y + h, z], 0.46, 0.13, x); s.solid(x, z, w, 0.44, y, y + h);
}
export function fireBowl(s, x, z, y = 0) {
  const k = s.k; k.mat(STEEL, 0x2b211b, { rough: 0.8, snow: false }); for (const e of [1, -1]) surf(k, 22, 6, (u, v) => { const a = u * Math.PI * 2 * e, r = Math.sin(v * 1.45) * 0.52 - (e < 0 ? 0.012 : 0); return [x + Math.sin(a) * r, y + 0.26 + (1 - Math.cos(v * 1.45)) * 0.34, z + Math.cos(a) * r]; }); k.tube([x, y + 0.545, z], [x, y + 0.578, z], 0.535, 0.535, 26, false); for (let i = 0; i < 3; i++) { const a = i * 2.094; k.beam([x + Math.sin(a) * 0.42, y, z + Math.cos(a) * 0.42], [x + Math.sin(a) * 0.32, y + 0.4, z + Math.cos(a) * 0.32], 0.04); }
  ball(k.mat(EMBER, 0x2a2422, { rough: 1, snow: false }), x, y + 0.42, z, 0.46, 0.14, 0.46, 0.5, 1, 18, 5); for (let i = 0; i < 30; i++) { const a = i * 2.4, r = 0.4 * Math.sqrt((i + 0.5) / 30), h = 0.42 + 0.14 * Math.sqrt(1 - (r / 0.46) ** 2); ball(k, x + Math.sin(a) * r, y + h, z + Math.cos(a) * r, 0.035 + 0.02 * hash(i), 0.028, 0.03 + 0.02 * hash(i, 2), 0.2, 1, 5, 3); }
  for (let i = 0; i < 6; i++) { const a = i * 1.047 + 0.3 + 0.2 * hash(i), out = [x + Math.sin(a) * 0.38, y + 0.5, z + Math.cos(a) * 0.38], top = [x - Math.sin(a) * 0.05, y + 0.7 + 0.08 * hash(i, 4), z - Math.cos(a) * 0.05], mid = out.map((q, j) => q + (top[j] - q) * 0.45); k.mat(TIMBER, 0x54321c, { rough: 1, snow: false }).tube(out, mid, 0.05, 0.047, 8); k.mat(EMBER, 0x15100d, { rough: 1, snow: false }).tube(mid, top, 0.047, 0.03, 8); }
  for (let i = 0; i < 9; i++) { const a = i * 0.8, r = i ? 0.1 + 0.09 * (i % 2) : 0; s.glow(FLAME, x + Math.sin(a) * r, y + 0.45, z + Math.cos(a) * r, i ? 0.2 + 0.16 * hash(i) : 0.5, 1.9); } for (let i = 0; i < 26; i++) s.glow(SPARK, x + 0.2 * (hash(i, 5) - 0.5), y + 0.75, z + 0.2 * (hash(i, 6) - 0.5), 0.0055 + 0.004 * hash(i, 3), 1, 1.2 + hash(i) * 2.2); for (let i = 0; i < 4; i++) s.glow(STEAM, x, y + 1.05, z, 0.36, 0.10, 3.2);
  s.glow(HALO, x, y + 0.65, z, 1.7, 0.32); s.lamp(x, y + 0.95, z, -2.4); s.mark(UNDER, x, y, z, 0.8, 0.8, 0.5); s.solid(x, z, 0.9, 0.9, y, y + 0.58);
}
/** Fir branches and little lights along an edge. */
export function garland(s, a, b, sag = 0.12) { const L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(3, Math.round(L / 0.16)); for (let i = 0; i <= n; i++) { const t = i / n, x = a[0] + (b[0] - a[0]) * t, y = a[1] + (b[1] - a[1]) * t - sag * Math.abs(Math.sin(t * Math.PI * Math.max(1, Math.round(L / 1.4)))), z = a[2] + (b[2] - a[2]) * t; s.k.mat(FIR, i % 3 ? 0x3a5b38 : 0x2c4a31, { rough: 1, snow: false }); for (let q = 0; q < 3; q++) { const an = i * 2.4 + q * 2.1; s.k.tube([x, y, z], [x + Math.cos(an) * 0.12, y + Math.sin(an) * 0.075 - 0.02, z + 0.05 + 0.05 * Math.sin(i + q)], 0.035, 0.004, 4, false); } if (i % 3 === 1) { s.k.mat(BULBS, CREAM, { snow: false }).box(x, y - 0.01, z + 0.09, 0.022, 0.022, 0.022); s.glow(HALO, x, y - 0.01, z + 0.1, 0.15, 0.7); } } }

const helmet = (s, x, y, z, tone, yaw = 0) => s.sub(x, y, z, yaw, () => { ball(s.k.mat(PAINT, tone, { rough: 0.35, snow: false }), 0, 0.1, 0, 0.115, 0.13, 0.14, 0.32, 1, 14, 7); surf(s.k.mat(PAINT, 0x15181b, { rough: 0.15, snow: false }), 8, 3, (u, v) => { const a = (u - 0.5) * 2.1; return [Math.sin(a) * 0.124, 0.05 + v * 0.085, Math.cos(a) * 0.15]; }); });
/** A jacket on a wooden stand. */
const jacket = (s, x, y, z, main, second, yaw = 0) => s.sub(x, y, z, yaw, () => { const k = s.k; k.mat(TIMBER, DARK, { snow: false }).tube([0, 0, 0], [0, 0.75, 0], 0.025, 0.025, 6).tube([0, 0, 0], [0, 0.03, 0], 0.17, 0.15, 12); const R = (v) => (v < 0.72 ? 0.2 + 0.02 * Math.sin(v * 9) : 0.2 * Math.sqrt(Math.max(0.06, 1 - ((v - 0.72) / 0.3) ** 2))); for (const [v0, v1, col] of [[0, 0.62, main], [0.62, 0.9, second], [0.9, 1, main]]) { k.mat(PAINT, col, { rough: 0.85, snow: false }); surf(k, 16, 5, (u, v) => { const t = v0 + (v1 - v0) * v, a = u * Math.PI * 2, r = R(t) * (1 + 0.03 * Math.sin(t * 40)); return [Math.sin(a) * r * 1.15, 0.6 + t * 0.72, Math.cos(a) * r * 0.72]; }); }
  for (const e of [1, -1]) { k.mat(PAINT, main, { rough: 0.85, snow: false }).tube([e * 0.2, 1.17, 0], [e * 0.29, 0.92, 0.03], 0.075, 0.066, 8).tube([e * 0.29, 0.92, 0.03], [e * 0.27, 0.68, 0.1], 0.066, 0.05, 8); } });
export const SHOP_SKIS = [[0xc8a12a, 0x1c232d], [0x2f6f8f, 0xe4dccb], [0xb8281c, 0xe4dccb], [0x2f5d46, 0xd8a024], [0xe4dccb, 0xb8281c], [0x5a3a63, 0xe08a4a]];

/** A lit opening in a wall: posts, bars, sill and a glowing room behind, `deep` metres deep. */
export function opening(s, x, y, w, h, z, deep, { cols = 3, rows = 2, tone = LARCH, back = 0xffb765, frame = true } = {}) {
  const k = s.k; k.mat(PANE, back, { snow: false }).quad([x - w / 2, y, z - deep], [x + w / 2, y, z - deep], [x + w / 2, y + h, z - deep], [x - w / 2, y + h, z - deep]); k.mat(TIMBER, 0xa87848, { rough: 0.9, snow: false }); // back wall, then the reveal
  k.quad([x - w / 2, y, z], [x + w / 2, y, z], [x + w / 2, y, z - deep], [x - w / 2, y, z - deep]).quad([x - w / 2, y + h, z - deep], [x + w / 2, y + h, z - deep], [x + w / 2, y + h, z], [x - w / 2, y + h, z]).quad([x - w / 2, y, z], [x - w / 2, y, z - deep], [x - w / 2, y + h, z - deep], [x - w / 2, y + h, z]).quad([x + w / 2, y, z - deep], [x + w / 2, y, z], [x + w / 2, y + h, z], [x + w / 2, y + h, z - deep]);
  if (!frame) return; k.mat(TIMBER, tone, { rough: 0.7, snow: false }); for (const e of [-1, 1]) { k.box(x + e * (w / 2 + 0.03), y + h / 2, z + 0.02, 0.1, h + 0.16, 0.1); k.box(x, y + h / 2 + e * (h / 2 + 0.03), z + 0.02, w + 0.16, 0.1, 0.1); } for (let i = 1; i < cols; i++) k.box(x - w / 2 + i * w / cols, y + h / 2, z, 0.035, h, 0.035); for (let i = 1; i < rows; i++) k.box(x, y + i * h / rows, z, w, 0.035, 0.035);
  k.mat(TIMBER, tone, { rough: 0.7 }).box(x, y - 0.05, z + 0.09, w + 0.26, 0.05, 0.22);
}
/** Boards round a set of holes [x, y, w, h] in a wall from x0 to x1 and y0 to y1. */
export function boarding(s, x0, x1, y0, y1, z, holes, tone) {
  const k = s.k, xs = [x0, ...holes.flatMap(([x, , w]) => [x - w / 2, x + w / 2]), x1], put = (a, b, lo, hi) => { if (hi - lo < 0.02) return; const n = Math.max(1, Math.round((b - a) / 0.175)), w = (b - a) / n; for (let i = 0; i < n; i++) k.mat(TIMBER, new THREE.Color(tone).multiplyScalar(0.8 + 0.42 * hash(i * 3 + a, lo)), { rough: 0.8, snow: false }).box(a + (i + 0.5) * w, (lo + hi) / 2, z - 0.03 + 0.004 * (i & 1), w - 0.004, hi - lo, 0.06); };
  for (let i = 0; i + 1 < xs.length; i++) { if (xs[i + 1] - xs[i] < 0.01) continue; const hole = i % 2 ? holes[(i - 1) / 2] : null; if (!hole) put(xs[i], xs[i + 1], y0, y1); else { put(xs[i], xs[i + 1], y0, hole[1]); put(xs[i], xs[i + 1], hole[1] + hole[3], y1); } }
}
/** Snow-covered lean-to roof. */
export function leanTo(s, x, w, y, z0, z1, drop = 0.22) { const k = s.k; k.mat(TIMBER, DARK, { rough: 0.9, snow: false }).quad([x - w / 2, y, z0], [x + w / 2, y, z0], [x + w / 2, y - drop, z1], [x - w / 2, y - drop, z1]); k.box(x, y - drop + 0.02, z1, w, 0.14, 0.05); for (let i = 0; i <= Math.round(w / 0.8); i++) k.beam([x - w / 2 + 0.05 + i * (w - 0.1) / Math.round(w / 0.8), y - 0.06, z0], [x - w / 2 + 0.05 + i * (w - 0.1) / Math.round(w / 0.8), y - drop - 0.03, z1 + 0.06], 0.07, 0.1);
  k.mat(POWDER, SNOW, { rough: 1, snow: false }); surf(k, Math.ceil(w * 2), 8, (u, v) => { const e = Math.min(1, Math.min(u, 1 - u) * w / 0.12) ** 0.5, t = 1 - v, f = t > 0.94 ? (1 - t) / 0.06 : 1, thick = (0.2 + 0.05 * Math.sin(u * w * 1.7) + 0.03 * Math.sin(u * w * 4.1 + v * 3)) * e * Math.sqrt(Math.max(0, f)); return [x + (u - 0.5) * (w + 0.06), y + 0.01 - drop * t + thick, z0 + (z1 + 0.09 + 0.03 * Math.sin(u * w * 3) - z0) * t]; }); surf(k, Math.ceil(w), 1, (u, v) => [x + (u - 0.5) * (w + 0.06), y - drop + 0.012 * v, z1 + 0.06 + 0.03 * v]); }

/** Shopfront built out from a house wall: display windows either side of a glazed door. `half` leaves out the right-hand window. */
export function shopfront(s, { y = 0, half = false } = {}) {
  const k = s.k, z = 1.25, H = 2.92, door = half ? 1.35 : 0, W1 = 2.5, x0 = half ? -2.6 : -3.75, x1 = half ? 2.35 : 3.75, wins = half ? [[-1.0, y + 0.5, W1 + 0.2, 1.75]] : [[-2.25, y + 0.5, W1, 1.75], [2.25, y + 0.5, W1, 1.75]], holes = half ? [wins[0], [door, y, 1.0, 2.2]] : [wins[0], [door, y, 1.0, 2.2], wins[1]];
  k.mat(STONE, 0x8d8a84, { rough: 1, snow: false }).box((x0 + x1) / 2, y - 0.3, z / 2, x1 - x0 + 0.06, 1.0, z + 0.02); boarding(s, x0, x1, y + 0.2, y + H, z, holes.map((h) => (h[1] < y + 0.2 ? [h[0], y + 0.2, h[2], h[3] - 0.2] : h)), GREEN); for (const [x, e] of [[x0, -1], [x1, 1]]) { k.mat(SLATS, GREEN, { rough: 0.9, snow: false }).box(x - e * 0.03, y + H / 2, z / 2, 0.06, H, z); } s.solid((x0 + x1) / 2, z / 2, x1 - x0, z, y - 0.4, y + H);
  for (const [x, wy, w, h] of wins) { opening(s, x, wy, w, h, z, 0.95, { cols: 3, rows: 1, tone: CREAM }); for (let i = 0; i < 4; i++) { const X = x - w / 2 + (i + 0.5) * w / 4; k.mat(BULBS, CREAM, { snow: false }).tube([X, wy + h - 0.01, z - 0.25], [X, wy + h - 0.05, z - 0.25], 0.03, 0.02, 6); s.glow(HALO, X, wy + h - 0.06, z - 0.22, 0.2, 0.9); } s.lamp(x, wy + h - 0.15, z - 0.35, 0.75); garland(s, [x - w / 2, wy + h + 0.12, z + 0.08], [x + w / 2, wy + h + 0.12, z + 0.08], 0.09); loaf(k, [x - w / 2, wy - 0.025, z + 0.12], [x + w / 2, wy - 0.025, z + 0.12], 0.15, 0.05, x); }
  { const [x, wy] = wins[0]; SHOP_SKIS.slice(0, 4).forEach(([a, b], i) => skis(s, x - 1.05 + i * 0.36, wy, z - 0.62, 0.1 * Math.sin(i * 3), 0.12, a, b)); jacket(s, x + 0.72, wy, z - 0.5, 0xb8281c, 0x1c232d, 0.25); helmet(s, x + 0.2, wy + 0.0, z - 0.3, OCHRE, -0.3); }
  if (!half) { const [x, wy] = wins[1]; board(s, x + 0.95, wy, z - 0.66, 0, 0.1, 0x2f6f8f, OCHRE); board(s, x + 0.58, wy, z - 0.62, 0.05, 0.12, 0xb8281c, CREAM); jacket(s, x - 0.02, wy, z - 0.52, 0x2f5d46, 0xd8a024, -0.2); k.mat(TIMBER, LARCH, { snow: false }).box(x - 0.82, wy + 0.72, z - 0.6, 0.72, 0.03, 0.3).box(x - 0.82, wy + 1.15, z - 0.6, 0.72, 0.03, 0.3); helmet(s, x - 1.0, wy + 0.735, z - 0.56, CREAM, 0.2); helmet(s, x - 0.66, wy + 0.735, z - 0.56, 0x1c232d, -0.2); helmet(s, x - 0.82, wy + 1.165, z - 0.56, 0x2f6f8f); ball(k.mat(PAINT, 0x7c1f2b, { rough: 0.6, snow: false }), x - 0.95, wy + 0.13, z - 0.45, 0.08, 0.13, 0.15); ball(k.mat(PAINT, 0x24425a, { rough: 0.6, snow: false }), x - 0.7, wy + 0.13, z - 0.45, 0.08, 0.13, 0.15); }
  // the door: a glazed leaf in a cream frame, one step up
  opening(s, door, y + 0.95, 0.78, 1.12, z - 0.06, 0.5, { cols: 2, rows: 3, tone: CREAM, back: 0xffa850 }); k.mat(TIMBER, CREAM, { rough: 0.6, snow: false }).box(door, y + 0.5, z - 0.05, 0.94, 0.82, 0.05); k.mat(TIMBER, 0xcabf9f, { rough: 0.6, snow: false }).box(door, y + 0.5, z - 0.02, 0.66, 0.5, 0.02); k.mat(STEEL, 0xc8a24a, { rough: 0.3, snow: false }).box(door - 0.38, y + 1.0, z + 0.02, 0.03, 0.16, 0.05); k.mat(STONE, 0x9a978f, { rough: 1, snow: false }).box(door, y + 0.02, z + 0.3, 1.3, 0.16, 0.6);
  leanTo(s, (x0 + x1) / 2, x1 - x0 + 0.5, y + H + 0.2, 0, z + 0.36, 0.17); k.mat(TIMBER, DARK, { rough: 0.8, snow: false }).box((x0 + x1) / 2, y + 2.5, z + 0.05, x1 - x0, 0.52, 0.08); s.sign('front_kante_kurve', (x0 + x1) / 2, y + 2.5, z + 0.095, half ? 2.75 : 3.0, 0, { snow: false }); // name board, with a lamp to either side
  for (const e of [-1, 1]) { const X = (x0 + x1) / 2 + e * (half ? 1.95 : 2.4); lantern(s, X, y + 2.18, z + 0.24, 0.5, 1.25); k.mat(STEEL, IRON, { snow: false }).beam([X, y + 2.62, z + 0.02], [X, y + 2.62, z + 0.26], 0.025); }
  s.sign('open', door, y + 1.62, z + 0.0, 0.42, 0, { snow: false }); return { door, z, x0, x1 };
}

/** Wooden hut with a counter and a pot of something hot. Front is +z. */
export function hut(s) {
  const k = s.k, W = 2.7, D = 1.9; boarding(s, -W / 2, W / 2, 0, 1.0, D / 2 + 0.03, [], 0x7a4b28); boarding(s, -W / 2, W / 2, 0, 2.4, -D / 2 + 0.03, [], 0x7a4b28); for (const e of [-1, 1]) s.sub(e * W / 2 - 0.03, 0, 0, Math.PI / 2, () => boarding(s, -D / 2, D / 2, 0, 2.4, 0.03, [], 0x7a4b28)); k.mat(PANE, 0xffb060, { snow: false }).quad([-W / 2 + 0.05, 1.0, -D / 2 + 0.05], [W / 2 - 0.05, 1.0, -D / 2 + 0.05], [W / 2 - 0.05, 2.35, -D / 2 + 0.05], [-W / 2 + 0.05, 2.35, -D / 2 + 0.05]);
  k.mat(TIMBER, DARK, { rough: 0.8, snow: false }); for (const e of [-1, 1]) for (const f of [-1, 1]) k.box(e * W / 2, 1.2, f * D / 2, 0.12, 2.5, 0.12); k.mat(TIMBER, LARCH, { rough: 0.6, snow: false }).box(0, 1.03, D / 2 + 0.1, W + 0.2, 0.06, 0.55).box(0, 1.55, -D / 2 + 0.2, W - 0.2, 0.03, 0.25).box(0, 1.95, -D / 2 + 0.2, W - 0.2, 0.03, 0.25); for (let i = 0; i < 14; i++) mugOn(k, -1.1 + i * 0.17, i % 2 ? 1.565 : 1.965, -D / 2 + 0.2, [RED, CREAM, GREEN, OCHRE][i % 4]);
  // gable roof with a thick coat of snow, eaves over the counter
  const e = 1.65, r = 3.25; for (const q of [1, -1]) { const g = (u, v) => [(u - 0.5) * (W + 0.7), 0, 0]; k.mat(TIMBER, DARK, { rough: 0.9, snow: false }); const a = [-(W + 0.7) / 2 * q, 2.32, e * q], b = [(W + 0.7) / 2 * q, 2.32, e * q], c = [(W + 0.7) / 2 * q, r, 0], d = [-(W + 0.7) / 2 * q, r, 0]; k.quad(a, b, c, d); k.quad(d, c, b, a); k.mat(POWDER, SNOW, { rough: 1, snow: false }); surf(k, 10, 7, (u, v) => { const t = 1 - v, th = (0.24 + 0.05 * Math.sin(u * 7 + q)) * Math.min(1, Math.min(u, 1 - u) * 26) ** 0.5 * Math.min(1, v * 14 + 0.02) ** 0.5; return [g(u)[0] * q, 2.33 + (r - 2.32) * (1 - t) + th, (e + 0.05) * q * t]; }); }
  for (const f of [1, -1]) { k.mat(SLATS, 0x7a4b28, { rough: 0.9, snow: false }); const X = f * W / 2, a = [X, 2.4, D / 2 * f], b = [X, 2.4, -D / 2 * f], c = [X, r - 0.06, 0]; k.quad(a, b, c, c); k.quad(c, c, b, a); }
  const awn = 9; for (let i = 0; i < awn; i++) { k.mat(PAINT, i % 2 ? CREAM : RED, { rough: 0.9, snow: false }); const a = -W / 2 - 0.1 + i * (W + 0.2) / awn, b = a + (W + 0.2) / awn; k.quad([a, 1.98, D / 2 + 0.95], [b, 1.98, D / 2 + 0.95], [b, 2.4, D / 2], [a, 2.4, D / 2]).quad([a, 2.4, D / 2], [b, 2.4, D / 2], [b, 1.98, D / 2 + 0.95], [a, 1.98, D / 2 + 0.95]).quad([a, 1.83, D / 2 + 0.96], [b, 1.83, D / 2 + 0.96], [b, 1.98, D / 2 + 0.95], [a, 1.98, D / 2 + 0.95]); }
  k.mat(STEEL, 0xb87333, { rough: 0.3, snow: false }).tube([-0.75, 1.06, D / 2 + 0.05], [-0.75, 1.36, D / 2 + 0.05], 0.19, 0.21, 16, false).tube([-0.75, 1.32, D / 2 + 0.05], [-0.75, 1.33, D / 2 + 0.05], 0.2, 0.2, 16); for (let i = 0; i < 5; i++) s.glow(STEAM, -0.75, 1.38, D / 2 + 0.05, 0.24, 0.34, 1.3);
  mug(s, 0.25, 1.06, D / 2 + 0.2, CREAM); mug(s, 0.42, 1.06, D / 2 + 0.12, RED); mug(s, 0.8, 1.06, D / 2 + 0.22, GREEN); lantern(s, 1.1, 1.06, D / 2 + 0.1); s.sign('punch_sign', 0, 2.62, D / 2 + 0.825, 1.5); k.mat(TIMBER, DARK, { snow: false }).box(0, 2.62, D / 2 + 0.79, 1.58, 0.44, 0.05);
  string(s, [-W / 2 - 0.1, 1.86, D / 2 + 1.0], [W / 2 + 0.1, 1.86, D / 2 + 1.0], { sag: 0.06, gap: 0.3 }); s.lamp(0, 1.85, D / 2 + 0.35, 1.15); s.solid(0, 0.1, W, D + 0.4, -0.3, 2.4);
}
const mugOn = (k, x, y, z, tone) => k.mat(PAINT, tone, { rough: 0.4, snow: false }).tube([x, y, z], [x, y + 0.1, z], 0.04, 0.045, 7);

/** Wooden post with a lantern on an arm, as on the terrace corners and along the lane. */
export function lampPost(s, x, z, y0, h, power, yaw = 0) { s.sub(x, y0, z, yaw, () => { const k = s.k; k.mat(TIMBER, DARK, { rough: 0.85 }).box(0, h / 2 - 0.3, 0, 0.13, h + 0.6, 0.13); k.mat(STEEL, IRON, { snow: false }).beam([0, h - 0.12, 0], [0, h - 0.12, 0.42], 0.03).beam([0, h - 0.45, 0.05], [0, h - 0.14, 0.32], 0.022); ball(k.mat(POWDER, SNOW, { rough: 1, snow: false }), 0, h, 0, 0.09, 0.09, 0.09, 0.5, 1, 8, 3); lantern(s, 0, h - 0.52, 0.38, power, 1.35); }); }

// ---- what lies about on the tables
/** A wooden board with bread, cheese, dried meat and gherkins. */
export function platter(s, x, y, z, yaw = 0) {
  s.mark(SHADOW, x, y, z, 0.25, 0.18, 0.5); s.sub(x, y, z, yaw, () => {
    const k = s.k; k.mat(TIMBER, 0xb98a52, { rough: 0.6, snow: false }).box(0, 0.011, 0, 0.36, 0.022, 0.21).box(0.21, 0.011, 0, 0.07, 0.02, 0.05); const top = 0.022;
    for (let i = 0; i < 4; i++) s.sub(-0.12 + i * 0.024, top + 0.016 + i * 0.003, -0.045, 0.25, () => { k.mat(PAINT, 0x6b3a18, { rough: 0.8, snow: false }); ball(k, 0, 0.012, 0, 0.011, 0.034, 0.05, 0, 1, 10, 6); k.mat(PAINT, 0xe0bd86, { rough: 1, snow: false }); for (const e of [-1, 1]) surf(k, 9, 2, (u, v) => { const a = u * Math.PI * 2 * e; return [e * (0.0102 + 0.0015 * (1 - v)), 0.012 + Math.cos(a) * 0.03 * v, Math.sin(a) * 0.046 * v]; }); });
    for (const [a, b, t] of [[-0.1, 0.05, 0.2], [-0.055, 0.062, -0.3], [-0.02, 0.045, 0.7]]) s.sub(a, top, b, t, () => { k.mat(PAINT, 0xe8b848, { rough: 0.6, snow: false }); const p = [[-0.03, -0.012], [0.032, 0], [-0.03, 0.014]], h = 0.024; k.quad([p[2][0], 0, p[2][1]], [p[1][0], 0, p[1][1]], [p[1][0], h, p[1][1]], [p[2][0], h, p[2][1]]).quad([p[1][0], 0, p[1][1]], [p[0][0], 0, p[0][1]], [p[0][0], h, p[0][1]], [p[1][0], h, p[1][1]]).quad([p[0][0], h, p[0][1]], [p[2][0], h, p[2][1]], [p[1][0], h, p[1][1]], [p[1][0], h, p[1][1]]); k.mat(PAINT, 0x9a5a20, { rough: 0.8, snow: false }).quad([p[0][0], 0, p[0][1]], [p[2][0], 0, p[2][1]], [p[2][0], h, p[2][1]], [p[0][0], h, p[0][1]]); });
    for (let i = 0; i < 9; i++) { const a = 0.045 + (i % 5) * 0.022, b = -0.055 + Math.floor(i / 5) * 0.045 + 0.008 * (i % 2); k.mat(PAINT, i % 3 ? 0x7c1c1a : 0x93302a, { rough: 0.6, snow: false }); surf(k, 8, 2, (u, v) => { const t = u * Math.PI * 2, r = 0.023 * v; return [a + Math.sin(t) * r, top + 0.004 + 0.002 * i % 0.008 + 0.007 * v * Math.abs(Math.sin(t * 1.5 + i)), b + Math.cos(t) * r]; }); }
    for (let i = 0; i < 4; i++) { const a = 0.06 + i * 0.028, t = i * 0.9; k.mat(PAINT, 0x5a6b1e, { rough: 0.33, snow: false }); s.sub(a, top + 0.009, 0.065 + 0.01 * (i & 1), t, () => ball(k, 0, 0, 0, 0.022, 0.0085, 0.009, 0, 1, 8, 6)); }
    k.mat(STEEL, 0xd0d4d6, { rough: 0.33, snow: false }).box(-0.02, top + 0.004, 0.092, 0.11, 0.0016, 0.016); k.mat(TIMBER, 0x3a1f12, { rough: 0.6, snow: false }).box(0.08, top + 0.008, 0.092, 0.09, 0.014, 0.016);
  });
}
const SUITS = [(k, x, z, y) => k.mat(PAINT, 0xd8a024, { rough: 0.8, snow: false }).tube([x, y, z], [x, y + 0.0003, z], 0.0062, undefined, 9), (k, x, z, y) => { k.mat(PAINT, 0xc02418, { rough: 0.8, snow: false }).tube([x, y, z], [x, y + 0.0003, z], 0.0064, undefined, 6); k.mat(PAINT, 0xe8c030, { rough: 0.8, snow: false }).tube([x, y, z], [x, y + 0.0005, z], 0.0026, undefined, 6); }, (k, x, z, y) => k.mat(PAINT, 0x2f5a38, { rough: 0.8, snow: false }).tube([x, y, z], [x, y + 0.0003, z], 0.0064, undefined, 3), (k, x, z, y) => { k.mat(PAINT, 0x5a7a2c, { rough: 0.8, snow: false }).tube([x, y, z], [x, y + 0.0003, z], 0.0058, undefined, 8); k.mat(PAINT, 0x7a4a1c, { rough: 0.8, snow: false }).tube([x, y, z + 0.003], [x, y + 0.0005, z + 0.003], 0.003, undefined, 6); }];
/** One Jass card, face up with its pips or face down. */
function card(s, x, y, z, yaw, suit, pips) {
  s.sub(x, y, z, yaw, () => { const k = s.k; k.mat(PAINT, 0xf2ead6, { rough: 0.6, snow: false }).box(0, 0.0004, 0, 0.057, 0.0008, 0.088); if (suit < 0) { k.mat(PAINT, 0x8a2a22, { rough: 0.6, snow: false }).box(0, 0.0007, 0, 0.049, 0.0008, 0.08); k.mat(PAINT, 0xf2ead6, { rough: 0.6, snow: false }); for (let i = -3; i <= 3; i++) k.box(0, 0.001, i * 0.0105, 0.044, 0.0005, 0.0012); for (let i = -2; i <= 2; i++) k.box(i * 0.009, 0.001, 0, 0.0012, 0.0005, 0.074); return; }
    for (let i = 0; i < pips; i++) { const col = pips < 4 ? 0 : (i & 1 ? 1 : -1), row = pips < 4 ? i - (pips - 1) / 2 : Math.floor(i / 2) - (Math.ceil(pips / 2) - 1) / 2; SUITS[suit](k, col * 0.013, row * (pips < 4 ? 0.025 : 0.0175), 0.0009); } });
}
/** A round of Jass left on the table: the trick in the middle, two hands face down, the pack, and the score on a slate. */
export function jass(s, x, y, z, yaw = 0) {
  s.sub(x, y, z, yaw, () => {
    [[0, 0.03, 0.1, 0, 6], [0.045, -0.01, 1.4, 1, 8], [-0.045, 0.0, -1.2, 2, 3], [0.0, -0.045, 2.9, 3, 5]].forEach(([a, b, t, u, n], i) => card(s, a, 0.001 + i * 0.0011, b, t, u, n)); for (let i = 0; i < 4; i++) card(s, -0.2 + i * 0.012, 0.001 + i * 0.0011, 0.06 - i * 0.004, 0.5 - i * 0.16, -1); for (let i = 0; i < 3; i++) card(s, 0.17 + i * 0.012, 0.001 + i * 0.0011, -0.02, 0.2 - i * 0.18, -1); for (let i = 0; i < 9; i++) card(s, 0.2 + 0.001 * (i % 3), 0.001 + i * 0.0011, 0.12, 0.05 * Math.sin(i * 3), -1);
    s.mark(SHADOW, 0, 0, 0, 0.11, 0.11, 0.35); s.sub(-0.06, 0, 0.17, 0.12, () => { const k = s.k; s.mark(SHADOW, 0, 0, 0, 0.17, 0.12, 0.45); k.mat(SLATE, 0x23282a, { snow: false }).box(0, 0.005, 0, 0.23, 0.008, 0.15); k.mat(TIMBER, 0xa87848, { rough: 0.6, snow: false }).box(0, 0.007, 0.08, 0.262, 0.014, 0.016).box(0, 0.007, -0.08, 0.262, 0.014, 0.016).box(0.123, 0.007, 0, 0.016, 0.014, 0.146).box(-0.123, 0.007, 0, 0.016, 0.014, 0.146);
      k.mat(PAINT, 0xd8dcd8, { rough: 1, snow: false }); const line = (a, b, c, d, w = 0.0016) => k.beam([a, 0.0093, b], [c, 0.0093, d], w, 0.0008); line(-0.09, -0.052, 0.09, -0.052); line(0.09, -0.052, -0.09, 0.052); line(-0.09, 0.052, 0.09, 0.052); for (let i = 0; i < 4; i++) line(-0.07 + i * 0.008, -0.062, -0.07 + i * 0.008, -0.042, 0.0013); line(-0.077, -0.045, -0.039, -0.059, 0.0013); for (let i = 0; i < 3; i++) line(0.02 + i * 0.008, 0.042, 0.02 + i * 0.008, 0.062, 0.0013); k.tube([0.04, 0.013, 0.02], [0.07, 0.013, 0.03], 0.004, 0.004, 6); });
  });
}
/** The menu lying on the table, a corner of it lifted by the last person who read it. */
export const menu = (s, x, y, z, yaw) => s.sign('bar_menu', x, y + 0.004, z, 0.16, yaw + Math.PI, { pitch: Math.PI / 2, snow: false }).mark(SHADOW, x, y, z, 0.12, 0.16, 0.35, yaw);
/** The Hackbrett on its stand: a wide flat box with strings, played with two light hammers. */
export function hackbrett(s, x, z, y = 0, yaw = 0) {
  s.mark(UNDER, x, y, z, 0.6, 0.4, 0.5); s.sub(x, y, z, yaw, () => { const k = s.k, h = 0.86; k.mat(TIMBER, DARK, { rough: 0.6, snow: false }); for (const e of [-1, 1]) k.beam([e * 0.36, 0, 0.18], [e * 0.3, h, -0.12], 0.035).beam([e * 0.36, 0, -0.18], [e * 0.3, h, 0.12], 0.035); const at = (a, v, up = 0) => [a * (0.56 - 0.16 * v), h + 0.05 + up, -0.2 + 0.42 * v], q = (a, b, c, d) => k.quad(a, b, c, d);
    k.mat(TIMBER, 0x9a4e20, { rough: 0.33, snow: false }); q(at(-1, 1, 0.05), at(1, 1, 0.05), at(1, 0, 0.05), at(-1, 0, 0.05)); q(at(-1, 1, -0.05), at(1, 1, -0.05), at(1, 1, 0.05), at(-1, 1, 0.05)); q(at(1, 0, -0.05), at(-1, 0, -0.05), at(-1, 0, 0.05), at(1, 0, 0.05)); q(at(1, 1, -0.05), at(1, 0, -0.05), at(1, 0, 0.05), at(1, 1, 0.05)); q(at(-1, 0, -0.05), at(-1, 1, -0.05), at(-1, 1, 0.05), at(-1, 0, 0.05));
    k.mat(STEEL, 0xd8c48a, { rough: 0.33, snow: false }); for (let i = 0; i < 17; i++) { const v = 0.06 + i * 0.055, a = at(-0.93, v, 0.066), b = at(0.93, v, 0.066); k.beam(a, b, 0.0022); } k.mat(TIMBER, 0xe0c08a, { rough: 0.6, snow: false }); for (const e of [-0.34, 0.3]) k.beam(at(e, 0.04, 0.058), at(e, 0.96, 0.058), 0.012, 0.018); for (const e of [-0.6, 0.62]) k.mat(PAINT, 0x1a0f08, { snow: false }).tube(at(e, 0.5, 0.0505), at(e, 0.5, 0.052), 0.045, undefined, 14); });
}
/** A three-legged stool. */
export function stool(s, x, z, y = 0) { const k = s.k; k.mat(TIMBER, LARCH, { rough: 0.6, snow: false }).tube([x, y + 0.42, z], [x, y + 0.46, z], 0.18, 0.19, 14); k.mat(TIMBER, DARK, { rough: 0.8, snow: false }); for (let i = 0; i < 3; i++) { const a = i * 2.094 + 0.4; k.beam([x + Math.sin(a) * 0.2, y, z + Math.cos(a) * 0.2], [x + Math.sin(a) * 0.1, y + 0.43, z + Math.cos(a) * 0.1], 0.035); } s.mark(UNDER, x, y, z, 0.35, 0.35, 0.5); }

/** The snug behind its window: panelled, with a lamp over the table, pictures on the wall and gathered curtains. */
export function snug(s, x, y, w, h, z, floor) {
  const k = s.k, x0 = x - w / 2 - 0.12, x1 = x + w / 2 + 0.12, zb = 0.1, top = y + h + 0.06; boarding(s, x0, x1, floor, top, zb + 0.05, [], 0xb98450); k.mat(TIMBER, 0x9a6a3c, { rough: 0.8, snow: false }).box(x, floor - 0.02, (zb + z) / 2, x1 - x0, 0.04, z - zb).box(x, top + 0.02, (zb + z) / 2, x1 - x0, 0.04, z - zb).box(x0 - 0.02, (floor + top) / 2, (zb + z) / 2, 0.04, top - floor, z - zb).box(x1 + 0.02, (floor + top) / 2, (zb + z) / 2, 0.04, top - floor, z - zb).box(x, floor + 0.95, zb + 0.06, x1 - x0, 0.05, 0.04);
  s.sign('poster_alpabzug', x - 0.62, y + 0.92, zb + 0.06, 0.52, 0, { snow: false }).sign('window_4', x + 0.72, y + 0.86, zb + 0.06, 0.62, 0, { snow: false }); k.mat(PAINT, 0x8a1f18, { rough: 0.6, snow: false }).tube([x, top - 0.36, z - 0.68], [x, top - 0.22, z - 0.68], 0.2, 0.05, 18, false); k.mat(PAINT, 0x14100c, { snow: false }).tube([x, top - 0.22, z - 0.68], [x, top, z - 0.68], 0.006, undefined, 4, false); ball(k.mat(BULBS, CREAM, { snow: false }), x, top - 0.35, z - 0.68, 0.045, 0.05, 0.045, 0, 1, 9, 6); s.glow(HALO, x, top - 0.36, z - 0.66, 0.4, 0.8); s.lamp(x, top - 0.42, z - 0.68, 0.62);
  table(s, x, z - 0.68, 0.74, 0.62, { y: floor }); for (const e of [-1, 1]) { k.mat(TIMBER, LARCH, { rough: 0.6, snow: false }).box(x + e * 0.68, floor + 0.43, z - 0.68, 0.36, 0.05, 1.1).box(x + e * 0.87, floor + 0.75, z - 0.68, 0.035, 0.62, 1.1); for (const [q, tone] of [[0, RED], [1, CREAM], [2, RED], [3, CREAM]]) { k.mat(PAINT, tone, { rough: 1, snow: false }); surf(k, 5, 5, (u, v) => { const a = (q + (e > 0 ? u : u)) * 0.085, d = Math.sin((q + u) * 5.6) * 0.022; return [x + e * (w / 2 - 0.02) - (e > 0 ? 0.34 - a : -a) * (0.75 + 0.25 * v + 0.1 * Math.sin(v * 3.1)), y + v * h, z - 0.1 + d]; }); } }
  k.mat(TIMBER, LARCH, { rough: 0.6 }); for (const e of [-1, 1]) { k.box(x + e * (w / 2 + 0.03), y + h / 2, z + 0.02, 0.1, h + 0.16, 0.1); k.box(x, y + h / 2 + e * (h / 2 + 0.03), z + 0.02, w + 0.16, 0.1, 0.1); } for (const i of [-1, 1]) k.box(x + i * w / 6, y + h / 2, z, 0.035, h, 0.035); k.box(x, y + h * 0.7, z, w, 0.035, 0.035).box(x, y - 0.05, z + 0.09, w + 0.26, 0.05, 0.22);
}
