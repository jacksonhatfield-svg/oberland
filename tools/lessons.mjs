// The first lessons, checked without a browser: each is offered when it can be tried, ends for good when it is done, and comes back when it was only missed.
//   node tools/lessons.mjs
const store = new Map(); globalThis.localStorage = { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)) };
const { Lessons } = await import('../game/explore/lessons.js');

let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else { failed++; console.log(`FAIL  ${name}${detail ? `: ${detail}` : ''}`); } };
const game = () => ({ events: { on() {} }, world: { flow: { value: 0 } }, village: { spots: [{ id: 'bar', x: 9000, z: 9000 }] }, transit: { stations: [] } });
const rider = (v, sport = 'ski') => ({ sport, onGround: true, stun: 0, pos: { x: 0, y: 2000, z: 0 }, vel: { length: () => v, lengthSq: () => v * v } });
const hands = (more = {}) => ({ moveX: 0, moveY: 0, boost: false, released: new Set(), ...more });
const run = (l, p, s, inp = hands()) => { let last = null; const seen = []; for (let t = 0; t < s; t += 0.1) { const now = l.step(p, 0.1, inp); if (now?.id && now.id !== last) seen.push(now.id); last = now?.id || null; } return seen; };

{ store.clear(); const l = new Lessons(game()), p = rider(10);
  check('nothing in the first seconds', !run(l, p, 4).length); check('then carving, which a rider at this speed can try', run(l, p, 1).join() === 'carve');
  run(l, p, 0.8, hands({ moveX: 1 })); check('doing it ends it for good', l.known.has('carve') && !l.now); check('and it is kept', store.get('oberland.lessons').includes('carve')); }
{ store.clear(); const l = new Lessons(game()), p = rider(10), seen = run(l, p, 60);
  check('a lesson nobody followed comes back', seen.filter((id) => id === 'carve').length === 3, seen.join()); check('but only so often, and then it is let be', l.known.has('carve')); }
{ store.clear(); const l = new Lessons(game()), p = rider(13), seen = run(l, p, 62);
  check('what has been offered least comes first', seen.slice(0, 4).join() === 'carve,jump,carve,jump', seen.join()); }
{ store.clear(); const l = new Lessons(game()), fast = rider(30); l.learn('carve'); l.learn('jump');
  check('nobody is told to brake, however fast', !run(l, fast, 60).includes('brake')); }
{ store.clear(); const l = new Lessons(game()), p = rider(2, 'walk'); for (const id of ['carve', 'jump', 'tuck', 'push', 'walk', 'run', 'edge', 'to-village', 'to-bar', 'to-lift']) l.learn(id); l.played = 50;
  check('after a while, standing about: where the controls are', run(l, p, 8).includes('keys')); l.learn('keys'); check('opening them ends that', l.known.has('keys') && !l.now); }
{ store.clear(); store.set('oberland.lessons', 'carve jump tuck'); const l = new Lessons(game()); check('somebody who was here before is not sent to the village again', l.known.has('to-village') && l.basics); }
{ store.clear(); const l = new Lessons(game()), p = rider(13); p.switch = true; const early = run(l, p, 1.2), seen = run(l, p, 1);
  check('riding backwards: nothing for the first second, then how to turn round, before anything else', !early.length && seen.join() === 'switch', `${early.join()} then ${seen.join()}`);
  p.switch = false; run(l, p, 1); check('it goes when he has turned round, and is offered again the next time', !l.now && !l.known.has('switch')); l.learn('switch'); p.switch = true; check('once known, it is not said again', !run(l, p, 20).includes('switch')); }
{ store.clear(); const l = new Lessons(game()), p = rider(13); p.switch = true; run(l, p, 2.4); l.covered = true; run(l, p, 30); check('a lesson that the plates could not show has not been offered', l.now?.id === 'switch' && !l.tries.switch, JSON.stringify(l.tries)); }
{ store.clear(); const g = game(), l = new Lessons(g), p = rider(13); run(l, p, 5); g.world.flow.dry = true; const seen = run(l, p, 1);
  check('Shift held with nothing in the meter: what fills it is said at once', seen.includes('empty') && l.now?.id === 'empty', seen.join()); }

console.log(`${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
