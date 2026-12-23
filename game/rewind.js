// Rewind: ten snapshots a second of everything the sports keep on the player, for the last 30 seconds.
// Pressed after a crash, it counts from the impact, not from the key: back to firm ground with time to choose another line.
const EVERY = 0.1, KEEP = 300, RECENT = 60, RUN_UP = 30; // in snapshots: how long a crash counts as the reason, and how far before it to go
const FLYERS = new Set(['wingsuit', 'superman']); // for the others the air is only the way to the same landing
const SKIP = new Set(['vis', 'params', 'gait', 'crash', 'normal', 'upV', 'sportId', 'quat']); // presentation, rebuilt every step

export class Rewind {
  constructor() { this.slots = Array.from({ length: KEEP }, () => ({ pos: [0, 0, 0], vel: [0, 0, 0], sport: '', flow: 0, down: false, state: {} })); this.clear(); }
  clear() { this.head = 0; this.count = 0; this.wait = 0; this.last = null; this.tries = 0; this.since = 1e3; }

  record(p, flow, dt) {
    const { pos, vel } = p, l = this.last; this.since += dt;
    if (l && Math.abs(pos.x - l.x) + Math.abs(pos.y - l.y) + Math.abs(pos.z - l.z) > 12 + vel.length() * dt * 4) this.clear(); // travelled: the past is elsewhere
    this.last = l || { x: 0, y: 0, z: 0 }; this.last.x = pos.x; this.last.y = pos.y; this.last.z = pos.z;
    this.wait -= dt; if (this.wait > 1e-9) return; this.wait += EVERY;
    const s = this.slots[this.head]; this.head = (this.head + 1) % KEEP; this.count = Math.min(KEEP, this.count + 1);
    s.pos[0] = pos.x; s.pos[1] = pos.y; s.pos[2] = pos.z; s.vel[0] = vel.x; s.vel[1] = vel.y; s.vel[2] = vel.z;
    s.sport = p.sportId; s.flow = flow.value; s.down = p.stun > 0;
    for (const k in p) if (!SKIP.has(k) && typeof p[k] !== 'object') s.state[k] = p[k];
  }

  /** Step back `seconds`, or to before the last crash. Returns the snapshot now in force, with `ago` seconds since it was taken, or null. */
  back(p, flow, seconds) {
    if (this.count < 2) return null;
    const last = this.count - 1, at = (k) => this.slots[(this.head - 1 - k + KEEP * 2) % KEEP]; let i = 0, hit = -1;
    for (let k = 0; k < RECENT && k <= last; k++) if (at(k).down) hit = k; else if (hit >= 0) break;
    if (p.stun > 0 && hit < 0) hit = 0; // knocked down since the last snapshot
    if (hit >= 0) {
      this.tries = this.since < 8 ? Math.min(4, this.tries + 1) : 0; // the same crash again: start further back each time
      i = Math.min(last, hit + RUN_UP + this.tries * 20);
      if (!FLYERS.has(at(i).sport)) { let k = i; const end = Math.min(last, i + 80); while (k < end && !at(k).state.onGround) k++; if (at(k).state.onGround) i = k < last && at(k + 1).state.onGround ? k + 1 : k; }
    } else i = Math.min(last, Math.round(seconds / EVERY));
    while (i < last && at(i).down) i++;
    const s = at(i); this.head = (this.head - i - 1 + KEEP * 2) % KEEP; this.count -= i + 1; this.wait = 0; this.last = null; this.since = 0;
    if (s.sport === p.sportId) Object.assign(p, s.state);
    p.pos.fromArray(s.pos); p.vel.fromArray(s.vel); p.yaw = s.state.yaw; p.onGround = s.state.onGround; p.stun = 0; p.crash = null; p.drawY = NaN;
    if (hit >= 0 && !FLYERS.has(s.sport)) p.vel.multiplyScalar(0.7); // a little slower than last time
    flow.reset(); flow.value = Math.min(flow.value, s.flow); // undoing a jump also undoes its points
    s.ago = (i + 1) * EVERY; return s;
  }
}
