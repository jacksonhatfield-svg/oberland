// Post-processing: ambient occlusion, aerial perspective with valley mist, bloom, exposure, tone curve and grade, anti-aliasing.
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, Effect, EffectAttribute, BloomEffect, SMAAEffect, SMAAPreset } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';
import { shared, ground } from './lighting.js';
import { SKY_GLSL } from './atmosphere.js';

// Replaces NaN / infinite pixels with black. The exponent bits are tested because GPU compilers may optimise isnan() away.
const FINITE_GLSL = 'vec3 finite(highp vec3 c) { return any(equal(floatBitsToUint(c) & 0x7f800000u, uvec3(0x7f800000u))) ? vec3(0.0) : c; }';

class AerialPerspective extends Effect {
  constructor(camera) {
    super('AerialPerspective', /* glsl */ `
      uniform mat4 uProjInv, uViewInv; uniform vec3 uCam, uSun, uGlow, uMistCol; uniform float uDensity, uMist, uMistTop, uExposure;
      ${FINITE_GLSL} ${SKY_GLSL}
      float path(float k) { return abs(k) < 1e-3 ? 1.0 : (1.0 - exp(-k)) / k; }
      void mainImage(const in vec4 rawColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
        vec3 col = finite(rawColor.rgb);
        vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); v /= v.w;
        vec3 ray = (uViewInv * v).xyz - uCam; float d = max(length(ray), 0.01); vec3 dir = ray / d; float mu = max(dot(dir, uSun), 0.0);
        if (depth < 1.0) {
          // haze thins with altitude (integrated along the ray) and takes the colour of the sky behind it, so ridges recede into the horizon
          float tau = uDensity * exp(-(uCam.y - 800.0) / 2600.0) * d * path(clamp(ray.y / 2600.0, -20.0, 20.0));
          vec3 ext = exp(-tau * vec3(0.42, 0.78, 1.55));
          vec3 air = skyColor(normalize(vec3(dir.x, max(dir.y, 0.0) * 0.5 + 0.055, dir.z))) + uGlow * (pow(mu, 10.0) * 0.08 + pow(mu, 80.0) * 0.12);
          col = col * ext + air * (1.0 - ext);
        }
        // morning and evening mist pooled on the valley floor
        if (uMist > 0.0) {
          float far = min(d, 30000.0), y0 = max(uCam.y - uMistTop, -300.0) / 55.0, dy = clamp(dir.y * far / 55.0, -60.0, 60.0);
          float m = uMist * exp(-max(y0, -3.0)) * far * path(dy); m = 1.0 - exp(-min(m, 6.0));
          col = mix(col, uMistCol + uGlow * pow(mu, 12.0) * 0.1, m * 0.9);
        }
        outputColor = vec4(col * uExposure, rawColor.a);
      }`, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map([
        ['uProjInv', new THREE.Uniform(camera.projectionMatrixInverse)], ['uViewInv', new THREE.Uniform(camera.matrixWorld)], ['uCam', new THREE.Uniform(camera.position)],
        ['uSun', new THREE.Uniform(new THREE.Vector3())], ['uGlow', new THREE.Uniform(new THREE.Color())], ['uMistCol', new THREE.Uniform(new THREE.Color())], ['uSkyLut', shared.uSkyLut],
        ['uDensity', new THREE.Uniform(0.00003)], ['uMist', new THREE.Uniform(0)], ['uMistTop', new THREE.Uniform(860)], ['uExposure', new THREE.Uniform(0.3)],
      ]),
    });
  }
}

/** AgX-style film curve (holds hue in bright snow and sun instead of clipping), then a small per-hour grade, vignette and dither. */
class Grade extends Effect {
  constructor() {
    super('Grade', /* glsl */ `
      uniform vec3 uShadow, uLight; uniform float uSat, uContrast;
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
        c = min(c * (1.0 + 0.2 * smoothstep(0.32, 0.75, dot(c, vec3(0.2126, 0.7152, 0.0722)))), vec3(1.0)); // the film curve alone leaves sunlit snow grey: open up the top
        vec2 q = (uv - 0.5) * vec2(1.0, 0.85); c *= 1.0 - smoothstep(0.12, 0.62, dot(q, q)) * 0.42;
        float n = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
        outputColor = vec4(max(c + n * (0.3 + sqrt(c)) / 200.0, 0.0), inputColor.a);
      }`, {
      uniforms: new Map([['uShadow', new THREE.Uniform(new THREE.Color(1, 1, 1))], ['uLight', new THREE.Uniform(new THREE.Color(1, 1, 1))], ['uSat', new THREE.Uniform(1.22)], ['uContrast', new THREE.Uniform(1.30)]]),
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
    this.composer.addPass(new EffectPass(camera, this.aerial, this.bloom, this.grade));
    this.setQuality(quality);
  }

  /** Turn ambient occlusion and edge smoothing on or off without a reload. `quality`: { ao: null | 'Low' | 'Medium' | ..., smaa } */
  setQuality(quality) {
    if (quality.ao && !this.ao) {
      this.ao = new N8AOPostPass(this.scene, this.camera, 1, 1);
      Object.assign(this.ao.configuration, { aoRadius: 2.2, distanceFalloff: 1.2, intensity: 2.0, halfRes: true, depthAwareUpsampling: true, screenSpaceRadius: false, color: new THREE.Color(0x05070c), gammaCorrection: false });
      this.composer.addPass(this.ao, 1);
    }
    if (this.ao) { this.ao.enabled = !!quality.ao; if (quality.ao) this.ao.setQualityMode(quality.ao); }
    if (quality.smaa && !this.smaa) { this.smaa = new EffectPass(this.camera, new SMAAEffect({ preset: SMAAPreset.HIGH })); this.composer.addPass(this.smaa); }
    if (this.smaa) this.smaa.enabled = !!quality.smaa;
    const last = this.composer.passes.filter((p) => p.enabled).at(-1); for (const p of this.composer.passes) p.renderToScreen = p === last;
  }

  setSky(sky) {
    const u = this.aerial.uniforms, g = this.grade.uniforms, { day, warm } = sky, dusk = warm * day, night = 1 - day, h = sky.hour;
    u.get('uSun').value.copy(sky.lightDir);
    u.get('uGlow').value.copy(sky.sun.color).multiplyScalar(sky.sun.intensity * (day * 0.9 + 0.1));
    u.get('uDensity').value = 0.000020 + 0.000014 * dusk;
    this.sky = sky;
    const b = (a, c, d, e) => THREE.MathUtils.smoothstep(h, a, c) * (1 - THREE.MathUtils.smoothstep(h, d, e)); // mist rises before dawn, burns off by mid-morning, and gathers again at dusk
    u.get('uMist').value = 0.0016 * b(3, 5.5, 7.4, 9.4) + 0.00035 * b(18.4, 20, 23, 24.5);
    const a = sky.uniforms.uCloudAmb.value, s = sky.uniforms.uCloudSun.value; u.get('uMistCol').value.setRGB(a.r * 1.3 + s.r * 0.12, a.g * 1.3 + s.g * 0.12, a.b * 1.3 + s.b * 0.12);
    g.get('uShadow').value.setRGB(1 - 0.02 * dusk - 0.05 * night, 1 - 0.015 * night, 1 + 0.03 * dusk + 0.05 * night); g.get('uLight').value.setRGB(1.0 + 0.05 * dusk, 1.003 - 0.004 * dusk, 1.02 - 0.085 * dusk);
    g.get('uSat').value = 1.22 + 0.16 * dusk - 0.12 * night;
  }

  setSize(w, h) { this.composer.setSize(w, h); }

  render(dt) {
    // Depth precision is set almost entirely by the near plane, so push it out as far as the nearest thing (the rider, or the ground) allows.
    if (this.sky) this.aerial.uniforms.get('uExposure').value = 0.56 * this.sky.exposure * this.sky.adapt;
    const c = this.camera, p = c.position, room = Math.min(p.distanceTo(shared.uFocus.value) * 0.16, (p.y - ground.height(p.x, p.z)) * 0.4, 3), near = Math.max(0.4, Math.round(room * 5) / 5);
    if (!c.userData.near && Math.abs(c.near - near) > 0.15) { c.near = near; c.updateProjectionMatrix(); }
    this.composer.render(dt);
  }
}
