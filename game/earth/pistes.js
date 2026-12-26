// The pistes: groomed ground from the lifts down, level across and smooth along, as wide as their colour and their slope allow. The lines are in runs.js.
import { RUNS, DATA } from './runs.js';

let runs = null;
/** Every run: { name, number, grade (0 blue, 1 red, 2 black), line: [[x, z], ...] pointing downhill, half: half width at each point }. */
export function pisteRuns() {
  if (runs) return runs; const b = Uint8Array.from(atob(DATA), (c) => c.charCodeAt(0)); let at = 0; const next = () => { let v = 0, s = 0, c; do { c = b[at++]; v |= (c & 127) << s; s += 7; } while (c > 127); return v & 1 ? -(v + 1) / 2 : v / 2; };
  return (runs = RUNS.map(([name, number, grade]) => { const line = [], half = []; let x = 0, z = 0, w = 0; for (let n = next(); n > 0; n--) { x += next(); z += next(); w += next(); line.push([x / 2, z / 2]); half.push(w / 2); } return { name, number, grade, line, half }; }));
}

export default function pistes() {
  return pisteRuns().map((r, run) => ({ kind: 'strip', line: r.line, half: r.half, run, shoulder: 9, round: 4, smooth: r.grade === 2 ? 16 : 20, cut: 3, fill: 3, fine: false, ends: 24 }));
}
