"""Massing of the neutral skin «Острів Rollisle»: six groups, three upgrade stages each, and four infrastructures, in
world units on a 28 x 28 plot. Copied from the design generator (design v1 island.py, mockup B02) so the art can be
rebuilt from this repository alone. Builders draw into a scene object (see render.py)."""
from massing import CREAM, shade

GCOL = {'A': '#12707a', 'B': '#8a6200', 'C': '#a4482a', 'D': '#a83a64', 'E': '#3b4a9e', 'F': '#7a2f6b', 'infra': '#4a4f57'}
WOOD, PLANK, STONE, BASALT = '#c9a06a', '#b98a55', '#d9cbb3', '#6b5e58'
WATER, GLASS = '#7fc4cf', '#bfe0e6'
INFRA_KINDS = ('wind', 'cable', 'lighthouse', 'pigeon')


# --- group massing for levels 1..3 (Прибудова → Розквіт → Перлина острова); colour only on roofs/accents


def g_A(sc, L, c):  # Рибальська бухта: човнярня, коптильня, мідійна ферма
    if L >= 1:
        sc.box(-8, -2, 0, 14, 10, 7, PLANK, win='#9fc3d9', wincols=2, door=True); sc.gable(-8, -2, 7, 14, 10, 6, c, along='x')
        sc.boat(-12, 9, shade(c, 1.2))
    if L >= 2:
        sc.box(-12, -12, 0, 7, 7, 6, STONE); sc.gable(-12, -12, 6, 7, 7, 4, shade(c, .85), along='y')
        sc.box(-8, -10, 6, 1.6, 1.6, 7, '#8a7a6a'); sc.steam(-7, -9, 14, 2)
    if L >= 3:
        sc.pool(4, -13, 9, 8, WATER)
        for i in range(3):
            sc.box(5 + i * 3, -11, 0, .9, .9, 3, '#7a5236'); sc.box(5 + i * 3, -8, 0, .9, .9, 3, '#7a5236')
        sc.box(-2, -13, 0, 4, 4, 15, PLANK, win='#9fc3d9', winrows=2, wincols=1); sc.hip(-2, -13, 15, 4, 4, 4, c)


def g_B(sc, L, c):  # Садові тераси: пасіка, сидроварня, чайний сад
    if L >= 1:
        sc.box(-7, -2, 0, 12, 10, 7, CREAM, win='#9fc3d9', door=True); sc.hip(-7, -2, 7, 12, 10, 6, c)
        for i in range(2):
            sc.box(8, -2 + i * 4.5, 0, 3, 3, 3.5, '#e9c46a'); sc.hip(8, -2 + i * 4.5, 3.5, 3, 3, 1.5, shade(c, 1.2))
    if L >= 2:
        sc.box(-12, -12, 0, 8, 7, 6, WOOD, win='#f5e6c4', wincols=1); sc.gable(-12, -12, 6, 8, 7, 4, shade(c, .85), along='x')
        sc.tree(5, -10, 1.0, '#9db86f'); sc.tree(10, -6, .9, '#c9b24c')
    if L >= 3:
        for i in range(3):
            sc.bush(-12 + i * 4, 11, '#6f9f4e'); sc.bush(-12 + i * 4, 7.5, '#7faf5e')
        sc.box(2, -13, 0, .8, .8, 9, '#fffdf9'); sc.box(9, -13, 0, .8, .8, 9, '#fffdf9')
        sc.box(2, -7, 0, .8, .8, 9, '#fffdf9'); sc.box(9, -7, 0, .8, .8, 9, '#fffdf9')
        sc.hip(1.5, -13.5, 9, 8.6, 7.4, 4, c)


def g_C(sc, L, c):  # Ремісничий квартал: гончарня, склодувня, ткацька
    if L >= 1:
        sc.box(-8, -2, 0, 13, 10, 7, '#e3cfae', win='#f5e6c4', door=True); sc.gable(-8, -2, 7, 13, 10, 6, c, along='y')
        sc.box(6, 2, 0, 2, 2, 2.5, shade(c, 1.15)); sc.box(9, 4, 0, 1.6, 1.6, 2, shade(c, .9))
    if L >= 2:
        sc.box(-12, -12, 0, 8, 8, 5, STONE); sc.dome(-8, -8, 5, 4.2, shade(c, 1.1), -7.9)
        sc.box(-5, -11, 5, 1.6, 1.6, 9, '#8a7a6a'); sc.steam(-4, -10, 14, 1)
    if L >= 3:
        sc.box(1, -13, 0, 11, 8, 11, CREAM, win='#9fc3d9', winrows=2, wincols=3); sc.gable(1, -13, 11, 11, 8, 5, c, along='x')
        for i in range(3):
            sc.box(-13 + i * 3, 9, 0, 2.2, 2.2, 1.4 + i * .6, ['#3b4a9e', '#c99a2e', '#7a2f6b'][i])


def g_D(sc, L, c):  # Сонячний пляж: морозивня, серф-школа, глемпінг
    if L >= 1:
        sc.box(-7, -2, 0, 12, 9, 6, '#fff3dd', top='#efe0c4', win='#86c1c9', wincols=2, door=True); sc.awning(-7, 7, 5.5, 12, c)
        sc.parasol(9, 6, shade(c, 1.25))
    if L >= 2:
        for i in range(4):
            sc.board(-12 + i * 2.2, -10 + i * .4, 9 + (i % 2) * 2, [c, '#35c0e8', '#f2c94c', shade(c, 1.3)][i])
        sc.box(-3, -12, 0, 7, 6, 5, WOOD); sc.hip(-3, -12, 5, 7, 6, 3, shade(c, .9))
    if L >= 3:
        sc.tent(6, -13, 6, '#fffdf9'); sc.tent(-13, 4, 5, '#f3e6cf'); sc.tent(7, -5, 4.5, shade(c, 1.35))
        sc.palm(11, 9)


def g_E(sc, L, c):  # Зоряний мис: обсерваторія, океанаріум, оранжерея
    if L >= 1:
        sc.box(-8, -2, 0, 13, 10, 7, '#eef0f4', top='#d9dce4', win='#9fb6cf', wincols=3, door=True)
        sc.dome(-1.5, 3, 7, 4.5, shade(c, 1.15), 13.1)
    if L >= 2:
        sc.box(-12, -12, 0, 10, 8, 6, GLASS, top='#d9eef2', win='#86c1c9', wincols=3)
        sc.pool(-11.5, -4.5, 9, 2.5, '#5f9ea6')
    if L >= 3:
        sc.box(2, -13, 0, 10, 8, 8, '#e6f2e2', top='#cfe6c8', win='#bfe0e6', winrows=2, wincols=3)
        sc.gable(2, -13, 8, 10, 8, 4, shade(c, 1.4), along='x', end='#dff0e6'); sc.palm(13, -4)
        sc.dome(-7, -8, 6, 3.2, c, -5.9)


def g_F(sc, L, c):  # Вулканічна затока: гарячі джерела, лавовий гриль, вілла «Кратер»
    if L >= 1:
        sc.pool(-12, 4, 10, 8, '#9ad4d6'); sc.steam(-9, 7, 1, 3)
        sc.box(-4, -4, 0, 11, 8, 6, BASALT, win='#f2c94c', wincols=2, door=True); sc.hip(-4, -4, 6, 11, 8, 4, c)
    if L >= 2:
        sc.box(-12, -12, 0, 7, 6, 3, '#4a3f3a', top='#e07a3e'); sc.steam(-10, -9, 4, 2)
        sc.box(6, -12, 0, 6, 6, 5, STONE); sc.gable(6, -12, 5, 6, 6, 3, shade(c, .9), along='y')
    if L >= 3:
        sc.box(-14, -14, 0, 10, 9, 5, BASALT, top='#7a6e66')
        sc.box(-13, -13, 5, 8, 7, 6, '#fffdf9', top='#e9e4dc', win='#9fc3d9', wincols=2)
        sc.box(-13, -13, 11, 5, 7, 4, '#fffdf9', top=shade(c, 1.3), win='#9fc3d9', wincols=1)


GB = {'A': g_A, 'B': g_B, 'C': g_C, 'D': g_D, 'E': g_E, 'F': g_F}


def infra_draw(sc, kind):
    c = GCOL['infra']
    if kind == 'wind':  # Вітряки
        sc.box(-12, 5, 0, 7, 6, 4, CREAM, top='#cfb98f', win='#9fc3d9', wincols=1)
        for x, y, h in ((-6, -8, 22), (2, -2, 19), (8, -10, 24)):
            sc.turbine(x, y, h, c)
    elif kind == 'cable':  # Канатна дорога
        sc.box(-12, 2, 0, 3, 3, 20, c); sc.box(8, -10, 0, 3, 3, 14, c)
        sc.wire((-10.5, 3.5, 21), (9.5, -8.5, 15))
        sc.box(-1, -3, 12, 4, 4, 4, '#e07a3e', top='#fffdf9', win='#9fc3d9', wincols=1)
        sc.wire((1, -1, 16), (1, -1, 18))
        sc.box(-12, 7, 0, 8, 5, 4, CREAM, top='#cfb98f')
    elif kind == 'lighthouse':  # Маяк
        sc.box(-12, 4, 0, 8, 6, 4, CREAM, win='#9fc3d9', wincols=1); sc.gable(-12, 4, 4, 8, 6, 3, '#a84a22', along='x')
        sc.box(-2, -6, 0, 6, 6, 24, '#fffdf9')
        sc.stripes(-2, -6, 0, 6, 24, 6, '#c8553d')
        sc.box(-2.5, -6.5, 24, 7, 7, 3, '#f2c94c', top=c); sc.hip(-2.5, -6.5, 27, 7, 7, 3, c)
    elif kind == 'pigeon':  # Голубина пошта
        sc.box(-12, 3, 0, 10, 8, 6, CREAM, win='#9fc3d9', door=True); sc.gable(-12, 3, 6, 10, 8, 4, '#8a5a34', along='x')
        sc.box(5, -6, 0, 1.2, 1.2, 14, '#7a5236')
        sc.box(3, -8, 14, 5, 5, 5, WOOD, win='#3b3430', wincols=1); sc.hip(3, -8, 19, 5, 5, 4, c)
