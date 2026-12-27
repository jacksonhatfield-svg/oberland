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
      uniforms: { ...lamp, uEye: { value: new THREE.Vector3() }, uTime: { value: 0 }, uPx: { value: 800 }, uCold: { value: look.cold ?? 1 }, uOpen: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 aKind; uniform vec3 uEye; uniform float uTime, uPx, uCold, uOpen; varying vec4 vCol; varying float vKind;
        ${LAMP_GLSL}
        void main() {
          vec3 p = position; float kind = aKind.x, age = aKind.z; vKind = kind;
          if (kind < 0.5) { p += vec3(sin(uTime * 0.21 + aKind.y * 40.0), cos(uTime * 0.17 + aKind.w * 50.0), sin(uTime * 0.19 + aKind.y * 70.0)) * 0.06; p = uEye + mod(p - uEye + ${(BOX / 2).toFixed(1)}, ${BOX.toFixed(1)}) - ${(BOX / 2).toFixed(1)}; } // dust keeps to a box round the eye
          vec4 mv = viewMatrix * vec4(p, 1.0); vec3 l; float power = min(lamp(mv.xyz, l), 6.0), d = max(-mv.z, 0.02); // right under the lamp nothing may glare
          float size = kind < 0.5 ? 0.0028 + 0.004 * aKind.w : kind < 1.5 ? 0.05 + 0.3 * age : 0.012;
          float a = kind < 0.5 ? (0.5 + 0.5 * sin(uTime * (0.6 + aKind.y) + aKind.w * 30.0)) * smoothstep(0.06, 0.3, d) * 0.07
            : kind < 1.5 ? uCold * 0.0016 * smoothstep(0.0, 0.12, age) * (1.0 - smoothstep(0.5, 1.6, age)) * smoothstep(0.05, 0.2, d) : step(age, 3.0) * 0.5;
          vCol = vec4(uLampCol * power * a * min(1.0, 6.0 / uOpen), 1.0); // with the eye wide open in a big dark place, dust must not turn to stars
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

/**
 * Eyes. Far down a passage, when the beam passes over the right place, two points of light give it back: for a second or two,
 * at a distance where nothing can be made out, and never again from close to. `site.eyes` lists where: { in, s, u, up }.
 * Whatever they belong to is not drawn, because there is nothing there.
 */
export class Eyes {
  constructor(cave) {
    this.spots = (cave.site.eyes || []).map((e, i) => { const pass = cave.by[e.in] || cave.main, p = pass.point(e.s, e.u || 0, e.up ?? 0.5), q = pass.at(e.s); return { pass, at: new THREE.Vector3(p[0], p[1], p[2]), right: new THREE.Vector3(q.R[0], q.R[1], q.R[2]), on: 0, wait: 8 + i * 5, shown: 0, near: e.near ?? 7, far: e.far ?? 34 }; });
    const n = Math.max(1, this.spots.length) * 2; this.pos = new Float32Array(n * 3); this.lit = new Float32Array(n); this.seed = 7;
    const g = (this.geometry = new THREE.BufferGeometry()); g.setAttribute('position', (this.aPos = new THREE.BufferAttribute(this.pos, 3))); g.setAttribute('aLit', (this.aLit = new THREE.BufferAttribute(this.lit, 1)));
    this.material = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, uniforms: { uPx: { value: 800 }, uOpen: { value: 1 } },
      vertexShader: 'attribute float aLit; uniform float uPx; varying float vLit; void main() { vLit = aLit; vec4 mv = modelViewMatrix * vec4(position, 1.0); gl_PointSize = clamp(0.016 * uPx / max(-mv.z, 0.5), 1.6, 5.0); gl_Position = projectionMatrix * mv; }',
      // as bright on the screen whatever the eye has opened to: they are seen, not lit
      fragmentShader: 'uniform float uOpen; varying float vLit; void main() { vec2 q = gl_PointCoord - 0.5; float r = 1.0 - smoothstep(0.0, 0.25, dot(q, q)); gl_FragColor = vec4(vec3(0.5, 0.95, 0.62) * vLit * r * 0.55 / uOpen, 1.0); }',
    });
    this.points = new THREE.Points(g, this.material); this.points.frustumCulled = false; this.points.renderOrder = 6; this.dir = new THREE.Vector3(); this.to = new THREE.Vector3();
  }
  _rnd() { return ((this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0) / 4294967296); }
  /** `state`: { dread, lamp (0..1), speed, passage, open (the picture's exposure) }. Returns true in the frame a pair first shows. */
  update(dt, camera, height, state) {
    this.material.uniforms.uPx.value = height / (2 * Math.tan(camera.fov * Math.PI / 360)); this.material.uniforms.uOpen.value = Math.max(state.open, 0.05); camera.getWorldDirection(this.dir); let seen = false;
    this.spots.forEach((e, i) => {
      const d = this.to.copy(e.at).sub(camera.position).length(), facing = this.to.normalize().dot(this.dir), ok = e.pass === state.passage && d > e.near && d < e.far && state.lamp > 0.8 && state.dread > 0.3;
      if (e.on > 0) { e.on -= dt; e.shown += dt; if (!ok || d < e.near + 2) e.on = Math.min(e.on, 0.12); } // the nearer one comes, the sooner they are gone
      else if ((e.wait -= dt) <= 0 && ok && facing > 0.93 && this._rnd() < dt * 0.5 * state.dread) { e.on = 0.9 + this._rnd() * 1.8; e.shown = 0; e.wait = 50 + this._rnd() * 70; seen = true; }
      const blink = e.on > 0 && Math.abs(e.shown - 0.7) < 0.07 ? 0 : 1, a = e.on > 0 ? Math.min(1, e.shown * 6, e.on * 8) * blink : 0, k = i * 6;
      for (let j = 0; j < 2; j++) { const o = (j ? 0.034 : -0.034); this.pos[k + j * 3] = e.at.x + e.right.x * o; this.pos[k + j * 3 + 1] = e.at.y; this.pos[k + j * 3 + 2] = e.at.z + e.right.z * o; this.lit[i * 2 + j] = a; }
    });
    this.aPos.needsUpdate = true; this.aLit.needsUpdate = true; return seen;
  }
  dispose() { this.geometry.dispose(); this.material.dispose(); }
}

/**
 * Daylight coming down a hole in the roof, seen in the dust it falls through: a soft cone, brightest looked at from the side.
 * `site.beams`: { top: [x, y, z], foot: [x, y, z], r0, r1, col, power }.
 */
export function buildBeams(site) {
  const list = site.beams || []; if (!list.length) return null; const seg = 28, pos = [], axis = [], idx = [];
  for (const b of list) {
    const base = pos.length / 3;
    for (let r = 0; r < 2; r++) for (let i = 0; i <= seg; i++) { const a = i / seg * Math.PI * 2, rad = r ? b.r1 : b.r0, p = r ? b.foot : b.top; pos.push(p[0] + Math.cos(a) * rad, p[1], p[2] + Math.sin(a) * rad); axis.push(Math.cos(a), r, Math.sin(a), b.power ?? 0.5); }
    for (let i = 0; i < seg; i++) { const a = base + i, c = base + seg + 1 + i; idx.push(a, c, a + 1, a + 1, c, c + 1); }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3)); g.setAttribute('aSide', new THREE.BufferAttribute(new Float32Array(axis), 4)); g.setIndex(idx);
  const col = list[0].col || [0.9, 0.93, 1];
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uCol: { value: new THREE.Color().setRGB(col[0], col[1], col[2]) }, uOpen: { value: 1 }, uTime: { value: 0 } },
    vertexShader: 'attribute vec4 aSide; varying vec3 vN, vV; varying vec2 vAt; varying float vPow; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vN = vec3(aSide.x, 0.0, aSide.z); vV = cameraPosition - w.xyz; vAt = vec2(atan(aSide.z, aSide.x), aSide.y); vPow = aSide.w; gl_Position = projectionMatrix * viewMatrix * w; }',
    // a column of lit dust is thickest seen through its middle, and thins to nothing at its edge; it is as bright on the screen whatever the eye has opened to
    fragmentShader: 'uniform vec3 uCol; uniform float uOpen, uTime; varying vec3 vN, vV; varying vec2 vAt; varying float vPow; void main() { float through = abs(dot(normalize(vN), normalize(vec3(vV.x, 0.0, vV.z)))); float streak = 0.75 + 0.25 * sin(vAt.x * 9.0 + sin(vAt.x * 23.0) + uTime * 0.07); gl_FragColor = vec4(uCol * vPow * through * through * streak * mix(1.0, 0.45, vAt.y) * 0.5 / uOpen, 1.0); }',
  });
  const mesh = new THREE.Mesh(g, material); mesh.frustumCulled = false; mesh.renderOrder = 4; return mesh;
}
