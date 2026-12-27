// The meadow round the camera: single blades close by, drawn tufts further out, and flowers with real petals among them.
// Everything grows in square tiles. A tile holds only random numbers; the shader finds the ground, the kind of field and the weather for each plant,
// so all that is sent per frame is which tiles can be seen, nearest first.
import * as THREE from 'three';
import { shared, patchLit } from './lighting.js';
import { MEADOW_GLSL, PALETTE_GLSL } from './meadow.js';
import { makeTuftTexture, TUFT_ATLAS } from './foliage.js';

const BLADE_TILE = 2.6, BLADES = 2300, FAR_BLADES = 620, FLOWER_TILE = 4, FLOWERS = 52, TUFT_TILE = 8, TUFTS = 300; // tile sizes in metres and plants per tile
const PLOT = 4096, APRON = 6; // the map of house walls: 1 at the wall, 0 this many metres off
const rand = (seed) => () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;

const PARS = /* glsl */ `
uniform highp sampler2D tHeight; uniform sampler2D tNormal, tAlbedo, tLines, tCover, tPlot, tGroom, uFbm, uNoise; uniform float uTexel, uN, uSnowLine, uReach; uniform vec3 uFocus, uWind; uniform vec2 uDrift;
attribute vec2 aTile; attribute vec4 aSeed; varying vec4 vTint;
${MEADOW_GLSL}
/** Height of the ground and its rise per metre along x and z. */
vec3 groundAt(vec2 w){ vec2 t = clamp(w / uTexel - 0.5, vec2(0.0), vec2(uN - 1.001)); ivec2 i = ivec2(t); vec2 f = t - vec2(i);
  float a = texelFetch(tHeight, i, 0).r, b = texelFetch(tHeight, i + ivec2(1, 0), 0).r, c = texelFetch(tHeight, i + ivec2(0, 1), 0).r, d = texelFetch(tHeight, i + ivec2(1, 1), 0).r;
  return vec3(mix(mix(a, b, f.x), mix(c, d, f.x), f.y), vec2(mix(b - a, d - c, f.y), mix(c - a, d - b, f.x)) / uTexel); }
vec4 dice(vec2 tile, vec2 s){ return texelFetch(uNoise, (ivec2(tile) * ivec2(37, 61) + ivec2(s * 255.0)) & 255, 0); }
struct Lay { vec3 g, n; vec4 nB; Sward s; float grow, melt, worn; }; // ground, its normal, what grows, how well (0: nothing)
Lay lay(vec2 w){
  Lay L; L.g = groundAt(w); vec2 uv = w / (uTexel * uN); L.n = normalize(vec3(-L.g.y, 1.0, -L.g.z));
  vec3 alb = textureLod(tAlbedo, uv, 0.0).rgb, broad = textureLod(tAlbedo, uv, 4.0).rgb, li = textureLod(tLines, uv, 0.0).rgb, cov = textureLod(tCover, uv, 0.0).rgb; vec2 sk = w + L.g.x * vec2(0.36, -0.23);
  vec4 nA = textureLod(uFbm, sk / 4400.0, 0.0); L.nB = textureLod(uFbm, sk / 410.0, 0.0); L.worn = textureLod(uFbm, w / 105.0, 0.0).b;
  L.s = sward(w, L.g.x, L.n.y, alb, broad, li, textureLod(tLines, uv, 3.6).g, cov, nA, L.nB, L.worn, 0.0);
  vec2 lying = snowOn(L.g.x, L.n.z, nA, L.nB, L.worn, uSnowLine, 0.0); L.melt = lying.y; float house = textureLod(tPlot, uv, 0.0).r;
  L.grow = smoothstep(0.25, 0.75, L.s.grass) * smoothstep(0.24, 0.13, li.r) * smoothstep(0.40, 0.15, max(li.g, li.b)) * (1.0 - 0.75 * smoothstep(0.15, 0.6, cov.r)) * smoothstep(0.62, 0.76, L.n.y) * smoothstep(0.30, 0.05, lying.x) * smoothstep(0.93, 0.80, house);
  L.grow *= 1.0 - smoothstep(-0.5, 1.0, textureLod(tGroom, uv, 0.0).r) * smoothstep(uSnowLine - 185.0, uSnowLine - 120.0, L.g.x); // the pistes are snowed over further down
  L.s.tall = mix(L.s.tall, 0.13, L.melt); L.s.dry = max(L.s.dry, L.melt * 0.9); L.s.color = mix(L.s.color, vec3(0.120, 0.098, 0.052), L.melt * 0.5); return L; }
/** Wind at a plant of height 1: waves that travel over the field, and the small quiver of each plant. */
vec2 windAt(vec2 w, float own){ float gust = textureLod(uFbm, (w - uDrift) / 160.0, 0.0).g, v = min(uWind.z, 14.0); return uWind.xy * (0.10 + (0.10 + 0.055 * v) * smoothstep(0.32, 0.72, gust)) + vec2(sin(uTime * (2.1 + own) + own * 40.0 + w.x), cos(uTime * (1.7 + own) + own * 60.0 + w.y)) * (0.025 + 0.004 * v); }
/** Plants give way to the rider: which way, and how much. */
vec3 partAt(vec3 p){ vec2 d = p.xz - uFocus.xz; float l = length(d); return vec3(d / max(l, 0.05), smoothstep(0.95, 0.15, l) * smoothstep(1.5, 0.4, abs(p.y - uFocus.y))); }
#define LIGHT(n) { vec3 n_ = n; objectNormal = n_ * inversesqrt(max(dot(n_, n_), 1e-4)); vNormal = normalize(normalMatrix * objectNormal); }
`;
const GONE = 'transformed = vec3(cameraPosition.x, -1e4, cameraPosition.z);';
/** Sun and sky coming through leaves that stand between the eye and the light. vTint.a: how much of it. */
const THROUGH = 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 1.05, 0.55) * uLightCol * lmSun * vTint.a * (0.05 + 0.24 * smoothstep(0.15, 1.0, dot(unit(vWPos - cameraPosition), uLightDir)));';

const BLADE = /* glsl */ `
#define ROOM(d) (mix(1.0, 0.13, smoothstep(2.5, uReach * 0.62, d)) * smoothstep(uReach, uReach * 0.80, d))
{ vec4 r = dice(aTile, aTuft); vec2 w = (aTile + fract(aTuft + r.xy)) * ${BLADE_TILE.toFixed(1)}; float d = distance(w, cameraPosition.xz); Lay L; float keep = 0.0;
  if (aRank < ROOM(d)) { L = lay(w); d = distance(vec3(w.x, L.g.x, w.y), cameraPosition); keep = smoothstep(0.0, 0.10, ROOM(d) - aRank) * smoothstep(0.0, 0.4, L.grow - 0.25 * r.z) * smoothstep(0.35, 1.0, d); }
  if (keep <= 0.0) { ${GONE} } else {
    float t = position.y, own = aSeed.x, a = aSeed.y * 6.2832, tall = L.s.tall, h = keep * mix(0.040, 0.46, tall) * (0.50 + 0.70 * own) * (0.8 + 0.4 * r.w), lean = (0.25 + 0.75 * aSeed.z) * mix(1.25, 0.8, tall);
    vec2 dir = vec2(cos(a), sin(a)), side = vec2(-dir.y, dir.x), root = w + dir * (0.012 + 0.10 * aSeed.w * (0.5 + tall)); float y = L.g.x + dot(L.g.yz, root - w) - 0.012; vec3 part = partAt(vec3(root.x, y, root.y));
    vec2 bend = (dir * lean * 0.75 + windAt(w, r.z) * (0.4 + 0.9 * tall)) * t * t * h + part.xy * part.z * t * max(h, 0.10); float wide = mix(0.0017, 0.0032, aSeed.w) * (0.8 + 0.5 * tall) * (1.0 + d * 0.22) * min(keep * 2.0, 1.0);
    transformed = vec3(root.x + bend.x, y + h * t * (1.0 - 0.22 * lean * t) * (1.0 - 0.72 * part.z), root.y + bend.y) + vec3(side.x, 0.0, side.y) * position.x * wide * (1.0 - 0.75 * t * t);
    float old = step(1.0 - (0.06 + 0.42 * L.s.dry), fract(own * 7.3 + r.z)); vec3 c = mix(L.s.color * (0.78 + 0.44 * aSeed.z) * mix(vec3(1.0), vec3(1.22, 1.06, 0.62), 0.5 * r.w * t), STRAW * (0.7 + 0.6 * own), old * 0.85);
    vTint = vec4(c * mix(mix(0.42, 1.62, sqrt(t)), 1.12, smoothstep(uReach * 0.35, uReach, d)), 0.35 + 0.65 * t); LIGHT(L.n + vec3(dir.x, 0.0, dir.y) * 0.35 * t + vec3(side.x, 0.0, side.y) * position.x * 0.35) } }`;

const TUFT_SIZE = [[0.62, 0.66], [0.66, 0.58], [0.42, 0.25], [0.56, 0.56], [0.62, 0.62], [0.44, 0.26], [0.95, 0.58], [0.60, 0.86]]; // metres, as drawn in the atlas
const TUFT = /* glsl */ `
#define THIN(d) mix(1.0, 0.22, smoothstep(9.0, uReach * 0.9, d))
{ const vec2 SIZE[8] = vec2[8](${TUFT_SIZE.map(([a, b]) => `vec2(${a.toFixed(2)}, ${b.toFixed(2)})`).join(', ')});
  vec4 r = dice(aTile, aSeed.xy); vec2 w = (aTile + fract(aSeed.xy + r.xy)) * ${TUFT_TILE.toFixed(1)}; float d = distance(w, cameraPosition.xz), keep = 0.0; Lay L; int kind = 0; float rose = 0.0;
  if (d < uReach && aRank < THIN(d)) { L = lay(w); d = distance(vec3(w.x, L.g.x, w.y), cameraPosition); keep = smoothstep(0.0, 0.08, THIN(d) - aRank) * smoothstep(uReach, uReach * 0.72, d + r.z * uReach * 0.14) * smoothstep(1.6, 4.2, d) * smoothstep(0.2, 0.6, L.grow); }
  float tall = L.s.tall, pick = r.z;
  if (keep > 0.0) {
    rose = smoothstep(1330.0, 1430.0, L.g.x) * smoothstep(0.60, 0.68, L.nB.a) * smoothstep(0.98, 0.90, L.n.y + (L.nB.g - 0.5) * 0.10) * (1.0 - L.melt); rose *= step(r.w, 0.80 * rose * smoothstep(0.46, 0.60, textureLod(uFbm, w / 26.0, 0.0).g)); // low bushes in clumps, thinning out at the edge of the patch
    if (rose > 0.3) { kind = 6; keep *= 0.7 + 0.5 * aSeed.z; }
    else if (L.s.wet > 0.42 && pick < 0.55) { kind = 4; keep *= 0.55 + 0.45 * tall; }
    else if (tall > 0.40) { kind = pick < 0.40 ? 0 : pick < 0.72 ? 1 : pick < 0.72 + 0.20 * bloomDensity(L.nB, L.worn, tall, 0.0) ? 3 : pick > 0.965 && L.g.x < 1300.0 ? 7 : 0; keep *= 0.45 + 0.65 * tall; }
    else { kind = pick < 0.35 + 0.5 * L.s.dry ? 5 : 2; keep *= smoothstep(0.03, 0.30, tall) * step(pick, 0.25 + 2.0 * tall) * 1.15; } }
  if (keep <= 0.02) { ${GONE} vUv2 = vec4(0.0); vTint = vec4(0.0); } else {
    vec2 size = SIZE[kind] * (kind == 6 ? 0.42 + 0.34 * aSeed.w : 0.80 + 0.45 * aSeed.w) * vec2(0.6 + 0.4 * keep, keep) * vec2(1.0 + d * 0.012, 1.0); float a = aSeed.z * 6.2832, t = position.y; vec2 side = vec2(cos(a), sin(a)), eye = cameraPosition.xz - w; eye /= max(length(eye), 0.1);
    float down = smoothstep(0.35, 0.95, (cameraPosition.y - L.g.x) / max(d, 0.5)) * (kind == 6 ? 0.2 : 1.0); side = normalize(mix(side, vec2(-eye.y, eye.x) * sign(dot(side, vec2(-eye.y, eye.x)) + 1e-4), 0.35 + 0.4 * down)); // seen from above a tuft lies back, so it never shrinks to a line
    float y = L.g.x + dot(L.g.yz, side) * position.x * size.x * 0.5 - 0.02; vec3 part = partAt(vec3(w.x, y, w.y)); vec2 bend = windAt(w, r.w) * t * t * size.y * (kind == 6 ? 0.15 : 1.0) - eye * down * 0.8 * t * size.y + part.xy * part.z * t * 0.4;
    transformed = vec3(w.x + bend.x, y + t * size.y * (1.0 - 0.45 * down) * (1.0 - 0.7 * part.z), w.y + bend.y) + vec3(side.x, 0.0, side.y) * position.x * size.x * 0.5;
    vUv2 = vec4((float(kind & 3) + 0.5 + position.x * (r.w > 0.5 ? 0.49 : -0.49)) * 0.25, (float(kind >> 2) + 0.01 + 0.98 * t) * 0.5, smoothstep(12.0, uReach, d), kind == 7 ? 1.0 : 0.0);
    vTint = vec4(L.s.color * (0.86 + 0.28 * aSeed.x), 0.8 - 0.6 * smoothstep(10.0, uReach, d)); if (kind == 6) vTint = vec4(mix(vec3(0.036, 0.062, 0.024), vec3(0.066, 0.088, 0.034), aSeed.x) * (0.35 + 0.85 * t), 0.3); // dark in the heart, light on top
    vBloom = kind == 6 ? mix(mix(vec3(0.150, 0.016, 0.030), vec3(0.200, 0.036, 0.058), r.z), vec3(0.085, 0.050, 0.032), smoothstep(5.0, 24.0, d)) * (0.45 + 0.65 * t) : kind == 7 ? vec3(0.72, 0.73, 0.66) : bloomColor(bloomKind(aSeed.x, L.g.x, tall, L.s.wet, 0.0, L.nB)); LIGHT(L.n + vec3(eye.x, 0.0, eye.y) * 0.15) } }`;
const TUFT_COLOR = /* glsl */ `
{ vec4 s = texture2D(tTuft, vUv2.xy); vec2 a = dFdx(vUv2.xy) * vec2(${TUFT_ATLAS.map((v) => v.toFixed(1)).join(', ')}), b = dFdy(vUv2.xy) * vec2(${TUFT_ATLAS.map((v) => v.toFixed(1)).join(', ')}); float lod = clamp(0.5 * log2(max(max(dot(a, a), dot(b, b)), 1e-6)), 0.0, 6.0);
  if (s.a * (1.0 + 0.24 * lod) < 0.42) discard; float tone = mix(0.25 + 1.75 * s.r, 1.0, max(vUv2.z * 0.75, min(lod * 0.10, 0.5)));
  diffuseColor.rgb = mix(mix(vTint.rgb, STRAW, clamp(s.g * 1.2 - 0.1, 0.0, 0.8)) * tone, vBloom * (0.40 + 0.85 * s.r), smoothstep(0.52, 0.88, s.b)); }`;

const FLOWER = /* glsl */ `
{ vec4 r = dice(aTile, aSeed.xy); vec2 w = (aTile + fract(aSeed.xy + r.xy)) * ${FLOWER_TILE.toFixed(1)}; float d = distance(w, cameraPosition.xz), keep = 0.0; Lay L; int k = 0;
  if (d < uReach) { L = lay(w); d = distance(vec3(w.x, L.g.x, w.y), cameraPosition); k = bloomKind(r.w, L.g.x, L.s.tall, L.s.wet, L.melt, L.nB);
    keep = step(r.z, bloomDensity(L.nB, L.worn, L.s.tall, L.melt)) * smoothstep(uReach, uReach * 0.75, d + aSeed.x * uReach * 0.2) * smoothstep(0.4, 0.9, L.grow) * smoothstep(0.35, 0.8, d); }
  if (keep <= 0.0) { ${GONE} vPetal = vec4(0.0); vTint = vec4(0.0); } else {
    float tall = L.s.tall, own = aSeed.z, stand = mix(0.045, 0.46, tall) * (0.75 + 0.45 * own), size, high; bool low = tall < 0.3;
    if (k == 0) { size = 0.0165; high = max(stand * 1.12, 0.09); } else if (k == 1) { size = low ? 0.0145 : 0.024; high = low ? 0.055 + 0.03 * own : stand * 1.10; } else if (k == 2) { size = 0.0215; high = low ? 0.05 + 0.08 * own : stand * 0.7; }
    else if (k == 3) { size = 0.0150; high = max(stand * 0.82, 0.07); } else if (k == 4) { size = 0.0165; high = max(stand, 0.13); } else if (k == 5) { size = 0.0205; high = 0.032; } else { size = 0.0170; high = 0.055 + 0.025 * own; }
    size *= (0.85 + 0.35 * aSeed.w) * (1.0 + d * 0.075); high *= keep; float a = aSeed.y * 6.2832; vec2 dir = vec2(cos(a), sin(a)); float y = L.g.x - 0.01; vec3 part = partAt(vec3(w.x, y, w.y)); vec2 bend = (dir * 0.22 + windAt(w, r.z) * 0.9) * high + part.xy * part.z * high;
    vec3 top = vec3(w.x + bend.x, y + high * (1.0 - 0.7 * part.z), w.y + bend.y), up = normalize(vec3(dir.x * 0.42 + uLightDir.x * 0.25, 1.0, dir.y * 0.42 + uLightDir.z * 0.25)); if (k == 4) up = normalize(vec3(dir.x, 0.45, dir.y));
    vec3 e1 = normalize(cross(up, vec3(0.31, 0.12, 0.94))), e2 = cross(up, e1); vPetal = vec4(position.xy, float(k), aSeed.w); vec3 n = up;
    if (position.z > 0.5) { // the stem, a thread that faces the camera
      vec2 eye = cameraPosition.xz - w; eye /= max(length(eye), 0.1); float t = position.y; transformed = mix(vec3(w.x, y, w.y), top, t) - vec3(bend.x, 0.0, bend.y) * t * (1.0 - t) * 0.5 + vec3(-eye.y, 0.0, eye.x) * position.x * (0.0013 + 0.00035 * d) * (k == 6 ? 2.2 : 1.0);
      vPetal.z = -1.0; vTint = vec4(k == 6 ? vec3(0.42, 0.36, 0.46) : L.s.color * 1.25, 0.6); n = L.n;
    } else { float q = length(position.xy), R = q, H = 0.0; vec2 o = position.xy / max(q, 1e-3);
      if (k == 0) H = 0.42 * q * q; else if (k == 1) H = 0.10 - 0.16 * q * q; else if (k == 2) H = 0.30 * (1.0 - q * q); else if (k == 3) { R = 0.95 * sin(q * 2.6); H = 1.0 * cos(q * 2.6); }
      else if (k == 4) { R = 0.72 * sqrt(min(q * 1.9, 1.0)) + 0.42 * max(q - 0.6, 0.0); H = 1.75 * q; } else if (k == 5) { R = q < 0.67 ? 0.20 + 0.30 * q : 0.40 + 1.85 * (q - 0.67); H = q < 0.67 ? 1.7 * q : 1.14; } else { R = 0.24 + 0.52 * sin(min(q * 1.9, 1.7)); H = 2.4 * q; }
      transformed = top + ((e1 * o.x + e2 * o.y) * R + up * H) * size * keep; n = normalize(up + (e1 * o.x + e2 * o.y) * (k == 3 ? 1.6 * q : k == 4 || k == 6 ? 0.8 : -0.25)); vTint = vec4(vec3(1.0), 0.75); }
    LIGHT(n + vec3(0.0, 0.4, 0.0)) } }`;
const FLOWER_COLOR = /* glsl */ `
if (vPetal.z < -0.5) diffuseColor.rgb = vTint.rgb; else {
  int k = int(vPetal.z + 0.5); float r = length(vPetal.xy), a = atan(vPetal.y, vPetal.x + 1e-5), own = vPetal.w; vec3 c = bloomColor(k);
  if (k == 0) { float p = abs(cos(a * 2.5)); if (r > 0.74 + 0.26 * sqrt(p)) discard; c *= 0.72 + 0.42 * r - 0.25 * smoothstep(0.25, 0.0, p) * smoothstep(0.3, 0.8, r); c = mix(vec3(0.42, 0.40, 0.03) * (0.7 + 0.6 * abs(cos(a * 7.0))), c, smoothstep(0.24, 0.32, r)); }
  else if (k == 1) { float p = abs(cos(a * 8.0)); if (r > 0.88 + 0.12 * p || (r > 0.42 && p < 0.42 * r - 0.10)) discard; c *= 0.74 + 0.28 * p; c = mix(vec3(0.80, 0.47, 0.02) * (0.75 + 0.35 * abs(cos(a * 6.0 + r * 30.0))), c, smoothstep(0.30, 0.36, r)); }
  else if (k == 2) { float p = 0.5 + 0.5 * cos(a * 21.0 + r * 11.0); if (r > 0.84 + 0.16 * p) discard; c = mix(vec3(0.70, 0.30, 0.0), c, smoothstep(0.0, 0.7, r)) * (0.62 + 0.48 * p); }
  else if (k == 3) { float p = 0.5 + 0.5 * cos(a * 8.0) * cos(r * 17.0); c = mix(mix(c, vec3(0.62, 0.36, 0.46), 0.45 * p), vec3(0.08, 0.14, 0.03), smoothstep(0.88, 0.98, r)) * (0.60 + 0.65 * p); }
  else if (k == 4) { float p = abs(cos(a * 2.5)); if (r > 0.80 + 0.20 * p) discard; c = mix(c, vec3(0.40, 0.33, 0.74), 0.5 * r) * (0.80 + 0.35 * abs(cos(a * 5.0))); }
  else if (k == 5) { float p = abs(cos(a * 2.5)); if (r > 0.70 + 0.30 * pow(p, 0.7)) discard; c = mix(c, vec3(0.05, 0.12, 0.62), smoothstep(0.75, 1.0, r)) * (0.75 + 0.45 * p); c = mix(vec3(0.10, 0.16, 0.12), c, smoothstep(0.05, 0.5, r)); }
  else { float p = abs(cos(a * 3.0)); if (r > 0.76 + 0.24 * sqrt(p)) discard; c = own > 0.55 ? vec3(0.80, 0.78, 0.80) : c; c = mix(vec3(0.72, 0.36, 0.03), c, smoothstep(0.10, 0.42, r)) * (0.72 + 0.34 * p); }
  diffuseColor.rgb = c * (gl_FrontFacing ? 1.0 : 0.82); }`;

export class Grass {
  constructor(terrain, houses) {
    this.terrain = terrain; this.group = new THREE.Group(); this._ball = new THREE.Sphere(); this._time = 0; const u = terrain.uniforms;
    this.uniforms = { tHeight: u.tHeight, tNormal: u.tNormal, tAlbedo: u.tAlbedo, tLines: u.tLines, tCover: u.tCover, tGroom: u.tGroom, uTexel: u.uTexel, uN: u.uN, uDrift: u.uDrift, uWind: terrain.wind, tPlot: { value: this._plot(houses) } };
    for (const k of ['uFocus', 'uFbm', 'uNoise', 'uSnowLine', 'uLightDir']) this.uniforms[k] = shared[k];
    const R = rand(11), blade = { position: [], aTuft: [], aSeed: [], aRank: [] }, bi = [];
    for (let b = 0, tx = 0, ty = 0; b < BLADES; b++) { // in tufts of seven; whoever comes first in the list is the last to go with distance
      if (b % 7 === 0) { tx = R(); ty = R(); } const seed = [R(), R(), R(), R()], o = blade.aRank.length;
      for (const [x, y] of [[-1, 0], [1, 0], [-1, 0.5], [1, 0.5], [0, 1]]) { blade.position.push(x, y, 0); blade.aTuft.push(tx, ty); blade.aSeed.push(...seed); blade.aRank.push(b / BLADES); } bi.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4);
    }
    const flower = { position: [], aSeed: [] }, fi = [], SEG = 10;
    for (let f = 0; f < FLOWERS; f++) {
      const seed = [R(), R(), R(), R()], o = flower.position.length / 3, put = (x, y, z) => { flower.position.push(x, y, z); flower.aSeed.push(...seed); }; put(0, 0, 0);
      for (let ring = 1; ring < 4; ring++) for (let i = 0; i < SEG; i++) { const a = i / SEG * Math.PI * 2; put(Math.cos(a) * ring / 3, Math.sin(a) * ring / 3, 0); const p = o + 1 + (ring - 1) * SEG, j = (i + 1) % SEG; if (ring === 1) fi.push(o, p + j, p + i); else fi.push(p - SEG + i, p - SEG + j, p + i, p - SEG + j, p + j, p + i); }
      const s = o + 1 + 3 * SEG; for (let i = 0; i < 3; i++) { put(-1, i / 2, 1); put(1, i / 2, 1); if (i) fi.push(s + i * 2 - 2, s + i * 2 - 1, s + i * 2, s + i * 2 - 1, s + i * 2 + 1, s + i * 2); }
    }
    const tuft = { position: [], aSeed: [], aRank: [] }, ti = []; for (let t = 0; t < TUFTS; t++) { const seed = [R(), R(), R(), R()], o = t * 4; for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) { tuft.position.push(x, y, 0); tuft.aSeed.push(...seed); tuft.aRank.push(t / TUFTS); } ti.push(o, o + 1, o + 2, o, o + 2, o + 3); }
    const blades = this._material('blade', 'attribute vec2 aTuft; attribute float aRank;', BLADE, '', 'diffuseColor.rgb = vTint.rgb;'), near = this._bed(blade, bi, blades, BLADE_TILE), far = this._bed(blade, bi.slice(0, FAR_BLADES * 9), blades, BLADE_TILE);
    this.beds = [near, far,
      this._bed(tuft, ti, this._material('tuft', 'attribute float aRank; varying vec4 vUv2; varying vec3 vBloom;', TUFT, 'uniform sampler2D tTuft; varying vec4 vUv2; varying vec3 vBloom;', TUFT_COLOR, { tTuft: { value: makeTuftTexture() } }), TUFT_TILE),
      this._bed(flower, fi, this._material('flower', 'uniform vec3 uLightDir; varying vec4 vPetal;', FLOWER, 'varying vec4 vPetal;', FLOWER_COLOR), FLOWER_TILE)];
    this.setQuality({});
  }

  /** How far each kind of plant is drawn. `meadow` is 1 at medium quality. */
  setQuality({ meadow = 1 }) { const [near, far, tufts, flowers] = this.beds; near.reach = 4.2 * meadow; far.reach = far.material.reach.value = 11 * meadow; tufts.reach = tufts.material.reach.value = 46 * meadow; flowers.reach = flowers.material.reach.value = 13 * meadow; for (const b of this.beds) this._ring(b); }

  _material(key, pars, vertex, fragmentPars, fragmentColor, uniforms) {
    const reach = { value: 10 }, m = patchLit(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
      key: 'meadow-' + key, uniforms: { ...this.uniforms, ...uniforms, uReach: reach }, vertexPars: PARS + pars, vertex, fragmentPars: PALETTE_GLSL + 'varying vec4 vTint;' + fragmentPars, fragmentColor, fragmentNormal: 'normal = unit(vNormal);', fragmentEmissive: THROUGH });
    m.reach = reach; return m;
  }

  /** One draw: a tile of plants, and the list of tiles it is laid on. */
  _bed(attrs, index, material, tile) {
    const g = new THREE.InstancedBufferGeometry(), n = attrs.position.length / 3; for (const k in attrs) { const size = attrs[k].length / n; attrs[k] = attrs[k].isBufferAttribute ? attrs[k] : new THREE.Float32BufferAttribute(attrs[k], size); g.setAttribute(k, attrs[k]); }
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(n * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(index); g.instanceCount = 0;
    const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = -7.5; this.group.add(mesh); return { g, mesh, material, tile, reach: 0, ring: null, off: null };
  }

  /** The tiles within reach of a tile, nearest first. */
  _ring(bed) {
    const r = Math.ceil(bed.reach / bed.tile) + 1, list = []; for (let j = -r; j <= r; j++) for (let i = -r; i <= r; i++) if (Math.hypot(Math.max(0, Math.abs(i) - 1), Math.max(0, Math.abs(j) - 1)) * bed.tile < bed.reach) list.push([i, j]);
    list.sort((a, b) => Math.hypot(...a) - Math.hypot(...b)); bed.ring = new Int16Array(list.flat()); if (bed.off) bed.g.dispose(); // three remembers how many instances the first buffer held
    bed.off = new THREE.InstancedBufferAttribute(new Float32Array(list.length * 2), 2).setUsage(THREE.DynamicDrawUsage); bed.g.setAttribute('aTile', bed.off); bed.g.instanceCount = 0;
  }

  /** How close the nearest house wall is, so that nothing grows through its floor or the slabs round it. */
  _plot(houses) {
    this.plot = new Uint8Array(PLOT * PLOT); const t = (this.tPlot = new THREE.DataTexture(this.plot, PLOT, PLOT, THREE.RedFormat)); t.magFilter = t.minFilter = THREE.LinearFilter; this.keepBare(houses); return t;
  }
  /** Nothing grows on these: [x, z, cos, sin, half length, half width] each. */
  keepBare(boxes) {
    const n = PLOT, k = this.terrain.size / n, a = this.plot; this.tPlot.needsUpdate = true;
    for (const [x, z, c, s, w, d] of boxes) {
      const r = Math.hypot(w, d) + APRON, i0 = Math.max(0, Math.floor((x - r) / k)), i1 = Math.min(n - 1, Math.ceil((x + r) / k)), j1 = Math.min(n - 1, Math.ceil((z + r) / k));
      for (let j = Math.max(0, Math.floor((z - r) / k)); j <= j1; j++) for (let i = i0; i <= i1; i++) { const px = (i + 0.5) * k - x, pz = (j + 0.5) * k - z, v = 255 * (1 - Math.hypot(Math.max(0, Math.abs(px * c + pz * s) - w), Math.max(0, Math.abs(pz * c - px * s) - d)) / APRON); if (v > a[j * n + i]) a[j * n + i] = v; }
    }
  }

  update(camera, frustum) {
    const T = this.terrain, cam = camera.position, now = shared.uTime.value, dt = Math.min(0.1, Math.max(0, now - this._time)), wind = T.wind.value, drift = T.uniforms.uDrift.value, go = dt * (1.5 + wind.z * 0.8); this._time = now;
    drift.set((drift.x + wind.x * go) % 160, (drift.y + wind.y * go) % 160);
    const above = T.inside(cam.x, cam.z, 60) ? cam.y - T.height(cam.x, cam.z) : 1e9, ball = this._ball, [near, far] = this.beds;
    for (const bed of this.beds) {
      const { ring, tile, reach, off, g } = bed, a = off.array, ci = Math.floor(cam.x / tile), cj = Math.floor(cam.z / tile); let n = 0;
      if (above < reach) for (let k = 0; k < ring.length; k += 2) {
        const i = ci + ring[k], j = cj + ring[k + 1], x = (i + 0.5) * tile, z = (j + 0.5) * tile, y = T.height(x, z), close = Math.hypot(x - cam.x, y - cam.y, z - cam.z); if (y > T.snowLine + 330) continue;
        if (bed === near ? close > reach : close > reach + tile * 0.71 || bed === far && close <= near.reach) continue;
        ball.center.set(x, y + 0.3, z); ball.radius = tile * 0.71 + 0.5; if (!frustum.intersectsSphere(ball)) continue;
        a[n++] = i; a[n++] = j;
      }
      g.instanceCount = n / 2; bed.mesh.visible = n > 0; if (n) { off.clearUpdateRanges(); off.addUpdateRange(0, n); off.needsUpdate = true; }
    }
  }
}
