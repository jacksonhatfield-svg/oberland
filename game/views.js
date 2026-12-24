// Camera work outside normal play: the slowly drifting title view, the photo-mode orbit, and the glide into play.
import * as THREE from 'three';

const JUNGFRAU = { x: 8900, z: 8200 }; // just off the map: the view everyone comes for
const clamp = THREE.MathUtils.clamp, wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const _dir = new THREE.Vector3(), _pos = new THREE.Vector3(), _off = new THREE.Vector3(), _sph = new THREE.Spherical();

export class Views {
  constructor(camera, world, trees) {
    this.camera = camera; this.world = world; this.trees = trees; this.crowns = []; this.focus = new THREE.Vector3(); this.yaw = 0; this.pitch = 0; this.dist = 7; this.t = 0; this.home = 0; this.sweep = 0;
    this.fromSph = new THREE.Spherical(); this.fromQuat = new THREE.Quaternion(); this.fromFov = 60; this.blendT = 1;
  }

  /** Fraction of the way from the rider to the camera that is free of ground, trees and buildings. */
  _clear(yaw, pitch, dist) {
    const cp = Math.cos(pitch), f = this.focus; _dir.set(-Math.sin(yaw) * cp, Math.sin(pitch), -Math.cos(yaw) * cp);
    let free = 1;
    for (let i = 1; i <= 16 && free === 1; i++) {
      const d = dist * i / 16, x = f.x + _dir.x * d, y = f.y + _dir.y * d, z = f.z + _dir.z * d;
      const b = this.world.buildings; b.hit = false; const roof = b.collide(_pos.set(x, y, z), 0.7);
      if (b.hit || y < Math.max(roof, this.world.terrain.height(x, z)) + 0.5 || this.crowns.some((t) => y < t.top && Math.hypot(x - t.x, z - t.z) < 0.9 + t.r * (t.top - y) / t.h)) free = (i - 1) / 16;
    }
    return Math.min(free, clamp(this.world.collision?.segment(this.focus, _pos.copy(this.focus).addScaledVector(_dir, dist), 0.8) ?? 1, 0, 1));
  }
  /** Trees close enough to matter, as cones. */
  _findCrowns(pos, reach) {
    const { counts, records, chunks } = this.trees, size = this.world.terrain.size, cs = size / chunks; this.crowns.length = 0;
    for (let c = 0, k = 0; c < counts.length; k += counts[c++]) {
      const cx = (c % chunks + 0.5) * cs, cz = (Math.floor(c / chunks) + 0.5) * cs; if (Math.abs(cx - pos.x) > cs / 2 + reach || Math.abs(cz - pos.z) > cs / 2 + reach) continue;
      for (let i = 0; i < counts[c]; i++) {
        const o = (k + i) * 6, x = records.getUint16(o, true) / 65535 * size, z = records.getUint16(o + 2, true) / 65535 * size; if (Math.hypot(x - pos.x, z - pos.z) > reach) continue;
        const h = records.getUint8(o + 4) / 4 * 1.15; this.crowns.push({ x, z, h, top: this.world.terrain.height(x, z) + h, r: h * 0.36 });
      }
    }
  }
  /** Find a heading with an open view and room for the camera to drift both ways. */
  enterTitle(pos, sunDir) {
    this.focus.copy(pos); this.focus.y += 1.25; this.t = 0; this._findCrowns(pos, 16);
    if (this._bestHeading(pos, sunDir) < 0.6) { // hemmed in by trees or walls: look out from above them instead
      this.focus.y = Math.max(pos.y + 12, ...this.crowns.map((t) => t.top)) + 4; this._bestHeading(pos, sunDir);
    }
    // drift only as far each way as the camera has room, so it never has to jump out of something
    const room = this._clear(this.home, this.tilt, 8), reach = (side) => { let a = 0; while (a < 0.6 && this._clear(this.home + side * (a + 0.1), this.tilt, 8) >= room) a += 0.05; return a; };
    this.dist = Math.max(1.8, 8 * room - 0.3); const left = reach(-1), right = reach(1); const shift = clamp((right - left) / 2, -0.1, 0.1); this.home += shift; this.sweep = Math.min(left + shift, right - shift);
  }
  /** Set `home` to the heading with the best view and return how much room the camera has there. */
  _bestHeading(pos, sunDir) {
    const terrain = this.world.terrain, peak = Math.atan2(JUNGFRAU.x - pos.x, JUNGFRAU.z - pos.z); let best = -Infinity;
    for (let i = 0; i < 64; i++) { // the second round looks from higher up, for a slope that rises behind the rider
      const yaw = peak + (i / 32) * Math.PI * 2, tilt = i < 32 ? 0.1 : 0.4; let score = Math.cos(yaw - peak) * 1.1 - (tilt - 0.1);
      for (const o of [-1, 0, 1]) score += this._clear(yaw + o * (i < 32 ? 0.5 : 0.1), tilt, 8) * 1.6;
      for (const d of [30, 80, 180, 400]) { // ground rising close in front of the lens hides the valley
        const rise = (terrain.height(pos.x + Math.sin(yaw) * d, pos.z + Math.cos(yaw) * d) - this.focus.y) / d; score -= Math.max(0, rise) * 1.6;
      }
      if (sunDir) score -= Math.abs(Math.sin(yaw) * sunDir.x + Math.cos(yaw) * sunDir.z) * 0.5; // light from the side shapes the snow
      if (score > best) { best = score; this.home = yaw; this.tilt = tilt; }
    }
    return this._clear(this.home, this.tilt, 8);
  }
  title(dt) {
    this.t += dt; const c = this.camera, yaw = this.home + Math.sin(this.t * 0.07) * this.sweep;
    this._place(yaw, this.tilt, this.dist); this._fov(46);
    // aim beside the rider, so the title has the left of the picture and the rider the right, and a little up at the peaks
    const side = this.dist * 0.2; _pos.copy(this.focus); _pos.x += Math.cos(yaw) * side; _pos.z -= Math.sin(yaw) * side; _pos.y += this.dist * (0.07 + this.tilt * 0.3);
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
  startGlide(pos) { this.fromSph.setFromVector3(_off.copy(this.camera.position).sub(pos)); this.fromQuat.copy(this.camera.quaternion); this.fromFov = this.camera.fov; this.blendT = this.fromSph.radius < 120 ? 0 : 1; }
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
