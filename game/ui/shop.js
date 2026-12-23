// The ski shop: a sheet of dyes and graphics beside the rider, who stands on the step outside and turns.
import './shop.css';
import { arm, el, namePlate, put } from './dom.js';
import { PARTS, STYLES } from '../village/wardrobe.js';

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`, EARN = { stamps: ['stamp', 'stamps'], medals: ['medal', 'medals'] };

export class Shop {
  constructor(ui) {
    this.ui = ui; this.plate = namePlate(); this.done = arm('Back to the snow', () => ui.game.play(), { size: 'l', cls: 'primary' }); this.back = true; // Esc goes straight back to the ride
    this.rows = PARTS.map((part) => {
      const name = el('b'), box = el('div', 'choice dyes'); box.setAttribute('role', 'radiogroup'); box.setAttribute('aria-label', part.name); const locked = [];
      const inputs = part.items.map((item) => {
        const i = el('input'), face = el('span'); Object.assign(i, { type: 'radio', name: `shop-${part.id}` }); i.setAttribute('aria-label', item.name); this._paint(face, part, item);
        i.addEventListener('change', () => { this.wardrobe.wear(part.id, item.id); this._refresh(); }); const label = el('label', '', i, face); label.addEventListener('pointerenter', () => put(name, this._title(item))); label.addEventListener('pointerleave', () => this._refresh()); box.append(label); if (item.need) locked.push([item, i, label]); return [item, i];
      });
      box.addEventListener('focusin', () => ui.game.village.fitting.show(part.id)); box.addEventListener('pointerdown', () => ui.game.village.fitting.show(part.id));
      return { part, name, inputs, locked, root: el('div', 'dye-row', el('span', 'row-label', part.name), name, box) };
    });
    this.earn = el('p', 'earn', 'Hatched pieces are earned with stamps and medals.'); this.root = el('section', 'screen shop', el('aside', 'side paper', el('header', '', this.plate, el('p', '', 'Everything in the shop is free. Pick what you like and it is on you at once.')), el('div', 'dye-rows', ...this.rows.map((r) => r.root)), el('footer', '', this.earn, this.done))); this.root.setAttribute('aria-label', 'Ski shop');
  }
  get wardrobe() { return this.ui.game.village.wardrobe; }
  /** A swatch: plain dye for cloth, the real graphic for skis and boards, the cells of a canopy. */
  _paint(face, part, { colours, style, cells }) {
    if (part.id === 'skis' || part.id === 'board') { const c = el('canvas'); c.width = 168; c.height = 36; const g = c.getContext('2d'); if (style) STYLES[style](g, 0, 0, 168, 36, colours); else colours.forEach((n, i) => { g.fillStyle = hex(n); g.fillRect(i * 62, 0, 84, 36); }); face.append(c); return; }
    const list = cells ? cells.map((i) => colours[i]) : part.id === 'suit' ? [colours[0], colours[2], colours[1], colours[1], colours[2], colours[0]] : part.id === 'jacket' ? [colours[0], colours[0], colours[1]] : colours, n = list.length; face.style.background = n === 1 ? hex(list[0]) : `linear-gradient(${part.id === 'jacket' ? '180deg' : '90deg'}, ${list.map((x, i) => `${hex(x)} ${(i / n) * 100}% ${((i + 1) / n) * 100}%`).join(', ')})`;
  }
  _refresh() {
    const w = this.wardrobe; let left = false; for (const r of this.rows) {
      const at = w.item(r.part.id); put(r.name, at.name); for (const [item, i] of r.inputs) i.checked = item === at;
      for (const [item, i, label] of r.locked) { const p = w.progress(item); i.disabled = !p.open; label.classList.toggle('locked', !p.open); left ||= !p.open; }
    }
    this.earn.hidden = !left;
  }
  _title(item) { const p = this.wardrobe.progress(item); return !p || p.open ? item.name : `${item.name}: ${p.n} ${EARN[p.what][p.n === 1 ? 0 : 1]}, you have ${p.have}`; }
  layout() {}
  show() { const { village } = this.ui.game, s = village.fitting.on; if (s) this.plate.set(s.name, s.y); village.fitting.enter(); this._refresh(); return this.rows[0].inputs.find(([, i]) => i.checked)[1]; }
  hide() { this.ui.game.village.fitting.leave(); }
}
