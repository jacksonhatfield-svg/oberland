// Sun, moon, sky dome with clouds and stars, image-based ambient light and the near shadow map.
import * as THREE from 'three';
import { shared, NOISE_GLSL } from './lighting.js';
import { addSky, skyIrradiance, transmittance, SKY_GLSL, LUT_W, LUT_H } from './atmosphere.js';

const LAT = 46.57 * Math.PI / 180, RAD = Math.PI / 180;
const SUN_POWER = 15; // sunlight above the atmosphere; everything else in the scene is relative to this
const WHITE = [0.955, 1.0, 1.085]; // the eye takes high-altitude midday sun as nearly neutral
const lum = (c) => c[0] * 0.2126 + c[1] * 0.7152 + c[2] * 0.0722;
const { smoothstep, lerp, clamp } = THREE.MathUtils;

const DOME_VERT = 'varying vec3 vDir; void main(){ vDir = position; vec4 p = projectionMatrix * vec4( mat3( modelViewMatrix ) * position, 1.0 ); gl_Position = p.xyww; }';
const DOME_FRAG = /* glsl */ `
  varying vec3 vDir; uniform vec3 uSunDir, uMoonDir, uDisc, uCloudSun, uCloudAmb; uniform float uTime, uStars, uCover;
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
    if (d.y > 0.004) {
      vec2 p = d.xz / (d.y + 0.09), wind = vec2(uTime * 0.00022, uTime * 0.00009);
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
    this.lut = new Float32Array(LUT_W * LUT_H * 4); this.lut16 = new Uint16Array(this.lut.length);
    this.lutTex = new THREE.DataTexture(this.lut16, LUT_W, LUT_H, THREE.RGBAFormat, THREE.HalfFloatType);
    this.lutTex.wrapS = THREE.RepeatWrapping; this.lutTex.magFilter = this.lutTex.minFilter = THREE.LinearFilter;
    shared.uSkyLut.value = this.lutTex;

    const dome = (fragmentShader, uniforms) => { const m = new THREE.Mesh(new THREE.SphereGeometry(1, 32, 16), new THREE.ShaderMaterial({ vertexShader: DOME_VERT, fragmentShader, uniforms, side: THREE.BackSide, depthWrite: false })); m.frustumCulled = false; return m; };
    this.uniforms = {
      uSkyLut: shared.uSkyLut, uFbm: shared.uFbm, uNoise: shared.uNoise, uTime: { value: 0 }, uSunDir: { value: this.sunDir }, uMoonDir: { value: this.moonDir },
      uDisc: { value: new THREE.Color() }, uCloudSun: { value: new THREE.Color() }, uCloudAmb: { value: new THREE.Color() }, uStars: { value: 0 }, uCover: { value: 0.44 },
    };
    this.sky = dome(DOME_FRAG, this.uniforms); this.sky.renderOrder = 10; scene.add(this.sky); // after the ground, so hidden sky is never shaded

    this.sun = new THREE.DirectionalLight(0xffffff, 13);
    this.sun.castShadow = true;
    const c = this.sun.shadow.camera; c.near = 1; c.far = 900;
    this.setShadowQuality(2048, 90);
    scene.add(this.sun, this.sun.target);

    this.envScene = new THREE.Scene(); this.envGround = new THREE.Color();
    this.envScene.add(dome(ENV_FRAG, { uSkyLut: shared.uSkyLut, uGround: { value: this.envGround }, uVivid: (this.envVivid = { value: 0.55 }), uTint: { value: (this.envTint = new THREE.Color()) } }));
    this.pmrem = new THREE.PMREMGenerator(renderer); this.envTarget = null;
    this._x = new THREE.Vector3(); this._y = new THREE.Vector3(); this._up = new THREE.Vector3(0, 1, 0);
    this.adapt = 1; this._tick = 0; this._target = 1; this._last = new THREE.Vector3(1e9, 0, 0);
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
    this.terrain.rebuild(); this.hour = -99; this.setHour(this.lastHour);
  }

  _direction(hour, noon, decl, out) {
    const H = (hour - noon) * 15 * RAD, alt = Math.asin(Math.sin(LAT) * Math.sin(decl) + Math.cos(LAT) * Math.cos(decl) * Math.cos(H));
    const az = Math.atan2(-Math.sin(H), Math.tan(decl) * Math.cos(LAT) - Math.sin(LAT) * Math.cos(H)); // from north, clockwise; world is +x east, -z north
    out.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt)).normalize();
    return alt;
  }

  setHour(hour) {
    const prev = this.hour ?? -99; this.hour = this.lastHour = ((hour % 24) + 24) % 24;
    const alt = (this.altitude = this._direction(this.hour, 12.4, 4 * RAD, this.sunDir)), deg = alt / RAD; // early spring; local solar noon is about 12:25
    const moonAlt = this._direction(this.hour, 0.6, 12 * RAD, this.moonDir);
    this.day = smoothstep(alt, -0.10, 0.06); this.warm = 1 - smoothstep(alt, 0.0, 0.42);
    const night = smoothstep(-deg, 3.5, 9), moon = 0.62 * night * smoothstep(moonAlt, 0.02, 0.2);

    // Real light drops a thousandfold through dusk. The eye adapts; here part of that is built into the light itself, the rest is exposure.
    const T = transmittance(2.8, this.sunDir.y, [0, 0, 0]), sky = this.lut; sky.fill(0);
    if (deg > -12) addSky(sky, this.sunDir, SUN_POWER);
    const irr = skyIrradiance(sky), physical = lum(T) * SUN_POWER * Math.max(this.sunDir.y, 0.3) + Math.PI * lum(irr);
    const wanted = deg > 6 ? 0 : lerp(0.30, 2.8, smoothstep(deg, -3.5, 7)) * smoothstep(deg, -11, -5);
    const boost = clamp(wanted / Math.max(physical, 1e-6), deg > -4 ? 1 : 0, 900);
    const fill = Math.max(boost, Math.min(900, lerp(0.3, 0.5, smoothstep(deg, -6, 1)) * smoothstep(deg, -11, -5) / Math.max(Math.PI * lum(irr), 1e-6))); // with the sun on the horizon the valley lies in shade, so the sky alone must carry it
    // after sunset ozone turns everything but the glow low in the west deep blue
    const dusk = smoothstep(-deg, -1, 4.5), hs = Math.hypot(this.sunDir.x, this.sunDir.z) || 1;
    for (let j = 0, o = 0; j < LUT_H; j++) for (let i = 0; i < LUT_W; i++, o += 4) {
      const az = (i + 0.5) / LUT_W * 2 * Math.PI, west = Math.max(0, (Math.sin(az) * this.sunDir.x + Math.cos(az) * this.sunDir.z) / hs) ** 2 * (1 - smoothstep(j / (LUT_H - 1), 0.15, 0.55)), k = dusk * (1 - west * 0.85), l = sky[o] * 0.2126 + sky[o + 1] * 0.7152 + sky[o + 2] * 0.0722;
      sky[o] = lerp(sky[o], l * 0.62, k) * fill; sky[o + 1] = lerp(sky[o + 1], l * 0.95, k) * fill; sky[o + 2] = lerp(sky[o + 2], l * 2.3, k) * fill;
    }
    if (moon > 0) addSky(sky, this.moonDir, moon * 1.5);
    for (let i = 0; i < sky.length; i += 4) { sky[i] += 0.0062 * night; sky[i + 1] += 0.0098 * night; sky[i + 2] += 0.0185 * night; }
    for (let i = 0; i < sky.length; i++) this.lut16[i] = THREE.DataUtils.toHalfFloat(Math.min(sky[i], 6e4));
    this.lutTex.needsUpdate = true; skyIrradiance(sky, irr);

    // the one shadow-casting light is the sun, then after dusk the moon
    const useMoon = deg < -4, dir = useMoon ? this.moonDir : this.sunDir;
    this.lightDir.copy(dir); if (this.lightDir.y < 0.02) { this.lightDir.y = 0.02; this.lightDir.normalize(); } // from the summits the horizon lies lower, so peaks keep the last light
    const peak = lum(T), rgb = useMoon ? [0.60, 0.76, 1.0] : T.map((v, i) => lerp(v, peak, 0.16) * WHITE[i]), top = Math.max(...rgb, 1e-5);
    this.sun.color.setRGB(rgb[0] / top, rgb[1] / top, rgb[2] / top);
    this.sun.intensity = useMoon ? moon : SUN_POWER * boost * top;
    shared.uLightDir.value.copy(this.lightDir); shared.uLightCol.value.copy(this.sun.color).multiplyScalar(this.sun.intensity);
    shared.uSunDir.value.copy(this.sunDir); shared.uNight.value = 1 - this.day;

    const direct = this.sun.intensity * Math.max(this.lightDir.y, 0), k = 1 / Math.PI;
    this.envGround.setRGB((this.sun.color.r * direct * k * 0.45 + irr[0]) * 0.36, (this.sun.color.g * direct * k * 0.45 + irr[1]) * 0.34, (this.sun.color.b * direct * k * 0.45 + irr[2]) * 0.30);
    const ct = transmittance(6, Math.max(this.sunDir.y, -0.03), [0, 0, 0]).map((v) => v * SUN_POWER * boost * k * smoothstep(deg, -5.5, 0.5)), u = this.uniforms;
    u.uCloudSun.value.setRGB(lerp(ct[0], lum(ct), 0.2) + moon * 0.10, lerp(ct[1], lum(ct), 0.2) + moon * 0.13, lerp(ct[2], lum(ct), 0.2) + moon * 0.17);
    const grey = lum(irr); u.uCloudAmb.value.setRGB(lerp(irr[0], grey, 0.5) * 1.1, lerp(irr[1], grey, 0.5) * 1.1, lerp(irr[2], grey, 0.5) * 1.1);
    u.uDisc.value.setRGB(T[0], T[1], T[2]).multiplyScalar(260 * Math.min(boost, 2)); u.uStars.value = smoothstep(-deg, 5, 11);
    this.haze = lum(irr); this.exposure = Math.pow(10 / clamp(this.sun.intensity * Math.max(this.lightDir.y, 0.3) + Math.PI * lum(irr), 0.3, 10), 0.2) * (1 + 0.5 * night);

    const glow = this.warm * smoothstep(deg, -6, 0); this.envVivid.value = 0.55 + 0.35 * glow; this.envTint.setRGB(1.25 + 0.34 * glow, 1.25 - 0.03 * glow, 1.25 - 0.02 * glow); // peaks in the last light throw a rose tint into the shade
    this.envTarget?.dispose();
    this.envTarget = this.pmrem.fromScene(this.envScene, 0, 0.1, 10);
    this.scene.environment = this.envTarget.texture; this.scene.environmentIntensity = 2.0 + 2.2 * night + 0.7 * this.warm * (1 - night); // moonlit rock and the far, sunlit side of the valley both fill the shade
    const step = Math.abs(this.hour - prev); this.terrain.bakeLight(this.lightDir, Math.min(step, 24 - step) > 0.25);
  }

  /** `solid`: the collision world, to tell whether a house or a tree stands between the rider and the light. */
  update(dt, focus, time, solid) {
    this.uniforms.uTime.value = time; shared.uFocus.value.copy(focus);
    // the eye opens up in the shade of a wall or on dark grass, and closes down on sunlit snow
    const jumped = this._last.distanceToSquared(focus) > 1e4; this._last.copy(focus);
    if (jumped || this._tick++ % 12 === 0) {
      const t = this.terrain, y = t.height(focus.x, focus.z), low = 1 - smoothstep(focus.y - y, 60, 500), head = this._x.copy(focus).setY(focus.y + 1.8), shade = solid && focus.y - y < 40 ? 1 - solid.segment(head, this._y.copy(head).addScaledVector(this.lightDir, 70), 0.1) : 0, sun = t.lit(focus, this.lightDir) * (shade > 0 ? 0.25 : 1), snow = t.snowAt(focus.x, focus.z, y);
      const gx = (t.height(focus.x + 4, focus.z) - t.height(focus.x - 4, focus.z)) / 8, gz = (t.height(focus.x, focus.z + 4) - t.height(focus.x, focus.z - 4)) / 8, d = this.lightDir, glare = sun * smoothstep((d.y - gx * d.x - gz * d.z) / Math.hypot(gx, 1, gz), 0.15, 0.7); // snow only dazzles where it faces the light
      this._target = lerp(1, lerp(1.7 + 0.9 * this.warm * (1 - snow), 1, sun), low) * lerp(lerp(1, 0.93, low), lerp(0.92 - 0.14 * this.warm, 0.68, glare), snow);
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
