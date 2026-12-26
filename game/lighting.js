// Shared lighting hooks: every lit material samples a baked "lightmap" holding the altitude above which the sun is
// visible (R), how soft that edge is (G) and how much open sky there is (B), so that kilometre-long mountain shadows and valley ambient occlusion are consistent
// across terrain, trees, buildings and the player without rendering the whole valley into shadow maps.
import * as THREE from 'three';

export const shared = {
  uLightmap: { value: null },
  uWorldSize: { value: 8192 },
  uSnowLine: { value: 1560 },
  uTime: { value: 0 },
  uNoise: { value: null },
  uFbm: { value: null }, // r: fine cloudy noise (64 cells per tile), g and b: broad (16 cells), a: ridged (8 cells)
  uSunDir: { value: new THREE.Vector3(0.5, 0.6, 0.3).normalize() },
  uLightDir: { value: new THREE.Vector3(0.5, 0.6, 0.3).normalize() }, // sun by day, moon by night
  uLightCol: { value: new THREE.Color(1, 1, 1) },
  uSkyLut: { value: null },
  uRush: { value: new THREE.Vector4(0.5, 0.5, 0, 1.6) }, // very fast flight: where on the screen it heads, how far the edges smear, the picture's shape
  uRushFar: { value: 1e9 }, // metres from which on nothing smears: at a skier's speed the peaks and the clouds stand still
  uFocus: { value: new THREE.Vector3() }, // the rider, so foliage in front of the camera can fade out
  uNight: { value: 0 },
  uClouds: { value: new THREE.Vector4(0, 0, 0, 0.5) }, // shadows of passing cloud: strength (0: none), drift x and z, how much sun gets through
};
export const ground = { height: () => 0 }; // set by the terrain: height(x, z)
export const LM_BASE = 2300; // shadow heights are stored relative to this altitude, where half floats are most precise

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
uniform sampler2D uNoise, uFbm;
float vnoise(vec2 p){ return texture2D(uNoise, p / 256.0).r; } // one random value per unit, smoothed
float fbm(vec2 p){ return texture2D(uFbm, p / 64.0).r; }
vec3 unit(vec3 v){ return v * inversesqrt(max(dot(v, v), 1e-12)); } // normalize() that survives a zero vector
`;

/** Terrain light at a world position for hand-written shaders: x = direct sun or moon past the mountains (0..1), y = share of open sky. */
export const LIGHT_GLSL = /* glsl */ `
uniform sampler2D uLightmap; uniform float uWorldSize;
vec2 terrainLight(vec3 p){ vec4 lm = texture2D(uLightmap, clamp(p.xz / uWorldSize, 0.0, 1.0)); float soft = max(lm.g, 0.5);
  return vec2(smoothstep(-soft, soft, p.y - ${LM_BASE.toFixed(1)} + 1.2 - lm.r), 0.25 + 0.75 * lm.b); }
`;

/**
 * Patch a MeshStandardMaterial so it receives the baked terrain shadow / sky visibility.
 * `extra` lets callers add their own vertex/fragment injections: { uniforms, vertexPars, vertex, fragmentPars, fragmentColor, fragmentAlbedo, fragmentNormal, fragmentRough, fragmentEmissive }.
 * fragmentColor runs before vertex and instance colours are applied, fragmentAlbedo after them. `lightmap` replaces the shared map: { texture, origin, size }.
 */
export function patchLit(material, extra = {}) {
  patchChunks();
  if (material.transparent && material.side === THREE.DoubleSide) material.forceSinglePass = true; // three.js would draw glass and ropes twice
  material.defines = { ...(material.defines || {}), USE_SUNMAP: '' };
  const key = extra.key || 'lit', lm = extra.lightmap;
  const lmUniforms = lm ? { uLightmap: lm.texture, uWorldOrg: { value: lm.origin }, uWorldSize: { value: lm.size } } : { uWorldOrg: { value: 0 } };
  material.customProgramCacheKey = () => key;
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, shared, lmUniforms, extra.uniforms || {});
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
        uniform sampler2D uLightmap; uniform float uWorldSize, uWorldOrg, uSnowLine, uTime, uNight; uniform vec3 uSunDir, uLightDir, uLightCol, uFocus; uniform vec4 uClouds;
        float lmSun = 1.0; float lmSky = 1.0;
        ${NOISE_GLSL}
        ${extra.fragmentPars || ''}`)
      .replace('#include <map_fragment>', `#include <map_fragment>
        { vec2 lmUv = ( vWPos.xz - uWorldOrg ) / uWorldSize;
          if ( lmUv.x > 0.0 && lmUv.y > 0.0 && lmUv.x < 1.0 && lmUv.y < 1.0 ) { vec4 lm = texture2D( uLightmap, lmUv ); float soft = max( lm.g, 0.5 );
            lmSun = smoothstep( - soft, soft, vWPos.y - ${LM_BASE.toFixed(1)} + 1.2 - lm.r ); lmSky = 0.25 + 0.75 * lm.b; }
          if ( uClouds.x > 0.0 ) { vec2 c = ( vWPos.xz + uLightDir.xz / max( uLightDir.y, 0.15 ) * ( 3400.0 - vWPos.y ) ) / 17000.0 + uClouds.yz; float n = texture2D( uFbm, c ).b + ( texture2D( uFbm, c * 4.3 + 0.2 ).g - 0.5 ) * 0.22; lmSun *= 1.0 - uClouds.x * ( 1.0 - smoothstep( uClouds.w - 0.045, uClouds.w + 0.045, 1.0 - n ) ); } }
        ${extra.fragmentColor || ''}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${extra.fragmentAlbedo || ''}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${extra.fragmentRough || ''}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${extra.fragmentNormal || ''}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${extra.fragmentEmissive || ''}`);
  };
  return material;
}
