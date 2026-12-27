// The furniture of the valley, gathered from the houses, the stations and the bus stops into a few meshes: printed signs, clock hands that tell the time, light under the lamps, smoke, and the buses.
import * as THREE from 'three';
import { artMesh } from '../art.js';
import { kitMaterial, Kit, PAINT } from '../kit.js';
import { shared } from '../lighting.js';
import { addSolids } from '../village/ground.js';
import { ROOF } from '../buildings.js';
import { lightPools } from '../props.js';
import { Buses } from './bus.js';
import { Smoke } from './smoke.js';
import { streets } from './street.js';

export class Town {
  constructor(scene, terrain, buildings, lifts) {
    const fits = [buildings.fit, lifts.fit], all = (key) => fits.flatMap((f) => f[key]); this.group = new THREE.Group(); scene.add(this.group);
    const pools = lightPools(all('lamps'), all('decks'), terrain), signs = artMesh(all('art')); this.group.add(pools, signs, artMesh(all('paint'), { blend: true })); signs.frustumCulled = false; signs.onBeforeRender = () => { pools.visible = shared.uNight.value > 0.02; }; // nothing to draw by day
    const panes = all('panes'), glass = new THREE.BufferGeometry(); glass.setAttribute('position', new THREE.Float32BufferAttribute(panes.flat(2), 3)); glass.setAttribute('normal', new THREE.Float32BufferAttribute(panes.flatMap(([a, b]) => { const l = Math.hypot(b[0] - a[0], b[2] - a[2]) || 1, n = [(a[2] - b[2]) / l, 0, (b[0] - a[0]) / l]; return [n, n, n, n].flat(); }), 3)); glass.setIndex(panes.flatMap((_, i) => [0, 1, 2, 0, 2, 3].map((v) => i * 4 + v))); const shelters = new THREE.Mesh(glass, lifts.glass); shelters.frustumCulled = false; shelters.renderOrder = 4; this.group.add(shelters);
    this.solids = [{ walls: all('walls'), floors: [...all('floors'), ...buildings.covers.map((v) => { const y = (v[0][1] + v[1][1] + v[2][1]) / 3 + ROOF; return v.map(([x, , z]) => [x, y, z]); })] }]; this.crowd = all('crowd');
    /** Where no tree should stand: { x, z }. */
    this.spots = buildings.stops.stops.map(({ x, z }) => ({ x, z }));
    terrain.grass?.keepBare(all('decks').filter((q) => q[0][1] - terrain.height(q[0][0], q[0][2]) < 0.6).map(([a, b, c]) => { const w = Math.hypot(b[0] - a[0], b[2] - a[2]), d = Math.hypot(c[0] - b[0], c[2] - b[2]); return [(a[0] + c[0]) / 2, (a[2] + c[2]) / 2, (b[0] - a[0]) / (w || 1), (b[2] - a[2]) / (w || 1), w / 2 + 0.15, d / 2 + 0.15]; }));
    const k = new Kit(); k.mat(PAINT, 0x16181a, { rough: 0.5, snow: false }).quad([-0.05, -0.2, 0], [0.05, -0.2, 0], [0.05, 1, 0], [-0.05, 1, 0]); this.clocks = all('clocks'); this.hands = new THREE.InstancedMesh(k.build(), kitMaterial(), this.clocks.length * 2); this.hands.frustumCulled = false; this.hands.receiveShadow = true; this.group.add(this.hands); this.minute = -1;
    this.group.add(streets(terrain)); this.buses = new Buses(this.group, lifts.glass, terrain, buildings.stops); this.flues = buildings.flues;
  }
  /** Once the solid world and the sky are made. */
  settle(world, sky) { this.smoke = new Smoke(this.group, this.flues, sky); addSolids(world.collision, this.solids); world.crowd.push(...this.crowd); this.buses.world = world; this.solids = this.crowd = null; }
  setQuality(q) { this.smoke.setQuality(q); }
  step(player, dt) { if (!this.buses.world.riding) this.buses.step(player, dt); }
  update(time, hour, camera) {
    this.buses.update(camera.position); this.smoke.update(camera); const minute = Math.floor(hour * 60); if (minute === this.minute) return; this.minute = minute;
    this.clocks.forEach((c, i) => { for (const [j, turn, w, h] of [[0, hour / 12, 0.62, 0.56], [1, minute / 60, 0.42, 0.84]]) { _e.set(0, c.yaw, -turn * Math.PI * 2, 'YXZ'); _p.set(c.x + Math.sin(c.yaw) * j * 0.003, c.y, c.z + Math.cos(c.yaw) * j * 0.003); this.hands.setMatrixAt(i * 2 + j, _m.compose(_p, _q.setFromEuler(_e), _s.set(c.r * w * 1.4, c.r * h, 1))); } }); this.hands.instanceMatrix.needsUpdate = true;
  }
}
const _m = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _p = new THREE.Vector3(), _s = new THREE.Vector3();
