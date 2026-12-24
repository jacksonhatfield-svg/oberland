// Packs the baked world for the browser: node --no-warnings tools/bake_pack.mjs. It holds the writing half of game/codec.js and the
// search for the height model's weights, and reads every file back before writing it. The pictures are packed by bake_pictures.py.
import { readFileSync, writeFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { BUILDING_SLOTS, HEIGHT_SLOTS, PAD, SETS, SHIFT, TAPS, TAP_COL, TAP_ROW, TILE, TREE_SLOTS, buildings, heights, trees, unpack } from '../game/codec.js';

const FROM = new URL('../.cache/world/', import.meta.url), TO = new URL('../public/data/', import.meta.url), STRIPS = 8;

const TOP = 1 << 23, HALF = 1 << 21;
class Writer {
  constructor(slots) { this.writes = true; this.odds = new Int32Array(slots * 2).fill(HALF); this.low = 0; this.range = 0x7fffffff; this.held = -1; this.wait = 0; this.out = []; }
  bit(slot, yes) {
    const p = this.odds, i = slot << 1, a = p[i], b = p[i + 1], split = (this.range >>> 12) * (((a + b) >>> 11) | 1);
    if (yes) { this.range = split; p[i] = a + ((4194303 - a) >> 5); p[i + 1] = b + ((4194303 - b) >> 8); }
    else { this.low += split; this.range -= split; p[i] = a - (a >> 5); p[i + 1] = b - (b >> 8); }
    while (this.range < TOP) { this._shift(); this.range <<= 8; }
    return yes ? 1 : 0;
  }
  _shift() { // the top byte of `low` is settled unless it is 255 and could still carry over
    const carry = this.low >= 2 ** 31 ? 1 : 0, low = this.low % 2 ** 31, byte = low >>> 23;
    if (carry || byte < 255) { if (this.held >= 0) this.out.push(this.held + carry); for (; this.wait; this.wait--) this.out.push((255 + carry) & 255); this.held = byte; } else this.wait++;
    this.low = (low & (TOP - 1)) * 256;
  }
  end() { for (let i = 0; i < 5; i++) this._shift(); return Uint8Array.from(this.out); }
}

function solve(A, k) {
  for (let i = 0; i < k; i++) {
    let p = i; for (let j = i + 1; j < k; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j; [A[i], A[p]] = [A[p], A[i]];
    for (let j = i + 1; j < k; j++) { const f = A[j][i] / A[i][i]; for (let c = i; c <= k; c++) A[j][c] -= f * A[i][c]; }
  }
  const x = new Float64Array(k); for (let i = k - 1; i >= 0; i--) { let s = A[i][k]; for (let c = i + 1; c < k; c++) s -= A[i][c] * x[c]; x[i] = s / A[i][i]; } return x;
}

/** Sort the blocks of a w x h grid into SETS groups, each with the weights that guess its heights best, by turns. */
function train(raw, w, h, rounds = 6) {
  const across = w / TILE, down = h / TILE, blocks = across * down, labels = new Uint8Array(blocks), rough = new Float32Array(blocks), weights = new Int32Array(SETS * TAPS), S = 2 ** SHIFT;
  const X = new Float64Array(TILE * TILE * (TAPS + 1)); // a block's neighbours, less the one to the left, and what they should add up to
  const gather = (b) => { const x0 = (b % across) * TILE, y0 = Math.floor(b / across) * TILE; let o = 0; for (let r = Math.max(2, y0); r < y0 + TILE; r++) for (let c = Math.max(2, x0); c < Math.min(w - 2, x0 + TILE); c++) { const i = r * w + c, p = raw[i - 1]; X[o++] = 1; for (let k = 1; k < TAPS; k++) X[o++] = raw[i + TAP_ROW[k] * w + TAP_COL[k]] - p; X[o++] = raw[i] - p; } return o; };
  for (let b = 0; b < blocks; b++) { const n = gather(b); let e = 0; for (let o = 0; o < n; o += TAPS + 1) e += Math.abs(X[o + 12] - X[o + 1] + X[o + 2]); rough[b] = e / (n / (TAPS + 1)); }
  const order = [...rough.keys()].sort((a, b) => rough[a] - rough[b]); order.forEach((b, i) => { labels[b] = Math.floor(i * SETS / blocks); });
  for (let round = 0; round < rounds; round++) {
    const G = Array.from({ length: SETS }, () => Array.from({ length: TAPS }, () => new Float64Array(TAPS + 1)));
    for (let b = 0; b < blocks; b++) { const n = gather(b), g = G[labels[b]], k = 1 / (rough[b] ** 2 + 0.3); for (let o = 0; o < n; o += TAPS + 1) for (let i = 0; i < TAPS; i++) { const f = X[o + i] * k, row = g[i]; for (let j = i; j <= TAPS; j++) row[j] += f * X[o + j]; } }
    G.forEach((g, s) => { for (let i = 0; i < TAPS; i++) { g[i][i] += 1e-3; for (let j = 0; j < i; j++) g[i][j] = g[j][i]; } solve(g, TAPS).forEach((v, i) => { weights[s * TAPS + i] = Math.round(v * S); }); });
    let sum = 0;
    for (let b = 0; b < blocks; b++) {
      const n = gather(b), count = n / (TAPS + 1); let best = Infinity;
      for (let s = 0; s < SETS; s++) { const t = s * TAPS; let e = 0; for (let o = 0; o < n && e < best; o += TAPS + 1) { let v = X[o + TAPS] * S; for (let i = 0; i < TAPS; i++) v -= weights[t + i] * X[o + i]; e += Math.abs(v); } if (e < best) { best = e; labels[b] = s; } }
      rough[b] = best / S / count; sum += Math.log2(rough[b] + 0.25);
    }
    console.log(`  round ${round + 1}: ${(sum / blocks).toFixed(4)}`);
  }
  // sets in order of how rough their ground is, so a block's neighbours say something about it
  const mean = Array.from({ length: SETS }, () => [0, 1e-9]); labels.forEach((s, b) => { mean[s][0] += rough[b]; mean[s][1]++; }); const rank = [...mean.keys()].sort((a, b) => mean[a][0] / mean[a][1] - mean[b][0] / mean[b][1]), to = []; rank.forEach((s, i) => { to[s] = i; });
  const sorted = new Int32Array(weights.length); rank.forEach((s, i) => sorted.set(weights.subarray(s * TAPS, (s + 1) * TAPS), i * TAPS)); return { weights: sorted, labels: labels.map((s) => to[s]) };
}

/** Undo the plane predictor of tools/bake_terrain.py. */
function plane(name, n) {
  const b = gunzipSync(readFileSync(new URL(name, FROM))), q = new Uint16Array(n * n);
  for (let r = 0, i = 0; r < n; r++) for (let c = 0; c < n; c++, i++) q[i] = (b[i] | (b[n * n + i] << 8)) + (c ? q[i - 1] : 0) + (r ? q[i - n] : 0) - (r && c ? q[i - n - 1] : 0);
  return q;
}
const loose = (name) => { const b = gunzipSync(readFileSync(new URL(name, FROM))); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); };
const same = (a, b, what) => { if (a.length !== b.length) throw new Error(`${what}: length`); for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) throw new Error(`${what}: ${i} is ${b[i]}, not ${a[i]}`); };
let total = 0; const put = (name, bytes) => { writeFileSync(new URL(name, TO), bytes); total += bytes.length; console.log(name, bytes.length); };

const meta = { ...JSON.parse(readFileSync(new URL('meta.json', FROM))), strips: STRIPS };
for (const [kind, n, strips, min] of [['height', meta.n, STRIPS, meta.min], ['far', meta.farN, 1, meta.farMin]]) {
  const raw = plane(`${kind}.bin.gz`, n), { weights, labels } = train(raw, n, n), rows = n / strips, W = n + PAD * 2, per = labels.length / strips, head = Buffer.from(weights.buffer);
  for (let s = 0; s < strips; s++) {
    const own = raw.subarray(s * rows * n, (s + 1) * rows * n), q = new Uint16Array(W * rows), io = new Writer(HEIGHT_SLOTS); for (let r = 0; r < rows; r++) q.set(own.subarray(r * n, (r + 1) * n), r * W + PAD);
    heights(io, q, n, rows, weights, labels.slice(s * per, (s + 1) * per)); const bytes = Buffer.concat([head, io.end()]);
    same(Float32Array.from(own, (v) => min + v * meta.step), unpack(kind, new Uint8Array(bytes), meta).h, kind); put(strips > 1 ? `height-${s}.bin` : 'far.bin', bytes);
  }
}
{
  const b = loose('trees.bin.gz'), nc = meta.treeChunks ** 2, counts = new Uint32Array(b.slice(0, nc * 4)), body = b.slice(nc * 4), io = new Writer(TREE_SLOTS); trees(io, new DataView(body.slice(0)), counts.slice(), meta.treeChunks, meta.n);
  const bytes = io.end(), out = unpack('trees', bytes, meta); same(counts, out.counts, 'tree counts'); same(new Uint8Array(body), new Uint8Array(out.records.buffer), 'trees'); put('trees.bin', bytes);
}
{
  const b = loose('buildings.bin.gz'), count = new DataView(b).getUint32(0, true), read = () => ({ count, position: new Float32Array(b.slice(4, 4 + count * 12)), normal: new Int8Array(b.slice(4 + count * 12, 4 + count * 15)), info: new Float32Array(b.slice(4 + count * 15, 4 + count * 31)) });
  const io = new Writer(BUILDING_SLOTS); buildings(io, read()); const bytes = io.end(), a = read(), out = unpack('buildings', bytes, meta), off = [0, 0]; same(a.position, out.position, 'corners'); same(a.normal, out.normal, 'normals');
  for (let i = 0; i < count * 4; i++) { const d = Math.abs(a.info[i] - out.info[i]); if (i % 4 > 1 && d) throw new Error('kind or height of a building'); if (i % 4 < 2) off[i % 4] = Math.max(off[i % 4], d); } // only the wall pattern may shift, by less than anyone can see
  if (Math.max(...off) > 0.01) throw new Error(`wall pattern moved by ${off} m`); console.log('wall pattern within', off, 'm'); put('buildings.bin', bytes);
}
writeFileSync(new URL('meta.json', TO), JSON.stringify(meta)); console.log('total', total);
