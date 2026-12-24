// The one foliage texture, drawn at load: a spruce bough on the left, a spray of leaves on the right, and an opaque strip along the top edge for bark.
// Red holds light and dark within the spray, alpha its outline.
import * as THREE from 'three';

const W = 1024, H = 512, HALF = W / 2, STRIP = 24;
/** u and v of a bark vertex, and of solid foliage; the shaders treat everything in the strip as solid. */
export const BARK_UV = [0.5, 1 - STRIP / 2 / H], HEART_UV = [0.95, 1 - STRIP / 2 / H], SOLID = 1 - STRIP / H;
/** Texture coordinates of a bough: `side` -1..1 across it, `along` 0 at the trunk to 1 at the tip. */
export const boughUv = (side, along) => [0.25 + side * 0.245, 0.01 + along * (SOLID - 0.03)];
/** Texture coordinates of a leaf spray, both -1..1. */
export const leafUv = (x, y) => [0.75 + x * 0.245, (0.5 + y * 0.49) * (SOLID - 0.01)];

export function makeFoliageTexture() {
  let seed = 9; const R = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, r = (a, b) => a + (b - a) * R();
  const layer = (fill) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = fill; x.fillRect(0, 0, W, H); x.lineCap = 'round'; return x; };
  const tone = layer('#666'), mask = layer('#000'), grey = (v) => { const g = Math.max(0, Math.min(255, Math.round(v * 255))); return `rgb(${g},${g},${g})`; };
  const line = (x0, y0, x1, y1, width, v) => { for (const [c, col, w] of [[tone, grey(v), width + 0.8], [mask, '#fff', width]]) { c.strokeStyle = col; c.lineWidth = w; c.beginPath(); c.moveTo(x0, y0); c.lineTo(x1, y1); c.stroke(); } };

  // --- bough: side twigs off a stem, each a dense brush of needles, darkest at the heart
  const root = H - 4, tip = STRIP + 34, len = root - tip, clip = (x) => Math.max(6, Math.min(HALF - 6, x));
  const twig = (x, y, a, l, shade) => {
    const own = r(0.55, 1.3), steps = Math.max(3, Math.round(l / 3.2)), curl = r(-0.010, 0.012) * Math.sign(Math.cos(a)); let px = x, py = y;
    for (let i = 0; i < steps; i++) {
      const f = i / steps, nx = px + Math.cos(a) * 3.2, ny = py - Math.sin(a) * 3.2, n = r(7, 11) * (1 - 0.6 * f * f), v = own * (shade + 0.62 * f) + r(-0.07, 0.07); a += curl;
      line(px, py, nx, ny, 2.4 * (1 - f) + 0.8, v * 0.6);
      for (const s of [-1, 1]) { const b = a + s * r(0.55, 0.95); line(px, py, clip(px + Math.cos(b) * n), py - Math.sin(b) * n, 1.7, v); }
      px = clip(nx); py = ny;
    }
  };
  for (let i = 0; i < 25; i++) for (const s of [-1, 1]) { // twigs fork again and again, so the spray closes up and only its rim is open
    const t = Math.min(0.97, (i + r(0.1, 0.9)) / 25), reach = (t < 0.28 ? 0.50 + 1.75 * t : 1.32 * Math.pow(1 - t, 0.85)) * r(0.70, 1.04), y = root - t * len, a = Math.PI / 2 - s * r(0.74, 1.0) * (1 - 0.45 * t), l = Math.max(16, reach * HALF * 0.56);
    for (const at of [0.28, 0.46, 0.64, 0.8]) for (const side of [-1, 1]) if (l * (1 - at) > 14 && R() < 0.86) twig(HALF / 2 + Math.cos(a) * l * at, y - Math.sin(a) * l * at, a + side * r(0.5, 0.85), l * (1 - at) * r(0.42, 0.66), 0.20 + 0.42 * at);
    twig(HALF / 2, y, a, l, 0.14 + 0.16 * t);
  }
  twig(HALF / 2, root - len * 0.86, Math.PI / 2, len * 0.13, 0.6); line(HALF / 2, root, HALF / 2, tip + 40, 3.2, 0.24);

  // --- leaves: small ovals crowded round the middle, thinning to single leaves at the edge
  const cy = (H + STRIP) / 2;
  for (let i = 0; i < 1150; i++) {
    const a = R() * 6.2832, d = Math.pow(R(), 0.60) * (1 + 0.12 * Math.sin(a * 3 + 1) + 0.12 * Math.sin(a * 7)) * 0.84, x = HALF * 1.5 + Math.cos(a) * d * 232, y = cy + Math.sin(a) * d * 226, turn = R() * Math.PI, big = r(6, 10.5), v = 0.26 + 0.46 * (i / 1150) + r(-0.09, 0.12);
    for (const [c, col, g] of [[tone, grey(v), 1], [mask, '#fff', 0]]) { c.fillStyle = col; c.beginPath(); c.ellipse(x, y, big + g, big * 0.58 + g, turn, 0, 6.2832); c.fill(); }
    tone.strokeStyle = grey(v * 0.72); tone.lineWidth = 1.2; tone.beginPath(); tone.moveTo(x - Math.cos(turn) * big, y - Math.sin(turn) * big); tone.lineTo(x + Math.cos(turn) * big, y + Math.sin(turn) * big); tone.stroke();
  }
  mask.fillStyle = tone.fillStyle = '#fff'; mask.fillRect(0, 0, W, STRIP); mask.fillStyle = '#000'; mask.fillRect(0, STRIP, W, 8);

  const t = tone.getImageData(0, 0, W, H).data, m = mask.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, o = ((H - 1 - y) * W + x) * 4; out[o] = out[o + 1] = out[o + 2] = t[i]; out[o + 3] = m[i]; } // v runs upwards
  const tex = new THREE.DataTexture(out, W, H, THREE.RGBAFormat);
  tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 4; tex.needsUpdate = true; return tex;
}

/** Eight kinds of tuft, each in a square of its own. First row from the bottom: grasses in ear, a mixed stand, a short tuft, flowers on stalks; second: broad wet growth, straw, alpine rose, cow parsley. Red holds light and dark, green how much of it is straw, blue the petals, alpha the outline. */
export const TUFT_ATLAS = [1024, 512];
export function makeTuftTexture() {
  const [W, H] = TUFT_ATLAS, C = W / 4; let seed = 21; const R = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296, r = (a, b) => a + (b - a) * R();
  const layer = (fill) => { const c = document.createElement('canvas'); c.width = W; c.height = H; const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = fill; x.fillRect(0, 0, W, H); x.lineCap = x.lineJoin = 'round'; return x; };
  const look = layer('rgb(110,20,0)'), mask = layer('#000'), rgb = (t, dry, bloom) => `rgb(${[t, dry, bloom].map((v) => Math.max(0, Math.min(255, Math.round(v * 255))))})`; let X = 0, Y = 0;
  const clip = (x) => Math.max(5, Math.min(C - 5, x)), stroke = (x0, y0, x1, y1, w, t, dry, bloom = 0) => { for (const [c, col, g] of [[look, rgb(t, dry, bloom), 1.6], [mask, '#fff', 0]]) { c.strokeStyle = col; c.lineWidth = w + g; c.beginPath(); c.moveTo(X + clip(x0), Y + C - y0); c.lineTo(X + clip(x1), Y + C - y1); c.stroke(); } };
  const dot = (x, y, a, b, turn, t, dry, bloom) => { for (const [c, col, g] of [[look, rgb(t, dry, bloom), 0.8], [mask, '#fff', 0]]) { c.fillStyle = col; c.beginPath(); c.ellipse(X + clip(x), Y + C - Math.max(3, Math.min(C - 5, y)), a + g, b + g, turn, 0, 6.2832); c.fill(); } };
  /** A blade from the ground: it leans, then droops; darkest at the root. Returns where it ends. */
  const blade = (x, high, lean, w, own, dry) => { let px = x, py = 0; for (let i = 1; i <= 7; i++) { const t = i / 7, nx = x + lean * t * t, ny = high * (t - 0.16 * Math.abs(lean) / high * t * t); stroke(px, py, nx, ny, Math.max(1.3, w * (1 - 0.8 * t * t)), own * (0.42 + 0.62 * t), dry); px = nx; py = ny; } return [px, py]; };
  const stand = (n, lo, hi, w, spread, dry) => { for (let i = 0; i < n; i++) { const x = C / 2 + (R() + R() - 1) * C * spread; blade(x, r(lo, hi) * C, (x - C / 2) * r(0.1, 0.7) + r(-26, 26), r(w * 0.7, w * 1.3), r(0.34, 0.68) + 0.12 * i / n, R() < dry ? r(0.6, 1) : r(0, 0.12)); } };
  const ear = (x, y, kind, t, lean) => { // panicle, spike or foxtail, nodding the way the stalk leans
    const at = (h) => x + lean * 0.35 * h; if (kind === 0) for (let i = 0; i < 18; i++) { const h = i / 18, s = i % 2 ? 1 : -1, l = 13 * Math.sin(Math.PI * Math.min(1, 0.15 + h)) * r(0.4, 1), y0 = y + 6 - 42 * h; stroke(at(-h * 20), y0, at(-h * 20) + s * l, y0 + l * 0.7, 0.9, t, 0.45); dot(at(-h * 20) + s * l, y0 + l * 0.7, 1.9, 1.0, s * 0.7, t * r(0.8, 1.15), 0.5, 0); }
    else for (let i = 0; i < 14; i++) { const h = i / 14, w = Math.sin(Math.PI * (0.12 + 0.8 * h)); dot(at(-h * 20) + (i % 2 ? 1 : -1) * (kind === 1 ? 1.7 : 0.7) * w, y - 32 * h, 2.6, 1.3, (i % 2 ? -1 : 1) * 1.1, t * (0.72 + 0.4 * (i % 2)), kind === 1 ? 0.55 : 0.36, 0); } };
  const cell = (k, fn) => { X = (k & 3) * C; Y = H - C - (k >> 2) * C; look.save(); mask.save(); for (const c of [look, mask]) { c.beginPath(); c.rect(X, Y, C, C); c.clip(); } fn(); look.restore(); mask.restore(); };
  cell(0, () => { stand(58, 0.35, 0.74, 4.2, 0.40, 0.14); for (let i = 0; i < 13; i++) { const l = r(-26, 26), [x, y] = blade(r(0.16, 0.84) * C, r(0.64, 0.97) * C, l, 1.7, r(0.5, 0.75), r(0.15, 0.5)); ear(x, y, i % 3, r(0.45, 0.85), l); } });
  cell(1, () => { stand(74, 0.30, 0.86, 5.2, 0.42, 0.10); for (let i = 0; i < 6; i++) { const l = r(-24, 24), [x, y] = blade(r(0.2, 0.8) * C, r(0.72, 0.95) * C, l, 1.7, 0.6, 0.3); ear(x, y, i % 3, r(0.45, 0.8), l); } for (let i = 0; i < 16; i++) { const x = r(0.12, 0.88) * C, y = r(0.10, 0.42) * C, a = R() * 6.28; for (let k = 0; k < 3; k++) dot(x + Math.cos(a + k * 2.1) * 6, y + Math.sin(a + k * 2.1) * 5, 5.5, 4, a + k * 2.1, r(0.4, 0.66), 0, 0); } });
  cell(2, () => stand(86, 0.40, 0.92, 7.5, 0.34, 0.14));
  cell(3, () => { stand(48, 0.30, 0.70, 4.6, 0.42, 0.10); for (let i = 0; i < 15; i++) { const [x, y] = blade(r(0.10, 0.90) * C, r(0.55, 0.95) * C, r(-24, 24), 2.4, 0.6, 0.05), s = r(5.5, 8); dot(x, y, s, s * r(0.45, 0.9), r(-0.5, 0.5), r(0.55, 0.95), 0, 1); dot(x, y + 1, s * 0.3, s * 0.22, 0, 0.35, 0.3, 0.8); } });
  cell(4, () => { stand(34, 0.55, 0.95, 5.5, 0.36, 0.06); for (let i = 0; i < 26; i++) { const [x, y] = blade(r(0.16, 0.84) * C, r(0.18, 0.62) * C, r(-40, 40), 3, r(0.35, 0.55), 0); dot(x, y, r(16, 25), r(7, 10), r(-0.9, 0.9), r(0.34, 0.66), 0, 0); } });
  cell(5, () => stand(92, 0.35, 0.92, 5.5, 0.36, 0.86));
  cell(6, () => { for (let i = 0; i < 420; i++) { const a = r(0.05, 3.09), d = Math.sqrt(R()) * 0.96, x = C / 2 + Math.cos(a) * d * C * 0.46, y = 8 + Math.sin(a) * d * C * 0.74; dot(x, y, r(7, 11), r(3, 4.6), r(0, 3.14), 0.20 + 0.42 * (i / 420) + r(-0.07, 0.07), 0, 0); } for (let i = 0; i < 34; i++) { const a = r(0.15, 2.99), d = r(0.35, 0.95), x = C / 2 + Math.cos(a) * d * C * 0.44, y = 10 + Math.sin(a) * d * C * 0.72; for (let k = 0; k < 7; k++) dot(x + r(-9, 9), y + r(-6, 8), r(3.4, 5), r(3, 4.4), R() * 3, r(0.45, 1), 0, 1); } });
  cell(7, () => { stand(22, 0.18, 0.44, 4.4, 0.36, 0.08); for (let i = 0; i < 6; i++) { const [x, y] = blade(r(0.2, 0.8) * C, r(0.56, 0.90) * C, r(-30, 30), 2.8, 0.5, 0.05), big = r(0.6, 1); // umbels: small flat plates of florets, each on a ray of its own
    for (let k = -3; k <= 3; k++) { const ex = x + k * 8.5 * big + r(-1.5, 1.5), ey = y + 4 - k * k * 0.5 + r(-1.5, 2); stroke(x, y - 15 * big, ex, ey, 1.1, 0.45, 0.05); for (let m = 0; m < 7; m++) dot(ex + (m - 3) * 1.35, ey + 1.5 + r(-1.1, 1.1), 1.3, 0.9, 0, r(0.5, 1), 0, 1); } } for (let i = 0; i < 90; i++) dot(r(0.18, 0.82) * C, r(0.05, 0.40) * C, r(5, 9), r(2, 3.4), R() * 3, r(0.34, 0.62), 0, 0); });
  const l = look.getImageData(0, 0, W, H).data, m = mask.getImageData(0, 0, W, H).data, out = new Uint8Array(W * H * 4);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const i = (y * W + x) * 4, o = ((H - 1 - y) * W + x) * 4; out[o] = l[i]; out[o + 1] = l[i + 1]; out[o + 2] = l[i + 2]; out[o + 3] = m[i]; }
  const tex = new THREE.DataTexture(out, W, H, THREE.RGBAFormat); tex.generateMipmaps = true; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.magFilter = THREE.LinearFilter; tex.anisotropy = 2; tex.needsUpdate = true; return tex;
}
