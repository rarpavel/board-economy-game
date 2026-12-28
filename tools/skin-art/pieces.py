"""The small things on the board in «Blender: глина»: pawns (#87, #211), dice materials (#211), corner signs (#86, #210), event and tax cells and the hub's boat and cloud (#82),
the fair in the middle of the Ukrainian board (#82) and the island's volcano and shell (#210). None of them is a token,
corner picture or card figure of a classic board game (D41).

    python3 pieces.py <png_dir> [pawns dice corners cells hub plaza volcano ornament | one name …] [k=1] [samples=64]

Pawns are rendered in near-white clay: the client multiplies them by the seat's or the pawn's colour. `k` scales the
frames. export_pictures.py puts the volcano and the shell into the island's pack.

    python3 pieces.py <png_dir> <skin> [k=1] [samples=64]

A later skin keeps its own pieces in <skin>_art.py: CORNERS, CELLS, CENTRE and ORNAMENT, drawn in the same frames and named
<skin>-corner-start.png, <skin>-cell-event.png, <skin>-centre.png, <skin>-ornament.png.
"""
import importlib
import math
import os
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from clay import (CREAM, GOLD, WOOD, at, ball, box, camera, circle_pts, lathe, light, reset, ring, rod, shade, sheet, shoot,  # noqa: E402
                  slab, tube)
from props import boat, bush, cloud, coin, coins, envelope, logs, paper, stall  # noqa: E402

N, M, D = '#f6f6f6', '#cfcfcf', '#8f8f8f'  # light, mid and dark of a pawn before its colour


# ---- pawns: one unit = the board's pawn unit `s`; feet at the origin, about 16 units tall ----

def base():
    lathe([(0, 0), (4.9, 0), (5.0, .5), (4.6, 1.0), (0, 1.1)], N, sub=1)


def pawn():
    lathe([(0, .9), (3.4, .9), (3.3, 2.2), (2.5, 6.0), (1.7, 9.4), (0, 9.8)], N, sub=1)
    ring(0, 0, 9.6, 1.7, .55, M), ball(0, 0, 13.2, 3.2, N)


def jug():
    lathe([(0, .9), (2.6, .9), (4.2, 3.2), (4.5, 5.8), (3.4, 8.6), (2.0, 10.4), (1.9, 12.6), (2.7, 14.2), (2.2, 14.3), (1.4, 12.8)], N, sub=1)
    ring(0, 0, 7.4, 4.15, .28, D), ring(0, 0, 4.3, 4.55, .28, D)
    for k in range(9):
        a = math.radians(200 + k * 17.5)
        ball(4.55 * math.cos(a), 4.55 * math.sin(a), 5.9, .42, D, seg=16)
    tube([(2.2, 0, 13.4), (4.6, 0, 13.2), (5.4, 0, 10.6), (4.0, 0, 7.8)], .62, N)


def lantern():
    lathe([(0, .9), (3.7, .9), (3.7, 2.0), (3.0, 2.4), (0, 2.4)], N, sub=1)
    lathe([(0, 2.4), (2.4, 2.4), (2.6, 6), (2.3, 9.4), (0, 9.4)], '#ffffff', 'glow')
    for k in range(6):
        a = math.radians(30 + 60 * k)
        rod((3 * math.cos(a), 3 * math.sin(a), 2), (3 * math.cos(a), 3 * math.sin(a), 9.8), .38, D)
    lathe([(0, 12.8), (1.0, 12.6), (3.9, 10.2), (3.9, 9.5), (0, 9.5)], N, sub=1)
    tube([(1.5 * math.cos(math.radians(a)), 0, 13.7 + 1.5 * math.sin(math.radians(a))) for a in range(0, 360, 30)], .36, M, closed=True)


def sails(z, y, r, w=1.5, turn=45):
    for k in range(4):
        with at(0, y, z, ry=turn + 90 * k):
            rod((0, 0, 0), (0, 0, r), .28, D)
            box(.75 * w / 1.5, 0, 1.6, w, .22, r - 1.7, N, .08)
            for j in range(3):
                box(.75 * w / 1.5, -.16, 2.3 + j * (r - 2.4) / 3, w, .1, .22, D, .02)
    ball(0, y - .2, z, .85, M)


def windmill():
    lathe([(0, .9), (3.6, .9), (2.3, 10.2), (0, 10.4)], N, seg=8)
    lathe([(0, 13), (1.4, 12.4), (2.7, 10.2), (0, 10.2)], M, sub=1)
    box(0, -3.3, 1.0, 1.7, .6, 2.8, D, .1), box(0, -2.75, 6.0, 1.2, .5, 1.3, D, .1)
    sails(10.6, -3.4, 6.0)


def turtle():
    with at(-.5, 0, .9, .9, rz=-28):
        for x, y in ((2.6, -2.7), (-2.6, -2.7), (2.6, 2.7), (-2.6, 2.7)):
            ball(x, y, 1.3, 1.2, N, s=(1.1, 1, .8))
        lathe([(0, 1.6), (4.6, 1.6), (4.9, 2.4), (4.1, 4.9), (2.2, 6.6), (0, 7.0)], M, sub=1)
        ring(0, 0, 2.2, 4.8, .5, N)
        for x, y, z, r in ((0, 0, 6.9, 1.35), (2.5, -.6, 5.8, 1.0), (.6, -2.6, 5.7, 1.05), (-2.1, -1.7, 5.7, 1.0), (-2.2, 1.6, 5.7, 1.0), (.9, 2.6, 5.7, 1.0),
                           (3.5, -2.4, 4.0, .8), (-.6, -4.0, 4.0, .85), (-3.7, -2.2, 3.9, .8)):
            ball(x, y, z, r, N, s=(1, 1, .5), seg=20)
        rod((4.2, 0, 2.6), (6.0, 0, 4.4), 1.05, N), ball(6.5, 0, 5.2, 1.75, N)
        for sy in (-1, 1):
            ball(7.4, sy * 1.15, 5.7, .36, '#2a2a2a', 'gloss', seg=16)


def basket():
    lathe([(0, .9), (3.0, .9), (4.3, 6.2), (3.7, 6.2), (2.6, 1.6)], M, sub=0)
    for k in range(5):
        r = 3.15 + k * .3
        for j in range(16):
            a = 2 * math.pi * (j + .5 * (k % 2)) / 16
            ball(r * math.cos(a), r * math.sin(a), 1.6 + k * 1.05, .68, N, s=(1, 1, .72), seg=14)
    ring(0, 0, 6.5, 4.4, .55, N)
    for x, y, r in ((-1.7, -1, 1.8), (1.6, -1.2, 1.7), (0, 1.5, 1.9), (-.1, -1.6, 1.5)):
        ball(x, y, 6.9, r, M, seg=24)
    tube([(4.3 * math.cos(math.radians(a)), 0, 6.5 + 7.2 * math.sin(math.radians(a))) for a in range(0, 181, 20)], .55, N)


def lighthouse():
    lathe([(0, .9), (3.4, .9), (3.4, 1.7), (2.9, 1.8), (1.9, 10.4), (0, 10.4)], N)
    for a, b in ((3.4, 5.3), (7.4, 9.2)):
        r = lambda z: 2.98 - (z - 1.8) * 1.0 / 8.6
        lathe([(r(a), a), (r(a) + .12, a), (r(b) + .12, b), (r(b), b)], D)
    lathe([(0, 10.4), (2.7, 10.4), (2.7, 11.1), (0, 11.1)], N), ring(0, 0, 11.9, 2.5, .14, D)
    lathe([(0, 11), (1.45, 11), (1.45, 13.4), (0, 13.4)], '#ffffff', 'glow')
    lathe([(0, 15.8), (.4, 15.4), (2.2, 13.4), (0, 13.4)], D, sub=1), ball(0, 0, 15.9, .5, N)
    box(0, -3.0, 1.6, 1.3, .5, 1.9, D, .1)


def water_tower():
    for sx in (-1, 1):
        for sy in (-1, 1):
            rod((sx * 3.0, sy * 2.2, .9), (sx * 2.0, sy * 1.6, 8.4), .5, N)
        rod((sx * 2.9, -2.1, 1.8), (-sx * 2.1, -1.7, 7.6), .26, D)
    lathe([(0, 7.8), (3.9, 7.8), (4.1, 8.4), (4.1, 13.0), (0, 13.0)], N)
    for z in (9.0, 12.2):
        ring(0, 0, z, 4.12, .26, D)
    lathe([(0, 16.6), (.5, 16.2), (4.7, 13.4), (4.6, 12.9), (0, 12.9)], M, sub=1), ball(0, 0, 16.7, .55, N)
    rod((0, 0, 1), (0, 0, 8), .55, M)


def bell_tower():
    box(0, 0, .9, 5.8, 5.4, 6.4, N, .25), box(0, 0, 7.2, 6.5, 6.1, .8, M, .15)
    for sx in (-1, 1):
        for sy in (-1, 1):
            box(sx * 2.15, sy * 2.0, 8, 1.15, 1.15, 3.9, N, .1)
    box(0, 0, 11.7, 6.3, 5.9, .7, N, .15)
    lathe([(0, 9.2), (1.5, 9.1), (1.25, 10.2), (.8, 11.3), (0, 11.6)], D, sub=1), ball(0, 0, 9.0, .42, D)
    lathe([(0, 16.6), (4.5, 12.4), (0, 12.4)], M, seg=4, a0=45, a1=405), ball(0, 0, 16.6, .6, N)
    box(0, -2.75, .9, 1.8, .4, 2.9, D, .15)


def watermill():
    with at(-.7, 0, 0, (.92, .92, 1)):
        box(0, .2, .9, 5.6, 5.2, 6.0, N, .2)
        slab([(-3.5, 6.7), (3.5, 6.7), (0, 11.6)], 6.4, M, bevel=.2)
        box(-.6, -2.5, .9, 1.5, .4, 2.7, D, .1), box(-.4, -3.1, 7.4, 1.2, .4, 1.3, D, .1)
        box(-1.9, 1, 8.4, 1.1, 1.1, 3.4, N, .1)
    with at(2.9, -1.9, 4.3, .86, rz=-24):
        for y in (-.55, .55):
            ring(0, y, 0, 3.3, .36, N, rot=(90, 0, 0))
        for k in range(8):
            a = math.radians(45 * k)
            rod((0, 0, 0), (3.3 * math.cos(a), 0, 3.3 * math.sin(a)), .24, D)
            with at(3.35 * math.cos(a), 0, 3.35 * math.sin(a), ry=-math.degrees(a)):
                box(0, 0, -.5, .3, 1.7, 1.0, M, .05)
        rod((0, -1.0, 0), (0, 2, 0), .55, D)


def observatory():
    lathe([(0, .9), (4.2, .9), (4.2, 6.2), (0, 6.2)], N), ring(0, 0, 6.3, 4.25, .42, D)
    lathe([(4.1 * math.sin(math.radians(a)), 6.4 + 4.1 * math.cos(math.radians(a))) for a in range(0, 91, 10)], N)
    with at(0, 0, 6.6, rz=20):
        sheet([[(x, -4.22 * math.cos(math.radians(a)), 4.22 * math.sin(math.radians(a))) for x in (-.95, .95)] for a in range(8, 100, 8)], '#3a3a3a', .1)
        rod((0, -1.2, 2.0), (0, -6.0, 5.6), 1.0, M, 1.2), rod((0, -5.8, 5.45), (0, -6.4, 5.9), 1.42, N)
    box(0, -4.1, .9, 1.7, .6, 2.9, D, .15)
    for sx in (-1, 1):
        ball(sx * 2.5, -3.35, 4.1, .7, D, s=(1, .35, 1), rot=(0, 0, sx * 36))


PAWNS = {'base': base, 'pawn': pawn, 'jug': jug, 'lantern': lantern, 'windmill': windmill, 'turtle': turtle, 'basket': basket,
         'lighthouse': lighthouse, 'water-tower': water_tower, 'bell-tower': bell_tower, 'mill': watermill, 'observatory': observatory}


# ---- dice: a face seen from above, without its pips ----

def die(face, kind='clay'):
    box(0, 0, -1, 2, 2, 2, face, .3, kind)


def die_base():
    die('#fbf6ec')


def die_ceramic():
    die('#f6eddb', 'gloss')
    for a in range(4):  # a painted line and leaves along the rim, clear of the pips
        with at(0, 0, 1.0, rz=90 * a):
            tube([(-.6, -.83, 0), (0, -.86, 0), (.6, -.83, 0)], .026, '#6f94c4', 'gloss')
            for x in (-.42, -.14, .14, .42):
                ball(x, -.79, 0, .055, '#6f94c4', 'gloss', s=(1.2, .7, .3), rot=(0, 0, 40), seg=14)
            ball(-.72, -.72, -.02, .085, '#d98a4a', 'gloss', s=(1, 1, .4), seg=16)


def die_oak():
    die('#b98048')
    for k in range(9):  # the grain
        y = -.8 + k * .2
        tube([(x, y + .05 * math.sin(2.1 * x + k * 1.7) + (.07 * math.exp(-6 * (x - .3) ** 2) if k in (3, 4) else 0), 1.0) for x in [-.84 + .21 * i for i in range(9)]],
             .016 + .008 * (k % 3), '#9a6635', taper=[.3, .8, 1, .7, 1, .8, 1, .7, .3])


def die_glass():
    die('#a5d8da', 'gloss')
    for x, y, r in ((-.5, .22, .1), (.24, -.5, .075), (.52, .44, .06), (-.2, -.25, .05), (.1, .3, .045)):  # bubbles
        ring(x, y, 1.0, r, .016, '#dff3f3', 'gloss')
    tube([(-.74, .3, 1.0), (-.72, .62, 1.0), (-.6, .73, 1.0), (-.2, .75, 1.0)], .05, '#e9f8f8', 'gloss', taper=(.3, 1, 1, .3))


DICE = {'base': die_base, 'painted-ceramic': die_ceramic, 'oak': die_oak, 'river-glass': die_glass}


# ---- corner signs: a small still life on a round plaque of the corner's colour, 10 units wide ----

def plaque(col):
    lathe([(0, 0), (4.6, 0), (4.8, .3), (4.8, .9), (4.4, 1.25), (0, 1.25)], col, sub=1)
    ring(0, 0, 1.2, 4.2, .16, shade(col, 1.25))


def ua_start():  # Роздоріжжя: a signpost with arms to three roads
    plaque('#c0502f')
    rod((0, 0, 1), (0, 0, 9.4), .42, WOOD), ball(0, 0, 9.6, .6, WOOD)
    for z, sx, w, c in ((7.7, 1, 4.4, CREAM), (5.9, -1, 4.2, '#f0c36a'), (4.2, 1, 3.6, '#a9cfc6')):
        with at(sx * .2, -.55, z, rz=sx * -8):
            slab([(-sx * .9, -.65), (sx * (w - 1), -.65), (sx * w, 0), (sx * (w - 1), .65), (-sx * .9, .65)], .4, c, bevel=.08)
            tube([(-sx * .2, -.28, .02), (sx * (w - 1.3), -.28, .02)], .1, shade(c, .6))
    for x, y, r in ((-2.4, -1.4, .75), (-1.4, -2.2, .5), (2.2, -1.7, .6)):
        ball(x, y, 1.5, r, '#b9b2a6', s=(1.1, 1, .8), seg=20)
    with at(2.6, 1.2, 1.2, .9):
        bush(0, 0)


def ua_jail():  # Карантин документів: folders tied with a ribbon, waiting for a stamp
    plaque('#4a4f57')
    for k, c in enumerate(('#e8c48a', '#7fb0b8', '#f1dcb8', '#d98a6a', '#e8c48a')):
        with at(-.5 + .18 * (-1) ** k, .3, 1.25 + k * .95, rz=-14 + 9 * (k % 3)):
            box(0, 0, 0, 5.6, 4.0, .72, c, .12), box(.12, -.12, .16, 5.6, 4.0, .36, '#fffaf0', .04)
    with at(-.5, .3, 1.3, rz=-8):
        box(0, 0, -.02, .5, 4.5, 4.85, '#b23a2e', .08), ball(0, -.6, 5.0, .55, '#b23a2e', s=(1, 1, .5))
        for sx in (-1, 1):
            tube([(0, -.6, 5.0), (sx * 1.1, -.9, 5.7), (sx * 1.5, -.5, 5.1), (0, -.5, 5.0)], .2, '#b23a2e')
    with at(3.2, -2.0, 1.25):  # the stamp
        rod((0, 0, 0), (0, 0, .8), .95, '#7a4a2a', bevel=.1), rod((0, 0, .8), (0, 0, 2.3), .32, WOOD), ball(0, 0, 2.7, .72, WOOD)


def ua_fair():  # Ярмарок: a striped stall
    plaque('#a8701a')
    with at(0, .2, 1.2, 2.45):
        stall('#c8553d', w=2.6)


def ua_go():  # Виклик до податкової: a letter that calls you in
    plaque('#23787a')
    with at(0, .3, 1.1, 2.6, ry=-4, rx=-6):
        with at(0, .12, .5):
            paper(1.8, 1.75, 4)
        envelope(2.4, 1.5, '#c0402e')
    with at(3.1, -2.2, 1.25, .8):
        coins(0, 0, 3)


def isle_start():  # Причал: a landing stage with a bollard and a lamp
    plaque('#c0502f')
    lathe([(0, 1.2), (4.0, 1.2), (4.0, 1.34), (0, 1.34)], '#5f9ea6', 'gloss')
    for x in (-2.6, 2.6):
        for y in (-1.7, 1.7):
            rod((x, y, 1), (x, y, 3.6 if y < 0 else 3.1), .36, '#7a5236')
    for k in range(7):
        box(-3 + k, 0, 2.4, .9, 4.4, .42, '#c08a58' if k % 2 else '#b47d4c', .08)
    rod((-1.2, -.6, 2.8), (-1.2, -.6, 4.2), .62, '#4a4f57', .5), ball(-1.2, -.6, 4.35, .8, '#4a4f57', s=(1, 1, .55))
    ring(-1.2, -.6, 3.3, .8, .2, CREAM), ring(-1.2, -.6, 3.65, .78, .2, CREAM)
    rod((1.7, .6, 2.8), (1.7, .6, 7.6), .26, '#7a5236'), rod((1.7, .6, 7.4), (.3, .1, 7.4), .2, '#7a5236')
    ball(.3, .1, 6.5, .72, '#ffd98a', 'glow'), lathe([(0, 7.5), (.95, 7.0), (0, 7.0)], '#c0502f', pos=(.3, .1, 0))


def isle_jail():  # Штиль: a boat with a slack sail on a flat sea
    plaque('#4a4f57')
    lathe([(0, 1.2), (4.0, 1.2), (4.0, 1.36), (0, 1.36)], '#7fb3ba', 'gloss')
    for r in (3.1, 3.7):
        ring(.1, -.1, 1.36, r, .06, '#cfe6e6')
    with at(-.1, .2, 1.3, 1.72, rz=-12):
        boat('#a4482a')


def isle_fair():  # Лісопилка: logs and a round saw on its bench
    plaque('#a8701a')
    box(.3, .6, 1.2, 6.4, 2.6, 2.0, '#b47d4c', .15), box(.3, .6, 3.1, 6.8, 3.0, .4, '#d3a06c', .1)
    with at(.5, .1, 4.0):
        pts = []
        for k in range(18):
            a = 2 * math.pi * k / 18
            pts += [(2.3 * math.cos(a), 2.3 * math.sin(a)), (2.75 * math.cos(a + .2), 2.75 * math.sin(a + .2))]
        slab(pts, .22, '#c9ced2', 'metal', bevel=.03), rod((0, -.4, 0), (0, .4, 0), .55, '#c0502f')
    box(.3, -1.0, 1.9, 6.9, .5, 1.5, '#94623a', .1)
    with at(-.2, -2.6, 1.3, 1.15):
        logs(2, 4.4, .55)


def isle_go():  # Зворотна течія: an eddy that turns you back
    plaque('#23787a')
    lathe([(0, 1.0), (.8, 1.1), (2.4, 1.6), (4.1, 1.75), (4.1, 1.2), (0, 1.0)], '#4f98a4', 'gloss', sub=1)
    tube([((.35 + .29 * a) * math.cos(a), (.35 + .29 * a) * math.sin(a), 1.35 + .045 * a) for a in [i * .45 for i in range(27)]], .3, '#f2f9f8', taper=[.3 + min(.7, i * .05) for i in range(27)])
    arc = [(3.0 * math.cos(math.radians(a)), .5, 3.0 + 3.0 * math.sin(math.radians(a))) for a in range(5, 181, 16)]
    tube(arc, .55, '#f0c36a')
    with at(-3.0, .5, 3.0):
        slab([(-1.45, .3), (1.45, .3), (0, -1.75)], .9, '#f0c36a', bevel=.15)


CORNERS = {'ua': {'start': ua_start, 'jail': ua_jail, 'fair': ua_fair, 'goToJail': ua_go},
           'island': {'start': isle_start, 'jail': isle_jail, 'fair': isle_fair, 'goToJail': isle_go}}


# ---- event and tax cells (#82): one bold thing each, no plaque, so they stay below the corners ----

def bubble(x, y, z, w, h, col, dots, tail):
    """A speech bubble in clay, its front to the camera; (x, z) is its middle."""
    with at(x, y, z):
        n, pts = 28, []
        for k in range(n):  # a rounded box
            a = 2 * math.pi * k / n
            c, q = math.cos(a), math.sin(a)
            pts.append((w / 2 * math.copysign(abs(c) ** .55, c), h / 2 * math.copysign(abs(q) ** .55, q)))
        slab(pts, 1.5, col, bevel=.3)
        rod((tail * 1.2, 0, -h / 2 + 1.0), (tail * 2.3, 0, -h / 2 - 1.4), .95, col, .12)
        for k in range(3):
            ball((k - 1) * w * .24, -.85, 0, .62, dots, s=(1, .5, 1), seg=20)


def ua_event():  # Чутки з базару: two voices at once
    bubble(1.7, 1.6, 5.3, 7.0, 4.6, '#e9a53a', '#7a4a12', 1), bubble(-1.2, -1.2, 3.0, 7.4, 4.8, '#fff6e4', '#b4482c', -1)


def ua_tax():  # Комуналка: a bill under a dripping tap's money
    with at(-1.0, .6, 0, rz=-6):
        box(0, 0, 0, 6.2, .5, 8.8, '#fffaf0', .12), box(0, -.3, 7.0, 6.2, .3, 1.8, '#b4482c', .08)
        for k, w in enumerate((4.4, 4.4, 2.8)):
            box(-(4.4 - w) / 2, -.34, 5.3 - k * 1.35, w, .2, .55, '#8a7a66', .05)
    with at(2.7, -1.6, 0, 1.0):
        coins(0, 0, 5, 2.1)
    with at(-2.6, -2.4, 0):
        coins(0, 0, 2, 1.7)


def isle_event():  # Пляшка з запискою: a bottle in the sand
    lathe([(0, 0), (4.6, 0), (3.6, .7), (0, 1.0)], '#ecd3a0', s=(1.05, .8, 1), sub=1)
    with at(-2.6, -.3, 2.4, 1.0, ry=62):
        lathe([(0, -1.2), (1.9, -1.2), (2.1, -.8), (2.1, 3.4), (1.6, 4.6), (.8, 5.4), (.8, 7.0), (0, 7.0)], '#3f9a86', 'gloss', sub=1)
        rod((0, 0, 6.8), (0, 0, 8.2), .78, '#b98a4e', bevel=.1)
        with at(0, -1.75, .1):  # the note, drawn on the glass so that it reads
            box(0, 0, 0, 2.2, .7, 3.0, '#fffaf0', .25), box(0, -.32, 1.2, 2.3, .3, .55, '#c0402e', .08)


def isle_tax():  # Портовий збір, Штормовий фонд: a sea chest that takes the money
    box(0, .4, 0, 7.6, 4.6, 3.4, '#a4682f', .25), box(0, .4, 3.0, 7.8, 4.8, .7, '#7a4a22', .12)
    with at(0, 2.6, 3.7, rx=-62):  # the open lid
        box(0, -2.2, 0, 7.6, 4.4, 1.3, '#a4682f', .4)
        for x in (-2.5, 2.5):
            box(x, -2.2, -.1, .8, 4.6, 1.5, '#4a4f57', .1)
    for x in (-2.5, 2.5):
        box(x, .4, -.05, .8, 4.8, 3.5, '#4a4f57', .1)
    box(0, -2.05, 1.7, 1.6, .5, 1.7, '#e9b23c', .15, 'metal')
    lathe([(0, 5.2), (1.8, 4.9), (3.3, 3.6), (0, 3.4)], GOLD, 'metal', s=(1.05, .62, 1), pos=(0, .4, 0), sub=1)
    for x, y, z, r in ((-1.9, -.7, 4.0, 1.0), (.2, -1.0, 4.5, 1.1), (2.0, -.5, 4.0, 1.0), (-.8, .3, 5.1, 1.0), (1.1, .4, 5.0, 1.0)):
        with at(x, y, z, rx=28, ry=x * 9):
            coin(0, 0, 0, r)
    with at(3.6, -3.0, 0):
        coins(0, 0, 2, 1.4)


CELLS = {'ua': {'event': ua_event, 'tax': ua_tax}, 'island': {'event': isle_event, 'tax': isle_tax}}


# ---- the hub's sea (#82): a sailing boat and a cloud over the water around the still ----

HUB = {'boat': lambda: boat('#b4482c', CREAM), 'cloud': lambda: cloud(0, 0, 0, 1)}


# ---- centre pieces ----

def tent(x, y, c, s=1.0):
    with at(x, y, 0, s):
        lathe([(0, 0), (7.6, 0), (7.6, 5.2), (0, 5.2)], CREAM, seg=8)
        for k in range(8):
            a = math.radians(22.5 + 45 * k)
            b = math.radians(67.5 + 45 * k)
            col = c if k % 2 else CREAM
            sheet([[(9 * math.cos(q) * r, 9 * math.sin(q) * r, z) for q in (a, (a + b) / 2, b)] for r, z in ((1.0, 4.9), (.45, 9.4), (.04, 13.4))], col, .5)
        box(0, -7.0, 0, 3.4, .8, 4.2, shade(c, .6), .2)
        rod((0, 0, 13), (0, 0, 17), .28, WOOD), slab([(0, 14.6), (3.4, 15.7), (0, 16.8)], .3, c)


def plaza():  # the fair: a well between three tents on a round table (the board's flat drawing in clay)
    lathe([(0, -2.6), (44.6, -2.6), (46, -2.0), (46, -.6), (45.2, 0), (0, 0)], '#dfc697', sub=1)
    ring(0, 0, -1.5, 45.6, 1.0, '#c99a6a')
    ring(0, 0, .05, 40, .45, '#c9ab74')
    tent(-25, 13, '#e0a23a', 1.12), tent(25, 14, '#c0502f', 1.12), tent(3, -25, '#23787a', 1.0)
    for k in range(12):  # the well
        a = 2 * math.pi * k / 12
        for j in range(2):
            with at(6.4 * math.cos(a + j * .26), 6.4 * math.sin(a + j * .26), j * 2.1, rz=math.degrees(a + j * .26)):
                box(0, 0, 0, 2.2, 3.2, 2.0, '#b9b2a6' if (k + j) % 2 else '#cdc6b8', .35)
    lathe([(0, 2.4), (5.4, 2.4)], '#4f8f9c', 'gloss')
    for sx in (-1, 1):
        rod((sx * 6.2, 0, 3), (sx * 6.2, 0, 13), .7, WOOD)
    rod((-6.4, 0, 10), (6.4, 0, 10), .55, WOOD), rod((0, 0, 10), (0, 0, 6.4), .18, CREAM), rod((0, 0, 4.6), (0, 0, 6.6), 1.3, '#a8703f', 1.6)
    for sy in (-1, 1):
        sheet([[(x, sy * y, z) for x in (-9, 0, 9)] for y, z in ((5.6, 11.6), (2.8, 14.4), (0, 17))], '#c0502f', 1.0)
    for x, y, c in ((-9, -13, '#d9534f'), (-12.5, -11, '#8fb04a'), (17, -6, GOLD), (20.5, -7.6, '#d9534f'), (-31, -12, '#8fb04a'), (31, -14, GOLD)):  # crates of goods
        with at(x, y, 0, rz=x):
            box(0, 0, 0, 3.4, 3.0, 2.0, '#b98a4e', .2)
            for i in range(4):
                ball(-.8 + 1.6 * (i % 2), -.7 + 1.4 * (i // 2), 2.4, .95, c, seg=18)
    for k in range(9):  # bunting between the tents
        t = k / 8
        x, z = -24 + 48 * t, 18.2 - 6.5 * math.sin(math.pi * t)
        if k < 8:
            t2 = (k + 1) / 8
            rod((x, 8, z), (-24 + 48 * t2, 8, 18.2 - 6.5 * math.sin(math.pi * t2)), .16, WOOD)
        if 0 < k < 8:
            slab([(x - 1.2, z), (x + 1.2, z), (x, z - 2.5)], .25, ('#c0502f', GOLD, '#23787a')[k % 3], bevel=.02)


def volcano():  # the island's middle: 1 unit = 20 px of the pack's 260 x 200 frame
    ground = [(4.75, 0), (4.5, .25), (3.7, .62), (2.6, 1.5)]
    lathe([(0, 0)] + ground + [(0, 2.0)], '#7fa060', sub=1)
    lathe([(3.5, .4), (2.6, 1.55), (1.95, 2.8), (1.5, 4.1), (1.42, 4.7), (1.28, 4.78), (1.08, 4.55), (0, 4.3)], '#7d6a5f', sub=1)
    for k in range(11):  # ridges
        a = 2 * math.pi * k / 11 + .2
        c, q = math.cos(a), math.sin(a)
        tube([(1.5 * c, 1.5 * q, 4.45), (1.95 * c, 1.95 * q, 2.95), (2.75 * c, 2.75 * q, 1.5), (3.35 * c, 3.35 * q, .8)], .2, '#6c5b52', taper=(.4, .9, 1.2, .6))
    lathe([(0, 4.5), (1.16, 4.56)], '#f7832c', 'amber')
    for a, l in ((-84, 2.5), (-58, 1.4), (-112, 1.6), (-150, 1.0)):
        c, q = math.cos(math.radians(a)), math.sin(math.radians(a))
        pts = [(1.1, 4.62), (1.42, 4.82), (1.62, 4.2)] + [(1.62 + .3 * i, 4.2 - i * .95) for i in (1, 2) if i <= l]
        tube([(r * c, r * q, z) for r, z in pts], .24, '#f27022', 'amber', taper=[.7, 1, 1.05, .9, .8][:len(pts)])
    for a, r, s in ((200, 3.9, .5), (228, 4.1, .38), (318, 3.95, .48), (345, 4.1, .36), (262, 4.35, .3), (285, 4.3, .36)):  # palms' green at the foot
        x, y = r * math.cos(math.radians(a)), r * math.sin(math.radians(a))
        rod((x, y, .2), (x, y, .5 + s), .07, WOOD), ball(x, y, .55 + s, s, '#5f8a48'), ball(x + .2 * s, y - .3 * s, .8 + s * 1.2, s * .7, '#6f9a52')
    for x, z, r in ((-.25, 5.6, .38), (.2, 6.1, .46), (-.1, 6.7, .34)):
        ball(x, .3, z, r, '#f4efe6')


def ornament():  # two crests and a shell in the water around the island; 1 unit = 10 px of the 120 x 60 frame
    for x0, z0, w, r in ((-5.4, -.4, 3.05, .26), (-4.0, -1.8, 2.2, .2)):
        tube([(x0 + w * t / 6, 0, z0 + .75 * math.sin(math.pi * t / 6)) for t in range(0, 19)], r, '#eaf4f2', taper=[.4] + [1] * 17 + [.4])
    with at(4.4, 0, 1.0):
        n = 34
        tube([((.12 + .052 * i) * .52 * math.cos(i * .42), -.02 * (n - i), (.12 + .052 * i) * .52 * math.sin(i * .42)) for i in range(n)], .3,
             '#f3dcc0', taper=[.35 + .034 * i for i in range(n)])
        tube([((.12 + .052 * i) * .52 * math.cos(i * .42), -.02 * (n - i) - .22 - .008 * i, (.12 + .052 * i) * .52 * math.sin(i * .42)) for i in range(2, n)], .07, '#c98a66')


def frame(w, h, px, cx, cz, elev, k, samples):
    """An orthographic view with (0, 0, 0) at (cx, cz) units right of and above the frame's centre; `px` per unit."""
    reset(round(w * px * k), round(h * px * k), samples)
    import bpy
    bpy.context.scene.render.film_transparent = True
    e = math.radians(elev)
    up = (0, math.sin(e), math.cos(e))
    t = [-cx, -cz * up[1], -cz * up[2]]
    camera((t[0], t[1] - 100 * math.cos(e), t[2] + 100 * math.sin(e)), t, ortho=max(w, h))


def render(kind, name, out, k, samples):
    if kind == 'pawns':
        frame(16, 24, 10, 0, -8.6, 30, k, samples), light('#ffffff', .46, 2.25, (1, 1, 1)), PAWNS[name]()
    elif kind == 'dice':
        frame(2.1, 2.1, 90, 0, 0, 89.9, k, samples), light('#ffffff', .5, 1.75, (1, .98, .95), frm=(-.9, .9, 1.2)), DICE[name]()
    elif kind == 'corners':
        skin, corner = name.split('-')
        frame(11.5, 12, 24, 0, -3.1, 32, k, samples), light(), CORNERS[skin][corner]()
    elif kind == 'cells':
        skin, cell = name.split('-')
        frame(11.5, 12, 24, 0, -3.6, 32, k, samples), light(), CELLS[skin][cell]()
    elif kind == 'hub':
        w, h, cz = (4.6, 5.0, -1.85) if name == 'boat' else (4.4, 2.4, 0)
        frame(w, h, 60, 0, cz, 24, k, samples), light(), HUB[name]()
    elif kind == 'plaza':
        frame(96, 62, 10, 0, -4.5, 31.4, k, samples), light(), plaza()
    elif kind == 'volcano':
        frame(13, 10, 40, 0, -2.5, 30, k, samples), light(), volcano()
    else:
        frame(12, 6, 32, 0, 0, 12, k, samples), light(), ornament()
    shoot(f'{out}/{kind}-{name}.png' if name else f'{out}/{kind}.png')


def render_skin(skin, out, k, samples):
    art = importlib.import_module(f'{skin}_art')
    for part, cz, pieces in (('corner', -3.1, art.CORNERS), ('cell', -3.6, art.CELLS)):
        for name, draw in pieces.items():
            frame(11.5, 12, 24, 0, cz, 32, k, samples), light(), draw(), shoot(f'{out}/{skin}-{part}-{name}.png')
    frame(13, 10, 40, 0, -2.5, 30, k, samples), light(), art.CENTRE(), shoot(f'{out}/{skin}-centre.png')
    frame(12, 6, 32, 0, 0, 12, k, samples), light(), art.ORNAMENT(), shoot(f'{out}/{skin}-ornament.png')
    for name, (draw, (w, h, cz)) in getattr(art, 'HUB', {}).items():  # what drifts around the hub's still
        frame(w, h, 60, 0, cz, 24, k, samples), light(), draw(), shoot(f'{out}/{skin}-hub-{name}.png')


ALL = [('pawns', n) for n in PAWNS] + [('dice', n) for n in DICE] + [('corners', f'{s}-{c}') for s in CORNERS for c in CORNERS[s]] + \
      [('cells', f'{s}-{c}') for s in CELLS for c in CELLS[s]] + [('hub', n) for n in HUB] + \
      [('plaza', ''), ('volcano', ''), ('ornament', '')]

if __name__ == '__main__':
    out, *rest = sys.argv[1:]
    opt = dict(a.split('=') for a in rest if '=' in a)
    want = [a for a in rest if '=' not in a]
    skins = [a for a in want if os.path.exists(os.path.join(os.path.dirname(os.path.abspath(__file__)), f'{a}_art.py'))]
    for skin in skins:
        render_skin(skin, out, float(opt.get('k', 1)), int(opt.get('samples', 64)))
    if skins:
        sys.exit()
    for kind, name in ALL:
        if not want or kind in want or name in want:
            render(kind, name, out, float(opt.get('k', 1)), int(opt.get('samples', 64)))
