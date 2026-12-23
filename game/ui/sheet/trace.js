// Vector work for the map sheet: contour lines out of a height grid, and road centre lines out of the painted mask.

/**
 * Contours of `grid` ({ e, w, h }) every `minor` metres. Calls visit(level, points, closed) with a flat [x, y, …] array in cells.
 * Lines run as far as the grid does, so neighbouring tiles that share a margin draw the same curves.
 */
export function contours({ e, w, h }, minor, visit) {
  const byLevel = new Map(), edges = new Int32Array(w * h * 4).fill(-1); // two segments can meet on each cell edge
  for (let j = 0; j < h - 1; j++) for (let i = 0; i < w - 1; i++) {
    const o = j * w + i, a = e[o], b = e[o + 1], c = e[o + w], d = e[o + w + 1];
    const lo = Math.floor(Math.min(a, b, c, d) / minor) + 1, hi = Math.floor(Math.max(a, b, c, d) / minor);
    for (let l = lo; l <= hi; l++) { let list = byLevel.get(l); if (!list) byLevel.set(l, (list = [])); list.push(o); }
  }
  for (const [l, cells] of byLevel) {
    const level = l * minor, segs = [], touched = [];
    const link = (edge, s) => { const k = edge * 2; if (edges[k] < 0) { edges[k] = s; touched.push(k); } else { edges[k + 1] = s; touched.push(k + 1); } };
    const add = (p, q) => { const s = segs.length / 2; segs.push(p, q); link(p, s); link(q, s); };
    for (const o of cells) {
      const a = e[o] >= level, b = e[o + 1] >= level, c = e[o + w] >= level, d = e[o + w + 1] >= level;
      const top = o * 2, left = o * 2 + 1, bottom = (o + w) * 2, right = (o + 1) * 2 + 1, code = a | (b << 1) | (d << 2) | (c << 3);
      if (code === 5 || code === 10) { // saddle: the middle decides which corners join
        const high = e[o] + e[o + 1] + e[o + w] + e[o + w + 1] >= level * 4;
        if ((code === 5) === high) { add(top, right); add(left, bottom); } else { add(top, left); add(right, bottom); }
      } else if (code === 1 || code === 14) add(left, top); else if (code === 2 || code === 13) add(top, right); else if (code === 4 || code === 11) add(right, bottom);
      else if (code === 8 || code === 7) add(bottom, left); else if (code === 3 || code === 12) add(left, right); else add(top, bottom);
    }
    const used = new Uint8Array(segs.length / 2);
    const walk = (edge, s, out) => { // follow the line away from `edge`, through segment s
      for (;;) {
        used[s] = 1; edge = segs[s * 2] === edge ? segs[s * 2 + 1] : segs[s * 2]; out.push(edge);
        const a = edges[edge * 2], b = edges[edge * 2 + 1], n = a === s ? b : a; if (n < 0 || used[n]) return edge; s = n;
      }
    };
    for (let s = 0; s < used.length; s++) {
      if (used[s]) continue;
      const start = segs[s * 2], ahead = [start], end = walk(start, s, ahead), closed = end === start; let line = ahead;
      if (!closed) { const a = edges[start * 2], b = edges[start * 2 + 1], n = a === s ? b : a; if (n >= 0 && !used[n]) { const back = []; walk(start, n, back); line = back.reverse().concat(ahead); } }
      const pts = new Float32Array(line.length * 2);
      for (let k = 0; k < line.length; k++) {
        const o = line[k] >> 1, x = o % w, y = (o / w) | 0, v = e[o], n = line[k] & 1 ? e[o + w] : e[o + 1], t = (level - v) / (n - v || 1);
        pts[k * 2] = line[k] & 1 ? x : x + t; pts[k * 2 + 1] = line[k] & 1 ? y + t : y;
      }
      visit(level, pts, closed);
    }
    for (const k of touched) edges[k] = -1;
  }
}

/** Thin a 0/1 mask to lines one pixel wide (Zhang and Suen), touching only the pixels that are set. */
function thin(m, n) {
  let live = []; for (let i = n; i < m.length - n; i++) if (m[i]) live.push(i);
  const ring = [-n, -n + 1, 1, n + 1, n, n - 1, -1, -n - 1], p = new Uint8Array(8);
  for (let changed = true; changed;) {
    changed = false;
    for (let pass = 0; pass < 2; pass++) {
      const drop = [];
      for (const i of live) {
        let sum = 0, turns = 0; for (let k = 0; k < 8; k++) sum += p[k] = m[i + ring[k]];
        if (sum < 2 || sum > 6) continue;
        for (let k = 0; k < 8; k++) if (!p[k] && p[(k + 1) & 7]) turns++;
        if (turns !== 1) continue;
        if (pass ? !(p[0] && p[2] && p[6]) && !(p[0] && p[4] && p[6]) : !(p[0] && p[2] && p[4]) && !(p[2] && p[4] && p[6])) drop.push(i);
      }
      if (drop.length) { changed = true; for (const i of drop) m[i] = 0; live = live.filter((i) => m[i]); }
    }
  }
  return live;
}

/** Centre lines of a painted n × n mask: [{ pts: Float32Array in pixels, wide: 0..1 share that is a full-width road }]. */
export function centreLines(mask, n) {
  const wide = (i) => { let s = 0; for (let y = -n; y <= n; y += n) for (let x = -1; x <= 1; x++) s += mask[i + y + x]; return s >= 8; };
  const skeleton = mask.slice(), live = thin(skeleton, n), ring = [-n, 1, n, -1, -n + 1, n + 1, n - 1, -n - 1], out = [];
  const around = (i) => { const r = []; for (const o of ring) if (skeleton[i + o]) r.push(i + o); return r; }, seen = new Set(), key = (a, b) => (a < b ? a * 16777216 + b : b * 16777216 + a);
  const walk = (a, b) => {
    const line = [a, b]; seen.add(key(a, b));
    for (;;) {
      const at = line[line.length - 1], near = around(at); if (near.length !== 2) break;
      const next = near.find((q) => !seen.has(key(at, q))); if (next === undefined) break;
      seen.add(key(at, next)); line.push(next);
    }
    if (line.length < 9 && (around(a).length === 1 || around(line[line.length - 1]).length === 1)) return; // a stub, not a link between two roads
    let w = 0; for (const i of line) if (wide(i)) w++;
    const pts = [];
    for (let k = 0; k < line.length; k += k + 2 < line.length ? 2 : 1) { // average out the pixel steps, but keep the ends where they are
      const r = Math.min(3, k, line.length - 1 - k); let x = 0, y = 0;
      for (let q = k - r; q <= k + r; q++) { x += line[q] % n; y += (line[q] / n) | 0; }
      pts.push(x / (2 * r + 1) + 0.5, y / (2 * r + 1) + 0.5);
    }
    out.push({ pts: Float32Array.from(pts), wide: w / line.length });
  };
  for (const ends of [true, false]) for (const i of live) { const near = around(i); if ((near.length !== 2) === ends) for (const q of near) if (!seen.has(key(i, q))) walk(i, q); }
  return out;
}
