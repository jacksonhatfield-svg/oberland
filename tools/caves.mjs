// A scripted caver goes through every cave and back out, in plain Node: node tools/caves.mjs [cave id] [-v]
// It plays the way a calm person would: gets as low as the roof asks, turns on its side for a slot, breathes out where the
// chest is held, and lets go when it jams. A second, clumsy caver leans on the keys throughout and must still get out.
import { SITES } from '../game/caves/sites.js';
import { openCave } from '../game/caves/passage.js';
import { Caver, POSTURES } from '../game/caves/body.js';

const STEP = 1 / 120, only = process.argv.slice(2).find((a) => !a.startsWith('-')), loud = process.argv.includes('-v');
let failed = 0;
const ok = (name, pass, info = '') => { if (!pass) failed++; console.log(`${pass ? 'pass' : 'FAIL'}  ${name}${info ? '  (' + info + ')' : ''}`); };

/** Walks the caver to distance `goal` along its passage. `calm` chooses how sensibly it presses the keys. Returns what happened. */
function travel(c, goal, { calm = true, limit = 600 } = {}) {
  const log = { t: 0, wedges: 0, gasps: 0, minC: 9, stuck: 0, where: [] }; let tapWait = 0, rest = 0, lastS = c.s, still = 0;
  const way = Math.sign(goal - c.s) || 1;
  while (Math.abs(goal - c.s) > 0.15 && log.t < limit) {
    const inp = { moveX: 0, moveY: 0, boost: false, pressed: new Set() };
    // look where we are going: the body follows in the open, and in a tube W is forwards and S backwards whichever way it lies
    const q = c.passage.at(c.s), ahead = Math.atan2(q.T[0] * way, q.T[2] * way), free = c.posture === 'stand' || (c.fit(c.s, c.posture, c.side, 0).w >= 1.5 && !c.side);
    if (free) { c.yaw = ahead; inp.moveY = 1; } else inp.moveY = c.face * way;
    tapWait -= STEP;
    if (c.block && tapWait <= 0) { // the body says why it stopped; press the key a player would
      if (c.block === 'low') { inp.pressed.add('sink'); tapWait = 0.5; }
      else if (c.block === 'narrow' || c.block === 'wide') { inp.pressed.add('brake'); tapWait = 0.6; }
      else if (c.block === 'roll') { /* keep going: there is a wider place to roll further on or back */ }
    }
    // stand up again when there is room, as anyone would
    if (tapWait <= 0 && !c.block && c.posture !== 'stand') { const up = POSTURES[POSTURES.indexOf(c.posture) + 1]; if (c.fit(c.s + way * 0.5, up, false, 0.9).c > 0.12 && c.fit(c.s, up, false, 0.9).c > 0.12) { if (c.side) inp.pressed.add('brake'); else inp.pressed.add('jump'); tapWait = 0.7; } }
    if (calm) {
      if (c.block === 'chest' || (c.tight > 0.3 && c.by === 'w' && c.side)) inp.boost = c.breath !== 'gasp';
      if (c.breath === 'gasp' || c.jam > 0.45 || rest > 0) { inp.moveY = 0; rest = c.jam > 0.1 ? 0.3 : rest - STEP; } // wait out the in-breath, and let a jam go
    } else inp.boost = Math.floor(log.t / 3) % 2 === 0; // leans on W the whole time, puffing at random
    c.step(inp, STEP); log.t += STEP;
    for (const [name] of c.events) { if (name === 'wedge') log.wedges++; if (name === 'gasp') log.gasps++; } c.events.length = 0;
    log.minC = Math.min(log.minC, c.c);
    if (Math.abs(c.s - lastS) < 1e-5) { still += STEP; if (still > 45) { log.stuck = c.s; break; } } else { still = 0; lastS = c.s; }
    if (loud && Math.floor(log.t) !== Math.floor(log.t - STEP)) console.log(`   ${log.t.toFixed(0).padStart(4)} s  s ${c.s.toFixed(2).padStart(6)}  ${c.posture}${c.side ? '/side' : ''}  lungs ${c.lungs.toFixed(2)}  c ${(c.c * 100).toFixed(1)} cm  jam ${c.jam.toFixed(2)}  panic ${c.panic.toFixed(2)}  ${c.block || ''}`);
  }
  log.reached = Math.abs(goal - c.s) <= 0.15; return log;
}

for (const site of SITES) {
  if (only && site.id !== only) continue;
  const def = (await site.load()).default, cave = openCave(def), main = cave.main, end = main.len - 1.5;
  console.log(`\n${def.name}: ${main.len.toFixed(1)} m of passage`);
  let tightest = 9; for (let i = 0; i < main.count - 12; i++) tightest = Math.min(tightest, main.w[i], main.h[i]);
  ok('nothing is tighter than a chest breathed right out', tightest > 0.205, `${(tightest * 100).toFixed(1)} cm`);
  const c = new Caver(cave), inLog = travel(c, end);
  ok('a calm caver reaches the far end', inLog.reached, `${inLog.t.toFixed(0)} s, ${inLog.gasps} gasps, ${inLog.wedges} wedged${inLog.stuck ? ', stuck at ' + inLog.stuck.toFixed(1) + ' m as ' + c.posture + (c.side ? '/side' : '') + ' because ' + c.block : ''}`);
  ok('never inside the rock', inLog.minC >= 0, `least clearance ${(inLog.minC * 100).toFixed(2)} cm`);
  const outLog = travel(c, def.mouth.s - 0.3);
  ok('and comes back out to daylight', outLog.reached || c.out, `${outLog.t.toFixed(0)} s, ${outLog.wedges} wedged${outLog.stuck ? ', stuck at ' + outLog.stuck.toFixed(1) + ' m as ' + c.posture + (c.side ? '/side' : '') + ' because ' + c.block : ''}`);
  const d = new Caver(cave), rough = travel(d, end, { calm: false, limit: 900 });
  ok('a clumsy caver is slowed, never trapped', rough.reached || travel(d, def.mouth.s - 0.3, { calm: true }).reached, `${rough.reached ? 'through' : 'turned back'} in ${rough.t.toFixed(0)} s, ${rough.wedges} wedged`);
}
console.log(`\n${failed ? failed + ' failed' : 'all passed'}`); process.exit(failed ? 1 : 0);
