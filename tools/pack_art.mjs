// Packs the graphics for signs, posters, skis and windows into public/art and writes game/art-rects.js.
// The artwork is drawn in Figma, section "Oberland in-world graphics", one frame per sheet. Export each frame at 1x as PNG without a background
// under the names in tools/art_sheets.json (ways.png, town.png, ...). Then: node tools/pack_art.mjs <folder with the PNGs> [quality]
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';

const root = fileURLToPath(new URL('..', import.meta.url)), [folder, quality = '84'] = process.argv.slice(2);
if (!folder) { console.error('Usage: node tools/pack_art.mjs <folder with the PNGs> [quality]'); process.exit(1); }
const SIZE = 2048, PAD = 4; // each picture is carried on past its edge by PAD pixels, which keeps its neighbours out of the first three mip levels
const ATLASES = [['ways', 'town', 'windows'], ['bar', 'gear', 'posters']]; // things that stand together share a texture
const sheets = JSON.parse(readFileSync(`${root}tools/art_sheets.json`, 'utf8'));

const ORDERS = [(p, q) => q.H - p.H || q.W - p.W, (p, q) => q.W * q.H - p.W * p.H, (p, q) => Math.max(q.W, q.H) - Math.max(p.W, p.H), (p, q) => q.W + q.H - p.W - p.H];
/** Place each picture in the free rectangle it fits most tightly, trying a few orders. Returns null when they do not fit. */
function pack(items, scale) {
  for (const order of ORDERS) {
    let free = [[0, 0, SIZE, SIZE]]; const boxes = items.map((o) => { const w = Math.round(o.px * scale), h = Math.max(1, Math.round(o.px * scale * o.h / o.w)); return { o, w, h, W: w + PAD * 2, H: h + PAD * 2 }; }).sort(order);
    const placed = boxes.every((b) => {
      let best = null;
      for (const [x, y, w, h] of free) if (w >= b.W && h >= b.H) { const near = Math.min(w - b.W, h - b.H), far = Math.max(w - b.W, h - b.H); if (!best || near < best.near || (near === best.near && far < best.far)) best = { x, y, near, far }; }
      if (!best) return false; const X = (b.x = best.x), Y = (b.y = best.y), R = X + b.W, B = Y + b.H, cut = [];
      for (const f of free) {
        const [x, y, w, h] = f; if (x >= R || x + w <= X || y >= B || y + h <= Y) { cut.push(f); continue; }
        if (x < X) cut.push([x, y, X - x, h]); if (x + w > R) cut.push([R, y, x + w - R, h]); if (y < Y) cut.push([x, y, w, Y - y]); if (y + h > B) cut.push([x, B, w, y + h - B]);
      }
      const within = (p, q) => p[0] >= q[0] && p[1] >= q[1] && p[0] + p[2] <= q[0] + q[2] && p[1] + p[3] <= q[1] + q[3];
      free = cut.filter((p, i) => !cut.some((q, j) => i !== j && within(p, q) && (j < i || !within(q, p)))); return true;
    });
    if (placed) return boxes;
  }
  return null;
}

mkdirSync(`${root}public/art`, { recursive: true });
const rects = {}, files = [];
for (const [a, names] of ATLASES.entries()) {
  const items = names.flatMap((n) => sheets[n].items.map((o) => ({ ...o, sheet: n }))); let scale = 1, boxes; while (!(boxes = pack(items, scale))) scale -= 0.005;
  const px = Buffer.alloc(SIZE * SIZE * 4), known = new Uint8Array(SIZE * SIZE);
  for (const b of boxes) {
    const { o } = b, s = sheets[o.sheet], left = Math.round(o.x), top = Math.round(o.y);
    const { data } = await sharp(`${folder}/${o.sheet}.png`).extract({ left, top, width: Math.min(s.w - left, Math.round(o.w)), height: Math.min(s.h - top, Math.round(o.h)) }).ensureAlpha()
      .resize(b.w, b.h, { fit: 'fill', kernel: 'lanczos3' }).sharpen({ sigma: 0.6, m1: 0.4, m2: 0.8 }).raw().toBuffer({ resolveWithObject: true });
    for (let y = 0; y < b.H; y++) for (let x = 0; x < b.W; x++) {
      const sx = Math.min(b.w - 1, Math.max(0, x - PAD)), sy = Math.min(b.h - 1, Math.max(0, y - PAD)), inside = x >= PAD && y >= PAD && x < b.W - PAD && y < b.H - PAD;
      const i = (sy * b.w + sx) * 4, k = (b.y + y) * SIZE + b.x + x, j = k * 4, alpha = o.cut ? (inside ? data[i + 3] : 0) : 255;
      px[j] = data[i]; px[j + 1] = data[i + 1]; px[j + 2] = data[i + 2]; px[j + 3] = alpha; known[k] = !o.cut || (inside && alpha > 40) ? 1 : 0;
    }
    const r = { a, u0: (b.x + PAD) / SIZE, v0: 1 - (b.y + PAD + b.h) / SIZE, u1: (b.x + PAD + b.w) / SIZE, v1: 1 - (b.y + PAD) / SIZE, w: o.metres[0], h: o.metres[1] }; if (o.cut) r.cut = 1; if (o.lit) r.lit = o.lit; rects[o.name] = r;
  }
  // colour spreads from the pictures into everything see-through, so that shrinking the texture never mixes in black
  let front = []; for (let k = 0; k < known.length; k++) if (known[k]) front.push(k);
  while (front.length) { const next = []; for (const k of front) { const x = k % SIZE; for (const n of [x ? k - 1 : -1, x < SIZE - 1 ? k + 1 : -1, k - SIZE, k + SIZE]) if (n >= 0 && n < known.length && !known[n]) { known[n] = 1; px.copy(px, n * 4, k * 4, k * 4 + 3); next.push(n); } } front = next; }
  const file = `/art/signs-${a}.webp`, bytes = await sharp(px, { raw: { width: SIZE, height: SIZE, channels: 4 } }).webp({ quality: +quality, alphaQuality: 90, effort: 6, smartSubsample: true, exact: true }).toBuffer();
  writeFileSync(`${root}public${file}`, bytes); files.push(file);
  console.log(`${file}: ${boxes.length} pictures at ${Math.round(scale * 100)}%, ${Math.round(boxes.reduce((n, b) => n + b.w * b.h, 0) / SIZE / SIZE * 100)}% full, ${Math.round(bytes.length / 1024)} KB`);
}
const n = (x) => +x.toFixed(6), rows = Object.entries(rects).map(([k, r]) => `  ${k}: { a: ${r.a}, u0: ${n(r.u0)}, v0: ${n(r.v0)}, u1: ${n(r.u1)}, v1: ${n(r.v1)}, w: ${r.w}, h: ${r.h}${r.cut ? ', cut: 1' : ''}${r.lit ? `, lit: '${r.lit}'` : ''} },`);
writeFileSync(`${root}game/art-rects.js`, `// Written by tools/pack_art.mjs. Where each picture lies in its texture (v runs upwards) and its real size in metres. cut: has see-through parts. lit: gives off light.\nexport const atlases = ${JSON.stringify(files).replaceAll('"', "'")};\nexport const rects = {\n${rows.join('\n')}\n};\n`);
