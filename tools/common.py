"""Shared constants for the bake scripts. World frame: LV95 metres, x=east, z=south, origin at NW corner."""
from pyproj import Transformer
CENTER_E, CENTER_N = 2635600.0, 1158200.0
N = 4096            # height samples per side
CELL = 2.0          # metres per sample
SIZE = N * CELL     # 8192 m
E0 = CENTER_E - SIZE / 2   # west edge
N0 = CENTER_N + SIZE / 2   # north edge
FAR_N, FAR_CELL = 512, 64.0
to_wgs = Transformer.from_crs(2056, 4326, always_xy=True)
to_lv = Transformer.from_crs(4326, 2056, always_xy=True)
def world_from_lonlat(lon, lat):
    e, n = to_lv.transform(lon, lat)
    return e - E0, N0 - n
def bbox_lonlat(margin=300.0):
    xs = [E0 - margin, E0 + SIZE + margin]; ys = [N0 + margin, N0 - SIZE - margin]
    pts = [to_wgs.transform(x, y) for x in xs for y in ys]
    return min(p[0] for p in pts), min(p[1] for p in pts), max(p[0] for p in pts), max(p[1] for p in pts)
