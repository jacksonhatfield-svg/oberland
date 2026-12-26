// What the sun, the moon and the clear sky send into the valley at a given hour. Plain numbers and no graphics, so the same
// code runs at once on the page (loading, scripts, jumps) and ahead of time in a worker (a moving clock).
import { addSky, skyIrradiance, transmittance, LUT_W, LUT_H } from './atmosphere.js';

const RAD = Math.PI / 180, LAT = 46.57 * RAD;
export const SUN_POWER = 15; // sunlight above the atmosphere; everything else in the scene is relative to this
const WHITE = [0.955, 1.0, 1.085], HIGH = [1.05, 1.0, 0.87]; // the eye takes high-altitude midday sun as nearly neutral; against blue shade it still looks warm, and with the sun high up it needs that help or snow turns grey
export const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));
const smoothstep = (v, a, b) => { const t = clamp((v - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };

function direction(hour, noon, decl, out) {
  const H = (hour - noon) * 15 * RAD, alt = Math.asin(Math.sin(LAT) * Math.sin(decl) + Math.cos(LAT) * Math.cos(decl) * Math.cos(H));
  const az = Math.atan2(-Math.sin(H), Math.tan(decl) * Math.cos(LAT) - Math.sin(LAT) * Math.cos(H)); // from north, clockwise; world is +x east, -z north
  out.x = Math.sin(az) * Math.cos(alt); out.y = Math.sin(alt); out.z = -Math.cos(az) * Math.cos(alt); return alt;
}
/** Both return the altitude in radians and write a unit vector to `out`. Early spring; local solar noon is about 12:25. */
export const sunAt = (hour, out) => direction(hour, 12.4, 4 * RAD, out);
export const moonAt = (hour, out) => direction(hour, 0.6, 12 * RAD, out);
/** After dusk the one shadow-casting light is the moon. */
export const moonlit = (sunAlt) => sunAlt / RAD < -4;

/** `lut`: the sky as radiance per direction. `sun` is colour times strength of the shadow-casting light, `fill` the mean light from the sky (irradiance / pi). */
export function daylight(hour, out = { lut: new Float32Array(LUT_W * LUT_H * 4) }) {
  const S = {}, M = {}, alt = sunAt(hour, S), deg = alt / RAD, moonAlt = moonAt(hour, M), sky = out.lut;
  const night = smoothstep(-deg, 3.5, 9), moon = 0.62 * night * smoothstep(moonAlt, 0.02, 0.2);

  // Real light drops a thousandfold through dusk. The eye adapts; here part of that is built into the light itself, the rest is exposure.
  const T = transmittance(2.8, S.y, [0, 0, 0]); sky.fill(0);
  if (deg > -12) addSky(sky, S, SUN_POWER);
  const irr = skyIrradiance(sky), physical = lum(T) * SUN_POWER * Math.max(S.y, 0.3) + Math.PI * lum(irr);
  const wanted = deg > 6 ? 0 : lerp(0.30, 2.8, smoothstep(deg, -3.5, 7)) * smoothstep(deg, -11, -5);
  const boost = clamp(wanted / Math.max(physical, 1e-6), deg > -4 ? 1 : 0, 900);
  const fill = Math.max(boost, Math.min(900, lerp(0.3, 0.5, smoothstep(deg, -6, 1)) * smoothstep(deg, -11, -5) / Math.max(Math.PI * lum(irr), 1e-6))); // with the sun on the horizon the valley lies in shade, so the sky alone must carry it
  // after sunset ozone turns everything but the glow low in the west deep blue
  const dusk = smoothstep(-deg, -1, 4.5), hs = Math.hypot(S.x, S.z) || 1;
  for (let j = 0, o = 0; j < LUT_H; j++) for (let i = 0; i < LUT_W; i++, o += 4) {
    const az = (i + 0.5) / LUT_W * 2 * Math.PI, west = Math.max(0, (Math.sin(az) * S.x + Math.cos(az) * S.z) / hs) ** 2 * (1 - smoothstep(j / (LUT_H - 1), 0.15, 0.55)), k = dusk * (1 - west * 0.85), l = sky[o] * 0.2126 + sky[o + 1] * 0.7152 + sky[o + 2] * 0.0722;
    sky[o] = lerp(sky[o], l * 0.62, k) * fill; sky[o + 1] = lerp(sky[o + 1], l * 0.95, k) * fill; sky[o + 2] = lerp(sky[o + 2], l * 2.3, k) * fill;
  }
  if (moon > 0) addSky(sky, M, moon * 1.5);
  for (let i = 0; i < sky.length; i += 4) { sky[i] += 0.0062 * night; sky[i + 1] += 0.0098 * night; sky[i + 2] += 0.0185 * night; }
  skyIrradiance(sky, irr);

  const useMoon = moonlit(alt), peak = lum(T), rgb = useMoon ? [0.60, 0.76, 1.0] : T.map((v, i) => lerp(v, peak, 0.16) * WHITE[i] * lerp(1, HIGH[i], smoothstep(deg, 17, 32))), power = useMoon ? moon : SUN_POWER * boost;
  const ct = transmittance(6, Math.max(S.y, -0.03), [0, 0, 0]).map((v) => v * SUN_POWER * boost / Math.PI * smoothstep(deg, -5.5, 0.5)), cl = lum(ct), glow = [0.10, 0.13, 0.17];
  out.hour = hour; out.irr = irr; out.sun = rgb.map((v) => v * power); out.disc = T.map((v) => v * 260 * Math.min(boost, 2)); out.cloud = ct.map((v, i) => lerp(v, cl, 0.2) + moon * glow[i]);
  out.stars = smoothstep(-deg, 5, 11); out.night = night; out.day = smoothstep(alt, -0.10, 0.06); out.warm = 1 - smoothstep(alt, 0.0, 0.42); out.glow = out.warm * smoothstep(deg, -6, 0); out.up = Math.max(useMoon ? M.y : S.y, 0.02);
  return out;
}
