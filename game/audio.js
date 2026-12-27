// All sound is made here from filtered noise and a few oscillators: nothing to download. Continuous voices (wind, snow under
// the edges, water, canopy) follow the rider every frame; events add short one-shots. Everything passes a soft top end, a
// valley echo send and a limiter. What belongs to a place (herds, the bar, trains) lives in soundscape.js.
import { Soundscape } from './soundscape.js';

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v);
const rand = (a, b) => a + Math.random() * (b - a);
const VOICES = 90; // one-shots sounding or waiting; ambient noise bursts are dropped beyond this
const ROLL = 0.6; // seconds a barrel roll is heard
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21]; // major pentatonic: any run of combo notes sounds deliberate

/** Looping stereo noise, with the seam cross-faded so it never clicks. */
function noise(kind, seconds) {
  const sampleRate = 48000, n = sampleRate * seconds, fade = sampleRate / 4, buf = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate });
  for (let ch = 0; ch < 2; ch++) {
    const raw = new Float32Array(n + fade); let a = 0, b = 0, c = 0, peak = 1e-6;
    for (let i = 0; i < raw.length; i++) {
      const w = Math.random() * 2 - 1;
      if (kind === 'white') raw[i] = w;
      else if (kind === 'pink') { a = 0.997 * a + 0.0990 * w; b = 0.963 * b + 0.2965 * w; c = 0.57 * c + 1.0527 * w; raw[i] = a + b + c + 0.1848 * w; }
      else { a = 0.985 * a + 0.12 * w; raw[i] = a; }
      peak = Math.max(peak, Math.abs(raw[i]));
    }
    const out = buf.getChannelData(ch);
    for (let i = 0; i < n; i++) { const f = i < fade ? i / fade : 1; out[i] = (raw[i] * Math.sqrt(f) + (f < 1 ? raw[n + i] * Math.sqrt(1 - f) : 0)) / peak; }
  }
  return buf;
}

const NOISE = { white: 3, pink: 5, brown: 6 }, noises = {}; // seconds of each
/** Make the noise while the valley loads, one kind at a time, so the first press of Start does not wait for it. */
export function* makeNoise() { for (const kind in NOISE) { noises[kind] ||= noise(kind, NOISE[kind]); yield; } }

/** Two seconds of valley: a sparse early slap off the opposite wall, then a dull tail. */
function valleyEcho(ctx) {
  const sr = ctx.sampleRate, n = Math.floor(sr * 2.4), buf = ctx.createBuffer(2, n, sr);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch); let lp = 0;
    for (let i = 0; i < n; i++) {
      const t = i / sr, slap = Math.exp(-(((t - 0.34 - ch * 0.05) / 0.03) ** 2)) + 0.6 * Math.exp(-(((t - 0.71 + ch * 0.06) / 0.05) ** 2));
      lp += ((Math.random() * 2 - 1) - lp) * (0.5 * Math.exp(-t * 1.8) + 0.04);
      d[i] = lp * (0.5 * Math.exp(-t * 2.4) * clamp(t / 0.06) + slap);
    }
  }
  return buf;
}

export class GameAudio {
  constructor(muted = false) { this.ctx = null; this.muted = muted; this.volume = 0.8; this.active = false; this.t = 0; this.stride = 0; this.birds = 3; this.bells = 6; this.lastNear = -9; this.lastThump = -9; this.note = 0; this.noteT = -99; this.live = 0; this.quiet = 0; }

  /** Must be called from a click or key press. */
  start(context) {
    if (!this.ctx) {
      const Ctx = window.AudioContext || window.webkitAudioContext; if (!context && !Ctx) return;
      this._build(context || new Ctx({ latencyHint: 'interactive' }));
    }
    if (this.active && this.ctx.state === 'suspended') this.ctx.resume?.().catch(() => {});
  }

  _build(ctx) {
    this.ctx = ctx; const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
    const limiter = ctx.createDynamicsCompressor(); limiter.threshold.value = -12; limiter.knee.value = 9; limiter.ratio.value = 14; limiter.attack.value = 0.003; limiter.release.value = 0.22; limiter.connect(ctx.destination);
    const soft = ctx.createBiquadFilter(); soft.type = 'highshelf'; soft.frequency.value = 5200; soft.gain.value = -7; soft.connect(limiter);
    this.master = gain(0, soft); this.world = gain(1, this.master);
    const echo = ctx.createConvolver(); echo.normalize = true; echo.buffer = valleyEcho(ctx); this.send = gain(1, echo); const back = gain(0.7, this.master); echo.connect(back); this.echo = back.gain;
    for (const _ of makeNoise()); this.buf = noises;

    const voice = (kind, type, freq, q = 0.7) => {
      const src = ctx.createBufferSource(); src.buffer = this.buf[kind]; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const p = ctx.createStereoPanner(), g = gain(0, this.world); src.connect(f).connect(p).connect(g); src.start(0, Math.random() * 2);
      return { f: f.frequency, g: g.gain, p: p.pan, out: g };
    };
    this.v = {
      valley: voice('pink', 'lowpass', 620), peaks: voice('pink', 'bandpass', 430, 1.6),
      low: voice('brown', 'lowpass', 200), mid: voice('pink', 'bandpass', 400, 0.55), high: voice('white', 'highpass', 3000, 0.4),
      flutter: voice('brown', 'bandpass', 210, 0.8), rush: voice('pink', 'bandpass', 900, 0.8), canopy: voice('pink', 'bandpass', 300, 0.9),
      glide: voice('pink', 'lowpass', 900), hiss: voice('white', 'bandpass', 2300, 0.6), grind: voice('brown', 'bandpass', 430, 0.7),
      fall: voice('brown', 'lowpass', 300), wash: voice('pink', 'lowpass', 2200), hush: voice('white', 'bandpass', 5200, 0.35),
    };
    // fabric beating in the airflow: the flutter voice is switched on and off by its own fast wobble
    this.flap = ctx.createOscillator(); this.flap.type = 'triangle'; this.flap.frequency.value = 15; const depth = gain(0, this.v.flutter.g); this.flap.connect(depth); this.flap.start(); this.flapDepth = depth.gain;
    this._last = new Map(); this._fade();
  }

  /** Glide a parameter towards a value; changes too small to hear are not scheduled. */
  _set(param, value, tau = 0.08) {
    const was = this._last.get(param); if (was !== undefined && Math.abs(value - was) <= Math.abs(was) * 0.012 + 1e-5) return;
    this._last.set(param, value); param.setTargetAtTime(value, this.ctx.currentTime, tau);
  }
  _fade() { if (this.master) { const t = this.ctx.currentTime, g = this.master.gain; g.cancelScheduledValues(t); g.setTargetAtTime(this.active && !this.muted ? this.volume : 0, t, this.active ? 0.12 : 0.05); } }
  setVolume(v) { this.volume = v; this._fade(); }
  setMuted(m) { this.muted = m; this._fade(); }
  /** Sound only runs while the game does: menus and hidden tabs are silent and use no power. */
  setActive(on) {
    if (this.active === on) return;
    this.active = on; clearTimeout(this._sleep); if (!this.ctx) return;
    if (on) this.ctx.resume?.().catch(() => {}); else this._sleep = setTimeout(() => this.ctx.suspend?.().catch(() => {}), 260);
    this._fade();
  }

  update(dt, player, world, sky, camera, falls) {
    if (!this.ctx || !this.active) return;
    this.t += dt; this._tick = (this._tick || 0) + dt; if (this._tick < 1 / 45) return; dt = this._tick; this._tick = 0;
    if (!this.scape && world.weather) this.scape = new Soundscape(this, world.weather.game);
    const mood = world.weather?.now, still = (this.quiet = mood ? clamp(mood.fall + 0.6 * mood.deck) : 0), blow = mood ? clamp((mood.wind - 3) / 6) : 0; // falling snow and fog swallow sound; a change in the weather brings wind
    const v = this.v, t = this.t, vis = player.vis, V = Math.min(130, player.vel.length()), y = player.pos.y, ground = player.onGround, snow = world.terrain.snowAt(player.pos.x, player.pos.z, y);
    const gust = 0.82 + 0.1 * Math.sin(t * 0.41) + 0.08 * Math.sin(t * 0.97 + 1.3) + 0.05 * Math.sin(t * 2.3);
    const high = clamp((y - 900) / 1900), flying = vis.pose === 'wing', chute = vis.pose === 'chute', sliding = ground && (vis.gear === 'ski' || vis.gear === 'board') && vis.pose !== 'tumble';

    // --- the place
    this._set(v.valley.g, 0.09 * (1 - high * 0.75) * gust * (1 - 0.5 * still), 0.4); this._set(this.echo, 0.7 * (1 - 0.65 * still), 0.6);
    this._set(v.peaks.g, (0.03 + 0.13 * high) * gust * gust * (1 - 0.45 * still + 0.9 * blow), 0.5); this._set(v.hush.g, 0.05 * (mood?.fall || 0) * (0.85 + 0.15 * gust), 0.6); this._set(v.peaks.f, 380 + 130 * Math.sin(t * 0.23) + 60 * Math.sin(t * 0.61), 0.5); this._set(v.peaks.p, 0.5 * Math.sin(t * 0.17), 0.5);

    // --- air: in a ski jump the roar thins out at the top of the arc and builds again on the way down
    const since = (t - (this.lastRoll ?? -9)) / ROLL, over = since < 1 ? Math.sin(Math.PI * since) : 0, round = since < 1 ? 0.7 * this.rollSide * Math.sin(2 * Math.PI * since) : 0; // in a barrel roll the body shades one ear, then the other
    this._set(v.low.p, -round * 0.5, 0.04); this._set(v.mid.p, -round, 0.04);
    const w = clamp(V / 75), apex = !ground && !flying && !chute ? 0.55 + 0.45 * clamp(Math.abs(player.vel.y) / 9) : 1, air = apex * gust * (1 - 0.25 * (vis.tuck || 0)) * (chute ? 0.7 : 1) * (1 - 0.45 * over) * (1 - (world.hush || 0));
    this._set(v.low.g, 0.56 * Math.pow(w, 1.3) * air); this._set(v.low.f, 130 + V * 5);
    this._set(v.mid.g, 0.48 * Math.pow(w, 1.15) * air); this._set(v.mid.f, 360 + V * 13 * (0.92 + 0.08 * Math.sin(t * 5.1)));
    this._set(v.high.g, 0.05 * Math.pow(clamp((V - 20) / 60), 1.5) * air);
    const beat = flying ? clamp((V - 14) / 45) : 0; this._set(v.flutter.g, 0.34 * beat); this._set(this.flapDepth, 0.26 * beat); this._set(this.flap.frequency, 10 + V * 0.17);
    this._set(v.rush.g, ground ? 0 : 0.5 * clamp(vis.prox || 0) * clamp(V / 45), 0.06); this._set(v.rush.f, 600 + V * 9);
    this._set(v.canopy.g, chute ? 0.3 * (0.7 + 0.3 * Math.sin(t * 8.3) * Math.sin(t * 3.1)) : 0, 0.05);

    // --- snow or grass under the base and the edges
    const edge = Math.abs(vis.edge ?? 0), slip = clamp(vis.slip ?? world.carve ?? 0), load = clamp(vis.load ?? 0.8, 0, 1.5), run = sliding ? clamp(V / 16) * (1 - 0.3 * (world.groomed || 0)) : 0; // a groomed run is smooth and quiet
    this._set(v.glide.g, run * (0.2 + 0.1 * clamp(V / 40)) * (0.7 + 0.3 * load), 0.05); this._set(v.glide.f, (snow > 0.4 ? 620 : 380) + V * 16);
    this._set(v.hiss.g, run * clamp(slip * 0.95 + edge * 0.35) * (0.45 + 0.5 * load) * (snow > 0.4 ? 0.2 : 0.09), 0.035); this._set(v.hiss.f, (snow > 0.4 ? 1500 : 900) + V * 26 + slip * 500, 0.05);
    this._set(v.grind.g, run * edge * load * 0.38, 0.05); this._set(v.grind.f, 300 + V * 7);
    if (vis.pose == null && ground && V > 0.6) {
      this.stride += dt * (V < 3.6 ? 1.1 + V * 0.42 : 2.3 + V * 0.09); if (this.stride > 1) { this.stride %= 1; this._step(snow, V); }
    }

    // --- waterfalls: roar close by, a dull rumble across the valley
    let power = 0, pan = 0, near = 1e9; const c = camera.matrixWorld.elements;
    for (const f of falls) {
      const dx = f.x - player.pos.x, dz = f.z - player.pos.z, dy = clamp(y, f.y, f.y + f.drop) - y, d = Math.hypot(dx, dy, dz); if (d > 1600) continue;
      const p = clamp(f.drop / 140, 0.3, 1) / (1 + Math.pow(d / 60, 1.6)); power += p; pan += p * (dx * c[0] + dy * c[1] + dz * c[2]) / Math.max(d, 20); near = Math.min(near, d);
    }
    const side = power > 1e-4 ? clamp(pan / power, -1, 1) * 0.75 : 0; power = Math.min(1.1, power);
    this._set(v.fall.g, power * 0.44, 0.25); this._set(v.fall.p, side, 0.2); this._set(v.fall.f, 160 + 260 / (1 + near / 200), 0.3);
    this._set(v.wash.g, power * 0.24, 0.25); this._set(v.wash.p, side, 0.2); this._set(v.wash.f, 350 + 3600 / (1 + near / 70), 0.3);

    this.scape?.update(dt, player, world, camera, sky, still);
    // --- distant life on the green side of the snow line, by day
    if (sky.day > 0.5 && y < world.terrain.snowLine + 60 && V < 25 && still < 0.7) {
      if ((this.birds -= dt) < 0) { this.birds = rand(4, 13); this._bird(); }
      if (y > 850 && !this.scape?.found && (this.bells -= dt) < 0) { this.bells = rand(0.5, 9); this._cowbell(); }
    }
  }

  // --- building blocks for one-shots
  _env(g, t, peak, attack, decay) { g.setValueAtTime(0.0001, t); g.exponentialRampToValueAtTime(Math.max(0.0002, peak), t + attack); g.exponentialRampToValueAtTime(0.0001, t + attack + decay); }
  _burst(kind, type, f0, f1, peak, attack, decay, { q = 0.7, pan = 0, echo = 0, delay = 0 } = {}) {
    if (this.live > VOICES) return;
    const ctx = this.ctx, t = ctx.currentTime + delay, len = attack + decay + 0.05, s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(), p = ctx.createStereoPanner();
    s.buffer = this.buf[kind]; f.type = type; f.Q.value = q; f.frequency.setValueAtTime(f0, t); f.frequency.exponentialRampToValueAtTime(f1, t + attack + decay); p.pan.value = clamp(pan, -1, 1);
    this._env(g.gain, t, peak, attack, decay); s.connect(f).connect(g).connect(p).connect(this.world); this._echo(p, echo); s.start(t, Math.random() * 2, len); this._count(s);
  }
  _tone(type, f0, f1, peak, attack, decay, { pan = 0, echo = 0, delay = 0, bend = decay } = {}) {
    const ctx = this.ctx, t = ctx.currentTime + delay, o = ctx.createOscillator(), g = ctx.createGain(), p = ctx.createStereoPanner();
    o.type = type; o.frequency.setValueAtTime(f0, t); if (f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + attack + bend); p.pan.value = clamp(pan, -1, 1);
    this._env(g.gain, t, peak, attack, decay); o.connect(g).connect(p).connect(this.world); this._echo(p, echo); o.start(t); o.stop(t + attack + decay + 0.05); this._count(o);
    return o;
  }
  _count(source) { this.live++; source.onended = () => { this.live--; }; }
  _echo(node, amount) { if (amount) { const e = this.ctx.createGain(); e.gain.value = amount; node.connect(e).connect(this.send); } }
  _ready() { return this.ctx && this.active; }

  _step(snow, V) {
    const k = clamp(V / 7, 0.4, 1), pan = (this._foot = -(this._foot || 1)) * 0.12;
    if (snow > 0.35) { // the heel packs the snow, then the sole creaks through it grain by grain
      this._burst('brown', 'lowpass', 320, 140, 0.2 * k, 0.006, 0.09, { pan }); this._burst('white', 'bandpass', rand(1500, 2100), 750, 0.13 * k, 0.012, 0.085, { q: 0.9, pan });
      for (let i = 0; i < 4; i++) this._burst('white', 'bandpass', rand(1100, 2900), rand(900, 1500), rand(0.05, 0.13) * k, 0.003, rand(0.014, 0.03), { q: 2.2, pan, delay: 0.03 + i * rand(0.018, 0.03) });
    }
    else { this._burst('pink', 'lowpass', rand(600, 900), 240, 0.26 * k, 0.006, 0.075, { pan }); }
  }
  _bird() {
    const pan = rand(-0.9, 0.9), base = rand(2300, 3300), n = 2 + Math.floor(rand(0, 4)), loud = rand(0.006, 0.016);
    for (let i = 0; i < n; i++) this._tone('sine', base * rand(0.95, 1.2), base * rand(0.8, 1.05), loud, 0.02, rand(0.05, 0.12), { pan, echo: 1.2, delay: i * rand(0.12, 0.2) });
  }
  _cowbell(pan = rand(-0.9, 0.9), loud = rand(0.006, 0.014)) {
    const f = rand(430, 640), hits = 1 + Math.floor(rand(0, 2.6));
    for (let h = 0; h < hits; h++) for (const [m, a] of [[1, 1], [1.51, 0.6], [2.34, 0.35], [3.3, 0.14]]) this._tone('sine', f * m, f * m, loud * a, 0.004, 0.5 / m + 0.12, { pan, echo: 0.8, delay: h * rand(0.28, 0.42) });
  }

  // --- events
  land(impact = 5, snow = 1) {
    if (!this._ready() || this.t - this.lastThump < 0.12) return; this.lastThump = this.t;
    const k = clamp((impact - 1.5) / 14); if (k <= 0) return;
    this._tone('sine', 88 + 20 * k, 31, 0.2 + 0.75 * k, 0.004, 0.2 + 0.22 * k, { echo: 0.25 * k });
    this._burst('brown', 'lowpass', 480, 75, 0.32 + 0.85 * k, 0.004, 0.13 + 0.12 * k, { echo: 0.2 * k });
    this._burst('white', 'bandpass', snow > 0.35 ? 1900 : 800, 420, 0.06 + 0.24 * k, 0.01, 0.16 + 0.3 * k, { q: 0.5 });
  }
  crash(speed = 15, snow = 1) {
    if (!this._ready()) return; const k = clamp(speed / 32, 0.3, 1); this.lastThump = -9; this.land(5 + 11 * k, snow);
    for (let i = 1; i < 5; i++) this._burst(i % 2 ? 'brown' : 'pink', 'lowpass', rand(420, 760), 110, 0.55 * k * (1 - i * 0.17), 0.008, rand(0.1, 0.2), { pan: rand(-0.4, 0.4), delay: i * rand(0.13, 0.19), echo: 0.15 });
    this._burst('white', 'bandpass', 1500, 500, 0.1 * k, 0.05, 0.75, { q: 0.5, delay: 0.06 });
  }
  boing(power = 1) {
    if (!this._ready()) return; const k = clamp(power / 1.4, 0.15, 1), f = 125 + 60 * k;
    const o = this._tone('triangle', f, f * 2.6, 0.2 + 0.12 * k, 0.01, 0.3 + 0.2 * k, { bend: 0.16, echo: 0.3 });
    // the coil keeps ringing after the kick
    const t = this.ctx.currentTime, l = this.ctx.createOscillator(), g = this.ctx.createGain(); l.frequency.setValueAtTime(34, t); l.frequency.exponentialRampToValueAtTime(13, t + 0.5); g.gain.setValueAtTime(5, t); g.gain.linearRampToValueAtTime(f * 0.5, t + 0.25);
    l.connect(g).connect(o.frequency); l.start(t); l.stop(t + 0.6);
    this._tone('sine', f * 6.1, f * 5.2, 0.022, 0.003, 0.22); this._burst('brown', 'lowpass', 420, 100, 0.35 * k + 0.1, 0.004, 0.09);
  }
  canopy() {
    if (!this._ready()) return;
    this._burst('pink', 'bandpass', 320, 1300, 0.32, 0.28, 0.12, { q: 0.6 }); this._burst('pink', 'lowpass', 1500, 180, 0.75, 0.006, 0.3, { delay: 0.36, echo: 0.6 }); this._tone('sine', 120, 45, 0.4, 0.005, 0.2, { delay: 0.36 });
  }
  touchdown() { if (!this._ready()) return; this.land(4); this._burst('pink', 'bandpass', 700, 260, 0.16, 0.12, 0.9, { q: 0.5 }); }
  leap() { if (this._ready()) this._burst('pink', 'bandpass', 380, 900, 0.26, 0.05, 0.22, { q: 0.6 }); }
  exit() { if (this._ready()) this._burst('pink', 'bandpass', 240, 1000, 0.26, 0.5, 0.5, { q: 0.6 }); }
  /** Going over: the wind drops as the body turns through it (see `update`) and comes back round the other side. */
  roll(side = 1) {
    if (!this._ready() || this.t - (this.lastRoll ?? -9) < ROLL * 0.6) return; this.lastRoll = this.t; this.rollSide = side;
    this._burst('pink', 'bandpass', 240, 1150, 0.62, 0.26, 0.2, { q: 0.9, pan: -0.5 * side }); this._burst('pink', 'bandpass', 1250, 210, 0.7, 0.2, 0.42, { q: 0.9, pan: 0.5 * side, delay: 0.24 });
  }
  near(distance = 10) {
    if (!this._ready() || this.t - this.lastNear < 0.35) return; this.lastNear = this.t;
    const k = clamp(1 - distance / 25, 0.25, 1), pan = Math.random() < 0.5 ? -0.6 : 0.6;
    this._burst('pink', 'bandpass', 1500, 380, 0.95 * k, 0.07, 0.3, { q: 1.1, pan }); this._burst('brown', 'lowpass', 260, 90, 0.5 * k, 0.06, 0.25, { pan });
  }
  boost(on) { if (this._ready() && on) { this._burst('pink', 'bandpass', 320, 1900, 0.5, 0.16, 0.5, { q: 0.7 }); this._tone('sine', 62, 120, 0.22, 0.05, 0.4); } }
  /** One soft note, climbing the scale while a combo is alive. */
  chime(step = 1) {
    if (!this._ready()) return; if (this.t - this.noteT > 6) this.note = 0; this.noteT = this.t;
    const f = 392 * 2 ** (SCALE[Math.min(SCALE.length - 1, this.note)] / 12); this.note += step;
    this._tone('sine', f, f, 0.075, 0.008, 0.5, { echo: 0.35 }); this._tone('sine', f * 3, f * 3, 0.012, 0.004, 0.16);
  }
  miss() { if (this._ready()) this._tone('triangle', 300, 190, 0.05, 0.01, 0.22); }
  bank() { if (!this._ready()) return; for (let i = 0; i < 4; i++) { const f = 392 * 2 ** (SCALE[i * 2 - (i > 2 ? 1 : 0)] / 12); this._tone('sine', f, f, 0.06, 0.008, 0.9, { delay: i * 0.075, echo: 0.5 }); } this.note = 0; }
  carve(quality = 0.5) { if (this._ready()) this._burst('white', 'bandpass', 1700, 3000, 0.035 + 0.05 * clamp(quality), 0.05, 0.16, { q: 1.2 }); }
  rewind() { if (!this._ready()) return; this._burst('pink', 'bandpass', 2000, 300, 0.5, 0.5, 0.12, { q: 1.1 }); this._tone('triangle', 520, 130, 0.06, 0.35, 0.15); }

  dispose() { clearTimeout(this._sleep); this.scape?.dispose(); this.ctx?.close?.(); this.ctx = null; }
}
