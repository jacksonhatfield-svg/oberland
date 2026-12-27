// Post-processing: ambient occlusion, aerial perspective with valley mist, bloom, exposure, tone curve and grade, anti-aliasing.
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, Effect, EffectAttribute, BloomEffect, SMAAEffect, SMAAPreset } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { shared, ground, LM_BASE } from './lighting.js';
import { SKY_GLSL } from './atmosphere.js';
import { Film } from './photo.js';

// Replaces NaN / infinite pixels with black. The exponent bits are tested because GPU compilers may optimise isnan() away.
const FINITE_GLSL = 'vec3 finite(highp vec3 c) { return any(equal(floatBitsToUint(c) & 0x7f800000u, uvec3(0x7f800000u))) ? vec3(0.0) : c; }';

/**
 * A sea of cloud in the valley. Its top is a height field read from noise, its density a soft ramp below that, so the light lost along
 * a stretch of the ray has an exact answer once the height at both ends is known: five stretches are enough, and ground, trees and
 * peaks sink into it softly without any extra work. 8 texture reads, only while uDeck.z (density per metre) is above zero.
 */
const DECK_GLSL = /* glsl */ `
  uniform vec4 uDeck; uniform vec2 uDeckMove; uniform vec3 uDeckSun, uDeckAmb, uSunTo; uniform sampler2D uFbm, uLightmap; uniform float uWorldSize;
  const float SOFT = 46.0, FLOOR_SOFT = 90.0;
  // round heads with creases between them, lumps, and a fine crumble, all from one read
  float billow(vec2 p, float t) { vec4 n = textureLod(uFbm, p / 4600.0 + uDeckMove, clamp(log2(max(t, 1.0) * 0.0005), 0.0, 5.0)); return uDeck.x + uDeck.w * ((0.8 - n.a) * 2.3 - 0.42 + (n.b - 0.5) * 1.15 + (n.r - 0.5) * 0.34); }
  float ramp(float u) { return u <= 0.0 ? 0.0 : u < 1.0 ? 0.5 * u * u : u - 0.5; } // integral of clamp(u, 0, 1)
  float mean(float a, float b) { return abs(b - a) < 1e-3 ? clamp(0.5 * (a + b), 0.0, 1.0) : (ramp(b) - ramp(a)) / (b - a); }
  // colour in rgb, how much of what lies behind still shows in a, and in 'at' how far away the cloud seems to be
  vec4 deck(vec3 cam, vec3 dir, float far, out float at) {
    at = 0.0; float dy = abs(dir.y) < 1e-4 ? 1e-4 : dir.y, hi = uDeck.x + uDeck.w, a = (hi - cam.y) / dy, b = (uDeck.y - cam.y) / dy, t0 = max(min(a, b), 0.0), t1 = min(max(a, b), far); if (t1 <= t0) return vec4(0.0, 0.0, 0.0, 1.0);
    // the noise only matters near the top; below that the cloud is even
    float lo = (uDeck.x - uDeck.w - SOFT - cam.y) / dy, n0 = dy < 0.0 ? t0 : clamp(lo, t0, t1), n1 = dy < 0.0 ? clamp(lo, t0, t1) : t1, len = min(n1 - n0, 16000.0), trans = 1.0, w = 0.0, seen = 0.0, deep = 0.0;
    float s0 = dy < 0.0 ? n1 : t0, s1 = dy < 0.0 ? t1 : n0, under = max(s1 - s0, 0.0) * mean((cam.y + dy * s0 - uDeck.y) / FLOOR_SOFT, (cam.y + dy * s1 - uDeck.y) / FLOOR_SOFT) * uDeck.z;
    if (dy > 0.0) { float e = 1.0 - exp(-min(under, 30.0)); w = e; at = e * (s0 + min(0.7 / uDeck.z, s1 - s0)); deep = e * uDeck.w * 2.0; trans = 1.0 - e; }
    if (len > 0.5) {
      bool above = dy < 0.0 && n0 > 0.0; int last = above ? 5 : 4; // from above the first read is known: eight reads in all either way
      float t = n0, end = n0 + len, y = cam.y + dy * t, u0 = ((above ? uDeck.x : billow(cam.xz + dir.xz * t, t)) - y) / SOFT;
      for (int i = 1; i <= last; i++) { // step by the clearance above the cloud, then in short paces through its skin; the last stretch takes the rest
        float tn = i == last ? end : min(end, t + max(-u0 * SOFT / (abs(dy) + 0.4), 45.0 + 0.07 * t)), span = tn - t; vec2 q = cam.xz + dir.xz * tn; y = cam.y + dy * tn; float u1 = (billow(q, tn) - y) / SOFT;
        float tau = mean(u0, u1) * span * uDeck.z, e = trans * (1.0 - exp(-min(tau, 30.0))), start = u1 - u0 > 1e-3 ? clamp(-u0 / (u1 - u0), 0.0, 1.0) * span : 0.0; // where in this stretch the cloud begins
        at += e * (t + start + min(0.7 / uDeck.z, (span - start) * 0.5)); w += e; deep += e * max(0.5 * (u0 + u1), 0.0) * SOFT; trans *= exp(-min(tau, 30.0)); t = tn; u0 = u1;
      }
    }
    if (dy < 0.0) { float e = trans * (1.0 - exp(-min(under, 30.0))); at += e * (s0 + min(0.7 / uDeck.z, s1 - s0)); w += e; deep += e * uDeck.w * 2.0; trans *= exp(-min(under, 30.0)); }
    if (w < 1e-4) return vec4(0.0, 0.0, 0.0, 1.0);
    at /= w; deep /= w;
    // light at the place the eye settles on: sun past the mountains, then the billow's own slope towards it, then what the cloud above lets through
    vec3 p = cam + dir * at; vec2 toSun = uSunTo.xz / max(length(uSunTo.xz), 1e-3);
    float h = billow(p.xz, at), slope = (billow(p.xz + toSun * 90.0, at) - h) / 90.0, top = 1.0 - exp(-max(deep, 0.0) / 80.0);
    float facing = (uSunTo.y - slope * length(uSunTo.xz)) * inversesqrt(1.0 + slope * slope), lit = smoothstep(-0.28, 0.62, facing);
    vec2 q = p.xz / uWorldSize; vec4 lm = texture2D(uLightmap, clamp(q, 0.0, 1.0)); vec2 edge = smoothstep(vec2(-0.02), vec2(0.03), q) * smoothstep(vec2(1.02), vec2(0.97), q);
    float open = mix(1.0, smoothstep(-90.0, 90.0, max(p.y, h) - ${LM_BASE.toFixed(1)} - lm.r), edge.x * edge.y), mu = max(dot(dir, uSunTo), 0.0);
    float hollow = clamp(0.5 + (h - uDeck.x) / (1.6 * uDeck.w), 0.0, 1.0);
    vec3 c = uDeckAmb * mix(0.50, 1.12, hollow) * (1.0 - clamp(slope, -0.5, 0.5) * 0.45) * mix(1.0, 0.60, top) + uDeckSun * open * (lit * mix(0.62, 1.0, hollow) + 0.7 * pow(mu, 9.0)) * mix(1.0, 0.10, top);
    return vec4(c, trans);
  }`;

class AerialPerspective extends Effect {
  constructor(camera) {
    super('AerialPerspective', /* glsl */ `
      uniform mat4 uProjInv, uViewInv; uniform vec3 uCam, uSun, uGlow, uMistCol; uniform vec4 uRush; uniform float uRushFar, uDensity, uMist, uMistTop, uExposure, uMurk;
      ${FINITE_GLSL} ${SKY_GLSL} ${DECK_GLSL}
      float path(float k) { return abs(k) < 1e-3 ? 1.0 : (1.0 - exp(-k)) / k; }
      void mainImage(const in vec4 rawColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
        vec3 col = finite(rawColor.rgb);
        vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); v /= v.w;
        if (uRush.z > 0.0) { // at the speed of sound the edges of the picture stream away from where one is heading; the middle and the flyer stay sharp
          vec2 q = uv - uRush.xy; float s = uRush.z * smoothstep(0.17, 0.85, length(q * vec2(uRush.w, 1.0))) * smoothstep(6.0, 18.0, -v.z) * (1.0 - smoothstep(0.25, 1.0, -v.z / uRushFar));
          if (s > 0.002) { float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))); for (int i = 0; i < 7; i++) col += finite(textureLod(inputBuffer, clamp(uv - q * s * (float(i) + n) / 7.0, 0.0, 1.0), 0.0).rgb); col *= 0.125; }
        }
        vec3 ray = (uViewInv * v).xyz - uCam; float d = max(length(ray), 0.01); vec3 dir = ray / d; float mu = max(dot(dir, uSun), 0.0);
        vec3 air = vec3(0.0); float lift = uDensity * exp(-(uCam.y - 800.0) / 2600.0); bool sea = uDeck.z > 0.0;
        if (depth < 1.0 || sea) air = skyColor(normalize(vec3(dir.x, max(dir.y, 0.0) * 0.5 + 0.055, dir.z))) + uGlow * (pow(mu, 10.0) * 0.08 + pow(mu, 80.0) * 0.12);
        if (depth < 1.0) {
          // haze thins with altitude (integrated along the ray) and takes the colour of the sky behind it, so ridges recede into the horizon
          float tau = lift * d * path(clamp(ray.y / 2600.0, -20.0, 20.0));
          vec3 ext = exp(-tau * vec3(0.42, 0.78, 1.55) - uMurk * d);
          col = col * ext + air * (1.0 - ext);
        }
        // morning and evening mist pooled on the valley floor
        if (uMist > 0.0) {
          float far = min(d, 30000.0), y0 = max(uCam.y - uMistTop, -300.0) / 55.0, dy = clamp(dir.y * far / 55.0, -60.0, 60.0);
          float m = uMist * exp(-max(y0, -3.0)) * far * path(dy); m = 1.0 - exp(-min(m, 6.0));
          col = mix(col, uMistCol + uGlow * pow(mu, 12.0) * 0.1, m * 0.9);
        }
        if (sea) {
          float at; vec4 c = deck(uCam, dir, depth < 1.0 ? d : 60000.0, at);
          vec3 ext = exp(-lift * at * path(clamp(dir.y * at / 2600.0, -20.0, 20.0)) * vec3(0.42, 0.78, 1.55)); col = mix(c.rgb * ext + air * (1.0 - ext), col, c.a);
        }
        outputColor = vec4(col * uExposure, rawColor.a);
      }`, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map([
        ['uProjInv', new THREE.Uniform(camera.projectionMatrixInverse)], ['uViewInv', new THREE.Uniform(camera.matrixWorld)], ['uCam', new THREE.Uniform(camera.position)],
        ['uSun', new THREE.Uniform(new THREE.Vector3())], ['uGlow', new THREE.Uniform(new THREE.Color())], ['uMistCol', new THREE.Uniform(new THREE.Color())], ['uSkyLut', shared.uSkyLut], ['uRush', shared.uRush], ['uRushFar', shared.uRushFar],
        ['uDensity', new THREE.Uniform(0.00003)], ['uMist', new THREE.Uniform(0)], ['uMistTop', new THREE.Uniform(860)], ['uExposure', new THREE.Uniform(0.3)], ['uMurk', new THREE.Uniform(0)],
        ['uDeck', new THREE.Uniform(new THREE.Vector4(1400, 1080, 0, 80))], ['uDeckMove', new THREE.Uniform(new THREE.Vector2())], ['uDeckSun', new THREE.Uniform(new THREE.Vector3())], ['uDeckAmb', new THREE.Uniform(new THREE.Vector3())], ['uSunTo', new THREE.Uniform(new THREE.Vector3(0, 1, 0))],
        ['uFbm', shared.uFbm], ['uLightmap', shared.uLightmap], ['uWorldSize', shared.uWorldSize],
      ]),
    });
  }
}

/** AgX-style film curve (holds hue in bright snow and sun instead of clipping), then a small per-hour grade, vignette and dither. */
class Grade extends Effect {
  constructor() {
    super('Grade', /* glsl */ `
      uniform vec3 uShadow, uLight; uniform float uSat, uContrast, uTop; uniform vec4 uFrame; // the middle and the size of the picture, when it is less than the window
      const mat3 IN = mat3(0.856627153315983, 0.137318972929847, 0.11189821299995, 0.0951212405381588, 0.761241990602591, 0.0767994186031903, 0.0482516061458583, 0.101439036467562, 0.811302368396859);
      const mat3 OUT = mat3(1.1271005818144368, -0.1413297634984383, -0.14132976349843826, -0.11060664309660323, 1.157823702216272, -0.11060664309660294, -0.016493938717834573, -0.016493938717834257, 1.2519364065950405);
      const mat3 TO2020 = mat3(0.6274, 0.0691, 0.0164, 0.3293, 0.9195, 0.0880, 0.0433, 0.0113, 0.8956);
      const mat3 FROM2020 = mat3(1.6605, -0.1246, -0.0182, -0.5876, 1.1329, -0.1006, -0.0728, -0.0083, 1.1187);
      vec3 curve(vec3 x) { vec3 x2 = x * x, x4 = x2 * x2; return 15.5 * x4 * x2 - 40.14 * x4 * x + 31.96 * x4 - 6.868 * x2 * x + 0.4298 * x2 + 0.1191 * x - 0.00232; }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = IN * (TO2020 * max(inputColor.rgb, vec3(0.0)));
        c = curve(clamp((log2(max(c, vec3(1e-10))) + 12.47393) / 16.5, 0.0, 1.0));
        float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
        c = pow(max(c * mix(uShadow, uLight, smoothstep(0.0, 0.8, l)), vec3(0.0)), vec3(uContrast));
        l = dot(c, vec3(0.2126, 0.7152, 0.0722)); c = max(mix(vec3(l), c, uSat), vec3(0.0));
        c = max(FROM2020 * pow(max(OUT * c, vec3(0.0)), vec3(2.2)) * 1.05, vec3(0.0));
        c = min(c * (1.0 + uTop * smoothstep(0.32, 0.75, dot(c, vec3(0.2126, 0.7152, 0.0722)))), vec3(1.0)); // the film curve alone leaves sunlit snow grey: open up the top
        vec2 q = (uv - uFrame.xy) * uFrame.zw * vec2(1.0, 0.85); c *= 1.0 - smoothstep(0.12, 0.62, dot(q, q)) * 0.42;
        float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
        outputColor = vec4(max(c + n * (0.3 + sqrt(c)) / 200.0, 0.0), inputColor.a);
      }`, {
      uniforms: new Map([['uShadow', new THREE.Uniform(new THREE.Color(1, 1, 1))], ['uLight', new THREE.Uniform(new THREE.Color(1, 1, 1))], ['uSat', new THREE.Uniform(1.22)], ['uContrast', new THREE.Uniform(1.30)], ['uTop', new THREE.Uniform(0.2)], ['uFrame', new THREE.Uniform(new THREE.Vector4(0.5, 0.5, 1, 1))]]),
    });
  }
}

export class Post {
  constructor(renderer, scene, camera, quality) {
    this.scene = scene; this.camera = camera;
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    this.composer.addPass(new RenderPass(scene, camera));
    this.aerial = new AerialPerspective(camera);
    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 1.15, luminanceSmoothing: 0.5, intensity: 0.32, radius: 0.74 });
    // bloom blurs across the whole frame, so a single bad pixel must never reach it. It reads the scene before exposure is applied.
    const lum = this.bloom.luminancePass.fullscreenMaterial, read = 'vec4 texel=texture2D(inputBuffer,vUv);';
    if (!lum.fragmentShader.includes(read)) console.warn('Bloom input guard not applied: the postprocessing shader has changed');
    lum.fragmentShader = lum.fragmentShader.replace('void main()', `${FINITE_GLSL}\nuniform float uExposure;\nvoid main()`).replace(read, `${read}texel.rgb=min(finite(texel.rgb)*uExposure,vec3(40.0));`);
    lum.uniforms.uExposure = this.aerial.uniforms.get('uExposure');
    this.grade = new Grade();
    this.main = new EffectPass(camera, this.aerial, this.bloom, this.grade); this.film = new EffectPass(camera, new Film()); this.film.enabled = false; this.gain = 1;
    this.composer.addPass(this.main); this.composer.addPass(this.film);
    this.setQuality(quality);
  }

  /** Turn ambient occlusion and edge smoothing on or off without a reload. `quality`: { ao: null | 'Low' | 'Medium' | ..., smaa } */
  setQuality(quality) {
    if (this.composer.getRenderer().getContext().isContextLost()) return; // a pass cannot be added now; the game asks again once the card is back
    if (quality.ao && !this.ao) {
      this.ao = new N8AOPostPass(this.scene, this.camera, 1, 1);
      Object.assign(this.ao.configuration, { aoRadius: 2.2, distanceFalloff: 1.2, intensity: 2.0, halfRes: true, depthAwareUpsampling: true, screenSpaceRadius: false, color: new THREE.Color(0x05070c), gammaCorrection: false });
      this.composer.addPass(this.ao, 1);
    }
    if (this.ao) { this.ao.enabled = !!quality.ao; if (quality.ao) this.ao.setQualityMode(quality.ao); }
    if (quality.smaa && !this.smaa) { this.smaa = new EffectPass(this.camera, new SMAAEffect({ preset: SMAAPreset.HIGH })); this.composer.addPass(this.smaa); }
    if (this.smaa) this.smaa.enabled = !!quality.smaa;
    this._order();
  }
  _order() { const last = this.composer.passes.filter((p) => p.enabled).at(-1); for (const p of this.composer.passes) p.renderToScreen = p === last; }
  /** Photo mode: soft focus and film, and a vignette that belongs to the frame of the picture rather than the window. */
  photo(on) { shared.uRush.value.z = 0; this.film.enabled = on; this._order(); if (!on) this.frame(0.5, 0.5, 1, 1); }
  frame(x, y, w, h) { this.grade.uniforms.get('uFrame').value.set(x, y, w, h); }

  setSky(sky) {
    const u = this.aerial.uniforms, g = this.grade.uniforms, { day, warm } = sky, dusk = warm * day, night = 1 - day, h = sky.shown, noon = day * (1 - warm) * (1 - sky.cloud);
    u.get('uSun').value.copy(sky.lightDir);
    u.get('uGlow').value.copy(sky.sun.color).multiplyScalar(sky.sun.intensity * (day * 0.9 + 0.1));
    u.get('uDensity').value = 0.000020 + 0.000014 * dusk;
    this.sky = sky; this.version = sky.version;
    u.get('uSunTo').value.copy(sky.lightDir); u.get('uDeckSun').value.setFromColor(sky.sun.color).multiplyScalar(sky.sun.intensity * 0.27); { const c = sky.uniforms.uCloudAmb.value; u.get('uDeckAmb').value.set(c.r * 2.4, c.g * 2.4, c.b * 2.45); }
    const b = (a, c, d, e) => THREE.MathUtils.smoothstep(h, a, c) * (1 - THREE.MathUtils.smoothstep(h, d, e)); // mist rises before dawn, burns off by mid-morning, and gathers again at dusk
    u.get('uMist').value = (0.0016 * b(3, 5.5, 7.4, 9.4) + 0.00035 * b(18.4, 20, 23, 24.5)) * (1 - sky.cloud);
    const a = sky.uniforms.uCloudAmb.value, s = sky.uniforms.uCloudSun.value; u.get('uMistCol').value.setRGB(a.r * 1.3 + s.r * 0.12, a.g * 1.3 + s.g * 0.12, a.b * 1.3 + s.b * 0.12);
    // under a high sun: snow bright and a little warm, shade cool, and more between the two
    g.get('uShadow').value.setRGB(1 - 0.02 * dusk - 0.05 * night - 0.015 * noon, 1 - 0.015 * night, 1 + 0.03 * dusk + 0.05 * night + 0.05 * noon); g.get('uLight').value.setRGB(1.0 + 0.05 * dusk + 0.010 * noon, 1.003 - 0.004 * dusk, 1.02 - 0.085 * dusk - 0.025 * noon);
    g.get('uContrast').value = 1.30 + 0.08 * noon; g.get('uTop').value = 0.2 + 0.2 * noon; g.get('uSat').value = 1.22 + 0.16 * dusk - 0.12 * night;
  }

  setSize(w, h) { this.composer.setSize(w, h); }

  /** Have the shaders of the finish built while the valley is still going up. Resolves when they are ready. */
  compile() {
    const { composer, camera, bloom, smaa } = this, renderer = composer.getRenderer(), was = renderer.getRenderTarget(), jobs = [], blur = bloom.mipmapBlurPass, edges = smaa?.effects[0];
    const build = (pass, material = pass.fullscreenMaterial) => { const own = pass.fullscreenMaterial; pass.fullscreenMaterial = material; renderer.setRenderTarget(pass.renderToScreen ? null : composer.inputBuffer); jobs.push(renderer.compileAsync(pass.scene, camera)); pass.fullscreenMaterial = own; };
    for (const p of composer.passes) if (p.enabled && p.fullscreenMaterial) build(p);
    build(bloom.luminancePass); build(blur, blur.downsamplingMaterial); build(blur, blur.upsamplingMaterial); if (this.smaa?.enabled) { build(edges.edgeDetectionPass); build(edges.weightsPass); }
    renderer.setRenderTarget(was); return Promise.all(jobs);
  }

  render(dt) {
    // Depth precision is set almost entirely by the near plane, so push it out as far as the nearest thing (the rider, or the ground) allows.
    if (this.sky && this.sky.version !== this.version) this.setSky(this.sky);
    if (this.sky) { const u = this.aerial.uniforms, d = this.sky.deck; u.get('uMurk').value = this.sky.murk; u.get('uDeck').value.set(d.top, d.base, d.density, d.billow); u.get('uDeckMove').value.set(d.x, d.z); }
    if (this.sky) this.aerial.uniforms.get('uExposure').value = 0.56 * this.sky.exposure * this.sky.adapt * this.gain;
    const c = this.camera, p = c.position, room = Math.min(p.distanceTo(shared.uFocus.value) * 0.16, (p.y - ground.height(p.x, p.z)) * 0.4, 3), near = Math.max(0.4, Math.round(room * 5) / 5);
    if (!c.userData.near && Math.abs(c.near - near) > 0.15) { c.near = near; c.updateProjectionMatrix(); }
    this.composer.render(dt);
  }
}
