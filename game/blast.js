// What Supersonic does to the air and the ground: vapour cone and rings, the wave that runs over the snow, cracked craters that fade, and stones that lift and scatter.
// Everything is pooled, made at load and drawn only while something is happening.
import * as THREE from 'three';
import { patchLit, LIGHT_GLSL } from './lighting.js';

const V = THREE.Vector3, clamp = THREE.MathUtils.clamp, UP = new V(0, 1, 0), Z = new V(0, 0, 1);
const _a = new V(), _b = new V(), _u = new V(), _v = new V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4(), _c = new THREE.Color();
const RINGS = 3, WAVES = 2, SEG = 72, CRATERS = 4, GRID = 26, STONES = 40, LASTS = 26; // LASTS: seconds a crater stays
const ARCH = [[-1, 0], [-0.5, 0.75], [-0.1, 1], [0.15, 0]]; // cross-section of the ground wave: behind the front, height
/** Any direction to a pair at right angles to it. */
const across = (n) => { _u.crossVectors(Math.abs(n.y) < 0.9 ? UP : Z, n).normalize(); _v.crossVectors(n, _u); };

/**
 * Broken ground, drawn once at load: long plates laid in rings round the middle, with cracks between them that thin out and stop towards the edge.
 * R: crack, G: rubble, B and A: how each plate is tipped.
 */
function crackSheet(size = 384) {
  const d = new Uint8Array(size * size * 4), half = size / 2, TAU = 6.2831853, R = [0.05, 0.2, 0.42, 0.72, 1.1], N = [5, 11, 17, 21, 25], from = [0, 5, 16, 33, 54], X = new Float32Array(79), Y = new Float32Array(79), luck = new Float32Array(79); let s = 4711; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647;
  for (let j = 0, k = 0; j < 5; j++) for (let i = 0; i < N[j]; i++, k++) { const a = (i + rnd()) / N[j] * TAU, q = R[j] * (0.72 + rnd() * 0.56); X[k] = Math.cos(a) * q; Y[k] = Math.sin(a) * q; luck[k] = rnd(); }
  for (let v = 0; v < size; v++) for (let u = 0; u < size; u++) {
    let x = (u + 0.5) / half - 1, y = (v + 0.5) / half - 1; const r = Math.sqrt(x * x + y * y), k = (v * size + u) * 4; if (r > 1) continue; x += 0.012 * Math.sin(y * 31 + 2 * Math.sin(x * 17)); y += 0.012 * Math.sin(x * 37 + 2 * Math.sin(y * 13));
    const at = Math.atan2(y, x) / TAU + 1, ring = r < 0.125 ? 0 : r < 0.31 ? 1 : r < 0.57 ? 2 : 3; let a = 0, b = 0, c = 0, da = 9, db = 9, dc = 9; // the three nearest plates
    for (let j = Math.max(0, ring - 1); j <= ring + 1; j++) { const n = N[j], o = Math.floor(at * n); for (let i = -1; i <= 1; i++) { const q = from[j] + (o + i) % n, ex = x - X[q], ey = y - Y[q], e = ex * ex + ey * ey; if (e < da) { c = b; dc = db; b = a; db = da; a = q; da = e; } else if (e < db) { c = b; dc = db; b = q; db = e; } else if (e < dc) { c = q; dc = e; } } }
    let crack = 0; for (let i = 0; i < 2; i++) { const q = i ? c : b, e = i ? dc : db, l = Math.sqrt((X[q] - X[a]) ** 2 + (Y[q] - Y[a]) ** 2) || 1, open = (luck[a] * 7 + luck[q] * 7) % 1; if (open > (r - 0.25) * 1.25) crack = Math.max(crack, clamp(3.4 * (1 - r) ** 1.3 * (0.15 + open * open) - (e - da) / (2 * l) * half + 0.5, 0, 1)); } // every edge has its own luck: far out only a few of them open
    d[k] = crack * 255; d[k + 2] = luck[a] * 255; d[k + 3] = (luck[a] * 13 % 1) * 255;
  }
  for (let i = 0; i < 380; i++) { // angular lumps: a disc cut by three lines
    const a = rnd() * TAU, r = half * (0.08 + 0.52 * rnd() ** 1.3), x = half + Math.cos(a) * r, y = half + Math.sin(a) * r, w = 1.4 + 4.5 * rnd() ** 3, cuts = [0, 1, 2].map(() => { const c = rnd() * TAU; return [Math.cos(c), Math.sin(c), w * (0.35 + rnd() * 0.5)]; }), tone = 150 + rnd() * 105;
    for (let j = Math.floor(y - w); j <= y + w; j++) for (let k = Math.floor(x - w); k <= x + w; k++) { const u = k - x, v = j - y, f = Math.min(w - Math.hypot(u, v), ...cuts.map((c) => c[2] - u * c[0] - v * c[1])), o = (j * size + k) * 4 + 1; if (f > 0) d[o] = Math.max(d[o], tone * Math.min(1, f + 0.3)); }
  }
  const t = new THREE.DataTexture(d, size, size); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

const AIR = { transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor };

export class Blast {
  /** `light`: the uniforms effects are lit with (see fx.js). */
  constructor(scene, terrain, light) {
    this.scene = scene; this.terrain = terrain; this.time = 0;

    // the cone of cloud that stands round a body at the speed of sound: a bell, thickest at its lip
    { const g = new THREE.BufferGeometry(), pos = [], idx = [], n = 48, rows = 12; for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) { const t = j / rows, a = i / n * Math.PI * 2, r = 0.42 + 2.9 * t ** 1.55 + 0.35 * Math.max(0, t - 0.8); pos.push(Math.cos(a) * r, Math.sin(a) * r, 0.75 - 3.1 * t + 0.6 * t * t); if (i < n && j < rows) { const k = j * (n + 1) + i; idx.push(k, k + 1, k + n + 1, k + 1, k + n + 2, k + n + 1); } }
      const uv = []; for (let j = 0; j <= rows; j++) for (let i = 0; i <= n; i++) uv.push(i / n, j / rows); g.setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2)); g.computeVertexNormals();
      this.uCone = { uA: { value: 0 }, uT: { value: 0 } }; this.cone = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...AIR, uniforms: { ...light, ...this.uCone },
        vertexShader: `varying vec2 vC; varying vec3 vN, vE; varying vec2 vL; ${LIGHT_GLSL} void main(){ vC = uv; vec4 w = modelMatrix * vec4( position, 1.0 ); vN = mat3( modelMatrix ) * normal; vE = w.xyz - cameraPosition; vL = terrainLight( w.xyz ); gl_Position = projectionMatrix * viewMatrix * w; }`,
        fragmentShader: `uniform vec3 uSun, uAmb; uniform sampler2D uNoise; uniform float uA, uT; varying vec2 vC; varying vec3 vN, vE; varying vec2 vL;
          void main(){ float n = texture2D( uNoise, vec2( vC.x * 0.25, vC.y * 0.06 - uT * 0.9 ) ).r, m = texture2D( uNoise, vec2( vC.x * 0.0625, vC.y * 0.02 - uT * 0.4 ) ).g, far = length( vE );
            float rim = 1.0 - abs( dot( vN, vE ) ) / max( length( vN ) * far, 1e-4 ), a = uA * smoothstep( 0.02, 0.35, vC.y ) * ( 1.0 - smoothstep( 0.5 + 0.35 * m, 1.0, vC.y ) ) * ( 0.25 + 0.75 * vC.y * vC.y ) * ( 0.35 + 0.9 * rim * rim ) * ( 0.15 + 1.5 * n * m + 0.7 * m * m ) * smoothstep( 0.6, 2.2, far );
            a = clamp( a, 0.0, 0.9 ); gl_FragColor = vec4( ( uAmb * vL.y * 0.95 + uSun * vL.x * ( 0.55 + 0.5 * m ) ) * a, a ); }` })); this.cone.renderOrder = 5; }

    // rings in the air: where the sound barrier broke, at take-off, off a wall
    { const g = new THREE.BufferGeometry(), pos = [], idx = []; for (let r = 0; r < RINGS; r++) for (let i = 0; i <= SEG; i++) for (let j = 0; j < 3; j++) { pos.push(i / SEG, j - 1, r); if (i < SEG && j < 2) { const k = (r * (SEG + 1) + i) * 3 + j; idx.push(k, k + 1, k + 3, k + 1, k + 4, k + 3); } }
      g.setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); const vecs = (T) => Array.from({ length: RINGS }, () => new T());
      this.uRing = { uPos: { value: vecs(V) }, uX: { value: vecs(V) }, uY: { value: vecs(V) }, uZ: { value: vecs(V) }, uS: { value: vecs(THREE.Vector4) } }; this.rings = Array.from({ length: RINGS }, () => ({ t: 1, life: 1, r: 1, a: 0 })); // uS: radius, width, density, seed
      this.ring = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...AIR, uniforms: { ...light, ...this.uRing },
        vertexShader: `uniform vec3 uPos[ ${RINGS} ], uX[ ${RINGS} ], uY[ ${RINGS} ], uZ[ ${RINGS} ]; uniform vec4 uS[ ${RINGS} ]; varying vec4 vR; varying vec2 vL; varying float vF; ${LIGHT_GLSL}
          void main(){ int i = int( position.z + 0.5 ); vec4 s = uS[ i ]; float a = position.x * 6.2831853, h = position.y, r = s.x + h * s.y; vec3 p = uPos[ i ] + ( uX[ i ] * cos( a ) + uY[ i ] * sin( a ) ) * r + uZ[ i ] * ( 1.0 - abs( h ) ) * s.y * 0.9; vR = vec4( position.x, h, s.z, s.w ); vL = terrainLight( p ); vF = length( p - cameraPosition ); gl_Position = s.z > 0.0 ? projectionMatrix * viewMatrix * vec4( p, 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
        fragmentShader: `uniform vec3 uSun, uAmb; uniform sampler2D uNoise; varying vec4 vR; varying vec2 vL; varying float vF; void main(){ float n = texture2D( uNoise, vec2( vR.x * 0.375 + vR.w, vR.y * 0.02 + vR.w ) ).r, m = texture2D( uNoise, vec2( vR.x * 0.0625, vR.w ) ).g, e = 1.0 - abs( vR.y + ( n - 0.5 ) * 0.5 ); e = clamp( e, 0.0, 1.0 );
          float a = clamp( vR.z * e * e * ( 0.35 + 0.8 * n + 0.4 * m ) * smoothstep( 1.0, 6.0, vF ), 0.0, 0.85 ); gl_FragColor = vec4( ( uAmb * vL.y + uSun * vL.x * 0.75 ) * a, a ); }` })); this.ring.renderOrder = 5; }

    // the wave on the ground: a low rolling wall of powder that follows every dip it passes
    { const n = WAVES * (SEG + 1) * 4, g = new THREE.BufferGeometry(), dat = new Float32Array(n * 2), idx = []; this.wavePos = new Float32Array(n * 3); this.waveDen = new Float32Array(n * 2);
      for (let w = 0; w < WAVES; w++) for (let i = 0; i <= SEG; i++) for (let j = 0; j < 4; j++) { const k = (w * (SEG + 1) + i) * 4 + j; dat[k * 2] = i / SEG; dat[k * 2 + 1] = j / 3; if (i < SEG && j < 3) idx.push(k, k + 1, k + 4, k + 1, k + 5, k + 4); }
      g.setIndex(idx); g.setAttribute('position', (this.aWave = new THREE.BufferAttribute(this.wavePos, 3).setUsage(THREE.DynamicDrawUsage))); g.setAttribute('aDen', (this.aDen = new THREE.BufferAttribute(this.waveDen, 2).setUsage(THREE.DynamicDrawUsage))); g.setAttribute('uv', new THREE.BufferAttribute(dat, 2));
      this.waves = Array.from({ length: WAVES }, () => ({ t: 1e3, power: 0, x: 0, z: 0 })); this.wave = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...AIR, uniforms: { ...light },
        vertexShader: `attribute vec2 aDen; varying vec2 vU, vL; varying vec3 vD; ${LIGHT_GLSL} void main(){ vU = uv; vL = terrainLight( position ); vD = vec3( aDen, length( position - cameraPosition ) ); vec3 e = cameraPosition - position; gl_Position = projectionMatrix * viewMatrix * vec4( position + e * min( 0.02, 0.4 / max( vD.z, 1.0 ) ), 1.0 ); }`,
        fragmentShader: `uniform vec3 uSun, uAmb; uniform sampler2D uNoise; varying vec2 vU, vL; varying vec3 vD; void main(){ float n = texture2D( uNoise, vec2( vU.x * 0.5, vU.y * 0.03 ) ).r, m = texture2D( uNoise, vec2( vU.x * 0.125, vU.y * 0.012 + 0.3 ) ).g, h = vU.y;
          float body = smoothstep( 0.0, 0.3, h ) * ( 1.0 - smoothstep( 0.45, 1.0, h + ( n - 0.5 ) * 0.35 ) ), a = clamp( vD.x * body * ( 0.3 + 0.7 * n + 0.5 * m ) * smoothstep( 1.5, 7.0, vD.z ), 0.0, 0.9 ); vec3 tint = mix( vec3( 0.42, 0.37, 0.315 ), vec3( 1.0 ), vD.y );
          gl_FragColor = vec4( ( uAmb * vL.y * ( 0.7 + 0.3 * h ) + uSun * vL.x * ( 0.45 + 0.6 * m ) ) * tint * a, a ); }` })); this.wave.renderOrder = 5; }

    // craters: patches laid over the ground, with the bowl, the cracks and the thrown rim done by light
    { const n = CRATERS * GRID * GRID, g = new THREE.BufferGeometry(), uv = new Float32Array(n * 3), idx = []; this.cPos = new Float32Array(n * 3); this.cNrm = new Float32Array(n * 3); this.cSnow = new Float32Array(n); this.cNext = 0;
      for (let c = 0; c < CRATERS; c++) for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) { const k = (c * GRID + j) * GRID + i; uv.set([i / (GRID - 1) * 2 - 1, j / (GRID - 1) * 2 - 1, c], k * 3); if (i < GRID - 1 && j < GRID - 1) idx.push(k, k + 1, k + GRID, k + 1, k + GRID + 1, k + GRID); }
      g.setIndex(idx); g.setAttribute('position', (this.aCrater = new THREE.BufferAttribute(this.cPos, 3))); g.setAttribute('normal', (this.aNormal = new THREE.BufferAttribute(this.cNrm, 3))); g.setAttribute('aSnow', (this.aSnow = new THREE.BufferAttribute(this.cSnow, 1))); g.setAttribute('aUv', new THREE.BufferAttribute(uv, 3));
      this.craters = Array.from({ length: CRATERS }, () => ({ t: LASTS })); this.uCrater = { uShow: { value: Array.from({ length: CRATERS }, () => new THREE.Vector4()) }, uCrack: { value: crackSheet() } }; // uShow: alpha, depth, turn
      this.crater = new THREE.Mesh(g, new THREE.ShaderMaterial({ transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -6, uniforms: { ...light, ...this.uCrater },
        vertexShader: `attribute vec3 aUv; attribute float aSnow; uniform vec4 uShow[ ${CRATERS} ]; varying vec3 vN, vW; varying vec2 vU; varying vec4 vS; void main(){ vec4 s = uShow[ int( aUv.z + 0.5 ) ]; vU = aUv.xy; vN = normal; vW = position; vS = vec4( s.xy, s.z, aSnow ); vec3 e = cameraPosition - position; float d = max( length( e ), 0.1 ); gl_Position = s.x > 0.0 ? projectionMatrix * viewMatrix * vec4( position + e / d * min( 0.12 + 0.02 * d, d * 0.3 ), 1.0 ) : vec4( 2.0, 2.0, 2.0, 1.0 ); }`,
        fragmentShader: `uniform vec3 uSun, uAmb, uLightDir; uniform sampler2D uNoise, uCrack; varying vec3 vN, vW; varying vec2 vU; varying vec4 vS; ${LIGHT_GLSL}
          void main(){ float r = length( vU ), n1 = texture2D( uNoise, vW.xz * 0.013 ).r - 0.5, n2 = texture2D( uNoise, vW.zx * 0.05 ).g - 0.5, w = r + n1 * 0.12 + n2 * 0.08; if ( r > 1.0 ) discard;
            float c = cos( vS.z ), s = sin( vS.z ); vec2 q = mat2( c, s, -s, c ) * vU; vec4 k = texture2D( uCrack, q * 0.5 + 0.5 ); vec2 e = vec2( 1.0 / 384.0, 0.0 ); float gx = texture2D( uCrack, q * 0.5 + 0.5 + e ).g - k.g, gy = texture2D( uCrack, q * 0.5 + 0.5 + e.yx ).g - k.g;
            float plate = smoothstep( 0.1, 0.3, r ) * ( 1.0 - smoothstep( 0.55, 0.85, w ) ), bowl = 1.0 - smoothstep( 0.30, 0.46, w ), rim = smoothstep( 0.36, 0.48, w ) * ( 1.0 - smoothstep( 0.52, 0.80, w ) ), slope = ( smoothstep( 0.10, 0.34, w ) * ( 1.0 - smoothstep( 0.40, 0.47, w ) ) * 1.2 - smoothstep( 0.50, 0.58, w ) * ( 1.0 - smoothstep( 0.62, 0.84, w ) ) * 0.7 ) * vS.y;
            vec3 N = vN / max( length( vN ), 1e-4 ), T = cross( vec3( 0.0, 0.0, 1.0 ), N ); T /= max( length( T ), 1e-4 ); vec3 B = cross( N, T ); vec2 o = vU / max( r, 1e-3 ); // T runs with u, B against v
            vec3 M = N - ( T * o.x - B * o.y ) * slope - ( T * ( c * gx - s * gy ) - B * ( s * gx + c * gy ) ) * 1.6 * vS.y + ( T * n2 + B * n1 ) * 0.5 + ( T * ( k.b - 0.5 ) + B * ( k.a - 0.5 ) ) * plate * ( 0.5 + vS.y ); M /= max( length( M ), 1e-4 );
            float crack = smoothstep( 0.25, 0.75, k.r ) * ( 1.0 - smoothstep( 0.78, 0.96, r ) ), stone = smoothstep( 0.42, 0.62, k.g ); vec3 rock = mix( vec3( 0.105, 0.098, 0.092 ), vec3( 0.24, 0.225, 0.205 ), clamp( n1 + n2 + 0.5, 0.0, 1.0 ) ), earth = mix( rock * 0.62, vec3( 0.115, 0.085, 0.058 ) * ( 1.0 + n2 ), smoothstep( 0.45, 0.75, N.y ) ), white = vec3( 0.86, 0.9, 0.96 );
            vec3 col = mix( earth, rock, stone ); float bare = mix( 1.0, clamp( bowl * ( 0.75 + n1 * 1.6 ) + stone * 0.85, 0.0, 1.0 ), vS.w ); col = mix( mix( white, white * vec3( 0.80, 0.875, 0.955 ), bowl ), col, bare ); col = mix( col, mix( vec3( 0.03, 0.028, 0.028 ), vec3( 0.16, 0.22, 0.31 ), vS.w * smoothstep( 0.35, 0.6, r ) ), crack * 0.9 ); // out in the snow a crack is only a deep blue shadow
            vec2 lit = terrainLight( vW ); col *= uAmb * lit.y * ( 1.0 - 0.55 * bowl * vS.y ) * ( 1.0 - 0.5 * crack ) + uSun * lit.x * max( dot( M, uLightDir ), 0.0 );
            float a = max( max( bowl, max( rim, plate * 0.8 ) * ( 0.65 + n2 ) ), max( crack, stone * ( 1.0 - smoothstep( 0.7, 0.98, r ) ) ) ) * vS.x; gl_FragColor = vec4( col, clamp( a, 0.0, 1.0 ) ); }` })); this.crater.renderOrder = 1; }

    // stones and clods
    { const g = new THREE.DodecahedronGeometry(1, 0), P = g.attributes.position; const jog = new Map(); let s = 9; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < P.count; i++) { const k = [P.getX(i), P.getY(i), P.getZ(i)].map((x) => x.toFixed(2)).join(); if (!jog.has(k)) jog.set(k, 0.7 + rnd() * 0.5); const f = jog.get(k); P.setXYZ(i, P.getX(i) * f, P.getY(i) * f * 0.72, P.getZ(i) * f * 1.15); } g.computeVertexNormals();
      this.stones = new THREE.InstancedMesh(g, patchLit(new THREE.MeshStandardMaterial({ roughness: 0.95 }), { key: 'blast-stone', fragmentAlbedo: 'diffuseColor.rgb *= 0.75 + 0.5 * fbm( vWPos.xz * 9.0 + vWPos.y * 7.0 );' }), STONES); this.stones.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.stones.castShadow = true;
      this.bits = Array.from({ length: STONES }, (_, i) => { this.stones.setColorAt(i, _c.setRGB(1, 1, 1)); return { p: new V(), v: new V(), q: new THREE.Quaternion(), axis: new V(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize(), size: 0, life: 0, up: false, lift: 0, turn: 0 }; }); this.lifting = 0; }
    // the air going by: threads of vapour along the line of flight, all round the camera and never close to its lens
    { const n = 110, pos = [], own = [], idx = [], g = new THREE.BufferGeometry(); let s = 77; const rnd = () => (s = (s * 16807) % 2147483647) / 2147483647; for (let i = 0; i < n; i++) { const a = i / n * 25.1327 + rnd() * 0.4, r = 3.4 + 12 * rnd() ** 1.2, z = rnd(), k = i * 4; for (const [u, v] of [[0, -1], [0, 1], [1, -1], [1, 1]]) { pos.push(u, v, rnd()); own.push(a, r, z); } idx.push(k, k + 1, k + 2, k + 2, k + 1, k + 3); }
      g.setIndex(idx); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aOwn', new THREE.Float32BufferAttribute(own, 3)); this.uAir = { uDir: { value: new V(0, 0, 1) }, uX: { value: new V(1, 0, 0) }, uY: { value: new V(0, 1, 0) }, uGo: { value: 0 }, uLen: { value: 6 }, uA: { value: 0 } };
      this.air = new THREE.Mesh(g, new THREE.ShaderMaterial({ ...AIR, uniforms: { ...light, ...this.uAir },
        vertexShader: `attribute vec3 aOwn; uniform vec3 uDir, uX, uY; uniform float uGo, uLen; varying vec3 vA; void main(){ float at = fract( aOwn.z - uGo ), r = aOwn.y; vec3 p = ( uX * cos( aOwn.x ) + uY * sin( aOwn.x ) ) * r + uDir * ( ( at - 0.3 ) * 90.0 + ( position.x - 0.5 ) * uLen * ( 0.5 + aOwn.z ) ); float d = max( length( p ), 0.1 );
          vec3 s = cross( uDir, p / d ); s /= max( length( s ), 1e-3 ); vA = vec3( position.xy, smoothstep( 0.0, 0.15, at ) * ( 1.0 - smoothstep( 0.6, 1.0, at ) ) * ( 0.35 + 0.65 * fract( aOwn.z * 7.3 ) ) ); gl_Position = projectionMatrix * viewMatrix * vec4( cameraPosition + p + s * position.y * ( 0.007 + 0.0013 * d ), 1.0 ); }`,
        fragmentShader: `uniform vec3 uSun, uAmb; uniform float uA; varying vec3 vA; void main(){ float a = clamp( uA * vA.z * ( 1.0 - vA.y * vA.y ) * smoothstep( 0.0, 0.7, vA.x ) * ( 1.0 - smoothstep( 0.85, 1.0, vA.x ) ), 0.0, 1.0 ); gl_FragColor = vec4( ( uAmb * 0.9 + uSun * 0.6 ) * a, a ); }` })); this.air.renderOrder = 6; }
    for (const o of [this.cone, this.ring, this.wave, this.crater, this.stones, this.air]) { o.frustumCulled = false; o.visible = false; scene.add(o); }
  }

  /** The cone round a body at `p` that moves along `dir`: `a` how dense, `size` how wide. */
  vapour(p, dir, a, size) { const c = this.cone; c.visible = a > 0.012; if (!c.visible) return; c.position.copy(p); c.quaternion.setFromUnitVectors(Z, dir); c.scale.set(size, size, 0.4 + 0.6 * size); this.uCone.uA.value = a; }

  /** Threads of air round the camera: `a` how strong, flying along `dir`, `moved` metres since the last frame, at `v` metres a second. */
  stream(dir, a, moved, v) { const u = this.uAir; this.air.visible = a > 0.012; if (!this.air.visible) return; across(dir); u.uDir.value.copy(dir); u.uX.value.copy(_u); u.uY.value.copy(_v); u.uGo.value = (u.uGo.value + moved / 90 * 0.37) % 1; u.uLen.value = 5 + Math.min(26, v * 0.03); u.uA.value = a; }

  /** A ring that opens at `p`, square to `n`, out to `r` metres in `life` seconds. */
  open(p, n, r, life, a) { let i = 0; for (let k = 1; k < RINGS; k++) if (this.rings[k].t / this.rings[k].life > this.rings[i].t / this.rings[i].life) i = k; Object.assign(this.rings[i], { t: 0, life, r, a }); const u = this.uRing; across(n); u.uPos.value[i].copy(p); u.uX.value[i].copy(_u); u.uY.value[i].copy(_v); u.uZ.value[i].copy(n); u.uS.value[i].w = Math.random(); }

  /** A wave over the ground from (x, z). power 0.2 to 1. */
  roll(x, z, power) { const w = this.waves.reduce((a, b) => (b.t > a.t ? b : a)); Object.assign(w, { t: 0, power, x, z }); }

  /** Break the ground round `p`, whose normal is `n`, `r` metres across the crater. */
  crack(p, n, r, depth) {
    const c = this.cNext, T = this.terrain; this.cNext = (c + 1) % CRATERS; this.craters[c].t = 0; this.uCrater.uShow.value[c].set(1, depth, Math.random() * 6.28, 0); across(n); // the patch is laid along the slope, then every point is dropped along the normal until it meets the ground: on a cliff that is the only way to find it
    for (let j = 0; j < GRID; j++) for (let i = 0; i < GRID; i++) {
      const k = (c * GRID + j) * GRID + i, u = (i / (GRID - 1) * 2 - 1) * r, v = (j / (GRID - 1) * 2 - 1) * r; _a.copy(p).addScaledVector(_u, u).addScaledVector(_v, v); let out = 0.8 * r, step = out / 7, on = false; _a.addScaledVector(n, out); for (let s = 0; s < 20; s++) { if (T.height(_a.x, _a.z) > _a.y) { on = true; _a.addScaledVector(n, step); step /= 4; if (step < 0.03) break; } else { _a.addScaledVector(n, -step); out -= step; } } if (!on) _a.copy(p).addScaledVector(_u, u).addScaledVector(_v, v);
      T.normal(_a.x, _a.z, _b); const d = Math.hypot(u, v) / r, rim = Math.exp(-(((d - 0.52) / 0.13) ** 2)) * r * 0.05 * depth; _a.addScaledVector(_b, 0.03 + rim).toArray(this.cPos, k * 3); _b.toArray(this.cNrm, k * 3); this.cSnow[k] = T.snowAt(_a.x, _a.z, _a.y);
    }
    const from = c * GRID * GRID; for (const a of [this.aCrater, this.aNormal, this.aSnow]) { a.addUpdateRange(from * a.itemSize, GRID * GRID * a.itemSize); a.needsUpdate = true; }
  }

  /** `power` 0 to 1 while strength is being gathered at `p`: stones shiver, then rise. Zero lets them drop. */
  lift(p, power) {
    this.lifting = power; if (power <= 0) return; const T = this.terrain, want = Math.floor(6 + power * 20); let up = 0; for (const b of this.bits) if (b.up) up++;
    for (const b of this.bits) { if (up >= want) break; if (b.life > 0) continue; up++; const a = Math.random() * 6.2832, r = 0.7 + Math.random() * 3.2; this._stone(b, p.x + Math.cos(a) * r, p.z + Math.sin(a) * r, 0.02 + 0.075 * Math.random() ** 2.2); b.p.y = T.height(b.p.x, b.p.z) - b.size; b.up = true; b.life = 9; b.lift = 0.25 + Math.random() * 1.5; b.v.set(0, 0, 0); }
  }
  /** Throw stones out from `p` round the direction `n`. */
  scatter(p, n, power, count) {
    for (const b of this.bits) { if (b.up) { b.up = false; _a.subVectors(b.p, p); _a.y = 0; b.v.copy(_a.normalize()).multiplyScalar(5 + Math.random() * 11 * power).addScaledVector(n, 3 + Math.random() * 8); b.life = 2.6; } else if (b.life <= 0 && count-- > 0) { this._stone(b, p.x, p.z, 0.04 + 0.2 * power * Math.random() ** 2); b.p.copy(p).addScaledVector(n, 0.4); b.v.set(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).normalize().addScaledVector(n, 0.75).multiplyScalar((9 + 26 * power) * (0.35 + 0.65 * Math.random())); b.life = 2 + Math.random() * 2; } }
  }
  _stone(b, x, z, size) { const T = this.terrain; b.p.set(x, T.height(x, z), z); b.size = size; b.turn = (Math.random() - 0.5) * 14; const clod = Math.random() < 0.5 * T.snowAt(x, z, b.p.y), g = 0.10 + Math.random() * 0.1; this.stones.setColorAt(this.bits.indexOf(b), clod ? _c.setRGB(0.86, 0.9, 0.95) : _c.setRGB(g * 1.04, g, g * 0.94)); this.stones.instanceColor.needsUpdate = true; }

  update(dt) {
    this.time += dt; this.uCone.uT.value = this.time % 100; const T = this.terrain;
    let any = false; for (let i = 0; i < RINGS; i++) { const g = this.rings[i], s = this.uRing.uS.value[i]; g.t += dt; const k = g.t / g.life; if (k >= 1) { s.z = 0; continue; } any = true; const o = 1 - (1 - k) ** 3; s.x = 0.6 + g.r * o; s.y = g.r * (0.05 + 0.13 * o); s.z = g.a * (1 - k) ** 1.5 * Math.min(1, g.t * 30); } this.ring.visible = any;

    any = false; for (let w = 0; w < WAVES; w++) {
      const g = this.waves[w], life = 0.9 + 0.8 * g.power, k = (g.t += dt) / life, base = w * (SEG + 1) * 4; if (k >= 1) { if (!g.done) { this.waveDen.fill(0, base * 2, (base + (SEG + 1) * 4) * 2); this.aDen.needsUpdate = true; g.done = true; } continue; } any = true; g.done = false;
      const o = 1 - (1 - k) ** 2.4, R = 1.2 + (14 + 46 * g.power) * o, tall = (0.8 + 2.8 * g.power) * Math.sin(Math.PI * Math.min(1, k * 0.8 + 0.2)) * (1 - k * 0.5), wide = 1.5 + 5 * g.power * o, a = 0.85 * (1 - k) ** 1.2;
      for (let i = 0; i <= SEG; i++) { const an = i / SEG * 6.2831853, c = Math.cos(an), s = Math.sin(an), bump = 1 + 0.2 * Math.sin(an * 5 + w) * Math.sin(an * 11); for (let j = 0; j < 4; j++) { const q = (base + i * 4 + j) * 3, r = Math.max(0.2, R + wide * ARCH[j][0]), x = g.x + c * r, z = g.z + s * r, y = T.height(x, z); this.wavePos[q] = x; this.wavePos[q + 1] = y + tall * bump * ARCH[j][1]; this.wavePos[q + 2] = z; this.waveDen[(base + i * 4 + j) * 2] = a; this.waveDen[(base + i * 4 + j) * 2 + 1] = T.snowAt(x, z, y); } }
      this.aWave.needsUpdate = this.aDen.needsUpdate = true;
    } this.wave.visible = any;

    any = false; for (let i = 0; i < CRATERS; i++) { const c = this.craters[i]; c.t += dt; const a = clamp((LASTS - c.t) / 9, 0, 1); this.uCrater.uShow.value[i].x = c.t < LASTS ? a : 0; if (c.t < LASTS) any = true; } this.crater.visible = any;

    any = false; for (let i = 0; i < STONES; i++) {
      const b = this.bits[i]; if (b.life > 0) {
        any = true; const h = T.height(b.p.x, b.p.z) + b.size * 0.5; if (b.up && this.lifting <= 0) { b.up = false; b.life = Math.min(b.life, 1.2); }
        if (b.up) { const y = h + b.lift * this.lifting ** 1.5, shiver = 0.6 * this.lifting; b.v.y += ((y - b.p.y) * 30 - b.v.y * 6) * dt; b.p.y += b.v.y * dt; b.p.x += (Math.random() - 0.5) * shiver * dt; b.p.z += (Math.random() - 0.5) * shiver * dt; b.q.premultiply(_q.setFromAxisAngle(b.axis, b.turn * 0.12 * this.lifting * dt)); }
        else { b.life -= dt; b.v.y -= 9.81 * dt; b.p.addScaledVector(b.v, dt); if (b.p.y < h) { b.p.y = h; if (b.v.y < -2) { b.v.y *= -0.3; b.v.x *= 0.6; b.v.z *= 0.6; } else { b.v.set(0, 0, 0); b.turn = 0; } } b.q.premultiply(_q.setFromAxisAngle(b.axis, b.turn * dt)); }
      }
      this.stones.setMatrixAt(i, _m.compose(b.p, b.q, _a.setScalar(b.life > 0 ? b.size * Math.min(1, b.life * 3) : 0)));
    } if (any || this.stones.visible) this.stones.instanceMatrix.needsUpdate = true; this.stones.visible = any;
  }
  /** Nothing left over from before: for a new run or a rewind. */
  clear() { for (const r of this.rings) r.t = r.life; for (const w of this.waves) w.t = 1e3; for (const b of this.bits) { b.life = 0; b.up = false; } this.lifting = 0; }
  dispose() { this.uCrater.uCrack.value.dispose(); for (const o of [this.cone, this.ring, this.wave, this.crater, this.stones, this.air]) { this.scene.remove(o); o.geometry.dispose(); o.material.dispose(); } }
}
