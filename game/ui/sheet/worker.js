// The map sheet's drawing office: prepares the survey data once, then draws squares on request, all away from the game's own thread.
import { drawPart, drawSquare, SQUARE } from './ink.js';
import { centreLines } from './trace.js';
import { pisteRuns } from '../../earth/pistes.js';
import { LINE } from '../../run/course.js';

let world = null;

/** Heights at 4, 8 and 16 m, each softened a little so the contours do not follow survey noise. */
function pyramid(h, n, cell) {
  const levels = [];
  for (let k = 0; k < 3; k++) {
    const soft = new Float32Array(n * n), row = new Float32Array(n * n);
    for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) row[o] = (h[i ? o - 1 : o] + 2 * h[o] + h[i < n - 1 ? o + 1 : o]) / 4;
    for (let j = 0, o = 0; j < n; j++) for (let i = 0; i < n; i++, o++) soft[o] = (row[j ? o - n : o] + 2 * row[o] + row[j < n - 1 ? o + n : o]) / 4;
    levels.push({ h: soft, n, cell }); const m = n / 2, half = new Float32Array(m * m);
    for (let j = 0, o = 0; j < m; j++) for (let i = 0; i < m; i++, o++) { const q = j * 2 * n + i * 2; half[o] = (soft[q] + soft[q + 1] + soft[q + n] + soft[q + n + 1]) / 4; }
    h = half; n = m; cell *= 2;
  }
  return levels;
}

/** One channel test over a bitmap, read in strips so the full picture never exists twice. */
function read(bitmap, size, visit) {
  const strip = 256, c = new OffscreenCanvas(size, strip), x = c.getContext('2d', { willReadFrequently: true });
  for (let top = 0; top < size; top += strip) { x.clearRect(0, 0, size, strip); x.drawImage(bitmap, 0, -top, size, size); const d = x.getImageData(0, 0, size, strip).data; for (let i = 0, o = top * size; i < d.length; i += 4, o++) visit(o, d, i); }
  bitmap.close();
}

function prepare({ heights, n, cell, size, cover, lines, features }) {
  const wood = new Uint8Array(1024 * 1024); read(cover, 1024, (o, d, i) => { wood[o] = d[i]; });
  const side = lines.width, mask = new Uint8Array(side * side); read(lines, side, (o, d, i) => { mask[o] = d[i] > 84 && d[i + 2] < 77 ? 1 : 0; });
  for (let i = side; i < mask.length - side; i++) if (mask[i] === 1 && !mask[i + 1] && mask[i + 2] === 1) mask[i + 1] = 2; else if (mask[i] === 1 && !mask[i + side] && mask[i + 2 * side] === 1) mask[i + side] = 2; // bridge gaps of one pixel
  for (let i = 0; i < mask.length; i++) if (mask[i]) mask[i] = 1;
  for (let i = 0; i < side; i++) mask[i] = mask[(side - 1) * side + i] = mask[i * side] = mask[i * side + side - 1] = 0;
  const shape = (p, m = 1) => { const v = { p, x0: Infinity, z0: Infinity, x1: -Infinity, z1: -Infinity }; for (let i = 0; i < p.length; i += 2) { p[i] *= m; p[i + 1] *= m; v.x0 = Math.min(v.x0, p[i]); v.x1 = Math.max(v.x1, p[i]); v.z0 = Math.min(v.z0, p[i + 1]); v.z1 = Math.max(v.z1, p[i + 1]); } return v; };
  const flat = (list) => Float32Array.from(list.flat()), water = features.water, open = water.filter((w) => !w.poly), isRiver = (w) => w.c === 'river' || (w.n || '').includes('Lütschine');
  const paths = centreLines(mask, side), m = size / side;
  return {
    size, wood, heights: pyramid(heights, n, cell), buildings: features.obbs,
    streams: open.filter((w) => !isRiver(w)).map((w) => shape(flat(w.p))), rivers: open.filter(isRiver).map((w) => shape(flat(w.p))), lakes: water.filter((w) => w.poly).map((w) => shape(flat(w.p))),
    roads: paths.filter((l) => l.wide > 0.5).map((l) => shape(l.pts, m)), tracks: paths.filter((l) => l.wide <= 0.5).map((l) => shape(l.pts, m)),
    pistes: [0, 1, 2].map((grade) => pisteRuns().filter((r) => r.grade === grade).map((r) => shape(flat(r.line)))),
    race: [shape(flat(LINE.slice(0, -9).filter((_, i, all) => i % 3 === 0 || i === all.length - 1).map(([x, z]) => [x, z])))],
    rails: features.rail.map((p) => shape(flat(p))), lifts: features.aerial.map((a) => shape(flat(a.p.length > 8 ? [a.p[0], a.p[a.p.length - 1]] : a.p))),
  };
}

self.onmessage = ({ data: m }) => {
  const t = performance.now();
  if (m.type === 'world') { world = prepare(m); self.postMessage({ type: 'ready', ms: performance.now() - t }); return; }
  const canvas = new OffscreenCanvas(SQUARE, SQUARE); (m.type === 'part' ? drawPart : drawSquare)(canvas.getContext('2d', { alpha: false }), world, m);
  const bitmap = canvas.transferToImageBitmap(); self.postMessage({ ...m, bitmap, ms: performance.now() - t }, [bitmap]);
};
