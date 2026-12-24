// What stands about at stations, lifts and bus stops. Each piece is built in the kit's current frame: +z is the side you walk up to, y 0 the ground.
import { PAINT, STEEL, TIMBER, STONE, LAMP, ROCK, SLATS, FLOWERS, MESH } from '../kit.js';

export const iron = [STEEL, 0x2b3033, { rough: 0.6, snow: false }], zinc = [STEEL, 0x8d9396, { rough: 0.45, snow: false }], oak = [TIMBER, 0x7d4a22, { rough: 0.8 }], pale = [PAINT, 0xe4e0d4, { rough: 0.5, snow: false }], wood = [TIMBER, 0x5d4029, { rough: 0.85 }], slab = [STONE, 0x8d8a84, { rough: 0.9 }];

/** Collects what one layer puts into the world besides the kit's geometry: printed panels, clock hands, lamps that light the ground, walls and floors to bump into and stand on, people. */
export class Fittings {
  constructor() { this.art = []; this.paint = []; this.clocks = []; this.lamps = []; this.walls = []; this.floors = []; this.decks = []; this.crowd = []; }
  /** A picture in the frame the kit is in. */
  pin(k, name, x, y, z, turn = 0, more) { const [ox, oy, oz, c, s] = k.o; this.art.push({ name, x: ox + x * c + z * s, y: oy + y, z: oz - x * s + z * c, yaw: Math.atan2(s, c) + turn, ...more }); return this; }
  lamp(k, x, z) { const [ox, , oz, c, s] = k.o; this.lamps.push([ox + x * c + z * s, oz - x * s + z * c]); return this; }
  /** A wall from [x, z] to [x, z] and a floor given by its corners, for collisions. */
  wall(k, [x0, z0], [x1, z1], lo, hi) { const [ox, oy, oz, c, s] = k.o; this.walls.push([ox + x0 * c + z0 * s, oz - x0 * s + z0 * c, ox + x1 * c + z1 * s, oz - x1 * s + z1 * c, oy + lo, oy + hi]); return this; }
  floor(k, corners) { const [ox, oy, oz, c, s] = k.o, q = corners.map(([x, y, z]) => [ox + x * c + z * s, oy + y, oz - x * s + z * c]); this.floors.push(q); this.decks.push(q); return this; }
  /** Clock with a face on both sides, or one if it hangs on a wall. */
  clock(k, x, y, z, size = 0.62, turn = 0, both = true) {
    const c = Math.cos(turn), s = Math.sin(turn), at = (d) => [x + d * s, y, z + d * c]; k.mat(...iron).tube(at(both ? -0.09 : 0), at(0.09), size * 0.56, size * 0.56, 20);
    for (const f of both ? [1, -1] : [1]) { const p = at(f * 0.096), a = f > 0 ? turn : turn + Math.PI; this.pin(k, 'station_clock', ...p, a, { w: size, snow: false, glow: 0.7 }); const [ox, oy, oz, cc, ss] = k.o, q = at(f * 0.104); this.clocks.push({ x: ox + q[0] * cc + q[2] * ss, y: oy + y, z: oz - q[0] * ss + q[2] * cc, yaw: Math.atan2(ss, cc) + a, r: size / 2 }); }
  }
}

export function bench(k, x, z, wide = 1.7) {
  k.mat(...oak); for (const o of [-0.13, 0, 0.13]) k.box(x, 0.45, z + o, wide, 0.045, 0.11); for (const y of [0.68, 0.82]) k.box(x, y, z - 0.24 - (y - 0.68) * 0.3, wide, 0.1, 0.035);
  k.mat(...iron); for (const e of [-1, 1]) { const u = x + e * (wide / 2 - 0.2); k.box(u, 0.2, z + 0.12, 0.05, 0.5, 0.05).beam([u, -0.05, z - 0.12], [u, 0.88, z - 0.3], 0.05).beam([u, 0.62, z - 0.24], [u, 0.62, z + 0.2], 0.05, 0.035); }
}
export function bin(k, x, z) { k.mat(PAINT, 0x2e4a3a, { rough: 0.6 }).tube([x, 0.28, z], [x, 0.86, z], 0.17, 0.2, 10).mat(...iron).box(x, 0.45, z, 0.06, 1.0, 0.06).tube([x, 0.94, z], [x, 1.0, z], 0.23, 0.2, 10).tube([x, 0.86, z], [x, 0.94, z], 0.03, 0.03, 5); }
/** Street lamp with its arm towards +z. */
export function lamp(k, fit, x, z, high = 3.9, arm = 1.1) {
  k.mat(...iron).tube([x, -0.8, z], [x, high, z], 0.07, 0.045, 8, false).tube([x, -0.1, z], [x, 0.6, z], 0.105, 0.095, 8).beam([x, high - 0.35, z], [x, high - 0.02, z + arm * 0.55], 0.03).beam([x, high, z - 0.05], [x, high + 0.04, z + arm], 0.05);
  k.tube([x, high - 0.02, z + arm], [x, high - 0.16, z + arm], 0.05, 0.25, 12).mat(LAMP, 0xfff2dc, { snow: false }).tube([x, high - 0.24, z + arm], [x, high - 0.15, z + arm], 0.09, 0.12, 8); fit.lamp(k, x, z + arm);
}
/** A name on two posts, readable from both sides. */
export function nameBoard(k, fit, name, x, z, turn = 0) {
  const c = Math.cos(turn), s = Math.sin(turn); k.mat(...iron); for (const e of [-0.95, 0.95]) k.box(x + e * c, 1.15, z - e * s, 0.07, 2.7, 0.07);
  k.mat(PAINT, 0x23282b, { rough: 0.5 }).beam([x - 1.24 * c, 2.2, z + 1.24 * s], [x + 1.24 * c, 2.2, z - 1.24 * s], 0.05, 0.46); fit.pin(k, name, x + 0.03 * s, 2.2, z + 0.03 * c, turn).pin(k, name, x - 0.03 * s, 2.2, z - 0.03 * c, turn + Math.PI);
}
/** Glazed case with notices: `names` side by side, 1.0 m high. */
export function noticeCase(k, fit, names, x, z, widths) {
  const total = widths.reduce((a, b) => a + b + 0.08, 0.08); k.mat(...iron); for (const e of [-1, 1]) k.box(x + e * (total / 2 - 0.02), 1.0, z, 0.07, 2.2, 0.07); k.mat(PAINT, 0x31383c, { rough: 0.5 }).box(x, 1.45, z, total, 1.24, 0.09).box(x, 2.1, z + 0.05, total + 0.12, 0.05, 0.26);
  let u = x - total / 2 + 0.08; names.forEach((n, i) => { fit.pin(k, n, u + widths[i] / 2, 1.45, z + 0.052, 0, { w: widths[i], snow: false, glow: 0.25 }).pin(k, names[names.length - 1 - i], u + widths[i] / 2, 1.45, z - 0.052, Math.PI, { w: widths[names.length - 1 - i], snow: false, glow: 0.25 }); u += widths[i] + 0.08; });
}
/** Ticket machine: a steel cabinet with a lit screen and a slot. */
export function ticketMachine(k, fit, x, z) {
  k.mat(...zinc).box(x, 0.93, z - 0.03, 0.74, 1.82, 0.42).mat(PAINT, 0x9e2a22, { rough: 0.4 }).box(x, 0.93, z + 0.2, 0.78, 1.88, 0.1).box(x, 1.89, z, 0.8, 0.07, 0.54).mat(PAINT, 0x2a2f32, { rough: 0.4, snow: false }).box(x, 1.24, z + 0.255, 0.62, 0.72, 0.02).box(x, 0.02, z, 0.84, 0.14, 0.56).mat(...zinc).box(x + 0.06, 0.66, z + 0.26, 0.36, 0.16, 0.03).box(x + 0.21, 1.1, z + 0.27, 0.09, 0.05, 0.03);
  k.mat(PAINT, 0xb9d2dc, { rough: 0.2, snow: false }).box(x - 0.06, 1.36, z + 0.27, 0.36, 0.28, 0.015).mat(LAMP, 0xdfeefc, { snow: false }).box(x - 0.06, 1.47, z + 0.279, 0.32, 0.03, 0.006); k.mat(PAINT, 0x14181a, { rough: 0.6, snow: false }); for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) k.box(x - 0.16 + i * 0.055, 1.02 + j * 0.045, z + 0.268, 0.035, 0.028, 0.012); fit.pin(k, 'plate_tickets', x, 1.72, z + 0.262, 0, { w: 0.72, snow: false, glow: 0.4 });
}
/** Hoops with `n` bicycles in them. */
export function bikeRack(k, x, z, n = 3) {
  const hoops = n + 1; k.mat(...zinc); for (let i = 0; i < hoops; i++) { const u = x + (i - (hoops - 1) / 2) * 0.72; k.tube([u, -0.1, z - 0.32], [u, 0.7, z - 0.32], 0.025, 0.025, 6, false).tube([u, -0.1, z + 0.32], [u, 0.7, z + 0.32], 0.025, 0.025, 6, false).tube([u, 0.7, z - 0.34], [u, 0.7, z + 0.34], 0.025, 0.025, 6, false); }
  const hues = [0x2f6b4f, 0xb5342a, 0x2a4f7f, 0xd9c08a];
  for (let i = 0; i < n; i++) { // frame, two wheels, saddle and bars: enough at the distance one passes them
    const u = x + (i - (hoops - 1) / 2) * 0.72 + 0.12; k.mat(PAINT, 0x17191b, { rough: 0.8, snow: false }); for (const w of [-0.52, 0.52]) { let last = null; for (let a = 0; a <= 12; a++) { const p = [u, 0.34 + Math.sin(a / 6 * Math.PI) * 0.32, z + w + Math.cos(a / 6 * Math.PI) * 0.32]; if (last) k.beam(last, p, 0.035); last = p; } k.beam([u, 0.34, z + w - 0.3], [u, 0.34, z + w + 0.3], 0.008).beam([u, 0.04, z + w], [u, 0.64, z + w], 0.008); }
    k.mat(PAINT, hues[(i + Math.floor(Math.abs(x) * 7)) % 4], { rough: 0.35, snow: false }).beam([u, 0.34, z - 0.52], [u, 0.8, z - 0.16], 0.03).beam([u, 0.34, z - 0.52], [u, 0.3, z - 0.02], 0.03).beam([u, 0.3, z - 0.02], [u, 0.86, z - 0.18], 0.035).beam([u, 0.3, z - 0.02], [u, 0.76, z + 0.36], 0.035).beam([u, 0.76, z - 0.15], [u, 0.8, z + 0.36], 0.035).beam([u, 0.34, z + 0.52], [u, 0.94, z + 0.34], 0.03);
    k.mat(PAINT, 0x2a1d15, { rough: 0.8 }).box(u, 0.93, z - 0.2, 0.13, 0.05, 0.26).mat(...iron).beam([u - 0.27, 0.99, z + 0.3], [u + 0.27, 0.99, z + 0.3], 0.03);
  }
}
/** Wooden stand with skis and poles leaning in it. */
export function skiRack(k, x, z, wide = 1.8, seed = 1) {
  k.mat(...wood); for (const e of [-1, 1]) k.box(x + e * wide / 2, 0.55, z, 0.08, 1.2, 0.08).box(x + e * wide / 2, 0.02, z + 0.1, 0.08, 0.08, 0.6); k.box(x, 1.05, z, wide, 0.07, 0.07).box(x, 0.25, z + 0.18, wide, 0.06, 0.06);
  const hues = [0xb5342a, 0x2a5f8f, 0xd9a62e, 0xe8e4da, 0x2f6b4f, 0x5b3a70]; for (let i = 0, n = Math.floor(wide / 0.24); i < n; i++) { const r = Math.abs(Math.sin(i * 12.9 + seed * 78.2) * 43758.5) % 1; if (r > 0.72) continue; const u = x - wide / 2 + 0.16 + i * 0.24; for (const e of [-0.05, 0.05]) k.mat(PAINT, hues[Math.floor(r * 8.3)], { rough: 0.35, snow: false }).beam([u + e, 0.02, z + 0.3], [u + e, 1.66 + r * 0.2, z - 0.1], 0.08, 0.018); }
}
export function planter(k, x, z, wide, hue, snowy) { k.mat(...wood).box(x, 0.24, z, wide, 0.5, 0.44).mat(snowy ? ROCK : FLOWERS, snowy ? 0x2c4a22 : hue, { rough: 0.95 }).tube([x - wide / 2 + 0.06, 0.52, z], [x + wide / 2 - 0.06, 0.52, z], 0.24, 0.24, 7); }
/** Luggage trolley. */
export function trolley(k, x, z) { k.mat(...zinc).box(x, 0.2, z, 0.5, 0.04, 0.85); for (const e of [-1, 1]) { k.beam([x + e * 0.24, 0.2, z - 0.4], [x + e * 0.24, 1.0, z - 0.55], 0.03); for (const f of [-0.3, 0.32]) k.tube([x + e * 0.2 - 0.02, 0.09, z + f], [x + e * 0.2 + 0.02, 0.09, z + f], 0.09, 0.09, 8); } k.box(x, 1.0, z - 0.55, 0.54, 0.04, 0.04).mat(MESH, 0x8d9396, { rough: 0.5, snow: false }).box(x, 0.45, z - 0.46, 0.46, 0.46, 0.015); }
/** Railing along x, or along z with `turn`. */
export function railing(k, [x0, y0, z0], [x1, y1, z1], posts = 1.4) {
  const l = Math.hypot(x1 - x0, z1 - z0), n = Math.max(1, Math.round(l / posts)); k.mat(...iron); for (let i = 0; i <= n; i++) { const f = i / n, y = y0 + (y1 - y0) * f; k.box(x0 + (x1 - x0) * f, y + 0.45, z0 + (z1 - z0) * f, 0.05, 1.2, 0.05); }
  for (const u of [0.35, 0.68, 1.02]) k.beam([x0, y0 + u, z0], [x1, y1 + u, z1], u > 1 ? 0.06 : 0.03);
}
/**
 * Open shelter, `wide` by `deep`, back wall at z = -deep: boards below, glass above, a bench inside, and a small gabled roof of boards and sheet metal.
 * `gable`: the ridge runs along x, else the roof falls to the back.
 */
export function shelter(k, fit, wide, deep, { hue = 0x5d4029, gable = true, notices = [], widths = [] } = {}) {
  const w = wide / 2, H = 2.35, bright = [TIMBER, 0x8a5f39, { rough: 0.85, snow: false }], clad = [SLATS, hue, { rough: 0.9, snow: false }];
  k.mat(...slab).box(0, -0.35, -deep / 2 + 0.1, wide + 0.3, 0.8, deep + 0.5); k.mat(...clad).box(0, 0.6, -deep, wide, 1.1, 0.07); for (const e of [-1, 1]) k.box(e * w, 0.6, -deep * 0.62, 0.07, 1.1, deep * 0.76);
  k.mat(TIMBER, hue, { rough: 0.85, snow: false }); for (const e of [-1, 1]) { k.box(e * w, H / 2, -deep, 0.14, H, 0.14).box(e * w, H / 2, -0.06, 0.14, H, 0.14).beam([e * w, 1.8, -0.06], [e * (w - 0.55), H, -0.06], 0.1).box(e * w, H - 0.06, -deep / 2, 0.12, 0.14, deep).box(e * w, 1.19, -deep * 0.62, 0.1, 0.07, deep * 0.76); } k.box(0, H - 0.02, -0.06, wide + 0.3, 0.17, 0.15).box(0, H - 0.02, -deep, wide + 0.3, 0.17, 0.15).box(0, 1.19, -deep, wide, 0.07, 0.1);
  const n = Math.max(2, Math.round(wide / 1.2)); for (let i = 1; i < n; i++) k.box(-w + i * wide / n, 1.75, -deep, 0.06, 1.1, 0.06); k.mat(PAINT, 0x26343a, { rough: 0.12, snow: false }).box(0, 1.75, -deep, wide - 0.1, 1.02, 0.02); for (const e of [-1, 1]) k.box(e * w, 1.75, -deep * 0.62, 0.02, 1.02, deep * 0.76 - 0.1);
  k.mat(...bright).box(0, 0.48, -deep + 0.32, wide - 0.5, 0.06, 0.4); for (let i = 0; i <= n; i++) k.box(-w + 0.4 + i * (wide - 0.8) / n, 0.26, -deep + 0.32, 0.07, 0.42, 0.32);
  const R = w + 0.45, F = 0.62, B = -deep - 0.45, m = (F + B) / 2, y0 = H + 0.08, rise = gable ? 0.75 : 0.34, planes = gable ? [[F, y0, m, y0 + rise], [B, y0, m, y0 + rise]] : [[F, y0 + rise, B, y0]];
  for (const [z0, a, z1, b] of planes) { const flip = z0 < z1, q = (p) => (flip ? k.quad(p[1], p[0], p[3], p[2]) : k.quad(...p)); k.mat(STEEL, 0x3f4448, { rough: 0.7 }); q([[-R, a + 0.1, z0], [R, a + 0.1, z0], [R, b + 0.1, z1], [-R, b + 0.1, z1]]); k.mat(...bright); q([[R, a, z0], [-R, a, z0], [-R, b, z1], [R, b, z1]]); for (let i = 0, c = Math.round(R * 2 / 0.75); i <= c; i++) k.beam([-R + 0.08 + i * (2 * R - 0.16) / c, a - 0.03, z0 + Math.sign(z1 - z0) * 0.03], [-R + 0.08 + i * (2 * R - 0.16) / c, b - 0.03, z1], 0.07, 0.1); k.mat(TIMBER, 0x8a7a66, { rough: 0.85 }); for (const e of [-1, 1]) k.beam([e * R, a + 0.03, z0], [e * R, b + 0.03, z1], 0.05, 0.2); k.box(0, a + 0.03, z0, 2 * R, 0.18, 0.05); }
  if (gable) { k.mat(...clad); for (const e of [-1, 1]) for (const f of [1, -1]) { const p = [[e * w, H, -0.06], [e * w, H, -deep], [e * w, y0 + rise * 0.86, m], [e * w, y0 + rise * 0.86, m]]; k.quad(...(f > 0 ? p : [p[1], p[0], p[2], p[3]])); } }
  k.mat(LAMP, 0xfff2dc, { snow: false }).box(0, H - 0.13, -deep / 2, Math.min(1.2, wide * 0.4), 0.05, 0.12); fit.lamp(k, 0, 0.6);
  let u = -widths.reduce((s, x) => s + x + 0.12, -0.12) / 2; notices.forEach((name, i) => { fit.pin(k, name, u + widths[i] / 2, 1.62, -deep + 0.045, 0, { w: widths[i], snow: false, glow: 0.5 }); u += widths[i] + 0.12; });
}
