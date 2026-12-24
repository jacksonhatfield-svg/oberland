// What the survey leaves out: what kind of building each outline is, and the roofs of open shelters, of which only the edge was measured.
import * as THREE from 'three';
import { HOUSE, BARN, SHED, CABIN, HALL, SILO } from './facade.js';

const CAMPS = [[4780, 2100, 4900, 2310], [4550, 2350, 4890, 2780]]; // the two campsites of Lauterbrunnen, full of caravans that never leave: x0, z0, x1, z1

/** long, wide: plan in metres. high: above the ground in the middle. shows: height that is seen on the lowest side. pitch: mean slope of the roof in degrees. sides: how many ways its walls face. */
export function lookOf({ x, z, long, wide, high, shows, pitch, sides }, seed) {
  const area = long * wide;
  if (sides > 20 && long < 12 && wide > long * 0.85) return SILO;
  if (wide < 4.6 && long > 6 && long < 15 && shows < 4.6 && pitch < 14 && CAMPS.some(([x0, z0, x1, z1]) => x > x0 && z > z0 && x < x1 && z < z1)) return CABIN;
  if (area > 280 && high < 9.5 && pitch < 18 || long > 22 && long > wide * 2.6 && high < 6.5 || area >= 160 && pitch < 8 && high < 7) return HALL;
  if (pitch < 10 && shows < 5.2 && area < 160) return SHED;
  if (high < 4.6) return area < 28 && (seed * 7.3) % 1 < 0.45 ? SHED : BARN;
  return HOUSE;
}

/** The roof over a shelter whose survey is only the band round its edge: `sides` are [x0, y0, z0, x1, y1, z1] along the top of each stretch of that band. */
export function canopyRoof(sides) {
  if (sides.length < 3) return []; const left = [...sides], first = left.shift(), ring = [[first[0], first[1], first[2]], [first[3], first[4], first[5]]];
  while (left.length) {
    const [x, , z] = ring[ring.length - 1]; let best = -1, d = 1, turn = false;
    left.forEach((s, i) => { const a = Math.hypot(s[0] - x, s[2] - z), b = Math.hypot(s[3] - x, s[5] - z); if (Math.min(a, b) < d) { d = Math.min(a, b); best = i; turn = b < a; } });
    if (best < 0) break; const [s] = left.splice(best, 1); ring.push(turn ? [s[0], s[1], s[2]] : [s[3], s[4], s[5]]);
  }
  ring.pop(); if (ring.length < 3) return [];
  return THREE.ShapeUtils.triangulateShape(ring.map((p) => new THREE.Vector2(p[0], p[2])), []).map((t) => {
    let v = t.map((i) => ring[i]); const n = (p) => new THREE.Vector3(p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]).cross(new THREE.Vector3(p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2])).normalize();
    let up = n(v); if (up.y < 0) { v = [v[0], v[2], v[1]]; up = n(v); } return { v: v.map((p) => [...p]), n: up.toArray() };
  }).filter((t) => t.n[1] > 0.3);
}
