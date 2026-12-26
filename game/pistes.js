// How a piste is marked, the Swiss way: poles in its colour along both edges, those on the right of the rider with an orange head; its number on a disc now and then;
// arrow boards where runs begin; and nets with crossed poles only where the ground drops away beside the snow. The run (game/run/course.js) is marked as for a race:
// pairs of tall blue poles, boards with arrows round the outside of every bend, and nets behind them. All of it is five draws, filled with what is near.
import * as THREE from 'three';
import { Kit, kitMaterial, PAINT, STEEL } from './kit.js';
import { patchLit } from './lighting.js';
import { pisteRuns } from './earth/pistes.js';
import { trace } from './earth/trace.js';
import { Course, LIP } from './run/course.js';

export const COLOURS = ['#1f5fae', '#cf1f26', '#17181a']; // blue, red, black
const TINT = COLOURS.map((c) => new THREE.Color(c)), ORANGE = '#f26a1b', NET = new THREE.Color(0xe8481c), WARN = new THREE.Color(0xf6c400), RACE = new THREE.Color('#0d3fc4');
const RANGE = 460, SPACING = 28, DISC = 170, MOVED = 12, SHEET = 2048, ROW = 80; // metres seen, between poles and between discs, and before the lists are filled again; pixels
const PAIRS = 24, BEND = 210, TURN = 3; // metres from one pair of poles of the run to the next; a bend tighter than this has boards and nets on its outside; the number of rows an arrow board of a bend takes on the sheet
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(), _e = new THREE.Euler();

function pole(right) {
  const k = new Kit().mat(PAINT, 0xffffff, { rough: 0.5, snow: false, paint: true }).tube([0, -0.4, 0], [0, right ? 1.5 : 1.95, 0], 0.034, 0.03, 7, !right);
  if (right) k.mat(PAINT, ORANGE, { rough: 0.45, snow: false }).tube([0, 1.5, 0], [0, 2.05, 0], 0.036, 0.034, 7); return k.build();
}
const post = () => new Kit().mat(STEEL, 0x8e9396, { snow: false }).tube([0, -0.5, 0], [0, 1, 0], 0.03, 0.03, 7).build(); // stretched to the height its sign needs

/** The printed sheet: a disc for every number in its colour, and an arrow board for every run that begins at a sign. */
class Print {
  constructor(discs, boards) {
    this.discs = discs; this.boards = boards; this.top = Math.ceil(discs.length / 16) * 128; this.bends = this.top + Math.ceil(boards.length / 4) * ROW; const h = this.bends + ROW * TURN; this.h = 2 ** Math.ceil(Math.log2(Math.max(h, 256)));
    this.canvas = document.createElement('canvas'); this.canvas.width = SHEET; this.canvas.height = this.h; const t = (this.texture = new THREE.CanvasTexture(this.canvas)); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8;
    this.draw(); document.fonts?.load('700 48px "Oberland Plate"').then(() => { this.draw(); t.needsUpdate = true; });
  }
  /** Where something lies on the sheet: u, v, width, height. */
  disc(i) { return [(i % 16) * 128 / SHEET, 1 - ((i >> 4) * 128 + 128) / this.h, 128 / SHEET, 128 / this.h]; }
  board(i) { return [(i % 4) / 4, 1 - (this.top + (i >> 2) * ROW + ROW) / this.h, 1 / 4, ROW / this.h]; }
  bend(way) { return [way < 0 ? 0.25 : 0, 1 - (this.bends + ROW * TURN) / this.h, 1 / 4, ROW * TURN / this.h]; }
  draw() {
    const g = this.canvas.getContext('2d'), face = (px) => `700 ${px}px "Oberland Plate", "Helvetica Neue", Arial, sans-serif`; g.clearRect(0, 0, SHEET, this.h); g.textBaseline = 'middle';
    this.discs.forEach(({ number, grade }, i) => { const x = (i % 16) * 128 + 64, y = (i >> 4) * 128 + 64; for (const [r, c] of [[62, '#f7f7f4'], [55, COLOURS[grade]]]) { g.fillStyle = c; g.beginPath(); g.arc(x, y, r, 0, 7); g.fill(); } g.fillStyle = '#ffffff'; g.textAlign = 'center'; g.font = face(66); g.fillText(number, x, y + 4); });
    for (const way of [1, -1]) { // three arrows pointing round the bend, white on blue
      g.save(); g.translate(way < 0 ? 1024 : 0, this.bends); g.scale(way, 1); const H = ROW * TURN; g.fillStyle = '#f7f7f4'; g.fillRect(2, 2, 508, H - 4); g.fillStyle = '#0d3fc4'; g.fillRect(14, 14, 484, H - 28); g.fillStyle = '#ffffff';
      for (let i = 0; i < 3; i++) { const x = 46 + i * 146; g.beginPath(); g.moveTo(x, 34); g.lineTo(x + 62, 34); g.lineTo(x + 128, H / 2); g.lineTo(x + 62, H - 34); g.lineTo(x, H - 34); g.lineTo(x + 66, H / 2); g.fill(); } g.restore();
    }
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
    this.terrain = terrain; this.group = new THREE.Group(); this.poles = []; this.signs = []; this.nets = []; const T = terrain, earth = data.earth, H = (x, z) => T.height(x, z), runs = pisteRuns(), discs = [], boards = [], starts = [];
    runs.forEach((run) => {
      const t = trace(run.line, 4, 4), wide = (k) => { const f = t.own[k], i = f | 0; return run.half[i] + ((run.half[i + 1] ?? run.half[i]) - run.half[i]) * (f - i); }, on = (k, o) => [t.x[k] - t.tz[k] * o, t.z[k] + t.tx[k] * o]; if (t.length < 60) return; // +o is to the right going down: x is east and z south
      const free = (x, z, by = 6) => earth.raced(x, z) <= -by; // where the run goes only its own marks stand
      const print = run.number ? discs.findIndex((d) => d.number === run.number && d.grade === run.grade) : -1, disc = run.number && print < 0 ? discs.push(run) - 1 : print; let next = 40;
      for (const side of [1, -1]) for (let s = side > 0 ? 6 : 6 + SPACING / 2; s < t.length - 4; s += SPACING) {
        const k = Math.min(t.n - 1, Math.round(s / t.gap)), w = wide(k), [x, z] = on(k, side * (w + 0.6)); if (!T.inside(x, z, 40) || !free(x, z) || earth.groomed(x, z) > 0.9 || earth.groomed(...on(k, side * (w - 3))) < 0.5) continue; // not in the middle of another run, nor against a house
        const lean = Math.sin(x * 12.9 + z * 78.2) * 0.05; this.poles.push({ x, y: H(x, z), z, tint: TINT[run.grade], right: side > 0, lean });
        if (side > 0 && disc >= 0 && s > next) { next = s + DISC; const a = Math.atan2(-t.tx[k], -t.tz[k]), [u, v] = on(k, w + 1.3); this._sign(u, H(u, v), v, a, 1.75, [{ disc, w: 0.62, h: 0.62, y: 2.0 }]); }
      }
      for (const side of [1, -1]) { // a net wherever a fall would not stop beside the run
        let from = null; for (let k = 0; k < t.n; k += 2) { const w = wide(k), a = on(k, side * (w + 1)), b = on(k, side * (w + 16)), c = on(k, side * (w + 35)), y = H(...a), bad = T.inside(...c, 40) && free(...a, 7.5) && y - H(...b) > 13 && y - H(...c) > 24 && earth.groomed(...on(k, side * (w + 6))) < 0 && earth.groomed(...on(k, side * (w - 3))) > 0.5, at = on(k, side * (w + 1.6));
          if (bad && from) { this.nets.push({ a: from, b: [at[0], H(...at), at[1]] }); if (this.nets.length % 4 === 1) for (const q of [-1, 1]) this.poles.push({ x: a[0], y, z: a[1], tint: WARN, cross: q * 0.55, yaw: Math.atan2(t.tx[k], t.tz[k]) }); } from = bad ? [at[0], H(...at), at[1]] : null; }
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
    this._race(earth, H);
    this.print = new Print(discs, boards); this.warm = true; this._meshes(); this.at = new THREE.Vector3(1e9, 0, 0); terrain.followers.push((camera) => this._fill(camera.position));
  }

  /** The run: both its edges, and on the outside of its bends what stops you and what tells you in time. */
  _race(earth, H) {
    const c = new Course(), on = (s, side, out) => { const q = c.point(s), w = side * (q.half + out); return [q.x - Math.cos(q.yaw) * w, q.z + Math.sin(q.yaw) * w, q]; }, bend = (s) => { const d = c.point(s + 14).yaw - c.point(s - 14).yaw; return Math.atan2(Math.sin(d), Math.cos(d)) / 28; };
    for (let s = 4; s < LIP - 4; s += PAIRS) for (const side of [1, -1]) { const [x, z] = on(s, side, 0.5); this.poles.push({ x, y: H(x, z), z, tint: RACE, right: side > 0, lean: 0, big: 1.6 }); }
    const net = (s, side, out) => { const [x, z] = on(s, side, out); return [x, H(x, z), z]; }, stop = new Map();
    for (let s = 30; s < LIP - 60; s += 6) for (const side of [1, -1]) { // round the outside of a bend, and wherever a fall would not stop beside the run
      const k = Math.max(...[-24, 0, 24].map((d) => bend(s + d) * side)), [a, b, d] = [2, 16, 35].map((o) => on(s, side, o)), y = H(a[0], a[1]), drop = y - H(b[0], b[1]) > 7 && y - H(d[0], d[1]) > 14; if (k > 1 / BEND || drop) stop.set(`${s} ${side}`, [s, side]);
    }
    for (const [s, side] of stop.values()) this.nets.push({ a: net(s, side, 4.5), b: net(s + 6, side, 4.5) });
    for (let s = 40, last = -1e9; s < LIP - 80; s += 4) { // boards where a bend sets in, three to a bend
      const k = bend(s + 20), way = Math.sign(k); if (Math.abs(k) < 1 / BEND || s < last) continue; let to = s; while (to < LIP - 80 && bend(to + 20) * way > 1 / BEND) to += 4; last = to + 20; if (to - s < 16) continue;
      for (const at of [s, (s + to) / 2 + 12, to + 24]) { const [x, z] = on(at, way, 5.6), from = c.point(Math.max(0, at - 85)); this._sign(x, H(x, z), z, Math.atan2(from.x - x, from.z - z), 2.6, [{ bend: -way, w: 3.4, h: 1.6, y: 1.9 }], 1.3); }
    }
  }

  _sign(x, y, z, yaw, tall, faces, apart = 0) { this.signs.push({ x, y, z, yaw, tall, faces, apart }); }

  _meshes() {
    const tinted = kitMaterial({ tint: true }), make = (geo, mat, n, cast) => { const m = new THREE.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.count = 0; m.frustumCulled = false; m.castShadow = cast; m.receiveShadow = true; m.matrixAutoUpdate = false; this.group.add(m); return m; };
    const some = 900, tint = (m) => { m.geometry.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(m.instanceMatrix.count * 3), 3).setUsage(THREE.DynamicDrawUsage)); return m; };
    this.left = tint(make(pole(false), tinted, some, true)); this.right = tint(make(pole(true), tinted, some, true)); this.posts = make(post(), kitMaterial(), 160, false);
    const face = new THREE.PlaneGeometry(1, 1); this.faces = make(face, patchLit(new THREE.MeshStandardMaterial({ roughness: 0.45, side: THREE.DoubleSide, alphaTest: 0.5 }), { key: 'piste-sign', uniforms: { tPrint: { value: this.print.texture } }, vertexPars: 'attribute vec4 aSheet; varying vec2 vSheet;', vertex: 'vSheet = aSheet.xy + uv * aSheet.zw;',
      fragmentPars: 'uniform sampler2D tPrint; varying vec2 vSheet;', fragmentColor: 'vec4 t_ = texture2D( tPrint, vSheet ); diffuseColor = vec4( gl_FrontFacing ? t_.rgb : vec3( 0.32, 0.34, 0.36 ), t_.a );' }), 200, false); face.setAttribute('aSheet', new THREE.InstancedBufferAttribute(new Float32Array(200 * 4), 4).setUsage(THREE.DynamicDrawUsage));
    const net = new THREE.PlaneGeometry(1, 1).translate(0.5, 0.5, 0); this.mesh = make(net, patchLit(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide, transparent: true, depthWrite: false }), { key: 'piste-net', vertexPars: 'varying vec2 vNet;', vertex: 'vNet = uv * vec2( length( instanceMatrix[0].xyz ), 1.7 );', fragmentPars: 'varying vec2 vNet;',
      fragmentColor: `vec2 g_ = vec2( vNet.x + vNet.y, vNet.x - vNet.y ) / 0.11, w_ = max( fwidth( g_ ), vec2( 0.01 ) ), l_ = 1.0 - smoothstep( vec2( 0.05 ), vec2( 0.05 ) + w_, abs( fract( g_ ) - 0.5 ) ); float far_ = clamp( max( w_.x, w_.y ) * 1.4 - 0.2, 0.0, 1.0 ), rope_ = step( 1.62, vNet.y ) + step( vNet.y, 0.05 );
        diffuseColor = vec4( ${NET.toArray().map((v) => v.toFixed(3)).join(', ')}, max( mix( max( l_.x, l_.y ), 0.42, far_ ), min( rope_, 1.0 ) ) );` }), 260, false);
  }

  /** Everything within sight goes into the lists; far poles are drawn a little thicker so that they do not flicker, and grow in at the end of the range. */
  _fill(eye) {
    const line = this.terrain.snowLine; if (this.at.distanceToSquared(eye) < MOVED * MOVED && line === this.line) return; this.at.copy(eye); this.line = line; let a = 0, b = 0, c = 0, d = 0, e = 0;
    const off = (p) => { const x = p.x - eye.x, y = p.y - eye.y, z = p.z - eye.z, r = x * x + y * y + z * z; return r > RANGE * RANGE || p.y + 160 < line ? 0 : Math.sqrt(r) || 1; }, put = (mesh, i, x, y, z, w, h) => mesh.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q, _s.set(w, h, w)));
    for (const p of this.poles) { const r = off(p); if (!r) continue; const mesh = p.right ? this.right : this.left, i = p.right ? a : b; if (i >= mesh.instanceMatrix.count) continue; if (p.right) a++; else b++;
      if (p.cross) _q.setFromEuler(_e.set(0, p.yaw, p.cross, 'YXZ')); else _q.setFromEuler(_e.set(p.lean, 0, p.lean * 0.7)); const grow = Math.min(1, (RANGE - r) / 60); put(mesh, i, p.x - (p.cross ? Math.cos(p.yaw) * -p.cross * 1.1 : 0), p.y, p.z + (p.cross ? Math.sin(p.yaw) * -p.cross * 1.1 : 0), Math.max(p.big ? 2.6 : 1, r / (p.big ? 45 : 75)), grow * (p.big || 1)); p.tint.toArray(mesh.geometry.attributes.aTint.array, i * 3); }
    for (const s of this.signs) { const r = off(s); if (!r) continue; _q.setFromAxisAngle(_s.set(0, 1, 0), s.yaw); const cos = Math.cos(s.yaw), sin = Math.sin(s.yaw);
      for (const q of s.apart ? [-1, 1] : [0]) if (c < 160) put(this.posts, c++, s.x + cos * s.apart * q - sin * 0.05, s.y, s.z - sin * s.apart * q - cos * 0.05, Math.max(1, r / 110), s.tall);
      for (const f of s.faces) if (d < 200) { this.faces.setMatrixAt(d, _m.compose(_p.set(s.x, s.y + f.y, s.z), _q, _s.set(f.w, f.h, 1))); this.faces.geometry.attributes.aSheet.array.set(f.disc != null ? this.print.disc(f.disc) : f.bend ? this.print.bend(f.bend) : this.print.board(f.board), d++ * 4); } }
    for (const { a: [x, y, z], b: [u, v, w] } of this.nets) { if (e >= 260 || !off({ x, y, z })) continue; const l = Math.hypot(u - x, w - z) || 1; this.mesh.setMatrixAt(e++, _m.set(u - x, 0, -(w - z) / l, x, v - y, 1.7, 0, y - 0.05, w - z, 0, (u - x) / l, z, 0, 0, 0, 1)); }
    for (const [m, n, extra] of [[this.right, a, 'aTint'], [this.left, b, 'aTint'], [this.posts, c], [this.faces, d, 'aSheet'], [this.mesh, e]]) { m.count = n; m.visible = n > 0; if (!n) continue; m.instanceMatrix.clearUpdateRanges(); m.instanceMatrix.addUpdateRange(0, n * 16); m.instanceMatrix.needsUpdate = true; if (extra) m.geometry.attributes[extra].needsUpdate = true; }
  }
}
