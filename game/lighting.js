// Shared lighting hooks: every lit material samples a baked "lightmap" of terrain sun-shadow (R) and
// sky visibility (G) so that kilometre-long mountain shadows and valley ambient occlusion are consistent
// across terrain, trees, buildings and the player without rendering the whole valley into shadow maps.
import * as THREE from 'three';

export const shared = {
  uLightmap: { value: null },
  uWorldSize: { value: 8192 },
  uSnowLine: { value: 1560 },
  uTime: { value: 0 },
  uNoise: { value: null },
  uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3).normalize() },
  uNight: { value: 0 },
  uFocus: { value: new THREE.Vector3() },
};

let chunksPatched = false;
function patchChunks() {
  if (chunksPatched) return;
  chunksPatched = true;
  const C = THREE.ShaderChunk;
  C.lights_fragment_begin = C.lights_fragment_begin.replace(
    'getDirectionalLightInfo( directionalLight, directLight );',
    'getDirectionalLightInfo( directionalLight, directLight );\n#ifdef USE_SUNMAP\n\t\tdirectLight.color *= lmSun;\n#endif',
  );
  C.lights_fragment_maps += `
#if defined( USE_SUNMAP ) && defined( RE_IndirectDiffuse )
	irradiance *= lmSky; iblIrradiance *= lmSky;
#endif
#if defined( USE_SUNMAP ) && defined( RE_IndirectSpecular )
	radiance *= lmSky;
#endif
`;
}

export function makeNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  let s = 1234567;
  for (let i = 0; i < data.length; i++) { s = (s * 1664525 + 1013904223) >>> 0; data[i] = s >>> 24; }
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.needsUpdate = true;
  return t;
}

export const NOISE_GLSL = /* glsl */ `
uniform sampler2D uNoise;
float vnoise(vec2 p){ return texture2D(uNoise, p / 256.0).r; }
float fbm(vec2 p){ return vnoise(p) * 0.5 + vnoise(p * 2.03 + 17.3) * 0.25 + vnoise(p * 4.01 + 41.7) * 0.125 + texture2D(uNoise, p * 8.07 / 256.0).g * 0.125; }
`;

/**
 * Patch a MeshStandardMaterial so it receives the baked terrain shadow / sky visibility.
 * `extra` lets callers add their own vertex/fragment injections: { uniforms, vertexPars, vertex, fragmentPars, fragmentColor, fragmentNormal, fragmentRough, fragmentEmissive }.
 */
export function patchLit(material, extra = {}) {
  patchChunks();
  material.defines = { ...(material.defines || {}), USE_SUNMAP: '' };
  const key = extra.key || 'lit';
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, extra.uniforms || {});
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\nvarying vec3 vWNrm;\nuniform float uTime;\n${extra.vertexPars || ''}`)
      .replace('#include <begin_vertex>', `#include <begin_vertex>\n${extra.vertex || ''}`)
      .replace('#include <project_vertex>', `#include <project_vertex>
        { vec4 wp_ = vec4( transformed, 1.0 );
        #ifdef USE_INSTANCING
          wp_ = instanceMatrix * wp_;
        #endif
        vWPos = ( modelMatrix * wp_ ).xyz;
        vec3 wn_ = objectNormal;
        #ifdef USE_INSTANCING
          wn_ = mat3( instanceMatrix ) * wn_;
        #endif
        vWNrm = normalize( mat3( modelMatrix ) * wn_ ); ${extra.vertexAfter || ''} }`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>
        varying vec3 vWPos; varying vec3 vWNrm;
        uniform sampler2D uLightmap; uniform float uWorldSize; uniform float uSnowLine; uniform float uTime; uniform vec3 uSunDir; uniform float uNight;
        float lmSun = 1.0; float lmSky = 1.0;
        ${NOISE_GLSL}
        ${extra.fragmentPars || ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 lmUv = vWPos.xz / uWorldSize;
          if ( lmUv.x > 0.0 && lmUv.y > 0.0 && lmUv.x < 1.0 && lmUv.y < 1.0 ) { vec4 lm = texture2D( uLightmap, lmUv ); lmSun = lm.r; lmSky = 0.3 + 0.7 * lm.g; } }
        ${extra.fragmentColor || ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${extra.fragmentRough || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${extra.fragmentNormal || ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${extra.fragmentEmissive || ''}`);
  };
  return material;
}
