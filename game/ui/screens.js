// The signpost screens: title, pause, sports, keys, the end of a line, photo and messages. The map and the settings have files of their own.
import { SPORTS } from '../sports/index.js';
import { PLACES } from '../places.js';
import { REGION } from './contours.js';
import { titleView } from './layout.js';
import { Sheet, drawScale } from './sheet/view.js';
import { arm, cap, el, length, metres, namePlate, points, post } from './dom.js';

export const CREDIT = 'Terrain and buildings © swisstopo. Streams, roads and lifts © OpenStreetMap contributors.';
const HOW = { walk: 'on foot', ski: 'on skis', board: 'on a snowboard', wingsuit: 'in a wingsuit', superman: 'flying', pogo: 'on a pogo stick' };
const CHAIN = { walk: 'On foot', ski: 'Ski', board: 'Snowboard', wingsuit: 'Wingsuit', pogo: 'Pogo' };
const SETTLEMENTS = new Set(['murren', 'trummelbach', 'birg', 'schiltgrat', 'lauterbrunnen', 'gimmelwald', 'stechelberg', 'wengen']);
const table = (rows) => el('dl', 'table', ...rows.map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v))));
export const minutes = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** The sheet the loading screen has just drawn, finished, with the name of the game set across it like a range. */
export class Title {
  constructor(ui) {
    this.ui = ui; const canvas = el('canvas'); this.canvas = canvas;
    this.sheet = new Sheet(canvas, ui.store, { minor: () => 40, only: (n) => n.kind === 'water' || SETTLEMENTS.has(n.id), onMove: (v, whole) => { if (!v.small) drawScale(v.ctx, v.box.x, v.box.y + v.box.h + 24 * v.k, v.s, v.k); if (whole && ui.store.ready) this.drawn?.(); } });
    this.name = el('h2', 'range', ...'Oberland'.split('').map((c) => el('span', '', c))); this.name.setAttribute('aria-label', 'Oberland'); this.name.setAttribute('role', 'heading');
    this.plate = namePlate(); this.start = arm('Start', () => ui.start(), { size: 'l', cls: 'primary', note: 'Ski to Mürren' }); this.again = arm('Continue', () => ui.game.play()); this.again.hidden = true;
    this.root = el('section', 'screen title paper', canvas, this.name, post(this.plate, this.start, this.again, arm('Map', () => ui.game.openMap()), arm('Stamps', () => ui.open('stamps')), arm('Settings', () => ui.open('settings'))), el('p', 'credit', CREDIT)); this.root.setAttribute('aria-label', 'Title');
  }
  layout(m) { this.m = m; this.sheet.small = m.small; this.sheet.resize(m.w, m.h, m.sheet, m.u); const v = titleView(m.sheet, REGION); this.sheet.figures = !m.small; this.sheet.look(v.cx, v.cz, v.s); this.sheet.avoid = [[v.x0, v.z0, v.x0 + m.sheet.w / v.s, v.z0 + (m.sheet.h * 0.32) / v.s]]; }
  setContinue(place, sport) { this.again.hidden = !place; if (place) this.again.note.textContent = `${place}, ${HOW[sport] || ''}`.replace(/, $/, ''); }
  show() { const p = PLACES[0], t = this.ui.game.terrain; if (t) this.plate.set(p.name, t.height(p.x, p.z)); this.sheet.show(true); return this.again.hidden ? this.start : this.again; }
  hide() { this.sheet.show(false); }
}

/** The post stands in the picture; the sheet beside it shows the ride so far. */
export class Pause {
  constructor(ui) {
    this.ui = ui; const canvas = el('canvas'), g = ui.game; this.plate = namePlate(); this.sheet = new Sheet(canvas, ui.store, { minor: () => 20, frame: false }); this.stats = el('div'); this.holder = el('div', 'inset', canvas);
    this.primary = arm('Resume', () => g.play(), { size: 'l', key: 'Esc', cls: 'primary' });
    this.root = el('section', 'screen pause', post(this.plate, this.primary, arm('Map', () => g.openMap(), { key: 'M' }), arm('Stamps', () => ui.open('stamps'), { key: 'J' }), arm('Change sport', () => ui.open('sports')), arm('Start this run again', () => { g.respawn(); g.play(); }), arm('Settings', () => ui.open('settings')), arm('Take a photo', () => ui.photo(), { key: 'P' }), arm('Leave the valley', () => ui.leave(), { left: true, cls: 'leave' })),
      el('aside', 'side paper', this.holder, el('div', 'facts', el('h2', '', 'This run'), this.stats))); this.root.setAttribute('aria-label', 'Paused');
  }
  layout(m) { this.m = m; if (this.sheet.visible) this._size(); }
  _size() { const w = this.holder.clientWidth, h = this.holder.clientHeight; if (w && h) { this.sheet.resize(w, h, { x: 0, y: 0, w, h }, this.m.u); this._look(); } }
  _look() { const p = this.ui.game.player, line = this.ui.run.line; this.sheet.route = { points: line, width: 5 }; this.sheet.me = { x: p.pos.x, z: p.pos.z, yaw: p.yaw }; this.sheet.fit(line.length ? line : [p.pos.x, p.pos.z], 70, 0.36); }
  show() {
    const { ui } = this, g = ui.game, s = ui.run.summary(); this.plate.set(g.nearest?.name || 'Lauterbrunnen valley', g.player.pos.y);
    this.stats.replaceChildren(table([['Distance', length(s.distance)], ['Drop', metres(s.drop)], ['Top speed', ui.unit(s.top)], s.best ? ['Best trick', s.best] : ['Time in the air', `${s.air.toFixed(1)} s`]])); this.sheet.visible = true; this._size(); return this.primary;
  }
  hide() { this.sheet.show(false); }
}

/** Six arms, one per sport. The one in focus is the big one. */
export class Sports {
  constructor(ui) {
    this.ui = ui; this.plate = namePlate(); this.arms = SPORTS.map((s) => { const a = arm(s.name, () => { ui.game.setSport(s.id); ui.game.play(); }, { key: s.key, icon: s.id, left: true }); a.dataset.sport = s.id; return a; });
    this.root = el('section', 'screen sports', post(this.plate, ...this.arms, arm('Ski shop', () => { ui.game.toShop(); ui.game.play(); }, { key: '7', left: true })), el('div', 'corner', arm('Back', () => ui.back(), { key: 'Esc', left: true }))); this.root.setAttribute('aria-label', 'Change sport');
  }
  layout() {}
  show() { const g = this.ui.game; this.plate.set(g.nearest?.name || 'Lauterbrunnen valley', g.player.pos.y); for (const a of this.arms) a.note.textContent = a.dataset.sport === g.sport.id ? 'Riding now' : ''; return this.arms.find((a) => a.dataset.sport === g.sport.id); }
  hide() {}
}

const KEYS = [
  ['Everywhere', [['W A S D', 'Steer and lean'], ['Mouse', 'Look around, scroll to zoom'], ['Space', 'Jump, hold for more'], ['Shift', 'Run, tuck, boost'], ['E', 'Lifts, seats and start posts'], ['R', 'Rewind, hold to start again']]],
  ['In the air', [['W S', 'Flip'], ['A D', 'Spin'], ['E', 'Grab'], ['F', 'Open the wingsuit'], ['Space', 'Open the parachute'], ['Q', 'Brake or drift'], ['Q E', 'Barrel roll on the jet wing']]],
  ['Any time', [['1 6', 'Change sport'], ['7', 'Ski shop'], ['M', 'Map'], ['J', 'Stamps'], ['P', 'Through your own eyes'], ['K', 'Look back at yourself'], ['O', 'Photo'], ['T', 'Later in the day'], ['N', 'Sound on or off']]],
];
export class Keys {
  constructor(ui) {
    this.primary = arm('Back', () => ui.back(), { key: 'Esc', left: true }); const caps = (text) => (text === '1 6' ? [cap('1'), ' to ', cap('6')] : text.split(' ').map(cap));
    this.root = el('section', 'screen keys paper', el('div', 'framed', el('h2', '', 'Keys'), el('div', 'columns', ...KEYS.map(([head, rows]) => el('div', '', el('h3', '', head), el('dl', 'table', ...rows.map(([k, does]) => el('div', '', el('dt', '', does), el('dd', '', ...caps(k)))))))), this.primary)); this.root.setAttribute('aria-label', 'Keys');
  }
  layout() {}
  show() { return this.primary; }
  hide() {}
}

/**
 * The end of a timed line. `game.events.emit('line', result)` opens it, with
 * { id, name, time, previous, line: [x, z, …], profile: [[distance, height, km/h], …], distance, drop, air, link, best, next }.
 * A line adds medal ('gold', 'silver', 'bronze' or null), medals: [gold, silver, bronze] in seconds, and missed, the gates left out. The Descent
 * adds score and chain: [{ sport, drop }], and its `previous` is a score.
 */
export class Result {
  constructor(ui) {
    this.ui = ui; const canvas = el('canvas'); this.holder = el('div', 'inset', canvas); this.sheet = new Sheet(canvas, ui.store, { minor: () => 40, frame: false }); this.head = el('h2'); this.time = el('b', 'time'); this.medal = el('i', 'medal'); this.word = el('p'); this.left = el('div'); this.right = el('div'); this.graph = el('div', 'graph');
    this.again = arm('Again', () => ui.game.startLine(this.result.id), { key: 'R' }); this.next = arm('Next line', () => ui.game.startLine(this.result.next)); this.map = arm('Map', () => ui.game.openMap());
    this.root = el('section', 'screen result', el('div', 'panel paper', this.holder, el('div', 'facts', el('header', '', el('div', '', this.head, this.word), el('div', 'timed', this.medal, this.time)), this.graph, el('div', 'pair', this.left, this.right), el('div', 'arms', this.again, this.next, this.map)))); this.root.setAttribute('aria-label', 'Line finished');
  }
  set(r) {
    this.result = r; const { medal } = r; this.head.textContent = r.name; this.time.textContent = minutes(r.time); this.next.hidden = !r.next; this.medal.className = `medal ${medal || 'none'}`; this.medal.hidden = !medal; this.root.classList.toggle('chained', !!r.chain);
    const rows = r.chain ? this._descent(r) : this._timed(r); this.left.replaceChildren(table(rows[0])); this.right.replaceChildren(table(rows[1])); this._graph(r);
  }
  _timed(r) {
    const gain = r.previous == null ? null : r.previous - r.time, more = r.missed ? `, with ${r.missed === 1 ? 'a gate' : `${r.missed} gates`} missed` : '', at = r.medals ? r.medals.filter((m) => r.time > m).pop() : null;
    this.word.textContent = (gain == null ? 'Your first time on this line' : gain > 0 ? `Your best time by ${gain.toFixed(1)} seconds` : `${(-gain).toFixed(1)} seconds off your best`) + more;
    return [[['Drop', metres(r.drop)], ['Distance', length(r.distance)], ['Previous best', r.previous == null ? 'None yet' : minutes(r.previous)]], [['Time in the air', `${r.air.toFixed(1)} s`], ['Best trick', r.best || 'None'], at ? [`For ${['gold', 'silver', 'bronze'][r.medals.indexOf(at)]}`, minutes(at)] : ['Longest link', `×${r.link}`]]];
  }
  _descent(r) {
    const gain = r.previous == null ? null : r.score - r.previous; this.word.textContent = `${points(r.score)} points${gain == null ? '' : gain > 0 ? `, your best by ${points(gain)}` : `, ${points(-gain)} off your best`}`;
    return [[['Drop', metres(r.drop)], ['Distance', length(r.distance)], ['Time in the air', `${r.air.toFixed(1)} s`]], r.chain.slice(-4).map((c) => [CHAIN[c.sport], metres(c.drop)])];
  }
  /** Height against distance, with the fastest moment marked. */
  _graph(r) {
    if (r.profile.length < 2) return this.graph.replaceChildren();
    const W = 562, H = 96, p = r.profile, far = p[p.length - 1][0] || 1, hs = p.map((q) => q[1]), lo = Math.min(...hs), hi = Math.max(...hs, lo + 1), at = (q) => [(q[0] / far) * W, H - 6 - ((q[1] - lo) / (hi - lo)) * (H - 10)];
    const d = p.map((q) => at(q).map((v) => v.toFixed(1)).join(' ')).join('L'), fast = p.reduce((a, q) => ((q[2] || 0) > (a[2] || 0) ? q : a)), [x, y] = at(fast), end = x > W * 0.62;
    this.graph.innerHTML = `<svg viewBox="0 0 ${W} ${H + 2}" aria-hidden="true"><path d="M${d}L${W} ${H}L0 ${H}Z" fill="#E3ECF3"/><path d="M0 ${H + 0.5}H${W}" stroke="#111"/><path d="M${d}" fill="none" stroke="#C8007A" stroke-width="3" stroke-linejoin="round"/><circle cx="${x}" cy="${y}" r="4" fill="#fff" stroke="#C8007A" stroke-width="2"/></svg>`;
    // the words sit clear of the line: above its highest point along their length, or under it when there is no room
    const label = el('b', '', `${this.ui.unit(fast[2] || 0)}, your fastest`), ys = p.map(at).filter(([u]) => (end ? u <= x && u > x - 200 : u >= x && u < x + 200)).map((q) => q[1]), over = Math.min(...ys) - 28;
    label.style.cssText = `${end ? `right: ${(1 - x / W) * 100}%` : `left: ${(x / W) * 100}%`}; top: ${((over >= -14 ? over : Math.max(...ys) + 8) / (H + 2)) * 100}%`;
    this.graph.firstChild.after(label); this.graph.append(el('div', 'ends', el('span', '', metres(p[0][1])), el('span', '', metres(p[p.length - 1][1]))));
  }
  layout(m) { this.m = m; if (this.sheet.visible) this._size(); }
  _size() { const w = this.holder.clientWidth, h = this.holder.clientHeight; if (w && h) { this.sheet.resize(w, h, { x: 0, y: 0, w, h }, this.m.u); this.sheet.route = { points: this.result.line, width: 4.5, ends: true }; this.sheet.fit(this.result.line, 44, 0.36); } }
  show() { this.sheet.visible = true; this._size(); return this.again; }
  hide() { this.sheet.show(false); }
}

export const photoTips = () => el('div', 'photo-tips', ...[[['Mouse'], 'Look round'], [['Enter'], 'Save the picture'], [['O'], 'Back']].map(([caps, does]) => el('div', 'plate', ...caps.map(cap), el('span', '', does))));
