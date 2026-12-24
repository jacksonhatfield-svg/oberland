// The printed and painted things of the village: signs, posters, menus and beer mats from the art sheets, lit by the lamps they hang under.
// Also the marks things leave on wood: soft shadows where they stand, wet rings, and the gold that light throws through a beer.
import * as THREE from 'three';
import { artMaterial, artMesh, rects } from '../art.js';
import { NOISE_GLSL, shared } from '../lighting.js';
import { glow, GLOW_GLSL } from './light.js';

/** The second art sheet and where the marmot for the glasses lies on it, for a shader of our own. */
export function artMaps() {
  const s = { uniforms: {}, vertexShader: '', fragmentShader: '' }, r = rects.bar_glass; artMaterial().onBeforeCompile(s); return { uArt1: s.uniforms.uArt1, uPrint: { value: new THREE.Vector4(r.u0, r.v0, r.u1 - r.u0, r.v1 - r.v0) } };
}
/** One mesh for a site's printed things. `signs`: panels as in art.js, in world coordinates. */
export function signMesh(signs, lamps, home) {
  const m = artMesh(signs.map((p) => ({ ...p, x: p.x - home[0], y: p.y - home[1], z: p.z - home[2] })), { extra: { key: 'village', uniforms: { ...glow, uLamp: { value: lamps } }, fragmentPars: GLOW_GLSL, fragmentEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * lampLight( vWPos, unit( vWNrm ) );' } });
  m.position.set(...home); m.updateMatrix(); return m;
}

export const SHADOW = 0, RING = 1, GOLD = 2, UNDER = 3;
/** `marks`: [kind, x, y, z, half width, half depth, strength, yaw]. Premultiplied: shadows darken what lies below, gold adds to it. */
export function markMesh(marks, home) {
  const n = marks.length, pos = new Float32Array(n * 12), uv = new Float32Array(n * 16), idx = [];
  marks.forEach(([kind, x, y, z, w, d, k, yaw = 0], i) => { const c = Math.cos(yaw), s = Math.sin(yaw); [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach(([u, v], j) => { const o = i * 4 + j; pos.set([x - home[0] + u * w * c + v * d * s, y - home[1], z - home[2] - u * w * s + v * d * c], o * 3); uv.set([u, v, kind, k], o * 4); }); idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3); });
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('aMark', new THREE.BufferAttribute(uv, 4)); g.setIndex(idx);
  const m = new THREE.Mesh(g, new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: { ...glow, uFbm: shared.uFbm, uNoise: shared.uNoise },
    vertexShader: 'attribute vec4 aMark; varying vec4 vMark; void main(){ vMark = aMark; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
    fragmentShader: `varying vec4 vMark; uniform float uGlow, uFire; ${NOISE_GLSL}
      void main(){ vec2 p = vMark.xy; float r = length( p ), kind = vMark.z, a = 0.0; vec3 o = vec3( 0.0 );
        if ( kind < 0.5 ) a = pow( clamp( 1.0 - r, 0.0, 1.0 ), 1.4 );
        else if ( kind < 1.5 ) { float n = fbm( p * 2.0 + vMark.w * 40.0 ); a = smoothstep( 0.16, 0.02, abs( r - 0.82 + ( n - 0.5 ) * 0.08 ) ) * smoothstep( 0.2, 0.6, n + 0.15 ); }
        else if ( kind < 2.5 ) { float f = clamp( 1.0 - r, 0.0, 1.0 ); o = vec3( 1.0, 0.5, 0.08 ) * f * f * ( 0.5 + fbm( p * 3.0 ) ) * uGlow * vMark.w; }
        else { vec2 e = smoothstep( vec2( 1.0 ), vec2( 0.35 ), abs( p ) ); a = e.x * e.y; }
        gl_FragColor = vec4( o, a * vMark.w * step( abs( kind - 2.0 ), 1.5 ) * step( 0.5, abs( kind - 2.0 ) ) );
      }`,
  })); m.position.set(...home); m.updateMatrix(); m.matrixAutoUpdate = false; m.renderOrder = 1; m.name = 'marks'; return m;
}
