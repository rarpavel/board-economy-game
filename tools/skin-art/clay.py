"""Clay modelling kit for the portraits, event cards and pieces (issues 86, 87, 210, 211): small mesh builders and one
lighting rig in the style «Blender: глина», the one of the building renders (render.py). Coordinates are Blender's own:
x right, y away from the camera, z up. `at(...)` nests a transform, so a prop is modelled once around its own origin.

    pip install bpy pillow
"""
import math
from contextlib import contextmanager

import bpy  # first: it makes bmesh and mathutils importable
import bmesh
from mathutils import Euler, Matrix, Vector

SKIN = ('#e7b991', '#c68e62', '#f0caa5', '#a86f4c', '#dca57a', '#8d5a3b')
CREAM, WOOD, DARK, GOLD, GREY = '#fff3dd', '#a8703f', '#3b3430', '#e2a83a', '#9aa0a6'

_mats = {}
_stack = [Matrix.Identity(4)]


def _lin(c):
    return c / 12.92 if c <= 0.04045 else ((c + 0.055) / 1.055) ** 2.4


def rgba(hexc):
    h = hexc.lstrip('#')
    return tuple(_lin(int(h[i:i + 2], 16) / 255) for i in (0, 2, 4)) + (1.0,)


def shade(hexc, k):
    h = hexc.lstrip('#')
    return '#' + ''.join(f'{max(0, min(255, round(int(h[i:i + 2], 16) * k))):02x}' for i in (0, 2, 4))


def mat(hexc, kind='clay'):
    """clay: matte with thumb dents; gloss: glazed (eyes, water, glass); metal; glow: a light; flat: no dents; glass: see-through."""
    key = (hexc, kind)
    if key in _mats:
        return _mats[key]
    m = bpy.data.materials.new(f'{kind}-{hexc}')
    m.use_nodes = True
    nt = m.node_tree
    b = next(n for n in nt.nodes if n.type == 'BSDF_PRINCIPLED')
    b.inputs['Base Color'].default_value = rgba(hexc)
    b.inputs['Roughness'].default_value = {'gloss': .18, 'amber': .12, 'metal': .38}.get(kind, .82)
    if kind == 'metal':
        b.inputs['Metallic'].default_value = .55
    if kind == 'amber':
        b.inputs['Emission Color'].default_value = rgba(hexc)
        b.inputs['Emission Strength'].default_value = .28
        b.inputs['Coat Weight'].default_value = .6
    if kind == 'glass':
        b.inputs['Roughness'].default_value = .06
        b.inputs['Alpha'].default_value = .26
    if kind == 'glow':
        b.inputs['Emission Color'].default_value = rgba(hexc)
        b.inputs['Emission Strength'].default_value = 1.6
    if kind == 'clay':
        geo = nt.nodes.new('ShaderNodeNewGeometry')
        noise = nt.nodes.new('ShaderNodeTexNoise')
        noise.inputs['Scale'].default_value = 2.2
        noise.inputs['Detail'].default_value = 3.5
        bump = nt.nodes.new('ShaderNodeBump')
        bump.inputs['Strength'].default_value = .22
        bump.inputs['Distance'].default_value = .16
        nt.links.new(geo.outputs['Position'], noise.inputs['Vector'])
        nt.links.new(noise.outputs[0], bump.inputs['Height'])
        nt.links.new(bump.outputs[0], b.inputs['Normal'])
    _mats[key] = m
    return m


@contextmanager
def at(x=0, y=0, z=0, s=1, rx=0, ry=0, rz=0):
    """Everything built inside stands at (x, y, z), scaled by s (a number or a triple), turned by degrees."""
    k = (s, s, s) if isinstance(s, (int, float)) else s
    m = Matrix.LocRotScale(Vector((x, y, z)), Euler([math.radians(a) for a in (rx, ry, rz)]), Vector(k))
    _stack.append(_stack[-1] @ m)
    try:
        yield
    finally:
        _stack.pop()


def _add(bm, col, kind='clay', local=None, bevel=0.0, solid=0.0, smooth=True, sub=0):
    me = bpy.data.meshes.new('clay')
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(me)
    bm.free()
    for p in me.polygons:
        p.use_smooth = smooth
    me.materials.append(mat(col, kind))
    ob = bpy.data.objects.new('clay', me)
    ob.matrix_world = _stack[-1] @ (local or Matrix.Identity(4))
    bpy.context.collection.objects.link(ob)
    if solid:
        m = ob.modifiers.new('solid', 'SOLIDIFY')
        m.thickness, m.offset = solid, 0
    if bevel:
        m = ob.modifiers.new('bevel', 'BEVEL')
        m.width, m.segments, m.limit_method = bevel, 4, 'ANGLE'
        m.harden_normals = False
    if sub:
        m = ob.modifiers.new('sub', 'SUBSURF')
        m.levels = m.render_levels = sub
    return ob


def ball(x, y, z, r, col, kind='clay', s=(1, 1, 1), rot=(0, 0, 0), seg=40):
    bm = bmesh.new()
    bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=seg // 2, radius=1)
    m = Matrix.LocRotScale(Vector((x, y, z)), Euler([math.radians(a) for a in rot]), Vector([r * k for k in s]))
    return _add(bm, col, kind, m)


def stone(x, y, z, r, col, s=(1, 1, 1), seed=0, kind='amber'):
    """A lump with blunt facets."""
    bm = bmesh.new()
    bmesh.ops.create_icosphere(bm, subdivisions=2, radius=1)
    for v in bm.verts:
        a, b, c = v.co
        v.co *= 1 + .16 * math.sin(3.1 * a + seed) * math.cos(2.7 * b - seed) + .1 * math.sin(4.3 * c + 2 * seed)
    ob = _add(bm, col, kind, Matrix.LocRotScale(Vector((x, y, z)), None, Vector([r * k for k in s])), bevel=.05, smooth=False)
    ob.modifiers['bevel'].limit_method = 'NONE'
    return ob


def box(x, y, z, w, d, h, col, bevel=.08, kind='clay', rot=(0, 0, 0)):
    """A block: centre of its base at (x, y, z)."""
    bm = bmesh.new()
    bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        v.co = Vector((v.co.x * w, v.co.y * d, (v.co.z + .5) * h))
    m = Matrix.LocRotScale(Vector((x, y, z)), Euler([math.radians(a) for a in rot]), Vector((1, 1, 1)))
    return _add(bm, col, kind, m, bevel=min(bevel, min(w, d, h) * .45), smooth=False)


def rod(a, b, r, col, r2=None, kind='clay', seg=24, bevel=0.0):
    """A cylinder or cone from point a to point b."""
    a, b = Vector(a), Vector(b)
    d = b - a
    bm = bmesh.new()
    bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r, radius2=max(r2 if r2 is not None else r, .001),
                          depth=d.length)
    m = Matrix.Translation((a + b) / 2) @ d.to_track_quat('Z', 'Y').to_matrix().to_4x4()
    ob = _add(bm, col, kind, m, bevel=bevel or min(r, d.length) * .18)
    return ob


def tube(points, r, col, kind='clay', taper=None, closed=False):
    """A rolled string of clay through the points; `taper` gives a radius factor per point."""
    cu = bpy.data.curves.new('tube', 'CURVE')
    cu.dimensions = '3D'
    cu.bevel_depth, cu.bevel_resolution, cu.resolution_u = r, 5, 10
    cu.use_fill_caps = True
    sp = cu.splines.new('BEZIER')
    sp.bezier_points.add(len(points) - 1)
    for i, (bp, p) in enumerate(zip(sp.bezier_points, points)):
        bp.co = p
        bp.handle_left_type = bp.handle_right_type = 'AUTO'
        bp.radius = taper[i] if taper else 1
    sp.use_cyclic_u = closed
    cu.materials.append(mat(col, kind))
    ob = bpy.data.objects.new('tube', cu)
    ob.matrix_world = _stack[-1].copy()
    bpy.context.collection.objects.link(ob)
    if not closed:
        for p, k in ((points[0], taper[0] if taper else 1), (points[-1], taper[-1] if taper else 1)):
            if k > .05:
                ball(*p, r * k, col, kind, seg=16)
    return ob


def lathe(profile, col, kind='clay', a0=0, a1=360, solid=0.0, seg=56, s=(1, 1, 1), sub=0, pos=(0, 0, 0)):
    """A turned shape: (radius, z) pairs around the z axis; a part turn (degrees, 270 = towards the camera) for vests."""
    bm = bmesh.new()
    full = a1 - a0 >= 360
    n = seg if full else max(4, round(seg * (a1 - a0) / 360))
    rows = []
    for k in range(n if full else n + 1):
        a = math.radians(a0 + (a1 - a0) * k / n)
        rows.append([bm.verts.new((rr * math.cos(a), rr * math.sin(a), z)) for rr, z in profile])
    for k in range(n):
        p, q = rows[k], rows[(k + 1) % len(rows)]
        for j in range(len(profile) - 1):
            bm.faces.new((p[j], q[j], q[j + 1], p[j + 1]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    return _add(bm, col, kind, Matrix.LocRotScale(Vector(pos), None, Vector(s)), solid=solid, sub=sub)


def sheet(rows, col, thick=.12, kind='clay'):
    """A sheet of clay over a grid of points."""
    bm = bmesh.new()
    vs = [[bm.verts.new(p) for p in row] for row in rows]
    for p, q in zip(vs, vs[1:]):
        for j in range(len(p) - 1):
            bm.faces.new((p[j], q[j], q[j + 1], p[j + 1]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    return _add(bm, col, kind, solid=thick)


def ring(x, y, z, r, t, col, kind='clay', rot=(0, 0, 0), s=(1, 1, 1)):
    with at(x, y, z, s, *rot):
        tube([(r * math.cos(a), r * math.sin(a), 0) for a in [i * math.pi / 6 for i in range(12)]], t, col, kind, closed=True)


def slab(points, t, col, kind='clay', bevel=.04, face='xz'):
    """A flat cut-out: a polygon in the x-z plane (facing the camera) or the x-y plane, t thick."""
    bm = bmesh.new()
    vs = [bm.verts.new((p[0], 0, p[1]) if face == 'xz' else (p[0], p[1], 0)) for p in points]
    f = bm.faces.new(vs)
    ext = bmesh.ops.extrude_face_region(bm, geom=[f])
    d = Vector((0, t, 0)) if face == 'xz' else Vector((0, 0, t))
    for v in ext['geom']:
        if isinstance(v, bmesh.types.BMVert):
            v.co += d
    return _add(bm, col, kind, bevel=bevel, smooth=False)


def circle_pts(r, n=32, cx=0, cz=0, a0=0, a1=360):
    m = n if a1 - a0 >= 360 else n + 1
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / n)))
            for i in range(m)]


# ---- head and hair (a head of radius 1 around the origin, facing -y) ----

def hair_cap(col, front=52, side=96, back=128, r=1.07, waves=0, depth=.03, thick=.13, part=0.0):
    """Hair as one sheet of clay: how far it comes down (degrees from the crown) at the brow, the ears and the nape."""
    bm = bmesh.new()
    n, m = 96, 18
    grid = []
    for i in range(n):
        a = 2 * math.pi * i / n
        f = max(0, -math.sin(a - part))
        bk = max(0, math.sin(a))
        end = side + (front - side) * f ** 1.4 + (back - side) * bk ** .8
        row = []
        for j in range(m + 1):
            t = math.radians(end * j / m)
            rr = r * (1 + depth * math.sin(waves * a) * min(1, j / 5) if waves else r)
            row.append(bm.verts.new((rr * math.sin(t) * math.cos(a), rr * .97 * math.sin(t) * math.sin(a), rr * 1.03 * math.cos(t))))
        grid.append(row)
    for i in range(n):
        p, q = grid[i], grid[(i + 1) % n]
        for j in range(m):
            bm.faces.new((p[j], q[j], q[j + 1], p[j + 1]))
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-4)
    return _add(bm, col, solid=thick, bevel=0)


def head(skin, brow=DARK, smile=1.0, cheeks=True, lips='#a4463c', simple=False, look=0):
    ball(0, 0, 0, 1, skin, s=(1, .95, 1.04), seg=56)
    ball(0, -.12, -.42, .72, skin, s=(1.05, 1, .86))  # jaw
    for sx in (-1, 1):
        ball(sx * 1.0, .02, -.08, .2, skin, s=(.7, .6, 1.15))
        ball(sx * .36 + look, -.9, .06, .115 if not simple else .13, '#2b211d', 'gloss', s=(1, .7, 1.25))
        if not simple:
            ball(sx * .36 + look - .035, -.985, .115, .032, '#ffffff', 'glow')
            tube([(sx * .2, -.93, .33), (sx * .37, -.92, .4), (sx * .54, -.83, .33)], .045, brow, taper=(.7, 1, .6))
        if cheeks:
            ball(sx * .58, -.76, -.24, .17, '#e08a72', s=(1, .32, .72), rot=(0, 0, sx * 36))
    ball(0, -1.0, -.12, .135, shade(skin, .97), s=(1, 1, .92))
    w = .26 * smile
    tube([(-w, -.93, -.36), (-w * .5, -.965, -.44), (0, -.975, -.465), (w * .5, -.965, -.44), (w, -.93, -.36)], .034 if not simple else .045, lips)


# ---- stage ----

def reset_kit():
    """Forgets the materials and transforms of the scene before: call it after the scene is emptied."""
    _mats.clear()
    del _stack[1:]


def reset(w, h, samples):
    bpy.ops.wm.read_factory_settings(use_empty=True)
    reset_kit()
    sc = bpy.context.scene
    sc.render.engine = 'CYCLES'
    sc.cycles.device = 'CPU'
    sc.cycles.samples = samples
    sc.cycles.use_adaptive_sampling = True
    sc.cycles.max_bounces = 5
    sc.cycles.use_denoising = True
    sc.render.resolution_x, sc.render.resolution_y = w, h
    sc.render.image_settings.file_format = 'PNG'
    sc.render.image_settings.color_mode = 'RGBA'
    sc.view_settings.view_transform = 'Standard'
    sc.view_settings.look = 'None'
    return sc


def light(sky='#fff1dc', sky_power=.75, sun=3.0, sun_col=(1, .95, .86), frm=(-.75, -1.0, 1.25), soft=14):
    """The building renders' light: a warm soft sun from the top left and a cream sky."""
    sc = bpy.context.scene
    world = bpy.data.worlds.new('w')
    world.use_nodes = True
    bg = world.node_tree.nodes['Background']
    bg.inputs[0].default_value = rgba(sky)
    bg.inputs[1].default_value = sky_power
    sc.world = world
    ob = bpy.data.objects.new('sun', bpy.data.lights.new('sun', 'SUN'))
    ob.data.energy, ob.data.angle, ob.data.color = sun, math.radians(soft), sun_col
    ob.rotation_euler = (-Vector(frm)).to_track_quat('-Z', 'Y').to_euler()
    sc.collection.objects.link(ob)


def camera(loc, target, lens=50, ortho=None):
    sc = bpy.context.scene
    cam = bpy.data.objects.new('cam', bpy.data.cameras.new('cam'))
    cam.location = loc
    cam.rotation_euler = (Vector(target) - Vector(loc)).to_track_quat('-Z', 'Y').to_euler()
    cam.data.lens = lens
    cam.data.clip_end = 1000
    if ortho:
        cam.data.type, cam.data.ortho_scale = 'ORTHO', ortho
    sc.collection.objects.link(cam)
    sc.camera = cam


def shoot(path):
    bpy.context.scene.render.filepath = path
    bpy.ops.render.render(write_still=True)
