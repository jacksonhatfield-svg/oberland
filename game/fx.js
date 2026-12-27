// Effects tied to the rider: carved tracks that stay in the snow, spray off the loaded edge, powder bursts, contact shadow, wing-tip trails, air streaks,
// and the close grain of the snow, without which ninety kilometres an hour look like standing still.
import * as THREE from 'three';
import { shared, LIGHT_GLSL } from './lighting.js';
import { link } from './character.js';
import { snowLight } from './particles.js';

const V = THREE.Vector3, clamp = THREE.MathUtils.clamp, rnd = () => Math.random() - 0.5;
const still = typeof matchMedia !== 'undefined' && matchMedia('(prefers-reduced-motion: reduce)');
const _a = new V(), _b = new V(), _n = new V(), _s = new V(), _v = new V(), _q = new THREE.Quaternion(), UP = new V(0, 1, 0);
const GAP = 12; // metres between two sections of a track that cannot belong to one stretch

/** Ribbon pressed into the snow, stored as a ring of cross-sections so a long run stays visible without growing. */
export class Track {
  constructor(uniforms, max = 1500) {
    this.max = max; this.head = 0; this.count = 0; this.on = false; this.last = new V(); this.prev = { x: 0, z: 0, lx: 1, lz: 0, w: 0, depth: 0 }; const n = max * 2;
    this.pos = new Float32Array(n * 3); this.lat = new Float32Array(n * 3); this.dat = new Float32Array(n * 4); // side, depth, serial number, ploughed snow
    const g = new THREE.BufferGeometry(); this.attrs = [['position', this.pos, 3], ['aLat', this.lat, 3], ['aDat', this.dat, 4]].map(([k, a, s]) => { const b = new THREE.BufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; });
    const idx = new Uint16Array(max * 6); for (let i = 0; i < max; i++) { const a = i * 2, b = ((i + 1) % max) * 2; idx.set([a, b, a + 1, a + 1, b, b + 1], i * 6); } g.setIndex(new THREE.BufferAttribute(idx, 1));
    this.serial = 0; this.uHead = { value: 0 };
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      // drawn a little nearer to the eye than it is: same place on screen, but never swallowed by the coarser terrain mesh
      // the ribbon multiplies the snow under it, so it keeps the snow's own light, shadow and sparkle at any hour
      transparent: true, depthWrite: false, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { ...uniforms, uHead: this.uHead, uMax: { value: max } },
      vertexShader: 'attribute vec3 aLat; attribute vec4 aDat; uniform float uHead, uMax; varying vec4 vD; varying vec3 vL, vW; void main(){ vD = aDat; float age = uHead - aDat.z; vD.y *= ( 1.0 - smoothstep( uMax * 0.8, uMax - 3.0, age ) ) * step( age, uMax - 2.0 ); vL = aLat; vW = position; vec3 e = cameraPosition - position; float d = max( length( e ), 0.1 ); gl_Position = projectionMatrix * viewMatrix * vec4( position + e / d * min( 0.1 + 0.02 * d, d * 0.3 ), 1.0 ); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uSun, uAmb, uLightDir; uniform sampler2D uNoise; varying vec4 vD; varying vec3 vL, vW; ${LIGHT_GLSL}
        void main() {
          if ( vD.y < 0.01 ) discard; float n1 = texture2D( uNoise, vW.xz * 0.11 ).r - 0.5, n2 = texture2D( uNoise, vW.xz * 0.9 ).g - 0.5, x = vD.x + n1 * 0.14 + n2 * 0.06, ax = abs( x ), blur = clamp( fwidth( x ), 0.0, 1.0 ), keep = 1.0 - blur;
          float trough = 1.0 - smoothstep( 0.50 - blur * 0.4, 0.66 + blur * 0.3, ax );
          // cross-section: down into the trough, then up and over the thrown-out edge
          float slope = ( smoothstep( 0.34, 0.54, ax ) * ( 1.0 - smoothstep( 0.58, 0.72, ax ) ) - 0.8 * smoothstep( 0.74, 0.84, ax ) * ( 1.0 - smoothstep( 0.86, 1.0, ax ) ) ) * sign( x ) + n2 * trough * 0.5;
          vec3 L = vL / max( length( vL ), 1e-4 ), N0 = cross( dFdx( vW ), dFdy( vW ) ); N0 *= sign( N0.y + 1e-9 ) / max( length( N0 ), 1e-9 ); vec3 N = N0 - L * slope * keep * ( 0.8 + 0.8 * vD.w ); N /= max( length( N ), 1e-4 );
          vec2 lit = terrainLight( vW ); vec3 key = uSun * lit.x, amb = uAmb * lit.y; float open = 1.0 - 0.16 * trough * keep;
          vec3 ratio = ( amb * open + key * max( dot( N, uLightDir ), 0.0 ) ) / max( amb + key * max( dot( N0, uLightDir ), 0.0 ), vec3( 1e-3 ) ); ratio = mix( ratio, ratio * vec3( 0.80, 0.875, 0.955 ), trough );
          gl_FragColor = vec4( mix( vec3( 1.0 ), clamp( ratio, vec3( 0.52, 0.64, 0.79 ), vec3( 1.6 ) ), clamp( vD.y, 0.0, 1.0 ) * ( 1.0 - smoothstep( 0.92, 1.0, abs( vD.x ) ) ) ), 1.0 );
        }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 1;
  }
  /** Add a cross-section centred on (x, z); w is the half width. depth 0 ends the current stretch. */
  add(terrain, x, z, lx, lz, w, depth, plough) {
    // two sections far apart are never one stretch: the ribbon between them would lie across the gap as a beam, fading from the deep end to the other
    const q = this.prev, far = this.count > 0 && Math.hypot(x - q.x, z - q.z) > GAP;
    if (far && q.depth > 0) this._put(terrain, q.x, q.z, q.lx, q.lz, q.w, 0, 0); if (far && depth > 0) this._put(terrain, x, z, lx, lz, w, 0, 0);
    this._put(terrain, x, z, lx, lz, w, depth, plough);
  }
  _put(terrain, x, z, lx, lz, w, depth, plough) {
    const i = this.head, j = (i + 1) % this.max, l = Math.hypot(lx, lz) || 1; lx /= l; lz /= l; Object.assign(this.prev, { x, z, lx, lz, w, depth });
    for (let s = 0; s < 2; s++) { const k = i * 2 + s, e = s ? 1 : -1, px = x + lx * w * e, pz = z + lz * w * e, y = terrain.height(px, pz); this.pos[k * 3] = px; this.pos[k * 3 + 1] = y + 0.022; this.pos[k * 3 + 2] = pz; this.lat[k * 3] = lx; this.lat[k * 3 + 1] = (terrain.height(x + lx, z + lz) - terrain.height(x - lx, z - lz)) / 2; this.lat[k * 3 + 2] = lz; this.dat[k * 4] = e; this.dat[k * 4 + 1] = depth; this.dat[k * 4 + 2] = this.serial; this.dat[k * 4 + 3] = plough; }
    // the ring is closed, so what follows the newest section is the oldest: a copy of the newest without depth is laid there, and the ribbon ends at the ski instead of running back to where it began
    for (const a of this.attrs) { const n = 2 * a.itemSize; a.array.copyWithin(j * n, i * n, i * n + n); if (a.array === this.dat) this.dat[j * 8 + 1] = this.dat[j * 8 + 5] = 0; if (j) a.addUpdateRange(i * n, 2 * n); else { a.addUpdateRange(i * n, n); a.addUpdateRange(0, n); } a.needsUpdate = true; }
    this.uHead.value = this.serial++; this.head = j; this.count = Math.min(this.count + 1, this.max); this.mesh.geometry.setDrawRange(0, this.count < this.max ? (this.count - 1) * 6 : Infinity);
  }
  /** The stretch ends where it is. */
  end(terrain) { const q = this.prev; if (this.on && this.count > 0 && q.depth > 0) this._put(terrain, q.x, q.z, q.lx, q.lz, q.w, 0, 0); this.on = false; }
  /** Follow a point on the ski. */
  follow(terrain, p, lx, lz, w, depth, plough) {
    const d = Math.hypot(p.x - this.last.x, p.z - this.last.z); if (depth <= 0) return this.end(terrain);
    if (!this.on || d > GAP) { this.end(terrain); this.add(terrain, p.x, p.z, lx, lz, w, 0, 0); this.on = true; this.last.copy(p); return; }
    if (d < 0.4) return; const n = Math.min(12, Math.ceil(d / 0.7)); // long frames at speed still lie on the ground
    for (let i = 1; i <= n; i++) { const t = i / n; this.add(terrain, this.last.x + (p.x - this.last.x) * t, this.last.z + (p.z - this.last.z) * t, lx, lz, w, depth, plough); } this.last.copy(p);
  }
}

/** Two vapour ribbons, from the wing tips or behind a body. `every`: seconds between points; `gap`: metres between two of them that mean a jump; `wide`: half width when new and by the end; `near`: how close to the lens it fades; `soft`: 1 for a firm edge; `thick`: how dense. */
export class Trails {
  constructor(uniforms, { n = 40, every = 0.016, gap = 30, wide = [0.008, 0.043], thick = 0.2, near = [3, 9], soft = 1 } = {}) {
    this.every = every; this.gap = gap * gap;
    this.n = n; const v = n * 4; this.pos = new Float32Array(v * 3); this.tan = new Float32Array(v * 3); this.dat = new Float32Array(v * 2); const g = new THREE.BufferGeometry(), idx = []; this.hist = [0, 1].map(() => Array.from({ length: n }, () => ({ p: new V(), a: 0 }))); this.t = 0;
    this.attrs = [['position', this.pos, 3], ['aTan', this.tan, 3], ['aDat', this.dat, 2]].map(([k, a, s]) => { const b = new THREE.BufferAttribute(a, s).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; });
    for (let r = 0; r < 2; r++) for (let i = 0; i < n - 1; i++) { const a = (r * n + i) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); } g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms,
      vertexShader: `attribute vec3 aTan; attribute vec2 aDat; varying vec2 vD; void main(){ vec3 e = position - cameraPosition, s = cross( aTan, e ); s /= max( length( s ), 1e-4 ); float w = mix( ${wide[1].toFixed(3)}, ${wide[0].toFixed(3)}, aDat.y ); vD = vec2( aDat.x, aDat.y * smoothstep( ${near[0].toFixed(1)}, ${near[1].toFixed(1)}, length( e ) ) ); gl_Position = projectionMatrix * viewMatrix * vec4( position + s * w * aDat.x, 1.0 ); }`,
      fragmentShader: `uniform vec3 uSun, uAmb; varying vec2 vD; void main(){ float a = pow( max( 1.0 - vD.x * vD.x, 0.0 ), ${soft.toFixed(1)} ) * vD.y * ${thick.toFixed(2)}; gl_FragColor = vec4( uAmb + uSun * 0.7, clamp( a, 0.0, 1.0 ) ); }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 5; this.mesh.visible = false;
  }
  update(dt, tips, strength) {
    const { n } = this; let any = strength > 0.02; this.t += dt; const shift = this.t > this.every; if (shift) this.t = 0;
    for (let r = 0; r < 2; r++) { const h = this.hist[r]; if (shift) { const last = h.pop(); h.unshift(last); } h[0].p.copy(tips[r]); h[0].a = strength;
      for (let i = 0; i < n; i++) { const c = h[i], f = c.a * (1 - i / (n - 1)); if (i && h[i].p.distanceToSquared(h[i - 1].p) > this.gap) c.a = 0; if (f > 0.02) any = true; const q = h[Math.min(n - 1, i + 1)].p, o = h[Math.max(0, i - 1)].p; for (let s = 0; s < 2; s++) { const k = (r * n + i) * 2 + s; c.p.toArray(this.pos, k * 3); this.tan[k * 3] = o.x - q.x; this.tan[k * 3 + 1] = o.y - q.y; this.tan[k * 3 + 2] = o.z - q.z; this.dat[k * 2] = s ? 1 : -1; this.dat[k * 2 + 1] = f; } } }
    this.mesh.visible = any; if (any) for (const a of this.attrs) a.needsUpdate = true;
  }
}

/**
 * Wind ripples and crumbs close to the eye, a hand to a pace long: what rushes by underneath. A sheet on the survey points around the rider that, like the tracks, multiplies the
 * snow it lies on, so it has that snow's own light. The ground's own shading (terrain.js) carries the shapes from six metres up.
 */
const CELLS = 34;
class Grain {
  constructor(light, terrain) {
    const n = (this.n = CELLS + 1), g = new THREE.BufferGeometry(), idx = []; this.terrain = terrain; this.i = this.j = NaN; this.pos = new Float32Array(n * n * 3); this.on = new Float32Array(n * n); this.up = new Float32Array(n * n * 3);
    for (let j = 0; j < CELLS; j++) for (let i = 0; i < CELLS; i++) { const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); } g.setIndex(idx);
    this.attrs = [['position', this.pos, 3], ['aOn', this.on, 1], ['aUp', this.up, 3]].map(([k, a, w]) => { const b = new THREE.BufferAttribute(a, w).setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, b); return b; });
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4, blending: THREE.CustomBlending, blendSrc: THREE.DstColorFactor, blendDst: THREE.ZeroFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
      uniforms: { ...light, tSnowD: { value: terrain.detail.snow }, uAt: { value: new V() }, uK: { value: 0 } },
      vertexShader: 'attribute float aOn; attribute vec3 aUp; varying float vOn; varying vec3 vW, vUp; void main(){ vOn = aOn; vUp = aUp; vW = position; vec3 e = cameraPosition - position; float d = max( length( e ), 0.1 ); gl_Position = projectionMatrix * viewMatrix * vec4( position + e / d * min( 0.05 + 0.012 * d, d * 0.3 ), 1.0 ); }',
      fragmentShader: /* glsl */ `
        uniform vec3 uSun, uAmb, uLightDir, uAt; uniform float uK; uniform sampler2D uNoise, tSnowD; varying float vOn; varying vec3 vW, vUp; ${LIGHT_GLSL}
        void main() {
          float d = distance( vW, cameraPosition ), on = vOn * uK * ( 1.0 - smoothstep( 16.0, 32.0, d ) ) * smoothstep( 0.35, 1.1, distance( vW.xz, uAt.xz ) ); if ( on < 0.01 ) discard;
          vec2 w = mat2( 0.86, -0.51, 0.51, 0.86 ) * vW.xz; vec4 a = texture2D( tSnowD, w / 3.1 ), b = texture2D( tSnowD, w.yx / 1.27 + 0.3 ); float patchy = 0.55 + 0.9 * texture2D( uNoise, vW.xz * 0.0017 ).r;
          vec2 sg = ( ( a.rg * 2.0 - 1.0 ) * 0.92 + ( b.gr * 2.0 - 1.0 ) * 0.55 ) * patchy * on; sg = vec2( 0.86 * sg.x + 0.51 * sg.y, -0.51 * sg.x + 0.86 * sg.y );
          vec3 N0 = vUp / max( length( vUp ), 1e-4 ); sg *= smoothstep( 0.66, 0.82, N0.y ); /* laid from above, it would run down a steep face in stripes */ vec3 N = N0 - vec3( sg.x, 0.0, sg.y ); N /= max( length( N ), 1e-4 );
          vec2 lit = terrainLight( vW ), sun = uLightDir.xz / max( length( uLightDir.xz ), 1e-3 ); vec3 key = uSun * lit.x, amb = uAmb * lit.y; float open = 1.0 - 0.7 * dot( sg, sun ) + 0.4 * ( a.b + b.b - 1.0 ) * on * smoothstep( 0.66, 0.82, N0.y ); // where no sun reaches, the brighter half of the sky still models it
          vec3 ratio = ( amb * open + key * ( 0.06 + max( dot( N, uLightDir ), 0.0 ) ) ) / max( amb + key * ( 0.06 + max( dot( N0, uLightDir ), 0.0 ) ), vec3( 1e-3 ) ); // the 0.06 keeps a low sun from cutting them into stripes
          gl_FragColor = vec4( clamp( ratio, vec3( 0.55, 0.62, 0.71 ), vec3( 1.4 ) ), 1.0 );
        }` }));
    this.mesh.frustumCulled = false; this.mesh.renderOrder = 0.5;
  }
  update(at, off, speed, dt) { // soft snow for who stands, and all of it at 60 km/h
    const k = this.mesh.material.uniforms.uK; k.value += (0.12 + 0.88 * clamp((speed - 4) / 12, 0, 1) - k.value) * (1 - Math.exp(-3 * dt));
    const T = this.terrain, n = this.n, c = T.cell, i0 = Math.round(at.x / c - 0.5) - CELLS / 2, j0 = Math.round(at.z / c - 0.5) - CELLS / 2; this.mesh.material.uniforms.uAt.value.copy(at);
    this.mesh.visible = !off && T.snowAt(at.x, at.z, at.y) > 0 && at.y - T.height(at.x, at.z) < 12; if (!this.mesh.visible || (i0 === this.i && j0 === this.j)) return; this.i = i0; this.j = j0;
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const x = (i0 + i + 0.5) * c, z = (j0 + j + 0.5) * c, y = T.height(x, z); this.pos[k * 3] = x; this.pos[k * 3 + 1] = y; this.pos[k * 3 + 2] = z; this.on[k] = T.snowAt(x, z, y) * (1 - 0.25 * T.groomed(x, z)); }
    for (let j = 0, k = 0; j < n; j++) for (let i = 0; i < n; i++, k++) { const l = i ? 1 : 0, r = i < n - 1 ? 1 : 0, u = j ? n : 0, d = j < n - 1 ? n : 0, y = (o) => this.pos[(k + o) * 3 + 1], sx = (y(r) - y(-l)) / ((r + l) * c), sz = (y(d) - y(-u)) / ((d + u) / n * c), f = 1 / Math.hypot(sx, 1, sz); this.up[k * 3] = -sx * f; this.up[k * 3 + 1] = f; this.up[k * 3 + 2] = -sz * f; }
    for (const a of this.attrs) a.needsUpdate = true;
  }
}

export class Fx {
  constructor(scene, world) {
    this.scene = scene; this.world = world; link.world = world; this.time = 0; this.carry = [0, 0, 0]; this.air = 0; this.burst = null; this.fallen = 0; this.pos = new V(); this.vel = new V(); this.fresh = true; this.smear = 0; this.tips = [new V(), new V()]; this.from = [new V(), new V()];
    const light = (this.light = { uSun: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() }, uLightDir: shared.uLightDir, uLightmap: shared.uLightmap, uNoise: shared.uNoise, uWorldSize: shared.uWorldSize });
    this.tracks = [new Track(light), new Track(light)]; for (const t of this.tracks) scene.add(t.mesh); this.trails = new Trails(light); scene.add(this.trails.mesh);

    // contact shadow: the darkness right under the rider that a shadow map is too coarse for
    this.blob = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.ShaderMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8, uniforms: { uA: { value: 0 }, uAmb: light.uAmb },
      vertexShader: 'varying vec2 vP; void main(){ vP = uv * 2.0 - 1.0; vec4 p = modelViewMatrix * vec4( position, 1.0 ); p.xyz *= 1.0 - min( 0.12 / max( length( p.xyz ), 0.4 ), 0.3 ); gl_Position = projectionMatrix * p; }', fragmentShader: 'uniform float uA; uniform vec3 uAmb; varying vec2 vP; void main(){ float r = clamp( 1.0 - dot( vP, vP ), 0.0, 1.0 ); gl_FragColor = vec4( uAmb * 0.06, r * r * uA ); }' }));
    this.blob.renderOrder = 2; scene.add(this.blob);

    if (world.terrain.detail) { this.grain = new Grain(light, world.terrain); scene.add(this.grain.mesh); }
    // streaks: drifting specks fixed in the air around the camera, drawn out along the rider's velocity. Thin ribbons, because a line is one pixel wide however fine the display
    const N = 110, p = new Float32Array(N * 12), e = new Float32Array(N * 12), ix = []; for (let i = 0; i < N; i++) { const q = [Math.random(), Math.random(), Math.random()], l = 0.5 + Math.random(); p.set([...q, ...q, ...q, ...q], i * 12); e.set([0, -1, l, 0, 1, l, 1, -1, l, 1, 1, l], i * 12); ix.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 1, i * 4 + 3, i * 4 + 2); }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(p, 3)); g.setAttribute('aEnd', new THREE.BufferAttribute(e, 3)); g.setIndex(ix); this.uStreak = { uVel: { value: new V() }, uA: { value: 0 }, uAmb: light.uAmb };
    this.streaks = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: this.uStreak,
      vertexShader: 'attribute vec3 aEnd; uniform vec3 uVel; varying vec3 vA; const float B = 22.0; void main(){ vec3 q = ( fract( position - cameraPosition / B ) - 0.5 ) * B; float d = length( q ); vec3 s = cross( uVel, q ); s /= max( length( s ), 1e-3 ); q += s * aEnd.y * ( 0.002 + 0.0013 * d ) - uVel * 0.03 * aEnd.z * aEnd.x; vA = vec3( smoothstep( 1.6, 4.0, d ) * ( 1.0 - smoothstep( 7.0, 11.0, d ) ), aEnd.xy ); gl_Position = projectionMatrix * viewMatrix * vec4( cameraPosition + q, 1.0 ); }',
      fragmentShader: 'uniform vec3 uAmb; uniform float uA; varying vec3 vA; void main(){ gl_FragColor = vec4( uAmb * 1.15, clamp( vA.x * uA * ( 1.0 - vA.y ) * ( 1.0 - vA.z * vA.z ), 0.0, 1.0 ) ); }' }));
    this.streaks.frustumCulled = false; this.streaks.renderOrder = 6; this.streaks.visible = false; scene.add(this.streaks);
    const on = (k, fn) => world.events?.on(k, fn); this.off = [on('land', (l) => this._queue(clamp((l.impact ?? 4) / 8, 0.3, 1.6))), on('jump', () => this._queue(0.22)), on('net', (n) => this._queue(clamp(0.5 + n.power * 0.09, 0.5, 1.7))), on('crash', () => { this._queue(0.9); this.fallen = 1.1; }), on('bounce', (b) => this._queue(0.35 + b.power * 0.5)), on('spawn', () => { this.fresh = true; }), on('rewind', () => { this.fresh = true; })].filter(Boolean);
  }
  _queue(power) { this.burst = Math.max(this.burst || 0, power); }
  _snow(x, z, y) { return this.world.onRoof ? 0 : this.world.terrain.snowAt(x, z, y); }

  update(dt, player, world, sky, camera) {
    const vis = player.vis || {}, T = world.terrain, P = world.particles, rider = link.rider; this.time += dt; if (!rider) return;
    snowLight(sky, this.light.uSun.value, this.light.uAmb.value);
    { // down under the canopy (vis.down: seconds since): it falls over backwards in a second and lies on the grass behind, crumpled, until the rider walks off and it is gathered up
      const c = vis.down >= 0 && rider.gear?.chute, furl = vis.furl || 0; if (c && furl < 0.98) { const q = clamp(vis.down / 1.1, 0, 1), fall = q * q, lie = clamp((vis.down - 0.8) / 0.7, 0, 1), y = player.yaw, back = 5.0 * (1 - 0.25 * fall), rise = T.height(player.pos.x - Math.sin(y) * back, player.pos.z - Math.cos(y) * back) - player.pos.y + 0.5;
        c.visible = true; c.rotation.set(-(Math.PI / 2 - Math.asin(clamp(rise / back, -0.5, 0.5))) * (fall + 0.05 * Math.sin(q * Math.PI) * (1 - lie)), 0, 0.12 * fall); c.scale.set(1 - 0.22 * fall + 0.03 * Math.sin(this.time * 19) * (1 - lie), 1 - 0.25 * fall, 1 - 0.72 * lie * lie - 0.1 * fall).multiplyScalar(1 - furl); rider.gear.canopy?.scale.setScalar(1 + 0.03 * Math.sin(this.time * 23) * (1 - lie)); } }
    // motion comes from the drawn position, so nothing sprays while the game is paused
    _v.subVectors(player.pos, this.pos); this.pos.copy(player.pos); if (this.fresh || _v.length() > Math.max(12, dt * (vis.gear === 'hero' ? 1700 : 500))) { _v.set(0, 0, 0); this.fresh = false; this.cut = true; } else this.cut = false;
    const moved = _v.length(); this.vel.copy(_v).multiplyScalar(1 / Math.max(dt, 1e-3)); const speed = this.vel.length(), moving = moved > 1e-4;
    const slide = (vis.pose === 'ski' || vis.pose === 'board') && !vis.crash, ground = T.height(player.pos.x, player.pos.z), agl = player.pos.y - ground, touching = slide && (player.onGround ? agl < 0.6 : agl < 0.18) && !world.onRoof && rider.source === 'pose' && rider.blend < 0.15, snow = this._snow(player.pos.x, player.pos.z, player.pos.y);
    this._slide(dt, vis, T, P, rider, slide, touching && snow > 0.25, speed, moving, snow);
    if (this.burst && moving) { if (snow > 0.25 && agl < 4) this._puff(P, player.pos, ground, this.burst); this.burst = 0; }
    if (this.fallen > 0 && moving) { this.fallen -= dt; if (snow > 0.25) { this.carry[2] += clamp(speed * 6, 0, 65) * dt; const h = rider.worldHip; while (this.carry[2] > 1) { this.carry[2]--; const x = rider.root.position.x + h.x + rnd() * 0.9, z = rider.root.position.z + h.z + rnd() * 0.9, y = T.height(x, z); P.spawn(x, y + 0.1, z, this.vel.x * 0.35 + rnd() * 3, 0.8 + Math.random() * 2.4, this.vel.z * 0.35 + rnd() * 3, 0.25 + Math.random() * 0.4, 0.8 + Math.random() * 0.6, 0.4); P.spawn(x, y + 0.1, z, this.vel.x * 0.5 + rnd() * 5, 1 + Math.random() * 4, this.vel.z * 0.5 + rnd() * 5, 0.022, 0.9, 1, true); } } }

    // contact shadow
    const h = Math.max(0, agl), fade = Math.exp(-h * 0.55) * (vis.gear === 'chute' ? 0.4 : 1), b = this.blob; b.visible = fade > 0.03 && !world.onRoof && !vis.crash;
    if (b.visible) { T.normal(player.pos.x, player.pos.z, _n); b.position.set(player.pos.x, ground, player.pos.z).addScaledVector(_n, 0.03); b.quaternion.setFromUnitVectors(UP, _n).multiply(_q.setFromAxisAngle(UP, player.yaw)); const w = slide ? (vis.pose === 'ski' ? [0.95, 1.7] : [0.9, 1.7]) : [0.85, 0.85], k = 1 + h * 0.35; b.scale.set(w[0] * k, 1, w[1] * k); b.material.uniforms.uA.value = 0.42 * fade; }

    // wing tips
    const wing = vis.pose === 'wing', jet = vis.pose === 'superman'; let tip = 0;
    if (wing || jet) { if (wing) { rider.bones.LeftHand.getWorldPosition(this.tips[0]); rider.bones.RightHand.getWorldPosition(this.tips[1]); } else { rider.gear.jetL.localToWorld(this.tips[0].set(0.86, -0.5, 0)); rider.gear.jetR.localToWorld(this.tips[1].set(-0.86, -0.5, 0)); } tip = moving ? clamp((speed - 30) / 40, 0, 1) * (0.35 + 0.65 * Math.min(1, Math.abs(vis.edge ?? player.roll ?? player.bank ?? 0) * 1.4 + (vis.boost || 0))) : 0; }
    if (moving || !this.trails.mesh.visible) this.trails.update(dt, this.tips, this.cut ? 0 : tip);

    const rush = clamp((speed - 13) / 38, 0, 1) * (vis.crash ? 0 : 1), close = Math.max(vis.boost || 0, vis.prox || 0); this.uStreak.uA.value = moving ? 0.1 + 0.4 * rush + 0.4 * close * rush : 0; this.streaks.visible = rush > 0.01 && moving; this.uStreak.uVel.value.copy(this.vel).clampLength(0, vis.gear === 'hero' ? 150 : 90);
    this.grain?.update(player.pos, world.onRoof || vis.gear === 'hero', speed, dt);
    // at speed the edges of the picture stream a little; the way ahead and the rider stay sharp (post.js)
    if (moving && !this.cut && world === this.world && (slide || wing) && !world.riding) {
      const stir = Math.min(1, (world.weather?.game?.settings.get('shake') ?? 50) / 50) * (still?.matches ? 0 : 1), h = Math.tan(camera.fov * 0.00872665), d = _a.copy(this.vel).applyQuaternion(_q.copy(camera.quaternion).invert()), z = Math.max(-d.z, 0.3 * speed), to = speed > 1 ? (slide ? clamp((speed - 14) / 26, 0, 1) * 0.010 : clamp((speed - 34) / 36, 0, 1) * (0.008 + 0.018 * close)) : 0;
      this.smear += ((to + 0.008 * (vis.boost || 0)) * stir - this.smear) * (1 - Math.exp(-5 * dt)); if (this.smear > 0.0005) { shared.uRush.value.set(clamp(0.5 + d.x / z / (2 * h * camera.aspect), 0, 1), clamp(0.5 + d.y / z / (2 * h), 0, 1), this.smear, camera.aspect); shared.uRushFar.value = 900; }
    } else if (this.cut) this.smear = 0;
  }

  /** Tracks and spray for skis and board. */
  _slide(dt, vis, T, P, rider, slide, touching, speed, moving, snow) {
    const board = vis.pose === 'board', s = rider.s, edge = Math.abs(s.edge), slip = clamp(vis.slip ?? 0, 0, 1), sharp = Math.max(slip, s.brake), load = clamp(vis.load ?? 1, 0.3, 1.5);
    for (let i = 0; i < 2; i++) {
      const tr = this.tracks[i], sole = rider.sole[i ? 'Right' : 'Left']; if (!slide || (board && i)) { tr.end(T); this.from[i].copy(sole.getWorldPosition(_a)); continue; }
      if (board) _a.setFromMatrixPosition(rider.gear.board.matrixWorld); else sole.getWorldPosition(_a);
      const m = (board ? rider.gear.board : sole).matrixWorld.elements, ax = board ? 0 : 8; _b.set(m[ax], 0, m[ax + 2]); if (_b.lengthSq() < 1e-6) _b.set(0, 0, 1); _b.normalize(); // along the ski
      const travel = Math.hypot(this.vel.x, this.vel.z), cross = travel > 1 ? Math.abs(this.vel.x * _b.z - this.vel.z * _b.x) / travel : 0; // how far across its own line the ski is sliding
      const skid = cross > 0.1 ? cross - 0.1 : 0, wide = (board ? 0.19 : 0.075) * (1 - 0.35 * Math.min(1, edge * 1.5)) + skid * (board ? 0.5 : 0.55), tail = board ? 0.55 : 0.6; if (this.cut) tr.end(T);
      if (moving) { const dx = travel > 1 ? this.vel.x / travel : _b.x, dz = travel > 1 ? this.vel.z / travel : _b.z; _s.copy(_a).addScaledVector(_b, -tail * (1 - cross)); tr.follow(T, _s, dz, -dx, wide * 1.35, touching ? clamp(0.55 + 0.45 * edge * 1.6, 0, 1) * snow : 0, clamp(skid + edge * 0.5, 0, 0.8)); }

      // spray: a sheet thrown to the outside of the turn, thicker as the edge loads up and tears sideways
      const from = this.from[i]; if (touching && moving && !this.cut && speed > 3) {
        const side = s.edge !== 0 ? Math.sign(s.edge) : 1, work = clamp(edge * (0.7 + 0.9 * load) + sharp * 1.1, 0, 1.6) * clamp((speed - 3) / 13, 0, 1.25), wisp = clamp((speed - 9) / 25, 0, 1) * 0.42, outside = board ? 1 : side > 0 === (i === 0) ? 1 : 0.35, amount = work * outside + wisp;
        _n.copy(rider.normal); _s.set(-this.vel.z, 0, this.vel.x); if (_s.lengthSq() > 1e-4) _s.normalize(); _s.multiplyScalar(vis.switch ? side : -side); if (s.brake > 0.4 || slip > 0.5) _s.multiplyScalar(0.5).addScaledVector(this.vel, 0.5 / Math.max(speed, 1)); // skidding ploughs the snow ahead of the edge
        this.carry[i] += amount * dt * (board ? 560 : 400); const out = 1.4 + speed * (0.1 + 0.13 * work), up = 0.8 + work * (1.5 + speed * 0.085);
        while (this.carry[i] > 1) { this.carry[i]--; const t = Math.random(), along = (Math.random() - 0.62) * (board ? 1.0 : 1.3), x = from.x + (_a.x - from.x) * t + _b.x * along + _s.x * 0.07, z = from.z + (_a.z - from.z) * t + _b.z * along + _s.z * 0.07, y = T.height(x, z) + 0.03, e = 0.55 + Math.random() * 0.9, f = 0.52 + Math.random() * 0.36; // it keeps most of the speed it was thrown with, so it hangs beside him instead of vanishing past the lens
          const vx = this.vel.x * f + _s.x * out * e + _n.x * up * 0.4 + rnd() * 0.8, vz = this.vel.z * f + _s.z * out * e + _n.z * up * 0.4 + rnd() * 0.8, vy = this.vel.y * f + up * e; P.spawn(x, y, z, vx, vy, vz, (0.14 + 0.3 * Math.random()) * (0.65 + 0.85 * work), 0.45 + Math.random() * 0.7, 0.42 + 0.4 * Math.min(1, work));
          if (Math.random() < 0.75) P.spawn(x, y, z, vx * 1.25 + rnd(), vy * 1.35 + Math.random(), vz * 1.25 + rnd(), 0.013 + Math.random() * 0.016, 0.45 + Math.random() * 0.5, 1, true); }
      } else this.carry[i] = 0;
      from.copy(_a);
    }
  }

  /** A ring of powder thrown out by an impact. */
  _puff(P, p, ground, power) {
    const n = Math.round(26 + 44 * power); for (let i = 0; i < n; i++) { const a = Math.random() * 6.2832, r = (1.2 + Math.random() * 3.4) * (0.5 + power * 0.8), c = Math.cos(a), s = Math.sin(a), o = 0.2 + Math.random() * 0.4;
      P.spawn(p.x + c * o, ground + 0.05, p.z + s * o, this.vel.x * 0.3 + c * r, 0.5 + Math.random() * 2.2 * power, this.vel.z * 0.3 + s * r, 0.22 + Math.random() * 0.45 * power, 0.7 + Math.random() * 0.9, 0.5); if (i % 2) P.spawn(p.x + c * o, ground + 0.05, p.z + s * o, this.vel.x * 0.4 + c * r * 1.5, 1.5 + Math.random() * 4 * power, this.vel.z * 0.4 + s * r * 1.5, 0.02, 0.8, 1, true); }
  }
  dispose() { for (const f of this.off) f(); for (const o of [this.blob, this.streaks, this.grain?.mesh, this.trails.mesh, ...this.tracks.map((t) => t.mesh)].filter(Boolean)) { this.scene.remove(o); o.geometry.dispose(); o.material.dispose(); } }
}
