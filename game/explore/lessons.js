// The first few minutes: what is worth knowing, each thing offered once, at a moment when it can be tried straight away, and between them a pointer to
// somewhere to go: the village, a beer on the balcony, a train up the hill. Doing it, ignoring it or going somewhere else all end it.
import { load, save } from '../settings.js';

const LONGEST = 7, GAP = 6, PATIENCE = 40, CLOSER = 20; // seconds a lesson stays and the rest after it; a pointer goes after PATIENCE seconds without coming CLOSER metres nearer
const SLIDE = new Set(['ski', 'board']), FLIES = new Set(['wingsuit', 'superman', 'supersonic']);
const bar = (g) => g.village?.spots.find((s) => s.id === 'bar'), far = (p, at) => (at ? Math.hypot(at.x - p.pos.x, at.z - p.pos.z) : 1e9), slow = (p, v) => p.onGround && p.vel.length() < v;
const LESSONS = [
  { id: 'carve', key: 'A', key2: 'D', text: 'Carve', note: 'keeps your speed', when: (p) => SLIDE.has(p.sport) && p.onGround && p.vel.length() > 7, done: (p, inp) => Math.abs(inp.moveX) > 0.5, hold: 0.7 },
  { id: 'jump', key: 'Space', text: 'Hold, then let go', note: 'to jump', when: (p) => SLIDE.has(p.sport) && p.onGround && p.vel.length() > 11, done: (p, inp) => inp.released.has('jump'), hold: 0 },
  { id: 'tuck', key: 'Shift', text: 'Tuck', note: 'spends Flow on speed', when: (p, g) => SLIDE.has(p.sport) && p.onGround && g.world.flow.value > 30, done: (p, inp) => inp.boost, hold: 0.4 },
  { id: 'push', key: 'W', text: 'Push', note: 'on the flat', when: (p) => SLIDE.has(p.sport) && slow(p, 3), done: (p, inp) => inp.moveY > 0.5, hold: 0.6 },
  { id: 'walk', key: '1|LB', text: 'Skis off', note: 'go on foot', when: (p, g) => SLIDE.has(p.sport) && slow(p, 9) && far(p, bar(g)) < 130, done: (p) => p.sport === 'walk', hold: 0 },
  { id: 'run', key: 'Shift', text: 'Run', note: '', when: (p) => p.sport === 'walk' && p.onGround && p.vel.length() > 2.5, done: (p, inp) => inp.boost, hold: 0.4 },
  { id: 'edge', key: '4|LB RB', text: 'Wingsuit', note: 'for the cliff ahead', when: (p, g) => !FLIES.has(p.sport) && slow(p, 14) && g.nearest?.edge && far(p, g.nearest) < 160, done: (p) => p.sport === 'wingsuit', hold: 0 },
  { id: 'map', key: 'M', text: 'Map', note: 'places, stamps and lines', when: (p, g, l) => l.played > 75 && slow(p, 6) && !l.goal, done: () => false, hold: 0 },
]; // the interface ends the map lesson when the map is opened

/** Somewhere to go, in this order. `at` gives the place, or nothing while it cannot be told; `end` is how near counts as there, unless `event` says so. */
const GOALS = [
  { id: 'to-village', text: 'Mürren', at: () => ({ x: 3545, z: 5478 }), end: 110 },
  { id: 'to-bar', text: 'Beer on the balcony', at: bar, event: (e, kind) => e === 'board' && kind === 'seat' },
  { id: 'to-lift', text: 'Up to Allmendhubel', at: (g) => g.transit?.stations.find((s) => s.up === 'Allmendhubel')?.pos, event: (e, kind) => e === 'board' && kind !== 'seat' },
];

export class Lessons {
  constructor(game) {
    this.game = game; const text = load('lessons'); this.known = new Set((text || '').split(' ')); this.now = null; this.t = 0; this.wait = 4.3; this.played = 0; this.held = 0; this.goal = null; this.sign = { text: '', to: null }; this.best = Infinity; this.idle = 0;
    if (text && !this.known.has('new')) for (const g of [...GOALS, { id: 'push' }, { id: 'walk' }, { id: 'run' }]) this.known.add(g.id); // someone who was here before there were pointers knows the way
    else if (!text) this.learn('new');
    for (const e of ['board', 'spawn']) game.events.on(e, (d) => { if (e === 'spawn') this.best = Infinity; for (const g of GOALS) if (g.event?.(e, d?.kind)) this.learn(g.id); });
  }
  /** True once riding on snow needs no more explaining. */
  get basics() { return this.known.has('carve') && this.known.has('jump') && this.known.has('tuck'); }
  learn(id) { if (this.known.has(id)) return; this.known.add(id); save('lessons', [...this.known].join(' ').trim()); if (this.now?.id === id) { this.now = null; this.wait = GAP; } if (this.goal?.id === id) this.goal = null; }
  /** The lesson to show now, or null. `inp` is the step's own input. */
  step(p, dt, inp) {
    this.played += dt; const { game: g } = this;
    for (const l of LESSONS) if (!this.known.has(l.id) && l.when(p, g, this) && l.done(p, inp)) { if ((this.held += dt) >= l.hold) { this.held = 0; this.learn(l.id); } } // found out without being told
    if (this.now) { if ((this.t += dt) > LONGEST) this.learn(this.now.id); return this.now; }
    if ((this.wait -= dt) > 0 || p.stun > 0) return this._point(p, dt); for (const l of LESSONS) if (!this.known.has(l.id) && l.when(p, g, this)) { this.now = l; this.t = 0; return l; }
    this.wait = 0.5; return this._point(p, dt);
  }
  /** The next place to go, as a prompt with an arrow, once there is nothing more pressing to say. */
  _point(p, dt) {
    if (!this.goal) { if (!this.known.has('carve') || this.played < 14) return null; const next = GOALS.find((q) => !this.known.has(q.id)), at = next?.at(this.game); if (!at) return null; this.goal = next; this.sign = { text: next.text, to: at }; this.best = Infinity; this.idle = 0; }
    const { goal } = this, d = far(p, this.sign.to); if (d < (goal.end || 6)) { if (goal.end) this.learn(goal.id); return null; }
    if (d < this.best - CLOSER) { this.best = d; this.idle = 0; } else if ((this.idle += dt) > PATIENCE) { this.learn(goal.id); return null; }
    return this.sign;
  }
}
