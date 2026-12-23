"""Bake terrain, canopy and orthophoto rasters for the play area from swisstopo open data (LV95, 2 m)."""
import os, sys, gzip, json, io, zipfile, requests
import numpy as np, rasterio
from rasterio.enums import Resampling
from concurrent.futures import ThreadPoolExecutor
from PIL import Image
sys.path.insert(0, os.path.dirname(__file__))
from common import *
ROOT = os.path.join(os.path.dirname(__file__), '..'); CACHE = f'{ROOT}/.cache'; OUT = f'{ROOT}/public/data'
STAC = 'https://data.geo.admin.ch/api/stac/v0.9/collections/'
def items(col):
    b = bbox_lonlat(50); url = f'{STAC}{col}/items'; params = dict(bbox=','.join(map(str, b)), limit=100); out = []
    while url:
        j = requests.get(url, params=params, timeout=120).json(); out += j['features']; params = None
        url = next((l['href'] for l in j.get('links', []) if l['rel'] == 'next'), None)
    return out
def latest_by_tile(col, pick):
    best = {}
    for f in items(col):
        parts = f['id'].split('_'); key = parts[-1]; year = parts[-2]
        href = next((a['href'] for k, a in f['assets'].items() if pick(k, a)), None)
        if href and (key not in best or year > best[key][0]): best[key] = (year, href)
    return {k: v[1] for k, v in best.items()}
def mosaic(col, pick, bands, name, dtype=np.float32):
    p = f'{CACHE}/{name}.npy'
    if os.path.exists(p): return np.load(p)
    tiles = latest_by_tile(col, pick); out = np.zeros((bands, N, N), dtype); got = np.zeros((N, N), bool)
    def load(kv):
        key, href = kv; ke, kn = [int(v) * 1000 for v in key.split('-')]
        if ke + 1000 <= E0 or ke >= E0 + SIZE or kn + 1000 <= N0 - SIZE or kn >= N0: return None
        for attempt in range(4):
            try:
                with rasterio.open('/vsicurl/' + href) as ds:
                    a = ds.read(list(range(1, bands + 1)), out_shape=(bands, 500, 500), resampling=Resampling.average)
                return ke, kn, a
            except Exception as ex: err = ex
        print('FAILED', key, err); return None
    with ThreadPoolExecutor(6) as ex:
        for r in ex.map(load, tiles.items()):
            if r is None: continue
            ke, kn, a = r; c0 = int((ke - E0) / CELL); r0 = int((N0 - (kn + 1000)) / CELL)
            cs, rs = max(c0, 0), max(r0, 0); ce, re = min(c0 + 500, N), min(r0 + 500, N)
            out[:, rs:re, cs:ce] = a[:, rs - r0:re - r0, cs - c0:ce - c0]; got[rs:re, cs:ce] = True
    print(name, 'coverage', got.mean()); np.save(p, out); return out
def buildings():
    """swissBUILDINGS3D 2.0 DXF sheets (the per-sheet release) covering the play area -> .cache/b3d/<sheet>.dxf"""
    os.makedirs(f'{CACHE}/b3d', exist_ok=True); n = 0
    for f in items('ch.swisstopo.swissbuildings3d_2'):
        href = next((a['href'] for k, a in f['assets'].items() if k.endswith('.dxf.zip')), None)
        if not href: continue
        out = f"{CACHE}/b3d/{f['id'].split('_')[-1]}.dxf"; n += 1
        if os.path.exists(out): continue
        z = zipfile.ZipFile(io.BytesIO(requests.get(href, timeout=300).content)); open(out, 'wb').write(z.read(z.namelist()[0]))
    print('building sheets', n)
if __name__ == '__main__':
    os.makedirs(CACHE, exist_ok=True)
    buildings()
    dtm = mosaic('ch.swisstopo.swissalti3d', lambda k, a: k.endswith('_2_2056_5728.tif'), 1, 'dtm')[0]
    dsm = mosaic('ch.swisstopo.swisssurface3d-raster', lambda k, a: k.endswith('.tif'), 1, 'dsm')[0]
    rgb = mosaic('ch.swisstopo.swissimage-dop10', lambda k, a: k.endswith('_2_2056.tif'), 3, 'ortho', np.uint8)
    print('dtm', dtm.min(), dtm.max(), 'dsm', dsm.min(), dsm.max())
    Image.fromarray(np.moveaxis(rgb, 0, -1)).resize((1024, 1024)).save(f'{CACHE}/ortho_preview.jpg')
    gy, gx = np.gradient(dtm, CELL); sh = np.clip((gx * 0.6 - gy * 0.6 + 1) / np.sqrt(gx**2 + gy**2 + 1) / 1.3, 0, 1)
    Image.fromarray((sh * 255).astype(np.uint8)).resize((1024, 1024)).save(f'{CACHE}/hillshade.png')
