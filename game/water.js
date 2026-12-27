// The valley's water: the glacial river inside its surveyed banks, streams in their beds, and falls that leave the rock and drift away as spray.
import * as THREE from 'three';
import { patchLit } from './lighting.js';
import { Kit, kitMaterial, ROCK } from './kit.js';
import { batch } from './horizon.js';
import { ORDER } from './terrain.js';
import { crossings } from './crossings.js';
import { laid, nearWay } from './ways.js';

const G = 9.81, VT = 34; // gravity, and the terminal speed of a falling curtain of water
const MIN_FALL = 25, BIG_FALLS = 24;
const WIDE = { 'Weisse Lütschine': 4.6, 'Sefinen-Lütschine': 2.6, Sousbach: 1.9, Trümmelbach: 1.7, Staubbach: 1.5, Mürrenbach: 1.4, Schiltbach: 1.4 };
const SHORE = 2.8, PIECE = 48; // metres of gravel on either side of the river, and rows of water culled as one
const smooth = THREE.MathUtils.smoothstep;
/** Buffer geometry from plain arrays: { name: [numbers, per vertex] }. */
const geometry = (attrs, idx) => { const g = new THREE.BufferGeometry(); for (const k in attrs) g.setAttribute(k, new THREE.Float32BufferAttribute(...attrs[k])); g.setIndex(idx); return g; };
/** See-through sheets have no inside to draw first: once is enough. */
const sheet = (params) => { const m = new THREE.MeshStandardMaterial({ metalness: 0, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...params }); m.forceSinglePass = true; return m; };
let seed = 7; const rand = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; }; // the same boulders every visit

// Water lies almost on the ground, which is drawn more coarsely with distance: sliding it along the line of sight keeps its place on screen and wins the depth test.
const PULL = /* glsl */ 'vec3 pullToCam( vec3 p, float a ) { vec3 d = cameraPosition - p; float l = max( length( d ), 0.01 ); return p + d / l * min( a + l * 0.007, l * 0.3 ); }\n';
// Primary bow at 42 degrees from the point opposite the sun, red outside. x: cosine of the angle between the view ray and that point.
const BOW = /* glsl */ `
vec3 bow( vec3 ray ) { float a = acos( clamp( dot( ray, -uSunDir ), -1.0, 1.0 ) ) * 57.29578;
  vec3 d = ( vec3( a ) - vec3( 42.3, 41.5, 40.7 ) ) / vec3( 0.55, 0.5, 0.6 ); return exp( -d * d ) + 0.10 * step( a, 40.6 ); }
`;

export class Water {
  constructor(data, terrain) {
    this.group = new THREE.Group(); this.terrain = terrain; this.falls = [];
    this.outlines = data.features.water.filter((w) => w.poly && (w.c === 'river' || w.c === 'stream')).map((w) => ({ p: w.p, box: new THREE.Box2().setFromPoints(w.p.map(([x, z]) => new THREE.Vector2(x, z))) }));
    const ribbon = [], rocks = [], veil = [];
    for (const w of data.features.water) if (!w.poly) this._stream(w, ribbon, rocks, veil);
    for (const w of laid.streams) this._brook(w, ribbon, rocks);
    this.falls.sort((a, b) => b.drop - a.drop); this.falls = this.falls.slice(0, BIG_FALLS);
    for (const f of this.falls) if (f.drop > 60) for (let i = 0; i < 16; i++) { // what the water has brought down with it
      const a = rand() * 6.283, d = 2.5 + rand() * (5 + f.wide * 4), x = f.x + Math.cos(a) * d, z = f.z + Math.sin(a) * d; if (terrain.inside(x, z, 4) && terrain.height(x, z) < f.y + 5 && !nearWay(laid.streams, x, z, 2.4).way) rocks.push([x, terrain.height(x, z), z, 0.3 + rand() ** 3 * 1.8]);
    }
    this.crossings = crossings(terrain); terrain.grass?.keepBare(this.crossings.plots);
    this._addRibbon(ribbon); this._addRocks(rocks); this._addVeils(veil); this._addWetRock(); this._addSpray(); this._addPonds(data.features.water);
  }

  /** True inside the outline of a surveyed river or stream. */
  inRiver(x, z) {
    for (const { p, box } of this.outlines) {
      if (x < box.min.x || x > box.max.x || z < box.min.y || z > box.max.y) continue; let inside = false;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) if ((p[i][1] > z) !== (p[j][1] > z) && x < (p[j][0] - p[i][0]) * (z - p[i][1]) / (p[j][1] - p[i][1]) + p[i][0]) inside = !inside;
      if (inside) return true;
    }
    return false;
  }

  /** Half-width of the surveyed river at (x, z), measured across the flow; null where there is no outline. */
  _banks(x, z, nx, nz) {
    for (const { p, box } of this.outlines) {
      if (x < box.min.x || x > box.max.x || z < box.min.y || z > box.max.y) continue;
      let l = 1e9, r = 1e9, hits = 0;
      for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
        const ax = p[j][0] - x, az = p[j][1] - z, bx = p[i][0] - x, bz = p[i][1] - z, a = ax * nz - az * nx, b = bx * nz - bz * nx; // signed distance of both ends from the cross-line
        if ((a > 0) === (b > 0)) continue;
        const f = a / (a - b), t = (ax + (bx - ax) * f) * nx + (az + (bz - az) * f) * nz; if (t > 0) { hits++; r = Math.min(r, t); } else l = Math.min(l, -t);
      }
      if (hits % 2 && l < 45 && r < 45) return [l, r];
    }
    return null;
  }

  _stream(w, ribbon, rocks, veil) {
    const T = this.terrain, half = WIDE[w.n] || (w.n ? 1.15 : 0.8), river = half > 2.2, raw = [];
    for (let i = 1; i < w.p.length; i++) {
      const [ax, az] = w.p[i - 1], [bx, bz] = w.p[i], n = Math.max(1, Math.round(Math.hypot(bx - ax, bz - az)));
      for (let s = i === 1 ? 0 : 1; s <= n; s++) { const x = ax + (bx - ax) * s / n, z = az + (bz - az) * s / n; if (T.inside(x, z, 6)) raw.push({ x, z, y: T.height(x, z) }); }
    }
    if (raw.length < 4) return;
    if (raw[0].y < raw[raw.length - 1].y) raw.reverse();
    const n = raw.length, gap = new Uint8Array(n);
    // free falls: runs steeper than about 56 degrees, ending where the ground flattens out again
    for (let i = 0; i < n - 4; i++) {
      const drop = (a, b) => raw[Math.max(0, a)].y - raw[Math.min(n - 1, b)].y;
      if (drop(i, i + 4) < 6) continue;
      let e = i + 4; while (e < n - 1 && drop(e, e + 5) > 4.5) e++;
      const total = raw[i].y - raw[e].y;
      if (total >= MIN_FALL && Math.hypot(raw[e].x - raw[i].x, raw[e].z - raw[i].z) > 2) { this._fall(w, raw[i], raw[e], half, veil); for (let k = i + 1; k < e; k++) gap[k] = 1; }
      i = e;
    }
    // walk down the line, a row of points every few metres of water
    const own = laid.streams.find((s) => s.name === w.n); let rows = [], tau = rand() * 50, since = 99, prev = null, foot = -1e4; const step = 3.5;
    const flush = () => { if (rows.length > 2) this._ribbon(rows, river, ribbon, rocks); rows = []; prev = null; since = 99; };
    for (let i = 0; i < n; i++) {
      if (gap[i]) { flush(); foot = i; continue; }
      const q = raw[i]; if (T.groomed(q.x, q.z) > 0.2) { flush(); continue; } // under a piste it runs in a pipe
      if (own && nearWay([own], q.x, q.z, 7).way) break; // from here on it has a bed
      if (prev) since = Math.hypot(q.x - prev.x, q.z - prev.z, q.y - prev.y);
      if (since < step && i < n - 1) continue;
      const a = raw[Math.max(0, i - 3)], b = raw[Math.min(n - 1, i + 3)], l = Math.hypot(b.x - a.x, b.z - a.z) || 1, nx = -(b.z - a.z) / l, nz = (b.x - a.x) / l, bank = this._banks(q.x, q.z, nx, nz);
      const slope = Math.max(0, a.y - b.y) / l; if (prev) tau += since / Math.min(8, 0.9 + 7 * Math.sqrt(slope));
      rows.push({ x: q.x, z: q.z, y: q.y, nx, nz, l: bank ? bank[0] : half, r: bank ? bank[1] : half, tau, foam: Math.min(1, smooth(slope, river ? 0.012 : 0.12, river ? 0.10 : 0.9) + Math.exp((foot - i) / 14)) }); prev = q;
    }
    flush();
  }

  /** A stream with a bed of its own (game/ways.js): level water between its banks, from the pool under its fall to the river, white where it drops and round every stone. */
  _brook(w, out, rocks) {
    const T = this.terrain, rows = [], { pool } = w, DEPTH = 0.3;
    if (pool) { const dx = w.x[0] - pool.x, dz = w.z[0] - pool.z, l = Math.hypot(dx, dz) || 1, tx = dx / l, tz = dz / l; for (let t = -pool.r + 0.4; t < Math.min(l, pool.r - 0.8); t += 0.8) { const c = Math.sqrt(pool.r * pool.r - t * t); rows.push({ x: pool.x + tx * t, z: pool.z + tz * t, tx, tz, y: pool.y, half: c + 0.5, foam: 0.75 - 0.09 * (t + pool.r), pool: true }); } }
    let low = pool ? pool.y : Infinity; for (let k = 0; k < w.n; k++) {
      const x = w.x[k], z = w.z[k], tx = w.tx[k], tz = w.tz[k]; low = Math.min(low, w.y[k] + DEPTH); const a = Math.max(0, k - 2), b = Math.min(w.n - 1, k + 2), drop = Math.max(0, (w.y[a] - w.y[b]) / ((b - a) * w.gap));
      if (pool && Math.hypot(x - pool.x, z - pool.z) < pool.r - 0.6) continue; rows.push({ x, z, tx, tz, y: Math.max(low, w.mouth ? w.mouth + 0.02 : -1e9), half: w.water + 0.35, foam: Math.min(1, 0.1 + smooth(drop, 0.03, 0.34) * (0.45 + 0.5 * Math.abs(Math.sin(k * 0.83 + Math.sin(k * 0.31) * 2)))) }); // it drops from step to step
    }
    for (let i = 1, m = rows.length; i < m; i++) { // where the pool runs over its lip the sheet narrows over a few metres, and never climbs
      rows[i].y = Math.min(rows[i].y, rows[i - 1].y); rows[i].half = Math.min(rows[i].half, rows[i - 1].half + 1.6); }
    // the sheet ends where the ground comes up through it, found on either side and evened out along the bank
    for (const [key, side] of [['l', -1], ['r', 1]]) { const reach = rows.map((r) => { const most = r.pool ? r.half + 1.5 : 2.1; let o = 0.3; while (o < most && T.height(r.x - r.tz * o * side, r.z + r.tx * o * side) < r.y - 0.02) o += 0.1; return o; }); rows.forEach((r, i) => { const a = reach[Math.max(0, i - 1)], b = reach[Math.min(rows.length - 1, i + 1)]; r[key] = (a + 2 * reach[i] + b) / 4 + 0.12; }); }
    const cols = [-2, -1, -0.6, -0.2, 0.2, 0.6, 1, 2], nc = cols.length, foam = rows.map((r) => cols.map(() => r.foam)), BANK = 1.5, v = new THREE.Vector3(), fall = pool && this.falls.find((f) => Math.hypot(f.x - pool.x, f.z - pool.z) < 12); let tau = 0;
    if (fall) rows.forEach((r, i) => cols.forEach((u, c) => { if (r.pool) foam[i][c] = 0.12 + 1.2 * Math.exp(-(Math.hypot(r.x - r.tz * u * r.half - fall.x, r.z + r.tx * u * r.half - fall.z) / 3.4)); })); // it boils where the fall comes down and calms towards the lip
    rows.forEach((r, i) => { if (r.pool) return;
      for (const side of [-1, 1]) for (let q = 0; q < 2; q++) if (rand() < 0.62) { const o = side * ((side < 0 ? r.l : r.r) - 0.2 + rand() ** 1.5 * 1.3), x = r.x - r.tz * o + (rand() - 0.5) * 1.6, z = r.z + r.tx * o + (rand() - 0.5) * 1.6, s = 0.13 + rand() ** 3 * 0.47; rocks.push([x, T.height(x, z) - s * 0.18, z, s]); } // stones that hold the banks
      if (rand() < 0.4 && i > 2 && i < rows.length - 4) { const c = 2 + (rand() * 4 | 0), o = cols[c] * Math.min(r.l, r.r), s = 0.2 + rand() ** 2 * 0.4; rocks.push([r.x - r.tz * o, r.y - s * 0.2, r.z + r.tx * o, s]); for (let k = 0; k < 3; k++) foam[i + k][c] = Math.min(1.3, foam[i + k][c] + 0.7 - k * 0.2); } });
    if (pool) for (let i = 0; i < 22; i++) { const a = rand() * 6.283, d = pool.r + (rand() - 0.35) * 1.6, x = pool.x + Math.cos(a) * d, z = pool.z + Math.sin(a) * d; if (Math.hypot(x - w.x[1], z - w.z[1]) > 3 && T.height(x, z) < pool.y + 1.2) { const s = 0.25 + rand() ** 2 * 0.8; rocks.push([x, Math.max(T.height(x, z), pool.y - 0.3), z, s]); } }
    for (let from = 0; from < rows.length - 1; from += PIECE) {
      const pos = [], nrm = [], flow = [], deep = [], idx = [], to = Math.min(rows.length - 1, from + PIECE);
      for (let i = from; i <= to; i++) {
        const r = rows[i], q = rows[Math.max(0, i - 1)], l = Math.hypot(r.x - q.x, r.y - q.y, r.z - q.z); if (i > from) tau += l / (r.pool ? 0.7 : Math.min(4.5, 1 + 6 * Math.sqrt(Math.max(0, q.y - r.y) / Math.max(0.5, l)))); const e = rows[Math.min(rows.length - 1, i + 1)], fall = Math.hypot(e.x - q.x, e.z - q.z) || 1, down = (q.y - e.y) / fall;
        cols.forEach((u, c) => { const half = u < 0 ? r.l : r.r, o = Math.abs(u) > 1 ? Math.sign(u) * (half + BANK) : u * half, x = r.x - r.tz * o, z = r.z + r.tx * o, g = T.height(x, z), k = Math.abs(u) > 1 ? 1 + BANK / half : 1; pos.push(x, Math.abs(u) > 1 ? Math.min(g + 0.05, r.y + 0.9) : Math.min(Math.max(r.y, g + 0.03), r.y + 0.3), z); v.set(r.tx * down, 1, r.tz * down).normalize(); nrm.push(v.x, v.y, v.z); deep.push(r.y - g); flow.push(Math.abs(u) > 1 ? Math.sign(u) * k : u, tau, -half, foam[i][c]);
          if (i > from && c) { const b = pos.length / 3 - 1; idx.push(b - nc - 1, b - nc, b - 1, b - nc, b, b - 1); } });
      }
      out.push({ geo: geometry({ position: [pos, 3], normal: [nrm, 3], aFlow: [flow, 4], aDeep: [deep, 1] }, idx), range: 1200 });
    }
  }

  _ribbon(rows, river, out, rocks) {
    const T = this.terrain, m = rows.length, avg = (k, r) => rows.map((_, i) => { let s = 0, c = 0; for (let j = Math.max(0, i - r); j <= Math.min(m - 1, i + r); j++) { s += rows[j][k]; c++; } return s / c; });
    if (river) {
      // level across the flow: take the lowest ground of each cross-section, then smooth it down the river
      for (const r of rows) for (let u = -0.8; u <= 0.81; u += 0.4) { const o = u < 0 ? u * r.l : u * r.r; r.y = Math.min(r.y, T.height(r.x + r.nx * o, r.z + r.nz * o)); }
      const y = avg('y', 3), l = avg('l', 7), rr = avg('r', 7), wl = avg('l', 40), wr = avg('r', 40); let low = Infinity; rows.forEach((r, i) => { low = Math.min(low, y[i]); r.y = low; r.l = l[i] + 0.4; r.r = rr[i] + 0.4; r.wide = (wl[i] + wr[i]) / 2; });
    }
    const cols = river ? [-2, -1, -0.66, -0.3, 0, 0.3, 0.66, 1, 2] : [-1, 1], nc = cols.length, foam = rows.map((r) => cols.map(() => r.foam)); // two half-widths out stands for the top of the bank
    const across = (r, u) => (Math.abs(u) > 1 ? Math.sign(u) * ((u < 0 ? r.l : r.r) + SHORE) : u * (u < 0 ? r.l : r.r));
    if (river) for (let i = 4; i < m - 8; i++) {
      for (const side of [-1, 1]) for (let k = 0; k < 2; k++) if (rand() < 0.55) { // stones along both banks, a few of them large
        const r = rows[i], o = side * ((side < 0 ? r.l : r.r) + (rand() - 0.35) * SHORE * 0.8), x = r.x + r.nx * o + (rand() - 0.5) * 3, z = r.z + r.nz * o + (rand() - 0.5) * 3, y = T.height(x, z); if (y < r.y + 1.6) rocks.push([x, Math.max(y, r.y), z, 0.14 + rand() ** 4 * 1.0]);
      }
      if (rand() > 0.22 + rows[i].foam * 0.3) continue; // boulders, each trailing white water
      const c = 2 + Math.floor(rand() * (nc - 4)), r = rows[i], o = across(r, cols[c] + (rand() - 0.5) * 0.2), s = 0.35 + rand() ** 2 * 1.3;
      rocks.push([r.x + r.nx * o, r.y + 0.1, r.z + r.nz * o, s]);
      for (let k = 0; k < 4; k++) foam[i + k][c] = Math.min(1.3, foam[i + k][c] + s * (1 - k / 4));
    }
    const v = new THREE.Vector3();
    for (let from = 0; from < m - 1; from += PIECE) {
      const pos = [], nrm = [], flow = [], deep = [], idx = [], to = Math.min(m - 1, from + PIECE);
      for (let i = from; i <= to; i++) {
        const r = rows[i]; T.normal(r.x, r.z, v, 3); if (river) v.set(0, 1, 0);
        cols.forEach((u, c) => {
          const o = across(r, u), x = r.x + r.nx * o, z = r.z + r.nz * o, g = T.height(x, z), y = !river ? r.y + THREE.MathUtils.clamp(g - r.y, -0.5, 0.25) + 0.08 : Math.max(r.y + 0.12, g + 0.08), half = r.wide || (r.l + r.r) / 2;
          pos.push(x, y, z); nrm.push(v.x, v.y, v.z); deep.push(river ? r.y + 0.12 - g : 1); flow.push(Math.abs(u) > 1 ? Math.sign(u) * (1 + SHORE / half) : u, r.tau, half, foam[i][c] * smooth(Math.min(i, m - 1 - i), -1, 2));
          if (i > from && c) { const b = pos.length / 3 - 1; idx.push(b - nc - 1, b - nc, b - 1, b - nc, b, b - 1); }
        });
      }
      out.push({ geo: geometry({ position: [pos, 3], normal: [nrm, 3], aFlow: [flow, 4], aDeep: [deep, 1] }, idx), range: rows[from].l * 1400 }); // beyond that it is thinner than a pixel
    }
  }

  /** A fall from `lip` to `foot`: the path a sheet of water takes, never inside the rock. */
  _fall(w, lip, foot, half, veil) {
    const T = this.terrain, dir = new THREE.Vector2(foot.x - lip.x, foot.z - lip.z), reach = dir.length(); dir.divideScalar(reach);
    const drop = lip.y - foot.y, wide = half * (drop > 100 ? 1.3 : 1), v0 = 1.6 + Math.min(1.6, drop / 100), rock = (s) => { let h = -1e9; for (const l of [-2, 0, 2]) h = Math.max(h, T.height(lip.x + dir.x * s - dir.y * l, lip.z + dir.y * s + dir.x * l)); return h; };
    const rows = Math.max(8, Math.round(drop / 3.6)), fly = []; let s = 0;
    for (let i = 0; i <= rows; i++) {
      const fallen = drop * (i / rows) ** 1.25, y = lip.y - fallen, t = VT / G * Math.acosh(Math.exp(Math.min(30, G * fallen / (VT * VT))));
      while (s < reach + 12 && rock(s + 0.8) > y) s += 0.4;
      s = Math.max(s, v0 * Math.min(t, 3.2) * (1 - Math.exp(-t)));
      fly.push({ s, y: y + 0.25, t, fallen });
    }
    // a ledge lower down cannot bend falling water sideways: swing the whole curtain out early enough to clear it
    for (let i = rows - 1, need = s; i > 0; i--) { need -= 0.13 * (fly[i + 1].fallen - fly[i].fallen); need = Math.max(need, fly[i].s); fly[i].s += (need - fly[i].s) * (1 - Math.exp(-1.2 * fly[i].t)); }
    const path = fly.map((q) => [lip.x + dir.x * q.s, q.y, lip.z + dir.y * q.s, q.t, q.fallen]);
    const end = path[rows]; for (const k of [4, 9]) path.push([end[0], end[1] - k, end[2], end[3] + k / 30, end[4] + k]); // on into the ground, which cuts it off cleanly
    const fall = { x: end[0], y: T.height(end[0], end[2]), z: end[2], drop, name: w.n, lip: { x: lip.x, y: lip.y, z: lip.z }, dir: { x: dir.x, z: dir.y }, wide, reach: s };
    this.falls.push(fall);
    // three layers that always face the viewer: the falling water, a broad thin curtain, and drifting spray
    const seed = rand() * 60, nc = 3, pos = [], at = [], shape = [], idx = [];
    for (const [layer, wMul, grow] of drop > 60 ? [[0, 1, 0.015], [1, 1.5, 0.028], [2, 1.5, 0.042]] : [[0, 1, 0.02], [1, 1.5, 0.035]]) {
      const base = pos.length / 3;
      path.forEach(([x, y, z, t, fallen], i) => {
        const hw = wide * wMul + fallen * grow * (0.75 + 0.25 * wide);
        for (let c = 0; c < nc; c++) { pos.push(x, y, z); at.push(c / (nc - 1) * 2 - 1, t, fallen, drop); shape.push(hw, layer, seed + layer * 17, 0); }
        if (i) for (let c = 0; c < nc - 1; c++) { const a = base + (i - 1) * nc + c; idx.push(a, a + nc, a + 1, a + 1, a + nc, a + nc + 1); }
      });
    }
    veil.push({ geo: geometry({ position: [pos, 3], normal: [new Float32Array(pos.length).fill(0.577), 3], aFall: [at, 4], aShape: [shape, 4] }, idx), range: drop * 70 });
  }

  _addRibbon(parts) {
    const mat = patchLit(sheet({ roughness: 0.15 }), {
      key: 'water', vertexPars: `attribute vec4 aFlow; attribute float aDeep; varying vec4 vFlow; varying float vDepth;\n${PULL}`, vertex: 'vFlow = aFlow; vDepth = aDeep; transformed = pullToCam( transformed, 0.02 );',
      fragmentPars: 'varying vec4 vFlow; varying float vDepth; float wWhite; float wRough; vec2 wTilt;',
      fragmentColor: /* glsl */ `
        { // the texture moves with travel time, so patterns stretch where the river runs fast and bunch up where it slows; a half-width below nothing marks a brook in a bed of its own
          float brook = step( vFlow.z, 0.0 ), hw = max( abs( vFlow.z ), 0.3 ), big = max( brook, smoothstep( 1.9, 3.2, hw ) ), fine = mix( mix( 2.6, 1.0, big ), 2.0, brook ), x = vFlow.x * hw * fine, q = ( vFlow.y - uTime ) * fine, rush = clamp( vFlow.w, 0.0, 1.3 );
          float a = texture2D( uNoise, vec2( x * 0.35, q * 0.4 ) / 256.0 ).r; vec2 pb = vec2( x * mix( 2.1, 3.0, big ) + a * 3.0, q * mix( 2.2, 1.2, big ) + a * 2.0 ) / 256.0; float b = texture2D( uNoise, pb ).g;
          float c = texture2D( uFbm, vec2( x * 3.2 + b * 1.5, q * 2.8 - a ) / 64.0 ).r, still = texture2D( uNoise, vWPos.xz * 0.45 * fine / 256.0 ).b; // waves that stand behind stones on the bed
          wTilt = vec2( texture2D( uNoise, pb + vec2( 0.0035, 0.0 ) ).g - b, texture2D( uNoise, pb + vec2( 0.0, 0.0035 ) ).g - b );
          // foam: fine lace, gathered into patches by the slow noise and by whatever stands in the current
          float edge = 1.0 - abs( vFlow.x ), patchy = clamp( rush * 0.95 + ( a * 0.6 + still * 0.4 - mix( 0.62, 0.54, big ) ) * 1.5, 0.0, 1.0 );
          wWhite = patchy * smoothstep( 0.62 - 0.34 * patchy, 1.0 - 0.25 * patchy, b * 0.55 + c * 0.45 + 0.06 );
          float in_ = edge * hw - max( mix( 0.10, 0.04, brook ) - vDepth, 0.0 ) * 9.0 + ( still - 0.5 ) * mix( 1.0, 0.45, brook ), wet = smoothstep( 0.0, mix( 0.22, 0.12, brook ), in_ ), deep = mix( smoothstep( 0.1, 2.4, in_ ), smoothstep( 0.25, 1.6, vDepth ) * 0.8, brook ); // metres in from the water's edge, less where a bar of gravel rises
          wWhite = clamp( wWhite * mix( 1.0, wet, big ) + big * mix( 0.55, 0.16, brook ) * smoothstep( 0.45, 0.10, abs( in_ - 0.15 ) ) * step( 0.52, c ), 0.0, 1.0 );
          vec3 milky = mix( vec3( 0.085, 0.140, 0.135 ), vec3( 0.17, 0.245, 0.235 ), a * 0.6 + 0.4 * c ), clear = vec3( 0.055, 0.075, 0.07 ) * ( 0.7 + 0.6 * b );
          wRough = mix( 0.1, 0.75, wWhite );
          if ( big > 0.5 ) { // cobbles on the bank and on the bed, which the cold water shows for a stride or two; ice along the edge in winter
            float s1 = vnoise( vWPos.xz * 2.3 ), s2 = vnoise( vWPos.zx * 5.7 + 9.0 ), pebble = s1 * 0.6 + s2 * 0.4;
            vec3 bed = mix( vec3( 0.040, 0.039, 0.036 ), vec3( 0.170, 0.163, 0.150 ), smoothstep( 0.25, 0.75, pebble ) ) * ( 0.75 + 0.5 * vnoise( floor( vWPos.xz * 3.1 ) ) ) * mix( 1.0, 0.35 + 1.3 * texture2D( uFbm, vWPos.xz * 5.0 / 64.0 ).r, brook );
            float damp = smoothstep( -1.0, 0.0, in_ ), cold = smoothstep( uSnowLine - 420.0, uSnowLine - 60.0, vWPos.y );
            vec3 water = mix( bed * vec3( 0.42, 0.62, 0.60 ), milky, deep ), ground = bed * mix( 1.0, 0.5, damp );
            float ice = cold * smoothstep( 1.5, 0.9, in_ + ( pebble - 0.5 ) * 1.6 ), shore = mix( smoothstep( -${SHORE.toFixed(1)}, -${(SHORE * 0.45).toFixed(2)}, in_ + ( pebble - 0.6 ) * 2.2 ), smoothstep( -2.4, -0.9, in_ + ( pebble - 0.6 ) * 1.6 ) * step( abs( vFlow.x ) * hw, hw + 1.45 ), brook );
            diffuseColor.rgb = mix( mix( ground, water, wet ), vec3( 0.80, 0.85, 0.88 ), wWhite ); diffuseColor.rgb = mix( diffuseColor.rgb, mix( vec3( 0.52, 0.66, 0.70 ), vec3( 0.86, 0.89, 0.93 ), smoothstep( 1.0, 0.0, in_ ) ), ice );
            wRough = mix( mix( 0.95 - 0.45 * damp, mix( 0.17, 0.7, wWhite ), wet ), 0.45, ice ); wTilt *= wet * ( 1.0 - ice );
            diffuseColor.a = shore * mix( mix( 0.92, 0.95, wet ), 1.0, ice );
          } else {
            diffuseColor.rgb = mix( clear, vec3( 0.78, 0.83, 0.85 ), wWhite ); float snowy = smoothstep( uSnowLine - 100.0, uSnowLine + 200.0, vWPos.y );
            diffuseColor.a = smoothstep( 0.0, 0.75, edge - ( 0.25 + 0.35 * snowy ) * ( still - 0.35 ) ) * mix( 0.70, 0.85, wWhite );
          } }`,
      fragmentRough: 'roughnessFactor = wRough;',
      fragmentNormal: '{ vec3 wn = vWNrm + vec3( wTilt.x, 0.0, wTilt.y ) * 0.4 * smoothstep( 900.0, 60.0, distance( vWPos, cameraPosition ) ); normal = normalize( mat3( viewMatrix ) * wn ); }',
    });
    this.group.add(batch(this.terrain, parts, mat, { order: 1 }));
  }

  /** River boulders and the stones of the banks: squashed, dented balls, grouped so that far reaches are culled. */
  _addRocks(rocks) {
    if (!rocks.length) return;
    const balls = [0, 1].map((d) => new THREE.IcosahedronGeometry(1, d).attributes.position), parts = []; // pebbles make do with fewer sides
    for (let o = 0; o < rocks.length; o += 90) {
      const k = new Kit(), v = new THREE.Vector3(); k.mat(ROCK, 0x6f6c66, { rough: 0.85 });
      for (const [x, y, z, s] of rocks.slice(o, o + 90)) {
        const ball = balls[s > 0.26 ? 1 : 0], f = rand() * 40, sx = s * (0.8 + rand() * 0.6), sy = s * 0.75; k.at(x, y, z, rand() * 6);
        for (let i = 0; i < ball.count; i++) { v.fromBufferAttribute(ball, i); const d = 1 + 0.16 * Math.sin(v.x * 3.1 + f) + 0.13 * Math.sin(v.y * 4.3 + f * 1.7) + 0.12 * Math.sin(v.z * 3.7 - f); const nx = v.x / sx, ny = v.y / sy, nz = v.z / s, l = Math.hypot(nx, ny, nz); k.i.push(k._vert(v.x * d * sx, v.y * d * sy, v.z * d * s, nx / l, ny / l, nz / l)); }
      }
      parts.push({ geo: k.build(), range: 600 });
    }
    parts.push(...this.crossings.parts);
    this.group.add(batch(this.terrain, parts, kitMaterial(), { order: ORDER.houses, cast: true }));
  }

  _addVeils(parts) {
    const mat = patchLit(sheet({ roughness: 1 }), {
      key: 'veil', vertexPars: `attribute vec4 aFall; attribute vec4 aShape; varying vec4 vFall; varying vec3 vShape;\n${PULL}`,
      vertex: /* glsl */ `
        { vFall = aFall; vShape = aShape.xyz; float t = aFall.y, loose = aFall.z / 100.0, layer = aShape.y;
          vec3 toCam = cameraPosition - position; vec2 side = vec2( toCam.z, -toCam.x ); side /= max( length( side ), 0.01 );
          // gusts are carried down with the water: slow swings near the top, wide ones near the foot
          float gust = sin( uTime * 0.55 - t * 1.1 + aShape.z ) * 0.6 + sin( uTime * 0.21 - t * 0.5 ) + 0.35 * sin( uTime * 1.3 - t * 2.4 );
          float amp = pow( loose, 1.5 ) * ( 0.9 + 1.3 * layer );
          transformed.xz += side * aFall.x * aShape.x + vec2( 0.45, 0.9 ) * gust * amp; transformed = pullToCam( transformed, 0.3 ); }`,
      fragmentPars: `varying vec4 vFall; varying vec3 vShape; vec3 vBow;\n${BOW}`,
      fragmentColor: /* glsl */ `
        { // q is constant for a parcel of water as it falls, so noise in q accelerates exactly as the water does
          float q = vFall.y - uTime, x = vFall.x * vShape.x, layer = vShape.y, down = vFall.z, far = clamp( down / max( vFall.w, 1.0 ), 0.0, 1.0 );
          float c = texture2D( uNoise, vec2( x * 0.22 + vShape.z, q * 0.9 ) / 256.0 ).b; float xw = x + ( c - 0.5 ) * ( 1.0 + vShape.x * 0.5 );
          float a = texture2D( uNoise, vec2( xw * 0.9 + vShape.z * 3.0, q * 4.5 ) / 256.0 ).r, b = texture2D( uNoise, vec2( xw * 2.6, q * 11.0 + vShape.z ) / 256.0 ).g;
          float ragged = smoothstep( 0.0, 0.5, 1.0 - abs( vFall.x ) - ( c - 0.35 ) * 0.5 ), solid = 1.0 - smoothstep( 4.0, 55.0, down ), alpha;
          if ( layer < 0.5 ) {
            // rockets: dense heads that shed a widening tail
            float lane = xw * 0.42 + 7.0, id = floor( lane ), f = fract( q * 0.85 + fract( id * 0.754877 ) ), lat = 1.0 - abs( fract( lane ) - 0.5 ) * 2.0;
            float rocket = f * f * ( 1.0 - smoothstep( 0.9, 1.0, f ) ) * smoothstep( 0.0, 0.75, lat );
            alpha = mix( smoothstep( 0.38, 0.72, a * 0.6 + b * 0.4 ) * 0.55 + rocket * ( 0.55 + 0.7 * b ), 0.72 + 0.35 * a, solid * 0.9 ) * mix( 1.0, 0.62, far );
          } else if ( layer < 1.5 ) alpha = smoothstep( 0.30, 0.85, a * 0.65 + c * 0.35 ) * mix( 0.42, 0.34, far ) * smoothstep( 2.0, 25.0, down );
          else alpha = smoothstep( 0.32, 0.8, c * 0.6 + a * 0.4 ) * 0.20 * smoothstep( 0.12, 0.6, far ) * smoothstep( 15.0, 90.0, distance( vWPos, cameraPosition ) );
          vec3 ray = normalize( vWPos - cameraPosition ); vBow = bow( ray ) * ( 0.25 + 0.75 * far ) * step( 0.5, layer );
          diffuseColor = vec4( vec3( 0.88, 0.915, 0.94 ), clamp( alpha * ragged, 0.0, 0.96 ) * smoothstep( 0.6, 6.0, distance( vWPos, cameraPosition ) ) * smoothstep( 0.0, 1.5, down ) * ( 1.0 - smoothstep( vFall.w + 1.0, vFall.w + 8.0, down ) ) );
          diffuseColor.rgb *= 1.0 + vBow * 0.9 * lmSun * ( 1.0 - uNight ); }`,
      // spray scatters light every way: light it as if it always faced the sun and the sky
      fragmentNormal: 'normal = normalize( mat3( viewMatrix ) * ( uLightDir * 0.7 + vec3( 0.0, 0.75, 0.0 ) ) );',
    });
    this.group.add(batch(this.terrain, parts, mat, { order: 5, pad: 25 }));
  }

  /** Dark, glistening rock behind and around the big falls: the ground's own 2 m triangles, drawn again as a stain. */
  _addWetRock() {
    const T = this.terrain, parts = [], v = new THREE.Vector3(), c = T.cell || 2;
    for (const f of this.falls) {
      const pos = [], nrm = [], wet = [], idx = [], ids = new Map(), R = Math.ceil((f.reach + 26) / c), cx = Math.round(f.lip.x / c), cz = Math.round(f.lip.z / c);
      const id = (i, j) => {
        const k = i * 8192 + j; if (ids.has(k)) return ids.get(k);
        const n = pos.length / 3, x = (i + 0.5) * c, z = (j + 0.5) * c, a = stain(x, z, T.height(x, z)); T.normal(x, z, v, 2); pos.push(x, T.height(x, z), z); nrm.push(v.x, v.y, v.z); wet.push(a, across); ids.set(k, n); return n;
      };
      let across = 0; const stain = (x, z, y) => {
        const dx = x - f.lip.x, dz = z - f.lip.z, s = dx * f.dir.x + dz * f.dir.z, l = Math.abs(across = -dx * f.dir.z + dz * f.dir.x), down = Math.max(0, f.lip.y - y);
        const spread = f.wide * 2 + down * 0.055 + Math.max(0, s - f.reach) * 0.6; return s < -3 ? 0 : (1 - smooth(l, spread * 0.45, spread + 3)) * (1 - smooth(s, f.reach + 6, f.reach + 20)) * smooth(s, -3, 1);
      };
      for (let j = cz - R; j < cz + R; j++) for (let i = cx - R; i < cx + R; i++) {
        const x = (i + 1) * c, z = (j + 1) * c; if (stain(x, z, T.height(x, z)) < 0.01) continue;
        const q = [id(i, j), id(i, j + 1), id(i + 1, j), id(i + 1, j + 1)];
        idx.push(q[0], q[1], q[2], q[2], q[1], q[3]);
      }
      if (idx.length) parts.push({ geo: geometry({ position: [pos, 3], normal: [nrm, 3], aWet: [wet, 2] }, idx), range: Infinity });
    }
    const mat = patchLit(new THREE.MeshStandardMaterial({ roughness: 0.25, metalness: 0, transparent: true, depthWrite: false }), {
      key: 'wetrock', vertexPars: `attribute vec2 aWet; varying vec2 vWet;\n${PULL}`, vertex: 'vWet = aWet; transformed = pullToCam( transformed, 0.15 );', fragmentPars: 'varying vec2 vWet; float wShine;',
      fragmentColor: /* glsl */ `
        { float run = vnoise( vec2( vWet.y * 1.1, vWPos.y * 0.09 ) ) * 0.6 + vnoise( vec2( vWet.y * 3.1, vWPos.y * 0.3 ) ) * 0.4; wShine = smoothstep( 0.45, 0.7, run );
          diffuseColor = vec4( mix( vec3( 0.022, 0.024, 0.023 ), vec3( 0.03, 0.045, 0.025 ), run ), smoothstep( 0.05, 0.75, vWet.x + ( run - 0.5 ) * 0.7 * step( 0.01, vWet.x ) ) * 0.8 ); }`,
      fragmentRough: 'roughnessFactor = mix( 0.9, 0.42, wShine );',
    });
    this.group.add(batch(T, parts, mat));
  }

  /** Billowing mist and thrown droplets at the foot of each big fall. */
  _addSpray() {
    const base = [], seed = [];
    for (const f of this.falls) {
      const size = Math.min(1, 0.25 + f.drop / 260); // x, y, z, size
      for (let i = 0; i < 24; i++) { base.push(f.x, f.y, f.z, size); seed.push(rand(), rand(), rand(), 0); }
      for (let i = 0; i < 26; i++) { base.push(f.x, f.y, f.z, size); seed.push(rand(), rand(), rand(), 1); }
    }
    const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 1, 0, 0, 1, 0, 0, 1, 0, 0, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('aBase', new THREE.InstancedBufferAttribute(new Float32Array(base), 4)); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(new Float32Array(seed), 4)); g.instanceCount = base.length / 4;
    const mat = patchLit(sheet({ roughness: 1 }), {
      key: 'spray', vertexPars: 'attribute vec4 aBase; attribute vec4 aSeed; varying vec4 vPuff; varying vec2 vQuad;',
      vertex: /* glsl */ `
        { float big = 1.0 - aSeed.w, t = fract( uTime * mix( 0.45, 0.07, big ) * ( 0.7 + 0.6 * aSeed.x ) + aSeed.y ), ang = aSeed.z * 6.2832, S = aBase.w;
          vec2 dir = vec2( cos( ang ), sin( ang ) ); float sz = big > 0.5 ? S * ( 5.0 + 13.0 * t ) : 0.05 + 0.10 * aSeed.x;
          vec3 c = aBase.xyz;
          if ( big > 0.5 ) c += vec3( dir.x, 0.0, dir.y ) * S * ( 3.0 + 13.0 * t * aSeed.x ) + vec3( 5.0 * t * S, S * ( 3.0 + 11.0 * t * ( 0.4 + aSeed.x ) ), 9.0 * t * S );
          else { float s = t * 1.5, up = 5.0 + 5.0 * aSeed.x; c += vec3( dir.x, 0.0, dir.y ) * ( 1.0 + s * ( 2.0 + 4.0 * aSeed.x ) ) * S * 1.6; c.y += ( up * s - 4.9 * s * s ) * S; }
          vec3 toCam = cameraPosition - c; float d = max( length( toCam ), 0.01 ); vec3 f = toCam / d, r = cross( vec3( 0.0, 1.0, 0.0 ), f ); float rl = length( r ); r = rl > 1e-3 ? r / rl : vec3( 1.0, 0.0, 0.0 ); vec3 u = cross( f, r );
          transformed = c + ( r * position.x + u * position.y ) * sz + f * min( sz * 0.5, d * 0.4 ); vQuad = position.xy;
          vPuff = vec4( big > 0.5 ? sin( t * 3.14159 ) * 0.34 * smoothstep( 3.0, 22.0, d ) : 0.85 * ( 1.0 - smoothstep( 60.0, 160.0, d ) ), aSeed.x * 40.0, big, clamp( ( transformed.y - aBase.y + 1.5 * S ) / ( 6.0 * S ), 0.0, 1.0 ) ); }`,
      fragmentPars: `varying vec4 vPuff; varying vec2 vQuad;\n${BOW}`,
      fragmentColor: /* glsl */ `
        { float r = length( vQuad ), n = 1.0; if ( vPuff.z > 0.5 ) n = smoothstep( 0.25, 0.8, vnoise( vQuad * 2.2 + vPuff.y - vec2( 0.0, uTime * 0.25 ) ) * 0.65 + vnoise( vQuad * 5.0 + vPuff.y * 2.0 - vec2( 0.0, uTime * 0.5 ) ) * 0.35 );
          diffuseColor = vec4( vec3( 0.88, 0.915, 0.94 ), vPuff.x * n * ( 1.0 - smoothstep( 0.15, 1.0, r ) ) * mix( 1.0, vPuff.w, vPuff.z ) );
          diffuseColor.rgb *= 1.0 + bow( normalize( vWPos - cameraPosition ) ) * 1.3 * lmSun * ( 1.0 - uNight ) * vPuff.z; }`,
      fragmentNormal: 'normal = normalize( mat3( viewMatrix ) * ( uLightDir * 0.7 + vec3( 0.0, 0.75, 0.0 ) ) );',
    });
    const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.renderOrder = 6; mesh.matrixAutoUpdate = false; this.group.add(mesh);
  }

  /** Ponds and reservoirs: one flat sheet each, frozen over above the snow line. */
  _addPonds(waters) {
    const T = this.terrain, pos = [], idx = [];
    for (const w of waters) {
      if (!w.poly || w.c === 'river' || w.c === 'stream' || w.p.length < 4 || !w.p.every(([x, z]) => T.inside(x, z, 4))) continue;
      const base = pos.length / 3, level = Math.min(...w.p.map(([x, z]) => T.height(x, z))) + 0.25, g = new THREE.ShapeGeometry(new THREE.Shape(w.p.map(([x, z]) => new THREE.Vector2(x, z)))), p = g.attributes.position;
      for (let i = 0; i < p.count; i++) pos.push(p.getX(i), level, p.getY(i));
      const a = g.index.array; for (let i = 0; i < a.length; i += 3) idx.push(base + a[i], base + a[i + 2], base + a[i + 1]);
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx); g.computeBoundingSphere();
    const mat = patchLit(new THREE.MeshStandardMaterial({ roughness: 0.05, metalness: 0, side: THREE.DoubleSide }), {
      key: 'pond', vertexPars: PULL, vertex: 'transformed = pullToCam( transformed, 0.0 );', fragmentPars: 'float pIce; vec2 pTilt;',
      fragmentColor: /* glsl */ `
        { float n = fbm( vWPos.xz * 0.25 ); pIce = smoothstep( uSnowLine + 40.0, uSnowLine + 260.0, vWPos.y + ( n - 0.5 ) * 260.0 );
          pTilt = vec2( vnoise( vWPos.xz * 1.6 + uTime * 0.5 ), vnoise( vWPos.zx * 1.7 - uTime * 0.45 ) ) - 0.5; diffuseColor.rgb = mix( vec3( 0.03, 0.075, 0.08 ), vec3( 0.84, 0.88, 0.92 ), pIce ); }`,
      fragmentRough: 'roughnessFactor = mix( 0.06, 0.7, pIce );', fragmentNormal: 'normal = normalize( mat3( viewMatrix ) * vec3( pTilt.x * 0.05 * ( 1.0 - pIce ), 1.0, pTilt.y * 0.05 * ( 1.0 - pIce ) ) );',
    });
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; this.group.add(mesh);
  }
}
