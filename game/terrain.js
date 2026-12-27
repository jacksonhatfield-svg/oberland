// The heightfield: CPU sampling for physics, and chunked-LOD GPU meshes displaced from height textures: 2 m detail in the
// valley, and the surrounding peaks out to 16 km with eroded relief added on the graphics card.
import * as THREE from 'three';
import { shared, ground, patchLit, LM_BASE } from './lighting.js';
import { DetailTextures, SWARD_TILE } from './detail.js';
import { MEADOW_GLSL } from './meadow.js';
import { Grass } from './grass.js';
import { Horizon } from './horizon.js';

const CHUNK = 128; // metres
const LOD_CELLS = [64, 32, 16, 8, 4]; // quads per chunk side at each LOD
const LOD_DIST = [260, 620, 1400, 3200]; // furthest each LOD is used on ordinary ground; rough chunks keep detail for longer and smooth ones give it up sooner
const LOD_ERROR = 1 / 620; // height error a coarser LOD may have, per metre of distance: about a pixel and a half
const FAR_CHUNK = 1024, FAR_CELLS = [32, 16, 8], FAR_DIST = [4200, 9000], FAR_RES = 2048;
/** Solid things are drawn roughly front to back, so that ground behind a house or a tree is never shaded. */
export const ORDER = { houses: -9, trees: -8, ground: -7, farTrees: -5 };
const SEAM = 3.2; // metres, see _groomTexture and groomAt
const STRIPS = 8; // a light bake can be spread over this many frames
const _foot = new Float32Array(6);
const QUAD_VERT = 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

export class Terrain {
  constructor(data, renderer) {
    const { meta } = data;
    this.n = meta.n; this.cell = meta.cell; this.size = meta.size;
    this.h = data.heights; this.min = meta.min; this.max = meta.max;
    this.far = data.far; this.farN = meta.farN; this.farCell = meta.farCell;
    this.snowLine = 1560; this.groom = data.earth?.groom; // the pistes, see earth.js
    this.wind = { value: new THREE.Vector3(0.88, 0.47, 3) }; // which way it blows, and how fast: everything rooted here sways to this
    this.renderer = renderer;
    this.group = new THREE.Group();
    this.detail = new DetailTextures(renderer); shared.uFbm.value = this.detail.fbm; ground.height = (x, z) => this.height(x, z);
    this.frustum = new THREE.Frustum(); this._pm = new THREE.Matrix4(); this._box = new THREE.Box3();
    this.followers = []; // whatever stands on the ground and wants to know each frame what can be seen: fn(camera, frustum, horizon)
    this._buildTextures(data); this.horizon = new Horizon(this); this._measureChunks();
    this._buildFarRelief();
    this._buildLightmapper();
    this._buildMesh();
    this._buildFar();
    this.grass = new Grass(this, data.features.obbs); this.group.add(this.grass.group);
  }

  /** Redraw every texture that was made on the graphics card. The caller then re-bakes the light. */
  rebuild() {
    this.detail.bake(); this._bakeFarRelief();
    for (const m of this.lightMaps) this._run(m.skyMat, m.skyTarget);
  }

  /** `wind`: { x, z, speed in m/s } */
  setWind({ x, z, speed }) { const l = Math.hypot(x, z); if (l > 1e-3) this.wind.value.set(x / l, z / l, speed); else this.wind.value.z = speed; }

  /** Bilinear terrain height at world (x, z). */
  height(x, z) {
    const n = this.n, h = this.h;
    let u = x / this.cell - 0.5, v = z / this.cell - 0.5;
    u = u < 0 ? 0 : u > n - 1.001 ? n - 1.001 : u; v = v < 0 ? 0 : v > n - 1.001 ? n - 1.001 : v;
    const i = u | 0, j = v | 0, fu = u - i, fv = v - j, o = j * n + i;
    return (h[o] * (1 - fu) + h[o + 1] * fu) * (1 - fv) + (h[o + n] * (1 - fu) + h[o + n + 1] * fu) * fv;
  }

  /** Surface normal, from central differences over `d` metres. */
  normal(x, z, out = new THREE.Vector3(), d = 1.5) {
    const hx = this.height(x + d, z) - this.height(x - d, z), hz = this.height(x, z + d) - this.height(x, z - d);
    return out.set(-hx, 2 * d, -hz).normalize();
  }

  /** 1 on a piste, 0 off it. */
  groomed(x, z) {
    const g = this.groom; if (!g || !this.inside(x, z, 4)) return 0; const e = g.edge[(z / g.cell | 0) * g.n + (x / g.cell | 0)] - g.out;
    return e <= 0 ? 0 : e >= 2 ? 1 : e / 2;
  }

  /** 0..1 snow cover for physics and effects; mirrors the shader without its noise. */
  snowAt(x, z, y) {
    const t = (y + 125 * this.groomed(x, z) - (this.snowLine - 60)) / 150;
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }

  /** How much direct light reaches a point past the surrounding mountains: 0 in shade, 1 in the open. */
  lit(p, dir) {
    const hs = Math.max(Math.hypot(dir.x, dir.z), 1e-4), dx = dir.x / hs, dz = dir.z / hs, rise = dir.y / hs; let clear = 1;
    for (let t = 25; t < 6000 && clear > 0; t *= 1.09) { const x = p.x + dx * t, z = p.z + dz * t; if (!this.inside(x, z)) break; clear = Math.min(clear, (p.y + 1.5 + t * rise - this.height(x, z)) / (t * 0.02) + 0.5); }
    return Math.max(0, clear);
  }

  inside(x, z, margin = 0) { return x > margin && z > margin && x < this.size - margin && z < this.size - margin; }

  _buildTextures(data) {
    const n = this.n, h = this.h, gl = this.renderer;
    const maxAniso = gl.capabilities.getMaxAnisotropy();
    this.tHeight = new THREE.DataTexture(h, n, n, THREE.RedFormat, THREE.FloatType);
    this.tHeight.magFilter = this.tHeight.minFilter = THREE.NearestFilter; this.tHeight.needsUpdate = true;
    this.tFar = new THREE.DataTexture(this.far, this.farN, this.farN, THREE.RedFormat, THREE.FloatType);
    this.tFar.magFilter = this.tFar.minFilter = THREE.NearestFilter; this.tFar.needsUpdate = true;

    // normal map (octahedral, so near-vertical faces keep their precision) and per-chunk height bounds
    const nrm = new Uint8Array(n * n * 2), inv = 1 / (2 * this.cell);
    const cpc = CHUNK / this.cell, nc = n / cpc;
    this.chunksPerSide = nc;
    this.chunkMin = new Float32Array(nc * nc).fill(1e9); this.chunkMax = new Float32Array(nc * nc).fill(-1e9);
    for (let r = 0; r < n; r++) {
      const r0 = r > 0 ? r - 1 : r, r1 = r < n - 1 ? r + 1 : r, cr = (r / cpc) | 0;
      for (let c = 0; c < n; c++) {
        const i = r * n + c, c0 = c > 0 ? c - 1 : c, c1 = c < n - 1 ? c + 1 : c;
        const dx = (h[r * n + c1] - h[r * n + c0]) * inv, dz = (h[r1 * n + c] - h[r0 * n + c]) * inv;
        const l = 1 / (Math.abs(dx) + Math.abs(dz) + 1);
        nrm[i * 2] = (-(dx + dz) * l * 0.5 + 0.5) * 255 + 0.5; nrm[i * 2 + 1] = ((dz - dx) * l * 0.5 + 0.5) * 255 + 0.5;
        const ci = cr * nc + ((c / cpc) | 0), v = h[i];
        if (v < this.chunkMin[ci]) this.chunkMin[ci] = v;
        if (v > this.chunkMax[ci]) this.chunkMax[ci] = v;
      }
    }
    this.tNormal = new THREE.DataTexture(nrm, n, n, THREE.RGFormat);
    this.tNormal.magFilter = THREE.LinearFilter; this.tNormal.minFilter = THREE.LinearMipmapLinearFilter; this.tNormal.generateMipmaps = true; this.tNormal.needsUpdate = true;

    const tex = (img, srgb) => {
      const t = new THREE.Texture(img);
      t.colorSpace = srgb ? THREE.SRGBColorSpace : THREE.NoColorSpace;
      t.anisotropy = Math.min(8, maxAniso); t.flipY = false; t.generateMipmaps = true;
      t.minFilter = THREE.LinearMipmapLinearFilter; t.needsUpdate = true;
      return t;
    };
    this.tAlbedo = tex(data.albedo, true); this.tLines = tex(data.lines, false); this.tCover = tex(data.cover, false);

    // read masks back for gameplay queries (roads, water, canopy)
    const cv = document.createElement('canvas'); cv.width = cv.height = 1024;
    const cx = cv.getContext('2d', { willReadFrequently: true }); cx.drawImage(data.cover, 0, 0, 1024, 1024);
    this.coverPx = cx.getImageData(0, 0, 1024, 1024).data;
  }

  /** How far away each chunk may be drawn with each LOD, from the height it would then get wrong. */
  _measureChunks() {
    const n = this.n, h = this.h, nc = this.chunksPerSide, per = CHUNK / this.cell, levels = LOD_CELLS.length - 1; this.lodDist = new Float32Array(nc * nc * levels);
    for (let j = 0; j < nc; j++) for (let i = 0; i < nc; i++) for (let l = 0; l < levels; l++) {
      const s = 2 << l, half = s >> 1, step = Math.max(s, 4); let sum = 0, k = 0;
      for (let b = 0; b + s <= per; b += step) for (let a = 0; a + s <= per; a += step) { const o = Math.min(n - 1 - s, j * per + b) * n + Math.min(n - 1 - s, i * per + a), m = (h[o] + h[o + s] + h[o + s * n] + h[o + s * n + s]) / 4 - h[o + half * n + half]; sum += m * m; k++; }
      this.lodDist[(j * nc + i) * levels + l] = THREE.MathUtils.clamp(Math.sqrt(sum / k) / LOD_ERROR, LOD_DIST[l] * 0.5, LOD_DIST[l] * 1.5);
    }
  }

  canopyAt(x, z) {
    const i = Math.min(1023, Math.max(0, (x / this.size * 1024) | 0)), j = Math.min(1023, Math.max(0, (z / this.size * 1024) | 0));
    return this.coverPx[(j * 1024 + i) * 4] / 255;
  }

  _buildMesh() {
    this.uniforms = {
      tHeight: { value: this.tHeight }, tNormal: { value: this.tNormal }, tAlbedo: { value: this.tAlbedo }, tLines: { value: this.tLines }, tCover: { value: this.tCover }, tGroom: { value: this._groomTexture() },
      uTexel: { value: this.cell }, uN: { value: this.n }, uTreeFar: { value: 2600 }, uDrift: { value: new THREE.Vector2() },
    };
    const mat = this._surface('terrain', this.uniforms, /* glsl */ `
        uniform highp sampler2D tHeight; uniform float uTexel; uniform float uN;
        attribute vec3 aOff; // chunk x, z, cell size
        uniform vec3 uFocus;
        float hAt(vec2 w){ vec2 t = clamp(w / uTexel - 0.5, vec2(0.0), vec2(uN - 1.001)); ivec2 i = ivec2(t); vec2 f = t - vec2(i);
          float a = texelFetch(tHeight, i, 0).r, b = texelFetch(tHeight, i + ivec2(1,0), 0).r, c = texelFetch(tHeight, i + ivec2(0,1), 0).r, d = texelFetch(tHeight, i + ivec2(1,1), 0).r;
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }`, CHUNK);
    this.material = mat;
    this.lods = this._lods(LOD_CELLS, CHUNK, this.chunksPerSide ** 2, mat); this.lods.seen = new Uint8Array(this.chunksPerSide ** 2);
  }

  /** Where the pistes are, for the shader: metres in from the edge, across from the middle, and in from the edge of the run. */
  _groomTexture() {
    const t0 = performance.now(), g = this.groom, n = g?.n || 1, d = new Uint16Array(n * n * 4), to = THREE.DataUtils.toHalfFloat, none = to(-8), { edge, side, run, out, race } = g || {};
    const on = []; for (let i = 0; i < n * n; i++) { d[i * 4 + 2] = none; if (g && edge[i] > 0) on.push(i); else d[i * 4] = none; }
    if (race) for (let j = 0, o = 0; j < race.h; j++) for (let i = 0; i < race.w; i++, o++) d[((j + race.j0) * n + i + race.i0) * 4 + 2] = to(race.f[o]);
    const inner = Int32Array.from(on.filter((i) => i > n && i < n * n - n - 1)), next = new Float32Array(inner.length), was = new Float32Array(g ? n * n : 0), clear = new Float32Array(was.length), swap = (into) => { for (let k = 0; k < inner.length; k++) into[inner[k]] = next[k]; }; for (const i of on) { was[i] = side[i]; clear[i] = 1; }
    const joined = new Uint8Array(inner.length), ways = [1, n, n + 1, n - 1]; for (let k = 0; k < inner.length; k++) for (let w = 0; w < 4; w++) { const i = inner[k], a = i + ways[w], b = i - ways[w]; if (run[a] === run[i] && run[b] === run[i] && Math.abs(was[a] - was[i]) < 6 && Math.abs(was[b] - was[i]) < 6) joined[k] |= 1 << w; }
    for (let pass = 0; pass < 10; pass++) { // the line is made of short pieces: evened out, or the ridges would show each joint
      for (let k = 0; k < inner.length; k++) { const i = inner[k], j = joined[k]; let s = was[i] * 2, c = 2; if (j & 1) { s += was[i + 1] + was[i - 1]; c += 2; } if (j & 2) { s += was[i + n] + was[i - n]; c += 2; } if (j & 4) { s += was[i + n + 1] + was[i - n - 1]; c += 2; } if (j & 8) { s += was[i + n - 1] + was[i - n + 1]; c += 2; } next[k] = s / c; } swap(was);
    }
    // where two runs meet the ridges would cross, so they thin out before that: past SEAM metres in from the edge, what is stored is how clear the snow is of such a seam. SEAM is more than the ragged edge can eat away, or the ground shows through it
    const around = [1, -1, n, -n, n + 1, n - 1, 1 - n, -n - 1]; for (const i of inner) if (around.some((o) => edge[i + o] > 0 && (run[i + o] !== run[i] || Math.abs(was[i + o] - was[i]) > 6))) clear[i] = 0;
    for (let pass = 0; pass < 2; pass++) { for (let k = 0; k < inner.length; k++) { const i = inner[k]; let v = clear[i]; for (const o of around) if (edge[i + o] > 0) v = Math.min(v, clear[i + o] + 0.5); next[k] = v; } swap(clear); }
    for (const i of on) { d[i * 4] = to(Math.min(edge[i] - out, SEAM + 3 * clear[i])); d[i * 4 + 1] = to(was[i]); }
    this.groomMs = performance.now() - t0;
    const t = new THREE.DataTexture(d, n, n, THREE.RGBAFormat, THREE.HalfFloatType); t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true; return t;
  }

  _surface(key, uniforms, vertexPars, chunk, lightmap) {
    const mat = patchLit(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
      key, uniforms: { ...uniforms, tRock: { value: this.detail.rock }, tSnowD: { value: this.detail.snow }, tTurf: { value: this.detail.turf }, tLush: { value: this.detail.lush }, tShort: { value: this.detail.short } }, vertexPars, lightmap,
      vertex: lightmap ? `{ vec2 w = position.xz * ${chunk.toFixed(1)} + aOff.xy; transformed = vec3(w.x, hAt(w) + position.y * (6.0 + aOff.z * 5.0), w.y); }` : /* glsl */ `
        { vec2 w = position.xz * ${chunk.toFixed(1)} + aOff.xy; w += step(0.5, w); // onto the survey points, so the drawn ground is the ground underfoot
          float y = hAt(w) - 0.045 * smoothstep(16.0, 5.0, distance(w, uFocus.xz)); // a flat triangle can stand a hand higher than the ground: keep skis and boots out of it
          if (position.y < 0.0) { vec2 r = vec2(aOff.z * 4.0, 0.0); y = min(y, min(min(hAt(w + r), hAt(w - r)), min(hAt(w + r.yx), hAt(w - r.yx)))) - 6.0 - aOff.z * 5.0; } // a skirt reaches the lowest ground beside it: on a cliff, chunks two levels of detail apart part by eighty metres
          transformed = vec3(w.x, y, w.y); }`,
      fragmentPars: (lightmap ? '#define FAR_TERRAIN\n' : '') + TERRAIN_PARS, fragmentColor: TERRAIN_FRAG, fragmentRough: 'roughnessFactor = tRough;',
      fragmentNormal: 'normal = unit( mat3( viewMatrix ) * tN );', fragmentEmissive: TERRAIN_GLOW,
    }), compile = mat.onBeforeCompile;
    // turf is a volume of blades, not a skin: without this a flat meadow mirrors the sky at a low angle and looks like dust
    mat.onBeforeCompile = (shader) => { compile(shader); shader.fragmentShader = shader.fragmentShader.replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nfloat gloss_ = 1.0 - 0.92 * tLeaf; material.specularF90 *= gloss_; material.specularColor *= gloss_; material.specularColorBlended *= gloss_;'); };
    return mat;
  }

  _lods(levels, chunk, max, mat) {
    return levels.map((cells, i) => {
      const g = new THREE.InstancedBufferGeometry();
      const { pos, idx } = gridWithSkirt(cells);
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const off = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3); off.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aOff', off); g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = ORDER.ground + i * 0.1 + (levels === FAR_CELLS ? 1 : 0);
      this.group.add(mesh);
      return { g, off, mesh, cell: chunk / cells, count: 0 };
    });
  }

  /** Pick a LOD for every chunk in sight and fill the instance buffers; also advances a pending light bake by one strip. */
  update(camera) {
    const pm = this._pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse), p = camera.position, looked = this.horizon.update(p); this.frustum.setFromProjectionMatrix(pm);
    if (looked) { this._look(this.lods, CHUNK, this.chunksPerSide, 0, this.chunkMax, 2); this._look(this.farLods, FAR_CHUNK, this.farChunks, this.farOrigin, this.farMax, 0); }
    this._select(this.lods, CHUNK, this.chunksPerSide, 0, this.chunkMin, this.chunkMax, p, LOD_DIST.length, this.lodDist);
    this._select(this.farLods, FAR_CHUNK, this.farChunks, this.farOrigin, this.farMin, this.farMax, p, 0, FAR_DIST);
    this.grass.update(camera, this.frustum);
    for (const f of this.followers) f(camera, this.frustum, this.horizon, looked);
    if (this._strip < STRIPS) this._bakeStrip();
  }

  /** Which chunks the horizon leaves in sight; asked again only after the camera has moved. */
  _look({ seen }, chunk, nc, origin, hi, pad) {
    for (let j = 0, ci = 0; j < nc; j++) for (let i = 0; i < nc; i++, ci++) { const b = _foot; b[0] = origin + i * chunk; b[2] = origin + j * chunk; b[3] = b[0] + chunk; b[4] = hi[ci] + pad; b[5] = b[2] + chunk; seen[ci] = hi[ci] > -1e8 && this.horizon.visible(b, 0) ? 1 : 0; }
  }

  /** `dists` holds `per` distances for each chunk, or one shared list when `per` is 0. */
  _select(lods, chunk, nc, origin, lo, hi, cam, per, dists) {
    const box = this._box, coarsest = lods.length - 1, { seen } = lods; for (const l of lods) l.count = 0;
    for (let j = 0, ci = 0; j < nc; j++) for (let i = 0; i < nc; i++, ci++) {
      if (!seen[ci]) continue; const x0 = origin + i * chunk, z0 = origin + j * chunk;
      box.min.set(x0, lo[ci] - 20, z0); box.max.set(x0 + chunk, hi[ci] + 2, z0 + chunk);
      if (!this.frustum.intersectsBox(box)) continue;
      const d = box.distanceToPoint(cam), k = ci * per; let l = 0; while (l < coarsest && d > dists[k + l]) l++;
      const o = lods[l].count++ * 3, a = lods[l].off.array;
      a[o] = x0; a[o + 1] = z0; a[o + 2] = lods[l].cell;
    }
    for (const l of lods) { l.g.instanceCount = l.count; l.mesh.visible = l.count > 0; if (l.count) { l.off.clearUpdateRanges(); l.off.addUpdateRange(0, l.count * 3); l.off.needsUpdate = true; } }
  }

  /** Surrounding mountains. The survey here is only 64 m, so gullies and ridges are carved into it, following each slope as water and ice would. */
  _buildFarRelief() {
    const span = this.farN * this.farCell; this.farOrigin = this.size / 2 - span / 2; this.farSpan = span;
    const rt = (opts) => new THREE.WebGLRenderTarget(FAR_RES, FAR_RES, { depthBuffer: false, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, ...opts });
    this.farHeightTarget = rt({ format: THREE.RedFormat, type: THREE.FloatType });
    this.farNormalTarget = rt({ generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, anisotropy: Math.min(8, this.renderer.capabilities.getMaxAnisotropy()) });
    const pass = (uniforms, fragmentShader) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms, vertexShader: QUAD_VERT, fragmentShader });
    this._reliefMat = pass({ tFar: { value: this.tFar }, tH: { value: this.tHeight }, uFarN: { value: this.farN }, uCell: { value: this.farCell }, uOrg: { value: this.farOrigin }, uSpan: { value: span }, uSize: { value: this.size }, uN: { value: this.n } }, /* glsl */ `
      precision highp float; precision highp int; precision highp sampler2D; in vec2 vUv; out vec4 o;
      uniform sampler2D tFar, tH; uniform float uFarN, uCell, uOrg, uSpan, uSize, uN;
      float px(ivec2 i){ return texelFetch(tFar, clamp(i, ivec2(0), ivec2(uFarN) - 1), 0).r; }
      vec4 cub(float f){ return vec4((1.0 - f) * (1.0 - f) * (1.0 - f), 3.0 * f * f * f - 6.0 * f * f + 4.0, 3.0 * f * (1.0 + f - f * f) + 1.0, f * f * f) / 6.0; }
      float base(vec2 w){ vec2 t = (w - uOrg) / uCell - 0.5; ivec2 i = ivec2(floor(t)); vec2 f = t - floor(t); vec4 a = cub(f.x), b = cub(f.y); float r = 0.0;
        for (int y = 0; y < 4; y++) for (int x = 0; x < 4; x++) r += a[x] * b[y] * px(i + ivec2(x - 1, y - 1)); return r; }
      uvec2 pcg(uvec2 v){ v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v; }
      vec2 hash(ivec2 i){ return vec2(pcg(uvec2(i + 40000))) / 4294967295.0; }
      // wave packets lined up across the slope: value and gradient of one octave of gullies
      vec3 gully(vec2 p, vec2 across){ ivec2 c = ivec2(floor(p)); vec2 f = p - floor(p); vec3 v = vec3(0.0); float wt = 0.0;
        for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++){ ivec2 k = ivec2(x, y); vec2 q = f - vec2(k) - hash(c + k) * 0.7; float d = dot(q, q), w = exp(-d * 2.0), m = dot(q, across) * 6.2832;
          v += vec3(cos(m), -sin(m) * across) * w; wt += w; }
        return v / max(wt, 1e-5); }
      void main(){
        vec2 w = uOrg + vUv * uSpan; float e = 40.0, h = base(w); vec2 g = vec2(base(w + vec2(e, 0)) - base(w - vec2(e, 0)), base(w + vec2(0, e)) - base(w - vec2(0, e))) / (2.0 * e);
        float s = length(g), steep = smoothstep(0.12, 0.75, s), amp = 66.0, freq = 1.0 / 560.0; vec3 q = gully(w / 1300.0, vec2(0.8, 0.6)), q2 = gully(w / 410.0 + 3.7, vec2(-0.5, 0.9)); // bend the gullies so they never run as parallel stripes
        float turn = q.x * 0.55 + q2.x * 0.40; vec2 dir = mat2(cos(turn), sin(turn), -sin(turn), cos(turn)) * g / max(s, 0.08), wp = w + q.yz * 90.0 + q2.zy * 42.0; float r = 0.0;
        for (int k = 0; k < 5; k++){ vec3 n = gully(wp * freq + float(k) * 7.3, vec2(dir.y, -dir.x)); r += (n.x - 0.25) * amp; dir += n.yz * 0.55 * steep; dir /= max(length(dir), 1.0); freq *= 1.95; amp *= 0.52; }
        float relief = r * steep * smoothstep(900.0, 1900.0, h);
        // meet the detailed valley exactly along its border
        vec2 near = clamp(w, vec2(0.0), vec2(uSize)); float out_ = length(w - near), blend = smoothstep(700.0, 0.0, out_);
        float edge = texelFetch(tH, clamp(ivec2(near / uSize * uN), ivec2(0), ivec2(uN) - 1), 0).r;
        o = vec4(h + relief * (1.0 - blend) + (edge - base(near)) * blend, relief, 0.0, 1.0); }`);
    this._farNormalMat = pass({ tH: { value: this.farHeightTarget.texture }, uStep: { value: span / FAR_RES } }, /* glsl */ `
      precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o; uniform sampler2D tH; uniform float uStep;
      float H(ivec2 i){ return texelFetch(tH, clamp(i, ivec2(0), ivec2(${FAR_RES - 1})), 0).r; }
      void main(){ ivec2 i = ivec2(gl_FragCoord.xy); float dx = (H(i + ivec2(1,0)) - H(i - ivec2(1,0))) / (2.0 * uStep), dz = (H(i + ivec2(0,1)) - H(i - ivec2(0,1))) / (2.0 * uStep), l = 1.0 / (abs(dx) + abs(dz) + 1.0);
        float ring = (H(i + ivec2(5,0)) + H(i - ivec2(5,0)) + H(i + ivec2(0,5)) + H(i - ivec2(0,5))) * 0.25;
        o = vec4(-(dx + dz) * l * 0.5 + 0.5, (dz - dx) * l * 0.5 + 0.5, clamp(0.5 + (H(i) - ring) / 90.0, 0.0, 1.0), 1.0); }`);
    this._quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); this._quad.frustumCulled = false;
    this._quadScene = new THREE.Scene(); this._quadScene.add(this._quad); this._quadCam = new THREE.Camera();
    this._bakeFarRelief();
  }
  _bakeFarRelief() { this._run(this._reliefMat, this.farHeightTarget); this._run(this._farNormalMat, this.farNormalTarget); }
  _run(material, target) {
    const r = this.renderer, prev = r.getRenderTarget(); this._quad.material = material;
    r.setRenderTarget(target); r.render(this._quadScene, this._quadCam); r.setRenderTarget(prev);
  }

  _buildFar() {
    const nc = (this.farChunks = this.farSpan / FAR_CHUNK), n = this.farN, k = FAR_CHUNK / this.farCell;
    this.farMin = new Float32Array(nc * nc).fill(1e9); this.farMax = new Float32Array(nc * nc).fill(-1e9);
    for (let j = 0; j < nc; j++) for (let i = 0; i < nc; i++) {
      const x = this.farOrigin + (i + 0.5) * FAR_CHUNK, z = this.farOrigin + (j + 0.5) * FAR_CHUNK; if (this.inside(x, z)) continue; // the detailed terrain covers this one
      const ci = j * nc + i;
      for (let b = -1; b <= k; b++) for (let a = -1; a <= k; a++) { const v = this.far[Math.min(n - 1, Math.max(0, j * k + b)) * n + Math.min(n - 1, Math.max(0, i * k + a))]; if (v < this.farMin[ci]) this.farMin[ci] = v; if (v > this.farMax[ci]) this.farMax[ci] = v; }
      this.farMin[ci] -= 90; this.farMax[ci] += 90;
    }
    const mat = this._surface('farTerrain', { tHeight: { value: this.farHeightTarget.texture }, tFarNormal: { value: this.farNormalTarget.texture }, uOrg: { value: this.farOrigin }, uTexel: { value: this.farSpan / FAR_RES } }, /* glsl */ `
        uniform highp sampler2D tHeight; uniform float uTexel, uOrg; attribute vec3 aOff;
        float hAt(vec2 w){ vec2 t = clamp((w - uOrg) / uTexel - 0.5, vec2(0.0), vec2(${FAR_RES - 1}.0 - 0.001)); ivec2 i = ivec2(t); vec2 f = t - vec2(i);
          float a = texelFetch(tHeight, i, 0).r, b = texelFetch(tHeight, i + ivec2(1,0), 0).r, c = texelFetch(tHeight, i + ivec2(0,1), 0).r, d = texelFetch(tHeight, i + ivec2(1,1), 0).r;
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }`, FAR_CHUNK, { texture: { value: this.lightMaps[1].target.texture }, origin: this.farOrigin, size: this.farSpan });
    this.farLods = this._lods(FAR_CELLS, FAR_CHUNK, nc * nc, mat); this.farLods.seen = new Uint8Array(nc * nc);
  }

  /** Two light maps, valley and surroundings. Sky visibility never changes, so it is marched once; the sun part is redone as the sun moves. */
  _buildLightmapper() {
    const pars = /* glsl */ `
      precision highp float; precision highp sampler2D; in vec2 vUv; out vec4 o;
      uniform sampler2D tH, tFar, tSky; uniform vec3 uSun; uniform float uSize, uN, uOrg, uSpan;
      float farH(vec2 w){ return texelFetch(tFar, ivec2(clamp((w - uOrg) / uSpan, 0.0, 0.9999) * ${FAR_RES}.0), 0).r; }
      float nearH(vec2 w){ return texelFetch(tH, ivec2(clamp(w / uSize, 0.0, 0.9999) * uN), 0).r; }
      float H(vec2 w){ return (w.x > 0.0 && w.y > 0.0 && w.x < uSize && w.y < uSize) ? nearH(w) : farH(w); }`;
    const maps = [{ res: 2048, org: 0, size: this.size, t0: 5, min: 4, grow: 0.055, steps: 110 }, { res: 1024, org: this.farOrigin, size: this.farSpan, t0: 40, min: 24, grow: 0.06, steps: 74 }];
    this.lightMaps = maps.map((m) => {
      const target = (opts) => new THREE.WebGLRenderTarget(m.res, m.res, { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter, ...opts });
      const lightTarget = target({ type: THREE.HalfFloatType }), skyTarget = target({ format: THREE.RedFormat });
      const uniforms = { tH: { value: this.tHeight }, tFar: { value: this.farHeightTarget.texture }, tSky: { value: skyTarget.texture }, uSun: { value: new THREE.Vector3(0, 1, 0) }, uSize: { value: this.size }, uN: { value: this.n }, uOrg: { value: this.farOrigin }, uSpan: { value: this.farSpan } };
      const at = `vec2 w = ${m.org.toFixed(1)} + vUv * ${m.size.toFixed(1)}; float h0 = H(w) + 1.2;`;
      const mat = (body) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms, vertexShader: QUAD_VERT, fragmentShader: `${pars} void main(){ ${at} ${body} }` });
      const skyMat = mat(/* glsl */ `
        float sky = 0.0;
        for (int a = 0; a < 12; a++) { float ang = float(a) * 0.5236 + 0.2; vec2 d = vec2(cos(ang), sin(ang)); float m = 0.0, t = ${(m.t0 * 1.6).toFixed(1)};
          for (int i = 0; i < 12; i++) { m = max(m, (H(w + d * t) - h0) / t); t *= ${m.org ? '1.55' : '1.75'}; }
          sky += 1.0 - m / sqrt(1.0 + m * m); }
        o = vec4(sky / 12.0);`);
      // the altitude at which the sun clears the skyline from here, so walls, trees and anyone in the air are lit correctly at their own height
      const sunMat = mat(/* glsl */ `
        vec2 d = uSun.xz / max(length(uSun.xz), 1e-4); float rise = uSun.y / max(length(uSun.xz), 1e-4), top = h0 - 400.0, at = 0.0, t = ${m.t0.toFixed(1)};
        for (int i = 0; i < ${m.steps}; i++) { float y = H(w + d * t) - t * rise; if (y > top) { top = y; at = t; } t += max(${m.min.toFixed(1)}, t * ${m.grow}); }
        o = vec4(top - ${LM_BASE.toFixed(1)}, 0.7 + at * 0.007, texelFetch(tSky, ivec2(gl_FragCoord.xy), 0).r, 1.0);`);
      this._run(skyMat, skyTarget);
      return { target: lightTarget, skyTarget, skyMat, sunMat, uniforms };
    });
    shared.uLightmap.value = this.lightMaps[0].target.texture; shared.uWorldSize.value = this.size;
    this._strip = STRIPS; this._nextSun = null;
  }

  /** Re-bake terrain shadows for a new light direction: at once, or (for small steps) spread over the next few frames. */
  bakeLight(dir, now = true) {
    if (!now && this._strip < STRIPS) { (this._nextSun ||= new THREE.Vector3()).copy(dir); return; } // finish the running bake first
    for (const m of this.lightMaps) m.uniforms.uSun.value.copy(dir);
    this._nextSun = null; this._strip = 0;
    if (now) while (this._strip < STRIPS) this._bakeStrip();
  }
  _bakeStrip() {
    for (const m of this.lightMaps) {
      const t = m.target, n = t.height / STRIPS; t.scissorTest = true; t.scissor.set(0, this._strip * n, t.width, n);
      this._run(m.sunMat, t);
    }
    if (++this._strip === STRIPS && this._nextSun) this.bakeLight(this._nextSun, false);
  }
}

function gridWithSkirt(cells) {
  const n = cells + 1, verts = [], idx = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) verts.push(i / cells, 0, j / cells);
  for (let j = 0; j < cells; j++) for (let i = 0; i < cells; i++) { const a = j * n + i; idx.push(a, a + n, a + 1, a + 1, a + n, a + n + 1); }
  // skirt: duplicate the border ring, pushed down in the vertex shader (position.y = -1)
  const ring = [];
  for (let i = 0; i < cells; i++) ring.push([i, 0]);
  for (let j = 0; j < cells; j++) ring.push([cells, j]);
  for (let i = cells; i > 0; i--) ring.push([i, cells]);
  for (let j = cells; j > 0; j--) ring.push([0, j]);
  const base = verts.length / 3;
  for (const [i, j] of ring) verts.push(i / cells, -1, j / cells);
  for (let k = 0; k < ring.length; k++) {
    const k2 = (k + 1) % ring.length, a = ring[k][1] * n + ring[k][0], b = ring[k2][1] * n + ring[k2][0];
    idx.push(a, b, base + k, b, base + k2, base + k);
  }
  return { pos: new Float32Array(verts), idx: verts.length / 3 > 65535 ? new Uint32Array(idx) : new Uint16Array(idx) };
}

const TERRAIN_PARS = /* glsl */ `
${MEADOW_GLSL}
#ifdef FAR_TERRAIN
  uniform sampler2D tFarNormal; uniform float uOrg;
#else
  uniform sampler2D tNormal, tAlbedo, tLines, tCover, tLush, tShort; uniform highp sampler2D tGroom; uniform float uTreeFar; uniform vec2 uDrift;
#endif
  uniform sampler2D tRock, tSnowD, tTurf;
  vec3 tN; float tRough, tSnow, tDist, tLeaf;
#ifndef FAR_TERRAIN
  /** Cubic B-spline through the 2 m masks, so an edge is a clean curve up close: road, its slope per metre, and rail. */
  vec4 roadAt(vec2 uv){
    vec2 st = uv * 4096.0 - 0.5, i = floor(st), f = st - i, f2 = f * f, f3 = f2 * f;
    vec2 w0 = (1.0 - f) * (1.0 - f) * (1.0 - f) / 6.0, w1 = (4.0 - 6.0 * f2 + 3.0 * f3) / 6.0, w3 = f3 / 6.0, w2 = 1.0 - w0 - w1 - w3, g0 = w0 + w1, g1 = w2 + w3;
    vec2 a = (i - 0.5 + w1 / g0) / 4096.0, b = (i + 1.5 + w3 / g1) / 4096.0;
    vec2 aa = textureLod(tLines, a, 0.0).rb, ba = textureLod(tLines, vec2(b.x, a.y), 0.0).rb, ab = textureLod(tLines, vec2(a.x, b.y), 0.0).rb, bb = textureLod(tLines, b, 0.0).rb, m = mix(mix(aa, ba, g1.x), mix(ab, bb, g1.x), g1.y);
    return vec4(m.x, vec2(mix(ba.x - aa.x, bb.x - ab.x, g1.y), mix(ab.x - aa.x, bb.x - ba.x, g1.x)) * 0.35, m.y);
  }
  /** What the groomer leaves on a piste, as a slope per metre in xz and a change of brightness in z: the comb's fine grooves along the run, lost with distance in soft streaks, a low seam between one pass and the next, and the snow pushed out at the edge. */
  vec3 groomAt(vec2 w, float dist, vec2 dx, vec2 dy, float worn, vec4 nB){
    vec2 t = w / 4.0 - 0.5; ivec2 i = ivec2(floor(t)); vec2 f = fract(t); // read by hand: the card blends in steps of 1.6 cm, which shows in grooves this fine
    vec2 a = texelFetch(tGroom, i, 0).rg, b = texelFetch(tGroom, i + ivec2(1, 0), 0).rg, c = texelFetch(tGroom, i + ivec2(0, 1), 0).rg, d = texelFetch(tGroom, i + ivec2(1, 1), 0).rg, m = mix(mix(a, b, f.x), mix(c, d, f.x), f.y);
    vec4 g = vec4(mix(b - a, d - c, f.y), mix(c - a, d - b, f.x)) / 4.0; vec2 out_ = g.xz, over = g.yw; float len = length(over), one = smoothstep(0.45, 0.8, len) * smoothstep(1.5, 1.2, max(max(length(b - a), length(d - c)), max(length(c - a), length(d - b))) / 4.0); // where two runs meet the ridges break off
    over /= max(len, 0.01); float in_ = smoothstep(3.2, 4.8, m.x) * one, s = m.y + (nB.r - 0.5) * 0.4, pass = s / 5.4, q = (fract(pass) - 0.5) * 5.4, across = abs(dot(over, dx)) + abs(dot(over, dy)); // metres of snow from one groove to the next that a pixel spans
    float comb = s / 0.06 * 6.2832, keen = (1.0 - smoothstep(0.012, 0.030, across)) * (0.55 + 0.45 * worn), lane = 1.0 - smoothstep(0.05, 0.30, across), far = 1.0 - smoothstep(90.0, 320.0, dist);
    vec2 along = vec2(s / 2.6, (w.x + w.y) / 260.0), ax = vec2(dot(over, dx) / 2.6, 0.0), ay = vec2(dot(over, dy) / 2.6, 0.0); float streak = lane > 0.0 ? (textureGrad(uFbm, along, ax, ay).g - 0.5) * lane : 0.0; // no two teeth press alike
    float seam = -q / 0.22 * exp(-q * q / 0.10) * 0.09 * far * smoothstep(0.30, 0.62, nB.b + 0.15), turn = clamp(sin(pass * 3.14159) * 5.0, -0.5, 0.5), e = m.x - 0.1 + (worn - 0.5) * 1.2, heap = exp(-e * e / 0.35) * (1.0 - smoothstep(80.0, 260.0, dist));
    return vec3(over * (cos(comb) * 0.34 * keen + seam + turn * 0.03) * in_ - out_ * e / 0.35 * heap * 0.34, (turn * 0.05 + sin(comb) * 0.055 * keen + streak * 0.42 - 0.035 * exp(-q * q / 0.05) * far) * in_ + 0.05 * heap); }
#endif
  vec3 unpackN(vec2 e){ e = e * 2.0 - 1.0; vec2 t = vec2(e.x + e.y, e.x - e.y) * 0.5; return normalize(vec3(t.x, max(1.0 - abs(t.x) - abs(t.y), 0.004), t.y)); }`;

// Texture reads happen inside branches (rock only where steep, snow only where white, close-up only when close), so gradients are passed by hand.
const TERRAIN_FRAG = /* glsl */ `
{
  float dist = tDist = distance(vWPos, cameraPosition);
  vec3 px = dFdx(vWPos), py = dFdy(vWPos);
#ifdef FAR_TERRAIN
  vec2 skew = vWPos.xz;
#else
  vec2 skew = vWPos.xz + vWPos.y * vec2(0.36, -0.23); // slanted, so noise does not smear down vertical walls; no more than this, or it smears down every slope of 45 degrees instead
#endif
  vec4 nA = texture2D(uFbm, skew / 4400.0), nB = texture2D(uFbm, skew / 410.0);
#ifdef FAR_TERRAIN
  vec4 fn = texture2D(tFarNormal, (vWPos.xz - uOrg) / uWorldSize);
  vec3 nW = unpackN(fn.rg); float cavity = fn.b;
  float flank = 1.0 - nW.y, wood = smoothstep(2000.0, 1650.0, vWPos.y + (nA.g - 0.5) * 500.0) * smoothstep(0.06, 0.2, flank + (nB.g - 0.5) * 0.3);
  vec3 col = mix(vec3(0.085, 0.115, 0.036), vec3(0.13, 0.125, 0.062), smoothstep(1500.0, 2300.0, vWPos.y)) * (0.7 + 0.6 * nB.b);
  col = mix(col, vec3(0.020, 0.034, 0.019) * (0.5 + nB.g), wood);
  float forest = wood, farForest = wood, road = 0.0, wet = 0.0, turfH = 0.5; vec2 lean = vec2(0.0);
#else
  vec2 uv = vWPos.xz / uWorldSize;
  vec3 nW = unpackN(texture2D(tNormal, uv).rg), alb = texture2D(tAlbedo, uv).rgb;
  vec4 lines = texture2D(tLines, uv); vec3 cov = texture2D(tCover, uv).rgb; float cavity = 0.5;
#endif
  float slope = 1.0 - nW.y;
  float rock = smoothstep(0.25, 0.40, slope + (nB.g - 0.5) * 0.20);
  tN = nW; float ao = 1.0, shelf = nW.y; tRough = 0.95;

#ifndef FAR_TERRAIN
  // --- turf, soil and forest floor, coloured by the aerial photo
  float near = 1.0 - smoothstep(18.0, 75.0, dist), turfH = 0.5, peb = 0.4, worn = dist < 700.0 ? mix(textureGrad(uFbm, vWPos.xz / 105.0, px.xz / 105.0, py.xz / 105.0).b, 0.5, smoothstep(450.0, 700.0, dist)) : 0.5;
  float rim = texture2D(tGroom, uv).r, rimW = fwidth(rim), groom = smoothstep(-0.25, 0.45, rim + (worn - 0.5) * 0.5), onRun = groom * smoothstep(uSnowLine - 185.0, uSnowLine - 95.0, vWPos.y + (nB.b - 0.5) * 60.0 + (worn - 0.5) * 130.0); // pistes are made, so they reach further down than the snow that lies
  float pix = max(length(px.xz), length(py.xz)), broadLod = max(4.0, log2(max(pix, 0.01)) - 1.0), canopy = smoothstep(0.30, 0.62, cov.r + (worn - 0.5) * 0.55 + (nB.g - 0.5) * 0.25) * step(0.02, cov.r) * (1.0 - 0.8 * smoothstep(0.3, 0.8, cov.g)) * (1.0 - groom); // the mask is 8 m coarse: give the edge of the wood its bays back
  bool hidden = rock >= 0.99 || onRun >= 0.99 || rock <= 0.0 && canopy <= 0.0 && lines.r + lines.g + lines.b < 0.02 && nW.y + (nB.g - 0.5) * 0.12 > 0.73 && vWPos.y > uSnowLine + (nA.g - 0.5) * 520.0 + (nB.b - 0.5) * 150.0 + nW.z * 130.0 + 90.0; // under bare rock or full snow: the most of any view, and none of the turf would show
  Sward S = Sward(alb, 0.0, 0.0, 0.0, 0.0); if (!hidden) S = sward(vWPos.xz, vWPos.y, nW.y, alb, textureLod(tAlbedo, uv, broadLod).rgb, lines.rgb, textureLod(tLines, uv, max(3.6, broadLod)).g, cov, nA, nB, worn, pix);
  float lum = dot(alb, vec3(0.3, 0.55, 0.15)), green = S.grass, lay = 0.0, forest0 = canopy;
  if (!hidden && near > 0.0) {
    vec2 b = textureGrad(tTurf, vWPos.zx / 11.0, px.zx / 11.0, py.zx / 11.0).rg * 2.0 - 1.0; vec3 bump = vec3(b.y, 0.0, b.x) * (0.08 + 0.12 * green);
    if (green < 0.98 || canopy > 0.02) { vec4 t = textureGrad(tTurf, vWPos.xz / 0.95, px.xz / 0.95, py.xz / 0.95); turfH = mix(0.5, t.b, near); peb = mix(0.4, t.a, near); bump += vec3(t.r * 2.0 - 1.0, 0.0, t.g * 2.0 - 1.0) * 0.34 * (1.0 - 0.65 * green); }
    if (green > 0.02) { // real blades in two lies of the same tile, swapped every stride or two so that it never repeats
      float turn = smoothstep(0.42, 0.58, vnoise(vWPos.xz * 0.9) * 0.6 + vnoise(vWPos.zx * 0.37 + 40.0) * 0.4), lush = smoothstep(0.22, 0.42, S.tall + (worn - 0.5) * 0.3); const mat2 Q = mat2(0.36, 0.76, -0.76, 0.36); const float K = ${(1 / SWARD_TILE).toFixed(4)};
      vec2 p0 = vWPos.xz * K, a0 = px.xz * K, b0 = py.xz * K, p1 = Q * p0 + 0.37, a1 = Q * a0, b1 = Q * b0; vec4 t = vec4(0.5, 0.1, 0.5, 0.5);
      if (turn < 0.99) t = mix(lush > 0.0 ? textureGrad(tLush, p0, a0, b0) : t, lush < 1.0 ? textureGrad(tShort, p0, a0, b0) : t, 1.0 - lush);
      if (turn > 0.01) { vec4 u = mix(lush > 0.0 ? textureGrad(tLush, p1, a1, b1) : t, lush < 1.0 ? textureGrad(tShort, p1, a1, b1) : t, 1.0 - lush); vec2 n = (u.ba * 2.0 - 1.0) * Q; u.ba = n * 0.5 / 0.84 + 0.5; t = mix(t, u, turn); } // vector times matrix turns the slope back
      turfH = mix(turfH, mix(0.5, t.r, near), green); lay = clamp(t.g * (0.55 + 0.9 * S.dry) * near, 0.0, 1.0) * green; bump += vec3(t.b * 2.0 - 1.0, 0.0, t.a * 2.0 - 1.0) * 0.42 * green; }
    tN = unit(nW - bump * near * (1.0 - rock));
  }
  float scree = 0.0; // stones that came off the wall lie in fans at its foot
  if (slope > 0.05 && !hidden && vWPos.y < 1500.0) { scree = smoothstep(0.86, 0.70, unpackN(textureLod(tNormal, uv, 5.0).rg).y) * smoothstep(0.06, 0.15, slope) * smoothstep(0.50, 0.62, nB.r * 0.5 + nB.g * 0.25 + worn * 0.25 + (peb - 0.4) * 0.22 * near); green *= 1.0 - scree * 0.92; }
  vec3 soil = mix(vec3(lum), alb, 0.8) * vec3(1.38, 1.24, 1.02), col = mix(mix(soil, vec3(0.27, 0.255, 0.23) * (0.45 + 1.0 * peb) * (0.7 + 0.6 * nB.b), scree), S.color, green);
  float bare = (1.0 - green) * (1.0 - forest0); col *= 1.0 + bare * (worn - 0.5) * 1.5; turfH = mix(turfH, 0.2 + 0.75 * peb, bare);
  col = mix(col, STRAW * mix(0.35, 1.1, smoothstep(0.25, 0.6, turfH)), lay * (0.32 + 0.45 * S.dry));
  col *= mix(0.84 + 0.32 * nB.g, 1.0, green) * (0.28 + 1.44 * turfH);
  if (green > 0.3 && dist < 700.0) { // waves of wind through standing hay, and drifts of flowers too far off to be drawn singly
    float gust = textureLod(uFbm, (vWPos.xz - uDrift) / 160.0, 0.0).g; col *= 1.0 + (gust - 0.5) * 0.55 * smoothstep(0.35, 0.8, S.tall) * (1.0 - smoothstep(300.0, 700.0, dist));
    float f = bloomDensity(nB, worn, S.tall, 0.0) * green * (1.0 - forest0), heads = f * smoothstep(8.0, 25.0, dist) * smoothstep(0.045, 0.015, pix);
    if (heads > 0.0) col = mix(col, bloomColor(bloomKind(clamp(0.5 + (worn - 0.5) * 2.5, 0.0, 1.0), vWPos.y, S.tall, S.wet, 0.0, nB)), heads * 0.7 * smoothstep(0.80, 0.90, vnoise(vWPos.xz * 13.0))); // single heads, then only their colour
    col = mix(col, mix(vec3(0.30, 0.24, 0.05), vec3(0.24, 0.20, 0.17), smoothstep(0.35, 0.65, nB.b)), f * 0.16 * smoothstep(20.0, 60.0, dist));
  }
  if (green > 0.02 && dist < 900.0) { vec2 q = vec2(0.81 * vWPos.x - 0.59 * vWPos.z, 0.59 * vWPos.x + 0.81 * vWPos.z), qa = vec2(0.81 * px.x - 0.59 * px.z, 0.59 * px.x + 0.81 * px.z), qb = vec2(0.81 * py.x - 0.59 * py.z, 0.59 * py.x + 0.81 * py.z); // tussocks and trodden places, down to a hand's width
    float m = textureGrad(uFbm, vWPos.xz / 37.0, px.xz / 37.0, py.xz / 37.0).r + textureGrad(uFbm, q / 29.0, qa / 29.0, qb / 29.0).r - 1.0; col *= max(1.0 + green * m * (0.45 + 0.65 * smoothstep(4.0, 30.0, dist)) * (0.7 + 0.6 * S.tall), 0.3); }
  col = mix(col, vec3(0.13, 0.095, 0.06) * (0.5 + peb), smoothstep(0.60, 0.70, nB.r * 0.5 + nA.g * 0.5 + (0.5 - turfH) * 0.25) * green * smoothstep(0.75, 0.6, nW.y) * 0.6);
  float forest = forest0, farForest = forest * smoothstep(uTreeFar * 0.72, uTreeFar, dist);
  col = mix(col, mix(vec3(0.062, 0.046, 0.028), vec3(0.035, 0.050, 0.020), smoothstep(0.4, 0.6, nB.b)) * (0.35 + 1.3 * turfH), forest * 0.88);
  col = mix(col, vec3(0.021, 0.036, 0.019) * (0.45 + 0.7 * nB.g + 0.5 * cov.b), farForest);

  // --- roads, tracks, rails and stream beds
  float edgeN = (turfH - 0.5) * 0.5 + (nB.r - 0.5) * 0.35, road = smoothstep(0.34, 0.60, lines.r), rail = smoothstep(0.35, 0.7, lines.b), wet = smoothstep(0.15, 0.7, lines.g + edgeN * near), bank = 0.0; vec2 lean = vec2(0.0);
  float track = smoothstep(1000.0, 1250.0, vWPos.y), crisp = 1.0 - smoothstep(110.0, 190.0, dist), white = smoothstep(uSnowLine - 170.0, uSnowLine - 40.0, vWPos.y); // tarmac in the valley, gravel above
  if (lines.r > 0.02) track = max(track, 1.0 - smoothstep(0.20, 0.36, max(textureLod(tLines, uv, 2.0).r, lines.r - 0.62))); // and where it is no wider than a cart
  vec3 paved = mix(vec3(0.150, 0.146, 0.136) * (0.85 + 0.3 * nB.r) * (0.80 + 0.40 * peb), vec3(0.25, 0.225, 0.185) * (0.45 + 1.1 * peb), track) * (0.62 + 0.76 * worn); road = mix(road, smoothstep(0.16, 0.42, lines.r) * 0.85, track);
  if (crisp > 0.0 && lines.r + lines.b > 0.02) { // up close: a clean edge, a gravelled shoulder, wheel tracks, and the snow the plough threw aside
    vec4 f = roadAt(uv); rail = mix(rail, smoothstep(0.24, 0.32, f.w + (peb - 0.4) * 0.12 * near), crisp); f.xyz *= 1.0 - smoothstep(0.05, 0.3, f.w); float w = clamp(dot(abs(f.yz), abs(px.xz) + abs(py.xz)), 0.012, 0.2), e = f.x + (peb - 0.4) * 0.05 * (1.0 + track) * near, rim = mix(0.36, 0.21, track), inside = smoothstep(rim - w, rim + w, e);
    float shoulder = smoothstep(rim - 0.19, rim - 0.11, e + (nB.r - 0.5) * 0.12) * (1.0 - white), rut = smoothstep(0.10, 0.03, abs(f.x - 0.66)) * 0.7 + smoothstep(0.9, 1.0, f.x) * 0.25, kerb = smoothstep(0.045 + w, 0.02, abs(e - 0.395)) * (1.0 - track);
    col = mix(col, vec3(0.19, 0.175, 0.15) * (0.35 + 1.2 * peb), shoulder * 0.85 * crisp);
    paved *= mix(1.0, 1.0 - 0.28 * rut + 0.10 * (nA.r - 0.5), crisp); paved = mix(paved, vec3(0.21, 0.205, 0.19) * (0.6 + 0.8 * peb), kerb * 0.55 * crisp);
    road = mix(road, inside, crisp);
    float v = f.x + (nB.r - 0.5) * 0.12, h = smoothstep(0.02, 0.17, v) * smoothstep(0.42, 0.29, v), rise = (smoothstep(0.42, 0.29, v + 0.03) * smoothstep(0.02, 0.17, v + 0.03) - h) / 0.03; bank = h * white * crisp; lean = f.yz * rise * white * crisp * 0.9;
  }
  wet *= 1.0 - white; // under deep snow no stream shows
  col = mix(col, paved, road * 0.95); col = mix(col, vec3(0.15, 0.135, 0.12) * (0.3 + 1.6 * peb), rail);
  col = mix(col, vec3(0.13, 0.13, 0.125) * (0.35 + 1.2 * peb), wet * 0.85);
  tN = unit(mix(tN, nW, road * (1.0 - track) * 0.85)); tRough = mix(tRough, 0.55, wet * 0.7);
#endif

  // --- limestone: bedded walls, read side-on across the face at up to three scales
  if (rock > 0.004) {
    float groove = 0.0;
    vec2 aw = abs(nW.xz) + 1e-4; float side = smoothstep(0.32, 0.68, aw.x / (aw.x + aw.y)); // 1: the wall faces east or west
#ifndef FAR_TERRAIN
    if (dist < 1800.0) { vec3 bN = unpackN(textureLod(tNormal, uv, 2.3).rg); groove = smoothstep(0.10, 0.45, 1.0 - dot(nW, bN)) * (1.0 - smoothstep(1200.0, 1800.0, dist)); // the 2 m survey only drapes over a wall; keep its broad shape
      nW = unit(mix(nW, bN, 0.85 * rock * (1.0 - smoothstep(500.0, 900.0, dist)) * (1.0 - smoothstep(0.2, 0.45, bN.y - nW.y)))); } // but the two sides of a gully average to level ground, which would grow moss
#endif
    float bend = (nA.g - 0.5) * 60.0; vec4 r0 = vec4(0.0), r1 = vec4(0.0), r2 = vec4(0.5, 0.5, 0.5, 0.0); vec3 g = vec3(0.0);
    float close = 1.0 - smoothstep(140.0, 420.0, dist), mid = 1.0 - smoothstep(2500.0, 7000.0, dist);
    if (side > 0.01) { vec2 p = vec2(vWPos.z, vWPos.y + bend), a = vec2(px.z, px.y), b = vec2(py.z, py.y);
      vec4 s0 = textureGrad(tRock, p / 310.0, a / 310.0, b / 310.0), s1 = vec4(0.5, 0.5, 0.5, 0.0), s2 = s1;
      if (mid > 0.0) s1 = textureGrad(tRock, p / 67.0 + 0.31, a / 67.0, b / 67.0);
      if (close > 0.0) s2 = textureGrad(tRock, p / 9.0 + 0.17, a / 9.0, b / 9.0);
      r0 += s0 * side; r1 += s1 * side; r2 = mix(r2, s2, side); vec2 q = (s0.rg * 0.9 + s1.rg * 1.1 * mid + s2.rg * 1.5 * close - (0.45 + 0.55 * mid + 0.75 * close)) * 2.0; g += vec3(0.0, q.y, q.x) * side; }
    if (side < 0.99) { float k = 1.0 - side; vec2 p = vec2(vWPos.x + 97.0, vWPos.y + bend), a = px.xy, b = py.xy;
      vec4 s0 = textureGrad(tRock, p / 310.0, a / 310.0, b / 310.0), s1 = vec4(0.5, 0.5, 0.5, 0.0), s2 = s1;
      if (mid > 0.0) s1 = textureGrad(tRock, p / 67.0 + 0.31, a / 67.0, b / 67.0);
      if (close > 0.0) s2 = textureGrad(tRock, p / 9.0 + 0.17, a / 9.0, b / 9.0);
      r0 += s0 * k; r1 += s1 * k; r2 = mix(r2, s2, k); vec2 q = (s0.rg * 0.9 + s1.rg * 1.1 * mid + s2.rg * 1.5 * close - (0.45 + 0.55 * mid + 0.75 * close)) * 2.0; g += vec3(q, 0.0) * k; }
    r1 = mix(vec4(0.5, 0.5, 0.5, 0.0), r1, mid);
    float cav = mix(r0.b * 0.40 + r1.b * 0.40 + mix(0.5, r2.b, close) * 0.20, 0.72, groove * 0.7); // the pale sides of a narrow gully light each other
    vec3 rN = unit(nW + vec3(0.0, 0.12, 0.0) - g * 0.85);
    vec3 lime = mix(vec3(0.225, 0.207, 0.183), vec3(0.45, 0.402, 0.325), smoothstep(0.30, 0.68, r0.b * 0.55 + nB.b * 0.45));
    lime = mix(lime, vec3(0.42, 0.315, 0.20), smoothstep(0.56, 0.74, nB.g * 0.6 + nA.b * 0.4) * 0.65);       // iron-stained patches
    lime = mix(lime, vec3(0.20, 0.215, 0.235), smoothstep(0.54, 0.70, nA.g) * 0.55);                       // blue-grey marl
    float stain = smoothstep(0.25, 0.9, r0.a * 0.75 + r1.a * 0.55) * smoothstep(0.32, 0.55, slope);
    lime *= vec3(1.05, 1.0, 0.93) * (0.30 + 1.40 * cav) * mix(1.0, 0.44, stain * 0.8 * (1.0 - groove));
    // grass and shrubs hold on wherever a ledge is wide enough, thinning out with height
    float moss = smoothstep(0.30, 0.50, rN.y + (0.5 - cav) * 0.9 + (nB.r - 0.5) * 0.3) * smoothstep(1950.0, 1350.0, vWPos.y + (nA.b - 0.5) * 500.0) * (1.0 - stain) * (1.0 - groove);
    lime = mix(lime, vec3(0.070, 0.078, 0.032) * (0.3 + 1.4 * r2.b), moss * 0.80);
    ao = mix(1.0, clamp(0.35 + 1.3 * cav, 0.0, 1.0), rock); shelf = mix(shelf, rN.y + (cav - 0.5) * 0.4, rock);
    col = mix(col, lime, rock); tN = unit(mix(tN, rN, rock)); lmSky = max(lmSky, 0.9 * groove * rock); tRough = mix(tRough, 0.80 - 0.35 * stain, rock);
  }

  // --- snow: lies on anything flat enough, higher on sunny southern slopes, blown thin on ribs and deep in hollows
  float sl = uSnowLine + (nA.g - 0.5) * 520.0 + (nB.b - 0.5) * 150.0 + nW.z * 130.0;
#ifdef FAR_TERRAIN
  float snow = max(smoothstep(sl - 45.0, sl + 60.0, vWPos.y), smoothstep(sl - 260.0, sl - 20.0, vWPos.y) * smoothstep(0.53, 0.60, nB.g) * 0.92);
#else
  vec2 lying = snowOn(vWPos.y, nW.z, nA, nB, worn, uSnowLine, (0.5 - turfH) * 0.1); float snow = lying.x;
  col = mix(col, vec3(0.120, 0.098, 0.052) * (0.35 + 1.3 * turfH), lying.y * green * (1.0 - rock) * 0.45); // flattened, sodden grass where the snow has only just gone
#endif
  float hold = mix(smoothstep(0.62, 0.72, nW.y + (nB.g - 0.5) * 0.12), smoothstep(0.50, 0.66, shelf), smoothstep(0.0, 0.5, rock));
#ifdef FAR_TERRAIN
  hold = smoothstep(0.60, 0.74, shelf + (cavity - 0.5) * -0.30 + smoothstep(2400.0, 3600.0, vWPos.y) * 0.10);
#else
  float packed = road * max(snow, white); snow = max(snow * (1.0 - road * 0.97), bank * 0.98); snow *= 1.0 - wet * 0.9; // driven snow is pressed hard and grey, with grit in the wheel tracks
  if (packed > 0.0) { col = mix(col, vec3(0.60, 0.66, 0.73) * (0.80 + 0.28 * worn + 0.14 * peb) * mix(vec3(1.0), vec3(0.84, 0.82, 0.80), smoothstep(0.50, 0.66, worn * 0.7 + peb * 0.4)), packed * 0.94); tRough = mix(tRough, 0.42, packed); }
#endif
  snow *= hold * (1.0 - forest * 0.75 * (1.0 - smoothstep(sl + 60.0, sl + 260.0, vWPos.y))); // under trees it lies thin near the snow line, then closes over
  snow = clamp(snow, 0.0, 1.0);
#ifndef FAR_TERRAIN
  snow = max(snow, onRun);
#endif
  if (snow > 0.004) {
    float fine = 1.0 - smoothstep(25.0, 130.0, dist), wide = 1.0 - smoothstep(350.0, 1500.0, dist); vec2 sg = vec2(0.0); float sc = 0.5, day = 1.0 - uNight; // by moonlight the snow stays as smooth as it was
    if (wide > 0.0) { vec2 w1 = mat2(0.86, -0.51, 0.51, 0.86) * vWPos.xz, a = mat2(0.86, -0.51, 0.51, 0.86) * px.xz, b = mat2(0.86, -0.51, 0.51, 0.86) * py.xz;
      vec4 s1 = textureGrad(tSnowD, w1 / 46.0, a / 46.0, b / 46.0); sg += (s1.rg * 2.0 - 1.0) * mix(0.62, 0.80, day) * wide; sc = mix(0.5, s1.b, wide);
      if (fine > 0.0) { vec4 s2 = textureGrad(tSnowD, w1 / 6.3 + 0.4, a / 6.3, b / 6.3); sg += (s2.rg * 2.0 - 1.0) * mix(0.42, 0.62, day) * fine * (0.35 + 0.9 * nB.r); sc = mix(sc, s2.b, 0.45 * fine);
        float crust = (1.0 - smoothstep(12.0, 40.0, dist)) * day; if (crust > 0.0) { vec4 s3 = textureGrad(tSnowD, w1 / 1.7 + 0.7, a / 1.7, b / 1.7); sg += (s3.rg * 2.0 - 1.0) * 0.75 * crust * smoothstep(0.25, 0.55, nB.g); sc = mix(sc, s3.b, 0.3 * crust); } } // the crust at one's feet: hand-high ripples, in patches
      sg = vec2(0.86 * sg.x + 0.51 * sg.y, -0.51 * sg.x + 0.86 * sg.y); }
#ifndef FAR_TERRAIN
    vec3 comb = vec3(0.0); if (onRun > 0.01) { sg *= 1.0 - 0.8 * onRun; lean *= 1.0 - onRun; sc = mix(sc, 0.56, 0.75 * onRun); if (dist < 1200.0) comb = groomAt(vWPos.xz, dist, px.xz, py.xz, worn, nB) * onRun * (1.0 - smoothstep(500.0, 1200.0, dist)); sg += comb.xy; sc += comb.z; }
    // where the grooming ends: the blade leaves a small step, seen as a line of shade that never gets thinner than a pixel and a half, and beside it the snow lies as it fell, in soft heaps
    float stepW = max(0.22, rimW * 0.8), step_ = (1.0 - smoothstep(stepW * 0.4, stepW * 1.4, abs(rim + 0.15))) * min(1.0, 0.35 + 0.14 / stepW) * (1.0 - smoothstep(500.0, 1100.0, dist)), loose = smoothstep(-8.0, -2.5, rim) * (1.0 - onRun) * (1.0 - smoothstep(150.0, 500.0, dist));
    sg *= 1.0 + 1.3 * loose; sc += (sc - 0.5) * 0.9 * loose + 0.06 * loose;
#endif
    vec3 sN = unit(mix(tN, nW, 0.55 + 0.45 * smoothstep(0.0, 0.6, snow)) - vec3(sg.x + lean.x, 0.0, sg.y + lean.y));
    // ripples are also shaded by the brighter half of the sky, so they still show where the sun does not reach; in the sun their far sides turn towards blue
    float relief = dot(sg, uSunDir.xz * inversesqrt(max(dot(uSunDir.xz, uSunDir.xz), 1e-4))) * (1.0 - (0.7 - 0.2 * day) * lmSun), cool = 1.0 - smoothstep(-0.30, 0.05, relief);
    col = mix(col, vec3(0.86, 0.885, 0.915) * (0.76 + 0.42 * sc) * (0.95 + 0.1 * nA.b) * clamp(1.0 + 0.8 * relief, 0.7, 1.15) * mix(vec3(1.0), vec3(0.90, 0.965, 1.04), cool * lmSun * day), snow);
#ifndef FAR_TERRAIN
    col *= mix(vec3(1.0), vec3(0.89, 0.925, 0.96), onRun) * mix(vec3(1.0), vec3(0.58, 0.66, 0.78), step_ * snow); // pressed snow is a shade darker
#endif
    tN = unit(mix(tN, sN, snow)); tRough = mix(tRough, 0.52, snow); ao = mix(ao, 0.88 + 0.24 * min(sc, 0.5), snow);
  }
  tSnow = snow; tLeaf = 0.0;
#ifndef FAR_TERRAIN
  { // the edges of the run, sprayed on the snow in blue: half a metre broad under the skis and 2.2 m further off, and never thinner than two pixels, so that they still lead the eye from far away and from the air
    float e = texture2D(tGroom, uv).b; if (e > -7.0) { float half_ = max(mix(0.45, 1.1, smoothstep(6.0, 45.0, dist)), pix * 1.1), mist = 0.10 + 0.05 * (1.0 - smoothstep(10.0, 90.0, dist)), a = 1.0 - smoothstep(half_ - mist, half_ + mist, abs(e - 1.8));
      a *= (0.80 + 0.35 * worn) * min(1.0, 0.6 + 0.4 * (1.1 / half_)); col = mix(col, vec3(0.0, 0.045, 0.62) * (0.8 + 0.5 * nB.r), clamp(a, 0.0, 0.97) * snow); tSnow *= 1.0 - a; tRough = mix(tRough, 0.95, a); }
  }
  tLeaf = green * (1.0 - snow) * (1.0 - rock) * (1.0 - road) * (1.0 - wet) * (1.0 - forest0);
#endif
  lmSky = max(lmSky, 0.7 * (1.0 - smoothstep(0.35, 0.7, nW.y))) * max(ao, 0.6); // the baked value belongs to the foot of a wall; its face sees half the sky
  diffuseColor.rgb = col;
}`;

// Light passing through snow just beyond the shadow edge, and single crystals catching the sun as you move.
const TERRAIN_GLOW = /* glsl */ `
// what the sunlit wall across the valley throws back onto steep rock in the shade
totalEmissiveRadiance += diffuseColor.rgb * uLightCol * 0.045 * smoothstep(0.1, 0.5, uLightDir.y) * (1.0 - 0.7 * lmSun) * (1.0 - smoothstep(0.35, 0.75, tN.y));
// and sun coming through the grass, as through the blades that stand on it
totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 1.05, 0.55) * uLightCol * lmSun * tLeaf * (0.04 + 0.15 * smoothstep(0.15, 1.0, dot(unit(vWPos - cameraPosition), uLightDir)));
if (tSnow > 0.01) {
  float nl = dot(tN, uLightDir);
  totalEmissiveRadiance += uLightCol * vec3(0.016, 0.030, 0.052) * tSnow * (0.25 + 0.75 * lmSun) * smoothstep(-0.55, 0.05, nl) * smoothstep(0.85, 0.05, nl);
  if (tDist < 60.0 && lmSun > 0.2 && nl > 0.0) {
    float lod = exp2(ceil(log2(max(length(dFdx(vWPos)), 0.002)))); ivec2 c = ivec2(floor(vWPos.xz / lod)); vec4 r = texelFetch(uNoise, c & 255, 0);
    vec3 hv = uLightDir + unit(cameraPosition - vWPos), facet = unit(vec3(r.x - 0.5, 0.55, r.y - 0.5));
    float gl = smoothstep(0.9965, 0.9995, dot(facet, hv) * inversesqrt(max(dot(hv, hv), 1e-4)));
    totalEmissiveRadiance += uLightCol * gl * step(0.72, r.z) * tSnow * nl * 0.8 * (1.0 - smoothstep(20.0, 60.0, tDist));
  }
}`;
