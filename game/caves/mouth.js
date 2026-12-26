// A cave mouth as it looks from the valley: a nose of rock at the foot of the wall with a black cleft under it. The mountain
// itself cannot be opened, so the rock stands out from the slope far enough to hold a real recess, and beyond that it is dark.
// Loaded when a walker first comes near a cave, and lit by the valley's own sun.
import * as THREE from 'three';
import { patchLit } from '../lighting.js';

const TAU = Math.PI * 2, clamp = THREE.MathUtils.clamp;
const hash = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, s = (t) => t * t * (3 - 2 * t), a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * s(u) + (c - a) * s(v) + (a - b - c + d) * s(u) * s(v); };

// the profile from the buried back of the rock, round its face, over the lip and into the dark: [metres into the slope from the lip, size, shade]
const PROFILE = [[3.4, 2.3, 1], [1.7, 2.05, 1], [0.7, 1.75, 1], [0.12, 1.36, 0.95], [0, 1, 0.7], [0.35, 0.93, 0.34], [0.9, 0.84, 0.1], [1.5, 0.74, 0.02], [2.0, 0.6, 0]];
const AROUND = 30, W = 0.98, H = 1.85;

/** The mesh for one mouth. `site` is { x, z, yaw }; the ground is read where it stands, so it follows whatever the valley does. */
export function buildMouth(site, terrain) {
  const fx = Math.sin(site.yaw), fz = Math.cos(site.yaw), rx = -fz, rz = fx, y0 = terrain.height(site.x, site.z);
  let foot = 6; for (let t = 0.5; t < 12; t += 0.25) if (terrain.height(site.x + fx * t, site.z + fz * t) - y0 > 0.8) { foot = t; break; } // where the wall begins
  const lip = foot - 1.5, ox = site.x + fx * lip, oz = site.z + fz * lip, oy = Math.min(y0, terrain.height(ox, oz)) - 0.08, seed = site.x * 0.37 + site.z * 0.11;
  const rings = PROFILE.length, cols = AROUND + 1, pos = new Float32Array((rings * cols + 1) * 3), col = new Float32Array((rings * cols + 1) * 3);
  for (let r = 0; r < rings; r++) {
    const [t, size, shade] = PROFILE[r], outer = r < 4;
    for (let c = 0; c < cols; c++) {
      const th = (c % AROUND) / AROUND * TAU, ct = Math.cos(th), st = Math.sin(th), rad = Math.pow(Math.pow(Math.abs(ct) / W, 2.6) + Math.pow(Math.abs(st) / (H / 2), 2.6), -1 / 2.6);
      const lump = outer ? (noise(seed + ct * 2.1 + r * 0.9, st * 2.1 + r * 1.7) - 0.4) * 0.9 * (size - 0.9) + (noise(seed + th * 3.1, r * 2.3) - 0.5) * 0.45 + (noise(seed + th * 9.0, r * 5.1) - 0.5) * 0.22 : (noise(seed + th * 4, r * 1.9) - 0.5) * 0.16;
      const s = size + (outer ? lump : lump * 0.6), u = ct * rad * s * (outer ? 1.5 : 1), v = Math.max(st * rad * s + H / 2 - (outer ? 0.25 : 0), -0.4), into = t + (outer ? Math.max(0, v) * 0.42 : Math.max(0, v - 1) * 0.3) + (r === 4 ? (noise(seed + th * 5, 7) - 0.5) * 0.3 : 0);
      const i = (r * cols + c) * 3; pos[i] = ox + fx * into + rx * u; pos[i + 1] = oy + v; pos[i + 2] = oz + fz * into + rz * u;
      const tone = (0.8 + 0.4 * noise(seed + u * 1.3 + 9, v * 1.9 + into)) * shade * (0.75 + 0.25 * clamp(v / 1.2, 0, 1)); col[i] = 0.3 * tone; col[i + 1] = 0.29 * tone; col[i + 2] = 0.265 * tone;
    }
  }
  const last = rings * cols, back = PROFILE[rings - 1][0]; pos[last * 3] = ox + fx * back; pos[last * 3 + 1] = oy + H * 0.4; pos[last * 3 + 2] = oz + fz * back; // the dark at the end
  const index = [];
  for (let r = 0; r < rings - 1; r++) for (let c = 0; c < AROUND; c++) { const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1; index.push(a, d, b, b, d, e); }
  for (let c = 0; c < AROUND; c++) index.push((rings - 1) * cols + c, last, (rings - 1) * cols + c + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.setIndex(index); g.computeVertexNormals();
  const nor = g.attributes.normal.array; for (let r = 0; r < rings; r++) { const a = r * cols * 3, b = (r * cols + AROUND) * 3; for (let k = 0; k < 3; k++) nor[a + k] = nor[b + k] = nor[a + k] + nor[b + k]; } g.normalizeNormals(); g.computeBoundingSphere();
  const material = patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, side: THREE.DoubleSide }), {
    key: 'cavemouth',
    // bedded, weathered limestone: streaks down the face, lichen grey on top, and no light at all once inside
    fragmentAlbedo: /* glsl */ `{ float n = fbm(vWPos.xz * 2.1 + vWPos.y * 1.3), bed = fbm(vec2(vWPos.y * 3.0 + n, 0.4)), dark = smoothstep(0.0, 0.25, dot(vColor.rgb, vec3(0.7)));
      diffuseColor.rgb *= (0.6 + 0.7 * n) * mix(0.7, 1.15, bed) * mix(0.55, 1.0, smoothstep(0.3, 0.6, fbm(vec2(vWPos.x * 7.0 + vWPos.z * 5.0, vWPos.y * 0.6)))); diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * vec3(0.8, 0.86, 0.7), smoothstep(0.55, 0.75, fbm(vWPos.xz * 0.9)) * 0.5 * dark); lmSun *= dark; lmSky *= dark * dark; }`,
  });
  const mesh = new THREE.Mesh(g, material); mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = 'cave mouth';
  return mesh;
}
