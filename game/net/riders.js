// The other riders in the valley. The few nearest are the real rider model, in their own clothes, with every lean, flip and wipeout.
// The rest are one frozen figure each in the colour of their jacket: a single draw, which is all that can be seen of anyone at 300 m.
import * as THREE from 'three';
import { twin } from '../character.js';
import { stand } from '../stand.js';
import { patchLit } from '../lighting.js';
import { figureFor } from '../explore/ghost.js';
import { Wardrobe, WORN, PARTS } from '../village/wardrobe.js';
import { lookFrom } from './wire.js';

const CLOSE = 220, STILL_CLOSE = 290, SWAP = 0.3; // metres from the camera within which a rider is drawn in full, how far they stay so, and seconds between deciding
export const FULL_RIDERS = { low: 2, medium: 3, high: 5 };
const JACKETS = PARTS.find((p) => p.id === 'jacket').items, _up = new THREE.Vector3();
/** The colour of a rider's jacket, for everything that stands for them when they are small. */
export const jacketOf = (look) => { const id = lookFrom(WORN, look).jacket; return (JACKETS.find((j) => j.id === id) || JACKETS[0]).colours[0]; };

export class Riders {
  /** `shapes` are the frozen figures the ghost of a timed line is drawn from. */
  constructor(game, scene, character, shapes) {
    this.game = game; this.scene = scene; this.character = character; this.shapes = shapes; this.most = FULL_RIDERS[game.qualityName] ?? 3; this.models = []; this.wait = 0; this.order = [];
    this.spare = [this._make()]; // one figure stands by from the start, so that its shader is built behind the loading screen with all the others
  }
  _make() { const mesh = new THREE.Mesh(this.shapes[5], patchLit(new THREE.MeshStandardMaterial({ color: 0xc62d20, roughness: 0.85 }), { key: 'figure' })); mesh.castShadow = true; mesh.visible = false; this.scene.add(mesh); return mesh; }
  setQuality() { this.most = FULL_RIDERS[this.game.qualityName] ?? 3; }
  /** A full model that nobody is wearing, made if there is room for one more. Making one takes a moment, so only one is made at a time. */
  _free() {
    let m = this.models.find((q) => !q.peer); if (m || this.models.length >= this.most || this.made) return m || null;
    const rider = twin(this.character); m = { rider, wardrobe: new Wardrobe(this.game, rider, {}), peer: null, look: null }; rider.root.visible = false; this.scene.add(rider.root); this.models.push(m); this.made = true; return m;
  }
  _figure(peer) { if (!peer.figure) { peer.figure = this.spare.pop() || this._make(); peer.figure.material.color.set(jacketOf(peer.look)); } return peer.figure; }
  /** A rider has changed clothes, or been given a model that was someone else's. */
  dress(peer) { peer.figure?.material.color.set(jacketOf(peer.look)); const m = peer.model; if (m && m.look !== peer.look) { m.look = peer.look; m.wardrobe.dress(lookFrom(WORN, peer.look)); } }
  _give(m, peer) { m.peer = peer; peer.model = m; const r = m.rider; r.source = ''; r.fresh = true; r.blend = 0; r.last.copy(peer.who.pos); r.vel.copy(peer.who.vel); r.acc.set(0, 0, 0); peer.ease.pivot = 0; this.dress(peer); }
  _take(m) { if (m.peer) m.peer.model = null; m.peer = null; m.rider.root.visible = false; }
  /** Someone has left: their model and their figure go back on the shelf. */
  remove(peer) { if (peer.model) this._take(peer.model); if (peer.figure) { peer.figure.visible = false; this.spare.push(peer.figure); peer.figure = null; } }

  /** Draw everyone in `peers` who has been heard from. `show` is false while the valley belongs to the film or a photograph of it is not wanted. */
  update(dt, time, peers, camera, terrain, show) {
    this.made = false;
    if ((this.wait -= dt) <= 0) { // who is close enough for a model of their own
      this.wait = SWAP; const near = this.order; near.length = 0;
      for (const p of peers) { if (!p.seen) continue; p.range = p.who.pos.distanceTo(camera.position); if (show && p.range < (p.model ? STILL_CLOSE : CLOSE)) near.push(p); }
      near.sort((a, b) => a.range - b.range); near.length = Math.min(near.length, this.most);
      for (const m of this.models) if (m.peer && !near.includes(m.peer)) this._take(m);
      for (const p of near) if (!p.model) { const m = this._free(); if (m) this._give(m, p); }
    }
    for (const p of peers) {
      const w = p.who, m = p.model, on = show && p.seen; if (!on) { if (m) m.rider.root.visible = false; if (p.figure) p.figure.visible = false; continue; }
      p.place.agl = Math.max(0, w.pos.y - terrain.height(w.pos.x, w.pos.z));
      if (m) { m.rider.root.visible = true; if (p.figure) p.figure.visible = false; stand(m.rider, w, p.place, terrain, time, dt, false, p.ease); continue; }
      const f = this._figure(p), up = w.vis.pivot || 0; f.visible = true; f.geometry = this.shapes[figureFor(w.vis.pose)] || this.shapes[5]; f.quaternion.copy(w.quat); f.position.copy(w.pos); // it turns about its feet, the rider in a flip about the middle
      if (up > 0.005) { f.position.y += up; f.position.sub(_up.set(0, up, 0).applyQuaternion(w.quat)); }
    }
  }
  dispose() { for (const m of this.models) this.scene.remove(m.rider.root); this.models.length = 0; }
}
