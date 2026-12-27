// Trümmelloch: the cleft beside the Trümmelbach, and the way through the mountain to the fall inside it.
// Distances in metres from the mouth; +z runs into the mountain, y is up. Each station is a point on the floor line with the
// clear width and height there. `n` squares the section (2 round, 6 a slab) and `nf` the floor alone, `roll` leans it over,
// `rough` scales how broken the walls are, `mud` how much of the floor is mud.
const TURN = Math.PI;

// Ds Wendel: a tube that winds down round itself. Nobody comes out of it sure which way they are facing.
const wendel = []; { const cx = 2.1, cz = 50, r = 1.8, turns = 1.15; for (let i = 0; i <= 9; i++) { const f = i / 9, a = TURN - f * turns * 2 * TURN; wendel.push({ p: [cx + r * Math.cos(a), -4.7 - 4.3 * f, cz + r * Math.sin(a)], w: 0.86, h: 0.78, n: 2.6, roll: -0.26, mud: 0.5, rough: 0.8 }); } }

export default {
  id: 'trummelloch', name: 'Trümmelloch',
  start: { s: 2.6 },
  exits: [{ in: 'main', s: 1.3, dir: -1 }, { in: 'chemi', s: 30.9, dir: 1, to: { x: 4905, z: 4741, yaw: -1.75 } }],
  daylight: [{ in: 'main', s: 0, reach: 5 }, { in: 'chemi', s: 32.2, reach: 5 }, { in: 'schlot', s: 29.4, reach: 3, power: 0.04, glow: [1.5, 2.1, 2.9] }],
  look: { rock: [0.5, 0.46, 0.39], mud: [0.26, 0.17, 0.09], wet: 0.8, mist: 0.02, cold: 1, shaft: { pos: [42.2, 14.5, 89.9], col: [0.16, 0.3, 0.5], reach: 34 } },
  passages: [{
    id: 'main', deep: [0, 88],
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
      { p: [-0.5, -1.72, 21.5], w: 3.8, h: 2.4, n: 2.4, nf: 4, rough: 1.5, mud: 0.4 },
      { p: [-0.25, -1.7, 24.5], w: 3.3, h: 2.2, n: 2.4, nf: 4, rough: 1.5, mud: 0.3 },
      { p: [0.05, -1.68, 25.9], w: 2.9, h: 2.0, n: 2.5, nf: 4, rough: 1.4, mud: 0.3 },
      { p: [0.25, -1.62, 26.6], w: 1.1, h: 1.25, n: 2.8, rough: 1.1 },
      // Ds Nadelöhr: a slot. On the side, and only with the breath let out.
      { p: [0.5, -1.52, 27.7], w: 0.62, h: 0.72, n: 3, rough: 0.7 },
      { p: [0.6, -1.5, 28.5], w: 0.36, h: 0.56, n: 3.4, rough: 0.45 },
      { p: [0.66, -1.5, 29.2], w: 0.238, h: 0.52, n: 4, rough: 0.3 },
      { p: [0.7, -1.5, 29.9], w: 0.216, h: 0.5, n: 4, rough: 0.25 },
      { p: [0.7, -1.5, 30.6], w: 0.215, h: 0.49, n: 4, rough: 0.25 },
      { p: [0.66, -1.5, 31.2], w: 0.27, h: 0.52, n: 3.6, rough: 0.35 },
      { p: [0.6, -1.55, 32.0], w: 0.56, h: 0.74, n: 3, rough: 0.7 },
      // Atemchammer: somewhere to get the breath back. Something else stopped here once, and stayed.
      { p: [0.5, -1.7, 33.8], w: 2.6, h: 2.1, n: 2.4, nf: 4, rough: 1.4, mud: 0.3 },
      { p: [0.45, -1.72, 36.0], w: 2.4, h: 2.0, n: 2.4, nf: 4, rough: 1.4, mud: 0.3 },
      // Dr Schlitz: a rift a foot wide and three times a man's height, which leans one way and then the other
      { p: [0.2, -1.8, 37.6], w: 0.9, h: 2.6, n: 2.6, rough: 1.0 },
      { p: [-0.3, -2.2, 39.5], w: 0.42, h: 3.2, n: 3, roll: 0.2, rough: 0.7 },
      { p: [-1.2, -2.9, 42], w: 0.36, h: 3.6, n: 3, roll: 0.36, rough: 0.6 },
      { p: [-1.4, -3.6, 44.5], w: 0.38, h: 3.4, n: 3, roll: 0.4, rough: 0.6 },
      { p: [-0.7, -4.2, 46.6], w: 0.4, h: 3.0, n: 3, roll: -0.22, rough: 0.6 },
      { p: [-0.1, -4.5, 48.2], w: 0.44, h: 2.6, n: 3, roll: -0.34, rough: 0.7 },
      { p: [0.25, -4.62, 49.3], w: 0.8, h: 1.2, n: 2.8, roll: -0.2, rough: 0.9, mud: 0.3 },
      ...wendel,
      // the turning place below the Wendel: the last room to face the other way before the drop
      { p: [1.75, -9.05, 51.98], w: 1.7, h: 1.05, n: 3, mud: 0.6 },
      { p: [2.5, -9.12, 52.53], w: 1.8, h: 1.1, n: 3, mud: 0.6 },
      // Ds Chnöi: a knee of rock, steep and crooked. It is gone down backwards, boots first, looking at where one has been.
      { p: [3.05, -9.25, 52.95], w: 0.62, h: 0.52, n: 3, rough: 0.6 },
      { p: [3.7, -10.0, 53.9], w: 0.52, h: 0.45, n: 3.2, rough: 0.5 },
      { p: [4.7, -10.8, 54.0], w: 0.54, h: 0.48, n: 3.2, rough: 0.5 },
      { p: [5.5, -11.25, 54.8], w: 1.3, h: 1.1, n: 3, mud: 0.4 },
      // Ds Seeli: black water to the chest and the roof a hand above it
      { p: [6.9, -11.3, 55.8], w: 1.5, h: 1.05, n: 3, nf: 4, mud: 0.8, rough: 0.7, wet: 1 },
      { p: [10.2, -11.34, 58.3], w: 1.6, h: 1.04, n: 3, nf: 4, mud: 0.8, rough: 0.7, wet: 1 },
      { p: [13.2, -11.36, 60.2], w: 1.4, h: 1.0, n: 3.4, nf: 4, mud: 0.8, rough: 0.6, wet: 1 },
      { p: [15.4, -11.36, 62.0], w: 1.4, h: 1.0, n: 3.4, nf: 4, mud: 0.8, rough: 0.6, wet: 1 },
      { p: [18.4, -11.34, 64.2], w: 1.7, h: 1.1, n: 3, nf: 4, mud: 0.7, rough: 0.8, wet: 1 },
      { p: [20.5, -10.5, 65.7], w: 3.2, h: 2.0, n: 2.6, nf: 4, rough: 1.3, wet: 1 },
      { p: [22.2, -10.9, 66.9], w: 5.5, h: 4.5, n: 2.4, nf: 4, rough: 1.5, wet: 1 },
    ],
  }, {
    // d Trümmelhalle: the mountain is hollow here, and the Trümmelbach falls through the middle of it
    id: 'halle', deep: [88, 130], around: 1.9,
    st: [
      { p: [20.5, -10.5, 65.7], w: 3.2, h: 2.0, n: 2.6, nf: 4, rough: 1.3, wet: 1 },
      { p: [23.7, -11.6, 68.1], w: 11, h: 9, n: 2.3, nf: 12, rough: 1.6, wet: 1 },
      { p: [30.2, -12.6, 72.8], w: 23, h: 25, n: 2.2, nf: 12, rough: 1.7, wet: 1 },
      { p: [38.3, -13.6, 78.7], w: 26, h: 30, n: 2.2, nf: 12, rough: 1.7, wet: 1, mud: 0.2 },
      { p: [46.4, -13.3, 84.6], w: 23, h: 26, n: 2.2, nf: 12, rough: 1.7, wet: 1 },
      { p: [52.9, -12.6, 89.3], w: 13, h: 11, n: 2.3, nf: 12, rough: 1.6, wet: 1 },
      { p: [57.0, -12.2, 92.2], w: 2.2, h: 2, n: 2.4, rough: 1.2 },
    ],
  }, {
    // dr Schlot: the shaft the water comes down, leaning back into the mountain, with a coin of sky at the top of it. From the
    // shore of the lake one looks straight up it. Nobody gets up there.
    id: 'schlot', opens: 'halle',
    st: [
      { p: [40.8, 5.5, 86.85], w: 3.6, h: 3.2, n: 2.3, rough: 1.6, wet: 1 },
      { p: [42.1, 12, 89.7], w: 3.2, h: 2.8, n: 2.3, rough: 1.6, wet: 1 },
      { p: [43.5, 19, 92.8], w: 2.6, h: 2.3, n: 2.4, rough: 1.5, wet: 1 },
      { p: [44.9, 26, 95.9], w: 2.2, h: 2.0, n: 2.4, rough: 1.4, wet: 1 },
      { p: [46.1, 32, 98.5], w: 2.6, h: 2.3, n: 2.3, rough: 1.5, wet: 1 },
    ],
  }, {
    // ds Tor: behind the fall, a way that somebody made
    id: 'tor', deep: [124, 140],
    st: [
      { p: [38.9, -13.5, 89.9], w: 2.2, h: 1.9, n: 2.6, nf: 4, rough: 1.2, wet: 1 },
      { p: [36.2, -13.35, 93.6], w: 1.6, h: 1.4, n: 2.8, rough: 1.0, wet: 1 },
      { p: [34.3, -13.25, 96.2], w: 1.0, h: 0.86, n: 3, rough: 0.8, mud: 0.4 },
      { p: [33.1, -13.2, 98.9], w: 0.92, h: 0.7, n: 3.2, rough: 0.7, mud: 0.5, wet: 0.5 },
      { p: [33.3, -13.2, 101.2], w: 1.5, h: 2.0, n: 3.4, nf: 5, rough: 0.5, wet: 0.2 },
      { p: [33.5, -13.2, 103.0], w: 1.3, h: 2.1, n: 5, nf: 6, rough: 0.2, wet: 0.1 },
      { p: [33.6, -13.2, 104.3], w: 1.2, h: 2.1, n: 6, nf: 6, rough: 0.12, wet: 0.1 },
    ],
  }, {
    // ds Chemi and dr Windgang: up a chimney out of the hall, and along the draught to a hole in the cliff a hundred metres up
    id: 'chemi', deep: [118, 6],
    st: [
      { p: [54.2, -12.6, 84.1], w: 1.7, h: 1.4, n: 2.8, rough: 1.1, wet: 1 },
      { p: [56.5, -12.4, 80.9], w: 0.95, h: 0.8, n: 3, rough: 0.8, wet: 0.8 },
      { p: [57.6, -12.25, 79.4], w: 0.82, h: 0.74, n: 3, rough: 0.7 },
      { p: [58.05, -11.3, 78.85], w: 0.76, h: 0.62, n: 3, rough: 0.6 },
      { p: [58.1, -8.2, 78.8], w: 0.72, h: 0.6, n: 3, rough: 0.6 },
      { p: [57.95, -4.6, 78.9], w: 0.78, h: 0.62, n: 3, rough: 0.6 },
      { p: [58.1, -1.6, 78.75], w: 0.74, h: 0.6, n: 3, rough: 0.6 },
      { p: [58.6, -0.5, 77.7], w: 1.35, h: 0.92, n: 3, rough: 0.8, wet: 0.4 }, // room to turn at the head of the chimney: coming down from the top door it is backed into
      { p: [59.5, -0.3, 75.5], w: 0.76, h: 0.56, n: 3.2, rough: 0.7, mud: 0.3, wet: 0.3 },
      { p: [61.5, -0.1, 72.6], w: 0.8, h: 0.56, n: 3.2, rough: 0.7, mud: 0.3, wet: 0.3 },
      { p: [64.0, 0.2, 70.2], w: 0.95, h: 0.72, n: 3, rough: 0.9, wet: 0.2 },
      { p: [65.9, 0.4, 68.6], w: 1.5, h: 1.3, n: 2.8, rough: 1.2, wet: 0.2 },
      { p: [67.4, 0.5, 67.5], w: 2.2, h: 1.9, n: 2.6, rough: 1.3, wet: 0.1 },
    ],
  }, {
    // dr Lättgang: a mud tube off the Vorchammer. Somebody sat at the end of it with a lamp, in 1912.
    id: 'latt', deep: [26, 38],
    st: [
      { p: [0.5, -1.66, 23.2], w: 1.3, h: 0.9, n: 3, mud: 0.8 },
      { p: [2.6, -1.5, 23.6], w: 0.72, h: 0.56, n: 3.2, mud: 0.9, rough: 0.6 },
      { p: [4.6, -1.2, 24.6], w: 0.68, h: 0.5, n: 3.4, mud: 1, rough: 0.5 },
      { p: [6.2, -0.95, 26.2], w: 0.72, h: 0.56, n: 3.2, mud: 0.9, rough: 0.6 },
      { p: [7.4, -0.85, 28.0], w: 1.6, h: 1.25, n: 2.8, nf: 4, mud: 0.5, rough: 1.0, wet: 0.4 },
      { p: [8.0, -0.82, 29.5], w: 1.4, h: 1.15, n: 2.8, nf: 4, mud: 0.4, rough: 1.0, wet: 0.4 },
      { p: [8.25, -0.7, 30.4], w: 0.3, h: 0.3, n: 2.4 },
    ],
  }, {
    // d Gruft: under a pot that opens somewhere on the mountain. For as long as there have been chamois, some have fallen in.
    id: 'gruft', deep: [66, 76],
    st: [
      { p: [2.6, -9.1, 52.0], w: 1.1, h: 0.85, n: 3, mud: 0.6 },
      { p: [3.9, -9.0, 50.4], w: 0.72, h: 0.56, n: 3.2, mud: 0.7, rough: 0.6 },
      { p: [5.2, -8.95, 48.6], w: 0.76, h: 0.6, n: 3.2, mud: 0.6, rough: 0.7 },
      { p: [6.2, -9.0, 46.8], w: 2.7, h: 2.3, n: 2.4, nf: 4, mud: 0.5, rough: 1.4 },
      { p: [6.6, -9.0, 44.9], w: 2.5, h: 3.4, n: 2.2, nf: 4, mud: 0.5, rough: 1.5 },
      { p: [6.8, -8.9, 43.7], w: 0.3, h: 0.3, n: 2.4 },
    ],
  }],
  // the way a scripted caver is sent to prove it can all be done (tools/caves.mjs): every side passage, then up and out
  route: [{ into: 'latt' }, { go: 9.8 }, { out: true }, { into: 'gruft' }, { go: 8 }, { out: true }, { go: 'end' }, { into: 'tor' }, { go: 14.6 }, { out: true }, { into: 'chemi' }, { go: 'exit' }],
  far: [{ go: 'end' }, { go: 30 }],
  links: [
    { from: 'main', to: 'halle', enter: 1.5 },
    { from: 'main', s: 25.6, side: 'left', to: 'latt' },
    { from: 'main', s: 68.4, side: 'left', to: 'gruft' },
    { from: 'halle', s: 29.3, side: 'right', to: 'tor', reach: 2 },
    { from: 'halle', s: 38, side: 'left', to: 'chemi', reach: 1.8 },
  ],
  // water lying level: where, and how deep over the floor at its near end
  water: [{ in: 'main', s0: 74.3, s1: 91.2, level: 0.7, flow: 0.05 }, { in: 'halle', s0: 13, s1: 36, level: 0.1, flow: 0.3, milk: 0.25 }],
  falls: [{ top: [41.9, 11.4, 89.3], foot: [41.5, -12.6, 88.2], width: 2.4, power: 1 }],
  // fallen blocks: distance along the passage, metres right of the thread, and size
  blocks: [
    { s: 24.3, u: 1.15, r: 0.45 }, { s: 26.4, u: 1.1, r: 0.55 }, { s: 27.7, u: -1.05, r: 0.36 }, { s: 37.2, u: -0.85, r: 0.4 }, { s: 38.5, u: 0.85, r: 0.36 },
    { in: 'halle', s: 6.5, u: -2.8, r: 1.1 }, { in: 'halle', s: 8.2, u: 3.4, r: 1.6 }, { in: 'halle', s: 10.5, u: -5.5, r: 2.2 }, { in: 'halle', s: 12, u: 6.2, r: 1.3 }, { in: 'halle', s: 13.5, u: 1.8, r: 0.8 }, { in: 'halle', s: 15, u: -8.5, r: 2.8 },
    { in: 'halle', s: 16.5, u: -2.6, r: 1.2 }, { in: 'halle', s: 18, u: 8.2, r: 2.4 }, { in: 'halle', s: 20.5, u: -6.4, r: 1.7 }, { in: 'halle', s: 22, u: -10.4, r: 2.6 }, { in: 'halle', s: 23.5, u: 2.4, r: 0.7 }, { in: 'halle', s: 26, u: -4.2, r: 1.4 },
    { in: 'halle', s: 27.5, u: -9.2, r: 2.1 }, { in: 'halle', s: 31, u: -6.8, r: 1.8 }, { in: 'halle', s: 33, u: 4.6, r: 1.5 }, { in: 'halle', s: 34.5, u: -2.4, r: 1.0 }, { in: 'halle', s: 33.6, u: 5.6, r: 1.6 }, { in: 'halle', s: 41.2, u: 2.2, r: 1.0 }, { in: 'halle', s: 42, u: -1.6, r: 0.8 },
    { in: 'gruft', s: 6.6, u: 0.8, r: 0.4 }, { in: 'gruft', s: 8.2, u: -0.7, r: 0.5 },
  ],
  // what has been left behind, by whoever and whatever came before
  props: [
    { kind: 'cairn', s: 25.3, u: -1.15 },
    { kind: 'lamp', in: 'latt', s: 9.7, u: 0.35, yaw: 0.6 }, { kind: 'candle', in: 'latt', s: 10.1, wall: 'right', up: 0.4 }, { kind: 'mark', in: 'latt', s: 9.9, wall: 'left', up: 0.62, text: '1912  H.G.' }, { kind: 'boot', in: 'latt', s: 9.2, u: -0.4, yaw: 2.2 },
    { kind: 'bones', s: 37.6, u: 0.75, seed: 2 }, { kind: 'rope', s: 39.7, wall: 'left', up: 1.6 },
    { kind: 'skeleton', in: 'gruft', s: 7.2, u: -0.5, yaw: 0.9, seed: 1 }, { kind: 'skull', in: 'gruft', s: 7.9, u: 0.6, yaw: 2.4 }, { kind: 'skull', in: 'gruft', s: 6.9, u: 0.95, yaw: -0.7, seed: 6 }, { kind: 'bones', in: 'gruft', s: 7.6, u: 0.1, seed: 3 }, { kind: 'bones', in: 'gruft', s: 8.4, u: -0.7, seed: 4 }, { kind: 'bones', in: 'gruft', s: 6.6, u: -0.8, seed: 7 },
    { kind: 'bones', in: 'halle', s: 12.4, u: 2.6, seed: 11 }, { kind: 'skull', in: 'halle', s: 20.5, u: -3.2, yaw: 1.3 }, { kind: 'cairn', in: 'halle', s: 29.2, u: 9.6 }, { kind: 'cairn', in: 'halle', s: 37.4, u: -6.3 },
    { kind: 'candle', in: 'tor', s: 6.6, wall: 'left', up: 0.5 }, { kind: 'candle', in: 'tor', s: 11.2, wall: 'right', up: 0.4 }, { kind: 'door', in: 'tor', s: 15.9 },
    { kind: 'rope', in: 'chemi', s: 6.6, wall: 'right', up: 1.3 },
  ],
  // what little day finds its way down the fall from the gorge above
  beams: [{ top: [45.1, 29.4, 96.4], foot: [37.0, -12.9, 77.9], r0: 0.6, r1: 2.3, col: [0.4, 0.6, 0.95], power: 0.16 }],
  // where the beam is sometimes given back from the dark: the far end of the rift, the bone pit, up the chimney, across the hall
  eyes: [{ s: 52.4, up: 0.9, near: 5, far: 14 }, { in: 'gruft', s: 8.6, u: 0.5, up: 0.35, near: 3.5, far: 9 }, { in: 'chemi', s: 17.4, up: 0.3, near: 4, far: 12 }, { in: 'halle', s: 34, u: -7.5, up: 2.6, near: 10, far: 30 }, { in: 'tor', s: 13.6, up: 1.5, near: 4, far: 10 }],
  drips: [{ s: 26.4, u: 0.9, every: 2.3 }, { s: 28.1, u: -1.1, every: 3.7 }, { s: 27.2, u: -0.2, every: 6.1 }, { s: 38.4, u: 0.6, every: 4.4 }, { in: 'gruft', s: 7.4, u: 0.3, every: 5.2 }, { in: 'tor', s: 6, u: 0.2, every: 7.3 }],
};
