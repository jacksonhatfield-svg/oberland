// The people of the villages: those with a place (at the bar, on a bench, waiting at a station) and those out for a walk, one of them with a dog.
import * as THREE from 'three';
import { blocked, clearSpot, clearWay, ink, dress, dice, clamp, ease, wrap } from './stage.js';

const _v = new THREE.Vector3(), HAT = 2, BOBBLE = 4, SCARF = 8, LONG = 16, BEER = 32, UPRIGHT = 64, PACK = 128, PROPS = { tray: ['man', 1 << 13], accordion: ['elder', 1 << 14], bass: ['man', 1 << 15], hackbrett: ['woman', 1 << 16] };
const JACKETS = [0x22314a, 0x8c3b22, 0x3d5140, 0xa87a2a, 0x5a2030, 0x4c5358, 0x2f5f66, 0x1f2124, 0x9a9384, 0x6b7f8c, 0x7a2f1c, 0x35456b, 0xb8ab90, 0x465a34].map(ink), TROUSERS = [0x2b3648, 0x1c1d20, 0x3a3a3c, 0x6d5f4a, 0x3c4433, 0x27303f, 0x4a4038].map(ink);
const HAIR = [0x2a1c12, 0x17120e, 0x4a3220, 0x7a5a34, 0x5a2f18, 0x9a7a4c].map(ink), GREY = [0x8a8884, 0x6a6764, 0xb4b1ab].map(ink), SKIN = [0xd9a387, 0xcf9678, 0xe0b096, 0xb67d5c, 0x8a5a3e, 0x6e4834].map(ink), WOOL = [0xb03a2a, 0xd8d0be, 0x2f4a6a, 0xc79a3c, 0x3a5a44, 0x7a7f86, 0x8a2f3f].map(ink);
const pick = (r, l) => l[Math.floor(r() * l.length)];

/** A made-up person: body, clothes, height and habits, always the same for the same number. */
export function person(seed) {
  const r = dice(seed * 7919 + 13); r(); r(); const k = r(), body = k < 0.42 ? 'woman' : k < 0.78 ? 'man' : 'elder', light = r(), skin = SKIN[light < 0.72 ? Math.floor(r() * 3) : light < 0.86 ? 3 : light < 0.95 ? 4 : 5];
  const hat = r() < 0.55, flags = (hat ? HAT | (r() < 0.4 ? BOBBLE : 0) : 0) | (r() < 0.45 ? SCARF : 0) | (body === 'woman' && r() < 0.6 ? LONG : 0);
  return { ...dress(), body, flags, accent: pick(r, WOOL), tint: [pick(r, JACKETS), pick(r, TROUSERS), body === 'elder' && r() < 0.75 ? pick(r, GREY) : pick(r, HAIR), skin], size: (body === 'woman' ? 0.945 : 0.985) + (r() - 0.5) * 0.09, phase: r() * 40, pace: 0.92 + r() * 0.22, r };
}

export const PEOPLE_LIMIT = { low: { near: 6, far: 40, walkers: 8, close: 26 }, medium: { near: 12, far: 70, walkers: 14, close: 38 }, high: { near: 18, far: 90, walkers: 20, close: 55 } };
const STROLL = 7, ROOM = 3; // how near you may come before someone makes way

export class People {
  constructor(stage, world) {
    this.stage = stage; this.world = world; this.near = { man: stage.cast('man', 24), woman: stage.cast('woman', 24), elder: stage.cast('elder', 24) }; this.far = stage.cast('far', 240, true); this.dog = stage.cast('dog', 2, true); this.towns = []; this.limit = PEOPLE_LIMIT.medium;
    const mesh = this.far.mesh; mesh.onBeforeShadow = () => { mesh.count = this.far.n; }; mesh.onAfterShadow = () => { mesh.count = this.far.shown; }; // those close by have a detailed body, but share the simple one's shadow
    /** Those who share a carriage with the player, on the seats that world.riding.company lists. */
    this.company = Array.from({ length: 8 }, (_, i) => Object.assign(person(i + 301), { clip: 'sit', x: 0, y: 0, z: 0, yaw: 0, px: 0, pz: 0, py: 0, d: 0 }));
    this.places = []; this.list = []; this.order = []; this.talk = { kind: 'voices', pos: stage.eye.clone(), level: 0 };
  }
  /** Where the village and the stations asked for people. */
  settle(crowd) {
    this.sleeper = null; this.places = crowd.flatMap((c, i) => {
      if (c.pose === 'dog') { this.sleeper = Object.assign(dress(), { x: c.x, y: c.y, z: c.z, yaw: c.yaw }); return []; }
      const p = person(i + 101), beer = c.prop === 'beer', skis = c.prop === 'skis', own = PROPS[c.prop]; if (c.clips && p.body === 'woman') p.flags &= ~(HAT | BOBBLE); if (beer) p.flags |= BEER; if (skis) p.flags |= c.pose === 'walk' ? PACK : UPRIGHT; // skis are planted in the snow, so only by someone standing still
      if (own) { p.body = own[0]; p.flags = own[1] | (p.body === 'woman' ? LONG : c.prop === 'tray' ? 0 : HAT); p.tint = [ink(c.prop === 'tray' ? 0xcfc6b4 : 0x7a2a1e), ink(c.prop === 'tray' ? 0x2a2c30 : 0x33302e), p.body === 'elder' ? GREY[0] : HAIR[i % 3], SKIN[i % 3]]; p.accent = ink(0x2b2f33); p.size = p.body === 'woman' ? 0.95 : 0.99; }
      const stand = p.body === 'woman' ? 'standf' : 'stand', clip = c.prop === 'tray' ? 'traystand' : own ? c.prop : c.pose === 'sit' ? (beer ? 'sitbeer' : 'sit') : c.pose === 'lean' ? (beer ? 'leanbeer' : 'lean') : c.pose === 'cheers' || beer ? 'cheers' : skis ? 'skis' : c.group && i % 2 ? 'talk' : stand; if (c.pose === 'cheers') p.flags |= BEER;
      return [Object.assign(p, { x: c.x, y: c.y, z: c.z, yaw: c.yaw || 0, strolls: c.pose === 'walk', toast: -1, clip: c.clips ? c.clips[0] : clip, clips: c.clips || null, last: clip, fade: 1, turn: 4 + p.r() * 14, blinks: p.r() * 5, eyes: 0, gaze: 0, group: c.group, plays: own && c.prop !== 'tray' ? c.prop : null, waits: c.prop === 'tray', level: 0.25 + 0.7 * p.r(), dark: p.r() < 0.3, held: null })];
    });
    for (const p of this.places) { let best = 2.9; for (const q of this.places) { const d = q !== p && q.group && q.group === p.group ? Math.hypot(p.x - q.x, p.z - q.z) : 9; if (d < best) { best = d; p.mate = q; } } }
    this.waiter = this.places.find((p) => p.waits) || null; const spare = () => Object.assign({ at: new THREE.Matrix4() }, { level: 1, kind: 0, seed: 0 }); this.glasses = { n: 0, list: Array.from({ length: 13 }, spare) };
  }
  /** What someone with a place does next: another of their habits, and somebody or something else to look at. */
  liven(p, you, dt, time) {
    if ((p.blinks -= dt) < 0) p.blinks = p.r() < 0.2 ? 0.28 : 1.6 + p.r() * 4.5; p.blink = p.blinks < 0.13 ? 1 : 0;
    if (p.clips) { p.fade = Math.min(1, p.fade + dt * 1.1); if ((p.turn -= dt) < 0) { const next = p.merry ? 'sitlaugh' : p.clips[Math.floor(p.r() * p.clips.length)]; p.merry = false; p.turn = next === 'sitlaugh' ? 4.4 : 7 + p.r() * 15; if (next !== p.clip && p.toast < 0) { p.last = p.clip; p.was = p.phase; p.clip = next; p.fade = 0; p.phase = next === 'sitlaugh' ? -time * p.pace : p.phase; } } }
    const dx = you.pos.x - p.x, dz = you.pos.z - p.z, d2 = dx * dx + dz * dz, show = this.world.spectacle, m = p.mate; let to = null, look = 0;
    if ((p.eyes -= dt) < 0) { const r = p.r(); p.eyes = 1.6 + p.r() * 4.5; p.gaze = r < (m?.clip === 'sittell' || m?.clip === 'sittalk' ? 0.8 : 0.42) ? 1 : r < 0.92 || d2 > 60 ? 0 : 2; if (p.gaze === 2) p.eyes = 1.4 + p.r(); }
    if (show && show.t > 0 && d2 < 900) look = show.yaw - p.yaw; else if (p.toast >= 0 || p.gaze === 2) to = you.pos; else if (p.gaze === 1) to = m;
    if (to) look = Math.atan2(to.x - p.x, to.z - p.z) - p.yaw; look = wrap(look); look = Math.abs(look) < 2.2 ? clamp(look, -1.15, 1.15) : 0; p.look += (look - p.look) * ease(p.gaze === 2 ? 5 : 2.6, dt);
  }
  open(head) {
    this.towns = head.streets.map((s, t) => {
      const corners = {}, ways = s.ways.map((w) => { const p = w.p, n = p.length / 2, x = new Float32Array(n), z = new Float32Array(n); for (let i = 0; i < n; i++) { x[i] = p[i * 2] / 10; z[i] = p[i * 2 + 1] / 10; } const ends = [[w.a, 0], [w.b, n - 1]]; for (const [k, i] of ends) { const c = (corners[k] ??= clearSpot(this.world, x[i], z[i], 0.5, 9)); x[i] = c[0]; z[i] = c[1]; } clearWay(this.world, x, z, 0.5, 6); return { a: w.a, b: w.b, x, z, n }; }).filter((w) => !w.x.some((x, i) => blocked(this.world, x, w.z[i], 0.2))), from = {}; // a street that still runs through a house is left out
      ways.forEach((w) => { (from[w.a] ||= []).push(w); (from[w.b] ||= []).push(w); });
      const walkers = Array.from({ length: PEOPLE_LIMIT.high.walkers }, (_, i) => { const p = person(t * 50 + i + 1), w = ways[(i * 5 + t) % ways.length]; if (p.r() < 0.3) p.flags |= PACK; return Object.assign(p, { way: w, dir: i & 1 ? 1 : -1, s: p.r() * (w.n - 1), dodge: 0, rest: 0, move: 1, walked: p.r() * 9, x: 0, y: 0, z: 0, yaw: 0, set: false }); });
      return { x: s.x, z: s.z, from, walkers };
    }); this.pet = Object.assign(dress(), { x: 0, y: 0, z: 0, yaw: 0, owner: null, walked: 0, move: 0 });
  }
  /** You raised your glass: those standing near with one raise theirs, not quite together. */
  /** Someone near a seat lifts a glass to whoever sits there. */
  raise(seat) { const p = this.places.find((q) => q.flags & BEER && q.clips && q.toast < 0 && Math.hypot(q.x - seat.x, q.z - seat.z) < 2.6); if (p) { p.toast = 0; p.gaze = 2; p.eyes = 4; } return !!p; }
  /** A good story, by the sound of it. */
  laugh(seat) { for (const p of this.places) if (p.clips?.includes('sitlaugh') && Math.hypot(p.x - seat.x, p.z - seat.z) < 6) p.turn = Math.min(p.turn, p.r() * 0.7), p.merry = true; }
  cheer(you) { for (const p of this.places) if ((p.clip === 'cheers' || (p.flags & BEER && p.clip.startsWith('sit'))) && Math.hypot(p.x - you.pos.x, p.z - you.pos.z) < 14) p.toast = p.r() * 0.5; }
  /** Head and shoulders follow a passer-by who is near and roughly in front. */
  notice(p, you, dt) {
    const dx = you.pos.x - p.x, dz = you.pos.z - p.z, d2 = dx * dx + dz * dz, fast = you.vel.lengthSq() > 3600; let look = 0;
    if (d2 < (fast ? 6400 : 100) && Math.abs(you.pos.y - p.y) < (fast ? 60 : 4)) { const a = wrap(Math.atan2(dx, dz) - p.yaw); if (Math.abs(a) < 1.9) look = clamp(a, -1.15, 1.15); }
    p.look += (look - p.look) * ease(4, dt); return d2;
  }
  /** The ground, or the deck of a bridge that lies about where the feet were. */
  floor(x, z, was) { const y = this.world.terrain.height(x, z), top = was > y - 1 ? was + 0.5 : y + 0.5, deck = this.world.collision.roof(x, z, top); return deck > y && deck > was - 0.6 ? deck : y; }
  walk(p, town, you, dt, time) {
    const T = this.world.terrain, w = p.way, i = Math.min(w.n - 2, p.s | 0), f = p.s - i, dx = (w.x[i + 1] - w.x[i]) * p.dir, dz = (w.z[i + 1] - w.z[i]) * p.dir, l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l, cx = w.x[i] + (w.x[i + 1] - w.x[i]) * f, cz = w.z[i] + (w.z[i + 1] - w.z[i]) * f;
    const d2 = this.notice(p, you, dt), rx = you.pos.x - p.x, rz = you.pos.z - p.z, level = Math.abs(you.pos.y - p.y) < 3.5, speed = Math.hypot(you.vel.x, you.vel.z);
    // step aside: from someone close, and early from someone coming fast
    let want = 0, stop = p.rest > 0; const room = ROOM + Math.min(9, speed * 0.9);
    if (level && d2 < room * room) { const closing = speed < 1 || you.vel.x * rx + you.vel.z * rz < 0; if (closing) { const right = rz * ux - rx * uz; want = (right > 0 ? -1 : 1) * Math.min(1.6, room - Math.sqrt(d2) + 0.5); if (speed > 4 || d2 < 3.2) stop = true; } }
    if (want) { const g = Math.sign(want), room = this.world.collision.clearance(p.x, p.z, -uz * g, ux * g, 1.6, 0.3); if (room < 0.4 || Math.abs(T.height(p.x - uz * g * 0.9, p.z + ux * g * 0.9) - p.y) > 0.8) want = p.dodge; }
    p.dodge += (want - p.dodge) * ease(want ? 5 : 1.2, dt); p.rest -= dt; p.move += ((stop ? 0 : 1) - p.move) * ease(5, dt);
    const go = p.move * 1.32 * p.pace, step = go * dt; p.s += p.dir * step / l; p.walked += (step + Math.abs(want - p.dodge) * dt * 0.5) / p.size;
    if (p.s <= 0 || p.s >= w.n - 1) { // at a corner: take another street, or stop for a while and turn back
      const end = p.s <= 0 ? w.a : w.b, all = town.from[end], next = all[Math.floor(p.r() * all.length)]; if (next === w || p.r() < 0.25) p.rest = 3 + p.r() * 9; p.way = next; p.dir = next === w ? -p.dir : next.a === end ? 1 : -1; p.s = p.dir > 0 ? 0.001 : next.n - 1.001;
    }
    const o = 0.5 + p.dodge, tx = cx - uz * o, tz = cz + ux * o, k = p.set ? ease(6, dt) : 1; p.set = true; p.x += (tx - p.x) * k; p.z += (tz - p.z) * k; p.y = this.floor(p.x, p.z, p.y);
    p.yaw += wrap(Math.atan2(ux, uz) - p.yaw) * (k === 1 ? 1 : ease(4, dt));
    const S = this.stage, stand = p.body === 'woman' ? 'standf' : 'stand', walk = p.body === 'woman' ? 'walkf' : 'walk', c = S.clips[walk], stride = S.stride[walk]; p.row = S.row(stand, time + p.phase); p.row2 = S.row(walk, p.walked / stride * c[1] / c[2]); p.mix = p.move;
  }
  walkDog(dt, time) {
    const d = this.pet, o = d.owner; if (!o) return; const S = this.stage, tx = o.x + Math.cos(o.yaw) * 0.8 + Math.sin(o.yaw) * 0.5, tz = o.z - Math.sin(o.yaw) * 0.8 + Math.cos(o.yaw) * 0.5, dx = tx - d.x, dz = tz - d.z, l = Math.hypot(dx, dz);
    if (l > 8) { d.x = tx; d.z = tz; d.yaw = o.yaw; } else { const v = clamp((l - 0.12) * 2.4, 0, 3); if (l > 0.12) { d.x += dx / l * v * dt; d.z += dz / l * v * dt; } d.move += ((v > 0.25 ? 1 : 0) - d.move) * ease(7, dt); d.walked += v * dt; if (v > 0.25) d.yaw += wrap((v > 1.6 ? Math.atan2(dx, dz) : o.yaw) - d.yaw) * ease(5, dt); }
    d.y = this.floor(d.x, d.z, d.y); const c = S.clips.dogwalk; d.row = S.row('dogstand', time); d.row2 = S.row('dogwalk', d.walked / 0.95 * c[1] / c[2]); d.mix = d.move;
    if (S.sees(d.x, d.y, d.z, 3) && S.far2(d.x, d.y, d.z) < 150 * 150) this.dog.add(d.x, d.y, d.z, d.yaw, 0, 0, 0.92, d);
  }
  update(dt, time, you, night) {
    const S = this.stage, L = this.limit, eye = S.eye, list = this.list, order = this.order, { band } = this.world, { glasses } = this; let n = 0, near = 0, sum = 0; glasses.n = 0;
    for (const p of this.places) {
      if (p.waits && this.world.waiter) { const w = this.world.waiter; p.x = w.x; p.y = w.y; p.z = w.z; p.yaw = w.yaw; }
      const d = S.far2(p.x, p.y, p.z); if (d > 420 * 420) continue; if (d < 900) sum += 1 - d / 900; if (!S.sees(p.x, p.y + 0.6, p.z, 2.5)) continue;
      if (p.plays && !band?.on) continue; if (p.strolls) this.notice(p, you, dt); else this.liven(p, you, dt, time); p.mix = 0; p.row = p.plays ? S.at(p.plays, (band.beat * (p.plays === 'hackbrett' || band.meter === 4 && p.plays === 'bass' ? 0.5 : 0.5 / band.meter)) % 1) : S.row(p.clip, time * p.pace + p.phase);
      if (p.fade < 1) { p.row2 = S.row(p.last, time * p.pace + p.was); p.mix = 1 - p.fade * p.fade * (3 - 2 * p.fade); }
      const glass = p.clip === 'sitbeer' || p.last === 'sitbeer'; if (p.toast >= 0) { p.toast += dt; p.row2 = glass ? S.row('sittoast', 0) : S.row('cheers', 7.6 + p.toast); p.mix = clamp(p.toast * 2.5, 0, 1) * clamp((4.4 - p.toast) * 1.5, 0, 1); if (p.toast > 4.4) p.toast = -1; }
      if (you.vis.clink > 0.01 && glass && p.flags & BEER && (p.x - you.pos.x) ** 2 + (p.z - you.pos.z) ** 2 < 2.2) { p.row2 = S.row('sittoast', 0); p.mix = Math.max(p.mix, you.vis.clink); } // the neighbour's glass comes to meet yours
      if (p.waits) { const w = this.world.waiter; if (w) { p.row = S.row('traystand', time * 0.9); p.row2 = w.serve > 0 ? S.row('serve', 0) : S.row('traywalk', w.gone / S.stride.walk * S.clips.traywalk[1] / S.clips.traywalk[2]); p.mix = Math.max(w.serve, w.move); } }
      p.d = d; p.px = p.x; p.pz = p.z; p.py = p.yaw;
      if (p.strolls) { // up and down on the spot they were given, turning round at each end
        const walk = p.body === 'woman' ? 'walkf' : 'walk', u = (time * 0.16 * p.pace + p.phase) % 2, k = u < 1 ? u : 2 - u, c = S.clips[walk], turn = clamp(((u % 1) - 0.93) / 0.07, 0, 1);
        p.px += Math.sin(p.yaw) * (k - 0.5) * STROLL; p.pz += Math.cos(p.yaw) * (k - 0.5) * STROLL; p.py += ((u < 1 ? 0 : 1) + turn) * Math.PI; p.row = S.row(walk, u * STROLL / S.stride[walk] * c[1] / c[2]);
      }
      if (p.plays || p.waits) p.d *= 0.15; // what they hold is only on the full body
      list[n++] = p;
    }
    const aboard = this.world.riding?.company; if (aboard) { const { car, shift, seats } = aboard; for (let i = 0; i < seats.length; i++) {
      const p = this.company[i], s = seats[i]; _v.set(s[0], s[1], s[2]).applyQuaternion(car.quat).add(car.pos).add(shift); p.x = p.px = _v.x; p.y = _v.y; p.z = p.pz = _v.z; p.yaw = p.py = car.yaw + s[3]; p.d = S.far2(p.x, p.y, p.z); if (!S.sees(p.x, p.y + 0.4, p.z, 1)) continue;
      this.notice(p, you, dt); p.row = S.row(p.clip, time * p.pace + p.phase); list[n++] = p;
    } }
    this.pet.owner = null;
    for (const t of this.towns) {
      if ((t.x - eye.x) ** 2 + (t.z - eye.z) ** 2 > 760 * 760) continue; const out = Math.round(L.walkers * (night > 0.5 ? 0.5 : 1));
      for (let i = 0; i < out; i++) { const p = t.walkers[i]; this.walk(p, t, you, dt, time); if (!i) this.pet.owner = p; const d = S.far2(p.x, p.y, p.z); if (d < 420 * 420 && S.sees(p.x, p.y + 0.8, p.z, 2.5)) { p.d = d; p.px = p.x; p.pz = p.z; p.py = p.yaw; list[n++] = p; } }
    }
    // the closest few get the full body, everyone else the simple one; insertion sort, since the order hardly changes
    for (let i = 0; i < n; i++) { const p = list[i]; let j = i; for (; j > 0 && order[j - 1].d > p.d; j--) order[j] = order[j - 1]; order[j] = p; }
    const close = L.close * L.close; while (near < n && near < L.near && order[near].d < close) near++;
    for (let i = near; i < Math.min(n, near + L.far); i++) { const p = order[i]; this.far.add(p.px, p.y, p.pz, p.py, 0, 0, p.size, p); }
    this.far.shadowsOnly();
    for (let i = 0; i < near; i++) {
      const p = order[i], swap = p.flags & BEER && p.d < 400 && glasses.n < glasses.list.length; if (swap) { const g = glasses.list[glasses.n++]; S.glassAt(p.px, p.y, p.pz, p.py, p.size, p, g.at); g.level = p.level ?? 0.7; g.kind = p.dark ? 1 : 0; g.seed = (p.phase * 0.37) % 1; p.flags &= ~BEER; } // close by, a glass that light goes through
      this.near[p.body].add(p.px, p.y, p.pz, p.py, 0, 0, p.size, p); if (swap) p.flags |= BEER; this.far.add(p.px, p.y, p.pz, p.py, 0, 0, p.size, p);
    }
    const z = this.sleeper; if (z && S.far2(z.x, z.y, z.z) < 6400 && S.sees(z.x, z.y, z.z, 1)) { z.row = S.row('doglie', time * 0.8); this.dog.add(z.x, z.y, z.z, z.yaw, 0, 0, 0.92, z); }
    this.walkDog(dt, time); this.talk.level = Math.min(1, sum / 4); if (sum) this.talk.pos.copy(eye);
  }
}
