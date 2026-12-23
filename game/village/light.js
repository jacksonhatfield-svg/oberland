// Warm light for the village: a handful of lamps per site, summed in the shaders of the things that stand near them.
// There are no real light sources: every lit material in the valley would have to pay for those.
import * as THREE from 'three';
import { shared, NOISE_GLSL } from '../lighting.js';
import { kitMaterial, pixelSize } from '../kit.js';

export const LAMPS = 14;
/** How far the lamps are up (0 by day, 1 at dusk) and how the fire burns right now. Shared by everything below. */
export const glow = { uGlow: { value: 0 }, uFire: { value: 1 } };
const BULB = 'vec3( 1.0, 0.56, 0.24 )', FIRE = 'vec3( 1.0, 0.40, 0.11 )';
export const BULB_COLOUR = new THREE.Color(1, 0.56, 0.24), FIRE_COLOUR = new THREE.Color(1, 0.4, 0.11);

/** `uLamp[i]` is position and power; a negative power flickers with the fire. */
export const GLOW_GLSL = /* glsl */ `
uniform vec4 uLamp[ ${LAMPS} ]; uniform float uGlow, uFire;
vec3 lampLight( vec3 p, vec3 n ) {
  vec3 s = vec3( 0.0 );
  for ( int i = 0; i < ${LAMPS}; i ++ ) {
    vec3 d = uLamp[ i ].xyz - p; float q = dot( d, d ), w = uLamp[ i ].w, k = abs( w ) * ( 0.22 + 0.78 * max( dot( n, d ) * inversesqrt( q + 1e-4 ), 0.0 ) ) / ( q + 0.35 );
    s += w < 0.0 ? ${FIRE} * k * uFire : ${BULB} * k;
  }
  return s * uGlow;
}`;

// surfaces only the village has, numbered on from the kinds in kit.js
export const PANE = 9, CLOTH = 10, WOOL = 11, BEER = 12, BULBS = 13, EMBER = 14, FIR = 15;
const KINDS = /* glsl */ `
  if ( kind == 9.0 ) { float g = fbm( q * 2.1 ); kEmit = c * ( 0.10 + 1.15 * uGlow ) * ( 0.75 + 0.5 * g ); c *= 0.4; }
  else if ( kind == 11.0 ) { c *= 0.62 + 0.62 * fbm( vWPos.xz * 21.0 + vWPos.y * 13.0 ); n = unit( n + ( vec3( vnoise( vWPos.xz * 90.0 ), vnoise( vWPos.zy * 90.0 + 31.0 ), vnoise( vWPos.xy * 90.0 + 67.0 ) ) - 0.5 ) * 0.9 ); }
  else if ( kind == 12.0 ) { kEmit = c * ( 0.10 + 0.32 * uGlow ); }
  else if ( kind == 13.0 ) { kEmit = vec3( 1.0, 0.56, 0.22 ) * ( 0.22 + 5.5 * uGlow ); }
  else if ( kind == 14.0 ) { float g = fbm( q * 9.0 + uTime * 0.03 ); kEmit = vec3( 1.0, 0.26, 0.04 ) * smoothstep( 0.42, 0.72, g ) * ( 2.0 + 2.5 * uFire ); c *= 0.3; }
  else if ( kind == 15.0 ) { c *= 0.35 + 1.3 * fbm( vWPos.xz * 17.0 + vWPos.y * 23.0 ); }
  else if ( kind == 2.0 ) { c *= 0.86 + 0.28 * fbm( q * vec2( 0.9, 2.3 ) + 5.0 ); }`;

/** The kit's own material with the surfaces above, cloth that moves, and the light of `lamps` (a Vector4 per lamp). */
export function villageMaterial(lamps) {
  const m = kitMaterial(), kit = m.onBeforeCompile; m.customProgramCacheKey = () => 'village';
  m.onBeforeCompile = (s) => {
    kit(s); Object.assign(s.uniforms, glow, { uLamp: { value: lamps } });
    s.vertexShader = s.vertexShader.replace('vKit = vec4( aKit.rgb / 255.0, aKit.w );', `vKit = vec4( aKit.rgb / 255.0, aKit.w );
      if ( floor( aKit.w / 16.0 ) == 10.0 ) { float hang = aKit.w - 160.0 >= 4.0 ? 0.0 : 1.0; transformed += objectNormal * hang * ( 0.05 * sin( uTime * 2.3 + position.x * 1.7 + position.z * 2.1 ) + 0.025 * sin( uTime * 5.1 + position.x * 4.0 ) ); }`);
    s.fragmentShader = s.fragmentShader.replace('varying vec4 vKit;', `varying vec4 vKit; ${GLOW_GLSL}`)
      .replace('float s = snowy', `${KINDS}\n  float s = ( kind == 10.0 ? 0.0 : snowy )`)
      .replace('totalEmissiveRadiance += kEmit;', 'totalEmissiveRadiance += kEmit + diffuseColor.rgb * lampLight( vWPos, unit( vWNrm ) );');
  };
  return m;
}

const _p = new THREE.Vector3(), _d = new THREE.Vector3();
/** Light of a list of lamps at a point, on the processor: x for bulbs, y for fire. `lean` receives the direction most of it comes from. */
export function lampAt(lamps, x, y, z, nx, ny, nz, out, lean) {
  let a = 0, b = 0; lean?.set(0, 1e-4, 0);
  for (const l of lamps) {
    const w = Math.abs(l.w); if (!w) continue; _d.set(l.x - x, l.y - y, l.z - z); const q = _d.lengthSq(), k = w / (q + 0.35), n = nx || ny || nz ? 0.22 + 0.78 * Math.max(0, (nx * _d.x + ny * _d.y + nz * _d.z) / Math.sqrt(q + 1e-4)) : 1;
    if (l.w < 0) b += k * n; else a += k * n; lean?.addScaledVector(_d, k / Math.sqrt(q + 1e-4));
  }
  out.x = a; out.y = b; return out;
}

/** Light lying on snow and on house walls: `lit` holds bulbs, fire and what it falls on (1 the ground, less a wall of that brightness) for every point. */
export function poolMesh(pos, lit, idx) {
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aLit', new THREE.Float32BufferAttribute(lit, 3)); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, premultipliedAlpha: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, uniforms: { ...glow, uSnowLine: shared.uSnowLine, uFbm: shared.uFbm, uNoise: shared.uNoise },
    vertexShader: `attribute vec3 aLit; varying vec3 vLit, vP; uniform float uSnowLine;
      void main(){ vLit = vec3( aLit.xy, aLit.z < 0.99 ? aLit.z : mix( 0.09, 0.6, smoothstep( uSnowLine - 160.0, uSnowLine + 40.0, position.y ) ) ); vP = position;
        vec3 d = cameraPosition - position; float l = max( length( d ), 0.01 ); gl_Position = projectionMatrix * viewMatrix * vec4( position + d / l * min( 0.12 + l * 0.02, l * 0.3 ), 1.0 ); }`,
    fragmentShader: `varying vec3 vLit, vP; uniform float uGlow, uFire; ${NOISE_GLSL}
      void main(){ gl_FragColor = vec4( ( ${BULB} * max( vLit.x, 0.0 ) + ${FIRE} * max( vLit.y, 0.0 ) * uFire ) * vLit.z * uGlow * ( 0.8 + 0.4 * fbm( vP.xz * 1.3 ) ), 0.0 ); }`,
  }));
  mesh.renderOrder = 1; mesh.matrixAutoUpdate = false; return mesh;
}

export const HALO = 0, FLAME = 1, SPARK = 2, STEAM = 3;
/** Everything soft: haloes round the bulbs, the fire, sparks and steam. One draw, premultiplied, so light adds and steam covers. `list`: [kind, x, y, z, size, strength, rise]. */
export function softMesh(list, sky, wind) {
  const at = new Float32Array(list.length * 4), how = new Float32Array(list.length * 4);
  list.forEach(([kind, x, y, z, size, strength, rise = 0], i) => { at.set([x, y, z, size], i * 4); how.set([kind, (i * 0.618) % 1, strength, rise], i * 4); });
  const g = new THREE.InstancedBufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
  g.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4)); g.setAttribute('aHow', new THREE.InstancedBufferAttribute(how, 4)); g.instanceCount = list.length;
  const mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    uniforms: { ...glow, uPixel: pixelSize, uTime: shared.uTime, uFbm: shared.uFbm, uNoise: shared.uNoise, uAmb: sky.uniforms.uCloudAmb, uSun: sky.uniforms.uCloudSun, uWind: { value: wind } },
    vertexShader: `attribute vec4 aAt, aHow; varying vec2 vUv; varying vec4 vHow; uniform float uGlow, uFire, uPixel, uTime; uniform vec2 uWind;
      void main(){
        vec3 c = aAt.xyz, right = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), up = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] ), d = cameraPosition - c;
        float s = aAt.w, kind = aHow.x, seed = aHow.y, k = aHow.z, l = max( length( d ), 0.01 ), life = 0.0;
        if ( kind < 0.5 ) { float w = max( s, uPixel * l * 1.5 ); k *= uGlow * ( s / w ) * ( s / w ) * ( 0.94 + 0.06 * sin( uTime * 3.0 + seed * 40.0 ) ) * smoothstep( 0.25, 1.2, l ); s = w; c += d / l * min( 0.06, l * 0.3 ); }
        else if ( kind < 1.5 ) { up = vec3( 0.0, 1.0, 0.0 ); vec2 f = d.xz * inversesqrt( max( dot( d.xz, d.xz ), 1e-6 ) ); right = vec3( f.y, 0.0, - f.x ); k *= 0.35 + 0.65 * uGlow; c.y += s; }
        else if ( kind < 2.5 ) { life = fract( uTime * ( 0.35 + 0.3 * seed ) + seed * 7.0 ); c += vec3( sin( life * 9.0 + seed * 40.0 ) * 0.16 * life, life * aHow.w, cos( life * 7.0 + seed * 50.0 ) * 0.16 * life ); c.xz += uWind * life * life * 0.4; k *= ( 1.0 - life ) * ( 0.4 + 0.6 * uGlow ); }
        else { life = fract( uTime * ( 0.16 + 0.05 * seed ) + seed * 5.0 ); c.y += life * aHow.w; c.xz += uWind * life * life * aHow.w * 0.35 + vec2( sin( life * 5.0 + seed * 30.0 ), cos( life * 4.0 + seed * 20.0 ) ) * 0.12 * aHow.w * life; s *= 0.35 + 1.5 * life; k *= smoothstep( 0.0, 0.18, life ) * ( 1.0 - life ) * ( 1.0 - life ) * smoothstep( 0.4, 1.5, l ); }
        if ( kind > 0.5 && l > 260.0 ) s = 0.0;
        vUv = position.xy; vHow = vec4( kind, seed, k, life ); gl_Position = projectionMatrix * viewMatrix * vec4( c + ( right * position.x * ( kind > 0.5 && kind < 1.5 ? 0.62 : 1.0 ) + up * position.y ) * s, 1.0 );
      }`,
    fragmentShader: `varying vec2 vUv; varying vec4 vHow; uniform float uGlow, uFire, uTime; uniform vec3 uAmb, uSun; ${NOISE_GLSL}
      void main(){
        float r = length( vUv ), kind = vHow.x, seed = vHow.y, k = vHow.z; vec4 o = vec4( 0.0 );
        if ( kind < 0.5 ) { float f = max( 0.0, 1.0 - r ); o.rgb = vec3( 1.0, 0.52, 0.2 ) * ( f * f * f * 0.55 + smoothstep( 0.16, 0.0, r ) ) * k; }
        else if ( kind < 1.5 ) {
          float y = vUv.y * 0.5 + 0.5, t = uTime * ( 0.9 + 0.4 * seed ), n = fbm( vec2( vUv.x * 2.2 + seed * 40.0, y * 2.6 - t * 3.4 ) ), m = fbm( vec2( vUv.x * 5.0 + seed * 90.0, y * 5.0 - t * 6.0 ) );
          float wide = 0.62 * pow( max( 1.0 - y, 0.0 ), 0.75 ) * smoothstep( -0.05, 0.14, y ), body = 1.0 - abs( vUv.x + ( n - 0.5 ) * 1.5 * y ) / max( wide, 0.02 );
          float f = smoothstep( 0.0, 0.55, body + ( m - 0.5 ) * 0.9 - y * 0.35 ) * smoothstep( 1.0, 0.7, y ); o.rgb = mix( vec3( 1.0, 0.16, 0.02 ), vec3( 1.0, 0.58, 0.16 ), f * ( 1.0 - y * 0.6 ) ) * f * k * ( 0.7 + 0.5 * uFire );
        }
        else if ( kind < 2.5 ) o.rgb = vec3( 1.0, 0.34, 0.06 ) * smoothstep( 1.0, 0.2, r ) * k * 6.0;
        else { float n = fbm( vUv * 1.6 + seed * 50.0 + vec2( 0.0, - uTime * 0.25 ) ), a = clamp( smoothstep( 1.0, 0.1, r + ( n - 0.5 ) * 0.9 ) * k, 0.0, 1.0 ); o = vec4( ( uAmb * 1.5 + uSun * 0.35 + vec3( 1.0, 0.56, 0.26 ) * 0.35 * uGlow ) * a, a ); }
        gl_FragColor = o;
      }`,
  }));
  mesh.renderOrder = 12; mesh.frustumCulled = false; return mesh;
}
