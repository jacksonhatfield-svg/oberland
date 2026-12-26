// What the rider has on: one mesh holds every garment, and only the parts that are worn are drawn. The model stores cloth as shade and shares of three dyes
// (see tools/build_rider.mjs), so a change of outfit is a few numbers. The weave itself, too fine for the model's pictures, is a small tiling pattern made here.
import * as THREE from 'three';
import { patchLit } from './lighting.js';

const V = THREE.Vector3, clamp = THREE.MathUtils.clamp, damp = (rate, dt) => 1 - Math.exp(-rate * dt), step = (a, b, x) => { const t = clamp((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t); };
const SETS = ['top', 'legs', 'hat'];
let cloths = null; // the weave is the same on every rider in a room, so it is made once

/** One tile of each cloth, as slope (red, green) and shade (blue): jersey, rib, ripstop, canvas, plain, skin, leather. The order is the one the model was built with. */
function weave(N = 128) {
  let s = 9; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), lat = Float32Array.from({ length: 4096 }, rnd), T = Math.PI * 2, frac = (x) => x - Math.floor(x);
  const noise = (x, y, n) => { const X = Math.floor(x * n), Y = Math.floor(y * n), a = x * n - X, b = y * n - Y, p = a * a * (3 - 2 * a), q = b * b * (3 - 2 * b), at = (i, j) => lat[((((X + i) % n) * 57) ^ (((Y + j) % n) * 131) ^ (n * 7)) & 4095]; return (at(0, 0) * (1 - p) + at(1, 0) * p) * (1 - q) + (at(0, 1) * (1 - p) + at(1, 1) * p) * q; };
  const stitch = (x, y) => { const a = frac(x), e = frac(y + Math.abs(a - 0.5) * 1.1); return Math.sin(Math.PI * a) ** 0.6 * (0.45 + 0.55 * Math.sin(Math.PI * e)) * (1 - 0.6 * step(0.08, 0, Math.abs(a - 0.5))); };
  let pits = Array.from({ length: 90 }, () => [rnd(), rnd()]); const cells = (x, y) => { let a = 9, b = 9; for (const [u, v] of pits) { let p = Math.abs(x - u), q = Math.abs(y - v); p = Math.min(p, 1 - p); q = Math.min(q, 1 - q); const d = p * p + q * q; if (d < a) { b = a; a = d; } else if (d < b) b = d; } return Math.sqrt(b) - Math.sqrt(a); };
  const LAYERS = [
    [(x, y) => stitch(x * 14, y * 18) * 0.55 + noise(x, y, 32) * 0.3 + noise(x, y, 9) * 0.35, 0.02, 0.35],
    [(x, y) => Math.max(0, Math.sin(x * T * 9)) ** 0.5 + 0.25 * stitch(x * 18, y * 20), 0.03, 0.6],
    [(x, y) => 0.35 * Math.sin(x * T * 32) * Math.sin(y * T * 32) + 0.9 * Math.max(step(0.045, 0.012, Math.abs(frac(x * 4) - 0.5)), step(0.045, 0.012, Math.abs(frac(y * 4) - 0.5))) + 0.3 * noise(x, y, 6), 0.012, 0.18],
    [(x, y) => 0.6 * Math.sin((x * 22 + y * 22) * T) + 0.3 * noise(x, y, 40) + 0.4 * noise(x, y, 10), 0.014, 0.34],
    [() => 0, 0, 0], [(x, y) => -noise(x, y, 26) * 0.6 - noise(x, y, 52) * 0.4, 0.012, 0.08], [(x, y) => Math.min(0.09, cells(x, y)) * 11 + 0.2 * noise(x, y, 40), 0.016, 0.3],
  ];
  const d = new Uint8Array(N * N * 4 * LAYERS.length); LAYERS.forEach(([f, k, tone], l) => { const h = new Float32Array(N * N); let mean = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) mean += h[y * N + x] = f(x / N, y / N); mean /= N * N;
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const at = (i, j) => h[((y + j + N) % N) * N + (x + i + N) % N], o = (l * N * N + y * N + x) * 4; d[o] = clamp(128 - (at(1, 0) - at(-1, 0)) * k * N * 28, 0, 255); d[o + 1] = clamp(128 - (at(0, 1) - at(0, -1)) * k * N * 28, 0, 255); d[o + 2] = clamp(128 + (at(0, 0) - mean) * tone * 180, 0, 255); d[o + 3] = 255; } });
  const t = new THREE.DataArrayTexture(d, N, N, LAYERS.length); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.anisotropy = 4; t.needsUpdate = true; return t;
}

/** Every garment, skin and hair share one look: `extra` is what the character adds (lamplight). */
function material(src, dyes, tiles, extra, hair) {
  const m = new THREE.MeshStandardMaterial({ map: src.map, normalMap: src.normalMap, roughnessMap: src.roughnessMap, metalness: 0, ...(hair ? { alphaTest: 0.42, side: THREE.DoubleSide } : {}) });
  return patchLit(m, { ...extra, key: hair ? 'rider-hair' : 'rider', uniforms: { ...extra.uniforms, uDye: { value: dyes }, uWeave: { value: tiles } }, // _mat: which dyes (0: painted as it is), which cloth, how much it is skin, tiles across the picture
    vertexPars: 'attribute vec4 _mat; varying vec4 vCloth;', vertex: 'vCloth = _mat;', fragmentPars: `varying vec4 vCloth; uniform vec3 uDye[9]; uniform mediump sampler2DArray uWeave; ${extra.fragmentPars}`,
    fragmentAlbedo: 'int dye = int( vCloth.x + 0.5 ) * 3; if ( dye > 0 ) { vec3 m = diffuseColor.rgb; diffuseColor.rgb = mix( mix( uDye[ dye - 3 ], uDye[ dye - 2 ], m.g ), uDye[ dye - 1 ], m.b ) * m.r * 2.0; }',
    fragmentNormal: `${hair ? 'normal = normalize( vNormal );' : ''} float skin = vCloth.z / 255.0; if ( vCloth.w > 0.5 ) { vec2 q = vMapUv * vCloth.w; vec3 w = mix( texture( uWeave, vec3( q, floor( vCloth.y + 0.5 ) ) ).rgb, texture( uWeave, vec3( q * 0.75, 1.0 ) ).rgb, texture2D( roughnessMap, vRoughnessMapUv ).r * ( 1.0 - skin ) ) * 2.0 - 1.0;
      normal = normalize( normal + tbn[ 0 ] * w.x + tbn[ 1 ] * w.y ); diffuseColor.rgb *= 1.0 + w.z; }
      float rim = 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 ); diffuseColor.rgb *= 1.0 + ( 1.0 - skin ) * 0.45 * roughnessFactor * rim * rim * rim; // loose fibres catch the light at the edge`,
    // light goes a little way through skin: the edge of the shade is warm
    fragmentEmissive: `${extra.fragmentEmissive} totalEmissiveRadiance += diffuseColor.rgb * uWarmCol * skin * vec3( 1.5, 0.95, 0.55 ); if ( skin > 0.9 ) { float nl = dot( normalize( vWNrm ), uLightDir ); totalEmissiveRadiance += diffuseColor.rgb * vec3( 1.0, 0.36, 0.2 ) * uLightCol * lmSun * 0.07 * smoothstep( -0.45, 0.05, nl ) * smoothstep( 0.5, 0.05, nl ); }` });
}

export class Dress {
  /** `nodes`: the model's meshes by name. */
  constructor(nodes, small, rest, extra, lens) {
    this.small = small; this.home = {}; for (const n in small) this.home[n] = small[n].position.clone(); this.dyes = Array.from({ length: 9 }, () => new THREE.Color(0.2, 0.2, 0.2)); const tiles = (cloths ||= weave()), { rider, hair, goggles } = nodes; this.mesh = rider; this.hair = hair;
    const src = rider.material; for (const t of [src.map, src.normalMap]) t.anisotropy = 4; rider.material = goggles.material = material(src, this.dyes, tiles, extra, false); hair.material = material(src, this.dyes, tiles, extra, true); nodes.lens.material = lens;
    this.whole = [rider, goggles].map((o) => { const g = o.geometry, all = g.index.array.slice(); g.index.setUsage(THREE.DynamicDrawUsage); return { g, all, parts: o.userData.parts }; });
    // the goggles turn about the back of the head, where the strap stays put
    this.goggles = new THREE.Group(); this.pivot = new V(0, 1.712, -0.1).sub(rest.Head); this.goggles.position.copy(this.pivot); for (const o of [goggles, nodes.lens]) { o.position.copy(this.pivot).negate(); this.goggles.add(o); o.castShadow = o === goggles; o.receiveShadow = true; o.frustumCulled = false; }
    this.worn = { top: 'hoodie', legs: 'baggy', hat: 'beanie' }; this.colours = null; this.head = true; this.key = -1; this.up = 1; this.blink = 2; this.eye = { x: 0, y: 0, t: 0 }; this.sway = new V(); this.swayV = new V();
  }
  /** worn: { top, legs, hat }; colours: { top: [a, b, c], legs: …, hat: …, suit: the same for flying }. */
  wear(worn, colours) { this.worn = worn; this.colours = colours; this.key = -1; }
  _dye(set, list) { const i = SETS.indexOf(set) * 3; for (let k = 0; k < 3; k++) this.dyes[i + k].set(list[k] ?? list[list.length - 1]); }
  _draw({ g, all, parts }, names) { let n = 0; const to = g.index.array; for (const p of names) { const [from, count] = parts[p]; to.set(all.subarray(from, from + count), n); n += count; } g.index.needsUpdate = true; g.setDrawRange(0, n); }
  /** suited: in a wingsuit, which is one piece with its own colours, and flown in a helmet; indoors: no helmet at the bar; pack: its straps are on. */
  put(suited, indoors, pack) {
    const key = (suited ? 1 : 0) | (indoors ? 2 : 0) | (pack ? 4 : 0) | (this.head ? 8 : 0); if (key === this.key) return; this.key = key; const w = this.worn, top = suited ? 'shell' : w.top, legs = suited ? 'straight' : w.legs, hat = indoors ? 'beanie' : suited ? 'helmet' : w.hat, c = this.colours;
    if (c) { this._dye('top', suited ? c.suit : c.top); this._dye('legs', suited ? c.suit.slice(1) : c.legs); this._dye('hat', c.hat); }
    this._draw(this.whole[0], [...(this.head ? ['head', hat] : []), top, legs, 'gloves', 'boots', ...(pack ? [top + 'Straps'] : []), ...(top === 'hoodie' ? ['strings'] : [])]); this._draw(this.whole[1], ['frame', hat === 'helmet' ? 'strapHard' : 'strapSoft']); this.hair.visible = this.goggles.visible = this.head; this.high = hat === 'helmet' ? 0.62 : 0.5;
  }
  /** Goggles, eyelids and eyes, and the loose ends. `chest` is the chest's turn from standing, `acc` and `speed` the rider's own, in his frame. */
  update(dt, { up, chest, acc, speed, time }) {
    const S = this.small, R = this.home; this.up += ((up ? 1 : 0) - this.up) * damp(7, dt); const a = this.up * this.high; this.goggles.rotation.x = -a; this.goggles.position.set(this.pivot.x, this.pivot.y + 0.012 * this.up, this.pivot.z + 0.006 * this.up); this.goggles.scale.set(1 - 0.05 * this.up, 1, 1 - 0.05 * this.up);
    this.blink -= dt; if (this.blink < -0.16) this.blink = 1.4 + Math.random() * 4; const shut = this.blink < 0 ? Math.sin(Math.PI * Math.min(1, -this.blink / 0.16)) : 0, e = this.eye; e.t -= dt; if (e.t < 0) { e.t = 0.5 + Math.random() * 2.2; e.x = (Math.random() - 0.5) * 0.12; e.y = (Math.random() - 0.5) * 0.3; }
    for (const s of ['L', 'R']) { S['_Lid' + s].rotation.x = 0.12 + shut * 0.5; const o = S['_Eye' + s].rotation; o.x += (e.x + 0.03 - o.x) * damp(40, dt); o.y += (e.y - o.y) * damp(40, dt); }
    // one soft spring for everything that hangs: it lags behind the body and trembles in the wind
    const k = this.sway, v = this.swayV, wind = Math.min(1, speed / 28), h = Math.min(dt, 0.03); v.x += (-acc.x * 0.9 - k.x * 130 - v.x * 11) * h; v.y += (-acc.y * 0.9 - k.y * 130 - v.y * 11) * h; v.z += (-acc.z * 0.9 - k.z * 130 - v.z * 11) * h; k.addScaledVector(v, h).clampLength(0, 0.12); const f = wind * Math.sin(time * 31) * (0.6 + 0.4 * Math.sin(time * 7.3));
    S._Hood.rotation.set(-k.z * 0.8 + k.y * 1.2 + 0.05 * f + 0.1 * wind, 0, k.x * 0.8); S._Hem.position.set(R._Hem.x + k.x * 0.16, R._Hem.y + k.y * 0.1, R._Hem.z + k.z * 0.16 + 0.004 * f);
    const g = _d.set(k.x * 14, -9.81 + k.y * 20, k.z * 14 - speed * 0.35).applyQuaternion(_q.copy(chest).invert()), fall = clamp(Math.atan2(g.z, -g.y), 0, 1.25); for (const [n, s] of [['_StringL', 1], ['_StringR', -1]]) { const o = S[n].rotation; o.x += (-fall * 0.85 - 0.06 * Math.abs(f) - o.x) * damp(9 + s, dt); o.z += (clamp(g.x * 0.05, -0.5, 0.5) + 0.05 * f * s - o.z) * damp(8 - s, dt); }
  }
}
const _d = new V(), _q = new THREE.Quaternion();
