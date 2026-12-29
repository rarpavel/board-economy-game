"""Pictures of the reef skin «Ліхтарний риф» (docs/product/reef-skin.md): the 20 cards, the six characters, the signs of the
corners and cells, the centre of the field and its ornament. Everything looks to -y, at the camera.
"""
import math

from clay import (CREAM, DARK, GREY, SKIN, WOOD, at, ball, box, hair_cap, lathe, light, ring, rod, shade, sheet,
                  slab, tube)
from props import bucket, coins, crowd, garland, gavel, ground, paper, person, planks, stall, unshaded, wind
from reef_buildings import (BRASS, BUBBLE, CORAL, IRON, LAMP, MINT, ORANGE, PEARL, PINK, SAND, TEAL, WALL, coral,
                            dome, door, fishy, jelly, kelp, pearl, port, scallop, submarine)
from steam_buildings import disc

RED, AMBER, GREEN, VIOLET, BLUE, ROSE = '#d2503f', '#dd9a2c', '#2f8f66', '#6b4fb8', '#2a6fae', '#b8407f'
WATER, FLOOR = '#5fb9c0', '#ecd9ae'
OCTO, OCTO_LIGHT = '#d8543f', '#ee8a6e'


# ---- parts ----

def sea_back(col=WATER, rays='#a9e4e2'):
    """The water behind a scene: a flat wall with slanted light falling from the upper left."""
    far = [box(0, 12, -12, 60, .5, 40, col, 0, 'flat')]
    if rays:
        for x, w in ((-8.4, 1.5), (-3.6, 2.3), (2.4, 1.2), (6.6, 2.0)):
            with at(0, 11.6, 0):
                far.append(slab([(x, 12), (x + w, 12), (x + w * 1.5 + 4.6, -2), (x + 4.0, -2)], .02, rays if w < 2 else shade(col, 1.2), 'flat', bevel=0))
    unshaded(far)


def bub(x, y, z, s=1.0, n=5):
    for k in range(n):
        ball(x + .3 * s * math.sin(k * 2.2), y, z + .52 * s * k, s * (.12 + .07 * ((k * 2) % 3)), BUBBLE, 'gloss', seg=18)


def hut(x, y, s=1.0, c=RED, lit=True, z=0):
    """A round house of the town with a shell roof and a porthole; about 4 tall."""
    with at(x, y, z, s):
        lathe([(0, 0), (1.6, 0), (1.55, .2), (1.35, .3), (1.3, 1.9), (0, 2.0)], WALL, sub=1), lathe([(1.75, 1.8), (1.4, 2.5), (.75, 3.2), (.2, 3.7), (0, 3.75)], c, sub=1), lathe([(0, 1.85), (1.75, 1.8)], c)
        for z1, r in ((2.15, 1.62), (2.75, 1.2), (3.25, .72)):
            ring(0, 0, z1, r, .06, shade(c, 1.25))
        ball(0, 0, 3.85, .16, BRASS, 'metal')
        with at(-.35, -1.3, .15, .32):
            door(2.2, 3.8, shade(c, .8))
        with at(.62, -1.12, 1.15, .36, rz=28):
            port(.8, lit)


def town(places=((-5.0, 5.4, 1.0, RED), (-1.9, 6.6, .95, BLUE), (1.6, 6.2, 1.0, AMBER), (4.9, 5.4, 1.0, GREEN)), lit=True):
    for p in places:
        hut(*p, lit=lit)


def day(col=WATER, floor=FLOOR, houses=True, weeds=True):
    light(sky='#e6f6ee', sky_power=.8, sun=2.7, sun_col=(1, .97, .9)), sea_back(col), ground(floor)
    if houses:
        town()
    if weeds:
        kelp(-6.6, 4.2, 5.4, '#3f9a6c', rz=0), kelp(6.8, 4.4, 4.8, '#4fa06a', rz=0, phase=1.4), bub(3.4, 6, 3.6, 1.0, 4)


def folk(x, y, top, skin=0, hair='#4a2c1a', style='short', s=1.4, rz=0, pose=('down', 'down'), apron=None, z=0, helmet=False):
    """A townsman; a diver has a round glass over the head."""
    person(x, y, top, skin, hair, style, s, rz, pose, apron=apron, z=z)
    if helmet:
        with at(x, y, z, s, rz=rz):
            ball(0, 0, 1.92, .92, '#d8f6f8', 'glass', seg=36), ring(0, 0, 1.3, .52, .1, BRASS, 'metal'), box(0, .55, .55, .62, .34, .8, ORANGE, .12)


def crab(x, y, s=1.0, col=RED, rz=0, up=True, tool=None):
    """A round crab with a kind face, about 2 tall with its claws up."""
    with at(x, y, 0, s, rz=rz):
        ball(0, 0, .75, .9, col, s=(1.25, .85, .7)), ball(0, -.3, .6, .75, shade(col, 1.35), s=(1.2, .75, .6))
        for sx in (-1, 1):
            for k in range(3):
                tube([(sx * .8, -.1 + .25 * k, .6), (sx * (1.45 + .1 * k), -.25 + .3 * k, .75), (sx * (1.6 + .12 * k), -.35 + .35 * k, 0)], .1, shade(col, .85))
            rod((sx * .32, -.4, 1.2), (sx * .36, -.5, 1.7), .08, col), ball(sx * .37, -.55, 1.82, .24, '#ffffff', seg=18), ball(sx * .35, -.75, 1.82, .13, DARK, 'gloss', seg=12)
            z = 1.95 if up else .9
            tube([(sx * .95, -.3, .9), (sx * 1.5, -.5, 1.2), (sx * 1.45, -.6, z - .35)], .16, col), ball(sx * 1.45, -.6, z, .42, col, s=(.9, .6, 1), seg=22), ball(sx * 1.2, -.6, z + .36, .2, col, s=(.7, .6, 1.4), rot=(0, sx * -20, 0), seg=16), ball(sx * 1.66, -.6, z + .36, .2, col, s=(.7, .6, 1.4), rot=(0, sx * 20, 0), seg=16)
        tube([(-.3, -.88, .62), (0, -.95, .5), (.3, -.88, .62)], .05, '#7a2a20')
        if tool:
            with at(1.45, -.75, 2.55, .8, ry=18):
                tool()


def trowel():
    rod((0, 0, -.5), (0, 0, .2), .1, WOOD), slab([(-.32, .25), (.32, .25), (0, 1.1)], .09, GREY, 'metal', bevel=.02)


def spade():
    rod((0, 0, -.8), (0, 0, .6), .08, WOOD), slab([(-.3, .6), (.3, .6), (.26, 1.2), (0, 1.4), (-.26, 1.2)], .09, GREY, 'metal', bevel=.03)


def octopus(s=1.0, col=OCTO, arms=((-2.5, .2, 0), (-1.9, 1.7, 0), (-1.1, .1, -1.0), (-.4, .05, -1.3), (.5, .05, -1.3), (1.2, .1, -1.0), (1.9, 1.7, 0), (2.5, .2, 0)), mood='smile'):
    """Sits at the origin, about 3.6 tall; `arms` are the tips of its eight arms."""
    with at(s=s):
        ball(0, 0, 2.5, 1.35, col, s=(1, .95, 1.1), seg=48), ball(0, 0, 1.2, 1.05, col, s=(1.15, 1, .8))
        for k, (x, z, y) in enumerate(arms):
            sx = -1 if x < 0 else 1
            tube([(x * .22, y * .4, 1.05), (x * .62, y * .75 - .15, .55 if z < 1 else .9), (x * .95, y - .2, .22 if z < 1 else z * .7), (x + sx * .12, y - .2, z + .2)], .36, col, taper=(1.15, .95, .65, .3))
        for sx in (-1, 1):
            ball(sx * .5, -1.08, 2.15, .34, '#ffffff', seg=24), ball(sx * .47, -1.34, 2.13, .19, DARK, 'gloss', s=(1, .6, 1 if mood != 'shock' else .7), seg=16), ball(sx * .43, -1.45, 2.22, .055, '#ffffff', 'glow', seg=10), ball(sx * .85, -.95, 1.65, .2, '#f29a86', s=(1, .5, .7), seg=16)
        tube([(-.26, -1.25, 1.62), (0, -1.31, 1.5 if mood == 'smile' else 1.68), (.26, -1.25, 1.62)], .05, '#7a2a20')
        for x, z, r in ((-.7, 3.2, .2), (.55, 3.45, .24), (.1, 3.75, .17)):
            ball(x, -.75 if z < 3.4 else -.5, z, r, OCTO_LIGHT, s=(1, .5, 1), seg=14)


def lantern_fish(s=1.0, col=ORANGE):
    """Nose to the left; its lantern hangs before it. About 4 long."""
    with at(s=s):
        ball(0, 0, 0, 1.25, col, s=(1.15, .85, 1)), ball(-.1, -.3, -.35, 1.0, shade(col, 1.35), s=(1.1, .8, .8))
        with at(1.2, 0, 0):
            slab([(0, 0), (1.3, .95), (1.0, 0), (1.3, -.95)], .28, shade(col, .85), bevel=.08)
        slab([(-.2, 1.05), (.9, .75), (.8, 1.55)], .26, shade(col, .85), bevel=.08)
        with at(.25, -1.0, -.2, ry=20):
            slab([(0, .3), (.95, .45), (.85, -.35), (0, -.25)], .16, shade(col, .85), bevel=.05)
        for x, y in ((-.72, -.9), (-1.2, -.35)):
            ball(x, y, .3, .3, '#ffffff', seg=20), ball(x - .1, y - .2, .3, .17, DARK, 'gloss', seg=14)
        tube([(-1.0, -.75, -.4), (-.75, -.95, -.55), (-.45, -1.0, -.45)], .06, '#7a4a2a')
        tube([(-.3, 0, 1.15), (-.8, 0, 2.0), (-1.8, 0, 2.1), (-2.2, 0, 1.5)], .09, shade(col, .8)), ball(-2.25, 0, 1.0, .46, LAMP, 'glow'), lathe([(.5, 0), (.4, .2), (0, .42)], IRON, pos=(-2.25, 0, 1.3), solid=.05), ring(-2.25, 0, .62, .26, .06, IRON)


def open_shell(r=1.0, col=PINK, inner='#f9cdd6'):
    """A clam seen from the front, its lid behind; about 2r tall."""
    with at(0, r * .55, .15 * r, rx=-14):
        scallop(1.55 * r, col, shade(col, 1.18), 9, .2 * r)
        with at(0, -.16 * r, .1 * r):
            scallop(1.3 * r, inner, shade(inner, .97), 9, .1 * r)
    with at(0, 0, .28 * r):
        ball(0, 0, 0, 1.25 * r, col, s=(1, .72, .32)), ball(0, -.02 * r, .16 * r, 1.13 * r, inner, s=(1, .7, .22))
        for k in range(-4, 5):
            a = math.radians(k * 20)
            ball(1.2 * r * math.sin(a), -.86 * r * math.cos(a), .06 * r, .17 * r, shade(col, 1.18), s=(1, 1, .8), seg=14)


def compass(r=1.0):
    ring(0, 0, 0, r, .16 * r, BRASS, 'metal', rot=(90, 0, 0)), slab(disc(r), -.2 * r, CREAM, bevel=.02), ring(0, 0, 1.3 * r, .2 * r, .06 * r, BRASS, 'metal', rot=(90, 0, 0))
    for k in range(8):
        a = math.tau * k / 8
        ball(.78 * r * math.cos(a), -.24 * r, .78 * r * math.sin(a), (.07 if k % 2 == 0 else .04) * r, DARK, s=(1, .4, 1), seg=10)
    with at(0, -.32 * r, 0, ry=35):
        slab([(-.16 * r, 0), (0, .72 * r), (.16 * r, 0)], .07 * r, RED, bevel=.01), slab([(.16 * r, 0), (0, -.72 * r), (-.16 * r, 0)], .07 * r, BLUE, bevel=.01), ball(0, -.03, 0, .1 * r, BRASS, 'metal', seg=14)


def tank(s=1.0, col=ORANGE):
    """An air tank about 2.6 tall with its gauge and mouthpiece."""
    with at(s=s):
        lathe([(0, 0), (.62, 0), (.7, .12), (.7, 1.75), (.5, 2.1), (.2, 2.2), (0, 2.2)], col, 'gloss', sub=1), rod((0, 0, 2.1), (0, 0, 2.45), .16, BRASS, kind='metal'), rod((-.3, 0, 2.42), (.3, 0, 2.42), .1, BRASS, kind='metal')
        for z in (.45, 1.45):
            ring(0, 0, z, .71, .07, CREAM)
        with at(0, -.74, .95, .32):
            ring(0, 0, 0, 1, .16, BRASS, 'metal', rot=(90, 0, 0)), slab(disc(1), -.2, CREAM, bevel=.02), rod((0, -.28, 0), (.45, -.28, .55), .09, RED)
        tube([(.3, 0, 2.42), (1.0, -.2, 2.3), (1.25, -.4, 1.5), (1.0, -.7, .9)], .09, DARK), rod((.86, -.72, .8), (1.14, -.72, .8), .17, IRON)


def ray(col='#5a86b8', s=1.0):
    """A manta seen from above and in front, its head to the left."""
    n = 14
    with at(s=s):
        rows = []
        for i in range(n + 1):
            u = -1 + 2 * i / n
            q = abs(u)
            wing = 1.35 * math.sin(q * 1.5) * .8
            rows.append([(-1.35 * (1 - q ** 1.6) + .55 * q + d * (2.7 * (1 - q) + .12), u * 3.1, wing + .32 * math.sin(math.pi * d) * (1 - q)) for d in (0, .3, .6, 1)])
        sheet(rows, col, .3), ball(-.1, 0, .12, .95, col, s=(1.5, .95, .42)), tube([(1.3, 0, .05), (2.6, 0, .25), (4.0, 0, .05)], .12, shade(col, .85), taper=(1.4, .8, .3))
        for sy in (-1, 1):
            tube([(-1.2, sy * .4, .1), (-1.75, sy * .55, .05), (-1.95, sy * .42, 0)], .16, shade(col, 1.15), taper=(1.1, .9, .5)), ball(-1.15, sy * .72, .3, .17, '#ffffff', seg=16), ball(-1.25, sy * .78, .33, .1, DARK, 'gloss', seg=12)
        for x, y in ((-.2, -1.3), (.4, -1.8), (.3, 1.4), (.7, -.7)):
            ball(x, y, .75 if abs(y) > 1 else .5, .15, shade(col, 1.35), s=(1, 1, .5), seg=12)


def whale(s=1.0, col=ROSE):
    """Nose to the left, singing; about 8 long."""
    with at(s=s):
        ball(0, 0, 0, 2.3, col, s=(1.45, .95, .95), seg=56), ball(-.35, -.12, -.5, 2.05, '#fdeff2', s=(1.42, .95, .78), seg=56)
        tube([(2.4, 0, .1), (4.1, 0, .7), (4.8, 0, 1.9)], .95, col, taper=(1.3, .75, .4))
        for a in (-38, 38):
            with at(4.85, 0, 2.05, ry=a):
                ball(0, 0, .75, .8, col, s=(.5, .35, 1.1), seg=22)
        ball(-1.75, -1.62, .35, .27, '#ffffff', seg=20), ball(-1.85, -1.82, .36, .16, DARK, 'gloss', seg=14), ball(-1.35, -1.8, -.35, .3, '#f29ab8', s=(1, .4, .7), seg=16)
        ball(-2.75, -.95, -.6, .5, '#7d2450', s=(.8, .9, 1.05), rot=(0, 0, 25), seg=24)
        with at(.3, -1.95, -.7, ry=-28, rx=14):
            ball(0, 0, -.75, .55, col, s=(.85, .35, 1.7), seg=22)


def note(x, y, z, s=1.0, col=VIOLET):
    with at(x, y, z, s, ry=8):
        ball(0, 0, 0, .17, col, s=(1.25, .6, .9)), rod((.18, 0, 0), (.18, 0, .72), .045, col), tube([(.18, 0, .72), (.42, 0, .6), (.46, 0, .36)], .06, col, taper=(1, .9, .3))


def sub(x, y, z, s, col=RED, ry=0, flip=False):
    """A submarine whose nose looks to the left (or to the right when flipped)."""
    with at(x, y, z, s, ry=ry, rz=0 if flip else 180):
        submarine(col)


def swimmers(places, cols=(ORANGE, CORAL, '#f2c94c', PINK), s=.3, rz=180):
    for k, (x, y, z) in enumerate(places):
        with at(x, y, z, s * (1 + .15 * (k % 3)), rz=rz):
            fishy(cols[k % len(cols)])


# ---- the 20 cards ----

def card_1():  # Перлина в супі
    light(sky='#e6f6ee', sky_power=.8, sun=2.6), ground('#c79a6c'), box(0, 5, 0, 24, .4, 9, '#cfe9e0', .02)
    with at(-4.4, 4.7, 3.7, 1.4):
        port(.9)
    with at(4.6, 4.7, 3.9, 1.2):
        port(.9)
    lathe([(0, 0), (3.4, 0), (3.4, .9), (3.2, 1.05), (0, 1.05)], '#d9a878', pos=(-1.2, 0, 0))
    with at(-1.3, -.2, 1.0, 1.15):  # the bowl
        lathe([(0, 0), (.9, 0), (1.0, .15), (1.9, .85), (2.15, 1.35)], CREAM, solid=.12, sub=1), ring(0, 0, 1.35, 2.13, .1, BLUE), lathe([(0, 1.02), (1.95, 1.02)], '#f2b661', 'gloss')
        for x, y, c in ((1.1, .2, '#5fae5e'), (-1.2, .4, '#ee7d63'), (.6, -1.0, '#5fae5e'), (-.9, -.8, '#ee7d63')):
            ball(x, y, 1.05, .2, c, s=(1.3, 1, .5), seg=14)
        with at(.1, -.1, 1.1, ry=18):  # the spoon with the pearl
            ball(-.1, 0, .5, .62, GREY, 'metal', s=(1.15, .85, .32)), tube([(.45, 0, .55), (1.6, 0, 1.4), (2.6, 0, 2.3)], .1, GREY, 'metal')
        pearl(.1, -.1, 2.1, .52)
    for x, z, r in ((-2.7, 4.7, .2), (.35, 4.9, .16), (-2.2, 5.3, .12)):
        with at(x, -.8, z):
            slab([(r * q * math.cos(k * math.pi / 4), r * q * math.sin(k * math.pi / 4)) for k, q in enumerate((2, .6) * 4)], .06, '#fff3c0', 'glow', bevel=.01)
    folk(3.5, -.4, VIOLET, 3, '#2b211d', 'bun', 1.6, -24, ('fwd', 'up'))
    with at(2.25, -1.2, 3.05, .8, ry=-20):
        ring(0, 0, 0, .5, .09, BRASS, 'metal', rot=(90, 0, 0)), ball(0, 0, 0, .48, '#bfe6e4', 'gloss', s=(1, .12, 1)), rod((0, 0, -.55), (0, 0, -1.2), .09, WOOD)


def card_2():  # Подарунок у мушлі
    day()
    with at(-1.7, 0, 0, 1.55):
        open_shell(1.0, '#e8788f')
        with at(0, -.1, .52, .62):  # a shut one inside
            ball(0, 0, .55, .95, BLUE, s=(1, .75, .6)), ball(0, -.02, .5, 1.0, shade(BLUE, 1.3), s=(1, .78, .08))
            for k in range(-3, 4):
                a = math.radians(k * 22)
                tube([(.3 * math.sin(a), -.35, 1.05), (.75 * math.sin(a), -.62 * math.cos(a) - .05, .8), (.95 * math.sin(a), -.74 * math.cos(a), .55)], .07, shade(BLUE, 1.3))
    with at(-3.9, -1.4, .02, .9):
        coins(0, 0, 4, .4)
    folk(2.6, -.4, GREEN, 0, '#8a3f22', 'curly', 1.55, -28, ('up', 'fwd')), bub(.6, -.4, 2.8, 1.0, 5)


def card_3():  # Старий компас
    day()
    lathe([(0, 0), (1.5, 0), (1.4, .5), (0, .6)], '#c98a5a', pos=(-1.5, 0, 0)), ball(-1.5, 0, .75, 1.3, VIOLET, s=(1, 1, .32))
    with at(-1.5, -.3, 2.35, 1.35, ry=-8):
        compass()
    for x, y, r in ((-3.6, -1.0, .3), (.3, -1.4, .22), (-2.7, -1.6, .2)):
        ball(x, y, r * .5, r, SAND, s=(1.5, 1, .5), seg=14)
    folk(2.9, -.3, BLUE, 4, '#9a9a94', 'short', 1.55, -22, ('up', 'hip')), coral(5.2, .6, .5, CORAL, depth=1), coral(-5.2, .8, .55, PINK, depth=1)


def card_4():  # Рибка-сорока
    day()
    with at(-1.6, -.4, 2.9, 1.2, ry=8):
        ball(0, 0, 0, 1, '#2f3f52', s=(1.35, .65, .82)), ball(-.1, -.12, -.25, .85, '#ffffff', s=(1.2, .65, .68))
        with at(1.1, 0, 0):
            slab([(0, 0), (1.7, .9), (1.1, 0), (1.7, -.9)], .22, '#2f3f52', bevel=.06)
        slab([(-.5, .7), (.6, .72), (.7, 1.35)], .2, '#3f7f9a', bevel=.05), ball(-.8, -.55, .22, .22, '#ffffff', seg=18), ball(-.88, -.7, .22, .13, DARK, 'gloss', seg=12)
        tube([(-1.35, 0, -.12), (-1.6, -.1, -.45)], .06, WOOD)
        with at(-1.75, -.1, -.95, .85):  # the purse in its mouth
            lathe([(0, -.45), (.5, -.35), (.55, .05), (.25, .4), (.3, .55)], RED, sub=1), ring(0, 0, .4, .26, .06, BRASS, 'metal')
    for x, z in ((-4.6, 2.2), (-5.1, 1.2)):
        with at(x, -.6, z, .34):
            ring(0, 0, 0, .8, .2, BRASS, 'metal', rot=(90, 0, 0)), slab(disc(.8), -.2, BRASS, 'metal', bevel=.02)
    wind(1.6, -.8, 3.3, .8), folk(3.3, -.4, AMBER, 1, '#4a2c1a', 'long', 1.5, -24, ('up', 'up')), bub(-3.4, -.3, 3.7, .8, 4)


def card_5():  # Гвинт у водоростях
    day(houses=False), town(((-5.4, 7, 1.0, BLUE), (5.6, 7.2, 1.0, VIOLET)))
    sub(-1.7, .2, 2.0, .36, RED, 6)
    for x, h, p in ((1.0, 3.6, 0), (1.6, 4.4, 1.2), (2.1, 3.4, 2.1), (.5, 2.4, .7)):
        kelp(x, .1 - .3 * (p > 1), h, '#3f9a5c', rz=0, phase=p, w=.55)
    tube([(1.35 + .5 * math.cos(k * .9), .1 - .5 * math.sin(k * .9), 1.3 + .1 * k) for k in range(15)], .11, '#3f9a5c')
    folk(3.9, -.5, AMBER, 2, '#8a3f22', 'curly', 1.45, -30, ('fwd', 'up'), helmet=True), bub(3.2, -1.2, 3.8, .8, 4)


def card_6():  # Купол протікає
    light(sky='#e6f6ee', sky_power=.8, sun=2.5), sea_back(), ground(FLOOR)
    with at(-.4, 1.8, 0, 1.0):
        dome(4.2, .4, TEAL, 10)
        hut(-1.2, .3, .72, RED, z=.3), hut(1.5, .6, .62, AMBER, z=.3)
    for x, y, z, r in ((-2.6, -1.4, 3.1, -28), (1.7, -1.6, 3.1, 24)):  # patches
        with at(x, y, z, ry=r):
            slab([(-.5, -.35), (.5, -.35), (.5, .35), (-.5, .35)], .1, ORANGE, bevel=.03)
            for sx in (-.36, .36):
                for sz in (-.2, .2):
                    ball(sx, -.06, sz, .06, DARK, seg=8)
    for k, z in enumerate((3.9, 3.0, 2.1, 1.5)):
        lathe([(0, 0), (.16, .06), (.2, .2), (.1, .4), (0, .62)], '#4fb3d4', 'gloss', sub=1, pos=(-.35 + .04 * k, -2.9, z), s=(.9, .9, .9))
    with at(-.35, -2.6, 0, .85):
        bucket(BLUE, '#4fb3d4')
    folk(3.9, -.9, GREEN, 5, '#1e1a18', 'scarf', 1.45, -28, ('up', 'fwd')), coral(-5.0, -.2, .55, CORAL, depth=1)
    with at(2.75, -1.35, 3.0, .8):
        trowel()


def card_7():  # Торги в гроті
    light(sky='#bfe6ea', sky_power=.7, sun=2.3), sea_back('#2f7f96', '#58a9b8'), ground('#c9b896')
    for x, z, r, y in ((-7, 2, 3.0, 4), (-5.4, 6.6, 2.8, 4), (-1.4, 8.4, 2.9, 4.5), (3.0, 8.0, 2.9, 4.2), (6.2, 5.6, 2.9, 4), (7.4, 1.6, 3.0, 4)):
        ball(x, y, z, r, '#7a7088', s=(1.15, .7, 1), seg=24)
    for x, c in ((-4.2, PINK), (4.4, MINT)):
        jelly(x, 2.6, 4.4, .62, c, 0)
    with at(-.9, .8, 0):
        lathe([(0, 0), (1.6, 0), (1.5, .7), (0, .8)], ROSE), octopus(1.0, OCTO, ((-2.6, .1, -.6), (-2.0, 1.9, 0), (-1.3, .1, -1.1), (-.4, .05, -1.4), (.5, .05, -1.4), (1.3, .1, -1.1), (2.1, 2.3, -.2), (2.6, .1, -.6)))
        with at(2.35, -.5, 3.1, .62, ry=-22):
            gavel()
    crowd([(-4.4, -.5), (-3.3, -1.2), (2.8, -.7), (4.0, -1.2), (5.1, -.5)], 3, (('up', 'down'), ('down', 'down'), ('down', 'up')), .92), swimmers(((-2.2, 1.6, 4.9), (2.4, 1.8, 5.1)), s=.32)


def card_8():  # Краби-будівельники
    day(houses=False), town(((-5.4, 6.4, 1.0, BLUE), (5.5, 6.4, 1.0, GREEN)))
    with at(0, 2.2, 0, 1.2):  # a house half built
        lathe([(0, 0), (1.9, 0), (1.85, .3), (0, .3)], '#cfc0a4')
        for r, h in ((0, .3), (1, .75), (2, 1.2)):
            for k in range(14):
                a = math.tau * (k + r * .5) / 14
                if r < 2 or k % 3 or k > 9:
                    with at(1.5 * math.cos(a), 1.5 * math.sin(a), h, rz=math.degrees(a)):
                        box(0, 0, 0, .36, .6, .42, ('#fbf3e6', '#f0dcc4')[(k + r) % 2], .08)
        for sx in (-1, 1):
            rod((sx * 1.9, -.4, 0), (sx * 1.9, -.4, 2.9), .08, WOOD)
        box(0, -.4, 2.8, 4.1, .3, .14, WOOD, .03)
    crab(-3.2, -.5, 1.15, RED, 12, True, trowel), crab(3.1, -.5, 1.15, ORANGE, -12, True, spade), crab(0, -1.5, .85, '#e8788f', 0, False)
    with at(0, -1.5, 1.72, .6):
        planks(2, 2.4)


def card_9():  # Попутна течія
    day()
    for k, (z, y) in enumerate(((1.0, .9), (1.9, .6), (2.9, 1.0), (3.9, 1.3))):
        tube([(6.5 - t * 1.05, y + .2 * math.sin(t), z + .34 * math.sin(t * .9 + k)) for t in range(0, 13)], .13, ('#ffffff', '#c9f0ee')[k % 2], taper=[.3] + [1] * 10 + [.8, .2])
    with at(-.4, -.5, 2.0, 1.5, ry=-78, rz=0):
        person(0, 0, ORANGE, 1, '#4a2c1a', 'curly', 1.0, 70, ('up', 'up'))
    swimmers(((-3.6, -.6, 2.9), (-4.4, .2, 2.0), (-3.2, .3, 1.2), (3.2, -.3, 3.3)), s=.36), bub(2.6, -.6, 1.2, 1.0, 4)


def card_10():  # Кит співає
    light(sky='#f4d9ea', sky_power=.7, sun=2.3), sea_back('#4a4f8e', '#7a7fc0'), ground('#a8648a')
    box(0, 3.6, 0, 11.5, 4, .6, '#e2b58e', .08)
    with at(.5, 3.4, 2.75, .86):
        whale()
    for sx in (-1, 1):
        sheet([[(sx * (4.9 + i * .22), 1.5 + .16 * math.sin(i * 1.9), z) for z in (0, 2, 4, 6.8)] for i in range(12)], '#c9405e', .14)
    note(-3.2, 1.4, 3.4, 1.3, AMBER), note(-3.9, 1.3, 4.4, 1.0, CREAM), note(-2.4, 1.3, 4.7, 1.1, MINT)
    for k in range(7):
        x = -4.2 + 1.4 * k
        box(x, -1.4, .3, 1.1, .3, 1.25, '#7d2450' if k != 4 else AMBER, .16), box(x, -1.05, .3, 1.1, .8, .35, '#7d2450' if k != 4 else AMBER, .1)
    crowd([(-4.2, -.75), (-2.8, -.75), (-1.4, -.75), (0, -.75), (2.8, -.75), (4.2, -.75)], 3, (('up', 'down'), ('down', 'down')), .72, 180)
    with at(1.4, -1.6, 1.72, .5, rx=-8):
        paper(1.4, .9, 2)


def airlock(r=2.0, open_=True):
    """A round door in a frame, its middle at the origin."""
    ring(0, 0, 0, r, .2 * r, TEAL, rot=(90, 0, 0)), ring(0, -.16 * r, 0, r, .07 * r, BRASS, 'metal', rot=(90, 0, 0))
    for k in range(12):
        a = math.tau * k / 12
        ball(1.02 * r * math.cos(a), -.2 * r, 1.02 * r * math.sin(a), .07 * r, BRASS, 'metal', seg=12)
    slab(disc(r * .92), .1, LAMP if open_ else WALL, 'glow' if open_ else 'clay', bevel=.02)


def card_11():  # Сигнал зі шлюзу
    light(sky='#bcd8f0', sky_power=.6, sun=1.7, sun_col=(.9, .95, 1)), sea_back('#1f5a78', '#3f86a0'), ground('#b9b49a'), town(((-5.4, 6.4, 1.0, VIOLET), (5.8, 6.6, 1.0, BLUE)))
    with at(.9, 2.6, 0):
        box(0, .6, 0, 6.2, 2.0, 4.9, WALL, .7), box(0, .6, 4.7, 6.6, 2.4, .5, RED, .2)
        with at(0, -.45, 2.35):
            airlock(1.75)
        folk(0, -1.1, AMBER, 0, '#4a2c1a', 'bun', 1.15, 0, ('up', 'hip'))
        with at(-1.15, -1.35, 2.75):
            ball(0, 0, 0, .4, '#ff6a4a', 'glow'), lathe([(.46, 0), (0, .38)], IRON, pos=(0, 0, .25), solid=.05), ring(0, 0, -.3, .24, .06, IRON), ring(0, 0, .72, .14, .035, IRON, rot=(90, 0, 0))
    for r in (.7, 1.05):
        tube([(-.25 + r * math.cos(math.radians(a)), 1.1, 2.75 + r * math.sin(math.radians(a))) for a in (150, 180, 210)], .05, '#fff0b0', 'glow')
    folk(-3.4, -.6, BLUE, 2, '#8a3f22', 'curly', 1.45, 40, ('down', 'up'), helmet=True), bub(-3.0, -1.0, 3.9, .8, 4), kelp(5.0, 0, 3.4, rz=0)


def card_12():  # Чорнильна хмара
    day(houses=False), town(((-5.2, 6.2, 1.0, AMBER), (5.6, 6.2, 1.0, RED)))
    for i, (x, y, z, r) in enumerate(((1.0, 1.8, 1.5, 1.4), (2.6, 1.6, 2.4, 1.5), (3.9, 1.3, 1.3, 1.4), (1.7, 1.5, 3.4, 1.2), (3.6, 1.6, 3.6, 1.1), (.2, 1.3, 2.7, .8), (4.9, 1.0, 2.5, .9), (2.4, .7, .9, 1.1), (5.2, 1.1, .6, .8))):
        ball(x, y, z, r, ('#3b3560', '#4c4678', '#433d6c')[i % 3], s=(1.1, .85, .95), seg=28)
    with at(-2.3, -.2, 0, 1.12):
        octopus(1.0, OCTO, ((-2.4, .2, 0), (-1.6, 2.5, -.6), (-1.1, .1, -1.0), (-.4, .05, -1.3), (.5, .05, -1.3), (1.2, .1, -1.0), (1.6, 2.5, -.6), (2.3, .2, 0)), mood='shock')
    folk(3.4, -1.1, GREEN, 0, '#4a2c1a', 'short', 1.25, -20, ('fwd', 'up'))


def card_13():  # Скат-таксі
    day(houses=False), town(((-5.4, 8, .9, RED), (-2.8, 9, .85, AMBER), (4.8, 8.4, .9, VIOLET)))
    with at(-.1, .3, 1.6, 1.0, ry=6, rx=24, rz=-24):
        ray()
    folk(.1, .2, ORANGE, 3, '#2b211d', 'curly', .9, -8, ('up', 'up'), z=2.05)
    for x, z in ((3.7, 1.5), (4.2, 2.7)):
        wind(x + .6, -.6, z, .75)
    ball(.2, .2, .01, 1.7, '#cdb88c', s=(1.3, .7, .02)), bub(-3.9, -.4, 1.0, 1.0, 5), coral(-4.8, -.6, .45, CORAL, depth=1)


def card_14():  # Повний балон
    day()
    lathe([(0, 0), (1.9, 0), (1.85, .5), (0, .55)], '#c98a5a', pos=(-1.4, 0, 0))
    with at(-1.5, -.1, .52, 1.42):
        tank()
    folk(2.8, -.4, BLUE, 4, '#1e1a18', 'bun', 1.55, -24, ('up', 'hip'), helmet=True), bub(1.4, -.7, 2.4, 1.0, 5), bub(-3.4, .2, 1.8, .8, 4)


def card_g1():  # Ніч сяйва
    light(sky='#8fa8e0', sky_power=.55, sun=1.2, sun_col=(.8, .88, 1)), sea_back('#173a63', '#24557f'), ground('#7f8fb4'), town(((-5.2, 6, 1.0, RED), (-1.7, 7, 1.0, BLUE), (1.9, 7, .95, AMBER), (5.3, 6, 1.0, GREEN)))
    for k in range(34):
        x, z = -6.4 + 12.8 * ((k * .618) % 1), .8 + 4.9 * ((k * .377 + .1) % 1)
        ball(x, 1.5 + 3 * ((k * .23) % 1), z, .06 + .05 * (k % 3), ('#7ff0d8', '#a9f4ff', '#ffe9a8')[k % 3], 'glow', seg=12)
    for x, z, s in ((-3.4, 3.2, .66), (3.3, 3.5, .6)):
        with at(x, .4, z, s):
            lantern_fish()
    for x, y, h, c in ((-.6, 2.6, 4.2, PINK), (1.2, 3.0, 3.5, MINT)):
        jelly(x, y, h, .66, c, 0, '#d6fff4')
    crowd([(-4.4, -.9), (-3.0, -1.3), (-1.5, -.9), (0, -1.3), (1.5, -.9), (3.0, -1.3), (4.4, -.9)], 2, (('up', 'down'), ('up', 'up'), ('down', 'up')), .78)


def card_g2():  # Баржа з піском
    day()
    sub(-3.7, .4, 2.3, .235, RED), tube([(-1.95, .3, 2.2), (-1.2, .2, 1.9), (-.5, 0, 1.9)], .05, IRON)
    with at(2.0, 0, .4):  # the barge
        sheet([[(x * (1 - .1 * k), y * (1 - .12 * k), 1.5 - .45 * k) for k in range(4)] for x, y in ((-2.7, -.6), (-2.3, -1.25), (0, -1.35), (2.3, -1.25), (2.7, -.6), (2.7, .6), (2.3, 1.25), (0, 1.35), (-2.3, 1.25), (-2.7, .6), (-2.7, -.6))], BLUE, .16), box(0, 0, .15, 4.0, 1.9, .3, shade(BLUE, .8), .1)
        ring(0, 0, 1.52, 1, .001, CREAM), tube([(-2.7, -.6, 1.52), (-2.3, -1.25, 1.52), (2.3, -1.25, 1.52), (2.7, -.6, 1.52)], .1, CREAM)
        ball(-.9, 0, 1.35, 1.35, SAND, s=(1.15, .8, .9)), ball(.3, .1, 1.3, 1.0, shade(SAND, .95), s=(1.1, .85, .85))
        for x, c in ((1.3, '#6fc7c9'), (1.95, '#f2b63c')):
            ball(x, -.25, 1.75, .42, c, 'gloss', seg=24)
        ball(1.65, .5, 1.95, .5, '#e8a0c4', 'gloss', seg=24)
    crab(-3.5, -1.3, .7, ORANGE, 10, True, spade), folk(.3, -1.9, GREEN, 1, '#4a2c1a', 'long', 1.05, 10, ('down', 'up')), bub(5.2, 0, 2.6, .9, 4)


def card_g3():  # Нові коралові саджанці
    day(houses=False), town(((-5.4, 7, 1.0, BLUE), (0, 7.6, 1.0, RED), (5.4, 7, 1.0, VIOLET)))
    for x, y, c, s in ((-3.9, .6, CORAL, .72), (-1.9, 1.0, PINK, .62), (.1, .7, ORANGE, .7), (2.1, 1.0, '#b79ae0', .6), (4.1, .6, MINT, .68)):
        lathe([(0, 0), (.62, 0), (.8, .72), (.86, .8), (0, .74)], '#c97b52', pos=(x, y, 0)), coral(x, y, s, c, .7, turn=x * 40, depth=1)
    folk(-3.0, -1.0, GREEN, 2, '#4a2c1a', 'long', 1.2, 16, ('fwd', 'down')), folk(3.2, -1.0, AMBER, 5, '#1e1a18', 'short', 1.2, -16, ('down', 'fwd'))
    with at(.1, -1.5, 0, .9):
        bucket(BLUE), coins(0, 0, 6, .36, .82)
    coins(1.2, -1.8, 4, .4), coins(-1.0, -1.9, 3, .4)


def card_g4():  # Фестиваль медуз
    light(sky='#f4e0ee', sky_power=.7, sun=2.2), sea_back('#3f77a6', '#6fa6cc'), ground('#dcc6a4'), town(((-5.6, 7, 1.0, VIOLET), (0, 8, 1.0, GREEN), (5.6, 7, 1.0, RED)))
    for x, c in ((-3.6, RED), (3.6, BLUE)):
        with at(x, 1.7, 0, 1.12):
            stall(c, 2.6, None)
            for k, dx in enumerate((-.8, 0, .8)):
                with at(dx, -.4, .98, .36):
                    open_shell(1.0, (PINK, ORANGE, MINT)[k])
    for x, y, z, r, c in ((-1.6, 1.8, 3.3, .62, ROSE), (0, 2.4, 4.0, .8, PINK), (1.6, 1.8, 3.4, .64, '#8a6fd0'), (-5.3, .9, 3.6, .5, MINT), (5.3, .9, 3.7, .5, ORANGE)):
        jelly(x, y, z, r, c, 0)
    crowd([(-4.7, -.9), (-3.2, -1.3), (-1.6, -.9), (0, -1.2), (1.6, -.9), (3.2, -1.3), (4.7, -.9)], 4, (('up', 'down'), ('down', 'up'), ('up', 'up')), .82)


def card_g5():  # Каламутна вода
    light(sky='#d9e0c8', sky_power=.8, sun=1.5), sea_back('#9aa886', None), ground('#b9ad88')
    town(((-3.9, 2.6, 1.15, RED), (0, 3.4, 1.25, VIOLET), (3.9, 2.6, 1.15, GREEN)))
    for i, (x, y, z, r) in enumerate(((-6, 0, .4, 1.3), (-4.4, -.6, .3, 1.0), (-2.7, -.2, .4, 1.15), (-1.1, -.8, .2, .95), (.6, -.3, .4, 1.15), (2.2, -.8, .2, 1.0), (3.8, -.3, .4, 1.2), (5.4, -.5, .5, 1.3), (-5.8, 2, 3.4, 1.1), (-1.9, 2.4, 4.3, .8), (1.9, 2.4, 4.4, .85), (6, 2, 3.6, 1.1))):
        ball(x, y, z, r, ('#d3c8a0', '#c6bc92')[i % 2], s=(1.2, .9, .75), seg=28)
    with at(-2.0, -.9, 2.5, .62):
        lantern_fish()
    for k in range(18):
        ball(-5.5 + 11 * ((k * .618) % 1), -.9, 1.4 + 3.6 * ((k * .377) % 1), .07, '#efe6c4', seg=10)


def card_g6():  # День першого купола
    light(sky='#a9c0ee', sky_power=.7, sun=1.8, sun_col=(1, .95, .85)), sea_back('#23608a', '#3f8ab0'), ground('#cdb999'), town(((-5.4, 5.6, 1.0, RED), (5.4, 5.6, 1.0, BLUE)))
    with at(0, 2.8, 0):
        lathe([(0, 0), (3.2, 0), (3.1, .5), (0, .55)], WALL), dome(2.7, .7, AMBER, 8), coral(-.9, .3, .55, CORAL, .5, depth=1), hut(.6, .2, .62, ROSE, z=.5)
    for x, z, c in ((-3.6, 4.0, '#ffd98a'), (3.6, 4.1, '#ff9ab8')):  # bursts of glowing bubbles
        for k in range(12):
            a = math.tau * k / 12
            q = 1.05 if k % 2 else .7
            ball(x + q * math.cos(a), 6, z + q * math.sin(a), .11, c if k % 2 else '#a9f4ff', 'glow', seg=12)
    garland(3.9, 1.0, (RED, AMBER, BLUE, GREEN), sag=.5), crowd([(-3.6, -.4), (-2.2, -.9), (-.75, -.6), (.75, -.9), (2.2, -.6), (3.6, -.9)], 5, (('up', 'up'), ('up', 'down'), ('down', 'up')), .92)


CARDS = {n[5:]: f for n, f in list(globals().items()) if n.startswith('card_')}


# ---- the six characters: busts, the head's middle at the origin, radius about 1 ----

def p_builder(skin):  # Гліб, склодув куполів: рудий, борода, пов'язка, окуляри на лобі, трубка зі скляним куполом
    from portraits import arm, beard, collar, torso, vest
    hair_cap('#b5542a', 62, 92, 118, waves=12, depth=.02), beard('#b5542a')
    tube([(1.1 * math.cos(math.radians(a)), 1.08 * math.sin(math.radians(a)), .55) for a in range(0, 360, 15)], .13, BLUE, closed=True)
    for sx in (-1, 1):
        with at(sx * .36, -.96, .66, rx=-26, rz=sx * 14):
            ring(0, -.08, 0, .28, .08, BRASS, 'metal', rot=(90, 0, 0)), ball(0, -.03, 0, .27, '#4fb3c4', 'gloss', s=(1, .4, 1), seg=22)
    torso('#f0dcc0', skin, left=False), collar('#fff3dd'), vest('#8a5a34', 26)
    arm('#f0dcc0', skin, (1.05, -1.2, -1.9))
    rod((1.0, -1.42, -2.7), (1.16, -1.42, -.9), .08, GREY, kind='metal')
    ball(1.2, -1.42, -.35, .58, '#8fdce4', 'gloss', seg=36), ring(1.2, -1.42, -.72, .3, .07, ORANGE), ball(1.02, -1.9, -.12, .12, '#ffffff', 'glow', s=(1, .3, 1.4), seg=12)
    tube([(-1.2, .05, -1.65), (-1.62, -.4, -2.45), (-1.2, -1.2, -2.3)], .34, '#f0dcc0'), ball(-1.0, -1.35, -2.25, .3, skin)
    for k, c in enumerate(('#f2b63c', '#ee7d63', '#6fc7c9')):
        ball(-1.15 + .3 * k, -1.55, -1.95 + .16 * (k % 2), .24, c, 'gloss', seg=20)


def p_negotiator(skin):  # Марина, русалка-крамарка: сріблясто-фіалкові коси, вінець із коралів і мушель, луска, перлина в мушлі
    from portraits import arm, torso
    hair = '#8f86c8'
    ball(0, .38, -.6, 1.08, hair, s=(1.18, .62, 1.6)), hair_cap(hair, 50, 104, 130, waves=16, depth=.018, part=.35)
    for sx in (-1, 1):
        tube([(sx * .98, -.12, .1), (sx * 1.22, -.25, -.65), (sx * 1.05, -.52, -1.45), (sx * 1.22, -.72, -2.1), (sx * 1.02, -.85, -2.7)], .3, hair, taper=(.8, 1.1, 1, .8, .3))
    for a, h, c in ((-52, .55, CORAL), (-28, .72, PINK), (28, .72, CORAL), (52, .55, PINK)):
        q = math.radians(a)
        with at(1.02 * math.sin(q), -.42, 1.0 * math.cos(q) + .08, h, ry=a * .7):
            tube([(0, 0, 0), (0, 0, .7), (-.2, 0, 1.2)], .15, c, taper=(1.1, 1, .8)), tube([(0, 0, .6), (.3, 0, 1.0)], .12, c)
    with at(0, -.62, .92, .62, rx=-12):
        scallop(1.0, '#ffe3ea', '#ffffff', 7, .18), pearl(0, -.24, .14, .2)
    for sx in (-1, 1):
        with at(sx * 1.06, -.18, -.05, ry=sx * 62):  # fin ears
            scallop(.55, '#6fc7b8', '#a9e8dc', 5, .1)
        pearl(sx * 1.05, -.36, -.42, .11)
    torso(skin, skin, left=False), lathe([(1.12, -1.5), (1.38, -1.72), (1.5, -2.2), (1.56, -7)], '#2f9f94', solid=.12, s=(1, .66, 1), sub=1)
    for r, z in enumerate((-1.85, -2.15, -2.45)):
        for k in range(-4, 5):
            a = math.radians((k + .5 * (r % 2)) * 19)
            ball(1.52 * math.sin(a), -1.03 * math.cos(a), z, .17, ('#5fc9b8', '#3fb0a4')[(k + r) % 2], s=(1, .4, 1), seg=14)
    for k in range(9):
        a = math.radians(200 + k * 17.5)
        pearl(.54 * math.cos(a), -.12 + .52 * math.sin(a), -1.08 - .1 * math.sin(math.radians(k * 22.5)), .1)
    arm(skin, skin, (1.1, -1.2, -1.95))
    with at(1.0, -1.5, -1.92, .5):
        open_shell(1.0, '#e8788f'), pearl(0, -.1, .78, .42)
    tube([(-1.2, .05, -1.65), (-1.62, -.4, -2.45), (-1.2, -1.2, -2.35)], .3, skin), ball(-1.0, -1.35, -2.3, .28, skin)


def p_auctioneer(skin):  # Октавія, восьминіжка-ведуча: сама голова й руки, метелик, два молотки
    from portraits import gavel as mallet
    ball(0, .1, .5, 1.42, OCTO, s=(1, .95, 1.12), seg=56), ball(0, 0, -.62, 1.02, OCTO, s=(1.08, .95, .7))
    for x, y, z, r in ((-.75, -.72, 1.35, .22), (.6, -.66, 1.6, .27), (.05, -.62, 1.85, .16), (1.05, -.55, .95, .17)):
        ball(x, y, z, r, OCTO_LIGHT, s=(1, .5, 1), seg=16)
    for sx in (-1, 1):
        ball(sx * .5, -1.08, .12, .37, '#ffffff', seg=28), ball(sx * .47, -1.37, .1, .21, DARK, 'gloss', s=(1, .6, 1.1), seg=18), ball(sx * .42, -1.49, .2, .06, '#ffffff', 'glow', seg=10), ball(sx * .86, -.92, -.42, .22, '#f7a08c', s=(1, .5, .7), seg=16)
        tube([(sx * .22, -1.22, .58), (sx * .5, -1.24, .68), (sx * .78, -1.08, .58)], .06, '#a83a2a')
    tube([(-.3, -1.12, -.46), (0, -1.18, -.62), (.3, -1.12, -.46)], .055, '#7a2a20')
    lathe([(.7, -1.0), (1.15, -1.35), (1.4, -1.9), (1.45, -7)], OCTO, s=(1, .7, 1), sub=1)
    for sx in (-1, 1):
        ball(sx * .3, -.86, -1.22, .28, BLUE, s=(1.2, .6, .85), rot=(0, sx * 12, 0))
    ball(0, -.96, -1.22, .14, '#1d4c78')
    arms = (((1.0, -.1, -1.6), (1.9, -.35, -1.9), (1.75, -.9, -1.2), (1.3, -1.15, -.9)), ((-1.0, -.1, -1.6), (-1.95, -.35, -1.9), (-1.9, -.7, -1.0), (-1.5, -.9, -.6)), ((.8, -.6, -2.0), (1.5, -1.0, -2.6), (1.0, -1.35, -2.4), (.5, -1.3, -2.15)), ((-.8, -.6, -2.0), (-1.5, -1.0, -2.6), (-1.1, -1.4, -2.2), (-1.4, -1.45, -1.8)))
    for pts in arms:
        tube(pts, .36, shade(OCTO, .95), taper=(1.2, 1, .7, .45))
        for p, q in zip(pts[1:], pts[2:]):
            ball((p[0] + q[0]) / 2, (p[1] + q[1]) / 2 - .24, (p[2] + q[2]) / 2, .1, '#ffd0c0', s=(1, .5, 1), seg=10)
    with at(1.3, -1.3, -.55, .85, ry=18, rz=-14):
        mallet(1.0)
    with at(-1.5, -1.05, -.3, .6, ry=-16, rz=14):
        mallet(1.0)


def p_logist(skin):  # Северин, капітан субмарини: кашкет, сиві вуса й бакенбарди, светр під шию, перископ
    from portraits import arm, torso
    hair = '#b9b4ac'
    hair_cap(hair, 60, 104, 120)
    for sx in (-1, 1):
        ball(sx * .92, -.35, -.4, .27, hair, s=(.7, 1, 1.5), seg=20), tube([(0, -1.05, -.24), (sx * .28, -1.04, -.32), (sx * .55, -.9, -.3)], .12, '#8f8a84', taper=(1.1, 1, .4))
    lathe([(0, 1.36), (.8, 1.38), (1.26, 1.16), (1.24, .96), (1.08, .74), (1.1, .42)], '#24445c', sub=1), ring(0, 0, .52, 1.1, .1, ORANGE), ball(0, -1.06, .42, .68, '#182f40', s=(1.12, .8, .12), rot=(14, 0, 0))
    with at(0, -1.24, .94, .075, rx=-10, rz=180):
        submarine(BRASS, lamp=False)
    torso('#e8e0d0', skin, left=False), lathe([(.52, -.78), (.62, -.85), (.66, -1.05), (.62, -1.2)], '#f3ecdf', solid=.16, sub=1)
    for z in (-1.75, -2.1, -2.45):
        lathe([(1.47, z - .07), (1.5, z), (1.47, z + .07)], '#3f7f9a', s=(1, .67, 1), solid=.05)
    arm('#e8e0d0', skin, (1.08, -1.2, -1.95))
    with at(1.02, -1.42, -2.0, .92):  # a pocket periscope
        rod((0, 0, -.7), (0, 0, 1.5), .19, BRASS, kind='metal'), ring(0, 0, .3, .2, .06, RED), tube([(0, 0, 1.4), (0, 0, 1.75), (-.12, -.3, 1.85)], .24, BRASS, 'metal'), ball(-.16, -.5, 1.86, .23, '#4fb3c4', 'gloss', s=(1, .4, 1), seg=20)
    tube([(-1.16, .05, -1.62), (-1.62, -.12, -2.5), (-1.6, -.35, -3.6)], .36, '#e8e0d0')


def p_financier(skin):  # Лукія, хранителька перлин: чорні гладкі коси пучком-мушлею, окуляри, рахівниця з перлин
    from portraits import collar, glasses, torso
    hair = '#241d24'
    hair_cap(hair, 48, 98, 122), ball(0, .15, 1.2, .5, hair, s=(1.15, 1, .85))
    for k in range(3):
        ring(0, .15, 1.06 + .17 * k, .5 - .13 * k, .07, '#3d3440')
    with at(.55, -.42, 1.0, .42, ry=28, rx=-8):
        scallop(1.0, ORANGE, '#ffd08a', 7, .2)
    for sx in (-1, 1):
        pearl(sx * 1.05, -.22, -.4, .13)
    glasses(ROSE), torso(ROSE, skin, left=False), collar('#fdeff2')
    ball(0, -.72, -1.2, .16, PEARL, 'gloss')
    with at(.05, -1.5, -2.2, rx=-16):  # the pearl abacus
        for sx in (-1, 1):
            box(sx * 1.0, 0, -.75, .14, .2, 1.5, '#a8703f', .04)
        for z in (-.78, .68):
            box(0, 0, z, 2.14, .2, .14, '#a8703f', .04)
        for r, z in enumerate((-.42, 0, .42)):
            rod((-1.0, 0, z), (1.0, 0, z), .035, GREY, kind='metal', seg=8)
            for k in range(5):
                x = (-.78 + .29 * k) + (.36 if k > 2 - (r % 2) else 0)
                ball(x, 0, z, .16, (PEARL, ORANGE, '#6fc7c9')[r], 'gloss', seg=16)
    for sx in (-1, 1):
        tube([(sx * 1.2, .05, -1.65), (sx * 1.72, -.6, -2.4), (sx * 1.25, -1.45, -2.45)], .3, ROSE), ball(sx * 1.14, -1.62, -2.35, .27, skin)


def p_traveler(skin):  # Дара, водолазка: кучері, маска на лобі, трубка, помаранчевий костюм
    from portraits import arm, curls, torso
    curls('#33211a', .31)
    tube([(1.18 * math.cos(math.radians(a)), 1.14 * math.sin(math.radians(a)), .62) for a in range(0, 360, 15)], .09, DARK, closed=True)
    with at(0, -1.02, .78, rx=-24):  # the mask on her forehead
        slab([(-.72, -.24), (-.2, -.3), (0, -.16), (.2, -.3), (.72, -.24), (.78, .2), (.5, .34), (-.5, .34), (-.78, .2)], -.3, ORANGE, bevel=.1), slab([(-.6, -.15), (-.2, -.2), (0, -.06), (.2, -.2), (.6, -.15), (.64, .14), (.42, .24), (-.42, .24), (-.64, .14)], -.38, '#4fb3c4', 'gloss', bevel=.05)
    tube([(-1.12, -.35, -.55), (-1.28, -.3, .1), (-1.26, -.1, .9), (-1.22, 0, 1.5)], .11, '#f2c94c'), ring(-1.22, 0, 1.45, .13, .05, RED)
    torso(ORANGE, skin, left=False), lathe([(.5, -.8), (.62, -.92), (.6, -1.12)], DARK, solid=.12, sub=1)
    with at(0, -1.04, 0):
        slab([(-.1, -3), (.1, -3), (.1, -1.2), (-.1, -1.2)], .1, DARK, bevel=.02)
    for sx in (-1, 1):
        tube([(sx * .68, .1, -1.16), (sx * .8, -.72, -1.5), (sx * .86, -.98, -2.2), (sx * .95, -.98, -3)], .13, '#24445c'), box(sx * .84, -1.06, -2.05, .34, .08, .24, BRASS, .03, 'metal')
    arm(ORANGE, skin, (1.06, -1.25, -1.8))
    with at(1.04, -1.48, -1.4, .82, ry=8):  # a hand lamp
        ball(0, 0, 0, .42, LAMP, 'glow'), lathe([(.5, 0), (.4, .25), (0, .42)], TEAL, pos=(0, 0, .28), solid=.06), ring(0, 0, -.36, .3, .07, TEAL), ring(0, 0, .8, .2, .05, TEAL, rot=(90, 0, 0))
        for k in range(4):
            a = math.tau * k / 4 + .7
            rod((.42 * math.cos(a), .42 * math.sin(a), -.36), (.44 * math.cos(a), .44 * math.sin(a), .3), .035, TEAL, seg=8)
    tube([(-1.16, .05, -1.62), (-1.62, -.12, -2.5), (-1.6, -.35, -3.6)], .36, ORANGE)


CAST = {
    'builder': ('#6fb8c0', SKIN[0], p_builder, '#9a4522'), 'negotiator': ('#e59a8a', SKIN[2], p_negotiator, '#6f66a8'),
    'auctioneer': ('#f0c878', SKIN[0], p_auctioneer, None), 'logist': ('#d98f6c', SKIN[4], p_logist, '#8f8a84'),
    'financier': ('#8fb8d8', SKIN[2], p_financier, '#241d24'), 'traveler': ('#7cb8a0', SKIN[5], p_traveler, '#241a16'),
}


# ---- corner signs and cells: 10 units wide, seen from the front ----

def plaque(col):
    lathe([(0, 0), (4.6, 0), (4.8, .3), (4.8, .9), (4.4, 1.25), (0, 1.25)], col, sub=1), ring(0, 0, 1.2, 4.2, .16, shade(col, 1.25))


def k_start():  # Головний шлюз
    plaque(RED)
    with at(0, 0, 5.1):
        airlock(3.1)
        with at(0, -.55, 0):  # the wheel of the hatch
            ring(0, 0, 0, 1.35, .24, BRASS, 'metal', rot=(90, 0, 0)), ball(0, 0, 0, .42, BRASS, 'metal')
            for a in (0, 60, 120):
                with at(ry=a):
                    rod((0, 0, -1.7), (0, 0, 1.7), .15, BRASS, kind='metal')


def k_jail():  # Декомпресія: a chamber with a porthole, bubbles and an hourglass-like dial
    plaque('#3f6f80')
    with at(0, .3, 4.5):
        ball(0, 0, 0, 3.2, WALL, s=(1.1, .85, 1), seg=48), ring(0, -.2, 0, 3.3, .3, TEAL, rot=(90, 0, 0), s=(1.06, 1, .97))
        with at(0, -2.5, .7):
            ring(0, 0, 0, 1.65, .4, BRASS, 'metal', rot=(90, 0, 0)), ball(0, .1, 0, 1.65, '#8fdce4', 'gloss', s=(1, .3, 1), seg=36)
            for x, z, r in ((-.6, -.6, .34), (.45, -.1, .46), (-.2, .75, .28)):
                ball(x, -.45, z, r, '#ffffff', 'gloss', seg=18)
        rod((0, 0, 3.0), (0, 0, 3.8), .8, TEAL), rod((0, 0, 3.8), (0, 0, 4.1), 1.2, BRASS, kind='metal')
        for x, z, r in ((2.5, 3.2, .42), (3.1, 4.4, .55), (2.4, 5.4, .36)):
            ball(x, -.4, z, r, BUBBLE, 'gloss', seg=20)


def k_fair():  # Затонулий ярмарок: a striped tent and a coral hammer
    plaque('#a8701a')
    with at(-.9, .4, 1.2):
        lathe([(0, 0), (2.6, 0), (2.6, 2.2), (0, 2.2)], CREAM)
        for k in range(12):
            a0 = math.tau * k / 12
            sheet([[(r * math.cos(a0 + u * math.tau / 12), r * math.sin(a0 + u * math.tau / 12), z) for r, z in ((3.3, 1.9), (1.9, 3.4), (.7, 5.2), (.05, 6.4))] for u in (0, .5, 1)], RED if k % 2 else CREAM, .2)
        box(0, -2.55, 0, 1.6, .4, 2.0, DARK, .1), ball(0, 0, 6.7, .5, BRASS, 'metal')
    with at(2.6, -1.6, 4.3, 1.0, ry=24):
        rod((0, 0, -2.8), (0, 0, 1.4), .36, WOOD), rod((-1.5, 0, 1.6), (1.5, 0, 1.6), .85, CORAL), ball(-1.5, 0, 1.6, .85, CORAL, s=(.5, 1, 1)), ball(1.5, 0, 1.6, .85, CORAL, s=(.5, 1, 1))
        for x in (-.95, .95):
            ring(x, 0, 1.6, .87, .13, shade(CORAL, 1.25), rot=(0, 90, 0))


def k_go():  # Стрімка течія: a swirl that ends in an arrow
    plaque('#1f7f8a')
    with at(0, 0, 5.2):
        n = 40
        pts = [((.35 + 3.0 * k / n) * math.cos(k * .3 + .5), -.2 - .4 * (1 - k / n), (.35 + 3.0 * k / n) * math.sin(k * .3 + .5)) for k in range(n + 1)]
        tube(pts, .62, '#58c4cc', 'gloss', taper=[.35 + .75 * k / n for k in range(n + 1)]), tube([(x * 1.01, y - .5, z * 1.01) for x, y, z in pts[6:]], .15, '#ffffff', taper=[.3 + .7 * k / 35 for k in range(35)])
        (x0, _, z0), (x1, y1, z1) = pts[-2], pts[-1]
        with at(x1, y1 - .4, z1, ry=math.degrees(math.atan2(x1 - x0, z1 - z0))):
            slab([(-1.6, .2), (1.6, .2), (0, 2.6)], 1.0, ORANGE, bevel=.2)
    for x, z, r in ((-3.9, 7.6, .38), (-3.4, 8.6, .26)):
        ball(x, -.3, z, r, BUBBLE, 'gloss', seg=18)


def k_event():  # Рибка-ліхтарик
    with at(.55, 0, 4.1, 1.85, ry=6):
        lantern_fish()
    for x, z, r in ((-1.6, .7, .4), (-.6, 1.3, .3), (3.3, 7.4, .4)):
        ball(x, -.2, z, r, BUBBLE, 'gloss', seg=18)


def k_tax():  # Збір: a shell full of pearls
    with at(0, .3, .6, 3.1):
        open_shell(1.0, '#e8788f')
        for x, y, z, r in ((0, -.1, .78, .36), (-.55, -.1, .64, .27), (.56, -.12, .64, .28), (-.25, -.45, .58, .22), (.3, -.48, .58, .2), (.02, .2, 1.18, .24)):
            pearl(x, y, z, r)


CORNERS = {'start': k_start, 'jail': k_jail, 'fair': k_fair, 'goToJail': k_go}
CELLS = {'event': k_event, 'tax': k_tax}


def centre():  # the heart of the town: a great open shell with its pearl lamp, corals and round houses about it
    lathe([(0, 0), (4.75, 0), (4.6, .22), (4.0, .5), (0, .6)], '#f3e2ba', sub=1)
    with at(0, .5, .45, 1.0):
        with at(0, 1.0, .35, rx=-10):  # the lid
            scallop(4.1, '#e8788f', '#f7b0ba', 11, .5)
            with at(0, -.42, .3):
                scallop(3.45, '#f3b0bf', '#f9cdd6', 11, .22)
        with at(0, 0, .55):
            ball(0, -.2, 0, 3.05, '#e8788f', s=(1, .62, .34)), ball(0, -.25, .42, 2.8, '#f6bcc9', s=(1, .6, .22))
            for k in range(-5, 6):
                a = math.radians(k * 17)
                ball(2.98 * math.sin(a), -.2 - 1.86 * math.cos(a), .12, .36, '#f7b0ba', s=(1, 1, .85), seg=18)
        ball(0, -.45, 2.0, 1.12, '#ffe6ae', 'gloss', seg=48)
    for x, y, s, c, t in ((-3.7, .5, .72, '#e2553f', 0), (3.7, .4, .74, '#f2a344', 60), (-2.9, 1.7, .6, '#f0a3b4', 30), (3.0, 1.7, .6, '#b06fc0', 110)):
        coral(x, y, s, c, .4, turn=t)
    for x, y, s, c in ((-3.5, -1.6, .42, BLUE), (3.55, -1.6, .42, GREEN), (-2.1, -2.75, .34, AMBER), (2.2, -2.75, .34, VIOLET)):
        hut(x, y, s, c, z=.36)
    kelp(-4.3, -.4, 2.6, '#3f9a5c', .2, rz=0, w=.36), kelp(4.3, -.5, 2.4, '#58ad5e', .2, rz=0, phase=2, w=.36)


def ornament():  # a clump of coral and kelp on a stone, a little fish passing
    ball(-1.2, 0, -1.9, 2.4, '#a79a94', s=(1.35, .8, .36)), ball(1.4, -.1, -2.0, 1.4, '#978a88', s=(1.3, .8, .4))
    coral(-1.7, 0, .78, '#ee6a50', -1.4, turn=30), coral(.7, -.1, .5, PINK, -1.6, turn=80, depth=1), kelp(-3.6, .2, 3.6, '#4fb07a', -1.9, rz=0, w=.5), kelp(1.9, .3, 2.9, '#5fbf7a', -1.8, rz=0, phase=1.6, w=.45)
    with at(4.0, 0, .9, .72, rz=0, ry=-6):
        fishy(ORANGE)
    for x, z, r in ((2.7, 1.8, .16), (3.0, 2.3, .11), (-.2, 1.7, .14)):
        ball(x, 0, z, r, BUBBLE, 'gloss', seg=14)


CENTRE, ORNAMENT = centre, ornament


# ---- the hub's deep: a submarine and a jellyfish in place of the boat and the cloud ----

def hub_submarine():
    with at(-.1, 0, 0, .29, rz=-8, ry=-3):
        submarine('#e8a23a')


# name: (what stands in the frame, (width, height, centre height) of the frame)
HUB = {'submarine': (hub_submarine, (6.2, 5.2, -.55)), 'jelly': (lambda: jelly(0, 0, .8, 1.25, PINK, 0), (4.4, 4.8, 0))}
