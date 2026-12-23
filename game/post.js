// Post-processing: ambient occlusion, aerial perspective (distance haze with sun in-scatter), bloom, tone mapping, AA.
import * as THREE from 'three';
import { EffectComposer, RenderPass, EffectPass, Effect, EffectAttribute, BloomEffect, ToneMappingEffect, ToneMappingMode, SMAAEffect, SMAAPreset, VignetteEffect, BlendFunction } from 'postprocessing';
import { N8AOPostPass } from 'n8ao';

// Replaces NaN / infinite pixels with black. The exponent bits are tested because GPU compilers may optimise isnan() away.
const FINITE_GLSL = 'vec3 finite(highp vec3 c) { return any(equal(floatBitsToUint(c) & 0x7f800000u, uvec3(0x7f800000u))) ? vec3(0.0) : c; }';

class AerialPerspective extends Effect {
  constructor(camera) {
    super('AerialPerspective', /* glsl */ `
      uniform mat4 uProjInv; uniform mat4 uViewInv; uniform vec3 uCam; uniform vec3 uSun; uniform vec3 uSunCol; uniform vec3 uSkyCol; uniform float uDensity; uniform float uExposure;
      ${FINITE_GLSL}
      void mainImage(const in vec4 rawColor, const in vec2 uv, const in float depth, out vec4 outputColor) {
        vec4 inputColor = vec4(finite(rawColor.rgb), rawColor.a);
        if (depth >= 1.0) { outputColor = vec4(inputColor.rgb * uExposure, inputColor.a); return; }
        vec4 v = uProjInv * vec4(uv * 2.0 - 1.0, depth * 2.0 - 1.0, 1.0); v /= v.w;
        vec3 w = (uViewInv * v).xyz; vec3 ray = w - uCam; float d = length(ray); vec3 dir = ray / d;
        // exponential-height haze, integrated analytically along the ray
        const float H = 1500.0; float a = uDensity * exp(-(uCam.y - 800.0) / H); float k = dir.y / H;
        float tau = a * d * (abs(k * d) < 1e-3 ? 1.0 : (1.0 - exp(-k * d)) / (k * d));
        vec3 ext = exp(-tau * vec3(0.55, 0.85, 1.45));
        float mu = max(dot(dir, uSun), 0.0);
        vec3 scatter = uSkyCol * (0.75 + 0.25 * mu * mu) + uSunCol * (pow(mu, 6.0) * 0.5 + pow(mu, 48.0) * 0.6);
        outputColor = vec4((inputColor.rgb * ext + scatter * (1.0 - ext)) * uExposure, inputColor.a);
      }`, {
      attributes: EffectAttribute.DEPTH,
      uniforms: new Map([
        ['uProjInv', new THREE.Uniform(new THREE.Matrix4())], ['uViewInv', new THREE.Uniform(new THREE.Matrix4())], ['uCam', new THREE.Uniform(new THREE.Vector3())],
        ['uSun', new THREE.Uniform(new THREE.Vector3())], ['uSunCol', new THREE.Uniform(new THREE.Color())], ['uSkyCol', new THREE.Uniform(new THREE.Color())],
        ['uDensity', new THREE.Uniform(0.00005)], ['uExposure', new THREE.Uniform(0.30)],
      ]),
    });
    this.cam = camera;
  }
  update() {
    this.uniforms.get('uProjInv').value.copy(this.cam.projectionMatrixInverse);
    this.uniforms.get('uViewInv').value.copy(this.cam.matrixWorld);
    this.uniforms.get('uCam').value.copy(this.cam.position);
  }
}

export class Post {
  constructor(renderer, scene, camera, quality) {
    this.composer = new EffectComposer(renderer, { frameBufferType: THREE.HalfFloatType, multisampling: 0 });
    this.composer.addPass(new RenderPass(scene, camera));
    if (quality.ao) {
      this.ao = new N8AOPostPass(scene, camera, 1, 1);
      Object.assign(this.ao.configuration, { aoRadius: 2.2, distanceFalloff: 1.2, intensity: 2.2, halfRes: true, depthAwareUpsampling: true, screenSpaceRadius: false, color: new THREE.Color(0x0a1020), gammaCorrection: false });
      this.ao.setQualityMode(quality.ao);
      this.composer.addPass(this.ao);
    }
    this.aerial = new AerialPerspective(camera);
    this.bloom = new BloomEffect({ mipmapBlur: true, luminanceThreshold: 6.5, luminanceSmoothing: 0.4, intensity: 0.16, radius: 0.72 });
    // bloom blurs across the whole frame, so a single bad pixel must never reach it
    const lum = this.bloom.luminancePass.fullscreenMaterial, read = 'vec4 texel=texture2D(inputBuffer,vUv);';
    if (!lum.fragmentShader.includes(read)) console.warn('Bloom input guard not applied: the postprocessing shader has changed');
    lum.fragmentShader = lum.fragmentShader.replace('void main()', `${FINITE_GLSL}\nvoid main()`).replace(read, `${read}texel.rgb=finite(texel.rgb);`);
    this.tone = new ToneMappingEffect({ mode: ToneMappingMode.ACES_FILMIC });
    this.vignette = new VignetteEffect({ darkness: 0.38, offset: 0.32 });
    const effects = [this.aerial, this.bloom, this.vignette, this.tone];
    this.composer.addPass(new EffectPass(camera, ...effects));
    if (quality.smaa) this.composer.addPass(new EffectPass(camera, new SMAAEffect({ preset: SMAAPreset.HIGH })));
  }
  setSky(sky) {
    const u = this.aerial.uniforms;
    u.get('uSun').value.copy(sky.sunDir);
    const day = sky.day, warm = sky.warm;
    u.get('uSkyCol').value.setRGB(0.30, 0.46, 0.80).multiplyScalar(0.22 + 0.68 * day).lerp(new THREE.Color(0.75, 0.5, 0.42).multiplyScalar(0.9 * day + 0.03), warm * 0.55);
    u.get('uSunCol').value.copy(sky.sun.color).multiplyScalar(sky.sun.intensity * 0.7);
    u.get('uExposure').value = 0.30 + 1.0 * (1 - day) * (1 - day);
    u.get('uDensity').value = 0.000016 + warm * 0.00002;
  }
  setSize(w, h) { this.composer.setSize(w, h); }
  render(dt) { this.composer.render(dt); }
}
