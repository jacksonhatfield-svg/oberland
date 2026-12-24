// Where a lift may stand: shared by the lifts, which build there, and the groundworks, which level the site first.
import * as THREE from 'three';

// gauge: half the distance between lanes. hang: lowest point of the vehicle below the rope. clear: rope height kept above ground and roofs mid-line.
// end: rope height above a levelled station site. pad: that site in the station's own frame [half width, from, to].
export const CAR = { gauge: 3.5, hang: 7.15, clear: 10.5, end: 7.42, sag: 0.02, start: 10.4, dock: 4.6, minPylon: 14, speed: 8, accel: 0.8, dwell: 24, pad: [7.8, -3.5, 15.5] };
export const CHAIR = { gauge: 2.3, hang: 3.6, clear: 5.6, end: 3.75, sag: 0.012, start: 6.5, dock: 0, minPylon: 7, speed: 2.4, gap: 17, load: 5.4, pad: [6.8, -5, 11] };
export const specOf = (a) => (a.c === 'chair_lift' ? CHAIR : CAR);
/** The level yard beside Lauterbrunnen station, between the ends of the two railways, and from where to where its retaining wall runs. */
export const YARD = { x0: 4461.5, x1: 4490.5, z0: 1472, z1: 1510, y: 795.75, wall: [1441, 1511] };
/** The survey calls the lift out of Lauterbrunnen by the name of the whole railway; its stations have names of their own. */
export const liftName = (a) => (a.n === 'Mürrenbahn' ? 'Lauterbrunnen - Grütschalp' : a.n || 'Lift');

/** Lookup of roofs: (x, z, pad) => top of the building there, grown by `pad`, or -Infinity. each(x, z, pad, fn) visits the buildings. */
export function roofIndex(obbs) {
  const grid = new Map(); obbs.forEach((o, i) => { const r = Math.hypot(o[4], o[5]); for (let z = Math.floor((o[1] - r) / 32); z <= Math.floor((o[1] + r) / 32); z++) for (let x = Math.floor((o[0] - r) / 32); x <= Math.floor((o[0] + r) / 32); x++) { const k = z * 4096 + x; if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); } });
  const each = (x, z, pad, fn) => { for (const i of grid.get(Math.floor(z / 32) * 4096 + Math.floor(x / 32)) || []) { const o = obbs[i], dx = x - o[0], dz = z - o[1]; if (Math.abs(dx * o[2] + dz * o[3]) < o[4] + pad && Math.abs(-dx * o[3] + dz * o[2]) < o[5] + pad) fn(o, i); } };
  return Object.assign((x, z, pad) => { let top = -Infinity; each(x, z, pad, (o) => { top = Math.max(top, o[7] + Math.max(2, Math.min(o[4], o[5]) * 0.55)); }); // eaves plus a gable
    return top; }, { each });
}

/** Points of a lift line in plan with its two station sites, both where the player can go, or null if it is too short to run. Chairlifts are turned to run uphill.
 * Kept with the line: the groundworks change the very things it was decided on. */
export function siteOf(a, size, ground, roof) { return a.site === undefined ? (a.site = find(a, size, ground, roof)) : a.site; }
function find(a, size, ground, roof) {
  const spec = specOf(a), car = spec === CAR, pts = a.p.filter(([x, z]) => Math.min(x, z) > 80 && Math.max(x, z) < size - 80); let total = 0;
  for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]); if (total < 120) return null;
  const P = pts.map(([x, z]) => new THREE.Vector3(x, 0, z)); if (!car && ground(P[0].x, P[0].z) > ground(P[P.length - 1].x, P[P.length - 1].z)) P.reverse();
  // stations stand clear of the surveyed buildings: slide each end along the line until its footprint is free
  const ends = [0, 1].map((k) => {
    if (k) P.reverse();
    const d = P[1].clone().sub(P[0]).normalize(), len = car ? 13 : 9, half = car ? 6.5 : 3.6, span = P[1].distanceTo(P[0]); let s = 0;
    const blocked = (s0) => { for (let u = 0; u <= len; u += 3) for (const v of [-half, 0, half]) if (roof(P[0].x + d.x * (s0 + u) - d.z * v, P[0].z + d.z * (s0 + u) + d.x * v, 0.6) > 0) return true; return false; };
    while (blocked(s) && s < Math.min(70, span - spec.start - 12)) s += 2;
    if (blocked(s)) s = 0;
    P[0].addScaledVector(d, s); const e = { back: P[0].clone(), front: P[0].clone().addScaledVector(d, spec.start), dir: d, yaw: Math.atan2(d.x, d.z) }; if (k) P.reverse();
    return e;
  });
  return { spec, P, ends };
}
