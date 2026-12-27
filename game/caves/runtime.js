// One visit to a cave: builds it, takes the picture and the controls over from the valley while the caver is inside, and
// gives everything back on the way out. Nothing here is loaded until a cave is entered.
import * as THREE from 'three';
import { shared } from '../lighting.js';
import { buildShaders } from '../shaders.js';
import { STEP } from '../clock.js';
import { openCave } from './passage.js';
import { Caver } from './body.js';
import { buildRock, buildBlocks, bakeSurface, rockMaterial, lampUniforms } from './rock.js';
import { Air, Eyes, buildBeams } from './air.js';
import { Hands } from './hands.js';
import { lensPass } from './lens.js';
import { buildProps } from './props.js';
import { buildWater } from './water.js';

const clamp = THREE.MathUtils.clamp, ease = (rate, dt) => 1 - Math.exp(-rate * dt);
const HINTS = { low: ['C|B', 'Get lower'], narrow: ['Q|LT', 'Turn sideways'], wide: ['Q|LT', 'Turn square again'], chest: ['Shift|RT', 'Breathe out'], jam: ['', 'Let go. Breathe.'], roll: ['', 'No room to roll over here'], roof: ['', 'No room to get up'], room: ['', 'No room for that here'], feet: ['S', 'Too steep head first. Turn round, and back down it.'] };

export class Session {
  constructor(game, kit, site, def, door) { this.game = game; this.kit = kit; this.site = site; this.def = def; this.door = door; this.acc = 0; this.rest = 0; this.t = 0; this.expo = 1; this.eye = { pos: [0, 0, 0] }; this.sense = {}; this.lag = new THREE.Vector2(); this.dir = new THREE.Vector3(); this.puffT = 0; this.fog = 0; this.pending = []; this.lampOn = true; this.glow = 1; this.dread = 0; this.waters = []; this.throw = 1; this.day = 1; }

  /** Makes the rock, its surface and its shaders. Slow, so it happens behind the fade. */
  async build() {
    const { renderer, camera, post } = this.kit, def = this.def;
    this.cave = openCave(def); this.caver = new Caver(this.cave); if (this.door?.at) this.caver.place(this.cave.by[this.door.at[0]], this.door.at[1], this.door.at[2]); // in by another mouth
    this.scene = new THREE.Scene(); this.scene.background = new THREE.Color(0x000000);
    this.lamp = lampUniforms(); this.lamp.uMist.value = def.look?.mist ?? 0.02; this.surface = bakeSurface(renderer, this.game.qualityName === 'low' ? 512 : 1024);
    this.material = rockMaterial(this.surface.texture, shared.uFbm, this.lamp, def.look);
    const around = this.game.qualityName === 'low' ? 56 : 80, rock = buildRock(this.cave, this.material, { around }); this.scene.add(rock.group); this.triangles = rock.triangles;
    const blocks = buildBlocks(this.cave, this.material); if (blocks) this.scene.add(blocks);
    // the ways out: nothing of the valley is drawn from in here, only the glare of the day at each mouth
    this.days = (def.daylight || [{ s: 0, reach: 5 }]).map((d) => {
      const pass = this.cave.by[d.in] || this.cave.main, far = d.s > pass.len / 2, q = pass.at(d.s), out = far ? 1 : -1, shaft = Math.abs(q.T[1]) > 0.7, wide = shaft ? Math.max(q.w, q.h) * 2.2 : 9;
      const day = new THREE.Mesh(new THREE.PlaneGeometry(wide, wide), new THREE.MeshBasicMaterial({ color: new THREE.Color().setRGB(30, 34, 38) }));
      // at a mouth the day stands upright across the way out; at the head of a shaft it lies across the top, and is looked up at
      const c = shaft ? [q.pos[0] + q.U[0] * q.h / 2, q.pos[1] + q.U[1] * q.h / 2, q.pos[2] + q.U[2] * q.h / 2] : [q.pos[0], q.pos[1] + 1.2, q.pos[2]], ty = shaft ? q.T[1] : 0;
      day.position.set(c[0] + q.T[0] * out * 0.6, c[1] + ty * out * 0.6, c[2] + q.T[2] * out * 0.6); day.lookAt(c[0] - q.T[0] * out, c[1] - ty * out, c[2] - q.T[2] * out); if (d.card !== false) this.scene.add(day);
      return { pass, s: d.s, reach: d.reach, at: new THREE.Vector3(q.pos[0], q.pos[1] + (d.up ?? 1.4), q.pos[2]), mesh: day, sky: d.card === false, glow: d.glow };
    });
    this.material.uniforms.uDayCol.value.setRGB(3.0, 3.35, 3.7);
    this.props = buildProps(this.cave, this.lamp, { ...def.look, around }); if (this.props) this.scene.add(this.props.group);
    this.water = buildWater(this.cave, this.lamp, def.look); if (this.water) this.scene.add(this.water.group);
    this.hands = new Hands(this.lamp, def.look); this.scene.add(this.hands.group);
    this.air = new Air(this.lamp, def.look); this.scene.add(this.air.points); this.eyes = new Eyes(this.cave); this.scene.add(this.eyes.points); this.beams = buildBeams(def); if (this.beams) this.scene.add(this.beams);
    this.rock = rock.group; this.centre = new THREE.Vector3(); this.lens = lensPass(post, camera, shared.uFbm.value);
    this.drips = (def.drips || []).map((d) => ({ ...d, pass: this.cave.by[d.in] || this.cave.main, t: d.every * 0.5 }));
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
      const s = c.sense(this.sense); this._mood(dt, c, s); this.sound?.update(dt, s);
      if (c.out) { g.caves.leave(c.out); return; }
    } else { this.acc = 0; c.events.length = 0; }

    // the camera is the eye; the lamp sits on the helmet above it and follows the head a moment late
    // deep in, with nothing level to go by, the head is never quite sure which way is up
    const e = c.eye(this.eye), lost = this.dread * (0.6 + 0.4 * (1 - this.glow)) * (g.settings.get('shake') ?? 100) / 100, sway = lost * (0.022 * Math.sin(this.t * 0.31) + 0.014 * Math.sin(this.t * 0.17 + 1.3));
    camera.position.set(e.pos[0], e.pos[1], e.pos[2]); camera.rotation.set(e.pitch + lost * 0.008 * Math.sin(this.t * 0.23 + 0.7), e.yaw + Math.PI, e.roll + sway, 'YXZ'); camera.updateMatrixWorld();
    if (running) { this.lag.x += look.lookX; this.lag.y += look.lookY; this.lag.multiplyScalar(Math.exp(-9 * dt)); }
    this.throw += ((1 + clamp(((this.sense.size ?? 0.5) - 1.6) / 5, 0, 1) * 2.2) - this.throw) * ease(0.6, dt || 1); this.lamp.uLampCol.value.setRGB(5 * this.throw, 4.82 * this.throw, 4.5 * this.throw); // in a big place the lamp is turned up
    this.lamp.uLampPos.value.y = clamp(e.above - 0.045, 0.01, 0.1); // the lamp is on the helmet, and the helmet is under the roof
    this.lamp.uLampDir.value.set(clamp(this.lag.x * 2.2, -0.3, 0.3), -0.05 + clamp(-this.lag.y * 2.2, -0.3, 0.3) + 0.012 * Math.sin(c.lungs * 3.1), -1).normalize();
    // the eye opens up in a big dark place and closes down with the rock in its face, though never all the way
    // the eye opens in a big dark place, where the beam must carry to the far wall, and closes with rock in its face, where the spill is plenty
    const size = Math.min(this.sense.size ?? 0.5, Math.max(e.clear * 2.2, 0.1), 2.1), want = clamp(1.45 * Math.pow(Math.max(size, 0.1) / 0.39, size > 0.39 ? 2.25 : 1.7), 0.26, 400);
    const seen = 1 / (1 / want + this.day / 0.9); // where the day reaches, the eye sets itself by that, and the lamp counts for little
    this.expo += (seen - this.expo) * ease(seen > this.expo ? 0.9 : 2.6, dt || 1);
    post.aerial.uniforms.get('uExposure').value = this.expo * (this.fade ?? 1);
    for (const d of this.days) if (d.glow) d.mesh.material.color.setRGB(d.glow[0] / this.expo, d.glow[1] / this.expo, d.glow[2] / this.expo); // sky a long way up a shaft: a coin of it, as bright on the eye whatever the eye has opened to
    const live = g.state === 'playing' ? dt : 0; // behind a menu nothing moves
    this.hands.exposure = this.expo; this.hands.update(live, c, camera);
    if (running) this._air(dt, c);
    if (post.ao?.enabled) { post.ao.enabled = false; post._order(); } // the detail was changed from the menu while underground
    this.props?.update(live, { lamp: this.glow, dread: this.dread, camera, expo: this.expo }); this.water?.update(live, this.t, camera, c);
    this.air.material.uniforms.uOpen.value = this.expo; this.air.update(running ? dt : 0, camera, renderer.domElement.height);
    if (this.eyes.update(running ? dt : 0, camera, renderer.domElement.height, { dread: this.dread, lamp: this.glow, passage: c.passage, open: this.expo }) && c.breath === 'tidal') c.phase = 0; // the breath catches
    if (this.beams) { this.beams.material.uniforms.uOpen.value = Math.max(this.expo, 0.05); this.beams.material.uniforms.uTime.value = this.t; }
    // rock a long way off is behind other rock: only what is near, or along the same passage, is drawn
    for (const m of this.rock.children) { const b = m.geometry.boundingSphere; m.visible = b.center.distanceTo(camera.position) < b.radius + (this.sense.size > 2 ? 60 : 26); }
    this.lens.set('uAspect', camera.aspect); this.beat = ((this.beat || 0) + dt * (58 + 67 * c.heart) / 60) % 1; const pulse = Math.pow(Math.max(0, Math.sin(this.beat * Math.PI * 2)), 6) * clamp(c.heart * 1.6 - 0.35, 0, 1); // the edges of sight close in with every beat once the heart is going
    this.lens.set('uTight', clamp(c.panic * 0.7 + (c.wedged ? 0.25 : 0) + (c.holding ? c.hold * 0.06 : 0) + c.tight * 0.15 + pulse * 0.22, 0, 1)); this.lens.set('uFog', this.fog);
    this.glow += ((this.lampOn ? 1 : 0) - this.glow) * ease(this.lampOn ? 30 : 14, dt || 1); this.lamp.uLampOn.value = this.glow;
    this.material.uniforms.uTime.value = this.t;

    const lazy = g.state === 'paused' ? 0.066 : 0; // behind a menu nothing moves: draw less
    if (!hud.covers && this.rest + raw >= lazy - 0.004) { renderer.info.reset(); post.composer.render(Math.min(this.rest + raw, 0.1)); this.rest = 0; } else this.rest += raw;
  }

  /**
   * How far from daylight, how alone: what the sound is told, and what the rock near a mouth is lit by. `depth` is 0 in the mouth
   * and 1 once the day is out of sight; `dread` climbs with the metres from the mouth, and with the lamp out.
   */
  _mood(dt, c, s) {
    let day = 0, near = null; for (const d of this.days) if (d.pass === c.passage) { const k = Math.exp(-Math.abs(c.s - d.s) / d.reach); if (k > day) { day = k; near = d; } }
    if (near) this.material.uniforms.uDayPos.value.copy(near.at); this.day = day; this.hands.dayAt = near?.at; this.hands.day = day;
    const deep = c.passage.def.deep, metres = deep ? deep[0] + (deep[1] - deep[0]) * (c.s / c.passage.len) : c.s;
    s.depth = clamp(1 - (near?.sky ? day * 0.5 : day * 1.6), 0, 1); this.dread += (clamp((metres - 14) / 95, 0, 1) * (1 - day) + (1 - this.glow) * 0.4 - this.dread) * ease(0.4, dt); s.dread = clamp(this.dread, 0, 1);
    s.lamp = this.lampOn; s.yaw = c.yaw; s.water = this.waters; this._waters(c);
  }
  /** The water that can be heard from here: the fall, long before it is seen, and the canal underfoot. */
  _waters(c) {
    const w = this.waters, fall = this.def.falls?.[0]; w.length = 0; if (!fall) return;
    const cam = this.kit.camera.position, dx = fall.foot[0] - cam.x, dz = fall.foot[2] - cam.z, d = Math.hypot(dx, dz, fall.foot[1] - cam.y), inHall = c.passage.id === (this.def.fallIn || 'halle');
    // through rock the fall is a drumming felt more than heard; it opens out only in the hall itself
    w.push({ gain: clamp(22 / (d + 14), 0, 1) * (inHall ? 1 : 0.75), open: inHall ? clamp(1.25 - d / 60, 0.55, 1) : clamp(0.42 - d / 120, 0.02, 0.4), kind: 'fall', pan: clamp((dx * this.dir.z - dz * this.dir.x) / Math.max(d, 1), -1, 1) * -1 });
    if (c.water > 0.05) w.push({ gain: 0.25 + 0.5 * clamp(Math.abs(c.vel) * 2, 0, 1), open: 1, pan: 0, kind: 'stream' });
  }

  /** Breath that shows in the beam, and the drops that fall whether anyone is there to hear them. */
  _air(dt, c) {
    const { camera } = this.kit; camera.getWorldDirection(this.dir);
    if (c.flow < -0.08 && (this.puffT -= dt) <= 0) { this.puffT = 0.07; this.air.breathe(camera.position, this.dir, -c.flow); }
    this.fog += ((c.flow < -0.1 && c.posture === 'flat' ? 0.5 : 0) + c.panic * 0.3 - this.fog) * ease(c.flow < -0.1 ? 0.5 : 0.25, dt); // close to the rock, the lens mists over
    for (const d of this.drips) {
      if ((d.t -= dt) > 0) continue; d.t = d.every * (0.7 + 0.6 * Math.random());
      const pass = d.pass; if (pass !== c.passage) continue; const q = pass.at(d.s), top = pass.point(d.s, d.u, q.h * 0.92), dx = top[0] - camera.position.x, dz = top[2] - camera.position.z, dist = Math.hypot(dx, dz, top[1] - camera.position.y); if (dist > 30) continue;
      this.air.drop(top[0], top[1], top[2]);
      const pan = clamp((dx * this.dir.z - dz * this.dir.x) / Math.max(dist, 0.5), -1, 1), fall = Math.sqrt(2 * q.h * 0.92 / 9.8); // heard when it lands
      this.pending.push({ t: fall, pan: -pan, dist, pool: d.pool ?? Math.random() < 0.5, at: [top[0], top[1] - q.h * 0.92, top[2]] });
    }
    for (let i = this.pending.length - 1; i >= 0; i--) if ((this.pending[i].t -= dt) <= 0) { const p = this.pending[i]; if (this.water?.ripple(p.at[0], p.at[1], p.at[2], 0.5)) p.pool = true; this.sound?.event('drip', p); this.pending.splice(i, 1); } // a drop that lands in water rings it, and sounds like it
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
    post.composer.setMainScene(this.kit.scene); if (post.ao) { post.ao.enabled = g.qualityName === 'high'; post._order(); } // by the detail chosen now, which may not be what it was on the way in
    camera.fov = w.fov; camera.near = w.near; camera.far = w.far; camera.userData.near = w.own; camera.position.copy(w.pos); camera.quaternion.copy(w.quat); camera.updateProjectionMatrix();
    post.grade.uniforms.get('uShadow').value.copy(w.grade[0]); post.grade.uniforms.get('uLight').value.copy(w.grade[1]); post.grade.uniforms.get('uSat').value = w.sat;
    if (w.sky) post.setSky(w.sky);
    resolution.ratio = Math.min(resolution.ratio, w.ratio); resolution.hold(2); applySize(); // the cave is cheap to draw, so the picture will have sharpened: the valley gets its own size back
    this.lens.on(false); g.hud.hud.root.classList.remove('caving'); g.explore.prompt = null; g.input.releaseAll(); g.chase.snap(g.view);
    this.sound?.event('leave'); this.sound?.update(0.016, { depth: 0 });
  }

  /** Lets go of everything the visit made. Safe on a visit that never finished building. */
  dispose() {
    this.leave(); this.sound?.dispose();
    this.scene?.traverse((o) => { o.geometry?.dispose(); }); this.material?.dispose(); for (const d of this.days || []) d.mesh.material.dispose(); this.surface?.dispose();
    this.props?.dispose(); this.water?.dispose(); this.air?.dispose(); this.eyes?.dispose(); this.beams?.material.dispose(); this.hands?.dispose();
    this.scene = this.cave = this.caver = null;
  }
}
