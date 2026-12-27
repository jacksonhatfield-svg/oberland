// The water of a cave: pools and canals that lie black and level in a passage, streams that run down one, and falls that
// come out of the dark into a chamber. It is the valley's water (game/water.js) carried underground: the same noise moving
// with the current, the same lace of foam, the same falling veils. Only the light differs: the lamp on the helmet, and
// where a site has one, a thread of daylight from far above.
import * as THREE from 'three';
import { shared } from '../lighting.js';
import { LAMP_GLSL, wallPoint } from './rock.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t;
const smooth = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const RINGS = 14, FALLS = 2, HALF = 22, BOX = 5; // rings alive at once, falls a cave may have, points up each side of a section, metres of air kept full of spray round the eye
const G = 9.81, VT = 34; // gravity, and the terminal speed of a falling curtain of water
const SHAFT = 0.03; // a site names the colour of its daylight as a colour; this much of it is light, to an eye wide open in the dark
const COLS = [-1, -0.82, -0.6, -0.3, 0, 0.3, 0.6, 0.82, 1]; // across a surface, bank to bank; one more beyond each bank goes into the rock
const fallTime = (h) => VT / G * Math.acosh(Math.exp(Math.min(30, G * h / (VT * VT))));
const attr = (g, name, list, size) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(list), size));

// The daylight that finds its way down: a dim pool of light round one point, with no shadows.
const LIGHT = /* glsl */ `
  ${LAMP_GLSL}
  uniform vec3 uShaftPos, uShaftCol; uniform float uShaftR, uTime;
  uniform vec4 uFallTop[${FALLS}], uFallFoot[${FALLS}]; // top with half the width, foot with the power
  vec3 shaft(vec3 p) { vec3 d = p - uShaftPos; return uShaftCol * exp(-dot(d, d) / (uShaftR * uShaftR)); }
  const vec3 WHITE = vec3(0.88, 0.915, 0.94);`;

// --- the surface of pools, canals and streams
const SURF_VERT = /* glsl */ `
  attribute vec4 aFlow, aBody, aFoot; attribute float aEnd; varying vec3 vPos, vView; varying vec4 vFlow, vBody, vFoot; varying float vEnd;
  void main() { vPos = position; vFlow = aFlow; vBody = aBody; vFoot = aFoot; vEnd = aEnd; vec4 mv = viewMatrix * vec4(position, 1.0); vView = mv.xyz; gl_Position = projectionMatrix * mv; }`;

const SURF_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uNoise, uFbm; uniform vec3 uRock; uniform vec4 uRing[${RINGS}]; uniform float uRingY[${RINGS}];
  varying vec3 vPos, vView; varying vec4 vFlow, vBody, vFoot; varying float vEnd;
  ${LIGHT}
  float ggx(float nh, float r) { float a = r * r, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
  void main() {
    float hw = max(vFlow.z, 0.3), depth = vBody.x, air = max(vBody.y, 0.05), run = smoothstep(0.1, 1.0, vBody.z), milk = vBody.w, rush = clamp(vFlow.w, 0.0, 1.3), fine = mix(4.2, 2.0, smoothstep(0.6, 4.0, hw));
    // the texture moves with the water, as in the valley: patterns stretch where it runs fast and bunch up where it slows
    vec2 fl = vec2(vFlow.x * hw, vFlow.y - uTime * vBody.z), swell = vec2(0.0); float live = run, foamy = smoothstep(0.35, 1.1, vBody.z), boil = 9.0; // slow water is alive long before it is white
    if (vFoot.z > 0.0) {
      // under a fall everything runs outward from where it lands, slowing as it spreads, and a few strides out the pool has calmed
      vec2 rel = vPos.xz - vFoot.xy; float d = length(rel) + 1e-3, r0 = vFoot.z, ang = mod(atan(rel.y, rel.x) - vFoot.w + 3.14159, 6.28318) - 3.14159;
      fl = vec2(ang * r0 * 2.6, (d * r0 + 0.5 * d * d) / (2.2 * r0) - uTime); fine = 2.6; boil = d / r0;
      live = foamy = min(1.6 * exp(-d / (r0 * 3.0)), 1.0); rush = 1.25 * exp(-d / (r0 * 2.2));
      float lumpy = texture2D(uNoise, vec2(ang * 6.0, d * 0.7 - uTime * 0.6) / 256.0 + 0.5).b; // no two waves off a fall are alike
      swell = rel / d * (0.2 * sin(d * 3.4 - uTime * 5.5 + lumpy * 9.0) + 0.1 * sin(d * 7.5 - uTime * 8.0 + lumpy * 17.0)) * (0.3 + lumpy) * exp(-d / (r0 * 2.2));
    }
    float x = fl.x * fine, q = fl.y * fine;
    float a = texture2D(uNoise, vec2(x * 0.35, q * 0.4) / 256.0).r; vec2 pb = vec2(x * 2.1 + a * 3.0, q * 2.2 + a * 2.0) / 256.0; float b = texture2D(uNoise, pb).g;
    float c = texture2D(uFbm, vec2(x * 3.2 + b * 1.5, q * 2.8 - a) / 64.0).r, still = texture2D(uNoise, vPos.xz * 0.45 * fine / 256.0).b;
    vec2 tilt = vec2(texture2D(uNoise, pb + vec2(0.0035, 0.0)).g - b, texture2D(uNoise, pb + vec2(0.0, 0.0035)).g - b);
    // foam: fine lace, gathered into patches by the slow noise and by whatever hurries the water
    float edge = 1.0 - abs(vFlow.x), patchy = clamp(rush * 0.95 + (a * 0.6 + still * 0.4 - 0.62) * 1.5 * foamy, 0.0, 1.0);
    float white = patchy * smoothstep(0.62 - 0.34 * patchy, 1.0 - 0.25 * patchy, b * 0.55 + c * 0.45 + 0.06);
    float in_ = edge * hw + (still - 0.5) * 0.1;
    float shore = smoothstep(-0.004, 0.012, depth) * vEnd;
    white = clamp(white * smoothstep(0.0, 0.07, depth) + foamy * 0.45 * smoothstep(0.14, 0.03, abs(in_ - 0.08)) * smoothstep(0.44, 0.6, c) + smoothstep(1.7, 0.5, boil + (b - 0.5) * 1.2), 0.0, 1.0) * shore;
    // the shape of the surface: wavelets where it runs, a slow breathing where it lies still, and rings
    vec4 w1 = texture2D(uFbm, vPos.xz / 7.0 + uTime * vec2(0.011, 0.007)), w2 = texture2D(uFbm, vPos.zx / 5.0 - uTime * vec2(0.009, 0.012));
    vec2 slope = tilt * (0.45 * live + 0.5 * rush) + (w1.gb - w2.gb) * 0.03 + swell;
    for (int i = 0; i < ${RINGS}; i++) {
      vec4 g = uRing[i]; float age = uTime - g.z; if (g.w <= 0.0 || age < 0.0 || age > 7.0 || abs(vPos.y - uRingY[i]) > 0.6) continue;
      vec2 d2 = vPos.xz - g.xy; float d = length(d2) + 1e-4, front = 0.04 + 0.38 * age, wide = 0.06 + 0.11 * age, e = (d - front) / wide;
      slope += d2 / d * sin((d - front) * 6.2832 / (0.07 + 0.035 * age)) * exp(-e * e) * g.w * 0.8 * exp(-age * 0.55) / (1.0 + 2.0 * front);
    }
    vec3 n = normalize(vec3(-slope.x, 1.0, -slope.y)), V = normalize(cameraPosition - vPos);
    float nv = clamp(dot(n, V), 0.0, 1.0), F = 0.04 + 0.96 * pow(1.0 - nv, 3.2);
    // the mirror: the roof above, lit by the lamp as the rock itself is
    vec3 r = reflect(-V, n); r.y = max(r.y, 0.04); float roof = air / r.y, t = min(roof, 30.0); vec3 hit = vPos + r * t, hv = (viewMatrix * vec4(hit, 1.0)).xyz, l;
    float pw = lamp(hv, l), size = min(hw, 0.5 * (air + max(depth, 0.0)));
    vec4 m1 = texture2D(uFbm, hit.xz / 9.0 + 0.3), m2 = texture2D(uFbm, hit.zx / 2.3);
    vec3 rock = uRock * 0.66 * mix(0.7, 1.2, m2.r) * mix(vec3(1.0), vec3(1.2, 0.98, 0.72), smoothstep(0.42, 0.72, m1.b) * 0.8) * mix(1.0, 0.45, smoothstep(0.66, 0.86, m2.g) * 0.6);
    vec3 rn = normalize(mat3(viewMatrix) * vec3((m2.g - 0.5) * 1.4, -1.0, (m2.b - 0.5) * 1.4));
    vec3 mirror = uLampCol * rock * (pw * max(dot(rn, l) * 0.85 + 0.15, 0.0) / 3.14159 + uLampOn * 0.05 / (1.0 + size * size * 3.0) / (1.0 + dot(hv, hv) * 0.6)) + shaft(hit) * rock * 0.2;
    // a fall stands in its own pool as a pale streak, broken by whatever moves the water; under a low roof there is no seeing it
    for (int i = 0; i < ${FALLS}; i++) {
      vec4 ft = uFallTop[i], ff = uFallFoot[i]; if (ff.w <= 0.0) continue;
      vec2 to = ff.xz - vPos.xz; float tt = dot(to, r.xz) / max(dot(r.xz, r.xz), 1e-4), y = vPos.y + r.y * tt, up = (y - ff.y) / (ft.y - ff.y), miss = length(to - r.xz * tt);
      float seen = step(0.0, tt) * step(tt, roof * 1.2) * smoothstep(ft.w * 2.0, ft.w * 0.4, miss) * smoothstep(0.0, 0.04, up) * smoothstep(1.0, 0.75, up) * (0.55 + 0.45 * b);
      vec3 fp = vec3(mix(ff.x, ft.x, up), y, mix(ff.z, ft.z, up)), l2;
      mirror = mix(mirror, WHITE * (uLampCol * lamp((viewMatrix * vec4(fp, 1.0)).xyz, l2) * 0.13 + shaft(fp)), seen * 0.85);
    }
    // what the lamp does at the surface itself: its own image thrown back, and what little light the water returns from inside
    vec3 ls; float ps = lamp(vView, ls); vec3 up = mat3(viewMatrix) * vec3(0.0, 1.0, 0.0), Nv = mat3(viewMatrix) * n, Vv = normalize(-vView), h = normalize(ls + Vv);
    vec3 lit = uLampCol * ps * (0.25 + 0.75 * max(dot(ls, up), 0.0)) / 3.14159 + shaft(vPos) * 0.3;
    float rough = mix(0.12, 0.6, white);
    vec3 spec = uLampCol * min(ps * ggx(max(dot(Nv, h), 0.0), rough) * (0.02 + 0.98 * pow(1.0 - max(dot(Vv, h), 0.0), 5.0)) * max(dot(Nv, ls), 0.0), 30.0);
    vec3 sl = uShaftPos - vPos; float sd = length(sl); sl /= sd;
    spec += uShaftCol * smoothstep(3.0 * uShaftR, uShaftR, sd) * step(sd * max(sl.y, 0.04), air * 1.2) * min(ggx(max(dot(n, normalize(sl + V)), 0.0), max(rough, 0.16)) * 0.03, 6.0) * max(dot(n, sl), 0.0);
    // the bed is the rock itself, seen through the water for as long as the water is thin; deeper, a still pool is black and a glacial stream milky
    float thru = exp(-max(depth, 0.0) / sqrt(1.0 - (1.0 - nv * nv) / 1.777) * mix(2.4, 3.4, milk)) * mix(1.0, 0.3, min(max(run, rush), 1.0) * smoothstep(0.0, 0.06, depth));
    vec3 milky = mix(vec3(0.085, 0.140, 0.135), vec3(0.17, 0.245, 0.235), a * 0.6 + 0.4 * c), body = mix(mix(vec3(0.004, 0.008, 0.007), vec3(0.055, 0.075, 0.07) * (0.7 + 0.6 * b), run), milky, milk) * lit * (1.0 - thru);
    vec3 col = mirror * F + spec + body * (1.0 - F);
    col = mix(col, vec3(0.80, 0.85, 0.88) * (uLampCol * ps * (0.6 + 0.4 * max(dot(ls, up), 0.0)) / 3.14159 + shaft(vPos) * 0.5) * (0.75 + 0.5 * c), white);
    // a film of mist lies on cold water, and shows where the beam crosses it
    float film = min(0.1 / max(V.y, 0.03), 3.0) * (0.25 + 0.75 * smoothstep(0.3, 0.7, w1.r * 0.5 + w2.r * 0.5));
    col += (uLampCol * min(ps, 1.5) * 0.05 + shaft(vPos) * 0.4) * film * uMist * 1.5;
    col *= exp(-length(vView) * uMist * 1.5);
    gl_FragColor = vec4(col, 1.0 - (1.0 - F) * thru * (1.0 - white)) * shore;
  }`;

// --- a fall: ribbons that always face the viewer, as the valley's do
const VEIL_VERT = /* glsl */ `
  attribute vec4 aFall, aShape; uniform float uTime; varying vec4 vFall; varying vec3 vShape, vPos, vView;
  void main() {
    vFall = aFall; vShape = aShape.xyz; float t = aFall.y, loose = aFall.z / 70.0, layer = aShape.y; vec3 p = position;
    vec3 toCam = cameraPosition - p; vec2 side = vec2(toCam.z, -toCam.x); side /= max(length(side), 0.01);
    // the air a fall drags down with it sways the water: slow swings near the top, wide ones near the foot
    float gust = sin(uTime * 0.55 - t * 1.1 + aShape.z) * 0.6 + sin(uTime * 0.21 - t * 0.5) + 0.35 * sin(uTime * 1.3 - t * 2.4);
    p.xz += side * aFall.x * aShape.x + vec2(0.45, 0.9) * gust * pow(loose, 1.5) * (0.9 + 1.3 * layer);
    vPos = p; vec4 mv = viewMatrix * vec4(p, 1.0); vView = mv.xyz; gl_Position = projectionMatrix * mv;
  }`;

const VEIL_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uNoise, uFbm; varying vec4 vFall; varying vec3 vShape, vPos, vView;
  ${LIGHT}
  void main() {
    // q is constant for a parcel of water as it falls, so noise in q accelerates exactly as the water does
    float q = vFall.y - uTime, x = vFall.x * vShape.x, layer = vShape.y, down = vFall.z, far = clamp(down / max(vFall.w, 1.0), 0.0, 1.0), dist = length(vView);
    float c = texture2D(uNoise, vec2(x * 0.22 + vShape.z, q * 0.9) / 256.0).b, xw = x + (c - 0.5) * (1.0 + vShape.x * 0.5);
    float a = texture2D(uNoise, vec2(xw * 0.9 + vShape.z * 3.0, q * 4.5) / 256.0).r, b = texture2D(uNoise, vec2(xw * 2.6, q * 11.0 + vShape.z) / 256.0).g;
    float thread = smoothstep(0.28, 0.72, texture2D(uFbm, vec2(xw * 9.0 + vShape.z, q * 12.0) / 64.0).r), hair = texture2D(uFbm, vec2(xw * 22.0 - vShape.z, q * 30.0) / 64.0).r; // strands, for when the fall fills the view
    float ragged = smoothstep(0.0, 0.5, 1.0 - abs(vFall.x) - (c - 0.35) * 0.5), solid = 1.0 - smoothstep(3.0, 40.0, down), alpha, glow = 1.0;
    if (layer < 0.5) {
      // rockets: dense heads that shed a widening tail
      float lane = xw * 1.3 + 7.0, id = floor(lane), f = fract(q * 0.85 + fract(id * 0.754877)), lat = 1.0 - abs(fract(lane) - 0.5) * 2.0;
      float rocket = f * f * (1.0 - smoothstep(0.9, 1.0, f)) * smoothstep(0.0, 0.75, lat);
      alpha = mix(smoothstep(0.38, 0.72, a * 0.6 + b * 0.4) * 0.55 + rocket * (0.55 + 0.7 * b), 0.72 + 0.35 * a, solid * 0.9) * mix(1.0, 0.62, far) * mix(0.4, 1.2, thread);
      glow = (0.45 + 0.55 * b + 0.7 * rocket) * mix(0.55, 1.35, smoothstep(0.3, 0.7, hair * 0.6 + thread * 0.4));
    } else if (layer < 1.5) alpha = smoothstep(0.30, 0.85, a * 0.65 + c * 0.35) * mix(0.42, 0.34, far) * smoothstep(1.0, 9.0, down);
    else alpha = smoothstep(0.32, 0.8, c * 0.6 + a * 0.4) * 0.20 * smoothstep(0.12, 0.6, far) * smoothstep(2.0, 9.0, dist);
    alpha = clamp(alpha * ragged, 0.0, 0.96) * smoothstep(0.3, 1.6, dist) * smoothstep(0.0, 2.5, down) * (1.0 - smoothstep(vFall.w - 0.5, vFall.w + 0.3, down));
    vec3 l; float pw = lamp(vView, l);
    gl_FragColor = vec4(WHITE * (uLampCol * pw * 0.13 + shaft(vPos)) * glow * exp(-dist * uMist * 1.5), alpha);
  }`;

// --- mist: soft sheets that face the viewer. A film on the pools, billows rolling off the foot of a fall, and what hangs in the air of its chamber.
const MIST_VERT = /* glsl */ `
  attribute vec4 aSeed; attribute vec3 aShape; uniform float uTime; varying vec2 vQuad; varying vec3 vPuff, vPos, vView;
  void main() {
    float kind = aSeed.w, S = aShape.z, sz = S, flat_ = 1.0, alpha; vec3 c = position;
    if (kind < 0.5) { c.xz += vec2(sin(uTime * 0.13 + aSeed.x * 40.0), cos(uTime * 0.11 + aSeed.y * 50.0)) * 0.3 * S; sz = S * (0.85 + 0.25 * sin(uTime * 0.2 + aSeed.z * 30.0)); flat_ = 0.3; c.y += sz * 0.2; alpha = 0.3; }
    else if (kind < 1.5) {
      float t = fract(uTime * 0.09 * (0.7 + 0.6 * aSeed.x) + aSeed.y), ang = aSeed.z * 6.2832, lift = fract(aSeed.x * 7.3);
      sz = S * (0.9 + 2.6 * t); c += vec3(cos(ang), 0.0, sin(ang)) * S * (0.4 + 3.4 * t * (0.3 + aSeed.x)); c.y += S * (0.3 + 3.0 * t * t * (0.3 + lift)); alpha = sin(t * 3.14159) * 1.1;
    } else { c += vec3(sin(uTime * 0.07 + aSeed.x * 30.0), 0.4 * sin(uTime * 0.05 + aSeed.y * 30.0), cos(uTime * 0.06 + aSeed.z * 30.0)) * 0.8; alpha = 0.36 + 0.18 * sin(uTime * 0.1 + aSeed.x * 60.0); }
    vec3 toCam = cameraPosition - c; float d = max(length(toCam), 0.01); vec3 f = toCam / d, r = cross(vec3(0.0, 1.0, 0.0), f); float rl = length(r); r = rl > 1e-3 ? r / rl : vec3(1.0, 0.0, 0.0); vec3 u = cross(f, r);
    vec3 p = c + (r * aShape.x + u * aShape.y * flat_) * sz;
    vPuff = vec3(alpha * smoothstep(sz * 0.3, sz * 1.3, d), aSeed.x * 40.0, kind); vQuad = aShape.xy; vPos = p;
    vec4 mv = viewMatrix * vec4(p, 1.0); vView = mv.xyz; gl_Position = projectionMatrix * mv;
  }`;

const MIST_FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uNoise; varying vec2 vQuad; varying vec3 vPuff, vPos, vView;
  ${LIGHT}
  void main() {
    float r = length(vQuad), slow = vPuff.z > 0.5 ? 1.0 : 0.3;
    float n = smoothstep(0.25, 0.8, texture2D(uNoise, (vQuad * 2.2 + vPuff.y - vec2(0.0, uTime * 0.25 * slow)) / 256.0).r * 0.65 + texture2D(uNoise, (vQuad * 5.0 + vPuff.y * 2.0 - vec2(0.0, uTime * 0.5 * slow)) / 256.0).r * 0.35);
    vec3 l; float pw = min(lamp(vView, l), vPuff.z < 0.5 ? 1.0 : 8.0); // the film on a pool is thin: close under the lamp it must not turn to cotton wool
    gl_FragColor = vec4(WHITE * (uLampCol * pw * 0.006 + shaft(vPos) * 0.06) * vPuff.x * n * (1.0 - smoothstep(0.15, 1.0, r)) * exp(-length(vView) * uMist * 1.5), 1.0);
  }`;

// --- drops: the fine spray that fills the air near a fall, kept to a box round the eye, and the heavier drops thrown up where it lands
const SPRAY_VERT = /* glsl */ `
  attribute vec4 aSeed; uniform float uPx; varying vec3 vCol; varying vec2 vKind;
  ${LIGHT}
  void main() {
    vec3 p = position; float kind = aSeed.w, size, a;
    if (kind < 0.5) {
      p.y -= uTime * (1.2 + 2.4 * aSeed.x); p.xz += vec2(sin(uTime * 0.4 + aSeed.y * 20.0), cos(uTime * 0.33 + aSeed.z * 20.0)) * 0.25;
      p = cameraPosition + mod(p - cameraPosition + ${(BOX / 2).toFixed(1)}, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)};
      float near = 0.0; for (int i = 0; i < ${FALLS}; i++) { vec3 d = p - uFallFoot[i].xyz; float reach = 5.0 + 3.0 * uFallFoot[i].w; near += uFallFoot[i].w * exp(-dot(d.xz, d.xz) / (reach * reach)) * smoothstep(uFallTop[i].y - uFallFoot[i].y, 2.0, d.y); }
      size = 0.025 + 0.04 * aSeed.z; a = min(near, 1.5) * 0.003;
    } else {
      float t = fract(uTime * 0.45 * (0.7 + 0.6 * aSeed.x) + aSeed.y), ang = aSeed.z * 6.2832, s = t * 1.5, r0 = kind - 1.0;
      p += vec3(cos(ang), 0.0, sin(ang)) * (r0 * (0.2 + 0.8 * fract(aSeed.z * 13.0)) + s * (0.5 + 1.8 * aSeed.x)); p.y += (2.4 + 3.2 * fract(aSeed.x * 5.7)) * s - 4.9 * s * s;
      size = 0.015 + 0.03 * aSeed.x; a = 0.012 * step(position.y - 0.05, p.y);
    }
    vec4 mv = viewMatrix * vec4(p, 1.0); vec3 l; float d = max(-mv.z, 0.02);
    vCol = (uLampCol * min(lamp(mv.xyz, l), 3.0) + shaft(p) * 3.0) * a * smoothstep(0.25, 1.0, d) * exp(-d * uMist * 1.5);
    gl_PointSize = clamp(size * uPx / d, 2.0, 26.0); vKind = vec2(kind, gl_PointSize); gl_Position = projectionMatrix * mv; if (a <= 0.0) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }`;

const SPRAY_FRAG = /* glsl */ `
  varying vec3 vCol; varying vec2 vKind;
  // a falling drop is a streak a pixel wide; one thrown up is a round bead
  void main() { vec2 q = gl_PointCoord - 0.5; float f = vKind.x < 0.5 ? (1.0 - smoothstep(0.3, 1.1, abs(q.x) * vKind.y)) * (1.0 - 4.0 * q.y * q.y) : 1.0 - smoothstep(0.1, 0.5, length(q)); gl_FragColor = vec4(vCol * f, 1.0); }`;

/**
 * The surfaces of every body of water in `list`, as one geometry. Each is a strip that follows its passage, as wide at every
 * step as the drawn rock is at the waterline and a little wider, so that the rock itself cuts the shore.
 * Per vertex: aFlow = (across -1..1, metres of pattern along, half the width, foam), aBody = (depth, air under the roof, speed, milk),
 * aFoot = (where a fall lands in it, the radius it boils over, the direction the pool lies in), aEnd = 0 where it thins away at an end with no shore.
 */
function surfaces(cave, list, falls) {
  const pos = [], flow = [], body = [], foot = [], ends = [], idx = [], bodies = [], sec = new Float32Array((HALF + 1) * 8), q = {}, pt = [0, 0, 0];
  // the drawn rock round a section, walked up each side from the lowest point: across, height, and where it is
  const walk = (pass, s) => {
    for (let side = 0; side < 2; side++) for (let k = 0; k <= HALF; k++) {
      wallPoint(pass, s, -Math.PI / 2 + (side ? -1 : 1) * Math.PI * k / HALF, pt, q); const o = (side * (HALF + 1) + k) * 4, al = Math.hypot(q.R[0], q.R[2]) || 1;
      sec[o] = ((pt[0] - q.pos[0]) * q.R[0] + (pt[2] - q.pos[2]) * q.R[2]) / al; sec[o + 1] = pt[1]; sec[o + 2] = pt[0]; sec[o + 3] = pt[2];
    }
  };
  // where one side comes up through the level: [across, x, z], or nothing where the floor stands dry
  const bank = (side, Y) => {
    const b = side * (HALF + 1) * 4; if (sec[b + 1] >= Y) return null; let wide = b;
    for (let k = 1; k <= HALF; k++) {
      const o = b + k * 4, p = o - 4;
      if (sec[o + 1] >= Y) { const f = (Y - sec[p + 1]) / (sec[o + 1] - sec[p + 1]); return [lerp(sec[p], sec[o], f), lerp(sec[p + 2], sec[o + 2], f), lerp(sec[p + 3], sec[o + 3], f)]; }
      if (Math.abs(sec[o]) > Math.abs(sec[wide])) wide = o;
    }
    return [sec[wide], sec[wide + 2], sec[wide + 3]]; // flooded to the roof
  };
  const bedAt = (l, Y) => {
    const side = l < 0 ? 1 : 0, b = side * (HALF + 1) * 4;
    for (let k = 1; k <= HALF; k++) { const o = b + k * 4, p = o - 4; if (side ? sec[o] <= l : sec[o] >= l) return lerp(sec[p + 1], sec[o + 1], clamp((l - sec[p]) / (sec[o] - sec[p] || 1e-6), 0, 1)); if (sec[o + 1] > Y + 0.5) break; }
    return Y;
  };
  const roofAt = (l) => {
    const side = l < 0 ? 1 : 0, b = side * (HALF + 1) * 4;
    for (let k = HALF - 1; k >= 0; k--) { const o = b + k * 4, p = o + 4; if (side ? sec[o] <= l : sec[o] >= l) return lerp(sec[p + 1], sec[o + 1], clamp((l - sec[p]) / (sec[o] - sec[p] || 1e-6), 0, 1)); }
    return sec[b + HALF * 4 + 1];
  };
  for (const w of list) {
    const pass = cave.by[w.in] || cave.main, run = w.flow || 0, way = run < 0 ? -1 : 1, speed = Math.abs(run), lively = smooth(speed, 0.1, 1), foamy = smooth(speed, 0.35, 1.1);
    const milk = w.milk ?? lerp(0.04, 0.3, lively), base = pass.at(clamp(Math.min(w.s0, w.s1), 0, pass.len), q).pos[1] + w.level, rows = [];
    // level water goes on past either end for as long as the floor keeps rising out of it, so that it ends at a shore and not in mid-air; a lip it pours over stays where it was put
    const grow = (s, dir) => {
      s = clamp(s, 0, pass.len); if (w.follow) return s;
      for (let k = 0, low = pass.at(s, q).pos[1]; k < 60 && low < base; k++) { const t = s + dir * 0.15; if (t <= 0 || t >= pass.len) break; const y = pass.at(t, q).pos[1]; if (y < low - 0.004) break; s = t; low = y; }
      return s;
    };
    const s0 = grow(Math.min(w.s0, w.s1), -1), s1 = grow(Math.max(w.s0, w.s1), 1);
    for (let s = s0; ;) { const a = pass.at(s, q); rows.push({ s, Y: w.follow ? a.pos[1] + w.level : base }); if (s >= s1) break; s = Math.min(s1, s + clamp(Math.min(a.w, a.h * 2) / 9, 0.06, 0.6)); }
    const m = rows.length; if (w.follow) { let low = Infinity; for (let i = way > 0 ? 0 : m - 1; i >= 0 && i < m; i += way) rows[i].Y = low = Math.min(low, rows[i].Y); } // a stream only ever runs down
    for (const r of rows) {
      walk(pass, r.s); const L = bank(1, r.Y), R = bank(0, r.Y); if (!L || !R) continue;
      const across = COLS.map((c) => lerp(L[0], R[0], (c + 1) / 2)); r.wet = true; r.L = L; r.R = R; r.hw = Math.max(0.02, Math.hypot(R[1] - L[1], R[2] - L[2]) / 2);
      r.depth = across.map((l) => r.Y - bedAt(l, r.Y)); r.air = across.map((l) => roofAt(l) - r.Y); r.mean = r.depth.reduce((a, b) => a + Math.max(b, 0), 0) / COLS.length;
    }
    // one row more at each end, under the floor that rises out of the water, so that the shore is cut by the rock and not by the strip
    rows.forEach((r, i) => {
      const n = r.wet ? null : [rows[i - 1], rows[i + 1]].find((o) => o?.wet && !o.cap); if (!n) return;
      const a = pass.at(r.s, q), al = Math.hypot(a.R[0], a.R[2]) || 1, hw = n.hw * 0.85, ax = a.R[0] / al * hw, az = a.R[2] / al * hw;
      Object.assign(r, { wet: true, cap: true, hw, L: [-hw, a.pos[0] - ax, a.pos[2] - az], R: [hw, a.pos[0] + ax, a.pos[2] + az], depth: COLS.map(() => -0.03), air: n.air, mean: 0 });
    });
    const wet = rows.filter((r) => r.wet), open = wet.filter((r) => !r.cap); if (open.length < 2) continue;
    // an end with no shore, where the passage opens into another or the site simply stops the water: let it thin away as if onto one, rather than hang there cut across
    for (const end of [open[0], open[open.length - 1]]) {
      if (end.depth[COLS.length >> 1] < 0.06) continue; const reach = Math.min(2, (s1 - s0) * 0.3);
      for (const r of open) { const k = smooth(Math.abs(r.s - end.s), 0, reach); if (k < 1) { r.depth = r.depth.map((d) => d * k); r.mean *= k; r.end = Math.min(r.end ?? 1, k); } }
    }
    // how fast it goes: the same water has to pass every section, so it hurries where the section is small, and down a slope.
    // Q counts metres of pattern rather than metres of passage: fewer where the water is quick, so that the pattern is drawn out there.
    const ref = open.reduce((a, r) => a + r.hw * Math.max(r.mean, 0.03), 0) / open.length; let Q = 0, area = 0;
    wet.forEach((r, i) => {
      const p = wet[i - 1], ds = p ? r.s - p.s : 0, slope = p && ds > 0 ? Math.max(0, (p.Y - r.Y) * way) / ds : 0;
      const tight = clamp(ref / (r.hw * Math.max(r.mean, 0.03)), 0.45, 2.6), quick = tight * (1 + 1.6 * Math.sqrt(slope)); Q += ds / quick * way; r.Q = Q; area += ds * r.hw * 2;
      const rush = foamy * clamp(0.36 + smooth(tight, 1.3, 2.6) * 0.35 + smooth(slope, 0.1, 0.8) + (1 - smooth(r.mean, 0.04, 0.14)) * 0.1, 0, 1); r.foam = COLS.map(() => rush);
    });
    // a fallen block standing in the current trails white water behind it
    if (foamy > 0) for (const b of cave.site.blocks || []) if ((cave.by[b.in] || cave.main) === pass) for (const r of wet) {
      const down = (r.s - b.s) * way; if (down < -b.r || down > b.r * 5) continue;
      COLS.forEach((c, k) => { if (Math.abs(lerp(r.L[0], r.R[0], (c + 1) / 2) - b.u) < b.r * 1.2) r.foam[k] = Math.min(1.3, r.foam[k] + 0.9 * foamy * (1 - Math.max(down, 0) / (b.r * 5))); });
    }
    // does a fall land in it?
    let ft = [0, 0, 0, 0]; const mid = open[open.length >> 1], cx = (mid.L[1] + mid.R[1]) / 2, cz = (mid.L[2] + mid.R[2]) / 2;
    for (const f of falls) if (open.some((r) => Math.abs(f.foot[1] - r.Y) < 1.5 && Math.hypot(f.foot[0] - (r.L[1] + r.R[1]) / 2, f.foot[2] - (r.L[2] + r.R[2]) / 2) < r.hw + 1)) ft = [f.foot[0], f.foot[2], f.r0, Math.atan2(cz - f.foot[2], cx - f.foot[0])];
    let prev = -2;
    rows.forEach((r, i) => {
      if (!r.wet) return; const e = (0.12 + 0.1 * r.hw) / r.hw, cols = [-1 - e, ...COLS, 1 + e], nc = cols.length;
      cols.forEach((c, k) => {
        const t = (c + 1) / 2, j = clamp(k - 1, 0, COLS.length - 1), out = k === 0 || k === nc - 1;
        pos.push(lerp(r.L[1], r.R[1], t), r.Y, lerp(r.L[2], r.R[2], t)); flow.push(c, r.Q, r.hw, r.foam[j]); body.push(out ? -0.04 : r.depth[j], r.air[j], speed, milk); foot.push(...ft); ends.push(r.end ?? 1);
        if (prev === i - 1 && k) { const b = pos.length / 3 - 1; idx.push(b - nc - 1, b - nc, b - 1, b - nc, b, b - 1); }
      });
      prev = i;
    });
    bodies.push({ pass, s0, s1, rows: open, area });
  }
  const g = new THREE.BufferGeometry(); attr(g, 'position', pos, 3); attr(g, 'aFlow', flow, 4); attr(g, 'aBody', body, 4); attr(g, 'aFoot', foot, 4); attr(g, 'aEnd', ends, 1); g.setIndex(idx); g.computeBoundingSphere();
  return { geometry: g, bodies };
}

/** The ribbons of every fall: the falling water, a broad thin curtain round it, and drifting spray. aFall = (across, time fallen, metres fallen, the whole drop). */
function veils(falls) {
  const pos = [], at = [], shape = [], idx = [], nc = 3;
  falls.forEach((f, fi) => {
    const rows = Math.max(10, Math.round(f.drop / 1.1)), T = fallTime(f.drop), seed = 11 + fi * 23;
    for (const [layer, wide, grow] of [[0, 1, 0.02], [1, 1.5, 0.035], [2, 2.2, 0.06]]) {
      const base = pos.length / 3;
      for (let i = 0; i <= rows + 1; i++) {
        const fallen = i > rows ? f.drop + 0.4 : f.drop * (i / rows) ** 1.25, t = fallTime(fallen), k = t / T, hw = f.half * wide * (0.8 + 0.2 * smooth(fallen, 0, 4)) + fallen * grow * (0.75 + 0.25 * f.half);
        for (let c = 0; c < nc; c++) { pos.push(lerp(f.top[0], f.foot[0], k), f.top[1] - fallen, lerp(f.top[2], f.foot[2], k)); at.push(c - 1, t, fallen, f.drop); shape.push(hw, layer, seed + layer * 17, 0); }
        if (i) for (let c = 0; c < nc - 1; c++) { const a = base + (i - 1) * nc + c; idx.push(a, a + nc, a + 1, a + 1, a + nc, a + nc + 1); }
      }
    }
  });
  const g = new THREE.BufferGeometry(); attr(g, 'position', pos, 3); attr(g, 'aFall', at, 4); attr(g, 'aShape', shape, 4); g.setIndex(idx); return g;
}

/** Sheets of mist: aSeed = (three numbers of its own, kind), aShape = (corner, size). Kinds: 0 on a pool, 1 rolling off the foot of a fall, 2 hanging in its chamber. */
function mists(bodies, falls, rnd) {
  const pos = [], seed = [], shape = [], idx = [];
  const add = (x, y, z, size, kind) => {
    const b = pos.length / 3, r = [rnd(), rnd(), rnd()]; idx.push(b, b + 1, b + 2, b, b + 2, b + 3);
    for (const [cx, cy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) { pos.push(x, y, z); seed.push(r[0], r[1], r[2], kind); shape.push(cx, cy, size); }
  };
  for (const b of bodies) for (let i = clamp(Math.round(b.area * 1.1), 4, 70); i > 0; i--) { const r = b.rows[Math.floor(rnd() * b.rows.length)], t = 0.15 + 0.7 * rnd(); add(lerp(r.L[1], r.R[1], t), r.Y + 0.02, lerp(r.L[2], r.R[2], t), clamp(r.hw * 0.9, 0.3, 1.1) * (0.7 + 0.6 * rnd()), 0); }
  for (const f of falls) {
    for (let i = 0; i < 36; i++) add(f.foot[0], f.foot[1], f.foot[2], f.r0 * (0.8 + 0.6 * rnd()), 1);
    for (let i = 0; i < 64; i++) { const a = rnd() * TAU, d = (2 + 3 * f.half + 8 * Math.sqrt(f.power)) * rnd() ** 0.7; add(f.foot[0] + Math.cos(a) * d, f.foot[1] + 0.6 + f.drop * 0.5 * rnd() ** 1.6, f.foot[2] + Math.sin(a) * d, 2 + 3 * rnd(), 2); }
  }
  const g = new THREE.BufferGeometry(); attr(g, 'position', pos, 3); attr(g, 'aSeed', seed, 4); attr(g, 'aShape', shape, 3); g.setIndex(idx); return g;
}

/** Drops as points: aSeed = (three numbers of its own, kind). Kind 0 is the fine spray in the air; above that, a drop thrown from the foot of a fall, and the kind carries how wide it lands. */
function drops(falls, rnd) {
  const pos = [], seed = [];
  for (let i = 0; i < 2600; i++) { pos.push(rnd() * BOX, rnd() * BOX, rnd() * BOX); seed.push(rnd(), rnd(), rnd(), 0); }
  for (const f of falls) for (let i = 0; i < 360; i++) { pos.push(f.foot[0], f.foot[1] + 0.05, f.foot[2]); seed.push(rnd(), rnd(), rnd(), 1 + f.r0); }
  const g = new THREE.BufferGeometry(); attr(g, 'position', pos, 3); attr(g, 'aSeed', seed, 4); return g;
}

/**
 * The water of a cave, from `site.water` and `site.falls`; null when it has neither.
 * `site.water`: [{ in, s0, s1, level, flow, follow, milk }]. Level lies `level` metres above the floor at s0; with `follow` it lies that
 * far above the floor at every step instead, for a stream that runs down its passage. `milk` 0..1 is how glacial it is.
 * `site.falls`: [{ top, foot, width, power }]. `look.shaft`: { pos, col, reach }, the daylight that reaches the fall.
 * Put `top` in the roof, so that the rock hides where the water starts.
 * Returns { group, update(dt, time, camera, caver), ripple(x, y, z, strength), dispose() }.
 */
export function buildWater(cave, lamp, look = {}) {
  const site = cave.site, list = site.water || []; if (!list.length && !site.falls?.length) return null;
  let seed = 48271; const rnd = () => ((seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0) / 4294967296); // the same drops every visit
  const falls = (site.falls || []).slice(0, FALLS).map((f) => { const half = (f.width ?? 2) / 2, power = f.power ?? 1; return { ...f, half, power, drop: f.top[1] - f.foot[1], r0: (0.4 + 0.6 * half) * Math.sqrt(power) }; });
  const sh = look.shaft, vec4 = (f, a, w) => new THREE.Vector4(...(f ? [...f[a], w] : [0, 0, 0, 0]));
  const U = {
    ...lamp, uNoise: shared.uNoise, uFbm: shared.uFbm, uTime: { value: 0 },
    uShaftPos: { value: new THREE.Vector3(...(sh?.pos || [0, 0, 0])) }, uShaftCol: { value: new THREE.Vector3(...(sh?.col || [0, 0, 0])).multiplyScalar(SHAFT) }, uShaftR: { value: sh?.reach || 1 },
    uFallTop: { value: Array.from({ length: FALLS }, (_, i) => vec4(falls[i], 'top', falls[i]?.half)) }, uFallFoot: { value: Array.from({ length: FALLS }, (_, i) => vec4(falls[i], 'foot', falls[i]?.power)) },
  };
  const group = new THREE.Group(), made = [], rings = Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, -99, 0)), ringY = new Float32Array(RINGS), size = new THREE.Vector2();
  const put = (object, geometry, order) => { object.frustumCulled = false; object.matrixAutoUpdate = false; object.renderOrder = order; group.add(object); made.push(geometry, object.material); return object; };
  const { geometry, bodies } = surfaces(cave, list, falls);
  if (!bodies.length) geometry.dispose();
  else put(new THREE.Mesh(geometry, new THREE.ShaderMaterial({ vertexShader: SURF_VERT, fragmentShader: SURF_FRAG, transparent: true, depthWrite: false, premultipliedAlpha: true,
    uniforms: { ...U, uRock: { value: new THREE.Color().setRGB(...(look.rock || [0.5, 0.46, 0.39])) }, uRing: { value: rings }, uRingY: { value: ringY } } })), geometry, 1);
  if (falls.length) { const g = veils(falls); put(new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: VEIL_VERT, fragmentShader: VEIL_FRAG, transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { ...U } })), g, 2); }
  if (bodies.length || falls.length) { const g = mists(bodies, falls, rnd); put(new THREE.Mesh(g, new THREE.ShaderMaterial({ vertexShader: MIST_VERT, fragmentShader: MIST_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...U } })), g, 3); }
  if (falls.length) {
    const g = drops(falls, rnd), px = { value: 800 }, points = put(new THREE.Points(g, new THREE.ShaderMaterial({ vertexShader: SPRAY_VERT, fragmentShader: SPRAY_FRAG, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { ...U, uPx: px } })), g, 4);
    // a point is sized in pixels of whatever is being drawn into, which is not always the whole canvas
    points.onBeforeRender = (renderer, scene, camera) => { const target = renderer.getRenderTarget(); px.value = (target ? target.height : renderer.getDrawingBufferSize(size).y) * camera.projectionMatrix.elements[5] / 2; };
  }

  let now = 0, next = 0; const wade = { dist: 0, idle: 0, side: 1 }, at = [0, 0, 0];
  // the surface at a place, if water lies there within a stride of the height given
  const levelAt = (x, y, z) => { for (const b of bodies) for (const r of b.rows) if (Math.abs(r.Y - y) < 1.5 && Math.hypot(x - (r.L[1] + r.R[1]) / 2, z - (r.L[2] + r.R[2]) / 2) < r.hw + 0.2) return r.Y; return null; };
  return {
    group,
    /** Starts a ring where something has touched the water. True if there was water there to touch. */
    ripple(x, y, z, strength = 1) { const level = levelAt(x, y, z); if (level === null) return false; next = (next + 1) % RINGS; rings[next].set(x, z, now, strength); ringY[next] = level; return true; },
    /** Once a frame, after the camera is placed. A caver standing in water sends out rings with every step, and never stands quite still. */
    update(dt, time, camera, caver) {
      U.uTime.value = now = time; if (!caver || !(dt > 0)) return;
      const b = bodies.find((o) => o.pass === caver.passage && caver.s >= o.s0 && caver.s <= o.s1), rows = b?.rows; if (!rows) return;
      let i = 0; while (i < rows.length - 1 && rows[i + 1].s <= caver.s) i++;
      const row = rows[i]; if (Math.abs(row.s - caver.s) > 0.7 || row.depth[COLS.length >> 1] < 0.03) return;
      const v = Math.abs(caver.vel); wade.dist += v * dt; wade.idle += dt;
      if (wade.dist > 0.24) { wade.dist = 0; wade.idle = 0; wade.side = -wade.side; caver.passage.point(caver.s, caver.u + wade.side * 0.11, 0, at); this.ripple(at[0], row.Y, at[2], clamp(0.45 + v * 0.6, 0, 1.2)); }
      else if (wade.idle > 1.9) { wade.idle = 0.6 * rnd(); caver.passage.point(caver.s, caver.u, 0, at); this.ripple(at[0], row.Y, at[2], 0.22); }
    },
    dispose() { for (const o of made) o.dispose(); },
  };
}
