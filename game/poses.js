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
/** A hand put where the rider's own frame has it, in metres from the chest, whichever way the chest is pitched (p) and turned (y): the pose keeps hands as the chest carries them. */
const hand = (t, k, p, y, X, Y, Z) => { const x = X * Math.cos(y) - Z * Math.sin(y), z = X * Math.sin(y) + Z * Math.cos(y); set(t, k, x, Y * Math.cos(p) + z * Math.sin(p) - 0.12, z * Math.cos(p) - Y * Math.sin(p)); };
const base = (t) => { t.fill(0); set(t, K.hip, 0, 0.89, 0); set(t, K.fL, 0.1, 0, 0); set(t, K.fR, -0.1, 0, 0); set(t, K.kL, 0.12, 0, 1); set(t, K.kR, -0.12, 0, 1); arms(t, 0.3, -0.42, 0.06); set(t, K.gL, 0, 1, 0); set(t, K.gR, 0, 1, 0); t[K.curl] = t[K.curl + 1] = 0.25; };

/** How much a rider is simply sliding straight on: not turning, tucked, braking, tail first, in the air or standing. Only then does the relaxed stance below show. */
const straight = (s, sw = s.sw) => (1 - s.air) * (1 - s.tuck) * (1 - s.brake) * (1 - sw) * (1 - clamp(Math.abs(s.lean) / 0.22, 0, 1)) * clamp(s.speed / 2.5, 0, 1);
/** The weight going from one foot to the other and back, -1..1 (+ = onto the right): briskly while sliding, every few seconds while standing. */
const shift = (s, st, rest) => st * 0.7 * (Math.sin(s.time * 1.9) + 0.45 * Math.sin(s.time * 3.7 + 1)) + rest * 0.8 * clamp(1.4 * (Math.sin(s.time * 0.42) + 0.35 * Math.sin(s.time * 0.97 + 1)), -1, 1);
/** Metres the hips give to the ground passing under a rider going straight: ripples of the piste met faster the faster he goes, and whatever his own suspension felt (bob). */
const give = (s, st) => st * (0.35 + 0.65 * clamp(s.speed / 22, 0, 1)) * (0.03 * Math.sin(s.dist * 0.5) + 0.018 * Math.sin(s.dist * 1.3 + 2)) + st * 0.014 * Math.sin(s.time * 0.9 + 2) - 0.12 * Math.max(0, -s.bob) * (1 - s.air);

/** Shoulder to wrist with a straight arm. */
const ARM_LEN = 0.557;
/**
 * The air on the arms of a wingsuit flyer. Each arm is a spring that is a little too soft: turbulence, the load of a turn and a badly caught trick push it,
 * and it swings back past the middle once. d: up, s: swept back (radians, left and right), buzz: metres of shaking asked for, most of which the pose spring takes out again.
 */
function airArms(s) {
  const W = (s.suit ||= { d: [0, 0], dv: [0, 0], s: [0, 0], sv: [0, 0], t: s.time, buzz: 0, wob: 0 }), dt = clamp(s.time - W.t, 0, 0.1), n = Math.ceil(dt / 0.012), h = dt / Math.max(1, n), v = clamp(s.speed / 55, 0, 1.3), T = s.time;
  W.t = s.time; W.wob = s.wob * Math.sin(T * 9.5); W.buzz = 0.3 * v * v * (0.3 + 0.7 * s.prox + 0.3 * s.flare + 0.4 * s.boost) * s.spread;
  const g = clamp((s.load * 2 - 1) * 0.1, -0.12, 0.26), a = v * (0.55 + 0.6 * s.prox);
  for (let i = 0; i < 2; i++) {
    const sg = i ? -1 : 1, q = i * 2.4, up = g + a * (0.075 * Math.sin(T * 1.7 + q) + 0.06 * Math.sin(T * 3.9 + q * 2.3) + 0.035 * Math.sin(T * 7.1 + q * 3.1)) + sg * W.wob * 0.55, aft = a * (0.05 * Math.sin(T * 1.3 + 1 + q) + 0.035 * Math.sin(T * 3.1 + q * 1.7)) - 0.25 * s.wob * Math.abs(Math.sin(T * 9.5 + i));
    for (let k = 0; k < n; k++) { W.dv[i] += ((up - W.d[i]) * 200 - W.dv[i] * 13) * h; W.d[i] += W.dv[i] * h; W.sv[i] += ((aft - W.s[i]) * 170 - W.sv[i] * 13) * h; W.s[i] += W.sv[i] * h; }
  }
  return W;
}

/*
 * s (filled by the character every frame): time, speed, crouch 0..1, lean (signed, + = right, radians), extra (part of the lean the root does not
 * already carry), edge (ski roll against the snow), nx/nz (slope: height falls by nx per metre of x, nz per metre of z), load, tuck, brake, air 0..1,
 * reach 0..1 (legs extending for a landing), grab, look (-1..1 into the turn), sw (riding backwards), rough (terrain chatter), hold, sip and clink 0..1 (a hand round the glass, the glass at the mouth, or held out), dip (landing compression), ax/az (felt acceleration),
 * trick 0..1 (how tightly a wingsuit flyer is folded in the middle of a trick), kind (-1 backflip, 1 front flip, ±2 barrel roll to the right or left), wob 0..1 (caught it badly), prox 0..1 (rock close by).
 */
export const POSES = {
  ski(t, s) {
    base(t); const L = s.lean, l = Math.abs(L), side = Math.sign(L), a = s.air, ground = 1 - a, T = s.time;
    // what keeps him from being a statue: st, sliding straight on, a little lower the faster he goes; rest, standing on his skis; the weight going from ski to ski; the knees giving to the ground; and in the air g, a grab, rise, the first moment after the lip, and bal, arms that keep the balance
    const st = straight(s), c = clamp(s.crouch + s.dip * 0.5 + 0.1 * st * clamp((s.speed - 12) / 22, 0, 1), 0, 1.15), rest = ground * (1 - s.tuck) * (1 - s.brake) * (1 - s.sw) * (1 - clamp(s.speed / 2.5, 0, 1)), v = clamp(s.speed / 22, 0, 1), sway = shift(s, st, rest), bob = give(s, st), breath = rest * Math.sin(T * 1.5);
    const g = s.grab * a, rise = a * clamp(1 - s.airTime / 0.4, 0, 1), bal = a * (1 - s.grab) * (0.6 + 0.4 * clamp(s.airTime / 1.2, 0, 1)), see = Math.sin(T * 2.4) + 0.4 * Math.sin(T * 4.1 + 2);
    const h = mix(0.8, 0.52, c) + SKI_STAND - 0.075 * (s.load - 1) * ground + a * 0.03 - bob, half = mix(0.115, 0.13, Math.min(1, l * 1.4)), lift = a * (1 - s.reach) * (0.21 + 0.16 * s.grab) * (1 - 0.45 * rise) * (1 + 0.14 * bal * Math.sin(T * 1.7 + 1)), up = 1 - 0.75 * s.sw * ground; // tail first he stands up to look over his shoulder: bent low and twisted, one arm would stick out behind him
    // feet on the snow plane; the inside ski leads a little and both skis roll onto the edge. In a grab both legs are kicked out to the right and up, to where the right hand is
    for (const [f, r, k, sg] of [[K.fL, K.fLR, K.kL, 1], [K.fR, K.fRR, K.kR, -1]]) {
      const x = sg * half, z = -sg * side * 0.09 * l + sg * 0.04 * sway * st, inside = Math.max(0, -sg * side) * l;
      set(t, f, x + s.grab * sg * 0.03 - 0.17 * g, SKI_STAND - (s.nx * x + s.nz * z) * ground + lift + s.rough * 0.008 * Math.sin(s.time * 31 + sg * 0.4) + (sg < 0 ? 0.05 * g : 0), z + lift * 0.25 + sg * 0.035 * bal * Math.sin(T * 1.3));
      set(t, r, Math.atan(s.nz) * ground - a * 0.16 * (1 - s.reach) + s.grab * 0.3 * sg, sg * a * 0.05 + 0.32 * g, -Math.atan(s.nx) * ground + s.edge * ground - sg * s.grab * 0.2 - 0.5 * g + 0.03 * sway * st);
      set(t, k, sg * (0.1 + 0.2 * inside) - Math.sin(L) * 0.35 * ground, 0, 1);
    }
    const E = s.extra, in_ = Math.sin(L) * 0.07 * ground; // hips drop inside the turn, shoulders stay level over the outside ski
    set(t, K.hip, -Math.sin(E) * h - in_ - 0.04 * sway + 0.05 * g, Math.cos(E) * h - l * 0.05 * ground, mix(-0.07, -0.2, c) + s.nz * -0.12 * ground + lift * 0.4);
    set(t, K.hipR, mix(0.32, 0.62, c) - a * 0.1, L * 0.22, E - L * 0.12 + 0.07 * sway);
    set(t, K.chest, mix(0.62, 1.16, c * up) - 0.18 * s.reach * a - s.az * 0.012 + a * 0.05 - 0.38 * g + bob * 1.5 + 0.012 * breath, L * 0.5 + s.sw * mix(0.45, 0.7, a) + 0.06 * sway * st + 0.06 * bal * Math.sin(T * 1.1), E - L * 0.62 - s.grab * 0.5 - 0.05 * sway + 0.08 * bal * see);
    set(t, K.head, mix(0.12, 0.2, c), -L * 0.55 + s.sw * 2.1 + s.look * 0.2 + 0.07 * st * Math.sin(T * 0.8 + 0.5) + 0.2 * rest * Math.sin(T * 0.23), E - L * 0.75);
    if (s.eyes) { t[K.chest] -= 0.5 * s.eyes; t[K.hip + 2] -= 0.12 * s.eyes; } // seen from inside: a taller back, so the skis are ahead of the eyes and not under them
    // hands: wide and forward in a turn; going straight they come in, forward and lower, the more the faster he goes, and are never quite still; dropped low together in a tuck.
    // In the air they are carried in front of him and work against each other for balance: up off the lip, wide and low for the landing
    const k = s.tuck * (1 - a) * (1 - 0.9 * s.sw), o = l * side, r = st * (0.4 + 0.6 * v); // tail first he looks over his shoulder, and hands held together would end up behind his back. // o > 0 leaning right: left (outside) hand reaches forward, right hand stays low
    for (const [H, sg, n] of [[K.hL, 1, 0], [K.hR, -1, 1]]) set(t, H,
      sg * (mix(0.37, 0.12, k) - 0.09 * r + a * (0.09 + 0.08 * s.reach + 0.03 * rise)) - s.ax * 0.006 + 0.03 * bal * Math.sin(T * 1.6 + n * 2),
      mix(-0.17, -0.05, k) + a * (0.03 + 0.11 * rise - 0.02 * s.reach) - sg * o * 0.1 + 0.02 * Math.sin(T * (2.3 - 0.2 * n) + n) + st * (0.035 * Math.sin(T * 3.1 + n * 2) + sg * 0.05 * sway) + sg * 0.12 * bal * see,
      mix(0.37, 0.43, k) + 0.08 * r - a * 0.1 * s.reach + sg * o * 0.12 + st * 0.04 * Math.sin(T * 2.1 + n * 3) + 0.06 * bal * Math.sin(T * 1.9 + n * 2.5));
    if (g > 0) { const q = [0, 0, 0]; hand(q, 0, t[K.chest], t[K.chest + 1], 0.52, 0.36, -0.02); for (let i = 0; i < 3; i++) t[K.hL + i] = mix(t[K.hL + i], q[i], g); } // in a grab the free arm is thrown out to the side and up, where it is seen from behind
    const bt = s.sw * s.tuck * ground; if (bt > 0) { const q = [0, 0, 0]; for (const [H, sg] of [[K.hL, 1], [K.hR, -1]]) { hand(q, 0, t[K.chest], t[K.chest + 1], sg * 0.17, -0.3, 0.27); for (let i = 0; i < 3; i++) t[H + i] = mix(t[H + i], q[i], bt); } } // tucked tail first the hands rest over the knees, in front of him whichever way the shoulders are turned, and no arm is left out behind
    if (s.eyes) for (const h of [K.hL, K.hR]) { t[h + 1] += 0.21 * s.eyes; t[h + 2] += 0.22 * s.eyes; }
    const wide = a * (1 - s.grab); set(t, K.eL, 0.5 + 0.4 * wide, -0.8 + 0.6 * g + 0.25 * wide, -0.4); set(t, K.eR, -0.5 - 0.4 * wide, -0.8 + 0.25 * wide, -0.4); // in the air the elbows are out, as on somebody keeping his balance
    t[K.grip] = t[K.grip + 1] = 1; t[K.curl] = t[K.curl + 1] = 1; t[K.load] = s.load;
  },
  board(t, s) {
    base(t); const L = s.lean, l = Math.abs(L), a = s.air, ground = 1 - a, c = clamp(s.crouch + s.dip * 0.5, 0, 1.15), toe = Math.max(0, L), heel = Math.max(0, -L);
    const st = straight(s, 0), rest = ground * (1 - s.brake) * (1 - clamp(s.speed / 2.5, 0, 1)), sway = shift(s, st, rest), see = a * (1 - s.grab) * (Math.sin(s.time * 2.4) + 0.4 * Math.sin(s.time * 4.1 + 2)); // going straight the knees give to the ground and the weight wanders between nose and tail; in the air the arms work against each other
    const h = mix(0.82, 0.55, c) + BOARD_STAND - 0.075 * (s.load - 1) * ground - give(s, st), lift = a * (1 - s.reach) * (0.2 + 0.12 * s.grab), pop = a * s.pop * 0.14;
    const p = Math.atan(s.nz) * ground + s.edge * ground, r = -Math.atan(s.nx) * ground + pop * 1.4;
    for (const [f, q, k, sg, turn] of [[K.fL, K.fLR, K.kL, 1, BOARD_ANGLE[0]], [K.fR, K.fRR, K.kR, -1, BOARD_ANGLE[1]]]) {
      const x = sg * BOARD_STANCE; set(t, f, x, BOARD_STAND - s.nx * x * ground + lift + sg * pop, s.track * -x * 0.9);
      set(t, q, p, turn + s.track, r); set(t, k, sg * 0.28, 0, 1);
    }
    const E = s.extra;
    // toeside: hips pressed over the edge, chest up. Heelside: sit into the turn like a chair
    set(t, K.hip, 0.02 + a * 0.02 + 0.03 * sway, Math.cos(E) * h - heel * 0.12 * ground, Math.sin(E) * h + toe * 0.12 * ground - heel * 0.2 * ground - mix(0.05, 0.12, c));
    set(t, K.hipR, mix(0.18, 0.4, c) - toe * 0.3 + heel * 0.35, 0.3 + s.sw * -0.6 + s.grab * 0.1, 0);
    set(t, K.chest, mix(0.36, 0.72, c) + E * 0.6 - toe * 0.25 + heel * 0.42 + s.grab * 0.35, 0.62 + L * -0.2 + s.sw * -1.24, 0.06 - s.grab * 0.35 - 0.04 * sway + 0.05 * see);
    set(t, K.head, 0.16 - E * 0.3, 1.18 + s.sw * -2.3 - L * 0.15, 0);
    if (s.eyes) { t[K.hip] -= 0.22 * s.eyes * (1 - 2 * s.sw); t[K.chest] -= 0.12 * s.eyes; } // weight over the tail, so the nose shows
    // arms: low and loose. The leading hand rides forward over the nose, the trailing one lower and a little behind; a toeside turn brings both to the front and the leading hand down to the
    // snow, a heelside turn drops the trailing hand behind the heels; they are never still at speed and go out wide in the air. Riding switch the hands change roles
    const v = clamp(s.speed / 24, 0, 1), P = t[K.chest], Y = t[K.chest + 1], T = s.time;
    for (const [h, e, sg, n] of [[K.hL, K.eL, 1, 0], [K.hR, K.eR, -1, 1.7]]) {
      const lead = clamp(0.5 + sg * (0.5 - s.sw), 0, 1), live = (0.012 + 0.022 * v) * ground, w = Math.sin(T * 2.3 + n) + 0.5 * Math.sin(T * 5.1 + n * 2);
      hand(t, h, P, Y, sg * (mix(0.44, 0.48, lead) + 0.12 * a + 0.03 * heel) - s.ax * 0.004 + live * 0.6 * Math.cos(T * 1.7 + n),
        mix(-0.31, -0.25, lead) + 0.26 * a + sg * 0.07 * see - toe * mix(0.03, 0.3, lead) * ground + heel * mix(-0.26, 0.1, lead) * ground + 0.05 * c * lead + live * w,
        mix(-0.03, 0.13, lead) + toe * mix(0.12, 0.24, lead) + heel * mix(-0.26, 0.14, lead) + 0.08 * a - s.az * 0.004 + live * Math.sin(T * 1.9 + n * 3));
      set(t, e, sg * 0.5, -0.7, -0.55 + 0.25 * lead);
    }
    t[K.curl] = t[K.curl + 1] = 0.35; t[K.load] = s.load;
  },
  pogo(t, s) {
    base(t); const c = clamp(s.crouch + s.dip * 0.3, 0, 1), h = mix(0.84, 0.5, c), y = s.sole, bar = y + POGO_BAR * Math.cos(0.1) - 0.02, z = 0.03 + POGO_BAR * Math.sin(0.1);
    for (const [f, q, k, sg] of [[K.fL, K.fLR, K.kL, 1], [K.fR, K.fRR, K.kR, -1]]) { set(t, f, sg * 0.125, y, 0.01); set(t, q, 0.08, sg * 0.16, 0); set(t, k, sg * mix(0.35, 0.8, c), 0, 1); }
    set(t, K.hip, 0, y + h, mix(-0.08, -0.26, c)); set(t, K.hipR, mix(0.12, 0.5, c), 0, 0); set(t, K.chest, mix(0.16, 0.62, c), 0, 0); set(t, K.head, mix(0.05, 0.12, c), s.look * 0.3, 0); if (s.eyes) { t[K.hip + 2] -= 0.17 * s.eyes; t[K.chest] -= 0.1 * s.eyes; }
    s.fixL.set(0.215, bar, z); s.fixR.set(-0.215, bar, z); s.fix = 1; // the hands stay on the handlebar whatever the chest does
    set(t, K.eL, 0.8, -0.4, -0.45); set(t, K.eR, -0.8, -0.4, -0.45); set(t, K.gL, 0.97, 0.05, 0.2); set(t, K.gR, 0.97, -0.05, -0.2); t[K.grip] = 1; t[K.grip + 1] = -1; t[K.curl] = t[K.curl + 1] = 1;
  },
  wing(t, s) { // origin at the hips, flying head first with the chest to the ground
    base(t); const W = airArms(s), w = s.spread, dive = s.tuck, flare = s.flare, L = s.lean, k = s.trick, over = k * Math.max(0, -s.kind) * (s.kind > -1.5 ? 1 : 0), pike = k * (s.kind === 1 ? 1 : 0), barrel = Math.abs(s.kind) === 2 ? Math.sign(s.kind) : 0, buzz = (n) => W.buzz * Math.sin(s.time * 49 + n * 2.1);
    // a backflip arches and throws the head back, a front flip folds at the waist, a barrel roll winds the shoulders up
    set(t, K.hip, 0, 0, 0); set(t, K.hipR, 0.1 - flare * 0.14 - 0.24 * over + 0.42 * pike, barrel * k * 0.25, L * 0.12); set(t, K.chest, -0.1 - flare * 0.18 + 0.08 * dive - 0.34 * over + 0.75 * pike, L * 0.1 - barrel * k * 0.45, L * 0.2 + W.wob * 0.12);
    set(t, K.head, -0.62 - flare * 0.12 + 0.12 * dive - 0.35 * over + 1.25 * pike, -L * 0.5 - barrel * k * 0.5, -L * 0.1);
    // legs: wide and pressing on the tail wing, together in a dive, knees drawn up while going over
    const fold = Math.max(over, pike), wide = mix(0.13, 0.37, w) + 0.05 * flare - 0.17 * dive * w - 0.14 * k * (barrel ? 1 : 0.4);
    for (const [q, r, n, sg] of [[K.fL, K.fLR, K.kL, 1], [K.fR, K.fRR, K.kR, -1]]) {
      set(t, q, sg * wide + buzz(sg) * 0.6, -0.84 + mix(-0.03, 0.06, w) + 0.34 * fold + 0.02 * flare, -0.05 - flare * 0.05 - W.d[sg > 0 ? 0 : 1] * 0.12 + sg * L * 0.05 + buzz(sg * 3) * 0.8 + mix(-0.3 * over, 0.3 * pike, pike > over ? 1 : 0));
      set(t, r, 1.3 - 0.4 * fold, sg * 0.25, 0); set(t, n, sg * 0.3, 0, 1);
    }
    for (const [h, e, i, sg] of [[K.hL, K.eL, 0, 1], [K.hR, K.eR, 1, -1]]) {
      const inside = Math.max(0, -sg * L), outside = Math.max(0, sg * L), pull = barrel ? (sg === -barrel ? 1 : 0.3) * k : k;
      // sweep turns the arm back towards the feet, rise lifts it above the back, reach is how far it is stretched
      let sweep = mix(1.15, 0.2, w) + 0.72 * dive * w - 0.3 * flare + 0.3 * inside - 0.1 * outside + 0.85 * pull + W.s[i], rise = 0.05 - 0.2 * flare - 0.06 * dive - 0.38 * inside + 0.16 * outside + W.d[i] - 0.25 * over - 0.45 * pike, reach = mix(0.9, 0.966, w) + 0.022 * flare - 0.035 * dive - 0.2 * pull - 0.05 * inside;
      if (s.eyes) { const q = s.eyes; sweep = mix(sweep, -0.98 + 0.1 * dive + 0.1 * flare + 0.2 * inside + 0.8 * pull + 0.6 * W.s[i], q); rise = mix(rise, rise * 0.6 - 0.24, q); reach = mix(reach, 0.98 - 0.2 * pull, q); } // through his own eyes the arms reach further ahead, or they would be behind the picture
      const c = Math.cos(sweep) * Math.cos(rise) * ARM_LEN * reach; set(t, h, sg * (0.21 + c) + buzz(5 + i) * 0.7, -0.013 - Math.sin(sweep) * Math.cos(rise) * ARM_LEN * reach, -0.005 - Math.sin(rise) * ARM_LEN * reach + buzz(8 + i));
      const back = clamp(sweep, 0, 1.2) / 1.2; set(t, e, sg * mix(mix(0.15, 0.9, back), 1, s.eyes || 0), mix(mix(1, 0.35, back), -0.2, s.eyes || 0), mix(-0.35, 0.5, s.eyes || 0)); // the elbow leads the wing, and points out once the arm is swept back
    }
    t[K.curl] = t[K.curl + 1] = 0.55; // holding the grip at the wing tip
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
  const r = straight(s) * (1 - plant); if (r > 0) { out.x = mix(out.x, side * 0.04, r); out.y *= 1 - 0.3 * r * clamp(s.speed / 22, 0, 1); } // going straight they lie back along the forearms, the tips behind him and not out to the sides, and clear of the snow at speed
  if (s.tuck > 0) { out.x = mix(out.x, 0, s.tuck); out.y = mix(out.y, 0.16, s.tuck); out.z = mix(out.z, 1, s.tuck); }
  if (s.air > 0) { // in the air they trail behind the hands, and come down for the landing; the hand that holds a ski lays its pole along that ski
    const land = s.reach, g = side < 0 ? s.grab : 0; out.x = mix(out.x, mix(side * mix(0.02, -0.14, land), -0.1, g), s.air); out.y = mix(out.y, mix(mix(0.5, 0.78, land), 0.22, g), s.air); out.z = mix(out.z, mix(mix(0.86, 0.6, land), 0.97, g), s.air);
  }
  return out.normalize();
}

/** Down under the canopy: the knees take it, a fist goes up, and comes down again to standing at ease. s.trick runs from 0 to 1 over it. */
POSES.landed = (t, s) => {
  POSES.stand(t, s); const g = clamp(s.trick, 0, 1), give = Math.sin(Math.PI * clamp(g / 0.3, 0, 1)), q = clamp((g - 0.14) / 0.16, 0, 1) * clamp((0.92 - g) / 0.22, 0, 1), up = q * q * (3 - 2 * q);
  t[K.hip + 1] -= 0.14 * give; t[K.hip + 2] -= 0.04 * give; t[K.hipR] += 0.18 * give; t[K.chest] += 0.16 * give - 0.1 * up; t[K.head] += 0.1 * give - 0.16 * up;
  set(t, K.hR, mix(t[K.hR], -0.26, up), mix(t[K.hR + 1], 0.5, up), mix(t[K.hR + 2], 0.12, up)); set(t, K.eR, mix(t[K.eR], -0.95, up), mix(t[K.eR + 1], -0.25, up), mix(t[K.eR + 2], 0.05, up)); t[K.curl + 1] = mix(t[K.curl + 1], 1, up);
};
