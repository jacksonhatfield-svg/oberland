// Roads that lie flat, streams that run in the ground, and what happens where the two meet. Each is one line with a width; everything else follows from it:
// the ground (game/earth/landing.js), the paint on it (tools/bake_ways.mjs), kerbs, pavement and lamps (game/town/street.js), bridges (game/crossings.js), the
// water and its stones (game/water.js). So far that is the place where the run ends, below Staubbach. Another stretch is another entry in these lists.
import { soften, trace } from './earth/trace.js';

const line = (s) => s.split(' ').map((p) => p.split(',').map(Number)); // x,z in metres
/**
 * `half`: half the width of the tarmac. `walks`: pavements, each on the left hand (-1) or the right (1) along the line, from and to which metre of it, and how wide. `lamps`: every so many
 * metres along them. `zebra`: crossings, metres along. `foot`: a path of gravel. `joins`: roads that run into this one, as [from, to, half]: they are painted together, and the kerb is let down for them.
 */
export const ROADS = [
  { id: 'dorf', half: 2.6, line: line('4415,2207 4418.5,2221 4431.4,2248.5 4441,2270.5 4446.6,2287.5 4450.6,2305 4452.6,2314 4454.6,2322 4456.9,2330 4461.2,2342 4464.6,2357 4466.6,2372 4468,2385 4469.8,2394 4472.6,2404 4477.9,2415 4481.2,2424 4482.4,2433 4481.8,2442 4480,2450 4478,2459 4477.2,2468 4478.4,2476 4482.8,2485 4493.9,2499.4 4508,2518.8 4522,2538.4 4536.5,2557.7 4547.5,2579.2 4557.7,2601 4566.4,2623.4 4571.8,2646.8 4574.4,2664.7 4578,2682.4 4584.6,2705.6 4594,2733 4603,2759'),
    walks: [{ side: 1, from: 92, to: 208, wide: 1.6 }, { side: -1, from: 189, to: 296, wide: 1.6 }], lamps: 26, zebra: [206],
    joins: [[[4449, 2294.6], [4462, 2291], 1.9], [[4471, 2399.6], [4482, 2397.6], 1.9], [[4481.5, 2482.4], [4461, 2485], 1.8], [[4483, 2485], [4500, 2484.6], 1.8], [[4481.5, 2482.4], [4494, 2489.5], 2.1], [[4418.4, 2220], [4409, 2218], 1.2]] },
  { id: 'hang', half: 1.9, line: line('4471,2399.6 4478.4,2398.6 4484.5,2397.7 4490.6,2397 4496.7,2396.8 4502.8,2397.2 4508.7,2398.4 4514.3,2400.4 4519.7,2403.1 4525.1,2406.1 4530.9,2408.2 4536.8,2410'), joins: [] },
  { id: 'ufer', half: 0.95, foot: true, line: line('4606.4,2352 4608.6,2358 4612,2368 4615.5,2379 4619,2390 4622.5,2401'), joins: [] },
];
/**
 * `water`: half the width of the water, `wide`: from bank to bank, `deep`: how far the bed lies below the ground. `mouth`: the height of the water it runs into. `pool`: where a fall comes down.
 */
export const STREAMS = [
  { id: 'staubbach', name: 'Staubbach', water: 1.35, wide: 6.6, deep: 0.8, mouth: 786.75, pool: { x: 4282.2, z: 2363.4, r: 7.6, y: 824.95 },
    line: line('4286.7,2369 4289,2371.2 4292,2373 4297,2376 4302,2378.8 4307,2381.6 4312,2384.6 4318,2387 4324,2388.6 4330,2389.4 4336,2389.3 4342,2388.8 4348,2388.7 4354,2389 4360,2390 4366,2392 4371,2393.8 4377,2395.3 4383,2396.2 4389,2397 4394,2396.8 4400,2394.8 4404,2391.4 4409,2387.8 4414,2385.2 4420,2383.6 4426,2383 4432,2383.2 4438,2384.2 4443,2385.8 4449,2388 4455,2390 4460,2391 4466,2391.2 4472,2390.8 4478,2390 4484,2388.8 4490,2388 4496,2388 4502,2389 4508,2390.4 4513,2391.8 4519,2392.8 4525,2393.2 4537,2393.2 4549,2392.8 4555,2391.8 4561,2390.2 4567,2388.2 4578,2384 4589,2379 4594,2375.4 4598,2371 4602,2366.6 4605.6,2362 4610,2357 4615,2352.8 4619.5,2350') },
];

/** Where the lines cross: metres along each, and the sine of the angle between them. */
function meet(a, b) {
  for (let i = 1; i < a.n; i++) for (let j = 1; j < b.n; j++) {
    const px = a.x[i - 1], pz = a.z[i - 1], rx = a.x[i] - px, rz = a.z[i] - pz, qx = b.x[j - 1], qz = b.z[j - 1], sx = b.x[j] - qx, sz = b.z[j] - qz, d = rx * sz - rz * sx; if (Math.abs(d) < 1e-9) continue;
    const t = ((qx - px) * sz - (qz - pz) * sx) / d, u = ((qx - px) * rz - (qz - pz) * rx) / d; if (t < 0 || t >= 1 || u < 0 || u >= 1) continue;
    return { s: (i - 1 + t) * a.gap, at: (j - 1 + u) * b.gap, x: px + rx * t, z: pz + rz * t, sin: Math.abs(d) / (Math.hypot(rx, rz) * Math.hypot(sx, sz)), tx: a.tx[i], tz: a.tz[i] };
  }
  return null;
}
/** Fills `out` with the place `s` metres along a laid line: x, z, tx, tz and its height y. */
export function along(w, s, out = {}) {
  const u = Math.min(w.n - 1.001, Math.max(0, s / w.gap)), i = u | 0, f = u - i; for (const k of ['x', 'z', 'y']) out[k] = w[k][i] + (w[k][i + 1] - w[k][i]) * f; const tx = w.tx[i] + (w.tx[i + 1] - w.tx[i]) * f, tz = w.tz[i] + (w.tz[i + 1] - w.tz[i]) * f, l = Math.hypot(tx, tz); out.tx = tx / l; out.tz = tz / l; return out;
}

/** The lines as they lie on the shaped ground, for everyone who builds on them: { roads, streams, bridges }. Filled when the ground is shaped. */
export const laid = { roads: [], streams: [], bridges: [] };
const rise = (d) => d * (0.07 + d * 0.0012); // how fast a bed may climb away from a place where it has to be low
const HEAD = { road: 2.1, foot: 1.25 }; // metres from the deck of a bridge down to the bed

/** Metres from (x, z) to the nearest of some houses. */
const toWall = (houses, x, z) => { let d = 1e9; for (const o of houses) { const u = x - o[0], v = z - o[1]; d = Math.min(d, Math.hypot(Math.max(0, Math.abs(u * o[2] + v * o[3]) - o[4]), Math.max(0, Math.abs(v * o[2] - u * o[3]) - o[5]))); } return d; };

/** Give every line its heights: a road keeps an even grade and pays no heed to a gully it bridges, a bed always falls and goes deep enough under a bridge. */
export function lay(ground, obbs = [], roads = ROADS, streams = STREAMS) {
  laid.bridges = []; laid.streams = streams.map((s) => { const t = trace(s.line, 4, 2); return { ...s, ...t, length: (t.n - 1) * t.gap }; });
  laid.roads = roads.map((r) => {
    const t = trace(r.line, 5, 2), way = { ...r, ...t, length: (t.n - 1) * t.gap, crossed: [] }, y = new Float64Array(t.n), over = new Uint8Array(t.n);
    for (const w of laid.streams) { const m = meet(way, w); if (m) { m.stream = w; m.road = way; way.crossed.push(m); laid.bridges.push(m); for (let k = 0; k < t.n; k++) if (Math.abs(k * t.gap - m.s) < (w.wide * 0.5 + 6) / m.sin) over[k] = 1; } }
    for (let k = 0; k < t.n; k++) { const q = (o) => ground(t.x[k] - t.tz[k] * o, t.z[k] + t.tx[k] * o); y[k] = (q(-1.5) + 2 * q(0) + q(1.5)) / 4; }
    for (let k = 0; k < t.n; k++) if (over[k]) { let e = k; while (e < t.n - 1 && over[e]) e++; const a = Math.max(0, k - 1); for (let i = k; i < e; i++) y[i] = y[a] + (y[e] - y[a]) * (i - a) / (e - a); k = e; }
    way.y = soften(y, (r.foot ? 6 : 16) / t.gap);
    // how far the ground may be levelled to either side (left, then right): the road, its pavement and a little more, but less where a wall stands close
    let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (let k = 0; k < t.n; k++) { x0 = Math.min(x0, t.x[k]); x1 = Math.max(x1, t.x[k]); z0 = Math.min(z0, t.z[k]); z1 = Math.max(z1, t.z[k]); }
    const near = obbs.filter((o) => o[4] > 0.1 && o[0] > x0 - 40 && o[0] < x1 + 40 && o[1] > z0 - 40 && o[1] < z1 + 40), wide = r.foot ? 1.2 : r.half + 0.7; way.out = [new Float64Array(t.n), new Float64Array(t.n)];
    for (let k = 0; k < t.n; k++) {
      const x = t.x[k], z = t.z[k], s = k * t.gap, by = near.filter((o) => Math.hypot(o[0] - x, o[1] - z) < Math.hypot(o[4], o[5]) + 18);
      for (const side of [-1, 1]) {
        const nx = -t.tz[k] * side, nz = t.tx[k] * side; const walk = r.walks?.find((w) => w.side === side && s > w.from - 4 && s < w.to + 4); let e = walk ? wide + walk.wide : wide;
        if (by.length) for (; e > 0.2; e -= 0.2) { const px = x + nx * e, pz = z + nz * e; const far = toWall(by, px, pz); if (far > toWall(by, x, z) + e * 0.8 || far > 4.2 + Math.max(1, 3.6 * Math.abs(way.y[k] - ground(px, pz)))) break; } way.out[side > 0 ? 1 : 0][k] = e;
      }
    }
    // where a wall kept the ground as it was, the road goes over it rather than under
    const lift = Float64Array.from(t.x, (x, k) => { let m = 0; for (const [i, side] of [[0, -1], [1, 1]]) for (const f of [0.55, 1]) { const o = r.half * f * side; if (!over[k] && way.out[i][k] < r.half * f) m = Math.max(m, ground(x - t.tz[k] * o, t.z[k] + t.tx[k] * o) + 0.03 - way.y[k]); } return Math.min(m, 0.25); });
    const most = lift.map((_, k) => { let m = 0; for (let i = Math.max(0, k - 4); i <= Math.min(t.n - 1, k + 4); i++) m = Math.max(m, lift[i]); return m; }), soft = soften(most, 8 / t.gap); for (let k = 0; k < t.n; k++) way.y[k] += soft[k];
    return way;
  });
  for (const r of laid.roads) { // a road that starts from another leaves it at its height, and has come down to its own ten metres on
    const { way, k: j } = nearWay(laid.roads.filter((o) => o !== r), r.x[0], r.z[0], 1.5); if (!way) continue; const e = Math.floor((way.half + 1) / r.gap); for (let k = 0; k <= e; k++) r.y[k] = way.y[j]; const up = way.y[j] - (r.y[e + 1] + (r.y[e + 1] - r.y[e + 2])); for (let k = e + 1; k < r.n; k++) { const f = Math.max(0, 1 - (k - e) * r.gap / 12); r.y[k] += up * f * f * (3 - 2 * f); }
  }
  for (const w of laid.streams) {
    const bed = soften(Float64Array.from(w.x, (x, k) => { let low = 1e9; for (const o of [-2, 0, 2]) low = Math.min(low, ground(x - w.tz[k] * o, w.z[k] + w.tx[k] * o)); return low - w.deep; }), 8 / w.gap);
    if (w.pool) for (let k = 0; k < w.n; k++) { const d = Math.hypot(w.x[k] - w.pool.x, w.z[k] - w.pool.z); if (d < w.pool.r) bed[k] = Math.min(bed[k], w.pool.y - 0.2); }
    for (const m of laid.bridges) if (m.stream === w) { const y = along(m.road, m.s).y - (m.road.foot ? HEAD.foot : HEAD.road); for (let k = 0; k < w.n; k++) { const d = Math.max(0, Math.abs(k * w.gap - m.at) - 3); bed[k] = Math.min(bed[k], y + rise(d)); } }
    if (w.mouth) for (let k = 0; k < w.n; k++) bed[k] = Math.min(bed[k], w.mouth - 0.3 + rise(w.length - k * w.gap));
    for (let k = 1; k < w.n; k++) bed[k] = Math.min(bed[k], bed[k - 1] - 0.004 * w.gap); w.bed = w.y = soften(bed, 4 / w.gap); for (let k = 1; k < w.n; k++) w.y[k] = Math.min(w.y[k], w.y[k - 1]);
  }
  return laid;
}
/** Metres from (x, z) to the nearest laid line of a list and which it is, looking no further than `far`. */
export function nearWay(list, x, z, far, out = {}) { out.d = far; out.way = null; for (const w of list) for (let k = 0; k < w.n; k++) { const d = Math.hypot(w.x[k] - x, w.z[k] - z); if (d < out.d) { out.d = d; out.way = w; out.k = k; } } return out; }
