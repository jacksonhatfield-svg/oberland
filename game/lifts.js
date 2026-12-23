// Cable cars and chairlifts on their surveyed lines: real pylon sites, sagging ropes clear of the ground, two lanes that never meet.
import * as THREE from 'three';
import { patchLit } from './lighting.js';
import { Kit, kitMaterial, pixelSize, trackPixelSize, PAINT, STEEL, TIMBER, STONE, GLASS, LAMP } from './kit.js';

// gauge: half the distance between lanes. hang: lowest point of the vehicle below the rope. clear: rope height kept above ground and roofs mid-line.
const CAR = { gauge: 3.5, hang: 7.15, clear: 10.5, end: 8.1, sag: 0.02, start: 10.4, dock: 4.6, minPylon: 14, speed: 8, dwell: 24 };
const CHAIR = { gauge: 2.3, hang: 3.6, clear: 5.6, end: 3.75, sag: 0.012, start: 6.5, dock: 0, minPylon: 7, speed: 2.4, gap: 17 };
const LIVERY = [0x8f1014, 0xc48a10, 0x173f66, 0x8f1014, 0x1f5a41];
const steel = [STEEL, 0x656c72, { rough: 0.6 }], dark = [STEEL, 0x2b2f33, { rough: 0.6 }], concrete = [STONE, 0x8d8a84, { rough: 0.9 }];
const UP = new THREE.Vector3(0, 1, 0);

/** A rope lane: a polyline with cumulative length, sampled by distance. */
class Lane {
  constructor(points, closed = false) {
    this.p = points; this.closed = closed; this.s = new Float32Array(points.length);
    for (let i = 1; i < points.length; i++) this.s[i] = this.s[i - 1] + points[i].distanceTo(points[i - 1]);
    this.length = this.s[points.length - 1];
  }
  at(s, out) {
    const S = this.s; s = this.closed ? ((s % this.length) + this.length) % this.length : Math.min(this.length, Math.max(0, s));
    let a = 0, b = S.length - 1; while (b - a > 1) { const m = (a + b) >> 1; if (S[m] <= s) a = m; else b = m; }
    return out.lerpVectors(this.p[a], this.p[b], (s - S[a]) / Math.max(1e-4, S[b] - S[a]));
  }
}

export class Lifts {
  constructor(data, terrain) {
    this.group = new THREE.Group(); this.terrain = terrain; this.time = 0;
    this._indexRoofs(data.features.obbs);
    const mat = kitMaterial(), ropes = [], halls = []; let cars = 0;
    /** One entry per lift: { name, kind, length, stations: [{ name, pos, yaw }], lanes, sample(lane, s, outPos), cabins: [{ pos, yaw, speed, docked, wait, lane, s }] }. */
    this.lines = [];
    for (const a of data.features.aerial) {
      const spec = a.c === 'chair_lift' ? CHAIR : CAR, pts = a.p.filter(([x, z]) => terrain.inside(x, z, 12));
      const line = this._plan(a, pts, spec); if (!line) continue;
      const kit = new Kit();
      line.pylons.forEach((p) => (spec === CAR ? latticeTower : tubePylon)(kit, p, terrain));
      line.ends.forEach((e) => { (spec === CAR ? carStation : chairStation)(kit, e, terrain); halls.push(e); });
      const mesh = new THREE.Mesh(kit.build(), mat); mesh.castShadow = mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; this.group.add(mesh);
      if (spec === CAR) {
        for (const lane of line.lanes) { ropes.push([lane.p, 0.032, 0.26, 0], [lane.p, 0.032, -0.26, 0], [lane.p, 0.018, 0, -0.55]); }
        line.tint = new THREE.Color(LIVERY[cars++ % LIVERY.length]);
      } else ropes.push([line.loop.p, 0.024, 0, 0]);
      this.lines.push(line);
    }
    this.group.add(ropeMesh(ropes));
    this._buildVehicles();
    this.update(0);
  }

  /** Roof heights in a coarse grid, so ropes also clear buildings. */
  _indexRoofs(obbs) {
    this.obbs = obbs; this.roofGrid = new Map();
    obbs.forEach((o, i) => { const r = Math.hypot(o[4], o[5]); for (let z = Math.floor((o[1] - r) / 32); z <= Math.floor((o[1] + r) / 32); z++) for (let x = Math.floor((o[0] - r) / 32); x <= Math.floor((o[0] + r) / 32); x++) { const k = z * 4096 + x; if (!this.roofGrid.has(k)) this.roofGrid.set(k, []); this.roofGrid.get(k).push(i); } });
  }
  /** Top of the building at (x, z) grown by `pad`, or -Infinity. */
  _roof(x, z, pad) {
    let top = -Infinity;
    for (const i of this.roofGrid.get(Math.floor(z / 32) * 4096 + Math.floor(x / 32)) || []) {
      const o = this.obbs[i], dx = x - o[0], dz = z - o[1];
      if (Math.abs(dx * o[2] + dz * o[3]) < o[4] + pad && Math.abs(-dx * o[3] + dz * o[2]) < o[5] + pad) top = Math.max(top, o[7] + 2);
    }
    return top;
  }

  /** Decide where a lift starts, how high each pylon must be, and lay out its lanes. */
  _plan(a, pts, spec) {
    let total = 0; for (let i = 1; i < pts.length; i++) total += Math.hypot(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    if (total < 120) return null;
    const T = this.terrain, car = spec === CAR; let P = pts.map(([x, z]) => new THREE.Vector3(x, 0, z));
    // stations stand clear of the surveyed buildings: slide each end along the line until its footprint is free
    const ends = [0, 1].map((k) => {
      if (k) P.reverse();
      const d = P[1].clone().sub(P[0]).normalize(), len = car ? 13 : 9, half = car ? 6.5 : 3.6, span = P[1].distanceTo(P[0]); let s = 0;
      const blocked = (s0) => { for (let u = 0; u <= len; u += 3) for (const v of [-half, 0, half]) if (this._roof(P[0].x + d.x * (s0 + u) - d.z * v, P[0].z + d.z * (s0 + u) + d.x * v, 0.6) > 0) return true; return false; };
      while (blocked(s) && s < Math.min(70, span - spec.start - 12)) s += 2;
      if (blocked(s)) s = 0;
      P[0].addScaledVector(d, s); const front = P[0].clone().addScaledVector(d, spec.start);
      const e = { back: P[0].clone(), front, dir: d, yaw: Math.atan2(d.x, d.z) }; if (k) P.reverse();
      return e;
    });
    P = [P[0], ends[0].front, ...P.slice(1, -1).filter((p) => p.distanceTo(P[0]) > spec.start + 14 && p.distanceTo(P[P.length - 1]) > spec.start + 14), ends[1].front, P[P.length - 1]];
    const n = P.length, lat = P.map((_, i) => { const d = P[Math.min(n - 1, i + 1)].clone().sub(P[Math.max(0, i - 1)]); return new THREE.Vector3(-d.z, 0, d.x).normalize(); });
    const ground = (x, z) => T.height(x, z), y = P.map((p, i) => {
      let g = -1e9; const wide = i < 2 || i > n - 3 ? spec.gauge + 1.5 : 0.1; for (const v of [-wide, 0, wide]) g = Math.max(g, ground(p.x + lat[i].x * v, p.z + lat[i].z * v));
      return g + (i < 2 || i > n - 3 ? spec.end : spec.minPylon);
    });
    y[0] = y[1] = Math.max(y[0], y[1]); y[n - 1] = y[n - 2] = Math.max(y[n - 1], y[n - 2]);
    // raise whichever support is nearer to the worst point until every span clears
    const need = (x, z, end) => Math.max(ground(x, z) + spec.hang + (spec.clear - spec.hang) * Math.min(1, end / 40), end > 30 ? this._roof(x, z, 3) + spec.hang + 1 : -1e9);
    for (let it = 0, ok = false; it < 600 && !ok; it++) {
      ok = true;
      for (let i = 2; i < n - 1; i++) {
        const A = P[i - 1], B = P[i], L = Math.hypot(A.distanceTo(B), y[i] - y[i - 1]), steps = Math.ceil(L / 4); let worst = 0, wf = 0;
        for (let s = 1; s < steps; s++) {
          const f = s / steps, x = A.x + (B.x - A.x) * f, z = A.z + (B.z - A.z) * f, c = y[i - 1] + (y[i] - y[i - 1]) * f - 4 * f * (1 - f) * L * spec.sag, e = Math.min(i === 2 ? f * L : 99, i === n - 2 ? (1 - f) * L : 99);
          for (const v of [-spec.gauge, spec.gauge]) { const w = c - need(x + lat[i].x * v, z + lat[i].z * v, e); if (w < worst) { worst = w; wf = f; } }
        }
        if (worst < 0) { ok = false; const j = wf < 0.5 ? i - 1 : i; y[j] += 0.5; if (j === 1) y[0] = y[1]; if (j === n - 2) y[n - 1] = y[n - 2]; }
      }
    }
    P.forEach((p, i) => (p.y = y[i])); ends[0].y = y[0]; ends[1].y = y[n - 1];
    const lanes = [1, -1].map((side) => {
      const out = [], q = (i) => P[i].clone().addScaledVector(lat[i], side * spec.gauge);
      for (let i = 1; i < n; i++) {
        const A = q(i - 1), B = q(i), L = A.distanceTo(B), segs = i === 1 || i === n - 1 ? 1 : Math.min(48, Math.max(6, Math.ceil(L / 14)));
        for (let s = i === 1 ? 0 : 1; s <= segs; s++) { const f = s / segs, p = A.clone().lerp(B, f); if (segs > 1) p.y -= 4 * f * (1 - f) * L * spec.sag; out.push(p); }
      }
      return new Lane(out);
    });
    const names = (a.n || 'Lift').split(/\s[-–]\s/), low = y[0] <= y[n - 1];
    const line = {
      name: a.n || 'Lift', kind: car ? 'cable car' : 'chairlift', spec, lanes, ends, length: lanes[0].length, cabins: [],
      stations: ends.map((e, k) => ({ name: names.length > 1 ? names[k] : `${names[0]} ${(k === 0) === low ? 'valley station' : 'top station'}`, pos: new THREE.Vector3().copy(e.back).addScaledVector(e.dir, spec.start * 0.5).setY(e.y - spec.hang), yaw: e.yaw })),
      pylons: P.slice(2, -2).map((p, i) => ({ p, lat: lat[i + 2], yaw: Math.atan2(lat[i + 2].x, lat[i + 2].z) - Math.PI / 2, h: p.y - ground(p.x, p.z), spec })),
      sample: (lane, s, out) => (line.loop || lanes[lane]).at(s, out),
    };
    if (car) for (const lane of [0, 1]) line.cabins.push({ lane, s: 0, pos: new THREE.Vector3(), yaw: 0, speed: 0, docked: true, wait: 0 });
    else {
      // one closed loop: up lane 0, round the bullwheel, down lane 1
      const turn = (e, from) => { const c = e.back.clone().setY(e.y), r = from.clone().sub(c), f = e.dir.clone().multiplyScalar(-spec.gauge), pts2 = []; for (let k = 1; k < 8; k++) { const t = k / 8 * Math.PI; pts2.push(c.clone().addScaledVector(r, Math.cos(t)).addScaledVector(f, Math.sin(t))); } return pts2; };
      const up = lanes[0].p, down = [...lanes[1].p].reverse();
      line.loop = new Lane([...up, ...turn(ends[1], up[up.length - 1]), ...down, ...turn(ends[0], down[down.length - 1]), up[0].clone()], true);
      line.chairs = Math.floor(line.loop.length / spec.gap);
      const box = new THREE.Box3().setFromPoints(up); line.bounds = box.getBoundingSphere(new THREE.Sphere());
    }
    return line;
  }

  _buildVehicles() {
    const inst = (geo, mat, n, tint) => {
      const m = new THREE.InstancedMesh(geo, mat, n); m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); m.frustumCulled = false; m.castShadow = !mat.transparent; m.receiveShadow = true;
      if (tint) geo.setAttribute('aTint', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3)); this.group.add(m); return m;
    };
    this.cars = this.lines.filter((l) => l.kind === 'cable car').flatMap((l) => l.cabins.map((c) => ({ line: l, c })));
    const n = this.cars.length, tinted = kitMaterial({ tint: true, side: THREE.DoubleSide }), glass = kitGlass(), plain = kitMaterial();
    this.bodies = inst(cabinBody(), tinted, n, true); this.panes = inst(cabinGlass(), glass, n); this.panes.renderOrder = 4; this.trucks = inst(carriage(), plain, n);
    this.cars.forEach(({ line }, i) => line.tint.toArray(this.bodies.geometry.attributes.aTint.array, i * 3));
    this.maxChairs = 420; this.chairs = inst(chair(), plain, this.maxChairs);
    this.chairs.onBeforeRender = (r, s, camera) => { this.eye = this.eye || new THREE.Vector3(); this.eye.setFromMatrixPosition(camera.matrixWorld); };
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._e = new THREE.Euler(); this._p = new THREE.Vector3(); this._f = new THREE.Vector3(); this._one = new THREE.Vector3(1, 1, 1);
  }

  /** Matrix for something riding `lane` at `s`, facing along the rope. Pitch follows the rope when `tilt` is set, otherwise it swings a little. */
  _ride(lane, s, flip, tilt, sway, out) {
    const p = this._p, f = this._f; lane.at(s + 1.4, f); lane.at(s - 1.4, p); f.sub(p); lane.at(s, p);
    const yaw = Math.atan2(f.x, f.z) + (flip ? Math.PI : 0), pitch = tilt ? -Math.atan2(f.y, Math.hypot(f.x, f.z)) * (flip ? -1 : 1) : 0;
    this._e.set(pitch + sway * 0.6, yaw, sway, 'YXZ'); out.compose(p, this._q.setFromEuler(this._e), this._one); return yaw;
  }

  update(time) {
    this.time = time; const m = this._m;
    // jig-back cars: one goes up as the other comes down, with a pause at the platforms
    for (let i = 0; i < this.cars.length; i++) {
      const { line, c } = this.cars[i], sp = line.spec, lane = line.lanes[c.lane], run = lane.length - 2 * sp.dock, ramp = 12, trip = run / sp.speed + ramp, half = trip + sp.dwell, t = ((time + i * 37) % (half * 2) + half * 2) % (half * 2), leg = t < half ? 0 : 1, u = t - leg * half;
      const v = sp.speed; let d, vel = 0;
      if (u < ramp) { d = v * u * u / (2 * ramp); vel = v * u / ramp; } else if (u < trip - ramp) { d = v * (u - ramp / 2); vel = v; } else if (u < trip) { const w = trip - u; d = run - v * w * w / (2 * ramp); vel = v * w / ramp; } else d = run;
      const out = (leg === 0) === (c.lane === 0); c.s = sp.dock + (out ? d : run - d); c.speed = out ? vel : -vel; c.docked = u >= trip; c.wait = c.docked ? half - u : 0;
      const sway = Math.sin(time * 0.9 + i * 2) * 0.012 * (vel / v);
      this._ride(lane, c.s, c.lane === 1, true, 0, m); this.trucks.setMatrixAt(i, m);
      c.yaw = this._ride(lane, c.s, c.lane === 1, false, sway, m); this.bodies.setMatrixAt(i, m); this.panes.setMatrixAt(i, m);
      c.pos.copy(this._p); c.pos.y -= sp.hang - 0.25;
    }
    this.bodies.instanceMatrix.needsUpdate = this.panes.instanceMatrix.needsUpdate = this.trucks.instanceMatrix.needsUpdate = true;
    // chairs: only the lifts within sight of the camera
    let k = 0; const far = 1100;
    if (this.eye) for (const l of this.lines) {
      if (!l.loop || l.bounds.center.distanceTo(this.eye) > l.bounds.radius + far) continue;
      const shift = (time * l.spec.speed) % l.spec.gap, gap = l.loop.length / l.chairs;
      for (let j = 0; j < l.chairs && k < this.maxChairs; j++) {
        const s = j * gap + shift; l.loop.at(s, this._p); if (this._p.distanceToSquared(this.eye) > far * far) continue;
        this._ride(l.loop, s, false, false, Math.sin(time * 1.3 + j * 1.7) * 0.02, m); this.chairs.setMatrixAt(k++, m);
      }
    }
    this.chairs.count = k; this.chairs.instanceMatrix.needsUpdate = true;
  }
}

// ---------------------------------------------------------------- ropes

/** Ribbons that always face the camera: true thickness close up, never thinner than about a pixel far away (they fade instead). */
function ropeMesh(ropes) {
  const pos = [], dir = [], rad = [], idx = [], d = new THREE.Vector3(), l = new THREE.Vector3();
  for (const [p, r, side, drop] of ropes) {
    const base = pos.length / 3;
    p.forEach((q, i) => {
      d.subVectors(p[Math.min(p.length - 1, i + 1)], p[Math.max(0, i - 1)]).normalize(); l.crossVectors(d, UP).normalize();
      for (const e of [-1, 1]) { pos.push(q.x + l.x * side, q.y + drop, q.z + l.z * side); dir.push(d.x, d.y, d.z); rad.push(r * e); }
      if (i) { const a = base + (i - 1) * 2; idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2); }
    });
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(dir, 3)); g.setAttribute('aRad', new THREE.Float32BufferAttribute(rad, 1)); g.setIndex(idx); g.computeBoundingSphere();
  const m = patchLit(new THREE.MeshStandardMaterial({ color: 0x3a3e42, roughness: 0.55, metalness: 0.4, transparent: true, depthWrite: false, side: THREE.DoubleSide }), {
    key: 'rope', uniforms: { uPixel: pixelSize },
    vertexPars: 'attribute float aRad; uniform float uPixel; varying float vCover; varying float vAcross;',
    vertex: /* glsl */ `
      { vec3 toCam = cameraPosition - position; float dist = max( length( toCam ), 0.01 ), px = dist * uPixel, r = abs( aRad ), w = max( r, px * 0.75 );
        vec3 side = cross( normal, toCam / dist ); float sl = length( side ); side = sl > 1e-4 ? side / sl : vec3( 0.0, 1.0, 0.0 );
        transformed += side * w * sign( aRad ); vCover = clamp( sqrt( r / w ) * 1.15, 0.0, 1.0 ) * ( 1.0 - 0.75 * smoothstep( 1500.0, 5000.0, dist ) ); vAcross = sign( aRad ); }`,
    fragmentPars: 'varying float vCover; varying float vAcross;',
    fragmentColor: 'diffuseColor.a = vCover;',
    fragmentNormal: 'normal = normalize( mat3( viewMatrix ) * vec3( 0.0, 1.0, 0.0 ) + vec3( 0.0, 0.0, 0.8 ) + vec3( vAcross * 0.5, 0.0, 0.0 ) );',
  });
  const mesh = new THREE.Mesh(g, m); mesh.matrixAutoUpdate = false; mesh.renderOrder = 3; mesh.receiveShadow = false; mesh.onBeforeRender = trackPixelSize; mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- structures

/** Square lattice tower with a two-lane saddle head, for the cable cars. */
function latticeTower(k, { p, yaw, h, spec }, terrain) {
  k.at(p.x, p.y, p.z, yaw); const top = -1.1, bottom = -h, half = (y) => 0.75 + (top - y) * 0.062, G = spec.gauge;
  k.mat(...concrete); const cy = Math.cos(yaw), sy = Math.sin(yaw), q = half(bottom);
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) { const g = Math.min(bottom, terrain.height(p.x + (sx * cy + sz * sy) * q, p.z + (sz * cy - sx * sy) * q) - p.y) - 1.2, t = bottom + 0.6; k.box(sx * q, (g + t) / 2, sz * q, 1.4, t - g, 1.4); }
  k.mat(...steel);
  const n = Math.max(3, Math.round((h + top) / 3.4)); let y0 = bottom;
  for (let i = 0; i < n; i++) {
    const y1 = bottom + (top - bottom) * (1 - (1 - (i + 1) / n) ** 1.15), a = half(y0), b = half(y1);
    for (let f = 0; f < 4; f++) {
      const c = [[-1, -1], [1, -1], [1, 1], [-1, 1]], [x, z] = c[f], [u, v] = c[(f + 1) % 4];
      k.beam([x * a, y0, z * a], [x * b, y1, z * b], 0.24); k.beam([x * b, y1, z * b], [u * b, y1, v * b], 0.12);
      k.beam([x * a, y0, z * a], [u * b, y1, v * b], 0.1); k.beam([u * a, y0, v * a], [x * b, y1, z * b], 0.1);
    }
    y0 = y1;
  }
  // head: cross-beam carrying a curved saddle for each lane, with a walkway and rail
  k.box(0, top + 0.1, 0, 2 * G + 0.5, 0.42, 0.9);
  for (const s of [-1, 1]) {
    k.beam([s * half(-4), -4, 0], [s * (G - 0.4), top - 0.1, 0], 0.22);
    for (let i = -3; i < 3; i++) { const y = (z) => -0.1 - z * z * 0.035; for (const o of [-0.26, 0.26]) k.beam([s * G + o, y(i * 0.75) - 0.12, i * 0.75], [s * G + o, y((i + 1) * 0.75) - 0.12, (i + 1) * 0.75], 0.16, 0.22); }
    k.box(s * G, top + 0.55, 0, 0.7, 0.7, 0.5);
  }
  k.mat(...dark); for (const z of [-0.95, 0.95]) { k.box(0, top + 0.34, z, 2 * G - 1.6, 0.06, 0.8); k.beam([-G + 0.8, top + 1.4, z * 1.35], [G - 0.8, top + 1.4, z * 1.35], 0.05); for (let x = -2; x <= 2; x++) k.beam([x * 1.2, top + 0.3, z * 1.35], [x * 1.2, top + 1.4, z * 1.35], 0.05); }
  for (let y = bottom; y < top - 0.4; y += 0.45) k.box(half(y) + 0.12, y + 0.4, 0, 0.05, 0.05, 0.5);
}

/** Tapered tube with a crossarm and sheave trains, for the chairlifts. */
function tubePylon(k, { p, yaw, h, spec }) {
  const G = spec.gauge; k.at(p.x, p.y, p.z, yaw);
  k.mat(...concrete); k.box(0, -h - 0.7, 0, 1.7, 2.4, 1.7);
  k.mat(...steel); k.tube([0, -h, 0], [0, 0.35, 0], 0.42, 0.26, 10); k.tube([0, -h + 0.45, 0], [0, -h + 0.55, 0], 0.62, 0.62, 10);
  k.box(0, -0.62, 0, 2 * G + 0.3, 0.3, 0.34); for (const s of [-1, 1]) k.beam([0, -1.7, 0], [s * G * 0.7, -0.7, 0], 0.14);
  for (const s of [-1, 1]) {
    k.mat(...steel); k.box(s * (G - 0.12), -0.4, 0, 0.12, 0.2, 2.6); k.box(s * (G - 0.6), -0.4, 0, 0.6, 0.05, 2.4);
    k.mat(STEEL, 0x1a1c1e, { rough: 0.7 }); for (let i = 0; i < 6; i++) { const z = -1.1 + i * 0.44; k.tube([s * G - 0.05, -0.21, z], [s * G + 0.05, -0.21, z], 0.19, 0.19, 8); }
  }
  k.mat(...dark); for (const z of [-0.36, 0.36]) k.beam([0.55, -h + 1.6, z * 0.5], [0.38, -0.2, z * 0.5], 0.035); for (let y = -h + 1.8; y < -0.3; y += 0.4) k.box(0.5 + (y + h) / h * -0.12, y, 0, 0.03, 0.03, 0.36);
}

/** Open-fronted docking hall for two cable cars. Origin: back of the hall at platform level, +z out along the line. */
function carStation(k, e, terrain) {
  const G = CAR.gauge, floor = e.y - CAR.hang + 0.22, W = 6.3, D = 12.4, roof = CAR.hang + 2.2; k.at(e.back.x, floor, e.back.z, e.yaw);
  let low = 0; for (const x of [-W, 0, W]) for (const z of [0, D / 2, D]) low = Math.min(low, terrain.height(e.back.x + e.dir.x * z - e.dir.z * x, e.back.z + e.dir.z * z + e.dir.x * x) - floor);
  const base = low - 2.5, slab = (x, w, z0, z1, y0, y1) => k.box(x, (y0 + y1) / 2, (z0 + z1) / 2, w, y1 - y0, z1 - z0);
  k.mat(STONE, 0x8d8a84, { rough: 0.9, snow: false }); slab(0, 2 * W + 0.4, -0.2, 1.4, base, 0); slab(0, 2 * W + 0.4, 1.4, D, base, -0.75); // back and pit floor
  slab(0, 2 * G - 3.4, 1.4, D - 0.6, -0.75, 0); for (const s of [-1, 1]) slab(s * (W + G + 1.7) / 2, W - G - 1.7, 1.4, D, -0.75, 0);
  k.mat(...steel); for (const s of [-1, 1]) for (const z of [0.2, D * 0.5, D - 0.25]) k.box(s * (W - 0.1), roof / 2, z, 0.3, roof, 0.3);
  for (const z of [0.2, D * 0.5, D - 0.25]) k.box(0, roof - 0.1, z, 2 * W, 0.4, 0.26);
  k.box(0, CAR.hang - 0.95, CAR.start, 2 * G + 0.3, 0.4, 0.4); k.box(0, roof - 0.1, CAR.start, 2 * W, 0.4, 0.26); for (const s of [-1, 1]) k.box(s * 1.3, roof - 1.6, CAR.start, 0.24, 2.9, 0.24); // front saddle beam, hung from the roof so hangers pass outside it
  for (const s of [-1, 1]) { for (const o of [-0.26, 0.26]) k.box(s * G + o, CAR.hang - 0.42, CAR.start, 0.14, 0.24, 2.2); k.box(s * G, CAR.hang - 0.7, CAR.start, 0.7, 0.4, 0.4); }
  k.mat(...dark); for (const s of [-1, 1]) k.tube([s * G - 0.35, CAR.hang - 1.15, 0.9], [s * G + 0.35, CAR.hang - 1.15, 0.9], 0.95, 0.95, 16);
  // cladding: timber below, a long band of glass above
  k.mat(TIMBER, 0x5d4029, { rough: 0.85 }); for (const s of [-1, 1]) { k.box(s * W, 1.5, D / 2, 0.14, 3, D); k.box(s * W, roof - 1.2, D / 2, 0.14, 2.2, D); }
  k.box(0, 1.5, 0, 2 * W, 3, 0.16); k.box(0, roof - 1.2, 0, 2 * W, 2.2, 0.16);
  k.mat(GLASS, 0x0d1519); for (const s of [-1, 1]) k.box(s * W, (roof + 0.7) / 2, D / 2, 0.06, roof - 5.2, D); k.box(0, (roof + 0.7) / 2, 0, 2 * W, roof - 5.2, 0.06);
  k.mat(...dark); for (const s of [-1, 1]) for (let z = 1.5; z < D; z += 1.55) k.box(s * W, (roof + 0.7) / 2, z, 0.12, roof - 5.2, 0.08);
  for (let x = -W + 1.55; x < W - 1; x += 1.55) k.box(x, (roof + 0.7) / 2, -0.02, 0.08, roof - 5.2, 0.12);
  k.mat(TIMBER, 0x6b4a30, { rough: 0.85, snow: false }); for (let z = 0.8; z < D; z += 1.04) for (const s of [-1, 1]) { k.box(s * (W + 0.09), 1.5, z, 0.05, 3, 0.09); k.box(s * (W + 0.09), roof - 1.2, z, 0.05, 2.2, 0.09); }
  k.mat(PAINT, 0x8f1014, { rough: 0.5, snow: false }); k.box(0, 1.1, -0.11, 2.1, 2.2, 0.06); k.mat(GLASS, 0x0d1519); for (const s of [-1, 1]) k.box(s * 0.5, 1.45, -0.15, 0.7, 1.1, 0.03);
  k.mat(...concrete); k.box(0, -0.14, -1.1, 3.4, 0.28, 1.9); k.box(0, (low - 1.4) / 2 - 0.2, -1.1, 3.4, 1.4 - low - 0.1, 1.9);
  // roof: shallow gable with deep eaves and a white fascia board
  const R = W + 1.1, z0 = -0.9, z1 = D + 1.5, y0 = roof + 0.15, rise = 1.25;
  for (const s of [-1, 1]) {
    const q = (x, y, z) => [s * x, y, z], f = (a, b, c, d) => (s > 0 ? k.quad(a, b, c, d) : k.quad(d, c, b, a));
    k.mat(STEEL, 0x3f4448, { rough: 0.75 }); f(q(0, y0 + rise + 0.3, z0), q(0, y0 + rise + 0.3, z1), q(R, y0 + 0.3, z1), q(R, y0 + 0.3, z0));
    k.mat(TIMBER, 0x8a5f39, { rough: 0.85 }); f(q(0, y0 + rise, z1), q(0, y0 + rise, z0), q(R, y0, z0), q(R, y0, z1));
    k.mat(PAINT, 0xd8d3c8); f(q(R, y0, z0), q(R, y0 + 0.3, z0), q(R, y0 + 0.3, z1), q(R, y0, z1)); f(q(0, y0 + rise, z1), q(R, y0, z1), q(R, y0 + 0.3, z1), q(0, y0 + rise + 0.3, z1)); f(q(0, y0 + rise + 0.3, z0), q(R, y0 + 0.3, z0), q(R, y0, z0), q(0, y0 + rise, z0));
    k.mat(TIMBER, 0x5d4029, { rough: 0.85 }); f(q(0, roof - 0.1, D - 0.2), q(W, roof - 0.1, D - 0.2), q(W, y0 + 0.1, D - 0.2), q(0, y0 + rise * 0.99, D - 0.2)); f(q(0, y0 + rise * 0.99, 0.05), q(W, y0 + 0.1, 0.05), q(W, roof - 0.1, 0.05), q(0, roof - 0.1, 0.05));
    k.mat(LAMP, 0xfff2dc, { snow: false }); for (const z of [3, 6.5, 10]) k.box(s * 1, roof - 0.38, z, 0.25, 0.1, 1.3);
    k.mat(PAINT, 0xc9a227, { snow: false }); k.box(s * (G - 1.72), 0.02, D / 2 + 0.4, 0.14, 0.06, D - 2); k.box(s * (G + 1.72), 0.02, D / 2 + 0.7, 0.14, 0.06, D - 1.4);
  }
  k.mat(...dark); for (const s of [-1, 1]) { k.beam([s * 1.7, 1.05, 1.4], [s * 1.7, 1.05, 2.4], 0.05); k.beam([s * 1.7, 0, 2.4], [s * 1.7, 1.05, 2.4], 0.05); }
}

/** Bullwheel under a rounded hood on two legs, a snow ramp and an operator's cabin. */
function chairStation(k, e, terrain) {
  const G = CHAIR.gauge, floor = e.y - CHAIR.hang, R = CHAIR.hang; k.at(e.back.x, floor, e.back.z, e.yaw);
  let low = 0; for (const x of [-3, 3]) for (const z of [-2, 7]) low = Math.min(low, terrain.height(e.back.x + e.dir.x * z - e.dir.z * x, e.back.z + e.dir.z * z + e.dir.x * x) - floor);
  k.mat(...concrete); k.box(0, (low - 2) / 2 - 0.1, 2.2, 7, 1.8 - low, 9.5);
  k.mat(...steel); k.box(0, R / 2 + 0.2, 0, 0.75, R + 0.5, 1.0); k.box(0, R / 2 + 0.2, 4.6, 0.55, R + 0.5, 0.7);
  k.tube([0, R - 0.08, 0], [0, R + 0.08, 0], G, G, 28, false); k.tube([0, R - 0.05, 0], [0, R + 0.05, 0], G - 0.22, G - 0.22, 28, false); k.tube([0, R - 0.16, 0], [0, R + 0.2, 0], 0.45, 0.45, 12);
  for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3 + 0.3; k.beam([Math.sin(a) * 0.3, R, Math.cos(a) * 0.3], [Math.sin(a) * (G - 0.1), R, Math.cos(a) * (G - 0.1)], 0.14, 0.1); }
  k.box(0, R + 0.62, 2.6, 0.5, 0.5, 6.8); k.box(0, R - 0.45, CHAIR.start - 0.4, 2 * G + 0.3, 0.26, 0.3);
  for (const s of [-1, 1]) for (let i = 0; i < 8; i++) { k.mat(STEEL, 0x1a1c1e, { rough: 0.7 }); k.tube([s * G - 0.05, R - 0.2, 3.4 + i * 0.44], [s * G + 0.05, R - 0.2, 3.4 + i * 0.44], 0.18, 0.18, 8); }
  for (const s of [-1, 1]) { k.mat(...steel); k.box(s * (G - 0.14), R - 0.34, 4.9, 0.1, 0.18, 3.6); k.beam([0, R + 0.5, 4.6], [s * (G - 0.14), R - 0.2, 4.6], 0.12); }
  // hood: half an octagon in section, lofted front to back with sloping noses
  const sec = [[-1.55, 0], [-1.62, 0.55], [-1.05, 1.15], [1.05, 1.15], [1.62, 0.55], [1.55, 0]], ring = (z, sc, y) => sec.map(([x, h]) => [x * sc, y + h * sc, z]);
  const rings = [ring(-3.2, 0.72, R + 0.55), ring(-2.2, 1, R + 0.45), ring(5.6, 1, R + 0.45), ring(6.9, 0.7, R + 0.55)];
  for (let r = 0; r < 3; r++) for (let i = 0; i < 5; i++) { k.mat(PAINT, i === 0 || i === 4 ? 0x9e2a22 : 0xe4e0d6, { rough: 0.45 }); k.quad(rings[r][i + 1], rings[r][i], rings[r + 1][i], rings[r + 1][i + 1]); }
  k.mat(...dark); for (const [q, f] of [[rings[0], 1], [rings[3], 0]]) for (const [a, b, c, d] of [[0, 1, 4, 5], [1, 2, 3, 4]]) f ? k.quad(q[a], q[b], q[c], q[d]) : k.quad(q[d], q[c], q[b], q[a]);
  // operator's cabin
  const hx = -5.1, hz = 2.4, hb = Math.min(0, terrain.height(e.back.x + e.dir.x * hz - e.dir.z * hx * -1, e.back.z + e.dir.z * hz + e.dir.x * hx * -1) - floor);
  k.mat(...concrete); k.box(hx, (hb - 1.4) / 2, hz, 2.7, 1.4 - hb, 2.9); k.mat(TIMBER, 0x5b3d26, { rough: 0.85 }); k.box(hx, 0.55, hz, 2.5, 1.1, 2.7); k.box(hx, 2.22, hz, 2.5, 0.24, 2.7);
  for (const x of [-1, 1]) for (const z of [-1, 1]) k.box(hx + x * 1.17, 1.6, hz + z * 1.27, 0.16, 1.2, 0.16);
  k.mat(GLASS, 0x0d1519); k.box(hx, 1.6, hz, 2.36, 1.02, 2.56);
  k.mat(STEEL, 0x3f4448, { rough: 0.75 }); k.box(hx, 2.44, hz, 3.3, 0.2, 3.5);
}

// ---------------------------------------------------------------- vehicles (origin at the rope, +z forward, hanger on the outer side at -x)

const CW = 1.42, CL = 2.35, CR = 0.42; // cabin half-width, half-length, corner radius
/** Outline of the cabin in plan: [x, z, isWindow] with posts between the panes. */
function outline() {
  const pts = [], arc = (cx, cz, a0) => { for (let i = 0; i <= 4; i++) { const a = a0 + i / 4 * Math.PI / 2; pts.push([cx + Math.sin(a) * CR, cz + Math.cos(a) * CR, 0]); } };
  const run = (x0, z0, x1, z1, panes) => { const n = panes * 2 + 1, L = Math.hypot(x1 - x0, z1 - z0), post = 0.075; let d = 0; const w = (L - post * (panes + 1)) / panes; for (let i = 0; i < n - 1; i++) { pts[pts.length - 1][2] = i % 2; d += i % 2 ? w : post; pts.push([x0 + (x1 - x0) * d / L, z0 + (z1 - z0) * d / L, 0]); } pts[pts.length - 1][2] = 0; };
  const a = CW - CR, b = CL - CR;
  arc(a, b, 0); run(CW, b, CW, -b, 4); arc(a, -b, Math.PI / 2); run(a, -CL, -a, -CL, 2); arc(-a, -b, Math.PI); run(-CW, -b, -CW, b, 4); arc(-a, b, Math.PI * 1.5); run(-a, CL, a, CL, 2);
  return pts;
}
const RINGS = [[0, 0.86], [0.16, 0.95], [0.95, 1], [1.02, 1], [2.05, 0.95], [2.2, 0.94], [2.42, 0.86]]; // height above the floor, scale in plan
const loft = (o, r) => { const [h, s] = RINGS[r]; return [o[0] * (1 - (1 - s) * CL / CW * 0.6), h - CAR.hang, o[1] * (1 - (1 - s) * 0.6)]; };

function cabinBody() {
  const k = new Kit(), o = outline(), n = o.length, skin = [PAINT, 0xffffff, { rough: 0.35, paint: true }], cream = [PAINT, 0xe9e4d8, { rough: 0.4 }], trim = [PAINT, 0x15181a, { rough: 0.6, snow: false }];
  for (let i = 0; i < n; i++) {
    const a = o[i], b = o[(i + 1) % n]; if (Math.hypot(a[0] - b[0], a[1] - b[1]) < 1e-3) continue;
    for (let r = 0; r < RINGS.length - 1; r++) {
      if (r === 3 && a[2]) continue; // glazed opening
      k.mat(...(r === 0 || r === 2 || r === 3 ? trim : r === 1 ? skin : cream)); k.quad(loft(a, r), loft(b, r), loft(b, r + 1), loft(a, r + 1));
    }
  }
  const fan = (r, y, up) => { for (let i = 1; i < n - 1; i++) { const A = loft(o[0], r), B = loft(o[i], r), C = loft(o[i + 1], r); A[1] = B[1] = C[1] = y; const q = up ? [A, B, C] : [A, C, B]; k.quad(q[0], q[1], q[2], q[2]); } };
  const F = -CAR.hang; k.mat(PAINT, 0x3b3d3f, { rough: 0.9, snow: false }); fan(0, F, false); fan(1, F + 0.17, true); k.mat(...cream); fan(6, F + 2.42, true);
  // inside: grab poles, benches at both ends, a strip light; outside: door seams and bumper
  k.mat(STEEL, 0xb9bec2, { rough: 0.3, snow: false }); for (const z of [-1.2, 0, 1.2]) k.tube([0, F + 0.17, z], [0, F + 2.4, z], 0.022, 0.022, 6, false); for (const x of [-0.7, 0.7]) k.beam([x, F + 2.0, -1.8], [x, F + 2.0, 1.8], 0.035);
  k.mat(PAINT, 0x5a4632, { snow: false }); for (const s of [-1, 1]) k.box(0, F + 0.6, s * 1.95, 2.1, 0.07, 0.42);
  k.mat(LAMP, 0xfff2dc, { snow: false }); k.box(0, F + 2.36, 0, 0.18, 0.04, 2.8);
  k.mat(...trim); for (const s of [-1, 1]) { k.box(s * (CW + 0.005), F + 0.58, 0, 0.03, 0.86, 0.03); k.box(0, F + 0.14, s * (CL - 0.02), 1.7, 0.12, 0.12); k.mat(LAMP, 0xfff2dc, { snow: false }); for (const x of [-0.62, 0.62]) k.tube([x, F + 0.42, s * (CL - 0.06)], [x, F + 0.42, s * (CL + 0.02)], 0.07, 0.07, 10); k.mat(...trim); }
  // hanger: a bent box-section arm that passes outside the saddles, with a spreader on the roof
  k.mat(...steel); const y = F + 2.4; k.box(0, y + 0.1, 0, 0.5, 0.2, 2.2); for (const z of [-0.85, 0.85]) k.beam([0, y + 0.15, z], [-0.35, y + 1.7, 0], 0.13); k.beam([-0.3, y + 1.55, 0], [-0.95, -1.35, 0], 0.2, 0.3); k.beam([-0.95, -1.45, 0], [-0.95, -0.35, 0], 0.2, 0.3); k.beam([-1.03, -0.45, 0], [0.1, -0.1, 0], 0.18, 0.28);
  k.mat(...dark); k.box(0, y + 0.02, 0, 1.3, 0.05, 2.9); k.tube([-0.12, 0, 0], [0.12, 0, 0], 0.2, 0.2, 10);
  return k.build();
}

function cabinGlass() {
  const o = outline(), pos = [], nrm = [], idx = [], A = new THREE.Vector3(), B = new THREE.Vector3(), C = new THREE.Vector3();
  o.forEach((a, i) => {
    if (!a[2]) return; const b = o[(i + 1) % o.length], q = [loft(a, 3), loft(b, 3), loft(b, 4), loft(a, 4)], v = pos.length / 3;
    A.set(...q[1]).sub(C.set(...q[0])); B.set(...q[3]).sub(C); A.cross(B).normalize(); for (const p of q) { pos.push(...p); nrm.push(A.x, A.y, A.z); } idx.push(v, v + 1, v + 2, v, v + 2, v + 3);
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nrm, 3)); g.setIndex(idx); return g;
}
function kitGlass() {
  return patchLit(new THREE.MeshStandardMaterial({ color: 0x16242a, roughness: 0.05, metalness: 0.55, transparent: true, opacity: 0.42, depthWrite: false, side: THREE.DoubleSide }), {
    key: 'glass', fragmentEmissive: 'totalEmissiveRadiance += vec3( 1.0, 0.72, 0.42 ) * uNight * 0.9;',
  });
}

function carriage() {
  const k = new Kit(); k.mat(...steel); for (const o of [-0.26, 0.26]) k.box(o, 0.3, 0, 0.09, 0.2, 3.0); k.box(0, 0.32, 0, 0.6, 0.14, 0.5);
  k.mat(STEEL, 0x1f2224, { rough: 0.6 }); for (const o of [-0.26, 0.26]) for (let i = 0; i < 6; i++) k.tube([o - 0.04, 0.17, -1.25 + i * 0.5], [o + 0.04, 0.17, -1.25 + i * 0.5], 0.17, 0.17, 10);
  return k.build();
}

function chair() {
  const k = new Kit(), Y = -CHAIR.hang; k.mat(STEEL, 0x9aa1a6, { rough: 0.4 });
  k.box(0, 0.02, 0, 0.16, 0.18, 0.42); k.tube([-0.16, 0, 0], [-0.24, -0.55, 0], 0.03, 0.03, 6); k.tube([-0.24, -0.55, 0], [0, -1.35, -0.12], 0.032, 0.032, 6); k.beam([-0.62, -1.4, -0.12], [0.62, -1.4, -0.12], 0.06);
  for (const s of [-1, 1]) { const x = s * 0.62; k.tube([x, -1.4, -0.12], [x, Y + 0.98, -0.32], 0.026, 0.026, 6); k.tube([x, Y + 0.98, -0.32], [x, Y + 0.52, -0.2], 0.026, 0.026, 6); k.tube([x, Y + 0.52, -0.2], [x, Y + 0.5, 0.32], 0.026, 0.026, 6); k.tube([x, Y + 0.95, -0.3], [x * 0.98, Y + 0.86, 0.42], 0.02, 0.02, 5); k.tube([x * 0.7, Y + 0.86, 0.42], [x * 0.7, Y + 0.1, 0.62], 0.02, 0.02, 5); }
  k.beam([-0.6, Y + 0.86, 0.42], [0.6, Y + 0.86, 0.42], 0.045); k.beam([-0.5, Y + 0.1, 0.62], [0.5, Y + 0.1, 0.62], 0.04);
  k.mat(TIMBER, 0x9a5f2c, { rough: 0.8 }); for (let i = 0; i < 4; i++) k.box(0, Y + 0.54, -0.16 + i * 0.125, 1.2, 0.035, 0.1); for (let i = 0; i < 3; i++) k.box(0, Y + 0.68 + i * 0.13, -0.255 - i * 0.034, 1.2, 0.1, 0.03);
  return k.build();
}
