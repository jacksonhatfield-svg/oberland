// Centre lines: smoothing, and even samples along them.

/** Gaussian of `sigma` samples as three box blurs. The ends stay where they are. */
export function soften(a, sigma) {
  const n = a.length, r = Math.min(n - 1, Math.round(sigma * 1.0)); if (r < 1) return a; let from = Float64Array.from(a); const first = a[0], last = a[n - 1], get = (f, i) => (i < 0 ? 2 * first - f[-i] : i >= n ? 2 * last - f[2 * n - 2 - i] : f[i]);
  for (let pass = 0; pass < 3; pass++) { const to = new Float64Array(n); let sum = 0; for (let i = -r; i <= r; i++) sum += get(from, i); for (let i = 0; i < n; i++) { to[i] = sum / (2 * r + 1); if (i < n - 1) sum += get(from, i + r + 1) - get(from, i - r); } from = to; }
  return from;
}

/** A line [[x, z], ...] as evenly spaced samples: x, z, along the tangent tx, tz, and for each its place between the given points (for values given per point). `round`: metres over which corners are eased. */
export function trace(line, round = 6, step = 4) {
  const d = [0]; for (let i = 1; i < line.length; i++) d.push(d[i - 1] + Math.sqrt((line[i][0] - line[i - 1][0]) ** 2 + (line[i][1] - line[i - 1][1]) ** 2)); const length = d[d.length - 1], n = Math.max(2, Math.round(length / step) + 1), gap = length / (n - 1); let X = new Float64Array(n), Z = new Float64Array(n); const own = new Float32Array(n);
  for (let k = 0, i = 1; k < n; k++) { const s = Math.min(length, k * gap); while (i < line.length - 1 && d[i] < s) i++; const f = (s - d[i - 1]) / (d[i] - d[i - 1] || 1); X[k] = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f; Z[k] = line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f; own[k] = i - 1 + f; }
  X = soften(X, round / gap); Z = soften(Z, round / gap); const tx = new Float32Array(n), tz = new Float32Array(n);
  for (let k = 0; k < n; k++) { const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), l = Math.sqrt((X[b] - X[a]) ** 2 + (Z[b] - Z[a]) ** 2) || 1; tx[k] = (X[b] - X[a]) / l; tz[k] = (Z[b] - Z[a]) / l; }
  return { n, gap, length, x: X, z: Z, tx, tz, own };
}
