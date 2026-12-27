"""Fetch streams, roads and rail lines for the play area from Overture Maps (OSM-derived) into .cache/lines.json. With `pistes`: ski runs into .cache/pistes.json."""
import os, sys, json, re, requests
import pyarrow.parquet as pq, pyarrow.compute as pc, fsspec
from concurrent.futures import ThreadPoolExecutor
from shapely import wkb
sys.path.insert(0, os.path.dirname(__file__))
from common import *
REL = '2026-12-16.0'; HOST = 'https://overturemaps-us-west-2.s3.amazonaws.com'
fs = fsspec.filesystem('https', client_kwargs=dict(trust_env=True))
x0, y0, x1, y1 = bbox_lonlat(100)
def keys(prefix):
    out, tok = [], None
    while True:
        p = {'list-type': '2', 'prefix': prefix}
        if tok: p['continuation-token'] = tok
        t = requests.get(HOST + '/', params=p, timeout=60).text
        out += re.findall(r'<Key>([^<]+\.parquet)</Key>', t)
        m = re.search(r'<NextContinuationToken>([^<]+)<', t)
        if not m: return out
        tok = m.group(1)
def scan(key, cols):
    rows = []
    try:
        with fs.open(f'{HOST}/{key}', block_size=1 << 20, cache_type='readahead') as f:
            pf = pq.ParquetFile(f); names = [pf.schema.column(i).path for i in range(len(pf.schema))]
            ix = {n: names.index('bbox.' + n) for n in ('xmin', 'xmax', 'ymin', 'ymax')}
            for g in range(pf.metadata.num_row_groups):
                rg = pf.metadata.row_group(g); st = {n: rg.column(i).statistics for n, i in ix.items()}
                if any(s is None for s in st.values()): continue
                if st['xmin'].min > x1 or st['xmax'].max < x0 or st['ymin'].min > y1 or st['ymax'].max < y0: continue
                t = pf.read_row_group(g, columns=cols + ['bbox', 'geometry'])
                b = t['bbox'].combine_chunks()
                m = pc.and_(pc.and_(pc.less(b.field('xmin'), x1), pc.greater(b.field('xmax'), x0)), pc.and_(pc.less(b.field('ymin'), y1), pc.greater(b.field('ymax'), y0)))
                rows += t.filter(m).to_pylist()
    except Exception as ex: print('ERR', key, ex)
    return rows
def layer(theme, typ, cols):
    ks = keys(f'release/{REL}/theme={theme}/type={typ}/'); print(theme, typ, len(ks), 'files')
    with ThreadPoolExecutor(8) as ex: res = list(ex.map(lambda k: scan(k, cols), ks))
    return [r for rs in res for r in rs]
def lines(geom):
    g = wkb.loads(geom); gs = getattr(g, 'geoms', [g]); out = []
    for s in gs:
        if s.geom_type == 'LineString': out.append([[round(v, 1) for v in world_from_lonlat(*c[:2])] for c in s.coords])
        elif s.geom_type == 'Polygon': out.append([[round(v, 1) for v in world_from_lonlat(*c[:2])] for c in s.exterior.coords])
    return out
def pistes():
    """Ski runs, for tools/bake_pistes.mjs: class, geometry type, name, piste tags and points."""
    out = []
    for r in layer('base', 'land_use', ['subtype', 'class', 'names', 'source_tags']):
        t = dict(r.get('source_tags') or [])
        if r['subtype'] == 'winter_sports' or any(k.startswith('piste') for k in t):
            for l in lines(r['geometry']): out.append(dict(c=r['class'], n=(r['names'] or {}).get('primary'), t={k: v for k, v in t.items() if 'piste' in k}, g=wkb.loads(r['geometry']).geom_type, p=l))
    json.dump(out, open(os.path.join(os.path.dirname(__file__), '..', '.cache', 'pistes.json'), 'w')); print('pistes', len(out))
if __name__ == '__main__' and sys.argv[1:] == ['pistes']: pistes(); sys.exit()
if __name__ == '__main__':
    out = dict(water=[], roads=[], rail=[], aerial=[])
    for r in layer('base', 'water', ['subtype', 'class', 'names']):
        g = wkb.loads(r['geometry'])
        for l in lines(r['geometry']):
            out['water'].append(dict(c=r['class'], s=r['subtype'], poly=g.geom_type.endswith('Polygon'), n=(r['names'] or {}).get('primary'), p=l))
    for r in layer('transportation', 'segment', ['subtype', 'class']):
        k = 'rail' if r['subtype'] == 'rail' else 'roads' if r['subtype'] == 'road' else None
        if k:
            for l in lines(r['geometry']): out[k].append(dict(c=r['class'], p=l))
    for r in layer('base', 'infrastructure', ['subtype', 'class', 'names']):
        if r['subtype'] in ('aerialway',) or (r['class'] or '') in ('cable_car', 'gondola', 'chair_lift', 'drag_lift', 'aerialway_station'):
            for l in lines(r['geometry']): out['aerial'].append(dict(c=r['class'], n=(r['names'] or {}).get('primary'), p=l))
    json.dump(out, open(os.path.join(os.path.dirname(__file__), '..', '.cache', 'lines.json'), 'w'))
    import collections
    for k, v in out.items(): print(k, len(v), collections.Counter(i['c'] for i in v).most_common(12))
