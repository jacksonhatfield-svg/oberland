// Oberland rooms: one Durable Object per room name. Riders simulate themselves; a room only passes on what each one says.
//   wss://<host>/room/<name>      a rider's connection to a room
// Riders send two kinds of message:
//   binary   where they are, a few times a second. Passed on to everyone else unread, with the sender's number in front.
//   text     JSON, rarely: hello (name and clothes), look (a change of either) and world (time of day, weather, snow line).
// The room uses hibernating WebSockets, so a room where nobody moves costs nothing, and the free plan's daily allowance is the
// only limit: past it Cloudflare refuses connections until midnight UTC, and nothing is ever charged.
import { DurableObject } from 'cloudflare:workers';

const ROOM = /^[a-z0-9][a-z0-9-]{1,23}$/, LOOK = /^[a-z0-9.,:_-]{0,200}$/, WEATHER = ['clear', 'changing', 'snow', 'fog'];
const MOST_BYTES = 160, MOST_TEXT = 1200; // a rider's state is about 60 bytes
const PER_SECOND = 24, BURST = 48, TEXT_COSTS = 6, PATIENCE = 400; // messages a rider may send, and how many are dropped before the rider is
const FULL = 4001, TOO_FAST = 4008;

/** `*` in a pattern stands for any run of characters: https://oberland-*.vercel.app */
function allowed(origin, list) {
  const patterns = (list || '').split(',').map((s) => s.trim()).filter(Boolean); if (!patterns.length) return true; if (!origin) return false;
  return patterns.some((p) => new RegExp(`^${p.split('*').map((s) => s.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*')}$`).test(origin));
}
const text = (body, status = 200) => new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8' } });
const name = (v) => (typeof v === 'string' ? v.replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16) : '');
const look = (v) => (typeof v === 'string' && LOOK.test(v) ? v : '');
const within = (v, min, max) => typeof v === 'number' && v >= min && v <= max;

export default {
  async fetch(request, env) {
    const url = new URL(request.url), at = url.pathname.match(/^\/room\/([^/]+)$/);
    if (url.pathname === '/') return text('Oberland rooms are open.\n');
    if (!at) return text('Not found\n', 404);
    if ((request.headers.get('Upgrade') || '').toLowerCase() !== 'websocket') return text('A room is joined over a WebSocket.\n', 426);
    if (!allowed(request.headers.get('Origin'), env.ALLOWED_ORIGINS)) return text('This site may not use these rooms.\n', 403);
    const code = decodeURIComponent(at[1]).toLowerCase(); if (!ROOM.test(code)) return text('A room name is 2 to 24 letters, digits or hyphens.\n', 400);
    return env.ROOMS.get(env.ROOMS.idFromName(code)).fetch(request);
  },
};

export class Room extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env); this.most = Math.max(2, Math.min(64, Number(env.MAX_RIDERS) || 16)); this.riders = null; this.world = undefined;
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair('ping', 'pong')); // a heartbeat that neither wakes the room nor counts as a request
  }
  /** Everyone connected, with what they said about themselves. Rebuilt from the sockets after the room has slept. */
  all() { if (!this.riders) { this.riders = new Map(); for (const ws of this.ctx.getWebSockets()) { const a = ws.deserializeAttachment(); if (a) this.riders.set(ws, { ...a, tokens: BURST, t: Date.now(), dropped: 0 }); } } return this.riders; }
  keep(ws, r) { ws.serializeAttachment({ id: r.id, name: r.name, look: r.look, v: r.v, in: r.in }); }
  async land() { if (this.world === undefined) this.world = (await this.ctx.storage.get('world')) || null; return this.world; }

  async fetch() {
    const [client, server] = Object.values(new WebSocketPair()), riders = this.all();
    if (riders.size >= this.most) { server.accept(); server.close(FULL, 'full'); return new Response(null, { status: 101, webSocket: client }); }
    const taken = new Set([...riders.values()].map((r) => r.id)); let id = 1; while (taken.has(id)) id++;
    this.ctx.acceptWebSocket(server); const r = { id, name: '', look: '', v: 0, in: false, tokens: BURST, t: Date.now(), dropped: 0 }; riders.set(server, r); this.keep(server, r);
    return new Response(null, { status: 101, webSocket: client });
  }

  /** May this rider send another message now? Each has a bucket that fills at PER_SECOND. */
  spend(ws, r, cost) {
    const now = Date.now(); r.tokens = Math.min(BURST, r.tokens + ((now - r.t) / 1000) * PER_SECOND); r.t = now; if (r.tokens >= cost) { r.tokens -= cost; return true; }
    if (++r.dropped > PATIENCE) this.drop(ws, TOO_FAST, 'too many messages'); return false;
  }
  send(ws, data) { try { ws.send(data); } catch { /* it is closing, and its close will be reported */ } }
  /** To everyone who has said hello, except `but`. */
  tell(data, but) { const s = typeof data === 'string' ? data : JSON.stringify(data); for (const [ws, r] of this.all()) if (ws !== but && r.in) this.send(ws, s); }

  async webSocketMessage(ws, message) {
    const riders = this.all(), me = riders.get(ws); if (!me) return;
    if (typeof message !== 'string') {
      if (!me.in || message.byteLength < 2 || message.byteLength > MOST_BYTES || !this.spend(ws, me, 1)) return;
      const out = new Uint8Array(message.byteLength + 1); out[0] = me.id; out.set(new Uint8Array(message), 1);
      for (const [other, r] of riders) if (other !== ws && r.in) this.send(other, out);
      return;
    }
    if (message.length > MOST_TEXT || !this.spend(ws, me, TEXT_COSTS)) return;
    let m; try { m = JSON.parse(message); } catch { return; } if (!m || typeof m !== 'object') return;
    if (m.t === 'hello' || m.t === 'look') {
      const first = !me.in; if (m.t === 'look' && first) return;
      me.name = name(m.name) || `Rider ${me.id}`; me.look = look(m.look); if (first) { me.v = within(m.v, 0, 1e6) ? Math.floor(m.v) : 0; me.in = true; } this.keep(ws, me);
      if (!first) return this.tell({ t: 'look', id: me.id, name: me.name, look: me.look }, ws);
      let world = await this.land(); if (!world) world = await this.shape(m.world, me.id); // the first one in brings the weather
      this.send(ws, JSON.stringify({ t: 'welcome', id: me.id, name: me.name, now: Date.now(), most: this.most, world, riders: [...riders.values()].filter((r) => r.in && r !== me).map((r) => ({ id: r.id, name: r.name, look: r.look, v: r.v })) }));
      return this.tell({ t: 'join', id: me.id, name: me.name, look: me.look, v: me.v }, ws);
    }
    if (m.t === 'world' && me.in) { const world = await this.shape(m, me.id); if (world) this.tell({ t: 'world', ...world }); }
  }
  /** The valley everyone in the room sees: validated, stamped with this server's time and kept. Returns null if nothing in it was usable. */
  async shape(m, by) {
    if (!m || typeof m !== 'object') return this.world || null; const was = (await this.land()) || {}, w = { ...was };
    if (within(m.hour, 0, 24)) w.hour = Math.round(m.hour * 1000) / 1000; if (typeof m.clock === 'boolean') w.clock = m.clock; if (WEATHER.includes(m.weather)) w.weather = m.weather; if (within(m.snow, 700, 2600)) w.snow = Math.round(m.snow);
    if (w.hour == null) return this.world || null; w.clock = !!w.clock; w.weather ||= 'clear'; w.snow ??= 1560; w.at = Date.now(); w.by = by;
    this.world = w; await this.ctx.storage.put('world', w); return w;
  }

  /** Close a connection from this side and tell the others. */
  drop(ws, code, reason) { try { ws.close(code, reason); } catch { /* already gone */ } return this.gone(ws); }
  async gone(ws) {
    const riders = this.all(), r = riders.get(ws); if (!r) return; riders.delete(ws); if (r.in) this.tell({ t: 'leave', id: r.id });
    if (!riders.size) { this.world = null; await this.ctx.storage.deleteAll(); } // an empty room forgets everything: the next rider starts it afresh
  }
  async webSocketClose(ws, code, reason) {
    try { if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason); else ws.close(); } catch { /* the reply to a close that is already complete */ }
    await this.gone(ws);
  }
  async webSocketError(ws) { await this.gone(ws); }
}
