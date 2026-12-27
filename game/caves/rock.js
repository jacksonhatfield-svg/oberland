// The rock: a skin lofted round each passage from the same sections the body is measured against, pushed outward (never
// inward) into pockets, ledges and scallops, and a wet limestone surface lit by nothing but the lamp on the helmet.
import * as THREE from 'three';
import { reach } from './passage.js';

const TAU = Math.PI * 2, clamp = (v, a, b) => (v < a ? a : v > b ? b : v), smooth = (t) => t * t * (3 - 2 * t), step01 = (a, b, v) => smooth(clamp((v - a) / (b - a), 0, 1));

// --- noise for shaping the rock, the same wherever it is asked
const hash = (x, y, z) => { let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647); h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function noise(x, y, z) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z), u = smooth(x - xi), v = smooth(y - yi), w = smooth(z - zi), l = (a, b, t) => a + (b - a) * t;
  return l(l(l(hash(xi, yi, zi), hash(xi + 1, yi, zi), u), l(hash(xi, yi + 1, zi), hash(xi + 1, yi + 1, zi), u), v), l(l(hash(xi, yi, zi + 1), hash(xi + 1, yi, zi + 1), u), l(hash(xi, yi + 1, zi + 1), hash(xi + 1, yi + 1, zi + 1), u), v), w);
}
const fbm = (x, y, z, o = 4) => { let s = 0, a = 0.5; for (let i = 0; i < o; i++) { s += a * noise(x, y, z); x = x * 2.03 + 7.1; y = y * 2.03 + 3.7; z = z * 2.03 + 5.3; a *= 0.5; } return s; };

/**
 * How far the rock stands back from the clear section at a point, in metres: always zero or more, so nothing drawn can be
 * nearer than the body was told. Big hollows, then beds of limestone that break back in ledges, then lumps.
 */
export function relief(x, y, z, size, rough, down, mud = 0) {
  const s = clamp(size * 0.5, 0.05, 1.3) * rough, k = 1 / clamp(size, 0.35, 2.5), floor = step01(0.5, 0.92, down), soft = down * step01(0.2, 0.7, mud);
  const hollow = Math.max(0, fbm(x * 0.9 * k + 11, y * 0.9 * k, z * 0.9 * k + 5, 3) - 0.32) * 2.2;
  // beds dip gently and run true, as limestone does
  const bed = (y + 0.11 * x - 0.06 * z) / (0.16 + 0.32 * clamp(size, 0.3, 2)) + (fbm(x * 0.3, y * 0.2, z * 0.3, 2) - 0.5) * 0.6, f = bed - Math.floor(bed), ledge = step01(0.0, 0.3, f) * (1 - step01(0.45, 1, f)) * (0.35 + 0.65 * noise(x * 0.7, Math.floor(bed) * 3.1, z * 0.7));
  const lump = fbm(x * 4.2 * k, y * 4.2 * k, z * 4.2 * k, 3);
  // only the broad hollows grow with the passage: a steep face needs more points than a big room has. Underfoot the rock keeps
  // close to the section, since that is the floor the body is carried along.
  return s * hollow * 0.55 * (1 - 0.93 * floor) + Math.min(s, 0.45) * (ledge * 0.32 * (1 - Math.max(soft * 0.8, floor * 0.9)) + lump * 0.24 * (1 - Math.max(soft * 0.5, floor * 0.6)));
}

/**
 * A point on the drawn rock of a passage: at distance `s`, in the direction `th` round the section (0 to the right, a quarter
 * turn up to the roof, minus a quarter turn down to the floor). The same sum the mesh is made from.
 */
export function wallPoint(pass, s, th, out = [0, 0, 0], q = {}) {
  const a = pass.at(s, q), hh = a.h / 2, ct = Math.cos(th), st = Math.sin(th), cr = Math.cos(a.roll), sr = Math.sin(a.roll), rad = reach(a, ct, st), lx = ct * cr - st * sr, ly = ct * sr + st * cr;
  const dx = a.R[0] * lx + a.U[0] * ly, dy = a.R[1] * lx + a.U[1] * ly, dz = a.R[2] * lx + a.U[2] * ly, x = a.pos[0] + a.U[0] * hh + dx * rad, y = a.pos[1] + a.U[1] * hh + dy * rad, z = a.pos[2] + a.U[2] * hh + dz * rad;
  const d = relief(x, y, z, Math.min(a.w, a.h), a.rough, clamp(-st, 0, 1), a.mud);
  out[0] = x + dx * d; out[1] = y + dy * d; out[2] = z + dz * d; return out;
}
/** The drawn floor `u` metres to the right of the thread at `s`: where a thing put down there would rest. */
export function floorPoint(pass, s, u, out = [0, 0, 0], q = {}) {
  const a = pass.at(s, q), hw = a.w / 2, x = clamp(u / hw, -0.96, 0.96); let th = -Math.PI / 2 + x * 0.9; // find the direction whose point lies `u` to the side
  for (let i = 0; i < 6; i++) { const ct = Math.cos(th), st = Math.sin(th), got = ct * reach(a, ct, st); th += clamp((u - got) / Math.max(hw, 0.2), -0.3, 0.3) * 0.9; th = clamp(th, -Math.PI + 0.05, -0.05); }
  return wallPoint(pass, s, th, out, q);
}

/**
 * Whether a point is in the open air of a passage as it is drawn (its section, plus however far the rock stands back there).
 * Where two passages meet, the rock of each is left out wherever it would hang in the air of the other.
 */
function inAir(pass, x, y, z, q) {
  const s = pass.nearest(x, y, z); if (s <= 0.01 || s >= pass.len - 0.01) return false;
  const a = pass.at(s, q), hh = a.h / 2, vx = x - (a.pos[0] + a.U[0] * hh), vy = y - (a.pos[1] + a.U[1] * hh), vz = z - (a.pos[2] + a.U[2] * hh);
  if (Math.abs(vx * a.T[0] + vy * a.T[1] + vz * a.T[2]) > 0.5) return false;
  const lx = vx * a.R[0] + vy * a.R[1] + vz * a.R[2], ly = vx * a.U[0] + vy * a.U[1] + vz * a.U[2], cr = Math.cos(a.roll), sr = Math.sin(a.roll), ux = lx * cr + ly * sr, uy = -lx * sr + ly * cr, r = Math.hypot(ux, uy) || 1e-6, ct = ux / r, st = uy / r, rad = reach(a, ct, st);
  if (r > rad + 1.6) return false; if (r < rad - 0.02) return true;
  const k = rad / r, bx = a.pos[0] + a.U[0] * hh + vx * k, by = a.pos[1] + a.U[1] * hh + vy * k, bz = a.pos[2] + a.U[2] * hh + vz * k;
  return r < rad + relief(bx, by, bz, Math.min(a.w, a.h), a.rough, clamp(-st, 0, 1), a.mud) - 0.03;
}

/**
 * Lofts every passage into meshes of a few metres each. Returns { group, triangles }.
 * Per vertex: position, normal, and aRock = (how open to light, mud, wet, half the smaller dimension of the passage there),
 * aDay = how much daylight from a mouth reaches it. A passage may ask for more points round it (`around`) than the rest.
 */
export function buildRock(cave, material, { around: usual = 72 } = {}) {
  const group = new THREE.Group(); let triangles = 0; const q = {}, q2 = {}, days = cave.site.daylight || [{ s: 0, reach: 5 }];
  for (const pass of cave.passages) {
    const around = Math.round(usual * (pass.def.around || 1)), cols = around + 1, mine = days.filter((d) => (d.in || cave.main.id) === pass.id);
    const pools = (cave.water || []).filter((w) => w.pass === pass); // the rock is told how high water stands against it
    const others = cave.links.filter((l) => l.from === pass || l.to === pass).map((l) => ({ pass: l.from === pass ? l.to : l.from, at: l.from === pass ? l.s : l.end ? 0 : l.enter, far: (l.end ? 4 : 2.5) + Math.max(l.to.at(l.enter, q2).w, l.to.at(l.enter, q2).h) }));
    // a pot is a shaft that opens out of another passage's roof and that nobody can get into: each is cut where it hangs in the other, as at a junction
    for (const p of cave.passages) {
      const host = p.def.opens && cave.by[p.def.opens]; if (!host) continue; const a = p.at(0, q2);
      if (p === pass) others.push({ pass: host, at: 0, far: 1e3 }); else if (host === pass) others.push({ pass: p, at: host.nearest(a.pos[0], a.pos[1], a.pos[2]), far: 5 + Math.max(a.w, a.h) });
    }
    // rings closer together where the passage is small, since that is where the rock is a hand's width from the lens
    const rings = []; for (let s = 0; s < pass.len;) { rings.push(s); const a = pass.at(s, q); s += clamp((a.w + a.h) * 2.6 / around, 0.02, 0.6); } rings.push(pass.len); // as fine along the passage as round it
    const n = rings.length, pos = new Float32Array(n * cols * 3), rock = new Float32Array(n * cols * 4), light = new Float32Array(n * cols), level = new Float32Array(n * cols).fill(-1e4), gone = new Uint8Array(n * cols);
    for (let r = 0; r < n; r++) {
      const s = rings[r], a = pass.at(s, q), hh = a.h / 2, cr = Math.cos(a.roll), sr = Math.sin(a.roll), size = Math.min(a.w, a.h), near = others.filter((o) => Math.abs(s - o.at) < o.far);
      const bx = a.pos[0] + a.U[0] * hh, by = a.pos[1] + a.U[1] * hh, bz = a.pos[2] + a.U[2] * hh; let day = 0; for (const d of mine) day = Math.max(day, (d.power ?? 1) * Math.exp(-Math.abs(s - d.s) / d.reach));
      const pool = pools.find((w) => s >= w.s0 - 3 && s <= w.s1 + 3), wy = pool ? (pool.follow ? a.pos[1] + pool.level : pool.y) : -1e4;
      for (let c = 0; c < cols; c++) {
        const th = (c % around) / around * TAU, ct = Math.cos(th), st = Math.sin(th), rad = reach(a, ct, st), down = clamp(-st, 0, 1);
        const lx = ct * cr - st * sr, ly = ct * sr + st * cr; // rolled, about the middle of the section
        const dx = a.R[0] * lx + a.U[0] * ly, dy = a.R[1] * lx + a.U[1] * ly, dz = a.R[2] * lx + a.U[2] * ly;
        const x0 = bx + dx * rad, y0 = by + dy * rad, z0 = bz + dz * rad, d = relief(x0, y0, z0, size, a.rough, down, a.mud), i = r * cols + c;
        pos[i * 3] = x0 + dx * d; pos[i * 3 + 1] = y0 + dy * d; pos[i * 3 + 2] = z0 + dz * d;
        // aRock: deep pockets are dark (a dimple is not), then mud, wetness and the size of the passage
        const mud = clamp(a.mud * (step01(-0.15, -0.75, st) * 1.25 + 0.12) + (fbm(x0 * 1.7, y0 * 1.7, z0 * 1.7, 2) - 0.5) * 0.5 * a.mud, 0, 1);
        rock[i * 4] = clamp(1 - d / 0.3, 0.2, 1); rock[i * 4 + 1] = mud; rock[i * 4 + 2] = a.wet; rock[i * 4 + 3] = size / 2;
        light[i] = day; level[i] = wy;
        for (const o of near) if (inAir(o.pass, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2], q2)) { gone[i] = 1; break; }
      }
    }
    // normals for the whole skin at once, so that neither the seam of a ring nor the join between two meshes shows as a crease
    const all = new Uint32Array((n - 1) * around * 6);
    for (let r = 0, k = 0; r < n - 1; r++) for (let c = 0; c < around; c++) { const a = r * cols + c, b = a + 1, d = a + cols, e = d + 1; all[k++] = a; all[k++] = b; all[k++] = d; all[k++] = b; all[k++] = e; all[k++] = d; } // wound to face inwards
    const whole = new THREE.BufferGeometry(); whole.setAttribute('position', new THREE.BufferAttribute(pos, 3)); whole.setIndex(new THREE.BufferAttribute(all, 1)); whole.computeVertexNormals();
    const nor = whole.attributes.normal.array;
    for (let r = 0; r < n; r++) { const a = r * cols * 3, b = (r * cols + around) * 3; for (let k = 0; k < 3; k++) nor[a + k] = nor[b + k] = nor[a + k] + nor[b + k]; }
    whole.normalizeNormals(); whole.dispose();
    for (let k = 0; k < all.length; k += 3) if (gone[all[k]] && gone[all[k + 1]] && gone[all[k + 2]]) all[k + 1] = all[k + 2] = all[k]; // where another passage opens through this one, there is no rock
    const per = Math.max(8, Math.round(n / Math.max(1, pass.len / 6))); // rings to a mesh: about six metres, so what is behind or round the corner is not drawn
    for (let from = 0; from < n - 1; from += per) {
      const to = Math.min(n - 1, from + per), a = from * cols, b = (to + 1) * cols, g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos.slice(a * 3, b * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor.slice(a * 3, b * 3), 3));
      g.setAttribute('aRock', new THREE.BufferAttribute(rock.slice(a * 4, b * 4), 4)); g.setAttribute('aDay', new THREE.BufferAttribute(light.slice(a, b), 1)); g.setAttribute('aWater', new THREE.BufferAttribute(level.slice(a, b), 1));
      const index = all.slice(from * around * 6, to * around * 6); for (let k = 0; k < index.length; k++) index[k] -= a;
      g.setIndex(new THREE.BufferAttribute(index, 1)); g.computeBoundingSphere();
      const mesh = new THREE.Mesh(g, material); mesh.matrixAutoUpdate = false; group.add(mesh); triangles += index.length / 3;
    }
  }
  return { group, triangles };
}

/**
 * Fallen blocks on the floor of the rooms: `site.blocks` is a list of { s, u, r } along the first passage. Angular, as breakdown
 * is, and drawn with the same rock. The body walks round them (body.js keeps clear of the same list).
 */
export function buildBlocks(cave, material) {
  const list = cave.site.blocks || [], q = {}, days = cave.site.daylight || [{ s: 0, reach: 5 }]; if (!list.length) return null;
  // an octahedron split twice: few enough faces that each one shows
  let tri = [[[1, 0, 0], [0, 1, 0], [0, 0, 1]], [[0, 1, 0], [-1, 0, 0], [0, 0, 1]], [[-1, 0, 0], [0, -1, 0], [0, 0, 1]], [[0, -1, 0], [1, 0, 0], [0, 0, 1]], [[0, 1, 0], [1, 0, 0], [0, 0, -1]], [[-1, 0, 0], [0, 1, 0], [0, 0, -1]], [[0, -1, 0], [-1, 0, 0], [0, 0, -1]], [[1, 0, 0], [0, -1, 0], [0, 0, -1]]];
  const mid = (a, b) => { const m = [a[0] + b[0], a[1] + b[1], a[2] + b[2]], l = Math.hypot(...m); return [m[0] / l, m[1] / l, m[2] / l]; };
  for (let k = 0; k < 2; k++) tri = tri.flatMap(([a, b, c]) => { const ab = mid(a, b), bc = mid(b, c), ca = mid(c, a); return [[a, ab, ca], [ab, b, bc], [ca, bc, c], [ab, bc, ca]]; });
  const n = list.length * tri.length * 3, pos = new Float32Array(n * 3), nor = new Float32Array(n * 3), rock = new Float32Array(n * 4), light = new Float32Array(n); let i = 0;
  list.forEach((b, bi) => {
    const pass = cave.by[b.in] || cave.main, a = pass.at(b.s, q), base = floorPoint(pass, b.s, b.u), size = Math.min(a.w, a.h), lit = days.reduce((m, d) => ((d.in || cave.main.id) === pass.id ? Math.max(m, Math.exp(-Math.abs(b.s - d.s) / d.reach)) : m), 0), turn = bi * 2.4, ct = Math.cos(turn), st = Math.sin(turn);
    const shape = (d) => { // a squat, lopsided lump, flat underneath
      const k = b.r * (0.62 + 0.75 * noise(d[0] * 1.3 + bi * 7.1, d[1] * 1.3 + 3.3, d[2] * 1.3)) , x = d[0] * k * 1.25, y = Math.max(d[1], -0.35) * k * 0.8 + b.r * 0.1, z = d[2] * k; // sunk a little into the floor it lies on
      return [base[0] + x * ct - z * st, base[1] + y, base[2] + x * st + z * ct, y / b.r];
    };
    for (const t of tri) {
      const p = t.map(shape), ux = p[1][0] - p[0][0], uy = p[1][1] - p[0][1], uz = p[1][2] - p[0][2], vx = p[2][0] - p[0][0], vy = p[2][1] - p[0][1], vz = p[2][2] - p[0][2];
      let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx; const l = Math.hypot(nx, ny, nz) || 1; nx /= l; ny /= l; nz /= l;
      for (const v of p) { pos.set([v[0], v[1], v[2]], i * 3); nor.set([nx, ny, nz], i * 3); rock.set([clamp(0.35 + v[3] * 1.2, 0.3, 1), clamp(0.55 - v[3] * 1.4, 0, 0.6) * a.mud * 2, a.wet, size / 2], i * 4); light[i++] = lit; }
    }
  });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 3)); g.setAttribute('aRock', new THREE.BufferAttribute(rock, 4)); g.setAttribute('aDay', new THREE.BufferAttribute(light, 1)); g.setAttribute('aWater', new THREE.BufferAttribute(new Float32Array(n).fill(-1e4), 1)); g.computeBoundingSphere();
  const mesh = new THREE.Mesh(g, material); mesh.matrixAutoUpdate = false; return mesh;
}

// --- the surface, baked once on the graphics card: scalloped, pitted, cracked limestone that repeats without a seam
const BAKE = /* glsl */ `
  precision highp float; varying vec2 vUv;
  float h1(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
  vec2 h2(vec2 p) { float n = h1(p); return vec2(n, h1(p + n + 17.3)); }
  float vn(vec2 p, float per) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h1(mod(i, per)), h1(mod(i + vec2(1, 0), per)), f.x), mix(h1(mod(i + vec2(0, 1), per)), h1(mod(i + vec2(1, 1), per)), f.x), f.y); }
  float fbm(vec2 p, float per) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * vn(p, per); p *= 2.0; per *= 2.0; a *= 0.5; } return s; }
  vec2 cell(vec2 p, float per) { vec2 i = floor(p), f = fract(p); float a = 9.0, b = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 g = vec2(x, y); float d = length(g + h2(mod(i + g, per)) - f); if (d < a) { b = a; a = d; } else if (d < b) b = d; }
    return vec2(a, b); }
  // height in .x; in .y veins of calcite above a half and cracks below it
  vec2 surface(vec2 uv) {
    vec2 w = uv + 0.035 * vec2(fbm(uv * 4.0 + 3.1, 4.0), fbm(uv * 4.0 + 7.7, 4.0)) - 0.0175;
    vec2 big = cell(w * 6.0, 6.0), mid = cell(w * 15.0 + 5.0, 15.0), fine = cell(w * 41.0 + 2.0, 41.0), crack = cell(w * 3.0 + 1.5, 3.0);
    float scallop = big.x * big.x * 1.5 * 0.5 + mid.x * mid.x * 1.5 * 0.24; // spooned hollows with sharp crests between
    float pit = smoothstep(0.3, 0.0, fine.x) * step(0.9, h1(floor(w * 41.0 + 2.0) * 0.731)) * smoothstep(0.45, 0.7, fbm(uv * 6.0 + 2.2, 6.0));
    float grain = fbm(uv * 24.0, 24.0);
    float split = smoothstep(0.022, 0.0, crack.y - crack.x) * smoothstep(0.5, 0.68, fbm(uv * 4.0 + 9.0, 4.0));
    float vein = smoothstep(0.012, 0.0, abs(fbm(uv * 3.0 + 4.4, 3.0) - 0.5)) * smoothstep(0.4, 0.7, vn(uv * 2.0 + 1.0, 2.0));
    return vec2(scallop + grain * 0.2 - pit * 0.16 - split * 0.12 + vein * 0.03, 0.5 + vein * 0.5 - split * 0.3);
  }
  void main() {
    float e = 1.0 / 1024.0; vec2 c = surface(vUv);
    float dx = surface(vUv + vec2(e, 0)).x - surface(vUv - vec2(e, 0)).x, dy = surface(vUv + vec2(0, e)).x - surface(vUv - vec2(0, e)).x;
    gl_FragColor = vec4(clamp(vec2(dx, dy) * 14.0 + 0.5, 0.0, 1.0), clamp(c.x, 0.0, 1.0), c.y);
  }`;

/** Renders the limestone surface into a repeating texture: slope in r and g, height in b, veins and cracks in a. */
export function bakeSurface(renderer, size = 1024) {
  const target = new THREE.WebGLRenderTarget(size, size, { wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter, generateMipmaps: true, depthBuffer: false });
  target.texture.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }', fragmentShader: BAKE, depthTest: false, depthWrite: false }));
  quad.frustumCulled = false; const scene = new THREE.Scene(); scene.add(quad);
  const was = renderer.getRenderTarget(); renderer.setRenderTarget(target); renderer.render(scene, new THREE.Camera()); renderer.setRenderTarget(was);
  quad.geometry.dispose(); quad.material.dispose();
  return target;
}

/** The lamp on the helmet, in the camera's own space, shared by everything it lights. */
export const LAMP_GLSL = /* glsl */ `
  uniform vec3 uLampPos, uLampDir, uLampCol; uniform float uLampOn, uSpill, uMist;
  // light arriving at a point seen at view-space position v: direction to the lamp in l, and how much
  float lamp(vec3 v, out vec3 l) {
    vec3 to = uLampPos - v; float d2 = dot(to, to), d = sqrt(d2); l = to / d;
    float c = dot(-l, uLampDir), a = acos(clamp(c, -1.0, 1.0));
    // a hot middle, a softer ring round it, and a wide dim spill: what a caving lamp with a spot and a flood throws
    float beam = exp(-a * a / 0.02) * 0.8 + exp(-a * a / 0.22) * 0.5 + smoothstep(1.4, 0.2, a) * uSpill;
    beam *= 1.0 + 0.05 * sin(a * 46.0) * smoothstep(0.5, 0.1, a); // the reflector's rings
    return uLampOn * beam / (d2 + 0.012);
  }`;

const VERT = /* glsl */ `
  attribute vec4 aRock; attribute float aDay, aWater;
  varying vec3 vPos, vNormal, vView; varying vec4 vRock; varying float vDay, vWater;
  void main() {
    vPos = position; vNormal = normal; vRock = aRock; vDay = aDay; vWater = aWater;
    vec4 mv = modelViewMatrix * vec4(position, 1.0); vView = mv.xyz; gl_Position = projectionMatrix * mv;
  }`;

const FRAG = /* glsl */ `
  precision highp float;
  uniform sampler2D uSurface, uFbm; uniform vec3 uRock, uMud, uDayCol, uDayPos; uniform float uWet, uTime;
  varying vec3 vPos, vNormal, vView; varying vec4 vRock; varying float vDay, vWater;
  ${LAMP_GLSL}
  // the baked surface laid on from three sides, so it never stretches round a bend. Returns height, veins; adds its slope to g.
  vec2 lay(vec3 p, vec3 w, float size, float strength, inout vec3 g) {
    vec4 x = texture2D(uSurface, p.zy / size), y = texture2D(uSurface, p.xz / size), z = texture2D(uSurface, p.xy / size);
    g += strength * (w.x * vec3(0.0, x.g - 0.5, x.r - 0.5) + w.y * vec3(y.r - 0.5, 0.0, y.g - 0.5) + w.z * vec3(z.r - 0.5, z.g - 0.5, 0.0));
    return w.x * x.ba + w.y * y.ba + w.z * z.ba;
  }
  float ggx(float nh, float r) { float a = r * r, a2 = a * a, d = nh * nh * (a2 - 1.0) + 1.0; return a2 / (3.14159 * d * d); }
  void main() {
    vec3 n = normalize(vNormal), w = pow(abs(n), vec3(6.0)); w /= w.x + w.y + w.z;
    vec3 g = vec3(0.0);
    vec2 a = lay(vPos, w, 1.37, 0.8, g), b = lay(vPos + 3.3, w, 0.29, 0.75, g), c = lay(vPos + 1.7, w, 0.057, 0.7, g);
    vec4 f = texture2D(uFbm, vPos.xz / 9.0 + vPos.y * 0.07), f2 = texture2D(uFbm, vPos.zy / 2.3 + vPos.x * 0.11);
    float open = vRock.x, mud = smoothstep(0.35, 0.7, vRock.y + (f2.r - 0.5) * 0.5 + (a.x - 0.4) * 0.35), height = a.x * 0.6 + b.x * 0.3 + c.x * 0.1;
    // limestone: pale beds and darker ones, iron stain, black where manganese has crept, white veins, dirt in the hollows
    float bed = texture2D(uFbm, vec2(vPos.y * 0.35 + f.g * 0.3, 0.37)).r;
    vec3 rock = uRock * mix(0.78, 1.2, bed) * mix(vec3(1.0), vec3(1.2, 0.98, 0.72), smoothstep(0.42, 0.72, f.b) * 0.8);
    rock = mix(rock, rock * vec3(0.42, 0.4, 0.4), smoothstep(0.66, 0.86, f2.g) * 0.6);
    rock = mix(rock, vec3(0.78, 0.76, 0.7), smoothstep(0.62, 0.95, max(a.y, b.y)));
    rock *= mix(0.66, 1.0, smoothstep(0.02, 0.4, height)) * mix(0.85, 1.05, c.x); // grit, and dirt in the hollows
    // mud lies on the floor, is smeared up the walls where bodies have passed, and settles in every hollow
    float smear = smoothstep(0.55, 0.8, f2.r + (0.5 - height) * 0.5) * 0.45;
    mud = clamp(mud + smear * step(vRock.w, 0.9), 0.0, 1.0);
    vec3 dirt = uMud * mix(0.7, 1.3, f2.b);
    vec3 albedo = mix(rock, dirt, mud);
    // water: a film over most of it that the lamp glares off, dry where the rock stands proud, beads in the scallops
    float wet = smoothstep(0.3, 0.62, vRock.z * uWet * (0.5 + f.r) + (0.5 - height) * 0.45);
    // where water stands against the rock: wet and dark for a hand above it, pale lines where it has stood before, silt below
    float over = vPos.y - vWater + (f2.r - 0.5) * 0.04, fringe = smoothstep(0.16, 0.02, over), under = smoothstep(0.0, -0.04, over);
    float tide = (smoothstep(0.014, 0.0, abs(over - 0.2)) * 0.55 + smoothstep(0.009, 0.0, abs(over - 0.33)) * 0.35) * (1.0 - mud);
    wet = max(wet, fringe) * (1.0 - under); albedo = mix(albedo, vec3(0.62, 0.6, 0.54), tide) * mix(1.0, 0.72, fringe); albedo = mix(albedo, uMud * 0.9, under * 0.45);
    float rough = mix(mix(0.82, 0.2, wet), mix(0.7, 0.34, wet), mud); albedo *= mix(1.0, 0.66, wet);
    g = mix(g, g * 0.3, mud); n = normalize(n - (g - n * dot(g, n)) * 2.4);
    vec3 N = normalize((viewMatrix * vec4(n, 0.0)).xyz), V = normalize(-vView), l;
    float power = lamp(vView, l), nl = dot(N, l), dif = max(nl * 0.85 + 0.15, 0.0), nh = max(dot(N, normalize(l + V)), 0.0), nv = max(dot(N, V), 0.0);
    float spec = ggx(nh, rough) * (0.04 + 0.2 * pow(1.0 - nv, 5.0)) * max(nl, 0.0) * mix(0.3, 1.1, wet) * mix(1.0, 0.45, mud) / (1.0 + 0.12 * dot(vView, vView)); // brighter up close than water alone would give: the film on cave rock is what a lamp shows first
    spec += wet * pow(nh, 1400.0) * 14.0 * step(0.8, c.x + b.x * 0.25) * max(nl, 0.0) / (1.0 + 0.5 * dot(vView, vView)); // beads of water catching the lamp
    float cavity = mix(0.3, 1.0, open) * mix(0.72, 1.0, smoothstep(0.05, 0.35, b.x));
    vec3 col = uLampCol * power * (albedo * dif / 3.14159 * cavity + spec);
    if (over > 0.0 && over < 0.7) { // the lamp's image in the water, thrown back up as a net of light that never keeps still: on a low roof it plays a hand from the face
      vec3 lm; float pm = lamp((viewMatrix * vec4(vPos.x, 2.0 * vWater - vPos.y, vPos.z, 1.0)).xyz, lm); vec3 from = (vec4(lm, 0.0) * viewMatrix).xyz; from.y = -from.y;
      vec2 p = vPos.xz * 1.6 + vPos.y * 0.7; float t = uTime * 0.35, w1 = texture2D(uFbm, p / 4.0 + vec2(t * 0.05, -t * 0.04)).g, w2 = texture2D(uFbm, p / 5.3 + vec2(-t * 0.045, t * 0.055) + 0.4).g;
      float net = pow(clamp(1.0 - abs(w1 - w2) * 6.0, 0.0, 1.0), 4.0) * 3.0 + 0.2;
      col += uLampCol * pm * albedo / 3.14159 * max(dot(n, from), 0.0) * net * smoothstep(0.7, 0.1, over) * cavity;
    }
    // what the lit rock throws back onto the rest of a small space: a glow that a big chamber never returns
    float d = length(vView), near = 1.0 / (1.0 + vRock.w * vRock.w * 3.0);
    col += uLampCol * uLampOn * albedo * cavity * near * 0.05 / (1.0 + d * d * 0.6) * (0.5 + 0.5 * nv);
    // daylight from the mouth, as far as it reaches
    vec3 toDay = normalize(uDayPos - vPos); float sun = max(dot(n, toDay), 0.0); col += uDayCol * albedo * vDay * (0.16 + 0.84 * sun * sqrt(sun)) * cavity;
    // the air: light lost on the way, and the beam itself hanging in damp air
    col *= exp(-d * uMist * 1.5);
    gl_FragColor = vec4(col, 1.0);
  }`;

/** The one material all rock is drawn with. `look` is the cave's own colouring. */
export function rockMaterial(surface, fbm, lamp, look = {}) {
  return new THREE.ShaderMaterial({
    vertexShader: VERT, fragmentShader: FRAG,
    uniforms: {
      ...lamp, uSurface: { value: surface }, uFbm: fbm, uTime: { value: 0 },
      uRock: { value: new THREE.Color().setRGB(...(look.rock || [0.5, 0.46, 0.39])) }, uMud: { value: new THREE.Color().setRGB(...(look.mud || [0.26, 0.17, 0.09])) }, uWet: { value: look.wet ?? 0.75 },
      uDayCol: { value: new THREE.Color(0, 0, 0) }, uDayPos: { value: new THREE.Vector3(0, 1, -3) },
    },
  });
}

/** The uniforms of the lamp, one object for every material that it lights. */
export function lampUniforms() {
  return { uLampPos: { value: new THREE.Vector3(0.0, 0.1, 0.02) }, uLampDir: { value: new THREE.Vector3(0, -0.04, -1).normalize() }, uLampCol: { value: new THREE.Color().setRGB(5.0, 4.82, 4.5) }, uLampOn: { value: 1 }, uSpill: { value: 0.2 }, uMist: { value: 0.02 } };
}
