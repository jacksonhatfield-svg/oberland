// What riders tell each other, a few times a second: where they are and everything the rider model needs to stand the way they do.
// 64 bytes. Plain numbers in and out, so that Node can check it without a browser. The room server never reads any of it.
//
// The lists below are part of the format: only ever add to their ends, and raise VERSION when a field changes its meaning.
// A new field goes behind the last byte. Whoever does not know it yet reads as far as they do, and a state that stops at FIRST bytes is still read here.
export const VERSION = 1, STATE = 1, FIRST = 61, BYTES = 64;
export const SPORT = ['walk', 'ski', 'board', 'wingsuit', 'superman', 'pogo', 'supersonic'];
export const POSE = [null, 'ski', 'board', 'pogo', 'wing', 'superman', 'hover', 'fall', 'chute', 'stand', 'sit', 'drink', 'tumble', 'heroGather', 'heroKneel', 'heroFly', 'heroHover'];
export const GEAR = [null, 'ski', 'board', 'wing', 'chute', 'pogo', 'cape', 'hero', 'jet'];
export const RIDING = [null, 'train', 'cabin', 'chair', 'seat', 'bus'];
/** Which way a wingsuit flyer is going over, as `vis.kind` has it: not at all, back, forwards, rolling right, rolling left. */
export const TRICK = [0, -1, 1, 2, -2];
export const GROUND = 1, SWITCH = 2, HIPS = 4, CRASH = 8, AWAY = 16, GAIT = 32;
/** The scalars of a pose, in the order they travel: [name, scale, signed]. A value is stored as round(value × scale) in one byte. */
export const SCALARS = [
  ['crouch', 200], ['lean', 80, true], ['spread', 255],
  ['edge', 100, true], ['load', 150], ['slip', 255], ['airTime', 20], ['left', 20], ['grab', 255], ['brake', 255], ['tuck', 255], ['boost', 255], ['prox', 255], ['pivot', 200], ['sole', 255], ['squash', 170],
  ['idle', 255], ['walk', 255], ['run', 255], ['animSpeed', 100], ['nx', 127, true], ['nz', 127, true], ['crashSpeed', 1],
  ['trick', 255], ['wob', 255], // these two travel behind the rest, after the vehicle and the kind of trick
];
export const S = Object.fromEntries(SCALARS.map(([name], i) => [name, i]));
const AT = 37, EARLY = 23, RIDE = AT + EARLY, KIND = RIDE + 1, byteOf = (i) => (i < EARLY ? AT + i : KIND + 1 + i - EARLY), VEL = 20, TURN = 32767 / Math.PI;
const index = (list, v) => Math.max(0, list.indexOf(v ?? null)), i16 = (v) => Math.max(-32767, Math.min(32767, Math.round(v))), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

/** A blank snapshot, the shape `unpack` fills and `gather` reads. `s` holds the scalars. */
export const snapshot = () => ({ t: 0, flags: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, qx: 0, qy: 0, qz: 0, qw: 1, yaw: 0, sport: 0, pose: 0, gear: 0, riding: 0, kind: 0, s: new Float32Array(SCALARS.length) });

/** Read a player `{ pos, vel, quat, yaw, onGround, sport, vis }` into the snapshot `o`. `riding` is the kind of vehicle or seat, `away` a rider in a menu. */
export function gather(p, t, riding, away, o) {
  const v = p.vis || {}, q = v.params || {}, s = o.s, a = v.anim, air = v.airTime || 0;
  o.t = t >>> 0; o.x = p.pos.x; o.y = p.pos.y; o.z = p.pos.z; o.vx = away ? 0 : p.vel.x; o.vy = away ? 0 : p.vel.y; o.vz = away ? 0 : p.vel.z; // a paused rider hangs where they are, whatever speed they keep for later
  o.qx = p.quat.x; o.qy = p.quat.y; o.qz = p.quat.z; o.qw = p.quat.w; o.yaw = p.yaw;
  o.sport = index(SPORT, p.sport); o.pose = index(POSE, v.pose); o.gear = index(GEAR, v.gear); o.riding = index(RIDING, riding); o.kind = index(TRICK, v.kind);
  o.flags = (p.onGround ? GROUND : 0) | (v.switch ? SWITCH : 0) | (v.anchor === 'hips' ? HIPS : 0) | (v.crash || v.pose === 'tumble' ? CRASH : 0) | (away ? AWAY : 0) | (a ? GAIT : 0);
  s[S.crouch] = q.crouch ?? 0.3; s[S.lean] = q.lean ?? 0; s[S.spread] = q.spread ?? 1;
  s[S.edge] = v.edge ?? 0; s[S.load] = v.load ?? 1; s[S.slip] = v.slip ?? 0; s[S.airTime] = air; s[S.left] = (v.predictedAir ?? air + 9) - air; s[S.grab] = v.grab ?? 0; s[S.brake] = v.brake ?? 0; s[S.tuck] = v.tuck ?? 0; s[S.boost] = v.boost ?? 0; s[S.prox] = v.prox ?? 0; s[S.pivot] = v.pivot ?? 0; s[S.sole] = v.sole ?? 0.48; s[S.squash] = v.squash ?? 1;
  s[S.idle] = a ? a.idle ?? 0 : 1; s[S.walk] = a ? a.walk ?? 0 : 0; s[S.run] = a ? a.run ?? 0 : 0; s[S.animSpeed] = v.animSpeed ?? 1;
  s[S.nx] = v.normal ? v.normal.x : 0; s[S.nz] = v.normal ? v.normal.z : 0; s[S.crashSpeed] = v.crash ? v.crash.speed || 0 : 0; s[S.trick] = v.trick ?? 0; s[S.wob] = v.wob ?? 0;
  return o;
}

/** A snapshot as bytes, ready to send. */
export function pack(o, into = new ArrayBuffer(BYTES)) {
  const d = new DataView(into);
  d.setUint8(0, STATE); d.setUint8(1, o.flags); d.setUint32(2, o.t, true); d.setFloat32(6, o.x, true); d.setFloat32(10, o.y, true); d.setFloat32(14, o.z, true);
  d.setInt16(18, i16(o.vx * VEL), true); d.setInt16(20, i16(o.vy * VEL), true); d.setInt16(22, i16(o.vz * VEL), true);
  d.setInt16(24, i16(o.qx * 32767), true); d.setInt16(26, i16(o.qy * 32767), true); d.setInt16(28, i16(o.qz * 32767), true); d.setInt16(30, i16(o.qw * 32767), true); d.setInt16(32, i16(wrap(o.yaw) * TURN), true);
  d.setUint8(34, o.sport); d.setUint8(35, o.pose); d.setUint8(36, o.gear);
  for (let i = 0; i < SCALARS.length; i++) { const [, scale, signed] = SCALARS[i], n = Math.round((Number.isFinite(o.s[i]) ? o.s[i] : 0) * scale); if (signed) d.setInt8(byteOf(i), Math.max(-127, Math.min(127, n))); else d.setUint8(byteOf(i), Math.max(0, Math.min(255, n))); }
  d.setUint8(RIDE, o.riding); d.setUint8(KIND, o.kind);
  return into;
}

/** Bytes back into the snapshot `o`. `from` skips what the room put in front. False if they are not a state this version understands. */
export function unpack(buffer, from, o) {
  const d = new DataView(buffer, from); if (d.byteLength < FIRST || d.getUint8(0) !== STATE) return false;
  o.flags = d.getUint8(1); o.t = d.getUint32(2, true); o.x = d.getFloat32(6, true); o.y = d.getFloat32(10, true); o.z = d.getFloat32(14, true); if (!Number.isFinite(o.x + o.y + o.z)) return false;
  o.vx = d.getInt16(18, true) / VEL; o.vy = d.getInt16(20, true) / VEL; o.vz = d.getInt16(22, true) / VEL;
  o.qx = d.getInt16(24, true) / 32767; o.qy = d.getInt16(26, true) / 32767; o.qz = d.getInt16(28, true) / 32767; o.qw = d.getInt16(30, true) / 32767; o.yaw = d.getInt16(32, true) / TURN;
  const n = Math.hypot(o.qx, o.qy, o.qz, o.qw); if (n < 0.5) { o.qx = o.qy = o.qz = 0; o.qw = 1; } else { o.qx /= n; o.qy /= n; o.qz /= n; o.qw /= n; }
  o.sport = Math.min(SPORT.length - 1, d.getUint8(34)); o.pose = d.getUint8(35) < POSE.length ? d.getUint8(35) : 0; o.gear = d.getUint8(36) < GEAR.length ? d.getUint8(36) : 0;
  for (let i = 0; i < SCALARS.length; i++) { const [, scale, signed] = SCALARS[i], at = byteOf(i); o.s[i] = at >= d.byteLength ? 0 : (signed ? d.getInt8(at) : d.getUint8(at)) / scale; }
  o.riding = d.getUint8(RIDE) < RIDING.length ? d.getUint8(RIDE) : 0; const kind = d.byteLength > KIND ? d.getUint8(KIND) : 0; o.kind = kind < TRICK.length ? kind : 0;
  return true;
}

/** What a rider wears, as the short text the room passes on: the ids of `parts` in order, joined by dots. */
export const lookText = (parts, worn) => parts.map((k) => String(worn[k] ?? '').replace(/[^a-z0-9_-]/g, '')).join('.');
export const lookFrom = (parts, text) => { const ids = String(text || '').split('.'), out = {}; parts.forEach((k, i) => { if (ids[i]) out[k] = ids[i]; }); return out; };
/** A room name as typed, made into one the server takes, or '' if nothing usable is left. */
export const roomName = (text) => { const s = String(text || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 24).replace(/-+$/, ''); return s.length >= 2 ? s : ''; };
