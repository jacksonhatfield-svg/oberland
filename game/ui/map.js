// The map: the whole sheet, moved and zoomed by mouse, touch, keys or stick, with every place on it a button.
import { PLACES, nearestPlace } from '../places.js';
import { SPORTS } from '../sports/index.js';
import { Sheet } from './sheet/view.js';
import { arm, el, metres, namePlate } from './dom.js';

const minor = (s) => (s < 0.2 ? 50 : s < 0.33 ? 40 : 20), nameOf = (id) => SPORTS.find((s) => s.id === id)?.name || '';
const LEGEND = [
  ['Place you can go to', '<path d="M20 3l8 8-8 8-8-8z" fill="#FFCB05" stroke="#111"/>'], ['Your last run', '<path d="M1 11h38" stroke="#C8007A" stroke-width="4"/>'], ['Railway', '<path d="M1 11h38M5 7v8M12 7v8M19 7v8M26 7v8M33 7v8" stroke="#D8232A" stroke-width="1.6"/>'],
  ['Lift or cable car', '<path d="M1 11h38" stroke="#111"/><path d="M6 11h.01M15 11h.01M24 11h.01M33 11h.01" stroke="#111" stroke-width="5" stroke-linecap="round"/>'], ['Road', '<path d="M1 11h38" stroke="#111" stroke-width="2"/>'], ['Stream', '<path d="M1 12c7-6 12 4 19 0s12-5 19-1" fill="none" stroke="#267FC7" stroke-width="2"/>'],
  ['Contours', '<path d="M1 7c12-3 24 2 38-1M1 12c12-3 24 2 38-1M1 17c12-3 24 2 38-1" fill="none" stroke="#B0743C" stroke-width="1.3"/>'], ['Contours on snow', '<path d="M1 7c12-3 24 2 38-1M1 12c12-3 24 2 38-1M1 17c12-3 24 2 38-1" fill="none" stroke="#468CBE" stroke-width="1.3"/>'],
  ['Rock', '<path d="M3 4l3 13M9 5l2 12M15 3l3 13M21 5l2 12M27 4l3 13M33 5l3 12" stroke="#4E4A4D"/>'], ['Forest', '<path d="M1 4h38v14H1z" fill="#C4DBAA"/>'],
];

export class MapScreen {
  constructor(ui) {
    this.ui = ui; const canvas = el('canvas'), g = ui.game; this.canvas = canvas; canvas.setAttribute('aria-hidden', 'true');
    this.sheet = new Sheet(canvas, ui.store, { minor, onMove: () => this._pins() });
    this.pins = PLACES.map((p) => { const b = el('button', 'pin', el('i')); b.type = 'button'; b.place = p; b.setAttribute('aria-label', `${p.name}, ${nameOf(p.sport)}`); b.addEventListener('focus', () => this._choose(p)); b.addEventListener('click', () => this.go.focus({ preventScroll: true })); return b; });
    this.name = namePlate(); this.go = arm('Go here', () => this._go(), { cls: 'go' }); this.sign = el('div', 'sign', el('i', 'pole'), this.name, this.go); this.sign.hidden = true;
    this.run = arm('Ride it again', () => { g.respawn(); g.play(); }, { size: 's' }); this.lines = el('div', 'lines'); this.steps = el('span', '', ''); this.scaleBar = el('div', 'scale-bar', el('i')); this.back = arm('Back', () => ui.closeMap(), { key: 'M', left: true });
    const zoom = (text, label, f) => { const b = el('button', 'square', text); b.type = 'button'; b.setAttribute('aria-label', label); b.addEventListener('click', () => this.sheet.zoom(f)); return b; };
    this.legend = el('ul', 'legend', ...LEGEND.map(([text, art]) => { const li = el('li'); li.innerHTML = `<svg viewBox="0 0 40 22" aria-hidden="true">${art}</svg><span>${text}</span>`; return li; }));
    this.field = el('div', 'field', ...this.pins, this.sign); this.root = el('section', 'screen map paper', canvas, this.field, el('div', 'zoom', zoom('+', 'Closer', 1.6), zoom('–', 'Further out', 1 / 1.6)),
      el('aside', '', el('h2', '', 'Oberland'), el('p', '', 'Lauterbrunnen valley, winter'), this.lines, el('h3', 'legend-head', 'Legend'), this.legend, this.scaleBar, this.back)); this.root.setAttribute('aria-label', 'Map'); this._mouse();
  }
  layout(m) {
    this.m = m; const side = m.small ? Math.max(168, m.w * 0.27) : 334 * m.u, box = m.small ? { x: 12, y: 12, w: m.w - side - 24, h: m.h - 24 } : { x: Math.max(43, 44 * m.u), y: Math.max(36, 44 * m.u), w: m.w - side - 6 * m.u - Math.max(43, 44 * m.u), h: m.h - 45 * m.u - Math.max(36, 44 * m.u) }; for (const k of Object.keys(box)) box[k] = Math.round(box[k]);
    for (const k of ['x', 'y', 'w', 'h']) this.root.style.setProperty(`--${k}`, `${box[k]}px`); this.sheet.figures = !m.small; const s = this.sheet.s; this.sheet.resize(m.w, m.h, box, m.u); if (!this.opened) this.sheet.look(4170, 3900, box.w / 7540); else if (s !== this.sheet.s) this._pins();
  }
  /** Draw the usual opening view ahead of time, so the map opens finished. */
  warm() { if (!this.sheet.visible) this.sheet.warm(); }
  show() {
    const g = this.ui.game, { run } = this.ui, now = run.summary(), ride = now.distance > 60 ? now : run.last, p = g.player.pos, inPlay = this.ui.from !== 'title'; this.opened = true; this.sheet.marks = PLACES;
    this.sheet.route = ride ? { points: ride.line, width: 4 } : null; this.sheet.me = inPlay ? { x: p.x, z: p.z, yaw: g.player.yaw } : null; this.sheet.lettering = null; this._lines(ride); this._drop(); this.sheet.show(true); this._poll();
    return this.back;
  }
  hide() { this.sheet.show(false); cancelAnimationFrame(this.pad); }
  _lines(ride) {
    const g = this.ui.game, lines = g.lines || []; if (ride) this.run.note.textContent = metres(ride.drop);
    this.lines.replaceChildren(...(lines.length ? [el('h3', '', 'Lines'), ...lines.map((l) => arm(l.name, () => g.startLine(l.id), { size: 's', note: metres(l.drop) }))] : []), ...(ride && this.ui.from !== 'title' ? [el('h3', '', 'Last run'), this.run] : [])); if (this.lines.childNodes.length) this.lines.append(el('p', 'small', 'Figures show the drop, top to bottom.'));
  }
  _choose(place, spot) {
    const t = this.ui.game.terrain, at = place || spot, near = nearestPlace(at.x, at.z); this.target = { place, spot }; this.name.set(place ? place.name : near ? `Near ${near.name}` : 'Open ground', place?.alt || t.height(at.x, at.z)); this.go.note.textContent = nameOf(place ? place.sport : this.ui.game.sport.id);
    for (const b of this.pins) b.classList.toggle('is', b.place === place); this.sign.hidden = false; this.sign.classList.toggle('spot', !place); this.sign.style.animation = 'none'; void this.sign.offsetWidth; this.sign.style.animation = ''; this._pins(); this._into(at);
  }
  /** Move the sheet only as far as it takes to have the chosen spot and its sign in full view. */
  _into({ x, z }) {
    const { sheet: s, m } = this, [u, v] = s.toScreen(x, z), b = s.box, room = [36, Math.min(b.h * 0.6, 170 * m.u), Math.min(b.w * 0.75, 300 * m.u), 30]; let dx = 0, dz = 0;
    if (u < b.x + room[0]) dx = u - b.x - room[0]; else if (u > b.x + b.w - 40) dx = u - b.x - b.w + 40; if (v < b.y + 24) dz = v - b.y - 24; else if (v > b.y + b.h - room[3]) dz = v - b.y - b.h + room[3];
    if (dx || dz) s.glide({ cx: s.cx + dx / s.s, cz: s.cz + dz / s.s });
  }
  _drop() { this.target = null; this.sign.hidden = true; for (const b of this.pins) b.classList.remove('is'); }
  _go() { const { place, spot } = this.target, g = this.ui.game; if (place) g.travel(place.id); else g.travelTo(spot.x, spot.z); g.play(); }
  /** Keep the buttons on their places. Runs after every redraw of the sheet. */
  _pins() {
    const s = this.sheet, b = s.box; if (!this.m) return;
    for (const pin of this.pins) { const [u, v] = s.toScreen(pin.place.x, pin.place.z), out = u < b.x || v < b.y || u > b.x + b.w || v > b.y + b.h; pin.style.transform = `translate(${u - b.x}px, ${v - b.y}px)`; if (pin.out !== out) { pin.out = out; pin.classList.toggle('out', out); } }
    if (this.target) { // the sign stands up from its spot, or hangs below it near the top of the sheet; it leans away from the right edge
      const at = this.target.place || this.target.spot, [u, v] = s.toScreen(at.x, at.z), w = this.sign.offsetWidth, tall = this.sign.offsetHeight, below = v - b.y < tall + 6, shift = Math.max(6, Math.min(b.w - w - 6, u - b.x - 30 * this.m.u)); this.sign.classList.toggle('below', below);
      this.sign.style.left = `${shift}px`; this.sign.style.top = `${below ? v - b.y : v - b.y - tall}px`; this.sign.style.setProperty('--foot', `${u - b.x - shift}px`); this.sign.style.visibility = u < b.x || u > b.x + b.w || v < b.y || v > b.y + b.h ? 'hidden' : '';
    }
    const km = 1000 * s.s, unit = [2000, 1000, 500, 200, 100].find((q) => q * s.s <= 150 * this.m.u) || 100; if (this._km !== `${km.toFixed(1)}`) { this._km = km.toFixed(1); this.scaleBar.firstChild.style.width = `${unit * s.s}px`; this.scaleBar.dataset.text = unit >= 1000 ? `${unit / 1000} km` : `${unit} m`; this.legend.children[6].lastChild.textContent = `Contours, ${minor(s.s)} m`; }
  }
  _mouse() {
    const f = this.field, touch = new Map(); let from = null, moved = 0, trail = [], gap = 0;
    f.addEventListener('pointerdown', (e) => { if (e.target.closest('button')) return; f.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.clientX, e.clientY]); from = [e.clientX, e.clientY]; moved = 0; trail = []; this.sheet.throwBy(0, 0); gap = 0; });
    f.addEventListener('pointermove', (e) => {
      const was = touch.get(e.pointerId); if (!was) return; const dx = e.clientX - was[0], dy = e.clientY - was[1]; touch.set(e.pointerId, [e.clientX, e.clientY]); moved += Math.abs(dx) + Math.abs(dy);
      if (touch.size === 2) { const [a, b] = [...touch.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]); if (gap) this.sheet.zoom(d / gap, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); gap = d; return; }
      if (moved > 4) { this.sheet.drag(dx, dy); trail.push([e.timeStamp, dx, dy]); if (trail.length > 5) trail.shift(); }
    });
    const up = (e) => {
      if (!touch.delete(e.pointerId) || touch.size) return; if (moved <= 4 && e.type === 'pointerup') { if (!this.sign.hidden) return this._drop(); const [x, z] = this.sheet.toWorld(from[0], from[1]); this._choose(null, { x, z }); return; }
      const last = trail[trail.length - 1], span = last ? (last[0] - trail[0][0]) / 1000 : 0; if (span > 0 && e.timeStamp - last[0] < 60) this.sheet.throwBy(trail.reduce((a, t) => a + t[1], 0) / span, trail.reduce((a, t) => a + t[2], 0) / span);
    };
    f.addEventListener('pointerup', up); f.addEventListener('pointercancel', up);
    this.root.addEventListener('wheel', (e) => { e.preventDefault(); this.sheet.zoom(Math.exp(-Math.max(-60, Math.min(60, e.deltaY)) * (e.ctrlKey ? 0.012 : 0.005)), e.clientX, e.clientY); }, { passive: false });
  }
  key(e) { if (e.key === '+' || e.key === '=') this.sheet.zoom(1.6); else if (e.key === '-') this.sheet.zoom(1 / 1.6); }
  /** The right stick moves the sheet and the triggers zoom it. */
  _poll() {
    this.pad = requestAnimationFrame((t) => { const p = navigator.getGamepads?.().find((q) => q?.connected && q.mapping === 'standard'); if (p) { const dt = Math.min(0.05, (t - (this.padT || t)) / 1000), [x, y] = [p.axes[2], p.axes[3]].map((v) => (Math.abs(v) < 0.15 ? 0 : v)), z = p.buttons[7].value - p.buttons[6].value; if (x || y) this.sheet.drag(-x * 900 * dt, -y * 900 * dt); if (Math.abs(z) > 0.1) this.sheet.zoom(Math.exp(z * 1.6 * dt)); } this.padT = t; this._poll(); });
  }
}
