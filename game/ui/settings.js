// Settings, on a cross-section of the valley from Birg through Mürren to the east. The snow line is set by moving its signpost.
import { clock } from '../settings.js';
import { arm, choice, el, metres, row, slider } from './dom.js';
import { SERIF } from './sheet/names.js';

const LOW = 700, HIGH = 3000, SNOW = [700, 2600], ON_OFF = [[false, 'Off'], [true, 'On']];
/** The section bends once, so that it passes through both villages it names. */
const sectionZ = (x) => (x < 3299 ? 5440 + ((x - 700) / 2599) * 343 : 5783);

export class Settings {
  constructor(ui) {
    this.ui = ui; const s = ui.settings, set = (name) => (v) => s.set(name, v), percent = (v) => `${v}%`; this.sync = [];
    const slide = (label, name, opts) => { const c = slider({ show: percent, input: set(name), ...opts }); this.sync.push(() => c.set(s.get(name))); return row(label, c.control, c.value); };
    const pick = (label, name, options) => { const c = choice(options, set(name)); this.sync.push(() => c.set(s.get(name))); return row(label, c.control); };
    this.canvas = el('canvas'); this.canvas.ariaHidden = 'true'; this.line = arm('Snow line', () => {}, { size: 's', left: true, cls: 'snow' }); this.line.setAttribute('role', 'slider'); this.line.setAttribute('aria-orientation', 'vertical'); this.line.setAttribute('aria-label', 'Snow line'); this.line.setAttribute('aria-valuemin', SNOW[0]); this.line.setAttribute('aria-valuemax', SNOW[1]);
    this.section = el('div', 'section', this.canvas, this.line); this.primary = arm('Back', () => ui.back(), { key: 'Esc|B', left: true });
    const volume = slider({ show: (v) => (ui.muted || !v ? 'Off' : percent(v)), input: (v) => { if (ui.muted && v) ui.game.toggleMute(); s.set('volume', v); } }); this.sync.push(() => volume.set(s.get('volume'))); this.volume = volume;
    this.root = el('section', 'screen settings paper', el('div', 'framed', el('header', '', el('h2', '', 'Settings'), el('p', '', 'Drag the plate to move the snow line')), this.section, el('div', 'columns',
      el('div', '', el('h3', '', 'Valley and picture'), slide('Time of day', 'hour', { min: 5, max: 22, step: 0.25, show: clock }), pick('Weather', 'weather', [['clear', 'Clear'], ['changing', 'Mixed'], ['snow', 'Snow'], ['fog', 'Fog']]), pick('Clock', 'clock', [[false, 'Stopped'], [true, 'Running']]), pick('Detail', 'detail', [['low', 'Low'], ['medium', 'Medium'], ['high', 'High']]), pick('Intro film', 'intro', ON_OFF), pick('Show frame rate', 'frameRate', ON_OFF)),
      el('div', '', el('h3', '', 'Controls'), slide('Look speed', 'lookSpeed', { step: 5 }), pick('Invert look', 'invertLook', ON_OFF), slide('Camera shake', 'shake', { step: 5 }), pick('Race your best run', 'ghost', ON_OFF), row('Keys and gamepad', arm('Show controls', () => ui.open('keys'), { size: 's' })), row('Credits', arm('Show credits', () => ui.open('credits'), { size: 's' }))),
      el('div', '', el('h3', '', 'Sound and plates'), row('Volume', volume.control, volume.value), slide('Music', 'music', { step: 5, show: (v) => (v ? percent(v) : 'Off') }), pick('Speed in', 'units', [['km/h', 'km/h'], ['mph', 'mph']]), pick('Plate size', 'plateSize', [['small', 'Small'], ['normal', 'Normal'], ['large', 'Large']]), pick('Plates while riding', 'plates', ON_OFF), pick('Minimap', 'minimap', [['turn', 'Turns'], ['north', 'North up'], ['off', 'Off']]))), this.primary));
    this.root.setAttribute('aria-label', 'Settings'); volume.control.step = 5; this._drag();
  }
  _drag() {
    const b = this.line, move = (m) => { const v = Math.round(Math.max(SNOW[0], Math.min(SNOW[1], m)) / 20) * 20; if (v === this.snow) return; this.snow = v; this._place(); clearTimeout(this.later); this.later = setTimeout(() => this.ui.settings.set('snowLine', v), 60); };
    b.addEventListener('pointerdown', (e) => { b.setPointerCapture(e.pointerId); const y = e.clientY, from = this.snow; const go = (q) => move(from - ((q.clientY - y) / this.h) * (HIGH - LOW)); b.addEventListener('pointermove', go); b.addEventListener('lostpointercapture', () => b.removeEventListener('pointermove', go), { once: true }); });
    b.step = (by) => move(this.snow + by * 20); b.addEventListener('keydown', (e) => { const by = { ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1, PageUp: 5, PageDown: -5 }[e.key]; if (by) { e.preventDefault(); e.stopPropagation(); b.step(by); } });
  }
  _place() { this.line.note.textContent = metres(this.snow); this.line.setAttribute('aria-valuenow', this.snow); this.line.setAttribute('aria-valuetext', metres(this.snow)); this.line.style.setProperty('--y', `${this._y(this.snow)}px`); this._paint(); }
  _y(m) { return this.h - ((m - LOW) / (HIGH - LOW)) * this.h; }
  _paint() {
    const t = this.ui.game.terrain; if (!t || !this.w) return; const { canvas, w, h } = this, px = Math.min(2, devicePixelRatio || 1), ctx = canvas.getContext('2d'), k = this.m.u, x0 = 420, x1 = 8120, at = (x) => ((x - x0) / (x1 - x0)) * w;
    if (canvas.width !== Math.round(w * px) || canvas.height !== Math.round(h * px)) { canvas.width = Math.round(w * px); canvas.height = Math.round(h * px); this.heights = null; }
    if (!this.heights) this.heights = Array.from({ length: Math.ceil(w / 2) + 1 }, (_, i) => { const x = x0 + ((i * 2) / w) * (x1 - x0); let s = 0; for (let d = -2; d <= 2; d++) s += t.height(x + d * 5, sectionZ(x)); return s / 5; });
    const hs = this.heights, n = hs.length, y = hs.map((m) => this._y(m)); ctx.setTransform(px, 0, 0, px, 0, 0); ctx.clearRect(0, 0, w, h);
    ctx.beginPath(); ctx.moveTo(0, h); for (let i = 0; i < n; i++) ctx.lineTo(i * 2, y[i]); ctx.lineTo(w, h); ctx.closePath(); ctx.fillStyle = '#F0EADB'; ctx.fill();
    ctx.beginPath(); const metre = (x1 - x0) / w; for (let i = 1; i < n - 1; i++) { const slope = (hs[i + 1] - hs[i - 1]) / (4 * metre); if (Math.abs(slope) < 0.95) continue; const r = Math.sin(i * 91.7) * 0.5 + 0.5, l = (5 + r * 11) * k; ctx.moveTo(i * 2 + r, y[i] + 1.5); ctx.lineTo(i * 2 + r - Math.sign(slope) * l * 0.25, y[i] + 1.5 + l); } ctx.strokeStyle = '#4E4A4D'; ctx.lineWidth = 0.8; ctx.stroke();
    ctx.lineJoin = ctx.lineCap = 'round'; for (const snowy of [false, true]) { ctx.beginPath(); let on = false; for (let i = 0; i < n; i++) { if (hs[i] >= this.snow === snowy) { if (on) ctx.lineTo(i * 2, y[i]); else ctx.moveTo(i * 2, y[i]); on = true; } else { if (on) ctx.lineTo(i * 2, y[i]); on = false; } } ctx.strokeStyle = snowy ? '#468CBE' : '#B0743C'; ctx.lineWidth = snowy ? 4 * k : 2.5 * k; ctx.stroke(); }
    const line = Math.round(this._y(this.snow)) + 0.5; ctx.beginPath(); ctx.setLineDash([9 * k, 5 * k]); ctx.moveTo(0, line); ctx.lineTo(w, line); ctx.strokeStyle = '#468CBE'; ctx.lineWidth = 2; ctx.stroke(); ctx.setLineDash([]);
    ctx.textBaseline = 'alphabetic'; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(250, 248, 241, 0.92)'; const name = (text, x, up, size, colour = '#111', style = '') => { ctx.font = `${style}400 ${Math.max(15, size * k)}px ${SERIF}`; ctx.fillStyle = colour; const X = Math.max(18 * k, Math.min(w - 40, at(x))), Y = this._y(t.height(x, sectionZ(x))) - up * k; ctx.strokeText(text, X, Y); ctx.fillText(text, X, Y); };
    ctx.textAlign = 'left'; name('Birg', 520, 14, 20); ctx.textAlign = 'center'; name('Mürren', 3240, 20, 26); name('Weisse Lütschine', 4340, 44, 17, '#267FC7', 'italic ');
    ctx.font = `400 ${Math.max(14, 15 * k)}px "Oberland Plate"`; ctx.fillStyle = '#5B5852'; ctx.textAlign = 'left'; ctx.fillText('West', 12, h - 9); ctx.textAlign = 'right'; ctx.fillText('East', w - 12, h - 9);
  }
  layout(m) { this.m = m; if (this.root.isConnected && !this.root.hidden) this._size(); }
  _size() { this.w = this.section.clientWidth; this.h = this.section.clientHeight; this.heights = null; this._place(); }
  /** Bring every control up to date with what the game is doing now. */
  refresh() { for (const f of this.sync) f(); }
  show() { this.snow = Math.round(this.ui.settings.get('snowLine') / 20) * 20; this.refresh(); this._size(); return this.primary; }
  hide() {}
}
