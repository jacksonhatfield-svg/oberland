// Riding together. Everyone in a room simulates their own rider, exactly as when alone, and says where they are eight times a second;
// this file sends ours, keeps the others (net/track.js), has them drawn (net/riders.js, net/tags.js) and keeps the room's time of day,
// weather and snow line the same for all. Nothing here can change how the player rides.
//   game.together.join('eiger-42')      enter a room, leaving any other
//   game.together.leave()
//   game.events 'together' { type }     'status', 'riders' or 'world': something the interface shows has changed
import * as THREE from 'three';
import { load, save, clock as clockText } from './settings.js';
import { nearestPlace } from './places.js';
import { SPORTS } from './sports/index.js';
import { WORN } from './village/wardrobe.js';
import { Room, roomServer } from './net/room.js';
import { Track } from './net/track.js';
import { Riders, jacketOf } from './net/riders.js';
import { Tags } from './net/tags.js';
import { AWAY, BYTES, CRASH, GAIT, GEAR, GROUND, HIPS, POSE, RIDING, S, SPORT, SWITCH, TRICK, VERSION, gather, lookText, pack, roomName, snapshot, unpack } from './net/wire.js';

const EVERY = 0.125, AT_REST = 2, DEBOUNCE = 0.35, KEEP_TIME = 1; // seconds between states while moving and while still; after a change to the valley before it is told; between looks at the room's clock
const FLIERS = new Set(['wingsuit', 'superman', 'supersonic']), WORLD = new Set(['hour', 'weather', 'clock', 'snowLine']);
const WORDS = ['eiger', 'monch', 'jungfrau', 'murren', 'wengen', 'birg', 'staubbach', 'schilthorn', 'tschuggen', 'lauberhorn', 'breithorn', 'gspaltenhorn', 'sefinen', 'allmend', 'winteregg', 'grutsch'];
const SAY = { connecting: '', in: '', retry: 'Lost the room. Trying again', full: 'That room is full', refused: 'The room could not be reached', off: '' };

/** A fresh room name: a place and a number, easy to say down a phone. */
export const newRoomName = () => `${WORDS[Math.floor(Math.random() * WORDS.length)]}-${10 + Math.floor(Math.random() * 90)}`;

export class Together {
  /** `parts`: { scene, character, terrain, camera, canvas, params, dawn, dusk }. */
  constructor(game, parts) {
    Object.assign(this, parts); this.game = game; this.server = roomServer(parts.params); this.room = null; this.code = ''; this.status = 'off'; this.id = 0; this.peers = new Map(); this.list = [];
    this.name = (load('name') || '').slice(0, 16); this.mine = snapshot(); this.sent = snapshot(); this.sent.t = -1; this.bytes = new ArrayBuffer(BYTES); this.since = 9; this.t0 = performance.now(); this.scratch = snapshot();
    this.shared = null; this.offset = 0; this.applying = false; this.dirty = 0; this.timeT = 0;
    this.riders = new Riders(game, parts.scene, parts.character, game.explore.ghost.shapes); this.tags = new Tags(game.hud.hud.root);
    game.events.on('setting', (s) => { if (this.on && !this.applying && WORLD.has(s.name)) this.dirty = DEBOUNCE; });
    game.events.on('outfit', () => this._look());
    const wanted = roomName(parts.params.get('room')); if (wanted && this.available) this.join(wanted);
  }
  /** False where the site was built without a room server: then nothing about riding together is shown. */
  get available() { return !!this.server; }
  get on() { return this.status === 'in'; }
  /** True while the time of day, the weather and the snow line belong to a room, a lost connection that is being made again included: the run (run.js) leaves them alone then. */
  get shares() { return this.on || !!this.shared && this.status === 'retry'; }
  /** The address that brings a friend into this room. */
  get link() { const u = new URL(location.href); u.search = ''; u.hash = ''; u.searchParams.set('room', this.code); return u.toString(); }
  setQuality() { this.riders.setQuality(); }
  _tell(type) { this.game.events.emit('together', { type }); }
  _address(code) { try { const u = new URL(location.href); if (code) u.searchParams.set('room', code); else u.searchParams.delete('room'); history.replaceState(null, '', u); } catch { /* a page that may not touch its address */ } }

  // --- coming and going
  join(code) {
    code = roomName(code); if (!code || !this.available) return false; if (this.room && code === this.code && this.status !== 'full' && this.status !== 'refused') return true; this.leave(true);
    this.code = code; this.room = new Room(this.server, code, () => ({ name: this.name, look: this._wears(), world: this._valley() }), { status: (s) => this._status(s), welcome: (m) => this._welcome(m), text: (m) => this._text(m), state: (id, buffer) => this._state(id, buffer) });
    this.room.open(); this._address(code); return true;
  }
  leave(quiet = false) { if (!this.room) return; const room = this.room; this.room = null; room.close(); this._clear(); this.code = ''; this.shared = null; this.status = 'off'; this._address(''); if (!quiet) this._tell('status'); }
  setName(name) { name = String(name || '').replace(/[\u0000-\u001f\u007f<>]/g, '').trim().slice(0, 16); if (name === this.name) return; this.name = name; save('name', name); this._look(); }
  _status(status) {
    const was = this.status; this.status = status; if (status !== 'in') this._clear();
    if (SAY[status] && was !== status) this.game.hud.toast(SAY[status], 3000); if (status === 'full' || status === 'refused') this._address('');
    this._tell('status');
  }
  _clear() { for (const p of this.peers.values()) this._forget(p); this.peers.clear(); this.list.length = 0; this._tell('riders'); }
  _forget(p) { this.riders.remove(p); this.tags.remove(p); }
  _welcome(m) {
    this.id = m.id; this.called = m.name; this.offset = (Number(m.now) || Date.now()) - Date.now(); this._clear(); for (const r of m.riders || []) this._add(r);
    this.sent.t = -1; this.since = 9; if (m.world) this._adopt(m.world);
    const n = this.peers.size; this.game.hud.toast(n ? `Room ${this.code}, ${n === 1 ? `with ${this.list[0].name}` : `${n} others riding`}` : `Room ${this.code}. Nobody else yet`, 3200); this._tell('riders');
  }
  _add(r) {
    if (!r || typeof r.id !== 'number' || r.id === this.id || this.peers.has(r.id)) return null;
    const p = { id: r.id, name: String(r.name || `Rider ${r.id}`), look: String(r.look || ''), old: r.v !== VERSION, track: new Track(), s: snapshot(), seen: false, quiet: false, away: false, riding: null, hidden: false, range: 0, model: null, figure: null, tag: null, crash: null, ease: {}, place: { onRoof: false, agl: 0 },
      who: { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), yaw: 0, onGround: true, sport: 'walk', vis: { params: { crouch: 0.3, lean: 0, spread: 1 }, normal: new THREE.Vector3(0, 1, 0), anim: null } }, gait: { idle: 1, walk: 0, run: 0 } };
    p.colour = jacketOf(p.look); this.peers.set(p.id, p); this.list.push(p); return p;
  }
  _text(m) {
    if (m.t === 'join') { const p = this._add(m); if (p) { this.game.hud.toast(p.old ? `${p.name} joined on another version of the game` : `${p.name} joined`, 2600); this._tell('riders'); } }
    else if (m.t === 'leave') { const p = this.peers.get(m.id); if (!p) return; this._forget(p); this.peers.delete(p.id); this.list.splice(this.list.indexOf(p), 1); this.game.hud.toast(`${p.name} left`, 2200); this._tell('riders'); }
    else if (m.t === 'look') { const p = this.peers.get(m.id); if (!p) return; p.name = String(m.name || p.name); p.look = String(m.look || ''); p.colour = jacketOf(p.look); this.riders.dress(p); this._tell('riders'); }
    else if (m.t === 'world') { const by = this.peers.get(m.by), was = this.shared; this._adopt(m); if (by && was) this.game.hud.toast(`${by.name} ${m.hour !== was.hour || m.clock !== was.clock ? `set the time to ${clockText(this._hour())}` : m.weather !== was.weather ? 'changed the weather' : 'moved the snow line'}`, 2600); }
  }
  _state(id, buffer) { const p = this.peers.get(id); if (p && !p.old && unpack(buffer, 1, this.scratch)) p.track.add(this.scratch, performance.now()); }
  _wears() { const w = this.game.village?.wardrobe; return w ? lookText(WORN, w.worn) : ''; }
  _look() { if (this.on) this.room.say({ t: 'look', name: this.name, look: this._wears() }); }

  // --- one valley for everyone in the room
  /** The valley as this player has it. The run lowers the snow for itself only, so what it covers up is what counts. */
  _valley() { const g = this.game; return { hour: g.sky.hour, clock: !!g.settings.get('clock'), weather: g.settings.get('weather'), snow: Math.round(g.run.snow ?? g.terrain.snowLine) }; }
  /** The room's time of day now: the hour it was set to, moved on by its clock at the pace the game's own keeps, a minute every five seconds. */
  _hour() { const w = this.shared, { dawn, dusk } = this; if (!w) return this.game.sky.hour; if (!w.clock) return w.hour; const gone = Math.max(0, Date.now() + this.offset - w.at) / 1000, day = dusk - dawn; return dawn + ((((w.hour - dawn + gone / 300) % day) + day) % day); }
  _adopt(w) {
    const g = this.game, s = g.settings; this.shared = { hour: Number(w.hour), clock: !!w.clock, weather: w.weather, snow: Number(w.snow), at: Number(w.at) || Date.now() + this.offset }; this.applying = true; this.dirty = 0;
    try { if (s.get('weather') !== w.weather) s.set('weather', w.weather); if (!!s.get('clock') !== !!w.clock) s.set('clock', !!w.clock); if (Math.abs(g.terrain.snowLine - w.snow) >= 1) s.set('snowLine', w.snow); this._keepTime(true); } finally { this.applying = false; }
    this._tell('world');
  }
  /** Bring the light to the room's hour, in whole minutes: every change of it bakes the light again. */
  _keepTime(now) { const g = this.game, h = Math.round(this._hour() * 60) / 60; if (Math.abs(g.sky.hour - h) > (now ? 0.004 : 0.012)) g.setHour(h); }

  // --- every frame
  /** `playing` is false in menus, on the map, in photo mode and during the film: the player is still told about, as paused. */
  update(dt, time, playing, show) {
    if (!this.room) return; const g = this.game, now = performance.now();
    if (this.on) {
      if (this.dirty > 0 && (this.dirty -= dt) <= 0) { const w = this._valley(); this.shared = { ...w, at: Date.now() + this.offset }; this.room.say({ t: 'world', ...w }); }
      else if (playing && this.dirty <= 0 && (this.timeT -= dt) <= 0) { this.timeT = KEEP_TIME; this._keepTime(false); }
      if ((this.since += dt) >= EVERY) { // ours: at once when something changed, now and then when nothing has
        const m = gather(g.player, now - this.t0, g.world.riding?.kind, !playing, this.mine), o = this.sent;
        const moved = o.t < 0 || m.flags !== o.flags || m.pose !== o.pose || m.gear !== o.gear || m.sport !== o.sport || m.riding !== o.riding || Math.abs(m.x - o.x) + Math.abs(m.y - o.y) + Math.abs(m.z - o.z) > 0.02 || Math.abs(m.qx - o.qx) + Math.abs(m.qy - o.qy) + Math.abs(m.qz - o.qz) + Math.abs(m.qw - o.qw) > 0.004 || m.vx * m.vx + m.vy * m.vy + m.vz * m.vz > 0.01;
        if ((moved || this.since >= AT_REST) && this.room.send(pack(m, this.bytes))) { this.since = 0; const keep = this.sent; this.sent = this.mine; this.mine = keep; }
      }
    }
    for (const p of this.list) {
      if (!p.track.at(now, p.s)) continue; const s = p.s, w = p.who, v = w.vis, q = s.s; p.seen = true; p.away = !!(s.flags & AWAY); p.quiet = !p.away && p.track.quiet(now); p.riding = RIDING[s.riding];
      w.pos.set(s.x, s.y, s.z); w.vel.set(s.vx, s.vy, s.vz); w.quat.set(s.qx, s.qy, s.qz, s.qw); w.yaw = s.yaw; w.onGround = !!(s.flags & GROUND); w.sport = SPORT[s.sport];
      v.pose = POSE[s.pose]; v.gear = GEAR[s.gear]; v.anchor = s.flags & HIPS ? 'hips' : 'feet'; v.switch = !!(s.flags & SWITCH); v.params.crouch = q[S.crouch]; v.params.lean = q[S.lean]; v.params.spread = q[S.spread];
      v.edge = q[S.edge]; v.load = q[S.load]; v.slip = q[S.slip]; v.airTime = q[S.airTime]; v.predictedAir = q[S.airTime] + (q[S.left] > 12.7 ? 30 : q[S.left]); v.grab = q[S.grab]; v.brake = q[S.brake]; v.tuck = q[S.tuck]; v.boost = q[S.boost]; v.prox = q[S.prox]; v.pivot = q[S.pivot]; v.sole = q[S.sole]; v.squash = q[S.squash] || 1; v.trick = q[S.trick]; v.wob = q[S.wob]; v.kind = TRICK[s.kind];
      if (s.flags & GAIT) { p.gait.idle = q[S.idle]; p.gait.walk = q[S.walk]; p.gait.run = q[S.run]; v.anim = p.gait; v.animSpeed = q[S.animSpeed] || 1; } else v.anim = null;
      v.normal.set(q[S.nx], Math.sqrt(Math.max(0.05, 1 - q[S.nx] * q[S.nx] - q[S.nz] * q[S.nz])), q[S.nz]).normalize();
      if (s.flags & CRASH) v.crash = p.crash ||= { t: 0, speed: q[S.crashSpeed] || 12, kind: 'fall' }; else v.crash = p.crash = null;
    }
    this.riders.update(dt, time, this.list, this.camera, this.terrain, show);
    this.tags.update(dt, this.list, this.camera, this.canvas.clientWidth, this.canvas.clientHeight, g.view.pos, show && playing);
  }

  /** Say where the player is at once, as paused: called when the game leaves play, because a hidden window draws no more frames to say it in. */
  flush() { if (!this.on) return; const m = gather(this.game.player, performance.now() - this.t0, this.game.world.riding?.kind, true, this.mine); if (this.room.send(pack(m, this.bytes))) { this.since = 0; const keep = this.sent; this.sent = this.mine; this.mine = keep; } }

  // --- for the interface
  /** Everyone else in the room, nearest first: { peer, name, colour, far, where, doing }. */
  roster() {
    const me = this.game.player.pos;
    return this.list.map((p) => { const w = p.who, sport = SPORTS.find((q) => q.id === w.sport); return { peer: p, name: p.name, colour: p.colour, old: p.old, far: p.seen ? Math.hypot(w.pos.x - me.x, w.pos.z - me.z) : null, where: p.seen ? nearestPlace(w.pos.x, w.pos.z)?.name || '' : '', doing: p.old ? 'On another version' : !p.seen ? 'Arriving' : p.away ? 'Paused' : sport?.name || '' }; }).sort((a, b) => (a.far ?? 1e9) - (b.far ?? 1e9));
  }
  /** Start beside a rider, doing what they do: in the air behind them if they are flying, otherwise a few steps behind on the ground. */
  goTo(p) {
    if (!p?.seen) return false; const w = p.who, hs = Math.hypot(w.vel.x, w.vel.z), yaw = hs > 2 ? Math.atan2(w.vel.x, w.vel.z) : w.yaw, flying = !w.onGround && FLIERS.has(w.sport) && p.place.agl > 40, back = flying ? 25 : 4;
    this.game.placeAt({ x: w.pos.x - Math.sin(yaw) * back, z: w.pos.z - Math.cos(yaw) * back, yaw, sport: p.riding || w.sport === 'supersonic' && !flying ? 'walk' : w.sport, alt: flying ? w.pos.y + 4 : undefined, speed: flying ? Math.min(90, hs) : 0 }); return true;
  }
  dispose() { this.leave(true); this.riders.dispose(); this.tags.dispose(); }
}
