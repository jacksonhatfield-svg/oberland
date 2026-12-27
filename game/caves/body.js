// The caver: a body of real size that has to fit the passage. Posture, which way the shoulders lie, and how full the lungs
// are decide whether it passes; pushing against rock that holds the chest jams it tighter, and letting go frees it.
// No page, no graphics: tools/caves.mjs steps this in plain Node, and the same numbers drive the picture and the sound.
import { span } from './passage.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, smooth = (t) => t * t * (3 - 2 * t);
const wrap = (a) => a - TAU * Math.round(a / TAU), ease = (rate, dt) => 1 - Math.exp(-rate * dt);

export const POSTURES = ['flat', 'crawl', 'stoop', 'stand'];
// a helmet turned on its side is narrower than the chest, so the chest always decides
const SHOULDERS = 0.46, SQUARE = 0.48, HELMET = 0.19;
/** Chest depth in metres, from breathed right out to full. */
export const chest = (lungs) => 0.2 + 0.06 * lungs;
// H: headroom needed. eye: height of the eye. zone: where the chest and hips lie along the body, from the eye, in metres ahead.
// turn: the width in which the body can face the other way. look: how far the head turns from the body. work: how hard moving is.
const P = {
  stand: { H: 1.72, eye: 1.6, speed: 1.3, zone: [-0.12, 0.12], stroke: 0.72, turn: 0, look: 9, work: 0.15 },
  stoop: { H: 1.12, eye: 1.0, speed: 0.9, zone: [-0.38, 0.06], stroke: 0.62, turn: 0.6, look: 2.3, work: 0.3 },
  crawl: { H: 0.62, eye: 0.45, speed: 0.55, zone: [-0.75, -0.15], stroke: 0.44, turn: 0.95, look: 1.6, work: 0.55 },
  flat: { H: 0, eye: 0.15, speed: 0.34, zone: [-0.68, -0.2], stroke: 0.36, turn: 1.25, look: 1.25, work: 0.8 },
  climb: { H: 0.4, eye: 0.2, speed: 0.36, zone: [-1.0, 0.25], stroke: 0.5, turn: 0, look: 9, work: 0.75 }, // in a shaft: back on one wall, feet on the other
};
const SLACK = 0.02, SNUG = 0.012, SPARE = 0.008; // clearance at which the body slides freely: round the limbs, and round a chest that gives; and the least that bone and helmet need, which do not give
/** Whether a fit is one the body can move into: a chest may touch, anything rigid needs a little to spare. */
const goes = (f) => (f.chest ? f.c >= 0 : f.c >= SPARE);
const TIDAL = [0.38, 0.85], OUT = 1.3, IN = 2.4; // resting breath, and how fast the lungs empty and fill
const STEEP = 0.72, AIR = 0.16; // how far a passage stands on end before it is climbed; the least air over water that a face fits in

export class Caver {
  constructor(cave) {
    this.cave = cave; this.events = []; this.q = {}; this.qf = {}; this.g = {}; this.g2 = {}; this.fitOut = {}; this.fitAhead = {}; this.sp = [0, 0]; this.tmp = { pos: [0, 0, 0] }; this.hop = [0, 0, 0];
    this.place(cave.main, cave.site.start?.s ?? 2, 1);
  }
  /** Put the caver in a passage at distance `s`, facing along it (+1) or back (-1). */
  place(passage, s, face = 1) {
    this.passage = passage; this.s = s; this.u = 0; this.face = face; this.vel = 0; this.hop[0] = this.hop[1] = this.hop[2] = 0;
    const q = passage.at(s, this.q); this.axis = Math.atan2(q.T[0] * face, q.T[2] * face); this.yaw = this.axis; this.pitch = 0; this.roll = 0;
    this.lungs = 0.6; this.side = false; this.posture = this._tallest(s);
    this.eyeH = P[this.posture].eye;
    this.flow = 0; this.breath = 'tidal'; this.phase = 0.5; this.hold = 0; this.debt = 0; this.gaspT = 0; this.restricted = false; this.holding = false;
    this.jam = 0; this.wedged = false; this.panic = 0; this.effort = 0; this.stroke = 0; this.hand = 1; this.lastWay = 0; this.sinceTurn = 9;
    this.strain = 0; this.c = 1; this.tight = 0; this.block = null; this.blockT = 0; this.bumpT = 0; this.out = null; this.t = 0; this.water = 0; this.wet = 0; this.cold = 0; this.by = 'w'; this.lean = 0;
    return this;
  }
  /** The most upright way to be at `s`: climbing where the passage stands on end, otherwise as tall as there is room for. */
  _tallest(s) {
    if (Math.abs(this.passage.at(s, this.qf).T[1]) > STEEP && this.fit(s, 'climb', false, 0.6).c >= 0) return 'climb';
    for (let i = POSTURES.length - 1; i >= 0; i--) if (this.fit(s, POSTURES[i], false, 0.3).c >= 0) return POSTURES[i];
    for (const q of ['stand', 'stoop', 'flat']) if (this.fit(s, q, true, 0.3).c >= 0) { this.side = true; return q; } // a rift takes the body only sideways
    return 'flat';
  }

  /**
   * How the body fits at `s`: `c` is the least clearance in metres (below zero it does not fit), `cap` how full the lungs can get
   * before the rock stops the chest, `by` which way it is held ('w' walls, 'h' roof and floor), `room` how far it can move to either side.
   */
  fit(s, posture, side, lungs, face = this.face, out = this.fitOut) {
    const p = P[posture], d = chest(lungs), pass = this.passage, g = pass.gauge(s + face * p.zone[0], s + face * p.zone[1], this.g), head = pass.gauge(s - 0.1, s + 0.12, this.g2);
    let W = SQUARE, H = p.H, cap = 9, by = '';
    if (posture === 'flat') { if (side) { W = d; H = SHOULDERS; cap = (g.w - 0.2) / 0.06; by = 'w'; } else { H = d; cap = (g.h - 0.2) / 0.06; by = 'h'; } }
    else if (side && (posture === 'stand' || posture === 'stoop')) { W = d + 0.02; cap = (g.w - 0.22) / 0.06; by = 'w'; }
    const cw = g.w - W, ch = g.h - H, upright = posture !== 'flat' && posture !== 'climb';
    out.c = Math.min(cw, ch, head.w - HELMET, head.h - (upright ? p.H : HELMET)); out.cap = cap; out.by = by || (cw < ch ? 'w' : 'h'); out.chest = !!by && out.c === (by === 'w' ? cw : ch);
    // to the side the roof comes down: there is room only as far as there is still headroom
    const a = pass.at(s, this.qf), n = Math.min(a.n, a.nf), f = clamp(H / Math.max(g.h, 1e-3), 0, 1);
    out.w = g.w; out.h = g.h; out.W = W; const half = Math.min(g.w, a.w) / 2, rise = clamp(1 - 0.45 / Math.max(g.h / 2, 0.45), 0, 1), flat = Math.pow(1 - Math.pow(rise, a.nf), 1 / a.nf); // and the floor climbs into the wall: no further than a knee's height up it
    out.room = posture === 'climb' ? 0 : Math.max(0, Math.min(half * Math.pow(1 - Math.pow(f, n), 1 / n) - W / 2, rise > 0 ? half * flat : half));
    return out;
  }
  _say(name, d = {}) { this.events.push([name, d]); }
  /** Whether there is room here for the body to face the other way. */
  turns() { return this.posture === 'stand' || (this.posture !== 'climb' && !this.side && this.fit(this.s, this.posture, this.side, 0).w >= P[this.posture].turn); }

  _lower() {
    const i = POSTURES.indexOf(this.posture); if (i <= 0) return;
    let next = POSTURES[i - 1], side = this.side && next !== 'crawl';
    if (this.fit(this.s, next, side, this.lungs).c < 0 && next === 'crawl' && this.side) { next = 'flat'; side = true; } // from standing sideways in a rift straight down onto the side
    if (this.fit(this.s, next, side, Math.min(this.lungs, 0.4)).c < 0) return this._refuse('room');
    this.posture = next; this.side = side; this._say('shift', { posture: next });
  }
  _raise() {
    const i = POSTURES.indexOf(this.posture); if (i < 0 || i === POSTURES.length - 1) return;
    let next = POSTURES[i + 1], side = this.side && next !== 'crawl';
    if (this.fit(this.s, next, side, this.lungs).c < 0 && next === 'crawl' && this.side && this.fit(this.s, 'stoop', true, this.lungs).c >= 0) { next = 'stoop'; side = true; }
    if (this.fit(this.s, next, side, this.lungs).c < 0) return this._refuse('roof', true);
    this.posture = next; this.side = side; this._say('shift', { posture: next });
  }
  _turn() {
    let posture = this.posture; const side = !this.side; if (posture === 'climb') return;
    if (posture === 'crawl') posture = 'flat';
    if (posture === 'flat') { const g = this.passage.gauge(this.s + this.face * P.flat.zone[0], this.s + this.face * P.flat.zone[1], this.g); if (Math.min(g.w, g.h) < 0.4) return this._refuse('roll'); } // rolling over needs the diagonal
    if (this.fit(this.s, posture, side, Math.min(this.lungs, 0.4)).c < 0) return this._refuse(side ? 'room' : 'narrow');
    this.posture = posture; this.side = side; this._say('shift', { posture, side });
  }
  /** Something the body tried did not fit. `knock`: the helmet met the roof. */
  _refuse(why, knock) { if (this.bumpT <= 0) { this._say(knock ? 'knock' : 'bump', { force: 0.5, pan: 0 }); this.bumpT = 0.5; } this.block = why; this.blockT = Math.max(this.blockT, 2.5); }

  /** Which key would get the body past `at`, given that it does not fit as it is: the name of the reason. */
  _why(at) {
    const i = POSTURES.indexOf(this.posture), lower = i > 0 ? POSTURES[i - 1] : null;
    if (lower && lower !== 'crawl' && goes(this.fit(at, lower, this.side, 0))) return 'low';
    if (lower === 'crawl' && goes(this.fit(at, 'crawl', false, 0))) return 'low';
    if (lower && !this.side && goes(this.fit(at, 'flat', false, 0))) return 'low';
    if (this.posture !== 'climb' && goes(this.fit(at, this.posture === 'crawl' ? 'flat' : this.posture, !this.side, 0))) return this.side ? 'wide' : 'narrow';
    return goes(this.fit(at, 'flat', true, 0)) ? 'narrow' : 'end';
  }

  /** Into another passage at a junction, without the picture jumping: the eye is carried across over the next moment. */
  _enter(pass, s, u) {
    const a = this.eye(this.tmp).pos, ox = a[0], oy = a[1], oz = a[2];
    this.passage = pass; this.s = s; this.u = u; const q = pass.at(s, this.q), t = Math.atan2(q.T[0], q.T[2]); this.face = Math.cos(wrap(this.yaw - t)) >= 0 ? 1 : -1; this.axis = t + (this.face < 0 ? Math.PI : 0);
    if (this.posture !== 'climb' && this.fit(s, this.posture, this.side, Math.min(this.lungs, 0.4)).c < 0) { this.side = false; this.posture = this._tallest(s); }
    const b = this.eye(this.tmp).pos; this.hop[0] += ox - b[0]; this.hop[1] += oy - b[1]; this.hop[2] += oz - b[2];
    this._say('junction', { to: pass.id });
  }

  /** Mouse or stick, in radians, once per rendered frame. */
  look(dx, dy) { const flat = this.posture === 'flat'; this.yaw -= dx; this.pitch = clamp(this.pitch - dy, flat ? -0.8 : -1.4, flat ? 1.0 : 1.4); }

  /** One fixed step. `inp` is the game's input step: moveX, moveY, boost (breathe out), pressed (sink, jump, brake). */
  step(inp, dt) {
    let pass = this.passage; const cave = this.cave; this.t += dt; this.bumpT -= dt; this.sinceTurn += dt;
    for (let k = 0; k < 3; k++) this.hop[k] *= Math.exp(-7 * dt);
    // a passage that stands on end is climbed, whatever the body was doing before; where it lies down again the body gets off the wall
    let q = pass.at(this.s, this.q); const steep = Math.abs(q.T[1]);
    if (this.posture !== 'climb' && steep > STEEP && this.fit(this.s, 'climb', false, 0).c >= 0) { this.posture = 'climb'; this.side = false; this._say('shift', { posture: 'climb' }); }
    else if (this.posture === 'climb' && steep < STEEP - 0.14) { this.posture = this._tallest(this.s); this._say('shift', { posture: this.posture }); }
    if (inp.pressed?.has('sink')) this._lower();
    if (inp.pressed?.has('jump')) this._raise();
    if (inp.pressed?.has('brake')) this._turn();
    const p = P[this.posture], mx = inp.moveX || 0, my = inp.moveY || 0, pushing = Math.abs(my) > 0.3 || Math.abs(mx) > 0.3, climbing = this.posture === 'climb';
    this.water = cave.depth ? cave.depth(pass, this.s) : 0; this.wet += (this.water - this.wet) * ease(5, dt); this.cold += ((this.water > 0.3 ? 1 : 0) - this.cold) * ease(this.water > 0.3 ? 0.25 : 0.05, dt);

    // --- breath. The rock caps how far the chest can rise, so a tight place makes every breath shallow.
    const here = this.fit(this.s, this.posture, this.side, 0), cap = clamp(here.cap, 0, 1), hereW = here.w, was = this.lungs, heart = this.heart, want = inp.boost || inp.boostAmount > 0.3;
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
    const tYaw = Math.atan2(q.T[0], q.T[2]), free = this.posture === 'stand' || (hereW >= p.turn && !this.side && !climbing);
    if (climbing) { const along = Math.sin(this.pitch) * q.T[1] + Math.cos(this.pitch) * (Math.sin(this.yaw) * q.T[0] + Math.cos(this.yaw) * q.T[2]); if (along > 0.25) this.face = 1; else if (along < -0.25) this.face = -1; } // up a shaft is wherever the eyes go
    else if (free) { const rel = Math.cos(wrap(this.yaw - tYaw)), to = rel < -0.25 ? -1 : rel > 0.25 ? 1 : this.face; if (to !== this.face && this.fit(this.s, this.posture, this.side, this.lungs, to).c >= 0) this.face = to; } // the body turns to follow the eyes, where its length has somewhere to go
    const axis = tYaw + (this.face < 0 ? Math.PI : 0);
    let ds, du;
    if (climbing) { ds = this.face * my; du = 0; }
    else if (free) {
      const fx = Math.sin(this.yaw), fz = Math.cos(this.yaw), wx = fx * my - fz * mx, wz = fz * my + fx * mx, tl = Math.hypot(q.T[0], q.T[2]) || 1;
      ds = (wx * q.T[0] + wz * q.T[2]) / tl; du = wx * q.R[0] + wz * q.R[2];
    } else {
      ds = this.face * my; du = this.face * mx * 0.4;
      this.yaw += wrap(axis - this.axis); // carried round the bends with the body
      const off = wrap(this.yaw - axis), over = Math.abs(off) - p.look; if (over > 0) this.yaw -= Math.sign(off) * Math.min(over, 3 * dt + over * ease(8, dt));
    }
    this.axis = axis;

    // --- moving. The body goes where it fits with the breath it has; anything else stops it, and says why.
    const way = Math.sign(ds); let k = 1, held = false, nearly = false;
    if (way) {
      const at = this.s + way * 0.04, ahead = this.fit(at, this.posture, this.side, this.lungs, this.face, this.fitAhead);
      // a chest gives, so the body slows as the rock closes on it; bone does not, so it either goes or it stops and says why
      k = ahead.chest ? clamp(ahead.c / SNUG, 0, 1) : clamp(ahead.c / SLACK, 0.35, 1); if (ahead.chest && k < 0.3) { this.block = 'chest'; nearly = true; } // all but held: the breath is in the way
      if (!goes(ahead)) {
        k = 0;
        // would it go with the lungs empty? then it is the chest that holds; otherwise the body is the wrong shape for what comes next
        if (ahead.c < 0 && goes(this.fit(at, this.posture, this.side, 0))) { held = true; this.block = this.wedged || this.jam > 0.5 ? 'jam' : 'chest'; }
        else if (this.posture === 'stand' && !this.side && goes(this.fit(at, 'stoop', false, 0))) { this.posture = 'stoop'; this._say('shift', { posture: 'stoop' }); k = 0.5; } // ducking under a roof needs no thought
        else {
          this.block = this._why(at);
          if (Math.abs(this.vel) > 0.25 && this.bumpT <= 0) { this._say(ahead.by === 'h' ? 'knock' : 'bump', { force: clamp(Math.abs(this.vel), 0.2, 1), pan: 0 }); this.bumpT = 0.6; }
        }
      } else if (!free && !climbing && this.posture !== 'stoop' && way === this.face && pass.at(this.s + way * 0.5, this.qf).T[1] * this.face < -0.5) { k = 0; this.block = 'feet'; } // nobody goes head first down a drop they cannot turn in
      else if (cave.depth) { const air = pass.at(at, this.qf).h - cave.depth(pass, at); if (air < AIR && air < pass.at(this.s, this.qf).h - cave.depth(pass, this.s)) { k = 0; this.block = 'end'; } } // the roof meets the water: no further that way, though always back
    }
    const blocked = way !== 0 && (k === 0 || nearly);
    if (blocked && pushing) this.blockT += dt; else if (!blocked) { this.blockT = Math.max(0, this.blockT - dt * 2); if (this.blockT === 0) this.block = null; }

    // --- struggle. Pushing while the chest is held, or thrashing to and fro, jams the body; stillness lets it go.
    if (way && way !== this.lastWay) { if (this.lastWay && this.sinceTurn < 0.5 && this.c < 0.03) { this.jam += 0.2; this.panic += 0.1; } this.lastWay = way; this.sinceTurn = 0; }
    if (held && pushing) { this.jam += (0.22 + 0.8 * this.panic) * dt; this.panic += 0.09 * dt; if (this.breath === 'gasp') this.jam += 0.3 * dt; }
    else if (!pushing) { this.jam -= 0.25 * (1 + 1.5 * (this.lungs < 0.15)) * (1 - 0.5 * this.panic) * dt; this.panic -= 0.1 * dt; }
    else if (k > 0) { this.jam -= 0.15 * dt; this.panic -= 0.03 * dt; }
    this.jam = clamp(this.jam, 0, 1.3); this.panic = clamp(this.panic, 0, 1);
    if (!this.wedged && this.jam >= 1) { this.wedged = true; this._say('wedge'); } else if (this.wedged && this.jam < 0.6) { this.wedged = false; this._say('free'); }
    const grip = this.wedged ? 0 : (1 - Math.min(1, this.jam)) ** 2;
    this.strain += ((held && pushing ? 1 : 0) - this.strain) * ease(held && pushing ? 5 : 3, dt); // leaning on rock that will not give

    // each pull of a crawl or a climb surges and settles; a walk barely does
    const low = this.posture === 'crawl' || this.posture === 'flat' || climbing, beat = 0.5 - 0.5 * Math.cos(this.stroke * TAU), pulse = low ? 0.5 + 0.85 * beat : 0.92 + 0.12 * beat;
    const speed = p.speed * (this.side && !low ? 0.4 : this.side ? 0.8 : 1) * (ds * this.face < 0 && !free ? 0.75 : 1) * lerp(1, 0.6, smooth(this.panic)) * (1 - 0.45 * clamp(this.water / 0.8, 0, 1));
    const aim = clamp(ds, -1, 1) * speed * k * grip * pulse;
    this.vel += (aim - this.vel) * ease(low ? 9 : 12, dt);
    const from = this.s;
    if (Math.abs(this.vel) > 1e-4) {
      const to = clamp(this.s + this.vel * dt, 0.3, pass.len - 0.3), f = this.fit(to, this.posture, this.side, this.lungs);
      if (f.c >= 0) { const moved = Math.abs(to - this.s); this.s = to; this.stroke += moved / p.stroke; if (this.stroke >= 1) { this.stroke -= 1; this.hand = -this.hand; this._say('stroke', { posture: this.posture, force: clamp(0.4 + this.tight * 0.6, 0, 1), wet: Math.max(this.q.mud || 0, this.water > 0.05 ? 1 : 0), hand: this.hand }); } }
      else this.vel = 0;
    }
    const now = this.fit(this.s, this.posture, this.side, this.lungs), room = now.room;
    // to the side as far as there is room; where the room has just shrunk (standing up by a wall, a narrowing) the body is eased in, not thrown
    this.u += du * p.speed * 0.8 * grip * dt; const kept = clamp(this.u, -room, room); this.u = Math.abs(this.u - kept) > 0.02 && !du ? this.u + (kept - this.u) * ease(10, dt) : kept;
    for (const b of cave.site.blocks || []) { // fallen blocks are walked round: the body slides off to whichever side it is on, or the other if that one is shut, or stops
      if ((b.in || cave.main.id) !== pass.id) continue; const gap = b.s - this.s, far = b.r + 0.32; if (Math.abs(gap) >= far) continue;
      const half = Math.sqrt(far * far - gap * gap), off = this.u - b.u; if (Math.abs(off) >= half) continue;
      const side = off >= 0 ? 1 : -1, near = b.u + side * half;
      if (Math.abs(b.u + side * far) <= room) { this.u = near; continue; } // that side is open the whole way past, not only at its near end
      // jammed between block and wall: with the other side open, the body works its way round the face of the block; otherwise it stops
      if (way * gap <= 0) continue; // on the way off it: let go
      if (Math.abs(b.u - side * far) <= room) { this.u -= side * p.speed * 0.8 * dt; const o = this.u - b.u; this.s = clamp(b.s - Math.sign(gap) * Math.sqrt(Math.max(0, far * far - o * o)), 0.3, pass.len - 0.3); this.vel = 0; }
      else { this.s = from; this.vel = 0; }
    }
    this.c = now.c; this.tight = now.chest || now.c < 0.05 ? clamp(1 - now.c / 0.05, 0, 1) : 0; this.by = now.by;
    this.effort += ((Math.abs(this.vel) / p.speed) * p.work + (held && pushing ? 0.5 : 0) - this.effort) * ease(0.5, dt);

    // --- junctions: out through a wall into a side passage, on from the end of one passage into the next, and back again
    for (const l of cave.links || []) {
      if (l.from === pass) {
        if (l.end) { if (this.s > l.s && this.vel > 0) { this._enter(l.to, l.enter, this.u); break; } }
        else if (Math.abs(this.s - l.s) < l.reach && du * l.sign > 0.25 && (room < 0.1 || this.u * l.sign > room - 0.06)) {
          const keep = this.passage, s0 = this.s; this.passage = l.to; const fits = this.fit(l.enter, this.posture, this.side, 0).c >= 0, why = fits ? null : this._why(l.enter); this.passage = keep; this.s = s0;
          if (fits) { this._enter(l.to, l.enter, 0); break; } else { this.block = why === 'end' ? 'low' : why; this.blockT += dt * 2; }
        }
      } else if (l.to === pass && this.vel < 0 && this.s < l.enter - (l.end ? 0.25 : 0.12)) {
        const back = l.end ? l.s - 0.3 : l.s; this.passage = l.from; const r = this.fit(back, this.posture, this.side, 0).room; this.passage = pass;
        this._enter(l.from, back, l.end ? clamp(this.u, -r, r) : l.sign * r); break;
      }
    }
    pass = this.passage; q = pass.at(this.s, this.q);
    // --- the ways out: past the mouth, or wherever else the cave comes to daylight
    this.out = null; for (const x of cave.site.exits || [{ s: cave.site.mouth?.s ?? 0.8, dir: -1 }]) if ((x.in || cave.main.id) === pass.id && (this.s - x.s) * x.dir > 0 && this.vel * x.dir > 0) this.out = x;
    this.eyeH += ((this.posture === 'flat' ? (this.side ? 0.23 : 0.15) : p.eye) - this.eyeH) * ease(7, dt);
    this.roll += (this.lean - this.roll) * ease(3, dt); // the head comes over with the rock in its own time, whatever the picture's rate
  }
  get heart() { return clamp(0.08 + 0.45 * this.effort + 0.6 * this.panic + (this.holding ? 0.1 + this.hold * 0.03 : 0) + 0.12 * this.cold, 0, 1); }

  /** Where the eye is and how the head is turned, for the picture: { pos, yaw, pitch, roll, above, clear }. */
  eye(out) {
    const pass = this.passage, q = pass.at(this.s, this.q), climbing = this.posture === 'climb', low = this.posture === 'crawl' || this.posture === 'flat', swing = Math.sin(this.stroke * TAU), go = clamp(Math.abs(this.vel) * 4, 0, 1);
    const bob = (low || climbing ? 0.008 : 0.012) * Math.sin(this.stroke * TAU * (low || climbing ? 1 : 2)) * go + 0.003 * this.lungs;
    let x = this.u + (low ? 0.012 * swing * clamp(Math.abs(this.vel) * 6, 0, 1) : 0); const sp = span(q, x, this.sp), air = sp[1] - sp[0];
    // the eye rides over the floor as it lies under the body, keeps its head above water, and stays a hand clear of the roof
    let v = sp[0] + (climbing ? air * 0.5 : Math.min(this.eyeH, air - 0.09)) + bob;
    if (this.wet > 0.01) v = Math.max(v, Math.min(this.wet + 0.1, sp[1] - 0.07));
    v = clamp(v, sp[0] + 0.085, Math.max(sp[0] + 0.085, sp[1] - 0.085));
    const y = v - q.h / 2, n = y < 0 ? q.nf : q.n, half = (q.w / 2) * Math.pow(Math.max(0, 1 - Math.pow(Math.min(1, Math.abs(y) / (q.h / 2)), n)), 1 / n) - 0.085; x = clamp(x, -Math.max(half, 0), Math.max(half, 0));
    // straining against the rock moves the head a finger's width and no more
    pass.point(this.s + this.face * this.strain * (0.008 + 0.006 * Math.sin(this.t * 8.5)), x, v, out.pos);
    out.pos[0] += this.hop[0]; out.pos[1] += this.hop[1]; out.pos[2] += this.hop[2];
    // the head leans with the rock: on its side in a slot, and over with a rift that does not stand straight
    const lean = (this.side && this.posture === 'flat' ? -0.16 : 0) + clamp(q.roll * 0.8, -0.42, 0.42) * this.face * (low || this.side || q.w < 1.2 ? 1 : 0.35);
    this.lean = lean; out.yaw = this.yaw; out.pitch = this.pitch; out.roll = this.roll;
    out.above = sp[1] - v; out.clear = Math.min(out.above, half + 0.085 - Math.abs(x), v - sp[0]); // rock overhead, and the nearest rock of all
    return out;
  }
  /** What the sound and the hands need to know, gathered once a frame. */
  sense(out = {}) {
    const q = this.passage.at(this.s, this.q);
    out.lungs = this.lungs; out.flow = this.flow; out.holding = this.holding; out.effort = this.effort; out.panic = this.panic; out.heart = this.heart;
    out.tight = this.tight; out.wedged = this.wedged; out.scrape = clamp(Math.abs(this.vel) / 0.25, 0, 1) * Math.max(this.tight, this.posture === 'flat' ? 0.35 : this.posture === 'crawl' ? 0.15 : this.posture === 'climb' ? 0.3 : 0);
    out.scrapePan = this.by === 'w' ? Math.sign(this.u || 1) * 0.5 : 0; out.size = 0.5 * Math.sqrt(q.w * q.h); out.speed = Math.abs(this.vel); out.posture = this.posture; out.side = this.side;
    out.wading = this.water; out.cold = this.cold;
    return out;
  }
}
