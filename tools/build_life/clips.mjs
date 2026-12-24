// What the people do: motion capture for village life, and the game's own riding poses for skiers and flyers.
import { V, Q, THREE, root, clamp, step, mix } from './source.mjs';
import { Rig, motion } from './rig.mjs';
import { RIDER, SOURCE, restTurn } from './people.mjs';
const { Character } = await import(root + 'game/character.js');

export const rig = new Rig(RIDER.names, RIDER.parent, RIDER.rest), X = new V(1, 0, 0), Y = new V(0, 1, 0), Z = new V(0, 0, 1);
const mocap = (f) => motion(f + '.max.fbx', rig, SOURCE, restTurn), SLOW = 7, R_ARM = ['RightShoulder', 'RightArm', 'RightForeArm', 'RightHand', 'RightThumb', 'RightThumbTip', 'RightFingers', 'RightFingerTips'];
/** Seconds a..b of a capture as a loop: the end fades into what came before the start. */
function cut(m, a, b, fps = SLOW, fade = 0.9) { const n = Math.round((b - a) * fps); return Array.from({ length: n }, (_, i) => { const t = a + i / fps, left = b - t; return left < fade && a >= fade ? rig.mix(m.at(t), m.at(a - left), step(0, 1, 1 - left / fade)) : m.at(t); }); }
/** Give `p` the right arm of `q`, held relative to the chest. */
function arm(p, q) { const o = rig.copy(p), d = p.r.Spine2.clone().multiply(q.r.Spine2.clone().invert()); for (const b of R_ARM) o.r[b].copy(d).multiply(q.r[b]); return o; }
const reachR = (p, goal, pole = new V(-0.6, -1, -0.5)) => { const old = p.r.RightForeArm.clone(), hand = p.r.RightHand.clone(), tips = R_ARM.slice(3).map((b) => [b, hand.clone().invert().multiply(p.r[b])]); rig.reach(p, ['RightArm', 'RightForeArm', 'RightHand'], goal, pole); return { p, tips, old }; };
/** Point the hand like `turn` and carry the fingers with it. */
const setHand = (p, S, turn) => { const h = p.r[S + 'Hand'].clone().invert(); for (const b of ['Thumb', 'ThumbTip', 'Fingers', 'FingerTips']) p.r[S + b].copy(turn.clone().multiply(h.clone().multiply(p.r[S + b]))); p.r[S + 'Hand'].copy(turn); };
for (const S of ['Left', 'Right']) { rig.legs[S + 'Arm'] = new V(0, 0, -1).cross(RIDER.rest[S + 'Hand'].clone().sub(RIDER.rest[S + 'Arm'])).negate().normalize(); }

// ---- the glass: upright in the hand that the capture holds out for it
const sip = mocap('m_drink_drinking'), hold = sip.at(3), at = rig.joints(hold), hq = hold.r.RightHand, wrist = at.RightHand;
const toRest = (p, q = new Q()) => ({ p: p.clone().sub(wrist).applyQuaternion(hq.clone().invert()).add(rig.rest.RightHand), q: hq.clone().invert().multiply(q) });
const palmAt = at.RightFingers.clone().lerp(wrist, 0.15), inward = new V().subVectors(at.RightThumbTip, at.RightFingers).setY(0).normalize();
export const grip = toRest(palmAt.clone().addScaledVector(inward, 0.028).add(new V(0, -0.075, 0)), new Q().setFromAxisAngle(Y, Math.atan2(-inward.x, -inward.z)));

// ---- riding poses straight from the rider's own solver
function solver() {
  const bones = {}, scene = new THREE.Group(); for (const n of RIDER.names) { const b = (bones[n] = new THREE.Bone()), par = RIDER.parent[n]; b.name = n; b.position.copy(RIDER.rest[n]); if (par) { b.position.sub(RIDER.rest[par]); bones[par].add(b); } else scene.add(b); }
  return new Character({ scene, animations: [] });
}
const rideParams = { crouch: 0.42, lean: 0, spread: 1 };
function settled(pose, gear, vis, time = 2) {
  const c = solver(); for (let i = 0; i < 90; i++) c.update(1 / 45, { pose, gear, time: time + i / 45, speed: 11, normal: Y, params: rideParams, load: 1.15, ...vis });
  const p = rig.pose(c.bones.Hips.position); for (const n of rig.names) p.r[n].copy(c.bones[n].getWorldQuaternion(new Q())); return { p, c };
}
const LEANS = 13, sweep = (pose) => Array.from({ length: LEANS }, (_, i) => settled(pose, pose, { edge: (i / (LEANS - 1) * 2 - 1) * 0.85 }).p);
const flat = settled('board', 'board', { edge: 0 }), rel = (o, bone) => { const p = o.getWorldPosition(new V()), q = o.getWorldQuaternion(new Q()), b = flat.c.bones[bone], bq = b.getWorldQuaternion(new Q()).invert(); return { p: p.sub(b.getWorldPosition(new V())).applyQuaternion(bq).add(rig.rest[bone]), q: bq.multiply(q) }; };
const inRest = (o, bone) => ({ p: rig.rest[bone].clone().add(o.position), q: o.quaternion.clone() });
export const frames = { grip, sole: { Left: inRest(flat.c.sole.Left, 'LeftFoot'), Right: inRest(flat.c.sole.Right, 'RightFoot') }, palm: { Left: inRest(flat.c.palm.Left, 'LeftHand'), Right: inRest(flat.c.palm.Right, 'RightHand') }, board: rel(flat.c.gear.board, 'RightFoot') };
export const still = { wing: settled('wing', 'wing', { speed: 45 }).p, pilot: (() => { const p = settled('chute', 'chute', { brake: 0.2 }).p; for (const S of ['Left', 'Right']) { rig.turn(p, S + 'UpLeg', X, -1.0); rig.turn(p, S + 'Leg', X, -0.25); } return p; })() };

export function clips(table) {
  const idle = mocap('m_idle_neutral_01'), chair = mocap('m_sit_chair_idle_neutral_01'), add = (n, f, fps = SLOW, loop = true) => table.add(n, rig, f, fps, loop);
  add('stand', cut(idle, 0.9, 11)); add('standf', cut(mocap('f_idle_neutral_01'), 1, 11)); add('talk', cut(mocap('m_gestic_talk_relaxed_01'), 5, 19));
  // seated: the origin is the top of the seat, just under the hips
  const seat = (p) => { const o = rig.copy(p); o.hip.y -= SEAT; o.hip.z += 0.02; return o; }, sit = cut(chair, 2, 16); add('sit', sit.map(seat));
  const drink = cut(sip, 2, 16); add('sitbeer', sit.map((p, i) => { const o = seat(arm(p, drink[i])); return rig.mix(o, { ...o, r: { ...o.r, Head: o.r.Spine2.clone().multiply(drink[i].r.Spine2.clone().invert()).multiply(drink[i].r.Head) } }, 0.7, ['Head']); }));
  { const o = arm(sit[0], drink[0]); rig.turn(o, 'Spine', Y, 0.32); rig.turn(o, 'Head', Y, 0.45); reachR(o, new V(0.2, 1.15, 0.5), new V(-0.8, -1, 0)); setHand(o, 'Right', hold.r.RightHand); add('sittoast', [seat(o)], 1); } // glass held out to whoever sits on the left
  // on their feet with a glass: a sip early on, a toast later
  add('cheers', drink.map((p, i) => { const t = i / SLOW, k = step(7.6, 8.5, t) * (1 - step(10.2, 11.4, t)), o = rig.copy(p); if (k > 0) { const h = rig.joints(o).RightHand.lerp(new V(-0.2, 1.5, 0.46), k), turn = o.r.RightHand.clone(); reachR(o, h, new V(-0.8, -1, 0)); setHand(o, 'Right', turn); rig.turn(o, 'Head', X, -0.12 * k); } return o; }));
  const lean = (glass) => cut(idle, 0.9, 11).map((p, i, all) => {
    const o = rig.copy(p), sway = Math.sin(i / all.length * Math.PI * 2); o.hip.z -= 0.1; o.hip.y -= 0.03; rig.turn(o, 'Spine', X, 0.42); rig.turn(o, 'Neck', X, -0.3); rig.turn(o, 'Head', Y, 0.35 * sway); rig.turn(o, 'LeftLeg', X, 0.35); rig.turn(o, 'LeftUpLeg', X, -0.2); rig.turn(o, 'LeftFoot', X, 0.1); rig.turn(o, 'RightUpLeg', X, 0.1);
    for (const [S, s] of [['Left', 1], ['Right', -1]]) { const up = glass && s < 0; rig.reach(o, [S + 'Arm', S + 'ForeArm', S + 'Hand'], new V(s * (up ? 0.16 : 0.03), up ? 1.17 : 1.1, up ? 0.5 : 0.46 + s * 0.03), new V(s * 0.8, -1, 0.1)); }
    if (glass) setHand(o, 'Right', hold.r.RightHand); return o;
  });
  add('lean', lean(false)); add('leanbeer', lean(true));
  add('skis', cut(idle, 0.9, 11).map((p) => { const o = rig.copy(p); reachR(o, new V(-0.36, 1.18, 0.13), new V(-0.4, -1, -0.6)); return o; })); // one hand on the skis planted beside them
  for (const [n, f] of [['walk', 'm_walk_neutral'], ['walkf', 'f_walk_neutral']]) { const m = mocap(f), k = 26; add(n, Array.from({ length: k }, (_, i) => m.at(i / k * m.dur)), k / m.dur); table.stride = { ...table.stride, [n]: m.stride }; }
  add('ski', sweep('ski'), LEANS, false); add('board', sweep('board'), LEANS, false);
}
const SEAT = 0.475;
