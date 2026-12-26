// Your best run, ridden again beside you: a compact recording of it, and a translucent figure cast from the rider's own model.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchLit } from '../lighting.js';
import { link } from '../character.js';

const EVERY = 0.2, BYTES = 11, MOST = 1500, GRAIN = 12; // seconds between samples; bytes in each; samples kept; steps to a metre
const POSES = [
  { pose: 'ski', gear: 'ski', params: { crouch: 0.55 }, speed: 18 }, { pose: 'board', gear: 'board', params: { crouch: 0.55 }, speed: 18 }, { pose: 'wing', gear: 'wing', anchor: 'hips', params: { spread: 1 }, speed: 45, airTime: 9, predictedAir: 20 },
  { pose: 'chute', gear: 'chute', anchor: 'feet', params: {}, speed: 9, airTime: 9, predictedAir: 20 }, { pose: 'pogo', gear: 'pogo', params: { crouch: 0.4 }, speed: 8 }, { pose: null, gear: null, params: {}, speed: 0 },
  { pose: 'superman', gear: 'cape', anchor: 'hips', params: {}, speed: 45, airTime: 9, boost: 0.5 }, // for a friend flying far off: see net/riders.js
];
/** Which of the figures stands for a pose. */
export const figureFor = (pose) => { const k = pose === 'heroFly' ? 6 : POSES.findIndex((s) => s.pose === (pose || null)); return k < 0 ? 5 : k; };
const _a = new THREE.Vector3(), _q = new THREE.Quaternion();

/** One run as bytes: three positions of 1/12 m from the start (metres of height included), the turn as four signed bytes, and the pose. */
export class Tape {
  constructor() { this.buf = new Uint8Array(BYTES * MOST); this.view = new DataView(this.buf.buffer); this.n = 0; }
  clear() { this.n = 0; }
  /** Keep the player as it is at `time` seconds, when a sample is due. The figure turns about its feet, the player in a flip about its middle. */
  record(p, o, time) {
    if (this.n >= MOST || time < this.n * EVERY) return; const v = this.view, i = this.n++ * BYTES, up = p.vis.pivot || 0; _a.set(0, -up, 0).applyQuaternion(p.quat); const put = (k, m) => v.setInt16(i + k, Math.max(-32767, Math.min(32767, Math.round(m * GRAIN))));
    put(0, p.pos.x + _a.x - o.x); put(2, p.pos.y + _a.y + up - o.y); put(4, p.pos.z + _a.z - o.z); const q = p.quat; [q.x, q.y, q.z, q.w].forEach((c, k) => v.setInt8(i + 6 + k, Math.round(c * 127)));
    const k = POSES.findIndex((s) => s.pose === (p.vis.pose || null)); v.setUint8(i + 10, k < 0 ? (this.n > 1 ? v.getUint8(i - 1) : 5) : k);
  }
  toText() { let s = ''; for (let i = 0; i < this.n * BYTES; i++) s += String.fromCharCode(this.buf[i]); return btoa(s); }
  fromText(text) { this.n = 0; try { const s = atob(text || ''), n = Math.min(MOST, Math.floor(s.length / BYTES)); for (let i = 0; i < n * BYTES; i++) this.buf[i] = s.charCodeAt(i); this.n = n; } catch { /* an unreadable recording is no recording */ } return this.n > 1; }
  /** Where the recorded rider was at `time`, into `pos` and `quat`. Returns the pose, or -1 once the recording is over. */
  at(time, o, pos, quat) {
    const f = Math.max(0, time / EVERY), a = Math.min(this.n - 1, Math.floor(f)), b = Math.min(this.n - 1, a + 1), t = Math.min(1, f - a), v = this.view, i = a * BYTES, j = b * BYTES, mix = (k) => (v.getInt16(i + k) + (v.getInt16(j + k) - v.getInt16(i + k)) * t) / GRAIN;
    pos.set(o.x + mix(0), o.y + mix(2), o.z + mix(4)); quat.set(v.getInt8(i + 6), v.getInt8(i + 7), v.getInt8(i + 8), v.getInt8(i + 9)); _q.set(v.getInt8(j + 6), v.getInt8(j + 7), v.getInt8(j + 8), v.getInt8(j + 9));
    if (quat.lengthSq() < 1) quat.identity(); else quat.normalize(); if (_q.lengthSq() < 1) _q.copy(quat); else _q.normalize(); quat.slerp(_q, t); return f > this.n - 1 + 5 ? -1 : v.getUint8(i + 10);
  }
}

/** The rider and gear, frozen in one pose, as a single geometry about the root. */
function cast(rider, vis) {
  const { root } = rider, parts = [], v = new THREE.Vector3(), inv = new THREE.Matrix4(); root.position.set(0, 0, 0); root.quaternion.identity(); rider.source = ''; rider.fresh = true; for (let i = 0; i < 30; i++) rider.update(0.1, { ...vis, time: i * 0.1 }); root.updateMatrixWorld(true); inv.copy(root.matrixWorld).invert();
  root.traverseVisible((o) => {
    if (!o.isMesh || !o.geometry.index || [].concat(o.material)[0].isShaderMaterial) return; const g = o.geometry, n = g.attributes.position.count, p = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { o.getVertexPosition(i, v).applyMatrix4(o.matrixWorld).applyMatrix4(inv); p[i * 3] = v.x; p[i * 3 + 1] = v.y; p[i * 3 + 2] = v.z; }
    const out = new THREE.BufferGeometry(); out.setAttribute('position', new THREE.BufferAttribute(p, 3)); out.setIndex(Array.from(g.index.array.subarray(0, Math.min(g.index.count, g.drawRange.count)))); parts.push(out); // only the garments that are worn
  });
  const all = mergeGeometries(parts); all.computeVertexNormals(); const N = all.attributes.normal; for (let i = 0; i < N.count; i++) if (!(N.getX(i) ** 2 + N.getY(i) ** 2 + N.getZ(i) ** 2 > 0.5)) N.setXYZ(i, 0, 1, 0); all.computeBoundingSphere(); return all; // corners without an area have no normal of their own
}

export class Ghost {
  constructor(scene) {
    this.shapes = POSES.map((vis) => cast(link.rider, vis)); Object.assign(link.rider, { source: '', fresh: true, open: 0 }); link.rider.last.set(0, 0, 0);
    // the blue of the map's snow contours, denser at its outline: it shows on snow and against rock, and is never taken for the real rider
    const material = patchLit(new THREE.MeshStandardMaterial({ color: 0x3d86c6, roughness: 0.9, transparent: true, side: THREE.DoubleSide }), { key: 'ghost', fragmentRough: 'float rim_ = 1.0 - clamp( abs( dot( unit( vNormal ), unit( vViewPosition ) ) ), 0.0, 1.0 ); diffuseColor.a = 0.42 + 0.5 * rim_;', fragmentEmissive: 'totalEmissiveRadiance += vec3( 0.05, 0.13, 0.22 ) * ( 0.3 + uNight ) * ( 0.4 + rim_ );' });
    this.mesh = new THREE.Mesh(this.shapes[0], material); this.mesh.visible = false; this.mesh.renderOrder = 2; scene.add(this.mesh); this.pose = 0;
  }
  hide() { this.mesh.visible = false; }
  /** Stand where the recording was at `time`. Close to the player it is hidden: two riders in one place only confuse. */
  show(tape, time, origin, player) {
    const { mesh } = this, pose = tape.at(time, origin, mesh.position, mesh.quaternion); mesh.visible = pose >= 0 && mesh.position.distanceToSquared(player) > 2.2; if (!mesh.visible || pose === this.pose) return; this.pose = pose; mesh.geometry = this.shapes[pose] || this.shapes[5];
  }
}
