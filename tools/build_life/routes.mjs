// Where life happens, worked out from the baked valley: footpaths along the village streets, ski runs from the lift tops, and open air for the paragliders.
// The runs are computed, not surveyed: the easiest open way down the real slope from the top of each lift to its foot.
import { readFileSync } from 'fs';
import { gunzipSync } from 'zlib';
import { root, sharp, clamp } from './source.mjs';

const D = root + 'public/data/', meta = JSON.parse(readFileSync(D + 'meta.json')), feat = JSON.parse(readFileSync(D + 'features.json')), n = meta.n, h = new Float32Array(n * n);
{ const by = gunzipSync(readFileSync(D + 'height.bin.gz')), q = new Uint16Array(n * n); for (let r = 0, i = 0; r < n; r++) for (let c = 0; c < n; c++, i++) { const l = c ? q[i - 1] : 0, u = r ? q[i - n] : 0, ul = r && c ? q[i - n - 1] : 0; q[i] = ((by[i] | (by[n * n + i] << 8)) + l + u - ul) & 0xffff; h[i] = meta.min + q[i] * meta.step; } }
export const height = (x, z) => { const u = clamp(x / 2 - 0.5, 0, n - 1.001), v = clamp(z / 2 - 0.5, 0, n - 1.001), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * n + i; return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + n] * (1 - a) + h[o + n + 1] * a) * b; };
const slope = (x, z, d = 2) => Math.hypot(height(x + d, z) - height(x - d, z), height(x, z + d) - height(x, z - d)) / (2 * d);

const lines = await sharp(D + 'lines.png').removeAlpha().raw().toBuffer({ resolveWithObject: true }), L = lines.info.width, mask = (x, z, ch) => lines.data[(clamp(z / 8192 * L | 0, 0, L - 1) * L + clamp(x / 8192 * L | 0, 0, L - 1)) * 3 + ch];
const inHouse = (() => { const g = new Map(), S = 32; feat.obbs.forEach((o) => { const r = Math.hypot(o[4], o[5]) + 14; for (let j = (o[1] - r) / S | 0; j <= (o[1] + r) / S; j++) for (let i = (o[0] - r) / S | 0; i <= (o[0] + r) / S; i++) { const k = j * 512 + i; g.get(k)?.push(o) || g.set(k, [o]); } }); return (x, z, pad) => (g.get((z / S | 0) * 512 + (x / S | 0)) || []).some((o) => { const dx = x - o[0], dz = z - o[1]; return Math.abs(dx * o[2] + dz * o[3]) < o[4] + pad && Math.abs(-dx * o[3] + dz * o[2]) < o[5] + pad; }); })();
/** Close to a real wall: half-metre cells along every upright face, since the bounding boxes of houses often reach across the street. */
const walls = (() => { const b = gunzipSync(readFileSync(D + 'buildings.bin.gz')), nv = b.readUInt32LE(0), P = (i, k) => b.readFloatLE(4 + (i * 3 + k) * 4), set = new Set(); for (let i = 0; i < nv; i += 3) { if (Math.abs(b.readInt8(4 + nv * 12 + i * 3 + 1)) > 40) continue; const y = Math.min(P(i, 1), P(i + 1, 1), P(i + 2, 1)); if (y > height(P(i, 0), P(i, 2)) + 2.2) continue; for (let e = 0; e < 3; e++) { const a = i + e, c = i + (e + 1) % 3, l = Math.hypot(P(c, 0) - P(a, 0), P(c, 2) - P(a, 2)), m = Math.ceil(l / 0.4) || 1; for (let t = 0; t <= m; t++) set.add(((P(a, 2) + (P(c, 2) - P(a, 2)) * t / m) * 2 | 0) * 16384 + ((P(a, 0) + (P(c, 0) - P(a, 0)) * t / m) * 2 | 0)); } }
  return (x, z, pad) => { const r = Math.ceil(pad * 2), i = x * 2 | 0, j = z * 2 | 0; for (let b = -r; b <= r; b++) for (let a = -r; a <= r; a++) if (a * a + b * b <= pad * pad * 4 + 0.5 && set.has((j + b) * 16384 + i + a)) return true; return false; }; })();
const trees = new Uint8Array(1024 * 1024); { const b = gunzipSync(readFileSync(D + 'trees.bin.gz')), o0 = meta.treeChunks ** 2 * 4; for (let o = o0; o + 6 <= b.length; o += 6) { const i = b.readUInt16LE(o) >> 6, j = b.readUInt16LE(o + 2) >> 6; trees[j * 1024 + i]++; } }

/** Cheapest way between two cells of a grid; cost(from, to, step) -> Infinity to forbid. */
class Heap { constructor() { this.a = []; } push(k, v) { const a = this.a; let i = a.length; a.push([k, v]); while (i) { const p = (i - 1) >> 1; if (a[p][0] <= k) break; a[i] = a[p]; i = p; } a[i] = [k, v]; } pop() { const a = this.a, top = a[0], e = a.pop(); if (a.length) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= a.length) break; if (c + 1 < a.length && a[c + 1][0] < a[c][0]) c++; if (a[c][0] >= e[0]) break; a[i] = a[c]; i = c; } a[i] = e; } return top; } get size() { return this.a.length; } }
const AROUND = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1], [2, 1], [2, -1], [-2, 1], [-2, -1], [1, 2], [1, -2], [-1, 2], [-1, -2]];
function flood(N, from, cost, done) { const d = new Float64Array(N * N).fill(Infinity), back = new Int32Array(N * N).fill(-1), q = new Heap(); d[from] = 0; q.push(0, from); while (q.size) { const [k, c] = q.pop(); if (k > d[c]) continue; if (done?.(c)) return { d, back, end: c }; const i = c % N, j = c / N | 0; for (const [a, b] of AROUND) { const x = i + a, y = j + b; if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) continue; const t = y * N + x, w = k + cost(c, t, Math.hypot(a, b)); if (w < d[t]) { d[t] = w; back[t] = c; q.push(w, t); } } } return { d, back, end: -1 }; }
const trace = (f, end, at) => { const p = []; for (let c = end; c >= 0; c = f.back[c]) p.push(at(c)); return p.reverse(); };
const smooth = (p, times) => { for (let k = 0; k < times; k++) p = p.map((q, i) => (i && i < p.length - 1 ? [(p[i - 1][0] + 2 * q[0] + p[i + 1][0]) / 4, (p[i - 1][1] + 2 * q[1] + p[i + 1][1]) / 4] : q)); return p; };
const resample = (p, d) => { const out = [p[0]]; let left = d; for (let i = 1; i < p.length; i++) { let [x, z] = p[i - 1]; const [X, Z] = p[i]; for (let l = Math.hypot(X - x, Z - z); l >= left; l = Math.hypot(X - x, Z - z)) { x += (X - x) / l * left; z += (Z - z) / l * left; out.push([x, z]); left = d; } left -= Math.hypot(X - x, Z - z); } const e = p.at(-1), o = out.at(-1); if (Math.hypot(e[0] - o[0], e[1] - o[1]) > d * 0.4) out.push(e); else out[out.length - 1] = e; return out; };
const deci = (p) => p.flatMap(([x, z]) => [Math.round(x * 10), Math.round(z * 10)]);

/** Streets as a small web: places to turn, and the ways between them. */
export function streets(cx, cz, R = 235, count = 12) {
  const N = 2 * R, at = (c) => [cx - R + c % N + 0.5, cz - R + (c / N | 0) + 0.5], ok = new Float32Array(N * N), steep = new Float32Array(N * N);
  for (let c = 0; c < N * N; c++) { const [x, z] = at(c); ok[c] = mask(x, z, 0) > 70 && mask(x, z, 2) < 60 && slope(x, z) < 0.55 && !walls(x, z, 0.8) && Math.hypot(x - cx, z - cz) < R - 4 ? 1 : 0; steep[c] = Math.max(0, slope(x, z) - 0.22) * 9 + (walls(x, z, 1.6) ? 1.2 : 0); }
  const edge = (c) => { let s = 0; for (const [a, b] of [[2, 0], [-2, 0], [0, 2], [0, -2]]) s += 1 - (ok[c + a + b * N] || 0); return s; }, cost = (a, b, s) => (ok[b] ? s * (1 + 0.35 * edge(b) + steep[b]) : Infinity);
  let best = null; for (let k = 0, c0 = 0; k < 40; k++) { let near = Infinity; for (let c = 0; c < N * N; c++) if (ok[c]) { const [x, z] = at(c), d = Math.hypot(x - cx - Math.cos(k) * k * 3, z - cz - Math.sin(k) * k * 3); if (d < near) { near = d; c0 = c; } } const f = flood(N, c0, cost), size = f.d.reduce((s, v) => s + (v < Infinity), 0); if (!best || size > best.size * 1.5) best = { size, c0, f }; }
  const nodes = [best.c0], floods = [best.f], edges = [];
  while (nodes.length < count) { let far = -1, m = 45; for (let c = 0; c < N * N; c++) if (best.f.d[c] < Infinity) { let d = Infinity; for (const f of floods) d = Math.min(d, f.d[c]); if (d > m) { m = d; far = c; } } if (far < 0) break; let from = 0; floods.forEach((f, i) => { if (f.d[far] < floods[from].d[far]) from = i; }); edges.push([from, nodes.length]); nodes.push(far); floods.push(flood(N, far, cost)); }
  const direct = (a, b) => floods[a].d[nodes[b]]; for (let a = 0; a < nodes.length; a++) for (let b = a + 1; b < nodes.length; b++) if (!edges.some(([p, q]) => (p === a && q === b) || (p === b && q === a)) && direct(a, b) < 190 && !nodes.some((_, c) => c !== a && c !== b && direct(a, c) + direct(c, b) < direct(a, b) * 1.15)) edges.push([a, b]);
  return edges.map(([a, b]) => ({ a, b, p: deci(resample(smooth(trace(floods[a], nodes[b], at), 4), 3)) }));
}

/** The easiest open way down between two heights, never climbing for long, clear of trees, houses and faces. */
export function run([x0, z0], [x1, z1]) {
  const C = 8, N = 1024, at = (c) => [(c % N + 0.5) * C, ((c / N | 0) + 0.5) * C], id = (x, z) => (z / C | 0) * N + (x / C | 0), H = (c) => height(...at(c));
  const wood = (c) => { let s = 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) s += trees[c + a + b * N]; return s; }, goal = id(x1, z1), [gx, gz] = [x1, z1];
  const cost = (a, b, s) => { const drop = (H(a) - H(b)) / (s * C), [x, z] = at(b), k = slope(x, z, 8); if (k > 0.85 || inHouse(x, z, 5)) return Infinity; return s * (1 + (drop < 0.04 ? (0.04 - drop) * 60 : 0) + Math.max(0, k - 0.42) * 14 + wood(b) * 1.4 + (mask(x, z, 1) > 110 ? 1.5 : 0)); };
  const f = flood(N, id(x0, z0), cost, (c) => { const [x, z] = at(c); return c === goal || Math.hypot(x - gx, z - gz) < 30; }); if (f.end < 0) return null;
  const p = resample(smooth(trace(f, f.end, at), 6), 10), wide = p.map(([x, z], i) => { const a = p[Math.max(0, i - 1)], b = p[Math.min(p.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, sx = (b[1] - a[1]) / l, sz = -(b[0] - a[0]) / l; let w = 22; for (const s of [-1, 1]) for (let d = 4; d <= 26; d += 2) { const X = x + sx * d * s, Z = z + sz * d * s; if (trees[(Z / C | 0) * N + (X / C | 0)] || inHouse(X, Z, 3) || slope(X, Z, 4) > 0.8) { w = Math.min(w, d - 4); break; } } return Math.max(2, w); });
  const steady = wide.map((_, i) => { let m = 99; for (let k = -2; k <= 2; k++) m = Math.min(m, wide[clamp(i + k, 0, wide.length - 1)]); return m; }); return { p: deci(p), w: steady, drop: height(...p[0]) - height(...p.at(-1)), length: (p.length - 1) * 10 };
}

/** Grassy or rocky standing places for animals: level enough, away from trees, houses, roads and water. */
export function patch(x, z, r, { steep = 0.45, count = 10, gap = 4, lo = 0, hi = 9e3 } = {}) {
  const out = []; let s = 7; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let k = 0; k < 6000 && out.length < count; k++) { const a = rnd() * 7, d = Math.sqrt(rnd()) * r, X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d, y = height(X, Z); if (y < lo || y > hi || slope(X, Z) > steep || inHouse(X, Z, 5) || trees[(Z / 8 | 0) * 1024 + (X / 8 | 0)] || mask(X, Z, 0) > 40 || mask(X, Z, 1) > 40 || mask(X, Z, 2) > 40 || out.some(([p, q]) => Math.hypot(p - X, q - Z) < gap)) continue; out.push([X, Z]); }
  return out;
}
export const open = (x, z, r) => { let bad = 0; for (let k = 0; k < 60; k++) { const a = k * 2.4, d = r * Math.sqrt(k / 60), X = x + Math.sin(a) * d, Z = z + Math.cos(a) * d; if (slope(X, Z, 3) > 0.32 || trees[(Z / 8 | 0) * 1024 + (X / 8 | 0)] || inHouse(X, Z, 4) || mask(X, Z, 0) > 60 || mask(X, Z, 1) > 60) bad++; } return 1 - bad / 60; };
/** Ledges high on a face: small level spots with a drop below and rock above. */
export function ledges(x, z, r, lo, hi, count) {
  const list = []; for (let Z = z - r; Z < z + r; Z += 4) for (let X = x - r; X < x + r; X += 4) { const y = height(X, Z); if (y < lo || y > hi || slope(X, Z, 1.5) > 0.42) continue; let drop = 0, rise = 0; for (let a = 0; a < 8; a++) { const d = height(X + Math.sin(a * 0.785) * 26, Z + Math.cos(a * 0.785) * 26) - y; drop = Math.min(drop, d); rise = Math.max(rise, d); } if (drop < -20 && rise > 9) list.push([X, Z, rise - drop]); }
  list.sort((a, b) => b[2] - a[2]); const out = []; for (const [X, Z] of list) if (!out.some(([p, q]) => Math.hypot(p - X, q - Z) < 5) && (!out.length || Math.hypot(out[0][0] - X, out[0][1] - Z) < 70)) { out.push([X, Z]); if (out.length === count) break; } return out;
}
const CABLES = feat.aerial.flatMap(({ p }) => p.slice(1).map((b, i) => { const a = p[i], ya = height(...a) + 12, yb = height(...b) + 12; return [a[0], ya, a[1], b[0], yb, b[1]]; })).concat(feat.aerial.map(({ p }) => { const a = p[0], b = p.at(-1); return [a[0], height(...a) + 15, a[1], b[0], height(...b) + 15, b[1]]; }));
/** Distance from a point to the nearest cable. */
export const cable = (x, y, z) => { let m = 1e9; for (const [a, b, c, d, e, f] of CABLES) { const X = d - a, Y = e - b, Z = f - c, t = clamp(((x - a) * X + (y - b) * Y + (z - c) * Z) / (X * X + Y * Y + Z * Z || 1)); m = Math.min(m, Math.hypot(a + X * t - x, b + Y * t - y, c + Z * t - z)); } return m; };
/** A clear cylinder of air: keeps 130 m from rock and 180 m from every cable. */
export const clear = (x, z, r, y0, y1) => { for (let k = 0; k < 24; k++) { const X = x + Math.sin(k / 24 * 6.283) * r, Z = z + Math.cos(k / 24 * 6.283) * r; if (height(X, Z) > y0 - 130) return false; for (let y = y0; y <= y1; y += 60) if (cable(X, y, Z) < 180) return false; } return height(x, z) < y0 - 130; };
/** The lip of the wall going east from (x, z). */
export const lip = (x, z) => { for (let i = 0; i < 300; i++, x++) if (height(x, z) - height(x + 40, z) > 55) break; for (let i = 0; i < 60; i++, x++) if (height(x, z) - height(x + 6, z) > 11) break; return x - 1.5; };
const floor = (() => { const c = []; for (let z = 0; z <= 8192; z += 128) { let m = 1e9, at = 4500; for (let x = 3900; x < 5200; x += 8) { const y = height(x, z); if (y < m) { m = y; at = x; } } c.push(at); } for (let k = 0; k < 6; k++) for (let i = 1; i < c.length - 1; i++) c[i] = (c[i - 1] + 2 * c[i] + c[i + 1]) / 4; return (z) => { const u = clamp(z / 128, 0, 63.9), i = u | 0; return c[i] + (c[i + 1] - c[i]) * (u - i); }; })();
/** A wingsuit line: off the lip, out over the valley, then along it (dir -1 is north) until there are 230 m of air left. One point every 40 m, checked against rock and cables. */
export function flight(x0, z0, dir) {
  const x = lip(x0, z0), p = [[x, height(x, z0) + 1, z0]]; let y = p[0][1], X = x, Z = z0, near = 1e9, rock = 1e9;
  for (let i = 1; i < 90; i++) { const k = clamp(i / 14), tx = floor(Z + dir * 260) - X, l = Math.hypot(tx, 260), ax = tx / l * k + (1 - k), az = dir * 260 / l * k, m = Math.hypot(ax, az); X += ax / m * 40; Z += az / m * 40; y -= i < 3 ? 34 : i < 6 ? 24 : 40 / 2.6; const agl = y - height(X, Z); p.push([X, y, Z]); near = Math.min(near, cable(X, y, Z)); rock = Math.min(rock, agl - Math.min(i, 8) * 12); if (i > 7 && agl < 230) break; }
  return { p: p.map((q) => q.map((c) => Math.round(c))), near, rock };
}
