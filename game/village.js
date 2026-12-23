// The village you can stop in: the ski shop, the bar and its balcony.
export class Village {
  constructor(scene, world, data, game) { this.game = game; this.world = world; this.prompt = null; }
  /** Runs before the sport on every fixed step. True while the player is sitting down or in the shop, and the sport then rests. */
  step(player, inp, dt) { return false; }
  update(dt, time, view, camera) {}
  setQuality(q) {}
}
