// Forests: every tree stands where the Swiss surface model has a real crown, at its measured height.
// Three models of the same height and outline: single boughs close up, ragged tiers of them in the middle distance, a few facets far away.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchLit } from './lighting.js';
import { makeFoliageTexture, boughUv, leafUv, BARK_UV, SOLID } from './foliage.js';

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
const BARK = [0.058, 0.046, 0.038], DARK = [0.012, 0.020, 0.011], NEEDLE = [0.034, 0.058, 0.022], TIP = [0.056, 0.092, 0.030];
const mix3 = (a, b, t) => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t];
const crown = (y) => 0.158 * Math.pow(Math.max(0, 1 - y), 0.80) * Math.min(1, 0.55 + y * 2.2); // outline shared by all three spruces

function trunk(s, r, top, seg) {
  for (let i = 0; i < seg; i++) {
    const a = i / seg * 6.2832, b = (i + 1) / seg * 6.2832, A = [Math.cos(a), 0, Math.sin(a)], B = [Math.cos(b), 0, Math.sin(b)];
    s.v([A[0] * r, 0, A[2] * r], A, BARK, ...BARK_UV); s.v([0, top, 0], A, BARK, ...BARK_UV); s.v([B[0] * r, 0, B[2] * r], B, BARK, ...BARK_UV);
  }
}

/** Spruce for close up: loose whorls of boughs. The lower ones hang and sweep up again at the tip, the upper ones reach for the light, and no two are equally long. */
function spruceNear() {
  const s = new Soup(), R = rand(7), levels = 17;
  trunk(s, 0.015, 0.8, 5);
  for (let l = 0; l < levels; l++) {
    const f = l / (levels - 1), y0 = 0.07 + 0.87 * Math.pow(f, 0.94), n = Math.round(7.4 - 2.6 * f), turn = R() * 6.28;
    for (let b = 0; b < n; b++) {
      const a = turn + (b + (R() - 0.5) * 0.6) / n * 6.2832, L = crown(y0) * (0.70 + R() * 0.62) + 0.020, y = y0 + (R() - 0.5) * 0.050 * (1 - f * 0.6);
      const o = [Math.cos(a), Math.sin(a)], t = [-o[1], o[0]], sag = L * (0.62 - 0.80 * f) * (0.75 + R() * 0.5), wide = L * (0.44 + R() * 0.12) + 0.004, hang = wide * (0.50 - 0.22 * f + R() * 0.16), twist = (R() - 0.5) * 0.5;
      const row = [[0, 0.004, 0.30], [0.52, -sag * 0.62, 1], [1, -sag * 0.86, 0.86]].map(([r, h, w], i) => [-1, 0, 1].map((side) => {
        const lie = side * w * wide, down = Math.abs(side) * w * hang - side * twist * w * wide;
        return [[o[0] * r * L + t[0] * lie, y + h - down, o[1] * r * L + t[1] * lie], [o[0] * (0.35 + 0.35 * r) + t[0] * side * 0.45, 0.85, o[1] * (0.35 + 0.35 * r) + t[1] * side * 0.45], i === 0 ? DARK : mix3(NEEDLE, TIP, i === 1 ? 0.15 + 0.35 * Math.abs(side) : 1), ...boughUv(side * w, r)];
      }));
      for (let i = 0; i < 2; i++) for (let k = 0; k < 2; k++) for (const q of [row[i][k], row[i][k + 1], row[i + 1][k + 1], row[i][k], row[i + 1][k + 1], row[i + 1][k]]) s.v(...q);
    }
  }
  for (let i = 0; i < 3; i++) { // the leader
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
      const A = ring[i], B = ring[(i + 1) % seg], c = (j) => mix3(NEEDLE, TIP, boughs ? 0.1 + 0.6 * R() : j & 1 ? 0.15 : 0.85), n = (P) => { const l = Math.hypot(P[0], P[2]) || 1; return [P[0] / l, 0.62, P[2] / l]; }, uv = (side, v) => (boughs ? boughUv(side, v) : BARK_UV);
      s.v(A, n(A), c(i), ...uv(-1, 1)); s.v([0, y1, 0], [A[0] + B[0], 0.05, A[2] + B[2]], last ? NEEDLE : mix3(DARK, NEEDLE, boughs ? 0.6 : 0), ...uv(0, 0.16)); s.v(B, n(B), c((i + 1) % seg), ...uv(1, 1));
    }
  }
  return s.build();
}

const LEAF = [0.072, 0.105, 0.030], LEAF_DARK = [0.020, 0.030, 0.012];
const LOBES = [[0, 0.63, 0, 0.27], [0.19, 0.50, 0.06, 0.20], [-0.16, 0.54, 0.13, 0.20], [-0.05, 0.47, -0.20, 0.20], [0.10, 0.76, -0.08, 0.19], [-0.10, 0.80, 0.05, 0.16]];
/** Maple, ash and birch: sprays of leaves over the lobes of the crown, darker towards the middle, on a trunk that forks. */
function broadLeaves(count, size, inner, seed) {
  const s = new Soup(), R = rand(seed); trunk(s, 0.020, 0.66, 5);
  for (const [x, y, z] of LOBES.slice(1, 5)) { const a = Math.atan2(z, x), w = 0.008; for (const q of [-1, 1]) for (const p of [[-w, 0.26], [w, 0.26], [0, 1]]) { const k = p[1] === 1; s.v([k ? x * 0.9 : -Math.sin(a) * p[0] * q, k ? y : 0.24 + Math.abs(p[0]), k ? z * 0.9 : Math.cos(a) * p[0] * q], [Math.cos(a), 0.2, Math.sin(a)], BARK, ...BARK_UV); } }
  for (let i = 0; i < count; i++) {
    const L = LOBES[i % LOBES.length], cy = R() * 1.8 - 0.8, sy = Math.sqrt(Math.max(0, 1 - cy * cy)), a = R() * 6.2832, d = [sy * Math.cos(a), cy, sy * Math.sin(a)], deep = i < count * inner ? 0.45 : 0.84 + R() * 0.30, r = L[3] * deep, c = [L[0] + d[0] * r, L[1] + d[1] * r, L[2] + d[2] * r];
    const z = new THREE.Vector3(d[0] + (R() - 0.5) * 1.5, d[1] + (R() - 0.5) * 1.5, d[2] + (R() - 0.5) * 1.5).normalize(), x = new THREE.Vector3(R() - 0.5, R() - 0.5, R() - 0.5).cross(z).normalize(), y = z.clone().cross(x), k = size * (0.8 + R() * 0.45);
    const col = mix3(LEAF_DARK, LEAF, deep < 0.5 ? 0.12 : 0.42 + 0.50 * (d[1] * 0.5 + 0.5) + R() * 0.22);
    for (const [u, v] of [[-1, -1], [1, -1], [1, 1], [-1, -1], [1, 1], [-1, 1]]) s.v([c[0] + (x.x * u + y.x * v) * k, c[1] + (x.y * u + y.y * v) * k, c[2] + (x.z * u + y.z * v) * k], [d[0] + (x.x * u + y.x * v) * 0.35, d[1] + 0.35 + (x.y * u + y.y * v) * 0.35, d[2] + (x.z * u + y.z * v) * 0.35], col, ...leafUv(u, v));
  }
  return s.build();
}
function broadFar() {
  const parts = LOBES.slice(0, 3).map(([x, y, z, r], i) => {
    const g = new THREE.IcosahedronGeometry(r * 1.2, 0); g.rotateY(i * 1.3); g.scale(1, 1.15, 1); g.translate(x * 0.85, y, z * 0.85); g.deleteAttribute('uv');
    const p = g.attributes.position, n = [], c = [], uv = [];
    for (let k = 0; k < p.count; k++) { const d = [p.getX(k) - x, p.getY(k) - y + r * 0.35, p.getZ(k) - z], l = Math.hypot(...d) || 1; n.push(d[0] / l, d[1] / l, d[2] / l); c.push(...mix3(LEAF_DARK, LEAF, 0.35 + 0.5 * (d[1] / l * 0.5 + 0.5))); uv.push(...BARK_UV); }
    g.setAttribute('normal', new THREE.Float32BufferAttribute(n, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(c, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    return g;
  });
  return mergeGeometries(parts);
}

const NEAR = 0, MID = 1, FAR = 2;
/** Furthest a crown reaches out at relative height f, per unit of width; boughs hang below where they start. */
const reach = (type, f) => (type ? (f > 0.22 && f < 1.02 ? 0.40 : 0) : f > 0.01 && f < 1.02 ? crown(Math.max(f, 0.05) + 0.03) * 1.3 + 0.015 : 0);

export class Trees {
  constructor(data, terrain, quality) {
    this.terrain = terrain; this.group = new THREE.Group();
    const { counts, records, chunks } = data.trees;
    this.n = chunks; this.cs = terrain.size / chunks; this.counts = counts; this.records = records;
    this.offsets = new Uint32Array(counts.length); for (let i = 1; i < counts.length; i++) this.offsets[i] = this.offsets[i - 1] + counts[i - 1];
    this.chunks = new Array(counts.length).fill(null);
    this.cleared = this._clearStrays(data.lines);
    this.uniforms = { uNear: { value: 0 }, uMid: { value: 0 }, uFar: { value: 0 }, uFoliage: { value: makeFoliageTexture() } }; this.parted = new Map();
    this.depth = new THREE.MeshDepthMaterial({ map: this.uniforms.uFoliage.value, alphaTest: 0.36, side: THREE.DoubleSide });
    this.materials = [NEAR, MID, FAR].map((level) => this._material(level));
    this.geo = [[spruceNear(), broadLeaves(120, 0.098, 0.2, 21)], [spruceTiers(10, 7, 0, 3, 1.75, true), broadLeaves(34, 0.175, 0.15, 5)], [spruceTiers(3, 5, 0.24, 5, 2.3), broadFar()]];
    this.rings = [NEAR, MID].map((level) => [0, 1].map((type) => this._ring(level, type, 1024)));
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._c = new THREE.Color();
    this._up = new THREE.Vector3(0, 1, 0); this._side = new THREE.Vector3(1, 0, 0); this._lean = new THREE.Quaternion(); this._box = new THREE.Box3(); this._at = new THREE.Vector3(1e9, 0, 0);
    this.setQuality(quality);
  }

  /** Apply a quality preset ({ treeFar, treeHi, shadowExtent }) without a reload. */
  setQuality(q) {
    this.far = q.treeFar; this.mid = q.treeHi; this.near = 8 + q.treeHi * 0.16; this.shadowR = q.shadowExtent * 1.1;
    this.uniforms.uFar.value = this.far; this.uniforms.uMid.value = this.mid; this.uniforms.uNear.value = this.near;
    this.terrain.uniforms.uTreeFar.value = this.far; this._at.x = 1e9;
  }

  /**
   * The surface model cannot tell a tree from a branch over the road, and reads the foot of a cliff as a very tall crown.
   * Drop trunks standing on roads, rails, in streams, on faces steeper than 60 degrees or over 42 m tall; height 0 marks them for everyone who reads the records.
   */
  _clearStrays(img) {
    const N = 4096, band = 512, cv = document.createElement('canvas'); cv.width = N; cv.height = band + 2;
    const cx = cv.getContext('2d', { willReadFrequently: true }), dv = this.records, total = this.offsets.at(-1) + this.counts.at(-1); let gone = 0;
    for (let b = 0; b < N / band; b++) {
      cx.clearRect(0, 0, N, band + 2); cx.drawImage(img, 0, b * band - 1, N, band + 2, 0, 0, N, band + 2);
      const px = cx.getImageData(0, 0, N, band + 2).data;
      for (let k = 0; k < total; k++) {
        const o = k * 6, j = dv.getUint16(o + 2, true) >> 4; if (j / band >> 0 !== b) continue;
        const i = Math.min(N - 2, Math.max(1, dv.getUint16(o, true) >> 4)), p = ((j - b * band + 1) * N + i) * 4;
        const x = (i + 0.5) * 2, z = (j + 0.5) * 2, T = this.terrain, dx = T.height(x + 3, z) - T.height(x - 3, z), dz = T.height(x, z + 3) - T.height(x, z - 3);
        if (dv.getUint8(o + 4) > 168 || dx * dx + dz * dz > 108 || Math.max(px[p], px[p + 1], px[p + 2]) > 80 || px[p + 6] > 80 || px[p - 2] > 80 || px[p + 2 + N * 4] > 80 || px[p + 2 - N * 4] > 80) { dv.setUint8(o + 4, 0); gone++; }
      }
    }
    return gone;
  }

  /** Drop trees that stand in the surveyed river, hide the lip of a waterfall, reach into the path of a cable or crowd an arrival `spot` ({ x, z }). Call before anything reads the records. */
  clearFor(water, lifts, spots) {
    const near = new Map(), key = (x, z) => (z >> 4) * 1024 + (x >> 4), p = this._p, size = this.terrain.size, total = this.offsets.at(-1) + this.counts.at(-1);
    for (const l of lifts.lines) for (const lane of l.lanes) for (let s = 0; s <= lane.length; s += 6) { lane.at(s, p); for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) { const k = key(p.x + i * 16, p.z + j * 16); if (!near.has(k)) near.set(k, []); near.get(k).push(p.x, p.y, p.z); } }
    for (let i = 0; i < total; i++) {
      const o = i * 6, h = this.records.getUint8(o + 4) / 4; if (!h) continue; const x = this.records.getUint16(o, true) / 65535 * size, z = this.records.getUint16(o + 2, true) / 65535 * size, cable = near.get(key(x, z)); let gone = water.inRiver(x, z) || water.falls.some((f) => Math.hypot(f.lip.x - x, f.lip.z - z) < 16) || spots.some((s) => Math.hypot(s.x - x, s.z - z) < 12);
      if (cable && !gone) { const top = this.terrain.height(x, z) + h * 1.08; for (let c = 0; c < cable.length && !gone; c += 3) gone = Math.hypot(cable[c] - x, cable[c + 2] - z) < 6 && top > cable[c + 1] - 7; }
      if (gone) { this.records.setUint8(o + 4, 0); this.cleared++; }
    }
  }

  _material(level) {
    const near = level === NEAR, cut = level !== FAR;
    return patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0, side: cut ? THREE.DoubleSide : THREE.FrontSide }), {
      key: 'tree' + level, uniforms: { ...this.uniforms },
      vertexPars: `uniform float uNear, uMid, uFar; varying float vFade; varying vec2 vLeaf;${near ? ' attribute float aFade;' : ''}`,
      // Each tree changes model over 3 m at a distance of its own, the finer one dissolving over the coarser, so only a few are ever in between.
      vertex: /* glsl */ `
        #ifdef USE_INSTANCING
        { vec3 ip = instanceMatrix[3].xyz; float fd = distance(ip, cameraPosition), own = fract(dot(ip.xz, vec2(0.1371, 0.2713))), atNear = uNear - 3.0 - 9.0 * own, atMid = uMid - 4.0 - 24.0 * own; vLeaf = uv;
          ${near ? 'vFade = (1.0 - smoothstep(atNear, atNear + 3.0, fd)) * aFade;' : level === MID ? 'vFade = step(atNear, fd) * (1.0 - smoothstep(atMid, atMid + 4.0, fd));' : 'vFade = step(atMid, fd); transformed *= 1.0 - smoothstep(uFar * 0.84, uFar, fd);'}
          float sway = sin(uTime * 1.1 + ip.x * 0.21 + ip.z * 0.17) * 0.008 + sin(uTime * 2.7 + ip.x * 0.5) * 0.003;
          transformed.xz += sway * transformed.y * transformed.y * 1.6;
          ${near ? 'transformed.y += sin(uTime * 2.1 + ip.x + position.x * 40.0 + position.z * 30.0) * 0.016 * dot(position.xz, position.xz) / max(length(position.xz), 0.01);' : ''}
          if (vFade <= 0.0) transformed = vec3(0.0); }
        #endif`,
      fragmentPars: 'uniform sampler2D uFoliage; varying float vFade; varying vec2 vLeaf;',
      fragmentAlbedo: /* glsl */ `
        { ${cut ? 'if (vFade < 0.999 && vFade <= fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))))) discard;' : ''}
          float n = fbm(vWPos.xz * 1.3 + vWPos.y * 0.9), up = gl_FrontFacing ? 1.0 : ${near ? '0.40' : '0.7'}, height = smoothstep(uSnowLine - 170.0, uSnowLine + 130.0, vWPos.y + (n - 0.5) * 160.0);
          float sn = height * smoothstep(${cut ? '0.05, 0.75' : '-0.35, 0.95'}, vWNrm.y + (n - 0.5) * 0.9) * up;
          ${cut ? /* glsl */ `
          // needles thin out in the small mip levels; scale them back up so a tree keeps its weight with distance
          vec4 spray = texture2D(uFoliage, vLeaf); vec2 tx = dFdx(vLeaf) * vec2(1024.0, 512.0), ty = dFdy(vLeaf) * vec2(1024.0, 512.0); float lod = clamp(0.5 * log2(max(max(dot(tx, tx), dot(ty, ty)), 1e-6)), 0.0, 7.0);
          float solid = step(${SOLID.toFixed(4)}, vLeaf.y), alpha = spray.a * (1.0 + ${near ? '0.07' : '0.17'} * lod);
          // snow lies as a pad along the middle of a bough and bridges its gaps; only the needle tips stay green
          float pad = height > 0.01 ? sn * smoothstep(0.32, 0.58, texture2D(uFoliage, vLeaf, 3.2).a + (n - 0.5) * 0.35) : 0.0;
          if (solid < 0.5 && max(alpha, pad) < 0.45) discard;
          diffuseColor.rgb *= solid > 0.5 ? 0.6 + 0.8 * n : mix(0.22 + 1.62 * spray.r, 1.0, ${near ? '0.06' : '0.15'} * lod) * (0.62 + 0.76 * n); sn = max(pad, sn * 0.66) * (1.0 - solid) * (0.80 + 0.30 * spray.r);` : 'diffuseColor.rgb *= 0.62 + 0.76 * n; sn *= 0.48;'}
          diffuseColor.rgb = mix(diffuseColor.rgb * mix(0.7, 1.0, up), vec3(0.84, 0.87, 0.91), min(sn, 1.0)); }`,
      fragmentNormal: 'normal = unit(vNormal);', // foliage is lit as a volume, so the back of a branch is not flipped
      fragmentEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * uLightCol * lmSun * 0.055 * smoothstep(-0.2, 1.0, dot(unit(vWPos - cameraPosition), uLightDir));',
    });
  }

  _ring(level, type, cap) {
    const im = new THREE.InstancedMesh(this.geo[level][type], this.materials[level], cap);
    im.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3);
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); im.instanceColor.setUsage(THREE.DynamicDrawUsage);
    im.count = 0; im.visible = false; im.frustumCulled = false; im.receiveShadow = true; im.matrixAutoUpdate = false; im.userData = { cap, casters: 0 };
    if (level === NEAR) { im.geometry = im.geometry.clone(); im.geometry.setAttribute('aFade', new THREE.InstancedBufferAttribute(new Float32Array(cap).fill(1), 1).setUsage(THREE.DynamicDrawUsage)); }
    if (level === MID) { // the middle model casts all shadows; its list is sorted so that trees inside the shadow box come first
      im.castShadow = true; im.customDepthMaterial = this.depth; let all = 0;
      im.onBeforeShadow = () => { all = im.count; im.count = im.userData.casters; }; im.onAfterShadow = () => { im.count = all; };
    }
    this.group.add(im); return im;
  }

  _build(ci) {
    const count = this.counts[ci], off = this.offsets[ci], dv = this.records, size = this.terrain.size, lists = [[], []], meshes = [null, null];
    for (let k = 0; k < count; k++) { const o = (off + k) * 6; if (dv.getUint8(o + 4)) lists[dv.getUint8(o + 5) ? 1 : 0].push(o); }
    lists.forEach((list, type) => {
      if (!list.length) return;
      const im = new THREE.InstancedMesh(this.geo[FAR][type], this.materials[FAR], list.length);
      list.forEach((o, i) => {
        const x = dv.getUint16(o, true) / 65535 * size, z = dv.getUint16(o + 2, true) / 65535 * size, h = dv.getUint8(o + 4) / 4;
        const r = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1, r2 = (r * 7.13) % 1;
        const hh = h * (type ? 1.0 : 1.08), w = hh * (type ? 1.05 + r2 * 0.4 : 0.82 + r2 * 0.42);
        this._p.set(x, this.terrain.height(x, z) - 0.25, z); this._q.setFromAxisAngle(this._up, r * 6.283).multiply(this._lean.setFromAxisAngle(this._side, (r2 - 0.5) * (type ? 0.16 : 0.07))); this._s.set(w, hh, w * (0.9 + r * 0.2));
        im.setMatrixAt(i, this._m.compose(this._p, this._q, this._s));
        const v = 0.78 + r2 * 0.70, larch = !type && r > 0.86 ? 1 : 0; // one conifer in seven is a larch in its fresh spring green
        im.setColorAt(i, this._c.setRGB(v * (0.86 + (r * 5.3 % 1) * 0.34 + larch * 0.75), v * (1 + larch * 0.5), v * (0.85 + r * 0.25 + larch * 0.1)));
      });
      im.frustumCulled = false; im.receiveShadow = false; im.matrixAutoUpdate = false; meshes[type] = im; this.group.add(im);
    });
    return meshes;
  }

  /** Copy the trees around the camera into the near and middle draw lists. */
  _fill(cam) {
    const pad = 9, nearR = (this.near + pad) ** 2, midR = (this.mid + pad) ** 2, midIn = Math.max(0, this.near - 12 - pad) ** 2, cast = this.shadowR ** 2;
    for (let type = 0; type < 2; type++) {
      let nNear = 0, nMid = 0, casters = 0;
      for (let pass = 0; pass < 2; pass++) for (const ch of this.chunks) {
        const src = ch && ch.d < this.mid + pad && ch.meshes[type]; if (!src) continue;
        const M = src.instanceMatrix.array, C = src.instanceColor.array;
        for (let i = 0; i < src.count; i++) {
          const dx = M[i * 16 + 12] - cam.x, dy = M[i * 16 + 13] - cam.y, dz = M[i * 16 + 14] - cam.z, d2 = dx * dx + dy * dy + dz * dz, inBox = dx * dx + dz * dz < cast && dy * dy < cast * 2;
          if (pass === 0 && d2 < nearR) this._put(NEAR, type, nNear++, M, C, i);
          if (inBox ? pass === 0 : pass === 1 && d2 < midR && d2 > midIn) { this._put(MID, type, nMid++, M, C, i); if (inBox) casters++; }
        }
      }
      this._commit(NEAR, type, nNear, 0); this._commit(MID, type, nMid, casters);
    }
  }
  _put(level, type, k, M, C, i) {
    let im = this.rings[level][type];
    if (k >= im.userData.cap) { const old = im; im = this.rings[level][type] = this._ring(level, type, old.userData.cap * 2); im.instanceMatrix.array.set(old.instanceMatrix.array); im.instanceColor.array.set(old.instanceColor.array); this.group.remove(old); if (level === NEAR) old.geometry.dispose(); old.dispose(); }
    const m = im.instanceMatrix.array, c = im.instanceColor.array, a = k * 16, b = i * 16; for (let q = 0; q < 16; q++) m[a + q] = M[b + q];
    c[k * 3] = C[i * 3]; c[k * 3 + 1] = C[i * 3 + 1]; c[k * 3 + 2] = C[i * 3 + 2];
  }
  /**
   * A crown around the lens, or between it and the rider, fades out whole in a quarter of a second and comes back once clear.
   * `parted` keeps the trees that are under way or gone, by position, because every refill reorders the lists.
   */
  _part(cam, rider, dt) {
    const step = dt * 4, rx = rider.x - cam.x, ry = rider.y + 1.1 - cam.y, rz = rider.z - cam.z, along = Math.max(rx * rx + rz * rz, 1e-3), far = along > 900; // seen from afar the rider needs no window
    for (let type = 0; type < 2; type++) {
      const im = this.rings[NEAR][type], M = im.instanceMatrix.array, fade = im.geometry.attributes.aFade; let dirty = false;
      for (let i = 0, o = 0; i < im.count; i++, o += 16) {
        const x = M[o + 12] - cam.x, z = M[o + 14] - cam.z, d2 = x * x + z * z; let hide = false;
        if (d2 < 900) {
          const h = M[o + 5], w = Math.hypot(M[o], M[o + 2]), y = cam.y - M[o + 13], s = far ? 0 : Math.min(1, Math.max(0, (x * rx + z * rz) / along)), dx = x - rx * s, dz = z - rz * s;
          hide = Math.sqrt(d2) < reach(type, y / h) * w + 0.6 || !far && Math.hypot(dx, dz) < reach(type, (y + ry * s) / h) * w * 0.95;
        }
        const was = fade.array[i]; if (hide ? was <= 0 : was >= 1) continue;
        const f = (fade.array[i] = Math.min(1, Math.max(0, was + (hide ? -step : step)))), key = M[o + 12] * 65536 + M[o + 14]; dirty = true;
        if (f >= 1) this.parted.delete(key); else this.parted.set(key, f);
      }
      if (dirty) fade.needsUpdate = true;
    }
  }
  _commit(level, type, count, casters) {
    const im = this.rings[level][type]; im.count = count; im.visible = count > 0; im.userData.casters = casters;
    if (level === NEAR) { const f = im.geometry.attributes.aFade, m = im.instanceMatrix.array; for (let i = 0; i < count; i++) f.array[i] = this.parted.size ? this.parted.get(m[i * 16 + 12] * 65536 + m[i * 16 + 14]) ?? 1 : 1; f.needsUpdate = true; }
    for (const [a, w] of [[im.instanceMatrix, 16], [im.instanceColor, 3]]) { a.clearUpdateRanges(); a.addUpdateRange(0, count * w); a.needsUpdate = true; }
  }

  update(cam, frustum, rider, dt) {
    const n = this.n, cs = this.cs, R = this.far + cs * 0.75, box = this._box; let built = false;
    for (let ci = 0; ci < this.chunks.length; ci++) {
      if (!this.counts[ci]) continue;
      const ch = this.chunks[ci], i = ci % n, j = (ci / n) | 0;
      const dx = Math.max(i * cs - cam.x, 0, cam.x - (i + 1) * cs), dz = Math.max(j * cs - cam.z, 0, cam.z - (j + 1) * cs), d = Math.sqrt(dx * dx + dz * dz);
      if (!ch) { if (d < this.mid + 40) { this._create(ci, i, j, d); built = true; } continue; }
      ch.d = d;
      if (d > R + 600) { for (const m of ch.meshes) if (m) { this.group.remove(m); m.dispose(); } this.chunks[ci] = null; continue; }
      box.min.set(i * cs, ch.y0, j * cs); box.max.set((i + 1) * cs, ch.y1, (j + 1) * cs);
      const fx = Math.max(Math.abs(cam.x - (i + 0.5) * cs), 0) + cs / 2, fz = Math.abs(cam.z - (j + 0.5) * cs) + cs / 2, all = fx * fx + fz * fz < (this.mid - 28) ** 2 && cam.y < ch.y0 + 40; // wholly inside the middle ring
      const vis = d < R && !all && frustum.intersectsBox(box);
      if (ch.meshes[0]) ch.meshes[0].visible = vis; if (ch.meshes[1]) ch.meshes[1].visible = vis;
    }
    // stream the rest in nearest first
    for (let k = 0; k < 4; k++) {
      let best = -1, bd = R;
      const i0 = Math.max(0, Math.floor((cam.x - R) / cs)), i1 = Math.min(n - 1, Math.floor((cam.x + R) / cs)), j0 = Math.max(0, Math.floor((cam.z - R) / cs)), j1 = Math.min(n - 1, Math.floor((cam.z + R) / cs));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
        const ci = j * n + i; if (this.chunks[ci] || !this.counts[ci]) continue;
        const dx = Math.max(i * cs - cam.x, 0, cam.x - (i + 1) * cs), dz = Math.max(j * cs - cam.z, 0, cam.z - (j + 1) * cs), d = Math.sqrt(dx * dx + dz * dz); if (d < bd) { bd = d; best = ci; }
      }
      if (best < 0) break; this._create(best, best % n, (best / n) | 0, bd);
    }
    if (built || this._at.distanceToSquared(cam) > 64) { this._at.copy(cam); this._fill(cam); }
    this._part(cam, rider, dt);
  }

  _create(ci, i, j, d) {
    const t = this.terrain, tc = t.chunksPerSide, k = tc / this.n; let y0 = 1e9, y1 = -1e9;
    for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) { const q = (j * k + b) * tc + i * k + a; y0 = Math.min(y0, t.chunkMin[q]); y1 = Math.max(y1, t.chunkMax[q]); }
    this.chunks[ci] = { meshes: this._build(ci), y0, y1: y1 + 50, d };
  }
}
