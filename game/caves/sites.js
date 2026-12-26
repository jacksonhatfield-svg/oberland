// Every cave in the valley: where its mouth is, and how to fetch the rest. This list is all the game loads before a cave is entered.
// To add a cave, write its description in sites/ and add a line here. `x`, `z` are metres from the map's north-west corner, and
// `yaw` is the way one faces to walk in. Heights are never stored: the ground is asked when the cave is needed.
export const SITES = [
  // `doors` are its other mouths: where they are, which way one faces to walk in, and where inside that is (passage, metres, facing)
  { id: 'trummelloch', name: 'Trümmelloch', x: 4889, z: 4582.5, yaw: 1.66, reach: 3.2, load: () => import('./sites/trummelloch.js'), doors: [{ x: 4905, z: 4741, yaw: 1.39, reach: 3, at: ['chemi', 30.2, -1] }] },
  { id: 'stoubloch', name: 'Stoubloch', x: 4262, z: 2128, yaw: -0.96, reach: 3.2, load: () => import('./sites/stoubloch.js') },
  { id: 'wyssbrunnen', name: 'Wyssbrunnen', x: 4227, z: 7611, yaw: -0.87, reach: 3.2, load: () => import('./sites/wyssbrunnen.js') },
  { id: 'schwarzloch', name: 'Schwarzloch', x: 4034, z: 4980, yaw: -1.48, reach: 3.2, load: () => import('./sites/schwarzloch.js') },
];
