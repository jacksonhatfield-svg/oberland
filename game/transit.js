// Getting carried: boarding and riding cable cars, chairlifts and trains, and the trains themselves.
export class Transit {
  constructor(scene, world, data, game) { this.game = game; this.world = world; this.prompt = null; world.riding = null; }
  /** Runs before the sport on every fixed step. True while the player is being carried, and the sport then rests. */
  step(player, inp, dt) { return false; }
  update(dt, time, view, camera) {}
  setQuality(q) {}
}
