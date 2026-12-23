// Sun, sky dome with clouds, image-based ambient light and the near shadow map.
import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { shared } from './lighting.js';

const LAT = 46.57 * Math.PI / 180;
const DECL = 4 * Math.PI / 180; // early spring: snow up high, green valley floor

export class SkySystem {
  constructor(scene, renderer, terrain) {
    this.scene = scene; this.renderer = renderer; this.terrain = terrain;
    this.sunDir = new THREE.Vector3();
    this.hour = 10.75;
    this.sky = new Sky(); this.sky.scale.setScalar(90000); this.sky.frustumCulled = false; scene.add(this.sky);
    const u = this.sky.material.uniforms;
    u.turbidity.value = 2.2; u.rayleigh.value = 1.5; u.mieCoefficient.value = 0.004; u.mieDirectionalG.value = 0.82;
    if (u.cloudCoverage) { u.cloudCoverage.value = 0.32; u.cloudDensity.value = 0.45; u.cloudElevation.value = 0.55; u.cloudScale.value = 0.00022; }

    this.sun = new THREE.DirectionalLight(0xffffff, 3);
    this.sun.castShadow = true;
    this.sun.shadow.mapSize.set(2048, 2048);
    this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.06;
    const c = this.sun.shadow.camera; c.left = c.bottom = -90; c.right = c.top = 90; c.near = 1; c.far = 900; c.updateProjectionMatrix();
    scene.add(this.sun, this.sun.target);
    this.fill = new THREE.HemisphereLight(0xdfe6f2, 0x8a7f6c, 0.5); scene.add(this.fill);

    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envScene = new THREE.Scene();
    this.envSky = new Sky(); this.envSky.scale.setScalar(1000); this.envScene.add(this.envSky);
    { const e = this.envSky.material.uniforms; e.turbidity.value = 3; e.rayleigh.value = 0.9; e.mieCoefficient.value = 0.004; e.mieDirectionalG.value = 0.8; if (e.cloudCoverage) e.cloudCoverage.value = 0.3; }
    this.envTarget = null;
    this.setHour(this.hour);
  }

  setShadowQuality(size, extent) {
    this.sun.shadow.mapSize.set(size, size); this.sun.shadow.map?.dispose(); this.sun.shadow.map = null;
    const c = this.sun.shadow.camera; c.left = c.bottom = -extent; c.right = c.top = extent; c.updateProjectionMatrix();
  }

  setHour(hour) {
    this.hour = ((hour % 24) + 24) % 24;
    const H = (this.hour - 12.4) * 15 * Math.PI / 180; // local solar noon is ~12:25 here
    const sinAlt = Math.sin(LAT) * Math.sin(DECL) + Math.cos(LAT) * Math.cos(DECL) * Math.cos(H);
    const alt = Math.asin(sinAlt);
    const az = Math.atan2(-Math.sin(H), Math.tan(DECL) * Math.cos(LAT) - Math.sin(LAT) * Math.cos(H)); // from north, clockwise
    // world: +x east, -z north
    this.sunDir.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), -Math.cos(az) * Math.cos(alt)).normalize();
    this.altitude = alt;
    const day = THREE.MathUtils.smoothstep(alt, -0.10, 0.06);
    const warm = 1 - THREE.MathUtils.smoothstep(alt, 0.0, 0.42);
    const lightDir = this.sunDir.clone(); if (lightDir.y < 0.04) { lightDir.y = 0.04; lightDir.normalize(); }
    this.lightDir = lightDir;
    this.sun.color.setRGB(1, THREE.MathUtils.lerp(0.96, 0.60, warm), THREE.MathUtils.lerp(0.90, 0.32, warm));
    this.sun.intensity = 5.2 * THREE.MathUtils.smoothstep(alt, -0.03, 0.16);
    this.fill.intensity = 0.8 - 0.2 * day;
    this.fill.color.setRGB(0.42, 0.52, 0.85).lerp(new THREE.Color(0xdfe6f2), day); this.fill.groundColor.setRGB(0.12, 0.15, 0.24).lerp(new THREE.Color(0x8a7f6c), day);
    shared.uSunDir.value.copy(this.sunDir); shared.uNight.value = 1 - day;
    for (const sky of [this.sky, this.envSky]) {
      const u = sky.material.uniforms; u.sunPosition.value.copy(this.sunDir);
    }
    if (this.envSky.material.uniforms.showSunDisc) this.envSky.material.uniforms.showSunDisc.value = 0;
    this.envTarget?.dispose();
    this.envTarget = this.pmrem.fromScene(this.envScene, 0, 1, 2000);
    this.scene.environment = this.envTarget.texture;
    this.scene.environmentIntensity = 0.4 + 1.7 * day;
    this.day = day; this.warm = warm;
    this.terrain.bakeLight(this.sunDir);
  }

  update(dt, focus, time) {
    const u = this.sky.material.uniforms; if (u.time) u.time.value = time;
    this.sky.position.copy(focus);
    // keep the shadow box around the player, snapped to texels to stop shimmering
    const ext = this.sun.shadow.camera.right, texel = (ext * 2) / this.sun.shadow.mapSize.x;
    const t = this.sun.target.position.copy(focus);
    t.x = Math.round(t.x / texel) * texel; t.y = Math.round(t.y / texel) * texel; t.z = Math.round(t.z / texel) * texel;
    this.sun.position.copy(t).addScaledVector(this.lightDir, 450);
    this.sun.target.updateMatrixWorld();
  }
}
