"""Downscales the renders to the pack's sprite size and writes WebP: 384 px keeps a 52 px on-screen building sharp at
3x device pixels and under the board magnifier, and 32 sprites fit two 2048 px atlas sheets.

    python3 export_webp.py <png_dir> <pack assets/buildings dir>
"""
import os
import sys

from PIL import Image

SRC, DST = sys.argv[1:3]
SPRITE = 384
# The shadow catcher leaves a denoiser haze of alpha 1-5 over the empty part of the frame: cut it to clean transparency.
HAZE = 6

os.makedirs(DST, exist_ok=True)
for name in sorted(os.listdir(SRC)):
    if not name.endswith('.png'):
        continue
    im = Image.open(os.path.join(SRC, name)).convert('RGBA').resize((SPRITE, SPRITE), Image.LANCZOS)
    im.putalpha(im.getchannel('A').point(lambda a: 0 if a < HAZE else a))
    im.save(os.path.join(DST, name[:-4] + '.webp'), 'WEBP', quality=92, method=6, exact=False)
