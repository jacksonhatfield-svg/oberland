// Draws one square of the map sheet in the manner of the Swiss 1:25 000 maps, from the same data the 3D valley is built from.
import { contours } from './trace.js';

/** Side of a square in device pixels. */
export const SQUARE = 512;
export const PAPER = [250, 248, 241];
const GROUND = '#B0743C', ICE = '#468CBE', WATER = '#267FC7', INK = '#111111', ROCK = '#4E4A4D', RAIL = '#D8232A', FOREST = [196, 219, 170];
const PISTE = ['#1c4fd6', '#d8232a', '#26282c']; // blue, red and black runs
const RACE = '#0a3cff'; // the run, while it is on
const clamp = (v, a, b) => (v < a ? a : v > b ? b : v), mix = (a, b, t) => a + (b - a) * t;
/** A repeatable random number for a cell, so the hatching is the same whichever square it is drawn in. */
const rand = (x, y, k) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(k, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };

/** Cut the part of the world a square needs out of the height pyramid, with slope, shade and forest worked out per cell. */
function sample(world, x0, z0, span, margin, S) {
  // the finest survey whose cells are still at least a pixel and a half wide
  const L = world.heights.find((l) => l.cell * S >= 1.6) || world.heights[world.heights.length - 1], cell = L.cell, i0 = Math.floor((x0 - margin) / cell - 0.5), j0 = Math.floor((z0 - margin) / cell - 0.5), w = Math.ceil((span + margin * 2) / cell) + 3, h = w;
  const e = new Float32Array(w * h), sx = new Float32Array(w * h), sz = new Float32Array(w * h), slope = new Float32Array(w * h), shade = new Float32Array(w * h), wood = new Float32Array(w * h), N = L.n, at = (i, j) => L.h[clamp(j, 0, N - 1) * N + clamp(i, 0, N - 1)];
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) e[o] = at(i0 + i, j0 + j);
  for (let j = 0, o = 0; j < h; j++) for (let i = 0; i < w; i++, o++) {
    const gx = (at(i0 + i + 1, j0 + j) - at(i0 + i - 1, j0 + j)) / (2 * cell), gz = (at(i0 + i, j0 + j + 1) - at(i0 + i, j0 + j - 1)) / (2 * cell), s = Math.hypot(gx, gz);
    sx[o] = gx; sz[o] = gz; slope[o] = s; shade[o] = ((gx + gz) * 0.62 + 0.72) / Math.sqrt(1 + s * s);
    const u = ((i0 + i + 0.5) * cell) / 8 - 0.5, v = ((j0 + j + 0.5) * cell) / 8 - 0.5, a = clamp(Math.floor(u), 0, 1022), b = clamp(Math.floor(v), 0, 1022), f = clamp(u - a, 0, 1), g = clamp(v - b, 0, 1), k = b * 1024 + a, W = world.wood;
    wood[o] = mix(mix(W[k], W[k + 1], f), mix(W[k + 1024], W[k + 1025], f), g) / 255 - 0.38 - Math.max(0, s - 1.15) * 2; // no trees on the faces
  }
  return { e, w, h, sx, sz, slope, shade, wood, cell, x: (i0 + 0.5) * cell, z: (j0 + 0.5) * cell };
}

/** Paper, forest tint and north-west relief shading, pixel by pixel. */
function base(g, size, N, x0, z0, S, snow) {
  const im = new ImageData(N, N), d = im.data, step = 1 / (S * g.cell);
  for (let j = 0, o = 0; j < N; j++) {
    const v = (z0 - g.z) / g.cell + (j + 0.5) * step, b = v | 0, fv = v - b, wz = z0 + (j + 0.5) / S;
    for (let i = 0; i < N; i++, o += 4) {
      const wx = x0 + (i + 0.5) / S; let r = PAPER[0], gr = PAPER[1], bl = PAPER[2];
      if (wx > 0 && wz > 0 && wx < size && wz < size) {
        const u = (x0 - g.x) / g.cell + (i + 0.5) * step, a = u | 0, fu = u - a, k = b * g.w + a, q = k + g.w;
        const w00 = (1 - fu) * (1 - fv), w10 = fu * (1 - fv), w01 = (1 - fu) * fv, w11 = fu * fv, W = g.wood;
        const t0 = W[k] + (W[k + 1] - W[k]) * fu, t1 = W[q] + (W[q + 1] - W[q]) * fu, t = t0 + (t1 - t0) * fv;
        // the edge of a wood is one pixel soft whatever the scale: distance to it is value over gradient
        const tx = (W[k + 1] - W[k]) * (1 - fv) + (W[q + 1] - W[q]) * fv, soft = (Math.abs(tx) + Math.abs(t1 - t0)) * step + 1e-4, f = clamp(t / soft + 0.5, 0, 1) * 0.85;
        r = mix(r, FOREST[0], f); gr = mix(gr, FOREST[1], f); bl = mix(bl, FOREST[2], f);
        const s = g.shade[k] * w00 + g.shade[k + 1] * w10 + g.shade[q] * w01 + g.shade[q + 1] * w11, dark = clamp((0.72 - s) * 1.25, 0, 1);
        if (dark > 0) {
          const y = g.e[k] * w00 + g.e[k + 1] * w10 + g.e[q] * w01 + g.e[q + 1] * w11, ice = clamp((y - snow + 40) / 80, 0, 1), m = Math.pow(dark, 0.9) * 0.62;
          r = mix(r, mix(112, 122, ice), m); gr = mix(gr, mix(106, 134, ice), m); bl = mix(bl, mix(122, 168, ice), m);
        }
      }
      d[o] = r; d[o + 1] = gr; d[o + 2] = bl; d[o + 3] = 255;
    }
  }
  return im;
}

/** Hachures down the fall line, heavier on faces turned away from the light. */
function rock(ctx, g, world, x0, z0, span, s, S, px, plain) {
  const near = clamp((s - 0.14) / 0.16, 0, 1), rows = mix(2.6, 3.4, near) / s, len = mix(4.6, 6.5, near) / s, down = len * 0.8, styles = [new Path2D(), new Path2D(), new Path2D()], m = len * 1.6;
  const i1 = Math.ceil((x0 + span + m) / rows), j1 = Math.ceil((z0 + span + m) / down), cellAt = (x, z) => clamp(Math.round((z - g.z) / g.cell), 0, g.h - 1) * g.w + clamp(Math.round((x - g.x) / g.cell), 0, g.w - 1);
  for (let j = Math.floor((z0 - m) / down); j < j1; j++) for (let i = Math.floor((x0 - m) / rows); i < i1; i++) {
    let x = (i + rand(i, j, 1)) * rows, z = (j + rand(i, j, 2)) * down; if (x < 0 || z < 0 || x > world.size || z > world.size) continue;
    let o = cellAt(x, z); const steep = g.slope[o] + (rand(i >> 2, j >> 1, 3) - 0.5) * 0.4; if (steep < 1.18) continue;
    const sh = g.shade[o]; if (sh > 0.8 && (plain || rand(i, j, 4) < 0.6)) continue;
    const step = (len * (0.45 + Math.min(1.1, (steep - 1.18) * 0.9 + 0.25)) * mix(0.7, 1.3, rand(i, j, 5))) / 3, path = styles[sh > 0.8 ? 0 : sh > 0.35 ? 1 : 2];
    path.moveTo((x - x0) * S, (z - z0) * S);
    for (let k = 0; k < 3; k++) { const q = g.slope[o] + 1e-6; x -= (g.sx[o] / q) * step; z -= (g.sz[o] / q) * step; path.lineTo((x + ((rand(i, j, 6 + k) - 0.5) * 0.5) / s - x0) * S, (z - z0) * S); o = cellAt(x, z); }
  }
  ctx.strokeStyle = ROCK; ctx.lineCap = 'round';
  [[0.55, 0.6], [0.75, 0.72], [1, 0.82]].forEach(([w, a], k) => { ctx.lineWidth = w * px * mix(0.85, 1, near); ctx.globalAlpha = a; ctx.stroke(styles[k]); });
  ctx.globalAlpha = 1;
}

function lines(ctx, g, x0, z0, s, S, px, minor, snow, plain) {
  const index = minor * 5, sets = [new Path2D(), new Path2D(), new Path2D(), new Path2D()], k = g.cell * S, ox = (g.x - x0) * S, oz = (g.z - z0) * S, curve = k > 2.2 * px, thin = clamp(s / 0.24, 0.8, 1);
  const run = (path, p, a, b) => { // points a..b, rounded through the middles once the cells are big enough to see
    path.moveTo(p[a * 2] * k + ox, p[a * 2 + 1] * k + oz);
    for (let i = a + 1; i < b; i++) { const x = p[i * 2] * k + ox, y = p[i * 2 + 1] * k + oz; if (curve) path.quadraticCurveTo(x, y, (x + p[i * 2 + 2] * k + ox) / 2, (y + p[i * 2 + 3] * k + oz) / 2); else path.lineTo(x, y); }
    path.lineTo(p[b * 2] * k + ox, p[b * 2 + 1] * k + oz);
  };
  contours(g, minor, (level, p, closed) => {
    const n = p.length / 2, major = level % index === 0, path = sets[(level >= snow ? 1 : 0) + (major ? 2 : 0)];
    if (closed) { let len = 0; for (let i = 1; i < n; i++) len += Math.hypot(p[i * 2] - p[i * 2 - 2], p[i * 2 + 1] - p[i * 2 - 1]); if (len * k < 14 * px) return; }
    if (major) return run(path, p, 0, n - 1); if (plain) return;
    let from = -1; // in-between lines stop where a face is so steep that they would run together
    for (let i = 0; i < n; i++) {
      const steep = i < n - 1 && g.slope[Math.min(g.h - 1, Math.round(p[i * 2 + 1])) * g.w + Math.min(g.w - 1, Math.round(p[i * 2]))] > 1.5;
      if (!steep && from < 0) from = i; else if (steep && from >= 0) { if ((i - from) * k > 6 * px) run(path, p, from, i - 1); from = -1; }
    }
    if (from >= 0 && from < n - 1) run(path, p, from, n - 1);
  });
  ctx.lineCap = ctx.lineJoin = 'round';
  sets.forEach((path, i) => { ctx.strokeStyle = i & 1 ? ICE : GROUND; ctx.lineWidth = (i > 1 ? 1.5 : 0.8) * px * thin; ctx.globalAlpha = i > 1 ? 1 : 0.8; ctx.stroke(path); });
  ctx.globalAlpha = 1;
}

/** Points along a flat polyline every `gap` metres, starting half a gap in: visit(x, z, ux, uz). */
function along(p, gap, visit) {
  let next = gap / 2, done = 0;
  for (let i = 2; i < p.length; i += 2) {
    const dx = p[i] - p[i - 2], dz = p[i + 1] - p[i - 1], len = Math.hypot(dx, dz); if (!len) continue;
    for (; next <= done + len; next += gap) { const t = (next - done) / len; visit(p[i - 2] + dx * t, p[i - 1] + dz * t, dx / len, dz / len); }
    done += len;
  }
}

/** Draw square (tx, ty) at S device pixels per metre. `px` is device pixels per CSS pixel. */
export function drawSquare(ctx, world, q) { const span = SQUARE / q.S; drawPart(ctx, world, { ...q, x0: q.tx * span, z0: q.ty * span }); }
/** The same for any square of ground with its corner at (x0, z0). `plain` leaves things out, for a sheet the size of a coin: 1 paths, light rock and thin contours, 2 houses as well. */
export function drawPart(ctx, world, { S, px, minor, snow, x0, z0, plain = 0, race = false }) {
  const N = SQUARE;
  const s = S / px, span = N / S, x1 = x0 + span, z1 = z0 + span, g = sample(world, x0, z0, span, Math.max(20 / s, 24), S);
  ctx.putImageData(base(g, world.size, N, x0, z0, S, snow), 0, 0);
  ctx.save(); ctx.beginPath(); ctx.rect(-x0 * S, -z0 * S, world.size * S, world.size * S); ctx.clip();
  rock(ctx, g, world, x0, z0, span, s, S, px, plain);
  lines(ctx, g, x0, z0, s, S, px, minor, snow, plain);

  const pad = 12 / s, seen = (v) => v.x1 > x0 - pad && v.x0 < x1 + pad && v.z1 > z0 - pad && v.z0 < z1 + pad, near = clamp((s - 0.14) / 0.16, 0, 1);
  const trail = (path, p) => { path.moveTo((p[0] - x0) * S, (p[1] - z0) * S); for (let i = 2; i < p.length; i += 2) path.lineTo((p[i] - x0) * S, (p[i + 1] - z0) * S); };
  const stroke = (list, colour, width, alpha = 1) => { const path = new Path2D(); for (const v of list) if (seen(v)) trail(path, v.p); ctx.strokeStyle = colour; ctx.lineWidth = width * px; ctx.globalAlpha = alpha; ctx.stroke(path); ctx.globalAlpha = 1; };
  const river = mix(2.6, 4, near);
  stroke(world.streams, WATER, mix(0.7, 1, near)); stroke(world.rivers, `rgb(${PAPER})`, river + 1.6); stroke(world.rivers, WATER, river);
  const lakes = new Path2D(); for (const v of world.lakes) if (seen(v)) { trail(lakes, v.p); lakes.closePath(); } ctx.fillStyle = WATER; ctx.fill(lakes);
  world.pistes.forEach((list, grade) => { stroke(list, `rgb(${PAPER})`, mix(3.4, 6.2, near), 0.85); stroke(list, PISTE[grade], mix(1.9, 3.4, near), 0.95); });
  if (race) { // the run while it is on: one strong line, a ring where it starts and an arrow over the edge where it leaves the wall
    stroke(world.race, `rgb(${PAPER})`, 9); stroke(world.race, RACE, 6); const { p } = world.race[0], end = p.length - 2, u = (i) => [(p[i] - x0) * S, (p[i + 1] - z0) * S], [a, b] = u(0), [c, d] = u(end), r = 6.5 * px;
    ctx.lineWidth = 3 * px; ctx.strokeStyle = RACE; ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(a, b, r, 0, 7); ctx.fill(); ctx.stroke();
    const h = Math.atan2(d - (p[end - 3] - z0) * S, c - (p[end - 4] - x0) * S); ctx.save(); ctx.translate(c, d); ctx.rotate(h); ctx.beginPath(); ctx.moveTo(-0.4 * r, -1.9 * r); ctx.lineTo(-0.4 * r, 1.9 * r); ctx.moveTo(0.3 * r, -1.1 * r); ctx.lineTo(1.7 * r, 0); ctx.lineTo(0.3 * r, 1.1 * r); ctx.lineCap = ctx.lineJoin = 'round'; for (const [colour, w] of [['#fff', 7], [RACE, 3.4]]) { ctx.strokeStyle = colour; ctx.lineWidth = w * px; ctx.stroke(); } ctx.restore();
  }
  if (!plain) stroke(world.tracks, INK, mix(0.45, 0.7, near), 0.8); stroke(world.roads, INK, mix(1.2, 1.7, near));

  const houses = new Path2D();
  if (plain < 2) for (const [x, z, cx, cz, a, b] of world.buildings) {
    if (x < x0 - 60 || x > x1 + 60 || z < z0 - 60 || z > z1 + 60) continue;
    const q = Math.hypot(cx, cz) || 1, ux = cx / q, uz = cz / q, A = Math.max(a * S, 1.4 * px), B = Math.max(b * S, 1.1 * px), X = (x - x0) * S, Z = (z - z0) * S;
    houses.moveTo(X - ux * A + uz * B, Z - uz * A - ux * B); houses.lineTo(X + ux * A + uz * B, Z + uz * A - ux * B); houses.lineTo(X + ux * A - uz * B, Z + uz * A + ux * B); houses.lineTo(X - ux * A - uz * B, Z - uz * A + ux * B); houses.closePath();
  }
  ctx.fillStyle = INK; ctx.fill(houses);

  const rail = mix(1.2, 1.7, near), ties = new Path2D(), u = (rail * 1.35) / s; stroke(world.rails, RAIL, rail);
  for (const v of world.rails) if (seen(v)) along(v.p, 9 / s, (x, z, dx, dz) => { ties.moveTo((x - dz * u - x0) * S, (z + dx * u - z0) * S); ties.lineTo((x + dz * u - x0) * S, (z - dx * u - z0) * S); });
  ctx.strokeStyle = RAIL; ctx.lineWidth = rail * 0.6 * px; ctx.lineCap = 'butt'; ctx.stroke(ties);
  const dots = new Path2D(), r = mix(1.6, 2.1, near) * px; stroke(world.lifts, INK, 0.9);
  for (const v of world.lifts) if (seen(v)) along(v.p, mix(12, 16, near) / s, (x, z) => { const X = (x - x0) * S, Z = (z - z0) * S; dots.moveTo(X + r, Z); dots.arc(X, Z, r, 0, 7); });
  ctx.fillStyle = INK; ctx.fill(dots); ctx.restore();
}
