// What the people do: motion capture for village life, and the game's own riding poses for skiers and flyers.
import { V, Q, THREE, root, clamp, step, mix } from './source.mjs';
import { Rig, Table, BELLOWS, motion } from './rig.mjs';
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
  const t = new THREE.Texture(), skin = new THREE.SkinnedMesh(new THREE.PlaneGeometry(), new THREE.MeshStandardMaterial({ map: t, normalMap: t })), lens = skin.clone(); lens.material = new THREE.MeshStandardMaterial({ name: 'lens' }); scene.add(skin, lens); // stand-ins: only the bones matter here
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
  evening(table, add, { seat, sit, idle, hq: hold.r.RightHand });
  add('ski', sweep('ski'), LEANS, false); add('board', sweep('board'), LEANS, false);
}
const SEAT = 0.475, TOP = SEAT + 0.3; // the seat, and the top of a table in front of it

// ---- an evening at the bar: what people do on a bench, the waiter, and the trio
const FINGERS = ['Thumb', 'ThumbTip', 'Fingers', 'FingerTips'], wave = (x) => Math.sin(x * Math.PI * 2), flip = (q) => new Q(q.x, -q.y, -q.z, q.w);
/** The frame of a hand: along the fingers, and where the thumb points. */
const handFrame = (along, thumb) => { const y = along.clone().normalize(), z = thumb.clone().addScaledVector(y, -thumb.dot(y)).normalize(); return new Q().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new V().crossVectors(y, z), y, z)); };
const restHand = Object.fromEntries(['Left', 'Right'].map((S) => [S, handFrame(RIDER.rest[S + 'Fingers'].clone().sub(RIDER.rest[S + 'Hand']), RIDER.rest[S + 'Thumb'].clone().sub(RIDER.rest[S + 'Hand'])).invert()]));
/** Put a wrist on a point with the fingers and the thumb pointing where they should; `curl` 0 flat to 1 closed round a glass. */
function place(o, S, goal, along, thumb, curl = 0.3, pole = null) {
  const s = S === 'Left' ? 1 : -1; rig.reach(o, [S + 'Arm', S + 'ForeArm', S + 'Hand'], goal, pole || new V(s * 0.7, -1, -0.3)); const h = handFrame(along, thumb).multiply(restHand[S]); o.r[S + 'Hand'].copy(h);
  const inv = hold.r.RightHand.clone().invert(); for (const b of FINGERS) { const closed = inv.clone().multiply(hold.r['Right' + b]), q = new Q().slerp(s > 0 ? flip(closed) : closed, curl); o.r[S + b].copy(h).multiply(q); } return o;
}
/** Hands that would go through the table rest on it instead. */
const overTable = (o) => { const at = rig.joints(o); for (const S of ['Left', 'Right']) { const p = at[S + 'Hand']; if (p.z > 0.2 && p.y < TOP + 0.07) { const tips = FINGERS.map((b) => [S + b, o.r[S + 'Hand'].clone().invert().multiply(o.r[S + b])]), h = o.r[S + 'Hand'].clone(); rig.reach(o, [S + 'Arm', S + 'ForeArm', S + 'Hand'], new V(p.x, TOP + 0.07, p.z), new V(S === 'Left' ? 0.8 : -0.8, -0.8, -0.4)); o.r[S + 'Hand'].copy(h); for (const [b, q] of tips) o.r[b].copy(h).multiply(q); } } return o; };
const rowOf = (p) => new Table().add('p', rig, [p], 1, false).rows[0];
function evening(table, add, { seat, sit, idle }) {
  const UPPER = ['Spine2', 'Neck', 'Head', ...['Left', 'Right'].flatMap((S) => ['Shoulder', 'Arm', 'ForeArm', 'Hand', ...FINGERS].map((b) => S + b))], n = 98, base = (i) => sit[i % sit.length], calm = cut(idle, 0.9, 11);
  const gesture = (file, a, b) => { const m = cut(mocap(file), a, b), from = m[0].r.Spine2.clone().invert(); return m.map((q, i) => { const p = sit[Math.round(i / m.length * sit.length) % sit.length], o = rig.copy(p), d = p.r.Spine2.clone().multiply(from); for (const k of UPPER) o.r[k].copy(d).multiply(q.r[k]); return seat(overTable(o)); }); };
  add('sittalk', gesture('m_gestic_talk_relaxed_01', 5, 19)); add('sittell', gesture('m_gestic_talk_neutral_01', 4, 18));
  // laughing: back, a shake, forward over the table, and a breath
  add('sitlaugh', Array.from({ length: 70 }, (_, i) => { const t = i / 14, o = rig.copy(base(i >> 1)), k = step(0, 0.5, t) * (1 - step(3.6, 4.8, t)), back = k * (1 - step(1.6, 2.4, t)), fore = k * step(1.6, 2.4, t), shake = k * Math.sin(t * 27) * 0.018; rig.turn(o, 'Spine', X, 0.2 * fore - 0.13 * back + shake); rig.turn(o, 'Neck', X, 0.12 * fore - 0.2 * back); rig.turn(o, 'Head', X, 0.1 * fore - 0.16 * back - shake); for (const S of ['Left', 'Right']) rig.turn(o, S + 'Shoulder', Z, (S === 'Left' ? 1 : -1) * (0.06 * k + shake * 1.6)); return seat(overTable(o)); }), 14);
  // both hands round a mug on the table, looking out over it
  add('sitwarm', Array.from({ length: n }, (_, i) => { const t = i / n, o = rig.copy(base(i)); rig.turn(o, 'Spine', X, 0.24 + 0.015 * wave(t * 3)); rig.turn(o, 'Neck', X, -0.16); rig.turn(o, 'Head', Y, 0.3 * wave(t) + 0.1 * wave(t * 2)); for (const [S, s] of [['Left', 1], ['Right', -1]]) place(o, S, new V(s * 0.075, TOP + 0.045, 0.42), new V(-s * 0.35, 0.05, 1), new V(-s * 0.3, 1, 0.1), 0.75, new V(s * 0.9, -0.7, -0.2)); return seat(o); }));
  // hands held out to the fire, rubbed now and then
  add('sitfire', Array.from({ length: n }, (_, i) => { const t = i / n, o = rig.copy(base(i)), rub = step(0.55, 0.6, t) * (1 - step(0.78, 0.83, t)), z = 0.025 * rub * Math.sin(i * 2.4); rig.turn(o, 'Spine', X, 0.3 + 0.015 * wave(t * 3)); rig.turn(o, 'Neck', X, -0.12); rig.turn(o, 'Head', Y, 0.2 * wave(t)); for (const [S, s] of [['Left', 1], ['Right', -1]]) place(o, S, new V(s * mix(0.13, 0.035, rub), SEAT + mix(0.34, 0.26, rub), 0.5 + s * z), new V(-s * 0.1, mix(0.45, 0.1, rub), 1), new V(-s, 0.35, 0).lerp(new V(0, 1, 0), rub), 0.12); return seat(o); }));
  // the waiter: a tray on one hand, walking, standing, and bending to put a glass down
  const tray = (p, low = 0) => { const o = rig.copy(p); if (low) { o.hip.z -= 0.08 * low; o.hip.y -= 0.02 * low; for (const S of ['Left', 'Right']) { rig.turn(o, S + 'UpLeg', X, 0.09 * low); } rig.turn(o, 'Spine', X, 0.62 * low); rig.turn(o, 'Neck', X, -0.2 * low); } const c = rig.joints(o).Spine2; place(o, 'Right', new V(-0.27, 1.2 + 0.08 * low, 0.24 + c.z), new V(0.35, 0.05, 1), new V(-1, 0.1, 0.2), 0.0, new V(-0.8, -1, -0.2)); if (low) { const L = rig.copy(o); place(L, 'Left', new V(0.12, 0.86, 0.62), new V(-0.2, -0.3, 1), new V(-0.5, 1, 0), 0.7); return rig.mix(o, L, low); } return o; };
  const step1 = mocap('m_walk_neutral'), K = 26; add('traywalk', Array.from({ length: K }, (_, i) => tray(step1.at(i / K * step1.dur))), K / step1.dur); add('traystand', calm.filter((_, i) => i % 2 === 0).map((p) => tray(p)), SLOW / 2); add('serve', [tray(calm[0], 1)], 1);
  { const p = tray(calm[0]), j = rig.joints(p), palm = j.RightFingers.clone().lerp(j.RightHand, 0.4); frames.tray = { row: rowOf(p), at: palm.setY(Math.max(j.RightFingers.y, j.RightHand.y) + 0.022) }; }
  // the trio. Accordion: k runs once through opening and closing the bellows; bass and Hackbrett: through two beats
  const P = 32; add('accordion', Array.from({ length: P }, (_, i) => { const t = i / P, open = 0.5 - 0.5 * Math.cos(t * Math.PI * 2), o = rig.copy(sit[0]); rig.turn(o, 'Spine', Z, -0.05 * wave(t)); rig.turn(o, 'Head', Z, 0.09 * wave(t + 0.1)); rig.turn(o, 'Head', X, 0.14); rig.turn(o, 'Head', Y, 0.12 * wave(t)); const c = rig.joints(o).Spine2;
    place(o, 'Right', new V(c.x - 0.215, SEAT + 0.32 + 0.02 * wave(t * 8), c.z + 0.27), new V(0.4, -0.35, 1), new V(0, 1, 0.3), 0.35, new V(-1, -0.7, -0.2)); place(o, 'Left', new V(c.x + 0.2 + 0.2 * open, SEAT + 0.33 - 0.03 * open, c.z + 0.24 - 0.03 * open), new V(-0.15, -0.1, 1), new V(0, 1, 0), 0.3, new V(1, -0.6, -0.3)); return seat(o); }), P, true);
  { const first = table.clips.accordion[0], p = seat(rig.copy(sit[0])), c = rig.joints(p).Spine2; frames.accordion = { row: table.rows[first], at: new V(c.x + 0.0, 0.33, c.z + 0.25) }; for (let i = 0; i <= P; i++) { const open = 0.5 - 0.5 * Math.cos(i / P * Math.PI * 2), r = table.rows[first + i], b = r[rig.names.indexOf('Spine2')]; r[BELLOWS] = { q: b.q.clone(), t: b.t.clone().add(new V(0.03 + 0.2 * open, -0.03 * open, -0.03 * open)) }; } }
  add('bass', Array.from({ length: P }, (_, i) => { const t = i / P, o = rig.copy(calm[0]), pull = Math.max(0, wave(t * 2)); rig.turn(o, 'Spine', X, 0.1); rig.turn(o, 'Spine', Z, 0.03 * wave(t)); rig.turn(o, 'Head', X, 0.12 + 0.05 * wave(t * 2)); rig.turn(o, 'Head', Y, -0.2);
    place(o, 'Left', new V(0.3, 1.5 + 0.015 * wave(t), 0.3), new V(-1, 0.3, 0.25), new V(0.1, 1, -0.4), 0.55, new V(1, -0.6, -0.3)); place(o, 'Right', new V(-0.06 - 0.05 * pull, 0.98 - 0.02 * pull, 0.44), new V(0.75, -0.55, 0.3), new V(0.3, 0.6, 0.5), 0.45, new V(-1, -0.2, -0.5)); return o; }), P, true);
  add('hackbrett', Array.from({ length: P }, (_, i) => { const t = i / P, o = rig.copy(calm[0]); rig.turn(o, 'Spine', X, 0.24); rig.turn(o, 'Head', X, 0.22); rig.turn(o, 'Head', Y, 0.14 * wave(t)); for (const [S, s, f] of [['Left', 1, 0], ['Right', -1, 0.25]]) { const up = Math.max(0, wave(t * 2 + f * 2)) ** 1.5; place(o, S, new V(s * (0.17 + 0.05 * wave(t + f)), 1.02 + 0.07 * up, 0.34), new V(-s * 0.25, -0.25 + 0.5 * up, 1), new V(-s * 0.9, 0.5, 0), 0.8, new V(s, -0.8, -0.4)); } return o; }), P, true);
  { const row = table.rows[table.clips.hackbrett[0]]; frames.sticks = {}; for (const [S, s] of [['Left', 1], ['Right', -1]]) { const { q, t } = row[rig.names.indexOf(S + 'Hand')], f = rig.rest[S + 'Fingers'].clone().applyQuaternion(q).add(t); frames.sticks[S] = { row, at: f, dir: new V(-s * 0.3, -0.16, 1).normalize() }; } }
}
