// Bus stops along the valley road: a yellow sign with the timetable, and where there is room a shelter with a bench, a lamp, a bin and somebody waiting.
import { PAINT, STONE, PAVING } from '../kit.js';
import { bench, bin, lamp, shelter, planter, iron } from './furniture.js';
import { valleyRoad } from './road.js';

const STOPS = [['lauterbrunnen', 4419, 1722], ['staubbach', 4502, 1904], ['trummelbach', 4676, 4520], ['stechelberg_lift', 4062, 6366], ['stechelberg', 4028, 7055]]; // the names are on the signs; each stop is served on both sides of the road
const POSTERS = ['poster_murren', 'poster_alpabzug', 'poster_flying_day', 'poster_race', 'enamel_cocoa'];

/** Find room for the stops and build them. Returns [{ name, s, way, x, z }]: way 1 is up the valley. */
export function busStops(B, fit) {
  const T = B.terrain, road = valleyRoad(), p = {}, out = [], near = (a) => STOPS.some(([, x, z]) => Math.abs(a[0] - x) < 90 && Math.abs(a[1] - z) < 90);
  const reaches = B.brooks.flatMap(({ p: line }) => line.slice(1).map((b, i) => [line[i], b]).filter(([a, b]) => near(a) || near(b)));
  const wet = (x, z) => reaches.some(([a, b]) => { const dx = b[0] - a[0], dz = b[1] - a[1], f = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[1]) * dz) / (dx * dx + dz * dz || 1))); return (a[0] + dx * f - x) ** 2 + (a[1] + dz * f - z) ** 2 < 49; });
  STOPS.forEach(([name, x, z], i) => { for (const way of [1, -1]) {
    const mid = road.nearest(x, z) + way * 7, kerb = (s, off) => { road.at(s, p); return [p.x - p.tz * way * off, p.z + p.tx * way * off]; };
    // the edge of the road at each place along it, then the most level clear ground beside that edge
    let best = null, cost = 1e9;
    for (let d = -48; d <= 48; d += 4) for (const big of [true, false]) {
      const s = mid + d; if (s < 8 || s > road.length - 8) continue; let edge = 2; while (edge < 9 && B.roads(...kerb(s, edge)) > 70) edge += 0.5; if (edge > 7) continue;
      const wide = big ? 3 : 1.2, deep = big ? 3 : 1.2, off = edge + 0.5, y0 = T.height(...kerb(s, off)); let c = Math.abs(d) * 0.02 + (big ? 0 : 2.2), bad = false;
      for (let u = -wide; u <= wide && !bad; u += wide / 2) for (let v = 0; v <= deep; v += deep / 3) { const [a, b] = kerb(s + u, off + v); if (B.occupied(a, b, 0.7) || wet(a, b) || v > 0.4 && B.roads(a, b) > 90) { bad = true; break; } c += Math.max(0, Math.abs(T.height(a, b) - y0) - 0.12) * 1.4; }
      if (!bad && c < cost) { cost = c; best = { s, off, big: big && c < 2.6 }; }
    }
    if (!best) continue; const { s, off, big } = best, [cx, cz] = kerb(s, off), yaw = Math.atan2(p.tz * way, -p.tx * way), ground = (u, v) => { const c = Math.cos(yaw), q = Math.sin(yaw); return T.height(cx + u * c - v * q, cz - u * q - v * c); }; // +z out to the road, v metres back from the kerb
    const levels = [-3.7, 0, 3.7].flatMap((u) => [0, big ? 2.4 : 0.8].map((v) => ground(u, v))), y = Math.min(Math.max(...levels) + 0.07, Math.min(...levels) + 0.8), k = B.detailAt(cx, cz).kit, L = big ? 7.4 : 3.4;
    k.at(cx, y, cz, yaw).mat(PAVING, 0x9a958b, { rough: 0.9 }).box(0, -0.75, -1.35, L, 1.5, 2.7).mat(STONE, 0xa39c8f, { rough: 0.9 }).box(0, -0.74, 0.06, L + 0.1, 1.52, 0.16);
    k.mat(STONE, 0x5a5953, { rough: 1, snow: false }); for (let u = -L / 2 - 1; u < L / 2 + 0.9; u += 0.9) for (const [v0, v1] of [[0.02, 0.8], [0.8, 1.6]]) { const h = (a, v) => [a, ground(a, -v) - y + 0.035, v], b = Math.min(L / 2 + 1, u + 0.9); k.quad(h(u, v1), h(b, v1), h(b, v0), h(u, v0)); } // tarmac from the kerb to the lane
    const e = L / 2 - 0.55; k.mat(...iron).tube([e, 0, -0.35], [e, 2.95, -0.35], 0.035, 0.035, 8).mat(PAINT, 0xd9a900, { rough: 0.5 }).box(e, 2.62, -0.35, 0.04, 0.68, 0.5); // the sign faces along the road
    fit.pin(k, 'bus_stop', e + 0.024, 2.62, -0.35, Math.PI / 2, { snow: false }).pin(k, 'bus_stop', e - 0.024, 2.62, -0.35, -Math.PI / 2, { snow: false }).pin(k, 'bus_timetable', e, 1.45, -0.31, 0, { w: 0.42, snow: false, back: true, glow: 0.4 });
    if (big) { const o = k.o; k.at(o[0] - Math.sin(yaw) * 0.75, y, o[2] - Math.cos(yaw) * 0.75, yaw); shelter(k, fit, 3.4, 1.5, { hue: i % 2 ? 0x6b3a24 : 0x5d4029, gable: i !== 2, notices: [POSTERS[(i + (way > 0 ? 0 : 2)) % 5]], widths: [0.6] }); fit.pin(k, `bus_${name}`, 0, 2.66, 0.65, 0, { w: 1.5, snow: false, glow: 0.7 }); solidShelter(k, fit, 3.4, 1.5); k.o = o; bin(k, -L / 2 + 0.5, -0.9); lamp(k, fit, L / 2 - 0.35, -2.35, 3.9, 1.2); if (i === 1 || i === 3) planter(k, -L / 2 + 0.75, -2.2, 1.0, 0xc8102e, false); }
    else { bench(k, -0.5, -1.0, 1.5); lamp(k, fit, 1.4, -1.7, 3.7, 1.0); fit.pin(k, `bus_${name}`, e, 2.12, -0.31, 0, { w: 0.9, snow: false, back: true, glow: 0.7 }); }
    const c = Math.cos(yaw), q = Math.sin(yaw), who = (u, v, turn, pose, group) => fit.crowd.push({ x: cx + u * c - v * q, y: pose === 'sit' ? y : Math.max(y, ground(u, v)), z: cz - u * q - v * c, yaw: yaw + turn, pose, prop: null, group });
    if (big && (i + (way > 0 ? 0 : 1)) % 2 === 0) { who(1.1, 0.9, 0.5, 'stand', `bus-${i}`); if (i !== 2) who(1.9, 1.3, -0.9, 'stand', `bus-${i}`); }
    fit.floor(k, [[-L / 2, 0.01, 0.1], [L / 2, 0.01, 0.1], [L / 2, 0.01, -2.7], [-L / 2, 0.01, -2.7]]); out.push({ name, s, way, x: cx, z: cz });
  } });
  return { road, stops: out };
}
/** The back and the sides of a shelter, as walls to bump into. */
export function solidShelter(k, fit, wide, deep) { const w = wide / 2; fit.wall(k, [-w, -deep], [w, -deep], -0.5, 2.6); for (const e of [-w, w]) fit.wall(k, [e, -deep], [e, -deep * 0.25], -0.5, 2.6); }
