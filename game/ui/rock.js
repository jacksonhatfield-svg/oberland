// The thin line from a flyer to the nearest rock, with the distance at its end. It fades in below 25 m and is eased in
// direction, length and strength, so it can neither jump nor flicker.
import * as THREE from 'three';
import { Digits, el, points, put } from './dom.js';

const REACH = 25, RINGS = [4, 9, 16, REACH], WAYS = 12;
const a = new THREE.Vector3(), b = new THREE.Vector3();
const clamp = (v, lo, hi) => (v < lo ? lo : v > hi ? hi : v);

export class RockLine {
  constructor(host, game) {
    this.game = game; this.line = el('i', 'rock-line'); this.digits = new Digits(2); this.tag = el('div', 'rock-tag', this.digits.el, el('span', '', 'm'), (this.won = el('b'))); host.append(this.line, this.tag); this.reset();
  }
  reset() { this.near = REACH; this.shown = REACH; this.way = -1; this.wait = 0; this.angle = null; this._alpha(0); }
  /** Nearest contact around the flyer, from the heights; keeps its direction unless another is clearly closer. */
  _probe() {
    const { world, player: { pos } } = this.game, T = world.terrain, over = pos.y - T.height(pos.x, pos.z), found = (i) => {
      const dx = Math.sin((i / WAYS) * 6.2832), dz = Math.cos((i / WAYS) * 6.2832); let last = over, at = 0;
      for (const r of RINGS) { const c = pos.y - T.height(pos.x + dx * r, pos.z + dz * r); if (c < 0) return at + ((r - at) * last) / (last - c); last = c; at = r; }
      return REACH;
    };
    let best = REACH, way = -1; for (let i = 0; i < WAYS; i++) { const d = found(i) * (i === this.way ? 0.8 : 1); if (d < best) { best = d; way = i; } }
    if (over < best * 0.8) { best = over; way = WAYS; } else if (way === this.way && way >= 0) best = Math.min(REACH, best / 0.8);
    if (way >= 0) this.way = way; this.near = way < 0 ? REACH : best;
  }
  _alpha(v) { const s = v < 0.02 ? '0' : v.toFixed(2); if (s !== this._a) { this._a = s; this.line.style.opacity = this.tag.style.opacity = s; } }
  update(dt) {
    const g = this.game, p = g.player, flying = p.mode === 'fly' && p.stun <= 0 && (p.flyTime ?? 9) > 1.5;
    if (!flying) { if (this._a !== '0') { this.shown += (REACH + 2 - this.shown) * (1 - Math.exp(-10 * dt)); this._alpha(clamp((REACH - this.shown) / 7, 0, 1)); } return; }
    if ((this.wait -= dt) <= 0) { this.wait = 0.05; this._probe(); }
    this.shown += (this.near - this.shown) * (1 - Math.exp(-7 * dt)); const alpha = clamp((REACH - this.shown) / 7, 0, 1); this._alpha(alpha); if (alpha < 0.02 || this.way < 0) return;
    // the direction on screen comes from the camera; the length is only a hint of the distance, so it never sweeps the picture
    const cam = g.chase.camera, from = (g.view || p).pos, t = (this.way / WAYS) * 6.2832, down = this.way === WAYS; a.copy(from).y += 0.3; b.copy(a); if (down) b.y -= 5; else { b.x += Math.sin(t) * 5; b.z += Math.cos(t) * 5; }
    a.project(cam); b.project(cam); if (a.z > 1) return; const w = innerWidth, h = innerHeight, x = (a.x * 0.5 + 0.5) * w, y = (0.5 - a.y * 0.5) * h, want = Math.atan2((a.y - b.y) * h, (b.x - a.x) * w);
    this.angle = this.angle == null ? want : this.angle + Math.atan2(Math.sin(want - this.angle), Math.cos(want - this.angle)) * (1 - Math.exp(-8 * dt));
    const c = Math.cos(this.angle), s = Math.sin(this.angle), start = Math.min(w, h) * 0.085, len = 26 + this.shown * 3.2, tx = x + c * (start + len + 26), ty = y + s * (start + len + 18);
    this.line.style.transform = `translate(${(x + c * start).toFixed(1)}px, ${(y + s * start).toFixed(1)}px) rotate(${this.angle.toFixed(3)}rad) scaleX(${(len / 100).toFixed(3)})`;
    this.tag.style.transform = `translate(${clamp(tx, 34, w - 34).toFixed(1)}px, ${clamp(ty, 20, h - 20).toFixed(1)}px) translate(-50%, -50%)`; this.digits.set(this.shown); const won = p.skimT > 0 ? Math.round(p.skimmed / 10) * 10 : 0; if (won !== this._won) { this._won = won; put(this.won, won ? `+${points(won)}` : ''); }
  }
}
