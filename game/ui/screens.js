// The signpost screens: title, pause, sports, keys, the end of a line and messages. The map, the settings and photo mode have files of their own.
export { photoTips } from './photo.js';
import { SPORTS } from '../sports/index.js';
import { PLACES } from '../places.js';
import { pairById } from '../pairs.js';
import { REGION } from './contours.js';
import { titleView } from './layout.js';
import { Sheet, drawScale } from './sheet/view.js';
import { arm, cap, el, length, metres, namePlate, points, post } from './dom.js';
import { onPost } from './hud.js';
import { load } from '../settings.js';

const CREDIT = 'Terrain and buildings © swisstopo. Streams, roads and lifts © OpenStreetMap contributors.';
const HOW = { walk: 'on foot', ski: 'on skis', board: 'on a snowboard', wingsuit: 'in a wingsuit', superman: 'flying', supersonic: 'flying', pogo: 'on a pogo stick' };
const CHAIN = { walk: 'On foot', ski: 'Ski', board: 'Snowboard', wingsuit: 'Wingsuit', pogo: 'Pogo' };
const SETTLEMENTS = new Set(['murren', 'trummelbach', 'birg', 'schiltgrat', 'lauterbrunnen', 'gimmelwald', 'stechelberg', 'wengen']);
const link = (text, press) => { const b = el('button', 'link', text); b.type = 'button'; b.addEventListener('click', press); return b; };
const table = (rows) => el('dl', 'table', ...rows.map(([k, v]) => el('div', '', el('dt', '', k), el('dd', '', v))));
/** The arm that leads to riding together: shown only where there is a room server, and says which room you are in. */
const roomNote = (a, t) => { a.hidden = !t?.available; a.note.textContent = t?.on ? `${t.code}, ${t.list.length + 1} riding` : t?.status === 'connecting' || t?.status === 'retry' ? 'Finding the room' : ''; };
export const minutes = (s) => `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`;

/** The sheet the loading screen has just drawn, finished, with the name of the game set across it like a range. */
export class Title {
  constructor(ui) {
    this.ui = ui; const canvas = el('canvas'); canvas.ariaHidden = 'true'; this.canvas = canvas;
    this.sheet = new Sheet(canvas, ui.store, { minor: () => 40, only: (n) => n.kind === 'water' || SETTLEMENTS.has(n.id), onMove: (v, whole) => { if (!v.small) drawScale(v.ctx, v.box.x, v.box.y + v.box.h + 24 * v.k, v.s, v.k); if (whole && ui.store.ready) this.drawn?.(); } });
    this.name = el('h2', 'range', ...'Oberland'.split('').map((c) => el('span', '', c))); this.name.setAttribute('aria-label', 'Oberland'); this.name.setAttribute('role', 'heading');
    this.plate = namePlate(); this.start = arm('Start', () => ui.start(), { size: 'l', cls: 'primary', note: 'Ski and fly to Lauterbrunnen' }); this.again = arm('Continue', () => ui.game.play()); this.again.hidden = true;
    this.root = el('section', 'screen title paper', canvas, this.name, post(this.plate, this.start, this.again, arm('Map', () => ui.game.openMap()), (this.together = arm('Ride together', () => ui.open('together'))), arm('Stamps', () => ui.open('stamps')), arm('Settings', () => ui.open('settings'))), el('p', 'credit', CREDIT, ' ', link('All credits', () => ui.open('credits')))); this.root.setAttribute('aria-label', 'Title');
    this.together.hidden = true; ui.game.events.on('together', () => roomNote(this.together, ui.game.together));
  }
  layout(m) { this.m = m; this.sheet.small = m.small; this.sheet.resize(m.w, m.h, m.sheet, m.u); const v = titleView(m.sheet, REGION); this.sheet.figures = !m.small; this.sheet.look(v.cx, v.cz, v.s); this.sheet.avoid = [[v.x0, v.z0, v.x0 + m.sheet.w / v.s, v.z0 + (m.sheet.h * 0.32) / v.s]]; }
  /** Coming back, the way on is the large arm, as on the loading sheet that has just made way for this one. Until the run has been finished once, that is the run. */
  setContinue(place, sport, loaded) {
    this.again.hidden = !place; this.main = place && !(loaded && load('run.best') == null) ? this.again : this.start; const [first, second] = this.main === this.again ? [this.again, this.start] : [this.start, this.again]; first.after(second); first.classList.replace('arm-m', 'arm-l'); second.classList.replace('arm-l', 'arm-m'); first.classList.add('primary'); second.classList.remove('primary');
    if (place) this.again.note.textContent = `${place}, ${HOW[sport] || ''}`.replace(/, $/, '');
  }
  show() { const p = PLACES[0], t = this.ui.game.terrain; if (t) this.plate.set(p.name, t.height(p.x, p.z)); roomNote(this.together, this.ui.game.together); this.sheet.show(true); return this.main || this.start; }
  hide() { this.sheet.show(false); }
}

/** The post stands in the picture; the sheet beside it shows the ride so far. */
export class Pause {
  constructor(ui) {
    this.ui = ui; const canvas = Object.assign(el('canvas'), { ariaHidden: 'true' }), g = ui.game; this.plate = namePlate(); this.sheet = new Sheet(canvas, ui.store, { minor: () => 20, frame: false }); this.stats = el('div'); this.holder = el('div', 'inset', canvas);
    this.primary = arm('Resume', () => g.play(), { size: 'l', key: 'Esc', cls: 'primary' });
    this.root = el('section', 'screen pause', post(this.plate, this.primary, arm('Map', () => g.openMap(), { key: 'M' }), arm('Stamps', () => ui.open('stamps'), { key: 'J' }), arm('Change sport', () => ui.open('sports')), (this.together = arm('Ride together', () => ui.open('together'))), arm('Start this run again', () => { g.respawn(); g.play(); }), arm('Settings', () => ui.open('settings')), arm('Take a photo', () => ui.photo(), { key: 'O' }), arm('Leave the valley', () => ui.leave(), { left: true, cls: 'leave' })),
      el('aside', 'side paper', this.holder, el('div', 'facts', el('h2', '', 'This run'), this.stats))); this.root.setAttribute('aria-label', 'Paused');
  }
  layout(m) { this.m = m; if (this.sheet.visible) this._size(); }
  _size() { const w = this.holder.clientWidth, h = this.holder.clientHeight; if (w && h) { this.sheet.resize(w, h, { x: 0, y: 0, w, h }, this.m.u); this._look(); } }
  _look() { const p = this.ui.game.player, line = this.ui.run.line; this.sheet.route = { points: line, width: 5 }; this.sheet.me = { x: p.pos.x, z: p.pos.z, yaw: p.yaw }; this.sheet.fit(line.length ? line : [p.pos.x, p.pos.z], 70, 0.36); }
  show() {
    const { ui } = this, g = ui.game, s = ui.run.summary(); roomNote(this.together, g.together); this.plate.set(g.nearest?.name || 'Lauterbrunnen valley', g.player.pos.y);
    this.stats.replaceChildren(table([['Distance', length(s.distance)], ['Drop', metres(s.drop)], ['Top speed', ui.unit(s.top)], s.best ? ['Best trick', s.best] : ['Time in the air', `${s.air.toFixed(1)} s`]])); this.sheet.visible = true; this._size(); return this.primary;
  }
  hide() { this.sheet.show(false); }
}

/** One arm per sport, and the ski shop. The one in focus is the big one. */
export class Sports {
  constructor(ui) {
    this.ui = ui; this.plate = namePlate(); const make = (name, key, icon, press) => { const a = arm(name, () => { press(); ui.game.play(); }, { key, icon, left: true }); a.key = key; a.dataset.sport = icon; return a; };
    this.arms = onPost((s) => make(s.name, s.key, s.id, () => ui.game.setSport(s.id)), make('Ski shop', '8', 'shop', () => ui.game.toShop()));
    this.root = el('section', 'screen sports', post(this.plate, ...this.arms), el('div', 'corner', arm('Back', () => ui.back(), { key: 'Esc|B', left: true }))); this.root.setAttribute('aria-label', 'Change sport');
  }
  layout() {}
  show() { const g = this.ui.game; this.plate.set(g.nearest?.name || 'Lauterbrunnen valley', g.player.pos.y); for (const a of this.arms) a.note.textContent = a.dataset.sport === g.sport.id ? 'Riding now' : ''; return this.arms.find((a) => a.dataset.sport === g.sport.id); }
  hide() {}
}

const KEYS = [
  ['Everywhere', [['W A S D', 'Steer and lean'], ['Mouse', 'Look around, scroll to zoom'], ['Space', 'Jump, hold for more'], ['Shift', 'Run, tuck, boost'], ['E', 'Lifts, seats, shops, start posts'], ['R', 'Rewind, hold to start again'], ['M', 'Map'], ['J', 'Stamps']]],
  ['In the air', [['W S', 'Flip'], ['A D', 'Spin'], ['E', 'Grab'], ['F', 'Open the wingsuit'], ['Space', 'Open the parachute'], ['Q', 'Drift on a snowboard, brake'], ['Q E', 'Barrel roll when you fly'], ['C', 'Backflip in the wingsuit, or down when you fly'], ['C W', 'Front flip in the wingsuit'], ['C A D', 'Barrel roll in the wingsuit']]],
  ['Any time', [[`1 – ${SPORTS.length}`, 'Change sport'], ['8', 'Ski shop'], ['P', 'Through your own eyes'], ['K', 'Look back at yourself'], ['O', 'Photo'], ['T', 'Later in the day'], ['N', 'Sound on or off'], ['Esc', 'Pause']]],
];
/** The same page while a gamepad is in use, by the names of its keys; `labelKeys` turns them into buttons. */
const PAD = [
  ['Everywhere', [['W', 'Steer and lean'], ['Mouse', 'Look around'], ['Space', 'Jump, hold for more'], ['Shift', 'Run, tuck, boost'], ['E', 'Lifts, seats, shops, start posts'], ['R', 'Rewind, hold to start again']]],
  ['In the air', [['W', 'Flip and spin'], ['E', 'Grab'], ['F', 'Open the wingsuit, or down when you fly'], ['Space', 'Open the parachute'], ['Q', 'Drift on a snowboard, brake'], ['Q|LB E|RB', 'Barrel roll when you fly'], ['C', 'Backflip in the wingsuit'], ['C|B + left stick up', 'Front flip in the wingsuit'], ['C|B + left stick', 'Barrel roll in the wingsuit']]],
  ['Any time', [['1|LB RB', 'Change sport'], ['P', 'Your own eyes'], ['K', 'Look back'], ['O', 'Photo'], ['M', 'Map'], ['Esc', 'Pause, stamps and ski shop']]],
];
const caps = (text) => (/^1 –/.test(text) ? [cap('1'), ' to ', cap(text.slice(4))] : text === '1|LB RB' ? [cap('1|LB'), cap('2|RB')] : text.split(' ').map(cap));
const sheetOf = (cls, list) => el('div', `columns ${cls}`, ...list.map(([head, rows]) => el('div', '', el('h3', '', head), el('dl', 'table', ...rows.map(([k, does]) => el('div', '', el('dt', '', does), el('dd', '', ...caps(k))))))));
export class Keys {
  constructor(ui) {
    this.primary = arm('Back', () => ui.back(), { key: 'Esc|B', left: true });
    this.root = el('section', 'screen keys paper', el('div', 'framed', el('h2', '', 'Keys'), sheetOf('by-keys', KEYS), sheetOf('by-pad', PAD), this.primary)); this.root.setAttribute('aria-label', 'Keys');
  }
  layout() {}
  show() { return this.primary; }
  hide() {}
}

/** Who made what the game is built from, under which licence. */
const MADE = [
  ['The valley', [
    ['Terrain, buildings, forest and aerial pictures', 'Source: Federal Office of Topography swisstopo. swissALTI3D, swissSURFACE3D, swissBUILDINGS3D and SWISSIMAGE, open data', 'https://www.swisstopo.admin.ch/en/free-geodata-ogd'],
    ['Streams, roads, railways and lifts', '© OpenStreetMap contributors, Open Database Licence, through the Overture Maps Foundation', 'https://www.openstreetmap.org/copyright'],
    ['Mountains beyond the edge of the map', 'Terrain Tiles by Mapzen on AWS. EU-DEM: produced using Copernicus data and information funded by the European Union. SRTM and GMTED2010 courtesy of the U.S. Geological Survey', 'https://github.com/tilezen/joerd/blob/master/docs/attribution.md'],
  ]],
  ['People, animals and letters', [
    ['The rider, the people and the animals', 'Adapted from the Microsoft Rocketbox avatar library, © 2020 Microsoft, MIT licence', '/models/LICENSE-Microsoft-Rocketbox.txt'],
    ['Old Standard, for the map and the headings', '© 2011 The Old Standard Project Authors, SIL Open Font Licence 1.1', '/fonts/OFL-Old-Standard.txt'],
    ['Istok Web, for the signs and plates', '© 2008 to 2014 Andrey V. Panov, SIL Open Font Licence 1.1', '/fonts/OFL-Istok-Web.txt'],
  ]],
  ['Software', [
    ['three.js', '© 2010 to 2026 the three.js authors, MIT licence', 'https://github.com/mrdoob/three.js/blob/dev/LICENSE'],
    ['postprocessing', '© 2015 Raoul van Rüschen, Zlib licence', 'https://github.com/pmndrs/postprocessing/blob/main/LICENSE.md'],
    ['n8ao', 'N8python, CC0 1.0', 'https://github.com/N8python/n8ao/blob/master/LICENSE'],
    ['Next.js and React', '© 2025 Vercel, Inc. and © Meta Platforms, Inc. and affiliates, MIT licence', 'https://github.com/vercel/next.js/blob/canary/license.md'],
  ]],
];
export class Credits {
  constructor(ui) {
    this.primary = arm('Back', () => ui.back(), { key: 'Esc|B', left: true }); const entry = ([what, who, href]) => { const a = el('a', '', what); a.href = href; a.target = '_blank'; a.rel = 'noopener'; return el('li', '', a, el('p', '', who)); };
    this.root = el('section', 'screen credits paper', el('div', 'framed', el('h2', '', 'Credits'), el('div', 'columns', ...MADE.map(([head, list]) => el('div', '', el('h3', '', head), el('ul', '', ...list.map(entry))))), el('p', 'fiction', 'Places, lifts and railways are real. The shops, bars, brands and operators are invented, and this game has no connection with the companies that run the real lifts and trains.'), this.primary)); this.root.setAttribute('aria-label', 'Credits');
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
    this.ui = ui; const canvas = el('canvas'); canvas.ariaHidden = 'true'; this.holder = el('div', 'inset', canvas); this.sheet = new Sheet(canvas, ui.store, { minor: () => 40, frame: false }); this.head = el('h2'); this.time = el('b', 'time'); this.medal = el('i', 'medal'); this.medalName = el('span', 'medal-name'); this.word = el('p'); this.left = el('div'); this.right = el('div'); this.graph = el('div', 'graph');
    this.again = arm('Again', () => ui.game.startLine(this.result.id), { key: 'R' }); this.next = arm('Next line', () => ui.game.startLine(this.result.next)); this.map = arm('Map', () => ui.game.openMap());
    this.root = el('section', 'screen result', el('div', 'panel paper', this.holder, el('div', 'facts', el('header', '', el('div', '', this.head, this.word), el('div', 'timed', el('div', '', this.medal, this.medalName), this.time)), this.graph, el('div', 'pair', this.left, this.right), el('div', 'arms', this.again, this.next, this.map)))); this.root.setAttribute('aria-label', 'Line finished');
  }
  set(r) {
    this.result = r; const { medal } = r; this.head.textContent = r.name; this.time.textContent = minutes(r.time); this.next.hidden = !r.next; this.medal.className = `medal ${medal || 'none'}`; this.medal.hidden = !medal; this.medalName.textContent = medal ? medal[0].toUpperCase() + medal.slice(1) : ''; this.root.classList.toggle('chained', !!r.chain);
    const rows = r.chain ? this._descent(r) : this._timed(r); this.left.replaceChildren(table(rows[0])); this.right.replaceChildren(table(rows[1])); this._graph(r);
  }
  _timed(r) {
    const gain = r.previous == null ? null : r.previous - r.time, more = r.missed ? `, with ${r.missed === 1 ? 'a gate' : `${r.missed} gates`} missed` : '', at = r.medals ? r.medals.filter((m) => r.time > m).pop() : null;
    this.word.textContent = (gain == null ? 'Your first time on this line' : gain > 0 ? `Your best time by ${gain.toFixed(1)} seconds` : `${(-gain).toFixed(1)} seconds off your best`) + more;
    return [[['Drop', metres(r.drop)], ['Distance', length(r.distance)], ['Previous best', r.previous == null ? 'None yet' : minutes(r.previous)]], [['Time in the air', `${r.air.toFixed(1)} s`], r.on && !r.best ? ['Ridden on', pairById(r.on)?.name || 'Hired pair'] : ['Best trick', r.best || 'None'], at ? [`For ${['gold', 'silver', 'bronze'][r.medals.indexOf(at)]}`, minutes(at)] : ['Longest link', `×${r.link}`]]];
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

