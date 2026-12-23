// The carpenter's shed: benches, railings, lanterns, strings of bulbs, shopfronts. Everything is drawn into a Site, in metres,
// in a local frame (x along the wall to the left when looking out, y up, z out of the wall), and becomes one mesh.
import * as THREE from 'three';
import { Kit, PAINT, STEEL, TIMBER, STONE, SLATS, LOGS } from '../kit.js';
import { PANE, CLOTH, WOOL, BEER, BULBS, EMBER, FIR, HALO, FLAME, SPARK, STEAM } from './light.js';

const hash = (a, b = 0) => { const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return s - Math.floor(s); };
export const LARCH = 0x8a5a30, DARK = 0x4b301d, PLANK = 0x9a7046, IRON = 0x24272a, SNOW = 0xe9eff6, CREAM = 0xe8dfc8, RED = 0xa8261c, GREEN = 0x2f4a38, OCHRE = 0xd8a024;
const FLAGS = [RED, CREAM, OCHRE, GREEN];

/** Collects geometry, lamps, soft lights, signs, solid edges and people for one place. */
export class Site {
  constructor() { this.k = new Kit(); this.lamps = []; this.soft = []; this.signs = []; this.walls = []; this.floors = []; this.crowd = []; this.at(0, 0, 0, 0); }
  at(x, y, z, yaw = 0) { this.o = [x, y, z, Math.cos(yaw), Math.sin(yaw), yaw]; this.k.at(x, y, z, yaw); return this; }
  world(x, y, z) { const o = this.o; return [o[0] + x * o[3] + z * o[4], o[1] + y, o[2] - x * o[4] + z * o[3]]; }
  /** Draw `fn` in a frame of its own inside the current one. */
  sub(x, y, z, yaw, fn) { const o = this.o, [X, Y, Z] = this.world(x, y, z); this.at(X, Y, Z, o[5] + yaw); fn(this); this.at(o[0], o[1], o[2], o[5]); return this; }
  lamp(x, y, z, power) { this.lamps.push(new THREE.Vector4(...this.world(x, y, z), power)); return this; }
  glow(kind, x, y, z, size, strength, rise) { this.soft.push([kind, ...this.world(x, y, z), size, strength, rise]); return this; }
  sign(name, x, y, z, w, h, yaw = 0) { const [X, Y, Z] = this.world(x, y, z); this.signs.push([name, X, Y, Z, w, h, this.o[5] + yaw]); return this; }
  person(x, y, z, yaw, pose, prop = null, group) { const [X, Y, Z] = this.world(x, y, z); this.crowd.push({ x: X, y: Y, z: Z, yaw: this.o[5] + yaw, pose, prop, group }); return this; }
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
export function loaf(k, a, b, w, h, seed = 0) {
  const dx = b[0] - a[0], dy = b[1] - a[1], dz = b[2] - a[2], L = Math.hypot(dx, dz) || 1, sx = dz / L, sz = -dx / L, n = Math.max(3, Math.ceil(L / 0.35));
  k.mat(PAINT, SNOW, { rough: 1, snow: false });
  return surf(k, 5, n, (u, v) => { const an = Math.PI * u, end = Math.min(1, Math.min(v, 1 - v) * L / 0.14) ** 0.5, q = v * L, t = (0.7 + 0.22 * Math.sin(q * 2.9 + seed) + 0.16 * Math.sin(q * 7.3 + seed * 3)) * end; const o = Math.cos(an) * w / 2 * (0.6 + 0.4 * end) * (0.92 + 0.1 * Math.sin(q * 5 + seed)); return [a[0] + dx * v + sx * o, a[1] + dy * v + Math.sin(an) * h * t, a[2] + dz * v + sz * o]; });
}
/** A heap of cleared snow. */
export function heap(s, x, z, rx, rz, h, y = 0, seed = 0) { s.k.mat(PAINT, SNOW, { rough: 1, snow: false }); surf(s.k, 16, 6, (u, v) => { const a = -u * Math.PI * 2, r = 1 - v, m = 1 + 0.16 * Math.sin(a * 3 + seed) + 0.1 * Math.sin(a * 5 + seed * 2); return [x + Math.cos(a) * rx * r * m, y - 0.12 + (h + 0.12) * (1 - r * r) ** 1.3 * (1 + 0.1 * Math.sin(a * 4 + r * 5 + seed)), z + Math.sin(a) * rz * r * m]; }); }

export function planks(s, x0, x1, z0, z1, y, step = 0.15) {
  const n = Math.max(1, Math.round((x1 - x0) / step)), w = (x1 - x0) / n;
  for (let i = 0; i < n; i++) { const h = hash(i, x0), t = 0.78 + 0.4 * h; s.k.mat(TIMBER, new THREE.Color(PLANK).multiplyScalar(t), { rough: 0.9, snow: false }); s.k.box(x0 + (i + 0.5) * w, y - 0.03 + 0.004 * h, (z0 + z1) / 2, w - 0.012, 0.055, z1 - z0); }
}

// half widths of one carved board, floor to rail: next to its neighbour the cut-outs read as hearts over tulips
const BOARD = [[0, 0.082], [0.1, 0.082], [0.17, 0.05], [0.25, 0.034], [0.33, 0.05], [0.4, 0.08], [0.45, 0.082], [0.5, 0.056], [0.56, 0.04], [0.61, 0.052], [0.65, 0.08], [0.74, 0.082]];
/** A chalet railing along the points [x, z]: carved boards between two rails, snow on top, posts at every corner. */
export function railing(s, y, pts, { gaps = [], posts = 0.98 } = {}) {
  const k = s.k; pts.forEach(([x, z], i) => { k.mat(TIMBER, DARK, { rough: 0.8 }); k.box(x, y + posts / 2, z, 0.13, posts, 0.13); k.mat(TIMBER, LARCH, { rough: 0.8 }); k.box(x, y + posts + 0.03, z, 0.18, 0.06, 0.18); ball(k.mat(PAINT, SNOW, { rough: 1, snow: false }), x, y + posts + 0.06, z, 0.09, 0.07, 0.09, 0.5, 1, 8, 3);
    if (!i) return; const [a, b] = pts[i - 1], L = Math.hypot(x - a, z - b), yaw = Math.atan2(-(z - b), x - a); if (gaps.includes(i)) return;
    s.edge(a, b, x, z, y, y + 0.98); s.sub(a, y, b, yaw, () => {
      k.mat(TIMBER, LARCH, { rough: 0.8, snow: false }).box(L / 2, 0.93, 0, L, 0.06, 0.15).box(L / 2, 0.1, 0, L, 0.08, 0.07).box(L / 2, 0.84, 0, L, 0.07, 0.07); loaf(k, [L - 0.1, 0.955, 0], [0.1, 0.955, 0], 0.15, 0.075, a * 3 + b);
      const n = Math.max(1, Math.round((L - 0.12) / 0.185)), w = (L - 0.12) / n;
      for (let c = 0; c < n; c++) { const X = 0.06 + (c + 0.5) * w; k.mat(TIMBER, new THREE.Color(LARCH).multiplyScalar(0.72 + 0.3 * hash(c, a)), { rough: 0.85, snow: false });
        for (let j = 1; j < BOARD.length; j++) { const [h0, w0] = BOARD[j - 1], [h1, w1] = BOARD[j], y0 = h0 + 0.08, y1 = h1 + 0.08; for (const e of [1, -1]) { const f = 0.014 * e; k.quad([X - w0 * e, y0, f], [X + w0 * e, y0, f], [X + w1 * e, y1, f], [X - w1 * e, y1, f]); k.quad([X + w0 * e, y0, f], [X + w0 * e, y0, -f], [X + w1 * e, y1, -f], [X + w1 * e, y1, f]); } } }
    });
  });
}

/** A fleece thrown over a bench: hangs over the front and up over nothing in particular. */
export function fleece(s, x, y, z, w = 0.52, deep = 0.4, tone = CREAM) {
  const seed = x * 7 + z * 3; s.k.mat(WOOL, tone, { rough: 1, snow: false });
  surf(s.k, 9, 11, (u, v) => { const L = deep + 0.34, q = v * L - 0.16, edge = Math.sin(v * 11 + seed) * 0.025 + Math.sin(u * 13 + seed) * 0.02 * (v < 0.1 || v > 0.9 ? 1 : 0), fall = q < 0 ? q : q > deep ? deep - q : 0, Z = deep / 2 - Math.min(deep, Math.max(0, q)), side = (u - 0.5) * 2, lift = 0.022 * (1 - side ** 6) + 0.008 * Math.sin(u * 9 + v * 7 + seed);
    return [x + side * (w / 2 + edge) * (1 - 0.12 * Math.abs(v * 2 - 1) ** 3), y + fall + lift, z + Z + (fall < 0 ? (q < 0 ? 0.022 : -0.022) : 0)]; });
}
/** Plank bench along x with its seat at 0.46. */
export function bench(s, x, z, L, { y = 0, fleeces = [], back = false } = {}) {
  const k = s.k; k.mat(TIMBER, LARCH, { rough: 0.8, snow: false }); for (const o of [-0.1, 0.1]) k.box(x, y + 0.435, z + o, L, 0.05, 0.185); k.mat(TIMBER, DARK, { rough: 0.8, snow: false }); for (const e of [-1, 1]) { k.box(x + e * (L / 2 - 0.25), y + 0.2, z, 0.07, 0.42, 0.32); } k.box(x, y + 0.22, z, L - 0.5, 0.07, 0.04);
  if (back) { k.mat(TIMBER, LARCH, { rough: 0.8 }); for (const h of [0.66, 0.84]) k.box(x, y + h, z - 0.22 - (h - 0.6) * 0.2, L, 0.13, 0.03); for (const e of [-1, 1]) k.beam([x + e * (L / 2 - 0.25), y + 0.2, z - 0.15], [x + e * (L / 2 - 0.25), y + 0.92, z - 0.3], 0.06); }
  for (const f of fleeces) fleece(s, x + f, y + 0.46, z, 0.5, 0.38, hash(f, z) > 0.6 ? 0xb9a78a : CREAM); s.solid(x, z, L, 0.4, y, y + 0.46);
}
export function table(s, x, z, w, d, { y = 0, h = 0.76, legs = true } = {}) {
  const k = s.k, n = Math.max(3, Math.round(d / 0.18)); for (let i = 0; i < n; i++) { k.mat(TIMBER, new THREE.Color(LARCH).multiplyScalar(0.95 + 0.35 * hash(i, x)), { rough: 0.6, snow: false }).box(x, y + h - 0.025, z - d / 2 + (i + 0.5) * d / n, w, 0.05, d / n - 0.008); }
  k.mat(TIMBER, DARK, { rough: 0.8, snow: false }).box(x, y + h - 0.09, z, w - 0.3, 0.08, d - 0.2); if (legs) for (const e of [-1, 1]) { k.beam([x + e * (w / 2 - 0.3), y, z - d / 2 + 0.06], [x + e * (w / 2 - 0.3), y + h - 0.06, z + d * 0.18], 0.08); k.beam([x + e * (w / 2 - 0.3), y, z + d / 2 - 0.06], [x + e * (w / 2 - 0.3), y + h - 0.06, z - d * 0.18], 0.08); } s.solid(x, z, w, d, y, y + h);
}
/** Barrel to stand round. */
export function barrel(s, x, z, y = 0) {
  const k = s.k; k.mat(TIMBER, 0x7a4b26, { rough: 0.7, snow: false }); surf(k, 14, 5, (u, v) => { const a = u * Math.PI * 2, r = 0.27 + 0.055 * Math.sin(Math.PI * v); return [x + Math.sin(a) * r, y + v * 0.95, z + Math.cos(a) * r]; }); k.mat(STEEL, IRON, { rough: 0.5, snow: false }); for (const h of [0.16, 0.34, 0.62, 0.8]) k.tube([x, y + h, z], [x, y + h + 0.045, z], 0.322 - Math.abs(h - 0.48) * 0.09, undefined, 14, false);
  k.mat(TIMBER, LARCH, { rough: 0.6, snow: false }).tube([x, y + 0.95, z], [x, y + 1.0, z], 0.4, 0.4, 18); s.solid(x, z, 0.6, 0.6, y, y + 1);
}
/** Beer glass, as the rider's own but part of the furniture. */
export function beer(s, x, y, z, level = 0.8) { const k = s.k; k.mat(BEER, 0xd98a1e, { rough: 0.1, snow: false }).tube([x, y + 0.012, z], [x, y + 0.012 + 0.13 * level, z], 0.031, 0.031 + 0.007 * level, 9, false); k.mat(PAINT, 0xfff6e2, { rough: 0.8, snow: false }).tube([x, y + 0.012 + 0.13 * level, z], [x, y + 0.045 + 0.13 * level, z], 0.034 + 0.005 * level, 0.036 + 0.005 * level, 9); k.mat(PAINT, 0xc9d4da, { rough: 0.1, snow: false }).tube([x, y, z], [x, y + 0.012, z], 0.033, 0.033, 9); }
export function mug(s, x, y, z, tone = RED) { const k = s.k; k.mat(PAINT, tone, { rough: 0.35, snow: false }).tube([x, y, z], [x, y + 0.09, z], 0.036, 0.042, 9, false); k.mat(PAINT, 0x4a120c, { rough: 0.2, snow: false }).tube([x, y + 0.07, z], [x, y + 0.078, z], 0.04, 0.04, 9); k.mat(PAINT, tone, { rough: 0.35, snow: false }).box(x + 0.055, y + 0.045, z, 0.03, 0.055, 0.014); s.glow(STEAM, x, y + 0.1, z, 0.09, 0.22, 0.45); }
/** Storm lantern with a candle; `power` 0 leaves the lighting of its surroundings to a neighbour. */
export function lantern(s, x, y, z, power = 0, size = 1) { const k = s.k, q = 0.075 * size, h = 0.24 * size; k.mat(STEEL, IRON, { rough: 0.5 }).box(x, y + 0.015, z, q * 2.4, 0.03, q * 2.4); for (const [a, b] of [[1, 1], [1, -1], [-1, 1], [-1, -1]]) k.box(x + a * q, y + h / 2, z + b * q, 0.012 * size, h, 0.012 * size); k.box(x, y + h, z, q * 2.4, 0.02, q * 2.4).tube([x, y + h, z], [x, y + h + 0.09 * size, z], q * 1.25, q * 0.3, 8); k.mat(PAINT, CREAM, { snow: false }).tube([x, y + 0.03, z], [x, y + h * 0.42, z], q * 0.45, q * 0.45, 7); k.mat(BULBS, CREAM, { snow: false }).tube([x, y + h * 0.42, z], [x, y + h * 0.66, z], q * 0.2, 0.002, 5); s.glow(HALO, x, y + h * 0.52, z, 0.34 * size, 1.5); if (power) s.lamp(x, y + h * 0.6, z, power); }

/** A cable of warm bulbs from a to b; `flags` hangs bunting between them. */
export function string(s, a, b, { sag = 0.5, gap = 0.55, flags = false, bulbs = true, light = 0 } = {}) {
  const k = s.k, L = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]), n = Math.max(6, Math.round(L / 0.9)), at = (t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - sag * 4 * t * (1 - t), a[2] + (b[2] - a[2]) * t];
  k.mat(PAINT, 0x17191b, { rough: 0.9, snow: false }); for (let i = 0; i < n; i++) k.tube(at(i / n), at((i + 1) / n), 0.009, 0.009, 3, false);
  const m = Math.max(2, Math.round(L / gap)), dx = (b[0] - a[0]) / L, dz = (b[2] - a[2]) / L;
  for (let i = 0; i < m; i++) { const [x, y, z] = at((i + 0.5) / m); if (bulbs) { k.mat(PAINT, 0x17191b, { snow: false }).tube([x, y, z], [x, y - 0.045, z], 0.014, 0.018, 5, false); k.mat(BULBS, CREAM, { snow: false }).tube([x, y - 0.045, z], [x, y - 0.11, z], 0.026, 0.012, 6); s.glow(HALO, x, y - 0.075, z, 0.26, 1); }
    if (flags) { const q = at(i / m), hx = dx * 0.13, hz = dz * 0.13, tone = FLAGS[i % 4]; for (const e of [1, -1]) { k.mat(CLOTH, tone, { rough: 1, snow: true }); const c = k._vert(q[0] - hx * e, q[1], q[2] - hz * e, dz * -e, 0, dx * e); k._vert(q[0] + hx * e, q[1], q[2] + hz * e, dz * -e, 0, dx * e); k.mat(CLOTH, tone, { rough: 1, snow: false }); k._vert(q[0], q[1] - 0.34, q[2], dz * -e, 0, dx * e); k.i.push(c, c + 2, c + 1); } } }
  if (light) for (let i = 0; i < light; i++) s.lamp(...at((i + 0.5) / light), 0.5 * L / light / gap * 0.14);
}

/** One ski standing on its tail. */
export function ski(s, x, y, z, yaw, lean, tone, tip = CREAM, len = 1.75) { s.sub(x, y, z, yaw, () => { const k = s.k, b = Math.sin(lean), c = Math.cos(lean), p = (h, o = 0) => [0, h * c, -h * b + o]; k.mat(PAINT, tone, { rough: 0.35 }).beam(p(0), p(len * 0.66), 0.075, 0.016); k.mat(PAINT, tip, { rough: 0.35 }).beam(p(len * 0.66), p(len * 0.88), 0.08, 0.016).beam(p(len * 0.88), p(len * 0.96, 0.035), 0.075, 0.014).beam(p(len * 0.96, 0.035), p(len, 0.1), 0.045, 0.012); k.mat(STEEL, IRON, { rough: 0.5, snow: false }).beam(p(len * 0.4, 0.04), p(len * 0.5, 0.04), 0.06, 0.06).beam(p(len * 0.53, 0.03), p(len * 0.58, 0.03), 0.06, 0.05); }); }
export function board(s, x, y, z, yaw, lean, tone, band = CREAM, len = 1.52) { s.sub(x, y, z, yaw, () => { const k = s.k, b = Math.sin(lean), c = Math.cos(lean), W = (v) => 0.142 * Math.sqrt(Math.max(0, 1 - Math.max(0, (Math.abs(v * 2 - 1) - 0.76) / 0.24) ** 2.4)); for (const e of [1, -1]) for (const [v0, v1, col] of [[0, 0.3, tone], [0.3, 0.42, band], [0.42, 0.7, tone], [0.7, 0.74, band], [0.74, 1, tone]]) { k.mat(PAINT, col, { rough: 0.3, snow: false }); surf(k, 2, v0 === 0 || v1 === 1 ? 8 : 2, (u, v) => { const t = v0 + (v1 - v0) * v, h = t * len, bend = 0.09 * Math.max(0, (Math.abs(t * 2 - 1) - 0.8) / 0.2) ** 2; return [(u * 2 - 1) * W(t) * e, h * c, -h * b + e * 0.008 + bend]; }); } }); }
export function skis(s, x, y, z, yaw, lean, tone, tip) { ski(s, x, y, z, yaw, lean, tone, tip); ski(s, x + 0.1 * Math.cos(yaw), y, z - 0.1 * Math.sin(yaw), yaw + 0.06, lean + 0.03, tone, tip); }
/** Long rail with pairs of skis leaning on it. */
export function rack(s, x, z, L, sets, y = 0) { const k = s.k; k.mat(TIMBER, DARK, { rough: 0.8 }); for (const e of [-1, 1]) { k.beam([x + e * L / 2, y, z + 0.3], [x + e * L / 2, y + 1.15, z], 0.07); k.beam([x + e * L / 2, y, z - 0.3], [x + e * L / 2, y + 1.15, z], 0.07); } k.beam([x - L / 2 - 0.1, y + 1.15, z], [x + L / 2 + 0.1, y + 1.15, z], 0.08); sets.forEach(([tone, tip], i) => { const X = x - L / 2 + (i + 0.6) * L / (sets.length + 0.2); tip === null ? board(s, X, y + 0.02, z + 0.42, 0, 0.32, tone) : skis(s, X, y, z + 0.42, 0.05 * Math.sin(i * 4), 0.3, tone, tip); }); s.solid(x, z, L + 0.2, 0.7, y, y + 1.15); }

export function firewood(s, x, z, w, h, y = 0) { const k = s.k; k.mat(LOGS, 0x9a7248, { rough: 0.95, snow: false }).box(x, y + h / 2, z, w, h, 0.42); k.mat(TIMBER, DARK, { rough: 0.9, snow: false }); for (const e of [-1, 1]) k.box(x + e * (w / 2 + 0.04), y + h * 0.55, z, 0.07, h * 1.1, 0.46); loaf(k, [x - w / 2, y + h, z], [x + w / 2, y + h, z], 0.46, 0.13, x); s.solid(x, z, w, 0.44, y, y + h); }

export function fireBowl(s, x, z, y = 0) {
  const k = s.k; k.mat(STEEL, 0x2b211b, { rough: 0.8, snow: false }); for (const e of [1, -1]) surf(k, 18, 5, (u, v) => { const a = u * Math.PI * 2 * e, r = Math.sin(v * 1.45) * 0.5 - (e < 0 ? 0.012 : 0); return [x + Math.sin(a) * r, y + 0.28 + (1 - Math.cos(v * 1.45)) * 0.32, z + Math.cos(a) * r]; }); k.tube([x, y + 0.545, z], [x, y + 0.575, z], 0.515, 0.515, 20, false); for (let i = 0; i < 3; i++) { const a = i * 2.094; k.beam([x + Math.sin(a) * 0.4, y, z + Math.cos(a) * 0.4], [x + Math.sin(a) * 0.3, y + 0.4, z + Math.cos(a) * 0.3], 0.04); }
  ball(k.mat(EMBER, 0x1b1210, { rough: 1, snow: false }), x, y + 0.42, z, 0.42, 0.12, 0.42, 0.5, 1, 14, 4); k.mat(TIMBER, 0x1d120c, { rough: 1, snow: false }); for (let i = 0; i < 5; i++) { const a = i * 1.257 + 0.3; k.tube([x + Math.sin(a) * 0.34, y + 0.46, z + Math.cos(a) * 0.34], [x - Math.sin(a) * 0.05, y + 0.72, z - Math.cos(a) * 0.05], 0.045, 0.035, 6); }
  for (let i = 0; i < 6; i++) { const a = i * 1.05, r = i ? 0.15 : 0; s.glow(FLAME, x + Math.sin(a) * r, y + 0.44, z + Math.cos(a) * r, i ? 0.26 + 0.1 * hash(i) : 0.46, 2.6); } for (let i = 0; i < 12; i++) s.glow(SPARK, x, y + 0.75, z, 0.009, 1, 1.3 + hash(i) * 1.6); for (let i = 0; i < 4; i++) s.glow(STEAM, x, y + 1.0, z, 0.36, 0.13, 3.2);
  s.glow(HALO, x, y + 0.65, z, 1.5, 0.35); s.lamp(x, y + 0.95, z, -2.1); s.solid(x, z, 0.9, 0.9, y, y + 0.58);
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
export function boarding(s, x0, x1, y0, y1, z, holes, tone) { const k = s.k; k.mat(SLATS, tone, { rough: 0.9, snow: false }); const xs = [x0, ...holes.flatMap(([x, , w]) => [x - w / 2, x + w / 2]), x1]; for (let i = 0; i + 1 < xs.length; i++) { const w = xs[i + 1] - xs[i], x = (xs[i] + xs[i + 1]) / 2, hole = i % 2 ? holes[(i - 1) / 2] : null; if (w < 0.01) continue; if (!hole) k.box(x, (y0 + y1) / 2, z - 0.03, w, y1 - y0, 0.06); else { if (hole[1] > y0 + 0.01) k.box(x, (y0 + hole[1]) / 2, z - 0.03, w, hole[1] - y0, 0.06); if (hole[1] + hole[3] < y1 - 0.01) k.box(x, (y1 + hole[1] + hole[3]) / 2, z - 0.03, w, y1 - hole[1] - hole[3], 0.06); } } }
/** Snow-covered lean-to roof. */
export function leanTo(s, x, w, y, z0, z1, drop = 0.22) { const k = s.k; k.mat(TIMBER, DARK, { rough: 0.9, snow: false }).quad([x - w / 2, y, z0], [x + w / 2, y, z0], [x + w / 2, y - drop, z1], [x - w / 2, y - drop, z1]); k.box(x, y - drop + 0.02, z1, w, 0.14, 0.05); for (let i = 0; i <= Math.round(w / 0.8); i++) k.beam([x - w / 2 + 0.05 + i * (w - 0.1) / Math.round(w / 0.8), y - 0.06, z0], [x - w / 2 + 0.05 + i * (w - 0.1) / Math.round(w / 0.8), y - drop - 0.03, z1 + 0.06], 0.07, 0.1);
  k.mat(PAINT, SNOW, { rough: 1, snow: false }); surf(k, Math.ceil(w * 2), 8, (u, v) => { const e = Math.min(1, Math.min(u, 1 - u) * w / 0.12) ** 0.5, t = 1 - v, f = t > 0.94 ? (1 - t) / 0.06 : 1, thick = (0.2 + 0.05 * Math.sin(u * w * 1.7) + 0.03 * Math.sin(u * w * 4.1 + v * 3)) * e * Math.sqrt(Math.max(0, f)); return [x + (u - 0.5) * (w + 0.06), y + 0.01 - drop * t + thick, z0 + (z1 + 0.09 + 0.03 * Math.sin(u * w * 3) - z0) * t]; }); surf(k, Math.ceil(w), 1, (u, v) => [x + (u - 0.5) * (w + 0.06), y - drop + 0.012 * v, z1 + 0.06 + 0.03 * v]); }

/** Shopfront built out from a house wall: display windows either side of a glazed door. `half` leaves out the right-hand window. */
export function shopfront(s, { y = 0, half = false } = {}) {
  const k = s.k, z = 1.25, H = 2.92, door = half ? 1.35 : 0, W1 = 2.5, x0 = half ? -2.6 : -3.75, x1 = half ? 2.35 : 3.75, wins = half ? [[-1.0, y + 0.5, W1 + 0.2, 1.75]] : [[-2.25, y + 0.5, W1, 1.75], [2.25, y + 0.5, W1, 1.75]], holes = half ? [wins[0], [door, y, 1.0, 2.2]] : [wins[0], [door, y, 1.0, 2.2], wins[1]];
  k.mat(STONE, 0x8d8a84, { rough: 1, snow: false }).box((x0 + x1) / 2, y - 0.3, z / 2, x1 - x0 + 0.06, 1.0, z + 0.02); boarding(s, x0, x1, y + 0.2, y + H, z, holes.map((h) => (h[1] < y + 0.2 ? [h[0], y + 0.2, h[2], h[3] - 0.2] : h)), GREEN); for (const [x, e] of [[x0, -1], [x1, 1]]) { k.mat(SLATS, GREEN, { rough: 0.9, snow: false }).box(x - e * 0.03, y + H / 2, z / 2, 0.06, H, z); } s.solid((x0 + x1) / 2, z / 2, x1 - x0, z, y - 0.4, y + H);
  for (const [x, wy, w, h] of wins) { opening(s, x, wy, w, h, z, 0.95, { cols: 3, rows: 1, tone: CREAM }); for (let i = 0; i < 4; i++) { const X = x - w / 2 + (i + 0.5) * w / 4; k.mat(BULBS, CREAM, { snow: false }).tube([X, wy + h - 0.01, z - 0.25], [X, wy + h - 0.05, z - 0.25], 0.03, 0.02, 6); s.glow(HALO, X, wy + h - 0.06, z - 0.22, 0.2, 0.9); } s.lamp(x, wy + h - 0.15, z - 0.35, 0.75); garland(s, [x - w / 2, wy + h + 0.12, z + 0.08], [x + w / 2, wy + h + 0.12, z + 0.08], 0.09); loaf(k, [x - w / 2, wy - 0.025, z + 0.12], [x + w / 2, wy - 0.025, z + 0.12], 0.15, 0.05, x); }
  { const [x, wy] = wins[0]; SHOP_SKIS.slice(0, 4).forEach(([a, b], i) => skis(s, x - 1.05 + i * 0.36, wy, z - 0.62, 0.1 * Math.sin(i * 3), 0.12, a, b)); jacket(s, x + 0.72, wy, z - 0.5, 0xb8281c, 0x1c232d, 0.25); helmet(s, x + 0.2, wy + 0.0, z - 0.3, OCHRE, -0.3); }
  if (!half) { const [x, wy] = wins[1]; board(s, x + 0.95, wy, z - 0.66, 0, 0.1, 0x2f6f8f, OCHRE); board(s, x + 0.58, wy, z - 0.62, 0.05, 0.12, 0xb8281c, CREAM); jacket(s, x - 0.02, wy, z - 0.52, 0x2f5d46, 0xd8a024, -0.2); k.mat(TIMBER, LARCH, { snow: false }).box(x - 0.82, wy + 0.72, z - 0.6, 0.72, 0.03, 0.3).box(x - 0.82, wy + 1.15, z - 0.6, 0.72, 0.03, 0.3); helmet(s, x - 1.0, wy + 0.735, z - 0.56, CREAM, 0.2); helmet(s, x - 0.66, wy + 0.735, z - 0.56, 0x1c232d, -0.2); helmet(s, x - 0.82, wy + 1.165, z - 0.56, 0x2f6f8f); ball(k.mat(PAINT, 0x7c1f2b, { rough: 0.6, snow: false }), x - 0.95, wy + 0.13, z - 0.45, 0.08, 0.13, 0.15); ball(k.mat(PAINT, 0x24425a, { rough: 0.6, snow: false }), x - 0.7, wy + 0.13, z - 0.45, 0.08, 0.13, 0.15); }
  // the door: a glazed leaf in a cream frame, one step up
  opening(s, door, y + 0.95, 0.78, 1.12, z - 0.06, 0.5, { cols: 2, rows: 3, tone: CREAM, back: 0xffa850 }); k.mat(TIMBER, CREAM, { rough: 0.6, snow: false }).box(door, y + 0.5, z - 0.05, 0.94, 0.82, 0.05); k.mat(TIMBER, 0xcabf9f, { rough: 0.6, snow: false }).box(door, y + 0.5, z - 0.02, 0.66, 0.5, 0.02); k.mat(STEEL, 0xc8a24a, { rough: 0.3, snow: false }).box(door - 0.38, y + 1.0, z + 0.02, 0.03, 0.16, 0.05); k.mat(STONE, 0x9a978f, { rough: 1, snow: false }).box(door, y + 0.02, z + 0.3, 1.3, 0.16, 0.6);
  leanTo(s, (x0 + x1) / 2, x1 - x0 + 0.5, y + H + 0.2, 0, z + 0.36, 0.17); k.mat(TIMBER, DARK, { rough: 0.8, snow: false }).box((x0 + x1) / 2, y + 2.5, z + 0.05, x1 - x0, 0.42, 0.08); s.sign('shop', (x0 + x1) / 2, y + 2.5, z + 0.1, half ? 2.9 : 3.4, 0.425); // name board, with a lamp to either side
  for (const e of [-1, 1]) { const X = (x0 + x1) / 2 + e * (half ? 1.95 : 2.4); lantern(s, X, y + 2.18, z + 0.24, 0.5, 1.25); k.mat(STEEL, IRON, { snow: false }).beam([X, y + 2.62, z + 0.02], [X, y + 2.62, z + 0.26], 0.025); }
  s.sign('open', door, y + 1.62, z + 0.0, 0.42, 0.2); return { door, z, x0, x1 };
}

/** Wooden hut with a counter and a pot of something hot. Front is +z. */
export function hut(s) {
  const k = s.k, W = 2.7, D = 1.9; k.mat(SLATS, 0x7a4b28, { rough: 0.9, snow: false }); k.box(0, 0.5, D / 2, W, 1.0, 0.06).box(0, 1.2, -D / 2, W, 2.4, 0.06); for (const e of [-1, 1]) k.box(e * W / 2, 1.2, 0, 0.06, 2.4, D); k.mat(PANE, 0xffb060, { snow: false }).quad([-W / 2 + 0.05, 1.0, -D / 2 + 0.05], [W / 2 - 0.05, 1.0, -D / 2 + 0.05], [W / 2 - 0.05, 2.35, -D / 2 + 0.05], [-W / 2 + 0.05, 2.35, -D / 2 + 0.05]);
  k.mat(TIMBER, DARK, { rough: 0.8, snow: false }); for (const e of [-1, 1]) for (const f of [-1, 1]) k.box(e * W / 2, 1.2, f * D / 2, 0.12, 2.5, 0.12); k.mat(TIMBER, LARCH, { rough: 0.6, snow: false }).box(0, 1.03, D / 2 + 0.1, W + 0.2, 0.06, 0.55).box(0, 1.55, -D / 2 + 0.2, W - 0.2, 0.03, 0.25).box(0, 1.95, -D / 2 + 0.2, W - 0.2, 0.03, 0.25); for (let i = 0; i < 14; i++) mugOn(k, -1.1 + i * 0.17, i % 2 ? 1.565 : 1.965, -D / 2 + 0.2, [RED, CREAM, GREEN, OCHRE][i % 4]);
  // gable roof with a thick coat of snow, eaves over the counter
  const e = 1.65, r = 3.25; for (const q of [1, -1]) { const g = (u, v) => [(u - 0.5) * (W + 0.7), 0, 0]; k.mat(TIMBER, DARK, { rough: 0.9, snow: false }); const a = [-(W + 0.7) / 2 * q, 2.32, e * q], b = [(W + 0.7) / 2 * q, 2.32, e * q], c = [(W + 0.7) / 2 * q, r, 0], d = [-(W + 0.7) / 2 * q, r, 0]; k.quad(a, b, c, d); k.quad(d, c, b, a); k.mat(PAINT, SNOW, { rough: 1, snow: false }); surf(k, 10, 7, (u, v) => { const t = 1 - v, th = (0.24 + 0.05 * Math.sin(u * 7 + q)) * Math.min(1, Math.min(u, 1 - u) * 26) ** 0.5 * Math.min(1, v * 14 + 0.02) ** 0.5; return [g(u)[0] * q, 2.33 + (r - 2.32) * (1 - t) + th, (e + 0.05) * q * t]; }); }
  for (const f of [1, -1]) { k.mat(SLATS, 0x7a4b28, { rough: 0.9, snow: false }); const X = f * W / 2, a = [X, 2.4, D / 2 * f], b = [X, 2.4, -D / 2 * f], c = [X, r - 0.06, 0]; k.quad(a, b, c, c); k.quad(c, c, b, a); }
  const awn = 9; for (let i = 0; i < awn; i++) { k.mat(PAINT, i % 2 ? CREAM : RED, { rough: 0.9, snow: false }); const a = -W / 2 - 0.1 + i * (W + 0.2) / awn, b = a + (W + 0.2) / awn; k.quad([a, 1.98, D / 2 + 0.95], [b, 1.98, D / 2 + 0.95], [b, 2.4, D / 2], [a, 2.4, D / 2]).quad([a, 2.4, D / 2], [b, 2.4, D / 2], [b, 1.98, D / 2 + 0.95], [a, 1.98, D / 2 + 0.95]).quad([a, 1.83, D / 2 + 0.96], [b, 1.83, D / 2 + 0.96], [b, 1.98, D / 2 + 0.95], [a, 1.98, D / 2 + 0.95]); }
  k.mat(STEEL, 0xb87333, { rough: 0.3, snow: false }).tube([-0.75, 1.06, D / 2 + 0.05], [-0.75, 1.36, D / 2 + 0.05], 0.19, 0.21, 16, false).tube([-0.75, 1.32, D / 2 + 0.05], [-0.75, 1.33, D / 2 + 0.05], 0.2, 0.2, 16); for (let i = 0; i < 5; i++) s.glow(STEAM, -0.75, 1.38, D / 2 + 0.05, 0.24, 0.34, 1.3);
  mug(s, 0.25, 1.06, D / 2 + 0.2, CREAM); mug(s, 0.42, 1.06, D / 2 + 0.12, RED); mug(s, 0.8, 1.06, D / 2 + 0.22, GREEN); lantern(s, 1.1, 1.06, D / 2 + 0.1); s.sign('punsch', 0, 2.62, D / 2 + 0.83, 1.5, 0.375); k.mat(TIMBER, DARK, { snow: false }).box(0, 2.62, D / 2 + 0.79, 1.58, 0.44, 0.05);
  string(s, [-W / 2 - 0.1, 1.86, D / 2 + 1.0], [W / 2 + 0.1, 1.86, D / 2 + 1.0], { sag: 0.06, gap: 0.3 }); s.lamp(0, 1.85, D / 2 + 0.35, 1.15); s.solid(0, 0.1, W, D + 0.4, -0.3, 2.4);
}
const mugOn = (k, x, y, z, tone) => k.mat(PAINT, tone, { rough: 0.4, snow: false }).tube([x, y, z], [x, y + 0.1, z], 0.04, 0.045, 7);

/** Wooden post with a lantern on an arm, as on the terrace corners and along the lane. */
export function lampPost(s, x, z, y0, h, power, yaw = 0) { s.sub(x, y0, z, yaw, () => { const k = s.k; k.mat(TIMBER, DARK, { rough: 0.85 }).box(0, h / 2 - 0.3, 0, 0.13, h + 0.6, 0.13); k.mat(STEEL, IRON, { snow: false }).beam([0, h - 0.12, 0], [0, h - 0.12, 0.42], 0.03).beam([0, h - 0.45, 0.05], [0, h - 0.14, 0.32], 0.022); ball(k.mat(PAINT, SNOW, { rough: 1, snow: false }), 0, h, 0, 0.09, 0.09, 0.09, 0.5, 1, 8, 3); lantern(s, 0, h - 0.52, 0.38, power, 1.35); }); }
