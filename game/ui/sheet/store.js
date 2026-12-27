// Keeps the drawn squares of the map sheet and asks the worker for missing ones, nearest first and never more than two at a time.

const KEEP = 96; // squares, 1 MB each: about three full Retina sheets
const SURVEY = 2048;

export class SheetStore {
  constructor() {
    this.size = 8192; // metres across, until the survey says otherwise
    this.squares = new Map(); this.views = new Set(); this.queues = new Map(); this.busy = 0; this.asked = new Set(); this.ready = false; this.snow = 1560; this.race = false; this.stats = { squares: 0, ms: 0, prepare: 0 };
  }

  /** Hand the survey data to the worker. Heights go over at 4 m, which is all the sheet can show. */
  async load(data, terrain) {
    this.size = terrain.size; this.snow = terrain.snowLine; if (this.worker) return;
    this.worker = new Worker(new URL('./worker.js', import.meta.url), { type: 'module' });
    this.worker.onmessage = ({ data: m }) => this._receive(m);
    const n = terrain.n, k = n / SURVEY, h = terrain.h, heights = new Float32Array(SURVEY * SURVEY);
    for (let j = 0, o = 0; j < SURVEY; j++) for (let i = 0; i < SURVEY; i++, o++) { const q = j * k * n + i * k; heights[o] = (h[q] + h[q + 1] + h[q + n] + h[q + n + 1]) / 4; }
    const [cover, lines] = await Promise.all([createImageBitmap(data.cover), createImageBitmap(data.lines)]);
    this.worker?.postMessage({ type: 'world', heights, n: SURVEY, cell: this.size / SURVEY, size: this.size, cover, lines, features: data.features }, [heights.buffer, cover, lines]);
  }
  /** The sheet follows the snow line. Old squares stay up until their new versions arrive. */
  setSnow(m) { if (m !== this.snow) { this.snow = m; this.changed(); } }
  /** Whether the run is on, and so drawn across the sheet. */
  setRace(on) { if (on !== this.race) { this.race = on; this.changed(); } }
  changed() { for (const v of this.views) v.invalidate(); }

  /** The square if it is drawn, else null; `want` collects what is missing or out of date. */
  get(scale, px, minor, tx, ty, want) {
    const key = `${scale.toFixed(5)}/${px}/${minor}/${tx}/${ty}`, found = this.squares.get(key);
    if (found) { this.squares.delete(key); this.squares.set(key, found); }
    if (want && (!found || found.snow !== this.snow || found.race !== this.race)) want.push({ type: 'square', key, S: scale, px, minor, snow: this.snow, race: this.race, tx, ty });
    return found?.bitmap || null;
  }
  /** Say what a view needs, most important first. This replaces what it asked for before; the view on screen goes first. */
  request(view, list) { this.queues.delete(view); if (list.length) this.queues.set(view, list); this._next(); }
  /** One square of ground cut anywhere, for the minimap: `from` is what drawPart() takes. It goes straight to `done(bitmap, from)` and is not kept. */
  part(from, done) { if (!this.ready) return false; this.taker = done; this.worker.postMessage({ type: 'part', snow: this.snow, race: this.race, ...from }); return true; }
  _next() {
    while (this.ready && this.busy < 2) {
      let from = null; for (const [view, list] of this.queues) if (list.length && (!from || view.visible)) from = list;
      if (!from) return;
      const q = from.shift(); if (this.asked.has(q.key)) continue;
      this.busy++; this.asked.add(q.key); this.worker.postMessage(q);
    }
  }
  _receive(m) {
    if (m.type === 'ready') { this.ready = true; this.stats.prepare = m.ms; this.changed(); return; }
    if (m.type === 'part') return this.taker(m.bitmap, m);
    this.busy--; this.asked.delete(m.key); this.stats.squares++; this.stats.ms += m.ms;
    this.squares.get(m.key)?.bitmap.close(); this.squares.delete(m.key); this.squares.set(m.key, { bitmap: m.bitmap, snow: m.snow, race: m.race });
    for (const [key, old] of this.squares) { if (this.squares.size <= KEEP) break; old.bitmap.close(); this.squares.delete(key); }
    this.changed(); this._next();
  }
  dispose() { this.worker?.terminate(); this.worker = null; for (const s of this.squares.values()) s.bitmap.close(); this.squares.clear(); this.views.clear(); }
}
