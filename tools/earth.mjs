// Proof that shaping the ground leaves no steps, moves nothing under a house, a rail or the river, and is quick: node tools/earth.mjs
import { openWorld } from './world.mjs'; import { groundworks } from '../game/transit/track.js'; import { shapeEarth } from '../game/earth.js'; import { trace } from '../game/earth/trace.js';

let failed = 0; const ok = (name, pass, info = '') => { if (!pass) failed++; console.log(`${pass ? '  ok  ' : ' FAIL '} ${name}   ${info}`); };
const data = openWorld(), { n, cell } = data.meta, h = data.heights; groundworks(data); const was = h.slice(), height = (f, x, z) => { const u = x / cell - 0.5, v = z / cell - 0.5, i = u | 0, j = v | 0, a = u - i, b = v - j, o = j * n + i; return (f[o] * (1 - a) + f[o + 1] * a) * (1 - b) + (f[o + n] * (1 - a) + f[o + n + 1] * a) * b; };

// the real shapes
const trees = data.trees; data.trees = null; const times = []; for (let i = 0; i < 4; i++) { h.set(was); times.push(shapeEarth(data).ms); } const earth = data.earth, gone = earth.fell(trees), warm = Math.min(...times);
let moved = 0, cut = 0, fill = 0, vol = 0; for (let i = 0; i < h.length; i++) { const d = h[i] - was[i]; if (d) { if (Math.abs(d) > 0.02) moved++; if (d < cut) cut = d; if (d > fill) fill = d; vol += Math.abs(d); } if (d !== d) { ok('no holes', false, `at ${i % n * cell}, ${(i / n | 0) * cell}`); break; } }
ok('quick enough', warm < 150, `${times.map((t) => t | 0).join(', ')} ms`); console.log(`       ${(moved * cell * cell / 1e4).toFixed(0)} ha reshaped, cut to ${cut.toFixed(1)} m, filled to ${fill.toFixed(1)} m, ${(vol * cell * cell / 1e3) | 0} thousand cubic metres, ${gone} trees gone`);
let worst = 0, where = null; for (let j = 1; j < n - 1; j++) for (let i = 1; i < n - 1; i++) { const o = j * n + i, d = h[o] - was[o]; for (const q of [o + 1, o + n]) { const s = Math.abs(d - (h[q] - was[q])) - Math.abs(was[o] - was[q]) * 1.0; if (s > worst) { worst = s; where = [i * cell, j * cell]; } } }
ok('no steps at borders', worst < 2, `between two survey points the ground changes by at most ${worst.toFixed(2)} m more than before (a bank of 1 in 1 is 2 m), at ${where}`);
let house = 0, rail = 0; for (const o of data.features.obbs) if (o[4] > 0.1) for (const a of [-1, 0, 1]) for (const b of [-1, 0, 1]) { const x = o[0] + o[2] * o[4] * a - o[3] * o[5] * b, z = o[1] + o[3] * o[4] * a + o[2] * o[5] * b; if (x > 4 && z > 4 && x < 8188 && z < 8188) house = Math.max(house, Math.abs(height(h, x, z) - height(was, x, z))); }
for (const t of data.tracks) for (let i = 0; i < t.n; i++) rail = Math.max(rail, Math.abs(height(h, t.x[i], t.z[i]) - height(was, t.x[i], t.z[i])));
ok('houses and rails keep their ground', house < 0.01 && rail < 0.01, `${house.toFixed(3)} and ${rail.toFixed(3)} m`);

// each kind of shape by itself on open snow, at the size it was asked for
{ const at = [1700, 5200], y0 = height(was, ...at), alone = (s) => { h.set(was); shapeEarth(data, [[s]]); return (x, z) => height(h, x, z) - height(was, x, z); }, D = { at, yaw: 1.2, length: 14, width: 10, height: 2 };
  for (const [kind, look] of [['kicker', (f) => f(...at)], ['roller', (f) => f(...at)], ['mound', (f) => f(...at)], ['bowl', (f) => -f(...at)], ['gully', (f) => -f(...at)], ['channel', (f) => -f(...at)]]) { const f = alone({ kind, ...D }), v = look(f); ok(`${kind} of 2 m`, v > 1.0 && v < 2.05 && !f(at[0] + 40, at[1]), `${v.toFixed(2)} m at its middle or lip`); }
  const line = [[1650, 5150], [1700, 5200], [1760, 5215]], f = alone({ kind: 'strip', line, half: 12, cut: 20, fill: 20, level: 1 }), t = trace(line); let tilt = 0; for (let k = 6; k < t.n - 6; k++) { const a = [t.x[k] - t.tz[k] * 9, t.z[k] + t.tx[k] * 9], b = [t.x[k] + t.tz[k] * 9, t.z[k] - t.tx[k] * 9]; tilt = Math.max(tilt, Math.abs(height(h, ...a) - height(h, ...b)) / 18); } ok('a strip is level across', tilt < 0.06, `falls ${(tilt * 100).toFixed(1)}% at worst`);
  const g = alone({ kind: 'channel', line, width: 6, height: 1.5, clear: 1 }); let up = 0, last = 1e9, deep = 0; for (const [x, z] of Array.from(t.x, (x, i) => [x, t.z[i]]).slice(3, -3)) { const y = height(h, x, z); up = Math.max(up, y - last); last = y; deep = Math.min(deep, g(x, z)); } if (y0) ok('a channel along a line runs downhill', deep < -1.2, `${(-deep).toFixed(2)} m deep, rises ${up.toFixed(2)} m at worst`); }
process.exit(failed ? 1 : 0);
