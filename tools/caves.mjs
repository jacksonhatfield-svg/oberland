// A scripted caver goes through every cave and back out, in plain Node: node tools/caves.mjs [cave id] [-v]
// It plays the way a calm person would: gets as low as the roof asks, turns on its side for a slot, breathes out where the
// chest is held, lets go when it jams, backs down a drop feet first, and takes each side passage to its end. A second,
// clumsy caver leans on the keys throughout and must still be able to get out. A cave with more mouths than one is also
// gone through from each of the others. The description of each cave is checked too: nothing placed outside its passage,
// side passages named where they really leave, water that ends at a shore.
import { SITES } from '../game/caves/sites.js';
import { openCave } from '../game/caves/passage.js';
import { Caver, POSTURES } from '../game/caves/body.js';

const STEP = 1 / 120, only = process.argv.slice(2).find((a) => !a.startsWith('-')), loud = process.argv.includes('-v');
let failed = 0;
const ok = (name, pass, info = '') => { if (!pass) failed++; console.log(`${pass ? 'pass' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`); };
const where = (c) => `${c.passage.id} ${c.s.toFixed(1)} m as ${c.posture}${c.side ? '/side' : ''}${c.block ? ', held by ' + c.block : ''}`;

/**
 * Presses keys until `done(c)` is true or the caver has made no real headway for 25 s (a creep counts as stuck: nobody would wait). `aim(c)` says which way along the passage to head
 * (+1 or -1) and `push(c)` may add a sideways shove. Returns what happened on the way.
 */
function play(c, aim, done, { calm = true, limit = 900, push = null } = {}) {
  const log = { t: 0, wedges: 0, gasps: 0, minC: 9, stuck: false }; let tap = 0, rest = 0, out = 0, lastS = c.s + c.u, lastP = c.passage, still = 0, feet = false, turnT = 0;
  while (!done(c) && log.t < limit) {
    const inp = { moveX: 0, moveY: 0, boost: false, pressed: new Set() }, way = aim(c), q = c.passage.at(c.s), ahead = Math.atan2(q.T[0] * way, q.T[2] * way), climbing = c.posture === 'climb';
    const open = c.turns(); // where the body turns with the eyes, W goes wherever they look
    // a drop too steep to go down head first: back off to where there is room, face the other way, and reverse down it
    if (c.block === 'feet' && !feet) { feet = true; turnT = 0; }
    if (feet && c.passage.at(c.s + way * 0.6).T[1] * way > -0.3 && c.passage.at(c.s - way * 0.6).T[1] * way > -0.3 && turnT > 3) feet = false;
    turnT += STEP;
    if (climbing) { c.pitch = Math.sign(q.T[1] * way) * 1.1; inp.moveY = 1; } // up a shaft is where the eyes go
    else if (feet) {
      if (c.face === way) { if (c.turns()) c.yaw = ahead + Math.PI; else inp.moveY = -1; } // head first still: back off until there is room, then face the other way
      else inp.moveY = -1;
    } else if (open) { c.yaw = ahead; c.pitch = 0; inp.moveY = 1; } else inp.moveY = c.face * way; // in a tube W is head first and S feet first, whichever way it lies
    if (push) inp.moveX = push(c, way, open) || 0;
    tap -= STEP;
    if (feet && c.face === way && c.posture === 'flat' && tap <= 0 && !c.turns()) { inp.pressed.add('jump'); tap = 0.6; } // up onto hands and knees, which turns in less room
    if (c.block && tap <= 0 && !climbing) { // the body says why it stopped; press the key a player would
      if (c.block === 'low') { inp.pressed.add('sink'); tap = 0.5; } else if (c.block === 'narrow' || c.block === 'wide') { inp.pressed.add('brake'); tap = 0.6; }
    }
    // stand up again when there is room, as anyone would
    if (tap <= 0 && !c.block && !climbing && c.posture !== 'stand') { const up = POSTURES[POSTURES.indexOf(c.posture) + 1]; if (c.fit(c.s + way * 0.5, up, false, 0.9).c > 0.12 && c.fit(c.s, up, false, 0.9).c > 0.12) { inp.pressed.add(c.side ? 'brake' : 'jump'); tap = 0.7; } }
    if (calm) {
      if (c.block === 'chest') out = 1.2; if ((out -= STEP) > 0) inp.boost = c.breath !== 'gasp'; // once the breath is out it stays out for as long as the rock asks
      if (c.breath === 'gasp' || c.jam > 0.45 || rest > 0) { inp.moveY = 0; rest = c.jam > 0.1 ? 0.3 : rest - STEP; } // wait out the in-breath, and let a jam go
    } else inp.boost = Math.floor(log.t / 3) % 2 === 0; // leans on W the whole time, puffing at random
    c.step(inp, STEP); log.t += STEP;
    for (const [name] of c.events) { if (name === 'wedge') log.wedges++; if (name === 'gasp') log.gasps++; } c.events.length = 0;
    if (c.c < log.minC) { log.minC = c.c; log.minAt = where(c); }
    if (c.passage !== lastP || Math.abs(c.s + c.u - lastS) > 0.25) { still = 0; lastS = c.s + c.u; lastP = c.passage; } else if ((still += STEP) > 25) { log.stuck = true; break; }
    if (loud && Math.floor(log.t) !== Math.floor(log.t - STEP)) console.log(`   ${log.t.toFixed(0).padStart(4)} s  ${c.passage.id.padEnd(6)} ${c.s.toFixed(2).padStart(6)} u ${c.u.toFixed(2).padStart(6)}  ${c.posture}${c.side ? '/side' : ''}  lungs ${c.lungs.toFixed(2)}  c ${(c.c * 100).toFixed(1)} cm  jam ${c.jam.toFixed(2)}  water ${c.water.toFixed(2)}  ${c.block || ''}`);
  }
  log.done = done(c); return log;
}
const sum = (a, b) => { a.t += b.t; a.wedges += b.wedges; a.gasps += b.gasps; if (b.minC < a.minC) { a.minC = b.minC; a.minAt = b.minAt; } a.stuck ||= b.stuck; return a; };

/** Follows a route: [{ go: metres | 'end' | 'exit' }, { into: 'passage id' }, { out: true }]. Returns the log, and what went wrong if anything did. */
function follow(c, cave, route, opts) {
  const total = { t: 0, wedges: 0, gasps: 0, minC: 9, stuck: false };
  for (const leg of route) {
    const pass = c.passage; let log;
    if (leg.go === 'exit') log = play(c, () => 1, () => !!c.out, opts);
    else if (leg.go === 'end') { const l = cave.links.find((k) => k.from === pass && k.end); log = play(c, () => 1, () => (l ? c.passage !== pass : c.s > pass.len - 1.6), opts); }
    else if (leg.go != null) { const way = Math.sign(leg.go - c.s) || 1; log = play(c, () => way, () => c.passage !== pass || (leg.go - c.s) * way < 0.15, opts); }
    else if (leg.into) { const l = cave.links.find((k) => k.from === pass && k.to.id === leg.into); let w = 1; log = play(c, () => (Math.abs(l.s - c.s) > 0.25 ? (w = Math.sign(l.s - c.s)) : w), () => c.passage === l.to, { ...opts, push: (b, way, open) => (Math.abs(b.s - l.s) < l.reach * 0.7 ? (open ? l.sign * way : l.sign * b.face) : 0) }); }
    else if (leg.out) log = play(c, () => -1, () => c.passage !== pass, opts);
    sum(total, log); if (!log.done) return { ...total, failed: `${JSON.stringify(leg)}: stopped in ${where(c)}` };
  }
  return total;
}

for (const site of SITES) {
  if (only && site.id !== only) continue;
  const def = (await site.load()).default, cave = openCave(def), main = cave.main, route = def.route || [{ go: main.len - 1.5 }];
  console.log(`\n${def.name}: ${cave.passages.map((p) => `${p.id} ${p.len.toFixed(0)} m`).join(', ')}`);
  let tightest = 9; for (const p of cave.passages) for (let i = 0; i < p.count - 14; i++) tightest = Math.min(tightest, p.w[i], p.h[i]);
  ok('nothing is tighter than a chest breathed right out', tightest > 0.205, `${(tightest * 100).toFixed(1)} cm`);
  for (const w of cave.water) { let air = 9; for (let s = w.a; s <= w.b; s += 0.1) air = Math.min(air, w.pass.at(s).h - cave.depth(w.pass, s)); ok(`there is air over the water in ${w.pass.id}`, air > 0.17, `least ${(air * 100).toFixed(0)} cm`); }
  // the description itself
  const wrong = [];
  for (const [what, list] of [['block', def.blocks], ['prop', def.props], ['drip', def.drips], ['eyes', def.eyes]]) for (const it of list || []) {
    const p = cave.by[it.in] || main, name = `${what} ${it.kind || ''} in ${p.id} at ${it.s}`;
    if (!(it.s > 0.2 && it.s < p.len - 0.2)) wrong.push(`${name}: beyond the passage`); else if (it.u != null && !it.wall && Math.abs(it.u) > p.at(it.s).w / 2 - 0.1) wrong.push(`${name}: ${it.u} m to the side, where the passage is ${p.at(it.s).w.toFixed(2)} m wide`);
  }
  for (const l of cave.links) if (!l.end) { const q = l.to.at(0), at = l.from.nearest(q.pos[0], q.pos[1] + 0.3, q.pos[2]); if (Math.abs(at - l.s) > 0.6) wrong.push(`${l.to.id} is said to leave ${l.from.id} at ${l.s}, and leaves it at ${at.toFixed(1)}`); }
  for (const x of [...(def.exits || []), ...(def.daylight || [])]) { const p = cave.by[x.in] || main; if (!(x.s >= 0 && x.s <= p.len + 0.01)) wrong.push(`an exit or daylight at ${x.s} in ${p.id}, which is ${p.len.toFixed(1)} m long`); }
  for (const w of cave.water) if (!w.follow) for (const [end, at] of [['near', w.a], ['far', w.b]]) if (at > 0.4 && at < w.pass.len - 0.4 && cave.depth(w.pass, at) > 0.15) wrong.push(`water in ${w.pass.id} stops ${cave.depth(w.pass, at).toFixed(2)} m deep at its ${end} end`);
  ok('everything in it is where the passages are', !wrong.length, wrong.join('; '));
  const c = new Caver(cave), through = follow(c, cave, route);
  ok('a calm caver goes the whole way, side passages and all', !through.failed, through.failed || `${(through.t / 60).toFixed(1)} min, ${through.gasps} gasps, ${through.wedges} wedged, ends in ${where(c)}`);
  ok('never inside the rock', through.minC >= 0, `least clearance ${(through.minC * 100).toFixed(2)} cm, in ${through.minAt}`);
  // from the furthest point of the main way, all the way back to the mouth
  const far = def.far || [{ go: main.len - 1.5 }], d = new Caver(cave), inLog = follow(d, cave, far), back = inLog.failed ? inLog : play(d, () => -1, () => !!d.out || d.s < 1.2);
  ok('and from the far end can come back out of the mouth', !inLog.failed && back.done, inLog.failed || `${(back.t / 60).toFixed(1)} min back, ${back.wedges} wedged${back.done ? '' : ', stopped in ' + where(d)}`);
  for (const door of site.doors || []) { // in by another mouth, and out by the first
    const b = new Caver(cave); b.place(cave.by[door.at[0]], door.at[1], door.at[2]); const down = play(b, () => -1, () => (b.passage === main && b.s < 1.2) || (!!b.out && b.passage === main));
    ok(`in by the mouth in ${door.at[0]}, and out by the first`, down.done, `${(down.t / 60).toFixed(1)} min${down.done ? '' : ', stopped in ' + where(b)}`);
  }
  const e = new Caver(cave), rough = follow(e, cave, far, { calm: false, limit: 600 }), out = play(e, () => -1, () => !!e.out || (e.passage === main && e.s < 1.2), { calm: true });
  ok('a clumsy caver is slowed, never trapped', out.done, `${rough.failed ? 'gave up in ' + rough.failed.split('stopped in ')[1] : 'got through'}, ${rough.wedges} wedged, then out in ${(out.t / 60).toFixed(1)} min`);
}
console.log(`\n${failed ? failed + ' failed' : 'all passed'}`); process.exit(failed ? 1 : 0);
