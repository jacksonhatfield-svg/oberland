// The timed lines. Gates are [x, z, yaw] on the ground and [x, z, yaw, height] in the air, in the order they are ridden. They were laid on the real terrain
// and moved until the scripted rider in tools/lines.mjs could carry its speed through every one. The medals come from forty people with human hands
// sent down each line by the same tool (`people`): gold is one run in four for the practised, silver every other run, bronze three in four on a third try.
// `pace` is the speed (m/s) at which that rider stops tucking, and `limit` the longest it may take. `field` ends a line with a landing.
export const LINES = [
  { id: 'muttleren', name: 'Muttleren', sport: 'ski', start: { x: 1190, z: 4470, yaw: 1.2 }, pace: 36, medals: [88.5, 97, 116.5],
    gates: [[1286, 4524, 1.34], [1400, 4519, 1.3], [1497, 4583, 1.34], [1605, 4570, 1.5], [1715, 4599, 1.66], [1820, 4551, 1.55], [1922, 4604, 1.4], [2036, 4588, 1.33], [2132, 4656, 0.68], [2152, 4703, 0.69], [2317, 4813, 1.29], [2414, 4810, 1.41], [2546, 4860, 0.91], [2581, 4909, 0.86], [2681, 4959, 1.46], [2794, 4931, 1.56], [2900, 4960, 1.3]] },
  { id: 'riggli', name: 'Riggli gully', sport: 'ski', start: { x: 1062, z: 4690, yaw: 0.35 }, pace: 33, medals: [89, 99.5, 120],
    gates: [[1151, 4809, 0.87], [1280, 4874, 0.75], [1340, 5016, 0.66], [1448, 5099, 0.89], [1558, 5194, 1.07], [1698, 5237, 1.19], [1829, 5303, 1.34], [1976, 5301, 1.37], [2111, 5359, 1.37], [2257, 5358, 1.45], [2396, 5394, 1.34], [2539, 5425, 1.15], [2657, 5511, 1.15], [2802, 5542, 1.22], [2930, 5610, 1.08]] },
  { id: 'birg', name: 'Birg face', sport: 'board', start: { x: 780, z: 5490, yaw: 1.2 }, pace: 31, medals: [65.5, 73.5, 88.5],
    gates: [[896, 5580, 1.06], [1052, 5639, 1.38], [1193, 5641, 1.89], [1345, 5524, 2.03], [1468, 5492, 1.93], [1589, 5432, 1.76], [1736, 5443, 1.64], [1880, 5413, 1.42], [2012, 5486, 1.45], [2156, 5447, 1.69], [2300, 5450, 1.55]] },
  { id: 'winteregg', name: 'Winteregg', sport: 'board', start: { x: 2930, z: 4450, yaw: 2.2 }, pace: 36, medals: [58.5, 66, 78],
    gates: [[3041, 4358, 2.4], [3125, 4238, 2.16], [3260, 4209, 1.94], [3391, 4151, 2.23], [3482, 4035, 2.7], [3498, 3889, 2.89], [3555, 3754, 3.07], [3518, 3612, -2.98], [3507, 3468, -3.12], [3510, 3330, 3.12]] },
  { id: 'allmendhubel', name: 'Allmendhubel', sport: 'pogo', start: { x: 2985, z: 5225, yaw: -1 }, medals: [34.5, 38.5, 45],
    gates: [[2905, 5283, -0.98], [2821, 5335, -0.81], [2773, 5404, -0.28], [2776, 5470, 0.37], [2835, 5541, 0.87], [2923, 5591, 1.06], [3010, 5640, 1.06]] },
  { id: 'wall', name: 'Mürren wall', sport: 'wingsuit', start: { x: 3578.5, z: 5800, yaw: 1.9 }, medals: [34.5, 37, 42.5],
    gates: [[3855, 5552, 2.45, 1300], [3944, 5392, 2.67, 1226], [4022, 5226, 2.74, 1162], [4087, 5054, 2.86, 1103], [4126, 4875, 2.92, 1046], [4167, 4696, 2.94, 991]] },
  { id: 'across', name: 'Across the valley', sport: 'wingsuit', start: { x: 3579.5, z: 5780, yaw: 1.9 }, medals: [43, 45.5, 57],
    gates: [[3901, 5526, 2.23, 1300], [4067, 5403, 2.18, 1222], [4239, 5288, 2.12, 1155], [4419, 5186, 2.09, 1091], [4597, 5082, 2.24, 1029], [4740, 4933, 2.49, 967], [4846, 4756, 2.78, 905]] },
  { id: 'schiltgrat', name: 'Down to the river', sport: 'ski', sports: ['ski', 'wingsuit'], field: true, start: { x: 1760, z: 5975, yaw: 1.2 }, pace: 36, medals: [107.5, 114.5, 139.5],
    gates: [[1909, 6065, 1.05], [2063, 6148, 1.04], [2210, 6240, 0.93], [2341, 6354, 0.73], [2441, 6497, 0.57], [2538, 6631, 0.74], [2673, 6749, 1.17], [2850, 6765, 1.4], [2988, 6804, 1.26], [3193, 6877, 1.17], [3420, 6985, 1.36], [3590, 6960, 2.06, 1258], [3710, 6830, 2.64, 1118], [3765, 6620, 2.86, 1036], [3830, 6410, 2.83, 979], [3900, 6200, 2.79, 924], [3975, 6010, 2.77]] },
];
