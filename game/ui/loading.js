// The first thing on screen: the title's sheet with its contours rising from the valley floor as the real valley arrives.
// It needs nothing but this file, contours.js and layout.js, so it can be up before the rest of the game has been fetched.
import { REGION, DATA } from './contours.js';
import { measure, titleView } from './layout.js';
import { drawFrame, drawGrid, drawScale } from './sheet/view.js';
import { el, metres } from './dom.js';

const GROUND = '#B0743C', ICE = '#468CBE', SNOW = 1560, live = new WeakMap();

/** Unpack contours.js: [{ level, path }] in metres from the region's corner, lowest first, and the river. */
function unpack() {
  const bytes = Uint8Array.from(atob(DATA), (c) => c.charCodeAt(0)), levels = []; let at = 0;
  const next = () => { let v = 0, shift = 0, b; do { b = bytes[at++]; v |= (b & 127) << shift; shift += 7; } while (b > 127); return v & 1 ? -(v + 1) / 2 : v / 2; };
  const lines = () => {
    const path = new Path2D(), k = REGION.unit;
    for (let n = next(); n > 0; n--) { let x = 0, z = 0, px = 0, pz = 0; for (let i = 0, count = next(); i < count; i++) { px = x; pz = z; x += next(); z += next(); if (!i) path.moveTo(x * k, z * k); else path.quadraticCurveTo(px * k, pz * k, ((px + x) * k) / 2, ((pz + z) * k) / 2); } path.lineTo(x * k, z * k); }
    return path;
  };
  for (let level = REGION.lo; level <= REGION.hi; level += REGION.step) levels.push({ level, path: lines() });
  return { levels, river: lines() };
}

export class Loading {
  /** The loading screen of a host element, made on first use, so the page can put it up before the game's code arrives. */
  static on(host) { let l = live.get(host); if (!l) live.set(host, (l = new Loading(host))); return l; }
  constructor(host) {
    this.canvas = el('canvas'); this.height = el('div', 'load-height'); this.text = el('p', 'load-text', 'Drawing contours up from the valley floor'); this.mark = el('i', 'load-mark'); const top = el('span', 'load-top', metres(REGION.max)), low = el('span', 'load-low', metres(REGION.min));
    this.root = el('div', 'ui loading paper', this.canvas, el('div', 'load-staff', top, low, this.mark), el('div', 'load-read', this.height, this.text)); this.root.setAttribute('role', 'progressbar'); this.root.setAttribute('aria-label', 'Loading the valley'); host.append(this.root); this.host = host;
    Object.assign(this, unpack()); this.goal = 0.02; this.now = 0; this.done = 0; this.ctx = this.canvas.getContext('2d', { alpha: false });
    this.resize = () => this._size(); addEventListener('resize', this.resize); this._size(); document.fonts.load('13px "Oberland Plate"').then(() => !this.gone && this._size());
    this.raf = requestAnimationFrame((t) => this._tick(t));
  }
  progress(f, text) { this.goal = Math.max(this.goal, f); if (text) this.text.textContent = text; this.root.setAttribute('aria-valuenow', Math.round(this.goal * 100)); }
  _size() {
    const m = measure(innerWidth, innerHeight), px = Math.min(2, devicePixelRatio || 1), c = this.canvas; this.m = m; this.px = px; this.root.style.setProperty('--u', m.u); this.root.classList.toggle('small', m.small);
    c.width = Math.round(m.w * px); c.height = Math.round(m.h * px); const ctx = this.ctx, v = (this.view = titleView(m.sheet, REGION)), { x, y, w, h } = m.sheet;
    ctx.setTransform(px, 0, 0, px, 0, 0); ctx.fillStyle = '#FAF8F1'; ctx.fillRect(0, 0, m.w, m.h); drawFrame(ctx, m.sheet, { ...v, figures: !m.small, k: m.u }); if (!m.small) drawScale(ctx, x, y + h + 24 * m.u, v.s, m.u);
    ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); drawGrid(ctx, m.sheet, v); this._ground(); ctx.lineWidth = 3.6 / v.s; ctx.strokeStyle = '#267FC7'; ctx.stroke(this.river); ctx.restore(); this.done = 0; this._draw();
  }
  _ground() { const { ctx, view: v, m } = this; ctx.translate(m.sheet.x + (REGION.x - v.x0) * v.s, m.sheet.y + (REGION.z - v.z0) * v.s); ctx.scale(v.s, v.s); ctx.lineCap = ctx.lineJoin = 'round'; }
  /** Add only the contours reached since last time; what is drawn stays. */
  _draw() {
    const top = REGION.min + (REGION.max - REGION.min) * this.now, { ctx, view: v, levels } = this;
    if (this.done < levels.length && levels[this.done].level <= top) {
      const { x, y, w, h } = this.m.sheet; ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); this._ground();
      for (; this.done < levels.length && levels[this.done].level <= top; this.done++) { const { level, path } = levels[this.done], major = level % 100 === 0; ctx.strokeStyle = level < SNOW ? GROUND : ICE; ctx.globalAlpha = major ? 1 : 0.8; ctx.lineWidth = (major ? 1.5 : 0.8) / v.s; ctx.stroke(path); }
      ctx.restore();
    }
    const text = metres(Math.round(top / 10) * 10); if (text !== this.shown) { this.shown = text; this.height.textContent = text; this.mark.style.transform = `translateY(${-this.now * 100}%)`; }
  }
  _tick(t) { const dt = Math.min(0.1, (t - (this.t || t)) / 1000); this.t = t; if (this.now < this.goal) { this.now = Math.min(this.goal, this.now + Math.max(0.02, (this.goal - this.now) * 5) * dt); this._draw(); } this.raf = requestAnimationFrame((n) => this._tick(n)); }
  /** Hand over to the finished sheet lying in exactly the same place. */
  finish(fast) { if (this.gone) return; this.gone = true; cancelAnimationFrame(this.raf); removeEventListener('resize', this.resize); live.delete(this.host); if (fast) this.root.remove(); else { this.now = 1; this._draw(); this.root.classList.add('done'); setTimeout(() => this.root.remove(), 420); } }
}
