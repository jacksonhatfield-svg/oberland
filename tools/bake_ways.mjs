// Paints the roads and stream beds of game/ways.js into the mask of roads and water (public/data/lines.webp), exactly where their lines run: node tools/bake_ways.mjs
// The ground, the grass, the trees and the map all read that mask, so they agree with the kerbs at no cost in the game. Run it again after moving a line.
import { readFileSync, writeFileSync } from 'node:fs';
import sharp from 'sharp';
import { ROADS, STREAMS, lay } from '../game/ways.js';

const FILE = new URL('../public/data/lines.webp', import.meta.url), CELL = 2, FINE = 6; // metres a pixel, and samples to a side of each
const { data, info: { width: n, channels } } = await sharp(readFileSync(FILE)).removeAlpha().raw().toBuffer({ resolveWithObject: true }), was = Buffer.from(data);
const { roads, streams, bridges } = lay(() => 0, [], ROADS, STREAMS);

/** Metres from (x, z) to a run of samples, less than nothing beyond its ends. */
const off = (w, x, z) => { let d = 1e9, at = 0; for (let k = 1; k < w.n; k++) { const ax = w.x[k - 1], az = w.z[k - 1], dx = w.x[k] - ax, dz = w.z[k] - az, t = Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / (dx * dx + dz * dz))), e = Math.hypot(x - ax - dx * t, z - az - dz * t); if (e < d) { d = e; at = (k - 1 + t) * w.gap; } } return { d, at, end: at <= 0 || at >= w.length }; };
const bits = roads.flatMap((r) => (r.joins || []).map(([a, b, half]) => ({ a, b, half })));
const onBit = ({ a, b, half }, x, z) => { const dx = b[0] - a[0], dz = b[1] - a[1], t = Math.max(0, Math.min(1, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz))); return Math.hypot(x - a[0] - dx * t, z - a[1] - dz * t) < half; };
const side = (r, x, z, at) => { const k = Math.min(r.n - 1, Math.round(at / r.gap)); return (x - r.x[k]) * -r.tz[k] + (z - r.z[k]) * r.tx[k] < 0 ? -1 : 1; };
const paved = (r, x, z) => { const { d, at, end } = off(r, x, z); if (end || d > r.half + 3) return false; const walk = r.walks?.find((w) => w.side === side(r, x, z, at) && at > w.from && at < w.to); return d < r.half + (r.foot ? 0 : walk ? walk.wide - 0.45 : -0.2); }; // a little less than what is built: the blur of the mask reaches out as far again

let x0 = 1e9, z0 = 1e9, x1 = -1e9, z1 = -1e9; for (const w of [...roads, ...streams]) for (let k = 0; k < w.n; k++) { x0 = Math.min(x0, w.x[k] - 12); x1 = Math.max(x1, w.x[k] + 12); z0 = Math.min(z0, w.z[k] - 12); z1 = Math.max(z1, w.z[k] + 12); }
for (let j = Math.floor(z0 / CELL); j <= z1 / CELL; j++) for (let i = Math.floor(x0 / CELL); i <= x1 / CELL; i++) {
  const x = (i + 0.5) * CELL, z = (j + 0.5) * CELL, o = (j * n + i) * channels, near = roads.filter((r) => { const q = off(r, x, z); return !q.end && q.d < r.half + (r.foot ? 2 : 5); }), brook = streams.find((w) => { const { d, end } = off(w, x, z); return d < (end ? 16 : w.wide); }), pool = streams.find((w) => w.pool && Math.hypot(x - w.pool.x, z - w.pool.z) < w.pool.r + 2);
  if (brook && data[o + 1] && data[o + 1] < 250) data[o + 1] = 0; // the thin line of the survey
  if (!near.length && !brook && !pool) continue; let road = 0, water = 0;
  for (let b = 0; b < FINE; b++) for (let a = 0; a < FINE; a++) {
    const u = (i + (a + 0.5) / FINE) * CELL, v = (j + (b + 0.5) / FINE) * CELL, s = brook && off(brook, u, v), under = s && s.d < brook.wide / 2 - 0.3 && bridges.some((m) => m.stream === brook && Math.abs(m.at - s.at) < 9); // what a bridge carries over the bed is not painted on the bed
    if (!under && (near.some((r) => paved(r, u, v)) || (near.length && bits.some((q) => onBit(q, u, v))))) road++; if ((s && s.d < brook.water + 0.5) || (pool && Math.hypot(u - pool.pool.x, v - pool.pool.z) < pool.pool.r - 0.6)) water++;
  }
  const k = 255 / (FINE * FINE); if (near.length) data[o] = Math.round(road * k); else if (brook) data[o] = Math.min(data[o], Math.round(data[o] * (1 - Math.min(1, water / (FINE * FINE))))); if (brook || pool) data[o + 1] = Math.max(data[o + 1], Math.round(water * k));
}
let changed = 0; for (let i = 0; i < data.length; i++) if (data[i] !== was[i]) changed++;
const out = await sharp(data, { raw: { width: n, height: n, channels } }).webp({ lossless: true, quality: 100, effort: 6 }).toBuffer(), back = await sharp(out).removeAlpha().raw().toBuffer();
if (Buffer.compare(back, data)) throw new Error('the mask did not survive packing'); writeFileSync(FILE, out); console.log(`${changed} values painted, ${readFileSync(FILE).length} bytes`);
