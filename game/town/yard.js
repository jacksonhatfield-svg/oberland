// The station yard in Lauterbrunnen: parking bays, a planted strip with trees, and a walk along the retaining wall above the river.
import { PAINT, STEEL, STONE, PAVING, FLOWERS } from '../kit.js';
import { YARD } from '../transit/site.js';
import { bench, bin, lamp, iron, slab } from './furniture.js';

const { x0, x1, z0, z1, y: Y, wall: [w0, w1] } = YARD, WALK = 6.6, HUES = [0x9b2a22, 0xd8d9d6, 0x2f4f6b, 0x20262a, 0xb9bdbf, 0x3f5b46, 0xc9a24a, 0x6d7478, 0xe6e2d6, 0x7a2f3a];

/** A parked car, nose along +z. shape: 0 hatchback, 1 estate, 2 van. */
function car(k, hue, shape) {
  const L = [1.95, 2.2, 2.3][shape], belt = [0.92, 0.94, 1.1][shape], top = [1.46, 1.48, 1.95][shape], nose = L - [0.95, 1.1, 0.55][shape], back = -L + [0.1, 0.08, 0.05][shape], body = [PAINT, hue, { rough: 0.3 }], dark = [PAINT, 0x16191b, { rough: 0.7, snow: false }], glass = [PAINT, 0x1c262b, { rough: 0.1, snow: false }];
  // the body in cross sections: z, sill, waist and shoulder heights, half width
  const ring = ([z, lo, mid, hi, w]) => [[w * 0.93, lo, z], [w, mid, z], [w * 0.93, hi, z], [-w * 0.93, hi, z], [-w, mid, z], [-w * 0.93, lo, z]], rings = [[-L, 0.42, 0.6, belt - 0.1, 0.76], [-L + 0.12, 0.27, 0.6, belt, 0.86], [nose, 0.25, 0.6, belt, 0.88], [L - 0.35, 0.27, 0.55, belt - 0.16, 0.85], [L - 0.04, 0.34, 0.52, belt - 0.3, 0.74]].map(ring);
  k.mat(...body); for (let i = 1; i < rings.length; i++) for (let j = 0; j < 5; j++) k.quad(rings[i][j], rings[i - 1][j], rings[i - 1][j + 1], rings[i][j + 1]);
  const a = rings[0], b = rings[rings.length - 1]; k.quad(a[2], a[3], a[4], a[1]).quad(a[1], a[4], a[5], a[0]).quad(b[1], b[4], b[3], b[2]).quad(b[0], b[5], b[4], b[1]);
  // the cabin: glass all round, pillars and roof over it
  const f = nose - (top - belt) * [1.25, 1.25, 0.6][shape], r = back + [0.42, 0.22, 0.08][shape], W = 0.8, w = 0.64 + (shape === 2 ? 0.1 : 0), low = [[W, belt, nose], [-W, belt, nose], [-W, belt, back], [W, belt, back]], up = [[w, top, f], [-w, top, f], [-w, top, r], [w, top, r]];
  k.mat(...glass); for (let i = 0; i < 4; i++) { const j = (i + 1) % 4; k.quad(low[j], low[i], up[i], up[j]); }
  k.mat(...body).quad(up[0], up[3], up[2], up[1]); for (let i = 0; i < 4; i++) k.beam(low[i], up[i], 0.09); for (const s of [-1, 1]) { k.beam([s * w, top - 0.01, f], [s * w, top - 0.01, r], 0.09, 0.07); const m = (f + r) / 2 + 0.1; k.beam([s * (W + 0.01), belt, m], [s * (w + 0.01), top, m], 0.1, 0.05); if (shape === 2) k.quad(...(s > 0 ? [[W + 0.02, belt, m], [W + 0.02, belt, back], [w + 0.02, top, r], [w + 0.02, top, m]] : [[-W - 0.02, belt, back], [-W - 0.02, belt, m], [-w - 0.02, top, m], [-w - 0.02, top, r]])); }
  for (const z of [-L + 0.78, L - 0.82]) for (const s of [-1, 1]) k.mat(...dark).tube([s * 0.62, 0.31, z], [s * 0.89, 0.31, z], 0.31, 0.31, 12).mat(STEEL, 0xa8adb0, { rough: 0.4, snow: false }).tube([s * 0.88, 0.31, z], [s * 0.9, 0.31, z], 0.19, 0.17, 9);
  k.mat(...dark).box(0, 0.3, 0, 1.5, 0.12, L * 2 - 0.5).box(0, 0.5, L - 0.03, 0.9, 0.12, 0.05); for (const s of [-1, 1]) k.box(s * 0.95, belt + 0.06, nose - 0.25, 0.16, 0.12, 0.1).mat(PAINT, 0xdfe6e8, { rough: 0.15, snow: false }).box(s * 0.56, belt - 0.33, L - 0.08, 0.3, 0.13, 0.1).mat(PAINT, 0x8f1410, { rough: 0.25, snow: false }).box(s * 0.62, belt - 0.22, -L + 0.03, 0.16, 0.2, 0.08).mat(...dark);
  k.mat(PAINT, 0xe8e6de, { rough: 0.5, snow: false }).box(0, 0.42, L, 0.42, 0.1, 0.03).box(0, 0.56, -L - 0.005, 0.42, 0.11, 0.03);
}

/** Trees that stand in the yard, for the planting: x, z, height. */
export const YARD_TREES = [0.14, 0.38, 0.62, 0.86].map((f, i) => [x1 - WALK - 1.1, z0 + (z1 - z0) * f, [6.4, 7.2, 5.9, 6.8][i]]);

export function stationYard(B, fit) {
  const k = B.detailAt((x0 + x1) / 2, (z0 + z1) / 2).kit, deck = (a, b, c, d) => fit.floor(k, [[a, Y, c], [b, Y, c], [b, Y, d], [a, Y, d]]), line = (x, z, w, d) => k.box(x, Y + 0.008, z, w, 0.012, d), edge = x1 - WALK, green = edge - 2.2; k.at(0, 0, 0);
  k.mat(STONE, 0x57564f, { rough: 1 }).box((x0 + edge) / 2, Y - 0.4, (z0 + z1) / 2, edge - x0, 0.8, z1 - z0); k.mat(PAVING, 0x9a958b, { rough: 0.9 }).box((edge + x1) / 2, Y - 0.5, (w0 + z1) / 2, WALK, 1.0, z1 - w0); deck(x0, x1, z0, z1); deck(edge, x1, w0, z0);
  // bays on both sides of the lane, which runs out into the road at the far end
  const rows = [[x0 + 2.4, 1, z1 - 11], [green - 2.55, -1, z1 - 4]], pitch = 2.55; let n = 0;
  for (const [x, turn, end] of rows) {
    const from = z0 + 1.2, count = Math.floor((end - from) / pitch); k.at(0, 0, 0).mat(PAINT, 0xdedbd0, { rough: 0.9, snow: false }); for (let i = 0; i <= count; i++) line(x, from + i * pitch, 4.8, 0.11);
    for (let i = 0; i < count; i++) { const r = Math.abs(Math.sin((i + 1) * 91.7 + turn * 3.1) * 4375.8) % 1; if (r < 0.42) continue; const z = from + (i + 0.5) * pitch, nose = r > 0.62 ? -turn : turn, shape = r > 0.95 ? 2 : r > 0.75 ? 1 : 0, yaw = nose * Math.PI / 2 + (r - 0.7) * 0.06; k.at(x + (r - 0.7) * 0.4, Y + 0.01, z, yaw); car(k, HUES[n++ % HUES.length], shape);
      for (const [a, b] of [[[-0.9, -2.1], [0.9, -2.1]], [[0.9, -2.1], [0.9, 2.1]], [[0.9, 2.1], [-0.9, 2.1]], [[-0.9, 2.1], [-0.9, -2.1]]]) fit.wall(k, a, b, 0, 1.3); fit.floors.push([[-0.8, -2], [0.8, -2], [0.8, 2], [-0.8, 2]].map(([u, v]) => { const c = Math.cos(yaw), s = Math.sin(yaw); return [k.o[0] + u * c + v * s, Y + 1.4, k.o[2] - u * s + v * c]; })); }
  }
  // the planted strip, its kerbs and its flowers
  k.at(0, 0, 0).mat(...slab); for (const [x, za, zb] of [[green, z0, z1 - 3], [edge, z0, z1 - 3], [x0 - 0.08, z0, z1 - 10]]) k.box(x, Y - 0.2, (za + zb) / 2, 0.16, 0.66, zb - za); for (const z of [z0 + 0.08, z1 - 3.08]) k.box((green + edge) / 2, Y - 0.2, z, 2.2, 0.66, 0.16);
  k.mat(STONE, 0x2c2a1c, { rough: 1 }).box((green + edge) / 2, Y - 0.2, (z0 + z1 - 3) / 2, 2.05, 0.6, z1 - z0 - 3.2); const beds = YARD_TREES.map(([, z]) => z); beds.forEach((z, i) => { const a = i ? (beds[i - 1] + z) / 2 : null; if (a !== null) k.mat(FLOWERS, [0xd8304a, 0xe8b23a, 0xf0e6e0][i % 3], { rough: 0.95 }).tube([(green + edge) / 2, Y + 0.18, a - 2.6], [(green + edge) / 2, Y + 0.18, a + 2.6], 0.5, 0.5, 7); });
  // the wall: dressed stone, a coping, and a rail to lean on
  const wide = w1 - w0, mid = (w0 + w1) / 2; k.mat(STONE, 0x7d7a72, { rough: 0.95 }).box(x1 + 0.2, Y - 4, mid, 0.5, 8.9, wide).mat(STONE, 0xa39c8f, { rough: 0.9 }).box(x1 + 0.2, Y + 0.5, mid, 0.62, 0.12, wide + 0.1); k.mat(...iron); for (let z = w0 + 0.3; z < w1; z += 2.05) k.box(x1 + 0.2, Y + 0.82, z, 0.05, 0.6, 0.05); for (const h of [0.84, 1.1]) k.box(x1 + 0.2, Y + h, mid, 0.05, 0.05, wide - 0.4);
  k.mat(STONE, 0x55534d, { rough: 1 }); for (let h = 1; h < 8; h++) k.box(x1 + 0.451, Y + 0.4 - h * 0.95, mid, 0.01, 0.035, wide);
  for (let z = w0 + 5; z < w1 - 2; z += 6.8) k.mat(STONE, 0x716e67, { rough: 0.95 }).box(x1 + 0.6, Y - 4, z, 0.5, 8.4, 0.9); fit.wall(k, [x1 + 0.1, w0], [x1 + 0.1, w1], -6, Y + 1.1);
  for (const [f, what] of [[0.2, 0], [0.45, 1], [0.72, 0], [0.9, 1]]) { const z = z0 + (z1 - z0) * f; k.at(x1 - 1.0, Y, z, -Math.PI / 2); if (what) { bench(k, 0, 0.45); } else { bench(k, 0, 0.45); bin(k, 1.4, 0.4); } k.at(edge + 0.5, Y, z + 3.4, Math.PI / 2); lamp(k, fit, 0, 0, 4.1, 1.2); }
  k.at(x0 - 0.5, Y, z1 - 11.4, Math.PI).mat(...iron).tube([0, -0.6, 0], [0, 2.5, 0], 0.035, 0.035, 8).mat(PAINT, 0x1f4f9b, { rough: 0.5, snow: false }).box(0, 2.25, 0.03, 0.62, 0.62, 0.03).mat(PAINT, 0xf2f0ea, { rough: 0.5, snow: false }).box(-0.1, 2.25, 0.048, 0.08, 0.42, 0.01).box(0.02, 2.42, 0.048, 0.2, 0.08, 0.01).box(0.02, 2.24, 0.048, 0.2, 0.08, 0.01).box(0.12, 2.33, 0.048, 0.08, 0.2, 0.01); k.at(0, 0, 0);
}
