"""Bake the contours the loading sheet draws before any world data has arrived: game/ui/contours.js.

The region is the one behind the title. Lines are quantised to UNIT metres and stored as zigzag varint deltas:
per level: line count, then per line: point count, x, z, then dx dz for each further point. The river follows as one last level.
"""
import base64, gzip, json
from pathlib import Path
import contourpy
import numpy as np
from scipy import ndimage as ndi
from shapely.geometry import LineString

ROOT = Path(__file__).resolve().parent.parent
X0, Z0, W, D = 1060, 3810, 4480, 2654   # metres from the north-west corner of the map
UNIT, TOL, MIN_LEN, STEP = 3, 2.6, 60, 20


def heights():
    meta = json.loads((ROOT / '.cache/world/meta.json').read_text()); n = meta['n']
    b = np.frombuffer(gzip.open(ROOT / '.cache/world/height.bin.gz').read(), np.uint8)
    q = (b[:n * n].astype(np.uint32) | (b[n * n:2 * n * n].astype(np.uint32) << 8)).reshape(n, n)
    return ((np.cumsum(np.cumsum(q, 0), 1) & 0xffff) * meta['step'] + meta['min']).astype(np.float32), meta['cell']


def varint(out, v):
    v = v * 2 if v >= 0 else -v * 2 - 1
    while v > 127: out.append(v & 127 | 128); v >>= 7
    out.append(v)


def put(out, lines):
    varint(out, len(lines))
    for q in lines:
        varint(out, len(q)); px = pz = 0
        for x, z in q: varint(out, int(x - px)); varint(out, int(z - pz)); px, pz = x, z


def quantise(p, tol):
    q = np.round(np.array(LineString(p).simplify(tol).coords) / UNIT).astype(int)
    return q[np.r_[True, np.any(np.diff(q, axis=0) != 0, axis=1)]]


h, cell = heights(); h = ndi.gaussian_filter(h, 1.8)
i0, j0 = int(Z0 / cell), int(X0 / cell); e = h[i0:i0 + int(D / cell) + 2, j0:j0 + int(W / cell) + 2]
gen = contourpy.contour_generator(z=e); lo = int(np.ceil(e.min() / STEP) * STEP); hi = int(np.floor(e.max() / STEP) * STEP)
out = bytearray(); points = 0
for level in range(lo, hi + 1, STEP):
    keep = []
    for line in gen.lines(level):
        p = line * cell
        if np.hypot(*np.diff(p, axis=0).T).sum() < MIN_LEN: continue
        q = quantise(p, TOL)
        if len(q) > 2: keep.append(q); points += len(q)
    put(out, keep)
river = []
for w in json.loads((ROOT / 'public/data/features.json').read_text())['water']:
    if w.get('poly') or w['n'] != 'Weisse Lütschine': continue
    p = [(x - X0, z - Z0) for x, z in w['p'] if -200 < x - X0 < W + 200 and -200 < z - Z0 < D + 200]
    if len(p) > 1: river.append(quantise(p, 3))
put(out, river)
text = base64.b64encode(bytes(out)).decode()
(ROOT / 'game/ui/contours.js').write_text(
    '// Written by tools/bake_contours.py: the contours behind the title, small enough to be there before the world data.\n'
    f'export const REGION = {{ x: {X0}, z: {Z0}, w: {W}, d: {D}, unit: {UNIT}, lo: {lo}, hi: {hi}, step: {STEP}, min: {round(float(e.min()))}, max: {round(float(e.max()))} }};\n'
    f"export const DATA = '{text}';\n")
print(points, 'points', len(out), 'bytes', len(text), 'as text', 'levels', lo, hi)
