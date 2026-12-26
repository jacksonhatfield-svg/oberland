// The sound of going underground. The valley is shut out by depth and a bus of its own takes over: breath close inside the
// helmet, cloth and rubber on rock, drips, water heard through the rock long before it is seen, and rooms of reverb that tell
// the size of the space. Whatever a body or a cave makes is a recording (public/caves/audio, credited in SOURCES.md there),
// fetched the first time anyone goes under and simply not heard until it has arrived. Only the rooms and the drumming under a
// fall are made here. Deeper in, and more in the dark, the cave now and then answers.
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), rand = (a, b) => a + Math.random() * (b - a);
const SHOTS = 24; // one-shots sounding or waiting; more than this are dropped
const SLICE = 12000; // samples of impulse response made per frame: building the rooms is spread thin enough never to cost a frame
const AUDIO = '/caves/audio/', NONE = {}, DRY = [], MOOD = ['calm', 'effort', 'panic'];
// How many takes there are of each one-shot, in the order they are fetched: the breath first.
const TAKES = {
  'breath-in-calm': 5, 'breath-out-calm': 5, 'breath-in-effort': 5, 'breath-out-effort': 5, 'breath-in-panic': 5, 'breath-out-panic': 5, 'breath-gasp': 2, 'breath-sigh': 2,
  'heart-lub': 2, 'heart-dub': 2, cloth: 3, drag: 4, crawl: 3, boot: 4, mud: 3, helmet: 3, slap: 1, creak: 2, lamp: 2, 'drip-pool': 4, 'drip-rock': 3,
  stone: 3, tap: 2, moan: 2, whisper: 3, hum: 1, 'breath-far': 2,
};
// Loops, and the seconds one turn of each lasts. A file holds a little of its own end before the turn and of its start after it (EDGE),
// so a window one turn long is seamless wherever a decoder's padding has pushed it.
const LOOPS = { scrape: 4.8, fall: 6, stream: 5.5, tone: 6, hall: 6.6 }, EDGE = 0.15;
// Built in this order, the likeliest first. `T` seconds to -60 dB after `pre`; the tail starts at brightness `a0`, darkens at `k`
// per second towards `a1`; `early` are first reflections [ms, level] holding `share` of the energy; `wet` is the return level.
// Handing a convolver its buffer is the one cost that cannot be sliced (about 5 ms per second of impulse), so the hall is `cut` in two.
const ROOMS = [
  { T: 0.9, pre: 0.003, rise: 0.004, a0: 0.55, k: 3.2, a1: 0.07, share: 0.3, wet: 0.6, early: [[4.3, 1], [7.1, 0.8], [11.9, 0.7], [17.3, 0.5], [24.1, 0.4]] }, // a crawl or a walking passage
  { T: 0.18, pre: 0, rise: 0.0005, a0: 0.4, k: 14, a1: 0.1, share: 0.55, wet: 0.7, early: [[0.9, 1], [1.6, 0.8], [2.7, 0.7], [3.9, 0.5], [5.2, 0.4]] }, // rock a hand away on every side: a box, not an echo
  { T: 3.8, pre: 0.045, rise: 0.03, a0: 0.5, k: 1.1, a1: 0.045, share: 0.12, wet: 0.8, cut: 2, early: [[0, 1], [13, 0.8], [31, 0.75], [52, 0.6], [86, 0.5]] }, // the hall: the far wall answers late
];
const PASS = 0, TIGHT = 1, HALL = 2, span = (r, sr) => Math.floor(r.pre * sr) + Math.floor(r.T * sr);

/** The impulse responses, a slice per step: noise that darkens as it dies, behind a few first reflections. Each has unit energy, so the three compare. */
function* rooms(ctx) {
  const sr = ctx.sampleRate;
  for (const r of ROOMS) {
    const pre = Math.floor(r.pre * sr), n = span(r, sr), cut = r.cut || 1, len = Math.ceil(n / cut), data = [new Float32Array(n), new Float32Array(n)], fall = Math.exp(-6.91 / (r.T * sr)), dark = Math.exp(-r.k / sr), rise = 1 / (r.rise * sr);
    for (let ch = 0; ch < 2; ch++) {
      const d = data[ch]; let lp = 0, env = 1, a = r.a0, e = 0;
      for (let i = pre; i < n; i++) {
        lp += (Math.random() * 2 - 1 - lp) * (a + r.a1); a *= dark; env *= fall;
        const x = lp * env * Math.min(1, (i - pre) * rise); d[i] = x; e += x * x;
        if (i % SLICE === 0) yield;
      }
      let sum = 0; for (const [, g] of r.early) sum += g * g;
      const k = Math.sqrt(e * r.share / ((1 - r.share) * sum * 2)); // 2: the energy of one reflection as drawn below
      for (const [ms, g] of r.early) { const at = pre + Math.floor((ms * (1 + 0.13 * ch) + 0.4 * ch) * sr / 1000); for (let j = 0; j < 20 && at + j < n; j++) d[at + j] += k * g * Math.exp(-j / 5) * (j % 2 ? -0.4 : 1); }
      yield;
      e = 0; for (let i = 0; i < n; i++) e += d[i] * d[i];
      const norm = 1 / Math.sqrt(e); for (let i = 0; i < n; i++) d[i] *= norm;
      yield;
    }
    for (let p = 0; p < cut; p++) { const m = Math.min(len, n - p * len), buf = ctx.createBuffer(2, m, sr); for (let ch = 0; ch < 2; ch++) buf.copyToChannel(data[ch].subarray(p * len, p * len + m), ch); yield buf; }
  }
}

export class CaveSound {
  /** `audio` is the game's GameAudio. Nothing is made, and nothing fetched, until there is a context and a first frame underground or near it. */
  constructor(audio) {
    this.a = audio; this.ctx = null; this.out = null; this.on = false; this.k = 0; this.idle = 0; this.h = 0; this.beat = 0; this.pair = 0; this.L = 0; this.foot = 1;
    this.live = new Set(); this._ended = e => this.live.delete(e.target); this.bank = new Map(); this.asked = null; this.left = 0; this.was = new Map();
    this.dir = 0; this.span = 9; this.rest = 0; this.len = [0, 0]; this.age = [99, 99]; this.cur = null; this.mute = 0; // the breath in hand
    this.seed = 0x2f6e2b1; this.wait = 14 + 16 * this._rnd(); this.kind = ''; this.held = 0; this.due = 2; this.once = false; this.spare = 0; this.wh = null; this.look = NaN; // what answers, and when
    this.rnd = () => this._rnd();
  }
  /** Its own generator, so what the cave does is not at the mercy of whatever else drew a number this frame. */
  _rnd() { return ((this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0) / 4294967296); }

  /** Every recording, a few at a time and never in the way: one that fails or is missing is one sound the cave does without. */
  _load() {
    const ctx = (this.asked = this.ctx), bank = this.bank, names = []; if (typeof fetch !== 'function') return;
    for (const k in TAKES) for (let i = 1; i <= TAKES[k]; i++) names.push(`${k}-${i}`);
    for (const k in LOOPS) names.push(`${k}-loop`);
    const todo = names.filter(n => !bank.has(n)); let at = 0; this.left = todo.length;
    const next = () => {
      if (this.asked !== ctx || at >= todo.length) return; const name = todo[at++];
      fetch(`${AUDIO}${name}.mp3`).then(r => (r.ok ? r.arrayBuffer() : Promise.reject(r.status)))
        .then(b => new Promise((ok, no) => { const p = ctx.decodeAudioData(b, ok, no); if (p && p.catch) p.catch(no); })) // the callbacks are for older Safari
        .then(buf => { if (this.asked === ctx) bank.set(name, buf); }).catch(() => {}).then(() => { if (this.asked === ctx) this.left--; next(); });
    };
    for (let i = 0; i < 4; i++) next();
  }

  /** Every continuous voice, made once and steered afterwards. */
  _build() {
    this._drop(); const a = this.a, ctx = (this.ctx = a.ctx), all = (this.all = []), keep = n => (all.push(n), n); this.last = new Map(); this.src = []; this.pend = []; this.late = []; this.lag = 0; this.cur = this.wh = null; this.dir = 0;
    const gain = (v, to) => { const g = keep(ctx.createGain()); g.gain.value = v; if (to) g.connect(to); return g; };
    const filter = (type, f, q, to, db = 0) => { const b = keep(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; b.connect(to); return b; };
    const side = to => { const p = keep(ctx.createStereoPanner()); p.connect(to); return p; };
    const noise = (kind, rate = 1) => { const s = keep(ctx.createBufferSource()); s.buffer = a.buf[kind]; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * 2); this.src.push(s); return s; };
    // a room is one convolver, or one per part with each later part heard late
    const room = (r, from, to) => {
      const cut = r.cut || 1, len = Math.ceil(span(r, ctx.sampleRate) / cut) / ctx.sampleRate, cs = [];
      for (let i = 0; i < cut; i++) { const c = keep(ctx.createConvolver()); c.normalize = false; c.connect(to); cs.push(c); if (i) { const wait = keep(ctx.createDelay(i * len + 0.1)); wait.delayTime.value = i * len; from.connect(wait).connect(c); } else from.connect(c); }
      return cs;
    };

    // --- buses. `air` is what the silence of a held breath takes away; `clear` carries drips and the helmet, with the top end the master's shelf will remove put back first.
    // `far` is for what happens a long way off: dulled by the distance, barely there dry, and always in the hall's tail whatever room the listener is in
    const out = (this.out = gain(0)), send = (this.send = gain(1)); this.on = false;
    const far = (this.far = filter('lowpass', 1700, 0.5, gain(0.2, out))), deep = gain(0.9, out);
    this.conv = []; this.wet = ROOMS.map((r, k) => {
      const g = gain(0, out), w = { g: g.gain, level: r.wet, ready: false }, cs = room(r, send, g), twins = k === HALL ? room(r, far, deep) : DRY;
      cs.forEach((c, i) => this.conv.push({ c, w, last: i === cs.length - 1, twin: twins[i] })); return w;
    });
    this.gen = rooms(ctx); this.made = 0;
    const air = (this.room = gain(1, out)), clear = (this.clear = filter('highshelf', 5200, 0.7, out, 5)); air.connect(send); clear.connect(send);
    // what is inside the helmet stays dry: one reflection off the shell, near enough to colour the breath and not to answer it, and nothing of the cave
    const close = (this.close = gain(1, out)), shell = keep(ctx.createDelay(0.05)); shell.delayTime.value = 0.0035; close.connect(shell).connect(filter('lowpass', 2600, 0.5, gain(0.3, out)));

    // --- breath: takes are played into `lungs`; cold makes it tremble
    const lungs = (this.lungs = gain(1, close)), shiver = keep(ctx.createOscillator()), cold = gain(0); shiver.frequency.value = 8; shiver.connect(cold).connect(lungs.gain); shiver.start(); this.src.push(shiver); this.cold = cold.gain;
    // --- heart: a stethoscope hears mostly below what small speakers can give, so beside the recording goes the same beat driven hard, of which only the overtones are kept
    const hg = gain(0, out), beat = (this.heartIn = gain(1, hg)), bent = keep(ctx.createWaveShaper()), curve = new Float32Array(257); for (let i = 0; i < 257; i++) curve[i] = Math.tanh((i - 128) / 128 * 3);
    bent.curve = curve; beat.connect(bent).connect(filter('highpass', 140, 0.7, filter('lowpass', 420, 0.5, gain(0.8, hg)))); this.heart = hg.gain;
    // --- oversuit on rock: a recorded drag, opened up by pressure
    const sp = side(air), gs = gain(0, sp), sf = filter('lowpass', 1200, 0.5, gs); this.rub = { g: gs.gain, f: sf.frequency, p: sp.pan }; this.pend.push(['scrape', sf]);

    // --- water: each source is one voice whose top opens as the rock between thins. Shut, a fall is a drumming below 120 Hz that is made here,
    // with the recording's own 150-300 Hz drumming along: that is all of it a laptop can play. The band is a second reading of the tape: the same one through two filters would cancel where they meet
    this.w = [0, 1, 2].map(() => {
      const g = gain(0, air), p = side(g), lp2 = filter('lowpass', 120, 0.5, filter('highpass', 30, 0.7, p)), lp1 = filter('lowpass', 85, 0.6, lp2), body = gain(1, lp1), felt = gain(0, p), sub = gain(0, p), drum = gain(0);
      const band = filter('bandpass', 210, 1.2, filter('lowpass', 330, 0.5, felt)); noise('brown').connect(filter('lowpass', 95, 0.6, sub)); noise('white', 0.0003).connect(drum); drum.connect(g.gain);
      return { g: g.gain, p: p.pan, f1: lp1.frequency, f2: lp2.frequency, body, band, lvl: body.gain, felt: felt.gain, sub: sub.gain, drum: drum.gain, live: false, kind: '', tape: DRY };
    });

    // --- the air of the place, and in a hall the drops falling all round it
    const tone = gain(0, out), wash = gain(0, air); this.tone = tone.gain; this.wash = wash.gain; this.pend.push(['tone', tone], ['hall', wash], ['hall', wash, 0.87]);
  }

  /** A loop out of the bank, started somewhere in its turn. Two readings of one tape at different speeds never line up the same way twice: what would come round, does not. */
  _loop(name, to, rate = 1) {
    const s = this.ctx.createBufferSource(), turn = LOOPS[name]; s.buffer = this.bank.get(`${name}-loop`); s.loop = true; s.loopStart = EDGE / 2; s.loopEnd = EDGE / 2 + turn; s.playbackRate.value = rate;
    s.connect(to); s.start(0, EDGE / 2 + Math.random() * turn * 0.98); this.src.push(s); return s;
  }
  /** A water voice is given its recording when it is first needed, and a different one if what it stands for changes. */
  _pour(v, kind) {
    if (!this.bank.has(`${kind}-loop`)) return; for (const s of v.tape) { try { s.stop(); } catch { /* never started */ } s.disconnect(); }
    v.tape = kind === 'fall' ? [this._loop(kind, v.body), this._loop(kind, v.band)] : [this._loop(kind, v.body), this._loop(kind, v.body, 0.87)]; v.kind = kind;
  }

  /** Our own params glide like the shared ones, but are remembered here so that nothing of ours outlives us in the game's map. */
  _set(param, value, tau = 0.08) {
    const was = this.last.get(param); if (was !== undefined && Math.abs(value - was) <= Math.abs(was) * 0.012 + 1e-5) return;
    this.last.set(param, value); param.setTargetAtTime(value, this.ctx.currentTime, tau);
  }

  /**
   * Every playing frame in or near a cave. `s`: depth 0..1, lungs, flow -1..1, holding, effort, panic, heart, tight, wedged, scrape, scrapePan,
   * size (metres of free space round the head), speed, posture, side, water [{ gain, open, pan, kind }], lamp, dread 0..1; `cold` 0..1 and `yaw`
   * (radians, which way the head faces) are optional. A water source is the fall unless `kind` is 'stream'; with no `kind`, the first is the fall
   * and any other a stream. Missing fields are calm.
   */
  update(dt, s) {
    const a = this.a; if (!a._ready()) return; if (this.ctx !== a.ctx) this._build(); if (this.gen || this.late.length) this._rooms();
    s ||= NONE; dt = dt > 0 ? Math.min(dt, 0.1) : 0; const depth = clamp(+s.depth || 0);
    if (depth <= 0 && this.k <= 0) { if (this.on && (this.idle += dt) > 1.5) { this.out.disconnect(); this.on = false; } return; } // outside and already faded: unplugged, the voices cost nothing
    if (!this.on) { this.out.connect(a.master); this.on = true; } this.idle = 0; this.k = depth;
    if (depth > 0 && this.asked !== this.ctx) this._load();
    if (this.pend.length) this.pend = this.pend.filter(([name, to, rate]) => !(this.bank.has(`${name}-loop`) && this._loop(name, to, rate)));
    // the valley goes first: a body's length of rock is enough to lose it. Written every frame, as leaving is often chosen while sound is asleep;
    // the last step back is a whole one, or the game's own smoothing would call it too small to make and leave the valley a hair short
    const shut = depth < 0.02 ? 1 : (1 - depth) * (1 - depth); a._set(a.world.gain, shut, 0.3); a._set(a.send.gain, shut, 0.2); this._set(this.out.gain, depth * (2 - depth), 0.25);
    const now = this.ctx.currentTime, awake = this.ctx.state === 'running', flow = clamp(+s.flow || 0, -1, 1), effort = clamp(+s.effort || 0), panic = clamp(+s.panic || 0), tight = clamp(+s.tight || 0), wedged = !!s.wedged, hold = !!s.holding;
    const heart = clamp(+s.heart || 0), speed = Math.abs(+s.speed || 0), dread = clamp(+s.dread || 0); this.look = +s.yaw;

    // --- breath follows the lungs; the rhythm is not ours. Each time they turn, one recorded half of a breath; held, nothing at all
    const way = flow > 0.015 ? 1 : flow < -0.015 ? -1 : 0; this.span += dt; this.age[0] += dt; this.age[1] += dt;
    if (hold) { this._hush(now); this.dir = 0; } else if (way) this.rest = 0; else if (this.dir && (this.rest += dt) > 0.3) this.dir = 0; // stopped part-way: whichever way it starts again is a new breath
    if (way && way !== this.dir && !hold) {
      if (this.dir) { const k = this.dir > 0 ? 0 : 1; this.len[k] = clamp(this.span, 0.3, 3.4); this.age[k] = 0; } // how long the half just ended took: a good guess at the next of its kind
      // turned again almost at once: the breath caught, and there is no time to take another
      const soon = this.span < 0.18; this.dir = way; this.span = this.rest = 0; if (soon) this._hush(now); else if (awake && now >= this.mute) this._breathe(now, way > 0, flow, heart, clamp(0.7 * effort + 0.9 * panic), panic, tight, wedged);
    }
    this._set(this.cold, 0.25 * clamp(+s.cold || 0), 0.3);

    // --- the silence of a held breath or a wedged chest: the room falls away and the heart is what is left
    const hush = hold || wedged ? 1 : 0; this.h += (hush - this.h) * Math.min(1, dt / (hush ? 0.45 : 0.25));
    const heard = Math.max(this.h, clamp((panic - 0.5) / 0.25));
    this._set(this.room.gain, 1 - 0.9 * this.h, 0.06); this._set(this.heart, 0.28 * heard * (0.75 + 0.5 * heart), 0.15);
    if ((this.beat += dt * (58 + 67 * heart) / 60) >= 1) { this.beat %= 1; if (heard > 0.02 && awake) this._thump(heart); }

    // --- suit on rock: dragging opens the recording up; just moving leaves a trace of it
    const r = this.rub, scrape = clamp(+s.scrape || 0);
    this._set(r.g, 0.5 * scrape ** 0.8 + 0.04 * clamp(speed / 1.5), 0.05); this._set(r.f, 900 + 5000 * scrape, 0.1); this._set(r.p, clamp(+s.scrapePan || 0, -1, 1) * (s.side ? 0.45 : 0.8), 0.05);

    // --- water, through rock or in the open
    const water = s.water || DRY;
    for (let i = 0; i < 3; i++) {
      const v = this.w[i], src = water[i], g = src ? clamp(+src.gain || 0) : 0;
      if (g <= 0) { if (v.live) { v.live = false; this._set(v.g, 0, 0.3); this._set(v.drum, 0, 0.3); } continue; }
      const kind = src.kind === 'stream' || (!src.kind && i) ? 'stream' : 'fall', fall = kind === 'fall'; if (v.kind !== kind) this._pour(v, kind);
      const open = clamp(+src.open || 0), f = 85 * 2 ** (6.9 * open ** 1.25), level = g * (fall ? 0.42 - 0.22 * open : 0.35); v.live = true;
      this._set(v.f1, f, 0.3); this._set(v.f2, f * 1.4, 0.3); this._set(v.lvl, fall ? 0.68 + 0.9 * open : 1.15, 0.3); this._set(v.sub, fall ? 0.85 - 0.64 * open : 0, 0.3); this._set(v.felt, fall ? 2.7 * (1 - open) ** 3 : 0, 0.3);
      this._set(v.g, level, 0.25); this._set(v.drum, fall ? level * (0.12 + 0.5 * (1 - open) ** 1.5) : 0, 0.25); this._set(v.p, clamp(+src.pan || 0, -1, 1) * (0.2 + 0.7 * open), 0.2); // a rumble in the rock has no direction
    }

    // --- which room answers: the three returns cross-fade on the log of the free space
    const L = Math.log2(clamp(+s.size || 1, 0.15, 40)), w = this.wet; this.L += (L - this.L) * Math.min(1, dt / 0.35);
    const x = clamp((this.L + 2.2) / 2.46) * Math.PI / 2, y = clamp((this.L - 1.2) / 3.1) * Math.PI / 2, far = Math.cos(y);
    this._room(w[TIGHT], Math.cos(x)); this._room(w[PASS], Math.sin(x) * far); this._room(w[HALL], Math.sin(y));
    // the place itself: more of it the bigger it is and the further in, and less of it while the breath is held
    this._set(this.tone, (0.02 + 0.07 * clamp((this.L + 1) / 4.3)) * (1 + 0.5 * dread) * (1 - 0.6 * this.h), 0.5); this._set(this.wash, 0.1 * Math.sin(y), 0.6);

    // --- what answers. A whisper is gone the moment the listener moves or turns towards it
    const wh = this.wh; if (wh && (speed > 0.06 || Math.abs(Math.sin((this.look - wh.yaw) / 2)) > 0.05 || now > wh.end)) { wh.cut.setTargetAtTime(0, now, 0.03); try { wh.s.stop(now + 0.25); } catch { /* already over */ } this.wh = null; }
    if (!hold) { if (this.held) this.due = 1.5 + 1.2 * this._rnd(); this.held = 0; this.once = false; } else this.held += dt;
    if (awake && dread > 0.08) {
      // the breath that is not theirs: once in a long while, to someone holding their own
      if (hold && !this.once && dread > 0.7 && this.held > this.due) { this.once = true; if (now > this.spare && this._rnd() < 0.2 + (dread - 0.7)) { this.spare = now + 120 + 120 * this._rnd(); this.wait = Math.max(this.wait, 12); this._far('breath', this._rnd() < 0.5 ? -0.5 : 0.5); } }
      // the rest keep a slow clock that only dread winds: twenty to forty seconds apart at the worst, minutes apart near the mouth
      if ((this.wait -= dt * dread ** 1.15) <= 0) { if (speed > 0.6) this.wait = 2 + 3 * this._rnd(); else { this.wait = 20 + 20 * this._rnd(); this._answer(dread, speed, s.lamp === false || s.lamp === 0, hold); } }
    }
  }
  _room(w, k) { this._set(w.g, w.ready ? w.level * k : 0, 0.3); }
  /** One slice of impulse response, or one buffer handed over. A convolver gets its buffer once, before its return is ever opened; the far room takes the hall's afterwards, and no two handings-over share a frame or follow close. */
  _rooms() {
    const r = this.gen ? this.gen.next() : NONE; if (r.done) this.gen = null;
    if (r.value) { const v = this.conv[this.made++]; v.c.buffer = r.value; v.w.ready = v.last; this.lag = 20; if (v.twin) this.late.push([v.twin, r.value]); } else if (this.late.length && --this.lag <= 0) { const [c, buf] = this.late.shift(); c.buffer = buf; this.lag = 20; }
  }

  /** The current half-breath is let go: short enough not to be heard as a cut. */
  _hush(now) { const c = this.cur; if (!c) return; c.cut.setTargetAtTime(0, now, 0.03); try { c.s.stop(now + 0.25); } catch { /* already over */ } this.cur = null; }
  /**
   * One half of a breath, in or out. The take is chosen for how long this half will last (the pulse sets the pace, and the half before it is
   * the check), played a little fast or slow to fit and faded where it would overrun. A pressed chest takes less, and takes it shorter.
   */
  _breathe(now, inn, flow, heart, hard, panic, tight, wedged) {
    const k = inn ? 0 : 1, pace = (inn ? 0.42 : 0.58) * (4.4 - 2.9 * heart), seen = this.age[k] < 7 && Math.abs(Math.log(this.len[k] / pace)) < 0.4, want = seen ? 0.6 * this.len[k] + 0.4 * pace : pace; // a half that was cut short says nothing about the next
    let b = want > (inn ? 1.3 : 1.7) ? 0 : want > (inn ? 0.78 : 1.02) ? 1 : 2; if (hard > 0.55 || Math.abs(flow) > 0.8) b = Math.max(b, 1); if (panic > 0.6) b = 2; if (tight > 0.5) b = Math.min(2, b + 1);
    const kind = `breath-${inn ? 'in' : 'out'}-${MOOD[b]}`, prev = this.was.get(kind), older = this.was.get(`${kind}+`); let best = '', score = 99;
    for (let i = 1; i <= TAKES[kind]; i++) { const name = `${kind}-${i}`, buf = this.bank.get(name); if (!buf) continue; const sc = Math.abs(Math.log(buf.duration / want)) + 0.6 * Math.random() + (name === prev ? 50 : name === older ? 0.3 : 0); if (sc < score) { score = sc; best = name; } } // never the same take twice running, unless it is the only one here yet; and not readily the one before that
    this._hush(now); if (!best) return; this.was.set(`${kind}+`, prev); this.was.set(kind, best);
    const len = this.bank.get(best).duration, rate = clamp(len / want, 0.92, 1.1), fit = Math.min(len / rate, want * (inn ? 1 - 0.3 * tight : 1.06));
    this.cur = this._play(best, [0.245, 0.31, 0.38][b] * (0.8 + 0.45 * hard) * (inn ? 0.85 : 1) * (1 - 0.45 * tight) * rand(0.85, 1.1), { rate, to: this.lungs, dur: fit, fin: 0.03, fout: Math.min(0.25, fit * 0.3), cut: true });
    if (inn && wedged && Math.random() < 0.6) this._shot('creak', 0.1, { to: this.close, rate: rand(0.8, 1) }); // wedged, every breath in leans the suit on the rock
  }
  /** Lub, then a lighter dub, and the gap between them closes as the pulse rises. */
  _thump(heart) { const i = 1 + (this.pair ^= 1), rate = 1 + 0.12 * heart; this._play(`heart-lub-${i}`, 1, { to: this.heartIn, rate, delay: 0.01 }); this._play(`heart-dub-${i}`, 1, { to: this.heartIn, rate, delay: 0.31 - 0.1 * heart }); }

  // --- building blocks for one-shots. `to` is the bus; `rev` is extra send for what is far away
  _wire(node, to, pan, rev) {
    const ctx = this.ctx; if (pan) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); node = node.connect(p); }
    node.connect(to); if (rev) { const e = ctx.createGain(); e.gain.value = rev; node.connect(e).connect(this.send); }
  }
  _count(source) { this.live.add(source); source.addEventListener('ended', this._ended); this.a._count(source); }
  /**
   * One take out of the bank, or nothing if it has not arrived. `dur` ends it early behind a fade `fout` long, `fin` fades it in, `lp` dulls it;
   * with `cut` it can be let go at any moment afterwards (the handle's `cut` is the gain to close, its `end` when it would stop by itself).
   */
  _play(name, peak, { rate = 1, pan = 0, delay = 0, to = this.room, rev = 0, lp = 0, fin = 0, fout = 0.03, dur = 0, cut = false } = {}) {
    const buf = this.bank.get(name); if (!buf || this.live.size >= SHOTS || !(peak > 0)) return null;
    const ctx = this.ctx, t = ctx.currentTime + delay, s = ctx.createBufferSource(), g = ctx.createGain(), len = buf.duration / rate, end = dur > 0 ? Math.min(dur, len) : len, early = end < len - 0.01; let node = s; s.buffer = buf; s.playbackRate.value = rate;
    if (lp) { const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = lp; f.Q.value = 0.5; node = node.connect(f); }
    if (fin > 0) { g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(peak, t + fin); } else g.gain.setValueAtTime(peak, t);
    if (early) { g.gain.setValueAtTime(peak, t + Math.max(fin, end - fout)); g.gain.linearRampToValueAtTime(0, t + end); }
    node = node.connect(g); let stop = null; if (cut) { stop = ctx.createGain(); node = node.connect(stop); }
    this._wire(node, to, pan, rev); s.start(t); if (early) s.stop(t + end + 0.02); this._count(s); return { s, cut: stop && stop.gain, end: t + end };
  }
  /** Any take of a kind but the one played last. */
  _shot(kind, peak, opt, rnd = Math.random) { const n = TAKES[kind]; let i = 1 + Math.floor(rnd() * n); if (n > 1 && i === this.was.get(kind)) i = i % n + 1; this.was.set(kind, i); return this._play(`${kind}-${i}`, peak, opt); }

  /** The cave's turn. Mostly a stone, a knock, the wind; a voice only to someone standing still, and likelier in the dark or on a held breath. Never the same thing twice running. */
  _answer(dread, speed, dark, hold) {
    const still = speed < 0.06, w = { stone: 3, knock: 2.2, moan: 2, hum: dread > 0.6 ? 0.5 : 0, whisper: dread > 0.4 && still ? 0.9 * (dark ? 2.5 : 1) * (hold ? 2 : 1) : 0 }; w[this.kind] = 0;
    let sum = 0, kind = 'stone'; for (const k in w) sum += w[k];
    let x = this._rnd() * sum; for (const k in w) if ((x -= w[k]) < 0) { kind = k; break; }
    this.kind = kind; const pan = (this._rnd() < 0.5 ? -1 : 1) * (0.35 + 0.6 * this._rnd());
    if (kind === 'whisper') this._whisper(this._rnd() < 0.3 ? pan * 0.2 : pan, 6 + 10 * this._rnd()); else this._far(kind, pan);
  }
  /** Something a long way off: all of it goes down the far bus, so it is dull, faint and mostly tail. Slowed, a stone is a bigger stone further away. */
  _far(kind, pan = 0) {
    const to = this.far, r = this.rnd;
    if (kind === 'stone') this._shot('stone', 0.34, { to, pan, rate: 0.7 + 0.25 * r() }, r);
    else if (kind === 'knock') { const n = r() < 0.6 ? 2 : 3, gap = 0.9 + 0.5 * r(), rate = 0.72 + 0.2 * r(), take = 1 + Math.floor(r() * TAKES.tap); for (let i = 0; i < n; i++) this._play(`tap-${take}`, 0.2 * (1 - 0.12 * i), { to, pan, rate, delay: i * gap * (1 + 0.08 * r()) }); } // two or three, and slowly
    else if (kind === 'moan') this._shot('moan', 0.1, { to, pan, rate: 0.8 + 0.2 * r() }, r);
    else if (kind === 'hum') this._play('hum-1', 0.06, { to, pan, rate: 0.94 + 0.08 * r(), lp: 1100, fin: 0.3 });
    else if (kind === 'breath') this._shot('breath-far', 0.07, { to, pan, rate: 0.88 + 0.1 * r(), fin: 0.3 }, r);
  }
  /** A whisper, already smeared past words on the tape: to one side, or all but centred and duller for behind. Dry, so that when it is cut nothing of it is left hanging. */
  _whisper(pan = 0, dist = 8) {
    if (this.wh) return; const h = this._shot('whisper', 0.26 / (1 + Math.max(0, dist) / 10), { to: this.out, pan, rate: 0.9 + 0.1 * this._rnd(), lp: Math.abs(pan) < 0.25 ? 900 : 2200, fin: 0.4, cut: true }, this.rnd);
    if (h) this.wh = { cut: h.cut, s: h.s, yaw: this.look, end: h.end };
  }

  /**
   * One-shots: 'stroke' { posture, wet, force }, 'knock' { force }, 'bump' { force, pan }, 'gasp', 'wedge', 'free', 'shift', 'drip' { pan, dist, pool },
   * 'lamp' { on }, 'enter', 'leave'; and to place one of the cave's own answers on purpose, 'whisper' { pan, dist } and 'far' { kind: 'stone' | 'knock' | 'moan', pan }.
   * Dropped while the context sleeps: they would all sound at once on waking.
   */
  event(name, d = {}) {
    const a = this.a; if (!a._ready() || !this.on || this.ctx !== a.ctx || this.ctx.state !== 'running') return; d ||= NONE;
    const k = 0.4 + 0.6 * clamp(d.force >= 0 ? +d.force : 0.5), pan = clamp(+d.pan || 0, -1, 1), close = this.close, clear = this.clear, now = this.ctx.currentTime;
    if (name === 'stroke') {
      const wet = clamp(+d.wet || 0), flat = d.posture === 'flat', at = (this.foot = -this.foot) * (flat ? 0.3 : 0.18), rate = rand(0.9, 1.1);
      if (flat) this._shot('drag', 0.42 * k, { pan: at, rate, lp: 6000 - 3000 * wet }); // a pull: a forearm's length of suit dragged over the floor
      else if (d.posture === 'crawl' || d.posture === 'climb') this._shot('crawl', 0.4 * k, { pan: at, rate }); // a knee or the heel of a hand: the pad lands, then the grit under it
      else this._shot('boot', 0.42 * k, { pan: at, rate }); // a rubber boot on rock
      if (wet > 0.3) this._shot('mud', 0.45 * wet * k, { pan: at, rate, delay: 0.02 }); // mud lets go with a suck
    } else if (name === 'knock') { // plastic on rock: the room answers the crack, and the same blow arrives dull through the skull
      const at = rand(-0.2, 0.2), rate = rand(0.92, 1.08); if (this._shot('helmet', 0.3 * k, { to: clear, pan: at, rate, rev: 0.5 })) this._play(`helmet-${this.was.get('helmet')}`, 0.4 * k, { to: close, rate, lp: 380 });
    } else if (name === 'bump') { this._play('slap-1', 0.4 * k, { pan, rate: rand(0.7, 0.85), lp: 900 }); this._shot('cloth', 0.25 * k, { pan, rate: rand(1.1, 1.3), dur: 0.35, fout: 0.2, delay: 0.02 }); } // a shoulder or an elbow: cloth takes the blow, then drags
    else if (name === 'gasp') { this._hush(now); this.dir = 1; this.span = this.rest = 0; this._shot('breath-gasp', 0.55, { to: this.lungs }); } // the body takes the breath it was refused, and that is this breath in
    else if (name === 'wedge') { this._shot('creak', 0.45, { to: close }); this._shot('creak', 0.25, { to: close, rate: 0.85, delay: rand(0.35, 0.5) }); this._shot('cloth', 0.2, { rate: 0.9 }); } // the silence that follows is `wedged` in update()
    else if (name === 'free') { // a slither, and the first whole breath out: for a moment it stands in for the lungs, and whatever they do after that takes it over
      this._shot('drag', 0.35, { rate: 0.9 }); this._shot('cloth', 0.25, { delay: 0.1 }); this._hush(now); this.mute = now + 1.3; this.cur = this._shot('breath-sigh', 0.3, { to: this.lungs, delay: 0.2, fin: 0.05, cut: true });
    } else if (name === 'drip') { // far drops are mostly room; a pool rings as its bubble closes, bare rock only ticks
      const dist = Math.max(0, +d.dist || 4), near = 1 / (1 + dist / 4), rev = Math.min(3, dist / 4);
      this._shot(d.pool ? 'drip-pool' : 'drip-rock', (d.pool ? 0.38 : 0.45) * near, { to: clear, pan, rev, rate: rand(0.85, 1.2) });
    } else if (name === 'lamp') { this._play('lamp-1', 0.3, { to: close }); if (d.on) this._play('lamp-2', 0.2, { to: close, delay: 0.05 }); } // the switch on the helmet, and its second click as it comes on
    else if (name === 'enter' || name === 'leave') { this.h = 0; this._shot('cloth', 0.22); } // the kit shifts as the body folds or unfolds
    else if (name === 'shift') this._shot('cloth', 0.16, { rate: rand(0.95, 1.15) });
    else if (name === 'whisper') { this._whisper(pan, +d.dist || 8); this.wait = Math.max(this.wait, 12); } // placed on purpose: the cave's own clock stands back for it
    else if (name === 'far') { this._far(d.kind === 'knock' || d.kind === 'moan' ? d.kind : 'stone', pan); this.wait = Math.max(this.wait, 12); }
  }

  _drop() {
    if (!this.out) return; const stop = s => { try { s.stop(); } catch { /* never started, or its context has gone */ } };
    this.src.forEach(stop); this.live.forEach(stop); this.live.clear(); for (const n of this.all) n.disconnect(); this.out = null; this.gen = null; this.on = false; this.cur = this.wh = null;
  }
  /** Everything of ours stops, the recordings are let go, and the valley is given back. */
  dispose() { const a = this.a; this._drop(); if (this.ctx && this.ctx === a.ctx) { a._set(a.world.gain, 1, 0.1); a._set(a.send.gain, 1, 0.1); } this.ctx = this.asked = null; this.bank.clear(); this.k = 0; }
}
