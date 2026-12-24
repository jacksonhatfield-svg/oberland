// The screen of photo mode: a frame over the valley with a paper margin inside its foot, one plate of cells for the camera, the light and the picture, and the print that comes out.
import './photo.css';
import { clock } from '../settings.js';
import { arm, cap, choice, el, metres, put, slider } from './dom.js';

const MOVE = { KeyW: ['z', 1], KeyS: ['z', -1], KeyD: ['x', 1], KeyA: ['x', -1], KeyE: ['y', 1], KeyQ: ['y', -1] }, PAD = { hide: 2, save: 3, wide: 4, long: 5, down: 6, up: 7 };
const LENSES = [14, 24, 35, 50, 85, 135, 200], STOPS = [1.4, 2, 2.8, 4, 5.6, 8, 11], SHARP = STOPS.length, WIDE = 0.55; // the widest opening is a lens half a metre across: small enough to believe, large enough to see
const SHAPES = { '3:2': [3 / 2, 'A print.'], '16:9': [16 / 9, 'A television.'], '1:1': [1, 'A square.'], '4:5': [4 / 5, 'Upright, for a feed.'], '9:16': [9 / 16, 'A whole phone screen.'], Whole: [0, 'As large as this window.'] };
const SHEET = { w: 656, strip: 62, in: 18, serif: '"Oberland Sheet", serif', plate: '"Oberland Plate", "Helvetica Neue", Arial, sans-serif' }; // the drawing's own measures, for a picture 656 on its shorter side
const dead = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85), toMm = (v) => { const i = Math.min(LENSES.length - 2, Math.floor(v)); return LENSES[i] * (LENSES[i + 1] / LENSES[i]) ** (v - i); }, fromMm = (mm) => { let i = 0; while (i < LENSES.length - 2 && mm > LENSES[i + 1]) i++; return i + Math.log(mm / LENSES[i]) / Math.log(LENSES[i + 1] / LENSES[i]); };
const opening = (v) => (v === SHARP ? 0 : WIDE * STOPS[0] / STOPS[v]), labels = (list) => list.map((text, i) => [i, text]);

/** What the hands do, shown for a moment when the frame goes up. */
export const photoTips = () => el('div', 'photo-tips plate', ...[['WASD', 'Move'], ['Q', ''], ['E', 'Down and up'], ['Mouse', 'Look'], ['O', 'Back']].map(([key, does]) => el('span', '', cap(key), does)));

export class Photo {
  constructor(ui, canvas) {
    this.ui = ui; this.canvas = canvas; this.held = new Set(); this.padWas = 0; this.open = -1; this.shape = '3:2'; this.caption = true; this.stop = SHARP; const m = () => ui.game.photo, put1 = (name) => (v) => m().set(name, v);
    // each cell: its name, what it says, and either a scale or a few choices
    this.cells = [
      { name: 'Lens', wide: 86, says: () => `${Math.round(m().lens)} mm`, line: () => (m().lens < 30 ? 'Wide. Takes in the whole valley.' : m().lens < 70 ? 'Much as the eye sees it.' : 'Long. Brings the mountains close.'), scale: { max: 6, step: 0.25, marks: labels(LENSES) }, get: () => fromMm(m().lens), set: (v) => m().set('lens', toMm(v)) },
      { name: 'Tilt', wide: 74, says: () => (m().tilt ? `${Math.abs(m().tilt)} ${m().tilt < 0 ? 'left' : 'right'}` : 'Level'), line: () => 'Leans the camera.', scale: { min: -30, max: 30, step: 2, marks: [[-30, '30 left'], [-20, '20'], [-10, '10'], [0, 'Level'], [10, '10'], [20, '20'], [30, '30 right']] }, get: () => m().tilt, set: put1('tilt') },
      { name: 'Focus', wide: 78, says: () => (m().sharp === 'rider' ? 'Rider' : m().sharp === 'far' ? 'Far' : 'Point'), line: () => 'Or click anything in the picture.', list: [['rider', 'Rider'], ['far', 'Far'], ['point', 'Point']], get: () => (m().sharp.x != null ? 'point' : m().sharp), set: (v) => { m().set('sharp', v === 'point' ? { x: 0.5, y: 0.5 } : v); if (this.stop === SHARP) this._stop(3); } },
      { name: 'Blur', wide: 90, says: () => (this.stop === SHARP ? 'All sharp' : `f/${STOPS[this.stop]}`), line: () => (this.stop === SHARP ? 'Everything is sharp, near and far.' : this.stop === 0 ? 'Wide open. Only what you focus on is sharp.' : this.stop < 4 ? 'A soft background.' : 'A little softness, far away.'), scale: { max: SHARP, marks: labels([...STOPS.map((n) => `f/${n}`), 'All sharp']) }, get: () => this.stop, set: (v) => this._stop(v) },
      { name: 'Time', wide: 72, says: () => clock(ui.game.sky.hour), line: () => 'The hour of the picture. The ride keeps its own.', scale: { min: 5, max: 22, step: 0.1, by: 0.5, marks: [6, 9, 12, 15, 18, 21].map((h) => [h, clock(h)]) }, get: () => ui.game.sky.hour, set: put1('hour') },
      { name: 'Weather', wide: 86, says: () => ({ clear: 'Clear', changing: 'Mixed', snow: 'Snow', fog: 'Fog' })[m().weather], line: () => 'For the picture only.', list: [['clear', 'Clear'], ['changing', 'Mixed'], ['snow', 'Snow'], ['fog', 'Fog']], get: () => m().weather, set: put1('weather') },
      { name: 'Light', wide: 68, says: () => (m().exposure > 0 ? `+${m().exposure}` : String(m().exposure)), line: () => 'In stops. Each one doubles or halves it.', scale: { min: -2, max: 2, step: 0.25, marks: [[-2, '-2'], [-1, '-1'], [0, '0'], [1, '+1'], [2, '+2']] }, get: () => m().exposure, set: put1('exposure') },
      { name: 'Look', wide: 140, says: () => ({ plain: 'As it is', warm: 'Warm', cold: 'Cold', mono: 'Black and white', print: 'Old print' })[m().film], line: () => 'The film in the camera.', list: [['plain', 'As it is'], ['warm', 'Warm'], ['cold', 'Cold'], ['mono', 'Black and white'], ['print', 'Old print']], get: () => m().film, set: put1('film') },
      { name: 'Shape', wide: 74, says: () => this.shape, line: () => SHAPES[this.shape][1], list: Object.keys(SHAPES).map((s) => [s, s]), get: () => this.shape, set: (v) => { this.shape = v; this._frame(); } },
      { name: 'Rider', wide: 62, says: () => (m().rider ? 'In' : 'Out'), line: () => 'Out leaves the valley to itself.', list: [[true, 'In'], [false, 'Out']], get: () => m().rider, set: put1('rider') },
      { name: 'Caption', wide: 78, says: () => (this.caption ? 'Map' : 'Off'), line: () => 'A margin like that of a map sheet, printed with the picture.', list: [[true, 'Map'], [false, 'Off']], get: () => this.caption, set: (v) => { this.caption = v; this._frame(); } },
    ];
    this.bar = el('div', 'plate cells'); for (const [i, c] of this.cells.entries()) { c.value = el('b'); c.el = el('button', '', el('span', '', c.name), c.value); c.el.type = 'button'; c.el.style.setProperty('--w', c.wide); c.el.addEventListener('click', () => this._open(this.open === i ? -1 : i)); this.bar.append(c.el); c.control = c.list ? choice(c.list, (v) => this._set(c, v)) : this._scale(c); }
    this.sheet = el('div', 'plate drawer'); this.sheet.hidden = true;
    const hide = arm('Hide', () => this._bare(true), { key: 'H', cls: 'flat' }), out = canShare() ? 'share' : canCopy() ? 'copy' : null; this.save = arm('Save', () => this._keep('save'), { key: 'Enter' });
    this.foot = el('div', 'foot', this.bar, el('div', 'does', hide, out ? arm(out === 'share' ? 'Share' : 'Copy', () => this._keep(out), { cls: 'flat' }) : null, this.save)); this.said = el('p', 'plate said'); this.said.setAttribute('role', 'status');
    this.place = el('b'); this.when = el('span'); this.where = el('span'); this.strip = el('div', 'strip', el('div', '', this.place, this.when), el('div', '', el('b', '', 'Oberland'), this.where)); this.mark = el('i', 'focus-mark'); this.frame = el('div', 'frame-of', this.mark, this.strip, el('i', 'corners'));
    this.proof = el('div', 'proof'); this.another = arm('Take another', () => this._proof(null), { key: 'Esc', left: true }); this.after = el('div', 'print', this.proof, el('div', 'does', this.another, canCopy() ? arm('Copy', () => this._keep('copy')) : null, canShare() ? arm('Share', () => this._keep('share')) : null)); this.after.hidden = true;
    this.root = el('section', 'screen photo', this.frame, this.sheet, this.foot, this.after, this.said); this.root.setAttribute('aria-label', 'Photo'); this.root.hidden = true; ui.screens.photo = this; ui.root.append(this.root); this.tips = ui.root.querySelector('.photo-tips'); ui.layout();
    const on = (t, ev, fn, opt) => { t.addEventListener(ev, fn, opt); ui.off.push(() => t.removeEventListener(ev, fn, opt)); };
    on(window, 'keyup', (e) => { this.held.delete(e.code); if (e.key === 'Meta') this.held.clear(); }); on(window, 'blur', () => this.held.clear());
    on(window, 'keydown', (e) => { if (this.root.hidden || !e.key.startsWith('Arrow') || e.metaKey || e.ctrlKey || e.altKey) return; e.preventDefault(); e.stopPropagation(); this._arrow(e.key.slice(5)); }, true); // before the interface moves its focus
    // a click without a drag says what to focus on
    let down = null; on(canvas, 'mousedown', (e) => { down = [e.clientX, e.clientY]; }); on(canvas, 'mouseup', (e) => {
      if (!down || this.root.hidden || !this.after.hidden || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return; const f = m().frame, x = (e.clientX - f.x) / f.w, y = (e.clientY - f.y) / f.h; if (x < 0 || y < 0 || x > 1 || y > 1) return;
      m().set('sharp', { x, y }); if (this.stop === SHARP) this._stop(3); this.seen = 1.4; this.refresh();
    });
  }
  /** A bar of map scale with its figures. */
  _scale(c) {
    const { min = 0, max, step = 1, marks } = c.scale, s = slider({ min, max, step, show: () => c.says(), input: (v) => this._set(c, v) }), at = (v) => (v - min) / (max - min); s.control.setAttribute('aria-label', c.name);
    const figures = el('div', 'figures', ...marks.map(([v, text]) => { const f = el('span', '', text); f.style.setProperty('--at', at(v)); return f; })); return { control: el('div', 'ruler', s.control, figures), set: (v) => s.set(v), input: s.control };
  }
  _set(c, v) { c.set(v); this.refresh(); }
  _stop(v) { this.stop = v; this.ui.game.photo.set('aperture', opening(v)); }
  _open(i) { this.open = i; const c = this.cells[i]; this.sheet.hidden = !c; for (const o of this.cells) { o.el.classList.toggle('is', o === c); o.el.setAttribute('aria-expanded', o === c); } if (c) { this.sheet.replaceChildren(el('header', '', el('b', '', c.name), (this.line = el('span'))), c.control.control); } this.refresh(); }
  /** Up and down choose the cell, left and right change it, so that the mouse can stay on the camera. */
  _arrow(way) {
    if (this.bare) return this._bare(false); if (!this.after.hidden) { const all = [...this.after.querySelectorAll('button')], at = all.indexOf(document.activeElement); all[Math.max(0, Math.min(all.length - 1, at + (way === 'Left' || way === 'Up' ? -1 : 1)))].focus(); return; }
    const n = this.cells.length; if (way === 'Up' || way === 'Down' || this.open < 0) return this._open(this.open < 0 ? 0 : (this.open + (way === 'Down' ? 1 : n - 1)) % n);
    const c = this.cells[this.open], by = way === 'Right' ? 1 : -1; if (c.list) { const i = c.list.findIndex(([v]) => v === c.get()), next = c.list[i + by]; if (next) this._set(c, next[0]); } else { const { min = 0, max, step = 1, by: pace = step } = c.scale; this._set(c, Math.max(min, Math.min(max, Math.round((c.get() + by * pace) / step) * step))); }
  }

  layout(m) { this.m = m; if (this.root && !this.root.hidden) this._frame(); }
  /** Fit the picture between the top and the cells. Its margin of paper is part of it, and the lens sees only what is left above. */
  _frame() {
    const mode = this.ui.game.photo, W = innerWidth, H = innerHeight, { u } = this.m, whole = this.shape === 'Whole', a = SHAPES[this.shape][0] || W / H, top = whole ? 0 : 30 * u, room = whole ? H : H - top - Math.max(W < 1160 ? 130 : 100, 189 * u), w = Math.min(W - (whole ? 0 : 56 * u), room * a), h = w / a, k = Math.min(w, h) / SHEET.w, strip = this.caption ? SHEET.strip * k : 0, f = mode.frame;
    Object.assign(f, { x: (W - w) / 2, y: top + (room - h) / 2, w, h: h - strip }); mode.whole = a; mode.aspect = f.w / f.h; Object.assign(this.frame.style, { left: `${f.x}px`, top: `${f.y}px`, width: `${w}px`, height: `${h}px` }); this.frame.style.setProperty('--k', `${k}px`); this.strip.hidden = !this.caption; this.frame.classList.toggle('whole', whole); mode.set('aspect', mode.aspect); this._mark();
  }
  _mark() { const { sharp } = this.ui.game.photo, f = this.ui.game.photo.frame, open = this.cells[this.open]?.name; this.mark.hidden = sharp.x == null || !(this.seen > 0 || open === 'Focus' || open === 'Blur'); if (sharp.x != null) { this.mark.style.left = `${sharp.x * f.w}px`; this.mark.style.top = `${sharp.y * f.h}px`; } }
  refresh() { for (const c of this.cells) put(c.value, c.says()); const c = this.cells[this.open]; if (c) { put(this.line, c.line()); c.control.set(c.get()); } this._write(); this._mark(); }
  _write() { const { name, height, time, at } = this.ui.game.photo.place; put(this.place, name); put(this.when, `${metres(height)}, ${this.date}, ${time}`); put(this.where, at); }
  show() {
    this.stop = SHARP; this.seen = 0; this.held.clear(); this.date = new Date().toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }); this.bare = false; this.root.classList.remove('bare'); this._proof(null); this._say(''); this._frame(); this._open(-1); return this.save;
  }
  hide() { this.held.clear(); this.sheetOf = null; this.proof.replaceChildren(); }
  /** H takes every plate away. Any key that does not move the camera brings them back. */
  _bare(on) { this.bare = on; this.root.classList.toggle('bare', on); this.tips.hidden = on; if (on) document.activeElement?.blur(); else this.save.focus({ preventScroll: true }); }
  _say(text, seconds = 0) { put(this.said, text); this.said.classList.toggle('on', !!text); this.sayT = seconds; }

  key(e) {
    if (MOVE[e.code] || e.key === 'Shift') return this.held.add(e.code); if (e.repeat) return;
    if (e.key === 'Enter' && this.after.hidden && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); return this._keep('save'); } if (this.bare) { if (e.key !== 'Escape') this._bare(false); } else if (e.code === 'KeyH' && this.after.hidden) this._bare(true);
  }
  /** Commands that mean something else here. On the gamepad the left stick moves the camera, the cross works the cells, Y saves and B goes back. */
  takes(name) {
    const pad = this.ui.game.input, way = { menuUp: 'Up', menuDown: 'Down', menuLeft: 'Left', menuRight: 'Right' }[name]; if (!this.after.hidden && (name === 'pause' || name === 'menuBack')) { this._proof(null); return true; } if (this.bare && name === 'pause') { this._bare(false); return true; }
    if (way) { if (pad.padDown.has({ Up: 12, Down: 13, Left: 14, Right: 15 }[way])) this._arrow(way); return true; } if (name === 'menuBack') { this.ui.photo(); return true; } return name === 'map' && pad.usingPad;
  }
  /** Once a frame: held keys and the gamepad become movement. */
  update(dt) {
    const mode = this.ui.game.photo, m = mode.move, pad = navigator.getGamepads?.().find((p) => p && p.connected && p.mapping === 'standard'); m.x = m.y = m.z = 0; m.fast = this.held.has('ShiftLeft') || this.held.has('ShiftRight'); if (this.after.hidden) for (const code of this.held) if (MOVE[code]) m[MOVE[code][0]] += MOVE[code][1];
    if (this.seen > 0 && (this.seen -= dt) <= 0) this._mark(); if (this.sayT > 0 && (this.sayT -= dt) <= 0) this._say(''); if (!pad || !this.after.hidden) return; const b = (i) => pad.buttons[i]?.value ?? 0, now = (b(PAD.hide) > 0.5 ? 1 : 0) | (b(PAD.save) > 0.5 ? 2 : 0), hit = now & ~this.padWas; this.padWas = now; m.x += dead(pad.axes[0] ?? 0); m.z -= dead(pad.axes[1] ?? 0); m.y += b(PAD.up) - b(PAD.down);
    const zoom = (b(PAD.long) > 0.5 ? 1 : 0) - (b(PAD.wide) > 0.5 ? 1 : 0); if (zoom) { mode.set('lens', Math.min(200, Math.max(14, mode.lens * Math.exp(zoom * dt * 0.9)))); this.refresh(); } if (hit & 1) this._bare(!this.bare); if (hit & 2) this._keep('save');
  }

  /** Put the picture on its sheet: the margin is drawn again at the picture's own size. */
  print = (picture, w, h) => {
    const out = el('canvas'), c = out.getContext('2d'), k = Math.min(w, h) / SHEET.w; out.width = w; out.height = h; c.fillStyle = '#faf8f1'; c.fillRect(0, 0, w, h); c.drawImage(picture, 0, 0); if (!this.caption) return out;
    const { name, height, time, at } = this.ui.game.photo.place, y = h - SHEET.strip * k, text = (s, size, face, x, base) => { c.font = `400 ${size * k}px ${face}`; c.fillText(s, x, y + base * k); }; c.fillStyle = '#111'; c.textBaseline = 'alphabetic';
    text(name, 26, SHEET.serif, SHEET.in * k, 32); text(`${metres(height)}, ${this.date}, ${time}`, 14, SHEET.plate, SHEET.in * k, 50); c.textAlign = 'right'; text('Oberland', 22, SHEET.serif, w - SHEET.in * k, 30); text(at, 14, SHEET.plate, w - SHEET.in * k, 50); return out;
  };
  /** Lay the print on the view, or take it away again. */
  _proof(sheet) { this.after.hidden = !sheet; this.root.classList.toggle('done', !!sheet); this.tips.hidden = !!sheet; if (sheet) { this.sheetOf = sheet; this.proof.replaceChildren(sheet); this.proof.style.setProperty('--a', sheet.width / sheet.height); this.another.focus({ preventScroll: true }); } else { this.sheetOf = null; this.proof.replaceChildren(); this._say(''); if (this.ui.game.state === 'photo') this.save.focus({ preventScroll: true }); } }
  async _keep(use) {
    if (this.busy) return; this.busy = true; const { photo } = this.ui.game, { name, time } = photo.place, file = `oberland-${name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-')}-${time.replace(':', '')}.jpg`, had = this.sheetOf;
    const taken = had ? Promise.resolve(had) : photo.take(use), as = (type) => taken.then((c) => new Promise((yes, no) => c.toBlob((b) => (b ? yes(b) : no(new Error('empty'))), type, 0.93)));
    try {
      if (use === 'copy') { await navigator.clipboard.write([new ClipboardItem({ 'image/png': as('image/png') })]); this._say('Copied. Paste it into a message.', 4); }
      else if (use === 'share') await navigator.share({ files: [new File([await as('image/jpeg')], file, { type: 'image/jpeg' })] });
      else { const url = URL.createObjectURL(await as('image/jpeg')), a = el('a'); a.href = url; a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); if (this.ui.game.state === 'photo') { this._bare(false); this._proof(await taken); this._say('Saved to your downloads'); } }
    } catch (err) { if (err?.name !== 'AbortError' && err?.message !== 'left') this._say(use === 'save' ? 'The picture could not be saved' : use === 'copy' ? 'The browser did not allow copying' : 'The browser did not allow sharing', 5); }
    this.busy = false;
  }
}
/** Only browsers that take a picture file can hand one to other apps. */
function canShare() { try { return !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'a.jpg', { type: 'image/jpeg' })] }); } catch { return false; } }
const canCopy = () => !!(navigator.clipboard?.write && window.ClipboardItem);
