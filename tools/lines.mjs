// A scripted rider on every timed line, on the real terrain: node tools/lines.mjs [line id]
// It proves that each line can be finished through every gate without a fall, and its times set the medals in game/explore/lines.js.
process.removeAllListeners('warning');
import { pathToFileURL } from 'node:url';
import { decode, valley } from './valley.mjs';
const { LineRun } = await import('../game/explore/run.js');

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v)), TAP = ['jump'];
const HANDS = {
  /** Skis and board: carve towards the gate, look on to the next one just before it, tuck on the straights, sit up when it gets too fast. */
  slide(p, v, want, { most = 34, jump }) {
    if (jump && p.prompt === 'wingsuit' && p.landIn > 3) return { pressed: ['suit'] };
    const e = wrap((v > 2 ? Math.atan2(p.vel.x, p.vel.z) : p.yaw) - want); return { moveX: clamp(e * 2.6, -1, 1), boost: Math.abs(e) < 0.35 && v < most, brake: p.onGround && v > most + 5 };
  },
  /** Wingsuit: bank towards the gate and hold the path that leads to its middle. The canopy opens low over the finish of a line that ends on the ground. */
  wing(p, v, want, { gate, goalY, land, agl, exit }) {
    if (p.mode === 'ground') return p.flyTime ? { moveY: 1, camYaw: want } : { pressed: TAP, camYaw: exit };
    const e = wrap(p.yaw - want), far = Math.hypot(gate[0] - p.pos.x, gate[1] - p.pos.z);
    if (p.mode === 'chute') return { moveX: clamp(e * 2, -1, 1), moveY: far > 60 && agl > 25 ? 1 : 0 };
    if (land && (far < 190 || agl < 50)) return { pressed: TAP };
    const path = Math.asin(clamp(p.vel.y / v, -1, 1)), aim = Math.atan2(goalY + (land ? 70 : 0) - p.pos.y, Math.max(far, 20)); return { moveX: exit != null && p.flyTime < 2 ? 0 : clamp(e * 2.4, -1, 1), moveY: p.flyTime < 4 ? 0 : clamp((path - aim) * 3, -0.6, 1) };
  },
  /** Pogo: lean towards the gate and tap Space on the beat. */
  pogo(p, v, want) { return { camYaw: want, moveY: 1, pressed: !p.beat && p.vel.y < 0 && p.landIn <= 0.07 ? TAP : [] }; },
};

/** Ride a line once. Returns the run, what happened on the way, and the path as [x, z, y, km/h, sport]. */
export function ride(V, line, { most } = {}) {
  const g = V.G(), p = g.p, s = line.start, run = new LineRun(line, (x, z) => V.terrain.height(x, z)), splits = [], path = []; let stuck = 0;
  g.at(s.x, s.z, s.yaw); g.set(line.sport);
  g.run(line.limit || 240, () => {
    if (run.done) return null; const i = run.next, gate = line.gates[i], after = line.gates[i + 1], v = p.vel.length(), id = g.sport.id, far = Math.hypot(gate[0] - p.pos.x, gate[1] - p.pos.z), near = after ? clamp(1 - far / (v * (id === 'wingsuit' ? 1.6 : 1.1) + 1), 0, 1) * 0.45 : 0;
    let want = Math.atan2(gate[0] - p.pos.x, gate[1] - p.pos.z); if (near > 0) want += wrap(Math.atan2(after[0] - p.pos.x, after[1] - p.pos.z) - want) * near;
    return id === 'wingsuit' ? HANDS.wing(p, v, want, { gate, goalY: run.y[i], land: gate[3] == null, agl: g.world.agl, exit: i ? null : s.yaw }) : id === 'pogo' ? HANDS.pogo(p, v, want) : HANDS.slide(p, v, want, { most: most ?? line.pace, jump: gate[3] != null });
  }, 120, () => {
    const what = run.step(p.pos, 1 / 120, p.onGround); if (what && what !== 'start') splits.push([+run.time.toFixed(1), Math.round(p.vel.length() * 3.6), what]);
    stuck = p.vel.length() < 1.5 && run.going ? stuck + 1 : 0; path.push([p.pos.x, p.pos.z, p.pos.y, p.vel.length() * 3.6, g.sport.id]); if (stuck > 1200) return false;
  });
  const falls = g.ev.filter((e) => e.type === 'crash').map((e) => `${e.kind} at ${e.t.toFixed(0)} s`), air = g.ev.filter((e) => e.type === 'land').reduce((a, e) => a + (e.air || 0), 0); let skim = 0; for (const e of g.ev) if (e.type === 'near') skim++;
  const first = line.gates[0], aside = Math.abs(wrap(Math.atan2(first[0] - s.x, first[1] - s.z) - s.yaw)) * 57.3; // degrees from the way the rider faces at the start to the first gate
  return { run, falls, splits, aside, path, air, skim, top: Math.max(...path.map((q) => q[3])), drop: path[0][2] - path[path.length - 1][2] };
}

/** Medal times from the scripted rider: gold takes a clean, tucked run, silver a steady one, bronze a first finish. */
export const medals = (time) => [1.0, 1.12, 1.35].map((k) => Math.round(time * k * 2) / 2);

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { LINES } = await import('../game/explore/lines.js'), V = await valley(decode()); let failed = 0;
  for (const line of LINES) {
    if (process.argv[2] && line.id !== process.argv[2]) continue;
    const r = ride(V, line), want = medals(r.run.time), fair = line.medals.every((m, i) => Math.abs(m - want[i]) <= 1), ok = r.run.done && !r.run.missed && !r.falls.length && r.aside < 30 && fair; if (!ok) failed++;
    console.log(`${ok ? 'pass' : 'FAIL'}  ${line.id.padEnd(12)} ${r.run.done ? `${r.run.time.toFixed(1)} s` : `stopped before gate ${r.run.next + 1}`}, ${r.run.next} of ${line.gates.length} gates, ${r.run.missed} missed, first gate ${Math.round(r.aside)} degrees off, drop ${Math.round(r.drop)} m, top ${Math.round(r.top)} km/h, ${r.air.toFixed(0)} s in the air${r.falls.length ? `, fell: ${r.falls.join(', ')}` : ''}${fair ? '' : `, medals should be ${want.join(', ')}`}`);
    if (process.argv[2]) console.log(r.splits.map((q) => q.join(' ')).join('\n'));
  }
  process.exit(failed ? 1 : 0);
}
