// One visit to a cave: builds it, takes the picture and the controls over from the valley while the caver is inside, and
// gives everything back on the way out. Nothing here is loaded until a cave is entered.
import * as THREE from 'three';
import { shared } from '../lighting.js';
import { buildShaders } from '../shaders.js';
import { STEP } from '../clock.js';
import { openCave } from './passage.js';
import { Caver } from './body.js';
import { buildRock, buildBlocks, bakeSurface, rockMaterial, lampUniforms } from './rock.js';
import { Air } from './air.js';
import { Hands } from './hands.js';
import { lensPass } from './lens.js';

const clamp = THREE.MathUtils.clamp, ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const HINTS = { low: ['C|B', 'Get lower'], narrow: ['Q|LT', 'Turn sideways'], wide: ['Q|LT', 'Turn square again'], chest: ['Shift|RT', 'Breathe out'], jam: ['', 'Let go. Breathe.'], roll: ['', 'No room to roll over here'], roof: ['', 'No room to get up'], room: ['', 'No room for that here'] };

export class Session {
  constructor(game, kit, site, def) { this.game = game; this.kit = kit; this.site = site; this.def = def; this.acc = 0; this.rest = 0; this.t = 0; this.expo = 1; this.eye = { pos: [0, 0, 0] }; this.sense = {}; this.lag = new THREE.Vector2(); this.dir = new THREE.Vector3(); this.puffT = 0; this.fog = 0; this.pending = []; this.lampOn = true; this.glow = 1; }

  /** Makes the rock, its surface and its shaders. Slow, so it happens behind the fade. */
  async build() {
    const { renderer, camera, post } = this.kit, def = this.def;
    this.cave = openCave(def); this.caver = new Caver(this.cave);
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x000000);
    this.lamp = lampUniforms(); this.surface = bakeSurface(renderer, this.game.qualityName === 'low' ? 512 : 1024);
    this.material = rockMaterial(this.surface.texture, shared.uFbm, this.lamp, def.look);
    const rock = buildRock(this.cave, this.material, { around: this.game.qualityName === 'low' ? 56 : 80 }); this.scene.add(rock.group); this.triangles = rock.triangles;
    const blocks = buildBlocks(this.cave, this.material); if (blocks) this.scene.add(blocks);
    // the way out: nothing of the valley is drawn from in here, only the glare of the day
    const first = this.cave.main.at(0), day = (this.day = new THREE.Mesh(new THREE.PlaneGeometry(9, 9), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(30, 34, 38) })));
    day.position.set(first.pos[0] - first.T[0] * 0.6, first.pos[1] + 1.2, first.pos[2] - first.T[2] * 0.6); day.lookAt(first.pos[0] + first.T[0], first.pos[1] + 1.2, first.pos[2] + first.T[2]); this.scene.add(day);
    this.material.uniforms.uDayPos.value.set(first.pos[0], first.pos[1] + 1.4, first.pos[2]); this.material.uniforms.uDayCol.value.setRGB(0.5, 0.56, 0.62);
    this.hands = new Hands(this.lamp, def.look); this.scene.add(this.hands.group);
    this.air = new Air(this.lamp, def.look); this.scene.add(this.air.points); this.lens = lensPass(post, camera, shared.uFbm.value);
    this.drips = (def.drips || []).map((d) => ({ ...d, t: d.every * 0.5 }));
    try { const { CaveSound } = await import('./sound.js'); this.sound = new CaveSound(this.game.audio); } catch (err) { console.warn('cave sound did not start', err); }
    await buildShaders(renderer, this.scene, camera, post.composer.inputBuffer);
  }

  /** The valley stops being drawn; the cave takes the camera, the finish and the heads-up display. */
  enter() {
    const { camera, post, resolution } = this.kit, g = this.game;
    this.was = { fov: camera.fov, near: camera.near, far: camera.far, own: camera.userData.near, pos: camera.position.clone(), quat: camera.quaternion.clone(), ratio: resolution.ratio, sky: post.sky, ao: post.ao?.enabled, grade: ['uShadow', 'uLight'].map((k) => post.grade.uniforms.get(k).value.clone()), sat: post.grade.uniforms.get('uSat').value };
    post.composer.setMainScene(this.scene); if (post.ao) { post.ao.enabled = false; post._order(); }
    post.sky = null; camera.fov = 78; camera.near = camera.userData.near = 0.03; camera.far = 120; camera.updateProjectionMatrix();
    const u = post.aerial.uniforms; u.get('uDensity').value = u.get('uMist').value = u.get('uMurk').value = 0; u.get('uDeck').value.z = 0; shared.uRush.value.z = 0;
    post.grade.uniforms.get('uShadow').value.setRGB(1, 1, 1); post.grade.uniforms.get('uLight').value.setRGB(1, 1, 1); post.grade.uniforms.get('uSat').value = 1.05;
    this.lens.on(true); g.hud.hud.root.classList.add('caving'); this.sound?.event('enter');
    this.inside = true; this.frame(0, 0, { lookX: 0, lookY: 0 }, false);
  }

  /** One rendered frame. Mirrors what the valley's loop does for itself: fixed physics steps, then the picture. */
  frame(dt, raw, look, running) {
    const g = this.game, { renderer, camera, post } = this.kit, c = this.caver, hud = g.hud;
    if (running) {
      c.look(look.lookX, look.lookY); this.acc = Math.min(this.acc + dt, STEP * 12);
      while (this.acc >= STEP) {
        const inp = g.input.nextStep(); c.step(inp, STEP); this.acc -= STEP;
        if (inp.pressed.has('suit')) { this.lampOn = !this.lampOn; this.sound?.event('lamp', { on: this.lampOn }); } // F: the only light there is
      }
      for (const [name, d] of c.events) { this.sound?.event(name, d); this.hands.event(name, d); } c.events.length = 0;
      this.t += dt; this._hint(dt); hud.update(dt);
      const s = c.sense(this.sense); s.depth = clamp((c.s - (this.def.mouth?.s ?? 1)) / 5, 0, 1); s.lamp = this.lampOn; s.water = this.water || (this.water = []); this.sound?.update(dt, s);
      if (c.out) { g.caves.leave(); return; }
    } else { this.acc = 0; c.events.length = 0; }

    // the camera is the eye; the lamp sits on the helmet above it and follows the head a moment late
    const e = c.eye(this.eye); camera.position.set(e.pos[0], e.pos[1], e.pos[2]); camera.rotation.set(e.pitch, e.yaw + Math.PI, e.roll, 'YXZ'); camera.updateMatrixWorld();
    if (running) { this.lag.x += look.lookX; this.lag.y += look.lookY; this.lag.multiplyScalar(Math.exp(-9 * dt)); }
    this.lamp.uLampPos.value.y = clamp(e.above - 0.045, 0.01, 0.1); // the lamp is on the helmet, and the helmet is under the roof
    this.lamp.uLampDir.value.set(clamp(this.lag.x * 2.2, -0.3, 0.3), -0.05 + clamp(-this.lag.y * 2.2, -0.3, 0.3) + 0.012 * Math.sin(c.lungs * 3.1), -1).normalize();
    // the eye opens up in a big dark place and closes down with the rock in its face, though never all the way
    // the eye opens in a big dark place, where the beam must carry to the far wall, and closes with rock in its face, where the spill is plenty
    const size = Math.min(this.sense.size ?? 0.5, Math.max(e.clear * 2.2, 0.1)), want = clamp(1.45 * Math.pow(Math.max(size, 0.1) / 0.39, size > 0.39 ? 2.25 : 1.7), 0.26, 400);
    this.expo += (want - this.expo) * ease(want > this.expo ? 0.9 : 2.6, dt || 1);
    post.aerial.uniforms.get('uExposure').value = this.expo * (this.fade ?? 1);
    this.hands.exposure = this.expo; this.hands.update(dt, c, camera);
    if (running) this._air(dt, c);
    this.air.update(running ? dt : 0, camera, renderer.domElement.height);
    this.lens.set('uAspect', camera.aspect); this.beat = ((this.beat || 0) + dt * (58 + 67 * c.heart) / 60) % 1; const pulse = Math.pow(Math.max(0, Math.sin(this.beat * Math.PI * 2)), 6) * clamp(c.heart * 1.6 - 0.35, 0, 1); // the edges of sight close in with every beat once the heart is going
    this.lens.set('uTight', clamp(c.panic * 0.7 + (c.wedged ? 0.25 : 0) + (c.holding ? c.hold * 0.06 : 0) + c.tight * 0.15 + pulse * 0.22, 0, 1)); this.lens.set('uFog', this.fog);
    this.glow += ((this.lampOn ? 1 : 0) - this.glow) * ease(this.lampOn ? 30 : 14, dt || 1); this.lamp.uLampOn.value = this.glow;
    this.material.uniforms.uTime.value = this.t;

    const lazy = g.state === 'paused' ? 0.066 : 0; // behind a menu nothing moves: draw less
    if (!hud.covers && this.rest + raw >= lazy - 0.004) { renderer.info.reset(); post.composer.render(Math.min(this.rest + raw, 0.1)); this.rest = 0; } else this.rest += raw;
  }

  /** Breath that shows in the beam, and the drops that fall whether anyone is there to hear them. */
  _air(dt, c) {
    const { camera } = this.kit; camera.getWorldDirection(this.dir);
    if (c.flow < -0.08 && (this.puffT -= dt) <= 0) { this.puffT = 0.07; this.air.breathe(camera.position, this.dir, -c.flow); }
    this.fog += ((c.flow < -0.1 && c.posture === 'flat' ? 0.5 : 0) + c.panic * 0.3 - this.fog) * ease(c.flow < -0.1 ? 0.5 : 0.25, dt); // close to the rock, the lens mists over
    for (const d of this.drips) {
      if ((d.t -= dt) > 0) continue; d.t = d.every * (0.7 + 0.6 * Math.random());
      const pass = this.cave.main, q = pass.at(d.s), top = pass.point(d.s, d.u, q.h * 0.92), dx = top[0] - camera.position.x, dz = top[2] - camera.position.z, dist = Math.hypot(dx, dz, top[1] - camera.position.y); if (dist > 30) continue;
      this.air.drop(top[0], top[1], top[2]);
      const pan = clamp((dx * this.dir.z - dz * this.dir.x) / Math.max(dist, 0.5), -1, 1), fall = Math.sqrt(2 * q.h * 0.92 / 9.8); // heard when it lands
      this.pending.push({ t: fall, pan: -pan, dist, pool: d.pool ?? Math.random() < 0.5 });
    }
    for (let i = this.pending.length - 1; i >= 0; i--) if ((this.pending[i].t -= dt) <= 0) { this.sound?.event('drip', this.pending[i]); this.pending.splice(i, 1); }
  }

  /** After a few seconds held up by the same thing, say which key deals with it. Never sooner: working it out is the game. */
  _hint(dt) {
    const c = this.caver, why = c.wedged ? 'jam' : c.blockT > 3.2 ? c.block : null, h = why && HINTS[why];
    this.game.explore.prompt = null; this.game.caves.hint(h ? h[0] : '', h ? h[1] : '');
  }

  /** Hands the camera, the finish and the display back to the valley. */
  leave() {
    if (!this.inside) return; this.inside = false;
    const { camera, post, resolution, applySize } = this.kit, g = this.game, w = this.was;
    post.composer.setMainScene(this.kit.scene); if (post.ao) { post.ao.enabled = w.ao; post._order(); }
    camera.fov = w.fov; camera.near = w.near; camera.far = w.far; camera.userData.near = w.own; camera.position.copy(w.pos); camera.quaternion.copy(w.quat); camera.updateProjectionMatrix();
    post.grade.uniforms.get('uShadow').value.copy(w.grade[0]); post.grade.uniforms.get('uLight').value.copy(w.grade[1]); post.grade.uniforms.get('uSat').value = w.sat;
    if (w.sky) post.setSky(w.sky);
    resolution.ratio = Math.min(resolution.ratio, w.ratio); resolution.hold(2); applySize(); // the cave is cheap to draw, so the picture will have sharpened: the valley gets its own size back
    this.lens.on(false); g.hud.hud.root.classList.remove('caving'); g.explore.prompt = null; g.input.releaseAll(); g.chase.snap(g.view);
    this.sound?.event('leave'); this.sound?.update(0.016, { depth: 0 });
  }

  dispose() {
    this.leave(); this.sound?.dispose();
    this.scene.traverse((o) => { o.geometry?.dispose(); }); this.material.dispose(); this.day.material.dispose(); this.surface.dispose(); this.air.dispose(); this.hands.dispose();
    this.scene = this.cave = this.caver = null;
  }
}
