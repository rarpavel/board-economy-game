"""Packs the renders of pieces.py for the client: one sheet with its frames, the fair, and the island's own pieces.

    python3 export_pieces.py <png dir> ../../packages/client/src/board/pieces
"""
import json
import os
import sys

from PIL import Image

SRC, OUT = sys.argv[1:3]
WIDTH = 1024
GAP = 2
SIZES = {'pawns': (160, 240), 'dice': (192, 192), 'corners': (276, 288)}
# The denoiser leaves a haze of alpha 1-5 over the empty part of a frame: cut it to clean transparency.
HAZE = 6


def piece(name, size):
    im = Image.open(os.path.join(SRC, name + '.png')).convert('RGBA').resize(size, Image.LANCZOS)
    im.putalpha(im.getchannel('A').point(lambda a: 0 if a < HAZE else a))
    return im


frames, placed = {}, []
x = y = row = 0
for kind, size in SIZES.items():
    for f in sorted(os.listdir(SRC)):
        if not f.startswith(kind + '-') or not f.endswith('.png'):
            continue
        name = f[:-4]
        if x + size[0] > WIDTH:
            x, y, row = 0, y + row + GAP, 0
        frames[name] = [x, y, *size]
        placed.append((piece(name, size), (x, y)))
        x, row = x + size[0] + GAP, max(row, size[1])
sheet = Image.new('RGBA', (WIDTH, y + row))
for im, at in placed:
    sheet.paste(im, at)

os.makedirs(OUT, exist_ok=True)
sheet.save(os.path.join(OUT, 'sheet.webp'), 'WEBP', quality=76, method=6)
piece('plaza', (960, 620)).save(os.path.join(OUT, 'fair.webp'), 'WEBP', quality=76, method=6)
with open(os.path.join(OUT, 'sheet.json'), 'w', encoding='utf8') as f:
    json.dump({'width': WIDTH, 'height': y + row, 'frames': frames}, f, indent=2)
    f.write('\n')
