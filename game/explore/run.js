// One attempt at a timed line: which gate comes next, whether it was passed, and the clock. No drawing and no three.js, so the scripted rider in tools/lines.mjs is judged by the same code.
export const PENALTY = 3; // seconds for passing beside a gate
const AIR = { half: 26, tall: 24, reach: 260 }, GROUND = { half: 7, tall: 60, reach: 130 }, POGO = { half: 10, tall: 90, reach: 130 }, FIELD = { half: 45, tall: 4, reach: 45 };

/** Room inside a gate: `half` to each side, `tall` above and below its middle, and `reach`, beyond which someone is not near it at all. A gate with a height of its own hangs in the air, and a line with a `field` ends by touching down on it. */
export const room = (line, gate) => (gate[3] != null ? AIR : line.sport === 'pogo' ? POGO : line.field && gate === line.gates[line.gates.length - 1] ? FIELD : GROUND);

export class LineRun {
  /** `height(x, z)` gives the ground, for gates that stand on it. */
  constructor(line, height) { this.line = line; this.y = line.gates.map((g) => g[3] ?? height(g[0], g[1])); this.reset(); }
  reset() { this.time = 0; this.next = 0; this.missed = 0; this.going = false; this.done = false; this.was = this.after = -1; }
  /** Distance still to go to the plane of gate `i`; negative before it. */
  _along(p, i) { const g = this.line.gates[i]; return (p.x - g[0]) * Math.sin(g[2]) + (p.z - g[1]) * Math.cos(g[2]); }
  _aside(p, g) { return Math.abs((p.x - g[0]) * Math.cos(g[2]) - (p.z - g[1]) * Math.sin(g[2])); }
  /** Advance by one step with the player at `p`, `grounded` or not. Returns null, 'start', 'gate', 'miss' or 'finish'; `next` has then moved on. */
  step(p, dt, grounded) {
    if (this.done) return null; const { start, gates } = this.line;
    if (!this.going) { if (Math.hypot(p.x - start.x, p.z - start.z) < 2) return null; this.going = true; this.was = this._along(p, 0); return 'start'; } // the clock starts when you do
    this.time += dt; const i = this.next, g = gates[i], r = room(this.line, g);
    if (r === FIELD) { if (!grounded || Math.hypot(p.x - g[0], p.z - g[1]) > r.half) return null; this.next++; this.done = true; return 'finish'; }
    if (i + 1 < gates.length && room(this.line, gates[i + 1]) !== FIELD) { // gone wide of one gate and through the next: the first is missed
      const b = gates[i + 1], q = room(this.line, b), far = this._along(p, i + 1), last = this.after; this.after = far;
      if (last < 0 && far >= 0 && this._aside(p, b) <= q.half + 0.6 && Math.abs(p.y - this.y[i + 1]) < q.tall) { this.missed += 1; this.time += PENALTY; this.next += 2; this.after = -1; if (this.next === gates.length) { this.done = true; return 'finish'; } this.was = Math.min(-0.01, this._along(p, this.next)); return 'miss'; }
    }
    const now = this._along(p, i), was = this.was; this.was = now; if (was >= 0 || now < 0) return null;
    const side = this._aside(p, g), up = p.y - this.y[i]; if (side > r.reach) return null;
    const hit = side <= r.half + 0.6 && up < r.tall && up > (g[3] != null ? -r.tall : -8); if (!hit) { this.missed++; this.time += PENALTY; }
    this.next++; this.after = -1; if (this.next === gates.length) { this.done = true; return 'finish'; }
    this.was = Math.min(-0.01, this._along(p, this.next)); return hit ? 'gate' : 'miss';
  }
}
