// What marks a line in the valley: slalom poles with a flag between them on the ground, tethered balloons with a long banner in the air, an arch at the finish, and a yellow post at each start.
import * as THREE from 'three';
import { Kit, kitMaterial, PAINT, LAMP, STEEL } from '../kit.js';
import { room } from './run.js';

const NEXT = new THREE.Color(0xd8232a), LATER = new THREE.Color(0x2b5f9e), MOST = 40, BANNER = 17;
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _s = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);

function flagPoles() {
  const k = new Kit(); // taller than the real thing, so that a gate reads from 100 m at speed
  for (const x of [-0.85, 0.85]) { k.mat(PAINT, 0xffffff, { rough: 0.45, snow: false, paint: true }).tube([x, -1, 0], [x, 3.5, 0], 0.045, 0.045, 7); k.mat(LAMP, 0xffffff, { snow: false }).tube([x, 3.5, 0], [x, 3.62, 0], 0.055, 0.03, 7); }
  k.mat(PAINT, 0xffffff, { rough: 0.8, snow: false, paint: true }).box(0, 2.55, 0, 1.62, 1.5, 0.03); k.mat(PAINT, 0xf4f1e8, { rough: 0.8, snow: false }).box(0, 2.55, 0, 1.63, 0.34, 0.045);
  return k.build();
}
function balloon() {
  const k = new Kit().mat(PAINT, 0xffffff, { rough: 0.35, snow: false, paint: true }), rings = [[6.6, 0.25], [7.1, 1.1], [8, 1.9], [9.2, 2.35], [10.4, 2.2], [11.4, 1.5], [11.95, 0.5]];
  for (let i = 1; i < rings.length; i++) k.mat(PAINT, i === 3 ? 0xf4f1e8 : 0xffffff, { rough: 0.35, snow: false, paint: i !== 3 }).tube([0, rings[i - 1][0], 0], [0, rings[i][0], 0], rings[i - 1][1], rings[i][1], 14, i === rings.length - 1);
  k.mat(STEEL, 0x3a3d40, { snow: false }).beam([-1.7, 5.4, 0], [1.7, 5.4, 0], 0.09).beam([0, 6.6, 0], [-1.7, 5.4, 0], 0.05).beam([0, 6.6, 0], [1.7, 5.4, 0], 0.05);
  for (let i = 0; i < 5; i++) k.mat(PAINT, i % 2 ? 0xf4f1e8 : 0xffffff, { rough: 0.85, snow: false, paint: !(i % 2) }).box(0, 5.4 - (i + 0.5) * (BANNER / 5), 0, 3.4, BANNER / 5, 0.06);
  k.mat(LAMP, 0xffffff, { snow: false }).box(0, 5.4 - BANNER - 0.15, 0, 3.4, 0.3, 0.12); k.mat(STEEL, 0x3a3d40, { snow: false }).beam([0, 5.4 - BANNER, 0], [0, -26, 0], 0.07);
  return k.build();
}
function arch() {
  const k = new Kit(), w = 7.6; for (const x of [-w, w]) { k.mat(PAINT, 0x1c1e20, { rough: 0.6, snow: false }).box(x, 2.6, 0, 0.3, 7.4, 0.3); k.mat(LAMP, 0xffffff, { snow: false }).box(x, 6.38, 0, 0.32, 0.16, 0.32); }
  k.mat(PAINT, 0xffcb05, { rough: 0.7 }).box(0, 5.55, 0, w * 2, 1.25, 0.1); const n = 24, c = (w * 2) / n;
  for (let i = 0; i < n; i++) for (let j = 0; j < 2; j++) if ((i + j) % 2) k.mat(PAINT, 0x111111, { rough: 0.7, snow: false }).box(-w + (i + 0.5) * c, 4.76 - j * 0.3 + 0.0, 0, c, 0.3, 0.08); else k.mat(PAINT, 0xf4f1e8, { rough: 0.7, snow: false }).box(-w + (i + 0.5) * c, 4.76 - j * 0.3, 0, c, 0.3, 0.08);
  return k.build();
}
function startPost() {
  const k = new Kit().mat(STEEL, 0x8b8f92, { snow: false }).tube([0, -0.8, 0], [0, 2.75, 0], 0.045, 0.045, 8), sign = (y, h, d, hex) => { // a hiking arm, pointing the way
    const t = 0.02 + d, a = [[-0.12, y - h], [0.95, y - h], [1.22, y], [0.95, y + h], [-0.12, y + h]]; k.mat(PAINT, hex, { rough: 0.6 });
    for (const s of [1, -1]) { const q = a.map(([z, v]) => [s * t, v, z]), o = s > 0 ? q.slice().reverse() : q; k.quad(o[0], o[1], o[3], o[4]); k.quad(o[1], o[2], o[2], o[3]); }
    k.quad([-t, y + h, -0.12], [t, y + h, -0.12], [t, y + h, 0.95], [-t, y + h, 0.95]);
  };
  sign(2.45, 0.17, 0, 0x111111); sign(2.45, 0.15, 0.004, 0xffcb05); sign(2.05, 0.17, 0, 0x111111); sign(2.05, 0.15, 0.004, 0xf4f1e8);
  return k.build();
}

export class Gates {
  constructor(scene, terrain, lines) {
    this.terrain = terrain; this.line = null; this.next = 0; this.group = new THREE.Group(); scene.add(this.group); const plain = kitMaterial(), tinted = kitMaterial({ tint: true }); for (const m of [plain, tinted]) this._cloth(m);
    const make = (geo, mat, n) => { const m = new THREE.InstancedMesh(geo, mat, n); m.count = 1; m.setMatrixAt(0, _m.makeTranslation(0, -900, 0)); m.visible = false; /* one out of sight, so that warming up has something to draw */ if (mat === tinted) geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)); this.group.add(m); return m; };
    this.poles = make(flagPoles(), tinted, MOST); this.poles.castShadow = true; this.air = make(balloon(), tinted, MOST); this.arch = make(arch(), plain, 1); this.arch.castShadow = true; this.posts = make(startPost(), plain, lines.length);
    lines.forEach((l, i) => { const { x, z, yaw } = l.start, X = x + Math.cos(yaw) * 2.2, Z = z - Math.sin(yaw) * 2.2; this._put(this.posts, i, X, terrain.height(X, Z), Z, yaw - 0.8); }); this._done(this.posts, lines.length);
  }
  /** Thin cloth lets the sun through, so a flag seen from its shaded side still shows its colour. */
  _cloth(m) {
    const lit = m.onBeforeCompile, key = m.customProgramCacheKey(); m.customProgramCacheKey = () => `${key} cloth`;
    m.onBeforeCompile = (s, r) => { lit.call(m, s, r); s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * uLightCol * lmSun * 0.14 * clamp( 0.2 - dot( unit( vWNrm ), uLightDir ), 0.0, 1.0 );'); };
  }
  _put(mesh, i, x, y, z, yaw) { mesh.setMatrixAt(i, _m.compose(_p.set(x, y, z), _q.setFromAxisAngle(UP, yaw), _s)); }
  _done(mesh, n) { mesh.count = n; mesh.visible = n > 0; mesh.instanceMatrix.needsUpdate = true; if (n) mesh.computeBoundingSphere(); }
  /** Stand up the gates of `line`, or clear them away with null. */
  show(line) {
    if (line === this.line) return; this.line = line; this.at = []; let poles = 0, air = 0, arch = 0;
    line?.gates.forEach((g, i) => {
      const [x, z, yaw, y] = g, half = room(line, g).half; if (i === line.gates.length - 1 && y == null) { this._put(this.arch, arch++, x, this.terrain.height(x, z), z, yaw); this.at.push(null); return; }
      const mesh = y == null ? this.poles : this.air, first = y == null ? poles : air;
      for (const s of [-1, 1]) { const w = half + (y == null ? 0.9 : 2), X = x + Math.cos(yaw) * w * s, Z = z - Math.sin(yaw) * w * s; this._put(mesh, y == null ? poles++ : air++, X, y ?? this.terrain.height(X, Z), Z, yaw); }
      this.at.push([mesh, first]);
    });
    this._done(this.poles, poles); this._done(this.air, air); this._done(this.arch, arch); this.aim(0);
  }
  /** Gate `next` is the one to ride for: it turns red, those after it stay blue, and those behind are taken away. */
  aim(next) {
    this.next = next; this.at.forEach((a, i) => { if (!a) return; const [mesh, k] = a, tint = mesh.geometry.attributes.aTint; for (const j of [k, k + 1]) { (i === next ? NEXT : LATER).toArray(tint.array, j * 3); if (i < next) { mesh.getMatrixAt(j, _m); _m.elements[13] = -500; mesh.setMatrixAt(j, _m); } } tint.needsUpdate = mesh.instanceMatrix.needsUpdate = true; });
  }
  /** Back to the first gate. */
  reset() { const l = this.line; this.line = null; this.show(l); }
  /** The balloons ride the wind a little. */
  sway(time) { if (this.air.visible) this.air.position.set(Math.sin(time * 0.31) * 0.7, Math.sin(time * 0.47) * 0.6, Math.cos(time * 0.27) * 0.7); }
}
