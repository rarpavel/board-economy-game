"""Props of the event-card scenes, each modelled around its own origin (feet at z = 0, front to the camera)."""
import math

from clay import (CREAM, DARK, GOLD, GREY, SKIN, WOOD, at, ball, box, circle_pts, hair_cap, head, lathe, ring, rod, shade,
                  sheet, slab, stone, tube)

TILE, LEAF, SAND, GRASS, STONE = '#b84a34', '#7fa055', '#e9cf9c', '#a9bd78', '#c9bda9'
SEA, DEEP = '#4f9aa8', '#3b7f92'


# ---- people: peg figures with a face ----

def person(x, y, top, skin=0, hair='#4a2c1a', style='short', s=1.0, rz=0, pose=('down', 'down'), hat=None, apron=None, z=0):
    """pose = (left, right) arm on the picture: down, up, fwd, hip. Returns nothing; hands end at HAND[pose]."""
    sk = SKIN[skin] if isinstance(skin, int) else skin
    with at(x, y, z, s, rz=rz):
        lathe([(0, 0), (.4, 0), (.47, .08), (.5, .4), (.46, .95), (.3, 1.32), (.12, 1.42), (0, 1.42)], top, s=(1, .85, 1), sub=1)
        if apron:
            lathe([(.5, .1), (.54, .4), (.5, .9), (.42, 1.1)], apron, a0=222, a1=318, solid=.05, s=(1, .87, 1))
        for sx, p in zip((-1, 1), pose):
            hx, hy, hz = HAND[p]
            elbow = {'down': (.62, -.08, .8), 'up': (.78, -.1, 1.25), 'fwd': (.62, -.35, .75), 'hip': (.82, -.05, .78)}[p]
            tube([(sx * .34, 0, 1.15), (sx * elbow[0], *elbow[1:]), (sx * hx, hy, hz)], .135, shade(top, .94), taper=(1.1, 1, .9))
            ball(sx * hx, hy, hz, .15, sk, seg=20)
        with at(0, 0, 1.9, .62):
            head(sk, simple=True)
            if style == 'long':
                ball(0, .35, -.5, .95, hair, s=(1.12, .65, 1.35)), hair_cap(hair, 50, 100, 128)
            elif style == 'bun':
                hair_cap(hair, 48, 90, 118), ball(0, .3, 1.15, .42, hair)
            elif style == 'curly':
                hair_cap(hair, 52, 92, 120)
                for k in range(16):
                    a, t = k * 2.4, math.acos(1 - .95 * (k + .5) / 16)
                    if math.sin(t) * math.sin(a) > -.55 or math.cos(t) > .55:
                        ball(1.05 * math.sin(t) * math.cos(a), 1.05 * math.sin(t) * math.sin(a), 1.08 * math.cos(t), .34, hair, seg=16)
            elif style == 'scarf':
                hair_cap(hair, 46, 128, 128, r=1.1), tube([(-.75, -.45, -.62), (0, -.72, -1.08), (.75, -.45, -.62)], .15, hair)
            else:
                hair_cap(hair, 55, 90, 116, r=.99 if hat else 1.07)
            if hat == 'straw':
                lathe([(0, 1.25), (.62, 1.2), (.86, .66), (1.7, .5), (1.72, .42), (.86, .5)], '#e3c078', sub=1), ring(0, 0, .72, .86, .09, '#c8553d')
            elif hat == 'cap':
                lathe([(0, 1.25), (.6, 1.18), (1.1, .74), (1.14, .42)], '#c8553d', sub=1), ball(0, -1.05, .44, .6, '#a4402b', s=(1.1, .8, .13))
            elif hat == 'helmet':
                lathe([(0, 1.32), (.66, 1.2), (1.12, .72), (1.16, .42), (1.4, .38)], '#f0b429', sub=1), tube([(0, -1.1, .68), (0, -.6, 1.22), (0, .2, 1.33)], .1, '#f7cf6a')


HAND = {'down': (.6, -.2, .45), 'up': (.82, -.2, 1.95), 'fwd': (.3, -.78, .95), 'hip': (.52, -.36, .55)}


def crowd(places, seed=0, pose=None, s=.8, rz=0):
    tops = ['#c8553d', '#2f6f9f', '#3f7d4e', '#8a5a9e', '#d99a2e', '#1f8a8a', '#a83a64']
    hair = ['#4a2c1a', '#1e1a18', '#c0782f', '#6b4a2b', '#8d8d88', '#2b211d', '#8a3f22']
    styles = ['short', 'long', 'bun', 'curly', 'short', 'long', 'curly']
    for i, (x, y) in enumerate(places):
        k = (i * 3 + seed) % 7
        person(x, y, tops[k], (i + seed) % 6, hair[(i + seed) % 7], styles[(i * 2 + seed) % 7], s, rz + (7 if i % 2 else -7),
               pose[i % len(pose)] if pose else ('down', 'down'))


# ---- buildings ----

def window(x, y, z, w, h, glass='#8fbdd0', lit=False, shutters=None):
    box(x, y, z, w, .06, h, '#ffd978' if lit else glass, .01, 'glow' if lit else 'gloss')
    f = .07
    for dx in (-w / 2, 0, w / 2):
        box(x + dx, y - .04, z - f, f if dx else f * .8, .1, h + 2 * f, CREAM, .02)
    for dz in (-f, h, h * .5):
        box(x, y - .04, z + dz, w + f, .1, f if dz != h * .5 else f * .8, CREAM, .02)
    box(x, y - .1, z - .17, w + .3, .2, .1, CREAM, .03)
    if shutters:
        for sx in (-1, 1):
            box(x + sx * (w * .5 + .2), y - .05, z - .04, .3, .08, h + .08, shutters, .03)


def roof(w, d, z, h, col, over=.3, rows=6):
    """A tiled gable roof whose ridge runs along x; the eave faces the camera."""
    for sy in (-1, 1):
        n = math.hypot(d / 2 + over, h)
        ang = math.degrees(math.atan2(h, d / 2 + over))
        for r in range(rows):
            t = (r + .5) / rows
            y, zz = sy * (d / 2 + over) * (1 - t), z - .06 + h * t
            box(0, y, zz, w + 2 * over, n / rows * 1.25, .13, col if r % 2 else shade(col, .9), .05, rot=(-sy * ang + sy * -3 if sy > 0 else ang + 3, 0, 0))
    tube([(-w / 2 - over, 0, z + h + .1), (w / 2 + over, 0, z + h + .1)], .12, shade(col, .8))
    for sx in (-1, 1):
        with at(sx * (w / 2 - .05), 0, 0, rz=90):
            slab([(-d / 2, z), (d / 2, z), (0, z + h)], .1, CREAM, bevel=.01)


def house(wall=CREAM, top=TILE, w=3.2, d=2.4, h=1.9, lit=False, door='#8a5a34', shutters='#2f7f86', chim=True, rh=1.2):
    box(0, 0, 0, w + .16, d + .16, .22, STONE, .05), box(0, 0, .1, w, d, h, wall, .06)
    roof(w, d, h + .1, rh, top)
    y = -d / 2
    box(0, y - .02, .2, .72, .1, 1.3, door, .05), box(0, y - .04, 1.48, .94, .16, .12, CREAM, .03), ball(.22, y - .1, .82, .055, GOLD, 'metal')
    box(0, y - .3, 0, 1.0, .5, .16, STONE, .05)
    for sx in (-1, 1):
        window(sx * w * .33, y, .85, w * .16, .68, lit=lit, shutters=shutters)
    if chim:
        box(w * .28, .25, h + .5, .42, .42, 1.25, '#c7856a', .05), box(w * .28, .25, h + 1.7, .54, .54, .14, '#a86a52', .04)


def stall(col='#c8553d', w=2.6, goods='fruit', closed=False):
    for sx in (-1, 1):
        for y in (-.45, .5):
            rod((sx * w * .46, y, 0), (sx * w * .46, y, 2.15), .06, WOOD)
    box(0, -.1, .0, w, .95, .86, '#c08a58', .05)
    for k in range(5):
        box(-w * .4 + k * w * .2, -.6, .06, w * .19, .06, .72, '#d3a06c', .02)
    box(0, -.12, .86, w + .16, 1.1, .09, '#94623a', .03)
    n = 7
    for i in range(n):  # striped awning with a scalloped edge
        c = col if i % 2 == 0 else CREAM
        x = -w * .56 + (i + .5) * w * 1.12 / n
        ww = w * 1.12 / n
        with at(x, 0, 2.12):
            sheet([[(sx * ww / 2, .62, .55), (sx * ww / 2, 0, .46), (sx * ww / 2, -.9, .02)] for sx in (-1, 0, 1)], c, .08)
            slab(circle_pts(ww / 2, 16, 0, .02, 180, 360), .07, c, bevel=.02)
    if closed:
        box(0, -.55, .95, w * .92, .08, 1.15, '#b9b2a6', .03)
        for k in range(5):
            box(0, -.6, 1.02 + k * .22, w * .9, .05, .05, '#9a9388', .01)
        return
    if goods == 'fruit':
        for j, (x, c) in enumerate(((-w * .32, '#d9534f'), (0, '#e8a33a'), (w * .32, '#8fb04a'))):
            box(x, -.22, .94, w * .28, .72, .16, '#b98a4e', .03)
            for k in range(7):
                ball(x + (k % 3 - 1) * .22, -.42 + (k // 3) * .22, 1.17 + (.1 if k == 6 else 0), .125, c, seg=18)
    elif goods == 'fish':
        box(0, -.2, .94, w * .94, .8, .1, '#dfeef0', .03)
        for k in range(6):
            with at(-w * .38 + k * w * .152, -.32, 1.12, .42, rz=68, rx=80):
                fish('#5f9ea6' if k % 2 else '#d98a6a')


# ---- plants, sky, ground ----

def tree(x, y, s=1.0, c=LEAF, z=0):
    with at(x, y, z, s):
        rod((0, 0, 0), (0, 0, 1.1), .16, '#7a5236', .11)
        for dx, dy, dz, r in ((0, 0, 1.75, .85), (.5, -.15, 1.45, .55), (-.5, .05, 1.4, .58), (.1, -.35, 1.35, .5), (.1, 0, 2.25, .52)):
            ball(dx, dy, dz, r, c if dz > 1.42 else shade(c, .92))


def bush(x, y, s=1.0, c='#8fae62'):
    for dx, r in ((0, .42), (.42, .3), (-.38, .32)):
        ball(x + dx * s, y, r * s * .7, r * s, c, seg=24)


def unshaded(obs):
    """Far things in the sky would drop a smudge of shadow on the backdrop."""
    for ob in obs:
        ob.visible_shadow = False


def cloud(x, y, z, s=1.0, c='#ffffff'):
    far = []
    with at(x, y, z, (s, s * .5, s)):
        for dx, dz, r in ((0, .16, .72), (-.75, -.02, .5), (.75, .0, .54), (-1.25, -.14, .3), (1.3, -.14, .33), (.32, .36, .5)):
            far.append(ball(dx, 0, dz, r, c, seg=28))
        far.append(ball(0, 0, -.24, 1, c, s=(1.5, .6, .26)))
    if y >= 5:
        unshaded(far)


def sun(x, y, z, r=.8, c='#f4c04a'):
    far = [ball(x, y, z, r, c, s=(1, .3, 1))]
    for k in range(12):
        a = k * math.pi / 6
        far.append(rod((x + 1.25 * r * math.cos(a), y, z + 1.25 * r * math.sin(a)), (x + 1.6 * r * math.cos(a), y, z + 1.6 * r * math.sin(a)), .1 * r, c, .05 * r))
    unshaded(far)


def sky(col, z=-12):
    box(0, 12, z, 60, .5, 40, col, 0, 'flat')


def ground(col, y0=-30, y1=12, z=0):
    box(0, (y0 + y1) / 2, z - 1, 70, y1 - y0, 1, col, .02)


def mound(x, y, r, h, col):
    ball(x, y, 0, r, col, s=(1, .75, h / r), seg=48)


def sea(y0=-30, y1=11.9, z=-.02, c=SEA, foam=True, amp=.09):
    nx, ny = 90, 50
    rows = [[(-16 + 32 * i / nx, y0 + (y1 - y0) * j / ny, z + amp * math.sin(i * .55 + 1.4 * math.sin(j * .7)) + amp * .5 * math.sin(j * 1.9))
             for j in range(ny + 1)] for i in range(nx + 1)]
    sheet(rows, c, .02, 'gloss')
    if foam:
        for k, (x, y) in enumerate(((-3.8, 2.5), (3.4, 4.5), (-1.2, 6.5), (4.6, 1.2), (-5.2, 5.5), (1.6, 8))):
            tube([(x - .55, y, z + .1), (x - .2, y, z + .2), (x + .15, y, z + .12), (x + .5, y, z + .2), (x + .8, y, z + .1)], .045, '#eaf6f4', taper=(.2, 1, 1, 1, .2))


def beach(y1=0, col=SAND, wave=.5):
    """Sand in the foreground with a foam line where it meets the sea."""
    n = 40
    edge = [(-14 + 28 * i / n, y1 + wave * math.sin(i * .6)) for i in range(n + 1)]
    sheet([[(x, -30, .12), (x, y - 1.2, .14), (x, y - .4, .08), (x, y, -.12)] for x, y in edge], col, .1)
    tube([(x, y - .05, .05) for x, y in edge], .1, '#f4fbf8')


def garland(z=4.0, y=-1, cols=('#c8553d', GOLD, '#2f7f86'), x0=-6, x1=6, sag=.7, n=13):
    pts = [(x0 + (x1 - x0) * i / n, y, z - sag * math.sin(math.pi * i / n)) for i in range(n + 1)]
    tube(pts, .03, DARK)
    for i in range(1, n):
        x, _, zz = pts[i]
        with at(x, y, zz):
            slab([(-.24, 0), (.24, 0), (0, -.5)], .06, cols[i % len(cols)], bevel=.02)


def firework(x, y, z, r, c, c2=None):
    for k in range(14):
        a = k * math.tau / 14
        q = r * (1 if k % 2 else .72)
        tube([(x + .25 * r * math.cos(a), y, z + .25 * r * math.sin(a)), (x + q * math.cos(a), y, z + q * math.sin(a))], .045 * r + .02, c, 'glow', taper=(.5, 1))
        ball(x + 1.12 * q * math.cos(a), y, z + 1.12 * q * math.sin(a), .07 * r + .02, c2 or c, 'glow', seg=12)


def rain(x0, x1, z0, z1, n=26, y=-2.0, c='#8fc4dc'):
    for k in range(n):
        x, z = x0 + (x1 - x0) * ((k * .618) % 1), z0 + (z1 - z0) * ((k * .377 + .1) % 1)
        tube([(x, y, z), (x - .07, y, z - .3)], .045, c, 'gloss', taper=(.3, 1))


def bolt(x, y, z, s=1.0):
    with at(x, y, z, s):
        slab([(-.1, 0), (.42, 0), (.16, -.62), (.5, -.62), (-.28, -1.75), (-.02, -.88), (-.36, -.88)], .16, '#ffd04a', 'glow')


# ---- things ----

def coin(x, y, z, r=.4, flat=True, rz=0):
    with at(x, y, z, r, rx=0 if flat else 90, rz=0 if flat else rz):
        lathe([(0, 0), (.95, 0), (1, .07), (1, .25), (.95, .32), (.8, .32), (.76, .26), (0, .26)], GOLD, 'metal')
        ball(0, 0, .26, .3, '#f3c65e', 'metal', s=(1, 1, .3), seg=20)


def coins(x, y, n=4, r=.4, z=0):
    for k in range(n):
        coin(x + .05 * math.sin(k * 2.3), y + .05 * math.cos(k * 1.7), z + k * .32 * r, r)


def fish(c='#5f9ea6'):
    """Lies along x in the x-z plane, nose to the left."""
    ball(0, 0, 0, 1, c, s=(1, .32, .5)), ball(0, -.05, -.13, .86, shade(c, 1.35), s=(1, .3, .4))
    slab([(.8, 0), (1.5, .5), (1.34, 0), (1.5, -.5)], .12, shade(c, .82)), slab([(-.2, .42), (.35, .8), (.45, .4)], .1, shade(c, .82))
    ball(-.62, -.24, .1, .1, '#ffffff', seg=16), ball(-.64, -.31, .1, .06, '#201a18', 'gloss', seg=16)


def dolphin(x, y, z, s=1.0, flip=False, tilt=0):
    c, b = '#5f86a6', '#dbe8ee'
    with at(x, y, z, (-s if flip else s, s, s), ry=tilt):
        path = [(-1.7, 0, -.55), (-1.0, 0, .1), (0, 0, .42), (.95, 0, .22), (1.5, 0, -.12)]
        tube(path, .46, c, taper=(.22, .7, 1, .82, .5))
        tube([(p[0], -.12, p[2] - .16) for p in path[1:]], .36, b, taper=(.45, .95, .85, .4))
        tube([(1.5, 0, -.14), (2.0, -.02, -.32)], .17, c, taper=(1, .7))
        slab([(-.25, .75), (.4, .8), (-.35, 1.4)], .14, c, bevel=.06)
        with at(-1.75, 0, -.6, rx=75, ry=0):
            slab([(0, 0), (-.7, .55), (-.45, 0), (-.7, -.55)], .12, c, bevel=.05)
        slab([(.35, .1), (.8, -.05), (.1, -.6)], .1, shade(c, .88), bevel=.04)
        ball(1.22, -.36, .06, .075, '#1d1a19', 'gloss', seg=16)


def boat(hull='#c8553d', sail=CREAM, mast=True, stripe=None):
    n, rows = 24, []
    for i in range(n + 1):
        t = -1 + 2 * i / n
        w = .62 * (1 - abs(t) ** 2.6) + .02
        zt = .78 + .35 * t * t
        x = 1.75 * t
        rows.append([(x, -w, zt), (x * .97, -w * .92, zt * .55), (x * .86, -w * .45, .06), (x * .84, 0, 0),
                     (x * .86, w * .45, .06), (x * .97, w * .92, zt * .55), (x, w, zt)])
    sheet(rows, hull, .1)
    sheet([[(p[0][0], p[0][1] * .9, .6), (p[6][0], p[6][1] * .9, .6)] for p in rows], '#c99a64', .06)
    for k in (0, 6):
        tube([r[k] for r in rows[::3]], .075, stripe or CREAM)
    if mast:
        rod((0, 0, .6), (0, 0, 4.1), .07, WOOD)
        for pts, c in (([(.1, 1.05), (1.65, 1.15), (.1, 4.0)], sail), ([(-.1, 1.15), (-1.3, 1.25), (-.1, 3.5)], shade(sail, .95))):
            sail_sheet(pts, c)


def sail_sheet(pts, c, belly=.35):
    a, b, t = pts
    rows = []
    for i in range(11):
        u = i / 10
        row = []
        for j in range(11):
            v = j / 10
            x = (a[0] + (b[0] - a[0]) * u) * (1 - v) + t[0] * v
            z = (a[1] + (b[1] - a[1]) * u) * (1 - v) + t[1] * v
            row.append((x, -belly * math.sin(math.pi * u) * math.sin(math.pi * min(1, v + .15)), z))
        rows.append(row)
    sheet(rows, c, .06)


def car(c='#2f6f9f', load=False, driver=None):
    """Side view, nose to the right: a small rounded city car of no real make."""
    body = [(-1.75, .42), (-1.8, .95), (-1.5, 1.16), (1.25, 1.12), (1.75, .95), (1.82, .5), (1.7, .4)]
    cab = [(-1.35, 1.1), (-1.05, 1.88), (-.8, 1.98), (.35, 1.98), (.6, 1.88), (1.05, 1.1)]
    with at(0, -.8, 0):
        slab(body, 1.6, c, bevel=.2)
    with at(0, -.68, 0):
        slab(cab, 1.36, shade(c, 1.08), bevel=.16)
        for pts in ([(-1.12, 1.18), (-.92, 1.78), (-.32, 1.8), (-.32, 1.18)], [(-.18, 1.18), (-.18, 1.8), (.42, 1.78), (.82, 1.18)]):
            with at(0, -.03, 0):
                slab(pts, .06, '#a9d0dc', 'gloss', bevel=.02)
    for x in (-1.08, 1.08):
        for y in (-.78, .72):
            rod((x, y - .14, .42), (x, y + .14, .42), .42, '#3a3634', bevel=.08), rod((x, y - .19, .42), (x, y + .0, .42), .2, '#d9d4c8')
    ball(1.76, -.5, .82, .16, '#ffe9a8', 'glow', s=(.6, 1, 1)), ball(-1.78, -.5, .85, .12, '#d9534f', s=(.6, 1, 1))
    box(-.25, -.83, .86, .26, .05, .07, CREAM, .02), box(0, -.84, .5, 2.9, .06, .1, shade(c, .8), .02)
    if driver is not None:
        with at(.12, -.86, 1.5, .26):
            head(SKIN[driver], simple=True), hair_cap('#4a2c1a', 55, 90, 116)
    if load:
        box(-.25, 0, 2.02, 1.9, 1.1, .08, DARK, .02)
        with at(-.65, 0, 2.1, .72):
            suitcase('#c8553d')
        with at(.4, 0, 2.1, .6):
            suitcase('#e2a83a')
        with at(-.55, 0, 2.86, .5):
            suitcase('#3f7d4e')


def suitcase(c='#c8553d', stickers=True):
    box(0, 0, .06, 1.4, .56, 1.0, c, .13)
    for x in (-.42, .42):
        box(x, 0, .05, .13, .6, 1.03, shade(c, .72), .04), box(x, -.31, .62, .2, .06, .14, GOLD, .02, 'metal')
    tube([(-.24, 0, 1.06), (-.2, 0, 1.28), (.2, 0, 1.28), (.24, 0, 1.06)], .06, shade(c, .62))
    if stickers:
        ball(.02, -.28, .5, .2, CREAM, s=(1, .15, 1), seg=20)


def bicycle(c='#2f6f9f'):
    for x in (-1.2, 1.2):
        ring(x, 0, .85, .8, .085, DARK, rot=(90, 0, 0)), ring(x, 0, .85, .7, .03, GREY, 'metal', rot=(90, 0, 0))
        for k in range(8):
            a = k * math.pi / 4
            rod((x, 0, .85), (x + .72 * math.cos(a), 0, .85 + .72 * math.sin(a)), .018, '#d5d8da', kind='metal', seg=8)
        rod((x, -.1, .85), (x, .1, .85), .1, GREY, kind='metal')
    f = {'r': (-1.2, 0, .85), 'b': (-.15, 0, .8), 's': (-.5, 0, 1.75), 'h': (.8, 0, 1.8), 'w': (1.2, 0, .85)}
    for a, b in ('rb', 'rs', 'bs', 'sh', 'bh', 'hw'):
        rod(f[a], f[b], .075, c)
    rod((-.5, 0, 1.75), (-.6, 0, 2.05), .055, GREY, kind='metal'), ball(-.68, 0, 2.12, .3, '#7a4a2a', s=(1.25, .7, .42))
    tube([(.8, 0, 1.8), (.74, 0, 2.2), (1.0, -.35, 2.28)], .055, GREY, 'metal'), rod((1.0, -.3, 2.28), (.72, -.62, 2.22), .085, DARK)
    ring(-.15, -.12, .8, .24, .05, '#c99a2e', 'metal', rot=(90, 0, 0))
    rod((-.15, -.14, .8), (.1, -.2, .5), .04, GREY, kind='metal'), box(.12, -.26, .44, .3, .16, .07, DARK, .02)
    with at(1.32, 0, 1.55, .62):
        box(0, -.1, 0, .9, .9, .7, '#c89a5e', .08)


def ladder(h=4.0, w=.9, c='#c08a58'):
    for sx in (-1, 1):
        rod((sx * w / 2, 0, 0), (sx * w / 2 * .86, 0, h), .09, c)
    n = int(h / .5)
    for k in range(1, n):
        rod((-w / 2, 0, k * h / n), (w / 2, 0, k * h / n), .065, shade(c, .85))


def bucket(c='#7fa7c6', fill=None):
    lathe([(0, 0), (.42, 0), (.58, .95), (.62, .98)], c, solid=.06), ring(0, 0, .97, .6, .05, shade(c, .8))
    tube([(-.6, 0, .92), (-.4, -.3, 1.4), (.4, -.3, 1.4), (.6, 0, .92)], .035, GREY, 'metal')
    if fill:
        lathe([(0, .8), (.52, .8)], fill, 'gloss')


def basket(goods=()):
    lathe([(0, 0), (.85, 0), (1.12, .8)], '#b98a4e', solid=.1)
    for z, r in ((.12, .9), (.34, .97), (.56, 1.05), (.8, 1.13)):
        ring(0, 0, z, r, .085, '#9c7036' if z != .34 else '#c99a5c')
    tube([(-1.1, 0, .8), (-.75, 0, 1.85), (0, 0, 2.2), (.75, 0, 1.85), (1.1, 0, .8)], .09, '#9c7036')


def paper(w=1.2, h=1.6, lines=4, seal=False, c='#fffaf0'):
    """A standing sheet, bottom at z = 0, its front to the camera; the lines stand for text."""
    box(0, 0, 0, w, .06, h, c, .02)
    for k in range(lines):
        ww = w * (.7 if k % 3 else .5)
        box(-(w * .7 - ww) / 2, -.045, h * .84 - k * h * .13, ww, .03, .055, '#b9a58a' if k else '#8a6a4a', .01)
    if seal:
        for sx in (-1, 1):
            with at(w * .24 + sx * .07, -.05, h * .12, ry=sx * -14):
                slab([(-.08, .1), (.08, .1), (.08, -.3), (0, -.2), (-.08, -.3)], .03, '#a4402b', bevel=.005)
        rod((w * .24, -.02, h * .17), (w * .24, -.12, h * .17), .19, '#c8553d'), ball(w * .24, -.12, h * .17, .11, '#dc7a5e', s=(1, .3, 1), seg=20)


def envelope(w=2.2, h=1.45, seal='#c8553d', c=CREAM):
    box(0, 0, 0, w, .14, h, c, .05)
    with at(0, -.1, 0):
        slab([(-w / 2 + .05, h - .03), (w / 2 - .05, h - .03), (0, h * .38)], .07, shade(c, .93), bevel=.03)
        for sx in (-1, 1):
            tube([(sx * (w / 2 - .06), .01, .07), (sx * .18, .01, h * .46)], .025, shade(c, .82))
    ball(0, -.13, h * .44, .24, seal, s=(1, .4, 1)), ring(0, -.2, h * .44, .13, .03, shade(seal, .8), rot=(90, 0, 0))


def gavel():
    """Head along x, handle down; the head's middle at the origin."""
    rod((-.62, 0, 0), (.62, 0, 0), .34, '#a8703f')
    for x in (-.45, .45):
        rod((x - .07, 0, 0), (x + .07, 0, 0), .375, GOLD, kind='metal')
    rod((0, 0, -.2), (0, 0, -2.0), .1, '#8a5a34'), ball(0, 0, -2.0, .15, '#8a5a34')


def hammer():
    rod((0, 0, -.5), (0, 0, .5), .07, '#b07a45'), rod((-.24, 0, .5), (.26, 0, .5), .13, '#8b9299', kind='metal')


def planks(n=4, w=2.4):
    for k in range(n):
        for j in range(3):
            box((k % 2) * .1 - .05, -.32 + j * .32, k * .17, w, .29, .15, ('#c99763', '#b98250', '#d6a772')[(k + j) % 3], .03)


def logs(rows=3, l=2.4, r=.24):
    for k in range(rows):
        for j in range(rows + 1 - k):
            y, z = -.7 + j * 2 * r + k * r, r + k * r * 1.72
            rod((-l / 2, y, z), (l / 2, y, z), r, '#9c6b42')
            for sx in (-1, 1):
                rod((sx * l / 2, y, z), (sx * (l / 2 + .03), y, z), r * .82, '#e2bd8a')


def bricks(cols, rows, c='#c96a48', w=.62, h=.3, d=.4):
    for r in range(rows):
        for k in range(cols - r % 2):
            box((k - (cols - 1) / 2 + (r % 2) * .5) * w, 0, r * h, w * .94, d, h * .9, c if (r + k) % 3 else shade(c, .88), .04)


def crane(h=5.0, reach=3.4):
    c = '#e2a83a'
    for sx in (-.28, .28):
        for y in (-.28, .28):
            rod((sx, y, 0), (sx, y, h), .06, c)
    for k in range(int(h / .6)):
        z = k * .6
        rod((-.28, -.28, z), (.28, -.28, z + .6), .035, shade(c, .85)), rod((.28, -.28, z), (.28, .28, z + .6), .035, shade(c, .85))
    box(0, 0, h - .1, .9, .8, .75, c, .08), box(.1, -.42, h + .1, .5, .05, .4, '#a9d0dc', .02, 'gloss')
    for z in (h + .75, h + 1.15):
        rod((-1.5, 0, z), (reach, 0, z - (.0 if z < h + 1 else 0)), .06, c)
    for k in range(9):
        x = -1.5 + k * (reach + 1.5) / 9
        rod((x, 0, h + .75), (x + (reach + 1.5) / 18, 0, h + 1.15), .035, shade(c, .85)), rod((x + (reach + 1.5) / 18, 0, h + 1.15), (x + (reach + 1.5) / 9, 0, h + .75), .035, shade(c, .85))
    box(-1.3, 0, h + .2, .7, .6, .6, GREY, .06)
    x = reach * .8
    rod((x, 0, h + .75), (x, 0, h - 1.0), .025, DARK)
    with at(x, 0, h - 1.55, .5):
        planks(3, 2.2)


def lighthouse(h=3.6, c='#c8553d'):
    n = 5
    for k in range(n):
        r0, r1 = .8 - .3 * k / n, .8 - .3 * (k + 1) / n
        rod((0, 0, h * k / n), (0, 0, h * (k + 1) / n), r0, c if k % 2 == 0 else CREAM, r1, bevel=.03)
    rod((0, 0, h), (0, 0, h + .12), .72, DARK), rod((0, 0, h + .12), (0, 0, h + .8), .36, '#ffe08a', kind='glow')
    rod((0, 0, h + .8), (0, 0, h + 1.35), .55, c, .04)


def balloon(c='#c8553d', c2=CREAM):
    n, m = 64, 20
    prof = [(math.sin(math.pi * (j / m) ** .82) * 1.75 if j < m else .0, 0) for j in range(m + 1)]
    for g in range(8):
        rows = []
        for i in range(9):
            a = math.tau * (g + i / 8) / 8
            bulge = 1 + .035 * math.sin(math.pi * i / 8)
            rows.append([(max(.32 if j == m else .02, prof[j][0]) * bulge * math.cos(a), max(.32 if j == m else .02, prof[j][0]) * bulge * math.sin(a),
                          4.9 - 3.7 * j / m) for j in range(m + 1)])
        sheet(rows, c if g % 2 else c2, .05)
    for sx in (-1, 1):
        for sy in (-1, 1):
            rod((sx * .3, sy * .3, 1.25), (sx * .42, sy * .36, .55), .025, DARK)
    box(0, 0, -.2, 1.0, .85, .7, '#b98a4e', .08)
    for z in (-.05, .15, .35):
        box(0, 0, z, 1.05, .9, .07, '#9c7036', .02)
    box(0, 0, .48, 1.12, .97, .1, '#7a4a2a', .04)


def wind(x, y, z, s=1.0, c='#ffffff'):
    with at(x, y, z, s):
        for dz, l in ((0, 2.0), (-.55, 1.5)):
            pts = [(-l, 0, dz), (-l * .4, 0, dz + .06), (.4, 0, dz)] + \
                  [(.4 + .42 * math.sin(math.radians(a)), 0, dz + .42 - .42 * math.cos(math.radians(a))) for a in (60, 130, 200, 262)]
            tube(pts, .085, c, taper=(.2, .8, 1, 1, .9, .8, .5))


def gull(x, y, z, s=1.0, flying=True, rz=0):
    with at(x, y, z, s, rz=rz):
        ball(0, 0, 0, 1, '#fbf8f1', s=(1.1, .55, .58), rot=(0, -8, 0)), ball(-.95, 0, .42, .46, '#fbf8f1')
        rod((-1.32, 0, .38), (-1.86, 0, .22), .15, '#eda43a', .03), ball(-1.1, -.36, .54, .085, '#201a18', 'gloss', seg=16)
        slab([(.8, .15), (1.6, .3), (1.6, -.12), (.85, -.25)], .18, '#5a5f66', bevel=.05)
        for sy in ((-1, 1) if flying else ()):
            tube([(.05, sy * .3, .25), (.2, sy * .7, 1.0), (.65, sy * .9, 1.75)], .4, '#aeb6bd' if sy < 0 else '#99a2aa', taper=(1, .8, .15))
            ball(.68, sy * .92, 1.82, .13, '#3f4349', seg=14)


def gem(x, y, z, s, c='#e8952a'):
    """A water-worn lump of amber: a rough stone with soft edges and light inside."""
    with at(x, y, z, s, rz=20):
        stone(0, 0, .5, .62, c, (1.15, .9, .85), 1), stone(.42, -.08, .34, .4, shade(c, 1.08), (1, .9, .8), 5)


def dumplings(n=9):
    lathe([(0, 0), (.7, 0), (.78, .1), (1.35, .55), (1.75, .85), (1.7, .9), (1.3, .62), (0, .5)], '#2f7f86', sub=1)
    ring(0, 0, .86, 1.72, .06, CREAM)
    spots = [(-.85, -.35, .72, 10), (0, -.7, .7, -6), (.85, -.35, .72, 24), (-.5, .45, .74, 160), (.5, .45, .74, 200),
             (-.45, -.15, 1.05, -18), (.45, -.2, 1.05, 22), (0, .3, 1.1, 170), (0, -.1, 1.42, 6)]
    for x, y, z, rz in spots[:n]:
        with at(x, y, z, .62, rz=rz, rx=-24):
            ball(0, 0, .12, .8, '#fbeed4', s=(1.15, .62, .62))
            for k in range(13):  # the pinched edge
                a = math.radians(188 - 196 * k / 12)
                ball(.9 * math.cos(a), -.02, .14 + .5 * math.sin(a), .13, '#f6e3bd', s=(.75, 1.1, 1.05), rot=(0, 90 - math.degrees(a) + 28, 0), seg=14)


def volcano(x, y, s=1.0, glow=True):
    with at(x, y, 0, s):
        lathe([(3.4, 0), (2.5, .7), (1.5, 2.0), (.95, 3.1), (.75, 3.3), (.55, 3.1), (0, 2.8)], '#8f6a55', sub=1)
        lathe([(0, 2.95), (.6, 3.05)], '#f28a3a', 'glow' if glow else 'clay')
        for a, l in ((-70, 1.6), (-105, 1.1), (-40, .9)):
            c, q = math.cos(math.radians(a)), math.sin(math.radians(a))
            tube([(.78 * c, .78 * q, 3.3), (1.05 * c, 1.05 * q, 2.95), ((1.05 + l * .35) * c, (1.05 + l * .35) * q, 2.9 - l * .75)], .16, '#f28a3a', 'glow' if glow else 'clay', taper=(.8, 1, .6))
