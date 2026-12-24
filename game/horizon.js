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

  /** False if the box b[o] … b[o + 5] (least x, y, z, then greatest) is certainly behind the terrain. It reads an array because numbers handed from function to function are garbage. */
  visible(b, o) {
    const X = this.x, Z = this.z, x0 = b[o] - X, z0 = b[o + 2] - Z, x1 = b[o + 3] - X, z1 = b[o + 5] - Z, nx = x0 > 0 ? x0 : x1 < 0 ? x1 : 0, nz = z0 > 0 ? z0 : z1 < 0 ? z1 : 0, n2 = nx * nx + nz * nz; if (n2 < 25600) return true;
    const near = Math.sqrt(n2), cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, half = Math.sqrt((x1 - x0) * (x1 - x0) + (z1 - z0) * (z1 - z0)) / 2, far = Math.sqrt(cx * cx + cz * cz), h = b[o + 4] - this.y + MOVE, e = h / (h > 0 ? near : far + half), { rise, steps } = this;
    const s = this.stepAt[Math.min(this.stepAt.length - 1, (near / CELL) | 0)] - 1; if (s < 0) return true;
    const a = Math.atan2(cx, cz) / 6.283185307 * RAYS - 0.5, w = Math.asin(Math.min(1, half / far)) / 6.283185307 * RAYS;
    for (let r = Math.floor(a - w), end = Math.ceil(a + w); r <= end; r++) if (rise[((r + RAYS * 2) % RAYS) * steps + s] < e) return true;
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
  const n = parts.length, mesh = new THREE.BatchedMesh(n, verts, index, material), still = new THREE.Matrix4(), box = new Float32Array(n * 6), reach = new Float64Array(n), ids = new Int32Array(n), on = new Uint8Array(n).fill(1), seen = new Uint8Array(n).fill(1), plane = new Float64Array(24), size = new THREE.Box3();
  parts.forEach(({ geo, range }, i) => { ids[i] = mesh.addInstance(mesh.addGeometry(geo)); mesh.setMatrixAt(ids[i], still); reach[i] = range * range; const { min, max } = size.setFromBufferAttribute(geo.attributes.position).expandByScalar(pad); box.set([min.x, min.y, min.z, max.x, max.y, max.z], i * 6); });
  mesh.frustumCulled = false; mesh.perObjectFrustumCulled = mesh.sortObjects = cast; /* sheets of water look the same in any order, and unsorted they cost nothing while nothing changes */ mesh.castShadow = cast; mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; mesh.renderOrder = order;
  let first = true, atX = 1e9, atY = 1e9, atZ = 1e9; const close = ALWAYS * ALWAYS, slack = cast ? 1 : 0; // what casts a shadow is not chosen by the direction of the view, so it can wait until the lens has moved a metre
  terrain.followers.push((camera, frustum, horizon, looked) => {
    const { x, y, z } = camera.position; if (looked || first) { first = false; for (let i = 0; i < n; i++) seen[i] = horizon.visible(box, i * 6) ? 1 : 0; } else if (slack && Math.abs(x - atX) + Math.abs(y - atY) + Math.abs(z - atZ) < slack) return;
    atX = x; atY = y; atZ = z; if (!cast) for (let k = 0; k < 6; k++) { const { normal: q, constant } = frustum.planes[k]; plane[k * 4] = q.x; plane[k * 4 + 1] = q.y; plane[k * 4 + 2] = q.z; plane[k * 4 + 3] = constant; }
    for (let i = 0, o = 0; i < n; i++, o += 6) {
      const x0 = box[o] - x, y0 = box[o + 1] - y, z0 = box[o + 2] - z, x1 = x - box[o + 3], y1 = y - box[o + 4], z1 = z - box[o + 5], dx = x0 > 0 ? x0 : x1 > 0 ? x1 : 0, dy = y0 > 0 ? y0 : y1 > 0 ? y1 : 0, dz = z0 > 0 ? z0 : z1 > 0 ? z1 : 0, d = dx * dx + dy * dy + dz * dz;
      let want = d < reach[i] && (seen[i] || (cast && d < close)) ? 1 : 0;
      if (want && !cast) for (let k = 0; k < 24; k += 4) { const a = plane[k], b = plane[k + 1], c = plane[k + 2]; if (a * box[o + (a > 0 ? 3 : 0)] + b * box[o + (b > 0 ? 4 : 1)] + c * box[o + (c > 0 ? 5 : 2)] + plane[k + 3] < 0) { want = 0; break; } }
      if (want !== on[i]) mesh.setVisibleAt(ids[i], (on[i] = want) === 1);
    }
  });
  return mesh;
}
