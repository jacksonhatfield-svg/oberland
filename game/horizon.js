// What the mountains hide. From the valley floor most of the map lies behind a cliff or a ridge: rays are walked outwards over
import * as THREE from 'three';
// a coarse map of the lowest ground, and whatever stays below the skyline they find is not drawn.
const CELL = 32, RAYS = 512, FIRST = 56, MOVE = 3; // metres per cell, rays around the viewer, metres to the first sample, metres travelled before looking again

export class Horizon {
  constructor(terrain) {
    const n = (this.n = Math.ceil(terrain.size / CELL)), k = CELL / terrain.cell, N = terrain.n, low = new Float32Array(n * n).fill(1e9);
    for (let r = 0; r < N; r += 2) for (let c = 0, o = ((r / k) | 0) * n; c < N; c += 2) { const v = terrain.h[r * N + c], i = o + ((c / k) | 0); if (v < low[i]) low[i] = v; }
    // the lowest of nine cells, so a ray also answers for the gaps on either side of it
    this.low = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) { let v = 1e9; for (let b = Math.max(0, j - 1); b <= Math.min(n - 1, j + 1); b++) for (let a = Math.max(0, i - 1); a <= Math.min(n - 1, i + 1); a++) v = Math.min(v, low[b * n + a]); this.low[j * n + i] = v; }
    this.t = []; for (let t = FIRST; t < terrain.size * 1.42; t += Math.max(CELL, t * 0.045)) this.t.push(t);
    this.steps = this.t.length; this.rise = new Float32Array(RAYS * this.steps);
    this.stepAt = new Uint8Array(Math.ceil(24000 / CELL)); for (let i = 0, s = 0; i < this.stepAt.length; i++) { while (s < this.steps && this.t[s] + CELL <= i * CELL) s++; this.stepAt[i] = s; } // samples that lie wholly in front of a distance
    this.x = this.z = this.y = 1e9; this.version = 0;
  }

  /** Look around from a new position. Returns true when the skyline was drawn again; `version` counts those times. */
  update(p) {
    if (Math.abs(p.x - this.x) + Math.abs(p.y - this.y) + Math.abs(p.z - this.z) < MOVE) return false;
    this.x = p.x; this.y = p.y; this.z = p.z; this.version++;
    const { n, low, t, steps, rise } = this, y = p.y + MOVE;
    for (let r = 0; r < RAYS; r++) {
      const a = (r + 0.5) / RAYS * 6.283185307, dx = Math.sin(a) / CELL, dz = Math.cos(a) / CELL, x = p.x / CELL, z = p.z / CELL; let top = -1e9;
      for (let s = 0, o = r * steps; s < steps; s++) {
        const d = t[s], i = Math.floor(x + dx * d), j = Math.floor(z + dz * d);
        if (i >= 0 && j >= 0 && i < n && j < n) { const h = low[j * n + i] - y, e = h / (h > 0 ? d + CELL : d - CELL); if (e > top) top = e; }
        rise[o + s] = top;
      }
    }
    return true;
  }

  /** False if a box standing on this footprint and reaching up to `top` is certainly behind the terrain. */
  visible(x0, z0, x1, z1, top) {
    const X = this.x, Z = this.z, nx = Math.max(x0 - X, 0, X - x1), nz = Math.max(z0 - Z, 0, Z - z1), near = Math.hypot(nx, nz); if (near < 160) return true;
    const cx = (x0 + x1) / 2 - X, cz = (z0 + z1) / 2 - Z, half = Math.hypot(x1 - x0, z1 - z0) / 2, far = Math.hypot(cx, cz), h = top - this.y + MOVE, e = h / (h > 0 ? near : far + half);
    const s = this.stepAt[Math.min(this.stepAt.length - 1, (near / CELL) | 0)] - 1; if (s < 0) return true;
    const a = Math.atan2(cx, cz) / 6.283185307 * RAYS - 0.5, w = Math.asin(Math.min(1, half / far)) / 6.283185307 * RAYS;
    for (let r = Math.floor(a - w), end = Math.ceil(a + w); r <= end; r++) if (this.rise[((r + RAYS * 2) % RAYS) * this.steps + s] < e) return true;
    return false;
  }
}

const ALWAYS = 130; // metres within which nothing that casts a shadow is left out for being hidden
/**
 * Geometry that shares a material, drawn in one call: only the parts that can be seen, nearest first where that saves work.
 * `parts`: [{ geo, range }], range in metres from the lens. `pad`: how far the shader may move a vertex. Casters are also culled for the shadow map.
 */
export function batch(terrain, parts, material, { order = 0, cast = false, pad = 1 } = {}) {
  let verts = 0, index = 0; for (const { geo } of parts) { verts += geo.attributes.position.count; index += geo.index.count; }
  const mesh = new THREE.BatchedMesh(parts.length, verts, index, material), still = new THREE.Matrix4(), list = parts.map(({ geo, range }) => {
    const id = mesh.addInstance(mesh.addGeometry(geo)); mesh.setMatrixAt(id, still); return { id, range, on: true, seen: true, box: new THREE.Box3().setFromBufferAttribute(geo.attributes.position).expandByScalar(pad) };
  });
  mesh.frustumCulled = false; mesh.perObjectFrustumCulled = mesh.sortObjects = cast; /* sheets of water look the same in any order, and unsorted they cost nothing while nothing changes */ mesh.castShadow = cast; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = order; let first = true;
  terrain.followers.push((camera, frustum, horizon, looked) => {
    const { x, y, z } = camera.position;
    for (const p of list) {
      const { min, max } = p.box; if (looked || first) p.seen = horizon.visible(min.x, min.z, max.x, max.z, max.y);
      const d = Math.hypot(Math.max(min.x - x, 0, x - max.x), Math.max(min.y - y, 0, y - max.y), Math.max(min.z - z, 0, z - max.z)), on = d < p.range && (p.seen || cast && d < ALWAYS) && (cast || frustum.intersectsBox(p.box));
      if (on !== p.on) mesh.setVisibleAt(p.id, (p.on = on));
    }
    first = false;
  });
  return mesh;
}
