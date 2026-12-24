// What the village adds to the solid world: floors to walk on and edges to stop at, put into the same grids as the houses.
// Also the light that the lamps throw on snow and house walls, worked out once.
import * as THREE from 'three';
import { lampAt, poolMesh } from './light.js';

const PAD = 2.6; // as in collision.js: the widest query that need not look in neighbouring cells

export function addSolids(collision, sites) {
  const Grid = collision.walls.constructor, cell = collision.walls.cell, W = [], R = [];
  for (const s of sites) { for (const w of s.walls) W.push(...w); for (const f of s.floors) for (let i = 1; i + 1 < f.length; i++) { const [a, b, c] = [f[0], f[i], f[i + 1]]; R.push(a[0], a[2], b[0], b[2], c[0], c[2], 0, 0, a[1], 0); } }
  const join = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }, w = (collision.wall = join(collision.wall, W)), r = (collision.roofTri = join(collision.roofTri, R));
  collision.walls = new Grid(collision.size, cell, w.length / 6, (i, q) => { const o = i * 6; q[0] = Math.min(w[o], w[o + 2]) - PAD; q[1] = Math.min(w[o + 1], w[o + 3]) - PAD; q[2] = Math.max(w[o], w[o + 2]) + PAD; q[3] = Math.max(w[o + 1], w[o + 3]) + PAD; });
  collision.roofs = new Grid(collision.size, cell, r.length / 10, (i, q) => { const o = i * 10; q[0] = Math.min(r[o], r[o + 2], r[o + 4]); q[1] = Math.min(r[o + 1], r[o + 3], r[o + 5]); q[2] = Math.max(r[o], r[o + 2], r[o + 4]); q[3] = Math.max(r[o + 1], r[o + 3], r[o + 5]); });
}

const STEP = 0.8, REACH = 15, FAINT = 0.006;
export function lightPools({ site, wall }, T, collision) {
  const lamps = site.lamps.filter((l) => l.w), pos = [], lit = [], idx = [], a = new THREE.Vector3(), b = new THREE.Vector3(), n = new THREE.Vector3(), out = { x: 0, y: 0 }, near = [];
  const shine = (x, y, z, nx, ny, nz) => { near.length = 0; a.set(x + nx * 0.25, y + ny * 0.25, z + nz * 0.25); for (const l of lamps) { const d = (l.x - x) ** 2 + (l.y - y) ** 2 + (l.z - z) ** 2; if (d > REACH * REACH || Math.abs(l.w) / (d + 0.35) < FAINT * 0.3) continue; b.set(l.x, l.y, l.z); if (collision.built(a, b, 0, 1) < 1 || under(site.floors, a, b)) continue; near.push(l); } return lampAt(near, x, y, z, nx, ny, nz, out); };
  // a net over the ground, kept only where some light reaches
  let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const l of lamps) { x0 = Math.min(x0, l.x); x1 = Math.max(x1, l.x); z0 = Math.min(z0, l.z); z1 = Math.max(z1, l.z); } x0 -= REACH; z0 -= REACH;
  const nx = Math.ceil((x1 + REACH - x0) / STEP) + 1, nz = Math.ceil((z1 + REACH - z0) / STEP) + 1, net = new Float32Array(nx * nz * 2), id = new Int32Array(nx * nz).fill(-1);
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const x = x0 + i * STEP, z = z0 + j * STEP, y = T.height(x, z); T.normal(x, z, n); shine(x, y, z, n.x, n.y, n.z); net[(j * nx + i) * 2] = out.x; net[(j * nx + i) * 2 + 1] = out.y; }
  const vert = (i, j) => { const c = j * nx + i; if (id[c] < 0) { const x = x0 + i * STEP, z = z0 + j * STEP; id[c] = pos.length / 3; pos.push(x, T.height(x, z), z); lit.push(Math.max(0, net[c * 2] - FAINT), Math.max(0, net[c * 2 + 1] - FAINT), 1); } return id[c]; };
  for (let j = 0; j + 1 < nz; j++) for (let i = 0; i + 1 < nx; i++) { let most = 0; for (const c of [j * nx + i, j * nx + i + 1, (j + 1) * nx + i, (j + 1) * nx + i + 1]) most = Math.max(most, net[c * 2], net[c * 2 + 1]); if (most < FAINT) continue; const p = vert(i, j), q = vert(i + 1, j), r = vert(i, j + 1), s = vert(i + 1, j + 1); idx.push(p, r, q, q, r, s); }
  // the house walls behind, in their own dark tone
  for (const [x, y, z, yaw, half, high] of wall) { const c = Math.cos(yaw), s = Math.sin(yaw), W = Math.round(half * 2 / 0.6), H = Math.round(high / 0.5), base = pos.length / 3; for (let j = 0; j <= H; j++) for (let i = 0; i <= W; i++) { const u = (i / W * 2 - 1) * half, v = j / H * high, px = x + u * c + s * 0.03, pz = z - u * s + c * 0.03; shine(px, y + v, pz, s, 0, c); const edge = Math.min(1, i / 4, (W - i) / 4, (H - j) / 4); pos.push(px, y + v, pz); lit.push(out.x * edge, out.y * edge, 0.09); if (i && j) { const e = base + j * (W + 1) + i; idx.push(e - W - 2, e - W - 1, e, e - W - 2, e, e - 1); } } }
  return poolMesh(pos, lit, idx);
}
/** Whether a raised floor lies between two points. */
function under(floors, a, b) {
  for (const f of floors) { const y = f[0][1]; if ((a.y - y) * (b.y - y) >= 0) continue; const t = (y - a.y) / (b.y - a.y), x = a.x + (b.x - a.x) * t, z = a.z + (b.z - a.z) * t; let pos = 0, neg = 0; for (let i = 0; i < f.length; i++) { const p = f[i], q = f[(i + 1) % f.length], c = (q[0] - p[0]) * (z - p[2]) - (q[2] - p[2]) * (x - p[0]); if (c > 0) pos++; else neg++; } if (!pos || !neg) return true; }
  return false;
}
