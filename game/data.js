// Loading and decoding of the baked world data in /public/data.
const BASE = (typeof window !== 'undefined' && window.__OBERLAND_BASE__) || '';

async function fetchBytes(url, onProgress) {
  const res = await fetch(BASE + url);
  if (!res.ok) throw new Error(`Could not load ${url} (${res.status})`);
  const total = +res.headers.get('content-length') || 0;
  const reader = res.body.getReader();
  const parts = [];
  let got = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    parts.push(value);
    got += value.length;
    onProgress?.(total ? got / total : 0);
  }
  const out = new Uint8Array(got);
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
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

function loadImage(url) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error(`Could not load ${url}`));
    img.src = BASE + url;
  });
}

export async function loadWorldData(onProgress) {
  const weights = { height: 12, far: 0.4, buildings: 2.7, trees: 2.1, albedo: 3.9, lines: 0.6, cover: 1.2, features: 0.4 };
  const totalW = Object.values(weights).reduce((a, b) => a + b, 0);
  const done = {};
  const report = (k, f) => { done[k] = f; onProgress?.(Object.entries(weights).reduce((a, [key, w]) => a + (done[key] || 0) * w, 0) / totalW); };
  const img = (k, url) => loadImage(url).then((i) => { report(k, 1); return i; });
  const bin = (k, url) => fetchBytes(url, (f) => report(k, f * 0.9)).then(gunzip).then((b) => { report(k, 1); return b; });

  const meta = await (await fetch(BASE + '/data/meta.json')).json();
  const [hRaw, fRaw, bRaw, tRaw, albedo, lines, cover, features] = await Promise.all([
    bin('height', '/data/height.bin.gz'), bin('far', '/data/far.bin.gz'), bin('buildings', '/data/buildings.bin.gz'), bin('trees', '/data/trees.bin.gz'),
    img('albedo', '/data/albedo.jpg'), img('lines', '/data/lines.png'), img('cover', '/data/cover.png'),
    fetch(BASE + '/data/features.json').then((r) => r.json()).then((j) => { report('features', 1); return j; }),
  ]);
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
