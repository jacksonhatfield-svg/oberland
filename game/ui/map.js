// The map: the whole sheet, moved and zoomed by mouse, touch, keys or stick, with every place on it a button.
import { PLACES } from '../places.js';
import { LINE, LIP } from '../run/course.js';
import { SPORTS } from '../sports/index.js';
import { Sheet } from './sheet/view.js';
import { arm, el, metres, namePlate } from './dom.js';
import { minutes } from './screens.js';
import { YOU, bearing, far, mine } from './bearing.js';
import { spotName } from '../explore/checkpoint.js';
import { pairById } from '../pairs.js';
import './map.css';

const minor = (s) => (s < 0.2 ? 50 : s < 0.33 ? 40 : 20), nameOf = (id) => SPORTS.find((s) => s.id === id)?.name || '';
const LEGEND = [
  ['You', '<path d="M20 1l7.5 19L20 15.5 12.5 20z" fill="#C8007A" stroke="#fff"/>'], ['Checkpoint', '<circle cx="20" cy="11" r="8" fill="none" stroke="#C8007A" stroke-width="2.6"/>'],
  ['Stamp', '<circle cx="20" cy="11" r="6" fill="#fff" stroke="#5A2F70" stroke-width="2"/>'], ['Found', '<circle cx="20" cy="11" r="7" fill="#5A2F70" stroke="#fff"/>'],
  ['Lift', '<path d="M1 11h38" stroke="#111"/><path d="M6 11h.01M15 11h.01M24 11h.01M33 11h.01" stroke="#111" stroke-width="5" stroke-linecap="round"/>'], ['Railway', '<path d="M1 11h38M5 7v8M12 7v8M19 7v8M26 7v8M33 7v8" stroke="#D8232A" stroke-width="1.6"/>'],
  ['Piste', '<path d="M1 11h12" stroke="#1c4fd6" stroke-width="4"/><path d="M14 11h12" stroke="#d8232a" stroke-width="4"/><path d="M27 11h12" stroke="#26282c" stroke-width="4"/>'],
  ['Timed line', '<path d="M15 20V2h12l-3 4.5 3 4.5H16" fill="#D8232A" stroke="#111"/>'], ['Your last run', '<path d="M1 11h38" stroke="#C8007A" stroke-width="4"/>'],
  ['Place', '<path d="M20 3l8 8-8 8-8-8z" fill="#FFCB05" stroke="#111"/>'], ['Contours', '<path d="M1 7c12-3 24 2 38-1M1 12c12-3 24 2 38-1M1 17c12-3 24 2 38-1" fill="none" stroke="#B0743C" stroke-width="1.3"/>'],
];
const CLOSE = 0.2; // the scale from which stations are shown; further out they would only hide the sheet
// What can be shown on the sheet or left off it. Every pin belongs to one of these by what it is for; a timed line open to two sports shows with either.
const GROUPS = [['snow', 'Ski, board', 'Ski and snowboard: where to start, and the timed lines'], ['village', 'Villages', 'Villages, and the shops in them'], ['air', 'Wingsuit', 'Wingsuit: the exits, and the timed lines'], ['top', 'Summits', 'Summits and viewpoints'], ['pogo', 'Pogo', 'Pogo: where to start, and the timed line'], ['fall', 'Waterfalls', 'Waterfalls'], ['cave', 'Caves', 'The caves you have found'], ['lift', 'Lifts, rail', 'Lift and railway stations']];
const BY_SPORT = { ski: 'snow', board: 'snow', wingsuit: 'air', superman: 'air', supersonic: 'air', pogo: 'pogo', walk: 'village' }, BY_STAMP = { fall: 'fall', peak: 'top', view: 'top', station: 'lift', village: 'village' }, SIGHT = { staubbach: 'fall', trummelbach: 'fall' };
const sports = (l) => (l.sports || [l.sport]).map((id) => BY_SPORT[id] || 'village');
function groupsOf(pin) {
  const p = pin.place; if (pin.classList.contains('cave')) return ['cave'];
  return pin.kind === 'place' ? [SIGHT[p.id] || BY_SPORT[p.sport] || 'village'] : pin.kind === 'line' ? sports(p.line) : pin.kind === 'stamp' ? [BY_STAMP[p.kind] || 'top'] : pin.kind === 'station' ? ['lift'] : pin.kind === 'spot' ? ['village'] : null; // a rider is always shown
}
const kept = () => { try { return JSON.parse(localStorage.getItem('oberland.map.off') || '[]'); } catch { return []; } };

export class MapScreen {
  constructor(ui) {
    this.ui = ui; const canvas = el('canvas'), g = ui.game; this.canvas = canvas; canvas.setAttribute('aria-hidden', 'true');
    this.sheet = new Sheet(canvas, ui.store, { minor, onMove: () => this._pins() });
    this.pins = PLACES.map((p) => this._pin(p, 'place', `${p.name}, ${nameOf(p.sport)}`));
    this.name = namePlate(); this.go = arm('Go here', () => this._go(), { cls: 'go' }); this.mark = arm('Make it my checkpoint', () => this._mark(), { cls: 'mark', size: 's' }); this.hint = el('div', 'plate hint'); this.sign = el('div', 'sign', el('i', 'pole'), this.name, this.hint, this.go, this.mark); this.sign.hidden = true;
    this.goal = el('div', 'goal', el('b'), el('span')); this.goal.hidden = true; this.nextName = el('b'); this.nextWay = el('span'); this.next = mine(this.nextName, this.nextWay); this.clear = arm('Clear it', () => { g.explore.checkpoint.clear(); this._next(); this.near.focus({ preventScroll: true }); }, { size: 's' }); this.near = arm('Nearest', () => { const s = g.explore.checkpoint.nearest(); if (s) this.point(s); }, { size: 's' });
    this.run = arm('Your last run', () => { g.respawn(); g.play(); }, { size: 's' }); this.lines = el('div', 'lines'); this.book = arm('Stamps', () => ui.open('stamps'), { size: 's', key: 'J' }); this.scaleBar = el('div', 'scale-bar', el('i')); this.back = arm('Back', () => ui.closeMap(), { key: 'M|B', left: true, size: 's' });
    // what to show: a box to tick for each kind of thing, which also says how many of it there are
    this.off = new Set(kept().filter((id) => GROUPS.some(([g]) => g === id))); this.ticks = new Map();
    this.boxes = el('ul', 'show', ...GROUPS.map(([id, text, about]) => {
      const box = el('input'), count = el('em'), label = el('label', '', box, el('span', '', text), count); box.type = 'checkbox'; box.checked = !this.off.has(id); box.setAttribute('aria-label', about); label.title = about; box.addEventListener('change', () => { box.checked ? this.off.delete(id) : this.off.add(id); this._shown(); });
      label.addEventListener('pointerenter', () => this._point(id)); label.addEventListener('pointerleave', () => this._point(null)); box.addEventListener('focus', () => this._point(id)); box.addEventListener('blur', () => this._point(null)); this.ticks.set(id, { box, count, label }); return el('li', '', label);
    }));
    this.all = el('button', 'all'); this.all.type = 'button'; this.all.addEventListener('click', () => { const none = !this.off.size; this.off.clear(); if (none) for (const [id] of GROUPS) this.off.add(id); this._shown(); });
    const zoom = (text, label, f) => { const b = el('button', 'square', text); b.type = 'button'; b.setAttribute('aria-label', label); b.addEventListener('click', () => this.sheet.zoom(f)); return b; };
    this.legend = el('ul', 'legend', ...LEGEND.map(([text, art]) => { const li = el('li'); li.innerHTML = `<svg viewBox="0 0 40 22" aria-hidden="true">${art}</svg><span>${text}</span>`; return li; }));
    this.contours = this.legend.children[LEGEND.findIndex(([text]) => text === 'Contours')]; this.field = el('div', 'field', ...this.pins, this.goal, this.sign); this.root = el('section', 'screen map paper', canvas, this.field, el('div', 'zoom', zoom('+', 'Closer', 1.6), zoom('–', 'Further out', 1 / 1.6)),
      el('aside', '', el('h2', '', 'Oberland'), el('p', '', 'Lauterbrunnen valley, winter'), el('h3', '', 'Checkpoint'), this.next, el('div', 'two', this.clear, this.near), el('h3', 'show-head', 'Show', this.all), this.boxes, el('h3', 'stamps-head', 'Stamps'), this.book, this.lines, el('h3', 'legend-head', 'Legend'), this.legend, el('div', 'foot', this.back, this.scaleBar))); this.root.setAttribute('aria-label', 'Map'); this._mouse();
  }
  /** A button on the sheet. `kind` is place, stamp, line, station or spot, and gives its drawing. */
  _pin(at, kind, label) { const b = el('button', `pin ${kind}`, el('i')); b.type = 'button'; b.place = at; b.kind = kind; b.setAttribute('aria-label', label); b.addEventListener('focus', () => this._choose(at, null, kind)); b.addEventListener('click', () => { (this.go.hidden ? this.mark : this.go).focus({ preventScroll: true }); }); return b; }
  /** What the other parts of the game have put in the valley: made once, when the map is first opened. */
  _more() {
    const g = this.ui.game, x = g.explore, more = []; if (this.full || !x) return; this.full = true;
    for (const s of g.transit?.stations || []) if (Number.isFinite(s.x + s.z)) more.push(this._pin(s, 'station', `${s.name}, ${s.kind}`)); for (const s of x.stamps) more.push(this._pin(s, 'stamp', `${s.name}, stamp`)); for (const l of x.lines) more.push(this._pin(Object.assign({ line: l, name: l.name, y: l.y }, l.start), 'line', `${l.name}, timed line`)); for (const s of g.village?.spots || []) if (Number.isFinite(s.x + s.z)) more.push(this._pin(s, 'spot', s.name));
    this.field.prepend(...more); this.pins.push(...more);
  }
  /** Everyone riding along has a pin of their own, in the colour of their jacket. They move while the map is open, so this runs every frame. */
  _riders() {
    const t = this.ui.game.together, list = t?.on ? t.list : [], have = (this.riders ||= new Map()); let changed = false;
    for (const [p, pin] of have) if (!list.includes(p)) { if (this.target?.place === pin.place) this._drop(); pin.remove(); this.pins.splice(this.pins.indexOf(pin), 1); have.delete(p); changed = true; }
    for (const p of list) {
      let pin = have.get(p); if (!pin) { pin = this._pin({ x: 0, z: 0, name: p.name, rider: p }, 'rider', `${p.name}, riding with you`); have.set(p, pin); this.field.append(pin); this.pins.push(pin); changed = true; }
      const at = pin.place, w = p.who.pos; at.name = p.name; pin.hidden = !p.seen; if (pin._colour !== p.colour) { pin._colour = p.colour; pin.firstChild.style.background = `#${p.colour.toString(16).padStart(6, '0')}`; }
      if (p.seen && (Math.abs(at.x - w.x) > 0.5 || Math.abs(at.z - w.z) > 0.5)) { at.x = w.x; at.z = w.z; at.alt = w.y; changed = true; }
    }
    if (changed) this._pins();
  }
  /** Open on one of the stamps. */
  point(s) { this._choose(s, null, 'stamp'); this.sheet.look(s.x, s.z, Math.max(this.sheet.s, 0.26)); (this.go.hidden ? this.mark : this.go).focus({ preventScroll: true }); }
  layout(m) {
    this.m = m; const side = m.small ? Math.max(168, m.w * 0.27) : Math.max(284, 334 * m.u), box = m.small ? { x: 12, y: 12, w: m.w - side - 24, h: m.h - 24 } : { x: Math.max(43, 44 * m.u), y: Math.max(36, 44 * m.u), w: m.w - side - 6 * m.u - Math.max(43, 44 * m.u), h: m.h - 45 * m.u - Math.max(36, 44 * m.u) }; for (const k of Object.keys(box)) box[k] = Math.round(box[k]);
    for (const k of ['x', 'y', 'w', 'h']) this.root.style.setProperty(`--${k}`, `${box[k]}px`); this.sheet.figures = !m.small; const s = this.sheet.s; this.sheet.resize(m.w, m.h, box, m.u); if (!this.opened) this.sheet.look(4170, 3900, box.w / 7540); else if (s !== this.sheet.s) this._pins();
  }
  /** Draw the usual opening view ahead of time, so the map opens finished. */
  warm() { if (!this.sheet.visible) this.sheet.warm(); }
  show() {
    const g = this.ui.game, { run } = this.ui, now = run.summary(), ride = now.distance > 60 ? now : run.last, p = g.player.pos, inPlay = this.ui.from !== 'title'; this.opened = true; this._more(); this._riders(); for (const b of this.pins) if (b.kind === 'stamp') b.classList.toggle('got', !!b.place.got); this.ride = ride; this._shown(true);
    this.sheet.route = ride ? { points: ride.line, width: 4 } : null; this.sheet.me = inPlay ? { x: p.x, z: p.z, yaw: g.player.yaw } : null; this._next(); this.sheet.lettering = null; this._race(g.run?.on); this._lines(ride); this._drop(); this.sheet.show(true); this._poll();
    return this.back;
  }
  /** While the run is on its line is drawn, so its name goes along it and all others keep off it. */
  _race(on) { const s = this.sheet; s.only = on ? null : (n) => n.id !== 'run'; s.avoid = on ? LINE.filter((_, i) => i % 6 === 0).map(([x, z]) => [x - 45, z - 45, x + 45, z + 45]) : []; }
  hide() { this.sheet.show(false); cancelAnimationFrame(this.pad); }
  /** Whether a pin is left off the sheet by the boxes at the side. */
  _off(pin) { const g = (pin.groups ??= groupsOf(pin)); return !!g && g.every((id) => this.off.has(id)); }
  /** Put the sheet, the list of lines and the boxes themselves in step with what is ticked. `opening`: the map is being shown, so nothing has changed that needs keeping. */
  _shown(opening) {
    if (!opening) { try { localStorage.setItem('oberland.map.off', JSON.stringify([...this.off])); } catch { /* private window */ } }
    const n = {}; for (const b of this.pins) for (const id of (b.groups ??= groupsOf(b)) || []) n[id] = (n[id] || 0) + 1;
    for (const [id, t] of this.ticks) { t.box.checked = !this.off.has(id); t.count.textContent = n[id] || 0; t.label.classList.toggle('none', !n[id]); } this.all.textContent = this.off.size ? 'All' : 'None';
    this.sheet.marks = this.pins.filter((b) => b.kind !== 'station' && b.kind !== 'rider' && !this._off(b)).map((b) => b.place); // names keep clear only of what is shown
    if (opening) return; const chosen = this.target?.place && this.pins.find((b) => b.place === this.target.place); if (chosen && this._off(chosen)) this._drop();
    this.sheet.lettering = null; this.sheet.invalidate(); this._lines(this.ride); this._pins();
  }
  /** Pointing at a box picks out its pins on the sheet. */
  _point(id) { for (const b of this.pins) b.classList.toggle('hint', !!id && !!b.groups?.includes(id)); }
  _lines(ride) {
    const g = this.ui.game, lines = g.lines || []; if (ride) this.run.note.textContent = metres(ride.drop);
    const best = Number(g.run?.best) || 0;
    this.lines.replaceChildren(...(g.run && !g.together?.on && !this.off.has('snow') ? [el('h3', '', 'The run'), arm('To Lauterbrunnen', () => { g.run.start(); g.play(); }, { size: 's', note: best ? minutes(best) : `${(LIP / 1000).toFixed(1)} km` })] : []), ...(lines.some((l) => sports(l).some((id) => !this.off.has(id))) ? [el('h3', '', 'Lines'), ...lines.filter((l) => sports(l).some((id) => !this.off.has(id))).map((l) => arm(l.name, () => g.startLine(l.id), { size: 's', note: l.best ? minutes(l.best) : metres(l.drop), cls: l.medal || '' }))] : []), ...(ride && this.ui.from !== 'title' ? [this.run] : [])); const x = g.explore; if (x) this.book.note.textContent = `${x.stamps.filter((s) => s.got).length} of ${x.stamps.length}`;
  }
  _choose(place, spot, kind = 'place') {
    const t = this.ui.game.terrain, at = place || spot; this.target = { place, spot }; this.name.set(place ? place.name : spotName(at.x, at.z), place?.alt || t.height(at.x, at.z)); this.target.kind = kind;
    const { line } = at, there = kind === 'stamp' && !at.got; this.go.hidden = there; this._marked(); if (at.rider) this.mark.hidden = true; this.go.label.textContent = line ? 'Ride it' : at.rider ? 'Go to them' : 'Go here'; this.go.note.textContent = nameOf(line ? line.sport : (kind === 'place' && place?.sport) || this.ui.game.sport.id); const hint = there || kind !== 'stamp' ? line ? (line.best ? `Your best is ${minutes(line.best)}${line.on ? ` on ${pairById(line.on).name}` : ''}` : `Drops ${metres(line.drop)}`) : '' : 'Stamped'; this.hint.textContent = hint; this.hint.hidden = !hint;
    for (const b of this.pins) b.classList.toggle('is', b.place === place); this.sign.hidden = false; this.sign.classList.toggle('spot', !place); this.sign.style.animation = 'none'; void this.sign.offsetWidth; this.sign.style.animation = ''; this._pins(); this._into(at);
  }
  /** Move the sheet only as far as it takes to have the chosen spot and its sign in full view. */
  _into({ x, z }) {
    const { sheet: s, m } = this, [u, v] = s.toScreen(x, z), b = s.box, room = [36, Math.min(b.h * 0.6, 170 * m.u), Math.min(b.w * 0.75, 300 * m.u), 30]; let dx = 0, dz = 0;
    if (u < b.x + room[0]) dx = u - b.x - room[0]; else if (u > b.x + b.w - 40) dx = u - b.x - b.w + 40; if (v < b.y + 24) dz = v - b.y - 24; else if (v > b.y + b.h - room[3]) dz = v - b.y - b.h + room[3];
    if (dx || dz) s.glide({ cx: s.cx + dx / s.s, cz: s.cz + dz / s.s });
  }
  /** The chosen spot as a checkpoint, and whether it is the one already. */
  get _aim() { const { place, spot, kind } = this.target; return place ? [kind, place] : ['point', spot]; }
  _marked() { const { game } = this.ui, is = game.explore?.checkpoint.is(...this._aim), at = this.target.place || this.target.spot; this.mark.hidden = !game.explore; this.mark.label.textContent = is ? 'Clear my checkpoint' : 'Make it my checkpoint'; this.mark.note.textContent = is ? '' : far(bearing(game.player.pos, at).far); }
  _mark() { const { checkpoint } = this.ui.game.explore, aim = this._aim; if (checkpoint.is(...aim)) checkpoint.clear(); else checkpoint.set(...aim); this._next(); this._drop(); this.clear.hidden ? this.near.focus({ preventScroll: true }) : this.back.focus({ preventScroll: true }); }
  /** The checkpoint as it stands: on the sheet, on its own small plate and at the side. */
  _next() {
    const { game } = this.ui, c = game.explore?.checkpoint, at = c && !c.done && !c.at?.over ? c.at : null, way = at && bearing(game.player.pos, at); this.sheet.aim = at ? { x: at.x, z: at.z } : null; this.goal.hidden = this.clear.hidden = !at; this.next.classList.toggle('none', !at); this.near.hidden = !c?.nearest();
    this.nextName.textContent = at ? at.name : ''; this.nextWay.textContent = at ? `${far(way.far)} to the ${way.word}` : 'None. Choose a stamp on the sheet.'; if (at) { this.goal.firstChild.textContent = at.name; this.goal.lastChild.textContent = far(way.far); } this.sheet.invalidate(); this._pins();
  }
  _drop() { this.target = null; this.sign.hidden = true; for (const b of this.pins) b.classList.remove('is'); }
  _go() { const { place, spot } = this.target, g = this.ui.game; if (place?.rider) { if (g.together.goTo(place.rider)) g.play(); return; } if (place?.line) return g.startLine(place.line.id); if (place?.run) g.run.start(); else if (place && this.target.kind === 'place') g.travel(place.id); else g.travelTo((place || spot).x, (place || spot).z); g.play(); }
  /** Keep the buttons on their places. Runs after every redraw of the sheet. */
  _pins() {
    const s = this.sheet, b = s.box; if (!this.m) return;
    for (const pin of this.pins) { const [u, v] = s.toScreen(pin.place.x, pin.place.z), out = u < b.x || v < b.y || u > b.x + b.w || v > b.y + b.h || (pin.kind === 'station' && s.s < CLOSE) || this._off(pin); pin.at = out ? null : [u, v]; pin.style.transform = `translate(${u - b.x}px, ${v - b.y}px)`; if (pin.out !== out) { pin.out = out; pin.classList.toggle('out', out); } }
    if (this.sheet.aim && !this.goal.hidden) { const { x, z } = this.sheet.aim, [u, v] = s.toScreen(x, z), w = this.goal.offsetWidth, left = u - b.x + 18 + w > b.w ? u - b.x - 18 - w : u - b.x + 18; this.goal.style.transform = `translate(${left}px, ${v - b.y}px)`; this.goal.classList.toggle('left', left < u - b.x); this.goal.style.visibility = u < b.x || u > b.x + b.w || v < b.y || v > b.y + b.h ? 'hidden' : ''; }
    if (this.target) { // the sign stands up from its spot, or hangs below it near the top of the sheet; it leans away from the right edge
      const at = this.target.place || this.target.spot, [u, v] = s.toScreen(at.x, at.z), w = this.sign.offsetWidth, tall = this.sign.offsetHeight, below = v - b.y < tall + 6, shift = Math.max(6, Math.min(b.w - w - 6, u - b.x - 30 * this.m.u)); this.sign.classList.toggle('below', below);
      this.sign.style.left = `${shift}px`; this.sign.style.top = `${below ? v - b.y : v - b.y - tall}px`; this.sign.style.setProperty('--foot', `${u - b.x - shift}px`); this.sign.style.visibility = u < b.x || u > b.x + b.w || v < b.y || v > b.y + b.h ? 'hidden' : '';
    }
    const km = 1000 * s.s, unit = [2000, 1000, 500, 200, 100].find((q) => q * s.s <= 120 * this.m.u) || 100; if (this._km !== `${km.toFixed(1)}`) { this._km = km.toFixed(1); this.scaleBar.firstChild.style.width = `${unit * s.s}px`; this.scaleBar.dataset.text = unit >= 1000 ? `${unit / 1000} km` : `${unit} m`; this.contours.lastChild.textContent = `Contours, ${minor(s.s)} m`; }
  }
  /**
   * Which pin a press at (x, y) is meant for. Pins lie on top of one another wherever the valley is busy, so it is the one whose
   * middle is nearest, not the one drawn last; and pressing the same heap again goes on to the next in it.
   */
  _pick(x, y, top) {
    const near = this.pins.filter((b) => b.at && !b.hidden && Math.hypot(b.at[0] - x, b.at[1] - y) < 18).sort((a, b) => Math.hypot(a.at[0] - x, a.at[1] - y) - Math.hypot(b.at[0] - x, b.at[1] - y)); if (!near.includes(top)) near.push(top);
    const now = near.findIndex((b) => b.place === this.target?.place); return near[now < 0 || this.sign.hidden ? 0 : (now + 1) % near.length];
  }
  /** The arm of the sign that a press at (x, y) lands on or beside (true for the sign but none of its arms), so that a press a hair off an arm is not taken for one on the sheet. */
  _onSign(x, y) {
    if (this.sign.hidden) return null; let on = null, best = 9;
    for (const part of this.sign.children) {
      if (part.hidden || part.classList.contains('pole')) continue; const r = part.getBoundingClientRect(), dx = Math.max(r.left - x, 0, x - r.right), dy = Math.max(r.top - y, 0, y - r.bottom), d = Math.hypot(dx, dy);
      if (d < 10) on ||= true; if (part.tagName === 'BUTTON' && d < best) { best = d; on = part; }
    }
    return on;
  }
  _mouse() {
    const f = this.field, touch = new Map(); let from = null, moved = 0, trail = [], gap = 0;
    f.addEventListener('mousedown', (e) => { const top = e.target.closest('.pin'); if (!top) return; const pin = this._pick(e.clientX, e.clientY, top); if (pin === top && document.activeElement !== top) return; e.preventDefault(); if (document.activeElement === pin) this._choose(pin.place, null, pin.kind); else pin.focus({ preventScroll: true }); });
    f.addEventListener('click', (e) => { if (e.target.closest('button')) return; const arm = this._onSign(e.clientX, e.clientY); if (arm && arm !== true) arm.click(); });
    f.addEventListener('pointerdown', (e) => { if (e.target.closest('button') || this._onSign(e.clientX, e.clientY)) return; f.setPointerCapture(e.pointerId); touch.set(e.pointerId, [e.clientX, e.clientY]); from = [e.clientX, e.clientY]; moved = 0; trail = []; this.sheet.throwBy(0, 0); gap = 0; });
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
    this.pad = requestAnimationFrame((t) => { this._riders(); const p = navigator.getGamepads?.().find((q) => q?.connected && q.mapping === 'standard'); if (p) { const dt = Math.min(0.05, (t - (this.padT || t)) / 1000), [x, y] = [p.axes[2], p.axes[3]].map((v) => (Math.abs(v) < 0.15 ? 0 : v)), z = p.buttons[7].value - p.buttons[6].value; if (x || y) this.sheet.drag(-x * 900 * dt, -y * 900 * dt); if (Math.abs(z) > 0.1) this.sheet.zoom(Math.exp(z * 1.6 * dt)); } this.padT = t; this._poll(); });
  }
}
