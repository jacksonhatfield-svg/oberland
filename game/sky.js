// Sun, moon, sky dome with clouds and stars, image-based ambient light and the near shadow map.
import * as THREE from 'three';
import { shared, NOISE_GLSL } from './lighting.js';
import { SKY_GLSL, LUT_W, LUT_H } from './atmosphere.js';
import { daylight, sunAt, moonAt, moonlit, lum } from './daylight.js';
import { LightMaps } from './lightmaps.js';

const { smoothstep, lerp, clamp } = THREE.MathUtils;
const LEAP = 0.45; // hours: anything further is a jump and happens at once, anything less glides
const STEP = { hour: 0.4, grey: 0.15 }; // the furthest one cross-fade may reach
// where each value sits in a look: everything about the light of one moment that can be cross-faded
const SUN = 0, DISC = 3, CLOUD = 6, AMB = 9, FLOOR = 12, TINT = 15, STARS = 18, NIGHT = 19, DAY = 20, WARM = 21, VIVID = 22, ENV = 23, EXPOSURE = 24, HOUR = 25, GREY = 26, LEVEL = 27, SIZE = 28;
const newLook = () => ({ v: new Float32Array(SIZE), lut: new Float32Array(LUT_W * LUT_H * 4) });

const DOME_VERT = 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4( mat3( modelViewMatrix ) * position, 1.0 ); gl_Position = p.xyww; }';
const DOME_FRAG = /* glsl */ `
  varying vec3 vDir; uniform vec3 uSunDir, uMoonDir, uDisc, uCloudSun, uCloudAmb; uniform vec2 uDrift; uniform float uTime, uStars, uCover, uVeil;
  ${NOISE_GLSL} ${SKY_GLSL}
  vec4 rnd(ivec2 p){ return texelFetch(uNoise, p & 255, 0); }
  void main(){
    vec3 d = normalize(vDir), col = skyColor(d); float up = max(d.y, 0.0), mu = dot(d, uSunDir);
    if (uStars > 0.001) {
      vec3 p = d * 95.0, c = floor(p); vec4 r = rnd(ivec2(int(c.x) + int(c.z) * 57, int(c.y) + int(c.z) * 131));
      float s = length(p - c - 0.25 - 0.5 * r.xyz), b = pow(r.w, 14.0) * 1.6 + 0.05;
      col += uStars * b * smoothstep(0.16, 0.02, s) * mix(vec3(1.0, 0.82, 0.62), vec3(0.72, 0.84, 1.0), r.x) * (0.8 + 0.2 * sin(uTime * (2.0 + 5.0 * r.y) + r.z * 40.0)) * smoothstep(0.0, 0.25, up);
      float band = dot(d, vec3(0.58, 0.36, -0.73)); float mw = texture2D(uFbm, d.xy * 0.21 + d.z * 0.13).b;
      col += uStars * vec3(0.030, 0.034, 0.048) * exp(-band * band * 22.0) * smoothstep(0.30, 0.75, mw) * smoothstep(0.0, 0.3, up);
      float m = dot(d, uMoonDir), disc = smoothstep(0.999905, 0.99994, m);
      float mare = texture2D(uFbm, (d.xy - uMoonDir.xy) * 5.0 + 0.3).g;
      col = mix(col, vec3(1.0, 0.97, 0.9) * (0.75 + 1.1 * mare), disc * uStars) + uStars * vec3(0.10, 0.12, 0.16) * pow(max(m, 0.0), 900.0);
    }
    col += uDisc * (smoothstep(0.99990, 0.99996, mu) + 0.004 * pow(max(mu, 0.0), 1500.0) + 0.0006 * pow(max(mu, 0.0), 120.0));
    // two decks: high streaks of ice cloud, and scattered fair-weather cumulus
    if (d.y > 0.004 && uVeil < 0.98) {
      vec2 p = d.xz / (d.y + 0.09), wind = vec2(uTime * 0.00022, uTime * 0.00009) + uDrift;
      float far = smoothstep(0.01, 0.16, d.y), sun = 0.35 + 0.65 * pow(max(mu, 0.0), 3.0);
      vec2 q = vec2(dot(p, vec2(0.80, 0.60)), dot(p, vec2(-0.60, 0.80)));
      float ci = texture2D(uFbm, q * vec2(0.022, 0.10) + wind * 0.6).g * texture2D(uFbm, q * vec2(0.05, 0.075) - wind * 0.3 + 0.4).b * 2.0;
      ci = smoothstep(0.46, 0.85, ci) * far * 0.45;
      col = mix(col, uCloudSun * (0.35 + 0.5 * sun) + uCloudAmb, ci);
      vec2 cu = p * 0.105 + wind; float n = texture2D(uFbm, cu).b, e = texture2D(uFbm, cu * 4.7 + 0.3 - wind * 2.0).g;
      float den = n + (e - 0.5) * 0.24 - (1.0 - uCover) + (0.5 - texture2D(uFbm, p * 0.02 + 0.7).g) * 0.35;
      float a = smoothstep(0.0, 0.11, den) * far;
      if (a > 0.002) {
        float toSun = texture2D(uFbm, cu + uSunDir.xz * 0.018 + 0.004).b + (e - 0.5) * 0.24 - (1.0 - uCover);
        float lit = clamp(0.62 - toSun * 1.6 + (den - toSun) * 3.0, 0.12, 1.0), rim = (1.0 - smoothstep(0.0, 0.09, den)) * pow(max(mu, 0.0), 8.0);
        vec3 c = uCloudSun * (lit * 0.85 + rim * 1.6) + uCloudAmb * (1.0 + 0.3 * e);
        col = mix(col, mix(col, c, 0.25 + 0.75 * far), a * 0.94);
      }
    }
    // a closed sheet of cloud: the sky table is already grey, this gives it folds
    if (uVeil > 0.0) {
      vec2 p = d.xz / (up + 0.16), w = uDrift * 1.6 + uTime * 0.0004; float n = texture2D(uFbm, p * 0.045 + w).b + (texture2D(uFbm, p * vec2(0.13, 0.21) + w * 2.0).g - 0.5) * 0.45;
      col = mix(col, skyColor(d) * (1.0 + (n - 0.5) * 1.1 * smoothstep(0.02, 0.3, up)), smoothstep(0.0, 0.9, uVeil + (n - 0.5) * 0.6 * (1.0 - uVeil)));
    }
    gl_FragColor = vec4(col, 1.0);
  }`;
// Ambient light: clouds and the far valley side whiten and fill what would otherwise be deep blue shade.
const ENV_FRAG = /* glsl */ `
  varying vec3 vDir; uniform vec3 uGround; uniform vec3 uTint; uniform float uVivid; ${SKY_GLSL}
  void main(){ vec3 d = normalize(vDir); vec3 s = skyColor(d); s = mix(vec3(dot(s, vec3(0.2126, 0.7152, 0.0722))), s, uVivid) * uTint; gl_FragColor = vec4(mix(uGround, s, smoothstep(-0.12, 0.10, d.y)), 1.0); }`;

export class SkySystem {
  constructor(scene, renderer, terrain) {
    this.scene = scene; this.renderer = renderer; this.terrain = terrain;
    this.sunDir = new THREE.Vector3(); this.moonDir = new THREE.Vector3(); this.lightDir = new THREE.Vector3(0, 1, 0);
    const table = () => { const t = new THREE.DataTexture(new Uint16Array(LUT_W * LUT_H * 4), LUT_W, LUT_H, THREE.RGBAFormat, THREE.HalfFloatType); t.wrapS = THREE.RepeatWrapping; t.magFilter = t.minFilter = THREE.LinearFilter; return t; };
    this.lutTex = table(); this.envLut = table();
    shared.uSkyLut.value = this.lutTex;

    const dome = (fragmentShader, uniforms) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ vertexShader: DOME_VERT, fragmentShader, uniforms, side: THREE.BackSide, depthWrite: false })); m.frustumCulled = false; return m; };
    this.uniforms = {
      uSkyLut: shared.uSkyLut, uFbm: shared.uFbm, uNoise: shared.uNoise, uTime: { value: 0 }, uSunDir: { value: this.sunDir }, uMoonDir: { value: this.moonDir },
      uDisc: { value: new THREE.Color() }, uCloudSun: { value: new THREE.Color() }, uCloudAmb: { value: new THREE.Color() }, uStars: { value: 0 }, uCover: { value: 0.44 }, uVeil: { value: 0 }, uDrift: { value: new THREE.Vector2() },
    };
    this.sky = dome(DOME_FRAG, this.uniforms); this.sky.renderOrder = 10; scene.add(this.sky); // after the ground, so hidden sky is never shaded

    this.sun = new THREE.DirectionalLight(0xffffff, 13);
    this.sun.castShadow = true;
    const c = this.sun.shadow.camera; c.near = 1; c.far = 900;
    this.setShadowQuality(2048, 90);
    scene.add(this.sun, this.sun.target);

    this.envUniforms = { uSkyLut: { value: this.envLut }, uGround: { value: new THREE.Color() }, uVivid: { value: 0.55 }, uTint: { value: new THREE.Color() } };
    this.envScene = new THREE.Scene(); this.envScene.add(dome(ENV_FRAG, this.envUniforms)); this.pmrem = new THREE.PMREMGenerator(renderer); this.envTarget = null;
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._up = new THREE.Vector3(0, 1, 0);
    this.adapt = 1; this._tick = 0; this._target = 1; this._last = new THREE.Vector3(1e9, 0, 0);
    this.deck = { top: 1400, base: 1080, density: 0, billow: 80, x: 0, z: 0 }; this.murk = 0; // valley cloud and falling snow, set by the weather and drawn by the post-processing
    this.maps = new LightMaps(terrain); this.look = this.to = this.next = null; this.pair = [newLook(), newLook()]; this._ahead = new THREE.Vector3(); this.grey = 0; this.version = this.envVersion = 0; this.level = 1; this.period = 0.4; this._asked = -1e9; this._still = 0;
    this.setHour(10.75);
  }

  setShadowQuality(size, extent) {
    const s = this.sun.shadow, c = s.camera;
    s.mapSize.set(size, size); s.map?.dispose(); s.map = null;
    c.left = c.bottom = -extent; c.right = c.top = extent; c.updateProjectionMatrix();
    s.bias = -0.00012; s.normalBias = Math.max(0.03, (2 * extent / size) * 0.7); // both in step with the size of a shadow texel, so feet stay attached to their shadow
  }
  /** Apply a quality preset ({ shadow, shadowExtent }) without a reload. */
  setQuality(q) { this.setShadowQuality(q.shadow, q.shadowExtent); }

  /** Redraw everything that lives only on the graphics card, after a lost context has come back. */
  rebuildEnvironment() {
    this.pmrem = new THREE.PMREMGenerator(this.renderer); this.envTarget = null;
    this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    this.terrain.rebuild(); this._jump();
  }

  /** Ask for a time of day. A small step glides there without holding up a frame; a jump, or `now`, is applied at once. `hour` is the time asked for, `shown` the time in the sky. */
  setHour(hour, now = false) {
    hour = ((hour % 24) + 24) % 24; const was = this.hour, t = performance.now(), since = (t - this._asked) / 1000; this.hour = hour; this._asked = t;
    if (now || !this.look || Math.abs(hour - was) >= LEAP || Math.abs(hour - this.shown) > 3) return this._jump();
    this.period = Math.abs(hour - was) < 0.05 ? clamp(since, 0.4, 6) : 0.4; // a running clock asks every few seconds: take that long to get there
  }
  /** How far the sky is closed by cloud, 0..1. */
  setGrey(grey, now = false) { this.grey = grey; if (now && Math.abs(grey - this.look.v[GREY]) > 0.002) this._jump(); }

  _jump() {
    this.plan = { hour: this.hour, grey: this.grey }; this.next = this.to = null; this.light = daylight(this.hour);
    this._compose(this.light, this.grey, this.look ||= newLook()); this._direct(this.hour); this.maps.bakeNow(this.lightDir); this._environment(this.look); this._show(); this._last?.set(1e9, 0, 0); // and the eye with it: a new hour is not a cloud passing
  }

  /** Set the light now on screen aside, baked mountain shadows included. `recall` brings it back within a frame, `forget` frees the memory (about 20 MB). */
  keep() { return { hour: this.hour, grey: this.grey, light: this.light, maps: this.maps.keep() }; }
  recall(k) {
    this.plan = { hour: (this.hour = k.hour), grey: (this.grey = k.grey) }; this.next = this.to = null; this._compose((this.light = k.light), k.grey, this.look); this._direct(k.hour); this.maps.recall(k.maps); this._environment(this.look); this._show();
    this._last.set(1e9, 0, 0); // the eye is used to it already
  }
  forget(k) { for (const t of k.maps) t.dispose(); }

  /** The moving light. A moment ahead is prepared in small pieces: the sky in a worker, the mountain shadows a strip a frame. Then the picture fades over to it. */
  _advance(dt) {
    if (dt === 0) { if (++this._still > 3 && (this.hour !== this.plan.hour || this.grey !== this.plan.grey)) this._jump(); return; } // paused, with a setting being changed
    this._still = 0;
    if (this.to) {
      const t = (this.t = Math.min(1, this.t + dt / this.to.period)), { a, b, moved } = this.to, o = this.look;
      for (let i = 0; i < SIZE; i++) o.v[i] = a.v[i] + (b.v[i] - a.v[i]) * t; for (let i = 0; i < o.lut.length; i++) o.lut[i] = a.lut[i] + (b.lut[i] - a.lut[i]) * t;
      if (moved) this.maps.fade(t); this._show(); if (t === 1) this.to = null;
    }
    const p = this.plan, n = this.next;
    if (!n) {
      const reach = clamp(Math.abs(this.hour - p.hour) * 0.6, STEP.hour, 0.8), dh = clamp(this.hour - p.hour, -reach, reach), dg = clamp(this.grey - p.grey, -STEP.grey, STEP.grey), moved = Math.abs(dh) > 1e-4; if (!moved && (Math.abs(dg) < 0.01 && (this.grey !== 0 && this.grey !== 1 || !dg))) return;
      this.plan = { hour: p.hour + dh, grey: p.grey + dg }; this.next = { ...this.plan, moved, age: 0, light: moved ? null : this.light };
      if (moved) { this._ask(this.next); this._direct(this.plan.hour, this._ahead); this.maps.begin(this._ahead); }
      return;
    }
    n.age += dt; const ready = (!n.moved || this.maps.strip()) && n.light; if (!ready || this.to) return;
    const [a, b] = this.pair; a.v.set(this.look.v); a.lut.set(this.look.lut); this._compose((this.light = n.light), n.grey, b);
    this._environment(b); a.v[LEVEL] = this.level; this.level = b.v[LEVEL]; if (n.moved) this.maps.swap();
    this.to = { a, b, moved: n.moved, period: n.moved ? Math.max(this.period, Math.min(n.age, 2)) : 0.5 }; this.t = 0; this.next = null;
  }
  _ask(n) {
    if (this.worker === undefined) {
      try { this.worker = new Worker(new URL('./daylight.worker.js', import.meta.url), { type: 'module' }); this.worker.onerror = () => { this.worker = null; if (this.next && !this.next.light) this.next.light = daylight(this.next.hour); }; } catch { this.worker = null; }
      if (this.worker) this.worker.onmessage = ({ data }) => { if (this.next?.hour === data.hour) this.next.light = data; };
    }
    if (this.worker) this.worker.postMessage(n.hour); else n.light = daylight(n.hour);
  }

  /** From a clear hour to a look, closed in by cloud. Cloud takes the sun and hands a third of it back, evenly and without colour, from the whole sky. */
  _compose(d, grey, out) {
    const v = out.v, { irr, sun, night, glow } = d, k = 1 / Math.PI, up = d.up, dim = lerp(1, 0.03, smoothstep(grey, 0, 0.95)), warm = d.warm * (1 - 0.75 * grey), veil = irr.map((c, i) => c + 0.34 * sun[i] * Math.max(up, 0.12) * k), l = lum(veil), cast = [0.965, 1.0, 1.055];
    out.lut.set(d.lut); const e = [0, 0, 0]; for (let c = 0; c < 3; c++) { veil[c] = lerp(veil[c], l * cast[c], 0.86); e[c] = lerp(irr[c], veil[c], grey); v[SUN + c] = sun[c] * dim; v[DISC + c] = d.disc[c] * (1 - grey) ** 3; v[CLOUD + c] = d.cloud[c] * lerp(1, 0.12, grey); }
    if (grey > 0) for (let j = 0, o = 0; j < LUT_H; j++) { const el = (j / (LUT_H - 1)) ** 2 * Math.PI / 2, g = 0.74 + 0.39 * Math.sin(el); for (let i = 0; i < LUT_W; i++, o += 4) for (let c = 0; c < 3; c++) out.lut[o + c] = lerp(out.lut[o + c], veil[c] * g, grey); }
    const L = lum(e), direct = [v[SUN] * up, v[SUN + 1] * up, v[SUN + 2] * up], albedo = [0.36, 0.34, 0.30];
    for (let c = 0; c < 3; c++) { v[AMB + c] = lerp(e[c], L, 0.5) * 1.1; v[FLOOR + c] = (direct[c] * k * 0.45 + e[c]) * albedo[c]; }
    v[TINT] = 1.25 + 0.34 * glow * (1 - grey); v[TINT + 1] = 1.25 - 0.03 * glow * (1 - grey); v[TINT + 2] = 1.25 - 0.02 * glow * (1 - grey); // peaks in the last light throw a rose tint into the shade
    v[VIVID] = lerp(0.55 + 0.35 * glow, 0.9, grey); v[STARS] = d.stars * (1 - grey) ** 2; v[NIGHT] = night; v[DAY] = d.day; v[WARM] = warm; v[HOUR] = d.hour; v[GREY] = grey;
    v[ENV] = 2.0 + 2.2 * night + 0.7 * warm * (1 - night); // moonlit rock and the far, sunlit side of the valley both fill the shade
    v[LEVEL] = L * 1.25 + lum([v[FLOOR], v[FLOOR + 1], v[FLOOR + 2]]) * 0.5;
    v[EXPOSURE] = Math.pow(10 / clamp(Math.max(v[SUN], v[SUN + 1], v[SUN + 2]) * Math.max(up, 0.3) + Math.PI * L, 0.3, 10), 0.2) * (1 + 0.5 * night);
  }

  /** Ambient light for a look. The target is kept, so a moving clock allocates nothing. */
  _environment(look) {
    const u = this.envUniforms, v = look.v; u.uGround.value.fromArray(v, FLOOR); u.uTint.value.fromArray(v, TINT); u.uVivid.value = v[VIVID]; this._upload(this.envLut, look.lut);
    const allocate = this.pmrem._allocateTarget; if (allocate && this.envTarget) this.pmrem._allocateTarget = () => this.envTarget; else this.envTarget?.dispose();
    this.envTarget = this.pmrem.fromScene(this.envScene, 0, 0.1, 10); if (allocate) this.pmrem._allocateTarget = allocate;
    this.scene.environment = this.envTarget.texture; this.envVersion++; if (!this.to && !this.next) this.level = v[LEVEL];
  }
  _upload(texture, lut) { const a = texture.image.data; for (let i = 0; i < lut.length; i++) a[i] = THREE.DataUtils.toHalfFloat(Math.min(lut[i], 6e4)); texture.needsUpdate = true; }

  /** Sun, moon and shadow-casting light at an hour. */
  _direct(hour, light = this.lightDir) {
    const own = light === this.lightDir, sun = own ? this.sunDir : this._x, moon = own ? this.moonDir : this._y, alt = sunAt(hour, sun); moonAt(hour, moon); if (own) this.altitude = alt;
    light.copy(moonlit(alt) ? moon : sun); if (light.y < 0.02) { light.y = 0.02; light.normalize(); } // from the summits the horizon lies lower, so peaks keep the last light
  }

  /** Put the current look on screen. */
  _show() {
    const v = this.look.v, u = this.uniforms; this.shown = v[HOUR]; this._direct(this.shown); this._upload(this.lutTex, this.look.lut);
    this.day = v[DAY]; this.warm = v[WARM]; this.exposure = v[EXPOSURE]; this.cloud = v[GREY];
    const top = Math.max(v[SUN], v[SUN + 1], v[SUN + 2]); this.sun.intensity = top; if (top > 1e-6) this.sun.color.setRGB(v[SUN] / top, v[SUN + 1] / top, v[SUN + 2] / top);
    shared.uLightDir.value.copy(this.lightDir); shared.uLightCol.value.fromArray(v, SUN); shared.uSunDir.value.copy(this.sunDir); shared.uNight.value = 1 - this.day;
    u.uCloudSun.value.fromArray(v, CLOUD); u.uCloudAmb.value.fromArray(v, AMB); u.uDisc.value.fromArray(v, DISC); u.uStars.value = v[STARS]; u.uVeil.value = v[GREY];
    this.scene.environmentIntensity = v[ENV] * (v[LEVEL] / Math.max(this.level, 1e-6)); this.version++; // the ambient image is already the next one: hold its strength to the present
  }

  /** `solid`: the collision world, to tell whether a house or a tree stands between the rider and the light. */
  update(dt, focus, time, solid) {
    this._advance(dt); this.uniforms.uTime.value = time; shared.uFocus.value.copy(focus);
    // the eye opens up in the shade of a wall or on dark grass, and closes down on sunlit snow
    const jumped = this._last.distanceToSquared(focus) > 1e4; this._last.copy(focus);
    if (jumped || this._tick++ % 12 === 0) {
      const t = this.terrain, y = t.height(focus.x, focus.z), low = 1 - smoothstep(focus.y - y, 60, 500), head = this._x.copy(focus).setY(focus.y + 1.8), shade = solid && focus.y - y < 40 ? 1 - solid.segment(head, this._y.copy(head).addScaledVector(this.lightDir, 70), 0.1) : 0, open = this.cloud, sun = lerp(t.lit(focus, this.lightDir) * (shade > 0 ? 0.25 : 1), 1, open), snow = t.snowAt(focus.x, focus.z, y);
      const gx = (t.height(focus.x + 4, focus.z) - t.height(focus.x - 4, focus.z)) / 8, gz = (t.height(focus.x, focus.z + 4) - t.height(focus.x, focus.z - 4)) / 8, d = this.lightDir, glare = sun * (1 - open) * smoothstep((d.y - gx * d.x - gz * d.z) / Math.hypot(gx, 1, gz), 0.15, 0.7); // snow only dazzles where it faces the light
      this._target = lerp(1, lerp(1.7 + 0.9 * this.warm * (1 - snow), 1, sun), low) * lerp(lerp(1, 0.93, low), lerp(0.92 - 0.14 * this.warm, lerp(0.78, 0.68, this.warm), glare), snow);
    }
    this.adapt += (this._target - this.adapt) * (jumped ? 1 : 1 - Math.exp(-dt * 1.3));
    // keep the shadow box around the player, moving in whole texels across the light's own plane so edges do not crawl
    const c = this.sun.shadow.camera, texel = (c.right * 2) / this.sun.shadow.mapSize.x, d = this.lightDir, t = this.sun.target.position.copy(focus);
    const x = this._x.crossVectors(this._up, d).normalize(), y = this._y.crossVectors(d, x), a = t.dot(x), b = t.dot(y);
    t.addScaledVector(x, Math.round(a / texel) * texel - a).addScaledVector(y, Math.round(b / texel) * texel - b);
    this.sun.position.copy(t).addScaledVector(d, 450);
    this.sun.target.updateMatrixWorld();
  }
}
