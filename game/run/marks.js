// What the run has besides its poles, boards and nets (game/pistes.js): the tracks of two who were here before, choughs that live at the bend below the cliff and at the
// rim, where they lift off as somebody comes, the light that stands on the piste for whoever has lost it, and for whoever is in
// the air a hoop to fly through and the target on the meadow. Two draws at a time.
import * as THREE from 'three';
import { Track } from '../fx.js';
import { Course, LAND, LIP, LIT } from './course.js';
import { patchLit } from '../lighting.js';
import { JUMPS } from '../earth/run.js';

const TRACKS = [[14, 1500], [2300, LIP - 90]], NEAR = 900, TALL = 110; // from and to in metres along the line; how far beside it all this is drawn; height of the light
const HOOP = LIT - 5, TUBE = 1.3, GLOW = 5.5, FACES = 150, RINGS = 16; // a hoop to fly through: metres from its middle to the tube, so that whoever is inside it is counted; how thick the tube and the glow round it are; from how near it no longer turns to face whoever comes; and how far the chalk on the meadow reaches
const FLOCKS = [{ x: 2190, z: 4600 }, { x: 4030, z: 3975 }];

const BLUE = [[0.03, 0.22, 0.95], [0.25, 0.55, 1.0]], GOLD = [[2.6, 0.95, 0.02], [3.6, 2.1, 0.25]]; // the way back, and the meadow

export class Marks {
  constructor(scene, terrain, fx) { this.scene = scene; this.terrain = terrain; this.fx = fx; this.course = new Course(); this.group = new THREE.Group(); this.group.visible = false; scene.add(this.group); this._tracks(); this._beacon(); this._hoop(); this._target(); }
  /** A shaft of light. What stands in front of it, a rise or trees, only dims it. */
  _beacon() {
    const shaft = new THREE.CylinderGeometry(2.2, 2.2, TALL, 20, 1, true).translate(0, TALL / 2 - 2, 0), m = new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.NormalBlending, uniforms: { uT: { value: 0 }, uFoot: { value: new THREE.Vector3() }, uHead: { value: new THREE.Vector3() }, uK: { value: 1 } },
      vertexShader: 'varying float vUp, vFace; void main(){ vUp = uv.y; vec4 p = modelViewMatrix * vec4( position, 1.0 ); vFace = abs( dot( normalize( normalMatrix * normal ), normalize( p.xyz ) ) ); gl_Position = projectionMatrix * p; }',
      fragmentShader: `uniform float uT, uK; uniform vec3 uFoot, uHead; varying float vUp, vFace; void main(){ float wave = 0.75 + 0.25 * sin( vUp * 60.0 - uT * 5.0 ), a = pow( max( 1.0 - vUp, 0.0 ), 0.8 ) * ( 0.75 + 0.5 * vFace ) * wave; gl_FragColor = vec4( mix( uFoot, uHead, vFace * 0.5 ), clamp( a * uK, 0.0, 0.92 ) ); }` });
    this.beacon = new THREE.Mesh(shaft, m); this.beacon.visible = false; this.beacon.renderOrder = 5; this.scene.add(this.beacon);
    const behind = m.clone(); behind.depthFunc = THREE.GreaterDepth; behind.uniforms = { ...m.uniforms, uK: { value: 0.45 } }; const b = new THREE.Mesh(shaft, behind); b.renderOrder = 4; this.beacon.add(b);
  }
  /** A hoop of light standing in the air across the way, a tube with a soft glow round it, in one draw. Far away the tube is drawn thicker, so that it is a ring from the rim as well; the glow thins out
      right in front of the eye, so that nothing lies over the picture on the way through. */
  _hoop() {
    const parts = [[TUBE, 10], [GLOW, 8]].map(([r, n]) => { const g = new THREE.TorusGeometry(HOOP, 1, n, 96); g.setAttribute('aTube', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count).fill(r), 1)); return g; }), g = new THREE.BufferGeometry(), n0 = parts[0].attributes.position.count;
    for (const k of ['position', 'normal', 'aTube']) { const a = parts.map((q) => q.attributes[k]), out = new Float32Array(a[0].array.length + a[1].array.length); out.set(a[0].array); out.set(a[1].array, a[0].array.length); g.setAttribute(k, new THREE.BufferAttribute(out, a[0].itemSize)); }
    g.setIndex([...parts[0].index.array, ...Array.from(parts[1].index.array, (i) => i + n0)]); parts.forEach((q) => q.dispose()); g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), HOOP + 40);
    this.hoop = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, uniforms: { uT: { value: 0 }, uThick: { value: 1 }, uFoot: { value: new THREE.Vector3().fromArray(GOLD[0]) }, uHead: { value: new THREE.Vector3().fromArray(GOLD[1]) } },
      vertexShader: 'attribute float aTube; uniform float uThick; varying float vFace, vGlow, vNear; void main(){ vGlow = step( 2.0, aTube ); vec4 p = modelViewMatrix * vec4( position + normal * ( aTube * mix( uThick, 1.0 + 0.4 * ( uThick - 1.0 ), vGlow ) - 1.0 ), 1.0 ); vFace = abs( dot( normalize( normalMatrix * normal ), normalize( p.xyz ) ) ); vNear = -p.z; gl_Position = projectionMatrix * p; }',
      fragmentShader: 'uniform float uT; uniform vec3 uFoot, uHead; varying float vFace, vGlow, vNear; void main(){ float beat = 0.93 + 0.07 * sin( uT * 3.0 ); gl_FragColor = vGlow > 0.5 ? vec4( uFoot * beat, 0.5 * pow( vFace, 2.4 ) * smoothstep( 45.0, 150.0, vNear ) ) : vec4( mix( uFoot, uHead, vFace * vFace ) * beat, 0.97 ); }' }));
    this.hoop.visible = false; this.hoop.renderOrder = 5; this.scene.add(this.hoop); this.ring = { to: null, y: 0, nx: 0, nz: 1 };
  }
  /** The hoop stands at the next light, across the way of whoever comes and at the height they will have there, and stays until they are through: a light counts from LIT metres, which is before its plane. True while one is drawn. */
  _fly(p, to, dt) {
    const h = this.hoop, r = this.ring; let at = r.to; if (at && at !== to && (p.pos.x - at.x) * r.nx + (p.pos.z - at.z) * r.nz > 16) at = null; // through, and the camera behind as well
    if (!at) { at = r.to = to?.light ? to : null; r.fresh = true; if (!at) return (h.visible = false); }
    const dx = at.x - p.pos.x, dz = at.z - p.pos.z, far = Math.hypot(dx, dz), on = dx * r.nx + dz * r.nz, hs = Math.max(25, Math.hypot(p.vel.x, p.vel.z));
    if (r.fresh || far > FACES) { r.nx = dx / Math.max(far, 1); r.nz = dz / Math.max(far, 1); }
    if (r.fresh || on > 70) { const y = Math.max(this.terrain.height(at.x, at.z) + HOOP + 8, THREE.MathUtils.clamp(p.pos.y + p.vel.y * far / hs, p.pos.y - 0.7 * far, p.pos.y + 0.25 * far)); r.y = r.fresh ? y : r.y + (y - r.y) * (1 - Math.exp(-2.5 * dt)); }
    r.fresh = false; h.position.set(at.x, r.y, at.z); h.rotation.y = Math.atan2(r.nx, r.nz); const u = h.material.uniforms; u.uT.value += dt; u.uThick.value = Math.max(1, far / 260); return (h.visible = true);
  }
  /** Chalk on the grass, as on a landing field: an orange spot and three rings, orange between two white, RINGS metres from the middle to the edge and clear of every tree and house. The lines are drawn
      from where they lie, with sharp edges at any distance, and a little wider from far away, so that it is a target from the wall and from standing on it. */
  _target() {
    const at = [], idx = [], N = 48, R = [0, 2, 4, 6, 8, 10, 12, 14, RINGS + 1.5], x0 = LAND.x.toFixed(1), z0 = LAND.z.toFixed(1);
    R.forEach((d, i) => { for (let k = 0; k <= N; k++) { const a = (k / N) * 2 * Math.PI, x = LAND.x + d * Math.sin(a), z = LAND.z + d * Math.cos(a); at.push(x, this.terrain.height(x, z) + 0.2, z); if (i && k < N) { const o = (i - 1) * (N + 1) + k, q = o + N + 1; idx.push(o, q, o + 1, o + 1, q, q + 1); } } });
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(at, 3)); g.setIndex(idx); g.computeVertexNormals();
    this.target = new THREE.Mesh(g, patchLit(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.95, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, transparent: true, depthWrite: false }), { key: 'run-target',
      fragmentColor: `{ float r_ = distance( vWPos.xz, vec2( ${x0}, ${z0} ) ), w_ = clamp( distance( vWPos, cameraPosition ) * 0.0042, 1.0, 2.2 ), e_ = fwidth( r_ ) * 0.7 + 0.004;
        float spot_ = 1.0 - smoothstep( -e_, e_, r_ - 1.5 * w_ ), in_ = 1.0 - smoothstep( -e_, e_, abs( r_ - 5.5 ) - 0.55 * w_ ), mid_ = 1.0 - smoothstep( -e_, e_, abs( r_ - 10.5 ) - 0.6 * w_ ), out_ = 1.0 - smoothstep( -e_, e_, abs( r_ - ${(RINGS - 0.8).toFixed(1)} ) - 0.55 * w_ );
        float red_ = max( spot_, mid_ ); diffuseColor.rgb = mix( vec3( 0.96, 0.96, 0.93 ), vec3( 1.0, 0.33, 0.02 ), red_ ) * ( 0.93 + 0.07 * vnoise( vWPos.xz * 9.0 ) ); diffuseColor.a = max( red_, max( in_, out_ ) ) * 0.97; }` })); /* the blades of the grass stand through it */ this.target.receiveShadow = true; this.target.visible = false; this.scene.add(this.target);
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
    if (!gold) this.ring.to = null; const light = this._fly(p, gold ? to : null, dt); this.target.visible = gold; const b = this.beacon; b.visible = !!to && !light; if (!b.visible) return; /* a hoop instead of the shaft: never both */ b.position.set(to.x, this.terrain.height(to.x, to.z), to.z); const u = b.material.uniforms, [foot, head] = gold ? GOLD : BLUE; u.uT.value += dt; u.uFoot.value.fromArray(foot); u.uHead.value.fromArray(head); const far = Math.hypot(to.x - p.pos.x, to.z - p.pos.z), w = Math.max(1, far / (gold ? 190 : 110)); b.children[0].visible = !gold; /* in the air nothing hides it, and it must not lie over the rider */ u.uK.value = gold ? 1.5 : 1; b.scale.set(w, gold ? Math.max(0.7, far / 420) : 1, w);
  }
}
/** Where they were in the air. */
const hop = (s) => JUMPS.some((j) => s > j.s - 2 && s < j.s + 24);
