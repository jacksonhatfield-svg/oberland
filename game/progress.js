// How far the load has come. Every piece of work moves the bar by its share of the time that is still ahead, at the speed measured
// so far, so it never goes back, never waits at a number that has been reached too early, and ends exactly at 1.
import { load, save } from './settings.js';
import { traffic, watch } from './data.js';

const STEPS = 3; // seconds to build the valley, until this machine has told how long it takes

export class Progress {
  /** `show(f, text, { done, total, phase })`: bytes so far, all bytes, and 'download', 'build' or 'light'. */
  constructor(show) {
    this.show = show; this.f = 0; this.seen = 0; this.phase = 'download'; this.text = undefined; this.info = { done: 0, total: 0, phase: 'download' };
    this.build = Math.min(20, Math.max(0.5, +load('build') || STEPS)); this.left = 1; this.stop = watch(() => this._bytes());
  }
  _move(did, ahead) { if (did > 0) this.f += (1 - this.f) * did / (did + Math.max(0, ahead)); this.show(Math.min(1, this.f), this.text, this.info); }
  _bytes() {
    const t = traffic(), rate = Math.max(1e4, t.done / Math.max(0.05, t.seconds)), fresh = t.done - this.seen; this.seen = t.done; this.info.done = t.done; this.info.total = t.total;
    const text = t.waiting ? 'Waiting for the connection' : undefined; if (text) this.text = text; else if (this.text === 'Waiting for the connection') this.text = 'The connection is back';
    this._move(fresh / rate, (t.total - t.done) / rate + this.build);
  }
  /** Everything has arrived; from here on the work is the machine's own. */
  arrived() { this.stop(); this.began = performance.now(); }
  /** A part of the building work is done: `share` of all of it. */
  step(share, phase, text) { this.info.phase = phase; this.text = text; this.left -= share; this._move(share, this.left); }
  finish() { this.stop(); save('build', ((performance.now() - this.began) / 1000).toFixed(2)); this.f = 1; this.show(1, this.text, this.info); }
  dispose() { this.stop(); }
}
