// Cloth for the rider: a garment is sewn a size too big from a source mesh, then left to hang on the body until it lies still.
// The folds in the finished picture and in the silhouette are the ones that fall out of that, not painted ones.
const NB = 40; // bones per vertex in the dense weights
const clamp = (x, a, b) => Math.min(b, Math.max(a, x));

/** A surface: P positions, W dense bone weights (per position), T triangles of positions, U corners' picture coordinates and C triangles of corners, so seams in the picture are not seams in the cloth. */
export function weld(soup) { // soup: [{ p: [x, y, z], uv: [u, v], w: { bone: weight } }], three per triangle
  const at = new Map(), cat = new Map(), P = [], W = [], U = [], T = [], C = [], own = [];
  const NEAR = 0.0008, cell = (x) => Math.floor(x / 0.002), find = (p) => { const c = p.map(cell); for (let i = 0; i < 27; i++) for (const a of at.get([c[0] + i % 3 - 1, c[1] + ((i / 3) | 0) % 3 - 1, c[2] + ((i / 9) | 0) - 1].join()) || []) if (Math.hypot(P[a * 3] - p[0], P[a * 3 + 1] - p[1], P[a * 3 + 2] - p[2]) < NEAR) return a; };
  for (let i = 0; i < soup.length; i += 3) {
    const t = [], c = [];
    for (let k = 0; k < 3; k++) {
      const s = soup[i + k]; let a = find(s.p);
      if (a === undefined) { a = P.length / 3; const key = s.p.map(cell).join(); if (!at.has(key)) at.set(key, []); at.get(key).push(a); P.push(...s.p); const w = new Float32Array(NB); for (const b in s.w) w[b] = s.w[b]; W.push(w); }
      const ck = `${a}/${s.uv.map((x) => Math.round(x * 20000)).join()}`; let b = cat.get(ck); if (b === undefined) { cat.set(ck, (b = own.length)); U.push(...s.uv); own.push(a); } t.push(a); c.push(b);
    }
    if (t[0] !== t[1] && t[1] !== t[2] && t[0] !== t[2]) { T.push(...t); C.push(...c); }
  }
  return { P: Float64Array.from(P), W, T: Int32Array.from(T), U: Float64Array.from(U), C: Int32Array.from(C), own: Int32Array.from(own) };
}

/** Edges with the corner opposite on either side: [a, b, c, d or -1]. */
export function edges(T) {
  const m = new Map(), out = [];
  for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3], c = T[t + (k + 2) % 3], key = a < b ? a * 1e7 + b : b * 1e7 + a, e = m.get(key); if (e) { if (e[3] < 0) e[3] = c; } else { const n = [a, b, c, -1]; m.set(key, n); out.push(n); } }
  return out;
}

/** Four triangles for every one. The old points keep their numbers. Smooth rounds the corners the source mesh has. */
export function split(m, smooth = 0) {
  const n = m.P.length / 3, P = [...m.P], W = [...m.W], U = [...m.U], own = [...m.own], T = [], C = [], mid = new Map(), cmid = new Map();
  const half = (a, b) => { const k = a < b ? a * 1e7 + b : b * 1e7 + a; let i = mid.get(k); if (i === undefined) { mid.set(k, (i = P.length / 3)); for (let d = 0; d < 3; d++) P.push((P[a * 3 + d] + P[b * 3 + d]) / 2); W.push(W[a].map((x, j) => (x + W[b][j]) / 2)); } return i; };
  const chalf = (a, b, p) => { const k = a < b ? a * 1e7 + b : b * 1e7 + a; let i = cmid.get(k); if (i === undefined) { cmid.set(k, (i = own.length)); for (let d = 0; d < 2; d++) U.push((U[a * 2 + d] + U[b * 2 + d]) / 2); own.push(p); } return i; };
  for (let t = 0; t < m.T.length; t += 3) {
    const [a, b, c] = m.T.subarray(t, t + 3), [A, B, D] = m.C.subarray(t, t + 3), x = half(a, b), y = half(b, c), z = half(c, a), X = chalf(A, B, x), Y = chalf(B, D, y), Z = chalf(D, A, z);
    T.push(a, x, z, x, b, y, z, y, c, x, y, z); C.push(A, X, Z, X, B, Y, Z, Y, D, X, Y, Z);
  }
  const r = { P: Float64Array.from(P), W, T: Int32Array.from(T), U: Float64Array.from(U), C: Int32Array.from(C), own: Int32Array.from(own), before: n };
  for (let i = 0; i < smooth; i++) { relax(r, 0.55); relax(r, -0.45); }
  return r;
}
/** Move every point towards the middle of its neighbours; along an open edge only the edge counts. */
export function relax(m, k, P = m.P) {
  const n = P.length / 3, S = new Float64Array(n * 3), c = new Float64Array(n), E = (m.E ||= edges(m.T)), rim = (m.rim ||= (() => { const r = new Uint8Array(n); for (const [a, b, , d] of E) if (d < 0) r[a] = r[b] = 1; return r; })());
  for (const [a, b, , d] of E) for (const [i, j] of [[a, b], [b, a]]) { if (rim[i] && d >= 0) continue; for (let q = 0; q < 3; q++) S[i * 3 + q] += P[j * 3 + q]; c[i]++; }
  for (let i = 0; i < n; i++) if (c[i]) for (let q = 0; q < 3; q++) P[i * 3 + q] += (S[i * 3 + q] / c[i] - P[i * 3 + q]) * k;
}
export function normals(P, T) {
  const N = new Float64Array(P.length);
  for (let t = 0; t < T.length; t += 3) { const a = T[t] * 3, b = T[t + 1] * 3, c = T[t + 2] * 3, x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], u = P[c] - P[a], v = P[c + 1] - P[a + 1], w = P[c + 2] - P[a + 2], nx = y * w - z * v, ny = z * u - x * w, nz = x * v - y * u; for (const i of [a, b, c]) { N[i] += nx; N[i + 1] += ny; N[i + 2] += nz; } }
  for (let i = 0; i < N.length; i += 3) { const l = Math.hypot(N[i], N[i + 1], N[i + 2]) || 1; N[i] /= l; N[i + 1] /= l; N[i + 2] /= l; } return N;
}

/** Signed distance to a set of surfaces on a 1 cm grid, good to about 6 cm from them. */
export class Body {
  constructor(lo = [-0.8, -0.05, -0.34], hi = [0.8, 1.95, 0.36], h = 0.01) { this.lo = lo; this.h = h; this.n = lo.map((l, i) => Math.ceil((hi[i] - l) / h) + 1); const N = this.n[0] * this.n[1] * this.n[2]; this.d = new Float32Array(N).fill(0.08); this.best = new Float32Array(N).fill(1e9); this.reach = 6; }
  /** Add a surface, grown (or with a negative number shrunk) by `grow`. */
  add(P, T, grow = 0) {
    const N = normals(P, T), { lo, h, n, d, best, reach } = this, [nx, ny, nz] = n;
    for (let t = 0; t < T.length; t += 3) {
      const [a, b, c] = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3], L = Math.max(Math.hypot(P[a] - P[b], P[a + 1] - P[b + 1], P[a + 2] - P[b + 2]), Math.hypot(P[a] - P[c], P[a + 1] - P[c + 1], P[a + 2] - P[c + 2]), Math.hypot(P[c] - P[b], P[c + 1] - P[b + 1], P[c + 2] - P[b + 2])), k = Math.max(1, Math.ceil(L / 0.012));
      for (let i = 0; i <= k; i++) for (let j = 0; j <= k - i; j++) {
        const u = i / k, v = j / k, w = 1 - u - v, q = [0, 1, 2].map((e) => P[a + e] * w + P[b + e] * u + P[c + e] * v), m = [0, 1, 2].map((e) => N[a + e] * w + N[b + e] * u + N[c + e] * v), l = Math.hypot(...m) || 1; for (let e = 0; e < 3; e++) { m[e] /= l; q[e] += m[e] * grow; }
        const [X, Y, Z] = q.map((x, e) => Math.round((x - lo[e]) / h));
        for (let z = Math.max(0, Z - reach); z <= Math.min(nz - 1, Z + reach); z++) for (let y = Math.max(0, Y - reach); y <= Math.min(ny - 1, Y + reach); y++) for (let x = Math.max(0, X - reach); x <= Math.min(nx - 1, X + reach); x++) {
          const dx = lo[0] + x * h - q[0], dy = lo[1] + y * h - q[1], dz = lo[2] + z * h - q[2], r = dx * dx + dy * dy + dz * dz, g = (z * ny + y) * nx + x; if (r < best[g]) { best[g] = r; const s = dx * m[0] + dy * m[1] + dz * m[2]; d[g] = Math.sign(s) * Math.min(0.08, Math.sqrt(r)); }
        }
      }
    }
    return this;
  }
  /** Distance at a point; the slope goes into `g`. */
  at(x, y, z, g) {
    const { lo, h, n: [nx, ny, nz], d } = this, u = clamp((x - lo[0]) / h, 0, nx - 1.001), v = clamp((y - lo[1]) / h, 0, ny - 1.001), w = clamp((z - lo[2]) / h, 0, nz - 1.001), X = u | 0, Y = v | 0, Z = w | 0, a = u - X, b = v - Y, c = w - Z, i = (Z * ny + Y) * nx + X, s = nx, t = nx * ny;
    const p = d[i], q = d[i + 1], r = d[i + s], e = d[i + s + 1], P = d[i + t], Q = d[i + t + 1], R = d[i + t + s], E = d[i + t + s + 1], A = p + (q - p) * a, B = r + (e - r) * a, C = P + (Q - P) * a, D = R + (E - R) * a, F = A + (B - A) * b, G = C + (D - C) * b;
    if (g) { g[0] = ((q - p) * (1 - b) + (e - r) * b) * (1 - c) + ((Q - P) * (1 - b) + (E - R) * b) * c; g[1] = (B - A) * (1 - c) + (D - C) * c; g[2] = G - F; const l = Math.hypot(...g) || 1; g[0] /= l; g[1] /= l; g[2] /= l; } return F + (G - F) * c;
  }
}

/**
 * Let a garment hang. `rest` are the positions it was cut to; `long(i)` gives [ax, ay, az, along, round]: the way the cloth runs at a point and how much
 * longer it is that way and across; `pin(i)` how firmly a point is held where it is (0..1), `free(i)` whether it may pass through the body.
 */
export function drape(m, body, { rest = m.P, long, pin, thick = 0.007, bend = 0.2, give = 2e-8, seconds = 2, sub = 10, drag = 0.6, rub = 0.35, seed = 1, floor = -1, free = () => false }) {
  const P = m.P, n = P.length / 3, V = new Float64Array(n * 3), O = new Float64Array(n * 3), H = Float64Array.from(P), E = edges(m.T), I = new Int32Array(E.length * 2), L = new Float64Array(E.length), J = [], M = [], pins = new Float64Array(n);
  let s = seed; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647) - 0.5; const lg = Array.from({ length: n }, (_, i) => long(i));
  for (let i = 0; i < n; i++) { pins[i] = pin ? pin(i) : 0; if (pins[i] < 1) for (let q = 0; q < 3; q++) P[i * 3 + q] += rnd() * 0.0016; }
  const want = (a, b) => { const x = rest[b * 3] - rest[a * 3], y = rest[b * 3 + 1] - rest[a * 3 + 1], z = rest[b * 3 + 2] - rest[a * 3 + 2], l2 = x * x + y * y + z * z, A = lg[a], B = lg[b], ax = A[0] + B[0], ay = A[1] + B[1], az = A[2] + B[2], al = (x * ax + y * ay + z * az) ** 2 / Math.max(1e-9, ax * ax + ay * ay + az * az), fa = (A[3] + B[3]) / 2, fc = (A[4] + B[4]) / 2; return Math.sqrt(al * fa * fa + Math.max(0, l2 - al) * fc * fc); };
  E.forEach(([a, b, c, d], i) => { I[i * 2] = a; I[i * 2 + 1] = b; L[i] = want(a, b); if (d >= 0) { J.push(c, d); M.push(want(c, d)); } });
  const loose = Uint8Array.from({ length: n }, (_, i) => free(i)), dt = 1 / 60 / sub, soft = give / (dt * dt), g = [0, 0, 0], steps = Math.round(seconds * 60 * sub), hold = Math.exp(-drag * 6 * dt);
  const pull = (a, b, l, k, limit) => { a *= 3; b *= 3; const x = P[b] - P[a], y = P[b + 1] - P[a + 1], z = P[b + 2] - P[a + 2], D = Math.sqrt(x * x + y * y + z * z) || 1e-9; if (limit && D >= l) return; const f = (D - l) / D * k; P[a] += x * f; P[a + 1] += y * f; P[a + 2] += z * f; P[b] -= x * f; P[b + 1] -= y * f; P[b + 2] -= z * f; };
  for (let k = 0; k < steps; k++) {
    const settle = k > steps * 0.8 ? 0.985 : 1;
    for (let i = 0; i < n * 3; i++) { O[i] = P[i]; if (i % 3 === 1) V[i] -= 9.81 * dt; V[i] *= hold * settle; P[i] += clamp(V[i] * dt, -0.002, 0.002); }
    for (let i = 0; i < L.length; i++) pull(I[i * 2], I[i * 2 + 1], L[i], 0.5 / (1 + soft));
    for (let i = 0; i < M.length; i++) pull(J[i * 2], J[i * 2 + 1], M[i], bend * 0.5, true); // cloth resists being folded, not being flat
    for (let i = 0; i < n; i++) {
      const a = i * 3, d = loose[i] ? 1 : body.at(P[a], P[a + 1], P[a + 2], g); if (d < thick) { const f = thick - d; for (let q = 0; q < 3; q++) P[a + q] += g[q] * f; const mx = P[a] - O[a], my = P[a + 1] - O[a + 1], mz = P[a + 2] - O[a + 2], nn = mx * g[0] + my * g[1] + mz * g[2]; P[a] -= (mx - nn * g[0]) * rub; P[a + 1] -= (my - nn * g[1]) * rub; P[a + 2] -= (mz - nn * g[2]) * rub; }
      if (P[a + 1] < floor) { P[a + 1] = floor; P[a] = O[a]; P[a + 2] = O[a + 2]; } const w = pins[i]; if (w) for (let q = 0; q < 3; q++) P[a + q] += (H[a + q] - P[a + q]) * w; for (let q = 0; q < 3; q++) V[a + q] = (P[a + q] - O[a + q]) / dt;
    }
  }
  return m;
}
