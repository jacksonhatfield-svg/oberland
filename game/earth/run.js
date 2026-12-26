// The ground along the run (game/run/course.js), as wind and people would leave it: aprons where a drop would land flat, a lip or two, a bench across the steep
// forest, a banked turn, the notch and the way out over the railway. The kinds of shape and what they take are described in game/earth.js.
import { LINE } from '../run/course.js';
import { trace } from './trace.js';

/** The points of the line from one x to another, going down. */
const between = (from, to) => { const at = (x) => LINE.findIndex(([q]) => q >= x); return LINE.slice(at(from), at(to) + 1).map(([x, z]) => [x, z]); };

// The floor from the foot of the turn to the lip: metres along, height. Nearly flat through the notch, so that whoever comes in fast is slowed by the snow alone, then as steep as the hill allows.
const NOTCH = [], BED = [], LIP = [3985, 3969]; {
  const t = trace(LINE.filter(([x]) => x > 3540 && x < 3990).map(([x, z]) => [x, z]), 10, 6), H = [[3546, 1743], [3560, 1737], [3578, 1728.5], [3598, 1721.5], [3628, 1717.5], [3664, 1715.5], [3704, 1714], [3744, 1712.5], [3776, 1711], [3798, 1707.5], [3828, 1693.5], [3860, 1677.5], [3890, 1662], [3920, 1646.5], [3944, 1635], [3964, 1628], [3986, 1622.5]];
  const slope = H.map((h, i) => { const a = H[Math.max(0, i - 1)], b = H[Math.min(H.length - 1, i + 1)]; return (b[1] - a[1]) / (b[0] - a[0]); });
  for (let k = 0; k < t.n; k++) { const x = t.x[k]; if (x < 3560) continue; let i = 1; while (i < H.length - 1 && H[i][0] < x) i++; const [a, p] = H[i - 1], [b, q] = H[i], w = b - a, u = Math.min(1, (x - a) / w), v = 1 - u; NOTCH.push([x, t.z[k]]); BED.push(v * v * (1 + 2 * u) * p + u * u * (3 - 2 * u) * q + w * (u * v * v * slope[i - 1] - u * u * v * slope[i])); }
}
const along = (from, to) => NOTCH.filter(([x]) => x >= from && x <= to);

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
    // the turn at the foot of the piste: the floor leans into it, and a drift on the outside goes up like the wall of a bowl
    { kind: 'strip', line: between(3456, 3558), half: 12, bank: [0, 0.16, 0.24, 0.12, 0], cut: 4, fill: 5, smooth: 20, ends: 16, clear: 4 },
    // the notch, a cutting deep enough to take the view away, and the lane: down between the trees, then flat out over the railway
    { kind: 'strip', fine: true, steep: 0.6, line: NOTCH, y: BED, half: 8.5, bank: 0, cut: 32, fill: 12, ends: 12, clear: 5, shoulder: 5, round: 0 },
    { kind: 'strip', line: [[3984, 3969], [4066, 3950]], half: 16, level: 0, cut: 0, fill: 0, clear: 5 }, { kind: 'strip', line: [[4012, 3950], [4040, 3930], [4076, 3898]], half: 16, level: 0, cut: 0, fill: 0, clear: 2 }, // no trees on the rim, nor a little to the left, where many turn as soon as they are in the air
    { kind: 'strip', fine: true, line: [[4030, 3960], [4042, 3957], [4054, 3954], [4062, 3952]], y: [1584, 1569, 1552, 1540], half: 15, bank: 0, level: 0, cut: 20, fill: 0, shoulder: 38, round: 0, clear: false }, // and its rounded shoulder has broken off, so that the ground ends just behind the rails
    { kind: 'drift', line: [[3440, 4296], ...between(3456, 3597)], foot: 9, height: [8, 8, 8, 8, 8, 7, 6], face: 13, back: 0.6 },
    { kind: 'drift', line: along(3560, 3990), foot: -8, height: along(3560, 3990).map(([x]) => (x < 3780 ? 9 : 7)), face: 14, back: 0.9, ends: 60 }, { kind: 'drift', line: along(3600, 3990), foot: 8, height: along(3600, 3990).map(([x]) => (x < 3780 ? 10 : 7)), face: 15, crest: 2, back: 0.7 },
    { kind: 'strip', line: [[3578, 4046], [3594, 4022], [3622, 4008], [3656, 3996]], half: 16, level: 0, cut: 0, fill: 0, clear: 0 }, // whoever goes over the wall in the bend finds no trees behind it
    // spruces close together on either side make the lane narrow and dark, and along the brink of the notch, on the side of the sun, they keep its floor in stripes of shade
    { kind: 'trees', line: along(3832, 3988), gap: 5, off: [-19, 19, -24, 24], tall: [17, 27] }, { kind: 'trees', line: along(3592, 3800), gap: 4.5, off: [27, 33], tall: [18, 27] }, { kind: 'trees', line: along(3660, 3790), gap: 8, off: [-27], tall: [13, 22] },
    { kind: 'kicker', at: [2316, 3830], yaw: 1.55, length: 18, width: 34, height: 1.6, curve: 1.6, clear: false },
    // two more where the hill rolls over by itself: at the end of the larches, and off the Maulerhubel on to the piste
    { kind: 'kicker', at: [2822, 4223.5], yaw: 0.89, length: 20, width: 26, height: 2.6, curve: 1.4, clear: false }, { kind: 'kicker', at: [3036, 4307.5], yaw: 1.5, length: 18, width: 30, height: 2.2, curve: 1.4, clear: false },
    ...[[3150, 4316], [3270, 4317], [3375, 4310]].map((at) => ({ kind: 'roller', at, yaw: 1.57, length: 34, width: 36, height: 1.3, side: 8, clear: false })),
    { kind: 'kicker', at: LIP, yaw: 1.8, length: 34, width: 22, height: 5.5, curve: 2, drop: 14, side: 12 },
  ];
}
