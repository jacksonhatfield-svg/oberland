// Stoubloch: a dry old passage in the wall north of the Staubbach. The easy one: a walk in, one long flat-out crawl under a
// slab (the Briefchaschte), and a chamber with a hole in its roof where the day comes down. Stations as in trummelloch.js.
export default {
  id: 'stoubloch', name: 'Stoubloch',
  start: { s: 2.6 },
  exits: [{ in: 'main', s: 1.3, dir: -1 }],
  // light also falls down the pot at the far end: no way out, but a place the sky can be seen from
  daylight: [{ in: 'main', s: 0, reach: 6 }, { in: 'main', s: 35.2, reach: 3.2, card: false, up: 7 }, { in: 'pot', s: 9.2, reach: 7 }],
  look: { rock: [0.56, 0.52, 0.44], mud: [0.34, 0.27, 0.18], wet: 0.25, mist: 0.012, cold: 0.5, shaft: { pos: [0, 7.5, 33.2], col: [0.75, 0.8, 0.85], reach: 9 } },
  beams: [{ top: [0.5, 13.4, 33.3], foot: [-0.25, -1.45, 33.0], r0: 0.3, r1: 0.8, col: [0.9, 0.93, 1.0], power: 1.3 }],
  passages: [{
    id: 'main', deep: [0, 22],
    st: [
      { p: [0, 0.1, -1.6], w: 2.4, h: 2.2, n: 2.6, rough: 1.2, wet: 0.2 },
      { p: [0, 0, 0], w: 2.0, h: 1.95, n: 2.6, rough: 1.2, wet: 0.2 },
      // a passage to walk down, as few are
      { p: [0.3, -0.2, 4], w: 1.6, h: 1.95, n: 2.4, rough: 1.1, mud: 0.3 },
      { p: [1.2, -0.5, 8], w: 1.4, h: 1.85, n: 2.4, rough: 1.1, mud: 0.3 },
      { p: [1.4, -0.8, 12], w: 1.3, h: 1.5, n: 2.6, mud: 0.4 },
      { p: [0.7, -1.0, 15.5], w: 1.25, h: 1.16, n: 2.8, mud: 0.5 },
      { p: [0.25, -1.1, 18], w: 1.6, h: 0.72, n: 3.4, mud: 0.6 },
      // dr Briefchaschte: a slab a forearm above the floor, and nine metres of it
      { p: [0.0, -1.15, 19.6], w: 2.4, h: 0.34, n: 6, mud: 0.7, rough: 0.5 },
      { p: [-0.3, -1.2, 22.5], w: 2.6, h: 0.31, n: 7, mud: 0.7, rough: 0.4 },
      { p: [-0.5, -1.2, 25.5], w: 2.2, h: 0.33, n: 6, mud: 0.7, rough: 0.5 },
      { p: [-0.4, -1.25, 28], w: 1.8, h: 0.62, n: 3.6, mud: 0.5 },
      // d Liechtchammer: under a pot that opens to the sky
      { p: [-0.25, -1.4, 30], w: 3.2, h: 3.6, n: 2.3, nf: 5, rough: 1.4, mud: 0.3 },
      { p: [-0.1, -1.5, 33], w: 3.6, h: 8.5, n: 2.1, nf: 5, rough: 1.5, mud: 0.3 },
      { p: [0.05, -1.5, 35.6], w: 2.8, h: 3.2, n: 2.3, nf: 5, rough: 1.4, mud: 0.3 },
      { p: [0.2, -1.3, 37.2], w: 0.3, h: 0.3, n: 2.4 },
    ],
  }, {
    // ds Chämmerli: somebody kept a candle here
    id: 'nische', deep: [9, 14],
    st: [
      { p: [0.9, -0.42, 7.6], w: 1.0, h: 0.9, n: 3, mud: 0.4 },
      { p: [-0.6, -0.3, 8.6], w: 0.74, h: 0.66, n: 3.2, mud: 0.5, rough: 0.7 },
      { p: [-2.0, -0.2, 9.4], w: 0.74, h: 0.6, n: 3.2, mud: 0.5, rough: 0.7 },
      { p: [-3.2, -0.2, 10.6], w: 1.7, h: 1.3, n: 2.6, nf: 4, rough: 1.1 },
      { p: [-3.8, -0.15, 11.8], w: 0.3, h: 0.3, n: 2.4 },
    ],
  }, {
    // the pot over the Liechtchammer: nine metres of shaft with the sky at the top of it. Nobody gets up there.
    id: 'pot', opens: 'main',
    st: [
      { p: [0.25, 4.6, 33.2], w: 1.5, h: 1.3, n: 2.4, rough: 1.3, wet: 0.2 },
      { p: [0.4, 7.0, 33.25], w: 1.15, h: 1.0, n: 2.4, rough: 1.3, wet: 0.2 },
      { p: [0.6, 9.6, 33.3], w: 0.85, h: 0.8, n: 2.5, rough: 1.2, wet: 0.2 },
      { p: [0.85, 12.2, 33.3], w: 0.95, h: 0.85, n: 2.4, rough: 1.3, wet: 0.2 },
      { p: [1.0, 13.8, 33.3], w: 1.5, h: 1.3, n: 2.3, rough: 1.4, wet: 0.2 },
    ],
  }],
  links: [{ from: 'main', s: 9.2, side: 'right', to: 'nische' }],
  route: [{ into: 'nische' }, { go: 4.4 }, { out: true }, { go: 38 }],
  far: [{ go: 38 }],
  blocks: [{ s: 34.2, u: 1.0, r: 0.4 }, { s: 36.4, u: -0.9, r: 0.5 }, { s: 37.8, u: 0.8, r: 0.35 }],
  props: [
    { kind: 'cairn', s: 20.6, u: 0.5 }, { kind: 'skeleton', s: 35.2, u: -0.3, yaw: 0.8, seed: 4 }, { kind: 'bones', s: 36.4, u: 0.6, seed: 9 },
    { kind: 'candle', in: 'nische', s: 4.9, wall: 'left', up: 0.5 }, { kind: 'mark', in: 'nische', s: 5.0, wall: 'right', up: 0.75, text: '1887  J.B.' },
  ],
  drips: [{ s: 35.5, u: 0.4, every: 5.5 }],
};
