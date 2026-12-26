// The minimap: a coin cut from the map sheet, bottom right while you ride. The ground is drawn once into a square around you, off the main thread, and then only moved and turned by CSS transforms, so a frame costs four strings.
import { el, flag, put } from './dom.js';
import { ARROW, YOU, far } from './bearing.js';
import { SQUARE } from './sheet/ink.js';
import { shared } from '../lighting.js';
import './minimap.css';

const RIM = 84, SHEET = 75, REDRAW = 0.25, PATIENCE = 1, FAST = 400 / 3.6, TEXT = 0.25; // ring and sheet radius at 1440 px; how far across the sheet you may come before it is drawn again; seconds on the other side of a limit before the scale changes
const SCALES = [{ span: 620, minor: 40, plain: 0 }, { span: 1400, minor: 50, plain: 1 }, { span: 3000, minor: 100, plain: 2 }]; // metres to the rim
const NS = 'http://www.w3.org/2000/svg', FLIERS = new Set(['wingsuit', 'superman', 'supersonic']);
const ring = () => {
  let ticks = ''; for (let a = 10; a < 360; a += 10) { if (a % 90 === 0) continue; const s = Math.sin(a * Math.PI / 180), c = -Math.cos(a * Math.PI / 180), to = a % 30 ? 78.5 : 80.5; ticks += `M${(88 + s * 75).toFixed(2)} ${(88 + c * 75).toFixed(2)}L${(88 + s * to).toFixed(2)} ${(88 + c * to).toFixed(2)}`; }
  return `<path d="M88 4a84 84 0 1 0 .01 0zM88 13a75 75 0 1 1-.01 0z" fill="#FAF8F1" fill-rule="evenodd"/><circle cx="88" cy="88" r="75" class="thin"/><circle cx="88" cy="88" r="84" class="rim"/><path d="${ticks}" class="tick"/><path d="M172 88h-9M88 172v-9M4 88h9" class="rim"/>`;
};
const svg = (cls, box, html) => { const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', cls); s.setAttribute('viewBox', box); s.setAttribute('aria-hidden', 'true'); s.innerHTML = html; return s; };

export class Minimap {
  constructor(host, game) {
    this.game = game; this.canvas = el('canvas'); this.canvas.width = this.canvas.height = SQUARE; this.ctx = this.canvas.getContext('bitmaprenderer');
    this.sheet = el('div', 'mini-sheet', this.canvas, (this.lamp = el('i', 'lamp'))); this.ring = svg('mini-ring', '0 0 176 176', ring()); this.north = el('b', 'mini-n', 'N'); this.way = el('i', 'mini-way'); this.goal = svg('mini-goal', '-16 -16 32 32', '<circle r="9" class="halo"/><circle r="9"/><circle r="13.5" class="second"/>'); this.beyond = svg('mini-beyond', '-12 -10 24 20', '<path d="M0-8.5L10 8.5H-10z"/>'); this.you = svg('mini-you', '-13 -13 26 26', YOU);
    this.coin = el('div', 'mini-coin', this.sheet, this.ring, this.way, this.goal, this.you, this.beyond, this.north); this.name = el('b'); this.dist = el('span'); this.climb = el('span', 'climb'); this.arrow = svg('mini-arrow', '0 0 12 12', ARROW); this.climb.prepend(this.arrow, (this.climbText = el('i'))); this.plate = el('div', 'plate mini-plate', this.name, el('div', '', this.dist, this.climb));
    this.root = el('div', 'minimap', this.coin, this.plate); host.append(this.root); this.at = { x: 0, z: 0, span: 0, S: 1, px: 0, snow: 0 }; this.span = SCALES[0].span; this.scale = 0; this.waitT = this.textT = 0; this.asked = false; this.turned = 0; this._take = this._take.bind(this);
    game.events.on('setting', () => this.settings()); game.events.on('checkpoint', (e) => { this.textT = 0; if (e.type !== 'clear' && e.type !== 'arrived') this._flip(); }); game.events.on('spawn', () => { this.waitT = PATIENCE; }); this.settings(); new ResizeObserver(() => { this.unit = 0; }).observe(this.root);
  }
  settings() { const s = this.game.settings; this.mode = s.get('minimap'); this.plates = s.get('plates'); this.unit = 0; }
  _flip() { if (!matchMedia('(prefers-reduced-motion: reduce)').matches) this.plate.animate([{ transform: 'perspective(700px) rotateX(-62deg)' }, { transform: 'perspective(700px) rotateX(9deg)', offset: 0.7 }, { transform: 'none' }], { duration: 200, easing: 'ease-out' }); }
  _take(bitmap, m) { this.asked = false; this.ctx.transferFromImageBitmap(bitmap); const a = this.at; a.x = m.x0 + SQUARE / m.S / 2; a.z = m.z0 + SQUARE / m.S / 2; a.S = m.S; a.span = m.span; a.px = m.px; a.snow = m.snow; a.race = m.race; this.drawn = true; }
  /** Have the ground drawn again if you have come far enough across it, or the scale, the snow line or the size of the window has changed. */
  _draw(x, z, px) {
    if (this.asked) return; const { at, game } = this, c = SCALES[this.scale], { store } = game.hud, S = (SHEET * px) / c.span; if (this.drawn && at.span === c.span && at.px === px && at.snow === store.snow && at.race === store.race && Math.hypot(x - at.x, z - at.z) < c.span * REDRAW) return;
    const h = SQUARE / S / 2; this.asked = store.part({ S, px, minor: c.minor, plain: c.plain, span: c.span, x0: x - h, z0: z - h }, this._take);
  }
  /** A dot in the colour of their jacket for everyone riding along; at the rim, and smaller, for those beyond it. */
  _riders(list, pos, heading, k) {
    const dots = (this.dots ||= []), n = list ? list.length : 0; while (dots.length < n) { const d = el('i', 'mini-rider'); this.you.before(d); dots.push(d); }
    for (let i = 0; i < dots.length; i++) {
      const d = dots[i], p = i < n ? list[i] : null, on = !!p && p.seen; flag(d, 'gone', !on); if (!on) continue;
      const dx = p.who.pos.x - pos.x, dz = p.who.pos.z - pos.z, a = Math.atan2(dx, -dz) - heading, r = Math.hypot(dx, dz) * k, out = r > SHEET - 5, at = out ? SHEET + 4 : r;
      d.style.transform = `translate(${(Math.sin(a) * at).toFixed(1)}px, ${(-Math.cos(a) * at).toFixed(1)}px)${out ? ' scale(0.7)' : ''}`; if (d._colour !== p.colour) { d._colour = p.colour; d.style.background = `#${p.colour.toString(16).padStart(6, '0')}`; }
    }
  }
  update(dt) {
    const g = this.game, x = g.explore, { riding } = g.world, seated = riding?.kind === 'seat', on = this.plates && !seated && !x.run, coin = on && this.mode !== 'off', c = x.checkpoint.at; flag(this.root, 'on', on); flag(this.coin, 'gone', !coin); flag(this.plate, 'gone', !c); flag(this.root, 'to', !!c); if (!on) return;
    const { pos } = g.view, p = g.player; if (!this.unit) { this.unit = this.root.offsetWidth / 176; this.px = Math.max(1, Math.min(SQUARE / (SHEET * 2 * (1 + REDRAW) * 1.04), this.unit * Math.min(2, window.devicePixelRatio || 1))); }
    const dx = c ? c.x - pos.x : 0, dz = c ? c.z - pos.z : 0, away = Math.hypot(dx, dz);
    if (c && (this.textT -= dt) <= 0) {
      this.textT = TEXT; const up = Math.round((c.y - pos.y) / 10) * 10; put(this.name, c.name); put(this.dist, c.over ? '' : x.checkpoint.done ? 'Arrived' : far(away)); flag(this.climb, 'gone', !!(c.over || x.checkpoint.done)); put(this.climbText, `${Math.abs(up)} m`); flag(this.arrow, 'down', up < 0);
    }
    if (!coin) return;
    const speed = p.vel.length(), want = speed > FAST ? 2 : !p.onGround && FLIERS.has(p.sport) ? 1 : 0; if (want === this.scale) this.waitT = 0; else if ((this.waitT += dt) > PATIENCE) { this.scale = want; this.waitT = 0; }
    const { span } = SCALES[this.scale]; if (this.span !== span) { this.span *= Math.exp(Math.log(span / this.span) * (1 - Math.exp(-dt * 7))); if (Math.abs(this.span / span - 1) < 0.004) this.span = span; } this._draw(pos.x, pos.z, this.px);
    // everything below is in units of the design, 176 across, and the stylesheet scales the coin as a whole
    const { at } = this, k = SHEET / this.span, heading = this.mode === 'north' ? 0 : Math.atan2(Math.sin(g.chase.yaw), -Math.cos(g.chase.yaw)), you = Math.atan2(Math.sin(p.yaw), -Math.cos(p.yaw)) - heading;
    this.canvas.style.transform = `rotate(${(-heading).toFixed(4)}rad) scale(${(k / at.S).toFixed(5)}) translate(${((at.x - pos.x) * at.S).toFixed(2)}px, ${((at.z - pos.z) * at.S).toFixed(2)}px)`;
    const turn = Math.round(-heading * 400) / 400; if (turn !== this.turned) { this.turned = turn; this.ring.style.transform = `rotate(${turn}rad)`; this.north.style.transform = `translate(${(Math.sin(turn) * 82).toFixed(2)}px, ${(-Math.cos(turn) * 82).toFixed(2)}px)`; }
    const face = Math.round(you * 100) / 100; if (face !== this.face) { this.face = face; this.you.style.transform = `rotate(${face}rad)`; } // it points up unless you ride one way and look another
    const night = Math.max(0, Math.min(1, shared.uNight.value)), glow = Math.round(night * 20) / 20; if (glow !== this.glow) { this.glow = glow; this.lamp.style.opacity = glow; }
    this._riders(g.together?.list, pos, heading, k);
    const show = !!c && !c.over; flag(this.goal, 'gone', !show); flag(this.way, 'gone', !show); flag(this.goal, 'reached', !!x.checkpoint.done); if (!show) { flag(this.beyond, 'gone', true); return; }
    const a = Math.atan2(dx, -dz) - heading, r = away * k, out = r > SHEET - 9, end = out ? SHEET + 4 : r; flag(this.beyond, 'gone', !out); flag(this.goal, 'gone', out);
    if (out) this.beyond.style.transform = `rotate(${a.toFixed(3)}rad) translateY(-81px)`; else this.goal.style.transform = `translate(${(Math.sin(a) * r).toFixed(1)}px, ${(-Math.cos(a) * r).toFixed(1)}px)`;
    this.way.style.transform = `rotate(${a.toFixed(3)}rad) scaleY(${Math.max(0, (end - (out ? 0 : 9)) / 100).toFixed(3)})`;
  }
}
