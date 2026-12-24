// Photo mode: the world is held still and a camera moves round the rider, or away from him, with its own lens, focus, light and film.
// Everything it changes is put back on leaving. Its screen is in ui/photo.js.
import * as THREE from 'three';
import { Effect, EffectAttribute, ShaderPass } from 'postprocessing';
import { ground } from './lighting.js';
import { PLACES, nearestPlace } from './places.js';
import { clock } from './settings.js';

const V = THREE.Vector3, { clamp, lerp, smootherstep } = THREE.MathUtils, UP = new V(0, 1, 0), wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _a = new V(), _b = new V(), _c = new V(), _dir = new V(), _to = new V(), _q = new THREE.Quaternion(), _m = new THREE.Matrix4();
const REACH = 90, BODY = 0.4, NEAR = 1.1, FAR = 80; // metres: how far the camera may leave the rider, its own size, and the length of the boom
const DIAGONAL = 21.63; // half that of 35 mm film, in mm: a lens then feels the same in every shape
const MOST = 0.034, LONG = { save: 3840, share: 3840, copy: 2560 }; // widest blur as a share of the picture's height; long side of what is kept, in pixels
// weights for grey, saturation, contrast, lifted blacks, grain, and the colour of the shadows and the lights
const LUMA = [0.2126, 0.7152, 0.0722], FILMS = {
  plain: [LUMA, 1, 0, 0, 0, [1, 1, 1], [1, 1, 1]],
  warm: [LUMA, 1, 0.1, 0.012, 0.25, [1.0, 0.985, 0.99], [1.035, 1.0, 0.925]],
  print: [LUMA, 0.72, -0.25, 0.075, 0.5, [0.97, 1.0, 1.02], [1.03, 1.0, 0.93]],
  cold: [LUMA, 0.92, 0.15, 0.008, 0.2, [0.94, 0.985, 1.05], [0.965, 1.0, 1.03]],
  mono: [[0.62, 0.34, 0.04], 0, 0.4, 0.015, 0.8, [1, 1, 1], [1, 1, 1]], // as through a red filter: a dark sky over white peaks
};

const VERTEX = 'varying vec2 vUv; void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 1.0, 1.0); }';
/** Blur radius in pixels, positive behind the point in focus and negative in front. The inverse of distance is linear in depth, so this is too. The nearest uKeep metres on either side stay sharp. */
const CIRCLE = 'uniform highp sampler2D uDepth; uniform vec2 uInv, uAt; uniform float uBlur, uFocus, uMost, uKeep; float circle(vec2 uv, float height) { float at = uAt.x < 0.0 ? uFocus : uInv.x * texture2D(uDepth, uAt).r + uInv.y, off = at - uInv.x * texture2D(uDepth, uv).r - uInv.y; return clamp(uBlur * sign(off) * max(abs(off) - uKeep * at * at, 0.0), -uMost, uMost) * height; }';
const OPEN = 'vec3 open(vec3 c) { return c / (1.06 - min(max(c.r, max(c.g, c.b)), 1.0)); } vec3 shut(vec3 c) { return c * 1.06 / (1.0 + max(c.r, max(c.g, c.b))); }'; // bright points weigh more in a blur than the picture's own range allows

/** Soft focus in half resolution (gather, then a small tent over the result), and the film. Costs nothing while its pass is off. */
export class Film extends Effect {
  constructor() {
    const u = { uDepth: { value: null }, uInv: { value: new THREE.Vector2() }, uAt: { value: new THREE.Vector2(-1, 0) }, uBlur: { value: 0 }, uFocus: { value: 0.1 }, uMost: { value: MOST }, uKeep: { value: 0 } };
    super('Film', /* glsl */ `
      uniform sampler2D uSoft; uniform vec3 uGrey, uDark, uLight; uniform float uSat, uPunch, uFade, uGrain, uTall; ${CIRCLE} ${OPEN}
      float speck(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
      float grain(vec2 p) { vec2 i = floor(p), f = p - i; return mix(mix(speck(i), speck(i + vec2(1.0, 0.0)), f.x), mix(speck(i + vec2(0.0, 1.0)), speck(i + vec2(1.0, 1.0)), f.x), f.y) - 0.5; }
      void mainImage(const in vec4 inputColor, const in vec2 uv, out vec4 outputColor) {
        vec3 c = clamp(inputColor.rgb, 0.0, 1.0);
        if (uBlur > 0.0) {
          vec2 e = texelSize; vec4 s = texture2D(uSoft, uv) * 0.25 + (texture2D(uSoft, uv + vec2(e.x, 0.0) * 2.0) + texture2D(uSoft, uv - vec2(e.x, 0.0) * 2.0) + texture2D(uSoft, uv + vec2(0.0, e.y) * 2.0) + texture2D(uSoft, uv - vec2(0.0, e.y) * 2.0)) * 0.125
            + (texture2D(uSoft, uv + e * 2.0) + texture2D(uSoft, uv - e * 2.0) + texture2D(uSoft, uv + vec2(e.x, -e.y) * 2.0) + texture2D(uSoft, uv + vec2(-e.x, e.y) * 2.0)) * 0.0625;
          c = mix(c, shut(s.rgb), max(smoothstep(0.7, 2.6, abs(circle(uv, resolution.y))), s.a));
        }
        vec3 p = pow(c, vec3(1.0 / 2.2)); float l = dot(p, uGrey); p = clamp(mix(vec3(l), p, uSat), 0.0, 1.0);
        p = mix(p, p * p * (3.0 - 2.0 * p), uPunch) * mix(uDark, uLight, smoothstep(0.1, 0.9, l)); p = uFade + p * (1.0 - uFade);
        if (uGrain > 0.0) { vec2 g = uv * vec2(aspect, 1.0) * uTall; p += (grain(g) + 0.6 * grain(g * 0.53 + 17.0)) * uGrain * 0.075 * (1.0 - 0.75 * l); }
        outputColor = vec4(pow(clamp(p, 0.0, 1.0), vec3(2.2)), inputColor.a);
      }`, { attributes: EffectAttribute.DEPTH, uniforms: new Map([...Object.entries(u), ['uSoft', { value: null }], ['uGrey', { value: new V(...LUMA) }], ['uDark', { value: new V(1, 1, 1) }], ['uLight', { value: new V(1, 1, 1) }], ['uSat', { value: 1 }], ['uPunch', { value: 0 }], ['uFade', { value: 0 }], ['uGrain', { value: 0 }], ['uTall', { value: 1000 }]]) });
    this.u = u; const target = () => { const t = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false }); t.texture.generateMipmaps = false; return t; };
    const make = (uniforms, fragmentShader) => new ShaderPass(new THREE.ShaderMaterial({ uniforms, vertexShader: VERTEX, fragmentShader, depthTest: false, depthWrite: false, toneMapped: false, blending: THREE.NoBlending }));
    this.half = target(); this.soft = target(); this.uniforms.get('uSoft').value = this.soft.texture;
    // four pixels into one: what is out of focus decides both the colour and the size, so that nothing sharp leaks into the blur
    this.shrink = make({ ...u, inputBuffer: { value: null }, uTexel: { value: new THREE.Vector2() } }, `varying vec2 vUv; uniform sampler2D inputBuffer; uniform vec2 uTexel; ${CIRCLE} ${OPEN}
      void main() {
        vec3 sum = vec3(0.0); float all = 0.0, size = 0.0, tall = 0.5 / uTexel.y;
        for (int i = 0; i < 4; i++) { vec2 q = vUv + (vec2(float(i / 2), float(i - i / 2 * 2)) - 0.5) * uTexel; float r = circle(q, tall), w = abs(r) + 0.02; sum += open(clamp(texture2D(inputBuffer, q).rgb, 0.0, 1.0)) * w; all += w; if (abs(r) > abs(size)) size = r; }
        gl_FragColor = vec4(sum / all, size);
      }`);
    // a disc of samples. Each counts only if its own blur reaches this pixel, and something behind never spreads over something in front
    this.gather = make({ inputBuffer: { value: null }, uTexel: { value: new THREE.Vector2() }, uReach: { value: 1 }, uTaps: { value: 48 } }, `varying vec2 vUv; uniform sampler2D inputBuffer; uniform vec2 uTexel; uniform float uReach; uniform int uTaps;
      void main() {
        vec4 mid = texture2D(inputBuffer, vUv); vec3 sum = mid.rgb; float all = 1.0, over = 0.0, own = abs(mid.a), turn = 6.2832 * fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715))));
        for (int i = 0; i < 160; i++) {
          if (i >= uTaps) break; float r = sqrt((float(i) + 0.5) / float(uTaps)) * uReach, a = float(i) * 2.39996323 + turn * 0.12; vec4 s = texture2D(inputBuffer, vUv + vec2(cos(a), sin(a)) * r * uTexel);
          float size = s.a > mid.a ? min(abs(s.a), own * 2.0) : abs(s.a), m = smoothstep(r - 0.8, r + 0.8, size); sum += mix(sum / all, s.rgb, m); all += 1.0; if (s.a < -0.6) over += m * clamp(-s.a - 0.6, 0.0, 1.0);
        }
        gl_FragColor = vec4(sum / all, clamp(over / float(uTaps) * 2.2, 0.0, 1.0));
      }`);
  }
  setDepthTexture(texture) { this.u.uDepth.value = texture; }
  setSize(w, h) {
    const a = Math.max(1, Math.round(w / 2)), b = Math.max(1, Math.round(h / 2)); this.half.setSize(a, b); this.soft.setSize(a, b); this.tall = b;
    this.shrink.fullscreenMaterial.uniforms.uTexel.value.set(1 / w, 1 / h); this.gather.fullscreenMaterial.uniforms.uTexel.value.set(1 / a, 1 / b);
  }
  update(renderer, input) {
    if (!this.u.uBlur.value) return; this.gather.fullscreenMaterial.uniforms.uReach.value = Math.max(1, this.u.uMost.value * this.tall);
    this.shrink.render(renderer, input, this.half); this.gather.render(renderer, this.half, this.soft);
  }
  set taps(n) { this.gather.fullscreenMaterial.uniforms.uTaps.value = n; }
  set film(name) { const u = this.uniforms, [grey, sat, punch, fade, grain, dark, light] = FILMS[name]; for (const [k, v] of [['uGrey', grey], ['uDark', dark], ['uLight', light]]) u.get(k).value.fromArray(v); u.get('uSat').value = sat; u.get('uPunch').value = punch; u.get('uFade').value = fade; u.get('uGrain').value = grain; }
}

export class PhotoMode {
  /** `kit`: renderer, camera, post, pov, character, view (the rider as drawn), and applySize, which gives the picture the window's size again. */
  constructor(game, kit) {
    Object.assign(this, kit); this.game = game; this.on = false; this.focus = new V(); this.body = new V(); this.vel = new V(); this.fromPos = new V(); this.fromQuat = new THREE.Quaternion(); this.last = new THREE.Matrix4(); this.lastLens = new THREE.Matrix4();
    this.move = { x: 0, y: 0, z: 0, fast: false }; this.frame = { x: 0, y: 0, w: 1, h: 1 }; this.aspect = this.whole = 1.5; this.film = 'plain'; this.fresh = 0; this.due = null;
    game.events.on('restored', () => { this.fresh = 60; });
  }
  /** Build the shaders in the background while the title is up, so that opening costs no more than any other frame. */
  warm() {
    const { renderer, post } = this, film = post.film; renderer.setRenderTarget(post.composer.inputBuffer);
    for (const pass of [film, film.effects[0].shrink, film.effects[0].gather, ...(post.smaa?.enabled ? [] : [post.main])]) renderer.compileAsync(pass.scene, pass.camera).catch(() => {});
    renderer.setRenderTarget(null);
  }

  enter() {
    const { camera: c, game, pov } = this, { sky, weather, chase } = game, eyes = pov.active === 'first'; this.on = true;
    this.was = { hour: sky.hour, adapt: sky.adapt, near: c.near, held: c.userData.near, fov: c.fov, shown: this.character.root.visible, weather: { kind: weather.kind, now: { ...weather.now }, from: { ...weather.from }, t: weather.t, fresh: weather.fresh } }; pov.lend(true); c.userData.near = 0;
    this.character.bones.Hips.getWorldPosition(this.body).sub(this.character.root.position).add(this.view.pos).y += 0.12; this.focus.copy(this.body); _a.copy(c.position).sub(this.focus); const d = _a.length();
    if (eyes || d < NEAR) { this.yaw = chase.yaw; this.pitch = 0.12; this.dist = 4.6; this.t = 1; } else { this.yaw = Math.atan2(-_a.x, -_a.z); this.pitch = Math.asin(clamp(_a.y / d, -1, 1)); this.dist = clamp(d, NEAR, FAR); this.t = 0; }
    this.boom = this.dist; this.fromPos.copy(c.position); this.fromQuat.copy(c.quaternion); this.lens = this.mm = 28; this.tilt = 0; this.aperture = 0; this.exposure = 0; this.rider = true; this.sharp = 'rider'; this.relit = 0; this.vel.set(0, 0, 0); this.move.x = this.move.y = this.move.z = 0;
    this.post.photo(true); this.set('film', this.film); this.fresh = 60;
  }
  leave() {
    const { camera: c, was: w, game } = this, { sky, weather } = game; if (!this.on) return; this.on = false; this.due?.reject(new Error('left')); this.due = null;
    c.position.copy(this.fromPos); c.quaternion.copy(this.fromQuat); c.clearViewOffset(); c.userData.near = w.held; c.near = w.near; c.fov = w.fov; c.updateProjectionMatrix(); c.updateMatrixWorld(); this.pov.lend(false); this.post.photo(false); this.post.gain = 1; this.character.root.visible = w.shown;
    if (weather.kind !== w.weather.kind) { weather.set(w.weather.kind, true); Object.assign(weather.now, w.weather.now); Object.assign(weather.from, w.weather.from); weather.t = w.weather.t; weather.fresh = w.weather.fresh; weather.leap = true; }
    if (sky.hour !== w.hour) game.setHour(w.hour); sky.adapt = w.adapt;
  }
  /** The hour the player left the valley at, whatever is being tried out for a picture. */
  get hour() { return this.on ? this.was.hour : this.game.sky.hour; }

  /** Change one thing: film, lens (mm), tilt (degrees), aperture (metres across, 0 for all sharp), exposure (stops), rider (in or out), sharp ('rider', 'far' or { x, y } in the picture), hour or weather. */
  set(name, value) {
    const { game } = this; this.fresh = Math.max(this.fresh, 45);
    if (name === 'hour') { game.setHour(value); this.relit = 1; } else if (name === 'weather') { game.weather.set(value, true); this.relit = 1; } else this[name] = value;
    if (name === 'film') this.post.film.effects[0].film = value; if (name === 'rider') this.character.root.visible = value; if (name === 'exposure') this.post.gain = 2 ** value;
  }
  get weather() { return this.game.weather.kind; }

  /** A picture may look over a railing or between trees at the rider, but not from inside a house or the ground. */
  _shut(p) { const { buildings: b, collision } = this.game.world; b.hit = false; const top = b.collide(_c.copy(p), BODY); return b.hit || top > p.y - BODY || p.y < ground.height(p.x, p.z) + BODY || collision.roof(p.x, p.z, Infinity) > p.y - BODY; }
  /** One step of the camera's own movement, sliding along whatever is in the way. */
  _slide(step) {
    const f = this.focus, solid = this.game.world.collision, try1 = (x, y, z) => { _to.set(f.x + x, f.y + y, f.z + z); const t = solid.segment(f, _to, BODY); f.lerp(_to, Math.max(0, t < 1 ? t - 0.02 : 1)); return t >= 1; };
    if (!try1(step.x, step.y, step.z)) { try1(step.x * 0.7, 0, 0); try1(0, 0, step.z * 0.7); try1(0, step.y * 0.7, 0); }
    _a.copy(f).sub(this.body); if (_a.lengthSq() > REACH * REACH) f.copy(this.body).add(_a.setLength(REACH)); f.y = Math.max(f.y, ground.height(f.x, f.z) + BODY);
  }
  update(dt, look) {
    const c = this.camera, m = this.move, k = 1 - Math.exp(-9 * dt), f = this.focus;
    this.yaw -= look.lookX * 0.7; this.pitch = clamp(this.pitch + look.lookY * 0.7, -1.35, 1.5); this.dist = clamp(this.dist * Math.exp(look.wheel * 0.12), NEAR, FAR);
    const pace = clamp(this.boom * 0.7, 2.2, 16) * (m.fast ? 3 : 1), s = Math.sin(this.yaw), n = Math.cos(this.yaw); _dir.set(s * m.z - n * m.x, m.y, n * m.z + s * m.x); if (_dir.lengthSq() > 1) _dir.normalize();
    this.vel.lerp(_dir.multiplyScalar(pace), k); if (this.vel.lengthSq() > 1e-4) this._slide(_b.copy(this.vel).multiplyScalar(dt));
    const cp = Math.cos(this.pitch), at = _to.set(-s * cp, Math.sin(this.pitch), -n * cp).multiplyScalar(this.dist).add(f), free = this._shut(at) ? this.game.world.collision.segment(f, at, BODY) : 1, room = Math.max(0.5, free * this.dist); this.boom = room < this.boom ? lerp(this.boom, room, 1 - Math.exp(-22 * dt)) : lerp(this.boom, room, k); if (Math.abs(this.boom - room) < 2e-3) this.boom = room;
    const p = c.position.copy(_to).sub(f).multiplyScalar(Math.min(this.boom, room) / this.dist).add(f); p.y = Math.max(p.y, ground.height(p.x, p.z) + 0.35);
    c.up.copy(UP); c.quaternion.setFromRotationMatrix(_m.lookAt(p, f, UP)); if (this.tilt) c.quaternion.multiply(_q.setFromAxisAngle(_a.set(0, 0, 1), this.tilt * Math.PI / 180));
    this.mm = Math.abs(this.mm - this.lens) < 0.02 ? this.lens : lerp(this.mm, this.lens, 1 - Math.exp(-12 * dt));
    if (this.t < 1) { this.t = Math.min(1, this.t + dt / 0.45); const e = smootherstep(this.t, 0, 1); c.quaternion.slerpQuaternions(this.fromQuat, _q.copy(c.quaternion), e); p.lerpVectors(this.fromPos, _a.copy(p), e); }
    if (this.relit > 0) { const sky = this.game.sky; this.relit -= dt; sky.adapt += (sky._target - sky.adapt) * k; }
    this._aim(); c.updateMatrixWorld();
    if (!c.matrixWorld.equals(this.last) || !c.projectionMatrix.equals(this.lastLens)) { this.last.copy(c.matrixWorld); this.lastLens.copy(c.projectionMatrix); this.fresh = Math.max(this.fresh, 4); }
    this.fresh--;
  }
  /** Lens and focus. The middle of the picture's frame is the middle of the lens, wherever the frame lies in the window. */
  _aim(whole = false) {
    const c = this.camera, f = this.frame, { width: w, height: h } = whole || this.window, tall = whole ? h : f.h, half = DIAGONAL / this.mm / Math.hypot(this.aspect, 1), t = half * h / tall;
    c.fov = 2 * Math.atan(t) * 180 / Math.PI; if (whole) { c.clearViewOffset(); c.aspect = w / h; } else c.setViewOffset(w, h, w / 2 - f.x - f.w / 2, h / 2 - f.y - f.h / 2, w, h);
    const p = c.position, corner = Math.hypot(half * Math.hypot(this.aspect, 1), 1), near = clamp(Math.min(p.distanceTo(this.body) * 0.3, (p.y - ground.height(p.x, p.z)) * 0.6, BODY) / corner, 0.1, 0.4); if (Math.abs(c.near - near) > 0.02) c.near = near; c.userData.near = c.near; c.updateProjectionMatrix();
    const u = this.post.film.effects[0].u, e = c.projectionMatrix.elements; u.uInv.value.set(2 / e[14], (e[10] - 1) / e[14]); // 1 / distance, from what the depth buffer holds
    u.uMost.value = MOST * tall / h; u.uBlur.value = this.aperture / (4 * t); this.post.film.effects[0].uniforms.get('uTall').value = 900 * h / tall;
    const chest = _a.copy(this.body).sub(p).dot(_b.set(0, 0, -1).applyQuaternion(c.quaternion)); const at = this.sharp, point = at.x != null; u.uFocus.value = at === 'far' ? 1e-4 : 1 / clamp(chest, 0.6, 5000); u.uKeep.value = at === 'rider' ? 0.75 : 0.12;
    if (!point) u.uAt.value.set(-1, 0); else if (whole) u.uAt.value.set(at.x, 1 - at.y); else u.uAt.value.set((f.x + at.x * f.w) / w, 1 - (f.y + at.y * f.h) / h);
    this.post.frame(whole ? 0.5 : (f.x + f.w / 2) / w, whole ? 0.5 : 1 - (f.y + f.h / 2) / h, whole ? 1 : w / f.w, whole ? 1 : h / f.h);
  }
  get window() { const c = this.renderer.domElement; return { width: c.clientWidth || 1, height: c.clientHeight || 1 }; }
  /** Nothing moves in a held world, so the picture is only drawn again when something about it has changed; the last time, with a finer blur. */
  draws(frame) { this.post.film.effects[0].taps = this.fresh > 0 ? 48 : 128; return this.fresh >= 0 || frame % 45 === 0; }

  /** Ask for the picture. It is taken at the end of the next frame. `aspect` is that of the picture, `whole` that of the sheet it is printed on. Resolves to whatever `print` makes of it. */
  take(use) { this.due?.reject(new Error('again')); return new Promise((resolve, reject) => { this.due = { use, resolve, reject }; }); }
  /** At the end of a frame: if a picture is due, draw it once at its own size, larger than the window, and put everything back before the browser shows anything. */
  shoot(print) {
    const due = this.due; if (!due) return; this.due = null; const { renderer, post } = this, gl = renderer.getContext(), most = Math.min(gl.getParameter(gl.MAX_TEXTURE_SIZE), gl.getParameter(gl.MAX_RENDERBUFFER_SIZE), LONG[due.use] * ((navigator.deviceMemory ?? 8) < 8 || this.game.qualityName === 'low' ? 2 / 3 : 1)); let error = null, out = null;
    for (const long of [most, 1920]) {
      const w = Math.round(this.whole >= 1 ? long : long * this.whole), h = Math.round(w / this.aspect); renderer.setPixelRatio(1); post.setSize(w, h); if (gl.drawingBufferWidth !== w || gl.drawingBufferHeight !== h) { error = new Error('too large'); continue; }
      this._aim({ width: w, height: h }); this.camera.updateMatrixWorld(); post.film.effects[0].taps = 160; post.render(0); out = print(renderer.domElement, w, Math.round(w / this.whole)); error = null; break;
    }
    this.applySize(); this._aim(); this.fresh = 2; post.render(0);
    if (error) due.reject(error); else due.resolve(out);
  }
  /** What the margin says: where the rider is, how high and when. */
  get place() {
    const p = this.view.pos, high = p.y - ground.height(p.x, p.z) > 150, at = nearestPlace(p.x, p.z); let near = at, least = 0; if (!at) { least = Infinity; for (const q of PLACES) { const d = Math.hypot(q.x - p.x, q.z - p.z); if (!q.alt && !q.edge && !/^(Above|Below)/.test(q.name) && d < least) { least = d; near = q; } } }
    return { name: least > 1800 ? 'Lauterbrunnen valley' : high && !/^(Above|Below)/.test(near.name) ? `Above ${near.name}` : at ? at.name : `Near ${near.name}`, height: Math.round(this.view.pos.y), time: clock(this.game.sky.hour), at: `${((2631504 + p.x) / 1000).toFixed(2)} ${((1162296 - p.z) / 1000).toFixed(2)}` }; // kilometres of the Swiss grid
  }
}
