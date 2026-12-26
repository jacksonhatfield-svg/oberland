// The valley in plain Node: the real terrain, buildings, trees and handling, without a renderer. Used by accept.mjs and lines.mjs.
import * as THREE from 'three';
import { openWorld } from './world.mjs';
import { prepareGround } from '../game/earth.js'; import { Lifts } from '../game/lifts.js'; import { Terrain } from '../game/terrain.js'; import { Trees } from '../game/trees.js';

const share = (a) => { const s = new a.constructor(new SharedArrayBuffer(a.byteLength)); s.set(a); return s; };

/** The whole world, decoded into shared memory, so a worker can have it without a copy. */
export function decode() {
  const data = openWorld(), { meta, heights: h } = data, { counts, records } = data.trees, n = meta.n, offsets = new Uint32Array(counts.length); for (let i = 1; i < counts.length; i++) offsets[i] = offsets[i - 1] + counts[i - 1];
  prepareGround(data); // the ground as the railways and everyone who has shaped it leave it
  const terrain = Object.assign(Object.create(Terrain.prototype), { n, cell: meta.cell, size: meta.size, h, snowLine: 1560 }); Trees.prototype.clearFor.call({ terrain, counts, records, offsets, cleared: 0 }, { inRiver: () => false, falls: [], outlines: [] }, new Lifts(data, terrain), []); // and the forest as the ropes and rails leave it
  const { count, position, info } = data.buildings; const { groom } = data.earth; return { meta, h, groom: { n: groom.n, cell: groom.cell, out: groom.out, edge: share(groom.edge) }, position: share(position), info: share(info), nv: count, counts: share(counts), records: share(new Uint8Array(records.buffer)) };
}

/** Build the world from `decode()`. `G()` then makes a game in it, `plane(degrees, extra)` an analytic slope to put under one. */
export async function valley(D) {
  const { sportById, initWorld, afterStep, rewind } = await import('../game/sports/index.js'), C = await import('../game/sports/common.js');
  const { PLACES } = await import('../game/places.js'), { Flow } = await import('../game/flow.js'), { Rewind } = await import('../game/rewind.js');
  const terrain = Object.assign(Object.create(Terrain.prototype), { n: D.meta.n, cell: D.meta.cell, size: D.meta.size, h: D.h, groom: D.groom, snowLine: 1560 });
  const data = { meta: D.meta, buildings: { count: D.nv, position: D.position, info: D.info }, trees: { counts: D.counts, records: new DataView(D.records.buffer), chunks: D.meta.treeChunks } };
  const base = { terrain, buildings: null, events: { emit() {}, on() {} } }; initWorld(base, data);
  const NOOP = { moveX: 0, moveY: 0, jump: false, boost: false, sink: false, brake: false }, NONE = new Set();
  const plane = (deg, extra) => (x, z) => 5500 - Math.tan((deg * Math.PI) / 180) * (z - 200) + (extra ? extra(x, z) : 0);
  /** A game without a renderer. `ground(x, z)` swaps the valley for an analytic surface with nothing on it. */
  const G = (ground) => {
    const ev = []; let now = 0, wall = null;
    const events = { emit(type, d) { ev.push({ t: now, type, ...d }); if (type === 'want') g.set(d.sport); } };
    const world = { terrain, surface: base.surface, collision: base.collision, events, groundNormal: new THREE.Vector3(0, 1, 0), camYaw: 0, camPitch: 0, agl: 0, glide: 0, carve: 0, flow: new Flow(events), rewind: null }; world.rewind = new Rewind(world);
    if (ground) {
      const slope = (x, z, o) => { o.h = ground(x, z); o.sx = (ground(x + 0.05, z) - ground(x - 0.05, z)) / 0.1; o.sz = (ground(x, z + 0.05) - ground(x, z - 0.05)) / 0.1; return o.h; };
      world.terrain = { size: 8192, height: ground, normal: (x, z, o) => { const s = {}; slope(x, z, s); return o.set(-s.sx, 1, -s.sz).normalize(); }, snowAt: () => 1 }; world.surface = { height: ground, sample: slope };
      world.collision = { roof: () => -Infinity, clearance: (x, z, dx, dz, d) => d, nearest: (p, r, o) => { o.id = -1; return o; }, move: (x0, z0, p, r, h) => { if (wall === null || z0 > wall || p.z < wall - r) return false; p.z = wall - r; h.nx = 0; h.nz = -1; h.kind = 'building'; return true; } };
    }
    const p = { pos: new THREE.Vector3(), vel: new THREE.Vector3(), quat: new THREE.Quaternion(), yaw: 0, onGround: true, stun: 0, vis: {} };
    const g = {
      world, p, ev, sport: null, plane, fakeWall: (z) => { wall = z; return () => { wall = null; }; }, rewind: (s) => rewind(p, world, s),
      settle() { world.camYaw = p.yaw; g.sport.update(p, { ...NOOP, pressed: NONE, released: NONE }, 1e-4, world); },
      set(id) { g.sport = sportById(id); p.stun = 0; p.vis = { gear: null }; g.sport.enter(p, world); g.settle(); },
      at(x, z, yaw, alt) { p.pos.set(x, 0, z); p.vel.set(0, 0, 0); p.pos.y = C.groundAt(world, p.pos); p.onGround = !alt; if (alt) p.pos.y = alt; if (yaw != null) p.yaw = yaw; p.stun = 0; if (g.sport) { g.sport.enter(p, world); g.settle(); } },
      travel(id) { const q = PLACES.find((k) => k.id === id); let x = q.x; if (q.edge) { for (let i = 0; i < 300; i++, x++) if (terrain.height(x, q.z) - terrain.height(x + 40, q.z) > 55) break; for (let i = 0; i < 60; i++, x++) if (terrain.height(x, q.z) - terrain.height(x + 6, q.z) > 11) break; x -= 1.5; } g.at(x, q.z, q.yaw, q.alt); g.set(q.sport); if (q.speed) p.vel.set(Math.sin(q.yaw) * q.speed, 0, Math.cos(q.yaw) * q.speed); ev.length = 0; now = 0; },
      step(dt, inp) { world.camYaw = inp.camYaw ?? p.yaw; world.camPitch = inp.camPitch ?? 0; g.sport.update(p, { ...NOOP, ...inp, pressed: new Set(inp.pressed), released: new Set(inp.released) }, dt, world); afterStep(p, world, dt); C.keepInside(world, p); now += dt; },
      /** inp: an input object, or a function of time that returns one (null stops the run). */
      run(sec, inp = {}, hz = 120, each) { const n = Math.round(sec * hz); for (let i = 0; i < n; i++) { const I = typeof inp === 'function' ? inp(i / hz) : inp; if (I === null) break; g.step(1 / hz, I); if (each?.() === false) break; } return g; },
      s: () => ({ t: +now.toFixed(1), x: p.pos.x | 0, y: p.pos.y | 0, z: p.pos.z | 0, kmh: (p.vel.length() * 3.6) | 0, ground: p.onGround, mode: p.mode, sport: g.sport.id }),
    };
    return g;
  };
  return { G, plane, terrain, data, base };
}
