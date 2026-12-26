// The run: where it goes, and what happens where. Numbers only, no three.js, so the ground (game/earth/run.js), the game (game/run.js) and the scripted riders
// (tools/run.mjs) all read the same line. Metres, x east and z south; yaw 0 is south and 1.57 east; speeds in m/s.
import { trace } from '../earth/trace.js';

export const START = { x: 1420, z: 3822, yaw: 1.55, sport: 'ski', speed: 5 }, SNOW = 1350; // the snow lies lower than elsewhere, so that the wall is white to its rim
export const LAND = { x: 4430, z: 2425, r: 90 }, RIM = { x: 4006, z: 3967 };
/** [x, z, the speed a good rider has there]. */
export const LINE = [
  [1420, 3822, 12], [1500, 3828, 24], [1560, 3838, 25], [1620, 3846, 25], [1700, 3850, 26], [1780, 3850, 27], [1850, 3845, 29], [1900, 3836, 32], [1950, 3828, 31], [2020, 3823, 31], [2100, 3823, 29], [2200, 3827, 28], [2300, 3830, 31], [2350, 3836, 30],
  [2395, 3860, 32], [2436, 3898, 30], [2494, 3953, 31], [2560, 4008, 30], [2618, 4053, 28], [2681, 4103, 28], [2741, 4156, 29], [2802, 4208, 28], [2865, 4257, 30], [2930, 4289, 30], [3000, 4305, 28],
  [3100, 4313, 28], [3200, 4318, 28], [3300, 4316, 29], [3400, 4308, 31], [3456, 4290, 30], [3498, 4256, 28], [3532, 4208, 27], [3558, 4154, 26],
  [3578, 4108, 25], [3597, 4078, 22], [3624, 4050, 20], [3656, 4033, 19], [3688, 4032, 19], [3722, 4041, 19], [3756, 4047, 20], [3786, 4041, 25], [3814, 4028, 40], [3846, 4016, 45], [3880, 4004, 45], [3914, 3993, 45], [3946, 3982, 45], [3986, 3969, 45], [4060, 3951, 45],
];

/** On the line, seconds of fall ahead before the wingsuit is offered: its jumps have 2 to 5, the wall has 9. Elsewhere 2.2 are enough. */
export const SUIT = 6;

/** Where the suit glides by itself on the run: in front of Staubbach, some 140 m above the grass, from where the canopy reaches the meadow. Pulled from PULL on. */
export const GLIDE = { x: 4385, y: 975, z: 2640 }, PULL = 2690;
/** Where a rider who has fallen on the way through the air stands again: metres along the line, with enough way on for the railway. */
export const EDGE = { s: 2790, speed: 27 };

/** The way through the air after the rim: [x, z, height]. Past Buechenbach's fall, along the wall and out in front of Staubbach. */
export const FLIGHT = [[4290, 3720, 1480], [4338, 3400, 1285], [4330, 3080, 1160], [4375, 2760, 1040], [4395, 2540, 950], [4380, 2380, 900], [4380, 2000, 800]];

/** Where something happens: `s` metres along the line, or `z` once the rider is in the air. */
export const BEATS = [
  { id: 'start', s: 0, title: 'Bietenhorn' }, { id: 'drop-in', s: 240, title: 'First air' }, { id: 'step', s: 480, title: 'The step' }, { id: 'cornice', s: 890, title: 'The cornice' }, { id: 'larches', s: 1120, title: 'Through the larches' },
  { id: 'shoulder', s: 1670, title: 'Maulerhubel' }, { id: 'bank', s: 2240, title: 'The banked turn' }, { id: 'notch', s: 2440, title: 'The notch' }, { id: 'lane', s: 2680, title: 'The lane' }, { id: 'exit', s: 2925, title: 'Off the wall' },
  { id: 'buechenbach', z: 3420, title: 'Buechenbach' }, { id: 'staubbach', z: 2640, title: 'Staubbach' },
];
/** One hour for the whole run, and it stands still: a little after noon the sun comes from the right and slightly behind. The great wall ahead is lit from the first look, the slope below the rider lies in
    raking light that shows every drift, the valley floor is in the sun all the way across at the leap, and Staubbach's water still catches it. Before noon the start is a blank sheet against a dark wall; from two the upper slope and the falls are in shade. */
export const HOUR = 12.75;
export const DAY = { from: 7.5, to: 18.5, play: HOUR }; // when the clock runs, evening is followed by the next morning; `play` is where riding without the run begins

/** Finds a rider on the line: `s` metres along it, `off` metres beside it (positive to the right), `yaw` its direction there. */
export class Course {
  constructor(line = LINE) { const t = (this.t = trace(line, 12, 8)); this.line = line; this.length = t.length; this.s = this.off = this.yaw = 0; }
  /** Looks near the last place found, so nobody is taken for being on a later bend. `all`: anywhere on the line. */
  find(x, z, all = false) {
    const { t } = this, a = all ? 0 : Math.max(0, Math.floor((this.s - 120) / t.gap)), b = all ? t.n - 1 : Math.min(t.n - 1, Math.ceil((this.s + 260) / t.gap)); let least = Infinity, k = a;
    for (let i = a; i <= b; i++) { const d = (x - t.x[i]) ** 2 + (z - t.z[i]) ** 2; if (d < least) { least = d; k = i; } }
    const dx = x - t.x[k], dz = z - t.z[k]; this.s = k * t.gap + dx * t.tx[k] + dz * t.tz[k]; this.off = dz * t.tx[k] - dx * t.tz[k]; this.yaw = Math.atan2(t.tx[k], t.tz[k]); this.far = Math.sqrt(least); return this;
  }
  /** The point `s` metres along: { x, z, v, yaw }. */
  point(s) {
    const { t, line } = this, f = Math.max(0, Math.min(t.n - 1.001, s / t.gap)), i = f | 0, a = f - i, mix = (q) => q[i] + (q[i + 1] - q[i]) * a, o = mix(t.own), j = Math.min(line.length - 2, o | 0);
    return { x: mix(t.x), z: mix(t.z), v: line[j][2] + (line[j + 1][2] - line[j][2]) * (o - j), yaw: Math.atan2(mix(t.tx), mix(t.tz)) };
  }
}
