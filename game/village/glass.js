// Glasses with something in them. One small shape, drawn many times; the shader follows the eye's ray through the glass: into the drink, bent, out at the back,
// or over the rim down onto the foam. Beer is as golden as the way through it is long, bubbles rise, and what was drunk leaves its lace on the wall.
import * as THREE from 'three';
import { shared, NOISE_GLSL, LIGHT_GLSL } from '../lighting.js';
import { artMaps } from './signs.js';
import { glow, GLOW_GLSL, LAMPS } from './light.js';

export const LAGER = 0, DARK_BEER = 1, PUNCH = 2;
const H = 0.15, R0 = 0.031, SLOPE = 0.0533, RIM = 0.0022;

function shape(n = 26) {
  const pos = [], nor = [], idx = [], rows = [[0, 0.0, 0, -1], [R0 - 0.002, 0, 0.1, -1], [R0, 0.003, 1, -0.2], [R0 + SLOPE * H * 0.5, H * 0.5, 1, 0], [R0 + SLOPE * H, H, 1, 0], [R0 + SLOPE * H, H, 0, 1], [0, H, 0, 1]];
  rows.forEach(([r, y, out, up], j) => { for (let i = 0; i <= n; i++) { const a = i / n * Math.PI * 2, s = Math.sin(a), c = Math.cos(a), l = Math.hypot(out, up); pos.push(s * r, y, c * r); nor.push(s * out / l, up / l, c * out / l); if (i && j && j !== 5) { const q = j * (n + 1) + i; if (rows[j - 1][0]) idx.push(q - n - 2, q - n - 1, q); if (r) idx.push(q - n - 2, q, q - 1); } } });
  // seen from outside and above; the winding follows from the rows running up the wall
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3)); g.setIndex(idx); return g;
}

const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _p = new THREE.Vector3(), _one = new THREE.Vector3(1, 1, 1), UP = new THREE.Vector3(0, 1, 0);
export class Glasses {
  /** `still`: [kind, x, y, z, level, yaw] in the world, for the ones that stand about. `held` more can be placed anew every frame. */
  constructor(still, held, lamps, sky, home) {
    const max = held + still.length, g = shape(); this.held = held; this.home = home; this.more = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage); g.setAttribute('aDrink', this.more);
    const m = (this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({
      transparent: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { ...glow, uLamp: { value: lamps }, uTime: shared.uTime, uFbm: shared.uFbm, uNoise: shared.uNoise, uLightmap: shared.uLightmap, uWorldSize: shared.uWorldSize, uSun: shared.uLightDir, uSunCol: shared.uLightCol, uAmb: sky.uniforms.uCloudAmb, ...artMaps() },
      vertexShader: `attribute vec4 aDrink; varying vec3 vP, vN, vW; flat varying vec3 vEye, vX, vY, vZ; flat varying vec4 vDrink;
        void main(){ mat4 M = modelMatrix * instanceMatrix; mat3 T = mat3( M ); vX = T[ 0 ]; vY = T[ 1 ]; vZ = T[ 2 ]; vP = position; vN = normal; vDrink = aDrink; vec4 mv = modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); vW = ( M * vec4( position, 1.0 ) ).xyz;
          vEye = position + ( transpose( mat3( modelViewMatrix * instanceMatrix ) ) * - mv.xyz ); gl_Position = projectionMatrix * mv; }`,
      fragmentShader: `varying vec3 vP, vN, vW; flat varying vec3 vEye, vX, vY, vZ; flat varying vec4 vDrink; uniform float uTime; uniform vec3 uSun, uSunCol, uAmb; uniform sampler2D uArt1; uniform vec4 uPrint; ${NOISE_GLSL} ${LIGHT_GLSL} ${GLOW_GLSL}
        const float H = ${H}, R0 = ${R0}, K = ${SLOPE};
        float wide( float y ) { return R0 + K * y - ${RIM}; }
        /** How far a ray inside the glass goes before it meets the wall. */
        float reach( vec3 p, vec3 d ) { float r = wide( p.y ), a = max( dot( d.xz, d.xz ) - K * K * d.y * d.y, 1e-4 ), b = dot( p.xz, d.xz ) - K * r * d.y, c = min( dot( p.xz, p.xz ) - r * r, 0.0 ); return ( - b + sqrt( max( b * b - a * c, 0.0 ) ) ) / a; }
        vec3 turn( vec3 v ) { return vX * v.x + vY * v.y + vZ * v.z; }
        vec3 lit, table; float sunny;
        /** What lies in a direction: sky, a dim horizon, the warm table top below, the sun and the lamps. */
        vec3 around( vec3 d ) {
          vec3 o = mix( table, mix( uAmb * 0.55, uAmb * 1.35, smoothstep( 0.02, 0.5, d.y ) ), smoothstep( - 0.16, 0.04, d.y ) ); o += uSunCol * sunny * 0.5 * pow( clamp( dot( d, uSun ), 1e-3, 1.0 ), 14.0 );
          for ( int i = 0; i < ${LAMPS}; i ++ ) { vec3 l = uLamp[ i ].xyz - vW; float q = dot( l, l ), w = uLamp[ i ].w, k = pow( clamp( dot( d, l * inversesqrt( q + 1e-4 ) ), 1e-3, 1.0 ), 70.0 ) * min( abs( w ) * 5.0 / ( q + 0.08 ), 5.0 ); o += ( w < 0.0 ? vec3( 1.0, 0.4, 0.11 ) * uFire : vec3( 1.0, 0.6, 0.28 ) ) * k * uGlow; }
          return o;
        }
        vec3 froth( vec2 p, float top ) { float a = vnoise( p * 900.0 + vDrink.z * 40.0 ), b = vnoise( p * 2300.0 ); return vec3( 1.0, 0.94, 0.80 ) * ( 0.80 + 0.16 * a + 0.10 * b ) * lit * mix( 0.78, 1.0, top ); }
        void main(){
          vec3 d = unit( vP - vEye ), n = unit( vN ), nw = unit( turn( n ) ), dw = unit( turn( d ) ); float level = vDrink.x, kind = vDrink.y, seed = vDrink.z, warm = vDrink.w; vec2 tl = terrainLight( vW ); sunny = tl.x;
          vec3 lamps = lampLight( vW, vec3( 0.0, 1.0, 0.0 ) ), side = lampLight( vW, nw ); lit = uAmb * ( 0.5 + 0.6 * tl.y ) + uSunCol * sunny * 0.3 * max( uSun.y, 0.0 ) + 0.5 * ( lamps + side ); table = vec3( 0.30, 0.15, 0.06 ) * ( uAmb * 0.7 + uSunCol * sunny * 0.25 * max( uSun.y, 0.0 ) + lamps );
          float full = 0.014 + 0.117 * level, head = kind < 1.5 && level > 0.02 ? ( 0.005 + 0.013 * level ) * ( 0.85 + 0.3 * vnoise( vec2( atan( vP.x, vP.z ) * 2.0 + seed * 9.0, 3.0 ) ) ) : 0.0, cap = full + head, cos_ = clamp( - dot( n, d ), 0.0, 1.0 ), ang = atan( vP.x, vP.z ), top = step( H - 1e-4, vP.y ) * step( 0.5, n.y ); vec3 o = vec3( 0.0 ); float a = 0.0; bool filled = level > 0.02;
          vec3 thin = kind < 0.5 ? vec3( 1.6, 13.0, 90.0 ) : kind < 1.5 ? vec3( 16.0, 48.0, 120.0 ) : vec3( 7.0, 62.0, 58.0 );
          float lace = 0.0; if ( kind < 1.5 && vP.y > cap && vP.y < 0.133 ) { float f = fbm( vec2( ang * 5.0 + seed * 30.0, vP.y * 260.0 ) ), g = vnoise( vec2( ang * 34.0, vP.y * 900.0 ) ); lace = smoothstep( 0.5, 0.72, f ) * smoothstep( 0.35, 0.7, g ) * smoothstep( 0.0, 0.012, vP.y - cap ) * 0.7; }
          if ( top < 0.5 && vP.y < 0.013 ) { vec3 r = refract( d, n, 0.66 ); o = around( unit( turn( vec3( r.x, - abs( r.y ) * 0.4, r.z ) ) ) ) * 0.75 + ( filled ? vec3( 0.9, 0.5, 0.1 ) * lit * 0.12 : vec3( 0.0 ) ); a = 0.82; }
          else if ( top < 0.5 && filled && vP.y < full ) {
            vec3 r = refract( d, n, 0.75 ), p = vec3( vP.xz * ( wide( vP.y ) / max( length( vP.xz ), 1e-4 ) ), 0.0 ).xzy; p.y = vP.y; float t = reach( p, r ), up = r.y > 1e-3 ? ( full - p.y ) / r.y : 9.0, low = r.y < - 1e-3 ? ( 0.013 - p.y ) / r.y : 9.0, way = min( t, min( up, low ) ); vec3 e = p + r * way, through = exp( - thin * way * 1.15 ), back;
            if ( up < min( t, low ) ) back = kind < 1.5 ? froth( e.xz, 0.0 ) * 1.1 : around( unit( turn( r ) ) );
            else if ( low < t ) back = table * 1.6 + uAmb * 0.25;
            else { vec3 en = unit( vec3( e.x, - K * length( e.xz ), e.z ) ), x = refract( r, - en, 1.33 ); if ( dot( x, x ) < 0.5 ) x = reflect( r, - en ); back = around( unit( turn( x ) ) ); }
            o = back * through + exp( - thin * 0.034 ) * lit * ( kind < 0.5 ? 0.42 : 0.10 ); // light that the drink itself scatters
            if ( kind < 1.5 ) for ( int i = 0; i < 2; i ++ ) { float far = float( i ); vec3 at = i == 0 ? p : p + r * way * 0.5; float col = ( i == 0 ? atan( at.x, at.z ) * 17.0 : dot( at.xz, vec2( d.z, - d.x ) ) * 460.0 + 40.0 ), id = floor( col ), rn = fract( sin( id * 91.7 + seed * 50.0 + far * 7.0 ) * 4375.5 ); float run = at.y * 120.0 - uTime * ( 1.4 + 1.3 * rn ) + rn * 20.0; vec2 f = vec2( fract( col ) - 0.5 - 0.2 * sin( run * 0.7 + rn * 9.0 ), ( fract( run ) - 0.5 ) * 2.2 ); float px = max( fwidth( col ), 0.02 ), b = ( 1.0 - smoothstep( 0.10, 0.16 + px, length( f ) ) ) * step( rn, 0.62 ); o += b * ( lit * vec3( 1.0, 0.8, 0.42 ) * 0.55 + side * 0.4 ) * clamp( 1.3 - px * 2.0, 0.0, 1.0 ); }
            a = 1.0; if ( kind < 1.5 ) o = mix( o, froth( vec2( ang * 0.035, vP.y ), 0.0 ), smoothstep( full - 0.005, full, vP.y + 0.002 * vnoise( vec2( ang * 60.0, 1.0 ) ) ) );
          }
          else if ( top < 0.5 && filled && vP.y < cap ) { o = froth( vec2( ang * 0.035, vP.y ), smoothstep( full, cap, vP.y ) ); a = 1.0; }
          else {
            vec3 p = vP; p.xz *= wide( p.y ) / max( length( vP.xz ), wide( p.y ) ); float t = reach( p, d ), floor_ = filled ? cap : 0.013, down = d.y < - 1e-3 ? ( floor_ - p.y ) / d.y : 9.0; vec3 e = p + d * min( t, down );
            if ( down < t ) { float rim = length( e.xz ) / wide( floor_ ); if ( ! filled ) { o = around( unit( turn( refract( d, vec3( 0.0, 1.0, 0.0 ), 0.7 ) ) ) ) * 0.8; a = 0.7; } else if ( kind > 1.5 ) { vec3 up = turn( vec3( 0.0, 1.0, 0.0 ) ); o = vec3( 0.22, 0.012, 0.02 ) * lit + around( reflect( dw, unit( up ) ) ) * 0.1; a = 1.0; } else { o = froth( e.xz, 1.0 ) * ( 1.0 - 0.3 * smoothstep( 0.8, 1.0, rim ) ); a = 1.0; } }
            else { float f = kind < 1.5 && e.y > cap && e.y < 0.133 ? smoothstep( 0.5, 0.72, fbm( vec2( atan( e.x, e.z ) * 5.0 + seed * 30.0, e.y * 260.0 ) ) ) * 0.6 : 0.0, c = clamp( dot( unit( vec3( e.x, 0.0, e.z ) ), unit( vec3( d.x, 0.0, d.z ) ) ), 0.0, 1.0 ), g = 0.05 + 0.5 * pow( 1.0 - c, 4.0 ); a = max( f, g * 0.5 ); o = mix( around( unit( reflect( dw, - unit( turn( vec3( e.x, 0.0, e.z ) ) ) ) ) ) * g, froth( e.xz, 0.6 ) * a, f ); }
            o = o * ( 1.0 - lace ) + froth( vec2( ang * 0.035, vP.y ), 0.6 ) * lace; a = a * ( 1.0 - lace ) + lace;
          }
          if ( top < 0.5 ) {
            // the outside: breath on cold glass, the printed marmot, and what mirrors in it
            float cold = ( 1.0 - warm ) * step( vP.y, cap ) * smoothstep( 0.004, 0.02, vP.y ) * float( filled ); vec2 c = vec2( ang * 11.0, vP.y * 300.0 ), id = floor( c ), f = fract( c ) - 0.5; float rn = fract( sin( dot( id, vec2( 12.99, 78.23 ) ) + seed * 9.0 ) * 4375.85 ), px = clamp( fwidth( c.y ) * 1.4, 0.0, 1.0 ), r = 0.12 + 0.3 * rn; f -= ( vec2( rn, fract( rn * 17.0 ) ) - 0.5 ) * 0.4; float bead = step( 0.45, rn ) * ( 1.0 - smoothstep( r - 0.1, r, length( f ) ) ) * cold * ( 1.0 - px );
            o += bead * ( lit * 0.10 + around( unit( nw + vX * f.x * 1.5 + vY * f.y * 1.5 ) ) * 0.22 ); o = mix( o, lit * 0.62, cold * 0.10 * smoothstep( 0.35, 0.7, fbm( vec2( ang * 9.0, vP.y * 90.0 + seed * 20.0 ) ) ) );
            vec2 m = vec2( ( ang - 0.4 ) * 0.035, vP.y - 0.076 ) / 0.052 + 0.5; if ( kind < 1.5 && abs( m.x - 0.5 ) < 0.5 && abs( m.y - 0.5 ) < 0.5 ) { vec4 t = textureGrad( uArt1, uPrint.xy + m * uPrint.zw, dFdx( m ) * uPrint.zw, dFdy( m ) * uPrint.zw ); o = mix( o, t.rgb * lit * 0.9, t.a * 0.9 ); a = max( a, t.a * 0.9 ); }
            float fr = 0.035 + 0.8 * pow( 1.0 - cos_, 5.0 ); vec3 s; lampLight( vW, nw, - dw, 0.16, s ); o = o * ( 1.0 - fr ) + around( reflect( dw, nw ) ) * fr + s * 0.35; float h = max( dot( nw, unit( uSun - dw ) ), 1e-3 ); o += uSunCol * sunny * pow( h, 420.0 ) * 5.0; a = max( a, clamp( fr + max( s.r, s.g ) * 0.2, 0.0, 1.0 ) );
            float lip = smoothstep( H - 0.004, H - 0.001, vP.y ); o += lip * ( lit * 0.22 + side * 0.2 ); a = max( a, lip * 0.35 );
          }
          gl_FragColor = vec4( max( o, vec3( 0.0 ) ), clamp( a, 0.0, 1.0 ) );
        }`,
    }), max));
    m.position.set(...home); m.updateMatrix(); m.matrixAutoUpdate = false; m.frustumCulled = false; m.renderOrder = 3; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    still.forEach(([kind, x, y, z, level, yaw = 0], i) => { m.setMatrixAt(held + i, _m.compose(_p.set(x - home[0], y - home[1], z - home[2]), _q.setFromAxisAngle(UP, yaw), _one)); this.more.setXYZW(held + i, level, kind, (i * 0.618 + 0.13) % 1, +(kind === PUNCH)); }); this.clear();
  }
  /** Forget the ones in people's hands. */
  clear() { for (let i = 0; i < this.n || i < this.held; i++) this.mesh.instanceMatrix.array.fill(0, i * 16, i * 16 + 16); this.n = 0; }
  /** Put one more where `matrix` says (in the world), its foot at the origin. */
  hold(matrix, level, kind = LAGER, seed = 0.5) {
    if (this.n >= this.held) return; const i = this.n++, a = this.mesh.instanceMatrix.array, e = matrix.elements, h = this.home; for (let k = 0; k < 16; k++) a[i * 16 + k] = e[k]; for (let k = 0; k < 3; k++) a[i * 16 + 12 + k] = e[12 + k] - h[k]; this.more.setXYZW(i, level, kind, seed, +(kind === PUNCH));
  }
  send() { for (const a of [this.mesh.instanceMatrix, this.more]) { a.clearUpdateRanges(); a.addUpdateRange(0, this.held * a.itemSize); a.needsUpdate = true; } }
}
