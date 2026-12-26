// Named places: spawn points for fast travel, and labels for the HUD. Coordinates are metres from the map's NW corner.
// The first entry is where a new game starts, at the `hour` it names: tools/accept.mjs rides it hands-off and with two dozen kinds of carving.
// `sign` moves the yellow signpost from its usual place beside an arriving rider, and names what is just round the corner.
export const PLACES = [
  { id: 'bietenhorn', name: 'Bietenhorn', x: 1213, z: 4442, sport: 'ski', speed: 2.5, yaw: 1.55, hour: 17.1, run: true, blurb: 'Top of the lifts, where the run to Lauterbrunnen begins', sign: { x: 1181, z: 4424 } },
  { id: 'below-birg', name: 'Below Birg', x: 1333, z: 4812, sport: 'ski', speed: 8, yaw: 1.12, blurb: 'Open snow, the longest flowing run' },
  { id: 'above-murren', name: 'Above Mürren', x: 2940, z: 5505, sport: 'ski', speed: 7, yaw: 1.57, blurb: 'Short runs into the village' },
  { id: 'birg', name: 'Birg', x: 700, z: 5440, sport: 'board', speed: 7, yaw: 2.2, blurb: '2,670 m, the long run down' },
  { id: 'schiltgrat', name: 'Schiltgrat', x: 1680, z: 6300, sport: 'ski', speed: 7, yaw: 0.6, blurb: 'Steeper lines to Gimmelwald' },
  { id: 'murren-edge', name: 'Mürren cliff edge', x: 3545, z: 5784, edge: true, sport: 'wingsuit', yaw: 1.57, blurb: '700 m straight down' },
  { id: 'north-edge', name: 'Mürrenfluh', x: 3670, z: 5182, edge: true, sport: 'wingsuit', yaw: 1.57, blurb: 'The big wall north of the village' },
  { id: 'staubbach-rim', name: 'Staubbach rim', x: 3930, z: 2628, edge: true, sport: 'wingsuit', yaw: 1.57, blurb: 'Exit beside the waterfall' },
  { id: 'murren', name: 'Mürren', x: 3562, z: 5472, sport: 'walk', yaw: 1.6, blurb: 'Car-free village on the ledge', sign: { x: 3571.2, z: 5473.2, near: [{ name: 'Zum müden Murmeli', x: 3583, z: 5470.3 }, { name: 'Kante & Kurve', x: 3568.1, z: 5477.1 }] } },
  { id: 'lauterbrunnen', name: 'Lauterbrunnen', x: 4456, z: 2020, sport: 'pogo', yaw: 5.9, blurb: 'Valley floor, 800 m' },
  { id: 'staubbach', name: 'Staubbach Falls', x: 4420, z: 2456, sport: 'walk', yaw: -2.15, blurb: 'A 297 m free-falling waterfall' },
  { id: 'wengen', name: 'Wengen', x: 5491, z: 600, sport: 'walk', yaw: 3.6, blurb: 'Terrace village on the east side' },
  { id: 'trummelbach', name: 'Trümmelbach', x: 4704, z: 4632, sport: 'walk', yaw: 3.1, blurb: 'Middle of the valley' },
  { id: 'gimmelwald', name: 'Gimmelwald', x: 3269, z: 7228, sport: 'walk', yaw: 1.2, blurb: 'Hamlet above Stechelberg' },
  { id: 'stechelberg', name: 'Stechelberg', x: 4037, z: 7446, sport: 'walk', yaw: 0.2, blurb: 'End of the road' },
  { id: 'sky', name: 'Sky drop', x: 4300, z: 5200, alt: 3900, sport: 'wingsuit', yaw: 3.14, blurb: 'Start 3 km above the valley floor' },
];
/** An edge gives its name only to the ground close to it, so that a village beside a cliff is not called after the cliff. */
export function nearestPlace(x, z) {
  let best = null, bd = 520;
  for (const p of PLACES) { if (p.alt) continue; const d = Math.hypot(p.x - x, p.z - z) * (p.edge ? 2.5 : 1); if (d < bd) { bd = d; best = p; } }
  return best;
}
