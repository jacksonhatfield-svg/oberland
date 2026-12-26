// Trümmelloch: the cleft beside the Trümmelbach. Distances in metres from the mouth; +z runs into the mountain, y is up.
// Each station is a point on the floor line with the clear width and height there. `n` squares the section (2 round, 6 a slab),
// `rough` scales how broken the walls are, `mud` how much of the floor is mud.
export default {
  id: 'trummelloch', name: 'Trümmelloch',
  start: { s: 2.6 }, mouth: { s: 1.3 },
  look: { rock: [0.5, 0.46, 0.39], mud: [0.26, 0.17, 0.09], wet: 0.8, mist: 0.02, cold: 1 },
  // fallen blocks: distance along the passage, metres right of the thread, and size
  blocks: [{ s: 24.4, u: -1.25, r: 0.55 }, { s: 25.6, u: 1.2, r: 0.7 }, { s: 26.9, u: -1.0, r: 0.4 }, { s: 27.6, u: 1.0, r: 0.34 }, { s: 23.9, u: 1.4, r: 0.3 }, { s: 37.3, u: -0.8, r: 0.5 }, { s: 38.6, u: 0.75, r: 0.42 }, { s: 39.4, u: -0.2, r: 0.3 }],
  drips: [{ s: 22.4, u: 0.9, every: 2.3 }, { s: 24.1, u: -1.1, every: 3.7 }, { s: 23.2, u: -0.2, every: 6.1 }, { s: 34.6, u: 0.6, every: 4.4 }],
  passages: [{
    id: 'main',
    st: [
      // Ds Mul: the mouth. Daylight behind, a stooping walk down over wet cobbles.
      { p: [0, 0.1, -1.6], w: 2.5, h: 2.3, n: 2.6, rough: 1.3 },
      { p: [0, 0, 0], w: 2.0, h: 1.95, n: 2.6, rough: 1.3 },
      { p: [0.2, -0.35, 3], w: 1.5, h: 1.4, n: 2.8, rough: 1.2, mud: 0.3 },
      { p: [0.05, -0.75, 6], w: 1.15, h: 1.0, n: 3, mud: 0.5 },
      // Chrieche: hands and knees, then flat out under a slab
      { p: [-0.7, -1.0, 8.5], w: 0.92, h: 0.7, n: 3.2, mud: 0.7 },
      { p: [-1.7, -1.12, 11], w: 0.86, h: 0.68, n: 3.4, mud: 0.8, roll: 0.12 },
      { p: [-2.0, -1.3, 13.6], w: 0.9, h: 0.68, n: 3.6, mud: 0.8, roll: 0.08 },
      { p: [-1.6, -1.42, 15.4], w: 1.0, h: 0.66, n: 4, mud: 0.9, rough: 0.8 },
      { p: [-1.2, -1.52, 16.5], w: 1.1, h: 0.38, n: 5, mud: 0.9, rough: 0.6 },
      { p: [-0.8, -1.6, 18.2], w: 1.0, h: 0.35, n: 5.5, mud: 0.9, rough: 0.6 },
      { p: [-0.6, -1.62, 19.3], w: 1.5, h: 1.0, n: 3, mud: 0.6 },
      // Vorchammer: room to stand, and to hear the drips
      { p: [-0.5, -1.72, 21.5], w: 3.8, h: 2.4, n: 2.4, rough: 1.5, mud: 0.4 },
      { p: [-0.25, -1.7, 24.5], w: 3.3, h: 2.2, n: 2.4, rough: 1.5, mud: 0.3 },
      { p: [0.05, -1.68, 25.9], w: 2.9, h: 2.0, n: 2.5, rough: 1.4, mud: 0.3 },
      { p: [0.25, -1.62, 26.6], w: 1.1, h: 1.25, n: 2.8, rough: 1.1 },
      // Ds Nadelöhr: a slot. On the side, and only with the breath let out.
      { p: [0.5, -1.52, 27.7], w: 0.62, h: 0.72, n: 3, rough: 0.7 },
      { p: [0.6, -1.5, 28.5], w: 0.36, h: 0.56, n: 3.4, rough: 0.45 },
      { p: [0.66, -1.5, 29.2], w: 0.238, h: 0.52, n: 4, rough: 0.3 },
      { p: [0.7, -1.5, 29.9], w: 0.216, h: 0.5, n: 4, rough: 0.25 },
      { p: [0.7, -1.5, 30.6], w: 0.215, h: 0.49, n: 4, rough: 0.25 },
      { p: [0.66, -1.5, 31.2], w: 0.27, h: 0.52, n: 3.6, rough: 0.35 },
      { p: [0.6, -1.55, 32.0], w: 0.56, h: 0.74, n: 3, rough: 0.7 },
      // beyond: a small chamber, where the proof ends
      { p: [0.5, -1.7, 33.8], w: 2.6, h: 2.1, n: 2.4, rough: 1.4, mud: 0.3 },
      { p: [0.45, -1.7, 36.6], w: 2.2, h: 1.9, n: 2.4, rough: 1.4, mud: 0.3 },
      { p: [0.4, -1.5, 38.4], w: 0.3, h: 0.3, n: 2.2, rough: 1 },
    ],
  }],
};
