// The first thing on screen: the title's own map sheet being printed, ink by ink, at the true speed of the load, with the Start arm as the progress bar.
// It needs nothing but the few small files named here, so it is up before the rest of the game has been fetched. The six plates come first of all.
import { REGION, DATA } from './contours.js';
import { measure, titleView } from './layout.js';
import { drawFrame, drawGrid, drawScale } from './sheet/view.js';
import { FIRST, INKS } from './first.js';
import { assetUrl } from '../data.js';
import { nearestPlace } from '../places.js';
import { load } from '../settings.js';
import './loading.css';

const GROUND = '#B0743C', ICE = '#468CBE', RIVER = '#267FC7', SNOW = 1560, live = new WeakMap(), CUT = { x: 900, z: 3650, w: 4800, d: 3000 }; // CUT: the ground the plates show
const HOW = { walk: 'on foot', ski: 'on skis', board: 'on a snowboard', wingsuit: 'in a wingsuit', superman: 'flying', pogo: 'on a pogo stick' };
const PLATES = ['water.svg', null, 'forest.svg', 'relief.webp', 'rock.svg', 'railways.svg', 'villages.svg']; // one for each ink; the contours are in contours.js
const RUNS = [[0, 0.35], [0.35, 0.7], [0.03, 0.2], [0.2, 0.4], [0.4, 0.65], [0.65, 0.75], [0.75, 0.95]]; // when each ink is printed: the first two in seconds, on time, the others while the load is between these shares
const CATCH_UP = 0.4, SMOOTH = 0.25, STALL = 3, SLOW_AFTER = 5, SLOW = 60, mb = (n) => Math.floor(n / 1e6), clamp = (v, a, b) => (v < a ? a : v > b ? b : v);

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
    this.host = host; this.root = host.querySelector('.loading') || Object.assign(document.createElement('div'), { className: 'ui loading paper', innerHTML: FIRST }); const { root } = this, $ = (s) => root.querySelector(`.load-${s}`); root.setAttribute('role', 'progressbar'); root.setAttribute('aria-label', 'Loading the valley'); root.setAttribute('aria-valuemin', 0); root.setAttribute('aria-valuemax', 100); if (!root.isConnected) host.append(root);
    this.canvas = root.querySelector('canvas'); this.ctx = this.canvas.getContext('2d', { alpha: false }); this.edge = $('edge'); [this.title, this.amount] = $('plate').children; this.arm = $('arm'); this.fill = $('fill'); [this.label, this.aside] = $('on').children; this.note = $('note'); [this.noteTitle, this.noteText] = this.note.children; const inks = [...$('inks').children]; this.ink = inks.pop(); this.squares = inks.map((i) => i.firstChild);
    Object.assign(this, unpack()); this.goal = this.now = this.time = this.quiet = this.shown = 0; this.info = null; this.marks = []; this.plates = INKS.map(() => ({ at: 0, px: 0, image: null, print: null })); this.plates[1].image = true; this.calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
    this.resize = () => this._size(); addEventListener('resize', this.resize); this._size(); document.fonts.load('13px "Oberland Plate"').then(() => !this.gone && this._size()); this._fetch(); this.raf = requestAnimationFrame((t) => this._tick(t));
  }
  /** `f` is the share of the work that is done, 0 to 1. `info` may add { done, total, phase }: bytes, and 'download' while they are still coming. */
  progress(f, text, info) { this.goal = Math.max(this.goal, Math.min(1, f)); if (info) { if (info.done !== this.info?.done) this.quiet = 0; this.info = { ...info }; } this.text = text; if (this.failed) this.resume(); }
  async _fetch() {
    // a visitor who has been here before and still has the files finds the sheet complete, with the way back to where he was
    let p = null; try { p = JSON.parse(load('position')); } catch { /* nothing usable kept */ } const urls = PLATES.map((f) => f && assetUrl(`/art/plate-${f}`)), get = (i) => new Promise((done) => { const im = new Image(); im.decoding = 'async'; im.fetchPriority = 'high'; im.onerror = done; im.onload = () => im.decode().catch(() => {}).then(() => { this.plates[i].image = im; done(); }); im.src = urls[i]; });
    if (p && Number.isFinite(p.x + p.z)) { this.held = true; await get(0); this.held = false; } const kept = p && performance.getEntriesByType('resource').some((e) => e.name.endsWith(urls[0]) && e.transferSize <= 300); if (this.gone) return;
    if (kept) { const near = nearestPlace(p.x, p.z); this.back = true; this.root.classList.add('back'); this.word = load('run.best') == null ? 'Start' : 'Continue'; this.label.textContent = this.word; this.aside.textContent = this.word === 'Start' ? 'Ski and fly to Lauterbrunnen' : [near?.name, HOW[p.sport]].filter(Boolean).join(', '); this.root.querySelector('.load-keys').replaceChildren(...[this.word === 'Start' ? 'Continue' : 'Start', 'Map', 'Stamps', 'Settings'].map((name) => { const k = document.createElement('div'); k.className = 'load-key'; k.append(Object.assign(document.createElement('b'), { textContent: name })); return k; })); }
    urls.forEach((src, i) => { if (src && !this.plates[i].image) get(i); });
  }
  _size() {
    const m = measure(innerWidth, innerHeight), px = Math.min(2, devicePixelRatio || 1), c = this.canvas; this.m = m; this.px = px; const { x, y, w, h } = m.sheet; for (const [k, v] of Object.entries({ x, y, w, h })) this.root.style.setProperty(`--${k}`, `${v}px`); this.root.classList.toggle('small', m.small);
    c.width = Math.round(m.w * px); c.height = Math.round(m.h * px); const { ctx } = this, v = (this.view = titleView(m.sheet, REGION));
    ctx.setTransform(px, 0, 0, px, 0, 0); ctx.fillStyle = '#FAF8F1'; ctx.fillRect(0, 0, m.w, m.h); if (!m.small) drawScale(ctx, x, y + h + 24 * m.u, v.s, m.u); ctx.save(); ctx.beginPath(); ctx.rect(x, y, w, h); ctx.clip(); drawGrid(ctx, m.sheet, v); ctx.restore(); drawFrame(ctx, m.sheet, { ...v, figures: !m.small, k: m.u }); this.root.classList.add('drawn');
    for (const [i, p] of this.plates.entries()) { p.print = null; p.px = 0; if (p.at) this._press(i); }
  }
  /** One ink as a sheet of its own, drawn once at the size of the window. */
  _plate(i) {
    const { px, view: v, m } = this, { x, y, w, h } = m.sheet, c = document.createElement('canvas'); c.width = Math.round(w * px); c.height = Math.round(h * px); const g = c.getContext('2d'), k = v.s * px, { image } = this.plates[i];
    if (image !== true) g.drawImage(image, (CUT.x - v.x0) * k, (CUT.z - v.z0) * k, CUT.w * k, CUT.d * k);
    if (i < 2) { g.setTransform(k, 0, 0, k, (REGION.x - v.x0) * k, (REGION.z - v.z0) * k); g.lineCap = g.lineJoin = 'round'; if (i) for (const { level, path } of this.levels) { if (level % 40) continue; const major = level % 200 === 0; g.strokeStyle = level < SNOW ? GROUND : ICE; g.globalAlpha = major ? 1 : 0.8; g.lineWidth = (major ? 1.5 : 0.8) / v.s; g.stroke(path); } else { g.strokeStyle = RIVER; g.lineWidth = 3.6 / v.s; g.stroke(this.river); } }
    return c;
  }
  /** Print an ink as far across as it has come. Inks multiply, as they do on paper, so it does not matter which comes first. */
  _press(i) {
    const p = this.plates[i], { ctx, px, m } = this; p.print ||= this._plate(i); const c = p.print, to = Math.round(c.width * p.at), n = to - p.px; if (n <= 0) return; const x = Math.round(m.sheet.x * px), y = Math.round(m.sheet.y * px);
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalCompositeOperation = 'multiply'; ctx.drawImage(c, p.px, 0, n, c.height, x + p.px, y, n, c.height); ctx.globalCompositeOperation = 'source-over'; p.px = to; if (p.at === 1) { p.print = null; c.width = 0; }
  }
  _tick(t) {
    const dt = Math.min(0.1, (t - (this.last || t)) / 1000); this.last = t; if (!this.held) this.time += dt; this.quiet += dt; this.raf = requestAnimationFrame((n) => this._tick(n)); if (this.failed || this.held) return;
    this.now = this.calm ? this.goal : Math.min(this.goal, this.now + Math.max(0.0005, this.goal - this.now) * Math.min(1, dt / SMOOTH * 1.6)); let run = -1;
    for (const [i, p] of this.plates.entries()) {
      const [a, b] = RUNS[i], want = this.back || this.gone ? 1 : clamp(((i < 2 ? this.time : this.now) - a) / (b - a), 0, 1); if (p.at < 1 && want > 0) run = i;
      if (!p.image || want <= p.at) continue; p.at = this.back || this.gone || this.calm ? (want === 1 || this.calm ? 1 : p.at) : Math.min(want, p.at + dt / CATCH_UP); if (p.at) this._press(i); this.squares[i].style.transform = `scaleX(${p.at})`;
    }
    if (run >= 0) this.at = this.plates[run].at; flag(this.edge, 'on', run >= 0 && !this.back && !this.calm); if (run >= 0) this.edge.style.transform = `translateX(${(this.m.sheet.x + this.m.sheet.w * this.at).toFixed(1)}px)`;
    if (run !== this.run) { this.run = run; const name = run < 0 ? '' : INKS[run][0]; this.ink.textContent = name && `${name}, ${run + 1} of ${INKS.length}`; this.root.setAttribute('aria-valuenow', Math.floor(this.now * 100)); }
    if (Math.abs(this.now - this.shown) > 0.0004 || !this.shown) { this.shown = this.now; this._bar(this.now); } this._say();
  }
  _bar(f) { this.fill.style.transform = `translateX(${((Math.max(0.073, f) - 1) * 100).toFixed(2)}%)`; if (!this.back) put(this.label, `${Math.min(99, Math.floor(f * 100))} %`); }
  /** What is being waited for: megabytes while they come, then the work itself. */
  _say() {
    const { info, time } = this, coming = info?.phase === 'download' && info.total > 0; put(this.title, 'Loading'); put(this.amount, coming ? (this.quiet > STALL && this.text) || `${mb(info.done)} of ${Math.ceil(info.total / 1e6)} MB` : this.text || (info?.phase === 'light' ? 'Setting the light' : info ? 'Building the ground' : ''));
    if (!coming) return this._slow(0); const { marks } = this; if (!marks.length || time - marks[marks.length - 1][0] > 0.5) { marks.push([time, info.done]); if (marks.length > 11) marks.shift(); } if (time < SLOW_AFTER) return;
    const rate = (info.done - marks[0][1]) / Math.max(0.5, time - marks[0][0]), left = rate > 0 ? (info.total - info.done) / rate : Infinity; if (left > SLOW || (this.slow && left > SLOW * 0.7)) this._slow(left); else this._slow(0);
  }
  _slow(left) {
    const on = left > 0; if (on) put(this.noteTitle, Number.isFinite(left) ? `Slow connection. About ${Math.ceil(left / 60)} min to go.` : 'Slow connection.'); if (on === !!this.slow) return; this.slow = on; this.root.classList.toggle('slow', on); if (on) { put(this.noteText, 'You can leave this tab open and come back.'); this.note.setAttribute('role', 'status'); }
  }
  /** Something went wrong, or the browser cannot do it: the press stops where it is and the arm becomes the way on. Resolves when it is pressed. */
  ask(title, detail, button) {
    const { info, arm } = this, coming = info?.phase === 'download' && info.total > 0; this.failed = true; this.root.classList.remove('slow'); this.root.classList.add('failed'); this.root.classList.toggle('stuck', !button); put(this.title, 'Not loaded'); put(this.amount, coming ? `${mb(info.done)} of ${Math.ceil(info.total / 1e6)} MB` : ''); put(this.noteTitle, title); put(this.noteText, detail); this.note.setAttribute('role', 'alert');
    if (this.run >= 0) put(this.ink, `Stopped at ${INKS[this.run][0].toLowerCase()}, ${this.run + 1} of ${INKS.length}`); if (button) { put(this.label, button); put(this.aside, coming ? `${Math.ceil((info.total - info.done) / 1e6)} MB left` : ''); arm.disabled = false; arm.focus({ preventScroll: true }); }
    return new Promise((done) => { arm.onclick = () => { this.resume(); done(); }; });
  }
  resume() { this.failed = this.slow = false; this.marks.length = 0; this.shown = 0; this.run = -2; this.arm.disabled = true; this.arm.onclick = null; put(this.aside, ''); this.root.classList.remove('failed', 'stuck'); }
  /** Hand over to the film before the title: the sheet dissolves into its first picture. */
  fade() {
    if (this.gone) return; live.delete(this.host); removeEventListener('resize', this.resize); if (this.failed) this.resume(); this.now = this.goal = 1; this.gone = true; this._tick(this.last || 0); cancelAnimationFrame(this.raf); this._slow(0); const { root } = this; root.style.pointerEvents = 'none';
    root.animate({ opacity: [1, 0] }, { duration: this.calm ? 200 : 520, easing: 'ease-in-out', fill: 'forwards' }).onfinish = () => root.remove();
  }
  /** Hand over to the title, which lies underneath with everything in the same place: the arm fills and says Start, and the three plates turn over into Map, Stamps and Settings. */
  finish(fast) {
    if (this.gone) return void (fast && this.root.remove()); live.delete(this.host); removeEventListener('resize', this.resize); const { root } = this, post = this.host.querySelector('.title:not([hidden]) .post'); if (this.failed) this.resume(); this.now = this.goal = 1; this.gone = true; if (fast || !post || this.calm) { cancelAnimationFrame(this.raf); return root.remove(); }
    this.raf && cancelAnimationFrame(this.raf); this._tick(this.last || 0); cancelAnimationFrame(this.raf); flag(this.edge, 'on', false); this.fill.style.transform = 'none'; put(this.label, this.back ? this.word : '100 %'); root.setAttribute('aria-valuenow', 100); this._slow(0);
    const keys = [...root.querySelectorAll('.load-key')], arms = [...post.querySelectorAll('.arm')].filter((a) => a.offsetWidth).slice(-keys.length), turn = (node, from, to, delay) => node.animate([{ transform: `scaleY(${from})` }, { transform: `scaleY(${to})` }], { duration: 80, delay, fill: 'both', easing: from ? 'ease-in' : 'ease-out' });
    setTimeout(() => { root.classList.add('done'); keys.forEach((k, i) => { turn(k, 1, 0, i * 60); if (arms[i]) turn(arms[i], 0, 1, i * 60 + 80).onfinish = (e) => e.currentTarget.cancel(); }); }, 90); setTimeout(() => root.remove(), 420);
  }
}
const put = (node, text) => { if (node._text !== text) { node._text = text; node.textContent = text; } }, flag = (node, name, on) => { if (node[`_${name}`] !== on) { node[`_${name}`] = on; node.classList.toggle(name, on); } };
