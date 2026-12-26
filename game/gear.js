// Everything the rider wears or rides, built from code: skis, boots, poles, board, pack, wingsuit, canopy, jet wing, pogo.
// One material and one small painted atlas serve all of it. Vertex colour alpha carries roughness; above 1 means bare metal.
import * as THREE from 'three';
import { patchLit } from './lighting.js';
import { SKIS, BOARDS, outer, inner, pairById } from './pairs.js';

export const RED = 0xb8281c, INK = 0x1c232d, BONE = 0xe4dccb, SLATE = 0x39434f, STEEL = 0xaab0b6, BLACK = 0x101215, CARBON = 0x23272c;
const V = THREE.Vector3, _c = new THREE.Color(), _a = new V(), _b = new V(), _d = new V();
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const WHITE = [0.9985, 0.9985]; // a white texel in the corner of the atlas, for parts that only use vertex colour

/** Collects grids and boxes into one geometry. */
class Builder {
  constructor() { this.p = []; this.n = []; this.c = []; this.uv = []; this.i = []; }
  /** Smooth surface through rows of points: at(u, v) -> [x, y, z], u and v in 0..1. */
  grid(nu, nv, at, color, rough = 0.5, { uv, flip, tint } = {}) {
    const base = this.p.length / 3, nor = new Float32Array((nu + 1) * (nv + 1) * 3), pts = [];
    for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) {
      const q = at(i / nu, j / nv); pts.push(q); this.p.push(...q); _c.set(tint ? tint(i / nu, j / nv) ?? color : color); this.c.push(_c.r, _c.g, _c.b, rough); this.uv.push(...(uv ? uv(i / nu, j / nv) : WHITE));
    }
    const seen = new Map(), slot = pts.map((q, k) => { const s = q.map((x) => Math.round(x * 1e4)).join(); if (!seen.has(s)) seen.set(s, k); return seen.get(s); });
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) {
      const a = j * (nu + 1) + i, b = a + 1, c = a + nu + 1, d = c + 1;
      for (const t of [[a, b, c], [b, d, c]]) {
        const [x, y, z] = flip ? [t[0], t[2], t[1]] : t; _a.fromArray(pts[x]); _b.fromArray(pts[y]).sub(_a); _d.fromArray(pts[z]).sub(_a); _b.cross(_d); if (_b.lengthSq() < 1e-16) continue;
        this.i.push(base + x, base + y, base + z); for (const k of [x, y, z]) { const s = slot[k] * 3; nor[s] += _b.x; nor[s + 1] += _b.y; nor[s + 2] += _b.z; }
      }
    }
    for (let k = 0; k < pts.length; k++) { const s = slot[k] * 3; _a.set(nor[s], nor[s + 1], nor[s + 2]); if (_a.lengthSq() < 1e-20) _a.set(0, 1, 0); _a.normalize(); this.n.push(_a.x, _a.y, _a.z); }
    return this;
  }
  /** Closed tube through sections: section(v) -> { at: [x, y, z], r: [rx, ry], axis } swept in the plane across `axis` ('x' | 'y' | 'z'); `sq` squares it off. */
  loft(nv, section, color, rough, { seg = 14, sq = 2, axis = 'z', uv, tint } = {}) {
    const ring = (u, s) => { const a = u * Math.PI * 2, c = Math.cos(a), q = Math.sin(a), k = Math.pow(Math.abs(c) ** sq + Math.abs(q) ** sq, -1 / sq), x = c * k * s.r[0], y = q * k * s.r[1], [X, Y, Z] = s.at; return axis === 'z' ? [X + x, Y + y, Z] : axis === 'y' ? [X + x, Y, Z - y] : [X, Y + x, Z + y]; };
    this.grid(seg, nv, (u, v) => ring(u, section(v)), color, rough, { uv, tint });
    for (const e of [0, 1]) this.grid(seg, 1, (u, v) => { const s = section(e); return v ? ring(u, s) : s.at; }, color, rough, { flip: e === 1, uv: uv && (() => WHITE) });
    return this;
  }
  box(x, y, z, w, h, d, color, rough = 0.5, r = 0.2) { const e = Math.min(w, h, d) * r; return this.loft(3, (v) => { const k = v === 0 || v === 1 ? 0.82 : 1; return { at: [x, y, z + (v === 0 ? -d / 2 : v === 1 ? d / 2 : v < 0.5 ? -d / 2 + e : d / 2 - e)], r: [w / 2 * k, h / 2 * k] }; }, color, rough, { seg: 12, sq: 7 }); }
  tube(a, b, r0, r1, color, rough, seg = 7) { // straight rod between two points
    const A = new V(...a), D = new V(...b).sub(A), z = D.clone().normalize(), x = new V(Math.abs(z.y) > 0.9 ? 1 : 0, Math.abs(z.y) > 0.9 ? 0 : 1, 0).cross(z).normalize(), y = z.clone().cross(x);
    const at = (u, v, k = 1) => { const t = u * Math.PI * 2, r = (r0 + (r1 - r0) * v) * k; return [A.x + D.x * v + (x.x * Math.cos(t) + y.x * Math.sin(t)) * r, A.y + D.y * v + (x.y * Math.cos(t) + y.y * Math.sin(t)) * r, A.z + D.z * v + (x.z * Math.cos(t) + y.z * Math.sin(t)) * r]; };
    this.grid(seg, 1, at, color, rough); for (const e of [0, 1]) this.grid(seg, 1, (u, v) => at(u, e, v), color, rough, { flip: e === 1 }); return this;
  }
  build() {
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(this.p, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(this.n, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.c, 4)); g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2)); g.setIndex(this.i); return g;
  }
}

// ---- painted graphics: ski topsheet, board topsheet, board base, canopy cells, wing panel
const RECT = { ski: [0, 0, 1024, 96], board: [0, 96, 1024, 160], base: [0, 256, 1024, 160], wing: [0, 416, 1024, 96] };
const place = (r, u, v) => [(r[0] + 2 + u * (r[2] - 4)) / 1024, 1 - (r[1] + 2 + v * (r[3] - 4)) / 512];
function paintAtlas() {
  const cv = document.createElement('canvas'); cv.width = 1024; cv.height = 512; const g = cv.getContext('2d'), hex = (n) => '#' + n.toString(16).padStart(6, '0');
  const ridge = (x0, y0, w, h, pts, fill) => { g.fillStyle = hex(fill); g.beginPath(); g.moveTo(x0, y0 + h); pts.forEach(([a, b]) => g.lineTo(x0 + a * w, y0 + h - b * h)); g.lineTo(x0 + w, y0 + h); g.closePath(); g.fill(); };
  const peaks = [[0, 0.2], [0.09, 0.42], [0.15, 0.34], [0.27, 0.86], [0.33, 0.66], [0.37, 0.72], [0.47, 0.38], [0.56, 0.62], [0.62, 0.55], [0.71, 0.97], [0.8, 0.52], [0.87, 0.6], [1, 0.22]];
  const clip = ([x, y, w, h], fill, draw) => { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); g.fillStyle = hex(fill); g.fillRect(x, y, w, h); draw(x, y, w, h); g.restore(); };
  const word = (t, x, y, px, fill, rot = 0) => { g.save(); g.translate(x, y); g.rotate(rot); g.fillStyle = hex(fill); g.font = `800 ${px}px "Helvetica Neue", Arial, sans-serif`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(t, 0, 0); g.restore(); };
  // the topsheets run tail (left) to tip (right)
  clip(RECT.ski, BONE, (x, y, w, h) => { g.fillStyle = hex(INK); g.fillRect(x, y, w * 0.34, h); g.fillStyle = hex(RED); g.beginPath(); g.moveTo(x + w * 0.34, y); g.lineTo(x + w * 0.4, y); g.lineTo(x + w * 0.37, y + h); g.lineTo(x + w * 0.31, y + h); g.fill(); g.fillRect(x + w * 0.93, y, w, h); g.save(); g.translate(x + w * 0.93, y); g.rotate(Math.PI / 2); ridge(0, 0, h, w * 0.13, peaks, INK); g.restore(); word('OBERLAND', x + w * 0.66, y + h * 0.52, 58, INK); word('1:1', x + w * 0.16, y + h * 0.52, 48, BONE); });
  clip(RECT.board, INK, (x, y, w, h) => { ridge(x, y + h * 0.16, w, h * 0.84, peaks, SLATE); ridge(x - 60, y + h * 0.45, w + 90, h * 0.6, peaks.map(([a, b]) => [1 - a, b]).reverse(), RED); ridge(x, y + h * 0.72, w, h * 0.3, peaks, BONE); g.fillStyle = hex(BONE); g.beginPath(); g.arc(x + w * 0.86, y + h * 0.3, 17, 0, 7); g.fill(); });
  clip(RECT.base, RED, (x, y, w, h) => { word('OBERLAND', x + w / 2, y + h * 0.54, 150, BONE); });
  clip(RECT.wing, CARBON, (x, y, w, h) => { for (let i = 0; i < w; i += 8) for (let j = 0; j < h; j += 8) { g.fillStyle = (i + j) % 16 ? '#262b31' : '#1d2126'; g.fillRect(x + i, y + j, 8, 8); } g.fillStyle = hex(RED); g.fillRect(x, y, w * 0.12, h); g.fillRect(x + w * 0.88, y, w, h); g.fillStyle = hex(BONE); g.fillRect(x + w * 0.12, y, 10, h); g.fillRect(x + w * 0.88 - 10, y, 10, h); });
  g.fillStyle = '#fff'; g.fillRect(1020, 0, 4, 3); g.fillRect(1016, 508, 8, 4); g.fillRect(1018, 0, 6, 4);
  const t = new THREE.CanvasTexture(cv); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4; return t;
}

const lit = (map, key, extra = {}) => patchLit(new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 1, metalness: 0, ...extra }), {
  key, fragmentRough: 'roughnessFactor = clamp( vColor.a > 1.0 ? vColor.a - 1.0 : vColor.a, 0.08, 1.0 );', fragmentNormal: 'metalnessFactor = vColor.a > 1.0 ? 1.0 : 0.0;' });

// ---- skis and board share a lofted deck: topsheet, coloured sidewall, steel edge and base
function deck(b, pair, { thick, top, base, side, mount = 0 }) {
  const len = pair.len / 100, { rocker, fork } = pair, N = 34, Z = (v) => (v - 0.5) * len + mount, w = (v) => outer(pair, v), n = (v) => inner(pair, v);
  const y = (v) => { const s = Math.abs(v * 2 - 1), k = Math.max(0, s - 0.68) / 0.32; return k ** 2.1 * (v > 0.5 ? rocker[0] : rocker[1]) + (1 - Math.min(1, s / 0.68) ** 2) * 0.004; };
  const ease = (v) => { const a = v * 2 - 1; return 0.5 + 0.5 * Math.sign(a) * (1 - (1 - Math.abs(a)) ** 1.5); }; // more sections near the rounded ends
  const on = (rect, v, x) => place(rect, v, w(v) > 1e-4 ? 0.5 - x / w(v) / 2 : 0.5); // the picture follows the edges, so nothing on it is cut off at the waist
  for (const [from, to] of fork ? [[0, 0.5], [0.5, 1]] : [[0, 1]]) { // a split tail is two halves with a gap between them
    const cells = fork ? 1 : 2, half = (k) => from + (to - from) * k, edge = (v, k, wide) => { const a = 1 - 2 * k, o = w(v) * wide; return fork ? (from ? -1 : 1) * (Math.abs(a) < 1e-6 ? n(v) : o) : a * o; };
    b.grid(N, cells, (u, k) => { const v = ease(u), q = half(k); return [edge(v, q, 0.97), y(v) + thick + (Math.abs(q - 0.5) < 1e-6 ? 0.0015 : 0), Z(v)]; }, 0xffffff, 0.32, { uv: (u, k) => { const v = ease(u); return on(top, v, edge(v, half(k), 0.97)); }, flip: true });
    b.grid(N, 1, (u, k) => { const v = ease(u), q = half(1 - k); return [edge(v, q, 1), y(v), Z(v)]; }, 0xffffff, 0.35, { uv: base ? (u, k) => { const v = ease(u); return on(base, v, edge(v, half(k), 1)); } : undefined, tint: base ? undefined : () => INK, flip: true });
  }
  for (const s of [1, -1]) {
    b.grid(N, 1, (u, k) => { const v = ease(u); return [s * w(v) * (k ? 1 : 0.97), y(v) + (k ? 0.004 : thick), Z(v)]; }, side, 0.45, { flip: s < 0 });
    b.grid(N, 1, (u, k) => { const v = ease(u); return [s * w(v), y(v) + (k ? 0 : 0.004), Z(v)]; }, STEEL, 1.28, { flip: s < 0 });
    if (fork) b.grid(4, 1, (u, k) => { const v = (u * fork[0]) / len; return [s * n(v), y(v) + (k ? 0 : thick), Z(v)]; }, side, 0.45, { flip: s > 0 }).grid(1, 1, (u, k) => [s * (n(0) + (w(0) - n(0)) * u), y(0) + (k ? 0 : thick), Z(0)], side, 0.45, { flip: s > 0 });
  }
}

/** One ski with its binding. It hangs from the boot sole: the origin is under the ankle and the snow is SKI_STAND below it. */
function skiGeometry(pair) {
  const b = new Builder(), wide = pair.waist / 1000 * 0.69, race = pair.binding === 'race'; deck(b, pair, { thick: 0.016, top: RECT.ski, side: RED, mount: 0.09 });
  if (pair.binding === 'touring') { // pins at the toe, a turning post at the heel, and the hook that holds the skin at the tail
    b.box(0, 0.024, 0.2, 0.05, 0.016, 0.1, BLACK, 0.5); for (const x of [0.034, -0.034]) b.box(x, 0.046, 0.21, 0.012, 0.036, 0.03, RED, 0.35).box(x * 0.86, 0.058, 0.21, 0.012, 0.008, 0.012, STEEL, 1.3);
    b.box(0, 0.034, 0.262, 0.018, 0.012, 0.05, STEEL, 1.3).box(0, 0.024, -0.16, 0.05, 0.016, 0.1, BLACK, 0.5).box(0, 0.056, -0.165, 0.036, 0.052, 0.046, RED, 0.35).box(0, 0.066, -0.13, 0.022, 0.008, 0.032, STEEL, 1.3).box(0, 0.024, -(pair.len / 200) + 0.09 + 0.03, 0.034, 0.014, 0.04, STEEL, 1.3);
  } else {
    b.box(0, 0.028, 0.055, wide, race ? 0.03 : 0.024, race ? 0.5 : 0.3, race ? BONE : BLACK, 0.5);
    b.box(0, 0.058, 0.232, 0.06, 0.05, 0.07, RED, 0.35).box(0, 0.075, 0.2, 0.046, 0.022, 0.05, STEEL, 1.3); // toe piece
    b.box(0, 0.06, -0.128, 0.062, 0.06, 0.09, RED, 0.35).box(0, 0.105, -0.115, 0.034, 0.05, 0.032, BLACK, 0.4).box(0, 0.082, -0.18, 0.03, 0.018, 0.06, STEEL, 1.3); // heel piece
  }
  return b.build().translate(0, -SKI_STAND, 0);
}

/** A snowboard with its bindings: long axis x, origin midway between the boot soles. */
function boardGeometry(pair) {
  const d = new Builder(); deck(d, pair, { thick: 0.013, top: RECT.board, base: RECT.base, side: BONE });
  const b = new Builder(), turn = (B, a) => { const c = Math.cos(a), s = Math.sin(a); for (const arr of [B.p, B.n]) for (let i = 0; i < arr.length; i += 3) { const x = arr[i], z = arr[i + 2]; arr[i] = c * x + s * z; arr[i + 2] = -s * x + c * z; } return B; };
  const join = (B, dx) => { const o = b.p.length / 3; for (let i = 0; i < B.p.length; i += 3) b.p.push(B.p[i] + dx, B.p[i + 1], B.p[i + 2]); b.n.push(...B.n); b.c.push(...B.c); b.uv.push(...B.uv); for (const i of B.i) b.i.push(i + o); };
  join(turn(d, Math.PI / 2), 0);
  for (const s of [1, -1]) { const k = new Builder();
    k.box(0, 0.026, 0.05, 0.105, 0.022, 0.25, BLACK, 0.55); for (const x of [0.055, -0.055]) k.box(x, 0.05, 0.03, 0.012, 0.055, 0.2, BLACK, 0.5);
    k.grid(10, 5, (u, v) => { const a = (u - 0.5) * 2.5, r = 0.063 - v * 0.004; return [Math.sin(a) * r * (1 - v * 0.25), 0.05 + v * 0.215 * (1 - 0.18 * Math.abs(u - 0.5) * 2), -0.036 - Math.cos(a) * r + v * 0.042]; }, INK, 0.4).grid(10, 5, (u, v) => { const a = (u - 0.5) * 2.5, r = 0.071 - v * 0.004; return [Math.sin(a) * r * (1 - v * 0.25), 0.05 + v * 0.218 * (1 - 0.18 * Math.abs(u - 0.5) * 2), -0.036 - Math.cos(a) * r + v * 0.042]; }, INK, 0.4, { flip: true });
    for (const [z, y, r] of [[0.035, 0.115, 0.078], [0.15, 0.07, 0.064]]) for (const f of [false, true]) k.grid(10, 1, (u, v) => { const a = u * Math.PI; return [Math.cos(a) * 0.064, 0.055 + Math.sin(a) * (y - 0.02) * (r / 0.078), z + (v - 0.5) * 0.034 + Math.sin(a) * 0.012]; }, f ? BLACK : RED, 0.55, { flip: f });
    join(turn(k, s > 0 ? BOARD_ANGLE[0] : BOARD_ANGLE[1]), s * BOARD_STANCE); }
  return b.build().translate(0, -BOARD_STAND, 0);
}

export function buildGear() {
  const atlas = paintAtlas(), mat = lit(atlas, 'gear'), soft = lit(atlas, 'gear2', { side: THREE.DoubleSide });
  const mesh = (b, m = mat) => { const o = new THREE.Mesh(b.build ? b.build() : b, m); o.castShadow = o.receiveShadow = true; return o; };
  const gear = { materials: [mat, soft], atlas };

  const built = new Map(), shape = (id) => { if (!built.has(id)) { const p = pairById(id); built.set(id, (SKIS.includes(p) ? skiGeometry : boardGeometry)(p)); } return built.get(id); };
  gear.skiL = mesh(shape(SKIS[0].id)); gear.skiR = mesh(shape(SKIS[0].id)); gear.board = mesh(shape(BOARDS[0].id));
  /** Put another pair of skis or another board on. The shapes are built once and kept. */
  gear.use = (ski, board) => { gear.skiL.geometry = gear.skiR.geometry = shape(ski); gear.board.geometry = shape(board); };
  const boot = () => { const b = new Builder(), S = [[-0.098, 0.036, 0.1], [-0.088, 0.05, 0.108], [-0.04, 0.056, 0.118], [0.02, 0.058, 0.118], [0.07, 0.058, 0.09], [0.13, 0.057, 0.07], [0.185, 0.053, 0.058], [0.214, 0.043, 0.046], [0.226, 0.03, 0.036]];
    b.loft(S.length - 1, (v) => { const [z, w, h] = S[Math.round(v * (S.length - 1))]; return { at: [0, h * 0.66 + 0.004, z], r: [w, h * 0.66] }; }, BONE, 0.32, { seg: 18, sq: 2.8, tint: (u, v) => (Math.sin(u * Math.PI * 2) < -0.35 ? INK : undefined) });
    for (const [z, y, w] of [[0.035, 0.137, 0.062], [0.1, 0.098, 0.06], [0.152, 0.082, 0.056]]) b.box(0.004, y, z, w * 1.55, 0.008, 0.017, RED, 0.35).box(0.05, y - 0.022, z, 0.022, 0.034, 0.02, STEEL, 1.3);
    b.box(0, 0.009, 0.215, 0.07, 0.018, 0.05, BLACK, 0.6).box(0, 0.011, -0.095, 0.07, 0.022, 0.05, BLACK, 0.6);
    return mesh(b); };
  gear.bootL = boot(); gear.bootR = boot();
  // poles run down -Z of the hand frame
  const pole = () => { const b = new Builder(); b.tube([0, 0, 0.075], [0, 0, -0.075], 0.0165, 0.0145, BLACK, 0.8, 9).tube([0, 0, 0.09], [0, 0, 0.07], 0.012, 0.021, RED, 0.4, 9).tube([0, 0, -0.07], [0, 0, -0.62], 0.0085, 0.0078, BONE, 0.3).tube([0, 0, -0.62], [0, 0, -POLE + 0.03], 0.0078, 0.006, CARBON, 0.35).tube([0, 0, -POLE + 0.035], [0, 0, -POLE - 0.02], 0.006, 0.0025, STEEL, 1.25);
    b.grid(14, 1, (u, v) => { const a = -u * Math.PI * 2, r = v ? 0.044 + 0.004 * Math.cos(a * 6) : 0.008; return [Math.cos(a) * r, Math.sin(a) * r, -POLE + 0.045 - v * 0.012]; }, RED, 0.5).grid(14, 1, (u, v) => { const a = u * Math.PI * 2, r = v ? 0.044 + 0.004 * Math.cos(a * 6) : 0.008; return [Math.cos(a) * r, Math.sin(a) * r, -POLE + 0.043 - v * 0.012]; }, RED, 0.5);
    return mesh(b); };
  gear.poleL = pole(); gear.poleR = pole();


  { // freeride pack, in the frame of the upper spine bone
    const b = new Builder(); b.loft(7, (v) => { const k = Math.sin(Math.PI * (0.1 + 0.8 * v)) ** 0.35; return { at: [0, -0.3 + v * 0.45, -0.205 - 0.03 * Math.sin(v * Math.PI) + (v - 0.5) * 0.03], r: [0.138 * k, 0.062 * k + 0.012] }; }, INK, 0.72, { axis: 'y', seg: 20, sq: 3.2, tint: (u, v) => (v > 0.76 ? RED : undefined) });
    b.box(0, -0.13, -0.302, 0.18, 0.17, 0.03, SLATE, 0.75, 0.5); for (const x of [0.085, -0.085]) b.box(x, -0.075, -0.292, 0.018, 0.39, 0.016, BLACK, 0.6).box(x, 0.02, -0.304, 0.026, 0.02, 0.012, BONE, 0.4);
    b.tube([0.115, 0.13, -0.2], [0.13, -0.26, -0.23], 0.009, 0.009, STEEL, 1.35); // ice axe down the side
    b.box(0.112, 0.15, -0.225, 0.012, 0.024, 0.15, STEEL, 1.3); gear.pack = mesh(b);
  }

  { // for the bar: a knitted hat with hair under it and dark glasses, in the rider's own standing frame. The helmet's shell is the measure for all of it, since there is no head inside
    const b = new Builder(), TAU = Math.PI * 2, mid = 1.712, front = (t) => Math.abs(Math.atan2(Math.sin(t), Math.cos(t))), mix = (p, q, k) => p + (q - p) * k, HAIR = 0x2c1d13, LOCK = 0x46301f;
    const shell = (t, y, off) => { const s = Math.min(1, Math.abs(y - mid) / (y > mid ? 0.146 : 0.2)), r = Math.sqrt(1 - s ** 2.15), c = Math.cos(t), n = Math.sin(t), q = (Math.abs(n / (0.112 + off)) ** 2.25 + Math.abs(c / ((c > 0 ? 0.137 : 0.139) + off)) ** 2.25) ** (-1 / 2.25); return [n * q * r, y, 0.008 + c * q * r]; };
    const hem = (t) => { const a = front(t); return mix(mix(1.746, 1.708, step(0.5, 1.5, a)), 1.682, step(1.6, 3, a)); }, tips = (t) => { const a = front(t); return mix(mix(1.75, 1.63, step(0.98, 1.36, a)), 1.606, step(1.8, 2.8, a)) + 0.006 * Math.sin(t * 17) + 0.004 * Math.sin(t * 41 + 1); };
    b.grid(120, 7, (u, v) => { const t = u * TAU, y = mix(hem(t) + 0.03, tips(t), v); return shell(t, y, -0.009 + 0.0035 * Math.sin(t * 31 + v * 2) + 0.002 * Math.sin(t * 67 + v * 5) - (v === 1 ? 0.014 : 0)); }, HAIR, 0.7, { flip: true, tint: (u) => (Math.sin(u * TAU * 31 + 1) + Math.sin(u * TAU * 13) > 0.9 ? LOCK : undefined) });
    const rib = (t, d) => d * Math.abs(Math.cos(t * 26)) ** 0.7, CUFF = [[0.004, -0.008], [0.001, 0.003], [0.008, 0.011], [0.024, 0.0125], [0.04, 0.011], [0.046, 0.004]]; // height above the hem, distance from the shell
    b.grid(208, 14, (u, v) => { const t = u * TAU, y = hem(t) + 0.036, k = Math.max(0, Math.cos(v * Math.PI / 2)) ** 0.55, w = shell(t, y, 0.003 + rib(t, 0.004) * (1 - v)); return [w[0] * k, y + (1.892 - y) * Math.sin(v * Math.PI / 2), 0.008 + (w[2] - 0.008) * k - 0.012 * v * v]; }, BONE, 0.95, { tint: (u, v) => (v > 0.27 && v < 0.35 || v > 0.42 && v < 0.5 ? RED : undefined) });
    b.grid(208, CUFF.length - 1, (u, v) => { const t = u * TAU, [h, off] = CUFF[Math.round(v * (CUFF.length - 1))]; return shell(t, hem(t) + h, off + (off > 0 ? rib(t, 0.004) : 0)); }, BONE, 0.95);
    b.grid(26, 14, (u, v) => { const a = u * TAU, e = v * Math.PI, r = 0.03 * (1 + 0.1 * Math.sin(a * 7 + v * 19) + 0.08 * Math.sin(a * 12 - v * 31)); return [Math.sin(e) * Math.cos(a) * r, 1.906 + Math.cos(e) * r, -0.004 + Math.sin(e) * Math.sin(a) * r]; }, RED, 0.95);
    // glasses: a rim that lies on the cheek all the way round, and an arm on each side that goes in under the hat
    const face = (a, h, off) => { const t = a * 1.12, notch = 0.012 * Math.exp(-((a / 0.2) ** 2)) * Math.max(0, -h); return [Math.sin(t) * (0.094 + off), 1.697 + h * 0.031 + notch - Math.abs(a) ** 3 * 0.003, 0.034 + Math.cos(t) * (0.098 + off) - h * h * 0.004]; }, oval = (u, s) => { const c = Math.cos(u * TAU), q = Math.sin(u * TAU), r = (Math.abs(c) ** 3 + Math.abs(q) ** 3) ** (-1 / 3); return [c * r * s, q * r * s]; };
    const RIM = [[1.13, -0.016], [1.12, 0.002], [1.07, 0.0085], [1.0, 0.0085], [0.96, 0.003]]; b.grid(48, RIM.length - 1, (u, v) => { const [s, off] = RIM[Math.round(v * (RIM.length - 1))]; return face(...oval(u, s), off); }, BLACK, 0.3);
    for (const s of [1, -1]) b.tube([s * 0.093, 1.703, 0.07], [s * 0.113, 1.712, -0.01], 0.005, 0.004, BLACK, 0.3, 8);
    const l = new Builder(); l.grid(48, 5, (u, v) => { const s = 0.98 * (1 - v); return face(...oval(u, s), 0.004 + 0.004 * (1 - s * s)); }, 0xffffff); gear.hat = mesh(b); gear.shades = mesh(l);
  }

  { // pogo: origin at the pegs, everything that slides is a separate mesh
    const g = (gear.pogo = new THREE.Group()), body = new Builder(), rod = new Builder(), coil = new Builder();
    body.tube([0, -0.06, 0], [0, 0.98, 0], 0.034, 0.03, RED, 0.3, 14).tube([-0.27, POGO_BAR, 0], [0.27, POGO_BAR, 0], 0.014, 0.014, STEEL, 1.25, 10).tube([0, 0.94, 0], [0, 1.03, 0], 0.036, 0.024, STEEL, 1.25, 12);
    for (const s of [1, -1]) body.tube([s * 0.155, POGO_BAR, 0], [s * 0.285, POGO_BAR, 0], 0.021, 0.021, BLACK, 0.8, 12).box(s * 0.125, -0.016, 0.02, 0.17, 0.026, 0.13, STEEL, 1.35).box(s * 0.13, 0.0, 0.02, 0.15, 0.008, 0.12, BLACK, 0.9);
    body.box(0, 0.62, 0.036, 0.05, 0.24, 0.012, BONE, 0.4); rod.tube([0, 0, 0], [0, -1, 0], 0.017, 0.017, STEEL, 1.2, 10);
    const turns = 7, SEG = 150; coil.grid(SEG, 6, (u, v) => { const a = u * turns * Math.PI * 2, t = v * Math.PI * 2, r = 0.043 + Math.cos(t) * 0.0065; return [Math.cos(a) * r, -u + Math.sin(t) * 0.0065 * 2.6, Math.sin(a) * r]; }, STEEL, 1.3, { flip: true });
    const tip = new Builder(); tip.loft(4, (v) => ({ at: [0, 0.005 + v * 0.07, 0], r: [[0.03, 0.046, 0.044, 0.03, 0.02][Math.round(v * 4)], [0.03, 0.046, 0.044, 0.03, 0.02][Math.round(v * 4)]] }), BLACK, 0.85, { axis: 'y' });
    gear.pogoRod = mesh(rod); gear.pogoCoil = mesh(coil); gear.pogoTip = mesh(tip); g.add(mesh(body), gear.pogoRod, gear.pogoCoil, gear.pogoTip);
  }

  { // jet wing: a carbon wing strapped to the back with four small turbines. Head-ward is +y, so the wing flies along the body.
    const g = (gear.jet = new THREE.Group()), foil = (t) => 0.62 * (1.4845 * Math.sqrt(t) - 0.63 * t - 1.758 * t * t + 1.4215 * t ** 3 - 0.5075 * t ** 4); // NACA thickness, unit chord
    const chord = (x) => 0.66 - 0.29 * Math.abs(x) - 0.12 * step(1.2, 1.36, Math.abs(x)), lead = (x) => 0.27 - 0.44 * Math.abs(x) ** 1.25 - 0.1 * step(1.2, 1.36, Math.abs(x)), depth = (x) => 0.02 + 0.055 * Math.abs(x) ** 1.7;
    const surf = (x, u, top) => { const t = (1 - Math.cos(u * Math.PI)) / 2, c = chord(x); return [x, lead(x) - t * c, -depth(x) + (top ? -1 : 1) * foil(t) * c * 0.115 * (top ? 1.25 : 0.75)]; };
    const span = (b, x0, x1, n) => { for (const top of [true, false]) b.grid(n, 12, (u, v) => surf(x0 + (x1 - x0) * u, v, top), 0xffffff, 0.3, { uv: (u, v) => place(RECT.wing, (x0 + (x1 - x0) * u) / 2.72 + 0.5, v), flip: !top });
      for (const x of [x0, x1]) b.grid(1, 12, (u, v) => surf(x, v, u > 0.5), INK, 0.5, { flip: x === x1 }); };
    const mid = new Builder(); span(mid, -JET_FOLD, JET_FOLD, 10);
    mid.loft(9, (v) => { const k = Math.min(1, (1 - v) * 3.2, 0.45 + v * 2.4) ** 0.6; return { at: [0, -0.47 + v * 0.74, -0.03 + 0.03 * v], r: [0.105 * k + 0.004, 0.085 * k + 0.004] }; }, BONE, 0.3, { axis: 'y', seg: 18, sq: 2.6, tint: (u, v) => (v < 0.34 ? RED : v < 0.4 ? INK : undefined) });
    for (const x of [-0.42, -0.24, 0.24, 0.42]) { const y0 = lead(x) - 0.5, z0 = -0.125 - depth(x);
      mid.loft(6, (v) => { const r = [0.047, 0.058, 0.062, 0.062, 0.058, 0.05, 0.04][Math.round(v * 6)]; return { at: [x, y0 + 0.36 - v * 0.38, z0], r: [r, r] }; }, STEEL, 1.22, { axis: 'y', seg: 16, tint: (u, v) => (v < 0.2 ? INK : v > 0.8 ? 0x5a4636 : undefined) });
      mid.box(x, y0 + 0.2, z0 + 0.075, 0.02, 0.2, 0.09, CARBON, 0.4); }
    g.add(mesh(mid)); gear.jetNozzles = [-0.42, -0.24, 0.24, 0.42].map((x) => new V(x, lead(x) - 0.53, -0.125 - depth(x)));
    for (const s of [1, -1]) { const b = new Builder(); span(b, s > 0 ? JET_FOLD : -1.36, s > 0 ? 1.36 : -JET_FOLD, 14); b.grid(6, 5, (u, v) => { const y = lead(1.34) + 0.02 - v * (0.2 + 0.05 * u) - u * 0.07, x = s * 1.352; return [x + s * u * 0.02, y, -depth(1.36) + 0.02 - u * 0.17]; }, RED, 0.35).grid(6, 5, (u, v) => { const y = lead(1.34) + 0.02 - v * (0.2 + 0.05 * u) - u * 0.07, x = s * 1.352; return [x + s * u * 0.02 - s * 0.006, y, -depth(1.36) + 0.02 - u * 0.17]; }, RED, 0.35, { flip: true });
      const o = mesh(b); o.geometry.translate(-s * JET_FOLD, 0, depth(JET_FOLD)); o.position.set(s * JET_FOLD, 0, -depth(JET_FOLD)); g.add(o); gear[s > 0 ? 'jetL' : 'jetR'] = o; }
    // exhaust: soft additive cones, stretched and brightened by thrust
    const cone = new THREE.CylinderGeometry(0.034, 0.004, 1, 12, 6, true).translate(0, -0.5, 0), n = gear.jetNozzles.length, inst = new THREE.InstancedMesh(cone, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPower: { value: 0 }, uTime: { value: 0 } },
      vertexShader: 'varying float vY; varying vec3 vN, vV; uniform float uPower, uTime; void main(){ vY = -position.y; float k = 0.35 + uPower * ( 1.1 + 0.12 * sin( uTime * 71.0 + float( gl_InstanceID ) * 2.1 ) ); vec4 p = instanceMatrix * vec4( position.x, position.y * k, position.z, 1.0 ); vec4 mv = modelViewMatrix * p; vN = normalMatrix * vec3( position.x, 0.0, position.z ); vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: 'varying float vY; varying vec3 vN, vV; uniform float uPower; void main(){ float f = abs( dot( vN, vV ) ) / max( length( vN ) * length( vV ), 1e-4 ); float core = f * f * ( 1.0 - vY ); float dia = 0.75 + 0.25 * sin( vY * 34.0 ); gl_FragColor = vec4( mix( vec3( 0.25, 0.45, 1.0 ), vec3( 1.0, 0.62, 0.28 ), smoothstep( 0.1, 0.9, vY ) ) * core * dia * ( 0.4 + 2.6 * uPower ), 1.0 ); }' }), n);
    gear.jetNozzles.forEach((p, i) => inst.setMatrixAt(i, new THREE.Matrix4().makeTranslation(p.x, p.y, p.z))); inst.frustumCulled = false; g.add(inst); gear.jetFlame = inst;
  }

  { // parachute: nine ram-air cells with open noses, in metres above the rider. A shader-free mesh; opening is done by scaling the group.
    const g = (gear.chute = new THREE.Group()), b = new Builder(), CELLS = 9, S = 7.8, C = 2.7, SEG = 6;
    const arc = (x) => { const a = x / S * 1.25; return [Math.sin(a) * S / 1.25, CANOPY_Y - (1 - Math.cos(a)) * S / 1.25]; };
    const at = (u, v, top) => { const x = (u - 0.5) * S, cell = (u * CELLS) % 1, puff = Math.sin(Math.PI * Math.min(1, Math.max(0, cell))) ** 0.7, taper = 1 - 0.16 * Math.abs(u * 2 - 1) ** 3, [X, Y] = arc(x), a = x / S * 1.25;
      const t = v, th = (0.40 * Math.sqrt(t + 0.02) * (1 - t) * 1.9 + 0.02) * taper, h = top ? th * (0.8 + 0.35 * puff) : -0.05 * puff - 0.04 * (1 - t); return [X + Math.sin(a) * h, Y + Math.cos(a) * h + 0.16 * (0.5 - t), (0.42 - t) * C * taper]; };
    const cellTint = (u) => { const k = Math.min(CELLS - 1, Math.floor(u * CELLS + 1e-6)); return [RED, RED, BONE, INK, INK, INK, BONE, RED, RED][k]; };
    // each cell is its own strip so colours and seams stay crisp
    for (let k = 0; k < CELLS; k++) for (const top of [true, false]) b.grid(SEG, 10, (u, v) => at((k + u) / CELLS, v, top), cellTint((k + 0.5) / CELLS), 0.62, { flip: !top });
    for (const u of [0, 1]) b.grid(10, 1, (v, w) => at(u, v, w > 0.5), RED, 0.62, { flip: u === 1 });
    gear.canopy = mesh(b, soft); g.add(gear.canopy);
    const lp = [], lc = [], put = (p, q) => { lp.push(...p, ...q); lc.push(0.55, 0.55, 0.55, 0.75, 0.75, 0.75); };
    for (const s of [1, -1]) for (const [row, z] of [[0.08, 0.1], [0.36, 0.05], [0.62, -0.05], [0.95, -0.1]]) { const riser = [s * 0.17, 1.62, z * 0.6], knot = [s * 1.0, CANOPY_Y * 0.62, z * 4]; put(riser, knot); for (let k = 0; k <= 4; k++) { const u = s > 0 ? 1 - k / CELLS : k / CELLS; put(knot, at(u, row, false)); } }
    gear.lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(lp, 3)).setAttribute('color', new THREE.Float32BufferAttribute(lc, 3)), new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.75 })); g.add(gear.lines);
  }

  gear.wing = new Wingsuit(soft);
  return gear;
}

export const SKI_STAND = 0.044, BOARD_STAND = 0.038, BOARD_STANCE = 0.26, BOARD_ANGLE = [0.3, -0.12], POLE = 1.16, POGO_BAR = 1.06, JET_FOLD = 0.5, CANOPY_Y = 5.6;

/**
 * Fabric between the limbs, rebuilt every frame from joint positions: two arm wings and a leg wing, each a pair of inflated skins with ribs.
 * An arm wing is sewn to the arm from shoulder to wrist and to the leg from hip to ankle; only the edge between wrist and ankle is free, and that is where it shakes.
 */
class Wingsuit {
  constructor(material) {
    const NU = 16, NV = 12, per = (NU + 1) * (NV + 1), count = per * 6; this.NU = NU; this.NV = NV; this.per = per;
    this.pos = new Float32Array(count * 3); this.nor = new Float32Array(count * 3); const col = new Float32Array(count * 4), uv = new Float32Array(count * 2).fill(WHITE[0]), idx = [];
    for (let w = 0; w < 6; w++) { const flip = w % 2 === 1; // even: back skin, odd: belly skin
      for (let j = 0; j <= NV; j++) for (let i = 0; i <= NU; i++) { const k = w * per + j * (NU + 1) + i, u = i / NU, v = j / NV, arm = w < 4, stripe = arm ? u + v * 0.35 : Math.abs(u - 0.5) * 2; // a dark leading edge, a pale chevron and a coloured tip
        _c.set(arm ? (v < 0.1 ? INK : stripe > 0.62 && stripe < 0.7 ? BONE : stripe >= 0.7 ? RED : INK) : v > 0.82 ? BONE : v > 0.74 ? RED : INK); col.set([_c.r, _c.g, _c.b, 0.62], k * 4); }
      for (let j = 0; j < NV; j++) for (let i = 0; i < NU; i++) { const a = w * per + j * (NU + 1) + i, b = a + 1, c = a + NU + 1, d = c + 1; if (flip) idx.push(a, c, b, b, c, d); else idx.push(a, b, c, b, d, c); } }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', (this.pa = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))); g.setAttribute('normal', (this.na = new THREE.BufferAttribute(this.nor, 3).setUsage(THREE.DynamicDrawUsage)));
    g.setAttribute('color', new THREE.BufferAttribute(col, 4)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2)); g.setIndex(idx); this.index = idx;
    this.mesh = new THREE.Mesh(g, material); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false;
    this.a = new V(); this.b = new V(); this.n = new V(); this.e = new V();
  }
  /** j: joint positions in the rider's frame. back: unit vector out of the rider's back. load: 0.5 at rest, more in a turn or near rock. */
  update(j, back, inflate, speed, time, load = 0.5) {
    const { NU, NV, per, pos, a, b, n, e } = this, fast = Math.min(1.3, speed / 55), shake = 0.003 + 0.03 * fast * fast * (0.55 + 0.6 * load), run = 26 + 16 * fast; // the waves travel back along the edge, quicker with speed
    for (let w = 0; w < 6; w++) { const arm = w < 4, left = w < 2, skin = w % 2 ? -0.8 : 1;
      const S = left ? j.LeftArm : j.RightArm, E = left ? j.LeftForeArm : j.RightForeArm, H = left ? j.LeftHand : j.RightHand, T = left ? j.LeftUpLeg : j.RightUpLeg, K = left ? j.LeftLeg : j.RightLeg, F = left ? j.LeftFoot : j.RightFoot, side = left ? 1 : -1;
      const slack = arm ? Math.min(0.7, Math.max(0, 1.12 - H.distanceTo(F)) * inflate) : Math.min(0.5, Math.max(0, 0.62 - j.LeftFoot.distanceTo(j.RightFoot))) * inflate, wild = shake * (1 + 2.2 * slack); // an arm swept back leaves cloth over, which bellies out and flaps
      for (let v = 0; v <= NV; v++) { const t = v / NV, belly = Math.sin(Math.PI * t); for (let u = 0; u <= NU; u++) { const s = u / NU, k = (w * per + v * (NU + 1) + u) * 3; let thick, wave;
        if (arm) {
          if (s < 0.5) a.copy(S).lerp(E, s * 2); else a.copy(E).lerp(H, (s - 0.5) * 2.1); // a little past the wrist, into the palm
          if (s < 0.48) b.copy(T).lerp(K, s / 0.48); else b.copy(K).lerp(F, (s - 0.48) / 0.52 * 0.93); b.x += side * 0.05 * (1 - s);
          n.subVectors(a, b); const chord = n.length() || 1; n.divideScalar(chord); a.addScaledVector(n, 0.05 * inflate); // the leading edge is padded and lies in front of the arm, so the sleeve is inside the wing
          e.copy(a).lerp(b, t); e.addScaledVector(n, (0.05 + 0.06 * slack) * belly * s * s * s); e.x -= side * (0.07 + 0.1 * slack) * belly * s * s; // the free edge is cut in
          const nose = Math.sqrt(Math.min(1, t / 0.14)), limb = 0.062 - 0.026 * s; thick = nose * (limb * (1 - t) + (0.085 - 0.035 * s) * t + (0.052 * (1 - 0.45 * s) + 0.06 * slack) * belly) * (0.86 + 0.14 * Math.abs(Math.cos(s * Math.PI * 5)));
          wave = s * s * (0.12 + 0.88 * s) * Math.pow(belly, 0.8) * (Math.sin(time * run - t * 9 + w * 1.7) + 0.45 * Math.sin(time * run * 1.73 - t * 17 + s * 5 + w)) + 0.12 * belly * Math.sin(time * run * 0.8 - s * 6 - t * 8 + w);
        } else {
          a.copy(j.LeftUpLeg).lerp(j.LeftFoot, t * 0.95); b.copy(j.RightUpLeg).lerp(j.RightFoot, t * 0.95); e.copy(a).lerp(b, s); const c = Math.sin(Math.PI * s); e.y += 0.07 * c * t * t - 0.03 * c * (1 - t);
          thick = 0.085 - 0.032 * t + (0.03 + 0.07 * slack) * c * (1 - 0.8 * t) * (0.8 + 0.2 * Math.abs(Math.cos(s * Math.PI * 4))); thick *= 1 - 0.75 * t * t * c;
          wave = t * t * t * c * (Math.sin(time * run + s * 7) + 0.45 * Math.sin(time * run * 1.61 - s * 13));
        }
        const h = skin * inflate * thick + wild * inflate * wave; pos[k] = e.x + back.x * h; pos[k + 1] = e.y + back.y * h; pos[k + 2] = e.z + back.z * h;
      } }
    }
    const { nor, index } = this; nor.fill(0);
    for (let i = 0; i < index.length; i += 3) { const x = index[i] * 3, y = index[i + 1] * 3, z = index[i + 2] * 3; e.set(pos[y] - pos[x], pos[y + 1] - pos[x + 1], pos[y + 2] - pos[x + 2]); n.set(pos[z] - pos[x], pos[z + 1] - pos[x + 1], pos[z + 2] - pos[x + 2]); e.cross(n);
      nor[x] += e.x; nor[x + 1] += e.y; nor[x + 2] += e.z; nor[y] += e.x; nor[y + 1] += e.y; nor[y + 2] += e.z; nor[z] += e.x; nor[z + 1] += e.y; nor[z + 2] += e.z; }
    for (let i = 0; i < nor.length; i += 3) { const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]) || 1; nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
    this.pa.needsUpdate = this.na.needsUpdate = true;
  }
}
