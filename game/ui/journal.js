// The stamp book: a page with a frame for every place, each empty until you have been there, and your best rides beside it.
import { KINDS } from '../explore/stamps.js';
import { INK_FILTER, stampArt } from './stamps.js';
import { arm, el, metres, points } from './dom.js';
import { minutes } from './screens.js';

const ROWS = [['fall'], ['station'], ['village'], ['peak', 'view']];
export const day = (iso) => new Date(`${iso}T12:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' });

export class Journal {
  constructor(ui) {
    this.ui = ui; this.count = el('p'); this.cells = new Map(); this.page = el('div', 'page'); this.big = el('div', 'big'); this.name = el('h2'); this.about = el('p', 'about'); this.when = el('p', 'when');
    this.find = arm('Show on map', () => { ui.game.openMap(); if (ui.sub) ui.back(); ui.screens.map.point(this.chosen); }); this.primary = arm('Back', () => ui.back(), { key: 'Esc', left: true }); this.best = el('div', 'bests');
    const ink = el('div', 'ink'); ink.innerHTML = INK_FILTER; this.root = el('section', 'screen journal paper', ink, el('div', 'framed', el('div', 'book', el('header', '', el('h2', '', 'Stamps'), this.count), this.page), el('aside', '', this.big, this.name, this.when, this.about, this.find, this.best, this.primary))); this.root.setAttribute('aria-label', 'Stamps');
  }
  /** One button per stamp, made when the places are first known, and drawn again only when something was found. */
  _fill(stamps) {
    const { terrain } = this.ui.game, height = (x, z) => terrain.height(x, z); this.height = height;
    if (!this.cells.size) for (const kinds of ROWS) this.page.append(el('div', 'line-of', ...kinds.map((k) => el('div', '', el('h3', '', KINDS[k]), el('div', 'set', ...stamps.filter((s) => s.kind === k).map((s) => {
      const b = el('button', 'frame'); b.type = 'button'; b.stamp = s; b.setAttribute('aria-label', s.name); b.addEventListener('focus', () => this._choose(s)); b.addEventListener('pointermove', () => { if (document.activeElement !== b) b.focus({ preventScroll: true }); }); b.addEventListener('click', () => this.find.focus({ preventScroll: true })); this.cells.set(s.id, b); return b;
    }))))));
    for (const s of stamps) { const b = this.cells.get(s.id); if (b.drawn === !!s.got) continue; b.drawn = !!s.got; b.innerHTML = stampArt(s, height); b.classList.toggle('empty', !s.got); if (!s.got) b.append(el('span', '', s.name)); }
  }
  _choose(s) {
    this.chosen = s; for (const b of this.cells.values()) b.classList.toggle('is', b.stamp === s); this.big.innerHTML = stampArt(s, this.height); this.big.classList.toggle('empty', !s.got); this.name.textContent = s.name; this.about.textContent = s.hint; this.when.textContent = `${metres(s.alt || s.y)}, ${s.got ? `found on ${day(s.got)}` : 'not found yet'}`;
  }
  _bests(x) {
    const line = (k, v) => el('div', '', el('dt', '', k), el('dd', '', v)), rows = x.edges.slice(0, 3).map((e) => line(e.name, points(e.score)));
    this.best.replaceChildren(el('h3', '', 'The Descent'), x.record ? el('dl', 'table', line('Best score', points(x.record.score)), line('Time', minutes(x.record.time))) : el('p', '', 'Go from a summit to the valley floor in one unbroken run, changing sport on the way.'), el('h3', '', 'Close to the rock'), rows.length ? el('dl', 'table', ...rows) : el('p', '', 'Fly the wingsuit near a cliff and land cleanly.'));
  }
  layout() {}
  show() {
    const x = this.ui.game.explore, { stamps } = x, got = stamps.filter((s) => s.got).length; this._fill(stamps); this.count.textContent = `${got} of ${stamps.length} found`; this._bests(x);
    const first = this.chosen || stamps.find((s) => !s.got) || stamps[0]; this._choose(first); return this.cells.get(first.id);
  }
  hide() {}
}
