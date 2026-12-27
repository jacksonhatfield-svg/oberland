// Riding together, checked without a browser: the message format, how a rider seen from afar is moved between messages, and the room server itself.
//   node tools/rooms.mjs                 starts the server in server/ on a spare port (run `npm install` there once) and tests it
//   node tools/rooms.mjs ws://host:port  tests a server that is already running
//   node tools/rooms.mjs --offline       only the parts that need no server
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { fileURLToPath } from 'node:url';
import { BYTES, FIRST, GROUND, CRASH, GAIT, S, TRICK, VERSION, gather, lookFrom, lookText, pack, roomName, snapshot, unpack } from '../game/net/wire.js';
import { Track } from '../game/net/track.js';

let failed = 0, passed = 0;
const check = (name, ok, detail = '') => { if (ok) passed++; else { failed++; console.log(`FAIL  ${name}${detail ? `: ${detail}` : ''}`); } };
const near = (a, b, e) => Math.abs(a - b) <= e;

// --- the format
{
  const p = { pos: { x: 4170.25, y: 1642.5, z: 3900.75 }, vel: { x: 12.3, y: -4.05, z: 31.7 }, quat: { x: 0.1, y: 0.7, z: -0.1, w: 0.7 }, yaw: 7.2, onGround: true, sport: 'board',
    vis: { pose: 'board', gear: 'board', anchor: 'feet', params: { crouch: 0.62, lean: -0.4, spread: 1 }, edge: -0.8, load: 1.2, slip: 0.3, airTime: 0, predictedAir: 0, grab: 0, brake: 0.25, tuck: 0.9, boost: 1, pivot: 0.95, squash: 1, switch: true, normal: { x: 0.2, y: 0.95, z: -0.1 } } };
  const a = gather(p, 123456, 'chair', false, snapshot()), bytes = pack(a), b = snapshot();
  check('a state is 64 bytes, the first 61 as they always were', bytes.byteLength === BYTES && BYTES === 64 && FIRST === 61 && new Uint8Array(bytes)[60] === 3);
  check('it unpacks', unpack(bytes, 0, b));
  check('position survives', near(b.x, p.pos.x, 1e-3) && near(b.y, p.pos.y, 1e-3) && near(b.z, p.pos.z, 1e-3));
  check('velocity survives', near(b.vx, 12.3, 0.03) && near(b.vy, -4.05, 0.03) && near(b.vz, 31.7, 0.03));
  const n = Math.hypot(0.1, 0.7, 0.1, 0.7); check('the turn comes back as a unit quaternion', near(b.qy, 0.7 / n, 1e-3) && near(Math.hypot(b.qx, b.qy, b.qz, b.qw), 1, 1e-6));
  check('yaw is wrapped', near(b.yaw, 7.2 - 2 * Math.PI, 1e-3));
  check('sport, pose, gear and vehicle', b.sport === 2 && b.pose === 2 && b.gear === 2 && b.riding === 3);
  check('flags', (b.flags & GROUND) && !(b.flags & CRASH) && !(b.flags & GAIT) && b.t === 123456);
  check('pose values', near(b.s[S.crouch], 0.62, 0.005) && near(b.s[S.lean], -0.4, 0.013) && near(b.s[S.edge], -0.8, 0.01) && near(b.s[S.load], 1.2, 0.007) && near(b.s[S.tuck], 0.9, 0.004) && near(b.s[S.nx], 0.2, 0.008) && b.s[S.left] === 0);
  const fast = gather({ ...p, vel: { x: 900, y: 0, z: -900 }, vis: { pose: 'tumble', crash: { speed: 44 }, anim: { idle: 0, walk: 0.3, run: 0.7 } } }, 2 ** 32 + 5, null, false, snapshot()), c = snapshot(); unpack(pack(fast), 0, c);
  check('a speed past the sound barrier fits', near(c.vx, 900, 0.03) && near(c.vz, -900, 0.03));
  check('crash, gait and the clock wrapping', (c.flags & CRASH) && (c.flags & GAIT) && near(c.s[S.run], 0.7, 0.004) && c.s[S.crashSpeed] === 44 && c.t === 5);
  const held = snapshot(); unpack(pack(gather(p, 1, null, true, snapshot())), 0, held); check('a paused rider is told as standing still', held.vx === 0 && held.vy === 0 && held.vz === 0 && near(held.x, p.pos.x, 1e-3));
  for (const kind of [-1, 1, 2, -2]) { const o = snapshot(); unpack(pack(gather({ ...p, sport: 'wingsuit', vis: { pose: 'wing', gear: 'wing', trick: 0.8, kind, wob: 0.5 } }, 1, null, false, snapshot())), 0, o); check(`a wingsuit trick survives, kind ${kind}`, TRICK[o.kind] === kind && near(o.s[S.trick], 0.8, 0.004) && near(o.s[S.wob], 0.5, 0.004) && o.riding === 0); }
  { const o = Object.assign(snapshot(), { kind: 3 }); o.s[S.trick] = 1; check('a state from before the tricks is still read, as flying level', unpack(bytes.slice(0, FIRST), 0, o) && near(o.x, p.pos.x, 1e-3) && o.riding === 3 && o.kind === 0 && o.s[S.trick] === 0 && o.s[S.wob] === 0); }
  const room = new Uint8Array(BYTES + 1); room[0] = 7; room.set(new Uint8Array(bytes), 1); check('it unpacks behind the number the room adds', unpack(room.buffer, 1, b) && near(b.x, p.pos.x, 1e-3));
  check('short or foreign bytes are refused', !unpack(new ArrayBuffer(20), 0, b) && !unpack(new Uint8Array(BYTES).fill(9).buffer, 0, b));
  check('room names', roomName('  Eiger Nordwand! ') === 'eiger-nordwand' && roomName('Mürren—42') === 'murren-42' && roomName('x') === '' && roomName('a'.repeat(40)).length === 24 && roomName('--ab--') === 'ab');
  const parts = ['jacket', 'trousers', 'helmet']; check('clothes as text', lookText(parts, { jacket: 'ochre', trousers: 'ink', helmet: 'gold' }) === 'ochre.ink.gold' && lookFrom(parts, 'ochre..gold').helmet === 'gold' && lookFrom(parts, 'ochre..gold').trousers === undefined);
}

// --- a rider between messages
{
  const state = (t, x, vx, more = {}) => Object.assign(snapshot(), { t, x, vx, y: 1000, z: 500, flags: GROUND }, more), out = snapshot();
  const k = new Track(); for (let i = 0; i <= 8; i++) k.add(state(i * 125, i * 2.5, 20), 1000 + i * 125 + (i % 3) * 9); // 20 m/s, eight a second, arriving a little unevenly
  let worst = 0, back = false, last = -1; for (let now = 1300; now < 2000; now += 7) { if (!k.at(now, out)) continue; const want = (now - 1000 - k.delay) / 1000 * 20; worst = Math.max(worst, Math.abs(out.x - want)); if (out.x < last - 1e-6) back = true; last = out.x; }
  check('steady riding is followed to within 25 cm', worst < 0.25, `${worst.toFixed(3)} m`); check('and never runs backwards', !back);
  k.at(2000 + k.delay + 120, out); check('past the last message it carries on along the velocity', near(out.x, 20 + 20 * 0.12, 0.35), out.x.toFixed(2));
  k.at(2000 + k.delay + 5000, out); check('but not for long', out.x < 20 + 20 * 0.3 + 0.01);
  check('and then says it has lost them', k.quiet(2000 + 9000) && !k.quiet(2100));
  const w = new Track(); w.add(state(0, 100, 0), 5000); w.add(state(2000, 100, 0), 7000); w.add(state(2125, 101, 16), 7125); w.at(7000 + w.delay - 200, out);
  check('someone who stood still does not start to move early', near(out.x, 100, 0.02), out.x.toFixed(3));
  const j = new Track(); j.add(state(0, 100, 5), 100); j.add(state(125, 3100, 5), 225); j.at(225 + j.delay - 60, out); const before = out.x; j.at(225 + j.delay + 1, out);
  check('a jump across the valley is a cut', near(before, 100, 2) && near(out.x, 3100, 2), `${before.toFixed(0)} then ${out.x.toFixed(0)}`);
  const s = new Track(); s.add(state(0, 0, 0, { pose: 1, s: Float32Array.from(snapshot().s, (_, i) => (i === S.crouch ? 0.2 : 0)) }), 0); s.add(state(125, 0, 0, { pose: 2, s: Float32Array.from(snapshot().s, (_, i) => (i === S.crouch ? 0.6 : 0)) }), 125); s.at(s.delay + 62.5, out);
  check('pose values blend, names switch', near(out.s[S.crouch], 0.4, 0.02) && out.pose === 1); s.at(s.delay + 126, out); check('to the newer one once it is reached', out.pose === 2);
}

// --- the room server
const WS = globalThis.WebSocket, arg = process.argv[2];
async function rider(base, room) {
  const ws = new WS(`${base}/room/${room}`), got = [], waiting = []; ws.binaryType = 'arraybuffer'; const r = { ws, got, closed: null, id: 0 };
  ws.addEventListener('message', (e) => { const m = typeof e.data === 'string' ? (e.data === 'pong' ? 'pong' : JSON.parse(e.data)) : new Uint8Array(e.data); got.push(m); for (const w of [...waiting]) w(); });
  ws.addEventListener('close', (e) => { r.closed = e.code; for (const w of [...waiting]) w(); });
  /** The next message that `is` accepts, or null after `ms`. */
  r.next = (is, ms = 2500) => new Promise((done) => { const look = () => { const i = got.findIndex(is); if (i >= 0) { end(); done(got.splice(i, 1)[0]); } else if (r.closed != null) { end(); done(null); } }, end = () => { clearTimeout(t); waiting.splice(waiting.indexOf(look), 1); }, t = setTimeout(() => { end(); done(null); }, ms); waiting.push(look); look(); });
  r.say = (m) => ws.send(typeof m === 'string' || m instanceof ArrayBuffer ? m : JSON.stringify(m));
  r.hello = async (name, more = {}) => { r.say({ t: 'hello', v: VERSION, name, look: 'ochre.ink.bone', ...more }); const w = await r.next((m) => m.t === 'welcome'); r.id = w?.id; return w; };
  r.until = (ms = 2500) => new Promise((done) => { if (r.closed != null) return done(r.closed); const t = setTimeout(() => done(null), ms); ws.addEventListener('close', (e) => { clearTimeout(t); done(e.code); }); });
  await new Promise((done, fail) => { ws.addEventListener('open', done); ws.addEventListener('error', () => fail(new Error(`no connection to ${base}`))); });
  return r;
}
async function server(base) {
  const http = base.replace(/^ws/, 'http'), room = `test-${Math.random().toString(36).slice(2, 8)}`, state = pack(gather({ pos: { x: 1, y: 2, z: 3 }, vel: { x: 0, y: 0, z: 0 }, quat: { x: 0, y: 0, z: 0, w: 1 }, yaw: 0, sport: 'ski', vis: {} }, 1, null, false, snapshot()));
  check('the front page answers', (await fetch(`${http}/`)).status === 200); check('a room wants a WebSocket', (await fetch(`${http}/room/${room}`)).status === 426); check('other paths are not found', (await fetch(`${http}/nothing`)).status === 404);
  check('a one-letter room is refused', await new Promise((done) => { const ws = new WS(`${base}/room/x`); ws.addEventListener('open', () => done(false)); ws.addEventListener('error', () => done(true)); }));

  const a = await rider(base, room), wa = await a.hello('Anna', { world: { hour: 9.5, clock: true, weather: 'snow', snow: 1400 } });
  check('the first rider is welcomed alone', wa && wa.id === 1 && wa.riders.length === 0 && wa.most === 16 && Math.abs(wa.now - Date.now()) < 5000, JSON.stringify(wa));
  check('and brings the weather', wa?.world?.hour === 9.5 && wa.world.clock === true && wa.world.weather === 'snow' && wa.world.snow === 1400 && wa.world.by === 1);
  const b = await rider(base, room), wb = await b.hello('  Ben<script>  ', { world: { hour: 20, weather: 'fog' } });
  check('the second sees the first', wb && wb.id === 2 && wb.riders.length === 1 && wb.riders[0].name === 'Anna' && wb.riders[0].look === 'ochre.ink.bone' && wb.riders[0].v === VERSION, JSON.stringify(wb));
  check('and takes the room\'s weather, not their own', wb?.world?.hour === 9.5 && wb.world.weather === 'snow');
  const joined = await a.next((m) => m.t === 'join'); check('the first hears of the second, name cleaned', joined?.id === 2 && joined.name === 'Benscript', JSON.stringify(joined));

  a.say(state); const heard = await b.next((m) => m instanceof Uint8Array);
  check('a state reaches the other with the sender\'s number in front', heard && heard.length === BYTES + 1 && heard[0] === 1 && heard.slice(1).every((v, i) => v === new Uint8Array(state)[i]));
  check('and is not sent back', (await a.next((m) => m instanceof Uint8Array, 300)) === null);
  a.say(new ArrayBuffer(400)); a.say(new ArrayBuffer(1)); check('oversized and empty states go nowhere', (await b.next((m) => m instanceof Uint8Array, 300)) === null);

  b.say({ t: 'world', hour: 18.25, clock: false, weather: 'storm', snow: 99999 }); const wa2 = await a.next((m) => m.t === 'world'), wb2 = await b.next((m) => m.t === 'world');
  check('a change of hour reaches everyone, with what was not valid left alone', wa2?.hour === 18.25 && wa2.clock === false && wa2.weather === 'snow' && wa2.snow === 1400 && wa2.by === 2 && wb2?.hour === 18.25, JSON.stringify(wa2));
  b.say({ t: 'look', name: 'Benedikt the Very Long Named', look: 'spruce.moss.coal' }); const lk = await a.next((m) => m.t === 'look'); check('a change of clothes too', lk?.id === 2 && lk.name === 'Benedikt the Ver' && lk.look === 'spruce.moss.coal', JSON.stringify(lk));
  b.say({ t: 'look', name: 'Ben', look: '<b>' }); const lk2 = await a.next((m) => m.t === 'look'); check('clothes that are not ids are dropped', lk2?.look === '');
  a.say('ping'); check('a heartbeat is answered', (await a.next((m) => m === 'pong')) === 'pong'); a.say('{not json'); a.say(JSON.stringify({ t: 'nothing' }));

  const c = await rider(base, room); c.say(state); check('nobody hears a rider who has not said hello', (await a.next((m) => m instanceof Uint8Array, 300)) === null);
  const wc = await c.hello(''); check('a rider without a name gets one', wc?.name === 'Rider 3' && wc.riders.length === 2 && wc.world.hour === 18.25, JSON.stringify(wc)); await a.next((m) => m.t === 'join'); await b.next((m) => m.t === 'join');
  b.ws.close(); const left = await a.next((m) => m.t === 'leave'); check('leaving is announced', left?.id === 2); await c.next((m) => m.t === 'leave');
  const d = await rider(base, room), wd = await d.hello('Dora'); check('a freed number is used again', wd?.id === 2 && wd.riders.length === 2);

  const crowd = [a, c, d]; while (crowd.length < 16) { const r = await rider(base, room); await r.hello(`R${crowd.length}`); crowd.push(r); }
  const late = await rider(base, room); check('the seventeenth rider is told the room is full', (await late.until()) === 4001);
  check('everyone heard everyone arrive', (await Promise.all(crowd.slice(0, 3).map((r) => r.next((m) => m.t === 'join' && m.name === 'R15')))).every(Boolean));
  for (const r of crowd) r.got.length = 0; for (let i = 0; i < 1200; i++) d.say(state); const shut = await d.until(6000), through = a.got.filter((m) => m instanceof Uint8Array).length;
  check('a rider who floods the room is cut off', shut === 4008, `closed with ${shut}`); check('and little of the flood got through', through > 20 && through < 200, `${through} of 1200`);
  for (const r of crowd) r.ws.close(); await sleep(400);
  const e = await rider(base, room), we = await e.hello('Eve', { world: { hour: 6, weather: 'clear' } }); check('an emptied room starts afresh', we?.id === 1 && we.riders.length === 0 && we.world.hour === 6 && we.world.weather === 'clear', JSON.stringify(we)); e.ws.close();
}

let child = null;
try {
  if (arg === '--offline') { /* nothing more */ }
  else if (arg) await server(arg.replace(/\/$/, ''));
  else {
    const port = 8790 + Math.floor(Math.random() * 200), cwd = fileURLToPath(new URL('../server/', import.meta.url));
    child = spawn('npx', ['wrangler', 'dev', '--port', String(port), '--inspector-port', String(port + 1000)], { cwd, env: { ...process.env, WRANGLER_SEND_METRICS: 'false', CI: '1' }, stdio: 'ignore', detached: true });
    let up = false; for (let i = 0; i < 80 && !up; i++) { await sleep(500); up = await fetch(`http://127.0.0.1:${port}/`).then((r) => r.ok, () => false); }
    if (!up) throw new Error('the room server did not start: run `npm install` in server/ first');
    await server(`ws://127.0.0.1:${port}`);
  }
} catch (err) { failed++; console.log(`FAIL  ${err.message}`); }
if (child) try { process.kill(-child.pid); } catch { /* already gone */ }
console.log(`${passed} passed, ${failed} failed`);
process.exit(failed ? 1 : 0);
