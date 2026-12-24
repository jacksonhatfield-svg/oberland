// Sheepskin: the same patches drawn in a dozen thin layers, each keeping only the curls that reach that high.
import * as THREE from 'three';
import { patchLit } from '../lighting.js';
import { glow, GLOW_GLSL } from './light.js';

const LAYERS = { low: 7, medium: 13, high: 18 };
/** `patches`: { pos, nor, uv, tone } as flat lists of a grid nu by nv, uv in metres. */
export class Fur {
  constructor(patches, lamps, home) {
    const pos = [], nor = [], uv = [], tone = [], idx = [], c = new THREE.Color();
    for (const p of patches) { const b = pos.length / 3, w = p.nu + 1; pos.push(...p.pos); nor.push(...p.nor); uv.push(...p.uv); c.set(p.tone); for (let i = 0; i < p.pos.length / 3; i++) tone.push(c.r, c.g, c.b); for (let j = 1; j <= p.nv; j++) for (let i = 1; i < w; i++) { const q = b + j * w + i; idx.push(q - w - 1, q - w, q, q - w - 1, q, q - 1); } }
    const g = (this.geometry = new THREE.InstancedBufferGeometry()), max = LAYERS.high; for (const [n, a, k] of [['position', pos, 3], ['normal', nor, 3], ['aWool', uv, 2], ['aTone', tone, 3]]) g.setAttribute(n, new THREE.Float32BufferAttribute(a, k)); g.setIndex(idx);
    g.setAttribute('aLayer', new THREE.InstancedBufferAttribute(new Float32Array(max).map((_, i) => i), 1)); this.layers = { value: LAYERS.medium }; this.want = LAYERS.medium; g.instanceCount = this.want;
    const mesh = (this.mesh = new THREE.Mesh(g, patchLit(new THREE.MeshStandardMaterial({ roughness: 1, metalness: 0 }), {
      key: 'fur', uniforms: { ...glow, uLamp: { value: lamps }, uLayers: this.layers }, vertexPars: 'attribute vec2 aWool; attribute vec3 aTone; attribute float aLayer; uniform float uLayers; varying vec3 vWool; varying vec3 vTone;',
      vertex: 'float t_ = ( aLayer + 0.6 ) / uLayers; vWool = vec3( aWool, t_ ); vTone = aTone; transformed += objectNormal * 0.026 * t_ + vec3( 0.0, - 0.010, 0.0 ) * t_ * t_ * ( 1.0 - abs( objectNormal.y ) );',
      fragmentPars: `varying vec3 vWool; varying vec3 vTone; ${GLOW_GLSL}`,
      fragmentColor: `vec2 w_ = vWool.xy; w_ += ( vec2( vnoise( w_ * 90.0 ), vnoise( w_ * 90.0 + 41.0 ) ) - 0.5 ) * 0.016; float curl_ = vnoise( w_ * 170.0 ), hair_ = vnoise( w_ * 620.0 + 9.0 ), lie_ = fbm( vWool.xy * 16.0 ), px_ = clamp( length( fwidth( vWool.xy ) ) * 330.0 - 0.25, 0.0, 1.0 );
        float tall_ = mix( curl_ * 0.72 + hair_ * 0.34, 0.62, px_ * 0.8 ) * ( 0.7 + 0.5 * lie_ ) + 0.1; if ( vWool.z > tall_ ) discard; float deep_ = clamp( vWool.z / max( tall_, 0.05 ), 0.0, 1.0 ); diffuseColor.rgb = vTone * mix( 0.26, 1.08, deep_ * deep_ * 0.6 + 0.4 * vWool.z ) * mix( vec3( 1.0, 0.86, 0.66 ), vec3( 1.0 ), deep_ ) * ( 0.86 + 0.26 * lie_ );`,
      fragmentEmissive: 'totalEmissiveRadiance += diffuseColor.rgb * lampLight( vWPos, unit( vWNrm ) );',
    }))); mesh.position.set(...home); mesh.updateMatrix(); mesh.matrixAutoUpdate = false; mesh.receiveShadow = true; mesh.name = 'fur';
  }
  setQuality(name) { this.want = LAYERS[name] || LAYERS.medium; }
  /** Fewer layers further off, none where a fleece is a few pixels. */
  update(d) { this.mesh.visible = d < 45; const n = d < 9 ? this.want : Math.max(5, Math.round(this.want * 0.5)); this.layers.value = this.geometry.instanceCount = n; }
}
