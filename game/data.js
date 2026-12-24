// Fetching the baked world from /public and unpacking it in workers. It is started by the page, before the game's own code has arrived.
import { unpack as unpackHere } from './codec.js';

const BASE = (typeof window !== 'undefined' && window.__OBERLAND_BASE__) || '';
const ASSETS = JSON.parse(process.env.OBERLAND_ASSETS || '{}'); // path → [content hash, bytes], from next.config.mjs

/** Address of a file in /public with its content hash, so it can be cached for good and still be updated. */
export const assetUrl = (path) => BASE + path + (ASSETS[path] ? `?v=${ASSETS[path][0]}` : '');

const LANES = 6, STALL = 12000, TRIES = 5, pause = (ms) => new Promise((r) => setTimeout(r, ms));
const files = new Map(), queue = [], got = {}, watchers = new Set(); // path → promise of its bytes; what has arrived survives a failed attempt
let lanes = 0, began = 0, waiting = false, opened = 0, labour = 0; // bytes unpacked, and the seconds all workers together spent on them

const size = (path) => ASSETS[path]?.[1] || 0;
const tell = () => { for (const fn of watchers) fn(); };
const SEALED = Object.keys(ASSETS).reduce((sum, path) => sum + (path.endsWith('.bin') ? size(path) : 0), 0) || 1;
/** Bytes that have arrived and bytes there are, over everything asked for so far. `opened`: how much of the packed part is unpacked, 0 to 1. `waiting`: the connection is gone. */
export function traffic() { let done = 0, total = 0; for (const path of files.keys()) { done += Math.min(got[path] || 0, size(path)); total += size(path); } return { done, total, waiting, opened: Math.min(1, opened / SEALED), seconds: (performance.now() - began) / 1000 }; }
/** Seconds it takes to unpack everything here, once it has been done. */
export const unpackTime = () => labour / workers();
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
  if (!files.get(path)) {
    began ||= performance.now(); const p = new Promise((done, fail) => queue.push(() => download(path).then(done, (err) => { files.set(path, null); fail(err); })));
    p.catch(() => {}); files.set(path, p); next();
  }
  return files.get(path);
}
/** The game has made what it needs of the bytes. */
export function letGo() { for (const path of files.keys()) files.set(path, null); }
/** What becomes of a file's bytes, which can then go. A failure is forgotten, so the next attempt starts afresh. */
const made = new Map();
function make(path, fn) {
  if (!made.has(path)) { const p = grab(path).then(fn).then((v) => { files.set(path, null); return v; }); p.catch(() => made.delete(path)); made.set(path, p); }
  return made.get(path);
}

// --- workers
const crew = [], jobs = [], workers = () => Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 1)); let calls = 0, deaths = 0, alone = false;
function hire() {
  let w; try { w = new Worker(new URL('./data.worker.js', import.meta.url), { type: 'module' }); } catch { deaths = GIVE_UP; return; }
  w.job = null; crew.push(w);
  w.onmessage = ({ data }) => { const j = w.job; w.job = null; if (data.error) j.fail(new Error(data.error)); else finished(j, data.out); assign(); };
  w.onerror = (e) => { // its script did not arrive, or this page may not have workers
    e.preventDefault?.(); crew.splice(crew.indexOf(w), 1); if (w.job) jobs.unshift(w.job); w.job = null; if (navigator.onLine !== false) deaths++;
    online().then(() => pause(200 * deaths)).then(assign);
  };
}
const GIVE_UP = 6, finished = (j, out) => { labour += (performance.now() - j.at) / 1000; opened += j.bytes.length; j.done(out); tell(); };
function assign() {
  if (deaths >= GIVE_UP) return void byHand();
  while (jobs.length > crew.filter((w) => !w.job).length && crew.length < workers() && deaths < GIVE_UP) hire();
  for (const w of crew) if (!w.job && jobs.length) { const j = (w.job = jobs.shift()), bytes = j.bytes.slice().buffer; j.at = performance.now(); w.postMessage({ id: calls++, kind: j.kind, bytes, meta: j.meta }, [bytes]); }
}
/** Without workers the page unpacks one file after another, with a pause for the loading screen in between. */
async function byHand() { if (alone) return; alone = true; while (jobs.length) { const j = jobs.shift(); await pause(0); j.at = performance.now(); try { finished(j, unpackHere(j.kind, j.bytes, j.meta)); } catch (err) { j.fail(err); } } alone = false; }
const unpack = (kind, bytes, meta) => new Promise((done, fail) => { jobs.push({ kind, bytes, meta, done, fail, at: 0 }); assign(); });

// --- the world
const json = (bytes) => JSON.parse(new TextDecoder().decode(bytes)), STRIPS = Object.keys(ASSETS).filter((p) => p.startsWith('/data/height-')).sort();
const ART = Object.keys(ASSETS).filter((p) => p.startsWith('/art/signs-')).sort(), PEOPLE = ['/life/life.bin.gz', '/life/coats.webp', '/life/tints.webp', '/models/rider.glb'];

/** Decoded away from the page and ready to be handed to the graphics card as it is. */
async function picture(bytes, type) {
  const blob = new Blob([bytes], { type });
  try { return await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' }); }
  catch { const url = URL.createObjectURL(blob), img = new Image(); try { img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); } }
}
const albedo = () => make('/data/albedo.avif', (b) => picture(b, 'image/avif').catch(() => make('/data/albedo.jpg', (j) => picture(j, 'image/jpeg')))); // Safari before 16.4 cannot read AVIF

const PICTURES = { albedo, lines: () => make('/data/lines.webp', (b) => picture(b, 'image/webp')), cover: () => make('/data/cover.webp', (b) => picture(b, 'image/webp')) };

let heights = null;
const packed = async (name, kind = name) => { const m = await make('/data/meta.json', json); return make(`/data/${name}.bin`, (b) => unpack(kind, b, m)); };
const strip = async (path, i) => { const m = await make('/data/meta.json', json); return make(path, async (b) => { const { h } = await unpack('height', b, m); heights ||= new Float32Array(m.n * m.n); heights.set(h, i * h.length); }); };
/** What the land is made of. The build begins with this while trees and people are still on their way. */
const land = () => [make('/data/meta.json', json), packed('buildings'), packed('far'), make('/data/features.json', json), PICTURES.albedo(), PICTURES.lines(), PICTURES.cover(), ...STRIPS.map(strip)];

/** Start on everything the first view needs, in the order it is needed. What fails is asked for again by the functions below. */
export function preload() {
  for (const path of ['/data/meta.json', ...STRIPS, '/data/buildings.bin', '/data/features.json', '/data/far.bin', '/data/albedo.avif', '/data/lines.webp', '/data/cover.webp', '/data/trees.bin', ...PEOPLE, ...ART]) grab(path);
  for (const p of [...land(), packed('trees')]) p.catch(() => {});
}
export async function loadLand() {
  const [meta, buildings, far, features, albedo, lines, cover] = await Promise.all(land()), data = { meta, heights, far: far.h, buildings, features, albedo, lines, cover }; heights = null;
  for (const path of [...made.keys()]) if (path !== '/data/meta.json' && path !== '/data/trees.bin') made.delete(path);
  return data;
}
export async function loadTrees(meta) {
  const { counts, records } = await packed('trees'); for (const w of crew) w.terminate(); crew.length = 0; made.clear();
  return { counts, records, chunks: meta.treeChunks };
}
/** Resolves when the files for the rider and the people are in the browser's cache, from where their own loaders take them. */
export const peopleArrived = () => Promise.all(PEOPLE.map(grab));
