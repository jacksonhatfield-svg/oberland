// Printed, painted and carved faces for signs, posters, skis and windows: two textures, a table of what lies where, and one material that reads both.
import * as THREE from 'three';
import { patchLit } from './lighting.js';
import { assetUrl } from './data.js';
import { atlases, rects } from './art-rects.js';

export { atlases, rects };

const pause = (ms) => new Promise((r) => setTimeout(r, ms));
async function getImage(path) {
  for (let k = 0; ; k++) {
    try {
      const res = await fetch(assetUrl(path)); if (!res.ok) throw new Error(`Could not load ${path} (${res.status})`);
      const url = URL.createObjectURL(await res.blob()), img = new Image();
      try { img.src = url; await img.decode(); return img; } finally { URL.revokeObjectURL(url); }
    } catch (err) { if (k >= 2) throw err; await pause(600 * (k + 1) ** 2); }
  }
}

const textures = atlases.map(() => { const t = new THREE.Texture(null); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; });
const maps = { uArt0: { value: textures[0] }, uArt1: { value: textures[1] } };
let loading = null;
/** Fetch the pictures once. Resolves to false when they cannot be had: signs are then blank, and the game still runs. */
export function loadArt() {
  return (loading ||= Promise.all(atlases.map(async (path, a) => { textures[a].image = await getImage(path); textures[a].needsUpdate = true; }))
    .then(() => true).catch((err) => { console.error(err); loading = null; for (const t of textures) if (!t.image) { const cv = document.createElement('canvas'), g = cv.getContext('2d'); cv.width = cv.height = 1; g.fillStyle = '#b0a084'; g.fillRect(0, 0, 1, 1); t.image = cv; t.needsUpdate = true; } return false; }));
}

const LIT = { display: 1, window: 2 }, NO_EDGE = 99;
/**
 * One geometry for any number of flat pictures, whichever texture they come from. Each panel is { name, x, y, z, yaw } with its centre at x, y, z and facing along yaw
 * (local +z), and optionally: w, h in metres (one alone keeps the proportions, neither takes the real size), pitch to lean it back, back: true for a second face behind,
 * glow 0 to 1 for a lamp above it at night, snow: false under a roof.
 */
export function artGeometry(panels) {
  const count = panels.reduce((n, p) => n + (p.back ? 2 : 1), 0), pos = new Float32Array(count * 12), nor = new Int8Array(count * 16), uv = new Float32Array(count * 16), more = new Float32Array(count * 8), index = new Uint16Array(count * 6);
  let f = 0;
  for (const { name, x, y, z, yaw = 0, pitch = 0, w: W, h: H, back, glow = 0, snow = true } of panels) {
    const r = rects[name]; if (!r) throw new Error(`No picture called ${name}`);
    const w = W ?? (H ? H * r.w / r.h : r.w), h = H ?? w * r.h / r.w, c = Math.cos(yaw), s = Math.sin(yaw), cp = Math.cos(pitch), sp = Math.sin(pitch), mode = r.a + 2 * (LIT[r.lit] || 0), edge = snow && !r.lit && h > 0.2;
    for (let side = 0; side < (back ? 2 : 1); side++, f++) {
      const flip = side ? -1 : 1, gap = side ? -0.004 : 0;
      for (let k = 0; k < 4; k++) {
        const i = k === 1 || k === 2 ? 1 : -1, j = k > 1 ? 1 : -1, v = f * 4 + k, across = i * flip * w / 2, up = j * h / 2, out = gap - up * sp;
        pos[v * 3] = x + across * c + out * s; pos[v * 3 + 1] = y + up * cp; pos[v * 3 + 2] = z - across * s + out * c;
        nor[v * 4] = flip * s * cp * 127; nor[v * 4 + 1] = flip * sp * 127; nor[v * 4 + 2] = flip * c * cp * 127;
        uv[v * 4] = i > 0 ? r.u1 : r.u0; uv[v * 4 + 1] = j > 0 ? r.v1 : r.v0; uv[v * 4 + 2] = mode; uv[v * 4 + 3] = glow; more[v * 2] = edge ? (1 - j) / 2 * Math.max(h, 0.8) : NO_EDGE; more[v * 2 + 1] = (1 - j) / 2 * h;
      }
      index.set([0, 1, 2, 0, 2, 3].map((k) => k + f * 4), f * 6);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true)); g.setAttribute('aArt', new THREE.BufferAttribute(uv, 4)); g.setAttribute('aEdge', new THREE.BufferAttribute(more, 2));
  g.setIndex(new THREE.BufferAttribute(index, 1)); g.computeBoundingSphere(); return g;
}

const FRAGMENT = /* glsl */ `
{
  float mode_ = floor( vArt.z + 0.5 ), lit_ = floor( mode_ * 0.5 ); vec2 dx_ = dFdx( vArt.xy ), dy_ = dFdy( vArt.xy );
  vec4 t_ = mod( mode_, 2.0 ) < 0.5 ? textureGrad( uArt0, vArt.xy, dx_, dy_ ) : textureGrad( uArt1, vArt.xy, dx_, dy_ );
  float far_ = max( dot( dx_, dx_ ), dot( dy_, dy_ ) ) * 4194304.0; t_.a = min( 1.0, t_.a * ( 1.0 + 0.12 * log2( max( far_, 1.0 ) ) ) ); // thin ironwork would fade out as it shrinks
  vec3 c_ = t_.rgb; artGlow = vec3( 0.0 ); artRough = 0.62;
  if ( lit_ > 1.5 ) { artGlow = c_ * c_ * ( 0.05 + 1.5 * uNight ); c_ *= 0.3; artRough = 0.14; }
  else if ( lit_ > 0.5 ) { artGlow = c_ * ( 0.35 + 0.25 * uNight ); artRough = 0.3; }
  else artGlow = c_ * vec3( 1.0, 0.72, 0.42 ) * vArt.w * uNight * 0.9 / ( 1.0 + 1.6 * vEdge.y * vEdge.y );
  float line_ = 0.008 + 0.05 * fbm( ( vWPos.xz + vWPos.zx * vec2( 0.31, - 0.27 ) ) * 3.1 ), px_ = max( fwidth( vEdge.x ), 0.002 );
  float snow_ = max( smoothstep( 0.45, 0.8, vWNrm.y ), 1.0 - smoothstep( line_ - px_, line_ + px_, vEdge.x ) ) * smoothstep( uSnowLine - 160.0, uSnowLine + 40.0, vWPos.y );
  if ( vEdge.x > 50.0 ) snow_ = 0.0;
  diffuseColor *= vec4( mix( c_, vec3( 0.88, 0.905, 0.94 ), snow_ ), t_.a ); artGlow *= 1.0 - snow_; artRough = mix( artRough, 0.65, snow_ );
}`;

/**
 * The material for artGeometry. Cut-out shapes have hard edges; blend: true softens them, for paint and lettering lying on a wall or a coach.
 * `extra` adds to the shader as in patchLit (key, uniforms, fragmentPars, fragmentEmissive), so a room can bring its own lamps.
 */
export function artMaterial({ blend = false, extra = {}, ...params } = {}) {
  const m = new THREE.MeshStandardMaterial({ roughness: 0.62, metalness: 0, ...(blend ? { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 } : { alphaTest: 0.5 }), ...params });
  return patchLit(m, {
    key: `art-${blend ? 'blend' : 'cut'}${extra.key ? `-${extra.key}` : ''}`, uniforms: { ...maps, ...extra.uniforms },
    vertexPars: 'attribute vec4 aArt; attribute vec2 aEdge; varying vec4 vArt; varying vec2 vEdge;', vertex: 'vArt = aArt; vEdge = aEdge;',
    fragmentPars: `uniform sampler2D uArt0, uArt1; varying vec4 vArt; varying vec2 vEdge; vec3 artGlow; float artRough; ${extra.fragmentPars || ''}`,
    fragmentColor: FRAGMENT, fragmentRough: 'roughnessFactor = artRough;', fragmentEmissive: `totalEmissiveRadiance += artGlow; ${extra.fragmentEmissive || ''}`,
  });
}

/** Panels, material and settings in one still mesh. */
export function artMesh(panels, options) {
  const mesh = new THREE.Mesh(artGeometry(panels), artMaterial(options)); mesh.receiveShadow = true; mesh.matrixAutoUpdate = false; return mesh;
}
