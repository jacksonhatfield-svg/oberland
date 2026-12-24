// The packed world files: a binary range coder with adaptive odds, and one model for each kind of data. The same model runs in
// the packer (tools/bake_pack.mjs) and in the browser's workers, so what comes out is exactly what went in. Whole numbers only.

const TOP = 1 << 23, HALF = 1 << 21;

/** Reads yes/no answers. `odds` holds two estimates for every slot, one quick and one steady; the coder uses their mean. */
export class Reader {
  constructor(bytes, slots) {
    this.bytes = bytes; this.odds = new Int32Array(slots * 2).fill(HALF); this.at = 4; this.range = 0x7fffffff; this.last = bytes[3];
    this.code = (bytes[0] << 23) | (bytes[1] << 15) | (bytes[2] << 7) | (bytes[3] >> 1);
  }
  bit(slot) {
    const p = this.odds, i = slot << 1, a = p[i], b = p[i + 1], split = (this.range >>> 12) * (((a + b) >>> 11) | 1); let yes = 0;
    if (this.code < split) { yes = 1; this.range = split; p[i] = a + ((4194303 - a) >> 5); p[i + 1] = b + ((4194303 - b) >> 8); }
    else { this.code -= split; this.range -= split; p[i] = a - (a >> 5); p[i + 1] = b - (b >> 8); }
    while (this.range < TOP) { const n = this.bytes[this.at++] | 0; this.code = (this.code << 8) | ((this.last & 1) << 7) | (n >> 1); this.last = n; this.range <<= 8; }
    return yes;
  }
}

/** A whole number from 0, most likely small: its size in bits first, then the bits themselves. Takes 64 slots. */
export function whole(io, slot, v) {
  const size = 32 - Math.clz32(v + 1); let n = 1; while (io.bit(slot + n, size > n)) n++;
  let out = 1; for (let b = n - 2; b >= 0; b--) out = (out << 1) | io.bit(slot + 32 + (b > n - 4 ? (n - 2 - b) * 8 + Math.min(n, 7) : 24), ((v + 1) >> b) & 1);
  return out - 1;
}
/** A signed whole number. Takes 65 slots. */
export function signed(io, slot, v) { const m = whole(io, slot, Math.abs(v)); return m && io.bit(slot + 64, v < 0) ? -m : m; }
/** One of 2^bits values with odds of their own. Takes 2^bits slots. */
export function choice(io, slot, bits, v) { let at = 1; for (let b = bits - 1; b >= 0; b--) at = (at << 1) | io.bit(slot + at, (v >> b) & 1); return at - (1 << bits); }

// --- heights: each is guessed from twelve neighbours that came before it, with one of 32 sets of weights chosen for its block
// of 16 x 16; how wrong the neighbours' guesses were tells how wrong this one is likely to be
export const TILE = 16, SETS = 32, TAPS = 12, SHIFT = 14, PAD = 2, TAP_ROW = [0, -1, -1, -1, 0, -2, -1, -2, -2, -1, -2, -2], TAP_COL = [-1, 0, -1, 1, -2, 0, -2, -1, 1, 2, -2, 2];
const LEVELS = 44, ROUGH = 4096, PER = 72, level = new Uint8Array(ROUGH), plain = new Uint8Array(LEVELS), LABEL = LEVELS * PER;
for (let i = 0; i < ROUGH; i++) level[i] = Math.min(LEVELS - 1, Math.floor(5 * Math.log2(i / 2 + 1)));
for (let l = 0; l < LEVELS; l++) while (2 ** (plain[l] + 2) < (2 ** (l / 5) - 1) * 0.175) plain[l]++; // low bits coded one by one
export const HEIGHT_SLOTS = LABEL + 258;

/** Rows of `w` heights in `q`, which has PAD spare columns on either side. `weights`: SETS x TAPS, the first of each set a constant; `labels`: the set of each block. */
export function heights(io, q, w, rows, weights, labels) {
  const W = w + PAD * 2, across = w / TILE, err = new Uint16Array(W * 3), [, t1, t2, t3, t4, t5, t6, t7, t8, t9, t10, t11] = TAP_ROW.map((r, k) => r * W + TAP_COL[k]);
  for (let r = 0; r < rows; r++) {
    if (r % TILE === 0) for (let i = 0, o = (r / TILE) * across; i < across; i++, o++) { // often the set of the block to the left or above
      const left = i ? labels[o - 1] : 0, up = r ? labels[o - across] : left, v = labels[o];
      if (io.bit(LABEL + 256, v === left)) labels[o] = left; else if (up !== left && io.bit(LABEL + 257, v === up)) labels[o] = up; else labels[o] = choice(io, LABEL + 32 * (up >> 2), 5, v);
    }
    const row = r * W + PAD, e0 = (r % 3) * W + PAD, e1 = ((r + 2) % 3) * W + PAD, e2 = ((r + 1) % 3) * W + PAD;
    q[row - 1] = q[row - 2] = r ? q[row - W] : 0; err[e0 - 1] = err[e0 - 2] = err[e1];
    let w0 = 0, w1 = 0, w2 = 0, w3 = 0, w4 = 0, w5 = 0, w6 = 0, w7 = 0, w8 = 0, w9 = 0, w10 = 0, w11 = 0;
    for (let c = 0, o = row; c < w; c++, o++) {
      if (c % TILE === 0) { const s = labels[((r / TILE) | 0) * across + c / TILE] * TAPS; w0 = weights[s]; w1 = weights[s + 1]; w2 = weights[s + 2]; w3 = weights[s + 3]; w4 = weights[s + 4]; w5 = weights[s + 5]; w6 = weights[s + 6]; w7 = weights[s + 7]; w8 = weights[s + 8]; w9 = weights[s + 9]; w10 = weights[s + 10]; w11 = weights[s + 11]; }
      const p = q[o - 1], guess = r < 2 ? (r ? p + q[o - W] - q[o - W - 1] : p) << 4
        : (p << 4) + ((w0 + w1 * (q[o + t1] - p) + w2 * (q[o + t2] - p) + w3 * (q[o + t3] - p) + w4 * (q[o + t4] - p) + w5 * (q[o + t5] - p) + w6 * (q[o + t6] - p) + w7 * (q[o + t7] - p) + w8 * (q[o + t8] - p) + w9 * (q[o + t9] - p) + w10 * (q[o + t10] - p) + w11 * (q[o + t11] - p)) >> (SHIFT - 4));
      const e = e0 + c, f = e1 + c, near = (2 * err[e - 1] + 2 * err[f] + err[f - 1] + err[f + 1] + err[e - 2] + err[e2 + c]) >> 4, l = level[near < ROUGH ? near : ROUGH - 1], s = l * PER;
      const mid = (guess + 8) >> 4, part = guess - (mid << 4), off = part < 0 ? -part : part, way = part < 0 ? -1 : 1, d = (q[o] - mid) * way; let m = 0;
      if (!io.bit(s + off, d === 0)) {
        const down = io.bit(s + 9 + off, d < 0), k = plain[l], x = (d < 0 ? -d : d) - 1; let n = 0;
        while (io.bit(s + 18 + (n < 31 ? n : 31), x >> k > n)) n++;
        m = n; for (let b = k - 1; b >= 0; b--) m = (m << 1) | io.bit(s + 50 + b * 4 + (n < 3 ? n : 3), (x >> b) & 1);
        m = down ? -m - 1 : m + 1;
      }
      const v = mid + m * way, miss = (v << 4) - guess; q[o] = v; err[e] = Math.min(65535, miss < 0 ? -miss : miss);
    }
    const end = row + w; q[end] = q[end + 1] = q[end - 1]; err[e0 + w] = err[e0 + w - 1];
  }
}

// --- trees: which cells of the 2 m grid hold one, judged by the cells before, then its place in the cell, height and kind
const DENSE = 64 * 12, SPOT = DENSE, KIND = SPOT + 32, TALL = KIND + 64, BARE = TALL + 33 * 256;
export const TREE_SLOTS = BARE + 4;

/** `rec`: a DataView of { u16 x, u16 z, u8 height x 4, u8 kind }, sorted by chunk, then row, then column. `counts`: trees in each chunk. `n`: cells along a side. */
export function trees(io, rec, counts, chunks, n) {
  const side = n / chunks, W = n + 8, tall = new Uint8Array(W * (n + 4)), base = new Int32Array(n + 1), near = [-1, -2, -W - 1, -W, -W + 1, -2 * W], far = [-3, -W - 3, -W - 2, -W + 2, -W + 3, -2 * W - 2, -2 * W - 1, -2 * W + 1, -2 * W + 2, -3 * W - 1, -3 * W, -3 * W + 1];
  for (let i = 0; i <= n; i++) base[i] = Math.ceil((i * 65535) / n);
  const some = new Uint8Array(65536), cell = (v) => { let i = Math.floor((v * n) / 65535); while (base[i + 1] <= v) i++; while (base[i] > v) i--; return i; };
  let o = 0;
  for (let chunk = 0; chunk < chunks * chunks; chunk++) {
    const c0 = (chunk % chunks) * side, r0 = Math.floor(chunk / chunks) * side, first = o, last = o + counts[chunk] * 6;
    // blocks of 8 x 8 without a single tree are told first and skipped
    if (io.writes) { some.fill(0); for (let i = o; i < last; i += 6) some[cell(rec.getUint16(i + 2, true)) - r0 >> 3 << 8 | cell(rec.getUint16(i, true)) - c0 >> 3] = 1; }
    for (let j = 0; j < side / 8; j++) for (let i = 0; i < side / 8; i++) { const k = j << 8 | i; some[k] = io.bit(BARE + (i && some[k - 1] ? 1 : 0) + (j && some[k - 256] ? 2 : 0), some[k]); }
    for (let r = r0; r < r0 + side; r++) for (let c = c0; c < c0 + side; c++) {
      if (!((c - c0) & 7) && !some[(r - r0) >> 3 << 8 | (c - c0) >> 3]) { c += 7; continue; }
      const at = (r + 4) * W + c + 4; let close = 0, sum = 0, n1 = 0; // the trees around: which of the nearest cells, how many further off, how tall
      for (let k = 0; k < 6; k++) { const t = tall[at + near[k]]; close <<= 1; if (t) { close |= 1; sum += t; n1++; } }
      let more = 0; for (let k = 0; k < 12; k++) { const t = tall[at + far[k]]; if (t) { sum += t; more++; } }
      const here = io.writes ? o < last && rec.getUint16(o + 2, true) < base[r + 1] && rec.getUint16(o, true) < base[c + 1] : 0;
      if (!io.bit(close * 12 + Math.min(11, more), here)) continue;
      const x = choice(io, SPOT, 4, rec.getUint16(o, true) - base[c]), z = choice(io, SPOT + 16, 4, rec.getUint16(o + 2, true) - base[r]), mean = n1 + more ? 1 + Math.min(31, (sum / (n1 + more)) >> 3 ) : 0;
      const h = choice(io, TALL + mean * 256, 8, rec.getUint8(o + 4)), kind = io.bit(KIND + (tall[at] ? 32 : 0) + Math.min(31, h >> 3), rec.getUint8(o + 5));
      rec.setUint16(o, base[c] + x, true); rec.setUint16(o + 2, base[r] + z, true); rec.setUint8(o + 4, h); rec.setUint8(o + 5, kind); tall[at] = Math.max(1, h); o += 6;
    }
    counts[chunk] = (o - first) / 6;
  }
}

// --- buildings: corners in millimetres, each named once and then referred to; walls and roofs are rebuilt from them
const B = { id: 0, tall: 64, flag: 96, size: 100, lift: 164, roof: 229, old: 231, rank: 237, same: 621, plan: 626, level: 690, x: 754, y: 819, z: 884, count: 949 };
export const BUILDING_SLOTS = 981;
const f32 = new Float32Array(1), u32 = new Uint32Array(f32.buffer);

/** `b`: { count, position (float metres), normal (signed bytes), info (u, v, seed and kind, height) }, three corners to a triangle. When reading, the arrays are made here. */
export function buildings(io, b) {
  const W = io.writes, count = (b.count = bits32(io, B.count, b.count)); if (!W) { b.position = new Float32Array(count * 3); b.normal = new Int8Array(count * 3); b.info = new Float32Array(count * 4); }
  const { position: P, normal: N, info: I } = b, mm = (o) => Math.round(P[o] * 1000), xs = [], ys = [], zs = [], levels = [], tri = new Float64Array(9), ref = [0, 0, 0]; let id = -1, px = 4e6, py = 1e6, pz = 4e6, t = 0;
  while (t < count) {
    let size = 0, seed = 0, flags = 0;
    if (W) { const bare = (o) => I[o + 2] - ((I[o + 2] + 1e-3) & 2), own = t * 4; while (t + size < count && Math.abs(bare((t + size) * 4) - bare(own)) < 1e-5 && I[(t + size) * 4 + 3] === I[own + 3]) size += 3; flags = Math.floor(I[t * 4 + 2] + 1e-3) >> 2; seed = findId(I[t * 4 + 2], I[t * 4 + 2] + 1e-3 & 2, flags, id); }
    id += whole(io, B.id, seed - id - 1) + 1; flags = choice(io, B.flag, 2, flags); size = whole(io, B.size, size / 3) * 3; f32[0] = W ? I[t * 4 + 3] : 0; u32[0] = bits32(io, B.tall, u32[0]); const tall = f32[0], from = t, end = t + size; let top = -1e12, real = null; // the ridge, which now and then is not a corner of any triangle
    if (W) for (let k = from; k < end && real === null; k++) if (!((I[k * 4 + 2] + 1e-3) & 2)) real = Math.round((P[k * 3 + 1] - I[k * 4 + 1] + tall) * 1000);
    xs.length = ys.length = zs.length = levels.length = 0; let last = 0;
    for (; t < end; t += 3) {
      const roof = io.bit(B.roof + last, W && (I[t * 4 + 2] + 1e-3) & 2); last = roof;
      for (let k = 0; k < 3; k++) { // corners: one used before, by how long ago it was made, or a new one, often straight above or level with an old one
        const o = (t + k) * 3, X = W ? mm(o) : 0, Y = W ? mm(o + 1) : 0, Z = W ? mm(o + 2) : 0; let i = -1;
        if (W) for (let j = xs.length - 1; j >= 0 && i < 0; j--) if (xs[j] === X && ys[j] === Y && zs[j] === Z) i = j;
        if (xs.length && io.bit(B.old + k + roof * 3, i >= 0)) i = xs.length - 1 - whole(io, B.rank + (k + roof * 3) * 64, xs.length - 1 - i);
        else {
          let x, y, z, j = -1, l = -1; if (W) { for (let m = xs.length - 1; m >= 0 && j < 0; m--) if (xs[m] === X && zs[m] === Z) j = m; l = levels.indexOf(Y); }
          if (xs.length && io.bit(B.same + k, j >= 0)) { j = xs.length - 1 - whole(io, B.plan, xs.length - 1 - j); x = xs[j]; z = zs[j]; } else { x = px + signed(io, B.x, X - px); z = pz + signed(io, B.z, Z - pz); }
          if (levels.length && io.bit(B.same + 3 + roof, l >= 0)) { l = levels.length - 1 - whole(io, B.level, levels.length - 1 - l); y = levels[l]; } else { y = py + signed(io, B.y, Y - py); levels.push(y); }
          i = xs.length; xs.push(x); ys.push(y); zs.push(z); px = x; py = y; pz = z; if (y > top) top = y;
        }
        ref[k] = i; P[o] = xs[i] / 1000; P[o + 1] = ys[i] / 1000; P[o + 2] = zs[i] / 1000;
      }
      for (let k = 0; k < 3; k++) { tri[k * 3] = xs[ref[k]] / 1000; tri[k * 3 + 1] = ys[ref[k]] / 1000; tri[k * 3 + 2] = zs[ref[k]] / 1000; }
      const ax = tri[3] - tri[0], ay = tri[4] - tri[1], az = tri[5] - tri[2], bx = tri[6] - tri[0], by = tri[7] - tri[1], bz = tri[8] - tri[2], cx = ay * bz - az * by, cy = az * bx - ax * bz, cz = ax * by - ay * bx, len = Math.sqrt(cx * cx + cy * cy + cz * cz) || 1, nx = cx / len, ny = cy / len, nz = cz / len;
      for (let k = 0; k < 3; k++) { const o = (t + k) * 3, q = (t + k) * 4; N[o] = nx * 127; N[o + 1] = ny * 127; N[o + 2] = nz * 127; I[q] = roof ? tri[k * 3] : tri[k * 3] * -nz + tri[k * 3 + 2] * nx; I[q + 1] = roof ? tri[k * 3 + 2] : tri[k * 3 + 1]; I[q + 2] = seedOf(id, roof * 2, flags); I[q + 3] = tall; }
    }
    const ground = (top + signed(io, B.lift, real === null ? 0 : real - top)) / 1000 - tall; for (let k = from; k < end; k++) if (!((I[k * 4 + 2] + 1e-3) & 2)) I[k * 4 + 1] = P[k * 3 + 1] - ground;
  }
  return b;
}
const seedOf = (id, roof, flags) => ((id * 0.61803398875) % 1) + roof + (flags & 1 ? 4 : 0) + (flags & 2 ? 8 : 0);
const findId = (v, roof, flags, after) => { for (let id = after + 1; ; id++) if (Math.fround(seedOf(id, roof, flags)) === v) return id; else if (id > after + 1e5) throw new Error('unknown building'); };
/** 32 plain bits. */
function bits32(io, slot, v) { let out = 0; for (let b = 31; b >= 0; b--) out = (out << 1) | io.bit(slot + b, (v >>> b) & 1); return out >>> 0; }

// --- files. A height file holds its weights and then a strip of the valley from north to south; see tools/bake_pack.mjs.
/** `out.give` lists the buffers to hand over when the result leaves a worker. */
export function unpack(kind, bytes, meta) {
  if (kind === 'height' || kind === 'far') {
    const far = kind === 'far', n = far ? meta.farN : meta.n, rows = far ? n : n / meta.strips, min = far ? meta.farMin : meta.min, W = n + PAD * 2, head = SETS * TAPS * 4, q = new Uint16Array(W * rows), h = new Float32Array(n * rows);
    heights(new Reader(bytes.subarray(head), HEIGHT_SLOTS), q, n, rows, new Int32Array(bytes.slice(0, head).buffer), new Uint8Array((n / TILE) * (rows / TILE)));
    for (let r = 0, i = 0; r < rows; r++) for (let c = 0, o = r * W + PAD; c < n; c++) h[i++] = min + q[o++] * meta.step;
    return { h, give: [h.buffer] };
  }
  if (kind === 'trees') { const counts = new Uint32Array(meta.treeChunks ** 2), records = new DataView(new ArrayBuffer(meta.trees * 6)); trees(new Reader(bytes, TREE_SLOTS), records, counts, meta.treeChunks, meta.n); return { counts, records, give: [counts.buffer, records.buffer] }; }
  const b = buildings(new Reader(bytes, BUILDING_SLOTS), {}); return { ...b, give: [b.position.buffer, b.normal.buffer, b.info.buffer] };
}
