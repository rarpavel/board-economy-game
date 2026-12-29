"""Buildings of the reef skin «Ліхтарний риф» (docs/product/reef-skin.md): a snug town on the floor of a warm bay. Our own
world: no ship, creature or sunken city of any film, book or game. The kit is clay.py.

Every group has light walls and its own big shape: a spiral shell, coral and an octopus, a ship's hull, a turtle and kelp,
a stone geyser, a whale. Axes are those of render.py: the picture's left is +x, its right is +y, tall things stand at the
back (-x, -y); `rz=CAM` turns a part's -y side to the camera.
"""
import math

from clay import CREAM, DARK, at, ball, box, lathe, ring, rod, shade, sheet, slab, tube
from steam_buildings import BRASS, CAM, IRON, LAMP, LEFT, RIGHT, arch, door, port, window

GROUP_COLOURS = {'A': '#22659f', 'B': '#ad3a2c', 'C': '#5f44a8', 'D': '#1f7350', 'E': '#8a6200', 'F': '#9c2f6e'}
INFRA = '#3d5a66'  # the infrastructures' rim
WALL, SAND, ROCK, WATER, PEARL, BUBBLE = '#fbf3e6', '#efdcb4', '#8f8a96', '#6fc7c9', '#fdf3f4', '#dff6f7'
CORAL, PINK, ORANGE, MINT = '#ee7d63', '#f0a3b4', '#f2a344', '#7cc9ae'
TEAL = '#4b8296'  # the infrastructures' roofs, lighter than their rim


# ---- small parts; everything with a face looks to -y ----

def bubbles(x, y, z, s=1.0, n=5, dx=.35, dy=-.35):
    for k in range(n):
        f = k / max(1, n - 1)
        a = k * 2.4
        ball(x + (dx * k + .7 * math.cos(a)) * s, y + (dy * k + .7 * math.sin(a)) * s, z + k * 1.75 * s, (.45 + .5 * ((k * 3) % 4) / 3 + .2 * f) * s, BUBBLE, 'gloss', seg=18)


def branch(x, y, z, h, r, col, lean=0.0, turn=0.0, depth=2, kind='clay'):
    """A coral branch that forks `depth` times; blunt light tips."""
    a = math.radians(turn)
    q = math.radians(lean)
    end = (x + h * math.sin(q) * math.cos(a), y + h * math.sin(q) * math.sin(a), z + h * math.cos(q))
    mid = tuple((p + e) / 2 + (0 if i == 2 else .06 * h * (1 if i else -1)) for i, (p, e) in enumerate(zip((x, y, z), end)))
    tube([(x, y, z), mid, end], r, col, kind, taper=(1.1, .95, .85))
    if depth == 0:
        ball(*end, r * 1.12, shade(col, 1.3), seg=14)
        return
    for k, (d, dt) in enumerate(((26, 0), (30, 130), (24, 245))[:3 if depth > 1 else 2]):
        branch(*end, h * (.72 - .08 * k), r * .76, col, min(62, lean * .55 + d), turn + dt + 20 * depth, depth - 1, kind)


def coral(x, y, s=1.0, col=CORAL, z=0, turn=0, depth=2):
    for lean, t in ((8, 0), (34, 120), (36, 250)):
        branch(x, y, z, 2.3 * s, .42 * s, col, lean, t + turn, depth - (lean > 30))


def fan(x, y, s=1.0, col=PINK, z=0, rz=CAM):
    """A flat sea fan that faces the camera."""
    with at(x, y, z, s, rz=rz):
        for k in range(-3, 4):
            a = math.radians(k * 21)
            l = 3.6 - .25 * abs(k)
            tube([(0, 0, 0), (.55 * l * math.sin(a * .8), 0, .55 * l * math.cos(a * .8)), (l * math.sin(a), 0, l * math.cos(a))], .24, col, taper=(1.3, 1, .7)), ball(l * math.sin(a), 0, l * math.cos(a), .3, shade(col, 1.12), seg=12)
        for r in (1.6, 2.5):
            tube([(r * math.sin(math.radians(a)), 0, r * math.cos(math.radians(a))) for a in range(-60, 61, 15)], .15, col)


def kelp(x, y, h=8.0, col='#3f9a5c', z=0, rz=CAM, phase=0.0, w=1.0):
    """A ribbon of kelp with leaves on both sides."""
    with at(x, y, z, rz=rz):
        p = lambda t: (.09 * h * math.sin(t * 5.2 + phase) * (.3 + t), .1 * math.sin(t * 4 + phase), h * t)
        tube([p(k / 8) for k in range(9)], .24 * w, shade(col, .85), taper=[1.3 - .1 * k for k in range(9)])
        n = max(4, round(h / 1.35))
        for k in range(n):
            t = (k + .8) / n
            px, py, pz = p(t)
            sx = 1 if k % 2 else -1
            l = (1.9 - .7 * t) * w
            sheet([[(px + sx * l * u, py - .25 * math.sin(math.pi * u), pz + l * (.75 * u - .25 * u * u) + v * .42 * w * math.sin(math.pi * min(1, .12 + u * .9))) for v in (-1, 0, 1)] for u in (0, .25, .5, .75, 1)], col if k % 3 else shade(col, 1.18), .14)
        ball(*p(1), .32 * w, shade(col, 1.2), seg=12)


def scallop(r, col, rib=None, n=9, t=.5, spread=78):
    """A fan shell in the xz plane, its hinge at the origin and its fan upwards."""
    pts = [(-.16 * r, 0)]
    for k in range(n * 6 + 1):
        a = math.radians(-spread + 2 * spread * k / (n * 6))
        q = r * (1 - .06 * abs(math.cos(k * math.pi / 6)) + .02) * (1 - .08 * (a / math.radians(spread)) ** 2)
        pts.append((q * math.sin(a), .06 * r + q * math.cos(a) * .98))
    pts.append((.16 * r, 0))
    with at(0, t / 2, 0):
        slab(pts, -t, col, bevel=min(.16, t * .3))
    for k in range(n):
        a = math.radians(-spread + 2 * spread * (k + .5) / n)
        l = r * .93 * (1 - .08 * (a / math.radians(spread)) ** 2)
        tube([(.12 * r * math.sin(a), -t * .55, .06 * r + .1 * r * math.cos(a)), (.55 * l * math.sin(a), -t * .85, .06 * r + .55 * l * math.cos(a)), (l * math.sin(a), -t * .5, .06 * r + l * math.cos(a) * .98)], r * .085, rib or shade(col, 1.2), taper=(.35, .8, 1.15))
    ball(0, -t * .2, .02 * r, r * .17, rib or shade(col, 1.2), s=(1.5, .8, .7), seg=18)


def pearl(x, y, z, r, lit=False):
    ball(x, y, z, r, '#fff0d8' if lit else PEARL, 'glow' if lit else 'gloss', seg=32)


def starfish(r, col=ORANGE):
    """Flat on a wall in the xz plane."""
    slab([((r if k % 2 == 0 else r * .45) * math.sin(k * math.pi / 5), (r if k % 2 == 0 else r * .45) * math.cos(k * math.pi / 5)) for k in range(10)], -.35 * r, col, bevel=.12 * r)


def dome(r, z=0.0, col=BRASS, ribs=8, base=True):
    """A see-through dome on ribs."""
    lathe([(r * math.cos(math.radians(a)), z + r * math.sin(math.radians(a))) for a in range(0, 91, 6)], '#d8f6f8', 'glass')
    for k in range(ribs):
        a = math.tau * k / ribs + .2
        tube([(r * math.cos(b) * math.cos(a), r * math.cos(b) * math.sin(a), z + r * math.sin(b)) for b in [math.radians(q) for q in range(0, 91, 15)]], .055 * r ** .5, col)
    ring(0, 0, z + r * .5, r * .866, .05 * r ** .5, col), ball(0, 0, z + r + .1, .1 * r, col)
    if base:
        lathe([(r, z - .5), (r + .55, z - .4), (r + .55, z + .35), (r, z + .5)], col, solid=.1)


def lantern(x, y, h=5.0, col=IRON):
    """A street lamp: a small jelly bell with a light in it."""
    tube([(x, y, 0), (x, y, h * .8), (x + .5, y + .5, h + .5), (x + 1.0, y + 1.0, h + .1)], .2, col), ball(x + 1.0, y + 1.0, h - .75, .72, LAMP, 'glow', seg=18), lathe([(.95, -.1), (.8, .5), (0, .85)], ORANGE, pos=(x + 1.0, y + 1.0, h - .7), sub=1, solid=.12)


def fishy(col, s=1.0, belly=None):
    """A little plump fish along x, its nose at +x, about 3 long."""
    with at(s=s):
        ball(0, 0, 0, 1, col, s=(1.25, .62, .85), seg=24), ball(.1, 0, -.2, .8, belly or shade(col, 1.45), s=(1.2, .7, .75), seg=20)
        slab([(-1.0, 0), (-2.0, .8), (-1.75, 0), (-2.0, -.8)], .22, shade(col, .85), bevel=.06), slab([(-.5, .7), (.5, .75), (-.35, 1.3)], .2, shade(col, .85), bevel=.05)
        for sy in (-1, 1):
            ball(.72, sy * .46, .2, .2, '#ffffff', seg=12), ball(.8, sy * .56, .22, .12, DARK, 'gloss', seg=10)


def submarine(col='#d8563f', s=1.0, trim=CREAM, lamp=True):
    """A plump little submarine along local x, its nose at +x, the hull's middle at the origin; about 15 long."""
    with at(s=s):
        with at(ry=90):
            lathe([(0, -7.0), (1.2, -6.4), (2.5, -4.2), (3.3, -1.0), (3.35, 2.0), (2.7, 4.8), (1.4, 6.4), (0, 6.9)], col, sub=2), ring(0, 0, -2.6, 3.02, .26, trim), ring(0, 0, 3.6, 3.05, .26, trim)
        lathe([(0, 2.6), (1.9, 2.6), (1.75, 5.0), (1.9, 5.3), (0, 5.4)], trim, s=(1.25, .85, 1), sub=1), ring(-.0, 0, 5.2, 1.75, .2, col, s=(1.25, .85, 1))
        tube([(-.9, 0, 5.2), (-.9, 0, 7.6), (-.6, 0, 8.1), (.2, 0, 8.1)], .28, BRASS, 'metal'), ball(.35, 0, 8.1, .36, BUBBLE, 'gloss', seg=14)
        for x in (-1.6, .9, 3.2):
            for sy in (-1, 1):
                r = 3.2 if x < 3 else 2.95
                with at(x, sy * r * .97, .6, rz=0 if sy < 0 else 180):
                    port(.82, True)
        if lamp:
            ring(6.2, 0, .2, 1.25, .26, BRASS, 'metal', rot=(0, 90, 0)), ball(6.1, 0, .2, 1.25, LAMP, 'glow', s=(.6, 1, 1), seg=20)
        for a in (0, 90, 180, 270):
            with at(-5.4, 0, 0, rx=a):
                slab([(1.4, 1.5), (-.6, 3.4), (-1.9, 3.4), (-1.1, .6)], .35, trim, bevel=.1)
        rod((-7.0, 0, 0), (-7.9, 0, 0), .35, BRASS, kind='metal')
        for a in (15, 135, 255):
            with at(-7.8, 0, 0, rx=a):
                ball(0, 0, 1.15, 1.0, BRASS, 'metal', s=(.18, .5, 1), seg=16)


def seahorse(col, s=1.0, belly=None):
    """Stands in the xz plane and looks to -x; about 9 tall, its tail at the origin."""
    with at(s=s):
        path = [(1.35, .75), (.75, .25), (.2, .75), (.55, 1.6), (1.35, 1.75), (1.75, 2.9), (1.45, 4.3), (.55, 5.6), (.35, 6.7), (.1, 7.6)]
        tube([(x, 0, z) for x, z in path], 1.05, col, taper=(.22, .3, .38, .48, .62, .85, 1.12, 1.0, .72, .7))
        ball(-.25, 0, 7.85, 1.0, col, s=(1.15, .8, .95)), tube([(-.9, 0, 7.6), (-1.8, 0, 7.25), (-2.5, 0, 7.1)], .4, col, taper=(1.1, .8, .95))
        tube([(.45, -.55, 5.9), (.55, -.75, 4.6), (.95, -.65, 3.2)], .42, belly or shade(col, 1.45), taper=(.5, 1, .5))
        for k, (x, z) in enumerate(((.35, 8.9), (.95, 8.3), (1.35, 7.2), (1.55, 6.2), (2.3, 5.2), (2.75, 4.0), (2.75, 2.9))):
            ball(x, 0, z, .34 - .015 * k, ORANGE, s=(1, .6, 1), seg=12)
        sheet([[(1.9 + 1.5 * u, .1, 4.4 + 1.5 * v * (.4 + .6 * u)) for v in (-1, -.4, .2, .8)] for u in (0, .5, 1)], ORANGE, .2)
        for sy in (-1, 1):
            ball(-.62, sy * .7, 8.05, .24, '#ffffff', seg=14), ball(-.7, sy * .86, 8.05, .15, DARK, 'gloss', seg=12)


# ---- the six groups, levels 1..3 ----

def g_a(L, c):  # Сонячна мілина: крамниця мушель, школа пірнання, пляж під куполом
    lathe([(0, 0), (9.0, 0), (8.4, .7), (0, .9)], SAND, pos=(2.6, 2.6, 0), sub=1)
    with at(2.8, 2.8, .5, 1.24, rz=CAM):  # a spiral shell as big as a house
        n = 46
        pts, tap = [], []
        for k in range(n):
            th = -.55 * math.pi + 4.7 * math.pi * (1 - k / (n - 1))
            f = math.exp(-.155 * (th + .55 * math.pi))
            pts.append((5.4 * f * math.cos(math.pi - th) + .6, .6 - 2.4 * (1 - f), 7.4 + 5.4 * f * math.sin(math.pi - th))), tap.append(f)
        tube(pts, 2.75, c, 'gloss', taper=tap)
        for k in range(2, n - 1, 3):
            (x, y, z), (x2, _, z2) = pts[k], pts[k + 1]
            a = math.degrees(math.atan2(x2 - x, z2 - z))
            with at(x, y, z, ry=a):
                ring(0, 0, 0, 2.75 * tap[k] * .985, .26 * tap[k] + .05, CREAM)
        with at(-1.0, 0, 0):  # the mouth is the shop's door
            box(0, -.6, 0, 6.2, 4.6, 4.7, WALL, 1.3)
            with at(-.9, -2.95, 0):
                door(2.5, 3.7, '#e98a4e')
            with at(1.7, -2.95, 1.7):
                window(1.4, 2.0, True)
            for k in range(6):  # a striped awning
                sheet([[(-3.2 + 1.07 * (k + u), -2.9 - 1.9 * v, 4.7 - 1.0 * v + .1 * math.sin(math.pi * u)) for v in (0, .5, 1)] for u in (0, .5, 1)], c if k % 2 else CREAM, .16)
    lantern(11.2, -5.4), fan(-4.6, 12, .8, PINK), coral(12, 11.4, .55, ORANGE, depth=1)
    if L >= 2:  # the diving school is a helmet; a parasol waits for the class
        with at(-9.0, 6.0, 0):
            lathe([(0, 0), (5.2, 0), (5.0, 1.2), (4.2, 1.7), (4.2, 3.0), (0, 3.0)], BRASS, 'metal', sub=1), ball(0, 0, 6.4, 4.7, c, 'gloss', seg=48), ring(0, 0, 3.1, 4.05, .5, BRASS, 'metal')
            for a in (0, 45, 90, 180, 270):
                b = math.radians(a)
                k = 1.9 if a == 45 else 1.25
                with at(4.55 * math.cos(b), 4.55 * math.sin(b), 6.6, rz=a + 90):
                    port(k, True)
                    if a == 45:
                        for sx in (-1, 0, 1):
                            rod((sx * .8, -.55, -1.7 + .3 * abs(sx)), (sx * .8, -.55, 1.7 - .3 * abs(sx)), .16, BRASS, kind='metal')
            rod((0, 0, 11.0), (0, 0, 12.0), 1.1, BRASS, kind='metal'), tube([(0, 0, 11.8), (-.5, 1.5, 13.2), (-2.5, 4.2, 12.0), (-3.4, 5.2, 6.0), (-3.0, 5.6, .6)], .45, ORANGE)
        with at(8.4, -9.4, 0):
            lathe([(0, 0), (3.6, 0), (3.2, .5), (0, .6)], SAND), rod((0, 0, .3), (.4, -.4, 7.0), .2, WALL)
            for k in range(8):
                a0 = math.tau * k / 8
                sheet([[(.4 + r * math.cos(a0 + u * math.tau / 8), -.4 + r * math.sin(a0 + u * math.tau / 8), z) for r, z in ((.05, 7.4), (2.1, 6.9), (3.6, 5.6))] for u in (0, .5, 1)], c if k % 2 else CREAM, .16)
            ball(1.6, 1.8, 1.2, .8, ORANGE, seg=20)
    if L >= 3:  # a beach under glass
        with at(-7.2, -7.2, 0):
            lathe([(0, 0), (6.2, 0), (6.0, 1.2), (4.2, 1.8), (3.8, 6), (4.2, 12.6), (6.6, 15.0), (0, 15.2)], WALL, sub=1)
            for z, r in ((3.2, 4.0), (8.4, 3.95)):
                ring(0, 0, z, r, .36, c)
            for a in (8, 82):
                b = math.radians(a)
                for z in (5.8, 11.0):
                    with at(4.0 * math.cos(b), 4.0 * math.sin(b), z, rz=a + 90):
                        port(1.0, True)
            with at(4.0 * .707, 4.0 * .707, 1.2, rz=CAM):
                door(2.4, 3.8, c, False)
            lathe([(6.4, 14.4), (7.6, 14.9), (7.6, 16.2), (6.6, 16.4), (0, 16.4)], c), lathe([(0, 16.4), (6.2, 16.4), (3.0, 17.0), (0, 17.1)], SAND, sub=1)
            tube([(-1.0, -1.0, 16.8), (-1.2, -.6, 19.4), (-.4, .2, 21.6)], .42, '#b98250', taper=(1.2, 1, .8))
            for k in range(7):  # the palm
                a = math.tau * k / 7
                sheet([[(-.4 + (3.0 * u) * math.cos(a) - v * .5 * math.sin(a) * math.sin(math.pi * min(1, .15 + u * .85)), .2 + (3.0 * u) * math.sin(a) + v * .5 * math.cos(a) * math.sin(math.pi * min(1, .15 + u * .85)), 21.6 + 1.2 * u - 2.6 * u * u) for v in (-1, 0, 1)] for u in (0, .25, .5, .75, 1)], '#4f9f5c', .14)
            box(2.6, 1.6, 16.9, 2.2, 1.1, .3, ORANGE, .1), ball(1.0, 4.0, 17.3, .7, CORAL, seg=16)
            with at(0, 0, 0):
                dome(6.7, 16.4, c, 8)
            ball(0, 0, 24.2, .8, BRASS, 'metal')


def cottage(w, d, h, c, roof=None):
    """A rounded cottage with a shell-tiled roof."""
    box(0, 0, 0, w + .6, d + .6, .7, SAND, .2), box(0, 0, .5, w, d, h, WALL, min(w, d) * .2)
    q = max(w, d) * .72
    lathe([(q, 0), (q * .98, .5), (q * .72, h * .42), (q * .36, h * .8), (q * .12, h * 1.05), (0, h * 1.1)], roof or c, s=(w / max(w, d), d / max(w, d), 1), sub=1, pos=(0, 0, h + .2)), lathe([(0, .02), (q, 0)], roof or c, s=(w / max(w, d), d / max(w, d), 1), pos=(0, 0, h + .2))
    for z, f in ((.55, .97), (h * .3, .82), (h * .58, .58)):
        ring(0, 0, h + .2 + z, q * f, .2, shade(roof or c, 1.25), s=(w / max(w, d), d / max(w, d), 1))


def g_b(L, c):  # Кораловий сад: стайня коників, коралова оранжерея, кафе «Восьминіг»
    red = '#c9483a'
    with at(2.2, 2.2, 0, rz=CAM):
        cottage(11.0, 8.6, 5.4, red)
        for sx in (-1, 1):  # stable doors, a seahorse looks out of one
            with at(sx * 2.6, -4.3, .5):
                slab(arch(3.4, 4.8), -.35, '#6d4a3a', bevel=.06), box(0, -.45, 0, 3.4, .35, 2.1, c, .08), box(0, -.65, .9, 3.0, .15, .3, CREAM, .04)
        with at(-.9, 0, 10.4, 1.12):
            seahorse('#f2b63c', 1.0, '#fff0c8')
        with at(0, -4.45, 5.4):
            starfish(.95)
    coral(11.2, -4.6, 1.0, CORAL, turn=40), coral(-4.6, 11.4, .95, PINK, turn=100), fan(12, 11.6, .55, ORANGE)
    if L >= 2:  # the nursery, and one of its pupils grown up
        with at(-9.0, 6.2, 0):
            lathe([(0, 0), (5.4, 0), (5.4, 2.6), (0, 2.7)], WALL), ring(0, 0, 2.5, 5.35, .35, c)
            for x, y, col, s in ((0, 0, CORAL, .95), (2.7, 1.2, PINK, .62), (.8, 3.0, ORANGE, .62), (-2.6, 1.8, MINT, .6), (1.6, -2.6, '#b79ae0', .62)):
                lathe([(0, 0), (.8, 0), (1.05, 1.1), (0, 1.1)], '#c97b52', pos=(x, y, 2.7)), coral(x, y, s, col, 3.6, turn=x * 60, depth=1 if s < .9 else 2)
            dome(5.0, 2.9, c, 8, False)
            with at(5.35 * .707, 5.35 * .707, 0, rz=CAM):
                door(1.8, 2.3, c, False)
        lathe([(0, 0), (2.6, 0), (2.2, .8), (0, 1.0)], SAND, pos=(8.4, -9.2, 0)), coral(8.4, -9.2, 1.75, c, .6, turn=20)
    if L >= 3:  # the octopus sits on its café
        with at(-7.4, -7.4, 0):
            lathe([(0, 0), (6.6, 0), (6.4, 1.0), (5.2, 1.2), (5.2, 13.0), (0, 13.2)], WALL)
            for z in (4.9, 9.2):
                ring(0, 0, z, 5.25, .34, c)
            for a in (-2, 45, 92):
                b = math.radians(a)
                with at(5.2 * math.cos(b), 5.2 * math.sin(b), 1.0 if a == 45 else 1.9, rz=a + 90):
                    door(2.6, 3.6, c) if a == 45 else window(1.7, 2.3, True)
                with at(5.2 * math.cos(b), 5.2 * math.sin(b), 5.8, rz=a + 90):
                    window(1.7, 2.6, True)
            lathe([(6.4, 0), (6.4, .8), (0, .9)], CREAM, pos=(0, 0, 13.0))
            octo = '#d8543f'
            for k in range(8):  # its arms hang over the edge
                a = math.tau * k / 8 + math.pi / 8
                q, w = math.cos(a), math.sin(a)
                l = (8.6, 6.8, 7.6, 9.2, 6.4, 8.0, 7.2, 8.8)[k]
                sway = .7 * (-1 if k % 2 else 1)
                tube([(3.4 * q, 3.4 * w, 15.2), (6.6 * q, 6.6 * w, 14.6), (7.2 * q - sway * w, 7.2 * w + sway * q, 14.4 - l * .5), (6.5 * q, 6.5 * w, 14.2 - l), (7.7 * q + sway * w, 7.7 * w - sway * q, 14.4 - l * 1.02)], 1.25, octo, taper=(1.15, 1.05, .8, .5, .25))
            ball(0, 0, 17.0, 5.0, octo, s=(1, 1, .75), seg=48), ball(-1.0, -1.0, 21.6, 5.7, octo, s=(1, 1, 1.08), seg=48)
            for x, y, z, r in ((-3.8, 1.8, 25.2, .8), (1.0, -3.6, 25.6, .9), (-1.0, 0.4, 27.2, .7), (-4.6, 3.0, 22.6, .6)):
                ball(x, y, z, r, '#ee8a6e', s=(1, 1, .8), seg=16)
            with at(rz=CAM):
                for sx in (-1, 1):
                    ball(sx * 1.95, -4.35, 20.6, 1.35, '#ffffff', seg=24), ball(sx * 1.85, -5.35, 20.5, .72, DARK, 'gloss', seg=18), ball(sx * 1.65, -5.95, 20.9, .22, '#ffffff', 'glow', seg=10), ball(sx * 3.2, -4.0, 18.4, .75, '#f29a86', s=(1, .5, .7), seg=16)
                tube([(-1.1, -5.05, 18.2), (0, -5.3, 17.6), (1.1, -5.05, 18.2)], .2, '#7a2a20')
            with at(5.9, -1.0, 0):  # a raised arm with a cup
                tube([(-2.4, 0, 15.6), (1.2, 0, 16.4), (2.2, 0, 19.0), (1.2, 0, 21.2)], .95, octo, taper=(1.1, .9, .65, .5)), lathe([(0, 21.4), (1.0, 21.4), (1.6, 23.4)], CREAM, pos=(1.2, 0, 0), solid=.16, sub=1), lathe([(0, 23.0), (1.45, 23.0)], '#8a5230', 'gloss', pos=(1.2, 0, 0)), bubbles(1.2, 0, 24.4, .5, 3, 0, 0)


def hull(c, l=15.0, w=8.0, h=7.6, stripe=CREAM):
    """Half a ship along local x with its bow at +x, open deck; stands on z = 0."""
    n, rows = 22, []
    for i in range(n + 1):
        t = i / n
        q = w / 2 * (1 - max(0, (t - .35) / .65) ** 2.3) + .05
        top = h + 2.4 * max(0, t - .3) ** 1.6 * 1.6
        x = l * (t - .5)
        lean = 2.2 * max(0, t - .5)
        rows.append([(x + lean, -q, top), (x + lean * .6, -q * .97, top * .6), (x, -q * .72, top * .24), (x - lean * .3, 0, 0), (x, q * .72, top * .24), (x + lean * .6, q * .97, top * .6), (x + lean, q, top)])
    sheet(rows, c, .4), sheet([[(r[0][0] - .1, r[0][1] * .94, h - .7), (r[6][0] - .1, r[6][1] * .94, h - .7)] for r in rows], '#c99a64', .25)
    with at(-l / 2 + .2, 0, 0, rz=90):
        slab([(y, z) for _, y, z in rows[0]][::-1], .5, shade(c, .85), bevel=.05)
    for k in (0, 6):
        tube([r[k] for r in rows[::3] + [rows[-1]]], .42, stripe)
        tube([((r[k][0] * .45 + r[1 if k == 0 else 5][0] * .55), (r[k][1] * .45 + r[1 if k == 0 else 5][1] * .55) * 1.03, r[k][2] * .45 + r[1 if k == 0 else 5][2] * .55) for r in rows[::3] + [rows[-1]]], .22, stripe)


def g_c(L, c):  # Затонулий квартал: книгарня в трюмі, музей скарбів, готель «Щогла»
    lathe([(0, 0), (8.4, 0), (7.4, 1.0), (0, 1.3)], SAND, pos=(3.2, 3.6, 0), sub=1, s=(1.15, .8, 1))
    with at(2.8, 3.6, .6, 1.0, ry=-4):
        hull(c)
        with at(-2.0, 4.0, .4, rz=RIGHT):
            door(2.6, 4.2, ORANGE)
        for x in (1.6, 4.6):
            with at(x, 3.95 - (x > 4) * .35, 3.4, rz=RIGHT - (8 if x > 4 else 0)):
                port(1.05, True)
        box(-3.4, 0, 6.9, 5.6, 6.2, 3.6, WALL, .4), box(-3.4, 0, 10.3, 6.4, 7.0, .7, c, .2)
        with at(-3.4, 3.1, 8.0, rz=RIGHT):
            window(2.6, 1.7, True)
        with at(-.6, 0, 7.4, rz=LEFT):
            window(2.6, 2.2, True)
        for k, (col, w) in enumerate(((ORANGE, 2.6), (MINT, 2.9), (CORAL, 2.4), (CREAM, 2.7))):  # a stack of books for a sign
            box(-3.4, 0, 11.0 + .75 * k, w, 3.6, .7, col, .1, rot=(0, 0, 14 * k - 10))
        rod((3.4, 0, 6.6), (3.4, 0, 12.6), .35, '#b98250'), sheet([[(3.4 - .5 * i, .15 * math.sin(i), 12.2 - 1.7 * j * (1 - i / 9)) for j in (0, .5, 1)] for i in range(7)], c, .14)
    kelp(12, 11.8, 4.6, '#4fa06a'), lantern(11.4, -5.6), coral(-4.4, 12, .6, PINK, depth=1)
    if L >= 2:  # the museum is an open chest
        with at(-9.6, 5.6, 0, rz=CAM):
            wood = '#c99258'
            box(0, 0, 0, 9.2, 6.4, .8, SAND, .2), box(0, 0, .6, 8.4, 5.6, 5.2, wood, .3)
            for sx in (-1, 1):
                box(sx * 3.5, 0, .6, 1.1, 6.0, 5.4, c, .15)
            box(0, 0, 5.4, 8.8, 6.0, .7, c, .2)
            with at(0, 2.8, 6.0, rx=-28):  # the lid
                box(0, 0, 0, 8.8, 1.2, 5.0, wood, .5), box(0, -.65, .5, 7.6, .2, 4.0, '#e8c9f0', .1)
                for sx in (-1, 1):
                    box(sx * 3.5, 0, 0, 1.1, 1.5, 5.2, c, .15)
            for k in range(17):  # pearls and gold
                a, q = k * 2.4, 2.7 * math.sqrt((k + .5) / 17)
                ball(q * 1.25 * math.cos(a), .75 * q * math.sin(a), 6.2 + .9 * (1 - q / 2.7), .8, (PEARL, BRASS, ORANGE)[k % 3], 'gloss' if k % 3 != 1 else 'metal', seg=16)
            with at(0, -2.8, .6):
                door(2.5, 3.6, c)
            for sx in (-1, 1):
                with at(sx * 2.2, -2.8, 2.6):
                    port(.75, True)
    if L >= 3:  # the hotel hangs on a mast
        with at(-7.0, -7.6, 0):
            lathe([(0, 0), (5.4, 0), (4.4, 1.6), (0, 2.0)], SAND, sub=1), rod((0, 0, 0), (0, 0, 33.0), .85, '#b98250', .5)
            for z, r in ((3.0, 4.2), (12.4, 3.6), (21.2, 3.0)):  # barrel cabins
                lathe([(0, 0), (r * .82, 0), (r, 1.6), (r, 3.6), (r * .86, 5.2), (0, 5.2)], WALL, pos=(0, 0, z), sub=1), ring(0, 0, z + .9, r * .95, .3, c), ring(0, 0, z + 4.5, r * .95, .3, c)
                lathe([(r * 1.25, 5.0), (r * .8, 6.2), (.7, 7.2), (0, 7.3)], c, pos=(0, 0, z), sub=1), lathe([(0, 5.0), (r * 1.25, 5.0)], c, pos=(0, 0, z))
                for a in (4, 86):
                    b = math.radians(a)
                    with at(r * .99 * math.cos(b), r * .99 * math.sin(b), z + 2.6, rz=a + 90):
                        port(.85, True)
                with at(r * .99 * .707, r * .99 * .707, z + (1.6 if z > 5 else .2), rz=CAM):
                    window(1.4, 2.2, True) if z > 5 else door(2.0, 3.4, ORANGE, False)
            for z, w in ((11.4, 6.4), (20.3, 5.2)):  # sails to both sides of the picture
                with at(0, 0, z, rz=CAM):
                    rod((-w, .3, 9.0 if z < 15 else 8.4), (w, .3, 9.0 if z < 15 else 8.4), .28, '#b98250')
                    for sx in (-1, 1):
                        sheet([[(sx * (3.4 if z < 15 else 2.9) + sx * (w - 3.2) * u, .3 - .8 * math.sin(math.pi * v), 1.0 + (7.8 if z < 15 else 7.2) * v - (1 - v) * .7 * u) for v in (0, .25, .5, .75, 1)] for u in (0, .33, .67, 1)], CREAM if z < 15 else c, .18)
            with at(0, 0, 32.8, rz=CAM):
                sheet([[(.5 * i, .18 * math.sin(i), 1.6 - 2.2 * j * (1 - i / 10)) for j in (0, .5, 1)] for i in range(9)], c, .16), ball(0, 0, 1.9, .55, BRASS, 'metal')


def g_d(L, c):  # Ламінарієвий гай: ферма водоростей, притулок черепах, школа рибок
    green = '#2f8f66'
    with at(-1.6, .4, 0, rz=CAM):
        cottage(8.6, 7.4, 5.0, green)
        with at(-1.4, -3.75, .5):
            door(2.4, 3.6, ORANGE)
        with at(2.1, -3.75, 2.2):
            window(1.6, 2.2, True)
        ball(0, 0, 11.2, .7, ORANGE)
    for r, (x, y) in enumerate(((10.6, -4.2), (9.4, 2.8), (4.2, 8.4))):  # rows of kelp in their beds
        with at(x, y, 0, rz=CAM):
            box(0, 0, 0, 6.2, 1.7, .8, '#b98a5c', .2), box(0, 0, .6, 5.6, 1.2, .4, '#7d5c43', .1)
        for k in (-1, 0, 1):
            d = k * 1.9 * .707
            kelp(x - d, y + d, (5.4, 4.6, 5.0)[(k + r) % 3], ('#3f9a5c', '#58ad5e', green)[(k + r) % 3], .8, phase=k + r)
    if L >= 2:  # a house like a turtle
        with at(-8.2, 7.4, 0, .84, rz=140):
            lathe([(0, 0), (5.6, 0), (5.6, 2.9), (0, 3.0)], WALL, s=(1, 1.1, 1)), lathe([(6.5, 2.6), (6.3, 3.6), (5.2, 6.0), (3.0, 7.8), (0, 8.4)], green, s=(1, 1.1, 1), sub=1), ring(0, 0, 2.9, 6.35, .42, ORANGE, s=(1, 1.1, 1))
            for a, q, z, r in [(0, 0, 8.1, 1.75)] + [(k * 60 + 30, 3.4, 6.6, 1.55) for k in range(6)] + [(k * 36, 5.5, 4.4, 1.1) for k in range(10)]:
                b = math.radians(a)
                ball(q * math.cos(b), 1.1 * q * math.sin(b), z, r, '#7cc58c', s=(1, 1, .42), rot=(0, 0, 0) if q == 0 else (math.degrees(.62 if q < 5 else 1.0) * -math.sin(b), math.degrees(.62 if q < 5 else 1.0) * math.cos(b), 0), seg=18)
            with at(0, -7.6, 3.4):  # head
                ball(0, 0, 0, 2.15, '#a9cf7e', s=(1, 1.15, .95)), tube([(0, 2.6, -.6), (0, 1.0, -.3)], 1.4, '#a9cf7e')
                for sx in (-1, 1):
                    ball(sx * 1.15, -1.5, .7, .45, '#ffffff', seg=16), ball(sx * 1.2, -1.85, .72, .26, DARK, 'gloss', seg=12)
                tube([(-.8, -2.2, -.5), (0, -2.45, -.75), (.8, -2.2, -.5)], .14, '#5a7a3e')
            for sx, y, a in ((-1, -4.0, -35), (1, -4.0, 35), (-1, 4.6, -140), (1, 4.6, 140)):
                with at(sx * 5.4, y, .8, rz=a):
                    ball(0, -1.6, 0, 1.4, '#a9cf7e', s=(1, 1.8, .4), seg=20)
            with at(-5.6, -.4, 0, rz=-90):
                door(2.0, 2.4, ORANGE, False)
            with at(5.6, -.4, 0, rz=90):
                door(2.0, 2.4, ORANGE, False)
    if L >= 3:  # the school: a tower with a shoal around it
        with at(-7.6, -7.6, 0):
            lathe([(0, 0), (5.6, 0), (5.4, 1.2), (4.5, 1.6), (4.2, 10), (4.4, 18.8), (5.2, 19.6), (0, 19.8)], WALL, sub=1)
            for z, r in ((6.4, 4.35), (12.8, 4.25), (19.0, 4.8)):
                ring(0, 0, z, r, .38, c)
            lathe([(5.9, 0), (4.6, 2.4), (2.4, 5.4), (.9, 7.8), (0, 8.4)], green, pos=(0, 0, 19.5), sub=1), lathe([(0, 0), (5.9, 0)], green, pos=(0, 0, 19.5))
            for z, f in ((20.6, .9), (22.6, .68), (24.8, .42)):
                ring(0, 0, z, 5.9 * f, .24, '#7cc58c')
            for a in (0, 45, 90):
                b = math.radians(a)
                for z in (2.0, 8.2, 14.4):
                    with at(4.3 * math.cos(b), 4.3 * math.sin(b), z, rz=a + 90):
                        door(2.4, 3.6, ORANGE, False) if (a, z) == (45, 2.0) else window(1.5, 2.6, True)
            rod((0, 0, 27.4), (0, 0, 29.6), .25, IRON)
            with at(0, 0, 31.2, 1.5, rz=-45):
                fishy(ORANGE)
            for k in range(11):  # pupils
                a = math.tau * k / 11
                with at(7.6 * math.cos(a), 7.6 * math.sin(a), 15.6 + 1.5 * math.sin(2 * a), .82, rz=math.degrees(a) + 90):
                    fishy(('#f2a344', '#ee7d63', '#5fb7c4')[k % 3])


def g_e(L, c):  # Тепла западина: гейзерні купальні, лавове скло, обсерваторія глибин
    gold, stone_ = '#c48e22', '#b9a48c'
    for x, y, z, r in ((5.6, .4, 0, 5.4), (.2, 6.6, 2.0, 4.8), (9.6, 7.4, 0, 3.4)):  # terraced stone basins
        lathe([(0, 0), (r * .8, 0), (r, z + 2.4), (r * .97, z + 3.0), (r * .86, z + 3.0), (r * .84, z + 2.3), (0, z + 2.3)], stone_, pos=(x, y, 0), sub=1), lathe([(0, z + 2.65), (r * .87, z + 2.65)], WATER, 'gloss', pos=(x, y, 0)), ring(x, y, z + 3.0, r * .92, .28, '#e6d7bd')
    bubbles(4.6, -.4, 3.6, 1.0, 6), bubbles(-.8, 6.2, 5.6, .85, 5), bubbles(9.8, 7.2, 3.4, .6, 4), ball(6.6, 1.8, 3.2, .85, '#f0c3a0', seg=18), ball(6.5, 1.7, 3.75, .85, ORANGE, s=(1, 1, .6), seg=18)
    with at(-4.8, -3.8, 0, rz=CAM):  # the bath house
        box(0, 0, 0, 9.6, 6.4, .8, stone_, .2), box(0, 0, .6, 8.8, 5.6, 5.4, WALL, .5)
        lathe([(5.0, 0), (4.7, 1.8), (3.4, 3.8), (1.2, 5.0), (0, 5.2)], gold, s=(1, .72, 1), pos=(0, 0, 5.9), sub=1), lathe([(0, 0), (5.0, 0)], gold, s=(1, .72, 1), pos=(0, 0, 5.9)), ball(0, 0, 11.5, .75, BRASS, 'metal')
        with at(0, -2.8, .6):
            door(2.4, 3.8, c)
        for sx in (-1, 1):
            with at(sx * 2.9, -2.8, 3.6):
                port(.95, True)
    if L >= 2:  # a volcano kiln and its glass
        with at(-9.6, 8.6, 0):
            lathe([(0, 0), (5.0, 0), (4.4, 1.8), (3.0, 5.6), (2.1, 9.2), (1.9, 10.0), (1.4, 9.6), (0, 9.2)], '#7c6a66', sub=1), lathe([(0, 9.5), (1.6, 9.5)], '#ff9a3a', 'glow')
            for a, l in ((45, 5.0), (8, 3.4), (84, 4.0)):
                q, w = math.cos(math.radians(a)), math.sin(math.radians(a))
                tube([(1.8 * q, 1.8 * w, 9.8), (2.5 * q, 2.5 * w, 8.6), (3.0 * q, 3.0 * w, 9.4 - l), (3.4 * q, 3.4 * w, 8.6 - l)], .42, '#ff9a3a', 'glow', taper=(.7, 1, .9, .7))
            with at(4.2 * .707, 4.2 * .707, 0, rz=CAM):
                slab(arch(3.0, 3.0), -.5, stone_, bevel=.1), slab(arch(2.1, 2.4), -.65, '#ffb14a', 'glow', bevel=.03)
            for x, y, r, col in ((5.4, -1.2, 1.3, '#f2b63c'), (4.4, -3.6, 1.0, '#e8785a'), (-1.8, 5.4, 1.25, '#6fc7c9'), (.8, 5.6, .85, '#f2b63c')):
                ball(x, y, r, r, col, 'gloss', seg=26), ring(x, y, 2 * r, r * .3, .14, CREAM)
            bubbles(0, 0, 11.4, .85, 4)
    if L >= 3:  # a globe with an eye to the deep, on a rock
        with at(-7.4, -8.0, 0):
            lathe([(0, 0), (6.0, 0), (5.0, 2.0), (3.6, 6.0), (3.3, 10.5), (4.8, 14.0), (0, 14.4)], '#8b7a78', sub=1)
            for k in range(9):
                a = math.tau * k / 9
                tube([(5.4 * math.cos(a), 5.4 * math.sin(a), .4), (3.9 * math.cos(a), 3.9 * math.sin(a), 5.6), (3.5 * math.cos(a + .2), 3.5 * math.sin(a + .2), 10.4), (4.6 * math.cos(a + .2), 4.6 * math.sin(a + .2), 13.6)], .7, '#a08e88', taper=(1.2, .9, .8, 1.1))
            with at(3.8 * .707, 3.8 * .707, .8, rz=CAM):
                door(2.4, 3.8, gold)
            lathe([(0, 13.8), (5.4, 13.8), (5.6, 15.0), (0, 15.2)], gold), ball(0, 0, 21.4, 7.0, WALL, seg=56), ring(0, 0, 21.4, 7.02, .5, gold), lathe([(3.6, 27.3), (2.4, 28.6), (0, 29.0)], gold, sub=1), ball(0, 0, 29.6, .8, BRASS, 'metal')
            with at(6.3 * .62, 6.3 * .62, 23.0, rz=CAM, rx=-12):
                rod((0, 1.0, 0), (0, -1.6, 0), 4.3, gold), ring(0, -1.6, 0, 4.0, .55, BRASS, 'metal', rot=(90, 0, 0)), ball(0, -1.2, 0, 3.8, '#4fb3c4', 'gloss', s=(1, .35, 1), seg=36), ball(-1.3, -2.45, 1.4, .8, '#ffffff', 'glow', s=(1.2, .25, .8), rot=(0, 30, 0), seg=16)
            for a in (-8, 98):
                b = math.radians(a)
                with at(6.6 * math.cos(b), 6.6 * math.sin(b), 18.2, rz=a + 90):
                    port(1.0, True)
            for sx in (-1, 1):  # lamps on arms
                with at(rz=CAM):
                    tube([(sx * 6.6, 0, 24.0), (sx * 9.4, -1.0, 26.0), (sx * 9.6, -2.4, 25.2)], .3, IRON), ball(sx * 9.6, -2.8, 24.8, 1.0, LAMP, 'glow', seg=18), ring(sx * 9.6, -2.5, 25.0, 1.0, .24, gold, rot=(60, 0, 0))


def jelly(x, y, h, r, col, z=0, lit='#ffd9e8'):
    """A jellyfish lamp that floats on its tether."""
    tube([(x, y, z), (x + .3, y - .3, z + h * .5), (x, y, z + h - r)], .12, '#d9c4d6')
    lathe([(r, 0), (r * 1.02, .22 * r), (r * .8, .75 * r), (r * .4, 1.0 * r), (0, 1.06 * r)], col, 'gloss', pos=(x, y, z + h), sub=1), ball(x, y, z + h - .05 * r, r * .78, lit, 'glow', s=(1, 1, .55), seg=24)
    for k in range(9):
        a = math.tau * k / 9
        ball(x + r * math.cos(a), y + r * math.sin(a), z + h, r * .2, shade(col, 1.25), seg=12)
        if k % 2 == 0:
            q = r * .72
            tube([(x + q * math.cos(a), y + q * math.sin(a), z + h - .2 * r), (x + q * 1.15 * math.cos(a + .2), y + q * 1.15 * math.sin(a + .2), z + h - 1.0 * r), (x + q * .9 * math.cos(a), y + q * .9 * math.sin(a), z + h - 1.7 * r), (x + q * 1.1 * math.cos(a - .2), y + q * 1.1 * math.sin(a - .2), z + h - 2.3 * r)], .13 * r, shade(col, 1.35), taper=(1, .8, .6, .3))


def g_f(L, c):  # Перлинні тераси: опера китів, сад медуз, перламутровий палац
    pink = '#b8407f'
    with at(2.0, 2.4, 0, rz=112):  # the opera is a whale; its smile is the stage
        lathe([(0, 0), (7.2, 0), (7.0, .8), (0, .9)], SAND, s=(.95, 1.25, 1))
        ball(0, .6, 5.2, 6.0, pink, s=(1, 1.3, .92), seg=56), ball(0, -.3, 4.1, 5.75, '#fdeff2', s=(1, 1.28, .78), seg=56)
        tube([(0, 6.6, 6.0), (0, 9.4, 7.4), (0, 10.8, 10.6)], 2.6, pink, taper=(1.25, .7, .38))
        with at(0, 10.8, 10.8, rx=-20):
            for sx in (-1, 1):
                ball(sx * 2.0, 0, .9, 1.9, pink, s=(1.25, .32, .62), rot=(0, sx * -26, 0), seg=22)
        for sx in (-1, 1):
            ball(sx * 4.75, -3.9, 6.3, .62, '#ffffff', seg=18), ball(sx * 5.0, -4.2, 6.3, .38, DARK, 'gloss', seg=14), ball(sx * 4.6, -4.95, 4.7, .7, '#f29ab8', s=(.6, 1, .6), seg=14)
            with at(sx * 5.6, 1.2, 2.6, ry=sx * 58):
                ball(0, 0, -1.8, 1.4, pink, s=(.4, 1, 1.7), seg=20)
        with at(0, -7.0, .7):  # the stage
            slab(arch(6.0, 4.6), -.5, pink, bevel=.12), slab(arch(5.0, 4.0), -.7, '#7d2450', bevel=.03), slab(arch(3.6, 3.4), -.8, LAMP, 'glow', bevel=.02)
            for sx in (-1, 1):
                sheet([[(sx * (1.1 + 1.4 * u), -.95 - .16 * math.sin(u * 14), .1 + 3.1 * v * (1 - .28 * u)) for v in (0, .5, 1)] for u in [k / 8 for k in range(9)]], '#e0567e', .12)
            box(0, -1.4, -.7, 6.4, 2.6, .8, CREAM, .15)
        tube([(0, -1.4, 10.6), (0, -1.4, 12.4)], .4, BUBBLE, 'gloss'), bubbles(0, -1.4, 12.6, .95, 4, .2, 0)
    lantern(11.6, -6.6), fan(-6.2, 12.2, .7, '#f0a3c4'), coral(12.4, 11.8, .45, ORANGE, depth=1)
    if L >= 2:  # jellyfish lamps
        for x, y, h, r, col in ((-10.0, 5.6, 14.0, 2.9, pink), (-7.4, 10.4, 9.4, 2.1, '#d873a8'), (-12.0, 11.2, 7.4, 1.6, '#e8a0c4'), (7.6, -9.6, 12.4, 2.6, '#d873a8'), (11.4, -10.6, 7.6, 1.7, pink)):
            lathe([(0, 0), (1.5, 0), (1.1, .8), (0, .9)], SAND, pos=(x, y, 0)), jelly(x, y, h, r, col, .6)
        coral(-9.4, 8.2, .5, MINT, depth=1), coral(9.6, -7.6, .5, MINT, depth=1)
    if L >= 3:  # the palace of shells
        nacre = '#f7e9ee'
        with at(-7.2, -7.2, 0):
            for z, r, h in ((0, 6.6, 9.0), (9.0, 5.0, 8.4), (17.4, 3.4, 7.0)):
                lathe([(0, 0), (r, 0), (r * .94, .8), (r * .9, h - 1.0), (r * 1.04, h - .4), (r * 1.04, h), (0, h)], nacre, 'gloss', pos=(0, 0, z), sub=1), ring(0, 0, z + h - .2, r * 1.04, .34, c)
                n = 5 if r > 4 else 4
                for k in range(n):  # fans like a crown round every floor
                    a = 45 + (k - (n - 1) / 2) * (190 / n)
                    b = math.radians(a)
                    with at(r * 1.02 * math.cos(b), r * 1.02 * math.sin(b), z + h - .2, rz=a + 90, rx=10):
                        scallop(r * .62, pink, '#f0a9c8', 7, .4)
                for a in (45,) if r < 4 else (5, 45, 85):
                    b = math.radians(a)
                    with at(r * .93 * math.cos(b), r * .93 * math.sin(b), z + (.8 if z == 0 else 1.6), rz=a + 90):
                        door(2.6, 4.6, c, True) if z == 0 and a == 45 else window(1.5, 3.2, True)
            with at(0, 0, 24.4, rz=CAM):  # an open shell with the great pearl
                with at(0, 1.2, 0, rx=-10):
                    scallop(6.4, pink, '#f7c4da', 9, .6)
                with at(0, .6, .2, rx=74):
                    scallop(3.8, '#f3b3cf', '#fbe0ea', 9, .5)
                pearl(0, -.6, 2.9, 2.0)


GROUPS = {'A': g_a, 'B': g_b, 'C': g_c, 'D': g_d, 'E': g_e, 'F': g_f}


# ---- infrastructure ----

def i_turbine(c):  # припливна турбіна
    lathe([(0, 0), (8.6, 0), (7.6, 1.4), (5.0, 2.2), (0, 2.4)], ROCK, sub=1), rod((0, 0, 1.6), (0, 0, 19.0), 1.5, WALL, 1.05)
    for z in (5.5, 9.0):
        ring(0, 0, z, 1.45, .3, ORANGE)
    with at(0, 0, 20.4, rz=CAM):
        with at(rx=90):
            lathe([(0, -4.4), (1.3, -3.6), (1.9, -1.0), (1.9, 2.0), (1.2, 3.6), (0, 4.0)], TEAL, sub=1)
        slab([(-.2, 1.6), (.2, 1.6), (.2, 4.2), (-.2, 4.2)], .4, ORANGE, bevel=.05), ball(0, -4.0, 0, 1.3, ORANGE, seg=24)
        for a in (0, 120, 240):
            with at(0, -3.7, 0, ry=a + 14):
                sheet([[((1.35 - .85 * t) * u + .5 * math.sin(t * 1.6), -.5 * u * (1 - t), 1.0 + 9.0 * t) for u in (-1, -.3, .4, 1)] for t in (0, .2, .45, .7, .9, 1)], WALL, .42)
                sheet([[((1.35 - .85 * t) * u + .5 * math.sin(t * 1.6), -.5 * u * (1 - t) - .06, 1.0 + 9.0 * t) for u in (-1.03, -.3, .4, 1.03)] for t in (.74, .87, 1.01)], ORANGE, .46)
    box(8.4, 8.4, 0, 5.4, 5.4, 4.0, WALL, .8), lathe([(3.4, 0), (2.4, 1.8), (0, 2.6)], TEAL, pos=(8.4, 8.4, 3.9), sub=1), lathe([(0, 0), (3.4, 0)], c, pos=(8.4, 8.4, 3.9))
    with at(8.4, 11.1, 0, rz=RIGHT):
        door(1.8, 3.0, ORANGE, False)
    with at(11.1, 8.4, 2.0, rz=LEFT):
        port(.9, True)
    coral(-9.4, 9.6, .9, CORAL), fan(9.6, -9.4, .9, PINK), tube([(1.2, 1.2, 1.4), (4.0, 3.4, .5), (6.2, 6.2, .8)], .35, ORANGE)


def i_lift(c):  # ліфт на поверхню: водолазний дзвін між двома щоглами
    lathe([(0, 0), (10.4, 0), (10.0, 1.4), (0, 1.5)], WALL), ring(0, 0, 1.3, 10.0, .4, c)
    for sx in (1, -1):
        with at(sx * 6.6, -sx * 6.6, 1.2):
            rod((0, 0, 0), (0, 0, 27.0), .75, TEAL, .6), lathe([(0, 0), (1.9, 0), (1.5, 1.2), (0, 1.3)], ORANGE)
            for z in (9, 18):
                ring(0, 0, z, .85, .3, ORANGE)
            ball(0, 0, 27.8, 1.15, LAMP, 'glow', seg=20)
    with at(rz=-45):
        rod((-9.4, 0, 26.4), (9.4, 0, 26.4), .7, TEAL), rod((0, -.8, 26.4), (0, .8, 26.4), 1.9, BRASS, kind='metal')
    for o in (-.25, .25):
        rod((o, o, 26.4), (o, o, 18.4), .14, IRON, seg=8)
    with at(0, 0, 7.6, 1.06, rz=CAM):  # the bell
        lathe([(5.0, 0), (5.2, .5), (4.9, 1.0), (4.3, 5.2), (2.9, 8.4), (1.2, 9.6), (0, 9.8)], ORANGE, 'gloss', sub=1), lathe([(0, .4), (5.0, .4)], shade(ORANGE, .7)), ring(0, 0, .7, 5.0, .5, BRASS, 'metal'), ring(0, 0, 7.4, 3.4, .32, BRASS, 'metal'), ring(0, 0, 10.4, .8, .26, BRASS, 'metal', rot=(90, 0, 0))
        for a in (-52, 0, 52):
            b = math.radians(a)
            with at(4.5 * math.sin(b), -4.5 * math.cos(b), 4.0, rz=a, rx=-9):
                port(1.35, True)
    bubbles(6.4, 6.4, 5.0, .9, 6), bubbles(-2, 8, 3, .6, 4)
    with at(9.8, 9.8, 0, rz=CAM):
        box(0, 0, 0, 4.0, 1.8, 1.5, WALL, .3)
    coral(-11, 8.6, .8, PINK), fan(10.8, -4.4, .55, CORAL)


def i_bubble(c):  # млин бульбашок
    lathe([(0, 0), (12.6, 0), (12.2, .6), (0, .7)], SAND, sub=1)
    with at(-4.4, -3.4, 0):  # the mill house
        lathe([(0, 0), (6.2, 0), (5.8, 1.0), (4.9, 11.4), (0, 11.6)], WALL, sub=1), lathe([(6.6, 0), (5.2, 2.2), (2.6, 5.2), (0, 6.6)], TEAL, pos=(0, 0, 11.2), sub=1), lathe([(0, 0), (6.6, 0)], c, pos=(0, 0, 11.2)), ring(0, 0, 6.2, 5.5, .32, c)
        for a, z in ((92, 7.4), (92, 2.2), (0, 7.6)):
            b = math.radians(a)
            with at(5.4 * math.cos(b), 5.4 * math.sin(b), z, rz=a + 90):
                door(2.4, 3.6, ORANGE, False) if z < 3 else port(1.2, True)
        tube([(-1.5, -1.5, 16.0), (-1.5, -1.5, 21.0), (.6, .6, 22.4), (1.6, 1.6, 21.6)], .85, BRASS, 'metal'), bubbles(1.8, 1.8, 24.0, 1.15, 5, .3, -.3)
    with at(5.0, 1.6, 8.2, rz=LEFT + 12):  # the wheel
        for y in (-1.4, 1.4):
            ring(0, y, 0, 6.6, .42, ORANGE, rot=(90, 0, 0)), ring(0, y, 0, 3.2, .28, ORANGE, rot=(90, 0, 0))
        for k in range(10):
            a = 36 * k
            with at(ry=a):
                rod((0, -1.4, 0), (0, -1.4, 6.6), .24, '#b98250'), rod((0, 1.4, 0), (0, 1.4, 6.6), .24, '#b98250'), box(0, 0, 5.4, .35, 3.0, 2.6, '#cf9a63', .08)
                ball(.95, 0, 6.6, .85, BUBBLE, 'gloss', seg=16)
        rod((0, -2.4, 0), (0, 4.6, 0), .8, BRASS, kind='metal')
    bubbles(10.4, 4.6, 4.0, .9, 6), bubbles(8.6, -5.6, 7, .75, 5), coral(-9.4, 10.6, .85, CORAL), kelp(10.6, -9.6, 7.0)


def i_dock(c):  # причал субмарин
    for x, y in ((-9.6, 3.4), (-9.6, 11.4), (-3.4, 11.4), (2.8, 11.4)):
        rod((x, y, 0), (x, y, 5.0), .7, '#b98250')
    box(-9.6, -6.0, 0, 8.0, 12.6, 7.6, WALL, .9), lathe([(7.4, 0), (6.6, 2.4), (4.2, 4.6), (0, 5.6)], TEAL, s=(.62, .94, 1), pos=(-9.6, -6.0, 7.4), sub=1), lathe([(0, 0), (7.4, 0)], c, s=(.62, .94, 1), pos=(-9.6, -6.0, 7.4))
    with at(-5.6, -6.0, 0, rz=LEFT):
        slab(arch(8.4, 6.6), -.4, c, bevel=.1), slab(arch(7.0, 5.7), -.55, '#294550', bevel=.03)
    with at(-9.6, .3, 2.6, rz=RIGHT):
        port(1.3, True)
    box(-4.0, 9.0, 3.6, 14.4, 5.0, .8, '#cf9a63', .15)
    for k in range(7):
        box(-10.0 + 2.0 * k, 9.0, 4.35, 1.6, 5.1, .16, '#dba970', .05)
    for x, y in ((2.6, 11.0), (-9.6, 11.0)):
        rod((x, y, 4.2), (x, y, 8.2), .24, IRON), ball(x, y, 8.9, .9, LAMP, 'glow', seg=18)
    with at(4.8, 1.6, 6.0, 1.2, rz=0, ry=-3):
        submarine('#d8563f')
    for x in (0.4, 8.4):
        box(x, 1.0, 0, 1.4, 5.6, 2.2, ROCK, .3)
    tube([(0, 5.4, 6.6), (.4, 6.8, 5.6), (.4, 7.6, 5.0)], .16, CREAM), bubbles(-6.6, 3.2, 8.5, .7, 4, -.2, .2), coral(11.6, 11.4, .7, PINK), box(-6.4, 10.0, 4.5, 2.0, 2.0, 1.8, ORANGE, .2)


INFRAS = {'turbine': i_turbine, 'lift': i_lift, 'bubble': i_bubble, 'dock': i_dock}
