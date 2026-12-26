// What is found in a cave: old bones, a skull with its horns, a miner's lamp, a boot, candle ends, a cairn, a rotten rope,
// writing in soot, and the one thing that is not natural at all. `site.props` lists them; everything is made here from
// rings, lumps and sheets, merged into one mesh (and one more for what is drawn on the rock), and lit by the lamp on the helmet.
import * as THREE from 'three';
import { LAMP_GLSL, wallPoint } from './rock.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, smooth = (t) => t * t * (3 - 2 * t);
const step01 = (a, b, v) => smooth(clamp((v - a) / (b - a), 0, 1));
const add = (a, b, k = 1) => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k], sub = (a, b) => add(a, b, -1), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], len = (a) => Math.hypot(a[0], a[1], a[2]);
const unit = (a) => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; }, UP = [0, 1, 0];
const span = (a, b, n) => Array.from({ length: n + 1 }, (_, i) => a + (b - a) * i / n);
/** Random numbers that come out the same for the same seed, so a cave is the same on every visit. */
const dice = (seed) => { let a = (Math.imul(seed | 0, 2654435761) ^ 0x9e3779b9) >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; };
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = smooth(x - xi), v = smooth(y - yi), w = smooth(z - zi);
  return lerp(lerp(lerp(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), lerp(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v), lerp(lerp(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), lerp(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v), w);
}

// --- placing: a matrix moved to p, turned about y, then x, then z, and scaled; and one from three axes
const M4 = () => new THREE.Matrix4(), TMP = M4();
const place = (p = [0, 0, 0], ry = 0, rx = 0, rz = 0, s = 1) => { const m = M4().makeTranslation(p[0], p[1], p[2]); if (ry) m.multiply(TMP.makeRotationY(ry)); if (rx) m.multiply(TMP.makeRotationX(rx)); if (rz) m.multiply(TMP.makeRotationZ(rz)); if (s !== 1) m.multiply(Array.isArray(s) ? TMP.makeScale(s[0], s[1], s[2]) : TMP.makeScale(s, s, s)); return m; };
const basis = (X, Y, Z, p) => M4().set(X[0], Y[0], Z[0], p[0], X[1], Y[1], Z[1], p[1], X[2], Y[2], Z[2], p[2], 0, 0, 0, 1);
const under = (a, b) => M4().multiplyMatrices(a, b);
/** A frame whose z runs from a to b and whose y leans towards `up`, with its origin half way. */
const along = (a, b, up = UP) => { const Z = unit(sub(b, a)); let Y = sub(up, Z.map((v) => v * dot(up, Z))); if (len(Y) < 1e-4) Y = cross(Z, [Z[1], Z[2], Z[0]]); Y = unit(Y); return basis(cross(Y, Z), Y, Z, add(a, sub(b, a), 0.5)); };

// --- what things are made of: the shader treats each its own way
const BONE = 0, STONE = 1, LEATHER = 2, BRASS = 3, WAX = 4, HEMP = 5, SLAB = 6, VOID = 7, IRON = 8, DRESSED = 9, HORN = 10;
const IVORY = [0.5, 0.42, 0.28], TOOTH = [0.5, 0.44, 0.31], KERATIN = [0.04, 0.034, 0.03], RUST = [0.15, 0.065, 0.03], HIDE = [0.03, 0.021, 0.015], METAL = [0.42, 0.29, 0.09], TALLOW = [0.4, 0.33, 0.2], ROPE = [0.2, 0.15, 0.09], BLACK = [0.01, 0.0105, 0.012];

// --- shapes. Each returns a part: { p: points, i: triangles, uv, ao, gl }, in its own space.
/**
 * Rings swept along a path. `rad(t, i)` is the radius at ring i (t runs 0..1 along it), or [across, up]; `e` squares the ring;
 * `shape(x, y, th, t, i)` may move a point within its ring and `jag(i, k)` along the path. uv is (metres along, part of a turn).
 */
function tube(path, rad, { sides = 6, e = 2, up = UP, caps = 3, twist = 0, shape = null, jag = null, closed = false, tips = [0, 0] } = {}) {
  const n = path.length, p = [], uv = [], idx = [], dir = (i) => unit(sub(path[closed ? (i + 1) % n : Math.min(n - 1, i + 1)], path[closed ? (i + n - 1) % n : Math.max(0, i - 1)])); let U = up, run = 0;
  const band = (a, b) => { for (let k = 0; k < sides; k++) { const j = (k + 1) % sides; idx.push(a + k, a + j, b + k, a + j, b + j, b + k); } };
  for (let i = 0; i < n; i++) {
    const T = dir(i), t = n > 1 ? i / (n - 1) : 0; U = sub(U, T.map((v) => v * dot(U, T))); if (len(U) < 1e-4) U = cross(T, [T[1], T[2], T[0]]); U = unit(U);
    const R = cross(U, T), r = typeof rad === 'function' ? rad(t, i) : rad, rx = r.length ? r[0] : r, ry = r.length ? r[1] : r;
    for (let k = 0; k < sides; k++) {
      const th = (k / sides) * TAU + twist * run, c = Math.cos(th), s = Math.sin(th); let x = Math.sign(c) * Math.abs(c) ** (2 / e) * rx, y = Math.sign(s) * Math.abs(s) ** (2 / e) * ry;
      if (shape) [x, y] = shape(x, y, th, t, i);
      const j = jag ? jag(i, k) : 0; p.push(path[i][0] + R[0] * x + U[0] * y + T[0] * j, path[i][1] + R[1] * x + U[1] * y + T[1] * j, path[i][2] + R[2] * x + U[2] * y + T[2] * j); uv.push(run, k / sides);
    }
    if (i) band((i - 1) * sides, i * sides);
    if (i < n - 1) run += len(sub(path[i + 1], path[i]));
  }
  if (closed) band((n - 1) * sides, 0);
  else {
    if (caps & 1) { const c = p.length / 3, q = add(path[0], dir(0), -tips[0]); p.push(...q); uv.push(0, 0); for (let k = 0; k < sides; k++) idx.push(c, (k + 1) % sides, k); }
    if (caps & 2) { const c = p.length / 3, q = add(path[n - 1], dir(n - 1), tips[1]), o = (n - 1) * sides; p.push(...q); uv.push(run, 0); for (let k = 0; k < sides; k++) idx.push(c, o + k, o + (k + 1) % sides); }
  }
  return { p, uv, i: idx };
}
/** A sheet over the values `us` by `vs`: `f(u, v)` gives [x, y, z, and optionally uv.x, uv.y, how open, how much of the door's light]. */
function sheet(us, vs, f) {
  const p = [], uv = [], ao = [], gl = [], idx = [], nu = us.length;
  for (const v of vs) for (const u of us) { const q = f(u, v); p.push(q[0], q[1], q[2]); uv.push(q[3] ?? u, q[4] ?? v); ao.push(q[5] ?? 1); gl.push(q[6] ?? 0); }
  for (let b = 0; b < vs.length - 1; b++) for (let a = 0; a < nu - 1; a++) { const k = b * nu + a; idx.push(k, k + 1, k + nu, k + 1, k + nu + 1, k + nu); }
  return { p, uv, ao, gl, i: idx };
}
/** A flat fan round a middle: `f(k, th)` gives the points of the rim. */
function fan(mid, n, f) { const p = [...mid], idx = []; for (let k = 0; k < n; k++) { p.push(...f(k, (k / n) * TAU)); idx.push(0, 1 + k, 1 + (k + 1) % n); } return { p, i: idx }; }
const BALLS = [];
/** A lump: a ball of 8, 32 or 128 faces whose every direction `d` is sent to the point `f(d)`. */
function lump(level, f) {
  if (!BALLS[level]) {
    const v = [[1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]]; let faces = [[0, 2, 4], [2, 1, 4], [1, 3, 4], [3, 0, 4], [2, 0, 5], [1, 2, 5], [3, 1, 5], [0, 3, 5]];
    for (let l = 0; l < level; l++) { const seen = new Map(), mid = (a, b) => { const key = a < b ? a * 4096 + b : b * 4096 + a; if (!seen.has(key)) { v.push(unit(add(v[a], v[b]))); seen.set(key, v.length - 1); } return seen.get(key); }; faces = faces.flatMap(([a, b, c]) => { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]; }); }
    BALLS[level] = { v, i: faces.flat() };
  }
  const p = []; for (const d of BALLS[level].v) p.push(...f(d)); return { p, i: BALLS[level].i };
}
const egg = (level, rx, ry, rz) => lump(level, (d) => [d[0] * rx, d[1] * ry, d[2] * rz]);

/** Everything solid, gathered into one mesh. `ground` (a point and the way up from it) sinks what follows into the mud there. */
class Soup {
  constructor() { this.pos = []; this.nor = []; this.col = []; this.mat = []; this.env = []; this.uv = []; this.idx = []; this.ground = null; this.day = null; this.size = 1; this.muddy = 0.5; }
  /** Adds a part where the matrix `m` puts it. `o`: what it is made of, its colour, mud, how open it lies, whether its faces show, and how far it is drawn forward of where it is. */
  add(part, m, { kind = BONE, col = IVORY, mud = 0, ao = 1, flat = false, bias = 0, glow = 0, sink = true } = {}) {
    let { p, i, uv, ao: pa, gl } = part; const e = m.elements;
    if (flat) { const q = [], u2 = uv && [], a2 = pa && [], g2 = gl && []; for (const k of i) { q.push(p[k * 3], p[k * 3 + 1], p[k * 3 + 2]); if (uv) u2.push(uv[k * 2], uv[k * 2 + 1]); if (pa) a2.push(pa[k]); if (gl) g2.push(gl[k]); } p = q; uv = u2; pa = a2; gl = g2; i = q.map((_, k) => k).slice(0, q.length / 3); }
    const n = p.length / 3, w = new Float32Array(n * 3), nn = new Float32Array(n * 3), base = this.pos.length / 3, g = this.ground, d = this.day;
    for (let k = 0; k < n; k++) { const x = p[k * 3], y = p[k * 3 + 1], z = p[k * 3 + 2]; w[k * 3] = e[0] * x + e[4] * y + e[8] * z + e[12]; w[k * 3 + 1] = e[1] * x + e[5] * y + e[9] * z + e[13]; w[k * 3 + 2] = e[2] * x + e[6] * y + e[10] * z + e[14]; }
    for (let k = 0; k < i.length; k += 3) {
      const a = i[k] * 3, b = i[k + 1] * 3, c = i[k + 2] * 3, ux = w[b] - w[a], uy = w[b + 1] - w[a + 1], uz = w[b + 2] - w[a + 2], vx = w[c] - w[a], vy = w[c + 1] - w[a + 1], vz = w[c + 2] - w[a + 2], nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
      for (const v of [a, b, c]) { nn[v] += nx; nn[v + 1] += ny; nn[v + 2] += nz; }
    }
    for (let k = 0; k < n; k++) {
      const x = w[k * 3], y = w[k * 3 + 1], z = w[k * 3 + 2], l = Math.hypot(nn[k * 3], nn[k * 3 + 1], nn[k * 3 + 2]) || 1, nx = nn[k * 3] / l, ny = nn[k * 3 + 1] / l, nz = nn[k * 3 + 2] / l; let md = mud, open = ao * (pa ? pa[k] : 1), day = 0;
      // near the floor a thing is muddier and in its own shade
      if (g && sink) { const h = (x - g.p[0]) * g.n[0] + (y - g.p[1]) * g.n[1] + (z - g.p[2]) * g.n[2]; md += (1 - step01(-0.004, 0.024, h)) * 0.75 * this.muddy; open *= 0.55 + 0.45 * step01(-0.01, 0.05, h); }
      if (d) { const t = unit([d.at[0] - x, d.at[1] - y, d.at[2] - z]); day = d.k * (0.25 + 0.75 * Math.max(0, nx * t[0] + ny * t[1] + nz * t[2])); }
      this.pos.push(x, y, z); this.nor.push(nx, ny, nz); this.col.push(col[0], col[1], col[2]); this.mat.push(kind, clamp(md, 0, 1), open, day); this.env.push(this.size, bias, glow * (gl ? gl[k] : 1), 0);
      this.uv.push(uv ? uv[k * 2] : 0, uv ? uv[k * 2 + 1] : 0);
    }
    for (const k of i) this.idx.push(base + k);
  }
  geometry() {
    const g = new THREE.BufferGeometry(), f = (a, n) => new THREE.BufferAttribute(new Float32Array(a), n);
    g.setAttribute('position', f(this.pos, 3)); g.setAttribute('normal', f(this.nor, 3)); g.setAttribute('aCol', f(this.col, 3)); g.setAttribute('aMat', f(this.mat, 4)); g.setAttribute('aEnv', f(this.env, 4)); g.setAttribute('aUv', f(this.uv, 2));
    g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.idx), 1)); g.computeBoundingSphere(); return g;
  }
}
/** What is drawn on the rock rather than standing on it: soot, shade, and the light from under the door. Points, (u, v, how strong, whether from the picture). */
class Skin { constructor() { this.pos = []; this.dec = []; this.idx = []; }
  add(p, dec, i) { const base = this.pos.length / 3; this.pos.push(...p); this.dec.push(...dec); for (const k of i) this.idx.push(base + k); }
  geometry() { const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(this.pos), 3)); g.setAttribute('aDec', new THREE.BufferAttribute(new Float32Array(this.dec), 4)); g.setIndex(new THREE.BufferAttribute(new Uint32Array(this.idx), 1)); g.computeBoundingSphere(); return g; }
}

// --- where things go
/**
 * The rock as it is drawn: the same rings, and the same points round each, as rock.js lofts its skin from, and flat between
 * them. The rock's own sum says where the rock would be; this says where its triangles are, which is what a thing has to touch.
 */
let LOFT = new Map(), AROUND = 80;
function drawn(pass, s, th, out = [0, 0, 0]) {
  let m = LOFT.get(pass);
  if (!m) { const around = Math.round(AROUND * (pass.def.around || 1)), rings = [], q = {}; for (let v = 0; v < pass.len;) { rings.push(v); const a = pass.at(v, q); v += clamp((a.w + a.h) * 2.6 / around, 0.02, 0.6); } rings.push(pass.len); LOFT.set(pass, (m = { around, rings, seen: new Map() })); }
  const { around, rings, seen } = m; s = clamp(s, 0, pass.len); let lo = 0, hi = rings.length - 2; while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (rings[mid] <= s) lo = mid; else hi = mid - 1; }
  const f = (((th / TAU) % 1) + 1) % 1 * around, c = Math.min(around - 1, Math.floor(f)), ft = f - c, fs = clamp((s - rings[lo]) / (rings[lo + 1] - rings[lo]), 0, 1);
  const at = (r, k) => { const key = r * 4096 + (k % around); let p = seen.get(key); if (!p) seen.set(key, (p = wallPoint(pass, rings[r], ((k % around) / around) * TAU, []))); return p; };
  const a = at(lo, c), b = at(lo, c + 1), d = at(lo + 1, c), e = at(lo + 1, c + 1);
  for (let k = 0; k < 3; k++) out[k] = ft + fs <= 1 ? a[k] + (b[k] - a[k]) * ft + (d[k] - a[k]) * fs : e[k] + (d[k] - e[k]) * (1 - ft) + (b[k] - e[k]) * (1 - fs);
  return out;
}
const floorAt = (pass, s, u, out = []) => drawn(pass, s, floorTh(pass, s, u), out);
/** The direction round the section at `s` that reaches the floor `u` metres right of the thread. */
function floorTh(pass, s, u) { const a = pass.at(s, {}), c = [0, 0, 0], o = add(a.pos, a.U, a.h / 2); let lo = -Math.PI + 0.06, hi = -0.06; for (let i = 0; i < 22; i++) { const th = (lo + hi) / 2; drawn(pass, s, th, c); if (dot(sub(c, o), a.R) < u) lo = th; else hi = th; } return (lo + hi) / 2; }
/** The direction round the section at `s` that reaches a wall `up` metres above the floor line; `side` is 'left', 'right' or 'roof' (then `u` metres across). */
function wallTh(pass, s, side, up, u = 0) {
  const a = pass.at(s, {}), c = [0, 0, 0]; if (side === 'roof') return Math.PI / 2 - Math.asin(clamp(u / (a.w / 2), -0.95, 0.95));
  let lo = -1.45, hi = 1.45; for (let i = 0; i < 22; i++) { const f = (lo + hi) / 2; drawn(pass, s, side === 'left' ? Math.PI - f : f, c); if (dot(sub(c, a.pos), a.U) < up) lo = f; else hi = f; }
  return side === 'left' ? Math.PI - (lo + hi) / 2 : (lo + hi) / 2;
}
/**
 * A patch of the drawn rock about (s, th): its middle `p`, the way out of the rock `n`, `X` to the right of someone facing it
 * and `Y` up it; `at(a, b, lift)` is the rock a metres along X and b along Y, stood off by `lift`.
 */
function patch(pass, s, th) {
  const q = pass.at(s, {}), p = drawn(pass, s, th, []), o = add(q.pos, q.U, q.h / 2), e = 0.05, eth = e / Math.max(0.15, len(sub(p, o)));
  const ps = sub(drawn(pass, s + e, th, []), drawn(pass, s - e, th, [])).map((v) => v / (2 * e)), pt = sub(drawn(pass, s, th + eth, []), drawn(pass, s, th - eth, [])).map((v) => v / (2 * eth));
  let n = unit(cross(ps, pt)); if (dot(n, sub(o, p)) < 0) n = n.map((v) => -v);
  let X = cross(n, UP).map((v) => -v); X = len(X) < 0.35 ? unit(sub(ps, n.map((v) => v * dot(ps, n)))) : unit(X); const Y = cross(n, X), ks = dot(ps, ps), kt = dot(pt, pt);
  return { p, n, X, Y, s, th, at: (a, b, lift = 0, out = []) => { const v = add(X.map((x) => x * a), Y, b); drawn(pass, s + dot(v, ps) / ks, th + dot(v, pt) / kt, out); out[0] += n[0] * lift; out[1] += n[1] * lift; out[2] += n[2] * lift; return out; } };
}
/** A soft round of shade or soot laid on a patch: `r` metres across and `k` strong in the middle, stretched `tall` times up the patch. */
function blot(skin, pt, r, k, { tall = 1, cx = 0, cy = 0, n = 10, rnd = null } = {}) {
  const p = [...pt.at(cx, cy, 0.004)], dec = [0, 0, k, 0], idx = [];
  for (const [f, a] of [[0.5, 0.62], [1, 0]]) for (let j = 0; j < n; j++) { const th = (j / n) * TAU, w = rnd ? 0.8 + 0.4 * rnd() : 1; p.push(...pt.at(cx + Math.cos(th) * r * f * w, cy + Math.sin(th) * r * f * w * tall, 0.004)); dec.push(0, 0, k * a, 0); }
  for (let j = 0; j < n; j++) { const b = (j + 1) % n; idx.push(0, 1 + j, 1 + b, 1 + j, 1 + n + j, 1 + n + b, 1 + j, 1 + n + b, 1 + b); }
  skin.add(p, dec, idx);
}

/**
 * A shelf of rock standing out of a wall, flat on top: where a thing was put down. The rock is drawn too coarsely to have
 * ledges of its own. Returns the top of it as a patch.
 */
function shelf(soup, pt, wide = 0.3, deep = 0.13) {
  const inn = unit([pt.n[0], 0, pt.n[2]]), X = cross(UP, inn), sd = pt.p[0] * 7.3 + pt.p[2] * 3.1, o = add(pt.p, inn, -0.03), lean = clamp(dot(pt.Y, inn) / Math.max(0.3, pt.Y[1]), -1.2, 1.2);
  // a lump pressed flat above, and below running back into the wall the way the wall itself leans
  soup.add(lump(2, (d) => { const k = 0.8 + 0.4 * noise(d[0] * 1.7 + sd, d[1] * 1.7, d[2] * 1.7 + 4.1), y = d[1] > 0 ? d[1] * 0.012 + (noise(d[0] * 3.1 + sd, 2.2, d[2] * 3.1) - 0.5) * 0.008 * (1 - d[1]) : d[1] * (0.12 + 0.08 * Math.max(0, -d[2])) * k; return [d[0] * wide / 2 * k, y, (d[2] * 0.75 + 0.25) * deep * k + y * (lean + 0.6 * deep / 0.13)]; }), basis(X, UP, inn, o), { kind: STONE, col: [0.82, 0.82, 0.82], mud: 0.3, ao: 0.9, sink: false });
  const top = add(add(o, inn, deep * 0.42), UP, 0.0105);
  return { p: top, n: UP, X, Y: inn, s: pt.s, th: pt.th, at: (a, b, lift = 0, out = []) => { const q = add(add(add(top, X, a), inn, b), UP, lift - 22 * (a * a * 0.2 + b * b) * 0.012); out[0] = q[0]; out[1] = q[1]; out[2] = q[2]; return out; } };
}

// --- bones
/** A long bone along z, `L` long with a shaft `r` thick: two knuckles at each end, or one end snapped off and hollow. */
function longBone(soup, M, rnd, L, r, { snapped = false, col = IVORY, mud = 0.15, sides = 7 } = {}) {
  const end = snapped ? 0.42 + 0.3 * rnd() : 1, ts = (sides < 6 ? [0, 0.04, 0.1, 0.2, 0.5, 0.8, 0.9, 0.96, 1] : [0, 0.025, 0.06, 0.11, 0.2, 0.36, 0.5, 0.64, 0.8, 0.89, 0.94, 0.975, 1]).filter((t) => t <= end), bow = (rnd() - 0.5) * 0.08 * L, turn = rnd() * 3; if (snapped) ts.push(end);
  const near = (t) => Math.min(t, snapped ? 9 : 1 - t) * L, fat = (t) => { const k = near(t); return r * (1 + 1.15 * Math.exp(-(((k - r * 1.3) / (r * 1.7)) ** 2))) * Math.sqrt(clamp(k / (r * 1.3) + 0.3, 0, 1)); };
  soup.add(tube(ts.map((t) => [Math.sin(t * Math.PI) * bow, 0, (t - 0.5) * L]), (t, i) => { const f = fat(ts[i]); return [f, f * 0.86]; }, { sides, caps: snapped ? 1 : 3, tips: [r * 0.3, r * 0.3], shape: (x, y, th, t, i) => { const k = 1 + 0.2 * Math.cos(2 * th + turn) * Math.exp(-((near(ts[i]) / (r * 3)) ** 2)); return [x * k, y * k]; }, jag: snapped ? (i, k) => (i === ts.length - 1 ? (hash(k, i, 7) - 0.3) * r * 2.6 : 0) : null }), M, { kind: BONE, col, mud });
  if (snapped) { const z = (end - 0.5) * L - r * 0.5; soup.add(fan([Math.sin(end * Math.PI) * bow, 0, z - r * 0.8], 7, (k, th) => [Math.sin(end * Math.PI) * bow + Math.cos(th) * r * 0.8, Math.sin(th) * r * 0.7, z]), M, { kind: VOID, col: [0, 0, 0] }); } // marrow long gone
}
/** A rib: an arc in the plane of x and z, from its head at the origin. */
function rib(soup, M, rnd, R, arc, { flatten = 1, lean = 0, mud = 0.15, sides = 5 } = {}) {
  const n = sides < 5 ? 8 : 9, path = []; for (let i = 0; i < n; i++) { const a = (i / (n - 1)) * arc; path.push([R * Math.sin(a) * flatten, lean * (i / (n - 1)) ** 2, R * (1 - Math.cos(a))]); }
  soup.add(tube(path, (t) => [0.0034 + 0.001 * Math.sin(t * Math.PI), (0.0062 - 0.002 * t) * (t < 0.08 ? 1.5 : 1)], { sides, tips: [0.003, 0.004] }), M, { kind: BONE, mud });
}
/** One bone of the back: a drum along z with a blade standing up from it and a wing to each side. */
function vertebra(soup, M, r, { blade = 2.6, wing = 2.4, mud = 0.15, sides = 6 } = {}) {
  const few = sides < 6 ? 3 : 4;
  soup.add(tube(span(-0.8, 0.8, few - 1).map((t) => [0, 0, t * r]), (t) => r * (1 - 0.14 * Math.sin(t * Math.PI)), { sides, tips: [r * 0.1, r * 0.1] }), M, { kind: BONE, mud });
  if (blade) soup.add(tube([[0, r * 0.7, 0], [0, r * (0.9 + blade * 0.5), -r * 0.25], [0, r * (0.9 + blade), -r * 0.6]], (t) => [r * 0.2, r * (0.75 - 0.3 * t)], { sides: few, up: [0, 0, 1], caps: 2 }), M, { kind: BONE, mud });
  if (wing) soup.add(tube([[-r * wing, r * 0.3, 0], [0, r * 0.55, 0], [r * wing, r * 0.3, 0]], (t) => [r * (0.3 + 0.25 * Math.sin(t * Math.PI)), r * 0.22], { sides: few, up: [0, 0, 1] }), M, { kind: BONE, mud });
}
/** Half a lower jaw, lying flat: the blade of it in the plane of x and z, the teeth towards +x. */
function jaw(soup, M, rnd, { mud = 0.2 } = {}) {
  const path = [[0.052, 0, -0.03], [0.026, 0, -0.024], [0.004, 0, -0.008], [-0.002, 0, 0.03], [0.002, 0, 0.07], [0.008, 0, 0.105], [0.013, 0, 0.128]], wide = [0.008, 0.014, 0.019, 0.014, 0.011, 0.007, 0.005];
  soup.add(tube(path, (t, i) => [wide[i], 0.0038], { sides: 6, up: UP, tips: [0.004, 0.004] }), M, { kind: BONE, mud });
  for (let j = 0; j < 6; j++) { const z = 0.022 + j * 0.0105; if (rnd() < 0.2) continue; soup.add(egg(0, 0.0052, 0.004, 0.005), under(M, place([0.013 + 0.0012 * j, 0.0005, z], rnd() * 0.5)), { kind: BONE, col: TOOTH, flat: true, mud: mud * 0.5 }); }
}
/**
 * The skull of a chamois: z to the nose, y to the crown, about 22 cm long. Braincase and snout are one run of rings; the eye
 * sockets and the opening of the nose are black set in a rim of bone; the horns stand up and sweep back, ringed at the root.
 */
function skull(soup, M, rnd, { horns = 1, mud = 0.12 } = {}) {
  // distance along, half the width, half the height, height of the middle
  const st = [[-0.066, 0.012, 0.012, 0.022], [-0.057, 0.03, 0.027, 0.022], [-0.037, 0.04, 0.036, 0.023], [-0.012, 0.043, 0.038, 0.023], [0.012, 0.045, 0.035, 0.02], [0.034, 0.039, 0.031, 0.015], [0.058, 0.03, 0.026, 0.009], [0.088, 0.023, 0.021, 0.004], [0.118, 0.0185, 0.016, 0], [0.143, 0.0145, 0.0115, -0.003], [0.158, 0.01, 0.007, -0.006]];
  const here = (z, k) => { let i = 1; while (i < st.length - 1 && st[i][0] < z) i++; const a = st[i - 1], b = st[i]; return lerp(a[k], b[k], clamp((z - a[0]) / (b[0] - a[0]), 0, 1)); };
  soup.add(tube(st.map((q) => [0, q[3], q[0]]), (t, i) => [st[i][1], st[i][2]], { sides: 14, e: 2.3, tips: [0.004, 0.005], shape: (x, y) => [x * (y < 0 ? 0.88 : 1), y < 0 ? y * 0.62 : y] }), M, { kind: BONE, mud });
  for (const side of [-1, 1]) {
    // the socket: black, a little proud of the bone so that the rim round it hides the join
    const c = [side * 0.0425, 0.031, 0.017], ax = unit([side, 0.22, 0.3]), e1 = unit(cross(ax, UP)), e2 = cross(ax, e1), ring = (r, out) => (k, th) => add(add(add(c, ax, out), e1, Math.cos(th) * r), e2, Math.sin(th) * r * 0.92);
    soup.add(tube(Array.from({ length: 10 }, (_, k) => ring(0.0185, 0.0005)(k, (k / 10) * TAU)), 0.0052, { sides: 5, closed: true, up: ax }), M, { kind: BONE, mud });
    soup.add(fan(add(c, ax, 0.0012), 10, ring(0.017, 0.0032)), M, { kind: VOID, col: [0, 0, 0] });
    // the horn: up from behind the eye, leaning out a little, then hooking back
    const path = [], n = 14, L = 0.21 * horns; let p = [side * 0.017, 0.05, -0.01];
    for (let i = 0; i < n; i++) { const t = i / (n - 1), a = 0.22 + 0.45 * t + 2.0 * step01(0.5, 1, t); path.push(p); p = add(p, [side * 0.16 * (1 - t), Math.cos(a), -Math.sin(a)], L / (n - 1)); }
    soup.add(tube(path, (t) => 0.0128 * (1 - t) ** 0.75 + 0.002, { sides: 7, up: [0, 0, 1], caps: 2, tips: [0, 0.004]}), M, { kind: HORN, col: KERATIN, mud: mud * 0.6 });
    // cheek teeth along the edge of the palate
    for (let j = 0; j < 5; j++) { const z = 0.05 + j * 0.0112; if (rnd() < 0.15) continue; soup.add(egg(0, 0.0045, 0.0062, 0.0054), under(M, place([side * here(z, 1) * 0.6, here(z, 3) - here(z, 2) * 0.62 - 0.0015, z])), { kind: BONE, col: TOOTH, flat: true, mud: mud * 0.5 }); }
  }
  // the nose: open at the front, the thin bones over it long since broken away
  soup.add(sheet(span(0, 1, 5), [-1, 0, 1], (t, v) => { const z = lerp(0.122, 0.157, t), w = 0.001 + 0.0052 * Math.sin(Math.PI * clamp(t * 0.9 + 0.05, 0, 1)) ** 0.7; return [v * w, here(z, 3) + here(z, 2) + 0.0022 - Math.abs(v) * 0.0016, z]; }), M, { kind: VOID, col: [0, 0, 0] });
}

// --- the kinds. Each is built about its own origin on the floor (y up, z the way it faces), and `M` puts it in the cave.
const KINDS = {
  /** A scatter of old bones: `count` of them within `spread` metres. Each lies on the floor where it fell. */
  bones(ctx, def, rnd) {
    const { soup, pass } = ctx, count = clamp(def.count ?? 5 + Math.floor(rnd() * 8), 1, 16), spread = (def.spread ?? 0.42) * (def.size ?? 1), k = def.size ?? 1, order = ['long', 'rib', 'jaw', 'vert', 'snap', 'rib', 'vert', 'long', 'rib', 'vert', 'snap', 'rib'];
    for (let i = 0; i < count; i++) {
      const a = rnd() * TAU, d = Math.sqrt(i ? rnd() : 0.05) * spread, at = ctx.rest(ctx.s + Math.cos(a) * d, ctx.u + Math.sin(a) * d, 0.05), what = order[i % order.length], sunk = rnd();
      const M = (h, tilt = 0.12) => under(ctx.stand(at, rnd() * TAU, [0, h, 0]), place([0, 0, 0], 0, (rnd() - 0.5) * tilt, (rnd() - 0.5) * tilt, k));
      if (what === 'long' || what === 'snap') { const r = 0.0075 + 0.003 * rnd(); longBone(soup, M(r * (0.9 - 1.1 * sunk * sunk), 0.2), rnd, 0.13 + 0.1 * rnd(), r, { snapped: what === 'snap' }); }
      else if (what === 'rib') rib(soup, M(0.004 - 0.004 * sunk), rnd, 0.075 + 0.04 * rnd(), 1.5 + 0.7 * rnd(), { lean: (rnd() - 0.5) * 0.02 });
      else if (what === 'jaw') jaw(soup, M(0.004), rnd);
      else vertebra(soup, under(M(0.009 - 0.006 * sunk, 0.5), place([0, 0, 0], 0, rnd() < 0.5 ? 1.4 : 0, 0)), 0.0095 + 0.003 * rnd());
      ctx.shade(at, 0.07, 0.3);
    }
  },
  /** A horned skull. `pose`: 'side' (lying on its cheek) or 'propped' (set down upright, leaning back by `lean`); `horns` scales them. */
  skull(ctx, def, rnd) {
    const side = rnd() < 0.5 ? -1 : 1, M = def.pose === 'propped' ? place([0, 0.02, 0], 0, -(def.lean ?? 0.3), (rnd() - 0.5) * 0.2) : place([0, 0.036, 0], 0, 0.06, side * (1.25 + 0.2 * rnd()));
    skull(ctx.soup, under(ctx.M, M), rnd, { horns: def.horns ?? 1 }); ctx.shade(ctx.at, 0.16, 0.45);
  },
  /**
   * A whole chamois, a metre of it, lying on its right side where it died: the back along z, the legs folded towards -x, the
   * neck thrown back. What lay underneath is in the mud; the ribs of the upper side still stand, some fallen in.
   */
  skeleton(ctx, def, rnd) {
    const { soup } = ctx, k = def.size ?? 1;
    // the animal's own frame about a point of its middle (height up its back, distance along it): its right side is down, its back towards +x, and each piece is let down onto the floor under it
    const lie = (y, z, lift = 0) => under(ctx.M, place([y, ctx.drop(y * k, z * k) / k + 0.034 + lift, z], 0, 0, -Math.PI / 2 + 0.05));
    // the back: from the rump, along the loins and the chest, and up the neck. (height of the back, distance along)
    const line = [[0, -0.37], [0.018, -0.24], [0.03, -0.08], [0.028, 0.06], [0.012, 0.16], [0.05, 0.235], [0.115, 0.29], [0.19, 0.315]], pts = [];
    for (let i = 0; i < line.length - 1; i++) { const a = line[i], b = line[i + 1], n = Math.round(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.03); for (let j = 0; j < n; j++) pts.push([0.004 * Math.sin(pts.length * 1.7), lerp(a[0], b[0], j / n), lerp(a[1], b[1], j / n)]); }
    pts.forEach((p, i) => {
      if (rnd() < 0.06) return; const q = pts[Math.min(pts.length - 1, i + 1)], o = pts[Math.max(0, i - 1)], chest = p[2] > -0.07 && p[2] < 0.165, neck = p[2] > 0.17, here = lie(p[1], p[2]), d = unit(sub(q, o));
      vertebra(soup, under(under(here, along([p[0] - d[0] * 0.01, -d[1] * 0.01, -d[2] * 0.01], [p[0] + d[0] * 0.01, d[1] * 0.01, d[2] * 0.01], UP)), place([0, 0, 0], 0, (rnd() - 0.5) * 0.3, (rnd() - 0.5) * 0.5)), neck ? 0.0135 : 0.0125, { blade: chest ? 3.2 : neck ? 0.8 : 2, wing: chest ? 1.2 : neck ? 1.6 : 2.6, sides: 5 });
      if (!chest) return;
      // a rib from each bone of the chest on the side that is uppermost: out, over and down to where the breastbone was, swept back a little. Some have fallen in.
      const f = (p[2] + 0.07) / 0.235, R = 0.1 + 0.035 * Math.sin(f * Math.PI), fallen = rnd() < 0.3, ph = (rnd() - 0.5) * 0.25, hang = (x) => basis([-Math.cos(ph), -Math.sin(ph), 0], [0, 0, -1], [Math.sin(ph), -Math.cos(ph), 0], [x, -0.004, 0]);
      rib(soup, under(here, hang(-0.008)), rnd, R, fallen ? 1.6 : 1.75 + 0.25 * rnd(), { flatten: fallen ? 0.14 : 0.45 + 0.25 * rnd(), lean: 0.025 + 0.04 * rnd(), sides: 4 });
      if (i % 2) rib(soup, under(here, hang(0.014)), rnd, R * 1.06, 1.7, { flatten: 0.06, lean: 0.06 + 0.03 * rnd(), mud: 0.35, sides: 4 }); // and one of those it lay on, showing between them
    });
    // the hips and the shoulder blade
    for (const [x, y, z, rz] of [[-0.03, -0.015, -0.385, 0.5], [0.012, -0.02, -0.38, -0.4]]) soup.add(lump(1, (d) => [d[0] * 0.007 * (1 + 0.6 * d[2]) + 0.012 * d[2] * d[2], d[1] * 0.036 * (1 - 0.35 * d[2]), d[2] * 0.078 + 0.014 * d[1] * d[1]]), under(lie(y, z), place([x, 0, 0], 0, 0.35, rz)), { kind: BONE, mud: 0.2 });
    soup.add(sheet([0, 0.5, 1], [0, 0.5, 1], (u, v) => [-0.05 + 0.012 * v, -0.125 * v + (u - 0.5) * 0.012 * v, (u - 0.5) * (0.09 - 0.068 * v) + 0.03 * v]), lie(0.03, 0.1), { kind: BONE, mud: 0.2 });
    // the legs, folded as they lay, all of them fallen to the floor: (height, distance along) of shoulder or hip, then each joint
    const legs = [[[-0.03, 0.13], [-0.14, 0.07], [-0.27, 0.125], [-0.21, 0.0]], [[-0.035, 0.17], [-0.15, 0.135], [-0.25, 0.225], [-0.335, 0.13]], [[-0.03, -0.33], [-0.145, -0.215], [-0.265, -0.33], [-0.315, -0.19]], [[-0.04, -0.37], [-0.17, -0.29], [-0.25, -0.43], [-0.375, -0.36]]];
    legs.forEach((leg, li) => { for (let j = 0; j < 3; j++) { if (rnd() < 0.08) continue; const r = j === 2 ? 0.0068 : 0.009, a = leg[j], b = leg[j + 1], my = (a[0] + b[0]) / 2, mz = (a[1] + b[1]) / 2, down = 0.034 - r * (li % 2 ? 1.6 : 0.5); longBone(soup, under(lie(my, mz), along([down, a[0] - my, a[1] - mz], [down + (rnd() - 0.5) * 0.008, b[0] - my, b[1] - mz], [1, 0, 0])), rnd, Math.hypot(b[0] - a[0], b[1] - a[1]) * 0.97, r, { mud: 0.25, sides: 5 }); } });
    // the head at the end of the neck, on its cheek, the horns back over the shoulder
    skull(soup, under(ctx.M, place([0.255, 0.038 + ctx.drop(0.255 * k, 0.34 * k) / k, 0.34], 1.2, 0.05, -1.25)), rnd, { horns: def.horns ?? 1 });
    for (const z of [-0.3, -0.1, 0.1, 0.3]) ctx.shade(ctx.rest(ctx.s + z * k * Math.cos(def.yaw ?? 0), ctx.u - z * k * Math.sin(def.yaw ?? 0)), 0.26, 0.4);
  },
  /** A miner's carbide lamp: `pose` 'side' (fallen over) or 'stood'. Give it `wall` and `up` to stand it on a ledge. */
  lamp(ctx, def, rnd) {
    const { soup } = ctx, stood = (def.pose ?? (def.wall ? 'stood' : 'side')) === 'stood', M = under(ctx.M, stood ? place([0, -0.004, 0], 0, 0.07 * (rnd() - 0.5), 0.1 * (rnd() - 0.3)) : under(place([0, 0.031, 0], 0, 0.04, Math.PI / 2 - 0.06), place([0, 0, 0], 2.3, 0, 0)));
    const dent = [rnd() * TAU, 0.3 + 0.4 * rnd(), rnd() * TAU, 0.2 + 0.6 * rnd()], bash = (x, y, th, t) => { const k = 1 - 0.1 * Math.max(0, Math.cos(th - dent[0])) ** 6 * Math.exp(-(((t - dent[1]) / 0.2) ** 2)) - 0.07 * Math.max(0, Math.cos(th - dent[2])) ** 4 * Math.exp(-(((t - dent[3]) / 0.25) ** 2)); return [x * k, y * k]; };
    const turn = (prof, o = {}) => tube(prof.map((q) => [o.x || 0, q[0], 0]), (t, i) => prof[i][1], { sides: 14, up: [0, 0, 1], shape: bash, ...o });
    // the carbide pot, the band where it screws on, the water tank over it and its cap
    soup.add(turn([[0, 0.03], [0.004, 0.036], [0.056, 0.036], [0.058, 0.0395], [0.069, 0.0395], [0.071, 0.035]]), M, { kind: BRASS, col: METAL });
    soup.add(turn([[0.071, 0.033], [0.118, 0.033], [0.129, 0.027], [0.135, 0.015]]), M, { kind: BRASS, col: METAL });
    soup.add(turn([[0.134, 0.0085], [0.146, 0.0085]], { x: 0.011, sides: 7, shape: null }), M, { kind: BRASS, col: METAL, ao: 0.8 });
    soup.add(tube([[-0.012, 0.134, 0], [-0.012, 0.155, 0], [-0.012, 0.157, 0.012]], 0.0024, { sides: 4, up: [1, 0, 0] }), M, { kind: IRON, col: RUST });
    // the reflector on its stalk, its rim rolled, the jet in the middle of it
    const c = [0, 0.104, 0.05], ax = unit([0, 0.2, 1]), e1 = [1, 0, 0], e2 = cross(ax, e1), R = 0.05, dish = (r, th, out = 0) => add(add(add(c, ax, 0.019 * (r / R) ** 2 + out), e1, Math.cos(th) * r), e2, Math.sin(th) * r);
    soup.add(tube([[0, 0.1, 0.028], c], 0.0065, { sides: 6, up: UP, caps: 0 }), M, { kind: BRASS, col: METAL, ao: 0.7 });
    soup.add(sheet(span(0, TAU, 12), [0.006, 0.02, 0.035, 0.045, R], (th, r) => [...dish(r * (1 - 0.06 * Math.max(0, Math.cos(th - dent[0])) ** 4), th), th, r, 0.55 + 0.45 * r / R]), M, { kind: BRASS, col: [0.34, 0.33, 0.26] });
    soup.add(tube(Array.from({ length: 12 }, (_, k) => dish(R, (k / 12) * TAU)), 0.0024, { sides: 4, closed: true, up: ax }), M, { kind: BRASS, col: METAL });
    soup.add(tube([c, add(c, ax, 0.015)], (t) => 0.0034 - 0.001 * t, { sides: 5, up: UP }), M, { kind: BONE, col: [0.42, 0.4, 0.35] });
    // the hook it hung from
    soup.add(tube([[0, 0.112, -0.031], [0, 0.128, -0.04], [0, 0.16, -0.046], [0, 0.195, -0.04], [0, 0.222, -0.028], [0, 0.236, -0.011], [0, 0.233, 0.004], [0, 0.219, 0.008]], 0.0023, { sides: 5, up: [1, 0, 0] }), M, { kind: IRON, col: RUST });
    ctx.shade(ctx.at, 0.11, 0.45);
  },
  /** One hobnailed boot on its side, the leg of it fallen in. */
  boot(ctx, def, rnd) {
    const { soup } = ctx, M = under(ctx.M, under(place([0, 0.05, 0], 0, 0.05 * (rnd() - 0.5), -1.4 + 0.2 * rnd()), place([0, -0.012, 0])));
    // the outline of the sole: (distance along, half the width, how far the toe has curled up, height of the upper)
    const st = [[-0.09, 0.008, 0, 0.02], [-0.083, 0.022, 0, 0.044], [-0.066, 0.031, 0, 0.058], [-0.03, 0.034, 0, 0.066], [0.0, 0.031, 0, 0.062], [0.05, 0.039, 0.002, 0.051], [0.1, 0.0465, 0.009, 0.04], [0.145, 0.042, 0.022, 0.033], [0.175, 0.027, 0.034, 0.025], [0.188, 0.009, 0.04, 0.012]];
    soup.add(tube(st.map((q) => [0, 0.022 + q[2], q[0]]), (t, i) => [st[i][1], 0.0075], { sides: 10, e: 5, tips: [0.002, 0.002] }), M, { kind: LEATHER, col: [0.024, 0.018, 0.014], mud: 0.25 });
    soup.add(tube(st.slice(0, 5).map((q, i) => [0, 0.0105, i === 4 ? -0.022 : q[0]]), (t, i) => [st[i][1], 0.0105], { sides: 10, e: 6, tips: [0.002, 0] }), M, { kind: LEATHER, col: [0.022, 0.016, 0.012], mud: 0.3 });
    soup.add(tube(st.map((q) => [0, 0.029 + q[2], q[0]]), (t, i) => [st[i][1] * 0.93, st[i][3]], { sides: 12, e: 2.3, tips: [0.003, 0.004], shape: (x, y, th, t) => [x * (1 + 0.04 * Math.sin(t * 31 + th * 2)), (y < 0 ? y * 0.08 : y) * (1 + 0.07 * Math.sin(t * 43 + 3 * th) * step01(0.2, 0.5, 1 - t))] }), M, { kind: LEATHER, col: HIDE, mud: 0.1 });
    // the leg: short, slumped over forward and to one side and gone flat, laced up the front once, its mouth open and black
    const leg = [[0, 0.058, -0.03], [0.004, 0.088, -0.03], [0.012, 0.115, -0.024], [0.024, 0.138, -0.014], [0.036, 0.154, -0.004], [0.039, 0.158, -0.002]], wide = [[0.034, 0.05], [0.033, 0.048], [0.03, 0.047], [0.025, 0.048], [0.02, 0.05], [0.022, 0.052]];
    soup.add(tube(leg, (t, i) => wide[i], { sides: 12, up: [0, 0, 1], caps: 0, shape: (x, y, th, t) => { const k = 1 + 0.13 * Math.sin(t * 15 + 2 * Math.sin(th * 2 + t * 5)) * step01(0, 0.25, t) + 0.06 * Math.sin(3 * th + t * 9); return [x * k, y * k]; } }), M, { kind: LEATHER, col: HIDE, mud: 0.1 });
    const top = leg[4], T = unit(sub(leg[5], leg[3])), B = unit(sub([0, 0, 1], T.map((v) => v * T[2]))), A = cross(T, B);
    soup.add(fan(add(top, T, -0.024), 10, (k, th) => add(add(add(top, T, -0.008), B, Math.cos(th) * 0.044), A, Math.sin(th) * 0.016)), M, { kind: VOID, col: [0, 0, 0] });
    // the slit down the front where the laces were, and the tongue lolling out of it
    soup.add(sheet([-1, 0, 1], span(0, 1, 5), (u, v) => { const q = lerp(1, 4.2, v), i = Math.floor(q), f = q - i, c = leg[i].map((a, j) => lerp(a, leg[Math.min(5, i + 1)][j], f)), w = lerp(wide[i][1], wide[Math.min(5, i + 1)][1], f); return [c[0] + u * 0.006 * (0.4 + v), c[1], c[2] + w * 1.03 - Math.abs(u) * 0.003]; }), M, { kind: VOID, col: [0.003, 0.003, 0.003] });
    soup.add(sheet([-1, 0, 1], [0, 0.5, 1], (u, v) => [top[0] + u * 0.016 + 0.01 * v, top[1] + 0.03 * v - 0.012, top[2] + 0.046 + 0.02 * v * v - Math.abs(u) * 0.006]), M, { kind: LEATHER, col: HIDE.map((v) => v * 1.3), mud: 0.1 });
    // the nails: round the edge of the sole and in a horseshoe on the heel
    const nail = (x, y, z) => soup.add(egg(0, 0.0042, 0.0034, 0.0042), under(M, place([x, y, z], 0.6)), { kind: IRON, col: RUST, flat: true });
    for (let z = -0.004; z < 0.18; z += 0.0165) { const q = st.findIndex((a) => a[0] > z), a = st[q - 1], b = st[q], f = (z - a[0]) / (b[0] - a[0]), w = lerp(a[1], b[1], f) - 0.007, y = 0.0145 + lerp(a[2], b[2], f); for (const s of [-1, 1]) if (rnd() > 0.18) nail(s * w, y, z); if (z > 0.05 && z < 0.15 && rnd() > 0.3) nail((rnd() - 0.5) * 0.02, y, z + 0.006); }
    for (let k = 0; k < 7; k++) { const a = Math.PI * (0.08 + 0.84 * k / 6); if (rnd() > 0.15) nail(Math.cos(a) * 0.024, 0, -0.058 - Math.sin(a) * 0.022); }
    ctx.shade(ctx.at, 0.16, 0.45);
  },
  /** Two or three candle ends (`count`) in their own wax, and the soot they left on the rock above. On a ledge with `wall` and `up`, else on the floor. */
  candle(ctx, def, rnd) {
    const { soup, skin, pt } = ctx, count = clamp(def.count ?? 2 + Math.floor(rnd() * 2), 1, 4), k = def.size ?? 1, Y = pt.n[1] > 0.3 ? unit(add(UP, pt.n, 0.25)) : UP, X = unit(cross(Y, pt.n[1] > 0.9 ? [0, 0, 1] : pt.n)), Z = cross(X, Y);
    for (let j = 0; j < count; j++) {
      const a = (j - (count - 1) / 2) * 0.062 * k + (rnd() - 0.5) * 0.012, b = (rnd() - 0.5) * 0.03, h = (0.022 + 0.075 * rnd() * rnd()) * k, r = 0.014 * k, o = pt.at(a, b, 0.004), lobes = [rnd() * 6, rnd() * 6, 0.75 + 0.5 * rnd()];
      // the pool: wax run out over the rock and set, following its shape
      const pool = sheet(span(0, TAU, 10), [0, 0.45, 0.8, 1], (th, f) => { const R = (0.04 + 0.014 * Math.sin(th * 2 + lobes[0]) + 0.009 * Math.sin(th * 3 + lobes[1])) * lobes[2] * k, q = pt.at(a + Math.cos(th) * R * f, b + Math.sin(th) * R * f, 0.0015 + 0.006 * k * (1 - f * f)); return [q[0], q[1], q[2], th, f, 0.55 + 0.45 * f]; });
      soup.add(pool, M4(), { kind: WAX, col: TALLOW, bias: 0.012, mud: 0.12, sink: false });
      // the stub, fatter at the foot where it has run, a hollow in the top and the black thread of the wick
      const lean = [(rnd() - 0.5) * 0.25, 1, (rnd() - 0.5) * 0.25], B = under(basis(X, Y, Z, o), M4());
      soup.add(tube([[0, 0, 0], [lean[0] * h * 0.3, h * 0.3, lean[2] * h * 0.3], [lean[0] * h * 0.8, h * 0.8, lean[2] * h * 0.8], [lean[0] * h, h, lean[2] * h], [lean[0] * h, h - 0.002 * k, lean[2] * h]], (t, i) => r * [1.55, 1.12, 1, 0.94, 0.45][i], { sides: 8, up: [0, 0, 1], caps: 2, tips: [0, -0.002 * k], shape: (x, y, th, t) => { const q = 1 + 0.12 * Math.sin(th * 3 + lobes[0]) * (1 - t) + 0.06 * Math.sin(th * 5 + lobes[1]); return [x * q, y * q]; } }), B, { kind: WAX, col: TALLOW, bias: 0.006, mud: 0.05, sink: false });
      soup.add(tube([[lean[0] * h, h - 0.003 * k, lean[2] * h], [lean[0] * h + 0.001, h + 0.004 * k, lean[2] * h], [lean[0] * h + 0.004 * k, h + 0.007 * k, lean[2] * h + 0.001]], 0.0011 * k, { sides: 3, up: [0, 0, 1] }), B, { kind: VOID, col: [0.004, 0.004, 0.004], bias: 0.006, sink: false });
    }
    // soot on the rock over them, where the flames stood for hours
    if (ctx.wall) { const over = patch(ctx.pass, pt.s, wallTh(ctx.pass, pt.s, ctx.wall, ctx.up + 0.2 * k)); blot(skin, over, 0.12 * k, def.soot ?? 0.8, { tall: 1.8, rnd }); blot(skin, over, 0.06 * k, (def.soot ?? 0.8) * 0.9, { tall: 1.6, cy: -0.07 * k, rnd }); }
    ctx.shade(pt, 0.06 * k, 0.3);
  },
  /** A cairn: four or five stones (`stones`) one on another, each smaller than the one under it. Someone stood here and built it. */
  cairn(ctx, def, rnd) {
    const { soup } = ctx, n = clamp(def.stones ?? 4 + Math.floor(rnd() * 2), 2, 7); let y = -0.02, w = 0.12 + 0.035 * rnd(), ox = 0, oz = 0;
    for (let j = 0; j < n; j++) {
      const last = j === n - 1, t = (0.03 + 0.028 * rnd()) * (last ? 1.2 : 1), sx = w * (0.8 + 0.45 * rnd()), sz = w * (0.6 + 0.3 * rnd()), sd = rnd() * 90;
      // a slab broken from a bed: flat above and below, its edge whatever the break left
      const stone = lump(1, (d) => { const edge = 0.6 + 0.8 * noise(d[0] * 1.9 + sd, 3.3, d[2] * 1.9); return [d[0] * sx * edge, Math.sign(d[1]) * Math.abs(d[1]) ** (last ? 0.9 : 0.45) * t * (0.75 + 0.5 * noise(d[0] * 2.3 + sd, 5.5, d[2] * 2.3)), d[2] * sz * edge]; });
      soup.add(stone, under(ctx.M, place([ox, y + t, oz], rnd() * TAU, (rnd() - 0.5) * 0.2, (rnd() - 0.5) * 0.2)), { kind: STONE, col: [0.58 + 0.24 * rnd(), 0, 0].map((v, k, q) => q[0] * (1 + 0.04 * (k - 1) * (rnd() - 0.5))), flat: true, mud: 0.22, ao: 1 - 0.15 * (n - 1 - j) / n });
      y += t * (1.5 + 0.3 * rnd()); w *= 0.66 + 0.26 * rnd(); ox += (rnd() - 0.5) * w * 0.5; oz += (rnd() - 0.5) * w * 0.5;
    }
    ctx.shade(ctx.at, 0.24, 0.5);
  },
  /** A rotten end of hemp rope, `length` metres of it, on a rusted peg driven into the `wall` at `up` metres. */
  rope(ctx, def, rnd) {
    const { soup, pt, pass } = ctx, L = def.length ?? 0.45, k = def.size ?? 1, r = 0.0092 * k, over = Math.hypot(pt.n[0], pt.n[2]) < 0.3, inn = over ? pass.at(pt.s, {}).R.slice() : unit([pt.n[0], 0, pt.n[2]]), sideways = cross(UP, inn), B = over ? basis(sideways, inn, [0, -1, 0], pt.p) : basis(sideways, UP, inn, pt.p); // from a roof it hangs clear
    // the peg: a flat blade in a crack, and the ring through its eye
    soup.add(tube([[0, 0.002, -0.03], [0, 0, 0.012], [0, -0.003, 0.03]], (t) => [0.0042, 0.012 - 0.003 * t], { sides: 4, up: UP }), B, { kind: IRON, col: RUST, sink: false });
    soup.add(tube(Array.from({ length: 10 }, (_, j) => { const a = (j / 10) * TAU; return [0, -0.021 + Math.cos(a) * 0.021, 0.032 + Math.sin(a) * 0.021]; }), 0.0042, { sides: 5, closed: true, up: [1, 0, 0] }), B, { kind: IRON, col: RUST, sink: false });
    // the rope: knotted through the ring, hanging against the rock, kinked where it lay coiled for years
    const top = over ? add(pt.p, UP, -0.075) : add(add(pt.p, inn, 0.032), UP, -0.04), path = [], n = Math.max(8, Math.round(L / 0.022)), c = [0, 0, 0], q = pass.at(pt.s, {}), sway = [rnd() * 6, rnd() * 6, 0.012 + 0.014 * rnd()]; let out = 0;
    for (let j = 0; j <= n; j++) {
      const d = (j / n) * L, y = top[1] - d; if (!over) { drawn(pass, pt.s, wallTh(pass, pt.s, ctx.wall, dot(sub([top[0], y, top[2]], q.pos), q.U)), c); out = Math.max(out * 0.8, dot(sub(c, top), inn) + r + 0.003, 0); } // it cannot hang inside the rock: where the wall comes out to meet it, it lies on the wall
      path.push(add(add([top[0], y, top[2]], inn, out), sideways, Math.sin(d * 9 + sway[0]) * sway[2] * step01(0, 0.15, d) + Math.sin(d * 23 + sway[1]) * 0.004));
    }
    soup.add(tube(path, (t) => r * (1 - 0.25 * step01(0.8, 1, t)), { sides: 6, up: inn, caps: 0 }), M4(), { kind: HEMP, col: ROPE, sink: false });
    soup.add(lump(1, (d) => [d[0] * r * 2.1, d[1] * r * 1.7, d[2] * r * 1.9 * (1 + 0.3 * d[0] * d[1])]), place(add(top, UP, 0.004)), { kind: HEMP, col: ROPE, sink: false });
    // the end: the three strands come apart and each goes its own way
    const end = path[n], ex = [sideways, inn];
    for (let j = 0; j < 4; j++) { const a = (j / 4) * TAU + rnd(), l = (0.035 + 0.05 * rnd()) * k, o = [Math.cos(a), Math.sin(a) * 0.5 + 0.4]; soup.add(tube(span(0, 1, 4).map((t) => add(add(add(end, UP, -t * l), ex[0], o[0] * t * t * l * 0.5), ex[1], o[1] * t * t * l * 0.4)), (t) => r * (0.5 - 0.3 * t), { sides: 4, up: inn, caps: 2 }), M4(), { kind: HEMP, col: ROPE.map((v) => v * 1.25), sink: false }); }
    if (!over) blot(ctx.skin, pt, 0.07, 0.5, { cy: -0.03, tall: 1.6 }); // rust has run down the rock from the peg
  },
  /** Soot writing on the rock: `text` in capitals and figures `height` metres tall, `faint` (0..1) how much of it is left. */
  mark(ctx, def, rnd) { ctx.marks.push({ text: String(def.text ?? '').toUpperCase().slice(0, 14), pt: ctx.pt, h: (def.height ?? 0.15) * (def.size ?? 1), faint: def.faint ?? 0.9, seed: (def.seed ?? 1) + 17 }); },
  /**
   * Ds Tor. A doorway cut square into the end of a passage and shut with one slab of black stone. Faces back along the passage
   * from `s`. `width` and `height` of the opening; `gap` under the slab; `u` to set it off the thread.
   */
  door(ctx, def) {
    const { soup, pass } = ctx, a = pass.at(ctx.s, {}), u = ctx.u, hw = (def.width ?? 0.9) / 2, H = def.height ?? 1.9, gap = def.gap ?? 0.085, m = 0.09, d1 = 0.035, sh = 0.02, zs = -0.055, thick = 0.11, deep = 3.6;
    const Z = unit([-a.T[0], 0, -a.T[2]]), X = cross(UP, Z), q = []; let y0 = -1e9;
    for (const d of [0.14, 0.3, 0.5]) for (const x of [-0.4, 0, 0.4]) y0 = Math.max(y0, floorAt(pass, ctx.s - d, u + x, q)[1]); // the sill stands just clear of the highest of the floor before it
    const O = add(add(a.pos, a.R, u), UP, y0 + 0.012 - a.pos[1]), M = basis(X, UP, Z, O), wob = (x, y) => (noise(x * 9 + 3, y * 9, 1.5) - 0.5) * 0.004, was = soup.ground; soup.ground = null;
    const face = (x, y, z, ao = 1, gl = 0) => [x, y, z, x, y, ao, gl], dressed = { kind: DRESSED, col: [1, 1, 1] };
    // the rock about the doorway, dressed flat for a hand's breadth
    for (const s of [-1, 1]) soup.add(sheet([hw, hw + m * 0.5, hw + m], span(-0.3, H + m, 14), (x, y) => face(s * x, y, wob(s * x, y), 0.9)), M, dressed);
    soup.add(sheet(span(-hw, hw, 8), [H, H + m * 0.5, H + m], (x, y) => face(x, y, wob(x, y), 0.9)), M, dressed);
    // the frame: back a little way, a shoulder for the slab to close against, and back again beside it
    const lit = (y) => 0.5 * Math.exp(-y / 0.05), jamb = (x0, x1, z0, z1, ao) => { for (const s of [-1, 1]) soup.add(sheet([0, 1], [0, 0.03, 0.09, 0.3, H * 0.5, H], (t, y) => [s * lerp(x0, x1, t), Math.min(y, H - (hw - lerp(x0, x1, t))), lerp(z0, z1, t), lerp(z0, z1, t) + s * lerp(x0, x1, t), y, lerp(ao, ao * 0.7, t), z1 < d1 * -1.01 ? lit(y) * t : 0]), M, { ...dressed, glow: 1 }); soup.add(sheet(span(-x0, x0, 4), [0, 1], (x, t) => [clamp(x, -lerp(x0, x1, t), lerp(x0, x1, t)), H - (hw - lerp(x0, x1, t)), lerp(z0, z1, t), x, lerp(z0, z1, t), lerp(ao, ao * 0.7, t)]), M, dressed); };
    jamb(hw, hw, 0, -d1, 0.85); jamb(hw, hw - sh, -d1, -d1, 0.7); jamb(hw - sh, hw - sh, -d1, zs - thick, 0.5);
    // the slab: one stone, its edge eased, standing a hand's width clear of the sill
    const ws = hw - sh - 0.003, top = H - sh - 0.003, c = 0.005, ys = [gap + c, gap + 0.03, gap + 0.1, gap + 0.3, top * 0.5, top - c], foot = (y) => 0.5 * Math.exp(-(y - gap) / 0.028);
    soup.add(sheet([-ws + c, -ws * 0.5, 0, ws * 0.5, ws - c], ys, (x, y) => face(x, y, zs, 1, foot(y))), M, { kind: SLAB, col: BLACK, glow: 1 });
    for (const s of [-1, 1]) soup.add(sheet([0, 1], ys, (t, y) => [s * (ws - c + c * t), y, zs - c * t, s * (ws - c + c * t), y, 1, foot(y)]), M, { kind: SLAB, col: BLACK, glow: 1 });
    soup.add(sheet(span(-ws + c, ws - c, 4), [0, 1], (x, t) => face(x, top - c + c * t, zs - c * t)), M, { kind: SLAB, col: BLACK });
    soup.add(sheet(span(-ws + c, ws - c, 4), [0, 1, 2], (x, t) => [x, t ? gap : gap + c, t === 2 ? zs - thick : t ? zs - c : zs, x, gap - t * 0.01, 1, t === 2 ? 2.2 : t ? 1 : 0.45]), M, { kind: SLAB, col: BLACK, glow: 1 });
    soup.add(sheet([-hw + sh, hw - sh], [gap + 0.002, H - sh], (x, y) => [x, y, zs - 0.03]), M, { kind: VOID, col: [0, 0, 0] }); // what shows in the joint round the slab: nothing
    // the sill, and the floor that runs on under the slab: the lamp finds a little of it, and then nothing
    soup.add(sheet([-hw - m, -hw, -hw + 0.06, 0, hw - 0.06, hw, hw + m], [0.1, 0.045, 0], (x, z) => [x, wob(x, z * 3) * 0.5, z, x, z, 0.9, Math.abs(x) < hw ? 0.5 * Math.exp(-z / 0.045) : 0]), M, { ...dressed, glow: 1 });
    soup.add(sheet([-hw - m, hw + m], [0, -0.4], (x, y) => [x, y, 0.1, x, y, 0.8]), M, dressed);
    soup.add(sheet([-hw, -hw + 0.06, 0, hw - 0.06, hw], [0, zs], (x, z) => [x, 0, z, x, z, 0.8, 0.5 + 0.5 * (z / zs)]), M, { ...dressed, glow: 1 });
    soup.add(sheet([-hw + sh, 0, hw - sh], [zs, zs - thick, -0.4, -0.9, -1.8, -deep], (x, z) => [x, 0, z, x, z, Math.exp((z - zs) / 0.22), 1 + 1.2 * step01(zs, -deep, z) + 1.6 * step01(zs, zs - 0.25, z)]), M, { kind: SLAB, col: BLACK, glow: 1 });
    for (const s of [-1, 1]) soup.add(sheet([zs - thick, -deep], [0, 0.6], (z, y) => [s * (hw - sh), y, z, z, y, 0, y ? 0 : 0.5]), M, { kind: VOID, col: [0, 0, 0], glow: 1 });
    soup.add(sheet([-hw + sh, hw - sh], [0, 0.12, 0.6], (x, y) => [x, y, -deep, x, y, 0, y > 0.3 ? 0 : y ? 5 : 8]), M, { kind: VOID, col: [0, 0, 0], glow: 1 });
    // the living rock round all of it: standing a little proud of the dressed face, rougher and nearer the further from the door
    const far = (x, y) => Math.max(Math.abs(x) - hw - m, y - H - m, 0), rough = (x, y) => { const d = far(x, y); return 0.014 + 0.02 * noise(x * 7, y * 7, 4.4) + (0.03 + 0.34 * d) * step01(0, 0.5, d) * (0.3 + 1.4 * noise(x * 2.3 + 9, y * 2.3, 7.7)) + 0.05 * step01(0.05, 0.3, d) * noise(x * 6 + 2, y * 6, 1.1); };
    const lines = (lo, hi, marks, off) => { const out = [...marks]; for (let v = lo; v <= hi + 1e-6;) { if (!marks.some((k) => Math.abs(k - v) < 0.04)) out.push(v); v += 0.075 + 0.09 * step01(0.1, 0.9, off(v)); } return out.sort((p, r) => p - r); };
    const xs = lines(-a.w / 2 - 0.95, a.w / 2 + 0.95, [-hw - m, hw + m], (v) => Math.abs(v) - hw - m), ys2 = lines(-0.3, Math.max(a.h, H) + 0.95, [H + m], (v) => v - H - m), wall = sheet(xs, ys2, (x, y) => [x, y, rough(x, y), x, y, clamp(1 - far(x, y) * 0.25, 0.6, 1) * (far(x, y) < 0.02 ? 0.75 : 1)]);
    wall.i = wall.i.filter((_, k) => { const t = k - (k % 3), cx = (wall.p[wall.i[t] * 3] + wall.p[wall.i[t + 1] * 3] + wall.p[wall.i[t + 2] * 3]) / 3, cy = (wall.p[wall.i[t] * 3 + 1] + wall.p[wall.i[t + 1] * 3 + 1] + wall.p[wall.i[t + 2] * 3 + 1]) / 3; return Math.abs(cx) > hw + m || cy > H + m; });
    soup.add(wall, M, { kind: STONE, col: [1, 1, 1] });
    // the step between the two, as the chisel left it
    const edge = [...ys2.filter((y) => y <= H + m + 1e-6).map((y) => [-hw - m, y]), ...xs.filter((x) => Math.abs(x) < hw + m - 1e-6).map((x) => [x, H + m]), ...ys2.filter((y) => y <= H + m + 1e-6).reverse().map((y) => [hw + m, y])];
    soup.add(sheet(edge.map((_, k) => k), [0, 1], (k, t) => { const [x, y] = edge[k]; return [x, y, t ? rough(x, y) : 0, x + y, t * 0.03, t ? 0.75 : 0.5]; }), M, { kind: STONE, col: [1, 1, 1] });
    // light from under the slab, on the floor of the cave before it
    const g = ctx.glow, n0 = g.pos.length / 3, half = Math.min(0.8, a.w / 2 - 0.06), gx = span(-half, half, 10), gz = [0.1, 0.16, 0.24, 0.34, 0.46, 0.62, 0.82, 1.1];
    for (const z of gz) for (const x of gx) { const p = floorAt(pass, ctx.s - z, u + x, []); g.pos.push(p[0], Math.max(p[1], z < 0.12 ? O[1] - 0.02 : -1e9), p[2]); g.dec.push(x, z, 0.36 * Math.exp(-(z - 0.1) / 0.3) * step01(hw + 0.12 + z * 0.55, hw - 0.1 + z * 0.2, Math.abs(x)) * step01(half, half - 0.2, Math.abs(x)) * step01(1.1, 0.6, z), 0); }
    for (let b = 0; b < gz.length - 1; b++) for (let i = 0; i < gx.length - 1; i++) { const k = n0 + b * gx.length + i; g.idx.push(k, k + 1, k + gx.length, k + 1, k + gx.length + 1, k + gx.length); }
    soup.ground = was; ctx.info.door = { y: O[1], size: 0.5 * Math.sqrt(a.w * a.h) };
  },
};

// --- a hand for the writing: capitals and figures as strokes on a grid four wide and six high, each point a pair of digits
const GLYPHS = { 0: '10 01 05 16 36 45 41 30 10', 1: '14 26 20', 2: '05 16 36 45 44 00 40', 3: '05 16 36 45 44 33 42 41 30 10 01|13 33', 4: '30 36 02 42', 5: '46 06 03 33 42 41 30 10 01', 6: '36 16 05 01 10 30 41 42 33 03', 7: '06 46 10', 8: '13 04 05 16 36 45 44 33 13 02 01 10 30 41 42 33', 9: '43 13 04 05 16 36 45 41 30 10',
  A: '00 26 40|12 32', B: '00 06 36 45 44 33 03|33 42 41 30 00', C: '45 36 16 05 01 10 30 41', D: '00 06 26 45 41 20 00', E: '46 06 00 40|03 33', F: '46 06 00|03 33', G: '45 36 16 05 01 10 30 41 43 23', H: '00 06|40 46|03 43', I: '20 26', J: '36 31 20 10 01', K: '00 06|46 03 40', L: '06 00 40', M: '00 06 23 46 40', N: '00 06 40 46', O: '10 01 05 16 36 45 41 30 10', P: '00 06 36 45 44 33 03', Q: '10 01 05 16 36 45 41 30 10|22 40', R: '00 06 36 45 44 33 03|23 40', S: '45 36 16 05 04 13 33 42 41 30 10 01', T: '06 46|26 20', U: '06 01 10 30 41 46', V: '06 20 46', W: '06 10 23 30 46', X: '00 46|06 40', Y: '06 23 46|23 20', Z: '06 46 00 40',
  '.': '20 20', '-': '13 33', '+': '13 33|21 25', '/': '00 46', '>': '03 43|25 43 21', '<': '43 03|25 03 21', '?': '05 16 36 45 44 23 22|20 20' };
const NARROW = { 1: 0.7, I: 0.5, '.': 0.5, ' ': 0.6 };
/** Writes every mark onto one picture, white for soot, and gives each the part of the picture it was written in. */
function writeMarks(marks) {
  const W = 1024, CELL = 128, ADV = 62; let x = 0, row = 0;
  for (const m of marks) { const w = Math.min(W, Math.ceil([...m.text].reduce((s, ch) => s + ADV * (NARROW[ch] ?? 1), 0) + 64)); if (x + w > W) { x = 0; row++; } m.px = [x, row * CELL, w]; x += w; }
  let H = CELL; while (H < (row + 1) * CELL) H *= 2;
  const cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.fillStyle = '#000'; g.fillRect(0, 0, W, H); g.lineCap = g.lineJoin = 'round';
  for (const m of marks) {
    const rnd = dice(m.seed), [x0, y0, w] = m.px, U = 10.2, drift = (rnd() - 0.5) * 5; let cx = x0 + 32, n = 0;
    g.save(); g.beginPath(); g.rect(x0, y0, w, CELL); g.clip();
    for (const ch of m.text) {
      const glyph = GLYPHS[ch], adv = ADV * (NARROW[ch] ?? 1); if (!glyph) { cx += adv; continue; }
      const k = 0.88 + 0.24 * rnd(), rot = (rnd() - 0.5) * 0.16, slant = (rnd() - 0.5) * 0.18, ox = cx + adv / 2 + (rnd() - 0.5) * 6, oy = y0 + 96 + (rnd() - 0.5) * 8 + drift * (n++ - m.text.length / 2), c = Math.cos(rot), s = Math.sin(rot);
      for (const stroke of glyph.split('|')) {
        // the flame is never held still: the line wavers, thickens where it lingered and thins where it was hurried
        const raw = stroke.split(' ').map((q) => { const gx = (+q[0] - 2) * U * k, gy = -(+q[1]) * U * k, sx = gx - gy * slant; return [ox + sx * c - gy * s, oy + sx * s + gy * c]; }), pts = [];
        for (let i = 0; i < raw.length - 1; i++) { const steps = Math.max(1, Math.round(Math.hypot(raw[i + 1][0] - raw[i][0], raw[i + 1][1] - raw[i][1]) / 7)); for (let j = 0; j < steps; j++) pts.push([lerp(raw[i][0], raw[i + 1][0], j / steps) + (rnd() - 0.5) * 2.4, lerp(raw[i][1], raw[i + 1][1], j / steps) + (rnd() - 0.5) * 2.4]); }
        const last = raw[raw.length - 1]; pts.push([last[0] + 0.5, last[1] + 0.5]);
        const heavy = 0.72 + 0.28 * rnd();
        for (const [wide, alpha] of [[22, 0.14], [12, 0.4], [6.5, 1]]) for (let i = 0; i < pts.length - 1; i++) { g.strokeStyle = `rgba(255,255,255,${(alpha * heavy * (0.8 + 0.2 * Math.sin(i * 0.9 + n * 2.1))).toFixed(3)})`; g.lineWidth = wide * (0.85 + 0.3 * rnd()); g.beginPath(); g.moveTo(pts[i][0], pts[i][1]); g.lineTo(pts[i + 1][0], pts[i + 1][1]); g.stroke(); }
      }
      cx += adv;
    }
    // years of damp, a sleeve dragged across it, water running down the wall
    for (let i = 0, wipes = 2 + Math.floor(rnd() * 3); i < wipes; i++) { g.strokeStyle = `rgba(0,0,0,${(0.2 + 0.3 * rnd()).toFixed(2)})`; g.lineWidth = 14 + 26 * rnd(); const ax = x0 + rnd() * w, ay = y0 + 30 + rnd() * 70, down = rnd() < 0.5; g.beginPath(); g.moveTo(ax, ay); g.lineTo(ax + (down ? (rnd() - 0.5) * 16 : 40 + 80 * rnd()), ay + (down ? 60 + 40 * rnd() : (rnd() - 0.5) * 24)); g.stroke(); }
    for (let i = 0; i < w * 0.5; i++) { g.fillStyle = `rgba(0,0,0,${(0.05 + 0.16 * rnd()).toFixed(2)})`; g.beginPath(); g.arc(x0 + rnd() * w, y0 + rnd() * CELL, 2 + 9 * rnd() * rnd(), 0, TAU); g.fill(); }
    g.restore(); m.uv = [x0 / W, 1 - (y0 + CELL) / H, (x0 + w) / W, 1 - y0 / H]; m.aspect = w / CELL;
  }
  const t = new THREE.CanvasTexture(cv); t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.anisotropy = 4; return t;
}

/** A small repeating texture of noise: broad in r, fine in g, creased in b, middling in a. */
function grainTexture(size = 128) {
  const data = new Uint8Array(size * size * 4), mix = (x, y, s) => { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(s, 83492791); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  const vn = (x, y, per, seed) => { const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi), h = (i, j) => mix(((i % per) + per) % per, ((j % per) + per) % per, seed); return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v); };
  const fb = (u, v, per, seed, o) => { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * vn(u * per, v * per, per, seed + i * 7); n += a; per *= 2; a *= 0.5; } return s / n; }, byte = (v) => clamp(Math.round(((v - 0.5) * 1.9 + 0.5) * 255), 0, 255);
  for (let y = 0, k = 0; y < size; y++) for (let x = 0; x < size; x++, k += 4) { const u = x / size, v = y / size; data[k] = byte(fb(u, v, 3, 1, 4)); data[k + 1] = byte(fb(u, v, 10, 40, 3)); data[k + 2] = clamp(Math.round((1 - Math.abs(2 * fb(u, v, 5, 80, 3) - 1) * 3.2) * 255), 0, 255); data[k + 3] = byte(fb(u, v, 6, 120, 3)); }
  for (const c of [0, 1, 3]) { let m = 0; for (let k = c; k < data.length; k += 4) m += data[k]; m = 127.5 - m / (size * size); for (let k = c; k < data.length; k += 4) data[k] = clamp(Math.round(data[k] + m), 0, 255); } // each evens out at a half, so that a threshold means what it says
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

const VERT = /* glsl */ `
  attribute vec3 aCol; attribute vec4 aMat, aEnv; attribute vec2 aUv;
  varying vec3 vPos, vNormal, vView, vCol; varying vec4 vMat, vEnv; varying vec2 vUv;
  void main() {
    vPos = position; vNormal = normal; vCol = aCol; vMat = aMat; vEnv = aEnv; vUv = aUv;
    vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = mv.xyz;
    mv.xyz -= normalize(mv.xyz) * aEnv.y; // drawn a little nearer than it is, where it lies on rock that is only roughly where it says
    gl_Position = projectionMatrix * mv;
  }`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uGrain; uniform vec3 uRock, uMud, uDayCol, uGlowCol; uniform float uWet, uGlow;
  varying vec3 vPos, vNormal, vView, vCol; varying vec4 vMat, vEnv; varying vec2 vUv;
  ${LAMP_GLSL}
  vec4 lay(vec3 p, vec3 w) { return w.x * texture2D(uGrain, p.zy) + w.y * texture2D(uGrain, p.xz) + w.z * texture2D(uGrain, p.xy); }
  // the same for what is seen much enlarged: eased between texels, so their grid does not show
  vec2 ease(vec2 uv) { uv = uv * 128.0 + 0.5; vec2 f = fract(uv); return (floor(uv) + f * f * (3.0 - 2.0 * f) - 0.5) / 128.0; }
  vec4 broad(vec3 p, vec3 w) { return w.x * texture2D(uGrain, ease(p.zy)) + w.y * texture2D(uGrain, ease(p.xz)) + w.z * texture2D(uGrain, ease(p.xy)); }
  float ggx(float nh, float r) { float a = r * r, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
  void main() {
    vec3 n = normalize(vNormal); if (!gl_FrontFacing) n = -n;
    vec3 w = pow(abs(n), vec3(4.0)); w /= w.x + w.y + w.z;
    float kind = floor(vMat.x + 0.5), open = vMat.z;
    vec4 a = broad(vPos * 3.1, w), b = broad(vPos * 14.0 + 0.31, w), c = mix(vec4(0.5), lay(vPos * 61.0 + 0.57, w), clamp(1.25 - 0.4 * length(vView), 0.1, 1.0)); // the finest grain goes with distance: it would only glitter
    vec3 albedo = vCol, tint = vec3(1.0); float rough = 0.7, h = 0.0, f0 = 0.04, wets = 1.0, muds = 1.0, wrap = 0.15, sheen = 1.0;
    if (kind < 0.5) { // bone: stained the colour of the mud it lay in, pitted, black where manganese has taken it
      float stain = smoothstep(0.35, 0.8, a.r * 0.6 + a.a * 0.3 + b.a * 0.3);
      albedo = mix(albedo, albedo * vec3(0.66, 0.52, 0.36), stain) * mix(0.78, 1.06, c.g) * mix(0.9, 1.05, b.r);
      albedo = mix(albedo, vec3(0.03, 0.025, 0.02), smoothstep(0.74, 0.9, b.g * 0.55 + c.r * 0.55) * 0.7);
      h = c.g * 0.0005 + b.b * 0.0006; rough = 0.6; wets = 0.7;
    } else if (kind < 1.5) { // limestone, as the cave's own
      albedo = uRock * vCol * mix(0.76, 1.18, a.a) * mix(vec3(1.0), vec3(1.2, 0.98, 0.72), smoothstep(0.42, 0.72, a.r) * 0.7) * mix(0.72, 1.05, b.r) * mix(0.85, 1.05, c.g);
      albedo = mix(albedo, albedo * vec3(0.42, 0.4, 0.4), smoothstep(0.66, 0.86, b.a) * 0.5);
      h = a.r * 0.006 + b.r * 0.002 + b.b * 0.001 + c.g * 0.0004; rough = 0.82; sheen = 0.6;
    } else if (kind < 2.5) { // leather: black with age, cracked across every fold, a grey bloom of mould on it
      float crack = smoothstep(0.7, 0.96, b.b) * 0.8 + smoothstep(0.8, 0.97, c.b) * 0.5, mould = smoothstep(0.55, 0.85, a.r * 0.55 + b.r * 0.55);
      albedo = albedo * mix(0.7, 1.25, b.r) * (1.0 - 0.6 * crack); albedo = mix(albedo, vec3(0.1, 0.105, 0.095), mould * 0.3);
      h = a.r * 0.004 + b.r * 0.0012 - crack * 0.0011; rough = mix(0.6, 0.85, mould); wets = 0.3; sheen = 0.6;
    } else if (kind < 3.5) { // brass gone dark, verdigris in patches and in every seam, a little dull metal showing where it was handled
      float verd = smoothstep(0.5, 0.72, b.a * 0.5 + b.r * 0.35 + c.g * 0.2 + (a.r - 0.5) * 0.25 + (1.0 - vMat.z) * 0.2);
      vec3 crust = vec3(0.045, 0.085, 0.068) * mix(0.55, 1.3, c.g) * mix(0.7, 1.2, b.a);
      albedo = mix(albedo * mix(0.12, 0.4, b.g), crust, verd); tint = mix(vCol * 2.4, vec3(1.0), verd); f0 = mix(0.2, 0.04, verd); rough = mix(0.5, 0.9, verd);
      h = a.r * 0.003 + verd * (b.r * 0.0016 + c.g * 0.0006); wets = 0.6; muds = 0.8;
    } else if (kind < 4.5) { // tallow: grey with dust, a little light held in it
      albedo = albedo * mix(0.7, 1.05, b.g) * mix(0.8, 1.0, c.r) * mix(0.45, 1.0, smoothstep(0.5, 1.0, vMat.z)); albedo = mix(albedo, vec3(0.04, 0.035, 0.03), smoothstep(0.55, 0.8, b.r * 0.6 + c.g * 0.5) * 0.7);
      h = b.r * 0.0012 + c.g * 0.0003; rough = 0.5; wrap = 0.4; wets = 0.4; muds = 0.6;
    } else if (kind < 5.5) { // hemp: three strands laid round one another, grey with rot
      float strand = sin(vUv.y * 18.85 + vUv.x * 300.0), fibre = c.g;
      albedo = albedo * mix(0.45, 1.1, strand * 0.5 + 0.5) * mix(0.6, 1.2, fibre); albedo = mix(albedo, vec3(0.03, 0.028, 0.022), smoothstep(0.55, 0.8, b.r) * 0.7); albedo = mix(albedo, vec3(0.2, 0.21, 0.18), smoothstep(0.7, 0.9, b.a) * 0.4);
      h = strand * 0.0014 + fibre * 0.0005; rough = 0.9; wets = 0.3; muds = 0.5;
    } else if (kind < 6.5) { // the slab: black, close-grained and dry, worked all over in fine even strokes by a tool that never wandered
      float t = (vUv.x + vUv.y * 0.42) / 0.0105 + (a.r - 0.5) * 0.35, even = 1.0 - smoothstep(0.25, 0.7, fwidth(t)), fur = abs(fract(t) - 0.5) * 2.0;
      albedo = albedo * mix(0.85, 1.1, c.r) * mix(1.0 - 0.12 * even, 1.0, fur);
      h = fur * 0.00028 * even + c.g * 0.0001; rough = 0.62; wets = 0.0; muds = 0.0; sheen = 0.24;
    } else if (kind < 7.5) { // nothing: the inside of things
      albedo = vCol; rough = 1.0; wets = 0.0; muds = 0.0; sheen = 0.0;
    } else if (kind < 8.5) { // iron rusted through
      albedo = albedo * mix(vec3(0.45, 0.3, 0.22), vec3(1.5, 1.05, 0.7), b.r) * mix(0.6, 1.1, c.g); h = b.r * 0.0016 + c.g * 0.0007; rough = 0.9; wets = 0.5; muds = 0.6;
    } else if (kind < 9.5) { // limestone dressed flat with a point: the strokes of it still there, all one way
      float t = (vUv.x * 0.8 + vUv.y * 0.6) / 0.017 + (b.r - 0.5) * 2.4 + (a.r - 0.5) * 3.0, even = 1.0 - smoothstep(0.2, 0.6, fwidth(t)), fur = mix(0.5, abs(fract(t) - 0.5) * 2.0, even);
      albedo = uRock * vCol * 0.86 * mix(0.8, 1.12, a.a) * mix(0.8, 1.05, b.r) * mix(0.78, 1.04, fur) * mix(vec3(1.0), vec3(1.15, 0.98, 0.78), smoothstep(0.45, 0.75, a.r) * 0.6);
      h = fur * 0.0018 + (b.r * 0.001 + c.g * 0.0004) * even; rough = 0.8; muds = 0.5; wets = 0.55;
    } else { // horn: dark, ringed at the root, grained along its length
      float ring = abs(fract(vUv.x / 0.0105) - 0.5) * 2.0 * (1.0 - smoothstep(0.07, 0.15, vUv.x));
      albedo = albedo * mix(0.7, 1.4, c.g) * mix(1.0, 0.6, ring) * mix(vec3(1.0), vec3(2.2, 1.8, 1.3), smoothstep(0.55, 0.8, b.r) * 0.5); h = ring * 0.0006 + c.g * 0.0003; rough = 0.5; wets = 0.6; muds = 0.7;
    }
    // mud: a dusting dried over everything, and thick where the thing has sunk into the floor
    float m = vMat.y + (a.r - 0.5) * 0.45 + (b.a - 0.5) * 0.25, film = smoothstep(0.18, 0.7, m) * 0.4 * muds, mud = smoothstep(0.42, 0.72, m) * muds;
    vec3 dirt = uMud * mix(0.7, 1.3, b.r);
    albedo = mix(albedo, dirt, film); albedo = mix(albedo, dirt, mud); h = mix(h, b.r * 0.0015 + c.g * 0.0004, mud); f0 = mix(f0, 0.04, max(mud, film)); tint = mix(tint, vec3(1.0), mud);
    // the wet of the cave lies on it as it lies on the rock
    float wet = smoothstep(0.3, 0.62, uWet * wets * (0.5 + a.g) + mud * 0.2) * step(0.01, wets + mud);
    rough = mix(mix(rough, 0.24, wet * 0.8), mix(0.7, 0.34, wet), mud); albedo *= mix(1.0, 0.68, wet);
    h *= clamp(1.4 - 0.3 * length(vView), 0.3, 1.0);
    // the grain as a slope of the surface, from how its height changes across the picture
    vec3 N = normalize((viewMatrix * vec4(n, 0.0)).xyz), dx = dFdx(vView), dy = dFdy(vView), r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1);
    N = normalize(abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
    vec3 V = normalize(-vView), l; float d = length(vView);
    float power = lamp(vView, l), nl = dot(N, l), dif = max(nl * (1.0 - wrap) + wrap, 0.0), nh = max(dot(N, normalize(l + V)), 0.0), nv = max(dot(N, V), 0.0);
    float spec = ggx(nh, rough) * (f0 + 0.2 * pow(1.0 - nv, 5.0)) * max(nl, 0.0) * mix(0.3, 1.1, wet) * mix(1.0, 0.45, mud) * sheen / (1.0 + 0.12 * d * d);
    vec3 col = uLampCol * power * (albedo * dif / 3.14159 * open + spec * tint * open);
    // what the lit rock throws back in a small place, and daylight as far as it reaches
    col += uLampCol * uLampOn * albedo * open * 0.05 / (1.0 + vEnv.x * vEnv.x * 3.0) / (1.0 + d * d * 0.6) * (0.5 + 0.5 * nv);
    col += uDayCol * albedo * vMat.w * open;
    // light from under the door: only an eye that has been in the dark a while can find it
    col += max(albedo, vec3(0.1)) * uGlowCol * uGlow * vEnv.z;
    col *= exp(-d * uMist * 1.5);
    gl_FragColor = vec4(col, 1.0);
  }`;

// what is drawn on the rock: black soot and shade that darken it, or (uAdd) the light from under the door that is added to it
const SKIN_VERT = /* glsl */ `
  attribute vec4 aDec; varying vec4 vDec; varying vec3 vPos; uniform float uBias;
  void main() { vDec = aDec; vPos = position; vec4 mv = modelViewMatrix * vec4(position, 1.0); mv.xyz -= normalize(mv.xyz) * uBias; gl_Position = projectionMatrix * mv; }`;
const SKIN_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uMarks, uGrain; uniform vec3 uTint; uniform float uAdd, uGlow; varying vec4 vDec; varying vec3 vPos;
  void main() {
    float g = texture2D(uGrain, vPos.xz * 1.7 + vPos.y * 0.9).r;
    if (uAdd > 0.5) { gl_FragColor = vec4(uTint * uGlow * vDec.z * mix(0.7, 1.15, g), 1.0); return; }
    float k = vDec.z * (vDec.w > 0.5 ? smoothstep(0.0, 0.7, texture2D(uMarks, vDec.xy).r) * mix(0.75, 1.1, g) : mix(0.75, 1.15, g));
    gl_FragColor = vec4(uTint, clamp(k, 0.0, 1.0));
  }`;

/**
 * Builds everything in `cave.site.props`: a list of { kind, in: passage id, s, u, yaw, size, seed, and what the kind takes }.
 * On the floor a thing rests `u` metres right of the thread; `wall: 'left' | 'right' | 'roof'` and `up` metres put it on the rock.
 * `lamp` is the uniforms of the helmet lamp, shared with the rock; `look` the cave's colours, and with them `around` (how many
 * points round a passage the rock was lofted with, if not 80: things are stood on its triangles), `door` (the colour of the
 * light under the door) and `doorGlow` (how much of it).
 * Returns null when there is nothing, else { group, update(dt, state), dispose(), triangles, calls, places }. `state` is
 * { lamp: how lit the helmet lamp is (0..1), dread, camera } and may carry `expo`, the exposure the picture is shown at.
 */
export function buildProps(cave, lamp, look = {}) {
  const list = cave.site.props || []; if (!list.length) return null;
  LOFT = new Map(); AROUND = look.around ?? cave.around ?? 80;
  const soup = new Soup(), skin = new Skin(), glow = new Skin(), marks = [], info = {}, places = [], days = cave.site.daylight || [{ s: 0, reach: 5 }];
  list.forEach((def, index) => {
    const make = KINDS[def.kind], pass = cave.by[def.in] || cave.main; if (!make || !pass) return;
    const s = clamp(def.s ?? 0, 0.1, pass.len - 0.1), u = def.u ?? 0, a = pass.at(s, {}), rnd = dice((def.seed ?? index * 7 + 3) * 31 + 11), k = def.size ?? 1;
    // daylight from the nearest way out, how small the place is, and how muddy its floor
    soup.day = null; for (const d of days) { const dp = cave.by[d.in] || cave.main; if (dp !== pass) continue; const st = Math.exp(-Math.abs(s - d.s) / d.reach); if (st > 0.004 && (!soup.day || st > soup.day.k)) soup.day = { k: st, at: add(dp.at(d.s, {}).pos, UP, 1.4) }; }
    soup.size = Math.min(a.w, a.h) / 2; soup.muddy = clamp(0.35 + a.mud, 0, 1); soup.ground = null;
    const rest = (rs, ru, r = 0.08) => patch(pass, clamp(rs, 0.1, pass.len - 0.1), floorTh(pass, clamp(rs, 0.1, pass.len - 0.1), ru));
    // a thing stood on a patch: its y a little towards the way the rock faces, its z along the passage turned by `yaw`
    const stand = (pt, yaw = 0, off = [0, 0, 0]) => { const Y = unit(add(UP, pt.n, pt.n[1] > 0.4 ? 0.7 : 0)), T = unit([a.T[0], 0, a.T[2]]), c = Math.cos(yaw), sn = Math.sin(yaw), f = [T[0] * c + T[2] * sn, 0, T[2] * c - T[0] * sn]; let Z = unit(sub(f, Y.map((v) => v * dot(f, Y)))); const X = cross(Y, Z); return basis(X, Y, Z, add(add(add(pt.p, X, off[0]), Y, off[1]), Z, off[2])); };
    const side = def.wall ?? (def.kind === 'rope' || def.kind === 'mark' ? 'left' : null), onWall = side && def.kind !== 'door', th = onWall ? wallTh(pass, s, side, def.up ?? 1.2, u) : floorTh(pass, s, u); let pt = patch(pass, s, th);
    // a ledge is wanted, not a wall: a shelf of rock is put there for it
    const ledge = onWall && (def.kind === 'candle' || def.kind === 'lamp'); if (ledge) pt = shelf(soup, pt, (def.kind === 'candle' ? 0.3 : 0.24) * k, 0.13 * k);
    const base = stand(pt, def.yaw ?? 0), Th = unit([a.T[0], 0, a.T[2]]);
    // how far the floor under a point of the thing's own ground (x, z) lies above or below that ground
    const drop = (x, z) => { const e = base.elements, W = [e[0] * x + e[8] * z + e[12], e[1] * x + e[9] * z + e[13], e[2] * x + e[10] * z + e[14]], d = sub(W, pt.p); return dot(sub(floorAt(pass, clamp(s + dot(d, Th), 0.1, pass.len - 0.1), u + dot(d, a.R)), W), [e[4], e[5], e[6]]); };
    const at = pt, ctx = { soup, skin, glow, marks, info, pass, cave, look, s, u, pt, at, rest, stand, drop, wall: onWall ? side : null, up: def.up ?? 1.2, shade: (p, r, str) => blot(skin, p, r * k, Math.min(0.92, str * 1.7)) };
    soup.ground = onWall && !ledge ? null : { p: pt.p, n: pt.n }; ctx.M = under(base, place([0, 0, 0], 0, 0, 0, k));
    make(ctx, def, rnd); places.push({ kind: def.kind, in: pass.id, at: pt.p });
  });
  // the writing, once every mark is known: one picture for all of it, and a piece of the rock's own shape under each
  let picture = null;
  if (marks.length && typeof document !== 'undefined') {
    try { picture = writeMarks(marks); } catch (err) { console.warn('cave marks were not written', err); }
    if (picture) for (const m of marks) {
      const hgt = m.h * 128 / 62, wid = hgt * m.aspect, nx = Math.max(2, Math.ceil(wid / 0.035)), ny = Math.max(2, Math.ceil(hgt / 0.035)), p = [], dec = [], idx = [];
      for (let j = 0; j <= ny; j++) for (let i = 0; i <= nx; i++) { const fx = i / nx, fy = j / ny; p.push(...m.pt.at((fx - 0.5) * wid, (fy - 0.5) * hgt, 0.004)); dec.push(lerp(m.uv[0], m.uv[2], fx), lerp(m.uv[1], m.uv[3], fy), m.faint * Math.min(1, 6 * Math.min(fx, 1 - fx, fy, 1 - fy) + 0.0), 1); }
      for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) { const k = j * (nx + 1) + i; idx.push(k, k + 1, k + nx + 1, k + 1, k + nx + 2, k + nx + 1); }
      skin.add(p, dec, idx);
    }
  }
  const group = new THREE.Group(), grain = grainTexture(), made = [grain]; let triangles = 0; if (picture) made.push(picture);
  let seen = 0; const uGlow = { value: 0 }, glowCol = new THREE.Color().setRGB(...(look.door || [1, 0.42, 0.07])).multiplyScalar(look.doorGlow ?? 0.05);
  const put = (geometry, material, order) => { const mesh = new THREE.Mesh(geometry, material); mesh.matrixAutoUpdate = false; mesh.renderOrder = order; group.add(mesh); made.push(geometry, material); triangles += geometry.index.count / 3; return mesh; };
  if (soup.idx.length) put(soup.geometry(), new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, uniforms: { ...lamp, uGrain: { value: grain }, uWet: { value: look.wet ?? 0.75 }, uGlow, uGlowCol: { value: glowCol },
    uRock: { value: new THREE.Color().setRGB(...(look.rock || [0.5, 0.46, 0.39])) }, uMud: { value: new THREE.Color().setRGB(...(look.mud || [0.26, 0.17, 0.09])) }, uDayCol: { value: new THREE.Color().setRGB(...(look.day || [0.5, 0.56, 0.62])) } } }), 0);
  const skinMat = (add, tint) => new THREE.ShaderMaterial({ vertexShader: SKIN_VERT, fragmentShader: SKIN_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: add ? THREE.AdditiveBlending : THREE.NormalBlending,
    uniforms: { uMarks: { value: picture }, uGrain: { value: grain }, uTint: { value: tint }, uAdd: { value: add ? 1 : 0 }, uGlow, uBias: { value: 0.03 } } });
  if (skin.idx.length) put(skin.geometry(), skinMat(false, new THREE.Color(0.006, 0.0055, 0.005)), -3);
  if (glow.idx.length) put(glow.geometry(), skinMat(true, glowCol.clone().multiplyScalar(0.4)), -2);
  return {
    group, triangles, calls: group.children.length, places,
    /**
     * Each frame. The door's light is there all the time; it is the caver's own lamp that hides it, and their eyes that take a
     * while to find it. Once found it looks the same however the picture is exposed for the lamp: `state.expo` if it is given, else
     * a guess at it from how small the place is and how low the eye.
     */
    update(dt, state = {}) {
      const want = (state.lamp ?? 1) < 0.04 ? 1 : 0; seen += (want - seen) * (1 - Math.exp(-(want ? 0.55 : 9) * (dt || 1))); if (seen < 0.002 && !want) seen = 0;
      let expo = state.expo; if (expo == null && info.door && state.camera) { const sz = Math.min(info.door.size, Math.max(0.1, (state.camera.position.y - info.door.y) * 2.2)); expo = clamp(1.45 * Math.pow(sz / 0.39, sz > 0.39 ? 2.25 : 1.7), 0.26, 400); }
      uGlow.value = seen * clamp(8 / (expo || 8), 0.2, 16);
    },
    dispose() { for (const m of made) m.dispose(); },
  };
}
