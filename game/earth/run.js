// The ground along the run (game/run/course.js), as wind and people would leave it: aprons where a drop would land flat, a lip or two, a bench across the steep
// forest, a banked turn, the notch and the way out over the railway. The kinds of shape and what they take are described in game/earth.js.
import { LINE } from '../run/course.js';

/** The points of the line from one x to another, going down. */
const between = (from, to) => { const at = (x) => LINE.findIndex(([q]) => q >= x); return LINE.slice(at(from), at(to) + 1).map(([x, z]) => [x, z]); };

// Nothing grows above the cornice, and what stands on another shape needs no clearing of its own: `clear: false` there saves time while loading.
export default function shapes() {
  return [
    // the face: a broad bench of wind-packed snow, a little higher on the side of the drop, so that whoever lets go stays on it
    { kind: 'strip', line: [[1436, 3823], ...between(1500, 1850), [1888, 3838]], half: [12, 16, 17, 17, 17, 17, 17, 14], level: 1, bank: [0, -0.04, -0.06, -0.06, -0.06, -0.06, -0.04, 0], cut: 6, fill: 6, smooth: 14, ends: 16, shoulder: 14, clear: false },
    { kind: 'gully', line: [[1430, 3823], ...between(1500, 1700)], width: 38, height: 2.6, smooth: 14, ends: 14, clear: false },
    { kind: 'kicker', at: [1668, 3848.5], yaw: 1.54, length: 15, width: 34, height: 2, curve: 1.5, clear: false },
    // the step: below the two cliffs the snow has drifted into an apron
    { kind: 'strip', line: [[1985, 3825], [2020, 3823], [2100, 3823], [2200, 3827]], half: 24, level: 0.8, cut: 9, fill: 12, smooth: 55, ends: 20, shoulder: 16, clear: false },
    // the cornice, and the slope it drops on to
    { kind: 'strip', line: between(2350, 2436), half: 18, level: 0.7, cut: 4, fill: 5, smooth: 18, ends: 20, clear: false },
    { kind: 'strip', line: [[2440, 3849], [2520, 3862], [2620, 3890]], half: 22, level: 0, cut: 0, fill: 0 }, // whoever misses the turn after it finds no trees straight ahead
    // the traverse: a bench through the larches, tipped into the hill
    { kind: 'strip', line: between(2494, 2930), half: 10, level: 1, bank: -0.05, cut: 6, fill: 5, smooth: 15, ends: 30, clear: 3, shoulder: 12 },
    // the turn at the foot of the piste, and the notch: a cutting that takes the view away before it opens on the wall
    { kind: 'strip', line: between(3470, 3560), half: 13, bank: [0, 0.16, 0.24, 0.16], cut: 4, fill: 5, smooth: 20, ends: 16, clear: 4 },
    { kind: 'strip', line: between(3560, 3920), half: [13, 10, 9, 9, 9, 10, 13, 15], bank: [0, 0, 0, 0, 0, -0.04, -0.09, -0.07], y: [1737, 1724.5, 1717, 1711.5, 1706.5, 1700.5, 1690, 1659.5], cut: 11, fill: 5, ends: 20, clear: 10, shoulder: 12 },
    { kind: 'strip', line: [[3900, 3982], [3985, 3968]], half: 16, level: 0.8, bank: [-0.07, 0], cut: 3, fill: 3, smooth: 14, ends: 8, clear: 7 },
    { kind: 'strip', line: [[3980, 3969], [4062, 3955]], half: 16, level: 0, cut: 0, fill: 0, clear: 5 }, // the rim keeps its rock and loses only its trees
    { kind: 'kicker', at: [2316, 3830], yaw: 1.55, length: 18, width: 34, height: 1.6, curve: 1.6, clear: false },
    // two more where the hill rolls over by itself: at the end of the larches, and off the Maulerhubel on to the piste
    { kind: 'kicker', at: [2822, 4223.5], yaw: 0.89, length: 20, width: 26, height: 2.6, curve: 1.4, clear: false }, { kind: 'kicker', at: [3036, 4307.5], yaw: 1.5, length: 18, width: 30, height: 2.2, curve: 1.4, clear: false },
    ...[[3150, 4316], [3270, 4317], [3375, 4310]].map((at) => ({ kind: 'roller', at, yaw: 1.57, length: 34, width: 36, height: 1.3, side: 8, clear: false })),
    { kind: 'kicker', at: [3984, 3969], yaw: 1.74, length: 30, width: 26, height: 6, curve: 2, drop: 8 },
  ];
}
