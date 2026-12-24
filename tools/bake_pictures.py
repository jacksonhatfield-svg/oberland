"""Pack the baked pictures for the browser. The orthophoto as AVIF, with the JPEG kept for browsers without it; the masks without loss, but for the canopy's height, which only tints the far forest."""
import os, sys
import numpy as np
from PIL import Image
ROOT = os.path.join(os.path.dirname(__file__), '..'); FROM = f'{ROOT}/.cache/world'; OUT = f'{ROOT}/public/data'
def size(name): print(name, os.path.getsize(f'{OUT}/{name}'))
def exact(name, a):
    Image.fromarray(a).save(f'{OUT}/{name}', 'WEBP', lossless=True, quality=100, method=6); assert (np.asarray(Image.open(f'{OUT}/{name}').convert('RGB')) == a).all(); size(name)
lines = np.asarray(Image.open(f'{FROM}/lines.png').convert('RGB')); exact('lines.webp', lines)
cover = np.asarray(Image.open(f'{FROM}/cover.png').convert('RGB')).copy(); tall = cover[..., 2]
cover[..., 2] = np.where(tall, (tall & 0xF0) + 8, 0); exact('cover.webp', cover) # 2.5 m steps
Image.open(f'{OUT}/albedo.jpg').convert('RGB').save(f'{OUT}/albedo.avif', 'AVIF', quality=int(sys.argv[1]) if len(sys.argv) > 1 else 57, speed=3, subsampling='4:2:0'); size('albedo.avif')
