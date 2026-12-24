// Unpacks one world file at a time away from the page. Several of these run side by side.
import { unpack } from './codec.js';
self.onmessage = ({ data: { id, kind, bytes, meta } }) => {
  try { const out = unpack(kind, new Uint8Array(bytes), meta); self.postMessage({ id, out }, out.give); }
  catch (err) { self.postMessage({ id, error: String(err?.message || err) }); }
};
