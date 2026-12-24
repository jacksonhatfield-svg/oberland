// Moves the baked mountain shadows with the sun. The next pair of maps is marched a strip a frame into spare targets, then the
// visible maps fade towards them. Shadow heights change steadily with the sun, so a mix of two bakes is the shadow in between.
import * as THREE from 'three';

const STRIPS = 24;

export class LightMaps {
  constructor(terrain) {
    this.terrain = terrain; this.at = STRIPS; this.last = 0;
    const spare = (this.spare = (t) => new THREE.WebGLRenderTarget(t.width, t.height, { format: THREE.RGFormat, type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.NearestFilter, minFilter: THREE.NearestFilter }));
    this.maps = terrain.lightMaps.map((m) => ({ m, back: spare(m.target), front: spare(m.target), last: 0 }));
    this.mix = new THREE.ShaderMaterial({
      glslVersion: THREE.GLSL3, depthTest: false, depthWrite: false, uniforms: { tNext: { value: null }, tSky: { value: null } }, blending: THREE.CustomBlending, blendSrc: THREE.ConstantAlphaFactor, blendDst: THREE.OneMinusConstantAlphaFactor,
      vertexShader: 'void main(){ gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: 'precision highp float; uniform highp sampler2D tNext; uniform sampler2D tSky; out vec4 o; void main(){ ivec2 p = ivec2(gl_FragCoord.xy); o = vec4(texelFetch(tNext, p, 0).rg, texelFetch(tSky, p, 0).r, 1.0); }',
    });
    for (const p of this.maps) { this._blend(p, p.back); terrain.renderer.initRenderTarget(p.front); } // so that the first move of the sun finds its shader and its maps ready
  }
  _blend(p, target) { this.mix.uniforms.tNext.value = p.front.texture; this.mix.uniforms.tSky.value = p.m.skyTarget.texture; this.terrain._run(this.mix, target); }
  bakeNow(dir) { this.at = STRIPS; this.terrain.bakeLight(dir, true); for (const { m } of this.maps) m.target.scissorTest = false; } // the bake leaves it on its last strip, and no fade would reach the rest
  /** Copies of the visible maps, and the way back. */
  keep() { return this.maps.map(({ m }) => { const t = this.spare(m.target); this._copy(m.target, m, t); return t; }); }
  recall(kept) { this.at = STRIPS; this.maps.forEach(({ m }, i) => this._copy(kept[i], m, m.target)); }
  _copy(from, m, into) { const u = this.mix.uniforms; this.mix.blendAlpha = 1; u.tNext.value = from.texture; u.tSky.value = m.skyTarget.texture; this.terrain._run(this.mix, into); }
  begin(dir) { this.at = 0; for (const { m } of this.maps) m.uniforms.uSun.value.copy(dir); }
  /** March one more strip. True once the spare maps are complete. */
  strip() {
    if (this.at >= STRIPS) return true;
    for (const { m, back } of this.maps) { const a = Math.round(back.height * this.at / STRIPS), b = Math.round(back.height * (this.at + 1) / STRIPS); back.scissorTest = true; back.scissor.set(0, a, back.width, b - a); this.terrain._run(m.sunMat, back); }
    return ++this.at >= STRIPS;
  }
  swap() { for (const p of this.maps) { const f = p.front; p.front = p.back; p.back = f; p.last = 0; } this.turn = 0; }
  /** Bring the visible maps to `t` of the way from where the fade began. One map a frame, and only when it has moved enough to see. */
  fade(t) {
    const r = this.terrain.renderer, clear = r.autoClear, p = this.maps[this.turn]; r.autoClear = false; this.turn = 1 - this.turn;
    for (const q of t === 1 ? this.maps : [p]) {
      if (t < 1 && t - q.last < 0.03) continue;
      this.mix.blendAlpha = Math.min(1, (t - q.last) / Math.max(1 - q.last, 1e-4)); q.last = t; this._blend(q, q.m.target);
    }
    r.autoClear = clear;
  }
}
