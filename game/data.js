// Loading and decoding of the baked world data in /public/data.
const BASE = (typeof window !== 'undefined' && window.__OBERLAND_BASE__) || '';
const ASSETS = JSON.parse(process.env.OBERLAND_ASSETS || '{}'); // path → [content hash, bytes], from next.config.mjs

/** Address of a file in /public with its content hash, so it can be cached for good and still be updated. */
export const assetUrl = (path) => BASE + path + (ASSETS[path] ? `?v=${ASSETS[path][0]}` : '');

const pause = (ms) => new Promise((r) => setTimeout(r, ms));

/** Fetch with two quiet retries: a phone hotspot dropping for a second should not end the load. */
async function fetchBytes(path, onProgress) {
  for (let attempt = 0; ; attempt++) {
    try {
      const res = await fetch(assetUrl(path));
      if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
      const total = ASSETS[path]?.[1] || +res.headers.get('content-length') || 0, reader = res.body.getReader(), parts = [];
      let got = 0;
      for (;;) {
        const { done, value } = await reader.read(); if (done) break;
        parts.push(value); got += value.length; onProgress?.(total ? Math.min(1, got / total) : 0);
      }
      const out = new Uint8Array(got); let o = 0;
      for (const p of parts) { out.set(p, o); o += p.length; }
      return out;
    } catch (err) { if (attempt >= 2) throw err; await pause(600 * (attempt + 1) ** 2); }
  }
}

async function gunzip(bytes) {
  if (bytes[0] !== 0x1f || bytes[1] !== 0x8b) return bytes; // the server already decompressed it
  const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** Undo the plane predictor used by tools/bake_terrain.py. */
function decodeHeights(bytes, n, min, step) {
  const lo = bytes.subarray(0, n * n), hi = bytes.subarray(n * n);
  const q = new Uint16Array(n * n), h = new Float32Array(n * n);
  for (let r = 0, i = 0; r < n; r++) {
    for (let c = 0; c < n; c++, i++) {
      const left = c ? q[i - 1] : 0, up = r ? q[i - n] : 0, ul = r && c ? q[i - n - 1] : 0;
      const v = ((lo[i] | (hi[i] << 8)) + left + up - ul) & 0xffff;
      q[i] = v;
      h[i] = min + v * step;
    }
  }
  return h;
}

async function decodeImage(bytes, path) {
  const url = URL.createObjectURL(new Blob([bytes], { type: path.endsWith('.png') ? 'image/png' : 'image/jpeg' })), img = new Image();
  try { img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
}

const FILES = {
  meta: ['/data/meta.json', 0.1], features: ['/data/features.json', 0.4], height: ['/data/height.bin.gz', 12], far: ['/data/far.bin.gz', 0.4],
  buildings: ['/data/buildings.bin.gz', 2.7], trees: ['/data/trees.bin.gz', 2.1], albedo: ['/data/albedo.jpg', 3.9], lines: ['/data/lines.png', 0.6], cover: ['/data/cover.png', 1.2],
};
const loaded = new Map(); // finished files survive a failed attempt, so "Try again" only fetches what is missing

export async function loadWorldData(onProgress) {
  const names = Object.keys(FILES), total = names.reduce((a, k) => a + FILES[k][1], 0), done = {};
  const report = (k, f) => { done[k] = f; onProgress?.(names.reduce((a, n) => a + (done[n] || 0) * FILES[n][1], 0) / total); };
  const files = {};
  await Promise.all(names.map(async (k) => {
    const [path] = FILES[k];
    if (!loaded.has(k)) {
      const bytes = await fetchBytes(path, (f) => report(k, f * 0.95));
      loaded.set(k, path.endsWith('.gz') ? await gunzip(bytes) : path.endsWith('.json') ? JSON.parse(new TextDecoder().decode(bytes)) : await decodeImage(bytes, path));
    }
    files[k] = loaded.get(k); report(k, 1);
  }));
  loaded.clear();
  const { meta, height: hRaw, far: fRaw, buildings: bRaw, trees: tRaw, albedo, lines, cover, features } = files;
  const heights = decodeHeights(hRaw, meta.n, meta.min, meta.step);
  const far = decodeHeights(fRaw, meta.farN, meta.farMin, meta.step);

  // buildings: u32 vertex count, then f32 positions, i8 normals, f32 info (u, v, kind+seed, height)
  const nv = new DataView(bRaw.buffer, bRaw.byteOffset, 4).getUint32(0, true);
  const buf = bRaw.buffer.slice(bRaw.byteOffset, bRaw.byteOffset + bRaw.byteLength);
  const buildings = {
    count: nv,
    position: new Float32Array(buf.slice(4, 4 + nv * 12)),
    normal: new Int8Array(buf.slice(4 + nv * 12, 4 + nv * 15)),
    info: new Float32Array(buf.slice(4 + nv * 15, 4 + nv * 31)),
  };
  // trees: u32 count per chunk, then {u16 x, u16 z, u8 h*4, u8 type} sorted by chunk
  const nc = meta.treeChunks * meta.treeChunks;
  const tbuf = tRaw.buffer.slice(tRaw.byteOffset, tRaw.byteOffset + tRaw.byteLength);
  const trees = { counts: new Uint32Array(tbuf.slice(0, nc * 4)), records: new DataView(tbuf, nc * 4), chunks: meta.treeChunks };
  return { meta, heights, far, buildings, trees, albedo, lines, cover, features };
}
