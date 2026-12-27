// The meadow below Staubbach where the run ends: a windsock to read the air by, a bench with a view of the fall, and people who have come to watch.
import { PAINT, STEEL } from '../kit.js';
import { MEADOW } from '../earth/landing.js';
import { bench, bin } from './furniture.js';

export function furnishField(B) {
  const T = B.terrain, { x, z, fall } = MEADOW, to = (px, pz, [qx, qz]) => Math.atan2(qx - px, qz - pz), put = (px, pz, yaw) => B.detailAt(px, pz).small.at(px, T.height(px, pz), pz, yaw);
  { const px = x + 21, pz = z + 12, k = put(px, pz, 2.2); // on a mast one can see from the canopy; it hangs a little, as in the light air of the morning
    k.mat(STEEL, 0xc9ccca, { rough: 0.5 }).tube([0, -0.5, 0], [0, 6.2, 0], 0.06, 0.04, 8).tube([0, 6.1, 0], [0, 6.1, 0.34], 0.02, 0.02, 5); let y = 6.1, w = 0.3, r = 0.3;
    for (let i = 0; i < 5; i++) { const a = 0.35 + i * 0.09, v = y - Math.sin(a) * 0.52, u = w + Math.cos(a) * 0.52, q = r - 0.035; k.mat(PAINT, i % 2 ? 0xf2efe8 : 0xe2541b, { rough: 0.9, snow: false }).tube([0, y, w], [0, v, u], r, q, 12, false).tube([0, v, u], [0, y, w], q - 0.005, r - 0.005, 12, false); y = v; w = u; r = q; } }
  { const px = 4454.5, pz = 2405.5, k = put(px, pz, to(px, pz, fall)); bench(k, 0, 0, 1.8); bin(k, 1.5, -0.1); }
  const who = [[4451.5, 2409.5, 'stand', 'cheer'], [4452.7, 2408.4, 'cheers', 'cheer', 'beer'], [4450.6, 2411, 'cheers', 'cheer', 'beer'], [4454, 2405.9, 'sit', 'bench'], [4455.1, 2405.4, 'sit', 'bench'], [4447.5, 2404, 'dog', 'dog']];
  for (const [px, pz, pose, group, prop = null] of who) B.fit.crowd.push({ x: px, y: T.height(px, pz), z: pz, yaw: pose === 'sit' ? to(px, pz, fall) : to(px, pz, [x - 14, z - 6]), pose, prop, group: `field-${group}` });
}
