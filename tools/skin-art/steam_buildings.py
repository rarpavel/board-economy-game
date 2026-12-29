"""Buildings of the steam skin «Мідна гавань» (docs/product/steam-skin.md): a harbour town that runs on steam and winding
keys. Our own world: no machine, airship or automaton of any film, book or game. The kit is clay.py.

Brass is only for details: every group has light walls and big shapes in its own colour, so the six never blur into brown
on brown. Axes are those of render.py: the picture's left is +x, its right is +y, tall things stand at the back (-x, -y);
`rz=CAM` turns a part's -y side to the camera.
"""
import math

from clay import CREAM, DARK, at, ball, box, lathe, ring, rod, shade, sheet, slab, tube

GROUP_COLOURS = {'A': '#ad3a2c', 'B': '#8a6200', 'C': '#1f7350', 'D': '#5f44a8', 'E': '#22659f', 'F': '#9c2f6e'}
INFRA = '#4a5560'  # the infrastructures' rim
WALL, STONE, STEAM = '#fbf1e0', '#e6dccb', '#ffffff'
BRASS, COPPER, VERD, GLASS, LAMP, IRON = '#e0ac48', '#cf7a4e', '#7fb8a2', '#bfe6e4', '#ffd98a', '#57524f'
CAM, LEFT, RIGHT = 135, 90, 180  # turns that make a part's -y side look at the camera, to the +x and to the +y side


# ---- small parts; everything with a face looks to -y ----

def disc(r):
    return [(r * math.cos(k * math.tau / 28), r * math.sin(k * math.tau / 28)) for k in range(28)]


def arch(w, h):
    r = w / 2
    return [(-r, 0)] + [(r * math.cos(math.radians(a)), h - r + r * math.sin(math.radians(a))) for a in range(180, -1, -15)] + [(r, 0)]


def cog(r, t, col, n=10, kind='clay', hub=BRASS):
    """A toothed wheel in the xz plane, `t` thick around y = 0."""
    pts = []
    for k in range(n):
        for q, f in ((-.32, .8), (-.2, 1), (.2, 1), (.32, .8)):
            a = math.tau * (k + q) / n
            pts.append((r * f * math.cos(a), r * f * math.sin(a)))
    with at(0, t / 2, 0):
        slab(pts, -t, col, kind, bevel=min(.12, t * .2))
    ring(0, -t / 2, 0, r * .52, r * .07, shade(col, 1.25), rot=(90, 0, 0))
    ball(0, -t / 2, 0, r * .24, hub, 'metal', s=(1, .6, 1), seg=20)


def clock(r, col=BRASS, hands=(-50, 60)):
    ring(0, -.1, 0, r, r * .13, col, 'metal', rot=(90, 0, 0)), slab(disc(r), -.25, CREAM, bevel=.03)
    for k in range(12):
        a = math.tau * k / 12
        ball(.78 * r * math.cos(a), -.3, .78 * r * math.sin(a), r * (.085 if k % 3 == 0 else .05), DARK, s=(1, .4, 1), seg=10)
    for deg, l, w in ((hands[0], .45, .1), (hands[1], .66, .075)):
        a = math.radians(90 - deg)
        rod((0, -.42, 0), (l * r * math.cos(a), -.42, l * r * math.sin(a)), w * r, DARK, seg=10)
    ball(0, -.45, 0, r * .12, col, 'metal', seg=14)


def door(w, h, col, step=True):
    slab(arch(w + .7, h + .35), -.3, STONE, bevel=.06), slab(arch(w, h), -.5, col, bevel=.08), ball(w * .26, -.6, h * .45, .17, BRASS, 'metal', seg=12)
    if step:
        box(0, -.8, 0, w + 1.2, 1.5, .4, STONE, .1)


def window(w, h, lit=False, frame=BRASS):
    slab(arch(w + .55, h + .3), -.22, frame, bevel=.05), slab(arch(w, h), -.34, LAMP if lit else GLASS, 'glow' if lit else 'gloss', bevel=.03)
    box(0, -.36, 0, .16, .16, h * .95, frame, .03)


def port(r, lit=False, frame=BRASS):
    """A round window."""
    ring(0, -.12, 0, r, r * .24, frame, 'metal', rot=(90, 0, 0)), ball(0, .05, 0, r, LAMP if lit else GLASS, 'glow' if lit else 'gloss', s=(1, .22, 1), seg=22)


def puffs(x, y, z, s=1.0, n=4, dx=-.5, dy=.5):
    """Steam that drifts to the right of the picture."""
    for k in range(n):
        f = k / max(1, n - 1)
        ball(x + dx * k * 1.2 * s, y + dy * k * 1.2 * s, z + k * 1.55 * s, (.75 + .75 * f) * s, STEAM, seg=22)
        if k:
            ball(x + dx * k * 1.2 * s + .7 * s, y + dy * k * 1.2 * s + .3 * s, z + k * 1.55 * s - .35 * s, (.5 + .4 * f) * s, STEAM, seg=18)


def stack(x, y, z, h, r=.8, col=COPPER, steam=0.0):
    """A chimney with collars; steam > 0 lets it puff."""
    rod((x, y, z), (x, y, z + h), r, col, r * .85, kind='metal' if col in (COPPER, BRASS) else 'clay')
    ring(x, y, z + h * .5, r * .95, r * .17, BRASS, 'metal'), lathe([(r * .8, 0), (r * 1.35, .5), (r * 1.35, 1.0), (r * .9, 1.0)], IRON, pos=(x, y, z + h - .3), solid=.1)
    if steam:
        puffs(x, y, z + h + 1.4 * steam, steam)


def pipe(points, r=.42, col=COPPER):
    tube(points, r, col, 'metal')
    for p in (points[0], points[-1]):
        ball(*p, r * 1.45, BRASS, 'metal', seg=16)


def gable(x, y, z, w, d, h, col, over=.7, rz=0):
    """A ridge roof along the local y axis over a w x d box."""
    with at(x, y, z, rz=rz):
        with at(0, d / 2 + over, 0):
            slab([(-w / 2 - over, -.1), (w / 2 + over, -.1), (w / 2 + over, .5), (0, h), (-w / 2 - over, .5)], -(d + 2 * over), col, bevel=.16)
        rod((0, -d / 2 - over, h), (0, d / 2 + over, h), .3, shade(col, 1.3), seg=14)


def key(s=1.0, col=BRASS):
    """A winding key: its shaft goes down from the origin, the bow stands up in the xz plane."""
    with at(s=s):
        rod((0, 0, -1.6), (0, 0, .4), .24, col, kind='metal')
        for sx in (-1, 1):
            ring(sx * .85, 0, .9, .68, .27, col, 'metal', rot=(90, 0, 0))
        ball(0, 0, .55, .42, col, 'metal', seg=16)


def flat():
    """Sharp faces for the part drawn last (a four-sided roof)."""
    import bpy
    for p in list(bpy.context.collection.objects)[-1].data.polygons:
        p.use_smooth = False


def lamp(x, y, h=5.2):
    rod((x, y, 0), (x, y, h), .2, IRON), lathe([(.5, 0), (.75, .2), (.5, .4)], BRASS, 'metal', pos=(x, y, h - .2), solid=.1), ball(x, y, h + .75, .72, LAMP, 'glow', seg=18), lathe([(.8, 0), (0, .8)], IRON, pos=(x, y, h + 1.2), solid=.08)


def bush(x, y, r=1.0, col='#7fae6a'):
    for dx, dy, dz, q in ((0, 0, .6, 1), (.8, -.3, .4, .7), (-.6, .6, .4, .75)):
        ball(x + dx * r, y + dy * r, dz * r, q * r, col if q == 1 else shade(col, 1.12), seg=18)


def airship(col, s=1.0, trim=CREAM, flag=True):
    """A plump airship along local x, its nose at +x, the balloon's middle at the origin."""
    with at(s=s):
        prof = [(0, -8.2), (1.7, -7.4), (3.1, -5.2), (3.85, -2.0), (3.95, 1.4), (3.4, 4.6), (2.1, 7.0), (.7, 8.0), (0, 8.2)]
        with at(ry=90):
            lathe(prof, col, sub=2)
            for z, r in ((-5.2, 3.05), (-1.8, 3.82), (1.7, 3.86), (4.9, 3.18)):
                ring(0, 0, z, r, .24, trim)
            lathe([(1.35, 7.3), (.8, 8.1), (0, 8.5)], BRASS, 'metal', sub=1, solid=.12)
        for rx in (0, 90, 180, 270):
            with at(-6.6, 0, 0, rx=rx):
                slab([(2.0, 1.6), (-.4, 4.4), (-2.4, 4.6), (-1.6, .8)], .4, trim, bevel=.12)
        box(-.2, 0, -6.3, 6.4, 2.3, 2.1, '#b0713f', .5), box(-.2, 0, -4.4, 6.9, 2.7, .4, BRASS, .12, 'metal')
        for sx in (-2, 0, 2):
            for sy in (-1, 1):
                ball(sx - .2, sy * 1.12, -5.1, .5, LAMP, 'glow', s=(1, .3, 1), seg=16)
        for sx in (-2.6, 2.2):
            for sy in (-1, 1):
                rod((sx, sy * 1.1, -4.2), (sx, sy * 1.7, -2.9), .1, IRON, seg=8)
        rod((-3.4, 0, -5.4), (-4.4, 0, -5.4), .3, BRASS, kind='metal')
        for a in (20, 140, 260):
            with at(-4.5, 0, -5.4, rx=a):
                ball(0, 0, .85, .8, trim, s=(.16, .4, 1), seg=14)


# ---- the six groups, levels 1..3 ----

def g_a(L, c):  # Чайний ряд: сонний чайник, цукроварня, самовар
    with at(1.5, 2.0, 0):
        lathe([(0, 0), (4.4, 0), (4.6, .7), (6.0, 2.6), (6.5, 4.9), (5.7, 7.3), (3.9, 8.7), (0, 8.9)], c, 'gloss', sub=1)
        lathe([(4.0, 8.5), (4.3, 8.8), (4.0, 9.2), (3.0, 10.3), (1.0, 11.0), (0, 11.1)], CREAM, sub=1), ball(0, 0, 11.8, .95, BRASS, 'metal')
        ring(0, 0, 4.9, 6.42, .32, CREAM)
        with at(rz=-45):  # the spout to the picture's left, the handle to its right
            tube([(5.6, 0, 3.6), (8.0, 0, 4.4), (8.8, 0, 6.6), (10.2, 0, 8.4)], 1.35, c, 'gloss', taper=(1.35, 1.0, .75, .62))
            ring(10.25, 0, 8.45, .82, .26, BRASS, 'metal', rot=(0, 40, 0))
            tube([(-5.0, 0, 7.4), (-8.0, 0, 8.4), (-9.4, 0, 6.2), (-8.6, 0, 3.6), (-5.8, 0, 2.6)], .78, CREAM)
            puffs(10.9, 0, 10.0, .72, 4, .15, 0)
        with at(6.1 * .707, 6.1 * .707, 0, rz=CAM):
            door(2.8, 4.0, '#5f8f86')
        for a in (2, 88):
            b = math.radians(a)
            with at(6.15 * math.cos(b), 6.15 * math.sin(b), 5.4, rz=a + 90):
                port(1.05, True)
    lamp(12, -3), bush(-3.5, 12, .9), bush(12, 11, .7)
    if L >= 2:  # the sugar mill, its cubes under an awning
        box(-9.2, 4.2, 0, 7, 9, 7, WALL, .3), gable(-9.2, 4.2, 7, 7, 9, 4.2, c)
        for y in (2.0, 6.4):
            with at(-5.7, y, 3.4, rz=LEFT):
                window(1.6, 2.6)
        with at(-9.2, 8.7, 0, rz=RIGHT):
            door(2.2, 3.8, c)
        with at(-9.2, 9.45, 8.6, rz=RIGHT):
            cog(1.5, .4, BRASS, 8, 'metal', CREAM)
        for x, y, z in ((8.4, -9.6, 0), (11.0, -9.6, 0), (9.7, -7.0, 0), (9.3, -9.0, 2.5), (11.4, -6.8, 0), (10.0, -9.4, 5.0)):
            box(x, y, z, 2.4, 2.4, 2.4, '#ffffff', .22, rot=(0, 0, 11 * x))
    if L >= 3:  # the samovar tower
        with at(-7.2, -8.0, 0):
            for a in (45, 135, 225, 315):
                b = math.radians(a)
                ball(3.4 * math.cos(b), 3.4 * math.sin(b), .8, 1.0, BRASS, 'metal', seg=18)
            lathe([(0, 1.4), (4.2, 1.4), (4.2, 2.6), (2.6, 3.6), (2.4, 5.0), (3.4, 6.4), (5.0, 9.5), (5.4, 13.2), (4.6, 15.6), (0, 15.8)], BRASS, 'metal', sub=1)
            ring(0, 0, 13.6, 5.3, .4, c), ring(0, 0, 9.4, 4.95, .3, c)
            lathe([(4.7, 15.5), (4.9, 16.1), (3.6, 17.2), (1.7, 17.8), (1.7, 20.6), (2.3, 21.2), (0, 21.2)], c, sub=1)
            with at(0, 0, 21.0, .34):  # the little teapot that keeps warm on top
                lathe([(0, 0), (4.6, .4), (6.4, 4.4), (4.2, 8.2), (0, 8.8)], CREAM, sub=1), ball(0, 0, 9.4, 1.2, c)
                with at(rz=-45):
                    tube([(5.6, 0, 3.6), (8.0, 0, 5.0), (9.8, 0, 8.0)], 1.2, CREAM, taper=(1.2, 1, .7)), ring(-7.0, 0, 5, 2.6, .7, CREAM, rot=(90, 0, 0))
            with at(5.1 * .707, 5.1 * .707, 11.4, rz=CAM):
                port(1.5, True, CREAM)
            for a in (-45, 135):
                with at(rz=a):
                    ring(5.9, 0, 11.6, 1.4, .36, c, rot=(90, 0, 0))
            with at(rz=45):
                tube([(2.6, 0, 4.6), (4.6, 0, 4.8), (5.0, 0, 3.6)], .42, COPPER, 'metal')
        puffs(-7.2, -8.0, 25.6, .8, 3)


def g_b(L, c):  # Годинниковий берег: майстерня зозуль, маятник, вежа-поспішайка
    roof = '#c48e22'  # the group's amber in light: the band's own tone would read as brown on a roof
    with at(3.0, 3.0, 0, 1.15, rz=CAM):  # a cuckoo clock as big as a house, its face to the camera
        box(0, 0, 0, 8.6, 6.4, 1.0, STONE, .2), box(0, 0, 1.0, 7.8, 5.8, 6.6, WALL, .25)
        with at(0, 3.9, 0):
            slab([(-3.9, 7.4), (3.9, 7.4), (0, 12.2)], -6.8, WALL, bevel=.05)
        for sx in (-1, 1):
            with at(0, 0, 12.6, ry=sx * 48):
                box(sx * 3.55, 0, -.4, 7.6, 8.4, .9, roof, .22)
        with at(0, -2.95, 5.3):
            clock(2.15, hands=(-60, 50))
        with at(0, -2.95, 0):
            slab(arch(2.2, 2.7), -.35, c, bevel=.06)
        slab([(-1.1, 8.3), (1.1, 8.3), (1.1, 10.2), (0, 11.0), (-1.1, 10.2)], -3.2, DARK, bevel=.05)
        with at(0, -4.1, 9.2):  # the bird is out
            ball(0, 0, 0, .95, '#4fa3a8', s=(1, 1.25, 1)), ball(0, -.8, .75, .66, '#4fa3a8'), slab([(-.2, .6), (.2, .6), (0, .95)], -2.1, '#e98a2e', bevel=.04)
            for sx in (-1, 1):
                ball(sx * .32, -1.3, .95, .13, DARK, 'gloss', seg=10), ball(sx * .9, .1, .1, .6, '#3b8489', s=(.35, 1.1, .8))
        for x, z in ((-2.2, -.2), (2.2, .5)):  # pine-cone weights
            rod((x * .7, -3.5, 4), (x * .7, -3.5, 1.6 + z), .06, BRASS, seg=8), ball(x * .7, -3.5, 1.4 + z, .5, COPPER, 'metal', s=(1, 1, 1.5))
    lamp(12.2, -4.5), bush(-2.5, 12, .9), bush(12.4, 11.6, .6)
    if L >= 2:  # the pendulum yard
        with at(6.2, -8.6, 0, rz=CAM):
            for sx in (-1, 1):
                box(sx * 3.3, 0, 0, 1.5, 2.2, 10.0, STONE, .2)
            with at(0, 1.2, 10.0):
                slab([(-4.4, 0), (4.4, 0), (3.2, 2.2), (-3.2, 2.2)], -2.4, roof, bevel=.15)
            with at(0, -.2, 10.4, ry=14):
                rod((0, 0, 0), (0, 0, -7.0), .2, IRON), ball(0, 0, -7.4, 1.55, BRASS, 'metal', s=(1, .45, 1)), cog(1.0, .5, COPPER, 8, 'metal')
        with at(-8.6, 6.2, 0, rz=CAM):
            box(0, 0, 0, 7.4, 5.4, 6.2, WALL, .25), gable(0, 0, 6.2, 5.4, 7.4, 3.8, roof, rz=90)
            for sx in (-1, 1):
                with at(sx * 1.9, -2.7, 2.6):
                    window(1.5, 2.4, True)
    if L >= 3:  # the hasty clock tower
        with at(-7.4, -7.4, 0, rz=CAM):
            box(0, 0, 0, 8.4, 8.4, 2.0, STONE, .3), box(0, 0, 2.0, 7.0, 7.0, 15.4, WALL, .3)
            for z in (6.6, 11.4):
                box(0, 0, z, 7.5, 7.5, .6, c, .12)
            box(0, 0, 17.4, 8.6, 8.6, 1.0, c, .25), box(0, 0, 18.4, 7.6, 7.6, 7.2, WALL, .3), box(0, 0, 25.4, 8.8, 8.8, 1.0, c, .25)
            with at(rz=45):
                lathe([(6.3, 0), (3.9, 3.2), (2.9, 4.0), (0, 9.6)], roof, seg=4, pos=(0, 0, 26.2)), flat()
            ball(0, 0, 35.6, .8, BRASS, 'metal')
            with at(0, -3.85, 22.0):
                clock(3.0, hands=(35, 160))
            with at(0, -3.5, 12.6):
                window(1.8, 3.4, True)
            with at(0, -3.55, 8.9):
                cog(1.9, .5, COPPER, 10, 'metal')
            with at(1.6, -3.6, 7.6, ry=12):
                cog(1.15, .5, BRASS, 8, 'metal', COPPER)
            for sx in (-1, 1):
                with at(sx * 3.5, 0, 22.0, rz=sx * 90):
                    clock(2.4, hands=(35, 160))


def flower(x, y, h, r, col, z=0):
    """A metal flower: a stem with petals round a brass heart, turned to the camera."""
    tube([(x, y, z), (x + .2, y - .2, z + h * .5), (x, y, z + h)], .16 * r + .06, '#4f9a72')
    with at(x, y, z + h, r, rz=CAM, rx=-24):
        for k in range(6):
            a = math.tau * k / 6
            ball(.72 * math.cos(a), 0, .72 * math.sin(a), .46, col, s=(1, .4, 1), seg=16)
        ball(0, -.2, 0, .42, BRASS, 'metal', seg=16)


def butterfly(col, spot, s=1.0):
    """A wind-up butterfly facing the camera, its body along z."""
    with at(s=s):
        for sx in (-1, 1):
            for pts, y in (([(.2, .4), (1.6, 3.4), (4.2, 4.6), (5.4, 3.4), (4.8, 1.4), (2.6, .1)], 0), ([(.2, .1), (2.6, -.2), (4.0, -1.4), (3.6, -3.2), (2.0, -3.4), (.6, -1.6)], .15)):
                with at(0, y, 0, rz=sx * 16):
                    slab([(sx * a, b) for a, b in pts][::sx], .35, col, bevel=.14)
            with at(rz=sx * 16):
                ball(sx * 3.6, -.05, 2.9, .85, spot, s=(1, .25, 1)), ball(sx * 2.6, .1, -1.9, .65, spot, s=(1, .25, 1)), ball(sx * 1.9, -.05, 1.6, .4, BRASS, 'metal', s=(1, .3, 1))
            tube([(sx * .2, -.2, 2.2), (sx * .7, -.4, 3.5), (sx * 1.5, -.5, 4.1)], .11, IRON), ball(sx * 1.5, -.5, 4.1, .24, BRASS, 'metal', seg=12)
        lathe([(0, -2.6), (.55, -1.8), (.7, .2), (.5, 1.4), (0, 1.6)], COPPER, 'metal', sub=1), ball(0, -.1, 2.0, .68, COPPER, 'metal')
        for sx in (-1, 1):
            ball(sx * .28, -.66, 2.15, .17, DARK, 'gloss', seg=10)


def g_c(L, c):  # Механічний сад: дротяна теплиця, заводні метелики, бляшане дерево
    with at(2.0, 2.0, 0):  # the greenhouse: a glass onion on a round base
        lathe([(0, 0), (6.6, 0), (6.6, 1.6), (6.0, 1.8), (0, 1.8)], WALL), ring(0, 0, 1.8, 6.25, .34, c)
        for x, y, h, r, col in ((0, 0, 5.6, 1.7, '#e8785a'), (3.0, .6, 3.4, 1.3, '#f2b63c'), (.4, 3.2, 3.6, 1.3, '#d9679a'), (-2.6, -1, 4.4, 1.2, '#f2b63c'), (3.6, -3, 2.4, 1.1, '#d9679a'), (-3, 3.4, 2.6, 1.1, '#e8785a')):
            flower(x, y, h, r, col, 1.8)
        prof = [(6.0, 1.8), (6.4, 4.4), (5.6, 7.4), (3.4, 9.8), (1.0, 11.4), (.5, 12.4)]
        for k in range(10):
            a = math.tau * k / 10 + .16
            tube([(r * math.cos(a), r * math.sin(a), z) for r, z in prof], .24, c)
        for z, r in ((4.4, 6.4), (7.4, 5.6), (9.8, 3.4)):
            ring(0, 0, z, r, .2, c)
        ball(0, 0, 12.8, .9, BRASS, 'metal')
        with at(6.3 * .707, 6.3 * .707, 0, rz=CAM):
            door(2.6, 4.4, c)
    bush(11.8, -4.4, 1.0, c), bush(-4.4, 11.8, 1.0, c), flower(12, 11, 2.4, .9, '#f2b63c')
    if L >= 2:  # butterflies on springs
        for x, y, h, s, col, spot in ((8.0, -9.0, 9.0, .82, '#3f9a70', '#ffe9b0'), (-9.6, 8.2, 11.6, .92, '#4fae86', '#ffd0c0')):
            lathe([(0, 0), (1.9, 0), (1.7, 1.0), (0, 1.1)], c, pos=(x, y, 0))
            n = 44
            tube([(x + .75 * math.cos(k * .9), y + .75 * math.sin(k * .9), 1.0 + (h - 3.0) * k / n) for k in range(n + 1)], .17, BRASS, 'metal')
            with at(x, y, h, rz=CAM, ry=9 if x > 0 else -7):
                butterfly(col, spot, s)
                with at(0, .9, 0, .6, rx=90):
                    key()
    if L >= 3:  # the tin tree
        with at(-7.4, -7.4, 0):
            lathe([(0, 0), (4.6, 0), (4.3, 1.2), (0, 1.4)], WALL), ring(0, 0, 1.2, 4.2, .3, c)
            tube([(0, 0, 1), (.3, -.3, 7), (0, 0, 13), (0, 0, 19)], 1.35, COPPER, 'metal', taper=(1.4, 1, .8, .4))
            for z in (4, 8.5, 13):
                ring(.1, -.1, z, 1.5, .3, BRASS, 'metal')
            crowns = ((0, 0, 21.5, 4.0), (3.6, -3.2, 16.5, 3.3), (-3.2, 3.6, 17.2, 3.3), (3.4, 3.4, 18.4, 3.0), (-3, -3, 19, 3.2))
            for i, (x, y, z, r) in enumerate(crowns):
                tube([(0, 0, z - 6), (x * .6, y * .6, z - 3), (x, y, z - 1)], .5, COPPER, 'metal'), ball(x, y, z, r * .82, shade(c, .85))
                for k in range(34):
                    t, a = math.acos(1 - 1.7 * (k + .5) / 34), k * 2.4 + i
                    nx, ny, nz = math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t)
                    if nx + ny + nz < -.5:
                        continue
                    ball(x + r * .88 * nx, y + r * .88 * ny, z + r * .88 * nz, 1.02, (c, '#3f9a70', '#62b78c')[k % 3], s=(1, 1, .34), rot=(math.degrees(t) * -math.sin(a), math.degrees(t) * math.cos(a), 0), seg=14)
            for x, y, z in ((5.2, 1.6, 21), (1.6, 5.4, 19.4), (3.0, 3.0, 23.6), (6.2, -2.6, 17.4), (-1, 6.8, 16.8)):
                with at(x, y, z, .95, rz=CAM):
                    cog(1.1, .4, BRASS, 8, 'metal', '#e8785a')


def works(x, y, w, d, h, c, teeth=3):
    """A workshop with a saw-tooth roof, its glass slopes to the +y side."""
    box(x, y, 0, w + .5, d + .5, .9, STONE, .15), box(x, y, 0, w, d, h, WALL, .25), box(x, y, h - .1, w + .7, d + .7, .6, c, .12)
    t = d / teeth
    for k in range(teeth):
        y0 = y - d / 2 + k * t
        with at(x, y0, h + .4, rz=90):
            with at(0, w / 2 + .1, 0):
                slab([(0, 0), (t * .96, 0), (t * .8, 2.9), (t * .6, 3.0)], -(w + .2), c, bevel=.1)


def g_d(L, c):  # Двір винахідників: завод пружин, школа автоматів, бюро диваків
    works(1.0, 2.0, 12.5, 12.5, 6.4, c)
    with at(7.3, -.6, 4.6, rz=LEFT):  # the big cogs on the left wall
        cog(3.5, .7, c, 12)
        with at(4.6, 0, -1.1, ry=11):
            cog(2.0, .7, BRASS, 8, 'metal', COPPER)
    with at(3.6, 8.3, 0, rz=RIGHT):
        door(3.0, 4.4, c)
    for x in (-1.0, -4.2):
        with at(x, 8.3, 2.0, rz=RIGHT):
            window(1.7, 2.8, True)
    pipe([(7.9, 6.8, .6), (7.9, 6.8, 5.2), (6.6, 6.8, 7.6)], .4), bush(12, 11.6, .7), lamp(12.2, -7.2)
    if L >= 2:  # a giant spring that jumps out of its box
        with at(-9.6, 9.2, 0):
            box(0, 0, 0, 6.2, 6.2, 4.6, WALL, .3), box(0, 0, 4.4, 6.8, 6.8, .8, c, .2)
            n = 64
            tube([(2.1 * math.cos(k * .5), 2.1 * math.sin(k * .5), 5.6 + 8.6 * k / n) for k in range(n + 1)], .46, BRASS, 'metal')
            lathe([(0, 0), (3.0, 0), (3.0, .9), (0, 1.0)], c, pos=(0, 0, 14.2)), ball(0, 0, 15.8, 1.1, COPPER, 'metal')
            with at(0, 3.15, 1.2, rz=RIGHT):
                window(1.7, 2.4)
            with at(3.15, 0, 1.2, rz=LEFT):
                window(1.7, 2.4)
    if L >= 3:  # the automaton school: the building is its best pupil
        with at(-7.2, -7.2, 0, rz=CAM):
            box(0, 0, 0, 10.4, 8.0, 1.6, STONE, .25), box(0, 0, 1.6, 9.4, 7.0, 13.0, WALL, 1.1)
            box(0, 0, 13.0, 10.2, 7.8, 1.2, c, .4), rod((0, 0, 14.2), (0, 0, 16.2), 2.0, BRASS, kind='metal')
            box(0, 0, 15.8, 9.4, 7.4, 8.4, c, 1.6), slab([(-3.6, 17.4), (3.6, 17.4), (3.6, 22.6), (-3.6, 22.6)], -4.0, shade(c, .72), bevel=.4)
            for sx in (-1, 1):
                with at(sx * 1.85, -3.95, 20.8):
                    port(1.2, True)
                with at(sx * 4.8, 0, 20.2, ry=sx * 90):
                    lathe([(0, 0), (1.7, 0), (1.5, .8), (.6, 1.1), (0, 1.2)], BRASS, 'metal', sub=1)
                with at(sx * 5.1, 0, 0):
                    tube([(0, 0, 11.8), (sx * 1.7, -.4, 9.4), (sx * 1.2, -1.4, 6.6)], .8, BRASS, 'metal'), ball(sx * 1.2, -1.5, 6.2, 1.15, c)
            for k in range(5):
                box(-2.0 + k, -4.1, 18.0, .72, .3, 1.0, CREAM, .08)
            rod((0, 0, 24), (0, 0, 27), .3, IRON), ball(0, 0, 27.7, 1.0, LAMP, 'glow')
            with at(0, -3.5, 1.6):
                door(2.6, 4.4, c, False)
            with at(0, -3.7, 9.6):
                clock(1.7, hands=(-50, 45))
            for sx in (-1, 1):
                with at(sx * 3.2, -3.5, 4.2):
                    window(1.4, 2.6, True)


def mast(x, y, h, c, r=1.0):
    """A lattice mast with a round deck near its top."""
    for a in (45, 135, 225, 315):
        b = math.radians(a)
        rod((x + 2.6 * r * math.cos(b), y + 2.6 * r * math.sin(b), 0), (x + .7 * r * math.cos(b), y + .7 * r * math.sin(b), h), .34, c)
    for k in range(1, 5):
        f = k / 5
        q = r * (2.6 - 1.9 * f)
        p = [(x + q * math.cos(math.radians(a)), y + q * math.sin(math.radians(a)), h * f) for a in (45, 135, 225, 315)]
        for i in range(4):
            rod(p[i], p[(i + 1) % 4], .2, shade(c, 1.2), seg=10)
    lathe([(0, 0), (2.7 * r, 0), (2.9 * r, .5), (0, .6)], WALL, pos=(x, y, h * .82)), ring(x, y, h * .82 + 1.7, 2.75 * r, .14, BRASS, 'metal')
    for k in range(8):
        b = math.tau * k / 8
        rod((x + 2.75 * r * math.cos(b), y + 2.75 * r * math.sin(b), h * .82 + .5), (x + 2.75 * r * math.cos(b), y + 2.75 * r * math.sin(b), h * .82 + 1.7), .11, BRASS, kind='metal', seg=8)
    ball(x, y, h + .2, .9 * r, BRASS, 'metal')


def pennant(x, y, z, c, s=1.0):
    rod((x, y, z), (x, y, z + 4.2 * s), .16, IRON)
    sheet([[(x - .5 * i * .8 * s, y + .5 * i * .8 * s, z + (4.0 - 1.9 * j * (1 - i / 9)) * s + .14 * math.sin(i * 1.1)) for j in (0, .5, 1)] for i in range(9)], c, .14)


def g_e(L, c):  # Небесні причали: швартова щогла, вітрильна майстерня, дирижабль
    mast(4.6, -4.6, 12.5, c, .95), pennant(4.6, -4.6, 13.0, c, .9)
    box(1.0, 6.4, 0, 10.0, 7.0, 1.0, STONE, .2), box(1.0, 6.4, 0, 9.0, 6.2, 5.4, WALL, .3)  # the harbour house
    with at(1.0, 6.4, 5.4, rz=90):
        lathe([(4.0, 0), (3.7, 1.8), (2.6, 3.2), (0, 3.9)], c, s=(1, 1.4, 1), sub=1), lathe([(0, 0), (4.0, 0)], c, s=(1, 1.4, 1))
    with at(1.0, 9.5, 0, rz=RIGHT):
        door(2.6, 4.0, c)
    for x in (-2.0, 4.0):
        with at(x, 9.5, 2.9, rz=RIGHT):
            port(.95, True)
    with at(5.5, 6.4, 3.0, rz=LEFT):
        port(1.2, True)
    for x, y, col in ((11.2, 3.0, '#d98a4a'), (11.4, 6.0, '#b0713f'), (11.0, 4.5, '#e3b56e')):
        box(x, y, 2.0 if col == '#e3b56e' else 0, 2.5, 2.5, 2.1, col, .2)
    bush(-5.2, 12, .8), lamp(12.2, 11.4)
    if L >= 2:  # the sail loft: a striped sail dries on its roof
        box(-9.0, 5.0, 0, 7.4, 7.4, 8.4, WALL, .3), box(-9.0, 5.0, 8.2, 8.2, 8.2, .8, c, .2)
        for y in (3.2, 6.8):
            with at(-5.3, y, 3.6, rz=LEFT):
                window(1.6, 2.8)
        with at(-9.0, 8.7, 0, rz=RIGHT):
            door(2.4, 4.0, '#d98a4a')
        with at(-9.0, 5.0, 9.0, rz=CAM):
            rod((0, .4, 0), (0, .4, 11.0), .3, '#b0713f'), rod((-4.6, .2, 9.4), (4.6, .2, 9.4), .24, '#b0713f'), rod((-4.6, .2, 1.4), (4.6, .2, 1.4), .24, '#b0713f')
            for k in range(6):
                sheet([[(-4.3 + 8.6 * (k + i / 3) / 6, -.2 - 1.7 * math.sin(math.pi * j / 8) * (.55 + .45 * math.sin(math.pi * (k + i / 3) / 6)), 1.5 + 7.8 * j / 8) for j in range(9)] for i in range(4)], c if k % 2 else CREAM, .16)
    if L >= 3:  # an airship at the mast
        with at(-5.6, -5.6, 24.4, rz=-45, ry=-4):
            airship(c, 1.36)
        mast(-10.6, -10.6, 15.0, c, .8)
        with at(-4.2, -4.2, 0):
            box(0, 0, 0, 6.6, 6.6, 1.2, STONE, .2), box(0, 0, 1.2, 4.4, 4.4, 1.4, '#d98a4a', .2), box(.6, .4, 2.6, 2.6, 2.6, 1.8, '#e3b56e', .2)
        for sx in (-1, 1):
            tube([(-5.6 + sx * 2.4, -5.6 - sx * 2.4, 17.2), (-4.2 + sx * 1.6, -4.2 - sx * 1.6, 1.4)], .1, IRON)


def g_f(L, c):  # Верхній бульвар: паровий орган, латунна обсерваторія, опера-скринька
    with at(2.6, 2.6, 0, 1.14, rz=CAM):  # the organ: pipes in a crescent over a round stage
        box(0, .6, 0, 14.0, 7.4, 1.2, STONE, .3), box(0, 1.4, 1.2, 12.4, 5.0, 4.8, WALL, .3), box(0, 1.4, 5.8, 13.2, 5.8, .9, c, .25)
        hs = (8.6, 7.2, 5.8, 4.6)
        for k in range(-3, 4):
            h, x = hs[abs(k)], k * 1.72
            r = .78
            rod((x, .1 + .12 * k * k, 6.6), (x, .1 + .12 * k * k, 7.8), .35, BRASS, r, kind='metal')
            rod((x, .1 + .12 * k * k, 7.8), (x, .1 + .12 * k * k, 6.6 + h), r, BRASS if k % 2 else c, kind='metal' if k % 2 else 'gloss'), ring(x, .1 + .12 * k * k, 6.6 + h, r * .92, .16, CREAM)
            ball(x, -.62 + .12 * k * k, 8.8, .42, DARK, s=(1, .4, .6), seg=14)
        for k in (-2, 0, 2):
            puffs(k * 1.72, .3, 7.6 + hs[abs(k)], .55, 3, .3, 0)
        box(0, -1.9, 2.7, 6.2, 1.8, .7, c, .12), box(0, -2.2, 3.4, 5.6, 1.1, .22, '#fffdf6', .04)
        for k in range(10):
            box(-2.5 + k * .55, -1.95, 3.6, .22, .6, .16, DARK, .03)
        for sx in (-1, 1):
            with at(sx * 4.6, -1.1, 2.2):
                window(1.5, 2.6, True)
    lamp(12.4, -5.6), lamp(-5.6, 12.4), bush(11.8, 11.8, .7, '#d58fb4')
    if L >= 2:  # the observatory
        with at(-9.0, 5.4, 0):
            lathe([(0, 0), (4.9, 0), (4.9, 1.0), (4.4, 1.2), (4.4, 8.4), (4.9, 8.8), (4.9, 9.6), (0, 9.6)], WALL), ring(0, 0, 9.2, 4.8, .34, c)
            lathe([(4.6 * math.cos(math.radians(a)), 9.6 + 4.6 * math.sin(math.radians(a))) for a in range(0, 91, 9)], c, 'gloss', sub=1)
            with at(0, 0, 11.4, rz=100, rx=-34):
                rod((0, -2.0, 0), (0, -6.6, 0), 1.0, BRASS, 1.25, kind='metal'), rod((0, -6.4, 0), (0, -7.4, 0), 1.5, COPPER, kind='metal'), rod((0, -7.3, 0), (0, -7.5, 0), 1.2, GLASS, kind='gloss')
            with at(4.4 * .707, 4.4 * .707, 0, rz=CAM):
                door(2.2, 3.8, c)
            for a in (0, 90):
                b = math.radians(a)
                with at(4.4 * math.cos(b), 4.4 * math.sin(b), 5.4, rz=a + 90):
                    port(1.0, True)
    if L >= 3:  # the opera: an open music box with a dancer
        with at(-6.8, -6.8, 0, rz=CAM):
            lathe([(0, 0), (7.0, 0), (7.0, 1.2), (0, 1.2)], STONE), lathe([(0, 1.2), (6.0, 1.2), (6.0, 11.4), (6.6, 11.8), (6.6, 12.8), (0, 12.8)], WALL)
            for z in (4.6, 11.9):
                ring(0, 0, z, 6.25, .38, c)
            for a in range(-80, 81, 20):
                with at(6.0 * math.sin(math.radians(a)), -6.0 * math.cos(math.radians(a)), 5.6, rz=a):
                    window(1.3, 4.0, True) if a else door(2.4, 4.4, c, False)
            lathe([(0, 12.8), (5.6, 12.8), (5.4, 13.4), (0, 13.5)], c)
            with at(0, 5.6, 12.8, rx=-14):  # the lid stands open behind the dancer
                with at(0, .5, 7.0):
                    slab(disc(6.7), -1.0, c, bevel=.25), ring(0, -1.0, 0, 5.9, .3, BRASS, 'metal', rot=(90, 0, 0)), slab(disc(5.6), -1.15, '#f6d7e6', bevel=.03)
                    for k in range(8):
                        a = math.tau * k / 8
                        ball(4.4 * math.cos(a), -1.2, 4.4 * math.sin(a), .42, BRASS, 'metal', s=(1, .5, 1), seg=14)
            with at(0, -.4, 13.4, 1.15):
                rod((0, 0, 0), (0, 0, 2.6), .2, '#f3c7a5'), lathe([(2.4, 2.5), (1.6, 3.2), (.55, 3.6), (.6, 4.9), (0, 5.2)], '#ffffff', sub=1), ball(0, 0, 6.0, .72, '#f3c7a5'), ball(0, .15, 6.35, .72, '#7a3f22', s=(1, 1, .85)), ball(0, .2, 7.1, .34, '#7a3f22')
                for sx in (-1, 1):
                    tube([(sx * .5, 0, 4.8), (sx * 1.4, -.2, 5.9), (sx * .5, -.2, 7.8)], .18, '#f3c7a5')
            with at(6.2, -.6, 7.4, ry=90):
                key(1.5)


GROUPS = {'A': g_a, 'B': g_b, 'C': g_c, 'D': g_d, 'E': g_e, 'F': g_f}


# ---- infrastructure ----

def i_rail(c):  # підвісні кабінки
    for x, y in ((9.4, -9.4), (-9.4, 9.4)):
        box(x, y, 0, 5.4, 5.4, 1.4, STONE, .25)
        with at(x, y, 0, rz=CAM):
            for sx in (-1, 1):
                rod((sx * 1.8, 0, 1.2), (sx * .5, 0, 17.4), .5, c)
            for z in (6, 11):
                rod((-1.4 + z * .06, 0, z), (1.4 - z * .06, 0, z), .28, BRASS, kind='metal')
            box(0, 0, 17.0, 4.4, 2.0, 1.0, c, .3)
            with at(0, -.6, 18.6):
                cog(1.9, .7, BRASS, 10, 'metal', COPPER)
    for o in (-.9, .9):
        tube([(9.4 + o, -9.4 + o, 19.2), (4.7 + o, -4.7 + o, 17.9), (o, o, 17.5), (-4.7 + o, 4.7 + o, 17.9), (-9.4 + o, 9.4 + o, 19.2)], .17, IRON)
    with at(1.2, 1.2, 17.4, rz=CAM):
        rod((0, 0, 0), (0, 0, -3.0), .26, IRON), ring(0, 0, .1, .7, .24, BRASS, 'metal', rot=(90, 0, 0))
        lathe([(0, -3.0), (1.6, -3.2), (4.0, -4.2), (4.2, -4.8), (0, -4.8)], '#c8553d', s=(1.15, .8, 1), sub=1)
        lathe([(0, -4.8), (3.8, -4.8), (4.0, -8.4), (3.2, -10.2), (0, -10.5)], WALL, s=(1.15, .8, 1), sub=1), ring(0, 0, -8.6, 3.95, .28, BRASS, 'metal', s=(1.15, .8, 1))
        for x, y, rz in ((0, -3.05, 0), (-2.7, -2.4, -34), (2.7, -2.4, 34)):
            with at(x, y, -6.6, rz=rz):
                port(1.05, True)
    lathe([(0, 0), (4.2, 0), (4.0, 1.0), (0, 1.1)], STONE, pos=(4.6, 4.6, 0)), bush(-2, 11, .9), bush(11.5, -.5, .9)


def i_port(c):  # великий казан
    box(0, 0, 0, 19, 19, 1.2, STONE, .3)
    with at(-1.0, -1.0, 1.2):
        for a in (45, 135, 225, 315):
            b = math.radians(a)
            rod((6.0 * math.cos(b), 6.0 * math.sin(b), 0), (5.0 * math.cos(b), 5.0 * math.sin(b), 4.0), .8, IRON)
        lathe([(0, 1.6), (3.4, 2.0), (6.4, 4.4), (7.4, 8.4), (6.4, 12.6), (3.4, 15.2), (0, 15.8)], COPPER, 'metal', sub=1)
        for z, r in ((5.0, 6.75), (12.0, 6.75)):
            ring(0, 0, z, r, .42, c)
            for k in range(16):
                a = math.tau * k / 16
                ball((r + .4) * math.cos(a), (r + .4) * math.sin(a), z, .26, BRASS, 'metal', seg=10)
        with at(5.1, 5.1, 9.2, rz=CAM):  # the gauge
            ring(0, 0, 0, 2.6, .4, BRASS, 'metal', rot=(90, 0, 0)), slab(disc(2.6), -.3, CREAM, bevel=.03)
            for k, col in enumerate(('#3f9a70', '#3f9a70', '#f2b63c', '#f2b63c', '#d9534f')):
                a = math.radians(200 - 55 * k)
                ball(1.8 * math.cos(a), -.35, 1.8 * math.sin(a), .34, col, s=(1, .4, 1), seg=14)
            rod((0, -.45, 0), (.9, -.45, 1.1), .17, DARK), ball(0, -.5, 0, .3, DARK)
        with at(4.5, 4.5, 3.6, rz=CAM, rx=18):
            port(1.5, True, IRON)
        stack(-1.5, -1.5, 14.6, 7.0, 1.5, c, 1.15)
        pipe([(5.6, -4.0, 11.0), (9.0, -6.4, 11.0), (9.4, -6.8, 6.0), (9.4, -6.8, .4)], .7), pipe([(-4.0, 5.6, 11.0), (-6.4, 9.0, 11.0), (-6.8, 9.4, 6.0), (-6.8, 9.4, .4)], .7)
        for sx in ((9.4, -6.8, 5.0, 90), (-6.8, 9.4, 5.0, 180)):  # valves
            with at(*sx[:3], rz=sx[3]):
                rod((0, 0, 0), (0, -1.3, 0), .25, BRASS, kind='metal'), ring(0, -1.4, 0, 1.05, .24, '#c8553d', rot=(90, 0, 0)), rod((-1, -1.4, 0), (1, -1.4, 0), .14, '#c8553d')
    bush(12, 11.8, .8)


def i_power(c):  # розвідний міст
    lathe([(0, 0), (13.2, 0), (13.2, .3), (0, .35)], '#7fbfb4', 'gloss', s=(1, 1, 1))
    for sx, rz in ((1, -45), (-1, 135)):  # a tower on each bank with its raised leaf
        with at(sx * 8.6, -sx * 8.6, 0):
            box(0, 0, 0, 7.0, 7.0, 2.2, STONE, .35)
            with at(rz=CAM):
                box(0, 0, 2.2, 5.0, 5.0, 11.0, WALL, .3), box(0, 0, 12.8, 6.0, 6.0, 1.0, c, .25)
                with at(rz=45):
                    lathe([(4.3, 0), (0, 5.2)], c, seg=4, pos=(0, 0, 13.7))
                flat()
                ball(0, 0, 19.2, .7, BRASS, 'metal')
                with at(0, -2.5, 8.6):
                    window(1.7, 3.0, True)
                with at(0, -2.7, 4.6):
                    cog(1.8, .6, BRASS, 10, 'metal', COPPER)
        with at(sx * 5.6, -sx * 5.6, 2.4, rz=rz + 180):  # local x points to the middle of the bridge
            with at(ry=-42):
                box(4.2, 0, -.5, 9.4, 5.2, .9, '#b0713f', .15)
                for sy in (-1, 1):
                    rod((0, sy * 2.6, 1.6), (8.6, sy * 2.6, 1.6), .22, c)
                    for k in range(5):
                        rod((.4 + k * 2.0, sy * 2.6, .2), (.4 + k * 2.0, sy * 2.6, 1.6), .18, c, seg=10)
            for sy in (-1, 1):
                tube([(-3.0, sy * 2.2, 10.6), (7.0, sy * 2.4, 5.9)], .16, BRASS, 'metal')
    with at(2.6, 2.6, .3, .8, rz=-45):  # a little tug passes under it
        lathe([(0, 0), (1.9, .2), (2.4, 1.6), (0, 1.6)], '#c8553d', s=(1.7, .8, 1), sub=1), box(-.4, 0, 1.6, 2.4, 1.7, 1.8, CREAM, .25), rod((-1.4, 0, 3.0), (-1.4, 0, 5.0), .45, BRASS, kind='metal'), puffs(-1.4, 0, 5.6, .5, 3, -.6, 0)


def i_tel(c):  # пневмопошта
    box(1.5, 1.5, 0, 13, 13, 1.0, STONE, .25)
    lathe([(0, 0), (5.2, 0), (5.2, 7.4), (0, 7.4)], WALL, pos=(1.5, 1.5, 1.0)), ring(1.5, 1.5, 8.2, 5.3, .5, c)
    lathe([(5.8, 0), (4.4, 2.6), (1.6, 4.2), (0, 4.4)], c, pos=(1.5, 1.5, 8.2), sub=1)
    with at(1.5 + 5.2 * .707, 1.5 + 5.2 * .707, 1.0, rz=CAM):
        door(2.6, 4.2, '#c8553d')
    for a in (0, 90):
        b = math.radians(a)
        with at(1.5 + 5.2 * math.cos(b), 1.5 + 5.2 * math.sin(b), 5.2, rz=a + 90):
            port(1.15, True)
    glass = '#a9dcd8'
    for pts in ([(10.6, -8.6, .6), (10.6, -8.6, 9.0), (8.0, -8.4, 14.0), (2.0, -3.0, 15.4), (1.5, 1.0, 12.4)],
                [(-8.6, 10.6, .6), (-8.6, 10.6, 12.0), (-7.0, 7.0, 18.0), (-1.0, 3.0, 17.4), (1.5, 1.8, 12.4)],
                [(-8.8, -8.8, .6), (-8.8, -8.8, 17.0), (-7.0, -7.0, 23.0), (-1.0, -1.0, 21.0), (1.3, 1.3, 12.6)]):
        smooth = _curve(pts)
        tube(smooth, 1.05, glass, 'gloss')
        for k in range(2, len(smooth) - 2, 5):
            p, q = smooth[k], smooth[k + 1]
            d = [b - a for a, b in zip(p, q)]
            m = math.sqrt(sum(v * v for v in d)) or 1
            rod(tuple(a - .28 * v / m for a, v in zip(p, d)), tuple(a + .28 * v / m for a, v in zip(p, d)), 1.32, BRASS, kind='metal')
        x, y, _ = pts[0]
        lathe([(0, 0), (2.2, 0), (1.9, 1.2), (0, 1.3)], c, pos=(x, y, 0))
    with at(11.4, 11.4, 0, rz=CAM):  # a pillar box with a capsule
        lathe([(0, 0), (1.5, 0), (1.4, 3.4), (1.7, 3.7), (0, 4.7)], '#c8553d', sub=1), box(0, -1.35, 2.5, 1.5, .3, .35, DARK, .05)


def _curve(pts, n=8):
    """A Catmull-Rom line through the points."""
    p = [pts[0], *pts, pts[-1]]
    out = []
    for i in range(1, len(p) - 2):
        for k in range(n):
            t = k / n
            out.append(tuple(.5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t ** 3)
                             for a, b, c, d in zip(p[i - 1], p[i], p[i + 1], p[i + 2])))
    return out + [pts[-1]]


INFRAS = {'rail': i_rail, 'port': i_port, 'power': i_power, 'tel': i_tel}
