"""Bake the playable heightmap (4 m) and the far backdrop (64 m) from AWS Terrain Tiles (terrarium)."""
import io, os, sys, gzip, json, math
import numpy as np, requests
from PIL import Image
from scipy.ndimage import map_coordinates
sys.path.insert(0, os.path.dirname(__file__))
from common import *
CACHE = os.path.join(os.path.dirname(__file__), '..', '.cache', 'terrarium'); os.makedirs(CACHE, exist_ok=True)
OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'data')
def tile(z, x, y):
    p = f'{CACHE}/{z}_{x}_{y}.png'
    if not os.path.exists(p):
        r = requests.get(f'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png', timeout=60); r.raise_for_status()
        open(p, 'wb').write(r.content)
    a = np.asarray(Image.open(p).convert('RGB'), dtype=np.float64)
    return a[..., 0] * 256 + a[..., 1] + a[..., 2] / 256 - 32768
def merc(lon, lat, z):
    n = 2 ** z * 256
    x = (lon + 180) / 360 * n
    y = (1 - np.arcsinh(np.tan(np.radians(lat))) / math.pi) / 2 * n
    return x, y
def sample(z, e, n):
    lon, lat = to_wgs.transform(e, n)
    px, py = merc(lon, lat, z)
    tx0, tx1 = int(px.min() // 256), int(px.max() // 256); ty0, ty1 = int(py.min() // 256), int(py.max() // 256)
    mos = np.zeros(((ty1 - ty0 + 1) * 256, (tx1 - tx0 + 1) * 256))
    for ty in range(ty0, ty1 + 1):
        for tx in range(tx0, tx1 + 1):
            mos[(ty - ty0) * 256:(ty - ty0 + 1) * 256, (tx - tx0) * 256:(tx - tx0 + 1) * 256] = tile(z, tx, ty)
    return map_coordinates(mos, [py - ty0 * 256 - 0.5, px - tx0 * 256 - 0.5], order=3, mode='nearest')
def grid(n, cell):
    half = n * cell / 2
    e = CENTER_E - half + (np.arange(n) + 0.5) * cell
    nn = CENTER_N + half - (np.arange(n) + 0.5) * cell
    return np.meshgrid(e, nn)
def write(name, h, step=0.1):
    """u16 heights in `step` metres above min, plane-predicted (left+up-upleft), bytes split into low/high planes, gzipped."""
    lo = float(h.min()); q = np.round((h - lo) / step).astype(np.int64)
    pred = np.zeros_like(q); pred[:, 1:] += q[:, :-1]; pred[1:, :] += q[:-1, :]; pred[1:, 1:] -= q[:-1, :-1]
    d = ((q - pred) & 0xFFFF).astype('<u2')
    with gzip.open(f'{OUT}/{name}.bin.gz', 'wb', 9) as f: f.write((d & 255).astype(np.uint8).tobytes()); f.write((d >> 8).astype(np.uint8).tobytes())
    return lo, float(h.max())
if __name__ == '__main__':
    z = int(sys.argv[1]) if len(sys.argv) > 1 else 14
    e, n = grid(N, CELL); h = sample(z, e, n)
    np.save(f'{OUT}/../../.cache/height.npy', h.astype(np.float32))
    lo, hi = write('height', h)
    e, n = grid(FAR_N, FAR_CELL); hf = sample(11, e, n)
    flo, fhi = write('far', hf)
    meta = dict(n=N, cell=CELL, min=lo, max=hi, farN=FAR_N, farCell=FAR_CELL, farMin=flo, farMax=fhi, e0=E0, n0=N0, source=f'terrarium z{z}')
    json.dump(meta, open(f'{OUT}/meta.json', 'w'))
    print(meta, os.path.getsize(f'{OUT}/height.bin.gz') / 1e6, 'MB')
    # preview hillshade
    gy, gx = np.gradient(h, CELL); sh = np.clip((-gx * -0.6 + gy * -0.6 + 1) / np.sqrt(gx**2 + gy**2 + 1) / 1.3, 0, 1)
    Image.fromarray((sh * 255).astype(np.uint8)).resize((1024, 1024)).save(f'{OUT}/../../.cache/hillshade.png')
