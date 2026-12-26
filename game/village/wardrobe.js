// What the rider wears. Clothes are parts of the rider's model and a few dyes (dress.js); skis and boards are painted once, in gear.js, and an
// outfit repaints that picture when it changes. Neither costs anything while playing.
import * as THREE from 'three';
import { load, save } from '../settings.js';
import { RED, INK, BONE } from '../gear.js';
import { SKIS, BOARDS, pairById } from '../pairs.js';
import { assetUrl } from '../data.js';

/** Every piece: [id, name, colours…]; `need` is what a special piece is earned with, `cut` the shape it is sewn in, `first` what a new rider starts in. Where there is none, that is the first of the kind, which is how the gear was made. */
const HOODIE = { cut: 'hoodie' }, BAGGY = { cut: 'baggy' }, BEANIE = { cut: 'beanie' }, piece = (id, name, colours, more) => ({ id, name, colours, ...more }), stamps = (n) => ({ need: { what: 'stamps', n } }), medals = (n) => ({ need: { what: 'medals', n } });
export const PARTS = [
  { id: 'jacket', name: 'Top', first: 'signal', items: [piece('clay', 'Clay hoodie', [0x9a4a2c, 0x7a3a24, 0xe6dcc6], HOODIE), piece('coal', 'Washed black hoodie', [0x2a2b2d, 0x202123, 0xd9d0bd], HOODIE), piece('oat', 'Oat hoodie', [0xc9bda3, 0xa99c82, 0x39423a], HOODIE), piece('pine', 'Pine hoodie', [0x2e4438, 0x24362d, 0xd8b45a], HOODIE), piece('plum', 'Plum hoodie', [0x54323f, 0x432834, 0xe3cdb8], HOODIE),
    piece('signal', 'Signal red shell', [0xd62a1c, 0x1f252f]), piece('ochre', 'Ochre shell', [0xd3901c, 0x2b2a2c]), piece('spruce', 'Spruce shell', [0x2f6248, 0x1d2a26]), piece('glacier', 'Glacier shell', [0x4f9ab8, 0x1e2f42]), piece('snow', 'Snow shell', [0xddd8cb, 0x3a4048]), piece('heather', 'Heather shell', [0x7d5384, 0x2a2233]), piece('ember', 'Ember shell', [0xe0632a, 0x40222b]), piece('guide', 'Guide shell', [0xe0b020, 0x8d1d18], stamps(3))] },
  { id: 'trousers', name: 'Trousers', first: 'tar', items: [piece('tar', 'Tar baggies', [0x2f3238, 0xd62a1c], BAGGY), piece('dune', 'Dune baggies', [0xa38a63], BAGGY), piece('olive', 'Olive baggies', [0x4b4e34], BAGGY), piece('stone', 'Stone baggies', [0xb7b1a2], BAGGY), piece('ink', 'Ink', [0x1f252f]), piece('slate', 'Slate', [0x4c5a69]), piece('moss', 'Moss', [0x4d5a3a]), piece('sand', 'Sand', [0x9c8460]), piece('brick', 'Brick', [0x8a3226]), piece('night', 'Night blue', [0x24406a]), piece('chalk', 'Chalk', [0xb9b5aa])] },
  { id: 'helmet', name: 'Head', first: 'mustard', items: [piece('soot', 'Soot beanie', [0x2b2d30, 0xe6dcc6, 0x9a4a2c], BEANIE), piece('mustard', 'Mustard beanie', [0xd6981f, 0x2b2d30, 0xe6dcc6], BEANIE), piece('rust', 'Rust beanie', [0x8f3f22, 0xe6dcc6, 0x2b2d30], BEANIE), piece('fjord', 'Blue beanie', [0x2f4d63, 0xe6dcc6, 0xb9852a], BEANIE), piece('bone', 'Bone helmet', [0xe7e0cf]), piece('coal', 'Coal helmet', [0x34383d]), piece('red', 'Red helmet', [0xc62d20]), piece('yellow', 'Trail yellow helmet', [0xf0b90c]), piece('ice', 'Ice helmet', [0x8fc3d6]), piece('green', 'Green helmet', [0x3f7a58]), piece('gold', 'Gold helmet', [0xd9a93a], medals(3))] },
  { id: 'skis', name: 'Skis', items: [piece('ridge', 'As made', [0xe4dccb, 0x1c232d, 0xb8281c]), piece('contour', 'Contour', [0xf1ead9, 0xb0703a, 0x2f6f8f], { style: 'contour' }), piece('trail', 'Trail sign', [0xffcb05, 0x111111, 0xd8232a], { style: 'trail' }), piece('retro', 'Retro', [0x1f3a4a, 0xe8a030, 0xd8552a], { style: 'stripes' }), piece('forest', 'Forest', [0x244a38, 0xe4dccb, 0x8fb08a], { style: 'spruces' }), piece('lake', 'Lake', [0x2b7a9b, 0xe9f2f2, 0x123247], { style: 'stripes' }), piece('edelweiss', 'Edelweiss', [0x7c1f2b, 0xf4eee0, 0xd9b04a], { style: 'edelweiss', ...stamps(6) })] },
  { id: 'board', name: 'Snowboard', items: [piece('ridge', 'As made', [0x1c232d, 0x39434f, 0xb8281c]), piece('contour', 'Contour', [0xefe6d2, 0xa8662f, 0x2f6f8f], { style: 'contour' }), piece('trail', 'Trail sign', [0xffcb05, 0x111111, 0xd8232a], { style: 'trail' }), piece('dawn', 'Dawn', [0xe58a5a, 0x5a3a63, 0xf4cf8a], { style: 'stripes' }), piece('forest', 'Forest', [0xe9e4d5, 0x2c5a45, 0x9ab89a], { style: 'spruces' }), piece('coal', 'Coal', [0x23272c, 0x4a5058, 0xe4dccb], { style: 'contour' }), piece('edelweiss', 'Edelweiss', [0x24406a, 0xf4eee0, 0xd9b04a], { style: 'edelweiss', ...medals(1) })] },
  { id: 'suit', name: 'Wingsuit', items: [piece('signal', 'Signal', [RED, INK, BONE]), piece('jay', 'Jay', [0x2f7ea6, 0x1b2836, 0xe9e4d5]), piece('chough', 'Chough', [0x24272b, 0x121418, 0xf0b90c]), piece('ochre', 'Ochre', [0xd8901c, 0x352a24, 0xf0e6cf]), piece('spruce', 'Spruce', [0x3b7a58, 0x1c2b26, 0xe4dccb]), piece('snow', 'Snow finch', [0xe4e0d6, 0x4a525c, 0xb8281c])] },
  { id: 'canopy', name: 'Parachute', items: [piece('signal', 'Signal', [RED, BONE, INK], { cells: [0, 0, 1, 2, 2, 2, 1, 0, 0] }), piece('sail', 'Sail', [0xe9e4d5, 0x2f7ea6], { cells: [0, 1, 0, 1, 0, 1, 0, 1, 0] }), piece('sunset', 'Sunset', [0x4a2f5e, 0xa83a4a, 0xe0652f, 0xf0a030, 0xf6d264], { cells: [0, 1, 2, 3, 4, 3, 2, 1, 0] }), piece('trail', 'Trail sign', [0xffcb05, 0xf4f1e8, 0xc8241f], { cells: [0, 0, 0, 1, 2, 1, 0, 0, 0] }), piece('meadow', 'Meadow', [0x3b7a58, 0xa8bf5a, 0xf0e6cf], { cells: [0, 0, 1, 1, 2, 1, 1, 0, 0] }), piece('gentian', 'Gentian', [0x22389a, 0x4a62c8, 0xe9e4f5], { cells: [0, 0, 1, 0, 2, 0, 1, 0, 0], ...stamps(10) })] },
];

const hex = (n) => `#${n.toString(16).padStart(6, '0')}`, clamp = THREE.MathUtils.clamp, _c = new THREE.Color();

/** Topsheet graphics, drawn from tail (left) to tip (right) into a strip of the gear's picture. */
export const STYLES = {
  contour(g, x, y, w, h, [a, b, c]) { g.fillStyle = hex(a); g.fillRect(x, y, w, h); g.strokeStyle = hex(b); for (let i = -3; i < 15; i++) { g.lineWidth = i % 5 === 0 ? 3.2 : 1.4; g.beginPath(); for (let q = 0; q <= 128; q++) { const t = q / 128, X = x + t * w, Y = y + h * (i / 11 + 0.34 * Math.sin(t * 9 + i * 0.12) * Math.sin(t * 4.1 + 1) + 0.12 * Math.sin(t * 23 + i * 0.3)); if (q) g.lineTo(X, Y); else g.moveTo(X, Y); } g.stroke(); } g.fillStyle = hex(c); g.fillRect(x + w * 0.9, y, w * 0.1, h); g.fillRect(x, y, w * 0.05, h); },
  trail(g, x, y, w, h, [a, b, c]) { g.fillStyle = hex(a); g.fillRect(x, y, w, h); const p = (from, to, fill) => { g.fillStyle = fill; g.beginPath(); g.moveTo(x + w * from, y); g.lineTo(x + w * (from + 0.04), y + h / 2); g.lineTo(x + w * from, y + h); g.lineTo(x + w * to, y + h); g.lineTo(x + w * (to + 0.04), y + h / 2); g.lineTo(x + w * to, y); g.fill(); }; p(0.74, 0.79, '#fff'); p(0.79, 0.84, hex(c)); p(0.84, 0.89, '#fff'); g.fillStyle = hex(b); g.fillRect(x, y, w * 0.012, h); g.font = `700 ${h * 0.46}px "Oberland Plate", Arial, sans-serif`; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText('Mürren', x + w * 0.08, y + h * 0.53); g.fillText('1 h 10 min', x + w * 0.45, y + h * 0.53); },
  stripes(g, x, y, w, h, [a, b, c]) { g.fillStyle = hex(a); g.fillRect(x, y, w, h); [[b, 0.16, 0.12], [c, 0.3, 0.12], [b, 0.72, 0.05]].forEach(([col, t, d]) => { g.fillStyle = hex(col); g.beginPath(); g.moveTo(x, y + h * t); g.lineTo(x + w * 0.5, y + h * t); g.lineTo(x + w, y + h * (1 - t - d)); g.lineTo(x + w, y + h * (1 - t)); g.lineTo(x + w * 0.5, y + h * (t + d)); g.lineTo(x, y + h * (t + d)); g.fill(); }); },
  spruces(g, x, y, w, h, [a, b, c]) { g.fillStyle = hex(a); g.fillRect(x, y, w, h); for (const [n, s, col, o] of [[22, 0.62, c, 0.5], [15, 0.95, b, 0]]) { g.fillStyle = hex(col); for (let i = 0; i < n; i++) { const X = x + (i + o + 0.3 * Math.sin(i * 7)) / n * w, H = h * s * (0.75 + 0.25 * Math.sin(i * 3.3)), W = H * 0.42; for (let q = 0; q < 3; q++) { g.beginPath(); g.moveTo(X, y + h - H + q * H * 0.22); g.lineTo(X - W * (0.5 + q * 0.25), y + h - H * 0.55 + q * H * 0.27); g.lineTo(X + W * (0.5 + q * 0.25), y + h - H * 0.55 + q * H * 0.27); g.fill(); } } } },
  edelweiss(g, x, y, w, h, [a, b, c]) { g.fillStyle = hex(a); g.fillRect(x, y, w, h); for (let i = 0; i < 9; i++) { const X = x + (i + 0.5) / 9 * w, Y = y + h * (i % 2 ? 0.66 : 0.36), r = h * (i % 2 ? 0.26 : 0.34); g.fillStyle = hex(b); for (let q = 0; q < 14; q++) { const an = q / 14 * 6.283 + i, R = q % 2 ? r * 0.66 : r; g.save(); g.translate(X, Y); g.rotate(an); g.beginPath(); g.ellipse(R * 0.55, 0, R * 0.5, r * 0.13, 0, 0, 7); g.fill(); g.restore(); } g.fillStyle = hex(c); for (let q = 0; q < 6; q++) { g.beginPath(); g.arc(X + Math.cos(q * 1.05) * r * 0.16, Y + Math.sin(q * 1.05) * r * 0.16, r * 0.09, 0, 7); g.fill(); } } },
};

/** What everybody used to start in. */
const STARTED = new Set(['signal ink bone', 'clay tar soot']);
const PAIRS = { ski: SKIS, deck: BOARDS };
/** The parts of an outfit in the order riders tell each other about them. Only ever add to the end. */
export const WORN = [...PARTS.map((p) => p.id), ...Object.keys(PAIRS)];

export class Wardrobe {
  /** `guest` is another rider's outfit, { jacket: id, … }: worn as given, never saved, and nothing about the player's own skis changes. */
  constructor(game, rider, guest = null) {
    this.game = game; this.rider = rider; this.guest = !!guest; this.atlas = rider.gear.atlas; const c = this.atlas.image; this.sheets = document.createElement('canvas'); this.sheets.width = c.width; this.sheets.height = c.height; this.sheets.getContext('2d').drawImage(c, 0, 0);
    let saved = guest || {}; if (!guest) { try { saved = JSON.parse(load('outfit')) || {}; } catch { /* first visit */ } if (!saved.chosen && STARTED.has(`${saved.jacket} ${saved.trousers} ${saved.helmet}`)) for (const k of ['jacket', 'trousers', 'helmet']) delete saved[k]; } // never picked by hand
    this.worn = {}; this.drawn = {}; this.tops = new Map(); this.trying = null; this.worn.chosen = !!saved.chosen; this._put(saved);
  }
  /** The pair of skis ('ski') or the board ('deck') the rider has. */
  pair(kind) { return pairById(this.worn[kind]); }
  /** Put a pair in the rider's hands without taking it, or his own back with no arguments. */
  look(kind, id) { const same = kind ? this.trying?.kind === kind && this.trying.id === id : !this.trying; if (same) return; this.trying = kind ? { kind, id } : null; this.apply(); }
  /** The artwork a pair was made with, or null while it is on its way. */
  top(id) {
    const have = this.tops.get(id); if (have !== undefined) return have; this.tops.set(id, null); const img = new Image(); img.decoding = 'async';
    img.onload = () => { this.tops.set(id, img); this.drawn.skis = null; this.apply(); if (!this.guest) this.game.events.emit('top', { id }); }; img.onerror = () => setTimeout(() => this.tops.delete(id), 4000); // asked for again the next time it is wanted
    img.src = assetUrl(`/art/top-${id}.webp`); return null;
  }
  item(part) { const p = PARTS.find((q) => q.id === part); return p.items.find((i) => i.id === this.worn[part]); }
  /** How far along a special piece is: null when it is free, else { have, n, what, open }. */
  progress(item) { if (!item.need) return null; const { stamps, lines } = this.game.explore || {}, { what, n } = item.need, have = what === 'stamps' ? (stamps || []).filter((s) => s.got).length : (lines || []).filter((l) => l.medal).length; return { have, n, what, open: have >= n }; }
  wear(part, id) { if (this.worn[part] === id) return; this.worn[part] = id; if (part === 'jacket' || part === 'trousers' || part === 'helmet') this.worn.chosen = true; this.trying = null; save('outfit', JSON.stringify(this.worn)); this.apply(); this.game.events.emit('outfit', { id: `${part}/${id}` }); }

  /** Change into another whole outfit: for a guest, whose clothes arrive from elsewhere. */
  dress(worn) { this._put(worn); }
  /** Whatever is missing or unknown is what a new rider starts in. */
  _put(worn) { for (const p of PARTS) this.worn[p.id] = p.items.some((i) => i.id === worn[p.id]) ? worn[p.id] : p.first || p.items[0].id; for (const k in PAIRS) this.worn[k] = PAIRS[k].some((q) => q.id === worn[k]) ? worn[k] : PAIRS[k][0].id; this.apply(); }

  /** Repaint whatever has changed. */
  apply() {
    const now = Object.fromEntries(PARTS.map((p) => [p.id, this.item(p.id)])), t = this.trying; for (const k in PAIRS) now[k] = pairById(t?.kind === k ? t.id : this.worn[k]); const fresh = (...ids) => { const any = ids.some((i) => this.drawn[i] !== now[i]); for (const i of ids) this.drawn[i] = now[i]; return any; }, { gear } = this.rider;
    const body = fresh('jacket', 'trousers', 'helmet'), sheets = fresh('skis', 'board', 'ski', 'deck'), stock = (p) => now[p] === PARTS.find((q) => q.id === p).items[0]; let suit = fresh('suit'), canopy = fresh('canopy'); const flying = suit; if (!this.worked) { this.worked = true; if (stock('suit')) suit = false; if (stock('canopy')) canopy = false; } // these were made in their first colours
    if (body || flying) { const { jacket: j, trousers: l, helmet: h } = now, tone = _c.set(h.colours[0]).multiplyScalar(0.3).getHex(); this.rider.dress.wear({ top: j.cut || 'shell', legs: l.cut || 'straight', hat: h.cut || 'helmet' }, { top: [j.colours[0], j.colours[1], j.colours[2] ?? BONE], legs: l.colours, hat: [h.colours[0], h.colours[1] ?? tone, h.colours[2] ?? BONE], suit: now.suit.colours }); }
    if (body) recolour(gear.pack, now.jacket.cut ? [now.helmet.cut ? now.helmet.colours[0] : now.jacket.colours[1], 0x24272b, BONE] : [now.jacket.colours[0], now.jacket.colours[1], BONE]);
    if (sheets) {
      if (!this.guest) this.game.world.pair = { ski: this.worn.ski, board: this.worn.deck }; gear.use(now.ski.id, now.deck.id); const g = this.atlas.image.getContext('2d'); g.drawImage(this.sheets, 0, 0); g.imageSmoothingQuality = 'high';
      for (const [item, pair, y, h] of [[now.skis, now.ski, 0, 96], [now.board, now.deck, 96, 160]]) { if (item.style) { g.save(); g.beginPath(); g.rect(0, y, 1016, h); g.clip(); STYLES[item.style](g, 0, y, 1016, h, item.colours); g.restore(); } else { const top = this.top(pair.id); if (top) g.drawImage(top, 0, y, 1016, h); } }
      this.atlas.needsUpdate = true; const hue = (item, pair) => (item.style ? item.colours[2] : pair.paint); for (const o of [gear.skiL, gear.skiR, gear.bootL, gear.bootR, gear.poleL, gear.poleR]) recolour(o, [hue(now.skis, now.ski), INK, BONE]); recolour(gear.board, [hue(now.board, now.deck), INK, BONE]);
    }
    if (suit) recolour(gear.wing.mesh, now.suit.colours);
    if (canopy) { const { cells, colours } = now.canopy, a = gear.canopy.geometry.attributes.color; if (stock('canopy')) recolour(gear.canopy, [RED, INK, BONE]); else { keep(gear.canopy); const strip = 7 * 11 * 2, end = strip * cells.length; for (let i = 0; i < a.count; i++) { const k = i < end ? Math.floor(i / strip) : i < end + 22 ? 0 : cells.length - 1; // cell by cell, then the two closed ends
      _c.set(colours[cells[k]]); a.setXYZ(i, _c.r, _c.g, _c.b); } a.needsUpdate = true; } }
  }
}

/** Remember which of the three paints every corner of a mesh was built in. */
function keep(mesh) {
  const { geometry: g } = mesh; if (g.userData.paint) return g.userData.paint; const a = g.attributes.color, paint = new Uint8Array(a.count).fill(9), ref = [RED, INK, BONE].map((n) => new THREE.Color(n)); for (let i = 0; i < a.count; i++) ref.forEach((c, j) => { if (Math.abs(a.getX(i) - c.r) + Math.abs(a.getY(i) - c.g) + Math.abs(a.getZ(i) - c.b) < 1e-3) paint[i] = j; }); return (g.userData.paint = paint);
}
function recolour(mesh, colours) { const paint = keep(mesh), a = mesh.geometry.attributes.color; for (let i = 0; i < paint.length; i++) if (paint[i] < 9) { _c.set(colours[paint[i]]); a.setXYZ(i, _c.r, _c.g, _c.b); } a.needsUpdate = true; }
