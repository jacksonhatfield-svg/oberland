// One window onto the map sheet: a canvas that shows the drawn squares, the frame, the lettering and the route, and that can
// be moved and zoomed. Squares are drawn for the exact scale the sheet rests at, so it is always sharp once it stops.
import { SQUARE } from './ink.js';
import { letter } from './names.js';

const EAST = 2631504, NORTH = 1162296; // Swiss grid coordinates of the map's north-west corner
const ROUTE = '#C8007A', PAPER = '#FAF8F1', INK = '#111111';
const REST = 0.0004, clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Kilometre lines over the map area. (x0, z0) is the ground at its top left corner. */
export function drawGrid(ctx, { x, y, w, h }, { x0, z0, s }) {
  ctx.lineWidth = 1; ctx.strokeStyle = 'rgba(17, 17, 17, 0.16)'; ctx.beginPath();
  for (let e = Math.ceil((x0 + EAST) / 1000) * 1000 - EAST - x0; e * s < w; e += 1000) { const u = Math.round(x + e * s) + 0.5; ctx.moveTo(u, y); ctx.lineTo(u, y + h); }
  for (let n = NORTH - z0 - Math.floor((NORTH - z0) / 1000) * 1000; n * s < h; n += 1000) { const v = Math.round(y + n * s) + 0.5; ctx.moveTo(x, v); ctx.lineTo(x + w, v); }
  ctx.stroke();
}
/** The double rule around a sheet, with Swiss grid kilometres in the margin. */
export function drawFrame(ctx, { x, y, w, h }, { x0, z0, s, figures = true, k = 1 }) {
  ctx.strokeStyle = INK; ctx.lineWidth = 1; ctx.strokeRect(x - 0.5, y - 0.5, w + 1, h + 1); ctx.lineWidth = 2; ctx.strokeRect(x - 6, y - 6, w + 12, h + 12); if (!figures) return;
  ctx.font = `400 ${Math.max(12, 13 * k)}px "Oberland Plate", sans-serif`; ctx.fillStyle = INK; ctx.textBaseline = 'middle'; ctx.textAlign = 'center';
  for (let e = Math.ceil((x0 + EAST) / 1000); (e * 1000 - EAST - x0) * s < w - 6; e++) ctx.fillText(e, x + (e * 1000 - EAST - x0) * s, y - 19);
  ctx.textAlign = 'right'; for (let n = Math.floor((NORTH - z0) / 1000); (NORTH - n * 1000 - z0) * s < h; n--) { const v = (NORTH - n * 1000 - z0) * s; if (v > 6) ctx.fillText(n, x - 11, y + v); }
}

/** A kilometre in four parts. */
export function drawScale(ctx, x, y, s, k = 1, metres = 1000) {
  const w = metres * s, q = w / 4; ctx.strokeStyle = ctx.fillStyle = INK; ctx.lineWidth = 1;
  ctx.fillStyle = '#fff'; ctx.fillRect(x, y, w, 6); ctx.fillStyle = INK; ctx.fillRect(x, y, q, 6); ctx.fillRect(x + q * 2, y, q, 6); ctx.strokeRect(x + 0.5, y + 0.5, w - 1, 5);
  ctx.font = `400 ${Math.max(14, 14 * k)}px "Oberland Plate", sans-serif`; ctx.textAlign = 'left'; ctx.textBaseline = 'middle'; ctx.fillText(metres >= 1000 ? `${metres / 1000} km` : `${metres} m`, x + w + 10, y + 3);
}

export class Sheet {
  /** `minor(s)` gives the contour interval; `only` filters the names; `onMove` runs after every redraw, to place things on top. */
  constructor(canvas, store, { minor = () => 40, only = null, onMove = null, frame = true, figures = true } = {}) {
    Object.assign(this, { canvas, store, minor, only, onMove, frame, figures }); this.ctx = canvas.getContext('2d', { alpha: false });
    this.cx = this.cz = 4096; this.s = 0.14; this.goal = null; this.visible = false; this.names = []; this.marks = []; this.avoid = []; this.route = this.aim = null; this.k = 1; this.box = { x: 0, y: 0, w: 1, h: 1 }; this.lettering = null; this.past = null; this.speed = [0, 0];
    store.views.add(this);
  }
  /** Size in CSS pixels, with the map area inside it. */
  resize(w, h, box, k = 1) {
    const px = Math.min(2, window.devicePixelRatio || 1); this.k = k; this.box = box;
    if (this.w !== w || this.h !== h || this.px !== px) { this.w = w; this.h = h; this.px = px; this.canvas.width = Math.round(w * px); this.canvas.height = Math.round(h * px); this.canvas.style.width = `${w}px`; this.canvas.style.height = `${h}px`; }
    this.lettering = null; this.limit(); this.invalidate();
  }
  get least() { return Math.max(this.box.w, this.box.h) / (this.store.size); }
  limit(o = this) { const size = this.store.size, a = this.box.w / 2 / o.s, b = this.box.h / 2 / o.s; o.s = clamp(o.s, this.least, 1); o.cx = clamp(o.cx, Math.min(a, size / 2), Math.max(size - a, size / 2)); o.cz = clamp(o.cz, Math.min(b, size / 2), Math.max(size - b, size / 2)); return o; }
  look(cx, cz, s) { this.goal = null; this.speed = [0, 0]; Object.assign(this, { cx, cz, s }); this.lettering = null; this.limit(); this.invalidate(); }
  /** Frame a set of [x, z, …] points, with room around them. */
  fit(points, room = 60, most = 0.36) {
    let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; for (let i = 0; i < points.length; i += 2) { a = Math.min(a, points[i]); c = Math.max(c, points[i]); b = Math.min(b, points[i + 1]); d = Math.max(d, points[i + 1]); }
    this.look((a + c) / 2, (b + d) / 2, Math.min(most, (this.box.w - room * 2) / Math.max(1, c - a), (this.box.h - room * 2) / Math.max(1, d - b)));
  }
  toScreen(x, z) { return [this.box.x + this.box.w / 2 + (x - this.cx) * this.s, this.box.y + this.box.h / 2 + (z - this.cz) * this.s]; }
  toWorld(u, v) { return [this.cx + (u - this.box.x - this.box.w / 2) / this.s, this.cz + (v - this.box.y - this.box.h / 2) / this.s]; }

  /** Ease to a new view. */
  glide(to) { const g = this.limit({ cx: this.cx, cz: this.cz, s: this.s, ...this.goal, ...to }); this.speed = [0, 0]; if (still()) return this.look(g.cx, g.cz, g.s); this.goal = g; this.invalidate(); }
  drag(du, dv) { this.goal = null; this.cx -= du / this.s; this.cz -= dv / this.s; this.limit(); this.invalidate(); }
  throwBy(u, v) { this.speed = still() ? [0, 0] : [u, v]; this.invalidate(); }
  /** Zoom by `f` keeping the ground under (u, v) where it is. */
  zoom(f, u = this.box.x + this.box.w / 2, v = this.box.y + this.box.h / 2) {
    const g = this.goal || this, s = clamp(g.s * f, this.least, 1), ox = (u - this.box.x - this.box.w / 2), oz = (v - this.box.y - this.box.h / 2);
    this.glide({ s, cx: g.cx + ox / g.s - ox / s, cz: g.cz + oz / g.s - oz / s });
  }

  invalidate() { if (this.visible && !this.raf) this.raf = requestAnimationFrame((t) => { this.raf = 0; this._frame(t); }); }
  show(on) { this.visible = on; if (on) this.invalidate(); else { cancelAnimationFrame(this.raf); this.raf = 0; this.goal = null; this.store.request(this, []); } }
  /** Have the squares of this view drawn before it is opened. */
  warm() { const want = []; this._squares(this.s * this.px, this.px, this.minor(this.s), want, false); this.store.request(this, want.filter((q) => !this.store.squares.has(q.key) || q.snow !== this.store.squares.get(q.key).snow)); }

  _frame(t) {
    const dt = Math.min(0.05, (t - (this.last || t)) / 1000) || 1 / 60; this.last = t; let moving = false;
    if (this.goal) {
      const g = this.goal, f = 1 - Math.exp(-17 * dt), s = Math.exp(Math.log(this.s) + Math.log(g.s / this.s) * f); this.cx += (g.cx - this.cx) * f; this.cz += (g.cz - this.cz) * f; this.s = s;
      if (Math.abs(g.s / s - 1) < REST * 4 && Math.hypot(g.cx - this.cx, g.cz - this.cz) * s < 0.3) { this.cx = g.cx; this.cz = g.cz; this.s = g.s; this.goal = null; } else moving = true;
    } else if (Math.hypot(...this.speed) > 12) { this.cx -= (this.speed[0] * dt) / this.s; this.cz -= (this.speed[1] * dt) / this.s; const e = Math.exp(-6 * dt); this.speed[0] *= e; this.speed[1] *= e; this.limit(); moving = true; }
    this.draw(); if (moving) this.invalidate(); else this.last = 0;
  }
  /** Draw every square of one scale that shows. Returns true if none is missing. */
  _squares(S, px, minor, want, paint) {
    const { ctx, box } = this, now = this.s * this.px, r = now / S, side = SQUARE * r, u0 = (box.x + box.w / 2) * this.px - this.cx * now, v0 = (box.y + box.h / 2) * this.px - this.cz * now, sharp = Math.abs(r - 1) < 1e-6, U = sharp ? Math.round(u0) : u0, V = sharp ? Math.round(v0) : v0;
    const last = Math.ceil((this.store.size * S) / SQUARE) - 1, a = Math.max(0, Math.floor((box.x * this.px - U) / side)), b = Math.min(last, Math.floor(((box.x + box.w) * this.px - U) / side)), c = Math.max(0, Math.floor((box.y * this.px - V) / side)), d = Math.min(last, Math.floor(((box.y + box.h) * this.px - V) / side));
    let whole = true; const missing = [];
    for (let ty = c; ty <= d; ty++) for (let tx = a; tx <= b; tx++) {
      const n = missing.length, bitmap = this.store.get(S, px, minor, tx, ty, want ? missing : null); if (!bitmap) whole = false;
      if (missing.length > n) missing[n].far = Math.hypot(tx - (a + b) / 2, ty - (c + d) / 2);
      if (paint && bitmap) ctx.drawImage(bitmap, U + tx * side, V + ty * side, side, side);
    }
    if (want) want.push(...missing.sort((p, q) => p.far - q.far));
    return whole;
  }
  draw() {
    const { ctx, box, px, s } = this, size = this.store.size, resting = !this.goal, minor = this.minor(resting ? s : this.goal.s), want = [];
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = PAPER; ctx.fillRect(0, 0, this.canvas.width, this.canvas.height);
    ctx.save(); ctx.beginPath(); ctx.rect(box.x * px, box.y * px, box.w * px, box.h * px); ctx.clip(); ctx.imageSmoothingQuality = 'medium';
    const S = s * px, aim = resting ? S : this.goal.s * px;
    if (this.past && this.past.S !== S) this._squares(this.past.S, px, this.past.minor, null, true);
    const whole = this._squares(aim, px, minor, want, true); if (whole && resting) this.past = { S, minor };
    this.store.request(this, want);

    ctx.setTransform(px, 0, 0, px, 0, 0); const [x0, z0] = this.toWorld(box.x, box.y), [ox, oz] = this.toScreen(0, 0);
    if (this.frame) drawGrid(ctx, box, { x0, z0, s });
    if (this.route) this._route(this.route, ox, oz);
    this._letter(ox, oz); if (this.aim) this._aim(this.aim, ox, oz); if (this.me) this._me(this.me, ox, oz); ctx.restore(); ctx.setTransform(px, 0, 0, px, 0, 0);
    if (this.frame) drawFrame(ctx, box, { x0, z0, s, figures: this.figures, k: this.k });
    this.onMove?.(this, whole, size);
  }
  _letter(ox, oz) {
    const { ctx, s } = this;
    if (!this.lettering || (!this.goal && this.lettering.s !== s)) this.lettering = { s, list: letter(ctx, this.names, s, this.store.size, { k: this.k, only: this.only, marks: this.marks, avoid: this.avoid }) };
    const f = s / this.lettering.s; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.lineJoin = 'round';
    for (const n of this.lettering.list) {
      const x = ox + n.x * f, y = oz + n.y * f; if (x < this.box.x - 200 || x > this.box.x + this.box.w + 200 || y < this.box.y - 200 || y > this.box.y + this.box.h + 200) continue;
      ctx.save(); ctx.translate(x, y); if (n.angle) ctx.rotate(n.angle); ctx.font = n.font; ctx.lineWidth = 4; ctx.strokeStyle = 'rgba(250, 248, 241, 0.9)'; ctx.fillStyle = n.kind === 'water' ? '#267FC7' : INK; ctx.strokeText(n.text, 0, 1); ctx.fillText(n.text, 0, 1); ctx.restore();
      if (n.mark) { const u = ox + n.mark[0] * f, v = oz + n.mark[1] * f; ctx.beginPath(); ctx.moveTo(u, v - 5.5); ctx.lineTo(u + 5, v + 3.5); ctx.lineTo(u - 5, v + 3.5); ctx.closePath(); ctx.lineWidth = 2; ctx.stroke(); ctx.fillStyle = INK; ctx.fill(); }
    }
  }
  /** Your line, in the one colour kept for it. `ends` puts a ring at the start and a dot at the finish. */
  _route({ points, width = 4, ends = false }, ox, oz) {
    if (points.length < 4) return; const { ctx, s } = this; ctx.beginPath(); ctx.moveTo(ox + points[0] * s, oz + points[1] * s);
    let u = points[0] * s, v = points[1] * s; for (let i = 2; i < points.length; i += 2) { const x = points[i] * s, y = points[i + 1] * s; if (i < points.length - 2 && Math.abs(x - u) + Math.abs(y - v) < 1.5) continue; ctx.lineTo(ox + x, oz + y); u = x; v = y; }
    ctx.lineCap = ctx.lineJoin = 'round'; ctx.strokeStyle = PAPER; ctx.lineWidth = width + 3; ctx.stroke(); ctx.strokeStyle = ROUTE; ctx.lineWidth = width; ctx.stroke();
    if (ends) for (const [i, fill] of [[0, '#fff'], [points.length - 2, ROUTE]]) { ctx.beginPath(); ctx.arc(ox + points[i] * s, oz + points[i + 1] * s, 7, 0, 7); ctx.fillStyle = fill; ctx.strokeStyle = fill === ROUTE ? '#fff' : ROUTE; ctx.lineWidth = 3; ctx.fill(); ctx.stroke(); }
  }
  /** The straight line from you to your checkpoint, and a ring round it; dashed while it is only being looked at. */
  _aim({ x, z, r = 11, set = true }, ox, oz) {
    const { ctx, s, me } = this, u = ox + x * s, v = oz + z * s; ctx.save(); ctx.lineCap = 'butt';
    if (me) { const a = ox + me.x * s, b = oz + me.z * s, d = Math.hypot(u - a, v - b); if (d > r) { ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(u - ((u - a) / d) * r, v - ((v - b) / d) * r); if (!set) ctx.setLineDash([6, 5]); ctx.strokeStyle = PAPER; ctx.lineWidth = 5; ctx.stroke(); ctx.strokeStyle = ROUTE; ctx.lineWidth = 2.4; ctx.stroke(); ctx.setLineDash([]); } }
    ctx.beginPath(); ctx.arc(u, v, r, 0, 7); ctx.fillStyle = 'rgba(255, 255, 255, 0.45)'; ctx.fill(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 6; ctx.stroke(); ctx.strokeStyle = ROUTE; ctx.lineWidth = 3; ctx.stroke(); ctx.restore();
  }
  _me({ x, z, yaw }, ox, oz) {
    const { ctx, s } = this; ctx.save(); ctx.translate(ox + x * s, oz + z * s); ctx.rotate(Math.atan2(Math.sin(yaw), -Math.cos(yaw)));
    ctx.beginPath(); ctx.moveTo(0, -14); ctx.lineTo(9.5, 10); ctx.lineTo(0, 5); ctx.lineTo(-9.5, 10); ctx.closePath(); ctx.lineJoin = 'round'; ctx.lineWidth = 4; ctx.strokeStyle = '#fff'; ctx.stroke(); ctx.fillStyle = ROUTE; ctx.fill(); ctx.restore();
  }
  dispose() { this.show(false); this.store.views.delete(this); }
}
