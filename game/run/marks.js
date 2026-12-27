// What the run has besides its poles, boards and nets (game/pistes.js): the tracks of two who were here before, choughs that live at the bend below the cliff and at the
// rim, where they lift off as somebody comes, the light that stands on the piste for whoever has lost it, and the target on the
// meadow for whoever is in the air. Two draws at a time.
import * as THREE from 'three';
import { Track } from '../fx.js';
import { Course, LAND, LIP } from './course.js';
import { patchLit } from '../lighting.js';
import { JUMPS } from '../earth/run.js';

const TRACKS = [[14, 1500], [2300, LIP - 90]], NEAR = 900, TALL = 110; // from and to in metres along the line; how far beside it all this is drawn; height of the light
const FLOCKS = [{ x: 2190, z: 4600 }, { x: 4030, z: 3975 }];

const BLUE = [[0.03, 0.22, 0.95], [0.25, 0.55, 1.0]], GOLD = [[2.6, 0.95, 0.02], [3.6, 2.1, 0.25]]; // the way back, and the meadow

export class Marks {
  constructor(scene, terrain, fx) { this.scene = scene; this.terrain = terrain; this.fx = fx; this.course = new Course(); this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group); this._tracks(); this._beacon(); this._target(); }
  /** A shaft of light. What stands in front of it, a rise or trees, only dims it. */
  _beacon() {
    const shaft = new THREE.CylinderGeometry(2.2, 2.2, TALL, 20, 1, true).translate(0, TALL / 2 - 2, 0), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending, uniforms: { uT: { value: 0 }, uFoot: { value: new THREE.Vector3() }, uHead: { value: new THREE.Vector3() }, uK: { value: 1 }, uAll: { value: 0 } },
      vertexShader: 'varying float vUp, vFace; void main(){ vUp = uv.y; vec4 p = modelViewMatrix * vec4( position, 1.0 ); vFace = abs( dot( normalize( normalMatrix * normal ), normalize( p.xyz ) ) ); gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform float uT, uK, uAll; uniform vec3 uFoot, uHead; varying float vUp, vFace; void main(){ float wave = 0.75 + 0.25 * sin( vUp * 60.0 - uT * 5.0 ), a = mix( pow( max( 1.0 - vUp, 0.0 ), 0.8 ), 1.0, uAll ) * ( 0.75 + 0.5 * vFace ) * wave; a = mix( a, ( 0.06 + 1.5 * pow( vFace, 2.2 ) ) * smoothstep( 1.0, 0.75, vUp ) * ( 0.88 + 0.12 * wave ), uAll ); /* one to fly through is brightest along its middle and has no edge */ gl_FragColor = vec4( mix( uFoot, uHead, mix( vFace * 0.5, pow( vFace, 3.0 ), uAll ) ), clamp( a * uK, 0.0, 0.92 ) ); }` });
    this.beacon = new THREE.Mesh(shaft, m); this.beacon.visible = false; this.beacon.renderOrder = 5; this.scene.add(this.beacon);
    const behind = m.clone(); behind.depthFunc = THREE.GreaterDepth; behind.uniforms = { ...m.uniforms, uK: { value: 0.45 } }; const b = new THREE.Mesh(shaft, behind); b.renderOrder = 4; this.beacon.add(b);
  }
  /** Rings on the grass, orange and white, as on a landing field: 21 m from the middle to the edge, seen from the wall. */
  _target() {
    const at = [], col = [], idx = [], N = 40, R = [[0, 3.2], [3.2, 7.6], [7.6, 12], [12, 16.4], [16.4, 20.8]], O = new THREE.Color('#ff5a00').toArray(), W = [0.95, 0.95, 0.92];
    R.forEach((r, i) => { for (let k = 0; k <= N; k++) for (const d of r) { const a = (k / N) * 2 * Math.PI, x = LAND.x + d * Math.sin(a), z = LAND.z + d * Math.cos(a); at.push(x, this.terrain.height(x, z) + 0.22, z); col.push(...(i % 2 ? W : O)); if (d === r[1] && k < N) { const o = at.length / 3 - 2; idx.push(o, o + 1, o + 2, o + 2, o + 1, o + 3); } } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3)); g.setIndex(idx); g.computeVertexNormals();
    this.target = new THREE.Mesh(g, patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, transparent: true, depthWrite: false }), { key: 'run-target', fragmentColor: 'float n_ = vnoise( vWPos.xz * 2.3 ), r_ = distance( vWPos.xz, vec2( ' + LAND.x.toFixed(1) + ', ' + LAND.z.toFixed(1) + ' ) ); diffuseColor.a = mix( 0.10 + 0.40 * n_, 0.92, smoothstep( 12.0, 80.0, distance( vWPos, cameraPosition ) ) ) * ( 1.0 - smoothstep( 19.4 + n_, 20.8, r_ ) );' })); /* chalk on the grass: from near by the blades show through */ this.target.receiveShadow = true; this.target.visible = false; this.scene.add(this.target);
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
  /** `to`: the place on the piste to make for, for somebody who has lost it, or the meadow for somebody in the air (`gold`). */
  update(p, to, dt = 0, gold = false) {
    this.group.visible = p.pos.x > 1186 - NEAR && p.pos.x < 4000 + NEAR && p.pos.z > 3969 - NEAR && p.pos.z < 4826 + NEAR && p.pos.y > 1300;
    const light = gold && !!to?.light; this.target.visible = gold; const b = this.beacon; b.visible = !!to; if (!to) return; b.position.set(to.x, this.terrain.height(to.x, to.z), to.z); const u = b.material.uniforms, [foot, head] = gold ? GOLD : BLUE; u.uT.value += dt; u.uFoot.value.fromArray(foot); u.uHead.value.fromArray(head); const far = Math.hypot(to.x - p.pos.x, to.z - p.pos.z), w = Math.max(1, far / (gold ? 190 : 110)); b.children[0].visible = !gold; /* in the air nothing hides it, and it must not lie over the rider */ u.uK.value = gold ? 1.5 : 1; if (light) { b.position.y = Math.max(b.position.y, p.pos.y - 420); const wide = 2.6 + far / 260; b.scale.set(wide, (Math.max(b.position.y + 160, p.pos.y + 130) - b.position.y) / TALL, wide); } /* tall enough to be flown through at any height */ else b.scale.set(w, gold ? Math.max(0.7, far / 420) : 1, w); u.uAll.value = light ? 1 : 0; if (light) u.uK.value = Math.min(0.8, 0.3 + far / 500);
  }
}
/** Where they were in the air. */
const hop = (s) => JUMPS.some((j) => s > j.s - 2 && s < j.s + 24);
