// Solid things: walls, roofs, tree trunks. Shared by every sport and by the camera.
export class Collision {
  constructor(data, terrain, buildings) { this.data = data; this.terrain = terrain; this.buildings = buildings; }
  /** Fraction 0..1 of the way from a to b that is free of trees, buildings and terrain (1 = clear). */
  segment(a, b, radius = 0.3) { return 1; }
}
