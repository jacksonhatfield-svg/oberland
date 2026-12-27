// The ground where the run ends: a road that lies level, the bed of the Staubbach from its pool to the river, and the meadow one lands on.
// The lines are in game/ways.js; the kinds of shape and what they take are described in game/earth.js.
import { lay } from '../ways.js';

/** Where the run comes down, the foot of the fall it looks back at, and the cows that graze beside it, with the places they wander between. */
export const MEADOW = { x: 4430, z: 2425, fall: [4284, 2364], herd: { x: 4380, z: 2438, at: [[4372, 2428], [4380, 2436], [4388, 2443], [4376, 2444], [4366, 2436], [4394, 2450], [4384, 2452], [4361, 2427], [4390, 2433], [4368, 2449]] } };

/** A laid line for a shape, from sample a to b: every second one, with one height for each. */
const points = (w, a = 0, b = w.n - 1) => { const at = []; for (let k = a; k < b; k += 2) at.push(k); at.push(b); return { at, line: at.map((k) => [w.x[k], w.z[k]]), y: at.map((k) => w.y[k]), round: 0 }; };
/** The same for a road, whose two edges may lie at different distances from its line, in the pieces its bridges leave. */
function* pieces(w) {
  const gaps = w.crossed.map((m) => { const r = (m.stream.wide / 2 + 0.6) / m.sin; return [Math.floor((m.s - r) / w.gap), Math.ceil((m.s + r) / w.gap)]; }); let a = 0;
  for (const [b, next] of [...gaps, [w.n - 1, 0]]) { const p = points(w, a, b), mid = p.at.map((k) => (w.out[1][k] - w.out[0][k]) / 2); yield { ...p, line: p.at.map((k, i) => [w.x[k] - w.tz[k] * mid[i], w.z[k] + w.tx[k] * mid[i]]), half: p.at.map((k) => (w.out[0][k] + w.out[1][k]) / 2) }; a = next; }
}

export default function shapes({ ground, features }) {
  const { roads, streams } = lay(ground, features.obbs), out = [];
  // even out the hollows and humps one would trip over at the end of a flare; it still falls gently to the road
  out.push({ kind: 'strip', line: [[4362, 2438], [4398, 2432], [4434, 2426]], half: 17, level: 0.6, smooth: 30, cut: 1.2, fill: 1.2, shoulder: 16, ends: 16, clear: 4 });
  out.push({ kind: 'strip', line: [[MEADOW.x + 6, MEADOW.z + 3], MEADOW.fall], half: 13, cut: 0, fill: 0, clear: 0 }); // moves nothing: the trees make way for the view of the fall
  out.push({ kind: 'strip', line: [[4422, 2296], [4418, 2200], [4398, 2125], [4352, 2068]], half: 26, cut: 0, fill: 0, clear: 0 }); // nor does this: whoever opens the canopy late comes down here, on open grass
  for (const r of roads) for (const p of pieces(r)) out.push({ kind: 'strip', ...p, bank: 0, shoulder: 1, cut: 4, fill: 5, over: 'all', ends: 3, clear: r.foot ? 1 : 1.5 });
  for (const w of streams) {
    if (w.pool) { const { x, z, r, y } = w.pool; out.push({ kind: 'strip', line: [[x - 1.6, z - 3], [x + 1.6, z + 2]], y: [y - 1, y - 1], bank: 0, round: 0, half: r - 4.6, shoulder: 3, cut: 4, fill: 3, clear: 5 }); }
    out.push({ kind: 'channel', ...points(w), width: w.wide, flat: 0.42, height: 1, ends: 2, over: 'all', clear: 0 });
  }
  return out;
}
