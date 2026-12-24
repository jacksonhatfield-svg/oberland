// Fetching the baked world from /public and unpacking it in workers. It is started by the page, before the game's own code has arrived.
const BASE = (typeof window !== 'undefined' && window.__OBERLAND_BASE__) || '';
const ASSETS = JSON.parse(process.env.OBERLAND_ASSETS || '{}'); // path → [content hash, bytes], from next.config.mjs

/** Address of a file in /public with its content hash, so it can be cached for good and still be updated. */
export const assetUrl = (path) => BASE + path + (ASSETS[path] ? `?v=${ASSETS[path][0]}` : '');

const LANES = 6, STALL = 12000, TRIES = 5, pause = (ms) => new Promise((r) => setTimeout(r, ms));
const files = new Map(), queue = [], got = {}, watchers = new Set(); // path → promise of its bytes; what has arrived survives a failed attempt
let lanes = 0, began = 0, waiting = false;

const size = (path) => ASSETS[path]?.[1] || 0;
const tell = () => { for (const fn of watchers) fn(); };
/** Bytes that have arrived and bytes there are, over everything asked for so far. `waiting`: the connection is gone. */
export function traffic() { let done = 0, total = 0; for (const path of files.keys()) { done += Math.min(got[path] || 0, size(path)); total += size(path); } return { done, total, waiting, seconds: (performance.now() - began) / 1000 }; }
/** Call `fn` whenever something has arrived. Returns the way to stop. */
export function watch(fn) { watchers.add(fn); return () => watchers.delete(fn); }

const online = () => new Promise((r) => { if (navigator.onLine !== false) return r(); waiting = true; tell(); addEventListener('online', () => { waiting = false; r(); }, { once: true }); });

/** One file, through a connection that may be slow, drop or go silent: it carries on from the byte it had reached. */
async function download(path) {
  let parts = [], have = 0;
  for (let fails = 0; ;) {
    await online(); const stop = new AbortController(), from = have; let timer; const alive = () => { clearTimeout(timer); timer = setTimeout(() => stop.abort(), STALL); };
    try {
      alive(); const res = await fetch(assetUrl(path), { signal: stop.signal, priority: 'low', headers: have ? { Range: `bytes=${have}-` } : {} });
      if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
      if (have && res.status !== 206) { parts = []; have = 0; }
      for (const reader = res.body.getReader(); ;) { const { done, value } = await reader.read(); if (done) break; alive(); parts.push(value); have += value.length; got[path] = have; tell(); }
      if (have < size(path)) throw new Error(`${path} ended early`);
      const out = new Uint8Array(have); let o = 0; for (const p of parts) { out.set(p, o); o += p.length; } return out;
    } catch (err) {
      if (path.endsWith('.json')) { parts = []; have = 0; } // sent compressed, so its bytes cannot be counted from here
      fails = have > from ? 1 : fails + 1; if (fails >= TRIES) throw err; await pause(500 * fails * fails);
    } finally { clearTimeout(timer); }
  }
}

function next() { while (lanes < LANES && queue.length) { lanes++; queue.shift()().finally(() => { lanes--; next(); }); } }
/** The bytes of a file in /public: fetched once, a few files at a time in the order they are asked for. */
export function grab(path) {
  if (!files.has(path)) {
    began ||= performance.now(); const p = new Promise((done, fail) => queue.push(() => download(path).then(done, (err) => { files.delete(path); fail(err); })));
    p.catch(() => {}); files.set(path, p); next();
  }
  return files.get(path);
}
/** What becomes of a file's bytes, which can then go. A failure is forgotten, so the next attempt starts afresh. */
const made = new Map();
function make(path, fn) {
  if (!made.has(path)) { const p = grab(path).then(fn).then((v) => { files.set(path, null); return v; }); p.catch(() => made.delete(path)); made.set(path, p); }
  return made.get(path);
}

// --- workers
const crew = [], jobs = []; let calls = 0;
function hire() {
  const w = new Worker(new URL('./data.worker.js', import.meta.url), { type: 'module' }); w.job = null; crew.push(w);
  const over = (fn) => { const j = w.job; w.job = null; if (j) fn(j); assign(); };
  w.onmessage = ({ data }) => over((j) => (data.error ? j.fail(new Error(data.error)) : j.done(data.out)));
  w.onerror = (e) => { e.preventDefault?.(); crew.splice(crew.indexOf(w), 1); over((j) => j.here()); }; // workers may be forbidden: then the page does it
}
function assign() { for (const w of crew) if (!w.job && jobs.length) { w.job = jobs.shift(); w.postMessage(w.job.message, [w.job.message.bytes]); } }
function unpack(kind, bytes, meta) {
  const here = async () => (await import('./codec.js')).unpack(kind, bytes, meta);
  if (typeof Worker === 'undefined') return here();
  return new Promise((done, fail) => {
    jobs.push({ done, fail, here: () => here().then(done, fail), message: { id: calls++, kind, bytes: bytes.slice().buffer, meta } });
    if (crew.length < Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1))) hire(); assign();
  });
}

// --- the world
const json = (bytes) => JSON.parse(new TextDecoder().decode(bytes)), STRIPS = Object.keys(ASSETS).filter((p) => p.startsWith('/data/height-')).sort();
const PEOPLE = ['/life/life.bin.gz', '/life/coats.webp', '/life/tints.webp', '/models/rider.glb'];

/** Decoded away from the page and ready to be handed to the graphics card as it is. */
async function picture(bytes, type) {
  const blob = new Blob([bytes], { type });
  try { return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
  catch { const url = URL.createObjectURL(blob), img = new Image(); try { img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); } }
}
const albedo = () => make('/data/albedo.avif', (b) => picture(b, 'image/avif').catch(() => make('/data/albedo.jpg', (j) => picture(j, 'image/jpeg')))); // Safari before 16.4 cannot read AVIF

let heights = null;
function world() {
  const meta = make('/data/meta.json', json), packed = (path, kind) => make(path, async (b) => unpack(kind, b, await meta));
  const strips = STRIPS.map((path, i) => make(path, async (b) => { const m = await meta, { h } = await unpack('height', b, m); heights ||= new Float32Array(m.n * m.n); heights.set(h, i * h.length); }));
  const rest = [packed('/data/trees.bin', 'trees'), packed('/data/buildings.bin', 'buildings'), packed('/data/far.bin', 'far'), make('/data/features.json', json), albedo(), make('/data/lines.webp', (b) => picture(b, 'image/webp')), make('/data/cover.webp', (b) => picture(b, 'image/webp'))];
  return [meta, ...rest, ...strips];
}
/** Start everything the first view needs, in the order in which it takes longest to unpack. What fails is asked for again by `loadWorldData`. */
export function preload() { for (const p of world()) p.catch(() => {}); for (const path of PEOPLE) grab(path); }

export async function loadWorldData() {
  const [meta, trees, buildings, far, features, albedo, lines, cover] = await Promise.all(world()); const h = heights;
  for (const w of crew) w.terminate(); crew.length = 0; for (const path of made.keys()) files.delete(path); made.clear(); heights = null;
  return { meta, heights: h, far: far.h, trees: { counts: trees.counts, records: trees.records, chunks: meta.treeChunks }, buildings: { count: buildings.count, position: buildings.position, normal: buildings.normal, info: buildings.info }, albedo, lines, cover, features };
}
