// What the camera on the helmet adds to the picture: a smeared lens that flares round anything bright, a little bend at the
// edges, darker corners and the brim of the helmet across the top. One extra pass over the finished picture, off outside caves.
import * as THREE from 'three';
import { Effect, EffectPass } from 'postprocessing';

class Lens extends Effect {
  constructor(noise) {
    super('CaveLens', /* glsl */ `
      uniform sampler2D uGrime; uniform float uDirt, uFog, uTight, uAspect;
      void mainUv(inout vec2 uv) { vec2 q = uv - 0.5; q.x *= uAspect; uv = 0.5 + (uv - 0.5) * (1.0 + 0.07 * (dot(q, q) - 0.25 - 0.25 * uAspect * uAspect)); } // a wide lens bows the edges
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = inputColor.rgb; vec2 q = uv - 0.5; q.x *= uAspect; float r2 = dot(q, q);
        // smears and specks on the glass, seen only where light shines through them: what is bright nearby bleeds into them
        vec4 g = texture2D(uGrime, uv * vec2(uAspect, 1.0) * 0.9), g2 = texture2D(uGrime, uv * vec2(uAspect, 1.0) * 2.7 + 0.31);
        float dirt = smoothstep(0.52, 0.9, g.r * 0.6 + g2.g * 0.4) * 0.7 + smoothstep(0.8, 0.97, g2.b) * 0.6;
        vec3 glow = vec3(0.0); for (int i = 0; i < 6; i++) { float a = float(i) * 1.0472 + g.a * 6.283; glow += texture2D(inputBuffer, uv + vec2(cos(a), sin(a) * uAspect) * (0.035 + 0.05 * g2.a)).rgb; }
        glow = max(glow / 6.0 - 0.18, 0.0); c += glow * dirt * uDirt;
        c += uFog * vec3(0.5, 0.52, 0.55) * smoothstep(0.1, 0.55, r2) * (0.6 + 0.4 * g.g) * (0.25 + dot(glow, vec3(0.6))); // breath on cold glass, at the edges
        c *= 1.0 - smoothstep(0.16, 0.75 - 0.25 * uTight, r2) * (0.55 + 0.3 * uTight); // corners fall away, more as the heart climbs
        c *= smoothstep(0.02, -0.03, uv.y - 1.0 + 0.09 * q.x * q.x); // the brim of the helmet
        outputColor = vec4(c, inputColor.a);
      }`, { uniforms: new Map([['uGrime', new THREE.Uniform(noise)], ['uDirt', new THREE.Uniform(0.8)], ['uFog', new THREE.Uniform(0)], ['uTight', new THREE.Uniform(0)], ['uAspect', new THREE.Uniform(1.6)]]) });
  }
}

/** Adds the lens to the game's finish, after its own grade. It stays in the chain, switched off, between visits. */
export function lensPass(post, camera, fbm) {
  if (!post.caveLens) { const pass = new EffectPass(camera, new Lens(fbm)); pass.enabled = false; post.composer.addPass(pass, post.composer.passes.indexOf(post.main) + 1); post.caveLens = pass; post._order(); }
  const pass = post.caveLens, u = pass.effects[0].uniforms;
  return { pass, set(name, v) { u.get(name).value = v; }, on(yes) { pass.enabled = yes; post._order(); } };
}
