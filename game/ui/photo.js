// The screen of photo mode: the picture lies on a sheet as a map does, inside its neat line, and the controls stand in the margin.
import './photo.css';
import { clock } from '../settings.js';
import { LENS, SHAPES } from '../photo.js';
import { arm, cap, choice, el, metres, put, row, slider } from './dom.js';

const MOVE = { KeyW: ['z', 1], KeyS: ['z', -1], KeyD: ['x', 1], KeyA: ['x', -1], KeyE: ['y', 1], KeyQ: ['y', -1] }, STEPS = 60, PAD = { hide: 2, save: 3, wide: 4, long: 5, down: 6, up: 7 };
const toMm = (v) => LENS[0] * (LENS[1] / LENS[0]) ** (v / STEPS), fromMm = (mm) => Math.round((Math.log(mm / LENS[0]) / Math.log(LENS[1] / LENS[0])) * STEPS), dead = (v) => (Math.abs(v) < 0.15 ? 0 : (v - Math.sign(v) * 0.15) / 0.85), signed = (v, unit) => `${v > 0 ? '+' : v < 0 ? '−' : ''}${Math.abs(v)}${unit}`;
const PLATE = { size: 0.03, pad: [0.017, 0.0085], inset: 0.036, line: 0.0016, gap: 0.6 }; // the caption, as shares of the picture's shorter side

/** What the hands do, shown for a moment when the picture is set up. */
export const photoTips = () => el('div', 'photo-tips', ...[[['Mouse'], 'Look round'], [['W', 'A', 'S', 'D'], 'Move'], [['Q', 'E'], 'Down and up'], [['H'], 'Picture only']].map(([caps, does]) => el('div', 'plate', ...caps.map(cap), el('span', '', does))));

export class Photo {
  constructor(ui, canvas) {
    this.ui = ui; this.canvas = canvas; this.held = new Set(); this.sync = []; this.padWas = 0; this.bare = false; const mode = () => ui.game.photo, set = (name) => (v) => { mode().set(name, v); this._after(name); };
    const slide = (label, opts, read, write) => { const c = slider({ ...opts, input: write }); this.sync.push(() => c.set(read())); return row(label, c.control, c.value); }, pick = (label, options, read, write) => { const c = choice(options, write); this.sync.push(() => c.set(read())); return row(label, c.control); };
    this.name = el('h2'); this.height = el('p', 'at'); this.status = el('p', 'status'); this.status.setAttribute('role', 'status');
    this.save = arm('Save the picture', () => this._keep('save'), { key: 'Enter', cls: 'primary' }); this.copy = arm('Copy', () => this._keep('copy'), { size: 's' }); this.share = arm('Share', () => this._keep('share'), { size: 's' }); this.leave = arm('Back', () => ui.photo(), { key: 'O', size: 's', left: true });
    this.copy.hidden = !(navigator.clipboard?.write && window.ClipboardItem); this.share.hidden = !canShare();
    this.panel = el('div', 'margin', el('header', '', this.name, this.height), el('div', 'rows',
      el('h3', '', 'Camera'), slide('Lens', { max: STEPS, show: (v) => `${Math.round(toMm(v))} mm` }, () => fromMm(mode().lens), (v) => set('lens')(toMm(v))), slide('Tilt', { min: -30, max: 30, show: (v) => signed(v, '°') }, () => mode().tilt, set('tilt')),
      slide('Soft focus', { step: 5, show: (v) => (v ? `${v}%` : 'Off') }, () => mode().soft, set('soft')), pick('Sharp on', [[false, 'Rider'], [true, 'A point']], () => !!mode().point, (v) => { mode().set('point', v ? { x: 0.5, y: 0.5 } : null); this._after('point'); }),
      el('h3', '', 'Light'), slide('Time', { min: 5, max: 22, step: 0.25, show: clock }, () => ui.game.sky.hour, set('hour')), pick('Weather', [['clear', 'Clear'], ['changing', 'Mixed'], ['snow', 'Snow'], ['fog', 'Fog']], () => mode().weather, set('weather')), slide('Exposure', { min: -2, max: 2, step: 0.25, show: (v) => signed(v, '') }, () => mode().exposure, set('exposure')),
      pick('Film', [['plain', 'Plain'], ['warm', 'Warm'], ['faded', 'Faded'], ['slide', 'Slide'], ['mono', 'Mono']], () => mode().film, set('film')),
      el('h3', '', 'Picture'), pick('Shape', [['wide', 'Wide'], ['square', 'Square'], ['portrait', 'Portrait'], ['story', 'Story']], () => mode().shape, set('shape')), pick('Rider', [[true, 'In'], [false, 'Out']], () => mode().rider, set('rider')), pick('Caption', [[true, 'On'], [false, 'Off']], () => mode().caption, set('caption'))),
    el('footer', '', this.save, el('div', 'arms', this.copy, this.share, this.leave), this.status));
    this.mark = el('i', 'mark'); this.says = el('b'); this.metres = el('span'); this.plate = el('div', 'legend', this.says, this.metres); this.picture = el('div', 'picture', this.mark, this.plate); this.back2 = el('div', 'plate tell', cap('H'), el('span', '', 'Show the controls'));
    this.root = el('section', 'screen photo', this.picture, this.back2, this.panel); this.root.setAttribute('aria-label', 'Photo'); this.root.hidden = true; ui.screens.photo = this; ui.root.append(this.root); this.tips = ui.root.querySelector('.photo-tips'); ui.layout();
    const on = (t, ev, fn) => { t.addEventListener(ev, fn); ui.off.push(() => t.removeEventListener(ev, fn)); };
    on(window, 'keyup', (e) => { this.held.delete(e.code); if (e.key === 'Meta') this.held.clear(); }); on(window, 'blur', () => this.held.clear());
    // a click without a drag says what to focus on
    let down = null; on(canvas, 'mousedown', (e) => { down = [e.clientX, e.clientY]; }); on(canvas, 'mouseup', (e) => {
      if (!down || this.root.hidden || Math.hypot(e.clientX - down[0], e.clientY - down[1]) > 4) return; const f = mode().frame, x = (e.clientX - f.x) / f.w, y = (e.clientY - f.y) / f.h; if (x < 0 || y < 0 || x > 1 || y > 1) return;
      mode().set('point', { x, y }); if (!mode().soft) mode().set('soft', 40); this._after('point'); this.refresh();
    });
  }

  layout(m) { this.m = m; if (this.root && !this.root.hidden) this._frame(); }
  /** Fit the picture into the sheet beside the margin, or into the whole window while the controls are away. */
  _frame() {
    const mode = this.ui.game.photo, W = innerWidth, H = innerHeight, gap = this.bare ? 0 : Math.max(14, 34 * this.m.u), side = this.bare ? 0 : this.panel.offsetWidth, a = SHAPES[mode.shape], w = Math.min(W - side - gap * 2, (H - gap * 2) * a), h = w / a, x = gap + (W - side - gap * 2 - w) / 2, y = (H - h) / 2, f = mode.frame;
    Object.assign(f, { x, y, w, h }); Object.assign(this.picture.style, { left: `${x}px`, top: `${y}px`, width: `${w}px`, height: `${h}px` }); this.root.classList.toggle('bare', this.bare); this.tips.style.left = `${x + w / 2}px`; this.tips.style.bottom = `${H - y - h + 14}px`; this.tips.hidden = this.bare || w < 560;
    const s = Math.min(w, h), p = this.plate.style; p.fontSize = `${s * PLATE.size}px`; p.padding = `${s * PLATE.pad[1]}px ${s * PLATE.pad[0]}px`; p.left = p.bottom = `${s * PLATE.inset}px`; p.gap = `${PLATE.gap}em`; p.borderWidth = `${Math.max(1, s * PLATE.line)}px`; mode.set('shape', mode.shape); this._mark();
  }
  _mark() { const { point, soft } = this.ui.game.photo; this.mark.hidden = !point || !soft || this.bare; if (point) { this.mark.style.left = `${point.x * 100}%`; this.mark.style.top = `${point.y * 100}%`; } }
  _after(name) { if (name === 'shape') this._frame(); if (name === 'point' || name === 'soft') this._mark(); if (name === 'caption') this.plate.hidden = !this.ui.game.photo.caption; put(this.status, ''); }
  refresh() { for (const f of this.sync) f(); }
  show() {
    const { game } = this.ui, { name, height } = game.photo.place; this.bare = false; this.panel.hidden = false; this.held.clear(); put(this.name, name); put(this.height, metres(height)); put(this.says, name); put(this.metres, metres(height)); this.plate.hidden = !game.photo.caption; put(this.status, '');
    this.refresh(); this._frame(); return this.save;
  }
  hide() { this.held.clear(); }
  /** H puts the controls away, and brings them back. */
  bareness(on) { this.bare = on; this.panel.hidden = on; this._frame(); if (on) document.activeElement?.blur(); else this.save.focus({ preventScroll: true }); }

  key(e) {
    if (e.code === 'KeyH' && !e.repeat) return this.bareness(!this.bare); if (MOVE[e.code] || e.key === 'Shift') this.held.add(e.code);
    if (e.key === 'Enter' && !e.repeat && !(e.target instanceof HTMLButtonElement)) { e.preventDefault(); this._keep('save'); }
  }
  /** Commands that mean something else here: the left stick moves the camera instead of the focus, Y saves and B goes back. */
  takes(name) { if (name === 'menuBack') { this.ui.photo(); return true; } const pad = this.ui.game.input; return (name === 'menuUp' || name === 'menuDown') ? !pad.padDown.has(name === 'menuUp' ? 12 : 13) : name === 'map' && pad.usingPad; }
  /** Once a frame: held keys and the gamepad become movement. */
  update(dt) {
    const mode = this.ui.game.photo, m = mode.move, pad = navigator.getGamepads?.().find((p) => p && p.connected && p.mapping === 'standard'); m.x = m.y = m.z = 0; m.fast = this.held.has('ShiftLeft') || this.held.has('ShiftRight'); for (const code of this.held) if (MOVE[code]) m[MOVE[code][0]] += MOVE[code][1];
    if (!pad) return; const b = (i) => pad.buttons[i]?.value ?? 0, now = (b(PAD.hide) > 0.5 ? 1 : 0) | (b(PAD.save) > 0.5 ? 2 : 0), hit = now & ~this.padWas; this.padWas = now; m.x += dead(pad.axes[0] ?? 0); m.z -= dead(pad.axes[1] ?? 0); m.y += b(PAD.up) - b(PAD.down);
    const zoom = (b(PAD.long) > 0.5 ? 1 : 0) - (b(PAD.wide) > 0.5 ? 1 : 0); if (zoom) { mode.set('lens', Math.min(LENS[1], Math.max(LENS[0], mode.lens * Math.exp(zoom * dt * 0.9)))); this.sync[0](); } if (hit & 1) this.bareness(!this.bare); if (hit & 2) this._keep('save');
  }

  /** The caption, printed on the picture as it stands on the screen. */
  stamp = (canvas) => {
    const { name, height } = this.ui.game.photo.place, c = canvas.getContext('2d'), s = Math.min(canvas.width, canvas.height), size = s * PLATE.size, font = (w) => { c.font = `${w} ${size}px "Oberland Plate", "Helvetica Neue", Arial, sans-serif`; }, up = metres(height), [px, py] = PLATE.pad.map((v) => v * s), line = Math.max(1, s * PLATE.line);
    font(700); const a = c.measureText(name).width + size * PLATE.gap; font(400); const w = a + c.measureText(up).width + px * 2 + line * 2, h = size * 1.35 + py * 2 + line * 2, x = s * PLATE.inset, y = canvas.height - x - h;
    c.fillStyle = '#111'; c.fillRect(x, y, w, h); c.fillStyle = '#fff'; c.fillRect(x + line, y + line, w - line * 2, h - line * 2); c.fillStyle = '#111'; c.textBaseline = 'alphabetic'; const base = y + line + py + size * 1.04; font(700); c.fillText(name, x + line + px, base); font(400); c.fillText(up, x + line + px + a, base);
  };
  async _keep(use) {
    if (this.busy) return; this.busy = true; put(this.status, use === 'save' ? 'Saving' : use === 'copy' ? 'Copying' : 'Getting it ready'); const { name, time } = this.ui.game.photo.place, file = `oberland-${name.toLowerCase().normalize('NFD').replace(/[^a-z0-9]+/g, (m) => (/^[\u0300-\u036f]+$/.test(m) ? '' : '-'))}-${time.replace(':', '')}.jpg`;
    const as = (type) => this.ui.game.photo.take(use).then((c) => new Promise((yes, no) => c.toBlob((b) => (b ? yes(b) : no(new Error('empty'))), type, 0.93)));
    try {
      if (use === 'copy') { await navigator.clipboard.write([new ClipboardItem({ 'image/png': as('image/png') })]); put(this.status, 'Copied. Paste it into a message.'); }
      else if (use === 'share') { await navigator.share({ files: [new File([await as('image/jpeg')], file, { type: 'image/jpeg' })] }); put(this.status, ''); }
      else { const url = URL.createObjectURL(await as('image/jpeg')), a = el('a'); a.href = url; a.download = file; a.click(); setTimeout(() => URL.revokeObjectURL(url), 5000); put(this.status, 'Saved to your downloads'); }
    } catch (err) { put(this.status, err?.name === 'AbortError' || err?.message === 'left' ? '' : use === 'save' ? 'The picture could not be saved' : use === 'copy' ? 'The browser did not allow copying' : 'The browser did not allow sharing'); }
    this.busy = false;
  }
}
/** Only browsers that take a picture file can hand one to other apps. */
function canShare() { try { return !!navigator.canShare?.({ files: [new File([new Uint8Array(1)], 'a.jpg', { type: 'image/jpeg' })] }); } catch { return false; } }
