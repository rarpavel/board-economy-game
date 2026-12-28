"""Card scenes, portraits, corner signs and the centre of the «Мерехтливий острів» skin (skin.fantasy): our own world in
the clay of the other skins. No characters, places or images of anybody else's story."""
import math
import random

import clay
from clay import CREAM, DARK, GOLD, SKIN, WOOD, at, ball, box, lathe, light, ring, rod, shade, sheet, slab, tube
from fantasy_buildings import (LIT, STONE, WHITE, balloon_ship, cap, cottage, crescent, crystal, dragon, dragon_head,
                               mushroom, oak, smoke, snail, star, tint)
from pieces import plaque
from portraits import FLAT, arm, gavel as small_gavel, on_torso, torso, vest
from props import (basket, bush, cloud, coins, crowd, envelope, garland, gavel, ground, hammer, house, ladder, mound,
                   person, planks, rain, sky)

DAY, DUSK, NIGHT = '#bfdcea', '#c9b6e2', '#2e2f5e'
GRASS, DARKGRASS = '#a9c48c', '#5f7f78'
LEAF, DRAGON = '#6f9f58', '#3f9d78'
FACE = -90  # turns a thing that looks along +x towards the camera
YARD = -135  # turns a building of fantasy_buildings.py (its front is the +x+y diagonal) towards the camera


def day(c=GRASS):
    sky(DAY), ground(c), mound(-6, 9, 7, 2.2, shade(c, .94)), mound(6, 10, 8, 2.8, tint(c, 1.12))
    cloud(-4.8, 10, 4.5, 1.0), cloud(5.2, 11, 4.9, .9)


def dusk(c='#8fae8c'):
    light(sky='#e8d8f0', sky_power=.72, sun=2.2, sun_col=(1, .9, .86))
    sky(DUSK), ground(c), mound(-6, 9, 7, 2.4, shade(c, .9)), mound(6, 10, 8, 2.9, shade(c, .96))


def night(c=DARKGRASS):
    light(sky='#8b93d8', sky_power=.62, sun=1.35, sun_col=(.86, .88, 1))
    sky(NIGHT), ground(c), mound(-6, 9, 7, 2.2, shade(c, .85)), mound(6, 10, 8, 2.7, shade(c, .9))
    rnd = random.Random(4)
    for _ in range(26):
        ball(rnd.uniform(-9, 9), 11.4, rnd.uniform(3.2, 8.2), rnd.uniform(.04, .09), '#fff3c4', 'glow', seg=10)


def building(draw, x, y, s, turn=0, z=0):
    with at(x, y, z, s, rz=YARD + turn):
        draw()


def shroom(x, y, s, c='#b0432c', h=1.4):
    with at(x, y, 0, s):
        lathe([(0, 0), (.42, 0), (.3, h * .5), (.34, h), (0, h)], CREAM, sub=1), cap(0, 0, h, 1.0, .85, c)


def pup(c=DRAGON, belly='#f0d9a0', asleep=False, wing=1.0):
    """A dragon the size of a dog, sits and looks along +x; about 9 units tall."""
    ball(0, 0, 3.0, 2.5, c, s=(.95, 1, 1.15)), ball(.75, 0, 2.8, 2.1, belly, s=(.92, .82, 1.08))
    rod((.2, 0, 4.6), (.7, 0, 6.2), 1.25, c, 1.1)
    for sy in (-1, 1):
        ball(1.2, sy * 1.6, .75, 1.0, c, s=(1.5, .85, .75)), ball(-.2, sy * 1.7, 1.5, 1.3, c, s=(1.1, .8, 1.1))
        tube([(.9, sy * 1.7, 4.2), (1.9, sy * 1.9, 3.3), (2.6, sy * 1.4, 3.2)], .5, c, taper=(1.1, 1, .9))
        if wing:
            with at(-1.2, sy * 1.3, 4.6, wing):
                sheet([[(0, 0, 0), (-.6, sy * 1.6, 2.6), (-1.2, sy * 3.2, 3.6)], [(-.2, sy * .3, -.9), (-.7, sy * 1.9, .9), (-1.3, sy * 4.0, 1.6)],
                       [(-.3, sy * .3, -1.7), (-.8, sy * 1.6, -.9), (-1.4, sy * 3.2, -.1)]], tint(c, 1.3), .3)
    tube([(-1.6, 0, 1.2), (-3.4, .8, .8), (-4.8, 2.0, .9), (-5.2, 3.6, 1.6)], .95, c, taper=(1.3, 1, .6, .25))
    for z, x in ((2.6, -2.35), (4.2, -2.1), (5.6, -1.0)):
        with at(x, 0, z, ry=-60):
            slab([(-.5, -.2), (.5, -.2), (0, .9)], .3, belly, bevel=.06)
    with at(.7, 0, 6.6):
        dragon_head(c, belly, asleep)


def flyer(c=DRAGON, belly='#f0d9a0'):
    """A dragon in flight along +x, about 16 long; the seat is at (0, 0, 2.2)."""
    tube([(-9.5, 0, 1.2), (-6.5, 0, -.2), (-3, 0, -.2), (1.5, 0, 0), (4.4, 0, 1.4), (6.0, 0, 3.6)], 2.0, c, taper=(.12, .4, .9, 1.15, .85, .65))
    tube([(-3.4, 0, -.7), (0, 0, -.75), (2.6, 0, -.1)], 1.75, belly, taper=(.6, 1, .8))
    with at(-9.7, 0, 1.3, ry=20):
        slab([(.6, 0), (-1.0, 1.2), (-.7, 0), (-1.0, -1.2)], .35, belly, bevel=.08)
    for k, x in enumerate((-5.6, -4.2, -2.8, 2.9)):
        with at(x, 0, (.6, 1.1, 1.6, 2.4)[k]):
            slab([(-.6, -.2), (.6, -.2), (-.1, 1.0)], .3, belly, bevel=.06)
    with at(6.2, 0, 4.0, 1.05):
        dragon_head(c, belly)
    for sy, up in ((-1, 0), (1, 2.2)):
        tip = [[(1.6, sy * 1.5, 1.0), (1.4, sy * 4.6, 4.4 + up), (-.6, sy * 7.6, 5.6 + up)], [(-.3, sy * 1.6, .9), (-1.0, sy * 4.6, 3.2 + up), (-3.0, sy * 7.2, 3.8 + up)],
               [(-2.2, sy * 1.4, .8), (-3.0, sy * 4.0, 2.0 + up), (-4.8, sy * 6.0, 2.5 + up)]]
        sheet(tip, tint(c, 1.28), .35), tube(tip[0], .42, c, taper=(1.1, .9, .4))
        for x in (-1.6, 1.8):
            tube([(x, sy * 1.2, -1.2), (x - .8, sy * 1.5, -2.2), (x - 1.7, sy * 1.5, -2.2)], .55, c, taper=(1.1, .9, .8))


def leaf(s=1.0, c=LEAF, curl=.35, face=False):
    """A leaf in the x-z plane, its stalk down; about 4 tall."""
    n = 12
    rows = []
    for i in range(n + 1):
        t = i / n
        w = 1.25 * math.sin(math.pi * t ** .8) ** .85 if 0 < t < 1 else .02
        rows.append([(k * w * s, (curl * math.sin(math.pi * t) * 1.2 - .5 * curl * abs(k) ** 2) * s, 4 * t * s) for k in (-1, -.5, 0, .5, 1)])
    sheet(rows, c, .16 * s)
    vein = [(0, (curl * math.sin(math.pi * t) * 1.2 - .12) * s, 4 * t * s) for t in (0, .25, .5, .75, .95)]
    tube(vein, .09 * s, tint(c, 1.4), taper=(1.2, 1, .9, .7, .4)), tube([(0, 0, 0), (.1 * s, 0, -.6 * s), (.35 * s, 0, -1.1 * s)], .1 * s, shade(c, .75))
    for t in (.3, .5, .7):
        w = .85 * math.sin(math.pi * t ** .8)
        for k in (-1, 1):
            y = curl * math.sin(math.pi * t) * 1.2
            tube([(0, (y - .12) * s, 4 * t * s), (k * w * s, (y - .5 * curl * .5 - .12) * s, (4 * t + .5) * s)], .055 * s, tint(c, 1.4), taper=(1, .4))
    if face:
        y = curl * 1.1 - .2
        for k in (-1, 1):
            ball(k * .42 * s, y * s, 2.15 * s, .13 * s, DARK, 'gloss', s=(1, .7, 1.25), seg=16), ball(k * .68 * s, y * s, 1.85 * s, .15 * s, '#e08a72', s=(1, .4, .7), seg=16)
        ball(0, (y - .02) * s, 1.75 * s, .17 * s, '#7a3a30', s=(1, .5, 1.15), seg=18)


def pouch(s=1.0, c='#a8703f'):
    with at(s=s):
        lathe([(0, 0), (.75, 0), (1.05, .5), (.85, 1.1), (.4, 1.45), (.62, 1.8), (.5, 1.8), (.3, 1.5)], c, sub=1), ring(0, 0, 1.42, .44, .08, GOLD)
        for x, z in ((-.2, 1.85), (.22, 1.9), (0, 2.05)):
            ball(x, -.05, z, .26, '#ffe07a', 'glow', seg=18)


def hedgehog(tool=None, hat=None):
    """Stands and looks along +x, about 2 tall."""
    ball(0, 0, .95, .85, '#d9b48a', s=(.9, .95, 1.1))
    for k in range(70):  # spines
        t, a = math.acos(1 - 2 * (k + .5) / 70), k * 2.39996
        v = (math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t))
        if v[0] < .32 and v[2] > -.72:
            p = (v[0] * .8 - .1, v[1] * .85, 1.05 + v[2] * .95)
            rod(p, (p[0] + v[0] * .42, p[1] + v[1] * .42, p[2] + v[2] * .42), .15, '#6b4a34', .02, seg=8)
    ball(.55, 0, 1.45, .52, '#e7c9a2', s=(1.05, .95, .95)), ball(1.05, 0, 1.4, .26, '#e7c9a2', s=(1.3, .9, .85)), ball(1.36, 0, 1.47, .12, DARK, 'gloss', seg=14)
    for sy in (-1, 1):
        ball(.92, sy * .27, 1.62, .08, DARK, 'gloss', seg=12), ball(.35, sy * .42, 1.85, .16, '#c99a72', seg=14), ball(.35, sy * .4, .12, .24, '#c99a72', s=(1.5, .9, .6), seg=16)
    ball(.75, -.62, 1.0, .18, '#e7c9a2', seg=14), ball(.75, .62, 1.0, .18, '#e7c9a2', seg=14)
    if hat:
        lathe([(0, .5), (.35, .42), (.55, .1), (.72, .06), (.55, 0)], hat, sub=1, pos=(.4, 0, 1.85))
    if tool:
        with at(.8, -.72, 1.1):
            tool()


def zzz(x, y, z, c='#ffffff'):
    for k, s in enumerate((.42, .56, .72)):
        with at(x + k * .75, y, z + k * .62, s, ry=-12):
            for a, b in (((-.5, 0, 1), (.5, 0, 1)), ((.5, 0, 1), (-.5, 0, 0)), ((-.5, 0, 0), (.5, 0, 0))):
                rod(a, b, .13, c, kind='glow').visible_shadow = False


def lantern(x, y, z, s=1.0, c='#97306f'):
    with at(x, y, z, s):
        lathe([(0, 0), (.3, 0), (.5, .35), (.5, .7), (.3, 1.05), (0, 1.05)], LIT, 'glow', sub=1), lathe([(0, 1.0), (.36, 1.0), (.12, 1.3), (0, 1.3)], c), lathe([(0, -.1), (.3, -.1), (.3, .05), (0, .05)], c)


def flat_star(x, y, z, r, c='#ffe07a', kind='glow', turn=0):
    with at(x, y, z, ry=turn):
        star(0, 0, 0, r, c, r * .35, kind, rz=0)


def motes(places, c='#ffe07a'):
    for x, y, z, r in places:
        ball(x, y, z, r, c, 'glow', seg=12)


# ---- cards ----

def c_1():  # Урожай світлоягід
    dusk()
    for x, y, s in ((-4.4, 2.2, 1.5), (4.8, 2.6, 1.6)):
        with at(x, y, 0, s):
            bush(0, 0, 1.3, '#4f8a6a')
            for k in range(9):
                ball(-.75 + .3 * (k % 6), -.62 - .12 * (k % 2), .3 + .28 * (k * 2 % 3), .13, '#ffd34f', 'glow', seg=14)
    with at(-1.3, -.8, 0, 1.75):
        basket()
        for k in range(11):
            ball(.52 * math.cos(k * 1.3) * (1 if k < 7 else .4), .4 * math.sin(k * 1.3), .92 + (.25 if k > 6 else 0), .2, ('#ffd34f', '#ff9ad0', '#8fe6d8')[k % 3], 'glow', seg=18)
    person(2.2, -.2, '#97306f', 1, '#5a3520', 'long', 1.75, -12, ('up', 'hip'), hat='straw')
    coins(4.0, -1.5, 4, .42)


def c_2():  # Листок і дарунок
    day()
    with at(-.7, 0, .75, ry=8):
        leaf(1.05, LEAF, face=True)
    with at(1.9, -.9, 0, 1.35):
        pouch()
    for x, y, z, s, t, c in ((-4.3, 1.5, 2.3, .5, 60, '#c98a34'), (4.3, 1.8, 3.3, .45, -50, '#b0432c'), (3.4, 3, 1.2, .35, 100, LEAF), (-3.2, 3, 4.2, .35, -70, '#d2a63c')):
        with at(x, y, z, ry=t):
            leaf(s, c)
    for k in range(2):
        tube([(-4.6 + i * .55, 1.0, .9 + k * .6 + .22 * math.sin(i * 1.2)) for i in range(6)], .07, '#ffffff', taper=(.2, .8, 1, 1, .8, .2))


def scale(s=1.0, c='#35b58c'):
    with at(s=s):
        slab([(0, 0), (1.05, .75), (1.35, 1.8), (1.0, 2.7), (0, 3.05), (-1.0, 2.7), (-1.35, 1.8), (-1.05, .75)], .35, c, 'gloss', bevel=.16)
        for k, top, low in ((0, 2.75, .3), (-.5, 2.5, .75), (.5, 2.5, .75), (-.95, 2.2, 1.25), (.95, 2.2, 1.25)):
            tube([(k * .9, -.03, top), (k, -.06, (top + low) / 2), (k * .8, -.03, low)], .06, tint(c, 1.4), 'gloss', taper=(.4, 1, .4))


def c_3():  # Скинута луска
    day()
    box(0, .1, 0, 3.6, 1.8, .9, '#a8703f', .15), box(0, .1, .85, 3.9, 2.1, .22, '#97306f', .08)
    with at(0, 0, 1.05, 1.02, rx=-8):
        scale()
    person(-3.2, 0, '#2b669c', 3, '#241a16', 'curly', 1.6, 25, ('down', 'up'))
    with at(3.6, .6, 0, .3, rz=FACE - 20):
        pup()
    for x, z, r in ((-1.7, 3.7, .22), (1.75, 3.2, .28), (1.3, 4.35, .18)):
        flat_star(x, -.6, z, r, '#fff6cf')


def c_4():  # Дракон чхнув
    day()
    with at(-2.7, .3, 0, .43, rz=-8):
        pup()
    for k, (x, z, r, c) in enumerate(((-.55, 2.95, .24, '#ffd34f'), (-.1, 3.0, .36, '#ffb03a'), (.5, 3.1, .5, '#ff8a3a'), (1.05, 3.4, .36, '#ffb03a'), (1.0, 2.8, .3, '#ffd34f'))):
        ball(x, -.1, z, r, c, 'glow', s=(1.25, .8, 1), seg=22)
    person(3.3, 0, '#c8553d', 2, '#94501f', 'bun', 1.6, -20, ('up', 'down'))
    with at(2.0, -.35, 3.2, ry=-6):  # what is left of the umbrella
        rod((0, 0, -.9), (0, 0, 1.3), .07, WOOD)
        for a in range(0, 360, 45):
            tube([(0, 0, 1.3), (.8 * math.cos(math.radians(a)), .8 * math.sin(math.radians(a)), 1.1), (1.4 * math.cos(math.radians(a)), 1.4 * math.sin(math.radians(a)), .55)], .05, DARK)
        sheet([[(r * math.cos(math.radians(a)), r * math.sin(math.radians(a)), 1.34 - .4 * r * r) for r in (0, .6, 1.15 + .12 * (a // 15 % 2))] for a in range(75, 285, 15)], '#4a4148', .06)
    smoke(2.2, 0, 4.7, .28, '#8d8791')


def c_5():  # Равлик заснув
    day()
    slab([(-9, -2.4), (9, -2.4), (9, 1.9), (-9, 1.9)], .06, '#dcc9a4', face='xy')
    with at(-1.2, .2, .05, .235):
        snail('#2b669c', asleep=True)
    zzz(1.8, -.3, 1.6)
    person(4.3, .4, '#8a6200', 4, '#4a2c1a', 'short', 1.45, -25, ('hip', 'hip'), hat='cap')


def c_6():  # Дах розцвів
    day()
    with at(-.6, 1.0, 0, 1.35):
        house('#efe6f2', '#5f9a5a', w=3.6, chim=False)
    rnd = random.Random(8)
    for k in range(26):
        x, t = rnd.uniform(-2.9, 1.7), rnd.random()
        y, z = 1.0 - 1.9 * (1 - t), 2.75 + 1.6 * t
        if k % 2:
            ball(x, y - .1, z, .3, ('#4f8a5a', '#78a85c')[k % 4 // 2], seg=18)
        else:
            tube([(x, y, z), (x + .05, y - .1, z + .5)], .05, '#4f8a5a')
            for a in range(5):
                ball(x + .05 + .15 * math.cos(a * 1.257), y - .16, z + .55 + .15 * math.sin(a * 1.257), .1, ('#ff9ad0', '#fffaf0', '#ffc24a', '#c39af0')[k // 2 % 4], seg=12)
            ball(x + .05, y - .24, z + .55, .08, GOLD, seg=10)
    tube([(-3.3, -.4, 0), (-3.1, -.6, 1.2), (-2.6, -.9, 2.2), (-2.7, -.6, 3.0)], .13, '#4f8a5a', taper=(1.2, 1, .9, .5))
    with at(2.0, -1.2, 0, ry=-8):
        ladder(3.6)
    person(4.0, -.7, '#c8703f', 3, '#241a16', 'short', 1.5, -25, ('up', 'down'), hat='straw')
    with at(2.6, -1.4, 3.2, .9, ry=-35):  # shears
        for sx in (-1, 1):
            slab([(0, 0), (sx * .28, .5), (sx * .12, 1.3)], .07, '#b7bec4', 'metal'), ring(sx * .2, 0, -.35, .2, .06, '#b0432c', rot=(90, 0, 0))


def big_moon(x, y, z, r):
    for ob in (ball(x, y, z, r, '#ffeec2', 'glow', s=(1, .3, 1)), ball(x - r * .3, y - r * .28, z + r * .25, r * .16, '#e2c078', 'glow', s=(1, .3, 1)),
               ball(x + r * .32, y - r * .27, z - r * .2, r * .22, '#e2c078', 'glow', s=(1, .3, 1))):
        ob.visible_shadow = False


def c_7():  # Торги під місяцем
    night(), big_moon(3.4, 9.5, 4.1, 1.05)
    lathe([(0, 0), (1.9, 0), (1.55, .4), (1.45, 1.5), (0, 1.5)], '#8a5f3c', pos=(0, .4, 0)), lathe([(0, 1.5), (1.42, 1.5)], '#d9b27c', pos=(0, .4, .01))
    for r in (.45, .8, 1.12):
        ring(0, .4, 1.52, r, .035, '#a8703f')
    with at(0, .1, 2.55, 1.35, ry=24):
        gavel()
    for x, y, c in ((-4.4, 1.6, '#b0432c'), (4.5, 1.9, '#6b46a8')):
        shroom(x, y, 1.25, c, 1.7)
    lantern(-2.4, .9, 2.3, .8), lantern(2.4, .9, 2.3, .8)
    for x in (-2.4, 2.4):
        rod((x, 1.2, 0), (x, 1.2, 3.6), .08, WOOD), rod((x, 1.2, 3.55), (x, .9, 3.55), .06, WOOD)
    crowd([(-3.6, -1.5), (-2.2, -1.9), (2.2, -1.9), (3.6, -1.5)], 3, [('up', 'down'), ('down', 'up')], .95, rz=180)


def c_8():  # Їжаки з інструментами
    day()
    tools = (hammer, None, lambda: rod((0, 0, -.6), (0, 0, 1.2), .07, WOOD))
    for x, y, t, h, turn in ((-2.9, .2, 0, '#f0b429', 25), (0, -.5, 2, '#c8553d', 0), (2.9, .2, 0, '#2b669c', -25)):
        with at(x, y, 0, 1.45, rz=FACE + turn):
            hedgehog(tools[t], h)
    with at(-1.05, -1.66, 3.2, 1.0):  # the middle one's paint brush
        box(0, 0, 0, .5, .2, .3, GOLD, .05), box(0, 0, .28, .46, .16, .5, '#6b46a8', .08)
    with at(-4.6, -1.6, 0, .9):
        planks(4, 2.2)
    with at(0, 4.5, 0, .3, rz=YARD):
        cottage(0, 0, 0, 12, 10, 8, '#2b669c', 6)


def c_9():  # Попутний дракон
    sky(DAY)
    for x, y, z, s in ((-5.2, 7, .2, 1.8), (4.8, 6, -.4, 2.0), (0, 8, -.9, 2.2), (-4.6, 9, 5.2, 1.0), (5.2, 9, 5.4, 1.0), (1.6, -1.5, -.75, 1.2), (-3.6, -1.2, -.9, 1.1)):
        cloud(x, y, z, s)
    with at(-.2, 0, 1.35, .36, rz=-14, ry=-6):
        flyer()
    with at(-.35, 0, 1.85, .86, ry=-6):
        person(0, 0, '#97306f', 2, '#94501f', 'long', 1.05, 30, ('up', 'fwd'))


def c_10():  # Чай із кометою
    dusk('#b9a4c8')
    box(0, .2, 0, 9.0, 3.6, .9, '#a8703f', .2), box(0, .2, .86, 9.3, 3.9, .16, '#f4ecf6', .06)
    with at(-1.5, .2, 1.0, 1.28):  # the teapot
        lathe([(0, 0), (.7, 0), (1.15, .55), (1.1, 1.2), (.6, 1.6), (0, 1.6)], '#97306f', 'gloss', sub=1)
        lathe([(0, 2.05), (.16, 1.95), (.1, 1.8), (.55, 1.62), (.6, 1.5), (0, 1.5)], '#b95b95', 'gloss', sub=1)
        tube([(1.0, 0, .6), (1.6, 0, .85), (1.75, 0, 1.45), (2.05, 0, 1.6)], .2, '#97306f', 'gloss', taper=(1.4, 1, .8, .7))
        tube([(-1.0, 0, 1.2), (-1.75, 0, 1.3), (-1.75, 0, .55), (-1.0, 0, .45)], .14, '#97306f', 'gloss')
        flat_star(0, -1.16, .85, .42, GOLD, 'metal')
    for x, y, c in ((2.3, -.5, '#2b669c'), (3.9, .7, '#1f7358')):
        with at(x, y, 1.02, .85):
            lathe([(0, 0), (.95, .1), (1.0, .18)], CREAM, 'gloss', solid=.08), lathe([(.0, .1), (.4, .12), (.7, .75), (.62, .75), (.3, .2)], c, 'gloss', sub=1), lathe([(0, .62), (.6, .62)], '#a8602f', 'gloss')
            ring(.78, 0, .48, .2, .06, c, 'gloss', rot=(90, 0, 0))
            tube([(0, 0, 1.0), (.15, 0, 1.4), (-.1, 0, 1.8), (.1, 0, 2.2)], .09, '#ffffff', taper=(.4, 1, .9, .2))
    flat_star(-4.0, 8, 3.9, .42)
    for k in range(5):  # a comet over the hills
        ball(3.6 + k * .55, 8.5, 3.5 + k * .2, .42 - .07 * k, '#fff0c0' if k else '#ffe07a', 'glow', seg=18)
    with at(-4.1, -.8, 1.0, .8, rz=12):
        envelope(2.0, 1.35, '#97306f')


def c_11():  # Ліхтар у вікні
    night('#4f6f70')
    building(lambda: mushroom(0, 0, 7.2, 8.0, '#b0432c', 1.15), .2, 1.4, .37, 0)
    slab([(-1.3, -4), (.5, -4), (.1, -.4), (-.5, -.4)], .06, '#cdb98c', face='xy')
    for x in (-3.3, 3.0):
        rod((x, -.6, 0), (x, -.6, 2.0), .08, WOOD), lantern(x, -.6, 1.95, .75, '#2b669c')
    big_moon(-4.6, 10, 4.3, .9), bush(4.6, 1.4, 1.2, '#4f8a6a'), bush(-4.8, 1.6, 1.3, '#4f8a6a')
    motes(((-2.2, -1, 2.9, .07), (2.0, -1.2, 1.2, .08), (4.0, -.5, 2.9, .07), (-4.3, -1, 1.1, .08)))


def c_12():  # Колискова
    night()
    for x, sx in ((-3.5, 1), (3.5, -1)):  # the trees that sing
        building(lambda: oak(0, 0, 2.6, 8.5, '#3f7f78', 1.0), x, .9, .37)
        for k in (-1, 1):
            tube([(x + k * .42 - .2, -.12, 1.95), (x + k * .42, -.18, 1.83), (x + k * .42 + .2, -.12, 1.95)], .05, DARK)
        ball(x, -.12, 1.4, .17, '#4a2a22', s=(1, .5, 1.2), seg=18)
    n = 10
    sheet([[(-2.4 + 4.8 * i / n, -.35 + j, 2.0 - 1.15 * math.sin(math.pi * i / n) + .18 * abs(j) * 2) for j in (-.5, 0, .5)] for i in range(n + 1)], '#97306f', .1)
    ball(-1.1, -.4, 1.55, .5, SKIN[2]), ball(-1.35, -.35, 1.7, .5, '#94501f', s=(.9, 1, 1)), ball(.5, -.35, 1.25, 1.0, '#ffd98a', s=(1.5, .62, .5))
    for k in (-1, 1):
        tube([(-1.12 + k * .2 - .08, -.88, 1.6), (-1.12 + k * .2, -.91, 1.54), (-1.12 + k * .2 + .08, -.88, 1.6)], .03, DARK)
    zzz(-.3, -.6, 2.5, '#fff3c4'), big_moon(.2, 10, 4.2, .95)


def c_13():  # Стрибучий гриб
    day()
    with at(.0, .4, 0):
        lathe([(0, 0), (.95, 0), (.8, .5), (.85, .95), (0, .95)], CREAM, sub=1), cap(0, 0, .95, 2.3, 1.0, '#b0432c')
    person(.1, .2, '#2b669c', 5, '#241a16', 'curly', .95, 12, ('up', 'up'), z=2.35)
    for x in (-1.5, 1.6):
        for k in range(2):
            rod((x * (1 + .32 * k), 0, 2.3 + .2 * k), (x * (1.05 + .32 * k), 0, 3.3 - .1 * k), .07, '#ffffff')
    shroom(-4.2, 1.6, 1.15, '#6b46a8'), shroom(4.2, 1.2, 1.3, '#1f7358'), shroom(3.0, 2.8, .8, '#8a6200')


def bell(s=1.0, c='#c9d3dc', bow='#6b46a8'):
    with at(s=s):
        lathe([(1.5, 0), (1.62, .12), (1.3, .5), (1.08, 1.5), (.82, 2.15), (.35, 2.5), (0, 2.55)], c, 'metal', solid=.12, sub=1)
        ring(0, 0, .42, 1.36, .07, tint(c, 1.4), 'metal'), ring(0, 0, 1.6, 1.08, .05, tint(c, 1.4), 'metal'), ball(0, 0, -.12, .36, shade(c, .72), 'metal')
        ring(0, 0, 2.8, .3, .09, c, 'metal', rot=(90, 0, 0))
        for sx in (-1, 1):
            tube([(0, -.3, 2.62), (sx * .75, -.4, 3.1), (sx * 1.05, -.38, 2.65), (0, -.32, 2.58)], .14, bow), tube([(0, -.35, 2.6), (sx * .4, -.62, 2.2), (sx * .62, -.95, 1.75)], .12, bow, taper=(1, 1, .7))
        ball(0, -.4, 2.62, .22, bow)


def c_14():  # Срібний дзвоник
    dusk()
    with at(0, 0, .9, 1.12, ry=13):
        bell()
    for sx in (-1, 1):
        for k in range(3):
            r = 2.5 + .6 * k
            tube([(sx * r * math.cos(math.radians(a)), -.2, 2.4 + r * .8 * math.sin(math.radians(a))) for a in (-26, -9, 9, 26)], .08, '#fff6cf', 'glow', taper=(.3, 1, 1, .3))
    shroom(-4.7, 2.6, 1.3, '#97306f'), shroom(4.8, 2.4, 1.2, '#b0432c')


def c_g1():  # Сезон мандрів
    day()
    slab([(-9, -2.6), (9, -2.6), (9, 1.4), (-9, 1.4)], .06, '#dcc9a4', face='xy')
    with at(-2.4, .5, .05, .235):
        snail('#97306f')
    with at(3.0, 3.4, 2.75, .2, rz=172):
        balloon_ship(0, 0, 0, '#2b669c')
    for x, y, c, sk, h, hat in ((1.6, -.9, '#1f7358', 1, '#33241b', 'straw'), (3.0, -.4, '#b0432c', 4, '#4a2c1a', None), (4.4, -.9, '#6b46a8', 5, '#241a16', 'cap')):
        person(x, y, c, sk, h, 'short', 1.3, 15, ('down', 'up'), hat=hat), ball(x - .1, y + .55, 1.15, .5, '#8a6200', s=(.95, .7, 1.1), seg=20)


def c_g2():  # Чарівний дощ
    light(sky='#d9e6ee', sky_power=.8, sun=2.0)
    sky('#a9c6d2'), ground(GRASS), mound(-6, 9, 7, 2.2, '#9cba84'), mound(6, 10, 8, 2.8, '#b5cc98')
    cloud(-3.2, 2.5, 5.0, 1.7, '#dfe8f0'), cloud(.6, 2.8, 5.2, 1.8, '#eef3f7'), cloud(4.0, 2.5, 5.0, 1.6, '#dfe8f0')
    for x, s, c in ((-3.6, .5, '#97306f'), (-.7, .8, '#b0432c'), (3.1, 1.2, '#2b669c')):  # a house grows out of a seed
        lathe([(0, .45), (.6, .38), (1.25, .1), (1.4, 0)], '#7a5236', sub=1, pos=(x, 0, 0), s=(s * 1.25, s, s))
        building(lambda c=c: cottage(0, 0, 0, 7, 6, 5, c, 4), x, .1, .235 * s, 20, .2 * s)
        for sx in (-1, 1):
            with at(x + sx * 1.25 * s, -.5, .1, s * .28, ry=sx * 40):
                leaf()
    rain(-6, 6, .4, 4.6, 40, -1.4, '#7fd0e6')


def c_g3():  # Латка на небі
    night()
    with at(1.1, 6.0, 3.05, .92):  # the patch on the sky
        slab([(-1.9, -1.5), (1.7, -1.7), (1.95, 1.5), (-1.7, 1.6)], .2, '#d2a63c', bevel=.08)
        for x, z, c in ((-.95, .72, '#b0432c'), (.95, -.8, '#97306f'), (.95, .72, '#1f7358')):
            box(x, -.08, z - .62, 1.5, .1, 1.35, c, .04)
        for k in range(6):
            for x0, z0, x1, z1 in ((-1.75 + k * .68, 1.35, -1.7 + k * .68, 1.95), (-1.8 + k * .68, -1.85, -1.75 + k * .68, -1.3), (-2.15, -1.2 + k * .5, -1.55, -1.2 + k * .5), (1.55, -1.3 + k * .52, 2.2, -1.25 + k * .52)):
                rod((x0, -.25, z0), (x1, -.25, z1), .06, '#fff3c4', kind='glow')
    with at(-1.9, 1.0, 0, ry=8):
        ladder(3.0, 1.0)
    person(-1.45, .5, '#c8703f', 3, '#241a16', 'short', .95, -35, ('up', 'fwd'), z=1.75)
    tube([(-1.1, -.2, 2.7), (.2, .6, 2.2), (1.6, 1.4, 2.0), (3.0, .8, 2.3), (3.6, .2, 1.7)], .04, '#fff3c4', 'glow')
    rod((3.6, 0, .0), (3.6, 0, 1.5), .75, '#fff3c4'), rod((3.6, 0, 1.45), (3.6, 0, 1.75), .95, WOOD), rod((3.6, 0, -.1), (3.6, 0, .18), .95, WOOD)
    person(-3.9, -.2, '#2b669c', 1, '#6b4a2b', 'bun', 1.45, 20, ('down', 'fwd')), coins(-2.6, -1.3, 4, .4)


def c_g4():  # Ніч ліхтарів
    night()
    garland(4.9, 1.4, ('#97306f', GOLD, '#1f7358'), sag=.6)
    for x, y, z, s, c in ((-4.3, .8, 3.1, 1.3, '#97306f'), (-2.2, 1.8, 3.9, 1.1, '#1f7358'), (0, 1.0, 3.2, 1.55, '#b0432c'), (2.3, 1.8, 3.9, 1.1, '#2b669c'), (4.4, .8, 3.1, 1.3, '#6b46a8'), (-3.4, 5, 5.6, .8, '#b0432c'), (3.4, 5, 5.7, .8, '#97306f'), (1.0, 6, 6.2, .7, '#8a6200')):
        lantern(x, y, z, s, c)
    crowd([(-4.2, -.6), (-2.6, -1.0), (-.9, -.6), (.9, -1.0), (2.6, -.6), (4.2, -1.0)], 7, [('up', 'down'), ('up', 'up'), ('down', 'up')], 1.05)


def c_g5():  # Великий сон
    night('#56737a'), big_moon(-4.4, 10, 4.3, .9)
    with at(.1, .5, 0, .62, rz=YARD):
        dragon(DRAGON)
    with at(-.15, -1.15, 2.05, .8, ry=-28):  # a nightcap
        tube([(0, 0, 0), (.2, .1, .8), (.9, .2, 1.2), (1.6, 0, .8)], .62, '#6b46a8', taper=(1.1, .8, .5, .2)), ring(0, 0, 0, .66, .17, CREAM), ball(1.7, 0, .7, .27, CREAM)
    zzz(1.7, -1.4, 3.2, '#fff3c4')
    building(lambda: cottage(0, 0, 0, 7, 6, 5, '#2b669c', 4), -4.6, 2.6, .26, 20), building(lambda: mushroom(0, 0, 5, 6, '#b0432c'), 4.8, 2.8, .27)


def c_g6():  # День зорепаду
    night()
    for x, y, z, r in ((-4.3, 2, 3.7, .5), (-1.5, 3, 4.2, .45), (1.3, 2, 3.8, .55), (4.0, 3, 4.1, .45), (0, .3, 2.9, .32), (-2.7, .5, 2.8, .3), (2.8, .4, 2.8, .3)):
        flat_star(x, y, z, r, '#ffe07a', 'glow', 18 * x)
        for k in range(1, 5):
            ball(x + .34 * k * (1 + r), y + .1, z + .3 * k * (1 + r), r * (.42 - .08 * k), '#fff3c4', 'glow', seg=12)
    crowd([(-3.6, -.6), (-1.8, -1.0), (0, -.6), (1.8, -1.0), (3.6, -.6)], 2, [('up', 'up')], .98)
    coins(-4.9, -1.4, 3, .4), coins(4.9, -1.4, 3, .4)


CARDS = {n[2:]: f for n, f in list(globals().items()) if n.startswith('c_')}


# ---- portraits: a head of radius 1 at the origin, looking along -y ----

def p_builder(skin):  # Ґрета, кам'яна велетка: мох замість волосся, квітки, камінець і молоток
    rnd = random.Random(3)
    for k in range(46):  # moss
        t, a = math.acos(1 - .82 * (k + .5) / 46), k * 2.4
        x, y, z = math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t)
        if y > -.52 or z > .72:
            ball(1.02 * x, 1.0 * y, 1.06 * z, rnd.uniform(.22, .33), ('#7f9f52', '#94b464', '#6b8c48')[k % 3], seg=16)
    for x, y, z, c in ((-.55, -.62, .92, '#ff9ad0'), (-.2, -.72, 1.05, '#fffaf0'), (.62, -.5, .92, '#ffc24a')):
        for i in range(5):
            ball(x + .13 * math.cos(i * 1.257), y - .1, z + .13 * math.sin(i * 1.257), .09, c, seg=12)
        ball(x, y - .17, z, .07, GOLD, seg=10)
    for x, z, r in ((.62, -.62, .1), (-.72, -.5, .08), (.78, .3, .07)):  # flecks in the stone
        ball(x, -.68, z, r, shade(skin, .82), s=(1, .4, 1), seg=14)
    torso(shade(skin, .92), skin, left=False)
    lathe([(1.2, -1.62), (1.42, -1.82), (1.56, -2.2), (1.6, -7)], '#8a5a34', a0=226, a1=314, solid=.1, s=FLAT, sub=1)
    for sx in (-1, 1):
        tube([(sx * .66, -.74, -1.8), (sx * .74, -.62, -1.38), (sx * .74, -.1, -1.2)], .1, '#8a5a34'), ball(sx * .67, -.86, -1.8, .1, GOLD, 'metal')
    arm(shade(skin, .92), skin, (1.08, -1.15, -1.75), r=.42)
    with at(1.02, -1.3, -1.5, 1.0, ry=16, rz=-10):  # a mallet
        rod((0, 0, -.5), (0, 0, .7), .1, WOOD), rod((-.55, 0, .85), (.55, 0, .85), .34, '#6f7680')
    tube([(-1.2, .05, -1.65), (-1.65, -.5, -2.4), (-1.15, -1.25, -2.2)], .42, shade(skin, .92)), ball(-1.0, -1.4, -2.15, .36, skin)
    clay.stone(-.98, -1.45, -1.72, .3, '#8fb6c4', seed=2, kind='clay')


def p_negotiator(skin):  # Фенн, лісовик: зелена шкіра, волосся з листя, жолудева шапка, плющ
    for k in range(15):
        a = math.radians(-20 + k * 15.7)
        with at(.98 * math.cos(a), .12 + .55 * max(0, math.sin(a)), .1 + .35 * math.sin(a), .26, ry=180 * math.cos(a) if math.sin(a) >= -.1 else 90 * math.cos(a) + 180):
            leaf(1.0, ('#c98a34', '#b0632c', '#d2a63c')[k % 3], .5)
    lathe([(0, 1.5), (.55, 1.4), (1.0, 1.02), (1.2, .5), (1.12, .38), (.9, .42)], '#8a5f3c', sub=1)
    for j, (r, z) in enumerate(((1.17, .62), (1.05, .92), (.8, 1.2), (.45, 1.42))):  # its scales
        for i in range(int(18 - j * 4)):
            a = 2 * math.pi * (i + .5 * (j % 2)) / int(18 - j * 4)
            ball(r * math.cos(a), r * math.sin(a), z, .17, '#a4774a', s=(1, 1, .8), seg=12)
    tube([(0, 0, 1.45), (.05, 0, 1.75), (.2, 0, 1.95)], .1, '#6b4a2b')
    torso('#e3cfa0', skin), vest('#4f7f4a', 26)
    for k in range(8):  # an ivy band across the chest
        x, y, z = on_torso(-46 + k * 11, -1.62 - k * .13, .1)
        ball(x, y, z, .15, ('#7fae5a', '#5f8f48')[k % 2], s=(1.3, .5, .9), rot=(0, 30 * (-1) ** k, 0), seg=14)
    arm('#e3cfa0', skin, (1.1, -1.2, -1.8), r=.31)
    with at(1.05, -1.4, -1.5, .46):  # an acorn to seal a deal
        lathe([(0, -1.0), (.5, -.75), (.75, 0), (.7, .3), (0, .3)], '#c98a34', 'gloss', sub=1), lathe([(0, .85), (.5, .75), (.86, .3), (.8, .15), (0, .15)], '#7a5236', sub=1), rod((0, 0, .8), (.05, 0, 1.15), .09, '#6b4a2b')


def p_auctioneer(skin):  # Орфа, віщунка: зоряний каптур, сиве пасмо, місячна підвіска, куля і молоточок
    clay.hair_cap('#3a2b52', 50, 96, 126)
    tube([(-.35, -.86, .72), (-.75, -.72, .3), (-.9, -.5, -.3), (-.95, -.42, -.9)], .15, '#d9d3e6', taper=(.6, 1, 1, .6))
    clay.hair_cap('#4b3a8a', 34, 100, 150, r=1.24, thick=.14)
    for a, t, r in ((-60, 20, .13), (-25, 32, .1), (15, 26, .14), (48, 34, .1), (-80, 36, .1)):
        with at(1.36 * math.sin(math.radians(a)) * math.cos(math.radians(t)), -1.0 * math.cos(math.radians(a)) * math.cos(math.radians(t + 22)), 1.38 * math.sin(math.radians(t + 28)), rx=-30, rz=a):
            star(0, 0, 0, r, GOLD, .06, rz=0)
    lathe([(1.0, -.72), (1.3, -1.05), (1.52, -1.6), (1.62, -2.4), (1.68, -7)], '#4b3a8a', s=FLAT, sub=1), rod((0, .02, -.6), (0, .02, -1.1), .36, skin)
    ring(0, -.1, -.98, .78, .17, '#5d4aa3', s=(1.2, .9, 1))
    with at(0, -1.16, -1.75, .34):
        crescent(1.0, .3)
    for a in (-30, 24, 52):
        x, y, z = on_torso(a, -2.35, .36)
        with at(x, y, z, rz=a):
            star(0, 0, 0, .15, GOLD, .06, rz=0)
    arm('#4b3a8a', skin, (1.12, -1.15, -1.62), r=.36)
    with at(1.07, -1.3, -1.35, ry=16, rz=-14):
        small_gavel(.95)
    tube([(-1.2, .05, -1.65), (-1.6, -.5, -2.5), (-1.08, -1.25, -2.4)], .36, '#4b3a8a'), ball(-.98, -1.4, -2.32, .3, skin)
    ball(-.95, -1.5, -1.78, .48, '#bfe6ee', 'gloss'), ball(-.95, -1.5, -1.78, .3, '#e8fbff', 'glow')


def p_logist(skin):  # Бруно, погонич равликів: шкіряний шолом з окулярами, руда борода, равлик на плечі
    clay.hair_cap('#a8562a', 62, 92, 112, r=1.02)
    lathe([(0, 1.24), (.6, 1.12), (1.08, .62), (1.16, .3), (1.1, .28)], '#7a4a2a', sub=1), ring(0, 0, .42, 1.12, .1, '#5c3620')
    for sx in (-1, 1):
        with at(sx * .42, -1.02, .74, rx=-24, rz=sx * 16):
            rod((0, 0, 0), (0, -.16, 0), .33, GOLD, kind='metal'), rod((0, -.14, 0), (0, -.2, 0), .25, '#8fd0dc', kind='gloss')
        ball(sx * 1.05, 0, -.1, .3, '#7a4a2a', s=(.55, 1, 1.4))
    for k in range(26):  # beard
        a, t = math.radians(200 + (k % 9) * 17.5), k // 9
        ball(.86 * math.cos(a) * (1 - .12 * t), -.08 + .86 * math.sin(a) * (1 - .04 * t), -.5 - .24 * t - .1 * abs(math.sin(a)), .24, ('#b8602c', '#a8562a')[k % 2], seg=16)
    tube([(-.42, -.98, -.28), (-.15, -1.08, -.24), (0, -1.09, -.28), (.15, -1.08, -.24), (.42, -.98, -.28)], .12, '#b8602c', taper=(.4, 1, .9, 1, .4))
    torso('#8a6200', skin, left=False), vest('#5c6b4a', 24)
    ring(0, -.08, -1.12, .62, .2, '#c8553d', s=(1.15, .85, 1))
    tube([(-1.16, .05, -1.62), (-1.62, -.12, -2.5), (-1.6, -.35, -3.6)], .36, '#8a6200')
    with at(-1.16, -.2, -1.35, .105, rz=-115):
        snail('#2b669c', coach=False)
    arm('#8a6200', skin, (1.12, -1.2, -1.85))
    with at(1.05, -1.4, -1.6, .4):  # a parcel on his palm
        box(0, 0, 0, 1.7, 1.3, 1.2, '#d2a56a', .1), box(0, 0, -.02, .28, 1.36, 1.26, '#97306f', .03), box(0, 0, .45, 1.76, 1.36, .24, '#97306f', .03)


def p_financier(skin):  # Іскра, драконка-рахівниця: окуляри, монети
    c, belly = '#c8603f', '#f4dba6'
    ball(0, 0, .05, 1.06, c, s=(1.05, .95, 1)), ball(0, -.72, -.32, .66, tint(c, 1.12), s=(1.15, 1, .78))
    for sx in (-1, 1):
        ball(sx * .22, -1.34, -.12, .08, shade(c, .45), seg=12)
        ball(sx * .42, -.82, .32, .28, WHITE, seg=24), ball(sx * .43, -1.04, .33, .16, '#2b211d', 'gloss', s=(1, .7, 1.2), seg=20), ball(sx * .43 - .05, -1.15, .4, .045, '#ffffff', 'glow', seg=10)
        tube([(sx * .5, .1, .85), (sx * .72, .2, 1.25), (sx * .68, .15, 1.62)], .2, belly, taper=(1.2, .8, .2))
        with at(sx * 1.0, .1, .1, .5, ry=sx * 62):
            leaf(.55, tint(c, 1.25), .3)
        ring(sx * .43, -1.12, .33, .36, .045, GOLD, 'metal', rot=(90, 0, sx * 8)), tube([(sx * .78, -1.02, .35), (sx * 1.0, -.5, .38), (sx * 1.02, -.1, .36)], .04, GOLD, 'metal')
        ball(sx * .72, -.86, -.12, .15, '#e8927a', s=(1, .4, .7), seg=16)
    tube([(-.09, -1.18, .36), (0, -1.22, .4), (.09, -1.18, .36)], .04, GOLD, 'metal')
    tube([(-.42, -1.18, -.42), (-.2, -1.36, -.52), (0, -1.4, -.5), (.2, -1.36, -.52), (.42, -1.18, -.42)], .04, '#7a2f22')
    for z, y in ((1.1, -.1), (.95, .4)):
        with at(0, y, z):
            slab([(-.2, -.1), (.2, -.1), (0, .42)], .16, belly, bevel=.04)
    rod((0, .02, -.6), (0, .02, -1.25), .5, c), torso(c, c, left=False), lathe([(.4, -.95), (.9, -1.3), (1.2, -1.9), (1.3, -3.4)], belly, a0=240, a1=300, solid=.1, s=(1.12, .8, 1), sub=1)
    vest('#1f7358', 34)
    for sx in (-1, 1):  # wings behind
        with at(sx * 1.0, .6, -1.5):
            sheet([[(0, 0, 0), (sx * .9, .1, .9), (sx * 1.7, .2, 1.5)], [(0, 0, -.6), (sx * 1.0, .1, .1), (sx * 2.0, .2, .5)], [(0, 0, -1.2), (sx * .8, .1, -.7), (sx * 1.7, .2, -.5)]], tint(c, 1.25), .14)
    arm(c, c, (1.05, -1.2, -1.9), r=.33)
    with at(1.0, -1.45, -1.66):
        for k in range(5):
            rod((.03 * (-1) ** k, 0, k * .13), (.03 * (-1) ** k, 0, k * .13 + .11), .34, GOLD, kind='metal')
    tube([(-1.2, .05, -1.65), (-1.6, -.5, -2.5), (-1.05, -1.25, -2.35)], .33, c), ball(-.95, -1.38, -2.25, .3, c)
    with at(-.92, -1.5, -2.0, .8, ry=-10):  # a small abacus
        box(0, 0, 0, 1.0, .12, .95, WOOD, .04), box(0, -.04, .1, .8, .1, .75, '#f4ecd8', .02)
        for k in range(3):
            for i in range(4):
                ball(-.27 + i * .17 + (.06 if i > k else 0), -.13, .25 + k * .22, .08, ('#97306f', '#2b669c', '#d2a63c')[k], seg=12)


def p_traveler(skin):  # Яра, хмарна мандрівниця: волосся-хмара, окуляри пілотки, шарф на вітрі, підзорна труба
    rnd = random.Random(5)
    for k in range(40):
        t, a = math.acos(1 - 1.15 * (k + .5) / 40), k * 2.4
        x, y, z = math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t)
        if y > -.5 or z > .7:
            ball(1.14 * x, 1.1 * y, 1.12 * z + .08, rnd.uniform(.36, .5), ('#f4f7fb', '#e3ebf4')[k % 2], seg=20)
    tube([(-1.1, -.42, .5), (-.6, -.98, .6), (0, -1.12, .64), (.6, -.98, .6), (1.1, -.42, .5)], .1, '#7a4a2a')
    for sx in (-1, 1):
        with at(sx * .38, -1.1, .66, rx=-10, rz=sx * 16):
            rod((0, 0, 0), (0, -.16, 0), .31, '#b0632c'), rod((0, -.14, 0), (0, -.2, 0), .23, '#ffd98a', kind='gloss')
    torso('#2b669c', skin, left=False), vest('#e3cfa0', 26)
    ring(0, -.1, -1.08, .66, .23, '#97306f', s=(1.15, .88, 1))
    sheet([[(-.5 - .32 * i, -.55 + .1 * math.sin(i * 1.1), -1.05 - .05 * i + .14 * math.sin(i * 1.2) + .42 * j) for j in (-.5, .5)] for i in range(8)], '#97306f', .12)
    tube([(-1.16, .05, -1.62), (-1.62, -.12, -2.5), (-1.6, -.35, -3.6)], .36, '#2b669c')
    arm('#2b669c', skin, (1.05, -1.2, -1.8))
    with at(1.0, -1.35, -1.55, ry=32):  # a spyglass
        rod((0, 0, -.55), (0, 0, .1), .17, '#8a5a34'), rod((0, 0, .1), (0, 0, .65), .21, GOLD, kind='metal'), rod((0, 0, .65), (0, 0, 1.1), .26, '#8a5a34'), rod((0, 0, 1.08), (0, 0, 1.2), .29, GOLD, kind='metal')


CAST = {
    'builder': ('#d2a86a', '#b9b0a8', p_builder, '#6b8c48'), 'negotiator': ('#c98a5a', '#a9c98a', p_negotiator, '#8a5a2c'),
    'auctioneer': ('#c08fc0', SKIN[3], p_auctioneer, '#3a2b52'), 'logist': ('#7fae9c', SKIN[4], p_logist, '#a8562a'),
    'financier': ('#6f9fb8', '#c8603f', p_financier, None), 'traveler': ('#8f9fd8', SKIN[5], p_traveler, '#d5deea'),
}


# ---- corner signs and cells: 10 units wide, seen from the front ----

def k_start():  # Арка мандрів: a stone arch with ivy, open to the road
    plaque('#b0432c')
    for sx in (-1, 1):
        for k in range(4):
            box(sx * 2.5, 0, 1.2 + k * 1.25, 1.7 - .1 * (k % 2), 1.9, 1.2, (STONE, shade(STONE, .9))[k % 2], .22)
    for k in range(7):
        a = math.radians(12 + 26 * k)
        with at(2.5 * math.cos(a), 0, 6.1 + 2.5 * math.sin(a), ry=90 - math.degrees(a)):
            box(0, 0, -.75, 1.2, 1.9, 1.6, (STONE, shade(STONE, .9))[k % 2], .2)
    for k in range(9):
        a = math.radians(95 + 14 * k)
        ball(3.1 * math.cos(a), -1.0, 6.1 + 3.1 * math.sin(a) - max(0, k - 6) * .7, .5, ('#7fae5a', '#5f8f48')[k % 2], s=(1.2, .6, .9), seg=14)
    lantern(0, -.3, 5.2, 1.7, '#97306f'), rod((0, -.1, 7.3), (0, -.1, 8.2), .1, DARK)
    slab([(-1.5, -4.0), (1.5, -4.0), (1.1, 1.0), (-1.1, 1.0)], .12, '#f0dcb4', face='xy')
    for o in list(clay.bpy.context.collection.objects)[-1:]:
        o.location.z += 1.28


def k_jail():  # Сонний туман: a moon in a nightcap asleep on mist
    plaque('#4a4f57')
    with at(.3, .4, 4.9, .84, ry=-14):
        crescent(3.4, 1.5, '#ffe3a0', 'glow')
        tube([(-2.6, -.25, .5), (-2.2, -.35, .25), (-1.8, -.25, .5)], .15, DARK), ball(-1.5, -.2, -.5, .35, '#e8a07a', s=(1, .4, .7))
        tube([(-1.2, .7, 2.8), (-.4, .7, 4.0), (1.0, .5, 4.2), (2.2, .3, 3.2)], 1.1, '#6b46a8', taper=(1.2, .9, .6, .3)), ball(2.4, .2, 2.9, .6, CREAM)
    for x, y, z, r in ((-3.0, -1.0, 2.0, 1.35), (-1.3, -2.0, 1.9, 1.3), (.6, -2.2, 2.0, 1.45), (2.4, -1.6, 2.0, 1.4), (3.4, -.2, 2.0, 1.1), (-3.6, .6, 1.8, 1.0)):
        ball(x, y, z, r, '#dfe6f4', seg=26)


def k_fair():  # Теслярня чарів: a mallet that works by itself over a plank
    plaque('#8a6200')
    box(0, .2, 1.2, 6.6, 3.2, 1.3, '#a8703f', .2), box(.2, -.1, 2.5, 6.0, 1.7, .6, '#d9a868', .1)
    with at(.5, .2, 5.6, 1.5, ry=38):
        rod((0, 0, -2.0), (0, 0, .5), .28, WOOD), rod((-1.25, 0, .9), (1.25, 0, .9), .78, '#6b46a8')
        for x in (-.95, .95):
            rod((x - .13, 0, .9), (x + .13, 0, .9), .86, GOLD, kind='metal')
    for x, z, r in ((-2.9, 6.2, .85), (-2.0, 8.3, .55), (3.6, 4.4, .6)):
        flat_star(x, -1.0, z, r, '#ffe07a', 'glow', 12)


def k_go():  # Сонна гірка: a slide that ends on a pillow
    plaque('#1f7358')
    for x in (.3, 3.3):
        rod((x, 2.6, 1.2), (x, 2.6, 7.4), .28, WOOD)
    pts = [(1.8, 2.8, 6.8), (1.8, 2.0, 6.7), (1.4, 1.0, 5.3), (.6, 0, 3.7), (-.4, -1.0, 2.5), (-1.4, -2.0, 2.1)]
    sheet([[(x + 1.35 * j, y + .45 * j, z + .8 * j * j) for j in (-1, -.6, 0, .6, 1)] for x, y, z in pts], '#f0c36a', .35)
    with at(-2.0, -2.7, 1.5, rz=14):
        ball(0, 0, .3, 1.7, '#f4ecf6', s=(1.1, .85, .5)), ball(-.2, -.2, 1.0, .5, '#c39af0', s=(1.4, 1, .4))
    with at(-2.0, .6, 6.9, ry=-14):
        crescent(1.5, .7, '#ffe3a0', 'glow')


def k_event():  # Листок-шептун
    with at(-1.4, 0, 1.2, 1.85, ry=10):
        leaf(1.0, LEAF, .4, face=True)
    for k in range(3):
        r = 1.5 + .85 * k
        tube([(1.2 + r * math.cos(math.radians(a)), -1.0, 4.8 + r * math.sin(math.radians(a))) for a in (-34, -12, 12, 34)], .24, '#fff6e4', taper=(.3, 1, 1, .3))


def k_tax():  # Мито: a mossy troll who holds out a bowl
    with at(0, 1.4, .3, .88):
        clay.stone(0, .6, 3.2, 3.7, '#a39a8f', s=(1.08, .85, 1.0), seed=4, kind='clay')
        for x, z, r in ((-2.0, 6.0, 1.2), (-.6, 6.7, 1.3), (1.0, 6.6, 1.3), (2.2, 5.8, 1.1)):
            ball(x, .3, z, r, ('#7f9f52', '#94b464')[z > 6.2], s=(1.1, 1, .7), seg=20)
        for sx in (-1, 1):
            ball(sx * 1.15, -2.4, 4.6, .62, WHITE, seg=22), ball(sx * 1.05, -2.92, 4.6, .32, DARK, 'gloss', seg=16), ball(sx * 1.2, -2.35, 5.4, .75, '#8f867b', s=(1.2, .7, .4), seg=18)
        ball(0, -2.9, 3.9, .8, '#b3aa9e', s=(1, 1, .9)), tube([(-1.5, -2.6, 2.9), (0, -3.0, 2.6), (1.5, -2.6, 2.9)], .2, '#5c544c')
        lathe([(0, 0), (1.3, 0), (2.4, 1.3), (2.2, 1.35), (1.2, .3)], '#97306f', sub=1, pos=(0, -4.0, .1))
        with at(0, -4.0, .9, .9):
            coins(0, 0, 4, 1.5)
        for sx in (-1, 1):
            ball(sx * 2.6, -3.6, 1.0, .85, '#a39a8f', seg=20)


CORNERS = {'start': k_start, 'jail': k_jail, 'fair': k_fair, 'goToJail': k_go}
CELLS = {'event': k_event, 'tax': k_tax}


def centre():  # the heart of the island: a dragon asleep around the crystals that make it glimmer
    lathe([(0, 0), (4.75, 0), (4.5, .3), (3.9, .7), (3.2, .95), (0, 1.05)], '#8fb884', sub=1)
    for x, y, r, h, t, a, c in ((0, .5, .85, 6.2, 0, 0, '#b79ae6'), (-1.0, .3, .6, 4.2, 14, 180, '#8fd8d0'), (1.05, .4, .62, 4.5, 13, 0, '#e6a0cc'), (-.4, 1.4, .5, 3.8, 10, 110, '#9a78d8'), (.6, 1.3, .5, 3.6, 12, 60, '#8fd8d0'), (.25, -.5, .4, 2.6, 12, -80, '#f0d79a')):
        crystal(x, y, .8, r, h, c, t, a)
    with at(0, .1, .85, .62, rz=YARD):
        dragon(DRAGON)
    for x, y, s, c in ((-4.0, -.9, .42, '#b0432c'), (-3.5, -1.7, .3, '#97306f'), (3.9, -1.2, .4, '#b0432c')):
        with at(z=.35):
            shroom(x, y, s, c)
    motes(((-1.9, -.5, 5.2, .1), (1.9, 0, 5.9, .12), (-1.2, .3, 6.9, .09), (2.7, -.6, 3.9, .1), (-2.9, 0, 3.8, .1)), '#fff3c4')


def ornament():  # clouds and a star in the mist around the island
    cloud(-3.6, 0, -.4, .95, '#f1f0fb'), cloud(3.4, 0, .1, .7, '#f1f0fb')
    with at(.6, 0, .7):
        flat_star(0, 0, 0, .75, '#ffe9a8', 'glow', 12)


CENTRE, ORNAMENT = centre, ornament
