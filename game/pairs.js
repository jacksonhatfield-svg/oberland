// The skis and boards in the shop: what each is for, how it is built and what it is drawn with. How they handle is in sports/slide.js, under the same ids.

/** Length and turn radius as printed, widths at tip, waist and tail in millimetres, and the meters: turn, speed, float, spin, climb, each out of five. */
const pair = (id, name, kind, line, len, radius, [tip, waist, end], meters, build) => ({ id, name, kind, line, len, radius, tip, waist, end, meters, ...build });
/** `nose` and `tail` are how long the rounded ends are, `rocker` how far tip and tail lift off the snow, all in metres. `paint` replaces the red of the side walls and bindings. */
export const SKIS = [
  pair('grat', 'Grat 84', 'All-mountain', 'Goes anywhere and forgives most things.', 172, 16, [128, 84, 112], [3, 3, 3, 3, 3], { nose: 0.18, tail: 0.07, rocker: [0.115, 0.032], paint: 0xb8281c }),
  pair('direkt', 'Direkt 67', 'Race', 'Short, sharp turns on hard snow, nothing else.', 165, 13, [122, 67, 104], [5, 5, 1, 2, 1], { nose: 0.12, tail: 0.03, rocker: [0.085, 0.01], paint: 0xc62d20, binding: 'race' }),
  pair('guxa', 'Guxa 112', 'Powder', 'Floats where the others sink. Slow to turn.', 186, 21, [140, 112, 130], [2, 4, 5, 2, 2], { nose: 0.26, tail: 0.15, rocker: [0.165, 0.075], paint: 0x2f7296 }),
  pair('gumpi', 'Gumpi 92', 'Park', 'Same at both ends, so it lands backwards.', 177, 18, [120, 92, 120], [3, 2, 3, 5, 2], { nose: 0.18, tail: 0.17, rocker: [0.115, 0.11], paint: 0x1f7a64 }),
  pair('fell', 'Fell 88', 'Touring', 'Light, with skins that hold on the way up.', 170, 17, [123, 88, 108], [3, 2, 3, 2, 5], { nose: 0.18, tail: 0.05, rocker: [0.12, 0.026], paint: 0xc8262a, binding: 'touring' }),
];
export const BOARDS = [
  pair('plangge', 'Plangge 158', 'All-mountain', 'Steady in everything, easy to steer late.', 158, 15, [298, 254, 298], [3, 3, 3, 3, 3], { nose: 0.28, tail: 0.23, rocker: [0.085, 0.08], paint: 0xd9a514 }),
  pair('bretzeli', 'Bretzeli 151', 'Park', 'Quick to spin, and it lands either way.', 151, 13, [290, 252, 290], [4, 2, 2, 5, 2], { nose: 0.26, tail: 0.25, rocker: [0.095, 0.095], paint: 0x8a5a22 }),
  pair('schwalbe', 'Schwalbe 162', 'Powder', 'The split tail sinks and the nose stays up.', 162, 18, [312, 262, 292], [2, 4, 5, 1, 2], { nose: 0.3, tail: 0, fork: [0.17, 0.0675, 0.102], rocker: [0.15, 0.045], paint: 0xa83a22 }),
];
export const METERS = ['Turn', 'Speed', 'Float', 'Spin', 'Climb'];
export const pairById = (id) => SKIS.find((p) => p.id === id) || BOARDS.find((p) => p.id === id);

/** Half the width in metres at `v` along the length, tail 0 to tip 1. */
export function outer({ len, tip, waist, end, nose, tail, fork }, v) {
  const s = v * 2 - 1, L = len / 100, cut = (waist + ((s > 0 ? tip : end) - waist) * Math.abs(s) ** 1.8) / 2000, e = s > 0 ? ((1 - v) * L) / nose : tail ? (v * L) / tail : 1;
  if (fork && v * L < fork[1]) return fork[2] + (cut - fork[2]) * Math.min(1, (v * L) / fork[1]);
  return cut * (e < 1 ? Math.sqrt(Math.max(0, 1 - (1 - e) ** 2.4)) : 1);
}
/** Half the width of the cut in a split tail. */
export const inner = ({ len, fork }, v) => (fork ? fork[2] * Math.max(0, 1 - (v * len) / 100 / fork[0]) : 0);
