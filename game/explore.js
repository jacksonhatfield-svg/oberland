// Reasons to explore: stamps for getting to places, timed lines raced against your own best run, The Descent, and wingsuit runs close to the rock.
import { load, save } from './settings.js';
import { shared } from './lighting.js';
import { STAMPS } from './explore/stamps.js';
import { LINES } from './explore/lines.js';
import { LineRun } from './explore/run.js';
import { Gates } from './explore/gates.js';
import { Ghost, Tape } from './explore/ghost.js';
import { Descent } from './explore/descent.js';
import { Skims } from './explore/skims.js';
import { Lessons } from './explore/lessons.js';
import { Checkpoint } from './explore/checkpoint.js';

const LOOK = 0.2, NEAR_GROUND = 60, OWN_WAY = 120, SEE_GATES = 280, AT_START = 8, LOST = 900; // seconds between looks for a stamp; metres, of which OWN_WAY is how far you must have come since being put somewhere
const MEDALS = ['gold', 'silver', 'bronze'];
const read = (key) => { try { const v = JSON.parse(load(key)); return v && typeof v === 'object' ? v : {}; } catch { return {}; } };
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
export const medalFor = (line, time) => MEDALS[line.medals.findIndex((m) => time <= m)] || null;

export class Explore {
  constructor(game, data, scene) {
    this.game = game; const { terrain } = game, height = (x, z) => terrain.height(x, z), got = read('stamps'), times = read('times');
    this.stamps = STAMPS.map((s) => ({ ...s, y: height(s.x, s.z), got: typeof got[s.id] === 'string' ? got[s.id] : null }));
    this.lines = LINES.map((l) => { const t = times[l.id], best = Number.isFinite(t?.best) && t.best > 0 ? t.best : null, end = l.gates[l.gates.length - 1]; return { ...l, y: height(l.start.x, l.start.z), drop: height(l.start.x, l.start.z) - (end[3] ?? height(end[0], end[1])), best, on: best && typeof t.on === 'string' ? t.on : null, splits: best && Array.isArray(t.splits) ? t.splits : null, medal: best ? medalFor(l, best) : null }; });
    const d = read('descent'); this.record = Number.isFinite(d.score) && d.top && Number.isFinite(d.top.x + d.top.z + d.top.yaw) ? d : null;
    this.gates = new Gates(scene, terrain, this.lines); this.ghost = new Ghost(scene); this.tape = new Tape(); this.old = new Tape(); this.raced = false;
    this.fall = new Descent(); this.skims = new Skims(); this.lessons = new Lessons(game); this.active = null; this.run = null; this.prompt = null; this.lesson = null; this.lookT = 0; this.moved = 0; this.placing = false; this.origin = { x: 0, y: 0, z: 0 }; this.height = height; this.checkpoint = new Checkpoint(game, scene, this.stamps, height);
    const on = (type, fn) => game.events.on(type, fn), stopped = (why) => { if (this.active) { game.hud.toast(why); this.stop(); } };
    on('spawn', () => { this.moved = 0; this.skims.drop(); this.fall.begin(game.player, this._total()); if (this.active && !this.placing) { const { start } = this.active, p = game.player.pos; if (Math.hypot(p.x - start.x, p.z - start.z) < 5) this._ready(this.active); else this.stop(); } });
    on('rewind', ({ seconds }) => { this.fall.back(game.player.pos.y); this.skims.back(seconds, game.player.sport === 'wingsuit' && !game.player.onGround); });
    on('sport', ({ id }) => { this.wrong = !!this.active && !(this.active.sports || [this.active.sport]).includes(id); if (id === 'wingsuit' && !game.player.onGround) this.skims.begin(game.player); else if (id !== 'wingsuit') this.skims.drop(); });
    on('board', ({ kind }) => { if (kind !== 'seat') this.fall.break(); this.skims.drop(); stopped('Line stopped'); });
    on('exit', () => this.skims.begin(game.player));
    on('crash', () => { if (game.player.sport === 'wingsuit') this._skimmed(false); });
    on('land', (l) => { if (game.player.sport === 'wingsuit') this._skimmed(l.chute && l.clean !== false); });
  }
  _total() { return this.game.world.flow?.total || 0; }
  /** The Descent as the HUD shows it, or null while there is nothing to show. */
  get descent() { return this.fall.shown ? this.fall : null; }
  /** Best wingsuit score for every edge, highest first: [{ name, score }]. */
  get edges() { return Object.values(this.skims.best).sort((a, b) => b.score - a.score); }

  /** Go to the start of a line, or of the best Descent, and ride it. */
  start(id) {
    const { game } = this, line = this.lines.find((l) => l.id === id); if (!line && !(id === 'descent' && this.record)) return; this.stop(); this.placing = true;
    const at = line ? { ...line.start, sport: line.sport } : this.record.top; game.setSport(at.sport); game.travelTo(at.x, at.z, undefined, at.yaw); this.placing = false; if (line) this._ready(line); game.play();
  }
  stop() { this.wrong = false; this.active = this.run = null; this.ghost.hide(); this.gates.show(null); }
  _ready(line) {
    this.active = line; this.wrong = false; this.run = new LineRun(line, this.height); this.splits = []; this.tape.clear(); this.origin.x = line.start.x; this.origin.y = line.y; this.origin.z = line.start.z; this.raced = line.best != null && this.game.settings.get('ghost') && this.old.fromText(load(`ghost.${line.id}`)); this.gates.show(line); this.gates.reset();
  }
  /** What the clock is up against at the last gate passed: seconds behind (or, below zero, ahead of) your best, or null. */
  _gate(what) {
    const { run, active } = this, i = run.next - 1, was = active.splits?.[i]; while (this.splits.length < run.next) this.splits.push(+run.time.toFixed(2)); this.gates.aim(run.next); this.game.events.emit('gate', { index: i, delta: was == null ? null : run.time - was, missed: what === 'miss' });
  }
  _finish() {
    const { game, active: l, run } = this, i = this.lines.indexOf(l), time = +run.time.toFixed(2), previous = l.best, better = previous == null || time < previous, { best: trick, ...ride } = game.hud.run.summary(), on = game.world.pair?.[game.player.sport] || null;
    if (better) { l.best = time; l.splits = this.splits; l.on = on; l.medal = medalFor(l, time); const all = read('times'); all[l.id] = { best: time, splits: this.splits, on }; save('times', JSON.stringify(all)); save(`ghost.${l.id}`, this.tape.toText()); }
    this.active = this.run = null; this.ghost.hide(); this.last = l; game.events.emit('line', { ...ride, id: l.id, name: l.name, time, previous, best: trick, medal: medalFor(l, time), medals: l.medals, missed: run.missed, on, next: this.lines[(i + 1) % this.lines.length].id });
  }
  _landed() {
    const { game, fall } = this, { best: trick, ...ride } = game.hud.run.summary(), score = fall.score(this._total()), previous = this.record?.score ?? null, chain = fall.chain.filter((c) => c.drop >= 15).map((c) => ({ sport: c.sport, drop: Math.round(c.drop) }));
    if (previous == null || score > previous) { const { x, z, yaw, sport } = fall.top; this.record = { score, time: +fall.time.toFixed(1), top: { x, z, yaw, sport } }; save('descent', JSON.stringify(this.record)); }
    const result = { ...ride, id: 'descent', name: 'The Descent', time: fall.time, drop: fall.drop, previous, best: trick, score, chain, next: null }; fall.break(); game.events.emit('line', result);
  }
  _skimmed(clean) {
    const r = this.skims.land(clean); if (!r) return; const { hud } = this.game;
    hud.toast(!r.score ? 'Rock score lost, only a clean landing counts' : r.best ? `${r.score} for flying close, your best from ${r.name}` : `${r.score} for flying close, your best is ${r.was}`, 3.5);
  }
  _stamps(p) {
    const low = p.y - this.height(p.x, p.z) < NEAR_GROUND; if (!low) return;
    for (const s of this.stamps) if (!s.got && Math.hypot(p.x - s.x, p.z - s.z) < s.r) { s.got = today(); save('stamps', JSON.stringify(Object.fromEntries(this.stamps.filter((q) => q.got).map((q) => [q.id, q.got])))); this.game.events.emit('stamp', { stamp: s }); return; }
  }
  /** With no line running: stand up the gates of one whose start is close by, and offer to begin at its post. */
  _browse(p, inp) {
    if (this.game.run?.on) { this.gates.show(null); this.prompt = null; this.last = null; return; } // the run is marked in blue as well: no gates of another line beside it
    let near = null, least = SEE_GATES; for (const l of this.lines) { const d = Math.hypot(p.pos.x - l.start.x, p.pos.z - l.start.z); if (d < least) { least = d; near = l; } }
    if (near) this.last = null; else if (this.last) { const e = this.last.gates[this.last.gates.length - 1]; if (Math.hypot(p.pos.x - e[0], p.pos.z - e[1]) < SEE_GATES) near = this.last; else this.last = null; }
    this.gates.show(near); const offer = near && least < AT_START && p.onGround && p.stun <= 0 && p.vel.lengthSq() < 36; if (!offer) { this.prompt = null; return; }
    if (this.prompt?.id !== near.id) this.prompt = { id: near.id, key: 'E', text: near.name, note: 'timed line' }; if (inp?.pressed.has('action')) { this.prompt = null; this.start(near.id); }
  }

  /** After every fixed physics step. */
  step(p, dt, inp) {
    this.moved += p.vel.length() * dt; if ((this.lookT -= dt) <= 0) { this.lookT = LOOK; if (this.moved > OWN_WAY && !(p.sport === 'supersonic' && p.vel.lengthSq() > 900)) this._stamps(p.pos); }
    this.checkpoint.step(p, dt);
    const { riding } = this.game.world; if (riding) { this.prompt = this.lesson = null; if (riding.kind !== 'seat') this.fall.break(); return; } // a beer on the way down is allowed
    this.skims.step(p, dt); const { run } = this; this.lesson = null;
    if (run && this.wrong) { this.game.hud.toast('Line stopped, you changed sport'); return this.stop(); } // judged here, since travelling changes the sport too
    if (run) {
      this.prompt = null; this.fall.break(); const what = run.step(p.pos, dt, p.onGround); if (what === 'start') this.tape.clear(); if (run.going) this.tape.record(p, this.origin, run.time);
      if (what === 'gate' || what === 'miss' || what === 'finish') this._gate(what); if (what === 'finish') return this._finish();
      const g = this.active.gates[run.next]; if (Math.hypot(p.pos.x - g[0], p.pos.z - g[1]) > LOST) { this.game.hud.toast('Line stopped, the next gate is far behind'); this.stop(); } return;
    }
    if (this.fall.step(p, dt, this._total())) return this._landed();
    this._browse(p, inp); this.prompt ||= this.checkpoint.prompt; if (inp && !this.game.scripted) this.lesson = this.lessons.step(p, dt, inp);
  }
  /** Once per drawn frame. */
  update(dt, view, camera) {
    this.checkpoint.update(dt, camera); this.gates.sway(shared.uTime.value); const { run } = this;
    if (run && this.raced) this.ghost.show(this.old, run.going ? run.time : 0, this.origin, this.game.view.pos); else this.ghost.hide();
  }
}
