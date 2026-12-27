// The railways as you see them: ballast, rails and sleepers, bridges and tunnels, platforms, masts and wire, and the trains on them.
import * as THREE from 'three';
import { patchLit } from '../lighting.js';
import { Kit, PAINT, STEEL, TIMBER, STONE, LAMP, ROCK, PAVING } from '../kit.js';
import { STEP, RAIL, GAP, WIRE, layTracks } from './track.js';
import { Timetable } from './timetable.js';
import { dressStation, wheelStop } from '../town/station.js';
import { coach, funicularCar, COACH, FUNICULAR, RISE, roomMaterial, coachPrints, carPrints, leaning } from './stock.js';
import { artGeometry, artMaterial } from '../art.js';
import { RIM } from '../run/course.js';

const { clamp } = THREE.MathUtils, stone = [STONE, 0x8b8478, { rough: 0.9 }], coping = [STONE, 0xa39c8f, { rough: 0.9 }], steel = [STEEL, 0x5c6367, { rough: 0.6 }];
const TIE = 0.65, PIECE = 4 * TIE, NEAR = 120, FAR = 2600, SHADE = 150, MAST = 36, REACH = 2.45; // sleeper spacing; length of one modelled piece of track and how far off it is shown; trains; masts
const a = new THREE.Vector3(), b = new THREE.Vector3(), eu = new THREE.Euler(), up = new THREE.Vector3(0, 1, 0), one = new THREE.Vector3(1, 1, 1), m4 = new THREE.Matrix4(), q4 = new THREE.Quaternion();

/** Position and direction of the line at s: place(across to the right, up from the rail head) gives a world point. */
function frameAt(t, s) {
  t.at(s, 0, a); const x = a.x, y = a.y, z = a.z; t.at(Math.min(t.length, s + 1), 0, b); t.at(Math.max(0, s - 1), 0, a); const dx = b.x - a.x, dz = b.z - a.z, l = Math.hypot(dx, dz) || 1, tx = dx / l, tz = dz / l;
  return { x, y, z, tx, tz, yaw: Math.atan2(tx, tz), place: (r, u) => [x - tz * r, y + u, z + tx * r] };
}
/** A quad turned so that it faces along (nx, ny, nz). */
function facing(k, p, nx, ny, nz) {
  const [A, B, C] = p, ux = B[0] - A[0], uy = B[1] - A[1], uz = B[2] - A[2], vx = C[0] - A[0], vy = C[1] - A[1], vz = C[2] - A[2];
  return (uy * vz - uz * vy) * nx + (uz * vx - ux * vz) * ny + (ux * vy - uy * vx) * nz >= 0 ? k.quad(...p) : k.quad(p[3], p[2], p[1], p[0]);
}
const ends = (from, to, step) => { const n = Math.max(1, Math.round((to - from) / step)); return Array.from({ length: n + 1 }, (_, i) => from + ((to - from) * i) / n); };

export class Railway {
  /** `lifts` supplies the building lookup and takes the overhead wire into its one mesh of ropes. */
  constructor(data, terrain, lifts) {
    this.group = new THREE.Group(); this.terrain = terrain; this.tracks = data.tracks || layTracks(data); this.wires = []; this.masts = []; this.lines = [];
    this.plain = lifts.plain;
    this.tracks.forEach((t, i) => {
      const k = new Kit(); t.bridges.forEach((s) => bridge(k, t, s, terrain)); t.tunnels.forEach((s) => tunnel(k, t, s));
      const stations = t.stops.map((p, j) => this._station(k, t, p, j, lifts)); for (const e of [0, t.length]) buffer(k, t, e);
      if (!t.cable) this._electrify(t);
      const mesh = new THREE.Mesh(k.build(), this.plain); mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; this.group.add(mesh);
      const table = new Timetable(t.stops.map((p) => p.s), t.trains, { speed: t.speed, dwell: 22 }, i + 1);
      this.lines.push({ name: t.name, kind: 'train', track: t, table, stations, length: t.length, lanes: open(t), tint: new THREE.Color(t.tint), spec: t.cable ? FUNICULAR : COACH, cars: t.trains.length * t.cars });
    });
    this._ribbon(); this._pieces(); this._masts(); this._stock(lifts);
  }

  /** Where car j of train i of a line is: fills out.pos (rail head under its middle), out.quat, out.yaw, out.speed and out.v (signed). */
  place(line, i, j, out) {
    const { track: t, table, spec } = line, way = table.dir(i), s = clamp(table.at(i), t.train / 2, t.length - t.train / 2) + (j - (t.cars - 1) / 2) * (t.car + GAP); this._put(t, s, way, spec.bogie, out);
    out.v = table.velocity(i); out.speed = Math.abs(out.v); out.way = way; out.s = s; return out;
  }
  _put(t, s, side, bogie, out) {
    t.at(s + bogie, side, a); t.at(s - bogie, side, b); out.pos.addVectors(a, b).multiplyScalar(0.5); a.sub(b); const flat = Math.hypot(a.x, a.z); out.yaw = Math.atan2(a.x, a.z); out.quat.setFromEuler(eu.set(-Math.atan2(a.y, flat), out.yaw, 0, 'YXZ')); return out;
  }

  _station(k, t, stop, index, lifts) {
    const w = t.spread(stop.s), half = t.train / 2 + 1.5, T = this.terrain, sides = [], room = {};
    for (const side of [1, -1]) { let clear = 0; for (let s = stop.s - half; s <= stop.s + half; s += 3) { const f = frameAt(t, s), p = f.place(side * (w + 3.4), 0); if (lifts._roof(p[0], p[2], 1) > 0) clear -= 6; clear -= Math.abs(T.height(p[0], p[2]) - f.y + RAIL); } room[side] = clear; }
    if (w > 0) sides.push(1, -1); else sides.push(room[1] >= room[-1] ? 1 : -1);
    for (const side of sides) platform(k, t, stop, index, half, side, w, lifts, T, side === sides[0]);
    const side = sides[0], f = frameAt(t, stop.s), p = f.place(side * (w + 3.6), -RAIL);
    const last = t.stops.length - 1, go = (j) => t.stops[j].name;
    return { name: stop.name, index, side: sides, half, pos: new THREE.Vector3(...p), yaw: f.yaw + (side > 0 ? -1 : 1) * Math.PI / 2, up: index < last ? go(last) : null, down: index > 0 ? go(0) : null };
  }

  _electrify(t) {
    for (const side of [1, -1]) {
      let run = null; const close = () => { if (run && run.length > 1) { this.wires.push([run, 0.012, 0, 0], [run.flatMap((p, i) => (i ? [p.clone().lerp(run[i - 1], 0.5).setY((p.y + run[i - 1].y) / 2 + 0.35), p.clone().setY(p.y + 1)] : [p.clone().setY(p.y + 1)])), 0.01, 0, 0]); } run = null; };
      for (const s of ends(3, t.length - 3, MAST)) {
        const w = t.spread(s); if (side < 0 && w < 1.2) { close(); continue; } // one wire over single line, two where there are two tracks; none where the run jumps the railway
        const f = frameAt(t, s); if (Math.hypot(f.x - RIM.x, f.z - RIM.z) < 28) { close(); continue; } const wire = new THREE.Vector3(...f.place(side * w, WIRE)); (run ||= []).push(wire);
        if (!t.inTunnel(s, 5)) { const foot = f.place(side * (w + REACH), -RAIL); this.masts.push(foot[0], foot[1], foot[2], f.yaw + (side > 0 ? 0 : Math.PI)); }
      }
      close();
    }
  }

  /** One ribbon of ballast for the whole network, with rails and sleepers painted on for the distance. */
  _ribbon() {
    const pos = [], nrm = [], tr = [], idx = [], prof = [[-2.35, -RAIL - 0.1], [-1.55, -0.13], [1.55, -0.13], [2.35, -RAIL - 0.1]];
    for (const t of this.tracks) for (const side of [1, -1]) {
      let prev = -1;
      const list = []; for (let s = 0; s < t.length; s += 5) list.push(s); list.push(t.length);
      for (const s of list) {
        if (side < 0 && t.spread(s) < 0.02) { prev = -1; continue; }
        t.at(Math.min(t.length, s + 1.5), side, a); t.at(Math.max(0, s - 1.5), side, b); const dx = a.x - b.x, dz = a.z - b.z, l = Math.hypot(dx, dz) || 1; t.at(s, side, a);
        const base = pos.length / 3, bridge = t.onBridge(s);
        for (const [r, u] of prof) { const e = Math.abs(r) > 2, R = e && bridge ? Math.sign(r) * 2 : r; pos.push(a.x - (dz / l) * R, a.y + (e && bridge ? -0.16 : u), a.z + (dx / l) * R); nrm.push(-(dz / l) * (e ? r * 0.25 : 0), 1, (dx / l) * (e ? r * 0.25 : 0)); tr.push(R, s, t.rack ? 1 : 0); }
        if (prev >= 0) for (let i = 0; i < 3; i++) idx.push(prev + i, prev + i + 1, base + i, prev + i + 1, base + i + 1, base + i); prev = base;
      }
    }
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setAttribute('aTrack', new THREE.Float32BufferAttribute(tr, 3)); g.setIndex(idx); g.computeBoundingSphere();
    const mat = patchLit(new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0, side: THREE.DoubleSide }), {
      key: 'track', vertexPars: 'attribute vec3 aTrack; varying vec3 vTrack;', vertex: 'vTrack = aTrack;',
      // far off, the coarser ground pokes through: bring the ribbon's depth a few metres nearer, more with distance
      vertexAfter: '{ float d = max( - mvPosition.z, 1.0 ); vec4 c = projectionMatrix * vec4( mvPosition.xyz * ( 1.0 - min( 0.02 + 0.007 * d, 9.0 ) / d ), 1.0 ); gl_Position.z = c.z / max( c.w, 1e-4 ) * gl_Position.w; }',
      fragmentPars: 'varying vec3 vTrack; float tRail;',
      fragmentColor: /* glsl */ `
        { float x = abs( vTrack.x ), wx = max( fwidth( vTrack.x ), 0.004 ), al = vTrack.y / ${TIE.toFixed(2)}, wa = max( fwidth( al ), 0.01 ), n = fbm( vWPos.xz * 7.0 ), n2 = fbm( vWPos.xz * 0.9 );
          vec3 c = vec3( 0.215, 0.195, 0.172 ) * ( 0.35 + 1.3 * n ) * ( 0.75 + 0.5 * n2 );
          float f = abs( fract( al ) - 0.5 ), tie = mix( 1.0 - smoothstep( 0.17, 0.17 + wa, f ), 0.36, clamp( wa * 1.6 - 0.2, 0.0, 1.0 ) ) * ( 1.0 - smoothstep( 0.98, 0.98 + wx, x ) );
          c = mix( c, vec3( 0.13, 0.105, 0.085 ) * ( 0.7 + 0.6 * n ), tie );
          c = mix( c, vec3( 0.20, 0.115, 0.07 ), 0.45 * ( 1.0 - smoothstep( 0.0, 0.32, abs( x - 0.53 ) ) ) ); // rust
          float s = smoothstep( uSnowLine - 140.0, uSnowLine + 60.0, vWPos.y + ( n2 - 0.5 ) * 60.0 ) * ( 0.55 + 0.45 * smoothstep( 1.0, 1.6, x ) ) * ( 1.0 - 0.45 * tie ); c = mix( c, vec3( 0.86, 0.885, 0.915 ), s );
          tRail = clamp( 0.075 / wx, 0.0, 1.0 ) * ( 1.0 - smoothstep( 0.036, 0.036 + wx, abs( x - 0.53 ) ) ); float rack = vTrack.z * clamp( 0.1 / wx, 0.0, 1.0 ) * ( 1.0 - smoothstep( 0.045, 0.045 + wx, x ) );
          c = mix( c, vec3( 0.42, 0.43, 0.44 ), max( tRail, rack * 0.7 ) ); diffuseColor.rgb = c; }`,
      fragmentRough: 'roughnessFactor = mix( roughnessFactor, 0.32, tRail );', fragmentNormal: 'metalnessFactor = 0.75 * tRail;',
    });
    const mesh = new THREE.Mesh(g, mat); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.frustumCulled = false; this.group.add(mesh); this.ribbon = mesh;
  }

  /** Real rails and sleepers close to the camera, laid exactly over the painted ones. */
  _pieces() {
    const k = new Kit(), R = 0.53, h = PIECE / 2 + 0.01; k.mat(STEEL, 0x6d4a35, { rough: 0.8, snow: false });
    for (const s of [-1, 1]) { const x = s * R; k.quad([x + 0.02, -0.17, h], [x + 0.02, -0.17, -h], [x + 0.035, -0.01, -h], [x + 0.035, -0.01, h]); k.quad([x - 0.02, -0.17, -h], [x - 0.02, -0.17, h], [x - 0.035, -0.01, h], [x - 0.035, -0.01, -h]); }
    k.mat(STEEL, 0xb4b8bb, { rough: 0.33, snow: false }); for (const s of [-1, 1]) k.quad([s * R - 0.035, 0, h], [s * R + 0.035, 0, h], [s * R + 0.035, 0, -h], [s * R - 0.035, 0, -h]);
    k.mat(TIMBER, 0x574636, { rough: 0.9, snow: false }); for (let i = 0; i < 4; i++) k.box(0, -0.16, (i - 1.5) * TIE, 1.98, 0.11, 0.22);
    const rack = new Kit(); rack.mat(STEEL, 0x8a8078, { rough: 0.55, snow: false }); rack.box(0, -0.05, 0, 0.09, 0.12, PIECE);
    const inst = (kit, n) => { const m = new THREE.InstancedMesh(kit.build(), this.plain, n); m.frustumCulled = false; m.receiveShadow = true; m.count = 0; this.group.add(m); return m; };
    this.pieces = inst(k, 260); this.racks = inst(rack, 260); this.seen = new THREE.Vector3(1e9, 0, 0);
  }

  _masts() {
    const k = new Kit(); k.mat(STONE, 0x8d8a84, { rough: 0.9 }); k.box(0, 0.05, 0, 0.6, 0.5, 0.6); k.mat(...steel); k.box(0, 3.4, 0, 0.17, 6.5, 0.17); k.beam([0, 6.35, 0], [REACH + 0.1, 6.35, 0], 0.06); k.beam([0, 5.75, 0], [REACH, 5.58, 0], 0.05); k.beam([0, 6.6, 0], [REACH * 0.7, 6.36, 0], 0.03);
    k.mat(PAINT, 0x5a2f22, { rough: 0.3, snow: false }); for (const y of [5.74, 6.35]) k.tube([0.22, y, 0], [0.42, y, 0], 0.07, 0.07, 8); this.mast = new THREE.InstancedMesh(k.build(), this.plain, 90); this.mast.frustumCulled = false; this.mast.castShadow = true; this.mast.count = 0; this.group.add(this.mast); this.mastSeen = new THREE.Vector3(1e9, 0, 0);
  }

  _stock(lifts) {
    const inst = (geo, mat, n, tint) => { const m = new THREE.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = m.receiveShadow = !mat.transparent; if (tint) geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)); else m.renderOrder = 4; this.group.add(m); return m; };
    const prints = artMaterial({ blend: true });
    this.stock = [false, true].map((cable) => {
      const lines = this.lines.filter((l) => !!l.track.cable === cable), n = lines.reduce((s, l) => s + l.cars, 0), { body, glass } = cable ? funicularCar() : coach();
      const set = { bodies: inst(body, cable ? roomMaterial([1.24, 0.9, 3.16, 3.8], RISE) : roomMaterial([1.24, 0.95, 3.16, 6.6]), n, true), panes: inst(glass, lifts.glass, n), prints: [], cars: [], shown: [] };
      for (const line of lines) { const geo = cable ? leaning(artGeometry(carPrints())) : artGeometry(coachPrints(line.track.rack ? 'cog' : 'ledge', line.track.rack ? ['wengernalp', 'lauterbrunnen'] : ['murren', 'grutschalp'])), mesh = inst(geo, prints, line.cars); mesh.renderOrder = 3; mesh.receiveShadow = true; line.prints = mesh; set.prints.push(mesh); }
      for (const line of lines) for (let i = 0; i < line.track.trains.length; i++) for (let j = 0; j < line.track.cars; j++) set.cars.push({ line, i, j, pos: new THREE.Vector3(), quat: new THREE.Quaternion(), yaw: 0, speed: 0 });
      return set;
    });
    this.cars = this.stock.flatMap((s) => s.cars);
  }

  /** Move the trains; `ride` is { line, i, shift } while the player is aboard: that train is drawn where the player is drawn. */
  update(camera, ride) {
    const eye = camera.position;
    for (const set of this.stock) {
      let n = 0, fresh = false, shade = false; for (const m of set.prints) m.count = 0; const tint = set.bodies.geometry.attributes.aTint;
      for (let i = 0; i < set.cars.length; i++) {
        const c = set.cars[i]; this.place(c.line, c.i, c.j, c); a.copy(c.pos); const d = a.distanceToSquared(eye); if (d > FAR * FAR) continue; if (d < SHADE * SHADE) shade = true; if (ride && ride.line === c.line && ride.i === c.i) a.add(ride.shift);
        if (set.shown[n] !== i) { set.shown[n] = i; c.line.tint.toArray(tint.array, n * 3); fresh = true; } m4.compose(a, c.quat, one); set.bodies.setMatrixAt(n, m4); set.panes.setMatrixAt(n++, m4); c.line.prints.setMatrixAt(c.line.prints.count++, m4);
      }
      set.bodies.castShadow = shade; set.bodies.count = set.panes.count = n; set.bodies.visible = set.panes.visible = n > 0; if (n) set.bodies.instanceMatrix.needsUpdate = set.panes.instanceMatrix.needsUpdate = true; for (const m of set.prints) if ((m.visible = m.count > 0)) m.instanceMatrix.needsUpdate = true; if (fresh) tint.needsUpdate = true;
    }
    if (eye.distanceToSquared(this.seen) > 64) this._layNear(eye);
    if (eye.distanceToSquared(this.mastSeen) > 1600) {
      this.mastSeen.copy(eye); let n = 0; const M = this.masts, far = 900; // the nearest that fit
      for (let r = 300; ; r += 200) { n = 0; for (let i = 0; i < M.length; i += 4) if ((M[i] - eye.x) ** 2 + (M[i + 2] - eye.z) ** 2 < r * r) n++; if (n > 60 || r >= far) { const R = Math.min(far, r); n = 0; for (let i = 0; i < M.length && n < 90; i += 4) if ((M[i] - eye.x) ** 2 + (M[i + 2] - eye.z) ** 2 < R * R) this.mast.setMatrixAt(n++, m4.compose(a.set(M[i], M[i + 1], M[i + 2]), q4.setFromAxisAngle(up, M[i + 3]), one)); break; } }
      this.mast.count = n; this.mast.instanceMatrix.needsUpdate = true;
    }
  }
  _layNear(eye) {
    this.seen.copy(eye); let n = 0, r = 0; const put = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), yaw: 0 };
    for (const t of this.tracks) {
      const near = (s) => { const i = Math.min(t.n - 1, Math.round(s / STEP)); return (t.x[i] - eye.x) ** 2 + (t.y[i] - eye.y) ** 2 + (t.z[i] - eye.z) ** 2; };
      for (let s = 0; s < t.length; s += 60) { if (near(s + 30) > (NEAR + 40) ** 2) continue;
        for (let c = Math.ceil(s / PIECE); c * PIECE < s + 60 && c * PIECE < t.length; c++) { const mid = (c + 0.5) * PIECE; if (near(mid) > NEAR * NEAR) continue; for (const side of t.spread(mid) > 0.02 ? [1, -1] : [1]) if (n < 260) { this._put(t, mid, side, PIECE / 2, put); m4.compose(put.pos, put.quat, one); this.pieces.setMatrixAt(n++, m4); if (t.rack) this.racks.setMatrixAt(r++, m4); } } }
    }
    this.pieces.count = n; this.racks.count = r; this.racks.visible = r > 0; this.pieces.visible = n > 0; this.pieces.instanceMatrix.needsUpdate = this.racks.instanceMatrix.needsUpdate = true;
  }
}

/** Stretches in the open, in the form the forest clears its ropeways by. */
function open(t) {
  const cuts = [0, ...t.tunnels.flat(), t.length], out = [];
  for (let i = 0; i < cuts.length; i += 2) for (const side of [1, -1]) if (cuts[i + 1] > cuts[i]) out.push({ length: cuts[i + 1] - cuts[i], at: (s, p) => t.at(cuts[i] + s, side, p) });
  return out;
}

// ---------------------------------------------------------------- what the line stands on

/** Stone arches over anything deep, a plain deck on piers over the rest. */
function bridge(k, t, [from, to], terrain) {
  const spans = ends(from, to, 11), W = (s) => 2.5 + t.spread(s), D = 0.95 + RAIL, low = (f, w) => Math.min(...[-w, 0, w].map((r) => { const p = f.place(r, 0); return terrain.height(p[0], p[2]); })) - f.y;
  const joints = spans.map((s) => { const f = frameAt(t, s); return { s, f, g: low(f, W(s)) }; });
  for (const { s, f, g } of joints) { // piers, set into the ground
    const w = W(s) - 0.12, y = g - 1.6; k.mat(...stone); if (y > -D) continue;
    const c = (r, z, u, e) => { const p = f.place(r * (w + e), u); return [p[0] + f.tx * z * (0.95 + e), p[1], p[2] + f.tz * z * (0.95 + e)]; }, e = clamp(-y * 0.022, 0, 0.5);
    for (const [r, z, nx, nz] of [[1, 0, -f.tz, f.tx], [-1, 0, f.tz, -f.tx], [0, 1, f.tx, f.tz], [0, -1, -f.tx, -f.tz]]) { const [r0, r1, z0, z1] = r ? [r, r, -1, 1] : [-1, 1, z, z]; facing(k, [c(r0, z0, y, e), c(r1, z1, y, e), c(r1, z1, -D, 0), c(r0, z0, -D, 0)], nx, 0, nz); }
  }
  for (let i = 1; i < joints.length; i++) {
    const A = joints[i - 1], B = joints[i], span = B.s - A.s, tall = Math.min(-A.g, -B.g, -low(frameAt(t, (A.s + B.s) / 2), 1)) , rise = clamp(tall - D - 1.2, 0, (span - 1.9) * 0.46), n = rise > 0.8 ? 8 : 2;
    const at = (j) => { const s = A.s + (span * j) / n, u = clamp(((s - (A.s + B.s) / 2) * 2) / (span - 1.9), -1, 1); return { s, f: frameAt(t, s), y: -D - rise * (1 - Math.sqrt(Math.max(0, 1 - u * u))) }; };
    for (let j = 0, p = at(0); j < n; j++) {
      const q = at(j + 1), wp = W(p.s), wq = W(q.s);
      for (const r of [1, -1]) {
        const out = [-p.f.tz * r, 0, p.f.tx * r]; k.mat(...stone); facing(k, [p.f.place(r * wp, p.y - 0.25), q.f.place(r * wq, q.y - 0.25), q.f.place(r * wq, -0.1), p.f.place(r * wp, -0.1)], ...out);
        k.mat(...coping); k.beam(p.f.place(r * (wp + 0.02), -0.04), q.f.place(r * (wq + 0.02), -0.04), 0.36, 0.2);
        k.mat(...steel); if (j % 2 === 0 || n === 2) k.beam(p.f.place(r * wp, 0), p.f.place(r * wp, 1.02), 0.05); for (const u of [0.55, 1.02]) k.beam(p.f.place(r * wp, u), q.f.place(r * wq, u), 0.035);
      }
      k.mat(...stone); facing(k, [p.f.place(-wp, p.y - 0.25), p.f.place(wp, p.y - 0.25), q.f.place(wq, q.y - 0.25), q.f.place(-wq, q.y - 0.25)], 0, -1, 0); facing(k, [p.f.place(-wp, -0.17), p.f.place(wp, -0.17), q.f.place(wq, -0.17), q.f.place(-wq, -0.17)], 0, 1, 0); p = q;
    }
  }
}

const VAULT = [[-2.45, -0.4], [-2.55, 3.2], [-1.85, 5.1], [0, 5.95], [1.85, 5.1], [2.55, 3.2], [2.45, -0.4]], FRONT = [[-5, -1.6], [-5, 3.2], [-5, 7.6], [0, 7.6], [5, 7.6], [5, 3.2], [5, -1.6]];
/** A lined bore, and at each end a stone portal standing just clear of the hill so that the slope never fills its mouth. */
function tunnel(k, t, [from, to]) {
  const A = Math.max(0, from - 4.4), B = Math.min(t.length, to + 4.4), ring = ends(A, B, 6).map((s) => frameAt(t, s));
  for (let i = 1; i < ring.length; i++) {
    const p = ring[i - 1], q = ring[i]; k.mat(ROCK, 0x5b564e, { rough: 1, snow: false });
    for (let e = 0; e < VAULT.length - 1; e++) { const [r0, u0] = VAULT[e], [r1, u1] = VAULT[e + 1]; facing(k, [p.place(r0, u0), q.place(r0, u0), q.place(r1, u1), p.place(r1, u1)], p.tz * (r0 + r1), 2 * 2.6 - u0 - u1, -p.tx * (r0 + r1)); }
    if (i % 2) { k.mat(LAMP, 0xfff2dc, { snow: false }); const c = p.place(-2.34, 3.2), d = p.place(-2.34, 3.35); k.beam([c[0], c[1], c[2]], [c[0] + p.tx * 0.5, d[1] - 0.15, c[2] + p.tz * 0.5], 0.12); }
  }
  for (const [s, w] of [[A, -1], [B, 1]]) {
    const f = frameAt(t, s), into = (p, d) => [p[0] - f.tx * w * d, p[1], p[2] - f.tz * w * d], n = [f.tx * w, 0, f.tz * w]; k.mat(...stone);
    for (let e = 0; e < VAULT.length - 1; e++) { facing(k, [f.place(...VAULT[e]), f.place(...VAULT[e + 1]), f.place(...FRONT[e + 1]), f.place(...FRONT[e])], ...n);
      const [g, h] = [f.place(...FRONT[e]), f.place(...FRONT[e + 1])], mid = (FRONT[e][0] + FRONT[e + 1][0]) / 2, top = e === 2 || e === 3; facing(k, [g, h, into(h, 9), into(g, 9)], top ? 0 : -f.tz * mid, top ? 1 : 0, top ? 0 : f.tx * mid); }
    k.mat(...coping); k.beam(f.place(-5.2, 7.7), f.place(5.2, 7.7), 0.7, 0.45); for (let e = 0; e < VAULT.length - 1; e++) { const out = (p) => into(p, -0.05); k.beam(out(f.place(...VAULT[e])), out(f.place(...VAULT[e + 1])), 0.32, 0.55); }
    k.mat(PAINT, 0x000000, { rough: 1, snow: false }); for (let e = 1; e < VAULT.length - 1; e++) facing(k, [into(f.place(...VAULT[0]), 1.6), into(f.place(...VAULT[e]), 1.6), into(f.place(...VAULT[e + 1]), 1.6), into(f.place(...VAULT[e + 1]), 1.6)], ...n); // seen from outside only: the dark beyond
  }
}

function buffer(k, t, s) { const f = frameAt(t, clamp(s, 1.2, t.length - 1.2)); k.at(f.x, f.y, f.z, f.yaw); wheelStop(k); k.at(0, 0, 0, 0); }

/** A low platform on one side: slabs flush with the ground, a safety line and a stone edge, and what dressStation puts on it. */
function platform(k, t, stop, index, half, side, w, lifts, terrain, main) {
  const near = w + 1.62, far = near + 3.3, s = stop.s, cut = ends(Math.max(0, s - half), Math.min(t.length, s + half), 4).map((q) => frameAt(t, q)), top = 0.05 - RAIL;
  for (let i = 1; i < cut.length; i++) {
    const p = cut[i - 1], q = cut[i], strip = (r0, r1, u) => facing(k, [p.place(side * r0, u), q.place(side * r0, u), q.place(side * r1, u), p.place(side * r1, u)], 0, 1, 0);
    k.mat(PAVING, 0x9a958b, { rough: 0.9, snow: false }); strip(near, far, top); lifts.fit.decks.push([p.place(side * near, top), q.place(side * near, top), q.place(side * far, top), p.place(side * far, top)]); k.mat(PAINT, 0xe8e4da, { rough: 0.8, snow: false }); strip(near + 0.35, near + 0.47, top + 0.012);
    k.mat(...coping); k.beam(p.place(side * near, top - 0.06), q.place(side * near, top - 0.06), 0.34, 0.2).beam(p.place(side * far, top - 0.5), q.place(side * far, top - 0.5), 0.2, 1.1);
  }
  for (const f of [cut[0], cut[cut.length - 1]]) k.beam(f.place(side * near, top - 0.5), f.place(side * (far + 0.1), top - 0.5), 0.2, 1.1);
  const spot = (d, r) => { const f = frameAt(t, clamp(s + d, 0, t.length)); return { f, p: f.place(side * (far + r), top) }; }, yaw = (f) => f.yaw + (side > 0 ? -1 : 1) * -Math.PI / 2; // +z out over the platform, towards the track
  dressStation(k, lifts.fit, {
    name: stop.name, index, half, deep: far - near, main, cable: t.cable, snowy: terrain.height(t.x[0], t.z[0]) > terrain.snowLine, seed: Math.round(t.length + index * 5),
    at: (d, r) => { const { f, p } = spot(d, r); k.at(p[0], p[1], p[2], yaw(f)); },
    free: (d, r, pad) => { if (s + d < 0 || s + d > t.length) return false; const { p } = spot(d, r); return !(lifts._roof(p[0], p[2], pad) > 0) && Math.abs(terrain.height(p[0], p[2]) - p[1]) < 0.55 + r * 0.12; },
  });
  k.at(0, 0, 0, 0);
}
