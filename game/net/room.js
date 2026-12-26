// The line to a room: one WebSocket to the room server, kept open. It says hello, passes on what arrives and comes back by itself
// when the connection drops. What the messages mean is decided in together.js.
import { VERSION, roomName } from './wire.js';

const FULL = 4001, TOO_FAST = 4008, BEAT = 25000, RETRY = [1, 2, 4, 8, 15]; // seconds between attempts to come back
const LOCAL = /^wss?:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/;

/** Where the rooms are: built into the site, or a server on this machine named in the address bar while developing. '' means there are none. */
export function roomServer(params) {
  const dev = (params?.get('rooms') || '').replace(/\/$/, ''); if (LOCAL.test(dev)) return dev;
  return (process.env.OBERLAND_ROOMS || '').trim().replace(/^http/, 'ws').replace(/\/$/, '');
}

export class Room {
  /**
   * `on` receives: status(name) with 'connecting', 'in', 'retry', 'full', 'refused' or 'off'; welcome(message); text(message) for
   * everything else the room says; state(id, buffer) for a rider's bytes, which begin at offset 1.
   */
  constructor(server, name, hello, on) { this.server = server; this.name = roomName(name); this.hello = hello; this.on = on; this.status = 'off'; this.tries = 0; this.sent = 0; this.ws = null; this.timer = 0; this.beat = 0; this.wanted = false; }
  open() { if (!this.name || !this.server) return; this.wanted = true; this.tries = 0; this._dial(); this.beat = setInterval(() => { if (this.status === 'in' && Date.now() - this.sent > BEAT - 5000) this._put('ping'); }, BEAT); }
  _set(status) { if (this.status !== status) { this.status = status; this.on.status(status); } }
  _dial() {
    clearTimeout(this.timer); this._set(this.tries ? 'retry' : 'connecting'); let ws;
    try { ws = this.ws = new WebSocket(`${this.server}/room/${this.name}`); } catch { return this._lost(null, 0); }
    ws.binaryType = 'arraybuffer';
    ws.onopen = () => { if (ws === this.ws) this._put(JSON.stringify({ t: 'hello', v: VERSION, ...this.hello() })); };
    ws.onmessage = (e) => {
      if (ws !== this.ws) return; if (typeof e.data !== 'string') { if (e.data.byteLength > 1) this.on.state(new Uint8Array(e.data, 0, 1)[0], e.data); return; } if (e.data === 'pong') return;
      let m; try { m = JSON.parse(e.data); } catch { return; } if (!m || typeof m !== 'object') return;
      if (m.t === 'welcome') { this.tries = 0; this._set('in'); this.on.welcome(m); } else this.on.text(m);
    };
    ws.onclose = (e) => this._lost(ws, e.code);
  }
  _lost(ws, code) {
    if (ws !== this.ws && ws) return; this.ws = null; if (!this.wanted) return;
    if (code === FULL) { this.wanted = false; return this._set('full'); }
    if (code === TOO_FAST || this.tries >= 12) { this.wanted = false; return this._set('refused'); }
    this._set('retry'); this.timer = setTimeout(() => this._dial(), RETRY[Math.min(this.tries++, RETRY.length - 1)] * 1000 * (0.8 + Math.random() * 0.4));
  }
  _put(data) { if (this.ws?.readyState === 1) { this.ws.send(data); this.sent = Date.now(); return true; } return false; }
  /** A state, as bytes. Nothing is queued: a state that cannot go now is already old. */
  send(buffer) { return this.status === 'in' && this._put(buffer); }
  say(message) { return this.status === 'in' && this._put(JSON.stringify(message)); }
  close() { this.wanted = false; clearTimeout(this.timer); clearInterval(this.beat); const ws = this.ws; this.ws = null; try { ws?.close(1000, 'left'); } catch { /* it never opened */ } this._set('off'); }
}
