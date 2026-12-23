// The ground as physics feels it: the 2 m heightfield blurred by about 5 m, so skis neither chatter on single
// samples nor miss real rollers. Riders are still drawn at the true height; see common.js for how the two meet.
// Stored at 4 m and read through a cubic B-spline, which gives smooth slopes and curvature from 16 MB.
const KERNEL = [0.0265, 0.2341, 0.4788, 0.2341, 0.0265]; // sigma ~1.05 cells; the spline and the halving add the rest

export class Surface {
  constructor(terrain) {
    const n = (this.n = terrain.n >> 1), h = terrain.h, N = terrain.n, tmp = new Float32Array(n * n);
    this.cell = terrain.cell * 2;
    const [k0, k1, k2] = KERNEL, line = new Float32Array(n + 4);
    // rows: halve and blur along x
    for (let j = 0; j < n; j++) {
      const a = j * 2 * N, b = a + N, o = j * n;
      for (let i = 0, c = 0; i < n; i++, c += 2) line[i + 2] = (h[a + c] + h[a + c + 1] + h[b + c] + h[b + c + 1]) * 0.25;
      line[0] = line[1] = line[2]; line[n + 2] = line[n + 3] = line[n + 1];
      for (let i = 0; i < n; i++) tmp[o + i] = (line[i] + line[i + 4]) * k0 + (line[i + 1] + line[i + 3]) * k1 + line[i + 2] * k2;
    }
    // columns: blur along z, a row at a time to stay in cache
    const out = (this.h = new Float32Array(n * n)), row = (j) => (j < 0 ? 0 : j >= n ? n - 1 : j) * n;
    for (let j = 0; j < n; j++) {
      const a = row(j - 2), b = row(j - 1), c = row(j), d = row(j + 1), e = row(j + 2);
      for (let i = 0; i < n; i++) out[c + i] = (tmp[a + i] + tmp[e + i]) * k0 + (tmp[b + i] + tmp[d + i]) * k1 + tmp[c + i] * k2;
    }
  }

  /** Height, or with `out` also the gradient: out.h, out.sx, out.sz (rise per metre along x and z). */
  sample(x, z, out) {
    const n = this.n, h = this.h, top = n - 2.001;
    let u = x / this.cell - 0.5, v = z / this.cell - 0.5;
    u = u < 1 ? 1 : u > top - 1 ? top - 1 : u; v = v < 1 ? 1 : v > top - 1 ? top - 1 : v;
    const i = u | 0, j = v | 0, t = u - i, s = v - j, o = (j - 1) * n + i - 1;
    const t2 = t * t, t3 = t2 * t, s2 = s * s, s3 = s2 * s;
    const a0 = (1 - 3 * t + 3 * t2 - t3) / 6, a1 = (4 - 6 * t2 + 3 * t3) / 6, a2 = (1 + 3 * t + 3 * t2 - 3 * t3) / 6, a3 = t3 / 6;
    const b0 = (1 - 3 * s + 3 * s2 - s3) / 6, b1 = (4 - 6 * s2 + 3 * s3) / 6, b2 = (1 + 3 * s + 3 * s2 - 3 * s3) / 6, b3 = s3 / 6;
    const p = o + n, q = p + n, r = q + n;
    const r0 = h[o] * a0 + h[o + 1] * a1 + h[o + 2] * a2 + h[o + 3] * a3, r1 = h[p] * a0 + h[p + 1] * a1 + h[p + 2] * a2 + h[p + 3] * a3;
    const r2 = h[q] * a0 + h[q + 1] * a1 + h[q + 2] * a2 + h[q + 3] * a3, r3 = h[r] * a0 + h[r + 1] * a1 + h[r + 2] * a2 + h[r + 3] * a3;
    const y = r0 * b0 + r1 * b1 + r2 * b2 + r3 * b3;
    if (!out) return y;
    const d0 = -0.5 + t - t2 * 0.5, d1 = -2 * t + 1.5 * t2, d2 = 0.5 + t - 1.5 * t2, d3 = t2 * 0.5;
    const e0 = -0.5 + s - s2 * 0.5, e1 = -2 * s + 1.5 * s2, e2 = 0.5 + s - 1.5 * s2, e3 = s2 * 0.5;
    out.h = y;
    out.sx = ((h[o] * d0 + h[o + 1] * d1 + h[o + 2] * d2 + h[o + 3] * d3) * b0 + (h[p] * d0 + h[p + 1] * d1 + h[p + 2] * d2 + h[p + 3] * d3) * b1
      + (h[q] * d0 + h[q + 1] * d1 + h[q + 2] * d2 + h[q + 3] * d3) * b2 + (h[r] * d0 + h[r + 1] * d1 + h[r + 2] * d2 + h[r + 3] * d3) * b3) / this.cell;
    out.sz = (r0 * e0 + r1 * e1 + r2 * e2 + r3 * e3) / this.cell;
    return y;
  }
  height(x, z) { return this.sample(x, z); }
}
