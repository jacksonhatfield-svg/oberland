// Builds public/life: people, animals and flyers with their motion, one colour sheet, and where everyone goes.
// Bodies and motion capture come from Microsoft Rocketbox (MIT, https://github.com/microsoft/Microsoft-Rocketbox): put these files side by side in one folder:
//   Male_Adult_10, Male_Adult_05, Female_Adult_04, Fire_Male_01 and the animals Cow_Brown_01, Goat_Brown_01, Sheep_White_01, Dog_GermanShepard_01 (.fbx and *_color.tga), and
//   m_/f_ idle_neutral_01, m_/f_ walk_neutral, m_sit_chair_idle_neutral_01, m_drink_drinking, m_gestic_talk_relaxed_01, m_gestic_talk_neutral_01 (.max.fbx).
// meshoptimizer is needed only here: npm install --no-save meshoptimizer, or point MESHOPT at a folder that has it. Then: node tools/build_life.mjs <folder>
import { gzipSync } from 'zlib';
import { mkdirSync, writeFileSync } from 'fs';
import { root, V } from './build_life/source.mjs';
import { people, PART, SLOT, RIDER } from './build_life/people.mjs';
import { clips, frames, still, rig } from './build_life/clips.mjs';
import { beasts, birds, paraglider, wingsuit } from './build_life/animals.mjs';
import { Table, WIDTH, BELLOWS } from './build_life/rig.mjs';
import { W, H, sheets } from './build_life/atlas.mjs';
import { streets, run, patch, open, ledges, clear, height, lip, flight } from './build_life/routes.mjs';

const table = new Table(); clips(table); const meshes = await people(frames), animals = await beasts(table), wings = birds(table);
const pose = new Table().add('pilot', rig, [still.pilot], 1, false).add('wing', rig, [still.wing], 1, false);
const body = meshes.flyer; delete meshes.flyer; Object.assign(meshes, animals.out, wings.out, { paraglider: paraglider(body.clone(), rig, pose.rows[0]), wingsuit: wingsuit(body.clone(), rig, still.wing, pose.rows[1]) });
const rigs = { ...animals.rigs, ...wings.rigs };

// ---- meshes: whole numbers in separate streams, which pack well
const parts = [], put = (a) => { parts.push(Buffer.from(a.buffer, a.byteOffset, a.byteLength)); if (a.byteLength & 3) parts.push(Buffer.alloc(4 - (a.byteLength & 3))); }, byte = (x) => Math.max(0, Math.min(255, Math.round(x))), half = 2000;
const HEAD = new Set(['Head', 'Neck2']), used = (m) => { const seen = new Map(), v = []; const t = m.t.map((f) => f.map((i) => { if (!seen.has(i)) { seen.set(i, v.length); v.push(m.v[i]); } return seen.get(i); })); return { v, t }; };
const head = { meshes: [], clips: table.clips, stride: table.stride, rows: table.rows.length, part: PART, slot: SLOT, hand: rig.names.indexOf('RightHand'), grip: [...frames.grip.p.toArray(), ...frames.grip.q.toArray()].map((x) => +x.toFixed(4)) }; // hand and grip: where a glass is held
for (const [name, mesh] of Object.entries(meshes)) {
  const { v, t } = used(mesh), r = rigs[name] || rig, n = v.length, pos = new Int16Array(n * 4), nrm = new Int8Array(n * 4), uv = new Uint16Array(n * 2), paint = new Uint8Array(n * 4), bone = new Uint8Array(n * 4), weight = new Uint8Array(n * 4); let radius = 0;
  v.forEach((q, i) => {
    const o = i * 4, w = Object.entries(q.w).filter((e) => e[1] > 0.02).sort((a, b) => b[1] - a[1]).slice(0, 3), s = w.reduce((a, e) => a + e[1], 0); radius = Math.max(radius, q.p.length());
    q.p.toArray().forEach((x, k) => { pos[o + k] = Math.round(x * half); nrm[o + k] = Math.round(q.n.getComponent(k) * 127); }); uv[i * 2] = Math.round(q.uv[0] * 65535); uv[i * 2 + 1] = Math.round(q.uv[1] * 65535);
    (q.paint || [1, 1, 1]).forEach((x, k) => { paint[o + k] = byte(Math.sqrt(Math.max(0, x) / 2) * 255); }); paint[o + 3] = q.slot || 0; bone[o + 3] = q.part || 0;
    let left = 255; w.forEach(([b, x], k) => { const g = k === w.length - 1 ? left : byte(x / s * 255); left -= g; const at = b === 'Bellows' ? BELLOWS : r.names.indexOf(b); if (at < 0 && b !== 'Root') throw new Error(`${name}: no bone ${b}`); bone[o + k] = at < 0 ? WIDTH - 1 : at; weight[o + k] = g; });
    weight[o + 3] = byte(w.reduce((a, [b, x]) => a + (HEAD.has(b) ? x / s : 0), 0) * 255);
  });
  head.meshes.push({ name, v: n, t: t.length, radius: +radius.toFixed(2), head: (r.rest.Head || new V()).toArray().map((x) => +x.toFixed(3)) });
  put(new Uint16Array(t.flat())); for (const a of [pos, nrm, uv, paint, bone, weight]) put(a);
}
// ---- motion: each value as the change from the row above, low bytes and high bytes apart
{ const n = table.rows.length * WIDTH * 7, q = new Int16Array(n); table.rows.forEach((row, y) => row.forEach((b, x) => { const o = (y * WIDTH + x) * 7; [b.q.x, b.q.y, b.q.z, b.q.w].forEach((k, i) => { q[o + i] = Math.round(k * 32767); }); [b.t.x, b.t.y, b.t.z].forEach((k, i) => { q[o + 4 + i] = Math.round(k * 8000); }); }));
  const out = new Uint8Array(n * 2), R = WIDTH * 7; for (let c = 0, k = 0; c < R; c++) for (let y = 0; y < table.rows.length; y++, k++) { const d = (q[y * R + c] - (y ? q[(y - 1) * R + c] : 0)) & 0xffff, z = ((d << 1) ^ (d & 0x8000 ? 0xffff : 0)) & 0xffff; out[k] = z & 255; out[n + k] = z >> 8; } put(out); }

// ---- places
const dm = (l) => l.map(([x, z]) => [+x.toFixed(1), +z.toFixed(1)]);
head.streets = [['murren', 3299, 5720], ['wengen', 5491, 680], ['lauterbrunnen', 4430, 2020]].map(([name, x, z]) => ({ name, x, z, ways: streets(x, z) }));
const RUNS = [[[1730, 5953], [3147, 6059]], [[700, 5470], [2112, 4686]], [[655, 5452], [3149, 6050]], [[1176, 4459], [2112, 4686]], [[1172, 4464], [1475, 4892]], [[572, 5474], [1062, 4658]], [[2928, 4473], [3531, 3280]], [[2883, 5212], [3040, 4985]], [[2925, 4499], [3049, 4976]], [[7457, 2683], [7684, 4225]], [[6243, 1951], [5666, 1857]], [[7583, 2224], [8100, 2620]], [[7329, 522], [8004, 40]], [[2883, 5212], [3180, 5600]]];
head.runs = RUNS.map(([a, b]) => run(a, b)); if (head.runs.some((r) => !r)) throw new Error('a run has no way down'); head.runs = head.runs.map(({ p, w }) => ({ p, w }));
const meadow = (x, z, r, lo, hi) => { let best = null; for (let Z = z - r; Z <= z + r; Z += 25) for (let X = x - r; X <= x + r; X += 25) { const y = height(X, Z); if (y < lo || y > hi) continue; const o = open(X, Z, 38); if (!best || o > best[2]) best = [X, Z, o]; } return best; };
head.cows = [[4560, 3300], [4700, 4300], [4250, 6900], [5650, 1050], [3390, 7350], [4500, 1500], [3420, 5480]].map(([x, z]) => { const m = meadow(x, z, 260, 760, 1660); return { x: m[0], z: m[1], open: +m[2].toFixed(2), at: dm(patch(m[0], m[1], 42, { count: 8, gap: 6.5 })) }; });
head.sheep = [[4620, 5300], [3450, 7050], [5900, 700]].map(([x, z]) => { const m = meadow(x, z, 260, 760, 1620); return { x: m[0], z: m[1], open: +m[2].toFixed(2), at: dm(patch(m[0], m[1], 24, { count: 8, gap: 3 })) }; });
head.ibex = [[3600, 5250, 300, 1450, 1750], [1000, 5300, 420, 2350, 2750], [2300, 6500, 500, 1900, 2500], [5250, 3300, 500, 1300, 2000]].map(([x, z, r, lo, hi]) => dm(ledges(x, z, r, lo, hi, 5))).filter((l) => l.length > 1).map((at) => ({ x: at[0][0], z: at[0][1], at }));
head.air = []; for (let z = 900; z < 7600; z += 150) for (let x = 3300; x < 6000; x += 100) for (const y of [1650, 2100, 2550]) { const r = 150; if (clear(x, z, r + 60, y, y + 320) && !head.air.some((a) => Math.hypot(a[0] - x, a[1] - z) < 900)) head.air.push([x, z, r, y]); }

head.flights = [[3545, 5784, -1], [3670, 5182, -1], [3670, 5182, 1], [3930, 2628, 1]].map((a) => flight(...a)).filter((f) => f.near > 150 && f.rock > 20).map((f) => f.p);
head.choughs = [[3545, 5784], [3670, 5182], [3930, 2628]].map(([x, z]) => { const X = lip(x, z); return { x: X + 45, y: Math.round(height(X, z)) + 12, z, at: dm(patch(X - 16, z, 30, { steep: 0.55, count: 7, gap: 1.6 })) }; }).concat([[690, 5470], [5480, 640]].map(([x, z]) => ({ x, y: Math.round(height(x, z)) + 26, z, at: dm(patch(x, z, 40, { steep: 0.4, count: 7, gap: 1.6 })) })));

const json = Buffer.from(JSON.stringify(head)), pad = Buffer.alloc((4 - (json.length & 3)) & 3, 32), size = Buffer.alloc(4); size.writeUInt32LE(json.length + pad.length); const bin = gzipSync(Buffer.concat([size, json, pad, ...parts]), { level: 9 }), [colour, tint] = await sheets(), out = root + 'public/life/';
mkdirSync(out, { recursive: true }); writeFileSync(out + 'life.bin.gz', bin); writeFileSync(out + 'coats.webp', colour); writeFileSync(out + 'tints.webp', tint);
for (const m of head.meshes) console.log(m.name.padEnd(11), m.t, 'triangles', m.v, 'vertices', m.radius, 'm');
console.log('cows', head.cows.map((c) => [c.x, c.z, Math.round(height(c.x, c.z)), c.open, c.at.length].join(' ')), 'sheep', head.sheep.map((c) => [c.x, c.z, Math.round(height(c.x, c.z)), c.open, c.at.length].join(' ')), 'ibex', head.ibex.map((c) => [c.x, c.z, Math.round(height(c.x, c.z)), c.at.length].join(' ')), 'air', head.air.length, 'flights', head.flights.map((f) => f.length * 40 + ' m from ' + f[0] + ' to ' + f.at(-1)), 'choughs', head.choughs.map((c) => [Math.round(c.x), c.y, c.z, c.at.length].join(' ')));
console.log(`${head.rows} rows, sheet ${W}x${H}; motion and meshes ${bin.length >> 10} KB (json ${json.length >> 10}), colour ${colour.length >> 10} KB, tints ${tint.length >> 10} KB`);
