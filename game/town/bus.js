// Two small buses on the valley road. They keep to the right, slow down for bends, call at every stop, and wait for anyone who stands in the way.
import * as THREE from 'three';
import { Kit, PAINT, STEEL, LAMP, FABRIC } from '../kit.js';
import { roomMaterial } from '../transit/stock.js';
import { artGeometry, artMaterial } from '../art.js';
import { crash } from '../sports/common.js';

const { clamp } = THREE.MathUtils, TOP = 11, LANE = 1.65, HALF = 4.6, WIDE = 1.2, FAR = 1600, BREAK = 14;
// the side in section, from the skirt to the crown: [height, half width]
const SIDE = [[0.34, 1.14], [0.8, 1.2], [1.28, 1.2], [2.35, 1.15], [2.72, 1.06], [2.9, 0.82], [2.95, 0]], cream = [PAINT, 0xe9e2cd, { rough: 0.35, snow: false }], green = [PAINT, 0x1f4a3c, { rough: 0.35, snow: false }], dark = [PAINT, 0x17191b, { rough: 0.7, snow: false }], grey = [PAINT, 0x8d9498, { rough: 0.5, snow: false }];
const at = (z, w, r, s, lean) => [s * SIDE[r][1] * w, SIDE[r][0], z - lean * Math.max(0, SIDE[r][0] - 1.1)];
// sections along the bus: z, width factor, how far the face leans back, and what fills the side up to the next one: [left, right]
const CUTS = [[-4.6, 0.9, -0.05, 'wall', 'wall'], [-4.42, 1, 0, 'wall', 'wall'], [-3.9, 1, 0, 'pane', 'pane'], [-2.5, 1, 0, 'post', 'post'], [-2.38, 1, 0, 'pane', 'pane'], [-1, 1, 0, 'post', 'post'], [-0.88, 1, 0, 'pane', 'door'], [0.42, 1, 0, 'post', 'post'], [0.54, 1, 0, 'pane', 'pane'], [1.95, 1, 0, 'post', 'post'], [2.07, 1, 0, 'pane', 'pane'], [3.1, 1, 0, 'post', 'post'], [3.22, 1, 0, 'pane', 'door'], [4.2, 1, 0, 'post', 'post'], [4.42, 1, 0, 'wall', 'wall'], [4.6, 0.88, 0.13]];

function build() {
  const k = new Kit(), pos = [], nrm = [], idx = [], pane = (q) => { const v = pos.length / 3, a = new THREE.Vector3(...q[1]).sub(new THREE.Vector3(...q[0])), n = a.cross(new THREE.Vector3(...q[3]).sub(new THREE.Vector3(...q[0]))).normalize(); for (const p of q) { pos.push(...p); nrm.push(n.x, n.y, n.z); } idx.push(v, v + 1, v + 2, v, v + 2, v + 3); };
  for (let i = 0; i < CUTS.length - 1; i++) for (const s of [1, -1]) { // right hand is -x
    const a = CUTS[i], b = CUTS[i + 1], kind = a[s > 0 ? 3 : 4], quad = (r, q = r + 1) => { const c = [at(b[0], b[1], r, s, b[2]), at(a[0], a[1], r, s, a[2]), at(a[0], a[1], q, s, a[2]), at(b[0], b[1], q, s, b[2])]; return s > 0 ? c : c.reverse(); };
    if (kind === 'door') { k.mat(...grey); const c = quad(0, 3), z = (a[0] + b[0]) / 2; pane(c); for (const u of [a[0] + 0.04, z, b[0] - 0.04]) k.box(-1.17, 1.35, u, 0.05, 2.0, 0.05); for (const y of [0.4, 2.33]) k.box(-1.17, y, z, 0.05, 0.06, b[0] - a[0]); }
    else { k.mat(...dark).quad(...quad(0)).mat(...green).quad(...quad(1)); if (kind !== 'pane') k.mat(...(kind === 'post' ? dark : cream)).quad(...quad(2)); else pane(quad(2)); }
    k.mat(...cream).quad(...quad(3)).quad(...quad(4)).quad(...quad(5));
  }
  for (const e of [CUTS[0], CUTS[CUTS.length - 1]]) for (let r = 0; r < 6; r++) { const front = e[0] > 0, c = [at(e[0], e[1], r, 1, e[2]), at(e[0], e[1], r, -1, e[2]), at(e[0], e[1], r + 1, -1, e[2]), at(e[0], e[1], r + 1, 1, e[2])], q = front ? c.reverse() : c; if (r === 2) { pane(q); k.mat(...cream); for (const s of [-1, 1]) k.beam(at(e[0], e[1] * 0.98, 2, s, e[2]), at(e[0], e[1] * 0.98, 3, s, e[2]), 0.09); } else k.mat(...(r === 0 ? dark : r === 1 ? green : cream)).quad(...q); }
  k.mat(PAINT, 0xc9a24a, { rough: 0.4, snow: false }); for (const s of [-1, 1]) k.box(s * 1.2, 1.29, s > 0 ? 0 : -2.65, 0.02, 0.05, s > 0 ? 8.7 : 3.5); // a gold line below the windows
  for (const z of [-2.75, 2.35]) for (const s of [-1, 1]) { k.mat(...dark).tube([s * 0.9, 0.46, z], [s * 1.17, 0.46, z], 0.46, 0.46, 16).mat(STEEL, 0xa8adb0, { rough: 0.4, snow: false }).tube([s * 1.16, 0.46, z], [s * 1.185, 0.46, z], 0.25, 0.2, 12); k.mat(...dark); for (let i = 0; i < 7; i++) { const a = (i - 0.5) / 6 * Math.PI, b = (i + 0.5) / 6 * Math.PI; k.beam([s * 1.16, 0.46 + Math.sin(a) * 0.55, z + Math.cos(a) * 0.55], [s * 1.16, 0.46 + Math.sin(b) * 0.55, z + Math.cos(b) * 0.55], 0.14, 0.12); } }
  k.mat(...dark).box(0, 0.42, 4.62, 2.05, 0.22, 0.14).box(0, 0.42, -4.64, 2.05, 0.22, 0.14).box(0, 0.32, 0, 1.7, 0.12, 8.6); k.mat(LAMP, 0xfff2dc, { snow: false }); for (const s of [-1, 1]) k.box(s * 0.78, 0.86, 4.58, 0.3, 0.17, 0.08); k.mat(PAINT, 0x8f1410, { rough: 0.25, snow: false }); for (const s of [-1, 1]) k.box(s * 0.9, 1.02, -4.62, 0.12, 0.36, 0.05);
  k.mat(...dark); for (const s of [-1, 1]) k.beam([s * 1.06, 2.3, 4.5], [s * 1.36, 2.2, 4.72], 0.035).box(s * 1.38, 1.98, 4.72, 0.16, 0.34, 0.06); for (const s of [-0.5, 0.5]) k.beam([s, 1.3, 4.6], [s + 0.42, 1.95, 4.53], 0.025); k.box(0, 2.99, -1.6, 1.4, 0.16, 1.9);
  // inside: floor, ceiling, lamps, seats in pairs, the driver's place, poles
  k.mat(PAINT, 0x44474a, { rough: 0.9, snow: false }).box(0, 0.5, 0, 2.2, 0.06, 8.7).mat(...cream).quad([-1, 2.68, -4.3], [1, 2.68, -4.3], [1, 2.68, 4.2], [-1, 2.68, 4.2]).mat(LAMP, 0xffe9c8, { snow: false }).box(0, 2.66, 0, 0.16, 0.03, 7);
  const seat = (x, z) => { k.mat(FABRIC, 0x7a2f28, { rough: 0.9, snow: false }).box(x, 0.98, z, 0.84, 0.12, 0.44).box(x, 1.36, z - 0.24, 0.84, 0.7, 0.09); k.mat(...grey).box(x, 0.72, z, 0.12, 0.42, 0.3).box(x, 1.74, z - 0.25, 0.8, 0.05, 0.06); };
  for (const z of [-3.7, -2.95, -2.2, -1.45, 0.9, 1.65]) seat(0.68, z); for (const z of [-3.7, -2.95, -2.2, -1.45, 0.9, 1.65, 2.4]) seat(-0.68, z);
  k.mat(FABRIC, 0x2b3033, { rough: 0.9, snow: false }).box(0.6, 1.0, 3.45, 0.5, 0.12, 0.48).box(0.6, 1.42, 3.2, 0.5, 0.8, 0.1).mat(...dark).box(0, 0.95, 4.25, 2.0, 0.7, 0.4).tube([0.6, 1.34, 3.98], [0.6, 1.4, 3.92], 0.22, 0.22, 14); k.mat(STEEL, 0xc9a24a, { rough: 0.35, snow: false }); for (const [x, z] of [[-0.35, 0.48], [-0.35, -0.95], [0.3, 0.3], [-0.35, 3.1]]) k.tube([x, 0.5, z], [x, 2.68, z], 0.018, 0.018, 6, false);
  // a driver, seen as cap, shoulders and arms
  k.mat(PAINT, 0x23384a, { rough: 0.9, snow: false }).box(0.6, 1.38, 3.42, 0.44, 0.56, 0.26); for (const s of [-1, 1]) k.beam([0.6 + s * 0.24, 1.54, 3.45], [0.6 + s * 0.17, 1.4, 3.88], 0.1); k.mat(PAINT, 0xc79a7c, { rough: 0.8, snow: false }).tube([0.6, 1.66, 3.44], [0.6, 1.92, 3.46], 0.09, 0.1, 9).mat(PAINT, 0x1b2a38, { rough: 0.8, snow: false }).tube([0.6, 1.9, 3.46], [0.6, 1.98, 3.46], 0.115, 0.12, 10).box(0.6, 1.9, 3.58, 0.18, 0.02, 0.12);
  const glass = new THREE.BufferGeometry(); glass.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); glass.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); glass.setIndex(idx); return { body: k.build(), glass };
}

export class Buses {
  constructor(group, glassMaterial, T, { road, stops }) {
    this.T = T; this.road = road; this.calls = [1, -1].map((way) => stops.filter((s) => s.way === way).map((s) => s.s).sort((a, b) => way * (a - b)));
    const { n } = road, y = new Float32Array(n), p = {}; for (let i = 0; i < n; i++) y[i] = T.height(road.x[i], road.z[i]); this.y = y.map((_, i) => { let a = 0, c = 0; for (let j = -3; j <= 3; j++) if (y[i + j] !== undefined) { a += y[i + j]; c++; } return a / c; });
    this.limit = y.map((_, i) => { const a = road.at(i * 2 - 8, {}), b = road.at(i * 2 + 8, {}), turn = Math.acos(clamp(a.tx * b.tx + a.tz * b.tz, -1, 1)) / 16; return clamp(Math.sqrt(1.7 / Math.max(turn, 0.005)), 2.6, TOP); });
    const { body, glass } = build(), inst = (geo, mat, order) => { const m = new THREE.InstancedMesh(geo, mat, 2); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = !mat.transparent; m.receiveShadow = !mat.transparent; if (order) m.renderOrder = order; group.add(m); return m; };
    body.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(6).fill(1), 3));
    const names = artGeometry([{ name: 'blind_valley', x: 0, y: 2.55, z: 4.46, w: 0.95 }, { name: 'number_31', x: 0.72, y: 1.04, z: 4.63, w: 0.26 }, { name: 'number_31', x: -0.6, y: 1.04, z: -4.62, yaw: Math.PI, w: 0.26 }, { name: 'livery_crest', x: 1.215, y: 1.02, z: 3.8, yaw: Math.PI / 2, w: 0.42 }, { name: 'livery_crest', x: -1.215, y: 1.02, z: -3.4, yaw: -Math.PI / 2, w: 0.42 }, { name: 'livery_valley', x: 1.21, y: 1.04, z: -1, yaw: Math.PI / 2, w: 2.6 }].map((q) => ({ snow: false, ...q })));
    this.meshes = [inst(body, roomMaterial([1.1, 0.5, 2.7, 4.3])), inst(glass, glassMaterial, 4), inst(names, artMaterial({ blend: true }), 3)];
    const { length } = road; this.cars = [[0.16, 1], [0.7, -1]].map(([f, way]) => ({ s: length * f, way, v: 0, rest: 0, next: 0, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), yaw: 0 })); for (const c of this.cars) { this._aim(c); this._pose(c); }
    this._m = new THREE.Matrix4(); this._one = new THREE.Vector3(1, 1, 1); this._p = p; this._n = new THREE.Vector3();
  }
  _aim(c) { const list = this.calls[c.way > 0 ? 0 : 1]; c.next = list.findIndex((s) => (s - c.s) * c.way > 1); }
  /** Stand on the right-hand lane with all four wheels on the road. */
  _pose(c) {
    const { road, y } = this, p = (this._p ||= {}), H = (s) => { const u = clamp(s / 2, 0, road.n - 1.001), i = u | 0; return y[i] + (y[i + 1] - y[i]) * (u - i); }; road.at(c.s, p);
    c.yaw = Math.atan2(p.tx * c.way, p.tz * c.way); c.pos.set(p.x - p.tz * c.way * LANE, H(c.s) + 0.03, p.z + p.tx * c.way * LANE); const l = this.T.height(c.pos.x + p.tz * c.way * -1, c.pos.z + p.tx * c.way), r = this.T.height(c.pos.x + p.tz * c.way, c.pos.z - p.tx * c.way); c.pos.y = Math.max(c.pos.y, (l + r) / 2 + 0.02);
    _e.set(-Math.atan2(H(c.s + 2.5) - H(c.s - 2.5), 5) * c.way, c.yaw, clamp((r - l) / 2, -0.06, 0.06), 'YXZ'); c.quat.setFromEuler(_e);
  }
  /** Before each fixed step of the player's: drive, and let nobody walk through the bus. */
  step(player, dt) {
    const p = player.pos, end = this.road.length;
    for (const c of this.cars) {
      const dx = p.x - c.pos.x, dz = p.z - c.pos.z, sin = Math.sin(c.yaw), cos = Math.cos(c.yaw), along = dx * sin + dz * cos, side = dx * cos - dz * sin, level = Math.abs(p.y - c.pos.y - 1) < 3, d2 = dx * dx + dz * dz;
      let want = this.limit[clamp(Math.round(c.s / 2), 0, this.limit.length - 1)]; for (const a of [8, 16, 26]) want = Math.min(want, Math.sqrt(this.limit[clamp(Math.round((c.s + a * c.way) / 2), 0, this.limit.length - 1)] ** 2 + 2 * 1.1 * a));
      const stop = c.next >= 0 ? this.calls[c.way > 0 ? 0 : 1][c.next] : c.way > 0 ? end - 12 : 12, left = (stop - c.s) * c.way; want = Math.min(want, Math.sqrt(Math.max(0, 2 * 1.1 * (left - 0.3))));
      const ahead = along - HALF, slack = Math.abs(side) - WIDE; if (level && ahead > -1 && ahead < 40 && slack < 1) want = Math.min(want, Math.sqrt(Math.max(0, 2 * 3.2 * (ahead - 2.2))));
      if (c.rest > 0) { c.rest -= dt; want = 0; if (c.rest <= 0) { if (c.next >= 0) { c.next = c.next + 1 < this.calls[c.way > 0 ? 0 : 1].length ? c.next + 1 : -1; } else if (d2 > 160 * 160) { c.way = -c.way; this._aim(c); } else c.rest = 2; } } // turns round when nobody is there to see it
      else if (left < 0.6) c.rest = c.next >= 0 ? BREAK : 25;
      c.v += clamp(want - c.v, -4.5 * dt, 1.1 * dt); if (c.v > 0) { c.s = clamp(c.s + c.v * c.way * dt, 0, end); if (d2 < FAR * FAR) this._pose(c); else { const q = this.road.at(c.s, this._p); c.pos.x = q.x; c.pos.z = q.z; } }
      if (!level || p.y > c.pos.y + 3.1 || Math.abs(along) > HALF + 0.35 || Math.abs(side) > WIDE + 0.38) continue;
      const front = HALF + 0.35 - Math.abs(along) < WIDE + 0.38 - Math.abs(side), g = Math.sign(front ? along : side) || 1, n = front ? this._n.set(sin * g, 0, cos * g) : this._n.set(cos * g, 0, -sin * g), push = front ? HALF + 0.37 - Math.abs(along) : WIDE + 0.4 - Math.abs(side), into = player.vel.dot(n), hit = -into > 7 || front && g > 0 && c.v > 4;
      p.addScaledVector(n, push); p.y = Math.max(p.y, this.T.height(p.x, p.z)); if (into < 0) player.vel.addScaledVector(n, -into); if (hit) crash(player, this.world, 'train', Math.max(c.v, -into), n);
    }
  }
  update(eye) {
    let n = 0; for (const c of this.cars) if (c.pos.distanceToSquared(eye) < FAR * FAR) { this._m.compose(c.pos, c.quat, this._one); for (const m of this.meshes) m.setMatrixAt(n, this._m); n++; }
    for (const m of this.meshes) { m.count = n; m.visible = n > 0; if (n) m.instanceMatrix.needsUpdate = true; }
  }
}
const _e = new THREE.Euler();
