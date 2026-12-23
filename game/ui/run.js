// Remembers the ride since the last start: where it went, how far, how fast, and what was done on the way.
const GAP = 0.25, MIN_STEP = 3, MOST = 3000;

export class Run {
  constructor(game) {
    this.game = game; this.last = null; this._begin();
    game.events.on('spawn', () => { if (this.distance > 60) this.last = this.summary(); this._begin(); });
    game.events.on('alight', ({ kind }) => { if (kind !== 'seat') this._begin(); }); // a lift is not part of the ride
    game.events.on('rewind', ({ seconds }) => this._undo(seconds));
    game.events.on('trick', (t) => { if ((t.points || 0) > (this.best?.points || 0)) this.best = { name: t.name, points: t.points || 0 }; });
  }
  _begin() { this.at = []; this.time = 0; this.wait = 0; this.distance = 0; this.top = 0; this.air = 0; this.link = 1; this.best = null; this.low = Infinity; }
  update(dt) {
    const { player: p, world } = this.game, v = p.vel.length() * 3.6; this.time += dt; if (!p.onGround) this.air += dt; if (p.stun <= 0) this.top = Math.max(this.top, v); this.link = Math.max(this.link, world.flow?.multiplier || 1);
    if ((this.wait -= dt) > 0) return; this.wait = GAP; const at = this.at, l = at[at.length - 1], d = l ? Math.hypot(p.pos.x - l.x, p.pos.y - l.y, p.pos.z - l.z) : 0; if (l && d < MIN_STEP) return;
    if (d > 300) return this._begin(); // put somewhere else without a start of its own
    this.distance += d; this.low = Math.min(this.low, p.pos.y); at.push({ x: p.pos.x, y: p.pos.y, z: p.pos.z, t: this.time, d: this.distance, v });
    if (at.length > MOST) this.at = at.filter((_, i) => !(i & 1) || i === at.length - 1);
  }
  _undo(seconds) { this.time = Math.max(0, this.time - seconds); while (this.at.length > 1 && this.at[this.at.length - 1].t > this.time) this.at.pop(); this.distance = this.at[this.at.length - 1]?.d || 0; }
  /** The line as [x, z, …] with the rider's own position on the end. */
  get line() { const out = this.at.flatMap((q) => [q.x, q.z]), p = this.game.player?.pos; if (p && out.length) out.push(p.x, p.z); return out; }
  summary() { const a = this.at[0], y = this.game.player.pos.y; return { line: this.at.flatMap((q) => [q.x, q.z]), profile: this.at.map((q) => [q.d, q.y, q.v]), distance: this.distance, drop: a ? Math.max(0, a.y - Math.min(y, this.low)) : 0, top: this.top, air: this.air, link: this.link, best: this.best?.name || null, time: this.time }; }
}
