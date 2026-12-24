// Hedgerows along the field edges, fruit trees behind the farms and a single maple or lime here and there: added to the surveyed forest before anyone reads it.
// Trees on roads, rails and in the river are struck out later with the rest, see Trees._clearStrays.
import { place, roll } from './meadow.js';
import { LINES } from './explore/lines.js';
import { PLACES } from './places.js';
import { YARD_TREES } from './town/yard.js';

const LOW = 760, HIGH = 1010, CELL = 32; // metres above the sea between which the valley floor lies, and of the lookup of houses

/** Adds to data.trees. The records stay sorted by chunk. */
export function plant(data, terrain) {
  const { meta: { size }, features: { obbs }, trees } = data, n = trees.chunks, at = new Map(), added = Array.from({ length: n * n }, () => []); let count = 0;
  obbs.forEach((o, i) => { if (o[4] < 1) return; const k = Math.floor(o[1] / CELL) * 512 + Math.floor(o[0] / CELL); if (!at.has(k)) at.set(k, []); at.get(k).push(i); });
  const houses = (x, z, r, fn) => { for (let b = Math.floor((z - r) / CELL); b <= Math.floor((z + r) / CELL); b++) for (let a = Math.floor((x - r) / CELL); a <= Math.floor((x + r) / CELL); a++) for (const i of at.get(b * 512 + a) || []) fn(obbs[i], i); };
  const M = size >> 3, open = new Uint8Array(M * M); // room to arrive, to land and to ride, in cells of 8 m
  for (const [x, z, r] of [...PLACES.filter((p) => !p.alt).map((p) => [p.x, p.z, 45]), ...LINES.flatMap((l) => l.gates.map((g) => [g[0], g[1], l.field ? 90 : 30]))])
    for (let b = Math.max(0, z - r >> 3); b <= Math.min(M - 1, z + r >> 3); b++) for (let a = Math.max(0, x - r >> 3); a <= Math.min(M - 1, x + r >> 3); a++) if (Math.hypot(a * 8 + 4 - x, b * 8 + 4 - z) < r + 4) open[b * M + a] = 1;
  const free = (x, z, room) => {
    if (!terrain.inside(x, z, 40) || open[(z >> 3) * M + (x >> 3)]) return false; const y = terrain.height(x, z); if (y < LOW || y > HIGH || terrain.canopyAt(x, z) > 0.12 || data.reserved(x, z)) return false;
    const gx = (terrain.height(x + 3, z) - terrain.height(x - 3, z)) / 6, gz = (terrain.height(x, z + 3) - terrain.height(x, z - 3)) / 6; if (gx * gx + gz * gz > 0.1) return false;
    let near = false; houses(x, z, 24, (o) => { const dx = x - o[0], dz = z - o[1]; if (Math.abs(dx * o[2] + dz * o[3]) < o[4] + room && Math.abs(dz * o[2] - dx * o[3]) < o[5] + room) near = true; }); return !near;
  };
  const put = (x, z, h, room = 5) => { if (!free(x, z, room)) return; added[Math.floor(z / size * n) * n + Math.floor(x / size * n)].push(x, z, h); count++; };
  // hedges stand between two fields, broken by gates, and now and then one bush has become a tree
  for (let i = -7; i < 7; i++) for (let j = 0; j < 222; j++) {
    const [pick, own] = roll(i * 977 + 50000, j); if (pick > 0.15) continue;
    for (let s = 0, k = 0; s < 1; k++) { const [a, b] = roll(i * 977 + k * 13 + 90000, j), [x, z] = place(i, j, s, (a - 0.5) * 1.4); s += (1.9 + 2.2 * b) / 74; if (Math.abs(s - 0.3 - 0.4 * own) < 0.05) continue; put(x, z, a > 0.93 ? 8 + 5 * b : 2 + 2.4 * b * own + 1.2 * a); }
  }
  obbs.forEach((o, i) => { // an orchard is a loose grid of low trees on the open side of a house that stands apart
    const y = terrain.height(o[0], o[1]); if (o[4] < 3 || o[4] * o[5] < 18 || y < LOW || y > HIGH) return; const [pick, own] = roll(i, 4111); if (pick > 0.5) return; let company = 0; houses(o[0], o[1], 45, (q) => { if (Math.hypot(q[0] - o[0], q[1] - o[1]) < 45) company++; }); if (company > 5) return;
    let best = null, most = 5; for (let d = 0; d < 8; d++) { const a = d * Math.PI / 4, cx = o[0] + Math.cos(a) * (o[4] + 17), cz = o[1] + Math.sin(a) * (o[4] + 17); let room = 0; for (let u = -1; u <= 1; u++) for (let v = -1; v <= 1; v++) if (free(cx + u * 8, cz + v * 8, 6)) room++; if (room > most) { most = room; best = [cx, cz]; } }
    if (!best) return; const rows = 2 + Math.floor(own * 2.6), c = o[2], s = o[3];
    for (let u = 0; u < rows + 1; u++) for (let v = 0; v < rows; v++) { const [a, b] = roll(i * 16 + u, 5003 + v); if (a < 0.12) continue; const p = (u - rows / 2) * 7.5 + (a - 0.5) * 1.6, q = (v - (rows - 1) / 2) * 7.5 + (b - 0.5) * 1.6; put(best[0] + p * c - q * s, best[1] + p * s + q * c, 3.4 + 2.2 * b, 6); }
    if (own > 0.6) { const a = own * 40; put(o[0] + Math.cos(a) * (o[4] + 9), o[1] + Math.sin(a) * (o[4] + 9), 11 + 6 * pick, 6); }
  });
  for (const [x, z, h] of YARD_TREES) { added[Math.floor(z / size * n) * n + Math.floor(x / size * n)].push(x, z, h); count++; }
  let total = 0; for (const c of trees.counts) total += c;
  const old = new Uint8Array(trees.records.buffer, trees.records.byteOffset, total * 6), all = new Uint8Array((total + count) * 6), view = new DataView(all.buffer), counts = trees.counts.slice(); let from = 0, to = 0;
  for (let c = 0; c < counts.length; c++) {
    const len = counts[c] * 6; all.set(old.subarray(from, from + len), to); from += len; to += len; const list = added[c]; counts[c] += list.length / 3;
    for (let k = 0; k < list.length; k += 3, to += 6) { view.setUint16(to, list[k] / size * 65535, true); view.setUint16(to + 2, list[k + 1] / size * 65535, true); view.setUint8(to + 4, Math.round(list[k + 2] * 4)); view.setUint8(to + 5, 1); }
  }
  data.trees = { counts, records: view, chunks: n }; return count;
}
