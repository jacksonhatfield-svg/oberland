// The sound of Supersonic. It has a bus of its own beside the world's, so the world can be held back: for the breath before the bang, and for the thin air of top speed.
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x)), rand = (a, b) => a + Math.random() * (b - a);

export class HeroSound {
  constructor(audio, world) { this.audio = audio; this.world = world; this.hush = 0; this.level = -1; this.was = false; }

  /** The voices, made the first time they are needed: sound may only start after a click. */
  _build() {
    const a = this.audio, ctx = a.ctx, out = (this.out = ctx.createGain()); out.gain.value = 0; out.connect(a.master);
    const loop = (kind, type, f, q) => { const s = ctx.createBufferSource(), b = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = a.buf[kind]; s.loop = true; b.type = type; b.frequency.value = f; b.Q.value = q; g.gain.value = 0; s.connect(b).connect(g).connect(out); s.start(0, Math.random() * 2); return { s, f: b.frequency, g: g.gain }; };
    this.v = { rumble: loop('brown', 'lowpass', 60, 1.2), stir: loop('pink', 'bandpass', 420, 0.6), body: loop('pink', 'lowpass', 500, 0.5), thin: loop('white', 'bandpass', 2400, 0.7), cloth: loop('brown', 'bandpass', 210, 1.4) };
    const o = (this.osc = ctx.createOscillator()), g = ctx.createGain(); o.frequency.value = 32; g.gain.value = 0; o.connect(g).connect(out); o.start(); this.v.hum = { s: o, f: o.frequency, g: g.gain };
    const beat = (this.beat = ctx.createOscillator()), depth = (this.depth = ctx.createGain()); beat.frequency.value = 13; depth.gain.value = 0; beat.connect(depth).connect(this.v.cloth.g); beat.start();
  }

  _noise(kind, type, f0, f1, peak, attack, decay, { q = 0.7, pan = 0, echo = 0, delay = 0 } = {}) {
    const a = this.audio, ctx = a.ctx, t = ctx.currentTime + delay, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner(); s.buffer = a.buf[kind]; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + attack + decay); p.pan.value = pan;
    a._env(g.gain, t, peak, attack, decay); s.connect(f).connect(g).connect(p).connect(this.out); a._echo(p, echo); s.start(t, Math.random() * 2, attack + decay + 0.05); a._count(s);
  }
  _drop(f0, f1, peak, attack, decay, { delay = 0, echo = 0, bend = decay } = {}) {
    const a = this.audio, ctx = a.ctx, t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + attack + bend); a._env(g.gain, t, peak, attack, decay); o.connect(g).connect(this.out); a._echo(g, echo); o.start(t); o.stop(t + attack + decay + 0.05); a._count(o);
  }

  hear(e) {
    if (!this.audio._ready()) return; if (!this.out) this._build(); const w = clamp(e.power ?? 0.5), white = this.world.terrain.snowAt(e.x, e.z, e.y) > 0.3;
    if (e.what === 'draw') this.hush = 0.42; // everything goes quiet: he has drawn breath
    else if (e.what === 'full') this._drop(48, 30, 0.35, 0.02, 0.5);
    else if (e.what === 'lift') { this._noise('pink', 'bandpass', 260, 900, 0.22, 0.05, 0.45, { q: 0.6 }); this._noise('brown', 'lowpass', 200, 70, 0.3, 0.02, 0.3); }
    else if (e.what === 'launch') { // the ground gives way, then the air closes behind him
      this._drop(105, 27, 0.75 * (0.5 + 0.5 * w), 0.004, 0.75, { echo: 0.3, bend: 0.3 }); this._noise('brown', 'lowpass', 900, 70, 0.9 * (0.5 + 0.5 * w), 0.004, 0.7, { echo: 0.4 }); this._noise('white', 'highpass', 1800, 700, 0.16, 0.002, 0.16); this._crumble(6 + 8 * w, 0.35, white); this._noise('pink', 'bandpass', 500, 2600, 0.45, 0.06, 0.8, { q: 0.5, delay: 0.03, echo: 0.2 }); this.hush = 0.22;
    } else if (e.what === 'boom') { // two cracks close together, front and tail of the shock, then the valley answers from both walls
      this.hush = 0; for (const [d, k] of [[0, 1], [0.085, 0.8]]) { this._noise('white', 'lowpass', 5200, 260, 0.55 * k, 0.001, 0.16, { delay: d, echo: 0.55 }); this._drop(120, 24, 0.85 * k, 0.002, 0.65, { delay: d, echo: 0.3, bend: 0.22 }); this._noise('brown', 'lowpass', 700, 50, 0.95 * k, 0.002, 0.9, { delay: d, echo: 0.6 }); }
      let far = 0.75; for (let i = 0; i < 5; i++) { this._noise('brown', 'lowpass', 420 - i * 60, 45, 0.5 * 0.68 ** i, 0.05 + i * 0.03, 0.9 + i * 0.25, { delay: far, pan: (i % 2 ? 1 : -1) * rand(0.45, 0.85), echo: 0.5 }); far += rand(0.5, 0.95); }
    } else if (e.what === 'stop') { this._noise('pink', 'bandpass', 2200, 180, 0.4 * clamp(e.speed / 500, 0.3), 0.02, 0.65, { q: 0.5, echo: 0.35 }); this._drop(90, 34, 0.4 * clamp(e.speed / 700, 0.2), 0.01, 0.5, { echo: 0.2 }); }
    else if (e.what === 'impact' || e.what === 'touchdown') { const k = e.what === 'impact' ? 0.65 + 0.35 * w : 0.4 + 0.35 * w; this._drop(95, 25, 0.9 * k, 0.003, 0.7, { echo: 0.35, bend: 0.2 }); this._noise('brown', 'lowpass', 1100, 60, k, 0.003, 0.65, { echo: 0.5 }); if (e.what === 'impact') this._noise('pink', 'bandpass', 1500, 300, 0.4 * k, 0.002, 0.3, { q: 0.5, echo: 0.3 }); this._crumble(5 + 12 * w, 0.4 * k, white); }
    else if (e.what === 'skim') this._noise(white ? 'white' : 'pink', 'bandpass', white ? 1500 : 700, 400, 0.3, 0.01, 0.5, { q: 0.5 });
    else if (e.what === 'sling') this._noise('pink', 'bandpass', 380, 1500, 0.35, 0.2, 0.6, { q: 0.9, echo: 0.4 });
  }
  /** Stones, or packed snow, coming down again. */
  _crumble(n, peak, white) { for (let i = 0; i < n; i++) this._noise(white ? 'pink' : 'brown', 'bandpass', rand(260, 1100), rand(140, 300), peak * rand(0.15, 0.6), 0.003, rand(0.04, 0.12), { q: 1.6, pan: rand(-0.6, 0.6), delay: 0.12 + (i / n) ** 1.3 * rand(0.7, 1.5) }); }

  /** `v` m/s, `agl` metres above the ground. */
  update(dt, on, v, agl, vis) {
    const a = this.audio; if (!on && !this.was || !a._ready()) return; if (!this.out) this._build(); this.was = on; this.hush = Math.max(0, this.hush - dt);
    const set = (p, x, tau) => a._set(p, x, tau), w = vis.pose === 'heroGather' && on ? clamp(vis.tuck) : 0, quiet = this.hush > 0 ? 1 : 0, top = clamp((v - 330) / 700), some = clamp(v / 240), low = on ? clamp(1 - agl / 60) * some : 0, { rumble, stir, body, thin, cloth, hum } = this.v;
    set(this.out.gain, on ? 1 : 0, on ? 0.03 : 0.5); set(a.world.gain, !on ? 1 : quiet ? 0.06 : 1 - 0.55 * w - 0.82 * clamp((v - 90) / 260), quiet ? 0.035 : 0.18); // the usual wind stops growing long before he does
    set(hum.g, 0.42 * w * w, 0.06); set(hum.f, 28 + 16 * w, 0.1); set(rumble.g, 0.85 * w + 0.4 * low, 0.08); set(rumble.f, 48 + 60 * w + 90 * low, 0.1); set(stir.g, 0.1 * w, 0.1); set(stir.f, 300 + 700 * w, 0.1);
    const air = quiet ? 0.1 : 1; set(body.g, on ? 0.5 * some ** 1.4 * (1 - 0.72 * top) * air : 0, quiet ? 0.03 : 0.1); set(body.f, 260 + 900 * some + 500 * top, 0.1); set(thin.g, on ? (0.045 * some + 0.075 * top) * air : 0, quiet ? 0.03 : 0.12); set(thin.f, 1500 + 1600 * some + 2600 * top, 0.12);
    const flap = on ? 0.16 * clamp((v - 8) / 60) * (1 - 0.75 * top) * air : 0; set(cloth.g, flap, 0.08); set(this.depth.gain, flap * 0.7, 0.08); set(this.beat.frequency, 7 + 13 * some, 0.2);
  }
  dispose() { if (!this.out) return; for (const v of Object.values(this.v)) v.s.stop(); this.beat.stop(); this.out.disconnect(); }
}
