// The first few minutes: what is worth knowing, each thing offered at a moment when it can be tried straight away, and between them a pointer to
// somewhere to go: the village, a beer on the balcony, a train up the hill. Doing it ends a lesson for good. Ignoring it only puts it off: it
// comes back, after the others, up to TRIES times, because a first run is busy and a card can be missed. Only what a rider needs is taught:
// nobody is told to slow down. Two are `first`: they are about what is happening this second (riding tail first, Shift held with nothing in the meter), so they do not wait their turn behind the others.
// The plates say whether a lesson was really up (`covered`): one that something more pressing hid has not been offered.
import { load, save } from '../settings.js';

const BACK = 1.5; // seconds ridden tail first on the snow before the way to turn round is shown
const LONGEST = 9, GAP = 6, TRIES = 3, PATIENCE = 45, CLOSER = 20; // seconds a lesson stays and the rest after it, and how often it is offered; a pointer goes after PATIENCE seconds without coming CLOSER metres nearer
const SLIDE = new Set(['ski', 'board']), FLIES = new Set(['wingsuit', 'superman', 'supersonic']);
const bar = (g) => g.village?.spots.find((s) => s.id === 'bar'), far = (p, at) => (at ? Math.hypot(at.x - p.pos.x, at.z - p.pos.z) : 1e9), slow = (p, v) => p.onGround && p.vel.length() < v;
const LESSONS = [
  // tail first after a spin: the skier turns round by himself under a second after the hands come off A, D and Space (HANDS_OFF in game/sports/slide.js); steering puts it off for 5 s, and a held Space for good
  { id: 'switch', key: 'A', key2: 'D', text: 'Let go of both', note: 'and of Space, to turn round: you are riding backwards', when: (p, g, l) => SLIDE.has(p.sport) && l.back > BACK, done: () => false, hold: 0, first: true, over: true },
  { id: 'carve', key: 'A', key2: 'D', text: 'Carve', note: 'keeps your speed', when: (p) => SLIDE.has(p.sport) && p.onGround && p.vel.length() > 7, done: (p, inp) => Math.abs(inp.moveX) > 0.5, hold: 0.7 },
  { id: 'jump', key: 'Space', text: 'Hold, then let go', note: 'to jump', when: (p) => SLIDE.has(p.sport) && p.onGround && !(p.charge > 0) && p.vel.length() > 11, done: (p) => SLIDE.has(p.sport) && p.popped, hold: 0, any: true },
  { id: 'tuck', key: 'Shift', text: 'Boost', note: 'uses up Flow, which turns and tricks fill', when: (p, g) => SLIDE.has(p.sport) && p.onGround && g.world.flow.value > 30, done: (p, inp, g) => g.world.flow.boosting, hold: 0.4 },
  { id: 'empty', key: 'Shift', text: 'Flow is low', note: 'tricks, gates and turns fill it', when: (p, g) => SLIDE.has(p.sport) && p.onGround && g.world.flow.dry && g.world.flow.value < 25, done: () => false, hold: 0, first: true },
  { id: 'wide', key: 'Shift', text: 'Let go of Shift', note: 'to turn tighter', when: (p, g) => SLIDE.has(p.sport) && p.onGround && p.tuck > 0.6 && Math.abs(p.steer) > 0.8 && p.vel.length() > 24, done: (p, inp) => !inp.boost && Math.abs(inp.moveX) > 0.5 && p.vel.length() > 24, hold: 0.3, now: true },
  { id: 'push', key: 'W', text: 'Push', note: 'on the flat', when: (p, g) => SLIDE.has(p.sport) && slow(p, 3) && far(p, bar(g)) > 130, done: (p, inp) => inp.moveY > 0.5, hold: 0.6 },
  { id: 'walk', key: '1|LB', text: 'Skis off', note: 'go on foot', when: (p, g) => SLIDE.has(p.sport) && slow(p, 9) && far(p, bar(g)) < 130, done: (p) => p.sport === 'walk', hold: 0 },
  { id: 'run', key: 'Shift', text: 'Run', note: '', when: (p) => p.sport === 'walk' && p.onGround && p.vel.length() > 2.5, done: (p, inp) => inp.boost, hold: 0.4 },
  { id: 'edge', key: '4|LB RB', text: 'Wingsuit', note: 'for the cliff ahead', when: (p, g) => !FLIES.has(p.sport) && slow(p, 14) && g.nearest?.edge && far(p, g.nearest) < 160, done: (p) => p.sport === 'wingsuit', hold: 0 },
  { id: 'keys', key: 'H', text: 'Controls', note: 'every key, any time', when: (p, g, l) => l.played > 40 && slow(p, 6) && !l.goal, done: () => false, hold: 0 },
  { id: 'map', key: 'M', text: 'Map', note: 'places, stamps and lines', when: (p, g, l) => l.played > 75 && slow(p, 6) && !l.goal, done: () => false, hold: 0 },
]; // the interface ends the last two when the controls or the map are opened

const MURREN = { x: 3545, y: 1655, z: 5478 };
/** Somewhere to go, in this order. `at` gives the place, or nothing while it cannot be told; `end` is how near counts as there, unless `event` says so. */
const GOALS = [
  { id: 'to-village', text: 'Mürren', at: () => MURREN, end: 110 },
  { id: 'to-bar', text: 'Beer on the balcony', at: bar, event: (e, kind) => e === 'board' && kind === 'seat' },
  { id: 'to-lift', text: 'Up to Allmendhubel', at: (g) => g.transit?.stations.find((s) => s.up === 'Allmendhubel')?.spot.pos, event: (e, kind) => e === 'board' && kind !== 'seat' },
];

export class Lessons {
  constructor(game) {
    this.game = game; const text = load('lessons'); this.known = new Set((text || '').split(' ')); this.now = null; this.t = this.gone = 0; this.wait = 4.3; this.played = 0; this.held = 0; this.goal = null; this.sign = { text: '', to: null }; this.here = false; this.best = Infinity; this.idle = this.shown = 0; this.below = null; this.tries = {}; this.back = this.up = 0; this.covered = false;
    if (text && !this.known.has('new')) for (const g of [...GOALS, { id: 'push' }, { id: 'walk' }, { id: 'run' }]) this.known.add(g.id); // someone who was here before there were pointers knows the way
    else if (!text) this.learn('new');
    for (const e of ['board', 'spawn']) game.events.on(e, (d) => { if (e === 'spawn') this.best = Infinity; for (const g of GOALS) if (g.event?.(e, d?.kind)) this.learn(g.id); });
  }
  /** True once riding on snow needs no more explaining. */
  get basics() { return this.known.has('carve') && this.known.has('jump') && this.known.has('tuck'); }
  learn(id) { if (this.known.has(id)) return; this.known.add(id); save('lessons', [...this.known].join(' ').trim()); if (this.now?.id === id) { this.now = null; this.wait = GAP; } if (this.goal?.id === id) this.goal = null; }
  /** The lesson to show now, or null. `inp` is the step's own input. */
  step(p, dt, inp) {
    this.played += dt; const { game: g } = this; this.back = p.switch && p.onGround && !(p.stun > 0) ? this.back + dt : p.switch && !(p.stun > 0) ? this.back : 0; // a hop on the way does not start the count again
    if (!(p.stun > 0)) for (const l of LESSONS) if (l.first && l !== this.now && !this.now?.first && !(l === this.last && this.wait > 0) && !this.known.has(l.id) && l.when(p, g, this)) { this.now = l; this.t = this.gone = this.up = 0; break; } // what is happening now is said now, whatever else was up or due
    for (const l of LESSONS) if (!this.known.has(l.id) && (l.any || l === this.now || !l.now && l.when(p, g, this)) && l.done(p, inp, g)) { if ((this.held += dt) >= l.hold) { this.held = 0; this.learn(l.id); } } // found out without being told
    if (this.now) { // it goes with the moment it was for, and comes back later if nobody did it
      const l = this.now; this.gone = l.when(p, g, this) ? 0 : (this.gone || 0) + dt; if (this.covered) { if (this.gone > 0.5) { this.now = null; this.wait = 2; } return this.now; } // hidden behind something else: it has not been offered, and costs no try
      this.up += dt; if ((this.t += dt) > LONGEST) this._miss(l); else if (this.gone > 0.5 && this.t > 1.4) this._miss(l, 2); return this.now; }
    if ((this.wait -= dt) > 0 || p.stun > 0) return this._point(p, dt);
    let next = null; for (const l of LESSONS) if (!this.known.has(l.id) && l.when(p, g, this) && (!next || (this.tries[l.id] || 0) < (this.tries[next.id] || 0))) next = l; // what has been offered least comes first
    if (next) { this.now = next; this.t = this.gone = this.up = 0; return next; }
    this.wait = 0.5; return this._point(p, dt);
  }
  /** Nobody did it while it was up. It is put off rather than taken as known, until it has been offered often enough. */
  _miss(l, wait = GAP) { this.last = l; if ((this.tries[l.id] = (this.tries[l.id] || 0) + 1) >= TRIES) return this.learn(l.id); this.now = null; this.wait = wait; }
  /** The next place to go, as a prompt with an arrow, once there is nothing more pressing to say. From the valley floor the way there starts at the cable car. */
  _point(p, dt) {
    if (!this.goal) { if (!this.known.has('carve') || this.played < 14) return null; this.goal = GOALS.find((q) => !this.known.has(q.id)) || null; this.below = null; }
    const { goal } = this, at = goal?.at(this.game); if (!at) return null; const below = at.y > p.pos.y + 150;
    if (below !== this.below) { const lift = below ? this._lift(p) : null; if (below && !lift) return null; this.below = below; this.sign = lift ? { text: 'Cable car up to Mürren', to: lift.spot.pos } : { text: goal.text, to: at }; this.best = Infinity; this.idle = this.shown = 0; }
    const d = far(p, this.sign.to); const here = d < (below || !goal.end ? 5 : goal.end) + (this.here ? 6 : 0); if ((this.here = here)) { if (!below && goal.end) this.learn(goal.id); return null; }
    if (d < this.best - CLOSER) { this.best = d; this.idle = 0; } else if ((this.idle += dt) > PATIENCE) { this.learn(goal.id); return null; }
    this.shown += dt; return this.shown < 8 || d < 200 || p.vel.lengthSq() < 64 ? this.sign : null; // not in the way of a good run
  }
  _lift(p) { let near = null; for (const s of this.game.transit?.stations || []) if (s.up === 'Mürren' && s.pos.y < p.pos.y + 60 && (!near || far(p, s.pos) < far(p, near.pos))) near = s; return near; }
}
