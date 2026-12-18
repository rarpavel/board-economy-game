"""Massing of the Ukrainian skin's buildings: six groups, three upgrade stages each, in world units on a 28 x 28 plot.
Copied from the design generator (design v1, sheet A01) so the art can be rebuilt from this repository alone.
Each builder draws into a scene object with box / gable / hip / spire / tree / awning methods (see render.py)."""

GCOL = {'A': '#a63d40', 'B': '#6f4e37', 'C': '#8c6610', 'D': '#3d6a99', 'E': '#1f7a7a', 'F': '#6d4a8a'}


def shade(hexc, k):
    h = hexc.lstrip('#'); r, g, b = (int(h[i:i + 2], 16) for i in (0, 2, 4))
    if k < 1:
        r, g, b = (int(v * k) for v in (r, g, b))
    else:
        r, g, b = (int(v + (255 - v) * (k - 1)) for v in (r, g, b))
    return f'#{r:02x}{g:02x}{b:02x}'


# --- group builders: each returns nothing, draws into scene for level L (1..3)
CREAM, CREAM2 = '#fff6e6', '#f3e6cf'


def g_A(sc, L, c):  # Поділля: біла хата, висока покрівля; L2 + клуня і сад; L3 садиба з портиком
    if L >= 1:
        sc.box(-8, -2, 0, 14, 10, 7, CREAM, win='#9fc3d9', wincols=2, door=True); sc.hip(-8, -2, 7, 14, 10, 8, c)
    if L >= 2:
        sc.box(-11, -12, 0, 9, 8, 6, '#e8d6b4'); sc.gable(-11, -12, 6, 9, 8, 5, shade(c, 0.85), along='x'); sc.tree(8, -9, 1.1, '#9db86f')
    if L >= 3:
        sc.box(-2, -13, 0, 13, 9, 13, CREAM, win='#9fc3d9', winrows=2, wincols=3); sc.hip(-2, -13, 13, 13, 9, 6, c)
        for i in range(3):
            sc.box(-1 + i * 4.5, -4.5, 0, 1.2, 1.2, 9, '#fffdf9')
        sc.tree(10, 8, 1.0, '#9db86f')


def g_B(sc, L, c):  # Галичина: вузькі кам'яниці зі стрімким фронтоном; L3 + вежа зі шпилем
    widths = [(-6, 0, 7), (1, 0, 6), (-12, -10, 8)]
    if L >= 1:
        sc.box(-6, -1, 0, 7, 10, 14, '#f0dcc0', win='#7f9fb8', winrows=3, wincols=1, door=True); sc.gable(-6, -1, 14, 7, 10, 7, c, along='y')
    if L >= 2:
        sc.box(1, -1, 0, 7, 10, 12, '#e9cfb0', win='#7f9fb8', winrows=2, wincols=1); sc.gable(1, -1, 12, 7, 10, 6, shade(c, 1.25), along='y')
    if L >= 3:
        sc.box(-10, -12, 0, 7, 7, 22, '#ead6bc', win='#7f9fb8', winrows=4, wincols=1); sc.spire(-6.5, -8.5, 22, 14, c)
        sc.box(-2, -12, 0, 9, 8, 10, '#f0dcc0', win='#7f9fb8', winrows=2, wincols=2); sc.gable(-2, -12, 10, 9, 8, 5, shade(c, 1.15), along='x')


def g_C(sc, L, c):  # Полісся: зруби з дерева, гонт; L2 + вулики; L3 ярусна дерев'яна вежа артілі
    wood = '#c9a06a'
    if L >= 1:
        sc.box(-8, -2, 0, 13, 10, 7, wood, win='#f5e6c4', wincols=2, door=True); sc.gable(-8, -2, 7, 13, 10, 7, c, along='x')
    if L >= 2:
        for i in range(3):
            sc.box(6 + 0, -12 + i * 4.5, 0, 3, 3, 3.5, '#e9c46a'); sc.hip(6, -12 + i * 4.5, 3.5, 3, 3, 1.5, shade(c, 0.9))
        sc.tree(-11, 9, 1.0, '#6f8f4e')
    if L >= 3:
        sc.box(-11, -13, 0, 10, 10, 9, wood, win='#f5e6c4'); sc.hip(-11, -13, 9, 10, 10, 3, c)
        sc.box(-9, -11, 12, 6, 6, 6, shade(wood, 0.95)); sc.hip(-9, -11, 18, 6, 6, 6, c)
        sc.tree(9, 9, 0.9, '#6f8f4e')


def g_D(sc, L, c):  # Слобожанщина: цегла, шедовий дах; L2 + труба; L3 ступінчастий конструктивізм
    brick = '#c7856a'
    if L >= 1:
        sc.box(-9, -2, 0, 16, 11, 7, brick, win='#cfe0ec', wincols=3, door=True)
        for i in range(3):
            sc.gable(-9 + i * 16 / 3, -2, 7, 16 / 3, 11, 3.5, c, along='y')
    if L >= 2:
        sc.box(9, -12, 0, 3, 3, 18, shade(brick, 0.9)); sc.box(-8, -12, 0, 10, 8, 9, '#d9a58a', top=shade(c, 1.3), win='#cfe0ec', winrows=2)
    if L >= 3:
        sc.box(-13, -13, 0, 12, 9, 14, '#efe6d8', top='#d9d2c4', win='#cfe0ec', winrows=3, wincols=3)
        sc.box(-11, -11, 14, 7, 6, 9, '#efe6d8', top=c, win='#cfe0ec', winrows=2, wincols=2)


def g_E(sc, L, c):  # Причорномор'я: світла штукатурка, плаский дах, смугасті маркізи; L3 + маяк
    if L >= 1:
        sc.box(-8, -2, 0, 15, 10, 7, CREAM2, top='#e9d8bb', win='#86c1c9', wincols=3, door=True); sc.awning(-8, 8, 6, 15, c)
    if L >= 2:
        sc.box(-8, -2, 7, 15, 10, 6, CREAM2, top='#e9d8bb', win='#86c1c9', wincols=3)
    if L >= 3:
        sc.box(-12, -13, 0, 5, 5, 24, '#fffdf9', win='#86c1c9', winrows=1, wincols=1)
        for z0 in (6, 14):
            sc.box(-12, -13, z0, 5, 5, 2.5, c)
        sc.box(-12.5, -13.5, 24, 6, 6, 3, '#f2c94c', top=c); sc.hip(-12.5, -13.5, 27, 6, 6, 3, c)
        sc.box(0, -12, 0, 8, 6, 3, '#e9d8bb'); sc.tree(9, 8, 0.8, '#9db86f')


def g_F(sc, L, c):  # Наддніпрянщина: сучасне скло; L3 вежа зі шпилем
    glass = '#cfdbe8'
    if L >= 1:
        sc.box(-8, -2, 0, 12, 10, 12, glass, top=shade(c, 1.35), win='#9fb6cf', winrows=3, wincols=3); sc.box(-8, -2, 0, 12, 10, 2, c)
    if L >= 2:
        sc.box(5, -12, 0, 8, 8, 18, '#dce4ee', top=shade(c, 1.35), win='#9fb6cf', winrows=4, wincols=2)
    if L >= 3:
        sc.box(-12, -13, 0, 10, 9, 28, glass, top=c, win='#9fb6cf', winrows=6, wincols=2); sc.spire(-7, -8.5, 28, 10, c)


GB = {'A': g_A, 'B': g_B, 'C': g_C, 'D': g_D, 'E': g_E, 'F': g_F}
