// Weather: cloud, snowfall, valley fog and wind.
export class Weather {
  constructor(scene, world, sky, game) { this.kind = 'clear'; world.wind = { x: 0, z: 0, speed: 0 }; }
  set(kind) { this.kind = kind; }
  update(dt, time, view, camera) {}
  setQuality(q) {}
}
