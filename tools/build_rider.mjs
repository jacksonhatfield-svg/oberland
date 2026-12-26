// Builds public/models/rider.glb from Microsoft Rocketbox sources (MIT): a head, two tops, two pairs of trousers, two hats, gloves, boots and goggles on one skeleton, one sheet of pictures, three clips.
//   node tools/build_rider.mjs <source folder>       (about two minutes)
// The folder needs, from https://github.com/microsoft/Microsoft-Rocketbox: Male_Adult_06.fbx (head) with m011_head_color.tga, m011_head_normal.tga and m011_opacity_color.tga,
// Male_Adult_17.fbx (clothes), Fire_Male_01.fbx (gloves and boots), m_idle_breathe_01.max.fbx, m_walk_neutral.max.fbx and m_run_neutral.max.fbx.
// Every bone is rewritten with an identity rest rotation, so the game poses the rider with plain world-space rotations.
// The clothes are sewn too big and hung on the body by build_rider/cloth.mjs; what the light sees of the folds is baked by build_rider/bake.mjs. Cloth is not stored in colours but as
// shade (red) and shares of a second and third dye (green, blue), so an outfit is three numbers for the shader. Parts are ranges of one index: the character draws the ones that are worn.
import { writeFileSync } from 'fs';
import { createRequire } from 'module';
import { root, THREE, V, Q, B, BONES, person, pick, fbx, tga, clamp, mix, step } from './build_rider/source.mjs';
import { garments, place, wearer } from './build_rider/garments.mjs';
import { relax, normals, Body, edges } from './build_rider/cloth.mjs';
import { SS, Leaf, raster, sheets, frames, inFrame, noise, line, band, seg } from './build_rider/bake.mjs';
const sharp = createRequire(import.meta.url)('sharp'), TAU = Math.PI * 2, face = person('Male_Adult_06.fbx'), worker = person('Fire_Male_01.fbx');
const restQ = {}, restP = BONES.map(([name, , [n]]) => (n ? wearer.at(n.replace('BlinkTop', '')) : /* a lid turns about its eye */ { _Hood: new V(0, 1.5, -0.075), _StringL: new V(0.03, 1.46, 0.1), _StringR: new V(-0.03, 1.46, 0.1), _Hem: new V(0, 0.98, 0) }[name])); for (const n of wearer.names) restQ[n] = wearer.turn(n);

// ---------------------------------------------------------------- the pieces: points of the game's mesh and the triangles of every part
const DYE = { none: 0, top: 1, legs: 2, hat: 3 }, CLOTH = { fleece: 0, rib: 1, ripstop: 2, canvas: 3, plain: 4, skin: 5, leather: 6 };
const S = 2048, verts = [], parts = {}, sheet = sheets(S, S);
const put = (part, list, tris, { x = 0, y = 0, mat }) => { const base = verts.length; for (const q of list) verts.push({ ...q, uv: [q.uv[0] + x, q.uv[1] + y], mat: q.mat || mat }); (parts[part] ||= []).push(...tris.map((t) => t.map((i) => i + base))); return base; };

const SLEEVE = 0.735, G = garments(1, (...a) => console.log(...a)), fine = {};
for (const k in G) { const m = G[k]; for (let i = 0; i < 3; i++) relax(m, 0.5); const P = m.P.slice(), wide = m.P.slice(); for (let i = 0; i < 5; i++) relax(m, 0.5, P); for (let i = 0; i < 40; i++) relax(m, 0.6, wide); fine[k] = { m, N: normals(m.P, m.T), P, PN: normals(P, m.T), wide }; const { N, PN } = fine[k]; for (let i = 0; i < N.length; i += 3) { const d = N[i] * PN[i] + N[i + 1] * PN[i + 1] + N[i + 2] * PN[i + 2], s = step(0.55, 0.1, d); if (s) for (let e = 0; e < 3; e++) N[i + e] = mix(N[i + e], PN[i + e], s); } } // where the cloth folded through itself the plain surface has to do
// the hem of a long top rides on the thighs: below the hips it moves with the trousers under it
for (const k of ['hoodie', 'shell']) {
  const { P, T, W } = G[k], legs = G.straight, low = [], how = new Map(); for (let i = 0; i < W.length; i++) if (P[i * 3 + 1] < 0.97 && Math.abs(P[i * 3]) < 0.3) { low.push(i); let best = 9, at = 0; for (let j = 0; j < legs.W.length; j += 2) { const d = (P[i * 3] - legs.P[j * 3]) ** 2 + (P[i * 3 + 1] - legs.P[j * 3 + 1]) ** 2 + (P[i * 3 + 2] - legs.P[j * 3 + 2]) ** 2; if (d < best) { best = d; at = j; } } how.set(i, { w: Array.from(W[i], (x, b) => mix(x, legs.W[at][b], 0.68 * step(0.95, 0.8, P[i * 3 + 1]))), near: new Set() }); }
  for (let t = 0; t < T.length; t++) { const a = T[t], b = T[t - (t % 3) + (t + 1) % 3]; if (how.has(a) && how.has(b)) { how.get(a).near.add(b); how.get(b).near.add(a); } }
  for (let q = 0; q < 14; q++) { const next = low.map((i) => { const { w, near } = how.get(i), s = w.map((x) => x); if (P[i * 3 + 1] > 0.955 || !near.size) return s; for (const j of near) how.get(j).w.forEach((x, b) => { s[b] += x; }); return s.map((x) => x / (near.size + 1)); }); low.forEach((i, e) => { how.get(i).w = next[e]; }); }
  for (const i of low) W[i] = how.get(i).w;
}
const around = {}; for (const [top, legs] of [['hoodie', 'baggy'], ['shell', 'straight']]) { const b = new Body(); for (const k of [top, legs]) b.add(G[k].P, G[k].T); around[top] = around[legs] = b; } // for how much sky a point sees
const sky = (b, x, y, z, nx, ny, nz) => { let o = 0; for (const [t, w] of [[0.014, 0.3], [0.03, 0.4], [0.055, 0.5]]) o += w * clamp((t - b.at(x + nx * t, y + ny * t, z + nz * t)) / t); return clamp(1 - o) * (0.86 + 0.14 * ny); };

for (const k in G) {
  const { m, P, PN } = fine[k], ids = new Map(), list = [], isTop = k === 'hoodie' || k === 'shell', rim = new Map();
  for (const [a, b, c, d] of edges(m.low.T)) if (d < 0) for (const i of [a, b]) rim.set(i, [...(rim.get(i) || []), c]);
  const id = (c) => { let i = ids.get(c); if (i !== undefined) return i; ids.set(c, (i = list.length)); const o = m.own[c], w = {}; m.W[o].forEach((x, b) => { if (x > 1e-3) w[b] = x; }); const y = P[o * 3 + 1], tuck = isTop ? 0 : 0.034 * step(0.822, 0.885, y); // trousers slip in under the top, so they never come through it
    if (!isTop) { const h = step(0.79, 0.88, y); for (const b in w) w[b] *= 1 - h; if (h) w[B.Hips] = (w[B.Hips] || 0) + h; } // the waistband stays under the top when a knee comes up
    if (isTop) { const h = m.hood[o] * step(0.05, -0.06, P[o * 3 + 2]) * 0.75; for (const b in w) w[b] *= 1 - h; if (h) w[B._Hood] = h; const e = step(0.99, 0.86, y) * (Math.abs(P[o * 3]) < 0.3 ? 0.8 : 0); if (e) { let moved = 0; for (const b in w) if (+b === B.Hips || +b === B.Spine) { moved += w[b] * e; w[b] *= 1 - e; } if (moved) w[B._Hem] = moved; } }
    list.push({ p: new V(P[o * 3] - PN[o * 3] * tuck, y, P[o * 3 + 2] - PN[o * 3 + 2] * tuck), n: new V(PN[o * 3], PN[o * 3 + 1], PN[o * 3 + 2]), uv: [m.U[c * 2] * 1024, m.U[c * 2 + 1] * 1024], w, c, o }); return i; };
  const tris = []; for (let t = 0; t < m.low.C.length; t += 3) { const q = [0, 1, 2].map((e) => m.low.C[t + e]); if (!isTop && q.every((c) => P[m.own[c] * 3 + 1] > 0.905)) continue; if (isTop && q.reduce((s, c) => s + m.rib[m.own[c]], 0) > 1.2 && k === 'hoodie' && Math.abs(P[m.own[q[0]] * 3]) < 0.3) continue; if (isTop && q.some((c) => { const u = m.U[c * 2]; return (u < 0.28 || u > 0.72) && m.U[c * 2 + 1] > SLEEVE; })) continue; tris.push(q.map(id)); } // the waistband is always under the top
  // hems and cuffs turn in, so nobody looks at the back of the cloth from below
  const lips = [], turned = new Map(), lip = (i, r) => { const key = `${i}/${r}`; let j = turned.get(key); if (j !== undefined) return j; const q = list[i], inner = rim.get(q.o).reduce((s, e) => s.add(new V(P[e * 3], P[e * 3 + 1], P[e * 3 + 2])), new V()).divideScalar(rim.get(q.o).length).sub(q.p); inner.addScaledVector(q.n, -inner.dot(q.n)).normalize(); turned.set(key, (j = list.length)); list.push({ ...q, p: q.p.clone().addScaledVector(q.n, r ? -0.02 : -0.006).addScaledVector(inner, r ? 0.05 : 0), n: q.n.clone().multiplyScalar(r ? -1 : -0.6).addScaledVector(inner, r ? 0 : -0.8).normalize() }); return j; };
  for (const [a, b] of tris.flatMap((t) => [[t[0], t[1]], [t[1], t[2]], [t[2], t[0]]])) if (rim.has(list[a].o) && rim.has(list[b].o) && k !== 'hoodie' && list[a].p.y < (isTop ? 1.25 : 0.86) && Math.abs(list[a].p.x) < 0.3) { const key = [list[a].o, list[b].o].sort().join(); if (key && edgeOpen(m, list[a].o, list[b].o)) { const c = lip(a, 0), d = lip(b, 0), e = lip(a, 1), f = lip(b, 1); lips.push([b, a, c], [b, c, d], [d, c, e], [d, e, f]); } }
  G[k].list = list; G[k].tris = tris; put(k, list, [...tris, ...lips], { x: k === 'hoodie' || k === 'baggy' ? 0 : 1024, mat: { hoodie: [DYE.top, CLOTH.fleece, 0, 70], shell: [DYE.top, CLOTH.ripstop, 0, 64], baggy: [DYE.legs, CLOTH.canvas, 0, 84], straight: [DYE.legs, CLOTH.ripstop, 0, 64] }[k] });
}
function edgeOpen(m, a, b) { m.open ||= new Set(edges(m.low.T).filter((e) => e[3] < 0).map((e) => [e[0], e[1]].sort().join())); return m.open.has([a, b].sort().join()); }

// ---------------------------------------------------------------- the clothes, painted where the cloth is cut: seams, pockets and zips follow the folds
const c = { r: 0, g: 0, b: 0, rough: 0.8, h: 0, rib: 0 };
const dye = (which, a) => { if (a <= 0) return; if (which === 2) { c.g = mix(c.g, 1, a); c.b *= 1 - a; } else if (which === 3) { c.b = mix(c.b, 1, a); } else { c.g *= 1 - a; c.b *= 1 - a; } }, dim = (a, k) => { c.r *= 1 - a * k; };
/** A sewn edge: the cloth steps up, with a groove beside it and a row of stitches on the raised side. `d` runs across the edge in metres, positive on the raised side, `s` along it. */
const sewn = (d, s, up = 0.0012, thread = 0.25) => { c.h += up * step(-0.0012, 0.0012, d); const groove = line(d, 0.0016); c.h -= 0.0008 * groove; dim(groove, 0.34); const st = line(d - 0.0062, 0.0011) * step(-0.25, 0.25, Math.sin(s * 1500)); c.h += 0.0005 * st; c.r *= 1 + thread * st; };
/** Creases, where moving cloth keeps them: ridges that run out and turn. `a` counts creases across them, `x` and `z` run along them. A coarse picture of the light on them goes into the shade, so they are still there from far away. */
const crease = (a, x, z, high) => { if (high < 1e-5) return; const bend = 2.4 * noise(a * 0.3 + 9, x * 0.5, z * 0.5), n = noise(a + bend, x, z + 31), k = (1 - Math.abs(2 * n - 1)) ** 2.2; c.h += high * k; c.r *= 1 + clamp(high / 0.006) * (0.62 * k - 0.34); };
const zipper = (d, s, wide = 0.006) => { const t = line(d, wide); dim(t, 0.45); c.h -= 0.001 * t; const teeth = line(d, 0.0022); c.h += (0.0012 + 0.0006 * Math.sin(s * 1800)) * teeth; c.rough = mix(c.rough, 0.42, teeth); dim(teeth, 0.35); };
const box = (x, y, cx, cy, hx, hy, r = 0.008) => { const a = Math.abs(x - cx) - hx + r, b = Math.abs(y - cy) - hy + r; return r - Math.hypot(Math.max(a, 0), Math.max(b, 0)) - Math.min(Math.max(a, b), 0); }; // inside is positive
const ridge = (x, y, s) => { x /= s; y /= s; return Math.abs(x) < 1 && y > 0 && y < 1 ? Math.max(band(y - (1 - Math.abs(x + 0.18) * 1.5) + 0.62, 0.3, 0.62, 0.05), band(y - (0.72 - Math.abs(x - 0.42) * 1.5) + 0.5, 0.26, 0.5, 0.05)) : 0; }; // two ridgelines
const M = 1.8; // metres of cloth to the width of the pattern
/** On a top: stacked above the cuff, broken at the elbow, pulled from the armpit, slouching over the hem. */
const folds = (p, { limb: { t } }, high) => {
  if (Math.abs(p[0]) > 0.2 && t > 0) crease(t * 0.27 / 0.045, p[2] * 7, (p[0] + p[1]) * 3, high * (0.35 + 0.9 * band(t, 0.72, 1.3, 0.2) + 1.1 * step(1.35, 1.75, t)));
  else { const ax = Math.abs(p[0]); crease((ax * 0.75 - (p[1] - 1.2) * 0.66) / 0.055 + (p[0] > 0 ? 40 : 0), p[1] * 3, p[2] * 3, high * 0.85 * step(1.42, 1.25, p[1]) * step(1.0, 1.1, p[1]) * step(0.015, 0.08, ax)); crease((p[1] - ax * 0.75) / 0.055, p[0] * 5, p[2] * 5, high * 0.9 * step(1.1, 0.98, p[1])); }
};
/** On trousers: drawn from the crotch to the knee, broken behind it, stacked on the boot. */
const breaks = (p, { limb: { t } }, high) => { const back = step(0.05, -0.04, p[2]); crease(t * 0.4 / 0.055, p[0] * 6, p[2] * 6, high * (0.2 + (0.35 + 0.75 * back) * band(t, 0.8, 1.25, 0.16) + 1.1 * step(1.45, 1.8, t))); crease((Math.abs(p[0]) * 1.1 + p[1] * 0.55) / 0.05, p[2] * 5, p[1] * 2, high * 0.7 * band(t, 0.05, 0.75, 0.15)); };
const PAINT = {
  hoodie(u, v, p, q) {
    const X = (u - 0.5) * M, front = v > 0.4 && v < 0.8 && Math.abs(X) < 0.27; c.rough = 0.97; c.r *= 0.965 + 0.07 * noise(u * 900, v * 900); // marl
    c.rib = q.rib > 0.5 ? 1 : 0; if (q.hood > 0.98) return; if (q.rib < 0.4) folds(p, q, 0.0055);
    if (front) { // the pouch: straight top, mouths cut on the slant, bottom sewn into the rib
      const Y = (v - 0.605) * M, half = 0.128 + 0.052 * clamp((Y - 0.03) / 0.15), d = Math.min(half - Math.abs(X), Y); if (q.rib < 0.4) { sewn(d, Math.abs(X) > half - 0.01 ? Y : X, 0.003, 0.18); const mouth = step(0.012, 0, Math.abs(d)) * step(0.02, 0.05, Y) * step(0.6, 1, Math.abs(X) / half); dim(mouth, 0.18); }
      dye(3, ridge(X - 0.1, (0.725 - v) * M, 0.024)); if (Math.abs(X) < 0.05 && v < 0.5) for (const s of [1, -1]) { const e = Math.hypot(X - s * 0.025, (v - 0.47) * M); c.h += 0.0012 * line(e - 0.0045, 0.0014); if (e < 0.0032) dim(1, 0.7); }
    }
  },
  shell(u, v, p, q) {
    const X = (u - 0.5) * M, body = Math.abs(X) < 0.27 && v < 0.8, front = body && v > 0.4, Y = v * M; c.rough = 0.6; c.r *= 0.97 + 0.06 * noise(u * 60, v * 60);
    if (q.hood > 0.98) { dye(2, 1); return; }
    folds(p, q, 0.006);
    if (body) { const yoke = front ? 0.545 + 0.02 * Math.abs(X) / 0.2 : 0.285 - 0.015 * Math.abs(X) / 0.2, d = (front ? yoke - v : v - yoke) * M; sewn(d, X, 0.0008); if (!front) dye(3, line(d + 0.012, 0.0065)); // a pale line across the shoulders
      const flank = Math.abs(X) - 0.222 + 0.05 * step(0.05, 0.3, Math.abs(v - (front ? 0.76 : 0.04)) * M); dye(2, step(-0.001, 0.001, flank) * step(0.05, 0.047, d)); if (d < 0.045) sewn(flank, Y, 0.0008); } // and dark sides, which draw the waist in
    if (front) {
      const flap = 0.024 - Math.abs(X - 0.006); if (v > 0.47) { sewn(flap, Y, 0.0022, 0.3); zipper(X - 0.006, Y, 0.004); }
      for (const s of [1, -1]) { const d = seg(X, Y, s * 0.1, 0.665 * M, s * 0.165, 0.735 * M), r = seg(X, Y, s * 0.108, 0.673 * M, s * 0.158, 0.727 * M); sewn(0.012 - d, Y * 1.4, 0.0016); if (r < 0.007) zipper(r, Y * 1.4); }
      const chest = seg(X, Y, -0.1, 0.548 * M, -0.1, 0.6 * M); if (v > 0.5) { sewn(0.01 - chest, Y, 0.0014); if (chest < 0.006) zipper(X + 0.1, Y); } dye(3, ridge(X - 0.085, (0.575 - v) * M, 0.026));
    }
    if (!body) { const { t } = q.limb; if (Math.abs(p[0]) > 0.2) { const s = u < 0.5 ? u : 1 - u, inner = Math.abs(s - 0.143) * M - 0.158 + 0.05 * t; dye(2, step(-0.001, 0.001, inner)); sewn(inner, t * 0.25, 0.0008); dye(2, step(1.72, 1.722, t)); dye(3, line((t - 1.69) * 0.25, 0.005)); dye(2, step(1.86, 1.862, t)); sewn((t - 1.862) * 0.25, u * M, 0.001); const tab = box(u < 0.5 ? u * M : (1 - u) * M, t * 0.25, 0.27, 0.485, 0.036, 0.012, 0.004); sewn(tab, u * M, 0.0022); dye(2, step(0, 0.001, tab)); } }
    if (body) { const d = q.hemY - 0.052; dye(2, step(0.001, -0.001, d)); sewn(-d, X, 0.001); dye(3, line(d - 0.009, 0.0055)); } // a dark hem under a pale line: the jacket is seen to end at the hip
  },
  baggy(u, v, p, q) {
    const s = u < 0.5 ? u : 1 - u, X = (s - 0.143) * 1.95, Y = v * 2.3; c.rough = 0.95; c.r *= (0.94 + 0.12 * noise(u * 45, v * 45)) * (0.975 + 0.05 * noise(u * 700, v * 500));
    breaks(p, q, 0.007); const guard = seg(Math.abs(X), Y, 0.23, 0.7, 0.23, 1.0); c.r *= 1 - 0.45 * step(0.09, 0.088, guard); sewn(0.089 - guard, Y, 0.0014); // the inside of the calf is reinforced where the edges cut
    const piping = 0.013 - Math.abs(X + 0.05 - 0.05 * band(Y, 0.5, 0.75, 0.12)); dye(2, step(-0.0008, 0.0008, piping)); sewn(piping, Y, 0.0006); // a stripe down the leg that bends with the knee
    sewn(X, Y, 0.0006, 0.35); if (Y > 0.2) { const pocket = box(X, Y, 0.0, 0.335, 0.088, 0.095, 0.012), flap = box(X, Y, 0.0, 0.262, 0.094, 0.03, 0.006); sewn(pocket, X + Y, 0.0032, 0.35); sewn(flap, X, 0.0022, 0.35); if (pocket > 0) { sewn(X - 0.018, Y, 0.0008); sewn(-X - 0.018, Y, 0.0008); } for (const b of [0.06, -0.06]) { const e = Math.hypot(X - b, Y - 0.272); c.h += 0.0018 * step(0.0075, 0.006, e); if (e < 0.0065) { dim(1, 0.35); c.rough = 0.4; } } }
    const knee = box(X, Y, 0.128, 0.6, 0.072, 0.125, 0.01); sewn(knee, X + Y, 0.0018, 0.35); c.r *= 1 + 0.12 * step(0, 0.05, knee) * noise(u * 30, v * 30 + 5); // worn at the knee
    if (q.hem < 0.034) sewn(q.hem - 0.026, X, 0.0005, 0.35); c.r *= 1 - 0.25 * step(0.05, 0.0, q.hem) * noise(u * 120, v * 40);
  },
  straight(u, v, p, q) {
    const s = u < 0.5 ? u : 1 - u, X = (s - 0.143) * 1.95, Y = v * 2.3; c.rough = 0.66; c.r *= 0.96 + 0.08 * noise(u * 45, v * 45); breaks(p, q, 0.0045);
    const vent = Y > 0.24 && Y < 0.62 ? Math.abs(X) : seg(X, Y, 0, 0.24, 0, 0.62); sewn(0.011 - vent, Y, 0.0012); if (vent < 0.007) zipper(X, Y); if (Y >= 0.62) sewn(X, Y, 0.0005);
    const knee = box(X, Y, 0.128, 0.6, 0.078, 0.13, 0.012); sewn(knee, X + Y, 0.0014); c.r *= 1 + 0.16 * step(0, 0.003, knee);
    const thigh = box(X, Y, 0.105, 0.27, 0.06, 0.008, 0.006); if (thigh > -0.004) sewn(thigh, X, 0.0015); if (thigh > 0.001) zipper(Y - 0.27, X);
    if (q.hem < 0.14) sewn(0.12 - q.hem, X, 0.001); c.r *= 1 - 0.3 * step(0.121, 0.119, q.hem); c.rough = mix(c.rough, 0.5, step(0.121, 0.119, q.hem));
  },
};
for (const [pair, X0] of [[['hoodie', 'baggy'], 0], [['shell', 'straight'], 1024]]) {
  const leaf = new Leaf(1024, 1024), { W, H } = leaf;
  for (const [no, k] of pair.entries()) {
    const { m, N, wide } = fine[k], F = frames(leaf, G[k].list, G[k].tris), T = m.T, C = m.C, P = m.P, X = m.U.map((x) => x * W), n = [0, 0, 0], out = [0, 0, 0], isTop = !no;
    const ends = new Float32Array(P.length / 3), cave = new Float32Array(P.length / 3), light = new Float32Array(P.length / 3); for (let i = 0; i < cave.length; i++) { const o = i * 3; cave[i] = (wide[o] - P[o]) * N[o] + (wide[o + 1] - P[o + 1]) * N[o + 1] + (wide[o + 2] - P[o + 2]) * N[o + 2]; ends[i] = P[o + 1] - (k === 'shell' ? hemAt(m, P[o], P[o + 2]) : 0); light[i] = sky(around[k], P[o], P[o + 1], P[o + 2], N[o], N[o + 1], N[o + 2]); } soften(light, m.T, 8);
    raster(C, X, W, H, (i, a, b, g, t) => {
      const e = [T[t] * 3, T[t + 1] * 3, T[t + 2] * 3], L = (A) => A[T[t]] * a + A[T[t + 1]] * b + A[T[t + 2]] * g, p = [0, 1, 2].map((q) => P[e[0] + q] * a + P[e[1] + q] * b + P[e[2] + q] * g); for (let q = 0; q < 3; q++) n[q] = N[e[0] + q] * a + N[e[1] + q] * b + N[e[2] + q] * g;
      const u = (i % W + 0.5) / W, v = (Math.floor(i / W) + 0.5) / H; inFrame(F, i, n, out); const limb = isTop ? (Math.abs(p[0]) > 0.2 ? place(p[0], p[1], p[2], true) : { t: 0 }) : place(p[0], p[1], p[2]);
      const cav = L(cave), occ = L(light); c.r = 1; c.g = c.b = 0; c.rough = 0.8; c.h = 0; c.rib = 0;
      PAINT[k](u, v, p, { rib: isTop ? L(m.rib) : 0, hood: isTop ? L(m.hood) : 0, limb, hemY: isTop ? L(ends) : 1, hem: isTop ? 1 : (0.424 - v) * 2.3 });
      const shade = c.r * (0.6 + 0.4 * occ) * clamp(1 - cav * (cav > 0 ? 42 : 20), 0.5, 1.18); leaf.col[i * 3] = shade * 0.5; leaf.col[i * 3 + 1] = c.g; leaf.col[i * 3 + 2] = c.b; leaf.rough[i] = c.rough; leaf.rib[i] = c.rib; leaf.high[i] = c.h; leaf.part[i] = no + 1; for (let q = 0; q < 3; q++) leaf.n[i * 3 + q] = out[q];
    });
    seams(leaf, m, no + 1);
  }
  leaf.relief().into(sheet, X0, 0);
}
/** How low a top hangs in the direction of (x, z) from the middle: the cloth settles unevenly, and a band along its edge should follow it. */
function hemAt(m, x, z) {
  m.lows ||= (() => { const l = new Float32Array(48).fill(9); for (let i = 0; i < m.P.length; i += 3) if (Math.abs(m.P[i]) < 0.3 && m.P[i + 1] < 1) { const a = Math.floor((Math.atan2(m.P[i], m.P[i + 2]) / TAU + 1) * 48) % 48; l[a] = Math.min(l[a], m.P[i + 1]); } for (let q = 0; q < 4; q++) l.set(l.map((y, i) => (l[(i + 47) % 48] + 2 * y + l[(i + 1) % 48]) / 4)); return l; })();
  const a = (Math.atan2(x, z) / TAU + 1) * 48, i = Math.floor(a); return mix(m.lows[i % 48], m.lows[(i + 1) % 48], a - i);
}
/** Even a value out over neighbouring points. */
function soften(v, T, rounds) { for (let k = 0; k < rounds; k++) { const s = new Float32Array(v.length), n = new Float32Array(v.length); for (let t = 0; t < T.length; t += 3) for (let e = 0; e < 3; e++) { const a = T[t + e], b = T[t + (e + 1) % 3]; s[a] += v[b]; s[b] += v[a]; n[a]++; n[b]++; } for (let i = 0; i < v.length; i++) if (n[i]) v[i] = mix(v[i], s[i] / n[i], 0.6); } }

/** Where two pieces of the pattern are sewn together. */
function seams(leaf, m, id) {
  const { W, H } = leaf, at = new Map(), T = m.low.T, C = m.low.C, R = 7; for (let t = 0; t < T.length; t += 3) for (let k = 0; k < 3; k++) { const a = T[t + k], b = T[t + (k + 1) % 3], key = a < b ? `${a},${b}` : `${b},${a}`; if (!at.has(key)) at.set(key, []); at.get(key).push(a < b ? [C[t + k], C[t + (k + 1) % 3]] : [C[t + (k + 1) % 3], C[t + k]]); }
  for (const [p, q] of at.values()) { if (!q || (p[0] === q[0] && p[1] === q[1])) continue; for (const [a, b] of [p, q]) { const x0 = m.U[a * 2] * W, y0 = m.U[a * 2 + 1] * H, x1 = m.U[b * 2] * W, y1 = m.U[b * 2 + 1] * H; for (let y = Math.max(0, Math.floor(Math.min(y0, y1) - R)); y <= Math.min(H - 1, Math.max(y0, y1) + R); y++) for (let x = Math.max(0, Math.floor(Math.min(x0, x1) - R)); x <= Math.min(W - 1, Math.max(x0, x1) + R); x++) { const i = y * W + x; if (leaf.part[i] !== id) continue; const d = seg(x + 0.5, y + 0.5, x0, y0, x1, y1), k = 1 - step(0.6, 2.6, d); leaf.high[i] = Math.min(leaf.high[i], -0.0009 * k); leaf.col[i * 3] = Math.min(leaf.col[i * 3], 0.5 * (1 - 0.42 * k)); } } }
}

// ---------------------------------------------------------------- the head: skin, eyes, brows and lips as they were modelled, a week without a razor and a winter outdoors
const lin = (x) => ((x /= 255) <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4), read = (t, u, v, k) => { const x = clamp(u * t.w - 0.5, 0, t.w - 1.001), y = clamp(v * t.h - 0.5, 0, t.h - 1.001), i = x | 0, j = y | 0, a = x - i, b = y - j, at = (p, q) => t.d[(q * t.w + p) * t.n + k]; return mix(mix(at(i, j), at(i + 1, j), a), mix(at(i, j + 1), at(i + 1, j + 1), a), b); };
const mesh = (corners) => { const at = new Map(), list = [], tris = []; for (let i = 0; i < corners.length; i += 3) { const t = [0, 1, 2].map((k) => { const s = corners[i + k], key = [...s.p, ...s.n, ...s.uv].map((x) => x.toFixed(4)).join(); let j = at.get(key); if (j === undefined) { at.set(key, (j = list.length)); list.push({ p: new V(...s.p), n: new V(...s.n), uv: [...s.uv], w: { ...s.w } }); } return j; }); if (new Set(t).size === 3) tris.push(t); } return { list, tris }; };
{
  const { list, tris } = mesh(face.corners.filter((q) => q.mat === 'head')), C = tris.flat(), leaf = new Leaf(1024, 1024), { W, H } = leaf, map = tga('m011_head_color.tga'), nrm = tga('m011_head_normal.tga'), eye = list.map((q) => (q.w[B._EyeL] || 0) + (q.w[B._EyeR] || 0)); list.forEach((q) => { q.uv = [q.uv[0] * 1024, q.uv[1] * 1024]; }); frames(leaf, list, tris);
  raster(C, list.flatMap((q) => q.uv.map((x) => x * SS)), W, H, (i, a, b, g, t) => {
    const q = [list[C[t]], list[C[t + 1]], list[C[t + 2]]], P = new V().addScaledVector(q[0].p, a).addScaledVector(q[1].p, b).addScaledVector(q[2].p, g), u = (i % W + 0.5) / W, v = (Math.floor(i / W) + 0.5) / H, E = eye[C[t]] * a + eye[C[t + 1]] * b + eye[C[t + 2]] * g; let [r, G2, B2] = [0, 1, 2].map((k) => lin(read(map, u, v, k))); if (E < 0.5 && P.z > -0.2) { const k = step(1.545, 1.52, P.y); r = mix(r, 0.52, k); G2 = mix(G2, 0.27, k); B2 = mix(B2, 0.17, k); } // no necklace
    const ax = Math.abs(P.x), light = 0.3 * r + 0.59 * G2 + 0.11 * B2; let rough = 0.52;
    if (E > 0.5) rough = 0.12; else {
      const skin = step(0.05, 0.12, light), lips = step(0.034, 0.024, ax) * band(P.y, 1.598, 1.627, 0.004) * step(0.118, 0.126, P.z);
      // the beard: chin, jaw and upper lip, thinning up the cheek
      const upTo = 1.622 + 0.05 * step(0.045, 0.085, ax) + 0.012 * step(0.03, 0.0, ax) , beard = step(upTo + 0.012, upTo - 0.012, P.y) * step(1.535, 1.575, P.y + 0.3 * Math.max(0, 0.05 - P.z)) * step(0.0, 0.03, P.z - 0.0) * (1 - lips), grain = noise(u * 620, v * 620) * 0.6 + noise(u * 1100, v * 1100) * 0.4, k = beard * skin * (0.42 + 0.26 * step(0.35, 0.7, grain));
      const tan = skin * step(1.5, 1.6, P.y), warm = tan * (0.5 * Math.exp(-((ax - 0.045) ** 2 + (P.y - 1.655) ** 2) / 0.0005) + 0.7 * Math.exp(-(ax ** 2 + (P.y - 1.655) ** 2) / 0.0002)); r *= 1 - 0.06 * tan; G2 *= 1 - 0.13 * tan - 0.1 * warm; B2 *= 1 - 0.2 * tan - 0.1 * warm;
      r = mix(r, 0.075, k); G2 = mix(G2, 0.045, k); B2 = mix(B2, 0.028, k); rough = mix(mix(0.5, 0.62, k), 0.34, lips) + 0.08 * (noise(u * 260, v * 260) - 0.5); if (P.y > 1.6 && P.z > 0.11 && ax < 0.02) rough -= 0.05; if (light < 0.05) rough = 0.62;
    }
    leaf.col[i * 3] = r; leaf.col[i * 3 + 1] = G2; leaf.col[i * 3 + 2] = B2; leaf.rough[i] = rough; leaf.part[i] = 1; leaf.n[i * 3] = (read(nrm, u, v, 0) / 127.5 - 1); leaf.n[i * 3 + 1] = -(read(nrm, u, v, 1) / 127.5 - 1); leaf.n[i * 3 + 2] = 1;
  }); leaf.into(sheet, 0, 1024); put('head', list, tris, { y: 1024, mat: [DYE.none, CLOTH.skin, 255, 60] });
}

// ---------------------------------------------------------------- hats and everything else that is modelled here
const sheetD = new Leaf(1024, 1024), later = []; // painted together once all of it is on the page
/** (nu+1) x (nv+1) points of a surface: f(u, v) -> { p, at: [x, y] on the page, w } . */
function grid(nu, nv, f, { w = { [B.Head]: 1 }, flip = false } = {}) {
  const list = [], tris = []; for (let j = 0; j <= nv; j++) for (let i = 0; i <= nu; i++) { const r = f(i / nu, j / nv); list.push({ p: r.p, n: new V(), uv: r.at, w: r.w || w, st: r.st || [i / nu, j / nv], mat: r.mat }); }
  for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) { const a = j * (nu + 1) + i, b = a + 1, d = a + nu + 1, e = d + 1; for (const q of [[a, d, b], [b, d, e]]) { const t = flip ? [q[0], q[2], q[1]] : q; if (new V().subVectors(list[t[1]].p, list[t[0]].p).cross(new V().subVectors(list[t[2]].p, list[t[0]].p)).lengthSq() > 1e-15) tris.push(t); } }
  return round({ list, tris });
}
function round({ list, tris }) { const at = new Map(), k = (p) => p.toArray().map((x) => Math.round(x * 5e3)).join(); for (const [a, b, d] of tris) { const N = new V().subVectors(list[b].p, list[a].p).cross(new V().subVectors(list[d].p, list[a].p)); for (const i of [a, b, d]) { const s = k(list[i].p); at.set(s, (at.get(s) || new V()).add(N)); } } for (const q of list) q.n = (at.get(k(q.p)) || new V(0, 1, 0)).clone().normalize(); return { list, tris }; }
const page = (part, { list, tris }, mat, paint) => { later.push({ list, tris, paint, dyed: mat[0] > 0 }); return put(part, list, tris, { x: 1024, y: 1024, mat }); };
const wrap = (t) => Math.abs(Math.atan2(Math.sin(t), Math.cos(t))), shellOf = (rx, front, back, up, down, mid, zc) => (th, y, off = 0) => { const s = clamp((y - mid) / (y > mid ? up : down), -1, 1), r = (1 - Math.abs(s) ** 2.15) ** 0.5, C = Math.cos(th), N = Math.sin(th), q = (Math.abs(N / (rx + off)) ** 2.25 + Math.abs(C / ((C > 0 ? front : back) + off)) ** 2.25) ** (-1 / 2.25); return new V(N * q * r, y, zc + C * q * r); };
const hard = shellOf(0.113, 0.139, 0.137, 0.15, 0.2, 1.712, 0.01), soft = shellOf(0.101, 0.124, 0.115, 0.14, 0.2, 1.71, 0.01);

// beanie: ribbed, cuffed once, worn high over the ears and slack at the crown
const hem = (th) => { const a = wrap(th); return mix(mix(1.738, 1.692, step(0.45, 1.5, a)), 1.655, step(1.7, 3, a)); }, CUFF = 0.056, SHARE = 6;
const knit = (u, v, wales, rows) => { const x = u * wales, a = x - Math.floor(x), y = v * rows, purl = Math.floor(x) % 3 === 2, b = y - Math.floor(y) + (a < 0.5 ? a : 1 - a) * 1.0, e = b - Math.floor(b), leg = Math.abs(a - 0.5); return purl ? -0.0011 + 0.0003 * Math.sin(y * TAU) : 0.0011 * Math.sqrt(Math.max(0, 1 - (leg / 0.5) ** 2)) * (0.55 + 0.45 * Math.sin(Math.PI * e)) - 0.0005 * step(0.07, 0, leg); };
const knitted = (rows, wales = 24) => (s, t) => { c.h = knit(s * SHARE % 1, t, wales, rows); c.r = 0.92 + 95 * c.h + 0.06 * noise(s * 700 % 116, t * 300); c.rough = 0.95; };
{
  const X = (u, k) => 512 + (u * SHARE - k) * 510 + 1, mat = [DYE.hat, CLOTH.plain, 0, 0];
  for (let k = 0; k < SHARE; k++) { // the pattern is drawn once and used all the way round
    const at = (u, y0, y1, v) => [X(u, k), mix(y0, y1, v)], U = (a) => (k + a) / SHARE, th = (u) => u * TAU + 0.3;
    page('beanie', grid(12, 13, (a, v) => { const u = U(a), T = th(u), y0 = hem(T) + CUFF * 0.55, back = Math.cos(T) < 0 ? -Math.cos(T) : 0, rise = Math.sin(v * Math.PI / 2), top = 1.852, y = y0 + (top - y0) * rise, slack = step(0.12, 0.5, v) * step(1, 0.72, v), q = soft(T, Math.min(y, 1.8), 0.013 + 0.005 * slack * Math.sin(T * 5 + 1.3) + 0.012 * slack * back), r = Math.cos(v * Math.PI / 2) ** 0.72, base = soft(T, y0, 0.013);
      const p = new V(mix(q.x, base.x, step(0.25, 0.6, v)) * (v < 0.2 ? 1 : r / Math.cos(0.1 * Math.PI) ** 0.72), y - 0.012 * back * v, 0); p.z = 0.01 + (mix(q.z, base.z, step(0.25, 0.6, v)) - 0.01) * (v < 0.2 ? 1 : r / Math.cos(0.1 * Math.PI) ** 0.72) - 0.022 * v * v; p.addScaledVector(new V(Math.sin(T), 0, Math.cos(T)), 0.0035 * Math.sin(T * 7) * step(0.35, 0.7, v) * step(1, 0.85, v)); p.y += 0.004 * Math.sin(T * 3 + 2) * step(0.3, 0.8, v) * step(1, 0.9, v); return { p, at: at(u, 130, 345, v), st: [u, v] }; }, { flip: true }), mat, (s, t) => { knitted(26)(s, t); c.r *= 0.72 + 0.28 * step(0, 0.14, t); });
    const EDGE = [[-0.004, -0.004], [-0.002, 0.0055], [0.012, 0.0125], [0.03, 0.0175], [0.046, 0.0195], [0.054, 0.018], [0.052, 0.008]];
    page('beanie', grid(12, 6, (a, v) => { const u = U(a), T = th(u), [y, o] = EDGE[Math.round(v * 6)]; return { p: soft(T, Math.min(hem(T) + y, 1.83), o + 0.0012 * Math.sin(T * 4)), at: at(u, 10, 125, v), st: [u, v] }; }, { flip: true }), mat, knitted(13));
  }
  const L = 0.62; page('beanie', grid(4, 3, (a, v) => { const T = L + (a - 0.5) * 0.34; return { p: soft(T, hem(T) + 0.013 + v * 0.026, 0.0225), at: [520 + a * 80, 404 - v * 48], st: [a, v] }; }, { flip: true }), mat, (s, t) => { dye(3, 1); c.rough = 0.8; const e = Math.min(s * 0.042, (1 - s) * 0.042, t * 0.026, (1 - t) * 0.026); sewn(e - 0.0008, s + t, 0.0006); dye(2, ridge((s - 0.5) * 0.042, (t - 0.2) * 0.026, 0.017)); }); // a woven label
}
// helmet: a fitted shell that drops over the ears and the nape, open at the face
{
  const brim = (th) => { const a = wrap(th); return mix(mix(1.75, 1.625, step(0.85, 1.32, a)), 1.63, step(1.9, 2.7, a)); }, spot = (th, y) => { const f = clamp((1.875 - y) / 0.26) ** 0.62 * 156; return [512 + 180 + Math.sin(th) * f, 380 + 170 + Math.cos(th) * f]; }, mat = [DYE.hat, CLOTH.plain, 0, 0];
  page('helmet', grid(56, 17, (a, b) => { const th = -a * TAU, lo = brim(th), top = 1.862; if (b > 0.94) return { p: hard(th, lo + 0.002, -0.017), at: spot(th, 1.6), st: [0, 0] }; const t = Math.min(1, b / 0.88), y = top - (top - lo) * (1 - Math.cos(t * Math.PI / 2)) ** 0.93 - (b > 0.88 ? 0.003 : 0), p = hard(th, y, b > 0.88 ? -0.004 : 0); p.z += step(0.95, 0.2, wrap(th)) * step(0.72, 1, t) * 0.011; return { p, at: spot(th, y), st: [th, y] }; }, { flip: true }), mat, (s, t, p, n) => {
    const ax = Math.abs(p.x), th = Math.atan2(p.x, p.z - 0.01), lo = brim(th); c.rough = 0.42; dye(2, step(-0.002, 0.002, 1.7 + p.z * 0.06 - p.y)); c.h -= 0.001 * line(1.7 + p.z * 0.06 - p.y, 0.0016); const spine = line(p.x, 0.018) * step(1.78, 1.79, p.y); c.h += 0.0012 * spine; dim(line(ax - 0.0205, 0.0015) * step(1.78, 1.79, p.y), 0.5);
    if (p.y > 1.78) for (const [x, z, l] of [[0.045, 0.045, 0.026], [0.046, -0.03, 0.03], [0.074, 0.01, 0.024]]) { const d = Math.hypot(ax - x, Math.max(0, Math.abs(p.z - z) - l)); dim(step(0.0085, 0.0065, d), 0.93); c.h -= 0.006 * step(0.0085, 0.0065, d); } if (n.y < -0.35 || p.y < lo + 0.005) dim(1, 0.92); });
}
// goggles hang from the head on a joint of their own (they go up on the hat), so they are a mesh of their own
const gog = (a, b, off) => { const th = a * 1.12, notch = 0.019 * Math.exp(-((a / 0.2) ** 2)) * (b < 0 ? -b : 0), y = 1.694 + b * 0.044 + notch - Math.abs(a) ** 3 * 0.004; return new V(Math.sin(th) * (0.098 + off), y, 0.036 + Math.cos(th) * (0.103 + off) - b * b * 0.006); }, oval = (t, s) => { const C = Math.cos(t), q = Math.sin(t), r = (Math.abs(C) ** 3 + Math.abs(q) ** 3) ** (-1 / 3); return [C * r * s, q * r * s]; };
const FRAME = [[1.13, -0.018], [1.13, -0.004], [1.11, 0.008], [1.06, 0.0135], [1.0, 0.0125], [0.95, 0.0085], [0.93, 0.002]], black = [DYE.none, CLOTH.plain, 0, 0], own = [DYE.hat, CLOTH.plain, 0, 0], tint = (r, g, b) => { c.r = r; c.g = g; c.b = b; };
page('frame', grid(52, 6, (u, w) => { const [s, off] = FRAME[Math.round(w * 6)]; return { p: gog(...oval(-u * TAU, s), off), at: [890 + u * 125, 400 + w * 40] }; }), black, (s, t) => { tint(0.02, 0.021, 0.024); c.rough = t < 0.3 ? 0.95 : 0.42; c.h -= 0.0012 * line(t - 0.68, 0.03, 0.02); });
const lens = grid(48, 6, (u, w) => { const s = 0.95 * (1 - w); return { p: gog(...oval(-u * TAU, s), 0.0075 + 0.0062 * (1 - s * s)), at: [1000, 1000] }; });
for (const [name, on, off] of [['strapSoft', soft, 0.0225], ['strapHard', hard, 0.004]]) page(name, grid(44, 3, (u, w) => { const th = 1.2 + u * (TAU - 2.4), e = w === 0 || w === 1 ? -0.0015 : 0, p = on(th, 1.71 + Math.cos(th) * 0.004 + (0.5 - w) * 0.037, off + e), near = step(1.75, 1.2, wrap(th)); p.lerp(gog(Math.sign(Math.sin(th)) * 1.12, (0.5 - w) * 0.84, 0.002), near); return { p, at: [890 + u * 125, 450 + w * 34] }; }), own, (s, t) => { dye(2, 1); dye(3, band(t, 0.32, 0.68, 0.03) * (0.5 + 0.5 * Math.sign(Math.sin(s * 60)))); c.rough = 0.85; c.h += 0.0003 * Math.sin(t * 90); });

// hair: strands on cards, cut off where a hat sits
{
  const { list, tris } = mesh(face.corners.filter((q) => q.mat === 'opacity')), map = tga('m011_opacity_color.tga'), leaf = new Leaf(512, 512), { W, H } = leaf; leaf.alpha = new Float32Array(W * H).fill(1); list.forEach((q) => { q.uv = [clamp(q.uv[0]) * 512, clamp(q.uv[1]) * 512]; q.w = { [B.Head]: 1 }; });
  for (let i = 0; i < W * H; i++) { const u = (i % W + 0.5) / W, v = (Math.floor(i / W) + 0.5) / H; leaf.part[i] = 1; for (let k = 0; k < 3; k++) leaf.col[i * 3 + k] = lin(read(map, u, v, k)) * [0.92, 0.86, 0.8][k]; leaf.alpha[i] = map.n > 3 ? read(map, u, v, 3) / 255 : 1; leaf.rough[i] = 0.62; leaf.n[i * 3 + 2] = 1; }
  leaf.into(sheet, 1024, 1024);
  const under = tris.filter((t) => t.reduce((s, i) => s + list[i].p.y - hem(Math.atan2(list[i].p.x, list[i].p.z - 0.01)), 0) < 0.03), tucked = list.map((q) => { const th = Math.atan2(q.p.x, q.p.z - 0.01), k = step(-0.022, 0.0, q.p.y - hem(th)), s = soft(th, Math.min(q.p.y, 1.8), 0.001), r = Math.hypot(q.p.x, q.p.z - 0.01), l = Math.min(1, Math.hypot(s.x, s.z - 0.01) / r); return { ...q, n: new V(q.p.x, (q.p.y - 1.66) * 0.7, q.p.z - 0.01).normalize(), /* cards shine like the head they lie on, not like cards */ p: new V(mix(q.p.x, q.p.x * l, k), q.p.y, mix(q.p.z, 0.01 + (q.p.z - 0.01) * l, k)) }; });
  put('hair', tucked, under, { x: 1024, y: 1024, mat: [DYE.none, CLOTH.skin, 128, 0] });
}

// gloves and boots from the fireman's outfit, repainted
{
  const hands = pick(worker.corners, (m, [u, v], t) => t[0].mat === 'body' && v > 0.868 && (u < 0.215 || u > 0.785)), feet = pick(worker.corners, (m, [u, v], t) => t[0].mat === 'body' && v > 0.72 && ((u > 0.2 && u < 0.395) || (u > 0.605 && u < 0.8)) && m[1] < 0.42 && Math.abs(m[0]) < 0.35);
  const A = restP[B.LeftArm], D = restP[B.LeftHand].clone().sub(A), L = D.length(); D.normalize(); const arm = (p) => new V(Math.abs(p.x), p.y, p.z).sub(A).dot(D) / L, unit = (t) => { t.list.forEach((q) => { q.st = [0, 0]; }); return t; };
  const g = unit(mesh(hands)); g.list.forEach((q) => { const u = q.uv[0] > 0.5 ? 1 - q.uv[0] : q.uv[0]; q.uv = [8 + u / 0.215 * 430, 520 + (q.uv[1] - 0.868) / 0.132 * 262]; const t = arm(q.p); if (t < 1.02) q.p.addScaledVector(q.n, -0.012 * step(1.02, 0.96, t)); });
  page('gloves', g, [DYE.none, CLOTH.leather, 0, 90], (s, t, p, n) => { const back = n.x * Math.sign(p.x) + n.y * 0.3, k = arm(p), l = 0.8 + 0.35 * noise(p.x * 60, p.y * 60, p.z * 60); tint(0.2 * l, 0.098 * l, 0.04 * l); c.rough = 0.58; const dark = step(0.12, 0.02, back); c.r = mix(c.r, 0.105, dark); c.g = mix(c.g, 0.055, dark); c.b = mix(c.b, 0.028, dark); c.h += 0.0008 * line(back - 0.08, 0.05, 0.03); if (k < 1.05) { tint(0.022, 0.023, 0.025); c.rough = 0.9; } });
  const f = unit(mesh(feet)); f.list.forEach((q) => { const u = q.uv[0] > 0.5 ? 1 - q.uv[0] : q.uv[0]; q.uv = [450 + (u - 0.2) / 0.2 * 300, 722 + (q.uv[1] - 0.72) / 0.28 * 296]; if (q.p.y > 0.05 && q.p.y < 0.13) q.p.addScaledVector(q.n, 0.004); });
  page('boots', f, [DYE.none, CLOTH.leather, 0, 90], (s, t, p) => { const foot = restP[p.x > 0 ? B.LeftFoot : B.RightFoot], x = Math.abs(p.x) - foot.clone().setX(Math.abs(foot.x)).x - 0.25 * (p.z - foot.z), front = step(0.0, 0.05, p.z - foot.z), l = 0.85 + 0.3 * noise(p.x * 50, p.y * 50, p.z * 50); tint(0.16 * l, 0.095 * l, 0.05 * l); c.rough = 0.62; if (p.y < 0.045) { tint(0.03, 0.028, 0.026); c.rough = 0.8; c.h += 0.0025 * step(0.045, 0.043, p.y) + 0.0015 * Math.sin((p.z + Math.abs(p.x)) * 420); } else if (front > 0.3 && Math.abs(x) < 0.02) { tint(0.05, 0.035, 0.024); const row = Math.sin((p.y + p.z) * 300); if (row > 0.55) { tint(0.42, 0.33, 0.2); c.h += 0.002; } } c.h -= 0.001 * line(p.y - 0.05, 0.0016); });
}

// Knitted hem and cuffs, and the shell's tabs, are rings of their own: the loose cloth above falls over them.
{
  const hips = new Body(); hips.add(G.baggy.P, G.baggy.T); hips.add(G.straight.P, G.straight.T); const near = (k, p) => { const { m } = fine[k]; let best = 9, at = 0; for (let i = 0; i < m.P.length / 3; i += 3) { const d = (m.P[i * 3] - p.x) ** 2 + (m.P[i * 3 + 1] - p.y) ** 2 + (m.P[i * 3 + 2] - p.z) ** 2; if (d < best) { best = d; at = i; } } const w = {}; m.W[at].forEach((x, b) => { if (x > 1e-3) w[b] = x; }); return w; };
  const N = 72, Z = 0.005, far = Array.from({ length: N }, (_, i) => { const a = i / N * TAU; let most = 0; for (const y of [0.816, 0.84, 0.87]) { let q = 0.3; while (q > 0.05 && hips.at(Math.sin(a) * q, y, Z + Math.cos(a) * q) > 0.008) q -= 0.002; most = Math.max(most, q); } return most; }); for (let q = 0; q < 6; q++) far.splice(0, N, ...far.map((x, i) => Math.max(x, (far[(i + N - 2) % N] + far[(i + 2) % N]) / 2)).map((x, i, l) => (l[(i + N - 1) % N] + 2 * x + l[(i + 1) % N]) / 4));
  const round = (a) => { const x = ((a / TAU) % 1 + 1) % 1 * N, i = x | 0; return mix(far[i % N], far[(i + 1) % N], x - i); }, strip = (u, y) => [512 + u * 510 + 1, mix(125, 10, y)], ring = (k, count, cols, rows, f, mat, at, flip, hold) => { for (let q = 0; q < count; q++) put(k, ...Object.values(grid(cols, rows, (u, v) => { const p = f((q + u) / count, v); return { p, w: hold ? hold(v) : near(k, p), at: at(u, v, q) }; }, { flip })), { x: 1024, y: 1024, mat }); };
  const HEM = [[0.893, 0.004], [0.871, 0.01], [0.841, 0.0125], [0.813, 0.008], [0.809, 0.001], [0.831, -0.004]], rib = [DYE.top, CLOTH.plain, 0, 0];
  ring('hoodie', 10, 5, 5, (u, v) => { const a = u * TAU, [y, o] = HEM[Math.round(v * 5)], q = round(a) + o; return new V(Math.sin(a) * q, y + 0.012 * step(0.3, 1, Math.cos(a)), Z + Math.cos(a) * q); }, rib, (u, v) => strip(u, Math.min(1, v * 1.2)));
  for (const s of [1, -1]) {
    const { d } = place(s * 0.6, 1, 0, true), side = new V(0, 0, 1).addScaledVector(d, -d.z).normalize(), up = new V().crossVectors(d, side), start = s > 0 ? restP[B.LeftHand] : restP[B.RightHand], frame = (p) => { const q = p.clone().sub(start); return [q.dot(d), q.dot(side), q.dot(up)]; }, at = (l, a, c, r) => start.clone().addScaledVector(d, l).addScaledVector(side, c[0] + Math.cos(a) * r[0]).addScaledVector(up, c[1] + Math.sin(a) * r[1]);
    const wrist = [...new Set(parts.gloves.flat())].map((i) => verts[i].p).filter((p) => p.x * s > 0).map(frame).filter((q) => q[0] > -0.04 && q[0] < 0.02), lo = [1, 2].map((e) => Math.min(...wrist.map((q) => q[e]))), hi = [1, 2].map((e) => Math.max(...wrist.map((q) => q[e]))), mid = lo.map((x, e) => (x + hi[e]) / 2), half = lo.map((x, e) => (hi[e] - x) / 2 + 0.004);
    const bend = (l) => { const h = 0.6 * step(-0.05, 0.016, l) + 0.25 * step(0.016, 0.032, l); return { [s > 0 ? B.LeftForeArm : B.RightForeArm]: 1 - h, [s > 0 ? B.LeftHand : B.RightHand]: h }; };
    // the glove's own cuff runs up inside the sleeve, so a bent wrist shows knit and not a gap
    page('gloves', grid(12, 4, (u, v) => { const l = mix(-0.012, 0.03, v); return { p: at(l, u * TAU, mid, half.map((x) => x - 0.007 - 0.012 * step(0.4, 0, v))), w: bend(l), at: [452 + u * 40, 530 + v * 70], st: [u, v] }; }, { flip: true }), [DYE.none, CLOTH.plain, 0, 0], (x) => { tint(0.022, 0.023, 0.025); c.rough = 0.95; c.h += 0.0006 * Math.sin(x * TAU * 12); });
    for (const [k, more] of [['hoodie', 0], ['shell', 0.004]]) {
      const own = [...new Set(parts[k].flat())].map((i) => verts[i]).filter((q) => q.p.x * s > 0.3 && q.uv[1] > (SLEEVE - 0.09) * 1024 && q.uv[1] <= SLEEVE * 1024 + 1 && q.mat[1] !== CLOTH.plain), last = own.map((q) => frame(q.p)[0]).sort((a, b) => a - b), end = last[(last.length * 0.7) | 0];
      // gathered into the cuff: the pattern says where round the wrist a point belongs, the cloth itself hangs too low to tell
      const low = own.filter((q) => q.uv[1] > (SLEEVE - 0.035) * 1024), us = low.map((q) => q.uv[0] % 1024), a0 = Math.min(...us), a1 = Math.max(...us), turn = (q, dir, off) => ((q.uv[0] % 1024 - a0) / (a1 - a0) * dir + off) * TAU, wide = half.map((h) => h + more + 0.003); let best = [9e9]; for (const dir of [1, -1]) for (let o = 0; o < 48; o++) { let e = 0; for (const q of low) e += at(end, turn(q, dir, o / 48), mid, wide).distanceToSquared(q.p); if (e < best[0]) best = [e, dir, o / 48]; }
      for (const q of own) { const k2 = step(SLEEVE - 0.045, SLEEVE - 0.004, q.uv[1] / 1024); if (!k2) continue; const a = turn(q, best[1], best[2]), to = at(end + 0.004, a, mid, wide), out = to.clone().sub(at(end + 0.004, 0, mid, [0, 0])).normalize(); q.p.lerp(to, k2); q.n.lerp(out, k2 * 0.8).normalize(); }
      const CUFF = [[end - 0.012, 0], [end + 0.012, 0.0045], [mix(end, 0.02, 0.6), 0.004], [0.016, 0.001], [0.02, -0.004], [0.002, -0.009]];
      ring(k, 2, 8, 5, (u, v) => { const [l, r] = CUFF[Math.round(v * 5)]; return at(l, u * TAU, mid, half.map((h) => h + more + r)); }, k === 'hoodie' ? rib : [DYE.top, CLOTH.ripstop, 0, 64], k === 'hoodie' ? (u, v) => strip(u, Math.min(1, v * 1.2)) : (u, v, q) => [780 + (q + u) * 50, 760 + v * 100], true, (v) => bend(CUFF[Math.round(v * 5)][0]));
    }
  }
  const tab = grid(1, 1, (u, v) => ({ p: new V(u, v, 0), at: [780 + u * 100, 760 + v * 100], st: [u, v] })); later.push({ ...tab, dyed: true, paint: (x, y) => { dye(2, 1); c.rough = 0.6; sewn(0.055 - Math.abs(y - 0.4) * 0.12, x, 0.0008); const t = box(x, y, 0.3, 0.34, 0.17, 0.17, 0.04); sewn(t * 0.1, x, 0.002); c.r *= 1 - 0.3 * step(0, 0.02, t); } });
}

// pack straps and drawstrings lie on whichever top is worn
const ray = (m, o, d) => { let best = Infinity, hit = null; const { P, T } = m, a = new V(), b = new V(), e = new V(), h = new V(), s = new V(); for (let t = 0; t < T.length; t += 3) { a.fromArray(P, T[t] * 3); if (a.distanceToSquared(o) > 1) continue; b.fromArray(P, T[t + 1] * 3).sub(a); e.fromArray(P, T[t + 2] * 3).sub(a); h.crossVectors(d, e); const det = b.dot(h); if (Math.abs(det) < 1e-14) continue; s.subVectors(o, a); const u = s.dot(h) / det; if (u < 0 || u > 1) continue; s.cross(b); const v = d.dot(s) / det; if (v < 0 || u + v > 1) continue; const l = e.dot(s) / det; if (l > 0 && l < best) { best = l; hit = T[t]; } } return hit === null ? null : { p: o.clone().addScaledVector(d, best), i: hit }; };
for (const k of ['hoodie', 'shell']) {
  const full = G[k], sewn = []; for (let t = 0; t < full.T.length; t += 3) if (full.hood[full.T[t]] < 0.02 && Math.abs(full.U[full.C[t] * 2] - 0.5) < 0.2) sewn.push(full.T[t], full.T[t + 1], full.T[t + 2]); const m = { P: fine[k].P, T: sewn }, W = G[k].W, bones = (i) => { const w = {}; W[i].forEach((x, b) => { if (x > 1e-3) w[b] = x; }); return w; };
  for (const s of [1, -1]) {
    const N = 17, lie = []; for (let j = 0; j <= N; j++) { const v = j / N, a = mix(-0.75, 1.62, Math.min(1, v / 0.42)), low = clamp((v - 0.42) / 0.58), x = s * mix(0.12, 0.1, step(0, 0.3, low)), round = s * mix(0.62, 1.75, step(0.4, 1, low)), chest = new V(0, mix(1.36, 1.1, low), 0.0); // over the shoulder from the back, then down the chest and in under the arm
      lie.push([-1, 1].map((e) => { const X = x + e * 0.0185, o = low > 0.4 ? chest.clone().add(new V(Math.sin(round) * 0.6 + Math.cos(round) * e * 0.0185, 0, Math.cos(round) * 0.6 - Math.sin(round) * e * 0.0185)) : low > 0 ? new V(X, mix(1.36, 1.1, low), 0.6) : new V(X, 1.36 + 0.6 * Math.cos(a), -0.01 + 0.6 * Math.sin(a)), d = low > 0.4 ? new V(-Math.sin(round), 0, -Math.cos(round)) : low > 0 ? new V(0, 0, -1) : new V(0, -Math.cos(a), -Math.sin(a)), h = ray(m, o, d); return h ? { p: h.p.addScaledVector(d, -0.007), w: bones(h.i), d } : null; })); }
    for (const r of lie) for (const e of [0, 1]) if (!r[e]) r[e] = r[1 - e]; const ok = lie.filter((r) => r[0]);
    for (let q = 0; q < 5; q++) for (let j = 1; j < ok.length - 1; j++) for (const e of [0, 1]) ok[j][e].p.lerp(ok[j - 1][e].p.clone().add(ok[j + 1][e].p).multiplyScalar(0.5), 0.5); // webbing is stiffer than the cloth under it
for (const r of ok) for (const { p, d } of r) { const h = ray(m, p.clone().addScaledVector(d, -0.35), d), over = h ? h.p.clone().sub(p).dot(d) : 1; if (over < 0.014) p.addScaledVector(d, over - 0.014); }
    page(k + 'Straps', grid(3, ok.length - 1, (u, v) => { const r = ok[Math.round(v * (ok.length - 1))], e = u < 0.5 ? 0 : 1, out = r[e].d.clone().negate(), p = r[0].p.clone().lerp(r[1].p, clamp(u * 1.0)); if (u === 0 || u === 1) p.addScaledVector(out, -0.008); return { p, w: r[e].w, at: [900 + u * 40, 560 + v * 440], st: [u, v] }; }), black, (x, y) => { tint(0.017, 0.018, 0.021); c.rough = 0.78; c.h += 0.0008 * band(x, 0.3, 0.7, 0.04) + 0.0002 * Math.sin(y * 900); if (band(y, 0.6, 0.63, 0.003) > 0.5) { tint(0.3, 0.29, 0.27); c.rough = 0.4; c.h += 0.002; } });
    if (k === 'hoodie') { const cord = []; for (let j = 0; j <= 8; j++) { const v = j / 8, h = ray(m, new V(s * (0.028 + 0.012 * v + 0.004 * Math.sin(v * 5 + s)), mix(1.462, s > 0 ? 1.3 : 1.318, v), 0.6), new V(0, 0, -1)); if (h) cord.push({ p: h.p.add(new V(0, 0, 0.005)), w: bones(h.i), v }); } const bone = s > 0 ? B._StringL : B._StringR;
      page('strings', grid(6, cord.length + 1, (u, v) => { const j = Math.min(cord.length - 1, Math.round(v * (cord.length + 1))), q = cord[j], end = Math.round(v * (cord.length + 1)) - cord.length + 1, r = end === 2 ? 0.0005 : j >= cord.length - 2 ? 0.0044 : 0.0031, a = u * TAU, sway = step(0, 0.35, q.v), w = { [bone]: sway }; for (const b in q.w) w[b] = (w[b] || 0) + q.w[b] * (1 - sway); return { p: q.p.clone().add(new V(Math.cos(a) * r, end > 0 ? -0.011 * end : 0, Math.sin(a) * r)), w, at: [970 + u * 24, 560 + v * 200], st: [u, v] }; }, { flip: true }), [DYE.top, CLOTH.plain, 0, 0], (x, y) => { dye(3, 1); c.r = 0.8 + 0.2 * Math.sin(y * 160 + x * TAU); c.h += 0.0005 * Math.sin(y * 160 + x * TAU); c.rough = 0.85; if (y > 0.78) { c.r = 0.35; c.rough = 0.35; } }); }
  }
}
// paint the page
for (const [no, { list, tris, paint, dyed }] of later.entries()) {
  frames(sheetD, list, tris); const C = tris.flat(); raster(C, list.flatMap((q) => q.uv.map((x) => x * SS)), sheetD.W, sheetD.H, (i, a, b, g, t) => { const q = [list[C[t]], list[C[t + 1]], list[C[t + 2]]], P = new V().addScaledVector(q[0].p, a).addScaledVector(q[1].p, b).addScaledVector(q[2].p, g), N = new V().addScaledVector(q[0].n, a).addScaledVector(q[1].n, b).addScaledVector(q[2].n, g).normalize();
    c.r = 1; c.g = c.b = 0; c.rough = 0.8; c.h = 0; c.rib = 0; paint(q[0].st[0] * a + q[1].st[0] * b + q[2].st[0] * g, q[0].st[1] * a + q[1].st[1] * b + q[2].st[1] * g, P, N); const k = dyed ? 0.5 : 1; sheetD.col[i * 3] = c.r * k; sheetD.col[i * 3 + 1] = c.g; sheetD.col[i * 3 + 2] = c.b; sheetD.rough[i] = c.rough; sheetD.high[i] = c.h; sheetD.n[i * 3] = sheetD.n[i * 3 + 1] = 0; sheetD.n[i * 3 + 2] = 1; sheetD.part[i] = (no % 250) + 1; });
}
sheetD.relief(); { const keep = sheet.col.slice(), kn = sheet.nrm.slice(), ko = sheet.orm.slice(); sheetD.into(sheet, 1024, 1024); for (let y = 0; y < 512; y++) for (let x = 0; x < 512; x++) { const i = (1024 + y) * S + 1024 + x; for (let e = 0; e < 4; e++) sheet.col[i * 4 + e] = keep[i * 4 + e]; for (let e = 0; e < 3; e++) { sheet.nrm[i * 3 + e] = kn[i * 3 + e]; sheet.orm[i * 3 + e] = ko[i * 3 + e]; } } } // the hair has the corner to itself
const webp = (d, ch, size, quality, more = {}) => sharp(Buffer.from(d.buffer, d.byteOffset, d.length), { raw: { width: S, height: S, channels: ch } }).resize(size).webp({ quality, effort: 5, smartSubsample: true, ...more }).toBuffer();
const images = [await webp(sheet.col, 4, S, 81, { alphaQuality: 80 }), await webp(sheet.nrm, 3, S, 70), await webp(sheet.orm, 3, S / 2, 78)];
if (process.env.SHEETS) for (const [i, b] of images.entries()) writeFileSync(`${process.env.SHEETS}/${['colour', 'bend', 'cloth'][i]}.webp`, b);

// ---------------------------------------------------------------- clips, retargeted onto the identity-rest skeleton
const BODY = BONES.filter(([b]) => !/Thumb|Finger|^_/.test(b)).map(([b]) => b);
function clip(name, file) {
  const o = fbx(file), a = o.animations[0], by = {}; o.traverse((x) => { by[x.name.replace('Bip01_', '')] = x; });
  const tracks = a.tracks.map((t) => { const [node, prop] = t.name.split(/\.(?=[^.]+$)/); return [o.getObjectByName(node), prop, t.createInterpolant(), t.getValueSize()]; });
  const root0 = a.tracks.find((t) => t.name === 'Bip01.position'), dur = a.duration, frames = Math.round(dur * 30), drift = new V().fromArray(root0.values, root0.values.length - 3).sub(new V().fromArray(root0.values, 0));
  const hips = [], quats = BODY.map(() => []), q = new Q(), pw = new Q();
  for (let f = 0; f <= frames; f++) {
    const t = (f % frames) / frames * dur; // the last key repeats the first so the loop is seamless
    for (const [node, prop, it] of tracks) { const r = it.evaluate(t); if (prop === 'quaternion') node.quaternion.fromArray(r).normalize(); else if (prop === 'position') node.position.fromArray(r); }
    o.updateMatrixWorld(true);
    const delta = (b) => by[BONES[B[b]][2][0]].getWorldQuaternion(new Q()).multiply(restQ[BONES[B[b]][2][0]].clone().invert());
    BODY.forEach((b, i) => { const par = BONES[B[b]][1]; q.copy(delta(b)); if (par) q.premultiply(pw.copy(delta(par)).invert()); const s = quats[i]; if (s.length && s[s.length - 4] * q.x + s[s.length - 3] * q.y + s[s.length - 2] * q.z + s[s.length - 1] * q.w < 0) q.set(-q.x, -q.y, -q.z, -q.w); s.push(q.x, q.y, q.z, q.w); });
    const p = by.Pelvis.getWorldPosition(new V()).addScaledVector(drift, -t / dur).multiplyScalar(0.01); p.x -= root0.values[0] * 0.01; p.z -= root0.values[2] * 0.01; hips.push(...p.toArray());
  }
  console.log(name, dur.toFixed(3), 's, stride', (drift.length() / 100).toFixed(3), 'm'); return { name, dur, frames, hips, quats };
}
const clips = [clip('idle', 'm_idle_breathe_01.max.fbx'), clip('walk', 'm_walk_neutral.max.fbx'), clip('run', 'm_run_neutral.max.fbx')];

// ---------------------------------------------------------------- GLB
const views = [], accessors = [], chunks = []; let offset = 0;
const view = (buf, target) => { const pad = (4 - (buf.length % 4)) % 4; views.push({ buffer: 0, byteOffset: offset, byteLength: buf.length, ...(target ? { target } : {}) }); chunks.push(buf, Buffer.alloc(pad)); offset += buf.length + pad; return views.length - 1; };
const TYPES = { 5120: Int8Array, 5121: Uint8Array, 5122: Int16Array, 5123: Uint16Array, 5126: Float32Array };
const accessor = (values, ct, type, extra = {}, target) => { const T = TYPES[ct], a = values instanceof T ? values : T.from(values), size = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4, MAT4: 16 }[type]; accessors.push({ bufferView: view(Buffer.from(a.buffer, a.byteOffset, a.byteLength), target), componentType: ct, count: a.length / size, type, ...extra }); return accessors.length - 1; };
/** Put the triangles of some parts in one index, with a note of where each begins, and drop the points nobody uses. `skinned` false leaves the bones out and moves the origin to `at`. */
function pack(names, material, skinned, at = new V(), list = verts, of = parts) {
  const map = new Map(), use = [], index = [], where = {}; for (const n of names) { where[n] = [index.length, of[n].length * 3]; for (const i of of[n].flat()) { let j = map.get(i); if (j === undefined) { map.set(i, (j = use.length)); use.push(list[i]); } index.push(j); } }
  const pos = use.flatMap((q) => q.p.clone().sub(at).toArray()), joints = [], weights = [], lo = [0, 1, 2].map((k) => pos.reduce((m, x, i) => (i % 3 === k ? Math.min(m, x) : m), 9)), hi = [0, 1, 2].map((k) => pos.reduce((m, x, i) => (i % 3 === k ? Math.max(m, x) : m), -9));
  for (const q of use) { const e = Object.entries(q.w || { 5: 1 }).sort((a, b) => b[1] - a[1]).slice(0, 4), sum = e.reduce((s, x) => s + x[1], 0); let left = 255; for (let k = 0; k < 4; k++) { const x = e[k], val = x ? Math.round(x[1] / sum * 255) : 0; joints.push(x ? +x[0] : 0); weights.push(val); left -= val; } weights[weights.length - 4] += left; }
  const normal = accessor(use.flatMap((q) => [...q.n.toArray().map((x) => Math.round(x * 127)), 0]), 5120, 'VEC4', { normalized: true }, 34962); accessors[normal].type = 'VEC3'; views[accessors[normal].bufferView].byteStride = 4; console.log(material ? 'lens' : names.join(), use.length, 'points');
  for (const n of names) console.log('  ', n, where[n][1] / 3, 'triangles');
  const attributes = { POSITION: accessor(pos, 5126, 'VEC3', { min: lo, max: hi }, 34962), NORMAL: normal, TEXCOORD_0: accessor(use.flatMap((q) => [q.uv[0] / S * 65535, q.uv[1] / S * 65535].map((x) => clamp(Math.round(x), 0, 65535))), 5123, 'VEC2', { normalized: true }, 34962), _MAT: accessor(use.flatMap((q) => q.mat || black), 5121, 'VEC4', {}, 34962) };
  if (skinned) { attributes.JOINTS_0 = accessor(joints, 5121, 'VEC4', {}, 34962); attributes.WEIGHTS_0 = accessor(weights, 5121, 'VEC4', { normalized: true }, 34962); } return { prim: { attributes, indices: accessor(index, 5123, 'SCALAR', {}, 34963), material }, where };
}
const HEAD = restP[B.Head], bodyParts = ['head', 'hoodie', 'hoodieStraps', 'strings', 'shell', 'shellStraps', 'baggy', 'straight', 'gloves', 'boots', 'beanie', 'helmet'], body = pack(bodyParts, 0, true), hair = pack(['hair'], 1, true), frame = pack(['frame', 'strapSoft', 'strapHard'], 0, false, HEAD), glass = pack(['lens'], 2, false, HEAD, lens.list, { lens: lens.tris });
const nodes = BONES.map(([name, par], i) => ({ name, translation: restP[i].clone().sub(par ? restP[B[par]] : new V()).toArray().map((x) => +x.toFixed(5)), children: BONES.flatMap(([, q], j) => (q === name ? [j] : [])) })).map((o) => (o.children.length ? o : { name: o.name, translation: o.translation })), nb = BONES.length;
const ibm = accessor(BONES.flatMap((_, i) => new THREE.Matrix4().makeTranslation(-restP[i].x, -restP[i].y, -restP[i].z).elements), 5126, 'MAT4');
const animations = clips.map((k) => { const input = accessor(Array.from({ length: k.frames + 1 }, (_, i) => i / k.frames * k.dur), 5126, 'SCALAR', { min: [0], max: [k.dur] });
  const samplers = [{ input, output: accessor(k.hips, 5126, 'VEC3') }, ...k.quats.map((q) => ({ input, output: accessor(q.map((x) => Math.round(x * 32767)), 5122, 'VEC4', { normalized: true }) }))];
  return { name: k.name, samplers, channels: [{ sampler: 0, target: { node: B.Hips, path: 'translation' } }, ...BODY.map((b, i) => ({ sampler: i + 1, target: { node: B[b], path: 'rotation' } }))] }; });
const imgs = images.map((b) => ({ bufferView: view(b), mimeType: 'image/webp' })), cloth = { pbrMetallicRoughness: { baseColorTexture: { index: 0 }, metallicRoughnessTexture: { index: 2 }, metallicFactor: 0 }, normalTexture: { index: 1 } };
const json = {
  asset: { version: '2.0', generator: 'oberland build_rider', copyright: 'Bodies and motion: Microsoft Rocketbox, (c) 2020 Microsoft, MIT licence' }, extensionsUsed: ['EXT_texture_webp', 'KHR_mesh_quantization'], extensionsRequired: ['EXT_texture_webp', 'KHR_mesh_quantization'],
  scene: 0, scenes: [{ nodes: [0, nb, nb + 1, nb + 2, nb + 3] }], nodes: [...nodes, { name: 'rider', mesh: 0, skin: 0, extras: { parts: body.where } }, { name: 'hair', mesh: 1, skin: 0 }, { name: 'goggles', mesh: 2, extras: { parts: frame.where } }, { name: 'lens', mesh: 3 }],
  meshes: [body, hair, frame, glass].map((m, i) => ({ name: ['rider', 'hair', 'goggles', 'lens'][i], primitives: [m.prim] })), skins: [{ joints: BONES.map((_, i) => i), inverseBindMatrices: ibm, skeleton: 0 }],
  materials: [{ name: 'rider', ...cloth }, { name: 'hair', ...cloth, alphaMode: 'MASK', doubleSided: true }, { name: 'lens', pbrMetallicRoughness: { baseColorFactor: [0.3, 0.1, 0.03, 1], metallicFactor: 1, roughnessFactor: 0.08 } }],
  textures: imgs.map((_, i) => ({ sampler: 0, extensions: { EXT_texture_webp: { source: i } } })), images: imgs, samplers: [{ magFilter: 9729, minFilter: 9987, wrapS: 33071, wrapT: 33071 }], animations, accessors, bufferViews: views, buffers: [{ byteLength: offset }],
};
let js = Buffer.from(JSON.stringify(json)); js = Buffer.concat([js, Buffer.alloc((4 - (js.length % 4)) % 4, 32)]); const bin = Buffer.concat(chunks), head = Buffer.alloc(20), bh = Buffer.alloc(8);
head.write('glTF', 0); head.writeUInt32LE(2, 4); head.writeUInt32LE(28 + js.length + bin.length, 8); head.writeUInt32LE(js.length, 12); head.write('JSON', 16); bh.writeUInt32LE(bin.length, 0); bh.write('BIN\0', 4);
writeFileSync(root + 'public/models/rider.glb', Buffer.concat([head, js, bh, bin]));
console.log('rider.glb', ((28 + js.length + bin.length) / 1024).toFixed(0), 'KB; pictures', images.map((b) => (b.length / 1024).toFixed(0)).join(' + '), 'KB');
