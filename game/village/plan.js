// Where everything stands, measured against the real walls and the real ground: the bar and its balcony on the edge of Mürren,
// the lane with the punch stall and the ski shop behind it, and the second shop in Lauterbrunnen.
import { STEEL, TIMBER, PAINT } from '../kit.js';
import { Site, planks, railing, bench, table, barrel, beer, mug, lantern, string, skis, board, firewood, fireBowl, garland, opening, boarding, leanTo, shopfront, hut, heap, loaf, rack, lampPost, platter, jass, menu, hackbrett, stool, snug, LARCH, DARK, IRON, CREAM, RED, GREEN, OCHRE, SNOW, SHOP_SKIS } from './parts.js';
import { HALO, BULBS, STEAM } from './light.js';
import { DARK_BEER, LAGER, PUNCH } from './glass.js';
import { RING, SHADOW } from './signs.js';

export const NAMES = { bar: 'Zum müden Murmeli', shop: 'Kante & Kurve', shopLow: 'Kante & Kurve im Tal', stall: 'Punschhütte' };
/** House walls these are built against: middle of the wall, floor level, direction out of it. */
const WALL = { bar: [3585.22, 1655.858, 5461.78, 0.8973], shop: [3570.32, 1655.873, 5479.5, -2.8698], low: [4418.0, 0, 2047.1, 1.6208] };
const FLOOR = 0.16; // the balcony, above the ground floor of the house it leans on
const PI = Math.PI;
/** Under the balcony, or on the doorstep of a shop: no gardens or fences there. */
export const built = (x, z) => { for (const id in WALL) { const [wx, , wz, yaw] = WALL[id], c = Math.cos(yaw), n = Math.sin(yaw), dx = x - wx, dz = z - wz, u = dx * c - dz * n, d = dx * n + dz * c, bar = id === 'bar'; if (Math.abs(u) < (bar ? 9 : 5) && d > -1 && d < (bar ? 12 : 3.5)) return true; } return false; };

/** The bar and its balcony. */
export function terrace(T) {
  const s = new Site(WALL.bar.slice(0, 3)), seats = [], { k } = s;
  // ---- the bar
  s.at(WALL.bar[0], WALL.bar[1], WALL.bar[2], WALL.bar[3]); const F = FLOOR, X = 8, Z = 8.8, nose = [[-2.4, Z], [-1.4, 10.5], [4.4, 10.5], [5.4, Z]], inside = (x) => (x < -2.4 || x > 5.4 ? Z : x < -1.4 ? Z + (x + 2.4) * 1.7 : x > 4.4 ? Z + (5.4 - x) * 1.7 : 10.5);
  planks(s, -X, -2.4, 0.02, Z + 0.12, F); planks(s, 5.4, X, 0.02, Z + 0.12, F); for (let x = -2.4; x < 5.39; x += 0.65) planks(s, x, Math.min(5.4, x + 0.65), 0.02, inside(x + 0.32) + 0.12, F);
  const edge = [[-X, 4.7], [-X, Z], ...nose, [X, Z], [X, 0.35]]; railing(s, F, edge, { thaw: { 4: [[4.28, 0.3], [2.18, 0.34], [0.44, 0.26], [2.9, 0.16], [3.5, 0.1], [1.3, 0.14]], 2: [[2.5, 0.3]] } }); railing(s, F, [[-X, 0.35], [-X, 1.6]]);
  s.floor(F, [-X, 0], [X, 0], [X, Z + 0.1], [-X, Z + 0.1]).floor(F, nose[0], nose[3], nose[2], nose[1]).floor(F - 0.13, [-X - 0.5, 1.5], [-X, 1.5], [-X, 4.8], [-X - 0.5, 4.8]);
  k.mat(TIMBER, LARCH, { rough: 0.9 }).box(-X - 0.26, F - 0.16, 3.15, 0.5, 0.08, 3.2); // one broad step on the village side
  k.mat(TIMBER, DARK, { rough: 0.9, snow: false }).box(0, F - 0.07, Z / 2, X * 2 - 0.02, 0.02, Z).box(1.5, F - 0.07, Z + 0.8, 5.8, 0.02, 1.6); // a dark bed, so that no snow shines up between the planks; joists, and trestles where the ground falls away
  for (const z of [Z - 0.05, Z - 2.6, 3.4]) k.box(0, F - 0.17, z, X * 2, 0.22, 0.16); k.box(1.5, F - 0.17, 10.4, 5.8, 0.22, 0.16); for (const [a, b] of [[-X, -2.4], [5.4, X]]) k.box((a + b) / 2, F - 0.1, Z + 0.13, b - a, 0.2, 0.05); k.box(1.5, F - 0.1, 10.63, 5.9, 0.2, 0.05); for (const e of [-1, 1]) k.box(e * (X + 0.02), F - 0.1, Z / 2, 0.05, 0.2, Z);
  const down = (x, z) => { const [px, , pz] = s.world(x, 0, z); return T.height(px, pz) - WALL.bar[1] - 0.5; };
  for (const [xs, z] of [[[-7.8, -5.2, -2.6, 5.6, 7.8], Z - 0.05], [[-1.3, 1.5, 4.3], 10.4]]) xs.forEach((x, i) => { const y = down(x, z); k.box(x, (y + F - 0.25) / 2, z, 0.2, F - 0.25 - y, 0.2); if (i) k.beam([xs[i - 1], down(xs[i - 1], z) + 0.7, z], [x, F - 0.3, z], 0.1).beam([x, y + 0.7, z], [xs[i - 1], F - 0.3, z], 0.1); k.beam([x, y + 0.8, z], [x, F - 0.28, z - 1.5], 0.12); });
  // the front of the house: door, hatch and the window of the snug
  const front = 1.5, tone = 0x5d3a20; boarding(s, -4.7, 4.7, 0, 2.5, front, [[-3.55, F, 1.02, 2.1], [-0.7, 1.12, 3.1, 1.06], [3.0, 0.75, 2.5, 1.43]], tone); s.solid(0, front / 2, 9.4, front, 0, 2.5); for (const e of [-1, 1]) k.box(e * 4.67, 1.25, front / 2, 0.06, 2.5, front);
  opening(s, -3.55, 0.98, 0.78, 1.15, front - 0.06, 0.5, { cols: 2, rows: 2, tone: LARCH }); k.mat(TIMBER, 0x6b2a1c, { rough: 0.6, snow: false }).box(-3.55, 0.55, front - 0.05, 0.94, 0.82, 0.05); k.mat(STEEL, 0xc8a24a, { rough: 0.3, snow: false }).box(-3.2, 1.0, front + 0.02, 0.03, 0.16, 0.05);
  opening(s, -0.7, 1.12, 3.1, 1.06, front, 0.9, { cols: 1, rows: 1 }); k.mat(TIMBER, LARCH, { rough: 0.5, snow: false }).box(-0.7, 1.1, front + 0.16, 3.5, 0.07, 0.62); // the counter
  k.mat(TIMBER, DARK, { rough: 0.8, snow: false }); for (const y of [1.55, 1.88]) k.box(-0.7, y, front - 0.75, 3.05, 0.03, 0.22); for (let i = 0; i < 17; i++) { const x = -2.1 + i * 0.175, up = i % 3 !== 1; k.mat(PAINT, [0x35563a, 0x6b3a1a, 0xcfe0dc, 0x7a1f1a, 0xd8a024][i * 7 % 5], { rough: 0.12, snow: false }).tube([x, 1.565, front - 0.75], [x, up ? 1.72 : 1.69, front - 0.75], 0.034, 0.034, 7, false).tube([x, up ? 1.72 : 1.69, front - 0.75], [x, up ? 1.82 : 1.74, front - 0.75], 0.014, 0.012, 6); if (i % 2) s.glass(LAGER, x, 1.895, front - 0.75, 0); }
  k.mat(STEEL, 0xd0b070, { rough: 0.2, snow: false }).tube([-1.5, 1.13, front + 0.02], [-1.5, 1.52, front + 0.02], 0.045, 0.045, 10).tube([-1.78, 1.52, front + 0.02], [-1.22, 1.52, front + 0.02], 0.04, 0.04, 10); for (const x of [-1.7, -1.5, -1.3]) { k.mat(STEEL, 0xd0b070, { rough: 0.2, snow: false }).tube([x, 1.5, front + 0.02], [x, 1.42, front + 0.13], 0.012, 0.012, 5); k.mat(PAINT, DARK, { snow: false }).tube([x, 1.55, front + 0.02], [x, 1.7, front - 0.02], 0.014, 0.022, 6); }
  for (const [x, l] of [[-0.75, 0.85], [-0.55, 0.8], [-0.62, 0.9]]) beer(s, x, 1.135, front + 0.14 + (x + 0.6) * 0.5, l, LAGER, false); mug(s, 0.1, 1.135, front + 0.2, RED); mug(s, 0.26, 1.135, front + 0.12, CREAM); lantern(s, 0.68, 1.135, front + 0.12);
  snug(s, 3.0, 0.75, 2.5, 1.43, front, 0.35); beer(s, 2.82, 1.11, front - 0.62, 0.6); s.glass(DARK_BEER, 3.2, 1.11, front - 0.74, 0.75); s.person(2.32, 0.81, front - 0.68, PI / 2, 'sit', null, 'snug', { clips: ['sittell', 'sitlaugh', 'sitwarm'] }).person(3.68, 0.81, front - 0.68, -PI / 2, 'sit', null, 'snug', { clips: ['sitwarm', 'sittalk', 'sitlaugh'] });
  k.mat(TIMBER, 0x6f4526, { rough: 0.8 }).box(3.0, 0.6, front + 0.14, 2.4, 0.2, 0.24); garland(s, [1.85, 0.72, front + 0.16], [4.15, 0.72, front + 0.16], 0.03); garland(s, [-2.35, 2.24, front + 0.08], [0.95, 2.24, front + 0.08], 0.07); garland(s, [-4.1, 2.24, front + 0.08], [-3.0, 2.24, front + 0.08], 0.05);
  leanTo(s, 0, 9.9, 2.62, 0.1, 2.05, 0.18); s.sign('bar_sign', -0.2, 3.24, 1.3, 4.6); k.mat(TIMBER, DARK, { rough: 0.8 }).box(-0.2, 3.24, 1.26, 4.72, 0.87, 0.05); for (const x of [-1.9, 1.5]) { k.mat(STEEL, IRON, { snow: false }).beam([x, 3.66, 1.27], [x, 3.8, 1.62], 0.025); lantern(s, x, 3.5, 1.68, 0, 1.1); }
  s.lamp(-0.7, 2.0, front + 0.35, 1.3).lamp(3.0, 1.75, front + 0.3, 0.55).lamp(-0.2, 3.65, 1.9, 0.5); s.sign('bar_chalkboard', 1.32, 1.45, front + 0.012, 0.6, 0, { snow: false }).sign('bar_concert', -2.62, 1.5, front + 0.012, 0.42, 0, { snow: false }).sign('enamel_mustard', -4.36, 1.5, front + 0.012, 0.34, 0, { snow: false }).sign('note_skis', -3.55, 0.78, front + 0.0, 0.3, 0, { snow: false }); s.sign('enamel_cocoa', 5.16, 1.72, 0.05, 0.42, 0, { snow: false }).sign('poster_murren', -5.18, 1.95, 0.05, 0.6, 0, { snow: false });
  { const x = 5.55, y = 2.95; k.mat(STEEL, IRON, { rough: 0.5 }).beam([x, y + 0.42, 0.06], [x, y + 0.42, 1.95], 0.04).beam([x, y - 0.25, 0.06], [x, y + 0.4, 0.85], 0.03).beam([x, y + 0.42, 1.25], [x, y + 0.36, 1.25], 0.02).beam([x, y + 0.42, 1.8], [x, y + 0.36, 1.8], 0.02); s.sign('bar_hanging', x, y - 0.06, 1.52, 0.86, PI / 2, { back: true }); }
  firewood(s, -6.5, 0.32, 2.4, 1.25, F); firewood(s, 6.6, 0.32, 2.0, 0.95, F); 

  // the balcony table: a long board along the rail, with one bench so that everybody faces the mountains
  const seat = (id, x, z, yaw) => { const p = s.world(x, F + 0.46, z), q = s.world(x, F, z - 0.62), c = Math.cos(yaw), n = Math.sin(yaw), gx = x - 0.33 * c + 0.5 * n, gz = z + 0.33 * n + 0.5 * c; s.glow(STEAM, gx, F + 0.9, gz, 0.1, 0, 0.5); seats.push({ id, steam: s.soft.length - 1, x: p[0], y: p[1], z: p[2], yaw: WALL.bar[3] + yaw, out: q }); s.sign('bar_mat', gx, F + 0.763, gz, 0.094, 0.4, { pitch: PI / 2, snow: false }).mark(RING, gx, F + 0.763, gz, 0.036, 0.036, 0.6).mark(SHADOW, gx, F + 0.762, gz, 0.075, 0.075, 0.55); }, top = F + 0.76;
  table(s, 1.5, 9.92, 5.0, 0.62, { y: F }); bench(s, 1.5, 9.18, 5.0, { y: F, fleeces: [-2.0, -0.95, 0.05, 1.36, 2.12] }); seat('rail', 1.55, 9.2, 0.16);
  s.glass(LAGER, 0.95, top, 9.98, 0.12); s.mark(RING, 0.95, top, 9.98, 0.035, 0.035, 0.5).mark(RING, 1.66, top, 9.72, 0.036, 0.036, 0.35).mark(RING, 1.0, top, 9.78, 0.036, 0.036, 0.4); beer(s, 2.5, top, 10.08, 0.55, DARK_BEER); mug(s, 3.72, top, 9.78, RED); lantern(s, 2.12, top, 10.04, 0.4); lantern(s, 0.02, top, 10.02, 0.4); lantern(s, 3.86, top, 10.04, 0.34, 0.9);
  platter(s, 1.72, top, 9.97, -0.18); jass(s, 3.12, top, 9.86, 0.06); menu(s, 0.72, top, 9.76, 0.35); menu(s, -0.42, top, 9.84, -0.2);
  s.person(0.42, F + 0.46, 9.2, 0.1, 'sit', 'beer', 'balcony', { clips: ['sitbeer', 'sitbeer', 'sitlaugh'], faces: 1 }).person(2.75, F + 0.46, 9.2, 0.2, 'sit', null, 'balcony', { clips: ['sittell', 'sitwarm', 'sitlaugh', 'sittalk'], faces: 3.55 }).person(3.55, F + 0.46, 9.2, -0.25, 'sit', null, 'balcony', { clips: ['sitwarm', 'sitlaugh', 'sittell'], faces: 2.75 });
  table(s, -5.2, 8.22, 4.2, 0.6, { y: F }); bench(s, -5.2, 7.5, 4.2, { y: F, fleeces: [-1.5, -0.4, 0.75, 1.5] }); seat('corner', -4.45, 7.52, 0.3); lantern(s, -5.0, top, 8.34, 0.36); beer(s, -5.62, top, 8.1, 0.5, DARK_BEER); mug(s, -6.62, top, 8.06, GREEN); menu(s, -4.05, top, 8.2, 0.2); s.person(-5.6, F + 0.46, 7.52, 0.15, 'sit', 'beer', 'corner', { clips: ['sitbeer', 'sitlaugh', 'sitbeer'] }).person(-6.7, F + 0.46, 7.52, 0.35, 'sit', null, 'corner', { clips: ['sittell', 'sitwarm', 'sitlaugh'] });
  // a big table for two families, along the house side of the deck
  s.sub(6.5, F, 5.4, PI / 2, () => { table(s, 0, 0, 2.6, 0.8); for (const e of [-1, 1]) bench(s, 0, e * 0.72, 2.6, { fleeces: [-0.7, 0.6] }); beer(s, -0.6, 0.76, 0.2, 0.7); beer(s, 0.55, 0.76, -0.2, 0.35, DARK_BEER); beer(s, 0.72, 0.76, 0.22, 0.8, PUNCH); mug(s, -0.7, 0.76, -0.2, CREAM); lantern(s, 0, 0.76, 0, 0.36); platter(s, 0.2, 0.76, 0.2, 0.4); s.sign('bar_table', 0.02, 0.8, -0.24, 0.17, 0.3, { pitch: 0.25, back: true, snow: false }); for (const [x, e, prop, clips] of [[-0.7, -1, 'beer', ['sitbeer', 'sitlaugh']], [0.6, -1, null, ['sittell', 'sitwarm', 'sittalk']], [0.6, 1, null, ['sitlaugh', 'sittalk', 'sitwarm']]]) s.person(x, 0.46, e * 0.7, e > 0 ? PI : 0, 'sit', prop, 'family', { clips }); });
  // round the fire: a bench with a narrow table for looking over the flames at the mountains, one to either side, and a dog that has walked enough
  const fx = -3.9, fz = 4.78; fireBowl(s, fx, fz, F); bench(s, fx, 2.86, 2.1, { y: F, fleeces: [-0.62, 0.05, 0.68] }); table(s, fx, 3.46, 1.9, 0.42, { y: F }); seat('fire', fx - 0.05, 2.88, 0.05); lantern(s, fx + 0.42, top, 3.52, 0.26, 0.85); menu(s, fx - 0.72, top, 3.46, 0.3); mug(s, fx + 0.74, top, 3.42, CREAM); s.person(fx + 0.72, F + 0.46, 2.88, -0.25, 'sit', null, 'fire', { clips: ['sitwarm', 'sitfire', 'sitlaugh'] });
  for (const [a, f, who] of [[1.62, [-0.35, 0.35], [[-0.35, 'sitfire', 'sitlaugh', 'sitfire'], [0.35, 'sittell', 'sitfire', 'sittalk']]], [-1.7, [0], [[0.05, 'sitbeer', 'sitlaugh', 'sitbeer']]]]) s.sub(fx + Math.sin(a) * 1.72, F, fz + Math.cos(a) * 1.72, a + PI, () => { bench(s, 0, 0, f.length > 1 ? 1.5 : 1.2, { fleeces: f }); for (const [x, ...clips] of who) s.person(x, 0.46, 0, 0, 'sit', clips[0] === 'sitbeer' ? 'beer' : null, 'fire', { clips }); }); s.person(fx - 0.95, F, fz + 0.98, -2.15, 'dog');
  barrel(s, 1.5, 3.9, F); beer(s, 1.62, F + 1, 3.72, 0.4, DARK_BEER); lantern(s, 1.52, F + 1, 4.05); for (const [a, pose] of [[0.6, 'cheers'], [2.6, 'cheers'], [4.4, 'stand']]) s.person(1.5 + Math.sin(a) * 0.76, F, 3.9 + Math.cos(a) * 0.76, a + PI, pose, 'beer', 'barrel');
  // the trio beside the window, from six o'clock
  hackbrett(s, 4.95, 2.85, F, 0.1); stool(s, 6.15, 2.4, F); s.person(4.95, F, 2.42, 0.1, 'stand', 'hackbrett', 'trio').person(6.15, F + 0.46, 2.4, -0.15, 'sit', 'accordion', 'trio').person(7.15, F, 2.45, -0.35, 'stand', 'bass', 'trio'); s.lamp(6.0, 2.75, 2.9, 1.15); lantern(s, 6.0, 2.85, 1.5, 0, 1.1); k.mat(STEEL, IRON, { snow: false }).beam([6.0, 3.2, 0.06], [6.0, 3.2, 1.5], 0.028).beam([6.0, 2.75, 0.06], [6.0, 3.18, 0.7], 0.022);
  barrel(s, 4.1, 5.4, F); mug(s, 4.0, F + 1, 5.35, RED); mug(s, 4.25, F + 1, 5.5, CREAM); lantern(s, 4.12, F + 1, 5.2); s.person(-0.75, F, 0.95, 0, 'stand', null, 'staff').person(0.45, F, 2.6, PI + 0.2, 'lean', null, 'hatch').person(-2.9, F, 2.1, 0.6, 'stand', 'tray', 'waiter').person(7.3, F, 7.9, 0.5, 'lean', 'beer', 'rail');
  // bulbs from the balcony above to posts along the rail
  const post = (x, z, y = 2.75) => { k.mat(TIMBER, DARK, { rough: 0.85 }).box(x, F + y / 2, z, 0.1, y, 0.1); return [x, F + y - 0.05, z]; };
  const wall = [[-5.1, 3.75, 1.2], [0.2, 4.15, 0.12], [5.1, 3.75, 1.2]], rail = [post(-7.95, Z - 0.05), post(-1.42, 10.45), post(5.45, Z - 0.05), post(7.95, Z - 0.05)], side = [post(-7.95, 4.7), post(7.95, 0.4)]; // none in front of the good seat
  for (const [a, b, l] of [[wall[0], rail[0], 1], [wall[0], rail[1], 1], [wall[1], rail[1], 0], [wall[1], rail[2], 1], [wall[2], rail[2], 0], [wall[2], rail[3], 1]]) string(s, a, b, { light: l, sag: 0.55 });
  for (let i = 0; i < 3; i++) string(s, rail[i], rail[i + 1], { sag: 0.32, light: i < 2 ? 1 : 0 }); string(s, side[0], rail[0], { sag: 0.25 }); string(s, wall[0], side[0], { sag: 0.4 }); string(s, wall[2], side[1], { sag: 0.3 });
  // outside: skis left in the snow by the step, lanterns along the way in
  const out = (x, z) => { const [px, , pz] = s.world(x, 0, z); return T.height(px, pz) - WALL.bar[1]; };
  SHOP_SKIS.forEach(([a, b], i) => { const x = -10.6 - i * 0.42 + 0.1 * Math.sin(i * 5), z = 5.0 + 0.28 * Math.sin(i * 2.3); skis(s, x, out(x, z) - 0.28, z, PI * 0.5 + 0.7 * Math.sin(i * 3.1), 0.12 * Math.sin(i * 1.9), a, b); }); board(s, -9.7, out(-9.7, 5.4) - 0.3, 5.4, 0.5, -0.12, 0x5a3a63, OCHRE);
  for (const [x, z] of [[-8.75, 1.15], [-8.75, 5.1], [-11.6, 1.5]]) lantern(s, x, out(x, z) - 0.02, z, 0, 1.3); heap(s, -9.4, 6.8, 1.5, 0.9, 0.7, out(-9.4, 6.8), 1); heap(s, 9.2, 1.5, 1.1, 1.7, 0.8, out(9.2, 1.5), 3); loaf(k, [-7.7, F, Z - 0.12], [-2.8, F, Z - 0.12], 0.22, 0.09, 2); loaf(k, [7.7, F, 1.2], [7.75, F, 3.4], 0.4, 0.14, 5);
  const bar = { x: s.world(1.55, 0, 9.2)[0], z: s.world(1.55, 0, 9.2)[2], y: WALL.bar[1] + F }, music = s.world(5.8, 1.9, 2.4), hearth = s.world(-3.9, F + 0.6, 4.78);
  s.at(0, 0, 0, 0); { const [x, z, h] = [3582.3, 5475.0, 12], y = T.height(x, z); for (let i = 0; i < 74; i++) { const t = 0.1 + 0.86 * (1 - (1 - i / 74) ** 1.35), a = i * 1.32, r = 0.158 * h * (1 - t) ** 0.8 * Math.min(1, 0.55 + t * 2.2) * 0.98, p = [x + Math.cos(a) * r, y + t * h, z + Math.sin(a) * r]; k.mat(BULBS, CREAM, { snow: false }).box(...p, 0.045, 0.045, 0.045); s.glow(HALO, ...p, 0.3, 0.9); } } // little lights on the spruce beside the terrace
  return { site: s, seats, spots: [{ id: 'bar', name: NAMES.bar, ...bar }], sources: [{ kind: 'bar', x: music[0], y: music[1], z: music[2] }, { kind: 'fire', x: hearth[0], y: hearth[1], z: hearth[2] }], wall: [[...WALL.bar, 5.9, 6.4]], perches: [[4.75, 10.42], [-0.62, 10.42], [5.12, 10.42]].map(([x, z]) => { const p = s.world(x, F + 0.965, z); return { x: p[0], y: p[1], z: p[2], tame: true, taken: false }; }) };
}

/** The ski shop and the stall, with light strung between the houses. */
export function lane(T) {
  const s = new Site(WALL.shop.slice(0, 3)), { k } = s;
  s.at(WALL.shop[0], WALL.shop[1] + 1.02, WALL.shop[2], WALL.shop[3]); s.sub(1.5, 0, 0, 0, () => {
    shopfront(s); rack(s, -5.1, 1.5, 1.7, SHOP_SKIS.slice(1, 5), -0.12); rack(s, 4.75, 1.45, 1.3, [[0x2f6f8f, null], [0xb8281c, null], [0xc8a12a, null]], 0.02); s.person(-2.4, 0.02, 2.35, PI - 0.15, 'stand', null, 'window').person(-3.1, 0.02, 2.5, PI + 0.35, 'stand', null, 'window').person(3.2, 0.1, 3.6, -0.7, 'stand', 'skis', 'lane');
    heap(s, -6.5, 1.2, 0.8, 1.3, 0.6, -0.4, 2);
  });
  const door = s.world(1.5, 0, 2.9);

  // ---- the stall in the crook of the lane, and light strung between the houses
  const G = (x, z) => T.height(x, z), hx = 3559.2, hz = 5466.6, hy = G(hx, hz); s.at(hx, hy + 0.02, hz, 0.86); hut(s);
  for (const [x, z] of [[-1.7, 3.0], [1.9, 2.8]]) { const [px, , pz] = s.world(x, 0, z), y = G(px, pz) - hy - 0.02; barrel(s, x, z, y); mug(s, x - 0.1, y + 1, z, CREAM); s.glass(PUNCH, x + 0.14, y + 1, z + 0.08, 0.7); lantern(s, x, y + 1, z - 0.16, 0.5); } s.lamp(0, 1.75, 1.75, 2.4);
  for (const [x, z, yaw, pose, prop] of [[-2.35, 3.2, 1.7, 'cheers', 'beer'], [-1.3, 3.65, 3.6, 'stand', 'beer'], [2.5, 3.1, -2.0, 'cheers', 'beer'], [0.3, 2.0, PI, 'stand', null]]) { const [px, , pz] = s.world(x, 0, z); s.person(x, G(px, pz) - hy - 0.02, z, yaw, pose, prop, 'stall'); } s.person(0.2, 0, 0.1, 0, 'stand', null, 'staff');
  const stall = s.world(0, 1, 0);
  // the way to the bar, on the gable that faces the lane
  s.at(3578.9, G(3577, 5466.5), 5464.2, WALL.bar[3] - PI / 2); k.mat(TIMBER, DARK, { rough: 0.8 }).box(0, 2.75, 0.06, 4.2, 0.86, 0.06); s.sign('bar_way', 0, 2.75, 0.1, 4.05); for (const x of [-1.3, 1.3]) { k.mat(STEEL, IRON, { snow: false }).beam([x, 3.2, 0.06], [x, 3.34, 0.5], 0.025); lantern(s, x, 3.04, 0.56, 0, 1.1); } s.lamp(0, 3.1, 0.75, 0.7);
  s.at(0, 0, 0, 0); const A = [3574.6, 1655.9 + 4.7, 5478.1], B = [3557.4, 1655.8 + 5.2, 5476.0], C = [hx + 1.1, hy + 3.1, hz + 1.3], D = [3578.6, 1655.9 + 4.3, 5464.4], E = [3566.4, 1655.9 + 5.0, 5480.4];
  for (const [a, b, l] of [[E, C, 1], [B, E, 1], [A, D, 1]]) string(s, a, b, { sag: 0.8, gap: 0.7, light: l }); for (const [a, b] of [[B, C], [E, [3574.0, 1655.9 + 4.5, 5462.0]]]) string(s, a, b, { sag: 0.7, gap: 0.42, flags: true, bulbs: false });
  for (const [x, z, yaw, p] of [[3576.9, 5470.0, -2.4, 0.9], [3565.2, 5461.4, 0.6, 0.8]]) lampPost(s, x, z, G(x, z), 2.7, p, yaw);
  for (const [x, z, yaw] of [[3564.9, 5474.1, 0.4], [3570.5, 5468.0, 2.6]]) s.crowd.push({ x, y: G(x, z), z, yaw, pose: 'walk', prop: 'skis', group: 'lane' });
  return { site: s, seats: [], spots: [{ id: 'shop', name: NAMES.shop, x: door[0], z: door[2], y: G(door[0], door[2]), yaw: WALL.shop[3] }], sources: [{ kind: 'stall', x: stall[0], y: stall[1], z: stall[2] }], wall: [[...WALL.shop, 7, 6]] };
}

export function lauterbrunnen(T) {
  const s = new Site([WALL.low[0], 800, WALL.low[2]]), [x, , z, yaw] = WALL.low; s.at(x, 0, z, yaw); const f = s.world(0.6, 0, 1.9), y = T.height(f[0], f[2]) + 0.03; s.at(x, y, z, yaw);
  s.sub(0.6, 0, 0, 0, () => { shopfront(s, { half: true }); rack(s, -3.7, 1.0, 1.4, SHOP_SKIS.slice(0, 3), -0.1); }); const door = s.world(1.95, 0, 2.8), a = s.world(-1.2, 0, 2.6), b = s.world(-4.5, 0, 4.2);
  s.crowd.push({ x: a[0], y: T.height(a[0], a[2]), z: a[2], yaw: yaw + PI, pose: 'stand', prop: null, group: 'window' }, { x: b[0], y: T.height(b[0], b[2]), z: b[2], yaw: yaw + PI / 2, pose: 'walk', prop: 'skis', group: 'road' });
  return { site: s, seats: [], spots: [{ id: 'shop', name: NAMES.shopLow, x: door[0], z: door[2], y: T.height(door[0], door[2]), yaw }], sources: [], wall: [[x, y, z, yaw, 5.5, 6]] };
}
