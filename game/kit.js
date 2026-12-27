// A small modelling kit: builds low-poly structures (steel, timber, concrete, glass) into one geometry with one shared material.
import * as THREE from 'three';
import { patchLit } from './lighting.js';

export const PAINT = 0, STEEL = 1, TIMBER = 2, STONE = 3, GLASS = 4, LAMP = 5, ROCK = 6, SLATS = 7, LOGS = 8, PAVING = 9;
export const CUT = 10, FABRIC = 11, FLOWERS = 12, MESH = 13; // only in materials made with `more`: the village numbers its own surfaces from 9

const BOX = [[1, 0, 0, 0, 1, 0, 0, 0, -1], [-1, 0, 0, 0, 1, 0, 0, 0, 1], [0, 1, 0, 0, 0, 1, -1, 0, 0], [0, -1, 0, 0, 0, 1, 1, 0, 0], [0, 0, 1, 0, 1, 0, 1, 0, 0], [0, 0, -1, 0, 1, 0, -1, 0, 0]];
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _c = new THREE.Color();

export class Kit {
  constructor() { this.count = 0; this._grow(512); this.i = []; this.at(0, 0, 0, 0); this.mat(PAINT, 0xffffff); }
  _grow(cap) { const f = (T, s, old) => { const a = new T(cap * s); if (old) a.set(old); return a; }; this.p = f(Float32Array, 3, this.p); this.n = f(Int8Array, 4, this.n); this.c = f(Uint8Array, 4, this.c); this.cap = cap; }

  /** Local frame for everything that follows: origin plus a turn about the vertical (local +z points along yaw). */
  at(x, y, z, yaw = 0) { this.o = [x, y, z, Math.cos(yaw), Math.sin(yaw)]; return this; }
  /** Surface for everything that follows. snow: settles on upward faces; paint: takes the instance tint. */
  mat(kind, hex, { rough = 0.7, snow = true, paint = false } = {}) {
    _c.set(hex); // colours are stored as square roots so that dark timber keeps its steps in 8 bits
    this.m = [Math.sqrt(_c.r) * 255, Math.sqrt(_c.g) * 255, Math.sqrt(_c.b) * 255, kind * 16 + (paint ? 8 : 0) + (snow ? 4 : 0) + Math.round(rough * 3)]; return this;
  }
  _vert(x, y, z, nx, ny, nz) {
    if (this.count === this.cap) this._grow(this.cap * 2);
    const o = this.o, c = o[3], s = o[4], m = this.m, k = this.count++, i = k * 3, j = k * 4, P = this.p, N = this.n, C = this.c;
    P[i] = o[0] + x * c + z * s; P[i + 1] = o[1] + y; P[i + 2] = o[2] - x * s + z * c; N[j] = (nx * c + nz * s) * 127; N[j + 1] = ny * 127; N[j + 2] = (-nx * s + nz * c) * 127; C[j] = m[0]; C[j + 1] = m[1]; C[j + 2] = m[2]; C[j + 3] = m[3];
    return k;
  }
  /** Four corners, anticlockwise seen from the front. */
  quad(a, b, c, d) {
    _u.set(c[0] - a[0], c[1] - a[1], c[2] - a[2]); _v.set(d[0] - b[0], d[1] - b[1], d[2] - b[2]); _w.crossVectors(_u, _v); if (_w.lengthSq() < 1e-10) return this; _w.normalize();
    const i = this._vert(...a, _w.x, _w.y, _w.z); for (const q of [b, c, d]) this._vert(...q, _w.x, _w.y, _w.z);
    this.i.push(i, i + 1, i + 2, i, i + 2, i + 3); return this;
  }
  /** Axis-aligned box in the local frame, given by its centre and full size. */
  box(x, y, z, w, h, d) {
    for (const f of BOX) {
      const i = this.count;
      for (let c = 0; c < 4; c++) { const s = c === 1 || c === 2 ? 1 : -1, t = c > 1 ? 1 : -1; this._vert(x + (f[0] + f[6] * s + f[3] * t) * w / 2, y + (f[1] + f[7] * s + f[4] * t) * h / 2, z + (f[2] + f[8] * s + f[5] * t) * d / 2, f[0], f[1], f[2]); }
      this.i.push(i, i + 1, i + 2, i, i + 2, i + 3);
    }
    return this;
  }
  /** Square bar from a to b. */
  beam(a, b, w, h = w) {
    _a.set(...a); _b.set(...b); _w.subVectors(_b, _a); if (_w.lengthSq() < 1e-8) return this; _w.normalize();
    _u.set(0, 1, 0); if (Math.abs(_w.y) > 0.98) _u.set(0, 0, 1); _v.crossVectors(_u, _w).normalize(); _u.crossVectors(_w, _v);
    const q = (o, s, t) => [o.x + _v.x * s * w / 2 + _u.x * t * h / 2, o.y + _v.y * s * w / 2 + _u.y * t * h / 2, o.z + _v.z * s * w / 2 + _u.z * t * h / 2];
    const A = [q(_a, -1, -1), q(_a, 1, -1), q(_a, 1, 1), q(_a, -1, 1)], B = [q(_b, -1, -1), q(_b, 1, -1), q(_b, 1, 1), q(_b, -1, 1)];
    for (let k = 0; k < 4; k++) { const l = (k + 1) % 4; this.quad(A[k], A[l], B[l], B[k]); }
    this.quad(A[3], A[2], A[1], A[0]); return this.quad(B[0], B[1], B[2], B[3]);
  }
  /** Upright boards with cut-out patterns, from [x0, z0] to [x1, z1] and h high, seen from both sides. style 0 to 3; the height within the board travels in the blue channel. */
  cut(hex, style, [x0, z0], [x1, z1], y, h) {
    this.mat(CUT, hex, { rough: style / 3, snow: false });
    for (const [a, b] of [[[x0, z0], [x1, z1]], [[x1, z1], [x0, z0]]]) { const v = this.count; this.quad([a[0], y, a[1]], [b[0], y, b[1]], [b[0], y + h, b[1]], [a[0], y + h, a[1]]); for (let i = 0; i < 4; i++) this.c[(v + i) * 4 + 2] = i < 2 ? 0 : 255; }
    return this;
  }
  /** Round bar from a to b with radii r0, r1 and n sides. */
  tube(a, b, r0, r1 = r0, n = 8, caps = true) {
    _a.set(...a); _b.set(...b); const w = new THREE.Vector3().subVectors(_b, _a).normalize(), v = new THREE.Vector3(0, 1, 0); if (Math.abs(w.y) > 0.98) v.set(0, 0, 1);
    const s = new THREE.Vector3().crossVectors(v, w).normalize(), t = new THREE.Vector3().crossVectors(w, s), base = this.count;
    for (let k = 0; k <= n; k++) {
      const an = k / n * Math.PI * 2, c = Math.cos(an), d = Math.sin(an), nx = s.x * c + t.x * d, ny = s.y * c + t.y * d, nz = s.z * c + t.z * d;
      this._vert(a[0] + nx * r0, a[1] + ny * r0, a[2] + nz * r0, nx, ny, nz); this._vert(b[0] + nx * r1, b[1] + ny * r1, b[2] + nz * r1, nx, ny, nz);
      if (k) { const o = base + (k - 1) * 2; this.i.push(o, o + 2, o + 1, o + 1, o + 2, o + 3); }
    }
    if (caps) for (const [e, r, sg] of [[a, r0, -1], [b, r1, 1]]) {
      const o = this.count; for (let k = 0; k < n; k++) { const an = k / n * Math.PI * 2, c = Math.cos(an) * r, d = Math.sin(an) * r; this._vert(e[0] + s.x * c + t.x * d, e[1] + s.y * c + t.y * d, e[2] + s.z * c + t.z * d, w.x * sg, w.y * sg, w.z * sg); }
      for (let k = 1; k < n - 1; k++) sg > 0 ? this.i.push(o, o + k, o + k + 1) : this.i.push(o, o + k + 1, o + k);
    }
    return this;
  }
  get empty() { return !this.i.length; }
  build() {
    const g = new THREE.BufferGeometry(), nv = this.count;
    g.setAttribute('position', new THREE.BufferAttribute(this.p.slice(0, nv * 3), 3)); g.setAttribute('normal', new THREE.BufferAttribute(this.n.slice(0, nv * 4), 4, true)); g.setAttribute('aKit', new THREE.BufferAttribute(this.c.slice(0, nv * 4), 4));
    g.setIndex(new THREE.BufferAttribute(nv > 65535 ? new Uint32Array(this.i) : new Uint16Array(this.i), 1)); g.computeBoundingSphere();
    return g;
  }
}

const KIT_FRAG = /* glsl */ `
{
  float k = floor( vKit.w + 0.5 ), kind = floor( k / 16.0 ), snowy = step( 3.5, mod( k, 8.0 ) );
  vec3 c = vKit.rgb * vKit.rgb; vec3 n = vWNrm; kRough = max( 0.12, mod( k, 4.0 ) / 3.0 ); kMetal = 0.0; kEmit = vec3( 0.0 );
  #ifdef KIT_TINT
    if ( mod( k, 16.0 ) >= 8.0 ) c *= vTint;
  #endif
  #ifdef KIT_LOCAL
    vec3 kp = vKPos, kn = vKNrm; // grain that travels with the vehicle
  #else
    vec3 kp = vWPos, kn = n;
  #endif
  float side = abs( kn.x ) > abs( kn.z ) ? kp.z : kp.x;
  vec2 q = abs( kn.y ) > 0.7 ? kp.xz : vec2( side, kp.y );
  if ( kind == 1.0 ) { kMetal = 0.65; }
  else if ( kind == 2.0 ) { c *= 0.62 + 0.76 * fbm( q * vec2( 1.4, 17.0 ) ); }
  else if ( kind == 3.0 ) { c *= 0.72 + 0.56 * fbm( q * 1.7 ); }
  else if ( kind == 4.0 ) { kMetal = 0.25; kRough = 0.07; kEmit = vec3( 1.0, 0.62, 0.30 ) * uNight * 0.55; }
  else if ( kind == 5.0 ) { kEmit = vec3( 1.0, 0.66, 0.32 ) * ( 0.02 + uNight * 9.0 ); }
  else if ( kind == 6.0 ) { float g = fbm( q * 2.6 ); c *= 0.5 + g; }
  else if ( kind == 7.0 ) { float b = side / 0.17, f = fract( b ), w = clamp( fwidth( b ) * 1.5, 0.02, 1.0 ); float gap = 1.0 - smoothstep( 0.08, 0.08 + w, min( f, 1.0 - f ) );
    c *= ( 0.8 + 0.4 * fract( floor( b ) * 0.618 ) ) * ( 0.7 + 0.6 * fbm( vec2( side * 14.0, vWPos.y * 1.5 ) ) ) * ( 1.0 - 0.8 * gap * ( 1.0 - 0.6 * w ) ); }
  else if ( kind == 8.0 ) { vec2 g = vec2( side, vWPos.y ) / 0.17; g.x += 0.5 * mod( floor( g.y ), 2.0 ); vec2 id = floor( g ), f = fract( g ) - 0.5; float h = fract( sin( dot( id, vec2( 12.99, 78.23 ) ) ) * 4375.85 );
    float w = clamp( fwidth( g.x ) * 1.5, 0.03, 1.0 ), e = 1.0 - smoothstep( 0.44 - w * 0.4, 0.48 + w * 0.3, length( f ) );
    c = mix( c * 0.1, c * ( 0.6 + 0.7 * h ) * ( 1.0 - 0.25 * smoothstep( 0.25, 0.4, length( f ) ) ), mix( e, 0.7, clamp( w - 0.3, 0.0, 1.0 ) ) ); }
  else if ( kind == 9.0 ) { vec2 g = vWPos.xz / vec2( 0.62, 0.42 ); g.x += 0.5 * mod( floor( g.y ), 2.0 ); vec2 id = floor( g ), f = min( fract( g ), 1.0 - fract( g ) ); float w = clamp( ( fwidth( g.x ) + fwidth( g.y ) ) * 0.8, 0.02, 1.0 ), gap = 1.0 - smoothstep( 0.02, 0.05 + w * 0.5, min( f.x * 1.4, f.y ) );
    c *= ( 0.80 + 0.36 * fract( sin( dot( id, vec2( 12.99, 78.23 ) ) ) * 4375.85 ) * ( 1.0 - 0.6 * w ) ) * ( 0.75 + 0.5 * fbm( vWPos.xz * 2.1 ) ) * ( 1.0 - 0.6 * gap * ( 1.0 - 0.7 * w ) ); }
  #ifdef KIT_MORE
  else if ( kind == 10.0 ) { float style = mod( k, 4.0 ), y = vKit.b * 0.9, b = side / 0.24, f = abs( fract( b ) - 0.5 ) * 0.24, w = max( fwidth( side ), 0.002 ), hole = f - 0.113; // boards with a slit between them, and a shape cut into or between
    if ( style < 0.5 ) { float s = abs( sin( y * 6.98 ) ); hole = max( hole, 0.05 * s * s * s - ( 0.12 - f ) + 0.008 ); }
    else if ( style < 1.5 ) { float p = y - 0.52; hole = max( hole, p > 0.0 ? 0.034 - length( vec2( f - 0.028, p ) ) : 0.043 - f * 0.72 + p * 0.62 ); }
    else if ( style < 2.5 ) hole = max( hole, 0.05 - f - abs( mod( y, 0.3 ) - 0.15 ) * 0.62 );
    else hole = max( hole, max( 0.036 - length( vec2( f, y - 0.66 ) ), min( 0.014 - f, 0.17 - abs( y - 0.34 ) ) ) );
    c = vec3( c.rg, c.r * 0.24 ) * ( 0.8 + 0.4 * fract( floor( b ) * 0.618 ) ) * ( 0.7 + 0.6 * fbm( vec2( side * 14.0, kp.y * 1.5 ) ) ); c *= 1.0 - 0.86 * mix( smoothstep( - w, w, hole ), 0.16, clamp( w * 9.0 - 0.3, 0.0, 1.0 ) ); kRough = 0.9; }
  else if ( kind == 11.0 ) { vec2 t = q / 0.0045; float w = 1.0 - smoothstep( 0.25, 0.7, max( fwidth( t.x ), fwidth( t.y ) ) ), d = step( 0.5, fract( ( floor( t.x ) + floor( t.y ) ) * 0.25 ) ); c *= ( 0.86 + 0.28 * vnoise( q * 5.0 ) ) * mix( 1.0, 0.86 + 0.28 * d, w ); vec2 e = abs( fract( q / 0.16 ) - 0.5 ); c = mix( c, c * 1.9 + 0.02, 0.55 * step( e.x + e.y, 0.09 ) * ( 1.0 - smoothstep( 0.02, 0.06, fwidth( q.x ) + fwidth( q.y ) ) ) ); kRough = 0.95; }
  else if ( kind == 12.0 ) { vec3 u = kp / 0.062; vec2 g = abs( kn.y ) > 0.6 ? u.xz : vec2( side / 0.062, u.y ); vec2 id = floor( g ), f = fract( g ) - 0.5; float h = fract( sin( dot( id, vec2( 12.99, 78.23 ) ) ) * 4375.85 ), w = clamp( max( fwidth( g.x ), fwidth( g.y ) ) - 0.3, 0.0, 1.0 ), leaf = 0.35 + 1.1 * vnoise( g * 1.7 );
    c = mix( vec3( 0.045, 0.105, 0.022 ) * leaf, c * ( 0.75 + 0.5 * fract( h * 7.0 ) ), mix( step( 0.5, h ) * ( 1.0 - smoothstep( 0.32, 0.46, length( f ) ) ), 0.32, w ) ); }
  else if ( kind == 13.0 ) { vec2 g = q / 0.05, w = max( fwidth( g ), vec2( 0.02 ) ), l = smoothstep( vec2( 0.34 ) - w, vec2( 0.34 ) + w, abs( fract( g ) - 0.5 ) ); c *= mix( 0.35, 1.0, clamp( mix( max( l.x, l.y ), 0.5, clamp( max( w.x, w.y ) - 0.3, 0.0, 1.0 ) ), 0.0, 1.0 ) ); kMetal = 0.4; }
  #endif
  float s = snowy * smoothstep( 0.45, 0.8, n.y ) * smoothstep( uSnowLine - 160.0, uSnowLine + 40.0, vWPos.y );
  c = mix( c, vec3( 0.88, 0.905, 0.94 ), s ); kRough = mix( kRough, 0.65, s ); kMetal *= 1.0 - s;
  diffuseColor.rgb = c;
}`;

/** The one material for kit geometry. `tint` enables a per-instance colour in the attribute aTint, `local` ties the grain to the object instead of the world, `more` adds the surfaces from CUT on. */
export function kitMaterial({ tint = false, local = false, more = false, key = '', bend = '', ...params } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0, ...params });
  if (tint) m.defines.KIT_TINT = ''; if (local) m.defines.KIT_LOCAL = ''; if (more) m.defines.KIT_MORE = '';
  return patchLit(m, {
    key: (tint ? 'kit-tint' : 'kit') + key,
    vertexPars: `${bend ? 'uniform vec3 uFocus; ' : ''}attribute vec4 aKit; varying vec4 vKit; ${tint ? ' attribute vec3 aTint; varying vec3 vTint;' : ''}${local ? ' varying vec3 vKPos; varying vec3 vKNrm;' : ''}`,
    vertex: `vKit = vec4( aKit.rgb / 255.0, aKit.w );${tint ? ' vTint = aTint;' : ''}${local ? ' vKPos = position; vKNrm = normal;' : ''}${bend}`,
    fragmentPars: `varying vec4 vKit; float kRough; float kMetal; vec3 kEmit;${tint ? ' varying vec3 vTint;' : ''}${local ? ' varying vec3 vKPos; varying vec3 vKNrm;' : ''}`,
    fragmentColor: KIT_FRAG, fragmentRough: 'roughnessFactor = kRough;', fragmentNormal: 'metalnessFactor = kMetal;', fragmentEmissive: 'totalEmissiveRadiance += kEmit;',
  });
}

/** Metres covered by one pixel at 1 m distance. Kept current by any object that draws screen-width lines or sprites. */
export const pixelSize = { value: 0.002 };
const _s = new THREE.Vector2();
export function trackPixelSize(renderer, scene, camera) { pixelSize.value = 2 / (camera.projectionMatrix.elements[5] * Math.max(1, renderer.getDrawingBufferSize(_s).y)); }
