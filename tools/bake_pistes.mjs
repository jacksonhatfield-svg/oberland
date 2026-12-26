// Turns the mapped ski runs into the pistes of the game: node tools/bake_pistes.mjs, after `python3 tools/bake_overture.py pistes`.
// Loose sections are pointed downhill, joined into runs, led to the lift stations of the game, moved clear of houses and given a width. Writes game/earth/runs.js.
import { readFileSync, writeFileSync } from 'node:fs';
import { openWorld } from './world.mjs'; import { groundworks } from '../game/transit/track.js'; import { trace } from '../game/earth/trace.js'; import { liftName } from '../game/transit/site.js';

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

// --- keep clear of houses, stations and rails, and take a width
const solid = data.features.obbs.filter((o) => o[4] > 0.1), { tracks } = data;
const room = (x, z) => { let best = 60, from = null; for (const o of solid) { const dx = x - o[0], dz = z - o[1]; if (dx * dx + dz * dz > 7000) continue; const d = Math.hypot(Math.max(0, Math.abs(dx * o[2] + dz * o[3]) - o[4]), Math.max(0, Math.abs(dz * o[2] - dx * o[3]) - o[5])); if (d < best) { best = d; from = [o[0], o[1]]; } } return [best, from]; };
for (const r of parts) {
  let t = trace(r.p, 8, GRID); const X = Array.from(t.x), Z = Array.from(t.z), N = X.length, inEnd = (i) => Math.min(i, N - 1 - i) * t.gap;
  for (let pass = 0; pass < 40; pass++) {
    for (let i = 1; i < N - 1; i++) { const [d, from] = room(X[i], Z[i]); if (d < 12) { const a = X[i + 1] - X[i - 1], b = Z[i + 1] - Z[i - 1], l = Math.hypot(a, b) || 1, side = Math.sign((X[i] - from[0]) * -b + (Z[i] - from[1]) * a) || 1, m = (12 - d) * 0.25; X[i] += (side * -b / l) * m; Z[i] += (side * a / l) * m; } }
    for (let i = 1; i < N - 1; i++) { X[i] += ((X[i - 1] + X[i + 1]) / 2 - X[i]) * 0.5; Z[i] += ((Z[i - 1] + Z[i + 1]) / 2 - Z[i]) * 0.5; }
  }
  t = trace(X.map((x, i) => [x, Z[i]]), 4, GRID); const half = Array.from(t.x, (x, i) => {
    const z = t.z[i], nx = -t.tz[i], nz = t.tx[i], w = 13, across = Math.abs(H(x + nx * w, z + nz * w) - H(x - nx * w, z - nz * w)) / (2 * w), steep = Math.abs(H(x - t.tx[i] * 12, z - t.tz[i] * 12) - H(x + t.tx[i] * 12, z + t.tz[i] * 12)) / 24;
    let v = BASE[r.grade] * (1 + 0.35 * clamp((steep - 0.12) / 0.3, 0, 1)) * (1 + 0.12 * Math.sin(i * t.gap / 90 + r.p.length)); // wide where it falls, and never quite the same
    v = Math.min(v, Math.max(8, 5.2 / Math.max(across, 0.02))); return Math.min(v, Math.max(5, room(x, z)[0] - 3)); // a road cut into a flank, and between houses
  });
  for (let pass = 0; pass < 14; pass++) { const was = half.slice(); for (let i = 0; i < half.length; i++) half[i] = Math.min(was[i] + 0.6, (was[Math.max(0, i - 1)] + was[i] * 2 + was[Math.min(half.length - 1, i + 1)]) / 4); }
  Object.assign(r, { t, half });
}

// --- names and numbers. The sheet of the Mürren side is mapped without its numbers, so those are our own
parts.sort((a, b) => west(b) - west(a) || H(...b.p[0]) - H(...a.p[0])); const used = new Set(parts.map((r) => +r.ref)); let next = 1; for (const r of parts) if (!r.ref && west(r) && length(r.p) > 300) { const same = parts.find((q) => q !== r && r.name && q.name === r.name && q.ref); if (same) r.ref = same.ref; else { while (used.has(next)) next++; used.add(next); r.ref = String(next); } }

// --- as few points as the shape needs: a sample stays when a straight line (or an even change of width) between its neighbours would miss it
const bytes = [], put = (v) => { v = Math.round(v); v = v < 0 ? -v * 2 - 1 : v * 2; while (v > 127) { bytes.push((v & 127) | 128); v >>= 7; } bytes.push(v); }, heads = []; let points = 0, metres = 0, area = 0;
for (const r of parts) {
  const { t, half } = r, keep = [0], miss = (a, b) => { let most = 0, k = 0; for (let i = a + 1; i < b; i++) { const f = (i - a) / (b - a), e = Math.max(Math.hypot(t.x[a] + (t.x[b] - t.x[a]) * f - t.x[i], t.z[a] + (t.z[b] - t.z[a]) * f - t.z[i]) / 1.3, Math.abs(half[a] + (half[b] - half[a]) * f - half[i]) / 1.2); if (e > most) { most = e; k = i; } } return [most, k]; };
  const split = (a, b) => { const [e, k] = miss(a, b); if (e > 1) { split(a, k); split(k, b); } else keep.push(b); }; split(0, t.n - 1);
  put(keep.length); let px = 0, pz = 0, pw = 0; for (const i of keep) { const x = Math.round(t.x[i] * 2), z = Math.round(t.z[i] * 2), w = Math.round(half[i] * 2); put(x - px); put(z - pz); put(w - pw); px = x; pz = z; pw = w; }
  heads.push([r.name, r.ref && +r.ref.replace(/\D/g, '') || 0, r.grade]); points += keep.length; metres += t.length; for (const w of half) area += w * 2 * t.gap;
}
writeFileSync(new URL('../game/earth/runs.js', import.meta.url), `// Written by tools/bake_pistes.mjs from OpenStreetMap via Overture Maps: the middle of every ski run, pointing downhill, with its half width.
// [name, number, colour (0 blue, 1 red, 2 black)], then per run a point count and per point x, z and half width as steps of half a metre, in zigzag varints.
export const RUNS = ${JSON.stringify(heads).replace(/\],\[/g, '],\n  [').replace('[[', '[\n  [').replace(/\]\]$/, '],\n]')};
export const DATA = '${Buffer.from(bytes).toString('base64')}';
`);
console.log(`${parts.length} runs, ${(metres / 1000).toFixed(1)} km, ${(area / 1e4).toFixed(0)} ha, ${points} points, ${bytes.length} bytes`); console.log(led.join('\n'));
for (const r of parts) console.log(r.ref.padStart(3), ['blue', 'red', 'black'][r.grade].padEnd(5), (r.name || '-').padEnd(26), `${Math.round(r.t.length)} m, ${Math.round(H(r.t.x[0], r.t.z[0]))} to ${Math.round(H(r.t.x.at(-1), r.t.z.at(-1)))}, half ${Math.min(...r.half).toFixed(0)} to ${Math.max(...r.half).toFixed(0)}`, [r.t.x[0], r.t.z[0], r.t.x.at(-1), r.t.z.at(-1)].map(Math.round).join(' '));
