// Forests: every tree stands where the Swiss surface model has a real crown, at its measured height.
// Four models of the same height and outline: single boughs close up, ragged tiers of them in the middle distance, then a few facets, then fewer.
// All trees lie sorted by place in one static table; each frame the stretches of it that can be seen are copied into one draw per model.
import * as THREE from 'three';
import { patchLit } from './lighting.js';
import { ORDER } from './terrain.js';
import { makeFoliageTexture, boughUv, leafUv, BARK_UV, HEART_UV, SOLID } from './foliage.js';
import { YARD_TREES } from './town/yard.js';

const _foot = new Float32Array(6);
const rand = (seed) => () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

/** Triangle soup with hand-set normals: foliage is shaded as a soft volume, not as flat cards. */
class Soup {
  constructor() { this.p = []; this.n = []; this.c = []; this.uv = []; }
  v(p, n, c, u = 0, v = 0) { this.p.push(...p); const l = Math.hypot(...n) || 1; this.n.push(n[0] / l, n[1] / l, n[2] / l); this.c.push(...c); this.uv.push(u, v); }
  build() {
    const g = new THREE.BufferGeometry();
    for (const [k, a, s] of [['position', this.p, 3], ['normal', this.n, 3], ['color', this.c, 3], ['uv', this.uv, 2]]) g.setAttribute(k, new THREE.Float32BufferAttribute(a, s));
    return g;
  }
}
const BARK = [0.060, 0.052, 0.045], DARK = [0.010, 0.017, 0.010], SHADE = [0.017, 0.028, 0.014], NEEDLE = [0.030, 0.052, 0.021], TIP = [0.056, 0.092, 0.030];
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const crown = (y) => 0.158 * Math.pow(Math.max(0, 1 - y), 0.80) * Math.min(1, 0.55 + y * 2.2); // outline shared by all spruces

function trunk(s, r, top, seg, foot = 1) {
  const rings = foot > 1 ? [[-0.02, foot], [0.025, 1.05], [top, 0]] : [[0, 1], [top, 0]]; // close up the roots spread a little
  for (let k = 1; k < rings.length; k++) for (let i = 0; i < seg; i++) {
    const [y0, f0] = rings[k - 1], [y1, f1] = rings[k], at = (j, y, f) => { const a = j / seg * 6.2832, n = [Math.cos(a), 0, Math.sin(a)]; return [[n[0] * r * f, y, n[2] * r * f], n, BARK, ...BARK_UV]; };
    s.v(...at(i, y0, f0)); s.v(...at(i, y1, f1)); s.v(...at(i + 1, y0, f0)); if (f1) { s.v(...at(i + 1, y0, f0)); s.v(...at(i, y1, f1)); s.v(...at(i + 1, y1, f1)); }
  }
}

/**
 * Spruce for close up: whorls of boughs, each with a curtain of twigs hanging below it, around a dark heart that stops the light.
 * The lower boughs hang and sweep up again at the tip, the upper ones reach for the light, and no two are equally long.
 * With `snow`, the same boughs carry only their load: a pad that is thick along the middle and wraps down over the edges.
 */
function spruceNear(snow) {
  const s = new Soup(), R = rand(7), levels = 17;
  if (!snow) {
    trunk(s, 0.0135, 0.8, 6, 1.7);
    for (let t = 0; t < 6; t++) { // the heart: dead inner twigs and shade
      const y0 = 0.075 + 0.85 * t / 6, y1 = Math.min(0.97, y0 + 0.235), turn = R() * 6.28, ring = []; for (let i = 0; i < 6; i++) { const a = turn + i / 6 * 6.2832, k = crown(y0) * (i & 1 ? 0.34 : 0.56); ring.push([Math.cos(a) * k, y0 + (i & 1 ? 0.02 : -0.012), Math.sin(a) * k]); }
      for (let i = 0; i < 6; i++) { const A = ring[i], B = ring[(i + 1) % 6], m = [A[0] + B[0], 0.05, A[2] + B[2]]; s.v(A, m, SHADE, ...HEART_UV); s.v([0, y1, 0], m, SHADE, ...HEART_UV); s.v(B, m, SHADE, ...HEART_UV); }
    }
  }
  for (let l = 0; l < levels; l++) {
    const f = l / (levels - 1), y0 = 0.07 + 0.87 * Math.pow(f, 0.94), n = Math.round(7.4 - 2.6 * f), turn = R() * 6.28;
    for (let b = 0; b < n; b++) {
      const a = turn + (b + (R() - 0.5) * 0.6) / n * 6.2832, L = crown(y0) * (0.72 + R() * 0.56) + 0.020, y = y0 + (R() - 0.5) * 0.050 * (1 - f * 0.6);
      const o = [Math.cos(a), Math.sin(a)], t = [-o[1], o[0]], sag = L * (0.62 - 0.80 * f) * (0.75 + R() * 0.5), wide = L * (0.46 + R() * 0.12) + 0.004, hang = wide * (0.50 - 0.22 * f + R() * 0.16), twist = (R() - 0.5) * 0.5, thick = 0.0045 + 0.040 * wide * (0.7 + R() * 0.6);
      const row = [[0, 0.004, 0.30], [0.52, -sag * 0.62, 1], [1, -sag * 0.86, 0.86]].map(([r, h, w], i) => [-1, 0, 1].map((side) => {
        const lie = side * w * wide, down = Math.abs(side) * w * hang - side * twist * w * wide, lift = snow ? (side ? -0.0012 : thick * (i === 1 ? 1.25 : i ? 0.3 : 0.7)) : 0;
        return [[o[0] * r * L + t[0] * lie, y + h - down + lift, o[1] * r * L + t[1] * lie], [o[0] * (0.35 + 0.35 * r) + t[0] * side * 0.45, 0.85, o[1] * (0.35 + 0.35 * r) + t[1] * side * 0.45], snow ? [0.8, 0.8, 0.8] : i === 0 ? DARK : mix3(NEEDLE, TIP, i === 1 ? 0.15 + 0.35 * Math.abs(side) : 1), ...boughUv(side * w, r)];
      }));
      for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) for (const q of [row[i][k], row[i][k + 1], row[i + 1][k + 1], row[i][k], row[i + 1][k + 1], row[i + 1][k]]) s.v(...q);
      if (snow || f > 0.86) continue;
      const drop = wide * (0.85 - 0.45 * f), half = R() < 0.5 ? -1 : 1, edge = [[0.14, row[0][1][0][1], 0.45], [0.58, y - sag * 0.66, 1], [0.94, y - sag * 0.84, 0.35]].map(([r, top, d]) => [0, 1].map((low) => // the curtain, half a bough on its side
        [[o[0] * r * L, top - low * d * drop, o[1] * r * L], [t[0] * half * 0.8 + o[0] * 0.3, 0.35 - 0.5 * low, t[1] * half * 0.8 + o[1] * 0.3], mix3(DARK, NEEDLE, 0.25 + 0.55 * r), ...boughUv(half * low * Math.min(1, d + 0.1), r)]));
      for (let i = 0; i < 2; i++) for (const q of [edge[i][0], edge[i][1], edge[i + 1][1], edge[i][0], edge[i + 1][1], edge[i + 1][0]]) s.v(...q);
    }
  }
  if (!snow) for (let i = 0; i < 3; i++) { // the leader
    const a = i * 2.094, o = [Math.cos(a), Math.sin(a)], w = 0.020; for (const [x, y, side, v] of [[-w, 0.90, -0.7, 0.3], [w, 0.90, 0.7, 0.3], [w * 0.5, 1.01, 0.5, 1], [-w, 0.90, -0.7, 0.3], [w * 0.5, 1.01, 0.5, 1], [-w * 0.5, 1.01, -0.5, 1]]) s.v([o[0] * x, y, o[1] * x], [o[0] * side, 0.7, o[1] * side], TIP, ...boughUv(side, v));
  }
  return s.build();
}

/** Overlapping skirts, each segment one bough wide. With `boughs` its hem is cut to the outline of the bough; without, `teeth` alone makes it jagged. */
function spruceTiers(tiers, seg, teeth, seed, overlap, boughs) {
  const s = new Soup(), R = rand(seed);
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers, y0 = 0.06 + 0.87 * f, last = t === tiers - 1, y1 = last ? 1.01 : Math.min(1, y0 + overlap / tiers), turn = R() * 6.28, ring = [];
    for (let i = 0; i < seg; i++) { const a = turn + (i + (R() - 0.5) * 0.4) / seg * 6.2832, k = crown(y0) * (boughs ? 1.18 + (R() - 0.5) * 0.7 : (i & 1 ? 1 - teeth : 1 + teeth) + (R() - 0.5) * 0.2) + (boughs && last ? 0.012 : 0); ring.push([Math.cos(a) * k, y0 - (boughs ? 0.075 * R() - 0.02 : i & 1 ? 0 : 0.045) * (1 - f), Math.sin(a) * k]); }
    for (let i = 0; i < seg; i++) {
      const A = ring[i], B = ring[(i + 1) % seg], c = (j) => mix3(NEEDLE, TIP, boughs ? 0.1 + 0.6 * R() : j & 1 ? 0.15 : 0.85), n = (P) => { const l = Math.hypot(P[0], P[2]) || 1; return [P[0] / l, 0.62, P[2] / l]; }, uv = (side, v) => (boughs ? boughUv(side, v) : HEART_UV);
      s.v(A, n(A), c(i), ...uv(-1, 1)); s.v([0, y1, 0], [A[0] + B[0], 0.05, A[2] + B[2]], last ? NEEDLE : mix3(DARK, NEEDLE, boughs ? 0.6 : 0), ...uv(0, 0.16)); s.v(B, n(B), c((i + 1) % seg), ...uv(1, 1));
    }
  }
  return s.build();
}

const LEAF = [0.104, 0.158, 0.038], LEAF_DARK = [0.030, 0.050, 0.015];
const LOBES = [[0, 0.63, 0, 0.27], [0.19, 0.50, 0.06, 0.20], [-0.16, 0.54, 0.13, 0.20], [-0.05, 0.47, -0.20, 0.20], [0.10, 0.76, -0.08, 0.19], [-0.10, 0.80, 0.05, 0.16]];
/** Maple, ash and birch: sprays of leaves over the lobes of the crown, darker towards the middle, on a trunk that forks. */
function broadLeaves(count, size, inner, seed) {
  const s = new Soup(), R = rand(seed); trunk(s, 0.020, 0.66, 5);
  for (const [x, y, z] of LOBES.slice(1, 5)) { const a = Math.atan2(z, x), w = 0.008; for (const q of [-1, 1]) for (const p of [[-w, 0.26], [w, 0.26], [0, 1]]) { const k = p[1] === 1; s.v([k ? x * 0.9 : -Math.sin(a) * p[0] * q, k ? y : 0.24 + Math.abs(p[0]), k ? z * 0.9 : Math.cos(a) * p[0] * q], [Math.cos(a), 0.2, Math.sin(a)], BARK, ...BARK_UV); } }
  for (let i = 0; i < count; i++) {
    const L = LOBES[i % LOBES.length], cy = R() * 1.8 - 0.8, sy = Math.sqrt(Math.max(0, 1 - cy * cy)), a = R() * 6.2832, d = [sy * Math.cos(a), cy, sy * Math.sin(a)], deep = i < count * inner ? 0.45 : 0.84 + R() * 0.30, r = L[3] * deep, c = [L[0] + d[0] * r, L[1] + d[1] * r, L[2] + d[2] * r];
    const z = new THREE.Vector3(d[0] + (R() - 0.5) * 1.5, d[1] + (R() - 0.5) * 1.5, d[2] + (R() - 0.5) * 1.5).normalize(), x = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).cross(z).normalize(), y = z.clone().cross(x), k = size * (0.8 + R() * 0.45);
    const col = mix3(LEAF_DARK, LEAF, deep < 0.5 ? 0.12 : 0.05 + 0.62 * Math.max(0, (c[1] - 0.32) / 0.62) + 0.38 * (1 - Math.min(1, Math.hypot(c[0], c[2]) / 0.42)) + R() * 0.12);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) s.v([c[0] + (x.x * u + y.x * v) * k, c[1] + (x.y * u + y.y * v) * k, c[2] + (x.z * u + y.z * v) * k], [d[0] + (x.x * u + y.x * v) * 0.35, d[1] + 0.35 + (x.y * u + y.y * v) * 0.35, d[2] + (x.z * u + y.z * v) * 0.35], col, ...leafUv(u, v));
  }
  return s.build();
}
/** Far off a broadleaf crown is a few great sprays of leaves round a dark heart, so that its edge stays ragged. */
function broadFar() {
  const s = new Soup(), R = rand(33), heart = new THREE.OctahedronGeometry(1, 0).attributes.position, v = new THREE.Vector3();
  for (let k = 0; k < heart.count; k++) { v.fromBufferAttribute(heart, k); s.v([v.x * 0.25, 0.56 + v.y * 0.24, v.z * 0.25], [v.x, v.y + 0.35, v.z], mix3(LEAF_DARK, LEAF, 0.05 + 0.25 * (v.y * 0.5 + 0.5)), ...HEART_UV); }
  for (const [turn, x, y, z, k] of [[0, 0.02, 0.62, 0, 0.37], [2.09, -0.03, 0.57, 0.03, 0.39], [4.19, 0.02, 0.54, -0.03, 0.38], [1.05, 0.19, 0.50, 0.08, 0.24], [3.3, -0.19, 0.48, -0.06, 0.25], [5.2, 0.02, 0.44, 0.2, 0.23], [0.5, -0.03, 0.80, 0.02, 0.22]]) {
    const c = Math.cos(turn), n = Math.sin(turn), tip = (R() - 0.5) * 0.5; for (const [a, b] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) { const h = y + b * k; s.v([x + c * a * k - n * b * k * tip, h, z + n * a * k + c * b * k * tip], [c * a - n * 0.4, b + 0.5, n * a + c * 0.4], mix3(LEAF_DARK, LEAF, 0.04 + 0.72 * Math.min(1, Math.max(0, (h - 0.24) / 0.7))), ...leafUv(a, b)); }
  }
  return s.build();
}

const NEAR = 0, MID = 1, FAR = 2, DIST = 3, SPRUCE = 0, LEAFY = 1;
const CELL = 64, SUB = 4; // metres per cell of the table, and cells per side of a data chunk
/** Furthest a crown reaches out at relative height f, per unit of width; boughs hang below where they start. */
const reach = (type, f) => (type ? (f > 0.22 && f < 1.02 ? 0.40 : 0) : f > 0.01 && f < 1.02 ? crown(Math.max(f, 0.05) + 0.03) * 1.3 + 0.015 : 0);
const tall = (type, q) => (q >> 16) * 0.25 * (type ? 1 : 1.08), wide = (type, q) => { const r = (q >> 8 & 127) / 127; return tall(type, q) * (type ? 1.05 + r * 0.4 : 0.82 + r * 0.42); };

// One tree is a vec4: where its trunk meets the ground, and a whole number holding a random byte, seven more random bits, whether it has leaves, and its height in quarter metres.
const PLACE = /* glsl */ `
  uint q_ = uint(aTree.w + 0.5); float r_ = float(q_ & 255u) / 255.0, r2_ = float((q_ >> 8u) & 127u) / 127.0; bool leafy_ = (q_ & 32768u) != 0u;
  float tall_ = float(q_ >> 16u) * (leafy_ ? 0.25 : 0.27), wide_ = tall_ * (leafy_ ? 1.05 + r2_ * 0.4 : 0.82 + r2_ * 0.42), a_ = r_ * 6.2832, l_ = (r2_ - 0.5) * (leafy_ ? 0.16 : 0.07);
  vec3 size_ = vec3(wide_, tall_, wide_ * (0.9 + r_ * 0.2)); mat3 turn_ = mat3(cos(a_), 0.0, -sin(a_), 0.0, 1.0, 0.0, sin(a_), 0.0, cos(a_)) * mat3(1.0, 0.0, 0.0, 0.0, cos(l_), sin(l_), 0.0, -sin(l_), cos(l_));`;

export class Trees {
  constructor(data, terrain, quality) {
    this.terrain = terrain; this.group = new THREE.Group();
    const { counts, records, chunks } = data.trees;
    this.n = chunks; this.cs = terrain.size / chunks; this.counts = counts; this.records = records;
    this.offsets = new Uint32Array(counts.length); for (let i = 1; i < counts.length; i++) this.offsets[i] = this.offsets[i - 1] + counts[i - 1];
    this.cleared = this._clearStrays(data.lines);
    this.uniforms = { uFoliage: { value: makeFoliageTexture() }, uWind: terrain.wind, uReach: { value: new THREE.Vector4() } }; this.parted = new Map(); this.table = null;
    const cut = { fade: this._material('near', true, true), cut: this._material('mid', false, true), snow: this._material('load', true, true, true), plain: this._material('far', false, false) };
    this.lists = []; const add = (level, type, geo, mat) => (this.lists[level * 2 + type] = this._list(level, type, geo, cut[mat]));
    add(NEAR, SPRUCE, spruceNear(false), 'fade'); add(NEAR, LEAFY, broadLeaves(120, 0.098, 0.2, 21), 'fade');
    add(MID, SPRUCE, spruceTiers(10, 7, 0, 3, 1.75, true), 'cut'); add(MID, LEAFY, broadLeaves(34, 0.175, 0.15, 5), 'cut');
    add(FAR, SPRUCE, spruceTiers(3, 5, 0.24, 5, 2.3), 'plain'); add(FAR, LEAFY, broadLeaves(11, 0.30, 0, 8), 'cut');
    add(DIST, SPRUCE, spruceTiers(2, 4, 0.10, 6, 1.7), 'plain'); add(DIST, LEAFY, broadFar(), 'cut');
    // snow on the boughs close up: a second skin over the same trees, only there at all where snow lies
    const near = this.lists[NEAR * 2 + SPRUCE], load = spruceNear(true), g = new THREE.InstancedBufferGeometry(); for (const k in load.attributes) g.setAttribute(k, load.attributes[k]);
    g.setAttribute('aLevel', new THREE.BufferAttribute(new Float32Array(load.attributes.position.count), 1)); g.setAttribute('aTree', near.trees); g.setAttribute('aFade', near.fade); g.instanceCount = 0; this.load = this._mesh(g, cut.snow, NEAR); near.load = this.load;
    // shadows come from a middle model of their own, which only the shadow map ever sees
    this.casters = [this._list(MID, SPRUCE, spruceTiers(8, 6, 0, 3, 1.75, true), cut.cut, true), this._list(MID, LEAFY, broadLeaves(26, 0.20, 0.1, 5), cut.cut, true)];
    this._picks = Array.from({ length: 8 }, () => []); this._pool = []; this._used = 0; this._box = new THREE.Box3(); this.setQuality(quality);
  }

  /** Apply a quality preset ({ treeFar, treeHi, shadowExtent }) without a reload. */
  setQuality(q) {
    this.shadowR = q.shadowExtent * 1.1; this.reach = [8 + q.treeHi * 0.14, q.treeHi, q.treeHi * 1.7, q.treeFar];
    this.uniforms.uReach.value.fromArray(this.reach); this.terrain.uniforms.uTreeFar.value = q.treeFar; this.terrain.grass.setQuality(q);
  }

  /** One draw: a model and the trees that currently wear it. Every vertex knows its level, because materials are shared and uniforms are not refreshed between their meshes. */
  _list(level, type, geo, material, caster = false) {
    const g = new THREE.InstancedBufferGeometry(); for (const k in geo.attributes) g.setAttribute(k, geo.attributes[k]); g.instanceCount = 0;
    g.setAttribute('aLevel', new THREE.BufferAttribute(new Float32Array(geo.attributes.position.count).fill(level), 1));
    const list = { level, type, g, cap: 0, count: 0, key: -1 }; this._grow(list, 512); if (level === NEAR) { list.fade = new THREE.InstancedBufferAttribute(new Float32Array(512).fill(1), 1).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aFade', list.fade); }
    list.mesh = this._mesh(g, material, level, caster); return list;
  }
  _mesh(g, material, level, caster = false) {
    const m = new THREE.Mesh(g, material); m.frustumCulled = false; m.matrixAutoUpdate = false; m.receiveShadow = level < FAR; m.renderOrder = level < FAR ? ORDER.trees + level * 0.1 : ORDER.farTrees + level * 0.1;
    if (caster) { let all = 0; m.castShadow = true; m.customDepthMaterial = this._depth(); m.onBeforeRender = () => { all = g.instanceCount; g.instanceCount = 0; }; m.onAfterRender = () => { g.instanceCount = all; }; }
    this.group.add(m); return m;
  }
  _grow(list, cap) {
    const old = list.trees; list.cap = cap; list.trees = new THREE.InstancedBufferAttribute(new Float32Array(cap * 4), 4).setUsage(THREE.DynamicDrawUsage); if (old) list.trees.array.set(old.array);
    if (old) { list.g.dispose(); list.load?.geometry.dispose(); } // three remembers how many instances the first buffers held
    list.g.setAttribute('aTree', list.trees);
  }
  /**
   * The surface model cannot tell a tree from a branch over the road, and reads the foot of a cliff as a very tall crown.
   * Drop trunks standing on roads, rails, in streams, on faces steeper than 60 degrees or over 42 m tall; height 0 marks them for everyone who reads the records.
   */
  _clearStrays(img) {
    const N = 4096, band = 512, cv = document.createElement('canvas'); cv.width = N; cv.height = band + 2;
    const cx = cv.getContext('2d', { willReadFrequently: true }), dv = this.records, rows = this.n * band / N, first = (row) => (row < this.n ? this.offsets[row * this.n] : this.offsets.at(-1) + this.counts.at(-1)); const roads = (this.terrain.roads = new Uint8Array(N * N)); let gone = 0; // the houses want the road mask too, and reading it twice is slow
    for (let b = 0; b < N / band; b++) {
      cx.clearRect(0, 0, N, band + 2); cx.drawImage(img, 0, b * band - 1, N, band + 2, 0, 0, N, band + 2);
      const px = cx.getImageData(0, 0, N, band + 2).data;
      for (let i = 0, o = b * band * N, q = N * 4; i < band * N; i++, q += 4) if (px[q] && px[q + 2] <= 60) roads[o + i] = px[q]; // no road where rails lie
      for (let k = first(b * rows), end = first((b + 1) * rows); k < end; k++) { // the records come sorted by chunk, so each band has its own stretch
        const o = k * 6, j = Math.min((b + 1) * band - 1, Math.max(b * band, dv.getUint16(o + 2, true) >> 4));
        const i = Math.min(N - 2, Math.max(1, dv.getUint16(o, true) >> 4)), p = ((j - b * band + 1) * N + i) * 4;
        const x = (i + 0.5) * 2, z = (j + 0.5) * 2, T = this.terrain, dx = T.height(x + 3, z) - T.height(x - 3, z), dz = T.height(x, z + 3) - T.height(x, z - 3);
        if (YARD_TREES.some(([a, c]) => Math.abs(a - x) < 2 && Math.abs(c - z) < 2)) continue; if (dv.getUint8(o + 4) > 168 || dx * dx + dz * dz > 108 || Math.max(px[p], px[p + 1], px[p + 2]) > 80 || px[p + 6] > 80 || px[p - 2] > 80 || px[p + 2 + N * 4] > 80 || px[p + 2 - N * 4] > 80) { dv.setUint8(o + 4, 0); gone++; }
      }
    }
    return gone;
  }

  /** Drop trees that stand in the surveyed river, hide the lip of a waterfall, reach into the path of a cable or crowd an arrival `spot` ([{ x, z }]). Call before anything reads the records. */
  clearFor(water, lifts, spots) {
    const C = 16, n = Math.ceil(this.terrain.size / C), mark = new Uint8Array(n * n), near = new Map(), p = new THREE.Vector3(), size = this.terrain.size, rec = this.records;
    const paint = (x, z, r, bit) => { for (let j = Math.max(0, Math.floor((z - r) / C)); j <= Math.min(n - 1, Math.floor((z + r) / C)); j++) for (let i = Math.max(0, Math.floor((x - r) / C)); i <= Math.min(n - 1, Math.floor((x + r) / C)); i++) mark[j * n + i] |= bit; };
    // a coarse map of where to look at all: 1 river, 2 falls and arrival spots, 4 cables
    for (const { p: line, box } of water.outlines) {
      line.forEach(([x, z], i) => { const [u, v] = line[(i + 1) % line.length], steps = Math.ceil(Math.hypot(u - x, v - z) / C) || 1; for (let s = 0; s < steps; s++) paint(x + (u - x) * s / steps, z + (v - z) * s / steps, C, 1); });
      if (box.max.x - box.min.x > C && box.max.y - box.min.y > C) for (let z = box.min.y; z < box.max.y; z += C) for (let x = box.min.x; x < box.max.x; x += C) if (water.inRiver(x, z)) paint(x, z, 1, 1);
    }
    const round = [...water.falls.map((f) => [f.lip.x, f.lip.z, 16]), ...(water.crossings?.plots || []).map((p) => [p[0], p[1], p[4] + 1.5]), ...spots.map((s) => [s.x, s.z, 12])]; for (const [x, z, r] of round) paint(x, z, r, 2);
    for (const l of lifts.lines) for (const lane of l.lanes) for (let s = 0; s <= lane.length; s += 6) { lane.at(s, p); paint(p.x, p.z, 6, 4); const k = (p.z >> 4) * n + (p.x >> 4); if (!near.has(k)) near.set(k, []); near.get(k).push(p.x, p.y, p.z); }
    for (let i = 0, total = this.offsets.at(-1) + this.counts.at(-1); i < total; i++) {
      const o = i * 6, x = rec.getUint16(o, true) / 65535 * size, z = rec.getUint16(o + 2, true) / 65535 * size, m = mark[Math.min(n - 1, z >> 4) * n + Math.min(n - 1, x >> 4)]; if (!m) continue;
      const h = rec.getUint8(o + 4) / 4; if (!h) continue; let gone = m & 1 && water.inRiver(x, z) || m & 2 && round.some(([a, b, r]) => Math.hypot(a - x, b - z) < r);
      if (m & 4 && !gone) { const top = this.terrain.height(x, z) + h * 1.08; for (let b = -1; b < 2; b++) for (let a = -1; a < 2; a++) { const cable = near.get(((z >> 4) + b) * n + (x >> 4) + a); if (cable) for (let c = 0; c < cable.length && !gone; c += 3) gone = Math.hypot(cable[c] - x, cable[c + 2] - z) < 6 && top > cable[c + 1] - 7; } }
      if (gone) { rec.setUint8(o + 4, 0); this.cleared++; }
    }
  }

  /** The table: all standing trees, spruces and broadleaves apart, sorted by chunk and by cell within it. Made on the first frame, once everyone has cleared what they need. */
  _tabulate() {
    const { n, counts, offsets, records: rec, terrain: T } = this, size = T.size, cells = n * n * SUB * SUB, k = size / 65535; this.lo = new Float32Array(cells).fill(1e9); this.hi = new Float32Array(cells).fill(-1e9); this.chunkHi = new Float32Array(n * n).fill(-1e9); this.chunkLo = new Float32Array(n * n).fill(1e9);
    const cellOf = (ci, x, z) => { const i = ci % n, j = (ci / n) | 0, a = Math.min(SUB - 1, Math.max(0, Math.floor(x / CELL) - i * SUB)), b = Math.min(SUB - 1, Math.max(0, Math.floor(z / CELL) - j * SUB)); return ci * SUB * SUB + b * SUB + a; };
    this.table = [0, 1].map(() => ({ start: new Uint32Array(cells + 1), a: null }));
    const each = (fn) => { for (let ci = 0; ci < counts.length; ci++) for (let i = offsets[ci], e = i + counts[ci]; i < e; i++) { const o = i * 6; if (rec.getUint8(o + 4)) { const x = rec.getUint16(o, true) * k, z = rec.getUint16(o + 2, true) * k; fn(rec.getUint8(o + 5) ? LEAFY : SPRUCE, cellOf(ci, x, z), x, z, rec.getUint8(o + 4)); } } };
    each((type, c) => { this.table[type].start[c + 1]++; });
    for (const t of this.table) { for (let c = 0; c < cells; c++) t.start[c + 1] += t.start[c]; t.a = new Float32Array(t.start[cells] * 4); t.next = t.start.slice(0, -1); }
    each((type, c, x, z, h) => {
      const t = this.table[type], o = t.next[c]++ * 4, y = T.height(x, z) - 0.25, r = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1, r2 = (r * 7.13) % 1; t.a[o] = x; t.a[o + 1] = y; t.a[o + 2] = z; t.a[o + 3] = ((r * 255) | 0) + ((r2 * 127) | 0) * 256 + type * 32768 + h * 65536;
      if (y < this.lo[c]) this.lo[c] = y; const top = y + h * 0.28; if (top > this.hi[c]) this.hi[c] = top;
    });
    for (let c = 0; c < cells; c++) { const ci = (c / (SUB * SUB)) | 0; this.chunkHi[ci] = Math.max(this.chunkHi[ci], this.hi[c]); this.chunkLo[ci] = Math.min(this.chunkLo[ci], this.lo[c]); }
    for (const t of this.table) t.next = null; this.seen = new Uint8Array(n * n); this._version = -1;
  }

  _depth() {
    const m = new THREE.MeshDepthMaterial({ map: this.uniforms.uFoliage.value, alphaTest: 0.36, side: THREE.DoubleSide }); m.customProgramCacheKey = () => 'treeDepth';
    m.onBeforeCompile = (s) => { s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 aTree;').replace('#include <begin_vertex>', `vec3 transformed; { ${PLACE} transformed = aTree.xyz + turn_ * (position * size_); }`); };
    return m;
  }

  /** `fade`: dissolves with aFade when it is in the way. `cut`: outlined by the foliage texture. `load`: only the snow lying on the boughs. */
  _material(key, fade, cut, load = false) { // matt: a sheen of sky would turn needles this dark grey
    const near = fade, m = new THREE.MeshLambertMaterial({ vertexColors: true, side: cut ? THREE.DoubleSide : THREE.FrontSide });
    patchLit(m, {
      key: 'tree-' + key, uniforms: this.uniforms,
      vertexPars: `attribute vec4 aTree; attribute float aLevel; uniform vec4 uReach;${load ? ' uniform float uSnowLine;' : ''} uniform vec3 uWind; varying float vFade; varying vec2 vLeaf;${near ? ' attribute float aFade;' : ''} float at(float u, float own) { return u * 0.985 - 2.5 - (u * 0.07 + 5.5) * own; }`,
      // Each tree changes model over a few metres at a distance of its own, the finer one dissolving over the coarser, so only a few are ever in between.
      vertex: /* glsl */ `
        { ${PLACE} vec3 ip = aTree.xyz; float fd = distance(ip, cameraPosition), own = fract(dot(ip.xz, vec2(0.1371, 0.2713))); int lv = int(aLevel + 0.5); float uTo = uReach[lv]; vLeaf = uv;
          vFade = step(lv > 0 ? at(uReach[max(lv - 1, 0)], own) : -1.0, fd) * ${key === 'far' ? '1.0' : '(1.0 - smoothstep(at(uTo, own), at(uTo, own) + 3.0 + uTo * 0.004, fd))'}${near ? ' * aFade' : ''};
          if (lv == 3) transformed *= 1.0 - smoothstep(uTo * 0.84, uTo, fd);${key === 'far' ? ' else vFade *= step(fd, at(uTo, own));' : ''}
          ${load ? 'if (ip.y + position.y * tall_ < uSnowLine - 150.0) vFade = 0.0;' : ''}
          float bend = position.y * position.y * tall_ * (0.4 + uWind.z * 0.13), gust = 0.55 + 0.45 * sin(uTime * 0.7 - (ip.x + ip.z) * 0.025);
          vec2 sway = uWind.xy * gust * 0.010 + vec2(sin(uTime * 1.1 + ip.x * 0.21 + ip.z * 0.17), cos(uTime * 1.3 + ip.z * 0.23)) * 0.006;
          ${near ? 'transformed.y += sin(uTime * 2.4 + ip.x + position.x * 40.0 + position.z * 30.0) * (0.010 + 0.0016 * min(uWind.z, 14.0)) * dot(position.xz, position.xz) / max(length(position.xz), 0.01);' : ''}
          transformed = ip + turn_ * (transformed * size_); transformed.xz += sway * bend;
          objectNormal = normalize(turn_ * (objectNormal / size_)); transformedNormal = normalMatrix * objectNormal; vNormal = normalize(transformedNormal);
          if (vLeaf.y < ${SOLID.toFixed(4)} || vLeaf.x > 0.75) { float v = 1.0 + r2_ * 0.80, larch = !leafy_ && r_ > 0.86 ? 1.0 : 0.0; // one conifer in seven is a larch in its fresh spring green
            vColor.rgb *= vec3(v * (0.86 + fract(r_ * 5.3) * 0.34 + larch * 0.75), v * (1.0 + larch * 0.5), v * (0.85 + r_ * 0.25 + larch * 0.1)); }
          if (vFade <= 0.0) transformed = vec3(0.0, -1e4, 0.0); }`,
      fragmentPars: 'uniform sampler2D uFoliage; varying float vFade; varying vec2 vLeaf;',
      fragmentAlbedo: /* glsl */ `
        { ${cut ? 'if (vFade < 0.999 && vFade <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;' : ''}
          float n = fbm(vWPos.xz * 1.3 + vWPos.y * 0.9), up = gl_FrontFacing ? 1.0 : ${near ? '0.40' : '0.7'}, height = smoothstep(uSnowLine - 170.0, uSnowLine + 130.0, vWPos.y + (n - 0.5) * 160.0);
          float sn = height * smoothstep(${cut ? '0.05, 0.75' : '-0.35, 0.95'}, vWNrm.y + (n - 0.5) * 0.9) * up;
          ${load ? /* glsl */ `
          float lump = fbm(vWPos.xz * 6.5 + vWPos.y * 3.0), pad = 0.86 - abs(vLeaf.x - 0.25) * 5.2 + (texture2D(uFoliage, vLeaf, 1.0).a - 0.6) * 0.9 + (lump - 0.5) * 1.9; if (height * pad < 0.46) discard; // clumps along the bough, torn by the twigs, needles showing between
          diffuseColor.rgb = vec3(0.86, 0.89, 0.93) * (0.66 + 0.34 * smoothstep(0.46, 1.1, height * pad)) * (0.86 + 0.28 * lump) * (gl_FrontFacing ? 1.0 : 0.55);` : cut ? /* glsl */ `
          // needles thin out in the small mip levels; scale them back up so a tree keeps its weight with distance
          vec4 spray = texture2D(uFoliage, vLeaf); vec2 tx = dFdx(vLeaf) * vec2(1024.0, 512.0), ty = dFdy(vLeaf) * vec2(1024.0, 512.0); float lod = clamp(0.5 * log2(max(max(dot(tx, tx), dot(ty, ty)), 1e-6)), 0.0, 7.0);
          float solid = step(${SOLID.toFixed(4)}, vLeaf.y), alpha = spray.a * (1.0 + ${near ? '0.03' : '0.12'} * lod);
          // snow lies as a pad along the middle of a bough and bridges its gaps; only the needle tips stay green
          float pad = height > 0.01 ? sn * smoothstep(0.55, 0.85, texture2D(uFoliage, vLeaf, 3.2).a + (n - 0.5) * 0.9 - abs(vLeaf.x - 0.25) * ${near ? '2.6' : '0.8'}) : 0.0;
          if (solid < 0.5 && ${near ? 'alpha' : 'max(alpha, pad)'} < 0.45) discard;
          if (solid > 0.5) { // bark in long plates, or the shade in the heart of the crown
            float turnA = atan(vWNrm.z, vWNrm.x) * 5.0; diffuseColor.rgb *= vLeaf.x > 0.75 ? 0.5 + n : 0.35 + 1.5 * fbm(vec2(turnA * 1.6, vWPos.y * 0.8)) * (0.6 + 0.8 * fbm(vec2(turnA * 5.0, vWPos.y * 3.1))); }
          else diffuseColor.rgb *= mix(0.10 + 1.75 * spray.r * spray.r + 0.35 * spray.r, 0.8, ${near ? '0.04' : '0.13'} * lod) * (0.50 + 0.85 * n);
          sn = solid > 0.5 ? (vLeaf.x > 0.75 ? sn * ${near ? '0.22' : '0.55'} : 0.0) : max(pad, sn * ${near ? '0.40' : '0.62'} * smoothstep(0.30, 0.62, spray.r)) * (0.80 + 0.30 * spray.r);` : 'diffuseColor.rgb *= 0.62 + 0.76 * n; sn *= 0.48;'}
          ${load ? '' : 'diffuseColor.rgb = mix(diffuseColor.rgb * mix(0.7, 1.0, up), vec3(0.84, 0.87, 0.91), min(sn, 1.0));'} }`,
      // foliage is lit as a volume, so the back of a branch is not flipped, only eased towards the viewer: seen exactly from behind it would mirror the sky
      fragmentNormal: '{ vec3 eye = unit(vViewPosition); normal = unit(vNormal); normal = unit(normal + eye * max(0.35 - dot(normal, eye), 0.0)); }',
      fragmentEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * uLightCol * lmSun * 0.055 * smoothstep(-0.2, 1.0, dot(unit(vWPos - cameraPosition), uLightDir));',
    });
    return m;
  }

  _pick(list, from, to, d) { if (from === to) return; const p = (this._pool[this._used] ||= { from: 0, to: 0, d: 0 }); this._used++; p.from = from; p.to = to; p.d = d; list.push(p); }

  _room(list, count) { if (count > list.cap) { this._grow(list, Math.ceil(count * 1.5)); if (list.fade) { list.fade = new THREE.InstancedBufferAttribute(new Float32Array(list.cap).fill(1), 1).setUsage(THREE.DynamicDrawUsage); list.g.setAttribute('aFade', list.fade); } if (list.load) { list.load.geometry.setAttribute('aTree', list.trees); list.load.geometry.setAttribute('aFade', list.fade); } } }

  /** Copy the chosen stretches of the table into a list, nearest first; nothing happens while the choice stays the same. */
  _fill(list, picks) {
    picks.sort((a, b) => a.d - b.d); let key = 17, count = 0; for (const p of picks) { key = (Math.imul(key, 31) + p.from * 7 + p.to) | 0; count += p.to - p.from; }
    list.mesh.visible = count > 0; if (key === list.key && count === list.count) return; list.key = key; list.count = count;
    this._room(list, count);
    const src = this.table[list.type].a, dst = list.trees; let o = 0; for (const p of picks) { dst.array.set(src.subarray(p.from * 4, p.to * 4), o); o += (p.to - p.from) * 4; }
    dst.clearUpdateRanges(); dst.addUpdateRange(0, o); dst.needsUpdate = true; list.g.instanceCount = count;
  }

  /** The detailed trees are too dear to send by the cell: only those within `reach` go, tree by tree. */
  _fillNear(list, picks, cam, reach) {
    picks.sort((a, b) => a.d - b.d); let most = 0; for (const p of picks) most += p.to - p.from; this._room(list, most);
    const src = this.table[list.type].a, dst = list.trees, D = dst.array, r2 = (reach + 1) ** 2; let o = 0, fresh = false;
    for (const p of picks) for (let k = p.from * 4, e = p.to * 4; k < e; k += 4) {
      const x = src[k], z = src[k + 2]; if ((x - cam.x) ** 2 + (src[k + 1] - cam.y) ** 2 + (z - cam.z) ** 2 > r2) continue;
      if (D[o] !== x || D[o + 2] !== z) { fresh = true; D[o] = x; D[o + 1] = src[k + 1]; D[o + 2] = z; D[o + 3] = src[k + 3]; } o += 4;
    }
    const count = o / 4; list.mesh.visible = count > 0; if (!fresh && count === list.count) return; list.count = list.g.instanceCount = count; if (list.load) list.load.geometry.instanceCount = count; if (!count) return;
    dst.clearUpdateRanges(); dst.addUpdateRange(0, o); dst.needsUpdate = true; const f = list.fade; for (let i = 0; i < count; i++) f.array[i] = this.parted.size ? this.parted.get(D[i * 4] * 65536 + D[i * 4 + 2]) ?? 1 : 1; f.needsUpdate = true;
  }

  /**
   * A crown around the lens, or between it and the rider, fades out whole, before the flat cards it is made of fill the picture, in a seventh of a second, and comes back once clear.
   * `parted` keeps the trees that are under way or gone, by position, because every refill reorders the lists.
   */
  _part(cam, rider, dt) {
    const step = dt * 7, rx = rider.x - cam.x, ry = rider.y + 1.1 - cam.y, rz = rider.z - cam.z, along = Math.max(rx * rx + rz * rz, 1e-3), far = along > 900; // seen from afar the rider needs no window
    for (let type = 0; type < 2; type++) {
      const { trees, fade, count } = this.lists[NEAR * 2 + type], M = trees.array; let dirty = false;
      for (let i = 0, o = 0; i < count; i++, o += 4) {
        const x = M[o] - cam.x, z = M[o + 2] - cam.z, d2 = x * x + z * z; let hide = false;
        if (d2 < 900) {
          const h = tall(type, M[o + 3]), w = wide(type, M[o + 3]), y = cam.y - M[o + 1], s = far ? 0 : Math.min(1, Math.max(0, (x * rx + z * rz) / along)), dx = x - rx * s, dz = z - rz * s;
          hide = Math.sqrt(d2) < reach(type, y / h) * w + 3.4 || !far && Math.hypot(dx, dz) < reach(type, (y + ry * s) / h) * w * 0.95;
        }
        const was = fade.array[i]; if (hide ? was <= 0 : was >= 1) continue;
        const f = (fade.array[i] = Math.min(1, Math.max(0, was + (hide ? -step : step)))), key = M[o] * 65536 + M[o + 2]; dirty = true;
        if (f >= 1) this.parted.delete(key); else this.parted.set(key, f);
      }
      if (dirty) fade.needsUpdate = true;
    }
  }

  update(cam, frustum, rider, dt) {
    if (!this.table) this._tabulate();
    const { n, cs, seen, _box: box, _picks: picks, reach: [near, mid, far, last], shadowR } = this, hz = this.terrain.horizon, S = SUB * SUB; this._used = 0; for (const p of picks) p.length = 0;
    if (this._version !== hz.version) { this._version = hz.version; for (let ci = 0; ci < seen.length; ci++) { const b = _foot; b[0] = (ci % n) * cs; b[2] = ((ci / n) | 0) * cs; b[3] = b[0] + cs; b[4] = this.chunkHi[ci]; b[5] = b[2] + cs; seen[ci] = this.chunkHi[ci] > -1e8 && hz.visible(b, 0) ? 1 : 0; } }
    // distances to the nearest and furthest corner of a box
    const span = (x0, z0, w, y0, y1) => { const ax = x0 - cam.x, az = z0 - cam.z, dx = Math.max(ax, 0, -ax - w), dz = Math.max(az, 0, -az - w), dy = Math.max(y0 - cam.y, 0, cam.y - y1), fx = Math.max(Math.abs(ax), Math.abs(ax + w)), fz = Math.max(Math.abs(az), Math.abs(az + w)), fy = Math.max(Math.abs(y0 - cam.y), Math.abs(y1 - cam.y)); lo = Math.sqrt(dx * dx + dy * dy + dz * dz); hi = Math.sqrt(fx * fx + fy * fy + fz * fz); };
    const put = (from, to) => { // the table rows of cells `from` up to `to` go to every model whose range they touch
      for (let t = 0; t < 2; t++) { const s = this.table[t].start, a = s[from], b = s[to]; if (a === b) continue; if (lo < near) this._pick(picks[t], a, b, lo); if (lo < mid && hi > near * 0.9 - 9) this._pick(picks[2 + t], a, b, lo); if (lo < far && hi > mid * 0.9 - 9) this._pick(picks[4 + t], a, b, lo); if (lo < last && hi > far * 0.9 - 9) this._pick(picks[6 + t], a, b, lo); }
    };
    let lo = 0, hi = 0;
    for (let ci = 0; ci < seen.length; ci++) {
      if (!seen[ci]) continue; const x0 = (ci % n) * cs, z0 = ((ci / n) | 0) * cs; span(x0, z0, cs, this.chunkLo[ci], this.chunkHi[ci]); if (lo > last) continue;
      box.min.set(x0 - 5, this.chunkLo[ci], z0 - 5); box.max.set(x0 + cs + 5, this.chunkHi[ci], z0 + cs + 5); if (!frustum.intersectsBox(box)) continue;
      if (lo > mid) { put(ci * S, ci * S + S); continue; }
      for (let c = ci * S, q = 0; q < S; q++, c++) {
        if (this.hi[c] < this.lo[c]) continue; const x = x0 + (q % SUB) * CELL, z = z0 + ((q / SUB) | 0) * CELL;
        box.min.set(x - 5, this.lo[c], z - 5); box.max.set(x + CELL + 5, this.hi[c], z + CELL + 5); if (!frustum.intersectsBox(box)) continue;
        span(x, z, CELL, this.lo[c], this.hi[c]); put(c, c + 1);
      }
    }
    for (let i = 0; i < 2; i++) this._fillNear(this.lists[i], picks[i], cam, near); for (let i = 2; i < 8; i++) this._fill(this.lists[i], picks[i]);
    this.load.visible = this.lists[0].count > 0 && cam.y + 60 > this.terrain.snowLine - 150;
    // everything inside the shadow box, seen or not
    for (let t = 0; t < 2; t++) {
      const list = picks[t], s = this.table[t].start, r = shadowR; list.length = 0;
      for (let j = Math.max(0, Math.floor((rider.z - r) / CELL)); j <= Math.min(n * SUB - 1, Math.floor((rider.z + r) / CELL)); j++) for (let i = Math.max(0, Math.floor((rider.x - r) / CELL)); i <= Math.min(n * SUB - 1, Math.floor((rider.x + r) / CELL)); i++) {
        const c = (((j / SUB) | 0) * n + ((i / SUB) | 0)) * S + (j % SUB) * SUB + (i % SUB); if (this.lo[c] < rider.y + r * 1.4 && this.hi[c] > rider.y - r * 1.4) this._pick(list, s[c], s[c + 1], c);
      }
      this._fill(this.casters[t], list);
    }
    this._part(cam, rider, dt);
  }
}
