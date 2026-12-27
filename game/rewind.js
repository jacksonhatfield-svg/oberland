// Rewind: ten snapshots a second of everything the sports keep on the player, for the last 30 seconds.
// Pressed after a crash, it counts from the impact, not from the key: back to firm ground with time to choose another line.
// Every place it might go back to is ridden ahead first, hands off and unseen, so nobody is put back in front of the next tree.
import { Flow } from './flow.js';
import { sportById } from './sports/index.js';

const EVERY = 0.1, KEEP = 300, RECENT = 60, RUN_UP = 30; // in snapshots: how long a crash counts as the reason, and how far before it to go
const FREE = 2.2, STEP = 1 / 120; // seconds a rider who does nothing should have before the next fall, and the length of a physics step
const FLYERS = new Set(['wingsuit', 'superman', 'supersonic']); // for the others the air is only the way to the same landing
const SKIP = new Set(['vis', 'params', 'gait', 'crash', 'normal', 'upV', 'sportId', 'quat']); // presentation, rebuilt every step
const MUTE = { emit() {}, on() {} }, NONE = new Set(), IDLE = { moveX: 0, moveY: 0, jump: false, boost: false, sink: false, brake: false, action: false, suit: false, boostAmount: 0, brakeAmount: 0, pressed: NONE, released: NONE };
const TURNS = [0.4, -0.4, 0.9, -0.9, 1.5, -1.5]; // where nothing in the past is clear: the same place, facing another way and slower

/** How long the rider `s` describes stays up without any input, at most FREE seconds. A copy rides, in a world where nothing it does is heard. */
function clear(p, world, s, slow, turn) {
  const q = {}, w = Object.create(world); for (const k in p) { const v = p[k]; q[k] = v && typeof v === 'object' ? (v.clone ? v.clone() : { ...v }) : v; }
  w.events = MUTE; w.flow = new Flow(MUTE); w.groundNormal = world.groundNormal.clone(); restore(q, s, slow, turn); const sport = sportById(q.sportId); if (s.sport !== q.sportId) sport.enter(q, w); w.camYaw = q.yaw; w.camPitch = 0;
  let t = 0; while (t < FREE && q.stun <= 0) { sport.update(q, IDLE, STEP, w); t += STEP; } return t;
}
function restore(p, s, slow, turn) {
  if (s.sport === p.sportId) Object.assign(p, s.state);
  p.pos.fromArray(s.pos); p.vel.fromArray(s.vel).multiplyScalar(slow); p.yaw = s.state.yaw + turn; p.onGround = s.state.onGround; p.stun = 0; p.crash = null; p.drawY = NaN;
  if (turn) { const { x, z } = p.vel, c = Math.cos(turn), n = Math.sin(turn); p.vel.x = x * c + z * n; p.vel.z = z * c - x * n; }
}

export class Rewind {
  constructor(world) { this.world = world; this.slots = Array.from({ length: KEEP }, () => ({ pos: [0, 0, 0], vel: [0, 0, 0], sport: '', flow: 0, total: 0, down: false, state: {} })); this.clear(); }
  clear() { this.head = 0; this.count = 0; this.wait = 0; this.last = null; this.tries = 0; this.since = 1e3; }

  record(p, flow, dt) {
    const { pos, vel } = p, l = this.last; this.since += dt;
    if (l && Math.abs(pos.x - l.x) + Math.abs(pos.y - l.y) + Math.abs(pos.z - l.z) > 12 + vel.length() * dt * 4) this.clear(); // travelled: the past is elsewhere
    this.last = l || { x: 0, y: 0, z: 0 }; this.last.x = pos.x; this.last.y = pos.y; this.last.z = pos.z;
    this.wait -= dt; if (this.wait > 1e-9) return; this.wait += EVERY;
    const s = this.slots[this.head]; this.head = (this.head + 1) % KEEP; this.count = Math.min(KEEP, this.count + 1);
    s.pos[0] = pos.x; s.pos[1] = pos.y; s.pos[2] = pos.z; s.vel[0] = vel.x; s.vel[1] = vel.y; s.vel[2] = vel.z;
    s.sport = p.sportId; s.flow = flow.value; s.total = flow.total; s.down = p.stun > 0;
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
    } else i = Math.min(last, Math.round(seconds / EVERY));
    const slow = (s) => (hit >= 0 && !FLYERS.has(s.sport) ? 0.7 : 1); let best = null, speed = 1, turn = 0, most = -1; // a little slower than last time
    for (let k = i; ; k += 5) {
      let j = Math.min(k, last); if (hit >= 0 && !FLYERS.has(at(j).sport)) { let g = j; const end = Math.min(last, j + 80); while (g < end && !at(g).state.onGround) g++; if (at(g).state.onGround) j = g < last && at(g + 1).state.onGround ? g + 1 : g; }
      while (j < last && at(j).down) j++;
      const t = this.world ? clear(p, this.world, at(j), slow(at(j)), 0) : FREE; if (t > most + 0.05) { most = t; best = j; } if (t >= FREE || j >= last || k >= i + 100) break;
    }
    i = best; const s = at(i); speed = slow(s);
    if (most < FREE) for (const a of TURNS) { const v = speed * (FLYERS.has(s.sport) ? 1 : 0.6), t = clear(p, this.world, s, v, a); if (t > most) { most = t; turn = a; if (t >= FREE) break; } }
    if (turn && !FLYERS.has(s.sport)) speed *= 0.6;
    this.head = (this.head - i - 1 + KEEP * 2) % KEEP; this.count -= i + 1; this.wait = 0; this.last = null; this.since = 0; restore(p, s, speed, turn);
    flow.reset(); flow.value = Math.min(flow.value, s.flow); flow.total = Math.min(flow.total, s.total); // undoing a jump also undoes its points
    s.ago = (i + 1) * EVERY; return s;
  }
}
