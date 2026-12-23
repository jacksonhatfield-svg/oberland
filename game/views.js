// Camera work outside normal play: the slowly drifting title view, the photo-mode orbit, and the glide into play.
import * as THREE from 'three';

const JUNGFRAU = { x: 8900, z: 8200 }; // just off the map: the view everyone comes for
const clamp = THREE.MathUtils.clamp, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _dir = new THREE.Vector3(), _pos = new THREE.Vector3(), _off = new THREE.Vector3(), _sph = new THREE.Spherical();

export class Views {
  constructor(camera, world) {
    this.camera = camera; this.world = world; this.focus = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.dist = 7; this.t = 0;
    this.fromSph = new THREE.Spherical(); this.fromQuat = new THREE.Quaternion(); this.fromFov = 60; this.blendT = 1;
  }

  /** Fraction of the way from the rider to the camera that is free of ground, trees and buildings. */
  _clear(yaw, pitch, dist) {
    const cp = Math.cos(pitch); _dir.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    let free = 1;
    for (let i = 1; i <= 8; i++) { const d = dist * i / 8; if (this.focus.y + _dir.y * d < this.world.terrain.height(this.focus.x + _dir.x * d, this.focus.z + _dir.z * d) + 0.5) { free = (i - 1) / 8; break; } }
    return Math.min(free, clamp(this.world.collision?.segment(this.focus, _pos.copy(this.focus).addScaledVector(_dir, dist), 0.8) ?? 1, 0, 1));
  }
  /** Find a heading with an open view and room for the camera to drift both ways. */
  enterTitle(pos, sunDir) {
    this.focus.copy(pos); this.focus.y += 1.25; this.t = 0;
    const terrain = this.world.terrain, peak = Math.atan2(JUNGFRAU.x - pos.x, JUNGFRAU.z - pos.z); let best = -Infinity;
    for (let i = 0; i < 32; i++) {
      const yaw = peak + (i / 32) * Math.PI * 2; let score = Math.cos(yaw - peak) * 1.1;
      for (const o of [-0.5, 0, 0.5]) score += this._clear(yaw + o, 0.1, 8) * 1.6;
      for (const d of [30, 80, 180, 400]) { // ground rising close in front of the lens hides the valley
        const rise = (terrain.height(pos.x + Math.sin(yaw) * d, pos.z + Math.cos(yaw) * d) - this.focus.y) / d; score -= Math.max(0, rise) * 1.6;
      }
      if (sunDir) score -= Math.abs(Math.sin(yaw) * sunDir.x + Math.cos(yaw) * sunDir.z) * 0.5; // light from the side shapes the snow
      if (score > best) { best = score; this.home = yaw; }
    }
    this.dist = 8 * Math.max(0.3, this._clear(this.home, 0.1, 8));
  }
  title(dt) {
    this.t += dt; const c = this.camera, yaw = this.home + Math.sin(this.t * 0.07) * 0.55, pitch = 0.1 + Math.sin(this.t * 0.045) * 0.04;
    const want = Math.max(1.8, 8 * this._clear(yaw, pitch, 8) - 0.3); this.dist += (want - this.dist) * (want < this.dist ? 1 : 1 - Math.exp(-0.8 * dt));
    this._place(yaw, pitch, this.dist); this._fov(46);
    // aim beside the rider, so the title has the left of the picture and the rider the right, and a little up at the peaks
    const side = this.dist * 0.2; _pos.copy(this.focus); _pos.x += Math.cos(yaw) * side; _pos.z -= Math.sin(yaw) * side; _pos.y += this.dist * 0.1;
    c.lookAt(_pos); c.updateMatrixWorld();
  }
  _place(yaw, pitch, dist) {
    const cp = Math.cos(pitch), p = this.camera.position.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp).multiplyScalar(dist).add(this.focus);
    p.y = Math.max(p.y, this.world.terrain.height(p.x, p.z) + 0.6);
  }
  _fov(v) { if (Math.abs(this.camera.fov - v) > 0.02) { this.camera.fov = v; this.camera.updateProjectionMatrix(); } }

  enterPhoto(pos) {
    this.focus.copy(pos); this.focus.y += 0.9; _off.copy(this.camera.position).sub(this.focus);
    this.dist = clamp(_off.length(), 1.5, 80); this.yaw = Math.atan2(-_off.x, -_off.z); this.pitch = Math.asin(clamp(_off.y / Math.max(_off.length(), 1e-3), -1, 1)); this.lens = this.camera.fov;
  }
  photo(dt, look) {
    this.yaw -= look.lookX * 0.7; this.pitch = clamp(this.pitch + look.lookY * 0.7, -1.2, 1.5);
    this.dist = clamp(this.dist * (1 + look.wheel * 0.12), 1.5, 80); this.lens += (42 - this.lens) * (1 - Math.exp(-4 * dt));
    this._place(this.yaw, this.pitch, this.dist); this._fov(this.lens); this.camera.lookAt(this.focus); this.camera.updateMatrixWorld();
  }

  /** Remember the current picture; `glide` then eases from it into whatever the chase camera shows. */
  startGlide(pos) { this.fromSph.setFromVector3(_off.copy(this.camera.position).sub(pos)); this.fromQuat.copy(this.camera.quaternion); this.fromFov = this.camera.fov; this.blendT = 0; }
  glide(dt, pos) {
    if (this.blendT >= 1) return;
    this.blendT = Math.min(1, this.blendT + dt / 1.5); const c = this.camera, k = 1 - THREE.MathUtils.smootherstep(this.blendT, 0, 1), f = this.fromSph;
    _sph.setFromVector3(_off.copy(c.position).sub(pos));
    // swing round the rider rather than cutting through
    _sph.theta += wrap(f.theta - _sph.theta) * k; _sph.phi += (f.phi - _sph.phi) * k; _sph.radius += (f.radius - _sph.radius) * k;
    c.position.setFromSpherical(_sph).add(pos); c.position.y = Math.max(c.position.y, this.world.terrain.height(c.position.x, c.position.z) + 0.6);
    // the chase camera sets its own lens again next frame, so blending from its value never accumulates
    c.quaternion.slerp(this.fromQuat, k); c.fov += (this.fromFov - c.fov) * k; c.updateProjectionMatrix(); c.updateMatrixWorld();
  }
}
