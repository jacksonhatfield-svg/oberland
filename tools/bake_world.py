"""Turn the cached source rasters/vectors into the game's data files in public/data."""
import os, sys, gzip, json, glob
import numpy as np, ezdxf
from PIL import Image, ImageDraw
from scipy import ndimage as ndi
sys.path.insert(0, os.path.dirname(__file__))
from common import *
import bake_terrain
ROOT = os.path.join(os.path.dirname(__file__), '..'); CACHE = f'{ROOT}/.cache'; OUT = f'{ROOT}/public/data'; RAW = f'{CACHE}/world'; os.makedirs(RAW, exist_ok=True)  # RAW is packed for the browser by bake_pack.mjs and bake_pictures.py
dtm = np.load(f'{CACHE}/dtm.npy')[0]; dsm = np.load(f'{CACHE}/dsm.npy')[0]; rgb = np.moveaxis(np.load(f'{CACHE}/ortho.npy'), 0, -1)
lines = json.load(open(f'{CACHE}/lines.json'))
def gz(name, arr):
    with gzip.open(f'{RAW}/{name}', 'wb', 9) as f: f.write(arr.tobytes())
    print(name, round(os.path.getsize(f'{RAW}/{name}') / 1e6, 2), 'MB')
def hsample(x, z):
    x = np.asarray(x, np.float64); sh = x.shape
    c = np.clip(np.atleast_1d(x) / CELL - 0.5, 0, N - 1); r = np.clip(np.atleast_1d(np.asarray(z, np.float64)) / CELL - 0.5, 0, N - 1)
    return ndi.map_coordinates(dtm, [r, c], order=1, mode='nearest').reshape(sh)

# ---------- terrain ----------
lo, hi = bake_terrain.write('height', dtm)
e, n = bake_terrain.grid(FAR_N, FAR_CELL); far = bake_terrain.sample(11, e, n)
# pull the backdrop onto the real terrain around the play area so the seam is hidden
fx = (e - E0); fz = (N0 - n); inside = (fx > 0) & (fx < SIZE) & (fz > 0) & (fz < SIZE)
far = ndi.gaussian_filter(far, 1.0)
far[inside] = hsample(fx[inside], fz[inside]) - 6.0
flo, fhi = bake_terrain.write('far', far)

# ---------- buildings ----------
SKIP = ('Unterirdisches', 'unsichtbar')
pos, nrm, uvk, obbs = [], [], [], []
bmask = Image.new('L', (N, N), 0); bdraw = ImageDraw.Draw(bmask)
bid = 0
for path in sorted(glob.glob(f'{CACHE}/b3d/*.dxf')):
    for ent in ezdxf.readfile(path).modelspace():
        if ent.dxftype() != 'POLYLINE' or not ent.is_poly_face_mesh or any(s in ent.dxf.layer for s in SKIP): continue
        vs = [v for v in ent.vertices if not v.is_face_record]; fr = [v for v in ent.vertices if v.is_face_record]
        P = np.array([[v.dxf.location.x - E0, v.dxf.location.z, N0 - v.dxf.location.y] for v in vs])
        cx, cz = P[:, 0].mean(), P[:, 2].mean()
        if not (20 < cx < SIZE - 20 and 20 < cz < SIZE - 20): continue
        tris = []
        for f in fr:
            idx = [abs(i) - 1 for i in (f.dxf.vtx0, f.dxf.vtx1, f.dxf.vtx2, f.get_dxf_attrib('vtx3', 0)) if i]
            if len(idx) >= 3: tris.append(idx[:3])
            if len(idx) == 4: tris.append([idx[0], idx[2], idx[3]])
        if not tris: continue
        T = P[np.array(tris)]                       # (t,3,3)
        nn = np.cross(T[:, 1] - T[:, 0], T[:, 2] - T[:, 0]); ln = np.linalg.norm(nn, axis=1)
        ok = ln > 1e-6; T, nn = T[ok], nn[ok] / ln[ok, None]
        # orient outward: mirrored axes flip winding; make normals point away from the centroid axis
        cen = np.array([cx, P[:, 1].mean(), cz]); out = np.einsum('ij,ij->i', nn, T.mean(1) - cen) < 0
        roofish = np.abs(nn[:, 1]) > 0.2
        flip = np.where(roofish, nn[:, 1] < 0, out)
        base = float(P[:, 1].min()); top = float(P[:, 1].max())
        ground = float(hsample(cx, cz))
        # drop floor faces (flat faces at the very bottom)
        floor = roofish & (T[:, :, 1].max(1) < base + 0.3)
        T, nn, flip, roofish = T[~floor], nn[~floor], flip[~floor], roofish[~floor]
        T[flip] = T[flip][:, ::-1]; nn[flip] *= -1
        church = 1.0 if 'Sakral' in ent.dxf.layer else 0.0
        opn = 1.0 if ('Offenes' in ent.dxf.layer or 'Flugdach' in ent.dxf.layer) else 0.0
        seed = (bid * 0.61803398875) % 1.0
        for t, nv, rf in zip(T, nn, roofish):
            if rf: u = t[:, 0]; v = t[:, 2]
            else:
                tx, tz = -nv[2], nv[0]; u = t[:, 0] * tx + t[:, 2] * tz; v = t[:, 1] - ground
            for k in range(3):
                pos.append(t[k]); nrm.append(nv); uvk.append((u[k], v[k], seed + (2.0 if rf else 0.0) + (4.0 if church else 0.0) + (8.0 if opn else 0.0), top - ground))
        # oriented footprint box (PCA of footprint points) for collisions and masks
        xy = P[:, [0, 2]] - [cx, cz]; w, vec = np.linalg.eigh(np.cov(xy.T) + np.eye(2) * 1e-6); ax = vec[:, 1]; ay = np.array([-ax[1], ax[0]])
        a = xy @ ax; b = xy @ ay; ca, cb = (a.max() + a.min()) / 2, (b.max() + b.min()) / 2; ha, hb = (a.max() - a.min()) / 2, (b.max() - b.min()) / 2
        ox, oz = cx + ax[0] * ca + ay[0] * cb, cz + ax[1] * ca + ay[1] * cb
        wall_top = float(np.percentile(P[:, 1], 60))
        obbs.append([ox, oz, ax[0], ax[1], ha, hb, base, wall_top if top - base > 2 else top, opn])
        cor = [(ox + ax[0] * sa * (ha + 2) + ay[0] * sb * (hb + 2), oz + ax[1] * sa * (ha + 2) + ay[1] * sb * (hb + 2)) for sa, sb in ((1, 1), (1, -1), (-1, -1), (-1, 1))]
        bdraw.polygon([(x / CELL, z / CELL) for x, z in cor], fill=255)
        bid += 1
pos = np.array(pos, np.float32); nrm = np.array(nrm); uvk = np.array(uvk, np.float32)
print('buildings', bid, 'tris', len(pos) // 3)
gz('buildings.bin.gz', np.concatenate([np.array([len(pos)], '<u4').view(np.uint8), pos.astype('<f4').view(np.uint8).ravel(), (np.clip(nrm, -1, 1) * 127).astype(np.int8).view(np.uint8).ravel(), uvk.astype('<f4').view(np.uint8).ravel()]))
bm = np.asarray(bmask) > 0

# ---------- trees from the canopy height model ----------
chm = np.clip(dsm - dtm, 0, 60); gy, gx = np.gradient(dtm, CELL); slope = np.degrees(np.arctan(np.hypot(gx, gy)))
r, g, b = [rgb[..., i].astype(np.float32) for i in range(3)]
green = (g > r * 1.02) & (g > b * 1.05)
veg = (chm > 3.0) & (slope < 55) & ~bm & (dtm < 2200) & (r < 175)
sm = ndi.gaussian_filter(chm, 0.7)
dense = ndi.uniform_filter(veg.astype(np.float32), 7) > 0.8
peaks = veg & ((chm == ndi.maximum_filter(chm, size=3)) | (dense & (np.random.default_rng(3).random(chm.shape) < 0.10)))
rr, cc = np.nonzero(peaks); rng = np.random.default_rng(7)
tx = (cc + 0.5 + rng.uniform(-0.4, 0.4, len(cc))) * CELL; tz = (rr + 0.5 + rng.uniform(-0.4, 0.4, len(rr))) * CELL
th = np.clip(ndi.maximum_filter(chm, size=3)[rr, cc], 4, 48)
bright = (g[rr, cc] - 60) / 60.0; alt = dtm[rr, cc]
decid = (alt < 1350) & (bright + rng.uniform(-0.25, 0.25, len(rr)) > 0.55)
CH = 32; cs = SIZE / CH; chunk = (np.minimum(tz // cs, CH - 1) * CH + np.minimum(tx // cs, CH - 1)).astype(np.int64)
order = np.argsort(chunk, kind='stable'); counts = np.bincount(chunk, minlength=CH * CH).astype('<u4')
rec = np.zeros(len(order), dtype=[('x', '<u2'), ('z', '<u2'), ('h', 'u1'), ('t', 'u1')])
rec['x'] = np.round(tx[order] / SIZE * 65535); rec['z'] = np.round(tz[order] / SIZE * 65535); rec['h'] = np.round(th[order] * 4); rec['t'] = decid[order]
print('trees', len(order), 'deciduous', int(decid.sum()))
gz('trees.bin.gz', np.concatenate([counts.view(np.uint8), rec.view(np.uint8)]))

# ---------- masks (2 m): R canopy cover, G roads/rail/paths, B water, A built-up ----------
def draw_lines(items, widths, default=0):
    im = Image.new('L', (N * 2, N * 2), 0); d = ImageDraw.Draw(im)   # 1 m supersampled
    for it in items:
        w = widths.get(it['c'], default)
        if w <= 0: continue
        p = [(x, z) for x, z in it['p']]
        if it.get('poly'): d.polygon(p, fill=255)
        elif len(p) > 1: d.line(p, fill=255, width=max(1, int(round(w))), joint='curve')
    return np.asarray(im.resize((N, N), Image.BOX))
roadw = dict(secondary=7, tertiary=6, residential=5, unclassified=4.5, living_street=4.5, pedestrian=4, service=3.5, track=3, unknown=3, footway=1.6, path=1.3, steps=1.6)
roads = draw_lines(lines['roads'], roadw); rail = draw_lines(lines['rail'], {}, 3.2)
water = draw_lines(lines['water'], dict(river=9, stream=2.4, ditch=1.5, pond=1, lake=1, water=1, reservoir=1))
Image.fromarray(np.dstack([np.maximum(roads, (rail * 0.6).astype(np.uint8)), water, (rail > 0).astype(np.uint8) * 255])).save(f'{RAW}/lines.png', optimize=True)
canopy = ndi.gaussian_filter((veg & (chm > 3)).astype(np.float32), 3.0); built = np.clip(ndi.gaussian_filter(bm.astype(np.float32), 6.0) * 2.5, 0, 1)
cov = np.dstack([canopy, built, np.clip(chm / 40.0, 0, 1)])
Image.fromarray((np.clip(cov, 0, 1) * 255).astype(np.uint8)).resize((1024, 1024), Image.BOX).save(f'{RAW}/cover.png', optimize=True)
for nme in ('lines.png', 'cover.png'): print(nme, round(os.path.getsize(f'{RAW}/{nme}') / 1e6, 2), 'MB')

# ---------- albedo: orthophoto with baked shadows lifted ----------
f = rgb.astype(np.float32) / 255.0; lum = f @ np.array([0.3, 0.55, 0.15], np.float32)
blur = ndi.gaussian_filter(lum, 24); gain = np.clip((0.30 / np.maximum(blur, 0.04)) ** 0.75, 0.6, 3.2)
alb = np.clip(f * gain[..., None], 0, 1) ** 0.9
Image.fromarray((alb * 255).astype(np.uint8)).save(f'{OUT}/albedo.jpg', quality=80, optimize=True)
print('albedo.jpg', round(os.path.getsize(f'{OUT}/albedo.jpg') / 1e6, 2), 'MB')
Image.fromarray((alb * 255).astype(np.uint8)).resize((1024, 1024)).save(f'{CACHE}/albedo_preview.jpg')

# ---------- vector features the game draws as geometry ----------
def simp(p, step=1):
    return [[round(x, 1), round(z, 1)] for x, z in p if -50 < x < SIZE + 50 and -50 < z < SIZE + 50]
feat = dict(
    obbs=[[round(float(v), 2) for v in o] for o in obbs],
    water=[dict(c=w['c'], n=w['n'], poly=w['poly'], p=simp(w['p'])) for w in lines['water'] if w['c'] in ('river', 'stream', 'pond', 'lake', 'reservoir', 'water')],
    rail=[simp(r['p']) for r in lines['rail']],
    aerial=[dict(c=a['c'], n=a['n'], p=simp(a['p'])) for a in lines['aerial'] if a['c'] in ('cable_car', 'gondola', 'chair_lift')],
)
feat['water'] = [w for w in feat['water'] if len(w['p']) > 1]; feat['aerial'] = [a for a in feat['aerial'] if len(a['p']) > 1]
json.dump(feat, open(f'{OUT}/features.json', 'w'), separators=(',', ':'))
print('features.json', round(os.path.getsize(f'{OUT}/features.json') / 1e6, 2), 'MB')
meta = dict(step=0.1, n=N, cell=CELL, size=SIZE, min=lo, max=hi, farN=FAR_N, farCell=FAR_CELL, farMin=flo, farMax=fhi, e0=E0, n0=N0, treeChunks=CH, buildings=bid, trees=int(len(order)),
            source='swisstopo swissALTI3D / swissSURFACE3D / SWISSIMAGE / swissBUILDINGS3D 2.0; OpenStreetMap via Overture Maps; Mapzen terrain tiles (backdrop)')
json.dump(meta, open(f'{RAW}/meta.json', 'w'))
