// The ground as people have shaped it: pistes, the features of the run, a road and a stream bed. Written once into data.heights, after the railways have
// their earthworks and before anything reads the ground, so what is drawn, ridden, lit, planted and mapped is all one surface. Plain JavaScript: the checks
// in tools/ ride the same ground.
//
// Every module in game/earth/ gives a list of shapes and is laid over what the modules before it left. Within one module, strips blend where they meet and
// features are then added on top. Nothing here moves the ground under houses, stations, rails or the river.
import { groundworks } from './transit/track.js';
import { YARD } from './transit/site.js';
import { soften, trace } from './earth/trace.js';
import pistes from './earth/pistes.js';
import run, { rim } from './earth/run.js';
import landing from './earth/landing.js';

const LAYERS = [(hill) => [...pistes(hill), ...run(hill)], rim, landing]; // the run lies on the pistes but is measured against the hill as surveyed, so that its banks and theirs do not add up to a wall
const RACE = 250; // the number of the run among the pistes: its edges are known by themselves, for the lines of dye and everything else that marks it
const WIDE = 8, STEP = 6, BASE = 2000; // strips at least this wide to a side are worked out on a 4 m grid; metres between samples of their centre lines; heights are summed from here, to keep their centimetres
const KEEP = 4.5, EASE = 11, OUT = 8, DEEP = 44, DIVE = 22, ONE = 65535; // ground this close to a house, a rail or the river stays, and is free again after so many metres more; how far outside a shape its edge is still known; how far down the back of a drift is followed, and how deep both its ends go under; `stays altogether` in the table of what stays

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), ease = (t) => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
const sampler = (h, n, cell) => (x, z) => { const top = n - 1.001, u = clamp(x / cell - 0.5, 0, top), v = clamp(z / cell - 0.5, 0, top), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * n + i; return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + n] * (1 - a) + h[o + n + 1] * a) * b; };
/** Between the cells of a 4 m grid, m to a side. */
const between = (f, m, x, z) => { const u = clamp(x / 4 - 0.5, 0, m - 1.001), v = clamp(z / 4 - 0.5, 0, m - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * m + i; return (f[o] * (1 - a) + f[o + 1] * a) * (1 - b) + (f[o + m] * (1 - a) + f[o + m + 1] * a) * b; };
const at = (v, i, n) => (v == null ? null : typeof v === 'number' ? v : v[Math.min(v.length - 1, i)]); // one number for the whole line, or one per point

const per = (v, own) => { const i = own | 0, a = at(v, i), f = own - i; return typeof v === 'number' || f < 1e-6 ? a : a + (at(v, i + 1) - a) * f; };

/** The widest its shoulders may grow: `wide`, or what suits a path. */
const shoulders = (s) => s.wide ?? (s.steep ? 46 : 24);
/** What a strip does to the ground, sample by sample: the height of its middle, and how much it falls along and across. */
function design(s, step, ground) {
  const t = trace(s.line, s.round, step), { n } = t, half = new Float32Array(n), level = s.level ?? 1, most = Math.min(s.cut ?? 3, s.fill ?? 3); let mid = new Float64Array(n), tilt = new Float64Array(n);
  for (let k = 0; k < n; k++) {
    const w = (half[k] = per(s.half, t.own[k])), nx = -t.tz[k], nz = t.tx[k], x = t.x[k], z = t.z[k], a = ground(x - nx * w * 0.9, z - nz * w * 0.9), b = ground(x - nx * w * 0.45, z - nz * w * 0.45), c = ground(x, z), d = ground(x + nx * w * 0.45, z + nz * w * 0.45), e = ground(x + nx * w * 0.9, z + nz * w * 0.9), lean = (0.9 * (e - a) + 0.45 * (d - b)) / (2.025 * w); // least squares
    mid[k] = s.y ? per(s.y, t.own[k]) : (a + b + c + d + e) / 5; tilt[k] = lean - clamp(lean * level, -0.85 * most / w, 0.85 * most / w); // on a steep traverse no more is levelled than the limits allow
  }
  if (!s.y) mid = soften(mid, (s.smooth ?? 14) / t.gap); else if (s.soft) mid = soften(mid, s.soft / t.gap); tilt = soften(tilt, (s.smooth ?? 14) / t.gap); if (s.bank != null) for (let k = 0; k < n; k++) tilt[k] = per(s.bank, t.own[k]);
  if (s.lift != null) for (let k = 0; k < n; k++) mid[k] += per(s.lift, t.own[k]);
  const fall = new Float32Array(n); for (let k = 0; k < n; k++) { const a = Math.max(0, k - 1), b = Math.min(n - 1, k + 1); fall[k] = (mid[b] - mid[a]) / ((b - a) * t.gap); }
  // the shoulder on either side grows with what there is to blend away at that edge (`long` metres for each), so that a bank never gets steeper than about 1 in 2, or than `steep` where a wall is wanted
  let left = new Float64Array(n), right = new Float64Array(n); const least = s.shoulder ?? 10, run = s.steep ? 1.5 / s.steep : s.long ?? 3.6, widest = Math.max(least, shoulders(s)); for (const [f, out] of [[-1, left], [1, right]]) for (let k = 0; k < n; k++) { const w = half[k] * f; out[k] = clamp(run * Math.abs(mid[k] + tilt[k] * w - ground(t.x[k] - t.tz[k] * w, t.z[k] + t.tx[k] * w)), least, widest); }
  left = soften(left, 8 / t.gap); right = soften(right, 8 / t.gap);
  return { ...t, s, half, mid, tilt, fall, left, right };
}

/** Sums for one patch of ground on a grid of its own: weights, heights, how firmly each cell is held, and the furthest a shape may cut or fill there. */
class Patch {
  constructor(cell, n, x0, z0, x1, z1, limits, pool) {
    this.cell = cell; this.i0 = clamp(Math.floor(x0 / cell), 0, n - 2); this.j0 = clamp(Math.floor(z0 / cell), 0, n - 2); this.w = clamp(Math.ceil(x1 / cell), this.i0 + 2, n) - this.i0; this.h = clamp(Math.ceil(z1 / cell), this.j0 + 2, n) - this.j0;
    const m = this.w * this.h; this.pool = pool.find((q) => q[0].length >= m) || [0, 1, 2].map(() => new Float32Array(m)); [this.sum, this.top, this.hold] = this.pool; this.limits = limits; this.cut = limits ? null : new Float32Array(m); this.fill = limits ? null : new Float32Array(m); // one pair for all, or summed like the heights
    this.tw = (this.w >> 4) + 1; this.busy = new Uint8Array(this.tw * ((this.h >> 4) + 1)); // squares of 16 x 16 cells that anything touches
  }
  /** `kept`: what stays, on the 4 m grid. `open` and `groom` are only for grids of that size. */
  lay(d, kept, open, groom) {
    const { cell, i0, j0, w, h, sum, top, hold, cut, fill, busy, tw } = this, { s } = d, coarse = cell > 2, soft = coarse ? 1 / 180 : 1 / 16, maxCut = s.cut ?? 3, maxFill = s.fill ?? 3, near = d.gap / 2;
    const M = kept?.length ? Math.sqrt(kept.length) : 0, edge = groom?.edge, side = groom?.side, run = groom?.run, c = open ? s.clear ?? 2 : false, tell = open ? OUT : 0, far = open ? OUT + (c || 0) : -Infinity, deep = edge && s.run === RACE ? new Float32Array(w * h) : null; // the run is groomed as one piece, over any piste it shares its snow with
    for (let k = 0; k < d.n; k++) {
      const half = d.half[k], left = 1 / Math.max(cell, d.left[k]), right = 1 / Math.max(cell, d.right[k]), R = half + Math.max(Math.max(d.left[k], d.right[k]) + cell * 1.6, tell), X = d.x[k], Z = d.z[k], tx = d.tx[k], tz = d.tz[k], g = d.fall[k], q0 = d.tilt[k], y = d.mid[k] - BASE, R2 = R * R, all = s.ends ? 0.15 + 0.85 * ease(Math.min(k, d.n - 1 - k) * d.gap / s.ends) : 1;
      const ja = Math.max(0, Math.ceil((Z - R) / cell - 0.5) - j0), jb = Math.min(h - 1, Math.floor((Z + R) / cell - 0.5) - j0);
      if (coarse && open && edge && !cut && !deep && kept && c !== false) { this.disc(d, k, R, near, left, right, all, c, kept, open, groom); continue; }
      for (let j = ja; j <= jb; j++) {
        const dz = (j + j0 + 0.5) * cell - Z, r = Math.sqrt(R2 - dz * dz) || 0, ia = Math.max(0, Math.ceil((X - r) / cell - 0.5) - i0), ib = Math.min(w - 1, Math.floor((X + r) / cell - 0.5) - i0); if (ib < ia) continue;
        const row = (j >> 4) * tw; for (let i = ia >> 4; i <= ib >> 4; i++) busy[row + i] = 1;
        for (let i = ia, o = j * w + ia, dx = (ia + i0 + 0.5) * cell - X, G = (j + j0) * M + ia + i0; i <= ib; i++, o++, G++, dx += cell) {
          const v = dz * tx - dx * tz; const u = dx * tx + dz * tz, a = u > near ? u - near : u < -near ? -u - near : 0; let q = 1 / (1 + (u * u + v * v) * soft); q *= q; q *= q; sum[o] += q; top[o] += q * (y + g * u + q0 * v); if (cut) { cut[o] += q * maxCut; fill[o] += q * maxFill; }
          const e = half - (a ? Math.sqrt(v * v + a * a) : v < 0 ? -v : v); let m = 1; if (e < 0) { m = 1 + e * (v < 0 ? left : right); m = m > 0 ? m * m * (3 - 2 * m) : 0; } m *= all;
          if (m > 0 && kept) m *= 1 - (coarse ? kept[G] : between(kept, M, (i + i0 + 0.5) * cell, (j + j0 + 0.5) * cell)) / ONE; if (m > hold[o]) hold[o] = m;
          if (e <= -far) continue; if (c !== false && e + c + OUT > open[G]) open[G] = e + c + OUT;
          if (edge) { const at = (kept && e > 0 ? Math.min(e, 7 - 14 * kept[G] / ONE) : e) + OUT; if (deep && e > deep[o]) { deep[o] = e; side[G] = v; run[G] = s.run + 1; if (at > edge[G]) edge[G] = at; } else if (at > edge[G]) { edge[G] = at; if (!deep) { side[G] = v; run[G] = s.run + 1; } } } // it also ends short of what stands there
        }
      }
    }
  }
  /** One sample of a piste on the 4 m grid: what stands above without its questions, for this is where most of the time goes. */
  disc(d, k, R, near, left, right, all, c, kept, open, { edge, side, run }) {
    const { cell, i0, j0, w, h, sum, top, hold, busy, tw } = this, M = Math.sqrt(kept.length), X = d.x[k], Z = d.z[k], tx = d.tx[k], tz = d.tz[k], half = d.half[k], g = d.fall[k], q0 = d.tilt[k], y = d.mid[k] - BASE, name = d.s.run + 1, far = -OUT - c;
    for (let j = Math.max(0, Math.ceil((Z - R) / cell - 0.5) - j0), jb = Math.min(h - 1, Math.floor((Z + R) / cell - 0.5) - j0); j <= jb; j++) {
      const dz = (j + j0 + 0.5) * cell - Z, r = Math.sqrt(R * R - dz * dz) || 0, ia = Math.max(0, Math.ceil((X - r) / cell - 0.5) - i0), ib = Math.min(w - 1, Math.floor((X + r) / cell - 0.5) - i0), row = (j >> 4) * tw; if (ib < ia) continue; for (let i = ia >> 4; i <= ib >> 4; i++) busy[row + i] = 1;
      for (let o = j * w + ia, end = j * w + ib, G = (j + j0) * M + ia + i0, dx = (ia + i0 + 0.5) * cell - X; o <= end; o++, G++, dx += cell) {
        const v = dz * tx - dx * tz, u = dx * tx + dz * tz, a = u > near ? u - near : u < -near ? -u - near : 0, p = 1 / (1 + (u * u + v * v) * (1 / 180)), p2 = p * p, q = p2 * p2; sum[o] += q; top[o] += q * (y + g * u + q0 * v);
        const e = half - (a > 0 ? Math.sqrt(v * v + a * a) : v < 0 ? -v : v), K = kept[G] / ONE; let m = 1; if (e < 0) { m = 1 + e * (v < 0 ? left : right); m = m > 0 ? m * m * (3 - 2 * m) : 0; }
        if (m > 0) { m *= all * (1 - K); if (m > hold[o]) hold[o] = m; } if (e <= far) continue; const free = e + c + OUT; if (free > open[G]) open[G] = free;
        let at = e; if (e > 0 && 7 - 14 * K < e) at = 7 - 14 * K; at += OUT; if (at > edge[G]) { edge[G] = at; side[G] = v; run[G] = name; }
      }
    }
  }
  /** Hand the sheets back clean: a new one each time would keep the memory manager busy for longer than the work itself. */
  free(pool) { const { w, h, tw, busy } = this; for (let bj = 0; bj < (h >> 4) + 1; bj++) for (let bi = 0; bi < tw; bi++) if (busy[bj * tw + bi]) for (let j = bj << 4; j < Math.min(h, (bj << 4) + 16); j++) for (const f of this.pool) f.fill(0, j * w + (bi << 4), j * w + Math.min(w, (bi << 4) + 16)); if (!pool.includes(this.pool)) pool.push(this.pool); }
  /** Bring the ground to what the sums say. */
  settle(H, n, cell) {
    const { w, h, sum, top, hold, cut, fill, i0, j0, limits } = this, k = this.cell / cell;
    for (let bj = 0; bj < (h >> 4) + 1; bj++) for (let bi = 0; bi < this.tw; bi++) if (this.busy[bj * this.tw + bi]) for (let j = bj << 4; j < Math.min(h, (bj << 4) + 16); j++) for (let i = bi << 4, o = j * w + i; i < Math.min(w, (bi << 4) + 16); i++, o++) if (sum[o]) { const q = 1 / sum[o]; top[o] = top[o] * q + BASE; if (cut) { cut[o] *= q; fill[o] *= q; } }
    for (let bj = 0; bj < (h >> 4) + 1; bj++) for (let bi = 0; bi < this.tw; bi++) {
      if (!this.busy[bj * this.tw + bi]) continue;
      if (k === 1) { for (let j = bj << 4; j < Math.min(h, (bj << 4) + 16); j++) for (let i = bi << 4, o = j * w + i; i < Math.min(w, (bi << 4) + 16); i++, o++) if (hold[o] > 0) { const c = (j + j0) * n + i + i0; H[c] += hold[o] * clamp(top[o] - H[c], cut ? -cut[o] : -limits[0], cut ? fill[o] : limits[1]); } continue; }
      // from the coarse grid to the fine one: between four coarse cells lie k x k fine ones, and most of a square is out of reach of any strip
      for (let j = bj << 4; j < Math.min(h - 1, (bj << 4) + 16); j++) for (let i = bi << 4, o = j * w + i; i < Math.min(w - 1, (bi << 4) + 16); i++, o++) {
        const h0 = hold[o], h1 = hold[o + 1], h2 = hold[o + w], h3 = hold[o + w + 1]; if (!(h0 + h1 + h2 + h3)) continue;
        const s0 = sum[o] ? 1 : 0, s1 = sum[o + 1] ? 1 : 0, s2 = sum[o + w] ? 1 : 0, s3 = sum[o + w + 1] ? 1 : 0, t0 = top[o], t1 = top[o + 1], t2 = top[o + w], t3 = top[o + w + 1];
        for (let r = 0; r < k; r++) { const b = (r + 0.5) / k; for (let c = 0; c < k; c++) {
          const a = (c + 0.5) / k, A = (1 - a) * (1 - b), B = a * (1 - b), C = (1 - a) * b, D = a * b, m = h0 * A + h1 * B + h2 * C + h3 * D; if (m <= 0) continue;
          const p0 = s0 * A, p1 = s1 * B, p2 = s2 * C, p3 = s3 * D, S = 1 / (p0 + p1 + p2 + p3), q = ((j + j0 + 0.5) * k + r) * n + (i + i0 + 0.5) * k + c, y = (t0 * p0 + t1 * p1 + t2 * p2 + t3 * p3) * S - H[q];
          H[q] += m * (cut ? clamp(y, -(cut[o] * p0 + cut[o + 1] * p1 + cut[o + w] * p2 + cut[o + w + 1] * p3) * S, (fill[o] * p0 + fill[o + 1] * p1 + fill[o + w] * p2 + fill[o + w + 1] * p3) * S) : clamp(y, -limits[0], limits[1]));
        } }
      }
    }
  }
}
/** What stays where it is, on the 4 m grid: ONE at a house, a station, rails or (in `all`) the river, and 0 where the ground is free again. Only worked out around the shapes, which `mark` has to be told about first. */
class Standing {
  constructor(data, m, cell) {
    this.m = m; this.cell = cell; this.built = new Uint16Array(m * m); this.all = new Uint16Array(m * m); this.touched = new Uint8Array(128 * 128); this.things = []; const { features } = data, box = (...b) => this.things.push(b); // centre, direction of its first side, half sides, whether it is water
    for (const o of features.obbs) if (o[4] > 0.1) box(o[0], o[1], o[2], o[3], o[4], o[5], false);
    for (const { site } of features.aerial) if (site) { const [w, from, to] = site.spec.pad; for (const { back, dir } of site.ends) box(back.x + dir.x * (from + to) / 2, back.z + dir.z * (from + to) / 2, dir.x, dir.z, (to - from) / 2, w, false); }
    for (const t of data.tracks || []) for (let i = 0; i < t.n; i += 2) box(t.x[i], t.z[i], 1, 0, 3.5, 3.5, false);
    box((YARD.x0 + YARD.x1) / 2, (YARD.z0 + YARD.z1) / 2, 1, 0, (YARD.x1 - YARD.x0) / 2, (YARD.z1 - YARD.z0) / 2, false);
    for (const { poly, p } of features.water) if (poly && p.length > 2) {
      for (let i = 0; i < p.length; i++) { const [x, z] = p[i], [u, v] = p[(i + 1) % p.length], k = Math.max(1, Math.ceil(Math.hypot(u - x, v - z) / 5)); for (let q = 0; q < k; q++) box(x + (u - x) * q / k, z + (v - z) * q / k, 1, 0, 1, 1, true); }
      let z0 = 1e9, z1 = -1e9; for (const [, z] of p) { z0 = Math.min(z0, z); z1 = Math.max(z1, z); } for (let z = (Math.ceil(z0 / 8) + 0.5) * 8; z < z1; z += 8) { // and all that lies between the banks
        const cross = []; for (let i = 0, q = p.length - 1; i < p.length; q = i++) if (p[i][1] > z !== p[q][1] > z) cross.push(((p[q][0] - p[i][0]) * (z - p[i][1])) / (p[q][1] - p[i][1]) + p[i][0]); cross.sort((a, b) => a - b);
        for (let q = 0; q + 1 < cross.length; q += 2) box((cross[q] + cross[q + 1]) / 2, z, 1, 0, (cross[q + 1] - cross[q]) / 2, 4, true); }
    }
  }
  mark(x, z, r) { for (let j = Math.max(0, (z - r) / 64 | 0); j <= Math.min(127, (z + r) / 64 | 0); j++) for (let i = Math.max(0, (x - r) / 64 | 0); i <= Math.min(127, (x + r) / 64 | 0); i++) this.touched[j * 128 + i] = 1; }
  settle() {
    const { m, cell, built, all, touched } = this; let left = 0;
    for (const b of this.things) {
      const [x, z, c, s, w, d, wet] = b, R = Math.hypot(w, d) + KEEP + EASE; let near = false; for (let j = Math.max(0, (z - R) / 64 | 0); j <= Math.min(127, (z + R) / 64 | 0); j++) for (let i = Math.max(0, (x - R) / 64 | 0); i <= Math.min(127, (x + R) / 64 | 0); i++) if (touched[j * 128 + i]) near = true;
      if (!near) { this.things[left++] = b; continue; }
      for (let j = Math.max(0, Math.ceil((z - R) / cell - 0.5)); j <= Math.min(m - 1, (z + R) / cell - 0.5); j++) for (let i = Math.max(0, Math.ceil((x - R) / cell - 0.5)); i <= Math.min(m - 1, (x + R) / cell - 0.5); i++) {
        const o = j * m + i; if (built[o] === ONE || wet && all[o] === ONE) continue; // rails are many boxes, one over the next
        const dx = (i + 0.5) * cell - x, dz = (j + 0.5) * cell - z, a = Math.max(0, Math.abs(dx * c + dz * s) - w), e = Math.max(0, Math.abs(dz * c - dx * s) - d), q = a * a + e * e; if (q >= (KEEP + EASE) * (KEEP + EASE)) continue; const v = q <= KEEP * KEEP ? ONE : ONE * (1 - ease((Math.sqrt(q) - KEEP) / EASE)) + 0.5 | 0; if (v > all[o]) all[o] = v; if (!wet && v > built[o]) built[o] = v; }
    }
    this.things.length = left; touched.fill(0);
  }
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

/** Shape data.heights once, in pieces: it stops now and then, so that the loading screen can keep moving. Leaves data.earth behind: `cleared(x, z)` where trees make way, `fell(trees)` to take them out, `groom` for the pistes and `ms`, the time it took. */
function* shaping(data, layers) {
  let t0 = performance.now(), ms = 0; const rest = () => { ms += performance.now() - t0; }, { n, cell, size } = data.meta, H = data.heights, ground = sampler(H, n, cell), m = n >> 1, big = cell * 2;
  let kept = null; const pool = [];
  const open = new Float32Array(m * m), groom = { n: m, cell: big, edge: new Float32Array(m * m), side: new Float32Array(m * m), run: new Uint8Array(m * m), out: OUT }; // `open`: metres inside the ground that is cleared of trees, plus OUT; `edge` the same for the nearest piste
  const clear = (x, z, r, test) => { for (let j = Math.max(0, Math.ceil((z - r) / big - 0.5)); j <= Math.min(m - 1, (z + r) / big - 0.5); j++) for (let i = Math.max(0, Math.ceil((x - r) / big - 0.5)); i <= Math.min(m - 1, (x + r) / big - 0.5); i++) { const e = test((i + 0.5) * big - x, (j + 0.5) * big - z) + OUT, o = j * m + i; if (e > open[o]) open[o] = e; } };
  const rows = []; // trees to be set along a line, once those in the way are gone
  const guard = (s) => (s.over === 'all' ? null : s.over === 'water' ? kept.built : kept.all), stay = (k, x, z) => (k ? 1 - between(k, m, x, z) / ONE : 1);

  for (const layer of layers) {
    const list = (typeof layer === 'function' ? layer({ ground, features: data.features, size, tracks: data.tracks }) : layer) || []; if (!list.length) continue; kept ||= new Standing(data, m, big);
    const strips = list.filter((s) => s.kind === 'strip').map((s) => { const thin = s.fine ?? Math.min(...[s.half].flat()) < WIDE; return Object.assign(design(s, thin ? 2 : STEP, ground), { thin, reach: Math.max(s.shoulder ?? 10, shoulders(s)) + 2 * big }); });
    for (const d of strips) for (let k = 0; k < d.n; k += 4) kept.mark(d.x[k], d.z[k], d.half[k] + d.reach + 24);
    for (const s of list) if (s.kind !== 'strip' && s.kind !== 'trees') if (s.line) { const t = trace(s.line, 0, 20); for (let k = 0; k < t.n; k++) kept.mark(t.x[k], t.z[k], 60); } else kept.mark(...s.at, s.length + s.width + 20);
    kept.settle(); rest(); yield; t0 = performance.now();
    const loose = strips.filter((d) => d.s.slump).map(before);
    for (const set of new Set(strips.map((d) => d.s.set || 0))) for (const thin of [false, true]) {
      const some = strips.filter((d) => d.thin === thin && (d.s.set || 0) === set); if (!some.length) continue; let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9;
      for (const d of some) for (let k = 0; k < d.n; k++) { const r = d.half[k] + d.reach; x0 = Math.min(x0, d.x[k] - r); z0 = Math.min(z0, d.z[k] - r); x1 = Math.max(x1, d.x[k] + r); z1 = Math.max(z1, d.z[k] + r); }
      const own = (d) => [d.s.cut ?? 3, d.s.fill ?? 3], first = own(some[0]), patch = new Patch(thin ? cell : big, thin ? n : m, x0, z0, x1, z1, some.every((d) => own(d).join() === first.join()) && first, pool); for (const d of some) patch.lay(d, guard(d.s), thin ? null : open, !thin && d.s.run != null ? groom : null); rest(); yield; t0 = performance.now(); patch.settle(H, n, cell); patch.free(pool);
      if (thin) for (const d of some) { const c = d.s.clear ?? 2; if (c !== false) for (let k = 0; k < d.n; k++) clear(d.x[k], d.z[k], d.half[k] + c + OUT, (dx, dz) => d.half[k] + c - Math.sqrt(dx * dx + dz * dz)); }
    }
    for (const d of strips) if (d.s.run === RACE) groom.race = dye(d);
    for (const s of list) if (s.kind === 'trees') rows.push(s); else if (s.kind === 'open') { const t = trace(s.line, 6, 6), r = s.half; for (let k = 0; k < t.n; k++) clear(t.x[k], t.z[k], r + OUT, (dx, dz) => r - Math.sqrt(dx * dx + dz * dz)); } else if (s.kind === 'drift') drift(s); else if (s.kind !== 'strip') (s.line ? trough : feature)(s);
    loose.forEach(slump); rest(); yield; t0 = performance.now();
  }

  /** The ground round a strip as it was, and which of it the strip reaches. */
  function before({ s, x, z, half, reach }) { let x0 = 1e9, z0 = 1e9, x1 = 0, z1 = 0; for (let k = 0; k < x.length; k++) { const r = half[k] + reach + 20; x0 = Math.min(x0, x[k] - r); z0 = Math.min(z0, z[k] - r); x1 = Math.max(x1, x[k] + r); z1 = Math.max(z1, z[k] + r); } const i0 = Math.max(1, x0 / cell | 0), j0 = Math.max(1, z0 / cell | 0), w = Math.min(n - 2, Math.ceil(x1 / cell)) - i0, h = Math.min(n - 2, Math.ceil(z1 / cell)) - j0, was = new Float32Array(w * h); for (let j = 0; j < h; j++) was.set(H.subarray((j + j0) * n + i0, (j + j0) * n + i0 + w), j * w);
    const on = new Uint8Array(w * h); for (let k = 0; k < x.length; k++) { const r = half[k] + reach, a = Math.max(0, ((x[k] - r) / cell | 0) - i0), b = Math.min(w, ((x[k] + r) / cell | 0) - i0); for (let j = Math.max(0, ((z[k] - r) / cell | 0) - j0); j < Math.min(h, ((z[k] + r) / cell | 0) - j0); j++) on.fill(1, j * w + a, j * w + b); } return { most: s.slump, i0, j0, w, h, was, on }; }
  /** Banks that came out too steep slide down: two neighbours may have moved apart by `most` metres and as much again as they already were. Two centimetres too much are left alone: smoothing those away was nine tenths of the work. */
  function slump({ most, i0, j0, w, h, was, on }) {
    const by = new Float32Array(w * h), moved = new Uint8Array(w * h), seen = new Uint8Array(w * h); let todo = new Int32Array(w * h), next = new Int32Array(w * h), count = 0; for (let j = 0, o = 0; j < h; j++) for (let i = 0, g = (j + j0) * n + i0; i < w; i++, o++, g++) by[o] = H[g] - was[o]; // how far each place has moved
    const steep = (a, b) => { const e = by[a] - by[b]; return e > most || e < -most; }, too = (a, b) => { const e = by[a] - by[b], d = was[a] - was[b], over = (e < 0 ? -e : e) - (d < 0 ? -d : d) - most; if (over <= 0.02) return false; const s = (e < 0 ? -0.55 : 0.55) * over; by[a] -= s; by[b] += s; moved[a] = moved[b] = 1; return true; };
    for (let j = 1, o = w; j < h - 1; j++) for (let i = 0; i < w; i++, o++) if (on[o] && i && i < w - 1 && (by[o] > 0.8 || by[o] < -0.8) && (steep(o, o + 1) || steep(o, o + w))) todo[count++] = o;
    for (let pass = 1; pass <= 160 && count; pass++) { let more = 0; for (let t = 0; t < count; t++) { const o = todo[t], i = o % w; if (i < 1 || i > w - 2 || o < w || o >= w * (h - 1)) continue; let any = false; for (let k = 0; k < 4; k++) { const q = k === 0 ? o + 1 : k === 1 ? o + w : k === 2 ? o - 1 : o - w; if (too(o, q)) { any = true; if (seen[q] !== pass) { seen[q] = pass; next[more++] = q; } } } if (any && seen[o] !== pass) { seen[o] = pass; next[more++] = o; } } [todo, next] = [next, todo]; count = more; }
    for (let o = 0; o < moved.length; o++) if (moved[o]) H[(j0 + (o / w | 0)) * n + i0 + o % w] = was[o] + by[o];
  }
  /** Metres inside the edge of the run, down to -OUT, in a box of its own on the 4 m grid. */
  function dye(d) {
    let x0 = 1e9, z0 = 1e9, x1 = 0, z1 = 0; for (let k = 0; k < d.n; k++) { const r = d.half[k] + OUT + big; x0 = Math.min(x0, d.x[k] - r); z0 = Math.min(z0, d.z[k] - r); x1 = Math.max(x1, d.x[k] + r); z1 = Math.max(z1, d.z[k] + r); }
    const i0 = Math.max(0, x0 / big | 0), j0 = Math.max(0, z0 / big | 0), w = Math.min(m, Math.ceil(x1 / big)) - i0, h = Math.min(m, Math.ceil(z1 / big)) - j0, f = new Float32Array(w * h).fill(-OUT);
    for (let k = 0; k + 1 < d.n; k++) { const R = Math.max(d.half[k], d.half[k + 1]) + OUT, X = d.x[k], Z = d.z[k], ux = d.x[k + 1] - X, uz = d.z[k + 1] - Z, l = ux * ux + uz * uz, last = k + 2 < d.n ? 1 : 20 / Math.sqrt(l);
      for (let j = Math.max(0, ((Math.min(Z, Z + uz) - R) / big | 0) - j0); j <= Math.min(h - 1, ((Math.max(Z, Z + uz) + R) / big | 0) - j0); j++) for (let i = Math.max(0, ((Math.min(X, X + ux) - R) / big | 0) - i0), o = j * w + i; i <= Math.min(w - 1, ((Math.max(X, X + ux) + R) / big | 0) - i0); i++, o++) {
        const dx = (i + i0 + 0.5) * big - X, dz = (j + j0 + 0.5) * big - Z, at = (dx * ux + dz * uz) / l, t = at < 0 ? 0 : at > last ? last : at, e = d.half[k] + (d.half[k + 1] - d.half[k]) * t - Math.sqrt((dx - ux * t) ** 2 + (dz - uz * t) ** 2); if (e > f[o]) f[o] = e; } }
    return { i0, j0, w, h, f };
  }
  function feature(s) {
    const form = FORMS[s.kind], f = { drop: 3, curve: 1.8, ends: Math.min(12, s.length / 3), flat: 0.5, ...s, H: s.width / 2 }; f.side = s.side ?? Math.max(3, s.height * 1.5);
    const [x, z] = s.at, sin = Math.sin(s.yaw || 0), cos = Math.cos(s.yaw || 0), [u0, u1, w] = form.box(f), k = guard(s), c = s.clear ?? 1, U = (u0 + u1) / 2, L = (u1 - u0) / 2, cx = x + sin * U, cz = z + cos * U, R = Math.hypot(L, w);
    for (let j = Math.max(0, Math.ceil((cz - R) / cell - 0.5)); j <= Math.min(n - 1, (cz + R) / cell - 0.5); j++) for (let i = Math.max(0, Math.ceil((cx - R) / cell - 0.5)); i <= Math.min(n - 1, (cx + R) / cell - 0.5); i++) {
      const X = (i + 0.5) * cell, Z = (j + 0.5) * cell, dx = X - x, dz = Z - z, a = form.add(dx * sin + dz * cos, dz * sin - dx * cos, f); if (a) H[j * n + i] += a * s.height * stay(k, X, Z);
    }
    if (c !== false) clear(cx, cz, R + c + OUT, (dx, dz) => Math.min(L + c - Math.abs(dx * sin + dz * cos), w + c - Math.abs(dz * sin - dx * cos)));
  }
  /** A gully or channel along a line: a bed that never rises, `height` below the ground, with banks that run out at half the width. */
  function trough(s) {
    const t = trace(s.line, s.round ?? 5, 2), flat = s.flat ?? (s.kind === 'channel' ? 0.5 : 0), k = guard(s), best = new Map(), ends = s.ends ?? 8, c = s.clear ?? 1, half = new Float32Array(t.n), bed = Float64Array.from(t.x, (x, i) => ground(x, t.z[i]));
    let low = s.y ? bed.map((_, i) => per(s.y, t.own[i])) : soften(bed, (s.smooth ?? 6) / t.gap).map((y) => y - s.height); if (!s.y) { if (low[0] < low[t.n - 1]) { for (let i = t.n - 2; i >= 0; i--) low[i] = Math.min(low[i], low[i + 1]); } else for (let i = 1; i < t.n; i++) low[i] = Math.min(low[i], low[i - 1]); }
    for (let q = 0; q < t.n; q++) { const w = (half[q] = per(s.width, t.own[q]) / 2); for (let j = Math.ceil((t.z[q] - w) / cell - 0.5); j <= (t.z[q] + w) / cell - 0.5; j++) for (let i = Math.ceil((t.x[q] - w) / cell - 0.5); i <= (t.x[q] + w) / cell - 0.5; i++) { if (i < 0 || j < 0 || i >= n || j >= n) continue; const dx = (i + 0.5) * cell - t.x[q], dz = (j + 0.5) * cell - t.z[q], d = Math.hypot(dx, dz), o = j * n + i, old = best.get(o); if (d < w && (!old || d < old[0])) best.set(o, [d, q, dx * t.tx[q] + dz * t.tz[q]]); }
      if (c !== false) clear(t.x[q], t.z[q], w + c + OUT, (dx, dz) => w + c - Math.hypot(dx, dz)); }
    for (const [o, [d, q, u]] of best) { const w = half[q], m = ease((w - d) / (w * (1 - flat))) * ease(Math.min(q, t.n - 1 - q) * t.gap / ends) * stay(k, (o % n + 0.5) * cell, (Math.floor(o / n) + 0.5) * cell), y = low[q] + (low[Math.min(t.n - 1, q + 1)] - low[q]) / t.gap * u; if (y < H[o] || s.y) H[o] += (y - H[o]) * m; }
  }
  /** Snow the wind has piled up beside a line: hollow on the side of the line and steepest under its crest, then falling by `back` per metre behind until it meets the hill. It only ever adds, up to `height` over the ground in the middle of the line, and no more than `most` to the hill it stands on. */
  function drift(s) {
    const t = trace(s.line, s.round ?? 12, 3), k = guard(s), { foot, crest = 3, back = 0.6, ends = 36, most = Infinity } = s, side = foot < 0 ? -1 : 1, f = Math.abs(foot), face = s.face ?? 1.6 * Math.max(...[s.height].flat()), R = f + face + crest + Math.min(DEEP / back, most / 0.35), base = soften(Float64Array.from(t.x, (x, i) => ground(x, t.z[i])), 6 / t.gap);
    const tall = Array.from(t.own, (own, q) => { const e = Math.min(1, (Math.min(q, t.n - 1 - q) * t.gap) / ends); return per(s.height, own) * e - DIVE * (1 - e); });
    const i0 = clamp(Math.floor((Math.min(...t.x) - R) / cell), 0, n - 1), j0 = clamp(Math.floor((Math.min(...t.z) - R) / cell), 0, n - 1), w = clamp(Math.ceil((Math.max(...t.x) + R) / cell), 0, n) - i0, h = clamp(Math.ceil((Math.max(...t.z) + R) / cell), 0, n) - j0, near = new Float32Array(w * h).fill(R * R), own = new Int16Array(w * h).fill(-1);
    for (let q = 0; q < t.n; q++) { const X = t.x[q], Z = t.z[q], tx = t.tx[q], tz = t.tz[q], ja = Math.max(0, Math.ceil((Z - R) / cell - 0.5) - j0), jb = Math.min(h - 1, Math.floor((Z + R) / cell - 0.5) - j0);
      for (let j = ja; j <= jb; j++) { // of every row only the cells abreast of this sample
        const dz = (j + j0 + 0.5) * cell - Z, m = Math.abs(tx) < 0.02 ? 0 : (-dz * tz) / tx, r = Math.abs(tx) < 0.02 ? R : Math.min(R, (t.gap * 1.5) / Math.abs(tx)), ia = Math.max(0, Math.ceil((X + Math.max(-R, m - r)) / cell - 0.5) - i0), ib = Math.min(w - 1, Math.floor((X + Math.min(R, m + r)) / cell - 0.5) - i0);
        for (let i = ia, o = j * w + ia, dx = (ia + i0 + 0.5) * cell - X; i <= ib; i++, o++, dx += cell) { const d = dx * dx + dz * dz; if (d < near[o]) { near[o] = d; own[o] = q; } } } }
    for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) { const q = own[o]; if (q < 0) continue; const X = (i + i0 + 0.5) * cell, Z = (j + j0 + 0.5) * cell, dx = X - t.x[q], dz = Z - t.z[q], u = (dz * t.tx[q] - dx * t.tz[q]) * side - f; if (u <= 0) continue;
      let on = (dx * t.tx[q] + dz * t.tz[q]) / t.gap; on = q + (on < -1 ? -1 : on > 1 ? 1 : on); const a = Math.max(0, Math.min(t.n - 2, on | 0)), e = Math.max(0, Math.min(1, on - a)), low = base[a] + (base[a + 1] - base[a]) * e, top = tall[a] + (tall[a + 1] - tall[a]) * e;
      const behind = Math.max(0, u - face - crest), c = (j + j0) * n + i + i0, y = Math.min(low + (u < face ? top * (u / face) ** 1.5 : top - behind * back), H[c] + Math.max(0, most * Math.min(1, 1.6 * (u / face) ** 1.5) * Math.max(0.01, Math.min(1, (Math.min(on, t.n - 1 - on) * t.gap) / ends)) - behind * 0.35)); if (y > H[c]) H[c] += (y - H[c]) * stay(k, X, Z); }
  }

  const earth = (data.earth = {
    groom, ms: ms + performance.now() - t0,
    cleared: (x, z) => between(open, m, x, z) > OUT,
    /** Metres inside the nearest piste, down to -8 outside it. */
    groomed: (x, z) => between(groom.edge, m, x, z) - OUT,
    /** The same for the run alone. */
    raced(x, z) { const r = groom.race; if (!r) return -OUT; const u = x / big - 0.5 - r.i0, v = z / big - 0.5 - r.j0, i = u | 0, j = v | 0; if (u < 0 || v < 0 || i > r.w - 2 || j > r.h - 2) return -OUT; const a = u - i, b = v - j, o = j * r.w + i; return (r.f[o] * (1 - a) + r.f[o + 1] * a) * (1 - b) + (r.f[o + r.w] * (1 - a) + r.f[o + r.w + 1] * a) * b; },
    /** Height 0 marks a tree as gone for everyone who reads the records. */
    fell(trees) { const { records: rec, counts } = trees, k = size / 65535; let total = 0, gone = 0; for (const c of counts) total += c; for (let i = 0, o = 0; i < total; i++, o += 6) { const x = rec.getUint16(o, true) * k, z = rec.getUint16(o + 2, true) * k; if (open[(z / big | 0) * m + (x / big | 0)] > OUT - 4 && earth.cleared(x, z) && rec.getUint8(o + 4)) { rec.setUint8(o + 4, 0); gone++; } } plant(trees); return gone; },
  });
  /** Sets trees along the rows. The table of trees is sorted by chunk and has no room to grow, so each is one that had to make way within the same chunk. */
  function plant({ records: rec, counts, chunks }) {
    const k = size / 65535, wide = size / chunks, spare = new Map(), from = new Uint32Array(counts.length + 1); if (!rows.length) return; for (let c = 0; c < counts.length; c++) from[c + 1] = from[c] + counts[c];
    const next = (c) => { if (!spare.has(c)) spare.set(c, from[c]); for (let i = spare.get(c); i < from[c + 1]; i++) if (!rec.getUint8(i * 6 + 4)) { spare.set(c, i + 1); return i * 6; } spare.set(c, from[c + 1]); return -1; };
    for (const s of rows) { const t = trace(s.line, s.round ?? 12, s.gap); for (let q = 0; q < t.n; q++) for (const off of s.off) { const a = Math.sin((q + 1) * 12.9898 + off * 78.233) * 43758.5453, r = a - Math.floor(a), b = r * 7.13 % 1, w = off + Math.sign(off) * b * 3, x = t.x[q] - t.tz[q] * w + t.tx[q] * (r - 0.5) * s.gap, z = t.z[q] + t.tx[q] * w + t.tz[q] * (r - 0.5) * s.gap, o = next((z / wide | 0) * chunks + (x / wide | 0)); if (o < 0) continue;
      rec.setUint16(o, Math.round(x / k), true); rec.setUint16(o + 2, Math.round(z / k), true); rec.setUint8(o + 4, Math.round(4 * (s.tall[0] + (s.tall[1] - s.tall[0]) * r))); rec.setUint8(o + 5, 0); } }
  }
  if (data.trees) earth.fell(data.trees);
  return earth;
}

/** All of it in one go, for the checks. */
export function shapeEarth(data, layers = LAYERS) { for (const _ of shaping(data, layers)); return data.earth; }

/** Everything that moves earth, in its order. */
export function prepareGround(data) { groundworks(data); return shapeEarth(data); }
/** The same with pauses: `for (const _ of prepareGroundGently(data)) await …`. */
export function* prepareGroundGently(data) { groundworks(data); yield; yield* shaping(data, LAYERS); }
