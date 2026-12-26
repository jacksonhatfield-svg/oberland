"""Where the real pistes from Bietenhorn to the cliff lie: fetches swisstopo's 0.5 m relief, surface model and aerial photos (open data, already credited in the game),
finds the bulldozed floors along a line read off the pictures by eye, and writes the middle, both edges and the height every 15 m.
  trace_pistes.py fetch --out DIR --box 1000 3780 4200 5340      (then) trace_pistes.py trace --out DIR --mapped pistes.json --to chain.json      (then) trace_pistes.py draw ...
DIR stays outside the repository. pistes.json: a list of { g: 'LineString', p: [[x, z], ...] } in world metres, the mapped lines from OpenStreetMap. Needs numpy, scipy, rasterio, pillow."""
import os, json, sys, argparse, urllib.request, urllib.parse
import numpy as np, rasterio
from rasterio.enums import Resampling
from rasterio.windows import from_bounds
from concurrent.futures import ThreadPoolExecutor
E0, N0 = 2631504.0, 1162296.0   # the world's north-west corner in LV95, as in common.py (which needs pyproj)
STAC = 'https://data.geo.admin.ch/api/stac/v0.9/collections/'
KINDS = {'relief': ('ch.swisstopo.swissalti3d', '_0.5_2056_5728.tif', 1, .5, 'float32', 1), 'surface': ('ch.swisstopo.swisssurface3d-raster', '_0.5_2056_5728.tif', 1, .5, 'float32', 1),
         'photo': ('ch.swisstopo.swissimage-dop10', '_0.1_2056.tif', 3, .5, 'uint8', 1), 'photo2': ('ch.swisstopo.swissimage-dop10', '_2_2056.tif', 3, 2, 'uint8', 1), 'photo_old': ('ch.swisstopo.swissimage-dop10', '_0.1_2056.tif', 3, .5, 'uint8', 2)}
def tiles(col, end, box, back):
    """newest sheet of each kilometre square, or with back = 2 the one before it"""
    x0, z0, x1, z1 = box; lon = lambda e, n: 7.438632495 + ((e - 2.6e6) / 1e6 * 4.72973056 + .7925714 * (e - 2.6e6) / 1e6 * (n - 1.2e6) / 1e6) * 100 / 36
    lat = lambda e, n: 46.951082 + ((n - 1.2e6) / 1e6 * 3.23864877 - .27135379 * ((e - 2.6e6) / 1e6) ** 2 - .00248205 * ((n - 1.2e6) / 1e6) ** 2) * 100 / 36
    e0, e1, n0, n1 = E0 + x0, E0 + x1, N0 - z1, N0 - z0; url = f'{STAC}{col}/items?' + urllib.parse.urlencode(dict(bbox=f'{lon(e0, n0):.5f},{lat(e0, n0):.5f},{lon(e1, n1):.5f},{lat(e1, n1):.5f}', limit=100)); all_ = {}
    while url:
        j = json.load(urllib.request.urlopen(url, timeout=60)); url = next((l['href'] for l in j['links'] if l['rel'] == 'next'), None)
        for f in j['features']:
            p = f['id'].split('_'); ke, kn = (int(v) * 1000 for v in p[-1].split('-')); href = next((a['href'] for k, a in f['assets'].items() if k.endswith(end)), None)
            if href and ke < e1 and ke + 1000 > e0 and kn < n1 and kn + 1000 > n0: all_.setdefault((ke, kn), []).append((p[-2], f['properties'].get('datetime', ''), href))
    return {k: sorted(v)[-min(back, len(v))] for k, v in all_.items()}
def fetch(out, box):
    os.makedirs(out, exist_ok=True); x0, z0, x1, z1 = box
    for name, (col, end, bands, cell, kind, back) in KINDS.items():
        p = f'{out}/{name}.npy'
        if os.path.exists(p): continue
        w, h = round((x1 - x0) / cell), round((z1 - z0) / cell); a = np.zeros((bands, h, w), kind); t = tiles(col, end, box, back); got = 0
        def one(kv):
            (ke, kn), (year, when, href) = kv; e0, e1, n0, n1 = max(ke, E0 + x0), min(ke + 1000, E0 + x1), max(kn, N0 - z1), min(kn + 1000, N0 - z0)
            for go in range(4):
                try:
                    with rasterio.open('/vsicurl/' + href) as ds: return e0, n1, ds.read(list(range(1, bands + 1)), window=from_bounds(e0, n0, e1, n1, ds.transform), out_shape=(bands, round((n1 - n0) / cell), round((e1 - e0) / cell)), resampling=Resampling.average), (year, when)
                except Exception as x: err = x
            raise err
        with ThreadPoolExecutor(4) as ex:
            for e, n, b, when in ex.map(one, t.items()): c, r = round((e - E0 - x0) / cell), round((N0 - n - z0) / cell); a[:, r:r + b.shape[1], c:c + b.shape[2]] = b; got += b.shape[1] * b.shape[2]
        np.save(p, a[0] if bands == 1 else a.transpose(1, 2, 0)); print(name, 'covered', round(got / w / h, 3), sorted({v[:2] for v in t.values()}), flush=True)
    json.dump(dict(box=box), open(f'{out}/box.json', 'w'))
# The course, read off hillshade, slope map and photo. cut: a bulldozed floor as wide as a piste, its edges are looked for; road: a bench too narrow for a piste, so the course is certain and the width is not;
# open: groomed over natural meadow, neither relief nor photo shows an edge and the mapped line is used; lane: no piste at all, the way through the trees to the lip. The number is the half width where none is seen.
GUIDE = [('Bietenhorn', '6', 'open', 14, [(1184, 4446), (1210, 4443), (1249, 4446), (1330, 4467), (1430, 4496), (1510, 4514), (1555, 4508), (1608, 4496), (1650, 4505), (1723, 4521), (1780, 4506), (1822, 4488)]),
         ('Bietenhorn', '6', 'road', 9, [(1860, 4494), (1885, 4504), (1910, 4521), (1940, 4531), (1960, 4544)]), ('Bietenhorn', '6', 'open', 13, [(1978, 4566), (2005, 4596)]),
         ('Kanonenrohr', '9', 'open', 13, [(2037, 4617), (2072, 4621)]), ('Kanonenrohr', '9', 'cut', 9, [(2100, 4615), (2130, 4609), (2160, 4615), (2178, 4634), (2188, 4660), (2195, 4688)]), ('Kanonenrohr', '9', 'open', 11, [(2208, 4714), (2240, 4745), (2275, 4781), (2300, 4808)]),
         ('Kanonenrohr', '9', 'cut', 8, [(2313, 4835), (2320, 4856), (2342, 4855), (2363, 4842), (2378, 4826), (2380, 4846), (2369, 4864), (2349, 4882), (2336, 4901), (2334, 4922), (2347, 4949), (2359, 4967), (2369, 4966), (2374, 4950), (2374, 4933), (2382, 4924), (2393, 4932), (2402, 4957), (2415, 5000), (2427, 5036), (2439, 5054), (2462, 5067), (2491, 5077), (2528, 5089), (2578, 5108), (2624, 5125)]),
         ('Variante Inferno', '4', 'road', 8, [(2652, 5134), (2668, 5112), (2662, 5078), (2640, 5052), (2621, 5034), (2622, 5012), (2640, 4983), (2660, 4957), (2690, 4949), (2725, 4939), (2755, 4923), (2813, 4893), (2866, 4851), (2941, 4808), (2977, 4769), (3034, 4722), (3077, 4699), (3106, 4662), (3118, 4625)]), ('Variante Inferno', '4', 'open', 11, [(3126, 4592), (3162, 4566), (3192, 4510)]),
         ('Piste 25', '25', 'open', 12, [(3252, 4482), (3286, 4445), (3315, 4414), (3350, 4384)]), ('Dreistern', '19', 'open', 13, [(3385, 4350), (3412, 4328), (3446, 4290), (3468, 4256), (3505, 4222), (3540, 4192), (3562, 4168)]),
         ('Piste 33', '33', 'road', 7, [(3594, 4149), (3602, 4120), (3610, 4088), (3635, 4053), (3670, 4023), (3700, 4004), (3727, 3995), (3752, 4002), (3795, 3995)]), ('The lane', '', 'lane', 9, [(3818, 4001), (3846, 4006), (3880, 4003), (3914, 3993), (3950, 3981), (3986, 3970), (4006, 3967)])]
STEP = 15
def load(out): return (json.load(open(f'{out}/box.json'))['box'], *(np.load(f'{out}/{k}.npy') for k in ('relief', 'surface', 'photo')))
def ground(a, box, x, z):
    from scipy.ndimage import map_coordinates
    v = map_coordinates(a, [(np.atleast_1d(z) - box[1]) * 2 - .5, (np.atleast_1d(x) - box[0]) * 2 - .5], order=1, mode='nearest'); return v if np.ndim(x) else v[0]
def even(pts, step, ease=0):
    """points at an even distance along a line, corners eased over so many metres"""
    from scipy.ndimage import gaussian_filter1d
    p = np.array(pts, float); s = np.r_[0, np.cumsum(np.hypot(*np.diff(p, axis=0).T))]; q = np.linspace(0, s[-1], round(s[-1] / .5) + 1); f = np.stack([np.interp(q, s, p[:, 0]), np.interp(q, s, p[:, 1])], 1)
    if ease: f = gaussian_filter1d(f, ease * 2, axis=0, mode='nearest'); return even(f, step)
    k = np.arange(0, s[-1] + 1e-6, step); return np.stack([np.interp(k, s, p[:, 0]), np.interp(k, s, p[:, 1])], 1)
def across(line):
    t = np.gradient(line, axis=0); t /= np.hypot(*t.T)[:, None]; return t, np.stack([t[:, 1], -t[:, 0]], 1)   # the way on, and the left hand of somebody going that way (x east, z south)
def floor_of(h, u):
    """the flat floor in a section h(u) around u = 0: from a tilted plane in the middle outward to where the ground leaves it by half a metre and stays away. None on a side where it never does within 16 m"""
    a, b = -2.5, 2.5; end = (None, None)
    for _ in range(3):
        m = (u >= a) & (u <= b); k = np.polyfit(u[m], h[m], 1); k[0] = np.clip(k[0], -.3, .3); off = np.abs(h - np.polyval([k[0], np.median(h[m] - k[0] * u[m])], u)) > .5; got = []
        for side in (-1, 1): o = np.where(off & np.roll(off, -side) & np.roll(off, -2 * side) & (u * side > 1) & (u * side < 16))[0]; got.append(None if not len(o) else u[o[0] if side > 0 else o[-1]] - side * .5)
        end = tuple(got); a, b = (max(end[0], -12) if end[0] is not None else -6), (min(end[1], 12) if end[1] is not None else 6)
        if b - a < 3: break
    return end
def trace(out, mapped, to):
    from scipy.ndimage import median_filter, gaussian_filter1d
    box, rel, sur, _ = load(out); line = even([p for g in GUIDE for p in g[4]], 2.5, 4); fine = np.concatenate([np.full(len(g[4]), i) for i, g in enumerate(GUIDE)]); pts = np.array([p for g in GUIDE for p in g[4]], float)
    near = np.hypot(line[:, None, 0] - pts[None, :, 0], line[:, None, 1] - pts[None, :, 1]); order = np.zeros(len(line), int); at = 0   # which leg a station belongs to: hairpins lie close together, so it only ever moves on
    for i in range(len(line)):
        while at + 1 < len(pts) and near[i, at + 1] < near[i, at]: at += 1
        order[i] = fine[at]
    u = np.arange(-30, 30.5, .5); L = np.full((len(line), 2), np.nan)
    for turn in range(2):   # find the floor, move the middle into it, look again
        t, w = across(line); sec = lambda a, i: np.mean([ground(a, box, line[i, 0] + w[i, 0] * u + t[i, 0] * d, line[i, 1] + w[i, 1] * u + t[i, 1] * d) for d in (-1.5, 0, 1.5)], 0); shift = np.zeros(len(line)); L[:] = np.nan
        for i in range(len(line)):
            if GUIDE[order[i]][2] not in ('cut', 'road'): continue
            r, l = floor_of(sec(rel, i), u)   # u grows to the left
            if l is not None: L[i, 0] = l
            if r is not None: L[i, 1] = -r
            if l is not None and r is not None and l - r > 3: shift[i] = np.clip((l + r) / 2, -6, 6)
        if turn == 0: line = even(line + w * gaussian_filter1d(median_filter(shift, 7), 3)[:, None], 2.5, 2); order = order[np.minimum(np.round(np.linspace(0, len(order) - 1, len(line))).astype(int), len(order) - 1)]
    t, w = across(line); n = round(STEP / 2.5); osm = [np.array(q['p']) for q in json.load(open(mapped)) if q['g'] == 'LineString']
    def far(p, ways):
        best = 1e9
        for q in ways: a, d = q[:-1], np.diff(q, axis=0); k = np.clip(((p - a) * d).sum(1) / np.maximum((d * d).sum(1), 1e-9), 0, 1); best = min(best, np.hypot(*(a + d * k[:, None] - p).T).min())
        return best
    pick = lambda e: [q for q in osm if min(np.hypot(*(q[0] - e[0])), np.hypot(*(q[-1] - e[0]))) < 25 and min(np.hypot(*(q[-1] - e[1])), np.hypot(*(q[0] - e[1]))) < 25]
    ways = sum((pick(np.array(e, float)) for e in [((1178, 4452), (2112, 4687)), ((2026, 4622), (2664, 5146)), ((2679, 5119), (3196, 4508)), ((3097, 4520), (3562, 4162)), ((2928, 4474), (3532, 3280)), ((3594, 4153), (3856, 3918)), ((3562, 4162), (3594, 4153))]), [])
    P = []
    for i in [*range(0, len(line), n), len(line) - 1]:
        name, number, kind, half, _ = GUIDE[order[i]]; win = slice(max(0, i - 2), i + 3); med = lambda k: (lambda v: float(np.median(v)) if len(v) >= 3 else None)(L[win, k][~np.isnan(L[win, k])]); f = [med(0), med(1)] if kind in ('cut', 'road') else [None, None]
        tall = np.max([ground(sur, box, line[i, 0] + w[i, 0] * u + t[i, 0] * d, line[i, 1] + w[i, 1] * u + t[i, 1] * d) - ground(rel, box, line[i, 0] + w[i, 0] * u + t[i, 0] * d, line[i, 1] + w[i, 1] * u + t[i, 1] * d) for d in (-3, 0, 3)], 0) > 3
        wood = [next((float(abs(v)) for v in (u[u > 1] if s > 0 else u[u < -1][::-1]) if tall[round((v + 30) * 2)]), None) for s in (1, -1)]; wide = f[0] is not None and f[1] is not None and f[0] + f[1] >= 10
        edge = [f[k] if wide and kind == 'cut' else max(half, f[k] or 0) for k in (0, 1)]
        if kind == 'open': edge = [min(edge[k], max(wood[k] - 1, 5)) if wood[k] else edge[k] for k in (0, 1)]   # nothing is felled for a piste over a meadow
        y = ground(rel, box, *line[i]); h5 = [float(ground(rel, box, *(line[i] + w[i] * d))) for d in (6, -6)]
        P.append(dict(x=round(line[i, 0], 1), z=round(line[i, 1], 1), y=round(float(y), 2), left=round(edge[0], 1), right=round(edge[1], 1), piste=(name + ' ' + number).strip(), sure='edges' if wide and kind == 'cut' else 'line' if any(v is not None for v in f) else 'lane' if kind == 'lane' else 'mapped',
            floor=[None if v is None else round(v, 1) for v in f], trees=wood, cross=round((h5[0] - h5[1]) / 12, 2), off=None if kind == 'lane' else round(float(far(line[i], ways)), 1)))
    for k in ('left', 'right'):   # one odd section must not make a notch
        for p, v in zip(P, gaussian_filter1d(median_filter([p[k] for p in P], 3, mode='nearest'), .8, mode='nearest')): p[k] = round(float(v), 1)
    half = even(line, .5); half = half[:round((len(line) - 1) * 5) + 1]
    json.dump(dict(points=P, profile=dict(step=.5, y=[round(float(v), 2) for v in ground(rel, box, half[:, 0], half[:, 1])]), notes=NOTES), open(to, 'w'))
    return P
NOTES = ['World metres: x east, z south, y above sea level, from the 0.5 m relief (2025 sheets) before any shaping. Points are 15 m apart from the top (the last one closes the line); profile.y is the same middle every 0.5 m.',
    'left and right are metres from the middle to the edge of the piste, as seen by somebody going down. floor is what the relief shows of the bulldozed floor on each side, null where none is seen. trees: metres to the first tree over 3 m (surface model 2022), null beyond 30 m; on the forest roads they hang over the piste and would have to go.',
    'sure: edges = both edges of a piste-wide floor stand in the relief; line = a road-wide bench shows the course, the width is chosen; mapped = open meadow, no edge to be seen, the mapped line with a chosen width; lane = no piste, the way through the trees to the lip.',
    'cross is the natural fall across the middle 12 m, positive when the left side is higher. off is the distance to the nearest mapped line of these pistes.',
    'NOT downhill all the way: the forest road of Variante Inferno climbs 34 m between 2280 m and 2720 m from the top (1,845 to 1,880 m above sea level).']
def draw(out, mapped, chain, to):
    from PIL import Image, ImageDraw
    box, rel, _, photo = load(out); P = json.load(open(chain))['points']; mid = np.array([(p['x'], p['z']) for p in P]); t, w = across(mid); l = mid + w * np.array([[p['left']] for p in P]); r = mid - w * np.array([[p['right']] for p in P]); os.makedirs(to, exist_ok=True)
    gz, gx = np.gradient(rel, .5); shade = np.clip((.62 + .45 * gx + .45 * gz) / np.sqrt(1 + gx * gx + gz * gz), 0, 1); osm = [q['p'] for q in json.load(open(mapped)) if q['g'] == 'LineString']; tint = dict(edges=(60, 255, 90), line=(255, 220, 40), mapped=(80, 200, 255), lane=(255, 255, 255))
    for k, i in enumerate(range(0, len(P) - 1, 26)):
        q = np.concatenate([l[i:i + 28], r[i:i + 28]]); x0, z0 = q.min(0) - 35; x1, z1 = q.max(0) + 35; c = 4 if max(x1 - x0, z1 - z0) < 330 else 3; both = []
        for a in ((np.stack([shade] * 3, -1) * 255).astype('uint8'), photo):
            im = Image.fromarray(a[int((z0 - box[1]) * 2):int((z1 - box[1]) * 2), int((x0 - box[0]) * 2):int((x1 - box[0]) * 2)]); im = im.resize((int((x1 - x0) * c), int((z1 - z0) * c)), Image.LANCZOS); d = ImageDraw.Draw(im); T = lambda p: ((p[0] - x0) * c, (p[1] - z0) * c)
            for o in osm: d.line([T(p) for p in o], fill=(255, 0, 200), width=1)
            for j in range(max(0, i - 2), min(len(P) - 1, i + 29)):
                for e in (l, r): d.line([T(e[j]), T(e[j + 1])], fill=tint[P[j]['sure']], width=2)
                if not j % 4: d.line([T(l[j]), T(r[j])], fill=tint[P[j]['sure']], width=1); d.text(T(mid[j]), f"{j * STEP}", fill=(255, 255, 255), stroke_fill=(0, 0, 0), stroke_width=1)
            both.append(im)
        W, H = both[0].size; tall = W < H * 1.2; o = Image.new('RGB', (W * 2 + 6, H) if tall else (W, H * 2 + 6)); o.paste(both[0], (0, 0)); o.paste(both[1], (W + 6, 0) if tall else (0, H + 6)); o.save(f'{to}/trace-{k}.jpg', quality=88)
if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('step', choices=['fetch', 'trace', 'draw']); ap.add_argument('--out', required=True); ap.add_argument('--box', type=float, nargs=4, help='west north east south in world metres'); ap.add_argument('--mapped'); ap.add_argument('--chain'); ap.add_argument('--to'); a = ap.parse_args()
    if a.step == 'fetch': fetch(a.out, a.box)
    if a.step == 'trace': trace(a.out, a.mapped, a.to)
    if a.step == 'draw': draw(a.out, a.mapped, a.chain, a.to)
