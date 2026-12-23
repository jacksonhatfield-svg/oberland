// Third-person chase camera: mouse/stick orbit, terrain avoidance, speed-dependent field of view.
import * as THREE from 'three';

const lerpAngle = (a, b, t) => a + (((b - a + Math.PI * 3) % (Math.PI * 2)) - Math.PI) * t;

export class ChaseCamera {
  constructor(camera, terrain) {
    this.camera = camera; this.terrain = terrain;
    this.yaw = Math.PI / 2; this.pitch = 0.22; this.zoom = 1; this.sinceLook = 10;
    this.target = new THREE.Vector3(); this.dist = 6; this.fov = 60; this._dir = new THREE.Vector3(); this._p = new THREE.Vector3();
    this.shake = 0;
  }
  snap(player) { this.target.copy(player.pos); this.yaw = player.yaw; this.sinceLook = 10; }
  update(dt, player, input, hints) {
    if (input.lookX || input.lookY) this.sinceLook = 0; else this.sinceLook += dt;
    this.yaw -= input.lookX; this.pitch = THREE.MathUtils.clamp(this.pitch + input.lookY, -1.35, 1.45);
    this.zoom = THREE.MathUtils.clamp(this.zoom * (1 + input.wheel * 0.12), 0.45, 4);
    if (hints.autoYaw != null && this.sinceLook > 1.4) {
      this.yaw = lerpAngle(this.yaw, hints.autoYaw, 1 - Math.exp(-(hints.autoRate ?? 2) * dt));
      if (hints.autoPitch != null) this.pitch += (hints.autoPitch - this.pitch) * (1 - Math.exp(-1.5 * dt));
    }
    const want = this._p.copy(player.pos); want.y += hints.height ?? 1.5;
    this.target.lerp(want, 1 - Math.exp(-(hints.stiff ?? 22) * dt));
    if (this.target.distanceTo(want) > 40) this.target.copy(want);
    let dist = (hints.dist ?? 6) * this.zoom;
    const cp = Math.cos(this.pitch), dir = this._dir.set(-Math.sin(this.yaw) * cp, Math.sin(this.pitch), -Math.cos(this.yaw) * cp);
    // pull in if terrain blocks the line from the player to the camera
    for (let i = 1; i <= 10; i++) {
      const d = (dist * i) / 10, x = this.target.x + dir.x * d, y = this.target.y + dir.y * d, z = this.target.z + dir.z * d;
      if (y < this.terrain.height(x, z) + 0.35) { dist = Math.max(1.2, d - dist / 10); break; }
    }
    this.dist += (dist - this.dist) * (dist < this.dist ? 1 : 1 - Math.exp(-6 * dt));
    const c = this.camera; c.position.copy(this.target).addScaledVector(dir, this.dist);
    const floor = this.terrain.height(c.position.x, c.position.z) + 0.6; if (c.position.y < floor) c.position.y = floor;
    const speed = player.vel.length();
    const fov = (hints.fov ?? 60) + Math.min(26, speed * (hints.fovKick ?? 0.16));
    this.fov += (fov - this.fov) * (1 - Math.exp(-4 * dt));
    if (Math.abs(c.fov - this.fov) > 0.05) { c.fov = this.fov; c.updateProjectionMatrix(); }
    c.lookAt(this.target);
    if (this.shake > 0.001) { c.position.x += (Math.random() - 0.5) * this.shake; c.position.y += (Math.random() - 0.5) * this.shake; this.shake *= Math.exp(-8 * dt); }
    c.updateMatrixWorld();
  }
}
