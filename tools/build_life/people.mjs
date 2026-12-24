// The people: two men, a woman and a skier on one skeleton, with hats, scarves, glasses and skis that single figures switch on.
import { THREE, V, Q, soup, tga, rider, clamp, step, mix } from './source.mjs';
import { Mesh, weld, linear } from './mesh.mjs';
import { place, shade, uvIn, PLAIN, CLOTH, JACKET, TROUSERS, HAIR, SKIN } from './atlas.mjs';

export const RIDER = await rider();
/** Parts a figure can wear. Part 0 is always drawn; the others need their bit. Hair shrinks under a hat instead, and a bun is let down for long hair. */
export const PART = { hat: 1, bobble: 2, scarf: 3, long: 4, beer: 5, upright: 6, pack: 7, skis: 8, board: 9, hair: 10, perched: 11, spread: 12, tray: 13, accordion: 14, bass: 15, sticks: 16, bun: 17 };
/** Where the colour of an untextured part comes from: its own paint, or one of the figure's tints. */
export const SLOT = { mask: 0, accent: 1, hair: 2, jacket: 3, trousers: 4 };

const FOLD = { Bip01: 'Hips', Pelvis: 'Hips', Spine: 'Spine', Spine1: 'Spine1', Spine2: 'Spine2', Neck: 'Neck', Head: 'Head' };
for (const [s, S] of [['L', 'Left'], ['R', 'Right']]) Object.assign(FOLD, { [`${s}_Clavicle`]: S + 'Shoulder', [`${s}_UpperArm`]: S + 'Arm', [`${s}_Forearm`]: S + 'ForeArm', [`${s}_Hand`]: S + 'Hand', [`${s}_Finger0`]: S + 'Thumb', [`${s}_Finger01`]: S + 'ThumbTip', [`${s}_Thigh`]: S + 'UpLeg', [`${s}_Calf`]: S + 'Leg', [`${s}_Foot`]: S + 'Foot', [`${s}_Toe0`]: S + 'Toe', ...Object.fromEntries([1, 2, 3, 4].flatMap((k) => [[`${s}_Finger${k}`, S + 'Fingers'], [`${s}_Finger${k}1`, S + 'FingerTips']])) });
export const SOURCE = Object.fromEntries(RIDER.names.map((n) => [n, 'Bip01_' + Object.keys(FOLD).find((k) => k !== 'Bip01' && FOLD[k] === n).replace(/Finger1$/, 'Finger2').replace(/Finger11$/, 'Finger21')]));
const fold = (n) => FOLD[n.replace('Bip01_', '')];

const model = (f) => soup(f, fold), men = model('Male_Adult_10.fbx');
export const restTurn = Object.fromEntries(RIDER.names.map((n) => [n, men.turn(SOURCE[n])]));
/** Bring another body into the shared rest pose: every bone is turned and moved from where it was to where the shared skeleton has it. */
function conform(body) {
  const q = new V(), move = Object.fromEntries(RIDER.names.map((n) => [n, { r: restTurn[n].clone().multiply(body.turn(SOURCE[n]).invert()), from: body.at(SOURCE[n]), to: RIDER.rest[n] }]));
  for (const x of body.verts) { const p = new V(), n = new V(); for (const b in x.w) { const m = move[b]; p.addScaledVector(q.copy(x.p).sub(m.from).applyQuaternion(m.r).add(m.to), x.w[b]); n.addScaledVector(q.copy(x.n).applyQuaternion(m.r), x.w[b]); } x.p = p; x.n = n.normalize(); }
  return body;
}

const lum = (r, g, b) => r * 0.3 + g * 0.55 + b * 0.15, inBox = (u, v, a, b, c, d) => u > a && u < b && v > c && v < d;
/** Face and neck are skin; what is dark, or outside the face, above the ears is hair. */
const inBun = (u, v) => v > 0.6 && u > 0.64;
const headRegion = (face, bun) => (u, v, r, g, b) => {
  if (bun && inBun(u, v)) return [HAIR, 1];
  if (v > 0.58 && u < 0.36) return [0, 0]; // eyes and mouth
  const e = Math.hypot((u - 0.5) / face[0], (v - face[1]) / face[2]), out = v > 0.52 ? 0 : step(0.94, 1.06, e), ear = inBox(Math.abs(u - 0.5), v, 0.2, 0.3, 0.26, 0.44) ? step(0.12, 0.2, r) : 0;
  const h = out * (1 - ear); return h > 0.5 ? [HAIR, h * 2 - 1] : [SKIN, 1 - h * 2];
};
const BODIES = [
  { name: 'man', file: men, body: 'm024_body', head: 'm024_head', cell: [0, 0, 512, 512], face: [0, 512, 512, 512], round: [0.215, 0.4, 0.33],
    region: (u, v, r, g, b) => { const s = Math.abs(u - 0.5); if (v > 0.835 && s > 0.245) return [SKIN, 1]; if (v < 0.425 && s > 0.19) return [TROUSERS, 1]; if (v > 0.68 && s > 0.09 && s < 0.29 && r > g * 2.5 && r > 0.05 && !(v > 0.86 && s > 0.17)) return [v > 0.84 ? TROUSERS : JACKET, 1]; if (v > 0.8 && s > 0.1 && s < 0.29) return [0, 0]; if (v > 0.84 && s <= 0.1) return [TROUSERS, 1]; return s < 0.02 && v > 0.49 && v < 0.555 && lum(r, g, b) > 0.35 ? [0, 0] : [JACKET, 1]; } },
  { name: 'elder', file: conform(model('Male_Adult_05.fbx')), body: 'm009_body', head: 'm009_head', cell: [512, 0, 512, 512], face: [512, 512, 512, 512], round: [0.21, 0.38, 0.27],
    region: (u, v, r, g, b) => { const s = Math.abs(u - 0.5); if (v > 0.835 && s > 0.25) return [SKIN, 1]; if (v < 0.42 && s > 0.2) return [TROUSERS, 1]; return r > 0.2 && s < 0.23 && v < 0.8 && r > g * 1.1 ? [JACKET, 1] : [0, 0]; } },
  { name: 'woman', file: conform(model('Female_Adult_04.fbx')), body: 'f004_body', head: 'f004_head', cell: [1024, 0, 512, 512], face: [1024, 512, 512, 512], round: [0.2, 0.42, 0.29],
    region: (u, v, r, g, b) => { const s = Math.abs(u - 0.5); if (v < 0.25 && s > 0.28) return [SKIN, 1]; if (v > 0.56 && s > 0.19 && v < 0.88) return [TROUSERS, 1]; if (v > 0.44 && v < 0.54 && s < 0.08 && r > 0.45) return [SKIN, 1]; return (v > 0.06 && v < 0.735 && (s < 0.2 || v > 0.24)) || (v > 0.8 && s < 0.22) ? [JACKET, 1] : [0, 0]; } },
];

const HC = new V(0, 1.712, 0.008), HEAD = { Head: 1 }, TAU = Math.PI * 2;
/** Knitted hat pulled over this particular head: every direction takes the furthest hair or skin, smoothed. */
function hat(head, NU = 18, NV = 7, plain = false) {
  const m = new Mesh(), pts = head.v.filter((q) => q.p.y > HC.y - 0.05 && !(Math.abs(q.p.x) > 0.083 && q.p.y < 1.74)).map((q) => q.p.clone().sub(HC)), dir = new V();
  const low = (th) => mix(1.752, 1.665, step(0.3, 2.2, Math.abs(Math.atan2(Math.sin(th), Math.cos(th))))) - HC.y;
  const at = (th, k) => { const y0 = low(th), a0 = Math.atan2(y0, 0.105), a = mix(a0, Math.PI / 2, k); return dir.set(Math.sin(th) * Math.cos(a), Math.sin(a), Math.cos(th) * Math.cos(a)); };
  const reach = (d) => { let r = 0.09; for (const p of pts) { const l = p.length(), c = p.dot(d) / l; if (c > 0.955) r = Math.max(r, l * (1 - (1 - c) * 1.4)); } return r; };
  const R = Array.from({ length: NV + 1 }, (_, j) => Array.from({ length: NU }, (_, i) => Math.min(reach(at(i / NU * TAU, j / NV)), 0.136)));
  const soft = (i, j) => (R[j][i % NU] * 2 + R[j][(i + 1) % NU] + R[j][(i + NU - 1) % NU]) / 4;
  const put = (u, v, off) => at(u * TAU, v).clone().multiplyScalar(soft(Math.round(u * NU) % NU, Math.round(v * NV)) + off).add(HC);
  const props = { uv: () => CLOTH, w: () => HEAD, part: PART.hat, slot: SLOT.accent };
  m.grid(NU, NV, (u, v) => put(u, v, 0.008 + 0.012 * v * v).toArray(), { ...props, paint: (u, v) => { const k = 0.8 + 0.3 * (Math.round(v * NV) % 2); return [k, k, k]; } });
  if (plain) return m;
  m.grid(NU, 2, (u, v) => { const p = put(u, 0, 0.013); p.y += -0.01 + v * 0.045; if (v === 1) { p.x *= 0.94; p.z = HC.z + (p.z - HC.z) * 0.94; } return p.toArray(); }, { ...props, paint: () => [1.25, 1.25, 1.25] }); // the turned-up brim
  const top = HC.y + soft(0, NV) + 0.03; m.grid(8, 5, (u, v) => { const a = (v - 0.5) * Math.PI, r = 0.036 * (1 + 0.1 * Math.sin(u * TAU * 4 + v * 9)); return [Math.cos(a) * Math.sin(u * TAU) * r, top + Math.sin(a) * r, HC.z - 0.01 + Math.cos(a) * Math.cos(u * TAU) * r]; }, { ...props, part: PART.bobble, paint: () => [1.4, 1.4, 1.4] });
  return m;
}
/** Shoulder-length hair for some of the women, falling from under a hat or from the parting. */
function longHair() {
  const lock = (u) => Math.sin(u * 41) * 0.6 + Math.sin(u * 23 + 1) * 0.4, { face } = BODIES[2];
  return new Mesh().grid(22, 7, (u, v) => { const d = 1 - v, th = mix(-1, 1, u) * (2.0 - 0.55 * d * d) + Math.PI, back = 0.5 - 0.5 * Math.cos(th), r = 0.088 + 0.016 * Math.sin(Math.min(1, d * 1.6) * 1.9) + (0.003 + 0.006 * d) * lock(u) + 0.004 * d * Math.sin(d * 9 + u * 6), y = 1.79 - d * (0.23 + 0.08 * back) - 0.022 * d * d * lock(u + 0.4); return [Math.sin(th) * r * 0.9 * (v === 1 ? 0.75 : 1), y, HC.z - 0.014 + Math.cos(th) * r * (v === 1 ? 0.8 : 1.12) - 0.03 * d * d]; },
    { uv: (u, v) => uvIn(face, [0.03 + 0.2 * u, 0.1 + 0.16 * (1 - v)]), w: (u, v) => { const k = clamp((1 - v) * 1.5 - 0.7); return { Head: 1 - k * 0.6, Spine2: k * 0.6 }; }, part: PART.long, slot: SLOT.mask, paint: (u, v) => { const k = (0.86 + 0.16 * lock(u)) * mix(1, 0.8, v * v); return [k, k, k]; } }, true);
}
function scarf(body, head) {
  const pts = head.v.filter((q) => q.p.y > 1.48 && q.p.y < 1.6 && q.p.z < 0.07).map((q) => q.p), m = new Mesh(), c = new V(0, 0, -0.005), radius = (th, y) => { let r = 0.06; for (const p of pts) { const a = Math.atan2(p.x, p.z - c.z) - th; if (Math.abs(p.y - y) < 0.03 && Math.cos(a) > 0.92) r = Math.max(r, Math.hypot(p.x, p.z - c.z)); } return Math.min(r, 0.082); };
  const props = { uv: () => CLOTH, w: () => ({ Neck: 0.55, Spine2: 0.45 }), part: PART.scarf, slot: SLOT.accent, paint: (u) => { const k = 0.85 + 0.3 * (Math.round(u * 16) % 2); return [k, k, k]; } };
  m.grid(16, 6, (u, v) => { const th = u * TAU, a = v * TAU, y = 1.535 + 0.016 * Math.cos(th * 2 + 1) - 0.022 * Math.cos(th), R = radius(th, y) + 0.02 + 0.012 * Math.max(0, Math.cos(th)); return [Math.sin(th) * (R + Math.cos(a) * 0.021), y + Math.sin(a) * 0.036, c.z + Math.cos(th) * (R + Math.cos(a) * 0.021)]; }, props);
  let z = 0; for (const p of body.v) if (Math.abs(p.p.x - 0.05) < 0.05 && p.p.y > 1.2 && p.p.y < 1.45) z = Math.max(z, p.p.z);
  m.grid(2, 5, (u, v) => [0.025 + (u - 0.5) * 0.075 + (1 - v) * 0.02, 1.24 + v * 0.27, z + 0.016 - 0.035 * v * v + (u === 0.5 ? 0.007 : 0)], { ...props, w: () => ({ Spine2: 1 }) }, true); return m;
}
function backpack(body) {
  let z = 0; for (const q of body.v) if (Math.abs(q.p.x) < 0.1 && q.p.y > 1.1 && q.p.y < 1.4) z = Math.min(z, q.p.z);
  const w = () => ({ Spine2: 0.6, Spine1: 0.4 }), m = new Mesh(), sq = (x, k) => Math.sign(x) * Math.abs(x) ** k;
  m.grid(12, 6, (u, v) => { const a = u * TAU, t = Math.sin(clamp(v, 0.02, 0.98) * Math.PI) ** 0.3; return [sq(Math.sin(a), 0.6) * 0.145 * t, 1.03 + v * 0.44, z - 0.075 + sq(Math.cos(a), 0.6) * 0.09 * t]; }, { uv: () => CLOTH, w, part: PART.pack, slot: SLOT.accent, paint: (u, v) => (v > 0.75 ? [0.5, 0.5, 0.5] : [0.8, 0.8, 0.8]) });
  return m;
}
const GLASS = linear(0xf3c04a), FOAM = linear(0xfff6e2), WOOD = linear(0x6b4526);
/** A half-litre glass with a handle, standing at the origin. */
export function beer() {
  const m = new Mesh(), props = { uv: () => PLAIN, w: () => ({ Grip: 1 }), part: PART.beer, slot: SLOT.mask };
  m.grid(10, 5, (u, v) => { const j = Math.round(v * 5), [r, y] = [[0, 0], [0.034, 0], [0.036, 0.012], [0.04, 0.122], [0.04, 0.143], [0, 0.152]][j]; return [Math.sin(u * TAU) * r, y, Math.cos(u * TAU) * r]; }, { ...props, paint: (u, v) => { const j = Math.round(v * 5), k = 0.75 + 0.4 * (Math.round(u * 10) % 2); return j > 3 ? FOAM : j < 2 ? GLASS.map((x) => x * 0.6) : GLASS.map((x) => x * k); } });
  m.tube([[0, 0.115, 0.038], [0, 0.112, 0.066], [0, 0.07, 0.076], [0, 0.032, 0.062], [0, 0.03, 0.036]], 0.006, 4, { ...props, paint: () => linear(0xd8e2e2) }); return m;
}
const SKIN_PROPS = { uv: () => PLAIN, slot: SLOT.mask };
/** Planted upright beside the owner, on the right. */
function uprightSkis() {
  const m = new Mesh(); for (const s of [-1, 1]) m.grid(4, 6, (u, v) => { const a = u * TAU, tip = v > 0.9 ? (v - 0.9) * 10 : 0, w = 0.05 * (1 - 0.25 * Math.sin(v * Math.PI)) * (v === 1 ? 0.1 : 1); return [-0.38 + Math.sin(a) * w, v * 1.7, 0.2 + s * 0.012 + Math.cos(a) * 0.009 + s * 0.05 * tip * tip]; }, { ...SKIN_PROPS, uv: () => CLOTH, slot: SLOT.accent, w: () => ({ Root: 1 }), part: PART.upright, paint: (u, v) => (v > 0.4 && v < 0.62 ? [0.1, 0.1, 0.1] : [1, 1, 1]) });
  for (const s of [-1, 1]) m.box([-0.38, 0.86, 0.2 + s * 0.035], [0.055, 0.26, 0.04], { ...SKIN_PROPS, w: () => ({ Root: 1 }), part: PART.upright, paint: () => linear(0x202327) });
  return m;
}
/** Skis on the feet and poles in the hands, or a snowboard, for the ones who are riding. `sole` and `palm` are frames taken from the rig. */
export function rideGear(sole, palm, boardAt) {
  const m = new Mesh(), put = (g, f, bone) => { for (const q of g.v) { q.p.applyQuaternion(f.q).add(f.p); q.n.applyQuaternion(f.q); q.w = { [bone]: 1 }; } m.add(g); };
  for (const S of ['Left', 'Right']) {
    put(new Mesh().grid(4, 8, (u, v) => { const a = u * TAU, z = mix(-0.78, 0.92, v), tip = Math.max(0, z - 0.7) / 0.22, tail = Math.max(0, -z - 0.7) / 0.08, w = mix(0.036, 0.055, Math.abs(z) / 0.92) * (v === 1 ? 0.15 : 1); return [Math.sin(a) * w, -0.03 + Math.cos(a) * 0.008 + tip * tip * 0.09 + tail * 0.012, z]; }, { ...SKIN_PROPS, uv: () => CLOTH, slot: SLOT.accent, part: PART.skis, paint: (u, v) => (Math.abs(v - 0.45) < 0.1 ? [0.12, 0.12, 0.12] : [1, 1, 1]) })
      
      .grid(8, 5, (u, v) => { const a = u * TAU, j = Math.round(v * 5), [y, w, back, front] = [[-0.025, 0.05, -0.13, 0.19], [0.03, 0.054, -0.13, 0.19], [0.085, 0.053, -0.125, 0.12], [0.16, 0.058, -0.115, 0.075], [0.25, 0.066, -0.115, 0.085], [0.27, 0.03, -0.05, 0.05]][j], c = Math.cos(a); return [Math.sin(a) * w, y, (back + front) / 2 + c * (front - back) / 2]; }, { ...SKIN_PROPS, part: PART.skis, paint: (u, v) => linear(v > 0.7 ? 0x3a4048 : 0x1d2126) }), sole[S], S + 'Foot');
    put(new Mesh().tube([[0, 0, 0.09], [0, 0, -0.5], [0, 0, -1.14]], [0.013, 0.009, 0.006], 3, { ...SKIN_PROPS, part: PART.skis, paint: () => linear(0x30343a) }).tube([[0, 0, -1.07], [0, 0, -1.085]], [0.045, 0.045], 6, { ...SKIN_PROPS, part: PART.skis, paint: () => linear(0x30343a) }, true), palm[S], S + 'Hand');
  }
  put(new Mesh().grid(4, 10, (u, v) => { const a = u * TAU, x = mix(-0.78, 0.78, v), e = Math.max(0, Math.abs(x) - 0.56) / 0.22, w = (0.125 + 0.02 * Math.min(1, Math.abs(x) / 0.6)) * Math.sqrt(Math.max(0.02, 1 - e * e * 0.98)); return [x, -0.022 + Math.cos(a) * 0.008 + e * e * 0.075, Math.sin(a) * w]; }, { ...SKIN_PROPS, uv: () => CLOTH, slot: SLOT.accent, part: PART.board, paint: () => [1, 1, 1] }), boardAt, 'RightFoot');
  return m;
}

// ---- what the waiter carries and the trio plays
/** Move a mesh built in the pose of `row` back to rest, so that `bone` carries it. */
const carried = (m, row, bone) => { const { q, t } = row[RIDER.names.indexOf(bone)], back = q.clone().invert(); for (const x of m.v) { x.p.sub(t).applyQuaternion(back); x.n.applyQuaternion(back); } return m; };
const prop = (part, colour, w) => ({ ...SKIN_PROPS, part, w: () => w, paint: () => linear(colour) });
/** A round tray with three full glasses, flat on the right hand. */
function tray({ tray: { row, at } }) {
  const m = new Mesh(), P = prop(PART.tray, 0x3a2416, { RightHand: 1 }), [x, y, z] = at.toArray();
  m.grid(20, 4, (u, v) => { const j = Math.round(v * 4), [r, h] = [[0, 0], [0.19, 0], [0.2, 0.022], [0.19, 0.022], [0.185, 0.006]][j], a = u * TAU; return [x + Math.sin(a) * r, y + h, z + Math.cos(a) * r]; }, P).grid(20, 1, (u, v) => { const a = -u * TAU, r = v * 0.187; return [x + Math.sin(a) * r, y + 0.007, z + Math.cos(a) * r]; }, prop(PART.tray, 0x8a6a40, { RightHand: 1 }));
  for (const [a, b, c] of [[-0.07, 0.06, 1], [0.07, 0.05, 0.9], [0.0, -0.08, 1]]) m.grid(10, 5, (u, v) => { const j = Math.round(v * 5), [r, h] = [[0, 0], [0.033, 0], [0.036, 0.012], [0.04, 0.125], [0.041, 0.145], [0, 0.152]][j]; return [x + a + Math.sin(u * TAU) * r, y + 0.008 + h * c, z + b + Math.cos(u * TAU) * r]; }, { ...P, paint: (u, v) => (v > 0.7 ? FOAM : v < 0.3 ? GLASS.map((q) => q * 0.5) : GLASS.map((q) => q * (0.7 + 0.4 * (Math.round(u * 10) % 2)))) });
  return carried(m, row, 'RightHand');
}
/** The chest side stays with the player, the far side follows the bone called Bellows, which only moves sideways. */
function accordion({ accordion: { row, at } }) {
  const m = new Mesh(), [x, y, z] = at.toArray(), H = 0.17, D = 0.095, red = linear(0x7a1512), cream = linear(0xe9dfc6), dark = linear(0x17120f), brass = linear(0xc79a3c), P = (paint, k) => ({ ...SKIN_PROPS, part: PART.accordion, w: () => (k ? { Bellows: 1 } : { Spine2: 1 }), paint });
  const end = (a, b, k) => m.box([x + (a + b) / 2, y, z], [Math.abs(b - a), H * 2, D * 2], P(() => red, k)).box([x + (a + b) / 2, y, z + D + 0.002], [Math.abs(b - a) * 0.6, H * 1.5, 0.004], P(() => brass, k));
  end(-0.2, -0.115, 0); end(0.03, 0.1, 1); const n = 14; m.grid(16, n * 2, (u, v) => { const j = Math.round(v * n * 2), out = j & 1 ? 1 : 0.88, a = -u * TAU, c = Math.cos(a), s = Math.sin(a), q = Math.max(Math.abs(c), Math.abs(s)); return [x - 0.115 + 0.145 * v, y + c / q * H * 0.97 * out, z + s / q * D * 0.95 * out]; }, { ...P(null, 0), w: (u, v) => ({ Spine2: 1 - v, Bellows: v }), paint: (u, v) => (Math.round(v * n * 2) & 1 ? cream : dark) }, true);
  m.box([x - 0.212, y, z + 0.055], [0.024, H * 1.9, 0.05], P(() => dark, 0)); for (let i = 0; i < 16; i++) m.box([x - 0.226, y - H * 0.88 + i * H * 0.1173, z + 0.06], [0.006, 0.0165, 0.042], P(() => cream, 0)); for (let i = 0; i < 12; i++) m.box([x + 0.103, y - 0.1 + (i % 6) * 0.04, z - 0.02 + (i > 5 ? 0.035 : 0)], [0.008, 0.012, 0.012], P(() => cream, 1));
  for (const q of m.v) { const { q: r, t } = row[RIDER.names.indexOf('Spine2')], b = r.clone().invert(); q.p.sub(t).applyQuaternion(b); q.n.applyQuaternion(b); } return m;
}
/** A double bass on its spike, leaning back on the player's shoulder. */
function bass() {
  const m = new Mesh(), foot = new V(-0.1, 0.13, 0.5), up = new V(0.44, 1.7, -0.24).normalize(), side = new V(1, 0, 0.12).addScaledVector(up, -new V(1, 0, 0.12).dot(up)).normalize(), face = new V().crossVectors(side, up), to = (a, b, c) => foot.clone().addScaledVector(side, a).addScaledVector(up, b).addScaledVector(face, c).toArray(), P = (c, k = 1) => ({ ...SKIN_PROPS, part: PART.bass, w: () => ({ Root: 1 }), paint: typeof c === 'function' ? c : () => linear(c).map((x) => x * k) });
  const wide = (h) => { const t = h / 1.08; return t <= 0 || t >= 1 ? 0.03 : (0.325 - 0.115 * step(0.1, 0.95, t)) * Math.sqrt(Math.sin(Math.PI * Math.min(1, t * 1.0)) ** 0.5) * (1 - 0.4 * Math.exp(-(((t - 0.57) / 0.09) ** 2))); };
  for (const f of [1, -1]) m.grid(8, 16, (u, v) => { const a = (u * 2 - 1) * f, h = v * 1.08, w = wide(h); return to(a * w, h, f * (0.085 + 0.022 * (1 - a * a) * Math.sin(Math.PI * v))); }, P((u, v) => { const e = Math.abs(u * 2 - 1), k = 1.15 - 0.6 * e ** 4; return linear(0x7a3a14).map((x) => x * k); }));
  for (const s of [1, -1]) m.grid(1, 16, (u, v) => to(s * wide(v * 1.08), v * 1.08, (0.5 - u) * s * 0.17), P(0x4a200c)); for (const s of [1, -1]) m.grid(1, 4, (u, v) => to(s * (0.075 + 0.02 * Math.sin(v * 6)) + (u - 0.5) * 0.012, 0.43 + v * 0.17, 0.108), P(0x0c0705));
  m.box([0, 0, 0], [0.05, 0.72, 0.035], P(0x17100c)); const last = m.v.length - 24; for (let i = last; i < m.v.length; i++) { const q = m.v[i].p, n = m.v[i].n; m.v[i].p = new V(...to(q.x * (1 - q.y * 0.3), q.y + 1.16, q.z + 0.118)); m.v[i].n = side.clone().multiplyScalar(n.x).addScaledVector(up, n.y).addScaledVector(face, n.z); }
  m.tube([to(0, 1.05, 0.06), to(0, 1.55, 0.075), to(0, 1.7, 0.05), to(0, 1.78, 0.085)], [0.034, 0.026, 0.03, 0.022], 6, P(0x4a200c), true).tube([to(0, 0.02, 0), to(0, -0.13, 0)], [0.008, 0.006], 5, P(0x9a9a9a)); for (const s of [-1.5, -0.5, 0.5, 1.5]) m.tube([to(s * 0.02, 0.2, 0.12), to(s * 0.018, 0.5, 0.165), to(s * 0.009, 1.55, 0.142)], 0.0022, 3, P(0xc9b27a)); m.tube([to(-0.06, 0.5, 0.11), to(0, 0.5, 0.16), to(0.06, 0.5, 0.11)], 0.012, 4, P(0xb98a52));
  return m;
}
/** The two light hammers of the Hackbrett. */
function sticks({ sticks: rows }) { const m = new Mesh(); for (const S of ['Left', 'Right']) { const { row, at, dir } = rows[S], a = at.toArray(), b = at.clone().addScaledVector(dir, 0.2), c = b.clone().add(new V(0, 0.018, 0.012)); m.add(carried(new Mesh().tube([a, b.toArray(), c.toArray()], [0.005, 0.0035, 0.007], 4, prop(PART.sticks, 0xd9b782, { [S + 'Hand']: 1 }), true), row, S + 'Hand')); } return m; }

const cloth = (b) => /Arm|Shoulder|Spine|Hips/.test(b);
/** Quilting on the jackets: a stitched line every few centimetres with the fabric billowing between. Drawn through the body's own surface so it meets across seams. */
function quilt(mesh, cell, dense) {
  const n = cell[2], k = new Float32Array(n * n).fill(1), A = RIDER.rest.LeftArm, D = RIDER.rest.LeftHand.clone().sub(A).normalize(), p = new V();
  for (const t of mesh.t) {
    const [a, b, c] = t.map((i) => mesh.v[i]), dom = Object.entries(a.w).sort((x, y) => y[1] - x[1])[0][0]; if (!cloth(dom)) continue; const [ax, ay, bx, by, cx, cy] = [a, b, c].flatMap((q) => q.raw.map((x) => x * n)), den = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy); if (Math.abs(den) < 1e-9) continue;
    for (let y = Math.max(0, Math.floor(Math.min(ay, by, cy)) - 1); y <= Math.min(n - 1, Math.ceil(Math.max(ay, by, cy))); y++) for (let x = Math.max(0, Math.floor(Math.min(ax, bx, cx)) - 1); x <= Math.min(n - 1, Math.ceil(Math.max(ax, bx, cx))); x++) {
      const l = ((by - cy) * (x + 0.5 - cx) + (cx - bx) * (y + 0.5 - cy)) / den, m = ((cy - ay) * (x + 0.5 - cx) + (ax - cx) * (y + 0.5 - cy)) / den; if (l < -0.1 || m < -0.1 || l + m > 1.1) continue;
      p.copy(a.p).multiplyScalar(l).addScaledVector(b.p, m).addScaledVector(c.p, 1 - l - m); const arm = /Arm/.test(dom), s = arm ? p.set(Math.abs(p.x), p.y, p.z).sub(A).dot(D) / dense : p.y / dense, f = s - Math.floor(s);
      k[y * n + x] = (0.62 + 0.38 * step(0, 0.16, Math.min(f, 1 - f))) * (0.86 + 0.28 * (arm ? 1 - f : f));
    }
  }
  shade(cell, (u, v) => k[Math.min(n - 1, (v * n) | 0) * n + Math.min(n - 1, (u * n) | 0)]);
}

/** Every body, close up and far away. */
export async function people(frames) {
  const out = {};
  for (const B of BODIES) {
    await place(tga(B.body + '_color.tga'), B.cell, B.region); await place(tga(B.head + '_color.tga'), B.face, headRegion(B.round, B.name === 'woman'));
    const use = [], pick = (mat, skip) => { const L = [], v = B.file.verts; for (let i = 0; i < v.length; i += 3) { if (v[i].mat !== mat) continue; const u = (v[i].uv[0] + v[i + 1].uv[0] + v[i + 2].uv[0]) / 3, w = (v[i].uv[1] + v[i + 1].uv[1] + v[i + 2].uv[1]) / 3; if (!skip?.(u, w)) L.push(v[i], v[i + 1], v[i + 2]); } return L; };
    const body = weld(pick(B.body)), head = weld(pick(B.head, (u, v) => u < 0.2 && v > 0.58));
    for (const q of body.v) q.raw = q.uv; if (B.name !== 'elder') quilt(body, B.cell, B.name === 'man' ? 0.072 : 0.056);
    body.each((q) => { const torso = Object.entries(q.w).reduce((s, [b, x]) => s + (cloth(b) && b !== 'Hips' ? x : 0), 0); q.p.addScaledVector(q.n, 0.012 * torso * step(0.98, 1.05, q.p.y)); q.uv = uvIn(B.cell, q.uv); }); // winter jackets are thicker than the source's
    head.each((q) => { const [u, v] = q.uv, e = Math.hypot((u - 0.5) / B.round[0], (v - B.round[1]) / B.round[2]); if (B.name === 'woman' && inBun(u, v)) q.part = PART.bun; else if (e > 1 && v < 0.45 && q.p.y > 1.7) q.part = PART.hair; q.uv = uvIn(B.face, q.uv); });
    const near = body.clone().simplify(1500), face = head.clone().simplify(900, { nw: 0.6, uw: 2 }), extras = [hat(head), scarf(body, head), backpack(body), beerInHand(frames), uprightSkis()]; if (B.name === 'woman') extras.push(longHair(), sticks(frames)); if (B.name === 'man') extras.push(tray(frames), bass()); if (B.name === 'elder') extras.push(accordion(frames));
    out[B.name] = new Mesh().add(near).add(face); for (const e of extras) out[B.name].add(e); console.log(B.name, near.t.length, face.t.length, 'triangles, with extras', out[B.name].t.length);
    if (B.name === 'man') { const f = new Mesh().add(body.clone().simplify(230, { error: 0.3, uw: 0.5 })).add(head.clone().simplify(70, { error: 0.4, uw: 0.5 })), small = hat(head, 7, 2, true), hair = longHair().simplify(16, { error: 0.6 }); out.far = f.add(small).add(hair).add(uprightSkis().simplify(24, { error: 0.5 })).add(rideGear(frames.sole, frames.palm, frames.board).simplify(90, { error: 0.6 })); console.log('far', out.far.t.length); }
  }
  const cell = [0, 1024, 768, 512]; await place(RIDER.image, cell, (u, v, r, g, b) => { const helmet = u > 0.68 && v > 0.37 && v < 0.69 && u < 0.9; if (r > g * 3 && r > 0.1 && (u < 0.667 || v > 0.37)) return [JACKET, 1]; if (helmet && r > 0.45 && Math.abs(r - b) < 0.35) return [HAIR, 1]; if (u < 0.667 && v < 0.46 && Math.abs(u - 0.333) > 0.13) return [TROUSERS, 1]; return [0, 0]; });
  const skier = weld([...RIDER.body]); skier.each((q) => { q.uv = uvIn(cell, q.uv); }); const lens = weld([...RIDER.lens]); lens.each((q) => { q.uv = PLAIN; q.paint = linear(0x9a4a1c); });
  out.flyer = skier.clone().simplify(300, { error: 0.3, uw: 0.5 }).add(lens.clone().simplify(20, { error: 0.5 }));
  out.skier = new Mesh().add(skier.simplify(1350)).add(lens.simplify(60, { error: 0.3 })).add(rideGear(frames.sole, frames.palm, frames.board)).add(backpack(skier)); console.log('skier', out.skier.t.length);
  return out;
}
const beerInHand = ({ grip }) => { const m = beer(); for (const q of m.v) { q.p.applyQuaternion(grip.q).add(grip.p); q.n.applyQuaternion(grip.q); q.w = { RightHand: 1 }; } return m; };
