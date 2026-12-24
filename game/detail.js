// Tiling close-up materials (limestone, snow, turf) and general-purpose noise, drawn on the GPU at load so they cost no download.
import * as THREE from 'three';

const COMMON = /* glsl */ `
  precision highp float; precision highp int; in vec2 vUv; out vec4 o;
  uvec2 pcg(uvec2 v){ v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v; }
  vec2 h2(ivec2 i, ivec2 per, int s){ i = ivec2(mod(vec2(i), vec2(per))); return vec2(pcg(uvec2(i.x + s * 7919, i.y + s * 104729))) / 4294967295.0; }
  float gn(vec2 p, ivec2 per, int s){ // gradient noise that repeats every per cells, about -1..1
    ivec2 i = ivec2(floor(p)); vec2 f = fract(p), u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    #define G(a) dot(h2(i + a, per, s) * 2.0 - 1.0, f - vec2(a))
    return mix(mix(G(ivec2(0,0)), G(ivec2(1,0)), u.x), mix(G(ivec2(0,1)), G(ivec2(1,1)), u.x), u.y) * 1.5; }
  float fb(vec2 uv, ivec2 per, int oct, int s){ float a = 0.5, r = 0.0; for (int k = 0; k < oct; k++){ r += a * gn(uv * vec2(per), per, s + k); per *= 2; a *= 0.5; } return r; }
  // pebbles: height and distance to the nearest edge of each cell
  vec2 facets(vec2 uv, ivec2 per, int s, float tilt){ vec2 p = uv * vec2(per); ivec2 i = ivec2(floor(p)); float d1 = 9.0, d2 = 9.0, h = 0.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++){ ivec2 c = i + ivec2(x, y); vec2 r = h2(c, per, s), q = p - (vec2(c) + r); float d = dot(q, q);
      if (d < d1){ d2 = d1; d1 = d; vec2 t = h2(c, per, s + 9); h = t.x + dot(q, vec2(t.x, t.y) - 0.5) * tilt; } else if (d < d2) d2 = d; }
    return vec2(h, sqrt(d2) - sqrt(d1)); }
  // broken faces: the outermost of many randomly leaning planes, so edges are sharp but nothing is outlined
  float chisel(vec2 uv, ivec2 per, int s, float lean){ vec2 p = uv * vec2(per); ivec2 i = ivec2(floor(p)); float h = -9.0;
    for (int y = -2; y <= 2; y++) for (int x = -2; x <= 2; x++){ ivec2 c = i + ivec2(x, y); vec2 r = h2(c, per, s), t = h2(c, per, s + 9), q = p - (vec2(c) + r);
      h = max(h, t.x * 0.6 + dot(q, (h2(c, per, s + 5) - 0.5) * lean) - dot(q, q) * 0.42); }
    return h; }
  float ridge(float n, float w){ return 1.0 - smoothstep(0.0, w, abs(n)); }`;

// height in r, masks in g and b
const ROCK = /* glsl */ `
  // horizontal beds of uneven thickness; returns which bed, and how far up it (0..1)
  vec2 bed(float v, float n, int s){ float x = fract(v) * n, i = floor(x), lo = 0.0, hi = 1.0;
    #define B(k) ((k) + 0.75 * (h2(ivec2(int(k), 3), ivec2(int(n), 9), s).x - 0.5))
    if (x < B(i)) i -= 1.0; else if (x >= B(i + 1.0)) i += 1.0;
    return vec2(mod(i, n), clamp((x - B(i)) / (B(i + 1.0) - B(i)), 0.0, 1.0)); }
  void main(){
    vec2 uv = vUv, w = vec2(fb(uv, ivec2(3, 4), 4, 1), fb(uv, ivec2(3, 5), 4, 5));
    float jag = fb(uv, ivec2(14, 9), 4, 7), dip = w.y * 0.055 + jag * 0.016;
    vec2 b1 = bed(uv.y + dip, 6.0, 11), b2 = bed(uv.y + dip * 0.8 + w.x * 0.01, 17.0, 13);
    float r1 = h2(ivec2(int(b1.x), 1), ivec2(6, 9), 21).x, r2 = h2(ivec2(int(b2.x), 1), ivec2(17, 9), 22).x;
    float m1 = smoothstep(-0.12, 0.25, fb(uv, ivec2(4, 5), 3, 31) + 0.05), m2 = smoothstep(-0.05, 0.3, fb(uv, ivec2(5, 6), 3, 37));
    // each bed leans out towards its top, then steps back: this is what makes ledges and overhangs
    float beds = m1 * (r1 * 0.55 + b1.y * 0.35 - 0.3 * smoothstep(0.10, 0.0, b1.y)) + m2 * 0.38 * (r2 * 0.5 + b2.y * 0.3 - 0.35 * smoothstep(0.16, 0.0, b2.y));
    vec2 sh = vec2(floor(r1 * 6.0) / 6.0, 0.0), wu = uv + w * vec2(0.03, 0.05);
    float f1 = chisel(wu + sh, ivec2(9, 4), 41, 2.4), f2 = chisel(wu + sh + w.yx * 0.02, ivec2(26, 13), 43, 2.2), f3 = chisel(uv + w * 0.05, ivec2(61, 38), 47, 2.0);
    // joints: near-vertical fractures that stop at bed boundaries
    vec2 ju = uv + vec2(w.x * 0.05 + jag * 0.02 + sh.x + 0.02 * r2, 0.0); float jm = smoothstep(-0.15, 0.3, gn(uv * vec2(7, 6), ivec2(7, 6), 52));
    float crack = ridge(gn(ju * vec2(13, 2), ivec2(13, 2), 51), 0.09) * jm;
    float grain = fb(uv + w * 0.02, ivec2(18, 14), 6, 61);
    float h = beds + f1 * 1.15 + f2 * 0.46 + f3 * 0.15 + grain * 0.34 - 0.22 * crack;
    // water stains run straight down, start at ledges and fade out
    float st = fb(uv + vec2(w.x * 0.012, 0.0), ivec2(22, 1), 4, 71) + 0.5 * gn((uv + vec2(w.x * 0.02, 0.0)) * vec2(60, 2), ivec2(60, 2), 75);
    st = smoothstep(0.02, 0.5, st + 0.35 * fb(uv, ivec2(3, 2), 3, 77));
    o = vec4(h, st, 0.0, 1.0); }`;
const SNOW = /* glsl */ `
  void main(){
    vec2 uv = vUv, w = vec2(fb(uv, ivec2(4, 4), 4, 1), fb(uv, ivec2(4, 5), 4, 5));
    vec2 p = uv + w * vec2(0.05, 0.035);
    float r = gn(p * vec2(5, 21), ivec2(5, 21), 9), drift = fb(uv, ivec2(4, 9), 3, 13);
    float rip = 1.0 - abs(gn(p * vec2(4, 17), ivec2(4, 17), 17)) * 1.6;               // sharp-crested wind ripples
    float h = drift * 0.9 + (0.32 * rip + 0.22 * r) * smoothstep(-0.25, 0.3, fb(uv, ivec2(5, 6), 3, 23)) + 0.07 * fb(p, ivec2(40, 90), 3, 27) + 0.02 * fb(uv, ivec2(160, 160), 2, 33);
    o = vec4(h, h2(ivec2(vUv * 512.0), ivec2(512), 91).x, 0.0, 1.0); }`;
const TURF = /* glsl */ `
  // short tufts: small dabs of stretched noise in several directions; the shears are whole numbers so the tile still repeats
  float blades(vec2 uv, ivec2 a, ivec2 b, int s){ vec2 q = vec2(dot(uv, vec2(a)), dot(uv, vec2(b))); return max(0.0, gn(q, ivec2(512), s)); }
  void main(){
    vec2 uv = vUv; float cl = fb(uv, ivec2(9, 9), 4, 3);
    float h = max(max(blades(uv, ivec2(83, 31), ivec2(-11, 29), 11), blades(uv, ivec2(67, -56), ivec2(20, 24), 17)), max(blades(uv, ivec2(17, 90), ivec2(31, -6), 23), blades(uv, ivec2(-94, 43), ivec2(13, 28), 29)));
    h = h * 0.42 + cl * 0.75 + 0.30 * fb(uv, ivec2(34, 34), 4, 41);
    vec2 g1 = facets(uv, ivec2(40, 40), 51, 0.3), g2 = facets(uv + 0.37, ivec2(90, 90), 53, 0.3);
    float peb = max(smoothstep(0.0, 0.45, g1.y) * (0.4 + 0.6 * g1.x) * step(0.45, g1.x), smoothstep(0.0, 0.4, g2.y) * 0.55 * (0.4 + 0.6 * g2.x));
    o = vec4(h, peb, 0.0, 1.0); }`;
const FBM = /* glsl */ `
  void main(){ vec2 uv = vUv;
    o = 0.5 + vec4(fb(uv, ivec2(64), 4, 1) * 0.62, fb(uv, ivec2(16), 6, 11) * 0.72, fb(uv, ivec2(16), 6, 23) * 0.72, 0.30 - 0.9 * abs(fb(uv, ivec2(8), 6, 37))); }`;
// The turf seen from above is laid blade by blade: tone, how much of straw or earth it is, and height. t runs along a blade, s across it.
const BLADE_VERT = /* glsl */ `
  precision highp float; in vec4 aAt, aHow, aLook; out vec2 vS; out vec3 vLook; out float vH;
  void main(){ float t = position.y, a = aHow.x + aHow.w * t * t, len = aHow.y; vec2 d = vec2(cos(a), sin(a));
    vec2 q = aAt.xy + d * len * t + vec2(-d.y, d.x) * position.x * aHow.z * (aLook.z > 1.5 ? sqrt(max(sin(3.1416 * clamp(t * 0.94 + 0.03, 0.0, 1.0)), 0.0)) : 1.0 - 0.8 * t * t);
    vH = aAt.z + aAt.w * t * (1.9 - 1.1 * t); vS = vec2(position.x, t); vLook = aLook.xyz; gl_Position = vec4(q * 2.0 - 1.0, 0.9 - vH * 6.0, 1.0); }`;
const BLADE_FRAG = /* glsl */ `
  precision highp float; in vec2 vS; in vec3 vLook; in float vH; out vec4 o;
  void main(){ float leaf = step(1.5, vLook.z), rib = smoothstep(0.30, 0.0, abs(vS.x)), tone = vLook.x * (0.50 + 0.62 * vS.y) * (1.0 + 0.16 * vS.x) * mix(1.0 - 0.16 * rib, 1.0 + 0.20 * rib, leaf);
    if (leaf > 0.5) tone *= 1.0 + 0.35 * smoothstep(0.07, 0.0, abs(vS.y - 0.52 + 0.28 * abs(vS.x))); // the pale chevron of a clover leaf
    o = vec4(tone, vLook.y, vH, 1.0); }`;
const EARTH = /* glsl */ `
  void main(){ float n = fb(vUv, ivec2(24), 4, 5), m = smoothstep(0.0, 0.3, fb(vUv, ivec2(7), 3, 9)); vec2 g = facets(vUv, ivec2(60), 13, 0.4); // crumbs of soil, moss between them
    o = vec4(mix(0.10 + 0.10 * g.x * smoothstep(0.0, 0.3, g.y) + 0.12 * n, 0.24 + 0.2 * n, m), 1.0 - m * 0.75, -0.012 + 0.006 * n, 1.0); }`;
// tone (0.5 is the average), straw or earth, slope
const SWARD_PACK = /* glsl */ `
  uniform sampler2D tH; uniform float uTexel, uTile;
  void main(){ vec2 e = vec2(uTexel, 0.0); vec4 c = textureLod(tH, vUv, 1.0);
    vec2 n = vec2(textureLod(tH, vUv + e.xy, 1.0).b - textureLod(tH, vUv - e.xy, 1.0).b, textureLod(tH, vUv + e.yx, 1.0).b - textureLod(tH, vUv - e.yx, 1.0).b) / (2.0 * uTexel * uTile); n /= sqrt(1.0 + dot(n, n));
    float sunk = c.b - textureLod(tH, vUv, 5.0).b, mean = max(textureLod(tH, vUv, 11.0).r, 0.05);
    o = vec4(clamp(0.5 * c.r / mean * clamp(1.0 + sunk * 14.0, 0.45, 1.35), 0.0, 1.0), clamp(c.g, 0.0, 1.0), n * 0.5 + 0.5); }`;
export const SWARD_TILE = 1.6; // metres
/** What lies in one tile. lush: long blades and clover, some earth showing; otherwise short turf with last year's straw pressed into it. */
function swardBlades(lush) {
  let seed = lush ? 5 : 6; const R = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, at = [], how = [], look = [], M = SWARD_TILE;
  const put = (x, y, z, rise, a, len, w, bend, tone, dry, kind) => { // lengths in metres; whatever crosses the border is laid again on the far side
    for (const ox of [-1, 0, 1]) for (const oy of [-1, 0, 1]) { const px = x + ox, py = y + oy, r = len / M; if (px < -r || py < -r || px > 1 + r || py > 1 + r) continue; at.push(px, py, z, rise); how.push(a, len / M, w / M, bend); look.push(tone, dry, kind, 0); }
  };
  for (let i = 0; i < (lush ? 2100 : 3000); i++) { // tufts: blades fanning out of one root
    const x = R(), y = R(), n = 4 + R() * (lush ? 8 : 7), own = 0.42 + 0.30 * R(), old = R() < (lush ? 0.10 : 0.22), a0 = R() * 6.283;
    for (let k = 0; k < n; k++) { const long = (lush ? 0.055 + 0.11 * R() : 0.022 + 0.040 * R()); put(x + (R() - 0.5) * 0.012, y + (R() - 0.5) * 0.012, 0, long * (0.25 + 0.5 * R()), a0 + k * 2.4 + R(), long, lush ? 0.0024 + 0.0018 * R() : 0.0017 + 0.0013 * R(), (R() - 0.5) * 1.6, own * (0.75 + 0.5 * R()) * (old ? 1.35 : 1), old || R() < 0.05 ? 0.75 + 0.25 * R() : R() * 0.12, 0); }
  }
  for (let i = 0; i < (lush ? 330 : 420); i++) { const x = R(), y = R(), a = R() * 6.283, s = (lush ? 0.013 : 0.009) * (0.7 + 0.7 * R()), z = lush ? 0.02 + 0.045 * R() : 0.012 * R(), own = 0.40 + 0.22 * R(); for (let k = 0; k < 3; k++) put(x, y, z, 0.002, a + k * 2.094, s, s * 0.46, 0, own, 0, 2); }
  for (let i = 0; i < (lush ? 26 : 55); i++) { const x = R(), y = R(), a = R() * 6.283, s = 0.035 + 0.04 * R(), n = 6 + R() * 4; for (let k = 0; k < n; k++) put(x, y, 0.004, 0.012, a + k * 6.283 / n + R() * 0.3, s * (0.7 + 0.5 * R()), s * 0.14, 0.2, 0.40 + 0.16 * R(), 0.06, 2); } // rosettes of plantain and dandelion
  for (let i = 0; i < (lush ? 420 : 1500); i++) put(R(), R(), lush ? 0.004 : 0.008 * R(), 0.004, R() * 6.283, 0.03 + 0.10 * R(), 0.0014 + 0.0012 * R(), (R() - 0.5) * 0.5, 0.62 + 0.42 * R(), 1, 0); // straw
  return { at, how, look };
}
// height -> tangent-plane slope (rg), cavity: raised edges light, recesses dark (b), mask (a)
const PACK = /* glsl */ `
  uniform sampler2D tH; uniform float uSlope, uCav, uTexel;
  void main(){ vec2 e = vec2(uTexel, 0.0); vec4 c = texture(tH, vUv);
    float dx = texture(tH, vUv + e.xy).r - texture(tH, vUv - e.xy).r, dy = texture(tH, vUv + e.yx).r - texture(tH, vUv - e.yx).r;
    vec2 n = vec2(dx, dy) * uSlope; n /= sqrt(1.0 + dot(n, n));
    float cav = c.r - (textureLod(tH, vUv, 4.0).r + textureLod(tH, vUv, 5.5).r) * 0.5;
    o = vec4(n * 0.5 + 0.5, clamp(0.5 + cav * uCav, 0.0, 1.0), c.g); }`;

export class DetailTextures {
  constructor(renderer) {
    this.renderer = renderer;
    const aniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    const target = (size) => {
      const t = new THREE.WebGLRenderTarget(size, size, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      t.texture.anisotropy = aniso; return t;
    };
    this.targets = { fbm: target(1024), rock: target(1024), snow: target(512), turf: target(1024), lush: target(1024), short: target(1024) };
    this.fbm = this.targets.fbm.texture; this.rock = this.targets.rock.texture; this.snow = this.targets.snow.texture; this.turf = this.targets.turf.texture; this.lush = this.targets.lush.texture; this.short = this.targets.short.texture;
    this.bake();
  }
  /** Draw all textures. Also needed after the browser has dropped and restored the graphics context. */
  bake() {
    const r = this.renderer, prev = r.getRenderTarget(), scene = new THREE.Scene(), cam = new THREE.Camera(), quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)); quad.frustumCulled = false; scene.add(quad);
    const draw = (frag, target, uniforms = {}) => {
      quad.material = new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms, vertexShader: 'out vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: COMMON + frag });
      r.setRenderTarget(target); r.render(scene, cam); quad.material.dispose();
    };
    draw(FBM, this.targets.fbm);
    for (const [name, frag, slope, cav] of [['rock', ROCK, 22, 0.9], ['snow', SNOW, 9, 1.0], ['turf', TURF, 6, 1.1]]) {
      const size = this.targets[name].width;
      const h = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      draw(frag, h); draw(PACK, this.targets[name], { tH: { value: h.texture }, uSlope: { value: slope }, uCav: { value: cav }, uTexel: { value: 1 / size } });
      h.dispose();
    }
    const strip = new THREE.InstancedBufferGeometry(), S = 5, vs = [], ix = []; for (let i = 0; i <= S; i++) vs.push(-0.5, i / S, 0, 0.5, i / S, 0); for (let i = 0; i < S; i++) ix.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    strip.setAttribute('position', new THREE.Float32BufferAttribute(vs, 3)); strip.setIndex(ix);
    const blades = new THREE.Mesh(strip, new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, side: THREE.DoubleSide, vertexShader: BLADE_VERT, fragmentShader: BLADE_FRAG })); blades.frustumCulled = false; const lay = new THREE.Scene(); lay.add(blades);
    for (const name of ['lush', 'short']) {
      const b = swardBlades(name === 'lush'), h = new THREE.WebGLRenderTarget(2048, 2048, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      for (const [k, a] of [['aAt', b.at], ['aHow', b.how], ['aLook', b.look]]) strip.setAttribute(k, new THREE.InstancedBufferAttribute(new Float32Array(a), 4)); strip.instanceCount = b.at.length / 4;
      draw(EARTH, h); const clear = r.autoClear; r.setRenderTarget(h); r.autoClear = false; r.clearDepth(); r.render(lay, cam); r.autoClear = clear;
      draw(SWARD_PACK, this.targets[name], { tH: { value: h.texture }, uTexel: { value: 1 / 1024 }, uTile: { value: SWARD_TILE } }); h.dispose(); strip.dispose();
    }
    blades.material.dispose(); quad.geometry.dispose(); r.setRenderTarget(prev);
  }
}
