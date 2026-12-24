// Checks for the Supersonic mode on the real terrain, in plain Node: node tools/hero.mjs [name filter]
import os from 'node:os';
import { Worker, isMainThread, workerData, parentPort } from 'node:worker_threads';
import * as THREE from 'three';

const DT = 1 / 120, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
/** Random numbers that are the same on every run. */
const dice = (r) => () => (r = (r * 16807) % 2147483647) / 2147483647;

const TESTS = {
  lift({ hero, ok }) {
    const s = hero(3590, 5464, 1.6), y = s.p.pos.y; s.go(0.1, { jump: true }, ['jump']); s.go(DT, {}, [], ['jump']); s.go(1.6, {}); const up = s.p.pos.y - y; s.go(4, {});
    ok('a tap of Space lifts to a quiet hover', s.p.mode === 'fly' && up > 1.5 && up < 6 && Math.abs(s.p.pos.y - y - up) < 0.6 && s.p.vel.length() < 0.2, `${up.toFixed(1)} m up`);
    s.go(6, { sink: true }); ok('C comes down softly and stands', s.p.onGround && s.p.mode === 'ground' && !s.has('impact') && !s.has('touchdown'), s.p.mode);
    s.go(2, { moveY: 1 }); ok('on foot W walks, then runs', s.p.onGround && s.p.vel.length() > 2.5, `${s.p.vel.length().toFixed(1)} m/s`);
  },

  launch({ hero, ok }) {
    for (const [key, held] of [['jump', 1.2], ['boost', 1.2], ['jump', 0.4]]) {
      const s = hero(3590, 5464, 1.6, { [key]: true }), y = s.p.pos.y; s.go(held, { [key]: true }, [key]); const stood = s.p.onGround && Math.abs(s.p.pos.y - y) < 0.2; let sound = 0, fast = 0, t = 0;
      s.go(DT, {}, [], [key]); s.go(3, { boost: true }, [], [], () => { t += DT; const v = s.p.vel.length(); if (!sound && v > 343) sound = t; if (!fast && v > 1000) fast = t; });
      ok(`${key} held ${held} s: gathers, launches, breaks the sound barrier`, stood && s.has('launch') && s.count('boom') === 1 && sound < 1.1 && fast < 2.2, `sound after ${sound.toFixed(2)} s, 3,600 km/h after ${fast.toFixed(2)} s`);
    }
    const s = hero(3590, 5464, 1.6); s.go(0.6, { jump: true }, ['jump']); s.go(1, {}); ok('a key lost with the window does not launch', s.p.onGround && !s.has('launch'), '');
  },

  // where people really launch from: the seats of the bar, every arrival spot, and anywhere in the villages, with railings and bridges in the way
  async away({ hero, ok, terrain, world }) {
    const { terrace, lane, lauterbrunnen } = await import('../game/village/plan.js'), { addSolids } = await import('../game/village/ground.js'), { crossings, addCrossings } = await import('../game/crossings.js'), { PLACES } = await import('../game/places.js');
    const plans = [terrace, lane, lauterbrunnen].map((f) => f(terrain)); addSolids(world.collision, plans.map((p) => p.site)); addCrossings(world.collision, crossings(terrain));
    const go = (x, z, yaw, y, held) => { const s = hero(x, z, yaw); if (y != null) s.p.pos.y = y; s.go(0.1, {}); if (!s.p.onGround) return null; s.go(held, { jump: true }, ['jump']); if (!s.p.onGround) return null; s.go(DT, {}, [], ['jump']); s.go(1, {}); return !s.has('impact'); };
    const spots = [...plans[0].seats.map((q) => [`the seat ${q.id}`, q.out[0], q.out[2], q.yaw, q.out[1]]), ...PLACES.filter((q) => !q.alt && !q.edge).map((q) => [q.name, q.x, q.z, q.yaw])], bad = [];
    for (const [name, x, z, yaw, y] of spots) for (const held of [0.4, 1.3]) for (const turn of [0, 1.6, 3.1, 4.7]) if (go(x, z, yaw + turn, y, held) === false) bad.push(`${name} ${turn}`);
    ok('a launch from a seat or an arrival spot hits nothing', !bad.length, bad.join(', ') || `${spots.length} places, four ways, two strengths`);
    const d = dice(7), out = []; let hits = 0, n = 0; for (const id of ['murren', 'wengen', 'gimmelwald', 'lauterbrunnen']) { const q = PLACES.find((k) => k.id === id); let h = 0; for (let i = 0; i < 60; i++) { const a = d() * 6.283, r = 8 + d() * 90, was = go(q.x + Math.sin(a) * r, q.z + Math.cos(a) * r, d() * 6.283, null, 1.3); if (was == null) continue; n++; if (!was) h++; } hits += h; out.push(`${q.name} ${h}`); }
    ok('nor from most places in a village', hits / n < 0.03, `${hits} of ${n}: ${out.join(', ')}`);
  },

  speeds({ hero, ok }) {
    const at = (inp, sec) => { const s = hero(4000, 6500, Math.PI, 0, 4600); s.go(sec, inp); return s; };
    const calm = at({ moveY: 1 }, 1.6).p.vel.length() * 3.6, fast = at({ moveY: 1 }, 9).p.vel.length() * 3.6, top = at({ moveY: 1, boost: true }, 3).p.vel.length() * 3.6;
    ok('calm, fast and supersonic', calm > 150 && calm < 320 && fast > 850 && fast < 950 && top > 3900 && top < 5200, `${calm | 0}, ${fast | 0}, ${top | 0} km/h`);
    const s = at({ moveY: 1, boost: true }, 3), from = s.p.pos.clone(); let t = 0; s.go(3, { moveY: -1 }, [], [], () => { t += DT; return s.p.vel.length() > 8; });
    ok('S stops dead from top speed', t < 1.1 && s.has('stop'), `${t.toFixed(2)} s, ${from.distanceTo(s.p.pos) | 0} m`);
    s.go(2, {}); ok('and hovers', s.p.vel.length() < 0.5 && !s.p.onGround, `${s.p.vel.length().toFixed(2)} m/s`);
  },

  turn({ hero, ok }) {
    const s = hero(4000, 6000, Math.PI, 0, 5200); s.go(3, { boost: true }); const a = Math.atan2(s.p.vel.x, s.p.vel.z); let t = 0; s.cam.yaw += Math.PI / 2; s.go(6, { boost: true }, [], [], () => { t += DT; return Math.abs(wrap(Math.atan2(s.p.vel.x, s.p.vel.z) - a - Math.PI / 2)) > 0.1; });
    ok('a quarter turn at top speed takes under 2.5 s', t < 2.5, `${t.toFixed(2)} s at ${(s.p.vel.length() * 3.6) | 0} km/h`);
    const b = hero(4000, 6000, Math.PI, 0, 4600); b.go(2, { moveY: 1 }); const y0 = b.cam.yaw; b.go(1, { moveY: 1, moveX: 1 }); ok('D banks to the right and brings the view', wrap(b.cam.yaw - y0) < -0.8 && b.edge > 0.2, `${(wrap(b.cam.yaw - y0) * 57.3) | 0} degrees, lean ${b.edge.toFixed(2)}`);
    const r = hero(4000, 6000, Math.PI, 0, 4600); r.go(2, { moveY: 1 }); r.go(DT, { moveY: 1, action: true }, ['action']); let most = 0; r.go(2, { moveY: 1 }, [], [], () => { most = Math.max(most, r.p.rollA); }); ok('E is one barrel roll', most > 6.2 && r.p.rollA === 0, `${most.toFixed(2)} rad`);
  },

  // rock is felt coming: with a steady hand he threads the valley without touching it
  assist({ hero, ok, terrain }) {
    const d = dice(11); let hits = 0, runs = 0, skims = 0, low = 0, n = 0;
    for (let k = 0; k < 36; k++) {
      const x = 1200 + d() * 5600, z = 1200 + d() * 5600, y = terrain.height(x, z) + 40 + d() * 200, s = hero(x, z, d() * 6.28, 0, y); runs++;
      s.go(14, { boost: true, moveY: 1 }, [], [], () => { n++; if (s.p.pos.y - terrain.height(s.p.pos.x, s.p.pos.z) < 150) low++; }); hits += s.count('impact'); skims += s.count('skim');
    }
    ok('hands off at 4,000 km/h: at most one crater in four minutes', hits / (runs * 14 / 240) <= 1, `${hits} impacts and ${skims} skims in ${runs * 14} s, ${(low / n * 100) | 0}% of it within 150 m of the ground`);
  },

  // however wildly it is flown, nothing is passed through and the map has no wall
  solid({ hero, ok, terrain, world }) {
    const d = dice(5), size = terrain.size, a = new THREE.Vector3(), m = new THREE.Vector3(); let under = 0, deep = 0, through = 0, edge = 1e9, jolt = 0, steps = 0, hits = 0, crash = 0, roof = -1e9;
    for (let k = 0; k < 30; k++) {
      const x = 500 + d() * (size - 1000), z = 500 + d() * (size - 1000), s = hero(x, z, d() * 6.28, d() * 0.6, terrain.height(x, z) + 30 + d() * 500); let inp = {}, turn = 0, tip = 0;
      s.go(20, () => inp, [], [], () => {
        if (steps++ % 50 === 0) { inp = { moveX: Math.round(d() * 2 - 1), moveY: Math.round(d() * 1.4), boost: d() > 0.25, sink: d() > 0.85 }; turn = (d() - 0.5) * 3; tip = (d() - 0.42) * 1.6; }
        s.cam.yaw += turn * DT; s.cam.pitch = Math.max(-1.2, Math.min(1.4, s.cam.pitch + tip * DT)); const p = s.p.pos;
        if (steps > 1 && a.distanceTo(p) < 20) { for (let i = 1; i <= 4; i++) { m.lerpVectors(a, p, i / 4); if (m.y < terrain.height(m.x, m.z) - 0.7) { under++; deep = Math.max(deep, terrain.height(m.x, m.z) - m.y); } } if (world.collision.built(a, p, 0.02) < 0.999 && s.p.mode === 'fly') through++; }
        edge = Math.min(edge, p.x, p.z, size - p.x, size - p.z); roof = Math.max(roof, p.y); a.copy(p);
      }); hits += s.count('impact'); crash += s.count('crash'); a.set(1e9, 0, 0);
    }
    ok('never under the ground or through a wall', under === 0 && through === 0, `${steps} steps, ${hits} craters, ${under} under (${deep.toFixed(1)}), ${through} through`); ok('never against the edge of the map or its lid', edge > 62 && roof < 6400, `closest ${edge | 0} m, highest ${roof | 0} m`); ok('it never becomes an ordinary crash', crash === 0, '');
  },

  edge({ hero, ok, terrain }) {
    let worst = 0, near = 1e9, away = true;
    for (const [x, z, yaw] of [[1500, 4000, -Math.PI / 2], [6700, 4000, Math.PI / 2], [4000, 1500, Math.PI], [4000, 6700, 0], [1500, 1500, -2.4], [6700, 6700, 0.7]]) {
      const s = hero(x, z, yaw, 0, 4700), v = new THREE.Vector3(); s.go(1.5, { boost: true }); v.copy(s.p.vel); s.go(9, { boost: true }, [], [], () => { const c = Math.max(-1, Math.min(1, v.dot(s.p.vel) / Math.max(1, v.length() * s.p.vel.length()))); worst = Math.max(worst, Math.acos(c) / DT); v.copy(s.p.vel); near = Math.min(near, s.p.pos.x, s.p.pos.z, terrain.size - s.p.pos.x, terrain.size - s.p.pos.z); });
      away &&= s.p.vel.length() > 500;
    }
    ok('the edge bends the flight round, still fast and without a jolt', worst < 2.9 && near > 70 && away, `at most ${worst.toFixed(2)} rad/s, ${near | 0} m from the edge`);
  },

  impact({ hero, ok }) {
    const s = hero(3590, 5464, 1.6, 1.4, 3500); s.cam.pitch = 1.5; s.go(6, { boost: true, moveY: 1 }, [], [], () => !s.has('impact')); const hit = s.has('impact'), v = hit?.speed || 0; let t = 0; s.go(4, {}, [], [], () => { t += DT; return s.p.mode !== 'ground'; });
    ok('straight down: a crater, a knee, and up again', hit && v > 300 && s.p.mode === 'ground' && t < 1.6 && !s.has('crash'), `${(v * 3.6) | 0} km/h, up after ${t.toFixed(2)} s`);
    const h = hero(3590, 5464, 1.6, 0, 0); h.p.pos.y += 60; h.p.onGround = false; h.sport.enter(h.p, h.world); h.go(8, { sink: true }, [], [], () => !h.p.onGround); ok('a drop with C held is a hard landing on one knee', h.has('touchdown') && h.p.mode === 'kneel', `${((h.has('touchdown')?.speed || 0) * 3.6) | 0} km/h`);
  },

  leaving({ hero, ok }) {
    const top = { walk: 5, ski: 35, board: 33, pogo: 14, wingsuit: 80, superman: 240 }, out = []; let good = true;
    for (const id in top) for (const ground of [false, true]) {
      const s = ground ? hero(3590, 5464, 1.6) : hero(4000, 6000, Math.PI, 0, 4200); if (!ground) s.go(3, { boost: true }); s.sport.leave(s.p, s.world, id); s.set(id); let v = 0; s.run(1, {}, 120, () => { v = Math.max(v, s.p.vel.length()); }); out.push(`${id} ${(v * 3.6) | 0}`); if (!(v < top[id] + (id === 'wingsuit' || id === 'superman' ? 5 : 14)) || !Number.isFinite(v)) good = false;
      s.set('supersonic'); s.go(1, { boost: true, moveY: 1 }); if (!Number.isFinite(s.p.pos.y)) good = false;
    }
    ok('every other sport takes over at a speed it can ride', good, out.join(', ') + ' km/h');
  },

  rewind({ hero, ok }) {
    const s = hero(4000, 6000, Math.PI, 0, 4600); s.go(5, { boost: true }); const z = s.p.pos.z, ago = s.rewind(2), back = s.p.pos.z - z; ok('rewind works at top speed', ago > 1.5 && Math.abs(back) > 1200, `${ago && ago.toFixed(1)} s, ${back | 0} m`);
    s.go(1, { boost: true }); ok('and flies on', s.p.vel.length() > 700 && s.p.mode === 'fly', `${(s.p.vel.length() * 3.6) | 0} km/h`);
  },

  fields({ hero, ok, terrain }) {
    const range = { edge: [-1, 1], load: [0, 1.5], slip: [0, 1], grab: [0, 1], brake: [0, 1], tuck: [0, 1], boost: [0, 1], prox: [0, 1] }, bad = new Set(); let steps = 0;
    for (let k = 0; k < 6; k++) {
      const d = dice(70 + k), s = hero(2600 + k * 500, 4200 + k * 330, k); let inp = {};
      s.go(30, () => inp, [], [], () => {
        if (steps++ % 40 === 0) inp = { moveX: Math.round(d() * 2 - 1), moveY: Math.round(d() * 2 - 1), jump: d() > 0.6, boost: d() > 0.6, sink: d() > 0.8, brake: d() > 0.8, action: d() > 0.8, pressed: d() > 0.5 ? ['jump', 'action'] : ['boost'], released: ['jump', 'boost'] }; else inp = { ...inp, pressed: [], released: [] };
        const p = s.p, v = p.vis; for (const f in range) if (!(v[f] >= range[f][0] - 1e-6 && v[f] <= range[f][1] + 1e-6)) bad.add(`${f}=${v[f]}`);
        for (const x of [p.pos.x, p.pos.y, p.pos.z, p.vel.x, p.vel.y, p.vel.z, p.quat.x, p.quat.w, p.yaw, p.swing, v.pivot, v.normal.y]) if (!Number.isFinite(x)) bad.add('not finite');
        if (p.pos.y < terrain.height(p.pos.x, p.pos.z) - 0.05) bad.add('below ground'); if (Math.abs(p.quat.length() - 1) > 1e-3) bad.add('quat');
      });
    }
    ok('every vis field is finite and in range under random input', bad.size === 0, `${steps} steps ${[...bad].slice(0, 6).join(', ')}`);
  },

  cost({ hero, ok }) {
    const s = hero(4000, 5400, Math.PI, 0, 2600); s.go(3, { boost: true }); let n = 0; const t = performance.now(); for (; n < 4000; n++) s.go(DT, { boost: true, moveX: Math.sin(n / 200) }); const us = (performance.now() - t) / n * 1000;
    ok('a step at top speed costs under 0.15 ms', us < 150, `${us | 0} microseconds, harness included`);
  },
};

if (isMainThread) {
  const data = (await import('./valley.mjs')).decode(), queue = Object.keys(TESTS).filter((k) => !process.argv[2] || k.includes(process.argv[2])); let failed = 0, passed = 0;
  const lane = async () => { while (queue.length) { const name = queue.shift(), res = await new Promise((done) => { const w = new Worker(new URL(import.meta.url), { workerData: { name, data }, execArgv: ['--no-warnings'] }); w.on('message', done); w.on('error', (e) => done([{ name: 'runs', pass: false, info: e.stack }])); }); for (const r of res) { r.pass ? passed++ : failed++; console.log(`${r.pass ? 'ok  ' : 'FAIL'} ${name}: ${r.name}  (${r.info})`); } } };
  await Promise.all(Array.from({ length: Math.min(4, os.cpus().length) }, lane)); console.log(`\n${passed} passed, ${failed} failed`); process.exit(failed ? 1 : 0);
} else {
  const { valley } = await import('./valley.mjs'), { G, terrain, base } = await valley(workerData.data), out = [];
  /** The mode with a view of its own, as main.js and game/hero.js give it: what A and D turn is handed to the view after every step. */
  const hero = (x, z, yaw, pitch = 0, alt = 0) => {
    const s = G(); s.at(x, z, yaw, typeof alt === 'number' ? alt : 0); s.set('supersonic'); s.cam = { yaw, pitch: 0.12 + (typeof pitch === 'number' ? pitch : 0) }; s.edge = 0; s.p.swing = 0;
    s.go = (sec, inp, pressed = [], released = [], each) => { const n = Math.max(1, Math.round(sec / DT)); for (let i = 0; i < n; i++) { const I = typeof inp === 'function' ? inp() : inp; s.step(DT, { ...I, pressed: i ? I.pressed || [] : [...pressed, ...(I.pressed || [])], released: i ? I.released || [] : [...released, ...(I.released || [])], camYaw: s.cam.yaw, camPitch: s.cam.pitch }); s.cam.yaw += s.p.swing; s.p.swing = 0; s.edge = s.p.vis.edge; if (each?.() === false) break; } return s; };
    s.has = (what) => s.ev.find((e) => e.type === what || e.type === 'hero' && e.what === what); s.count = (what) => s.ev.filter((e) => e.type === what || e.type === 'hero' && e.what === what).length; return s;
  };
  await TESTS[workerData.name]({ hero, terrain, world: base, ok: (name, pass, info) => out.push({ name, pass: !!pass, info }) }); parentPort.postMessage(out); process.exit(0);
}
