"""Pictures of the steam skin «Мідна гавань» (docs/product/steam-skin.md): the 20 cards, the six characters, the signs of
the corners and cells, the centre of the field and its ornament. Everything looks to -y, at the camera.
"""
import math

from clay import (CREAM, DARK, GOLD, GREY, SKIN, WOOD, at, ball, box, hair_cap, lathe, light, ring, rod,
                  shade, sheet, slab, tube)
from props import (bucket, cloud, coins, crowd, firework, garland, gavel, ground, house, paper, person, planks, sky,
                   stall, wind)
from steam_buildings import (BRASS, COPPER, GLASS, IRON, LAMP, STEAM, STONE, VERD, WALL, airship, butterfly, clock, cog,
                             disc, key)

RED, AMBER, GREEN, VIOLET, BLUE, PINK = '#c4463a', '#d99a2e', '#2f8a62', '#6b4fb8', '#2f74b0', '#b8407f'
SKY, STREET, DUSK = '#cfe6e0', '#e2d4bc', '#4a4a80'


# ---- parts ----

def steam(x, y, z, s=1.0, n=4, dx=.25, dz=.42):
    for k in range(n):
        f = k / max(1, n - 1)
        ball(x + dx * k * s, y, z + dz * k * s, (.2 + .2 * f) * s, STEAM, seg=20), ball(x + dx * k * s - .2 * s, y + .1, z + dz * k * s - .08 * s, (.14 + .13 * f) * s, STEAM, seg=16)


def spanner(col=GREY):
    """About 2.4 tall around the origin: an open jaw above, a ring below."""
    slab([(-.17, -.9), (.17, -.9), (.2, .6), (.52, .8), (.56, 1.2), (.3, 1.5), (.22, 1.1), (0, .95), (-.22, 1.1), (-.3, 1.5), (-.56, 1.2), (-.52, .8), (-.2, .6)], .24, col, 'metal', bevel=.04)
    ring(0, -.12, -1.1, .34, .15, col, 'metal', rot=(90, 0, 0))


def oilcan(col=RED, s=1.0):
    """A round oil can about 2 tall, its spout to the left."""
    with at(s=s):
        lathe([(0, 0), (.85, 0), (.9, .12), (.86, .5), (.4, 1.15), (.26, 1.3), (0, 1.3)], col, 'gloss', sub=1), ring(0, 0, .2, .89, .07, BRASS, 'metal')
        lathe([(.3, 1.25), (.34, 1.45), (0, 1.55)], BRASS, 'metal', sub=1)
        tube([(-.35, 0, 1.0), (-.95, 0, 1.55), (-1.45, 0, 2.25)], .12, BRASS, 'metal', taper=(1.6, 1, .55))
        tube([(.3, 0, 1.25), (1.05, 0, 1.35), (1.2, 0, .8), (.8, 0, .35)], .1, BRASS, 'metal')


def drop(x, y, z, s=1.0, col='#f2b63c'):
    lathe([(0, 0), (.2, .06), (.27, .24), (.16, .5), (0, .8)], col, 'gloss', sub=1, s=(s, s, s), pos=(x, y, z))


def bell_head(lit=True):
    """The town's automatons have a desk bell for a head; about 1.5 wide, its neck at the origin."""
    rod((0, 0, -.12), (0, 0, .12), .22, GREY, kind='metal'), box(0, 0, .08, 1.15, .95, .62, CREAM, .24)
    for sx in (-1, 1):
        ring(sx * .27, -.48, .42, .17, .05, BRASS, 'metal', rot=(90, 0, 0)), ball(sx * .27, -.46, .42, .15, LAMP if lit else IRON, 'glow' if lit else 'clay', s=(1, .5, 1 if lit else .25), seg=16)
    tube([(-.16, -.5, .2), (0, -.52, .15), (.16, -.5, .2)], .035, DARK)
    lathe([(.82, .66), (.8, .74), (.66, 1.05), (.36, 1.26), (0, 1.32)], BRASS, 'metal', solid=.06, sub=1), rod((0, 0, 1.28), (0, 0, 1.44), .09, GREY), ball(0, 0, 1.46, .14, BRASS, 'metal', seg=16)


def automaton(x, y, col, s=1.0, rz=0, pose=('down', 'up'), z=0, lit=True, tilt=0, winder=True):
    with at(x, y, z, s, rz=rz):
        for sx in (-1, 1):
            ball(sx * .3, -.1, .13, .26, IRON, s=(1, 1.35, .55), seg=20), rod((sx * .28, 0, .15), (sx * .28, 0, .6), .12, GREY, kind='metal')
        lathe([(0, .5), (.5, .52), (.68, .85), (.62, 1.45), (.36, 1.72), (0, 1.76)], col, sub=1), ring(0, 0, .72, .63, .07, BRASS, 'metal')
        with at(0, -.6, 1.15, rx=-6):
            ring(0, -.03, 0, .25, .05, BRASS, 'metal', rot=(90, 0, 0)), slab(disc(.25), -.06, CREAM, bevel=.01), rod((0, -.09, 0), (.1, -.09, .13), .025, DARK, seg=8)
        hands = {'down': (.98, -.15, .62), 'up': (1.05, -.2, 2.1), 'fwd': (.5, -.85, 1.1)}
        for sx, p in zip((-1, 1), pose):
            h = hands[p]
            tube([(sx * .55, 0, 1.45), (sx * .95, -.05, 1.35 if p != 'down' else 1.1), (sx * h[0], h[1], h[2])], .11, GREY, 'metal'), ball(sx * h[0], h[1], h[2], .18, col, seg=18)
        with at(0, 0, 1.82, ry=tilt):
            bell_head(lit)
        if winder:
            with at(.62, .35, 1.1, .42, ry=90):
                key()


def folk(x, y, top, skin=0, hair='#4a2c1a', style='short', s=1.4, rz=0, pose=('down', 'down'), goggles=False, apron=None, z=0):
    person(x, y, top, skin, hair, style, s, rz, pose, apron=apron, z=z)
    if goggles:
        with at(x, y, z, s, rz=rz):
            with at(0, 0, 1.9, .62):
                eyepieces(.72, .24)


def eyepieces(z, r, y=-.88):
    """Work goggles on the forehead: their strap goes round the hair."""
    tube([(1.13 * math.cos(math.radians(a)), 1.1 * math.sin(math.radians(a)), z - .06) for a in range(0, 360, 15)], .07, '#7a4a2a', closed=True)
    for sx in (-1, 1):
        with at(sx * r * 1.2, y, z, rx=-30, rz=sx * 14):
            ring(0, -.06, 0, r, r * .3, BRASS, 'metal', rot=(90, 0, 0)), ball(0, -.02, 0, r, GLASS, 'gloss', s=(1, .4, 1), seg=22)


def town(places=((-4.6, 5.4, 1.0, RED), (-1.7, 6.4, .95, BLUE), (1.5, 6.0, 1.05, AMBER), (4.7, 5.4, 1.0, GREEN)), lit=False):
    for x, y, s, c in places:
        with at(x, y, 0, s):
            house(WALL, c, lit=lit, door=shade(c, .8), shutters=shade(c, 1.15), rh=1.35)
        steam(x + .28 * 3.2 * s, y + .2, 3.95 * s, .62 * s, 3)


def day(soil=STREET, col=SKY, houses=True, far=True):
    light(), sky(col), ground(soil)
    if houses:
        town()
    if far:
        with at(-4.0, 9.5, 5.0, .16, ry=-4):
            airship(BLUE)
        cloud(3.0, 10, 5.2, .7), cloud(-.6, 10.5, 4.6, .5)


def crate(x, y, s=1.0, z=0, col='#c98a4e', rz=0):
    with at(x, y, z, s, rz=rz):
        box(0, 0, 0, 1.2, 1.0, 1.0, col, .06)
        for zz in (.06, .78):
            box(0, -.5, zz, 1.24, .08, .16, shade(col, 1.2), .03)


# ---- the 20 cards ----

def card_1():  # Рідкісний гвинтик
    day()
    with at(-1.3, -.2, 0):
        lathe([(0, 0), (1.5, 0), (1.45, .55), (0, .6)], WOOD), ball(0, 0, .7, 1.35, RED, s=(1, 1, .32))
        with at(0, 0, .95, 1.1, ry=14):  # the screw, as tall as its buyer
            lathe([(0, 0), (.16, .15), (.4, .55), (.42, 1.9), (0, 1.9)], BRASS, 'metal')
            tube([((.46 if k > 5 else .2 + .05 * k) * math.cos(k * .55), (.46 if k > 5 else .2 + .05 * k) * math.sin(k * .55), .2 + 1.6 * k / 62) for k in range(63)], .075, COPPER, 'metal')
            lathe([(0, 1.85), (.95, 1.9), (.98, 2.1), (.6, 2.42), (0, 2.5)], BRASS, 'metal', sub=1), box(0, 0, 2.36, 1.5, .2, .2, IRON, .03)
    for x, z, r in ((-3.4, 3.4, .16), (.6, 3.7, .13), (-3.1, 1.9, .1), (.75, 2.2, .11)):
        with at(x, -.6, z):
            slab([(r * q * math.cos(k * math.pi / 4), r * q * math.sin(k * math.pi / 4)) for k, q in enumerate((2, .6) * 4)], .06, '#fff3c0', 'glow', bevel=.01)
    folk(2.5, -.3, VIOLET, 3, '#2b211d', 'bun', 1.5, -22, ('fwd', 'up'), goggles=True)
    with at(1.25, -1.0, 2.95, .9, ry=-24):  # her magnifying glass
        ring(0, 0, 0, .5, .09, BRASS, 'metal', rot=(90, 0, 0)), ball(0, 0, 0, .48, GLASS, 'gloss', s=(1, .12, 1)), rod((0, 0, -.55), (0, 0, -1.2), .09, WOOD)


def card_2():  # Застрягло в трубі
    light(), sky('#e9d8c0'), ground('#c9a884'), box(0, 5, 0, 24, .4, 9, '#efe0c6', .02)
    for x, c in ((-5.2, VERD), (4.9, COPPER)):
        tube([(x, 4, 0), (x, 4, 7)], .32, c, 'metal'), ring(x, 4, 2.4, .36, .12, BRASS, 'metal')
    tube([(-6.5, 3, 3.4), (-3.8, 2.6, 3.4), (-2.2, 1.4, 3.0), (-1.4, .2, 2.2)], .92, '#a9dcd8', 'gloss'), ring(-1.32, .1, 2.12, .95, .2, BRASS, 'metal', rot=(119, 0, 34))
    rod((-4.75, 2.75, 3.4), (-4.45, 2.75, 3.4), 1.05, BRASS, kind='metal')
    with at(-1.0, -.45, 1.75, 1.0, ry=24, rz=20):  # the gift
        box(0, 0, -.55, 1.25, 1.1, 1.1, PINK, .08), box(0, 0, -.57, .26, 1.14, 1.14, '#ffe3a0', .03), box(0, 0, -.13, 1.29, 1.14, .26, '#ffe3a0', .03)
        for sx in (-1, 1):
            ring(sx * .24, 0, .68, .2, .08, '#ffe3a0', rot=(90, sx * 30, 0))
    folk(1.7, -.7, GREEN, 0, '#8a3f22', 'curly', 1.5, -34, ('fwd', 'fwd'))
    with at(4.0, -.9, 0, 1.0, rz=-12):  # the capsule that came before
        rod((-.6, 0, .42), (.6, 0, .42), .4, '#a9dcd8', kind='gloss')
        for sx in (-1, 1):
            rod((sx * .5, 0, .42), (sx * .85, 0, .42), .46, BRASS, .3, kind='metal')


def dancer(s=1.0):
    with at(s=s):
        rod((0, 0, 0), (0, 0, .5), .05, '#f0c3a0'), lathe([(.62, .48), (.42, .7), (.14, .82), (.16, 1.15), (0, 1.24)], '#ffffff', sub=1), ball(0, 0, 1.44, .2, '#f0c3a0'), ball(0, .04, 1.53, .2, '#6b3a20', s=(1, 1, .85)), ball(0, .06, 1.75, .1, '#6b3a20')
        for sx in (-1, 1):
            tube([(sx * .13, 0, 1.12), (sx * .38, -.04, 1.42), (sx * .12, -.04, 1.9)], .05, '#f0c3a0')


def note(x, y, z, s=1.0, col=VIOLET):
    with at(x, y, z, s, ry=8):
        ball(0, 0, 0, .17, col, s=(1.25, .6, .9)), rod((.18, 0, 0), (.18, 0, .72), .045, col), tube([(.18, 0, .72), (.42, 0, .6), (.46, 0, .36)], .06, col, taper=(1, .9, .3))


def card_3():  # Іржаве диво
    day()
    with at(-.6, 0, 0, 1.25):
        box(0, 0, 0, 2.7, 1.9, 1.2, '#b5623a', .12), box(0, -.98, .25, 2.2, .08, .7, '#d08a5c', .04), box(0, 0, 1.12, 2.4, 1.6, .16, PINK, .05)
        with at(0, .95, 1.2, rx=-16):
            box(0, .1, 0, 2.7, .24, 1.9, '#b5623a', .1), box(0, -.04, .15, 2.3, .08, 1.55, '#f6d7e6', .04)
        for sx in (-1, 1):
            for z in (.1, .95):
                box(sx * 1.2, -.95, z, .34, .14, .2, BRASS, .04, 'metal')
        with at(0, -.1, 1.25, 1.05):
            dancer()
        with at(1.36, -.2, .65):
            rod((0, 0, 0), (.4, 0, 0), .07, BRASS, kind='metal'), rod((.4, 0, 0), (.4, 0, .4), .07, BRASS, kind='metal'), ball(.5, 0, .42, .13, RED)
    note(-3.3, -.6, 2.7, 1.1), note(-2.8, -.5, 3.7, .9, BLUE), note(1.6, -.4, 3.7, 1.0, GREEN)
    folk(3.4, -.3, AMBER, 1, '#2b211d', 'long', 1.45, -18, ('up', 'hip'))
    for k, (x, y) in enumerate(((-3.0, -1.3), (1.3, -1.7), (-2.0, -1.9))):  # flakes of rust
        ball(x, y, .06, .17, '#b5623a', s=(1.4, 1, .4), seg=10)


def teapot(col=RED, legs=False, lid=CREAM, s=1.0):
    """About 2 tall, its spout to the left."""
    with at(s=s):
        lathe([(0, .1), (.75, .12), (1.1, .5), (1.16, .95), (.95, 1.35), (.6, 1.55), (0, 1.6)], col, 'gloss', sub=1), ring(0, 0, .95, 1.15, .07, lid)
        lathe([(.68, 1.5), (.55, 1.75), (0, 1.9)], lid, sub=1), ball(0, 0, 1.99, .16, BRASS, 'metal')
        tube([(-1.0, 0, .7), (-1.5, 0, .95), (-1.65, 0, 1.4), (-1.95, 0, 1.7)], .23, col, 'gloss', taper=(1.4, 1, .75, .6)), tube([(.95, 0, 1.35), (1.6, 0, 1.45), (1.75, 0, .95), (1.1, 0, .5)], .14, lid)


def card_4():  # Чайник-утікач
    day(houses=False), town(((-5.0, 5.6, 1.0, BLUE), (5.2, 5.4, 1.0, AMBER)))
    with at(1.2, 2.6, 0, 1.25):  # the shop window it went through
        box(0, 0, 0, 4.6, .8, 3.6, WALL, .1), box(0, -.12, 3.4, 5.0, 1.1, .3, GREEN, .08), box(0, -.42, .7, 3.7, .1, 2.2, IRON, .02)
        slab([(-1.85, .7), (-1.85, 2.9), (-.9, 2.9), (-1.2, 2.2), (-.5, 1.9), (-1.1, 1.3), (-.6, .7)], -.55, GLASS, 'gloss', bevel=.01), slab([(1.85, .7), (1.85, 2.9), (.7, 2.9), (1.1, 2.3), (.5, 1.7), (1.2, 1.4), (.8, .7)], -.55, GLASS, 'gloss', bevel=.01)
    for x, y, r in ((-.2, .2, 20), (.9, -.3, 70), (1.9, .3, 130), (.3, 1.0, 200)):
        with at(x, y, .05, .4, rz=r):
            slab([(-.5, -.3), (.6, -.1), (0, .6)], .08, GLASS, 'gloss', face='xy', bevel=.01)
    with at(-2.3, -.6, .62, 1.12, ry=-10):
        teapot()
        for sx, a in ((-1, -38), (1, 34)):
            with at(sx * .4, 0, .2, ry=a):
                rod((0, 0, 0), (0, 0, -.62), .1, BRASS, kind='metal'), ball(-.12, -.05, -.66, .2, IRON, s=(1.4, 1, .6))
        for sx in (-.42, .22):
            ball(sx, -1.02, 1.2, .16, '#ffffff', s=(1, .5, 1)), ball(sx - .05, -1.1, 1.2, .08, DARK, 'gloss', seg=12)
        with at(.5, -.3, 1.72, .5, ry=30):
            key()
    steam(-4.35, -.6, 2.9, .8, 3, -.2), wind(.1, -1.0, 1.3, .7), folk(4.3, -.3, VIOLET, 4, '#1e1a18', 'short', 1.4, -20, ('up', 'up'))


def scooter(col=GREEN):
    """A wind-up scooter, its front to the left; about 3 long."""
    for x in (-1.2, 1.2):
        with at(x, 0, .42):
            cog(.45, .16, IRON, 12), ball(0, -.12, 0, .14, BRASS, 'metal')
    slab([(-1.1, .52), (1.3, .52), (1.5, .95), (.9, .95), (.6, .72), (-.9, .72)], .5, col, bevel=.06), box(.95, 0, .92, .95, .5, .16, '#7a4a2a', .07)
    rod((-1.2, 0, .45), (-.85, 0, 2.2), .08, BRASS, kind='metal'), rod((-.85, -.5, 2.2), (-.85, .5, 2.2), .07, IRON), ball(-1.08, -.02, 1.7, .22, LAMP, 'glow'), ring(-1.08, 0, 1.7, .24, .05, BRASS, 'metal', rot=(0, 80, 0))


def card_5():  # Лопнула пружина
    light(), sky(SKY), box(0, 10, -1, 40, 8, .9, '#8fc4b6', .02, 'gloss'), town(((-5.4, 9.5, 1.1, RED), (-2.0, 10, 1.0, VIOLET), (5.6, 9.5, 1.1, AMBER)))
    box(0, 0, -.6, 30, 6.4, .6, '#c98a5a', .05)
    for k in range(15):
        box(-7 + k, 0, -.02, .9, 6.3, .06, ('#d79c6a', '#cf9260')[k % 2], .02)
    for k in range(8):
        rod((-7 + 2 * k, 2.8, 0), (-7 + 2 * k, 2.8, 1.5), .12, BLUE)
    for z in (.85, 1.5):
        rod((-8, 2.8, z), (8, 2.8, z), .09, BLUE)
    with at(-1.3, -.2, 0, 1.3):
        scooter()
        tube([(.55 + .1 * k * .22 + .22 * math.cos(k * .62), -.1 + .22 * math.sin(k * .62), 1.05 + .034 * k) for k in range(48)], .055, BRASS, 'metal')  # out it jumps
    folk(3.1, -.2, RED, 2, '#c0782f', 'curly', 1.5, -26, ('up', 'hip'), goggles=True)
    with at(1.4, -1.7, .12, .6, ry=75, rz=20):
        spanner()


def card_6():  # Сажа в димарях
    light(), sky('#d9e4dc')
    for x, y, z, c in ((-3.6, 3.0, -1.2, BLUE), (3.9, 3.4, -1.0, GREEN), (.2, 1.2, -1.5, RED)):  # rooftops
        slab([(x - 3.4, -3 + z), (x + 3.4, -3 + z), (x + 3.4, z + .6), (x, z + 2.7), (x - 3.4, z + .6)], 3.0, c, bevel=.1)
        for ob in _last(1):
            ob.location.y += y
        for k in range(4):
            for sx in (-1, 1):
                rod((x + sx * 3.4, y - .04, z + .6 - .55 * k), (x, y - .04, z + 2.7 - .55 * k), .08, shade(c, 1.2))
    for x, y, z, h in ((-4.4, 2.2, .3, 2.0), (-2.4, 1.7, .4, 1.6), (4.0, 2.4, .7, 1.8)):
        with at(x, y, z):
            rod((0, 0, 0), (0, 0, h), .42, COPPER, .36, kind='metal'), ring(0, 0, h, .42, .12, IRON)
            for sx in (-1, 1):
                tube([(sx * .1, -.44, h * .66), (sx * .2, -.44, h * .72), (sx * .3, -.42, h * .64)], .035, DARK)
            ball(0, -.46, h * .45, .1, DARK, s=(1, .5, 1.2))
            for k, (dx, dz, r) in enumerate(((0, .35, .34), (.3, .65, .42), (-.25, .85, .36), (.15, 1.15, .46), (.6, 1.1, .3))):
                ball(dx, 0, h + dz, r, ('#6b645f', '#7d7570')[k % 2], seg=18)
    folk(.6, -.6, AMBER, 5, '#1e1a18', 'scarf', 1.5, -8, ('up', 'hip'), z=1.05 - .3)
    rod((-.62, -.95, .9), (-.72, -.95, 4.3), .06, WOOD)
    with at(-.72, -.95, 4.1):  # her brush
        for k in range(14):
            a = math.tau * k / 14
            tube([(0, 0, 0), (.62 * math.cos(a), .62 * math.sin(a), .1)], .055, IRON, taper=(1, .7))


def _last(n):
    import bpy
    return list(bpy.context.collection.objects)[-n:]


def card_7():  # Торги на палубі
    light(), sky('#bfe0ea'), cloud(-5, 9, 1.4, 1.4), cloud(5.2, 9, 2.0, 1.2), cloud(.4, 10, .8, 1.6)
    box(0, 0, -.5, 13, 5, .5, '#b0713f', .1)
    for k in range(9):
        box(0, -2.2 + k * .55, -.02, 12.9, .5, .05, ('#d79c6a', '#cf9260')[k % 2], .02)
    for k in range(9):
        rod((-6 + 1.5 * k, 2.3, 0), (-6 + 1.5 * k, 2.3, 1.2), .09, BRASS, kind='metal')
    rod((-6.4, 2.3, 1.2), (6.4, 2.3, 1.2), .12, BRASS, kind='metal')
    ball(0, 1.2, 6.55, 1, RED, s=(9.0, 2.6, 2.3), seg=64)  # the balloon overhead
    for x in (-5.0, -2.5, 0, 2.5, 5.0):
        q = math.sqrt(max(0, 1 - (x / 9) ** 2))
        ring(x, 1.2, 6.55, 2.42 * q, .13, CREAM, rot=(0, 90, 0), s=(1, 1, 1))
    for x in (-5.4, 5.4):
        rod((x, 1.9, 1.2), (x * .93, 1.4, 4.9), .06, IRON)
    garland(4.0, 1.4, (AMBER, GREEN, BLUE), sag=.45)
    with at(-1.0, .5, 0, .93):
        lathe([(0, 0), (1.25, 0), (1.15, .6), (0, .65)], VIOLET), ring(0, 0, .58, 1.15, .09, BRASS, 'metal')
        automaton(0, 0, RED, 1.05, 0, ('down', 'up'), z=.6)
        with at(1.15, -.35, 3.0, .6, ry=-28):
            gavel()
    crowd([(1.7, .4), (2.9, .8), (4.1, .4), (2.3, -.8), (3.6, -.9), (-3.2, .4), (-4.4, .8), (-3.7, -.9)], 1, (('up', 'down'), ('down', 'down'), ('down', 'up')), .92)


def card_8():  # Бригада автоматів
    day(houses=False), town(((-5.2, 5.6, 1.0, BLUE), (5.3, 5.6, 1.0, RED)))
    with at(0, 2.4, 0, 1.25):  # a house half built
        box(0, 0, 0, 3.6, 2.2, .25, STONE, .05)
        for sx in (-1, 1):
            for y in (-.95, .95):
                rod((sx * 1.6, y, .2), (sx * 1.6, y, 2.1), .11, '#c98a4e')
            slab([(sx * 1.75, 2.05), (0, 3.2), (0, 3.0), (sx * 1.55, 2.0)][::sx], 2.1, '#c98a4e', bevel=.03)
        box(0, 1.0, .2, 3.2, .16, 1.2, '#d3764c', .03), box(0, -.95, 2.0, 3.5, .18, .18, '#c98a4e', .03)
    automaton(-3.0, -.5, BLUE, 1.32, 14, ('down', 'up')), automaton(3.0, -.5, GREEN, 1.32, -14, ('up', 'down')), automaton(.1, -.9, AMBER, 1.15, 0, ('fwd', 'fwd'))
    with at(-1.55, -1.1, 3.2, .75, ry=12):
        spanner()
    with at(1.55, -1.1, 2.75, .72):
        oilcan(RED)
    with at(.1, -2.0, 1.15, .8):
        planks(3, 2.2)


def wagon(col=RED, driver=None):
    """A steam cart, its front to the left; about 4 long."""
    for x, r in ((-1.25, .55), (1.05, .85)):
        for y in (-.75, .75):
            with at(x, y, r):
                ring(0, 0, 0, r - .1, .11, IRON, rot=(90, 0, 0)), ball(0, 0, 0, .17, BRASS, 'metal')
                for k in range(4):
                    with at(ry=45 * k):
                        rod((0, 0, -r + .1), (0, 0, r - .1), .05, col, seg=10)
    box(.1, 0, .75, 3.5, 1.3, .3, col, .1)
    rod((-1.9, 0, 1.55), (-.1, 0, 1.55), .58, COPPER, kind='metal')
    for x in (-1.85, -1.0, -.15):
        ring(x, 0, 1.55, .59, .08, BRASS, 'metal', rot=(0, 90, 0))
    ball(-1.95, 0, 1.55, .5, BRASS, 'metal', s=(.35, 1, 1)), rod((-1.35, 0, 2.0), (-1.35, 0, 3.0), .19, IRON, .24), ring(-1.35, 0, 3.0, .25, .07, BRASS, 'metal')
    box(1.2, 0, 1.0, 1.2, 1.3, .55, '#7a4a2a', .12), box(1.75, 0, 1.0, .22, 1.3, 1.4, '#7a4a2a', .1)
    rod((.1, 0, 1.4), (.45, 0, 2.0), .06, BRASS, kind='metal'), ring(.48, 0, 2.05, .3, .06, IRON, rot=(0, -35, 0))


def card_9():  # Повний пар
    day()
    with at(.2, -.2, 0, 1.12):
        person(1.15, 0, BLUE, 1, '#8a3f22', 'curly', 1.15, -50, ('fwd', 'up'), z=1.05), wagon()
        steam(-1.35, 0, 3.35, 1.5, 5, .62, .22)
    for x, z in ((4.6, 1.2), (4.9, 2.1), (4.2, .5)):
        wind(x, -.9, z, .75)
    for k in range(7):
        ball(3.2 + .5 * k, -.9 + .3 * (k % 2), .15, .22 - .015 * k, '#efe6d6', seg=14)


def organ(s=1.0):
    with at(s=s):
        box(0, 0, 0, 6.4, 1.6, 1.7, WALL, .12), box(0, 0, 1.6, 6.8, 1.9, .3, PINK, .1), box(0, -1.0, .75, 2.6, .7, .28, PINK, .06), box(0, -1.05, 1.03, 2.4, .5, .08, '#fffdf6', .02)
        for k in range(9):
            box(-1.0 + k * .25, -.98, 1.1, .1, .3, .06, DARK, .01)
        for k in range(-4, 5):
            h = 3.0 - .42 * abs(k)
            rod((k * .7, .05 * abs(k), 1.9), (k * .7, .05 * abs(k), 2.2), .13, BRASS, .3, kind='metal'), rod((k * .7, .05 * abs(k), 2.2), (k * .7, .05 * abs(k), 2.2 + h), .3, BRASS if k % 2 else PINK, kind='metal' if k % 2 else 'gloss'), ring(k * .7, .05 * abs(k), 2.2 + h, .28, .06, CREAM)
            ball(k * .7, -.28 + .05 * abs(k), 2.6, .16, DARK, s=(1, .4, .6), seg=12)
            if k % 2 == 0:
                steam(k * .7, .1, 2.45 + h, .55, 3, .12)


def card_10():  # Місце в першому ряду
    light(sky='#ffe2c4', sky_power=.7, sun=2.4), sky('#7a3f66'), ground('#a8604e')
    box(0, 3.5, 0, 12, 4, .6, '#c98a5a', .08)
    with at(0, 3.2, .6, .86):
        organ()
    for sx in (-1, 1):  # curtains
        sheet([[(sx * (3.7 + i * .3), 1.7 + .16 * math.sin(i * 1.9), z) for z in (0, 2, 4, 6.5)] for i in range(13)], RED, .14)
    for k in range(7):  # the front row; one seat is free
        x = -4.2 + 1.4 * k
        box(x, -1.4, .3, 1.1, .3, 1.25, '#9c2f4e' if k != 4 else AMBER, .16), box(x, -1.05, .3, 1.1, .8, .35, '#9c2f4e' if k != 4 else AMBER, .1)
    crowd([(-4.2, -.75), (-2.8, -.75), (-1.4, -.75), (0, -.75), (2.8, -.75), (4.2, -.75)], 3, (('up', 'down'), ('down', 'down')), .72, 180)
    with at(1.4, -1.6, 1.72, .5, rx=-8):
        paper(1.4, .9, 2)


def bird(col='#3f9fa8'):
    """A brass-winged wind-up bird, its beak to the left; about 3 long."""
    ball(0, 0, 1.25, 1.0, col, s=(1.25, .95, 1)), ball(-.95, 0, 2.15, .66, col), lathe([(.2, 0), (0, .62)], AMBER, pos=(0, 0, 0))
    ob = _last(1)[0]
    ob.rotation_euler, ob.location = (0, math.radians(-90), 0), ob.location
    ball(-1.1, -.55, 2.3, .16, '#ffffff', s=(1, .5, 1)), ball(-1.14, -.63, 2.3, .085, DARK, 'gloss', seg=12), ring(-1.1, -.56, 2.3, .18, .04, BRASS, 'metal', rot=(90, 0, 0))
    for k, (a, l) in enumerate(((10, 1.35), (-8, 1.2), (-26, 1.0))):
        with at(.1, -.88 - .03 * k, 1.5, ry=a + 8):
            slab([(0, .22), (l * .8, .2), (l, 0), (l * .8, -.2), (0, -.22)], .1, (BRASS, COPPER, BRASS)[k], 'metal', bevel=.03)
    for a in (-6, 12, 30):
        with at(1.0, .004 * a, 1.35, ry=-a):
            slab([(0, .16), (1.25, .24), (1.35, 0), (1.25, -.2), (0, -.14)], .16, shade(col, 1 + a / 160), bevel=.05)
    for x in (-.25, .25):
        rod((x, -.2, .4), (x, -.2, 0), .07, BRASS, kind='metal'), ball(x - .12, -.25, .05, .16, BRASS, 'metal', s=(1.6, 1, .5), seg=12)
    with at(.3, 0, 2.55, .75):
        key()


def card_11():  # Заводна пташка
    light(sky='#f6cfae', sky_power=.7, sun=2.5, sun_col=(1, .86, .7), frm=(-1.1, -.9, .8)), sky('#f0b896'), ground('#d9bfa0'), town(((-5.2, 6, 1.0, VIOLET), (-2.2, 7, .9, RED), (5.6, 6, 1.0, BLUE)), lit=True)
    with at(2.4, 4.0, 0):  # the square with the key
        lathe([(0, 0), (2.0, 0), (1.9, .4), (0, .5)], STONE), lathe([(0, .5), (1.4, .5), (1.3, .85), (0, .9)], RED)
        with at(0, 0, 2.4, 1.05):
            key()
    with at(-1.6, -.4, 0, 1.12):
        bird()
    with at(-3.24, -.4, 2.36, 1.1):
        slab([(.25, .22), (.25, -.22), (-.5, 0)], .3, AMBER, bevel=.05)
    note(-4.4, -.6, 2.6, 1.0, VIOLET), note(-4.9, -.6, 3.5, .8, PINK), folk(3.6, -.8, GREEN, 0, '#4a2c1a', 'bun', 1.4, -26, ('hip', 'up'))


def card_12():  # Закінчився завод
    light(sky='#cfcbe6', sky_power=.75, sun=1.7), sky('#8f8fbe'), ground('#b8acc4'), town(((-5.0, 6, 1.0, BLUE), (-1.6, 7, 1.0, VIOLET), (2.4, 7, .95, GREEN), (5.6, 6, 1.0, RED)), lit=True)
    with at(-.6, 0, 0):  # it dozed off on a bench
        box(0, .2, .75, 4.6, 1.2, .22, '#c98a4e', .06), box(0, .8, 1.2, 4.6, .16, 1.0, '#c98a4e', .06)
        for x in (-1.9, 1.9):
            box(x, .2, 0, .22, 1.0, .8, IRON, .05)
        with at(-.3, -.05, .72, 1.45, ry=9):
            lathe([(0, .15), (.5, .16), (.68, .5), (.62, 1.1), (.36, 1.36), (0, 1.4)], AMBER, sub=1), ring(0, 0, .38, .64, .07, BRASS, 'metal')
            for sx in (-1, 1):
                tube([(sx * .3, -.3, .25), (sx * .34, -.85, .22), (sx * .36, -.9, -.4)], .12, GREY, 'metal'), ball(sx * .36, -1.0, -.42, .24, IRON, s=(1, 1.35, .6), seg=18)
                tube([(sx * .55, 0, 1.1), (sx * .95, -.1, .6), (sx * .9, -.3, .1)], .11, GREY, 'metal'), ball(sx * .9, -.3, .02, .18, AMBER, seg=18)
            with at(-.05, -.12, 1.42, rx=14, ry=-22):
                bell_head(False)
            with at(.66, .1, .8, .55, ry=90):
                key(1, RED)
    for x, z, s in ((-2.4, 3.7, .5), (-3.2, 4.15, .36)):  # z-z
        with at(x, -.6, z, s, ry=-10):
            tube([(-.45, 0, .5), (.45, 0, .5), (-.45, 0, -.5), (.45, 0, -.5)], .11, '#ffffff', 'glow')
    with at(3.5, .2, 0):
        rod((0, 0, 0), (0, 0, 3.2), .09, IRON), ball(0, 0, 3.5, .34, LAMP, 'glow'), lathe([(.42, 0), (0, .35)], IRON, pos=(0, 0, 3.75), solid=.05)
    butterfly_at(2.0, -1.2, 1.3, .2)


def butterfly_at(x, y, z, s, ry=12):
    with at(x, y, z, ry=ry):
        butterfly('#3f9a70', '#ffe9b0', s)


def card_13():  # Гак дирижабля
    light(), sky('#bfe0ea'), ground('#a9c79a'), town(((-5.2, 9, .8, RED), (-3.2, 10, .75, AMBER), (5.0, 9.4, .8, VIOLET))), cloud(4.8, 8, 3.9, .8), cloud(-5.0, 8, 4.4, .6)
    with at(.2, .8, 5.5, .4, ry=-3):
        airship(BLUE)
    rod((.9, .4, 3.0), (.9, -.2, 2.6), .05, IRON), tube([(.9, -.2, 2.65), (.9, -.2, 2.45), (1.16, -.2, 2.2), (.9, -.2, 1.96), (.64, -.2, 2.2)], .09, BRASS, 'metal', taper=(1, 1, 1.1, .9, .4))
    folk(.05, 0, RED, 3, '#2b211d', 'curly', .98, 0, ('down', 'up'), z=.35)
    ball(.05, 0, 0, .5, '#8fb083', s=(1, .8, .06))
    for x in (-1.9, 2.6):
        wind(x, -.6, .8, .7)


def card_14():  # Повна маслянка
    light(), sky('#e9d8c0'), ground('#c9a884'), box(0, 5, 0, 24, .4, 9, '#efe0c6', .02)
    for x, z, r, c, m in ((-4.6, 3.6, 1.3, COPPER, 'metal'), (-2.6, 4.3, .8, BRASS, 'metal'), (4.8, 3.9, 1.2, VERD, 'clay')):
        with at(x, 4.6, z):
            cog(r, .3, c, 12, m)
    lathe([(0, 0), (2.0, 0), (1.95, .6), (0, .65)], WOOD, pos=(-1.2, 0, 0))
    with at(-.9, -.1, .62, 1.55):
        oilcan(RED)
    drop(-3.3, -.2, 3.2, 1.1), drop(-3.5, -.2, 2.1, .8)
    folk(3.0, -.3, GREEN, 4, '#1e1a18', 'bun', 1.5, -20, ('up', 'hip'), goggles=True, apron='#8a5a34')


def flying(x, y, z, s, col, ry=0, flag=None):
    with at(x, y, z, s, ry=ry, rz=180):
        airship(col)
    if flag:
        for k in range(3):
            with at(x - s * (9.6 + 2.2 * k), y, z - .5 * s):
                rod((0, 0, 1.0 * s), (2.4 * s, 0, 1.0 * s), .04, IRON, seg=8), slab([(0, 1.0 * s), (1.8 * s, 1.0 * s), (.9 * s, -.9 * s)], .05, flag[k], bevel=.01)


def card_g1():  # Парад дирижаблів
    light(), sky('#bfe0ea'), ground(STREET), town(((-5.0, 6, .8, RED), (-2.5, 6.6, .75, BLUE), (0, 6, .8, GREEN), (2.6, 6.6, .75, VIOLET), (5.1, 6, .8, AMBER))), cloud(-1, 11, 5.4, .8), cloud(5.2, 11, 5.0, .7)
    flying(-2.6, 1.0, 3.9, .24, RED, 3, (AMBER, CREAM, RED)), flying(3.3, .4, 3.5, .27, GREEN, -3, (CREAM, AMBER, GREEN)), flying(.4, 4, 5.0, .17, VIOLET, 2)
    crowd([(-4.4, -.9), (-3.1, -1.3), (-1.8, -.9), (-.5, -1.3), (.8, -.9), (2.1, -1.3), (3.4, -.9), (4.7, -1.3)], 2, (('up', 'down'), ('up', 'up'), ('down', 'up')), .74)


def card_g2():  # Караван з міддю
    day()
    with at(-2.7, -.1, 0, .92):
        person(1.15, 0, GREEN, 2, '#1e1a18', 'short', 1.1, -50, ('fwd', 'fwd'), z=1.05), wagon(BLUE), steam(-1.35, 0, 3.3, 1.1, 4, .45, .3)
    rod((-.9, -.1, .75), (.4, -.1, .75), .08, IRON)
    with at(2.5, -.1, 0, 1.0):  # the cart
        for x in (-1.2, 1.3):
            for y in (-.8, .8):
                with at(x, y, .5):
                    ring(0, 0, 0, .42, .1, IRON, rot=(90, 0, 0)), ball(0, 0, 0, .15, BRASS, 'metal'), rod((-.4, 0, 0), (.4, 0, 0), .04, RED, seg=8), rod((0, 0, -.4), (0, 0, .4), .04, RED, seg=8)
        box(0, 0, .75, 4.0, 1.6, .22, '#b0713f', .06)
        for k in range(4):
            rod((-1.8, -.5 + .34 * k, 1.17), (.3, -.5 + .34 * k, 1.17), .17, COPPER, kind='metal')
        for k in range(3):
            rod((-1.8, -.33 + .34 * k, 1.47), (.3, -.33 + .34 * k, 1.47), .17, COPPER, kind='metal')
        for z, r in ((1.12, .62), (1.38, .6), (1.64, .56)):
            ring(1.2, 0, z, r, .15, COPPER, 'metal')
        for k in range(9):
            ball(1.0 + .2 * (k % 3), -.25 + .22 * (k // 3), 1.62, .13, BRASS, 'metal', s=(1, 1, .7), seg=12)


def boiler(s=1.0, hole=False):
    with at(s=s):
        for sx in (-1, 1):
            rod((sx * 1.1, -.5, 0), (sx * .9, -.4, .7), .2, IRON)
        lathe([(0, .4), (1.0, .55), (1.6, 1.2), (1.75, 2.0), (1.5, 2.9), (.8, 3.5), (0, 3.65)], COPPER, 'metal', sub=1)
        for z, r in ((1.2, 1.62), (2.85, 1.54)):
            ring(0, 0, z, r, .1, IRON)
            for k in range(18):
                a = math.tau * k / 18
                ball((r + .08) * math.cos(a), (r + .08) * math.sin(a), z, .07, BRASS, 'metal', seg=10)
        with at(0, -1.68, 2.05):
            ring(0, 0, 0, .58, .1, BRASS, 'metal', rot=(90, 0, 0)), slab(disc(.58), -.1, CREAM, bevel=.01), rod((0, -.14, 0), (.24, -.14, .3), .045, RED, seg=10), ball(0, -.15, 0, .08, DARK)


def card_g3():  # Нова труба для казана
    day(houses=False), town(((-5.4, 6, 1.0, BLUE), (5.4, 6, 1.0, VIOLET)))
    with at(-.3, 1.4, 0, 1.12):
        boiler()
        tube([(1.5, 0, 2.6), (2.5, 0, 2.7), (2.7, 0, 2.2)], .26, COPPER, 'metal'), ring(2.72, 0, 2.14, .28, .08, IRON), tube([(2.7, 0, .7), (2.7, 0, 0)], .26, COPPER, 'metal'), ring(2.7, 0, .74, .28, .08, IRON)
        steam(2.75, -.1, 1.75, .7, 4, .35, .12)
    with at(3.7, -.9, 0, 1.0, rz=8):  # the new pipe
        tube([(-1.2, 0, .3), (.9, 0, .3), (1.25, 0, .6), (1.25, 0, 1.2)], .28, BRASS, 'metal')
        rod((-1.32, 0, .3), (-1.12, 0, .3), .4, RED)
    folk(-3.9, -.6, GREEN, 2, '#4a2c1a', 'long', 1.25, 20, ('fwd', 'fwd')), folk(-2.4, -1.2, RED, 5, '#1e1a18', 'short', 1.25, 12, ('down', 'fwd'))
    with at(-1.0, -1.7, 0, .8):
        bucket(BLUE), coins(0, 0, 6, .36, .82)
    coins(.1, -1.9, 4, .4)


def card_g4():  # Ярмарок винаходів
    day(houses=False), town(((-5.4, 7, 1.0, VIOLET), (0, 7.6, 1.0, GREEN), (5.4, 7, 1.0, BLUE))), garland(4.1, 1.2, (RED, AMBER, BLUE, GREEN), sag=.5)
    for x, c in ((-3.3, RED), (3.3, BLUE)):
        with at(x, 1.5, 0, 1.15):
            stall(c, 2.7, None)
            for k, (dx, q) in enumerate(((-.85, .32), (0, .4), (.85, .32))):
                with at(dx, -.35, .95 + q):
                    cog(q, .16, (BRASS, COPPER, VERD)[(k + (x > 0)) % 3], 9, 'metal' if (k + (x > 0)) % 3 < 2 else 'clay')
    with at(0, .9, 0):  # the prize machine
        lathe([(0, 0), (1.1, 0), (1.05, .5), (0, .55)], VIOLET), n_spring(0, 0, .5, 1.3, .4)
        with at(0, 0, 2.5, .34):
            butterfly('#e8785a', '#ffe9b0')
    crowd([(-4.6, -1.0), (-3.2, -1.3), (-1.7, -1.0), (1.7, -1.0), (3.2, -1.3), (4.6, -1.0)], 4, (('up', 'down'), ('down', 'up'), ('down', 'down')), .8)


def n_spring(x, y, z, h, r, turns=5):
    n = turns * 12
    tube([(x + r * math.cos(k * math.tau / 12), y + r * math.sin(k * math.tau / 12), z + h * k / n) for k in range(n + 1)], .07, BRASS, 'metal')


def card_g5():  # Велика пара
    light(sky='#e8ece8', sky_power=.85, sun=1.6), sky('#c9d6d2'), ground('#cfcabc')
    town(((-3.9, 2.6, 1.15, RED), (0, 3.4, 1.25, VIOLET), (3.9, 2.6, 1.15, GREEN)), lit=True)
    for i, (x, y, z, r) in enumerate(((-6, 0, .4, 1.3), (-4.4, -.6, .3, 1.0), (-2.7, -.2, .4, 1.15), (-1.1, -.8, .2, .95), (.6, -.3, .4, 1.15), (2.2, -.8, .2, 1.0), (3.8, -.3, .4, 1.2), (5.4, -.5, .5, 1.3), (-5.8, 2, 3.2, 1.1), (-1.9, 2.4, 3.9, .9), (-2.6, 2.2, 3.5, .7), (1.9, 2.4, 3.8, .95), (2.7, 2.2, 3.4, .7), (6, 2, 3.4, 1.1))):
        ball(x, y, z, r, ('#ffffff', '#f1f4f2')[i % 2], s=(1.15, .9, .85), seg=28)
    for x in (-2.0, 2.0):
        rod((x, -.2, 0), (x, -.2, 2.7), .08, IRON), ball(x, -.2, 2.95, .32, LAMP, 'glow'), lathe([(.4, 0), (0, .34)], IRON, pos=(x, -.2, 3.18), solid=.05)


def card_g6():  # День великого ключа
    light(sky='#9a96d0', sky_power=.75, sun=1.7, sun_col=(1, .9, .8)), sky(DUSK), ground('#a08fae'), town(((-5.2, 5, 1.0, RED), (5.2, 5, 1.0, BLUE)), lit=True)
    with at(0, 2.4, 0):
        lathe([(0, 0), (2.2, 0), (2.1, .45), (0, .5)], STONE), lathe([(0, .5), (1.5, .5), (1.4, .9), (0, .95)], RED), ring(0, 0, .75, 1.46, .08, BRASS, 'metal')
        with at(0, 0, 2.7, 1.2):
            key()
    firework(-3.4, 9.5, 5.0, 1.15, '#ffc24a', '#7ff0d8'), firework(3.6, 9.5, 5.1, 1.15, '#ff8ab0', '#ffe3a0'), garland(3.7, 1.2, (RED, AMBER, GREEN), sag=.5)
    crowd([(-3.6, -.4), (-2.2, -.9), (-.75, -.6), (.75, -.9), (2.2, -.6), (3.6, -.9)], 5, (('up', 'up'), ('up', 'down'), ('down', 'up')), .92)


CARDS = {n[5:]: f for n, f in list(globals().items()) if n.startswith('card_')}


# ---- the six characters: busts, the head's middle at the origin, radius about 1 ----

def p_builder(skin):  # Богдана, клепальниця: хустка в горошок, руді кучері, фартух, молоток і заклепка
    from portraits import arm, collar, torso
    hair = '#a8482a'
    hair_cap(hair, 58, 100, 122, waves=12, depth=.02)
    for sx in (-1, 1):
        for k in range(4):
            ball(sx * (1.02 + .05 * (k % 2)), .05 + .1 * (k % 2), -.1 - .26 * k, .27 - .02 * k, hair, seg=20)
    lathe([(0, 1.22), (.5, 1.16), (.92, .84), (1.12, .5), (1.13, .32)], RED, sub=1)
    for q, z, turns in ((.78, 1.0, (200, 236, 304, 340)), (1.04, .7, (184, 218, 252, 288, 322, 356)), (1.14, .42, (202, 236, 270, 304, 338))):
        for a in turns:
            ball(q * math.cos(math.radians(a)), q * math.sin(math.radians(a)), z, .08, CREAM, seg=12)
    for sx in (-1, 1):  # the knot on top
        ball(sx * .3, -.62, 1.16, .26, RED, s=(1.3, .7, .75), rot=(0, sx * -28, 0))
    ball(0, -.66, 1.08, .17, '#a4342a')
    for x, z in ((-.62, -.05), (-.5, -.16), (-.72, -.18), (.62, -.05), (.5, -.16), (.72, -.18)):
        ball(x, -.86 + .22 * abs(x) ** 2, z, .03, '#b8704a', seg=8)
    torso('#3f8f8a', skin, left=False), collar('#5fb0aa')
    lathe([(1.0, -1.42), (1.42, -1.75), (1.55, -2.2), (1.59, -7)], '#9a5f34', a0=226, a1=314, solid=.1, s=(1, .66, 1), sub=1)
    for sx in (-1, 1):
        tube([(sx * .66, -.72, -1.6), (sx * .7, -.55, -1.25), (sx * .7, 0, -1.14)], .09, '#9a5f34'), ball(sx * .66, -.84, -1.62, .1, BRASS, 'metal')
    arm('#3f8f8a', skin, (1.1, -1.15, -1.75))
    with at(1.02, -1.3, -1.55, rz=-10, ry=16):  # the riveting hammer
        rod((0, 0, -.6), (0, 0, .7), .1, WOOD), rod((-.5, 0, .82), (.5, 0, .82), .25, GREY, kind='metal'), ball(-.55, 0, .82, .25, GREY, 'metal'), rod((.42, 0, .82), (.6, 0, .82), .3, GREY, kind='metal')
    tube([(-1.2, .05, -1.65), (-1.62, -.4, -2.45), (-1.2, -1.2, -2.3)], .34, '#3f8f8a'), ball(-1.0, -1.35, -2.25, .3, skin)
    with at(-.98, -1.5, -2.0, ry=-12):  # a rivet
        rod((0, 0, -.1), (0, 0, .5), .15, COPPER, kind='metal'), ball(0, 0, .52, .32, COPPER, 'metal', s=(1, 1, .65))


def p_negotiator(skin):  # Стефан, чайний майстер: бірет, темні вуса, хустка, чайник і чашка
    from portraits import arm, torso, vest
    hair_cap('#2f2420', 60, 94, 118)
    ball(.12, .05, .92, 1.2, '#2f7f7a', s=(1.05, 1, .42), rot=(0, 12, 0)), ring(0, 0, .56, 1.03, .11, '#276a66', rot=(-8, 0, 0)), ball(.2, .05, 1.44, .12, '#276a66')
    for sx in (-1, 1):
        tube([(0, -1.06, -.24), (sx * .28, -1.05, -.29), (sx * .56, -.92, -.18), (sx * .7, -.86, -.02)], .115, '#2f2420', taper=(1.1, 1, .7, .3))
    torso(CREAM, skin, left=False), vest('#b8502f', 24)
    ring(0, -.08, -1.1, .6, .19, AMBER, s=(1.12, .85, 1)), slab([(-.22, -1.15), (.22, -1.15), (.3, -1.8), (0, -1.95), (-.3, -1.8)], .12, AMBER, bevel=.04)
    _last(1)[0].location.y -= .84
    arm(CREAM, skin, (1.12, -1.2, -1.95))
    with at(1.0, -1.35, -1.92, .52):
        teapot('#7a4fb0')
    tube([(-1.2, .05, -1.65), (-1.62, -.4, -2.45), (-1.2, -1.2, -2.35)], .33, CREAM), ball(-1.0, -1.35, -2.3, .3, skin)
    with at(-.98, -1.5, -2.08, .8):
        lathe([(0, 0), (.22, 0), (.4, .25), (.46, .55)], CREAM, solid=.05, sub=1), lathe([(0, .45), (.4, .45)], '#a85a2a', 'gloss'), ring(-.52, 0, .3, .15, .045, CREAM, rot=(90, 0, 0)), ring(0, 0, .3, .43, .035, RED)
        steam(0, 0, .75, .55, 3, .1)


def p_auctioneer(skin):  # Дінь, автомат-аукціоніст: голова-дзвінок, метелик, молоток
    from portraits import gavel as mallet
    from portraits import torso
    rod((0, 0, -1.3), (0, 0, -.6), .36, GREY, kind='metal'), box(0, 0, -.82, 1.95, 1.6, 1.22, CREAM, .42)
    for sx in (-1, 1):
        ring(sx * .45, -.84, -.12, .31, .09, BRASS, 'metal', rot=(90, 0, 0)), ball(sx * .45, -.8, -.12, .29, LAMP, 'glow', s=(1, .4, 1)), ball(sx * .45, -.93, -.12, .11, DARK, 'gloss', s=(1, .5, 1.1)), ball(sx * .45 - .04, -.99, -.06, .035, '#ffffff', 'glow', seg=10)
        ball(sx * .74, -.76, -.45, .15, '#e8927a', s=(1, .35, .7), seg=16)
        with at(sx * 1.0, 0, -.2, ry=sx * 90):
            lathe([(0, 0), (.34, 0), (.3, .16), (0, .22)], BRASS, 'metal', sub=1)
    tube([(-.27, -.84, -.45), (-.13, -.87, -.54), (0, -.88, -.565), (.13, -.87, -.54), (.27, -.84, -.45)], .045, '#7a4a2a')
    lathe([(1.36, .34), (1.4, .42), (1.32, .5), (1.12, .92), (.66, 1.26), (0, 1.38)], BRASS, 'metal', solid=.08, sub=1), ring(0, 0, .42, 1.37, .06, shade(BRASS, .85), 'metal'), rod((0, 0, 1.34), (0, 0, 1.56), .13, GREY, kind='metal'), ball(0, 0, 1.6, .22, BRASS, 'metal')
    for sx in (-1, 1):  # it rings
        for r in (.42, .68):
            tube([(sx * (.05 + 1.25 + r * math.cos(math.radians(a))), -.1, 1.05 + r * math.sin(math.radians(a))) for a in (5, 25, 45, 65)], .045, '#fff3c4', 'glow', taper=(.3, 1, 1, .3))
    torso(VIOLET, GREY)
    for sx in (-1, 1):
        ball(sx * .27, -.72, -1.3, .26, RED, s=(1.2, .6, .85), rot=(0, sx * 12, 0))
    ball(0, -.8, -1.3, .13, '#a4342a')
    for z in (-1.85, -2.25):
        ball(0, -1.02, z, .09, BRASS, 'metal')
    tube([(1.2, .05, -1.65), (1.62, -.4, -2.5), (1.1, -1.15, -1.75)], .24, GREY, 'metal'), ring(1.36, -.8, -2.1, .28, .07, BRASS, 'metal', rot=(50, 40, 0)), ball(1.08, -1.2, -1.68, .3, VIOLET)
    with at(1.04, -1.35, -1.4, ry=16, rz=-14):
        mallet(.95)


def p_logist(skin):  # Марта, капітанка дирижабля: кашкет, русява коса, шарф, рупор
    from portraits import arm, torso
    hair = '#d9a94e'
    hair_cap(hair, 56, 98, 122)
    for k in range(6):
        ball(-.92 - .03 * k, -.32 - .07 * k, -.45 - .3 * k, .24 - .012 * k, hair, s=(1, .9, .85), seg=20)
    ball(-1.08, -.72, -2.2, .13, RED), ball(-1.09, -.74, -2.4, .17, hair, s=(.8, .8, 1.4))
    lathe([(0, 1.36), (.8, 1.38), (1.26, 1.16), (1.24, .96), (1.08, .74), (1.1, .42)], BLUE, sub=1), ring(0, 0, .52, 1.1, .1, BRASS, 'metal'), ball(0, -1.06, .42, .68, '#1d4c78', s=(1.12, .8, .12), rot=(14, 0, 0))
    with at(0, -1.2, .92, .042, rx=-10):
        airship(BRASS)
    torso(BLUE, skin, left=False)
    for sx in (-1, 1):
        for z in (-1.75, -2.15):
            ball(sx * .36, -1.0, z, .09, BRASS, 'metal')
        with at(sx * 1.12, -.1, -1.34, ry=sx * 24):
            box(0, 0, 0, .55, .62, .12, BRASS, .05, 'metal')
    ring(0, -.08, -1.06, .62, .21, CREAM, s=(1.15, .85, 1)), sheet([[(.2 + .3 * j + .02 * i, -.86 - .05 * math.sin(i), -1.15 - .16 * i) for j in (0, .5, 1)] for i in range(6)], CREAM, .1)
    tube([(-1.16, .05, -1.62), (-1.62, -.12, -2.5), (-1.6, -.35, -3.6)], .36, BLUE)
    arm(BLUE, skin, (1.1, -1.25, -1.95))
    with at(1.05, -1.4, -1.72, ry=34, rx=16):  # a speaking trumpet
        rod((0, 0, -.6), (0, 0, .35), .13, BRASS, .2, kind='metal'), lathe([(.2, .35), (.3, .7), (.62, 1.15)], BRASS, 'metal', solid=.05, sub=1), ring(0, 0, 1.15, .62, .06, RED), rod((0, 0, -.7), (0, 0, -.58), .2, RED)


def p_financier(skin):  # Захар, годинникар: лисина, борода, круглі окуляри, кишеньковий годинник
    from portraits import arm, beard, collar, glasses, torso, vest
    hair = '#5a3520'
    for sx in (-1, 1):
        for k in range(4):
            a = math.radians(-8 + 34 * k)
            ball(sx * 1.0 * math.cos(a), 1.0 * math.sin(a), .12 - .1 * (k % 2), .27, hair, s=(.8, 1, 1.1), seg=20)
    tube([(0, -.75, .82), (.12, -.9, 1.0), (.02, -.8, 1.16)], .06, hair, taper=(1, .8, .2))
    beard(hair), glasses(BRASS)
    torso(CREAM, skin, left=False), collar('#ffffff'), vest('#5f8f3f', 20)
    for z in (-1.75, -2.1):
        ball(0, -1.02, z, .08, BRASS, 'metal')
    tube([(-.05, -1.05, -2.1), (.35, -1.2, -2.35), (.7, -1.3, -2.1), (.92, -1.42, -1.72)], .04, BRASS, 'metal')
    arm(CREAM, skin, (1.1, -1.2, -1.85))
    with at(.95, -1.55, -1.32, .62):
        clock(1.0, hands=(-50, 60)), rod((0, 0, 1.05), (0, 0, 1.25), .12, BRASS, kind='metal'), ring(0, 0, 1.4, .18, .05, BRASS, 'metal', rot=(90, 0, 0))
    tube([(-1.2, .05, -1.65), (-1.62, -.4, -2.45), (-1.2, -1.2, -2.35)], .33, CREAM), ball(-1.0, -1.35, -2.3, .3, skin)
    with at(-1.0, -1.5, -1.85, .42):  # a little cog
        cog(1.0, .35, COPPER, 9, 'metal')


def p_traveler(skin):  # Ліна, самокатниця: коротке темне волосся, шолом з окулярами, зелений шарф, компас
    from portraits import arm, torso, vest
    hair = '#2b2026'
    hair_cap(hair, 60, 108, 124, waves=14, depth=.02)
    lathe([(0, 1.25), (.6, 1.13), (1.08, .64), (1.17, .34), (1.12, .3)], '#e0803a', sub=1), tube([(0, -1.08, .62), (0, -.6, 1.16), (0, .2, 1.28), (0, .8, 1.0)], .1, CREAM)
    eyepieces(.64, .3, -1.0)
    torso('#e3b23f', skin, left=False), vest('#7a4a2a', 30)
    ring(0, -.08, -1.08, .64, .22, GREEN, s=(1.15, .88, 1))
    sheet([[(-.5 - .32 * i, -.5 + .1 * math.sin(i * 1.1), -1.05 - .05 * i + .14 * math.sin(i * 1.2) + .42 * j) for j in (-.5, .5)] for i in range(8)], GREEN, .12)
    tube([(-1.16, .05, -1.62), (-1.62, -.12, -2.5), (-1.6, -.35, -3.6)], .36, '#e3b23f')
    arm('#e3b23f', skin, (1.08, -1.25, -1.8))
    with at(1.02, -1.5, -1.38, .95, rx=-8):  # a compass
        ring(0, 0, 0, .52, .1, BRASS, 'metal', rot=(90, 0, 0)), slab(disc(.52), -.1, CREAM, bevel=.01), ring(0, 0, .68, .11, .035, BRASS, 'metal', rot=(90, 0, 0))
        with at(0, -.16, 0, ry=38):
            slab([(-.1, 0), (0, .4), (.1, 0)], .05, RED, bevel=.01), slab([(.1, 0), (0, -.4), (-.1, 0)], .05, BLUE, bevel=.01), ball(0, -.04, 0, .06, BRASS, 'metal', seg=12)


CAST = {
    'builder': ('#8fc0b4', SKIN[1], p_builder, '#8a3a22'), 'negotiator': ('#d8a86a', SKIN[3], p_negotiator, '#2f2420'),
    'auctioneer': ('#cf8f9f', SKIN[0], p_auctioneer, None), 'logist': ('#e0b98a', SKIN[0], p_logist, '#a87a2e'),
    'financier': ('#a9a0d4', SKIN[4], p_financier, '#4a2a18'), 'traveler': ('#8fb4d4', SKIN[5], p_traveler, '#2b2026'),
}


# ---- corner signs and cells: 10 units wide, seen from the front ----

def plaque(col):
    lathe([(0, 0), (4.6, 0), (4.8, .3), (4.8, .9), (4.4, 1.25), (0, 1.25)], col, sub=1), ring(0, 0, 1.2, 4.2, .16, shade(col, 1.25))


def k_start():  # Заводний ключ
    plaque(RED), lathe([(0, 1.2), (2.3, 1.2), (2.1, 1.9), (0, 2.0)], CREAM)
    with at(0, 0, 5.2, 2.55):
        key()


def k_jail():  # Перерва на мастило: an oil can over a cog
    plaque('#4a5f66')
    with at(-1.5, .4, 3.7):
        cog(2.5, .9, VERD, 10)
    with at(1.0, -.8, 3.0, 1.95):
        oilcan(RED)
    drop(-1.95, -1.4, 5.2, 2.0)


def k_fair():  # Складальний цех: a spanner and a nut
    plaque('#a8701a')
    with at(.8, .3, 5.0, 2.7, ry=32):
        spanner('#c3cbd0')
    with at(-2.0, -1.2, 3.0, ry=14):
        pts = [(1.75 * math.cos(math.radians(60 * k)), 1.75 * math.sin(math.radians(60 * k))) for k in range(6)]
        slab(pts, 1.3, BRASS, 'metal', bevel=.16), slab(disc(.85), 1.5, DARK, bevel=.02), ring(0, -.68, 0, .95, .14, shade(BRASS, 1.1), 'metal', rot=(90, 0, 0))


def k_go():  # Заїли шестерні: two cogs with a spanner between their teeth
    plaque(VIOLET)
    with at(-1.9, 0, 3.9):
        cog(2.4, .9, COPPER, 9, 'metal')
    with at(2.0, .2, 5.9, ry=12):
        cog(2.1, .9, BRASS, 9, 'metal', COPPER)
    for a, l in ((60, 1.4), (95, 1.7), (130, 1.4)):  # they creak
        c, q = math.cos(math.radians(a)), math.sin(math.radians(a))
        rod((-.9 + 1.0 * c, -.9, 6.9 + 1.0 * q), (-.9 + (1.0 + l) * c, -.9, 6.9 + (1.0 + l) * q), .17, '#ffe07a', .26, kind='glow')


def k_event():  # Пневмокапсула
    with at(-1.1, 0, 0):
        tube([(3.8, .5, .2), (3.6, .5, 2.6), (1.9, .3, 4.0), (.4, 0, 4.4)], 1.35, '#8fd0c8', 'gloss'), ring(.3, 0, 4.42, 1.4, .34, BRASS, 'metal', rot=(0, 75, 0)), ring(3.75, .5, 1.6, 1.4, .3, BRASS, 'metal'), lathe([(0, 0), (2.2, 0), (2.0, .6), (0, .7)], RED, pos=(3.8, .5, 0))
        with at(-1.9, -.2, 5.2, ry=18):
            rod((-1.1, 0, 0), (1.1, 0, 0), 1.0, CREAM)
            for sx in (-1, 1):
                rod((sx * .9, 0, 0), (sx * 1.6, 0, 0), 1.12, RED, .75)
            ring(0, 0, 0, 1.0, .1, BRASS, 'metal', rot=(0, 90, 0))
        for z, l in ((3.4, 1.2), (7.0, 1.5)):
            rod((-1.0, -.2, z), (-1.0 - l, -.2, z + .35 * l), .16, '#fff6e4', seg=12)


def k_tax():  # Збір: a copper piggy bank with a gauge
    with at(0, .4, 0):
        for x in (-1.7, 1.7):
            for y in (-1, 1):
                rod((x, y, 0), (x, y, 1.6), .62, COPPER, kind='metal')
        ball(0, 0, 3.6, 2.9, COPPER, 'metal', s=(1.18, .95, .9)), ball(-2.9, -.9, 4.0, 1.75, COPPER, 'metal'), rod((-3.6, -2.0, 3.8), (-3.95, -2.9, 3.75), .85, '#e59a72')
        for sx in (-.3, .3):
            ball(-3.95 + sx, -2.95 - .1 * sx, 3.75, .17, DARK, seg=12)
        for x, y in ((-3.9, -2.0), (-2.4, -2.55)):
            ball(x, y, 4.75, .26, DARK, 'gloss', seg=14)
        for x in (-3.7, -1.9):
            with at(x, -.8, 5.6, ry=(x + 2.8) * 18):
                slab([(-.6, 0), (.6, 0), (0, 1.3)], .35, '#e59a72', bevel=.08)
        ring(.6, -2.65, 3.7, 1.15, .22, BRASS, 'metal', rot=(90, 0, 8))
        with at(.6, -2.6, 3.7, rz=8):
            slab(disc(1.15), -.2, CREAM, bevel=.02), rod((0, -.3, 0), (.5, -.3, .6), .12, RED), ball(0, -.35, 0, .2, DARK)
        tube([(3.3, .2, 3.9), (4.2, .1, 4.4), (4.1, -.1, 3.6), (4.7, -.1, 3.9)], .2, '#e59a72'), box(.3, 0, 6.05, 1.9, .4, .25, DARK, .04)
        rod((.35, -.12, 7.3), (.35, .12, 7.3), 1.15, GOLD, kind='metal')


CORNERS = {'start': k_start, 'jail': k_jail, 'fair': k_fair, 'goToJail': k_go}
CELLS = {'event': k_event, 'tax': k_tax}


def centre():  # the heart of the town: the copper boiler with its clock, pipes and key
    lathe([(0, 0), (4.75, 0), (4.6, .25), (4.0, .5), (0, .55)], STONE, sub=1), ring(0, 0, .5, 3.75, .13, BRASS, 'metal')
    with at(0, .4, .45, 1.22):
        lathe([(0, .1), (1.7, .1), (1.7, .5), (1.45, .7), (0, .7)], RED)
        lathe([(0, .6), (1.1, .7), (1.75, 1.3), (1.9, 2.1), (1.65, 3.0), (.95, 3.6), (0, 3.8)], COPPER, 'metal', sub=1)
        for z, r in ((1.35, 1.8), (2.95, 1.68)):
            ring(0, 0, z, r, .1, BRASS, 'metal')
            for k in range(20):
                a = math.tau * k / 20
                ball((r + .08) * math.cos(a), (r + .08) * math.sin(a), z, .065, CREAM, seg=8)
        with at(0, -1.78, 2.25, rx=-6):
            clock(.78, hands=(-50, 60))
        lathe([(.5, 3.7), (.5, 4.0), (.3, 4.2), (0, 4.25)], BRASS, 'metal', sub=1)
        with at(0, 0, 5.0, .8):
            key()
        for sx, c, h in ((-1, VERD, 3.4), (1, VERD, 2.7)):
            tube([(sx * 1.6, 0, 2.6), (sx * 2.35, 0, 2.65), (sx * 2.55, 0, 2.2), (sx * 2.55, 0, .1)], .22, c), ring(sx * 2.55, 0, .3, .24, .09, BRASS, 'metal'), ring(sx * 2.55, 0, 1.6, .24, .07, BRASS, 'metal')
            rod((sx * 1.35, .7, 3.0), (sx * 1.35, .7, 3.2 + .45 * h), .2, IRON, .26), ring(sx * 1.35, .7, 3.2 + .45 * h, .27, .07, BRASS, 'metal'), steam(sx * 1.35, .7, 3.5 + .45 * h, .8, 3, .16 * sx)
    for x, y, s, c in ((-3.6, -1.4, .36, RED), (3.7, -1.3, .36, BLUE), (-2.4, -2.6, .3, GREEN), (2.6, -2.5, .3, AMBER)):
        with at(x, y, .45, s):
            house(WALL, c, lit=True, door=shade(c, .8), shutters=shade(c, 1.15), rh=1.35)


def ornament():  # a small airship over two crests
    for x0, z0, w, r in ((-5.2, -1.6, 2.6, .22), (1.6, -2.1, 2.2, .18)):
        tube([(x0 + w * t / 6, 0, z0 + .55 * math.sin(math.pi * t / 6)) for t in range(0, 13)], r, '#eaf4ee', taper=[.4] + [1] * 11 + [.4])
    with at(-.2, 0, 1.2, .29, rz=196, ry=4):
        airship(RED)


CENTRE, ORNAMENT = centre, ornament
