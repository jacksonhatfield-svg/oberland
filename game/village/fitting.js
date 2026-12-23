// The fitting room: while the shop is open the rider stands on the step outside and turns, wearing whatever is being looked at.
import * as THREE from 'three';
import { frameQuat, groundAt } from '../sports/common.js';

/** How each kind of piece is shown: a pose, the gear in hand, and how far back and how high the camera stands. */
const SHOW = {
  jacket: ['stand', null, 3.3, 1.15, 0.95], trousers: ['stand', null, 3.3, 0.95, 0.8], helmet: ['stand', null, 1.9, 1.75, 1.55], skis: ['ski', 'ski', 3.7, 2.3, 0.62], board: ['board', 'board', 3.7, 2.3, 0.62],
  suit: ['wing', 'wing', 4.0, 0.3, 1.35], canopy: ['chute', 'chute', 8.5, 0.9, 4.1],
}, _p = new THREE.Vector3(), _r = new THREE.Vector3();

export class Fitting {
  constructor(game, rider) { this.game = game; this.rider = rider; this.on = null; this.part = 'jacket'; this.dist = 3.3; this.fov = 38; this.high = 1.1; this.aim = 1; this.home = new THREE.Vector3(); this.spot = new THREE.Vector3(); }
  /** Called from a physics step, so the menu opens just after it. */
  open(shop) { if (this.on) return; this.on = shop; setTimeout(() => { this.game.pause(); if (this.game.state !== 'paused') { this.on = null; return; } this.game.hud.open('shop'); }); }
  /** The shop screen is up: take the rider to the step. */
  enter() {
    const { player } = this.game; if (this.vis || !this.on) return; const s = this.on, f = Math.sin(s.yaw), c = Math.cos(s.yaw); this.home.copy(player.pos); this.homeYaw = player.yaw; this.vis = player.vis; this.spot.set(s.x + f * 0.9, s.y + 0.4, s.z + c * 0.9); const g = groundAt(this.game.world, this.spot); this.flat = g; for (let i = 0; i < 8; i++) { _p.set(this.spot.x + 0.7 * Math.sin(i * 0.785), g + 0.4, this.spot.z + 0.7 * Math.cos(i * 0.785)); this.flat = Math.max(this.flat, groundAt(this.game.world, _p)); } this.spot.y = g; // a ski is long, so it lies on the highest snow round about
    this.turn = s.yaw + 0.45; this.last = performance.now(); this.lead = 0; this.show('jacket');
  }
  show(part) { if (part === this.part && this.game.player.vis === this.mine) return; this.part = part; const [pose, gear] = SHOW[part]; this.mine = this.game.player.vis = { pose, gear, anchor: 'feet', params: { crouch: 0.35, lean: 0, spread: 1 }, airTime: pose === 'chute' ? 3 : 0, time: 0 }; }
  leave() { const { player } = this.game; if (!this.vis) return; player.vis = this.vis; player.pos.copy(this.home); player.yaw = this.homeYaw; frameQuat(player.quat, player.yaw); this.vis = this.on = null; this.game.chase.snap(this.game.view); }

  /** Runs every frame, after the game has posed the rider for its own purposes. */
  update(camera, view) {
    if (!this.vis) return; const now = performance.now(), dt = Math.min(0.1, (now - this.last) / 1000); this.last = now; const { player } = this.game, [pose, , dist, high, aim] = SHOW[this.part], k = 1 - Math.exp(-4 * dt), s = this.on, wing = pose === 'wing';
    this.turn += dt * 0.55; this.dist += (dist - this.dist) * k; this.high += (high - this.high) * k; this.aim += (aim - this.aim) * k; player.pos.copy(this.spot); if (wing) player.pos.y += 1.35; else if (pose === 'chute') player.pos.y += 0.5; else if (this.mine.gear) player.pos.y = this.flat; player.yaw = this.turn; frameQuat(player.quat, this.turn); view.pos.copy(player.pos); view.quat.copy(player.quat);
    this.mine.time = now / 1000; const { root } = this.rider; root.visible = true; root.position.copy(player.pos); root.quaternion.copy(player.quat); this.rider.update(dt, this.mine);
    // the camera stands in the lane, with the rider in the part of the picture the panel leaves free
    const f = Math.sin(s.yaw + 0.3), c = Math.cos(s.yaw + 0.3), t = this.game.terrain; this.fov += ((pose === 'chute' ? 62 : 38) - this.fov) * k; camera.fov = this.fov; camera.updateProjectionMatrix(); camera.position.set(this.spot.x + f * this.dist, this.spot.y + this.high, this.spot.z + c * this.dist); camera.position.y = Math.max(camera.position.y, t.height(camera.position.x, camera.position.z) + 0.5);
    const across = camera.aspect > 1.2 ? 0.38 * this.dist * Math.tan(camera.fov * Math.PI / 360) * camera.aspect : 0; _r.set(c, 0, -f); camera.up.set(0, 1, 0); camera.lookAt(_p.set(this.spot.x, this.spot.y + this.aim, this.spot.z).addScaledVector(_r, across)); camera.updateMatrixWorld();
  }
}
