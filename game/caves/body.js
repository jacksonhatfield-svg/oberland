// The caver: a body of real size that has to fit the passage. Posture, which way the shoulders lie, and how full the lungs
// are decide whether it passes; pushing against rock that holds the chest jams it tighter, and letting go frees it.
// No page, no graphics: tools/caves.mjs steps this in plain Node, and the same numbers drive the picture and the sound.

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, smooth = (t) => t * t * (3 - 2 * t);
const wrap = (a) => a - TAU * Math.round(a / TAU), ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export const POSTURES = ['flat', 'crawl', 'stoop', 'stand'];
const SHOULDERS = 0.46, SQUARE = 0.48, HELMET = 0.19; // a helmet turned on its side is narrower than the chest, so the chest always decides
/** Chest depth in metres, from breathed right out to full. */
export const chest = (lungs) => 0.2 + 0.06 * lungs;
// H: headroom needed. eye: height of the eye. zone: where the chest and hips lie along the body, from the eye, in metres ahead.
// turn: the width in which the body can face the other way. look: how far the head turns from the body. work: how hard moving is.
const P = {
  stand: { H: 1.72, eye: 1.6, speed: 1.3, zone: [-0.12, 0.12], stroke: 0.72, turn: 0, look: 9, work: 0.15 },
  stoop: { H: 1.12, eye: 1.0, speed: 0.9, zone: [-0.38, 0.06], stroke: 0.62, turn: 0.6, look: 2.3, work: 0.3 },
  crawl: { H: 0.62, eye: 0.45, speed: 0.55, zone: [-0.75, -0.15], stroke: 0.44, turn: 1.0, look: 1.6, work: 0.55 },
  flat: { H: 0, eye: 0.15, speed: 0.34, zone: [-0.68, -0.2], stroke: 0.36, turn: 1.5, look: 1.25, work: 0.8 },
};
const SLACK = 0.02, SNUG = 0.012; // clearance at which the body slides freely: round the limbs, and round a chest that gives
const TIDAL = [0.38, 0.85], OUT = 1.3, IN = 2.4; // resting breath, and how fast the lungs empty and fill

export class Caver {
  constructor(cave) {
    this.cave = cave; this.events = []; this.q = {}; this.g = {}; this.g2 = {}; this.fitOut = {}; this.fitAhead = {};
    this.place(cave.main, cave.site.start?.s ?? 2, 1);
  }
  /** Put the caver in a passage at distance `s`, facing along it (+1) or back (-1). */
  place(passage, s, face = 1) {
    this.passage = passage; this.s = s; this.u = 0; this.face = face; this.vel = 0;
    const q = passage.at(s, this.q); this.axis = Math.atan2(q.T[0] * face, q.T[2] * face); this.yaw = this.axis; this.pitch = 0; this.roll = 0;
    this.posture = 'stand'; this.side = false; if (this.fit(s, 'stand', false, 0.6).c < 0) this.posture = this.fit(s, 'stoop', false, 0.6).c < 0 ? 'crawl' : 'stoop';
    this.eyeH = P[this.posture].eye;
    this.lungs = 0.6; this.flow = 0; this.breath = 'tidal'; this.phase = 0.5; this.hold = 0; this.debt = 0; this.gaspT = 0; this.restricted = false;
    this.jam = 0; this.wedged = false; this.panic = 0; this.effort = 0; this.stroke = 0; this.hand = 1; this.lastWay = 0; this.sinceTurn = 9;
    this.strain = 0; this.c = 1; this.tight = 0; this.block = null; this.blockT = 0; this.bumpT = 0; this.out = false; this.t = 0;
    return this;
  }

  /**
   * How the body fits at `s`: `c` is the least clearance in metres (below zero it does not fit), `cap` how full the lungs can get
   * before the rock stops the chest, `by` which way it is held ('w' walls, 'h' roof and floor).
   */
  fit(s, posture, side, lungs, face = this.face, out = this.fitOut) {
    const p = P[posture], d = chest(lungs), g = this.passage.gauge(s + face * p.zone[0], s + face * p.zone[1], this.g), head = this.passage.gauge(s - 0.1, s + 0.12, this.g2);
    let W = SQUARE, H = p.H, cap = 9, by = '';
    if (posture === 'flat') { if (side) { W = d; H = SHOULDERS; cap = (g.w - 0.2) / 0.06; by = 'w'; } else { H = d; cap = (g.h - 0.2) / 0.06; by = 'h'; } }
    else if (side && posture !== 'crawl') { W = d + 0.02; cap = (g.w - 0.22) / 0.06; by = 'w'; }
    const cw = g.w - W, ch = g.h - H, upright = posture !== 'flat';
    out.c = Math.min(cw, ch, head.w - HELMET, head.h - (upright ? p.H : HELMET)); out.cap = cap; out.by = by || (cw < ch ? 'w' : 'h'); out.chest = !!by && out.c === (by === 'w' ? cw : ch);
    out.w = g.w; out.h = g.h; out.W = W;
    return out;
  }
  _say(name, d = {}) { this.events.push([name, d]); }

  _lower() {
    const i = POSTURES.indexOf(this.posture); if (i === 0) return;
    let next = POSTURES[i - 1], side = this.side && next !== 'crawl';
    if (this.fit(this.s, next, side, this.lungs).c < 0 && next === 'crawl' && this.side) { next = 'flat'; side = true; } // from standing sideways in a rift straight down onto the side
    if (this.fit(this.s, next, side, Math.min(this.lungs, 0.4)).c < 0) return this._refuse('room');
    this.posture = next; this.side = side; this._say('shift', { posture: next });
  }
  _raise() {
    const i = POSTURES.indexOf(this.posture); if (i === POSTURES.length - 1) return;
    let next = POSTURES[i + 1], side = this.side && next !== 'crawl';
    if (this.fit(this.s, next, side, this.lungs).c < 0 && next === 'crawl' && this.side && this.fit(this.s, 'stoop', true, this.lungs).c >= 0) { next = 'stoop'; side = true; }
    if (this.fit(this.s, next, side, this.lungs).c < 0) return this._refuse('roof', true);
    this.posture = next; this.side = side; this._say('shift', { posture: next });
  }
  _turn() {
    let posture = this.posture; const side = !this.side;
    if (posture === 'crawl') posture = 'flat';
    if (posture === 'flat') { const g = this.passage.gauge(this.s + this.face * P.flat.zone[0], this.s + this.face * P.flat.zone[1], this.g); if (Math.min(g.w, g.h) < 0.4) return this._refuse('roll'); } // rolling over needs the diagonal
    if (this.fit(this.s, posture, side, Math.min(this.lungs, 0.4)).c < 0) return this._refuse(side ? 'room' : 'narrow');
    this.posture = posture; this.side = side; this._say('shift', { posture, side });
  }
  /** Something the body tried did not fit. `knock`: the helmet met the roof. */
  _refuse(why, knock) { if (this.bumpT <= 0) { this._say(knock ? 'knock' : 'bump', { force: 0.5, pan: 0 }); this.bumpT = 0.5; } this.block = why; this.blockT = Math.max(this.blockT, 2.5); }

  /** Mouse or stick, in radians, once per rendered frame. */
  look(dx, dy) { this.yaw -= dx; this.pitch = clamp(this.pitch - dy, this.posture === 'flat' ? -0.8 : -1.35, this.posture === 'flat' ? 1.0 : 1.35); }

  /** One fixed step. `inp` is the game's input step: moveX, moveY, boost (breathe out), pressed (sink, jump, brake). */
  step(inp, dt) {
    const pass = this.passage; this.t += dt; this.bumpT -= dt; this.sinceTurn += dt;
    if (inp.pressed?.has('sink')) this._lower();
    if (inp.pressed?.has('jump')) this._raise();
    if (inp.pressed?.has('brake')) this._turn();
    const p = P[this.posture], mx = inp.moveX || 0, my = inp.moveY || 0, pushing = Math.abs(my) > 0.3 || Math.abs(mx) > 0.3;

    // --- breath. The rock caps how far the chest can rise, so a tight place makes every breath shallow.
    const here = this.fit(this.s, this.posture, this.side, 0), cap = clamp(here.cap, 0, 1), was = this.lungs, heart = this.heart, want = inp.boost || inp.boostAmount > 0.3;
    const holdMax = lerp(4.8, 2.4, this.panic) * (1 - 0.4 * this.debt);
    if (this.breath === 'tidal') {
      if (want && this.debt < 0.7) { this.breath = 'out'; this.hold = 0; }
      else {
        this.phase = (this.phase + dt / lerp(4.4, 1.5, heart)) % 1; this.debt = Math.max(0, this.debt - dt * 0.22);
        const hi = Math.min(TIDAL[1] + 0.1 * this.effort, cap), lo = Math.min(TIDAL[0], hi), f = this.phase < 0.42 ? smooth(this.phase / 0.42) : 1 - smooth((this.phase - 0.42) / 0.58), aim = lerp(lo, hi, f);
        this.lungs += clamp(aim - this.lungs, -OUT * dt, 1.6 * dt);
      }
    }
    if (this.breath === 'out') {
      this.lungs = Math.max(0, this.lungs - OUT * dt); if (this.lungs < 0.03) this.hold += dt; this.debt = Math.min(1, this.debt + dt / 9);
      if (this.hold > holdMax) { this.breath = 'gasp'; this.gaspT = 1.25; this._say('gasp'); }
      else if (!want) { this.breath = 'tidal'; this.phase = 0; }
    } else if (this.breath === 'gasp') {
      this.lungs = Math.min(0.95, this.lungs + IN * dt); if ((this.gaspT -= dt) <= 0) { this.breath = 'tidal'; this.phase = 0.42; }
    }
    this.restricted = cap < TIDAL[1] - 0.05; this.lungs = Math.min(this.lungs, Math.max(cap, 0));
    this.flow = clamp((this.lungs - was) / dt / 0.9, -1, 1); this.holding = this.breath === 'out' && this.lungs < 0.03;

    // --- which way the body lies. In the open it turns with the eyes; in a tube it lies along the thread and only the head turns.
    const q = pass.at(this.s, this.q), tYaw = Math.atan2(q.T[0], q.T[2]), free = this.posture === 'stand' || (here.w >= p.turn && !this.side);
    if (free) { const rel = Math.cos(wrap(this.yaw - tYaw)); if (rel < -0.25) this.face = -1; else if (rel > 0.25) this.face = 1; }
    const axis = tYaw + (this.face < 0 ? Math.PI : 0);
    let ds, du;
    if (free) {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), wx = fx * my - fz * mx, wz = fz * my + fx * mx, tl = Math.hypot(q.T[0], q.T[2]) || 1;
      ds = (wx * q.T[0] + wz * q.T[2]) / tl; du = wx * q.R[0] + wz * q.R[2];
    } else {
      ds = this.face * my; du = this.face * mx * 0.4;
      this.yaw += wrap(axis - this.axis); // carried round the bends with the body
      const off = wrap(this.yaw - axis), over = Math.abs(off) - p.look; if (over > 0) this.yaw -= Math.sign(off) * Math.min(over, 3 * dt + over * ease(8, dt));
    }
    this.axis = axis;

    // --- moving. The body goes where it fits with the breath it has; anything else stops it, and says why.
    const way = Math.sign(ds), mag = Math.min(1, Math.hypot(ds, du)); let k = 1, held = false;
    if (way) {
      const ahead = this.fit(this.s + way * 0.04, this.posture, this.side, this.lungs, this.face, this.fitAhead);
      k = clamp(ahead.c / (ahead.chest ? SNUG : SLACK), 0, 1);
      if (ahead.c < 0) {
        // would it go with the lungs empty? then it is the chest that holds; otherwise the body is the wrong shape for what comes next
        if (this.fit(this.s + way * 0.04, this.posture, this.side, 0).c >= 0) { held = true; this.block = this.wedged || this.jam > 0.5 ? 'jam' : 'chest'; }
        else {
          const lower = POSTURES[POSTURES.indexOf(this.posture) - 1], at = this.s + way * 0.04;
          if (this.posture === 'stand' && !this.side && this.fit(at, 'stoop', false, 0).c >= 0) { this.posture = 'stoop'; this._say('shift', { posture: 'stoop' }); k = 0.5; } // ducking under a roof needs no thought
          else {
            this.block = lower && lower !== 'crawl' && this.fit(at, lower, this.side, 0).c >= 0 ? 'low' : lower === 'crawl' && this.fit(at, 'crawl', false, 0).c >= 0 ? 'low' : lower && !this.side && this.fit(at, 'flat', false, 0).c >= 0 ? 'low'
              : this.fit(at, this.posture === 'crawl' ? 'flat' : this.posture, !this.side, 0).c >= 0 ? (this.side ? 'wide' : 'narrow') : this.fit(at, 'flat', true, 0).c >= 0 ? 'narrow' : 'end';
            if (Math.abs(this.vel) > 0.25 && this.bumpT <= 0) { this._say(ahead.by === 'h' ? 'knock' : 'bump', { force: clamp(Math.abs(this.vel), 0.2, 1), pan: 0 }); this.bumpT = 0.6; }
          }
        }
      }
    }
    const blocked = way !== 0 && k === 0;
    if (blocked && Math.abs(my) + Math.abs(mx) > 0.3) this.blockT += dt; else if (!blocked) { this.blockT = Math.max(0, this.blockT - dt * 2); if (this.blockT === 0) this.block = null; }

    // --- struggle. Pushing while the chest is held, or thrashing to and fro, jams the body; stillness lets it go.
    if (way && way !== this.lastWay) { if (this.lastWay && this.sinceTurn < 0.5 && this.c < 0.03) { this.jam += 0.2; this.panic += 0.1; } this.lastWay = way; this.sinceTurn = 0; }
    if (held && pushing) { this.jam += (0.22 + 0.8 * this.panic) * dt; this.panic += 0.09 * dt; if (this.breath === 'gasp') this.jam += 0.3 * dt; }
    else if (!pushing) { this.jam -= 0.25 * (1 + 1.5 * (this.lungs < 0.15)) * (1 - 0.5 * this.panic) * dt; this.panic -= 0.1 * dt; }
    else if (k > 0) { this.jam -= 0.15 * dt; this.panic -= 0.03 * dt; }
    this.jam = clamp(this.jam, 0, 1.3); this.panic = clamp(this.panic, 0, 1);
    if (!this.wedged && this.jam >= 1) { this.wedged = true; this._say('wedge'); } else if (this.wedged && this.jam < 0.6) { this.wedged = false; this._say('free'); }
    const grip = this.wedged ? 0 : (1 - Math.min(1, this.jam)) ** 2;
    this.strain += ((held && pushing ? 1 : 0) - this.strain) * ease(held && pushing ? 5 : 3, dt); // leaning on rock that will not give

    // each pull of a crawl surges and settles; a walk barely does
    const low = this.posture === 'crawl' || this.posture === 'flat', beat = 0.5 - 0.5 * Math.cos(this.stroke * TAU), pulse = low ? 0.5 + 0.85 * beat : 0.92 + 0.12 * beat;
    const speed = p.speed * (this.side && !low ? 0.4 : this.side ? 0.8 : 1) * (ds * this.face < 0 && !free ? 0.75 : 1) * lerp(1, 0.6, smooth(this.panic));
    const aim = ds * speed * k * grip * pulse;
    this.vel += (aim - this.vel) * ease(low ? 9 : 12, dt);
    if (Math.abs(this.vel) > 1e-4) {
      const to = clamp(this.s + this.vel * dt, 0.3, pass.len - 0.3), f = this.fit(to, this.posture, this.side, this.lungs);
      if (f.c >= 0) { const moved = Math.abs(to - this.s); this.s = to; this.stroke += moved / p.stroke; if (this.stroke >= 1) { this.stroke -= 1; this.hand = -this.hand; this._say('stroke', { posture: this.posture, force: clamp(0.4 + this.tight * 0.6, 0, 1), wet: this.q.mud || 0, hand: this.hand }); } }
      else this.vel = 0;
    }
    const now = this.fit(this.s, this.posture, this.side, this.lungs), room = Math.max(0, (Math.min(now.w, pass.at(this.s, this.q).w) - now.W) / 2);
    this.u = clamp(this.u + du * p.speed * 0.8 * grip * dt, -room, room);
    for (const b of this.cave.site.blocks || []) { // fallen blocks are walked round: the body slides off to whichever side it is already on
      const ds2 = b.s - this.s, reach = b.r + 0.32; if (Math.abs(ds2) >= reach) continue;
      const half = Math.sqrt(reach * reach - ds2 * ds2), off = this.u - b.u; if (Math.abs(off) < half) this.u = clamp(b.u + (off >= 0 ? half : -half), -room, room);
    }
    this.c = now.c; this.tight = now.chest || now.c < 0.05 ? clamp(1 - now.c / 0.05, 0, 1) : 0; this.by = now.by;
    this.effort += ((Math.abs(this.vel) / p.speed) * p.work + (held && pushing ? 0.5 : 0) - this.effort) * ease(0.5, dt);
    this.out = this.s < (this.cave.site.mouth?.s ?? 0.8) && this.vel < 0;
    this.eyeH += ((this.posture === 'flat' ? (this.side ? 0.23 : 0.15) : p.eye) - this.eyeH) * ease(7, dt);
  }
  get heart() { return clamp(0.08 + 0.45 * this.effort + 0.6 * this.panic + (this.holding ? 0.1 + this.hold * 0.03 : 0), 0, 1); }

  /** Where the eye is and how the head is turned, for the picture: { pos, yaw, pitch, roll }. */
  eye(out) {
    const pass = this.passage, q = pass.at(this.s, this.q), low = this.posture === 'crawl' || this.posture === 'flat', swing = Math.sin(this.stroke * TAU);
    const bob = (low ? 0.008 : 0.012) * Math.sin(this.stroke * TAU * (low ? 1 : 2)) * clamp(Math.abs(this.vel) * 4, 0, 1) + 0.003 * this.lungs;
    let x = this.u + (low ? 0.012 * swing * clamp(Math.abs(this.vel) * 6, 0, 1) : 0), y = this.eyeH + bob - q.h / 2;
    // keep the lens clear of the rock, however the section narrows towards its corners
    const a = Math.max(0.01, q.w / 2 - 0.085), b = Math.max(0.01, q.h / 2 - 0.085), f = Math.pow(Math.pow(Math.abs(x) / a, q.n) + Math.pow(Math.abs(y) / b, q.n), 1 / q.n);
    if (f > 1) { x /= f; y /= f; }
    // straining against the rock moves the head a finger's width and no more; the chest rising lifts it a hair
    pass.point(this.s + this.face * this.strain * (0.008 + 0.006 * Math.sin(this.t * 8.5)), x, y + q.h / 2, out.pos);
    const lean = (this.side && this.posture === 'flat' ? -0.16 : 0) + clamp(q.roll * 0.4, -0.1, 0.1) * this.face;
    out.yaw = this.yaw; out.pitch = this.pitch; out.roll = (this.roll += (lean - this.roll) * 0.06);
    out.above = b - y + 0.085; out.clear = Math.min(out.above, a + 0.085 - Math.abs(x), y + b + 0.085); // rock overhead, and the nearest rock of all
    return out;
  }
  /** What the sound and the hands need to know, gathered once a frame. */
  sense(out = {}) {
    const q = this.passage.at(this.s, this.q);
    out.lungs = this.lungs; out.flow = this.flow; out.holding = this.holding; out.effort = this.effort; out.panic = this.panic; out.heart = this.heart;
    out.tight = this.tight; out.wedged = this.wedged; out.scrape = clamp(Math.abs(this.vel) / 0.25, 0, 1) * Math.max(this.tight, this.posture === 'flat' ? 0.35 : this.posture === 'crawl' ? 0.15 : 0);
    out.scrapePan = this.by === 'w' ? Math.sign(this.u || 1) * 0.5 : 0; out.size = 0.5 * Math.sqrt(q.w * q.h); out.speed = Math.abs(this.vel); out.posture = this.posture; out.side = this.side;
    return out;
  }
}
