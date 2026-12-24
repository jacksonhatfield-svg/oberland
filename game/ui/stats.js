// The readout of ?stats=1: how fast the game has run and at what size it has settled, to be copied and sent with one click.
import { el } from './dom.js';

const STEP = 0.25, BINS = 1200, MINUTE = 60000, RING = 60 * 240; // milliseconds in a bin, 300 ms in all; a minute at 240 Hz

export class Stats {
  /** `facts()`: [[name, value], …] of what the game knows about itself: resolution, quality, draws. */
  constructor(host, facts) {
    this.facts = facts; this.bins = new Uint32Array(BINS); this.count = this.sum = 0; this.ring = new Float32Array(RING); this.head = this.kept = 0; this.minute = 0; this.sorted = new Float32Array(RING); this.cpu = 0; this.next = 0; this.out = new Map();
    this.rows = el('dl'); this.button = el('button', '', 'Copy'); this.button.type = 'button'; this.button.addEventListener('click', () => this._copy()); this.root = el('div', 'ui', el('style', '', `
      .readout { position: absolute; left: 12px; bottom: 12px; pointer-events: auto; background: #fff; border: 1px solid #111; padding: 8px 10px; font-size: 13px; line-height: 1.35; }
      .readout dl { display: grid; grid-template-columns: auto auto; gap: 0 14px; } .readout dt { color: #5b5852; } .readout dd { text-align: right; font-variant-numeric: tabular-nums; }
      .readout button { display: block; width: 100%; margin-top: 7px; padding: 4px 0; border: 1px solid #111; border-radius: 0; background: #ffcb05; color: #111; font: inherit; font-weight: 700; cursor: pointer; }`), el('div', 'readout', this.rows, this.button)); this.root.style.setProperty('--u', 1); host.append(this.root);
  }
  /** A frame of play: `ms` since the one before, `cpu` spent in script. */
  frame(ms, cpu) {
    if (ms > 1000) return; this.bins[Math.min(BINS - 1, (ms / STEP) | 0)]++; this.count++; this.sum += ms; this.cpu += (cpu - this.cpu) * 0.05;
    this.ring[this.head] = ms; this.head = (this.head + 1) % RING; this.kept = Math.min(RING, this.kept + 1); this.minute += ms;
    while (this.minute > MINUTE && this.kept > 1) { const o = (this.head - this.kept + RING) % RING; this.minute -= this.ring[o]; this.kept--; }
  }
  /** Mean of the slowest hundredth of all frames since the start, in ms. */
  _worst() { let left = Math.max(1, Math.ceil(this.count / 100)), n = left, sum = 0; for (let i = BINS - 1; i >= 0 && left > 0; i--) { const k = Math.min(left, this.bins[i]); sum += k * (i + 0.5) * STEP; left -= k; } return sum / n; }
  _lately() {
    const n = this.kept, a = this.sorted.subarray(0, n); let sum = 0, slow = 0; for (let i = 0; i < n; i++) sum += a[i] = this.ring[(this.head - n + i + RING) % RING];
    a.sort(); const k = Math.max(1, Math.ceil(n / 100)); for (let i = n - k; i < n; i++) slow += a[i]; return [sum / n, slow / k];
  }
  lines() {
    const fps = (ms) => (ms > 0 ? (1000 / ms).toFixed(ms > 100 ? 1 : 0) : '0'), pair = ([mean, worst]) => `${fps(mean)} fps, worst 1% ${fps(worst)} fps`;
    return [['Since the start', this.count ? pair([this.sum / this.count, this._worst()]) : 'Not played yet'], ['Last minute', this.kept ? pair(this._lately()) : 'Not played yet'], ...this.facts(), ['Script', `${this.cpu.toFixed(1)} ms a frame`]];
  }
  /** Bring the panel up to date, twice a second at most. */
  show(now) {
    if (now < this.next) return; this.next = now + 500;
    for (const [name, value] of this.lines()) { let dd = this.out.get(name); if (!dd) { dd = el('dd'); this.rows.append(el('dt', '', name), dd); this.out.set(name, dd); } if (dd.textContent !== value) dd.textContent = value; }
  }
  async _copy() {
    const text = `Oberland\n${this.lines().map(([a, b]) => `${a}: ${b}`).join('\n')}\n${navigator.userAgent}`; let ok = true;
    try { await navigator.clipboard.writeText(text); } catch { const t = el('textarea'); t.value = text; this.root.append(t); t.select(); ok = document.execCommand('copy'); t.remove(); }
    this.button.textContent = ok ? 'Copied' : 'Could not copy'; clearTimeout(this.timer); this.timer = setTimeout(() => { this.button.textContent = 'Copy'; }, 1500);
  }
  dispose() { clearTimeout(this.timer); this.root.remove(); }
}
