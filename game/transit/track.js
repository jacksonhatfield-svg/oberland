// Where the railways run. The survey gives only plan positions, in 87 loose pieces whose terrain heights are wrong at every tunnel and gorge.
// Here they become continuous lines with a profile a train could climb, and the ground is cut and filled to carry them before the terrain is built.
// The few surveyed sheds and halls standing on a line or in a lift's way make room, since stations of our own go there.
import { MathUtils } from 'three';
import { siteOf, roofIndex, YARD } from './site.js';

const { clamp, smoothstep } = MathUtils;
export const STEP = 2, RAIL = 0.34, GAP = 0.8, WIRE = 5.2; // metres between samples; rail head above the formation; gap between coupled cars; contact wire above the rail
const BED = 2.9, REACH = 16, CUT = 1.35, FILL = 0.85; // half width of the level bed; how far earthworks spread; steepness of cuttings and embankments

/** `way` are points the line passes, `stops` where trains stand. grade: steepest climb allowed (rise per metre). */
export const ROUTES = [
  { id: 'cog', name: 'Wengen cog railway', way: [[4484, 1523], [5341, 541], [5561, 717], [6953, 3939]], grade: 0.25, rack: true, cars: 2, car: 14, trains: [0, 2, 4, 6], speed: 8, tint: 0x8a2b20,
    stops: [['Lauterbrunnen'], ['Wengwald', 4967, 890], ['Wengen', 5448, 662], ['Allmend', 6370, 1826], ['Wengernalp']] },
  { id: 'ledge', name: 'Mürren mountain railway', way: [[3135, 1612], [3651, 5217]], grade: 0.058, cars: 1, car: 14, trains: [0, 2], speed: 11, tint: 0x1f456b,
    stops: [['Grütschalp'], ['Winteregg', 3553, 3246], ['Mürren']] },
  { id: 'valley', name: 'Valley railway', way: [[4028, 31], [4470, 1480]], grade: 0.09, cars: 3, car: 14, trains: [1], speed: 13, tint: 0x2c5a50,
    stops: [['Valley halt'], ['Lauterbrunnen']] },
  { id: 'funicular', name: 'Allmendhubel funicular', way: [[3332, 5615], [3031, 5242]], grade: 0.7, cars: 1, car: 8, trains: [0, 1], speed: 4, tint: 0xb98213, cable: true,
    stops: [['Mürren'], ['Allmendhubel']] },
];

/** A railway line, sampled every STEP metres. y is the formation the ballast lies on. */
export class Track {
  constructor(route, xs, zs, ground, inWater) {
    Object.assign(this, route); const n = (this.n = xs.length); this.x = xs; this.z = zs; this.length = (n - 1) * STEP;
    this.train = this.cars * this.car + (this.cars - 1) * GAP; const end = this.train / 2 + 2.5, last = this.stops.length - 1;
    this.stops = this.stops.map(([name, x, z], i) => ({ name, s: i === 0 ? end : i === last ? this.length - end : this.nearest(x, z) }));
    // passing places: trains always meet where they stop, the funicular halfway
    this.loops = this.cable ? [{ s: this.length / 2, half: 10, ease: 24 }] : this.stops.slice(1, -1).map(({ s }) => ({ s, half: 24 + this.train / 2, ease: 45 }));
    const h = Float32Array.from(xs, (x, i) => ground(x, zs[i])); this.y = profile(h, this.grade, this.cable ? 8 : 26);
    // structures: a tunnel wherever the hill stands well above the roof, a bridge wherever the ground falls away or water runs beneath
    const over = this.y.map((y, i) => h[i] - y), deep = [], high = [];
    for (let i = 0; i < n; i++) { deep.push(over[i] > 7.2); high.push(over[i] < -2.6 || inWater(xs[i], zs[i])); }
    this.tunnels = spans(deep, 16, 18, 0); this.bridges = spans(high, 14, 6, 4).filter((b) => !this.tunnels.some((t) => b[0] < t[1] && b[1] > t[0]));
  }
  nearest(x, z) { let b = 0, d = 1e9; for (let i = 0; i < this.n; i++) { const q = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2; if (q < d) { d = q; b = i; } } return b * STEP; }
  /** Half the distance between the two tracks at s: 0 on single line. */
  spread(s) { let w = 0; for (const l of this.loops) w = Math.max(w, 1.95 * (1 - smoothstep(Math.abs(s - l.s), l.half, l.half + l.ease))); return w; }
  /** Rail level at s on the track to the right (side 1) or left (-1) of the direction of increasing s. */
  at(s, side, out) {
    s = clamp(s, 0, this.length); const f = Math.min(s / STEP, this.n - 1.001), i = f | 0, t = f - i, { x, y, z } = this, w = side ? this.spread(s) * side : 0;
    out.set(x[i] + (x[i + 1] - x[i]) * t, y[i] + (y[i + 1] - y[i]) * t + RAIL, z[i] + (z[i + 1] - z[i]) * t);
    if (w) { const a = Math.max(0, i - 1), b = Math.min(this.n - 1, i + 2), dx = (x[i + 1] - x[a]) * (1 - t) + (x[b] - x[i]) * t, dz = (z[i + 1] - z[a]) * (1 - t) + (z[b] - z[i]) * t, l = Math.hypot(dx, dz) || 1; out.x -= (dz / l) * w; out.z += (dx / l) * w; }
    return out;
  }
  inTunnel(s, margin = 0) { for (const [a, b] of this.tunnels) if (s > a - margin && s < b + margin) return true; return false; }
  onBridge(s) { for (const [a, b] of this.bridges) if (s >= a && s <= b) return true; return false; }
}

/** Runs of true, joined across short gaps, short ones dropped, grown at both ends; as [from, to] in metres. */
function spans(flag, gap, min, grow) {
  const out = []; let from = -1, last = -1e9;
  for (let i = 0; i <= flag.length; i++) { if (flag[i]) { if (from < 0) from = i; last = i; } else if (from >= 0 && ((i - last) * STEP > gap || i >= flag.length)) { if ((last - from) * STEP >= min) out.push([Math.max(0, from * STEP - grow), Math.min((flag.length - 1) * STEP, last * STEP + grow)]); from = -1; } }
  return out;
}

/** The cheapest profile that never climbs faster than `grade`: dynamic programming over heights near the ground, where cutting or filling costs by the metre until a tunnel or a viaduct is cheaper. */
function profile(h, grade, window) {
  const every = 4, D = every * STEP, n = Math.ceil((h.length - 1) / every) + 1, Q = 0.1, B = 260, W = 2 * B + 1, move = Math.max(1, Math.floor((grade * D) / Q + 1e-6)), g = new Float32Array(n), w = Math.round(window / STEP);
  for (let k = 0; k < n; k++) { const c = Math.min(h.length - 1, k * every), v = Array.from(h.subarray(Math.max(0, c - w), c + w + 1)).sort((a, b) => a - b); g[k] = Math.round(v[v.length >> 1] / Q); } // the median ignores narrow gullies and boulders
  const price = (d) => (d < 0 ? Math.min(-d, 9 - d * 0.08) : 1.25 * Math.min(d, 7 + d * 0.3)) + 0.02 * d * d * (Math.abs(d) < 6 ? 1 : 0);
  let cost = new Float32Array(W), next = new Float32Array(W); const from = new Int16Array(n * W), dq = new Int32Array(W);
  for (let j = 0; j < W; j++) cost[j] = price((j - B) * Q);
  for (let k = 1; k < n; k++) { // cheapest predecessor within reach: a sliding minimum over the previous column
    const shift = g[k] - g[k - 1]; let a = 0, b = 0, add = 0;
    for (let j = 0; j < W; j++) {
      const c = j + shift; while (add <= Math.min(W - 1, c + move)) { if (add >= 0) { while (b > a && cost[dq[b - 1]] >= cost[add]) b--; dq[b++] = add; } add++; }
      while (a < b && dq[a] < c - move) a++;
      if (a < b) { from[k * W + j] = dq[a]; next[j] = cost[dq[a]] + price((j - B) * Q); } else { next[j] = 1e9; }
    }
    [cost, next] = [next, cost];
  }
  let j = 0; for (let i = 0; i < W; i++) if (cost[i] < cost[j]) j = i;
  const y = new Float32Array(n); for (let k = n - 1; k >= 0; k--) { y[k] = (g[k] + j - B) * Q; j = from[k * W + j]; }
  const out = new Float32Array(h.length); for (let i = 0; i < h.length; i++) { const k = Math.min(n - 2, (i / every) | 0), t = Math.min(1, i / every - k); out[i] = y[k] + (y[k + 1] - y[k]) * t; }
  return smooth(out, 11);
}
/** Gaussian blur of a line of samples (sigma in samples), extended at both ends so that they stay where they are. */
function smooth(v, sigma) {
  const r = Math.ceil(sigma * 2.6), k = [], n = v.length, out = new Float32Array(n), at = (i) => (i < 0 ? 2 * v[0] - v[Math.min(n - 1, -i)] : i >= n ? 2 * v[n - 1] - v[Math.max(0, 2 * n - 2 - i)] : v[i]); let sum = 0;
  for (let i = -r; i <= r; i++) { const w = Math.exp((-i * i) / (2 * sigma * sigma)); k.push(w); sum += w; }
  for (let i = 0; i < n; i++) { let a = 0; for (let j = -r; j <= r; j++) a += at(i + j) * k[j + r]; out[i] = a / sum; }
  return out;
}

/** Join the surveyed pieces into one polyline: the shortest way through the network past each point of `way`. */
function stitch(rail, way) {
  const id = new Map(), pt = [], links = [], node = ([x, z]) => { const k = `${x},${z}`; let i = id.get(k); if (i === undefined) { id.set(k, (i = pt.length)); pt.push([x, z]); links.push([]); } return i; };
  for (const r of rail) { if (r.length === 2 && Math.hypot(r[0][0] - r[1][0], r[0][1] - r[1][1]) > 300) continue; // one piece is the cable car over the cliff
    for (let k = 1; k < r.length; k++) { const a = node(r[k - 1]), b = node(r[k]), d = Math.hypot(r[k][0] - r[k - 1][0], r[k][1] - r[k - 1][1]); links[a].push([b, d]); links[b].push([a, d]); } }
  const near = ([x, z]) => pt.reduce((b, p, i) => (Math.hypot(p[0] - x, p[1] - z) < Math.hypot(pt[b][0] - x, pt[b][1] - z) ? i : b), 0), out = [];
  for (let w = 1; w < way.length; w++) {
    const s = near(way[w - 1]), e = near(way[w]), dist = new Float64Array(pt.length).fill(1e9), prev = new Int32Array(pt.length).fill(-1), open = [s]; dist[s] = 0;
    while (open.length) { let m = 0; for (let i = 1; i < open.length; i++) if (dist[open[i]] < dist[open[m]]) m = i; const u = open.splice(m, 1)[0]; if (u === e) break; for (const [v, d] of links[u]) if (dist[u] + d < dist[v]) { if (dist[v] > 1e8) open.push(v); dist[v] = dist[u] + d; prev[v] = u; } }
    const leg = []; for (let u = e; u >= 0; u = prev[u]) leg.unshift(pt[u]); out.push(...(w > 1 ? leg.slice(1) : leg));
  }
  return out;
}

const sampler = (h, n, cell) => (x, z) => { const top = n - 1.001, u = clamp(x / cell - 0.5, 0, top), v = clamp(z / cell - 0.5, 0, top), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * n + i; return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + n] * (1 - a) + h[o + n + 1] * a) * b; };
/** Lay every line over a heightfield h of n x n cells. */
function lay(features, h, n, cell) {
  const ground = sampler(h, n, cell), rivers = features.water.filter((w) => w.poly && w.p.length > 2), inWater = (x, z) => rivers.some(({ p }) => { let c = false; for (let i = 0, j = p.length - 1; i < p.length; j = i++) if (p[i][1] > z !== p[j][1] > z && x < ((p[j][0] - p[i][0]) * (z - p[i][1])) / (p[j][1] - p[i][1]) + p[i][0]) c = !c; return c; });
  return ROUTES.map((r) => {
    // the hairpin below Wengen brushes the edge of the map: ease it inside, clear of the margin that turns players back
    const p = stitch(features.rail, r.way).map(([x, z]) => [x, z < 130 ? 130 - 64 * (1 - Math.exp((z - 130) / 64)) : z]), xs = [], zs = []; let carry = 0;
    for (let i = 1; i < p.length; i++) { const [x0, z0] = p[i - 1], dx = p[i][0] - x0, dz = p[i][1] - z0, l = Math.hypot(dx, dz); let d = carry; for (; d < l; d += STEP) { xs.push(x0 + (dx * d) / l); zs.push(z0 + (dz * d) / l); } carry = d - l; }
    const [X, Z] = [xs, zs].map((v) => { const a = smooth(Float32Array.from(v), r.cable ? 3 : 4.5), b = smooth(a, 20); return a.map((q, i) => q + (b[i] - q) * smoothstep(240 - zs[i], 0, 110) * smoothstep(Math.min(i, a.length - 1 - i), 30, 90)); }); // the eased hairpin needs a wider bend
    return new Track(r, X, Z, ground, inWater);
  });
}

/** Earthworks: natural ground stays unless it stands above or falls below a slope that starts at the edge of the level bed. Cliffs a few metres off stay as they are. */
const shape = (h, y, d) => { const far = d * d * d; return clamp(h, y - d * FILL - far * 0.07, y + d * CUT + far * 0.11); };

/** Take buildings away: their triangles leave the mesh, and their entry stays as a speck underground because the others are known by number. */
function demolish(data, gone) {
  if (!gone.size) return; const { buildings: B, features } = data, key = (i) => Math.round(((i * 0.61803398875 + 1e-5) % 1) * 1e5), seeds = new Set([...gone].map(key)), out = []; let k = 0;
  for (let i = 0; i < B.count; i += 3) { const s = Math.round(((B.info[i * 4 + 2] + 1e-5) % 1) * 1e5); if (seeds.has(s) || seeds.has(s - 1) || seeds.has(s + 1)) { const x = B.position[i * 3], z = B.position[i * 3 + 2]; if ([...gone].some((b) => { const o = features.obbs[b], dx = x - o[0], dz = z - o[1]; return Math.abs(dx * o[2] + dz * o[3]) < o[4] + 1 && Math.abs(-dx * o[3] + dz * o[2]) < o[5] + 1; })) continue; } out.push(i); }
  const pick = (a, per) => { if (!a) return a; const b = new a.constructor(out.length * 3 * per); for (k = 0; k < out.length; k++) b.set(a.subarray(out[k] * per, (out[k] + 3) * per), k * 3 * per); return b; };
  data.buildings = { ...B, count: out.length * 3, position: pick(B.position, 3), normal: pick(B.normal, 3), info: pick(B.info, 4) };
  for (const b of gone) { const o = features.obbs[b]; o[4] = o[5] = 0.01; o[6] = o[7] = -90; o[8] = 1; }
}

/**
 * Level the ground for lift stations and railways in data.heights. Call once, before the terrain is made from those heights.
 * Leaves data.tracks behind; without this call the lines still run, only the ground beneath them stays as surveyed.
 */
export function groundworks(data) {
  const taken = new Set(); data.reserved = (x, z) => taken.has(Math.floor(z / data.meta.cell) * data.meta.n + Math.floor(x / data.meta.cell)); // where rails and stations lie: no fences, lamps or footpaths
  const { n, cell, size } = data.meta, h = data.heights, ground = sampler(h, n, cell), roof = roofIndex(data.features.obbs), R = Math.ceil(REACH / cell);
  const built = (c, r) => { const x = (c + 0.5) * cell, z = (r + 0.5) * cell; return roof(x, z, 1.6) > 0; };
  const sites = data.features.aerial.map((a) => siteOf(a, size, ground, roof)).filter(Boolean), gone = new Set(), clear = (x, z, pad, y) => roof.each(x, z, pad, (o, i) => { if (o[7] + 2 > y && !(o[8] && o[6] > y + WIRE)) gone.add(i); }); // a canopy on posts may stay over a platform
  for (const { ends, spec } of sites) for (const { back, dir } of ends) for (let u = 1; u < 42; u += 2) for (const v of [-spec.gauge, 0, spec.gauge]) clear(back.x + dir.x * u - dir.z * v, back.z + dir.z * u + dir.x * v, 1.9, ground(back.x, back.z) + 0.5);
  demolish(data, gone); gone.clear();
  for (const site of sites) {
    const [w, from, to] = site.spec.pad;
    for (const { back, dir } of site.ends) {
      const at = [], cells = []; for (let u = from; u <= to; u += 3) for (const v of [-w, -w / 2, 0, w / 2, w]) at.push(ground(back.x + dir.x * u - dir.z * v, back.z + dir.z * u + dir.x * v)); const y = at.sort((p, q) => p - q)[at.length >> 1], reach = 26, fall = clamp((y - ground(back.x + dir.x * 30, back.z + dir.z * 30)) / 21, 0, 0.6); // over an edge the ground drops away as the rope does
      for (let r = Math.floor((back.z - reach) / cell); r <= (back.z + reach) / cell; r++) for (let c = Math.floor((back.x - reach) / cell); c <= (back.x + reach) / cell; c++) {
        if (r < 0 || c < 0 || r >= n || c >= n) continue; const dx = (c + 0.5) * cell - back.x, dz = (r + 0.5) * cell - back.z, u = dx * dir.x + dz * dir.z, v = Math.abs(dz * dir.x - dx * dir.z), d = Math.hypot(Math.max(0, v - w), Math.max(0, from - u, u - to));
        if (d < 11 && !(d > 0 && built(c, r))) cells.push([r * n + c, d, y - Math.max(0, u - 9) * fall]);
      }
      for (const [k, d, level] of cells) { if (d < 0.5) taken.add(k); if (h[k] > y - 6) h[k] = shape(h[k], level, d); } // where a station hangs over an edge, its concrete does the reaching
    }
  }
  const tracks = (data.tracks = lay(data.features, h, n, cell));
  const spot = { set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
  for (const t of tracks) for (let s = 0; s <= t.length; s += 1.5) if (!t.inTunnel(s, 5)) for (const side of [1, -1]) { t.at(s, side, spot); clear(spot.x, spot.z, 1.9, spot.y - RAIL); }
  demolish(data, gone);
  for (const t of tracks) {
    // distance from every nearby cell to the line, and the formation level there
    const best = new Map(), q = { x: 0, y: 0, z: 0, set(x, y, z) { this.x = x; this.y = y; this.z = z; } };
    for (let i = 0; i < t.n; i++) {
      const s = i * STEP, w = t.spread(s), flat = t.stops.some((p) => Math.abs(p.s - s) < t.train / 2 + 7) ? 3.4 : 0, kind = t.inTunnel(s) ? 2 : t.onBridge(s) ? 1 : 0;
      t.at(s, 0, q); const ci = Math.floor(q.x / cell), cj = Math.floor(q.z / cell), a0 = Math.max(0, i - 1), b0 = Math.min(t.n - 1, i + 1), run = (b0 - a0) * STEP, tx = (t.x[b0] - t.x[a0]) / run, tz = (t.z[b0] - t.z[a0]) / run, rise = (t.y[b0] - t.y[a0]) / run;
      for (let b = -R; b <= R; b++) for (let a = -R; a <= R; a++) {
        const c = ci + a, r = cj + b; if (c < 0 || r < 0 || c >= n || r >= n) continue; const dx = (c + 0.5) * cell - q.x, dz = (r + 0.5) * cell - q.z, r0 = Math.hypot(dx, dz), k = r * n + c, old = best.get(k);
        if (!old || r0 < old[3]) best.set(k, [Math.max(0, r0 - BED - w - flat), q.y - RAIL + rise * clamp(dx * tx + dz * tz, -2, 2), kind, r0]);
      }
    }
    for (const [k, [d, y, kind]] of best) {
      if (kind === 2) { if (d < 1.5) h[k] = Math.max(h[k], y + 7); } // a tunnel keeps a roof over it
      else if (kind === 1) { if (d < 3) h[k] = Math.min(h[k], y - 1.3); } // and nothing rises through a bridge
      else if (d < 0.5) taken.add(k); if (!kind && d <= REACH - BED && !(d > 1 && built(k % n, Math.floor(k / n)))) h[k] = shape(h[k], y, d);
    }
  }
  for (let r = Math.floor(YARD.z0 / cell) - 4; r <= YARD.z1 / cell + 4; r++) for (let c = Math.floor(YARD.x0 / cell) - 4; c <= YARD.x1 / cell; c++) { // the yard's paving lies a hand above the ground
    const x = (c + 0.5) * cell, z = (r + 0.5) * cell, k = r * n + c, d = Math.max(0, YARD.x0 - x, YARD.z0 - z, z - YARD.z1); if (d > 0 && (taken.has(k) || built(c, r)) || x > YARD.x1 - 5 && h[k] < YARD.y - 0.14) continue; h[k] = d ? shape(h[k], YARD.y - 0.1, d) : YARD.y - 0.14; if (!d) taken.add(k);
  }
  return tracks;
}
export const layTracks = (data) => lay(data.features, data.heights, data.meta.n, data.meta.cell);
