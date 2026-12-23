// The first few minutes: five things worth knowing, each offered once, at a moment when it can be tried straight away. Doing it, waiting or ignoring it all end it.
import { load, save } from '../settings.js';

const LONGEST = 7, GAP = 9;
const SLIDE = new Set(['ski', 'board']);
const LESSONS = [
  { id: 'carve', key: 'A', key2: 'D', text: 'Carve', note: 'keeps your speed', when: (p) => SLIDE.has(p.sport) && p.onGround && p.vel.length() > 7, done: (p, inp) => Math.abs(inp.moveX) > 0.5, hold: 0.7 },
  { id: 'jump', key: 'Space', text: 'Hold, then let go', note: 'to jump', when: (p) => SLIDE.has(p.sport) && p.onGround && p.vel.length() > 11, done: (p, inp) => inp.released.has('jump'), hold: 0 },
  { id: 'tuck', key: 'Shift', text: 'Tuck', note: 'spends Flow on speed', when: (p, w) => SLIDE.has(p.sport) && p.onGround && w.flow.value > 30, done: (p, inp) => inp.boost, hold: 0.4 },
  { id: 'edge', key: '4', text: 'Wingsuit', note: 'for the cliff ahead', when: (p, w, g) => p.sport !== 'wingsuit' && p.onGround && p.vel.length() < 14 && g.nearest?.edge && Math.hypot(g.nearest.x - p.pos.x, g.nearest.z - p.pos.z) < 160, done: (p) => p.sport === 'wingsuit', hold: 0 },
  { id: 'map', key: 'M', text: 'Map', note: 'places, stamps and lines', when: (p, w, g, played) => played > 75 && p.onGround && p.vel.length() < 6, done: () => false, hold: 0 },
]; // the interface ends the map lesson when the map is opened

export class Lessons {
  constructor(game) { this.game = game; this.known = new Set((load('lessons') || '').split(' ')); this.now = null; this.t = 0; this.wait = 2.5; this.played = 0; this.held = 0; }
  /** True once riding on snow needs no more explaining. */
  get basics() { return this.known.has('carve') && this.known.has('jump') && this.known.has('tuck'); }
  learn(id) { if (this.known.has(id)) return; this.known.add(id); save('lessons', [...this.known].join(' ').trim()); if (this.now?.id === id) { this.now = null; this.wait = GAP; } }
  /** The lesson to show now, or null. `inp` is the step's own input. */
  step(p, dt, inp) {
    this.played += dt; const { game: g } = this, w = g.world;
    for (const l of LESSONS) if (!this.known.has(l.id) && l.when(p, w, g, this.played) && l.done(p, inp)) { if ((this.held += dt) >= l.hold) { this.held = 0; this.learn(l.id); } } // found out without being told
    if (this.now) { if ((this.t += dt) > LONGEST) this.learn(this.now.id); return this.now; }
    if ((this.wait -= dt) > 0 || p.stun > 0) return null; for (const l of LESSONS) if (!this.known.has(l.id) && l.when(p, w, g, this.played)) { this.now = l; this.t = 0; return l; }
    this.wait = 0.5; return null;
  }
}
