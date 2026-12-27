// The two plates of the run, both in the corner of the place plate: a card with the summit's name as it starts, and what came of it at the bottom.
// `game.events.emit('run', { what: 'start', name, height, line })` and `{ what: 'finish', time, drop, best }` bring them; whatever is missing is filled in here.
import { arm, el, flag, metres, points, put } from './dom.js';

const CARD_FOR = 5, FINISH_FOR = 12, SETTLE = 1.2; // seconds; what is still held from the landing does not send the finish away

export class RunPlates {
  constructor(game) {
    this.game = game; this.on = null; this.t = this.age = this.time = this.top = this.topY = 0; this.best = null; this.still = this.going = false;
    this.name = el('b'); this.height = el('span'); this.line = el('p'); this.card = el('div', 'plate run-card paper', el('div', '', this.name, this.height), this.line); this.card.setAttribute('role', 'status');
    const cell = (label) => { const v = el('b'); return [v, el('div', 'cell', v, el('span', '', label))]; }, [took, a] = cell('Time'), [drop, b] = cell('Down'), [best, c] = cell('Best moment'), [total, d] = cell('Points'); this.total = total; this.took = took; this.tookNote = a.lastChild; this.totalNote = d.lastChild; this.drop = drop; this.moment = best;
    this.done = el('div', 'run-done', el('div', 'plate', a, b, d, c), arm('Again', () => this.again(), { key: 'R' })); this.done.setAttribute('role', 'status');
    const on = (type, fn) => game.events.on(type, fn), away = () => { if (this.age > 0.3) this._put(null); }, over = () => { if (this.age > 0.3) this.going = false; }; // the run may put the rider at its start just after it has begun
    on('run', (e) => { if (e.what === 'start') this._begin(e); else if (e.what === 'finish') this._finish(e); else if (e.what === 'abort') { this.going = false; this._put(null); } });
    on('spawn', () => { over(); away(); }); on('crash', away); on('trick', (t) => (t.flips || t.rolls || t.spin || t.grab ? this._moment(/^\d+$/.test(t.name) ? `${t.name} spin` : t.name, t.points / 300 + (t.air || 0) / 1.6) : this._moment(`${(t.air || 0).toFixed(1)} s in the air`, (t.air || 0) / 1.6)));
    on('chute', () => { const s = Math.round(this.game.player.flyTime); if (this.going && s > 5) this._moment(this.game.run?.track.flown ? `Cliff jump, ${s} s flight` : `${s} s in the wingsuit`, this.game.run?.track.flown ? Math.min(10, 5 + s / 6) : Math.min(3.2, s / 9)); });
    on('near', (n) => { const m = Math.max(1, Math.round(n.distance)); if (n.kind === 'rock') this._moment(`${m} m from the rock`, 14 / (m + 1)); else if (n.kind === 'tree') this._moment(`${m} m from a tree`, 1.2); });
  }
  /** Keep the best thing done. The weights only put unlike things in one order: a flip, 2 s of air and 9 m from the rock are about equal, a whole flight is worth more than any plain jump, and the leap off the cliff with the flight along the wall is worth more than any one trick on the way to it, short of a very large one. */
  _moment(text, worth) { if (!this.best || worth > this.best.worth) this.best = { text, worth }; }
  _put(which) { this.on = which; this.age = 0; flag(this.card, 'on', which === 'card'); flag(this.done, 'on', which === 'done'); }
  _begin(e) {
    const { player, nearest } = this.game; this.time = this.top = 0; this.best = null; this.topY = e.height ?? player.pos.y; this._put('card'); this.t = CARD_FOR; this.going = true;
    put(this.name, (e.name || nearest?.name || 'The run').split(',')[0]); put(this.height, metres(this.topY)); put(this.line, e.line || 'Down to the valley floor, by way of the cliff');
  }
  _finish(e) {
    const s = Math.round(e.time ?? this.time); this._put('done'); this.t = FINISH_FOR; this.still = this.going = false; this._moment(this.game.hud.unit(this.top), this.top / 180);
    put(this.took, `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`); { const clock = (n) => `${Math.floor(n / 60)}:${String(Math.round(n) % 60).padStart(2, '0')}`; put(this.tookNote, e.was == null ? 'Time' : e.time < e.was ? `Time, was ${clock(e.was)}` : `Time, best ${clock(e.was)}`); put(this.total, points(e.points || 0)); put(this.totalNote, !e.most ? 'Points' : e.points > e.most ? `Points, was ${points(e.most)}` : `Points, best ${points(e.most)}`); }
    put(this.drop, metres(Math.max(0, e.drop ?? this.topY - this.game.player.pos.y))); put(this.moment, (typeof e.best === 'string' && e.best) || this.best.text);
  }
  /** The run has an ending of its own, which must not be covered by the sheet of The Descent that the same landing completes. */
  get ends() { return this.going || this.on === 'done'; }
  /** R, or its button on a gamepad, while the finish is up. False when it is not, so that R means what it always does. */
  again() { if (this.on !== 'done' || !this.game.settings.get('plates')) return false; this._put(null); this.game.events.emit('run', { what: 'again' }); return true; }
  update(dt) {
    const { player, input } = this.game, { axes: a } = input; this.time += dt; this.age += dt; if (player.stun <= 0) this.top = Math.max(this.top, player.vel.length() * 3.6); if (!this.on) return;
    if (this.on === 'done' && this.age > SETTLE) { const moving = input.held.size > 0 || Math.abs(a.x) + Math.abs(a.y) + a.boost + a.brake > 0.3; if (!moving) this.still = true; else if (this.still) return this._put(null); }
    if ((this.t -= dt) <= 0 || this.game.explore?.run) this._put(null); // a timed line has its clock in the same corner
  }
}
