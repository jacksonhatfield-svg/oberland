// Solid things: walls, roofs, tree trunks. Shared by every sport and by the camera.
// Walls and roofs come from the building mesh itself, trunks from the tree records, each in a flat grid.
import { MathUtils } from 'three';
import { ROOF, SLAB, roofSnow } from './buildings.js';

const { smoothstep } = MathUtils, TREE_CELL = 8, HOUSE_CELL = 16, PAD = 2.6; // PAD: the widest horizontal query that need not look in neighbouring cells

/** Compact grid: items of cell c are `item[start[c] .. start[c + 1]]`. `box(i)` fills b = [x0, z0, x1, z1]. */
class Grid {
  constructor(size, cell, count, box) {
    this.cell = cell; this.n = Math.ceil(size / cell); this.start = new Uint32Array(this.n * this.n + 1);
    const b = [0, 0, 0, 0], start = this.start, visit = (fn) => { for (let i = 0; i < count; i++) { box(i, b); for (let z = this.at(b[1]); z <= this.at(b[3]); z++) for (let x = this.at(b[0]); x <= this.at(b[2]); x++) fn(z * this.n + x, i); } };
    visit((c) => { start[c + 1]++; });
    for (let c = 0; c < start.length - 1; c++) start[c + 1] += start[c];
    this.item = new Uint32Array(start[start.length - 1]);
    const fill = start.slice(0, -1); visit((c, i) => { this.item[fill[c]++] = i; });
  }
  at(v) { const c = Math.floor(v / this.cell); return c < 0 ? 0 : c >= this.n ? this.n - 1 : c; }
}

export class Collision {
  constructor(data, terrain, buildings) {
    this.terrain = terrain; this.buildings = buildings; this.size = terrain.size;
    this._trees(data.trees); this._houses(data.buildings);
    this._best = { t: 1, nx: 0, nz: 0, kind: null };
  }

  _trees(trees) {
    const rec = trees.records, k = this.size / 65535; let total = 0, count = 0; for (const c of trees.counts) total += c;
    this.tree = new Float32Array(total * 3); // x, z, height (negative for broadleaf)
    for (let i = 0, o = 0; i < total; i++, o += 6) { // height 0: cleared by the forest, nothing is drawn there
      const h = rec.getUint8(o + 4) / 4; if (!h) continue; const t = count++ * 3; this.tree[t] = rec.getUint16(o, true) * k; this.tree[t + 1] = rec.getUint16(o + 2, true) * k; this.tree[t + 2] = h * (rec.getUint8(o + 5) ? -1 : 1);
    }
    this.trees = new Grid(this.size, TREE_CELL, count, (i, b) => { const x = this.tree[i * 3], z = this.tree[i * 3 + 1]; b[0] = x - PAD; b[1] = z - PAD; b[2] = x + PAD; b[3] = z + PAD; });
  }

  _houses(b) {
    const P = b.position, I = b.info, nt = (b.count / 3) | 0, walls = [], roofs = [];
    for (let t = 0; t < nt; t++) {
      const o = t * 9, kind = Math.floor(I[t * 12 + 2] + 0.001);
      const x0 = P[o], y0 = P[o + 1], z0 = P[o + 2], x1 = P[o + 3], y1 = P[o + 4], z1 = P[o + 5], x2 = P[o + 6], y2 = P[o + 7], z2 = P[o + 8];
      if (kind % 4 >= 2) {
        const d = (x1 - x0) * (z2 - z0) - (x2 - x0) * (z1 - z0); if (Math.abs(d) < 0.02) continue;
        const A = ((y1 - y0) * (z2 - z0) - (y2 - y0) * (z1 - z0)) / d, B = ((x1 - x0) * (y2 - y0) - (x2 - x0) * (y1 - y0)) / d;
        roofs.push(x0, z0, x1, z1, x2, z2, A, B, y0 - A * x0 - B * z0 + ROOF, SLAB * roofSnow(1 / Math.hypot(A, 1, B), (I[t * 12 + 2] + 1e-3) % 1 - 1e-3));
      } else if (kind < 8) {
        // a wall triangle seen from above is a line: keep its longest side
        const a = (x1 - x0) ** 2 + (z1 - z0) ** 2, c = (x2 - x1) ** 2 + (z2 - z1) ** 2, e = (x0 - x2) ** 2 + (z0 - z2) ** 2, m = Math.max(a, c, e); if (m < 0.04) continue;
        const [ax, az, bx, bz] = m === a ? [x0, z0, x1, z1] : m === c ? [x1, z1, x2, z2] : [x2, z2, x0, z0], lo = Math.min(y0, y1, y2), hi = Math.max(y0, y1, y2), w = walls.length - 6;
        const near = (i, x, z) => Math.abs(walls[i] - x) + Math.abs(walls[i + 1] - z) < 0.05;
        if (w >= 0 && ((near(w, ax, az) && near(w + 2, bx, bz)) || (near(w, bx, bz) && near(w + 2, ax, az)))) { walls[w + 4] = Math.min(walls[w + 4], lo); walls[w + 5] = Math.max(walls[w + 5], hi); } // the other half of the quad
        else walls.push(ax, az, bx, bz, lo, hi);
      }
    }
    const W = (this.wall = new Float32Array(walls)), R = (this.roofTri = new Float32Array(roofs));
    this.walls = new Grid(this.size, HOUSE_CELL, W.length / 6, (i, q) => { const o = i * 6; q[0] = Math.min(W[o], W[o + 2]) - PAD; q[1] = Math.min(W[o + 1], W[o + 3]) - PAD; q[2] = Math.max(W[o], W[o + 2]) + PAD; q[3] = Math.max(W[o + 1], W[o + 3]) + PAD; });
    this.roofs = new Grid(this.size, HOUSE_CELL, R.length / 10, (i, q) => { const o = i * 10; q[0] = Math.min(R[o], R[o + 2], R[o + 4]); q[1] = Math.min(R[o + 1], R[o + 3], R[o + 5]); q[2] = Math.max(R[o], R[o + 2], R[o + 4]); q[3] = Math.max(R[o + 1], R[o + 3], R[o + 5]); });
  }

  /** Highest roof over (x, z), with the snow on it, that is not above yMax, or -Infinity. `out` receives the roof's slope as sx, sz. */
  roof(x, z, yMax, out) {
    const g = this.roofs, R = this.roofTri, c = g.at(z) * g.n + g.at(x), snow = this.terrain.snowLine; let best = -Infinity;
    for (let k = g.start[c]; k < g.start[c + 1]; k++) {
      const o = g.item[k] * 10; let h = R[o + 6] * x + R[o + 7] * z + R[o + 8]; h += R[o + 9] * smoothstep(h, snow - 190, snow + 60); if (h <= best || h > yMax || !inTri(R, o, x, z)) continue;
      best = h; if (out) { out.sx = R[o + 6]; out.sz = R[o + 7]; }
    }
    return best;
  }

  /**
   * Move a body of radius r from (x0, z0) to pos, stopping at trunks and walls and sliding along them.
   * Returns true on contact; hit.nx, hit.nz is then the direction out of the first obstacle and hit.kind 'tree' or 'building'.
   */
  move(x0, z0, pos, r, hit) {
    let any = false; const b = this._best;
    for (let pass = 0; pass < 3; pass++) {
      const dx = pos.x - x0, dz = pos.z - z0;
      b.t = 2; this._sweep(x0, z0, dx, dz, r, pos.y + 0.4, pos.y + 1.6, b); if (b.t > 1) break;
      if (!any) { any = true; hit.nx = b.nx; hit.nz = b.nz; hit.kind = b.kind; }
      const rest = 1 - b.t, into = Math.min(0, dx * b.nx + dz * b.nz) * rest;
      x0 += dx * b.t + b.nx * 0.01; z0 += dz * b.t + b.nz * 0.01;
      pos.x = x0 + dx * rest - b.nx * into; pos.z = z0 + dz * rest - b.nz * into;
    }
    return any;
  }

  /** First contact of a circle moving by (dx, dz). best.t stays above 1 when nothing is touched. */
  _sweep(x, z, dx, dz, r, lo, hi, best) {
    const xa = Math.min(x, x + dx), xb = Math.max(x, x + dx), za = Math.min(z, z + dz), zb = Math.max(z, z + dz);
    let g = this.trees;
    for (let cz = g.at(za); cz <= g.at(zb); cz++) for (let cx = g.at(xa); cx <= g.at(xb); cx++) {
      const c = cz * g.n + cx;
      for (let k = g.start[c]; k < g.start[c + 1]; k++) {
        const i = g.item[k] * 3, tx = this.tree[i], tz = this.tree[i + 1], h = Math.abs(this.tree[i + 2]), R = r + trunk(h);
        const t = circle(x - tx, z - tz, dx, dz, R); if (t >= best.t) continue;
        const y = this.terrain.height(tx, tz); if (lo > y + h * 0.85 || hi < y) continue;
        this._take(best, t, x + dx * t - tx, z + dz * t - tz, 'tree');
      }
    }
    g = this.walls; const W = this.wall;
    for (let cz = g.at(za); cz <= g.at(zb); cz++) for (let cx = g.at(xa); cx <= g.at(xb); cx++) {
      const c = cz * g.n + cx;
      for (let k = g.start[c]; k < g.start[c + 1]; k++) {
        const o = g.item[k] * 6; if (W[o + 5] < lo || W[o + 4] > hi) continue;
        const ax = W[o], az = W[o + 1], ex = W[o + 2] - ax, ez = W[o + 3] - az, L = Math.hypot(ex, ez), nx = -ez / L, nz = ex / L;
        const d0 = (x - ax) * nx + (z - az) * nz, s = d0 < 0 ? -1 : 1, d1 = s * (d0 + dx * nx + dz * nz), a0 = s * d0;
        if (d1 < r && d1 < a0) {
          const t = Math.max(0, (a0 - r) / (a0 - d1)), u = ((x + dx * t - ax) * ex + (z + dz * t - az) * ez) / L;
          if (u >= 0 && u <= L) { if (t < best.t) this._take(best, t, s * nx, s * nz, 'building'); continue; }
        }
        for (let e = 0; e < 4; e += 2) { const t = circle(x - W[o + e], z - W[o + e + 1], dx, dz, r); if (t < best.t) this._take(best, t, x + dx * t - W[o + e], z + dz * t - W[o + e + 1], 'building'); }
      }
    }
  }
  _take(best, t, nx, nz, kind) { const l = Math.hypot(nx, nz) || 1; best.t = t; best.nx = nx / l; best.nz = nz / l; best.kind = kind; }

  /** Distance a circle of radius r can travel along the unit direction (dx, dz) before touching something, up to dist. */
  clearance(x, z, dx, dz, dist, r) { const b = this._best; b.t = 1; this._sweep(x, z, dx * dist, dz * dist, r, -1e9, 1e9, b); return b.t * dist; }

  /** Closest trunk or wall within `r` of a body, measured to its surface. Fills out.id, out.kind, out.distance. */
  nearest(pos, r, out) {
    const { x, z } = pos, lo = pos.y + 0.3, hi = pos.y + 1.6; out.id = -1; out.kind = null; out.distance = r;
    let g = this.trees, c = g.at(z) * g.n + g.at(x);
    for (let k = g.start[c]; k < g.start[c + 1]; k++) {
      const i = g.item[k], tx = this.tree[i * 3], tz = this.tree[i * 3 + 1], h = Math.abs(this.tree[i * 3 + 2]), d = Math.hypot(x - tx, z - tz) - trunk(h);
      if (d < out.distance && lo < this.terrain.height(tx, tz) + h * 0.85) { out.id = i; out.kind = 'tree'; out.distance = d; }
    }
    g = this.walls; c = g.at(z) * g.n + g.at(x); const W = this.wall;
    for (let k = g.start[c]; k < g.start[c + 1]; k++) {
      const o = g.item[k] * 6; if (W[o + 5] < lo || W[o + 4] > hi) continue;
      const ex = W[o + 2] - W[o], ez = W[o + 3] - W[o + 1], u = Math.min(1, Math.max(0, ((x - W[o]) * ex + (z - W[o + 1]) * ez) / (ex * ex + ez * ez))), d = Math.hypot(x - W[o] - ex * u, z - W[o + 1] - ez * u);
      if (d < out.distance) { out.id = 1e7; out.kind = 'building'; out.distance = d; }
    }
    return out;
  }

  /** Fraction 0..1 of the way from a to b that is free of trees, buildings and terrain (1 = clear). */
  segment(a, b, radius = 0.3) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, flat = Math.hypot(dx, dz), len = Math.hypot(flat, dy); if (len < 1e-4) return 1;
    let best = 1, prev = a.y - this.terrain.height(a.x, a.z) - radius;
    const steps = Math.min(24, Math.ceil(len / 0.8));
    for (let i = 1; i <= steps; i++) {
      const f = i / steps, c = a.y + dy * f - this.terrain.height(a.x + dx * f, a.z + dz * f) - radius;
      if (c < 0 && prev >= 0) { best = (i - 1 + prev / (prev - c)) / steps; break; }
      prev = c;
    }
    const xa = Math.min(a.x, b.x), xb = Math.max(a.x, b.x), za = Math.min(a.z, b.z), zb = Math.max(a.z, b.z), f2 = flat * flat;
    const g = this.trees;
    for (let cz = g.at(za - 3); cz <= g.at(zb + 3); cz++) for (let cx = g.at(xa - 3); cx <= g.at(xb + 3); cx++) {
      const c = cz * g.n + cx;
      for (let k = g.start[c]; k < g.start[c + 1]; k++) {
        const i = g.item[k] * 3, ox = a.x - this.tree[i], oz = a.z - this.tree[i + 1], hs = this.tree[i + 2], h = Math.abs(hs);
        const t = f2 > 1e-6 ? Math.min(best, Math.max(0, -(ox * dx + oz * dz) / f2)) : 0, d2 = (ox + dx * t) ** 2 + (oz + dz * t) ** 2;
        if (d2 > 36) continue;
        const base = this.terrain.height(this.tree[i], this.tree[i + 1]), R = crown((a.y + dy * t - base) / h, hs) + radius; if (R <= 0 || d2 >= R * R) continue;
        const Ra = crown((a.y - base) / h, hs) + radius; if (Ra > 0 && ox * ox + oz * oz < Ra * Ra) continue; // starting inside a crown: nothing to gain by pulling in
        best = Math.min(best, Math.max(0, t - Math.sqrt((R * R - d2) / Math.max(f2, 1e-6))));
      }
    }
    return this.built(a, b, radius, best);
  }

  /** The same for walls and roofs alone; `best` is a fraction already known to be the limit. */
  built(a, b, radius = 0.3, best = 1) {
    const dx = b.x - a.x, dy = b.y - a.y, dz = b.z - a.z, xa = Math.min(a.x, b.x), xb = Math.max(a.x, b.x), za = Math.min(a.z, b.z), zb = Math.max(a.z, b.z);
    let g = this.walls; const W = this.wall;
    for (let cz = g.at(za); cz <= g.at(zb); cz++) for (let cx = g.at(xa); cx <= g.at(xb); cx++) {
      const c = cz * g.n + cx;
      for (let k = g.start[c]; k < g.start[c + 1]; k++) {
        const o = g.item[k] * 6, ex = W[o + 2] - W[o], ez = W[o + 3] - W[o + 1], L = Math.hypot(ex, ez), nx = -ez / L, nz = ex / L;
        const d0 = (a.x - W[o]) * nx + (a.z - W[o + 1]) * nz, s = d0 < 0 ? -1 : 1, d1 = s * (d0 + dx * nx + dz * nz), a0 = s * d0; if (d1 >= radius || d1 >= a0) continue;
        const t = Math.max(0, (a0 - radius) / (a0 - d1)); if (t >= best) continue;
        const u = ((a.x + dx * t - W[o]) * ex + (a.z + dz * t - W[o + 1]) * ez) / L, y = a.y + dy * t;
        if (u > -radius && u < L + radius && y > W[o + 4] && y < W[o + 5] + radius) best = t;
      }
    }
    g = this.roofs; const R = this.roofTri;
    for (let cz = g.at(za); cz <= g.at(zb); cz++) for (let cx = g.at(xa); cx <= g.at(xb); cx++) {
      const c = cz * g.n + cx;
      for (let k = g.start[c]; k < g.start[c + 1]; k++) {
        const o = g.item[k] * 10, p = a.y - R[o + 6] * a.x - R[o + 7] * a.z - R[o + 8], q = b.y - R[o + 6] * b.x - R[o + 7] * b.z - R[o + 8], s = p < 0 ? -1 : 1;
        if (s * q >= radius) continue;
        const t = s * p <= radius ? 0 : (s * p - radius) / (s * p - s * q); if (t >= best || s * q >= s * p) continue;
        if (inTri(R, o, a.x + dx * t, a.z + dz * t)) best = t;
      }
    }
    return best;
  }
}

const trunk = (h) => (h < 8 ? 0.13 : h > 26 ? 0.42 : h * 0.016);
/** Radius of the dense part of a tree at relative height f: bare trunk below, then a cone or a ball. */
function crown(f, h) {
  if (f > 1 || f < -0.05) return -1;
  if (h < 0) { const d = (f - 0.64) / 0.32; return Math.max(trunk(-h), d * d < 1 ? -h * 0.22 * Math.sqrt(1 - d * d) : 0); }
  return Math.max(trunk(h), f > 0.16 ? h * 0.115 * (1 - f) / 0.84 : 0);
}
/** Entry time of a point moving by (dx, dz) from offset (x, z) into a circle of radius r; 0 if already inside and closing, 9 if never. */
function circle(x, z, dx, dz, r) {
  const b = x * dx + z * dz; if (b >= 0) return 9;
  const c = x * x + z * z - r * r; if (c <= 0) return 0;
  const a = dx * dx + dz * dz, d = b * b - a * c; return d < 0 ? 9 : (-b - Math.sqrt(d)) / a;
}
function inTri(R, o, x, z) {
  const a = (x - R[o]) * (R[o + 3] - R[o + 1]) - (z - R[o + 1]) * (R[o + 2] - R[o]), b = (x - R[o + 2]) * (R[o + 5] - R[o + 3]) - (z - R[o + 3]) * (R[o + 4] - R[o + 2]), c = (x - R[o + 4]) * (R[o + 1] - R[o + 5]) - (z - R[o + 5]) * (R[o] - R[o + 4]);
  return (a >= 0 && b >= 0 && c >= 0) || (a <= 0 && b <= 0 && c <= 0);
}
