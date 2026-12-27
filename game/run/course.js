// The run: where it goes, and what happens where. Numbers only, no three.js, so the ground (game/earth/run.js), the marks beside it (game/pistes.js), the game
// (game/run.js) and the scripted riders (tools/run.mjs) all read the same line. Metres, x east and z south; yaw 0 is south and 1.57 east; speeds in m/s.
// It follows the real pistes from the top of the Kandahar lift: Bietenhorn (6), Kanonenrohr (9) down to its first hairpin, piste 25 above Winteregg, Dreistern (19) and
// the forest road of 33. Between the hairpin and Winteregg the real way, a road, climbs 34 m, so the run falls across the hillside above it instead.
import { trace } from '../earth/trace.js';

export const START = { x: 1213, z: 4442, yaw: 1.55, sport: 'ski', speed: 5 }, SNOW = 1350; // the snow lies lower than elsewhere, so that the wall is white to its rim
export const LAND = { x: 4430, z: 2425, r: 90 }, RIM = { x: 4006, z: 3967 };
/** The middle of the piste, every 18 m down to the lip: [x, z, height of the snow]. Laid by a search for the way with the least digging that never falls by less than 1 in 6.5 and never turns tighter than about 90 m, close to the real pistes. */
const WAY = [
  [1186, 4446, 2437.7], [1204, 4442.5, 2434.4], [1222.5, 4442, 2431.1], [1240.5, 4444.5, 2427.7], [1258.5, 4448, 2424.4], [1276.5, 4452, 2421.1], [1294.5, 4455, 2417.8], [1312.5, 4459, 2414.4], [1330, 4463, 2411], [1348, 4468, 2406.9], [1365, 4474, 2401.8], [1382.5, 4480, 2396.2],
  [1399.5, 4486.5, 2390.1], [1417, 4492.5, 2383.7], [1434.5, 4498.5, 2377.1], [1452, 4504, 2370.5], [1469.5, 4508.5, 2364], [1487.5, 4512.5, 2358], [1505.5, 4515, 2352.4], [1524, 4516, 2346.8], [1542, 4514.5, 2341.3], [1560, 4510.5, 2335.4], [1577.5, 4504.5, 2328.8], [1594.5, 4497.5, 2321.7],
  [1611.5, 4491.5, 2314.9], [1629.5, 4488, 2308.5], [1648, 4486.5, 2302.3], [1666.5, 4487, 2296.1], [1684.5, 4489, 2290], [1702.5, 4491.5, 2285], [1720.5, 4494.5, 2281.1], [1739, 4497.5, 2277.8], [1757, 4500, 2274.5], [1775.5, 4500, 2271.2], [1793.5, 4497.5, 2267.9], [1811.5, 4494, 2264.6],
  [1829.5, 4490.5, 2261.3], [1847.5, 4488, 2258], [1866, 4488, 2254.7], [1884, 4490.5, 2251.4], [1901.5, 4496.5, 2248.1], [1917.5, 4505, 2244.8], [1932.5, 4515.5, 2241.5], [1946, 4528, 2238.1], [1958.5, 4541.5, 2234.8], [1970, 4556, 2231.5], [1981.5, 4570, 2228.1], [1994.5, 4582.5, 2224.6],
  [2009.5, 4593.5, 2220.6], [2026, 4601, 2214.9], [2044, 4605.5, 2207.1], [2062, 4607, 2199], [2080.5, 4606.5, 2192.3], [2099, 4606.5, 2186.7], [2117, 4607.5, 2181], [2135.5, 4610.5, 2174.8], [2152.5, 4616, 2167.8], [2169, 4625, 2159.6], [2183, 4636.5, 2150.3], [2195, 4650.5, 2141.4],
  [2204, 4666, 2133.3], [2211, 4683, 2125.9], [2216, 4701, 2119], [2220.5, 4718.5, 2112.6], [2225, 4736.5, 2106], [2232, 4753.5, 2098.9], [2240.5, 4769.5, 2091.6], [2251, 4784.5, 2084.4], [2263.5, 4798, 2077.1], [2278, 4809, 2069.6], [2294, 4818.5, 2061.9], [2311, 4824.5, 2054],
  [2329, 4827.5, 2045.9], [2347.5, 4827.5, 2037.5], [2365.5, 4824.5, 2028.7], [2382.5, 4818, 2019.5], [2398, 4808, 2011.2], [2412.5, 4796.5, 2005.3], [2426, 4784.5, 2001.6], [2440, 4773, 1998.2], [2455.5, 4763, 1994.7], [2472.5, 4755.5, 1991.2], [2490, 4751, 1987.8], [2508.5, 4749.5, 1984.5],
  [2526.5, 4750, 1981.2], [2545, 4752.5, 1977.9], [2562.5, 4756.5, 1974.5], [2580.5, 4760.5, 1971.2], [2598.5, 4763.5, 1967.9], [2617, 4764, 1964.6], [2635, 4761, 1961.3], [2653, 4756.5, 1958], [2670, 4750.5, 1954.7], [2688, 4745.5, 1951.3], [2706, 4742, 1948], [2724, 4740.5, 1944.7],
  [2742.5, 4740, 1941.4], [2760.5, 4740, 1938.1], [2779, 4740.5, 1934.8], [2797.5, 4740, 1931.5], [2815.5, 4739.5, 1928.2], [2834, 4737.5, 1924.9], [2852, 4734.5, 1921.6], [2870, 4730, 1918.3], [2887, 4724, 1915], [2904.5, 4718, 1911.7], [2922.5, 4714, 1908.4], [2940.5, 4712.5, 1905.1],
  [2959, 4712, 1901.8], [2977, 4710.5, 1898.5], [2995, 4705.5, 1895.2], [3011.5, 4698.5, 1891.9], [3028.5, 4690.5, 1888.6], [3045, 4683.5, 1885.3], [3062.5, 4677.5, 1882], [3079.5, 4670.5, 1878.7], [3096, 4663, 1875.4], [3111.5, 4653, 1872.1], [3126, 4641.5, 1868.8], [3140, 4629.5, 1865.5],
  [3153.5, 4617.5, 1862.2], [3167.5, 4605.5, 1858.9], [3181.5, 4594, 1855.6], [3196.5, 4583, 1852.3], [3212, 4573.5, 1849], [3228, 4565, 1845.7], [3244.5, 4557, 1842.4], [3260.5, 4547.5, 1839.1], [3274, 4535.5, 1835.8], [3286, 4521.5, 1832.7], [3296.5, 4506.5, 1829.7], [3306, 4490.5, 1826.8],
  [3315.5, 4475, 1823.8], [3324.5, 4459, 1820.6], [3333.5, 4443, 1817.5], [3343, 4427, 1814.6], [3352.5, 4411.5, 1811.8], [3362, 4396, 1808.9], [3371.5, 4380, 1806], [3380.5, 4364.5, 1802.5], [3390, 4348.5, 1798.3], [3398.5, 4332.5, 1793.5], [3407, 4316, 1788.2], [3415, 4299.5, 1782.6],
  [3423.5, 4283.5, 1778], [3432, 4267, 1774.5], [3441.5, 4251.5, 1771.7], [3451, 4236, 1768.8], [3462, 4221, 1766], [3473, 4206.5, 1763.1], [3484.5, 4192, 1760.3], [3497, 4178.5, 1757.5], [3509.5, 4165.5, 1754.6], [3523, 4153, 1751.8], [3537.5, 4141.5, 1748.9], [3552, 4130.5, 1746.1],
  [3567.5, 4121, 1743.2], [3583.5, 4112, 1740.4], [3599.5, 4102.5, 1737.6], [3615, 4093, 1734.7], [3629.5, 4082, 1731.9], [3643, 4069.5, 1729], [3656, 4056.5, 1726.2], [3669.5, 4044, 1723.3], [3684.5, 4033, 1720.5], [3700.5, 4025, 1717.7], [3718, 4019.5, 1714.8], [3736.5, 4017.5, 1712],
  [3754.5, 4017.5, 1709.1], [3773, 4019, 1706.3], [3791, 4021, 1703.4], [3809.5, 4022, 1699.5], [3828, 4021, 1693.3], [3845.5, 4016, 1685.2], [3862.5, 4009.5, 1676.3], [3880, 4004, 1667], [3900, 3997.5, 1656.8], [3920, 3991, 1646.5], [3944, 3982.7, 1635], [3964, 3976, 1628],
  [3986, 3969, 1622.5],
];
const HALF = [[0, 16], [300, 17], [800, 16], [960, 14], [1450, 14], [1560, 15], [2300, 16], [2480, 18], [2760, 16], [3050, 14.5], [3200, 14], [3320, 14]]; // half its width, by metres along it
const WAVES = [1590, 2420, 1.3, 118]; // long rollers on the traverse: from, to, height either way and length, so that an even slope is not a dull one
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const TOP = (s) => (s > 260 ? 1e9 : 2434.4 - 0.23 * s - 0.16 * clamp(s - 104, 0, 46) + 0.07 * Math.max(0, s - 150)); // it falls away from the lift at once, so that the piste lies in sight from the start, and steeper behind the first jump
const OVER = [[4012, 3961.5, 1600], [4036, 3956, 1580], [4060, 3951, 1540]]; // and out over the railway

/** The same line every six metres: [x, z, speed of a good rider, height, half width]. */
export const LINE = []; {
  const W = [...WAY, ...OVER], P = (i) => W[Math.max(0, Math.min(W.length - 1, i))], at = (list, s) => { let i = 1; while (i < list.length - 1 && list[i][0] < s) i++; const [a, p] = list[i - 1], [b, q] = list[i]; return p + (q - p) * Math.max(0, Math.min(1, (s - a) / (b - a))); }; let s = 0, last = null;
  for (let i = 0; i < W.length - 1; i++) for (let k = 0; k < 3; k++) { const t = k / 3, a = P(i - 1), b = P(i), c = P(i + 1), d = P(i + 2), q = [0, 1, 2].map((j) => b[j] + 0.5 * t * (c[j] - a[j] + t * (2 * a[j] - 5 * b[j] + 4 * c[j] - d[j] + t * (3 * (b[j] - c[j]) + d[j] - a[j]))));
    if (last) s += Math.hypot(q[0] - last[0], q[1] - last[1]); const e = Math.max(0, Math.min(1, (s - WAVES[0]) / 90, (WAVES[1] - s) / 90)); LINE.push([q[0], q[1], 34, Math.min(q[2], TOP(s)) + WAVES[2] * e * Math.sin((2 * Math.PI * (s - WAVES[0])) / WAVES[3]), at(HALF, s)]); last = q; }
  LINE.push([W.at(-1)[0], W.at(-1)[1], 45, W.at(-1)[2], 14]);
}

/** On the line, seconds of fall ahead before the wingsuit is offered: its jumps have 2 to 5, the wall has 9. Elsewhere 2.2 are enough. */
export const SUIT = 6;

/** Where the suit glides by itself on the run: in front of Staubbach, some 140 m above the grass, from where the canopy reaches the meadow. Pulled from PULL on. */
export const GLIDE = { x: 4385, y: 975, z: 2640 }, PULL = 2690;
/** The lip, and where a rider who has fallen on the way through the air stands again: metres along the line, with enough way on for the railway. */
export const LIP = 3320, EDGE = { s: LIP - 150, speed: 25 };

/** The way through the air after the rim: [x, z, height]. Past Buechenbach's fall, along the wall and out in front of Staubbach. */
export const FLIGHT = [[4290, 3720, 1480], [4338, 3400, 1285], [4330, 3080, 1160], [4375, 2760, 1040], [4395, 2540, 950], [4380, 2380, 900], [4380, 2000, 800]];

/** Where something happens: `s` metres along the line, or `z` once the rider is in the air. */
export const BEATS = [
  { id: 'start', s: 0, title: 'Bietenhorn' }, { id: 'bowl', s: 400, title: 'Into the bowl' }, { id: 'barrel', s: 960, title: 'Kanonenrohr' }, { id: 'sweep', s: 1300, title: 'The sweep' }, { id: 'bench', s: 1590, title: 'The rollers' },
  { id: 'winteregg', s: 2300, title: 'Above Winteregg' }, { id: 'dreistern', s: 2560, title: 'Dreistern' }, { id: 'lane', s: 3120, title: 'The lane' }, { id: 'exit', s: LIP - 20, title: 'Off the wall' },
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
