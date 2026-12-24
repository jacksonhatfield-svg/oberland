// The stamp book: a page with a frame for every place, each empty until you have been there. Any of them can be your checkpoint, and the side shows the way to it.
import { KINDS } from '../explore/stamps.js';
import { INK_FILTER, stampArt } from './stamps.js';
import { arm, choice, el, metres, points } from './dom.js';
import { minutes } from './screens.js';
import { Sheet } from './sheet/view.js';
import { ARROW, YOU, bearing, far, mine } from './bearing.js';
import './journal.css';

const ROWS = [['fall'], ['station'], ['village'], ['peak', 'view']], PART = /(.{4,})(fall|bach|bächli|hubel|brunnen|waldsee|wald)$/ /* where a long name may break */, CLOSEST = 0.28, EDGE = 30; // the extract: pixels per metre at most, and room kept round you and the stamp
export const day = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });
const art = (cls, box, html) => { const t = document.createElement('template'); t.innerHTML = `<svg class="${cls}" viewBox="${box}" aria-hidden="true">${html}</svg>`; return t.content.firstChild; };

export class Journal {
  constructor(ui) {
    this.ui = ui; this.count = el('p'); this.cells = new Map(); this.page = el('div', 'page'); this.name = el('h2'); this.about = el('p', 'about'); this.when = el('p', 'when'); this.canvas = el('canvas'); this.canvas.setAttribute('aria-hidden', 'true');
    this.sheet = new Sheet(this.canvas, ui.store, { minor: (s) => (s < 0.2 ? 50 : 40), only: () => false, frame: false }); const cell = (label, ...kids) => { const c = el('div', '', label, el('b', '', ...kids)); return c; };
    this.dist = el('span'); this.upWord = el('span'); this.upText = el('span'); this.arrow = art('way-arrow', '0 0 12 12', ARROW); this.wind = el('span'); this.deg = el('span'); this.needle = art('needle', '-13 -13 26 26', `<circle r="11.5"/><g>${YOU}</g>`); this.way = el('div', 'way', cell(el('span', '', 'Distance'), this.dist), cell(this.upWord, this.arrow, this.upText), cell(this.wind, this.needle, this.deg));
    this.make = arm('Make it my checkpoint', () => this._make()); this.set = mine(el('b', '', 'Your checkpoint')); this.set.classList.add('set-one'); this.clear = arm('Clear it', () => { ui.game.explore.checkpoint.clear(); this._ring(); this.make.focus({ preventScroll: true }); }, { size: 's' }); this.find = arm('Show on map', () => { ui.game.openMap(); if (ui.sub) ui.back(); ui.screens.map.point(this.chosen); }, { size: 's' });
    this.near = arm('', () => { const s = ui.game.explore.checkpoint.nearest(undefined, this.chosen) || ui.game.explore.checkpoint.nearest(); this.cells.get(s.id).focus({ preventScroll: true }); this._choose(s); this.make.focus({ preventScroll: true }); }, { size: 's' }); this.nearBox = el('div', 'part', el('h3', '', 'Nearest not found'), this.near);
    this.then = choice([['stop', 'Stop'], ['near', 'Take the nearest']], (v) => ui.game.explore.checkpoint.after(v)); this.then.control.setAttribute('aria-label', 'When I get there'); this.primary = arm('Back', () => ui.back(), { key: 'Esc|B', left: true }); this.best = el('div', 'feats');
    const ink = el('div', 'ink'); ink.innerHTML = INK_FILTER; this.root = el('section', 'screen journal paper', ink, el('div', 'framed', el('div', 'book', el('header', '', el('h2', '', 'Stamps'), this.count), this.page),
      el('div', 'pick', el('div', 'extract', this.canvas), this.name, this.when, this.way, this.about, this.make, this.set, el('div', 'two', this.clear, this.find), this.nearBox, el('div', 'part', el('h3', '', 'When I get there'), this.then.control), this.primary))); this.root.setAttribute('aria-label', 'Stamps');
  }
  /** One button per stamp, made when the places are first known, and drawn again only when something was found. */
  _fill(stamps) {
    const { terrain, player } = this.ui.game, height = (x, z) => terrain.height(x, z);
    if (!this.cells.size) { for (const kinds of ROWS) this.page.append(el('div', 'line-of', ...kinds.map((k) => el('div', '', el('h3', '', KINDS[k]), el('div', 'set', ...stamps.filter((s) => s.kind === k).map((s) => {
      const b = el('button', 'frame'); b.type = 'button'; b.stamp = s; b.far = el('i'); b.addEventListener('focus', () => this._choose(s)); b.addEventListener('pointermove', () => { if (document.activeElement !== b) b.focus({ preventScroll: true }); }); b.addEventListener('click', () => (this.make.hidden ? this.clear : this.make).focus({ preventScroll: true })); this.cells.set(s.id, b); return b;
    })))))); this.page.children[2].append(this.best); }
    for (const s of stamps) { const b = this.cells.get(s.id), d = far(bearing(player.pos, s).far); b.far.textContent = d; b.setAttribute('aria-label', s.got ? `${s.name}, found` : `${s.name}, ${d}`); if (b.drawn === !!s.got) continue; b.drawn = !!s.got; b.innerHTML = stampArt(s, height); b.classList.toggle('empty', !s.got); if (!s.got) b.append(el('span', '', s.name.replace(PART, '$1\u00ad$2'), b.far)); }
  }
  _make() { this.ui.game.explore.checkpoint.set('stamp', this.chosen); this._ring(); this.clear.focus({ preventScroll: true }); this.ui.game.audio?.chime?.(2); }
  /** Which stamp is the checkpoint: a magenta ring in the book, a solid line on the extract, and its own plate in place of the arm. */
  _ring() {
    const c = this.ui.game.explore.checkpoint, is = c.is('stamp', this.chosen); for (const b of this.cells.values()) b.classList.toggle('mine-is', c.is('stamp', b.stamp)); this.make.hidden = is; this.set.hidden = this.clear.hidden = !is; this.sheet.aim = { x: this.chosen.x, z: this.chosen.z, set: is }; this.sheet.invalidate();
    const s = c.nearest(undefined, this.chosen) || c.nearest(); this.nearBox.hidden = !s; if (s) { this.near.label.textContent = s.name; this.near.note.textContent = far(bearing(this.ui.game.player.pos, s).far); }
  }
  _choose(s) {
    const p = this.ui.game.player.pos, w = bearing(p, s); this.chosen = s; for (const b of this.cells.values()) b.classList.toggle('is', b.stamp === s); this.name.textContent = s.name; this.about.textContent = s.hint; this.when.textContent = `${metres(s.alt || s.y)}, ${s.got ? `found on ${day(s.got)}` : 'not found yet'}`;
    this.dist.textContent = far(w.far); this.upWord.textContent = w.up < 0 ? 'Down' : 'Up'; this.arrow.classList.toggle('down', w.up < 0); this.upText.textContent = metres(Math.abs(w.up)); this.wind.textContent = w.word[0].toUpperCase() + w.word.slice(1); this.deg.textContent = `${w.deg}°`; this.needle.lastChild.style.transform = `rotate(${w.deg}deg) scale(0.66)`; this._ring(); this._frame();
  }
  /** You and the stamp, both in view. */
  _frame() { if (!this.wide || !this.chosen) return; const { sheet, chosen: s } = this, { player } = this.ui.game; sheet.me = { x: player.pos.x, z: player.pos.z, yaw: player.yaw }; sheet.fit([player.pos.x, player.pos.z, s.x, s.z], EDGE * Math.min(1, this.m.u), CLOSEST); }
  _bests(x) {
    const line = (k, v) => el('div', '', el('dt', '', k), el('dd', '', v)), rows = x.edges.slice(0, 2).map((e) => line(e.name, points(e.score)));
    this.best.replaceChildren(el('h4', '', 'The Descent'), x.record ? el('dl', '', line('Best score', points(x.record.score)), line('Time', minutes(x.record.time))) : el('p', '', 'From a summit to the valley floor in one run, changing sport on the way.'), el('h4', '', 'Close to the rock'), rows.length ? el('dl', '', ...rows) : el('p', '', 'Fly the wingsuit near a cliff and land.'));
  }
  layout(m) { this.m = m; if (!this.root.hidden) this._size(); }
  _size() { const box = this.canvas.parentNode, w = box.clientWidth, h = box.clientHeight; if (!w || !h) return; this.wide = w; this.sheet.resize(w, h, { x: 0, y: 0, w, h }, this.m.u); this._frame(); }
  show() {
    const x = this.ui.game.explore, { stamps, checkpoint: c } = x, got = stamps.filter((s) => s.got).length; this._fill(stamps); this.count.textContent = `${got} of ${stamps.length} found`; this._bests(x); this.then.set(c.then);
    const first = (c.ask > 0 && c.nearest()) || (c.at?.kind === 'stamp' && !c.done && c.at.stamp) || (this.chosen?.got ? null : this.chosen) || c.nearest() || stamps[0]; c.ask = 0; this.sheet.show(true); this._choose(first); this._size(); return this.cells.get(first.id);
  }
  hide() { this.sheet.show(false); }
}
