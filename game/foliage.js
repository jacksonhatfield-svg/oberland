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
