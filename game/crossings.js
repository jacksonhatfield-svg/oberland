// The bridges: where a road or a path meets the Lütschine, and wherever a road of game/ways.js crosses one of its streams, a deck from bank to bank that can be ridden on.
import { Kit, PAINT, STEEL, TIMBER, STONE, SLATS } from './kit.js';
import { along, laid } from './ways.js';

// [x, z, direction of the road in degrees, half the width of the water, half the width of the deck, kind], measured on the 2 m masks of roads and river
const STONE_ARCH = 0, CONCRETE = 1, BEAM = 2, FOOT = 3, COVERED = 4, LIST = [
  [4281, 7977, 42, 6, 1.9, BEAM], [4129, 7471, 114, 3.5, 2.2, STONE_ARCH], [4051, 7399, 126, 5.5, 2.3, CONCRETE], [3881, 6828, 177, 6.5, 1.8, BEAM], [3935, 6139, 15, 6.5, 0.95, FOOT], [4254, 5431, 39, 5.5, 2.2, CONCRETE],
  [4455, 4717, 15, 5, 2.1, CONCRETE], [4821, 3916, 18, 4, 0.95, FOOT], [4842, 3070, 171, 5, 0.9, FOOT], [4809, 2935, 159, 5, 0.95, FOOT], [4675, 2472.4, 159, 7, 1.25, COVERED], [4572, 2169, 0, 5.5, 0.9, FOOT],
  [4530, 1933, 24, 6, 3.7, STONE_ARCH], [4540, 1485, 0, 6.5, 0.9, FOOT], [4582, 1357, 12, 7, 2.1, CONCRETE], [4489, 1241, 144, 5.5, 2, BEAM], [4386, 848, 96, 9.5, 1.8, BEAM], [4271, 531, 159, 5.5, 2.6, CONCRETE],
];
const PAD = 2.6; // as in collision.js: the widest query that need not look in neighbouring cells
const HOUSE = 1650; // the survey counts the covered bridge among the houses
const RAMP = 2.4, LIFT = 0.13; // metres of slope from the deck down to the ground, and how far the deck stands above its ends

/** Takes that house out of the building data; its entry stays as a speck underground, because the others are known by number. */
export function clearBridge(data) {
  const { buildings: B, features: { obbs } } = data, o = obbs[HOUSE], [x, z, c, s, w, d] = o, keep = [];
  for (let i = 0; i < B.count; i += 3) { let inside = true; for (let k = i; k < i + 3 && inside; k++) { const dx = B.position[k * 3] - x, dz = B.position[k * 3 + 2] - z; inside = Math.abs(dx * c + dz * s) < w + 1 && Math.abs(dz * c - dx * s) < d + 1; } if (!inside) keep.push(i); }
  const pick = (a, per) => { const b = new a.constructor(keep.length * 3 * per); keep.forEach((i, k) => b.set(a.subarray(i * per, (i + 3) * per), k * 3 * per)); return b; };
  data.buildings = { ...B, count: keep.length * 3, position: pick(B.position, 3), normal: pick(B.normal, 3), info: pick(B.info, 4) }; obbs[HOUSE] = [x, z, 1, 0, 0.01, 0.01, -90, -90, 1];
}

/** Where the deck starts and ends: the shoulder of either bank, cut down if one side stands much higher than the other. */
function span(T, x, z, c, s, half) {
  const h = (t) => T.height(x + c * t, z + s * t), top = [-1, 1].map((d) => { let m = -1e9; for (let e = 0; e <= 9; e += 0.5) m = Math.max(m, h(d * (half + e))); return m; }), high = [Math.min(top[0], top[1] + 1.6), Math.min(top[1], top[0] + 1.6)];
  return [-1, 1].map((d, i) => { let e = 0.5; while (e < 9 && h(d * (half + e)) < high[i] - 0.12) e += 0.25; return [d * (half + e), h(d * (half + e)) + LIFT]; });
}

/** Bridges that follow from the lines of game/ways.js, as entries like those of LIST with the two ends of the deck added: they lie at the height of the road. */
function overStreams() {
  return laid.bridges.map((m) => {
    const { road, stream } = m, t = (stream.wide / 2 + (road.foot ? 0.9 : 1.2)) / m.sin, walks = (road.walks || []).filter((w) => m.s > w.from - 2 && m.s < w.to + 2), y = [-t, t].map((d) => along(road, m.s + d).y + (road.foot ? 0.1 : 0)), wide = road.half + Math.max(0.1, ...walks.map((w) => w.wide + 0.1));
    return [m.x, m.z, Math.atan2(m.tz, m.tx) * 180 / Math.PI, t, wide, road.foot ? FOOT : STONE_ARCH, [[-t, y[0]], [t, y[1]]], !road.foot];
  });
}

/** { parts for one batch, solids for the collision grids, plots to keep free of grass }. */
export function crossings(T) {
  const parts = [], floors = [], walls = [], plots = [];
  for (const [x, z, deg, half, w, kind, own, level] of [...LIST, ...overStreams()]) {
    const a = deg * Math.PI / 180, c = Math.cos(a), s = Math.sin(a), [[t0, y0], [t1, y1]] = own || span(T, x, z, c, s, half), L = t1 - t0, k = new Kit(), y = (t) => y0 + (y1 - y0) * (t - t0) / L, P = (t, r, u = 0) => [x + c * t - s * r, y(t) + u, z + s * t + c * r];
    const face = (pts, nx, ny, nz) => { const [p, q, r] = pts, ux = q[0] - p[0], uy = q[1] - p[1], uz = q[2] - p[2], vx = r[0] - p[0], vy = r[1] - p[1], vz = r[2] - p[2]; k.quad(...((uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz < 0 ? pts.reverse() : pts)); };
    const slab = (r0, r1, lo, hi, a0 = t0, a1 = t1) => { face([P(a0, r0, hi), P(a1, r0, hi), P(a1, r1, hi), P(a0, r1, hi)], 0, 1, 0); face([P(a0, r0, lo), P(a1, r0, lo), P(a1, r1, lo), P(a0, r1, lo)], 0, -1, 0); for (const [r, d] of [[r0, -1], [r1, 1]]) face([P(a0, r, lo), P(a1, r, lo), P(a1, r, hi), P(a0, r, hi)], -s * d, 0, c * d); for (const [t, d] of [[a0, -1], [a1, 1]]) face([P(t, r0, lo), P(t, r1, lo), P(t, r1, hi), P(t, r0, hi)], c * d, 0, s * d); };
    const posts = (step, fn) => { const n = Math.max(2, Math.round((L - 0.5) / step)); for (let i = 0; i <= n; i++) fn(t0 + 0.25 + (L - 0.5) * i / n, i, n); };
    const road = [PAINT, 0x46443f, { rough: 1, snow: false }], concrete = [STONE, 0xa09c93, { rough: 0.9 }], wood = [TIMBER, 0x5f574c, { rough: 0.95 }];
    // the banks are held by a wall on either side, set well into the ground, and the road comes down to the meadow behind it
    const ends = level ? [[t0 - 5, t0], [t1, t1 + 5]].map(([a, b]) => [P(a, -w), P(b, -w), P(b, w), P(a, w)]) /* the road itself runs on */ : [[t0, -1], [t1, 1]].map(([t, d]) => { const o = t + d * RAMP, g = (r) => { const p = P(o, r); return [p[0], T.height(p[0], p[2]) - 0.04, p[2]]; }, ramp = [P(t, -w), P(t, w), g(w), g(-w)]; k.mat(...(kind >= FOOT ? [PAINT, 0x6d655a, { rough: 1, snow: false }] : road)); face(ramp.slice(), 0, 1, 0); for (const r of [-w, w]) { const e = g(r), q = P(t, r); k.mat(...(own ? [PAINT, 0x6d655a, { rough: 1, snow: false }] : concrete)); face([q, e, [e[0], e[1] - 1, e[2]], [q[0], q[1] - 1, q[2]]], r * -s, 0, r * c); } return ramp; });
    k.mat(...concrete); const arch = kind === STONE_ARCH; if (arch) k.mat(STONE, 0x8d8575, { rough: 0.95 });
    for (const [t, d] of [[t0, 1], [t1, -1]]) { const back = level ? -1.6 * d : 0; slab(-w - (level ? 0.28 : 0.15), w + (level ? 0.28 : 0.15), -3.6, level ? -0.05 : -0.25, Math.min(t + back, t + d * 0.7), Math.max(t + back, t + d * 0.7)); }
    if (arch) { // a flat stone vault with solid parapets
      const n = 12, u = (i) => { const q = i / n * 2 - 1; return -0.55 - 1.75 * (1 - Math.sqrt(1 - q * q * 0.96)); }, at = (i) => t0 + 0.6 + (L - 1.2) * i / n;
      for (let i = 0; i < n; i++) { for (const d of [-1, 1]) face([P(at(i), d * (w + 0.3), u(i)), P(at(i + 1), d * (w + 0.3), u(i + 1)), P(at(i + 1), d * (w + 0.3)), P(at(i), d * (w + 0.3))], -s * d, 0, c * d); face([P(at(i), -w - 0.3, u(i)), P(at(i + 1), -w - 0.3, u(i + 1)), P(at(i + 1), w + 0.3, u(i + 1)), P(at(i), w + 0.3, u(i))], 0, -1, 0); }
      if (level) for (let i = 0; i < n; i++) for (const d of [-1, 1]) { // a ring of cut stones round the arch, the one at the crown a little prouder
        const e = d * (w + (i === n / 2 - 1 || i === n / 2 ? 0.4 : 0.35)), a = at(i) + 0.012, b = at(i + 1) - 0.012, up = i === n / 2 - 1 || i === n / 2 ? 0.46 : 0.38; k.mat(STONE, [0xa39b8a, 0x948b7a, 0xada594][i * 7 % 3], { rough: 0.95 });
        face([P(a, e, u(i)), P(b, e, u(i + 1)), P(b, e, u(i + 1) + up), P(a, e, u(i) + up)], -s * d, 0, c * d); face([P(a, e, u(i)), P(b, e, u(i + 1)), P(b, d * w, u(i + 1)), P(a, d * w, u(i))], 0, -1, 0); face([P(a, e, u(i) + up), P(b, e, u(i + 1) + up), P(b, d * (w + 0.29), u(i + 1) + up), P(a, d * (w + 0.29), u(i) + up)], 0, 1, 0); }
      for (const d of [-1, 1]) { k.mat(STONE, 0x8d8575, { rough: 0.95 }); const r = [d * w, d * (w + 0.3)].sort((p, q) => p - q); slab(r[0], r[1], -0.05, 0.82, t0 - 1, t1 + 1); k.mat(...concrete); slab(r[0] - 0.05, r[1] + 0.05, 0.82, 0.95, t0 - 1.05, t1 + 1.05); }
      k.mat(...road); slab(-w, w, -0.3, level ? -0.05 : 0);
    } else if (kind >= FOOT) { // two spruce logs, planks across, and a hand rail on both sides
      k.mat(...wood); for (const d of [-0.6, 0.6]) k.beam(P(t0 - 0.3, d * w, -0.24), P(t1 + 0.3, d * w, -0.24), 0.26, 0.34);
      const n = Math.round(L / 0.24); for (let i = 0; i < n; i++) { const t = t0 + L * i / n; k.mat(TIMBER, [0x6f675b, 0x625a4e, 0x7a7265][i * 7 % 3], { rough: 0.95 }); slab(-w - 0.06, w + 0.06, -0.07, (i * 5 % 3) * 0.006 - 0.006, t, t + L / n - 0.022); }
      k.mat(...wood); if (kind === COVERED) { // a roof of shingles on a timber frame, open at the sides above the hand rail
        const H = 2.5, R = 1.05, O = w + 0.75, E = 0.5, eave = H - R * (O - w) / w; for (const d of [-1, 1]) { posts(3.4, (t) => { k.beam(P(t, d * w, -0.3), P(t, d * w, H), 0.17); k.beam(P(t, d * w, H - 0.75), P(t, d * (w - 0.6), H - 0.08), 0.1); if (t < t1 - 1) k.beam(P(t, d * w, H - 0.7), P(t + 0.65, d * w, H - 0.1), 0.1); }); k.beam(P(t0 - E, d * w, H), P(t1 + E, d * w, H), 0.18, 0.2); }
        posts(3.4, (t) => { k.beam(P(t, -w, H), P(t, w, H), 0.15, 0.18); k.beam(P(t, 0, H), P(t, 0, H + R), 0.13); });
        for (const d of [-1, 1]) for (const [lift, up] of [[0.1, 1], [0, -1]]) { k.mat(...(up > 0 ? [SLATS, 0x5c564f, { rough: 0.95 }] : wood)); face([P(t0 - E, 0, H + R + 0.1 + lift), P(t1 + E, 0, H + R + 0.1 + lift), P(t1 + E, d * O, eave + 0.1 + lift), P(t0 - E, d * O, eave + 0.1 + lift)], -s * d * R * up, w * up, c * d * R * up); }
        k.mat(...wood); for (const t of [t0 - E, t1 + E]) for (const d of [-1, 1]) k.beam(P(t, 0, H + R + 0.12), P(t, d * O, eave + 0.12), 0.07, 0.24); for (const d of [-1, 1]) k.beam(P(t0 - E, d * O, eave + 0.13), P(t1 + E, d * O, eave + 0.13), 0.06, 0.2);
      }
      for (const d of [-1, 1]) { posts(1.7, (t) => { k.beam(P(t, d * w, -0.3), P(t, d * w, 1.06), 0.1); k.beam(P(t, d * (w + 0.42), -0.2), P(t, d * (w + 0.02), 0.52), 0.07); k.beam(P(t, d * (w - 0.1), -0.13), P(t, d * (w + 0.46), -0.13), 0.09); }); k.beam(P(t0, d * w, 1.1), P(t1, d * w, 1.1), 0.13, 0.07); k.beam(P(t0, d * (w - 0.03), 0.62), P(t1, d * (w - 0.03), 0.62), 0.04, 0.12); }
    } else {
      if (kind === BEAM) { k.mat(STEEL, 0x4a3a31, { rough: 0.75 }); for (const d of [-0.72, 0.72]) { slab(d * w - 0.13, d * w + 0.13, -0.9, -0.84); slab(d * w - 0.02, d * w + 0.02, -0.84, -0.2); } k.mat(...wood); slab(-w, w, -0.2, 0); } // rusty girders under a timber deck, or a slab of concrete under tarmac
      else { k.mat(...concrete); slab(-w - 0.2, w + 0.2, -0.62, -0.02); k.mat(...road); face([P(t0, -w), P(t1, -w), P(t1, w), P(t0, w)], 0, 1, 0); }
      for (const d of [-1, 1]) {
        const e = d * (w + 0.06); if (kind === CONCRETE) { k.mat(...concrete); slab(Math.min(e - d * 0.16, e + d * 0.16), Math.max(e - d * 0.16, e + d * 0.16), -0.1, 0.16); } else { k.mat(...wood); slab(Math.min(e - d * 0.2, e), Math.max(e - d * 0.2, e), 0, 0.16); }
        k.mat(STEEL, 0x59615c, { rough: 0.6 }); posts(1.9, (t) => k.beam(P(t, e, -0.05), P(t, e, 1.06), 0.09, 0.07)); k.beam(P(t0, e, 1.08), P(t1, e, 1.08), 0.09, 0.07); for (const u of [0.42, 0.75]) k.beam(P(t0 + 0.2, e, u), P(t1 - 0.2, e, u), 0.045);
      }
    }
    parts.push({ geo: k.build(), range: 700 }); floors.push([P(t0, -w), P(t1, -w), P(t1, w), P(t0, w)], ...ends);
    for (const d of [-1, 1]) { const p = P(t0, d * (w + 0.05)), q = P(t1, d * (w + 0.05)); walls.push([p[0], p[2], q[0], q[2], Math.min(p[1], q[1]) - 0.2, Math.max(p[1], q[1]) + 0.95]); }
    const m = (t0 + t1) / 2; plots.push([x + c * m, z + s * m, c, s, L / 2 + RAMP - 0.4, w + 0.3]);
  }
  return { parts, floors, walls, plots };
}

/** Puts decks and railings into the same grids as roofs and house walls. */
export function addCrossings(collision, { floors, walls }) {
  const W = [], R = []; for (const w of walls) W.push(...w);
  for (const [a, ...rest] of floors) for (let i = 0; i < 2; i++) { const b = rest[i], c = rest[i + 1], d = (b[0] - a[0]) * (c[2] - a[2]) - (c[0] - a[0]) * (b[2] - a[2]), A = ((b[1] - a[1]) * (c[2] - a[2]) - (c[1] - a[1]) * (b[2] - a[2])) / d, B = ((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / d; R.push(a[0], a[2], b[0], b[2], c[0], c[2], A, B, a[1] - A * a[0] - B * a[2], 0); }
  const Grid = collision.walls.constructor, { size } = collision, { cell } = collision.walls, join = (a, b) => { const o = new Float32Array(a.length + b.length); o.set(a); o.set(b, a.length); return o; }, w = (collision.wall = join(collision.wall, W)), r = (collision.roofTri = join(collision.roofTri, R)), lo = Math.min, hi = Math.max;
  collision.walls = new Grid(size, cell, w.length / 6, (i, q) => { const o = i * 6; q[0] = lo(w[o], w[o + 2]) - PAD; q[1] = lo(w[o + 1], w[o + 3]) - PAD; q[2] = hi(w[o], w[o + 2]) + PAD; q[3] = hi(w[o + 1], w[o + 3]) + PAD; });
  collision.roofs = new Grid(size, cell, r.length / 10, (i, q) => { const o = i * 10; q[0] = lo(r[o], r[o + 2], r[o + 4]); q[1] = lo(r[o + 1], r[o + 3], r[o + 5]); q[2] = hi(r[o], r[o + 2], r[o + 4]); q[3] = hi(r[o + 1], r[o + 3], r[o + 5]); });
}
