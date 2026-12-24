// Airborne snow: one pool of points holding soft lit puffs of powder and small hard crystals that catch the sun; and, where there is no snow, dust and chips of rock.
import * as THREE from 'three';
import { shared, LIGHT_GLSL } from './lighting.js';

/** Four ragged powder puffs in a 2 x 2 sheet: density in R, a finer grain in G. */
function puffSheet(size = 256) {
  const half = size / 2, d = new Uint8Array(size * size * 4); let s = 91; const rnd = () => ((s = (s * 16807) % 2147483647) / 2147483647), lat = Float32Array.from({ length: 65536 }, rnd);
  const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v), L = (p, q) => lat[((q & 255) << 8) | (p & 255)]; return (L(i, j) * (1 - a) + L(i + 1, j) * a) * (1 - b) + (L(i, j + 1) * (1 - a) + L(i + 1, j + 1) * a) * b; };
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const u = (x % half) / half * 2 - 1, v = (y % half) / half * 2 - 1, o = (x < half ? 0 : 37) + (y < half ? 0 : 91), r = Math.hypot(u, v);
    let f = 0, a = 0.5, k = 3; for (let i = 0; i < 5; i++) { f += a * noise(u * k + o + 20, v * k + o * 1.7 + 20); a *= 0.55; k *= 2.1; }
    const dens = Math.min(1, Math.max(0, (f + 0.3 - r * 0.85) * 2)) * Math.min(1, Math.max(0, 1 - r) * 3), i4 = (y * size + x) * 4;
    d[i4] = 255 * dens; d[i4 + 1] = 255 * noise(u * 30 + 50 + o, v * 30 + 50); d[i4 + 3] = 255;
  }
  const t = new THREE.DataTexture(d, size, size); t.magFilter = THREE.LinearFilter; t.minFilter = THREE.LinearMipmapLinearFilter; t.generateMipmaps = true; t.needsUpdate = true; return t;
}

export class Particles {
  constructor(max = 2800) {
    this.max = max; this.pos = new Float32Array(max * 3); this.vel = new Float32Array(max * 3); this.data = new Float32Array(max * 4); this.rate = new Float32Array(max); this.drag = new Float32Array(max); this.next = 0; this.alive = 0;
    const g = new THREE.BufferGeometry(); g.setAttribute('position', (this.aPos = new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage))); g.setAttribute('aData', (this.aData = new THREE.BufferAttribute(this.data, 4).setUsage(THREE.DynamicDrawUsage)));
    const u = (this.uniforms = { uSheet: { value: puffSheet() }, uScale: { value: 700 }, uSun: { value: new THREE.Color(1, 1, 1) }, uAmb: { value: new THREE.Color(0.5, 0.6, 0.7) }, uSunView: { value: new THREE.Vector3(0, 1, 0) }, uLightmap: shared.uLightmap, uWorldSize: shared.uWorldSize });
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, premultipliedAlpha: true, blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, uniforms: u,
      vertexShader: /* glsl */ `
        attribute vec4 aData; // life 1..0, size in metres, seed 0..1, density (1 to 2 = dust, 3 = crystal, 4 = chip of rock)
        uniform float uScale; uniform vec3 uSunView; varying vec4 vP, vS; varying vec2 vGrain; ${LIGHT_GLSL}
        void main() {
          vec4 mv = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * mv; float age = 1.0 - aData.x, z = max( -mv.z, 0.05 ); vGrain = vec2( step( 2.5, aData.w ), step( 1.001, aData.w ) * ( 1.0 - step( 2.5, aData.w ) ) + step( 3.5, aData.w ) ); float dens = aData.w - vGrain.y;
          float size = aData.y * mix( 0.45 + 1.05 * sqrt( max( age, 0.0 ) ), 1.0, vGrain.x ), px = uScale * size / z;
          // crystals below a pixel keep their size and lose brightness; nothing is allowed to fill the lens
          gl_PointSize = aData.x <= 0.0 ? 0.0 : clamp( px, 1.4, 420.0 );
          float a = mix( dens * smoothstep( 0.0, 0.06, age ) * aData.x * aData.x, min( 1.0, aData.x * 2.5 ) * min( 1.0, px / 1.4 ), vGrain.x ) * mix( smoothstep( 1.5, 7.0 + aData.y * 0.6, z ), smoothstep( 0.8, 2.5, z ), vGrain.x );
          vec3 V = normalize( mv.xyz ); float mu = max( dot( V, uSunView ), 0.0 ); vec2 ground = terrainLight( position );
          float r = aData.z * 6.2832 + age * ( aData.z - 0.5 ) * 2.4; vP = vec4( cos( r ), sin( r ), a, floor( aData.z * 3.999 ) ); vS = vec4( ground.x, mu * mu * mu * mu, aData.z, ground.y );
        }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uSheet; uniform vec3 uSun, uAmb, uSunView; varying vec4 vP, vS; varying vec2 vGrain;
        void main() {
          vec2 c = gl_PointCoord - 0.5; float r2 = dot( c, c ) * 4.0; if ( r2 > 1.0 || vP.z <= 0.0 ) discard;
          vec3 col; float a;
          if ( vGrain.x > 0.5 ) { a = vP.z * ( 1.0 - r2 * r2 ); col = uAmb * vS.w + uSun * vS.x * ( 0.9 + 2.2 * vS.y + 1.4 * step( 0.82, vS.z ) ); }
          else {
            vec2 q = mat2( vP.x, vP.y, -vP.y, vP.x ) * c * 0.94 + 0.5, cell = vec2( mod( vP.w, 2.0 ), floor( vP.w * 0.5 ) ); vec4 t = texture2D( uSheet, ( clamp( q, 0.01, 0.99 ) + cell ) * 0.5 );
            vec3 n = vec3( c.x * 2.0, -c.y * 2.0, sqrt( max( 0.0, 1.0 - r2 ) ) ); float wrap = clamp( dot( n, uSunView ) * 0.5 + 0.6, 0.0, 1.0 );
            a = vP.z * t.r * ( 0.72 + 0.56 * t.g ); float lit = clamp( wrap + 0.5 * ( t.g - 0.5 ), 0.0, 1.0 ); col = uAmb * vS.w * mix( vec3( 0.44, 0.55, 0.71 ), vec3( 1.02 ), lit * lit ) + uSun * vS.x * ( lit * 1.5 + vS.y * 2.0 * ( 1.0 - 0.6 * t.r ) );
          }
          col *= mix( vec3( 1.0 ), vGrain.x > 0.5 ? vec3( 0.16, 0.15, 0.145 ) : vec3( 0.42, 0.37, 0.315 ), vGrain.y ); a = clamp( a, 0.0, 1.0 ); gl_FragColor = vec4( col * a, a );
        }`,
    }));
    this.points.frustumCulled = false; this.points.renderOrder = 4; const size = new THREE.Vector2(), sun = new THREE.Vector3();
    this.points.onBeforeRender = (renderer, scene, camera) => { // true metres on screen, whatever the resolution or lens
      const target = renderer.getRenderTarget(), h = target ? target.height : renderer.getDrawingBufferSize(size).y; u.uScale.value = h * 0.5 * camera.projectionMatrix.elements[5]; u.uSunView.value.copy(sun.copy(shared.uLightDir.value).transformDirection(camera.matrixWorldInverse));
    };
  }
  /** `density` is for a puff, 0 to 1, plus 1 when it is dust. `grain` makes it a hard crystal instead, and 2 a chip of rock. */
  spawn(x, y, z, vx, vy, vz, size, life, density = 0.5, grain = false) {
    const i = this.next, j = i * 3, k = i * 4; this.next = (i + 1) % this.max; const { pos, vel, data } = this;
    pos[j] = x; pos[j + 1] = y; pos[j + 2] = z; vel[j] = vx; vel[j + 1] = vy; vel[j + 2] = vz; data[k] = 1; data[k + 1] = size; data[k + 2] = Math.random(); data[k + 3] = grain ? (grain === 2 ? 4 : 3) : density; this.rate[i] = 1 / Math.max(life, 0.05); this.drag[i] = grain ? 0.5 : 1.9;
  }
  update(dt, sky) {
    const { pos, vel, data, rate, drag } = this; let alive = 0;
    if (dt > 0) for (let i = 0; i < this.max; i++) {
      const k = i * 4; if (data[k] <= 0) continue; alive++; const j = i * 3, grain = data[k + 3] > 2.5; data[k] -= dt * rate[i];
      const f = Math.exp(-drag[i] * dt); vel[j] *= f; vel[j + 2] *= f; vel[j + 1] = grain ? vel[j + 1] - 9.8 * dt : vel[j + 1] * f - 1.5 * dt; pos[j] += vel[j] * dt; pos[j + 1] += vel[j + 1] * dt; pos[j + 2] += vel[j + 2] * dt;
    } else alive = +this.points.visible; // frozen, not gone
    this.points.visible = alive > 0; if (!alive) return; this.aPos.needsUpdate = this.aData.needsUpdate = true;
    if (sky) snowLight(sky, this.uniforms.uSun.value, this.uniforms.uAmb.value);
  }
}

// Ambient light on snow is mostly the sky image, whose brightness only the GPU knows: light one white pixel with it whenever the sky changes and read it back.
const probe = { amb: new THREE.Color(1.2, 1.5, 2), version: -1, level: -1, busy: false };
function measure(sky) {
  const { scene, renderer } = sky, env = scene.environment, level = scene.environmentIntensity; if (probe.busy || !env || (sky.envVersion === probe.version && Math.abs(level - probe.level) < 0.02 * level)) return;
  if (!probe.scene) {
    probe.scene = new THREE.Scene(); probe.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.1, 3); probe.camera.position.y = 1; probe.camera.rotation.x = -Math.PI / 2; probe.target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType }); probe.data = new Uint16Array(4);
    probe.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(4, 4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ color: new THREE.Color(0.88, 0.905, 0.94), roughness: 1 })));
  }
  probe.version = sky.envVersion; probe.level = level; probe.busy = true; probe.scene.environment = env; probe.scene.environmentIntensity = level;
  const before = renderer.getRenderTarget(); renderer.setRenderTarget(probe.target); renderer.render(probe.scene, probe.camera); renderer.setRenderTarget(before);
  renderer.readRenderTargetPixelsAsync(probe.target, 0, 0, 1, 1, probe.data).then((d) => { const v = [0, 1, 2].map((i) => THREE.DataUtils.fromHalfFloat(d[i])); if (v.every((x) => x >= 0 && x < 1e4)) probe.amb.setRGB(...v); }).catch(() => {}).finally(() => { probe.busy = false; });
}

/** Radiance of white snow under the current sky, split into sun and ambient, so effects match the ground around them. */
export function snowLight(sky, sun, amb) { if (sky.renderer) measure(sky); sun.copy(sky.sun.color).multiplyScalar(sky.sun.intensity / Math.PI * 0.9); amb.copy(probe.amb); }
