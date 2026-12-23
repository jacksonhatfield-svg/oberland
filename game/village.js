// The village you can stop in: a bar on a balcony at the edge of Mürren, a punch stall in the lane, and a ski shop here and in the valley.
import * as THREE from 'three';
import { link } from './character.js';
import { terrace, lane, lauterbrunnen } from './village/plan.js';
import { LAMPS, PANE, BULB_COLOUR, FIRE_COLOUR, glow, lampAt, softMesh, villageMaterial } from './village/light.js';
import { signMesh } from './village/signs.js';
import { addSolids, lightPools } from './village/ground.js';
import { Seats } from './village/seat.js';
import { Wardrobe } from './village/wardrobe.js';
import { Fitting } from './village/fitting.js';

const { smoothstep } = THREE.MathUtils, FAR = 600, SHOP = { key: 'E', text: 'Look round the shop', note: '' }, _w = { x: 0, y: 0 };

export class Village {
  constructor(scene, world, data, game) {
    this.game = game; this.world = world; this.prompt = null; this.wind = new THREE.Vector2(); this.places = [terrace, lane, lauterbrunnen].map((plan) => this._build(plan(world.terrain)));
    addSolids(world.collision, this.places.map((p) => p.site)); for (const p of this.places) scene.add(p.group);
    this.spots = this.places.flatMap((p) => p.spots); this.sources = this.places.flatMap((p) => p.sources); world.crowd.push(...this.places.flatMap((p) => p.site.crowd));
    this.seats = new Seats(game, world, this.places.flatMap((p) => p.seats)); this.wardrobe = new Wardrobe(game, link.rider); this.fitting = new Fitting(game, link.rider);
  }
  _build(plan) {
    const { site } = plan, lamps = site.lamps, group = new THREE.Group(); if (lamps.length > LAMPS) throw new Error(`The village has ${lamps.length} lamps, its shader ${LAMPS}`); while (lamps.length < LAMPS) lamps.push(new THREE.Vector4(0, -1e4, 0, 0));
    const body = new THREE.Mesh(site.k.build(), villageMaterial(lamps)); body.castShadow = body.receiveShadow = true; body.matrixAutoUpdate = false; largeFirst(body);
    const signs = signMesh(site.signs, lamps), pools = lightPools(plan, this.world.terrain, this.world.collision), soft = softMesh(site.soft, this.game.sky, this.wind); group.add(body, signs, pools, soft); site.k = null; // the arrays it was built in are not needed again
    return { ...plan, group, body, signs, pools, soft, lamps, centre: body.geometry.boundingSphere.center };
  }

  /** Runs before the sport on every fixed step. True while the player sits at the table, and the sport then rests. */
  step(player, inp, dt) {
    if (this.seats.step(player, inp, dt)) { this.prompt = this.seats.prompt; return true; }
    this.prompt = this.seats.prompt; if (this.prompt || !player.onGround || player.stun > 0 || player.vel.lengthSq() > 25 || !this.game.hud.screens.shop) return false;
    for (const s of this.spots) if (s.id === 'shop' && (player.pos.x - s.x) ** 2 + (player.pos.z - s.z) ** 2 < 6 && Math.abs(player.pos.y - s.y) < 2) { SHOP.note = s.name; this.prompt = SHOP; if (inp.pressed.has('action')) this.fitting.open(s); break; }
    return false;
  }

  update(dt, time, view, camera) {
    // the lamps come on when the sun leaves the valley in the late afternoon, and go off in the morning
    const h = this.game.sky.hour, on = Math.max(smoothstep(h, 15.2, 17.4), 1 - smoothstep(h, 6.6, 8.2)); glow.uGlow.value = 0.05 + on * (0.62 + (h < 12 ? 0.7 : 0.38 * smoothstep(h, 17.6, 18.9) + 0.35 * smoothstep(h, 18.9, 19.6)));
    glow.uFire.value = 0.84 + 0.12 * Math.sin(time * 9.1) + 0.09 * Math.sin(time * 13.7 + 1) + 0.07 * Math.sin(time * 23.3 + 2);
    const wind = this.world.wind; if (wind) this.wind.set(wind.x, wind.z).clampLength(0, 1.5);
    let near = null; for (const p of this.places) { const d = p.centre.distanceTo(camera.position), close = d < FAR; p.body.visible = p.signs.visible = close; p.pools.visible = close && glow.uGlow.value > 0.08; p.soft.visible = close || (on > 0 && d < 9000); if (p.centre.distanceToSquared(view.pos) < 3600) near = p; }
    const w = link.warm; if (near) { lampAt(near.lamps, view.pos.x, view.pos.y + 1, view.pos.z, 0, 0, 0, _w, w.dir); w.dir.normalize(); w.col.copy(BULB_COLOUR).multiplyScalar(_w.x * glow.uGlow.value); w.col.r += FIRE_COLOUR.r * _w.y * glow.uFire.value * glow.uGlow.value; w.col.g += FIRE_COLOUR.g * _w.y * glow.uFire.value * glow.uGlow.value; w.col.b += FIRE_COLOUR.b * _w.y * glow.uFire.value * glow.uGlow.value; } else w.col.setRGB(0, 0, 0);
    this.seats.frame(dt, camera, view); this.fitting.update(camera, view);
  }
  setQuality(q) { for (const p of this.places) p.body.castShadow = q.smaa; }
}

/** Bulbs, fleeces, needles and window light cast no shadow worth drawing: they go to the end of the index, and the shadow pass stops before them. */
function largeFirst(mesh) {
  const g = mesh.geometry, { index, attributes: { aKit } } = g, a = index.array, small = []; let n = 0;
  for (let i = 0; i < a.length; i += 3) { if (aKit.getW(a[i]) >= PANE * 16) small.push(a[i], a[i + 1], a[i + 2]); else { a[n++] = a[i]; a[n++] = a[i + 1]; a[n++] = a[i + 2]; } }
  a.set(small, n); mesh.onBeforeShadow = () => g.setDrawRange(0, n); mesh.onAfterShadow = () => g.setDrawRange(0, Infinity);
}
