// One colour sheet and one tint sheet for everything alive. The tint sheet says whose colour a texel takes:
// red = jacket, green = trousers, blue = hair, red and green together = skin, black = keep the painted colour.
import { sharp, scaled, clamp, step, mix } from './source.mjs';
export const W = 2048, H = 1536;
const rgb = new Float32Array(W * H * 3), own = new Float32Array(W * H * 3), done = new Uint8Array(W * H); // linear colour, tint weights
const lin = (x) => { x /= 255; return x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }, enc = (x) => { x = clamp(x); return 255 * (x <= 0.0031308 ? x * 12.92 : 1.055 * x ** (1 / 2.4) - 0.055); };
export const JACKET = 1, TROUSERS = 2, HAIR = 3, SKIN = 4;
const CODE = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1], [1, 1, 0]];

/** Place an image in the cell [x, y, w, h]. region(u, v, r, g, b) -> [code, weight] picks the tint; each region is levelled so that its own average is mid grey. */
export async function place(img, [x0, y0, w, h], region, grade) {
  const d = await scaled(img, w, h), code = new Uint8Array(w * h), wt = new Float32Array(w * h), sum = new Float32Array(5 * 4);
  for (let i = 0; i < w * h; i++) {
    const r = lin(d[i * 3]), g = lin(d[i * 3 + 1]), b = lin(d[i * 3 + 2]); if (!region) continue;
    const [c, k] = region((i % w + 0.5) / w, (((i / w) | 0) + 0.5) / h, r, g, b); code[i] = c; wt[i] = k; if (k > 0.6 && r + g + b > 0.02) { sum[c * 4] += r; sum[c * 4 + 1] += g; sum[c * 4 + 2] += b; sum[c * 4 + 3]++; }
  }
  for (let i = 0; i < w * h; i++) {
    const c = code[i], k = c ? wt[i] : 0, o = ((y0 + ((i / w) | 0)) * W + x0 + i % w) * 3, n = Math.max(1, sum[c * 4 + 3]); let q = [lin(d[i * 3]), lin(d[i * 3 + 1]), lin(d[i * 3 + 2])]; if (grade) q = grade(q, (i % w + 0.5) / w, (((i / w) | 0) + 0.5) / h);
    if (k) { const cloth = c !== SKIN, L = (q[0] * 0.3 + q[1] * 0.55 + q[2] * 0.15) / ((sum[c * 4] * 0.3 + sum[c * 4 + 1] * 0.55 + sum[c * 4 + 2] * 0.15) / n + 1e-6); q = q.map((v, j) => mix(v, clamp(cloth ? L : v / (sum[c * 4 + j] / n + 1e-6), 0.12, 1.9) * 0.5, k)); }
    for (let j = 0; j < 3; j++) { rgb[o + j] = q[j]; own[o + j] = CODE[c][j] * k; } done[o / 3] = 1;
  }
}
/** Multiply the detail of a cell: fn(u, v) -> factor. */
export function shade([x0, y0, w, h], fn) { for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) { const k = fn((x + 0.5) / w, (y + 0.5) / h); if (k !== 1) { const o = ((y0 + y) * W + x0 + x) * 3; rgb[o] *= k; rgb[o + 1] *= k; rgb[o + 2] *= k; } } }
/** Flat patches for modelled parts: PLAIN keeps the vertex colour, CLOTH multiplies it with the tint in the jacket slot. */
const patch = (x0, y0, v, c) => { for (let y = y0; y < y0 + 32; y++) for (let x = x0; x < x0 + 32; x++) { const o = (y * W + x) * 3; for (let j = 0; j < 3; j++) { rgb[o + j] = v; own[o + j] = CODE[c][j]; } done[o / 3] = 1; } return [(x0 + 16) / W, (y0 + 16) / H]; };
export const PLAIN = patch(W - 32, H - 32, 1, 0), CLOTH = patch(W - 80, H - 32, 0.5, JACKET);
export const uvIn = ([x, y, w, h], [u, v]) => [(x + u * w) / W, (y + v * h) / H];
export const sample = (u, v) => { const o = (Math.min(H - 1, Math.max(0, (v * H) | 0)) * W + Math.min(W - 1, Math.max(0, (u * W) | 0))) * 3; return [rgb[o], rgb[o + 1], rgb[o + 2], own[o], own[o + 1], own[o + 2]]; };

export async function sheets() {
  const colour = Buffer.alloc(W * H * 3); for (let i = 0; i < rgb.length; i++) colour[i] = Math.round(enc(rgb[i]));
  const w = W / 2, h = H / 2, tint = Buffer.alloc(w * h * 3); for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) for (let j = 0; j < 3; j++) { const o = (y * 2 * W + x * 2) * 3 + j; tint[(y * w + x) * 3 + j] = Math.round((own[o] + own[o + 3] + own[o + W * 3] + own[o + W * 3 + 3]) / 4 * 15) * 17; }
  return [await sharp(colour, { raw: { width: W, height: H, channels: 3 } }).webp({ quality: 80, effort: 6, smartSubsample: true }).toBuffer(), await sharp(tint, { raw: { width: w, height: h, channels: 3 } }).webp({ lossless: true, effort: 6 }).toBuffer()];
}
export { step };
