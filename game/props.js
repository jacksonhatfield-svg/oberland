// What fills the space between houses: balconies, wood stacks, benches, lamps that come on at dusk, field fences and yellow hiking signs.
import * as THREE from 'three';
import { batch } from './horizon.js';
import { patchLit } from './lighting.js';
import { PAINT, STEEL, TIMBER, STONE, SLATS, LOGS, LAMP, ROCK, PAVING, FLOWERS } from './kit.js';
import { Fittings } from './town/furniture.js';
import { busStops } from './town/stops.js';
import { stationYard } from './town/yard.js';
import { PLACES } from './places.js';
import { laid, nearWay } from './ways.js';
import { furnishStreets } from './town/street.js';
import { furnishField } from './town/field.js';

const VILLAGES = [[3300, 5700, 900], [4500, 1450, 900], [5560, 700, 1000], [3290, 7200, 560], [4030, 7300, 560], [4500, 2500, 700]]; // centre and extent
const BLOOMS = [0xc8102e, 0xd8304a, 0xe86a8a, 0xf0e6e0, 0xb03070];
const TIMBERS = [0x3a2315, 0x4d2e19, 0x6b4526, 0x7a5432];
const hash = (a, b = 0) => { const s = Math.sin(a * 12.9898 + b * 78.233) * 43758.5453; return s - Math.floor(s); };

/** The road mask around (cx, cz): road(x, z) is 0..255 there, 0 outside the window and on rails. */
export function roadMap(T, cx, cz, across) {
  const N = Math.sqrt(T.roads.length), px = N / T.size, mask = T.roads, n = Math.round(across * px), x0 = Math.max(0, Math.round((cx - across / 2) * px)), z0 = Math.max(0, Math.round((cz - across / 2) * px));
  return { px, n, x0, z0, road: (x, z) => { const i = Math.floor(x * px), j = Math.floor(z * px); return i < x0 || j < z0 || i >= x0 + n || j >= z0 + n || i >= N || j >= N ? 0 : mask[j * N + i]; } };
}

export function* addVillageProps(B, storey) {
  const fit = (B.fit = new Fittings()); dressWalls(B, storey); yield; doorways(B); yield; ornaments(B, storey, fit.paint); shopFronts(B, fit.art); yield; B.stops = busStops(B, fit); stationYard(B, fit); yield; dressGround(B); yield;
  for (const [x, z, size] of VILLAGES) { alongRoads(B, x, z, size, fit.lamps); yield; } furnishStreets(B); furnishField(B); B.group.add(addSigns(B));
}

/** Balconies on the sunny gable, firewood under the eaves, a bench by the door. */
function dressWalls(B, storey) {
  const best = new Map(), T = B.terrain;
  B.walls.forEach((w, i) => {
    if (w.sort !== 0 || w.hgt < 5.2 || w.hgt > 17 || w.W < 4.5 || w.W > 24) return;
    const mx = w.x + w.tx * w.W / 2, mz = w.z + w.tz * w.W / 2, view = (T.height(mx, mz) - T.height(mx + w.nx * 25, mz + w.nz * 25)) / 25;
    const score = view * 2 + w.nz * 0.5 + (w.pk > Math.max(w.l, w.r) + 0.5 ? 0.5 : 0) + hash(i) * 0.2, b = best.get(w.b); if (!b || score > b.score) best.set(w.b, { score, w });
  });
  for (const { w } of best.values()) {
    const h1 = hash(w.b, 1), tone = TIMBERS[Math.floor(h1 * 4)], k = B.detailAt(w.x, w.z).kit; if (hash(w.b, 2) > 0.82) continue;
    const yaw = Math.atan2(w.nx, w.nz), half = w.W / 2 - 0.35, deep = 1.15;
    if (B.occupied(w.x + w.tx * w.W / 2 + w.nx * 1.6, w.z + w.tz * w.W / 2 + w.nz * 1.6, 0.3, w.b)) continue;
    for (let f = B.shops.includes(w) ? 2 : 1; f < 4; f++) { // the ground floor of a shop needs its sign and awning clear
      const y = f * storey; if (Math.max(w.gl, w.gr) > y - 1.7 || Math.min(w.l, w.r) < y + 2.0 && w.pk < y + 3.4) continue;
      // on a gable the deck is only as wide as the roof above leaves standing room
      const room = (top) => Math.min(1, Math.max(0, (w.pk - (y + 2.1)) / Math.max(0.01, w.pk - top))), hw = Math.min(w.l, w.r) >= y + 2.1 ? half : Math.min(half, room(Math.min(w.l, w.r)) * w.W / 2 - 0.3); if (hw < 1.4) continue;
      k.at(w.x + w.tx * w.W / 2, w.datum + y, w.z + w.tz * w.W / 2, yaw);
      k.mat(TIMBER, tone, { rough: 0.9 }); k.box(0, -0.08, deep / 2, hw * 2, 0.12, deep); k.box(0, 0.98, deep - 0.04, hw * 2 + 0.08, 0.07, 0.14);
      for (const s of [-1, 1]) { k.box(s * hw, 0.98, deep / 2, 0.1, 0.07, deep); k.box(s * (hw - 0.05), 0.45, deep - 0.05, 0.11, 1.0, 0.11); }
      for (let x = -hw + 0.4; x <= hw - 0.3; x += Math.max(1.8, (hw * 2 - 0.8) / Math.max(1, Math.round((hw * 2 - 0.8) / 2.4)))) { k.box(x, -0.22, deep * 0.45, 0.13, 0.17, deep * 0.9); k.beam([x, -0.95, 0.05], [x, -0.26, deep * 0.72], 0.1); }
      w.balcony = true; const style = Math.floor(hash(w.b, 3) * 5), rail = deep - 0.03;
      if (style > 3) { k.mat(SLATS, tone, { rough: 0.9, snow: false }); k.box(0, 0.48, rail, hw * 2 - 0.1, 0.86, 0.035); for (const s of [-1, 1]) k.box(s * (hw - 0.03), 0.48, deep / 2, 0.035, 0.86, deep - 0.1); }
      else { k.cut(tone, style, [-hw, rail], [hw, rail], 0.06, 0.9); for (const s of [-1, 1]) k.cut(tone, style, [s * (hw - 0.03), 0], [s * (hw - 0.03), rail], 0.06, 0.9); }
      if (hash(w.b, 4) < 0.6 && w.datum < T.snowLine - 60) { const small = B.detailAt(w.x, w.z).fine, n = Math.max(1, Math.floor(hw * 2 / 1.5)), hue = BLOOMS[Math.floor(hash(w.b, 5) * BLOOMS.length)]; small.at(w.x + w.tx * w.W / 2, w.datum + y, w.z + w.tz * w.W / 2, yaw); // geraniums along the rail
        for (let i = 0; i < n; i++) { const c = (i - (n - 1) / 2) * hw * 2 / n, half = hw / n - 0.12; small.mat(TIMBER, 0x5a3a22, { rough: 0.9, snow: false }).box(c, 0.86, deep + 0.13, half * 2, 0.17, 0.2).mat(FLOWERS, hue, { rough: 0.9, snow: false }).tube([c - half, 1.0, deep + 0.15], [c + half, 1.0, deep + 0.15], 0.17, 0.17, 6).tube([c - half * 0.9, 0.84, deep + 0.24], [c + half * 0.9, 0.84, deep + 0.24], 0.1, 0.1, 5); } }
    }
  }
  B.walls.forEach((w, i) => {
    if (w.sort !== 0 || w.W < 5 || B.shops.includes(w) || w.hgt > 13 || Math.abs(w.gl - w.gr) > w.W * 0.12) return;
    const r = hash(i, 5), len = 1.4 + hash(i, 6) * 2, at = r < 0.5 ? 0.6 + len / 2 : w.W - 0.6 - len / 2, g = w.gl + (w.gr - w.gl) * at / w.W, x = w.x + w.tx * at, z = w.z + w.tz * at, yaw = Math.atan2(w.nx, w.nz);
    if (r > 0.24 && r < 0.86 || g < -0.6 || g > 1.2 || B.occupied(x + w.nx * 0.8, z + w.nz * 0.8, 0.2, w.b)) return;
    const k = B.detailAt(w.x, w.z).small; k.at(x, w.datum + g, z, yaw);
    if (r < 0.13 || r > 0.93) { const h = 1.0 + hash(i, 7) * 0.7; k.mat(LOGS, 0x8c6a45, { rough: 0.95, snow: false }).box(0, h / 2 - 0.1, 0.27, len, h + 0.2, 0.44); k.mat(TIMBER, 0x5c4a3a, { rough: 0.9 }).box(0, h + 0.05, 0.32, len + 0.3, 0.05, 0.66); }
    else bench(k, 0.42);
  });
}

/** At every front door a stone step, a lamp, a little roof on brackets where no balcony shelters it, and what people leave there; and a pipe from the gutter down each house. */
function doorways(B) {
  const T = B.terrain, snowy = (y) => y > T.snowLine - 60;
  for (const w of B.walls) {
    if (w.sort !== 0) continue; const h = (n) => hash(w.b, 70 + n), yaw = Math.atan2(w.nx, w.nz), k = B.detailAt(w.x, w.z).fine;
    if (w.W > 4 && Math.abs(w.l - w.r) < 0.3 && w.pk < Math.max(w.l, w.r) + 0.15 && w.l > 4 && hash(w.b, Math.round(w.nx * 9)) < 0.6) { const u = h(1) < 0.5 ? 0.16 : w.W - 0.16, g = w.gl + (w.gr - w.gl) * u / w.W; k.at(w.x + w.tx * u, w.datum, w.z + w.tz * u, yaw).mat(STEEL, h(2) < 0.45 ? 0x7a5a44 : 0x7f8586, { rough: 0.45, snow: false }).tube([0, g - 0.1, 0.09], [0, w.l - 0.75, 0.09], 0.045, 0.045, 6, false).tube([0, w.l - 0.77, 0.09], [0, w.l - 0.2, 0.72], 0.045, 0.045, 6, false); }
    if (!(w.door > 0)) continue; const g = w.gl + (w.gr - w.gl) * w.door / w.W, x = w.x + w.tx * w.door, y = w.datum + g, z = w.z + w.tz * w.door, foot = (a, d) => T.height(x + w.nz * a + w.nx * d, z - w.nx * a + w.nz * d) - y; if (B.occupied(x + w.nx, z + w.nz, 0.1, w.b)) continue;
    k.at(x, y, z, yaw).mat(STONE, 0x8f8a80, { rough: 0.9 }); const drop = foot(0, 1.1), steps = Math.min(4, Math.max(1, Math.round(-drop / 0.17))); for (let i = 0; i < steps; i++) k.box(0, 0.05 - i * 0.17 - 0.2, 0.45 + i * 0.15, 1.5 + i * 0.12, 0.4, 0.9 + i * 0.3);
    if (w.front) continue; const tone = TIMBERS[Math.floor(h(3) * 4)], lampAt = h(4) < 0.5 ? 0.78 : -0.78;
    k.mat(STEEL, 0x23282b, { rough: 0.6, snow: false }).box(lampAt, 2.0, 0.07, 0.06, 0.06, 0.14).box(lampAt, 2.02, 0.15, 0.17, 0.03, 0.17).mat(LAMP, 0xf6ead2, { snow: false }).box(lampAt, 1.9, 0.15, 0.11, 0.2, 0.11);
    if (!w.balcony && w.hgt < 13 && h(5) < 0.8) { k.mat(TIMBER, tone, { rough: 0.9, snow: false }); for (const e of [-0.86, 0.86]) k.beam([e, 1.72, 0.03], [e, 2.3, 0.72], 0.09).beam([e, 2.42, 0], [e, 2.27, 1.0], 0.1); k.box(0, 2.24, 0.98, 2.0, 0.12, 0.05).mat(SLATS, 0x6b5a4a, { rough: 0.9 }).beam([0, 2.55, 0.0], [0, 2.32, 1.12], 2.1, 0.06); }
    const side = -Math.sign(lampAt), a = side * 0.98, d = 0.42, up = foot(a, d); if (Math.abs(up) > 0.4) continue;
    if (h(6) < 0.45) k.mat(STONE, 0x8a5238, { rough: 0.9 }).tube([a, up - 0.05, d], [a, up + 0.34, d], 0.14, 0.2, 9).mat(snowy(y) ? ROCK : FLOWERS, snowy(y) ? 0x2c4a22 : BLOOMS[Math.floor(h(7) * 5)], { rough: 0.95 }).tube([a, up + 0.3, d], [a, up + (snowy(y) ? 1.0 : 0.62), d], 0.25, snowy(y) ? 0.04 : 0.14, 8);
    else if (snowy(y)) for (let i = 0, n = 1 + Math.floor(h(8) * 3); i < n; i++) { const hue = [0xb5342a, 0x2a5f8f, 0xd9a62e, 0xe8e4da, 0x2f6b4f][Math.floor(hash(w.b, 80 + i) * 5)], c = a + i * side * 0.26; for (const e of [-0.05, 0.05]) k.mat(PAINT, hue, { rough: 0.35, snow: false }).beam([c + e, up, 0.34], [c + e, up + 1.68, 0.05], 0.08, 0.018); } // skis against the wall
  }
}

/** Free wall between two rows of windows, as high as it goes at u: the middle of the gap, or null. */
function gapAbove(w, u, half, high, storey) {
  const top = (x) => (x < w.up ? w.l + (w.pk - w.l) * x / w.up : w.pk + (w.r - w.pk) * (x - w.up) / (w.W - w.up)), room = Math.min(top(u - half), top(u + half)) - high / 2 - 0.35, s = Math.floor((room - 0.15) / storey); return s < 1 ? null : s * storey + 0.15;
}
/** The year a house was built, a rhyme cut into the beam, a sundial on a wall that sees the sun. */
function ornaments(B, storey, paint) {
  const done = new Set(), put = (w, name, u, y, width) => { done.add(w.b); paint.push({ name, x: w.x + w.tx * u + w.nx * 0.03, y: w.datum + y, z: w.z + w.tz * u + w.nz * 0.03, yaw: Math.atan2(w.nx, w.nz), w: width, snow: false }); };
  for (const w of B.walls) {
    if (w.sort !== 0 || w.hgt > 17 || w.W < 5.5 || done.has(w.b) || w.pk < Math.max(w.l, w.r) + 0.8 || !VILLAGES.some(([x, z, s]) => Math.abs(w.x - x) < s / 2 && Math.abs(w.z - z) < s / 2) || B.occupied(w.x + w.tx * w.W / 2 + w.nx * 3, w.z + w.tz * w.W / 2 + w.nz * 3, 0.5, w.b)) continue;
    const r = hash(w.b, 90), kind = r < 0.14 ? ['carved_house', 3.6, 0.45] : r < 0.24 ? ['paint_year', 1.0, 0.7] : r < 0.31 && w.nz > 0.3 ? ['paint_sundial', 1.25, 1.25] : null; if (!kind || w.balcony && r < 0.14) continue;
    const y = gapAbove(w, w.up, kind[1] / 2, kind[2], storey); if (y !== null && w.up > kind[1] / 2 + 0.3 && w.W - w.up > kind[1] / 2 + 0.3) put(w, kind[0], w.up, y, kind[1]);
  }
}

const TRADES = [['bakery', 'bakery'], ['cafe', 'cafe'], ['cheese', 'cheese'], ['sport'], ['steinbock', 'steinbock'], ['kiosk'], ['chemist', 'chemist'], ['grocer'], ['edelwyss', 'edelwyss'], ['hotel', 'hotel'], ['carver'], ['books', 'books'], ['butcher'], ['watchmaker', 'watchmaker'], ['fondue', 'fondue']], CLOTHS = [0x8c2f24, 0x2f5a44, 0xc9b88f, 0x2e4a66, 0xb9862f]; // sign on the front, sign on a bracket

/** Shops on the street: a painted board with the name, a sign on an iron arm, an awning or lamps over the window, a step at the kerb and something out on the pavement. */
function shopFronts(B, art) {
  const inTown = new Map();
  B.shops.forEach((w) => {
    const h = (n) => hash(w.b, 40 + n), k = B.detailAt(w.x, w.z), yaw = Math.atan2(w.nx, w.nz), mid = w.W / 2, x = w.x + w.tx * mid, z = w.z + w.tz * mid, wide = Math.min(w.W - 0.5, 9), cloth = CLOTHS[Math.floor(h(2) * CLOTHS.length)];
    const town = Math.round(w.x / 1200) + '|' + Math.round(w.z / 1200), i = inTown.get(town) || 0; inTown.set(town, i + 1); const [front, hang] = TRADES[(i * 4 + Math.floor(w.x / 1200)) % TRADES.length]; // no trade twice in one village before all have had their turn
    const n = [w.nx, w.nz], t = [w.nz, -w.nx], y = w.datum; // the wall runs along -t: +x of the local frame is t
    k.kit.at(x, y, z, yaw).mat(TIMBER, 0x33241a, { rough: 0.8 }).box(0, 2.58, 0.05, wide, 0.5, 0.1).box(0, 2.85, 0.09, wide + 0.1, 0.05, 0.2);
    art.push({ name: `front_${front}`, x: x + n[0] * 0.105, y: y + 2.58, z: z + n[1] * 0.105, yaw, w: Math.min(3.0, wide - 0.2), glow: 0.9, snow: false });
    if (hang) { const e = (h(8) < 0.5 ? -1 : 1) * (wide / 2 - 0.05), px = x + t[0] * e, pz = z + t[1] * e; k.small.at(px, y, pz, yaw).mat(STEEL, 0x1d1f21, { rough: 0.6 }).beam([0, 3.76, 0], [0, 3.76, 1.12], 0.035).beam([0, 3.25, 0.02], [0, 3.74, 0.62], 0.025).tube([0, 3.76, 1.12], [0, 3.84, 1.18], 0.04, 0.01, 6).box(0, 3.5, 0.01, 0.07, 0.62, 0.03); art.push({ name: `hang_${hang}`, x: px + n[0] * 0.62, y: y + 3.34, z: pz + n[1] * 0.62, yaw: yaw + Math.PI / 2, w: 0.82, back: true, glow: 0.6, snow: false }); }
    if (h(4) < 0.62) for (let s = 0, m = Math.max(1, Math.round(wide / 3.2)), each = wide / m; s < m; s++) { // striped cloth on a folding frame
      const c = -wide / 2 + (s + 0.5) * each, bands = 7, bw = (each - 0.3) / bands;
      for (let b = 0; b < bands; b++) { const u0 = c - (each - 0.3) / 2 + b * bw, u1 = u0 + bw, A = [u0, 2.36, 0.1], C = [u1, 2.36, 0.1], D = [u1, 1.98, 1.15], E = [u0, 1.98, 1.15]; k.kit.mat(PAINT, b % 2 ? 0xe6dfcd : cloth, { rough: 0.9, snow: false }).quad(E, D, C, A).quad(A, C, D, E).quad([u0, 1.80, 1.16], [u1, 1.80, 1.16], D, E); }
      k.small.at(x, y, z, yaw).mat(STEEL, 0x3a3d3f, { snow: false }); for (const e of [-1, 1]) k.small.beam([c + e * (each / 2 - 0.2), 1.75, 0.05], [c + e * (each / 2 - 0.2), 1.98, 1.13], 0.025);
    }
    k.small.at(x, y, z, yaw).mat(STEEL, 0x26282a, { snow: false }); for (const e of [-0.34, 0.34]) { k.small.beam([e * wide, 2.9, 0.02], [e * wide, 2.98, 0.42], 0.03).mat(LAMP, 0xf6ead2, { snow: false }).box(e * wide, 2.93, 0.42, 0.16, 0.07, 0.12).mat(STEEL, 0x26282a, { snow: false }); }
    const foot = (u, d) => B.terrain.height(x + t[0] * u + n[0] * d, z + t[1] * u + n[1] * d) - y;
    // a board with the day's offer, and tubs of box trees either side
    if (h(5) < 0.55) { const a = (h(6) - 0.5) * (wide - 2); k.small.at(x, y + foot(a, 1.55), z, yaw).mat(TIMBER, 0x4a3320, { snow: false }); for (const e of [-1, 1]) k.small.beam([a, 0.0, 1.55 + e * 0.24], [a, 0.98, 1.55], 0.62, 0.03); k.small.mat(PAINT, 0x1b1f1d, { rough: 0.9, snow: false }).beam([a, 0.12, 1.55 + 0.232], [a, 0.90, 1.55 + 0.04], 0.5, 0.03); }
    for (const e of [-1, 1]) if (h(7 + e) < 0.7) { const a = e * (wide / 2 - 0.1); k.small.at(x, y + foot(a, 0.42), z, yaw).mat(TIMBER, 0x6a4a2c).box(a, 0.24, 0.42, 0.46, 0.5, 0.46).mat(ROCK, 0x2c4a22, { rough: 0.95 }).tube([a, 0.46, 0.42], [a, 1.15, 0.42], 0.24, 0.10, 7); }
  });
}

/** Slabs along the foot of the walls, and behind some houses a kitchen garden: beds, a clipped hedge and a low fence. */
function dressGround(B) {
  const T = B.terrain, gardens = new Set();
  for (const w of B.walls) {
    if (w.sort !== 0 || w.hgt < 5.2 || w.hgt > 20 || w.W < 4 || w.W > 30 || Math.abs(w.gl - w.gr) > w.W * 0.14 || Math.abs(w.gl) > 1.4 || !VILLAGES.some(([x, z, s]) => Math.abs(w.x - x) < s / 2 && Math.abs(w.z - z) < s / 2)) continue;
    const k = B.detailAt(w.x, w.z).small, street = B.shops.includes(w), deep = street ? 2.6 : 1.1 + 0.5 * hash(w.b, 60), n = Math.max(1, Math.round(w.W / 2.2)), at = (u, d) => { const x = w.x + w.tx * u + w.nx * d, z = w.z + w.tz * u + w.nz * d; return [x, T.height(x, z) + (d > 0.5 ? -0.03 : 0.07), z]; }; // the far edge dips into the turf
    if (B.occupied(...at(w.W / 2, deep).filter((_, i) => i !== 1), 0.1, w.b)) continue;
    k.at(0, 0, 0).mat(PAVING, street ? 0x8d8880 : 0x7d776c, { rough: 0.9 });
    for (let i = 0; i < n; i++) { const a = at(w.W * i / n, -0.1), b = at(w.W * (i + 1) / n, -0.1), c = at(w.W * (i + 1) / n, deep), d = at(w.W * i / n, deep); k.quad(a, b, c, d); }
    if (street || gardens.has(w.b) || w.W < 6 || w.nz < 0.1 || hash(w.b, 61) > 0.42) continue;
    const wide = Math.min(w.W - 1, 7), long = 4.2, c = at(w.W / 2, deep + 0.5 + long / 2); if (B.occupied(c[0], c[2], 2.4, w.b) || T.canopyAt(c[0], c[2]) > 0.3) continue;
    const g = [-1, 1].flatMap((i) => [0, 1].map((j) => at(w.W / 2 + i * wide / 2, deep + 0.5 + j * long)[1])); if (Math.max(...g) - Math.min(...g) > 1.1) continue; gardens.add(w.b);
    const post = (u, d) => at(w.W / 2 + u, deep + 0.5 + d); k.mat(TIMBER, 0x8a7a66, { rough: 0.95 });
    const run = [[-wide / 2, 0], [-wide / 2, long], [wide / 2, long], [wide / 2, 0]]; for (let e = 0; e < 3; e++) { const [a0, b0] = run[e], [a1, b1] = run[e + 1], m = Math.max(2, Math.round(Math.hypot(a1 - a0, b1 - b0) / 0.34)); let last = null; for (let i = 0; i <= m; i++) { const p = post(a0 + (a1 - a0) * i / m, b0 + (b1 - b0) * i / m); k.beam([p[0], p[1] - 0.15, p[2]], [p[0], p[1] + 0.72, p[2]], 0.055, 0.03); if (i % 4 === 0 || i === m) { if (last) k.beam([last[0], last[1] + 0.5, last[2]], [p[0], p[1] + 0.5, p[2]], 0.03, 0.05); last = p; } } }
    const yaw = Math.atan2(w.nx, w.nz), beds = Math.floor((wide - 0.8) / 1.5);
    for (let i = 0; i < beds; i++) { // earth in planks, and rows of whatever grows
      const p = post((i - (beds - 1) / 2) * 1.5, long * 0.52); k.at(p[0], p[1], p[2], yaw).mat(TIMBER, 0x6b5238, { rough: 0.95 }).box(0, 0.02, 0, 1.05, 0.34, 2.9).mat(ROCK, 0x33261a, { rough: 1 }).box(0, 0.19, 0, 0.95, 0.04, 2.8);
      const crop = [0x3f6b2a, 0x5b8a34, 0x2f5527, 0x7d9a45][Math.floor(hash(w.b, 62 + i) * 4)]; k.mat(ROCK, crop, { rough: 0.95 }); for (let r = 0; r < 5; r++) for (const s of [-0.24, 0.24]) { const t = 0.16 + 0.22 * hash(w.b + r, i * 3 + s); k.tube([s, 0.18, -1.15 + r * 0.57], [s, 0.2 + t, -1.15 + r * 0.57], 0.17, 0.05, 5, false); }
    }
  }
}

function bench(k, z) {
  k.mat(TIMBER, 0x7d4a22, { rough: 0.8 }); for (const o of [-0.13, 0, 0.13]) k.box(0, 0.45, z + o, 1.7, 0.045, 0.11); for (const y of [0.68, 0.82]) k.box(0, y, z - 0.24 - (y - 0.68) * 0.3, 1.7, 0.1, 0.035);
  k.mat(STEEL, 0x33383b, { snow: false }); for (const x of [-0.65, 0.65]) { k.box(x, 0.2, z + 0.12, 0.05, 0.5, 0.05); k.beam([x, -0.05, z - 0.12], [x, 0.88, z - 0.3], 0.05); }
}

/** Walk the road mask of one village: lamps on the kerb near houses, post-and-rail fences where the road meets open ground. */
function alongRoads(B, cx, cz, size, lamps) {
  const T = B.terrain, { px, n, x0, z0, road } = roadMap(T, cx, cz, size);
  const smoothRoad = (x, z) => (road(x, z) * 2 + road(x + 1.5, z) + road(x - 1.5, z) + road(x, z + 1.5) + road(x, z - 1.5)) / 6;
  const grad = (x, z) => { const gx = smoothRoad(x + 2, z) - smoothRoad(x - 2, z), gz = smoothRoad(x, z + 2) - smoothRoad(x, z - 2), l = Math.hypot(gx, gz); return l < 12 ? null : [gx / l, gz / l]; };
  const byStop = (x, z) => B.stops.stops.some((s) => (s.x - x) ** 2 + (s.z - z) ** 2 < 81);
  const taken = new Set(), free = (x, z, cell, kind) => { const i = Math.floor(x / cell), j = Math.floor(z / cell); for (let a = -1; a < 2; a++) for (let b = -1; b < 2; b++) if (taken.has(kind + (i + a) + '|' + (j + b))) return false; taken.add(kind + i + '|' + j); return true; };
  for (let j = 4; j < n - 4; j += 2) for (let i = 4; i < n - 4; i += 2) {
    const x = (i + x0 + 0.5) / px, z = (j + z0 + 0.5) / px, v = smoothRoad(x, z); if (v < 25 || v > 80) continue;
    const g = grad(x, z); if (!g || B.occupied(x, z, 0.7) || !T.inside(x, z, 20) || byStop(x, z) || nearWay(laid.roads, x, z, 9).way) continue; // the streets of game/ways.js have furniture of their own
    const house = B.occupied(x, z, 14);
    if (house && free(x, z, 17, 'l')) { lamp(B.detailAt(x, z).small, x, T.height(x, z), z, Math.atan2(g[0], g[1])); lamps.push([x + g[0] * 0.95, z + g[1] * 0.95]); continue; }
    if (hash(i, j) > 0.35 || !free(x, z, 22, 'f')) continue;
    // follow the edge of the road, staying a stride outside it
    let p = [x - g[0] * 0.8, z - g[1] * 0.8], prev = null; const turn = hash(j, i) > 0.5 ? 1 : -1, kit = B.detailAt(x, z).small, steps = 7 + Math.floor(hash(i + 3, j) * 10);
    for (let s = 0; s < steps; s++) {
      const h = T.height(p[0], p[1]); if (B.occupied(p[0], p[1], 1.2) || nearWay(laid.roads, p[0], p[1], 6).way || nearWay(laid.streams, p[0], p[1], 5).way || smoothRoad(p[0], p[1]) > 90 || byStop(p[0], p[1]) || T.canopyAt(p[0], p[1]) > 0.35) break;
      const q = [p[0], h, p[1]]; kit.at(0, 0, 0).mat(TIMBER, 0x6e5a48, { rough: 0.95 }); kit.beam([q[0], h - 0.4, q[2]], [q[0], h + 1.12, q[2]], 0.12);
      if (prev) for (const y of [0.5, 0.92]) kit.beam([prev[0], prev[1] + y, prev[2]], [q[0], h + y, q[2]], 0.05, 0.13);
      prev = q; const e = grad(p[0], p[1]); if (!e) break;
      const off = (38 - smoothRoad(p[0], p[1])) / 60; p = [p[0] - e[1] * turn * 2.3 + e[0] * off, p[1] + e[0] * turn * 2.3 + e[1] * off]; if (Math.abs(T.height(p[0], p[1]) - h) > 1.3) break;
    }
  }
}

function lamp(k, x, y, z, yaw) {
  k.at(x, y, z, yaw).mat(STEEL, 0x23282b, { rough: 0.6 }); k.tube([0, -0.4, 0], [0, 4.1, 0], 0.075, 0.05, 7, false); k.tube([0, -0.1, 0], [0, 0.7, 0], 0.11, 0.1, 7); k.beam([0, 4.05, -0.05], [0, 4.25, 0.95], 0.06);
  k.box(0, 4.27, 0.95, 0.3, 0.09, 0.56); k.mat(LAMP, 0xf6ead2, { snow: false }).box(0, 4.205, 0.95, 0.22, 0.05, 0.46);
}

/** Warm light on the ground below each lamp, drawn as one additive mesh that costs nothing by day. */
export function lightPools(all, decks, T) {
  const cells = new Map(), R = 8, lamps = []; for (const l of all) if (!lamps.some((q) => (q[0] - l[0]) ** 2 + (q[1] - l[1]) ** 2 < 25)) lamps.push(l); // two on one spot would blind
  const cell = (x, z) => { const k = `${x >> 8}|${z >> 8}`; if (!cells.has(k)) cells.set(k, { pos: [], pool: [], idx: [] }); return cells.get(k); }, dim = new Set(); // on a deck two sheets lie over each other, so each gives less
  for (const q of decks) { const mx = (q[0][0] + q[2][0]) / 2, mz = (q[0][2] + q[2][2]) / 2, half = Math.hypot(q[0][0] - mx, q[0][2] - mz), up = (q[1][2] - q[0][2]) * (q[2][0] - q[0][0]) > (q[1][0] - q[0][0]) * (q[2][2] - q[0][2]); for (const l of lamps) if (Math.hypot(l[0] - mx, l[1] - mz) < half + R * 0.7) { const [x, z] = l, { pos, pool, idx } = cell(x, z), b = pos.length / 3; for (const c of q) { pos.push(c[0], c[1] + 0.02, c[2]); pool.push((c[0] - x) / R, (c[2] - z) / R, 0.22); } dim.add(l); idx.push(...(up ? [b, b + 1, b + 2, b, b + 2, b + 3] : [b, b + 2, b + 1, b, b + 3, b + 2])); } }
  for (const l of lamps) {
    const [x, z] = l, { pos, pool, idx } = cell(x, z), b = pos.length / 3, give = dim.has(l) ? 0.35 : 0.9, y = T.height(x, z), rough = [[5, 0], [-5, 0], [0, 5], [0, -5]].reduce((a, [i, j]) => a + Math.abs(T.height(x + i, z + j) + T.height(x - i, z - j) - 2 * y), 0), N = rough > 0.4 ? 16 : 8;
    for (let j = 0; j <= N; j++) for (let i = 0; i <= N; i++) { const u = i / N * 2 - 1, v = j / N * 2 - 1, px = x + u * R, pz = z + v * R; pos.push(px, T.height(px, pz) + 0.07, pz); pool.push(u, v, give); if (i < N && j < N) { const a = b + j * (N + 1) + i; idx.push(a, a + N + 1, a + 1, a + 1, a + N + 1, a + N + 2); } }
  }
  const parts = [...cells.values()].map(({ pos, pool, idx }) => { const geo = new THREE.BufferGeometry(); geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); geo.setAttribute('aPool', new THREE.Float32BufferAttribute(pool, 3)); geo.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); geo.setIndex(idx); return { geo, range: 1200 }; });
  const m = patchLit(new THREE.MeshStandardMaterial({ color: 0x000000, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, roughness: 1, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -40 }), {
    key: 'pool', vertexPars: 'attribute vec3 aPool; varying vec3 vPool;', vertex: '{ vPool = aPool; vec3 d = cameraPosition - position; float l = max( length( d ), 0.01 ); transformed += d / l * min( 0.09 + l * 0.007, l * 0.3 ); }', fragmentPars: 'varying vec3 vPool;',
    fragmentColor: 'float pl = max( 0.0, 1.0 - length( vPool.xy ) ); diffuseColor.a = min( pl * 3.0, 1.0 );', // haze and sheen would show the sheet itself
    fragmentEmissive: 'totalEmissiveRadiance = vec3( 1.0, 0.60, 0.28 ) * pl * pl * vPool.z * smoothstep( 0.3, 1.0, uNight );',
  });
  return batch(T, parts, m, { order: 1 });
}

/** Swiss hiking signs: a white plate with the place and its height, yellow arrows with real directions and walking times. */
function addSigns(B) {
  const T = B.terrain, spots = PLACES.filter((p) => !p.alt), H = 48, W = 512, rows = [], pos = [], nrm = [], uv = [], idx = [];
  const text = (left, right, bg, ink = '#16140f') => rows.push([left, right, bg, ink]) - 1;
  const face = (o, r, n, y, u0, u1, h, row) => { // a text plate from u0 to u1 along r, facing n
    const b = pos.length / 3; for (const [s, t] of [[0, 0], [1, 0], [1, 1], [0, 1]]) { const u = u0 + (u1 - u0) * s; pos.push(o[0] + r[0] * u + n[0] * 0.022, y + (t - 0.5) * h, o[2] + r[1] * u + n[1] * 0.022); nrm.push(n[0], 0, n[1]); uv.push(s, row, t); } idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
  };
  for (const p of spots) { // ahead of an arriving rider, a little to the right
    let x = p.sign?.x ?? p.x - Math.cos(p.yaw) * 4.5 + Math.sin(p.yaw) * 4, z = p.sign?.z ?? p.z + Math.sin(p.yaw) * 4.5 + Math.cos(p.yaw) * 4; for (let i = 0; !p.sign && i < 40 && B.occupied(x, z, 1); i++) { const a = i * 2.4, r = 3 + i * 0.5; x = p.x + Math.cos(a) * r; z = p.z + Math.sin(a) * r; }
    const y = T.height(x, z), k = B.detailAt(x, z).small, o = [x, y, z], near = spots.filter((q) => q !== p).map((q) => ({ q, d: Math.hypot(q.x - x, q.z - z) })).filter((e) => e.d > 250).sort((a, b) => a.d - b.d).slice(0, 4); near.unshift(...(p.sign?.near || []).map((q) => ({ q, d: 0 })));
    k.at(x, y, z).mat(STEEL, 0x8b9196, { rough: 0.5 }).tube([0, -0.5, 0], [0, 2.95, 0], 0.035, 0.035, 8);
    const face0 = Math.atan2(-Math.sin(p.yaw), -Math.cos(p.yaw)), plate = text(p.name, `${Math.round(y)} m`, '#f4f2ea'), fr = [Math.cos(face0), -Math.sin(face0)], fn = [Math.sin(face0), Math.cos(face0)];
    k.at(x, y, z, face0).mat(PAINT, 0xe9e6db, { rough: 0.5, snow: false }).box(0, 2.76, 0, 1.0, 0.16, 0.03); face(o, fr, fn, y + 2.76, -0.49, 0.49, 0.15, plate); face(o, [-fr[0], -fr[1]], [-fn[0], -fn[1]], y + 2.76, -0.49, 0.49, 0.15, plate);
    near.forEach(({ q, d }, i) => {
      const dir = Math.atan2(q.x - x, q.z - z), dh = T.height(q.x, q.z) - y, min = d ? Math.max(5, Math.round((d * 1.35 / 70 + Math.max(0, dh) / 7 + Math.max(0, -dh) / 14) / 5) * 5) : 1, row = text(q.name, min < 60 ? `${min} min` : `${Math.floor(min / 60)} h${min % 60 ? ' ' + String(min % 60).padStart(2, '0') : ''}`, '#f5c400');
      const Y = 2.54 - i * 0.185, h = 0.155, a = [Math.sin(dir), Math.cos(dir)], s = [a[1], -a[0]], alpine = Math.abs(dh) > 350 || Math.max(y, y + dh) > 1700;
      k.at(x, y, z, dir).mat(PAINT, 0xd9a900, { rough: 0.5, snow: false }).box(0.045, Y, 0.45, 0.022, h, 0.98); // the arrow runs along +z, bolted to the side of the post
      const tip = (z0, z1, hex) => { const hAt = (v) => h / 2 * (1 - Math.max(0, (v - 0.94) / 0.13)); k.mat(PAINT, hex, { rough: 0.5, snow: false }); for (const f of [1, -1]) { const X = 0.045 + f * 0.011, v = [[X, Y - hAt(z0), z0], [X, Y - hAt(z1), z1], [X, Y + hAt(z1), z1], [X, Y + hAt(z0), z0]]; f > 0 ? k.quad(v[3], v[2], v[1], v[0]) : k.quad(...v); } };
      if (alpine) { tip(0.94, 0.977, 0xf2f0ea); tip(0.977, 1.016, 0xc01818); tip(1.016, 1.07, 0xf2f0ea); } else tip(0.94, 1.07, 0xd9a900);
      const e = [x + s[0] * 0.045, y, z + s[1] * 0.045]; face(e, [-a[0], -a[1]], s, y + Y, -0.93, 0.03, h - 0.01, row); face(e, a, [-s[0], -s[1]], y + Y, -0.03, 0.93, h - 0.01, row);
    });
    if (!p.sign && hash(p.x) > 0.4) { k.at(x + 1.6, T.height(x + 1.6, z), z, p.yaw); bench(k, 0); }
  }
  const cols = 2, per = Math.ceil(rows.length / cols), cv = document.createElement('canvas'); cv.width = W * cols; cv.height = H * per; const c = cv.getContext('2d'); c.textBaseline = 'middle';
  rows.forEach(([l, r, bg, ink], i) => {
    const X = Math.floor(i / per) * W, Y = (i % per) * H; c.fillStyle = bg; c.fillRect(X, Y, W, H); c.fillStyle = ink; c.font = "600 33px 'Helvetica Neue', Helvetica, Arial, sans-serif";
    if (!r) { c.textAlign = 'center'; c.fillText(l, X + W / 2, Y + H / 2 + 1, W - 40); return; }
    c.textAlign = 'right'; const w = c.measureText(r).width; c.fillText(r, X + W - 14, Y + H / 2 + 1); c.textAlign = 'left'; c.fillText(l, X + 16, Y + H / 2 + 1, W - w - 48);
  });
  const uv2 = []; for (let i = 0; i < uv.length; i += 3) { const row = uv[i + 1]; uv2.push((Math.floor(row / per) + 0.006 + uv[i] * 0.988) / cols, 1 - ((row % per) + 0.96 - uv[i + 2] * 0.92) / per); }
  const map = new THREE.CanvasTexture(cv); map.colorSpace = THREE.SRGBColorSpace; map.anisotropy = 8;
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv2, 2)); g.setIndex(idx);
  const m = new THREE.Mesh(g, patchLit(new THREE.MeshStandardMaterial({ map, roughness: 0.5 }), { key: 'sign' })); m.receiveShadow = true; m.matrixAutoUpdate = false; m.frustumCulled = false; return m;
}
