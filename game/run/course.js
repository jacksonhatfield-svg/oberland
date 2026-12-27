// The run: where it goes, and what happens where. Numbers only, no three.js, so the ground (game/earth/run.js), the marks beside it (game/pistes.js), the game
// (game/run.js) and the scripted riders (tools/run.mjs) all read the same line. Metres, x east and z south; yaw 0 is south and 1.57 east; speeds in m/s.
// It lies on the real pistes from the top of the Kandahar lift: Bietenhorn (6), Kanonenrohr (9) down to its first hairpin, the end of Variante Inferno (4), piste 25 above
// Winteregg, Dreistern (19) and the forest road of 33. Between the hairpin and the Variante the real way, a road, climbs 34 m, so there the run falls across the hillside
// above it instead: 700 m that are not a piste, and the last 200 m to the lip.
import { trace } from '../earth/trace.js';

export const START = { x: 1213, z: 4442, yaw: 1.55, sport: 'ski', speed: 5 }, SNOW = 1350; // the snow lies lower than elsewhere, so that the wall is white to its rim
export const LAND = { x: 4405, z: 2430, y: 800, r: 90 }, RIM = { x: 4006, z: 3967 };
/** The middle of the piste, every 18 m down to the lip: [x, z, height of the snow]. The middle of the real piste wherever there is one, eased until no bend is tighter than about 90 m and bends that hide each other are one (above the last forest it cuts across a dog-leg of the road, 12 m beside it), and graded so that it never falls by less than 1 in 7.5. */
const WAY = [
  [1186, 4446, 2437.7], [1203.5, 4442.5, 2434.5], [1221.5, 4442.5, 2431.3], [1239.5, 4444.5, 2427.9], [1257.5, 4448, 2424.6], [1275, 4451.5, 2421.4], [1292.5, 4455, 2418.1], [1310, 4458.5, 2414.8], [1327.5, 4462.5, 2411.4], [1345, 4467.5, 2407.6], [1362, 4473, 2402.6], [1379, 4479, 2397.3],
  [1396, 4485, 2391.3], [1413, 4491, 2385.2], [1430, 4497, 2378.8], [1447, 4502.5, 2372.3], [1464.5, 4507, 2365.8], [1482, 4511, 2359.8], [1500, 4514, 2354.1], [1518, 4515.5, 2348.7], [1536, 4514.5, 2343.2], [1553.5, 4511.5, 2337.5], [1571, 4506.5, 2331.3], [1587.5, 4500.5, 2324.5],
  [1604.5, 4494, 2317.7], [1622, 4490, 2311.2], [1640, 4487.5, 2305], [1658, 4487, 2299], [1676, 4488, 2292.9], [1693.5, 4490.5, 2287.4], [1711.5, 4493, 2283.1], [1729.5, 4496, 2279.5], [1747, 4498.5, 2276.3], [1765, 4499.5, 2273.1], [1783, 4498.5, 2269.8], [1801, 4496, 2266.6],
  [1818.5, 4492.5, 2263.3], [1836, 4490, 2260.1], [1854, 4488.5, 2256.8], [1872, 4489, 2253.6], [1889.5, 4493, 2250.3], [1906.5, 4499.5, 2247], [1922, 4508.5, 2243.8], [1936.5, 4519.5, 2240.5], [1949.5, 4532, 2237.2], [1961.5, 4545.5, 2234], [1973, 4559, 2230.7], [1984.5, 4572.5, 2227.3],
  [1998, 4585, 2223.7], [2012, 4596, 2219.5], [2027, 4606.5, 2214], [2043, 4614, 2207.1], [2060.5, 4618, 2199.5], [2078.5, 4619, 2192], [2096.5, 4617.5, 2184.6], [2114.5, 4617, 2177.2], [2132, 4620.5, 2169.6], [2149, 4627, 2161.4], [2164, 4636.5, 2153.1], [2177.5, 4648.5, 2144.8],
  [2188, 4663, 2136.6], [2196, 4679, 2129], [2203.5, 4695.5, 2122.2], [2212.5, 4711, 2115.8], [2223, 4726, 2109.9], [2233, 4740.5, 2103.4], [2242, 4756.5, 2096], [2250.5, 4772, 2088.5], [2260, 4787.5, 2081.2], [2272, 4801, 2073.6], [2286, 4811.5, 2066.1], [2302, 4820, 2058.3],
  [2319.5, 4825, 2050.3], [2337.5, 4827, 2042.1], [2355, 4825.5, 2033.6], [2372.5, 4821, 2024.7], [2389, 4813, 2015.9], [2404, 4803, 2008.8], [2418, 4791.5, 2003.8], [2431.5, 4780, 2000.9], [2446, 4769.5, 1997.9], [2461.5, 4760.5, 1994.9], [2478.5, 4754.5, 1991.9], [2496, 4751, 1988.9],
  [2514, 4750, 1985.9], [2532, 4751, 1982.9], [2550, 4754, 1979.9], [2567.5, 4757.5, 1976.9], [2585, 4761, 1973.9], [2603, 4763, 1970.9], [2621, 4763, 1967.9], [2638.5, 4760, 1964.9], [2656, 4755, 1961.9], [2673.5, 4750, 1958.9], [2690.5, 4745.5, 1955.9], [2708.5, 4742, 1952.9],
  [2726.5, 4740.5, 1949.9], [2744.5, 4740, 1946.9], [2762.5, 4740, 1943.9], [2780.5, 4740.5, 1940.9], [2798.5, 4740, 1937.9], [2816.5, 4739, 1934.9], [2834, 4737, 1931.9], [2852, 4734, 1928.9], [2869.5, 4729.5, 1925.9], [2886.5, 4724, 1923], [2903.5, 4719, 1920], [2921, 4715, 1917],
  [2939, 4713, 1914], [2957, 4712, 1911], [2975, 4710, 1908], [2992.5, 4705.5, 1905], [3009, 4699.5, 1902], [3025.5, 4692, 1899], [3042.5, 4685, 1896], [3059, 4678.5, 1893], [3076, 4672, 1890.1], [3091, 4662.5, 1887.1], [3104, 4650, 1884.2], [3114.5, 4635.5, 1881.4],
  [3122.5, 4619.5, 1878.5], [3130, 4603, 1875.7], [3139.5, 4587.5, 1872.8], [3150.5, 4573.5, 1870], [3161, 4559, 1867.2], [3171, 4544, 1864.4], [3181.5, 4529, 1861.6], [3193.5, 4515.5, 1858.8], [3207, 4504, 1856], [3222.5, 4494.5, 1853], [3238, 4486, 1849.6], [3253, 4475.5, 1845.6],
  [3266.5, 4464, 1841.2], [3279.5, 4451.5, 1836.4], [3292, 4438.5, 1831.7], [3304.5, 4426, 1827.1], [3317.5, 4413.5, 1822.9], [3331.5, 4401.5, 1818.8], [3345, 4390, 1814.7], [3358.5, 4378, 1810.4], [3371, 4365, 1805.7], [3383.5, 4352, 1800.7], [3396, 4339.5, 1795.5], [3409.5, 4327, 1790.4],
  [3422.5, 4314.5, 1785.4], [3434.5, 4301.5, 1780.9], [3446, 4287.5, 1776.7], [3457.5, 4273.5, 1772.9], [3469, 4260, 1769.4], [3481, 4246.5, 1765.9], [3494, 4233.5, 1762.5], [3507, 4221.5, 1759.2], [3520, 4209, 1755.9], [3533, 4197, 1752.7], [3545.5, 4184, 1749.5], [3557.5, 4170.5, 1746.5], [3568.5, 4156.5, 1743.6], [3580, 4142, 1740.7], [3591, 4127, 1738], [3602, 4112.5, 1735.2], [3613, 4098, 1732.5], [3624.5, 4084, 1729.8],
  [3636, 4070.5, 1727.1], [3648, 4057.5, 1724.4], [3660.5, 4046, 1721.7], [3673.5, 4035, 1719], [3687, 4025.5, 1716.3], [3701.5, 4017, 1713.6], [3716, 4010, 1710.9], [3732, 4005, 1708.2], [3748.5, 4001.5, 1705.5], [3765.5, 4000, 1702.7], [3783.5, 4000.5, 1699.5], [3801.5, 4002, 1695.5], [3819.5, 4003.5, 1690.5], [3837.5, 4005, 1684.4], [3855.5, 4005, 1677.4], [3873.5, 4003, 1670.1], [3891, 4000, 1661.3], [3908.5, 3994.5, 1652.5],
  [3925.5, 3989, 1643.9], [3942.5, 3983.5, 1635.8], [3959.5, 3977.5, 1629.6], [3976.5, 3972, 1624.8], [3986, 3969, 1622.5],
];
const HALF = [[0, 16], [300, 17], [800, 16], [960, 14], [1450, 14], [1560, 15], [2300, 16], [2480, 18], [2760, 16], [2880, 17.5], [2980, 16.5], [3050, 14.5], [3200, 14], [3320, 14]]; // half its width, by metres along it
const WAVES = [[1590, 2330, 1.3, 118, 90], [1998, 2078, 1.15, 40, 12]]; // rollers: from, to, height either way, length, and over how much of it they begin and end. Long ones on the traverse, so that an even slope is not a dull one, and in the middle of it two short ones that throw whoever is quick
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TOP = (s) => (s > 260 ? 1e9 : 2434.4 - 0.245 * s - 0.18 * clamp(s - 104, 0, 46) + 0.113 * Math.max(0, s - 150)); // it falls away from the lift at once, so that the piste lies in sight from the start, and steeper behind the first jump
const OVER = [[4012, 3961.5, 1600], [4036, 3956, 1580], [4060, 3951, 1540]]; // and out over the railway

/** The same line every six metres: [x, z, speed of a good rider, height, half width]. */
export const LINE = []; {
  const W = [...WAY, ...OVER], P = (i) => W[Math.max(0, Math.min(W.length - 1, i))], at = (list, s) => { let i = 1; while (i < list.length - 1 && list[i][0] < s) i++; const [a, p] = list[i - 1], [b, q] = list[i]; return p + (q - p) * Math.max(0, Math.min(1, (s - a) / (b - a))); }; let s = 0, last = null;
  for (let i = 0; i < W.length - 1; i++) for (let k = 0; k < 3; k++) { const t = k / 3, a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), q = [0, 1, 2].map((j) => b[j] + 0.5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + t * (3 * (b[j] - c[j]) + d[j] - a[j]))));
    if (last) s += Math.hypot(q[0] - last[0], q[1] - last[1]); const roll = WAVES.reduce((sum, [from, to, tall, long, ends]) => sum + tall * Math.max(0, Math.min(1, (s - from) / ends, (to - s) / ends)) * Math.sin((2 * Math.PI * (s - from)) / long), 0); LINE.push([q[0], q[1], 34, Math.min(q[2], TOP(s)) + roll, at(HALF, s)]); last = q; }
  LINE.push([W.at(-1)[0], W.at(-1)[1], 45, W.at(-1)[2], 14]);
}

/** On the line, seconds of fall ahead before the wingsuit is offered: its jumps have 2 to 5, the wall has 9. Elsewhere 2.2 are enough. */
export const SUIT = 6;

/** Where the suit glides by itself on the run: in front of Staubbach, some 130 m above the grass, from where the canopy reaches the meadow. Pulled from PULL on. */
export const GLIDE = { x: 4390, y: 925, z: 2600 }, PULL = 2640;
/** The lip, and where a rider who has fallen on the way through the air stands again: metres along the line, with enough way on for the railway. */
export const LIP = 3294, EDGE = { s: LIP - 150, speed: 25 };

/** Lights that stand along the wall for whoever flies: from one the next is in sight, while the meadow lies hidden behind the corner of the cliff until the last. Through one: points. [x, z], and LIT metres from the middle still count. */
export const LIGHTS = [[4284, 3700], [4348, 3370], [4300, 3010], [4330, 2660]], LIT = 45;
/** The gates of the race, two flags GATE metres apart, on the long even slopes where little else happens: [metres along the line, metres right of its middle]. They stand on the inside of the bends, some 60 m from one to the next, and none
    just behind a jump or on the way to one, so that nobody has to choose between the two. */
export const GATE = 13, GATES = [[1500, 7], [1560, -2], [1622, -7], [1690, 6], [1862, -7], [1925, 7], [1988, -7], [2236, -5], [2296, 7], [2354, -6]];
/** Banners over the piste: metres along the line, and what they say. Each hangs where the piste has run straight for a while, so that it is seen ahead over the snow that leads to it: one in a bend is seen
    over the net on the outside of that bend, and reads as a way through it (tools/run.mjs holds them to that). The last is 150 m before the lip for that reason: 200 m before it is the end of a bend. */
export const BANNERS = [[62, 'Cliff jump  3.2 km'], [LIP - 2000, 'Cliff jump  2 km'], [LIP - 1000, 'Cliff jump  1 km'], [LIP - 500, 'Cliff jump  500 m'], [LIP - 150, 'Cliff jump  150 m']];
/** From here to the lip no arrow boards stand in the bends: the lane, the last banner and the two flags of the edge are in sight, and a board that says `turn` beside them says something else. */
export const LANE = LIP - 200;

/** The way through the air after the rim: [x, z, height]. Past Buechenbach's fall, along the wall and out in front of Staubbach. */
export const FLIGHT = [[4290, 3720, 1480], [4338, 3400, 1285], [4330, 3080, 1160], [4375, 2760, 1040], [4395, 2540, 950], [4380, 2380, 900], [4380, 2000, 800]];

/** Where something happens: `s` metres along the line, or `z` once the rider is in the air. */
export const BEATS = [
  { id: 'start', s: 0, title: 'Bietenhorn' }, { id: 'bowl', s: 400, title: 'Into the bowl' }, { id: 'barrel', s: 960, title: 'Kanonenrohr' }, { id: 'sweep', s: 1300, title: 'The sweep' }, { id: 'bench', s: 1590, title: 'The rollers' },
  { id: 'winteregg', s: 2290, title: 'Above Winteregg' }, { id: 'dreistern', s: 2550, title: 'Dreistern' }, { id: 'lane', s: 3101, title: 'The lane' }, { id: 'exit', s: LIP - 20, title: 'Off the wall' },
  { id: 'buechenbach', z: 3420, title: 'Buechenbach' }, { id: 'staubbach', z: 2640, title: 'Staubbach' },
];
/** One hour for the whole run, and it stands still: a little after noon the sun stands square to the right of the start, ahead and to the side in the Kanonenrohr, and behind the shoulder from the sweep to the lip.
    All of the piste is lit, and so are the valley floor at the leap, the falls and the meadow. Before noon the start looks into the glare and the great wall is dark; after one the lower snow goes flat, and by half past two the falls are in the shade. */
export const HOUR = 12.75;
export const DAY = { from: 7.5, to: 18.5, play: HOUR }; // when the clock runs, evening is followed by the next morning; `play` is where riding without the run begins

/** Finds a rider on the line: `s` metres along it, `off` metres beside it (positive to the right), `yaw` its direction there. */
export class Course {
  constructor(line = LINE) { const t = (this.t = trace(line, 0, 6)); this.line = line; this.length = t.length; this.s = this.off = this.yaw = 0; }
  /** Looks near the last place found, so nobody is taken for being on a later bend. `all`: anywhere on the line. */
  find(x, z, all = false) {
    const { t } = this, a = all ? 0 : Math.max(0, Math.floor((this.s - 120) / t.gap)), b = all ? t.n - 1 : Math.min(t.n - 1, Math.ceil((this.s + 260) / t.gap)); let least = Infinity, k = a;
    for (let i = a; i <= b; i++) { const d = (x - t.x[i]) ** 2 + (z - t.z[i]) ** 2; if (d < least) { least = d; k = i; } }
    const dx = x - t.x[k], dz = z - t.z[k]; this.s = k * t.gap + dx * t.tx[k] + dz * t.tz[k]; this.off = dz * t.tx[k] - dx * t.tz[k]; this.yaw = Math.atan2(t.tx[k], t.tz[k]); this.far = Math.sqrt(least); return this;
  }
  /** The point `s` metres along: { x, z, v, y, half, yaw }. */
  point(s) {
    const { t, line } = this, f = Math.max(0, Math.min(t.n - 1.001, s / t.gap)), i = f | 0, a = f - i, mix = (q) => q[i] + (q[i + 1] - q[i]) * a, o = mix(t.own), j = Math.min(line.length - 2, o | 0);
    const own = (n) => line[j][n] + (line[j + 1][n] - line[j][n]) * (o - j); return { x: mix(t.x), z: mix(t.z), v: own(2), y: own(3), half: own(4), yaw: Math.atan2(mix(t.tx), mix(t.tz)) };
  }
}
{ // how fast the bends let somebody go who knows them: a third of the grip in reserve, and a look at what comes
  const c = new Course(), n = LINE.length, turn = (a) => Math.atan2(Math.sin(a), Math.cos(a)), most = LINE.map((_, i) => { const a = c.t.length * i / (n - 1), k = Math.abs(turn(c.point(a + 12).yaw - c.point(a - 12).yaw)) / 24; return Math.min(LINE[i][2], Math.sqrt(13 / Math.max(k, 0.004))); });
  for (let i = 0; i < n; i++) { let v = most[i]; for (let j = 1; j < 8 && i + j < n; j++) v = Math.min(v, most[i + j] + j * 0.6); if (i < n - 40) LINE[i][2] = v; }
}
