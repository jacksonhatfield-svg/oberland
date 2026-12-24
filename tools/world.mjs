// The baked world in plain Node, exactly as the browser's workers unpack it.
import { readFileSync } from 'node:fs';
import { unpack } from '../game/codec.js';

const DATA = new URL('../public/data/', import.meta.url), json = (name) => JSON.parse(readFileSync(new URL(name, DATA))), bytes = (name) => new Uint8Array(readFileSync(new URL(name, DATA)));

/** { meta, features, heights, trees, buildings }. `heights` lies in shared memory, so a worker can have it without a copy. */
export function openWorld() {
  const meta = json('meta.json'), heights = new Float32Array(new SharedArrayBuffer(meta.n * meta.n * 4)); for (let s = 0; s < meta.strips; s++) { const { h } = unpack('height', bytes(`height-${s}.bin`), meta); heights.set(h, s * h.length); }
  const { counts, records } = unpack('trees', bytes('trees.bin'), meta), { count, position, normal, info } = unpack('buildings', bytes('buildings.bin'), meta);
  return { meta, features: json('features.json'), heights, trees: { counts, records, chunks: meta.treeChunks }, buildings: { count, position, normal, info } };
}
