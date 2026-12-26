// What shows the way without a painted lane: the yellow poles of a ski route every sixty metres where no piste runs, the tracks of two who were here
// before, and choughs that live at the cornice and at the rim, where they lift off as somebody comes. Two draws, only near the run.
import * as THREE from 'three';
import { Kit, kitMaterial, PAINT } from '../kit.js';
import { Track } from '../fx.js';
import { Course } from './course.js';

const POLES = [[30, 1680, 60, 11], [2430, 2800, 45, 8]], TRACKS = [[14, 1660], [2360, 2868]], NEAR = 900; // from, to, spacing and how far beside the line, in metres
const FLOCKS = [{ x: 2330, z: 3846 }, { x: 4030, z: 3975 }];

export class Marks {
  constructor(scene, terrain, fx) { this.scene = scene; this.terrain = terrain; this.fx = fx; this.course = new Course(); this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group); this._poles(); this._tracks(); }
  _poles() {
    const at = []; for (const [a, b, gap, out] of POLES) for (let s = a, k = 0; s < b; s += gap, k++) { const q = this.course.point(s), side = k % 2 ? 1 : -1, x = q.x - Math.cos(q.yaw) * out * side, z = q.z + Math.sin(q.yaw) * out * side; at.push([x, this.terrain.height(x, z), z, Math.sin(s * 7.3) * 0.05]); }
    const k = new Kit().mat(PAINT, 0xf2c200, { rough: 0.5, snow: false }).tube([0, -0.5, 0], [0, 1.7, 0], 0.045, 0.04, 7).mat(PAINT, 0x17181a, { rough: 0.5, snow: false }).tube([0, 1.7, 0], [0, 2.0, 0], 0.046, 0.044, 7).mat(PAINT, 0xf2c200, { rough: 0.5, snow: false }).tube([0, 2.0, 0], [0, 2.3, 0], 0.045, 0.04, 7, true).build();
    const m = new THREE.InstancedMesh(k, kitMaterial(), at.length), o = new THREE.Object3D(); at.forEach(([x, y, z, lean], i) => { o.position.set(x, y, z); o.rotation.set(lean, 0, lean * 0.7); o.updateMatrix(); m.setMatrixAt(i, o.matrix); }); m.castShadow = m.receiveShadow = true; m.computeBoundingSphere(); this.group.add(m);
  }
  _tracks() {
    const t = new Track(this.fx.light, 4200); let n = 0;
    for (const [a, b] of TRACKS) for (const who of [0, 1]) for (const ski of [-1, 1]) for (let s = a + who * 9; s < b; s += 2.5) {
      if (n++ > 3300) break; const q = this.course.point(s), swing = who ? 2.6 * Math.sin(s / 19) + 1.4 : -1.6 + 1.2 * Math.sin(s / 31 + 1), turn = Math.atan((who ? 2.6 / 19 * Math.cos(s / 19) : 1.2 / 31 * Math.cos(s / 31 + 1))), yaw = q.yaw - turn, o = swing + ski * 0.17, lx = -Math.cos(q.yaw), lz = Math.sin(q.yaw);
      const x = q.x + lx * o, z = q.z + lz * o; t.add(this.terrain, x, z, -Math.cos(yaw), Math.sin(yaw), 0.085, s === a + who * 9 || s + 2.5 >= b || hop(s) ? 0 : 0.6, 0); // each line begins and ends without depth, so nothing is drawn from the end of one to the start of the next
    }
    this.group.add(t.mesh); this.lines = t;
  }
  /** The flock is told of two more places to live. */
  gather(birds) { if (!birds?.homes.length || this.told) return; this.told = true; for (const f of FLOCKS) { const y = this.terrain.height(f.x, f.z), at = Array.from({ length: 9 }, (_, i) => { const x = f.x + Math.sin(i * 2.4) * (2 + i), z = f.z + Math.cos(i * 2.4) * (2 + i); return { x, z, y: this.terrain.height(x, z) }; }); birds.homes.push({ x: f.x, y: y + 6, z: f.z, at }); } }
  update(p) { this.group.visible = p.pos.x > 1000 && p.pos.x < 4000 + NEAR && p.pos.z > 3822 - NEAR && p.pos.z < 4320 + NEAR && p.pos.y > 1300; }
}
/** Where they were in the air. */
const hop = (s) => (s > 262 && s < 290) || (s > 484 && s < 565) || (s > 912 && s < 980);
