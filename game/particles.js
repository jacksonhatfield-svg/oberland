// Snow spray and dust: a small CPU particle pool drawn as soft points.
import * as THREE from 'three';

export class Particles {
  constructor(max = 900) {
    this.max = max; this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.life = new Float32Array(max); this.attr = new Float32Array(max * 2); this.next = 0;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aLife', new THREE.BufferAttribute(this.attr, 2).setUsage(THREE.DynamicDrawUsage));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uColor: { value: new THREE.Color(1, 1, 1) }, uScale: { value: 500 } },
      vertexShader: 'attribute vec2 aLife; uniform float uScale; varying float vA; void main(){ vec4 mv = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * mv; gl_PointSize = aLife.x <= 0.0 ? 0.0 : uScale * aLife.y * ( 1.6 - aLife.x ) / -mv.z; vA = aLife.x; }',
      fragmentShader: 'uniform vec3 uColor; varying float vA; void main(){ float d = length( gl_PointCoord - 0.5 ); gl_FragColor = vec4( uColor, smoothstep( 0.5, 0.1, d ) * min( vA * 1.4, 1.0 ) * 0.55 ); }',
    }));
    this.points.frustumCulled = false; this.points.renderOrder = 4;
  }
  emit(p, v, spread = 1.5, size = 0.5, life = 0.9) {
    const i = this.next; this.next = (i + 1) % this.max;
    this.pos[i * 3] = p.x + (Math.random() - 0.5) * 0.5; this.pos[i * 3 + 1] = p.y + Math.random() * 0.2; this.pos[i * 3 + 2] = p.z + (Math.random() - 0.5) * 0.5;
    this.vel[i * 3] = v.x + (Math.random() - 0.5) * spread; this.vel[i * 3 + 1] = v.y + Math.random() * spread; this.vel[i * 3 + 2] = v.z + (Math.random() - 0.5) * spread;
    this.life[i] = life * (0.6 + Math.random() * 0.6); this.attr[i * 2] = 1; this.attr[i * 2 + 1] = size * (0.6 + Math.random() * 0.8);
  }
  update(dt, sky) {
    const { pos, vel, life, attr } = this;
    for (let i = 0; i < this.max; i++) {
      if (attr[i * 2] <= 0) continue;
      attr[i * 2] -= dt / life[i]; vel[i * 3 + 1] -= 5 * dt; const k = Math.exp(-2.2 * dt);
      vel[i * 3] *= k; vel[i * 3 + 2] *= k; pos[i * 3] += vel[i * 3] * dt; pos[i * 3 + 1] += vel[i * 3 + 1] * dt; pos[i * 3 + 2] += vel[i * 3 + 2] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true; this.points.geometry.attributes.aLife.needsUpdate = true;
    if (sky) this.points.material.uniforms.uColor.value.setRGB(0.95, 0.97, 1).multiplyScalar(0.3 + 2.2 * sky.day);
  }
}
