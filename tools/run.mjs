// The run from the start to the meadow, ridden on the real physics by hands of several kinds: node tools/run.mjs [v]
// Good: knows the line. Sloppy: people at the keyboard on a first or third try, late, wandering and now and then not looking. Lazy: no tuck, no brake, and a turn only when
// the line is well off to one side. None: no key at all. Everybody opens the suit when the game offers it and the canopy where the run says so.
process.removeAllListeners('warning');
import { pathToFileURL } from 'node:url';
import { decode, valley } from './valley.mjs'; import { person } from './lines.mjs';
import { BEATS, Course, FLIGHT, LAND, RIM, SNOW, START } from '../game/run/course.js'; import { Tracker } from '../game/run/tracker.js';

const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** One ride. `kind`: 'good', 'lazy', 'none', or { practice, seed } for somebody at the keyboard. */
export function ride(V, kind, { sec = 300, start = START } = {}) {
  const g = V.G(), p = g.p, c = new Course(), who = typeof kind === 'object' ? person(kind.practice, kind.seed) : null, path = [], pace = who?.nerve ?? 1; let t = 0, i = 0, exit = 0, open = 0, down = 0, still = 0, off = 0, lazy = 0, early = 0, asked = 0; const heard = [], track = new Tracker((what, more) => heard.push({ what, ...more })), hours = [];
  g.at(start.x, start.z, start.yaw); g.set(start.sport); p.vel.set(Math.sin(start.yaw) * start.speed, 0, Math.cos(start.yaw) * start.speed); track.start(p);
  g.run(sec, (now) => {
    t = now; const v = p.vel.length(), agl = p.pos.y - V.terrain.height(p.pos.x, p.pos.z);
    if (g.sport.id === 'wingsuit') {
      if (p.mode === 'ground') return { brake: true };
      if (p.mode === 'chute') { open ||= t; const far = Math.hypot(LAND.x - p.pos.x, LAND.z - p.pos.z), e = wrap(p.yaw - Math.atan2(LAND.x - p.pos.x, LAND.z - p.pos.z)); const out = { moveX: kind === 'none' ? 0 : clamp(e * 2, -1, 1), moveY: far > 60 && agl > 25 ? 1 : agl < 5 ? -1 : 0 }; return who ? who.act(out) : out; }
      while (i < FLIGHT.length - 1 && (Math.hypot(FLIGHT[i][0] - p.pos.x, FLIGHT[i][1] - p.pos.z) < 120 || p.pos.z < FLIGHT[i][1] - 30)) i++; const w = FLIGHT[i]; if (p.flyTime > 5 && (track.pull(p) && (asked ||= t) && t > asked + (who ? 0.9 : 0) || p.pull || agl < 60)) return { pressed: ['jump'] };
      const e = wrap(p.yaw - Math.atan2(w[0] - p.pos.x, w[1] - p.pos.z) - (who ? who.aim() : 0)), far = Math.hypot(w[0] - p.pos.x, w[1] - p.pos.z), aim = Math.atan2(w[2] - p.pos.y, Math.max(far, 20)), way = Math.asin(clamp(p.vel.y / v, -1, 1));
      const out = { moveX: p.flyTime < 1.2 || kind === 'none' ? 0 : clamp(e * 2.4, -1, 1), moveY: p.flyTime < 4 || kind !== 'good' || p.pos.z < 2700 ? 0 : clamp((way - aim) * 3, -0.6, 1) }; return who ? who.act(out) : out;
    }
    c.find(p.pos.x, p.pos.z); if (p.prompt === 'wingsuit' && !p.onGround && Math.hypot(p.pos.x - RIM.x, p.pos.z - RIM.z) < 160) { exit ||= t; if (kind === 'good' || t > exit + 0.4) return { pressed: ['suit'] }; }
    if (kind === 'none') return {}; const on = c.point(c.s + 6 + v * (kind === 'lazy' ? 1.5 : 1.05)); let e = wrap((v > 2 ? Math.atan2(p.vel.x, p.vel.z) : p.yaw) - Math.atan2(on.x - p.pos.x, on.z - p.pos.z) - (who ? who.aim() : 0));
    if (kind === 'lazy') { if (Math.abs(c.off) > 14 || Math.abs(e) > 0.4) lazy = 1; else if (Math.abs(e) < 0.12) lazy = 0; return { moveX: lazy * clamp(e * 2.6, -1, 1), moveY: v < 4 ? 1 : 0 }; }
    const most = on.v * pace; const out = { moveX: clamp(e * 2.6, -1, 1), boost: Math.abs(e) < 0.35 && v < most, brake: p.onGround && v > most + 5, moveY: v < 4 ? 1 : 0 }; return who ? who.act(out) : out;
  }, 120, () => {
    const v = p.vel.length(); track.step(p, 1 / 120, g.sport.id); g.world.suitAt = track.suitAt(p); g.world.glideAt = track.glideAt(p); if (p.prompt === 'wingsuit' && p.pos.x < RIM.x - 26) early++; hours.push(track.hour); path.push([p.pos.x, p.pos.y, p.pos.z, v * 3.6, p.onGround ? 1 : 0, g.sport.id === 'ski' ? c.s : -1, c.off]); if (g.sport.id === 'ski') off = Math.max(off, Math.abs(c.off));
    if (track.offer && kind !== 'none') { path.back = (path.back || 0) + 1; const q = track.back(); g.at(q.x, q.z, q.yaw); p.vel.set(Math.sin(q.yaw) * q.speed, 0, Math.cos(q.yaw) * q.speed); c.s = track.course.s; } // R, as the game offers it
    still = v < 1.2 && t > 4 ? still + 1 : 0; if (still > 900) return false; if (exit && p.onGround && p.stun <= 0 && p.pos.y < 940) { down ||= t; if (!track.on || t > down + 3) return false; }
  });
  const falls = g.ev.filter((e) => e.type === 'crash').map((e) => ({ kind: e.kind, t: e.t, at: path[Math.min(path.length - 1, Math.round(e.t * 120))] })), jumps = g.ev.filter((e) => e.type === 'land' && e.air > 0.5 && !e.chute).map((e) => ({ t: e.t, air: e.air, impact: e.impact, at: path[Math.min(path.length - 1, Math.round(e.t * 120))] }));
  const ski = path.filter((q) => q[5] >= 0), end = path[path.length - 1]; return { kind, early, time: down || null, exit, exitKmh: exit ? path[Math.round(exit * 120)][3] : 0, open, falls, jumps, air: jumps.reduce((a, j) => a + j.air, 0), top: Math.max(...ski.map((q) => q[3])), mean: ski.reduce((a, q) => a + q[3], 0) / ski.length, slow: Math.min(...ski.slice(720).map((q) => q[3])), off, back: path.back || 0, heard, hours, end, land: Math.hypot(end[0] - LAND.x, end[2] - LAND.z), path };
}
const say = (r, name) => `${name.padEnd(12)} ${r.time ? `${r.time.toFixed(0)} s` : `ends at ${r.end[0] | 0},${r.end[2] | 0}`}, at the rim after ${r.exit.toFixed(0)} s with ${r.exitKmh | 0} km/h, mean ${r.mean | 0}, top ${r.top | 0}, slowest ${r.slow | 0}, ${r.jumps.length} jumps ${r.air.toFixed(1)} s in the air, ${r.off | 0} m off the line, back ${r.back}, falls: ${r.falls.map((f) => `${f.kind} at ${f.t.toFixed(0)} s (${f.at[0] | 0},${f.at[2] | 0})`).join(', ') || 'none'}${r.time ? `, down ${r.land | 0} m from the middle of the meadow` : ''}`;

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const V = await valley(decode()); V.terrain.snowLine = SNOW; const more = process.argv[2] === 'v'; let failed = 0; const ok = (name, pass, info = '') => { if (!pass) failed++; console.log(`${pass ? '  ok  ' : ' FAIL '} ${name}   ${info}`); };
  const good = ride(V, 'good'), lazy = ride(V, 'lazy'), none = ride(V, 'none', { sec: 60 }); console.log(say(good, 'good')); console.log(say(lazy, 'lazy')); console.log(say(none, 'no hands'));
  if (more) { console.log(good.jumps.map((j) => `  ${j.t.toFixed(0)} s: ${j.air.toFixed(1)} s to ${j.at[0] | 0},${j.at[2] | 0}, lands with ${j.impact.toFixed(0)}`).join('\n')); for (let k = 0; k < good.path.length; k += 360) { const q = good.path[k]; console.log(`  ${k / 120} s  ${q[0] | 0},${q[2] | 0} y${q[1] | 0} ${q[3] | 0} km/h${q[4] ? '' : ' air'} s${q[5] | 0} off${q[6].toFixed(0)}`); } }
  const crowd = []; for (const practice of [0, 0.35, 0.8]) { const rs = Array.from({ length: 10 }, (_, k) => ride(V, { practice, seed: k + 1 })); crowd.push(...rs); const T = rs.map((r) => r.time || 999).sort((a, b) => a - b), n = rs.reduce((a, r) => a + r.falls.length, 0); console.log(`practice ${practice}: done ${rs.filter((r) => r.time).length} of ${rs.length}, half in ${T[5].toFixed(0)} s, falls ${n}, back to the line ${rs.reduce((a, r) => a + r.back, 0)}: ${rs.flatMap((r) => r.falls.map((f) => `${f.kind} ${f.at[0] | 0},${f.at[2] | 0}`)).join('; ')}`); }
  const novices = crowd.slice(0, 10), done = crowd.filter((r) => r.time), hit = crowd.flatMap((r) => r.falls.filter((f) => f.at[5] >= 0 && f.kind !== 'landing').map((f) => ({ ...f, from: Math.min(...r.path.slice(Math.max(0, Math.round(f.t * 120) - 480), Math.round(f.t * 120)).map((q) => Math.abs(q[6]))) }))), walls = hit.filter((f) => f.from < 25), hard = crowd.flatMap((r) => r.falls.filter((f) => f.at[5] >= 0 && f.kind === 'landing')), beats = good.heard.filter((e) => e.what === 'beat').map((e) => e.id);
  ok('the good rider takes 150 to 210 s without a fall', good.time >= 150 && good.time <= 210 && !good.falls.length, `${good.time?.toFixed(0)} s`);
  ok('letting go of everything is safe for the first 45 s', !none.falls.some((f) => f.t < 45), none.falls.map((f) => `${f.kind} at ${f.t.toFixed(0)} s`).join(', '));
  ok('turning only when far off the line gets down', !!lazy.time && lazy.falls.length < 2, `${lazy.time?.toFixed(0)} s, ${lazy.falls.length} falls`);
  ok('nearly everybody at the keyboard reaches the valley', done.length >= 27, `${done.length} of ${crowd.length}, first-timers ${novices.filter((r) => r.time).length} of 10`);
  ok('nobody is thrown against something on the way to the rim', !walls.length, `on the line up to 4 s before: ${walls.length} of ${crowd.length} rides; after wandering off: ${hit.length - walls.length}; came down hard: ${hard.length}; ${hit.map((f) => `${f.kind} ${f.at[0] | 0},${f.at[2] | 0} from ${f.from | 0} m beside it`).join('; ')}`);
  ok('the wingsuit is not offered before the lip at the railway', ![good, lazy, ...crowd].some((r) => r.early));
  ok('every moment is told once, in order, then the finish', beats.join() === BEATS.map((b) => b.id).join() && good.heard[0].what === 'start' && good.heard.at(-1).what === 'finish', good.heard.at(-1).what + ' ' + beats.length);
  ok('the light only ever moves on, and slowly', good.hours.every((h, i) => !i || h >= good.hours[i - 1]) && Math.max(...good.hours.map((h, i) => (i < 360 ? 0 : h - good.hours[i - 360]))) < 0.2, `${good.hours[0]} to ${good.hours.at(-1).toFixed(2)}, at most ${(60 * Math.max(...good.hours.map((h, i) => (i < 360 ? 0 : h - good.hours[i - 360])))).toFixed(0)} minutes in 3 s`);
  { // away from the line, and standing still: an arrow, then R, then the run ends by itself
    const told = (move) => { const heard = [], t = new Tracker((what, more) => heard.push({ what, ...more })), p = { pos: { x: START.x, y: 2632, z: START.z }, vel: { length: () => move ? 10 : 0 }, onGround: true, stun: 0 }; let arrow = 0, offer = 0, over = 0; t.start(p); for (let i = 0; i < 120 * 130 && !over; i++) { if (move) p.pos.z -= 10 / 120; t.step(p, 1 / 120, 'ski'); if (t.lost) arrow ||= i / 120; if (t.offer) offer ||= i / 120; if (!t.on) over = i / 120; } return [arrow, offer, over, heard.at(-1).what, heard.at(-1).why]; };
    const away = told(true), rest = told(false); ok('off the line there is an arrow, then R, then an end', away[0] > 0 && away[1] > away[0] && away[2] > away[1] && away[3] === 'abort' && away[4] === 'elsewhere', away.join(' ')); ok('the same standing still, without the arrow', !rest[0] && rest[1] > 0 && rest[2] > rest[1] && rest[4] === 'rest', rest.join(' '));
  }
  { // down the wall without the suit, and with it into the ground: neither is a finish, and R puts the rider back at the edge, from where it can be done properly
    const drop = (suit) => { const g = V.G(), p = g.p, heard = [], t = new Tracker((what) => heard.push(what)); g.at(START.x, START.z, START.yaw); g.set('ski'); t.start(p); t.good = t.course.s = 2790; const q = t.course.point(2790); g.at(q.x, q.z, q.yaw); p.vel.set(Math.sin(q.yaw) * 27, 0, Math.cos(q.yaw) * 27);
      let fell = 0, again = false, i = 0; const c = new Course(), tick = () => { const s = 1 / 120; t.step(p, s, g.sport.id); g.world.suitAt = t.suitAt(p); g.world.glideAt = t.glideAt(p); if (t.fell && !again) { fell ||= p.pos.y; if (p.stun <= 0) { again = true; const b = t.back(); g.at(b.x, b.z, b.yaw); g.set('ski'); p.vel.set(Math.sin(b.yaw) * b.speed, 0, Math.cos(b.yaw) * b.speed); } } return !t.on ? false : undefined; };
      g.run(200, () => { if (g.sport.id === 'ski') { if (p.prompt === 'wingsuit' && (again || suit)) return { pressed: ['suit'] }; if (p.onGround) { c.find(p.pos.x, p.pos.z, true); const on = c.point(c.s + 30); return { moveX: clamp(wrap(p.yaw - Math.atan2(on.x - p.pos.x, on.z - p.pos.z)) * 2.6, -1, 1) }; } return {}; }
        if (p.mode === 'chute' || !again) return {}; while (i < FLIGHT.length - 1 && p.pos.z < FLIGHT[i][1] + 60) i++; return { moveX: p.flyTime < 1.2 ? 0 : clamp(wrap(p.yaw - Math.atan2(FLIGHT[i][0] - p.pos.x, FLIGHT[i][1] - p.pos.z)) * 2.4, -1, 1), pressed: t.pull(p) || p.pull ? ['jump'] : [] }; }, 120, tick); return [fell | 0, again, heard.join().split('beat,').join('')]; };
    for (const suit of [false, true]) { const [y, again, told] = drop(suit); ok(`${suit ? 'no canopy' : 'no wingsuit'}: the fall is no finish, and from the edge it can be done again`, y > 0 && again && told === 'start,finish', `down at ${y} m, then ${told}`); }
  }
  ok('who only steers comes past Staubbach low and lands on the meadow', done.filter((r) => r.land < 90).length >= done.length * 0.6 && !done.some((r) => r.land > 260), `${done.filter((r) => r.land < 90).length} of ${done.length} within 90 m, half within ${done.map((r) => r.land).sort((a, b) => a - b)[done.length >> 1] | 0} m`);
  process.exit(failed ? 1 : 0);
}
