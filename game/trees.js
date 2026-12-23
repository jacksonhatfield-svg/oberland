// Forests: every tree stands where the Swiss surface model has a real crown, at its measured height.
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { patchLit } from './lighting.js';

function paint(g, fn) {
  const p = g.attributes.position, c = new Float32Array(p.count * 3);
  for (let i = 0; i < p.count; i++) { const v = fn(p.getX(i), p.getY(i), p.getZ(i)); c[i * 3] = v[0]; c[i * 3 + 1] = v[1]; c[i * 3 + 2] = v[2]; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
}

function conifer(tiers, seg, withTrunk) {
  const parts = [];
  if (withTrunk) { const t = new THREE.CylinderGeometry(0.018, 0.034, 0.3, 6, 1, true); t.translate(0, 0.15, 0); parts.push(paint(t, () => [0.16, 0.11, 0.07])); }
  for (let t = 0; t < tiers; t++) {
    const f = t / tiers, y0 = 0.14 + f * 0.8, r = 0.2 * (1 - f * 0.82), hgt = (0.86 / tiers) * 1.9;
    const c = new THREE.ConeGeometry(r, hgt, seg, 1, true); c.rotateY(t * 0.9);
    const p = c.attributes.position;
    for (let i = 0; i < p.count; i++) if (p.getY(i) < 0) { const k = 0.82 + 0.36 * Math.abs(Math.sin(i * 12.9898 + t * 7.1)); p.setX(i, p.getX(i) * k); p.setZ(i, p.getZ(i) * k); p.setY(i, p.getY(i) - 0.012 * (1 - f)); }
    c.translate(0, y0 + hgt / 2, 0);
    const top = y0 + hgt;
    parts.push(paint(c, (x, y) => { const s = 0.5 + 0.5 * ((y - y0) / hgt); const sh = (0.62 + 0.5 * f) * (0.55 + 0.6 * s); return [0.021 * sh, 0.036 * sh, 0.019 * sh]; }));
  }
  const g = mergeGeometries(parts); g.computeVertexNormals();
  const n = g.attributes.normal; // lift normals so crowns catch the sky rather than going black on the shaded side
  for (let i = 0; i < n.count; i++) { const v = new THREE.Vector3(n.getX(i), n.getY(i) + 0.3, n.getZ(i)).normalize(); n.setXYZ(i, v.x, v.y, v.z); }
  return g;
}

function broadleaf(detail, withTrunk) {
  const parts = [];
  if (withTrunk) { const t = new THREE.CylinderGeometry(0.022, 0.04, 0.5, 6, 1, true); t.translate(0, 0.25, 0); parts.push(paint(t.toNonIndexed(), () => [0.17, 0.14, 0.11])); }
  const blobs = withTrunk ? [[0, 0.66, 0, 0.3], [0.14, 0.56, 0.06, 0.2], [-0.12, 0.6, -0.1, 0.22], [0.02, 0.8, -0.04, 0.2]] : [[0, 0.64, 0, 0.33]];
  for (const [x, y, z, r] of blobs) {
    const s = new THREE.IcosahedronGeometry(r, detail); const p = s.attributes.position;
    for (let i = 0; i < p.count; i++) { const k = 0.86 + 0.28 * Math.abs(Math.sin(p.getX(i) * 91.7 + p.getY(i) * 37.3 + p.getZ(i) * 53.1)); p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 1.1, p.getZ(i) * k); }
    s.translate(x, y, z);
    parts.push(paint(s, (px, py) => { const sh = 0.55 + 0.9 * py; return [0.05 * sh, 0.062 * sh, 0.028 * sh]; }));
  }
  const g = mergeGeometries(parts.map((q) => (q.index ? q.toNonIndexed() : q))); g.computeVertexNormals();
  return g;
}

export class Trees {
  constructor(data, terrain, quality) {
    this.terrain = terrain; this.group = new THREE.Group();
    this.far = quality.treeFar; this.hiDist = quality.treeHi;
    const { counts, records, chunks } = data.trees;
    this.n = chunks; this.cs = terrain.size / chunks; this.counts = counts; this.records = records;
    this.offsets = new Uint32Array(counts.length); for (let i = 1; i < counts.length; i++) this.offsets[i] = this.offsets[i - 1] + counts[i - 1];
    this.chunks = new Array(counts.length).fill(null);
    this.uniforms = { uTreeFar: { value: this.far }, uHiDist: { value: this.hiDist }, uHi: { value: 1 } };
    const mat = (hi) => patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0, side: THREE.DoubleSide }), {
      key: 'tree' + hi,
      uniforms: { uTreeFar: this.uniforms.uTreeFar, uHiDist: this.uniforms.uHiDist, uHi: { value: hi } },
      vertexPars: 'uniform float uTreeFar, uHiDist, uHi; uniform vec3 uFocus;',
      vertex: /* glsl */ `
        #ifdef USE_INSTANCING
        { vec3 ip = ( modelMatrix * instanceMatrix * vec4( 0.0, 0.0, 0.0, 1.0 ) ).xyz; float fd = distance( ip, cameraPosition );
          float fade = uHi > 0.5 ? 1.0 - step( uHiDist, fd ) : step( uHiDist, fd ) * ( 1.0 - smoothstep( uTreeFar * 0.82, uTreeFar, fd ) );
          float sway = sin( uTime * 1.1 + ip.x * 0.21 + ip.z * 0.17 ) * 0.010 + sin( uTime * 2.7 + ip.x * 0.5 ) * 0.004;
          transformed.xz += sway * transformed.y * transformed.y * 3.0;
          // keep the line of sight from the camera to the rider clear of trunks and crowns
          vec2 sa = cameraPosition.xz, sb = uFocus.xz - sa; float st = clamp( dot( ip.xz - sa, sb ) / max( dot( sb, sb ), 1e-3 ), 0.0, 1.0 );
          fade *= smoothstep( 2.5, 6.0, distance( ip.xz, sa + sb * st ) );
          transformed *= fade; }
        #endif`,
      fragmentColor: /* glsl */ `
        { float n = fbm( vWPos.xz * 1.7 + vWPos.y * 0.9 );
          diffuseColor.rgb *= 0.75 + 0.5 * n;
          float ts = smoothstep( uSnowLine - 120.0, uSnowLine + 140.0, vWPos.y + ( n - 0.5 ) * 80.0 ) * smoothstep( 0.25, 0.8, vWNrm.y + ( n - 0.5 ) * 0.5 );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.86, 0.89, 0.93 ), ts * 0.8 ); }`,
    });
    this.geo = { c1: conifer(7, 9, true), c0: conifer(3, 5, false), b1: broadleaf(1, true), b0: broadleaf(0, false) };
    this.matHi = mat(1); this.matLo = mat(0);
    this._m = new THREE.Matrix4(); this._q = new THREE.Quaternion(); this._s = new THREE.Vector3(); this._p = new THREE.Vector3(); this._c = new THREE.Color();
    this._up = new THREE.Vector3(0, 1, 0);
  }

  _build(ci, hi) {
    const count = this.counts[ci], off = this.offsets[ci], dv = this.records, size = this.terrain.size;
    const lists = [[], []];
    for (let k = 0; k < count; k++) { const o = (off + k) * 6; lists[dv.getUint8(o + 5) ? 1 : 0].push(o); }
    const meshes = [];
    lists.forEach((list, type) => {
      if (!list.length) return;
      const geo = this.geo[(type ? 'b' : 'c') + (hi ? 1 : 0)];
      const im = new THREE.InstancedMesh(geo, hi ? this.matHi : this.matLo, list.length);
      list.forEach((o, i) => {
        const x = dv.getUint16(o, true) / 65535 * size, z = dv.getUint16(o + 2, true) / 65535 * size, h = dv.getUint8(o + 4) / 4;
        const r = Math.abs(Math.sin(x * 12.9898 + z * 78.233) * 43758.5453) % 1, r2 = (r * 7.13) % 1;
        const hh = h * (type ? 1.0 : 1.12), w = hh * (type ? 1.15 + r2 * 0.5 : 0.95 + r2 * 0.45);
        this._p.set(x, this.terrain.height(x, z) - 0.25, z); this._q.setFromAxisAngle(this._up, r * 6.283); this._s.set(w, hh, w);
        im.setMatrixAt(i, this._m.compose(this._p, this._q, this._s));
        const v = 0.78 + r2 * 0.5; im.setColorAt(i, this._c.setRGB(v * (0.9 + r * 0.25), v, v * (0.85 + r * 0.2)));
      });
      im.instanceMatrix.needsUpdate = true; im.instanceColor.needsUpdate = true;
      im.frustumCulled = false; im.castShadow = !!hi; im.receiveShadow = true; im.matrixAutoUpdate = false;
      meshes.push(im);
    });
    return meshes;
  }

  update(cam, frustum) {
    const n = this.n, cs = this.cs, R = this.far + cs * 0.75, RH = this.hiDist + cs * 0.75;
    const i0 = Math.max(0, Math.floor((cam.x - R) / cs)), i1 = Math.min(n - 1, Math.floor((cam.x + R) / cs));
    const j0 = Math.max(0, Math.floor((cam.z - R) / cs)), j1 = Math.min(n - 1, Math.floor((cam.z + R) / cs));
    let budget = 5;
    const box = (this._box ||= new THREE.Box3());
    for (let ci = 0; ci < this.chunks.length; ci++) {
      const ch = this.chunks[ci]; if (!ch) continue;
      const i = ci % n, j = (ci / n) | 0;
      const dx = Math.max(i * cs - cam.x, 0, cam.x - (i + 1) * cs), dz = Math.max(j * cs - cam.z, 0, cam.z - (j + 1) * cs), d = Math.hypot(dx, dz);
      if (d > R + 600) { for (const m of [...ch.lo, ...(ch.hi || [])]) { this.group.remove(m); m.dispose(); } this.chunks[ci] = null; continue; }
      box.min.set(i * cs, ch.y0, j * cs); box.max.set((i + 1) * cs, ch.y1, (j + 1) * cs);
      const vis = d < R && frustum.intersectsBox(box);
      for (const m of ch.lo) m.visible = vis;
      if (ch.hi) for (const m of ch.hi) m.visible = d < RH; // hi-detail trees cast shadows, so keep them even when off-screen
    }
    for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      const ci = j * n + i; if (!this.counts[ci]) continue;
      const dx = Math.max(i * cs - cam.x, 0, cam.x - (i + 1) * cs), dz = Math.max(j * cs - cam.z, 0, cam.z - (j + 1) * cs), d = Math.hypot(dx, dz);
      if (d > R) continue;
      let ch = this.chunks[ci];
      if (!ch) {
        if (budget-- <= 0) continue;
        const t = this.terrain, tc = t.chunksPerSide, k = tc / n; let y0 = 1e9, y1 = -1e9;
        for (let b = 0; b < k; b++) for (let a = 0; a < k; a++) { const q = (j * k + b) * tc + i * k + a; y0 = Math.min(y0, t.chunkMin[q]); y1 = Math.max(y1, t.chunkMax[q]); }
        ch = this.chunks[ci] = { lo: this._build(ci, false), hi: null, y0, y1: y1 + 50 };
        for (const m of ch.lo) this.group.add(m);
      }
      if (!ch.hi && d < RH && budget-- > 0) { ch.hi = this._build(ci, true); for (const m of ch.hi) this.group.add(m); }
    }
  }
}
