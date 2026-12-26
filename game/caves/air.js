// The air of a cave, which the lamp makes visible: dust hanging in the beam, breath that clouds in the cold and drifts off,
// drops falling from the roof. One set of points, lit by the same lamp as the rock.
import * as THREE from 'three';
import { LAMP_GLSL } from './rock.js';

const MOTES = 220, PUFFS = 40, DROPS = 24, N = MOTES + PUFFS + DROPS, BOX = 5;
const rnd = (() => { let s = 91173; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); })();

export class Air {
  constructor(lamp, look = {}) {
    const pos = (this.pos = new Float32Array(N * 3)), kind = new Float32Array(N * 4); this.vel = new Float32Array(N * 3); this.age = new Float32Array(N).fill(9); this.next = 0; this.nextDrop = 0;
    for (let i = 0; i < N; i++) { kind[i * 4] = i < MOTES ? 0 : i < MOTES + PUFFS ? 1 : 2; kind[i * 4 + 1] = rnd(); kind[i * 4 + 2] = 9; kind[i * 4 + 3] = rnd(); if (i < MOTES) { pos[i * 3] = rnd() * BOX; pos[i * 3 + 1] = rnd() * BOX; pos[i * 3 + 2] = rnd() * BOX; } else pos[i * 3 + 1] = -999; }
    const g = (this.geometry = new THREE.BufferGeometry()); g.setAttribute('position', (this.aPos = new THREE.BufferAttribute(pos, 3))); g.setAttribute('aKind', (this.aKind = new THREE.BufferAttribute(kind, 4)));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      uniforms: { ...lamp, uEye: { value: new THREE.Vector3() }, uTime: { value: 0 }, uPx: { value: 800 }, uCold: { value: look.cold ?? 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aKind; uniform vec3 uEye; uniform float uTime, uPx, uCold; varying vec4 vCol; varying float vKind;
        ${LAMP_GLSL}
        void main() {
          vec3 p = position; float kind = aKind.x, age = aKind.z; vKind = kind;
          if (kind < 0.5) { p += vec3(sin(uTime * 0.21 + aKind.y * 40.0), cos(uTime * 0.17 + aKind.w * 50.0), sin(uTime * 0.19 + aKind.y * 70.0)) * 0.06; p = uEye + mod(p - uEye + ${(BOX / 2).toFixed(1)}, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)}; } // dust keeps to a box round the eye
          vec4 mv = viewMatrix * vec4(p, 1.0); vec3 l; float power = min(lamp(mv.xyz, l), 6.0), d = max(-mv.z, 0.02); // right under the lamp nothing may glare
          float size = kind < 0.5 ? 0.0028 + 0.004 * aKind.w : kind < 1.5 ? 0.05 + 0.3 * age : 0.012;
          float a = kind < 0.5 ? (0.5 + 0.5 * sin(uTime * (0.6 + aKind.y) + aKind.w * 30.0)) * smoothstep(0.06, 0.3, d) * 0.07
            : kind < 1.5 ? uCold * 0.0016 * smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.5, 1.6, age)) * smoothstep(0.05, 0.2, d) : step(age, 3.0) * 0.5;
          vCol = vec4(uLampCol * power * a, 1.0);
          gl_PointSize = clamp(size * uPx / d, 1.0, 420.0); gl_Position = projectionMatrix * mv; if (age > 8.0 && kind > 0.5) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec4 vCol; varying float vKind;
        void main() { vec2 q = gl_PointCoord - 0.5; float r = dot(q, q) * 4.0; if (r > 1.0) discard; float f = vKind > 0.5 && vKind < 1.5 ? (1.0 - r) * (1.0 - r) : 1.0 - smoothstep(0.2, 1.0, r); gl_FragColor = vec4(vCol.rgb * f, 1.0); }`,
    });
    this.points = new THREE.Points(g, this.material); this.points.frustumCulled = false; this.points.renderOrder = 5;
  }
  /** A cloud of breath from the mouth: `from` is the eye, `dir` where the head points, `amount` 0..1. */
  breathe(from, dir, amount) {
    const i = MOTES + (this.next = (this.next + 1) % PUFFS), p = this.pos, v = this.vel;
    p[i * 3] = from.x + dir.x * 0.09 + (rnd() - 0.5) * 0.02; p[i * 3 + 1] = from.y + dir.y * 0.09 - 0.085; p[i * 3 + 2] = from.z + dir.z * 0.09 + (rnd() - 0.5) * 0.02;
    const sp = 0.25 + 0.5 * amount; v[i * 3] = dir.x * sp + (rnd() - 0.5) * 0.08; v[i * 3 + 1] = dir.y * sp - 0.03 + (rnd() - 0.5) * 0.06; v[i * 3 + 2] = dir.z * sp + (rnd() - 0.5) * 0.08; this.age[i] = 0;
  }
  /** A drop leaves the roof at `from` and falls `fall` metres. */
  drop(x, y, z) { const i = MOTES + PUFFS + (this.nextDrop = (this.nextDrop + 1) % DROPS); this.pos[i * 3] = x; this.pos[i * 3 + 1] = y; this.pos[i * 3 + 2] = z; this.vel[i * 3] = this.vel[i * 3 + 2] = 0; this.vel[i * 3 + 1] = -0.2; this.age[i] = 0; }
  update(dt, camera, height) {
    const p = this.pos, v = this.vel, k = this.aKind.array; this.material.uniforms.uEye.value.copy(camera.position); this.material.uniforms.uTime.value += dt; this.material.uniforms.uPx.value = height / (2 * Math.tan(camera.fov * Math.PI / 360));
    for (let i = MOTES; i < N; i++) {
      if (this.age[i] > 8) continue; this.age[i] += dt; const puff = i < MOTES + PUFFS;
      if (puff) { const drag = Math.exp(-2.2 * dt); v[i * 3] *= drag; v[i * 3 + 1] = v[i * 3 + 1] * drag + 0.05 * dt; v[i * 3 + 2] *= drag; if (this.age[i] > 1.7) this.age[i] = 9; } else { v[i * 3 + 1] -= 9.8 * dt; if (this.age[i] > 3) this.age[i] = 9; }
      p[i * 3] += v[i * 3] * dt; p[i * 3 + 1] += v[i * 3 + 1] * dt; p[i * 3 + 2] += v[i * 3 + 2] * dt; k[i * 4 + 2] = this.age[i];
    }
    this.aPos.needsUpdate = true; this.aKind.needsUpdate = true;
  }
  dispose() { this.geometry.dispose(); this.material.dispose(); }
}
