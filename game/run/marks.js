// What the run has besides its poles, boards and nets (game/pistes.js): the tracks of two who were here before, choughs that live at the bend below the cliff and at the
// rim, where they lift off as somebody comes, and the light that stands on the piste for whoever has lost it. Two draws, only near the run.
import * as THREE from 'three';
import { Track } from '../fx.js';
import { Course, LIP } from './course.js';
import { JUMPS } from '../earth/run.js';

const TRACKS = [[14, 1500], [2300, LIP - 90]], NEAR = 900, TALL = 90; // from and to in metres along the line; how far beside it all this is drawn; height of the light
const FLOCKS = [{ x: 2190, z: 4600 }, { x: 4030, z: 3975 }];

export class Marks {
  constructor(scene, terrain, fx) { this.scene = scene; this.terrain = terrain; this.fx = fx; this.course = new Course(); this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group); this._tracks(); this._beacon(); }
  /** A shaft of blue light with a ring on the snow, to be seen over a rise and through trees. */
  _beacon() {
    const shaft = new THREE.CylinderGeometry(1.5, 1.5, TALL, 20, 1, true).translate(0, TALL / 2 - 2, 0), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending, uniforms: { uT: { value: 0 } },
      vertexShader: 'varying float vUp, vFace; void main(){ vUp = uv.y; vec4 p = modelViewMatrix * vec4( position, 1.0 ); vFace = abs( dot( normalize( normalMatrix * normal ), normalize( p.xyz ) ) ); gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform float uT; varying float vUp, vFace; void main(){ float wave = 0.75 + 0.25 * sin( vUp * 60.0 - uT * 5.0 ), a = pow( max( 1.0 - vUp, 0.0 ), 0.8 ) * ( 0.35 + 0.6 * vFace ) * wave; gl_FragColor = vec4( mix( vec3( 0.03, 0.22, 0.95 ), vec3( 0.55, 0.78, 1.0 ), vFace * 0.55 ), clamp( a, 0.0, 0.9 ) ); }` });
    this.beacon = new THREE.Mesh(shaft, m); this.beacon.visible = false; this.beacon.renderOrder = 5; this.scene.add(this.beacon);
  }
  _tracks() {
    const t = new Track(this.fx.light, 4200); let n = 0;
    for (const [a, b] of TRACKS) for (const who of [0, 1]) for (const ski of [-1, 1]) for (let s = a + who * 9; s < b; s += 2.5) {
      if (n++ > 3300) break; const q = this.course.point(s), swing = who ? 2.6 * Math.sin(s / 19) + 1.4 : -1.6 + 1.2 * Math.sin(s / 31 + 1), turn = Math.atan((who ? 2.6 / 19 * Math.cos(s / 19) : 1.2 / 31 * Math.cos(s / 31 + 1))), yaw = q.yaw - turn, o = swing + ski * 0.17, lx = -Math.cos(q.yaw), lz = Math.sin(q.yaw);
      const x = q.x + lx * o, z = q.z + lz * o; t.add(this.terrain, x, z, -Math.cos(yaw), Math.sin(yaw), 0.085, s + 2.5 >= b || hop(s) ? 0 : 0.6, 0);
    }
    this.group.add(t.mesh); this.lines = t;
  }
  /** The flock is told of two more places to live. */
  gather(birds) { if (!birds?.homes.length || this.told) return; this.told = true; for (const f of FLOCKS) { const y = this.terrain.height(f.x, f.z), at = Array.from({ length: 9 }, (_, i) => { const x = f.x + Math.sin(i * 2.4) * (2 + i), z = f.z + Math.cos(i * 2.4) * (2 + i); return { x, z, y: this.terrain.height(x, z) }; }); birds.homes.push({ x: f.x, y: y + 6, z: f.z, at }); } }
  /** `to`: the place on the piste to make for, for somebody who has lost it. */
  update(p, to, dt = 0) {
    this.group.visible = p.pos.x > 1186 - NEAR && p.pos.x < 4000 + NEAR && p.pos.z > 3969 - NEAR && p.pos.z < 4826 + NEAR && p.pos.y > 1300;
    const b = this.beacon; b.visible = !!to; if (!to) return; b.position.set(to.x, this.terrain.height(to.x, to.z), to.z); b.material.uniforms.uT.value += dt; const far = Math.hypot(to.x - p.pos.x, to.z - p.pos.z); b.scale.set(Math.max(1, far / 130), 1, Math.max(1, far / 130));
  }
}
/** Where they were in the air. */
const hop = (s) => JUMPS.some((j) => s > j.s - 2 && s < j.s + 24);
