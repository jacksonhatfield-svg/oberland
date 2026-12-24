// Proof that everything which carries people works, on the real terrain in plain Node: node --no-warnings tools/transit.mjs [name filter]
import fs from 'node:fs'; import zlib from 'node:zlib'; import * as THREE from 'three';
import { Terrain } from '../game/terrain.js'; import { Lifts, CROWN } from '../game/lifts.js'; import { Trees } from '../game/trees.js'; import { Transit } from '../game/transit.js'; import { groundworks, WIRE } from '../game/transit/track.js'; import { CAR, CHAIR } from '../game/transit/site.js';
import { sportById, initWorld, afterStep } from '../game/sports/index.js'; import { keepInside, groundAt } from '../game/sports/common.js'; import { ChaseCamera } from '../game/camera.js';

const DATA = new URL('../public/data/', import.meta.url), read = (f) => fs.readFileSync(new URL(f, DATA)), t0 = performance.now(), only = process.argv[2], STEP = 1 / 120;
const meta = JSON.parse(read('meta.json')), n = meta.n, raw = zlib.gunzipSync(read('height.bin.gz')), q = new Uint16Array(n * n), h = new Float32Array(n * n);
for (let r = 0, i = 0; r < n; r++) for (let c = 0; c < n; c++, i++) { const v = ((raw[i] | (raw[n * n + i] << 8)) + (c ? q[i - 1] : 0) + (r ? q[i - n] : 0) - (r && c ? q[i - n - 1] : 0)) & 0xffff; q[i] = v; h[i] = meta.min + v * meta.step; }
const slice = (f) => { const b = zlib.gunzipSync(read(f)); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); }, bb = slice('buildings.bin.gz'), nv = new DataView(bb).getUint32(0, true), tb = slice('trees.bin.gz'), nc = meta.treeChunks ** 2;
const data = { meta, heights: h, features: JSON.parse(read('features.json')), buildings: { count: nv, position: new Float32Array(bb.slice(4, 4 + nv * 12)), info: new Float32Array(bb.slice(4 + nv * 15, 4 + nv * 31)) }, trees: { counts: new Uint32Array(tb.slice(0, nc * 4)), records: new DataView(tb, nc * 4), chunks: meta.treeChunks } };
const natural = h.slice(), before = data.buildings.count, w0 = performance.now(), tracks = groundworks(data), works = performance.now() - w0;
const terrain = Object.assign(Object.create(Terrain.prototype), { n, cell: meta.cell, size: meta.size, h, snowLine: 1560 }), lifts = new Lifts(data, terrain);
const { counts, records } = data.trees, offsets = new Uint32Array(nc); for (let i = 1; i < nc; i++) offsets[i] = offsets[i - 1] + counts[i - 1];
Trees.prototype.clearFor.call({ terrain, counts, records, offsets, _p: new THREE.Vector3(), cleared: 0 }, { inRiver: () => false, falls: [], outlines: [] }, lifts, []);
const log = [], events = { h: {}, on(t, f) { (this.h[t] ||= []).push(f); }, emit(t, d) { log.push({ t, ...d }); for (const f of this.h[t] || []) f(d); if (t === 'want') game.want = d.sport; } };
const world = { terrain, buildings: null, lifts, events, groundNormal: new THREE.Vector3(0, 1, 0), camYaw: 0, camPitch: 0, agl: 0, glide: 0, carve: 0, crowd: [] }; initWorld(world, data);
const player = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), yaw: 0, onGround: true, stun: 0, vis: { gear: null } }, game = { player, want: null }, transit = new Transit(null, world, data, game), { rail } = lifts;
const NOOP = { moveX: 0, moveY: 0, jump: false, boost: false, sink: false, brake: false }, inp = { ...NOOP, pressed: new Set(), released: new Set() };
const press = (...a) => a.forEach((k) => inp.pressed.add(k));
const step = (held) => { Object.assign(inp, NOOP, held); if (!transit.step(player, inp, STEP)) { game.sport.update(player, inp, STEP, world); afterStep(player, world, STEP); } if (game.want) { const id = game.want; game.want = null; set(id); } keepInside(world, player); inp.pressed.clear(); };
const set = (id) => { const s = sportById(id); if (game.sport !== s) { game.sport = s; player.vis = { gear: null }; s.enter(player, world); events.emit('sport', { id }); } };
const goTo = (st, side = 0) => { const p = st.spot.pos; player.pos.copy(p); if (side) { const t = st.line.track, s = t.stops[st.index].s, b = transit._beside(t, s, side, t.spread(s) + 3.3); player.pos.set(b.x, 0, b.z); } player.pos.y = groundAt(world, player.pos.setY(terrain.height(player.pos.x, player.pos.z))); player.vel.set(0, 0, 0); player.onGround = true; player.stun = 0; player.yaw = st.spot.yaw; game.sport.enter(player, world); events.emit('spawn', {}); for (let i = 0; i < 100; i++) step(); };
let failed = 0, passed = 0; const ok = (name, pass, info = '') => { pass ? passed++ : failed++; console.log(`${pass ? '  ok  ' : ' FAIL '} ${name}   ${info}`); };
const roofAt = (x, z, pad = 0, y = 1e9) => { let top = -Infinity; lifts._roof.each(x, z, pad, (o) => { if (!o[8] || o[6] < y + WIRE) top = Math.max(top, o[7] + Math.max(2, Math.min(o[4], o[5]) * 0.55)); }); return top; }, v = new THREE.Vector3(), w = new THREE.Vector3(), near = { id: -1, kind: null, distance: 0 };

const TESTS = {
  ground() {
    let moved = 0, most = 0; for (let i = 0; i < h.length; i++) { const d = Math.abs(h[i] - natural[i]); if (d > 0.05) { moved++; most = Math.max(most, d); } }
    ok('earthworks stay small', most < 25 && moved < 6e4, `${(moved * meta.cell ** 2 / 1e4).toFixed(1)} ha touched, at most ${most.toFixed(1)} m, ${(before - data.buildings.count) / 3} of ${before / 3} building triangles removed, in ${works | 0} ms`);
  },
  track() {
    for (const t of tracks) {
      let grade = 0, bend = 1e9, buried = 0, hang = 0, bs = 0, hs = 0, hit = '', join = 0; const cap = { cog: 0.251, ledge: 0.06, valley: 0.09, funicular: 0.71 }[t.id];
      for (let i = 1; i < t.n; i++) { grade = Math.max(grade, Math.abs(t.y[i] - t.y[i - 1]) / 2); join = Math.max(join, Math.hypot(t.x[i] - t.x[i - 1], t.z[i] - t.z[i - 1])); }
      for (let i = 8; i < t.n - 8; i++) { const a = Math.atan2(t.x[i] - t.x[i - 8], t.z[i] - t.z[i - 8]), b = Math.atan2(t.x[i + 8] - t.x[i], t.z[i + 8] - t.z[i]); bend = Math.min(bend, 16 / Math.max(1e-6, Math.abs(Math.atan2(Math.sin(b - a), Math.cos(b - a))))); }
      for (let s = 0; s <= t.length; s += 1) for (const side of [1, -1]) for (const off of [-1.35, 0, 1.35]) {
        if (t.inTunnel(s, 5)) continue; const p = transit._beside(t, s, side, t.spread(s) + off); t.at(s, side, v); const g = terrain.height(p.x, p.z) - v.y; // against the rail head
        if (g > buried) { buried = g; bs = s; } if (!t.onBridge(s - 4) && !t.onBridge(s + 4) && -g > hang) { hang = -g; hs = s; } if (roofAt(p.x, p.z, 0.25, v.y) > v.y) hit ||= `building at ${s} m`;
        world.collision.nearest(w.set(p.x, v.y + 1.5, p.z), 0.3, near); if (near.id >= 0) hit ||= `${near.kind} at ${s} m`;
      }
      ok(`${t.name}: grade, curves, continuity`, grade <= cap && bend > 40 && join < 2.2, `${(t.length / 1000).toFixed(2)} km, steepest ${(grade * 100).toFixed(1)}%, tightest ${bend | 0} m`);
      ok(`${t.name}: way is clear`, buried < 0.02 && hang < 1.6 && !hit, `ground at most ${buried.toFixed(2)} m over the rail (${bs}), ${hang.toFixed(2)} m under it off the bridges (${hs}); ${hit || 'nothing in the way'}`);
      let roof = 1e9; for (const [a, b] of t.tunnels) for (let s = a + 6; s < b - 6; s++) { t.at(s, 0, v); roof = Math.min(roof, terrain.height(v.x, v.z) - v.y); } if (t.tunnels.length) ok(`${t.name}: tunnels have a hill over them`, roof > 5.95, `${roof.toFixed(1)} m at the thinnest`);
    }
  },
  ropes() {
    for (const l of lifts.lines) { if (l.track) continue; const car = l.kind === 'cable car', G = car ? CAR : CHAIR; let low = 1e9, at = 0, hit = '', ls = 0;
      for (const lane of l.lanes) for (let s = car ? G.dock : 0; s <= lane.length - (car ? G.dock : 0); s += 2) { lane.at(s, v); const y = v.y - G.hang, d = y - terrain.height(v.x, v.z), inner = s > 14 && s < lane.length - 14; if (d < low) { low = d; ls = s; } if (inner) { if (roofAt(v.x, v.z, 1.5) > y) hit ||= `building at ${s | 0} m`; world.collision.nearest(w.set(v.x, y, v.z), 1.4, near); if (near.id >= 0) hit ||= `${near.kind} at ${s | 0} m`; } }
      ok(`${l.name}: cabins and chairs hang clear`, low > -0.35 && !hit, `${low.toFixed(2)} m at the lowest (${ls | 0} of ${l.length | 0} m); ${hit || 'nothing in the way'}`); }
  },
  crowns() {
    let least = 1e9, where = ''; const cells = new Map(), key = (x, z) => (z >> 4) * 1024 + (x >> 4); for (let i = 0, o = 0; o < records.byteLength; i++, o += 6) { const t = records.getUint8(o + 4) / 4; if (!t) continue; const x = records.getUint16(o, true) / 65535 * 8192, z = records.getUint16(o + 2, true) / 65535 * 8192, k = key(x, z); if (!cells.has(k)) cells.set(k, []); cells.get(k).push([x, z, terrain.height(x, z) + t * 1.08, t * CROWN[records.getUint8(o + 5) ? 1 : 0]]); }
    for (const l of lifts.lines) for (const lane of l.lanes) for (let s = 0; s < lane.length; s += 2) { lane.at(s, v); const low = l.track ? v.y : v.y - l.spec.hang; for (let j = -1; j < 2; j++) for (let i = -1; i < 2; i++) for (const [x, z, top, r] of cells.get(key(v.x + i * 16, v.z + j * 16)) || []) if (top > low) { const d = Math.hypot(x - v.x, z - v.z) - r; if (d < least) { least = d; where = l.name; } } }
    ok('no branch reaches into a cabin or a coach', least > 1.4, `closest ${least.toFixed(2)} m from the middle, ${where}; ${lifts.felled} trees felled`);
  },
  traffic() {
    // two hours of timetable: no two vehicles ever touch, on one line or across lines
    const cars = [...lifts.cars.map((c) => ({ c, on: lifts, r: 2.5, up: -CAR.hang + 1.2 })), ...rail.cars.map((c) => ({ c, on: rail, r: c.line.spec.half, up: 1.8 }))], ends = cars.map(() => [v.clone(), v.clone()]); let least = 1e9, who = '', stops = 0, dt = 0.25;
    for (let t = 0; t < 7200; t += dt) {
      for (const l of lifts.lines) l.table?.advance(dt); if ((t * 4) % 2) continue;
      cars.forEach(({ c, on, r, up }, i) => { if (on === rail) rail.place(c.line, c.i, c.j, c); else lifts.place(c.line, c.i, c); for (const e of [0, 1]) ends[i][e].set(0, up, e ? r - 1.3 : 1.3 - r).applyQuaternion(c.quat).add(c.pos); });
      for (let i = 0; i < cars.length; i++) for (let j = i + 1; j < cars.length; j++) { const a = cars[i].c, b = cars[j].c; if (a.pos.distanceToSquared(b.pos) > 900 || (a.line === b.line && a.i === b.i)) continue; const d = gap(ends[i], ends[j]) - 2.6; if (d < least) { least = d; who = `${a.line.name} and ${b.line.name}`; } }
      if (rail.lines[0].table.docked) stops++;
    }
    ok('no two vehicles come closer than 0.4 m in two hours', least > 0.4, `closest ${least.toFixed(2)} m, ${who}`); ok('trains stand at stations', stops > 100);
    for (const l of rail.lines) { let bad = 0; const T = l.table; for (let k = 0; k < T.period; k++) { T.k = k; for (T.u = 0; T.u < 1; T.u += 0.004) for (let i = 0; i < T.trains.length; i++) for (let j = 0; j < i; j++) if (T.dir(i) !== T.dir(j) && Math.abs(T.at(i) - T.at(j)) < l.track.train + 8 && l.track.spread(T.at(i)) < 1.5) bad++; } T.u = 0; ok(`${l.name}: trains meet only where there are two tracks`, !bad); }
  },
  rides() {
    set('ski'); let long = 0, longest = '', wait = 0, waitest = '', wrong = []; const trip = (st, side) => {
      goTo(st, side); const name = `${st.line.name}, ${st.name}${side ? (side > 0 ? ' up' : ' down') : ''}`; if (!transit.prompt) return wrong.push(`${name}: no prompt`); press('action'); let t = 0; for (; !transit.ride && t < 90; t += STEP) step(); if (!transit.ride) return wrong.push(`${name}: never boarded`);
      if (t > wait) { wait = t; waitest = name; } if (side) { const d = st.line.table.dir(transit.ride.i); if (d !== side && st.up && st.down) wrong.push(`${name}: went the wrong way`); }
      const from = player.pos.clone(); let run = 0, jerk = 0, where = 0, last = null, left = false; for (; transit.ride && run < 100; run += STEP) { step(); if (last !== null && transit.ride) { const j = Math.abs(player.vel.length() - last); if (j > jerk) { jerk = j; where = world.riding.progress; } } last = player.vel.length(); if (world.riding && world.riding.progress > 0.05) left = true; if (left && transit.prompt?.text === 'Get off') press('action'); }
      if (transit.ride) return wrong.push(`${name}: never arrived`); if (run > long) { long = run; longest = name; } if (jerk > 1.2) wrong.push(`${name}: jolt of ${jerk.toFixed(1)} m/s at ${(where * 100).toFixed(1)}%`); if (from.distanceTo(player.pos) < 100) wrong.push(`${name}: went nowhere`);
      const p = player.pos, g = groundAt(world, p); if (Math.abs(p.y - g) > 0.3 || !player.onGround) wrong.push(`${name}: left in the air at ${(p.y - g).toFixed(1)} m`); if (roofAt(p.x, p.z) > p.y) wrong.push(`${name}: left inside a building`); for (let i = 0; i < 240; i++) step({ brake: true }); if (player.stun > 0 || world.riding) wrong.push(`${name}: hurt on arrival`); if (terrain.height(player.pos.x, player.pos.z) > player.pos.y + 0.3) wrong.push(`${name}: under ground`);
    };
    let n = 0; for (const st of transit.stations) { if (st.kind === 'chairlift' && st.index) continue; if (st.kind === 'train' && st.up && st.down) { trip(st, 1); trip(st, -1); n += 2; } else { trip(st, 0); n++; } }
    ok(`all ${n} rides from every station in every direction arrive on solid ground`, !wrong.length, wrong.slice(0, 8).join('; ')); ok('no ride lasts longer than 62 s', long < 62, `longest ${long.toFixed(0)} s, ${longest}`); ok('nobody waits longer than 30 s', wait < 30, `longest ${wait.toFixed(0)} s, ${waitest}`);
  },
  leaving() {
    const wrong = [], out = []; for (const l of lifts.lines) {
      if (l.track) continue; set('ski'); goTo(l.stations[0]); press('action'); for (let t = 0; !transit.ride && t < 60; t += STEP) step(); for (let t = 0; transit.ride && world.riding.progress < 0.45 && t < 60; t += STEP) step(); if (!transit.ride) { wrong.push(`${l.name}: no ride`); continue; } press('jump'); step(); const agl = player.pos.y - terrain.height(player.pos.x, player.pos.z);
      if (player.onGround || transit.ride || world.riding) wrong.push(`${l.name}: still aboard`); for (let i = 0; i < 6; i++) step(); if (l.kind === 'cable car' && agl > 60) { set('walk'); for (let i = 0; i < 40; i++) step(); press('jump'); for (let i = 0; i < 30; i++) step(); out.push(`${agl | 0} m ${game.sport.id}`); if (game.sport.id !== 'wingsuit') wrong.push(`${l.name}: the suit stayed shut`); } if (!Number.isFinite(player.pos.y + player.vel.length())) wrong.push(`${l.name}: not finite`);
    } ok('jumping out half way works on every lift, and Space opens the suit', !wrong.length, wrong.join('; ') || out.join(', '));
    { const st = rail.lines[1].stations[1]; set('walk'); goTo(st); press('action'); for (let t = 0; !transit.ride && t < 120; t += STEP) step(); for (let i = 0; i < 1200; i++) step(); const to = world.riding?.to, { seats = [] } = world.riding?.company || {}, apart = seats.every((a, i) => seats.every((b, j) => i === j || Math.hypot(a[0] - b[0], a[2] - b[2]) > 0.6) && Math.hypot(a[0] - transit.ride.seat.x, a[2] - transit.ride.seat.z) > 0.6); log.length = 0;
      press('jump'); step(); const aboard = !!transit.ride; for (let t = 0; transit.ride && t < 120; t += STEP) step(); ok('Space on a moving train gets off at the next stop', aboard && !transit.ride && log.some((e) => e.t === 'alight') && Math.hypot(player.pos.x - (rail.lines[1].stations.find((s) => s.name === to)?.spot.pos.x ?? 0), 0) < 1, to); ok('nobody shares a seat', seats.length > 5 && apart, `${seats.length} others`); }
    set('walk'); goTo(rail.lines[0].stations[0]); press('action'); for (let t = 0; !transit.ride && t < 60; t += STEP) step(); for (let i = 0; i < 1500; i++) step(); events.emit('spawn', {}); ok('a new start ends the ride', !transit.ride && !world.riding && !transit.prompt);
    set('walk'); goTo(lifts.lines.find((l) => l.kind === 'cable car').stations[0]); press('action'); for (let t = 0; !transit.ride && t < 60; t += STEP) step(); for (let i = 0; i < 1500; i++) step(); player.pos.set(3000, terrain.height(3000, 5200), 5200); set('ski'); ok('travelling elsewhere with another sport is not pulled back', !transit.ride && player.pos.x === 3000);
  },
  crowd() {
    let bad = 0; for (const c of world.crowd) { if (Math.abs(terrain.height(c.x, c.z) - c.y) > 0.05 || roofAt(c.x, c.z) > c.y) bad++; for (const t of tracks) { const s = t.nearest(c.x, c.z); if (Math.hypot(t.x[s / 2] - c.x, t.z[s / 2] - c.z) < t.spread(s) + 2) bad++; } } ok('people wait on the platforms, not on the track', world.crowd.length > 20 && !bad, `${world.crowd.length} people`);
  },
  struck() {
    set('walk'); const l = rail.lines[1], T = l.table; T.wait = 0; for (let i = 0; i < 4000 && T.velocity(0) < 8; i++) T.advance(0.05); const c = rail.place(l, 0, 0, rail.cars.find((k) => k.line === l)); l.track.at(c.s + c.way * 14, c.way, v); player.pos.set(v.x, terrain.height(v.x, v.z), v.z); player.vel.set(0, 0, 0); player.onGround = true; player.stun = player.grace = 0; log.length = 0;
    let inside = 0; for (let i = 0; i < 700; i++) { step(); for (const k of rail.cars) { rail.place(k.line, k.i, k.j, k); v.copy(player.pos).sub(k.pos); const s = Math.sin(k.yaw), o = Math.cos(k.yaw); if (Math.abs(v.x * s + v.z * o) < 7 && Math.abs(v.x * o - v.z * s) < 1.2 && v.y < 3) inside++; } } ok('a train knocks a walker aside and never runs through', log.some((e) => e.t === 'crash') && inside < 3, `${inside} steps inside`);
  },
  camera() {
    // inside: whatever way one looks, the eye stays within the vehicle
    const cam = new THREE.PerspectiveCamera(60, 1.7, 0.4, 7e4), chase = new ChaseCamera(cam, terrain), bad = [], look = { lookX: 0, lookY: 0, wheel: 0 };
    for (const st of [lifts.lines.find((l) => l.kind === 'cable car').stations[0], lifts.lines.find((l) => l.kind === 'chairlift').stations[0], rail.lines[0].stations[0], rail.lines[3].stations[0]]) {
      set('walk'); goTo(st); chase.snap(player); press('action'); for (let t = 0; !transit.ride && t < 60; t += STEP) step(); for (let i = 0; i < 1400; i++) { step(); if (i % 2) continue; look.lookX = Math.sin(i * 0.013) * 0.09; look.lookY = Math.cos(i * 0.031) * 0.05; const c = world.riding.camera; chase.update(1 / 60, player, look, { ...game.sport.camera, ...c }, world); v.copy(cam.position).sub(player.pos).applyQuaternion(player.quat.clone().copy(c.quat).invert()).add(c.local); const b = c.box; if (v.x < b[0] - 1e-3 || v.x > b[1] + 1e-3 || v.y < b[2] - 1e-3 || v.y > b[3] + 1e-3 || v.z < b[4] - 1e-3 || v.z > b[5] + 1e-3 || !Number.isFinite(v.x)) { bad.push(`${st.kind} ${v.toArray().map((x) => x.toFixed(2))}`); break; } }
    }
    ok('the camera never leaves the cabin, chair or coach', !bad.length, bad.join('; '));
  },
};
/** Distance between two segments in plan and height, sampled finely enough for vehicles. */
function gap([a, b], [c, d]) { let m = 1e9; for (let i = 0; i <= 8; i++) for (let j = 0; j <= 8; j++) { const x = a.x + (b.x - a.x) * i / 8 - c.x - (d.x - c.x) * j / 8, y = a.y + (b.y - a.y) * i / 8 - c.y - (d.y - c.y) * j / 8, z = a.z + (b.z - a.z) * i / 8 - c.z - (d.z - c.z) * j / 8; m = Math.min(m, Math.hypot(x, Math.abs(y) < 0.3 ? 0 : y, z)); } return m; }

for (const [name, run] of Object.entries(TESTS)) if (!only || name.includes(only)) { const t = performance.now(); console.log(`\n${name}`); try { run(); } catch (e) { ok(name, false, e.stack); } console.log(`  (${((performance.now() - t) / 1000).toFixed(1)} s)`); }
console.log(`\n${passed} passed, ${failed} failed in ${((performance.now() - t0) / 1000).toFixed(0)} s`); process.exit(failed ? 1 : 0);
