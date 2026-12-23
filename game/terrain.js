// The heightfield: CPU sampling for physics, and a chunked-LOD GPU mesh displaced from a height texture.
import * as THREE from 'three';
import { shared, patchLit } from './lighting.js';

const CHUNK = 128; // metres
const LOD_CELLS = [64, 32, 16, 8, 4]; // quads per chunk side at each LOD
const LOD_DIST = [260, 620, 1400, 3200, Infinity];

export class Terrain {
  constructor(data, renderer) {
    const { meta } = data;
    this.n = meta.n; this.cell = meta.cell; this.size = meta.size;
    this.h = data.heights; this.min = meta.min; this.max = meta.max;
    this.far = data.far; this.farN = meta.farN; this.farCell = meta.farCell;
    this.snowLine = 1560;
    this.renderer = renderer;
    this.group = new THREE.Group();
    this._buildTextures(data);
    this._buildMesh();
    this._buildFar();
    this._buildLightmapper();
  }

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

  /** 0..1 snow cover for physics and effects; mirrors the shader without its noise. */
  snowAt(x, z, y) {
    const t = (y - (this.snowLine - 60)) / 150;
    return t < 0 ? 0 : t > 1 ? 1 : t;
  }

  inside(x, z, margin = 0) { return x > margin && z > margin && x < this.size - margin && z < this.size - margin; }

  _buildTextures(data) {
    const n = this.n, h = this.h, gl = this.renderer;
    const maxAniso = gl.capabilities.getMaxAnisotropy();
    this.tHeight = new THREE.DataTexture(h, n, n, THREE.RedFormat, THREE.FloatType);
    this.tHeight.magFilter = this.tHeight.minFilter = THREE.NearestFilter; this.tHeight.needsUpdate = true;
    this.tFar = new THREE.DataTexture(this.far, this.farN, this.farN, THREE.RedFormat, THREE.FloatType);
    this.tFar.magFilter = this.tFar.minFilter = THREE.NearestFilter; this.tFar.needsUpdate = true;

    // normal map (x,z of the unit normal) and per-chunk height bounds
    const nrm = new Uint8Array(n * n * 2), inv = 1 / (2 * this.cell);
    const cpc = CHUNK / this.cell, nc = n / cpc;
    this.chunksPerSide = nc;
    this.chunkMin = new Float32Array(nc * nc).fill(1e9); this.chunkMax = new Float32Array(nc * nc).fill(-1e9);
    for (let r = 0; r < n; r++) {
      const r0 = r > 0 ? r - 1 : r, r1 = r < n - 1 ? r + 1 : r, cr = (r / cpc) | 0;
      for (let c = 0; c < n; c++) {
        const i = r * n + c, c0 = c > 0 ? c - 1 : c, c1 = c < n - 1 ? c + 1 : c;
        const dx = (h[r * n + c1] - h[r * n + c0]) * inv, dz = (h[r1 * n + c] - h[r0 * n + c]) * inv;
        const l = 1 / Math.sqrt(dx * dx + dz * dz + 1);
        nrm[i * 2] = (-dx * l * 0.5 + 0.5) * 255; nrm[i * 2 + 1] = (-dz * l * 0.5 + 0.5) * 255;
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

  canopyAt(x, z) {
    const i = Math.min(1023, Math.max(0, (x / this.size * 1024) | 0)), j = Math.min(1023, Math.max(0, (z / this.size * 1024) | 0));
    return this.coverPx[(j * 1024 + i) * 4] / 255;
  }

  _buildMesh() {
    this.uniforms = {
      tHeight: { value: this.tHeight }, tNormal: { value: this.tNormal }, tAlbedo: { value: this.tAlbedo }, tLines: { value: this.tLines }, tCover: { value: this.tCover },
      uTexel: { value: this.cell }, uN: { value: this.n }, uTreeFar: { value: 2600 },
    };
    const mat = new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 });
    patchLit(mat, {
      key: 'terrain', uniforms: this.uniforms,
      vertexPars: /* glsl */ `
        uniform highp sampler2D tHeight; uniform float uTexel; uniform float uN;
        attribute vec3 aOff; // chunk x, z, cell size
        float hAt(vec2 w){ vec2 t = clamp(w / uTexel - 0.5, vec2(0.0), vec2(uN - 1.001)); ivec2 i = ivec2(t); vec2 f = t - vec2(i);
          float a = texelFetch(tHeight, i, 0).r, b = texelFetch(tHeight, i + ivec2(1,0), 0).r, c = texelFetch(tHeight, i + ivec2(0,1), 0).r, d = texelFetch(tHeight, i + ivec2(1,1), 0).r;
          return mix(mix(a, b, f.x), mix(c, d, f.x), f.y); }`,
      vertex: /* glsl */ `
        { vec2 w = position.xz * ${CHUNK.toFixed(1)} + aOff.xy; transformed = vec3(w.x, hAt(w) + position.y * (6.0 + aOff.z * 5.0), w.y); }`,
      fragmentPars: /* glsl */ `
        uniform sampler2D tNormal, tAlbedo, tLines, tCover; uniform float uTreeFar;
        vec3 tN; float tRough; float tSnow;`,
      fragmentColor: TERRAIN_FRAG,
      fragmentRough: 'roughnessFactor = tRough;',
      fragmentNormal: 'normal = normalize( mat3( viewMatrix ) * tN );',
    });
    this.material = mat;
    this.lods = LOD_CELLS.map((cells) => {
      const g = new THREE.InstancedBufferGeometry();
      const { pos, idx } = gridWithSkirt(cells);
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(pos.length).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
      g.setIndex(new THREE.BufferAttribute(idx, 1));
      const off = new THREE.InstancedBufferAttribute(new Float32Array(this.chunksPerSide ** 2 * 3), 3); off.setUsage(THREE.DynamicDrawUsage);
      g.setAttribute('aOff', off); g.instanceCount = 0;
      const mesh = new THREE.Mesh(g, mat); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false;
      this.group.add(mesh);
      return { g, off, cell: CHUNK / cells };
    });
    this._frustum = new THREE.Frustum(); this._pm = new THREE.Matrix4(); this._box = new THREE.Box3();
  }

  /** Pick a LOD per chunk and fill the instance buffers. */
  update(camera) {
    const nc = this.chunksPerSide, cam = camera.position;
    this._frustum.setFromProjectionMatrix(this._pm.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse));
    const counts = this.lods.map(() => 0), box = this._box;
    for (let j = 0; j < nc; j++) {
      for (let i = 0; i < nc; i++) {
        const ci = j * nc + i, x0 = i * CHUNK, z0 = j * CHUNK;
        box.min.set(x0, this.chunkMin[ci] - 20, z0); box.max.set(x0 + CHUNK, this.chunkMax[ci] + 2, z0 + CHUNK);
        if (!this._frustum.intersectsBox(box)) continue;
        const d = Math.sqrt(box.distanceToPoint(cam) ** 2);
        let l = 0; while (d > LOD_DIST[l]) l++;
        const o = counts[l]++ * 3, a = this.lods[l].off.array;
        a[o] = x0; a[o + 1] = z0; a[o + 2] = this.lods[l].cell;
      }
    }
    this.lods.forEach((lod, l) => { lod.g.instanceCount = counts[l]; lod.off.needsUpdate = true; });
  }

  /** Low-detail surrounding mountains (64 m), so the valley sits in its real skyline. */
  _buildFar() {
    const n = this.farN, cell = this.farCell, half = (n * cell) / 2, c0 = this.size / 2 - half;
    const g = new THREE.PlaneGeometry(n * cell, n * cell, n - 1, n - 1); g.rotateX(-Math.PI / 2);
    const p = g.attributes.position, col = new Float32Array(p.count * 3);
    for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) {
      const i = r * n + c; p.setXYZ(i, c0 + (c + 0.5) * cell, this.far[i], c0 + (r + 0.5) * cell);
    }
    g.computeVertexNormals();
    const nm = g.attributes.normal;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i), slope = 1 - nm.getY(i), rnd = (Math.sin(i * 12.9898) * 43758.5453) % 1;
      const snow = THREE.MathUtils.smoothstep(y + rnd * 120 + nm.getZ(i) * -160, this.snowLine - 80, this.snowLine + 160) * (1 - THREE.MathUtils.smoothstep(slope, 0.38, 0.6));
      const forest = (1 - THREE.MathUtils.smoothstep(y, 1700, 2000)) * THREE.MathUtils.smoothstep(slope, 0.03, 0.12) * (1 - THREE.MathUtils.smoothstep(slope, 0.3, 0.45));
      const rock = THREE.MathUtils.smoothstep(slope, 0.25, 0.42);
      let r = 0.16, gg = 0.24, b = 0.09;
      r = THREE.MathUtils.lerp(r, 0.05, forest * 0.8); gg = THREE.MathUtils.lerp(gg, 0.085, forest * 0.8); b = THREE.MathUtils.lerp(b, 0.045, forest * 0.8);
      r = THREE.MathUtils.lerp(r, 0.36, rock); gg = THREE.MathUtils.lerp(gg, 0.35, rock); b = THREE.MathUtils.lerp(b, 0.34, rock);
      r = THREE.MathUtils.lerp(r, 0.86, snow); gg = THREE.MathUtils.lerp(gg, 0.89, snow); b = THREE.MathUtils.lerp(b, 0.93, snow);
      col[i * 3] = r; col[i * 3 + 1] = gg; col[i * 3 + 2] = b;
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, metalness: 0 });
    const size = this.size;
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vFarPos;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFarPos = position;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vFarPos;')
        .replace('#include <map_fragment>', `if ( vFarPos.x > 40.0 && vFarPos.z > 40.0 && vFarPos.x < ${(size - 40).toFixed(1)} && vFarPos.z < ${(size - 40).toFixed(1)} ) discard;`);
    };
    this.farMesh = new THREE.Mesh(g, mat); this.farMesh.matrixAutoUpdate = false; this.farMesh.frustumCulled = false;
    this.group.add(this.farMesh);
  }

  _buildLightmapper() {
    const res = 2048;
    this.lightTarget = new THREE.WebGLRenderTarget(res, res, { depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    this.lightTarget.texture.colorSpace = THREE.NoColorSpace;
    shared.uLightmap.value = this.lightTarget.texture; shared.uWorldSize.value = this.size;
    this._lmMat = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false,
      uniforms: { tH: { value: this.tHeight }, tFar: { value: this.tFar }, uSun: { value: new THREE.Vector3() }, uSize: { value: this.size }, uN: { value: this.n }, uFarN: { value: this.farN }, uFarCell: { value: this.farCell } },
      vertexShader: 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: /* glsl */ `
        precision highp float; precision highp sampler2D;
        uniform sampler2D tH, tFar; uniform vec3 uSun; uniform float uSize, uN, uFarN, uFarCell;
        in vec2 vUv; out vec4 outColor;
        float nearH(vec2 w){ ivec2 i = ivec2(clamp(w / uSize * uN, vec2(0.0), vec2(uN - 1.0))); return texelFetch(tH, i, 0).r; }
        float farH(vec2 w){ vec2 t = clamp((w - uSize * 0.5) / uFarCell + uFarN * 0.5 - 0.5, vec2(0.0), vec2(uFarN - 1.001)); ivec2 i = ivec2(t); vec2 f = t - vec2(i);
          return mix(mix(texelFetch(tFar, i, 0).r, texelFetch(tFar, i + ivec2(1,0), 0).r, f.x), mix(texelFetch(tFar, i + ivec2(0,1), 0).r, texelFetch(tFar, i + ivec2(1,1), 0).r, f.x), f.y); }
        float H(vec2 w){ return (w.x > 0.0 && w.y > 0.0 && w.x < uSize && w.y < uSize) ? nearH(w) : farH(w); }
        void main(){
          vec2 w = vUv * uSize; float h0 = nearH(w) + 1.2;
          // sun: soft shadow march towards the light
          float vis = 1.0;
          if (uSun.y > 0.0) {
            vec2 d = normalize(uSun.xz); float rise = uSun.y / max(length(uSun.xz), 1e-4); float t = 5.0;
            for (int i = 0; i < 110; i++) { float c = (h0 + t * rise - H(w + d * t)) / t; vis = min(vis, c * 22.0 + 0.55); t += max(4.0, t * 0.055); if (vis <= 0.0) break; }
          } else vis = 0.0;
          // sky: horizon in 12 directions
          float sky = 0.0;
          for (int a = 0; a < 12; a++) { float ang = float(a) * 0.5236 + 0.2; vec2 d = vec2(cos(ang), sin(ang)); float m = 0.0; float t = 8.0;
            for (int i = 0; i < 12; i++) { m = max(m, (H(w + d * t) - h0) / t); t *= 1.75; }
            sky += 1.0 - m / sqrt(1.0 + m * m); }
          outColor = vec4(clamp(vis, 0.0, 1.0), clamp(sky / 12.0, 0.0, 1.0), 0.0, 1.0);
        }`,
    });
    this._lmScene = new THREE.Scene(); this._lmCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this._lmScene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this._lmMat));
  }

  /** Re-bake terrain shadows for a new sun direction. */
  bakeLight(sunDir) {
    this._lmMat.uniforms.uSun.value.copy(sunDir);
    const r = this.renderer, prev = r.getRenderTarget();
    r.setRenderTarget(this.lightTarget); r.render(this._lmScene, this._lmCam); r.setRenderTarget(prev);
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

const TERRAIN_FRAG = /* glsl */ `
{
  vec2 uv = vWPos.xz / uWorldSize;
  float dist = distance(vWPos, cameraPosition);
  vec2 nrg = texture2D(tNormal, uv).rg * 2.0 - 1.0;
  vec3 nW = normalize(vec3(nrg.x, sqrt(max(1.0 - dot(nrg, nrg), 0.0004)), nrg.y));
  vec3 alb = texture2D(tAlbedo, uv).rgb;
  vec4 lines = texture2D(tLines, uv);
  vec3 cov = texture2D(tCover, uv).rgb;
  float slope = 1.0 - nW.y;
  float nLo = fbm(vWPos.xz / 300.0), nMid = fbm(vWPos.xz / 30.0), nHi = fbm(vWPos.xz / 3.0), nFine = fbm(vWPos.xz * 2.5);
  float nearF = 1.0 - smoothstep(30.0, 260.0, dist);
  float midF = 1.0 - smoothstep(200.0, 1800.0, dist);

  // --- ground from the aerial photo, with close-up detail added back in
  float lum = dot(alb, vec3(0.3, 0.55, 0.15));
  vec3 col = mix(vec3(lum), alb, 1.25) * (0.86 + 0.28 * nMid);
  float green = smoothstep(0.0, 0.06, alb.g - max(alb.r, alb.b) * 0.97);
  col *= mix(1.0, 0.72 + 0.56 * nFine, nearF * 0.8);
  col = mix(col, col * vec3(1.08, 1.0, 0.72), green * (nHi - 0.4) * 0.9 * midF);

  // --- rock on steep ground: banded limestone. Noise is sampled across the face (not from above) so walls are not smeared.
  float rock = smoothstep(0.27, 0.44, slope + (nMid - 0.5) * 0.14);
  vec2 tw = nW.xz * nW.xz + 1e-4; tw /= tw.x + tw.y;                 // which way the wall faces: blend two side-on projections
  vec2 fa = vec2(vWPos.z, vWPos.y), fb = vec2(vWPos.x, vWPos.y);
  float rHi = tw.x * fbm(fa / 3.0) + tw.y * fbm(fb / 3.0);
  float rFine = tw.x * fbm(fa * 2.5) + tw.y * fbm(fb * 2.5);
  float rMid = tw.x * fbm(fa / 24.0) + tw.y * fbm(fb / 24.0);
  float strata = fbm(vec2((vWPos.x + vWPos.z) / 130.0, vWPos.y / 7.0 + nLo * 5.0));
  float ledge = smoothstep(0.42, 0.5, fbm(vec2((vWPos.x - vWPos.z) / 60.0, vWPos.y / 2.2)));
  float streak = tw.x * fbm(vec2(vWPos.z / 2.2, vWPos.y / 55.0)) + tw.y * fbm(vec2(vWPos.x / 2.2, vWPos.y / 55.0));
  vec3 rockCol = mix(vec3(0.10, 0.098, 0.095), vec3(0.29, 0.265, 0.23), strata * 0.7 + rMid * 0.3);
  rockCol *= (0.7 + 0.45 * streak) * (0.8 + 0.3 * ledge) * mix(1.0, 0.7 + 0.6 * rHi, midF) * mix(1.0, 0.8 + 0.4 * rFine, nearF);
  rockCol = mix(rockCol, rockCol * vec3(1.15, 0.98, 0.78), smoothstep(0.5, 0.75, rMid) * 0.55);
  rockCol = mix(rockCol, rockCol * (0.55 + lum * 1.5), 0.35);
  col = mix(col, rockCol, rock);
  nHi = mix(nHi, rHi, rock); nFine = mix(nFine, rFine, rock);

  // --- forest floor near, canopy colour far (where individual trees are no longer drawn)
  float forest = smoothstep(0.15, 0.75, cov.r);
  col = mix(col, vec3(0.055, 0.062, 0.04) * (0.6 + 0.9 * nHi), forest * 0.8 * (1.0 - rock * 0.6));
  float farForest = forest * smoothstep(uTreeFar * 0.72, uTreeFar, dist);
  col = mix(col, vec3(0.02, 0.036, 0.021) * (0.55 + 0.9 * nMid + 0.5 * cov.b), farForest);

  // --- roads, tracks, rails
  float road = smoothstep(0.2, 0.7, lines.r);
  col = mix(col, vec3(0.19, 0.19, 0.2) * (0.8 + 0.4 * nFine), road * 0.92);
  col = mix(col, vec3(0.11, 0.1, 0.1), smoothstep(0.3, 0.9, lines.b) * 0.8);
  float wet = smoothstep(0.1, 0.8, lines.g);
  col = mix(col, vec3(0.09, 0.11, 0.11), wet * 0.75);

  // --- snow
  float sl = uSnowLine + (nLo - 0.5) * 320.0 + (nMid - 0.5) * 70.0 + nW.z * 130.0;
  float snow = smoothstep(sl - 60.0, sl + 80.0, vWPos.y);
  snow = max(snow, smoothstep(sl - 230.0, sl - 20.0, vWPos.y) * smoothstep(0.58, 0.8, nMid + nHi * 0.25) * 0.85); // patchy below the line
  snow *= 1.0 - smoothstep(0.40, 0.60, slope + (nHi - 0.5) * 0.12);
  snow *= 1.0 - forest * 0.9 * (1.0 - smoothstep(1800.0, 2050.0, vWPos.y));
  snow *= 1.0 - road * 0.85 * (1.0 - smoothstep(1350.0, 1600.0, vWPos.y));
  snow *= 1.0 - wet * 0.9;
  snow = clamp(snow, 0.0, 1.0);
  vec3 snowCol = vec3(0.88, 0.905, 0.94) * (0.95 + 0.05 * nHi);
  col = mix(col, snowCol, snow);
  tSnow = snow;

  // --- small-scale relief
  float bump = mix(nFine * 0.05 + nHi * 0.06, nHi * 0.9 + nFine * 0.18, rock) * (1.0 - snow) + snow * (nHi * 0.10 + nMid * 0.25 + nFine * 0.012);
  bump = mix(bump, nMid * 1.4 + nHi * 0.5, farForest);
  bump *= mix(0.25, 1.0, nearF);
  vec3 dpx = dFdx(vWPos), dpy = dFdy(vWPos); float bx = dFdx(bump), by = dFdy(bump);
  vec3 r1 = cross(dpy, nW), r2 = cross(nW, dpx); float det = dot(dpx, r1);
  vec3 grad = sign(det) * (bx * r1 + by * r2);
  // seen exactly edge-on, or very close up, det and grad both reach zero: normalising that gives NaN, which bloom smears over the whole frame
  vec3 tB = abs(det) * nW - grad * (1.0 - smoothstep(600.0, 3000.0, dist) * 0.7); float tL = dot(tB, tB);
  tN = tL > 1e-24 ? tB * inversesqrt(tL) : nW;

  float glint = step(0.93, texture2D(uNoise, vWPos.xz * 0.21).b) * snow * nearF;
  tRough = mix(mix(0.93, 0.86, rock), 0.62, snow); tRough = mix(tRough, 0.22, max(wet * 0.8, glint));
  diffuseColor.rgb = col;
}`;
