// A scripted rider on every timed line, on the real terrain: node tools/lines.mjs [line id]
// It proves that each line can be finished through every gate without a fall. node tools/lines.mjs people [line id] sends forty people down each line at four
// levels of practice instead; their spread sets the medals in game/explore/lines.js.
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

/** A person at the keyboard: keys are down or up, seen late, now and then not at all, and the aim wanders. `practice` runs from 0 (a first try) to 1 (knows the line by heart). */
export function person(practice, seed) {
  let a = seed * 7919 + 1; const rnd = () => { a = (a * 1664525 + 1013904223) >>> 0; return a / 4294967296; }, bell = () => rnd() + rnd() + rnd() + rnd() - 2, mix = (x, y) => x + (y - x) * practice;
  const late = Math.round(120 * mix(0.3, 0.19) * (1 + 0.2 * bell())), wander = mix(0.16, 0.05), dead = mix(0.13, 0.06), line = Array.from({ length: late }, () => null), nerve = mix(0.72, 1) * (1 + 0.04 * bell()); let last = 0, off = 0, away = 0, held = 0, hold = 0, wait = -1, due = null;
  return {
    nerve, aim: () => (off += (-off * 0.9 + wander * bell() * 14) / 120),
    act(out) {
      if (away > 0) away--; else if (rnd() < mix(1 / 9, 1 / 40) / 120) away = 120 * (0.35 + rnd() * mix(0.9, 0.3)); // a lapse: the hands stay where they are
      line.push(out); const o = line.shift() || {}, key = (x) => (x > dead * 2.6 ? 1 : x < -dead * 2.6 ? -1 : 0); const x = o.moveX || 0, soon = key(clamp(x + (x - last) * late * mix(0.5, 0.9), -1, 1)); last = x; if (away <= 0 && --hold <= 0 && soon !== held) { held = soon; hold = 9; } // steers for where the turn will be
      if (out.pressed?.length && wait < 0 && !due) { wait = Math.round(Math.abs(bell()) * mix(9, 4)); due = out.pressed; } let pressed = []; if (due && wait-- <= 0) { pressed = due; due = null; wait = -1; } // a press is timed ahead, so it is only a little late
      return { ...out, moveX: held, moveY: o.moveY || 0, boost: !!o.boost, brake: !!o.brake, pressed };
    },
  };
}

/** What the hands do this step on the way down a line: the input for `g.step`, or null once the run is over. tools/company.mjs rides with it in real time. */
export function steer(g, run, line, { most, who } = {}) {
  if (run.done) return null; const p = g.p, s = line.start, i = run.next, gate = line.gates[i], after = line.gates[i + 1], v = p.vel.length(), id = g.sport.id, far = Math.hypot(gate[0] - p.pos.x, gate[1] - p.pos.z), near = after ? clamp(1 - far / (v * (id === 'wingsuit' ? 1.6 : 1.1) + 1), 0, 1) * 0.45 : 0;
  let want = Math.atan2(gate[0] - p.pos.x, gate[1] - p.pos.z); if (near > 0) want += wrap(Math.atan2(after[0] - p.pos.x, after[1] - p.pos.z) - want) * near;
  if (who) want += who.aim(); const out = id === 'wingsuit' ? HANDS.wing(p, v, want, { gate, goalY: run.y[i], land: gate[3] == null, agl: g.world.agl, exit: i ? null : s.yaw }) : id === 'pogo' ? HANDS.pogo(p, v, want) : HANDS.slide(p, v, want, { most: (most ?? line.pace) * (who?.nerve ?? 1), jump: gate[3] != null }); return who ? who.act(out) : out;
}

/** Ride a line once. Returns the run, what happened on the way, and the path as [x, z, y, km/h, sport]. */
export function ride(V, line, { most, who } = {}) {
  const g = V.G(), p = g.p, s = line.start, run = new LineRun(line, (x, z) => V.terrain.height(x, z)), splits = [], path = []; let stuck = 0;
  g.at(s.x, s.z, s.yaw); g.set(line.sport);
  g.run(line.limit || 240, () => steer(g, run, line, { most, who }), 120, () => {
    const what = run.step(p.pos, 1 / 120, p.onGround); if (what && what !== 'start') splits.push([+run.time.toFixed(1), Math.round(p.vel.length() * 3.6), what]);
    stuck = p.vel.length() < 1.5 && run.going ? stuck + 1 : 0; path.push([p.pos.x, p.pos.z, p.pos.y, p.vel.length() * 3.6, g.sport.id]); if (stuck > 1200) return false;
  });
  const falls = g.ev.filter((e) => e.type === 'crash').map((e) => `${e.kind} at ${e.t.toFixed(0)} s`), air = g.ev.filter((e) => e.type === 'land').reduce((a, e) => a + (e.air || 0), 0); let skim = 0; for (const e of g.ev) if (e.type === 'near') skim++;
  const first = line.gates[0], aside = Math.abs(wrap(Math.atan2(first[0] - s.x, first[1] - s.z) - s.yaw)) * 57.3; // degrees from the way the rider faces at the start to the first gate
  return { run, falls, splits, aside, path, air, skim, top: Math.max(...path.map((q) => q[3])), drop: path[0][2] - path[path.length - 1][2] };
}

const LEAST = [1.0, 1.12, 1.35], MOST = [1.22, 1.4, 1.5]; // medal times as a share of the scripted rider's, which has no hands to be late with
const half = (t) => Math.round(t * 2) / 2, part = (sorted, f) => sorted[Math.min(sorted.length - 1, Math.floor(f * sorted.length))];

/** Gold is one run in four and silver every other run for someone who has practised, bronze three in four on about the third try. */
export function people(V, line, n = 40) {
  const base = ride(V, line).run.time, spread = [0, 0.35, 0.7, 1].map((practice) => Array.from({ length: n }, (_, i) => { const r = ride(V, line, { who: person(practice, i + 1) }); return r.run.done ? r.run.time : Infinity; }).sort((a, b) => a - b));
  const good = (f) => Math.min(part(spread[2], f), part(spread[3], f)), gold = clamp(good(0.25), base * LEAST[0], base * MOST[0]), medals = [gold, clamp(good(0.5), Math.max(base * LEAST[1], gold * 1.06), base * MOST[1]), clamp(part(spread[1], 0.75), base * LEAST[2], base * MOST[2])].map(half);
  return { base, medals, spread };
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { LINES } = await import('../game/explore/lines.js'), V = await valley(decode()), crowd = process.argv[2] === 'people', only = process.argv[crowd ? 3 : 2]; let failed = 0;
  for (const line of LINES) {
    if (only && line.id !== only) continue;
    if (crowd) {
      const { base, medals, spread } = people(V, line); console.log(`${line.id.padEnd(12)} scripted ${base.toFixed(1)} s, medals ${medals.join(', ')} (now ${line.medals.join(', ')})`);
      spread.forEach((all, i) => { const won = (m) => `${Math.round((all.filter((t) => t <= m).length / all.length) * 100)}%`; console.log(`  ${['first try', 'third try', 'practised', 'by heart'][i].padEnd(10)} quarter ${part(all, 0.25).toFixed(1)}, half ${part(all, 0.5).toFixed(1)}, three quarters ${part(all, 0.75).toFixed(1)}; gold ${won(line.medals[0])}, silver ${won(line.medals[1])}, bronze ${won(line.medals[2])}`); }); continue;
    }
    const r = ride(V, line), t = r.run.time, fair = line.medals.every((m, i) => m >= t * LEAST[i] - 1 && m <= t * MOST[i] + 1), ok = r.run.done && !r.run.missed && !r.falls.length && r.aside < 30 && fair; if (!ok) failed++;
    console.log(`${ok ? 'pass' : 'FAIL'}  ${line.id.padEnd(12)} ${r.run.done ? `${r.run.time.toFixed(1)} s` : `stopped before gate ${r.run.next + 1}`}, ${r.run.next} of ${line.gates.length} gates, ${r.run.missed} missed, first gate ${Math.round(r.aside)} degrees off, drop ${Math.round(r.drop)} m, top ${Math.round(r.top)} km/h, ${r.air.toFixed(0)} s in the air${r.falls.length ? `, fell: ${r.falls.join(', ')}` : ''}${fair ? '' : `, medals ${line.medals.join(', ')} are out of reach or too easy, see people`}`);
    if (only) console.log(r.splits.map((q) => q.join(' ')).join('\n'));
  }
  process.exit(failed ? 1 : 0);
}
