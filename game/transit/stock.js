// Rolling stock, modelled with the kit. Origin on the rail head between the wheels, +z towards one end; both ends have a cab.
import * as THREE from 'three';
import { patchLit } from '../lighting.js';
import { Kit, kitMaterial, PAINT, STEEL, TIMBER, LAMP, SLATS, FABRIC, MESH } from '../kit.js';

const skin = [PAINT, 0xffffff, { rough: 0.35, paint: true, snow: false }], cream = [PAINT, 0xe6dfcd, { rough: 0.4, snow: false }], dark = [PAINT, 0x17191b, { rough: 0.7, snow: false }], roofing = [STEEL, 0x7d8386, { rough: 0.7 }], steel = [STEEL, 0x555b60, { rough: 0.6, snow: false }];
// inside
const panel = [TIMBER, 0xb08455, { rough: 0.6, snow: false }], ash = [SLATS, 0xc9a878, { rough: 0.6, snow: false }], brass = [STEEL, 0xc2a05a, { rough: 0.35, snow: false }], shellGrey = [PAINT, 0x7f878a, { rough: 0.5, snow: false }], lit = [LAMP, 0xffe9c8, { snow: false }], lino = [PAINT, 0x4a4540, { rough: 0.9, snow: false }];
// the side in section, from the skirt to the crown: [height, half width]
const SIDE = [[0.5, 1.2], [0.95, 1.3], [1.8, 1.3], [2.84, 1.25], [3.14, 1.12], [3.4, 0.74], [3.5, 0.0]], SILL = 2, FLOOR = 1.02;
export const SEAT = 1.46, COACH = { half: 7, bogie: 4.5, wide: 1.3, high: 3.6 };
export const RISE = 0.5; // the funicular car is built for this slope
const CS = Math.cos(RISE), SN = Math.sin(RISE);
export const TIERS = 4, TIER = 1.62, FUNICULAR = { half: 4, bogie: 2.6, wide: 1.3, high: 3.6, rise: RISE };

/** Point on the skin: section [z, width factor, how far the nose leans back], row of SIDE, side. */
const skinAt = ([z, w, lean], r, s) => [s * SIDE[r][1] * w, SIDE[r][0], z - Math.sign(z) * lean * Math.max(0, SIDE[r][0] - 1)];
function face(k, s, a, b, r, q = r + 1, inset = 0) {
  const c = [skinAt(b, r, s), skinAt(a, r, s), skinAt(a, q, s), skinAt(b, q, s)]; if (inset) for (const p of c) p[0] -= s * inset;
  return s > 0 ? k.quad(...c) : k.quad(...c.reverse());
}
/** Skin along sections; the entry `kind` of a section describes the stretch up to the next one: wall, pane or door. */
function shell(k, secs, rooflights) {
  for (let i = 0; i < secs.length - 1; i++) for (const s of [1, -1]) {
    const a = secs[i], b = secs[i + 1], kind = a[3];
    k.mat(...dark); face(k, s, a, b, 0); k.mat(...(kind === 'door' ? cream : skin)); face(k, s, a, b, 1);
    if (kind === 'wall') { k.mat(...cream); face(k, s, a, b, SILL); } k.mat(...cream); face(k, s, a, b, 3); k.mat(...roofing); if (!rooflights || kind !== 'pane') face(k, s, a, b, 4); face(k, s, a, b, 5);
  }
  for (const e of [secs[0], secs[secs.length - 1]]) for (let r = 0; r < 5; r++) {
    if (r === SILL) continue; k.mat(...(r === 0 ? dark : r === 1 ? skin : r > 3 ? roofing : cream)); const q = [skinAt(e, r, 1), skinAt(e, r, -1), skinAt(e, r + 1, -1), skinAt(e, r + 1, 1)]; k.quad(...(e[0] > 0 ? q.reverse() : q));
  }
  for (const e of [secs[0], secs[secs.length - 1]]) for (const s of [1, -1]) { k.mat(...cream); const g = Math.sign(e[0]), lo = skinAt(e, SILL, s), hi = skinAt(e, SILL + 1, s); k.beam([lo[0], lo[1], lo[2] - g * 0.03], [hi[0], hi[1], hi[2] - g * 0.03], 0.1); }
}
function glazing(secs, rooflights) {
  const pos = [], nrm = [], idx = [], A = new THREE.Vector3(), B = new THREE.Vector3(), quad = (q) => { const v = pos.length / 3; A.set(q[1][0] - q[0][0], q[1][1] - q[0][1], q[1][2] - q[0][2]); B.set(q[3][0] - q[0][0], q[3][1] - q[0][1], q[3][2] - q[0][2]); A.cross(B).normalize(); for (const p of q) { pos.push(...p); nrm.push(A.x, A.y, A.z); } idx.push(v, v + 1, v + 2, v, v + 2, v + 3); };
  for (let i = 0; i < secs.length - 1; i++) if (secs[i][3] !== 'wall') for (const s of [1, -1]) { const a = secs[i], b = secs[i + 1], q = [skinAt(b, SILL, s), skinAt(a, SILL, s), skinAt(a, SILL + 1, s), skinAt(b, SILL + 1, s)]; for (const p of q) p[0] -= s * 0.03; quad(s > 0 ? q : q.reverse()); if (rooflights) { const u = [skinAt(b, 4, s), skinAt(a, 4, s), skinAt(a, 5, s), skinAt(b, 5, s)]; quad(s > 0 ? u : u.reverse()); } }
  for (const e of [secs[0], secs[secs.length - 1]]) { const q = [skinAt(e, SILL, 1), skinAt(e, SILL, -1), skinAt(e, SILL + 1, -1), skinAt(e, SILL + 1, 1)]; quad(e[0] > 0 ? q.reverse() : q); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx); return g;
}
const row = (out, z, items) => { for (const [kind, w] of items) { out.push([z, 1, 0, kind]); z += w; } return z; };
const coachSections = () => { const o = [[-7, 0.76, 0.16, 'wall']], post = ['wall', 0.22]; const z = row(o, -6.5, [['wall', 0.5], ['door', 1.2], post, ...Array(5).fill([['pane', 1.53], post]).flat(), ['wall', 0.03], ['door', 1.2], ['wall', 0.5]]); o.push([z, 1, 0, 'wall'], [7, 0.76, 0.16]); return o; };
const carSections = () => { const o = [[-3.95, 0.94, 0, 'wall']]; const z = row(o, -3.8, [['wall', 0.14], ...Array(4).fill([['pane', 1.72], ['wall', 0.16]]).flat()]); o.push([z, 1, 0, 'wall'], [3.95, 0.94, 0]); return o; };

function bogie(k, z) {
  k.mat(...steel); for (const s of [-1, 1]) k.box(s * 0.72, 0.44, z, 0.1, 0.24, 2.3); k.box(0, 0.5, z, 1.4, 0.16, 0.5); k.mat(STEEL, 0x2a2d30, { rough: 0.6, snow: false });
  for (const w of [-0.8, 0.8]) { for (const s of [-1, 1]) k.tube([s * 0.5, 0.35, z + w], [s * 0.6, 0.35, z + w], 0.35, 0.35, 12); k.tube([-0.5, 0.35, z + w], [0.5, 0.35, z + w], 0.06, 0.06, 6, false); }
}

/** Upholstered seat for two at x, its back towards e. */
function settee(k, x, y, z, e, wide, hue) {
  k.mat(FABRIC, hue, { rough: 0.95, snow: false }); for (const s of [-1, 1]) k.box(x + s * wide * 0.25, y - 0.07, z, wide * 0.485, 0.15, 0.48).box(x + s * wide * 0.25, y + 0.32, z + e * 0.25, wide * 0.47, 0.6, 0.1);
  k.mat(FABRIC, 0xd8cfb8, { rough: 0.95, snow: false }); for (const s of [-1, 1]) k.box(x + s * wide * 0.25, y + 0.62, z + e * 0.25, wide * 0.36, 0.17, 0.125); // linen over the headrests
  k.mat(...shellGrey).box(x, y + 0.3, z + e * 0.31, wide, 0.86, 0.03); for (const s of [-1, 1]) k.box(x + s * wide * 0.5, y + 0.14, z + e * 0.04, 0.045, 0.05, 0.42).box(x + s * wide * 0.5, y + 0.02, z + e * 0.2, 0.04, 0.26, 0.07);
}

export function coach() {
  const k = new Kit(), secs = coachSections(); shell(k, secs);
  for (const z of [-COACH.bogie, COACH.bogie]) bogie(k, z);
  k.mat(...dark); k.box(0, 0.68, 0, 1.9, 0.5, 5.6); for (const e of [-1, 1]) { k.box(0, 0.62, e * 6.95, 1.7, 0.22, 0.16); k.tube([0, 0.62, e * 6.95], [0, 0.62, e * 7.38], 0.09, 0.14, 8); for (const s of [-1, 1]) { k.box(s * 1.24, 0.56, e * 5.35, 0.24, 0.05, 1.1); k.box(s * 1.31, 1.9, e * 5.35, 0.02, 1.85, 0.03); } }
  k.mat(LAMP, 0xfff2dc, { snow: false }); for (const e of [-1, 1]) { for (const s of [-1, 1]) k.box(s * 0.66, 1.18, e * 6.97, 0.24, 0.16, 0.1); k.box(0, 3.16, e * 6.66, 0.34, 0.12, 0.08); }
  // inside: panelled walls, a slatted ceiling with two rows of lamps, seats facing each other over small tables, racks above the windows
  k.mat(...lino).quad([-1.26, FLOOR, 6.6], [1.26, FLOOR, 6.6], [1.26, FLOOR, -6.6], [-1.26, FLOOR, -6.6]).mat(PAINT, 0x6d6459, { rough: 0.95, snow: false }).box(0, FLOOR + 0.006, 0, 0.62, 0.012, 9.4);
  for (const s of [-1, 1]) { const q = [[s * 0.42, 3.13, -6.5], [s * 1.12, 3.02, -6.5], [s * 1.12, 3.02, 6.5], [s * 0.42, 3.13, 6.5]]; k.mat(...cream).quad(...(s > 0 ? q : q.reverse())).mat(...lit).box(s * 0.44, 3.1, 0, 0.09, 0.035, 9.6); }
  k.mat(...ash).quad([-0.42, 3.13, -6.5], [0.42, 3.13, -6.5], [0.42, 3.13, 6.5], [-0.42, 3.13, 6.5]).mat(...panel); for (let i = -3; i <= 2; i++) for (const s of [-1, 1]) k.beam([s * 0.4, 3.12, (i + 0.5) * 1.75], [s * 1.14, 3.0, (i + 0.5) * 1.75], 0.05, 0.05);
  for (const s of [-1, 1]) {
    const q = [[s * 1.25, FLOOR, -4.4], [s * 1.25, FLOOR, 4.4], [s * 1.25, 1.82, 4.4], [s * 1.25, 1.82, -4.4]]; k.mat(...panel).quad(...(s > 0 ? q.reverse() : q)).box(s * 1.21, 1.83, 0, 0.12, 0.035, 8.8).box(s * 1.18, 2.85, 0, 0.09, 0.07, 8.8).mat(...dark).box(s * 1.235, FLOOR + 0.06, 0, 0.04, 0.12, 8.8);
    for (let i = -3; i <= 2; i++) k.mat(...panel).box(s * 1.215, 2.33, (i + 0.5) * 1.75, 0.06, 1.0, 0.2).mat(...brass).beam([s * 1.2, 2.72, (i + 0.5) * 1.75], [s * 0.86, 2.78, (i + 0.5) * 1.75], 0.025);
    k.mat(MESH, 0xc2a05a, { rough: 0.4, snow: false }).box(s * 1.02, 2.77, 0, 0.32, 0.015, 8.75).mat(...brass).box(s * 0.86, 2.8, 0, 0.025, 0.05, 8.75);
    for (const e of [-1, 1]) { k.mat(...panel).box(s * 0.85, 2.0, e * 4.49, 0.78, 1.96, 0.05).mat(...brass).tube([s * 0.44, FLOOR, e * 4.49], [s * 0.44, 3.1, e * 4.49], 0.02, 0.02, 6, false); }
  }
  const luggage = [[1, -2.7, 0x7a3b22, 0.5], [-1, 0.6, 0x2b4a5e, 0.62], [1, 1.9, 0x57623a, 0.42], [-1, -3.4, 0x9a7a44, 0.46]]; for (const [s, z, hue, l] of luggage) k.mat(FABRIC, hue, { rough: 0.9, snow: false }).box(s * 1.0, 2.89, z, 0.26, 0.2, l).mat(...dark).box(s * 0.865, 2.92, z, 0.02, 0.03, 0.14);
  for (let b = -2; b <= 2; b++) for (const s of [-1, 1]) {
    const z = b * 1.75; for (const e of [-1, 1]) { settee(k, s * 0.77, SEAT, z + e * 0.56, e, 0.9, 0x24565c); k.mat(...shellGrey).box(s * 0.79, (FLOOR + SEAT - 0.15) / 2, z + e * 0.62, 0.5, SEAT - 0.15 - FLOOR, 0.3); }
    k.mat(...panel).box(s * 1.08, SEAT + 0.26, z, 0.3, 0.03, 0.36).mat(...brass).box(s * 0.925, SEAT + 0.262, z, 0.015, 0.04, 0.36).box(s * 1.14, SEAT + 0.05, z, 0.03, 0.42, 0.05);
  }
  // on the roof: a resistor box and the arm that reaches for the wire
  k.mat(...steel); k.box(0, 3.58, -3, 1.1, 0.26, 2.4); k.box(0, 3.55, 2.6, 0.9, 0.12, 1.3); for (const s of [-0.3, 0.3]) { k.beam([s, 3.6, 3.1], [s * 0.7, 4.35, 1.75], 0.05); k.beam([s * 0.7, 4.35, 1.75], [s * 0.6, 5.12, 2.6], 0.04); } for (const z of [2.5, 2.7]) k.beam([-0.62, 5.15, z], [0.62, 5.15, z], 0.05, 0.04);
  return { body: k.build(), glass: glazing(secs) };
}
/** Lettering and notices of a coach, in its own frame: `kind` is 'cog' or 'ledge'. */
export function coachPrints(kind, end) {
  const out = [], put = (name, x, y, z, yaw, more) => out.push({ name, x, y, z, yaw, snow: false, ...more }); // the lettering is part of the skin
  for (const s of [-1, 1]) {
    const side = s * Math.PI / 2, own = s > 0 ? 0 : Math.PI; put(`livery_${kind}`, s * 1.312, 1.38, 0, side); for (const e of [-1, 1]) { put(kind === 'cog' ? 'number_21' : 'number_41', s * 1.312, 1.38, e * 6.24, side); put(`poster_${s * e > 0 ? 'race' : 'moonlight'}`, s * 0.86, 2.5, e * 4.455, e > 0 ? Math.PI : 0, { w: 0.4, glow: 0.12 }); }
    put(`blind_${end[s > 0 ? 0 : 1]}`, 0, 2.99, s * 6.72, own, { w: 0.8, pitch: -0.16 }); put(`route_${kind}`, s * 1.13, 2.95, 0, -side, { w: 1.15, glow: 0.2 }); put('note_lean', s * 1.17, 1.76, s * 2.62, -side, { w: 0.2, glow: 0.12 });
  }
  return out;
}

/** Rewrite what the kit has built since vertex `from` with a matrix. */
function warp(k, from, m) {
  const p = new THREE.Vector3(), nm = new THREE.Matrix3().getNormalMatrix(m);
  for (let i = from; i < k.count; i++) { p.fromArray(k.p, i * 3).applyMatrix4(m).toArray(k.p, i * 3); p.set(k.n[i * 4], k.n[i * 4 + 1], k.n[i * 4 + 2]).applyMatrix3(nm).normalize(); k.n[i * 4] = p.x * 127; k.n[i * 4 + 1] = p.y * 127; k.n[i * 4 + 2] = p.z * 127; }
}
/** Middle of a tier's floor in the car's own frame. */
export const tier = (i, up = 0, back = 0) => [0, 1.32 * CS + up * CS + back * SN, (i - (TIERS - 1) / 2) * TIER * 1.16 + 1.32 * SN + up * SN - back * CS];

export function funicularCar() {
  const k = new Kit(), secs = carSections(), shear = new THREE.Matrix4().set(1, 0, 0, 0, 0, CS, 0, 0, 0, SN, 1, 0, 0, 0, 0, 1);
  let from = k.count; shell(k, secs, true);
  // the roof is glazed along both sides, so that a slope this steep can be seen from the seats
  k.mat(...ash).quad([-0.7, 3.3, -3.8], [0.7, 3.3, -3.8], [0.7, 3.3, 3.8], [-0.7, 3.3, 3.8]).mat(...lit).box(0, 3.27, 0, 0.12, 0.035, 6.6); for (const e of [-1, 1]) for (const s of [-1, 1]) k.box(s * 0.7, 1.2, e * 3.95, 0.24, 0.16, 0.08);
  for (const s of [-1, 1]) {
    const q = [[s * 1.26, 0.6, -3.8], [s * 1.26, 0.6, 3.8], [s * 1.26, 1.79, 3.8], [s * 1.26, 1.79, -3.8]]; k.mat(...panel).quad(...(s > 0 ? q.reverse() : q)).box(s * 1.21, 1.81, 0, 0.12, 0.04, 7.5).box(s * 1.16, 2.88, 0, 0.1, 0.07, 7.5).box(s * 0.71, 3.31, 0, 0.05, 0.1, 7.5);
    for (let i = -1; i <= 1; i++) k.mat(...panel).box(s * 1.21, 2.34, i * 1.88, 0.06, 1.05, 0.16).beam([s * 1.1, 3.1, i * 1.88], [s * 0.72, 3.34, i * 1.88], 0.09, 0.05); k.mat(...brass).tube([s * 0.42, 2.98, -3.5], [s * 0.42, 2.98, 3.5], 0.018, 0.018, 6, false);
  }
  warp(k, from, shear);
  for (let i = 0; i < TIERS; i++) { // level floors like broad stairs, a bench either side of the gangway on each
    from = k.count; k.mat(...lino).box(0, -0.05, 0, 2.5, 0.1, 1.66).box(0, -0.45, -0.8, 2.5, 0.8, 0.06).mat(...brass).box(0, 0.005, 0.8, 2.44, 0.03, 0.05);
    for (const s of [-1, 1]) { settee(k, s * 0.72, 0.46, -0.44, -1, 0.94, 0x8a3428); k.mat(...shellGrey).box(s * 0.72, 0.17, -0.5, 0.6, 0.34, 0.28).mat(...brass).tube([s * 0.24, 0, -0.62], [s * 0.24, 1.85, -0.62], 0.018, 0.018, 6, false).tube([s * 0.3, 1.18, -0.76], [s * 1.16, 1.18, -0.76], 0.016, 0.016, 6, false); }
    const c = tier(i); warp(k, from, new THREE.Matrix4().makeRotationX(RISE).setPosition(c[0], c[1], c[2]));
  }
  for (const z of [-FUNICULAR.bogie, FUNICULAR.bogie]) bogie(k, z); k.mat(...dark); k.box(0, 0.72, 0, 1.9, 0.24, 7);
  const glass = glazing(secs, true); glass.applyMatrix4(shear); return { body: k.build(), glass };
}
/** Lettering and notices of the funicular, sheared like its walls. */
export const carPrints = () => [-1, 1].flatMap((s) => [['livery_funicular', s * 1.312, 1.37, 0.2, s, 0], ['number_1', s * 1.312, 1.37, 2.9, s, 0], ['note_skis', s * 1.17, 1.72, 1.88, -s, 0.12], ['note_capacity', s * 1.17, 1.72, -1.88, -s, 0.12]].map(([name, x, y, z, side, glow]) => ({ name, x, y, z, yaw: side * Math.PI / 2, glow, snow: false, ...(glow ? { w: 0.2 } : {}) })));
/** Shear a drawn panel with the car: the walls lean, the pictures lean with them. */
export const leaning = (geo) => geo.applyMatrix4(new THREE.Matrix4().set(1, 0, 0, 0, 0, CS, 0, 0, 0, SN, 1, 0, 0, 0, 0, 1));

// ---------------------------------------------------------------- windows and what is behind them

export function kitGlass() { // from outside: dark by day, a warm shimmer at night; from inside hardly there
  return patchLit(new THREE.MeshStandardMaterial({ color: 0x16242a, roughness: 0.05, metalness: 0.55, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }), {
    key: 'glass', fragmentPars: 'bool outer;', // not gl_FrontFacing: three.js turns the winding round to draw the far side of transparent things
    fragmentColor: 'outer = dot( vWNrm, cameraPosition - vWPos ) > 0.0; diffuseColor.a = outer ? mix( 0.42, 0.2, uNight ) : 0.07;', fragmentEmissive: 'if ( outer ) totalEmissiveRadiance += vec3( 1.0, 0.72, 0.42 ) * uNight * 0.5;',
  });
}
/**
 * The tinted kit material for a vehicle with a lit room inside: { half width, floor, ceiling, half length } in the vehicle's frame, `lean` the slope its walls are sheared to.
 * After dark whatever faces the room is lit by its lamps.
 */
export function roomMaterial([w, y0, y1, l], lean = 0) {
  const m = kitMaterial({ tint: true, side: THREE.DoubleSide, local: true, more: true }), base = m.onBeforeCompile, room = { value: new THREE.Vector4(w, y0, y1, l) }, tilt = { value: new THREE.Vector2(1 / Math.cos(lean), Math.tan(lean)) }; m.customProgramCacheKey = () => 'kit-room';
  m.onBeforeCompile = (s) => {
    base(s); s.uniforms.uRoom = room; s.uniforms.uTilt = tilt;
    s.vertexShader = s.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoom = vec3( position.x, position.y * uTilt.x, position.z - position.y * uTilt.y );').replace('#include <common>', '#include <common>\nvarying vec3 vRoom; uniform vec2 uTilt;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vRoom; uniform vec4 uRoom;').replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      if ( ! gl_FrontFacing || ( abs( vRoom.x ) < uRoom.x && vRoom.y > uRoom.y && vRoom.y < uRoom.z && abs( vRoom.z ) < uRoom.w ) ) totalEmissiveRadiance = totalEmissiveRadiance * 0.09 + diffuseColor.rgb * vec3( 1.0, 0.68, 0.38 ) * uNight * ( 0.13 + 0.12 * clamp( ( vRoom.y - uRoom.y ) / max( uRoom.z - uRoom.y, 0.1 ), 0.0, 1.0 ) );`);
  };
  return m;
}
