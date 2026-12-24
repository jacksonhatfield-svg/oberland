// How far the load has come. Every piece of work moves the bar by its share of the time that is still ahead, at the speed measured
// so far, so it never goes back, never waits at a number that has been reached too early, and ends exactly at 1.
import { load, save } from './settings.js';
import { traffic, unpackTime, watch } from './data.js';

const STEPS = 3, UNPACK = 1, between = (x, lo, hi) => Math.min(hi, Math.max(lo, x)); // seconds to build the valley and to unpack it, until this machine has told how long it takes

export class Progress {
  /** `show(f, text, { done, total, phase })`: bytes so far, all bytes, and 'download', 'build' or 'light'. */
  constructor(show) {
    this.show = show; this.f = 0; this.seen = 0; this.phase = 'download'; this.text = undefined; this.info = { done: 0, total: 0, phase: 'download' };
    this.build = between(+load('build') || STEPS, 0.5, 20); this.unpack = between(+load('unpack') || UNPACK, 0.1, 10); this.left = 1; this.opened = 0; this.waited = 0; this.stop = watch(() => this._news());
  }
  _move(did, ahead) { if (did > 0) this.f += (1 - this.f) * did / (did + ahead); this.show(Math.min(1, this.f), this.text, this.info); }
  /** Something has arrived or was unpacked. Both happen at once, so the longer of the two is what is waited for. */
  _news(t = traffic(), built = 0) {
    const rate = Math.max(1e4, t.done / Math.max(0.05, t.seconds)), coming = (t.total - t.done) / rate, packed = (1 - t.opened) * this.unpack, ahead = Math.max(coming, packed), before = Math.max(coming + (t.done - this.seen) / rate, packed + (t.opened - this.opened) * this.unpack);
    this.seen = t.done; this.opened = t.opened; this.info.done = t.done; this.info.total = t.total;
    const text = t.waiting ? 'Waiting for the connection' : undefined; if (text) this.text = text; else if (this.text === 'Waiting for the connection') this.text = 'The connection is back';
    this._move(before - ahead + built, ahead + this.left * this.build);
  }
  /** Enough has arrived to start building. */
  begin() { this.began = performance.now(); this.waited = 0; }
  /** The building stands still until `promise` is there, which says nothing about how fast this machine is. */
  async wait(promise) { const t = performance.now(); try { return await promise; } finally { this.waited += performance.now() - t; } }
  /** A part of the building work is done: `share` of all of it. */
  step(share, phase, text) { this.info.phase = phase; if (text) this.text = text; this.left = Math.max(0, this.left - share); this._news(undefined, share * this.build); }
  finish() { this.stop(); save('build', ((performance.now() - this.began - this.waited) / 1000).toFixed(2)); save('unpack', unpackTime().toFixed(2)); this.f = 1; this.show(1, this.text, this.info); }
  dispose() { this.stop(); }
}
