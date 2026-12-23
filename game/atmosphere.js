// A small physically based atmosphere, solved on the CPU: Rayleigh, haze and ozone, with an estimate of multiple scattering.
// One result drives the sun colour, the sky, the distance haze and the ambient light, so they always agree at any hour.
const GROUND = 6360, TOP = 6420; // km
const RAY = [0.005802, 0.013558, 0.0331], OZONE = [0.00065, 0.001881, 0.000085], MIE = 0.0042, MIE_G = 0.78;
const NH = 24, NM = 160, MU0 = 0.4; // transmittance table: height x sun height (square-root spaced, finest at the horizon)
const PH = 6, PM = 24; // multiple-scattering table
export const LUT_W = 64, LUT_H = 48;
const EYE = GROUND + 1.8;

const trans = new Float32Array(NH * NM * 3), multi = new Float32Array(PH * PM * 3), t3 = [0, 0, 0], m3 = [0, 0, 0];
let ready = false;

const density = (h) => [Math.exp(-h / 8), Math.exp(-h / 1.2), Math.max(0, 1 - Math.abs(h - 25) / 15)];
const exitDistance = (r, mu, R) => { const d = r * r * (mu * mu - 1) + R * R; return d < 0 ? -1 : -r * mu + Math.sqrt(d); };
const hitsGround = (r, mu) => mu < 0 && r * r * (mu * mu - 1) + GROUND * GROUND > 0;

function lookup(table, nh, nm, fh, fm, out) {
  fh = Math.min(nh - 1.001, Math.max(0, fh)); fm = Math.min(nm - 1.001, Math.max(0, fm));
  const i = fh | 0, j = fm | 0, u = fh - i, v = fm - j, a = (i * nm + j) * 3, b = a + nm * 3;
  for (let c = 0; c < 3; c++) out[c] = (table[a + c] * (1 - v) + table[a + 3 + c] * v) * (1 - u) + (table[b + c] * (1 - v) + table[b + 3 + c] * v) * u;
  return out;
}
/** Fraction of sunlight reaching height h (km) when the sun stands at sine-altitude mu. */
export function transmittance(h, mu, out = t3) {
  prepare();
  return lookup(trans, NH, NM, Math.sqrt(Math.max(0, h) / (TOP - GROUND)) * (NH - 1), (Math.sign(mu) * Math.sqrt(Math.abs(mu)) + MU0) / (1 + MU0) * (NM - 1), out);
}
const multiAt = (h, mu, out) => lookup(multi, PH, PM, Math.sqrt(Math.max(0, h) / (TOP - GROUND)) * (PH - 1), (mu + 0.3) / 1.3 * (PM - 1), out);

function prepare() {
  if (ready) return; ready = true;
  for (let i = 0; i < NH; i++) for (let j = 0; j < NM; j++) {
    const r = GROUND + 0.001 + (i / (NH - 1)) ** 2 * (TOP - GROUND - 0.002), s = j / (NM - 1) * (1 + MU0) - MU0, mu = Math.sign(s) * s * s, o = (i * NM + j) * 3;
    if (hitsGround(r, mu)) continue;
    const L = exitDistance(r, mu, TOP), N = 32; let dr = 0, dm = 0, dz = 0;
    for (let k = 0; k < N; k++) {
      const a = (k / N) ** 2 * L, b = ((k + 1) / N) ** 2 * L, t = (a + b) / 2, d = density(Math.sqrt(r * r + t * t + 2 * r * mu * t) - GROUND);
      dr += d[0] * (b - a); dm += d[1] * (b - a); dz += d[2] * (b - a);
    }
    for (let c = 0; c < 3; c++) trans[o + c] = Math.exp(-(RAY[c] * dr + MIE * 1.11 * dm + OZONE[c] * dz));
  }
  // light that has bounced more than once, treated as arriving evenly from all sides
  const N = 14, D = 32;
  for (let i = 0; i < PH; i++) for (let j = 0; j < PM; j++) {
    const r = GROUND + 0.01 + (i / (PH - 1)) ** 2 * (TOP - GROUND - 0.02), mu = j / (PM - 1) * 1.3 - 0.3, sx = Math.sqrt(1 - mu * mu), L2 = [0, 0, 0], f = [0, 0, 0];
    for (let q = 0; q < D; q++) {
      const cy = 1 - 2 * (q + 0.5) / D, sy = Math.sqrt(1 - cy * cy), ph = q * 2.39996, cx = sy * Math.cos(ph), ground = hitsGround(r, cy);
      const L = ground ? -r * cy - Math.sqrt(r * r * (cy * cy - 1) + GROUND * GROUND) : exitDistance(r, cy, TOP), T = [1, 1, 1];
      for (let k = 0; k < N; k++) {
        const a = (k / N) ** 2 * L, b = ((k + 1) / N) ** 2 * L, t = (a + b) / 2, dt = b - a, r2 = Math.sqrt(r * r + t * t + 2 * r * cy * t), d = density(r2 - GROUND);
        transmittance(r2 - GROUND, (r * mu + t * (cx * sx + cy * mu)) / r2, t3);
        for (let c = 0; c < 3; c++) { const sc = RAY[c] * d[0] + MIE * d[1], w = T[c] * sc * dt; L2[c] += w * t3[c] / (4 * Math.PI); f[c] += w; T[c] *= Math.exp(-(sc * 1.05 + OZONE[c] * d[2]) * dt); }
      }
      if (ground) { transmittance(0, mu, t3); for (let c = 0; c < 3; c++) L2[c] += T[c] * t3[c] * Math.max(0, mu) * 0.3 / Math.PI; }
    }
    for (let c = 0; c < 3; c++) multi[(i * PM + j) * 3 + c] = L2[c] / D / (1 - Math.min(0.9, f[c] / D));
  }
}

/**
 * Add the sky seen from the valley, lit by one light, to `out` (LUT_W compass directions x LUT_H elevations, RGBA floats).
 * Elevation is square-root spaced so the horizon, where the colour changes fastest, gets most of the rows.
 */
export function addSky(out, dir, power) {
  prepare();
  const STEPS = 22, mu = dir.y, hs = Math.hypot(dir.x, dir.z) || 1, dx = dir.x / hs, dz = dir.z / hs, sinS = Math.sqrt(Math.max(0, 1 - mu * mu));
  for (let j = 0; j < LUT_H; j++) {
    const el = Math.max(0.0005, (j / (LUT_H - 1)) ** 2 * Math.PI / 2), cy = Math.sin(el), cx = Math.cos(el), L = exitDistance(EYE, cy, TOP);
    for (let i = 0; i < LUT_W; i++) {
      const az = (i + 0.5) / LUT_W * 2 * Math.PI, ca = cx * (Math.sin(az) * dx + Math.cos(az) * dz), cs = ca * sinS + cy * mu, T = [1, 1, 1], o = (j * LUT_W + i) * 4;
      const pr = 0.0596831 * (1 + cs * cs), g = MIE_G, pm = 0.0795775 * (1 - g * g) / Math.pow(1 + g * g - 2 * g * cs, 1.5);
      for (let k = 0; k < STEPS; k++) {
        const a = (k / STEPS) ** 2 * L, b = ((k + 1) / STEPS) ** 2 * L, t = (a + b) / 2, dt = b - a, r = Math.sqrt(EYE * EYE + t * t + 2 * EYE * cy * t), h = r - GROUND;
        const d0 = Math.exp(-h / 8), d1 = Math.exp(-h / 1.2), d2 = Math.max(0, 1 - Math.abs(h - 25) / 15), ms = (EYE * mu + t * cs) / r;
        transmittance(h, ms, t3); multiAt(h, ms, m3);
        for (let c = 0; c < 3; c++) {
          const sr = RAY[c] * d0, sm = MIE * d1, ext = sr + sm * 1.11 + OZONE[c] * d2, e = Math.exp(-ext * dt);
          out[o + c] += power * T[c] * (t3[c] * (sr * pr + sm * pm) + m3[c] * (sr + sm)) * (1 - e) / Math.max(ext, 1e-9);
          T[c] *= e;
        }
      }
    }
  }
}

/** Mean light arriving on level ground from a sky table, as irradiance / pi. */
export function skyIrradiance(lut, out = [0, 0, 0]) {
  let w = 0; out[0] = out[1] = out[2] = 0;
  for (let j = 0; j < LUT_H - 1; j++) {
    const a = (j / (LUT_H - 1)) ** 2 * Math.PI / 2, b = ((j + 1) / (LUT_H - 1)) ** 2 * Math.PI / 2, k = (Math.sin(b) ** 2 - Math.sin(a) ** 2) / LUT_W; w += k * LUT_W;
    for (let i = 0; i < LUT_W; i++) for (let c = 0; c < 3; c++) out[c] += lut[(j * LUT_W + i) * 4 + c] * k;
  }
  for (let c = 0; c < 3; c++) out[c] /= w;
  return out;
}

export const SKY_GLSL = /* glsl */ `
uniform sampler2D uSkyLut;
vec3 skyColor(vec3 d) { // d is normalised; below the horizon the horizon colour is returned
  float el = asin(clamp(d.y, 0.0, 1.0)) * 0.63661977;
  return texture2D(uSkyLut, vec2(atan(d.x, d.z + (abs(d.x) + abs(d.z) < 1e-5 ? 1e-5 : 0.0)) * 0.15915494, (sqrt(el) * ${(LUT_H - 1).toFixed(1)} + 0.5) / ${LUT_H.toFixed(1)})).rgb;
}`;
