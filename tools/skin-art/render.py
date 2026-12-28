"""Building art of the Ukrainian skin, style «Blender: глина» (chosen 18.12.2026): renders massing.py with Cycles.
Fixed true-isometric orthographic camera, framed exactly like the 260 px vector assets of ua/0.1.0 (tile centre at
50% / 77.8%), transparent background. One PNG per upgrade stage; `notile` renders the building alone with its
shadow kept inside the cell.

    pip install bpy pillow
    python3 render.py <out_dir> <A..F | rail | port | power | tel> [clay|toon] [size=800] [samples=128] [notile]
    python3 render.py <out_dir> island:<A..F | wind | cable | lighthouse | pigeon> ...
    python3 render.py <out_dir> <skin>:<A..F | infra kind> ...   any later skin, from its own module <skin>_art.py
    python3 export_webp.py <png_dir> ../../packages/skins/packs/<skin>/<version>/assets/buildings
"""
import importlib
import math
import os
import sys

import bpy
from mathutils import Vector

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import clay  # noqa: E402
import island_massing  # noqa: E402
import massing  # noqa: E402
from massing import shade  # noqa: E402

OUT, GROUP = sys.argv[1:3]
SKIN = 'ua'
if ':' in GROUP:  # `island:A`, `island:wind`
    SKIN, GROUP = GROUP.split(':')
ART = None if SKIN in ('ua', 'island') else importlib.import_module(f'{SKIN}_art')  # GROUPS, INFRAS, GROUP_COLOURS, INFRA
GB, GCOL = (ART.GROUPS, ART.GROUP_COLOURS) if ART else (island_massing.GB, island_massing.GCOL) if SKIN == 'island' else (massing.GB, massing.GCOL)
KINDS = tuple(ART.INFRAS) if ART else island_massing.INFRA_KINDS if SKIN == 'island' else ('rail', 'port', 'power', 'tel')
if GROUP not in GB and GROUP not in KINDS:
    sys.exit(f'unknown kind: {SKIN}:{GROUP}')
STYLE = sys.argv[3] if len(sys.argv) > 3 else 'clay'
SIZE = int(sys.argv[4]) if len(sys.argv) > 4 else 800
SAMPLES = int(sys.argv[5]) if len(sys.argv) > 5 else 128
NOTILE = len(sys.argv) > 6 and sys.argv[6] == 'notile'

LINE = '#5a4334'
MATS = {}


def lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgba(hexc):
    h = hexc.lstrip('#')
    return tuple(lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


def mat(hexc, kind='clay'):
    key = (hexc, kind)
    if key in MATS:
        return MATS[key]
    m = bpy.data.materials.new(f'{kind}-{hexc}')
    m.use_nodes = True
    nt = m.node_tree
    bsdf = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    bsdf.inputs['Base Color'].default_value = rgba(hexc)
    bsdf.inputs['Roughness'].default_value = 0.25 if kind == 'glass' else 0.85
    if kind == 'glow':
        bsdf.inputs['Emission Color'].default_value = rgba(hexc)
        bsdf.inputs['Emission Strength'].default_value = 1.5
    if STYLE == 'clay' and kind == 'clay':
        noise = nt.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 1.6
        noise.inputs['Detail'].default_value = 3.0
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = 0.12
        nt.links.new(noise.outputs[0], bump.inputs['Height'])
        nt.links.new(bump.outputs[0], bsdf.inputs['Normal'])
    MATS[key] = m
    return m


def finish(ob, hexc, bevel, kind='clay', solid=0.0, smooth=False):
    ob.data.materials.append(mat(hexc, kind))
    bpy.context.view_layer.objects.active = ob
    ob.select_set(True)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.mesh.normals_make_consistent(inside=False)
    bpy.ops.object.mode_set(mode='OBJECT')
    ob.select_set(False)
    if solid:
        s = ob.modifiers.new('solid', 'SOLIDIFY')
        s.thickness = solid
        s.offset = 0
    if bevel:
        b = ob.modifiers.new('bevel', 'BEVEL')
        b.width = bevel
        b.segments = 3 if STYLE == 'clay' else 1
        b.limit_method = 'ANGLE'
    for p in ob.data.polygons:
        p.use_smooth = STYLE == 'clay' and (smooth or (bevel or 0) >= 0.15)
    return ob


def mesh(name, verts, faces, hexc, bevel=None, kind='clay', solid=0.0):
    """verts in source coords (x, y, z); Blender = (y, x, z) so the iso view matches the SVG."""
    me = bpy.data.meshes.new(name)
    me.from_pydata([(y, x, z) for x, y, z in verts], [], faces)
    me.update()
    ob = bpy.data.objects.new(name, me)
    bpy.context.collection.objects.link(ob)
    return finish(ob, hexc, BEVEL if bevel is None else bevel, kind, solid)



def lerp(a, b, t):
    return tuple(a[i] + (b[i] - a[i]) * t for i in range(3))


def courses(e0, e1, r0, r1, roof, n, out):
    """Tile courses on a roof plane from the eave e0-e1 up to the ridge r0-r1; `out` = outward normal (source coords).
    Each course is a thin slab whose lower edge stands proud of the one below."""
    for i in range(n):
        t0, t1 = i / n, (i + 1) / n + 0.04
        lift = tuple(c * 0.26 for c in out)
        a, b = lerp(e0, r0, t0), lerp(e1, r1, t0)
        c, d = lerp(e1, r1, min(t1, 1)), lerp(e0, r0, min(t1, 1))
        a, b = tuple(a[k] + lift[k] for k in range(3)), tuple(b[k] + lift[k] for k in range(3))
        mesh('course', [a, b, c, d], [(0, 1, 2, 3)], roof if i % 2 == 0 else shade(roof, 0.93), 0.08, solid=0.34)


def norm(v):
    l = math.sqrt(sum(c * c for c in v)) or 1.0
    return tuple(c / l for c in v)

BEVEL = 0.32 if STYLE == 'clay' else 0.08
CUBE = [(0, 1, 2, 3), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)]


def cube(x, y, z, w, d, h, hexc, bevel=None, kind='clay'):
    v = [(x, y, z), (x + w, y, z), (x + w, y + d, z), (x, y + d, z),
         (x, y, z + h), (x + w, y, z + h), (x + w, y + d, z + h), (x, y + d, z + h)]
    b = BEVEL if bevel is None else bevel
    return mesh('box', v, CUBE, hexc, min(b, min(w, d, h) * 0.3), kind)


class Scene3D:
    """Same drawing interface as buildings.Iso, but builds Blender meshes."""
    FRAME, GLASS_T, BAR = '#fff8ea', 0.18, 0.4

    def window(self, face, a, z, la, lz, pos, glass):
        """face 'y': on plane y=pos, a = x start; face 'x': on plane x=pos, a = y start."""
        def bx(a0, z0, l0, h0, t, col, kind='clay'):
            if face == 'y':
                cube(a0, pos - 0.05, z0, l0, t, h0, col, 0.0, kind)
            else:
                cube(pos - 0.05, a0, z0, t, l0, h0, col, 0.0, kind)
        bx(a, z, la, lz, self.GLASS_T, glass, 'glass')
        fw = max(0.28, la * 0.12)
        bx(a - fw * .3, z - fw * .3, fw, lz + fw * .6, self.BAR, self.FRAME, 'trim')
        bx(a + la - fw * .7, z - fw * .3, fw, lz + fw * .6, self.BAR, self.FRAME, 'trim')
        bx(a - fw * .38, z + lz - fw * .66, la + fw * .76, fw, self.BAR + 0.04, self.FRAME, 'trim')
        bx(a - fw * .6, z - fw * .5, la + fw * 1.2, fw, self.BAR + 0.25, self.FRAME, 'trim')  # sill
        if la > 1.6:
            bx(a + la / 2 - fw * .3, z, fw * .6, lz, self.BAR - 0.08, self.FRAME, 'trim')

    def box(self, x, y, z, w, d, h, wall, top=None, win=None, winrows=1, wincols=2, door=False):
        # same footprint inside an earlier volume (bands, plinth stripes): push out a little, coplanar faces render black
        g = 0.14 if any(z < b[4] + b[5] and b[4] < z + h and x < b[0] + b[2] and b[0] < x + w and y < b[1] + b[3] and b[1] < y + d
                         and (x == b[0] or y == b[1] or x + w == b[0] + b[2] or y + d == b[1] + b[3]) for b in self.boxes) else 0.0
        self.boxes.append((x, y, w, d, z, h))
        cube(x - g, y - g, z, w + 2 * g, d + 2 * g, h, wall)
        if h > 4 and z == 0:
            cube(x - .25, y - .25, 0, w + .5, d + .5, .9, shade(wall, .8), 0.12)
        if top:
            cube(x + .5, y + .5, z + h - .05, w - 1, d - 1, .12, top, 0.0)
            e = 0.07  # cornice: slightly proud of the wall, pieces do not overlap each other
            for (px, py, pw, pd) in ((x - e, y - e, w + 2 * e, .5 + e), (x - e, y + d - .5, w + 2 * e, .5 + e),
                                     (x - e, y + .5, .5 + e, d - 1), (x + w - .5, y + .5, .5 + e, d - 1)):
                cube(px, py, z + h - .1, pw, pd, .8, shade(wall, 1.08), 0.1)
        if win:
            for r in range(winrows):
                zz = z + h * (r + 0.32) / winrows
                wh = min(h / winrows * 0.42, 4.2)
                for c in range(wincols):
                    xx = x + w * (c + 0.28) / wincols
                    ww = w / wincols * 0.44
                    if not (door and r == 0 and abs((xx + ww / 2) - (x + w * 0.5)) < ww * 0.7):
                        self.window('y', xx, zz, ww, wh, y + d, win)
                    yy = y + d * (c + 0.28) / wincols
                    dd = d / wincols * 0.44
                    self.window('x', yy, zz, dd, wh, x + w, win)
        if door:
            xx = x + w * 0.42
            dw = w * 0.16
            dh = min(h * 0.62, 6)
            cube(xx, y + d - .05, z, dw, .42, dh, '#8a5a34', 0.06)
            cube(xx - .4, y + d - .05, z + dh, dw + .8, .6, .7, self.FRAME, 0.08)
            cube(xx - .5, y + d, z, dw + 1, 1.1, .45, shade(wall, .75), 0.08)  # step

    def gable(self, x, y, z, w, d, r, roof, along='x', end=None):
        o, t = 0.9, 0.7
        end = end or '#fff3dd'
        if along == 'x':
            ym = y + d / 2
            mesh('gwall', [(x, y, z), (x, y + d, z), (x, ym, z + r), (x + w, y, z), (x + w, y + d, z), (x + w, ym, z + r)],
                 [(0, 1, 2), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], end, 0.05)
            k = o / (d / 2) * r
            for ye, sy in ((y - o, -1), (y + d + o, 1)):
                e0, e1, r0, r1 = (x - o, ye, z - k), (x + w + o, ye, z - k), (x - o, ym, z + r), (x + w + o, ym, z + r)
                mesh('roof', [e0, e1, r1, r0], [(0, 1, 2, 3)], shade(roof, .8), 0.12, solid=t)
                courses(e0, e1, r0, r1, roof, max(3, round(math.hypot(d / 2 + o, r + k) / 1.7)), norm((0, sy * (r + k), d / 2 + o)))
            cube(x - o - .1, ym - .45, z + r - .1, w + 2 * o + .2, .9, .75, shade(roof, .75), 0.2)
        else:
            xm = x + w / 2
            mesh('gwall', [(x, y, z), (x + w, y, z), (xm, y, z + r), (x, y + d, z), (x + w, y + d, z), (xm, y + d, z + r)],
                 [(0, 1, 2), (3, 4, 5), (0, 1, 4, 3), (1, 2, 5, 4), (2, 0, 3, 5)], end, 0.05)
            k = o / (w / 2) * r
            for xe, sx in ((x - o, -1), (x + w + o, 1)):
                e0, e1, r0, r1 = (xe, y - o, z - k), (xe, y + d + o, z - k), (xm, y - o, z + r), (xm, y + d + o, z + r)
                mesh('roof', [e0, e1, r1, r0], [(0, 1, 2, 3)], shade(roof, .8), 0.12, solid=t)
                courses(e0, e1, r0, r1, roof, max(3, round(math.hypot(w / 2 + o, r + k) / 1.7)), norm((sx * (r + k), 0, w / 2 + o)))
            cube(xm - .45, y - o - .1, z + r - .1, .9, d + 2 * o + .2, .75, shade(roof, .75), 0.2)
            # round attic window on the front gable
            bpy.ops.mesh.primitive_cylinder_add(vertices=24, radius=min(1.0, w * .14), depth=.5,
                                                location=(y + d, xm, z + r * .38), rotation=(0, math.pi / 2, 0))
            finish(bpy.context.object, '#9fc3d9', 0.0, 'glass', smooth=True)
            bpy.ops.mesh.primitive_torus_add(major_radius=min(1.0, w * .14), minor_radius=.2,
                                             location=(y + d + .15, xm, z + r * .38), rotation=(0, math.pi / 2, 0))
            finish(bpy.context.object, self.FRAME, 0.0, smooth=True)

    def hip(self, x, y, z, w, d, r, roof):
        o = 0.8
        x0, y0, x1, y1 = x - o, y - o, x + w + o, y + d + o
        cx, cy = x + w / 2, y + d / 2
        rl = max(w, d) * 0.5 - min(w, d) * 0.5  # ridge length when footprint is not square
        if w >= d:
            a, b = (cx - rl / 2, cy, z + r), (cx + rl / 2, cy, z + r)
        else:
            a, b = (cx, cy - rl / 2, z + r), (cx, cy + rl / 2, z + r)
        zb = z - 0.35
        v = [(x0, y0, zb), (x1, y0, zb), (x1, y1, zb), (x0, y1, zb), a, b]
        f = [(0, 1, 2, 3), (0, 1, 5, 4), (2, 3, 4, 5), (1, 2, 5), (3, 0, 4)] if w >= d else \
            [(0, 1, 2, 3), (1, 2, 5, 4), (3, 0, 4, 5), (0, 1, 4), (2, 3, 5)]
        mesh('hip', v, f, shade(roof, .8), 0.3 if STYLE == 'clay' else 0.1)
        c0, c1, c2, c3 = v[0], v[1], v[2], v[3]
        faces = [(c0, c1, a, b, (0, -1)), (c3, c2, a, b, (0, 1)), (c1, c2, b, b, (1, 0)), (c0, c3, a, a, (-1, 0))] if w >= d else \
                [(c0, c1, a, a, (0, -1)), (c3, c2, b, b, (0, 1)), (c1, c2, a, b, (1, 0)), (c0, c3, a, b, (-1, 0))]
        for e0, e1, r0, r1, (nx, ny) in faces:
            run = (d / 2 + o) if ny else (w / 2 + o)
            if (nx and w < d) or (ny and w >= d):
                run = min(w, d) / 2 + o
            n = max(3, round(math.hypot(run, r) / 1.9))
            if r >= 2.5:
                courses(e0, e1, r0, r1, roof, n, norm((nx * r, ny * r, run)))
        cube(x - .2, y - .2, z - .5, w + .4, d + .4, .5, shade(roof, .7), 0.1)  # fascia

    def spire(self, x, y, z, h, col):
        bpy.ops.mesh.primitive_cone_add(vertices=8, radius1=3.6, radius2=0.12, depth=h, location=(y, x, z + h / 2))
        finish(bpy.context.object, col, 0.15)
        cube(x - 3.9, y - 3.9, z - .1, 7.8, 7.8, .8, shade(col, .75), 0.2)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.6, location=(y, x, z + h + .3))
        finish(bpy.context.object, '#e0a23a', 0.0, smooth=True)

    def __init__(self):
        self.boxes, self.trees = [], []

    def tree(self, x, y, s=1.0, col='#8fa866'):
        self.trees.append((x, y, s, col))

    def flush(self):
        """plant trees last; drop the ones a later level builds over."""
        for (x, y, s, col) in self.trees:
            if not any(bx - 2 < x < bx + bw + 2 and by - 2 < y < by + bd + 2 for bx, by, bw, bd, _, _ in self.boxes):
                self._tree(x, y, s, col)

    def _tree(self, x, y, s, col):
        r = 4 * s
        bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=.75 * s, radius2=.5 * s, depth=r * 1.3, location=(y, x, r * .65))
        finish(bpy.context.object, '#7a5236', 0.0, smooth=True)
        for (dx, dy, dz, k) in ((0, 0, 1.75, 1.0), (.9, -.7, 1.3, .68), (-.8, .8, 1.35, .62)):
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3 if STYLE == 'clay' else 1, radius=r * k,
                                                  location=(y + dy * s, x + dx * s, r * dz))
            finish(bpy.context.object, col, 0.0, smooth=True)

    def bush(self, x, y, col='#9db86f'):
        for (dx, dy, k) in ((0, 0, 1.0), (1.3, .4, .75)):
            bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=3 if STYLE == 'clay' else 1, radius=1.7 * k,
                                                  location=(y + dy, x + dx, 1.2 * k))
            finish(bpy.context.object, col, 0.0, smooth=True)

    def lamp(self, x, y):
        bpy.ops.mesh.primitive_cylinder_add(vertices=10, radius=.22, depth=7, location=(y, x, 3.5))
        finish(bpy.context.object, '#3b3430', 0.0, smooth=True)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.85, location=(y, x, 7.3))
        finish(bpy.context.object, '#f2c94c', 0.0, 'glow', smooth=True)

    def awning(self, x, y, z, w, col):
        n = 5
        for i in range(n):
            x0, x1 = x + w * i / n, x + w * (i + 1) / n
            mesh('awn', [(x0, y, z), (x1, y, z), (x1, y + 3, z - 2.5), (x0, y + 3, z - 2.5)], [(0, 1, 2, 3)],
                 col if i % 2 == 0 else '#fffdf9', 0.05, solid=0.3)

    # --- island pieces (island_massing.py)
    def pool(self, x, y, w, d, col='#7fc4cf'):
        cube(x - .5, y - .5, 0, w + 1, d + 1, .45, '#d9cbb3', 0.15)
        cube(x, y, .12, w, d, .42, col, 0.0, 'glass')

    def steam(self, x, y, z, n=3):
        for i in range(n):
            for k, r in enumerate((.9, .7, .5)):
                bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=r,
                                                      location=(y - i * .8 + k * .3, x + i * 2.2 + k * .4, z + 1 + k * 1.5))
                finish(bpy.context.object, '#ffffff', 0.0, smooth=True)

    def dome(self, x, y, z, r, col, depth=0):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=32, ring_count=16, radius=r, location=(y, x, z))
        finish(bpy.context.object, col, 0.0, smooth=True)
        cyl(x, y, z - .2, r + .25, .5, shade(col, .8), verts=32)

    def boat(self, x, y, col):
        cube(x, y, 0, 9, 3, 1.5, col, 0.45)
        cube(x + .6, y + .5, 1.1, 7.8, 2, .5, shade(col, .65), 0.1)
        for bx in (2.5, 5.5):
            cube(x + bx, y + .4, 1.3, .7, 2.2, .35, '#c9a06a', 0.05)

    def parasol(self, x, y, col):
        cyl(x, y, 0, .14, 9, '#3b3430')
        bpy.ops.mesh.primitive_cone_add(vertices=12, radius1=4.6, radius2=0.1, depth=2.2, location=(y, x, 8.6))
        finish(bpy.context.object, col, 0.0, smooth=False)

    def tent(self, x, y, w, col):
        cx, cy, h = x + w / 2, y + w / 2, w * .9
        mesh('tent', [(x, y, 0), (x + w, y, 0), (x + w, y + w, 0), (x, y + w, 0), (cx, cy, h)],
             [(0, 1, 2, 3), (0, 1, 4), (1, 2, 4), (2, 3, 4), (3, 0, 4)], col, 0.25)
        mesh('flap', [(cx - w * .16, y + w + .05, 0), (cx + w * .16, y + w + .05, 0), (cx, y + w * .78, h * .45)],
             [(0, 1, 2)], shade(col, .6), 0.0, solid=0.1)
        cyl(cx, cy, h - .2, .1, 1.4, '#3b3430', verts=6)

    def board(self, x, y, h, col):
        bpy.ops.mesh.primitive_uv_sphere_add(segments=20, ring_count=12, radius=1, location=(y, x, h / 2 + .1))
        ob = bpy.context.object
        ob.scale = (.22, 1.0, h / 2)
        ob.rotation_euler = (0, math.radians(-8), 0)
        finish(ob, col, 0.0, smooth=True)

    def palm(self, x, y):
        for k in range(5):
            cyl(x + k * .22, y, k * 2.2, .55 - k * .05, 2.3, '#8a6a44', verts=10)
        top = (y, x + 1.0, 11.2)
        for k in range(7):
            a = k * 2 * math.pi / 7
            bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=1,
                                                 location=(top[0] + math.cos(a) * 2.6, top[1] + math.sin(a) * 2.6, top[2] - .7))
            ob = bpy.context.object
            ob.scale = (3.1, .8, .28)
            ob.rotation_euler = (0, math.radians(22), a)
            finish(ob, '#5f8f3e' if k % 2 else '#74a550', 0.0, smooth=True)
        for dy in (-.5, .5):
            bpy.ops.mesh.primitive_uv_sphere_add(radius=.55, location=(top[0] + dy, top[1], top[2] - .9))
            finish(bpy.context.object, '#7a5236', 0.0, smooth=True)

    def turbine(self, x, y, h, col):
        bpy.ops.mesh.primitive_cone_add(vertices=14, radius1=.75, radius2=.38, depth=h, location=(y, x, h / 2))
        finish(bpy.context.object, '#f3efe6', 0.0, smooth=True)
        cube(x - .7, y - .6, h - .5, 1.4, 2.4, 1.1, col, 0.3)
        hub = (y + 2.1, x, h)
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.6, location=hub)
        finish(bpy.context.object, col, 0.0, smooth=True)
        for k in range(3):
            a = math.radians(20 + 120 * k)
            bpy.ops.mesh.primitive_uv_sphere_add(segments=16, ring_count=8, radius=1,
                                                 location=(hub[0] + .1, hub[1] + math.sin(a) * 3.2, hub[2] + math.cos(a) * 3.2))
            ob = bpy.context.object
            ob.scale = (.12, .42, 3.2)
            ob.rotation_euler = (-a, 0, 0)
            finish(ob, '#fffdf9', 0.0, smooth=True)

    def stripes(self, x, y, z0, w, h, n, col):
        for i in range(0, n, 2):
            self.box(x, y, z0 + h * i / n, w, w, h / n, col)

    def wire(self, a, b):
        """thin cable between two points (source coords)."""
        va, vb = Vector((a[1], a[0], a[2])), Vector((b[1], b[0], b[2]))
        d = vb - va
        bpy.ops.mesh.primitive_cylinder_add(vertices=6, radius=.09, depth=d.length, location=(va + vb) / 2)
        ob = bpy.context.object
        ob.rotation_euler = d.to_track_quat('Z', 'Y').to_euler()
        finish(ob, '#3b3430', 0.0, smooth=True)

    def star(self, *a):
        pass

    def add(self, *a):  # 2D-only decorations of the vector generator
        pass

    def poly(self, *a, **k):
        return ''


def plot(col):
    if NOTILE:  # building only: the game draws the tile; keep just the contact shadow
        cube(-14, -14, -1, 28, 28, 1, '#efe3cc', 0.0).is_shadow_catcher = True  # shadow stays inside the cell
        return
    cube(-14, -14, -3, 28, 28, 3, '#d9bd93', 0.5 if STYLE == 'clay' else 0.15)
    cube(-13.2, -13.2, -.05, 26.4, 26.4, .22, col, 0.05)          # group-colour rim
    cube(-12, -12, -.03, 24, 24, .32, '#efe3cc', 0.08)            # paved yard


def cyl(x, y, z, r, h, col, kind='clay', axis='z', verts=16):
    """cylinder in source coords: base centre (x, y, z), length h along `axis`."""
    rot = {'z': (0, 0, 0), 'x': (math.pi / 2, 0, 0), 'y': (0, math.pi / 2, 0)}[axis]
    off = {'z': (0, 0, h / 2), 'x': (0, h / 2, 0), 'y': (h / 2, 0, 0)}[axis]
    bpy.ops.mesh.primitive_cylinder_add(vertices=verts, radius=r, depth=h, rotation=rot,
                                        location=(y + off[0], x + off[1], z + off[2]))
    return finish(bpy.context.object, col, 0.0, kind, smooth=True)


def chimney(x, y, z, h, col='#c7856a'):
    cube(x, y, z, 1.8, 1.8, h, col, 0.15)
    cube(x - .25, y - .25, z + h - .1, 2.3, 2.3, .6, shade(col, .8), 0.12)


def decor_A(sc, L):  # Поділля: димар, криниця, соняшники; на садибі димарі
    sc.bush(-12, 10), sc.bush(10, 11, '#c9b24c')
    chimney(2.2, 4.6, 9.5, 4.6, '#f3e6cf')
    for i, (fx, fy) in enumerate(((-12.2, 5.5), (-12.2, 2.5), (-12.2, -0.5))):  # sunflowers by the fence
        cyl(fx, fy, 0, .14, 3.2 + .3 * (i % 2), '#6f8f4e')
        cyl(fx - .2, fy, 3.0 + .3 * (i % 2), .8, .3, '#e0a23a', axis='x')
        cyl(fx - .1, fy, 3.0 + .3 * (i % 2), .36, .4, '#6b4a2b', axis='x')
    if L >= 2:  # well
        cyl(3.5, 10.5, 0, 1.5, 1.6, '#cdbfa8')
        for dy in (-1.3, 1.3):
            cube(3.3, 10.5 + dy - .15, 1.5, .35, .3, 2.6, '#8a5a34', 0.05)
        sc.gable(2.3, 8.8, 4.0, 2.4, 3.4, 1.1, '#a63d40', along='y')
    if L >= 3:
        chimney(1.2, -11.5, 16.5, 4.2, '#f3e6cf'), chimney(7.5, -7.0, 16.5, 4.2, '#f3e6cf')


def decor_B(sc, L):  # Галичина: ліхтар, маркіза кав'ярні, годинник на вежі
    sc.lamp(9, 10), sc.bush(-12, 11)
    cube(-9.6, 8.8, 0, 2.4, 1.6, 1.3, '#8a5a34', 0.1)  # flower box
    for k in range(3):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=.62, location=(9.6, -9.1 + k * .75, 1.6))
        finish(bpy.context.object, ('#d9534f', '#e0a23a', '#d9534f')[k], 0.0, smooth=True)
    if L >= 2:
        sc.awning(1.6, 9, 5.6, 5.8, '#a84a22')
    if L >= 3:  # clock faces over the top windows of the tower's two visible sides
        z = 19.4
        cyl(-6.5, -5.05, z, 2.3, .75, '#fff8ea', axis='y', verts=28), cyl(-6.5, -5.0, z, 1.85, .8, '#f2e2c0', axis='y', verts=28)
        cube(-6.6, -4.25, z, .2, .12, 1.3, '#3b3430', 0.0), cube(-6.5, -4.25, z - .1, .95, .12, .2, '#3b3430', 0.0)
        cyl(-3.05, -8.5, z, 2.3, .75, '#fff8ea', axis='x', verts=28), cyl(-3.0, -8.5, z, 1.85, .8, '#f2e2c0', axis='x', verts=28)
        cube(-2.25, -8.6, z, .12, .2, 1.3, '#3b3430', 0.0), cube(-2.25, -8.5, z - .1, .12, .95, .2, '#3b3430', 0.0)


def decor_C(sc, L):  # Полісся: димар, дровітня, вінці зрубу
    sc.tree(10, 10, .8, '#6f8f4e'), sc.bush(-12, 11, '#7f9f5a')
    chimney(-4.5, 4.0, 10.5, 3.6, '#b9a48a')
    for zz in (1.6, 3.2, 4.8):  # log courses on the two visible walls
        cube(-8.1, 8.0, zz, 13.2, .14, .16, '#9c7748', 0.0), cube(5.0, -2.1, zz, .14, 10.2, .16, '#9c7748', 0.0)
    for k in range(3):  # woodpile
        for m in range(3 - k):
            cyl(-13.2, 3.2 + m * 1.0 + k * .5, .5 + k * .85, .5, 2.6, '#b98b54', axis='x', verts=10)
    if L >= 3:
        cube(-9.6, -11.6, 11.4, 7.2, 7.2, .5, '#9c7748', 0.1)  # tower gallery


def decor_D(sc, L):  # Слобожанщина: вентшахти, ящики, сходи; на конторі флагшток
    sc.lamp(11, 10)
    for k in range(2):
        cube(-12.6, 9.6 - k * 2.6, 0, 2.2, 2.2, 1.8, '#b98b54', 0.1)
    cube(-12.3, 8.4, 1.8, 2.2, 2.2, 1.6, '#c9a06a', 0.1)
    if L >= 2:
        for zz in (6.0, 12.0, 16.5):  # hoops on the chimney
            cube(8.85, -12.15, zz, 3.3, 3.3, .5, '#8f5a48', 0.08)
        cube(-6.5, -10.5, 9.9, 2.4, 2.0, 1.2, '#b9c2c9', 0.15), cube(-2.5, -9.0, 9.9, 1.6, 1.6, .9, '#b9c2c9', 0.15)
    if L >= 3:
        cyl(-7.5, -8.0, 23, .14, 5, '#3b3430')
        mesh('flag', [(-7.5, -8.0, 28), (-7.5, -5.4, 27.6), (-7.5, -5.4, 26.2), (-7.5, -8.0, 26.6)], [(0, 1, 2, 3)], '#3d6a99', 0.0, solid=0.12)


def decor_E(sc, L):  # Причорномор'я: столики під маркізою, пальма-кущ, світло маяка, човен
    sc.bush(11, 11, '#a8c47a'), sc.lamp(-12, 10)
    for tx in (-5.5, 0.5):
        cyl(tx, 11.3, 0, .16, 1.8, '#3b3430'), cyl(tx, 11.3, 1.8, 1.25, .25, '#fffdf9')
    if L >= 2:
        cube(-7.0, -1.0, 13.7, 4.0, 3.0, 1.4, '#e9d8bb', 0.15)  # roof terrace hut
        cyl(3.5, 3.0, 13.7, .12, 3.2, '#3b3430'), cyl(3.5, 3.0, 16.6, 2.1, .25, '#1f7a7a', verts=20)
    if L >= 3:
        cyl(-9.5, -10.5, 24.4, 1.9, 2.3, '#fff3b0', 'glow', verts=20)  # lantern room
        cube(1.0, -11.2, 3.0, 6.0, 1.2, 1.0, '#1f7a7a', 0.2)  # boat on the slip
        cube(0.5, -11.6, 3.9, 7.0, 2.0, .5, '#fffdf9', 0.15)


def decor_F(sc, L):  # Наддніпрянщина: вхідний козирок, дахові блоки, антена
    sc.tree(11, 10, .8, '#7fa060'), sc.lamp(-12, 10)
    cube(-4.0, 8.0, 2.6, 4.0, 1.6, .35, '#6d4a8a', 0.08)  # canopy over the entrance
    cube(-6.5, 0.5, 12.6, 2.6, 2.0, 1.2, '#b9c2c9', 0.15), cube(-1.0, 3.5, 12.6, 1.8, 1.8, .9, '#b9c2c9', 0.15)
    if L >= 2:
        cube(7.0, -10.0, 18.6, 3.0, 2.4, 1.3, '#b9c2c9', 0.15)
        cyl(11.3, -6.0, 18.6, .1, 4.0, '#3b3430')
    if L >= 3:
        for zz in (9.3, 18.6):  # floor bands on the tower
            cube(-12.15, -13.15, zz, 10.3, 9.3, .45, '#8f76a8', 0.08)


def isle_A(sc, L):  # Рибальська бухта: причал, сіті, ящики з уловом
    cube(-14, 11.2, 0, 11, 2.6, .5, '#b98a55', 0.08)
    for k in range(4):
        cyl(-13.4 + k * 3.2, 13.4, 0, .3, 1.4, '#7a5236', verts=8)
    cube(8.5, 8.5, 0, 2.4, 2.4, 1.6, '#c9a06a', 0.1), cube(9.0, 5.8, 0, 2.0, 2.0, 1.3, '#b98a55', 0.1)
    sc.bush(11.5, 11.5, '#8fb07a')


def isle_B(sc, L):  # Садові тераси: грядки, кошики з яблуками
    for k in range(3):
        cube(-13, 9 + k * 1.5, 0, 6, .8, .5, '#8a6a44', 0.1)
    cyl(9.5, 9.5, 0, 1.1, 1.0, '#c9a06a', verts=12)
    for (dx, dy) in ((-.4, -.3), (.4, 0), (0, .45)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=.5, location=(9.5 + dy, 9.5 + dx, 1.2))
        finish(bpy.context.object, '#d9534f', 0.0, smooth=True)


def isle_C(sc, L):  # Ремісничий квартал: глечики, сувої тканини
    for k, col in enumerate(('#c8825a', '#a4482a', '#e0a23a')):
        cyl(9.5 - k * 2.2, 10.5, 0, .8 - k * .1, 1.6 - k * .2, col, verts=14)
    sc.lamp(-12.5, 10.5)


def isle_D(sc, L):  # Сонячний пляж: рушники, м'яч, шезлонг
    cube(-12.5, 9.5, 0, 3.2, 1.6, .12, '#35c0e8', 0.0), cube(-8.4, 10.2, 0, 3.2, 1.6, .12, '#f2c94c', 0.0)
    bpy.ops.mesh.primitive_uv_sphere_add(radius=.8, location=(12, -5.5, .8))
    finish(bpy.context.object, '#fffdf9', 0.0, smooth=True)
    sc.bush(12, 12, '#a8c47a')


def isle_E(sc, L):  # Зоряний мис: телескоп, ліхтарі
    cyl(8.5, 9.5, 0, .12, 2.6, '#3b3430')
    cyl(8.5, 8.6, 2.9, .45, 2.4, '#3b4a9e', axis='y', verts=12)
    sc.lamp(-12.5, 10.5), sc.bush(11.5, 11.5, '#8fb07a')


def isle_F(sc, L):  # Вулканічна затока: базальтові брили, смолоскипи
    for (bx, by, r) in ((10.5, 9.5, 1.5), (12.0, 7.2, 1.0), (8.6, 11.6, .9)):
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=1, radius=r, location=(by, bx, r * .55))
        finish(bpy.context.object, '#5a4e48', 0.0)
    for tx in (-13, 7.5):
        cyl(tx, -1.5 if tx > 0 else 2.5, 0, .14, 3.4, '#3b3430')
        bpy.ops.mesh.primitive_ico_sphere_add(subdivisions=2, radius=.5, location=(-1.5 if tx > 0 else 2.5, tx, 3.7))
        finish(bpy.context.object, '#f2a03a', 0.0, 'glow', smooth=True)


ISLE_PROPS = {'A': isle_A, 'B': isle_B, 'C': isle_C, 'D': isle_D, 'E': isle_E, 'F': isle_F}
PROPS = {'A': decor_A, 'B': decor_B, 'C': decor_C, 'D': decor_D, 'E': decor_E, 'F': decor_F}
INFRA = '#4a4f57'


def infra3d(sc, kind):
    """Infrastructure with the same footprints as buildings.infra_draw, in more detail."""
    c = INFRA
    if kind == 'rail':  # станція: перон, навіс, колії зі шпалами, семафор
        sc.box(-9, -6, 0, 16, 8, 6, '#fff6e6', win='#9fc3d9', wincols=3, door=True)
        sc.gable(-9, -6, 6, 16, 8, 4, c, along='x')
        cube(-11, 2.2, 0, 20, 3.2, .7, '#cdbfa8', 0.12)                       # platform
        for px in (-9.5, -2.0, 5.5):
            cube(px, 4.6, .7, .35, .35, 4.2, '#3b3430', 0.0)
        mesh('canopy', [(-11, 1.8, 5.6), (9, 1.8, 5.6), (9, 5.6, 4.7), (-11, 5.6, 4.7)], [(0, 1, 2, 3)], shade(c, 1.25), 0.05, solid=0.3)
        cube(-14, 6.4, 0, 28, 6.4, .25, '#b9a88c', 0.05)                      # ballast
        for k in range(12):
            cube(-13.4 + k * 2.3, 6.9, .22, .8, 5.4, .22, '#8a5a34', 0.05)    # sleepers
        for ry in (7.6, 11.2):
            cube(-14, ry, .42, 28, .32, .34, '#6b6f76', 0.05)                 # rails
        cyl(11.5, 4.2, 0, .16, 7.5, '#3b3430')
        cube(11.1, 3.8, 6.4, .8, .8, 1.9, '#3b3430', 0.1)
        cyl(11.5, 4.65, 7.7, .28, .12, '#d9534f', 'glow', axis='x'), cyl(11.5, 4.65, 6.9, .28, .12, '#3f9d5a', axis='x')
        chimney(1.5, -3.5, 8.6, 2.6)
    elif kind == 'port':  # порт: портальний кран, контейнери, причал з кнехтами
        sc.box(-10, -4, 0, 9, 8, 5, '#d8c3a0', top='#c79b5e', win='#9fc3d9', wincols=2, door=True)
        cube(-14, 9.5, 0, 28, 4.5, .3, '#8a6f52', 0.08)                      # quay edge
        for k in range(4):
            cyl(-11 + k * 7.2, 12.4, .3, .5, 1.0, '#3b3430', verts=10)       # bollards
        for (lx, ly) in ((3, -11), (9, -11), (3, -5), (9, -5)):               # gantry legs
            cube(lx, ly, 0, 1.1, 1.1, 15, c, 0.1)
        cube(2.6, -11.4, 14.6, 7.9, 7.9, 1.4, shade(c, 1.15), 0.15)
        cube(4.6, -9.4, 16, 3.6, 3.6, 3.2, '#e0a23a', 0.2)                    # cabin
        sc.window('y', 5.2, 17.0, 2.4, 1.5, -5.8, '#9fc3d9')
        mesh('boom', [(5.4, -6.5, 18.6), (7.4, -6.5, 18.6), (7.4, 9.5, 22.6), (5.4, 9.5, 22.6)], [(0, 1, 2, 3)], c, 0.05, solid=1.0)
        cube(5.9, -10.5, 19.2, 1.0, 1.0, 5.0, c, 0.1)                         # mast
        cyl(6.4, 7.0, 13.2, .07, 8.6, '#3b3430', verts=6)                     # cable
        cube(4.4, 5.0, 10.4, 4.0, 4.0, 2.8, '#3d6a99', 0.2)                   # lifted container
        for (cx, cy, cz, col) in ((-12, 3.5, 0, '#a84a22'), (-12, 6.2, 0, '#3d6a99'), (-12, 4.8, 2.6, '#e0a23a'), (-6.5, 5.2, 0, '#1f7a7a')):
            cube(cx, cy, cz, 5.2, 2.5, 2.6, col, 0.18)
            for r in range(4):
                cube(cx + .6 + r * 1.25, cy + 2.44, cz + .3, .3, .12, 2.0, shade(col, .8), 0.0)
    elif kind == 'power':  # енергія: опора ЛЕП з траверсами та ізоляторами, трансформаторна будка
        for (z0, z1, k0, k1) in ((0, 7, 1.0, .76), (7, 14, .76, .52), (14, 22, .52, .25)):
            a, b = 3 * k0, 3 * k1
            for (sx, sy) in ((-1, -1), (1, -1), (-1, 1), (1, 1)):
                mesh('leg', [(sx * a - .3, sy * a - .3, z0), (sx * a + .3, sy * a - .3, z0), (sx * a + .3, sy * a + .3, z0), (sx * a - .3, sy * a + .3, z0),
                             (sx * b - .3, sy * b - .3, z1), (sx * b + .3, sy * b - .3, z1), (sx * b + .3, sy * b + .3, z1), (sx * b - .3, sy * b + .3, z1)],
                     CUBE, c, 0.05)
            cube(-b - .3, -b - .3, z1 - .3, 2 * b + .6, 2 * b + .6, .5, c, 0.05)   # ring
        for (zz, half) in ((13.5, 7.5), (18.0, 6.0), (21.6, 4.0)):            # cross-arms along x
            cube(-half, -.35, zz, 2 * half, .7, .6, c, 0.08)
            for sx in (-1, 1):
                cyl(sx * (half - .5), 0, zz - 1.5, .28, 1.5, '#d9e6ee', verts=10)
        cube(-13, 5, 0, 7.5, 6.5, 4.6, '#e6d1ae', 0.2)
        sc.gable(-13, 5, 4.6, 7.5, 6.5, 2.0, c, along='x')
        cube(-9.8, 11.45, 0, 1.6, .25, 3.2, '#8a5a34', 0.05)
        cube(-12.2, 11.5, 2.4, 1.3, .12, 1.3, '#f2c94c', 0.0)                 # warning plate
        for k in range(5):                                                    # fence
            cube(4.0 + k * 2.0, 10.5, 0, .25, .25, 2.4, '#8a765f', 0.0)
        cube(4.0, 10.55, 1.9, 8.25, .15, .2, '#8a765f', 0.0), cube(4.0, 10.55, 1.0, 8.25, .15, .2, '#8a765f', 0.0)
    elif kind == 'tel':  # зв'язок: смугаста щогла з тарілками, апаратна
        for k in range(6):
            cyl(0, 0, k * 4.3, 1.5 - k * .16, 4.3, '#a84a22' if k % 2 == 0 else '#fffdf9', verts=14)
        cyl(0, 0, 25.8, .12, 4.0, '#3b3430')
        bpy.ops.mesh.primitive_uv_sphere_add(radius=.45, location=(0, 0, 30))
        finish(bpy.context.object, '#d9534f', 0.0, 'glow', smooth=True)
        cube(-2.6, -2.6, 20.4, 5.2, 5.2, .5, c, 0.1)                          # platform
        for (ax, px, py, zz) in (('x', 0, 1.2, 16.5), ('y', 1.2, 0, 12.5), ('x', 0, 1.3, 22.6)):
            cyl(px, py, zz, 1.7, .5, '#eef2f5', axis=ax, verts=24)
            cyl(px + (.5 if ax == 'y' else 0), py + (.5 if ax == 'x' else 0), zz, .25, .7, '#3b3430', axis=ax, verts=8)
        sc.box(-12, 4, 0, 8, 7, 5, '#fff6e6', top='#cfb98f', win='#9fc3d9', wincols=2, door=True)
        cyl(-9.5, 6.5, 5.7, 1.3, .4, '#eef2f5', axis='z', verts=20)
        cube(5.5, 7.5, 0, 3.0, 2.4, 2.2, '#b9c2c9', 0.15)                     # generator
        sc.bush(11, 11, '#9db86f')


def setup():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = SAMPLES
    sc.cycles.use_denoising = True
    sc.render.film_transparent = True
    sc.render.resolution_x = sc.render.resolution_y = SIZE
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = rgba('#fff1dc')
    bg.inputs[1].default_value = 0.75 if STYLE == 'clay' else 0.95
    sc.world = world
    sun = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    sun.data.energy = 3.2 if STYLE == 'clay' else 2.4
    sun.data.angle = math.radians(12)
    sun.data.color = (1.0, 0.95, 0.86)
    L = Vector((1.0, -0.35, 1.15))  # warm light from top-left of the picture
    sun.rotation_euler = (-L).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(sun)
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.data.type = 'ORTHO'
    cam.data.ortho_scale = 66.34   # = the 260 px frame of the vector assets (3.919 px per unit)
    target = Vector((0, 0, 22.62))  # puts the tile centre at 77.8% of the height, as in the SVGs
    cam.location = target + Vector((1, 1, 1)) * 120       # true isometric: elevation 35.264 deg
    cam.rotation_euler = Vector((-1, -1, -1)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.clip_end = 1000
    sc.collection.objects.link(cam)
    sc.camera = cam
    if STYLE == 'toon':
        sc.render.use_freestyle = True
        sc.render.line_thickness = 1.15 * SIZE / 800
        vl = bpy.context.view_layer
        vl.use_freestyle = True
        ls = vl.freestyle_settings.linesets.new('lines')
        ls.select_silhouette = ls.select_border = ls.select_crease = True
        ls.linestyle.color = rgba(LINE)[:3]
        vl.freestyle_settings.crease_angle = math.radians(120)
    return sc


for L in (1, 2, 3):
    scene = setup()
    s3 = Scene3D()
    if ART:
        clay.reset_kit()
        plot(GCOL[GROUP] if GROUP in GB else ART.INFRA)
        GB[GROUP](L, GCOL[GROUP]) if GROUP in GB else ART.INFRAS[GROUP](ART.INFRA)
    elif GROUP in GB:
        plot(GCOL[GROUP])
        GB[GROUP](s3, L, GCOL[GROUP])
        (ISLE_PROPS if SKIN == 'island' else PROPS)[GROUP](s3, L)
    else:
        plot(INFRA)
        if SKIN == 'island':
            island_massing.infra_draw(s3, GROUP)
        else:
            infra3d(s3, GROUP)
    s3.flush()
    name = f'{SKIN}-{GROUP.lower()}-l{L}' if GROUP in GB else f'{SKIN}-infra-{GROUP}'
    scene.render.filepath = f'{OUT}/{name}{"" if NOTILE else "-tile"}.png'
    bpy.ops.render.render(write_still=True)
    print('RENDERED', scene.render.filepath)
    if GROUP not in GB:
        break
