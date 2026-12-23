// Reasons to explore: discoveries and stamps, timed lines with a ghost, The Descent, wingsuit runs.
export class Explore {
  constructor(game, data, scene) {
    this.game = game; this.stamps = []; this.lines = []; this.active = null; this.descent = null; this.prompt = null;
  }
  start(id) {}
  stop() {}
  /** After every fixed physics step. */
  step(player, dt) {}
  /** Once per drawn frame. */
  update(dt, view, camera) {}
}
