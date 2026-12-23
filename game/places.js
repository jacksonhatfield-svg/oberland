// Named places: spawn points for fast travel, and labels for the HUD. Coordinates are metres from the map's NW corner.
// The first entry is where a new game starts: a line that flows for over a minute even hands-off (tools/accept.mjs checks it).
export const PLACES = [
  { id: 'below-birg', name: 'Below Birg', x: 1300, z: 4780, sport: 'ski', yaw: 1.14, blurb: 'Open snow, the longest flowing run' },
  { id: 'above-murren', name: 'Above Mürren', x: 2940, z: 5505, sport: 'ski', yaw: 1.57, blurb: 'Short runs into the village' },
  { id: 'birg', name: 'Birg', x: 700, z: 5440, sport: 'board', yaw: 2.2, blurb: '2,670 m — the long run down' },
  { id: 'schiltgrat', name: 'Schiltgrat', x: 1578, z: 6682, sport: 'ski', yaw: 1.2, blurb: 'Steeper lines to Gimmelwald' },
  { id: 'murren-edge', name: 'Mürren cliff edge', x: 3545, z: 5784, edge: true, sport: 'wingsuit', yaw: 1.57, blurb: '700 m straight down' },
  { id: 'north-edge', name: 'Mürrenfluh', x: 3670, z: 5182, edge: true, sport: 'wingsuit', yaw: 1.57, blurb: 'The big wall north of the village' },
  { id: 'staubbach-rim', name: 'Staubbach rim', x: 3930, z: 2628, edge: true, sport: 'wingsuit', yaw: 1.57, blurb: 'Exit beside the waterfall' },
  { id: 'murren', name: 'Mürren', x: 3299, z: 5783, sport: 'walk', yaw: 1.57, blurb: 'Car-free village on the ledge' },
  { id: 'lauterbrunnen', name: 'Lauterbrunnen', x: 4499, z: 1384, sport: 'pogo', yaw: 3.3, blurb: 'Valley floor, 800 m' },
  { id: 'staubbach', name: 'Staubbach Falls', x: 4420, z: 2400, sport: 'walk', yaw: -1.57, blurb: 'A 297 m free-falling waterfall' },
  { id: 'wengen', name: 'Wengen', x: 5491, z: 600, sport: 'walk', yaw: 3.6, blurb: 'Terrace village on the east side' },
  { id: 'trummelbach', name: 'Trümmelbach', x: 4864, z: 4662, sport: 'walk', yaw: 3.1, blurb: 'Middle of the valley' },
  { id: 'gimmelwald', name: 'Gimmelwald', x: 3269, z: 7228, sport: 'walk', yaw: 1.2, blurb: 'Hamlet above Stechelberg' },
  { id: 'stechelberg', name: 'Stechelberg', x: 4037, z: 7446, sport: 'walk', yaw: 0.2, blurb: 'End of the road' },
  { id: 'sky', name: 'Sky drop', x: 4300, z: 5200, alt: 3900, sport: 'wingsuit', yaw: 3.14, blurb: 'Start 3 km above the valley floor' },
];
export function nearestPlace(x, z) {
  let best = null, bd = 520;
  for (const p of PLACES) { if (p.alt) continue; const d = Math.hypot(p.x - x, p.z - z); if (d < bd) { bd = d; best = p; } }
  return best;
}
