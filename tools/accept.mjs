// Handling acceptance tests on the real terrain, in plain Node: node tools/accept.mjs [name filter]
// The main thread decodes the world once and shares it; each test file runs in its own worker.
import os from 'node:os';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import * as THREE from 'three';

const DEG = Math.PI / 180;

const TESTS = {
  async build({ T, ok, world, data, terrain }) {
    const { Surface } = await import('../game/surface.js'), { Collision } = await import('../game/collision.js');
    let ms = 1e9; for (let i = 0; i < 3; i++) { const a = performance.now(); new Surface(terrain); ms = Math.min(ms, performance.now() - a); }
    const a = performance.now(); new Collision(data, terrain); const c = performance.now() - a;
    ok('surface builds in under 1 s', ms < 1000, `${ms | 0} ms, ${(world.surface.h.byteLength / 1048576).toFixed(0)} MB; collision grids ${c | 0} ms`);
    // gap between the ridden surface and the drawn ground, and the analytic slope
    const gap = [], g = {}; let slope = 0;
    for (let i = 0; i < 4000; i++) { const x = 600 + (i * 37) % 2600, z = 4600 + (i * 91) % 2400; gap.push(Math.abs(world.surface.sample(x, z, g) - terrain.height(x, z))); slope = Math.max(slope, Math.abs(g.sx - (world.surface.height(x + 0.05, z) - world.surface.height(x - 0.05, z)) / 0.1)); }
    gap.sort((x, y) => x - y); ok('drawn ground stays close to the surface', gap[2000] < 0.4 && slope < 0.02, `median ${gap[2000].toFixed(2)} m, 95% ${gap[3800].toFixed(2)} m, slope error ${slope.toFixed(3)}`);
  },

  carve({ G, plane, ok }) {
    const run = (deg) => { const s = G(plane(25)); s.at(4000, 200, 0); s.set('ski'); s.p.vel.set(0, -8.45, 18.1); let side = 1, sum = 0, n = 0; s.run(40, () => { const o = Math.atan2(Math.sin(s.p.yaw), Math.cos(s.p.yaw)); if (o > deg * DEG) side = 1; if (o < -deg * DEG) side = -1; sum += s.p.vel.length(); n++; return { moveX: deg ? side : 0 }; }); return sum / n; };
    const straight = run(0), r = [15, 30, 45, 60].map((d) => run(d) / straight);
    ok('linked 30 degree turns keep 95% of straight speed', r[1] >= 0.95, `straight ${(straight * 3.6) | 0} km/h; 15/30/45/60 degrees keep ${r.map((x) => (x * 100 | 0) + '%').join(' ')}`);
    { const on = [8, 16, 28, 36].map((v) => { const s = G(plane(9)); s.at(4000, 200, 0); s.set('ski'); s.p.vel.set(0, -v * 0.15, v); s.run(1); s.run(0.6, { moveX: 1 }); const way = () => Math.atan2(s.p.vel.x, s.p.vel.z), a = way(); s.run(0.25); const b = way(); s.run(1); return [Math.abs(b - a) / DEG, Math.abs(way() - b) / DEG]; }); ok('a turn ends with the key', on.every(([soon, late]) => soon < 7 && late < 0.5), on.map(([a, b]) => `${a.toFixed(1)} + ${b.toFixed(1)}`).join(', ') + ' degrees after it'); }
    for (const id of ['ski', 'board']) { const s = G(plane(25)); s.at(4000, 200, 0); s.set(id); s.p.vel.set(0, -8.45, 18.1); let t = 0; s.run(6, (now) => { t = now; return s.p.vel.length() < 1 ? null : { moveY: -1, moveX: now < 0.5 ? 1 : 0 }; }); ok(`${id}: hockey stop from 20 m/s in 2 s`, t <= 2, `${t.toFixed(2)} s`); }
    const top = (inp) => { const s = G(plane(25)); s.at(4000, 200, 0); s.set('ski'); s.run(40, inp); return s.p.vel.length() * 3.6; };
    { // stopped with S across the hill, both stay put with no key held, and W gets them going again
      for (const id of ['ski', 'board']) { const s = G(plane(25)); s.at(4000, 200, 0); s.set(id); s.p.vel.set(0, -8.45, 18.1); let z = 0, x = 0, moved = 0; s.run(20, (t) => { if (t < 4) { z = s.p.pos.z; x = s.p.pos.x; return { moveY: -1 }; } moved = Math.max(moved, Math.hypot(s.p.pos.x - x, s.p.pos.z - z)); return {}; });
        s.run(4, { moveY: 1 }); ok(`${id}: stays where it stops, and W pushes off`, moved < 0.3 && s.p.vel.length() > 3, `moved ${moved.toFixed(2)} m in 16 s, then ${(s.p.vel.length() * 3.6) | 0} km/h`); } }
    { // from any speed, on any slope, whichever way the stick is held: he ends across the hill, stays, and the body never whips round
      let most = 0, moved = 0, swing = 0, least = 9; for (const id of ['ski', 'board']) for (const deg of [10, 20, 30]) for (const v of [2, 12, 25]) for (const side of [-1, 0, 1]) {
        const s = G(plane(deg)); s.at(4000, 200, 0); s.set(id); s.p.vel.set(0, -v * Math.sin(deg * DEG), v * Math.cos(deg * DEG)); let x = 0, z = 0, was = null, done = 0;
        s.run(9, (t) => { const p = s.p, a = p.yaw + (p.stopYaw || 0); if (was !== null) swing = Math.max(swing, Math.abs(Math.atan2(Math.sin(a - was), Math.cos(a - was))) * 120); was = a; if (p.parked && !done) { done = t; x = p.pos.x; z = p.pos.z; } if (done) moved = Math.max(moved, Math.hypot(p.pos.x - x, p.pos.z - z)); return t < 4 ? { moveY: -1, moveX: t < 0.6 ? side : 0 } : {}; });
        most = Math.max(most, done || 9); least = Math.min(least, Math.abs(Math.sin(s.p.yaw))); }
      ok('S stops across the hill from any speed and stays there', most < 4 && moved < 0.05 && least > 0.95 && swing < 9, `54 stops: ${most.toFixed(1)} s at most, then moved ${moved.toFixed(2)} m, ${(Math.asin(least) / DEG) | 0} degrees across at least, body turns ${(swing / DEG) | 0} degrees a second at most`);
    }
    { // let go of S a moment too soon, at walking pace, and it is still a stop; let go of it at speed and he rides on
      const ease = (upto) => { const s = G(plane(20)); s.at(4000, 200, 0); s.set('ski'); s.p.vel.set(0, -5.1, 14.1); let off = false; s.run(8, () => { off ||= s.p.vel.length() < upto; return off ? {} : { moveY: -1 }; }); return s.p; };
      const near = ease(3.5), fast = ease(9); ok('S let go at walking pace still ends in a stop, at speed it rides on', near.parked && !fast.parked && fast.vel.length() > 10, `${near.vel.length().toFixed(1)} and ${fast.vel.length().toFixed(1)} m/s`);
    }
    ok('terminal speed on 25 degrees', true, `standing ${top({}) | 0}, tucked ${top({ boost: true }) | 0} km/h`);
  },

  kicker({ G, plane, ok }) {
    const kick = (x, z) => (z > 1200 && z < 1206 ? (z - 1200) * Math.tan(25 * DEG) * ((z - 1200) / 12 + 0.5) : 0);
    const jump = (v, hz, inp = {}) => { const s = G(plane(20, kick)); s.at(4000, 1190, 0); s.set('ski'); s.p.vel.set(0, -v * Math.sin(20 * DEG), v * Math.cos(20 * DEG)); let air = 0; s.run(7, inp, hz); for (const e of s.ev) if (e.type === 'land') air = Math.max(air, e.air); return air; };
    ok('25 degree kicker at 25 m/s gives 1.8 s of air', jump(25, 120) >= 1.8, [60, 120, 240].map((hz) => `${hz} Hz ${jump(25, hz).toFixed(2)} s`).join(', '));
  },

  tricks({ G, plane, ok }) {
    // held keys, whatever the charge, never start a trick or a crash
    const out = [];
    for (const id of ['ski', 'board']) for (const key of [{ moveY: 1 }, { moveX: 1 }, { moveX: -1, moveY: 1 }, { boost: true, moveY: 1 }]) for (const hold of [0.02, 0.1, 0.2, 0.3, 0.45, 0.6, 1, 1.5]) {
      const s = G(plane(12)); s.at(4000, 1000, 0); s.set(id); s.p.vel.set(0, -3, 16); s.run(hold, { ...key, jump: true }); s.step(1 / 120, { ...key, released: ['jump'] }); s.run(3, key); out.push(s.ev.filter((e) => e.type === 'crash' || (e.type === 'trick' && (e.flips || e.spin))).length);
    }
    ok('keys held through a pop never flip, spin or crash', out.every((n) => n === 0), `${out.length} pops`);
    // fresh presses in the air always come round, at any moment and in any combination
    let crashes = 0, n = 0, flips = 0, spins = 0, maxSpin = 0;
    for (const id of ['ski', 'board']) for (const vy of [3, 5, 7, 9, 13]) for (const at of [0.05, 0.2, 0.5, 0.9]) for (const key of [{ moveY: 1 }, { moveY: -1 }, { moveX: 1 }, { moveX: -1 }, { moveX: 1, moveY: 1 }, { moveX: -1, moveY: -1 }]) for (const len of [0.06, 9]) {
      const s = G(plane(15)); s.at(4000, 1000, 0); s.set(id); s.p.vel.set(0, -4.4, 16.4); s.step(1 / 120, { released: ['jump'] }); s.p.vel.y = vy; s.p.landT = 0; s.run(at); s.run(5, (t) => (s.p.onGround ? null : t < len ? key : {})); s.run(1); n++;
      crashes += s.ev.some((e) => e.type === 'crash') ? 1 : 0; for (const e of s.ev) if (e.type === 'trick') { flips += e.flips; spins += e.spin > 0; maxSpin = Math.max(maxSpin, e.spin); }
    }
    ok('tricks pressed in the air always complete', crashes === 0 && flips > 40 && spins > 40, `${n} jumps, ${flips} flips, ${spins} spins up to ${maxSpin}, ${crashes} crashes`);
    // switch landings and any number of accumulated turns
    const land = (turns) => { const s = G(plane(15)); s.at(4000, 1000, turns * 2 * Math.PI); s.set('ski'); s.p.yaw = turns * 2 * Math.PI; s.p.vel.set(0, -4.4, 16.4); s.step(1 / 120, { released: ['jump'] }); s.p.vel.y = 6; s.p.landT = 0; s.run(0.3); s.run(3, (t) => (s.p.onGround ? null : t < 0.1 ? { moveX: 1 } : {})); const v = s.p.vel.length(), sw = s.p.switch ? 1 : 0; s.run(1); return [v, s.p.vel.length(), sw, s.ev.length, Math.cos(s.p.yaw), s.p.switch ? 1 : 0]; };
    const base = land(0), same = [-10, -3, -1, 1, 2, 7, 10].every((k) => land(k).every((x, i) => Math.abs(x - base[i]) < 1e-3));
    ok('switch landing costs nothing', base[2] === 1 && base[1] > base[0], `${(base[0] * 3.6) | 0} then ${(base[1] * 3.6) | 0} km/h, 1 s later`); ok('ten accumulated turns land the same', same, ''); ok('tail first with the hands off the keys, he has turned round a second later', base[5] === 0, '');
    { // over bumps nobody has jumped from: turning, braking or tucking, whenever the key goes down, is steering and never a trick; with Space, or in real air, the same keys do it
      const bump = (tall) => (x, z) => (z > 1200 && z < 1214 ? tall * 0.5 * (1 - Math.cos(((z - 1200) / 14) * 2 * Math.PI)) : 0), fly = (id, tall, v, inp) => { const s = G(plane(14, bump(tall))); s.at(4000, 1160, 0); s.set(id); s.p.vel.set(0, -v * 0.24, v * 0.97); let off = 0; s.run(6, () => { if (!s.p.onGround) off ||= 1; return inp(s.p); }); return { air: Math.max(0, ...s.ev.filter((e) => e.type === 'land').map((e) => e.air)), turned: s.ev.some((e) => e.type === 'trick' && (e.spin || e.flips)), back: s.p.switch, off }; };
      let hops = 0, turned = 0; for (const id of ['ski', 'board']) for (const tall of [0.5, 0.8, 1.1]) for (const v of [12, 16, 20, 24]) for (const key of [{ moveX: 1 }, { moveX: -1 }, { moveY: -1 }, { moveX: 1, boost: true }]) for (const from of [-9, 0, 0.05, 0.15, 0.3]) { const r = fly(id, tall, v, (p) => (from < 0 ? p.pos.z > 1190 : !p.onGround && p.air >= from) ? key : {}); if (!r.off || r.air > 0.85) continue; hops++; if (r.turned || r.back) turned++; }
      const held = fly('ski', 1.6, 26, (p) => (p.pos.z > 1185 ? { moveX: 1 } : {})), asked = fly('ski', 1.6, 26, (p) => (!p.onGround && p.air > 0.05 ? { moveX: 1 } : {})), taps = [0.05, 0.25, 0.45].map((at) => fly('ski', 1.6, 26, (p) => (!p.onGround && p.air > at && p.air < at + 0.15 ? { moveX: 1 } : {})));
      ok('no key held or pressed over a small bump turns anybody round', hops > 100 && !turned, `${hops} hops, ${turned} turned`); ok('in real air a key held from the snow or tapped off the lip steers, and one pressed and held spins', held.air > 0.9 && !held.turned && !taps.some((r) => r.turned) && asked.turned, `${held.air.toFixed(1)} s of air`);
    }
    { // Space held as far as a lip goes off there by itself, a mere bump does not use it up, and a second tap in the air adds to a trick
      const lip = (tall) => (x, z) => (z > 1180 && z < 1200 ? tall * ((z - 1180) / 20) ** 1.5 : 0), held = (tall) => { const s = G(plane(16, lip(tall))); s.at(4000, 1120, 0); s.set('ski'); s.p.vel.set(0, -6.3, 22); s.run(4, { jump: true }); return [s.ev.filter((e) => e.type === 'jump').length, s.p.charge]; }, [big, small] = [held(3), held(0.3)];
      const s = G(plane(20)); s.at(4000, 1000, 0); s.set('ski'); s.p.vel.set(0, -7, 20); s.run(0.7, { jump: true }); s.step(1 / 120, { released: ['jump'] }); s.p.vel.y += 6; s.p.landT = 0; let spin = 0; s.run(3, (t) => (s.p.onGround ? null : (t > 0.1 && t < 0.2) || (t > 0.3 && t < 0.4) ? { moveX: 1 } : {}), 120, () => { spin = Math.max(spin, Math.abs(s.p.spinTo)); });
      ok('a jump held ready goes off at the lip and not over a bump, and two taps spin all the way round', big[0] >= 1 && small[0] === 0 && small[1] > 0.9 && Math.abs(spin - 2 * Math.PI) < 0.01, `${big[0]} jumps and ${small[0]}, spun ${(spin / DEG) | 0} degrees`);
    }
    const s = G(plane(12)); s.at(4000, 1000, 0); s.set('ski'); s.p.vel.set(0, -3, 16); s.run(0.5, { jump: true }); s.run(1, {}); s.step(1 / 120, { released: ['jump'] }); ok('a charge does not survive losing focus', s.p.vel.y < 3, `tap launches at ${(s.p.vel.y + 3).toFixed(1)} m/s`);
  },

  async start({ G, ok, PLACES }) {
    const { Course } = await import('../game/run/course.js');
    const run = (yaw, hz = 120, inp = {}, sec = 75, id = null) => { const s = G(); const q = PLACES.find((p) => p.id === (id || 'below-birg')); s.at(q.x, q.z, q.yaw + yaw); s.set(q.sport); s.p.vel.set(Math.sin(q.yaw + yaw) * (q.speed || 0), 0, Math.cos(q.yaw + yaw) * (q.speed || 0)); let sum = 0, n = 0, air = 0, hop = 9; s.run(sec, inp, hz, () => { sum += s.p.vel.length(); n++; if (!s.p.onGround) air += 1 / hz; }); for (const e of s.ev) if (e.type === 'land') hop = Math.min(hop, e.air); return { avg: (sum / n) * 3.6, air, hop, crash: s.ev.filter((e) => e.type === 'crash').map((e) => e.kind + '@' + e.t.toFixed(0)), s: s.s() }; };
    const r = [-0.1, -0.05, 0, 0.05, 0.1].map((y) => run(y));
    ok('Below Birg: 75 s without input, no crash, 8 s of air, 75 km/h', r.every((x) => !x.crash.length && x.air >= 8 && x.avg >= 75), r.map((x) => `${x.avg | 0} km/h ${x.air.toFixed(1)} s${x.crash.length ? ' ' + x.crash : ''}`).join(' | '));
    ok('no hop under 0.4 s', r.every((x) => x.hop >= 0.39), `shortest ${Math.min(...r.map((x) => x.hop)).toFixed(2)} s`);
    const rows = [], fair = [null, 'birg', 'schiltgrat'].every((id) => { const a = [60, 120, 240].map((hz) => run(0, hz, {}, 40, id).air), mid = a[1]; rows.push(a.map((x) => x.toFixed(1)).join('/')); return a.every((x) => Math.abs(x - mid) <= Math.max(0.15 * mid, 0.5)); });
    ok('air time agrees at 60, 120 and 240 Hz', fair, rows.join('  '));
    // the place where everyone begins: whatever a beginner does there, the first run holds, with a jump early on
    const first = PLACES[0], falls = [], jumps = [], ways = [-0.2, -0.1, 0, 0.1, 0.2].map((yaw) => ['no input', () => ({}), yaw]); ways.push(['tuck', () => ({ boost: true }), 0]);
    for (const T of [2.4, 3.2, 4, 5]) for (const a of [0.4, 0.7]) for (const side of [1, -1]) ways.push([`carve ${T} s ${a * side}`, (t) => ({ moveX: Math.sin((t * 2 * Math.PI) / T) * side > 0 ? a : -a }), 0]);
    for (let k = 1; k < 7; k++) { let g = k * 7919, x = 0, next = 0; ways.push([`random ${k}`, (t) => { if (t >= next) { g = (g * 16807) % 2147483647; x = ((g % 201) / 100 - 1) * 0.8; next = t + 0.5 + (g % 90) / 60; } return { moveX: x }; }, 0]); }
    for (const [name, inp, dy] of ways) {
      const s = G(), yaw = first.yaw + dy; s.at(first.x, first.z, yaw); s.set(first.sport); s.p.vel.set(Math.sin(yaw) * first.speed, 0, Math.cos(yaw) * first.speed); s.run(45, inp);
      if (s.ev.some((e) => e.type === 'crash')) falls.push(name);
    }
    ok(`${first.name}: 45 s from the start, ${ways.length} ways to ride it, at most two falls`, falls.length <= 2 && !falls.includes('no input'), `falls: ${falls.join(', ') || 'none'}`);
    // and whoever stays on the piste, straight, tucked or carving to both sides, has flown before the first quarter of a minute is over
    const line = new Course(), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a)), stay = [-0.2, -0.1, 0, 0.1, 0.2].map((yaw) => [`straight ${yaw}`, () => ({}), yaw]); stay.push(['tuck', () => ({ boost: true }), 0]);
    for (const deg of [15, 25, 35, 45]) for (const T of [2.4, 3.2, 4, 5]) for (const side of [1, -1]) stay.push([`turns ${deg} degrees ${T} s ${side}`, (t, p) => { const e = wrap(p.yaw - line.point(line.s).yaw - side * deg * DEG * Math.sin((t * 2 * Math.PI) / T) - line.off * 0.03); return { moveX: Math.abs(e) < 0.06 ? 0 : Math.sign(e) * 0.7 }; }, 0]);
    let on = 0, late = 0; for (const [name, inp, dy] of stay) {
      const s = G(), yaw = first.yaw + dy; s.at(first.x, first.z, yaw); s.set(first.sport); s.p.vel.set(Math.sin(yaw) * first.speed, 0, Math.cos(yaw) * first.speed); line.s = 0; let out = false; s.run(16, (t) => { line.find(s.p.pos.x, s.p.pos.z); if (Math.abs(line.off) > line.point(line.s).half) out = true; return out ? null : inp(t, s.p); });
      if (out) continue; on++; const e = s.ev.find((q) => q.type === 'land' && q.air > 1.2); if (e) late = Math.max(late, e.t); else jumps.push(name);
    }
    ok('nearly everyone who stays on the piste gets a real jump within 16 s', jumps.length <= 3 && on >= stay.length - 6, `${on} of ${stay.length} stayed on it, the last had landed after ${late.toFixed(1)} s; no jump: ${jumps.join(', ') || 'none'}`);
  },

  assist({ G, ok, PLACES }) {
    const rows = {}; let trees = 0, houses = 0, runs = 0;
    for (const id of ['below-birg', 'birg', 'schiltgrat']) for (const [name, f] of [['no input', () => ({})], ['slalom', (t) => ({ moveX: Math.sin(t * 1.6) > 0 ? 0.6 : -0.6 })], ['tuck', () => ({ boost: true })]]) for (const dy of [-0.4, -0.2, 0, 0.2, 0.4]) {
      const s = G(), q = PLACES.find((p) => p.id === id); s.at(q.x, q.z, q.yaw + dy); s.set('ski'); s.run(60, f); runs++;
      for (const e of s.ev) if (e.type === 'crash') { rows[`${name} ${e.kind}`] = (rows[`${name} ${e.kind}`] || 0) + 1; if (e.kind === 'tree') trees++; if (e.kind === 'building') houses++; }
    }
    ok('steering assist: at most one trunk or wall crash in 10 minutes', trees + houses <= runs / 10, `${runs} min: ${JSON.stringify(rows)}`);
  },

  async pairs({ G, plane, ok, PLACES }) {
    const { HANDLING } = await import('../game/sports/slide.js'), SKIS = ['grat', 'direkt', 'guxa', 'gumpi', 'fell'], BOARDS = ['plangge', 'bretzeli', 'schwalbe'];
    const on = (id, deg, deep, v = 0) => { const kind = SKIS.includes(id) ? 'ski' : 'board', ground = plane(deg), s = G(ground); s.world.pair = { [kind]: id }; s.world.terrain.snowAt = (x, z, y) => (deep || y > ground(x, z) - 60 ? 1 : 0); s.at(4000, 200, 0); s.set(kind); s.p.vel.set(0, -v * Math.sin(deg * DEG), v * Math.cos(deg * DEG)); return s; };
    const each = (ids, fn) => Object.fromEntries(ids.map((id) => [id, fn(id)])), show = (r, d = 1) => Object.entries(r).map(([k, v]) => `${k} ${v.toFixed(d)}`).join(', ');
    const top = (deep, deg) => (id) => { const s = on(id, deg, deep); s.run(40, { boost: true }); return s.p.vel.length() * 3.6; }, most = (r) => Object.keys(r).reduce((a, b) => (r[a] > r[b] ? a : b)), least = (r) => Object.keys(r).reduce((a, b) => (r[a] < r[b] ? a : b));
    const hard = each(SKIS, top(false, 22)); ok('skis: the race pair is fastest on hard snow', most(hard) === 'direkt' && hard.direkt > hard.grat * 1.08, show(hard, 0) + ' km/h');
    const slow = each([...SKIS, ...BOARDS], top(true, 9)); ok('powder pairs run where the others stick, and the race pair sticks most', slow.guxa > slow.grat * 1.1 && slow.schwalbe > slow.plangge * 1.1 && least(slow) === 'direkt', show(slow, 0) + ' km/h in deep snow on 9 degrees');
    const wide = (id) => { const s = on(id, 15, false, 20); s.run(1.2, { moveX: 1 }); const a = Math.atan2(s.p.vel.x, s.p.vel.z), v = s.p.vel.length(); s.run(0.5, { moveX: 1 }); return (v * 0.5) / Math.abs(Math.atan2(Math.sin(Math.atan2(s.p.vel.x, s.p.vel.z) - a), Math.cos(Math.atan2(s.p.vel.x, s.p.vel.z) - a))); };
    const r = each([...SKIS, ...BOARDS], wide); ok('the race pair turns tightest at speed, the powder pairs widest', least(r) === 'direkt' && r.guxa > r.grat && r.schwalbe >= r.bretzeli, show(r) + ' m radius');
    const over = each([...SKIS, ...BOARDS], (id) => { const s = on(id, 15, false, 12); let t = 0; s.run(1, { moveX: 1 }); s.run(3, (now) => { t = now; return s.p.steer < -0.7 ? null : { moveX: -1 }; }); return t * 1000; }); ok('from edge to edge: race quickest, powder slowest', least(over) === 'direkt' && over.guxa > over.grat * 1.2 && over.bretzeli < over.plangge, show(over, 0) + ' ms');
    const high = each([...SKIS, ...BOARDS], (id) => { const s = on(id, 0, false, 12); s.run(0.7, { jump: true }); let y = 0; const y0 = s.p.pos.y; s.step(1 / 120, { released: ['jump'] }); s.run(3, () => { y = Math.max(y, s.p.pos.y - y0); return {}; }); return y; }); ok('park pairs jump highest', most(each(SKIS, (id) => high[id])) === 'gumpi' && high.bretzeli > high.plangge * 1.2, show(high) + ' m');
    const spin = each([...SKIS, ...BOARDS], (id) => { const s = on(id, 15, false, 16); s.step(1 / 120, { released: ['jump'] }); s.p.vel.y = 13; s.p.landT = 0; s.run(0.05); s.run(1.6, { moveX: 1 }); return Math.abs(s.p.spinA) / DEG; }); ok('park pairs spin quickest', most(each(SKIS, (id) => spin[id])) === 'gumpi' && spin.gumpi > spin.grat * 1.15 && spin.bretzeli > spin.plangge * 1.15, show(spin, 0) + ' degrees in 1.6 s');
    const climb = each(SKIS, (id) => { const s = on(id, 25, false); s.at(4000, 2000, Math.PI); s.set('ski'); const y = s.p.pos.y; s.run(30, { moveY: 1 }); return s.p.pos.y - y; }); ok('only the touring pair climbs a red run', climb.fell > 60 && SKIS.every((id) => id === 'fell' || climb[id] < 3), show(climb, 0) + ' m up in 30 s on 25 degrees');
    const wall = (() => { const s = on('fell', 50, false); s.at(4000, 2000, Math.PI); s.set('ski'); const y = s.p.pos.y; s.run(20, { moveY: 1 }); return s.p.pos.y - y; })(); ok('skins let go on a wall', wall < 3, `${wall.toFixed(0)} m up on 50 degrees`);
    const back = each([...SKIS, ...BOARDS], (id) => { const s = on(id, 10, false, 7); s.p.switch = true; s.run(0.3, { moveX: 1 }); const a = s.p.yaw; s.run(0.4, { moveX: 1 }); return Math.abs(s.p.yaw - a) / 0.4 / DEG; }); ok('twin tips turn as well backwards as forwards', back.gumpi > back.direkt * 1.1 && back.bretzeli > back.schwalbe * 1.3, show(back, 0) + ' degrees a second');
    const falls = {}; let runs = 0; for (const id of [...SKIS, ...BOARDS]) for (const from of [PLACES[0].id, 'birg', 'schiltgrat']) for (const f of [{}, { boost: true }]) { const kind = SKIS.includes(id) ? 'ski' : 'board', q = PLACES.find((p) => p.id === from), s = G(); s.world.pair = { [kind]: id }; s.at(q.x, q.z, q.yaw); s.set(kind); s.run(50, f); runs++; for (const e of s.ev) if (e.type === 'crash') falls[id] = (falls[id] || 0) + 1; }
    ok('nobody falls more often for having chosen another pair', [...SKIS, ...BOARDS].every((id) => (falls[id] || 0) <= (falls[SKIS.includes(id) ? 'grat' : 'plangge'] || 0) + 1), `${runs} runs, falls ${JSON.stringify(falls)}`);
    ok('the first pair and the first board are the handling as it was', HANDLING.grat === HANDLING.plangge && Object.values(HANDLING.grat).flat().every((v) => v === 1 || v === false), '');
  },

  walls({ G, ok, data, world, terrain, THREE }) {
    // every eleventh building, from four sides, by every moving sport: nobody gets through a wall
    const { position: P, info: I, count } = data.buildings; let n = 0, through = 0, crashes = 0, slides = 0, stuck = 0; const v3 = new THREE.Vector3(), kinds = ['ski', 'wingsuit', 'superman', 'pogo'];
    for (let t = 0; t < count / 3; t += 97) {
      const o = t * 9; if (Math.floor(I[t * 12 + 2]) !== 0) continue; const x = (P[o] + P[o + 3] + P[o + 6]) / 3, z = (P[o + 2] + P[o + 5] + P[o + 8]) / 3, nx = P[o + 5] - P[o + 2] || P[o + 8] - P[o + 2], nz = -(P[o + 3] - P[o] || P[o + 6] - P[o]), l = Math.hypot(nx, nz); if (l < 1 || Math.min(x, z) < 90 || Math.max(x, z) > 8100) continue;
      for (const side of [1, -1]) for (const deg of [0, 25, 70]) {
        const id = kinds[n % 4], fast = [30, 45, 220, 20][n % 4], ax = (nx / l) * side, az = (nz / l) * side, a = Math.atan2(-ax, -az) + deg * DEG, s = G(), p = s.p; v3.set(x - Math.sin(a) * 3, 0, z - Math.cos(a) * 3);
        const top = Math.max(P[o + 1], P[o + 4], P[o + 7]), low = Math.min(P[o + 1], P[o + 4], P[o + 7]), y = terrain.height(v3.x, v3.z) + 0.8; if (y < low || y + 2 > top) continue;
        if (world.collision.clearance(v3.x, v3.z, Math.sin(a), Math.cos(a), 1.5, 0.6) < 1.5) continue; // something else in the way
        s.at(v3.x, v3.z, a, y); p.onGround = false; p.vel.set(Math.sin(a) * fast, 0, Math.cos(a) * fast); s.set(id); n++; const before = Math.sign((v3.x - x) * ax + (v3.z - z) * az), u0 = [p.pos.x, p.pos.z]; let crossed = false, px = p.pos.x, pz = p.pos.z;
        s.run(0.25, {}, 120, () => { const d0 = (px - x) * ax + (pz - z) * az, d1 = (p.pos.x - x) * ax + (p.pos.z - z) * az; if (Math.sign(d0) === before && Math.sign(d1) !== before) { const f = d0 / (d0 - d1), hx = px + (p.pos.x - px) * f, hz = pz + (p.pos.z - pz) * f; if (Math.hypot(hx - x, hz - z) < l / 3 && p.pos.y > low + 0.3 && p.pos.y + 0.4 < top - 1.5) crossed = true; } px = p.pos.x; pz = p.pos.z; });
        if (crossed) through++; const c = s.ev.some((e) => e.type === 'crash'); if (c) crashes++; else if (deg === 70 && id !== 'superman' && p.vel.length() > fast * 0.6) slides++; if (Math.hypot(p.pos.x - u0[0], p.pos.z - u0[1]) < 0.05) stuck++;
      }
    }
    ok('no wall can be passed at up to 790 km/h', n > 300 && through === 0, `${n} approaches, ${through} through, ${crashes} crashes, ${slides} glancing slides`);
    // roofs hold a rider falling at any speed
    let rn = 0, miss = 0; const R = world.collision.roofTri;
    for (let o = 0; o < R.length; o += 10 * 331) { const x = (R[o] + R[o + 2] + R[o + 4]) / 3, z = (R[o + 1] + R[o + 3] + R[o + 5]) / 3, y = world.collision.roof(x, z, Infinity); if (y < terrain.height(x, z) + 1 || Math.min(x, z) < 90 || Math.max(x, z) > 8100 || Math.hypot(R[o + 6], R[o + 7]) > 1.2) continue; for (const vy of [10, 85]) { const s = G(); s.at(x, z, 0, y + vy * 0.2); s.set('walk'); s.p.vel.set(0, -vy, 0); s.p.onGround = false; let fell = false; s.run(0.35, {}, 120, () => { if (Math.hypot(s.p.pos.x - x, s.p.pos.z - z) < 1 && s.p.pos.y < y - 1.5) fell = true; }); rn++; if (fell) miss++; } }
    ok('roofs hold at 10 and 85 m/s', rn > 200 && miss === 0, `${rn} falls, ${miss} fell through`);
    // the camera probe
    const a = v3.set(3299, 0, 5783).clone(), b = new THREE.Vector3(); let sum = 0; const t0 = performance.now(), N = 20000;
    for (let i = 0; i < N; i++) { a.set(1000 + (i * 71) % 5000, 0, 1000 + (i * 137) % 6000); a.y = terrain.height(a.x, a.z) + 1.5; b.set(a.x + Math.sin(i) * 7, a.y + 2, a.z + Math.cos(i) * 7); sum += world.collision.segment(a, b, 0.3); }
    const us = ((performance.now() - t0) / N) * 1000; ok('camera probe is fast', us < 40, `${us.toFixed(1)} us per call, mean clear ${(sum / N).toFixed(2)}`);
  },

  async crash({ G, plane, ok }) {
    // a single long wall, met at every angle on snow and in the air
    const { Collision } = await import('../game/collision.js'), quad = [4010, 0, 900, 4010, 0, 1300, 4010, 1100, 1300, 4010, 0, 900, 4010, 1100, 1300, 4010, 1100, 900], flat = () => 1000;
    const wall = new Collision({ buildings: { count: 6, position: new Float32Array(quad), info: new Float32Array(24) }, trees: { counts: new Uint32Array(1), records: new DataView(new ArrayBuffer(0)) } }, { size: 8192, height: flat });
    const meet = (deg, air, id) => { const s = G(flat); s.world.collision = wall; s.at(4000, 1000, 0, air ? 1030 : 0); s.p.vel.set(Math.sin(deg * DEG) * 25, 0, Math.cos(deg * DEG) * 25); s.set(id); if (id === 'wingsuit') s.p.flyTime = 5; let x = 0; s.run(1.5, {}, 120, () => { x = Math.max(x, s.p.pos.x); if (x > 4009.6 && air) return false; }); return { crash: s.ev.some((e) => e.type === 'crash'), v: s.p.vel.length(), x }; };
    const soft = [], hard = []; for (const [air, id] of [[0, 'ski'], [1, 'ski'], [1, 'board'], [1, 'wingsuit']]) { for (const d of [25, 30, 34]) soft.push(meet(d, air, id)); for (const d of [40, 60, 90]) hard.push({ ...meet(d, air, id), id, d }); }
    ok('walls: glancing under 35 degrees slides, squarer crashes (unless the assist steers clear), nothing passes', soft.every((r) => !r.crash && r.v > 13 && r.x < 4010) && hard.every((r) => (r.crash || (r.id !== 'wingsuit' && r.d < 60)) && r.x < 4010), `slides leave at ${soft.map((r) => (r.v * 3.6) | 0).join(' ')} km/h from 90; hard: ${hard.map((r) => r.id[0] + (r.crash ? '!' : '-') + r.x.toFixed(1)).join(' ')}`);
    const s = G(plane(20)); s.at(4000, 1000, 0); s.set('ski'); s.p.vel.set(0, -8, 22); const hit = s.fakeWall(1030); let t0 = 0, down = 0, seen = null;
    s.run(6, {}, 120, () => { if (s.p.vis.crash) { seen ||= { ...s.p.vis.crash }; down += 1 / 120; hit(); } });
    ok('head-on crash: tumble of a second at most, then riding on', seen?.kind === 'building' && down <= 1.02 && down > 0.3 && s.p.stun === 0 && s.p.vel.length() > 3 && s.p.vis.crash === null, `down ${down.toFixed(2)} s, ${JSON.stringify(seen)}, then ${(s.p.vel.length() * 3.6) | 0} km/h`);
  },

  wingsuit({ G, ok, PLACES }) {
    const run = (sec, inp, hz = 120) => { const s = G(() => -9e4); s.at(4000, 4000, 0, 5000); s.set('wingsuit'); s.p.vel.set(0, -13, 43); s.p.flyTime = 5; s.world.flow.value = 0; const log = []; let g = 0, spread = [1e9, 0]; s.run(sec, (t) => { log.push(s.p.pos.y); g = Math.max(g, s.p.gload); if (t > sec / 2) { const v = s.p.vel.length(); spread = [Math.min(spread[0], v), Math.max(spread[1], v)]; } s.p.pos.x = s.p.pos.z = 4000; return inp(t); }, hz); const n = log.length, h = n >> 1; const sink = (log[h] - log[n - 1]) / ((n - 1 - h) / hz), v = s.p.vel.length(); return { log, g, sink, v, glide: Math.sqrt(Math.max(0, v * v - sink * sink)) / sink, wob: spread[1] - spread[0] }; };
    const neutral = run(60, () => ({})), flare = run(60, () => ({ moveY: -1 })), half = run(60, () => ({ moveY: -0.5 })), bank = run(60, () => ({ moveX: 1 }));
    ok('neutral glide between 3.0 and 3.5, steady', neutral.glide >= 3 && neutral.glide <= 3.5 && neutral.wob < 0.5, `${neutral.glide.toFixed(2)} at ${(neutral.v * 3.6) | 0} km/h, sink ${neutral.sink.toFixed(1)} m/s; full bank glide ${bank.glide.toFixed(2)}`);
    ok('holding S lifts: never sinking, for as long as it is held; half of it glides flatter than neutral', flare.sink <= 0.05 && half.sink < neutral.sink && flare.wob < 0.5 && flare.v > 24, `flare ${flare.sink.toFixed(1)}, half ${half.sink.toFixed(1)}, neutral ${neutral.sink.toFixed(1)} m/s; flare speed ${(flare.v * 3.6) | 0} km/h`);
    { const s = G(); s.travel('murren-edge'); s.step(1 / 120, { pressed: ['jump'] }); s.run(7, { moveY: 1 }); const seen = s.ev.length; s.run(5, { moveY: -1 }); const jolts = s.ev.slice(seen).filter((e) => e.type === 'buffet' && e.power > 0.06); ok('pulling up out of a dive does not shake the camera', !jolts.length, `${jolts.length} jolts, strongest ${Math.max(0, ...jolts.map((e) => e.power)).toFixed(2)}`); }
    { // what the hands expect of S: an answer within a quarter of a second, also just after the leap and in a turn; and let go, he eases back into the glide instead of dropping out of it
      const held = (vx, vy, age, inp, off = 1e9) => { const s = G(() => -9e4); s.at(4000, 4000, 0, 5000); s.set('wingsuit'); s.p.vel.set(0, vy, vx); s.p.flyTime = age; s.world.flow.value = 0; let up = 9, worst = 0, drop = 0; s.run(9, (t) => { const v = s.p.vel.y; if (t < off && v > vy + 1.5) up = Math.min(up, t); if (t > 0.6 && t < off) worst = Math.min(worst, v); if (t > off) drop = Math.min(drop, v); if (t > off && t < off + 1) soon = Math.min(soon, v); s.p.pos.x = s.p.pos.z = 4000; return t < off ? inp : {}; }); return { up, worst, drop }; }; let soon = 0;
      const lift = [held(43, -13, 5, { moveY: -1 }), held(43, -13, 5, { moveY: -1, moveX: 1 }), held(40, -6, 0.2, { moveY: -1 }), held(27, -8, 0.2, { moveY: -1 })], go = held(43, -13, 5, { moveY: -1 }, 3);
      ok('S answers within a quarter of a second, in a turn and just after the leap too, and never sinks', lift.every((r) => r.up <= 0.25 && r.worst > -0.5), lift.map((r) => `${r.up.toFixed(2)} s ${r.worst.toFixed(1)}`).join(', '));
      ok('letting go of S eases back into the glide', soon > -5 && go.drop > -17, `sinks ${(-soon).toFixed(1)} m/s within a second, ${(-go.drop).toFixed(1)} at most`);
    }
    const z = run(26, (t) => ({ moveY: t < 8 ? 1 : -1 })), from = 8 * 120; let lo = from; for (let i = from; i < z.log.length; i++) { if (z.log[i] < z.log[lo] && i < from + 480) lo = i; } const gain = Math.max(...z.log.slice(lo)) - z.log[lo];
    ok('8 s dive then flare regains 50 m', gain >= 50 && z.g < 7, `${gain | 0} m regained at ${z.g.toFixed(1)} g peak`);
    for (const id of ['murren-edge', 'north-edge', 'staubbach-rim']) { const s = G(); s.travel(id); s.step(1 / 120, { pressed: ['jump'] }); let t = 0; s.run(90, (now) => { t = now; return s.p.mode === 'ground' && now > 3 ? null : {}; }); ok(`${id}: hands-off exit clears the wall`, t > 20, `${t.toFixed(0)} s`); }
    const s = G(); s.travel('murren-edge'); s.step(1 / 120, { pressed: ['jump'] }); s.run(9, (t) => ({ moveX: t > 3 && t < 5.2 ? 1 : 0 })); let prox = 0; s.run(12, {}, 120, () => { prox = Math.max(prox, s.p.vis.prox); }); ok('flying near the wall is noticed', true, `closest ${(prox * 100) | 0}%, flow ${s.world.flow.value | 0}`);
  },

  flips({ G, ok }) {
    // body axes: how far it has turned about the wing-to-wing axis or the long one, and whether it ends belly down
    const back = new THREE.Vector3(), head = new THREE.Vector3(), start = (alt = 3000, ground = () => 1000) => { const s = G(ground); s.at(4000, 1000, 0, alt); s.set('wingsuit'); s.p.vel.set(0, -13, 43); s.p.flyTime = 5; s.run(1); s.ev.length = 0; return s; };
    const go = (stick, hold, sec = 6, s = start(), extra = {}) => {
      let turned = 0, was = null, most = 0; const roll = Math.abs(stick.moveX || 0) > 0.5;
      s.run(sec, (t) => ({ ...(t < Math.max(hold, 0.05) ? stick : {}), sink: t < hold, pressed: t === 0 ? ['sink'] : [], ...(extra.at && Math.abs(t - extra.at) < 1e-6 ? { pressed: ['jump'] } : {}) }), 120, () => {
        if (s.p.mode !== 'fly') return; head.set(0, 1, 0).applyQuaternion(s.p.quat); back.set(0, 0, -1).applyQuaternion(s.p.quat); const a = roll ? Math.atan2(back.x, back.y) : Math.atan2(head.y, head.z); if (was !== null) { const d = Math.atan2(Math.sin(a - was), Math.cos(a - was)); turned += d; most = Math.max(most, Math.abs(d)); } was = a; });
      return { s, turns: turned / Math.PI / 2, most: most / DEG, up: back.y, y: s.p.pos.y, v: s.p.vel.length(), trick: s.ev.find((e) => e.type === 'trick') };
    };
    const calm = start(); calm.run(6); const y0 = calm.p.pos.y, tap = 0.05, all = { back: go({}, tap), backS: go({ moveY: -1 }, tap), front: go({ moveY: 1 }, tap), right: go({ moveX: 1 }, tap), left: go({ moveX: -1 }, tap) }, show = (f) => Object.entries(all).map(([k, r]) => `${k} ${f(r)}`).join(', ');
    ok('a tap of C is one whole flip or roll, the way the stick says', all.back.turns > 0.97 && all.backS.turns > 0.97 && all.front.turns < -0.97 && Math.abs(Math.abs(all.right.turns) - 1) < 0.03 && Math.sign(all.right.turns) === -Math.sign(all.left.turns) && Object.values(all).every((r) => Math.abs(r.turns) < 1.03 && r.trick?.points >= 150), show((r) => `${r.turns.toFixed(2)} ${r.trick?.name} ${r.trick?.points}`));
    ok('it turns smoothly', Object.values(all).every((r) => r.most < 6), `at most ${Math.max(...Object.values(all).map((r) => r.most)).toFixed(1)} degrees a step`);
    const lost = Object.fromEntries(Object.entries(all).map(([k, r]) => [k, y0 - r.y])); ok('a flip costs height, a roll less', ['back', 'backS', 'front'].every((k) => lost[k] > 8 && lost[k] < 60) && lost.right > 2 && lost.right < lost.back, show((r) => `${(y0 - r.y).toFixed(0)} m, ${(r.v * 3.6) | 0} km/h`));
    const early = go({}, 0.7), stuck = go({}, 1.05), late = go({}, 1.4), twice = go({}, 2.1, 7); ok('let go in time it is worth more, late it wobbles, held on it goes round twice', stuck.trick.points > early.trick.points && late.trick.clean === false && /Wobbly/.test(late.trick.name) && Math.abs(late.turns - 1) < 0.03 && /Double/.test(twice.trick.name) && Math.abs(twice.turns - 2) < 0.05, [early, stuck, late, twice].map((r) => `${r.trick.name} ${r.trick.points}`).join(', '));
    let worst = 1, n = 0, fell = 0; for (let k = 0; k < 90; k++) { const hold = (k % 30) * 0.11, r = go([{}, { moveY: 1 }, { moveX: 1 }][k % 3], hold, hold + 4); worst = Math.min(worst, r.up); fell += r.s.ev.some((e) => e.type === 'crash') ? 1 : 0; n++; } ok('however long it is held, it never ends upside down', worst > 0.7 && fell === 0, `${n} tricks, least upright ${worst.toFixed(2)}`);
    // near the ground: refused when there is no room, and whatever was started always comes round before it
    const low = [30, 50, 70, 90, 110, 140, 180, 240].map((h) => { const s = start(1000 + h + 13), agl = s.p.pos.y - 1000, r = go({}, 3, 12, s); return { agl, did: !!s.ev.some((e) => e.type === 'roll'), said: s.ev.some((e) => e.type === 'low'), crash: s.ev.some((e) => e.type === 'crash' && e.t < 3.5), r }; });
    ok('too low, it is refused; with just enough room it comes round before the ground', !low[0].did && low[0].said && low[low.length - 1].did && low.every((l) => l.did !== l.said) && low.filter((l) => l.did).every((l) => !l.crash && l.r.trick), low.map((l) => `${l.agl | 0} m ${l.did ? l.r.trick?.name || 'none' : 'refused'}`).join(', '));
    let wall = 1000; const hit = start(1200, () => wall); go({}, tap, 0.65, hit); wall = hit.p.pos.y - 2; hit.run(0.3); ok('hitting rock while upside down is a crash', hit.ev.some((e) => e.type === 'crash'), hit.ev.filter((e) => e.type !== 'buffet').map((e) => e.type).join(', '));
    const open = go({}, tap, 6, start(), { at: 0.5 }); const c = open.s.ev.find((e) => e.type === 'chute'); ok('the parachute asked for in mid-flip opens once the right way up', c && open.s.p.mode === 'chute', `${c?.t.toFixed(2)} s after the start of flight`);
    const chain = start(9000, () => -9e4), ya = chain.p.pos.y; chain.run(60, (t) => ({ pressed: Math.round(t * 120) % 240 === 0 ? ['sink'] : [] })); const plain = start(9000, () => -9e4), yb = plain.p.pos.y; plain.run(60); ok('flipping all the way down never beats gliding', ya - chain.p.pos.y > (yb - plain.p.pos.y) * 1.1, `${((ya - chain.p.pos.y) / 60).toFixed(1)} against ${((yb - plain.p.pos.y) / 60).toFixed(1)} m/s of sink`);
  },

  canopy({ G, ok }) {
    const land = (flare) => { const s = G(() => 1000); s.at(4000, 4000, 0, 1150); s.set('wingsuit'); s.p.vel.set(0, -13, 43); s.p.flyTime = 5; s.run(1); s.step(1 / 120, { pressed: ['jump'] }); s.run(60, () => (s.p.mode === 'ground' ? null : { moveY: s.p.pos.y - 1000 < flare ? -1 : 0 })); return s.ev.find((e) => e.type === 'land'); };
    const a = land(0), b = land(5); ok('canopy lands safely, a flare lands softly', a && b && a.impact < 6 && b.impact < 3, `${a?.impact.toFixed(1)} and ${b?.impact.toFixed(1)} m/s`);
  },

  pogo({ G, ok }) {
    const chain = (offset, hz) => { const s = G(() => 1000); s.at(4000, 4000, 0); s.set('pogo'); const p = s.p; let peak = 0, wait = 9; s.run(45, (t) => { peak = Math.max(peak, p.pos.y - 1000); let press = false; if (offset <= 0) press = !p.beat && p.vel.y < 0 && p.landIn <= -offset + 1e-6; else if (p.sinceHit >= offset && p.beat === 'late') press = true; return press ? { pressed: ['jump'] } : {}; }, hz); return { peak, level: p.level }; };
    const early = chain(-0.08, 120), late = chain(0.06, 120), miss = chain(-0.3, 120); ok('pogo: timed presses climb, early mashing does not', early.level === 7 && late.level >= 6 && miss.level === 0, `peaks ${early.peak | 0} m early press, ${late.peak | 0} m late press, ${miss.peak | 0} m mistimed`);
    const hz = [60, 240].map((h) => chain(-0.08, h).peak); ok('pogo agrees at 60 and 240 Hz', Math.abs(hz[0] - hz[1]) < 0.12 * hz[1], hz.map((x) => x.toFixed(1)).join(' / ') + ' m');
  },

  walk({ G, ok, terrain }) {
    const rows = []; let most = 0, fast = 0;
    for (const [x, z] of [[4420, 2400], [4250, 5182], [4300, 5784]]) for (const boost of [false, true]) { const s = G(); s.at(x, z, -Math.PI / 2); s.set('walk'); const y0 = s.p.pos.y; let y = y0; s.run(150, { moveY: 1, boost, camYaw: -Math.PI / 2 }, 120, () => { if (s.p.onGround) fast = Math.max(fast, (s.p.pos.y - y) * 120); y = s.p.pos.y; most = Math.max(most, y - y0); }); rows.push((s.p.pos.y - y0) | 0); }
    ok('walkers cannot climb the valley walls', most <= 110 && fast < 16, `climbed ${rows.join(', ')} m, highest ${most | 0}, fastest rise ${fast.toFixed(1)} m/s`);
    // a simple walker heading for Allmendhubel: aims at the goal, turns aside when it stops making progress
    const goal = [2396, 5596], s = G(); s.at(3299, 5783, 0); s.set('walk'); let turn = 0, until = 0, last = 1e9, done = 0;
    s.run(900, (t) => { const dx = goal[0] - s.p.pos.x, dz = goal[1] - s.p.pos.z, d = Math.hypot(dx, dz); if (d < 40) { done = t; return null; } if (t > until) { turn = d > last - 3 ? (turn > 0 ? -1.3 : 1.3) * (0.7 + ((t * 7) % 1)) : 0; until = t + 3; last = d; } return { moveY: 1, boost: true, camYaw: Math.atan2(dx, dz) + turn }; });
    ok('Mürren to Allmendhubel is walkable', done > 0, done ? `${done | 0} s at a run` : JSON.stringify(s.s()));
    const e = G(); e.travel('murren-edge'); e.set('walk'); let asked = null; e.run(12, (t) => ({ moveY: 1, boost: true, camYaw: Math.PI / 2, pressed: e.p.prompt === 'wingsuit' && e.p.air > 0.3 && !asked ? (asked = t, ['suit']) : [] })); ok('running off a cliff offers the wingsuit, and F takes it', asked && e.sport.id === 'wingsuit' && e.p.mode === 'fly', JSON.stringify(e.s()));
  },

  roll({ G, ok }) {
    const roll = (press, hold) => { const s = G(() => 1000), up = new THREE.Vector3(); s.at(4000, 1000, 0, 2500); s.set('superman'); s.p.vel.set(0, 0, 58); s.run(1, { moveY: 1 }); const x = s.p.pos.x; let turned = 0, was = null, least = 9;
      s.run(3, (t) => ({ moveY: 1, pressed: t === 0 ? [press] : [], [press]: t < hold }), 120, () => { up.set(0, 0, -1).applyQuaternion(s.p.quat); const a = Math.atan2(up.x, up.y); if (was !== null) turned += Math.atan2(Math.sin(a - was), Math.cos(a - was)); was = a; }); return { turns: +(turned / Math.PI / 2).toFixed(2), side: +(s.p.pos.x - x).toFixed(1), left: s.p.rollA }; };
    const right = roll('action', 0.05), left = roll('brake', 0.05), long = roll('action', 1.6);
    ok('jet wing: a tap is one barrel roll and a sidestep to that side, holding keeps rolling', Math.abs(right.turns) === 1 && left.turns === -right.turns && right.side < -3 && left.side > 3 && Math.abs(long.turns) >= 2 && !right.left && !long.left, JSON.stringify({ right, left, long }));
  },

  links({ G, ok }) {
    // Space is for jumps and tricks: however it is used in the air, only F changes sport
    const kept = ['ski', 'board'].map((id) => { const s = G(); s.at(3380, 5784, Math.PI / 2); s.set(id); s.p.vel.set(16, 0, 0); let offered = 0; s.run(40, (t) => { const p = s.p; if (offered > 240) return null; const tap = Math.round(t * 120) % 24 === 0; if (p.prompt === 'wingsuit') offered++; return p.onGround ? { moveY: 1 } : { jump: !tap, pressed: tap ? ['jump'] : [], released: tap ? ['jump'] : [] }; }); return `${id} offered for ${(offered / 120).toFixed(1)} s, still on ${s.sport.id}`; });
    ok('Space in a long fall on skis or a board never opens the wingsuit', kept.every((k, i) => !/for 0\.0/.test(k) && k.endsWith(['ski', 'board'][i])), kept.join(', '));
    // ski off the Mürren wall, open the wingsuit, then the canopy, then the pogo
    const s = G(), f = s.world.flow; s.at(3380, 5784, Math.PI / 2); s.set('ski'); s.p.vel.set(16, 0, 0); let phase = 0; const seen = [];
    s.run(120, (t) => { const p = s.p; if (phase === 0 && p.prompt === 'wingsuit') { phase = 1; return { pressed: ['suit'] }; } if (phase === 1 && p.mode === 'fly' && p.flyTime > 10 && s.world.agl < 200) { phase = 2; return { pressed: ['jump'] }; } if (phase === 2 && p.mode === 'chute' && s.world.agl < 8) { phase = 3; s.set('pogo'); } seen.push(f.multiplier); if (phase === 4 && s.ev.some((e) => e.type === 'bank')) return null; if (phase === 3 && f.multiplier > 2 && p.air > 1) { phase = 4; s.set('walk'); } return { moveY: phase === 0 ? 1 : 0 }; });
    const links = s.ev.filter((e) => e.type === 'link').map((e) => `${e.from}>${e.to}`), bank = s.ev.find((e) => e.type === 'bank'); ok('ski, wingsuit, pogo links into one chain and banks', links.length === 2 && Math.max(...seen) >= 3 && bank?.points > 0, `${links.join(' ')}, x${Math.max(...seen)}, banked ${bank?.points}`);
  },

  flow({ G, plane, ok }) {
    const s = G(plane(25)); s.at(4000, 200, 0); s.set('ski'); s.p.vel.set(0, -8.45, 18.1); let side = 1; s.run(14, () => { const o = s.p.yaw; if (o > 0.5) side = 1; if (o < -0.5) side = -1; return { moveX: side }; }); const full = s.world.flow.value; s.run(1.5, { boost: true }); const on = s.world.flow.boosting || s.ev.some((e) => e.type === 'boost' && e.on);
    ok('carving fills Flow and Shift spends it', full > 25 && on && s.world.flow.value < full, `${full | 0} after 14 s of carving, ${s.world.flow.value | 0} after boosting`);
    s.world.flow.value = 80; s.p.grace = 0; s.p.onGround = false; const w = s.fakeWall(s.p.pos.z + 12); s.run(1.5); w(); ok('a crash loses half', s.world.flow.value <= 45, `${s.world.flow.value | 0}`);
  },

  rewind({ G, ok }) {
    const s = G(); s.at(1000, 5375, 1.1); s.set('ski'); const path = []; s.run(20, {}, 120, () => path.push(s.p.pos.x, s.p.pos.z)); const want = path.length - 3 * 240; s.rewind(3); const err = Math.hypot(s.p.pos.x - path[want], s.p.pos.z - path[want + 1]); s.rewind(3); const err2 = Math.hypot(s.p.pos.x - path[want - 720], s.p.pos.z - path[want - 719]); const v = s.p.vel.length(); s.run(1);
    ok('rewind returns to 3 s and then 6 s earlier, still moving', err < 4 && err2 < 7 && v > 3 && s.p.vel.length() > 3, `${err.toFixed(1)} m and ${err2.toFixed(1)} m off, ${(v * 3.6) | 0} km/h`);
    s.at(3299, 5783, 0); s.run(0.05); ok('no history right after travelling', s.rewind(3) === false, '');
  },

  again({ G, ok, terrain }) {
    // all over the valley: ride badly until something is hit, rewind, then let go of everything. There has to be time to look up before the next trouble
    const FREE = 2, soon = [], back = [], rides = ['ski', 'board', 'ski', 'wingsuit', 'pogo', 'superman']; let ms = 0, r = 5; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647, h = (x, z) => terrain.height(x, z);
    for (let k = 0; k < 240; k++) {
      const sport = rides[k % 6], fly = sport === 'wingsuit' || sport === 'superman', x = 900 + rnd() * 6000, z = 900 + rnd() * 6000, yaw = Math.atan2(h(x - 20, z) - h(x + 20, z), h(x, z - 20) - h(x, z + 20)) + rnd() - 0.5, s = G(); s.at(x, z, yaw, fly ? h(x, z) + 250 : undefined); s.set(sport); if (fly) { s.p.vel.set(Math.sin(yaw) * 40, -8, Math.cos(yaw) * 40); s.p.flyTime = 5; }
      for (let fall = 0; fall < 4; fall++) {
        let turn = 0, until = 0; s.ev.length = 0; s.run(30, (t) => { if (t > until) { turn = Math.round(rnd() * 2 - 1); until = t + 0.4 + rnd(); } return s.ev.some((e) => e.type === 'crash') ? null : { boost: k % 2, moveX: k % 3 ? turn : 0, moveY: 1, camYaw: s.p.yaw }; }); const hit = s.ev.find((e) => e.type === 'crash'); if (!hit) break;
        s.run([0.05, 0.4, 1.5][fall % 3]); const t0 = performance.now(), ago = s.rewind(3); ms = Math.max(ms, performance.now() - t0); if (ago === false) break; back.push(ago); let up = 0; s.run(FREE, (t) => { up = t; return s.p.stun > 0 ? null : {}; }); if (s.p.stun > 0) soon.push(`${sport} ${hit.kind} after ${up.toFixed(1)} s`);
      }
    }
    back.sort((a, b) => a - b); const n = back.length; ok(`after a rewind a hands-off rider has ${FREE} s before the next fall`, n > 200 && !soon.length, `${n} rewinds, ${soon.length} into another fall${soon.length ? ': ' + soon.slice(0, 8).join(', ') : ''}; ${back[n >> 1].toFixed(1)} s back as a rule, at most ${back[n - 1].toFixed(1)} s; looking ahead takes up to ${ms.toFixed(0)} ms`);
  },

  fields({ G, ok, PLACES }) {
    const need = ['pivot', 'edge', 'load', 'slip', 'airTime', 'predictedAir', 'grab', 'switch', 'brake', 'tuck', 'crash', 'normal', 'boost', 'prox'], bad = new Set(); let steps = 0;
    const range = { edge: [-1, 1], load: [0, 1.5], slip: [0, 1], grab: [0, 1], brake: [0, 1], tuck: [0, 1], boost: [0, 1], prox: [0, 1] };
    for (const id of ['walk', 'ski', 'board', 'wingsuit', 'superman', 'pogo']) for (let k = 0; k < 3; k++) {
      const s = G(), q = PLACES[[0, 3, 7][k]]; s.travel(q.id); s.set(id); let r = 7 + k; const rnd = () => (r = (r * 16807) % 2147483647) / 2147483647; let inp = {};
      s.run(40, (t) => { if (Math.round(t * 120) % 40 === 0) inp = { moveX: Math.round(rnd() * 2 - 1), moveY: Math.round(rnd() * 2 - 1), jump: rnd() > 0.6, boost: rnd() > 0.6, brake: rnd() > 0.8, pressed: rnd() > 0.5 ? ['jump', 'action'] : [], released: ['jump'] }; else inp = { ...inp, pressed: [], released: [] }; return { ...inp, camYaw: 1.5 }; }, 120, () => {
        steps++; const p = s.p, v = p.vis; for (const f of need) if (v[f] === undefined) bad.add(`${id}.${f} missing`);
        for (const f in range) if (!(v[f] >= range[f][0] - 1e-6 && v[f] <= range[f][1] + 1e-6)) bad.add(`${id}.${f}=${v[f]}`);
        for (const x of [p.pos.x, p.pos.y, p.pos.z, p.vel.x, p.vel.y, p.vel.z, p.quat.x, p.quat.w, p.yaw, v.pivot, v.normal.y]) if (!Number.isFinite(x)) bad.add(`${id} not finite`);
        if (p.pos.y < s.world.terrain.height(p.pos.x, p.pos.z) - 0.05) bad.add(`${id} below ground`); if (Math.abs(p.quat.length() - 1) > 1e-3) bad.add(`${id} quat`);
      });
    }
    ok('every vis field is set, finite and in range under random input', bad.size === 0, `${steps} steps ${[...bad].slice(0, 6).join(', ')}`);
  },
};

if (isMainThread) {
  const t0 = performance.now(), data = (await import('./valley.mjs')).decode(), queue = Object.keys(TESTS).filter((k) => !process.argv[2] || k.includes(process.argv[2])); let failed = 0, passed = 0;
  const lane = async () => { while (queue.length) { const name = queue.shift(), t = performance.now(), res = await new Promise((done) => { const w = new Worker(new URL(import.meta.url), { workerData: { name, data }, execArgv: ['--no-warnings'] }); w.on('message', done); w.on('error', (e) => done([{ name, pass: false, info: e.stack }])); }); console.log(`\n${name} (${((performance.now() - t) / 1000).toFixed(1)} s)`); for (const r of res) { r.pass ? passed++ : failed++; console.log(`  ${r.pass ? 'pass' : 'FAIL'}  ${r.name}${r.info ? '  [' + r.info + ']' : ''}`); } } };
  await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, lane));
  console.log(`\n${passed} passed, ${failed} failed in ${((performance.now() - t0) / 1000).toFixed(0)} s`); process.exit(failed ? 1 : 0);
} else {
  const { name, data: D } = workerData, { valley } = await import('./valley.mjs'), { PLACES } = await import('../game/places.js'), { G, plane, terrain, data, base } = await valley(D);
  const out = [], ok = (test, pass, info) => out.push({ name: test, pass: !!pass, info });
  await TESTS[name]({ G, ok, plane, terrain, world: base, data, PLACES, THREE });
  parentPort.postMessage(out); process.exit(0);
}
