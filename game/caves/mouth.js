// A cave mouth as it looks from the valley: a broken, bedded buttress at the foot of the wall with a black cleft under it and
// the blocks that have fallen from it lying in the grass. The mountain
// itself cannot be opened, so the rock stands out from the slope far enough to hold a real recess, and beyond that it is dark.
// Loaded when a walker first comes near a cave, and lit by the valley's own sun.
import * as THREE from 'three';
import { patchLit } from '../lighting.js';

const TAU = Math.PI * 2, clamp = THREE.MathUtils.clamp;
const hash = (x, y) => { let h = Math.imul(x | 0, 374761393) ^ Math.imul(y | 0, 668265263); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
const noise = (x, y) => { const xi = Math.floor(x), yi = Math.floor(y), u = x - xi, v = y - yi, s = (t) => t * t * (3 - 2 * t), a = hash(xi, yi), b = hash(xi + 1, yi), c = hash(xi, yi + 1), d = hash(xi + 1, yi + 1); return a + (b - a) * s(u) + (c - a) * s(v) + (a - b - c + d) * s(u) * s(v); };

// the profile from the buried back of the rock, round its face, over the lip and into the dark: [metres into the slope from the lip, size, shade]
const PROFILE = [[5.2, 3.4, 1], [3.4, 3.0, 1], [1.9, 2.45, 1], [0.8, 1.85, 1], [0.15, 1.3, 0.9], [0, 1, 0.6], [0.4, 0.92, 0.28], [1.0, 0.84, 0.07], [1.7, 0.72, 0.01], [2.3, 0.6, 0]];
const GRASS = [1, 0.9, 0.45, 0.1], AROUND = 44, FACE = 5, W = 0.95, H = 1.8; // FACE: how many of the rings are the rock as it shows, before the lip

/** The mesh for one mouth. `site` is { x, z, yaw }; the ground is read where it stands, so it follows whatever the valley does. */
export function buildMouth(site, terrain) {
  const fx = Math.sin(site.yaw), fz = Math.cos(site.yaw), rx = -fz, rz = fx, y0 = terrain.height(site.x, site.z);
  let foot = 6; for (let t = 0.5; t < 12; t += 0.25) if (terrain.height(site.x + fx * t, site.z + fz * t) - y0 > 0.8) { foot = t; break; } // where the wall begins
  const lip = foot - 1.5, ox = site.x + fx * lip, oz = site.z + fz * lip, oy = Math.min(y0, terrain.height(ox, oz)) - 0.08, seed = site.x * 0.37 + site.z * 0.11, lean = (hash(site.x, site.z) - 0.5) * 0.5;
  const rings = PROFILE.length, cols = AROUND + 1, pos = new Float32Array((rings * cols + 1) * 3), col = new Float32Array((rings * cols + 1) * 3);
  for (let r = 0; r < rings; r++) {
    const [t, size, shade] = PROFILE[r], outer = r < FACE;
    for (let c = 0; c < cols; c++) {
      const th = (c % AROUND) / AROUND * TAU, ct = Math.cos(th), st = Math.sin(th), rad = Math.pow(Math.pow(Math.abs(ct) / W, 2.3) + Math.pow(Math.abs(st) / (H / 2), 2.3), -1 / 2.3);
      // the way in is a cleft: narrower towards its top, and leaning
      const v0 = st * rad + H / 2, k = clamp(v0 / H, 0, 1), u0 = ct * rad * (1 - 0.4 * k * k) + lean * v0;
      // the rock round it is bedded: each bed stands out at its top and is cut back under, and whole blocks of it are missing
      const beds = v0 * 1.5 + noise(seed + ct * 1.3, r * 0.6) * 0.8 + 40, bed = beds - Math.floor(beds), ledge = (bed < 0.8 ? bed / 0.8 : (1 - bed) * 5) - 0.5;
      const block = noise(seed + Math.floor(beds) * 3.7 + Math.floor(th * 2.2 + noise(seed, Math.floor(beds)) * 3) * 1.9, r * 0.45) - 0.45;
      const lump = outer ? ledge * 0.16 + block * 0.5 * (size - 0.95) + (noise(seed + th * 2.6, r * 1.7) - 0.5) * 0.34 + (noise(seed + th * 8.0, r * 4.3) - 0.5) * 0.16 : (noise(seed + th * 4, r * 1.9) - 0.5) * 0.16;
      const s = Math.max(outer ? 1.05 : 0.4, size + (outer ? lump : lump * 0.6)), u = u0 * s * (outer ? 1.55 + 0.25 * noise(seed + r, 3) : 1), v = Math.max((v0 - H / 2) * s * (outer ? 1.15 : 1) + H / 2 - (outer ? 0.2 : 0), -0.5);
      const into = t + (outer ? Math.max(0, v) * 0.32 + block * 0.5 : Math.max(0, v - 1) * 0.3) + (r === FACE ? (noise(seed + th * 5, 7) - 0.5) * 0.3 : 0);
      const i = (r * cols + c) * 3, x = ox + fx * into + rx * u, z = oz + fz * into + rz * u; let y = oy + v;
      // what shows of it comes up out of the ground: its back is under the slope, and its foot is under the turf on the downhill side
      if (outer) { const ground = terrain.height(x, z); if (r === 0) y = Math.min(y, ground - 0.4); else if (st < 0.1) y = Math.min(y, ground - 0.2); }
      pos[i] = x; pos[i + 1] = y; pos[i + 2] = z;
      const tone = (0.82 + 0.36 * noise(seed + u * 1.3 + 9, v * 1.9 + into)) * shade * (0.8 + 0.2 * clamp(v / 1.2, 0, 1)); col[i] = col[i + 2] = tone; col[i + 1] = 0.5 + 0.5 * (GRASS[r] ?? 0); // green carries how far turf may creep over the rock here: over its buried edges, never over its face
    }
  }
  const last = rings * cols, back = PROFILE[rings - 1][0]; pos[last * 3] = ox + fx * back; pos[last * 3 + 1] = oy + H * 0.4; pos[last * 3 + 2] = oz + fz * back; // the dark at the end
  const index = [];
  for (let r = 0; r < rings - 1; r++) for (let c = 0; c < AROUND; c++) { const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1; index.push(a, b, d, b, e, d); } // wound to face outwards, so that turf lies on top of it and not under
  for (let c = 0; c < AROUND; c++) index.push((rings - 1) * cols + c, last, (rings - 1) * cols + c + 1);
  // the rock's own normals are taken across its whole skin, so that light and turf fall on it as on one mass; then the blocks that have come off it, lying about its foot
  const skin = new THREE.BufferGeometry(); skin.setAttribute('position', new THREE.BufferAttribute(pos, 3)); skin.setIndex(index); skin.computeVertexNormals();
  const nor = skin.attributes.normal.array; for (let r = 0; r < rings; r++) { const a = r * cols * 3, b = (r * cols + AROUND) * 3; for (let k = 0; k < 3; k++) nor[a + k] = nor[b + k] = nor[a + k] + nor[b + k]; } skin.normalizeNormals();
  const P = [], N = [], C = []; for (const i of index) { P.push(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); N.push(nor[i * 3], nor[i * 3 + 1], nor[i * 3 + 2]); C.push(col[i * 3], col[i * 3 + 1], col[i * 3 + 2]); }
  skin.dispose();
  const ball = new THREE.IcosahedronGeometry(1, 2), bp = ball.attributes.position.array;
  for (let n = 0; n < 9; n++) {
    const h1 = hash(site.x + n * 7, site.z + n * 3), h2 = hash(site.z + n * 5, site.x + n * 11), h3 = hash(site.x + n * 13, n * 17), side = n % 2 ? 1 : -1;
    const size = 0.25 + h1 * h1 * 0.8, across = side * (1.3 + h2 * 3.4), out = -1.2 + h3 * 3.2 - Math.abs(across) * 0.25, bx = ox - fx * out + rx * across, bz = oz - fz * out + rz * across, by = terrain.height(bx, bz) + size * 0.12; if (Math.abs(by - oy) > 1.8) continue; // a block lies where it fell, not halfway up the wall
    const turn = h2 * TAU, ca = Math.cos(turn), sa = Math.sin(turn), tone = 0.8 + h3 * 0.25, long = 1.1 + h3 * 0.5;
    for (let i = 0; i < bp.length; i += 3) {
      const dx = bp[i], dy = bp[i + 1], dz = bp[i + 2], rr = size * (0.74 + 0.5 * noise(n * 9.1 + dx * 1.3 + dz * 0.8 + 20, dy * 1.3 + dz * 1.0 + n * 3.3) + 0.12 * noise(n * 5.3 + dx * 4.1 + dy * 3.3, dz * 4.4 + dy * 2.1));
      P.push(bx + (dx * ca - dz * sa) * rr * long, by + dy * rr * 0.6, bz + (dx * sa + dz * ca) * rr);
      const nx = (dx * ca - dz * sa) / long, ny = dy / 0.6, nz = dx * sa + dz * ca, nl = Math.hypot(nx, ny, nz) || 1; N.push(nx / nl, ny / nl, nz / nl); C.push(tone, 0.72, tone);
    }
  }
  ball.dispose();
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(P), 3)); g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(N), 3)); g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(C), 3)); g.computeBoundingSphere();
  const material = patchLit(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, side: THREE.DoubleSide }), {
    key: 'cavemouth',
    // the valley's own limestone: pale beds with dark joints between them, cracks, iron stains, wet streaks down the face, turf on whatever lies flat, and no light at all once inside
    fragmentAlbedo: /* glsl */ `{ float dark = smoothstep(0.0, 0.3, vColor.r), n = fbm(vWPos.xz * 1.3 + vWPos.y * 0.9), bed = fbm(vec2(vWPos.y * 4.6 + n * 1.6, (vWPos.x + vWPos.z) * 0.12)), fine = fbm(vWPos.xy * 9.0 + vWPos.z * 7.0);
      vec3 lime = mix(vec3(0.225, 0.207, 0.183), vec3(0.45, 0.402, 0.325), smoothstep(0.3, 0.7, n * 0.6 + bed * 0.4));
      lime = mix(lime, vec3(0.42, 0.315, 0.20), smoothstep(0.6, 0.78, fbm(vWPos.xz * 0.6 + 5.0)) * 0.5);
      float joint = 1.0 - smoothstep(0.0, 0.07, abs(fract(vWPos.y * 2.3 + n * 1.4 + fine * 0.12) - 0.5)), c = fbm(vWPos.xy * 1.9 + vWPos.zx * 1.3 + 3.0), crack = 1.0 - smoothstep(0.0, 0.02, abs(c - 0.5));
      lime *= (0.6 + 0.8 * fine) * mix(0.6, 1.1, smoothstep(0.3, 0.55, bed)) * mix(1.0, 0.5, smoothstep(0.55, 0.8, fbm(vec2(vWPos.x * 6.0 + vWPos.z * 4.0, vWPos.y * 0.5))) * 0.7) * (1.0 - 0.5 * joint) * (1.0 - 0.6 * crack);
      float turf = smoothstep(0.58, 0.86, vWNrm.y + (n - 0.5) * 0.7 + (fine - 0.5) * 0.3) * dark * clamp(vColor.g * 2.0 - 1.0, 0.0, 1.0);
      diffuseColor.rgb = mix(lime, vec3(0.085, 0.125, 0.04) * (0.55 + 0.9 * fine), turf) * vColor.r; lmSun *= dark; lmSky *= dark * dark; }`,
  });
  const mesh = new THREE.Mesh(g, material); mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.castShadow = true; mesh.name = 'cave mouth';
  return mesh;
}
