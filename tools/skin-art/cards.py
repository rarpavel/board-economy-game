"""The 40 event-card scenes as clay dioramas (issues 86, 210), 16:9, opaque, no text in any picture. A card shows its
picture 328 x 144 px on a phone (cut to its middle) or 80 px wide beside a choice, so each scene has one large subject
and keeps it inside the middle three quarters of the height.

    python3 tools/skin-art/cards.py <png_dir> [ua:1 island:g4 fantasy fantasy:g4 ...] [w=960] [samples=48]

A later skin keeps its scenes in its own module, <skin>_art.py: CARDS = {'1': scene, ..., 'g6': scene}.
"""
import importlib
import math
import sys

from clay import (CREAM, DARK, GOLD, GREY, SKIN, WOOD, at, ball, box, camera, hair_cap, head, lathe, light, reset, ring, rod,
                  shade, sheet, shoot, slab, tube)
from props import (DEEP, GRASS, LEAF, SAND, SEA, STONE, TILE, balloon, basket, beach, bicycle, boat, bolt, bricks, bucket, bush,
                   car, cloud, coin, coins, crane, crowd, dolphin, dumplings, envelope, firework, fish, garland, gavel, gem,
                   ground, gull, hammer, house, ladder, lighthouse, logs, mound, paper, person, planks, rain, sea, sky, stall,
                   suitcase, sun, tree, volcano, wind, window)

DAY, DUSK, STORM, NIGHT, ROOM = '#b9dfe0', '#f3c48f', '#8fa1ab', '#2c3a63', '#ead9bd'
PAVE = '#d8cbb5'


def street(c=PAVE):
    sky(DAY), ground(c)
    cloud(-4.6, 9, 3.85, 1.1), cloud(5.4, 9, 4.45, .9)


def meadow(c=GRASS, s=DAY):
    sky(s), ground(c), mound(-6, 9, 7, 2.2, shade(c, .94)), mound(6, 10, 8, 2.8, shade(c, 1.05))


def shoreline(y1=1.0, s=DAY, water=SEA):
    sky(s), sea(c=water), beach(y1)


def town(y=6.5, seed=0):
    """Low houses far behind a street."""
    walls, tops = ('#f1dcb8', '#e8c3a4', '#cfdcd4', '#f3e6cf'), ('#b84a34', '#8a5a9e', '#c99a2e', '#2f7f86')
    for i, x in enumerate((-8, -4.3, -.6, 3.1, 6.8)):
        with at(x, y + .4 * (i % 2), 0, .95):
            house(walls[(i + seed) % 4], tops[(i + seed) % 4], chim=i % 2 == 0, h=2.2 + .5 * (i % 2))


# ---- Україна ----

def ua_1():  # Путівник: кіоск і розгорнутий путівник з позначкою
    street(), town()
    with at(-2.0, .6, 0, 1.25):
        stall('#c8553d')
    person(-2.0, 1.4, '#3f7d4e', 2, style='bun', hair='#8a3f22', s=1.0, z=.35)
    with at(2.05, -.9, .1, 1.15, rx=-12):
        for sx in (-1, 1):
            with at(0, 0, 0, rz=sx * 17):
                box(sx * .92, .1, 0, 1.84, .12, 2.35, '#2f6f9f', .05), box(sx * .88, 0, .1, 1.68, .12, 2.15, '#fffaf0', .04)
        with at(0, 0, 0, rz=-17):
            for k in range(3):
                box(-.9, -.08, 1.9 - k * .2, 1.1, .03, .07, '#b9a58a', .01)
            box(-.9, -.08, .3, 1.2, .04, .95, '#cfe6c8', .02), tube([(-1.4, -.12, .5), (-1.0, -.12, .8), (-.6, -.12, .65), (-.4, -.12, 1.1)], .05, '#c8553d')
        with at(0, 0, 0, rz=17):
            box(.9, -.08, .3, 1.3, .04, 1.75, '#dcebd2', .02)
            tube([(.4, -.12, .5), (.8, -.12, 1.0), (1.35, -.12, 1.3)], .06, '#5f9ea6')
            rod((.95, -.2, .95), (.95, -.2, 1.35), .02, '#c8553d', .2), ball(.95, -.2, 1.5, .28, '#d9443a'), ball(.95, -.45, 1.5, .1, CREAM)


def ua_2():  # Вареники: миска на вишитому рушнику, пара, монети
    sky('#f0dcbb'), ground('#b9814f', y1=3), box(0, 3.5, 0, 40, .4, 14, '#ecd2a6', 0)
    box(0, -.4, 0, 7.6, 3.4, .07, '#fff8ea', .02)
    for x in (-3.35, 3.35):
        for k in range(8):
            box(x, -1.95 + k * .44, .07, .24, .24, .03, '#c0392b' if k % 2 == 0 else DARK, .01, rot=(0, 0, 45))
        for dx in (-.32, .32):
            box(x + dx, -.4, .07, .06, 3.3, .02, '#c0392b', .005)
    with at(-.5, 0, .07, 1.35):
        dumplings()
    for x, d in ((-1.2, 0), (-.4, .2), (.4, -.1)):
        tube([(x, .4, 2.6 + d), (x + .2, .4, 3.0 + d), (x - .12, .4, 3.4 + d), (x + .1, .4, 3.85 + d)], .09, '#ffffff', taper=(.4, 1, .9, .1))
    coins(2.45, -.9, 5, .5, .07), coins(3.3, -.4, 3, .5, .07), coin(2.0, -1.75, .1, .5)


def ua_3():  # Велосипед на барахолці
    street(), town(7)
    with at(-3.9, 2.2, 0, 1.1):
        stall('#2f7f86')
    box(.4, .3, 0, 4.6, 1.8, .05, '#c8553d', .02)
    with at(.3, -.3, .05, 1.35):
        bicycle()
    with at(3.35, .1, 0):
        person(0, .3, '#d99a2e', 1, style='curly', hair='#1e1a18', s=1.25, pose=('up', 'hip'), rz=-14)
    with at(-.55, -.72, 1.72, ry=14):  # price tag
        box(0, 0, 0, .5, .06, .72, '#fffaf0', .04), box(0, -.04, .24, .28, .03, .07, '#c8553d', .01)


def ua_4():  # Сусід іде з драбиною
    meadow()
    with at(-3.0, 1.8, 0, 1.2):
        house(CREAM, '#8a5a9e')
    for k in range(9):
        box(1.2 + k * .62, 2.6, 0, .34, .1, 1.1, CREAM, .05)
    box(3.7, 2.68, .35, 5.6, .08, .12, CREAM, .02), box(3.7, 2.68, .75, 5.6, .08, .12, CREAM, .02)
    with at(1.7, -.4, 0, 1.0):
        person(0, 0, '#2f6f9f', 0, hair='#6b4a2b', s=1.3, pose=('hip', 'up'), hat='cap', rz=26)
    with at(-1.55, -.75, 2.12, ry=82, rz=0):
        with at(0, 0, 0, rz=62):
            ladder(6.2, 1.0)
    tree(5.6, 3.6, 1.1)


def ua_5():  # Штраф за паркування
    street('#b8b1a6'), town(7, 2)
    box(0, 2.6, 0, 40, 1.6, .16, PAVE, .03)
    with at(4.1, 2.6, .1, .95):
        stall('#c8553d')
    with at(-.7, -.1, 0, 1.4):
        car('#2f6f9f')
    with at(.95, -.98, 1.62, .8, rx=-20, ry=12):  # the ticket under the wiper
        paper(.8, 1.05, 3, c='#ffd9c9')
    rod((-4.2, .9, 0), (-4.2, .9, 3.2), .08, GREY)
    with at(-4.2, .8, 3.0):  # no parking
        rod((0, 0, 0), (0, -.1, 0), .72, '#c8382c'), rod((0, -.08, 0), (0, -.14, 0), .54, '#2f5fa8')
        with at(0, -.17, 0, ry=45):
            box(0, 0, -.58, .15, .06, 1.16, '#c8382c', .02)


def ua_6():  # Ремонт пішов не за планом
    sky(ROOM), box(0, 3.2, 0, 40, .4, 14, '#f0d9a8', 0), ground('#b98a5c', y1=3.2)
    for k in range(9):
        box(-7 + k * 1.75, -3, 0, .04, 14, .012, '#94683f', 0)
    for i, (x, z, h) in enumerate(((-3.6, .5, 3.9), (-2.75, .9, 3.4), (-1.95, .2, 4.0))):
        box(x, 2.95, z, .82, .08, h, '#5f9ea6', .03)
    with at(2.4, 2.9, 2.0, 1.1):  # bricks show where the plaster fell
        slab([(-1.35, .1), (-.9, 1.3), (.1, 1.15), (1.0, 1.6), (1.45, .5), (.8, -.5), (-.4, -.25)], .1, '#d9b98a', bevel=.03)
        with at(0, -.12, -.1, .72):
            bricks(4, 5)
    for sx in (-1, 1):  # a stepladder
        with at(.3, 1.0 + sx * .55, 0, rx=sx * 12):
            ladder(3.6, 1.1)
    person(-1.9, .5, '#c8553d', 2, hair='#4a2c1a', s=1.35, pose=('up', 'down'), hat=None, rz=-6)
    with at(-3.15, .3, 2.7, ry=-24):  # roller
        rod((0, 0, -.1), (0, 0, .7), .06, DARK), rod((-.42, 0, .85), (.42, 0, .85), .2, '#3f8390')
    with at(2.2, -.9, .4, ry=100):
        bucket('#d8dadb')
    ball(3.5, -1.2, 0, 1, '#5f9ea6', 'gloss', s=(1.45, .85, .1)), ball(2.6, -1.35, 0, .6, '#5f9ea6', 'gloss', s=(1.3, .8, .1))


def auction(top, hair, style, skin):
    box(0, .4, 0, 1.7, 1.2, .75, '#b98250', .05)
    for z in (.08, .42):
        box(0, -.22, z, 1.74, .06, .28, '#cf9a63', .02)
    with at(0, .4, .75):
        person(0, 0, top, skin, hair, style, 1.3, pose=('hip', 'up'))
        with at(1.32, -.35, 2.85, .62, ry=-28):
            gavel()


def ua_7():  # Торги на площі
    street(), town(7, 1), garland(5.0, 3, sag=.5)
    with at(-1.0, .9, 0, .93):
        auction('#2f6f9f', '#a9a9a6', 'short', 4)
    crowd([(1.7, .5), (2.9, .9), (4.1, .5), (2.3, -.7), (3.6, -.8), (-3.2, .4), (-4.4, .8), (-3.7, -.8)], 1,
          [('up', 'down'), ('down', 'down'), ('down', 'up')], 1.02)


def framed_house(c=WOOD):
    """A house half built: posts, beams and rafters."""
    w, d, h = 3.4, 2.4, 2.1
    box(0, 0, 0, w + .3, d + .3, .2, STONE, .05)
    for x in (-w / 2, 0, w / 2):
        for y in (-d / 2, d / 2):
            box(x, y, .15, .2, .2, h, c, .03)
        for sy in (-1, 1):
            tube([(x, sy * d / 2 * 1.15, h + .1), (x, 0, h + 1.35)], .1, shade(c, 1.1))
    for y in (-d / 2, d / 2):
        box(0, y, h + .1, w + .4, .2, .2, shade(c, .9), .03)
    box(0, 0, h + 1.32, w + .5, .18, .18, shade(c, .9), .03)
    for k in range(4):
        box(-w / 4, -d / 2 - .02, .22 + k * .3, w / 2 - .1, .1, .27, '#d6a772', .03)


def ua_8():  # Толока: усі гуртом
    meadow()
    with at(-.4, 1.7, 0, 1.3):
        framed_house()
    person(-3.6, -.2, '#c8553d', 2, '#c0782f', 'scarf', 1.2, 12, ('down', 'fwd'))
    person(-1.5, -.6, '#3f7d4e', 0, '#6b4a2b', 'short', 1.2, 10, ('hip', 'up'), hat='straw')
    with at(-.4, -.95, 2.55, 1.35, ry=20):
        hammer()
    person(1.2, -.5, '#8a5a9e', 4, '#2b211d', 'long', 1.15, -10, ('up', 'down'))
    person(3.3, -.2, '#2f6f9f', 1, '#1e1a18', 'short', 1.25, -16, ('fwd', 'fwd'), hat='cap')
    with at(3.1, -1.35, 1.12, .8):
        planks(2, 2.4)
    tree(5.7, 4, 1.2), tree(-5.8, 4, 1.1, '#8fae62')


def ferry():
    box(0, 0, .1, 6.4, 2.0, .85, CREAM, .2), box(0, 0, .0, 6.2, 1.9, .3, '#b84a34', .1), box(0, 0, .92, 6.5, 2.1, .1, '#c99a64', .03)
    for sx in (-1, 1):
        with at(sx * 3.2, 0, .95, ry=sx * -28):
            box(0, 0, 0, .12, 1.9, 1.2, '#8a9299', .03)
    box(-1.5, .25, 1.0, 1.9, 1.3, 1.3, '#2f6f9f', .1), box(-1.5, .25, 2.3, 2.1, 1.5, .12, CREAM, .04), box(-1.5, .25, 2.4, 1.2, .9, .7, CREAM, .08)
    for x in (-2.05, -1.5, -.95):
        ring(x, -.42, 1.65, .2, .05, CREAM, rot=(90, 0, 0)), rod((x, -.38, 1.65), (x, -.43, 1.65), .19, '#a9d0dc', kind='gloss')
    box(-1.5, -.22, 2.62, .95, .05, .32, '#a9d0dc', .02, 'gloss')
    rod((-1.9, .3, 3.0), (-1.9, .3, 3.9), .22, '#c8553d')
    with at(1.25, -.1, 1.0, .72):
        car('#d99a2e')
    for x in [-3.1 + .52 * k for k in range(13)]:
        rod((x, -1.0, 1.0), (x, -1.0, 1.4), .03, CREAM)
    rod((-3.1, -1.0, 1.4), (3.14, -1.0, 1.4), .04, CREAM)


def ua_9():  # Пором
    sky(DAY), sea(c='#5a9cb8'), mound(-6, 11, 7, 2.0, '#9db86f'), mound(5, 11, 8, 2.6, '#a9bd78')
    sun(5.2, 11, 3.8, .8), gull(3.6, 1, 3.7, .34), gull(-4.3, 2, 4.1, .28)
    with at(0, 0, -.05, 1.12, rz=-6):
        ferry()


def ua_10():  # Тітка з Подолу кличе в гості
    street('#cdbfa8'), mound(4.5, 10, 9, 4.2, '#a9bd78')
    with at(-3.9, 3.2, 0, 1.2):
        house('#cfdcd4', '#2f7f86', chim=False, h=2.8)
    with at(1.0, 2.3, 0, 1.55):
        house('#f1c9a8', TILE, lit=True, shutters='#3f7d4e', h=2.0)
    person(.95, -.3, '#8a5a9e', 2, '#a5673a', 'bun', 1.35, -4, ('up', 'hip'), apron=CREAM)
    box(4.1, -.1, 0, 1.7, 1.2, 1.0, WOOD, .06), box(4.1, -.1, 1.0, 2.0, 1.5, .08, '#fff8ea', .03)
    with at(4.0, -.2, 1.08, .55):  # a pie and a pot
        lathe([(0, 0), (1.0, 0), (1.15, .3)], '#b8c3c8', solid=.06), ball(0, 0, .3, 1.02, '#d99a4a', s=(1, 1, .34))
        for r in (30, -30):
            box(0, 0, .56, 1.5, .14, .1, '#b87a34', .03, rot=(0, 0, r))
    bush(-1.9, .5, 1.2), tree(-6, 2, 1.0)


def dusk():
    light(sky='#f3c79a', sky_power=.6, sun=2.5, sun_col=(1, .8, .58), frm=(-1.1, -.9, .75))


def path_home(c='#e6cfa4'):
    n = 14
    sheet([[(s * (1.5 - .75 * j / n) + 1.2 * math.sin(j * .28) - 2.2 + 2.6 * j / n, -6 + 7.4 * j / n, .03) for j in range(n + 1)] for s in (-1, 0, 1)], c, .05)


def ua_11():  # Час додому: стежка до хати, у вікнах світло
    dusk(), meadow('#a8b56c', DUSK), sun(-4.6, 11, 3.2, .95, '#f2934a'), path_home()
    with at(1.7, 2.0, 0, 1.6):
        house(CREAM, TILE, lit=True)
    tree(5.7, 2.6, 1.3), bush(-.9, 1.9, 1.2), bush(4.2, .4, .9)
    person(-2.3, -1.0, '#2f6f9f', 0, '#6b4a2b', 'short', 1.3, 18, ('down', 'up'))
    with at(-3.35, -1.3, 0, .72, rz=8):
        suitcase('#8a5a34')


def ua_12():  # Черга в канцелярії
    sky(ROOM), box(0, 3.4, 0, 40, .4, 14, '#d5dccb', 0), ground('#c4ad8c', y1=3.4), box(0, 3.1, 0, 40, .1, 1.5, '#a9b89c', .02)
    box(3.5, 1.4, 0, 3.6, 1.5, 1.7, '#a8703f', .06), box(3.5, 1.2, 1.7, 3.9, 2.0, .12, '#8a5a34', .04)
    for x in (1.75, 5.25):
        box(x, 1.5, 1.8, .16, .16, 2.7, '#8a5a34', .03)
    box(3.5, 1.5, 4.4, 3.8, .3, .4, '#8a5a34', .05)
    person(3.7, 2.0, '#8a5a9e', 2, '#8d8d88', 'bun', 1.15, 0, z=1.0)
    for k in range(9):  # paper stacks
        box(2.35 + .04 * math.sin(k * 2), .85, 1.82 + k * .15, .95, .75, .13, ('#fffaf0', '#f1e2c4', '#e8c9a8')[k % 3], .02, rot=(0, 0, 9 * math.sin(k * 1.9)))
    for k in range(5):
        box(4.85, .85, 1.82 + k * .15, .85, .7, .13, ('#fffaf0', '#cfdcd4')[k % 2], .02, rot=(0, 0, -8 * math.sin(k * 1.7)))
    with at(-3.6, 3.1, 4.0):  # clock
        rod((0, 0, 0), (0, -.16, 0), .72, '#8a5a34'), rod((0, -.1, 0), (0, -.2, 0), .6, CREAM)
        rod((0, -.24, 0), (.0, -.24, .42), .045, DARK), rod((0, -.24, 0), (.28, -.24, -.12), .055, DARK)
    crowd([(.4, .3), (-.95, .1), (-2.3, .3), (-3.65, .1), (-5.0, .3)], 2, [('down', 'down'), ('hip', 'down')], 1.22, 14)


def ua_13():  # Попутка
    sky(DAY), ground(GRASS), mound(-5, 10, 8, 3.0, '#9db86f'), mound(5, 11, 9, 2.4, '#b6c98a'), sun(-5, 11, 4.0, .8), cloud(3, 10, 4.25, 1.1)
    box(0, -1.6, 0, 60, 4.6, .05, '#8f8a84', .01)
    for k in range(7):
        box(-6.5 + k * 2.2, -2.6, .05, 1.1, .16, .02, CREAM, .005)
    with at(.5, -.7, .05, 1.42):
        car('#3f7d4e', driver=4)
    with at(1.8, -2.0, 2.05):  # the driver's wave
        tube([(-.9, .1, .1), (-.55, -.1, .35), (-.5, -.12, .85)], .13, '#c8553d'), ball(-.5, -.12, 1.0, .2, SKIN[4])
    person(-3.6, .6, '#d99a2e', 2, '#8a3f22', 'long', 1.2, 14, ('down', 'up'))
    with at(-4.7, .3, 0, .66):
        suitcase('#c8553d')
    tree(5.4, 3, 1.2), tree(-6, 4, 1.0)


def ua_14():  # Юристка з довідкою наперед
    sky(ROOM), box(0, 3.2, 0, 40, .4, 14, '#c9d6d2', 0), ground('#b08a62', y1=3.2)
    for r in range(3):  # shelves of folders
        box(-3.6, 2.8, 1.2 + r * 1.35, 4.2, .6, .12, WOOD, .03)
        for k in range(9):
            h = .85 + .16 * ((k * 5 + r) % 3)
            box(-5.4 + k * .44, 2.75, 1.32 + r * 1.35, .34, .5, h, ('#c8553d', '#2f6f9f', '#d99a2e', '#3f7d4e', '#8a5a9e')[(k + r * 2) % 5], .03)
    person(-1.3, .9, '#2f4a6b', 2, '#4a2c1a', 'long', 1.55, 6, ('down', 'fwd'), z=.35)
    for sx in (-1, 1):
        ring(-1.2 + sx * .35, -.12, 3.36, .27, .035, '#a4482a', rot=(90, 0, 6))
    box(0, -.3, 0, 7.2, 1.5, 1.45, '#a8703f', .06), box(0, -.35, 1.45, 7.6, 1.8, .13, '#8a5a34', .05)
    with at(1.75, -.55, 1.58, 1.25, rx=-8, rz=-8):
        paper(1.7, 2.1, 5, seal=True)
    with at(-3.2, -.5, 1.58):  # stamp and inkpad
        rod((0, 0, 0), (0, 0, .3), .32, '#3b3430'), rod((0, 0, .3), (0, 0, .75), .1, WOOD), ball(0, 0, .9, .22, WOOD)
        box(.95, 0, 0, .8, .6, .14, '#c8553d', .04)


def ua_g1():  # Сезон відпусток
    sky(DAY), sea(y0=2), ground('#e9cf9c', y1=3.2), sun(4.9, 11, 3.8, .9), cloud(-4.5, 10, 4.25, 1.1), gull(-2.6, 3, 4.6, .28)
    box(0, -1.9, 0, 60, 3.6, .05, '#8f8a84', .01)
    for k in range(7):
        box(-6.5 + k * 2.2, -2.9, .05, 1.1, .16, .02, CREAM, .005)
    with at(-.6, -1.0, .05, 1.3):
        car('#d99a2e', load=True, driver=1)
    rod((4.0, 1.2, 0), (4.3, 1.2, 3.0), .06, WOOD)
    for k in range(8):
        with at(4.3, 1.2, 2.45, rz=k * 45):
            sheet([[(0, 0, .75), (.75 * math.cos(a), .75 * math.sin(a), .55), (1.5 * math.cos(a), 1.5 * math.sin(a), 0)] for a in (0, math.pi / 8, math.pi / 4)], '#c8553d' if k % 2 else CREAM, .05)
    box(4.5, .5, .02, 2.1, .9, .05, '#2f7f86', .02), box(-4.6, 1.6, .02, 1.9, .8, .05, '#c8553d', .02)
    ball(3.0, .2, .42, .42, CREAM), ball(3.0, .15, .46, .41, '#c8553d', s=(.35, 1.02, 1.02))


def building_site():
    box(0, 0, 0, 4.4, 2.2, .2, STONE, .04)
    with at(0, -1.0, .2):
        bricks(7, 5)
    for sx in (-1, 1):
        with at(sx * 2.0, 0, .2, rz=90):
            bricks(3, 7)
    with at(0, .9, .2):
        bricks(7, 9)


def ua_g2():  # Будівельний бум
    street('#cbb898'), town(8, 3)
    with at(1.7, 1.2, 0, 1.2):
        building_site()
    with at(-3.9, 1.5, 0, .92):
        crane(3.5, 5.0)
    person(-1.9, -.6, '#e98a2e', 0, hair='#6b4a2b', s=1.35, pose=('hip', 'up'), hat='helmet', rz=8)
    with at(3.4, -1.0, 0, .95):
        planks(4, 2.6)
    with at(.7, -1.2, 0, .9):
        bricks(2, 2), box(0, .5, 0, 1.2, .4, .5, '#b5563a', .04)


def ua_g3():  # Нові тарифи: лампочка, кран і стовпчики монет, що ростуть
    sky('#e6dcc6'), box(0, 3.4, 0, 40, .4, 14, '#cddfe0', 0), ground('#e2c79c', y1=3.4)
    for k, n in enumerate((3, 6, 9, 13)):
        coins(-.4 + k * 1.35, -.3, n, .58)
    tube([(-.7, -.9, 1.35), (.9, -.9, 2.0), (2.1, -.9, 2.7), (3.0, -.9, 3.5)], .1, '#c8553d')
    with at(3.05, -.98, 3.55, ry=48):
        slab([(-.36, -.1), (.36, -.1), (0, .5)], .16, '#c8553d')
    with at(-3.9, .2, 2.45, 1.05):  # bulb
        ball(0, 0, .5, .95, '#ffe08a', 'glow'), rod((0, 0, -.72), (0, 0, -.2), .42, '#ffe08a', .72, kind='glow')
        for z in (-.82, -1.02, -1.22):
            ring(0, 0, z, .36, .1, GREY, 'metal')
        rod((0, 0, -1.3), (0, 0, -.8), .33, GREY, kind='metal'), rod((0, 0, -1.5), (0, 0, -1.3), .16, DARK)
        for k in range(7):
            a = math.radians(-20 + k * 220 / 6)
            rod((1.35 * math.cos(a), 0, .5 + 1.35 * math.sin(a)), (1.7 * math.cos(a), 0, .5 + 1.7 * math.sin(a)), .07, GOLD, .04)
    box(-3.9, .2, 0, 1.6, 1.2, .9, WOOD, .06)
    with at(-1.75, .2, 0, 1.0):  # tap
        rod((0, .6, 0), (0, .6, 2.1), .15, GREY, kind='metal'), tube([(0, .6, 2.05), (0, .3, 2.25), (0, -.25, 2.2), (0, -.4, 1.85)], .17, GREY, 'metal')
        rod((0, .1, 2.3), (0, .1, 2.6), .07, GREY, kind='metal'), rod((-.42, .1, 2.62), (.42, .1, 2.62), .09, '#2f6f9f')
        for z, r in ((1.35, .15), (.85, .12)):
            ball(0, -.4, z, r, '#6fb6d4', 'gloss', s=(1, 1, 1.35))
        ball(0, -.4, 0, .5, '#6fb6d4', 'gloss', s=(1.3, .9, .1))


def ua_g4():  # Базарний день
    street(), town(8), garland(5.1, 2.4, ('#c8553d', GOLD, '#2f6f9f'), sag=.6), garland(4.7, .4, ('#3f7d4e', '#c8553d', GOLD), sag=.45)
    for x, c, g in ((-3.2, '#3f7d4e', 'fruit'), (.35, '#c8553d', 'fruit'), (3.9, '#2f6f9f', 'fish')):
        with at(x, 1.1, 0, 1.22):
            stall(c, goods=g)
    for x, c, sk, st in ((-3.2, '#d99a2e', 0, 'scarf'), (.35, '#8a5a9e', 2, 'bun'), (3.9, '#3f7d4e', 1, 'short')):
        person(x, 2.0, c, sk, '#c8553d' if st == 'scarf' else '#4a2c1a', st, 1.1, z=.4)
    crowd([(-1.5, -.9), (2.2, -.8), (5.2, -.9), (-4.9, -.8)], 4, [('down', 'up'), ('hip', 'down')], 1.05)
    with at(-.1, -1.7, 0, .62):
        basket()
    for x, y, z, c in ((-.3, -1.75, .55, '#d9534f'), (.12, -1.85, .55, '#e8a33a'), (0, -1.55, .62, '#8fb04a')):
        ball(x, y, z, .26, c)


def ua_g5():  # Санітарний день
    street('#cfd3cc'), town(8, 2)
    with at(-2.6, 1.2, 0, 1.4):
        stall('#8c98a0', closed=True)
    with at(1.0, -.5, 0, 1.25):
        bucket('#2f7f86', '#cfeaf2')
    for x, y, z, r in ((.75, -.6, 1.25, .28), (1.15, -.7, 1.32, .34), (1.45, -.4, 1.2, .24), (1.0, -.3, 1.5, .22), (2.0, -.9, 2.1, .2), (.3, -.9, 2.3, .16), (1.6, -.8, 2.8, .14), (.1, -1.2, .16, .3), (.55, -1.35, .1, .22), (1.9, -1.3, .12, .26)):
        ball(x, y, z, r, '#f4fbff', 'gloss')
    person(3.7, .3, '#1f8a8a', 0, '#c8553d', 'scarf', 1.4, -14, ('up', 'fwd'), apron='#fff8ea')
    rod((2.45, -.75, .35), (2.75, -.2, 3.9), .07, WOOD)
    for k in range(11):  # mop
        a = -1.1 + k * .22
        tube([(2.45, -.75, .45), (2.45 + .35 * math.sin(a), -.85, .25), (2.45 + .62 * math.sin(a), -.95, .06)], .09, CREAM)
    ball(2.3, -1.2, 0, 1, '#a9d8e6', 'gloss', s=(1.7, .7, .05))


def night():
    light(sky='#8f9cd0', sky_power=.95, sun=2.3, sun_col=(1, .88, .78), frm=(-.7, -1, 1.3))


def ua_g6():  # День міста
    night(), sky(NIGHT), ground('#a79db8')
    for i, (x, h, w, r) in enumerate(((-5.7, 1.2, '#e8c3a4', '#8a5a9e'), (-1.9, 1.45, '#f1dcb8', '#b84a34'), (1.9, 1.3, '#cfdcd4', '#2f7f86'), (5.7, 1.45, '#f3d9b0', '#c99a2e'))):
        with at(x, 3.4, 0, .98):
            house(w, r, h=h, lit=True, chim=False, rh=.8)
    firework(-4.6, 9, 3.75, 1.2, '#ffc24a', '#ff7a5a'), firework(.1, 10, 3.95, 1.3, '#ff7a5a', '#ffd98a'), firework(4.7, 9, 3.75, 1.2, '#7fd0e8', '#ffffff')
    garland(3.7, 1.0, ('#e0684c', '#ffc24a', '#2fb0b8'), sag=.5)
    crowd([(-3.9, -.3), (-2.5, -.6), (-1.0, -.3), (.6, -.6), (2.1, -.3), (3.6, -.6)], 3, [('up', 'down'), ('up', 'up'), ('down', 'up')], .95)


# ---- Острів Rollisle ----

def isle_1():  # Улов дня
    shoreline(1.6), sun(5, 11, 4.0, .8)
    with at(-4.9, 5, -.1, .9):
        boat('#a4482a')
    with at(-1.1, .4, .12, 1.4):
        stall('#12707a', goods='fish')
    person(1.75, .9, '#e2a83a', 3, '#1e1a18', 'short', 1.15, -12, ('hip', 'up'), hat='cap')
    with at(3.9, -.4, .15):
        box(0, 0, 0, 2.0, 1.3, .8, '#b98250', .05)
        for z in (.06, .44):
            box(0, -.67, z, 2.04, .06, .3, '#cf9a63', .02)
        for k in range(5):
            with at(-.62 + k * .32, -.1 + .1 * (k % 2), 1.0, .56, rz=70 + 12 * (k % 3), ry=-30):
                fish(('#5f9ea6', '#d98a6a', '#7583b8')[k % 3])
    with at(-4.4, -.9, .5, .8, ry=-6):
        fish('#d98a6a')


def isle_2():  # Кошик від рибалки
    shoreline(1.2), gull(-4.2, 4, 4.3, .3), sun(4.8, 11, 4.0, .8)
    with at(-.6, -.2, .12, 1.45):
        basket()
        for x, y, rz, c in ((-.45, -.1, 35, '#5f9ea6'), (.35, .1, -28, '#d98a6a'), (0, -.3, 5, '#7583b8')):
            with at(x, y, 1.0, .62, ry=58 + rz * .4, rz=rz):
                fish(c)
    with at(2.75, -.5, .15, 1.15, rx=-10, rz=-10, ry=7):
        paper(1.45, 1.75, 4)
    for x, y in ((-3.6, -.8), (4.6, .2)):  # shells
        for k in range(5):
            tube([(x, y - .05, .15), (x + .34 * math.sin(-1 + k * .5), y - .15, .2 + .34 * math.cos(-1 + k * .5))], .09, '#f1c4b8', taper=(.4, 1))


def isle_3():  # Бурштин після шторму
    shoreline(1.4, '#a9bcc6', '#4b8694'), cloud(-3.6, 9, 3.85, 1.5, '#8b98a3'), cloud(1.2, 10, 4.65, 1.3, '#a6b1ba'), sun(5.4, 11.3, 4.9, .7)
    gem(-.5, -.3, .05, 2.4), gem(2.4, -.5, .05, 1.5, '#d97a1c'), gem(-3.1, -.7, .05, 1.2, '#f0ab3c'), gem(3.9, .2, .05, .8), gem(1.1, -1.5, .05, .7, '#f0ab3c')
    tube([(-5.2, .5, .25), (-4.2, .2, .4), (-3.4, .5, .25)], .16, '#9c7a58', taper=(.6, 1, .5)), tube([(-4.4, .25, .4), (-4.1, .1, .9)], .09, '#9c7a58', taper=(1, .4))
    for k in range(4):
        tube([(4.6 + k * .16, -.9, .12), (4.75 + k * .2, -1.0, .45), (4.6 + k * .3, -1.05, .7)], .06, '#5f7f4e', taper=(1, .8, .2))


def isle_4():  # Чайка-злодійка
    shoreline(1.2), cloud(4.6, 9, 4.25, 1.0)
    gull(-.2, -.2, 2.75, 1.05)
    with at(-2.35, -.2, 2.6, .6, ry=12):  # the stolen sandwich
        ball(0, 0, .22, 1, '#d99a4a', s=(1.15, .7, .4)), ball(0, 0, -.28, 1, '#c98a3c', s=(1.15, .7, .3))
        box(0, 0, -.1, 2.2, 1.35, .14, '#f3c65e', .04), box(0, 0, .03, 2.35, 1.42, .1, '#7fae4a', .04)
    person(3.4, .1, '#c8553d', 1, '#4a2c1a', 'curly', 1.4, -28, ('up', 'up'))
    box(1.9, -1.2, .14, 2.3, 1.4, .05, '#2f7f86', .02), box(2.0, -1.2, .17, 1.0, .7, .1, CREAM, .04)


def isle_5():  # На мілині
    sky(DAY), sea(), sun(-4.8, 11, 3.8, .8), cloud(4, 10, 4.25, 1.1)
    mound(0, -.5, 5.2, .55, SAND), tube([(5.2 * math.cos(a), -.5 + 3.9 * math.sin(a), .02) for a in [math.pi + k * math.pi / 14 for k in range(15)]], .09, '#f4fbf8')
    with at(-.9, 0, .42, 1.02, ry=-19):
        boat('#a4482a')
    person(3.0, -.7, '#12707a', 0, '#6b4a2b', 'short', 1.25, -18, ('hip', 'up'), hat='straw', z=.4)
    with at(-3.6, -1.2, .4, ry=62):  # an oar
        rod((0, 0, -1.2), (0, 0, 1.2), .07, WOOD), ball(0, 0, 1.45, .4, WOOD, s=(.55, .2, 1))


def isle_6():  # Протікає дах
    light(sky='#cfdae2', sky_power=.75, sun=1.7, sun_col=(.95, .97, 1))
    sky(STORM), ground('#93a86c'), cloud(-4.4, 7, 4.5, 1.4, '#76838f'), cloud(5.0, 7, 4.6, 1.4, '#84919c')
    with at(-.2, 1.2, 0, 1.4):
        house('#f3e6cf', '#a4482a', shutters='#3b4a9e', h=1.65)
        for x, z, r in ((-.85, 2.3, .3), (.25, 2.05, .26), (1.0, 2.45, .2)):  # holes in the roof
            y = -1.5 + (z - 1.75) / 1.2 * 1.5 - .16
            ball(x, y, z, r, '#33241f', s=(1.2, .42, .9), rot=(38, 0, 0))
            for q in (-1, 1):
                box(x + q * r, y - .1, z - .1, .16, .1, .3, '#c96a48', .02, rot=(38, 0, q * 24))
    rain(-6, 6, .6, 5.2, 44, -1.6)
    for x, c in ((-2.6, '#7fa7c6'), (3.1, '#d99a2e')):
        with at(x, -1.0, 0, .85):
            bucket(c, '#a9d8e6')
    ball(.6, -1.9, 0, 1, '#9cc4d4', 'gloss', s=(1.8, .6, .05))


def pier(w=11, y=0, d=3.0, z=.75):
    for k in range(int(w / .5)):
        box(-w / 2 + (k + .5) * .5, y, z, .46, d, .16, ('#b98250', '#c99763', '#a8703f')[k % 3], .03)
    for x in [-w / 2 + .6 + k * 2.3 for k in range(int(w / 2.3) + 1)]:
        rod((x, y - d / 2 + .15, -1), (x, y - d / 2 + .15, z + .35), .17, '#7a5236')


def isle_7():  # Торги на молу
    sky(DAY), sea(), cloud(-4, 10, 4.45, 1.1), sun(5, 11, 4.0, .8)
    with at(4.9, 3.6, -.1, 1.0):
        boat('#a4482a')
    pier(16, 0, 3.4)
    with at(-1.0, .5, .9, .86):
        auction('#7a2f6b', '#c0602a', 'bun', 2)
    for (x, y), i in zip([(1.6, .5), (2.9, .8), (4.2, .5), (2.2, -.7), (3.6, -.8), (-3.0, .5), (-4.3, .7), (-3.6, -.8)], range(8)):
        with at(0, 0, .9):
            crowd([(x, y)], i * 2 + 1, [(('up', 'down'), ('down', 'down'), ('down', 'up'))[i % 3]], .9)


def isle_8():  # Сусіди з молотками
    sky(DAY), sea(y0=3), ground(GRASS, y1=4), cloud(-4, 10, 4.45, 1.0)
    with at(0, 1.8, 0, 1.35):
        framed_house('#b07a45')
    for x, c, sk, h, st, rz, side in ((-2.9, '#12707a', 0, '#7a3f22', 'bun', 16, 1), (2.9, '#7a2f6b', 3, '#1e1a18', 'short', -16, 0)):
        person(x, -.4, c, sk, h, st, 1.4, rz, ('hip', 'up') if side else ('up', 'hip'))
        q = 1 if side else -1
        with at(x + q * 1.05, -.95, 3.0, 1.7, ry=q * 20):
            hammer()
    with at(0, -1.0, 0, .9):
        planks(3, 2.4)
    bush(-5.3, 1, 1.2), tree(5.7, 2.5, 1.1)


def isle_9():  # Дельфіни штовхають човен
    sky(DAY), sea(), cloud(-4.6, 10, 4.25, 1.0), sun(5, 11, 4.0, .8), mound(-7, 11, 5, 1.8, '#9db86f')
    with at(1.7, .4, -.12, 1.15, ry=5):
        boat('#12707a')
    person(1.1, .4, '#e2a83a', 5, '#2b211d', 'curly', .95, 0, ('up', 'down'), z=.75)
    dolphin(-2.4, -.4, .85, 1.12, tilt=-6), dolphin(-3.9, 1.5, .9, .85, tilt=-14)
    for x, y in ((-3.7, -.7), (-1.0, -.7), (-4.9, 1.3)):
        for k in range(6):
            ball(x - .5 + k * .2, y - .15 + .1 * (k % 2), .06, .12 + .05 * (k % 3), '#f4fbf8', seg=12)


def isle_10():  # Запрошення
    sky(DAY), ground(GRASS), mound(5, 11, 9, 2.4, '#9db86f'), cloud(-4.6, 10, 4.25, 1.0)
    with at(3.0, 2.6, 0, 1.25):
        house(CREAM, '#a83a64', lit=True)
    garland(4.4, .8, ('#a83a64', GOLD, '#12707a'), .2, 7, .5, 9), tree(.2, 3.4, 1.0)
    with at(-1.9, -.7, .1, 1.7, rx=-8, rz=6, ry=-4):
        with at(.1, .16, .55, ry=5):
            box(0, 0, 0, 1.95, .06, 1.35, '#fffaf0', .03)
            with at(0, -.05, .98, .3):  # a cake on the card
                for z, w in ((-.5, 1.7), (0, 1.15)):
                    box(0, 0, z, w, .12, .5, '#a83a64' if z else '#e8b7c6', .06)
                rod((0, 0, .5), (0, 0, .8), .07, GOLD), ball(0, 0, .92, .12, '#f2934a')
        envelope(2.3, 1.4, '#a83a64')


def isle_11():  # Лист з дому
    dusk(), sky(DUSK), sea(y0=4, c='#6f9aa4'), ground('#b7b872', y1=5), sun(-1.4, 11, 2.6, .9, '#f2934a')
    with at(2.9, 2.3, 0, 1.4):
        house(CREAM, '#12707a', lit=True)
    tree(6, 3.4, 1.1), bush(.7, 1.8, 1.0)
    with at(-2.2, -.7, .08, 1.55, rx=-10, rz=8):
        with at(.05, .1, .62, ry=-4):
            box(0, 0, 0, 1.9, .06, 1.7, '#fffaf0', .03)
            with at(0, -.06, 1.0, .5):  # a drawn house
                slab([(-.6, -.5), (.6, -.5), (.6, .15), (0, .7), (-.6, .15)], .06, '#12707a'), box(0, -.04, -.5, .28, .06, .5, CREAM, .02)
        envelope(2.2, 1.2, '#c8553d')


def isle_12():  # Туман
    light(sky='#eef2f0', sky_power=.95, sun=1.3, sun_col=(1, 1, 1))
    sky('#dbe3e2'), sea(c='#93b4b8', foam=False), mound(.6, 2.6, 3.8, .9, '#a9b98e')
    with at(1.4, 2.6, .7, .92):
        lighthouse(3.0, '#c86a58')
    with at(-1.2, 2.3, .55, .62):
        house(CREAM, '#5a6aa8', lit=True)
    for x, y, z, s in ((-4.6, .8, .9, 1.7), (-.4, -.4, .35, 1.6), (4.3, .4, .8, 1.8), (2.2, -1.5, .1, 1.3), (-3.0, -1.6, .1, 1.4), (4.6, 5, 3.2, 1.2), (-4.8, 5, 3.4, 1.3), (-1.7, 1.2, 2.9, .75)):
        cloud(x, y, z, s, '#f6f8f6')


def isle_13():  # Повітряна куля
    sky(DAY), sea(), mound(-4.2, 8, 3.6, 1.0, GRASS), tree(-4.6, 7.4, .8, z=.8), tree(-3.2, 7.8, .6, z=.8)
    cloud(-4.4, 5, 3.9, .9), cloud(4.3, 6, 4.1, 1.1), cloud(4.2, 1, 1.2, .85)
    with at(.3, 0, .35, .92):
        balloon('#a83a64')
        person(0, 0, '#12707a', 0, '#4a2c1a', 'short', .62, 0, ('up', 'down'), z=.1)


def isle_14():  # Попутний вітер
    sky(DAY), sea(amp=.14), cloud(-4.8, 9, 4.15, 1.2), cloud(3.8, 10, 4.55, 1.0), gull(4.2, 2, 3.7, .32)
    with at(1.0, 0, -.12, 1.25, ry=7):
        boat('#3b4a9e', stripe=GOLD)
    person(.0, 0, '#c8553d', 1, '#2b211d', 'short', .95, 10, ('down', 'up'), z=.78)
    wind(-2.8, -.6, 3.3, .95), wind(-3.4, -.4, 1.75, .8)


def parasol(x, y, c='#a83a64', s=1.0):
    with at(x, y, 0, s):
        rod((0, 0, 0), (.25, 0, 3.0), .06, WOOD)
        for k in range(10):
            sheet([[(.25, 0, 3.2), (.25 + .85 * math.cos(a), .85 * math.sin(a), 2.95), (.25 + 1.65 * math.cos(a), 1.65 * math.sin(a), 2.35)]
                   for a in (k * math.tau / 10, (k + .5) * math.tau / 10, (k + 1) * math.tau / 10)], c if k % 2 else CREAM, .05)


def isle_g1():  # Туристичний сезон
    shoreline(2.2), sun(-4.8, 11, 3.8, .85), cloud(4.4, 10, 4.25, 1.0)
    with at(4.6, 6, -.1, .8):
        boat('#8a6200')
    parasol(-.3, .7, s=1.15), parasol(4.4, 1.2, '#12707a', .9)
    for x, c in ((-1.5, '#e2a83a'), (1.1, '#12707a')):  # loungers
        with at(x, -.1, .15):
            box(0, 0, .2, .95, 1.7, .12, c, .04), box(0, .95, .3, .95, .12, 1.0, c, .04, rot=(-28, 0, 0))
    person(2.8, -.6, '#a83a64', 1, '#2b211d', 'long', 1.25, -10, ('down', 'hip'), hat='straw')
    person(4.2, -.8, '#e2a83a', 4, '#6b4a2b', 'short', 1.2, -14, ('up', 'down'), hat='cap')
    person(-3.5, -.4, '#3b4a9e', 0, '#c0782f', 'bun', 1.25, 12, ('down', 'up'), hat=None)
    with at(-4.8, -.7, .12, .75, rz=8):
        suitcase('#a83a64')
    with at(-2.3, -1.4, .12, .6, rz=-8):
        suitcase('#12707a')


def isle_g2():  # Корабель з деревиною
    sky(DAY), sea(), cloud(-4.4, 10, 4.35, 1.1), sun(5, 11, 4.0, .8)
    with at(.3, .8, -.15, (1.75, 1.7, 1.25)):
        boat('#8a6200', mast=False, stripe=CREAM)
    with at(-.35, .8, .85, 1.12):
        logs(3, 3.2)
    for x in (-1.2, .6):
        ring(x, .75, 1.55, 1.0, .05, DARK, rot=(0, 90, 0), s=(1, 1.05, .9))
    with at(2.45, .8, 1.0):
        box(0, 0, 0, 1.1, 1.2, 1.25, CREAM, .08), box(0, 0, 1.25, 1.3, 1.4, .12, '#a4482a', .04), box(0, -.62, .55, .6, .06, .42, '#a9d0dc', .02, 'gloss')
        rod((.1, .2, 1.3), (.1, .2, 2.1), .17, '#a4482a')
    gull(-3.9, 2, 3.8, .32)


def isle_g3():  # Ремонт дамби
    sky(DAY), sea(z=1.35, y0=1.2), ground(GRASS, y1=1.4), cloud(4.6, 10, 4.45, 1.0)
    for r in range(6):
        for k in range(17):
            if r >= 4 and 6 <= k <= 9 or r == 3 and 7 <= k <= 8:
                continue
            box(-8 + k + (r % 2) * .5, 1.0 + r * .06, r * .42, .95, .9, .39, ('#b9ab97', '#a89a86', '#c7bba8')[(k * 2 + r) % 3], .09)
    person(-2.6, -.3, '#a4482a', 3, '#1e1a18', 'short', 1.3, 14, ('hip', 'fwd'), hat='helmet')
    with at(-1.9, -1.25, .95):
        box(0, 0, 0, .95, .6, .42, '#c7bba8', .09)
    person(1.0, -.1, '#12707a', 0, '#7a3f22', 'bun', 1.3, -12, ('fwd', 'fwd'))
    with at(.8, -1.2, 1.0, rz=-12):
        box(0, 0, 0, 1.05, .6, .45, '#c7bba8', .1)
    coins(3.5, -.6, 6, .5), coins(4.5, -.3, 4, .5), coin(3.0, -1.4, 0, .5)
    bush(-5.0, -.2, 1.0)


def sheaf(x, y, s=1.0):
    with at(x, y, 0, s):
        for k in range(26):
            a, q = k * 2.4, math.sqrt((k + .5) / 26)
            px, py = q * math.cos(a), q * math.sin(a) * .7
            tube([(px * .5, py * .5, 0), (px * .2, py * .2, 1.0), (px * .65, py * .65, 2.0)], .04, '#d9b04a')
            ball(px * .78, py * .78, 2.3, .13, '#eac25e', s=(.8, .8, 2.2), rot=(-py * 25, px * 25, 0), seg=12)
        ring(0, 0, 1.0, .28, .09, '#a4482a')


def pumpkin(x, y, s=1.0, c='#e0822e'):
    with at(x, y, 0, s):
        for k in range(9):
            a = k * math.tau / 9
            ball(.42 * math.cos(a), .42 * math.sin(a), .55, .5, c if k % 2 else shade(c, 1.06), s=(.85, .85, 1.05), seg=22)
        tube([(0, 0, .95), (.05, 0, 1.2), (.2, 0, 1.36)], .1, '#6f7f3e')


def isle_g4():  # Свято врожаю
    sky('#f4d9a4'), ground('#c9b46a'), mound(-5, 10, 8, 2.4, '#d9bd62'), mound(6, 11, 9, 2.8, '#b5b566')
    garland(4.9, 1.2, ('#a4482a', '#8a6200', '#12707a'), sag=.6)
    sheaf(-3.9, .5, 1.25), sheaf(4.4, .8, 1.15), sheaf(3.3, 2.0, 1.1)
    pumpkin(-2.0, -.7, 1.35), pumpkin(-.7, -1.35, .85, '#e8a33a'), pumpkin(-3.5, -1.4, .75, '#d9702a')
    with at(1.9, -.9, 0, .95):
        basket()
    for k, c in enumerate(('#d9534f', '#8fb04a', '#d9534f', '#7a2f6b', '#e8a33a', '#d9534f')):
        ball(1.9 + .5 * math.cos(k * 1.05), -.9 + .5 * math.sin(k * 1.05), .95, .32, c)
    person(-.2, .6, '#a83a64', 4, '#4a2c1a', 'long', 1.4, 0, ('up', 'up'), hat='straw')


def isle_g5():  # Штормове попередження
    light(sky='#c3cfd8', sky_power=.7, sun=1.6, sun_col=(.92, .95, 1))
    sky('#7d8f9b'), sea(y0=.5, c='#3f7585', foam=False, amp=.22), ground('#cdb98c', y1=1.6)
    cloud(-4.2, 6.6, 4.6, 1.5, '#5f6c78'), cloud(.2, 7.5, 4.8, 1.5, '#6d7a86'), cloud(5.4, 8, 4.7, 1.5, '#5f6c78')
    bolt(-4.6, 6.2, 4.3, 1.15), bolt(-.9, 7, 4.4, 1.0)
    for x, y, w, h in ((-5.2, 5.0, 2.6, 1.9), (-1.6, 5.6, 2.4, 1.6), (-3.2, 3.2, 2.6, 1.35), (.6, 4.0, 2.2, 1.0)):  # swell with foam on its crest
        ball(x, y, 0, 1, '#4a8898', 'gloss', s=(w, 1.0, h))
        tube([(x + w * math.sin(a) * .98, y - .32, h * math.cos(a) * .97) for a in (-.75, -.45, -.1, .25, .5)], .17, '#f2f9f8', taper=(.2, .8, 1.1, .8, .2))
    with at(2.6, .9, 0, 1.2):
        house('#f3e6cf', '#3b4a9e', lit=True)
    rod((-3.0, -.4, 0), (-3.0, -.4, 3.9), .08, WOOD)  # storm flag
    sheet([[(-2.95 + 1.5 * i / 10, -.4 + .16 * math.sin(i * .9), 2.75 + 1.0 * j - .02 * i) for j in (0, .5, 1)] for i in range(11)], '#d9443a', .06)
    box(-2.25, -.55, 3.05, .42, .1, .42, DARK, .02)
    rain(-6, 6, .5, 5.0, 34, -1.8)


def isle_g6():  # День острова
    night(), sky(NIGHT), sea(y0=3.2, c='#2f5578', foam=False), ground('#93a57c', y1=3.4)
    volcano(0, 7.5, 1.05)
    firework(-4.7, 9.5, 3.7, 1.2, '#ffc24a', '#ff8a5a'), firework(4.8, 9.5, 3.75, 1.2, '#ff7aa0', '#ffd98a')
    garland(3.5, 1.6, ('#12b0b8', '#ffb03a', '#e0609a'), sag=.45)
    for x in (-5.0, 5.0):
        rod((x, .2, 0), (x, .2, 2.4), .07, WOOD), ball(x, .2, 2.65, .36, '#ffcf6a', 'glow')
    crowd([(-3.5, -.3), (-2.1, -.6), (-.7, -.3), (.7, -.6), (2.1, -.3), (3.5, -.6)], 5, [('up', 'up'), ('up', 'down'), ('down', 'up')], .95)


SCENES = {'ua': {n[3:]: f for n, f in list(globals().items()) if n.startswith('ua_')},
          'island': {n[5:]: f for n, f in list(globals().items()) if n.startswith('isle_')}}


def scenes(skin_id):
    return SCENES[skin_id] if skin_id in SCENES else importlib.import_module(f'{skin_id}_art').CARDS


def render(skin_id, card, out, w, samples):
    import bpy
    reset(w, w * 9 // 16, samples)
    scenes(skin_id)[card]()
    if bpy.context.scene.world is None:
        light(sky_power=.8, sun=2.5)
    camera((0, -19, 5.6), (0, 0, 1.95), lens=59)
    shoot(f'{out}/{skin_id}-{card}.png')


if __name__ == '__main__':
    out, *rest = sys.argv[1:]
    opt = dict(a.split('=') for a in rest if '=' in a)
    want = [a for a in rest if '=' not in a] or list(SCENES)
    names = [n for a in want for n in ([a] if ':' in a else [f'{a}:{c}' for c in scenes(a)])]
    for n in names:
        try:
            render(*n.split(':'), out, int(opt.get('w', 960)), int(opt.get('samples', 48)))
        except Exception as e:
            sys.exit(f'{n}: {type(e).__name__}: {e}') if 'strict' in opt else print('ERROR', n, repr(e), e.__traceback__.tb_next and e.__traceback__.tb_next.tb_lineno)
