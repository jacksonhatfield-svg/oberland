// Turning triangle soups into small indexed meshes, plus a few surfaces built from formulas.
import { createRequire } from 'module';
import { root, THREE, V, clamp } from './source.mjs';
const { MeshoptSimplifier: S } = createRequire(process.env.MESHOPT || root)('meshoptimizer'); await S.ready;

/** A mesh under construction. Vertices: { p, n, uv, w: { bone: weight }, paint: [r, g, b] linear 0..1, slot, part }. */
export class Mesh {
  constructor() { this.v = []; this.t = []; }
  add(o) { const k = this.v.length; this.v.push(...o.v); for (const t of o.t) this.t.push(t.map((i) => i + k)); return this; }
  each(fn) { this.v.forEach(fn); return this; }
  clone() { const m = new Mesh(); m.v = this.v.map((q) => ({ ...q, p: q.p.clone(), n: q.n.clone(), uv: [...q.uv] })); m.t = this.t.map((t) => [...t]); return m; }
  /** Smooth surface through rows of points: at(u, v) -> [x, y, z]. Seen from the front, u runs right and v runs up. */
  grid(nu, nv, at, props, twoSided = false) {
    const k = this.v.length, f = (o) => (typeof o === 'function' ? o : () => o), P = Object.fromEntries(Object.entries(props).map(([n, o]) => [n, f(o)])), N = new Map(), key = (p) => p.toArray().map((x) => Math.round(x * 5e3)).join();
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const u = i / nu, v = j / nv, q = { p: new V(...at(u, v)), n: new V() }; for (const n in P) q[n] = P[n](u, v); this.v.push(q); }
    const own = []; for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = k + j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1; own.push([a, b, d], [a, d, c]); }
    const e = new V(), g = new V(), good = own.filter(([a, b, c]) => { e.subVectors(this.v[b].p, this.v[a].p).cross(g.subVectors(this.v[c].p, this.v[a].p)); if (e.lengthSq() < 1e-16) return false; for (const i of [a, b, c]) { const s = key(this.v[i].p); N.set(s, (N.get(s) || new V()).add(e)); } return true; });
    for (let i = k; i < this.v.length; i++) this.v[i].n.copy(N.get(key(this.v[i].p)) || g.set(0, 1, 0)).normalize();
    this.t.push(...good);
    if (twoSided) { const m = this.v.length; for (let i = k; i < m; i++) this.v.push({ ...this.v[i], p: this.v[i].p.clone(), n: this.v[i].n.clone().negate() }); for (const [a, b, c] of good) this.t.push([a - k + m, c - k + m, b - k + m]); }
    return this;
  }
  /** Round bar through a list of points with a radius at each. */
  tube(pts, radii, seg, props, cap = false) {
    const P = pts.map((p) => new V(...p)), n = P.length - 1, up = new V(), a = new V(), b = new V(), t = new V(), r = (i) => (Array.isArray(radii) ? radii[i] : radii), frames = P.map((p, i) => { t.subVectors(P[Math.min(n, i + 1)], P[Math.max(0, i - 1)]).normalize(); if (!i) { up.set(0, 1, 0); if (Math.abs(t.y) > 0.9) up.set(0, 0, 1); } a.crossVectors(up, t).normalize(); b.crossVectors(t, a); up.copy(b); return [a.clone(), b.clone()]; });
    return this.grid(seg, cap ? n + 2 : n, (u, v) => { const j = Math.round(v * (cap ? n + 2 : n)) - (cap ? 1 : 0), i = clamp(j, 0, n), R = j < 0 || j > n ? 0 : r(i), w = u * Math.PI * 2, [x, y] = frames[i]; return P[i].clone().addScaledVector(x, Math.cos(w) * R).addScaledVector(y, Math.sin(w) * R).toArray(); }, props);
  }
  box(c, s, props) { for (const [ax, sg] of [[0, 1], [0, -1], [1, 1], [1, -1], [2, 1], [2, -1]]) { const e = (ax + 1) % 3, f = (ax + 2) % 3; this.grid(1, 1, (u, v) => { const q = [0, 0, 0]; q[ax] = c[ax] + sg * s[ax] / 2; q[e] = c[e] + (u - 0.5) * s[e] * sg; q[f] = c[f] + (v - 0.5) * s[f]; return q; }, props); } return this; }
  /** Fewer triangles, keeping outline, shading and texture. `lock` marks vertices that must stay. */
  simplify(target, { nw = 0.4, uw = 1.2, error = 0.08 } = {}) {
    const n = this.v.length, pos = new Float32Array(n * 3), at = new Float32Array(n * 5); this.v.forEach((q, i) => { q.p.toArray(pos, i * 3); q.n.toArray(at, i * 5); at[i * 5 + 3] = q.uv[0]; at[i * 5 + 4] = q.uv[1]; });
    const [idx, err] = S.simplifyWithAttributes(new Uint32Array(this.t.flat()), pos, 3, at, 5, [nw, nw, nw, uw, uw], null, target * 3, error, ['Permissive', 'Prune']); this.err = err;
    this.t = Array.from({ length: idx.length / 3 }, (_, i) => [idx[i * 3], idx[i * 3 + 1], idx[i * 3 + 2]]); return this.compact();
  }
  compact() { const map = new Map(), v = []; this.t = this.t.map((t) => t.map((i) => { if (!map.has(i)) { map.set(i, v.length); v.push(this.v[i]); } return map.get(i); })); this.v = v; return this; }
}

/** Weld a soup whose corners share position, normal and texture coordinate. */
export function weld(list, extra = {}) {
  const m = new Mesh(), at = new Map();
  for (let i = 0; i < list.length; i += 3) m.t.push([0, 1, 2].map((k) => { const q = list[i + k], key = [...q.p.toArray(), ...q.n.toArray(), ...q.uv].map((x) => x.toFixed(3)).join(); if (!at.has(key)) { at.set(key, m.v.length); m.v.push({ paint: [1, 1, 1], slot: 0, part: 0, ...q, ...extra }); } return at.get(key); }));
  return m;
}
export const linear = (hex) => { const c = new THREE.Color(hex); return [c.r, c.g, c.b]; };
