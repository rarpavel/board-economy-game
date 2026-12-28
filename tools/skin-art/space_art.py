"""Art of the space skin «Далека колонія» (docs/product/space-skin.md): a quiet settlement on a plateau adrift among the
stars. Our own world: no ship, robot, helmet or planet of any film, book or game. The kit is clay.py, the style is
«Blender: глина» of the other two skins.

Buildings are modelled in Blender's axes on the 28 x 28 plot of render.py: the camera looks from (+x, +y, +z), so the
picture's left is +x, its right is +y and tall things stand at the back (-x, -y).
"""
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clay import (CREAM, DARK, GOLD, GREY, SKIN, WOOD, at, ball, box, circle_pts, hair_cap, head, lathe, light, ring, rod, shade,  # noqa: E402
                  sheet, slab, stone, tube)
import props  # noqa: E402
from props import (bucket, cloud, coins, crowd, envelope, firework, garland, gavel, ground, hammer, mound, paper, person, planks,  # noqa: E402
                   sky, sun, unshaded)

GROUP_COLOURS = {'A': '#0f6b57', 'B': '#875a00', 'C': '#8f2f7d', 'D': '#a83f24', 'E': '#1f5c9e', 'F': '#5a3fa6'}
INFRA = '#4a4f66'  # the infrastructures' rim
HULL, HULL2, PANEL, GLASS, ICE = '#fbf3ea', '#e6dbe6', '#c9bfd6', '#a9dbe2', '#bfe6f2'
LILAC, ROCK, LEAF, SPROUT = '#cbb9dd', '#a58fb8', '#5fae8c', '#8fcf9a'
LAMP, GLOW, PINK = '#ffd98a', '#7ff0d8', '#f29ac0'


# ---- small parts ----

def facing(x, y, r, deg):
    """A point on a round wall and the turn that sets a part's -y side outwards there; 45 looks at the camera."""
    a = math.radians(deg)
    return x + r * math.cos(a), y + r * math.sin(a), deg + 90


def porthole(x, y, z, r, deg, size=.9, lit=False):
    px, py, rz = facing(x, y, r, deg)
    with at(px, py, z, rz=rz):
        ring(0, 0, 0, size, min(.24, size * .28), HULL2, rot=(90, 0, 0))
        ball(0, .05, 0, size, LAMP if lit else GLASS, 'glow' if lit else 'gloss', s=(1, .22, 1), seg=24)


def hatch(x, y, r, deg, col, h=4.2, w=2.6):
    """A rounded door with a step."""
    px, py, rz = facing(x, y, r, deg)
    with at(px, py, 0, rz=rz):
        slab([(-w / 2, 0)] + [(w / 2 * math.cos(math.radians(a)), h - w / 2 + w / 2 * math.sin(math.radians(a))) for a in range(180, -1, -20)] + [(w / 2, 0)],
             -.45, col, bevel=.1)
        box(0, -.9, 0, w + 1, 1.6, .4, PANEL, .1)


def pod(x, y, r, h, roof, dome=.75, wall=HULL, lit=False, doors=True, holes=(5, 85)):
    """A round cabin: a cream wall with a band, a domed roof, a door to the camera and portholes."""
    lathe([(0, 0), (r + .35, 0), (r + .35, .8), (r, 1.0), (r, h), (0, h)], wall, pos=(x, y, 0))
    lathe([(r + .1, h - .9), (r + .3, h - .6), (r + .3, h), (r + .1, h + .1)], roof, pos=(x, y, 0))
    lathe([(r * math.cos(math.radians(a)), h + r * dome * math.sin(math.radians(a))) for a in range(0, 91, 9)], roof, pos=(x, y, 0), sub=1)
    if doors:
        hatch(x, y, r, 45, shade(roof, .8), min(4.4, h * .75))
    for a in holes:
        porthole(x, y, h * .55, r, a, min(1.0, h * .17), lit)


def antenna(x, y, z, h, col=GOLD):
    rod((x, y, z), (x, y, z + h), .16, GREY, .08), ball(x, y, z + h, .42, col, 'glow', seg=16)


def dish(x, y, z, r, col=HULL, rz=45, tilt=50, stem=0.0):
    """A radio dish turned to the camera and the sky."""
    if stem:
        rod((x, y, z - stem), (x, y, z), .22 * r, PANEL, .14 * r)
    with at(x, y, z, r, rz=rz + 90, rx=tilt):
        lathe([(0, 0), (.35, .04), (.7, .18), (1, .42)], col, solid=.09, sub=1)
        for k in range(3):
            a = math.radians(90 + 120 * k)
            rod((.8 * math.cos(a), .8 * math.sin(a), .3), (0, 0, .95), .03, GREY)
        ball(0, 0, .95, .13, GOLD, seg=16)


def crystal(x, y, h, r, col, lean=0, rz=0, z=0, kind='amber'):
    with at(x, y, z, rz=rz):
        with at(0, 0, 0, ry=lean):
            lathe([(0, 0), (r * .8, 0), (r, h * .55), (0, h)], col, kind, seg=6)
            for ob in _last(1):
                for p in ob.data.polygons:
                    p.use_smooth = False


def _last(n):
    import bpy
    return list(bpy.context.collection.objects)[-n:]


def mushroom(x, y, h, r, cap, z=0, lean=0, glow=True):
    with at(x, y, z, ry=lean):
        tube([(0, 0, 0), (r * .1, 0, h * .5), (0, 0, h)], r * .26, '#f6ead8', taper=(1.3, .9, 1))
        lathe([(0, h + r * .72), (r * .45, h + r * .62), (r * .86, h + r * .25), (r, h - r * .1), (r * .8, h - r * .16), (0, h)], cap, sub=1)
        for a, t, q in ((60, .45, .17), (5, .62, .13), (105, .66, .14), (40, .86, .1), (75, .88, .1), (150, .5, .12), (-40, .5, .12)):
            b = math.radians(a)
            ball(r * t * math.cos(b), r * t * math.sin(b), h + r * (.7 - .62 * t * t), r * q, GLOW if glow else CREAM, 'glow' if glow else 'clay', s=(1, 1, .5), seg=14)


def sprout(x, y, s=1.0, col=LEAF, z=0):
    for k in range(5):
        a = k * math.tau / 5
        tube([(x, y, z), (x + .5 * s * math.cos(a), y + .5 * s * math.sin(a), z + 1.1 * s), (x + 1.2 * s * math.cos(a), y + 1.2 * s * math.sin(a), z + 1.3 * s)], .24 * s,
             col if k % 2 else SPROUT, taper=(.7, 1.1, .3))


def rocks(places, col=ROCK):
    for i, (x, y, r) in enumerate(places):
        stone(x, y, r * .4, r, col, s=(1.1, 1, .8), seed=i, kind='clay')


def lamp(x, y, h=5.4):
    rod((x, y, 0), (x, y, h), .2, '#6a6480'), ball(x, y, h + .5, .8, LAMP, 'glow', seg=20)


def rover(x, y, rz, col, s=1.0):
    """A little six-wheeled buggy with a bubble cabin."""
    with at(x, y, 0, s, rz=rz):
        for sx in (-1.9, 0, 1.9):
            for sy in (-1.35, 1.35):
                rod((sx, sy - .35, .8), (sx, sy + .35, .8), .8, '#4d4860', bevel=.2), rod((sx, sy - .42, .8), (sx, sy + .42, .8), .35, PANEL)
        box(0, 0, 1.0, 5.4, 2.2, 1.1, HULL, .3), box(0, 0, 1.9, 5.0, 2.3, .35, col, .12)
        ball(1.0, 0, 2.3, 1.25, GLASS, 'gloss', s=(1.1, .85, 1.0)), box(-1.5, 0, 2.2, 1.6, 1.7, .8, col, .2)
        antenna(-2.2, -.7, 2.2, 2.2)


def robot(x, y, rz, col, s=1.0, z=0, wave=True):
    """The colony's helper: an egg body on one wheel with a lamp face."""
    with at(x, y, z, s, rz=rz):
        rod((0, -.35, .7), (0, .35, .7), .7, '#4d4860', bevel=.2)
        lathe([(0, .9), (.9, 1.0), (1.35, 1.9), (1.2, 2.9), (0, 3.3)], HULL, sub=1), ring(0, 0, 1.75, 1.32, .14, col)
        rod((0, 0, 3.2), (0, 0, 3.6), .3, GREY)
        box(0, 0, 3.5, 2.5, 1.8, 1.7, col, .55), box(0, -.85, 3.8, 1.9, .25, 1.05, '#2f2b45', .3)
        for sx in (-1, 1):
            ball(sx * .45, -1.0, 4.35, .23, GLOW, 'glow', s=(1, .5, 1.25), seg=16)
        antenna(.5, 0, 5.1, .9)
        tube([(-1.2, 0, 2.5), (-2.0, -.3, 1.9), (-1.9, -.8, 1.3)], .24, GREY), ball(-1.9, -.85, 1.2, .4, col, seg=16)
        hand = (2.2, -.4, 3.9) if wave else (1.9, -.8, 1.3)
        tube([(1.2, 0, 2.5), (2.0, -.2, 2.6 if wave else 1.9), hand], .24, GREY), ball(*hand, .4, col, seg=16)


# ---- the six groups, levels 1..3 ----

def hangar(x, y, w, d, col, rz=0):
    """A half-round hangar, its gate to the +x side."""
    with at(x, y, 0, rz=rz):
        with at(-d / 2, 0, 0, rz=90):
            n = w / 2
            slab([(-n, 0)] + [(n * math.cos(math.radians(a)), .9 + n * .95 * math.sin(math.radians(a))) for a in range(180, -1, -12)] + [(n, 0)], -d, HULL, bevel=.15)
            for k in range(4):
                y0 = -(.02 + k * (d - 1.2) / 3)
                with at(0, y0, 0):
                    slab([((n + .35) * math.cos(math.radians(a)), .9 + (n + .35) * .95 * math.sin(math.radians(a))) for a in range(180, -1, -12)]
                         + [((n - .1) * math.cos(math.radians(a)), .9 + (n - .1) * .95 * math.sin(math.radians(a))) for a in range(0, 181, 12)], -1.2 if k in (0, 3) else -(d / 3 - .9), col if k in (0, 3) else shade(col, 1.18), bevel=.1)
        g = w * .33
        with at(d / 2 + .1, 0, 0, rz=90):
            slab([(-g, 0)] + [(g * math.cos(math.radians(a)), .5 + g * 1.05 * math.sin(math.radians(a))) for a in range(180, -1, -15)] + [(g, 0)], -.4, '#5d5878', bevel=.08)
            for k in range(3):
                box(0, -.5, .8 + k * 1.1, 2 * g * .86, .2, .22, PANEL, .04)


def g_a(L, c):  # Пилова рівнина: гараж роверів, льодокопня, кисневий сад
    hangar(-1, 1.5, 11, 10, c)
    rover(8.6, 6.4, 62, c, .95), rocks([(11.5, -6, 1.2), (12, 11.6, .8)])
    if L >= 2:  # the drill over its ice
        with at(-1.5, -9.6, 0):
            for a in (30, 150, 270):
                b = math.radians(a)
                rod((3.1 * math.cos(b), 3.1 * math.sin(b), 0), (.5 * math.cos(b), .5 * math.sin(b), 12.5), .42, c)
            rod((0, 0, 1.2), (0, 0, 11.6), .5, GREY, kind='metal'), box(0, 0, 11.6, 2.4, 2.4, 1.6, HULL, .3), lathe([(0, 0), (1.1, 1.8), (0, 2.0)], GOLD, 'metal')
            ring(0, 0, 6, 1.95, .22, HULL2)
        for x, y, z, s in ((5.2, -9.8, 0, 2.7), (7.6, -7.2, 0, 2.1), (5.6, -9.4, 2.6, 1.8)):
            box(x, y, z, s, s, s, ICE, .25, 'gloss', rot=(0, 0, 18 * x))
    if L >= 3:  # oxygen cylinders with plants
        for x, y, h in ((-10.6, -10.4, 15), (-10.8, -4.6, 11.5)):
            lathe([(0, 0), (2.7, 0), (2.7, 1.2), (0, 1.2)], c, pos=(x, y, 0))
            lathe([(0, 1.2), (2.3, 1.2), (2.3, h), (0, h)], '#b9e8d4', 'gloss', pos=(x, y, 0))
            for k in range(int(h // 2.6)):
                a = math.radians(45 + (28 if k % 2 else -28))
                ball(x + 1.75 * math.cos(a), y + 1.75 * math.sin(a), 2.8 + k * 2.4, 1.05, LEAF if k % 2 else '#79bd86', seg=20)
            ring(x, y, h * .5, 2.35, .26, HULL), lathe([(2.7, 0), (2.7, .8), (2.1, 1.9), (0, 2.5)], c, pos=(x, y, h), sub=1), lathe([(0, 0), (2.7, 0)], c, pos=(x, y, h))
            antenna(x, y, h + 2.3, 2)


def g_b(L, c):  # Сади під склом: грибна ферма, ставок-світляк, зоряна пекарня
    pod(-1.5, 2.5, 5.0, 4.0, '#c4ecd6', .95, doors=False)
    hatch(-1.5, 2.5, 5.0, 45, c, 3.8), ring(-1.5, 2.5, 4.1, 5.1, .42, c)
    for a in range(0, 180, 36):  # the greenhouse's ribs
        b = math.radians(a + 9)
        tube([(-1.5 + 5.05 * math.cos(t) * math.cos(b), 2.5 + 5.05 * math.cos(t) * math.sin(b), 4.0 + 4.8 * math.sin(t)) for t in [math.pi * k / 10 for k in range(11)]], .26, c)
    ball(-1.5, 2.5, 8.9, .8, c)
    mushroom(8.3, 5.2, 4.2, 3.0, '#d9793c'), mushroom(10.4, 10.2, 2.4, 1.8, '#c95f86'), mushroom(5.6, 10.8, 1.8, 1.4, '#e0a23a')
    sprout(11.4, -1.2, 1.1)
    if L >= 2:  # the glowing pond under glass ribs
        with at(5.6, -8.2, 0):
            lathe([(3.4, 0), (4.6, 0), (4.6, 1.0), (3.8, 1.1), (3.6, .6)], LILAC), lathe([(0, .75), (3.8, .75)], GLOW, 'glow')
            for a in (20, 95, 170):
                b = math.radians(a)
                tube([(4.2 * math.cos(b), 4.2 * math.sin(b), .8), (3.4 * math.cos(b), 3.4 * math.sin(b), 5.2), (0, 0, 7.2), (-3.4 * math.cos(b), -3.4 * math.sin(b), 5.2), (-4.2 * math.cos(b), -4.2 * math.sin(b), .8)], .26, HULL)
            ball(0, 0, 7.3, .6, c)
            for x, y in ((1.2, 1.4), (-1.2, 1.6), (1.7, -1.0)):
                ball(x, y, .95, .85, LEAF, s=(1, 1, .3), seg=16)
    if L >= 3:  # the oven with a tall chimney, giant mushrooms behind it
        with at(-9, -8.2, 0):
            lathe([(0, 0), (4.4, 0), (4.4, 3.4), (4.1, 5.4), (3.0, 7.4), (0, 8.4)], '#e9c9a8', sub=1), ring(0, 0, 3.4, 4.45, .35, c)
            with at(*facing(0, 0, 4.2, 45)[:2], 0, rz=135):
                slab([(-1.9, 1.2), (1.9, 1.2)] + [(1.9 * math.cos(math.radians(a)), 2.9 + 1.5 * math.sin(math.radians(a))) for a in range(0, 181, 20)], -.5, '#ff9a3c', 'glow', bevel=.05)
            rod((-1.8, -1.8, 5), (-1.8, -1.8, 14.5), 1.15, c, .95), ring(-1.8, -1.8, 14.4, 1.05, .3, HULL)
            for k, r in enumerate((.8, 1.05, .75)):
                ball(-1.8 + .5 * k, -1.8 - .3 * k, 16.3 + 1.5 * k, r, '#ffffff', seg=20)
        mushroom(-10.2, 2.2, 9.5, 3.6, '#d9793c'), mushroom(-3.4, -11.0, 8.0, 2.6, '#c95f86')


def g_c(L, c):  # Кристальний каньйон: кристальня, лікарня роботів, метеоритна кузня
    with at(-1, 1.5, 0):  # an open workshop: a slab roof on posts over cut crystals
        box(0, 0, 0, 10.5, 12, .7, LILAC, .2)
        for x in (-4.4, 4.4):
            for y in (-5.1, 5.1):
                rod((x, y, .6), (x, y, 7.2), .42, HULL)
        box(-2.8, 0, .6, 4.0, 11, 6.4, HULL, .3)
        with at(0, 0, 7.0):
            lathe([(0, 2.6), (3.2, 2.2), (6.4, .9), (7.7, 0), (7.4, -.3), (0, -.3)], c, seg=4, a0=45, a1=405, s=(1, 1.1, 1))
        crystal(2.4, -2.6, 5.2, 1.5, '#e58bd0'), crystal(3.4, .2, 3.8, 1.2, '#b98bea', 10), crystal(2.2, 2.7, 4.6, 1.3, '#7fd6ea', -6)
    crystal(9.8, 9.4, 4.6, 1.3, '#e58bd0', 14), crystal(11.4, 7.6, 3.0, .9, '#b98bea', 22), crystal(8.4, 11.6, 2.8, .9, '#7fd6ea', -16)
    if L >= 2:  # the clinic and its first patient
        with at(4.6, -9.2, 0):
            box(0, 0, 0, 8.4, 7.0, 6.2, HULL, .5), box(0, 0, 6.0, 8.9, 7.5, .9, c, .3)
            with at(4.3, 1.2, 0, rz=90):
                slab([(-1.2, 0), (1.2, 0), (1.2, 3.2), (.7, 3.8), (-.7, 3.8), (-1.2, 3.2)], -.4, shade(c, .8), bevel=.1)
            porthole(0, -1.6, 3.6, 4.2, 0, .95, True)
            robot(0, 0, 135, c, 1.05, 6.8)
    if L >= 3:  # the smithy with a hot meteorite, a crystal spire at the back
        with at(-8.6, -8.4, 0):
            lathe([(0, 0), (4.9, 0), (4.5, 4.6), (3.9, 5.2), (0, 5.2)], ROCK, seg=9), ring(0, 0, 5.1, 4.0, .45, c)
            stone(0, 0, 6.6, 2.9, '#ff8f45', seed=3, kind='glow')
            for k, (a, r) in enumerate(((20, 1.0), (75, 1.2), (130, .9), (45, .8), (-10, .9))):
                b = math.radians(a)
                stone(2.2 * math.cos(b), 2.2 * math.sin(b), 6.9 + .9 * (k % 3), r, '#5e4f66', seed=k, kind='clay')
        crystal(-11.4, -1.6, 17, 2.3, '#e58bd0', -4), crystal(-11.8, 2.4, 10, 1.6, '#b98bea', -12), crystal(-2.8, -12.0, 12, 1.8, '#7fd6ea', 0)


def balloon(x, y, z0, z, r, col):
    rod((x, y, z0), (x, y, z), .07, DARK), ball(x, y, z + r, r, col, 'gloss', s=(.92, .92, 1.1), seg=28), lathe([(0, 0), (.4, 0), (0, .5)], col, pos=(x, y, z - .25))


def g_d(L, c):  # Невагоме містечко: кафе «Пір'їнка», стрибкопарк, сонні капсули
    pod(-1, 2, 5.2, 5.0, c, .34)
    for k in range(10):  # a striped awning around the kiosk
        a0, a1 = [math.radians(-27 + k * 14.4 + q) for q in (0, 14.4)]
        sheet([[(-1 + rr * math.cos(a), 2 + rr * math.sin(a), z) for rr, z in ((5.3, 5.0), (7.2, 3.9))] for a in (a0, (a0 + a1) / 2, a1)], '#f2b04a' if k % 2 else HULL, .25)
    with at(-1, 2, 8.6, 1.25, rx=-12, ry=14):  # the cup that will not stay down
        lathe([(0, 0), (1.3, .1), (1.9, 1.2), (2.0, 2.4)], HULL, solid=.22, sub=1), lathe([(0, 2.0), (1.9, 2.0)], '#8a5236', 'gloss')
        ring(2.3, .4, 1.3, .7, .2, HULL, rot=(90, 0, 10)), lathe([(0, -.9), (2.6, -.6), (2.9, -.35)], '#f2b04a', solid=.18)
    for x, y in ((9.8, 3.4), (4.4, 10.6)):
        lathe([(0, 2.2), (1.7, 2.2), (1.7, 2.5), (0, 2.5)], HULL, pos=(x, y, 0)), rod((x, y, 0), (x, y, 2.2), .22, GREY), ball(x + 1.6, y + 1.4, .75, .75, '#f2b04a', s=(1, 1, .9), seg=20)
    if L >= 2:  # trampolines
        for x, y, r, h, cc in ((6.4, -9.0, 4.1, 2.2, '#3f8fc0'), (11.4, -3.6, 2.2, 1.5, '#e58bd0')):
            lathe([(0, h), (r * .82, h)], '#4d4860'), ring(x, y, h, r * .92, r * .13, cc)
            _last(2)[0].location = (x, y, 0)
            for a in range(0, 360, 60):
                b = math.radians(a)
                rod((x + r * .9 * math.cos(b), y + r * .9 * math.sin(b), 0), (x + r * .9 * math.cos(b), y + r * .9 * math.sin(b), h), .22, GREY)
        balloon(1.2, -10.6, 0, 9.0, 1.7, '#f2b04a'), balloon(2.6, -12.2, 0, 11.6, 1.7, '#e58bd0'), balloon(.2, -12.6, 0, 7.0, 1.5, '#3f8fc0')
        ball(6.2, -9.2, 6.6, 1.2, '#f2b04a')
    if L >= 3:  # sleeping pods stacked on a stalk
        rod((-9.4, -7.8, 0), (-9.4, -7.8, 19), 1.0, PANEL, .8)
        for k, (a, z) in enumerate(((45, 4.6), (110, 9.0), (-20, 9.4), (45, 13.6), (45, 18.8))):
            b, q = math.radians(a), 0 if k == 4 else 2.6
            x, y = -9.4 + q * math.cos(b), -7.8 + q * math.sin(b)
            ball(x, y, z, 2.6, HULL if k % 2 == 0 else c, s=(1, 1, .92)), ring(x, y, z, 2.6, .24, c if k % 2 == 0 else HULL)
            porthole(x, y, z + .5, 2.45, 45, 1.05, True)
        antenna(-9.4, -7.8, 21, 2.4)


def g_e(L, c):  # Плато сигналів: планетарій, радіотарілка, музей комет
    lathe([(0, 0), (6.2, 0), (6.2, .8), (5.7, 1.0), (5.7, 4.8), (0, 4.8)], HULL, pos=(-1, 2, 0)), ring(-1, 2, 4.9, 5.8, .4, HULL2)
    ball(-1, 2, 4.9, 5.5, c, s=(1, 1, .92), seg=64), hatch(-1, 2, 5.7, 45, shade(c, .75), 3.9)
    porthole(-1, 2, 2.9, 5.7, 0, .85, True), porthole(-1, 2, 2.9, 5.7, 90, .85, True)
    for a, t, r in ((20, 40, .3), (48, 30, .42), (75, 52, .26), (100, 34, .3), (35, 62, .24), (60, 68, .34), (5, 60, .3), (-15, 44, .26), (45, 50, .2), (85, 74, .22)):
        b, q = math.radians(a), math.radians(t)
        ball(-1 + 5.5 * math.sin(q) * math.cos(b), 2 + 5.5 * math.sin(q) * math.sin(b), 4.9 + 5.06 * math.cos(q), r, '#ffe9a8', 'glow', seg=12)
    lamp(10.6, 9.8), rocks([(11.8, -1, 1.0), (4.6, 12, .8)])
    if L >= 2:  # the big dish
        with at(5.4, -8.6, 0):
            lathe([(0, 0), (3.0, 0), (2.6, 2.4), (0, 2.6)], PANEL, seg=8), rod((0, 0, 2), (0, 0, 6.2), 1.0, HULL, .8)
        dish(5.4, -8.6, 6.4, 5.2, HULL, 45, 44)
    if L >= 3:  # the museum: two decks and a comet over the roof
        with at(-8.6, -8.4, 0):
            box(0, 0, 0, 8.6, 8.6, 8.2, HULL, .5), box(0, 0, 8.0, 9.4, 9.4, .9, c, .3), box(-.6, -.6, 8.8, 6.0, 6.0, 5.0, HULL2, .5), box(-.6, -.6, 13.6, 6.8, 6.8, .8, c, .3)
            for z, w, n in ((3.0, 4.3, 3), (10.4, 2.4, 2)):
                for k in range(n):
                    q = (k - (n - 1) / 2) * 2.5
                    for rz, px, py in ((90, w, q), (180, q, w)):
                        with at(px, py, z, rz=rz):
                            box(0, -.02, 0, 1.3, .3, 2.6, LAMP if (k + int(z)) % 2 else GLASS, .1, 'glow' if (k + int(z)) % 2 else 'gloss')
            rod((-.6, -.6, 14), (-.6, -.6, 17.4), .25, GREY)
            ball(-.6, -.6, 18.8, 1.9, '#fff1c4', 'glow')
            for k, (dy, w) in enumerate(((0, 1.35), (.9, .8), (-.9, .8))):
                tube([(-.6, -.6 + dy, 18.8), (.7, -4.0 + dy * 1.4, 20.6), (.9, -8.0 + dy * 1.9, 23.2)], w, '#8fd0ee' if k else '#cfeefa', taper=(1, .7, .08))


def islet(x, y, z, r, tree=True):
    """A clod of garden that floats, held by a rope."""
    with at(x, y, z, r):
        lathe([(0, .16), (.8, .14), (1, 0), (.86, -.28), (.42, -.8), (0, -1.15)], ROCK, seg=11), lathe([(0, .32), (.7, .28), (1.02, .06), (.95, -.08), (0, 0)], '#8cc58a', sub=1)
        if tree:
            rod((0, 0, .2), (0, 0, .8), .1, '#8a5f6e'), ball(0, 0, 1.25, .55, '#e58bd0'), ball(.38, .1, 1.0, .36, '#f2b4dc'), ball(-.3, .3, .98, .34, '#d977bd')
        else:
            ball(.2, .2, .42, .3, LEAF, seg=20), ball(-.35, .1, .38, .24, SPROUT, seg=20), ball(.1, -.4, .38, .24, '#e58bd0', seg=20)
    rod((x, y, 0), (x, y, z - r), .09, '#6a6480')


def g_f(L, c):  # Тераси кільця: театр двох місяців, літаючі сади, вежа світанку
    lathe([(0, 0), (7.6, 0), (7.6, .9), (0, .9)], LILAC, pos=(0, 1.5, 0)), lathe([(0, .9), (6.2, .9), (6.2, 1.8), (0, 1.8)], HULL, pos=(-.6, .9, 0))
    with at(-1.6, 0, 1.7, rz=135):  # the stage shell opens to the camera
        for k in range(4):
            r = 6.4 - k * 1.25
            tube([(r * math.cos(math.radians(a)), 1.0 - k * -.55, r * 1.02 * math.sin(math.radians(a))) for a in range(0, 181, 15)], .72, (c, shade(c, 1.25), c, shade(c, 1.25))[k])
        slab([(5.9 * math.cos(math.radians(a)), 5.9 * math.sin(math.radians(a))) for a in range(0, 181, 12)], .5, shade(c, .7), bevel=.05)
        _last(1)[0].location.xy = (_last(1)[0].location.x - 2.2 * .7071, _last(1)[0].location.y - 2.2 * .7071)
        ball(-1.5, .6, 3.3, 1.5, '#ffe3a0', 'glow'), ball(1.8, .4, 2.0, .95, '#d9f2ff', 'glow')
    for x, y in ((9.2, 6.0), (6.0, 9.4), (10.6, 9.8)):
        box(x, y, 0, 1.6, 1.6, 1.1, '#f2b04a', .3, rot=(0, 0, 45))
    if L >= 2:
        islet(7.6, -8.4, 6.2, 3.7), islet(11.0, -2.6, 3.6, 1.9, False), islet(2.0, -11.6, 10.6, 2.3)
    if L >= 3:  # the tower with its ring
        with at(-9.2, -8.4, 0):
            lathe([(0, 0), (4.0, 0), (3.6, 1.4), (2.3, 6), (1.9, 12), (2.5, 17), (2.9, 18.6), (0, 18.6)], HULL, sub=1)
            for z, w in ((5, 2.7), (9, 2.25), (13, 2.15)):
                ring(0, 0, z, w, .3, c)
                porthole(0, 0, z + 1.8, w - .25, 45, .7, True)
            lathe([(2.9, 18.6), (3.1, 19.4), (2.4, 21.4), (0, 22.8)], c, sub=1), ring(0, 0, 19.6, 5.0, .5, '#f2b04a', rot=(16, -16, 0)), antenna(0, 0, 22.6, 2.4)


# ---- the four infrastructures ----

def infra_solar(c):  # Сонячне поле
    for x, y in ((-7, -7), (-7, 1), (1.6, -7), (1.6, 1)):
        rod((x, y, 0), (x, y, 3.6), .45, HULL)
        with at(x, y, 3.7, rz=135, rx=34):
            box(0, 0, 0, 8.0, 5.6, .5, HULL, .15), box(0, 0, .35, 7.4, 5.0, .3, '#2f4f9a', .05, 'gloss')
            for k in range(1, 4):
                box(-3.7 + k * 1.85, 0, .6, .16, 5.0, .1, '#9fc3ea', .02)
            box(0, 0, .6, 7.4, .16, .1, '#9fc3ea', .02)
    with at(9.4, 9.0, 0):
        box(0, 0, 0, 4.4, 4.4, 3.6, HULL, .4), box(0, 0, 3.4, 4.9, 4.9, .7, c, .2), ball(0, 0, 5.0, 1.0, '#ffcf5a', 'glow')


def infra_lift(c):  # Ліфт до зірок
    lathe([(0, 0), (8.4, 0), (7.4, 2.0), (4.6, 3.0), (4.0, 5.2), (0, 5.4)], HULL, sub=1), ring(0, 0, 2.2, 7.4, .42, c), ring(0, 0, 5.2, 4.0, .4, c)
    for a in (5, 45, 85):
        porthole(0, 0, 4.1, 4.2, a, .6, True)
    for a in (0, 120, 240):
        b = math.radians(a + 45)
        rod((3.3 * math.cos(b), 3.3 * math.sin(b), 4), (1.5 * math.cos(b), 1.5 * math.sin(b), 30), .26, GREY)
    rod((0, 0, 5), (0, 0, 36), .3, PANEL)
    lathe([(0, 12), (2.2, 12.3), (3.0, 14), (3.0, 17.4), (2.2, 19.2), (0, 19.6)], '#f2b04a', sub=1), ring(0, 0, 15.7, 3.05, .3, HULL)
    for a in (0, 45, 90):
        porthole(0, 0, 17.3, 2.75, a, .62, True), porthole(0, 0, 13.9, 2.8, a, .5)
    ring(0, 0, 29.6, 2.4, .5, c), box(10, 6.6, 0, 2.6, 2.6, 2.4, '#c98a5a', .2), box(8.6, 10, 0, 2.2, 2.2, 2.0, '#d9a06a', .2)


def infra_beacon(c):  # Небесний маяк
    lathe([(0, 0), (5.0, 0), (4.4, 1.6), (2.6, 2.4), (1.5, 11), (1.2, 21), (0, 21)], HULL, sub=1)
    for z, r in ((5.0, 2.55), (10.5, 1.8), (16, 1.55)):
        ring(0, 0, z, r, .5, c)
    lathe([(0, 21), (3.0, 21), (3.2, 21.7), (0, 21.8)], c), lathe([(0, 21.8), (1.9, 21.8), (1.9, 25), (0, 25)], '#ffd46a', 'glow')
    lathe([(2.8, 25), (2.9, 25.4), (1.4, 27.2), (0, 27.8)], c, sub=1), lathe([(0, 25), (2.8, 25)], c)
    ring(0, 0, 23.4, 5.4, .34, GOLD, 'metal', rot=(20, -20, 0)), ball(5.0, .4, 21.7, .7, PINK, 'glow', seg=20)
    pod(8.0, 6.4, 3.0, 3.4, c, .7, holes=()), rocks([(-9, 7, 1.4), (6.4, -9.4, 1.2)])


def drone(x, y, z, s, col, rz=45, parcel=True):
    with at(x, y, z, s, rz=rz + 90):
        ball(0, 0, 0, 1.6, HULL, s=(1.15, 1, .7)), box(0, -1.35, -.25, 1.5, .5, .6, '#2f2b45', .22), ball(-.32, -1.6, .08, .16, GLOW, 'glow', seg=12), ball(.32, -1.6, .08, .16, GLOW, 'glow', seg=12)
        for sx in (-1, 1):
            for sy in (-1, 1):
                rod((sx * .9, sy * .7, .3), (sx * 2.7, sy * 2.1, .7), .2, col), rod((sx * 2.7, sy * 2.1, .5), (sx * 2.7, sy * 2.1, 1.1), .25, GREY)
                ball(sx * 2.7, sy * 2.1, 1.15, 1.35, PANEL, s=(1, 1, .09), seg=24), ring(sx * 2.7, sy * 2.1, .95, 1.45, .13, col)
        if parcel:
            for sx in (-.7, .7):
                rod((sx, 0, -.8), (sx * .9, 0, -2.0), .07, DARK)
            box(0, 0, -3.9, 2.4, 2.2, 1.9, '#d9a06a', .12), box(0, 0, -3.95, .5, 2.3, 2.0, PINK, .05)


def infra_drone(c):  # Дронова пошта
    with at(-3, -3, 0):
        box(0, 0, 0, 12, 12, 5.6, HULL, .6), box(0, 0, 5.4, 12.8, 12.8, .9, c, .3), lathe([(0, 6.3), (4.6, 6.3), (4.6, 6.6), (0, 6.6)], '#f2b04a'), ring(0, 0, 6.6, 3.3, .22, HULL)
        for q in (-3.4, 3.4):
            for rz, px, py in ((90, 6.0, q), (180, q, 6.0)):
                with at(px, py, 0, rz=rz):
                    box(0, 0, 2.2, 2.2, .35, 1.8, LAMP if q > 0 else GLASS, .15, 'glow' if q > 0 else 'gloss')
        with at(6.05, 0, 0, rz=90):
            slab([(-1.4, 0), (1.4, 0), (1.4, 3.6), (-1.4, 3.6)], -.35, shade(c, .8), bevel=.1)
    drone(-3, -3, 14.6, 1.65, c), drone(8.8, -9.6, 11, .85, '#f2b04a', 45)
    for x, y, z, s in ((9.6, 7.6, 0, 2.6), (6.6, 10.4, 0, 2.2), (9.4, 7.8, 2.6, 1.8)):
        box(x, y, z, s, s, s * .9, '#d9a06a', .12, rot=(0, 0, 20 * z + 8)), box(x, y, z, .45, s + .08, s * .9 + .06, PINK, .03, rot=(0, 0, 20 * z + 8))


GROUPS = {'A': g_a, 'B': g_b, 'C': g_c, 'D': g_d, 'E': g_e, 'F': g_f}
INFRAS = {'solar': infra_solar, 'lift': infra_lift, 'beacon': infra_beacon, 'drone': infra_drone}


# ---- the cast: busts of portraits.py, a head of radius 1 around the origin, facing -y ----

def suit(col, trim, skin, left=True):
    """A soft flight suit: a padded ring collar, a chest panel with three lamps, shoulder patches."""
    from portraits import torso
    torso(col, skin, left)
    ring(0, .02, -1.12, .66, .2, trim, s=(1, .85, 1)), ring(0, .02, -.95, .56, .1, HULL2, s=(1, .85, 1))


def patch(a=-30, z=-1.75, col=GOLD):
    from portraits import on_torso
    x, y, zz = on_torso(a, z, .04)
    with at(x, y, zz, rz=a):
        slab(circle_pts(.24, 20), .06, HULL, bevel=.02)
        with at(0, -.05, 0):
            slab(star_pts(.18), .05, col, bevel=.01)


def star_pts(r, q=.45, n=5):
    return [(rr * math.cos(math.radians(90 + k * 180 / n)), rr * math.sin(math.radians(90 + k * 180 / n))) for k in range(2 * n) for rr in [r if k % 2 == 0 else r * q]]


def spanner(s=1.0):
    with at(s=s):
        rod((0, 0, -.7), (0, 0, .7), .12, '#b7bec4', kind='metal')
        for q in (-1, 1):
            for sx in (-1, 1):
                tube([(0, 0, q * .7), (sx * .26, 0, q * .85), (sx * .22, 0, q * 1.15)], .12, '#b7bec4', 'metal')


def cast_builder(skin):  # Віта, монтажниця: коротке каре, зварювальний щиток на лобі, гайковий ключ
    from portraits import arm
    hair = '#2f2540'
    hair_cap(hair, 50, 104, 120, waves=12, depth=.014)
    for sx in (-1, 1):
        ball(sx * .98, -.08, -.5, .32, hair, s=(.62, 1, 1.3))
    ring(0, .02, .62, .99, .13, '#4d4860', rot=(-12, 0, 0))
    with at(0, -.98, .98, rx=-34):
        slab([(-.72, -.34), (.72, -.34), (.8, .1), (.55, .5), (-.55, .5), (-.8, .1)], .2, '#f2b04a', bevel=.08), box(0, -.04, -.12, .95, .1, .36, '#2f4f6a', .05, 'gloss')
    suit('#d9603f', '#f2b04a', skin), patch(-34)
    arm('#d9603f', skin, (1.1, -1.2, -1.72))
    with at(1.05, -1.4, -1.3, ry=16):
        spanner(1.0)


def cast_negotiator(skin):  # Орест, зв'язковий: сивина, навушник з мікрофоном, рація з антеною
    from portraits import arm, beard
    hair_cap('#6d6a78', 52, 88, 114, waves=8, depth=.02, part=.5), ball(.2, -.6, .92, .4, '#7d7a88', s=(1.6, .8, .55), rot=(0, 14, 0))
    beard('#6d6a78')
    tube([(1.1 * math.cos(math.radians(a)), .02, 1.16 * math.sin(math.radians(a))) for a in range(0, 181, 20)], .09, '#2f2b45')
    for sx in (-1, 1):
        ball(sx * 1.1, -.02, -.04, .32, '#1f8a9e', s=(.5, 1, 1.1)), ball(sx * 1.24, -.02, -.04, .18, GLOW, 'glow', s=(.4, 1, 1))
    tube([(-1.1, -.15, -.2), (-1.02, -.75, -.62), (-.55, -1.12, -.68)], .05, '#2f2b45'), ball(-.5, -1.14, -.68, .12, '#2f2b45')
    suit('#1f8a9e', '#2f4f7a', skin), patch(-32, col='#1f8a9e')
    arm('#1f8a9e', skin, (1.05, -1.2, -1.75))
    with at(1.05, -1.42, -1.85, ry=12):
        box(0, 0, 0, .66, .3, 1.05, '#2f2b45', .1), box(0, -.14, .5, .46, .08, .36, GLOW, .03, 'glow')
        for k in range(3):
            ball(-.16 + k * .16, -.17, .28, .055, (GOLD, PINK, HULL)[k], 'glow', seg=12)
        rod((.2, 0, 1.0), (.2, 0, 1.75), .04, GREY), ball(.2, 0, 1.78, .09, '#ff7a6a', 'glow')


def cast_auctioneer(skin):  # Ада, ведуча торгів: пишна зачіска із зірками, накидка-ніч, молоток
    from portraits import FLAT, arm, curls
    hair = '#3a1f3f'
    curls(hair, .42)
    for k in range(20):
        a = math.radians(-20 + k * 220 / 19)
        ball(1.32 * math.cos(a), .15 + .1 * (k % 2), .2 + 1.24 * math.sin(a), .42, hair, seg=20)
    for x, z, r in ((-.95, .95, .24), (.45, 1.42, .2), (1.2, .55, .17)):
        with at(x, -.62 if abs(x) < .6 else -.42, z, rx=-12, rz=x * 14):
            slab(star_pts(r), .1, '#ffd46a', 'glow', bevel=.02)
    for sx in (-1, 1):
        ball(sx * 1.03, -.2, -.42, .13, '#ffe3a0', 'glow'), ball(sx * 1.03, -.2, -.66, .08, '#d9f2ff', 'glow')
    suit('#f2b04a', '#8f2f7d', skin)
    lathe([(.7, -1.14), (1.24, -1.3), (1.58, -1.74), (1.68, -2.4), (1.76, -7)], '#3b3a86', a0=302, a1=598, solid=.12, s=(1, .74, 1), sub=1)
    for a, z in ((292, -1.9), (246, -2.2), (300, -2.6), (238, -2.8), (304, -1.55)):
        b = math.radians(a)
        if abs(math.cos(b)) > .35:
            ball(1.62 * math.cos(b), 1.24 * math.sin(b), z, .06, '#ffe9a8', 'glow', seg=12)
    arm('#f2b04a', skin, (1.1, -1.25, -1.62), r=.31)
    from portraits import gavel as mallet
    with at(1.05, -1.4, -1.35, ry=14, rz=-14):
        mallet(.95)


def goggles(z, r=.33, col=GOLD, tilt=-20):
    ring(0, .02, z, 1.12, .09, '#4a3a34', rot=(-6, 0, 0))
    for sx in (-1, 1):
        with at(sx * .4, -1.06, z + .02, rx=tilt, rz=sx * 16):
            ring(0, 0, 0, r, .09, col, 'metal', rot=(90, 0, 0)), ball(0, .03, 0, r, '#7fc6d8', 'gloss', s=(1, .35, 1))


def cast_logist(skin):  # Бруно, пілот вантажівки: шолом-вушанка пілота, окуляри на лобі, вуса, ящик
    from portraits import crate
    for sx in (-1, 1):
        tube([(0, -1.05, -.27), (sx * .3, -1.04, -.3), (sx * .6, -.86, -.2)], .13, '#8a4a22', taper=(1, 1, .3))
        ball(sx * .98, -.12, -.35, .4, '#7a5a8e', s=(.55, .9, 1.2)), ball(sx * 1.14, -.14, -.3, .2, HULL2, s=(.4, 1, 1))
    hair_cap('#7a5a8e', 56, 96, 126, r=1.12)
    tube([(0, -.98, .78), (0, -.5, 1.18), (0, .2, 1.26), (0, .8, .95)], .12, HULL2)
    goggles(.66)
    suit('#4a6b3f', '#e2832f', skin), patch(-32, col='#e2832f')
    with at(1.5, .1, -1.12, rz=-14, ry=-6):
        crate(1.35)
        with at(0, -.74, .6):
            slab(star_pts(.34), .06, '#e2832f', bevel=.02)
    tube([(1.2, -.1, -1.75), (1.9, -.5, -1.8), (1.75, -.85, -1.05)], .33, '#4a6b3f'), ball(1.7, -.85, -.75, .28, skin)


def cast_financier(skin):  # Мія, зоряна лічильниця: дві гульки, круглі окуляри, планшет із зорями
    from portraits import glasses
    hair = '#a9502f'
    hair_cap(hair, 46, 92, 120, waves=16, depth=.014)
    for sx in (-1, 1):
        ball(sx * .82, .05, .98, .46, hair), ring(sx * .66, .03, .78, .27, .07, '#f2b04a', rot=(0, sx * 45, 0))
    glasses('#5a3fa6')
    suit('#5a3fa6', '#f29ac0', skin, left=False)
    with at(.1, -1.6, -2.95, rx=-14, rz=4):
        box(0, 0, 0, 2.3, .16, 1.6, HULL, .12), box(0, -.07, .14, 2.02, .08, 1.32, '#2b2f63', .05)
        pts = [(-.75, .5), (-.35, .95), (.05, .62), (.45, 1.05), (.8, .72)]
        tube([(x, -.13, z) for x, z in pts], .028, '#9fc3ea', 'glow')
        for k, (x, z) in enumerate(pts):
            with at(x, -.13, z):
                slab(star_pts(.15 if k % 2 else .11), .04, '#ffd46a', 'glow', bevel=.01)
    for sx, y in ((-1, -1.72), (1, -1.72)):
        tube([(sx * 1.2, .05, -1.65), (sx * 1.72, -.6, -2.5), (sx * 1.25 + .08, -1.5, -2.45)], .3, '#5a3fa6'), ball(sx * 1.16 + .1, y, -2.32, .27, skin)


def cast_traveler(skin):  # Лео, розвідник: кучері, наплічник з антеною, шолом-бульбашка під рукою, зірковий компас
    from portraits import arm, curls
    curls('#d9a441', .29)
    box(0, .75, -2.6, 2.3, .9, 2.2, '#c98a3f', .3)
    for sx in (-1, 1):
        rod((sx * .95, .75, -.5), (sx * .95, .75, .35 if sx > 0 else -.2), .06, GREY), ball(sx * .95, .75, .4 if sx > 0 else -.15, .13, GLOW if sx > 0 else GOLD, 'glow')
    suit('#2f6fae', '#f2b04a', skin, left=False), patch(28, col='#2f6fae')
    for sx in (-1, 1):
        tube([(sx * .78, .1, -1.2), (sx * .9, -.72, -1.55), (sx * .95, -.98, -2.3), (sx * 1.0, -.98, -3)], .13, '#8a5a34')
    tube([(-1.2, .05, -1.65), (-1.95, -.3, -2.4), (-1.75, -1.2, -2.75)], .33, '#2f6fae')
    with at(-1.0, -1.35, -2.55):  # the bubble helmet
        ball(0, 0, 0, .82, '#cfeaf2', 'gloss'), ring(0, 0, -.55, .68, .16, '#f2b04a'), tube([(-.45, -.62, .1), (-.3, -.62, .42), (0, -.58, .6)], .06, '#ffffff', 'glow', taper=(.3, 1, .3))
    ball(-1.6, -1.5, -2.95, .27, skin)
    arm('#2f6fae', skin, (1.08, -1.25, -1.75))
    with at(1.05, -1.5, -1.3, rx=80):
        lathe([(0, 0), (.46, 0), (.5, .1), (.46, .2), (0, .2)], GOLD, 'metal'), lathe([(0, .21), (.38, .21)], '#2b2f63', 'flat')
        with at(0, 0, .23, rz=20):
            slab(star_pts(.33, .3, 4), .04, '#ffe9a8', 'glow', face='xy', bevel=.005)


CAST = {'builder': ('#e6a94e', SKIN[4], cast_builder, '#2f2540'), 'negotiator': ('#4d9bb0', SKIN[0], cast_negotiator, '#5d5a68'),
        'auctioneer': ('#b56aa8', SKIN[5], cast_auctioneer, '#3a1f3f'), 'logist': ('#86a86a', SKIN[1], cast_logist, '#8a4a22'),
        'financier': ('#8f7fd0', SKIN[2], cast_financier, '#8a3f22'), 'traveler': ('#6fa0cf', SKIN[3], cast_traveler, '#a8782a')}


# ---- the board's signs (pieces.py): corners on a plaque 10 units wide, event and tax without one ----

def plaque(col):
    lathe([(0, 0), (4.6, 0), (4.8, .3), (4.8, .9), (4.4, 1.25), (0, 1.25)], col, sub=1), ring(0, 0, 1.2, 4.2, .16, shade(col, 1.25))


def rocket(body=HULL, trim='#d9603f', fire=False):
    """A plump clay rocket about 7 units tall, on three fins."""
    lathe([(0, 1.0), (1.3, 1.0), (1.75, 2.4), (1.7, 4.2), (1.1, 6.0), (.35, 7.1), (0, 7.3)], body, sub=1)
    lathe([(1.16, 5.9), (.98, 6.35), (.38, 7.15), (0, 7.38)], trim, solid=.12, sub=1), lathe([(.8, .5), (1.15, 1.1)], '#4d4860', solid=.2)
    for a in (-20, 200, 90):
        with at(rz=a):
            slab([(1.4, 3.0), (2.7, 1.5), (2.8, 0), (1.9, .7), (1.3, 1.2)], .36, trim, bevel=.1)
    ball(0, -1.56, 3.9, .72, trim, s=(1, .4, 1)), ball(0, -1.72, 3.9, .5, GLASS, 'gloss', s=(1, .4, 1)), ring(0, 0, 2.5, 1.76, .13, trim)
    if fire:
        lathe([(0, .7), (.75, .5), (.6, -.8), (0, -2.4)], '#ffb03a', 'glow', sub=1)


def corner_start():  # Космодром
    plaque('#c0502f')
    lathe([(0, 1.2), (3.7, 1.2), (3.7, 1.5), (0, 1.5)], PANEL), ring(0, 0, 1.5, 2.9, .13, GOLD)
    with at(0, .2, 1.45, 1.12):
        rocket()
    for a in (200, 250, 290, 340):
        b = math.radians(a)
        ball(3.4 * math.cos(b), 3.4 * math.sin(b), 1.75, .32, LAMP, 'glow', seg=16)


def corner_jail():  # Магнітна буря: a small ship waits under arcs of light
    plaque('#4a4f66')
    with at(0, -.3, 1.3):
        lathe([(0, .9), (1.8, .8), (3.0, 1.6), (1.9, 2.3), (0, 2.5)], HULL, sub=1), ball(0, 0, 2.3, 1.5, GLASS, 'gloss', s=(1, 1, .8)), ring(0, 0, 1.6, 2.95, .2, '#d9603f')
        for a in (225, 315, 90):
            b = math.radians(a)
            rod((1.7 * math.cos(b), 1.7 * math.sin(b), 1.1), (2.2 * math.cos(b), 2.2 * math.sin(b), 0), .2, '#6a6480')
    for r, col, y in ((4.1, '#7ff0d8', .6), (5.0, '#b98bea', 1.0)):
        tube([(r * math.cos(math.radians(a)), y, 2.0 + (r + .8) * math.sin(math.radians(a))) for a in range(8, 173, 12)], .3, col, 'glow', taper=[.25 + .75 * math.sin(math.pi * k / 13) for k in range(14)])
    for x, z in ((-2.9, 5.6), (3.0, 5.2)):
        with at(x, -.6, z, .55):
            props.bolt(0, 0, .8)


def corner_fair():  # Фабрикатор: a frame with a head that builds a cog
    plaque('#a8701a')
    box(0, .3, 1.2, 7.4, 4.6, 1.2, HULL, .25), box(0, .3, 2.3, 5.6, 3.4, .3, '#4d4860', .08)
    for sx in (-1, 1):
        box(sx * 3.2, .6, 2.2, .8, 1.0, 6.0, '#f2b04a', .2)
    box(0, .6, 7.8, 7.6, 1.4, 1.2, '#f2b04a', .3), rod((-2.9, .6, 6.8), (2.9, .6, 6.8), .2, GREY)
    box(.6, .4, 6.0, 1.6, 1.5, 1.5, HULL, .25), lathe([(0, 0), (.6, .9), (0, .9)], GREY, 'metal', pos=(.6, .4, 5.2)), ball(.6, .4, 5.1, .28, '#ff9a3c', 'glow')
    with at(0, .2, 3.7):  # the cog
        pts = []
        for k in range(10):
            for q, r in ((-11, 1.05), (-7, 1.42), (7, 1.42), (11, 1.05)):
                a = math.radians(36 * k + q)
                pts.append((r * math.cos(a), r * math.sin(a)))
        slab(pts, .7, '#3f9fb0', bevel=.08), ball(0, -.05, 0, .42, HULL, s=(1, .5, 1))
    for k in range(3):
        ball(-2.5 + .8 * k, -2.05, 1.8, .24, (GLOW, PINK, LAMP)[k], 'glow', seg=14)


def spiral(col, r0=.35, k=.29, turns=27, z=1.35, w=.3):
    tube([((r0 + k * a) * math.cos(a), (r0 + k * a) * math.sin(a), z + .05 * a) for a in [i * .45 for i in range(turns)]], w, col, 'glow', taper=[.3 + min(.7, i * .05) for i in range(turns)])


def corner_go():  # Вир гравітації: a funnel of light and an arrow that turns you back
    plaque('#23787a')
    lathe([(0, .9), (.8, 1.0), (2.4, 1.5), (4.2, 1.8), (4.2, 1.2), (0, .9)], '#3b2f6e', 'gloss', sub=1), spiral('#c9a6ff')
    for a, r in ((40, 3.3), (160, 2.7), (290, 3.4)):
        b = math.radians(a)
        stone(r * math.cos(b), r * math.sin(b), 2.4, .5, ROCK, seed=a, kind='clay')
    tube([(3.0 * math.cos(math.radians(a)), .5, 3.2 + 3.0 * math.sin(math.radians(a))) for a in range(5, 181, 16)], .55, '#f2b04a')
    with at(-3.0, .5, 3.2):
        slab([(-1.45, .3), (1.45, .3), (0, -1.75)], .9, '#f2b04a', bevel=.15)


def satellite(s=1.0, waves=True):
    """A plain little relay: a cylinder, two panels and a dish."""
    with at(s=s):
        rod((0, 0, -1.4), (0, 0, 1.5), 1.25, HULL, bevel=.25), ring(0, 0, .1, 1.27, .16, '#d9603f')
        for sx in (-1, 1):
            rod((sx * 1.2, 0, 0), (sx * 2.0, 0, 0), .18, GREY), box(sx * 3.4, 0, -1.0, 2.7, .22, 2.0, '#2f4f9a', .08, 'gloss')
            for k in (-1, 0, 1):
                box(sx * 3.4 + k * .75, -.12, -1.0, .1, .1, 2.0, '#9fc3ea', .02)
        with at(0, -.2, 1.7, rx=52):
            lathe([(0, 0), (.6, .08), (1.2, .35), (1.65, .8)], HULL2, solid=.14, sub=1), rod((0, 0, 0), (0, 0, 1.3), .08, GREY), ball(0, 0, 1.4, .26, '#ff7a6a', 'glow')


def cell_event():  # Сигнал здалеку
    with at(-.6, 0, 2.9, 1.12, ry=-22):
        satellite()
    for k, r in enumerate((1.3, 2.1, 2.9)):
        tube([(1.2 + r * math.cos(math.radians(a)), -1.2, 5.6 + r * math.sin(math.radians(a))) for a in range(12, 80, 11)], .3, '#f2b04a', 'glow')


def spark(r, col='#ffd46a'):
    slab(star_pts(r, .42, 4), r * .4, col, 'amber', bevel=r * .08)


def cell_tax():  # Збір за стикування, Фонд щитів: a round capsule full of sparks
    lathe([(0, 0), (2.4, 0), (3.6, 1.4), (3.7, 3.0), (3.4, 3.2), (0, 3.2)], HULL, sub=1), ring(0, 0, 3.1, 3.65, .34, '#5a3fa6'), ring(0, 0, 1.2, 3.42, .2, '#5a3fa6')
    ball(0, -3.55, 2.0, .7, GOLD, 'metal', s=(1, .4, 1))
    with at(0, 2.7, 3.4, rx=-58):
        lathe([(3.6, 0), (3.4, 1.2), (2.2, 2.4), (0, 2.9)], '#8f7fd0', solid=.25, sub=1)
    for x, y, z, r, c, t in ((-1.6, -.9, 4.3, 1.3, '#ffd46a', 14), (1.5, -.9, 4.4, 1.3, '#7fe0d0', -12), (0, -1.6, 4.0, 1.15, '#f29ac0', 0), (-.4, .4, 5.4, 1.5, '#ffd46a', -8), (1.8, .5, 5.2, 1.1, '#f29ac0', 20)):
        with at(x, y, z, ry=t, rx=-12):
            spark(r, c)
    for x in (-3.4, 3.7):
        with at(x, -3.0, .9, rx=-30, ry=x * 5):
            spark(1.0, '#ffd46a' if x < 0 else '#7fe0d0')


CORNERS = {'start': corner_start, 'jail': corner_jail, 'fair': corner_fair, 'goToJail': corner_go}
CELLS = {'event': cell_event, 'tax': cell_tax}


def planet(x, y, z, r, col='#e58f6a', band='#f2c39a', rim='#ffe0b0', tilt=(18, -14, 0), flat=False):
    """A ringed planet: two soft bands and one wide ring."""
    far = [ball(x, y, z, r, col, seg=56)]
    with at(x, y, z, r, *tilt):
        for q, w in ((.32, .1), (-.18, .14), (-.52, .08)):
            far.append(lathe([((1.004 * math.sqrt(1 - t * t)), t) for t in (q - w, q, q + w)], band, solid=.02))
        far.append(lathe([(1.38, 0), (1.95, 0)], rim, solid=.05)), far.append(lathe([(2.02, 0), (2.2, 0)], shade(rim, .85), solid=.04))
    if flat:
        unshaded(far)


def centre():  # the first dome and the ringed planet over it; 1 unit = 20 px of the 260 x 200 frame
    lathe([(0, -.3), (3.4, -.3), (4.5, 0), (4.75, .35), (4.2, .75), (3.4, 1.0), (0, 1.0)], ROCK, sub=1), lathe([(0, 1.02), (3.7, 1.0), (3.9, .82)], LILAC, sub=1)
    lathe([(0, 1.0), (2.9, 1.0), (2.9, 1.5), (2.7, 1.6), (0, 1.6)], HULL)
    ball(0, 0, 1.5, 2.65, '#c6e6ea', 'gloss', seg=64)
    for a in range(0, 180, 30):
        b = math.radians(a + 10)
        tube([(2.68 * math.cos(t) * math.cos(b), 2.68 * math.cos(t) * math.sin(b), 1.5 + 2.68 * math.sin(t)) for t in [math.pi * k / 12 for k in range(13)]], .07, HULL)
    for z, r in ((1.62, 2.68), (2.75, 2.38), (3.55, 1.7)):
        ring(0, 0, z, r, .09, HULL)
    for a, z, r, c in ((-105, 2.0, .5, LEAF), (-75, 1.95, .42, SPROUT), (-50, 2.05, .55, '#f29ac0'), (-132, 2.05, .5, '#f2b04a')):  # gardens show at the glass
        b = math.radians(a)
        ball(2.3 * math.cos(b), 2.3 * math.sin(b), z, r, c)
    for x, y, c in ((-3.2, -1.7, '#d9603f'), (3.2, -1.8, '#5a3fa6')):
        with at(x, y, .85, .16):
            pod(0, 0, 4.8, 4.0, c, .7, doors=False, holes=(-90,))
    hatch_arc = [(.55 * math.cos(math.radians(a)), .75 + .55 * math.sin(math.radians(a))) for a in range(0, 181, 20)]
    with at(0, -2.95, 1.0):
        slab([(.55, 0)] + hatch_arc + [(-.55, 0)], .5, '#d9603f', bevel=.06)
    for x, y, h, c in ((-4.0, -.3, 1.5, '#e58bd0'), (4.05, -.2, 1.7, '#7fd6ea'), (3.75, .5, 1.1, '#b98bea'), (-3.7, .6, 1.1, '#7fd6ea')):
        crystal(x, y, h, .32, c, x * 3, z=.6)
    rod((0, 0, 4.1), (0, 0, 4.9), .09, HULL)
    planet(0, 0, 5.95, .95)


def ornament():  # drifting shards of the plateau with crystals; 1 unit = 10 px of the 120 x 60 frame
    for x, z, r, cs in ((-2.6, -.5, 1.9, (('#e58bd0', 0, 2.1), ('#b98bea', 1.0, 1.4), ('#7fd6ea', -1.0, 1.3))), (3.4, .5, 1.25, (('#7fd6ea', .1, 1.5), ('#e58bd0', -.6, .9)))):
        with at(x, 0, z, r):
            lathe([(0, .16), (.8, .14), (1, 0), (.86, -.28), (.42, -.8), (0, -1.1)], ROCK, seg=9)
        for c, dx, h in cs:
            crystal(x + dx * .8, -.2, h, .42, c, dx * 14, z=z + .15)
    for x, z, r in ((.6, -1.4, .42), (5.2, -1.0, .3), (-5.2, .7, .32), (.9, 1.2, .24)):
        stone(x, 0, z, r, ROCK, seed=x, kind='clay')


CENTRE, ORNAMENT = centre, ornament


# ---- the deck «Сигнали»: 16:9 scenes of cards.py, the subject in the middle three quarters of the height ----

DAY, EVE, NIGHT, SOIL, SOIL2 = '#cdb8e6', '#f0b6a6', '#2b2d5e', '#d9c3dc', '#c6abd0'


def stars(n=46, z0=.5, z1=6.2, y=11.4, c='#fff1c4'):
    unshaded([ball(-8.5 + 17 * ((k * .7549) % 1), y, z0 + (z1 - z0) * ((k * .5698 + .13) % 1), .035 + .03 * (k % 3), c, 'glow', seg=10) for k in range(n)])


def moons(x=4.6, z=4.2, s=1.0):
    unshaded([ball(x, 11, z, .75 * s, '#fff3d6', s=(1, .4, 1)), ball(x + 1.25 * s, 11, z + .55 * s, .4 * s, '#e6f3ff', s=(1, .4, 1))])


def plain(sky_c=DAY, hills=True, world=True, soil=SOIL):
    """The plateau by day: lilac soil, low hills, the ringed planet low in the sky."""
    sky(sky_c), ground(soil)
    if hills:
        mound(-6.5, 10, 7, 1.7, shade(soil, .93)), mound(6.5, 11, 8, 2.2, shade(soil, .97))
    if world:
        planet(-4.8, 10.5, 3.9, .85, flat=True)


def small(x, y, s, col, roof=.62, lit=False, rz=0):
    """A round cabin for a scene: faces the camera."""
    with at(x, y, 0, s, rz=rz):
        lathe([(0, 0), (1.62, 0), (1.62, .16), (1.5, .2), (1.5, 1.5), (0, 1.5)], HULL), ring(0, 0, 1.5, 1.52, .12, col)
        lathe([(1.5 * math.cos(math.radians(a)), 1.5 + 1.5 * roof * math.sin(math.radians(a))) for a in range(0, 91, 9)], col, sub=1)
        with at(0, -1.42, .1):
            slab([(-.34, 0)] + [(.34 * math.cos(math.radians(a)), .72 + .34 * math.sin(math.radians(a))) for a in range(180, -1, -20)] + [(.34, 0)], -.16, shade(col, .8), bevel=.04)
        for a in (-140, -40):
            porthole(0, 0, .9, 1.5, a, .26, lit)
        rod((0, 0, 1.5 + 1.5 * roof), (0, 0, 2.1 + 1.5 * roof), .04, GREY), ball(0, 0, 2.15 + 1.5 * roof, .12, GOLD, 'glow', seg=14)


def colonist(x, y, col, skin=0, hair='#4a2c1a', style='short', s=1.25, rz=0, pose=('down', 'down'), z=0, trim='#f2b04a'):
    person(x, y, col, skin, hair, style, s, rz, pose, z=z)
    with at(x, y, z, s, rz=rz):
        ring(0, 0, 1.36, .3, .09, trim, s=(1, .9, 1)), box(0, .44, .55, .62, .3, .72, HULL2, .1)


def gang(places, seed=0, pose=(('down', 'down'),), s=.9, z=0):
    cols = ['#d9603f', '#1f8a9e', '#5a3fa6', '#f2b04a', '#3f8f6b', '#8f2f7d', '#2f6fae']
    hair = ['#4a2c1a', '#2f2540', '#a9502f', '#d9a441', '#6d6a78', '#1e1a18', '#7a3f22']
    styles = ['short', 'long', 'bun', 'curly', 'short', 'long', 'curly']
    for i, (x, y) in enumerate(places):
        k = (i * 3 + seed) % 7
        colonist(x, y, cols[k], (i + seed) % 6, hair[(i + 2 * seed) % 7], styles[(i * 2 + seed) % 7], s, 7 if i % 2 else -7, pose[i % len(pose)], z, HULL if k == 3 else '#f2b04a')


def card_1():  # Камінець у черевику
    plain(), moons(4.8, 4.3)
    with at(-2.3, -.4, 0, 1.25):  # the boot
        tube([(0, .1, .55), (0, .05, 1.3), (0, .1, 2.0)], .62, '#2f6fae', taper=(1, .95, 1.05)), ball(-.75, -.05, .5, .62, '#2f6fae', s=(1.35, 1, .85))
        box(-.45, 0, 0, 2.3, 1.25, .24, '#4d4860', .1), ball(0, .1, 2.35, .58, '#2f2b45', s=(1, 1, .4)), ring(0, .1, 2.35, .62, .2, HULL2), ring(0, .08, 1.2, .62, .1, '#f2b04a')
    crystal(.9, -.9, 1.9, .72, '#7fe0d0', 8, z=.05), stone(.9, -.9, .3, .72, ROCK, s=(1.2, 1, .6), kind='clay')
    colonist(3.3, .3, '#3f8f6b', 1, '#6d6a78', 'short', 1.45, -16, ('up', 'fwd'))
    ring(2.05, -1.05, 1.75, .52, .09, '#4d4860', rot=(90, 0, 0)), ball(2.05, -1.05, 1.75, .5, GLASS, 'gloss', s=(1, .12, 1)), rod((2.42, -1.05, 1.35), (2.8, -.95, .95), .09, WOOD)


def card_2():  # Капсула в піску
    plain(), sun(5.2, 11, 4.2, .7, '#fff1c4')
    mound(-.8, .2, 3.4, .55, SOIL2)
    with at(-1.2, -.1, .75, 1.2, ry=-24):
        rod((0, 0, -.8), (0, 0, .9), 1.05, HULL, bevel=.3), ring(0, 0, -.1, 1.07, .13, '#d9603f'), lathe([(1.05, 1.0), (.95, 1.35), (.4, 1.8), (0, 1.9)], '#d9603f', pos=(1.3, .5, -.1), sub=1)
        lathe([(0, .92), (.85, .92)], '#4d4860')
        for x, y, r, c in ((-.35, -.2, .5, '#ffd46a'), (.35, -.1, .5, '#f29ac0'), (0, .3, .6, '#7fe0d0')):
            with at(x, y, 1.35, ry=x * 40):
                spark(r, c)
    with at(2.7, -.7, .1, 1.15, rx=-10, rz=-10, ry=7):
        paper(1.45, 1.75, 4)
    rocks([(-4.3, .5, .5), (4.7, 1.2, .6), (-3.6, -1.2, .25)])


def jar(c):
    lathe([(0, 0), (.95, 0), (1.05, .15), (1.05, 1.9), (.8, 2.3), (.8, 2.5)], '#dcebf6', 'gloss', sub=1), lathe([(0, .2), (1.08, .2), (1.08, 1.75), (0, 1.75)], c, 'amber')
    rod((0, 0, 2.45), (0, 0, 2.85), .92, WOOD, bevel=.08)


def card_3():  # Зоряний пил
    night_light(), sky(NIGHT), ground('#6d5f96'), stars(), moons(-5.4, 4.0)
    with at(-1.6, -.4, 0, 1.15):
        jar('#a98bff')
        for k in range(16):
            a = k * 2.4
            ball((.4 + .6 * ((k * .37) % 1)) * math.cos(a) * 1.06, -1.0 + .1 * (k % 3), .35 + 1.3 * ((k * .618) % 1), .07 + .03 * (k % 3), ('#ffe9a8', '#7ff0d8', '#ffffff')[k % 3], 'glow', seg=12)
    for k in range(14):  # dust drifting off to the canvas
        t = k / 13
        ball(-1.1 + 3.2 * t, -.6, 3.1 + .7 * math.sin(3.1 * t) + .16 * (k % 3), .05 + .035 * (k % 3), ('#ffe9a8', '#7ff0d8', '#f29ac0')[k % 3], 'glow', seg=12)
    with at(2.4, .6, 0, 1.1):  # an easel
        for x in (-.7, .7):
            rod((x, 0, 0), (x * .3, .1, 3.0), .07, WOOD)
        box(0, -.12, .95, 2.0, .1, 1.6, HULL, .03)
        with at(0, -.2, 0):
            planet(0, 0, 1.75, .36)
    colonist(4.45, -.1, '#d9603f', 2, '#2f2540', 'bun', 1.3, -24, ('up', 'down'))


def night_light():
    light(sky='#9f9cd8', sky_power=.95, sun=2.1, sun_col=(1, .9, .86), frm=(-.7, -1, 1.3))


def card_4():  # Голодний робот
    sky('#e8d3df'), ground('#d7c4e2'), box(0, 5, 0, 20, .4, 7, '#e3cfe0', .02)
    for x in (-4.6, 4.8):
        ring(x, 4.7, 3.2, 1.0, .16, HULL, rot=(90, 0, 0)), ball(x, 4.75, 3.2, 1.0, NIGHT, 'gloss', s=(1, .1, 1))
    with at(-.7, -.2, 0, .82, rz=6):
        robot(0, 0, 0, '#1f8a9e', 1.0, 0, False)
    with at(.0, -1.3, 2.15, .75, ry=74):
        spanner(1.1)
    with at(-3.6, -.6, 0, .85):  # his broom
        rod((0, 0, .5), (.7, .1, 3.2), .08, WOOD), box(-.05, 0, 0, 1.1, .4, .6, '#f2b04a', .1)
    colonist(3.2, .2, '#d9603f', 4, '#2f2540', 'long', 1.45, -20, ('up', 'up'))
    for x, y in ((1.3, -1.5), (-1.7, -1.7), (.4, -2.0)):
        ball(x, y, .1, .12, GREY, 'metal', seg=14)


def card_5():  # Батарея на нулі
    plain(EVE, world=False), planet(4.7, 10.5, 4.0, .75, flat=True)
    lathe([(3.4, .02), (4.6, .75), (5.2, .7), (6.2, 0)], SOIL2, s=(1, .62, 1), pos=(-.6, .6, 0), sub=1), lathe([(0, .03), (3.5, .04)], shade(SOIL2, .88), s=(1, .62, 1), pos=(-.6, .6, 0))
    with at(-.9, 0, .05, ry=5):
        rover(0, 0, 4, '#1f8a9e', .72)
    for k, s in enumerate((.36, .5, .66)):  # it sleeps
        with at(-.2 + .75 * k, -.6, 2.7 + .6 * k, s):
            tube([(-.4, 0, .5), (.4, 0, .5), (-.4, 0, -.5), (.4, 0, -.5)], .12, HULL)
    with at(3.6, -1.0, 0, 1.15):  # an empty battery
        box(0, 0, 0, 1.0, .6, 1.8, HULL, .15), box(0, 0, 1.75, .45, .35, .22, GREY, .05), box(0, -.28, .2, .72, .12, 1.4, '#4d4860', .05), box(0, -.33, .25, .6, .12, .28, '#ff6a4a', .04, 'glow')


def card_6():  # Тріщина в куполі
    plain(world=False), moons(5.0, 4.2)
    with at(-.7, 1.4, 0, 1.25):
        lathe([(0, 0), (2.6, 0), (2.6, .45), (0, .45)], HULL), ball(0, 0, .4, 2.45, '#bfe0ea', 'gloss', seg=64), ring(0, 0, .45, 2.5, .13, '#5a3fa6')
        for a in (30, 90, 150):
            b = math.radians(a)
            tube([(2.47 * math.cos(t) * math.cos(b), 2.47 * math.cos(t) * math.sin(b), .4 + 2.47 * math.sin(t)) for t in [math.pi * k / 12 for k in range(13)]], .07, HULL)
        pts = [(-.9, 2.15), (-.45, 1.85), (-.6, 1.5), (0, 1.25), (-.15, .95), (.4, .75)]

        def on(x, z):
            return x, -math.sqrt(max(0, 2.5 ** 2 - x * x - (z - .4) ** 2)), z
        tube([on(*p) for p in pts], .07, '#3b2f6e', taper=(.3, 1, 1, 1, 1, .3)), tube([on(-.6, 1.5), on(-1.1, 1.3), on(-1.25, 1.0)], .055, '#3b2f6e', taper=(1, .8, .2)), tube([on(0, 1.25), on(.5, 1.4), on(.8, 1.75)], .055, '#3b2f6e', taper=(1, .8, .2))
        with at(on(.4, .75)[0] + .1, on(.4, .75)[1] - .02, .72, ry=20, rx=-14):
            box(0, 0, -.25, .9, .1, .4, '#f2b04a', .04)
    colonist(3.3, -.2, '#d9603f', 0, '#4a2c1a', 'curly', 1.45, -26, ('up', 'hip'))
    with at(-4.3, -.9, 0, .85):
        bucket('#f2b04a', '#7fe0d0')
    props.wind(-2.9, -1.4, 2.9, .6)


def hangar_wall():
    sky('#8f86b8'), ground('#cfc3dc'), box(0, 7, 0, 24, .5, 9, '#a79cc8', .02)
    for k in range(5):
        a0 = -8 + k * 4
        rod((a0, 6.6, 0), (a0, 6.6, 8), .22, '#c9bfe0')
    with at(3.6, 5.2, 0, .5):
        rocket(HULL, '#5a3fa6')


def card_7():  # Торги в ангарі
    hangar_wall(), garland(4.9, 3, ('#d9603f', GOLD, '#1f8a9e'), sag=.5)
    with at(-1.0, .6, 0, .93):
        lathe([(0, 0), (1.3, 0), (1.2, .7), (0, .75)], '#5a3fa6'), ring(0, 0, .68, 1.2, .1, GOLD)
        with at(0, 0, .7):
            colonist(0, 0, '#f2b04a', 5, '#3a1f3f', 'curly', 1.35, 0, ('hip', 'up'), trim='#8f2f7d')
            with at(1.36, -.35, 2.95, .62, ry=-28):
                gavel()
    gang([(1.7, .4), (2.9, .8), (4.1, .4), (2.3, -.8), (3.6, -.9), (-3.2, .4), (-4.4, .8), (-3.7, -.9)], 1, (('up', 'down'), ('down', 'down'), ('down', 'up')), .92)


def card_8():  # Роботи-помічники
    plain()
    with at(0, 2.2, 0, 1.3):
        lathe([(0, 0), (2.0, 0), (2.0, .3), (0, .3)], HULL)
        for a in range(0, 180, 30):  # a dome half built
            b = math.radians(a)
            tube([(1.9 * math.cos(t) * math.cos(b), 1.9 * math.cos(t) * math.sin(b), .3 + 1.9 * math.sin(t)) for t in [math.pi * k / 12 for k in range(13)]], .07, HULL)
        ring(0, 0, 1.3, 1.62, .07, HULL), lathe([(1.86 * math.cos(math.radians(a)), .3 + 1.86 * math.sin(math.radians(a))) for a in range(0, 50, 8)], '#d9603f', a0=190, a1=285, solid=.08)
    for x, rz, c in ((-3.1, 14, '#1f8a9e'), (2.9, -14, '#5a3fa6')):
        with at(x, -.4, 0, .62, rz=rz):
            robot(0, 0, 0, c)
    with at(-1.62, -.95, 2.75, 1.5, ry=16):
        hammer()
    with at(4.35, -1.0, 2.75, .7, ry=16):
        spanner(1.0)
    with at(.1, -1.1, 0, .9):
        planks(3, 2.4)


def card_9():  # Сонячний вітер
    night_light(), sky(NIGHT), stars(60, -.5), unshaded([ball(-5.4, 11, 3.6, 1.1, '#ffd46a', 'glow', s=(1, .3, 1))])
    with at(.8, 0, 1.0, .98, ry=9):  # a small ship under one wide sail
        lathe([(0, -1.9), (.55, -1.6), (.8, -.4), (.62, .9), (0, 1.8)], HULL, sub=1)
        for ob in _last(1):
            ob.rotation_euler = (0, math.radians(99), 0)
        ball(.75, -.3, .22, .42, GLASS, 'gloss'), ring(-.5, 0, 0, .76, .1, '#d9603f', rot=(0, 90, 0))
        rod((.1, 0, .5), (.1, 0, 3.1), .06, GREY)
        rows = [[(1.5 * math.sin(math.pi * u) * .55 + .15, -1.7 + 3.4 * v, .75 + 2.4 * u) for v in [j / 10 for j in range(11)]] for u in [i / 10 for i in range(11)]]
        with at(0, 0, 0, rz=-52):
            sheet(rows, '#ffc65a', .06, 'amber')
            for v in (.33, .66):
                tube([(1.5 * math.sin(math.pi * u) * .55 + .2, -1.7 + 3.4 * v, .75 + 2.4 * u) for u in [i / 6 for i in range(7)]], .04, '#fff1c4', 'glow')
    props.wind(-3.0, -.6, 3.2, .95, '#ffe9a8'), props.wind(-3.5, -.4, 1.7, .8, '#ffe9a8')


def card_10():  # Квиток на виставу
    night_light(), sky(NIGHT), stars(), ground('#7a6aa6')
    with at(-1.9, 1.6, 0, .52):
        lathe([(0, 0), (6.2, 0), (6.2, .9), (0, .9)], HULL)
        for k in range(4):
            r = 5.6 - k * 1.1
            tube([(r * math.cos(math.radians(a)), .8 + k * .4, .9 + r * math.sin(math.radians(a))) for a in range(0, 181, 15)], .62, ('#5a3fa6', '#8f7fd0', '#5a3fa6', '#8f7fd0')[k])
        ball(-1.3, .6, 3.0, 1.35, '#ffe3a0', 'glow'), ball(1.4, .2, 1.95, .85, '#d9f2ff', 'glow')
    with at(3.0, -.7, .15, 1.35, rx=-10, rz=-12, ry=12):  # the ticket
        box(0, 0, 0, 1.5, .08, 2.5, '#fff6e4', .06), box(0, -.05, .55, 1.5, .04, .05, '#c9b79a', .01)
        with at(0, -.08, 1.55):
            slab(star_pts(.46), .06, '#f2b04a', bevel=.02)
        box(0, -.06, .2, .9, .04, .14, '#5a3fa6', .02)
    gang([(-4.3, -1.3), (-2.9, -1.7), (-1.4, -1.5)], 3, (('up', 'down'), ('down', 'up')), .7)


def card_11():  # Дзвінок з дому
    light(sky='#f3c0a6', sky_power=.65, sun=2.4, sun_col=(1, .84, .68), frm=(-1.1, -.9, .8)), plain(EVE, soil='#d3b2c0')
    small(3.2, 1.8, 1.5, '#d9603f', lit=True), lamp_post(.6, 1.6)
    with at(-2.2, -.6, .1, 1.45, rx=-6, rz=8):  # the screen shows a pie
        box(0, 0, 0, 2.7, .3, 2.0, HULL, .2), box(0, -.12, .2, 2.3, .14, 1.6, '#3b3a86', .1)
        with at(0, -.28, .75):
            lathe([(0, 0), (.62, 0), (.8, .3), (0, .3)], '#c98a4e'), lathe([(0, .52), (.5, .44), (.82, .3)], '#e9b06a', sub=1), ring(0, 0, .3, .8, .07, '#b9753a')
            for k in (-1, 0, 1):
                tube([(k * .3, 0, .62), (k * .3 + .1, 0, .78), (k * .3 - .06, 0, .94)], .045, '#ffffff', 'glow')
        rod((.9, 0, 2.0), (1.15, 0, 2.7), .04, GREY), ball(1.15, 0, 2.72, .1, '#ff7a6a', 'glow')


def lamp_post(x, y, h=2.6):
    rod((x, y, 0), (x, y, h), .07, '#6a6480'), ball(x, y, h + .25, .3, LAMP, 'glow', seg=20)


def card_12():  # Затемнення
    light(sky='#8d86c0', sky_power=.7, sun=.9, sun_col=(.9, .85, 1)), sky('#3a356e'), stars(40), ground('#8d7fae')
    far = [ball(.2, 10.6, 3.55, 1.5, '#ffd98a', 'glow', s=(1, .1, 1)), ball(.2, 10.2, 3.55, 1.36, '#2a2650', s=(1, .3, 1))]
    unshaded(far)
    for x, y, rz in ((-3.6, .4, 8), (0, -.2, 0), (3.6, .4, -8)):  # panels with their heads down, asleep
        with at(x, y, 0, rz=rz):
            rod((0, 0, 0), (0, 0, 1.3), .12, HULL)
            with at(0, -.1, 1.45, rx=24):
                box(0, 0, -.62, 2.7, .16, 1.5, HULL, .06), box(0, -.07, -.52, 2.5, .1, 1.3, '#2f3f80', .03, 'gloss')
                for sx in (-1, 1):
                    tube([(sx * .55 - .28, -.16, .15), (sx * .55, -.18, .02), (sx * .55 + .28, -.16, .15)], .05, '#cfe0ff', 'glow')
    with at(-1.85, -1.7, 0, .42):
        robot(0, 0, 20, '#8f7fd0', wave=False)


def card_13():  # Реактивний ранець
    plain(), cloud(4.6, 7, 4.2, .9, '#fbeff6'), cloud(-2.0, 8, 4.7, .7, '#fbeff6')
    small(-4.4, 5.5, .9, '#1f8a9e'), small(4.8, 6, .8, '#f2b04a')
    with at(.3, 0, 1.15, ry=12):
        colonist(0, 0, '#2f6fae', 3, '#d9a441', 'curly', 1.5, 0, ('up', 'up'))
        for sx in (-1, 1):
            rod((sx * .82, .5, .3), (sx * .82, .5, 1.75), .34, '#d9603f', bevel=.1), lathe([(.34, 1.7), (0, 2.3)], HULL, pos=(sx * .82, .5, 0)), lathe([(.16, .3), (.32, .02)], '#4d4860', solid=.06, pos=(sx * .82, .5, 0))
            lathe([(0, .05), (.27, -.05), (.2, -.6), (0, -1.15)], '#ffb03a', 'glow', pos=(sx * .82, .5, 0), sub=1)
    for x, y, r in ((-.6, .2, .5), (.3, -.2, .6), (1.1, .3, .45), (-1.2, .5, .34), (1.8, .5, .34)):
        ball(x - .2, y, .2, r, '#fbeff6')


def card_14():  # Щит від бурі
    light(sky='#cfc3ea', sky_power=.7, sun=2.0), sky('#7a6fb0'), ground(SOIL2), stars(24)
    ball(-1.0, .5, .1, 2.75, '#a9e6e0', 'gloss', s=(1, .25, 1))
    for r, c in ((2.95, '#7ff0d8'), (3.3, '#c9a6ff')):
        tube([(-1.0 + r * math.cos(math.radians(a)), .4, .1 + r * math.sin(math.radians(a))) for a in range(4, 177, 12)], .1, c, 'glow')
    with at(-1.0, -.7, .25, 1.25):  # the shield itself
        slab([(-.95, 1.9), (0, 2.2), (.95, 1.9), (.9, .95), (.5, .3), (0, 0), (-.5, .3), (-.9, .95)], .3, '#5a3fa6', bevel=.1)
        with at(0, -.1, .08, (.8, 1, .92)):
            slab([(-.95, 1.9), (0, 2.2), (.95, 1.9), (.9, .95), (.5, .3), (0, 0), (-.5, .3), (-.9, .95)], .2, '#8f7fd0', bevel=.06)
        with at(0, -.2, 1.2):
            slab(star_pts(.5), .12, '#ffd46a', bevel=.03)
    colonist(3.4, -.1, '#f2b04a', 2, '#a9502f', 'bun', 1.5, -18, ('up', 'hip'), trim='#5a3fa6')
    for x, z in ((-5.0, 4.6), (1.9, 5.0)):
        props.bolt(x, 4, z, .8)


def ship(x, y, z, s, col, rz=0, ry=0):
    """A round cargo shuttle, nose to the right."""
    with at(x, y, z, s, ry=ry, rz=rz):
        tube([(-1.3, 0, 0), (0, 0, .05), (1.2, 0, 0)], .72, HULL, taper=(.8, 1, .55)), ball(1.0, -.12, .22, .42, GLASS, 'gloss', s=(1.2, 1, .8)), ring(-.35, 0, .03, .74, .1, col, rot=(0, 90, 0))
        slab([(-1.7, .3), (-.8, .5), (-1.5, 1.35), (-2.0, 1.35)], .14, col, bevel=.05), slab([(-1.0, -.35), (.1, -.4), (-1.0, -.95), (-1.6, -.9)], .5, col, bevel=.06)
        lathe([(0, 0), (.4, -.1), (.2, -.9), (0, -1.4)], '#ffb03a', 'glow', pos=(0, 0, 0))
        _last(1)[0].location = (0, 0, 0)
        ob = _last(1)[0]
        from mathutils import Matrix
        ob.matrix_world = _world() @ Matrix.Translation((-1.95, 0, 0)) @ Matrix.Rotation(math.radians(90), 4, 'Y')


def _world():
    from clay import _stack
    return _stack[-1]


def card_g1():  # Година пік на орбіті
    night_light(), sky(NIGHT), stars(60, -.5), planet(-.2, 9, 2.0, 2.3, flat=True)
    for x, y, z, s, c, ry in ((-4.3, 0, 3.55, .6, '#d9603f', -6), (-.4, 0, 3.75, .6, '#1f8a9e', 0), (3.6, 0, 3.5, .6, '#f2b04a', 6), (-2.7, -.6, 2.15, .72, '#5a3fa6', -4), (1.6, -.6, 2.1, .72, '#3f8f6b', 3)):
        ship(x, y, z, s, c, 0, ry)
    ship(-3.9, -1.2, .75, .8, '#e58bd0', 0, 3), ship(.6, -1.2, .7, .8, '#d9603f', 0, 0), ship(4.7, -1.2, .95, .8, '#1f8a9e', 0, -5)


def card_g2():  # Метеоритний дощ
    plain('#8f7fc4', world=False, soil=SOIL2), stars(30, 2.5)
    for x, y, z, r in ((-5.6, 4, 3.0, .42), (-1.1, 5, 3.6, .4), (1.5, 3, 3.3, .46), (5.2, 4, 2.9, .36), (.2, 2, 2.75, .28)):
        stone(x, y, z, r, '#7a6a8e', seed=x, kind='clay'), tube([(x, y + .1, z), (x + .8 * r * 2, y + .1, z + 1.2 * r * 2), (x + 2 * r * 2, y + .1, z + 2.6 * r * 2)], r * .85, '#ffb65a', 'glow', taper=(1, .55, .05))
    for x, c in ((-3.2, '#d9603f'), (3.3, '#1f8a9e')):  # people catch it with nets
        colonist(x, -.2, c, 1 if x < 0 else 4, '#2f2540', 'bun' if x < 0 else 'short', 1.4, 12 if x < 0 else -12, ('up', 'up'))
    with at(0, -.7, 0, 1.2):
        box(0, 0, 0, 2.3, 1.3, .95, '#f2b04a', .1), box(0, -.68, .35, 1.9, .06, .25, HULL, .03)
        for k, (x, y, z, r) in enumerate(((-.7, 0, 1.0, .42), (0, -.1, 1.1, .5), (.7, 0, 1.0, .42), (-.3, .3, 1.45, .36), (.4, .2, 1.5, .34))):
            stone(x, y, z, r, '#b7bec4' if k % 2 else '#8f86a8', seed=k, kind='metal')


def card_g3():  # Нові фільтри повітря
    sky('#cfe6e0'), ground('#d7c4e2'), box(0, 5.5, 0, 24, .4, 8, '#dcebe4', .02)
    with at(-1.3, .8, 0, 1.2):  # the big fan
        box(0, .3, 0, 3.6, 1.0, 3.6, HULL, .3), ring(0, -.25, 1.8, 1.4, .2, '#3f8f6b', rot=(90, 0, 0)), ball(0, -.1, 1.8, 1.3, '#4d6a80', s=(1, .12, 1))
        for k in range(5):
            with at(0, -.32, 1.8, ry=72 * k):
                ball(0, 0, .68, .6, SPROUT, s=(.48, .12, 1), rot=(0, 24, 0))
        ball(0, -.4, 1.8, .26, '#f2b04a')
    for x, z in ((-4.6, 2.9), (-4.2, 1.7)):
        props.wind(x, -.6, z, .75, '#ffffff')
    colonist(2.5, .2, '#d9603f', 3, '#2f2540', 'curly', 1.35, -14, ('fwd', 'fwd'))
    with at(2.4, -1.05, 1.0, .9):
        lathe([(0, 0), (.75, 0), (.85, .9)], '#5a3fa6', solid=.1, sub=1)
        for k, c in enumerate(('#ffd46a', '#7fe0d0', '#f29ac0')):
            with at(-.4 + .4 * k, -.05, .95, ry=20 - 20 * k):
                spark(.38, c)
    coins(4.2, -.6, 6, .5), coins(5.1, -.2, 4, .5), sprout(-3.9, -1.0, .8)


def comet(x, y, z, s=1.0):
    far = [ball(x, y, z, .55 * s, '#fff6d8', 'glow')]
    for dz, w, c in ((0, .5, '#cfeefa'), (.3, .3, '#8fd0ee'), (-.3, .3, '#8fd0ee')):
        far.append(tube([(x, y, z + dz * s * .6), (x + 1.8 * s, y, z + (.5 + dz) * s), (x + 4.2 * s, y, z + (1.3 + 1.7 * dz) * s)], w * s, c, 'glow', taper=(1, .7, .05)))
    unshaded(far)


def card_g4():  # Фестиваль комети
    night_light(), sky(NIGHT), stars(), ground('#8272ac'), comet(-3.0, 9, 3.7, 1.25)
    garland(3.7, 1.6, ('#ff8a6a', '#ffd46a', '#7ff0d8'), sag=.5)
    for x in (-5.0, 5.0):
        rod((x, .2, 0), (x, .2, 2.5), .07, '#c9bfe0'), ball(x, .2, 2.75, .34, LAMP, 'glow')
    gang([(-3.6, -.3), (-2.2, -.7), (-.75, -.3), (.75, -.7), (2.2, -.3), (3.6, -.7)], 2, (('up', 'up'), ('up', 'down'), ('down', 'up')), 1.0)


def card_g5():  # Пилова буря
    light(sky='#e8c6b0', sky_power=.75, sun=1.5, sun_col=(1, .85, .7)), sky('#cf9a86'), ground('#c79a94')
    for x, y, z, s, c in ((-5.4, 7, 2.4, 2.6, '#b97c70'), (-1.2, 8.5, 3.0, 2.8, '#c58a7a'), (4.2, 7.5, 2.7, 2.8, '#b97c70'), (6.4, 5, 1.0, 1.8, '#c58a7a')):
        cloud(x, y, z, s, c)
    small(-.3, .8, 1.75, '#5a3fa6', lit=True), small(-4.1, 2.2, 1.1, '#1f8a9e', lit=True), small(3.9, 2.0, 1.2, '#d9603f', lit=True)
    for x, y, z, l in ((-4.4, -1.6, 1.6, 2.2), (-1.6, -2.0, .8, 2.6), (2.6, -1.8, 1.3, 2.4), (.4, -1.8, 3.5, 2.2), (4.2, -1.4, 3.2, 1.8), (-3.6, -1.4, 3.4, 1.6)):
        tube([(x - l / 2, y, z), (x - l * .1, y, z + .16), (x + l / 2, y, z - .02)], .1, '#f0d2c0', taper=(.1, 1, .1))
        for k in range(4):
            ball(x - l / 2 + k * l * .3, y, z - .3 + .1 * (k % 2), .06, '#f7e2d4', seg=10)


def card_g6():  # День висадки
    night_light(), sky(NIGHT), stars(30), ground('#8d7fae')
    with at(0, 2.6, 0, .56):
        lathe([(0, 0), (3.4, 0), (3.0, .6), (0, .6)], PANEL)
        with at(0, 0, .5):
            rocket(HULL, '#d9603f')
    firework(-4.4, 9.5, 3.7, 1.25, '#ffc24a', '#7ff0d8'), firework(4.4, 9.5, 3.75, 1.25, '#ff7ac0', '#ffe3a0')
    small(-4.6, 2.6, .95, '#1f8a9e', lit=True), small(4.6, 2.6, .95, '#5a3fa6', lit=True)
    gang([(-3.5, -.4), (-2.1, -.8), (-.7, -.5), (.7, -.8), (2.1, -.5), (3.5, -.8)], 5, (('up', 'up'), ('up', 'down'), ('down', 'up')), .98)


CARDS = {n[5:]: f for n, f in list(globals().items()) if n.startswith('card_')}


# ---- the hub's sky: a small ship and a drifting shard in place of the boat and the cloud ----

def hub_rock():
    with at(0, 0, .35, 1.7):
        lathe([(0, .16), (.8, .14), (1, 0), (.86, -.28), (.42, -.8), (0, -1.1)], ROCK, seg=9)
    for x, h, c in ((0, 1.7, '#e58bd0'), (.85, 1.1, '#7fd6ea'), (-.8, 1.0, '#b98bea')):
        crystal(x, -.2, h, .36, c, x * 16, z=.5)


# name: (what stands in the frame, (width, height, centre height) of the frame)
HUB = {'ship': (lambda: ship(.6, 0, 0, 1, '#d9603f', ry=-10), (6.2, 3.6, 0)), 'rock': (hub_rock, (4.4, 4.4, 0))}
