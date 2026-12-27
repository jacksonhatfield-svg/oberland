// The ground of the run (game/run/course.js): one race piste from the lift to the lip, bulldozed where the real hill is too flat, too steep or in the way. The kinds of
// shape and what they take are described in game/earth.js.
import { Course, LINE, LIP } from '../run/course.js';

const course = new Course(), FAR = []; LINE.forEach(([x, z], i) => FAR.push(i ? FAR[i - 1] + Math.hypot(x - LINE[i - 1][0], z - LINE[i - 1][1]) : 0)); // how far down each point lies
/** The points of the line between two places, in metres along it. */
const part = (from, to, skip = 1) => LINE.filter((_, i) => FAR[i] >= from && FAR[i] <= to).filter((_, i) => i % skip === 0);
const spot = (s) => { const q = course.point(s); return { at: [q.x, q.z], yaw: q.yaw }; };
/** How the floor leans in the bends: up to 1 in 9, the outside higher. */
const lean = LINE.map((_, i) => { const a = course.point(FAR[i] - 15).yaw, b = course.point(FAR[i] + 15).yaw; return Math.max(-0.11, Math.min(0.11, 9 * Math.atan2(Math.sin(b - a), Math.cos(b - a)) / 30)); });
const barrel = part(935, 1330, 2), lane = part(3150, LIP - 4, 2), top = part(45, 420, 2), walls = (line, foot, height, face, more) => [-1, 1].map((side) => ({ kind: 'drift', line: line.map(([x, z]) => [x, z]), foot: side * foot, height, face, back: 0.8, most: 7, ...more }));

/** Kickers stand where the hill itself drops away behind them and the way runs straight on, so the landing is steep, smooth and in sight from the run-in. The first is as wide as the piste, so that everybody has flown before he has steered. */
export const JUMPS = [{ s: 104, height: 4.6, length: 21, width: 36, curve: 2, drop: 12 }, { s: 1185, height: 2.4, length: 20 }, { s: 1745, height: 2.4, length: 22 }, { s: 2545, height: 3.2, length: 24 }];

export default function shapes() {
  const line = part(0, LIP + 0.5);
  return [
    { kind: 'strip', set: 2, run: 250, line: line.map(([x, z]) => [x, z]), y: line.map((q) => q[3]), half: line.map((q) => q[4]), bank: lean.slice(0, line.length), cut: 40, fill: 40, round: 0, shoulder: 16, wide: 40, long: 5, slump: 1.1, clear: 12 },
    // a low bank on either side of the first slope, which leans to the right, so that whoever is still learning the keys stays on it
    ...walls(top, 14, 4, 11, { ends: 30 }),
    // the lane before the lip, dark and narrow between its trees
    ...walls(lane, 14, 6, 13, { ends: 60, back: 0.9 }),
    { kind: 'trees', line: lane.map(([x, z]) => [x, z]), gap: 5, off: [-29, 29, -35, 35], tall: [17, 27] },
  ];
}

/** What stands on it, once its banks have settled: the walls of the barrel, the jumps and the lip. */
export function rim() {
  return [
    // Kanonenrohr, the gun barrel: the walls of the cutting go up like the sides of a bowl, to be ridden
    ...walls(barrel, 13, 7, 12, { ends: 90, crest: 4, back: 0.6, most: 8 }),
    { kind: 'open', line: [[3984, 3969], [4066, 3950]], half: 21 }, { kind: 'open', line: [[4012, 3950], [4040, 3930], [4076, 3898]], half: 18 }, // no trees on the rim, nor a little to the left, where many turn as soon as they are in the air
    { kind: 'strip', fine: true, line: [[4030, 3960], [4042, 3957], [4054, 3954], [4062, 3952]], y: [1584, 1569, 1552, 1540], half: 15, bank: 0, level: 0, cut: 20, fill: 0, shoulder: 38, round: 0, clear: false }, // and its rounded shoulder has broken off, so that the ground ends just behind the rails
    ...JUMPS.map(({ s, height, length, width = 22, curve = 1.5, drop = 5 }) => ({ kind: 'kicker', ...spot(s), length, width, height, curve, drop, side: 6, clear: false })),
    { kind: 'kicker', at: [3985, 3969], yaw: 1.8, length: 34, width: 24, height: 5.5, curve: 2, drop: 14, side: 12 },
  ];
}
