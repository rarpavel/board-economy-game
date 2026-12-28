"""Draft vector art for event cards and role portraits, packs 1.1.x (cards.py and portraits.py replaced it in 1.2.0).

Flat SVG vignettes in the warm palette of the building art (line #5a4334, cream #fff8ea): one 320 × 180 scene per
event card (14 «Записки» + 6 global events) and one 160 × 200 bust per role character, for the `ua` and `island`
packs. No text in any image: names and card copy come from the pack's locales. Pure Python, no dependencies.

    python3 tools/skin-art/vignettes.py packages/skins/packs/ua/1.1.0 packages/skins/packs/island/1.1.0

Writes assets/cards/<id>.svg and assets/roles/<role>.svg under each pack directory given.
"""
import math
import os
import sys

LINE = '#5a4334'
CREAM = '#fff8ea'
SAND = '#ecd6a8'
SKY = '#cfe6e4'
GOLD = '#e2b04a'
WOOD = '#a8703f'
GREY = '#8c8f94'
W, H = 320, 180


def f(v):
    return f'{v:.1f}'.rstrip('0').rstrip('.')


def path(d, fill, stroke=LINE, sw=2, extra=''):
    return f'<path d="{d}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}" stroke-linejoin="round" stroke-linecap="round"{extra}/>'


def circle(x, y, r, fill, stroke=LINE, sw=2, extra=''):
    return f'<circle cx="{f(x)}" cy="{f(y)}" r="{f(r)}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{extra}/>'


def rect(x, y, w, h, fill, rx=0, stroke=LINE, sw=2, extra=''):
    return f'<rect x="{f(x)}" y="{f(y)}" width="{f(w)}" height="{f(h)}" rx="{f(rx)}" fill="{fill}" stroke="{stroke}" stroke-width="{sw}"{extra}/>'


def g(content, x=0, y=0, s=1, rot=0):
    t = f'translate({f(x)} {f(y)})'
    if rot:
        t += f' rotate({f(rot)})'
    if s != 1:
        t += f' scale({f(s)})'
    return f'<g transform="{t}">{content}</g>'


# ---- motifs: each is drawn around (0, 0) at unit scale ----

def sun():
    rays = ''.join(
        path(f'M{f(30*math.cos(a))} {f(30*math.sin(a))}L{f(40*math.cos(a))} {f(40*math.sin(a))}', 'none', GOLD, 4)
        for a in [i * math.pi / 4 for i in range(8)])
    return rays + circle(0, 0, 22, GOLD)


def cloud(fill=CREAM):
    return path('M-34 10C-46 10-46-8-32-8C-30-22-10-24-4-12C2-24 24-22 24-6C38-6 40 10 28 10Z', fill)


def storm():
    return cloud('#9aa3ad') + path('M-2 10L-10 28H0L-6 44L10 22H0L6 10Z', GOLD)


def gull():
    return path('M-16 0C-10-8-4-8 0 0C4-8 10-8 16 0', 'none', LINE, 3)


def sea(top, c1, c2):
    waves = ''.join(path(f'M{x} {top+8}c8-6 16-6 24 0', 'none', CREAM, 2, ' opacity=".7"') for x in range(10, W, 48))
    return rect(-2, top, W + 4, H - top + 2, c1, 0, 'none', 0) + rect(-2, top + 30, W + 4, H, c2, 0, 'none', 0) + waves


def ground(top, c):
    return path(f'M-4 {top+10}C60 {top-6} 120 {top+8} 180 {top}S280 {top-4} 324 {top+6}V184H-4Z', c, 'none', 0)


def house(wall=CREAM, roof='#c8553d', w=56, h=40):
    return (rect(-w/2, -h, w, h, wall) + path(f'M{-w/2-6} {-h}L0 {-h-28}L{w/2+6} {-h}Z', roof)
            + rect(-8, -22, 16, 22, WOOD, 2) + rect(w/2-20, -h+8, 12, 12, SKY, 1) + rect(-w/2+8, -h+8, 12, 12, SKY, 1))


def boat(hull='#c8553d', sail=CREAM):
    return (path('M-40 0H40L30 16H-30Z', hull) + path('M0 0V-52', 'none', LINE, 3)
            + path('M3-50L30-6H3Z', sail) + path('M-3-44L-24-6H-3Z', sail))


def fish(c='#5f9ea6'):
    return path('M-18 0C-10-12 10-12 18 0C10 12-10 12-18 0ZM18 0L30-10V10Z', c) + circle(-9, -2, 2, LINE, 'none', 0)


def dolphin(c='#6c8fa8'):
    return (path('M-34 8C-20-18 16-22 34-4C26-6 20-4 16 0C8 4-12 6-34 8Z', c)
            + path('M-2-14L4-28L12-14Z', c) + path('M30-6L42-14L40 2Z', c) + circle(22, -6, 2, LINE, 'none', 0))


def coin(c=GOLD):
    return circle(0, 0, 12, c) + circle(0, 0, 7, 'none', '#b8862c', 2)


def coins(n=3, c=GOLD):
    return ''.join(g(rect(-14, -6, 28, 10, c, 5), 0, -i * 9) for i in range(n))


def basket():
    return (path('M-28-8H28L22 18H-22Z', WOOD) + path('M-22-8C-22-36 22-36 22-8', 'none', WOOD, 4)
            + path('M-20 2H20M-18 10H18', 'none', '#7a4f2a', 2) + g(fish(), -2, -14, .7))


def note():
    return rect(-14, -18, 28, 34, CREAM, 2, extra=' transform="rotate(-8)"') + path('M-8-8H8M-8 0H8M-8 8H4', 'none', GREY, 2, ' transform="rotate(-8)"')


def gem():
    return path('M-14-6L-6-16H6L14-6L0 16Z', '#e39a2d') + path('M-14-6H14M-6-16L0 16L6-16', 'none', '#b5701a', 1.5)


def ladder():
    rungs = ''.join(path(f'M-12 {y}H12', 'none', WOOD, 4) for y in range(-50, 50, 16))
    return path('M-14-58L-14 58M14-58L14 58', 'none', WOOD, 5) + rungs


def bicycle():
    return (circle(-26, 0, 18, 'none', LINE, 3) + circle(26, 0, 18, 'none', LINE, 3)
            + path('M-26 0L-6-24H18L26 0M-6-24L4 0L18-24M-10-32H0M14-30L20-36', 'none', '#2f6f9f', 4))


def car(c='#2f6f9f'):
    return (path('M-44 6V-10L-30-12L-18-28H18L30-12L44-10V6Z', c) + rect(-14, -24, 13, 11, SKY, 1, 'none', 0)
            + rect(2, -24, 13, 11, SKY, 1, 'none', 0) + circle(-26, 8, 9, '#3a3a3a') + circle(26, 8, 9, '#3a3a3a'))


def ticket():
    return rect(-22, -14, 44, 28, '#f1c4b8', 3) + path('M-12-4H12M-12 4H6', 'none', '#c8553d', 2)


def hammer():
    return path('M-4 30L4-6', 'none', WOOD, 6) + rect(-16, -18, 32, 12, GREY, 2, extra=' transform="rotate(14)"')


def wrench():
    return path('M-26 26L6-6', 'none', GREY, 7) + path('M2-20C14-28 28-16 20-4L12-8L6-2L10 6C-2 14-14 0-6-12Z', GREY)


def drops():
    return ''.join(path(f'M{x} {y}C{x-5} {y+8} {x+5} {y+8} {x} {y}Z', '#7fb7d6', LINE, 1.5)
                   for x, y in [(-30, 0), (-6, 14), (18, 4), (36, 20), (-20, 28)])


def gavel():
    return (path('M-30 30L4-4', 'none', WOOD, 6) + rect(-6, -30, 40, 18, '#8a5a3c', 4, extra=' transform="rotate(45)"')
            + rect(-38, 30, 44, 8, '#8a5a3c', 2))


def person(c='#c8553d', skin='#e7b991'):
    return path('M-10 24C-10 6 10 6 10 24Z', c) + circle(0, -2, 8, skin)


def crowd():
    cols = ['#c8553d', '#2f6f9f', '#3f7d4e', '#8a5a9e', '#c99a2e']
    skins = ['#e7b991', '#c68e62', '#f0caa5', '#a86f4c', '#e7b991']
    return ''.join(g(person(cols[i], skins[i]), -48 + i * 24, 0 if i % 2 else 6) for i in range(5))


def envelope():
    return rect(-30, -20, 60, 40, CREAM, 3) + path('M-30-20L0 4L30-20', 'none', LINE, 2) + circle(0, 6, 6, '#c8553d')


def balloon(c='#c8553d'):
    stripes = path('M0-60C-12-40-12-8 0 8M0-60C12-40 12-8 0 8', 'none', CREAM, 3)
    return (path('M-30-30C-30-70 30-70 30-30C30-10 10 4 0 8C-10 4-30-10-30-30Z', c) + stripes
            + path('M-6 8L-8 24M6 8L8 24', 'none', LINE, 1.5) + rect(-10, 24, 20, 14, WOOD, 2))


def wind():
    return ''.join(path(f'M-40 {y}H20C34 {y} 34 {y-16} 22 {y-16}', 'none', CREAM, 3, ' opacity=".9"') for y in (-12, 8))


def fog(n=4):
    return ''.join(rect(-150 + (i % 2) * 30, -40 + i * 22, 240, 12, '#f4f1ea', 6, 'none', 0, ' opacity=".85"') for i in range(n))


def suitcase(c='#c8553d'):
    return rect(-26, -18, 52, 36, c, 5) + path('M-10-18V-26H10V-18M-26 0H26', 'none', LINE, 2.5)


def planks():
    return ''.join(rect(-40, -i * 10, 80, 9, ['#c08a58', '#a8703f', '#b98252'][i % 3], 2) for i in range(4))


def crane():
    return path('M0 40V-50H50M0-40L20-50M40-50V-20', 'none', '#c99a2e', 5) + rect(32, -20, 16, 14, '#a8703f', 1)


def wall():
    bricks = ''.join(rect(-60 + (r % 2) * 10 + c * 20, -r * 12, 20, 12, '#b9a48a', 0, LINE, 1.5)
                     for r in range(4) for c in range(6))
    return bricks


def wheat():
    ears = ''.join(path(f'M0 0C-6-8-6-16 0-22C6-16 6-8 0 0Z', GOLD, LINE, 1.5, f' transform="translate(0 {-y}) rotate({r})"')
                   for y, r in [(30, -20), (40, 20), (52, -18), (62, 16), (74, 0)])
    return path('M0 40V-50', 'none', '#7a8f3a', 3) + ears


def garland(colors):
    flags = ''.join(path(f'M{x} {4 + abs(x) * .06}l10 0-5 14Z', colors[i % len(colors)], LINE, 1.5)
                    for i, x in enumerate(range(-150, 150, 22)))
    return path('M-160 0C-80 20 80 20 160 0', 'none', LINE, 1.5) + flags


def firework(c):
    return ''.join(path(f'M{f(8*math.cos(a))} {f(8*math.sin(a))}L{f(26*math.cos(a))} {f(26*math.sin(a))}', 'none', c, 3)
                   for a in [i * math.pi / 6 for i in range(12)])


def stall(c='#c8553d'):
    stripes = ''.join(rect(-50 + i * 20, -60, 20, 16, c if i % 2 else CREAM, 0, LINE, 1.5) for i in range(5))
    return (rect(-46, -44, 92, 44, '#e9d4ad') + stripes + path('M-46-44V10M46-44V10', 'none', WOOD, 4)
            + g(coin('#e39a2d'), -20, -14, .6) + g(coin('#7fae4a'), 0, -14, .6) + g(coin('#c8553d'), 20, -14, .6))


def bucket():
    return path('M-16-20H16L12 16H-12Z', '#7fa7c6') + path('M-16-20C-16-36 16-36 16-20', 'none', LINE, 2) + path(
        'M30-40L44 20M38 16C30 26 52 30 50 18Z', WOOD, LINE, 2)


def chart():
    return (rect(-34, -30, 68, 56, CREAM, 3) + path('M-24 14L-8 0L4 8L24-18', 'none', '#c8553d', 4)
            + path('M24-18L14-18M24-18L24-8', 'none', '#c8553d', 4))


def papers():
    return ''.join(rect(-24 + i * 6, -30 + i * 8, 44, 54, CREAM, 2) for i in range(3)) + circle(16, 22, 9, '#c8553d')


def book(c='#2f6f9f'):
    return path('M-34-22C-18-28-6-26 0-20C6-26 18-28 34-22V24C18 18 6 20 0 26C-6 20-18 18-34 24Z', c) + path(
        'M0-20V26', 'none', LINE, 2) + circle(-16, 0, 7, CREAM)


def dumplings():
    one = path('M-14 4C-14-10 14-10 14 4Z', CREAM) + path('M-10-2l4 3 4-3 4 3 4-3', 'none', LINE, 1.5)
    return path('M-44 6H44C40 22-40 22-44 6Z', '#3f7d4e') + g(one, -18, 4) + g(one, 10, 2) + g(one, -4, -8)


def ferry():
    return (path('M-60 0H60L48 18H-48Z', CREAM) + rect(-40, -20, 70, 20, '#2f6f9f', 2)
            + rect(-30, -14, 10, 8, SKY, 1, 'none', 0) + rect(-14, -14, 10, 8, SKY, 1, 'none', 0)
            + rect(2, -14, 10, 8, SKY, 1, 'none', 0) + rect(10, -34, 12, 14, '#c8553d', 1))


def queue():
    return ''.join(g(person(c, s), -60 + i * 22, 0) for i, (c, s) in enumerate(
        [('#8a5a9e', '#e7b991'), ('#3f7d4e', '#c68e62'), ('#c99a2e', '#f0caa5'), ('#2f6f9f', '#a86f4c'), ('#c8553d', '#e7b991')]))


def leaf_tree(c='#3f7d4e'):
    return path('M0 30V0', 'none', WOOD, 5) + circle(0, -14, 20, c)


def volcano():
    return path('M-60 30L-14-30H14L60 30Z', '#8f6a55') + path('M-14-30C-6-38 6-38 14-30L8-22H-8Z', '#e07b39')


def frame(body, bg):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {W} {H}">'
            f'<defs><clipPath id="c"><rect width="{W}" height="{H}" rx="14"/></clipPath></defs>'
            f'<g clip-path="url(#c)"><rect width="{W}" height="{H}" fill="{bg}"/>{body}</g>'
            f'<rect x="1" y="1" width="{W-2}" height="{H-2}" rx="13" fill="none" stroke="{LINE}" stroke-width="2"/></svg>')


# ---- the scenes of each pack ----

def island_cards(p):
    water, deep, shore, grass = p['water'], '#4a8790', p['shore'], p['ground']
    beach = sea(110, water, deep) + ground(118, shore)
    bay = sea(96, water, deep)
    return {
        '1': frame(beach + g(sun(), 260, 40) + g(stall('#12707a'), 120, 150) + g(fish(), 220, 140) + g(fish('#3b4a9e'), 250, 156, .8), SKY),
        '2': frame(beach + g(basket(), 150, 140, 1.3) + g(note(), 210, 128) + g(gull(), 70, 40), SKY),
        '3': frame(sea(80, '#6f8f98', '#557680') + ground(118, shore) + g(storm(), 250, 40) + g(gem(), 140, 146, 1.4) + g(gem(), 186, 156, .9), '#b8c7cc'),
        '4': frame(beach + g(gull(), 120, 40) + g(path('M-20 0C-10-14 10-14 20 0C10 6-10 6-20 0Z', CREAM) + path('M20 0L30-4L28 6Z', GOLD) + path('M-2-2L6 10', 'none', LINE, 3), 170, 70, 1.6) + g(rect(-20, -6, 40, 12, '#e39a2d', 6), 190, 100), SKY),
        '5': frame(sea(120, water, deep) + path('M60 140C120 120 220 120 280 140V184H60Z', shore, 'none', 0) + g(boat('#a4482a'), 170, 128, 1.1, -12) + g(sun(), 60, 40, .8), SKY),
        '6': frame(ground(130, grass) + g(cloud('#9aa3ad'), 160, 30, 1.4) + g(drops(), 160, 70) + g(house('#f3e6cf', '#a4482a'), 160, 150, 1.2), '#b8c7cc'),
        '7': frame(bay + rect(-2, 120, W + 4, 14, WOOD, 0, LINE, 2) + g(crowd(), 120, 108) + g(gavel(), 250, 80, .9), SKY),
        '8': frame(ground(130, grass) + g(house(CREAM, '#8a6200'), 120, 150) + g(hammer(), 200, 110) + g(hammer(), 240, 120, 1, 30) + g(person('#12707a'), 200, 140) + g(person('#7a2f6b', '#c68e62'), 236, 146), SKY),
        '9': frame(bay + g(boat('#12707a'), 120, 120) + g(dolphin(), 220, 140) + g(dolphin(), 270, 128, .7), SKY),
        '10': frame(ground(130, grass) + g(house(CREAM, '#a83a64'), 200, 150) + g(envelope(), 90, 90, 1.2) + g(leaf_tree(), 280, 130), SKY),
        '11': frame(ground(130, grass) + g(house(CREAM, '#12707a'), 160, 150, 1.3) + g(sun(), 270, 40, .7) + g(leaf_tree('#5a7a3a'), 60, 140), '#f6dcb4'),
        '12': frame(beach + g(house(CREAM, '#3b4a9e'), 110, 130, .9) + g(fog(5), 170, 70), '#dfe4e2'),
        '13': frame(ground(150, grass) + g(cloud(), 70, 50) + g(balloon('#a83a64'), 190, 92, 1.1) + g(cloud(), 280, 120, .8), SKY),
        '14': frame(bay + g(boat('#3b4a9e'), 180, 120, 1.1) + g(wind(), 80, 60) + g(gull(), 260, 40), SKY),
        'G1': frame(beach + g(crowd(), 160, 140) + g(suitcase('#a83a64'), 60, 150, .8) + g(sun(), 270, 40, .8), SKY),
        'G2': frame(bay + g(boat('#8a6200'), 90, 118, .9) + g(planks(), 210, 160) + g(crane(), 260, 120, .7) + ground(150, shore), SKY),
        'G3': frame(sea(70, water, deep) + g(wall(), 160, 150) + ground(152, grass) + g(coins(3), 250, 140), SKY),
        'G4': frame(ground(120, '#c9b46a') + g(wheat(), 100, 130) + g(wheat(), 130, 136, .9) + g(garland(['#a4482a', '#8a6200', '#12707a']), 160, 16) + g(stall('#8a6200'), 230, 160, .9), '#f6dcb4'),
        'G5': frame(sea(110, '#6f8f98', '#557680') + ground(126, shore) + g(storm(), 120, 40, 1.2) + g(house('#f3e6cf', '#3b4a9e'), 230, 146), '#aeb9bf'),
        'G6': frame(g(volcano(), 160, 140, 1.3) + ground(150, grass) + g(firework('#e39a2d'), 80, 50) + g(firework('#a83a64'), 250, 46) + g(garland(['#12707a', '#7a2f6b', '#8a6200', '#a83a64']), 160, 12), '#2f3f6b'),
    }


def ua_cards(p):
    grass = '#b9c98e'
    street = ground(132, '#c9c1b2')
    return {
        '1': frame(street + g(stall('#c8553d'), 110, 160) + g(book(), 230, 100, 1.2), SKY),
        '2': frame(rect(-2, 120, W + 4, 70, '#d9b98a', 0, 'none', 0) + g(dumplings(), 140, 130, 1.4) + g(coins(2), 250, 140), '#f3e3c8'),
        '3': frame(street + g(bicycle(), 130, 130, 1.3) + g(ticket(), 250, 90), SKY),
        '4': frame(ground(150, grass) + g(house(CREAM, '#8a5a9e'), 110, 160) + g(ladder(), 220, 100, .9, 12), SKY),
        '5': frame(street + g(car('#2f6f9f'), 130, 140) + g(ticket(), 240, 80, 1.2, -10), SKY),
        '6': frame(ground(150, '#c9c1b2') + g(house('#e9d9be', '#c99a2e'), 120, 160) + g(wrench(), 220, 100) + g(planks(), 250, 170, .5), SKY),
        '7': frame(street + g(crowd(), 120, 122) + g(gavel(), 250, 80, .9), SKY),
        '8': frame(ground(140, grass) + g(house(CREAM, '#3f7d4e'), 100, 156) + g(crowd(), 220, 140, .9) + g(hammer(), 270, 90, .8), SKY),
        '9': frame(sea(110, '#6fa0b8', '#4f86a3') + g(ferry(), 160, 120, 1.1) + g(gull(), 260, 40), SKY),
        '10': frame(ground(140, grass) + g(house(CREAM, '#c8553d'), 200, 156) + g(envelope(), 90, 90, 1.2), SKY),
        '11': frame(ground(130, grass) + g(house(CREAM, '#c8553d'), 160, 150, 1.3) + g(sun(), 270, 40, .7) + g(leaf_tree(), 60, 140), '#f6dcb4'),
        '12': frame(rect(-2, 130, W + 4, 60, '#d8cfc0', 0, 'none', 0) + g(queue(), 120, 120) + g(papers(), 250, 110), '#e9e4da'),
        '13': frame(street + g(car('#3f7d4e'), 170, 140, 1.1) + g(wind(), 60, 120, .7) + g(sun(), 270, 40, .7), SKY),
        '14': frame(rect(-2, 130, W + 4, 60, '#d8cfc0', 0, 'none', 0) + g(papers(), 130, 100, 1.2) + g(person('#8a5a9e', '#f0caa5'), 230, 120, 1.6), '#e9e4da'),
        'G1': frame(street + g(suitcase('#2f6f9f'), 90, 150) + g(suitcase('#c8553d'), 150, 156, .8) + g(car('#c99a2e'), 250, 150, .8) + g(sun(), 270, 40, .7), SKY),
        'G2': frame(ground(150, '#c9c1b2') + g(crane(), 110, 110, 1.3) + g(planks(), 220, 160) + g(house(CREAM, '#c99a2e'), 250, 150, .6), SKY),
        'G3': frame(g(chart(), 160, 96, 1.6), '#e9e4da'),
        'G4': frame(street + g(stall('#3f7d4e'), 100, 160, .9) + g(stall('#c8553d'), 220, 160, .9) + g(garland(['#c8553d', '#c99a2e', '#2f6f9f']), 160, 16), SKY),
        'G5': frame(street + g(stall('#8c8f94'), 120, 160, .9) + g(bucket(), 230, 140, 1.1), '#e9e4da'),
        'G6': frame(ground(150, '#c9c1b2') + g(house(CREAM, '#2f6f9f'), 160, 160, 1.1) + g(firework('#c99a2e'), 70, 50) + g(firework('#c8553d'), 250, 46) + g(garland(['#2f6f9f', '#c99a2e', '#c8553d', '#3f7d4e']), 160, 12), '#2f3f6b'),
    }


# ---- portraits ----

PW, PH = 160, 200

BADGES = {
    'builder': lambda: hammer(),
    'negotiator': lambda: (rect(-18, -14, 24, 16, '#7fb7d6', 5) + path('M-12 2L-14 8L-6 2', '#7fb7d6', LINE, 1.5)
                           + rect(-4, -4, 24, 16, GOLD, 5) + path('M12 12L16 18L8 12', GOLD, LINE, 1.5)),
    'auctioneer': lambda: g(gavel(), 4, -4, .55),
    'logist': lambda: rect(-18, -16, 36, 32, WOOD, 2) + path('M-18-4H18M0-16V16', 'none', '#7a4f2a', 2),
    'financier': lambda: g(coins(3), 0, 10, .9),
    'traveler': lambda: circle(0, 0, 18, CREAM) + path('M0-14L5 0L0 14L-5 0Z', '#c8553d', LINE, 1.5),
}


def portrait(role, bg, clothes, skin, hair, style):
    """A bust: background disc, shoulders, neck, head, hair by style, a calm face, the role's badge."""
    hair_back = {
        'long': path('M-30-8C-34-50 34-50 30-8L34 40H-34Z', hair),
        'bun': circle(0, -44, 13, hair),
        'short': '', 'cap': '', 'curly': ''.join(circle(x, y, 10, hair) for x, y in [(-22, -30), (22, -30), (-14, -44), (14, -44), (0, -48)]),
        'tie': path('M24-20C40-10 40 20 30 34', 'none', hair, 10),
    }[style]
    hair_front = {
        'long': path('M-28-14C-28-44 28-44 28-14C14-26-10-26-28-14Z', hair),
        'bun': path('M-27-14C-27-42 27-42 27-14C12-24-12-24-27-14Z', hair),
        'short': path('M-27-12C-30-42 30-42 27-12C20-22 4-26-27-12Z', hair),
        'cap': path('M-30-14C-28-44 28-44 30-14Z', hair) + path('M-30-14H40', 'none', LINE, 4),
        'curly': path('M-26-14C-26-38 26-38 26-14C14-22-14-22-26-14Z', hair),
        'tie': path('M-27-14C-27-42 27-42 27-14C12-24-12-24-27-14Z', hair),
    }[style]
    face = (circle(-9, -4, 2.6, LINE, 'none', 0) + circle(9, -4, 2.6, LINE, 'none', 0)
            + path('M-7 10C-3 14 3 14 7 10', 'none', LINE, 2) + circle(-15, 6, 4, '#e88a7a', 'none', 0, ' opacity=".35"')
            + circle(15, 6, 4, '#e88a7a', 'none', 0, ' opacity=".35"'))
    bust = (hair_back + path('M-52 70C-52 40-30 30 0 30C30 30 52 40 52 70Z', clothes)
            + rect(-8, 18, 16, 16, skin, 2, 'none', 0) + circle(0, 0, 28, skin) + hair_front + face)
    badge = circle(0, 0, 24, CREAM) + BADGES[role]()
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {PW} {PH}">'
            f'<defs><clipPath id="c"><rect width="{PW}" height="{PH}" rx="16"/></clipPath></defs>'
            f'<g clip-path="url(#c)"><rect width="{PW}" height="{PH}" fill="{bg}"/>'
            f'<circle cx="80" cy="96" r="70" fill="{CREAM}" opacity=".45"/>{g(bust, 80, 110)}</g>'
            f'{g(badge, 126, 168)}'
            f'<rect x="1" y="1" width="{PW-2}" height="{PH-2}" rx="15" fill="none" stroke="{LINE}" stroke-width="2"/></svg>')


SKINS = ['#e7b991', '#c68e62', '#f0caa5', '#a86f4c', '#dca57a', '#8d5a3b']

ISLAND_ROLES = {  # Тара, Ніко, Беа, Омар, Ліна, Кай
    'builder': ('#8a6200', '#a4482a', SKINS[0], '#6b3b22', 'tie'),
    'negotiator': ('#12707a', '#3b4a9e', SKINS[1], '#2b2b2b', 'cap'),
    'auctioneer': ('#a83a64', '#7a2f6b', SKINS[2], '#c0782f', 'bun'),
    'logist': ('#a4482a', '#12707a', SKINS[3], '#1e1e1e', 'short'),
    'financier': ('#3b4a9e', '#8a6200', SKINS[4], '#3a2418', 'long'),
    'traveler': ('#7a2f6b', '#a83a64', SKINS[5], '#2b2b2b', 'curly'),
}
UA_ROLES = {  # Степан, Оксана, Мирон, Василь, Ірина, Марко
    'builder': ('#c99a2e', '#c8553d', SKINS[0], '#6b4a2b', 'short'),
    'negotiator': ('#8a5a9e', '#3f7d4e', SKINS[2], '#4a2c1a', 'long'),
    'auctioneer': ('#c8553d', '#2f6f9f', SKINS[4], '#9a9a9a', 'short'),
    'logist': ('#1f8a8a', '#8a5a9e', SKINS[1], '#2b2b2b', 'cap'),
    'financier': ('#2f6f9f', '#1f8a8a', SKINS[2], '#c0782f', 'bun'),
    'traveler': ('#3f7d4e', '#c99a2e', SKINS[3], '#1e1e1e', 'curly'),
}

ISLAND = {'water': '#5f9ea6', 'shore': '#ecd6a8', 'ground': '#b9c98e'}


def write(pack_dir):
    island = os.path.basename(os.path.dirname(os.path.normpath(pack_dir))) == 'island'
    cards = island_cards(ISLAND) if island else ua_cards({})
    roles = ISLAND_ROLES if island else UA_ROLES
    for sub in ('cards', 'roles'):
        os.makedirs(os.path.join(pack_dir, 'assets', sub), exist_ok=True)
    for cid, svg in cards.items():
        with open(os.path.join(pack_dir, 'assets', 'cards', f'{cid.lower()}.svg'), 'w') as fh:
            fh.write(svg + '\n')
    for role, args in roles.items():
        with open(os.path.join(pack_dir, 'assets', 'roles', f'{role}.svg'), 'w') as fh:
            fh.write(portrait(role, *args) + '\n')


if __name__ == '__main__':
    for d in sys.argv[1:]:
        write(d)
