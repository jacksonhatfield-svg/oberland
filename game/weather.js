// Weather: passing cloud, snowfall, a sea of cloud in the valley, and the wind that goes with each. It decides how much of everything
// there is and hands it on: the sky closes over, the post-processing draws the cloud, the ground shader the shadows of clouds.
import * as THREE from 'three';
import { shared } from './lighting.js';
import { snowLight } from './particles.js';
import { choice } from './settings.js';

const { lerp, smoothstep, clamp } = THREE.MathUtils;
// cover: scattered cloud; shade: strength of cloud shadows; grey: closed sky; murk: light lost per metre; fall: snowflakes; deck: cloud in the valley; wind in m/s
export const KINDS = {
  clear: { cover: 0.44, shade: 0, grey: 0, murk: 0, fall: 0, deck: 0, wind: 3 },
  changing: { cover: 0.60, shade: 0.86, grey: 0.10, murk: 0.000012, fall: 0, deck: 0, wind: 8 },
  snow: { cover: 0.70, shade: 0, grey: 1, murk: 0.00085, fall: 1, deck: 0, wind: 5 },
  fog: { cover: 0.36, shade: 0, grey: 0, murk: 0, fall: 0, deck: 1, wind: 2 },
};
const FIELDS = Object.keys(KINDS.clear), TURN = 60; // seconds for one kind to become another
const TOP = 1400, BASE = 1090, FRESH = 320; // metres: the valley cloud, and how far down new snow whitens the valley
const COUNT = 14000, SHUTTER = 0.02;

export class Weather {
  constructor(scene, world, sky, game) {
    this.world = world; this.sky = sky; this.game = game; this.now = { ...KINDS.clear }; this.from = { ...KINDS.clear }; this.t = 1; this.kind = 'clear'; this.fresh = 0; this.time = 0; this.share = 1; this.shelter = 0; this.tick = 0;
    this.drift = new THREE.Vector3(); this.fall = new THREE.Vector3(); this.was = new THREE.Vector3(1e9, 0, 0); world.wind = { x: 0, z: 0, speed: 0 }; world.weather = this;
    const { terrain } = world, bare = terrain.snowAt.bind(terrain); terrain.snowAt = (x, z, y) => bare(x, z, y + this.fresh); // new snow rides like snow
    scene.add((this.flakes = this._flakes()));
    game.events.on('setting', (s) => { if (s.name === 'weather') this.set(s.value, true); });
    this.set(choice(game.settings?.get('weather'), Object.keys(KINDS), 'clear'), true);
  }

  /** Change the weather over about a minute, or at once with `now`. */
  set(kind, now = false) {
    if (!KINDS[kind]) return; const changed = kind !== this.kind; this.kind = kind; Object.assign(this.from, this.now); this.t = now ? 1 : changed ? 0 : this.t;
    if (now) { Object.assign(this.now, KINDS[kind]); this.fresh = kind === 'snow' ? FRESH : 0; this.leap = true; }
    if (changed) this.game.events.emit('weather', { kind });
  }
  setQuality(q) { this.share = q.treeFar < 2000 ? 0.45 : 1; }

  update(dt, time, view, camera) {
    const { now, sky, world, drift } = this, cam = camera.position; this.time += dt;
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / TURN); const k = smoothstep(this.t, 0, 1), to = KINDS[this.kind]; for (const f of FIELDS) now[f] = lerp(this.from[f], to[f], k); }

    // wind: a steady direction that wanders, with gusts
    const T = this.time, gust = 1 + 0.32 * Math.sin(T * 0.31) * Math.sin(T * 0.13 + 1) + 0.16 * Math.sin(T * 1.1 + 2), way = 1.08 + 0.2 * Math.sin(T * 0.021) + 0.06 * Math.sin(T * 0.17), w = world.wind;
    w.speed = now.wind * gust; w.x = Math.sin(way) * w.speed; w.z = Math.cos(way) * w.speed; world.terrain.setWind?.(w);
    const p = this.game.player, pose = p?.vis?.pose; // under a wing or a canopy the air carries you a little
    if (dt > 0 && this.kind !== 'clear' && p && !p.onGround && !world.riding && (pose === 'wing' || pose === 'chute')) { const k = (pose === 'chute' ? 0.6 : 0.05) * dt; p.vel.x += w.x * k; p.vel.z += w.z * k; }

    // passing cloud: the drift is summed, so a change of wind never makes the sky jump
    const extra = Math.max(0, now.wind - 3) * dt, u = sky.uniforms; u.uCover.value = now.cover; u.uDrift.value.x -= w.x / Math.max(w.speed, 0.1) * extra * 0.00016; u.uDrift.value.y -= w.z / Math.max(w.speed, 0.1) * extra * 0.00016;
    const c = shared.uClouds.value; c.x = now.shade; c.w = now.cover - 0.05; c.y -= w.x * dt * 1.8 / 17000; c.z -= w.z * dt * 1.8 / 17000;

    // cloud in the valley fills from below. Dropping into it closes the sky; that happens while there is nothing else to see
    const d = sky.deck, fill = smoothstep(now.deck, 0, 1); d.density = 0.021 * smoothstep(now.deck, 0, 0.35); d.top = lerp(BASE + 30, TOP, fill); d.base = lerp(BASE - 190, BASE, fill); d.billow = lerp(30, 88, fill); d.x -= (w.x * 1.4 + 0.6) * dt / 6400; d.z -= w.z * 1.4 * dt / 6400;
    const under = smoothstep(now.deck, 0.1, 0.5) * (1 - smoothstep(cam.y, d.top - 170, d.top - 20)), jumped = this.leap || this.was.distanceToSquared(cam) > 3600; this.leap = false;
    sky.murk = now.murk; sky.setGrey(Math.round(Math.max(now.grey, under * 0.97) * 50) / 50, jumped);

    // new snow settles while it falls and goes again slowly
    this.fresh = clamp(this.fresh + (now.fall > 0.3 ? now.fall * 4 : -1.2) * dt, 0, FRESH); shared.uSnowLine.value = world.terrain.snowLine - this.fresh;
    this._fly(dt, camera, now.fall, w, jumped); this.was.copy(cam);
  }

  /** Flakes hang in the world, not on the lens: two boxes of them repeat around the camera, near and dense, wide and thin. */
  _fly(dt, camera, amount, w, jumped) {
    const f = this.flakes, u = f.material.uniforms, cam = camera.position; f.visible = amount > 0.01; if (!f.visible) return;
    this.fall.set(w.x, -1.25 - 0.1 * w.speed, w.z); this.drift.addScaledVector(this.fall, dt); f.geometry.instanceCount = Math.floor(COUNT * this.share * amount);
    const v = u.uVel.value; if (jumped || dt <= 0) v.copy(this.fall); else { v.subVectors(this.was, cam).multiplyScalar(1 / dt).add(this.fall); if (v.lengthSq() > 8100) v.setLength(90); }
    for (const [k, box] of [['uNear', 11], ['uWide', 44]]) for (const a of ['x', 'y', 'z']) { const q = (this.drift[a] - cam[a]) / box; u[k].value[a] = q - Math.floor(q); }
    if (this.tick++ % 8 === 0) { const r = this.world.riding, roof = this.world.collision?.roof?.(cam.x, cam.z, Infinity); this.covered = (r && r.kind !== 'chair') || roof > cam.y + 0.3; }
    this.shelter += ((this.covered ? 1 : 0) - this.shelter) * (jumped ? 1 : 1 - Math.exp(-6 * dt)); u.uShelter.value = this.shelter; u.uTime.value = this.time; snowLight(this.sky, u.uSun.value, u.uAmb.value);
  }

  _flakes() {
    const g = new THREE.InstancedBufferGeometry(), seed = new Float32Array(COUNT * 4); let s = 77; for (let i = 0; i < seed.length; i++) seed[i] = (s = (s * 16807) % 2147483647) / 2147483647;
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3)); g.setIndex([0, 1, 2, 0, 2, 3]); g.setAttribute('aSeed', new THREE.InstancedBufferAttribute(seed, 4)); g.instanceCount = 0;
    const size = new THREE.Vector2(), m = new THREE.Mesh(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.DoubleSide, uniforms: { uNear: { value: new THREE.Vector3() }, uWide: { value: new THREE.Vector3() }, uVel: { value: new THREE.Vector3() }, uScreen: { value: new THREE.Vector2(1, 1) }, uTime: { value: 0 }, uShelter: { value: 0 }, uSun: { value: new THREE.Color() }, uAmb: { value: new THREE.Color() } },
      vertexShader: /* glsl */ `
        attribute vec4 aSeed; uniform vec3 uNear, uWide, uVel; uniform vec2 uScreen; uniform float uTime, uShelter; varying vec3 vQ; varying float vTone;
        void main() {
          bool near = aSeed.w < 0.3; float box = near ? 11.0 : 44.0, k = fract(aSeed.w * 37.0), turn = uTime * (0.8 + 1.6 * k) + k * 40.0;
          vec3 q = (fract(aSeed.xyz + (near ? uNear : uWide)) - 0.5) * box + vec3(sin(turn), 0.4 * sin(turn * 1.7), cos(turn * 0.8)) * (0.10 + 0.14 * k);
          float d = length(q), show = 1.0 - smoothstep(box * 0.34, box * 0.5, d); show *= near ? 1.0 : smoothstep(3.0, 9.0, d); show *= 1.0 - uShelter * (1.0 - smoothstep(5.0, 9.0, d));
          vec4 a = viewMatrix * vec4(cameraPosition + q, 1.0), b = viewMatrix * vec4(cameraPosition + q - uVel * ${SHUTTER}, 1.0); float z = -a.z; b.z = min(b.z, -0.25);
          vec4 A = projectionMatrix * a, B = projectionMatrix * b; vec2 pa = A.xy / max(A.w, 0.05) * uScreen, pb = B.xy / max(B.w, 0.05) * uScreen, along = pa - pb; float len = length(along); along = len > 1e-3 ? along / len : vec2(0.0, 1.0);
          // a flake close to the lens is out of focus: larger and fainter. One smaller than a pixel keeps its size and fades instead
          float real = (near ? 0.007 : 0.012) + (near ? 0.010 : 0.018) * k * k, blur = 0.011 * smoothstep(2.4, 0.5, z), px = projectionMatrix[1][1] * uScreen.y * (real + blur) / max(z, 0.05), wide = clamp(px, 0.75, 26.0); len = min(len, 260.0) * 0.5;
          show *= min(1.0, px / 0.75) * pow(real / (real + blur), 1.3) * smoothstep(0.35, 0.9, z) * (2.0 * wide / (2.0 * wide + len) * 0.75 + 0.25);
          vec2 at = (pa + pb) * 0.5 + along * position.y * (len + wide) + vec2(-along.y, along.x) * position.x * wide; vQ = vec3(position.xy, clamp(show, 0.0, 1.0)); vTone = 0.75 + 0.5 * fract(k * 7.0);
          gl_Position = z < 0.3 || show < 0.004 ? vec4(0.0, 0.0, 2.0, 1.0) : vec4(at / uScreen * A.w, A.z, A.w);
        }`,
      fragmentShader: 'uniform vec3 uSun, uAmb; varying vec3 vQ; varying float vTone; void main(){ float r = max( 0.0, 1.0 - dot( vQ.xy, vQ.xy ) ), a = clamp( r * ( 1.6 - 0.6 * r ), 0.0, 1.0 ) * vQ.z; if ( a < 0.004 ) discard; gl_FragColor = vec4( ( uAmb * 1.35 + uSun * 0.35 ) * vTone, a ); }',
    }));
    m.frustumCulled = false; m.renderOrder = 7; m.visible = false;
    m.onBeforeRender = (renderer) => { const t = renderer.getRenderTarget(); if (t) size.set(t.width, t.height); else renderer.getDrawingBufferSize(size); m.material.uniforms.uScreen.value.copy(size).multiplyScalar(0.5); };
    return m;
  }
}
