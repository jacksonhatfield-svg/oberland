// The villages: real roofs and walls from swissBUILDINGS3D, given eaves, snow, balconies and chimneys, and dressed in the shader (timber, plaster, recessed windows).
import * as THREE from 'three';
import { patchLit } from './lighting.js';
import { Kit, kitMaterial, STONE, TIMBER, STEEL } from './kit.js';
import { addVillageProps, roadMap } from './props.js';
import { ORDER } from './terrain.js';
import { batch } from './horizon.js';
import { built } from './village/plan.js';
import { artTextures } from './art.js';
import { HOUSE, SHED, CABIN, CHURCH, HALL, SILO, OPEN, FRONT, COMMON, WALL_PARS, WALL_FRAG } from './town/facade.js';
import { lookOf, canopyRoof } from './town/survey.js';

export const ROOF = 0.24, SLAB = 0.42; // thickness of a roof, and of the snow on it
/** Share of the full snow slab that a roof of upward normal `ny` holds; it lies from 190 m below the snow line, whole from 60 m above. */
export const roofSnow = (ny, seed) => THREE.MathUtils.smoothstep(ny, 0.5, 0.8) * (0.7 + 0.3 * fract(seed * 7.7));
const STOREY = 2.75, CELL = 128, DETAIL_RANGE = 560, SMALL_RANGE = 260, FINE_RANGE = 150; // metres: cells to cull by, then how far eaves and balconies, benches and lamps, and doorsteps and flower pots are drawn
const CENTRES = [[3305, 5790, 260], [4545, 1500, 260], [5545, 690, 280]]; // where the ground floor on the street is a shop window: x, z, radius
const TILES = 0, FASCIA = 1, SOFFIT = 2, SNOW_EDGE = 3, GUTTER = 4;
const fract = (x) => x - Math.floor(x);

// vRoof: snow weight, part, kind, seed (bytes). vDeep: depth of the snow slab here.
const ROOF_FRAG = /* glsl */ `
{
  float part = floor( vRoof.y + 0.5 ), kind = floor( vRoof.z + 0.5 ), seed = vRoof.w / 255.0; kind = mod( kind, 16.0 ); bool church = kind == 4.0, plain = kind == 2.0 || kind == 3.0 || kind == 5.0 || kind > 7.5;
  float h1 = fract( seed * 17.31 ), h2 = fract( seed * 53.7 ); vec3 N = vWNrm, col; bRough = 0.85; bDrift = vec2( 0.0 );
  float n1 = fbm( vWPos.xz * 0.9 ), dl = length( N.xz ); vec2 d = dl > 1e-3 ? N.xz / dl : vec2( 1.0, 0.0 );
  if ( part > 3.5 ) { col = h2 < 0.45 ? vec3( 0.20, 0.105, 0.065 ) : vec3( 0.24, 0.25, 0.25 ); col *= 0.75 + 0.5 * n1; bRough = 0.45; } // gutters, copper or zinc
  else if ( part > 1.5 && part < 2.5 ) { // under the eaves: boards on rafters, which stand out towards you
    vec3 V = vWPos - cameraPosition; vec2 a = vec2( -d.y, d.x ); float x = dot( vWPos.xz, a ), drop = max( abs( V.y ), 0.3 ), w = max( fwidth( x ) / 0.78, 0.004 ), x0 = x / 0.78, x1 = x0 - clamp( dot( V.xz, a ) / drop, - 4.0, 4.0 ) * 0.15 / 0.78, near = 1.0 - smoothstep( 0.12, 0.4, w ), g = texture2D( uNoise, vec2( x * 9.0, dot( vWPos.xz, d ) * 1.1 ) / 256.0 ).r;
    float f0 = abs( fract( x0 ) - 0.5 ), f1 = abs( fract( x1 ) - 0.5 ), face_ = 1.0 - smoothstep( 0.09 - w, 0.09 + w, f1 ), flank = floor( x0 + 0.41 ) == floor( x1 + 0.41 ) ? 0.0 : 1.0; col = timberTone( h2 * 0.8 ) * ( 0.65 + 0.7 * g ) * mix( 0.5, mix( mix( 0.34 + 0.3 * smoothstep( 0.09, 0.4, f0 ), 0.30, flank ), 1.05, face_ ), dl > 0.03 && ! plain ? near : 0.0 ); }
  else if ( part > 0.5 && part < 1.5 ) { float g = texture2D( uNoise, vec2( ( vWPos.x + vWPos.z ) * 1.3, vWPos.y * 20.0 ) / 256.0 ).r; col = ( plain && h1 > 0.45 ? vec3( 0.23, 0.225, 0.215 ) : timberTone( h2 * 0.8 ) ) * ( 0.7 + 0.6 * g ) * 0.8; }
  else {
    // courses are measured down the slope, not in height, so shallow roofs keep narrow rows
    float down = dot( vWPos.xz, d ) / max( N.y, 0.25 ), across = dot( vWPos.xz, vec2( -d.y, d.x ) ); bool metal = kind == 3.0 ? true : plain ? h1 > 0.3 : h1 > 0.86 && !church;
    vec2 t = metal ? vec2( across / 0.55, down / 40.0 ) : vec2( across / 0.24, down / 0.32 ); t.x += metal ? 0.0 : 0.5 * mod( floor( t.y ), 2.0 ); vec2 tf = fract( t ), aw = max( vec2( fwidth( across / ( metal ? 0.55 : 0.24 ) ), fwidth( t.y ) ), vec2( 1e-3 ) );
    vec3 tone = kind == 3.0 ? vec3( 0.36, 0.36, 0.345 ) * ( 0.75 + 0.35 * h2 ) : plain && metal ? ( h2 < 0.35 ? vec3( 0.115, 0.055, 0.042 ) : h2 < 0.7 ? vec3( 0.13, 0.135, 0.14 ) : vec3( 0.085, 0.10, 0.085 ) ) : church ? vec3( 0.085, 0.10, 0.085 ) : h1 < 0.38 ? vec3( 0.105, 0.105, 0.11 ) : h1 < 0.62 ? vec3( 0.215, 0.095, 0.06 ) : h1 < 0.86 ? vec3( 0.17, 0.14, 0.115 ) : vec3( 0.20, 0.21, 0.215 );
    float fine = 1.0 - smoothstep( 0.25, 0.9, max( aw.x, aw.y ) ), fineRow = 1.0 - smoothstep( 0.25, 0.9, aw.y );
    col = tone * ( 0.72 + 0.56 * n1 ) * mix( 1.0, 0.75 + 0.5 * h11( dot( floor( t ), vec2( 12.99, 78.23 ) ) ), fine );
    if ( metal ) col *= 1.0 + 0.35 * fine * ( band( tf.x, 0.0, 0.05, aw.x ) - band( tf.x, 0.05, 0.14, aw.x ) );
    else col *= 1.0 - 0.45 * fineRow * smoothstep( 0.80, 1.0, tf.y ) - 0.25 * fine * ( 1.0 - smoothstep( 0.0, 0.09, min( tf.x, 1.0 - tf.x ) ) );
    if ( N.y > 0.982 && kind != 3.0 && part < 0.5 ) { float moss = smoothstep( 0.45, 0.62, fbm( vWPos.xz * 0.35 + seed * 9.0 ) ) * step( 0.4, h2 ); vec2 q = vWPos.xz * 11.0; float grit = 1.0 - smoothstep( 0.2, 0.7, max( fwidth( q.x ), fwidth( q.y ) ) ); // flat roofs are gravelled, and some have gone green
      col = mix( vec3( 0.165, 0.16, 0.15 ), vec3( 0.075, 0.085, 0.03 ), moss * 0.8 ) * ( 0.7 + 0.6 * fbm( vWPos.xz * 3.1 ) ) * mix( 1.0, 0.65 + 0.7 * vnoise( q ), grit ); }
    bRough = metal ? 0.5 : 0.82;
    float s = max( smoothstep( 0.04, 0.12, vDeep ), smoothstep( uSnowLine - 640.0, uSnowLine - 160.0, vWPos.y ) * smoothstep( 0.52, 0.60, n1 ) * smoothstep( 0.6, 0.82, N.y ) * 0.9 );
    if ( s > 0.02 ) { // settled snow: soft swells and a fine crust
      vec2 p = vWPos.xz * 0.42, q = vWPos.xz * 3.1; float a = fbm( p ), c = fbm( q ); bDrift = s * ( vec2( fbm( p + vec2( 0.35, 0.0 ) ) - a, fbm( p + vec2( 0.0, 0.35 ) ) - a ) * 0.5 + vec2( fbm( q + vec2( 0.4, 0.0 ) ) - c, fbm( q + vec2( 0.0, 0.4 ) ) - c ) * 0.16 * ( 1.0 - smoothstep( 0.02, 0.12, fwidth( vWPos.x ) + fwidth( vWPos.z ) ) ) );
      col = mix( col, vec3( 0.87, 0.90, 0.945 ) * ( 0.88 + 0.14 * a + 0.06 * c ), s ); bRough = mix( bRough, 0.6, s ); }
  }
  diffuseColor.rgb = col;
}`;

/** Typed arrays that grow as vertices are appended. */
class Mesher {
  constructor(sizes) { this.n = 0; this.cap = 1024; this.idx = []; this.slots = Object.entries(sizes).map(([name, [T, s, norm]]) => ({ name, T, s, norm, a: new T(this.cap * s) })); }
  /** One small array per attribute, in the order the sizes were given. */
  vert(v0, v1, v2, v3, v4) {
    if (this.n === this.cap) { this.cap *= 2; this.slots.forEach((o) => { const b = new o.T(this.cap * o.s); b.set(o.a); o.a = b; }); }
    this._put(0, v0); this._put(1, v1); this._put(2, v2); if (v3) { this._put(3, v3); this._put(4, v4); }
    return this.n++;
  }
  _put(i, v) { const { a, s } = this.slots[i], o = this.n * s; for (let k = 0; k < s; k++) a[o + k] = v[k]; }
  quad(a, b, c, d) { this.idx.push(a, b, c, a, c, d); }
  build() {
    const g = new THREE.BufferGeometry();
    for (const { name, s, norm, a } of this.slots) g.setAttribute(name, new THREE.BufferAttribute(a.slice(0, this.n * s), s, !!norm));
    g.setIndex(new THREE.BufferAttribute(this.n > 65535 ? new Uint32Array(this.idx) : new Uint16Array(this.idx), 1)); g.computeBoundingSphere(); return g;
  }
}
const WALL_VERTS = { position: [Float32Array, 3], normal: [Int8Array, 4, true], aInfo: [Float32Array, 4], aTop: [Float32Array, 4], aGnd: [Float32Array, 4] };
const ROOF_VERTS = { position: [Float32Array, 3], normal: [Int8Array, 4, true], aRoof: [Uint8Array, 4] };

export class Buildings {
  constructor(data, terrain) {
    this.terrain = terrain; this.group = new THREE.Group(); this.obbs = data.features.obbs; this.brooks = data.features.water; this.reserved = data.reserved;
    this.cells = new Map(); this.walls = []; this.looks = new Int8Array(this.obbs.length); this.shelters = []; this.flues = []; this.covers = [];
    const maps = CENTRES.map(([x, z, radius]) => ({ x, z, radius, road: roadMap(terrain, x, z, radius * 2 + 40).road })); this.streetAt = (x, z) => maps.find((m) => Math.hypot(x - m.x, z - m.z) < m.radius)?.road; this.shops = []; this.roads = roadMap(terrain, terrain.size / 2, terrain.size / 2, terrain.size).road;
    this.roofTris = new Float32Array(data.buildings.count * 3); this.nRoof = 0; this.roofStart = new Uint32Array(this.obbs.length + 1);
  }
  /** The long part of the building work, in pieces with room for the loading screen between them: run it to its end. */
  *raise(data) {
    this._indexCollision(); const { position: P, normal: N, info: I, count } = data.buildings; let b = 0, k = 0;
    for (let i = 0; i < count;) { // triangles arrive building by building; the seed says which
      const s = fract(I[i * 4 + 2] + 1e-5); let e = i; while (e < count && Math.abs(fract(I[e * 4 + 2] + 1e-5) - s) < 5e-6) e += 3;
      while (b < this.obbs.length - 1 && Math.abs(fract(b * 0.61803398875) + 1e-5 - s) > 2e-5) this.roofStart[++b] = this.nRoof;
      this._building(b, i, e, P, N, I); i = e; this.roofStart[++b] = this.nRoof; if (++k % 150 === 0) yield;
    }
    while (b < this.obbs.length) this.roofStart[++b] = this.nRoof;
    this.roofTris = this.roofTris.slice(0, this.nRoof * 9);
    this._indexCollision(); for (const s of this.shelters) this._posts(s); yield;
    yield* addVillageProps(this, STOREY); this.terrain.roads = null; yield;
    yield* this._buildMeshes(); this.cells = this.walls = null;
  }

  _moreRoof(n) { const t = new Float32Array((this.nRoof + n) * 9 + 9000); t.set(this.roofTris); this.roofTris = t; }

  /** What stands in one square of the map: wall, roof, the trim of the roofs, `kit` for balconies and chimneys, `small` for what is not worth drawing from far away, `fine` for what is only seen from the street. */
  detailAt(x, z) {
    const i = Math.floor(x / CELL), j = Math.floor(z / CELL), k = j * 1000 + i; let c = this.cells.get(k);
    if (!c) this.cells.set(k, (c = { x: i * CELL, z: j * CELL, wall: new Mesher(WALL_VERTS), roof: new Mesher(ROOF_VERTS), trim: new Mesher(ROOF_VERTS), kit: new Kit(), small: new Kit(), fine: new Kit() })); return c;
  }

  _building(b, from, to, P, N, I) {
    const o = this.obbs[b], T = this.terrain, z0 = I[from * 4 + 2], kind = Math.floor(z0 + 1e-3), seed = fract(z0 + 1e-3) - 1e-3, look = Math.min(4095, Math.round(seed * 4096)) / 4096, given = kind - (kind % 4 >= 2 ? 2 : 0), hgt = I[from * 4 + 3];
    const cell = this.detailAt(o[0], o[1]);
    const v3 = (i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]], planes = new Map(), roofs = []; let spin = [0, 0];
    for (let i = from; i < to; i += 3) {
      const n = [N[i * 3] / 127, N[i * 3 + 1] / 127, N[i * 3 + 2] / 127];
      if (Math.floor(I[i * 4 + 2] + 1e-3) % 4 >= 2) { roofs.push({ v: [v3(i), v3(i + 1), v3(i + 2)], n }); continue; }
      const l = Math.hypot(n[0], n[2]) || 1, nx = n[0] / l, nz = n[2] / l, d = P[i * 3] * nx + P[i * 3 + 2] * nz, k = `${Math.round(Math.atan2(nz, nx) * 25)}|${Math.round(d * 4)}`;
      let w = planes.get(k); if (!w) planes.set(k, (w = { nx, nz, i: [], area: 0 })); w.i.push(i, i + 1, i + 2);
      const [p, q, r] = [v3(i), v3(i + 1), v3(i + 2)], ar = Math.hypot((q[1] - p[1]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[1] - p[1]), (q[2] - p[2]) * (r[0] - p[0]) - (q[0] - p[0]) * (r[2] - p[2]), (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0])), an = Math.atan2(nz, nx) * 4;
      spin[0] += ar * Math.cos(an); spin[1] += ar * Math.sin(an);
    }
    this._squareUp(o, Math.atan2(spin[1], spin[0]) / 4, from, to, P);
    let flat = 0, tilt = 0, crown = -1e9; for (const { v: [p, q, r], n } of roofs) { const a = Math.abs((q[0] - p[0]) * (r[2] - p[2]) - (r[0] - p[0]) * (q[2] - p[2])); flat += a; tilt += a / Math.max(0.1, n[1]); } for (let i = from; i < to; i++) crown = Math.max(crown, P[i * 3 + 1]);
    let low = 1e9, high = -1e9; for (const i of [-1, 0, 1]) for (const j of [-1, 0, 1]) { const y = T.height(o[0] + o[2] * o[4] * i - o[3] * o[5] * j, o[1] + o[3] * o[4] * i + o[2] * o[5] * j); low = Math.min(low, y); high = Math.max(high, y); }
    if (crown < low + 0.4) { this.looks[b] = -1; return; } // a cellar
    const sort = (this.looks[b] = given < CHURCH ? lookOf({ x: o[0], z: o[1], long: 2 * Math.max(o[4], o[5]), wide: 2 * Math.min(o[4], o[5]), high: hgt, shows: crown - low, pitch: tilt ? Math.acos(Math.min(1, flat / tilt)) * 57.3 : 0, sides: planes.size }, seed) : given);

    // walls: measure each flat face so the shader can fit windows to it
    const datum = planes.size ? P[planes.values().next().value.i[0] * 3 + 1] - I[planes.values().next().value.i[0] * 4 + 1] : o[6];
    const road = sort === HOUSE && hgt > 6 && hgt < 26 && this.streetAt(o[0], o[1]); let street = null, most = 0; // the wall that looks out on the road
    if (sort > HOUSE && sort < SILO && sort !== CHURCH && sort !== CABIN) for (const w of planes.values()) { // the door of a barn or a garage: towards a road, on a side where the ground leaves room for it
      const U = w.i.map((i) => P[i * 3 + 2] * w.nx - P[i * 3] * w.nz), u0 = Math.min(...U), W = Math.max(...U) - u0, i0 = w.i[0], mx = P[i0 * 3] - (U[0] - u0 - W / 2) * -w.nz, mz = P[i0 * 3 + 2] - (U[0] - u0 - W / 2) * w.nx; if (W < 1.9) continue;
      const tall = Math.max(...w.i.map((i) => P[i * 3 + 1])) - T.height(mx + w.nx, mz + w.nz); if (tall < 1.9 || this.standing(mx + w.nx * 1.5, mz + w.nz * 1.5, 0, b)) continue;
      let near = 0; for (let d = 1; d < 16; d++) if (this.roads(mx + w.nx * d, mz + w.nz * d) > 90) near = Math.max(near, 17 - d); const level = Math.abs(T.height(mx + w.nx * 4, mz + w.nz * 4) - T.height(mx, mz)), score = near * 0.5 + Math.min(W, 9) * 0.35 + Math.min(tall, 3) - level * 1.5 + 6; if (score > most) { most = score; street = w; }
    }
    if (road) for (const w of planes.values()) {
      const U = w.i.map((i) => P[i * 3 + 2] * w.nx - P[i * 3] * w.nz), u0 = Math.min(...U), W = Math.max(...U) - u0, i0 = w.i[0], mx = P[i0 * 3] - (U[0] - u0 - W / 2) * -w.nz, mz = P[i0 * 3 + 2] - (U[0] - u0 - W / 2) * w.nx; if (W < 6.5) continue;
      let near = 0; for (let d = 2; d < 13; d++) if (road(mx + w.nx * d, mz + w.nz * d) > 90) near = Math.max(near, 14 - d); const shut = () => this.standing(mx + w.nx * 2, mz + w.nz * 2, 0.5, b) || this.standing(mx + w.nx * 4.5, mz + w.nz * 4.5, 0.5, b); // another house stands in front
      if (near * Math.min(W, 16) > most && Math.abs(T.height(mx, mz) - datum) < 0.7 && !shut()) { most = near * Math.min(W, 16); street = w; }
    }
    const band = sort >= OPEN && !roofs.length && [], sides = []; // band: a shelter known only by its edge
    for (const w of planes.values()) {
      const tx = -w.nz, tz = w.nx, U = w.i.map((i) => P[i * 3] * tx + P[i * 3 + 2] * tz), Y = w.i.map((i) => P[i * 3 + 1] - datum), u0 = Math.min(...U), W = Math.round((Math.max(...U) - u0) * 20) / 20; if (W < 0.1) continue;
      let l = -1e9, r = -1e9, pk = -1e9, up = W / 2; U.forEach((u, i) => { u -= u0; if (u < 0.15) l = Math.max(l, Y[i]); if (u > W - 0.15) r = Math.max(r, Y[i]); if (Y[i] > pk) { pk = Y[i]; up = u; } });
      if (pk < Math.max(l, r) + 0.15) { up = W / 2; pk = (l + r) / 2; }
      l = Math.round(l * 10) / 10; up = Math.min(W - 0.05, Math.max(0.05, up));
      const i0 = w.i[0], x = P[i0 * 3] - (U[0] - u0) * tx, z = P[i0 * 3 + 2] - (U[0] - u0) * tz, gl = T.height(x, z) - datum, gr = T.height(x + tx * W, z + tz * W) - datum;
      if (band) { band.push([x, datum + l, z, x + tx * W, datum + r, z + tz * W]); continue; }
      const front = w === street && (sort !== HOUSE || Math.min(gl, gr) > -0.5 && Math.max(gl, gr) < 0.5 && Math.min(l, r) > 2.7); sides.push({ w, U: U.map((u) => u - u0), Y, b, x, z, tx, tz, nx: w.nx, nz: w.nz, W, l, r, pk, up, gl, gr, hgt, sort, seed, datum, front, door: -1 });
    }
    if (sort === HOUSE || sort === CABIN) this._door(sides, b, sort);
    for (const s of sides) {
      const seen = new Map(), flat = [s.nx * 127, 0, s.nz * 127, 0], round = (p) => { const x = p[0] - o[0], z = p[2] - o[1], l = Math.hypot(x, z) || 1; return [x / l * 127, 0, z / l * 127, 0]; }, top = [s.l, s.pk, s.r, s.up], gnd = [s.gl, s.gr, hgt, s.door];
      s.w.i.forEach((i, j) => { const k = Math.round(s.U[j] * 50) * 65536 + Math.round(s.Y[j] * 50); if (!seen.has(k)) seen.set(k, cell.wall.vert(v3(i), sort === SILO ? round(v3(i)) : flat, [s.U[j], s.Y[j], sort + (s.front ? FRONT : 0) + look, s.W], top, gnd)); cell.wall.idx.push(seen.get(k)); });
      delete s.w; delete s.U; delete s.Y; if (s.W > (sort === HOUSE ? 3 : 1.8)) this.walls.push(s); if (s.front && sort === HOUSE) this.shops.push(s);
    }
    if (band) { const top = canopyRoof(band); roofs.push(...top); for (const { v } of top) this.covers.push(v); }
    this._roof(o, roofs, sort, seed, hgt, cell.roof, cell, b);
    if (sort >= OPEN) this.shelters.push({ b, roofs, crown, low });
  }

  /** One front door, in a wall with level ground and room before it, best towards a road. It takes the place of a window, so its bay is counted as in the shader. */
  _door(sides, b, sort) {
    let best = null, most = 0;
    for (const s of sides) {
      const { x, z, tx, tz, nx, nz, W, gl, gr } = s, room = W - (sort === CABIN ? 0.4 : 1), n = Math.max(1, Math.floor(room / (sort === CABIN ? 2.2 : s.hgt > 13 ? 2.5 : 2.7) + 0.002)); if (W < 3.4) continue;
      for (let c = 0; c < n; c++) {
        const u = (W - room) / 2 + (c + 0.5) * room / n, g = gl + (gr - gl) * u / W, px = x + tx * u, pz = z + tz * u, y = s.datum + g; if (sort === HOUSE && Math.abs(g) > 0.55 || Math.min(s.l, s.r) < g + 2.4) continue;
        if (this.standing(px + nx * 1.4, pz + nz * 1.4, 0.4, b) || Math.abs(this.terrain.height(px + nx * 2, pz + nz * 2) - y) > 0.9) continue;
        let near = 0; for (let d = 2; d < 14; d += 2) if (this.roads(px + nx * d, pz + nz * d) > 90) near = Math.max(near, 16 - d);
        const score = 5 + near * 0.4 + (s.front ? 40 : 0) + nz * 0.8 - Math.abs(c - (n - 1) / 2) / n * 2 - Math.abs(g) * 2; if (score > most) { most = score; best = s; s.at = u; }
      }
    }
    if (best) best.door = best.at;
  }

  /** Open roofs stand on posts, with a brace to each, wherever there is no house wall to carry them. */
  _posts({ b, roofs, crown, low }) {
    const o = this.obbs[b], T = this.terrain, k = this.detailAt(o[0], o[1]).kit, steel = fract(b * 0.61803398875 * 7.7) < 0.35; if (crown < low + 1.7) return;
    const na = Math.max(1, Math.round(o[4] / 2.4)), nb = Math.max(1, Math.round(o[5] / 2.8)), inset = Math.min(0.4, o[4] * 0.2, o[5] * 0.2);
    for (let i = 0; i <= na; i++) for (let j = 0; j <= nb; j++) {
      if (i > 0 && i < na && j > 0 && j < nb) continue; const a = (i / na * 2 - 1) * (o[4] - inset), c = (j / nb * 2 - 1) * (o[5] - inset), x = o[0] + o[2] * a - o[3] * c, z = o[1] + o[3] * a + o[2] * c, y = T.height(x, z); let top = -1e9;
      for (const { v: [p, q, r] } of roofs) { const wa = (q[0] - x) * (r[2] - z) - (r[0] - x) * (q[2] - z), wb = (r[0] - x) * (p[2] - z) - (p[0] - x) * (r[2] - z), wc = (p[0] - x) * (q[2] - z) - (q[0] - x) * (p[2] - z), sum = wa + wb + wc; if (Math.abs(sum) > 1e-6 && wa * sum >= 0 && wb * sum >= 0 && wc * sum >= 0) top = Math.max(top, (p[1] * wa + q[1] * wb + r[1] * wc) / sum); }
      if (top < y + 1.4 || this.occupied(x, z, 0.1, b)) continue; const h = top - y, si = i === na ? -1 : 1;
      k.at(x, y, z, Math.atan2(o[2], o[3]) - Math.PI / 2); if (steel) k.mat(STEEL, 0x4a4f52, { rough: 0.6, snow: false }).box(0, h / 2 - 0.2, 0, 0.12, h + 0.4, 0.12); else k.mat(STONE, 0x8d8a84, { rough: 0.9 }).box(0, 0, 0, 0.32, 0.3, 0.32).mat(TIMBER, 0x5a4030, { rough: 0.9, snow: false }).box(0, h / 2, 0, 0.18, h, 0.18).beam([0, h - 0.75, 0], [si * 0.7, h - 0.06, 0], 0.11);
    }
  }

  /** The surveyed box can sit askew on square or L-shaped plans: turn it to the walls when that makes it tighter. */
  _squareUp(o, angle, from, to, P) {
    const ax = Math.cos(angle), az = Math.sin(angle); let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
    for (let i = from; i < to; i++) { const dx = P[i * 3] - o[0], dz = P[i * 3 + 2] - o[1], a = dx * ax + dz * az, b = -dx * az + dz * ax; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
    const ha = (a1 - a0) / 2, hb = (b1 - b0) / 2; if (ha * hb >= o[4] * o[5] * 1.02) return;
    const ca = (a0 + a1) / 2, cb = (b0 + b1) / 2; o[0] += ax * ca - az * cb; o[1] += az * ca + ax * cb; o[2] = ax; o[3] = az; o[4] = ha; o[5] = hb;
  }

  /**
   * Roof planes raised to the top of the roof build-up, then eaves, fascia, soffit and the rounded lip of the snow all the way round.
   * The survey models many eaves itself, as a second sheet under the first: those sheets become the soffit. An edge that runs into another part of the roof is a seam, not an eave.
   */
  _roof(o, roofs, sort, seed, hgt, out, cell, house) {
    const T = this.terrain, ids = new Map(), key = (p) => { const k = (Math.round((p[0] - o[0]) * 20) + 8192) * 268435456 + (Math.round((p[1] - o[6]) * 20) + 2048) * 16384 + Math.round((p[2] - o[1]) * 20) + 8192; let i = ids.get(k); if (i === undefined) ids.set(k, (i = ids.size)); return i; }, edges = new Map(), sd = Math.round(seed * 255), trim = cell.trim;
    const weight = (n) => Math.round(255 * roofSnow(n[1], seed)), small = o[4] * o[5] < 5 ? 0.45 : 1; let area = 0, best = null, eaves = 0;
    for (const t of roofs) { const [p, q, r] = t.v; t.a = Math.abs((q[0] - p[0]) * (r[2] - p[2]) - (r[0] - p[0]) * (q[2] - p[2])) / 2; t.x0 = Math.min(p[0], q[0], r[0]); t.x1 = Math.max(p[0], q[0], r[0]); t.z0 = Math.min(p[2], q[2], r[2]); t.z1 = Math.max(p[2], q[2], r[2]); }
    const over = (t, x, z) => { // height of triangle t above (x, z), or -Infinity beside it
      if (x < t.x0 || x > t.x1 || z < t.z0 || z > t.z1 || t.a < 1e-4) return -Infinity;
      const [p, q, r] = t.v, ax = p[0] - x, az = p[2] - z, bx = q[0] - x, bz = q[2] - z, cx = r[0] - x, cz = r[2] - z, wa = bx * cz - cx * bz, wb = cx * az - ax * cz, wc = ax * bz - bx * az, sum = wa + wb + wc;
      return wa * sum < 0 || wb * sum < 0 || wc * sum < 0 ? -Infinity : (p[1] * wa + q[1] * wb + r[1] * wc) / sum;
    };
    const beside = (t, pad) => roofs.filter((s) => s !== t && s.x0 <= t.x1 + pad && s.x1 >= t.x0 - pad && s.z0 <= t.z1 + pad && s.z1 >= t.z0 - pad);
    const covered = (t) => { // every part of t lies just under, or in, what is left of the other triangles
      const [p, q, r] = t.v, near = beside(t, 0); if (!near.length) return false; for (let i = 0; i < 5; i++) for (let j = 0; j < 5 - i; j++) {
        const u = 0.02 + i * 0.235, v = 0.02 + j * 0.235, w = 1 - u - v, x = p[0] * u + q[0] * v + r[0] * w, y = p[1] * u + q[1] * v + r[1] * w, z = p[2] * u + q[2] * v + r[2] * w;
        if (!near.some((s) => { if (s.under) return false; const d = over(s, x, z) - y; return d > -0.04 && d < 1.2; })) return false;
      }
      return true;
    };
    for (const t of [...roofs].sort((a, b) => a.a - b.a)) { t.under = covered(t); if (t.under) eaves += t.a; }
    this.roofTris.length < (this.nRoof + roofs.length) * 9 && this._moreRoof(roofs.length);
    for (const t of roofs) {
      const n8 = t.n.map((c) => c * (t.under ? -127 : 127)), info = [t.under ? 0 : weight(t.n), t.under ? SOFFIT : TILES, sort, sd]; n8.push(0); let at = 0;
      for (const p of t.v) { out.idx.push(out.vert([p[0], p[1] + (t.under ? 0 : ROOF), p[2]], n8, info)); this.roofTris.set(p, this.nRoof * 9 + at); at += 3; }
      this.nRoof++; if (t.under) continue; area += t.a; if (!best || t.a > best.a) best = { a: t.a, t };
      const id = t.v.map(key); if (id[0] === id[1] || id[1] === id[2] || id[2] === id[0]) continue; // a sliver would cancel the edge it lies on
      for (let k = 0; k < 3; k++) { const A = t.v[k], B = t.v[(k + 1) % 3], ka = id[k], kb = id[(k + 1) % 3]; if (edges.has(kb * 65536 + ka)) edges.delete(kb * 65536 + ka); else edges.set(ka * 65536 + kb, { A, B, ka, kb, C: t.v[(k + 2) % 3], n: t.n }); }
    }
    const tops = roofs.filter((t) => !t.under), starts = new Map(), ends = new Map(), rim = [], join = (m, k, e) => { const l = m.get(k); if (l) l.push(e); else m.set(k, [e]); };
    for (const e of edges.values()) {
      const { A, B, C, n } = e, dx = B[0] - A[0], dz = B[2] - A[2], l = Math.hypot(dx, dz); if (l < 0.1 || n[1] < 0.3) continue;
      if (T.height((A[0] + B[0]) / 2, (A[2] + B[2]) / 2) > (A[1] + B[1]) / 2 + ROOF) continue; // dug into the slope
      let nx = dz / l, nz = -dx / l; if (nx * (C[0] - A[0]) + nz * (C[2] - A[2]) > 0) { nx = -nx; nz = -nz; e.flip = true; }
      let seam = 0; for (const f of [0.15, 0.5, 0.85]) { const x = A[0] + dx * f + nx * 0.12, z = A[2] + dz * f + nz * 0.12, y = A[1] + (B[1] - A[1]) * f; if (tops.some((t) => over(t, x, z) > y - 0.4)) seam++; }
      if (seam > 1) continue;
      e.nx = nx; e.nz = nz; join(starts, e.ka, e); join(ends, e.kb, e); rim.push(e);
    }
    // of several edges meeting in one corner, the neighbour is the one that turns least
    const next = (list, e) => { let f = null, turn = -0.98; for (const c of list || []) { const d = c.nx * e.nx + c.nz * e.nz; if (c !== e && d > turn) { turn = d; f = c; } } return f; };
    const reach = (n) => (sort === CABIN || sort === SILO ? 0.08 : n[1] > 0.982 || sort === SHED ? 0.18 : eaves > area * 0.08 ? 0.16 : 0.55) * small;
    const push = (e, p, f) => { // corner of the eaves: mitre with the neighbouring edge and follow the roof plane down
      let mx = e.nx, mz = e.nz; if (f) { const c = e.nx * f.nx + e.nz * f.nz; if (c > -0.6) { mx = (e.nx + f.nx) / (1 + c); mz = (e.nz + f.nz) / (1 + c); const l = Math.hypot(mx, mz); if (l > 1.6) { mx *= 1.6 / l; mz *= 1.6 / l; } } }
      const d = reach(e.n), x = mx * d, z = mz * d; return [p[0] + x, p[1] - Math.min(1.1, Math.max(-0.4, (e.n[0] * x + e.n[2] * z) / e.n[1])), p[2] + z];
    };
    for (const e of rim) {
      const fa = next(ends.get(e.ka), e), fb = next(starts.get(e.kb), e); let { A, B } = e, a = push(e, A, fa), c = push(e, B, fb), openA = !fa, openC = !fb; if (e.flip) { [A, B] = [B, A]; [a, c] = [c, a]; [openA, openC] = [openC, openA]; }
      const w = weight(e.n), up = (p, y) => [p[0], p[1] + y, p[2]], q = (n, part, ...v) => {
        const [i, j, k] = v.map((c) => c[0]), ux = j[0] - i[0], uy = j[1] - i[1] + (v[1][1] - v[0][1]) * 1e-3 + 1e-6, uz = j[2] - i[2], wx = k[0] - i[0], wy = k[1] - i[1] + (v[2][1] - v[0][1]) * 1e-3, wz = k[2] - i[2];
        if ((uy * wz - uz * wy) * n[0] + (uz * wx - ux * wz) * n[1] + (ux * wy - uy * wx) * n[2] < 0) v.reverse();
        trim.quad(...v.map(([p, lift, own]) => trim.vert(p, own || n, [lift, part, sort, sd])));
      };
      const nr = [e.n[0] * 127, e.n[1] * 127, e.n[2] * 127, 0], no = [e.nx * 127, 0, e.nz * 127, 0], lip = [e.nx * 84, 95, e.nz * 84, 0], k = Math.min(1, 0.22 / reach(e.n)), back = (p, r) => [r[0] + (p[0] - r[0]) * k, r[1] + (p[1] - r[1]) * k + ROOF, r[2] + (p[2] - r[2]) * k], ai = back(A, a), ci = back(B, c), h = w * 0.62;
      if (k < 1) q(nr, TILES, [up(B, ROOF), w], [up(A, ROOF), w], [ai, w], [ci, w]);
      q(nr, w > 40 ? SNOW_EDGE : TILES, [ci, w], [ai, w], [up(a, ROOF), h, w > 40 ? lip : nr], [up(c, ROOF), h, w > 40 ? lip : nr]);
      q(no, FASCIA, [a, 0], [up(a, ROOF), 0], [up(c, ROOF), 0], [c, 0]);
      if (h > 0) q(no, SNOW_EDGE, [up(a, ROOF), 0], [up(a, ROOF), h, lip], [up(c, ROOF), h, lip], [up(c, ROOF), 0]);
      q(nr.map((x) => -x), SOFFIT, [A, 0], [B, 0], [c, 0], [a, 0]);
      const long = Math.hypot(c[0] - a[0], c[2] - a[2]), fall = Math.hypot(e.n[0], e.n[2]);
      if ((sort === HOUSE || sort === HALL) && fall > 0.12 && long > 1.6 && Math.abs(c[1] - a[1]) < long * 0.06 && (e.nx * e.n[0] + e.nz * e.n[2]) / fall > 0.9) { // rain runs into a half-round gutter along every eave
        const at = (p, d, y) => [p[0] + e.nx * d, p[1] + y, p[2] + e.nz * d], out_ = [e.nx * 116, -50, e.nz * 116, 0], under = [e.nx * 40, -120, e.nz * 40, 0];
        q(out_, GUTTER, [at(a, 0.15, 0.17), 0], [at(a, 0.12, 0.05), 0], [at(c, 0.12, 0.05), 0], [at(c, 0.15, 0.17), 0]); q(under, GUTTER, [at(a, 0.12, 0.05), 0], [at(a, 0.01, 0.02), 0], [at(c, 0.01, 0.02), 0], [at(c, 0.12, 0.05), 0]);
        q([0, 127, 0, 0], GUTTER, [at(a, 0.15, 0.165), 0], [at(a, 0, 0.12), 0], [at(c, 0, 0.12), 0], [at(c, 0.15, 0.165), 0]);
      }
      for (const [open, P, p, i, s] of [[openA, A, a, ai, -1], [openC, B, c, ci, 1]]) if (open) { // nothing carries on round this corner: close the end
        const l = Math.hypot(B[0] - A[0], B[2] - A[2]) || 1, side = [(B[0] - A[0]) / l * 127 * s, 0, (B[2] - A[2]) / l * 127 * s, 0];
        q(side, FASCIA, [P, 0], [up(P, ROOF), 0], [up(p, ROOF), 0], [p, 0]); if (h > 0) { q(side, SNOW_EDGE, [i, 0], [i, w], [up(p, ROOF), h], [up(p, ROOF), 0]); if (k < 1) q(side, SNOW_EDGE, [up(P, ROOF), 0], [up(P, ROOF), w], [i, w], [i, 0]); }
      }
    }
    if (hgt > 5 && area > 45 && sort === HOUSE && best.t.n[1] < 0.98 && best.t.n[1] > 0.6) {
      const s = [...best.t.v].sort((p, q) => q[1] - p[1]), x = s[0][0] * 0.5 + s[1][0] * 0.2 + s[2][0] * 0.3, y = s[0][1] * 0.5 + s[1][1] * 0.2 + s[2][1] * 0.3, z = s[0][2] * 0.5 + s[1][2] * 0.2 + s[2][2] * 0.3, k = cell.kit, r = fract(seed * 31.7), w = hgt > 13 ? 1.5 : 1;
      k.at(x, y, z, Math.atan2(best.t.n[0], best.t.n[2])).mat(STONE, r < 0.35 ? 0xb9b2a4 : r < 0.7 ? 0x77716a : 0x8a5a45, { rough: 0.9 }); k.box(0, 0.45, 0, 0.62 * w, 1.9, 0.86).mat(STEEL, 0x3c3f41, { rough: 0.6, snow: false }).box(0, ROOF + 0.06, 0.02, 0.8 * w, 0.3, 1.06); // lead round its foot
      if (r > 0.82) k.mat(STEEL, 0x6d7276, { rough: 0.45 }).tube([0, 1.35, 0], [0, 1.95, 0], 0.14, 0.14, 8).tube([0, 2.02, 0], [0, 2.16, 0], 0.27, 0.03, 8); // a steel flue with a hat
      else { // a slab on four stones; from afar it lies on a dark block
        k.mat(STONE, 0x6d675f, { rough: 0.9 }).box(0, 1.7, 0, 0.84 * w, 0.09, 1.08).mat(STONE, 0x2a2725, { rough: 1, snow: false }).box(0, 1.52, 0, 0.44 * w, 0.28, 0.6); const q = cell.small; q.at(x, y, z, Math.atan2(best.t.n[0], best.t.n[2])).mat(STONE, 0x6d675f, { rough: 0.9, snow: false }); for (const i of [-1, 1]) for (const j of [-1, 1]) q.box(i * (0.31 * w - 0.07), 1.53, j * 0.36, 0.13, 0.26, 0.13);
      }
      this.flues.push([x, y + 1.9, z, house]);
    }
  }

  *_buildMeshes() {
    const wall = patchLit(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide }), {
      key: 'wall', vertexPars: 'attribute vec4 aInfo; attribute vec4 aTop; attribute vec4 aGnd; varying vec4 vInfo; varying vec4 vTop; varying vec4 vGnd;', vertex: 'vInfo = aInfo; vTop = aTop; vGnd = aGnd;',
      fragmentPars: `#define STOREY ${STOREY}\nvarying vec4 vInfo; varying vec4 vTop; varying vec4 vGnd; float bRough; float bMetal; vec3 bEmit; vec2 bTilt;\nfloat wallTop( float u, float W ) { return u < vTop.w ? mix( vTop.x, vTop.y, clamp( u / vTop.w, 0.0, 1.0 ) ) : mix( vTop.y, vTop.z, clamp( ( u - vTop.w ) / max( W - vTop.w, 0.05 ), 0.0, 1.0 ) ); }\n${COMMON}${WALL_PARS}`, uniforms: { uArt0: artTextures.uArt0 },
      fragmentColor: WALL_FRAG, fragmentRough: 'roughnessFactor = bRough;', fragmentEmissive: 'totalEmissiveRadiance += bEmit;',
      fragmentNormal: 'metalnessFactor = bMetal; normal = normalize( normal + mat3( viewMatrix ) * vec3( -vWNrm.z * bTilt.x, bTilt.y, vWNrm.x * bTilt.x ) );',
    });
    const roof = patchLit(new THREE.MeshStandardMaterial({ roughness: 0.85, metalness: 0, side: THREE.DoubleSide }), {
      key: 'roof', vertexPars: 'attribute vec4 aRoof; varying vec4 vRoof; varying float vDeep; uniform float uSnowLine;',
      vertex: `vRoof = aRoof; vDeep = ( aRoof.y > 1.5 && aRoof.y < 2.5 ? 0.0 : aRoof.x / 255.0 ) * ${SLAB} * smoothstep( uSnowLine - 190.0, uSnowLine + 60.0, position.y ) * ( 0.84 + 0.16 * sin( position.x * 0.61 + position.z * 0.37 ) * sin( position.z * 0.53 - position.x * 0.29 ) ); transformed.y += vDeep;`,
      fragmentPars: `varying vec4 vRoof; varying float vDeep; float bRough; vec2 bDrift;\n${COMMON}`, fragmentColor: ROOF_FRAG, fragmentRough: 'roughnessFactor = bRough;',
      fragmentNormal: 'normal = normalize( normal - mat3( viewMatrix ) * vec3( bDrift.x, 0.0, bDrift.y ) );',
    });
    const kit = kitMaterial({ more: true }), parts = { wall: [], roof: [], kit: [] };
    for (const c of this.cells.values()) for (const [name, into, range] of [['wall', 'wall', Infinity], ['roof', 'roof', Infinity], ['trim', 'roof', DETAIL_RANGE], ['kit', 'kit', DETAIL_RANGE], ['small', 'kit', SMALL_RANGE], ['fine', 'kit', FINE_RANGE]]) { const m = c[name]; if (into === 'kit' ? !m.empty : m.n) parts[into].push({ geo: m.build(), range }); c[name] = null; }
    for (const [name, material] of [['wall', wall], ['roof', roof], ['kit', kit]]) { yield; this.group.add(batch(this.terrain, parts[name], material, { order: ORDER.houses, cast: true })); }
  }

  // ---------------------------------------------------------------- collision: oriented boxes in a coarse grid

  _indexCollision() {
    this.cell = 32; this.gn = Math.ceil(this.terrain.size / this.cell); this.grid = new Map();
    this.obbs.forEach((o, i) => {
      const r = Math.hypot(o[4], o[5]);
      for (let gz = Math.floor((o[1] - r) / this.cell); gz <= Math.floor((o[1] + r) / this.cell); gz++)
        for (let gx = Math.floor((o[0] - r) / this.cell); gx <= Math.floor((o[0] + r) / this.cell); gx++) {
          const k = gz * this.gn + gx; let l = this.grid.get(k); if (!l) this.grid.set(k, (l = [])); l.push(i);
        }
    });
  }

  /** Height of building i's real roof surface at (x, z), or -Infinity where it has no roof. */
  roofHeight(i, x, z) {
    const t = this.roofTris; let top = -Infinity;
    for (let k = this.roofStart[i] * 9, e = this.roofStart[i + 1] * 9; k < e; k += 9) {
      const ax = t[k] - x, az = t[k + 2] - z, bx = t[k + 3] - x, bz = t[k + 5] - z, cx = t[k + 6] - x, cz = t[k + 8] - z, wa = bx * cz - cx * bz, wb = cx * az - ax * cz, wc = ax * bz - bx * az, s = wa + wb + wc;
      if (Math.abs(s) < 1e-6 || (wa * s < 0 || wb * s < 0 || wc * s < 0)) continue;
      top = Math.max(top, (t[k + 1] * wa + t[k + 4] * wb + t[k + 7] * wc) / s + ROOF);
    }
    return top;
  }

  /** True on station and railway ground, or if a building stands within `pad` of (x, z), leaving out building `skip`. */
  occupied(x, z, pad, skip = -1) {
    return this.reserved(x, z) || built(x, z) || this.standing(x, z, pad, skip);
  }
  /** True if a building stands within `pad` of (x, z), leaving out building `skip`. */
  standing(x, z, pad, skip = -1) {
    for (const i of this.grid.get(Math.floor(z / this.cell) * this.gn + Math.floor(x / this.cell)) || []) {
      const o = this.obbs[i], dx = x - o[0], dz = z - o[1]; if (i !== skip && Math.abs(dx * o[2] + dz * o[3]) < o[4] + pad && Math.abs(-dx * o[3] + dz * o[2]) < o[5] + pad) return true;
    }
    return false;
  }

  /**
   * Resolve a point (radius r) against buildings. Returns the roof height if the point is over a roof it can stand on,
   * otherwise pushes `pos` out of walls and returns -Infinity.
   */
  collide(pos, r = 0.4) {
    const l = this.grid.get(Math.floor(pos.z / this.cell) * this.gn + Math.floor(pos.x / this.cell));
    let roof = -Infinity; if (!l) return roof;
    for (const i of l) {
      const o = this.obbs[i]; if (o[8]) continue;
      const dx = pos.x - o[0], dz = pos.z - o[1], a = dx * o[2] + dz * o[3], b = -dx * o[3] + dz * o[2];
      const pa = o[4] + r - Math.abs(a), pb = o[5] + r - Math.abs(b);
      if (pa <= 0 || pb <= 0) continue;
      const h = this.roofHeight(i, pos.x, pos.z), top = h > -Infinity ? h : o[7];
      if (pos.y >= top - 0.8) { roof = Math.max(roof, top); continue; }
      if (pa < pb) { const s = Math.sign(a) * pa; pos.x += o[2] * s; pos.z += o[3] * s; } else { const s = Math.sign(b) * pb; pos.x += -o[3] * s; pos.z += o[2] * s; }
      this.hit = true;
    }
    return roof;
  }
}
