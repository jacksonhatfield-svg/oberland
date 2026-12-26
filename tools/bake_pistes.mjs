// Turns the mapped ski runs into the pistes of the game: node tools/bake_pistes.mjs, after `python3 tools/bake_overture.py pistes`.
// Loose sections are pointed downhill, joined into runs, led to the lift stations of the game, moved clear of houses and given a width. Writes game/earth/runs.js.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { openWorld } from './world.mjs'; import { groundworks } from '../game/transit/track.js'; import { soften, trace } from '../game/earth/trace.js'; import { liftName } from '../game/transit/site.js'; import { shapeEarth } from '../game/earth.js'; import { strips } from '../game/earth/pistes.js';

const LOW = 1430, EDGE = 90, GRID = 4; // where the snow gives out; margin to the border of the map; metres between samples while working
const GRADE = { novice: 0, easy: 0, intermediate: 1, advanced: 2, expert: 2 }, BASE = [17, 15.5, 13]; // blue, red, black, and the half width each would like to have
const data = openWorld(), { n, cell, size } = data.meta, h = data.heights; groundworks(data);
const H = (x, z) => { const u = Math.min(n - 1.01, Math.max(0, x / cell - 0.5)), v = Math.min(n - 1.01, Math.max(0, z / cell - 0.5)), i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * n + i; return (h[o] * (1 - a) + h[o + 1] * a) * (1 - b) + (h[o + n] * (1 - a) + h[o + n + 1] * a) * b; };
const far = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1]), length = (p) => p.slice(1).reduce((s, q, i) => s + far(q, p[i]), 0), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// --- sections inside the map and above the snow line, pointing downhill
let parts = [];
for (const { c, g, t, n: name, p } of JSON.parse(readFileSync(new URL('../.cache/pistes.json', import.meta.url)))) {
  const grade = GRADE[t['piste:difficulty']]; if (c !== 'downhill' || g !== 'LineString' || grade == null) continue;
  let run = []; const flush = () => { if (run.length > 1 && length(run) > 12) { if (H(...run[0]) < H(...run.at(-1)) - 0.5) run.reverse(); parts.push({ p: run, grade, name: t['piste:name'] || name || '', ref: t['piste:ref'] || '' }); } run = []; };
  for (const q of p) if (Math.min(q[0], q[1]) > EDGE && Math.max(q[0], q[1]) < size - EDGE && H(...q) > LOW) run.push(q); else flush(); flush();
}
const west = (r) => r.p[0][0] < 4200;
for (const r of parts) if (/^\d+$/.test(r.name)) { r.ref = r.name; r.name = ''; } else { const m = /^(\d+) (.+)$/.exec(r.name); if (m) { r.ref = m[1]; r.name = m[2]; } }

// --- join what follows on: first under the same name, then the unnamed pieces of one colour that go straight on
const heading = (p, end) => { const q = end ? p : [...p].reverse(); let i = q.length - 2; while (i > 0 && far(q[i], q.at(-1)) < 25) i--; const a = Math.atan2(q.at(-1)[0] - q[i][0], q.at(-1)[1] - q[i][1]); return end ? a : a + Math.PI; };
for (;;) {
  let best = null, top = 0;
  for (const a of parts) for (const b of parts) {
    if (a === b || far(a.p.at(-1), b.p[0]) > 14) continue; const turn = Math.abs(Math.atan2(Math.sin(heading(a.p, true) - heading(b.p, false)), Math.cos(heading(a.p, true) - heading(b.p, false)))), named = a.name && a.name === b.name;
    if (!named && (a.name && b.name || a.grade !== b.grade)) continue; const score = (named ? 4 : 1) - turn; if (turn < (named ? 2 : 0.9) && score > top) { top = score; best = [a, b]; }
  }
  if (!best) break; const [a, b] = best; a.p = [...a.p, ...b.p.slice(far(a.p.at(-1), b.p[0]) < 1 ? 1 : 0)]; a.name ||= b.name; a.ref ||= b.ref; parts.splice(parts.indexOf(b), 1);
}
parts = parts.filter((r) => length(r.p) > 45 && far(r.p[0], r.p.at(-1)) > 30);

// --- start and end at the lifts
const stations = data.features.aerial.flatMap((a) => (a.site ? a.site.ends.map((e, i) => ({ name: liftName(a), top: i === 1, x: e.back.x + e.dir.x * 3, z: e.back.z + e.dir.z * 3 })) : [])), led = [];
for (const r of parts) for (const end of [false, true]) {
  const q = end ? r.p.at(-1) : r.p[0], s = stations.map((s) => [far(q, [s.x, s.z]), s]).sort((a, b) => a[0] - b[0])[0]; if (!s || s[0] > 95) continue; const [d, { x, z, name }] = s, rise = H(x, z) - H(...q); if (end ? rise > 2 : rise < -2) continue; // skis do not climb to it
  led.push(`${r.name || 'unnamed'} ${end ? 'ends at' : 'starts at'} ${name}`); if (d > 22) { const p = [x + (q[0] - x) / d * 15, z + (q[1] - z) / d * 15]; if (end) r.p.push(p); else r.p.unshift(p); }
}

// --- names and numbers. The sheet of the Mürren side is mapped without its numbers, so those are our own
parts.sort((a, b) => west(b) - west(a) || H(...b.p[0]) - H(...a.p[0])); const used = new Set(parts.map((r) => +r.ref)); let next = 1; for (const r of parts) if (!r.ref && west(r) && length(r.p) > 300) { const same = parts.find((q) => q !== r && r.name && q.name === r.name && q.ref); if (same) r.ref = same.ref; else { while (used.has(next)) next++; used.add(next); r.ref = String(next); } }

// --- what the 0.5 m relief and the photo show, written by tools/trace_network.py for the Mürren side: truer middles, and the width where the edges can be seen
const key = (r) => [...r.p[0], ...r.p.at(-1)].map(Math.round).join(), SEEN = new URL('./pistes_traced.json', import.meta.url);
if (process.argv[2] === 'lines') { writeFileSync(new URL('../.cache/pistes_lines.json', import.meta.url), JSON.stringify(parts.filter(west).map((r) => ({ key: key(r), name: r.name, ref: r.ref, grade: r.grade, p: r.p })))); process.exit(0); }
const seen = new Map(existsSync(SEEN) ? JSON.parse(readFileSync(SEEN)).map((r) => [r.key, r]) : []); let traced = 0; for (const r of parts) { const s = seen.get(key(r)); if (!s) continue; r.p = s.line; r.wide = s.half; r.hand = s.hand; traced++; }

// --- keep clear of houses, stations and rails, and take a width
const solid = data.features.obbs.filter((o) => o[4] > 0.1), { tracks } = data;
const ponds = data.features.water.filter((w) => w.poly && /pond|reservoir/.test(w.c)).map(({ p }) => { const mid = [0, 1].map((k) => p.reduce((a, q) => a + q[k], 0) / p.length); return { p, mid, reach: Math.max(...p.map((q) => far(q, mid))) }; }).filter((w) => w.mid[0] < 4200); // the storage pond by Winteregg lies right beside a piste
const room = (x, z) => { let best = 60, from = null; for (const o of solid) { const dx = x - o[0], dz = z - o[1]; if (dx * dx + dz * dz > 7000) continue; const d = Math.hypot(Math.max(0, Math.abs(dx * o[2] + dz * o[3]) - o[4]), Math.max(0, Math.abs(dz * o[2] - dx * o[3]) - o[5])); if (d < best) { best = d; from = [o[0], o[1]]; } }
  for (const { p, mid, reach } of ponds) { if (Math.hypot(x - mid[0], z - mid[1]) > reach + 60) continue; let inside = false, d = 1e9; for (let i = 0, j = p.length - 1; i < p.length; j = i++) { const [a, b] = p[j], [c, e] = p[i], u = clamp(((x - a) * (c - a) + (z - b) * (e - b)) / ((c - a) ** 2 + (e - b) ** 2 || 1), 0, 1); d = Math.min(d, Math.hypot(x - a - (c - a) * u, z - b - (e - b) * u)); if (e > z !== b > z && x < (a - c) * (z - e) / (b - e) + c) inside = !inside; } d = inside ? 0 : Math.max(0, d - 4); if (d < best) { best = d; from = mid; } }
  return [best, from]; };
const seenHalf = (r, x, z) => { if (!r.wide) return 0; let b = 1e9, k = 0; r.p.forEach((q, j) => { const d = far(q, [x, z]); if (d < b) { b = d; k = j; } }); return r.wide[k]; };
for (const r of parts) {
  let t = trace(r.p, 8, GRID); const X = Array.from(t.x), Z = Array.from(t.z), N = X.length, inEnd = (i) => Math.min(i, N - 1 - i) * t.gap;
  for (let pass = 0; pass < 40; pass++) {
    for (let i = 1; i < N - 1; i++) { const [d, from] = room(X[i], Z[i]); if (d < 12) { const a = X[i + 1] - X[i - 1], b = Z[i + 1] - Z[i - 1], l = Math.hypot(a, b) || 1, side = Math.sign((X[i] - from[0]) * -b + (Z[i] - from[1]) * a) || 1, m = (12 - d) * 0.25; X[i] += (side * -b / l) * m; Z[i] += (side * a / l) * m; } }
    for (let i = 1; i < N - 1; i++) { X[i] += ((X[i - 1] + X[i + 1]) / 2 - X[i]) * 0.5; Z[i] += ((Z[i - 1] + Z[i + 1]) / 2 - Z[i]) * 0.5; }
  }
  t = trace(X.map((x, i) => [x, Z[i]]), 4, GRID); const half = Array.from(t.x, (x, i) => {
    const z = t.z[i], nx = -t.tz[i], nz = t.tx[i], w = 13, across = Math.abs(H(x + nx * w, z + nz * w) - H(x - nx * w, z - nz * w)) / (2 * w), steep = Math.abs(H(x - t.tx[i] * 12, z - t.tz[i] * 12) - H(x + t.tx[i] * 12, z + t.tz[i] * 12)) / 24;
    let v = BASE[r.grade] * (1 + 0.35 * clamp((steep - 0.12) / 0.3, 0, 1)) * (1 + 0.12 * Math.sin(i * t.gap / 90 + r.p.length)); // wide where it falls, and never quite the same
    if (!west(r)) { v = Math.min(v, Math.max(8, 5.2 / Math.max(across, 0.02))); return Math.min(v, Math.max(5, room(x, z)[0] - 3)); } // a road cut into a flank, and between houses
    const w0 = seenHalf(r, x, z); v = w0 ? clamp(w0, 9, 24) : Math.min(v, Math.max(9.5, 8 / Math.max(across, 0.02))); return Math.min(v, Math.max(4, room(x, z)[0] - 3)); // here the ground is moved for it, so even the narrowest is as wide as two machines
  });
  for (let pass = 0; pass < 14; pass++) { const was = half.slice(); for (let i = 0; i < half.length; i++) half[i] = Math.min(was[i] + 0.6, (was[Math.max(0, i - 1)] + was[i] * 2 + was[Math.min(half.length - 1, i + 1)]) / 4); }
if (west(r)) for (let i = 0; i < half.length; i++) { let d = 99; for (let j = 0; j < half.length; j++) if (Math.abs(i - j) * t.gap > 55) { const e = Math.hypot(t.x[i] - t.x[j], t.z[i] - t.z[j]); if (e < d) d = e; } half[i] = Math.min(half[i], Math.max(5.5, d * 0.36)); } // between the legs of a hairpin there is a bank
  if (west(r)) for (let i = 0; i < half.length; i++) half[i] = Math.min(half[i], Math.max(4, room(t.x[i], t.z[i])[0] - 2.5));
  Object.assign(r, { t, half });
}

// --- the height of the middle on the Mürren side, worked out for all runs together: it never climbs, has no lumps, and where two runs meet both are level with each other. Hollows are filled
// and humps cut for it, up to DIG. Runs the opening descent takes (read by hand) keep the ground they have, and the others are led to that
const FREE = [[1333, 4812], [1431, 4856], [1530, 4905], [1640, 4955]]; // the long line from Below Birg crosses here and lives off the shape of the hill
const DIG = 7.5, LEAST = 0.045, MOST = [0.42, 0.52, 0.68], some = parts.filter(west), rails = tracks.flatMap((t) => { const p = []; for (let i = 0; i < t.n; i += 4) p.push([t.x[i], t.z[i]]); return p; }), pads = data.features.aerial.flatMap((a) => (a.site ? a.site.ends.map((e) => [e.back.x + e.dir.x * 4, e.back.z + e.dir.z * 4]) : []));
const ropes = data.features.aerial.filter((a) => a.site && a.c === 'chair_lift').flatMap((a) => a.p.slice(1).flatMap((q, i) => { const p = a.p[i], k = Math.ceil(far(p, q) / 8); return Array.from({ length: k + 1 }, (_, j) => [p[0] + (q[0] - p[0]) * j / k, p[1] + (q[1] - p[1]) * j / k]); }));
const level = (y, w, gap, least, sign) => { // the nearest profile that falls at least so much (sign 1), or at most so much (-1), everywhere
  const at = [], n = y.length; for (let k = 0; k < n; k++) { let v = sign * (y[k] + least * k * gap), q = w[k], c = 1; while (at.length && at.at(-1)[0] < v) { const [a, b, d] = at.pop(); v = (a * b + v * q) / (b + q); q += b; c += d; } at.push([v, q, c]); } let k = 0; for (const [v, , c] of at) for (let i = 0; i < c; i++, k++) y[k] = sign * v - least * k * gap;
};
for (const r of some) {
  const { t, half } = r, N = t.n; r.g = Float64Array.from(t.x, (x, i) => { let s = 0; for (const f of [-0.9, -0.45, 0, 0.45, 0.9]) s += H(x - t.tz[i] * half[i] * f, t.z[i] + t.tx[i] * half[i] * f); return s / 5; }); r.g = soften(r.g, 6 / t.gap); r.y = soften(r.g, 16 / t.gap); r.w = new Float64Array(N).fill(1); r.end = new Float64Array(N);
  const own = r.hand ? Array.from(t.x, (x, i) => { let b = 1e9, k = 0; r.p.forEach((q, j) => { const d = far(q, [x, t.z[i]]); if (d < b) { b = d; k = j; } }); return r.hand[k]; }) : null; r.still = Uint8Array.from(t.x, (x, i) => (own?.[i] ? 1 : 0)); r.kept = own && own.reduce((a, b) => a + b, 0) > 0.55 * N; if (r.kept) r.still.fill(1);
  for (let i = 0; i < N; i++) { const p = [t.x[i], t.z[i]]; if (r.still[i]) r.w[i] = 400; else if (room(...p)[0] < 11 || rails.some((q) => far(q, p) < 13) ) r.w[i] = 25; if (!r.still[i] && pads.some((q) => far(q, p) < 26)) r.w[i] = 120; } r.start = r.y.slice(); r.up = Float64Array.from(t.x, (x, i) => clamp(ropes.reduce((a, q) => (far(q, [x, t.z[i]]) < half[i] + 6 ? Math.min(a, H(...q) + 1.6 - r.g[i]) : a), DIG), -3.5, DIG)); /* under a chairlift the snow must not come up to the seats */ for (let i = 0; i < N; i++) if (FREE.some((q) => far(q, [t.x[i], t.z[i]]) < 60)) { r.w[i] = Math.max(r.w[i], 60); half[i] = Math.min(half[i], 9.5); } for (let i = 0; i < N; i++) { const e = Math.min(i, N - 1 - i) * t.gap; r.end[i] = e < 28 && !r.still[i] ? 30 * (1 - e / 28) : 0; } const drop = r.g[0] - r.g[N - 1]; r.least = Math.min(LEAST, Math.max(0.004, 0.45 * drop / t.length));
}
const ties = []; for (const a of some) for (const b of some) if (a !== b) for (let i = 0; i < a.t.n; i++) { if (a.still[i]) continue; let best = 1e9, k = -1; for (let j = 0; j < b.t.n; j++) { const d = Math.hypot(a.t.x[i] - b.t.x[j], a.t.z[i] - b.t.z[j]); if (d < best) { best = d; k = j; } } const m = clamp(1.6 - 1.6 * best / (a.half[i] + b.half[k]), 0, 1); if (m > 0) { ties.push([a, i, b, k, m]); if (Math.min(k, b.t.n - 1 - k) * b.t.gap > 28) a.end[i] = 0; } }
for (const r of some) for (let i = 0; i < r.t.n; i++) r.w[i] = Math.max(r.w[i], r.end[i]); // a free end runs out into the hill, one on another run is led to that
const beside = []; for (const a of some) for (const b of some) for (let i = 0; i < a.t.n; i++) { if (a.still[i]) continue; let best = 1e9, k = -1; for (let j = 0; j < b.t.n; j++) { if (a === b && Math.abs(i - j) * a.t.gap < 55) continue; const d = Math.hypot(a.t.x[i] - b.t.x[j], a.t.z[i] - b.t.z[j]); if (d < best) { best = d; k = j; } } if (k < 0) continue; const free = best - a.half[i] - b.half[k]; if (free > 30) continue; beside.push([a, i, b, k, clamp((30 - free) / 25, 0, 1)]); if (free > 4) a.w[i] = Math.max(a.w[i], 5); } // neighbours are not cut on one side and filled on the other
const natural = h.slice(); for (let round = 0; ; round++) { // then the hill is shaped as the game does it, and wherever that leaves a bank steeper than 1 in 1 beside a run, the run stays closer to the ground it has
  for (let pass = 0; pass < 500; pass++) {
    for (const { t, y, g, w, still } of some) { const N = t.n, was = y.slice(); for (let i = 0; i < N; i++) if (!still[i]) { const mid = i && i < N - 1 ? (was[i - 1] + was[i + 1]) / 2 : was[i]; y[i] += 0.5 * (mid - was[i]) + 0.012 * w[i] * (g[i] - was[i]); } }
    for (const [a, i, b, j, m] of beside) a.y[i] += 0.2 * m * ((b.y[j] - b.g[j]) - (a.y[i] - a.g[i]));
    for (const [a, i, b, j, m] of ties) a.y[i] += 0.4 * m * (b.y[j] - a.y[i]);
    for (const r of some) if (!r.kept) { level(r.y, r.w, r.t.gap, r.least, 1); level(r.y, r.w, r.t.gap, MOST[r.grade], -1); for (let i = 0; i < r.y.length; i++) r.y[i] = r.still[i] ? r.start[i] : clamp(r.y[i], r.g[i] - DIG, r.g[i] + r.up[i]); }
  }
  for (const r of some) if (!r.kept) r.high = soften(r.y, 11 / r.t.gap);
  h.set(natural); shapeEarth(data, [strips(some.map((r) => ({ grade: r.grade, line: Array.from(r.t.x, (x, i) => [x, r.t.z[i]]), half: Array.from(r.half), y: r.high })))]); const steep = [];
  for (let j = 1; j < n - 1; j++) for (let i = 1; i < 2150; i++) { const o = j * n + i, d = h[o] - natural[o]; if (d) for (const q of [o + 1, o + n]) { const e = Math.abs(d - h[q] + natural[q]) - Math.abs(natural[o] - natural[q]); if (e > 1.8) steep.push([i * cell, j * cell, e]); } }
  console.log(`round ${round}: ${steep.length} steep banks, worst ${steep.reduce((a, q) => Math.max(a, q[2]), 0).toFixed(2)}`); h.set(natural); if (!steep.length || round > 9) break;
  for (const r of some) if (!r.kept) for (let i = 0; i < r.t.n; i++) if (!r.still[i]) { const e = steep.reduce((a, q) => Math.max(a, 1 - (Math.hypot(q[0] - r.t.x[i], q[1] - r.t.z[i]) - r.half[i]) / 24), 0); if (e > 0) { const m = Math.min(1, e); r.w[i] = Math.min(150, r.w[i] * (1 + 4 * m)); r.half[i] = Math.max(Math.min(r.half[i], 7), r.half[i] * (1 - 0.07 * m)); } }
}

// --- as few points as the shape needs: a sample stays when a straight line (or an even change of width) between its neighbours would miss it
const bytes = [], put = (v) => { v = Math.round(v); v = v < 0 ? -v * 2 - 1 : v * 2; while (v > 127) { bytes.push((v & 127) | 128); v >>= 7; } bytes.push(v); }, heads = []; let points = 0, metres = 0, area = 0;
for (const r of parts) {
  const { t, half } = r, keep = [0], miss = (a, b) => { let most = 0, k = 0; for (let i = a + 1; i < b; i++) { const f = (i - a) / (b - a), e = Math.max(Math.hypot(t.x[a] + (t.x[b] - t.x[a]) * f - t.x[i], t.z[a] + (t.z[b] - t.z[a]) * f - t.z[i]) / 1.3, Math.abs(half[a] + (half[b] - half[a]) * f - half[i]) / 1.2, r.high ? Math.abs(r.high[a] + (r.high[b] - r.high[a]) * f - r.high[i]) / 0.3 : 0); if (e > most) { most = e; k = i; } } return [most, k]; };
  const split = (a, b) => { const [e, k] = miss(a, b); if (e > 1) { split(a, k); split(k, b); } else keep.push(b); }; split(0, t.n - 1);
  put(keep.length); let px = 0, pz = 0, pw = 0; for (const i of keep) { const x = Math.round(t.x[i] * 2), z = Math.round(t.z[i] * 2), w = Math.round(half[i] * 2); put(x - px); put(z - pz); put(w - pw); px = x; pz = z; pw = w; } if (r.high) { let py = 0; for (const i of keep) { const y = Math.round(r.high[i] * 5); put(y - py); py = y; } }
  heads.push([r.name, r.ref && +r.ref.replace(/\D/g, '') || 0, r.grade, ...(r.high ? [1] : [])]); points += keep.length; metres += t.length; for (const w of half) area += w * 2 * t.gap;
}
writeFileSync(new URL('../game/earth/runs.js', import.meta.url), `// Written by tools/bake_pistes.mjs from OpenStreetMap via Overture Maps: the middle of every ski run, pointing downhill, with its half width.
// [name, number, colour (0 blue, 1 red, 2 black), 1 where heights follow], then per run a point count, per point x, z and half width as steps of half a metre and, after them, the heights in steps of 20 cm, in zigzag varints.
export const RUNS = ${JSON.stringify(heads).replace(/\],\[/g, '],\n  [').replace('[[', '[\n  [').replace(/\]\]$/, '],\n]')};
export const DATA = '${Buffer.from(bytes).toString('base64')}';
`);
console.log(`${parts.length} runs, ${(metres / 1000).toFixed(1)} km, ${(area / 1e4).toFixed(0)} ha, ${points} points, ${bytes.length} bytes`); console.log(led.join('\n'));
for (const r of parts) console.log(r.ref.padStart(3), ['blue', 'red', 'black'][r.grade].padEnd(5), (r.name || '-').padEnd(26), `${Math.round(r.t.length)} m, ${Math.round(H(r.t.x[0], r.t.z[0]))} to ${Math.round(H(r.t.x.at(-1), r.t.z.at(-1)))}, half ${Math.min(...r.half).toFixed(0)} to ${Math.max(...r.half).toFixed(0)}`, [r.t.x[0], r.t.z[0], r.t.x.at(-1), r.t.z.at(-1)].map(Math.round).join(' '));
