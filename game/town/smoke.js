// Wood smoke over the houses where somebody is at home: soft puffs that rise, drift and thin out, moved entirely by the graphics card.
import * as THREE from 'three';
import { shared, NOISE_GLSL } from '../lighting.js';

const PUFFS = 7, SEEN = 420, MOVE = 40;
export class Smoke {
  /** `flues`: [x, y, z, house] at the top of every chimney. */
  constructor(group, flues, sky) {
    this.flues = flues.filter(([, , , b]) => (b * 0.7548776662) % 1 < 0.4); this.max = 26; this.seen = new THREE.Vector3(1e9, 0, 0); this.order = [];
    const g = (this.geometry = new THREE.InstancedBufferGeometry()), n = 40 * PUFFS; g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3)); g.setIndex([0, 1, 2, 0, 2, 3]);
    this.at = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4); g.setAttribute('aAt', this.at); g.instanceCount = 0;
    this.mesh = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime: shared.uTime, uFbm: shared.uFbm, uNoise: shared.uNoise, uAmb: sky.uniforms.uCloudAmb, uSun: sky.uniforms.uCloudSun },
      vertexShader: `attribute vec4 aAt; varying vec2 vUv; varying vec2 vPuff; uniform float uTime;
        void main(){
          vec3 c = aAt.xyz, right = vec3( viewMatrix[0][0], viewMatrix[1][0], viewMatrix[2][0] ), up = vec3( viewMatrix[0][1], viewMatrix[1][1], viewMatrix[2][1] ); float seed = fract( aAt.w ), l = length( cameraPosition - c ), life = fract( uTime * 0.085 + floor( aAt.w ) / ${PUFFS}.0 + seed ), a = seed * 6.28;
          float lift = 7.0 * life * ( 1.5 - 0.5 * life ); c.y += lift; c.xz += vec2( 0.8, 0.35 ) * lift * life * 1.3 + vec2( sin( life * 6.0 + a ), cos( life * 5.0 + a ) ) * 0.35 * life;
          float s = 0.34 + 1.7 * life; vUv = position.xy; vPuff = vec2( seed + floor( aAt.w ) * 0.37, smoothstep( 0.0, 0.08, life ) * ( 1.0 - life ) * ( 1.0 - life * 0.6 ) * 0.62 * ( 1.0 - smoothstep( ${SEEN - 130}.0, ${SEEN - 50}.0, l ) ) * smoothstep( 1.0, 5.0, l ) );
          gl_Position = projectionMatrix * viewMatrix * vec4( c + ( right * position.x + up * position.y ) * s, 1.0 ); }`,
      fragmentShader: `varying vec2 vUv; varying vec2 vPuff; uniform float uTime; uniform vec3 uAmb, uSun; ${NOISE_GLSL}
        void main(){ float n = fbm( vUv * 0.9 + vPuff.x * 50.0 - vec2( 0.0, uTime * 0.12 ) ), a = clamp( smoothstep( 1.0, 0.1, length( vUv ) + ( n - 0.5 ) * 0.9 ) * vPuff.y, 0.0, 1.0 ); gl_FragColor = vec4( ( uAmb * 1.25 + uSun * 0.3 ) * a, a ); }`,
    }));
    this.mesh.renderOrder = 11; this.mesh.frustumCulled = false; group.add(this.mesh);
  }
  setQuality(q) { this.max = q.shadow > 1024 ? 40 : 26; this.seen.x = 1e9; }
  update(camera) {
    const eye = camera.position; if (eye.distanceToSquared(this.seen) < MOVE * MOVE) return; this.seen.copy(eye); const { order, flues } = this; order.length = 0;
    for (const f of flues) { f.d = (f[0] - eye.x) ** 2 + (f[1] - eye.y) ** 2 + (f[2] - eye.z) ** 2; if (f.d < SEEN * SEEN) order.push(f); } if (order.length > this.max) { order.sort((a, b) => a.d - b.d); order.length = this.max; }
    let i = 0; for (const f of order) for (let p = 0; p < PUFFS; p++) this.at.setXYZW(i++, f[0], f[1], f[2], p + (f[3] * 0.618034) % 1 * 0.99); this.at.needsUpdate = true; this.geometry.instanceCount = i; this.mesh.visible = i > 0;
  }
}
