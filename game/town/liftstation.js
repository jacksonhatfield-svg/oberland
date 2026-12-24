// What people need at a lift: its name over the way in, a clock, notices, a counter, somewhere to sit and somewhere to lean the skis.
import { PAINT, STEEL, TIMBER, LAMP } from '../kit.js';
import { bench, bin, ticketMachine, skiRack, noticeCase, planter, iron, slab } from './furniture.js';
import { signOf } from './station.js';

const BOARDS = ['allmendhubel', 'kandahar', 'muttleren', 'riggli', 'winteregg', 'maulerhubel', 'schiltgrat', 'wixi', 'fallboden', 'innerwengen', 'lauberhorn', 'laeger'], POSTERS = ['poster_birg', 'poster_moonlight', 'poster_race', 'poster_flying_day', 'poster_alpabzug', 'poster_wengernalp'];
const plain = (s) => s.toLowerCase().normalize('NFD').replace(/[^a-z]/g, '');
const ROUTES = [['stechelbergmurren', 'stechelberg_murren'], ['stechelberggimmelwald', 'stechelberg_gimmelwald'], ['gimmelwaldmurren', 'gimmelwald_murren'], ['murrenbirg', 'murren_birg'], ['lauterbrunnengrutschalp', 'lauterbrunnen_gruetschalp']];
/** The name board of a lift, or undefined if none was drawn for it. */
export function boardOf(line) { const n = plain(line), hit = ROUTES.find(([a]) => a === n)?.[1] || BOARDS.find((b) => n === plain(b) || b === 'laeger' && n === 'lager'); return hit && `lift_${hit}`; }

/** A frame of its own for a piece: x, z and a turn within the frame `o`, `y` above it. */
const within = (k, [ox, oy, oz, c, s], x, z, turn, y = 0) => k.at(ox + x * c + z * s, oy + y, oz - x * s + z * c, Math.atan2(s, c) + turn);
const glued = (k, fit, name, x, y, w, h) => { k.mat(PAINT, 0x31383c, { rough: 0.5, snow: false }).box(x, y, 0.02, w + 0.1, h + 0.1, 0.04); fit.pin(k, name, x, y, 0.045, 0, { w, snow: false, glow: 0.3 }); };

/** The hall of a cable car: W half its width, D its depth, `roof` the height of the eaves, `below` how far down the ground lies. The kit is in the hall's frame and stays in it. */
export function dressHall(k, fit, { line, name, W, D, roof, below, seed }) {
  const o = k.o, board = boardOf(line), sign = signOf(name), poster = (i) => POSTERS[(seed + i) % POSTERS.length];
  if (board) { fit.pin(k, board, 0, roof + 0.58, D - 0.15, 0, { w: 3.4, snow: false, glow: 0.8 }); for (const s of [-1, 1]) fit.pin(k, board, s * (W + 0.13), roof - 1.2, D - 3.4, s * Math.PI / 2, { w: 3.4, snow: false, glow: 0.6 }); }
  for (const s of [-1, 1]) { // gutters and pipes, and what lines the platforms inside
    k.mat(STEEL, 0x5f6569, { rough: 0.5 }).beam([s * (W + 1.16), roof + 0.2, -0.9], [s * (W + 1.16), roof + 0.2, D + 1.5], 0.14, 0.12).beam([s * (W + 1.12), roof + 0.16, 0.25], [s * (W + 0.2), roof - 0.5, 0.25], 0.08).beam([s * (W + 0.2), roof - 0.5, 0.25], [s * (W + 0.2), below, 0.25], 0.08);
    within(k, o, s * (W - 0.1), 5.2, -s * Math.PI / 2); bench(k, 0, 0.42, 2.2); glued(k, fit, poster(s > 0 ? 0 : 3), -1.7, 1.75, 0.7, 1.01); glued(k, fit, poster(s > 0 ? 1 : 4), 1.7, 1.75, 0.7, 1.01); bin(k, 1.75, 0.4);
    within(k, o, s * (W - 0.1), 9.2, -s * Math.PI / 2); skiRack(k, 0, 0.35, 1.9, seed + s); k.o = o;
  }
  within(k, o, 4.9, 0.1, 0); ticketMachine(k, fit, 0, 0.4); within(k, o, -4.6, 0.08, 0); fit.pin(k, 'avalanche_level', 0.9, 1.7, 0.06, 0, { w: 0.4, snow: false }); k.o = o; glued(k, fit, 'poster_murren', -4.9, 1.75, 0.7, 1.01); fit.clock(k, 0, 2.65, 0.1, 0.7, 0, false);
  within(k, o, 0, -0.08, Math.PI); // the way in at the back: a porch with the station's name, benches and notices to either side
  k.mat(...slab).box(0, (below - 1.4) / 2 - 0.03, 1.15, 8.6, 1.4 - below, 2.1).mat(TIMBER, 0x5d4029, { rough: 0.85 }).box(0, 3.02, 0.95, 8.4, 0.12, 0.14); for (const x of [-4.1, -1.45, 1.45, 4.1]) k.box(x, 1.45, 1.95, 0.15, 2.95, 0.15).beam([x, 2.4, 1.95], [x, 2.95, 1.35], 0.09).box(x, 2.98, 1.05, 0.13, 0.14, 2.1); k.box(0, 2.9, 1.95, 8.5, 0.16, 0.16);
  const R = 4.55; k.mat(STEEL, 0x3f4448, { rough: 0.7 }).quad([-R, 3.0, 2.45], [R, 3.0, 2.45], [R, 3.42, 0], [-R, 3.42, 0]).mat(TIMBER, 0x8a5f39, { rough: 0.85, snow: false }).quad([R, 2.96, 2.45], [-R, 2.96, 2.45], [-R, 3.36, 0], [R, 3.36, 0]).mat(PAINT, 0xd8d3c8, { rough: 0.6 }).box(0, 2.99, 2.46, 2 * R, 0.13, 0.04);
  k.mat(PAINT, 0x23282b, { rough: 0.5 }).box(0, 2.62, 2.05, 2.5, 0.46, 0.05); fit.pin(k, sign, 0, 2.62, 2.08, 0, { w: 2.4, snow: false, glow: 0.8 }); k.mat(LAMP, 0xfff2dc, { snow: false }).box(-1.9, 2.84, 1.1, 0.7, 0.06, 0.14).box(1.9, 2.84, 1.1, 0.7, 0.06, 0.14); fit.lamp(k, 0, 1.6);
  bench(k, 2.75, 0.45, 2.1); bench(k, -2.75, 0.45, 2.1); glued(k, fit, poster(2), -2.75, 1.85, 0.7, 1.01); glued(k, fit, poster(5), 2.75, 1.85, 0.7, 1.01); fit.pin(k, 'plate_tickets', 0, 2.32, 0.1, 0, { snow: false, glow: 0.5 });
  fit.floor(k, [[-4.3, 0.02, 0.1], [4.3, 0.02, 0.1], [4.3, 0.02, 2.2], [-4.3, 0.02, 2.2]]); k.o = o; for (const [a, b] of [[[-W, 0], [W, 0]], [[-W, 0], [-W, D]], [[W, 0], [W, D]]]) fit.wall(k, a, b, below, roof);
}

/** Round the foot of a chairlift. `top` is the height of the hood's lower edge, `ground(x, z)` that of the snow in the kit's frame. */
export function dressChairlift(k, fit, { line, bottom, top, ground, seed }) {
  const o = k.o, board = boardOf(line.replace(/ .*station$/, '')); if (board) for (const s of [-1, 1]) fit.pin(k, board, s * 1.665, top + 0.29, 1.7, s * Math.PI / 2, { w: 2.0, snow: false, glow: 0.6 });
  const put = (x, z, turn, build) => { within(k, o, x, z, turn, ground(x, z)); build(); k.o = o; };
  fit.pin(k, 'note_brake', -5.1, 1.0, 2.4 + 1.36, 0, { w: 0.5, snow: false }); k.mat(LAMP, 0xfff2dc, { snow: false }).box(-3.8, 2.24, 2.4, 0.04, 0.12, 0.6); fit.lamp(k, -3.3, 2.4);
  if (bottom) { // where people wait
    put(4.9, -1.2, Math.PI + 0.3, () => noticeCase(k, fit, [POSTERS[seed % 6], POSTERS[(seed + 2) % 6]], 0, 0, [0.76, 0.76])); put(5.6, 2.4, -Math.PI / 2, () => skiRack(k, 0, 0, 2.4, seed)); put(-5.1, 0.35, Math.PI, () => bench(k, 0, 0, 1.8)); put(-6.8, 0.7, Math.PI, () => bin(k, 0, 0));
    for (const s of [-1, 1]) put(s * 1.35, -2.6, 0, () => { k.mat(...iron); for (const z of [-1.6, 0, 1.6]) k.box(0, 0.4, z, 0.05, 1.3, 0.05); k.mat(PAINT, 0xb5342a, { rough: 0.5 }).box(0, 0.95, 0, 0.05, 0.09, 3.3); }); // the lane to line up in
  } else put(4.6, 4.5, -Math.PI / 2, () => { noticeCase(k, fit, ['poster_birg'], 0, 0, [0.76]); });
}
