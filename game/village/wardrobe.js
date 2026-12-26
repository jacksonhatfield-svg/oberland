// What the rider wears. The rider and the gear are painted once, in tools/build_rider.mjs and gear.js; an outfit repaints those pictures
// when it changes and costs nothing while playing.
import * as THREE from 'three';
import { load, save } from '../settings.js';
import { RED, INK, BONE } from '../gear.js';
import { SKIS, BOARDS, pairById } from '../pairs.js';
import { assetUrl } from '../data.js';

/** Every piece: [id, name, colours…]; `need` is what a special piece is earned with. The first of each kind is what the rider was painted in. */
const piece = (id, name, colours, more) => ({ id, name, colours, ...more }), stamps = (n) => ({ need: { what: 'stamps', n } }), medals = (n) => ({ need: { what: 'medals', n } });
export const PARTS = [
  { id: 'jacket', name: 'Jacket', items: [piece('signal', 'Signal red', [0xc62d20, 0x1f252f]), piece('ochre', 'Ochre', [0xd3901c, 0x2b2a2c]), piece('spruce', 'Spruce', [0x2f6248, 0x1d2a26]), piece('glacier', 'Glacier', [0x4f9ab8, 0x1e2f42]), piece('snow', 'Snow', [0xddd8cb, 0x3a4048]), piece('heather', 'Heather', [0x7d5384, 0x2a2233]), piece('ember', 'Ember', [0xe0632a, 0x40222b]), piece('guide', 'Guide', [0xe0b020, 0x8d1d18], stamps(3))] },
  { id: 'trousers', name: 'Trousers', items: [piece('ink', 'Ink', [0x1f252f]), piece('slate', 'Slate', [0x4c5a69]), piece('moss', 'Moss', [0x4d5a3a]), piece('sand', 'Sand', [0x9c8460]), piece('brick', 'Brick', [0x8a3226]), piece('night', 'Night blue', [0x24406a]), piece('chalk', 'Chalk', [0xb9b5aa])] },
  { id: 'helmet', name: 'Helmet', items: [piece('bone', 'Bone', [0xe7e0cf]), piece('coal', 'Coal', [0x34383d]), piece('red', 'Red', [0xc62d20]), piece('yellow', 'Trail yellow', [0xf0b90c]), piece('ice', 'Ice', [0x8fc3d6]), piece('green', 'Green', [0x3f7a58]), piece('gold', 'Gold', [0xd9a93a], medals(3))] },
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

const PAIRS = { ski: SKIS, deck: BOARDS }, MADE = new WeakMap();
/** The parts of an outfit in the order riders tell each other about them. Only ever add to the end. */
export const WORN = [...PARTS.map((p) => p.id), ...Object.keys(PAIRS)];

export class Wardrobe {
  /** `guest` is another rider's outfit, { jacket: id, … }: worn as given, never saved, and nothing about the player's own skis changes. */
  constructor(game, rider, guest = null) {
    this.game = game; this.rider = rider; this.guest = !!guest; this.map = rider.skin.material.map; this.first = this.map.image; this.atlas = rider.gear.atlas; const c = this.atlas.image; this.sheets = document.createElement('canvas'); this.sheets.width = c.width; this.sheets.height = c.height; this.sheets.getContext('2d').drawImage(c, 0, 0);
    let saved = guest || {}; if (!guest) try { saved = JSON.parse(load('outfit')) || {}; } catch { /* first visit */ } this.worn = {}; this.drawn = {}; this.tops = new Map(); this.trying = null; for (const p of PARTS) this.worn[p.id] = p.items.some((i) => i.id === saved[p.id]) ? saved[p.id] : p.items[0].id; for (const k in PAIRS) this.worn[k] = PAIRS[k].some((p) => p.id === saved[k]) ? saved[k] : PAIRS[k][0].id; this.apply();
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
  wear(part, id) { if (this.worn[part] === id) return; this.worn[part] = id; this.trying = null; save('outfit', JSON.stringify(this.worn)); this.apply(); this.game.events.emit('outfit', { id: `${part}/${id}` }); }

  /** Change into another whole outfit: for a guest, whose clothes arrive from elsewhere. Whatever is missing or unknown is the piece the rider was made in. */
  dress(worn) { for (const p of PARTS) this.worn[p.id] = p.items.some((i) => i.id === worn[p.id]) ? worn[p.id] : p.items[0].id; for (const k in PAIRS) this.worn[k] = PAIRS[k].some((q) => q.id === worn[k]) ? worn[k] : PAIRS[k][0].id; this.apply(); }

  /** Repaint whatever has changed. */
  apply() {
    const now = Object.fromEntries(PARTS.map((p) => [p.id, this.item(p.id)])), t = this.trying; for (const k in PAIRS) now[k] = pairById(t?.kind === k ? t.id : this.worn[k]); const fresh = (...ids) => { const any = ids.some((i) => this.drawn[i] !== now[i]); for (const i of ids) this.drawn[i] = now[i]; return any; }, { gear } = this.rider;
    let body = fresh('jacket', 'trousers', 'helmet'), sheets = fresh('skis', 'board', 'ski', 'deck'), suit = fresh('suit'), canopy = fresh('canopy'), stock = (p) => now[p] === PARTS.find((q) => q.id === p).items[0]; if (!this.worked) { this.worked = true; if (stock('jacket') && stock('trousers') && stock('helmet')) body = false; if (stock('suit')) suit = false; if (stock('canopy')) canopy = false; } // the rider was painted in these
    if (body) this._body(now.jacket, now.trousers, now.helmet, stock('jacket') && stock('trousers') && stock('helmet'));
    if (body) { recolour(gear.pack, [now.jacket.colours[0], now.jacket.colours[1], BONE]); recolour(gear.hat, [now.jacket.colours[0], now.jacket.colours[1], now.helmet.colours[0]]); }
    if (sheets) {
      if (!this.guest) this.game.world.pair = { ski: this.worn.ski, board: this.worn.deck }; gear.use(now.ski.id, now.deck.id); const g = this.atlas.image.getContext('2d'); g.drawImage(this.sheets, 0, 0); g.imageSmoothingQuality = 'high';
      for (const [item, pair, y, h] of [[now.skis, now.ski, 0, 96], [now.board, now.deck, 96, 160]]) { if (item.style) { g.save(); g.beginPath(); g.rect(0, y, 1016, h); g.clip(); STYLES[item.style](g, 0, y, 1016, h, item.colours); g.restore(); } else { const top = this.top(pair.id); if (top) g.drawImage(top, 0, y, 1016, h); } }
      this.atlas.needsUpdate = true; const hue = (item, pair) => (item.style ? item.colours[2] : pair.paint); for (const o of [gear.skiL, gear.skiR, gear.bootL, gear.bootR, gear.poleL, gear.poleR]) recolour(o, [hue(now.skis, now.ski), INK, BONE]); recolour(gear.board, [hue(now.board, now.deck), INK, BONE]);
    }
    if (suit) recolour(gear.wing.mesh, now.suit.colours);
    if (canopy) { const { cells, colours } = now.canopy, a = gear.canopy.geometry.attributes.color; if (stock('canopy')) recolour(gear.canopy, [RED, INK, BONE]); else { keep(gear.canopy); const strip = 7 * 11 * 2, end = strip * cells.length; for (let i = 0; i < a.count; i++) { const k = i < end ? Math.floor(i / strip) : i < end + 22 ? 0 : cells.length - 1; // cell by cell, then the two closed ends
      _c.set(colours[cells[k]]); a.setXYZ(i, _c.r, _c.g, _c.b); } a.needsUpdate = true; } }
  }

  /** Repaint the clothes: cloth keeps its folds, wear and shading and only the dye changes. */
  _body(jacket, trousers, helmet, stock) {
    const { map, first } = this; if (stock) { map.image = first; map.needsUpdate = true; return; }
    const W = first.width, H = first.height; if (!this.cloth) { const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true }); let made = MADE.get(first); // every rider is dyed from the same picture, read once
      if (!made) { const s = document.createElement('canvas'); g.drawImage(first, 0, 0); made = { from: g.getImageData(0, 0, W, H), to: g.createImageData(W, H) }; s.width = W / 4; s.height = H / 4; const q = s.getContext('2d', { willReadFrequently: true }); q.filter = 'blur(1px)'; q.drawImage(first, 0, 0, W / 4, H / 4); made.tone = q.getImageData(0, 0, W / 4, H / 4).data; MADE.set(first, made); }
      this.cloth = { c, g, ...made }; }
    const { c, g, from, to, tone } = this.cloth, d = from.data, o = to.data, rgb = (n) => [n >> 16, (n >> 8) & 255, n & 255], main = rgb(jacket.colours[0]), second = rgb(jacket.colours[1]), leg = rgb(trousers.colours[0]), shell = rgb(helmet.colours[0]);
    for (let y = 0, i = 0; y < H; y++) for (let x = 0; x < W; x++, i += 4) {
      const r = d[i], G = d[i + 1], b = d[i + 2], u = x / W * 1536, v = y / H * 1024; o[i + 3] = 255; if (u > 1015 && v < 330) { o[i] = r; o[i + 1] = G; o[i + 2] = b; continue; } // the face stays as it is
      const legs = v < 470 && (u < 296 || u > 722 && u < 1034), head = u > 1010 && u < 1368 && v > 360 && v < 712, dyed = clamp((r - 1.6 * Math.max(G, b) - 4) / (0.3 * r + 1), 0, 1), k = r / 198; let R = r, Gr = G, B = b;
      const light = 0.299 * r + 0.587 * G + 0.114 * b; if (head) { const w = clamp((light - 70) / 60, 0, 1) * (1 - dyed), q = light / 224; R += (shell[0] * q - R) * w; Gr += (shell[1] * q - Gr) * w; B += (shell[2] * q - B) * w; }
      else if (light < 105) { // ink cloth is a little blue, straps and soles are black
        const t = ((y >> 2) * (W >> 2) + (x >> 2)) * 4, blue = tone[t + 2] / (tone[t] + 1), w = clamp((blue - 1.27) / 0.12, 0, 1) * (1 - dyed) * clamp((G - r * 0.9) / 3, 0, 1), dye = legs ? leg : second, q = light / 37.5; R += (dye[0] * q - R) * w; Gr += (dye[1] * q - Gr) * w; B += (dye[2] * q - B) * w; }
      if (dyed) { R += (main[0] * k - R) * dyed; Gr += (main[1] * k - Gr) * dyed; B += (main[2] * k - B) * dyed; }
      o[i] = R; o[i + 1] = Gr; o[i + 2] = B;
    }
    g.putImageData(to, 0, 0); map.image = c; map.needsUpdate = true;
  }
}

/** Remember which of the three paints every corner of a mesh was built in. */
function keep(mesh) {
  const { geometry: g } = mesh; if (g.userData.paint) return g.userData.paint; const a = g.attributes.color, paint = new Uint8Array(a.count).fill(9), ref = [RED, INK, BONE].map((n) => new THREE.Color(n)); for (let i = 0; i < a.count; i++) ref.forEach((c, j) => { if (Math.abs(a.getX(i) - c.r) + Math.abs(a.getY(i) - c.g) + Math.abs(a.getZ(i) - c.b) < 1e-3) paint[i] = j; }); return (g.userData.paint = paint);
}
function recolour(mesh, colours) { const paint = keep(mesh), a = mesh.geometry.attributes.color; for (let i = 0; i < paint.length; i++) if (paint[i] < 9) { _c.set(colours[paint[i]]); a.setXYZ(i, _c.r, _c.g, _c.b); } a.needsUpdate = true; }
