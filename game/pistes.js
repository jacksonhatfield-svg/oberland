// How a piste is marked, the Swiss way: pairs of poles in its colour, facing each other across the snow and standing exactly where the grooming ends, those on the right of the
// rider with an orange head, and between them the low heap of snow that the blade pushes out; its number on round discs, a pair of large ones where it begins or parts from another and a smaller one now and then; arrow boards where runs begin; and nets with crossed poles only where the ground drops away beside the snow. The run (game/run/course.js) is marked as for a race:
// pairs of tall blue poles, boards with arrows round the outside of every bend, and nets behind them. All of it is six draws, filled with what is near, and one more for the arches of its gates.
import * as THREE from 'three';
import { Kit, kitMaterial, PAINT, STEEL } from './kit.js';
import { patchLit } from './lighting.js';
import { pisteRuns } from './earth/pistes.js';
import { trace } from './earth/trace.js';
import { BANNERS, Course, GATE, GATES, LANE, LIP } from './run/course.js';
import { BEND, netting } from './run/nets.js';
import { JUMPS } from './earth/run.js';

export const COLOURS = ['#1f5fae', '#cf1f26', '#17181a']; // blue, red, black
const TINT = ['#1a6fe0', '#dc1f28', '#121214'].map((c) => new THREE.Color(c)), ORANGE = '#f26a1b', NET = new THREE.Color(0xe8481c), WARN = new THREE.Color(0xf6c400), RACE = new THREE.Color('#0d3fc4'), DARK = new THREE.Color('#23262b');
const RANGE = 460, SPACING = 15, DISC = 180, MOVED = 12, SHEET = 2048, ROW = 80; // metres seen, between pairs of poles and between discs, and before the lists are filled again; pixels
const HEAP = 250; // metres as far as the heaps beside a piste are drawn
const PAIRS = 24, TURN = 3; // metres from one pair of poles of the run to the next; the number of rows an arrow board of a bend takes on the sheet
const APART = 20, SEEN = 165, AFTER = 45; // metres kept clear of other pistes' poles; how far off a board of a bend is put up, and how far before the end of an opposite bend at the earliest: two bends' arrows are never in sight together
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler(), _q2 = new THREE.Quaternion(), FLAG = new THREE.Color(ORANGE), GATE_PINK = new THREE.Color('#e6007e'), GATE_WHITE = new THREE.Color('#f4f4f0');
const ARCH = { leg: 1.2, clear: 4.3, band: 1.8, cells: 12 }, LEAD = [16, 32, 50]; // a gate of the race: how wide its legs are, how much room there is under its chequered band and how tall that is; and how far before the foot of a kicker the arrows on the snow lie

function pole(right) {
  const paint = [0xffffff, { rough: 0.5, snow: false, paint: true }], white = [0xf4f5f2, { rough: 0.4, snow: false }], k = new Kit().mat(PAINT, ...paint).tube([0, -0.4, 0], [0, 1.85, 0], 0.075, 0.069, 7, false).mat(PAINT, ...white).tube([0, 1.85, 0], [0, 2.07, 0], 0.076, 0.075, 7, false); // the white band is what shows a blue or black pole against dark trees
  return (right ? k.mat(PAINT, ORANGE, { rough: 0.45, snow: false }) : k.mat(PAINT, ...paint)).tube([0, 2.07, 0], [0, 2.9, 0], right ? 0.078 : 0.069, 0.068, 7).build();
}
const post = () => new Kit().mat(STEEL, 0x8e9396, { snow: false }).tube([0, -0.5, 0], [0, 1, 0], 0.03, 0.03, 7).build(); // stretched to the height its sign needs

/** The printed sheet: a disc for every number in its colour, and an arrow board for every run that begins at a sign. */
class Print {
  constructor(discs, boards) {
    this.discs = discs; this.boards = boards; this.top = Math.ceil(discs.length / 16) * 128; this.bends = this.top + Math.ceil(boards.length / 4) * ROW; const h = this.bends + ROW * (TURN + 2); this.h = 2 ** Math.ceil(Math.log2(Math.max(h, 256)));
    this.canvas = document.createElement('canvas'); this.canvas.width = SHEET; this.canvas.height = this.h; const t = (this.texture = new THREE.CanvasTexture(this.canvas)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    this.draw(); document.fonts?.load('700 48px "Oberland Plate"').then(() => { this.draw(); t.needsUpdate = true; });
  }
  /** Where something lies on the sheet: u, v, width, height. */
  disc(i) { return [(i % 16) * 128 / SHEET, 1 - ((i >> 4) * 128 + 128) / this.h, 128 / SHEET, 128 / this.h]; }
  board(i) { return [(i % 4) / 4, 1 - (this.top + (i >> 2) * ROW + ROW) / this.h, 1 / 4, ROW / this.h]; }
  bend(way) { return [way < 0 ? 0.25 : 0, 1 - (this.bends + ROW * TURN) / this.h, 1 / 4, ROW * TURN / this.h]; }
  gate(i) { const [x, y] = this._gate(i); return [x / SHEET, 1 - (y + ROW) / this.h, 1 / 2, ROW / this.h]; }
  _gate(i) { return i < TURN ? [1024, this.bends + i * ROW] : [(i - TURN) % 2 * 1024, this.bends + (TURN + (i - TURN >> 1)) * ROW]; }
  draw() {
    const g = this.canvas.getContext('2d'), face = (px) => `700 ${px}px "Oberland Plate", "Helvetica Neue", Arial, sans-serif`; g.clearRect(0, 0, SHEET, this.h); g.textBaseline = 'middle';
    this.discs.forEach(({ number, grade }, i) => { const x = (i % 16) * 128 + 64, y = (i >> 4) * 128 + 64; for (const [r, c] of [[62, '#f7f7f4'], [55, COLOURS[grade]]]) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.font = face(80); g.fillText(number, x, y + 5); });
    for (const way of [1, -1]) { // three arrows pointing round the bend, white on blue
      g.save(); g.translate(way < 0 ? 1024 : 0, this.bends); g.scale(way, 1); const H = ROW * TURN; g.fillStyle = '#f7f7f4'; g.fillRect(2, 2, 508, H - 4); g.fillStyle = '#0d3fc4'; g.fillRect(14, 14, 484, H - 28); g.fillStyle = '#ffffff';
      for (let i = 0; i < 3; i++) { const x = 46 + i * 146; g.beginPath(); g.moveTo(x, 34); g.lineTo(x + 62, 34); g.lineTo(x + 128, H / 2); g.lineTo(x + 62, H - 34); g.lineTo(x, H - 34); g.lineTo(x + 66, H / 2); g.fill(); } g.restore();
    }
    BANNERS.forEach(([, text], i) => { const [x, y] = this._gate(i); g.fillStyle = '#f7f7f4'; g.fillRect(x + 1, y + 1, 1022, ROW - 2); g.fillStyle = '#0d3fc4'; g.fillRect(x + 6, y + 6, 1012, ROW - 12); g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.font = face(56); g.fillText(text, x + 512, y + ROW / 2 + 3); for (const e of [-1, 1]) for (let k = 0; k < 3; k++) { const cx = x + 512 + e * (330 + k * 52), cy = y + ROW / 2; g.beginPath(); g.moveTo(cx - 20, cy - 16); g.lineTo(cx, cy + 4); g.lineTo(cx + 20, cy - 16); g.lineTo(cx + 20, cy); g.lineTo(cx, cy + 20); g.lineTo(cx - 20, cy); g.fill(); } });
    this.boards.forEach(({ run: { number, grade, name }, way }, i) => {
      g.save(); g.translate((i % 4) * 512 + (way < 0 ? 512 : 0), this.top + (i >> 2) * ROW); if (way < 0) g.scale(-1, 1);
      for (const [d, c] of [[2, '#f7f7f4'], [7, COLOURS[grade]]]) { g.fillStyle = c; g.beginPath(); g.moveTo(d, d); g.lineTo(474 - d * 0.4, d); g.lineTo(510 - d * 1.3, ROW / 2); g.lineTo(474 - d * 0.4, ROW - d); g.lineTo(d, ROW - d); g.fill(); }
      g.restore(); const x = (i % 4) * 512 + (way < 0 ? 512 - 46 - 10 : 46), y = this.top + (i >> 2) * ROW + ROW / 2; let room = 380; g.fillStyle = '#ffffff';
      if (number) { g.beginPath(); g.arc(x, y, 27, 0, 7); g.fill(); g.fillStyle = COLOURS[grade]; g.textAlign = 'center'; g.font = face(34); g.fillText(number, x, y + 2); g.fillStyle = '#ffffff'; } else room = 430;
      g.font = face(38); g.textAlign = way < 0 ? 'right' : 'left'; g.fillText(name, x + (way < 0 ? -1 : 1) * (number ? 40 : -26), y + 2, room);
    });
  }
}

export class Pistes {
  constructor(data, terrain) {
    this.terrain = terrain; this.group = new THREE.Group(); this.poles = []; this.signs = []; this.nets = []; this.heaps = []; this.gates = []; this.flags = []; const T = terrain, earth = data.earth, H = (x, z) => T.height(x, z), runs = pisteRuns(), discs = [], boards = [], starts = [];
    const near = new Map(), key = (x, z) => (x >> 5) * 4096 + (z >> 5); runs.forEach((run) => { const t = trace(run.line, 4, 12); for (let k = 0; k < t.n; k++) { const c = key(t.x[k], t.z[k]), q = [run, t.x[k], t.z[k], run.half[t.own[k] | 0] + 5]; if (near.has(c)) near.get(c).push(q); else near.set(c, [q]); } });
    const shared = (run, x, z) => { for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) for (const q of near.get(key(x + i * 32, z + j * 32)) || []) if (q[0] !== run && (q[1] - x) ** 2 + (q[2] - z) ** 2 < q[3] ** 2) return true; return false; }; // on the snow of another piste as well
    runs.forEach((run) => {
      const t = trace(run.line, 4, 4), wide = (k) => { const f = t.own[k], i = f | 0; return run.half[i] + ((run.half[i + 1] ?? run.half[i]) - run.half[i]) * (f - i); }, on = (k, o) => [t.x[k] - t.tz[k] * o, t.z[k] + t.tx[k] * o]; if (t.length < 60) return; // +o is to the right going down: x is east and z south
      const free = (x, z, by = 6) => earth.raced(x, z) <= -by; // where the run goes only its own marks stand
      const print = run.number ? discs.findIndex((d) => d.number === run.number && d.grade === run.grade) : -1, disc = run.number && print < 0 ? discs.push(run) - 1 : print;
      /** Where the grooming ends abreast of sample k, metres out from the middle; nothing where another piste joins, the run passes, or it ends against a house. */
      const edge = (k, side) => { const w = wide(k); let was = earth.groomed(...on(k, side * (w - 5))); if (was < 0.5) return null; for (let o = w - 3; o <= w + 7; o += 2) { const e = earth.groomed(...on(k, side * o)); if (e <= 0) return o - (2 * e) / (e - was); was = e; } return null; };
      const rims = [1, -1].map((side) => Array.from({ length: t.n }, (_, k) => edge(k, side))), rim = (k, side) => rims[side > 0 ? 0 : 1][k];
      const mark = (k, side, size) => { const o = rim(k, side); if (o == null) return false; const [x, z] = on(k, side * (o + 1.3)); if (!T.inside(x, z, 40) || !free(x, z) || earth.groomed(x, z) > 0) return false; this._sign(x, H(x, z), z, Math.atan2(-t.tx[k], -t.tz[k]), 2.4 + size / 2, [{ disc, w: size, h: size, y: 2.5 }]); return true; };
      for (let s = 6; s < t.length - 4; s += SPACING) for (const side of [1, -1]) { const k = Math.min(t.n - 1, Math.round(s / t.gap)), o = rim(k, side); if (o == null) continue; const [x, z] = on(k, side * (o + 0.7)); if (!T.inside(x, z, 40) || !free(x, z, APART)) continue;
        this.poles.push({ x, y: H(x, z), z, tint: TINT[run.grade], right: side > 0, lean: Math.sin(x * 12.9 + z * 78.2) * 0.03 }); }
      if (disc >= 0) { let next = 0, want = [1, -1], since = 0; for (let k = 2; k < t.n - 6; k++) { const s = k * t.gap; // a pair at the start and past every fork, as soon as either edge is its own again
        if (shared(run, t.x[k], t.z[k])) { want = [1, -1]; since = s; continue; } if (want.length && s - since < 90) { const left = want.filter((side) => !mark(k, side, 1.15)); if (left.length < want.length) next = s + DISC; want = left; } else if (s > next && mark(k, 1, 0.8)) next = s + DISC; } }
      for (const side of [1, -1]) { // the heap, from one sample to the next as far as the edge goes on without a jump
        const own = rims[side > 0 ? 0 : 1], here = own.map((o, k) => { if (o == null || !free(...on(k, side * o), 7.5) || !T.inside(...on(k, side * o), 40)) return null; const a = on(k, side * (o - 0.6)), b = on(k, side * (o + 2.1)); return [...on(k, side * o), H(...a), H(...b), -t.tz[k] * side, t.tx[k] * side]; }), goes = (k) => here[k] && here[k + 1] && Math.abs(own[k + 1] - own[k]) < 2.5, tall = (k) => (goes(k - 1) && goes(k) ? 1 : 0.02);
        for (let k = 0; k < t.n - 1; k++) if (goes(k)) { const a = here[k], b = here[k + 1], p = tall(k), q = tall(k + 1); this.heaps.push({ x: a[0], y: a[2], z: a[1], d: [a[0], a[1], b[0], b[1], a[2], a[3], b[2], b[3], a[4] * p, a[5] * p, b[4] * q, b[5] * q] }); }
      }
      for (const side of [1, -1]) { // a net wherever a fall would not stop beside the run
        let from = null; for (let k = 0; k < t.n; k += 2) { const w = wide(k), a = on(k, side * (w + 1)), b = on(k, side * (w + 16)), c = on(k, side * (w + 35)), y = H(...a), bad = T.inside(...c, 40) && free(...a, APART) && y - H(...b) > 13 && y - H(...c) > 24 && earth.groomed(...on(k, side * (w + 6))) < 0 && earth.groomed(...on(k, side * (w - 3))) > 0.5, at = on(k, side * (w + 1.6));
          if (bad && from) { this.nets.push({ a: from, b: [at[0], H(...at), at[1]], side }); if (this.nets.length % 4 === 1) for (const q of [-1, 1]) this.poles.push({ x: a[0], y, z: a[1], tint: WARN, cross: q * 0.55, yaw: Math.atan2(t.tx[k], t.tz[k]) }); } from = bad ? [at[0], H(...at), at[1]] : null; }
      }
      const far = Math.min(t.n - 1, Math.round(28 / t.gap)); if (run.number || run.name) starts.push({ run, x: t.x[0], z: t.z[0], dx: t.x[far] - t.x[0], dz: t.z[far] - t.z[0] });
    });
    // one sign for all the runs that begin together, a little way down from where the lift lets you go
    const met = []; for (const s of starts) { const m = met.find((c) => Math.hypot(c[0].x - s.x, c[0].z - s.z) < 45); if (m) { if (!m.some((o) => o.run.number === s.run.number && o.run.name === s.run.name)) m.push(s); } else met.push([s]); }
    for (const m of met) {
      const n = m.length, x0 = m.reduce((a, s) => a + s.x, 0) / n, z0 = m.reduce((a, s) => a + s.z, 0) / n, fx = m.reduce((a, s) => a + s.dx, 0), fz = m.reduce((a, s) => a + s.dz, 0), to = Math.hypot(fx, fz) > 8 ? Math.atan2(fx, fz) : Math.atan2(m[0].dx, m[0].dz); let best = 1e9, at = null;
      for (const far of [12, 17, 23]) for (let q = -5; q <= 5; q++) { const a = to + q * 0.24, x = x0 + Math.sin(a) * far, z = z0 + Math.cos(a) * far; if (!T.inside(x, z, 40)) continue; const cost = Math.max(0, earth.groomed(x, z) + 1) * 0.8 + Math.abs(q) * 0.5 + Math.abs(H(x, z) - H(x0, z0)) * 0.6 + far * 0.1 + Math.max(0, earth.raced(x, z) + 4) * 3; if (cost < best) { best = cost; at = [x, z]; } }
      if (!at) continue; const [x, z] = at, vx = x - x0, vz = z - z0, yaw = Math.atan2(-vx, -vz), rows = m.slice(0, 6).sort((a, b) => a.run.number - b.run.number).map((s, i) => { const way = vz * s.dx - vx * s.dz > 0 ? -1 : 1; boards.push({ run: s.run, way }); return { board: boards.length - 1, w: 2.18, h: 0.34, y: 2.72 - i * 0.37 }; }); // from the front, right is where the board's own +x points
      this._sign(x, H(x, z), z, yaw, 2.95, rows, 0.75);
    }
    this._race(earth, H); this._paint(H); this._arches(H);
    this.print = new Print(discs, boards); this.warm = true; this._meshes(); this.at = new THREE.Vector3(1e9, 0, 0); terrain.followers.push((camera) => this._fill(camera.position));
  }

  /** The run: both its edges, and on the outside of its bends what stops you and what tells you in time. */
  _race(earth, H) {
    const c = new Course(), on = (s, side, out) => { const q = c.point(s), w = side * (q.half + out); return [q.x - Math.cos(q.yaw) * w, q.z + Math.sin(q.yaw) * w, q]; }, turn = (a, b) => Math.atan2(Math.sin(b - a), Math.cos(b - a)), bend = (s) => turn(c.point(s - 14).yaw, c.point(s + 14).yaw) / 28;
    for (let s = 4; s < LIP - 4; s += PAIRS) for (const side of [1, -1]) { const [x, z] = on(s, side, 0.5); this.poles.push({ x, y: H(x, z), z, tint: RACE, right: side > 0, lean: 0, big: 1.15 }); }
    const nets = netting(H), ends = new Set(nets.map((n) => `${n.s + 6} ${n.side}`)), goes = new Set(nets.map((n) => `${n.s} ${n.side}`)), post = (p) => this.poles.push({ x: p[0], y: p[1], z: p[2], tint: DARK, right: false, lean: 0, tall: 0.64 }); this.nets.push(...nets);
    for (const n of nets) { const k = `${n.s} ${n.side}`; if (!ends.has(k) || n.s % 12 === 6) post(n.a); if (!goes.has(`${n.s + 6} ${n.side}`)) post(n.b); }
    for (const [s, text] of BANNERS) { const q = c.point(s), y = H(q.x, q.z), g = this.gates.length, apart = q.half + 5.4, wide = Math.min(27, 2 * q.half - 5), faces = [{ gate: g, w: wide, h: wide / 12.8, y: 8.7 }]; this.gates.push({ x: q.x, z: q.z, yaw: q.yaw, apart, text }); this._sign(q.x, y, q.z, q.yaw + Math.PI, 10.4, faces, apart, 5); } // its posts stand behind the nets, out of anybody's way, and its cloth ends well inside the blue lines: none of it hangs over a net
    for (const { s, width = 13 } of JUMPS) for (const side of [1, -1]) { const q = c.point(s), w = side * Math.min(width / 2 + 2.6, q.half + 1.6), x = q.x - Math.cos(q.yaw) * w, z = q.z + Math.sin(q.yaw) * w; this.flags.push({ x, y: H(x, z), z, yaw: q.yaw, tall: 1, tint: FLAG }); }
    for (const side of [1, -1]) { const q = c.point(LIP - 2), w = side * (q.half + 1.5), x = q.x - Math.cos(q.yaw) * w, z = q.z + Math.sin(q.yaw) * w; this.flags.push({ x, y: H(x, z), z, yaw: q.yaw, tall: 2.3, tint: FLAG }); } // the edge itself: seen from the last banner, between them there is nothing but air
    for (let s = 40, last = -1e9, was = null, put = {}; s < LIP - 80; s += 4) { // boards where a bend sets in, three to a bend
      const k = bend(s + 20), way = Math.sign(k); if (Math.abs(k) < 1 / BEND || s < last) continue; let to = s; while (to < LIP - 80 && bend(to + 20) * way > 1 / BEND) to += 4; last = to + 20; if (to - s < 16) continue; const free = was && was.way !== way ? was.to - AFTER : -1e9; was = { way, to };
      let next = to + 40; while (next < to + 170 && bend(next) * way > -1 / BEND) next += 10; // where the next bend turns the other way soon, this one keeps its last board to itself: two boards that contradict each other help nobody
      for (const at of next < to + 170 ? [s, (s + to) / 2 + 6] : [s, (s + to) / 2 + 12, to + 24]) { if (Math.abs(at - (put[way] ?? -99)) < 26 || at > LANE) continue; put[way] = at; const [x, z] = on(at, way, 5.6), from = c.point(Math.max(0, at - 85)); this._sign(x, H(x, z), z, Math.atan2(from.x - x, from.z - z), 3.5, [{ bend: -way, w: 3.4, h: 1.6, y: 2.75 }], 1.3); this.signs.at(-1).seen = Math.max(70, Math.min(SEEN, at - free)); }
    }
  }

  /** Bars sprayed across every jump, the last of them on its lip, and one across the edge: a wedge of white snow on white snow would not be seen until it throws. */
  _paint(H) {
    const c = new Course(), at = [], idx = []; const bar = (s, half, deep, swept = 0) => { const n = Math.ceil(half), o = at.length / 3; for (let i = -n; i <= n; i++) for (const d of [0, deep / 2, deep]) { const q = c.point(s - d - swept * Math.abs(i / n)), w = (i / n) * half, x = q.x - Math.cos(q.yaw) * w, z = q.z + Math.sin(q.yaw) * w; at.push(x, H(x, z) + 0.06, z); } for (let i = 0; i < 2 * n; i++) for (const k of [0, 1]) { const a = o + i * 3 + k; idx.push(a, a + 3, a + 1, a + 1, a + 3, a + 4); } };
    for (const { s, width = 13, length } of JUMPS) { for (const [d, deep] of [[0.6, 1.5], [length * 0.36, 0.9], [length * 0.68, 0.7]]) bar(s - d, width / 2, deep);
      if (width / 2 < c.point(s).half - 3) for (const d of LEAD) bar(s - length - d, width / 2, 1.3, 5); } // and before a wedge that can be missed, three arrows as wide as the wedge on the snow that leads onto it: whoever rides beside them rides past the jump
    bar(LIP - 2, c.point(LIP).half - 2, 2.2);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(idx); g.computeVertexNormals();
    const m = new THREE.Mesh(g, patchLit(new THREE.MeshStandardMaterial({ color: 0x0b2fae, roughness: 0.9, transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), { key: 'piste-paint', fragmentColor: 'diffuseColor.a = 0.72 + 0.28 * vnoise( vWPos.xz * 1.7 );' })); m.receiveShadow = true; m.matrixAutoUpdate = false; m.renderOrder = 1; this.group.add(m);
  }

  /** The gates of the race: an arch to ride through, pink with a chequered band across the top and a pink line on the snow between its legs. Nothing else on the mountain has that colour or that shape:
      the poles at the edge are thin and blue, the flags of a jump orange, the banners blue and far overhead. One mesh, because there are ten of them. */
  _arches(H) {
    const c = new Course(), at = [], nrm = [], col = [], idx = [], P = GATE_PINK.toArray(), W = GATE_WHITE.toArray();
    for (const [s, mid] of GATES) {
      const q = c.point(s), rx = -Math.cos(q.yaw), rz = Math.sin(q.yaw), n = [-Math.sin(q.yaw), 0.35, -Math.cos(q.yaw)], on = (w) => [q.x + rx * w, q.z + rz * w], out = GATE / 2 + ARCH.leg;
      const quad = (w0, w1, y0, y1, tint, lift = 0) => { const o = at.length / 3, [ax, az] = on(w0), [bx, bz] = on(w1); for (const [x, z, y] of [[ax, az, y0 ?? H(ax, az) - 0.5], [bx, bz, y0 ?? H(bx, bz) - 0.5], [bx, bz, y1], [ax, az, y1]]) { at.push(x - n[0] * lift, y, z - n[2] * lift); nrm.push(...n); col.push(...tint); } idx.push(o, o + 1, o + 2, o, o + 2, o + 3); };
      const foot = Math.max(...[-out, 0, out].map((w) => H(...on(mid + w)))), low = foot + ARCH.clear, top = low + ARCH.band, cell = (2 * out) / ARCH.cells;
      for (const e of [-1, 1]) quad(mid + e * GATE / 2, mid + e * out, null, top, P); // the legs, down into the snow
      for (let i = 0; i < ARCH.cells; i++) for (const row of [0, 1]) quad(mid - out + i * cell, mid - out + (i + 1) * cell, low + row * ARCH.band / 2, low + (row + 1) * ARCH.band / 2, (i + row) % 2 ? W : P, 0.02);
      for (let w = -GATE / 2; w < GATE / 2 - 0.01; w += 1) { const o = at.length / 3; for (const d of [0, 1.6]) for (const k of [w, w + 1]) { const p = c.point(s + d), x = p.x - Math.cos(p.yaw) * (mid + k), z = p.z + Math.sin(p.yaw) * (mid + k); at.push(x, H(x, z) + 0.07, z); nrm.push(0, 1, 0); col.push(...P); } idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } // the line across it
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx);
    const m = new THREE.Mesh(g, patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6 }), { key: 'piste-arch' })); m.castShadow = true; m.receiveShadow = true; m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = 1; this.arch = m; this.group.add(m);
  }

  /** A tall flag on a rod, square to whoever comes; its colour is the instance's own. */
  _flag() {
    const g = new THREE.BufferGeometry(), at = [], nrm = [], col = [], quad = (x0, x1, y0, y1, c, z = 0) => { for (const [x, y] of [[x0, y0], [x1, y0], [x1, y1], [x0, y0], [x1, y1], [x0, y1]]) { at.push(x, y, z); nrm.push(0, 0.3, 1); col.push(...c); } };
    quad(-0.04, 0.04, -0.6, 3.9, [0.02, 0.022, 0.025]); for (let i = 0; i < 6; i++) quad(0.04, 0.95, 1.0 + i * 0.47, 1.47 + i * 0.47, [1, 1, 1]);
    g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); return g;
  }

  _sign(x, y, z, yaw, tall, faces, apart = 0, thick = 1) { this.signs.push({ x, y, z, yaw, tall, faces, apart, thick }); }

  _meshes() {
    const tinted = kitMaterial({ tint: true, key: '-pole', bend: ` vec2 by_ = instanceMatrix[3].xz - uFocus.xz, eye_ = instanceMatrix[3].xz - cameraPosition.xz, ray_ = uFocus.xz - cameraPosition.xz; float low_ = 1.0 - step( 0.8, length( instanceMatrix[1].xyz ) ), k_ = dot( eye_, ray_ ) / max( dot( ray_, ray_ ), 0.01 ), hit_ = ( 1.0 - low_ ) * ( 1.0 - smoothstep( 0.4, 2.2, length( by_ ) ) ) * step( uFocus.y - instanceMatrix[3].y, 2.6 ) * max( 0.0, transformed.y ); // a pole is on a spring: it lies down for whoever rides into it, and gives way to the lens
      transformed += ( transpose( mat3( instanceMatrix ) ) * vec3( by_.x + 0.01, 0.0, by_.y ) ) * hit_ * 0.75 / max( 0.3, length( by_ ) ); transformed.y -= hit_ * 0.35;
      transformed.y *= 1.0 - low_ * ( 1.0 - smoothstep( 0.8, 2.4, length( by_ ) ) ); // the short post of a net has no spring, it goes down into the snow
      transformed.y *= mix( 1.0, smoothstep( 0.7, 1.9, distance( eye_, ray_ * k_ ) ), step( 0.0, k_ ) * step( k_, 0.92 ) * step( length( ray_ ), 14.0 ) ); // and so does any that would swing across the picture between the lens and the rider
      transformed *= step( 3.2, length( eye_ ) );` }), make = (geo, mat, n, cast) => { const m = new THREE.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m); return m; };
    const some = 1000, tint = (m) => { m.geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3).setUsage(THREE.DynamicDrawUsage)); return m; };
    this.left = tint(make(pole(false), tinted, some, true)); this.right = tint(make(pole(true), tinted, some, true)); this.posts = make(post(), kitMaterial(), 240, false);
    const face = new THREE.PlaneGeometry(1, 1); this.faces = make(face, patchLit(new THREE.MeshStandardMaterial({ roughness: 0.45, side: THREE.DoubleSide, alphaTest: 0.5 }), { key: 'piste-sign', uniforms: { tPrint: { value: this.print.texture } }, vertexPars: 'attribute vec4 aSheet; varying vec2 vSheet;', vertex: 'vSheet = aSheet.xy + uv * aSheet.zw; transformed *= step( 3.6, distance( instanceMatrix[3].xyz, cameraPosition ) );', // never across the lens
     
      fragmentPars: 'uniform sampler2D tPrint; varying vec2 vSheet;', fragmentColor: 'vec4 t_ = texture2D( tPrint, vSheet ); diffuseColor = vec4( gl_FrontFacing ? t_.rgb : vec3( 0.32, 0.34, 0.36 ), t_.a );' }), 260, false); face.setAttribute('aSheet', new THREE.InstancedBufferAttribute(new Float32Array(260 * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const net = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0); this.mesh = make(net, patchLit(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false }), { key: 'piste-net', vertexPars: 'varying vec2 vNet;', vertex: 'vNet = uv * vec2( length( instanceMatrix[0].xyz ), 1.7 );', fragmentPars: 'varying vec2 vNet;', // and it gives way to the lens
      fragmentColor: `vec2 g_ = vec2( vNet.x + vNet.y, vNet.x - vNet.y ) / 0.11, w_ = max( fwidth( g_ ), vec2( 0.01 ) ), l_ = 1.0 - smoothstep( vec2( 0.05 ), vec2( 0.05 ) + w_, abs( fract( g_ ) - 0.5 ) ); float far_ = clamp( max( w_.x, w_.y ) * 1.4 - 0.2, 0.0, 1.0 ), rope_ = step( 1.62, vNet.y ) + step( vNet.y, 0.05 );
        diffuseColor = vec4( ${NET.toArray().map((v) => v.toFixed(3)).join(', ')}, max( mix( max( l_.x, l_.y ), 0.42, far_ ), min( rope_, 1.0 ) ) * smoothstep( 0.8, 3.5, distance( vWPos, cameraPosition ) ) );` }), 460, false); this.heap = this._heap();
    this.flag = make(this._flag(), patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7, side: THREE.DoubleSide }), { key: 'piste-flag', vertexPars: 'uniform vec3 uFocus;', vertex: 'float lie_ = ( 1.0 - smoothstep( 0.5, 2.6, distance( instanceMatrix[3].xz, uFocus.xz ) ) ) * step( uFocus.y - instanceMatrix[3].y, 2.6 ); transformed.y *= 1.0 - 0.8 * lie_; transformed.z -= position.y * 0.8 * lie_; transformed *= step( 2.4, distance( instanceMatrix[3].xz, cameraPosition.xz ) ); /* it lies down for whoever hits it */ transformed.z += position.x * ( 0.30 * sin( uTime * 5.0 + position.y * 1.7 + instanceMatrix[3].x ) + 0.12 * sin( uTime * 9.3 + position.y * 3.1 ) );' }), this.flags.length, true); this.flag.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(this.flags.length * 3), 3).setUsage(THREE.DynamicDrawUsage);
  }

  /** The heaps: every piece runs from one sample of the edge to the next, and its shape across is that of snow pushed aside: steep towards the piste, lumpy on top, running out behind. */
  _heap() {
    const g = new THREE.InstancedBufferGeometry(), at = [], idx = [], across = [[-0.6, 0, -0.2], [-0.05, 0.5, -0.7], [0.5, 1, 0], [1.15, 0.62, 0.42], [2.1, -0.35, 0.2]], n = across.length, max = 1100; // metres out from the edge, height, and which way it faces
    for (let i = 0; i < 3; i++) for (const [o, h, f] of across) at.push(i / 2, h, o, f); for (let i = 0; i < 2; i++) for (let k = 0; k < n - 1; k++) { const a = i * n + k; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
    const v = new THREE.InterleavedBuffer(new Float32Array(at), 4); g.setAttribute('position', new THREE.InterleavedBufferAttribute(v, 3, 0)); g.setAttribute('aFace', new THREE.InterleavedBufferAttribute(v, 1, 3)); g.setIndex(idx);
    const d = (this.heapData = new THREE.InstancedInterleavedBuffer(new Float32Array(max * 12), 12)).setUsage(THREE.DynamicDrawUsage); ['aSeg', 'aLow', 'aOut'].forEach((name, i) => g.setAttribute(name, new THREE.InterleavedBufferAttribute(d, 4, i * 4))); g.instanceCount = 0;
    const m = new THREE.Mesh(g, patchLit(new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }), { key: 'piste-heap', vertexPars: `attribute vec4 aSeg, aLow, aOut; attribute float aFace; uniform vec3 uFocus; varying vec2 vHeap; varying vec3 vUp;
        float lump( vec2 p ) { vec2 i = floor( p ), f = p - i; f *= f * ( 3.0 - 2.0 * f ); vec4 h = fract( sin( vec4( dot( i, vec2( 12.99, 78.23 ) ), dot( i + vec2( 1, 0 ), vec2( 12.99, 78.23 ) ), dot( i + vec2( 0, 1 ), vec2( 12.99, 78.23 ) ), dot( i + 1.0, vec2( 12.99, 78.23 ) ) ) ) * 43758.5 ); return mix( mix( h.x, h.y, f.x ), mix( h.z, h.w, f.x ), f.y ); }`,
      vertex: `{ vec2 out_ = mix( aOut.xy, aOut.zw, position.x ), w_ = mix( aSeg.xy, aSeg.zw, position.x ); float tall_ = length( out_ ); out_ /= max( tall_, 0.001 ); w_ += out_ * position.z; float l_ = lump( w_ * 0.45 ), g_ = mix( mix( aLow.x, aLow.z, position.x ), mix( aLow.y, aLow.w, position.x ), clamp( ( position.z + 0.6 ) / 2.7, 0.0, 1.0 ) );
        tall_ *= smoothstep( ${HEAP.toFixed(1)}, ${(HEAP * 0.7).toFixed(1)}, distance( w_, cameraPosition.xz ) ) * smoothstep( 0.8, 3.0, distance( w_, uFocus.xz ) ); /* it gives way where the rider goes through */ transformed = vec3( w_.x, g_ - 0.22 + position.y * tall_ * ( 0.70 + 0.60 * l_ ), w_.y ); vHeap = vec2( position.y, l_ ); vUp = normalize( vec3( out_.x * aFace, 0.75, out_.y * aFace ) ); }`,
      fragmentPars: 'varying vec2 vHeap; varying vec3 vUp;', fragmentNormal: 'normal = normalize( mat3( viewMatrix ) * ( normalize( vUp ) + vec3( crumb.x, 0.0, crumb.y ) ) );',
      fragmentColor: 'if ( vWPos.y < uSnowLine - 140.0 ) discard; float close = 1.0 - smoothstep( 15.0, 70.0, distance( vWPos, cameraPosition ) ); vec2 at = vWPos.xz + vWPos.y * 0.6, crumb = ( vec2( vnoise( at * 1.9 ), vnoise( at.yx * 1.9 + 31.0 ) ) - 0.5 ) * 0.9 * close + ( vec2( vnoise( at * 6.0 ), vnoise( at.yx * 6.0 + 17.0 ) ) - 0.5 ) * 0.5 * close; diffuseColor.rgb = vec3( 0.86, 0.885, 0.915 ) * ( 0.90 + 0.12 * vHeap.y + 0.28 * ( crumb.x + crumb.y ) ) * mix( vec3( 0.50, 0.59, 0.72 ), vec3( 1.0 ), smoothstep( 0.25, 0.85, vHeap.x ) );' }));
    m.frustumCulled = false; m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m); return m;
  }

  /** Everything within sight goes into the lists; far poles are drawn a little thicker so that they do not flicker, and grow in at the end of the range. */
  _fill(eye) {
    const line = this.terrain.snowLine; if (this.at.distanceToSquared(eye) < MOVED * MOVED && line === this.line) return; this.at.copy(eye); this.line = line; let a = 0, b = 0, c = 0, d = 0, e = 0;
    const off = (p, far = RANGE) => { const x = p.x - eye.x, y = p.y - eye.y, z = p.z - eye.z, r = x * x + y * y + z * z; return r > far * far || p.y + 160 < line ? 0 : Math.sqrt(r) || 1; }, put = (mesh, i, x, y, z, w, h) => mesh.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q, _s.set(w, h, w)));
    for (const p of this.poles) { const r = off(p); if (!r) continue; const mesh = p.right ? this.right : this.left, i = p.right ? a : b; if (i >= mesh.instanceMatrix.count) continue; if (p.right) a++; else b++;
      if (p.cross) _q.setFromEuler(_e.set(0, p.yaw, p.cross, 'YXZ')); else _q.setFromEuler(_e.set(p.lean, 0, p.lean * 0.7)); const grow = Math.min(1, (RANGE - r) / 60); put(mesh, i, p.x - (p.cross ? Math.cos(p.yaw) * -p.cross * 1.1 : 0), p.y, p.z + (p.cross ? Math.sin(p.yaw) * -p.cross * 1.1 : 0), Math.max(p.big ? 1.25 : 1, r / (p.big ? 46 : 60)), grow * (p.tall || p.big || 1)); p.tint.toArray(mesh.geometry.attributes.aTint.array, i * 3); }
    for (const s of this.signs) { const r = off(s, s.seen); if (!r) continue; const up = s.seen ? Math.min(1, 0.15 + (s.seen - r) / 26) : 1; _q.setFromAxisAngle(_s.set(0, 1, 0), s.yaw); const cos = Math.cos(s.yaw), sin = Math.sin(s.yaw);
      for (const q of s.apart ? [-1, 1] : [0]) if (c < 240) put(this.posts, c++, s.x + cos * s.apart * q - sin * 0.05, s.y, s.z - sin * s.apart * q - cos * 0.05, Math.max(s.thick, r / 110), s.tall * up); if (s.apart > 6 && c < 240) { _q2.setFromAxisAngle(_s.set(0, 0, 1), -Math.PI / 2).premultiply(_q); this.posts.setMatrixAt(c++, _m.compose(_p.set(s.x - cos * s.apart, s.y + s.tall - 0.4, s.z + sin * s.apart), _q2, _s.set(Math.max(2.2, r / 160), 2 * s.apart, Math.max(2.2, r / 160)))); } // the rope a banner hangs from
      for (const f of s.faces) if (d < 260) { this.faces.setMatrixAt(d, _m.compose(_p.set(s.x, s.y + f.y * up, s.z), _q, _s.set(f.w * up, f.h * up, 1))); this.faces.geometry.attributes.aSheet.array.set(f.disc != null ? this.print.disc(f.disc) : f.bend ? this.print.bend(f.bend) : f.gate != null ? this.print.gate(f.gate) : this.print.board(f.board), d++ * 4); } }
    for (const { a: [x, y, z], b: [u, v, w] } of this.nets) { const r = off({ x, y, z }); if (e >= 460 || !r) continue; const l = Math.hypot(u - x, w - z) || 1; this.mesh.setMatrixAt(e++, _m.set(u - x, 0, -(w - z) / l, x, v - y, 1.7 * Math.min(1, (RANGE - r) / 60), 0, y - 0.05, w - z, 0, (u - x) / l, z, 0, 0, 0, 1)); }
    let f = 0; for (const { x, y, z, yaw, tall, tint, flip, race } of this.flags) { const r = off({ x, y, z }, race ? 240 : RANGE); if (r) { this.flag.setColorAt(f, tint); this.flag.setMatrixAt(f++, _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(_s.set(0, 1, 0), yaw + Math.PI), _s.set(Math.max(tall, r / 90) * (flip ? -1 : 1), Math.max(tall, r / 150), 1))); } } if (f) this.flag.instanceColor.needsUpdate = true;
    { const to = this.heapData.array, R = (HEAP + MOVED) ** 2, max = to.length / 12; let n = 0; for (const h of this.heaps) if (n < max && h.y + 130 > line && (h.x - eye.x) ** 2 + (h.z - eye.z) ** 2 < R && Math.abs(h.y - eye.y) < HEAP) to.set(h.d, n++ * 12); this.heap.geometry.instanceCount = n; this.heap.visible = n > 0; this.heapData.clearUpdateRanges(); this.heapData.addUpdateRange(0, n * 12); this.heapData.needsUpdate = true; }
    for (const [m, n, extra] of [[this.right, a, 'aTint'], [this.left, b, 'aTint'], [this.posts, c], [this.faces, d, 'aSheet'], [this.mesh, e], [this.flag, f]]) { m.count = n; m.visible = n > 0; if (!n) continue; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; if (extra) m.geometry.attributes[extra].needsUpdate = true; }
  }
}
