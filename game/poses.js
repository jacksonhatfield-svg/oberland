// Target poses for the sports, written as numbers the solver in character.js springs towards.
// Frame: +Y head-ward, +Z the way the rider faces, +X the rider's left. Metres and radians.
// Rotations are [pitch, yaw, roll]: pitch + leans forward, yaw + turns left, roll + leans right.
import { SKI_STAND, BOARD_STAND, BOARD_STANCE, BOARD_ANGLE, POGO_BAR, POLE } from './gear.js';

// Channel offsets in the pose vector. Hands and elbows are relative to the chest; everything else is in the rider's frame.
export const K = { hip: 0, hipR: 3, chest: 6, head: 9, fL: 12, fLR: 15, kL: 18, fR: 21, fRR: 24, kR: 27, hL: 30, eL: 33, hR: 36, eR: 39, gL: 42, gR: 45, grip: 48, curl: 50, load: 52 };
export const SIZE = 53;
// Spring stiffness (rad/s) per channel: feet track the snow, the trunk follows, the arms lag behind it.
export const OMEGA = new Float32Array(SIZE);
for (const [k, n, w] of [['hip', 3, 17], ['hipR', 3, 13], ['chest', 3, 11], ['head', 3, 9], ['fL', 3, 30], ['fLR', 3, 24], ['kL', 3, 14], ['fR', 3, 30], ['fRR', 3, 24], ['kR', 3, 14], ['hL', 3, 9.5], ['eL', 3, 9], ['hR', 3, 9.5], ['eR', 3, 9], ['gL', 3, 13], ['gR', 3, 13], ['grip', 2, 14], ['curl', 2, 12], ['load', 1, 20]]) OMEGA.fill(w, K[k], K[k] + n);

/** Height of a bench above the floor, and of a table above the bench. */
export const SEAT = 0.46, TABLE = 0.3;
const mix = (a, b, t) => a + (b - a) * t, clamp = (x, a, b) => Math.min(b, Math.max(a, x));
const set = (t, k, x, y, z) => { t[k] = x; t[k + 1] = y; t[k + 2] = z; };
/** Both hands, mirrored: position and elbow direction, chest-relative, for the left side. */
const arms = (t, x, y, z, ex = 0.5, ey = -0.6, ez = -0.6) => { set(t, K.hL, x, y, z); set(t, K.hR, -x, y, z); set(t, K.eL, ex, ey, ez); set(t, K.eR, -ex, ey, ez); };
const base = (t) => { t.fill(0); set(t, K.hip, 0, 0.89, 0); set(t, K.fL, 0.1, 0, 0); set(t, K.fR, -0.1, 0, 0); set(t, K.kL, 0.12, 0, 1); set(t, K.kR, -0.12, 0, 1); arms(t, 0.3, -0.42, 0.06); set(t, K.gL, 0, 1, 0); set(t, K.gR, 0, 1, 0); t[K.curl] = t[K.curl + 1] = 0.25; };

/*
 * s (filled by the character every frame): time, speed, crouch 0..1, lean (signed, + = right, radians), extra (part of the lean the root does not
 * already carry), edge (ski roll against the snow), nx/nz (slope: height falls by nx per metre of x, nz per metre of z), load, tuck, brake, air 0..1,
 * reach 0..1 (legs extending for a landing), grab, look (-1..1 into the turn), sw (riding backwards), rough (terrain chatter), hold, sip and clink 0..1 (a hand round the glass, the glass at the mouth, or held out), dip (landing compression), ax/az (felt acceleration).
 */
export const POSES = {
  ski(t, s) {
    base(t); const L = s.lean, l = Math.abs(L), side = Math.sign(L), a = s.air, c = clamp(s.crouch + s.dip * 0.5, 0, 1.15), ground = 1 - a;
    const h = mix(0.8, 0.52, c) + SKI_STAND - 0.075 * (s.load - 1) * ground + a * 0.03, half = mix(0.115, 0.13, Math.min(1, l * 1.4)), lift = a * (1 - s.reach) * (0.17 + 0.1 * s.grab);
    // feet on the snow plane; the inside ski leads a little and both skis roll onto the edge
    for (const [f, r, k, sg] of [[K.fL, K.fLR, K.kL, 1], [K.fR, K.fRR, K.kR, -1]]) {
      const x = sg * half, z = -sg * side * 0.09 * l, inside = Math.max(0, -sg * side) * l;
      set(t, f, x + s.grab * sg * 0.03, SKI_STAND - (s.nx * x + s.nz * z) * ground + lift + s.rough * 0.008 * Math.sin(s.time * 31 + sg * 0.4), z + lift * 0.25);
      set(t, r, Math.atan(s.nz) * ground - a * 0.16 * (1 - s.reach) + s.grab * 0.28 * sg, sg * a * 0.05, -Math.atan(s.nx) * ground + s.edge * ground - sg * s.grab * 0.35);
      set(t, k, sg * (0.1 + 0.2 * inside) - Math.sin(L) * 0.35 * ground, 0, 1);
    }
    const E = s.extra, in_ = Math.sin(L) * 0.07 * ground; // hips drop inside the turn, shoulders stay level over the outside ski
    set(t, K.hip, -Math.sin(E) * h - in_, Math.cos(E) * h - l * 0.05 * ground, mix(-0.07, -0.2, c) + s.nz * -0.12 * ground + lift * 0.4);
    set(t, K.hipR, mix(0.32, 0.62, c) - a * 0.1, L * 0.22, E - L * 0.12);
    set(t, K.chest, mix(0.62, 1.16, c) - 0.18 * s.reach * a - s.az * 0.012 + a * 0.05, L * 0.5 + s.sw * 0.7, E - L * 0.62 - s.grab * 0.25);
    set(t, K.head, mix(0.12, 0.2, c), -L * 0.55 + s.sw * 2.1 + s.look * 0.2, E - L * 0.75);
    if (s.eyes) { t[K.chest] -= 0.5 * s.eyes; t[K.hip + 2] -= 0.12 * s.eyes; } // seen from inside: a taller back, so the skis are ahead of the eyes and not under them
    // hands: wide and forward, dropped low together in a tuck, thrown out in the air
    const k = s.tuck * (1 - a), o = l * side; // o > 0 leaning right: left (outside) hand reaches forward, right hand stays low
    set(t, K.hL, mix(0.37, 0.12, k) + a * 0.16 - s.ax * 0.006, mix(-0.17, -0.05, k) + a * 0.13 - o * 0.1 + 0.02 * Math.sin(s.time * 2.3), mix(0.37, 0.43, k) - a * 0.1 + o * 0.12);
    set(t, K.hR, -mix(0.37, 0.12, k) - a * 0.16 - s.ax * 0.006, mix(-0.17, -0.05, k) + a * 0.13 + o * 0.1 + 0.02 * Math.sin(s.time * 2.1 + 1), mix(0.37, 0.43, k) - a * 0.1 - o * 0.12);
    if (s.eyes) for (const h of [K.hL, K.hR]) { t[h + 1] += 0.21 * s.eyes; t[h + 2] += 0.22 * s.eyes; }
    set(t, K.eL, 0.5, -0.8, -0.4); set(t, K.eR, -0.5, -0.8, -0.4);
    t[K.grip] = t[K.grip + 1] = 1; t[K.curl] = t[K.curl + 1] = 1; t[K.load] = s.load;
  },
  board(t, s) {
    base(t); const L = s.lean, l = Math.abs(L), a = s.air, ground = 1 - a, c = clamp(s.crouch + s.dip * 0.5, 0, 1.15), toe = Math.max(0, L), heel = Math.max(0, -L);
    const h = mix(0.82, 0.55, c) + BOARD_STAND - 0.075 * (s.load - 1) * ground, lift = a * (1 - s.reach) * (0.2 + 0.12 * s.grab), pop = a * s.pop * 0.14;
    const p = Math.atan(s.nz) * ground + s.edge * ground, r = -Math.atan(s.nx) * ground + pop * 1.4;
    for (const [f, q, k, sg, turn] of [[K.fL, K.fLR, K.kL, 1, BOARD_ANGLE[0]], [K.fR, K.fRR, K.kR, -1, BOARD_ANGLE[1]]]) {
      const x = sg * BOARD_STANCE; set(t, f, x, BOARD_STAND - s.nx * x * ground + lift + sg * pop, s.track * -x * 0.9);
      set(t, q, p, turn + s.track, r); set(t, k, sg * 0.28, 0, 1);
    }
    const E = s.extra;
    // toeside: hips pressed over the edge, chest up. Heelside: sit into the turn like a chair
    set(t, K.hip, 0.02 + a * 0.02, Math.cos(E) * h - heel * 0.12 * ground, Math.sin(E) * h + toe * 0.12 * ground - heel * 0.2 * ground - mix(0.05, 0.12, c));
    set(t, K.hipR, mix(0.18, 0.4, c) - toe * 0.3 + heel * 0.35, 0.3 + s.sw * -0.6 + s.grab * 0.1, 0);
    set(t, K.chest, mix(0.36, 0.72, c) + E * 0.6 - toe * 0.25 + heel * 0.42 + s.grab * 0.35, 0.62 + L * -0.2 + s.sw * -1.24, 0.06 - s.grab * 0.35);
    set(t, K.head, 0.16 - E * 0.3, 1.18 + s.sw * -2.3 - L * 0.15, 0);
    if (s.eyes) { t[K.hip] -= 0.22 * s.eyes * (1 - 2 * s.sw); t[K.chest] -= 0.12 * s.eyes; } // weight over the tail, so the nose shows
    set(t, K.hL, 0.5 + a * 0.05, -0.02 + a * 0.12 + l * 0.05 + 0.02 * Math.sin(s.time * 2.1), 0.2 + heel * 0.16); set(t, K.hR, -0.42 - a * 0.08, -0.04 + a * 0.16 + l * 0.12, 0.02 + heel * 0.3 + 0.02 * Math.sin(s.time * 1.9));
    set(t, K.eL, 0.3, -0.8, -0.5); set(t, K.eR, -0.4, -0.8, -0.4); t[K.curl] = t[K.curl + 1] = 0.45; t[K.load] = s.load;
  },
  pogo(t, s) {
    base(t); const c = clamp(s.crouch + s.dip * 0.3, 0, 1), h = mix(0.84, 0.5, c), y = s.sole, bar = y + POGO_BAR * Math.cos(0.1) - 0.02, z = 0.03 + POGO_BAR * Math.sin(0.1);
    for (const [f, q, k, sg] of [[K.fL, K.fLR, K.kL, 1], [K.fR, K.fRR, K.kR, -1]]) { set(t, f, sg * 0.125, y, 0.01); set(t, q, 0.08, sg * 0.16, 0); set(t, k, sg * mix(0.35, 0.8, c), 0, 1); }
    set(t, K.hip, 0, y + h, mix(-0.08, -0.26, c)); set(t, K.hipR, mix(0.12, 0.5, c), 0, 0); set(t, K.chest, mix(0.16, 0.62, c), 0, 0); set(t, K.head, mix(0.05, 0.12, c), s.look * 0.3, 0); if (s.eyes) { t[K.hip + 2] -= 0.17 * s.eyes; t[K.chest] -= 0.1 * s.eyes; }
    s.fixL.set(0.215, bar, z); s.fixR.set(-0.215, bar, z); s.fix = 1; // the hands stay on the handlebar whatever the chest does
    set(t, K.eL, 0.8, -0.4, -0.45); set(t, K.eR, -0.8, -0.4, -0.45); set(t, K.gL, 0.97, 0.05, 0.2); set(t, K.gR, 0.97, -0.05, -0.2); t[K.grip] = 1; t[K.grip + 1] = -1; t[K.curl] = t[K.curl + 1] = 1;
  },
  wing(t, s) { // origin at the hips, flying head first with the chest to the ground
    base(t); const w = s.spread, b = 0.01 * s.rough, f = (k) => b * Math.sin(s.time * 37 + k);
    set(t, K.hip, 0, 0, 0); set(t, K.hipR, 0.1 - s.flare * 0.12, 0, s.lean * 0.12); set(t, K.chest, -0.1 - s.flare * 0.16, 0, s.lean * 0.2); set(t, K.head, -0.62 - s.flare * 0.15, -s.lean * 0.35, 0);
    for (const [q, r, k, sg] of [[K.fL, K.fLR, K.kL, 1], [K.fR, K.fRR, K.kR, -1]]) { set(t, q, sg * mix(0.12, 0.4, w) + f(sg), -0.84 + mix(-0.03, 0.07, w), -0.05 - s.flare * 0.03 + f(sg * 3)); set(t, r, 1.3, sg * 0.25, 0); set(t, k, sg * 0.3, 0, 1); }
    const q = s.eyes ? 1 : 0, x = mix(mix(0.42, 0.74, w), 0.86, q), y = mix(mix(-0.36, 0.0, w), 0.1, q); // hands relative to the chest; the inside arm drops to bank. Seen through his own eyes the arms are straight, or an elbow hides its hand
    set(t, K.hL, x + f(5), y + s.lean * 0.12, -0.03 + f(6)); set(t, K.hR, -x + f(7), y - s.lean * 0.12, -0.03 + f(8)); set(t, K.eL, 0.1, 1, -0.5); set(t, K.eR, -0.1, 1, -0.5); t[K.curl] = t[K.curl + 1] = 0.35;
  },
  superman(t, s) { // jet wing at speed: a clean arrow, arms swept back just off the thighs
    base(t); const f = 0.006 * s.rough, w = s.lean;
    set(t, K.hip, 0, 0, 0); set(t, K.hipR, 0.03, 0, 0); set(t, K.chest, -0.1, 0, w * 0.12); set(t, K.head, -0.7, -w * 0.4, 0);
    for (const [q, r, k, sg] of [[K.fL, K.fLR, K.kL, 1], [K.fR, K.fRR, K.kR, -1]]) { set(t, q, sg * 0.1 + f * Math.sin(s.time * 33 + sg), -0.88, -0.09 + sg * w * 0.05); set(t, r, 1.38, sg * 0.12, 0); set(t, k, sg * 0.2, 0, 1); }
    const o = 0.34 - 0.08 * s.boost; set(t, K.hL, o, -0.4 + w * 0.12, 0.06); set(t, K.hR, -o, -0.4 - w * 0.12, 0.06); set(t, K.eL, 0.7, 0, -0.7); set(t, K.eR, -0.7, 0, -0.7); t[K.curl] = t[K.curl + 1] = 0.12;
  },
  hover(t, s) { // standing on the thrust: toes down, one knee up, palms trimming the balance
    base(t); const q = Math.sin(s.time * 1.7), r = Math.sin(s.time * 2.3 + 1);
    set(t, K.hip, 0, 0, 0); set(t, K.hipR, 0.12 + 0.02 * q, 0, 0.02 * r); set(t, K.chest, 0.1 + 0.03 * r, 0, -0.03 * r); set(t, K.head, 0.12, 0, 0);
    set(t, K.fL, 0.12, -0.6 + 0.02 * q, -0.08); set(t, K.fR, -0.13, -0.84 + 0.015 * r, -0.05); set(t, K.fLR, 0.95, 0.15, 0); set(t, K.fRR, 1.05, -0.15, 0); set(t, K.kL, 0.35, 0, 1); set(t, K.kR, -0.2, 0, 1);
    set(t, K.hL, 0.47, -0.27 + 0.03 * r, 0.1); set(t, K.hR, -0.47, -0.27 + 0.03 * q, 0.1); set(t, K.eL, 0.6, 0.2, -0.8); set(t, K.eR, -0.6, 0.2, -0.8); t[K.curl] = t[K.curl + 1] = 0.1;
  },
  fall(t, s) { // airborne on foot: arms up and out for balance, legs reaching for the ground
    base(t); const q = s.time * 9, w = 0.09 * Math.min(1, s.airTime * 0.8);
    set(t, K.hip, 0, 0.9, 0); set(t, K.hipR, 0.1, 0, 0); set(t, K.chest, 0.2, 0.05, 0); set(t, K.head, 0.25, 0, 0);
    set(t, K.fL, 0.13, 0.2, 0.2); set(t, K.fR, -0.15, 0.1, -0.16); set(t, K.fLR, 0.05, 0.1, 0); set(t, K.fRR, 0.5, -0.1, 0); set(t, K.kL, 0.3, 0, 1); set(t, K.kR, -0.3, 0, 1);
    set(t, K.hL, 0.55 + w * Math.cos(q), 0.16 + w * Math.sin(q), 0.12); set(t, K.hR, -0.55 + w * Math.cos(q + 2), 0.12 + w * Math.sin(q + 2), 0.16); set(t, K.eL, 0.3, -1, -0.3); set(t, K.eR, -0.3, -1, -0.3);
  },
  chute(t, s) { // sitting in the harness with a toggle in each hand; the pulled side comes down
    base(t); const q = Math.sin(s.time * 1.3), pull = (sg) => clamp(0.3 * s.flare + Math.max(0, sg * -s.lean) * 0.6, 0, 0.62);
    set(t, K.hip, 0, 0.92, -0.02); set(t, K.hipR, -0.1, 0, 0); set(t, K.chest, -0.02, 0, s.lean * 0.12); set(t, K.head, 0.12, -s.lean * 0.7, 0);
    for (const [f, r, k, sg] of [[K.fL, K.fLR, K.kL, 1], [K.fR, K.fRR, K.kR, -1]]) { set(t, f, sg * 0.13, 0.13 - s.flare * 0.08, 0.17 + sg * 0.03 * q + s.flare * 0.1); set(t, r, 0.45 - s.flare * 0.5, sg * 0.15, 0); set(t, k, sg * 0.3, 0, 1); }
    set(t, K.hL, 0.27, 0.56 - pull(1), 0.1); set(t, K.hR, -0.27, 0.56 - pull(-1), 0.1); set(t, K.eL, 0.9, -0.5, -0.2); set(t, K.eR, -0.9, -0.5, -0.2); set(t, K.gL, 1, 0, 0.1); set(t, K.gR, 1, 0, -0.1); t[K.grip] = 0.5; t[K.grip + 1] = -0.5; t[K.curl] = t[K.curl + 1] = 1;
  },
  stand(t, s) { // at ease: the weight goes from one leg to the other every few seconds, hands loose, eyes on the view
    base(t); const w = Math.sin(s.time * 0.42) + 0.35 * Math.sin(s.time * 0.97 + 1), k = clamp(w * 1.4, -1, 1), b = Math.sin(s.time * 1.5), l = Math.max(0, -k), r = Math.max(0, k);
    set(t, K.hip, k * -0.035, 0.872 - 0.01 * Math.abs(k), 0.01); set(t, K.hipR, 0.02, 0.05 * k, k * 0.055); set(t, K.chest, 0.045 + 0.012 * b, 0.06 * k, k * -0.03); set(t, K.head, 0.02 + 0.03 * Math.sin(s.time * 0.31), 0.3 * Math.sin(s.time * 0.23) + 0.08 * w, 0);
    set(t, K.fL, 0.125, 0, 0.01 + 0.05 * r); set(t, K.fR, -0.125, 0, 0.01 + 0.05 * l); set(t, K.fLR, 0, 0.2, 0); set(t, K.fRR, 0, -0.2, 0); set(t, K.kL, 0.25, 0, 1); set(t, K.kR, -0.25, 0, 1);
    set(t, K.hL, 0.27, -0.44 + 0.006 * b, 0.05 + 0.02 * r); set(t, K.hR, -0.27, -0.44 + 0.006 * b, 0.05 + 0.02 * l); set(t, K.eL, 0.6, -0.4, -0.7); set(t, K.eR, -0.6, -0.4, -0.7);
  },
  sit(t, s) { // the root is on the seat, the floor SEAT below it
    base(t); const b = Math.sin(s.time * 1.4); set(t, K.hip, 0, 0.115, -0.03); set(t, K.hipR, -0.1, 0, 0); set(t, K.chest, 0.07 + 0.012 * b, 0.03 * Math.sin(s.time * 0.4), 0); set(t, K.head, 0.02, 0.22 * Math.sin(s.time * 0.27), 0);
    set(t, K.fL, 0.15, -SEAT, 0.4); set(t, K.fR, -0.14, -SEAT, 0.33); set(t, K.fLR, 0, 0.18, 0); set(t, K.fRR, 0, -0.14, 0); set(t, K.kL, 0.12, 0, 1); set(t, K.kR, -0.12, 0, 1);
    set(t, K.hL, 0.16, -0.37, 0.29); set(t, K.hR, -0.16, -0.37, 0.27); set(t, K.eL, 0.7, -0.3, -0.6); set(t, K.eR, -0.7, -0.3, -0.6); t[K.curl] = t[K.curl + 1] = 0.35;
  },
  drink(t, s) { // seated at a table with a glass; the character moves the right hand between the table, the mouth and a neighbour
    POSES.sit(t, s); const q = s.sip; set(t, K.chest, 0.13 - 0.12 * q + 0.012 * Math.sin(s.time * 1.4), -0.1 * s.clink, -0.05 * s.clink); set(t, K.head, 0.03 - 0.2 * q, (0.3 + 0.12 * Math.sin(s.time * 0.23)) * (1 - q) - 0.75 * s.clink, 0);
    s.fixL.set(0.2, TABLE + 0.02, 0.43); s.fix = 1; set(t, K.eL, 0.8, -0.5, -0.4); set(t, K.eR, -0.75, -0.55, -0.35); set(t, K.gL, -0.6, 0.35, -0.7); t[K.grip] = 0; t[K.grip + 1] = s.hold; t[K.curl] = 0.1; t[K.curl + 1] = mix(0.12, 0.62, s.hold);
  },
};
POSES.tumble = POSES.fall;

/** Where a ski pole should point: up-axis of the held pole, so that its basket trails just above, or bites, the snow. h: hand height above the snow. */
export function poleAxis(out, side, h, s, plant) {
  const reach = clamp((h - 0.03 - 0.07 * (1 - plant)) / POLE, 0.12, 1), back = Math.sqrt(1 - reach * reach); // on the ground the tip hangs just clear, or touches when planting
  const swing = mix(1, -0.55, plant);
  out.set(side * -0.12, reach, back * swing).normalize();
  if (s.tuck > 0) { out.x = mix(out.x, 0, s.tuck); out.y = mix(out.y, 0.16, s.tuck); out.z = mix(out.z, 1, s.tuck); }
  if (s.air > 0) { out.x = mix(out.x, side * -0.3, s.air); out.y = mix(out.y, 0.72, s.air); out.z = mix(out.z, 0.62, s.air); }
  return out.normalize();
}
