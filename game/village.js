// The village you can stop in: a bar on a balcony at the edge of Mürren, a punch stall in the lane, and a ski shop here and in the valley.
import * as THREE from 'three';
import { link } from './character.js';
import { terrace, lane, lauterbrunnen } from './village/plan.js';
import { LAMPS, PANE, BULB_COLOUR, FIRE_COLOUR, glow, lampAt, softMesh, villageMaterial } from './village/light.js';
import { markMesh, signMesh } from './village/signs.js';
import { Glasses } from './village/glass.js';
import { Fur } from './village/fur.js';
import { addSolids, lightPools } from './village/ground.js';
import { Seats } from './village/seat.js';
import { Evening } from './village/evening.js';
import { Wardrobe } from './village/wardrobe.js';
import { Fitting } from './village/fitting.js';

const { smoothstep } = THREE.MathUtils, FAR = 600, SHOP = { key: 'E', text: 'Look round the shop', note: '' }, _w = { x: 0, y: 0 }, HELD = 14, _m = new THREE.Matrix4(), FOOT = new THREE.Matrix4().makeTranslation(0, -0.075, 0);

export class Village {
  constructor(scene, world, data, game) {
    this.game = game; this.world = world; this.prompt = null; this.wind = new THREE.Vector2(); this.places = [terrace, lane, lauterbrunnen].map((plan) => this._build(plan(world.terrain)));
    addSolids(world.collision, this.places.map((p) => p.site)); for (const p of this.places) scene.add(p.group);
    this.spots = this.places.flatMap((p) => p.spots); this.sources = this.places.flatMap((p) => p.sources); world.crowd.push(...this.places.flatMap((p) => p.site.crowd));
    const bar = this.places[0]; this.glasses = new Glasses(this.places.flatMap((p) => p.site.glasses), HELD, bar.lamps, game.sky, bar.site.home); bar.group.add(this.glasses.mesh); this.drink = { level: 0 }; this._pour(link.rider);
    this.evening = new Evening(game, world, bar); this.seats = new Seats(game, world, bar.seats, this.evening, bar.soft.geometry.attributes.aHow); this.wardrobe = new Wardrobe(game, link.rider); this.fitting = new Fitting(game, link.rider);
  }
  /** The rider's own glass is drawn with all the others: its group stays, for where the hand is, and only its level is taken from it. */
  _pour(rider) { const { glass } = rider, { drink } = this; for (const o of glass.children) o.visible = false; glass.fill = (level) => { drink.level = level; }; }
  _build(plan) {
    const { site } = plan, lamps = site.lamps, group = new THREE.Group(); if (lamps.length > LAMPS) throw new Error(`The village has ${lamps.length} lamps, its shader ${LAMPS}`); while (lamps.length < LAMPS) lamps.push(new THREE.Vector4(0, -1e4, 0, 0));
    const { home } = site, body = new THREE.Mesh(site.k.build(), villageMaterial(lamps)); body.position.set(...home); body.updateMatrix(); body.castShadow = body.receiveShadow = true; body.matrixAutoUpdate = false; largeFirst(body);
    const signs = signMesh(site.signs, lamps, home), marks = markMesh(site.marks, home), pools = lightPools(plan, this.world.terrain, this.world.collision), soft = softMesh(site.soft, this.game.sky, this.wind, home); group.add(body, signs, marks, pools, soft); site.k = null; // the arrays it was built in are not needed again
    const fur = site.fleeces.length ? new Fur(site.fleeces, lamps, home) : null; if (fur) group.add(fur.mesh); return { ...plan, group, body, signs, marks, pools, soft, fur, lamps, flames: site.candles.map((i) => [i, lamps[i].w]), centre: body.geometry.boundingSphere.center.clone().add(body.position) };
  }

  /** Runs before the sport on every fixed step. True while the player sits at the table, and the sport then rests. */
  step(player, inp, dt) {
    this.evening.step(dt);
    if (this.seats.step(player, inp, dt)) { this.prompt = this.seats.prompt; return true; }
    this.prompt = this.seats.prompt; if (this.prompt || !player.onGround || player.stun > 0 || player.vel.lengthSq() > 25 || !this.game.hud.screens.shop) return false;
    for (const s of this.spots) if (s.id === 'shop' && (player.pos.x - s.x) ** 2 + (player.pos.z - s.z) ** 2 < 6 && Math.abs(player.pos.y - s.y) < 2) { SHOP.note = s.name; this.prompt = SHOP; if (inp.pressed.has('action')) this.fitting.open(s); break; }
    return false;
  }

  /** Keys for the view while sitting. True when they have been dealt with. */
  viewKey(first, down) { return this.seats.key(first, down); }

  update(dt, time, view, camera) {
    // the lamps come on when the sun leaves the valley in the late afternoon, and go off in the morning
    const h = this.game.sky.hour, on = Math.max(smoothstep(h, 15.2, 17.4), 1 - smoothstep(h, 6.6, 8.2)); glow.uGlow.value = 0.05 + on * (0.62 + (h < 12 ? 0.7 : 0.38 * smoothstep(h, 17.6, 18.9) + 0.35 * smoothstep(h, 18.9, 19.6)));
    glow.uFire.value = 0.84 + 0.12 * Math.sin(time * 9.1) + 0.09 * Math.sin(time * 13.7 + 1) + 0.07 * Math.sin(time * 23.3 + 2);
    const wind = this.world.wind; if (wind) this.wind.set(wind.x, wind.z).clampLength(0, 1.5);
    let near = null, closest = 1e9; for (const p of this.places) { const d = p.centre.distanceTo(camera.position), close = d < FAR; p.body.visible = p.signs.visible = close; p.marks.visible = d < 90; p.fur?.update(d); for (const [i, w] of p.flames) if (d < 60) p.lamps[i].w = w * (0.9 + 0.07 * Math.sin(time * 5.3 + i * 9) + 0.06 * Math.sin(time * 11.7 + i * 4) + 0.05 * Math.sin(time * 1.9 + i)); p.pools.visible = close && glow.uGlow.value > 0.08; p.soft.visible = close || (on > 0 && d < 9000); if (d < closest) { closest = d; this.world.lamps = p.lamps; } if (p.centre.distanceToSquared(view.pos) < 3600) near = p; }
    const w = link.warm; if (near) { lampAt(near.lamps, view.pos.x, view.pos.y + 1, view.pos.z, 0, 0, 0, _w, w.dir); w.dir.normalize(); w.col.copy(BULB_COLOUR).multiplyScalar(_w.x * glow.uGlow.value); w.col.r += FIRE_COLOUR.r * _w.y * glow.uFire.value * glow.uGlow.value; w.col.g += FIRE_COLOUR.g * _w.y * glow.uFire.value * glow.uGlow.value; w.col.b += FIRE_COLOUR.b * _w.y * glow.uFire.value * glow.uGlow.value; } else w.col.setRGB(0, 0, 0);
    this.evening.update(dt, this.seats.at); this._serve(time);
    this.fitting.update(camera, view); if (this.game.state !== 'playing') this.seats.release(camera);
  }
  /** Every glass in somebody's hand, where that hand is now. */
  _serve(time) {
    const { glasses, places } = this, near = (glasses.mesh.visible = places[0].body.visible && places[0].marks.visible); if (!near) return; glasses.clear(); const o = link.rider.glass;
    if (o.visible && this.seats.served) { o.updateWorldMatrix(true, false); glasses.hold(_m.multiplyMatrices(o.matrixWorld, FOOT), this.drink.level, this.seats.drink, 0.37); }
    const held = this.world.life?.people.glasses; if (held) for (let i = 0; i < held.n; i++) { const g = held.list[i]; glasses.hold(g.at, g.level, g.kind, g.seed); } glasses.send();
  }
  setQuality(q) { for (const p of this.places) p.fur?.setQuality(this.game.qualityName); for (const p of this.places) p.body.castShadow = q.smaa; }
}

/** Bulbs, fleeces, needles and window light cast no shadow worth drawing: they go to the end of the index, and the shadow pass stops before them. */
function largeFirst(mesh) {
  const g = mesh.geometry, { index, attributes: { aKit } } = g, a = index.array, small = []; let n = 0;
  for (let i = 0; i < a.length; i += 3) { if (aKit.getW(a[i]) >= PANE * 16) small.push(a[i], a[i + 1], a[i + 2]); else { a[n++] = a[i]; a[n++] = a[i + 1]; a[n++] = a[i + 2]; } }
  a.set(small, n); mesh.onBeforeShadow = () => g.setDrawRange(0, n); mesh.onAfterShadow = () => g.setDrawRange(0, Infinity);
}
