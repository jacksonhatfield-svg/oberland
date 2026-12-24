// The kit, with a memory: every board, post and log also notes where it was cut from, so that the shader can draw the grain through the solid piece,
// round its edges off and show rings on its ends. Points are kept relative to the site, since three metres from a glass half a millimetre matters.
import * as THREE from 'three';
import { Kit } from '../kit.js';

const UNIT = 4000, SEEDS = 512, _a = new THREE.Vector3(), _b = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _q = new THREE.Vector3();
const size = (x) => Math.min(32000, Math.round(x * UNIT));

export class Joinery extends Kit {
  constructor() { super(); this.home = [0, 0, 0]; this.piece = 0; this.wet = 0; }
  _grow(cap) { super._grow(cap); const f = (old) => { const a = new Int16Array(cap * 4); if (old) a.set(old); return a; }; this.g = f(this.g); this.h = f(this.h); }
  at(x, y, z, yaw = 0) { const o = (this.home ||= [0, 0, 0]); return super.at(x - o[0], y - o[1], z - o[2], yaw); }
  /** Everything after this is measured from here. */
  settle(x, y, z) { this.home = [x, y, z]; return this; }
  _vert(...a) { const k = super._vert(...a); this.h[k * 4] = 0; return k; }
  /** Note the piece that the vertices since `from` belong to: its middle, three axes (the grain runs along the first) and half sizes, in the local frame. */
  _cut(from, m, [A, B, C], [a, b, c], round = 0) {
    const o = this.o, cs = o[3], sn = o[4], P = this.p, seed = (this.piece = (this.piece + 73) % SEEDS) + SEEDS * Math.round(this.wet * 7);
    for (let k = from; k < this.count; k++) {
      const X = P[k * 3] - o[0], Z = P[k * 3 + 2] - o[2]; _q.set(X * cs - Z * sn - m.x, P[k * 3 + 1] - o[1] - m.y, X * sn + Z * cs - m.z);
      const j = k * 4; this.g[j] = size(_q.dot(A)); this.g[j + 1] = size(_q.dot(B)); this.g[j + 2] = size(_q.dot(C)); this.g[j + 3] = seed; this.h[j] = size(a); this.h[j + 1] = size(b); this.h[j + 2] = size(c); this.h[j + 3] = round;
    }
    return this;
  }
  box(x, y, z, w, h, d) {
    const from = this.count; super.box(x, y, z, w, h, d); const s = [[w, 0], [h, 1], [d, 2]].sort((a, b) => b[0] - a[0]);
    return this._cut(from, _a.set(x, y, z), s.map(([, i]) => new THREE.Vector3(+(i === 0), +(i === 1), +(i === 2))), s.map(([l]) => l / 2));
  }
  beam(a, b, w, h = w) {
    const from = this.count; super.beam(a, b, w, h); if (this.count === from) return this; _a.set(...a); _b.set(...b); const W = _b.clone().sub(_a), L = W.length(); W.divideScalar(L); _u.set(0, 1, 0); if (Math.abs(W.y) > 0.98) _u.set(0, 0, 1);
    const V = new THREE.Vector3().crossVectors(_u, W).normalize(), U = new THREE.Vector3().crossVectors(W, V); return this._cut(from, _a.add(_b).multiplyScalar(0.5), [W, V, U], [L / 2, w / 2, h / 2]);
  }
  tube(a, b, r0, r1 = r0, n = 8, caps = true) {
    const from = this.count; super.tube(a, b, r0, r1, n, caps); _a.set(...a); _b.set(...b); const W = _b.clone().sub(_a), L = W.length(); if (!L) return this; W.divideScalar(L); _u.set(0, 1, 0); if (Math.abs(W.y) > 0.98) _u.set(0, 0, 1);
    const V = new THREE.Vector3().crossVectors(_u, W).normalize(), U = new THREE.Vector3().crossVectors(W, V), r = Math.max(r0, r1); return this._cut(from, _a.add(_b).multiplyScalar(0.5), [W, V, U], [L / 2, r, r], 1);
  }
  build() {
    const g = super.build(), n = this.count * 4; g.setAttribute('aGrain', new THREE.BufferAttribute(this.g.slice(0, n), 4)); g.setAttribute('aPiece', new THREE.BufferAttribute(this.h.slice(0, n), 4)); return g;
  }
}

export const WOOD_VERTEX = `attribute vec4 aGrain, aPiece; varying vec3 vGrain; flat varying vec4 vPiece; flat varying float vWet;`;
export const WOOD_BEGIN = `vGrain = aGrain.xyz / ${UNIT}.0; vPiece = vec4( aPiece.xyz / ${UNIT}.0, mod( aGrain.w, ${SEEDS}.0 ) ); vWet = floor( aGrain.w / ${SEEDS}.0 ) / 7.0 + aPiece.w * 2.0;`;
/** Larch drawn through the solid piece: rings round a heart that lies outside the board, knots the grain flows round, cracks, worn corners, and damp where snow has melted. */
export const WOOD_GLSL = /* glsl */ `
varying vec3 vGrain; flat varying vec4 vPiece; flat varying float vWet;
vec3 rnd3( vec2 p ) { return fract( sin( vec3( dot( p, vec2( 127.1, 311.7 ) ), dot( p, vec2( 269.5, 183.3 ) ), dot( p, vec2( 419.2, 371.9 ) ) ) ) * 43758.5453 ); }
/** Direction in view space in which s grows across the surface. */
vec3 along( float s, vec3 n ) { vec3 a = dFdx( vViewPosition ), b = dFdy( vViewPosition ), g = cross( b, n ) * dFdx( s ) + cross( n, a ) * dFdy( s ); return unit( - g * sign( dot( a, cross( b, n ) ) + 1e-20 ) ); }
void timber( inout vec3 c, inout vec3 n, inout float rough ) {
  vec3 g = vGrain, h = vPiece.xyz; float seed = vPiece.w, round_ = step( 1.99, vWet ), wet = vWet - 2.0 * round_, px = max( length( fwidth( g ) ), 1e-5 ); vec3 s = rnd3( vec2( seed, 3.0 ) );
  float u = g.x / 0.46 + s.x * 9.0, id = floor( u + 0.5 ); vec3 k = rnd3( vec2( id, seed ) ); vec2 kp = vec2( ( u - id - ( k.x - 0.5 ) * 0.45 ) * 0.46, g.y - ( k.y - 0.5 ) * 1.7 * h.y );
  float size = k.z > 0.42 ? 0.004 + 0.011 * ( k.z - 0.42 ) : 0.0, dk = length( kp * vec2( 0.62, 1.0 ) ), near = size > 0.0 ? exp( - dk * dk / ( size * size * 7.0 + 1e-8 ) ) : 0.0;
  vec2 q = g.yz - vec2( ( s.x - 0.5 ) * 0.9 * h.y, h.z + 0.012 + 0.07 * s.y ) * ( 1.0 - round_ ) + g.x * ( s.yz - 0.5 ) * 0.05; q.x += sign( kp.y + 1e-6 ) * size * 1.7 * near;
  float wob = fbm( vec2( g.x * 1.6 + seed, g.y * 5.0 + g.z * 5.0 ) ) - 0.5, ring = ( length( q ) + wob * 0.026 ) / ( 0.0075 + 0.0065 * s.z ), f = fract( ring ), w = fwidth( length( q ) ) / 0.010;
  float late = mix( smoothstep( 0.25, 0.86, f ) * ( 1.0 - smoothstep( 0.9, 1.0, f ) ), 0.42, clamp( w * 1.1 - 0.25, 0.0, 1.0 ) ), fine = fbm( vec2( g.x * 9.0, ( g.y - g.z ) * 300.0 + seed ) ) - 0.5, broad = fbm( vec2( g.x * 2.3 + seed * 3.0, g.y * 26.0 + g.z * 19.0 ) );
  fine *= 1.0 - smoothstep( 0.0016, 0.007, px );
  float seen = 1.0 - smoothstep( size * 0.6, size * 1.8 + 1e-4, px ); vec3 tone = mix( vec3( 1.24, 1.2, 1.12 ), vec3( 0.66, 0.5, 0.4 ), late ); c *= tone * ( 0.60 + 0.80 * broad ) * ( 1.0 + 0.8 * fine );
  if ( size > 0.0 ) { float r = dk / size, eye = 1.0 - smoothstep( 0.75, 1.05, r + ( fbm( kp * 260.0 ) - 0.5 ) * 0.35 ); c = mix( c, c * vec3( 0.42, 0.28, 0.2 ) * ( 0.8 + 0.5 * fract( r * 3.0 ) ), eye * 0.9 * seen ); c *= 1.0 - 0.45 * seen * smoothstep( 0.35, 0.0, abs( r - 1.08 ) ); }
  float crack = smoothstep( 0.7, 0.82, fbm( vec2( g.x * 1.1 + seed * 5.0, g.y * 62.0 + g.z * 40.0 + seed ) ) ) * ( 1.0 - smoothstep( 0.002, 0.008, px ) ); c *= 1.0 - 0.62 * crack;
  // corners that sleeves and boots have rounded
  vec3 d = h - abs( g ), on = vec3( lessThan( d, vec3( 0.0004 ) ) ), e; float r = min( 0.009, 0.32 * min( h.y, h.z ) ); e = clamp( d / r, 0.0, 1.0 ); if ( round_ > 0.5 ) { on.yz = vec2( 1.0 ); } e = mix( e, vec3( 1.0 ), on ); e = 1.0 - e; e *= e;
  float worn = max( e.x, max( e.y, e.z ) ), soft = 1.0 - smoothstep( r * 0.5, r * 2.0, px ); if ( worn * soft > 0.01 ) { vec3 b = vec3( 0.0 ); if ( e.x > 0.01 ) b += along( abs( g.x ), n ) * e.x; if ( e.y > 0.01 ) b += along( abs( g.y ), n ) * e.y; if ( e.z > 0.01 ) b += along( abs( g.z ), n ) * e.z; n = unit( n + b * 0.95 * soft ); }
  c *= 1.0 + soft * worn * ( 0.5 * smoothstep( 0.3, 0.7, broad ) - 0.42 ); if ( on.x > 0.5 && round_ < 0.5 ) c *= 0.72;
  rough = clamp( rough + 0.16 * late - 0.1 + 0.3 * crack, 0.2, 1.0 );
  if ( wet > 0.0 ) { float m = smoothstep( 0.35, 0.62, fbm( vec2( g.x * 7.0 + seed, g.y * 9.0 ) ) * 0.55 + wet * 0.5 ); c *= mix( vec3( 1.0 ), vec3( 0.5, 0.46, 0.44 ), m ); rough = mix( rough, 0.13, m ); }
}`;
