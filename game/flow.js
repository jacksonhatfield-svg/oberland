// Flow and combos. Flow (0-100) is the energy you earn by riding well and spend on boost. The chain is everything
// done since you last came to rest, and it only sets the multiplier: what a move brings is yours the moment it is shown, and nothing takes it away again.
const BOOST_MIN = 25, SOME = 5, IDLE = 4, CHAIN_MAX = 24, POWERED = new Set(['superman', 'supersonic']); // POWERED: free flight, which earns nothing

export class Flow {
  constructor(events) { this.events = events; this.again = 100; this.value = 0; this.total = 0; this.boosting = this.dry = false; this.chain = []; this.sports = new Set(); this.names = new Set(); this.sport = null; this.settle = 0; this.reset(); }
  reset() { this.chain.length = 0; this.sports.clear(); this.names.clear(); this.multiplier = 1; this.points = 0; this.links = 0; this.idle = 0; this.why = ''; }

  fill(n) { this.value = Math.max(0, Math.min(100, this.value + n)); }

  /** Add a scored move. Consecutive moves of the same kind with `merge` grow one entry (skimming, carving). */
  add(kind, label, points, fill = 0, merge = false) {
    this.fill(fill); this.idle = 0; if (!this.names.has(label)) { this.names.add(label); this._multiply(); }
    const got = points * this.multiplier, last = this.chain[this.chain.length - 1];
    this.points += got; this.total += got; if (merge && last && last.kind === kind) { last.points += got; last.label = label; }
    else { if (this.chain.length >= CHAIN_MAX) this.chain.shift(); this.chain.push({ kind, label, points: got }); }
    return got;
  }

  /** How often a trick of this name is in the chain already: the same one over and over is worth less each time. */
  times(label) { let n = 0; for (const m of this.chain) if (m.label === label) n++; return n; }

  /** A close pass: worth more the closer it was. */
  near(kind, distance) { this.add('near', kind === 'rock' ? 'Skim' : 'Near miss', Math.round(40 / (0.5 + distance)) + 20, 4, true); this.events.emit('near', { kind, distance }); }

  /**
   * Which sport is being ridden. Changing it without stopping raises the multiplier, once for each new sport in the chain.
   * It counts after a moment, so flicking through the list on a gamepad links only the sport you settle on.
   */
  ride(sport, alive, dt) {
    if (sport === this.sport) { this.settle = 0; return; }
    if ((this.settle += dt) < 0.5) return;
    const from = this.sport; this.sport = sport; this.settle = 0;
    if (!from || sport === 'walk' || from === 'walk') return;
    if (!alive || POWERED.has(from) || POWERED.has(sport)) { this.bank(); return; } // free flight is for sightseeing
    this.sports.add(from); if (this.sports.has(sport)) return;
    this.sports.add(sport); this.links++; this.add('link', `${from} to ${sport}`, 150, 12);
    this.events.emit('link', { from, to: sport });
  }
  _multiply() { const v = this.names.size - this.links, was = this.multiplier; this.multiplier = Math.min(9, 1 + this.links + (v >= 3 ? 1 : 0) + (v >= 6 ? 1 : 0)); if (this.multiplier > was) this.why = v === 3 || v === 6 ? `${v} different moves` : 'a new sport'; }

  /** Boost: needs a fresh press with Flow above 25, or one still held as it comes back to `again`, a full meter. On the run (`again` 0), where Shift must never be dead without a reason, a fresh press takes whatever Flow there is, and a key still held waits for 25. It then runs while held until the meter is empty. */
  boost(held, cost, dt) {
    const fresh = held && !this._held; this._held = held;
    const on = held && (this.boosting ? this.value > 0 : fresh ? this.value > (this.again ? BOOST_MIN : SOME) : this.value >= Math.max(this.again, BOOST_MIN));
    this.dry = held && !on;
    if (on) this.fill(-cost * dt);
    if (on !== this.boosting) { this.boosting = on; this.events.emit('boost', { on }); }
    return on;
  }
  spend(n) { if (this.value < BOOST_MIN) return false; this.fill(-n); return true; }

  crash() { this.value *= 0.5; if (this.boosting) { this.boosting = false; this.events.emit('boost', { on: false }); } this.reset(); }

  /** The chain is over, and with it the multiplier. Its points have been counted already. */
  bank() {
    const points = Math.round(this.points); if (points >= 100) this.events.emit('bank', { points, multiplier: this.multiplier, links: this.links, moves: this.chain.length });
    this.reset();
  }
  /** `busy`: in the air or otherwise mid-move, when the chain cannot run out. */
  update(dt, busy) { if (busy || (!this.chain.length && !this.links)) this.idle = 0; else if ((this.idle += dt) > IDLE) this.bank(); }
}
