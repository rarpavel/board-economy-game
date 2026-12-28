"""Writes the card scenes and portraits of one skin into a new pack version as WebP and points its manifest at them.

    python3 export_pictures.py <cards png dir> <portraits png dir> <ua|island> <pack dir of the new version> [pieces png dir]

800 px covers the card art (about 330 px wide) and 384 px the 84 px role ring at 3x device pixels, with room for
tablets. With the renders of pieces.py the island also gets its volcano and shell. The pack directory starts as a copy of the previous version: published versions never change.
"""
import json
import os
import sys

from PIL import Image

CARDS, ROLES, SKIN, PACK = sys.argv[1:5]
SOURCES = {'cards': (CARDS, (800, 450), 82), 'roles': (ROLES, (384, 480), 86)}
NOTE = ('cards/*.webp, roles/*.webp: modelled and rendered in Blender (Cycles) by tools/skin-art/cards.py and portraits.py, '
        'style «Blender: глина» chosen by the owner on 18.12.2026; no image generator, no third-party models or textures')

path = os.path.join(PACK, 'manifest.json')
with open(path, encoding='utf8') as f:
    manifest = json.load(f)

for kind, field in (('cards', 'art'), ('roles', 'portrait')):
    src, size, quality = SOURCES[kind]
    for key, entry in manifest[kind].items():
        old = os.path.join(PACK, 'assets', entry[field])
        entry[field] = f'{kind}/{os.path.splitext(os.path.basename(entry[field]))[0]}.webp'
        name = os.path.splitext(os.path.basename(entry[field]))[0]
        with Image.open(os.path.join(src, f'{SKIN}-{name}.png')) as im:
            im.convert('RGB').resize(size, Image.LANCZOS).save(
                os.path.join(PACK, 'assets', entry[field]), 'WEBP', quality=quality, method=6)
        if old.endswith('.svg') and os.path.exists(old):
            os.remove(old)

if len(sys.argv) > 5 and 'environment' in manifest:
    for field, name, size in (('centre', 'volcano', (520, 400)), ('ornament', 'ornament', (240, 120))):
        old = os.path.join(PACK, 'assets', manifest['environment'][field])
        manifest['environment'][field] = f'environment/{name}.webp'
        manifest['firstFrame'] = [f'environment/{name}.webp' if f == f'environment/{name}.svg' else f for f in manifest['firstFrame']]
        im = Image.open(os.path.join(sys.argv[5], name + '.png')).convert('RGBA').resize(size, Image.LANCZOS)
        im.putalpha(im.getchannel('A').point(lambda a: 0 if a < 6 else a))  # the denoiser's haze
        im.save(os.path.join(PACK, 'assets', manifest['environment'][field]), 'WEBP', quality=90, method=6)
        if old.endswith('.svg') and os.path.exists(old):
            os.remove(old)
    NOTE = NOTE.replace('roles/*.webp:', 'roles/*.webp, environment/*.webp:').replace('cards.py and portraits.py', 'cards.py, portraits.py and pieces.py')

manifest['version'] = os.path.basename(os.path.normpath(PACK))
manifest['legal']['sources'] = [s for s in manifest['legal']['sources'] if not s.startswith(('cards/', 'environment/'))] + [NOTE]
with open(path, 'w', encoding='utf8') as f:
    json.dump(manifest, f, ensure_ascii=False, indent=2)
    f.write('\n')
