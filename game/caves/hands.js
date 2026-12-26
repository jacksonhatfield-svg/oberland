// The caver's own arms, seen from the helmet: gloves thick with mud and the sleeves of the oversuit, the nearest things in
// the picture. Both arms are one mesh of rings built here, bent in the shader by a handful of bones, and lit by the same lamp
// as the rock. Palms are put on the rock by the sections and the relief the rock itself was lofted from, so they meet what is drawn.
import * as THREE from 'three';
import { LAMP_GLSL, wallPoint } from './rock.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), lerp = (a, b, t) => a + (b - a) * t, smooth = (t) => t * t * (3 - 2 * t);
const step01 = (a, b, v) => smooth(clamp((v - a) / (b - a), 0, 1)), wrap = (a) => a - TAU * Math.round(a / TAU), frac = (v) => v - Math.floor(v);

// --- the arm, in metres, laid out straight along +z with the wrist at the origin, the back of the hand up (+y) and the
// thumb of a right hand towards +x. The left arm is the same mesh seen in a mirror, which its bones provide.
const L1 = 0.29, L2 = 0.265, PALM = 0.021, HEEL = 0.055, N = 19; // shoulder to elbow, elbow to wrist; half the palm's thickness; wrist to the middle of the palm; bones to an arm
const UPPER = 0, FORE = 1, HAND = 2, BACK = 18; // then three bones to each finger, the thumb last; and what the sleeve runs back into behind the shoulder
// where each finger leaves the palm, the lengths of its three bones, its radius, and which way it splays
const FINGERS = [
  [0.0345, -0.002, 0.094, 0.043, 0.026, 0.025, 0.0125, 0.17],
  [0.0115, 0.0005, 0.099, 0.047, 0.029, 0.026, 0.0128, 0.04],
  [-0.0115, -0.0005, 0.094, 0.043, 0.027, 0.025, 0.0122, -0.1],
  [-0.0345, -0.003, 0.084, 0.034, 0.021, 0.023, 0.0113, -0.24],
  [0.027, -0.004, 0.018, 0.04, 0.033, 0.03, 0.0142, 0],
];
const THUMB_ROLL = -1.15;
// how far the body goes on one stroke, and the width in which it turns with the eyes instead of lying along the passage: body.js keeps these to itself
const STROKE = { stand: 0.72, stoop: 0.62, crawl: 0.44, flat: 0.36, climb: 0.5 }, TURN = { stoop: 0.6, crawl: 1.0, flat: 1.5 };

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
  for (let z = -L1 - L2 - 0.49; z < -0.0215;) { // on past the shoulder too, and back behind the head, so that its end is never in the picture
    const fold = (0.035 + 0.05 * Math.exp(-(((z + L2) / 0.07) ** 2)) + 0.04 * step01(-0.17, -0.1, z)) * step01(-0.05, -0.066, z), r = thick(z), up = z < -0.11, cuff = step01(-0.064, -0.054, z);
    const back = z < -L1 - L2 + 0.04, at = ring(20, 0, 0, z, r, r * 0.9, 2, back ? BACK : up ? UPPER : HAND, back ? UPPER : FORE, back ? step01(-L1 - L2 + 0.04, -L1 - L2 - 0.06, z) : up ? step01(-L2 + 0.05, -L2 - 0.05, z) : wrist(z), 1, 0.26 + 0.07 * Math.exp(-(((z + L2) / 0.09) ** 2)), 1 - 0.68 * cuff, 0,
      (th) => 1 + fold * (0.6 * Math.sin(z * 95 + 1.7 * Math.sin(th + z * 9)) + 0.45 * Math.sin(z * 150 + 2.3 * Math.sin(2 * th + 1 + z * 5)) + 0.35 * Math.sin(3 * th + z * 40)));
    if (prev >= 0) band(prev, at, 20); else cap(at, 20, 0, 0, z - 0.02, BACK, 1, 0.4, 1, true);
    prev = at; z += z < -L1 - L2 - 0.09 ? 0.1 : z < -L2 - 0.07 ? 0.024 : 0.0115;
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
  uniform sampler2D uGrain; uniform vec3 uGlove, uSuit, uMud, uDayCol, uDayAt; uniform float uWet, uRoom, uDay, uEye; uniform vec2 uGain;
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
    float fres = 0.04 + 0.96 * pow(1.0 - nv, 5.0), spec = ggx(nh, rough) * mix(0.018, 0.04, wet) * (0.5 + fres * 2.5) * max(nl, 0.0);
    vec3 col = uLampCol * power * (albedo * dif / 3.14159 + spec) * ao;
    // what the lit rock a hand's width away throws back onto them, and daylight as far as it reaches
    float d = length(vView);
    col += uLampCol * uLampOn * albedo * ao * uRoom * 0.4 * (0.6 + 0.4 * nv);
    col += uDayCol * uDay * albedo * ao * (0.25 + 0.75 * max(dot(N, normalize(uDayAt - vView)), 0.0));
    col *= exp(-d * uMist * 1.5);
    // this near the lamp, and with the eye opened wide for a big dark room, an arm in the beam would burn out: each arm is turned
    // down by as much as keeps it in range (and no more, or one hanging in the dark would go black), and its brightest eased down
    col *= mix(uGain.x, uGain.y, vMat.w); float peak = max(col.r, max(col.g, col.b)) * uEye, over = max(peak - 0.6, 0.0); col *= (min(peak, 0.6) + over / (1.0 + over / 0.6)) / max(peak, 1e-4);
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
const UP = [0, 1, 0];

// what a hand keeps from frame to frame: where the wrist is and how it moves, which way the fingers and the back of the hand
// point, the shoulder and the way the elbow is held, how the fingers are bent, the hold it has on the rock (`aS`, `aC`) and,
// when it is on its way to another (`fly`: 1 in step with the stroke, 2 in its own time), where from and where to
const hand = (side, i) => ({ side, i, p: V(), v: V(), f: [0, 0, 1], n: [0, 1, 0], sh: V(), pole: [0, 0, -1], cur: new Float32Array(12), tgt: new Float32Array(12), tp: V(), was: V(), vt: V(), mode0: -2, tf: [0, 0, 1], tn: [0, 1, 0], tsh: V(), tpole: [0, 0, -1],
  cp: V(), cn: [0, 1, 0], from: V(), rel: false, touch: false, dig: 0, carry: 1, w: 13, gain: 1, mode: -1, kind: -1, planted: false, fixed: false, aS: 0, aC: 0, fly: 0, time: 0.34, k: 0, k0: 0, lS: 0, lC: 0, fS: 0, fC: 0 });

export class Hands {
  /**
   * `lamp`: the uniforms every lit thing in the cave shares. `look`: { glove, suit, mud, wet, day }, colours linear.
   * Three things may be set from outside before each update: `exposure` (how far the picture's eye has opened), and for
   * daylight `day` (0 to 1, how much reaches the caver) and `dayAt` (a Vector3, where it comes from).
   */
  constructor(lamp, look = {}) {
    this.bones = new Float32Array(N * 2 * 16); for (let i = 0; i < N * 2; i++) this.bones[i * 16] = this.bones[i * 16 + 5] = this.bones[i * 16 + 10] = this.bones[i * 16 + 15] = 1;
    this.grain = grainTexture();
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERT, fragmentShader: FRAG,
      uniforms: {
        ...lamp, uBones: { value: this.bones }, uGrain: { value: this.grain }, uWet: { value: look.wet ?? 0.75 }, uRoom: { value: 0.5 }, uDay: { value: 0 }, uEye: { value: 1 }, uGain: { value: new THREE.Vector2(1, 1) }, uDayAt: { value: new THREE.Vector3() },
        uGlove: { value: new THREE.Color().setRGB(...(look.glove || [0.018, 0.085, 0.27])) }, uSuit: { value: new THREE.Color().setRGB(...(look.suit || [0.3, 0.026, 0.018])) },
        uMud: { value: new THREE.Color().setRGB(...(look.mud || [0.16, 0.115, 0.075])) }, uDayCol: { value: new THREE.Color().setRGB(...(look.day || [3.0, 3.35, 3.7])) },
      },
    });
    this.mesh = new THREE.Mesh(buildArms(), this.material); this.mesh.frustumCulled = false; this.mesh.visible = false; // bones put it anywhere, so nothing can say it is out of sight
    this.group = new THREE.Group(); this.group.add(this.mesh);
    this.hands = [hand(1, 0), hand(-1, 1)]; this.live = false; this.pass = null; this.s = 0; this.t = 0; this.way = 1; this.fwd = true; this.g = 1; this.turn = 0; this.cph = 1; this.sph = 0; this.moving = 0; this.wade = 0; this.scr = 0;
    this.knock = 0; this.knockHand = 1; this.bump = 0; this.bumpHand = 1; this.ease = 0; this.eye = 1; this.exposure = null; this.day = 0; this.dayAt = null; this.tightOn = false; this.pressHand = 1; this.ss = 0; this.sc = 0; this.xb = 0; this.fz = 0.6; this.rad = 1;
    this.q = {}; this.q2 = {}; this.g2 = {}; this.E = V(); this.bv = V(); this.F = V(); this.R = V(); this.U = V(); this.BF = V(); this.BR = V(); this.BU = V(); this.mid = V(); this.G = V();
    this.A = V(); this.B = V(); this.C = V(); this.D = V(); this.W = V(); this.Sh = V(); this.El = V(); this.hx = V(); this.hn = V(); this.hf = V(); this.X = V(); this.Y = V(); this.Z = V(); this.O = V();
    this.fr = [V(), V(), V(), V(), V(), V(), V(), V(), V()]; this.og = [V(), V(), V()];
  }

  /** What happened to the caver this frame, as the body tells it. */
  event(name, d = {}) {
    if (name === 'knock') { this.knock = 0.9; this.knockHand = this.caver ? -(this.caver.hand < 0 ? -1 : 1) : 1; }
    else if (name === 'bump') { this.bump = 0.5; this.bumpHand = d.pan ? Math.sign(d.pan) : this.caver?.hand < 0 ? -1 : 1; }
    else if (name === 'free') this.ease = 1.2;
    else if (name === 'stroke') { for (let i = 0; i < 2; i++) { const h = this.hands[i]; if (h.side === d.hand && h.kind === 0 && h.touch) mad(h.v, h.v, h.cn, -0.07); } } // the palm that has just come down takes the weight, and gives a little
  }

  /** The drawn rock at `s`, towards the angle `th` round the section. Leaves the middle of that section in `this.mid` and how far out the rock is in `this.rad`. */
  _rock(s, th, out) {
    wallPoint(this.pass, s, th, out, this.q2); const a = this.q2, m = this.mid;
    for (let k = 0; k < 3; k++) m[k] = a.pos[k] + a.U[k] * a.h / 2;
    this.rad = Math.hypot(out[0] - m[0], out[1] - m[1], out[2] - m[2]); return out;
  }
  /**
   * Finds the rock at `s` on the floor (kind 0) or the roof (1) `c` metres to the right of the thread, or on the right (2) or left (3)
   * wall `c` metres above the floor line: the point goes into `out`, and its angle round the section is returned.
   */
  _find(s, kind, c, out) {
    const a = this.pass.at(s, this.q2), hw = a.w / 2, hh = a.h / 2, cr = Math.cos(a.roll), sr = Math.sin(a.roll), flat = kind < 2;
    c = flat ? clamp(c, -0.82 * hw, 0.82 * hw) : clamp(c - hh, -0.85 * hh, 0.85 * hh);
    let th = flat ? Math.atan2(kind ? hh : -hh, c) : Math.atan2(c, kind === 2 ? hw : -hw);
    for (let i = 0; ; i++) { // the rock is not where the plain section would have it, so look, and turn towards what was asked for
      this._rock(s, th, out); if (i === 2) return th;
      let x = 0, y = 0; const m = this.mid, q = this.q2; for (let k = 0; k < 3; k++) { const d = out[k] - m[k]; x += d * (q.R[k] * cr + q.U[k] * sr); y += d * (q.U[k] * cr - q.R[k] * sr); }
      th += flat ? clamp((c - x) / (Math.abs(y) > 0.03 ? -y : kind ? -0.03 : 0.03), -0.4, 0.4) : clamp((c - y) / (Math.abs(x) > 0.03 ? x : kind === 2 ? 0.03 : -0.03), -0.4, 0.4);
    }
  }
  /** The rock a palm would lie on at `s`: the point into `h.cp`, and which way it faces into `h.cn`, taken across a hand's breadth and not from every lump. */
  _touch(h, s, cc, kind) {
    const P = h.cp, A = this.A, B = this.B, C = this.C, n = h.cn, th = kind === 4 ? cc : this._find(s, kind, cc, P); if (kind === 4) this._rock(s, th, P);
    const m = this.mid, arc = clamp(0.08 / Math.max(this.rad, 0.05), 0.02, 0.6); unit(set(C, m[0] - P[0], m[1] - P[1], m[2] - P[2]), UP); // towards the middle of the passage: the side the hand is on
    this._rock(s + 0.09, th, A); this._rock(s - 0.09, th, B); mad(A, A, B, -1); this._rock(s, th + arc, B); mad(B, B, P, -1);
    unit(cross(n, A, B), C); if (dot(n, C) < 0) set(n, -n[0], -n[1], -n[2]);
  }
  // a place in the body's own frame: x to its right, y up, z ahead
  _put(o, x, y, z) { const R = this.BR, U = this.BU, F = this.BF; return set(o, R[0] * x + U[0] * y + F[0] * z, R[1] * x + U[1] * y + F[1] * z, R[2] * x + U[2] * y + F[2] * z); }
  _fingers(t, mcp, pip, spread, yaw, pitch, curl) { for (let i = 0; i < 4; i++) { t[i] = mcp + 0.03 * i; t[4 + i] = pip + 0.05 * i; } t[8] = spread; t[9] = yaw; t[10] = pitch; t[11] = curl; }

  /**
   * Where on the rock a hold `zb` metres ahead of the body is, left in `this.ss` (distance along the passage) and `this.sc`: for the
   * floor and the roof `xb` metres to the body's right, as metres right of the thread; for a wall `xb` above the floor line; for
   * a climb (kind 4) `zb` above the eye and `xb` round to the side on the wall the body faces, as an angle round the section.
   */
  _spot(c, kind, zb, xb) {
    if (kind < 2) { this.ss = c.s + this.g * (zb * this.cph + xb * this.sph); this.sc = c.u + this.face * (xb * this.cph - zb * this.sph); if (!kind) this._clear(c); return; }
    if (kind < 4) { this.ss = c.s + this.g * zb; this.sc = xb; return; }
    const D = this._put(this.D, xb, zb, this.fz), T = this.q.T, s = this.ss = c.s + dot(D, T), a = this.pass.at(s, this.q2), cr = Math.cos(a.roll), sr = Math.sin(a.roll);
    let x = 0, y = 0; for (let k = 0; k < 3; k++) { const d = this.E[k] + D[k] - a.pos[k] - a.U[k] * a.h / 2; x += d * (a.R[k] * cr + a.U[k] * sr); y += d * (a.U[k] * cr - a.R[k] * sr); }
    this.sc = Math.atan2(y, x);
  }
  /** A hold on the floor is never taken inside a fallen block: it is moved out to the block's edge. */
  _clear(c) {
    const list = c.cave?.site?.blocks; if (!list || this.pass !== c.cave.main) return;
    for (let i = 0; i < list.length; i++) {
      const b = list[i], r = b.r * 1.25 + 0.07; let ds = this.ss - b.s, du = this.sc - b.u; if (ds * ds + du * du >= r * r) continue;
      if (Math.abs(ds) + Math.abs(du) < 0.02) { ds = c.s - b.s; du = c.u - b.u; } const l = Math.hypot(ds, du) || 1; this.ss = b.s + ds / l * r; this.sc = b.u + du / l * r;
    }
  }
  /** How far ahead of the body a hold is, the other way about; for the floor and the roof, how far to its right goes into `this.xb`. */
  _along(c, kind, s, cc) { const al = (s - c.s) * this.g; if (kind > 1) return al; const lat = (cc - c.u) * this.face; this.xb = lat * this.cph + al * this.sph; return al * this.cph - lat * this.sph; }
  /** Sends a hand off to the hold just found, in its own time, from wherever it is, `far` metres away. `rel`: it was going along with the body, and sets out as part of it. */
  _send(h, rel, far) { h.time = clamp(0.26 + 0.45 * far, 0.3, 0.55); h.lS = this.ss; h.lC = this.sc; h.fly = 2; h.k = 0; h.planted = h.fixed = false; h.rel = rel; for (let k = 0; k < 3; k++) { h.from[k] = h.p[k] - (rel ? this.E[k] : 0); h.was[k] = h.p[k]; h.v[k] = 0; } }

  /** Once a frame, after the camera has been put at the eye. */
  update(dt, c, camera) {
    if (!c?.passage) return;
    dt = clamp(dt || 0, 0, 0.1); this.caver = c;
    const pass = c.passage, post = c.posture, q = pass.at(c.s, this.q), face = c.face < 0 ? -1 : 1, cr = Math.cos(q.roll), sr = Math.sin(q.roll), E = this.E, F = this.F, R = this.R, U = this.U;
    const low = post === 'crawl' || post === 'flat', climb = post === 'climb';
    const snap = !this.live || pass !== this.pass || Math.abs(c.s - this.s) > 0.8; // put somewhere else altogether: nothing to carry over
    this.pass = pass; this.s = c.s; this.live = true; this.face = face; this.t += dt; this.mesh.visible = true;
    for (let k = 0; k < 3; k++) { F[k] = q.T[k] * face; R[k] = (q.R[k] * cr + q.U[k] * sr) * face; U[k] = q.U[k] * cr - q.R[k] * sr; }
    const cp = camera.position, bv = this.bv;
    if (snap || dt < 1e-4) set(bv, 0, 0, 0); else set(bv, clamp((cp.x - E[0]) / dt, -12, 12), clamp((cp.y - E[1]) / dt, -12, 12), clamp((cp.z - E[2]) / dt, -12, 12));
    set(E, cp.x, cp.y, cp.z);
    // Which way the trunk lies. The arms belong to it, not to the head: in a tube it lies along the passage whatever the eyes do,
    // and where there is room to turn it comes round after them, late, so a glance aside slides the hands across the picture.
    const axis = Math.atan2(F[0], F[2]), free = post === 'stand' || climb || (!c.side && pass.gauge(c.s - face * 0.75, c.s + face * 0.06, this.g2).w >= (TURN[post] ?? 9)), aim = free ? c.yaw : axis; // in a shaft the climber turns to whichever wall is looked at
    if (snap) this.turn = aim; else { this.turn += wrap(aim - this.turn) * (1 - Math.exp(-(free ? 3.5 : 6) * dt)); const off = wrap(c.yaw - this.turn); if (free && Math.abs(off) > 0.8) this.turn = c.yaw - Math.sign(off) * 0.8; }
    const BF = this.BF, BR = this.BR, BU = this.BU, phi = low ? wrap(this.turn - axis) : 0, cph = (this.cph = Math.cos(phi)), sph = (this.sph = Math.sin(phi));
    if (low || (c.side && !climb)) for (let k = 0; k < 3; k++) { BF[k] = F[k] * cph - R[k] * sph; BR[k] = R[k] * cph + F[k] * sph; BU[k] = U[k]; } // lying or wedged sideways: with the passage
    else { set(BF, Math.sin(this.turn), 0, Math.cos(this.turn)); set(BR, -BF[2], 0, BF[0]); set(BU, 0, 1, 0); } // on its feet, or hanging in a shaft: upright
    if (Math.abs(c.vel) > 0.02) this.way = Math.sign(c.vel);
    this.g = climb ? (q.T[1] < 0 ? -1 : 1) : face; this.fwd = this.way * this.g >= 0; // holds are counted ahead of the head, or in a shaft upwards
    this.moving += (clamp(Math.abs(c.vel) * 6, 0, 1) - this.moving) * (1 - Math.exp(-8 * dt));
    this.wade = snap ? 0 : this.wade + ((!low && !climb && c.water > 0.5 ? 1 : 0) - this.wade) * (1 - Math.exp(-3 * dt));
    this.scr += ((c.wedged ? 1 : 0) - this.scr) * (1 - Math.exp(-(c.wedged ? 9 : 4) * dt));
    this.knock = Math.max(0, this.knock - dt); this.bump = Math.max(0, this.bump - dt); this.ease = Math.max(0, this.ease - dt);
    const tight = c.tight > 0.3 || (this.tightOn && c.tight > 0.15); if (tight && !this.tightOn) this.pressHand = c.hand < 0 ? -1 : 1; this.tightOn = tight;
    for (let i = 0; i < 2; i++) { const h = this.hands[i]; this._aim(h, c, q, dt, snap); this._follow(h, dt, snap); this._pose(h, c); }

    const u = this.material.uniforms, size = Math.min(q.w, q.h) / 2, m = camera.matrixWorld.elements, sun = this.dayAt;
    // how far the eye has opened: told from outside if `exposure` is kept set, otherwise reckoned the way the picture's own is,
    // from the size of the place and the nearest rock
    const room = Math.min(0.5 * Math.sqrt(q.w * q.h), Math.max(2.2 * Math.min(q.h - c.eyeH, q.w / 2 - Math.abs(c.u), c.eyeH), 0.1)), eye = clamp(1.45 * Math.pow(Math.max(room, 0.1) / 0.39, room > 0.39 ? 2.25 : 1.7), 0.26, 400);
    this.eye = snap ? eye : this.eye + (eye - this.eye) * (1 - Math.exp(-(eye > this.eye ? 0.9 : 2.6) * dt)); u.uEye.value = this.exposure ?? this.eye;
    u.uRoom.value = 0.012 / (size * size + 0.012);
    // how brightly the lamp falls on each hand, near enough: from that, how far each arm must be turned down for the eye as it is
    const lp = u.uLampPos.value, ld = u.uLampDir.value, open = u.uEye.value;
    for (let i = 0; i < 2; i++) {
      const h = this.hands[i]; let most = 0;
      for (let j = 0; j < 2; j++) {
        const x = h.p[0] + h.f[0] * 0.12 * j - cp.x, y = h.p[1] + h.f[1] * 0.12 * j - cp.y, z = h.p[2] + h.f[2] * 0.12 * j - cp.z, tx = lp.x - (m[0] * x + m[1] * y + m[2] * z), ty = lp.y - (m[4] * x + m[5] * y + m[6] * z), tz = lp.z - (m[8] * x + m[9] * y + m[10] * z);
        const d2 = tx * tx + ty * ty + tz * tz, d = Math.sqrt(d2) || 1, a = Math.acos(clamp(-(tx * ld.x + ty * ld.y + tz * ld.z) / d, -1, 1)), beam = Math.exp(-a * a / 0.02) * 0.8 + Math.exp(-a * a / 0.22) * 0.5 + step01(1.4, 0.2, a) * u.uSpill.value;
        most = Math.max(most, beam / (d2 + 0.012));
      }
      const lit = u.uLampOn.value * (most * 0.25 + u.uRoom.value * 0.2) + u.uDay.value * 0.3, gain = Math.min(1, 0.6 / Math.max(lit * open, 1e-3)); // about what the brightest of it sends back
      h.gain = snap ? gain : h.gain + (gain - h.gain) * (1 - Math.exp(-5 * dt)); if (i) u.uGain.value.y = h.gain; else u.uGain.value.x = h.gain;
    }
    // daylight, where the cave lets any in: how much (`day`) and from where (`dayAt`, in the cave's own space) are set from outside each frame
    u.uDay.value = sun ? clamp(this.day || 0, 0, 1) : 0;
    if (sun) { const x = sun.x - cp.x, y = sun.y - cp.y, z = sun.z - cp.z; u.uDayAt.value.set(m[0] * x + m[1] * y + m[2] * z, m[4] * x + m[5] * y + m[6] * z, m[8] * x + m[9] * y + m[10] * z); } // into the camera's own space, where the lamp is
  }

  /** Decides where this hand wants to be, and how held, for the posture the body is in. */
  _aim(h, c, q, dt, snap) {
    const side = h.side, post = c.posture, face = this.face, lead = side === (c.hand < 0 ? -1 : 1), t = h.tgt, E = this.E, stoop = post === 'stoop', low = post === 'crawl' || post === 'flat';
    const L = STROKE[post] || 0.5, st = clamp(c.stroke || 0, 0, 1), round = (st + (lead ? 0 : 1)) / 2; // a hand that takes turns with the other has a round of two strokes
    // `kind`: what it holds: -1 nothing, 0 the floor, 1 the roof, 2 and 3 the right and left wall, 4 the rock a climber faces.
    // `zf`: how far ahead the hold is taken, which a real arm must reach from a real shoulder; `x0`: how far to the side, or how high.
    // `Lc`: how far the body goes in one round of this hand, `ph` how far through the round it is, `pl` the part of it spent on the rock.
    let mode = 0, kind = -1, zf = 0.4, x0 = 0, Lc = L, ph = st, pl = 0.6, lift = 0.04, toe = 0, rise = 0, held = false;
    if (post === 'flat' && c.side) {
      // on the right side in a slot: the lower arm straight out ahead along its floor, feeling the way; the upper hand on the wall by the face
      if (side > 0) { mode = 1; kind = 0; x0 = 0.015; zf = 0.5; pl = 0.3; lift = 0.02; this._put(h.tsh, 0.02, -0.15, -0.15); this._put(h.tpole, 0.3, -1, 0.1); }
      else {
        mode = 2; zf = 0.34; pl = 0.3; ph = frac(st + 0.5); lift = 0.03; this._put(h.tsh, -0.05, 0.02, -0.3); this._put(h.tpole, 0.1, -1, -0.3);
        if (q.w / 2 + face * c.u < 0.36) { kind = face > 0 ? 3 : 2; x0 = c.eyeH; rise = 0.25; } else { mode = 9; kind = 0; x0 = -0.13; zf = 0.26; } // where the slot has opened out the wall is too far: the floor will do
      }
    } else if (post === 'flat') { mode = 3; kind = 0; x0 = side * 0.17; zf = 0.43; Lc = 2 * L; ph = round; pl = 0.56; lift = 0.02; this._put(h.tsh, side * 0.2, -0.06, -0.2); this._put(h.tpole, side, 0.15, -0.25); }
    else if (post === 'crawl') { mode = 4; kind = 0; x0 = side * 0.16; zf = 0.44; Lc = 2 * L; ph = round; pl = 0.56; lift = 0.06; toe = 0.15; this._put(h.tsh, side * 0.19, -0.16, -0.12); this._put(h.tpole, side, 0.1, -0.7); }
    else if (post === 'climb') {
      // in a shaft: reach up, take hold, and the body comes up past the hand; looking down, the holds are taken lower and out to the side
      const down = step01(0.45, 0.85, -c.pitch);
      mode = 10; kind = 4; zf = lerp(0.3, 0.02, down); x0 = side * lerp(0.2, 0.45, down); this.fz = lerp(0.6, 0.3, down); Lc = 2 * L; ph = round; lift = 0.05; rise = Math.PI / 2; this._put(h.tsh, side * 0.19, -0.22, -0.1); this._put(h.tpole, side * 0.7, -1, -0.2);
    } else {
      this._put(h.tsh, side * 0.19, -0.23, -0.2); this._put(h.tpole, side * 0.4, -0.1, -1);
      const near = q.w / 2 - side * face * c.u < 0.5, roof = side === this.pressHand && q.h - c.eyeH < 0.5; // is the wall on this hand's side, or the roof, near enough to lean on
      if (c.side) {
        // sideways in a rift: chest to the wall on the left, the right shoulder leading, its hand flat on the rock ahead
        if (side > 0) { mode = 5; kind = face > 0 ? 3 : 2; x0 = c.eyeH - 0.14; zf = 0.42; Lc = L / 2; ph = frac(st * 2); rise = 0.5; this._put(h.tsh, 0.1, -0.28, -0.12); this._put(h.tpole, 0.5, -1, -0.3); }
        else this._put(h.tsh, -0.03, -0.22, -0.25);
      } else if (roof && ((this.tightOn && c.by === 'h') || (this.wade > 0.5 && q.h - c.water < 0.45))) {
        // held close under a roof, or wading with little air above the water: a hand goes up to the rock overhead
        mode = 6; kind = 1; x0 = side * 0.1; zf = 0.33; Lc = L / 2; ph = frac(st * 2); lift = 0.03; this._put(h.tsh, side * 0.19, -0.2, -0.05); this._put(h.tpole, side * 0.6, -1, -0.3);
      } else if (this.tightOn && side === this.pressHand && near) { mode = 7; kind = face * side > 0 ? 2 : 3; x0 = c.eyeH - 0.2; zf = 0.4; Lc = L / 2; ph = frac(st * 2); rise = 1.15; this._put(h.tpole, side * 0.3, -1, -0.4); }
      else if (this.bump > 0 && side === this.bumpHand && near) { mode = 11; kind = face * side > 0 ? 2 : 3; x0 = c.eyeH - 0.2; zf = 0.3; held = true; lift = 0; rise = 1.15; this._put(h.tpole, side * 0.3, -1, -0.4); }
    }
    // the helmet has met the roof: the free hand goes up and feels for it
    if (this.knock > 0 && side === this.knockHand && post !== 'climb' && q.h - c.eyeH < 0.55) {
      mode = 8; kind = 1; x0 = side * 0.07; zf = low ? 0.45 : 0.36; held = true; rise = 0; toe = 0.15;
      lift = 0.04 * step01(0.5, 0.36, this.knock); // up to it, then on it
      this._put(h.tpole, side * 0.6, -1, -0.3);
    }
    mad(h.tsh, h.tsh, this.BU, 0.006 * (c.lungs - 0.5)); // the chest lifts the shoulders as it fills

    if (kind < 0) {
      // nothing to hold: the arm hangs, below the picture unless one looks down, and swings a little with the walk. In deep
      // water the hands are carried clear of it instead, at the chest or as high as the water makes them.
      const w = this.wade, sw = side * Math.cos(Math.PI * (st + (c.hand > 0 ? 0 : 1))) * this.moving, wet = clamp((c.water || 0) - c.eyeH + 0.13, -0.4, -0.05);
      if (c.side) this._put(h.tp, side * 0.04, stoop ? -0.4 : -0.55, -0.32); // sideways in a rift there is no room beside the body: the arm that trails hangs behind it
      else this._put(h.tp, side * lerp(0.23, 0.17, w), lerp(stoop ? -0.42 : -0.58, wet, w) + 0.004 * (c.lungs - 0.5), lerp((stoop ? 0.2 : 0.04) + 0.05 * sw, 0.27 + 0.015 * sw, w));
      mad(h.tp, h.tp, E, 1);
      unit(this._put(h.tf, -side * lerp(0.08, 0.3, w), lerp(stoop ? -0.75 : -0.95, 0.3, w), lerp(stoop ? 0.65 : 0.3, 1, w)), UP); this._put(h.tn, side * lerp(1, 0.5, w), lerp(0.1, 1, w), lerp(0.25, -0.25, w));
      if (w > 0.01) { this._put(this.A, side * 0.9, -0.7, -0.3); for (let k = 0; k < 3; k++) h.tpole[k] += (this.A[k] - h.tpole[k]) * w; }
      h.touch = h.planted = h.fixed = false; h.fly = 0; h.carry = 1; h.dig = 0; h.mode = mode; h.kind = -1; h.w = 8;
      this._fingers(t, lerp(0.35, 0.2, w), lerp(0.55, 0.35, w), 0.1 + 0.2 * w, 0.5, 0.4, 0.3);
      return;
    }

    // --- taking hold. A hand is put down and stays where it is put while the body moves past it; then it lifts, swings and comes
    // down at the next place, which is worked out from how much of its round is left, so that it does not shift on the way.
    const fwd = this.fwd, sgn = fwd ? 1 : -1, back = zf - pl * Lc, start = fwd ? zf : back, fresh = h.mode !== mode || h.kind !== kind, other = this.hands[1 - h.i];
    let swing = 1, up = 0, sS, sC; h.mode = mode; h.kind = kind; h.w = 13;
    if (held) {
      // a hand that goes to the rock and stays by the body: it is brought there unhurriedly, not flung
      this._spot(c, kind, zf, x0); sS = h.aS = this.ss; sC = h.aC = this.sc; up = lift; h.planted = h.fixed = false; h.fly = 0;
      if (fresh) { h.k = 0; h.rel = true; for (let k = 0; k < 3; k++) { h.from[k] = h.p[k] - E[k]; h.was[k] = h.p[k]; h.v[k] = 0; } }
      if (h.k < 1) { const k = (h.k = Math.min(1, h.k + dt / 0.5)); swing = k * k * k * (10 - 15 * k + 6 * k * k); }
    }
    else {
      const due = ph < pl, now = start - sgn * Math.min(ph, pl) * Lc; // is it on the rock at this point of its round, and where would that have brought it
      if (snap) { this._spot(c, kind, due ? now : fwd ? back : zf, x0); h.aS = this.ss; h.aC = this.sc; h.planted = true; h.fixed = false; h.fly = 0; }
      else if (fresh || !(h.planted || h.fly)) { const rel = !h.planted && h.fly !== 1; this._spot(c, kind, due ? now : (fwd ? back : zf) + sgn * Math.abs(c.vel) * 0.37, x0); this._send(h, rel, 0.25); } // a new way of holding: go to where this hand would be by now
      else if (h.fly === 2) { h.k += dt / h.time; if (h.k >= 1) { h.fly = 0; h.planted = true; h.aS = h.lS; h.aC = h.lC; } }
      else if (h.fly === 1) {
        if (due) { h.fly = 0; h.planted = true; h.aS = h.lS; h.aC = h.lC; } // its round is done: down, where it was heading
        else {
          const raw = (ph - pl) / (1 - pl); this._spot(c, kind, start + sgn * (1 - ph) * Lc, x0);
          if (Math.hypot(this.ss - h.lS, (this.sc - h.lC) * (kind === 4 ? 0.35 : 1)) > 0.06) {
            // the place has moved under it (the body turned, or went into reverse, or a block is in the way): make for the new one from here
            const T = this.q.T, D = Math.abs(this.ss - c.s - (h.p[0] - E[0]) * T[0] - (h.p[1] - E[1]) * T[1] - (h.p[2] - E[2]) * T[2]);
            if (D > 3 * (1 - ph) * Lc) this._send(h, false, D); else { h.k0 = Math.min(raw, 0.95); h.rel = false; for (let k = 0; k < 3; k++) { h.from[k] = h.was[k] = h.p[k]; h.v[k] = 0; } }
          }
          if (h.fly === 1) { h.lS = this.ss; h.lC = this.sc; h.k = clamp((raw - h.k0) / (1 - h.k0), 0, 1); }
        }
      } else if (!due) {
        // time to go: lift, and make for where the body will have got to when this round is done. With too little of the round
        // left to get there in step (the body stopped and started again), it goes in its own time instead of being whipped across.
        this._spot(c, kind, start + sgn * (1 - ph) * Lc, x0); const D = Math.hypot(this.ss - h.aS, kind < 2 ? this.sc - h.aC : 0);
        if (D > 3 * (1 - ph) * Lc) this._send(h, false, D);
        else if (D > 0.08) { h.fly = 1; h.planted = h.fixed = false; h.rel = false; h.k0 = Math.min((ph - pl) / (1 - pl), 0.95); h.k = 0; set(h.from, h.was[0], h.was[1], h.was[2]); h.fS = h.aS; h.fC = h.aC; h.lS = this.ss; h.lC = this.sc; }
      } else {
        // on the rock. If the body has left it out of reach (it backed away, or turned), the hand is not dragged: it steps
        const zb = this._along(c, kind, h.aS, h.aC);
        if ((zb < back - 0.07 || zb > zf + 0.04 || (kind < 2 && Math.abs(this.xb - x0) > 0.2)) && !(other.fly === 2 && other.k < 0.7)) { this._spot(c, kind, clamp(now + sgn * Math.abs(c.vel) * 0.17, back, zf), x0); this._send(h, false, Math.abs(this.ss - h.aS)); }
      }
      if (h.planted) { sS = h.aS; sC = h.aC; }
      else { const k = h.k; sS = h.lS; sC = h.lC; swing = h.fly === 1 ? smooth(k) : k * k * k * (10 - 15 * k + 6 * k * k); up = lift * Math.sin(Math.PI * k) * (h.fly === 1 ? this.moving : 1); } // it lifts before it gathers way, and sets down as it loses it
    }

    if (!h.fixed) {
      // the rock there, and the hand on it: fingers the way the body lies, turned in a little or up the wall, and laid along the rock
      this._touch(h, sS, sC, kind);
      const P = h.cp, n = h.cn, f = h.tf, A = this.A, cr = Math.cos(rise), sr = Math.sin(rise), ct = Math.cos(toe), sn = Math.sin(toe) * side, sink = h.planted ? 0.003 : 0, tip = mode === 1 && !h.planted ? 0.3 * Math.sin(Math.PI * h.k) : 0;
      for (let k = 0; k < 3; k++) f[k] = (this.BF[k] * ct - this.BR[k] * sn) * cr + this.BU[k] * sr;
      unit(square(f, n), this.BF); set(h.tn, n[0], n[1], n[2]);
      for (let k = 0; k < 3; k++) { const on = P[k] + n[k] * (PALM - sink) - f[k] * HEEL; h.tp[k] = (swing < 1 ? lerp(h.from[k] + (h.rel ? E[k] : 0), on, swing) : on) + n[k] * up; }
      if (h.fly === 1 && !kind && swing < 1 && this.moving < 0.98) {
        // between holds the hand goes straight; but if the body stops with a hand in mid-stride, it settles on the floor under it
        const G = this.G; this._find(lerp(h.fS, sS, swing), 0, lerp(h.fC, sC, swing), G);
        let d = 0; for (let k = 0; k < 3; k++) d += (G[k] - (h.tp[k] - n[k] * (PALM + up) + f[k] * HEEL)) * n[k];
        mad(h.tp, h.tp, n, d * (1 - this.moving));
      }
      if (tip) { const c2 = Math.cos(tip), s2 = Math.sin(tip); for (let k = 0; k < 3; k++) { const a = f[k], b = n[k]; f[k] = a * c2 + b * s2; h.tn[k] = b * c2 - a * s2; } } // fingers lifted off the rock as it feels forward, the heel of the hand still on it
      if (!h.planted) { mad(A, h.tp, E, -1); mad(A, A, h.tsh, -1); const span = Math.hypot(A[0], A[1], A[2]); if (span > 0.56) mad(h.tp, h.tp, A, ((0.56 + 0.06 * Math.tanh((span - 0.56) / 0.06)) / span - 1) * (held ? 1 : Math.min(1, h.k * 4))); } // no further than the arm is long, once it is off the rock
      h.fixed = h.planted;
    }
    const air = !h.planted && (up > 0.006 || swing < 0.8), stir = this.moving; h.touch = h.planted || swing > 0.8; h.carry = h.planted ? 0 : 1; h.dig = 0;
    if (mode === 1) { if (h.planted) { this._fingers(t, 0.06, 0.22, 0.5, 0.8, 0.05, 0.15); h.dig = 0.004; } else this._fingers(t, 0.1 + 0.07 * stir * Math.sin(this.t * 1.9), 0.26 + 0.1 * stir * Math.sin(this.t * 2.6 + 1), 0.45, 0.75, 0.1, 0.2); }
    else if (mode === 2 || mode === 10) { if (h.planted) { this._fingers(t, -0.05, 0.7, 0.4, 0.7, 0.2, 0.4); h.dig = mode === 10 ? 0.004 : 0; } else this._fingers(t, 0.1, 0.25, 0.5, 0.8, 0.1, 0.15); }
    else if (mode === 3) { if (h.planted) { this._fingers(t, -0.1, 0.7, 0.6, 0.8, 0.1, 0.35); h.dig = 0.006; } else if (air) this._fingers(t, 0.05, 0.2, 0.7, 0.85, 0.08, 0.1); else this._fingers(t, 0.04, 0.14, 0.75, 0.85, 0.04, 0.1); }
    else if (mode === 4) { if (air) this._fingers(t, 0.25, 0.4, 0.3, 0.65, 0.3, 0.22); else this._fingers(t, 0.05, 0.1, 0.9, 0.9, 0.03, 0.1); }
    else if (air) this._fingers(t, 0.15, 0.3, 0.4, 0.7, 0.2, 0.2); else this._fingers(t, 0, 0.08, 0.7, 0.85, 0.05, 0.1);
    if (this.ease > 0) this._fingers(t, 0.2, 0.32, 0.3, 0.6, 0.25, 0.2); // let go, and the hands slacken
  }

  /** Brings the hand after what it wants: a spring with no bounce for the wrist, a slower turn for the rest. */
  _follow(h, dt, snap) {
    const p = h.p, v = h.v, tp = h.tp, cur = h.cur, tgt = h.tgt;
    const was = h.was, step = Math.hypot(tp[0] - was[0], tp[1] - was[1], tp[2] - was[2]), same = !snap && h.mode === h.mode0 && step < 0.12 && dt > 1e-4; h.mode0 = h.mode;
    if (snap) { for (let k = 0; k < 3; k++) { p[k] = was[k] = tp[k]; v[k] = h.vt[k] = 0; h.f[k] = h.tf[k]; h.n[k] = h.tn[k]; h.sh[k] = h.tsh[k]; h.pole[k] = h.tpole[k]; } cur.set(tgt); return; }
    const w = h.w, e = Math.exp(-w * dt), kq = 1 - Math.exp(-11 * dt), ks = 1 - Math.exp(-7 * dt), kf = 1 - Math.exp(-12 * dt);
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

  /** Moves the elbow so that the arm between `a` and `b` passes no nearer the lens than its own thickness and the front of the picture need. */
  _off(a, b, El) {
    const C = this.C, D = this.D; mad(C, b, a, -1); mad(D, this.E, a, -1); const t = clamp(dot(D, C) / (dot(C, C) || 1), 0, 1); mad(D, D, C, -t); const clear = Math.hypot(D[0], D[1], D[2]), part = a === El ? 1 - t : t; // how much of the elbow's move reaches the nearest point
    if (clear < 0.1 && part > 0.15) { unit(D, this.BU); mad(El, El, D, -(0.1 - clear) / part); }
  }

  /** Finds the elbow for where the wrist has got to, and writes every bone of the arm. */
  _pose(h, c) {
    const mir = h.side, at = mir > 0 ? 0 : N, W = this.W, S = this.Sh, El = this.El, hx = this.hx, hn = this.hn, hf = this.hf, A = this.A, B = this.B, C = this.C, D = this.D, E = this.E, cur = h.cur, t = this.t;
    set(hf, h.f[0], h.f[1], h.f[2]); unit(hf, h.tf); set(hn, h.n[0], h.n[1], h.n[2]); unit(square(hn, hf), h.tn); if (Math.abs(dot(hn, hf)) > 0.01) unit(square(hn, hf), UP); cross(hx, hn, hf);
    // wedged, the hand that leads scrabbles for a hold; the other keeps still
    const scr = this.scr * (mir === (c.hand < 0 ? -1 : 1) ? 1 : 0), beat = scr * (0.6 + 0.4 * Math.sin(t * 2.3));
    for (let k = 0; k < 3; k++) W[k] = h.p[k] + hf[k] * 0.011 * beat * Math.sin(t * 21) + hx[k] * 0.006 * beat * Math.sin(t * 16.3 + 1);
    // the shoulder gives a little when the hand is at the arm's full length, and the elbow is held out the way the posture has it
    mad(S, E, h.sh, 1); mad(A, W, S, -1); let len = Math.hypot(A[0], A[1], A[2]); unit(A, this.BF);
    const most = (L1 + L2) * 0.985, least = 0.12; if (len > most || len < least) { len = clamp(len, least, most); mad(S, W, A, -len); }
    const along = (L1 * L1 - L2 * L2 + len * len) / (2 * len), out = Math.sqrt(Math.max(0, L1 * L1 - along * along));
    set(B, h.pole[0], h.pole[1], h.pole[2]); unit(square(B, A), this.BU); if (Math.abs(dot(B, A)) > 0.01) unit(square(B, A), this.BU);
    for (let k = 0; k < 3; k++) El[k] = S[k] + A[k] * along + B[k] * out;
    // the elbow stays out of the rock as it is drawn
    const T = this.q.T, sE = c.s + (El[0] - E[0]) * T[0] + (El[1] - E[1]) * T[1] + (El[2] - E[2]) * T[2], q = this.pass.at(sE, this.q2), cr = Math.cos(q.roll), sr = Math.sin(q.roll);
    let x = 0, y = 0; for (let k = 0; k < 3; k++) { const d = El[k] - q.pos[k] - q.U[k] * q.h / 2; x += d * (q.R[k] * cr + q.U[k] * sr); y += d * (q.U[k] * cr - q.R[k] * sr); }
    const r = Math.hypot(x, y);
    if (r > 0.02) { this._rock(sE, Math.atan2(y, x), this.G); const room = Math.max(this.rad - 0.055, 0.01); if (r > room) { const k = room / r - 1; for (let j = 0; j < 3; j++) El[j] += ((q.R[j] * cr + q.U[j] * sr) * x + (q.U[j] * cr - q.R[j] * sr) * y) * k; } }
    // nor may the arm pass so near the lens that it is cut open by the front of the picture
    mad(C, El, E, -1); if (Math.hypot(C[0], C[1], C[2]) < 0.14) { unit(C, B); mad(El, E, C, 0.14); }
    this._off(El, W, El); this._off(S, El, El);
    // forearm from the elbow to the wrist, turned with the hand; upper arm from wherever that leaves the shoulder
    mad(C, W, El, -1); unit(C, A); mad(El, W, C, -L2);
    set(D, hx[0], hx[1], hx[2]); unit(square(D, C), B); cross(B, C, D); this._bone(at + FORE, D, B, C, El, 0, 0, -L2, mir);
    mad(A, El, S, -1); unit(A, C); mad(S, El, A, -L1); unit(square(D, A), hx); cross(B, A, D); this._bone(at + UPPER, D, B, A, S, 0, 0, -L1 - L2, mir);
    // and behind the shoulder the sleeve runs back and in, to where the trunk would be, out of the picture
    unit(this._put(C, mir * 0.3, 0.3, 1), this.BF); unit(square(D, C), hx); cross(B, C, D); this._bone(at + BACK, D, B, C, S, 0, 0, -L1 - L2, mir);
    this._bone(at + HAND, hx, hn, hf, W, 0, 0, 0, mir);
    for (let i = 0; i < 4; i++) {
      const pip = cur[4 + i] + scr * 0.4 * Math.sin(t * 44 + i * 2.4 + 1);
      this._digit(h, i, FINGERS[i][7] * cur[8], cur[i] + scr * 0.22 * Math.sin(t * 38 + i * 1.9), pip, pip * 0.66, 0, at + HAND + 1 + i * 3);
    }
    this._digit(h, 4, cur[9], cur[10], cur[11], cur[11] * 1.2, THUMB_ROLL, at + HAND + 13);
  }

  dispose() { this.mesh.geometry.dispose(); this.material.dispose(); this.grain.dispose(); this.group.remove(this.mesh); this.caver = this.pass = null; }
}
