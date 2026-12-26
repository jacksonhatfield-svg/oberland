// The ski shop. The rack is on the sheet: every ski and board to one scale, tail left, with what it is good at. The rider stands at the left and has
// whatever is chosen on at once.
import './shop.css';
import { arm, el, flag, put } from './dom.js';
import { PARTS, STYLES } from '../village/wardrobe.js';
import { SKIS, BOARDS, METERS, outer, inner } from '../pairs.js';
import { GARMENTS } from './garments.js';

const SCALE = 4.4, PAD = 10, LOOK = 120; // drawing units per centimetre, room for the shadow round a deck, and milliseconds of pointing before the rider shows a pair
const RACKS = { ski: { kind: 'skis', pairs: SKIS, high: 132, mid: 42 }, deck: { kind: 'board', pairs: BOARDS, high: 221, mid: 86 } };
const TABS = [['Skis', ['ski']], ['Snowboards', ['deck']], ['Clothes', ['jacket', 'trousers', 'helmet']], ['Flying', ['suit', 'canopy']]];
const pick = (cls, ...kids) => { const b = el('button', cls, ...kids); b.type = 'button'; b.setAttribute('role', 'radio'); b.addEventListener('pointermove', () => { if (document.activeElement !== b) b.focus({ preventScroll: true }); }); return b; };
const many = (n, what) => `${n} ${n === 1 ? what.slice(0, -1) : what}`;

/** The artwork a deck wears, across a box from tail to tip. */
function sheet(g, item, top, x, y, w, h) { if (item.style) STYLES[item.style](g, x, y, w, h, item.colours); else if (top) g.drawImage(top, x, y, w, h); }

/** Under a drawing the colour is enough; the drawing says what it is. */
const short = (name) => name.replace(/ (hoodie|shell|baggies|beanie|helmet)$/, '');

export class Shop {
  constructor(ui) {
    this.ui = ui; this.back = true; // Esc goes straight back to the ride
    this.title = el('h2'); this.tabs = TABS.map(([name], i) => { const b = pick('tab', name); b.setAttribute('role', 'tab'); b.addEventListener('click', () => this._tab(i)); return b; }); const tabs = el('div', 'tabs', ...this.tabs); tabs.setAttribute('role', 'tablist');
    this.pages = TABS.map(([, parts]) => (RACKS[parts[0]] ? this._rack(parts[0]) : this._rail(parts))); this.done = arm('Back to the snow', () => ui.game.play(), { size: 'l', cls: 'primary' });
    this.is = el('b'); this.kind = el('span'); this.name = el('div', 'plate wears', this.is, this.kind); this.name.setAttribute('role', 'status');
    this.root = el('section', 'screen shop', this.name, el('div', 'leaf paper', el('div', 'inner', this.title, tabs, ...this.pages.map((p) => p.root), this.done))); this.root.setAttribute('aria-label', 'Ski shop'); this.at = 0;
    ui.game.events.on('top', () => { if (!this.root.hidden) this._refresh(); });
  }
  get wardrobe() { return this.ui.game.village.wardrobe; }
  get fitting() { return this.ui.game.village.fitting; }

  /** A page of skis or boards, and the row of top sheets that go on any of them. */
  _rack(slot) {
    const { kind, pairs, high } = RACKS[slot], part = PARTS.find((p) => p.id === kind), page = { slot, part };
    page.rows = pairs.map((p) => {
      const canvas = el('canvas'); canvas.ariaHidden = 'true'; const on = el('span', 'now', 'On now'), tag = el('span', 'arm tag', el('i', 'tip white'), el('i', 'tip red'), el('i', 'tip white'), el('i', 'tip face'), el('span', 'on', el('b', '', p.name), on));
      const row = pick('lane', canvas, el('span', 'size', el('b', '', `${p.len} cm`), el('span', '', `${p.radius} m turn`)), tag, el('span', 'says', el('b', '', p.kind), el('span', '', p.line)), el('span', 'meters', ...p.meters.map((n) => { const m = el('i', 'meter'); m.style.setProperty('--n', n); return m; })));
      row.setAttribute('aria-label', `${p.name}. ${p.kind}. ${p.line} ${p.len} centimetres, ${p.radius} metre turn. ${METERS.map((m, i) => `${m} ${p.meters[i]}`).join(', ')}, out of 5`);
      row.addEventListener('focus', () => this._look(slot, p.id)); row.addEventListener('blur', () => this._look()); row.addEventListener('pointerleave', () => row.blur()); row.addEventListener('click', () => { this.wardrobe.wear(slot, p.id); this._refresh(); }); return { p, row, canvas };
    });
    page.sheetName = el('b'); page.missing = el('span'); page.tops = part.items.map((item) => { const canvas = el('canvas'); canvas.ariaHidden = 'true'; const b = pick('top', canvas); b.setAttribute('aria-label', item.name); this._piece(b, part, item, () => this._sheetName(page, item), () => this._sheetName(page)); return { item, b, canvas }; });
    const ruler = el('div', 'centis', ...[50, 100, 150].map((n) => { const s = el('span', '', String(n)); s.style.setProperty('--cm', n); return s; })), rows = el('div', 'rows', ...[0, 50, 100, 150].map((n) => { const i = el('i', 'plumb'); i.style.setProperty('--cm', n); return i; }), ...page.rows.map((r) => r.row)); rows.setAttribute('role', 'radiogroup'); rows.setAttribute('aria-label', TABS.find(([, s]) => s[0] === slot)[0]); rows.style.setProperty('--high', high);
    const tops = el('div', 'tops', ...page.tops.map((t) => t.b)); tops.setAttribute('role', 'radiogroup'); tops.setAttribute('aria-label', 'Top sheet');
    page.root = el('div', `shelf rack ${slot}`, el('p', 'scale-note', 'Length in centimetres, all to one scale'), el('div', 'heads', ...METERS.map((m) => el('b', '', m))), rows, ruler, el('div', 'foot-left', el('span', 'heading', 'Top sheet'), el('span', 'sheet-name', page.missing, page.sheetName), tops)); return page;
  }
  /** A page of clothes: one row of cards for each kind. */
  _rail(parts) {
    const page = { parts: parts.map((id) => {
      const part = PARTS.find((p) => p.id === id), name = el('span'), cards = part.items.map((item) => { const note = el('span', 'note'), b = pick('card', GARMENTS[id](item), el('b', '', short(item.name)), note); b.setAttribute('aria-label', item.name); this._piece(b, part, item, () => this.fitting.show(id)); return { item, b, note }; });
      const box = el('div', 'cards', ...cards.map((c) => c.b)); box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', part.name); box.style.setProperty('--n', cards.length); return { part, name, cards, root: el('div', `rail ${id}`, el('h3', '', part.name), name, box) };
    }) };
    page.root = el('div', 'shelf', ...page.parts.map((p) => p.root), el('div', 'foot-left', el('p', '', 'Pale pieces are earned. Point at one to see what is missing.'), el('p', 'soft', 'Everything else is free.'))); return page;
  }
  _piece(b, part, item, enter, leave) {
    b.addEventListener('focus', enter); if (leave) { b.addEventListener('blur', leave); b.addEventListener('pointerleave', () => b.blur()); }
    b.addEventListener('click', () => { const p = this.wardrobe.progress(item); if (p && !p.open) { b.classList.add('says-no'); setTimeout(() => b.classList.remove('says-no'), 600); return; } this.wardrobe.wear(part.id, item.id); this._refresh(); enter(); });
  }
  _short(item) { const p = this.wardrobe.progress(item); return !p || p.open ? '' : p.have ? `${p.n - p.have} more ${p.n - p.have === 1 ? p.what.slice(0, -1) : p.what}` : many(p.n, p.what); }
  _sheetName(page, item = this.wardrobe.item(page.part.id)) { put(page.sheetName, item.name); put(page.missing, this._short(item) || (item.need ? `earned with ${many(item.need.n, item.need.what)}` : '')); }
  _look(slot, id) { clearTimeout(this.wait); this.wait = setTimeout(() => { this.wardrobe.look(slot, id); this._says(); }, LOOK); }
  /** What the plate under the rider reads. */
  _says() {
    const w = this.wardrobe, page = this.pages[this.at], t = w.trying; if (page.slot) { const p = t ? RACKS[t.kind].pairs.find((q) => q.id === t.id) : w.pair(page.slot); put(this.is, p.name); put(this.kind, p.kind.toLowerCase()); return; }
    const [a, b, c] = page.parts.map((p) => w.item(p.part.id).name); put(this.is, a); put(this.kind, c ? `with ${b} and ${c}` : a === b ? 'wingsuit and parachute' : `wingsuit, ${b} parachute`);
  }
  _tab(i) {
    const moved = i !== this.at; this.at = i; put(this.title, TABS[i][0]); this.tabs.forEach((b, k) => { flag(b, 'is', k === i); b.setAttribute('aria-selected', k === i); }); this.pages.forEach((p, k) => { p.root.hidden = k !== i; flag(p.root, 'turned', moved); });
    clearTimeout(this.wait); this.wardrobe.look(); this.fitting.show(TABS[i][1][0]); this._refresh();
  }
  _refresh() {
    const w = this.wardrobe, page = this.pages[this.at]; this._says();
    if (page.slot) {
      const on = w.pair(page.slot), item = w.item(page.part.id), plain = page.part.items[0]; for (const { p, row, canvas } of page.rows) { const is = p === on; flag(row, 'is', is); row.setAttribute('aria-checked', is); this._deck(canvas, page.slot, p, is ? item : plain); }
      for (const t of page.tops) { const is = t.item === item; flag(t.b, 'is', is); flag(t.b, 'locked', !!this._short(t.item)); t.b.setAttribute('aria-checked', is); this._swatch(t.canvas, t.item, on, page.slot); } this._sheetName(page); return;
    }
    for (const { part, name, cards } of page.parts) { const at = w.item(part.id); put(name, at.name); for (const c of cards) { const s = this._short(c.item), is = c.item === at; flag(c.b, 'is', is); flag(c.b, 'locked', !!s); c.b.setAttribute('aria-checked', is); put(c.note, s); } }
  }

  /** One deck as it lies on the rack: shadow, artwork, a line of light and the steel edge. */
  _deck(canvas, slot, p, item) {
    const top = item.style ? null : this.wardrobe.top(p.id), key = `${item.id}/${!!top}/${this.dot}`; if (canvas.key === key) return; canvas.key = key;
    const wide = Math.max(p.tip, p.end) / 10 * SCALE, long = p.len * SCALE, k = this.dot, g = canvas.getContext('2d'); canvas.width = Math.ceil((long + PAD * 2) * k); canvas.height = Math.ceil((wide + PAD * 2) * k); canvas.style.width = `calc(${long + PAD * 2}px * var(--u))`; canvas.style.height = `calc(${wide + PAD * 2}px * var(--u))`; canvas.style.top = `calc(${RACKS[slot].mid - wide / 2 - PAD}px * var(--u))`;
    g.setTransform(k, 0, 0, k, PAD * k, PAD * k); const path = new Path2D(), N = 90, at = (v) => 0.5 - 0.5 * Math.cos(Math.PI * v), y = (h) => wide / 2 - h * 100 * SCALE;
    for (let i = 0; i <= N; i++) path.lineTo(at(i / N) * long, y(outer(p, at(i / N)))); for (let i = N; i >= 0; i--) path.lineTo(at(i / N) * long, y(-outer(p, at(i / N)))); if (p.fork) { const h = p.fork[0] * 100 * SCALE; path.lineTo(0, y(-inner(p, 0))); path.lineTo(h, y(0)); path.lineTo(0, y(inner(p, 0))); } path.closePath();
    g.save(); g.shadowColor = 'rgb(17 17 17 / 0.38)'; g.shadowBlur = 5 * k; g.shadowOffsetY = 2.5 * k; g.fillStyle = '#d9d3c4'; g.fill(path); g.restore();
    g.save(); g.clip(path); g.imageSmoothingQuality = 'high'; this._wrap(g, p, item, top, long, wide, k); const shine = g.createLinearGradient(0, 0, 0, wide); shine.addColorStop(0, 'rgb(255 255 255 / 0.05)'); shine.addColorStop(0.2, 'rgb(255 255 255 / 0.22)'); shine.addColorStop(0.42, 'rgb(255 255 255 / 0)'); shine.addColorStop(1, 'rgb(0 0 0 / 0.12)'); g.fillStyle = shine; g.fillRect(0, 0, long, wide); g.restore();
    g.lineWidth = 1.3; g.strokeStyle = 'rgb(51 54 58 / 0.75)'; g.stroke(path);
  }
  /** Lay the artwork between the edges, a column at a time, the way it lies on the deck in the valley. */
  _wrap(g, p, item, top, long, wide, k) {
    let from = top; if (item.style) { from = this.strip ||= el('canvas'); from.width = Math.ceil(long * k); from.height = Math.ceil(wide * k); sheet(from.getContext('2d'), item, null, 0, 0, from.width, from.height); } if (!from) return;
    const n = Math.ceil(long * k / 2), sw = from.width / n, dx = long / n; for (let i = 0; i < n; i++) { const h = outer(p, (i + 0.5) / n) * 200 * SCALE; g.drawImage(from, i * sw, 0, sw, from.height, i * dx, (wide - h) / 2, dx + 0.6 / k, h); }
  }
  _swatch(canvas, item, p, slot) {
    const top = item.style ? null : this.wardrobe.top(p.id), key = `${item.id}/${item.style ? '' : p.id}/${!!top}/${this.dot}`; if (canvas.key === key) return; canvas.key = key; const W = 74, H = 34, k = this.dot, g = canvas.getContext('2d'); canvas.width = W * k; canvas.height = H * k; g.scale(k, k);
    if (item.style === 'trail') { const [a, b, c] = item.colours.map((n) => `#${n.toString(16).padStart(6, '0')}`); g.fillStyle = a; g.fillRect(0, 0, W, H); g.fillStyle = b; g.font = '700 14px "Oberland Plate", Arial, sans-serif'; g.textBaseline = 'middle'; g.fillText('1 h', 7, H / 2 + 1); g.fillStyle = c; g.beginPath(); for (const [x, y] of [[48, 0], [59, 0], [70, H / 2], [59, H], [48, H], [59, H / 2]]) g.lineTo(x, y); g.fill(); return; }
    if (item.style) return sheet(g, item, null, item.style === 'contour' ? -W * 0.4 : 0, 0, W * (item.style === 'stripes' ? 1.4 : 2.2), H); if (!top) return; const w = (top.naturalHeight * W) / H; g.drawImage(top, top.naturalWidth * (slot === 'ski' ? 0.7 : 0.62), 0, w, top.naturalHeight, 0, 0, W, H);
  }

  layout({ u, w, small }) { const leaf = this.root?.lastChild; if (small) leaf?.style.setProperty('--u', (0.86 * w) / 970); else leaf?.style.removeProperty('--u'); this.dot = Math.max(1, u) * Math.min(2, window.devicePixelRatio || 1); if (this.root && !this.root.hidden) { this._refresh(); this._free(); } }
  /** Tell the camera how much of the picture the sheet leaves to the rider. */
  _free() { this.fitting.free = Math.max(0.05, this.root.lastChild.getBoundingClientRect().left / innerWidth); }
  key(e) { if (e.key === '[' || e.key === ']') { const n = TABS.length; this._tab((this.at + (e.key === ']' ? 1 : n - 1)) % n); this._first().focus({ preventScroll: true }); } }
  _first() { const page = this.pages[this.at]; return page.slot ? page.rows.find((r) => r.p === this.wardrobe.pair(page.slot)).row : page.parts[0].cards.find((c) => c.b._is).b; }
  show() { this.fitting.enter(); this._tab(this.at); requestAnimationFrame(() => this._free()); return this._first(); }
  hide() { clearTimeout(this.wait); this.wardrobe.look(); this.fitting.leave(); }
}
