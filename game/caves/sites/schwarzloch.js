// Schwarzloch: black rock at the foot of the Mürrenfluh, and the hard one. In on the belly from the first metre; four places
// that pass only with the breath out; a long rift taken sideways that leans both ways; a drop gone down backwards. At the end
// a chamber where nothing drips. The way out is the way in. Stations as in trummelloch.js.
export default {
  id: 'schwarzloch', name: 'Schwarzloch',
  start: { s: 2.2 },
  exits: [{ in: 'main', s: 1.1, dir: -1 }],
  daylight: [{ in: 'main', s: 0, reach: 3.5 }],
  look: { rock: [0.1, 0.095, 0.095], mud: [0.07, 0.06, 0.05], wet: 0.3, mist: 0.01, cold: 0.8 },
  passages: [{
    id: 'main', deep: [20, 130],
    st: [
      { p: [0, 0.1, -1.4], w: 1.7, h: 1.2, n: 2.8, rough: 1.1, wet: 0.2 },
      { p: [0, 0, 0], w: 1.2, h: 0.8, n: 3, rough: 0.9, wet: 0.2 },
      { p: [0.2, -0.3, 3], w: 0.85, h: 0.64, n: 3.2, rough: 0.7, mud: 0.4 },
      // the first: flat, the roof on the back
      { p: [0.3, -0.5, 5.5], w: 0.95, h: 0.4, n: 4.5, rough: 0.5, mud: 0.5 },
      { p: [0.3, -0.55, 7], w: 1.0, h: 0.236, n: 6, rough: 0.25, mud: 0.5 },
      { p: [0.25, -0.55, 8.2], w: 1.0, h: 0.221, n: 6, rough: 0.2, mud: 0.5 },
      { p: [0.2, -0.55, 9.2], w: 0.95, h: 0.26, n: 5.5, rough: 0.25, mud: 0.5 },
      { p: [0.1, -0.6, 10.5], w: 1.1, h: 0.8, n: 3.2, rough: 0.7 },
      { p: [0, -0.7, 12], w: 1.7, h: 2.0, n: 2.6, nf: 4, rough: 1.1 },
      // d Chlack: thirty metres of rift, sideways, and never upright
      { p: [-0.3, -0.9, 14], w: 0.52, h: 2.7, n: 3, rough: 0.7 },
      { p: [-1.0, -1.4, 17], w: 0.34, h: 3.3, n: 3, roll: 0.32, rough: 0.5 },
      { p: [-1.6, -1.8, 19.5], w: 0.236, h: 3.0, n: 3.4, roll: 0.4, rough: 0.3 },
      { p: [-2.0, -2.2, 22], w: 0.36, h: 3.5, n: 3, roll: -0.22, rough: 0.5 },
      { p: [-1.4, -2.8, 25], w: 0.33, h: 3.1, n: 3, roll: -0.44, rough: 0.5 },
      { p: [-0.6, -3.3, 28], w: 0.3, h: 2.9, n: 3, roll: -0.2, rough: 0.4 },
      { p: [0, -3.7, 30.5], w: 0.238, h: 2.7, n: 3.4, roll: 0.26, rough: 0.3 },
      { p: [0.4, -4.0, 32.5], w: 0.4, h: 2.4, n: 3, roll: 0.3, rough: 0.5 },
      { p: [0.6, -4.2, 34.5], w: 1.7, h: 1.2, n: 3, rough: 0.9, mud: 0.3 },
      { p: [0.9, -4.3, 35.3], w: 1.6, h: 1.1, n: 3, rough: 0.9, mud: 0.3 },
      // down, backwards
      { p: [1.2, -4.55, 36.0], w: 0.62, h: 0.5, n: 3.2, rough: 0.5 },
      { p: [2.0, -5.4, 37.2], w: 0.5, h: 0.44, n: 3.4, rough: 0.4 },
      { p: [2.9, -6.4, 38.3], w: 0.52, h: 0.45, n: 3.4, rough: 0.4 },
      { p: [3.6, -7.3, 39.3], w: 0.6, h: 0.5, n: 3.2, rough: 0.5 },
      { p: [4.2, -7.42, 40.5], w: 1.3, h: 1.0, n: 3, rough: 0.8, mud: 0.4 },
      // the last: wide, and lower than a chest
      { p: [4.4, -7.5, 42.5], w: 1.5, h: 0.3, n: 7, rough: 0.3, mud: 0.6 },
      { p: [4.5, -7.5, 44.0], w: 1.3, h: 0.219, n: 8, rough: 0.2, mud: 0.6 },
      { p: [4.5, -7.5, 45.2], w: 1.3, h: 0.218, n: 8, rough: 0.2, mud: 0.6 },
      { p: [4.4, -7.5, 46.4], w: 1.4, h: 0.3, n: 7, rough: 0.3, mud: 0.6 },
      { p: [4.3, -7.6, 48.1], w: 1.6, h: 0.95, n: 3, rough: 0.8 },
      // d Stilli: nothing drips here. Someone has been, and arranged things.
      { p: [4.2, -7.8, 50.5], w: 5.0, h: 4.0, n: 2.3, nf: 5, rough: 1.3, wet: 0.05 },
      { p: [4.0, -7.9, 54.1], w: 6.2, h: 5.2, n: 2.2, nf: 5, rough: 1.4, wet: 0.05 },
      { p: [3.9, -7.8, 57.3], w: 3.2, h: 2.6, n: 2.4, nf: 5, rough: 1.2, wet: 0.05 },
      { p: [3.8, -7.6, 58.9], w: 0.3, h: 0.3, n: 2.4 },
    ],
  }],
  links: [],
  route: [{ go: 61.5 }], far: [{ go: 61.5 }],
  blocks: [{ s: 57.4, u: -1.6, r: 0.5 }, { s: 60.3, u: 1.9, r: 0.6 }],
  props: [
    { kind: 'boot', s: 13.4, u: 0.4, yaw: 1.1 }, { kind: 'rope', s: 38.1, wall: 'right', up: 0.8 },
    { kind: 'skull', s: 59.0, u: 0, yaw: 3.14, up: 0.5 }, { kind: 'cairn', s: 58.8, u: 0 }, { kind: 'candle', s: 58.2, u: -0.7 }, { kind: 'candle', s: 58.2, u: 0.7 }, { kind: 'candle', s: 59.8, u: -0.7 }, { kind: 'candle', s: 59.8, u: 0.7 },
    { kind: 'bones', s: 61.0, u: -1.3, seed: 5 }, { kind: 'bones', s: 61.3, u: 1.2, seed: 8 }, { kind: 'mark', s: 61.6, wall: 'left', up: 1.3, text: 'NIT ALLEI' },
  ],
  eyes: [{ s: 34.6, up: 1.4, near: 4, far: 11 }, { s: 62.0, u: -0.6, up: 1.1, near: 5, far: 12 }],
  drips: [],
};
