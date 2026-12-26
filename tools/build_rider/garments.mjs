// The four garments, cut from one person's clothes and hung on the body: a hoodie and a shell jacket, baggy and straight trousers.
import { person, pick, clamp, mix, step, B, V } from './source.mjs';
import { weld, split, drape, normals, Body } from './cloth.mjs';

export const wearer = person('Male_Adult_17.fbx');
const cloth = wearer.corners.filter((c) => c.mat === 'body'), J = (n) => wearer.at(n), side = (u) => u < 0.28 || u > 0.72;
const torso = pick(cloth, (m, [u, v], t) => u > 0.35 && u < 0.65 && v < 0.812 && t.every((c) => c.uv[1] > 0.0149 && c.uv[1] < 0.7945)), hood = pick(cloth, (m, [u, v]) => u > 0.295 && u < 0.705 && v > 0.81 && m[1] > 1.25 && !(u > 0.475 && u < 0.525));
const sleeves = pick(cloth, (m, [u, v], t) => side(u) && v > 0.436 && v < 0.84 && Math.abs(m[0]) > 0.15 && m[1] > 1 && t.every((c) => c.uv[1] < 0.8155)), legs = pick(cloth, (m, [u, v], t) => side(u) && v < 0.436 && !t.every((c) => c.uv[1] > 0.4235));
const LEFT = { hip: J('L_Thigh'), knee: J('L_Calf'), foot: J('L_Foot'), arm: J('L_UpperArm'), elbow: J('L_Forearm'), hand: J('L_Hand') };
const along = (p, a, b) => { const d = b.clone().sub(a), t = clamp(p.clone().sub(a).dot(d) / d.lengthSq(), -0.3, 1.4); return [t, a.clone().addScaledVector(d, t), d.normalize()]; };
/** Where a point sits: on the trunk, or on a limb with how far along it (0 to 1 the upper, 1 to 2 the lower half), the limb's middle there and the way it runs. */
export function place(x, y, z, arm) {
  const s = Math.sign(x) || 1, p = new V(Math.abs(x), y, z), [a, b, c] = arm ? [LEFT.arm, LEFT.elbow, LEFT.hand] : [LEFT.hip, LEFT.knee, LEFT.foot]; let [t, m, d] = along(p, a, b); if (t > 1) { [t, m, d] = along(p, b, c); t = 1 + Math.max(0, t); }
  m.x *= s; d.x *= s; return { t, m, d };
}
/** The person the clothes come from wears them wide. Taken in before anything is sewn: sleeves follow the arm, the waist is narrower than the chest, so the build of the wearer is seen from six metres away. */
const SLEEVES = [[-0.3, 0.14], [0, 0.125], [0.35, 0.106], [0.8, 0.093], [1, 0.096], [1.25, 0.088], [1.6, 0.07], [1.9, 0.05], [2.4, 0.045]];
const curve = (list, t) => { let i = 0; while (i < list.length - 2 && t > list[i + 1][0]) i++; const [a, b] = [list[i], list[i + 1]]; return mix(a[1], b[1], step(a[0], b[0], t)); };
function tailor(m) {
  const { P, W } = m;
  for (let i = 0; i < P.length; i += 3) {
    const a = armness(W[i / 3]), y = P[i + 1];
    if (a > 0.02) { const { t, m: c } = place(P[i], y, P[i + 2], true), q = [P[i] - c.x, y - c.y, P[i + 2] - c.z], rad = Math.hypot(...q), cap = curve(SLEEVES, t), k = mix(1, (1 + (rad / cap) ** 4) ** -0.25, step(0.02, 0.7, a)); P[i] = c.x + q[0] * k; P[i + 1] = c.y + q[1] * k; P[i + 2] = c.z + q[2] * k; }
    const pad = step(0.09, 0.19, Math.abs(P[i])) * step(0.3, 0.2, Math.abs(P[i])) * step(1.33, 1.43, P[i + 1]); P[i + 1] += 0.02 * pad; P[i] += Math.sign(P[i]) * 0.014 * pad; // square shoulders
    const b = 1 - step(0, 0.5, a), waist = step(1.3, 1.06, y) * b, hip = step(1.0, 0.88, y) * b; P[i] *= 1 - 0.06 * waist + 0.03 * hip; P[i + 2] = (P[i + 2] - 0.004) * (1 - 0.13 * waist + 0.03 * hip) + 0.004;
  }
  return m;
}
const armness = (w) => { let k = 0; for (const n of ['Arm', 'ForeArm', 'Hand']) k += w[B['Left' + n]] + w[B['Right' + n]]; return k; };

/** A ski boot and a winter boot, for trouser legs to break over. */
function boots(body) {
  const P = [], T = [], n = 16; for (const s of [1, -1]) { const base = P.length / 3; for (let j = 0; j <= 12; j++) for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, y = j / 12 * 0.2, r = j === 12 ? 0.001 : 1; P.push(s * 0.117 + Math.cos(a) * 0.062 * r + s * 0.004, y, -0.012 + Math.sin(a) * (Math.sin(a) > 0 ? mix(0.16, 0.078, step(0.05, 0.13, y)) : 0.074) * r); }
    for (let j = 0; j < 12; j++) for (let i = 0; i < n; i++) { const a = base + j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1; T.push(a, c, b, b, c, d); } }
  return body.add(Float64Array.from(P), Int32Array.from(T), 0);
}

function trousers(cut, fine) {
  const base = weld(legs), body = new Body(); { const b = split(base, 1); body.add(b.P, b.T, -0.014); } boots(body); let m = split(base, 1); const low = { T: m.T, C: m.C };
  const wide = cut === 'baggy' ? (t) => mix(1.16, 1.36, step(0.15, 0.8, t)) + 0.14 * step(1.05, 1.9, t) : (t) => mix(1.03, 1.08, step(0.2, 1, t)) + 0.12 * step(1.3, 2, t), drop = cut === 'baggy' ? 0.03 : 0.0;
  const P = m.P; for (let i = 0; i < P.length; i += 3) { const { t, m: c } = place(P[i], P[i + 1], P[i + 2]), s = Math.sign(P[i]) || 1, k = mix(1, wide(Math.max(0, t)), step(0.98, 0.86, P[i + 1])); let x = c.x + (P[i] - c.x) * k; const z = c.z + (P[i + 2] - c.z) * k; if (Math.abs(P[i]) > 0.004) x = s * Math.max(Math.abs(P[i]) < 0.03 ? Math.abs(P[i]) : 0.016, x * s); P[i] = x; P[i + 2] = z; if (P[i + 1] < 0.92) P[i + 1] -= drop * step(0.92, 0.75, P[i + 1]); }
  const hem = cut === 'baggy' ? 0.02 : 0.045; let top = 0; for (let i = 1; i < P.length; i += 3) top = Math.max(top, P[i]);
  for (let round = 0; round <= fine; round++) {
    m = split(m, 1); const R = m.P.slice(), n = R.length / 3, where = Array.from({ length: n }, (_, i) => place(R[i * 3], R[i * 3 + 1], R[i * 3 + 2]));
    const longer = round ? 1.03 : cut === 'baggy' ? 1.09 : 1.04;
    drape(m, body, { thick: 0.006, bend: cut === 'baggy' ? 0.2 : 0.14, seconds: round ? 0.9 : 2.6, sub: round > 1 ? 14 : 10, seed: 5 + round, floor: 0.012,
      long: (i) => { const { t, d } = where[i]; return [d.x, d.y, d.z, 1 + (longer - 1) * step(0.2, 0.7, t), round ? 1.012 : 1]; }, pin: (i) => step(0.855, 0.9, R[i * 3 + 1]) });
  }
  m.low = low; return m;
}

function top(cut, under, fine) {
  const loose = cut === 'hoodie', base = tailor(weld([...torso, ...sleeves, ...hood])), body = new Body(); { const b = split(base, 1), b2 = split(tailor(weld(cloth.filter((c) => c.p[1] < 1.0 && c.p[1] > 0.3))), 0); body.add(b.P, b.T, cut === 'hoodie' ? -0.014 : -0.012); body.add(b2.P, b2.T, -0.004); } for (const u of under) body.add(u.P, u.T, 0.004);
  // the hood is made of two layers that lie against each other, and keeps the shape it has
  const own = tailor(weld(hood)); let m = split(base, 1); const low = { T: m.T, C: m.C }, P = m.P, hooded = (m.hood = new Float64Array(P.length / 3)); m.rib = new Float64Array(P.length / 3);
  for (let i = 0; i < base.P.length / 3; i++) for (let j = 0; j < own.P.length; j += 3) if (Math.hypot(base.P[i * 3] - own.P[j], base.P[i * 3 + 1] - own.P[j + 1], base.P[i * 3 + 2] - own.P[j + 2]) < 1e-3) { hooded[i] = 1; break; } fill(m, m.hood);
  const HEM = 0.884, lower = loose ? 0.034 : 0.036, N = normals(P, m.T);
  for (let i = 0; i < P.length; i += 3) {
    const w = m.W[i / 3], a = armness(w), h = hooded[i / 3]; if (h > 0.5) { P[i + 2] -= 0.004; continue; } const y = P[i + 1], down = step(1.36, HEM, y) * (1 - a); let out = 0;
    if (a > 0.5) { // sleeves grow away from the middle of the arm, and close again at the wrist
      const { t, m: c } = place(P[i], y, P[i + 2], true), r = Math.hypot(P[i] - c.x, y - c.y, P[i + 2] - c.z), grow = mix(loose ? mix(0.01, 0.014, step(0, 1.1, t)) : mix(0.008, 0.012, step(0, 1.4, t)), loose ? -0.004 : 0.002, step(1.8, 1.92, t)), k = 1 + grow / Math.max(r, 0.03); P[i] = c.x + (P[i] - c.x) * k; P[i + 1] = c.y + (y - c.y) * k; P[i + 2] = c.z + (P[i + 2] - c.z) * k; continue;
    }
    out = loose ? 0.008 + 0.018 * step(1.42, 1.15, y) : 0.007 + 0.012 * step(1.42, 1.1, y);
    for (let q = 0; q < 3; q++) P[i + q] += N[i + q] * out * (1 - h) * (q === 1 ? 0.3 : 1); P[i + 1] -= lower * down;
  }
  for (let round = 0; round <= fine; round++) {
    const was = m; m = split(m, 1); for (const k of ['hood', 'rib']) { m[k] = new Float64Array(m.P.length / 3); m[k].set(was[k]); fill(m, m[k]); }
    const R = m.P.slice(), n = R.length / 3, arms = Array.from({ length: n }, (_, i) => armness(m.W[i])), where = arms.map((a, i) => (a > 0.4 ? place(R[i * 3], R[i * 3 + 1], R[i * 3 + 2], true) : null)), { rib } = m; if (!round) for (let i = 0; i < n; i++) rib[i] = where[i] ? step(1.9, 1.94, where[i].t) : step(HEM - lower + 0.062, HEM - lower + 0.05, R[i * 3 + 1]);
    const neck = arms.map((a, i) => step(1.45, 1.48, R[i * 3 + 1]) * step(0.13, 0.09, Math.hypot(R[i * 3], R[i * 3 + 2])) * (m.hood[i] < 0.02));
    const L = round ? 0.022 : loose ? 0.06 : 0.05;
    drape(m, body, { thick: 0.007, bend: loose ? 0.22 : 0.1, seconds: round ? 0.9 : 2.6, sub: round > 1 ? 14 : 10, seed: 11 + round, free: (i) => m.hood[i] > 0.02,
      long: (i) => { const w = where[i], k = round ? 1 + 0.012 * (1 - rib[i]) : 1 - (loose ? 0.17 : 0.03) * rib[i]; return w ? [w.d.x, w.d.y, w.d.z, 1 + L * step(0.25, 0.8, w.t) * (1 - rib[i]), k] : [0, 1, 0, 1 + L * 0.55 * step(1.35, 1.2, R[i * 3 + 1]) * (1 - rib[i]), k]; },
      pin: (i) => Math.max(m.hood[i] > 0.02 ? 0.02 : 0, neck[i], where[i] ? step(1.9, 1.95, where[i].t) : 0, round && (loose || where[i]) ? rib[i] * 0.1 : 0) });
  }
  m.low = low; return m;
}
/** Give the points halfway between others the mean of their values. */
function fill(m, v) { for (let k = 0; k < m.T.length; k += 12) { const a = m.T[k], x = m.T[k + 1], z = m.T[k + 2], b = m.T[k + 4], y = m.T[k + 5], c = m.T[k + 8]; v[x] = (v[a] + v[b]) / 2; v[y] = (v[b] + v[c]) / 2; v[z] = (v[c] + v[a]) / 2; } }

/** All four, hung with `fine` extra rounds of splitting (each has four times the triangles). */
export function garments(fine = 1, log = () => {}) {
  const t0 = Date.now(), out = {}, say = (n) => log(n, out[n].T.length / 3, 'triangles', ((Date.now() - t0) / 1000).toFixed(0) + 's');
  for (const c of ['straight', 'baggy']) { out[c] = trousers(c, fine); say(c); } for (const c of ['hoodie', 'shell']) { out[c] = top(c, [out.straight, out.baggy], fine); say(c); } return out;
}
