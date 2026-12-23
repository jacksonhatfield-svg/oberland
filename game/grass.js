// Blades of grass and a few spring flowers (a blade drawn as one small bloom among the tips) around the camera. The patch is a fixed grid that wraps as you move, so nothing is uploaded per frame.
import * as THREE from 'three';
import { shared, patchLit } from './lighting.js';
import { TURF_GLSL } from './terrain.js';

const GRID = 64, STEP = 0.31, AHEAD = 6.4; // tufts per side, metres between them, and how far in front of the lens the patch is centred
const BLADES = 8, BENT = 3; // the first few blades of a tuft curve, the rest are single triangles

export class Grass {
  constructor(terrain) {
    this.terrain = terrain;
    const pos = [], idx = [], g = new THREE.InstancedBufferGeometry(); let seed = 11; const R = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
    for (let b = 0; b < BLADES; b++) { // x: across the blade, y: height along it, z: which blade; the root offset and lean are derived in the shader
      const o = pos.length / 4, r = R();
      for (const [x, y] of b < BENT ? [[-1, 0], [1, 0], [-0.72, 0.5], [0.72, 0.5], [0, 1]] : [[-1, 0], [1, 0], [0, 1]]) pos.push(x, y, b, r);
      if (b < BENT) idx.push(o, o + 1, o + 2, o + 1, o + 3, o + 2, o + 2, o + 3, o + 4); else idx.push(o, o + 1, o + 2);
    }
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 4 < 3), 3)); g.setAttribute('aRand', new THREE.Float32BufferAttribute(pos.filter((_, i) => i % 4 === 3), 1));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(new Float32Array(pos.length / 4 * 3).map((_, i) => (i % 3 === 1 ? 1 : 0)), 3)); g.setIndex(idx);
    const cell = new Float32Array(GRID * GRID * 2); for (let i = 0; i < GRID * GRID; i++) { cell[i * 2] = i % GRID; cell[i * 2 + 1] = (i / GRID) | 0; }
    g.setAttribute('aCell', new THREE.InstancedBufferAttribute(cell, 2)); g.instanceCount = GRID * GRID;
    const u = terrain.uniforms; this.ahead = { value: new THREE.Vector2() }; this._dir = new THREE.Vector3();
    this.mesh = new THREE.Mesh(g, patchLit(new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), {
      key: 'grass', uniforms: { tHeight: u.tHeight, tNormal: u.tNormal, tAlbedo: u.tAlbedo, tLines: u.tLines, tCover: u.tCover, uTexel: u.uTexel, uN: u.uN, uAhead: this.ahead, uWind: terrain.wind, uFocus: shared.uFocus, uFbm: shared.uFbm, uNoise: shared.uNoise, uSnowLine: shared.uSnowLine },
      vertexPars: /* glsl */ `
        uniform highp sampler2D tHeight; uniform sampler2D tNormal, tAlbedo, tLines, tCover, uFbm, uNoise; uniform float uTexel, uN, uSnowLine; uniform vec3 uFocus, uWind; uniform vec2 uAhead;
        attribute vec2 aCell; attribute float aRand; varying vec4 vTint; ${TURF_GLSL}
        float hAt(vec2 w){ vec2 t = clamp(w / uTexel - 0.5, vec2(0.0), vec2(uN - 1.001)); ivec2 i = ivec2(t); vec2 f = t - vec2(i);
          return mix(mix(texelFetch(tHeight, i, 0).r, texelFetch(tHeight, i + ivec2(1,0), 0).r, f.x), mix(texelFetch(tHeight, i + ivec2(0,1), 0).r, texelFetch(tHeight, i + ivec2(1,1), 0).r, f.x), f.y); }`,
      vertex: /* glsl */ `
        { const float G = ${GRID.toFixed(1)}, S = ${STEP};
          vec2 mid = cameraPosition.xz + uAhead, c = floor(mid / S), id = aCell + G * floor((c - aCell) / G + 0.5);
          vec4 r = texelFetch(uNoise, ivec2(id) & 255, 0), r2 = texelFetch(uNoise, (ivec2(id) + ivec2(91, 37)) & 255, 0);
          vec2 w = (id + r.xy) * S, uvw = w / (uTexel * uN); float d = distance(w, cameraPosition.xz), y = hAt(w);
          vec3 alb = textureLod(tAlbedo, uvw, 0.0).rgb, li = textureLod(tLines, uvw, 0.0).rgb; vec4 nA = textureLod(uFbm, (w + y * vec2(0.73, -0.47)) / 4400.0, 0.0), nB = textureLod(uFbm, (w + y * vec2(0.73, -0.47)) / 410.0, 0.0);
          float lum = dot(alb, vec3(0.3, 0.55, 0.15)), green = max(0.3, smoothstep(0.03, 0.14, (alb.g - max(alb.r, alb.b)) / max(lum, 0.01)));
          vec2 e = textureLod(tNormal, uvw, 0.0).rg * 2.0 - 1.0; float up = 1.0 - (abs(e.x + e.y) + abs(e.x - e.y)) * 0.5;
          float grow = green * smoothstep(0.35, 0.10, max(max(li.r, li.g), li.b)) * (1.0 - 0.75 * smoothstep(0.15, 0.6, textureLod(tCover, uvw, 0.0).r)) * smoothstep(0.40, 0.55, up) * smoothstep(uSnowLine - 150.0, uSnowLine - 330.0, y);
          grow *= smoothstep(G * S * 0.49, G * S * 0.25, distance(w, mid)) * step(r.z, 0.52 + 0.75 * nB.g + 0.3 * grow);
          float h = (0.11 + 0.32 * r.w * nB.g) * grow, k = position.z, a = k * 2.399 + r2.x * 6.28, lean = 0.25 + 0.75 * aRand; vec2 dir = vec2(cos(a), sin(a)), side = vec2(-dir.y, dir.x);
          bool flower = k < 0.5 && r2.w > 0.970 - 0.035 * step(0.55, nB.b); if (flower) { h *= 1.12; lean *= 0.3; }
          vec2 wind = uWind.xy * (0.05 + min(uWind.z, 14.0) * 0.016 + (0.12 + min(uWind.z, 14.0) * 0.03) * sin(uTime * 1.7 + w.x * 0.35 + w.y * 0.22) * sin(uTime * 0.6 + w.y * 0.11));
          vec2 away = w - uFocus.xz; float push = smoothstep(1.1, 0.15, length(away)) * smoothstep(1.6, 0.4, abs(y - uFocus.y)); away /= max(length(away), 0.05);
          float tip = position.y; if (flower) tip = tip < 0.25 ? 0.84 : tip < 0.75 ? 0.94 : 1.0; vec2 bend = (dir * lean * 0.7 + wind) * tip * tip * h + away * push * tip * h * 1.4;
          float wide = (flower ? (tip > 0.9 ? 0.019 : 0.007) : 0.014) * step(0.01, grow) * (1.0 + d * 0.09); // a little wider with distance, so far blades do not flicker
          transformed = vec3(w.x, y - 0.015, w.y) + vec3(dir.x, 0.0, dir.y) * (0.02 + 0.23 * fract(aRand * 7.0 + r.x)) + vec3(side.x, 0.0, side.y) * position.x * wide + vec3(bend.x, tip * h * (1.0 - push * 0.7), bend.y);
          transformed.y += hAt(transformed.xz) - y;
          if (grow < 0.02) transformed = vec3(w.x, y - 5.0, w.y);
          vTint.a = 1.0 - smoothstep(4.0, 12.0, d);
          vTint.rgb = mix(vec3(lum), turfColor(nA, nB, y) * clamp(lum / 0.085, 0.45, 1.7), 0.92) * mix(mix(0.52, 1.42, tip), 1.16, smoothstep(6.0, 13.0, d)) * (0.84 + 0.36 * r.w); // far tufts melt into the turf
          objectNormal = normalize(vec3((e.x + e.y) * 0.5, max(up, 0.05), (e.x - e.y) * 0.5) + vec3(side.x, 0.0, side.y) * position.x * 0.5); vNormal = normalize(normalMatrix * objectNormal); // lit like the ground it grows from
          if (flower) vTint.rgb = r2.y > 0.6 ? vec3(0.75, 0.74, 0.68) : r2.y > 0.25 ? vec3(0.72, 0.50, 0.03) : vec3(0.36, 0.20, 0.55); }`,
      fragmentPars: 'varying vec4 vTint;', fragmentColor: 'diffuseColor.rgb = vTint.rgb;', fragmentNormal: 'normal = unit(vNormal);',
      fragmentEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * uLightCol * lmSun * 0.10 * vTint.a * smoothstep(0.0, 1.0, dot(unit(vWPos - cameraPosition), uLightDir));',
    }));
    this.mesh.frustumCulled = false; this.mesh.receiveShadow = true; this.mesh.matrixAutoUpdate = false;
  }

  update(camera) {
    const cam = camera.position, d = camera.getWorldDirection(this._dir); this.ahead.value.set(d.x * AHEAD, d.z * AHEAD);
    const y = this.terrain.height(cam.x, cam.z); this.mesh.visible = cam.y - y < 28 && y < this.terrain.snowLine - 100 && this.terrain.inside(cam.x, cam.z, 30);
  }
}
