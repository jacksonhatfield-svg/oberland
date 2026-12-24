// What grows where: hay fields, mown strips and pasture laid out across the valley, how high the grass stands, how wet it is and what flowers in it.
// The ground, the blades on it and the hedges between the fields all ask the same functions, so they always agree.
const WIDE = 74, DEEP = 38; // metres: a field is a strip that runs from the road to the river
const AXIS = [38881.6, -66782.2, 37201.2, -12509.5, 4241.7, 4006.3]; // the course of the valley, x as a polynomial of z / 8192

export const roll = (a, b) => { // two numbers for a pair of integers; the same arithmetic as in the shader
  let x = (Math.imul(a + 40000, 1664525) + 1013904223) >>> 0, y = (Math.imul(b + 40000, 1664525) + 1013904223) >>> 0;
  x = (x + Math.imul(y, 1664525)) >>> 0; y = (y + Math.imul(x, 1664525)) >>> 0; x ^= x >>> 16; y ^= y >>> 16;
  x = (x + Math.imul(y, 1664525)) >>> 0; y = (y + Math.imul(x, 1664525)) >>> 0; return [((x ^ (x >>> 16)) >>> 8) / 16777216, ((y ^ (y >>> 16)) >>> 8) / 16777216];
};
const course = (z) => AXIS.reduce((s, c) => s * z / 8192 + c, 0), col = (k) => k + 0.5 * (roll(k, 977)[0] - 0.5), row = (i, k) => k + 0.6 * (roll(i * 131 + k, 313)[0] - 0.5);
/** A point on the edge between fields (i, j - 1) and (i, j), a share `s` of the way along it and `off` metres to the side. */
export function place(i, j, s, off) {
  const u = (col(i) + (col(i + 1) - col(i)) * s) * WIDE, v = (row(i, j) - roll(i, 311)[0]) * DEEP + off; let x = 0, z = v; for (let k = 0; k < 6; k++) { x = u + course(z) - 9 * Math.sin(z * 0.021); z = v - 7 * Math.sin(x * 0.027 + 1); } return [x, z];
}
export const PALETTE_GLSL = /* glsl */ `
const vec3 STRAW = vec3(0.235, 0.190, 0.092);
// 0 buttercup, 1 daisy, 2 dandelion, 3 red clover, 4 bellflower, 5 gentian, 6 crocus
vec3 bloomColor(int k){ return k == 0 ? vec3(0.80, 0.56, 0.02) : k == 1 ? vec3(0.80, 0.80, 0.75) : k == 2 ? vec3(0.84, 0.46, 0.01) : k == 3 ? vec3(0.48, 0.11, 0.25) : k == 4 ? vec3(0.23, 0.17, 0.60) : k == 5 ? vec3(0.025, 0.045, 0.52) : vec3(0.52, 0.36, 0.72); }
`;
export const MEADOW_GLSL = /* glsl */ `${PALETTE_GLSL}
uvec2 pcg2(uvec2 v){ v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; v.x += v.y * 1664525u; v.y += v.x * 1664525u; v ^= v >> 16u; return v; }
vec2 roll(int a, int b){ return vec2(pcg2(uvec2(ivec2(a, b) + 40000)) >> 8u) / 16777216.0; }
float colAt(int k){ return float(k) + 0.5 * (roll(k, 977).x - 0.5); }
float rowAt(int i, int k){ return float(k) + 0.6 * (roll(i * 131 + k, 313).x - 0.5); }
/** The field at w: growth, metres to its nearest edge, metres across the swaths, and a number of its own. */
vec4 parcel(vec2 w){
  float t = w.y / 8192.0, u = w.x - ((((((${AXIS.map((c) => c.toFixed(1)).join(') * t + ')}) + 9.0 * sin(w.y * 0.021), v = w.y + 7.0 * sin(w.x * 0.027 + 1.0), a = u / ${WIDE}.0;
  int i = int(floor(a)); float lo = colAt(i), hi = colAt(i + 1); if (a < lo) { i--; hi = lo; lo = colAt(i); } else if (a >= hi) { i++; lo = hi; hi = colAt(i + 1); }
  float b = v / ${DEEP}.0 + roll(i, 311).x; int j = int(floor(b)); float l = rowAt(i, j), h = rowAt(i, j + 1); if (b < l) { j--; h = l; l = rowAt(i, j); } else if (b >= h) { j++; l = h; h = rowAt(i, j + 1); }
  vec2 own = roll(i, j); return vec4(own.x, min(min(a - lo, hi - a) * ${WIDE}.0, min(b - l, h - b) * ${DEEP}.0), v, own.y); }

// spring grass: fresh in the hay meadows, straw where the snow has just gone, olive on the high pasture
vec3 turfColor(vec4 nA, vec4 nB, float y){ vec3 g = mix(vec3(0.060, 0.122, 0.018), vec3(0.104, 0.146, 0.026), smoothstep(0.42, 0.66, nB.b));
  return mix(g, vec3(0.090, 0.130, 0.033), smoothstep(1050.0, 1750.0, y + (nA.b - 0.5) * 500.0) * 0.75); }

struct Sward { vec3 color; float grass, tall, dry, wet; }; // how much of the ground is grass, how high it stands (0..1), last year's straw in it, how wet it is
/**
 * alb, broad: the aerial photo here and averaged over 30 m; li: roads, water, rails; damp: water close by; cov: canopy, houses; up: steepness;
 * worn: noise in patches of a few metres; px: metres per pixel, so that nothing finer is drawn.
 */
Sward sward(vec2 w, float y, float up, vec3 alb, vec3 broad, vec3 li, float damp, vec3 cov, vec4 nA, vec4 nB, float worn, float px){
  // the photo is only as sharp as 2 m and knows every parked caravan: on open valley ground take its broad colour, and give the edges back with noise
  float low = 1.0 - smoothstep(1350.0, 1600.0, y), open = low * smoothstep(0.78, 0.90, up) * (1.0 - smoothstep(0.1, 0.4, cov.r));
  vec3 p = mix(alb, broad, open * 0.85); float lum = max(dot(p, vec3(0.3, 0.55, 0.15)), 0.01), green = smoothstep(0.0, 0.18, (p.g - max(p.r, p.b)) / lum);
  float dry = smoothstep(0.17, 0.32, (p.r - p.b) / lum) * low * (1.0 - green);
  green = max(max(green, dry), 0.85 * (1.0 - smoothstep(1750.0, 2150.0, y))); // trodden village ground still has grass in it
  green = mix(green, smoothstep(0.26, 0.44, green + (worn - 0.5) * 0.9 + (nB.r - 0.5) * 0.4), open);
  Sward s; s.grass = green; s.wet = clamp(smoothstep(0.02, 0.22, damp) * 0.9 + smoothstep(0.60, 0.74, nB.g) * open * 0.6, 0.0, 1.0);
  float tone = clamp(lum / 0.085, 0.45, 1.7); tone = mix(min(tone, 1.3), clamp(sqrt(tone), 0.82, 1.22), open); vec3 g = turfColor(nA, nB, y);
  float rough = (0.26 + 0.62 * nB.g) * mix(1.0, 0.34, smoothstep(1150.0, 1850.0, y)); s.tall = rough; s.dry = dry;
  float field = open * smoothstep(0.90, 0.955, up) * (1.0 - smoothstep(0.35, 0.8, cov.g));
  if (field > 0.0) {
    vec4 f = parcel(w); float k = f.x * (1.0 - 0.55 * dry), hay = step(0.52, k), mown = step(0.24, k) * (1.0 - hay), graze = 1.0 - hay - mown, tuft = smoothstep(0.54, 0.66, worn);
    float rim = smoothstep(1.3, 0.5, f.y + (worn - 0.5) * 2.0) * smoothstep(0.9, 0.2, px), verge = smoothstep(0.02, 0.08, li.r) * smoothstep(0.30, 0.18, li.r);
    float stand = hay * (0.70 + 0.5 * (nB.g - 0.5) + 0.25 * (worn - 0.5)) + mown * 0.07 + graze * (0.14 + 0.42 * tuft); rim = max(rim, verge) * 0.62;
    vec3 c = g * (hay * mix(vec3(0.72, 0.86, 0.80), vec3(1.0, 0.94, 0.85), f.w) + mown * mix(vec3(1.55, 1.38, 1.35), vec3(1.85, 1.42, 1.6), f.w) + graze * mix(vec3(1.05, 1.08, 1.0), vec3(0.72, 0.86, 0.66), tuft));
    c = mix(c, vec3(0.150, 0.128, 0.060), hay * 0.20 * smoothstep(0.35, 0.65, f.w)); // seed heads ripening
    field *= mix(1.0, smoothstep(0.2, 6.0, f.y + (nB.g - 0.5) * 3.0 + (worn - 0.5) * 5.0), smoothstep(0.02, 0.20, cov.g)); // in a village one lawn runs into the next
    float swath = sin(f.z * 2.417); c *= 1.0 + mown * 0.13 * smoothstep(-0.35, 0.35, swath) * smoothstep(1.3, 0.3, px) - mown * 0.05; // the bar of the mower lays each pass the other way
    c = mix(c, g * vec3(0.84, 0.92, 0.84), step(stand, rim) * 0.8) * (0.90 + 0.20 * f.w);
    s.tall = mix(s.tall, max(stand, rim), field); s.dry = mix(s.dry, clamp(dry * 0.6 + mown * 0.40 + 0.2 * graze, 0.0, 1.0), field); g = mix(g, c, field);
  }
  s.tall *= 1.0 - 0.6 * smoothstep(0.25, 0.75, cov.g); s.tall = clamp(mix(s.tall, max(s.tall, 0.8), s.wet * 0.7 * (1.0 - smoothstep(0.3, 0.7, cov.g))), 0.0, 1.0);
  g *= mix(vec3(1.0), vec3(0.70, 0.74, 0.80), s.wet); g = mix(g, vec3(0.150, 0.132, 0.062), dry * 0.45);
  s.color = mix(vec3(lum), g * tone, 0.94) * (0.84 + 0.32 * nB.g); return s; }

/** Snow on open ground, 0..1 in x; in y the rim around it that has just melted out. Physics uses the plain height of the line, see Terrain.snowAt. */
vec2 snowOn(float y, float south, vec4 nA, vec4 nB, float worn, float line, float fine){
  float sl = line + (nA.g - 0.5) * 520.0 + (nB.b - 0.5) * 150.0 + south * 130.0, lie = nB.g * 0.72 + worn * 0.28 + fine;
  float reach = smoothstep(sl - 260.0, sl - 20.0, y), s = max(smoothstep(sl - 45.0, sl + 60.0, y + fine * 400.0), reach * smoothstep(0.515, 0.560, lie) * 0.96);
  s = smoothstep(0.28, 0.72, s + 4.0 * s * (1.0 - s) * ((worn - 0.5) * 1.1 + fine * 2.5)); // half thawed is a patchwork of snow and grass, not a thin grey veil
  return vec2(s, max(reach * smoothstep(0.37, 0.49, lie), smoothstep(sl - 130.0, sl - 40.0, y)) * (1.0 - s)); }

// Which flower. h: 0..1, one flower's own number; neighbours mostly share a kind
int bloomKind(float h, float y, float tall, float wet, float melt, vec4 nB){
  if (melt > 0.12 && y > 1000.0) return 6; float d = clamp(h * 0.55 + smoothstep(0.32, 0.68, nB.b) * 0.62 - 0.08, 0.0, 0.999);
  if (y + (h - 0.5) * 260.0 > 1330.0) return d < 0.40 ? 5 : d < 0.62 ? 4 : d < 0.82 ? 1 : 0;
  if (wet > 0.45) return d < 0.72 ? 0 : 3;
  if (tall > 0.40) return d < 0.34 ? 0 : d < 0.55 ? 1 : d < 0.76 ? 3 : d < 0.90 ? 4 : 2;
  return d < 0.50 ? 1 : d < 0.86 ? 2 : 3; }
/** How thickly it flowers, 0..1: in drifts, not at all in fresh stubble. */
float bloomDensity(vec4 nB, float worn, float tall, float melt){ return max(smoothstep(0.44, 0.62, nB.r * 0.45 + nB.a * 0.25 + worn * 0.30 + 0.03) * smoothstep(0.05, 0.16, tall), smoothstep(0.1, 0.5, melt) * 0.75); }`;
