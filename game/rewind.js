// Rewind: ten snapshots a second of everything the sports keep on the player, for the last 30 seconds.
const EVERY = 0.1, KEEP = 300;
const SKIP = new Set(['vis', 'params', 'gait', 'crash', 'normal', 'upV', 'sportId', 'quat']); // presentation, rebuilt every step

export class Rewind {
  constructor() { this.slots = Array.from({ length: KEEP }, () => ({ pos: [0, 0, 0], vel: [0, 0, 0], sport: '', flow: 0, down: false, state: {} })); this.clear(); }
  clear() { this.head = 0; this.count = 0; this.wait = 0; this.last = null; }

  record(p, flow, dt) {
    const { pos, vel } = p, l = this.last;
    if (l && Math.abs(pos.x - l.x) + Math.abs(pos.y - l.y) + Math.abs(pos.z - l.z) > 12 + vel.length() * dt * 4) this.clear(); // travelled: the past is elsewhere
    this.last = l || { x: 0, y: 0, z: 0 }; this.last.x = pos.x; this.last.y = pos.y; this.last.z = pos.z;
    this.wait -= dt; if (this.wait > 1e-9) return; this.wait += EVERY;
    const s = this.slots[this.head]; this.head = (this.head + 1) % KEEP; this.count = Math.min(KEEP, this.count + 1);
    s.pos[0] = pos.x; s.pos[1] = pos.y; s.pos[2] = pos.z; s.vel[0] = vel.x; s.vel[1] = vel.y; s.vel[2] = vel.z;
    s.sport = p.sportId; s.flow = flow.value; s.down = p.stun > 0;
    for (const k in p) if (!SKIP.has(k) && typeof p[k] !== 'object') s.state[k] = p[k];
  }

  /** Step back `seconds`, not counting time spent tumbling. Returns the snapshot now in force, or null. */
  back(p, flow, seconds) {
    let n = Math.round(seconds / EVERY), i = 0; if (this.count < 2) return null;
    const at = (k) => this.slots[(this.head - 1 - k + KEEP * 2) % KEEP];
    while (i < this.count - 1 && at(i).down) i++;
    i = Math.min(this.count - 1, i + n); while (i < this.count - 1 && at(i).down) i++;
    const s = at(i); this.head = (this.head - i - 1 + KEEP * 2) % KEEP; this.count -= i + 1; this.wait = 0; this.last = null;
    if (s.sport === p.sportId) Object.assign(p, s.state);
    p.pos.fromArray(s.pos); p.vel.fromArray(s.vel); p.yaw = s.state.yaw; p.onGround = s.state.onGround; p.stun = 0; p.crash = null; p.drawY = NaN;
    flow.reset(); flow.value = Math.min(flow.value, s.flow); // undoing a jump also undoes its points
    return s;
  }
}
