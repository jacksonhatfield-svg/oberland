// The Descent: from high up to the valley floor in one unbroken chain of sports. It begins by itself whenever you set off high enough.
// Lifts, trains, free flight, being put somewhere else and starting again all break it. A rewind does not, and neither does a fall.
export const HIGH = 1900, FLOOR = 925, SHOW_AFTER = 250; // metres above the sea, and metres down before anything is shown
const CLIMB = 45, POWERED = new Set(['superman', 'supersonic']);

export class Descent {
  constructor() { this.top = null; }
  /** Begin again from here if it is high enough, else wait. */
  begin(p, total) { this.top = null; if (p.sport && !POWERED.has(p.sport) && p.onGround && p.pos.y >= HIGH) { this.top = { x: p.pos.x, z: p.pos.z, y: p.pos.y, yaw: p.yaw, sport: p.sport }; this.low = p.pos.y; this.time = 0; this.total = total; this.chain = [{ sport: p.sport, drop: 0 }]; } }
  break() { this.top = null; }
  get drop() { return this.top ? this.top.y - this.low : 0; }
  get shown() { return this.top !== null && this.drop >= SHOW_AFTER; }
  /** Share of the way from the top to the floor. */
  get progress() { return this.top ? Math.min(1, this.drop / (this.top.y - FLOOR)) : 0; }
  get sports() { return new Set(this.chain.map((c) => c.sport)).size; }
  /** After a rewind: the metres taken back are ridden again. */
  back(y) { if (!this.top || y <= this.low) return; const leg = this.chain[this.chain.length - 1]; leg.drop = Math.max(0, leg.drop - (y - this.low)); this.low = Math.min(y, this.top.y); }
  /** `total` is all the Flow points kept so far. Returns true on the step that reaches the floor. */
  step(p, dt, total) {
    const y = p.pos.y; if (!this.top) { this.begin(p, total); return false; }
    if (POWERED.has(p.sport)) { this.break(); return false; } if (this.drop < 5 && p.vel.lengthSq() < 4) return false; // standing at the top costs nothing
    this.time += dt; if (y > this.low + CLIMB + (p.onGround ? 0 : 60)) { this.break(); return false; } // climbed: this is no longer one descent
    let leg = this.chain[this.chain.length - 1]; if (leg.sport !== p.sport) { if (leg.drop < 15) { this.chain.pop(); leg = this.chain[this.chain.length - 1]; } if (leg?.sport !== p.sport) this.chain.push((leg = { sport: p.sport, drop: 0 })); }
    if (y < this.low) { leg.drop += this.low - y; this.low = y; } return p.onGround && y < FLOOR && this.drop > HIGH - FLOOR - 60;
  }
  /** Height counts once for every different sport that shared in it, and the points earned on the way are added. */
  score(total) { return Math.round(this.drop * this.sports + Math.max(0, total - this.total)); }
}
