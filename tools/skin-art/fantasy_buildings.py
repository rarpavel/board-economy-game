"""Buildings of the «Мерехтливий острів» skin (skin.fantasy): six groups in three stages and four infrastructures on the
28 x 28 plot of render.py, modelled with the clay kit. Our own world, no names or looks of anybody else's.

Blender coordinates: the camera looks from (1, 1, 1), so +x is down-left on the picture and +y down-right; both sides
towards the camera are lit or half-lit. A stage keeps what the stage before it had and grows around it.
"""
import math

import bpy  # noqa: F401  (first: it makes bmesh importable)
import bmesh
from mathutils import Matrix, Vector

import clay
from clay import CREAM, DARK, GOLD, WOOD, at, ball, box, lathe, ring, rod, shade, sheet, slab, tube

GROUP_COLOURS = {'A': '#b0432c', 'B': '#8a6200', 'C': '#6b46a8', 'D': '#1f7358', 'E': '#2b669c', 'F': '#97306f'}
INFRA = '#4a4f57'
STONE, ROCK, MOSS, LIT, WHITE = '#d3c8b6', '#a89c92', '#8fae62', '#ffd98a', '#fffaf0'


def tint(c, k):
    """Lighter without burning out: k = 1.3 mixes 30 % of cream into the colour."""
    t = k - 1
    return '#' + ''.join(f'{round(int(c[i:i + 2], 16) * (1 - t) + v * t):02x}' for i, v in ((1, 255), (3, 246), (5, 232)))


def moved(ob, y):
    """Shifts an object along its own y."""
    ob.matrix_world = ob.matrix_world @ Matrix.Translation((0, y, 0))


def side(a, r, z=0):
    """A place on a round wall: azimuth in degrees (0 faces down-left, 90 down-right), local +x points outwards."""
    c, q = math.cos(math.radians(a)), math.sin(math.radians(a))
    return at(r * c, r * q, z, rz=a)


def door(a, r, z=0, w=2.2, h=3.8, col='#7a4a2a'):
    """A door with a round top on a round wall."""
    with side(a, r, z):
        with at(rz=90):
            pts = [(-w / 2, 0), (w / 2, 0)] + [(w / 2 * math.cos(math.radians(t)), h - w / 2 + w / 2 * math.sin(math.radians(t))) for t in range(0, 181, 20)]
            big = [(x * 1.28, zz * 1.1 if zz else 0) for x, zz in pts]
            slab(big, .9, shade(CREAM, .97), bevel=.1), moved(slab(pts, .9, col, bevel=.08), -.25)
            ball(w * .28, -.5, h * .45, .2, GOLD, 'metal', seg=14)


def pane(a, r, z, w=.95, col=LIT):
    """A round lit window on a round wall."""
    with side(a, r, z):
        rod((-.3, 0, 0), (.22, 0, 0), w, col, kind='glow'), ring(.2, 0, 0, w, .22, CREAM, rot=(0, 90, 0))
        rod((.3, 0, -w), (.3, 0, w), .09, CREAM), rod((.3, -w, 0), (.3, w, 0), .09, CREAM)


def star(x, y, z, r, col=GOLD, t=.5, kind='metal', rz=135):
    """A five-pointed star that faces the camera."""
    pts = [((r if k % 2 == 0 else r * .46) * math.sin(math.pi * k / 5), (r if k % 2 == 0 else r * .46) * math.cos(math.pi * k / 5)) for k in range(10)]
    with at(x, y, z, rz=rz):
        slab(pts, t, col, kind, bevel=.1)


def crescent(r, t, col=GOLD, kind='metal'):
    """A moon in the x-z plane, open to the right."""
    out = [(r * math.cos(math.radians(a)), r * math.sin(math.radians(a))) for a in range(50, 311, 13)]
    q = r * .78
    inn = [(r * .42 + q * math.cos(math.radians(a)), q * math.sin(math.radians(a))) for a in range(290, 69, -11)]
    slab(out + inn, t, col, kind, bevel=.08)


def cap(x, y, z, r, h, col, dots=True, lean=0):
    """A mushroom cap: gills below, a rounded bell above."""
    with at(x, y, z, rx=lean):
        lathe([(0, .5), (r * .55, .2), (r * .97, -.25)], '#f1dfc2', solid=.12)
        prof = [(r * .96, -.35), (r * 1.04, 0), (r * .98, h * .3), (r * .78, h * .66), (r * .42, h * .93), (0, h)]
        lathe(prof, col, sub=1)
        if dots:
            for a, t, k in ((10, .34, 1), (52, .62, .8), (88, .3, .95), (128, .66, .7), (-32, .66, .75), (48, .2, .6), (200, .5, .9), (300, .4, .8)):
                u = .6 + t * 4.2  # along the profile, which subdivision draws in a little
                i = min(int(u), len(prof) - 2)
                (r0, z0), (r1, z1) = prof[i], prof[i + 1]
                rr, zz = (r0 + (r1 - r0) * (u - i)) * .965, (z0 + (z1 - z0) * (u - i)) * .965
                with side(a, rr, zz):
                    ball(0, 0, 0, r * .15 * k, '#f6e3c8', s=(.32, 1, 1), rot=(0, -math.degrees(math.atan2(r0 - r1, z1 - z0)), 0), seg=20)


def mushroom(x, y, r, h, col, k=1.0, open_=(18, 74), wall=CREAM, lean=0):
    """A house in a mushroom: the stem has a door and a window."""
    s = r * .58
    lathe([(0, 0), (s * 1.14, 0), (s * 1.06, h * .2), (s * .92, h * .6), (s * .98, h), (0, h)], wall, sub=1, pos=(x, y, 0))
    with at(x, y, 0):
        door(open_[0], s * 1.12, 0, 2.3 * k, 4.0 * k)
        pane(open_[1], s * .95, h * .5, .95 * k)
    cap(x, y, h, r, r * .86, col, lean=lean)


def grass(places, c=MOSS):
    for x, y, r in places:
        ball(x, y, r * .5, r, c, seg=20), ball(x + r * .8, y + r * .5, r * .35, r * .7, tint(c, 1.08), seg=18)


def pebbles(places, c=ROCK):
    for k, (x, y, r) in enumerate(places):
        ball(x, y, r * .4, r, shade(c, 1 + .06 * (k % 3)), s=(1.1, .95, .7), seg=18)


def smoke(x, y, z, k=1.0, c='#ffffff'):
    for dx, dz, r in ((0, 0, .75), (-.5, 1.4, 1.0), (.1, 3.0, 1.25)):
        ball(x + dx * k, y - dx * k, z + dz * k, r * k, c, seg=20)


def cone(x, y, z, r, h, col, tip=True, rows=4):
    """A pointed roof in rings of shingles."""
    for k in range(rows):
        t0, t1 = k / rows, (k + 1) / rows
        r0, r1 = r * (1 - t0) + .1, r * (1 - t1)
        lathe([(0, h * t0), (r0 + .16, h * t0 - .1), (r0 + .14, h * t0 + .22), (r1 + .05, h * t1 + .15), (0, h * t1 + .2)], col if k % 2 == 0 else tint(col, 1.08), pos=(x, y, z))
    if tip:
        ball(x, y, z + h + .35, .55, GOLD, 'metal', seg=20)


def tower(x, y, r, h, col, roof_h, wall=CREAM, windows=((20, .45), (70, .72)), base=True, gate=None):
    lathe([(0, 0), (r * 1.06, 0), (r * .94, h * .5), (r, h), (0, h)], wall, pos=(x, y, 0))
    if base:
        lathe([(0, 0), (r * 1.2, 0), (r * 1.16, 1.0), (0, 1.0)], shade(STONE, .92), pos=(x, y, 0))
    ring(x, y, h - .1, r * 1.05, .32, tint(col, 1.25))
    with at(x, y, 0):
        for a, t in windows:
            pane(a, r * .97, h * t, min(.95, r * .3))
        if gate is not None:
            door(gate, r * 1.03, 0, 2.2, 3.8)
    cone(x, y, h + .2, r * 1.35, roof_h, col)


def crystal(x, y, z, r, h, col, tilt=0, turn=0, kind='amber'):
    """A six-sided crystal with a cut tip; `tilt` leans it towards azimuth `turn`."""
    bm = bmesh.new()
    rings = [[bm.verts.new((rr * math.cos(math.pi / 3 * k + .3), rr * math.sin(math.pi / 3 * k + .3), zz)) for k in range(6)]
             for rr, zz in ((r * .82, 0), (r, h * .7))]
    tip = bm.verts.new((r * .12, -r * .1, h))
    bm.faces.new(rings[0])
    for k in range(6):
        n = (k + 1) % 6
        bm.faces.new((rings[0][k], rings[0][n], rings[1][n], rings[1][k])), bm.faces.new((rings[1][k], rings[1][n], tip))
    m = Matrix.Translation(Vector((x, y, z))) @ Matrix.Rotation(math.radians(turn), 4, 'Z') @ Matrix.Rotation(math.radians(tilt), 4, 'Y')
    ob = clay._add(bm, col, kind, m, bevel=.12, smooth=False)
    return ob


def cloudlet(x, y, z, s=1.0, c='#ffffff'):
    for dx, dy, dz, r in ((0, 0, 0, 1.7), (1.6, .3, -.3, 1.2), (-1.5, .5, -.25, 1.3), (.4, 1.5, -.35, 1.25), (-.4, -1.4, -.1, 1.3), (.9, -1.0, .35, 1.1)):
        ball(x + dx * s, y + dy * s, z + dz * s, r * s, c, seg=24)


def dragon(c, belly='#f0d9a0', wing=None):
    """A small round dragon asleep in a curl, about 9 units across, head to the camera."""
    wing = wing or tint(c, 1.35)
    pts = [(4.2 * math.cos(math.radians(a)), 4.2 * math.sin(math.radians(a)), 1.7) for a in (60, 100, 140, 180, 220, 260, 300, 340)]
    tube(pts, 1.75, c, taper=(1.05, 1.15, 1.2, 1.1, .9, .65, .42, .2))
    for a in range(85, 330, 24):  # ridge
        k = max(.3, 1.15 - abs(a - 130) / 260)
        z = 1.7 + 1.75 * k
        with at(4.2 * math.cos(math.radians(a)), 4.2 * math.sin(math.radians(a)), z, rz=a + 90):
            slab([(-.55 * k, -.2), (.55 * k, -.2), (0, 1.0 * k)], .3, belly, bevel=.06)
    slab_at = 340
    with at(4.2 * math.cos(math.radians(slab_at)), 4.2 * math.sin(math.radians(slab_at)), 1.7, rz=slab_at + 90):
        slab([(-.2, -.9), (1.9, 0), (-.2, .9)], .4, belly, bevel=.08)
    with at(3.3, 3.6, 2.0, 1.0, rz=-25):  # the head on the paws
        dragon_head(c, belly, asleep=True)
    with at(-2.8, 1.4, 3.2, rz=20, rx=-15):  # a folded wing
        sheet([[(0, 0, 0), (1.0, -.4, 1.7), (2.4, -.6, 2.6)], [(1.0, .8, .1), (2.4, .7, 1.4), (3.8, .4, 2.0)], [(2.0, 1.5, 0), (3.6, 1.6, .6), (5.4, 1.5, .8)]], wing, .28)


def dragon_head(c, belly, asleep=False):
    """Looks along +x, about 3.6 long."""
    ball(0, 0, .9, 1.75, c, s=(1.05, 1, .95)), ball(1.6, 0, .45, 1.15, c, s=(1.15, 1, .78))
    for sy in (-1, 1):
        ball(2.65, sy * .42, .85, .17, shade(c, .5), seg=12)
        rod((-.5, sy * .85, 2.0), (-1.5, sy * 1.15, 3.4), .38, belly, .06)
        if asleep:
            tube([(1.15, sy * 1.35, 1.2), (.75, sy * 1.62, .98), (.3, sy * 1.68, 1.2)], .11, DARK)
        else:
            ball(.85, sy * 1.1, 1.5, .42, WHITE, seg=20), ball(1.1, sy * 1.25, 1.52, .25, DARK, 'gloss', seg=16)


def balloon_ship(x, y, z, c, s=1.0):
    """An airship of cloth over a wooden hull, its nose to the lower left."""
    with at(x, y, z, s):
        ball(0, 0, 6.2, 3.2, CREAM, s=(1.85, 1, .95))
        for k, a in enumerate((-72, -36, 0, 36, 72)):
            r = 3.27 * math.cos(math.radians(a * .92))
            ring(5.9 * math.sin(math.radians(a)) * .98, 0, 6.2, r, .3, c, rot=(0, 90, 0))
        for ry in (0, 90):
            with at(-5.2, 0, 6.2, rx=ry):
                sheet([[(0, -2.2, 0), (0, 0, 0), (0, 2.2, 0)], [(-2.4, -2.8, 0), (-2.0, 0, 0), (-2.4, 2.8, 0)]], c, .3)
        hull = [(-3.4, 1.8), (3.0, 1.8), (4.4, 2.3), (3.1, .2), (-2.7, .2)]
        with at(0, -1.2, 0):
            slab(hull, 2.4, '#b47d4c', bevel=.35)
        box(0, 0, 1.7, 5.8, 2.0, .3, '#7a4a2a', .05)
        for sx in (-2.4, 2.4):
            for sy in (-1, 1):
                rod((sx, sy * 1.0, 1.8), (sx * 1.1, sy * 1.7, 4.0), .1, DARK)
        for sx in (-1.6, .2, 2.0):
            rod((sx, 1.1, 1.0), (sx, 1.35, 1.0), .42, LIT, kind='glow')


# ---- groups ----

def g_a(L, c):  # Грибна галявина: houses in mushrooms
    mushroom(2, 1, 6.6, 7.2, c)
    grass(((11, -5, 1.2), (-4, 11.5, 1.3))), pebbles(((10.5, 2.4, .8), (11.8, 4.2, .6), (12.2, 1.3, .5)))
    for x, y, h in ((9.4, 9.6, 1.6), (11.0, 8.6, 1.1), (8.6, 11.4, 1.2)):
        rod((x, y, 0), (x, y, h), .38, CREAM), cap(x, y, h, .95, .9, tint(c, 1.2), dots=False)
    if L >= 2:
        mushroom(-7.6, 7.2, 4.6, 9.4, tint(c, 1.22), .8, (30, 78))
        mushroom(7.6, -8.6, 4.4, 5.0, shade(c, .9), .8, (10, 66))
    if L >= 3:
        mushroom(-7.2, -6.6, 6.0, 16.5, c, 1.0, (24, 66))
        with at(-7.2, -6.6, 0):
            pane(30, 3.3, 12.6, .9), pane(70, 3.3, 4.2, .9)


def oak(x, y, r, h, col, s=1.0, crown=None):
    """A hollow oak: a trunk with roots, boughs and a crown of clay leaves."""
    bark = '#8a5f3c'
    lathe([(0, 0), (r * 1.5, 0), (r * 1.12, h * .16), (r * .95, h * .5), (r * 1.1, h), (0, h)], bark, sub=1, pos=(x, y, 0))
    for a in (-10, 45, 100, 160, 215, 280):
        q, w = math.cos(math.radians(a)), math.sin(math.radians(a))
        tube([(x + r * q, y + r * w, 1.7 * s), (x + r * 1.5 * q, y + r * 1.5 * w, .7 * s), (x + r * 2.0 * q, y + r * 2.0 * w, .2)], r * .3, bark, taper=(1.1, .8, .3))
    for dx, dy, dz, k in crown or ((0, 0, 3.4, 1.0), (3.0, .6, 1.2, .74), (.4, 3.2, 1.0, .76), (-3.0, .4, 1.8, .8), (.2, -3.2, 1.8, .8), (2.2, 2.4, 3.0, .62), (-1.8, 2.4, 4.4, .6), (1.6, -2.0, 4.6, .6)):
        ball(x + dx * s, y + dy * s, h + dz * s, 3.9 * s * k, shade(col, 1.0 + .06 * ((dx * 3 + dy * 5) % 3 - 1)), seg=30)


def deck(x, y, z, r, rail=(0, 100)):
    lathe([(0, 0), (r, 0), (r, .55), (0, .55)], '#c08a58', pos=(x, y, z))
    for a in range(rail[0], rail[1] + 1, 20):
        q, w = math.cos(math.radians(a)), math.sin(math.radians(a))
        rod((x + r * .93 * q, y + r * .93 * w, z), (x + r * .93 * q, y + r * .93 * w, z + 1.9), .16, WOOD)
    tube([(x + r * .93 * math.cos(math.radians(a)), y + r * .93 * math.sin(math.radians(a)), z + 1.9) for a in range(rail[0], rail[1] + 1, 20)], .17, '#c08a58')


def g_b(L, c):  # Дуплистий гай: rooms in hollow oaks
    leaf = '#d29a34'
    oak(0, 0, 3.7, 9.6, leaf, 1.28)
    with at(0, 0, 0):
        door(22, 3.95, .1, 2.5, 4.4, shade(c, .8)), pane(74, 3.7, 4.0, 1.0)
    rod((7.6, 8.4, 0), (7.6, 8.4, 2.4), 1.5, '#b98a4e'), ring(7.6, 8.4, .6, 1.52, .16, '#6b4a2b'), ring(7.6, 8.4, 1.8, 1.52, .16, '#6b4a2b')
    pebbles(((10.8, 2.4, .7), (11.6, 0.8, .5))), grass(((-3.5, 11.4, 1.2),))
    if L >= 2:
        oak(-7.4, 7.6, 2.0, 7.4, shade(leaf, .9), .74)
        with at(-7.4, 7.6, 0):
            pane(48, 2.0, 3.8, .85)
        deck(0, 0, 7.4, 5.8, (-20, 110))
        for t in range(6):  # steps around the trunk
            with side(-52 + t * 14, 4.9, .9 + t * 1.15):
                box(0, 0, 0, 1.9, 1.5, .4, '#c08a58', .08)
    if L >= 3:
        oak(8.2, -8.0, 2.0, 9.4, tint(leaf, 1.1), .8)
        with at(8.2, -8.0, 0):
            pane(42, 2.0, 5.0, .85)
        with at(0, 0, 18.4):  # a lookout hut in the crown
            deck(1.2, 1.2, -1.4, 3.5, (-20, 110))
            lathe([(0, -1), (2.3, -1), (2.3, 3.0), (0, 3.0)], CREAM, pos=(.6, .6, 0))
            with at(.6, .6, 0):
                pane(45, 2.25, 1.4, .85)
            cone(.6, .6, 3.0, 3.2, 4.4, c, rows=3)
        for k in range(1, 6):  # a rope bridge
            t = k / 6
            with at(6.6 * t + 2.0 * (1 - t), -6.6 * t - 3.6 * (1 - t), 8.4 - 1.4 * math.sin(math.pi * t), rz=-35):
                box(0, 0, 0, .8, 2.0, .3, '#c08a58', .05)


def g_c(L, c):  # Кришталеві печери: halls between crystals
    hi, lo = tint(c, 1.34), tint(c, 1.1)
    for x, y, r, s in ((0, -1, 7.2, .74), (-4.5, 3.6, 5.0, .8), (3.8, -5.2, 4.8, .7)):  # the rock
        clay.stone(x, y, 1.2, r, '#9a8fa3', s=(1, 1, s), seed=x + 2, kind='clay')
    with at(0, -1, 0):
        with at(-.2, 0, 0):
            door(16, 7.1, 0, 3.0, 4.6, '#5a3f7a')
        pane(66, 6.9, 2.8, 1.0)
    crystal(-1.6, -2.2, 4.0, 2.0, 9.0, hi, 6, 20), crystal(1.4, 2.0, 4.0, 1.35, 5.2, lo, 22, 70), crystal(2.8, -2.8, 3.6, 1.2, 4.6, tint(c, 1.5), 24, -30)
    crystal(8.6, 8.4, 0, .9, 3.2, hi, 12, 30), crystal(10.2, 7.4, 0, .65, 2.0, lo, 24, -20), pebbles(((11.4, -.4, .7), (9.4, 10.8, .6)), '#9a8fa3')
    if L >= 2:
        crystal(-7.8, 5.4, 2.0, 2.2, 13.0, tint(c, 1.25), 8, 110), crystal(-5.2, 8.4, 1.0, 1.4, 7.4, tint(c, 1.5), 18, 70), crystal(-9.6, 9.2, 0, 1.1, 5.0, hi, 20, 120)
        for y in (-1.0, 1.0):  # a cart of stones on its rails
            rod((13.2, 3.4 + y, .2), (6.6, 3.4 + y, .2), .2, '#6b6f76')
        box(10.4, 3.4, .7, 3.0, 2.6, 1.7, '#8a5a34', .2)
        for x, y, h in ((9.7, 3.0, 1.6), (10.8, 3.9, 1.4), (11.1, 2.8, 1.8)):
            crystal(x, y, 1.9, .5, h, hi, 14, x * 40)
        for sx in (-1, 1):
            rod((10.4 + sx, 4.8, .55), (10.4 + sx, 5.0, .55), .55, DARK)
    if L >= 3:
        crystal(-5.0, -5.6, 3.0, 3.6, 22.5, hi, 3, 40), crystal(-8.8, -1.6, 2.0, 2.0, 14.5, lo, 10, 150), crystal(-.8, -8.6, 2.0, 2.1, 14.0, tint(c, 1.42), 9, -60)
        with at(-5.0, -5.6, 0):
            for a, z in ((22, 13.0), (68, 9.6), (68, 16.0)):
                pane(a, 3.45, z, .8)


def g_d(L, c):  # Драконяче урвище: ovens and forges the dragons keep warm
    lathe([(0, 0), (6.4, 0), (6.1, 5.2), (0, 5.2)], STONE, pos=(1, 1, 0))
    for k in range(3):  # stone courses
        ring(1, 1, 1.3 + 1.5 * k, 6.28 - .08 * k, .1, shade(STONE, .85))
    lathe([(6.9, 5.0), (6.8, 5.6), (5.6, 8.2), (3.4, 10.0), (0, 10.6)], c, sub=1, pos=(1, 1, 0))
    for k, z in ((6.55, 6.4), (5.35, 8.35)):
        ring(1, 1, z, k, .16, tint(c, 1.3))
    with at(1, 1, 0):
        door(20, 6.2, 0, 2.8, 4.2), pane(70, 6.1, 2.9, 1.05)
    rod((-1.6, -1.6, 8.6), (-1.6, -1.6, 13.0), 1.15, shade(STONE, .85)), ring(-1.6, -1.6, 12.9, 1.2, .3, shade(STONE, .7)), smoke(-1.6, -1.6, 14.4, .9)
    for k, (x, y) in enumerate(((9.8, 9.2), (11.2, 8.0), (10.0, 10.8))):
        ball(x, y, .7, .8, '#d99a4e', s=(1.2, .8, .75), rot=(0, 0, 40 * k), seg=20)
    if L >= 2:
        tower(-8.4, 7.8, 3.3, 10.0, c, 5.6, STONE, ((30, .55), (76, .7)))
        lathe([(0, 0), (2.9, 0), (2.6, 2.6), (1.4, 3.6), (0, 3.6)], shade(STONE, .85), sub=1, pos=(8.6, -8.0, 0))
        with at(8.6, -8.0, 0):
            with side(30, 2.35, 1.2):
                ball(0, 0, 0, 1.0, '#ff9a3c', 'glow', s=(.6, 1, .9), seg=20)
    if L >= 3:
        lathe([(0, 0), (5.0, 0), (4.4, 6), (4.6, 14.5), (5.6, 15.4), (5.6, 16.4), (0, 16.4)], STONE, pos=(-7.4, -7.0, 0))
        with at(-7.4, -7.0, 0):
            pane(24, 4.5, 8.4, 1.0), pane(68, 4.5, 11.6, 1.0)
            for a in range(0, 360, 30):  # battlements
                with side(a, 5.1, 16.3):
                    box(0, 0, 0, 1.0, 1.5, 1.3, shade(STONE, 1.05), .15)
        with at(-7.4, -7.0, 17.2, 1.0):
            dragon('#3f9d78')


def cottage(x, y, z, w, d, h, c, rh=4.0, wall=CREAM, rz=0):
    """A gabled hut; its door is on the +x end wall under the gable, a window on +y."""
    with at(x, y, z, rz=rz):
        box(0, 0, 0, w, d, h, wall, .3)
        with at(rz=90):
            moved(slab([(-d / 2, h - .1), (d / 2, h - .1), (0, h + rh)], w - .1, wall, bevel=.1), -(w - .1) / 2)
        for sy in (-1, 1):
            sheet([[(sx * (w / 2 + .8), sy * d / 2 * t, h + rh * (1 - t) + .3) for t in (0, .6, 1.25)] for sx in (-1, 0, 1)], c, .6)
        door(0, w / 2, 0, min(2.2, d * .34), min(3.8, h * .72))
        pane(90, d / 2, h * .55, min(1.0, w * .16))


def g_e(L, c):  # Хмарна гавань: sheds and berths on tame clouds
    for x, y, s in ((1, 1, 2.1), (6.4, 5.4, 1.25), (-3.8, 6.2, 1.3), (5.8, -4.6, 1.3)):
        cloudlet(x, y, 1.6 * s ** .5, s, '#f4f7fb')
    cottage(.6, .6, 4.6, 8.0, 6.6, 5.0, c, 4.2)
    rod((9.6, 9.6, 0), (9.6, 9.6, 5.6), .3, WOOD), ball(9.6, 9.6, 6.1, .85, LIT, 'glow', seg=20)
    for k in range(4):  # steps of cloud up to the door
        ball(12.2 - k * 1.7, .6, .5 + k * .95, 1.15, '#ffffff', s=(1, 1.3, .62), seg=22)
    if L >= 2:
        for x, y, s in ((-8.2, 7.8, 1.5), (-9.6, 5.0, 1.1)):
            cloudlet(x, y, 7.6, s, '#f4f7fb')
        for x, y in ((-9.6, 6.6), (-6.6, 9.4)):
            rod((x, y, 0), (x, y, 7.6), .4, WOOD)
        cottage(-8.4, 7.6, 9.2, 5.0, 4.6, 3.6, tint(c, 1.25), 3.0)
        for k in range(6):  # the rain shop's rain
            rod((7.8 + (k % 3) * 1.3, -9.4 + (k // 3) * 1.8, 2.0 + k % 2), (7.8 + (k % 3) * 1.3, -9.4 + (k // 3) * 1.8, 3.2 + k % 2), .18, '#6fb4d8', .04)
        cloudlet(9.0, -8.6, 6.4, 1.15, '#cfdbe8')
    if L >= 3:
        rod((-7.0, -7.4, 0), (-7.0, -7.4, 16.0), .7, WOOD), deck(-7.0, -7.4, 9.0, 3.6, (-20, 110)), deck(-7.0, -7.4, 15.2, 2.2, (-20, 110))
        for z in range(1, 9):
            rod((-6.4, -6.2, z * 1.05), (-5.8, -6.8, z * 1.05), .14, '#c08a58')
        balloon_ship(-3.6, -3.6, 17.2, c, 1.12), rod((-6.4, -6.6, 16.8), (-4.0, -4.0, 18.4), .1, DARK)


def g_f(L, c):  # Зоряні шпилі: towers that touch the stars
    tower(1, 1, 4.2, 11.5, c, 10.4, '#efe6f2', ((70, .34), (24, .66), (72, .76)), gate=22)
    star(1, 1, 24.6, 1.7), grass(((10.6, 6.8, 1.1), (4.6, 11.4, 1.2)), '#8fa87a'), pebbles(((11.0, 1.4, .7),))
    if L >= 2:
        tower(-8.2, 8.0, 2.9, 14.5, tint(c, 1.15), 8.6, '#efe6f2', ((36, .4), (62, .75)))
        tower(8.4, -8.2, 2.9, 8.6, shade(c, .88), 7.6, '#efe6f2', ((24, .55), (66, .4)))
        for t in range(1, 6):  # a bridge between the towers
            k = t / 6
            with at(-6.4 * (1 - k) - 2.6 * k, 6.2 * (1 - k) + 3.2 * k, 8.6 + .9 * math.sin(math.pi * k), rz=-40):
                box(0, 0, 0, 1.3, 2.0, .5, shade(STONE, 1.05), .1)
    if L >= 3:
        tower(-6.4, -6.2, 4.6, 19.0, c, 12.0, '#f4ecf6', ((24, .5), (68, .62), (30, .82), (66, .34)))
        with at(-6.4, -6.2, 25.0, rx=14, ry=-16):  # a ring of little moons around the roof
            ring(0, 0, 0, 5.8, .24, GOLD, 'metal')
            for a in (5, 60, 118, 200, 290):
                ball(5.8 * math.cos(math.radians(a)), 5.8 * math.sin(math.radians(a)), 0, .8, LIT, 'glow', seg=18)
        with at(-6.4, -6.2, 34.0, rz=135):
            crescent(2.0, .6)


# ---- infrastructure ----

def snail(c, asleep=False, coach=True):
    """A snail with a coach on its shell, nose along +x, about 20 long."""
    body, shell = '#c9a06a', '#c8703f'
    neck = [(8.6, 0, 2.0), (10.6, 0, 1.9)] if asleep else [(8.6, 0, 3.4), (9.6, 0, 6.6)]
    tube([(-9.5, 0, .7), (-6, 0, 1.3), (0, 0, 1.6), (5, 0, 1.7)] + neck, 1.75, body, taper=(.3, .9, 1.15, 1.1, .95, 1.0))
    hx, hz = (11.0, 2.0) if asleep else (9.8, 7.4)
    ball(hx, 0, hz, 1.95, body)
    for sy in (-1, 1):
        top = (hx + 1.6, sy * 2.0, hz + 1.9) if asleep else (hx + .9, sy * 1.55, hz + 4.6)
        tube([(hx, sy * .8, hz + 1.2), (hx + (.8 if asleep else .4), sy * 1.4, hz + (2.2 if asleep else 3.0)), top], .28, body)
        ball(*top, .62, body if asleep else WHITE, seg=20)
        if asleep:
            tube([(top[0] - .4, top[1] + sy * .52, top[2] + .05), (top[0], top[1] + sy * .64, top[2] - .16), (top[0] + .4, top[1] + sy * .52, top[2] + .05)], .1, DARK)
        else:
            ball(top[0] + .45, top[1] + sy * .1, top[2] + .05, .33, DARK, 'gloss', seg=14)
    tube([(hx + 1.6, -.75, hz - .6), (hx + 1.95, 0, hz - .9), (hx + 1.6, .75, hz - .6)], .13, '#8a4a3c')
    ball(-1.4, 0, 7.6, 5.6, shell, s=(1, .62, 1))
    for sy in (-1, 1):
        tube([(-1.4 + (.5 + .118 * i) * math.cos(i * .42 + .4), sy * (3.55 - .0021 * i * i), 7.6 + (.5 + .118 * i) * math.sin(i * .42 + .4)) for i in range(40)],
             .42, tint(shell, 1.35), taper=[.6 + .012 * i for i in range(40)])
    if not coach:
        return
    box(-1.4, 0, 12.4, 7.2, 5.6, .6, '#7a4a2a', .15), box(-1.4, 0, 13.0, 5.8, 4.6, 3.8, CREAM, .25)
    lathe([(0, 2.4), (1.6, 2.1), (4.4, .4), (4.5, 0), (0, 0)], c, seg=4, a0=45, a1=405, s=(1.05, .84, 1), pos=(-1.4, 0, 16.8))
    for sy in (-1, 1):
        for x in (-3.0, .2):
            rod((x, sy * 2.2, 15.0), (x, sy * 2.45, 15.0), .85, LIT, kind='glow'), ring(x, sy * 2.45, 15.0, .85, .18, WOOD, rot=(90, 0, 0))
    rod((1.4, 0, 15.0), (1.7, 0, 15.0), .85, LIT, kind='glow'), ring(1.7, 0, 15.0, .85, .18, WOOD, rot=(0, 90, 0))


def i_snail(c):  # Равликобус: a snail that carries a coach
    with at(-.5, 1.2, 0, 1.12):
        snail(c)
    rod((4.0, 11.4, 0), (4.0, 11.4, 6.0), .25, WOOD), box(4.0, 11.4, 5.0, 2.8, .5, 1.8, c, .15), box(4.0, 11.7, 5.6, 1.8, .2, .3, CREAM, .03)
    grass(((11.4, 9.6, 1.0), (-10.8, 9.8, 1.2)))


def i_spring(c):  # Сяйне джерело: light that wells up from the rock
    glow, rock = '#7fe6d8', '#8f8a94'
    for r, z in ((11.2, 0), (7.4, 2.8), (4.0, 5.8)):
        lathe([(0, 0), (r * 1.04, 0), (r * 1.06, 2.2), (r * .98, 3.0), (r * .86, 3.0), (r * .82, 2.4), (0, 2.4)], shade(rock, 1 + z * .02), pos=(0, 0, z), sub=0)
        lathe([(0, 2.62), (r * .85, 2.62)], glow, 'glow', pos=(0, 0, z))
    for r, z0, z1 in ((7.5, 5.5, 2.9), (4.1, 8.5, 5.7)):
        for a in (10, 45, 82):
            q, w = math.cos(math.radians(a)), math.sin(math.radians(a))
            tube([(r * .86 * q, r * .86 * w, z0), (r * 1.08 * q, r * 1.08 * w, z0 + .1), (r * 1.18 * q, r * 1.18 * w, (z0 + z1) / 2), (r * 1.2 * q, r * 1.2 * w, z1)], .62, '#a6f2e6', 'glow', taper=(.7, 1, 1, .9))
    tube([(0, 0, 8.2), (0, 0, 12.4)], .8, '#c6f8ee', 'glow', taper=(1.1, .6))
    for a in (20, 92, 164, 236, 308):
        q, w = math.cos(math.radians(a)), math.sin(math.radians(a))
        tube([(0, 0, 12.0), (1.2 * q, 1.2 * w, 13.8), (2.8 * q, 2.8 * w, 12.8), (3.2 * q, 3.2 * w, 9.4)], .34, '#c6f8ee', 'glow', taper=(1.1, 1, .8, .4))
    for x, y, z, r in ((5, -5, 15, .4), (-4, 5, 17, .5), (2, 3, 19.5, .35), (-2, -3, 18, .3)):
        ball(x, y, z, r, '#eafff8', 'glow', seg=14)
    grass(((12.4, 11.4, .9), (-12.2, 9.6, 1.1)))
    for a, h in ((130, 5.0), (150, 3.4), (-45, 4.4), (-62, 3.0)):
        crystal(11.0 * math.cos(math.radians(a)), 11.0 * math.sin(math.radians(a)), 1.8, 1.0, h, '#5fb8b0', 10, a)


def i_harp(c):  # Вітрова арфа: a harp the wind plays; the strings run mills below
    lathe([(0, 0), (9.6, 0), (9.2, 1.4), (0, 1.4)], shade(STONE, .95), s=(.62, 1.1, 1)), lathe([(0, 1.3), (7.6, 1.3), (7.2, 2.5), (0, 2.5)], STONE, s=(.6, 1.1, 1))
    with at(0, 0, 2.2, 1.0, rz=0):  # the frame stands in the y-z plane, its face to the lower left
        tube([(0, -7.0, 0), (0, -7.4, 9), (0, -6.8, 18), (0, -5.4, 21.6), (0, -3.4, 22.4), (0, -2.6, 20.8), (0, -4.0, 20.0)], .95, GOLD, 'metal', taper=(1.3, 1, 1, .9, .7, .55, .3))
        tube([(0, -6.6, 17.4), (0, -3.0, 18.4), (0, 1.0, 16.0), (0, 4.6, 14.2), (0, 7.4, 15.0)], .85, GOLD, 'metal', taper=(1, 1, 1, .95, .6))
        tube([(0, 7.0, 14.6), (0, 4.0, 8.0), (0, -.5, 2.8), (0, -6.4, .4)], 1.35, '#a8703f', taper=(.8, 1, 1.15, 1.2))
        for k in range(8):
            y = -5.2 + k * 1.45
            top = 17.7 if k < 2 else 18.0 - (k - 1) * .62
            low = .9 + max(0, (y + 5.2)) ** 1.32 * .36
            rod((0, y, low), (0, y, top), .13, '#eaf7ff', kind='glow')
    for y, z, s in ((-9.6, 17, 1.0), (9.4, 21, .8)):
        for k in range(2):
            tube([(1.5, y - 3 * s + 1.0 * i * s, z + k * 1.8 * s + .5 * math.sin(i * 1.3)) for i in range(7)] + [(1.5, y + 3.4 * s, z + k * 1.8 * s + 1.2 * s)], .26, '#eef6fa', taper=(.2, .7, 1, 1, 1, 1, .8, .3))
    with at(9.0, 6.4, 0):
        cottage(0, 0, 0, 5.2, 4.6, 3.6, c, 3.0)
    grass(((10.4, -8.6, 1.2), (-6.4, 11.6, 1.2)))


def i_post(c):  # Світляча пошта: a lamp full of fireflies that carry letters
    lathe([(0, 0), (6.4, 0), (6.0, 1.4), (0, 1.4)], shade(STONE, .95)), lathe([(0, 1.3), (4.4, 1.3), (3.6, 9.6), (4.0, 10.4), (0, 10.4)], CREAM)
    door(18, 4.3, 1.3, 2.2, 3.8), pane(68, 4.0, 5.8, .95)
    lathe([(0, 10.3), (5.4, 10.3), (5.6, 11.2), (0, 11.2)], c)
    lathe([(0, 11.2), (3.6, 11.2), (4.6, 13.2), (4.6, 16.4), (3.4, 18.6), (0, 18.6)], '#ffe7a6', 'glow', sub=1)
    for a in range(15, 360, 60):
        q, w = math.cos(math.radians(a)), math.sin(math.radians(a))
        tube([(3.9 * q, 3.9 * w, 11.0), (5.0 * q, 5.0 * w, 13.4), (5.0 * q, 5.0 * w, 16.4), (3.6 * q, 3.6 * w, 18.8)], .28, c)
    cone(0, 0, 18.6, 4.9, 4.4, c, rows=3)
    for x, y, z, rz in ((8.6, 6.0, 13.6, 20), (3.0, 10.2, 18.0, 70), (9.6, -4.0, 18.4, 0)):
        firefly(x, y, z, 1.0, rz, letter=True)
    rod((9.6, 9.4, 0), (9.6, 9.4, 2.8), .4, WOOD), box(9.6, 9.4, 2.8, 2.6, 2.4, 2.4, '#c8553d', .3), box(10.95, 9.4, 4.1, .2, 1.5, .35, DARK, .05)
    grass(((-4.5, 11.0, 1.2), (11.6, -8.6, 1.0)))


def firefly(x, y, z, s=1.0, rz=0, letter=False):
    """Flies along +x."""
    with at(x, y, z, s, rz=rz):
        ball(-1.0, 0, 0, .95, '#ffe07a', 'glow', s=(1.25, 1, 1), seg=24), ball(.45, 0, .1, .72, '#6b4a2b', seg=22), ball(1.2, 0, .3, .62, '#8a5f3c', seg=22)
        for sy in (-1, 1):
            ball(1.55, sy * .35, .5, .17, DARK, 'gloss', seg=12), tube([(1.4, sy * .2, .8), (1.8, sy * .4, 1.5), (2.2, sy * .5, 1.6)], .06, DARK)
            ball(-.1, sy * .95, 1.0, .95, '#eaf4fa', s=(.75, 1.15, .14), rot=(sy * 32, 0, sy * 20), seg=22)
        if letter:
            box(.2, 0, -2.0, .22, 2.0, 1.3, WHITE, .05), ball(.35, 0, -1.4, .28, '#c8553d', s=(.5, 1, 1), seg=14), rod((.2, 0, -.8), (.2, 0, -.3), .06, DARK)


GROUPS = {'A': g_a, 'B': g_b, 'C': g_c, 'D': g_d, 'E': g_e, 'F': g_f}
INFRAS = {'snail': i_snail, 'spring': i_spring, 'harp': i_harp, 'post': i_post}
