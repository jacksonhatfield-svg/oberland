// Cows, sheep, ibex and a dog from Rocketbox bodies, posed by a little gait solver; birds, paragliders and wingsuit flyers modelled here.
import { V, Q, soup, tga, clamp, step, mix } from './source.mjs';
import { Mesh, weld, linear } from './mesh.mjs';
import { Rig, skin } from './rig.mjs';
import { place, uvIn, PLAIN, CLOTH } from './atlas.mjs';
import { SLOT, PART } from './people.mjs';

const X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1), TAU = Math.PI * 2, wave = (x) => Math.sin(x * TAU);
const black = linear(0x14151a), sheen = linear(0x23262f);
const TREE = { Hips: null, Spine: 'Hips', Spine1: 'Spine', Spine2: 'Spine1', Neck: 'Spine2', Neck1: 'Neck', Neck2: 'Neck1', Head: 'Neck2', Tail: 'Hips', Tail1: 'Tail', Tail2: 'Tail1' };
for (const S of ['L', 'R']) Object.assign(TREE, { [S + 'fScap']: 'Spine2', [S + 'fUp']: S + 'fScap', [S + 'fLow']: S + 'fUp', [S + 'fPast']: S + 'fLow', [S + 'fHoof']: S + 'fPast', [S + 'hUp']: 'Hips', [S + 'hLow']: S + 'hUp', [S + 'hPast']: S + 'hLow', [S + 'hHoof']: S + 'hPast' });
const NAMES = Object.keys(TREE), LEG = { fUp: 'UpperArm', fLow: 'Forearm', fPast: 'Hand', fHoof: 'Finger0', hUp: 'Thigh', hLow: 'Calf', hPast: 'Foot', hHoof: 'Toe0', fScap: 'Clavicle' };
const sourceOf = (n) => (n === 'Hips' ? 'Pelvis' : LEG[n.slice(1)] ? `${n[0]}_${LEG[n.slice(1)]}` : n);

/** Load one animal, stand it on the shared bone layout and place its coat in the sheet. */
async function beast(file, sheet, prefix, cell, tris, grade) {
  const back = Object.fromEntries(NAMES.map((n) => [sourceOf(n), n])), s = soup(file, (n) => back[n.replace(prefix, '')] ?? (n === 'Bip01' ? 'Hips' : /Ear|Mouth|Eye/.test(n) ? 'Head' : undefined));
  const parent = {}, rest = {}, names = []; for (const n of NAMES) { if (!s.has(prefix + sourceOf(n))) continue; let p = TREE[n]; while (p && !rest[p]) p = TREE[p]; names.push(n); parent[n] = p; rest[n] = s.at(prefix + sourceOf(n)); }
  await place(tga(sheet), cell, null, grade); const m = weld(s.verts).simplify(tris, { uw: 1.5 }); m.each((q) => { q.uv = uvIn(cell, q.uv); for (const b in q.w) if (!rest[b]) { let p = b; while (!rest[p]) p = TREE[p]; q.w[p] = (q.w[p] || 0) + q.w[b]; delete q.w[b]; } });
  const rig = new Rig(names, parent, rest); for (const a of ['Lf', 'Rf', 'Lh', 'Rh']) rig.legs[a + 'Up'] = new V(Math.sign(new V().crossVectors(rest[a + 'Low'].clone().sub(rest[a + 'Up']), rest[a + 'Past'].clone().sub(rest[a + 'Low'])).x) || 1, 0, 0);
  let nose = m.v[0].p; for (const q of m.v) if (q.p.z > nose.z) nose = q.p; return { mesh: m, rig, nose: nose.clone(), height: rest.Hips.y };
}

/** Feet where they belong: `at(leg)` gives { z, lift, tilt } relative to the standing hoof. */
function stand(rig, p, at) {
  for (const a of ['Lf', 'Rf', 'Lh', 'Rh']) {
    const { z = 0, lift = 0, tilt = 0 } = at(a), [u, l, c, h] = ['Up', 'Low', 'Past', 'Hoof'].map((k) => a + k), R = rig.rest, turn = new Q().setFromAxisAngle(X, tilt);
    const foot = R[h].clone().add(new V(0, lift, z)), ankle = R[c].clone().sub(R[h]).applyQuaternion(turn).add(foot), mid = R[l].clone().sub(R[u].clone().lerp(R[c], 0.5)); mid.x = 0;
    rig.reach(p, [u, l, c], ankle, mid.normalize()); p.r[c].copy(turn); p.r[h].setFromAxisAngle(X, Math.max(0, tilt) * 0.8);
  }
  return p;
}
const bend = (rig, p, list) => { for (const [n, a] of list) if (rig.rest[n]) rig.turn(p, n, X, a); };
const tail = (rig, p, t) => { const s = wave(t) * 0.35 + wave(t * 3) * 0.12; for (const n of ['Tail', 'Tail1', 'Tail2']) if (rig.rest[n]) rig.turn(p, n, Z, s); };
const noseAt = (A, p) => A.nose.clone().sub(A.rig.rest.Head).applyQuaternion(p.r.Head).add(A.rig.joints(p).Head);
const DOWN = [['Spine2', 0.07], ['Neck', 0.72], ['Neck1', 0.42], ['Neck2', 0.1], ['Head', -0.22]];
function graze(A, n) {
  const { rig } = A, low = (k) => { const p = rig.pose(); bend(rig, p, DOWN.map(([b, a]) => [b, a * k])); return p; };
  let a = 0, b = 4; for (let i = 0; i < 24; i++) { const k = (a + b) / 2; if (noseAt(A, low(k)).y > 0.07 && k < 1.6) a = k; else b = k; }
  return Array.from({ length: n }, (_, i) => { const t = i / n, p = low(a * (0.97 + 0.03 * wave(t * 5))); rig.turn(p, 'Neck', Y, 0.16 * wave(t)); rig.turn(p, 'Head', X, 0.05 * wave(t * 5 + 0.2)); rig.turn(p, 'Head', Z, 0.05 * wave(t * 2)); tail(rig, p, t * 2); return stand(rig, p, () => ({})); });
}
const watch = (A, n) => Array.from({ length: n }, (_, i) => { const t = i / n, { rig } = A, p = rig.pose(); rig.turn(p, 'Neck', Y, 0.12 * wave(t)); rig.turn(p, 'Head', Y, 0.2 * wave(t + 0.1)); rig.turn(p, 'Head', X, 0.05 * wave(t * 3)); tail(rig, p, t * 3); return stand(rig, p, () => ({})); });
const PHASE = { Lh: 0, Lf: 0.25, Rh: 0.5, Rf: 0.75 };
function walk(A, n, stride, lift, { duty = 0.64, nod = 0.05, head = 0.1 } = {}) {
  const { rig } = A; return Array.from({ length: n }, (_, i) => {
    const t = i / n, p = rig.pose(); p.hip.y += -0.012 * A.height + 0.012 * A.height * wave(t * 2); rig.turn(p, 'Hips', Z, 0.025 * wave(t)); bend(rig, p, [['Neck', head + nod * wave(t * 2 + 0.2)], ['Head', -head * 0.6]]); tail(rig, p, t);
    return stand(rig, p, (a) => { const f = (t + PHASE[a]) % 1, d = duty; if (f < d) { const k = f / d; return { z: stride * d * (0.5 - k), tilt: (k - 0.5) * 0.5 }; } const k = (f - d) / (1 - d), e = k * k * (3 - 2 * k); return { z: stride * d * (e - 0.5), lift: Math.sin(k * Math.PI) * lift, tilt: mix(0.25, -0.25, e) + Math.sin(k * Math.PI) * 0.75 }; });
  });
}
const own = (w, paint) => ({ uv: () => PLAIN, w: () => w, slot: SLOT.mask, part: 0, paint });
/** A bell on a wide leather strap round the neck. */
function bell(A) {
  const { rest } = A.rig, a = rest.Neck1.clone().lerp(rest.Neck2, 0.2), dir = rest.Neck2.clone().sub(rest.Neck).normalize(), up = new V().crossVectors(dir, X).normalize(), pts = A.mesh.v.filter((q) => Math.abs(q.p.clone().sub(a).dot(dir)) < 0.06 && !(q.w.LfUp || q.w.RfUp || q.w.LfScap > 0.6)).map((q) => q.p.clone().sub(a));
  const like = (q) => { let best = 9, w = null; for (const o of A.mesh.v) { const d = o.p.distanceToSquared(q); if (d < best) { best = d; w = o.w; } } return w; };
  const r = (th) => { const d = X.clone().multiplyScalar(Math.sin(th)).addScaledVector(up, Math.cos(th)); let m = 0.08; for (const p of pts) { const l = p.length(); if (p.dot(d) / l > 0.93) m = Math.max(m, l); } return d.multiplyScalar(m + 0.006); }, m = new Mesh();
  m.grid(14, 1, (u, v) => r(u * TAU).add(a).addScaledVector(dir, (v - 0.5) * 0.07).toArray(), own({}, () => linear(0x4a2c18)), true).each((q) => { q.w = like(q.p); }); let low = 0, at = 0; for (let k = 0; k < 24; k++) { const p = r(k / 24 * TAU); if (p.y < low) { low = p.y; at = k / 24 * TAU; } }
  const b = r(at).add(a), w = like(b); m.grid(8, 4, (u, v) => { const j = Math.round(v * 4), [q, y] = [[0, -0.13], [0.075, -0.135], [0.062, -0.07], [0.05, -0.015], [0, 0]][j]; return [b.x + Math.sin(u * TAU) * q, b.y + y, b.z + Math.cos(u * TAU) * q * 0.8]; }, own(w, (u, v) => linear(v < 0.3 ? 0x6e5420 : 0xc79a3c))); return m;
}
/** The long ridged sabres of an old buck. */
function horns(A) {
  let top = A.mesh.v[0]; for (const q of A.mesh.v) if ((q.w.Head || 0) > 0.5 && q.p.y > top.p.y) top = q; const h = A.rig.rest.Head, m = new Mesh(), base = new V(0, h.y + 0.1, h.z + 0.055);
  for (const s of [-1, 1]) { const pts = [], rad = []; for (let i = 0; i <= 9; i++) { const t = i / 9, a = 0.35 + t * 2.05; pts.push([s * (0.035 + 0.12 * t), base.y - 0.03 + 0.33 * (Math.sin(a) - Math.sin(0.35)) + 0.05 * t, base.z + 0.36 * (Math.cos(a) - Math.cos(0.35)) - 0.05 * t]); rad.push((0.034 - 0.027 * t) * (i & 1 ? 1.18 : 0.95)); } m.tube(pts, rad, 6, own({ Head: 1 }, (u, v) => linear(Math.round(v * 9) & 1 ? 0x6d5d49 : 0x43382c)), false); }
  return m;
}

export async function beasts(table) {
  const out = {}, add = (n, A, f, fps) => table.add(n, A.rig, f, fps);
  const cow = await beast('Cow_Brown_01.fbx', 'cow_brown_color.tga', 'cow_', [1536, 0, 512, 512], 1300); cow.mesh.add(bell(cow)); out.cow = cow.mesh;
  add('cowgraze', cow, graze(cow, 42), 5); add('cowstand', cow, watch(cow, 42), 5); add('cowwalk', cow, walk(cow, 20, 1.25, 0.12), 20 / 1.5);
  const sheep = await beast('Sheep_White_01.fbx', 'sheep_white_color.tga', 'sheep_', [1280, 1024, 384, 384], 750); out.sheep = sheep.mesh;
  add('sheepgraze', sheep, graze(sheep, 35), 6); add('sheepstand', sheep, watch(sheep, 35), 6);
  const goat = await beast('Goat_Brown_01.fbx', 'goat_brown_color.tga', 'goat_', [1536, 512, 512, 512], 950); goat.mesh.each((q) => { const k = clamp(1.05 - Math.max(0, 0.45 - q.p.y) * 0.9, 0.55, 1); q.paint = [k * 0.92, k * 0.82, k * 0.74]; if (!(q.w.Neck2 || q.w.Head)) q.p.x *= 1.14; if (q.p.y < 0.42 && q.p.z < -0.2 && !(q.w.LhLow || q.w.RhLow || q.w.LhPast || q.w.RhPast)) q.p.y = 0.42 - (0.42 - q.p.y) * 0.2; }); // no udder on a buck
  goat.mesh.add(horns(goat)); out.ibex = goat.mesh;
  add('ibexstand', goat, watch(goat, 35), 5); add('ibexgraze', goat, graze(goat, 35), 6);
  const dog = await beast('Dog_GermanShepard_01.fbx', 'shepherd_dog_color.tga', 'dog_', [768, 1024, 512, 512], 850); out.dog = dog.mesh;
  add('dogstand', dog, watch(dog, 28), 7); add('dogwalk', dog, walk(dog, 16, 0.95, 0.09, { duty: 0.58, head: 0 }), 16 / 0.7);
  // asleep in front of a fire: flat on the belly, paws forward, chin down, breathing
  const lie = (i, n) => { const { rig } = dog, R = rig.rest, breath = 0.006 * wave(i / n), p = rig.pose(); p.hip.y = 0.17 + breath; rig.turn(p, 'Spine', X, 0.05); rig.turn(p, 'Neck', X, 0.62); if (R.Neck1) rig.turn(p, 'Neck1', X, 0.3); rig.turn(p, 'Head', X, -0.5); rig.turn(p, 'Head', Z, 0.1); rig.turn(p, 'Tail', X, 0.5); rig.turn(p, 'Tail1', Y, 0.7); rig.turn(p, 'Tail2', Y, 0.6);
    const at = rig.joints(p); for (const a of ['Lf', 'Rf']) { const s = a[0] === 'L' ? 1 : -1; rig.reach(p, [a + 'Up', a + 'Low', a + 'Past'], new V(at[a + 'Up'].x, 0.05, at[a + 'Up'].z + 0.27), new V(s * 0.4, 0.2, -1)); for (const b of ['Past', 'Hoof']) p.r[a + b].setFromAxisAngle(X, -1.25); } for (const a of ['Lh', 'Rh']) { const s = a[0] === 'L' ? 1 : -1; rig.reach(p, [a + 'Up', a + 'Low', a + 'Past'], new V(at[a + 'Up'].x + s * 0.05, 0.05, at[a + 'Up'].z - 0.05), new V(s * 0.5, 0.5, 1)); for (const b of ['Past', 'Hoof']) p.r[a + b].setFromAxisAngle(X, -1.3); } return p; };
  add('doglie', dog, Array.from({ length: 21 }, (_, i) => lie(i, 21)), 6);
  return { out, rigs: { cow: cow.rig, sheep: sheep.rig, ibex: goat.rig, dog: dog.rig } };
}

// ---------------------------------------------------------------- birds
const WING = ['Wing', 'Hand'];
/** span, chord and body length in metres; `fingers` splits the wing tip. */
function bird({ half, chord, len, fat, fingers, sweep, paint, beak, legs, fan }) {
  const rest = { Hips: new V(0, 0, 0), Head: new V(0, 0.01 * len, len * 0.27), Tail: new V(0, 0, -len * 0.25) }, parent = { Hips: null, Head: 'Hips', Tail: 'Hips' };
  for (const [S, s] of [['L', 1], ['R', -1]]) { rest[S + 'Wing'] = new V(s * fat * 0.55, fat * 0.35, len * 0.1); rest[S + 'Hand'] = new V(s * half * 0.45, fat * 0.35, len * 0.1); parent[S + 'Wing'] = 'Hips'; parent[S + 'Hand'] = S + 'Wing'; }
  const rig = new Rig(Object.keys(rest), parent, rest), m = new Mesh();
  m.grid(8, 8, (u, v) => { const j = Math.round(v * 8), [r, z] = [[0, -0.32], [0.45, -0.24], [0.85, -0.08], [1, 0.08], [0.82, 0.2], [0.58, 0.27], [0.62, 0.33], [0.42, 0.39], [0, 0.42]][j], a = u * TAU; return [Math.sin(a) * r * fat, Math.cos(a) * r * fat * 0.92 + (j > 4 ? 0.02 * len : 0), z * len]; }, { ...own({}, (u, v) => paint.body(v)), w: (u, v) => (v > 0.7 ? { Head: 1 } : { Hips: 1 }) });
  m.grid(4, 2, (u, v) => { const r = (1 - v) * fat * 0.22, a = u * TAU; return [Math.sin(a) * r, 0.018 * len + Math.cos(a) * r - v * v * fat * 0.3, len * (0.4 + v * beak.len)]; }, own({ Head: 1 }, () => beak.colour));
  m.grid(6, 1, (u, v) => { const a = (u - 0.5) * fan; const r = v ? 0.02 * len : len * 0.36 * (1 - 0.12 * Math.abs(u - 0.5)); return [Math.sin(a) * r + (u - 0.5) * fat * 0.7, 0, -len * 0.26 - Math.cos(a) * r]; }, own({ Tail: 1 }, (u, v) => paint.tail(v)), true);
  for (const [S, s] of [['L', 1], ['R', -1]]) {
    const y = fat * 0.35, lead = (k) => len * 0.1 + chord * (0.32 + 0.22 * Math.sin(Math.min(1, k / 0.45) * 1.5) - sweep * Math.max(0, k - 0.45) ** 1.5), wide = (k) => chord * (k < 0.5 ? 1 : 1 - 0.45 * ((k - 0.5) / 0.5) ** 1.6), weight = (k) => { const h = step(0.38, 0.52, k); return { [S + 'Wing']: 1 - h, [S + 'Hand']: h }; }, end = fingers ? 0.72 : 1, K = (u) => (s > 0 ? u : 1 - u) * end;
    const props = (tip) => ({ ...own({}, null), part: legs ? PART.spread : 0, w: (u) => weight(tip ? 1 : K(u)), paint: null });
    m.grid(6, 2, (u, v) => { const k = K(u), t = 1 - v; return [s * mix(fat * 0.4, half, k), y + 0.05 * chord * Math.sin(Math.PI * t) + 0.02 * half * k, lead(k) - wide(k) * t]; }, { ...props(false), paint: (u, v) => paint.wing(K(u), 1 - v) }, true);
    for (let f = 0; f < fingers; f++) { const c = (f + 0.5) / fingers, z = lead(end) - wide(end) * c, L = half * (1 - end) * (1 - 0.32 * Math.abs(c - 0.3) - 0.35 * c), sp = (0.42 - c) * chord * 0.9, wd = wide(end) / fingers;
      m.grid(2, 1, (u, v) => { const k = s > 0 ? u : 1 - u; return [s * (mix(fat * 0.4, half, end) + L * k), y + 0.02 * half * end + 0.05 * half * k * k, z + sp * k + (v - 0.5) * wd * (1 - 0.5 * k)]; }, { ...props(true), paint: () => paint.wing(1, 0.5) }, true); }
    if (legs) m.grid(4, 6, (u, v) => { const r = [0, 0.75, 1, 0.95, 0.75, 0.45, 0][Math.round(v * 6)], a = mix(-0.35, 1.0, u); return [s * (Math.cos(a) * fat * (0.72 + 0.4 * r) * (1 - 0.55 * v * v)), Math.sin(a) * fat * (0.3 + 0.75 * r) + fat * 0.1 * (1 - v), len * mix(0.2, -0.62, v)]; }, { ...own({ Hips: 1 }, (u, v) => (v > 0.55 ? black : sheen)), part: PART.perched }, true);
    if (legs) m.tube([[s * fat * 0.4, -fat * 0.7, -0.02 * len], [s * fat * 0.45, -fat * 1.9, 0.0]], fat * 0.06, 3, { ...own({ Hips: 1 }, () => legs), part: PART.perched });
  }
  return { mesh: m, rig };
}
const arch = (rig, up, tip, fold = 0, back = 0) => { const p = rig.pose(); for (const [S, s] of [['L', 1], ['R', -1]]) { rig.turn(p, S + 'Hand', Y, s * fold); rig.turn(p, S + 'Hand', Z, s * tip); rig.turn(p, S + 'Wing', Y, s * back); rig.turn(p, S + 'Wing', Z, s * up); } return p; };
export function birds(table) {
  const brown = linear(0x3a2a1b), pale = linear(0x8a6a3e), tan = linear(0x5a4229);
  const chough = bird({ half: 0.4, chord: 0.17, len: 0.38, fat: 0.048, fingers: 4, sweep: 0.5, fan: 1.0, beak: { len: 0.085, colour: linear(0xf0c020) }, legs: linear(0xd8401c), paint: { body: () => black, tail: () => black, wing: (k, t) => (t < 0.45 ? black : sheen) } });
  const eagle = bird({ half: 1.06, chord: 0.46, len: 0.88, fat: 0.105, fingers: 6, sweep: 0.35, fan: 1.15, beak: { len: 0.07, colour: linear(0x4a4436) }, paint: { body: (v) => (v > 0.6 ? pale : brown), tail: (v) => (v ? tan : brown), wing: (k, t) => (t < 0.35 ? tan : k > 0.8 ? linear(0x1d1610) : brown) } });
  const beat = (rig, n, a) => Array.from({ length: n }, (_, i) => { const t = i / n, p = arch(rig, a * Math.cos(t * TAU) + 0.08, a * 0.75 * Math.cos(t * TAU - 1.1) - 0.05, 0.35 * Math.max(0, wave(t + 0.5))); p.hip.y -= a * 0.06 * Math.cos(t * TAU) * rig.rest.LHand.x; return p; });
  const soar = (rig, n, up) => Array.from({ length: n }, (_, i) => arch(rig, up + 0.03 * wave(i / n), 0.1 + 0.03 * wave(i / n * 2), 0.05));
  table.add('choughflap', chough.rig, beat(chough.rig, 14, 0.75), 14 / 0.3); table.add('choughglide', chough.rig, soar(chough.rig, 8, 0.1), 5);
  const sit = Array.from({ length: 24 }, (_, i) => { const t = i / 24, p = chough.rig.pose(); p.hip.y = 0.088; const peck = step(0.5, 0.56, t) * (1 - step(0.66, 0.72, t)); chough.rig.turn(p, 'Hips', X, -0.18 + peck * 0.9); chough.rig.turn(p, 'Head', Y, 0.7 * wave(t) * (1 - peck)); return p; });
  table.add('choughsit', chough.rig, sit, 8); table.add('eagleflap', eagle.rig, beat(eagle.rig, 14, 0.5), 14 / 0.75); table.add('eagleglide', eagle.rig, soar(eagle.rig, 10, 0.09), 3);
  return { out: { chough: chough.mesh, eagle: eagle.mesh }, rigs: { chough: chough.rig, eagle: eagle.rig } };
}

// ---------------------------------------------------------------- people in the air, frozen in one pose
const frozen = (mesh, rig, row) => skin(mesh, rig, row).each((q) => { q.w = { Root: 1 }; });
/** A paraglider: a rammed-air wing of 24 cells, its lines, and the pilot lying in a pod. The origin is the harness. */
export function paraglider(body, rig, row) {
  const m = new Mesh(), CELLS = 24, R = 6.1, ARC = 1.86, top = 7.2, root = { Root: 1 }, foil = [[1, 0], [0.62, 0.075], [0.3, 0.13], [0.08, 0.1], [0, 0.02], [0.06, -0.035], [0.4, -0.03], [1, 0]];
  const at = (u, j) => { const a = (u - 0.5) * ARC, c = 2.75 * Math.sqrt(Math.max(0.06, 1 - ((u - 0.5) * 1.92) ** 2)), [x, y] = foil[j]; return [Math.sin(a) * (R + y * c), top - R + Math.cos(a) * (R + y * c), 0.55 - x * c + 0.55 * (c / 2.75 - 1) * -1]; };
  for (let k = 0; k < CELLS; k++) { const s = Math.abs(k - 11.5), slot = s > 9 || (s > 4 && s < 5) ? SLOT.mask : s < 4 ? SLOT.accent : SLOT.jacket; m.grid(2, 7, (u, v) => { const p = at(1 - (k + u) / CELLS, Math.round((1 - v) * 7)); return p; }, { uv: () => (slot ? CLOTH : PLAIN), w: () => root, part: 0, slot, paint: (u) => { const g = u === 0.5 ? 1.12 : 0.72; return [g, g, g]; } }); }
  const line = own(root, () => linear(0x55585c)); for (const s of [-1, 1]) for (let k = 0; k < 6; k++) for (const j of [3, 1]) { const a = at(0.5 + s * (0.05 + k * 0.083), j); m.grid(1, 1, (u, v) => [mix(s * 0.22, a[0], v) + (u - 0.5) * 0.022, mix(0.52, a[1], v), mix(0.02, a[2], v)], line, true); }
  const pilot = frozen(body, rig, row); pilot.each((q) => { q.p.y -= 0.9; q.p.applyAxisAngle(X, -0.5); q.n.applyAxisAngle(X, -0.5); q.p.y -= 0.02; }); m.add(pilot);
  m.grid(8, 5, (u, v) => { const a = u * TAU, r = [0.02, 0.17, 0.25, 0.26, 0.2, 0.05][Math.round(v * 5)]; return [Math.sin(a) * r, -0.13 + 0.12 * (1 - v) + Math.cos(a) * r, mix(0.95, -0.32, v)]; }, { uv: () => CLOTH, w: () => root, part: 0, slot: SLOT.accent, paint: (u) => (u > 0.3 && u < 0.7 ? [0.5, 0.5, 0.5] : [0.9, 0.9, 0.9]) }); return m;
}
/** A wingsuit flyer, head along +z and chest down once the game has laid them flat. Fabric between arms, body and legs. */
export function wingsuit(body, rig, pose, row) {
  const m = frozen(body, rig, row), J = rig.joints(pose), p = (n, dx = 0, dy = 0) => J[n].clone().add(new V(dx, dy, -0.03)), sheet = (a, b, c, d, slot, k) => m.grid(4, 4, (u, v) => { const q = a.clone().lerp(b, u).lerp(d.clone().lerp(c, u), v); q.z -= 0.05 * Math.sin(u * Math.PI) * Math.sin(v * Math.PI); return q.toArray(); }, { uv: () => CLOTH, w: () => ({ Root: 1 }), part: 0, slot, paint: (u) => { const g = k * (0.85 + 0.3 * u); return [g, g, g]; } }, true);
  for (const [S, s] of [['Left', 1], ['Right', -1]]) sheet(p(S + 'Hand'), p(S + 'Arm'), p('Hips', s * 0.12), p('Hips', s * 0.34, -0.25), SLOT.jacket, 0.95);
  sheet(p('LeftUpLeg', 0.04), p('RightUpLeg', -0.04), p('RightFoot'), p('LeftFoot'), SLOT.accent, 0.9); return m;
}
