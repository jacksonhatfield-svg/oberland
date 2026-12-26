// The sound of going underground. The valley is shut out by depth and a bus of its own takes over: breath close inside the
// helmet, cloth and rubber on rock, drips, water heard through the rock long before it is seen, and three rooms of reverb that
// tell the size of the space. Nothing is downloaded and there is no music: noise, a few oscillators, and impulses made here.
const clamp = (x, a = 0, b = 1) => (x < a ? a : x > b ? b : x), rand = (a, b) => a + Math.random() * (b - a);
const SHOTS = 24; // one-shots sounding or waiting; more than this are dropped
const SLICE = 12000; // samples of impulse response made per frame: building the rooms is spread thin enough never to cost a frame
const NONE = {}, DRY = [];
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
  /** `audio` is the game's GameAudio. Nothing is made until there is a context and a first frame underground or near it. */
  constructor(audio) { this.a = audio; this.ctx = null; this.out = null; this.on = false; this.k = 0; this.idle = 0; this.h = 0; this.beat = 0; this.L = 0; this.inhale = false; this.top = 0; this.foot = 1; this.live = new Set(); this._ended = e => this.live.delete(e.target); }

  /** Every continuous voice, made once and steered afterwards. */
  _build() {
    this._drop(); const a = this.a, ctx = (this.ctx = a.ctx), all = (this.all = []), keep = n => (all.push(n), n); this.last = new Map(); this.src = [];
    const gain = (v, to) => { const g = keep(ctx.createGain()); g.gain.value = v; if (to) g.connect(to); return g; };
    const filter = (type, f, q, to, db = 0) => { const b = keep(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; b.connect(to); return b; };
    const side = to => { const p = keep(ctx.createStereoPanner()); p.connect(to); return p; };
    const loop = (kind, rate = 1) => { const s = keep(ctx.createBufferSource()); s.buffer = a.buf[kind]; s.loop = true; s.playbackRate.value = rate; s.start(0, Math.random() * 2); this.src.push(s); return s; };
    const feed = (src, ...to) => { for (const n of to) src.connect(n); };

    // --- buses. `room` is what the silence of a held breath takes away; `clear` carries drips and the helmet, with the top end the master's shelf will remove put back first
    const out = (this.out = gain(0)), send = (this.send = gain(1)); this.on = false;
    this.conv = []; this.wet = ROOMS.map(r => {
      const g = gain(0, out), w = { g: g.gain, level: r.wet, ready: false }, cut = r.cut || 1, len = Math.ceil(span(r, ctx.sampleRate) / cut) / ctx.sampleRate;
      for (let i = 0; i < cut; i++) { const c = keep(ctx.createConvolver()); c.normalize = false; c.connect(g); this.conv.push({ c, w, last: i === cut - 1 }); if (i) { const wait = keep(ctx.createDelay(i * len + 0.1)); wait.delayTime.value = i * len; send.connect(wait).connect(c); } else send.connect(c); } // a later part is the same room, heard late
      return w;
    });
    this.gen = rooms(ctx); this.made = 0;
    const room = (this.room = gain(1, out)), clear = (this.clear = filter('highshelf', 5200, 0.7, out, 5)); room.connect(send); clear.connect(send);
    // what is inside the helmet stays dry: one reflection off the shell, near enough to colour the breath and not to answer it, and nothing of the cave
    const close = (this.close = gain(1, out)), shell = keep(ctx.createDelay(0.05)); shell.delayTime.value = 0.0035; close.connect(shell).connect(filter('lowpass', 2600, 0.5, gain(0.3, out)));

    // --- breath: one noise through two mouths. In is narrow and high, out is open and lower with the chest behind it
    const pink = loop('pink'), brown = loop('brown'), white = loop('white');
    const gin = gain(0, close), gex = gain(0, close), gchest = gain(0, close), gair = gain(0, close), gcatch = gain(0, close);
    const in1 = filter('bandpass', 1100, 1.4, gin), in2 = filter('bandpass', 2600, 2, gain(0.8, gin)), ex1 = filter('bandpass', 480, 1.2, gex), ex2 = filter('bandpass', 1500, 1.6, gain(0.6, gex));
    const air = filter('bandpass', 3600, 0.5, gair); feed(pink, in1, in2, ex1, ex2, filter('bandpass', 330, 3, gcatch)); brown.connect(filter('bandpass', 180, 1.6, gchest)); white.connect(air);
    const shiver = keep(ctx.createOscillator()), cold = gain(0); shiver.frequency.value = 8; shiver.connect(cold); feed(cold, gin.gain, gex.gain); shiver.start(); this.src.push(shiver);
    // air is never smooth: a slow random wobble on both, and a narrow wet resonance of the mouth that only shows as a breath out runs down
    const turb = loop('white', 0.001), tin = gain(0), tex = gain(0), tspit = gain(0), gspit = gain(0, close), spit = filter('bandpass', 2400, 7, gspit); feed(turb, tin, tex, tspit); tin.connect(gin.gain); tex.connect(gex.gain); tspit.connect(gspit.gain); pink.connect(spit);
    this.b = { in: gin.gain, ex: gex.gain, chest: gchest.gain, air: gair.gain, catch: gcatch.gain, cold: cold.gain, in1, in2, ex1, airF: air.frequency, tin: tin.gain, tex: tex.gain, spit: gspit.gain, tspit: tspit.gain, spitF: spit.frequency };

    // --- heart: one low oscillator, opened twice a beat. The fundamental is for headphones; partials three to five (150-300 Hz) are the knock small speakers can give
    const pulse = keep(ctx.createOscillator()), he = gain(0), hg = gain(0, out); pulse.setPeriodicWave(ctx.createPeriodicWave(new Float32Array(6), new Float32Array([0, 1, 0.5, 0.5, 0.42, 0.25]), { disableNormalization: true })); pulse.frequency.value = 50;
    pulse.connect(he).connect(filter('lowpass', 340, 0.5, hg)); pulse.start(); this.src.push(pulse); this.heart = { e: he.gain, f: pulse.frequency, g: hg.gain };

    // --- oversuit on rock: a band of hiss that rises with pressure, a duller rub under it, both broken up by a slow random wobble (noise played very slowly)
    const sp = side(room), gs = gain(0, sp), gc = gain(0, sp), sf = filter('bandpass', 1100, 0.9, gs), grit = gain(0); loop('pink').connect(sf); loop('brown').connect(filter('bandpass', 320, 0.8, gc)); loop('white', 0.004).connect(grit); grit.connect(gs.gain);
    this.rub = { g: gs.gain, cloth: gc.gain, f: sf.frequency, grit: grit.gain, p: sp.pan };

    // --- water: each source is one voice whose top opens as the rock between thins. Shut, it is a drumming below 120 Hz, with a faint band
    // at 150-300 Hz drumming along: that is all of it a laptop can play
    this.w = [0, 1, 2].map(() => {
      const g = gain(0, room), p = side(g), lp2 = filter('lowpass', 120, 0.5, filter('highpass', 30, 0.7, p)), lp1 = filter('lowpass', 85, 0.6, lp2), lo = gain(1, lp1), mid = gain(0.15, lp1), spray = gain(0, p), felt = gain(0, p), drum = gain(0), body = loop('pink');
      loop('brown').connect(lo); body.connect(mid); body.connect(filter('bandpass', 210, 1.2, filter('lowpass', 330, 0.5, felt))); loop('white').connect(filter('highpass', 2400, 0.5, spray)); loop('white', 0.0003).connect(drum); drum.connect(g.gain); // `felt` is not fed by the brown: one noise through two filters would cancel where they meet
      return { g: g.gain, p: p.pan, f1: lp1.frequency, f2: lp2.frequency, lo: lo.gain, mid: mid.gain, spray: spray.gain, felt: felt.gain, drum: drum.gain, live: false };
    });
  }

  /** Our own params glide like the shared ones, but are remembered here so that nothing of ours outlives us in the game's map. */
  _set(param, value, tau = 0.08) {
    const was = this.last.get(param); if (was !== undefined && Math.abs(value - was) <= Math.abs(was) * 0.012 + 1e-5) return;
    this.last.set(param, value); param.setTargetAtTime(value, this.ctx.currentTime, tau);
  }

  /**
   * Every playing frame in or near a cave. `s`: depth 0..1, lungs, flow -1..1, holding, effort, panic, heart, tight, wedged, scrape, scrapePan,
   * size (metres of free space round the head), speed, posture, side, water [{ gain, open, pan }], lamp; `cold` 0..1 is optional. Missing fields are calm.
   */
  update(dt, s) {
    const a = this.a; if (!a._ready()) return; if (this.ctx !== a.ctx) this._build(); if (this.gen) this._rooms();
    s ||= NONE; dt = dt > 0 ? Math.min(dt, 0.1) : 0; const depth = clamp(+s.depth || 0);
    if (depth <= 0 && this.k <= 0) { if (this.on && (this.idle += dt) > 1.5) { this.out.disconnect(); this.on = false; } return; } // outside and already faded: unplugged, the voices cost nothing
    if (!this.on) { this.out.connect(a.master); this.on = true; } this.idle = 0; this.k = depth;
    // the valley goes first: a body's length of rock is enough to lose it. Written every frame, as leaving is often chosen while sound is asleep;
    // the last step back is a whole one, or the game's own smoothing would call it too small to make and leave the valley a hair short
    const shut = depth < 0.02 ? 1 : (1 - depth) * (1 - depth); a._set(a.world.gain, shut, 0.3); a._set(a.send.gain, shut, 0.2); this._set(this.out.gain, depth * (2 - depth), 0.25);
    const now = this.ctx.currentTime, awake = this.ctx.state === 'running', flow = clamp(+s.flow || 0, -1, 1), effort = clamp(+s.effort || 0), panic = clamp(+s.panic || 0), tight = clamp(+s.tight || 0), wedged = !!s.wedged, hold = !!s.holding;

    // --- breath follows the lungs; the rhythm is not ours. A pressed chest takes less, through a narrower throat, and the in-breath stops short
    const b = this.b, hard = clamp(0.7 * effort + 0.9 * panic), inn = flow > 0 ? flow ** 0.6 : 0, ex = flow < 0 ? (-flow) ** 0.6 : 0, loud = 0.65 + 0.65 * hard, any = inn + ex, empty = (1 - clamp(s.lungs >= 0 ? +s.lungs : 0.6)) ** 2; // the end of a long breath out is thin: the chest has nothing left behind it
    const gi = 0.42 * inn * loud * (1 - 0.4 * tight), ge = 0.46 * ex * loud; if (ex > this.top) this.top = ex; else if (ex <= 0) this.top = 0;
    const late = ex > 0 ? Math.max(1 - ex / this.top, clamp(empty * 1.6 - 0.6)) : 0, wet = 0.5 * ex * late * loud; // how far this breath out has run down, by its flow or by the lungs
    this._set(b.in, gi, 0.045 - 0.025 * tight); this._set(b.tin, 0.3 * gi, 0.05); this._set(b.ex, ge, 0.05); this._set(b.tex, 0.3 * ge, 0.05); this._set(b.spit, wet, 0.05); this._set(b.tspit, 0.8 * wet, 0.05); this._set(b.spitF, 2400 - 600 * late, 0.1);
    this._set(b.chest, 0.3 * ex * (0.5 + 0.5 * hard) * (1 - 0.5 * tight) * (1 - 0.7 * empty), 0.06);
    this._set(b.air, 0.3 * any * any * (0.1 + hard), 0.04); this._set(b.airF, inn > 0 ? 4200 : 2900, 0.05); this._set(b.cold, 0.08 * clamp(+s.cold || 0) * any, 0.1);
    this._set(b.in1.frequency, 1100 * (1 + 0.28 * tight + 0.12 * panic), 0.1); this._set(b.in2.frequency, 2600 * (1 + 0.22 * tight + 0.1 * panic), 0.1); this._set(b.in1.Q, 1.4 + 2.2 * tight, 0.1); this._set(b.ex1.frequency, 480 + 260 * hard + 240 * empty, 0.1);
    if (inn > 0.3) { if (!this.inhale && wedged && awake && Math.random() < 0.6) this._creak(0.35); this.inhale = true; } // wedged, every breath in leans the suit on the rock
    else if (this.inhale && inn < 0.12) { this.inhale = false; if (tight > 0.35 && awake) a._env(b.catch, now, 0.2 * tight, 0.004, 0.06); }

    // --- the silence of a held breath or a wedged chest: the room falls away and the heart is what is left
    const hush = hold || wedged ? 1 : 0, heart = clamp(+s.heart || 0); this.h += (hush - this.h) * Math.min(1, dt / (hush ? 0.45 : 0.25));
    const heard = Math.max(this.h, clamp((panic - 0.5) / 0.25));
    this._set(this.room.gain, 1 - 0.9 * this.h, 0.06); this._set(this.heart.g, 0.125 * heard * (0.75 + 0.5 * heart), 0.15);
    if ((this.beat += dt * (58 + 67 * heart) / 60) >= 1) { this.beat %= 1; if (heard > 0.02 && awake) this._thump(now + 0.01, heart); }

    // --- suit on rock
    const r = this.rub, scrape = clamp(+s.scrape || 0), low = s.posture === 'flat' ? 1 : s.posture === 'crawl' ? 0.5 : 0, drag = 0.22 * scrape ** 0.8;
    this._set(r.g, drag, 0.04); this._set(r.grit, 0.65 * drag, 0.04); this._set(r.f, 900 + 1500 * scrape, 0.08); this._set(r.cloth, 0.3 * scrape * (0.6 + 0.6 * low) + 0.035 * clamp((+s.speed || 0) / 1.5), 0.06); this._set(r.p, clamp(+s.scrapePan || 0, -1, 1) * (s.side ? 0.45 : 0.8), 0.05);

    // --- water, through rock or in the open
    const water = s.water || DRY;
    for (let i = 0; i < 3; i++) {
      const v = this.w[i], src = water[i], g = src ? clamp(+src.gain || 0) : 0;
      if (g <= 0) { if (v.live) { v.live = false; this._set(v.g, 0, 0.3); this._set(v.spray, 0, 0.3); this._set(v.drum, 0, 0.3); } continue; }
      const open = clamp(+src.open || 0), f = 85 * 2 ** (6.9 * open ** 1.25), level = g * (0.42 - 0.22 * open); v.live = true;
      this._set(v.f1, f, 0.3); this._set(v.f2, f * 1.4, 0.3); this._set(v.lo, 1 - 0.7 * open, 0.3); this._set(v.mid, 0.15 + 0.85 * open, 0.3);
      this._set(v.g, level, 0.25); this._set(v.drum, level * (0.12 + 0.5 * (1 - open) ** 1.5), 0.25); this._set(v.spray, 0.5 * open ** 4, 0.3); this._set(v.felt, 1.1 * (1 - open) ** 3, 0.3); this._set(v.p, clamp(+src.pan || 0, -1, 1) * (0.2 + 0.7 * open), 0.2); // a rumble in the rock has no direction
    }

    // --- which room answers: the three returns cross-fade on the log of the free space
    const L = Math.log2(clamp(+s.size || 1, 0.15, 40)), w = this.wet; this.L += (L - this.L) * Math.min(1, dt / 0.35);
    const x = clamp((this.L + 2.2) / 2.46) * Math.PI / 2, y = clamp((this.L - 1.2) / 3.1) * Math.PI / 2, far = Math.cos(y);
    this._room(w[TIGHT], Math.cos(x)); this._room(w[PASS], Math.sin(x) * far); this._room(w[HALL], Math.sin(y));
  }
  _room(w, k) { this._set(w.g, w.ready ? w.level * k : 0, 0.3); }
  /** One slice of impulse response. A convolver gets its buffer once, before its return is ever opened. */
  _rooms() { const r = this.gen.next(); if (r.done) this.gen = null; else if (r.value) { const v = this.conv[this.made++]; v.c.buffer = r.value; v.w.ready = v.last; } }

  /** Lub, then a lighter dub; the pitch sags inside each, which is what makes it a thump and not a tone. */
  _thump(t, heart) {
    const { e, f } = this.heart, gap = 0.3 - 0.1 * heart;
    e.setTargetAtTime(1, t, 0.006); e.setTargetAtTime(0, t + 0.02, 0.05); f.setValueAtTime(64, t); f.exponentialRampToValueAtTime(46, t + 0.1);
    e.setTargetAtTime(0.6, t + gap, 0.005); e.setTargetAtTime(0, t + gap + 0.016, 0.04); f.setValueAtTime(72, t + gap); f.exponentialRampToValueAtTime(52, t + gap + 0.08);
  }

  // --- building blocks for one-shots. `to` is the bus; `rev` is extra send for what is far away
  _wire(node, to, pan, rev) {
    const ctx = this.ctx; if (pan) { const p = ctx.createStereoPanner(); p.pan.value = clamp(pan, -1, 1); node = node.connect(p); }
    node.connect(to); if (rev) { const e = ctx.createGain(); e.gain.value = rev; node.connect(e).connect(this.send); }
  }
  _count(source) { this.live.add(source); source.addEventListener('ended', this._ended); this.a._count(source); }
  _noise(kind, type, f0, f1, peak, attack, decay, { q = 0.7, pan = 0, delay = 0, to = this.room, rev = 0 } = {}) {
    if (this.live.size >= SHOTS) return;
    const a = this.a, ctx = this.ctx, t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = a.buf[kind]; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + attack + decay);
    a._env(g.gain, t, peak, attack, decay); s.connect(f).connect(g); this._wire(g, to, pan, rev); s.start(t, Math.random() * 2, attack + decay + 0.05); this._count(s);
  }
  _tone(type, f0, f1, peak, attack, decay, { pan = 0, delay = 0, to = this.room, rev = 0, bend = decay, q = 0, at = 0 } = {}) {
    if (this.live.size >= SHOTS) return;
    const a = this.a, ctx = this.ctx, t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + attack + bend);
    a._env(g.gain, t, peak, attack, decay); if (q) { const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = at; f.Q.value = q; o.connect(f).connect(g); } else o.connect(g);
    this._wire(g, to, pan, rev); o.start(t); o.stop(t + attack + decay + 0.05); this._count(o);
  }
  /** Loaded cloth letting go in jerks: a slow sawtooth is a run of ticks, and a narrow band makes each one a fibre. */
  _creak(k, delay = 0) {
    const f = rand(700, 950); this._tone('sawtooth', rand(30, 38), rand(17, 22), 0.5 * k, 0.05, rand(0.3, 0.45), { q: 6, at: f, to: this.close, delay });
    this._noise('pink', 'bandpass', f * 0.6, f * 0.45, 0.1 * k, 0.06, 0.35, { q: 2, to: this.close, delay });
  }
  _grit(n, peak, pan, dry = 1) { for (let i = 0; i < n; i++) this._noise('white', 'bandpass', rand(2200, 4800), rand(1500, 2500), rand(0.4, 1) * peak * dry, 0.002, rand(0.012, 0.03), { q: 3, pan, delay: 0.02 + i * rand(0.02, 0.05) }); }

  /**
   * One-shots: 'stroke' { posture, wet, force }, 'knock' { force }, 'bump' { force, pan }, 'gasp', 'wedge', 'free',
   * 'drip' { pan, dist, pool }, 'lamp' { on }, 'enter', 'leave'. Dropped while the context sleeps: they would all sound at once on waking.
   */
  event(name, d = {}) {
    const a = this.a; if (!a._ready() || !this.on || this.ctx !== a.ctx || this.ctx.state !== 'running') return; d ||= NONE;
    const k = 0.4 + 0.6 * clamp(d.force >= 0 ? +d.force : 0.5), pan = clamp(+d.pan || 0, -1, 1), close = this.close, clear = this.clear;
    if (name === 'stroke') {
      const wet = clamp(+d.wet || 0), dry = 1 - 0.7 * wet, at = (this.foot = -this.foot) * (d.posture === 'flat' ? 0.3 : 0.18);
      if (d.posture === 'flat') { // a pull: a forearm's length of suit dragged over the floor
        this._noise('pink', 'bandpass', 600, 1300, 0.16 * k, 0.09, 0.3, { q: 0.8, pan: at }); this._noise('brown', 'lowpass', 260, 140, 0.28 * k, 0.05, 0.25, { pan: at }); this._grit(2, 0.05 * k, at, dry);
      } else if (d.posture === 'crawl') { // a knee or the heel of a hand: the pad lands, then the grit under it
        this._tone('sine', 105, 62, 0.2 * k, 0.004, 0.09, { pan: at }); this._noise('brown', 'lowpass', 520, 180, 0.2 * k, 0.004, 0.08, { pan: at }); this._grit(2, 0.06 * k, at, dry);
      } else { // a rubber boot on rock
        this._noise('brown', 'lowpass', 420, 130, 0.32 * k, 0.005, 0.1, { pan: at }); this._noise('pink', 'bandpass', 1400, 800, 0.1 * k, 0.004, 0.05, { q: 1, pan: at }); this._grit(3, 0.07 * k, at, dry);
      }
      if (wet > 0.3) { this._noise('pink', 'bandpass', 300, 900, 0.3 * wet * k, 0.03, 0.11, { q: 3.5, pan: at, delay: 0.02 }); this._noise('white', 'bandpass', 2600, 1500, 0.06 * wet * k, 0.004, 0.06, { q: 1, pan: at, delay: 0.05 }); } // mud lets go with a suck
    } else if (name === 'knock') { // plastic on rock: the click, two modes of the shell, and the thud that arrives through the skull. The room answers the click
      const at = rand(-0.2, 0.2); this._noise('white', 'highpass', 2600, 1800, 0.28 * k, 0.001, 0.012, { to: clear, pan: at, rev: 0.5 });
      this._tone('sine', 900, 880, 0.16 * k, 0.001, 0.07, { to: clear, pan: at }); this._tone('sine', 1700, 1680, 0.1 * k, 0.001, 0.04, { to: clear, pan: at }); this._noise('brown', 'lowpass', 300, 120, 0.25 * k, 0.002, 0.05, { to: close });
    } else if (name === 'bump') { // a shoulder or an elbow: cloth takes the blow, then drags
      this._noise('brown', 'lowpass', 340, 110, 0.45 * k, 0.006, 0.09, { pan }); this._noise('pink', 'bandpass', 1300, 700, 0.14 * k, 0.01, 0.13, { q: 0.9, pan, delay: 0.03 });
    } else if (name === 'gasp') { // the body takes the breath it was refused
      this._noise('pink', 'bandpass', 900, 2300, 0.5, 0.035, 0.24, { q: 1.8, to: close }); this._noise('pink', 'bandpass', 600, 1250, 0.24, 0.03, 0.2, { q: 2.2, to: close }); this._noise('white', 'bandpass', 2600, 4300, 0.14, 0.03, 0.2, { q: 0.8, to: close });
    } else if (name === 'wedge') { this._creak(1); this._creak(0.5, rand(0.35, 0.5)); } // the silence that follows is `wedged` in update()
    else if (name === 'free') { // a slither, and the first whole breath out
      this._noise('pink', 'bandpass', 500, 1700, 0.24, 0.12, 0.35, { q: 0.8 }); this._noise('brown', 'lowpass', 320, 150, 0.3, 0.08, 0.3);
      this._noise('pink', 'bandpass', 560, 430, 0.3, 0.14, 0.7, { q: 1.2, to: close, delay: 0.3 }); this._noise('pink', 'bandpass', 1500, 1150, 0.14, 0.14, 0.6, { q: 1.6, to: close, delay: 0.3 });
    } else if (name === 'drip') { // far drops are mostly room; a pool rings as its bubble closes, bare rock only ticks
      const dist = Math.max(0, +d.dist || 4), near = 1 / (1 + dist / 4), rev = Math.min(3, dist / 4), j = rand(0.88, 1.14);
      if (d.pool) { this._tone('sine', 1400 * j, 2600 * j, 0.32 * near, 0.003, 0.05, { bend: 0.032, pan, to: clear, rev }); this._noise('white', 'bandpass', 3200, 2200, 0.05 * near, 0.001, 0.01, { q: 1, pan, to: clear, rev }); this._tone('sine', 760 * j, 1250 * j, 0.08 * near, 0.004, 0.04, { delay: 0.05, pan, to: clear, rev }); }
      else { this._noise('white', 'bandpass', 3500 * j, 3000 * j, 0.55 * near, 0.001, 0.02, { q: 3, pan, to: clear, rev }); this._tone('sine', 3500 * j, 3300 * j, 0.2 * near, 0.001, 0.02, { pan, to: clear, rev }); }
    } else if (name === 'lamp') { // a rubber-booted switch on the helmet: the detent, and a second click when it comes on
      this._noise('white', 'bandpass', 2400, 1800, 0.14, 0.001, 0.008, { q: 2, to: close }); this._tone('sine', 320, 240, 0.09, 0.001, 0.02, { to: close }); if (d.on) this._noise('white', 'bandpass', 3100, 2400, 0.08, 0.001, 0.006, { q: 2, to: close, delay: 0.035 });
    } else if (name === 'enter' || name === 'leave') { this.h = 0; this._noise('pink', 'bandpass', 700, 1100, 0.07, 0.08, 0.25, { q: 0.7 }); } // the kit shifts as the body folds or unfolds
  }

  _drop() {
    if (!this.out) return; const stop = s => { try { s.stop(); } catch { /* never started, or its context has gone */ } };
    this.src.forEach(stop); this.live.forEach(stop); this.live.clear(); for (const n of this.all) n.disconnect(); this.out = null; this.gen = null; this.on = false;
  }
  /** Everything of ours stops, and the valley is given back. */
  dispose() { const a = this.a; this._drop(); if (this.ctx && this.ctx === a.ctx) { a._set(a.world.gain, 1, 0.1); a._set(a.send.gain, 1, 0.1); } this.ctx = null; this.k = 0; }
}
