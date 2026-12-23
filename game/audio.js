// Procedural audio: wind that follows your speed, snow hiss when carving, pogo boing, landing thumps. No samples to download.
export class GameAudio {
  constructor() { this.ctx = null; this.muted = false; }
  start() {
    if (this.ctx) return;
    const Ctx = window.AudioContext || window.webkitAudioContext; if (!Ctx) return;
    const ctx = (this.ctx = new Ctx());
    const buf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate), d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    this.master = ctx.createGain(); this.master.gain.value = 0.7; this.master.connect(ctx.destination);
    const voice = (type, freq, q) => {
      const src = ctx.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
      const g = ctx.createGain(); g.gain.value = 0; src.connect(f).connect(g).connect(this.master); src.start();
      return { f, g };
    };
    this.wind = voice('bandpass', 400, 0.6); this.carve = voice('highpass', 2600, 0.4); this.ambient = voice('lowpass', 260, 0.3);
    this.ambient.g.gain.value = 0.05;
  }
  setMuted(m) { this.muted = m; if (this.master) this.master.gain.value = m ? 0 : 0.7; }
  update(speed, carve) {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    const s = Math.min(1, speed / 70);
    this.wind.g.gain.setTargetAtTime(Math.pow(s, 1.4) * 0.55, t, 0.12); this.wind.f.frequency.setTargetAtTime(260 + speed * 16, t, 0.15);
    this.carve.g.gain.setTargetAtTime(Math.min(0.22, carve * 0.22), t, 0.05);
  }
  boing(power = 1) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'triangle'; o.frequency.setValueAtTime(140 + 40 * power, t); o.frequency.exponentialRampToValueAtTime(420 + 260 * power, t + 0.16);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.35, t + 0.015); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.3);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.32);
  }
  thump(power = 1) {
    if (!this.ctx) return; const ctx = this.ctx, t = ctx.currentTime, o = ctx.createOscillator(), g = ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.2);
    g.gain.setValueAtTime(Math.min(0.6, 0.15 + power * 0.25), t); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.28);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.3);
  }
  whoosh() {
    if (!this.ctx) return; const t = this.ctx.currentTime;
    this.wind.g.gain.cancelScheduledValues(t); this.wind.g.gain.setValueAtTime(0.7, t); this.wind.g.gain.setTargetAtTime(0.1, t, 0.4);
  }
  dispose() { this.ctx?.close(); }
}
