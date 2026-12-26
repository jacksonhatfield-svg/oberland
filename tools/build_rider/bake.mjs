// From cloth to pictures: every corner of the fine mesh is drawn into the sheet, and what the coarse mesh in the game cannot show (folds, stitches, pockets) goes into its colours and its normal map.
import { clamp, step } from './source.mjs';

export const SS = 2; // painted at twice the size and reduced
/** Visit every texel of the triangles `C` (corner numbers) whose picture coordinates (in texels of a w x h sheet) are in `X`. */
export function raster(C, X, w, h, visit) {
  for (let t = 0; t < C.length; t += 3) {
    const a = C[t], b = C[t + 1], c = C[t + 2], ax = X[a * 2], ay = X[a * 2 + 1], bx = X[b * 2], by = X[b * 2 + 1], cx = X[c * 2], cy = X[c * 2 + 1], den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy) - 0.5)); y <= Math.min(h - 1, Math.ceil(Math.max(ay, by, cy))); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx) - 0.5)); x <= Math.min(w - 1, Math.ceil(Math.max(ax, bx, cx))); x++) {
      const u = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / den, v = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / den, q = 1 - u - v; if (u < -2e-3 || v < -2e-3 || q < -2e-3) continue; visit(y * w + x, u, v, q, t);
    }
  }
}
let seed = 7; const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647), lat = Float32Array.from({ length: 4096 }, rnd);
export const noise = (x, y, z = 0) => { const X = Math.floor(x), Y = Math.floor(y), Z = Math.floor(z), f = [x - X, y - Y, z - Z].map((t) => t * t * (3 - 2 * t)); let r = 0; for (let i = 0; i < 8; i++) { const a = i & 1, b = (i >> 1) & 1, c = i >> 2; r += lat[(((X + a) * 73) ^ ((Y + b) * 179) ^ ((Z + c) * 283)) & 4095] * (a ? f[0] : 1 - f[0]) * (b ? f[1] : 1 - f[1]) * (c ? f[2] : 1 - f[2]); } return r; };
export const line = (d, w, soft = 0.0009) => 1 - step(w - soft, w + soft, Math.abs(d)), band = (x, a, b, soft = 0.0012) => step(a - soft, a + soft, x) * (1 - step(b - soft, b + soft, x));
/** Distance to a segment. */
export const seg = (px, py, ax, ay, bx, by) => { const dx = bx - ax, dy = by - ay, t = clamp(((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)); return Math.hypot(px - ax - dx * t, py - ay - dy * t); };

/** One square of the sheet while it is being painted: colour (linear), bend of the surface, roughness and how ribbed the cloth is. */
export class Leaf {
  constructor(w, h) { this.w = w; this.h = h; const W = w * SS, H = h * SS, N = W * H; this.W = W; this.H = H; this.col = new Float32Array(N * 3); this.alpha = null; this.rough = new Float32Array(N); this.rib = new Float32Array(N); this.high = new Float32Array(N); this.n = new Float32Array(N * 3); this.unit = new Float32Array(N); this.part = new Uint8Array(N); }
  /** Raised and pressed-in paint becomes slope, the way the light will see it. */
  relief() { const { W, H, high, n, unit, part } = this; for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) { const i = y * W + x; if (!part[i]) continue; const q = (j) => (part[j] === part[i] ? high[j] : high[i]), k = 2 * unit[i]; n[i * 3] -= clamp((q(i + 1) - q(i - 1)) / k, -1.3, 1.3); n[i * 3 + 1] -= clamp((q(i + W) - q(i - W)) / k, -1.3, 1.3); } return this; }
  /** Reduce, and let the colours run over the edges so distant versions do not pick up what lies between the pieces. Writes bytes into the big sheets at (X, Y). */
  into(sheets, X, Y) {
    const { w, h, W, col, rough, rib, n, part, alpha } = this, N = w * h, f = new Float32Array(N * 9), hit = new Uint8Array(N);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const o = (y * w + x) * 9; let k = 0, al = 0; for (let j = 0; j < SS; j++) for (let i = 0; i < SS; i++) { const q = (y * SS + j) * W + x * SS + i; if (!part[q]) continue; k++; for (let e = 0; e < 3; e++) { f[o + e] += col[q * 3 + e]; f[o + 3 + e] += n[q * 3 + e]; } f[o + 6] += rough[q]; f[o + 7] += rib[q]; al += alpha ? alpha[q] : 1; } if (k) { hit[y * w + x] = 1; for (let e = 0; e < 8; e++) f[o + e] /= k; f[o + 8] = al / k; } }
    for (let r = 0; r < 12; r++) { const was = hit.slice(); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x; if (was[i]) continue; let k = 0; const s = new Float32Array(9); for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const u = x + a, v = y + b; if (u < 0 || v < 0 || u >= w || v >= h || !was[v * w + u]) continue; k++; for (let e = 0; e < 9; e++) s[e] += f[(v * w + u) * 9 + e]; } if (k) { hit[i] = 1; for (let e = 0; e < 9; e++) f[i * 9 + e] = s[e] / k; } } }
    const enc = (x) => Math.round(255 * (x <= 0.0031308 ? 12.92 * Math.max(0, x) : 1.055 * Math.min(1, x) ** (1 / 2.4) - 0.055));
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const i = y * w + x, o = i * 9, q = (Y + y) * sheets.w + X + x; if (!hit[i]) continue; for (let e = 0; e < 3; e++) sheets.col[q * 4 + e] = enc(f[o + e]); sheets.col[q * 4 + 3] = alpha ? Math.round(clamp(f[o + 8]) * 255) : 255; const l = Math.hypot(f[o + 3], f[o + 4], f[o + 5]) || 1; for (let e = 0; e < 3; e++) sheets.nrm[q * 3 + e] = Math.round(f[o + 3 + e] / l * 127.5 + 127.5); sheets.orm[q * 3] = Math.round(clamp(f[o + 7]) * 255); sheets.orm[q * 3 + 1] = Math.round(clamp(f[o + 6]) * 255); }
  }
}
export const sheets = (w, h) => { const s = { w, h, col: new Uint8Array(w * h * 4).fill(255), nrm: new Uint8Array(w * h * 3).fill(128), orm: new Uint8Array(w * h * 3) }; for (let i = 0; i < w * h; i++) { s.nrm[i * 3 + 2] = 255; s.orm[i * 3 + 1] = 190; for (let e = 0; e < 3; e++) s.col[i * 4 + e] = 90; } return s; };

/** For every texel the frame the game will use there: the coarse surface's normal, and which way u and v run (scaled as three.js does). `verts`: { p, n, uv (texels of the leaf) }. */
export function frames(leaf, verts, tris) {
  const { W, H } = leaf, F = new Float32Array(W * H * 9), X = new Float64Array(verts.length * 2); verts.forEach((q, i) => { X[i * 2] = q.uv[0] * SS; X[i * 2 + 1] = q.uv[1] * SS; }); const C = tris.flat(), G = [];
  for (let t = 0; t < C.length; t += 3) { const [a, b, c] = [verts[C[t]], verts[C[t + 1]], verts[C[t + 2]]], e = b.p.clone().sub(a.p), f = c.p.clone().sub(a.p), n = e.clone().cross(f), A = n.length() || 1e-12, s0 = b.uv[0] - a.uv[0], t0 = b.uv[1] - a.uv[1], s1 = c.uv[0] - a.uv[0], t1 = c.uv[1] - a.uv[1]; n.divideScalar(A); const ep = f.clone().cross(n), fp = n.clone().cross(e); // gradients of u and v on the triangle
    const T = ep.clone().multiplyScalar(s0).addScaledVector(fp, s1).divideScalar(A), D = ep.multiplyScalar(t0).addScaledVector(fp, t1).divideScalar(A), k = 1 / Math.max(T.length(), D.length(), 1e-9); G.push([T.multiplyScalar(k), D.multiplyScalar(k), k / SS]); }
  raster(C, X, W, H, (i, u, v, q, t) => { const [a, b, c] = [verts[C[t]].n, verts[C[t + 1]].n, verts[C[t + 2]].n], [T, D, unit] = G[t / 3], o = i * 9; let x = a.x * u + b.x * v + c.x * q, y = a.y * u + b.y * v + c.y * q, z = a.z * u + b.z * v + c.z * q; const l = Math.hypot(x, y, z) || 1; F[o] = x / l; F[o + 1] = y / l; F[o + 2] = z / l; F[o + 3] = T.x; F[o + 4] = T.y; F[o + 5] = T.z; F[o + 6] = D.x; F[o + 7] = D.y; F[o + 8] = D.z; leaf.unit[i] = unit; });
  return F;
}
/** A direction in the frame at texel `i`. */
export function inFrame(F, i, n, out) {
  const o = i * 9, N = [F[o], F[o + 1], F[o + 2]], T = [F[o + 3], F[o + 4], F[o + 5]], D = [F[o + 6], F[o + 7], F[o + 8]], x = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], DN = x(D, N), det = dot(T, DN);
  if (Math.abs(det) < 1e-5) { out[0] = out[1] = 0; out[2] = 1; return out; } out[0] = dot(n, DN) / det; out[1] = dot(n, x(N, T)) / det; out[2] = dot(n, x(T, D)) / det; const k = Math.max(0.28, out[2]); out[0] = clamp(out[0] / k, -2.2, 2.2); out[1] = clamp(out[1] / k, -2.2, 2.2); out[2] = 1; return out;
}
