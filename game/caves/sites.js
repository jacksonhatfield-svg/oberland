// Every cave in the valley: where its mouth is, and how to fetch the rest. This list is all the game loads before a cave is entered.
// To add a cave, write its description in sites/ and add a line here. `x`, `z` are metres from the map's north-west corner, and
// `yaw` is the way one faces to walk in. Heights are never stored: the ground is asked when the cave is needed.
export const SITES = [
  { id: 'trummelloch', name: 'Trümmelloch', x: 4889, z: 4582.5, yaw: 1.66, reach: 3.2, load: () => import('./sites/trummelloch.js') },
];
