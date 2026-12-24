// The fitting room: while the shop is open the rider stands on the step outside, wearing whatever is being looked at, with the skis or the board upright beside him.
import * as THREE from 'three';
import { frameQuat, groundAt } from '../sports/common.js';

/** How each kind of piece is shown: a pose, the gear in hand, how far back and how high the camera stands and looks, and what stands beside the rider. */
const SHOW = {
  ski: ['stand', null, 3.75, 1.2, 1.0, 'skiL'], deck: ['stand', null, 3.75, 1.2, 1.0, 'board'],
  jacket: ['stand', null, 3.3, 1.15, 0.95], trousers: ['stand', null, 3.3, 0.95, 0.8], helmet: ['stand', null, 1.9, 1.75, 1.55],
  suit: ['wing', 'wing', 4.0, 0.3, 1.35], canopy: ['chute', 'chute', 8.5, 0.9, 4.1],
}, FACING = 0.3, BESIDE = 0.5, NEARER = 0.2; // the way the camera looks at the shop, and where the gear stands: metres to the side of the rider and towards the camera
const _p = new THREE.Vector3(), _r = new THREE.Vector3(), _u = new THREE.Vector3(), _v = new THREE.Vector3(), _w = new THREE.Vector3(), _m = new THREE.Matrix4();

export class Fitting {
  constructor(game, rider) {
    this.game = game; this.rider = rider; this.on = null; this.part = 'jacket'; this.dist = 3.3; this.fov = 38; this.high = 1.1; this.aim = 1; this.free = 0.326; this.home = new THREE.Vector3(); this.spot = new THREE.Vector3();
    const { skiL } = rider.gear; this.stand = new THREE.Mesh(skiL.geometry, skiL.material); this.stand.castShadow = this.stand.receiveShadow = true; this.stand.visible = false; this.stand.matrixAutoUpdate = false; rider.root.parent.add(this.stand);
  }
  /** Called from a physics step, so the menu opens just after it. */
  open(shop) { if (this.on) return; this.on = shop; setTimeout(() => { this.game.pause(); if (this.game.state !== 'paused') { this.on = null; return; } this.game.hud.open('shop'); }); }
  /** The shop screen is up: take the rider to the step. */
  enter() {
    const { player } = this.game; if (this.vis || !this.on) return; const s = this.on, f = Math.sin(s.yaw), c = Math.cos(s.yaw); this.home.copy(player.pos); this.homeYaw = player.yaw; this.vis = player.vis; this.spot.set(s.x + f * 0.9, s.y + 0.4, s.z + c * 0.9); this.spot.y = groundAt(this.game.world, this.spot);
    this.turn = s.yaw + 0.45; this.last = performance.now(); this.t = 0; this.show('ski');
  }
  show(part) { if (part === this.part && this.game.player.vis === this.mine) return; this.part = part; const [pose, gear] = SHOW[part]; this.mine = this.game.player.vis = { pose, gear, anchor: 'feet', params: { crouch: 0.35, lean: 0, spread: 1 }, airTime: pose === 'chute' ? 3 : 0, time: 0 }; }
  leave() { const { player } = this.game; if (!this.vis) return; this.stand.visible = false; player.vis = this.vis; player.pos.copy(this.home); player.yaw = this.homeYaw; frameQuat(player.quat, player.yaw); this.vis = this.on = null; this.game.chase.snap(this.game.view); }

  /** Runs every frame, after the game has posed the rider for its own purposes. */
  update(camera, view) {
    if (!this.vis) return; const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; this.t += dt; const { player } = this.game, [pose, , dist, high, aim, beside] = SHOW[this.part], k = 1 - Math.exp(-4 * dt), s = this.on, wing = pose === 'wing', look = s.yaw + FACING;
    // beside his skis he looks out over the lane and only shifts a little; with nothing beside him he turns all the way round
    if (beside) { const to = look + 0.32 + 0.16 * Math.sin(this.t * 0.5); this.turn += Math.atan2(Math.sin(to - this.turn), Math.cos(to - this.turn)) * k; } else this.turn += dt * 0.55;
    this.dist += (dist - this.dist) * k; this.high += (high - this.high) * k; this.aim += (aim - this.aim) * k; player.pos.copy(this.spot); if (wing) player.pos.y += 1.35; else if (pose === 'chute') player.pos.y += 0.5; player.yaw = this.turn; frameQuat(player.quat, this.turn); view.pos.copy(player.pos); view.quat.copy(player.quat);
    this.mine.time = now / 1000; const { root } = this.rider; root.visible = true; root.position.copy(player.pos); root.quaternion.copy(player.quat); this.rider.update(dt, this.mine);
    // the camera stands in the lane, with the rider in the part of the picture the sheet leaves free
    const f = Math.sin(look), c = Math.cos(look), t = this.game.terrain; this.fov += ((pose === 'chute' ? 62 : 38) - this.fov) * k; camera.fov = this.fov; camera.updateProjectionMatrix(); camera.position.set(this.spot.x + f * this.dist, this.spot.y + this.high, this.spot.z + c * this.dist); camera.position.y = Math.max(camera.position.y, t.height(camera.position.x, camera.position.z) + 0.5);
    const across = (1 - this.free * (beside === 'board' ? 0.74 : beside ? 0.8 : 1)) * this.dist * Math.tan(camera.fov * Math.PI / 360) * camera.aspect; _r.set(c, 0, -f); if ((this.stand.visible = !!beside)) this._lean(beside, f, c); camera.up.set(0, 1, 0); camera.lookAt(_p.set(this.spot.x, this.spot.y + this.aim, this.spot.z).addScaledVector(_r, across)); camera.updateMatrixWorld();
  }
  /** Stand a ski or the board on its tail in the snow, top sheet to the camera. */
  _lean(name, f, c) {
    const { geometry } = this.rider.gear[name], o = this.stand, b = geometry.boundingBox || (geometry.computeBoundingBox(), geometry.boundingBox), sway = 0.12 * Math.sin(this.t * 0.7); o.geometry = geometry;
    _p.copy(this.spot).addScaledVector(_r, BESIDE); _p.x += f * NEARER; _p.z += c * NEARER; _p.y = this.game.terrain.height(_p.x, _p.z) - 0.05;
    const long = _u.set(_r.x * 0.045 - f * 0.05, 1, _r.z * 0.045 - c * 0.05).normalize(), face = _v.set(f + _r.x * sway, 0, c + _r.z * sway).addScaledVector(long, -(f * long.x + c * long.z)).normalize(), side = _w.crossVectors(long, face);
    if (name === 'board') { _m.makeBasis(long, face, side); _p.addScaledVector(long, -b.min.x); } else { _m.makeBasis(side.negate(), face, long); _p.addScaledVector(long, -b.min.z); }
    o.matrix.copy(_m).setPosition(_p); o.matrixWorldNeedsUpdate = true;
  }
}
