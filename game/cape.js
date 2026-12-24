// The cape: a square of heavy cloth, pinned round the collar, solved on the processor. Points are kept relative to the rider but do not turn with him,
// so a roll or a dead stop reaches the cloth late, as it should. The wind it feels levels off with speed: at 4,000 km/h it is taut, not torn.
import * as THREE from 'three';
import { patchLit } from './lighting.js';

const W = 15, H = 15, LONG = 1.22, STEP = 1 / 60, V = THREE.Vector3, clamp = THREE.MathUtils.clamp;
const _x = new V(), _y = new V(), _z = new V(), _m = new V(), _a = new V(), _b = new V(), _n = new V(), _w = new V();
/** The body it lies on: from, to, radius. */
const BODY = [['Hips', 'Spine1', 0.205], ['Spine1', 'Neck', 0.2], ['LeftUpLeg', 'LeftLeg', 0.145], ['RightUpLeg', 'RightLeg', 0.145], ['LeftLeg', 'LeftFoot', 0.12], ['RightLeg', 'RightFoot', 0.12], ['LeftArm', 'LeftForeArm', 0.1], ['RightArm', 'RightForeArm', 0.1], ['Neck', 'Head', 0.125], ['LeftArm', 'RightArm', 0.165], ['Spine1', 'LeftArm', 0.17], ['Spine1', 'RightArm', 0.17]];

export class Cape {
  constructor(rider) {
    this.rider = rider; const n = W * H; this.p = new Float32Array(n * 3); this.o = new Float32Array(n * 3); this.nrm = new Float32Array(n * 3); this.t = 0; this.fresh = true; this.vel = new V(); this.acc = new V(); this.ends = BODY.map(([a, b, r]) => ({ a: rider.bones[a], b: rider.bones[b], r, p: new V(), q: new V() }));
    const links = [], at = (i, j) => j * W + i, wide = (j) => 0.031 + 0.047 * (j / (H - 1)) ** 0.8, down = LONG / (H - 1); // it flares towards the hem
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { if (i + 1 < W) links.push([at(i, j), at(i + 1, j), wide(j)]); if (j + 1 < H) links.push([at(i, j), at(i, j + 1), down]); if (i + 1 < W && j + 1 < H) { const d = Math.hypot(down, wide(j + 0.5)); links.push([at(i, j), at(i + 1, j + 1), d], [at(i + 1, j), at(i, j + 1), d]); } if (j + 2 < H) links.push([at(i, j), at(i, j + 2), down * 2, 0.12]); }
    this.a = Uint16Array.from(links, (l) => l[0]); this.b = Uint16Array.from(links, (l) => l[1]); this.len = Float32Array.from(links, (l) => l[2]); this.firm = Float32Array.from(links, (l) => l[3] ?? 1);
    const g = new THREE.BufferGeometry(), uv = new Float32Array(n * 2), idx = []; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) { uv[at(i, j) * 2] = i / (W - 1); uv[at(i, j) * 2 + 1] = j / (H - 1); if (i + 1 < W && j + 1 < H) idx.push(at(i, j), at(i, j + 1), at(i + 1, j), at(i + 1, j), at(i, j + 1), at(i + 1, j + 1)); }
    g.setIndex(idx); g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('normal', new THREE.BufferAttribute(this.nrm, 3).setUsage(THREE.DynamicDrawUsage)); g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const m = patchLit(new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.82, side: THREE.DoubleSide }), { key: 'cape', vertexPars: 'varying vec2 vCape;', vertex: 'vCape = uv;', fragmentPars: 'varying vec2 vCape;',
      // wool outside, dark lining inside, a sewn hem along three edges
      fragmentAlbedo: `{ vec2 q = vCape * vec2( 0.8, 1.22 ); float edge = min( min( vCape.x, 1.0 - vCape.x ) * 0.75, ( 1.0 - vCape.y ) * 1.22 ), hem = smoothstep( 0.02, 0.025, edge ), seam = smoothstep( 0.0025, 0.0, abs( edge - 0.027 ) ) * step( 0.45, fract( ( q.x + q.y ) * 70.0 ) );
        float nap = fbm( q * 46.0 ) - 0.5, twill = sin( ( q.x + q.y ) * 900.0 ) * clamp( 1.0 - fwidth( ( q.x + q.y ) * 900.0 ) * 0.4, 0.0, 1.0 );
        vec3 wool = vec3( 0.66, 0.335, 0.022 ) * ( 1.0 + 0.3 * nap + 0.1 * twill ), lining = vec3( 0.028, 0.034, 0.045 ) * ( 1.0 + 0.5 * nap ); diffuseColor.rgb = gl_FrontFacing ? lining : mix( wool * 0.8, wool, hem ) * ( 1.0 - 0.45 * seam ); }`,
      fragmentRough: 'diffuseColor.rgb += diffuseColor.rgb * 0.5 * pow( clamp( 1.0 - abs( dot( vNormal / max( length( vNormal ), 1e-4 ), vViewPosition / max( length( vViewPosition ), 1e-4 ) ) ), 0.0, 1.0 ), 3.0 );' });
    this.mesh = new THREE.Mesh(g, m); this.mesh.castShadow = this.mesh.receiveShadow = true; this.mesh.frustumCulled = false; this.mesh.visible = false;
  }

  /** The collar: a shallow arc from one collarbone round the back of the neck to the other. Also says which way the back faces. */
  _pin() {
    const { bones: B, root } = this.rider, L = B.LeftArm.getWorldPosition(_a), R = B.RightArm.getWorldPosition(_b); _x.subVectors(L, R); if (_x.lengthSq() < 1e-6) _x.set(1, 0, 0); _x.normalize(); _m.addVectors(L, R).multiplyScalar(0.5).sub(root.position);
    _y.setFromMatrixPosition(B.Neck.matrixWorld).sub(_a.setFromMatrixPosition(B.Spine1.matrixWorld)); _y.addScaledVector(_x, -_y.dot(_x)); if (_y.lengthSq() < 1e-6) _y.set(0, 1, 0); _y.normalize(); _z.crossVectors(_x, _y); // out of the chest
    for (let i = 0; i < W; i++) { const t = i / (W - 1) * 2 - 1, k = i * 3, out = Math.abs(t); const x = 0.2 * t, y = 0.1 - 0.02 * out * out, z = -0.185 + 0.13 * out ** 2.6 - 0.022 * (1 - out) * Math.sin(i * 1.571 + 0.8); for (let c = 0; c < 3; c++) { const v = _m.getComponent(c) + _x.getComponent(c) * x + _y.getComponent(c) * y + _z.getComponent(c) * z; this.p[k + c] = this.o[k + c] = v; } }
    for (const e of this.ends) { e.p.setFromMatrixPosition(e.a.matrixWorld).sub(root.position); e.q.setFromMatrixPosition(e.b.matrixWorld).sub(root.position); }
  }
  /** Hang straight down the back, for a fresh start. */
  _hang() { for (let j = 1; j < H; j++) for (let i = 0; i < W; i++) { const k = (j * W + i) * 3, f = (i / (W - 1) - 0.5) * j / (H - 1) * 0.5, z = 0.1 + 0.05 * (j / (H - 1)) * Math.sin(i * 1.571); for (let c = 0; c < 3; c++) this.p[k + c] = this.o[k + c] = this.p[i * 3 + c] + _x.getComponent(c) * f - _y.getComponent(c) * LONG * j / (H - 1) - _z.getComponent(c) * z; } this.fresh = false; }

  /** `vel`: how the rider is seen to move, m/s. `floor`: height of the ground above the rider's feet, for a kneeling landing. */
  update(dt, on, vel, floor, time) {
    this.mesh.visible = on; if (!on) { this.fresh = true; return; }
    const { p, o, a, b, len, firm } = this; this._pin(); this.mesh.position.copy(this.rider.root.position); if (this.fresh) { this.vel.copy(vel); this.acc.set(0, 0, 0); this._hang(); }
    if (dt > 0) { _w.subVectors(vel, this.vel).multiplyScalar(1 / dt).clampLength(0, 70); this.acc.lerp(_w, 1 - Math.exp(-14 * dt)); this.vel.copy(vel); }
    const v = vel.length(), blow = v > 0.01 ? 34 * (1 - Math.exp(-v / 30)) / v : 0, taut = clamp(v / 60, 0, 1), fall = 18 - 8 * taut; this.t = Math.min(this.t + dt, STEP * 3);
    while (this.t >= STEP) {
      this.t -= STEP; time += STEP;
      for (let j = 1; j < H; j++) for (let i = 0; i < W; i++) { // air: pushes on the face of the cloth, drags a little along it, and flutters more towards the hem
        const k = (j * W + i) * 3, h = j / (H - 1), f = Math.sin(time * (9 + 26 * taut) - j * 1.15 + i * 0.5) + 0.6 * Math.sin(time * (5.3 + 17 * taut) - j * 0.7 - i * 0.9), g = (0.35 + blow * v * 0.11) * h * f;
        const px = (p[k] - o[k]) / STEP, py = (p[k + 1] - o[k + 1]) / STEP, pz = (p[k + 2] - o[k + 2]) / STEP, nx = this.nrm[k], ny = this.nrm[k + 1], nz = this.nrm[k + 2];
        const ux = -vel.x * blow - px + nx * g, uy = -vel.y * blow - py + ny * g, uz = -vel.z * blow - pz + nz * g, d = (ux * nx + uy * ny + uz * nz) * 5.5;
        const ax = d * nx + ux * 1.3 - this.acc.x * 0.6, ay = d * ny + uy * 1.3 - this.acc.y * 0.6 - fall, az = d * nz + uz * 1.3 - this.acc.z * 0.6, s = STEP * STEP;
        const x = p[k], y = p[k + 1], z = p[k + 2]; p[k] += clamp((x - o[k]) * 0.985 + ax * s, -0.12, 0.12); p[k + 1] += clamp((y - o[k + 1]) * 0.985 + ay * s, -0.12, 0.12); p[k + 2] += clamp((z - o[k + 2]) * 0.985 + az * s, -0.12, 0.12); o[k] = x; o[k + 1] = y; o[k + 2] = z;
      }
      for (let n = 0; n < 7; n++) {
        for (let l = 0; l < len.length; l++) { const i = a[l] * 3, j = b[l] * 3, dx = p[j] - p[i], dy = p[j + 1] - p[i + 1], dz = p[j + 2] - p[i + 2], d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-9, e = (d - len[l]) / d * firm[l], wi = i < W * 3 ? 0 : 0.5, wj = j < W * 3 ? 0 : 1 - wi; p[i] += dx * e * wi; p[i + 1] += dy * e * wi; p[i + 2] += dz * e * wi; p[j] -= dx * e * wj; p[j + 1] -= dy * e * wj; p[j + 2] -= dz * e * wj; }
        if (n % 2 === 0) this._body(floor);
      }
    }
    this._normals(); const g = this.mesh.geometry.attributes; g.position.needsUpdate = g.normal.needsUpdate = true;
  }
  /** Keep every point outside the body and behind it, and above the ground. */
  _body(floor) {
    const { p } = this;
    for (let k = W * 3; k < p.length; k += 3) {
      for (let e = 0; e < BODY.length; e++) {
        const { p: s, q, r } = this.ends[e], dx = q.x - s.x, dy = q.y - s.y, dz = q.z - s.z, x = p[k] - s.x, y = p[k + 1] - s.y, z = p[k + 2] - s.z, t = clamp((x * dx + y * dy + z * dz) / (dx * dx + dy * dy + dz * dz + 1e-6), 0, 1); let ox = x - dx * t, oy = y - dy * t, oz = z - dz * t; const d = Math.sqrt(ox * ox + oy * oy + oz * oz);
        const front = ox * _z.x + oy * _z.y + oz * _z.z; if (e < 6 && front > 0 && d < r + 0.12) { ox -= _z.x * front; oy -= _z.y * front; oz -= _z.z * front; const l = Math.sqrt(ox * ox + oy * oy + oz * oz) + 1e-6, back = Math.sqrt(Math.max(0, r * r - Math.min(l, r) ** 2)); p[k] = s.x + dx * t + ox - _z.x * back; p[k + 1] = s.y + dy * t + oy - _z.y * back; p[k + 2] = s.z + dz * t + oz - _z.z * back; continue; } // never through to the chest
        if (d < r) { const f = r / Math.max(d, 1e-4) - 1; p[k] += ox * f; p[k + 1] += oy * f; p[k + 2] += oz * f; }
      }
      if (p[k + 1] < floor + 0.03) p[k + 1] = floor + 0.03;
    }
  }
  _normals() {
    const { p, nrm } = this; for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const k = (j * W + i) * 3, l = (j * W + Math.max(0, i - 1)) * 3, r = (j * W + Math.min(W - 1, i + 1)) * 3, u = (Math.max(0, j - 1) * W + i) * 3, d = (Math.min(H - 1, j + 1) * W + i) * 3; _a.set(p[r] - p[l], p[r + 1] - p[l + 1], p[r + 2] - p[l + 2]); _b.set(p[d] - p[u], p[d + 1] - p[u + 1], p[d + 2] - p[u + 2]); _n.crossVectors(_b, _a); const m = _n.length(); if (m > 1e-8) _n.multiplyScalar(1 / m); else _n.set(0, 1, 0); _n.toArray(nrm, k);
    }
  }
  dispose() { this.mesh.geometry.dispose(); this.mesh.material.dispose(); }
}
