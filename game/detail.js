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
  // blades: thin ridges of stretched noise in several directions; the shears are whole numbers so the tile still repeats
  float blades(vec2 uv, ivec2 a, ivec2 b, int s){ vec2 q = vec2(dot(uv, vec2(a)), dot(uv, vec2(b))); float n = gn(q, ivec2(512), s); return pow(max(0.0, 1.0 - abs(n) * 1.9), 3.0) * (0.55 + 0.45 * gn(q * 0.5 + 9.5, ivec2(256), s + 1)); }
  void main(){
    vec2 uv = vUv; float cl = fb(uv, ivec2(9, 9), 4, 3);
    float h = max(max(blades(uv, ivec2(58, 21), ivec2(-4, 11), 11), blades(uv, ivec2(47, -39), ivec2(8, 10), 17)), max(blades(uv, ivec2(12, 63), ivec2(12, -2), 23), blades(uv, ivec2(-66, 30), ivec2(5, 12), 29)));
    h = h * 0.55 + cl * 0.9 + 0.12 * fb(uv, ivec2(70, 70), 3, 41);
    vec2 g1 = facets(uv, ivec2(40, 40), 51, 0.3), g2 = facets(uv + 0.37, ivec2(90, 90), 53, 0.3);
    float peb = max(smoothstep(0.0, 0.45, g1.y) * (0.4 + 0.6 * g1.x) * step(0.45, g1.x), smoothstep(0.0, 0.4, g2.y) * 0.55 * (0.4 + 0.6 * g2.x));
    o = vec4(h, peb, 0.0, 1.0); }`;
const FBM = /* glsl */ `
  void main(){ vec2 uv = vUv;
    o = 0.5 + vec4(fb(uv, ivec2(64), 4, 1) * 0.62, fb(uv, ivec2(16), 6, 11) * 0.72, fb(uv, ivec2(16), 6, 23) * 0.72, 0.30 - 0.9 * abs(fb(uv, ivec2(8), 6, 37))); }`;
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
    this.targets = { fbm: target(1024), rock: target(1024), snow: target(512), turf: target(1024) };
    this.fbm = this.targets.fbm.texture; this.rock = this.targets.rock.texture; this.snow = this.targets.snow.texture; this.turf = this.targets.turf.texture;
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
    for (const [name, frag, slope, cav] of [['rock', ROCK, 22, 0.9], ['snow', SNOW, 9, 1.0], ['turf', TURF, 9, 0.9]]) {
      const size = this.targets[name].width;
      const h = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping });
      draw(frag, h); draw(PACK, this.targets[name], { tH: { value: h.texture }, uSlope: { value: slope }, uCav: { value: cav }, uTexel: { value: 1 / size } });
      h.dispose();
    }
    quad.geometry.dispose(); r.setRenderTarget(prev);
  }
}
