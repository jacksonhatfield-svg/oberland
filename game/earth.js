// The ground as people have shaped it: pistes, the features of the run, a road and a stream bed. Written once into data.heights, after the railways have
// their earthworks and before anything reads the ground, so what is drawn, ridden, lit, planted and mapped is all one surface. Plain JavaScript: the checks
// in tools/ ride the same ground.
//
// Every module in game/earth/ gives a list of shapes and is laid over what the modules before it left. Within one module, strips blend where they meet and
// features are then added on top. Nothing here moves the ground under houses, stations, rails or the river.
import { groundworks } from './transit/track.js';
import { YARD } from './transit/site.js';
import pistes from './earth/pistes.js';
import run from './earth/run.js';
import landing from './earth/landing.js';

const LAYERS = [pistes, run, landing];
const WIDE = 8, STEP = 4, BASE = 2000; // strips at least this wide to a side are worked out on a 4 m grid; metres between samples of a centre line; heights are summed from here, to keep their centimetres
const KEEP = 4.5, EASE = 6.5, OUT = 8; // ground this close to a house, a rail or the river stays, and is free again after so many metres more; how far outside a shape its edge is still known

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const sampler = (h, n, cell) => (x, z) => { const top = n - 1.001, u = clamp(x / cell - 0.5, 0, top), v = clamp(z / cell - 0.5, 0, top), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * n + i; return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + n] * (1 - a) + h[o + n + 1] * a) * b; };
const at = (v, i, n) => (v == null ? null : typeof v === 'number' ? v : v[Math.min(v.length - 1, i)]); // one number for the whole line, or one per point

/** Gaussian of `sigma` samples as three box blurs. The ends stay where they are. */
function soften(a, sigma) {
  const n = a.length, r = Math.min(n - 1, Math.round(sigma * 1.0)); if (r < 1) return a; let from = Float64Array.from(a); const first = a[0], last = a[n - 1], get = (f, i) => (i < 0 ? 2 * first - f[-i] : i >= n ? 2 * last - f[2 * n - 2 - i] : f[i]);
  for (let pass = 0; pass < 3; pass++) { const to = new Float64Array(n); let sum = 0; for (let i = -r; i <= r; i++) sum += get(from, i); for (let i = 0; i < n; i++) { to[i] = sum / (2 * r + 1); if (i < n - 1) sum += get(from, i + r + 1) - get(from, i - r); } from = to; }
  return from;
}

/** A line [[x, z], ...] as evenly spaced samples: x, z, along the tangent tx, tz, and for each its place between the given points (for values given per point). `round`: metres over which corners are eased. */
export function trace(line, round = 6, step = STEP) {
  const d = [0]; for (let i = 1; i < line.length; i++) d.push(d[i - 1] + Math.hypot(line[i][0] - line[i - 1][0], line[i][1] - line[i - 1][1])); const length = d[d.length - 1], n = Math.max(2, Math.round(length / step) + 1), gap = length / (n - 1); let X = new Float64Array(n), Z = new Float64Array(n); const own = new Float32Array(n);
  for (let k = 0, i = 1; k < n; k++) { const s = Math.min(length, k * gap); while (i < line.length - 1 && d[i] < s) i++; const f = (s - d[i - 1]) / (d[i] - d[i - 1] || 1); X[k] = line[i - 1][0] + (line[i][0] - line[i - 1][0]) * f; Z[k] = line[i - 1][1] + (line[i][1] - line[i - 1][1]) * f; own[k] = i - 1 + f; }
  X = soften(X, round / gap); Z = soften(Z, round / gap); const tx = new Float32Array(n), tz = new Float32Array(n);
  for (let k = 0; k < n; k++) { const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1), l = Math.hypot(X[b] - X[a], Z[b] - Z[a]) || 1; tx[k] = (X[b] - X[a]) / l; tz[k] = (Z[b] - Z[a]) / l; }
  return { n, gap, length, x: X, z: Z, tx, tz, own };
}
const per = (v, own) => { const i = own | 0, a = at(v, i), f = own - i; return typeof v === 'number' || f < 1e-6 ? a : a + (at(v, i + 1) - a) * f; };

/** What a strip does to the ground, sample by sample: the height of its middle, and how much it falls along and across. */
function design(s, ground) {
  const t = trace(s.line, s.round, s.step || STEP), { n } = t, half = new Float32Array(n), level = s.level ?? 1, most = Math.min(s.cut ?? 3, s.fill ?? 3); let mid = new Float64Array(n), tilt = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const w = (half[k] = per(s.half, t.own[k])), nx = -t.tz[k], nz = t.tx[k], q = [-0.9, -0.45, 0, 0.45, 0.9].map((f) => ground(t.x[k] + nx * w * f, t.z[k] + nz * w * f)), lean = (0.9 * (q[4] - q[0]) + 0.45 * (q[3] - q[1])) / (2.025 * w); // least squares
    mid[k] = s.y ? per(s.y, t.own[k]) : (q[0] + q[1] + q[2] + q[3] + q[4]) / 5; tilt[k] = lean - clamp(lean * level, -0.85 * most / w, 0.85 * most / w); // on a steep traverse no more is levelled than the limits allow
  }
  if (!s.y) mid = soften(mid, (s.smooth ?? 14) / t.gap); tilt = soften(tilt, (s.smooth ?? 14) / t.gap); if (s.bank != null) for (let k = 0; k < n; k++) tilt[k] = per(s.bank, t.own[k]);
  if (s.lift != null) for (let k = 0; k < n; k++) mid[k] += per(s.lift, t.own[k]);
  const fall = new Float32Array(n); for (let k = 0; k < n; k++) { const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1); fall[k] = (mid[b] - mid[a]) / ((b - a) * t.gap); }
  return { ...t, s, half, mid, tilt, fall };
}

/** Sums for one patch of ground on a grid of its own: weights, heights, how firmly each cell is held, and the furthest a shape may cut or fill there. */
class Patch {
  constructor(cell, n, x0, z0, x1, z1) {
    this.cell = cell; this.i0 = clamp(Math.floor(x0 / cell), 0, n - 2); this.j0 = clamp(Math.floor(z0 / cell), 0, n - 2); this.w = clamp(Math.ceil(x1 / cell), this.i0 + 2, n) - this.i0; this.h = clamp(Math.ceil(z1 / cell), this.j0 + 2, n) - this.j0;
    const m = this.w * this.h; this.sum = new Float32Array(m); this.top = new Float32Array(m); this.hold = new Float32Array(m); this.cut = new Float32Array(m); this.fill = new Float32Array(m); this.tw = (this.w >> 4) + 1; this.busy = new Uint8Array(this.tw * ((this.h >> 4) + 1)); // squares of 16 x 16 cells that anything touches
  }
  lay(d, kept, groom) {
    const { cell, i0, j0, w, h, sum, top, hold, cut, fill } = this, { s } = d, shoulder = Math.max(s.shoulder ?? 10, cell), soft = cell > 2 ? 1 / 60 : 1 / 16, maxCut = s.cut ?? 3, maxFill = s.fill ?? 3, N = groom?.n;
    for (let k = 0; k < d.n; k++) {
      const half = d.half[k], R = half + shoulder + cell * 1.6, X = d.x[k], Z = d.z[k], nx = -d.tz[k], nz = d.tx[k], gx = d.tx[k] * d.fall[k] + nx * d.tilt[k], gz = d.tz[k] * d.fall[k] + nz * d.tilt[k], y = d.mid[k] - BASE, R2 = R * R;
      const ja = Math.max(0, Math.ceil((Z - R) / cell - 0.5) - j0), jb = Math.min(h - 1, Math.floor((Z + R) / cell - 0.5) - j0);
      for (let j = ja; j <= jb; j++) {
        const dz = (j + j0 + 0.5) * cell - Z, r = Math.sqrt(R2 - dz * dz) || 0, ia = Math.max(0, Math.ceil((X - r) / cell - 0.5) - i0), ib = Math.min(w - 1, Math.floor((X + r) / cell - 0.5) - i0); if (ib < ia) continue;
        const row = (j >> 4) * this.tw; for (let i = ia >> 4; i <= ib >> 4; i++) this.busy[row + i] = 1;
        for (let i = ia, o = j * w + ia, dx = (ia + i0 + 0.5) * cell - X; i <= ib; i++, o++, dx += cell) {
          const d2 = dx * dx + dz * dz; let q = 1 / (1 + d2 * soft); q *= q; q *= q; sum[o] += q; top[o] += q * (y + gx * dx + gz * dz); cut[o] += q * maxCut; fill[o] += q * maxFill;
          const e = half - Math.sqrt(d2); let m = e >= 0 ? 1 : 1 + e / shoulder; if (m > 0) { if (m < 1) m = m * m * (3 - 2 * m); if (kept) m *= 1 - kept((i + i0 + 0.5) * cell, (j + j0 + 0.5) * cell); if (m > hold[o]) hold[o] = m; }
          if (groom && e > -OUT) { const g = (j + j0) * N + i + i0; if (e + OUT > groom.edge[g]) { groom.edge[g] = e + OUT; groom.side[g] = dx * nx + dz * nz; groom.run[g] = s.run + 1; } }
        }
      }
    }
  }
  /** Bring the ground to what the sums say. */
  settle(H, n, cell) {
    const { w, h, sum, top, hold, cut, fill, i0, j0 } = this, k = this.cell / cell;
    for (let bj = 0; bj < (h >> 4) + 1; bj++) for (let bi = 0; bi < this.tw; bi++) if (this.busy[bj * this.tw + bi]) for (let j = bj << 4; j < Math.min(h, (bj << 4) + 16); j++) for (let i = bi << 4, o = j * w + i; i < Math.min(w, (bi << 4) + 16); i++, o++) if (sum[o]) { const q = 1 / sum[o]; top[o] = top[o] * q + BASE; cut[o] *= q; fill[o] *= q; }
    for (let bj = 0; bj < (h >> 4) + 1; bj++) for (let bi = 0; bi < this.tw; bi++) {
      if (!this.busy[bj * this.tw + bi]) continue;
      if (k === 1) { for (let j = bj << 4; j < Math.min(h, (bj << 4) + 16); j++) for (let i = bi << 4, o = j * w + i; i < Math.min(w, (bi << 4) + 16); i++, o++) if (hold[o] > 0) { const c = (j + j0) * n + i + i0; H[c] += hold[o] * clamp(top[o] - H[c], -cut[o], fill[o]); } continue; }
      // from the coarse grid to the fine one; a square reaches half a cell into the next, so each fine cell is taken by the square its own coarse cell lies in
      for (let r = (bj << 4) * k; r < Math.min(h, (bj << 4) + 16) * k; r++) { const v = (r + 0.5) / k - 0.5, j = clamp(Math.floor(v), 0, h - 2), b = clamp(v - j, 0, 1);
        for (let c = (bi << 4) * k; c < Math.min(w, (bi << 4) + 16) * k; c++) {
          const u = (c + 0.5) / k - 0.5, i = clamp(Math.floor(u), 0, w - 2), a = clamp(u - i, 0, 1), o = j * w + i, A = (1 - a) * (1 - b), B = a * (1 - b), C = (1 - a) * b, D = a * b, m = hold[o] * A + hold[o + 1] * B + hold[o + w] * C + hold[o + w + 1] * D; if (m <= 0) continue;
          let S = 0, T = 0, U = 0, F = 0; const p0 = sum[o] ? A : 0, p1 = sum[o + 1] ? B : 0, p2 = sum[o + w] ? C : 0, p3 = sum[o + w + 1] ? D : 0; S = 1 / (p0 + p1 + p2 + p3); T = (top[o] * p0 + top[o + 1] * p1 + top[o + w] * p2 + top[o + w + 1] * p3) * S; U = (cut[o] * p0 + cut[o + 1] * p1 + cut[o + w] * p2 + cut[o + w + 1] * p3) * S; F = (fill[o] * p0 + fill[o + 1] * p1 + fill[o + w] * p2 + fill[o + w + 1] * p3) * S;
          const q = (r + j0 * k) * n + c + i0 * k; H[q] += m * clamp(T - H[q], -U, F);
        }
      }
    }
  }
}
/** What stays where it is, on the 4 m grid: 1 at a house, a station, rails or (in `all`) the river, and 0 where the ground is free again. */
function standing(data, m, cell) {
  const built = new Float32Array(m * m), all = new Float32Array(m * m);
  /** An upright box: centre, direction of its first side, half sides. */
  const box = (x, z, c, s, w, d, wet) => {
    const R = Math.hypot(w, d) + KEEP + EASE; for (let j = Math.max(0, Math.ceil((z - R) / cell - 0.5)); j <= Math.min(m - 1, (z + R) / cell - 0.5); j++) for (let i = Math.max(0, Math.ceil((x - R) / cell - 0.5)); i <= Math.min(m - 1, (x + R) / cell - 0.5); i++) {
      const dx = (i + 0.5) * cell - x, dz = (j + 0.5) * cell - z, a = Math.max(0, Math.abs(dx * c + dz * s) - w), b = Math.max(0, Math.abs(dz * c - dx * s) - d), v = 1 - ease((Math.sqrt(a * a + b * b) - KEEP) / EASE), o = j * m + i; if (v > all[o]) all[o] = v; if (!wet && v > built[o]) built[o] = v; } };
  for (const o of data.features.obbs) if (o[4] > 0.1) box(o[0], o[1], o[2], o[3], o[4], o[5]);
  for (const { site } of data.features.aerial) if (site) { const [w, from, to] = site.spec.pad; for (const { back, dir } of site.ends) box(back.x + dir.x * (from + to) / 2, back.z + dir.z * (from + to) / 2, dir.x, dir.z, (to - from) / 2, w); }
  for (const t of data.tracks || []) for (let i = 0; i < t.n; i += 2) box(t.x[i], t.z[i], 1, 0, 3.5, 3.5);
  box((YARD.x0 + YARD.x1) / 2, (YARD.z0 + YARD.z1) / 2, 1, 0, (YARD.x1 - YARD.x0) / 2, (YARD.z1 - YARD.z0) / 2);
  for (const { poly, p } of data.features.water) if (poly && p.length > 2) {
    for (let i = 0; i < p.length; i++) { const [x, z] = p[i], [u, v] = p[(i + 1) % p.length], l = Math.hypot(u - x, v - z), k = Math.max(1, Math.ceil(l / 5)); for (let q = 0; q < k; q++) box(x + (u - x) * q / k, z + (v - z) * q / k, 1, 0, 1, 1, true); }
    let z0 = 1e9, z1 = -1e9; for (const [, z] of p) { z0 = Math.min(z0, z); z1 = Math.max(z1, z); } for (let j = Math.max(0, Math.ceil(z0 / cell - 0.5)); j <= Math.min(m - 1, z1 / cell - 0.5); j++) { // and all that lies between the banks
      const z = (j + 0.5) * cell, cross = []; for (let i = 0, q = p.length - 1; i < p.length; q = i++) if (p[i][1] > z !== p[q][1] > z) cross.push(((p[q][0] - p[i][0]) * (z - p[i][1])) / (p[q][1] - p[i][1]) + p[i][0]); cross.sort((a, b) => a - b);
      for (let q = 0; q + 1 < cross.length; q += 2) for (let i = Math.max(0, Math.ceil(cross[q] / cell - 0.5)); i <= Math.min(m - 1, cross[q + 1] / cell - 0.5); i++) all[j * m + i] = 1; }
  }
  return { built, all };
}

// What a feature adds at (u, v), metres along its heading and to its right, for a height of 1. L: length, H: half its width, side: metres over which its flanks run out.
const flank = (v, H, side) => 1 - ease((Math.abs(v) - H) / side), bell = (r2) => (r2 >= 1 ? 0 : (1 - r2) * (1 - r2));
const FORMS = {
  /** `at` is the lip. It rises over `length` before it, steeper towards the end (`curve`, 1: a plain wedge), and falls away within `drop` metres behind. */
  kicker: { box: (f) => [-f.length, f.drop, f.H + f.side], add: (u, v, f) => (u <= -f.length || u >= f.drop ? 0 : u <= 0 ? (1 + u / f.length) ** f.curve : 1 - ease(u / f.drop)) * flank(v, f.H, f.side) },
  roller: { box: (f) => [-f.length / 2, f.length / 2, f.H + f.side], add: (u, v, f) => (Math.abs(u) >= f.length / 2 ? 0 : 0.5 + 0.5 * Math.cos((2 * Math.PI * u) / f.length)) * flank(v, f.H, f.side) },
  mound: { box: (f) => [-f.length / 2, f.length / 2, f.H], add: (u, v, f) => bell((2 * u / f.length) ** 2 + (v / f.H) ** 2) },
  bowl: { box: (f) => [-f.length / 2, f.length / 2, f.H], add: (u, v, f) => -bell((2 * u / f.length) ** 2 + (v / f.H) ** 2) },
  gully: { box: (f) => [-f.length / 2, f.length / 2, f.H], add: (u, v, f) => -bell((v / f.H) ** 2) * ease((f.length / 2 - Math.abs(u)) / f.ends) },
  channel: { box: (f) => [-f.length / 2, f.length / 2, f.H], add: (u, v, f) => -ease((f.H - Math.abs(v)) / (f.H * (1 - f.flat))) * ease((f.length / 2 - Math.abs(u)) / f.ends) },
};

/** Shape data.heights once. Leaves data.earth behind: `cleared(x, z)` where trees make way, `fell(trees)` to take them out, `groom` for the pistes and `ms`, the time it took. */
export function shapeEarth(data, layers = LAYERS) {
  const t0 = performance.now(), { n, cell, size } = data.meta, H = data.heights, ground = sampler(H, n, cell), m = n >> 1, big = cell * 2;
  const lists = layers.map((layer) => (typeof layer === 'function' ? null : layer)); let kept = null;
  const open = new Float32Array(m * m), groom = { n: m, cell: big, edge: new Float32Array(m * m), side: new Float32Array(m * m), run: new Uint8Array(m * m), out: OUT }; // `open`: metres inside the ground that is cleared of trees, plus OUT; `edge` the same for the nearest piste
  const clear = (x, z, r, test) => { for (let j = Math.max(0, Math.ceil((z - r) / big - 0.5)); j <= Math.min(m - 1, (z + r) / big - 0.5); j++) for (let i = Math.max(0, Math.ceil((x - r) / big - 0.5)); i <= Math.min(m - 1, (x + r) / big - 0.5); i++) { const e = test((i + 0.5) * big - x, (j + 0.5) * big - z) + OUT, o = j * m + i; if (e > open[o]) open[o] = e; } };
  const between = (f, x, z) => { const u = clamp(x / big - 0.5, 0, m - 1.001), v = clamp(z / big - 0.5, 0, m - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * m + i; return (f[o] * (1 - a) + f[o + 1] * a) * (1 - b) + (f[o + m] * (1 - a) + f[o + m + 1] * a) * b; };
  const guard = (s) => { if (s.over === 'all') return null; kept ||= standing(data, m, big); const f = s.over === 'water' ? kept.built : kept.all; return (x, z) => between(f, x, z); }; // 0: free, 1: stays

  layers.forEach((layer, q) => {
    const list = lists[q] || layer({ ground, features: data.features, size, tracks: data.tracks }) || []; if (!list.length) return;
    const strips = list.filter((s) => s.line && !FORMS[s.kind]).map((s) => { const thin = s.fine ?? Math.min(...[s.half].flat()) < WIDE; return Object.assign(design(thin ? { step: 2, ...s } : s, ground), { thin }); });
    for (const thin of [false, true]) {
      const some = strips.filter((d) => d.thin === thin); if (!some.length) continue; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (const d of some) for (let k = 0; k < d.n; k++) { const r = d.half[k] + (d.s.shoulder ?? 10) + 4 * big; x0 = Math.min(x0, d.x[k] - r); z0 = Math.min(z0, d.z[k] - r); x1 = Math.max(x1, d.x[k] + r); z1 = Math.max(z1, d.z[k] + r); }
      const patch = new Patch(thin ? cell : big, thin ? n : m, x0, z0, x1, z1);
      for (const d of some) patch.lay(d, guard(d.s), !thin && d.s.run != null ? groom : null);
      patch.settle(H, n, cell);
      for (const d of some) if ((d.s.clear ?? 2) != null && d.s.clear !== false) { const c = d.s.clear ?? 2; for (let k = 0; k < d.n; k++) clear(d.x[k], d.z[k], d.half[k] + c + OUT, (dx, dz) => d.half[k] + c - Math.sqrt(dx * dx + dz * dz)); }
    }
    for (const s of list) if (FORMS[s.kind]) (s.line ? trough : feature)(s);
  });

  function feature(s) {
    const form = FORMS[s.kind], f = { drop: 3, curve: 1.8, ends: Math.min(12, s.length / 3), flat: 0.5, ...s, H: s.width / 2 }; f.side = s.side ?? Math.max(3, s.height * 1.5);
    const [x, z] = s.at, sin = Math.sin(s.yaw || 0), cos = Math.cos(s.yaw || 0), [u0, u1, w] = form.box(f), k = guard(s), c = s.clear ?? 1, U = (u0 + u1) / 2, L = (u1 - u0) / 2, cx = x + sin * U, cz = z + cos * U, R = Math.hypot(L, w);
    for (let j = Math.max(0, Math.ceil((cz - R) / cell - 0.5)); j <= Math.min(n - 1, (cz + R) / cell - 0.5); j++) for (let i = Math.max(0, Math.ceil((cx - R) / cell - 0.5)); i <= Math.min(n - 1, (cx + R) / cell - 0.5); i++) {
      const X = (i + 0.5) * cell, Z = (j + 0.5) * cell, dx = X - x, dz = Z - z, a = form.add(dx * sin + dz * cos, dz * sin - dx * cos, f); if (a) H[j * n + i] += a * s.height * (k ? 1 - k(X, Z) : 1);
    }
    if (c !== false) clear(cx, cz, R + c + OUT, (dx, dz) => Math.min(L + c - Math.abs(dx * sin + dz * cos), w + c - Math.abs(dz * sin - dx * cos)));
  }
  /** A gully or channel along a line: a bed that never rises, `height` below the ground, with banks that run out at half the width. */
  function trough(s) {
    const t = trace(s.line, s.round ?? 5, 2), flat = s.flat ?? (s.kind === 'channel' ? 0.5 : 0), k = guard(s), best = new Map(), ends = s.ends ?? 8, c = s.clear ?? 1, half = new Float32Array(t.n), bed = Float64Array.from(t.x, (x, i) => ground(x, t.z[i]));
    let low = s.y ? bed.map((_, i) => per(s.y, t.own[i])) : soften(bed, (s.smooth ?? 6) / t.gap).map((y) => y - s.height); if (!s.y) { if (low[0] < low[t.n - 1]) { for (let i = t.n - 2; i >= 0; i--) low[i] = Math.min(low[i], low[i + 1]); } else for (let i = 1; i < t.n; i++) low[i] = Math.min(low[i], low[i - 1]); }
    for (let q = 0; q < t.n; q++) { const w = (half[q] = per(s.width, t.own[q]) / 2); for (let j = Math.ceil((t.z[q] - w) / cell - 0.5); j <= (t.z[q] + w) / cell - 0.5; j++) for (let i = Math.ceil((t.x[q] - w) / cell - 0.5); i <= (t.x[q] + w) / cell - 0.5; i++) { if (i < 0 || j < 0 || i >= n || j >= n) continue; const dx = (i + 0.5) * cell - t.x[q], dz = (j + 0.5) * cell - t.z[q], d = Math.hypot(dx, dz), o = j * n + i, old = best.get(o); if (d < w && (!old || d < old[0])) best.set(o, [d, q, dx * t.tx[q] + dz * t.tz[q]]); }
      if (c !== false) clear(t.x[q], t.z[q], w + c + OUT, (dx, dz) => w + c - Math.hypot(dx, dz)); }
    for (const [o, [d, q, u]] of best) { const w = half[q], m = ease((w - d) / (w * (1 - flat))) * ease(Math.min(q, t.n - 1 - q) * t.gap / ends) * (k ? 1 - k((o % n + 0.5) * cell, (Math.floor(o / n) + 0.5) * cell) : 1), y = low[q] + (low[Math.min(t.n - 1, q + 1)] - low[q]) / t.gap * u; if (y < H[o] || s.y) H[o] += (y - H[o]) * m; }
  }

  const earth = (data.earth = {
    groom, ms: performance.now() - t0,
    cleared: (x, z) => between(open, x, z) > OUT,
    /** Metres inside the nearest piste, down to -8 outside it. */
    groomed: (x, z) => between(groom.edge, x, z) - OUT,
    /** Height 0 marks a tree as gone for everyone who reads the records. */
    fell(trees) { const { records: rec, counts } = trees, k = size / 65535; let total = 0, gone = 0; for (const c of counts) total += c; for (let i = 0, o = 0; i < total; i++, o += 6) { const x = rec.getUint16(o, true) * k, z = rec.getUint16(o + 2, true) * k; if (open[(z / big | 0) * m + (x / big | 0)] > OUT - 4 && earth.cleared(x, z) && rec.getUint8(o + 4)) { rec.setUint8(o + 4, 0); gone++; } } return gone; },
  });
  if (data.trees) earth.fell(data.trees);
  return earth;
}

/** Everything that moves earth, in its order. */
export function prepareGround(data) { groundworks(data); return shapeEarth(data); }
