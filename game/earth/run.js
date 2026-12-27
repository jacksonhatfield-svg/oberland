// The ground of the run (game/run/course.js): one race piste from the lift to the lip, bulldozed where the real hill is too flat, too steep or in the way. The kinds of
// shape and what they take are described in game/earth.js.
import { Course, LINE, LIP } from '../run/course.js';

const course = new Course(), FAR = []; LINE.forEach(([x, z], i) => FAR.push(i ? FAR[i - 1] + Math.hypot(x - LINE[i - 1][0], z - LINE[i - 1][1]) : 0)); // how far down each point lies
/** The points of the line between two places, in metres along it. */
const part = (from, to, skip = 1) => LINE.filter((_, i) => FAR[i] >= from && FAR[i] <= to).filter((_, i) => i % skip === 0);
const spot = (s) => { const q = course.point(s); return { at: [q.x, q.z], yaw: q.yaw }; };
/** How the floor leans in the bends: up to 1 in 9, the outside higher. */
const lean = LINE.map((_, i) => { const a = course.point(FAR[i] - 15).yaw, b = course.point(FAR[i] + 15).yaw; return Math.max(-0.11, Math.min(0.11, 9 * Math.atan2(Math.sin(b - a), Math.cos(b - a)) / 30)); });
const barrel = part(935, 1330, 2), lane = part(3124, LIP - 4, 2), wall = part(2060, 2180, 2), top = part(45, 420, 2), /* they rise outside the blue line: it lies on level snow, and nobody is thrown up a bank who only wanted to steer */ walls = (line, foot, height, face, more) => [-1, 1].map((side) => ({ kind: 'drift', line: line.map(([x, z]) => [x, z]), foot: side * foot, height, face, back: 0.8, most: 7, ...more }));

const foot = LINE.map((_, i) => i).filter((i) => FAR[i] >= 1018 && FAR[i] <= 1070);

/** Jumps stand where the way runs straight on for two seconds behind them. Most are a wedge in the middle of the piste, narrow enough that the blue lines and the snow behind it show on either side from far off, and that whoever does not want it rides past; the first is as wide as the piste, so that everybody has flown before he has steered, and at 2752 the whole road drops away.
    A line is sprayed across each lip and a pair of flags stands beside it (game/pistes.js). */
export const JUMPS = [{ s: 104, height: 4.6, length: 20, width: 36, side: 9, curve: 2, drop: 12 }, { s: 1112, height: 2.4, length: 20 }, { s: 1768, height: 2.7, length: 22 }, { s: 2432, height: 3.4, length: 26 }, { s: 2566, height: 2.6, length: 22 }, { s: 2752, height: 2.3, length: 34, width: 34, curve: 1.2, drop: 9 }, { s: 3067, height: 2.7, length: 22 }];

export default function shapes() {
  const line = part(0, LIP + 0.5);
  return [
    { kind: 'strip', set: 2, run: 250, line: line.map(([x, z]) => [x, z]), y: line.map((q) => q[3]), half: line.map((q) => q[4]), bank: lean.slice(0, line.length), cut: 40, fill: 40, round: 0, shoulder: 16, wide: 40, long: 5, slump: 0.93, clear: 18 },
    // a low bank on either side of the first slope, which leans to the right, so that whoever is still learning the keys stays on it
    ...walls(top, 17, 4, 11, { ends: 30 }),
    // the lane before the lip, dark and narrow between its trees
    ...walls(lane, 15.5, 6, 13, { ends: 60, back: 0.9 }),
    { kind: 'trees', line: lane.map(([x, z]) => [x, z]), gap: 5, off: [-29, 29, -35, 35], tall: [17, 27] },
  ];
}

/** What stands on it, once its banks have settled: the walls of the barrel, the jumps and the lip. */
export function rim() {
  return [
    // Kanonenrohr, the gun barrel: the walls of the cutting go up like the sides of a bowl, to be ridden
    ...walls(barrel, 17, 5.7, 13, { ends: 90, crest: 6, back: 0.4, most: 5 }),
    // the outside of the bend after the rollers, to be ridden as well
    { kind: 'drift', line: wall.map(([x, z]) => [x, z]), foot: 16.5, height: 5, face: 11, crest: 3, back: 0.7, most: 7, ends: 45 },
    { kind: 'open', line: [[3984, 3969], [4066, 3950]], half: 21 }, { kind: 'open', line: [[4012, 3950], [4040, 3930], [4076, 3898]], half: 18 }, // no trees on the rim, nor a little to the left, where many turn as soon as they are in the air
    { kind: 'strip', fine: true, line: [[4030, 3960], [4042, 3957], [4054, 3954], [4062, 3952]], y: [1584, 1569, 1552, 1540], half: 15, bank: 0, level: 0, cut: 20, fill: 0, shoulder: 38, round: 0, clear: false }, // and its rounded shoulder has broken off, so that the ground ends just behind the rails
    { kind: 'strip', fine: true, set: 1, line: foot.map((i) => LINE[i].slice(0, 2)), y: foot.map((i) => LINE[i][3]), half: foot.map((i) => LINE[i][4] + 1.5), bank: foot.map((i) => lean[i]), cut: 6, fill: 0, shoulder: 14, wide: 14, round: 0, ends: 8, clear: false }, // above the barrel the hill beside the piste is so high that its bank slides on to it: cleared once more, or the blue line would climb a heap that throws people
    ...JUMPS.map(({ s, height, length, width = 13, curve = 1.5, drop = 5, side = 5 }) => ({ kind: 'kicker', ...spot(s), length, width, height, curve, drop, side, clear: false })),
    { kind: 'kicker', at: [3985, 3969], yaw: 1.8, length: 34, width: 24, height: 5.5, curve: 2, drop: 14, side: 12 },
  ];
}
