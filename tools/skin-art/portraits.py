"""The 12 role characters as clay busts (issues 87, 210), 4:5, opaque. Each one is told apart by hair, headwear, clothes
and the tool of the trade, not by colour alone. No top hat, monocle or white moustache (trade dress, D41).

    python3 tools/skin-art/portraits.py <png_dir> [ua:builder island:traveler fantasy ...] [w=480] [samples=64]

A later skin keeps its cast in its own module, <skin>_art.py: CAST = {role: (background, skin, dress, brow)}. A brow of None
leaves the head to the dress function too.
"""
import importlib
import math
import sys

from clay import (CREAM, DARK, GOLD, GREY, SKIN, WOOD, at, ball, box, camera, circle_pts, hair_cap, head, lathe, light,
                  reset, ring, rod, shade, sheet, shoot, slab, tube)

TORSO = [(.34, -.75), (.4, -.98), (.62, -1.1), (1.08, -1.28), (1.36, -1.62), (1.46, -2.2), (1.5, -3.4), (1.5, -7)]
FLAT = (1, .66, 1)


def torso(col, skin, left=True):
    rod((0, .02, -.6), (0, .02, -1.25), .36, skin)
    lathe(TORSO, col, s=FLAT, sub=1)
    if left:  # the arm that holds nothing hangs down
        tube([(-1.16, .05, -1.62), (-1.62, -.12, -2.5), (-1.6, -.35, -3.6)], .36, col, taper=(1.05, 1, .9))


def on_torso(a, z, out=.03):
    """A point on the front of the torso: angle in degrees from straight ahead, height."""
    (r0, z0), (r1, z1) = next((p, q) for p, q in zip(TORSO, TORSO[1:]) if q[1] <= z <= p[1])
    rr = r0 + (r1 - r0) * (z - z0) / (z1 - z0) + out
    return rr * math.sin(math.radians(a)), -rr * math.cos(math.radians(a)) * FLAT[1], z


def vest(col, gap=30):
    lathe([(r + .07, z) for r, z in TORSO[2:]], col, a0=270 + gap, a1=630 - gap, solid=.1, s=FLAT, sub=1)


def collar(col):
    for sx in (-1, 1):
        with at(sx * .23, -.5, -1.04, ry=sx * 28, rx=-24):
            slab([(-.2, .16), (.2, .16), (.12 * -sx, -.3)], .09, col)


def arm(col, skin, hand, elbow=(1.55, -.35, -2.5), r=.34):
    tube([(1.2, .05, -1.65), elbow, tuple(h * .8 + e * .2 for h, e in zip(hand, elbow))], r, col, taper=(1.1, 1, .85))
    ball(*hand, .3, skin, s=(1, .95, .95))
    for k in range(3):
        ball(hand[0] - .16, hand[1] - .16, hand[2] + .15 - k * .15, .1, skin, s=(1.3, 1, .8))


def glasses(col=DARK):
    for sx in (-1, 1):
        ring(sx * .37, -1.0, .05, .25, .035, col, 'gloss', rot=(90, 0, sx * 14))
        tube([(sx * .62, -.92, .07), (sx * .95, -.45, .1), (sx * 1.02, 0, .08)], .03, col)
    tube([(-.13, -1.06, .09), (0, -1.09, .12), (.13, -1.06, .09)], .032, col)


def gavel(s=1.0):
    with at(s=s):
        rod((0, 0, -.7), (0, 0, .55), .09, '#8a5a34')
        rod((-.5, 0, .75), (.5, 0, .75), .28, '#a8703f')
        for x in (-.36, .36):
            rod((x - .05, 0, .75), (x + .05, 0, .75), .31, GOLD)


# ---- Україна ----

def ua_builder(skin):  # Степан, муляр: кепка, вуса, кельма і цеглина
    hair_cap('#6b4a2b', 70, 88, 118)
    lathe([(.0, .98), (.5, .95), (.98, .72), (1.2, .5), (1.14, .36)], '#8c6f4e', sub=1)  # flat cap
    ball(0, -.9, .42, .62, '#7a5f42', s=(1.25, .75, .16), rot=(14, 0, 0))
    ball(0, 0, 1.0, .1, '#7a5f42')
    for sx in (-1, 1):
        tube([(0, -1.04, -.25), (sx * .22, -1.02, -.3), (sx * .43, -.9, -.25)], .1, '#6b4a2b', taper=(1, .95, .3))
    torso('#c8553d', skin, left=False), collar('#dc7a5e'), vest('#4e6b7c', 24)
    arm('#c8553d', skin, (1.08, -1.15, -1.72))
    with at(1.0, -1.25, -1.62, rz=-8, ry=14):  # trowel
        rod((0, 0, -.25), (0, 0, .3), .1, '#8a5a34')
        tube([(0, 0, .3), (0, .03, .5), (0, -.05, .62)], .045, GREY, 'metal')
        slab([(-.36, .6), (.36, .6), (0, 1.42)], .07, '#b7bec4', 'metal')
    tube([(-1.2, .05, -1.65), (-1.62, -.4, -2.45), (-1.2, -1.2, -2.3)], .34, '#c8553d')
    ball(-1.0, -1.35, -2.25, .3, skin)
    with at(-.95, -1.45, -1.98, rz=14):
        for x, z in ((0, 0), (.1, .32)):
            box(x, 0, z, .98, .52, .29, '#b5563a', .06)


def ua_negotiator(skin):  # Оксана, крамарка: коса вінком, фартух, намисто, рахівниця товару — кошик яблук
    hair = '#5a3520'
    hair_cap(hair, 48, 92, 122, waves=18, depth=.012)
    n = 15
    for i in range(n):  # braid crown
        a = math.pi * (i / (n - 1))
        with at(1.02 * math.cos(a), -.18, .42 + .72 * math.sin(a), ry=-math.degrees(a) + 90, rz=20 if i % 2 else -20):
            ball(0, 0, 0, .2, hair, s=(1.25, 1, .85))
    for x, c in ((-.5, '#d9534f'), (-.32, GOLD), (.55, '#d9534f')):
        ball(x, -.52 if x < 0 else -.45, .98, .13, c)
    torso(CREAM, skin)
    for k in range(9):  # beads
        a = math.radians(200 + k * 17.5)
        ball(.52 * math.cos(a), -.12 + .5 * math.sin(a), -1.06 - .1 * math.sin(math.radians(k * 22.5)), .095, '#c0392b', 'gloss')
    lathe([(1.2, -1.62), (1.4, -1.82), (1.54, -2.2), (1.58, -7)], '#3f7d4e', a0=232, a1=308, solid=.09, s=FLAT, sub=1)
    for sx in (-1, 1):
        tube([(sx * .62, -.72, -1.8), (sx * .72, -.62, -1.38), (sx * .72, -.1, -1.2)], .08, '#3f7d4e')
    for a in (-54, 54):  # embroidery beside the apron's bib
        for k in range(5):
            x, y, z = on_torso(a * (1 - k * .03), -1.48 - k * .2)
            with at(x, y, z, rz=a):
                box(0, 0, -.1, .15, .05, .15, '#c0392b' if k % 2 == 0 else '#2f6f9f', .01, rot=(0, 45, 0))
    with at(.95, -1.15, -2.45):  # basket
        lathe([(.0, 0), (.5, 0), (.66, .5)], '#b98a4e', solid=.08)
        ring(0, 0, .5, .66, .07, '#9c7036'), ring(0, 0, .25, .59, .045, '#9c7036')
        for x, y, z, c in ((-.3, -.1, .6, '#d9534f'), (.25, -.22, .62, '#8fb04a'), (.05, .22, .66, '#d9534f'), (0, -.1, .84, '#e0a23a')):
            ball(x, y, z, .25, c)
            rod((x, y, z + .2), (x + .04, y, z + .33), .025, '#6b4a2b')
    arm(CREAM, skin, (1.62, -.9, -1.95), elbow=(1.75, -.1, -2.4), r=.3)


def ua_auctioneer(skin):  # Мирон, ведучий торгів: сиве волосся набік, метелик, жилет, молоток
    hair_cap('#a9a9a6', 44, 88, 116, part=.45, waves=10, depth=.02)
    ball(.28, -.72, .8, .36, '#b4b4b0', s=(1.5, .7, .6), rot=(0, 18, 0))
    for sx in (-1, 1):
        ball(sx * .98, -.25, -.02, .17, '#a9a9a6', s=(.6, .9, 1.6))
    torso(CREAM, skin), collar('#ffffff'), vest('#2f6f9f', 20)
    for sx in (-1, 1):
        ball(sx * .2, -.68, -1.2, .19, '#c8553d', s=(1.15, .6, .85), rot=(0, sx * 12, 0))
    ball(0, -.74, -1.2, .1, '#a4402b')
    for z in (-1.9, -2.3):
        ball(0, -1.02, z, .07, GOLD, 'metal')
    arm(CREAM, skin, (1.15, -1.1, -1.62), r=.32)
    with at(1.1, -1.25, -1.35, ry=16, rz=-14):
        gavel(.95)


def ua_logist(skin):  # Василь, далекобійник: бейсболка, борода, жилет зі світловідбивачем, кермо
    hair_cap('#33241b', 60, 90, 112, r=1.03)
    lathe([(0, 1.36), (.5, 1.32), (1.0, 1.06), (1.24, .66), (1.24, .4), (1.2, .4)], '#1f8a8a', sub=1)
    ball(0, -1.12, .4, .66, '#166d6d', s=(1.1, .85, .12), rot=(12, 0, 0))
    ball(0, 0, 1.33, .1, '#166d6d')
    ball(0, -1.07, .8, .24, CREAM, s=(1, .25, .8), rot=(-22, 0, 0))
    beard('#33241b')
    torso('#8a5a9e', skin, left=False), vest('#e98a2e', 22)
    for sx in (-1, 1):
        tube([(sx * .62, -.79, -1.5), (sx * .72, -.95, -2.1), (sx * .72, -1.0, -3)], .09, '#f5ecc8')
    with at(.15, -1.75, -2.75, rx=62):
        ring(0, 0, 0, 1.05, .12, DARK), ball(0, 0, 0, .26, '#5a5049')
        for a, b in (((-.95, 0, 0), (.95, 0, 0)), ((0, 0, 0), (0, -.95, 0))):
            rod(a, b, .08, '#5a5049')
    for sx in (-1, 1):
        ball(sx * .92 + .15, -1.7, -2.3, .28, skin)
        tube([(sx * 1.2, .05, -1.65), (sx * 1.72, -.6, -2.5), (sx * 1.1 + .1, -1.5, -2.42)], .32, '#8a5a9e')


def beard(col):
    """From the ears down along the jaw: the top edge dips under the cheeks, the mouth stays clear."""
    shape = [(1.0, .3), (1.04, .0), (1.05, -.35), (.95, -.7), (.6, -1.04), (.02, -1.2)]

    def rad(z):
        (r0, z0), (r1, z1) = next((p, q) for p, q in zip(shape, shape[1:]) if q[1] <= z <= p[1])
        return r0 + (r1 - r0) * (z - z0) / (z1 - z0)

    n, m, rows = 60, 12, []
    for i in range(n + 1):
        a = math.radians(176 + 188 * i / n)
        front = max(0, -math.sin(a))
        top = .1 - .62 * min(1, front * 1.25) ** .8
        rows.append([(rad(z) * math.cos(a), rad(z) * math.sin(a) * .98, z) for z in
                     [top + (-1.19 - top) * j / m for j in range(m + 1)]])
    sheet(rows, col, thick=.12)
    for sx in (-1, 1):
        tube([(0, -1.05, -.26), (sx * .25, -1.02, -.31), (sx * .5, -.86, -.42)], .085, col, taper=(1, 1, .5))
    ball(0, -1.03, -.47, .2, '#c98672', s=(1.1, .4, .42))


def ua_financier(skin):  # Ірина, бухгалтерка: руда гулька, окуляри, рахівниця
    hair_cap('#b5652a', 46, 90, 118, waves=14, depth=.014, part=-.35)
    ball(0, .25, 1.28, .46, '#b5652a'), ring(0, .2, 1.0, .36, .08, '#1f8a8a', rot=(8, 0, 0))
    glasses()
    torso('#1f8a8a', skin, left=False), collar(CREAM)
    for sx in (-1, 1):
        ball(sx * 1.02, -.1, -.36, .07, GOLD, 'metal')
    tube([(-1.2, .05, -1.65), (-1.66, -.6, -2.5), (-.9, -1.4, -2.45)], .3, '#1f8a8a')
    with at(.35, -1.5, -2.55, rx=-12, rz=-6):  # abacus
        for x in (-.95, .95):
            box(x, 0, -.2, .14, .16, 1.42, WOOD, .04)
        for z in (-.2, 1.1):
            box(0, 0, z, 2.0, .16, .14, WOOD, .04)
        for k, (n, c) in enumerate(((3, '#c8553d'), (5, GOLD), (2, '#2f6f9f'))):
            z = .16 + k * .34
            rod((-.9, 0, z), (.9, 0, z), .03, GREY, kind='metal')
            for i in range(7):
                x = -.76 + i * .19 + (.24 if i >= n else 0)
                ball(x, 0, z, .125, c, s=(.72, 1, 1), seg=20)
    ball(1.42, -1.5, -1.95, .28, skin), ball(-.72, -1.55, -2.3, .28, skin)
    tube([(1.2, .05, -1.65), (1.72, -.5, -2.2), (1.5, -1.35, -2.1)], .3, '#1f8a8a')


def ua_traveler(skin):  # Марко, провідник: кучері, кашкет провідника, шарф, наплічник і квитки
    curls('#241a16')
    with at(0, .02, .1):
        lathe([(0, 1.28), (.7, 1.3), (1.2, 1.12), (1.22, .98), (1.04, .8), (1.04, .52)], '#3f7d4e', sub=1)
        lathe([(1.08, .82), (1.1, .56)], GOLD, solid=.05)
        ball(0, -1.02, .5, .5, '#2b2320', 'gloss', s=(1.25, .7, .14), rot=(16, 0, 0))
        ball(0, -1.1, .74, .13, '#f0c34e', 'metal', s=(1, .5, 1))
    torso('#c99a2e', skin), vest('#3f7d4e', 26)
    ring(0, -.02, -1.0, .56, .17, '#c8553d', s=(1, .9, 1)), tube([(-.35, -.58, -1.1), (-.42, -.85, -1.55), (-.36, -.98, -2.1)], .19, '#c8553d')
    arm('#c99a2e', skin, (1.05, -1.2, -1.75))
    for k, c in enumerate(('#fff8ea', '#f1c4b8', '#cfe6e4')):  # tickets
        with at(1.0 + k * .1, -1.28 + k * .05, -1.5, ry=-22 + k * 24):
            box(0, 0, 0, .36, .04, .78, c, .02)
            box(0, -.03, .5, .24, .03, .06, '#c8553d', .005)


def curls(col, r=.3):
    hair_cap(col, 50, 92, 120)
    for k in range(34):
        t = math.acos(1 - 1.12 * (k + .5) / 34)
        a = k * 2.39996
        x, y, z = math.sin(t) * math.cos(a), math.sin(t) * math.sin(a), math.cos(t)
        if y < -.45 and z < .5:
            continue
        ball(x * 1.08, y * 1.05, z * 1.1, r, col, seg=20)


# ---- Острів Rollisle ----

def isle_builder(skin):  # Тара, теслярка: бандана, хвіст, комбінезон, молоток, олівець за вухом
    hair = '#7a3f22'
    hair_cap(hair, 46, 90, 118, waves=16, depth=.014)
    tube([(.55, .75, .55), (1.25, .7, .45), (1.45, .4, -.35), (1.2, .25, -1.05)], .3, hair, taper=(.7, 1.1, 1, .25))
    ring(0, .02, .56, .98, .15, '#c8553d', rot=(-10, 0, 0), s=(1, 1, 1.1))
    for x in (-.55, 0, .55):
        ball(x, -.98 + abs(x) * .28, .4, .05, CREAM)
    rod((-1.12, .3, .3), (-1.02, -.75, .12), .06, GOLD), rod((-1.02, -.75, .12), (-1.0, -.9, .09), .055, DARK, .01)
    torso(CREAM, skin)
    lathe([(1.12, -1.75), (1.45, -1.85), (1.56, -2.2), (1.6, -7)], '#a4482a', a0=226, a1=314, solid=.1, s=FLAT, sub=1)
    for sx in (-1, 1):
        tube([(sx * .72, -.82, -1.85), (sx * .72, -.62, -1.38), (sx * .7, .1, -1.18)], .13, '#a4482a')
        ball(sx * .72, -.95, -1.85, .1, GOLD, 'metal')
    arm(CREAM, skin, (1.1, -1.15, -1.75), r=.31)
    with at(1.05, -1.25, -1.5, ry=14):
        hammer()


def hammer():
    rod((0, 0, -.75), (0, 0, .75), .085, '#b07a45')
    box(-.02, 0, .7, .32, .3, .32, '#8b9299', .05, 'metal'), rod((.12, 0, .86), (.5, 0, .86), .17, '#8b9299', kind='metal')
    tube([(-.12, 0, .86), (-.42, 0, .84), (-.62, 0, .66)], .1, '#8b9299', 'metal', taper=(1.2, .9, .4))


def isle_negotiator(skin):  # Ніко, лоцман: кашкет, смугаста сорочка, щетина, підзорна труба
    hair_cap('#2b211d', 72, 94, 120)
    lathe([(0, 1.16), (.8, 1.2), (1.24, .98), (1.2, .84), (1.05, .72), (1.06, .44)], CREAM, sub=1)
    lathe([(1.1, .7), (1.12, .44)], '#24507a', solid=.05)
    ball(0, -1.04, .4, .5, '#24324a', 'gloss', s=(1.25, .7, .14), rot=(16, 0, 0))
    ring(0, -1.15, .6, .1, .035, GOLD, 'metal', rot=(80, 0, 0))
    ball(0, -.42, -.6, .66, shade(skin, .82), s=(1.08, .86, .66))
    torso(CREAM, skin, left=False)
    tube([(-1.2, .05, -1.6), (-1.66, -.12, -2.5), (-1.64, -.35, -3.6)], .36, '#12707a', taper=(1.05, 1, .9))
    for z in (-1.38, -1.62, -1.88, -2.16, -2.46, -2.78, -3.1):
        ring(0, 0, z, on_torso(90, z, .0)[0], .06, '#24507a', s=FLAT)
    vest('#12707a', 34)
    arm('#12707a', skin, (.95, -1.3, -1.62))
    with at(.95, -1.42, -1.55, ry=-58, rz=20):  # spyglass
        rod((0, 0, -.55), (0, 0, .1), .2, '#7a4a2a'), rod((0, 0, .1), (0, 0, .6), .165, GOLD, kind='metal')
        rod((0, 0, -.62), (0, 0, -.5), .235, GOLD, kind='metal'), rod((0, 0, .6), (0, 0, .7), .19, GOLD, kind='metal')


def isle_auctioneer(skin):  # Беа, аукціоністка: рудий високий зачіс, сережки, шаль, молоток
    hair = '#c0602a'
    hair_cap(hair, 44, 90, 120, waves=20, depth=.018, part=.3)
    for x, y, z, r in ((0, .2, 1.22, .5), (-.32, .1, 1.05, .34), (.34, .12, 1.06, .34), (.1, .05, 1.52, .3)):
        ball(x, y, z, r, hair)
    ball(.62, -.3, .98, .2, '#a83a64'), ball(.8, -.2, 1.12, .15, '#e8b7c6'), ball(.76, -.38, .84, .13, '#e8b7c6')
    for sx in (-1, 1):
        ring(sx * 1.07, -.08, -.42, .13, .035, GOLD, 'metal', rot=(90, 0, 60))
    torso('#7a2f6b', skin)
    lathe([(.62, -1.12), (1.2, -1.28), (1.55, -1.72), (1.6, -2.15)], '#e3a83c', a0=288, a1=612, solid=.13, s=(1, .72, 1), sub=1)
    ball(0, -.9, -1.62, .17, '#a83a64', 'gloss')
    arm('#7a2f6b', skin, (1.1, -1.2, -1.62), r=.31)
    with at(1.05, -1.32, -1.35, ry=14, rz=-14):
        gavel(.95)


def isle_logist(skin):  # Омар, вантажник: в'язана шапка, борода, ящик на плечі
    hair_cap('#1d1613', 60, 90, 112, r=1.03)
    lathe([(0, 1.42), (.5, 1.36), (.98, 1.06), (1.17, .6), (1.15, .5)], '#e0a23a', sub=1)
    for k in range(28):
        a = k * math.tau / 28
        tube([(1.15 * math.cos(a), 1.12 * math.sin(a), .44), (1.17 * math.cos(a), 1.14 * math.sin(a), .72)], .13, '#c98a28')
    beard('#1d1613')
    torso('#12707a', skin), vest('#a4482a', 30)
    with at(1.5, .1, -1.12, rz=-14, ry=-6):
        crate(1.35)
    tube([(1.2, -.1, -1.75), (1.9, -.5, -1.8), (1.75, -.85, -1.05)], .33, '#12707a')
    ball(1.7, -.85, -.75, .28, skin)


def crate(s=1.0):
    with at(s=s):
        box(0, 0, 0, 1, .9, .86, '#b98250', .03)
        for z in (.02, .3, .58):
            box(0, -.47, z, 1.04, .05, .24, '#cf9a63', .02), box(.52, 0, z, .05, .92, .24, '#cf9a63', .02)
        for x in (-.44, .44):
            box(x, -.51, 0, .14, .05, .88, '#94623a', .02)


def isle_financier(skin):  # Ліна, рахівниця: довге волосся, окуляри, велика книга рахунків і перо-олівець
    hair = '#3a2418'
    ball(0, .38, -.55, 1.05, hair, s=(1.12, .62, 1.55))
    hair_cap(hair, 48, 100, 130, waves=22, depth=.012, part=.4)
    for sx in (-1, 1):
        tube([(sx * .95, -.15, .1), (sx * 1.12, -.2, -.65), (sx * 1.0, -.42, -1.5), (sx * .9, -.6, -1.95)], .24, hair, taper=(.9, 1.1, 1, .3))
    glasses('#a4482a')
    torso('#8a6200', skin, left=False), collar(CREAM)
    with at(.1, -1.55, -2.3, rx=-20):  # ledger
        for sx in (-1, 1):
            with at(sx * .02, 0, 0, rz=sx * 16):
                box(sx * .52, .06, -.62, 1.06, .1, 1.3, '#3b4a9e', .04)
                box(sx * .5, -.03, -.56, .96, .1, 1.18, CREAM, .03)
                for k in range(4):
                    box(sx * .5, -.09, .32 - k * .22, .66, .02, .05, '#c9b79a' if k != 1 else '#a4482a', .005)
    tube([(-1.2, .05, -1.65), (-1.7, -.6, -2.5), (-1.22, -1.4, -2.5)], .29, '#8a6200')
    ball(-1.08, -1.6, -2.35, .27, skin), ball(1.2, -1.75, -1.95, .27, skin)
    with at(1.12, -1.95, -1.8, ry=-28, rx=14):
        rod((0, 0, -.35), (0, 0, .7), .075, GOLD), rod((0, 0, -.35), (0, 0, -.55), .07, '#e7c39a', .01)
        rod((0, 0, .7), (0, 0, .82), .08, '#d9534f')
    tube([(1.2, .05, -1.65), (1.75, -.6, -2.35), (1.35, -1.55, -2.15)], .29, '#8a6200')


def isle_traveler(skin):  # Кай, мандрівник: кучері, капелюх-крислач на спині, лямки наплічника, мапа й компас
    curls('#241a16', .31)
    ring(0, .02, .52, 1.17, .15, '#e0a23a', rot=(-14, 0, 0), s=(1, 1, 1.2))
    ball(0, .75, -1.5, 1.25, '#12707a', s=(1.05, .55, 1.0)), rod((-1.0, .5, -.38), (1.0, .5, -.38), .3, '#e3c08a')
    ball(-1.0, .5, -.38, .3, '#c79b5e', s=(.2, 1, 1)), ball(1.0, .5, -.38, .3, '#c79b5e', s=(.2, 1, 1))
    torso('#a83a64', skin), collar('#c65a84')
    for sx in (-1, 1):
        tube([(sx * .68, .1, -1.16), (sx * .8, -.72, -1.5), (sx * .86, -.98, -2.2), (sx * .95, -.98, -3)], .14, '#7a4a2a')
        box(sx * .84, -1.06, -2.05, .34, .08, .24, GOLD, .03, 'metal')
    arm('#a83a64', skin, (1.02, -1.25, -1.75))
    with at(.98, -1.45, -1.32, rx=80):  # compass
        lathe([(0, 0), (.46, 0), (.5, .1), (.46, .2), (0, .2)], GOLD, 'metal')
        lathe([(0, .21), (.38, .21)], CREAM, 'flat')
        with at(0, 0, .22, rz=-35):
            slab([(-.08, 0), (0, .3), (.08, 0)], .04, '#d9534f', face='xy', bevel=.005)
            slab([(-.08, 0), (.08, 0), (0, -.3)], .04, '#2f4a6b', face='xy', bevel=.005)


CAST = {
    'ua': {'builder': ('#e6b94e', SKIN[0], ua_builder, '#6b4a2b'), 'negotiator': ('#a47ab8', SKIN[2], ua_negotiator, '#5a3520'),
           'auctioneer': ('#dc7a5e', SKIN[4], ua_auctioneer, '#8f8f8b'), 'logist': ('#4fabab', SKIN[1], ua_logist, '#33241b'),
           'financier': ('#5b93bf', SKIN[2], ua_financier, '#94501f'), 'traveler': ('#7bb088', SKIN[3], ua_traveler, '#241a16')},
    'island': {'builder': ('#d2a63c', SKIN[0], isle_builder, '#7a3f22'), 'negotiator': ('#4d9ea8', SKIN[1], isle_negotiator, '#2b211d'),
               'auctioneer': ('#cf6f92', SKIN[2], isle_auctioneer, '#a04e20'), 'logist': ('#d07a55', SKIN[3], isle_logist, '#1d1613'),
               'financier': ('#7583cc', SKIN[4], isle_financier, '#3a2418'), 'traveler': ('#a868a0', SKIN[5], isle_traveler, '#241a16')},
}


def cast(skin_id):
    return CAST[skin_id] if skin_id in CAST else importlib.import_module(f'{skin_id}_art').CAST


def render(skin_id, role, out, w, samples):
    bg, skin, dress, brow = cast(skin_id)[role]
    reset(w, w * 5 // 4, samples)
    light(sky_power=.7, sun=2.45, frm=(-.8, -1.2, 1.1))
    with at(0, 4, 0):  # a clay wall with a lighter disc behind the head
        box(0, .5, -8, 24, 1, 20, shade(bg, .92), 0)
        with at(0, -.35, 0):
            slab(circle_pts(2.75, 64, 0, -.35), .5, shade(bg, 1.05), bevel=.08)
    with at(0, 0, 0, rz=-9):
        if brow:
            head(skin, brow)
        dress(skin)
    camera((0, -15, .55), (0.12, 0, -.72), lens=92)
    shoot(f'{out}/{skin_id}-{role}.png')


if __name__ == '__main__':
    out, *rest = sys.argv[1:]
    opt = dict(a.split('=') for a in rest if '=' in a)
    want = [a for a in rest if '=' not in a] or list(CAST)
    names = [n for a in want for n in ([a] if ':' in a else [f'{a}:{r}' for r in cast(a)])]
    for n in names:
        render(*n.split(':'), out, int(opt.get('w', 480)), int(opt.get('samples', 64)))
