// What makes a platform a station: a canopy in the valley, a timber station house in the villages, a shelter on the mountain, and everything people need while they wait.
import * as THREE from 'three';
import { PAINT, STEEL, TIMBER, STONE, LAMP, SLATS, GLASS } from '../kit.js';
import { solidShelter } from './stops.js';
import { bench, bin, lamp, nameBoard, noticeCase, ticketMachine, bikeRack, skiRack, planter, trolley, shelter, iron, slab, wood, pale } from './furniture.js';

const TOWN = new Set(['Lauterbrunnen']), VILLAGE = new Set(['Wengen', 'Mürren', 'Grütschalp']), POSTERS = ['murren', 'birg', 'moonlight', 'race', 'flying_day', 'alpabzug', 'wengernalp', 'lauterbrunnen', 'allmendhubel'].map((n) => `poster_${n}`), ENAMEL = ['cocoa', 'mustard', 'wax', 'throat', 'water', 'soap'].map((n) => `enamel_${n}`);
const SIGN = { Lauterbrunnen: 'lauterbrunnen', Wengwald: 'wengwald', Wengen: 'wengen', Allmend: 'allmend', Wengernalp: 'wengernalp', Grütschalp: 'grutschalp', Winteregg: 'winteregg', Mürren: 'murren', Allmendhubel: 'allmendhubel', Birg: 'birg', Stechelberg: 'stechelberg', Gimmelwald: 'gimmelwald' };
export const signOf = (name) => `station_${SIGN[Object.keys(SIGN).find((k) => name.startsWith(k))] || 'valley_halt'}`;

/**
 * Furnish one platform. `at(d, r)` sets the kit's frame d metres along the line from the middle of the stop and r metres behind the back edge of the paving, facing the track;
 * `free(d, r, pad)` tells whether that spot is clear of houses and close enough to the level of the platform. `half` is half the platform, `deep` its depth, `main` the side with the buildings.
 */
export function dressStation(k, fit, { name, index, half, deep, at, free, main, cable, snowy, seed }) {
  const town = TOWN.has(name), village = VILLAGE.has(name), sign = signOf(name), pick = (list, i) => list[(seed * 3 + i) % list.length];
  for (const e of [-1, 1]) { at(e * half * 0.72, -0.3); lamp(k, fit, 0, 0); at(e * half * 0.5, -0.32); nameBoard(k, fit, sign, 0, 0); }
  if (town || village) { at(half * 0.3, -0.3); k.mat(...iron).box(0, 1.5, 0, 0.07, 3.2, 0.07).beam([0, 2.8, 0], [0, 2.8, 0.55], 0.05); fit.clock(k, 0, 2.55, 0.42, 0.62, Math.PI / 2); fit.pin(k, `platform_${main ? 1 : 2}`, 0, 1.95, 0.045, 0, { back: true, snow: false }); }
  at(-half * 0.2, -0.34); bench(k, 0, 0); bin(k, 1.25, 0); if (town || village) { at(half * 0.62, -0.34); bench(k, 0, 0); bin(k, -1.25, 0); }
  if (!main) return; const place = (want, r, wide, back) => { for (const d of want) { let ok = true; for (let u = -wide / 2; u <= wide / 2 + 0.01 && ok; u += wide / Math.max(2, Math.ceil(wide / 1.5))) for (const q of [r, r + back / 2, r + back]) if (!free(d + u, q, 0.35)) { ok = false; break; } if (ok) return d; } return null; };
  const along = []; for (let i = 0; i <= 10; i++) along.push((i % 2 ? 1 : -1) * Math.ceil(i / 2) * half * 0.17); let used = null;
  if (town || village) {
    const wide = town ? 9.6 : 7.4, d = place(along, 0.3, wide, 4.2); if (d !== null) { at(d, 0.5); house(k, fit, wide, 3.8, { sign, town, snowy, posters: [pick(POSTERS, 0), pick(ENAMEL, 1)] }); used = [d - wide / 2 - 0.4, d + wide / 2 + 0.4]; }
    if (town) canopy(k, fit, at, half, deep, name, index);
  }
  if (!used) { const wide = village || town ? 6 : cable ? 3.6 : 4.4, d = place(along, 0.1, wide, 2.2); if (d !== null) { at(d, 0.15); shelter(k, fit, wide, 2, { hue: seed % 2 ? 0x5d4029 : 0x6b3a24, notices: [pick(POSTERS, 2), pick(ENAMEL, 0)], widths: [0.62, 0.42] }); solidShelter(k, fit, wide, 2); if (snowy) skiRack(k, wide / 2 + 1.2, -0.7, 1.6, seed); else planter(k, wide / 2 + 0.9, -0.5, 1.1, 0xc8102e); fit.pin(k, sign, 0, 2.62, 0.7, 0, { w: 1.5, snow: false, glow: 0.7 }); used = [d - wide / 2 - 2.2, d + wide / 2 + 2.2]; } }
  // the wall of notices, tickets and bicycles go wherever the buildings leave room
  const open = (d, wide) => (!used || d + wide / 2 < used[0] || d - wide / 2 > used[1]) && Math.abs(d) < half - wide / 2, spot = (want, wide, r, back) => { const q = place(want.filter((d) => open(d, wide)), r, wide, back); if (q !== null) used = used ? [Math.min(used[0], q - wide / 2 - 0.3), Math.max(used[1], q + wide / 2 + 0.3)] : [q - wide / 2, q + wide / 2]; return q; };
  const line = Array.from({ length: 25 }, (_, i) => (i - 12) / 12 * half * 0.92).sort((a, b) => Math.abs(a - half * 0.1) - Math.abs(b - half * 0.1));
  let d = spot(line, 2.2, 0.1, 0.1); if (d !== null) { at(d, 0.12); if (name === 'Lauterbrunnen') noticeCase(k, fit, ['timetable', 'line_map'], 0, 0, [0.8, 0.94]); else noticeCase(k, fit, [pick(POSTERS, 3), pick(POSTERS, 5)], 0, 0, [0.76, 0.76]); }
  d = spot(line, 1, 0.1, 0.3); if (d !== null) { at(d, 0.4); ticketMachine(k, fit, 0, 0); }
  if (town || village) { d = spot(line, 3.2, 0.3, 1.8); if (d !== null) { at(d, 1.2); bikeRack(k, 0, 0, snowy ? 1 : 3); } d = spot(line, 0.8, 0.1, 0.3); if (d !== null) { at(d, 0.4); trolley(k, 0, 0); } }
}

/** A small station house: stone foot, boarded walls, a waiting room and a ticket window under a deep roof on brackets. Front wall at z = 0, +z towards the track. */
function house(k, fit, wide, deep, { sign, town, snowy, posters }) {
  const w = wide / 2, H = 2.95, R = w + 0.55, F = 1.5, B = -deep - 0.5, m = -deep / 2, rise = town ? 1.35 : 1.6, tone = town ? 0x8a6a3e : 0x5a3420, trim = town ? 0x274a3c : 0x7a1f1a, front = (z) => H + 0.05 + rise * (1 - Math.abs(z - m) / (F - m)), back = (z) => H + 0.05 + rise * (1 - Math.abs(z - m) / (m - B));
  k.mat(...slab).box(0, -0.7, m, wide + 0.24, 2.1, deep + 0.24).box(0, -0.38, 0.6, wide + 0.5, 0.8, 1.5); k.mat(SLATS, tone, { rough: 0.9, snow: false }).box(0, 1.65, 0, wide, 2.6, 0.12).box(0, 1.65, -deep, wide, 2.6, 0.12); for (const e of [-1, 1]) k.box(e * w, 1.65, m, 0.12, 2.6, deep);
  k.mat(TIMBER, trim, { rough: 0.7, snow: false }); for (const e of [-1, 1]) for (const z of [0, -deep]) k.box(e * w, 1.5, z, 0.2, 2.95, 0.2); k.box(0, H - 0.02, 0.02, wide + 0.2, 0.18, 0.2).box(0, 0.42, 0.05, wide, 0.1, 0.1);
  const opening = (x, half, lo, hi, door) => { // frame, dark glass with a lit room behind, glazing bars; a door has a solid foot
    k.mat(PAINT, 0xe4dfd0, { rough: 0.5, snow: false }).box(x, (lo + hi) / 2, 0.075, half * 2 + 0.18, hi - lo + 0.18, 0.05).mat(GLASS, 0x101a1f, { snow: false }).box(x, (lo + hi) / 2 + (door ? 0.42 : 0), 0.095, half * 2, hi - lo - (door ? 0.84 : 0), 0.04); k.mat(PAINT, 0xe4dfd0, { rough: 0.5, snow: false });
    if (door) k.box(x, (lo + hi) / 2, 0.12, 0.06, hi - lo, 0.03).mat(TIMBER, trim, { rough: 0.6, snow: false }).box(x, lo + 0.42, 0.1, half * 2, 0.84, 0.05); else { k.box(x, (lo + hi) / 2, 0.12, 0.05, hi - lo, 0.03).box(x, lo + (hi - lo) * 0.68, 0.12, half * 2, 0.05, 0.03).box(x, lo - 0.1, 0.14, half * 2 + 0.26, 0.06, 0.16); }
  };
  opening(-w * 0.12, 0.72, 0.1, 2.2, true); opening(-w * 0.62, 0.55, 0.95, 2.15); opening(w * 0.46, 0.5, 1.0, 2.15); if (town) opening(w * 0.82, 0.42, 1.0, 2.15);
  for (const [z0, y0, z1] of [[F, front(F), m], [B, back(B), m]]) { // two slopes of slate with boarded undersides and rafters
    const f = z0 > z1, q = (p) => (f ? k.quad(...p) : k.quad(p[1], p[0], p[3], p[2])), y1 = H + 0.05 + rise; k.mat(STEEL, town ? 0x3f4448 : 0x4a3a34, { rough: 0.75 }); q([[-R, y0 + 0.14, z0], [R, y0 + 0.14, z0], [R, y1 + 0.14, z1], [-R, y1 + 0.14, z1]]);
    k.mat(TIMBER, 0x9a7148, { rough: 0.85, snow: false }); q([[R, y0, z0], [-R, y0, z0], [-R, y1, z1], [R, y1, z1]]); for (let i = 0, c = Math.round(R * 2 / 0.8); i <= c; i++) { const x = -R + 0.08 + i * (2 * R - 0.16) / c; k.beam([x, y0 - 0.05, z0 + (f ? -0.04 : 0.04)], [x, y1 - 0.05, z1], 0.08, 0.13); }
    k.mat(TIMBER, trim, { rough: 0.7 }); for (const e of [-1, 1]) k.beam([e * R, y0 + 0.04, z0], [e * R, y1 + 0.04, z1], 0.06, 0.26); k.box(0, y0 + 0.05, z0, R * 2, 0.2, 0.05).mat(STEEL, 0x7a5a44, { rough: 0.45, snow: false }).tube([-R, y0 + 0.08, z0 + (f ? 0.09 : -0.09)], [R, y0 + 0.08, z0 + (f ? 0.09 : -0.09)], 0.075, 0.075, 7);
  }
  k.mat(SLATS, tone, { rough: 0.9, snow: false }); for (const e of [-1, 1]) for (const g of [1, -1]) { const p = [[e * w, H, 0], [e * w, H, -deep], [e * w, back(-deep) - 0.05, -deep], [e * w, H + rise - 0.02, m], [e * w, front(0) - 0.05, 0]]; const t = [[p[0], p[1], p[3], p[3]], [p[0], p[3], p[4], p[4]], [p[1], p[2], p[3], p[3]]]; for (const [a, b, c] of t) g > 0 ? k.quad(a, b, c, c) : k.quad(b, a, c, c); }
  k.mat(TIMBER, trim, { rough: 0.8, snow: false }); for (const x of [-w, -w * 0.36, w * 0.2, w]) k.beam([x, 1.95, 0.08], [x, front(1.05) - 0.12, 1.05], 0.11).beam([x, 2.72, 0.05], [x, front(1.3) - 0.14, 1.3], 0.1);
  k.mat(STONE, 0x8a5a45, { rough: 0.9 }).box(w * 0.5, H + rise + 0.35, m - 0.5, 0.6, 1.5, 0.6).mat(STONE, 0x6d675f, { rough: 0.9 }).box(w * 0.5, H + rise + 1.14, m - 0.5, 0.76, 0.1, 0.76);
  k.mat(LAMP, 0xfff2dc, { snow: false }); for (const x of [-w * 0.62, w * 0.46]) k.box(x, 2.5, 0.72, 0.5, 0.06, 0.14); fit.lamp(k, -w * 0.62, 1.2).lamp(k, w * 0.46, 1.2);
  for (const e of [-1, 1]) { // the ends, which one sees first when walking up: a window with shutters and an old enamel sign
    const x = e * (w + 0.06), a = e * Math.PI / 2; k.mat(...pale).box(x, 1.72, m + 0.5, 0.07, 1.16, 1.0).mat(PAINT, 0x26343a, { rough: 0.12, snow: false }).box(x + e * 0.02, 1.72, m + 0.5, 0.05, 0.98, 0.82).mat(...pale).box(x + e * 0.03, 1.72, m + 0.5, 0.05, 0.98, 0.045).box(x + e * 0.03, 1.86, m + 0.5, 0.05, 0.045, 0.82).box(x + e * 0.05, 1.11, m + 0.5, 0.16, 0.06, 1.12); k.mat(TIMBER, trim, { rough: 0.7, snow: false }); for (const q of [-1, 1]) k.box(x, 1.72, m + 0.5 + q * 0.76, 0.05, 1.14, 0.46);
    fit.pin(k, posters[1], x + e * 0.015, 1.7, m - 0.95, a, { w: 0.46, snow: false, glow: 0.2 });
  }
  fit.pin(k, sign, 0, front(F) + 0.02, F + 0.17, 0, { w: 2.3, glow: 0.8 }).pin(k, 'plate_waiting', -w * 0.12, 2.42, 0.1, 0, { w: 0.86, snow: false, glow: 0.6 }).pin(k, 'plate_tickets', w * 0.46, 2.42, 0.1, 0, { w: 0.86, snow: false, glow: 0.6 }).pin(k, posters[0], w * 0.2, 1.42, 0.075, 0, { w: 0.62, snow: false, glow: 0.4 }).pin(k, posters[1], -w * 0.37, 1.5, 0.075, 0, { w: 0.4, snow: false, glow: 0.4 });
  for (const [a, b] of [[[-w, 0.1], [w, 0.1]], [[w, 0.1], [w, -deep]], [[w, -deep], [-w, -deep]], [[-w, -deep], [-w, 0.1]]]) fit.wall(k, a, b, -0.8, H); fit.clock(k, w - 0.5, 2.35, 0.06, 0.55, 0, false); bench(k, -w * 0.62, 0.42, 1.5); if (!town) planter(k, w * 0.46, 0.4, 1.2, 0xc8102e, snowy); for (const e of [-1, 1]) k.mat(TIMBER, 0x6b4a30, { rough: 0.9, snow: false }).tube([e * (w - 0.35), 0, 0.42], [e * (w - 0.35), 0.62, 0.42], 0.2, 0.23, 10);
}

/** The valley's platform roof: a row of steel posts with arms, a boarded ceiling and lamps, following the bend of the platform. */
function canopy(k, fit, at, half, deep, name, index) {
  const n = 6, step = 4.2, H = 3.35, from = -half * 0.05 - (n * step) / 2, F = deep - 0.35, ends = [];
  for (let i = 0; i <= n; i++) { at(from + i * step, 0); const [x, y, z, c, s] = k.o; ends.push((r, u) => [x + r * s, y + u, z + r * c]); }
  for (let i = 0; i <= n; i++) {
    at(from + i * step, 0); k.mat(STEEL, 0x274a3c, { rough: 0.5, snow: false }).tube([0, -0.2, 0.62], [0, H, 0.62], 0.1, 0.075, 10).tube([0, -0.05, 0.62], [0, 0.35, 0.62], 0.16, 0.14, 10).beam([0, H + 0.02, -0.25], [0, H + 0.3, F - 0.1], 0.1, 0.16).beam([0, H - 0.75, 0.62], [0, H + 0.16, 1.7], 0.07).beam([0, H - 0.5, 0.62], [0, H, -0.05], 0.06);
    if (i === 2) { fit.clock(k, 0, H - 0.36, 1.5, 0.66, Math.PI / 2); } if (i === 1 && index === 0) fit.pin(k, 'departures', 0.13, H - 0.55, 1.62, Math.PI / 2, { w: 1.35, snow: false }).pin(k, 'departures', -0.13, H - 0.55, 1.62, -Math.PI / 2, { w: 1.35, snow: false });
    if (i === 1 && index === 0) k.mat(PAINT, 0x14181a, { rough: 0.5, snow: false }).box(0, H - 0.55, 1.62, 0.24, 0.84, 1.45).mat(...iron).box(0, H - 0.05, 1.3, 0.05, 0.3, 0.05).box(0, H - 0.05, 2.0, 0.05, 0.4, 0.05);
    if (!i) continue; const a = ends[i - 1], b = ends[i], top = [a(-0.35, H + 0.2), b(-0.35, H + 0.2), b(F, H + 0.52), a(F, H + 0.52)], o = [...k.o]; k.at(0, 0, 0);
    const up = (p) => { const e = new THREE.Vector3(...p[1]).sub(new THREE.Vector3(...p[0])), g = new THREE.Vector3(...p[3]).sub(new THREE.Vector3(...p[0])); return e.cross(g).y > 0 ? p : [p[3], p[2], p[1], p[0]]; }, roof = up(top); k.mat(STEEL, 0x4a5054, { rough: 0.6 }).quad(...roof); k.mat(TIMBER, 0xa07a50, { rough: 0.8, snow: false }).quad(...[...roof].reverse().map(([x, y, z]) => [x, y - 0.1, z]));
    k.mat(PAINT, 0x274a3c, { rough: 0.5 }).beam(a(F, H + 0.45), b(F, H + 0.45), 0.05, 0.26).beam(a(-0.35, H + 0.14), b(-0.35, H + 0.14), 0.05, 0.2); const p = a(1.7, H + 0.2), q = b(1.7, H + 0.2), mid = (f) => p.map((v, j) => v + (q[j] - v) * f); k.mat(LAMP, 0xfff2dc, { snow: false }).beam(mid(0.32), mid(0.68), 0.12, 0.05); fit.lamps.push([mid(0.5)[0], mid(0.5)[2]]); k.o = o;
  }
}

/** Wheel stop at the end of a siding: rails bent up to a beam in red and white, with a lamp on top. */
export function wheelStop(k) {
  k.mat(STEEL, 0x6d4a35, { rough: 0.7, snow: false }); for (const x of [-0.53, 0.53]) for (const z of [-1, 1]) k.beam([x, 0.02, z * 1.1], [x, 0.98, 0], 0.09); for (const x of [-0.53, 0.53]) k.box(x, 0.35, 0, 0.12, 0.9, 0.12);
  for (let i = 0; i < 6; i++) k.mat(PAINT, i % 2 ? 0xe6e2d6 : 0xa82a20, { rough: 0.5 }).box(-0.8 + i * 0.32, 0.84, 0, 0.32, 0.3, 0.24); k.mat(...wood).box(0, 0.52, 0, 1.5, 0.16, 0.2).mat(...iron).box(0, 1.1, 0, 0.16, 0.24, 0.16).mat(PAINT, 0xc81f14, { rough: 0.2, snow: false }).tube([0, 1.12, -0.09], [0, 1.12, 0.09], 0.065, 0.065, 10);
}
