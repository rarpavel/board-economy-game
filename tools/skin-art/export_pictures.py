"""Writes the card scenes and portraits of one skin into a new pack version as WebP and points its manifest at them.

    python3 export_pictures.py <cards png dir> <portraits png dir> <skin> <pack dir of the new version> [pieces png dir]

800 px covers the card art (about 330 px wide) and 384 px the 84 px role ring at 3x device pixels, with room for
tablets. With the renders of pieces.py the island also gets its volcano and shell, and a later skin
(<skin>_art.py) its centre, ornament and the signs of its corner, event and tax cells, which the board takes from the
pack. The pack directory starts as a copy of the previous version: published versions never change.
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

# Asset ids are lower-case (manifest.ts) and keep clear of the words in forbidden-words.test.ts.
ASSET = {'jail': 'delay', 'goToJail': 'sent'}
OWN = {'start': (0,), 'event': (2, 7, 18, 23), 'tax': (6, 22), 'jail': (8,), 'fair': (16,), 'goToJail': (24,)}


def cut_out(src, asset, size):
    im = Image.open(os.path.join(sys.argv[5], src + '.png')).convert('RGBA').resize(size, Image.LANCZOS)
    im.putalpha(im.getchannel('A').point(lambda a: 0 if a < 6 else a))  # the denoiser's haze
    os.makedirs(os.path.dirname(os.path.join(PACK, 'assets', asset)), exist_ok=True)
    im.save(os.path.join(PACK, 'assets', asset), 'WEBP', quality=90, method=6)


if len(sys.argv) > 5 and os.path.exists(os.path.join(sys.argv[5], f'{SKIN}-centre.png')):
    for field, size in (('centre', (520, 400)), ('ornament', (240, 120))):
        manifest.setdefault('environment', {})[field] = f'environment/{field}.webp'
        cut_out(f'{SKIN}-{field}', manifest['environment'][field], size)
    for name, cells in OWN.items():
        asset = f'pieces/{ASSET.get(name, name)}.webp'
        part, size = ('cell', (184, 192)) if name in ('event', 'tax') else ('corner', (276, 288))  # the client sheet's sizes
        cut_out(f'{SKIN}-{part}-{name}', asset, size)
        for n in cells:
            manifest['cells'][str(n)].update(asset=asset, silhouette=asset)
    manifest['firstFrame'] = sorted({f for f in manifest['firstFrame'] if not f.startswith(('placeholder/', 'environment/', 'pieces/'))}
                                    | {f'environment/{f}.webp' for f in ('centre', 'ornament')} | {f'pieces/{ASSET.get(n, n)}.webp' for n in OWN})
    named = json.dumps({k: v for k, v in manifest.items() if k != 'legal'})
    for folder in ('placeholder', 'environment'):  # what the copied pack had and nothing names any more
        there = os.path.join(PACK, 'assets', folder)
        for f in os.listdir(there) if os.path.isdir(there) else ():
            if f'"{folder}/{f}"' not in named:
                os.remove(os.path.join(there, f))
    manifest['legal']['sources'] = [s for s in manifest['legal']['sources'] if not s.startswith('placeholder/')]
    NOTE = NOTE.replace('roles/*.webp:', 'roles/*.webp, environment/*.webp, pieces/*.webp:').replace('cards.py and portraits.py', f'cards.py, portraits.py and pieces.py from {SKIN}_pictures.py')
elif len(sys.argv) > 5 and 'environment' in manifest:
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
