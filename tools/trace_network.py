"""Moves the mapped pistes of the Mürren side on to the ground they were built on, as far as swisstopo's 0.5 m relief, surface model and photos show it, and measures the width where both edges stand.
  node tools/bake_pistes.mjs lines        (writes .cache/pistes_lines.json, the mapped lines joined into runs)
  trace_network.py fetch --out DIR        trace_network.py trace --out DIR [--chain chain.json]        trace_network.py draw --out DIR --to DIR2        node tools/bake_pistes.mjs
DIR stays outside the repository. `trace` writes tools/pistes_traced.json. chain.json comes from trace_pistes.py, where the six pistes from Bietenhorn down to the cliff were read off the pictures by hand; they are taken from there as they are.
Every other run is found by the program: across the mapped line it looks for the way that is flattest from side to side, smoothest and free of trees, and pays for every metre it leaves the map. On an open meadow all ways look alike and the map wins."""
import os, sys, json, argparse
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__))); import numpy as np, trace_pistes as T
from scipy.ndimage import map_coordinates, gaussian_filter1d, median_filter
HERE = os.path.dirname(os.path.abspath(__file__)); LINES, TRACED = HERE + '/../.cache/pistes_lines.json', HERE + '/pistes_traced.json'
BOX = [60., 2300., 4200., 6950.]; STEP, SIDE, GRAIN = 5, 24, 1.5   # metres between sections, how far to a side it looks, and in what steps
def fetch(out):
    for k in ('photo_old', 'photo2'): T.KINDS.pop(k)
    a, b, c, _, e, f = T.KINDS['surface']; T.KINDS['surface'] = (a, b, c, 1, e, f); T.fetch(out, BOX)
def load(out): return tuple(np.load(f'{out}/{k}.npy', mmap_mode='r') for k in ('relief', 'surface', 'photo'))
def at(a, cell, x, z):
    """only the part of a sheet that is asked for is read"""
    u, v = (np.asarray(x) - BOX[0]) / cell - .5, (np.asarray(z) - BOX[1]) / cell - .5; i0, j0 = max(0, int(u.min()) - 2), max(0, int(v.min()) - 2); s = np.asarray(a[j0:int(v.max()) + 4, i0:int(u.max()) + 4], np.float32); return map_coordinates(s, [v - j0, u - i0], order=1, mode='nearest')
def splice(line, C):
    """the hand-read middle in place of the mapped one, from where it begins to where it ends"""
    near = lambda p: int(np.argmin(np.hypot(*(line - p).T))); a, b = near(C[0]), near(C[-1]); head, tail = line[:max(0, a - 4)], line[b + 5:]; return np.concatenate([head, C, tail]), np.concatenate([np.zeros(len(head), bool), np.ones(len(C), bool), np.zeros(len(tail), bool)])
def trace(out, chain):
    rel, sur, _ = load(out); runs = json.load(open(LINES)); known = {}; res = []
    if chain:
        for p in json.load(open(chain))['points']: known.setdefault(p['piste'], []).append(p)
    for r in runs:
        line = T.even(r['p'], STEP, 3); fixed = np.zeros(len(line), bool); wide = np.zeros(len(line)); C = None
        for name, P in known.items():   # the six are recognised by where they lie
            c = np.array([(p['x'], p['z']) for p in P]); d = lambda p: np.hypot(*(line - p).T).min()
            if 'lane' not in name and max(d(c[len(c) // 5]), d(c[len(c) // 2]), d(c[-1 - len(c) // 5])) < 21 and len(C or []) < len(c): C = P
        if C:
            c = np.array([(p['x'], p['z']) for p in C]); _, w = T.across(c); c = c + w * np.array([[(p['left'] - p['right']) / 2] for p in C]); c = T.even(c, STEP); line, fixed = splice(line, c); wide = np.zeros(len(line)); q = np.array([(p['x'], p['z']) for p in C]); hw = np.array([(p['left'] + p['right']) / 2 for p in C])
            for i in np.where(fixed)[0]: k = np.argmin(np.hypot(*(q - line[i]).T)); wide[i] = hw[k]
        t, w = T.across(line); n = len(line); u = np.arange(-40, 40.5, .5); X, Z = [line[:, k, None, None] + w[:, k, None, None] * u[None, None, :] + t[:, k, None, None] * np.array([-2., 0, 2.])[None, :, None] for k in (0, 1)]
        H = at(rel, .5, X, Z); tall = (at(sur, 1, X, Z) - H).max(1) > 2.5; H = H.mean(1); o = np.arange(-SIDE, SIDE + .1, GRAIN); cost = np.zeros((n, len(o)))
        for k, q in enumerate(o):
            m = np.abs(u - q) <= 5; v = u[m] - q; h = H[:, m]; lean = (h * v).sum(1) / (v * v).sum(); rough = np.sqrt(np.mean((h - h.mean(1)[:, None] - lean[:, None] * v) ** 2, 1)); cost[:, k] = 3 * np.minimum(np.abs(lean), .6) + 1.2 * np.minimum(rough, .8) + .9 * tall[:, np.abs(u - q) <= 6].mean(1) + 1.1 * (q / SIDE) ** 2
        turn = np.gradient(np.unwrap(np.arctan2(t[:, 0], t[:, 1]))) / STEP   # positive to the left; on the inside of a bend there is only so much room
        end = np.minimum(np.arange(n), n - 1 - np.arange(n)) * STEP
        for i in range(n):
            if fixed[i]: cost[i] += 1e3 * (np.abs(o) > .1); continue
            cost[i] += np.abs(o) * max(0, 1 - end[i] / 40) * .15 + 50 * (o * turn[i] > .6)   # it begins and ends where the map says
        best = cost[0].copy(); back = np.zeros((n, len(o)), int); jump = np.arange(-2, 3)
        for i in range(1, n):
            c = np.stack([np.r_[np.full(max(0, -j), 1e9), best[max(0, j):len(o) + min(0, j)], np.full(max(0, j), 1e9)] + .12 * j * j for j in jump]); back[i] = np.arange(len(o)) + jump[c.argmin(0)]; best = c.min(0) + cost[i]
        k = int(best.argmin()); off = np.zeros(n)
        for i in range(n - 1, -1, -1): off[i] = o[k]; k = back[i, k]
        off = gaussian_filter1d(off, 3); off[fixed] = 0; moved = line + w * off[:, None]
        t, w = T.across(moved); mid = np.zeros(n); how = ['map'] * n; edge = np.full((n, 2), np.nan); wood = np.full((n, 2), 40.)
        X, Z = [moved[:, k, None, None] + w[:, k, None, None] * u[None, None, :] + t[:, k, None, None] * np.array([-2., 0, 2.])[None, :, None] for k in (0, 1)]; H = at(rel, .5, X, Z); tall = (at(sur, 1, X, Z) - H).max(1) > 3; H = H.mean(1)
        for i in range(n):
            r_, l_ = T.floor_of(H[i], u); edge[i] = [np.nan if l_ is None else l_, np.nan if r_ is None else -r_]
            if l_ is not None and r_ is not None and l_ - r_ > 4:   # a floor somebody made: the ground bends away by a metre or more soon after both its edges. A bumpy meadow does not
                m = (u >= r_) & (u <= l_); k = np.polyfit(u[m], H[i][m], 1); away = [np.abs(H[i][np.searchsorted(u, q)] - np.polyval(k, q)) for q in (min(l_ + 6, 40), max(r_ - 6, -40))]
                if min(away) < 1 or abs(k[0]) > .3: edge[i] = np.nan
            for s in (0, 1): hit = np.where(tall[i] & ((u > 2) if s == 0 else (u < -2)))[0]; wood[i, s] = min(40, np.abs(u[hit]).min()) if len(hit) else 40
        for i in range(n):
            if fixed[i]: how[i] = 'hand'; continue
            win = slice(max(0, i - 2), i + 3); e = [np.nanmedian(edge[win, s]) if (~np.isnan(edge[win, s])).sum() >= 4 else None for s in (0, 1)]; f = np.median(wood[win], 0)
            if None not in e and sum(e) >= 11: how[i] = 'edges'; wide[i] = sum(e) / 2; mid[i] = np.clip((e[0] - e[1]) / 2, -6, 6)
            elif f.max() < 34 and f.sum() > 13: how[i] = 'wood'; wide[i] = f.sum() / 2 - 1; mid[i] = np.clip((f[0] - f[1]) / 2, -7, 7)   # an aisle through the trees
            elif None not in e: how[i] = 'road'   # a bench narrower than a piste: the course is sure, the width is not
        mid[:3] = mid[-3:] = 0; mid = gaussian_filter1d(median_filter(mid, 5), 3); mid[fixed] = 0; moved = moved + w * mid[:, None]
        res.append(dict(key=r['key'], name=r['name'], line=[[round(float(a), 1), round(float(b), 1)] for a, b in moved], half=[round(float(v), 1) for v in wide], how=how, off=np.hypot(*(moved - line).T)))
    # where one run begins or ends on another, it goes to where that one lies now
    old = [T.even(r['p'], STEP, 3) for r in runs]; new = [np.array(q['line']) for q in res]; near = lambda p, L: (lambda d: (float(d.min()), int(d.argmin())))(np.hypot(*(L - p).T))
    for a, r in enumerate(res):
        for e in (0, -1):
            d, k, b = min((*near(old[a][e], old[b]), b) for b in range(len(res)) if b != a)
            if d > 16: continue
            other = new[b]; to = other[near(old[b][k], other)[1]]; m = new[a]; s = (np.arange(len(m)) if e == 0 else np.arange(len(m))[::-1]) * STEP; m += (to - m[e]) * (np.clip(1 - s / 60, 0, 1) ** 2 * (3 - 2 * np.clip(1 - s / 60, 0, 1)))[:, None]
    for r, m in zip(res, new):
        h, off = r['how'], r.pop('off'); print(f"{r['name'] or '-':22s} {len(m) * STEP:5d} m  " + '  '.join(f'{k} {100 * h.count(k) // len(h):3d}%' for k in ('hand', 'edges', 'wood', 'road', 'map')) + f'  moved by {off.mean():.1f}, at most {off.max():.1f} m'); r['line'] = [[round(float(a), 1), round(float(b), 1)] for a, b in m[::2]] + ([[round(float(v), 1) for v in m[-1]]] if len(m) % 2 == 0 else []); r['half'] = r['half'][::2] + (r['half'][-1:] if len(m) % 2 == 0 else [])
    json.dump([{k: v for k, v in r.items() if k != 'how'} | dict(hand=[int(h == 'hand') for h in r['how'][::2]] if 'hand' in r['how'] else None) for r in res], open(TRACED, 'w'), separators=(',', ':'))
    json.dump([r['how'][::2] for r in res], open(f'{out}/how.json', 'w'))
def draw(out, to):
    """the outline on relief and photo, sheet by sheet: pink the map, green where the edges were seen, yellow an aisle in the wood, orange a bench, blue the map's word, white read by hand"""
    from PIL import Image, ImageDraw
    rel, _, photo = load(out); runs, res = json.load(open(LINES)), json.load(open(TRACED)); how = json.load(open(f'{out}/how.json')); os.makedirs(to, exist_ok=True); tint = dict(edges=(60, 255, 90), wood=(255, 230, 40), road=(255, 150, 30), map=(80, 200, 255), hand=(255, 255, 255)); W = 700
    for x0 in range(60, 4200, W):
        for z0 in range(2300, 6950, W):
            inside = lambda p: x0 <= p[0] < x0 + W and z0 <= p[1] < z0 + W
            if sum(inside(p) for r in res for p in r['line']) < 6: continue
            i, j = int((x0 - BOX[0]) * 2), int((z0 - BOX[1]) * 2); h = np.asarray(rel[j:j + W * 2, i:i + W * 2], np.float32); gz, gx = np.gradient(h, .5); shade = np.clip((.62 + .45 * gx + .45 * gz) / np.sqrt(1 + gx * gx + gz * gz), 0, 1); o = Image.new('RGB', (h.shape[1] * 2 + 6, h.shape[0]))
            for b, a in enumerate(((np.stack([shade] * 3, -1) * 255).astype('uint8'), np.asarray(photo[j:j + W * 2, i:i + W * 2]))):
                im = Image.fromarray(a); d = ImageDraw.Draw(im); P = lambda p: ((p[0] - x0) * 2, (p[1] - z0) * 2)
                for r in runs: d.line([P(p) for p in r['p']], fill=(255, 0, 200), width=1)
                for n, (r, hw) in enumerate(zip(res, how)):
                    L = np.array(r['line']); _, w = T.across(L); s = np.array([v or 10 for v in r['half']])[:, None]
                    for e in (L + w * s, L - w * s):
                        for k in range(len(L) - 1): d.line([P(e[k]), P(e[k + 1])], fill=tint[hw[k]], width=2)
                    for k in range(5, len(L), 20):
                        if inside(L[k]): d.text(P(L[k]), str(n), fill=(255, 255, 255), stroke_fill=(0, 0, 0), stroke_width=1)
                o.paste(im, (b * (h.shape[1] + 6), 0))
            o.save(f'{to}/net-{x0}-{z0}.jpg', quality=85)
if __name__ == '__main__':
    ap = argparse.ArgumentParser(); ap.add_argument('step', choices=['fetch', 'trace', 'draw']); ap.add_argument('--out', required=True); ap.add_argument('--chain'); ap.add_argument('--to'); a = ap.parse_args()
    if a.step == 'fetch': fetch(a.out)
    if a.step == 'trace': trace(a.out, a.chain)
    if a.step == 'draw': draw(a.out, a.to)
