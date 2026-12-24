// The sounds that belong to somewhere: herds, birds, people, the bar and its accordion, cabins and trains, and the small signals of
// the game. Other modules say where things are ({ kind, x, y, z } or { kind, pos, level }); this decides what they sound like from here.
import { Band, room } from './village/band.js';

const clamp = (v, a = 0, b = 1) => (v < a ? a : v > b ? b : v), rand = (a, b) => a + Math.random() * (b - a), hz = (note) => 440 * 2 ** ((note - 69) / 12);
const LOUD = 5.2, REACH = 170; // metres: full strength inside the first, silent beyond the second

const EARLY = ['laendler', 'waltz', 'blues'], EVENING = ['waltz', 'blues', 'laendler', 'lullaby'], LATE = ['lullaby', 'blues'];

/** Six seconds of a few people talking at once: buzzing throats, two moving vowel resonances each, and the pauses between phrases. No words. */
function babble(ctx) {
  const sr = 22050, n = sr * 6, fade = sr >> 2, buf = ctx.createBuffer(2, n, sr), L = new Float32Array(n + fade), Rr = new Float32Array(n + fade);
  for (let s = 0; s < 7; s++) {
    const f0 = [108, 122, 141, 186, 204, 228, 97][s], pan = 0.15 + 0.7 * ((s * 0.618) % 1); let ph = 0, t = 0, env = 0, goal = 0, f1 = 500, f2 = 1400, g1 = 500, g2 = 1400, pitch = f0, a1 = 0, a2 = 0, b1 = 0, b2 = 0, k1 = 0, r1 = 0, k2 = 0, r2 = 0;
    for (let i = 0; i < n + fade; i++) {
      if (--t <= 0) { const talk = Math.random() < 0.72; t = sr * (talk ? rand(0.09, 0.2) : rand(0.12, 0.6)); goal = talk ? rand(0.4, 1) : 0; g1 = rand(300, 760); g2 = rand(900, 2200); pitch = f0 * rand(0.86, 1.22); }
      if (i % 32 === 0) { f1 += (g1 - f1) * 0.03; f2 += (g2 - f2) * 0.03; r1 = Math.exp(-Math.PI * 90 / sr); k1 = 2 * r1 * Math.cos(2 * Math.PI * f1 / sr); r2 = Math.exp(-Math.PI * 130 / sr); k2 = 2 * r2 * Math.cos(2 * Math.PI * f2 / sr); }
      env += (goal - env) * 0.0016; ph += pitch / sr; if (ph > 1) ph -= 1; const x = (Math.max(0, 1 - ph * 3.2) - 0.16 + (Math.random() - 0.5) * 0.08) * env;
      const y = x + k1 * a1 - r1 * r1 * a2; a2 = a1; a1 = y; const z = x + k2 * b1 - r2 * r2 * b2; b2 = b1; b1 = z; const v = y * 0.05 + z * 0.028; L[i] += v * (1 - pan); Rr[i] += v * pan;
    }
  }
  let peak = 1e-6; for (const d of [L, Rr]) for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]));
  [L, Rr].forEach((d, ch) => { const o = buf.getChannelData(ch); for (let i = 0; i < n; i++) { const f = i < fade ? i / fade : 1; o[i] = (d[i] * Math.sqrt(f) + (f < 1 ? d[n + i] * Math.sqrt(1 - f) : 0)) / peak; } });
  return buf;
}

export class Soundscape {
  constructor(audio, game) {
    this.a = audio; this.game = game; this.loops = {}; this.next = { cow: 0, chough: 2, sheep: 4, clink: 1, pulley: 5, spark: 0 }; this.bar = { near: 1e9, pan: 0, gain: 0 }; this.rest = 1; this.tunes = 0; this.made = 0; this.hushed = 0; this.chat = 1; this.claps = 0; this.toll = 0; this.lastBell = -9; this.speed = 0;
    const on = (type, fn) => game.events.on(type, (e) => { if (audio._ready()) fn(e || {}); });
    this.off = [on('cheers', () => this.cheers()), on('served', () => this.served()), on('laugh', () => this.swell(0.16, 1.18, 1.5)), on('hush', (e) => { this.hushed = e.seconds; }), on('bells', () => { this.toll = 6 + Math.floor(rand(0, 5)); this.tollIn = 0; }), on('stamp', () => this.stamp()), on('gate', (e) => this.gate(e)), on('line', (e) => this.medal(e)), on('outfit', () => this.shopBell()),
      on('board', (e) => { if (e.kind !== 'seat') { this.stationBell(); if (e.kind === 'train') this.horn(0.05, 0, 1.3); } }), on('alight', (e) => { if (e.kind === 'cable car' || e.kind === 'train') this.stationBell(1); })];
  }

  /** A looping voice that exists only while it can be heard. */
  _loop(name, level, build, tau = 0.25) {
    const { a, loops } = this, ctx = a.ctx, on = level > 0.0004; let l = loops[name];
    if (!l) { if (!on) return null; const out = ctx.createGain(), pan = ctx.createStereoPanner(), f = ctx.createBiquadFilter(); out.gain.value = 0; f.type = 'lowpass'; f.connect(out).connect(pan).connect(a.world); l = loops[name] = { out, pan, f, idle: 0, src: build(ctx, f) }; }
    a._set(l.out.gain, on ? level : 0, tau); l.idle = on ? 0 : l.idle + 1;
    if (l.idle > 90) { for (const s of l.src) s.stop(); l.pan.disconnect(); for (const p of [l.out.gain, l.pan.pan, l.f.frequency]) a._last.delete(p); delete loops[name]; return null; }
    return l;
  }
  _noise(ctx, to, kind, type, freq, q, gain) { const s = ctx.createBufferSource(), f = ctx.createBiquadFilter(), g = ctx.createGain(); s.buffer = this.a.buf[kind]; s.loop = true; f.type = type; f.frequency.value = freq; f.Q.value = q; g.gain.value = gain; s.connect(f).connect(g).connect(to); s.start(0, Math.random() * 2); return { s, g: g.gain }; }

  update(dt, player, world, camera, sky, quiet) {
    const a = this.a, g = this.game, ears = camera.position, m = camera.matrixWorld.elements, next = this.next, hush = 1 - 0.5 * quiet; let voices = 0, voicePan = 0, bar = 1e9, barPan = 0, fire = 0, firePan = 0, passing = 0, passPan = 0; this.found = false;
    for (const list of [g.life?.sources, g.village?.sources, g.transit?.sources]) if (Array.isArray(list)) for (let i = 0; i < list.length; i++) {
      const s = list[i], p = s?.pos ?? s; if (!p || !Number.isFinite(p.x) || !Number.isFinite(p.z)) continue;
      const dx = p.x - ears.x, dy = (Number.isFinite(p.y) ? p.y : ears.y) - ears.y, dz = p.z - ears.z, d = Math.sqrt(dx * dx + dy * dy + dz * dz), kind = String(s.kind || ''), level = s.level ?? clamp(1 - d / 300); if (kind.startsWith('cow') || kind.startsWith('chough')) this.found = true; if (d > 420 || level <= 0) continue;
      const pan = clamp((dx * m[0] + dy * m[1] + dz * m[2]) / Math.max(d, 12)) * 0.8 + Math.min(0, (dx * m[0] + dy * m[1] + dz * m[2]) / Math.max(d, 12)) * 0.8, near = level / (1 + (d / 45) ** 1.5) * hush;
      if (kind.startsWith('cow')) { if ((next.cow -= dt * (0.3 + level)) < 0) { next.cow = rand(0.25, 2.2); a._cowbell(clamp(pan + rand(-0.15, 0.15), -1, 1), 0.012 + 0.055 * near); } }
      else if (kind.startsWith('chough')) { if ((next.chough -= dt * (0.3 + level)) < 0) { next.chough = rand(0.5, 4); this._chough(pan, 0.006 + 0.04 * near); } }
      else if (kind.startsWith('sheep')) { if ((next.sheep -= dt * level) < 0) { next.sheep = rand(3, 11); this._sheep(pan, 0.05 * near); } }
      else if (kind === 'bar') { if (d < bar) { bar = d; barPan = pan; } }
      else if (kind === 'fire') { fire = 1 / (1 + (d / 4.5) ** 1.8); firePan = pan; }
      else if (kind === 'voices' || kind === 'stall') { const v = (kind === 'stall' ? 0.6 : 1) * level / (1 + (d / 12) ** 1.6); if (v > voices) { voices = v; voicePan = pan; } }
      else if (kind === 'train' || kind === 'cable car') { const v = level / (1 + (d / 26) ** 1.5); if (v > passing) { passing = v; passPan = pan; } }
    }

    // the bar: talk, glasses and the accordion, dulled as well as thinned by distance
    const b = this.bar, open = bar < REACH ? (1 - bar / REACH) ** 1.5 / (1 + (Math.max(0, bar - LOUD) / 16) ** 1.35) : 0, dull = 320 + 5600 / (1 + (bar / 17) ** 1.6), seat = player.vis?.pose === 'sit' || player.vis?.pose === 'drink' ? 1.15 : 1; b.near = bar;
    this.hushed = Math.max(0, this.hushed - dt); const t = a.t, hour = sky.hour, late = hour > 21 || hour < 5 ? 1 : 0; this.chat += ((this.hushed ? 0.12 : 0.78 + 0.22 * Math.sin(t * 0.19) * Math.sin(t * 0.083 + 1) + (hour > 18 && !late ? 0.14 : 0) - 0.18 * late) - this.chat) * Math.min(1, dt * 0.9); // talk rises and falls like a tide
    const mine = 0.17 * open * seat * this.chat, talk = Math.max(mine, 0.11 * voices * hush), l = this._loop('talk', talk, (ctx, to) => { const s = ctx.createBufferSource(); s.buffer = this.crowd ||= babble(ctx); s.loop = true; s.connect(to); s.start(0, Math.random() * 5); return [s]; }, 0.5);
    if (l) { const own = mine >= 0.11 * voices * hush; a._set(l.pan.pan, (own ? barPan : voicePan) * 0.7, 0.3); a._set(l.f.frequency, own ? dull * 0.55 : 1700, 0.4); }
    if (open > 0.02 && !this.hushed) { if ((next.clink -= dt) < 0) { next.clink = rand(1.6, 8); this._clink(clamp(barPan * 0.7 + rand(-0.3, 0.3), -1, 1), 0.016 * open); } }
    const embers = this._loop('fire', fire > 0.03 ? 0.15 * fire : 0, (ctx, to) => [this._noise(ctx, to, 'brown', 'lowpass', 190, 0.6, 0.9).s, this._noise(ctx, to, 'pink', 'bandpass', 950, 0.5, 0.10).s], 0.5);
    if (embers) { a._set(embers.pan.pan, firePan * 0.8, 0.3); a._set(embers.f.frequency, 2600, 0.5); if ((next.spark -= dt) < 0) { const flurry = Math.random() < 0.22; next.spark = flurry ? rand(0.03, 0.09) : rand(0.15, 1.1); const f = rand(900, 3800); a._burst('white', 'bandpass', f, f * 0.7, rand(0.02, 0.10) * fire * (Math.random() < 0.08 ? 2.2 : 1), 0.001, rand(0.006, 0.035), { q: 1.4, pan: firePan * 0.8 + rand(-0.12, 0.12) }); } }
    if (this.toll && (this.tollIn -= dt) < 0) { this.tollIn = 1.55; this.toll--; this._bell(); }
    if (this.claps > 0 && (this.claps -= dt * 14) > 0 && Math.random() < dt * 34) { const f = rand(1000, 1900); a._burst('pink', 'bandpass', f, f * 0.8, 0.05 * open * rand(0.4, 1) * Math.min(1, this.claps / 14), 0.001, 0.035, { q: 1.1, pan: clamp(barPan * 0.5 + rand(-0.35, 0.35), -1, 1) }); }
    const w = world.waiter; if (w && w.move > 0.5 && open > 0.1) { const dx = w.x - ears.x, dz = w.z - ears.z, d = Math.hypot(dx, dz), step = Math.floor(w.gone / 0.68); if (step !== this.step) { this.step = step; this._board(clamp((dx * m[0] + dz * m[2]) / Math.max(d, 2)) * 0.8, 0.20 / (1 + d / 3)); } }
    this._music(dt, open * seat, bar, dull, barPan * 0.55, world, hour, late);

    // being carried: a cabin hums and knocks over the towers, a train rolls on its rack
    const r = world.riding, V = Math.hypot(player.vel.x, player.vel.y, player.vel.z), kind = r && r.kind !== 'seat' ? r.kind : null, run = kind ? clamp(V / (kind === 'train' ? 9 : 7)) : 0, inside = kind === 'train' ? 0.2 : kind === 'cable car' ? 0.14 : kind === 'chair' ? 0.045 : 0, rides = Math.max(inside * (0.25 + 0.75 * run), passing * 0.16);
    const c = this._loop('carry', rides, (ctx, to) => {
      const low = this._noise(ctx, to, 'brown', 'lowpass', 150, 0.7, 0.8), hum = ctx.createOscillator(), h = ctx.createGain(), cog = this._noise(ctx, to, 'pink', 'bandpass', 760, 1.4, 0), tooth = ctx.createOscillator(), depth = ctx.createGain();
      hum.type = 'triangle'; hum.frequency.value = 58; h.gain.value = 0.2; hum.connect(h).connect(to); hum.start(); tooth.type = 'sine'; tooth.frequency.value = 20; depth.gain.value = 0; tooth.connect(depth).connect(cog.g); tooth.start(); this.engine = { hum: hum.frequency, cog: cog.g, tooth: tooth.frequency, depth: depth.gain }; return [low.s, hum, cog.s, tooth];
    }, 0.4);
    if (c) { const train = kind === 'train' || (!kind && passing > 0), e = this.engine; a._set(c.pan.pan, kind ? 0 : passPan * 0.8, 0.3); a._set(c.f.frequency, train ? 1500 : 620, 0.5); a._set(e.hum, 50 + (train ? 3.5 : 2) * Math.min(V, 12), 0.5); a._set(e.cog, train ? 0.22 * (kind ? run : 0.7) : 0, 0.3); a._set(e.depth, train ? 0.2 * (kind ? run : 0.7) : 0, 0.3); a._set(e.tooth, 8 + (kind ? V : 6) * 2.2, 0.4); }
    if (kind && run > 0.3 && (next.pulley -= dt * run) < 0) { next.pulley = kind === 'train' ? rand(1.3, 1.7) : rand(8, 15); const n = kind === 'train' ? 2 : 3; for (let i = 0; i < n; i++) a._burst('brown', 'lowpass', kind === 'train' ? 420 : 300, 110, (kind === 'chair' ? 0.12 : 0.2) * run, 0.006, 0.07, { delay: i * (kind === 'train' ? 0.13 : 0.22), pan: rand(-0.2, 0.2) }); }
  }

  /** The band. After six it sits on the terrace; before that it practises indoors, and only what gets through the door is heard. */
  _music(dt, open, near, dull, pan, world, hour, late) {
    const a = this.a, ctx = a.ctx, on = open > 0.012, stage = world.band; let H = this.house;
    if (!H) { if (!on) { if (stage) stage.heard = false; return; } const gain = (v, to) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; }, out = gain(0, a.world), p = ctx.createStereoPanner(), f = ctx.createBiquadFilter(), hall = ctx.createConvolver(); f.type = 'lowpass'; f.Q.value = 0.4; f.connect(p).connect(out); hall.normalize = false; hall.buffer = room(ctx); const dry = gain(1, f), wet = gain(0, f), mix = gain(1, dry); mix.connect(hall).connect(wet); a._echo(out, 0.05); H = this.house = { out: out.gain, f: f.frequency, p: p.pan, dry: dry.gain, wet: wet.gain, band: new Band(ctx, mix) }; }
    const { band } = H; if (!band.ready) { if (on && (this.made = (this.made + 1) % 3) === 0) band.tune(); return; } // the instruments are built one string at a time
    const outside = stage?.on, loud = 0.85 * open * (1.12 - 0.3 * this.chat) * (late ? 0.78 : 1) * (outside ? 1 : 0.55); a._set(H.out, on ? loud : 0, 0.6); a._set(H.f, outside ? 900 + 14000 / (1 + (near / 14) ** 1.7) : Math.min(dull, 1350), 0.4); a._set(H.p, pan, 0.4); a._set(H.dry, outside ? 1 : 0.6, 0.5); a._set(H.wet, outside ? 0.16 + 0.24 * clamp(near / 30) : 0.62, 0.5);
    if (!on) { if (band.piece && (this.idle = (this.idle || 0) + dt) > 3) { band.stop(); this.rest = 1; } if (stage) stage.heard = false; return; } this.idle = 0;
    if (outside !== this.wasOut) { this.wasOut = outside; if (band.piece) { band.stop(); this.rest = 3; } }
    if (band.piece) { if (!band.play(ctx.currentTime + 0.5)) { this.rest = rand(7, 14); if (outside) this.claps = 40; } }
    else if ((this.rest -= dt) < 0) { const list = late ? LATE : outside ? EVENING : EARLY; band.start(list[this.tunes++ % list.length], late); }
    if (stage) { stage.heard = !!band.piece; if (band.piece) { stage.beat = band.beat; stage.meter = band.piece.meter; } }
  }

  // --- animals and glasses
  _chough(pan, loud) { const n = Math.random() < 0.4 ? 2 : 1, a = this.a; for (let i = 0; i < n; i++) { const f = rand(2500, 3100), delay = i * rand(0.16, 0.26); a._tone('sine', f * 1.12, f * 0.72, loud, 0.018, 0.17, { pan, echo: 0.9, delay }); a._tone('triangle', f * 0.56, f * 0.36, loud * 0.3, 0.02, 0.13, { pan, delay }); } }
  _sheep(pan, loud) { const a = this.a, f = rand(230, 330), n = 6; for (let i = 0; i < n; i++) a._tone('sawtooth', f * (i % 2 ? 1.05 : 0.97), f * 0.95, loud * (i ? 0.7 : 0.4), 0.02, 0.075, { pan, echo: 0.3, delay: i * 0.068 }); }
  _clink(pan, loud, delay = 0) { const f = rand(1750, 2500); for (const [m, l, d] of [[1, 1, 0.34], [2.31, 0.5, 0.2], [3.87, 0.24, 0.1]]) this.a._tone('sine', f * m, f * m, loud * l, 0.002, d, { pan, delay, echo: 0.1 }); }

  _board(pan, loud) { const a = this.a; a._burst('brown', 'lowpass', 340, 130, loud, 0.003, 0.09, { pan }); a._burst('pink', 'bandpass', 720, 420, loud * 0.22, 0.002, 0.03, { pan, delay: 0.004 }); }

  // --- signals
  /** A full glass set down on wood. */
  served() { const a = this.a; a._burst('brown', 'lowpass', 620, 180, 0.3, 0.002, 0.07); for (const [f, l] of [[1420, 0.018], [3300, 0.008]]) a._tone('sine', f, f, l, 0.001, 0.09); }
  /** The table laughs: the same voices, all at once and a little higher. */
  swell(loud, rate, seconds) { if (!this.crowd) return; const { ctx } = this.a, s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), t = ctx.currentTime; s.buffer = this.crowd; s.playbackRate.value = rate; f.type = 'lowpass'; f.frequency.value = 2400; g.gain.setValueAtTime(0, t); for (let i = 0, q = t + 0.05; q < t + seconds; i++, q += rand(0.15, 0.2)) { const k = loud * (1 - (q - t) / seconds) ** 0.7; g.gain.linearRampToValueAtTime(k, q + 0.05); g.gain.linearRampToValueAtTime(k * 0.3, q + 0.13); } g.gain.linearRampToValueAtTime(0, t + seconds + 0.3); s.connect(f).connect(g).connect(this.a.world); s.start(t, rand(0, 3)); s.stop(t + seconds + 0.4); s.onended = () => g.disconnect(); }
  /** The church at Lauterbrunnen, from eight hundred metres up. */
  _bell() { const a = this.a; for (const [root, off, k] of [[233, 0, 1], [311, 0.62, 0.7]]) for (const [m, l, d] of [[0.5, 0.5, 3.4], [1, 1, 2.6], [1.19, 0.55, 2], [1.5, 0.3, 1.5], [2, 0.6, 1.2], [2.67, 0.16, 0.6]]) a._tone('sine', root * m, root * m, 0.011 * l * k, 0.012, d, { delay: off + rand(0, 0.03), pan: -0.25, echo: 1 }); }
  cheers() { this._clink(-0.1, 0.075); this._clink(0.12, 0.055, 0.045); this._clink(0.05, 0.03, 0.19); if (this.crowd) { const { a } = this, ctx = a.ctx, s = ctx.createBufferSource(), g = ctx.createGain(), f = ctx.createBiquadFilter(), t = ctx.currentTime + 0.12; s.buffer = this.crowd; s.playbackRate.value = 1.12; f.type = 'lowpass'; f.frequency.value = 2400; a._env(g.gain, t, 0.2, 0.18, 0.75); s.connect(f).connect(g).connect(a.world); s.start(t, rand(0, 4), 1.1); } }
  stamp() { const a = this.a; a._burst('brown', 'lowpass', 700, 120, 0.4, 0.003, 0.09); a._tone('sine', 168, 84, 0.2, 0.003, 0.11); a._burst('pink', 'bandpass', 2300, 1300, 0.07, 0.002, 0.045); a._burst('white', 'bandpass', 3800, 2600, 0.028, 0.03, 0.12, { delay: 0.17 }); }
  gate({ delta, missed }) { const a = this.a; if (missed) { a._tone('sine', 210, 150, 0.12, 0.006, 0.16); return; } const f = delta == null ? 988 : delta <= 0 ? 1175 : 784; a._tone('sine', f, f, 0.085, 0.002, 0.13, { echo: 0.12 }); a._tone('sine', f * 2.76, f * 2.76, 0.026, 0.001, 0.045); }
  medal({ medal }) { const a = this.a, n = { gold: 5, silver: 4, bronze: 3 }[medal] || 1, notes = [67, 71, 74, 79, 83]; for (let i = 0; i < n; i++) { const f = hz(notes[i]), delay = i * 0.13; a._tone('sine', f, f, 0.08, 0.005, 1.1, { delay, echo: 0.5 }); a._tone('sine', f * 2.756, f * 2.756, 0.02, 0.002, 0.4, { delay, echo: 0.3 }); } }
  shopBell() { const a = this.a; if (a.t - this.lastBell < 2.5) return; this.lastBell = a.t; for (const [delay, k] of [[0, 1], [0.11, 0.7], [0.2, 0.4]]) for (const [m, l] of [[1, 1], [2.4, 0.4], [4.1, 0.15]]) a._tone('sine', 2093 * m, 2093 * m, 0.03 * l * k, 0.002, 0.5 / m, { delay }); }
  stationBell(times = 2) { for (let i = 0; i < times; i++) for (const [m, l] of [[1, 1], [2.02, 0.5], [2.98, 0.3], [4.2, 0.12]]) this.a._tone('sine', 830 * m, 830 * m, 0.07 * l, 0.003, 1.3 / m, { delay: i * 0.42, echo: 0.3 }); }
  horn(loud, pan = 0, delay = 0) { const a = this.a; for (const [f, d, k] of [[370, 0, 0.55], [440, 0.6, 0.9]]) for (const [m, l] of [[1, 1], [2, 0.5], [3, 0.28], [4, 0.1]]) a._tone('sine', f * m, f * m * 0.995, loud * l, 0.05, k, { pan, delay: delay + d, echo: 0.8 }); }

  dispose() { for (const f of this.off) f(); }
}
