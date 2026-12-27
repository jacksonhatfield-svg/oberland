// Wyssbrunnen: where a stream comes out of the hill above Stechelberg. Up the stream in it, under three low roofs with less
// air each time, up beside a cascade, to the pot the water rises in. Stations as in trummelloch.js.
export default {
  id: 'wyssbrunnen', name: 'Wyssbrunnen',
  start: { s: 2.6 },
  exits: [{ in: 'main', s: 1.3, dir: -1 }],
  daylight: [{ in: 'main', s: 0, reach: 5 }],
  look: { rock: [0.44, 0.43, 0.4], mud: [0.2, 0.17, 0.13], wet: 1, mist: 0.035, cold: 1.4, shaft: { pos: [-0.6, 3.4, 54.5], col: [0.1, 0.42, 0.4], reach: 10 } },
  fallIn: 'main',
  passages: [{
    id: 'main', deep: [0, 75],
    st: [
      { p: [0, 0.1, -1.6], w: 2.6, h: 2.0, n: 2.6, rough: 1.2, wet: 1 },
      { p: [0, 0, 0], w: 2.2, h: 1.85, n: 2.6, nf: 4, rough: 1.2, wet: 1 },
      { p: [0.5, -0.1, 4], w: 1.8, h: 1.8, n: 2.6, nf: 4, rough: 1.0, wet: 1 },
      { p: [1.5, -0.12, 8], w: 1.6, h: 1.6, n: 2.6, nf: 4, rough: 1.0, wet: 1 },
      // the first low roof: air enough, and the first taste of how cold it is
      { p: [2.0, -0.4, 11], w: 1.8, h: 0.95, n: 3.4, nf: 4, rough: 0.7, wet: 1 },
      { p: [2.2, -0.2, 13.2], w: 2.0, h: 1.7, n: 2.6, nf: 4, rough: 1.0, wet: 1 },
      { p: [1.6, -0.15, 17], w: 1.7, h: 1.6, n: 2.6, nf: 4, rough: 1.0, wet: 1 },
      // the second: a hand of air, for four metres
      { p: [0.8, -0.45, 20], w: 1.6, h: 0.97, n: 3.6, nf: 4, rough: 0.6, wet: 1 },
      { p: [0.4, -0.47, 22.5], w: 1.6, h: 0.97, n: 3.6, nf: 4, rough: 0.6, wet: 1 },
      { p: [0.2, -0.2, 25], w: 2.2, h: 2.0, n: 2.6, nf: 4, rough: 1.1, wet: 1 },
      // d Stübi: the stream comes down the back wall, and the way goes up beside it
      { p: [0, -0.15, 28], w: 4.2, h: 5.4, n: 2.3, nf: 5, rough: 1.5, wet: 1 },
      { p: [0.25, 0.3, 30.0], w: 1.2, h: 1.0, n: 2.8, rough: 0.9, wet: 1 },
      { p: [0.5, 1.9, 30.5], w: 0.82, h: 0.66, n: 3, rough: 0.7, wet: 1 },
      { p: [0.55, 3.5, 30.7], w: 0.82, h: 0.66, n: 3, rough: 0.7, wet: 1 },
      { p: [0.4, 4.34, 31.9], w: 1.3, h: 1.0, n: 2.8, nf: 4, rough: 0.9, wet: 1 }, // the lip the upper water stands behind, and spills over
      { p: [0, 4.0, 34.5], w: 1.5, h: 1.25, n: 2.8, nf: 4, rough: 0.9, wet: 1 },
      // the third: the roof on the water but for a finger. Head back, mouth to the rock.
      { p: [-0.5, 3.62, 37.5], w: 1.5, h: 0.9, n: 3.8, nf: 4, rough: 0.5, wet: 1 },
      { p: [-0.8, 3.62, 39.5], w: 1.5, h: 0.89, n: 3.8, nf: 4, rough: 0.5, wet: 1 },
      { p: [-0.9, 3.9, 41.5], w: 2.0, h: 1.7, n: 2.6, nf: 4, rough: 1.0, wet: 1 },
      // dr Quelltopf: the water comes up out of the floor of the mountain here, and it is not black
      { p: [-0.8, 3.9, 44.5], w: 5.0, h: 4.2, n: 2.3, nf: 5, rough: 1.4, wet: 1 },
      { p: [-0.7, 3.5, 49], w: 7.0, h: 5.5, n: 2.2, nf: 5, rough: 1.5, wet: 1 },
      { p: [-0.6, 3.2, 54], w: 6.0, h: 5.0, n: 2.2, nf: 5, rough: 1.5, wet: 1 },
      { p: [-0.5, 4.2, 58], w: 0.4, h: 0.4, n: 2.4 },
    ],
  }],
  links: [],
  water: [{ in: 'main', s0: 1.6, s1: 30.4, level: 0.26, flow: 0.7 }, { in: 'main', s0: 39.6, s1: 62, level: 0.27, flow: 0.4 }],
  falls: [{ top: [0.45, 4.2, 31.6], foot: [0.1, 0.25, 29.4], width: 1.3, power: 0.5 }],
  route: [{ go: 58 }], far: [{ go: 58 }],
  blocks: [{ s: 29.6, u: -1.5, r: 0.5 }, { s: 30.8, u: 1.5, r: 0.45 }, { s: 53, u: -2.3, r: 0.7 }, { s: 56.5, u: 2.5, r: 0.9 }],
  props: [{ kind: 'rope', s: 32.6, wall: 'left', up: 1.4 }, { kind: 'bones', s: 29.4, u: 0.9, seed: 3 }, { kind: 'cairn', s: 51.5, u: -1.6 }],
  eyes: [{ s: 61, u: 1.2, up: 0.45, near: 6, far: 13 }],
  drips: [{ s: 14, u: 0.3, every: 3.1 }, { s: 29.5, u: -0.5, every: 4.3 }, { s: 53, u: 1.5, every: 6.7 }],
};
