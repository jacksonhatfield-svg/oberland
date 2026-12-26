// The caver's own arms, seen from the helmet: gloves thick with mud and the sleeves of the oversuit, the nearest things in
// the picture. Both arms are one mesh of rings built here, bent in the shader by a handful of bones, and lit by the same lamp
// as the rock. Palms are put on the rock by the sections and the relief the rock itself was lofted from, so they meet what is drawn.
import * as THREE from 'three';
import { radius } from './passage.js';
import { LAMP_GLSL, relief } from './rock.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, smooth = (t) => t * t * (3 - 2 * t);
const step01 = (a, b, v) => smooth(clamp((v - a) / (b - a), 0, 1)), wrap = (a) => a - TAU * Math.round(a / TAU), frac = (v) => v - Math.floor(v);

// --- the arm, in metres, laid out straight along +z with the wrist at the origin, the back of the hand up (+y) and the
// thumb of a right hand towards +x. The left arm is the same mesh seen in a mirror, which its bones provide.
const L1 = 0.29, L2 = 0.265, PALM = 0.021, HEEL = 0.055, N = 18; // shoulder to elbow, elbow to wrist; half the palm's thickness; wrist to the middle of the palm; bones to an arm
const UPPER = 0, FORE = 1, HAND = 2; // then three bones to each finger, the thumb last
// where each finger leaves the palm, the lengths of its three bones, its radius, and which way it splays
const FINGERS = [
  [0.0345, -0.002, 0.094, 0.043, 0.026, 0.025, 0.0125, 0.17],
  [0.0115, 0.0005, 0.099, 0.047, 0.029, 0.026, 0.0128, 0.04],
  [-0.0115, -0.0005, 0.094, 0.043, 0.027, 0.025, 0.0122, -0.1],
  [-0.0345, -0.003, 0.084, 0.034, 0.021, 0.023, 0.0113, -0.24],
  [0.027, -0.004, 0.018, 0.04, 0.033, 0.03, 0.0142, 0],
];
const THUMB_ROLL = -1.15;
const STROKE = { stand: 0.72, stoop: 0.62, crawl: 0.44, flat: 0.36 }; // how far the body goes on one stroke: body.js keeps these to itself too

function buildArms() {
  const P = [], S = [], M = [], I = [];
  // a ring of n points round (x, y, z): half-widths rx and ry, squareness e, two bones and the weight of the first, then
  // what it is made of (0 glove, 1 sleeve), how muddy and how shut in. `fn` swells it by angle; `shear` slants it along z;
  // `crease` marks where the glove wrinkles as the joint under it bends.
  const ring = (n, x, y, z, rx, ry, e, a, b, w, kind, mud, ao, shear = 0, fn = null, crease = 0) => {
    const at = P.length / 3;
    for (let i = 0; i < n; i++) {
      const th = (i / n) * TAU, c = Math.cos(th), s = Math.sin(th), k = fn ? fn(th) : 1, px = Math.sign(c) * Math.abs(c) ** (2 / e) * rx * k, py = Math.sign(s) * Math.abs(s) ** (2 / e) * ry * k;
      P.push(x + px, y + py, z + shear * px); S.push(a, b, w, crease); M.push(kind, mud, ao, 0);
    }
    return at;
  };
  const band = (a, b, n) => { for (let i = 0; i < n; i++) { const j = (i + 1) % n; I.push(a + i, a + j, b + i, a + j, b + j, b + i); } }; // faces outward when b lies further along +z
  const cap = (r, n, x, y, z, a, kind, mud, ao, back) => { const at = P.length / 3; P.push(x, y, z); S.push(a, a, 1, 0); M.push(kind, mud, ao, 0); for (let i = 0; i < n; i++) { const j = (i + 1) % n; if (back) I.push(at, r + j, r + i); else I.push(at, r + i, r + j); } };
  const wrist = (z) => step01(-0.062, 0.006, z); // how much of the hand's turn a point near the wrist takes

  // the glove: from inside the sleeve, over the wrist and the palm to the knuckles
  const glove = [[-0.064, 0.03, 0.0245, 0.3], [-0.046, 0.0318, 0.0258, 0.6], [-0.022, 0.0335, 0.0265, 1], [-0.004, 0.0345, 0.0252, 1],
    [0.012, 0.0372, 0.0242, 1, 0.001], [0.03, 0.0445, 0.0248, 1, 0.004], [0.052, 0.0498, 0.0225, 1, 0.003], [0.075, 0.0505, 0.0195, 1, 0.001], [0.092, 0.049, 0.0172, 1], [0.102, 0.0445, 0.0142, 0.9], [0.1075, 0.036, 0.009, 0.8]];
  let prev = -1;
  for (const [z, rx, ry, ao, cx = 0] of glove) { const r = ring(24, cx, 0, z, rx, ry, 2.15 + 0.5 * step01(-0.01, 0.04, z), HAND, FORE, wrist(z), 0, z < 0 ? 0.3 : 0.38, ao, 0.13 * step01(0, 0.09, z), null, Math.max(0.8 * Math.exp(-(((z - 0.002) / 0.012) ** 2)), 0.4 * Math.exp(-(((z - 0.094) / 0.008) ** 2)))); if (prev >= 0) band(prev, r, 24); prev = r; }
  cap(prev, 24, 0, 0, 0.1095, HAND, 0, 0.5, 0.8);

  FINGERS.forEach(([bx, by, bz, l1, l2, l3, r], f) => {
    const b = HAND + 1 + f * 3, thumb = f === 4, n = 12, L = l1 + l2 + l3, h = r * 0.85, rt = r * 0.9, fat = thumb ? 1.22 : 1;
    // rings: in the palm, then three round each joint (the middle one shared by the bones either side, and proud, as a knuckle is), then the rounded tip
    const rows = [[thumb ? -0.022 : -0.016, 1.02 * fat, HAND, HAND, 1], [-h, 1.04 * fat, HAND, b, 1], [0, 1.1 * fat, HAND, b, 0.5], [h, 1.05 * fat, b, b, 1], [l1 * 0.5, fat, b, b, 1],
      [l1 - h, 1.0, b, b + 1, 1], [l1, 1.07, b, b + 1, 0.5], [l1 + h, 0.99, b + 1, b + 1, 1], [l1 + l2 * 0.5, 0.95, b + 1, b + 1, 1],
      [l1 + l2 - h * 0.9, 0.95, b + 1, b + 2, 1], [l1 + l2, 1.0, b + 1, b + 2, 0.5], [l1 + l2 + h * 0.9, 0.93, b + 2, b + 2, 1]];
    for (const a of [0, 0.6, 1.05, 1.38]) rows.push([L - rt + rt * Math.sin(a), 0.9 * Math.cos(a), b + 2, b + 2, 1]);
    let last = -1;
    rows.forEach(([z, k, a, c, w], i) => {
      const at = ring(n, bx, by + (w === 0.5 ? r * 0.06 : 0), bz + z, r * k * 1.04, r * k * 0.96, 2.25, a, c, w, 0, 0.32 + 0.22 * step01(0, L, z), thumb ? 0.9 : 0.62 + 0.38 * step01(0, l1, z), 0, null, w === 0.5 ? 1 : w === 1 && a !== c ? 0.35 : i > 0 && rows[i - 1][4] === 0.5 ? 0.35 : 0);
      if (i) band(last, at, n); else cap(at, n, bx, by, bz + z, HAND, 0, 0.4, 0.5, true);
      last = at;
    });
    cap(last, n, bx, by, bz + L, b + 2, 0, 0.85, 1);
  });

  // the sleeve of the oversuit, from the shoulder down over the glove to a tight dark band at the wrist: loose, so it stands in folds, most at the elbow and above the band
  const girth = [[-L1 - L2 - 0.5, 0.064], [-L1 - L2, 0.06], [-0.4, 0.055], [-L2, 0.049], [-0.18, 0.045], [-0.115, 0.0425], [-0.08, 0.0395], [-0.058, 0.0368], [-0.02, 0.0368]];
  const thick = (z) => { let i = 1; while (i < girth.length - 1 && girth[i][0] < z) i++; const a = girth[i - 1], b = girth[i]; return lerp(a[1], b[1], clamp((z - a[0]) / (b[0] - a[0]), 0, 1)); };
  prev = -1;
  for (let z = -L1 - L2 - 0.5; z < -0.0215;) { // on past the shoulder too, so that its end is never in the picture
    const fold = (0.035 + 0.05 * Math.exp(-(((z + L2) / 0.07) ** 2)) + 0.04 * step01(-0.17, -0.1, z)) * step01(-0.05, -0.066, z), r = thick(z), up = z < -0.11, cuff = step01(-0.064, -0.054, z);
    const at = ring(20, 0, 0, z, r, r * 0.9, 2, up ? UPPER : HAND, FORE, up ? step01(-L2 + 0.05, -L2 - 0.05, z) : wrist(z), 1, 0.26 + 0.14 * Math.exp(-(((z + L2) / 0.09) ** 2)), 1 - 0.68 * cuff, 0,
      (th) => 1 + fold * (0.6 * Math.sin(z * 95 + 1.7 * Math.sin(th + z * 9)) + 0.45 * Math.sin(z * 150 + 2.3 * Math.sin(2 * th + 1 + z * 5)) + 0.35 * Math.sin(3 * th + z * 40)));
    if (prev >= 0) band(prev, at, 20); else cap(at, 20, 0, 0, z - 0.02, UPPER, 1, 0.4, 1, true);
    prev = at; z += z < -L1 - L2 - 0.02 ? 0.1 : z < -L2 - 0.07 ? 0.024 : 0.0115;
  }
  for (const [z, r, ao] of [[-0.0175, 0.0352, 0.3], [-0.021, 0.032, 0.12]]) { const at = ring(20, 0, 0, z, r, r * 0.9, 2, HAND, FORE, wrist(z), 1, 0.3, ao); band(prev, at, 20); prev = at; } // the band's edge, turned in against the glove

  // smooth normals from the one arm, then the other arm as its mirror image: the same points, its own bones, wound the other way
  const one = new THREE.BufferGeometry(); one.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); one.setIndex(I); one.computeVertexNormals();
  const nor = one.attributes.normal.array, count = P.length / 3; one.dispose();
  for (let i = 0; i < count; i++) { const ny = nor[i * 3 + 1]; M[i * 4 + 1] = clamp(M[i * 4 + 1] + (ny < 0 ? -0.3 * ny : -0.14 * ny), 0, 1); } // mud keeps to the underside
  const pos = new Float32Array(count * 6), normal = new Float32Array(count * 6), skin = new Float32Array(count * 8), mat = new Float32Array(count * 8), index = new Uint16Array(I.length * 2);
  pos.set(P); pos.set(P, count * 3); normal.set(nor); normal.set(nor, count * 3); skin.set(S); mat.set(M);
  for (let i = 0; i < count; i++) { const k = (count + i) * 4; skin[k] = S[i * 4] + N; skin[k + 1] = S[i * 4 + 1] + N; skin[k + 2] = S[i * 4 + 2]; skin[k + 3] = S[i * 4 + 3]; mat[k] = M[i * 4]; mat[k + 1] = M[i * 4 + 1]; mat[k + 2] = M[i * 4 + 2]; mat[k + 3] = 1; }
  index.set(I); for (let i = 0; i < I.length; i += 3) { index[I.length + i] = I[i] + count; index[I.length + i + 1] = I[i + 2] + count; index[I.length + i + 2] = I[i + 1] + count; }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(normal, 3));
  g.setAttribute('aSkin', new THREE.BufferAttribute(skin, 4)); g.setAttribute('aMat', new THREE.BufferAttribute(mat, 4)); g.setIndex(new THREE.BufferAttribute(index, 1));
  return g;
}

/** A small repeating texture of noise for dirt, scuffs and folds: broad in r, fine in g, creased in b, middling in a. */
function grainTexture(size = 128) {
  const data = new Uint8Array(size * size * 4);
  const mix = (x, y, s) => { let h = Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(s, 83492791); h = Math.imul(h ^ (h >>> 15), 0x2c1b3c6d); h = Math.imul(h ^ (h >>> 12), 0x297a2d39); return ((h ^ (h >>> 15)) >>> 0) / 4294967296; };
  const vn = (x, y, per, seed) => { const xi = Math.floor(x), yi = Math.floor(y), u = smooth(x - xi), v = smooth(y - yi), h = (i, j) => mix(((i % per) + per) % per, ((j % per) + per) % per, seed); return lerp(lerp(h(xi, yi), h(xi + 1, yi), u), lerp(h(xi, yi + 1), h(xi + 1, yi + 1), u), v); };
  const fb = (u, v, per, seed, o) => { let s = 0, a = 0.5, n = 0; for (let i = 0; i < o; i++) { s += a * vn(u * per, v * per, per, seed + i * 7); n += a; per *= 2; a *= 0.5; } return s / n; };
  const byte = (v) => clamp(Math.round(((v - 0.5) * 1.9 + 0.5) * 255), 0, 255);
  for (let y = 0, k = 0; y < size; y++) for (let x = 0; x < size; x++, k += 4) {
    const u = x / size, v = y / size;
    data[k] = byte(fb(u, v, 3, 1, 4)); data[k + 1] = byte(fb(u, v, 10, 40, 3)); data[k + 2] = clamp(Math.round((1 - Math.abs(2 * fb(u, v, 5, 80, 3) - 1) * 3.2) * 255), 0, 255); data[k + 3] = byte(fb(u, v, 6, 120, 3));
  }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.minFilter = THREE.LinearMipmapLinearFilter; t.magFilter = THREE.LinearFilter; t.generateMipmaps = true; t.needsUpdate = true;
  return t;
}

const VERT = /* glsl */ `
  uniform mat4 uBones[${N * 2}];
  attribute vec4 aSkin, aMat;
  varying vec3 vView, vNormal, vObj, vObjN; varying vec4 vMat; varying float vCrease;
  void main() {
    mat4 m = uBones[int(aSkin.x + 0.5)] * aSkin.z + uBones[int(aSkin.y + 0.5)] * (1.0 - aSkin.z);
    vec4 mv = modelViewMatrix * (m * vec4(position, 1.0));
    vView = mv.xyz; vNormal = normalMatrix * (mat3(m) * normal); vObj = position; vObjN = normal; vMat = aMat; vCrease = aSkin.w;
    gl_Position = projectionMatrix * mv;
  }`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uGrain; uniform vec3 uGlove, uSuit, uMud, uDayCol, uDayAt; uniform float uWet, uRoom, uDay, uEye;
  varying vec3 vView, vNormal, vObj, vObjN; varying vec4 vMat; varying float vCrease;
  ${LAMP_GLSL}
  // the grain laid on from three sides of the arm as it was built, so it stays put on the cloth however the arm bends
  vec4 lay(vec3 p, vec3 w) { return w.x * texture2D(uGrain, p.zy) + w.y * texture2D(uGrain, p.xz) + w.z * texture2D(uGrain, p.xy); }
  // the same for what is seen much enlarged: eased between texels, so their grid does not show as facets
  vec2 ease(vec2 uv) { uv = uv * 128.0 + 0.5; vec2 f = fract(uv); return (floor(uv) + f * f * (3.0 - 2.0 * f) - 0.5) / 128.0; }
  vec4 broad(vec3 p, vec3 w) { return w.x * texture2D(uGrain, ease(p.zy)) + w.y * texture2D(uGrain, ease(p.xz)) + w.z * texture2D(uGrain, ease(p.xy)); }
  float ggx(float nh, float r) { float a = r * r, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
  void main() {
    vec3 w = pow(abs(normalize(vObjN)), vec3(4.0)); w /= w.x + w.y + w.z;
    float sleeve = step(0.5, vMat.x);
    // cloth creases round the arm, so its grain is read stretched that way; the two arms are dirtied differently
    vec3 p = vObj + vMat.w * vec3(0.37, 0.11, 0.23), q = p * mix(vec3(1.0), vec3(0.5, 0.5, 1.0), sleeve);
    vec4 a = broad(q * 4.1, w), b = lay(q * 15.0 + 0.31, w), c = lay(p * 47.0 + 0.57, w);
    vec4 s = broad(vec3(p.xy * 9.0, p.z * 2.3) + 0.7, w); // what is wiped on runs the way the arm is dragged
    float line = vCrease * smoothstep(0.35, 0.95, lay(vec3(p.xy * 5.0, p.z * 38.0), w).b); // wrinkles across a knuckle, where dirt gathers
    float m = vMat.y + (a.r - 0.5) * 0.6 + (s.r - 0.5) * 0.55 + (b.a - 0.5) * 0.15 + line * 0.22;
    // the glove: dipped PVC, its skin like orange peel, rubbed pale and dull where it has been dragged over rock
    float scuff = smoothstep(0.5, 0.8, b.r * 0.6 + a.a * 0.55);
    vec3 glove = uGlove * mix(0.7, 1.15, a.a); glove = mix(glove, glove * 0.5 + vec3(0.035), scuff * 0.6);
    float hg = b.b * 0.0005 + c.g * 0.00022 + a.r * 0.0008 - line * 0.0007; glove *= 1.0 - 0.3 * line;
    // the oversuit: coated cloth standing in folds, dark in their creases, the coating worn on their crests
    vec3 suit = uSuit * mix(0.6, 1.1, a.a) * mix(0.72, 1.0, b.b); suit = mix(suit, suit * 0.55 + vec3(0.03), smoothstep(0.55, 0.85, a.r) * 0.5);
    float hs = a.r * 0.004 + b.b * 0.0012 + b.g * 0.0006 + c.g * 0.0002;
    vec3 albedo = mix(glove, suit, sleeve); float h = mix(hg, hs, sleeve);
    // mud: a thin smear dried over the lot, thickest underneath, and caked on in places, slick where it is fresh
    float film = smoothstep(0.1, 0.75, m) * 0.66, mud = smoothstep(0.58, 0.84, m + (c.r - 0.5) * 0.22 + (b.g - 0.5) * 0.12), dry = smoothstep(0.45, 0.75, c.a * 0.5 + b.g * 0.6);
    vec3 dirt = mix(uMud, vec3(dot(uMud, vec3(0.3, 0.6, 0.1))), 0.4) * 0.32; // greyer and darker than the floor's: fingers caked in bright mud look bare
    albedo = mix(albedo, dirt, film);
    albedo = mix(albedo, dirt * mix(0.7, 1.2, b.r) * mix(1.0, 1.3, dry), mud * 0.88); h = mix(h, h * 0.35, mud) + mud * (b.r * 0.0015 + c.r * 0.0004);
    float wet = clamp(uWet * (0.3 + a.g) + mud * 0.2 - dry * mud * 0.5 - film * 0.3, 0.0, 1.0);
    float rough = mix(mix(0.55 + 0.06 * sleeve + 0.2 * scuff * (1.0 - sleeve) + 0.2 * film, 0.3 + 0.04 * sleeve, wet), mix(0.8, 0.38, wet), mud); albedo *= mix(1.0, 0.72, wet);
    // the grain as a slope of the surface, from how its height changes across the picture
    vec3 N = normalize(vNormal), dx = dFdx(vView), dy = dFdy(vView), r1 = cross(dy, N), r2 = cross(N, dx); float det = dot(dx, r1);
    N = normalize(abs(det) * N - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2));
    vec3 V = normalize(-vView), l; float ao = vMat.z;
    float power = lamp(vView, l), nl = dot(N, l), dif = max(nl * 0.9 + 0.1, 0.0), nh = max(dot(N, normalize(l + V)), 0.0), nv = max(dot(N, V), 0.0);
    float fres = 0.04 + 0.96 * pow(1.0 - nv, 5.0), spec = ggx(nh, rough) * mix(0.018, 0.04, wet) * (0.5 + fres * 6.0) * max(nl, 0.0);
    vec3 col = uLampCol * power * (albedo * dif / 3.14159 + spec) * ao;
    // what the lit rock a hand's width away throws back onto them, and daylight as far as it reaches
    float d = length(vView);
    col += uLampCol * uLampOn * albedo * ao * uRoom * 0.12 * (0.6 + 0.4 * nv);
    col += uDayCol * uDay * albedo * ao * (0.25 + 0.75 * max(dot(N, normalize(uDayAt - vView)), 0.0));
    col *= exp(-d * uMist * 1.5);
    // this near the lamp, and with the eye opened wide for a big dark room, an arm would burn out: it is shown as the eye would have it in a small place, and its brightest eased down
    col *= min(1.0, 1.6 / uEye); float peak = max(col.r, max(col.g, col.b)) * uEye, over = max(peak - 0.6, 0.0); col *= (min(peak, 0.6) + over / (1.0 + over / 0.6)) / max(peak, 1e-4);
    gl_FragColor = vec4(col, 1.0);
  }`;

// --- small vectors as plain arrays, so a frame makes no garbage
const V = () => [0, 0, 0];
const set = (o, x, y, z) => { o[0] = x; o[1] = y; o[2] = z; return o; };
const mad = (o, a, b, k) => { o[0] = a[0] + b[0] * k; o[1] = a[1] + b[1] * k; o[2] = a[2] + b[2] * k; return o; };
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (o, a, b) => set(o, a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]);
/** Makes `o` one long; if it has no length to speak of it becomes `fall` instead. */
const unit = (o, fall) => { const l = Math.hypot(o[0], o[1], o[2]); if (l > 1e-5) { o[0] /= l; o[1] /= l; o[2] /= l; } else set(o, fall[0], fall[1], fall[2]); return o; };
const square = (o, a) => mad(o, o, a, -dot(o, a)); // takes out of `o` what lies along the unit vector `a`
const rotX = (Y, Z, a) => { const c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < 3; k++) { const y = Y[k], z = Z[k]; Y[k] = y * c + z * s; Z[k] = z * c - y * s; } };
const rotY = (X, Z, a) => { const c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < 3; k++) { const x = X[k], z = Z[k]; X[k] = x * c - z * s; Z[k] = x * s + z * c; } };
const rotZ = (X, Y, a) => { const c = Math.cos(a), s = Math.sin(a); for (let k = 0; k < 3; k++) { const x = X[k], y = Y[k]; X[k] = x * c + y * s; Y[k] = y * c - x * s; } };
const UP = [0, 1, 0], DAY = { s: 0, reach: 5 };

// what a hand keeps from frame to frame: where the wrist is and how it moves, which way the fingers and the back of the hand
// point, the shoulder and the way the elbow is held, how the fingers are bent, and where on the rock it last took hold
const hand = (side) => ({ side, p: V(), v: V(), f: [0, 0, 1], n: [0, 1, 0], sh: V(), pole: [0, 0, -1], cur: new Float32Array(12), tgt: new Float32Array(12), tp: V(), was: V(), vt: V(), mode0: -2, tf: [0, 0, 1], tn: [0, 1, 0], tsh: V(), tpole: [0, 0, -1],
  cp: V(), cn: [0, 1, 0], from: V(), reach: 0.95, touch: false, dig: 0, carry: 1, w: 12, mode: -1, planted: false, anchor: 0, at: 0, lat: 0, fromS: 0 });

export class Hands {
  /** `lamp`: the uniforms every lit thing in the cave shares. `look`: { glove, suit, mud, wet, day }, colours linear. */
  constructor(lamp, look = {}) {
    this.bones = new Float32Array(N * 2 * 16); for (let i = 0; i < N * 2; i++) this.bones[i * 16] = this.bones[i * 16 + 5] = this.bones[i * 16 + 10] = this.bones[i * 16 + 15] = 1;
    this.grain = grainTexture();
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        ...lamp, uBones: { value: this.bones }, uGrain: { value: this.grain }, uWet: { value: look.wet ?? 0.75 }, uRoom: { value: 0.5 }, uDay: { value: 0 }, uEye: { value: 1 }, uDayAt: { value: new THREE.Vector3() },
        uGlove: { value: new THREE.Color().setRGB(...(look.glove || [0.018, 0.085, 0.27])) }, uSuit: { value: new THREE.Color().setRGB(...(look.suit || [0.3, 0.026, 0.018])) },
        uMud: { value: new THREE.Color().setRGB(...(look.mud || [0.16, 0.115, 0.075])) }, uDayCol: { value: new THREE.Color().setRGB(...(look.day || [0.5, 0.56, 0.62])) },
      },
    });
    this.mesh = new THREE.Mesh(buildArms(), this.material); this.mesh.frustumCulled = false; this.mesh.visible = false; // bones put it anywhere, so nothing can say it is out of sight
    this.group = new THREE.Group(); this.group.add(this.mesh);
    this.hands = [hand(1), hand(-1)]; this.live = false; this.pass = null; this.s = 0; this.t = 0; this.way = 1; this.fwd = true; this.moving = 0; this.scr = 0; this.knock = 0; this.knockHand = 1; this.bump = 0; this.bumpHand = 1; this.ease = 0; this.eye = 1; this.exposure = null; this.tightOn = false; this.pressHand = 1;
    this.q = {}; this.q2 = {}; this.E = V(); this.bv = V(); this.F = V(); this.R = V(); this.U = V(); this.BF = V(); this.BR = V(); this.BU = V(); this.out = V(); this.nrm = V();
    this.A = V(); this.B = V(); this.C = V(); this.D = V(); this.W = V(); this.Sh = V(); this.El = V(); this.hx = V(); this.hn = V(); this.hf = V(); this.X = V(); this.Y = V(); this.Z = V(); this.O = V();
    this.fr = [V(), V(), V(), V(), V(), V(), V(), V(), V()]; this.og = [V(), V(), V()];
  }

  /** What happened to the caver this frame, as the body tells it. */
  event(name, d = {}) {
    if (name === 'knock') { this.knock = 0.7; this.knockHand = this.caver ? -(this.caver.hand < 0 ? -1 : 1) : 1; }
    else if (name === 'bump') { this.bump = 0.5; this.bumpHand = d.pan ? Math.sign(d.pan) : this.caver?.hand < 0 ? -1 : 1; }
    else if (name === 'free') this.ease = 1.2;
    else if (name === 'stroke') { for (const h of this.hands) if (h.side === d.hand && h.touch) mad(h.v, h.v, h.cn, -0.1); } // the palm that has just come down takes the weight, and gives a little
  }

  /** A point of the drawn rock: the section at `s`, towards the angle `th` round its middle. Leaves how far out it is in `this.rad`. */
  _surf(s, th, out) {
    const a = this.pass.at(s, this.q2), hw = a.w / 2, hh = a.h / 2, cr = Math.cos(a.roll), sr = Math.sin(a.roll), ct = Math.cos(th), st = Math.sin(th);
    const rad = radius(hw, hh, a.n, ct, st), lx = ct * cr - st * sr, ly = ct * sr + st * cr, o = this.out;
    // which way the clear section itself faces there: steadier than the lumps on it
    let gx = Math.sign(ct) * Math.pow(Math.abs(ct) * rad / hw, a.n - 1) / hw, gy = Math.sign(st) * Math.pow(Math.abs(st) * rad / hh, a.n - 1) / hh; const gl = -(Math.hypot(gx, gy) || 1); gx /= gl; gy /= gl;
    for (let k = 0; k < 3; k++) { o[k] = a.R[k] * lx + a.U[k] * ly; out[k] = a.pos[k] + a.U[k] * hh + o[k] * rad; this.nrm[k] = a.R[k] * (gx * cr - gy * sr) + a.U[k] * (gx * sr + gy * cr); }
    const d = relief(out[0], out[1], out[2], Math.min(a.w, a.h), a.rough, clamp(-st, 0, 1) * step01(0.2, 0.7, a.mud));
    this.rad = rad + d; return mad(out, out, o, d);
  }
  /** The angle round the section at `s` of a place on the floor (0) or the roof (1) `c` metres to the right, or on the right (2) or left (3) wall `c` metres up. */
  _angle(s, kind, c) {
    const a = this.pass.at(s, this.q2), hw = a.w / 2, hh = a.h / 2;
    if (kind < 2) { const x = clamp(c, -0.8 * hw, 0.8 * hw), y = hh * Math.pow(1 - Math.pow(Math.abs(x) / hw, a.n), 1 / a.n); return Math.atan2(kind ? y : -y, x); }
    const y = clamp(c - hh, -0.85 * hh, 0.85 * hh), x = hw * Math.pow(1 - Math.pow(Math.abs(y) / hh, a.n), 1 / a.n); return Math.atan2(y, kind === 2 ? x : -x);
  }
  // a place in the body's own frame: x to its right, y up, z ahead
  _put(o, x, y, z) { const R = this.BR, U = this.BU, F = this.BF; return set(o, R[0] * x + U[0] * y + F[0] * z, R[1] * x + U[1] * y + F[1] * z, R[2] * x + U[2] * y + F[2] * z); }
  _fingers(t, mcp, pip, spread, yaw, pitch, curl) { for (let i = 0; i < 4; i++) { t[i] = mcp + 0.03 * i; t[4 + i] = pip + 0.05 * i; } t[8] = spread; t[9] = yaw; t[10] = pitch; t[11] = curl; }

  /** Once a frame, after the camera has been put at the eye. */
  update(dt, c, camera) {
    if (!c?.passage) return;
    dt = clamp(dt || 0, 0, 0.1); this.caver = c;
    const pass = c.passage, q = pass.at(c.s, this.q), face = c.face < 0 ? -1 : 1, cr = Math.cos(q.roll), sr = Math.sin(q.roll), E = this.E, F = this.F, R = this.R, U = this.U, low = c.posture === 'crawl' || c.posture === 'flat';
    const snap = !this.live || pass !== this.pass || Math.abs(c.s - this.s) > 0.8; // put somewhere else altogether: nothing to carry over
    this.pass = pass; this.s = c.s; this.live = true; this.face = face; this.t += dt; this.mesh.visible = true;
    for (let k = 0; k < 3; k++) { F[k] = q.T[k] * face; R[k] = (q.R[k] * cr + q.U[k] * sr) * face; U[k] = q.U[k] * cr - q.R[k] * sr; }
    const cp = camera.position, bv = this.bv;
    if (snap || dt < 1e-4) set(bv, 0, 0, 0); else set(bv, clamp((cp.x - E[0]) / dt, -12, 12), clamp((cp.y - E[1]) / dt, -12, 12), clamp((cp.z - E[2]) / dt, -12, 12));
    set(E, cp.x, cp.y, cp.z);
    // what the shoulders hang from: standing, it turns with the eyes; in a tube or sideways in a rift it lies along the passage
    const BF = this.BF, BR = this.BR, BU = this.BU;
    if (!low && !c.side) { let yaw = c.yaw; if (c.posture === 'stoop') yaw = c.axis + clamp(wrap(c.yaw - c.axis), -0.7, 0.7); set(BF, Math.sin(yaw), 0, Math.cos(yaw)); set(BR, -BF[2], 0, BF[0]); set(BU, 0, 1, 0); }
    else { set(BF, F[0], F[1], F[2]); set(BR, R[0], R[1], R[2]); set(BU, U[0], U[1], U[2]); }
    if (Math.abs(c.vel) > 0.02) this.way = Math.sign(c.vel);
    this.fwd = this.way * face >= 0; this.moving += (clamp(Math.abs(c.vel) * 6, 0, 1) - this.moving) * (1 - Math.exp(-8 * dt));
    this.scr += ((c.wedged ? 1 : 0) - this.scr) * (1 - Math.exp(-(c.wedged ? 9 : 4) * dt));
    this.knock = Math.max(0, this.knock - dt); this.bump = Math.max(0, this.bump - dt); this.ease = Math.max(0, this.ease - dt);
    const tight = c.tight > 0.3 || (this.tightOn && c.tight > 0.15); if (tight && !this.tightOn) this.pressHand = c.hand < 0 ? -1 : 1; this.tightOn = tight;
    for (let i = 0; i < 2; i++) { const h = this.hands[i]; this._aim(h, c, q, snap); this._follow(h, dt, snap); this._pose(h, c); }

    const u = this.material.uniforms, size = Math.min(q.w, q.h) / 2, day = c.cave?.site?.daylight || DAY, m = camera.matrixWorld.elements;
    // how far the eye has opened: told from outside if `exposure` is kept set, otherwise reckoned the way the picture's own is,
    // from the size of the place and the nearest rock
    const room = Math.min(0.5 * Math.sqrt(q.w * q.h), Math.max(2.2 * Math.min(q.h - c.eyeH, q.w / 2 - Math.abs(c.u), c.eyeH), 0.1)), eye = clamp(1.45 * Math.pow(Math.max(room, 0.1) / 0.39, room > 0.39 ? 2.25 : 1.7), 0.26, 400);
    this.eye = snap ? eye : this.eye + (eye - this.eye) * (1 - Math.exp(-(eye > this.eye ? 0.9 : 2.6) * dt)); u.uEye.value = this.exposure ?? this.eye;
    u.uRoom.value = 0.012 / (size * size + 0.012); u.uDay.value = Math.exp(-Math.max(0, c.s - day.s) / day.reach);
    const first = (c.cave?.main || pass).at(0, this.q2), x = first.pos[0] - cp.x, y = first.pos[1] + 1.4 - cp.y, z = first.pos[2] - cp.z;
    u.uDayAt.value.set(m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z); // into the camera's own space, where the lamp is
  }

  /** Decides where this hand wants to be, and how held, for the posture the body is in. */
  _aim(h, c, q, snap) {
    const side = h.side, post = c.posture, face = this.face, lead = side === (c.hand < 0 ? -1 : 1), t = h.tgt, E = this.E, F = this.F, U = this.U, stoop = post === 'stoop';
    h.reach = 0.95;
    let mode = 0, kind = -1, coord = 0, far = 0.4, hold = 1, cyc = 1, shift = 0, every = false, held = false, lift = 0.05, toe = 0, rise = 0;
    if (post === 'flat' && c.side) {
      // on the right side in a slot: the lower arm straight out ahead along its floor, feeling the way; the upper hand on the wall by the face
      if (side > 0) { mode = 1; kind = 0; coord = c.u + face * 0.015; far = 0.5; hold = 0.3; every = true; lift = 0.03; this._put(h.tsh, 0.02, -0.15, -0.15); this._put(h.tpole, 0.3, -1, 0.1); h.reach = 0.995; }
      else {
        mode = 2; far = 0.31; hold = 0.3; shift = 0.5; every = true; lift = 0.03; this._put(h.tsh, -0.05, 0.02, -0.3); this._put(h.tpole, 0.1, -1, -0.3);
        if (q.w / 2 + face * c.u < 0.36) { kind = face > 0 ? 3 : 2; coord = c.eyeH; rise = 0.25; } else { mode = 9; kind = 0; coord = c.u - face * 0.13; } // where the slot has opened out, the wall is too far: the floor will do
      }
    } else if (post === 'flat') { mode = 3; kind = 0; coord = c.u + face * side * 0.17; far = 0.5; lift = 0.022; this._put(h.tsh, side * 0.2, -0.045, -0.2); this._put(h.tpole, side, 0.15, -0.25); }
    else if (post === 'crawl') { mode = 4; kind = 0; coord = c.u + face * side * 0.15; far = 0.7 - 0.2 * step01(0.15, 0.7, -c.pitch); lift = 0.07; toe = 0.2; this._put(h.tsh, side * 0.19, -0.14, -0.1); this._put(h.tpole, side * 0.8, 0.3, -1); h.reach = 0.91; }
    else {
      this._put(h.tsh, side * 0.19, -0.23, -0.2); this._put(h.tpole, side * 0.4, -0.1, -1);
      const reach = q.w / 2 - side * face * c.u < 0.5; // is the wall on this hand's side near enough to lean on
      if (c.side) {
        // sideways in a rift: chest to the wall on the left, the right shoulder leading, its hand flat on the rock ahead
        if (side > 0) { mode = 5; kind = face > 0 ? 3 : 2; coord = c.eyeH - 0.14; far = 0.5; hold = 0.6; cyc = 2; every = true; lift = 0.04; rise = 0.5; this._put(h.tsh, 0.1, -0.28, -0.12); this._put(h.tpole, 0.5, -1, -0.3); }
        else this._put(h.tsh, -0.03, -0.22, -0.25);
      } else if (this.tightOn && side === this.pressHand) {
        // held close: a hand goes up to whatever is holding, the roof or the nearer wall
        if (c.by === 'h' && q.h - c.eyeH < 0.5) { mode = 6; kind = 1; coord = c.u + face * side * 0.1; far = 0.33; held = true; lift = 0; this._put(h.tsh, side * 0.19, -0.2, -0.05); this._put(h.tpole, side * 0.6, -1, -0.3); }
        else if (reach) { mode = 7; kind = face * side > 0 ? 2 : 3; coord = c.eyeH - 0.2; far = 0.42; hold = 0.6; cyc = 2; every = true; lift = 0.04; rise = 1.15; this._put(h.tpole, side * 0.3, -1, -0.4); }
      } else if (this.bump > 0 && side === this.bumpHand && reach) { mode = 7; kind = face * side > 0 ? 2 : 3; coord = c.eyeH - 0.2; far = 0.3; held = true; lift = 0; rise = 1.15; this._put(h.tpole, side * 0.3, -1, -0.4); }
    }
    // the helmet has met the roof: the free hand goes up and pats it, twice
    if (this.knock > 0 && side === this.knockHand && q.h - c.eyeH < 0.55) {
      mode = 8; kind = 1; coord = c.u + face * side * 0.07; far = post === 'crawl' || post === 'flat' ? 0.45 : 0.36; held = true; rise = 0; toe = 0.15; every = false;
      lift = 0.03 * (0.5 + 0.5 * Math.cos((0.7 - this.knock) * TAU / 0.24)) + 0.1 * step01(0.12, 0, this.knock);
      this._put(h.tpole, side * 0.6, -1, -0.3);
    }
    mad(h.tsh, h.tsh, this.BU, 0.006 * (c.lungs - 0.5)); // the chest lifts the shoulders as it fills

    if (kind < 0) {
      // nothing to hold: the arm hangs, below the picture unless one looks down, and swings a little with the walk
      const sw = 0.05 * side * Math.cos(Math.PI * (c.stroke + (c.hand > 0 ? 0 : 1))) * this.moving;
      this._put(h.tp, side * 0.23, (stoop ? -0.42 : -0.58) + 0.004 * (c.lungs - 0.5), (stoop ? 0.2 : 0.04) + sw); mad(h.tp, h.tp, E, 1);
      unit(this._put(h.tf, -side * 0.08, stoop ? -0.75 : -0.95, stoop ? 0.65 : 0.3), UP); this._put(h.tn, side, 0.1, 0.25);
      h.touch = false; h.planted = false; h.carry = 1; h.w = 10; h.dig = 0; h.at = c.s; h.mode = mode;
      this._fingers(t, 0.35, 0.55, 0.1, 0.5, 0.4, 0.3);
      return;
    }

    // where along the passage the palm takes hold: it stays there while the body moves past, then lifts and swings to the next
    // place, which is worked out ahead from how much of the stroke is left, so that it does not shift while the hand is on its way
    const L = (STROKE[post] || 0.5) / cyc, fresh = h.mode !== mode; let sH, up = lift, planted = false, swing = 1;
    if (held) sH = c.s + face * far;
    else {
      const ph = every ? frac(c.stroke * cyc + shift) : clamp(c.stroke, 0, 1), on = every || lead, near = far - hold * L, down = c.s + face * (this.fwd ? far : near);
      planted = on && ph < hold;
      if (fresh || snap) { h.anchor = c.s + face * (this.fwd ? far - ph * L : near + ph * L); h.lat = coord; set(h.from, h.p[0], h.p[1], h.p[2]); h.fromS = c.s + face * clamp(dot(mad(this.A, h.p, E, -1), F), near - L, far + L); }
      else if (planted && !h.planted) { h.anchor = Math.abs(h.at - down) < 0.1 ? h.at : down; h.lat = coord; } else if (!planted && h.planted) { set(h.from, h.was[0], h.was[1], h.was[2]); h.fromS = h.at; }
      if (planted) { sH = h.anchor = c.s + face * clamp((h.anchor - c.s) * face, near - 0.05, far + 0.05); coord = h.lat; up = 0; }
      else {
        swing = on ? smooth(clamp((ph - hold) / Math.max(1e-3, 1 - hold), 0, 1)) : hold >= 1 ? step01(0.06, 0.94, ph) : 1;
        sH = down + (!on && hold >= 1 ? this.way * (1 - ph) * L : 0); up = lift * Math.sin(Math.PI * swing) * this.moving;
        if (snap && swing < 1) { sH = h.fromS = c.s + face * (this.fwd ? near : far) - (hold >= 1 ? this.way * ph * L : 0); swing = 1; up = 0; } // put down afresh: it starts from where it would have lifted
      }
    }
    h.planted = planted; h.at = sH; h.mode = mode;
    const tip = mode === 1 && !planted ? 0.3 : 0;

    // the rock there, and how it lies: the palm's own patch, a point a finger's length on, and one to the side
    const th = this._angle(sH, kind, coord), P = this._surf(sH, th, h.cp), A = this.A, B = this.B, C = this.C, n = h.cn, f = h.tf;
    set(C, this.nrm[0], this.nrm[1], this.nrm[2]);
    this._surf(sH + face * 0.09, th, A); this._surf(sH, th + clamp(0.06 / this.rad, 0.02, 0.5), B);
    mad(A, A, P, -1); mad(B, B, P, -1); unit(cross(n, A, B), C); if (dot(n, C) < 0) set(n, -n[0], -n[1], -n[2]);
    unit(mad(n, n, C, 0.8), C); // half the lie of the lumps under the palm, half that of the passage wall: a hand bridges what is smaller than it
    // fingers the way the body is going, turned in a little or up the wall, and laid along the rock
    const cr = Math.cos(rise), sr = Math.sin(rise), ct = Math.cos(toe), st = Math.sin(toe) * side, sink = planted ? 0.003 : 0;
    for (let k = 0; k < 3; k++) f[k] = (F[k] * ct - this.R[k] * st) * cr + U[k] * sr;
    unit(square(f, n), F); set(h.tn, n[0], n[1], n[2]);
    for (let k = 0; k < 3; k++) { const on = P[k] + n[k] * (PALM - sink) - f[k] * HEEL; if (snap) h.from[k] = on; h.tp[k] = (swing < 1 ? lerp(h.from[k], on, swing) : on) + n[k] * up; }
    if (swing < 1 && this.moving < 0.98) {
      // between holds the hand goes straight; but if the body stops with a hand in mid-stride, it settles on the rock under it
      const sI = lerp(h.fromS, sH, swing), G = this._surf(sI, this._angle(sI, kind, coord), B);
      let d = 0; for (let k = 0; k < 3; k++) d += (G[k] - (h.tp[k] - n[k] * (PALM + up) + f[k] * HEEL)) * n[k];
      mad(h.tp, h.tp, n, d * (1 - this.moving));
    }
    if (tip) { const c2 = Math.cos(tip), s2 = Math.sin(tip); for (let k = 0; k < 3; k++) { const a = f[k], b = n[k]; f[k] = a * c2 + b * s2; h.tn[k] = b * c2 - a * s2; } } // fingers lifted off the rock, the heel of the hand still on it
    mad(A, h.tp, E, -1); mad(A, A, h.tsh, -1); const span = Math.hypot(A[0], A[1], A[2]);
    if (span > 0.85) { mad(h.tp, h.tp, A, (0.85 + 0.1 * Math.tanh((span - 0.85) / 0.1)) / span - 1); if (span > 1.05) { planted = false; up = 0.05; } } // out of reach, however the shoulder gives: the hand stops short
    const air = up > 0.006 || swing < 0.8; h.touch = swing > 0.8; h.carry = planted ? 0 : 1; h.w = planted ? 14 : 12; h.dig = 0;
    if (mode === 1) { if (planted) { this._fingers(t, 0.06, 0.22, 0.5, 0.8, 0.05, 0.15); h.dig = 0.004; } else this._fingers(t, 0.1 + 0.07 * Math.sin(this.t * 1.9), 0.26 + 0.1 * Math.sin(this.t * 2.6 + 1), 0.45, 0.75, 0.1, 0.2); }
    else if (mode === 2) { if (planted) this._fingers(t, -0.05, 0.7, 0.4, 0.7, 0.2, 0.4); else this._fingers(t, 0.1, 0.25, 0.5, 0.8, 0.1, 0.15); }
    else if (mode === 3) { if (planted) { this._fingers(t, -0.1, 0.7, 0.6, 0.8, 0.1, 0.35); h.dig = 0.006; } else if (air) this._fingers(t, 0.05, 0.2, 0.7, 0.85, 0.08, 0.1); else this._fingers(t, 0.04, 0.14, 0.75, 0.85, 0.04, 0.1); }
    else if (mode === 4) { if (air) this._fingers(t, 0.3, 0.45, 0.25, 0.6, 0.35, 0.25); else this._fingers(t, 0.05, 0.1, 0.9, 0.9, 0.03, 0.1); }
    else if (air) this._fingers(t, 0.15, 0.3, 0.4, 0.7, 0.2, 0.2); else this._fingers(t, 0, 0.08, 0.7, 0.85, 0.05, 0.1);
    if (this.ease > 0) this._fingers(t, 0.2, 0.32, 0.3, 0.6, 0.25, 0.2); // let go, and the hands slacken
  }

  /** Brings the hand after what it wants: a spring with no bounce for the wrist, a slower turn for the rest. */
  _follow(h, dt, snap) {
    const p = h.p, v = h.v, tp = h.tp, cur = h.cur, tgt = h.tgt;
    const was = h.was, step = Math.hypot(tp[0] - was[0], tp[1] - was[1], tp[2] - was[2]), same = !snap && h.mode === h.mode0 && step < 0.12 && dt > 1e-4; h.mode0 = h.mode;
    if (snap) { for (let k = 0; k < 3; k++) { p[k] = was[k] = tp[k]; v[k] = h.vt[k] = 0; h.f[k] = h.tf[k]; h.n[k] = h.tn[k]; h.sh[k] = h.tsh[k]; h.pole[k] = h.tpole[k]; } cur.set(tgt); return; }
    const w = h.w, e = Math.exp(-w * dt), kq = 1 - Math.exp(-12 * dt), ks = 1 - Math.exp(-7 * dt), kf = 1 - Math.exp(-14 * dt);
    for (let k = 0; k < 3; k++) {
      // While what the hand is after moves evenly the hand moves with it exactly, so it comes down where and when it should and
      // then stays put. When its aim changes altogether it keeps the speed it had, is carried along with the body (or, on the
      // rock, left where it is), and closes the distance like a spring with no bounce in it. `v` is its speed against its aim.
      const vt = same ? (tp[k] - was[k]) / dt : this.bv[k] * h.carry; was[k] = tp[k]; if (!same) v[k] += h.vt[k] - vt; h.vt[k] = vt;
      p[k] += vt * dt; const d = p[k] - tp[k], a = (v[k] + w * d) * dt; p[k] = tp[k] + (d + a) * e; v[k] = (v[k] - w * a) * e;
      h.f[k] += (h.tf[k] - h.f[k]) * kq; h.n[k] += (h.tn[k] - h.n[k]) * kq; h.sh[k] += (h.tsh[k] - h.sh[k]) * ks; h.pole[k] += (h.tpole[k] - h.pole[k]) * ks;
    }
    for (let i = 0; i < 12; i++) cur[i] += (tgt[i] - cur[i]) * kf;
  }

  /** Bone `i`: a frame of three unit vectors standing at `o`, where the point (bx, by, bz) of the arm as built is to go. */
  _bone(i, x, y, z, o, bx, by, bz, mir) {
    const m = this.bones, k = i * 16, x0 = x[0] * mir, x1 = x[1] * mir, x2 = x[2] * mir;
    m[k] = x0; m[k + 1] = x1; m[k + 2] = x2; m[k + 4] = y[0]; m[k + 5] = y[1]; m[k + 6] = y[2]; m[k + 8] = z[0]; m[k + 9] = z[1]; m[k + 10] = z[2];
    m[k + 12] = o[0] - x0 * bx - y[0] * by - z[0] * bz; m[k + 13] = o[1] - x1 * bx - y[1] * by - z[1] * bz; m[k + 14] = o[2] - x2 * bx - y[2] * by - z[2] * bz;
  }

  /** One finger or the thumb: splayed, bent at its three joints, and lifted at the knuckle as far as it takes to stay out of the rock. */
  _digit(h, i, splay, a1, a2, a3, roll, at) {
    const g = FINGERS[i], mir = h.side, r = g[6], X = this.X, Y = this.Y, Z = this.Z, O = this.O, W = this.W, fr = this.fr, og = this.og, cp = h.cp, cn = h.cn;
    for (let k = 0; k < 3; k++) O[k] = W[k] + this.hx[k] * g[0] * mir + this.hn[k] * g[1] + this.hf[k] * g[2];
    for (let pass = 0; ; pass++) {
      set(X, this.hx[0], this.hx[1], this.hx[2]); set(Y, this.hn[0], this.hn[1], this.hn[2]); set(Z, this.hf[0], this.hf[1], this.hf[2]);
      rotY(X, Z, splay * mir); rotX(Y, Z, a1); if (roll) rotZ(X, Y, roll * mir);
      let over = 0, len = 0;
      for (let j = 0; j < 3; j++) {
        if (j) rotX(Y, Z, j === 1 ? a2 : a3);
        set(fr[j * 3], X[0], X[1], X[2]); set(fr[j * 3 + 1], Y[0], Y[1], Y[2]); set(fr[j * 3 + 2], Z[0], Z[1], Z[2]);
        const o = og[j]; if (j) mad(o, og[j - 1], fr[j * 3 - 1], g[2 + j]); else set(o, O[0], O[1], O[2]);
        // how far the far end of this bone is under the rock, as an angle at the knuckle
        if (h.touch) { len += g[3 + j]; const d = r - (j === 2 ? h.dig : 0) - ((o[0] + Z[0] * g[3 + j] - cp[0]) * cn[0] + (o[1] + Z[1] * g[3 + j] - cp[1]) * cn[1] + (o[2] + Z[2] * g[3 + j] - cp[2]) * cn[2]); if (d / len > over) over = d / len; }
      }
      if (over < 0.004 || pass === 3) break;
      a1 -= Math.min(0.5, over * 1.05);
    }
    for (let j = 0, z = g[2]; j < 3; j++) { this._bone(at + j, fr[j * 3], fr[j * 3 + 1], fr[j * 3 + 2], og[j], g[0], g[1], z, mir); z += g[3 + j]; }
  }

  /** Finds the elbow for where the wrist has got to, and writes every bone of the arm. */
  _pose(h, c) {
    const mir = h.side, at = mir > 0 ? 0 : N, W = this.W, S = this.Sh, El = this.El, hx = this.hx, hn = this.hn, hf = this.hf, A = this.A, B = this.B, C = this.C, D = this.D, cur = h.cur, t = this.t;
    set(hf, h.f[0], h.f[1], h.f[2]); unit(hf, h.tf); set(hn, h.n[0], h.n[1], h.n[2]); unit(square(hn, hf), h.tn); if (Math.abs(dot(hn, hf)) > 0.01) unit(square(hn, hf), UP); cross(hx, hn, hf);
    // wedged, the hand that leads scrabbles for a hold; the other keeps still
    const scr = this.scr * (mir === (c.hand < 0 ? -1 : 1) ? 1 : 0), beat = scr * (0.6 + 0.4 * Math.sin(t * 2.3));
    for (let k = 0; k < 3; k++) W[k] = h.p[k] + hf[k] * 0.011 * beat * Math.sin(t * 21) + hx[k] * 0.006 * beat * Math.sin(t * 16.3 + 1);
    // the shoulder gives when the hand is further than the arm is long, and the elbow is held out the way the posture has it
    mad(S, this.E, h.sh, 1); mad(A, W, S, -1); let len = Math.hypot(A[0], A[1], A[2]); unit(A, this.BF);
    const most = (L1 + L2) * h.reach, least = 0.12; if (len > most || len < least) { len = clamp(len, least, most); mad(S, W, A, -len); }
    const along = (L1 * L1 - L2 * L2 + len * len) / (2 * len), out = Math.sqrt(Math.max(0, L1 * L1 - along * along));
    set(B, h.pole[0], h.pole[1], h.pole[2]); unit(square(B, A), this.BU); if (Math.abs(dot(B, A)) > 0.01) unit(square(B, A), this.BU);
    for (let k = 0; k < 3; k++) El[k] = S[k] + A[k] * along + B[k] * out;
    // the elbow stays inside the passage, and off the lens
    const q = this.pass.at(c.s + this.face * ((El[0] - this.E[0]) * this.F[0] + (El[1] - this.E[1]) * this.F[1] + (El[2] - this.E[2]) * this.F[2]), this.q2), hw = Math.max(0.01, q.w / 2 - 0.055), hh = Math.max(0.01, q.h / 2 - 0.055), cr = Math.cos(q.roll), sr = Math.sin(q.roll);
    let x = 0, y = 0; for (let k = 0; k < 3; k++) { const d = El[k] - q.pos[k] - q.U[k] * q.h / 2; x += d * (q.R[k] * cr + q.U[k] * sr); y += d * (q.U[k] * cr - q.R[k] * sr); }
    const fit = Math.pow(Math.pow(Math.abs(x) / hw, q.n) + Math.pow(Math.abs(y) / hh, q.n), 1 / q.n);
    if (fit > 1) { const dx = x / fit - x, dy = y / fit - y; for (let k = 0; k < 3; k++) El[k] += (q.R[k] * cr + q.U[k] * sr) * dx + (q.U[k] * cr - q.R[k] * sr) * dy; }
    mad(C, El, this.E, -1); const near = Math.hypot(C[0], C[1], C[2]); if (near < 0.14) { unit(C, B); mad(El, this.E, C, 0.14); }
    // nor may the forearm pass so near the lens that it is cut open by the front of the picture
    mad(C, W, El, -1); mad(D, this.E, El, -1); const along2 = clamp(dot(D, C) / (dot(C, C) || 1), 0, 0.85); mad(D, D, C, -along2); const clear = Math.hypot(D[0], D[1], D[2]);
    if (clear < 0.095) { unit(D, B); mad(El, El, D, -(0.095 - clear) / (1 - along2)); }
    // forearm from the elbow to the wrist, turned with the hand; upper arm from wherever that leaves the shoulder
    mad(C, W, El, -1); unit(C, A); mad(El, W, C, -L2);
    set(D, hx[0], hx[1], hx[2]); unit(square(D, C), B); cross(B, C, D); this._bone(at + FORE, D, B, C, El, 0, 0, -L2, mir);
    mad(A, El, S, -1); unit(A, C); mad(S, El, A, -L1); unit(square(D, A), hx); cross(B, A, D); this._bone(at + UPPER, D, B, A, S, 0, 0, -L1 - L2, mir);
    this._bone(at + HAND, hx, hn, hf, W, 0, 0, 0, mir);
    for (let i = 0; i < 4; i++) {
      const pip = cur[4 + i] + scr * 0.4 * Math.sin(t * 44 + i * 2.4 + 1);
      this._digit(h, i, FINGERS[i][7] * cur[8], cur[i] + scr * 0.22 * Math.sin(t * 38 + i * 1.9), pip, pip * 0.66, 0, at + HAND + 1 + i * 3);
    }
    this._digit(h, 4, cur[9], cur[10], cur[11], cur[11] * 1.2, THUMB_ROLL, at + HAND + 13);
  }

  dispose() { this.mesh.geometry.dispose(); this.material.dispose(); this.grain.dispose(); this.group.remove(this.mesh); this.caver = this.pass = null; }
}
