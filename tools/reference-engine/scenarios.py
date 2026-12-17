#!/usr/bin/env python3
"""Точкові сценарії R9-2 (spec v8). Кожен друкує, що каже буква правил і що зробив engine.
S1-S11 = сценарії R8-3, перевірені на v8; S12-S18 = нові (D225, D233, D219, D43, D226)."""
from engine import *

class Literal(Engine):
    """Буквальне прочитання D225: місце з pendingSurrenders лишається «active», доки його майно не продано."""
    PENDING_IS_ACTIVE = True

def mk(n=3, roles=None, limit=40, cls=Engine):
    e = cls()
    e.apply({'t': 'SYS_START', 'n': n, 'limit': limit, 'deck': PERSONAL + GLOBALS, 'mini': GLOBALS[:], 'startObjects': None})
    roles = roles or ROLES[1:1 + n]
    e.apply({'t': 'SYS_ROLE_OFFERS', 'offers': {str(i): [roles[i], roles[i]] for i in range(n)}})
    for i in range(n): e.apply({'t': 'PICK_ROLE', 'by': i, 'role': roles[i]})
    e.apply({'t': 'SYS_ROLE_RESOLVE', 'rand': ROLES, 'timeoutPick': {}})
    return e

def give(e, seat, cells):
    for c in cells:
        if e.s['cells'][c]['owner'] is None:
            e.s['cells'][c]['owner'] = seat; e.s['bank'] += e.nominal(c); e.total0 += e.nominal(c)

def setcash(e, seat, v):
    e.total0 += v - e.s['seats'][seat]['cash']; e.s['seats'][seat]['cash'] = v

def top_deck(e, cards):
    rest = [c for c in PERSONAL + GLOBALS if c not in cards]
    e.s['deck']['draw'] = list(cards) + rest; e.s['deck']['discard'] = []

SP = lambda dice=(3, 3, 3), deck=None: {'dice': list(dice), 'deck': deck or (PERSONAL + GLOBALS)}
def H(t): print('\n--- ' + t + ' ---')
def rej(e, a):
    try: e.apply(a); return 'прийнято'
    except Reject as r: return 'відхилено (%s)' % r
BAD = []
def ok(cond, what):
    print('   [%s] %s' % ('OK' if cond else 'РОЗБІЖНІСТЬ', what))
    if not cond: BAD.append(what)

H('S1. Мертві гілки арифметики (D234)')
print('G3: випадків «платіж > готівки» на 0..20000:', len([c for c in range(0, 20001) if min(100, ceil(Fr(3 * c, 100))) > c]))
print('Податок: випадків «платіж > готівки»:', len([c for c in range(0, 20001) if min(100, ceil(Fr(c, 10))) > c]))
print('Клітинки подій 2,7,18,23: «Пором» +8 →', [(c + 8) % 32 for c in (2, 7, 18, 23)], '; «Тітка» → 29; перетинів «Старту»: 0')

H('S2. D226: «Ярмарок» + «Толока»')
e = mk(3, ['negotiator', 'logist', 'financier']); give(e, 0, GROUP_CELLS['C']); p = e.s['seats'][0]
p['fair'] = True; p['token'] = 1; c0 = p['cash']
e.apply({'t': 'BUILD', 'by': 0, 'cell': 13})
ok(c0 - p['cash'] == 75 and p['token'] == 1 and not p['fair'], 'одиночний BUILD: ціна 75 (одна знижка), «Ярмарок» використано, «Толока» лишилась')
e.apply({'t': 'BUILD', 'by': 0, 'cell': 14})
ok(c0 - p['cash'] == 150 and p['token'] == 0, 'другий рівень: 75 з «Толокою», разом 150 (за формулою engine-draft §4.5 було б 57 + 100 = 157)')
print('   Формула engine-draft §4.5 досі множить обидві знижки на одному рівні: ceil(100 × 0,75 × 0,75) = 57. D226 у формулу не внесено.')
diff = 0; cases = 0
for role in ROLES:
    for ge in (None, 'G2'):
        for a in OWNABLE:
            for b in OWNABLE:
                if a >= b or BOARD[a][0] != 'prop' or BOARD[b][0] != 'prop': continue
                res = []
                for ff in (True, False):
                    cls = type('E', (Engine,), {'BASKET_FAIR_FIRST': ff})
                    x = cls(); x.s = {'seats': [{'role': role}], 'globalEvent': {'id': ge} if ge else None}
                    ga, gb = BOARD[a][1], BOARD[b][1]
                    res.append(x.upgrade_price(0, ga, ff, not ff) + x.upgrade_price(0, gb, not ff, ff))
                cases += 1; diff += res[0] != res[1]
print('   Кошик на 2 рівні, порядок D226 («Ярмарок» перший) проти D113/EC66 («Толока» перша): %d складів, різна сума в %d' % (cases, diff))
for ff in (True, False):
    cls = type('E', (Engine,), {'BASKET_FAIR_FIRST': ff})
    e = mk(3, ['negotiator', 'logist', 'financier'], cls=cls); give(e, 0, GROUP_CELLS['C']); p = e.s['seats'][0]
    p['fair'] = True; p['token'] = 1
    e.apply({'t': 'BUILD_BASKET', 'by': 0, 'cells': [13]})
    print('   Кошик на 1 рівень, %s: лишилась знижка %s' % ('D226' if ff else 'D113/EC66', '«Толока» (не згорає)' if p['token'] else '«Ярмарок» (згорить наприкінці ходу)'))

H('S3. D235: «Торги на площі» біля стелі')
e = mk(3, ['negotiator', 'logist', 'financier']); give(e, 0, [29]); s = e.s
top_deck(e, ['7']); s['seats'][0]['pos'] = 0
e.apply({'t': 'ROLL', 'by': 0, 'd': [1, 1], 'spare': SP()})
e.apply({'t': 'CARD_CHOOSE', 'by': 0, 'option': 0, 'cell': 29, 'spare': SP()})
au = e.top(); e.apply({'t': 'BID', 'by': 1, 'amount': 440, 'expectedHigh': None})
print('   Стеля %d, крок %d. Ставка 440; наступна за кроком була б 455 > стелі.' % (au['maxBid'], au['step']))
print('   Ставка 446 (нижче стелі, менша за крок):', rej(e, {'t': 'BID', 'by': 2, 'amount': 446, 'expectedHigh': 440}))
c0 = s['seats'][0]['cash']
r = rej(e, {'t': 'BID', 'by': 2, 'amount': 447, 'expectedHigh': 440})
ok(r == 'прийнято' and not s['stack'] and s['cells'][29]['owner'] == 2, 'ставка рівно на стелі 447 прийнята і закрила аукціон одразу')
ok(s['seats'][0]['cash'] - c0 == 447 + 30, 'продавець отримав 447 + бонус банку floor(0,1 × min(447, 300)) = 30')

H('S4. D227: кредитор на аукціонах банкрута')
e = mk(3, ['negotiator', 'logist', 'financier']); give(e, 0, [29, 30]); give(e, 1, [31]); s = e.s
setcash(e, 0, 0); setcash(e, 1, 500); setcash(e, 2, 2000)
s['stack'].append({'kind': 'debt', 'debtor': 0, 'creditor': 1, 'amount': 696, 'cause': 'rent', 'resume': ['post']})
e.apply({'t': 'FORFEIT', 'by': 0})
for lot in (29, 30):
    e.apply({'t': 'BID', 'by': 2, 'amount': 300}); e.apply({'t': 'BID', 'by': 1, 'amount': 400}); e.apply({'t': 'AUCTION_PASS', 'by': 2})
ok(s['cells'][29]['owner'] == 1 and s['cells'][30]['owner'] == 1 and s['seats'][1]['cash'] == 500 - (800 - 696),
   'кредитор з 500 готівки забрав два лоти F за ставки 400 + 400; 696 сплатив сам собі, банку пішло 104 (намір D227)')

H('S5. D228: ліміт у ході останнього гравця, який не пропускає хід')
e = mk(3); s = e.s; s['seats'][2]['skip'] = 1
e.apply({'t': 'ROLL', 'by': 0, 'd': [4, 4], 'spare': SP()}); s['turn']['pendingExtra'] = False; s['turn']['phase'] = 'postRoll'; s['stack'] = []
e.apply({'t': 'END_TURN', 'by': 0}); e.apply({'t': 'SYS_TIME_LIMIT_REACHED'})
ok(s['lastRoundEnds'] == s['round'] + 1, 'ліміт у ході місця 1, місце 2 пропускає: lastRoundEnds = round + 1 (у v7 було round, і «Останній раунд» минав без ходів)')

H('S6. D230: «Попутка» двічі в одній дії')
e = mk(3); s = e.s
s['deck']['draw'] = ['13']; s['deck']['discard'] = [c for c in PERSONAL + GLOBALS if c != '13']
order = ['13'] + [c for c in PERSONAL + GLOBALS if c != '13']; s['seats'][0]['pos'] = 31
e.apply({'t': 'ROLL', 'by': 0, 'd': [1, 2], 'spare': {'dice': [5, 4, 6], 'deck': order}})
ok(s['seats'][0]['pos'] == 11 and e.stats.get('second_spare_die_needed') == 1, 'клітинка 2 → #13 (кубик 5) → клітинка 7 → тасування → #13 (кубик 4) → клітинка 11; двох запасних кубиків вистачило')
print('   Більше двох «Попуток» в одній дії неможливо: з клітинки 7 кубик 1..6 веде на 8..13, там подій немає. Третій кубик D230 = запас.')

H('S7. D229: обмін, відкритий до ліміту')
e = mk(3); s = e.s; give(e, 1, [1])
e.apply({'t': 'TRADE_OFFER', 'by': 0, 'to': 1, 'give': {'cash': 47, 'cells': [], 'pass': 0}, 'get': {'cash': 0, 'cells': [1], 'pass': 0}})
e.apply({'t': 'SYS_TIME_LIMIT_REACHED'})
r2 = rej(e, {'t': 'TRADE_OFFER', 'by': 2, 'to': 1, 'give': {'cash': 60, 'cells': [], 'pass': 0}, 'get': {'cash': 0, 'cells': [1], 'pass': 0}})
cap = e.capital(0); r1 = rej(e, {'t': 'TRADE_ACCEPT', 'by': 1, 'offer': 1, 'expectedVersion': 1})
ok(r1 == 'прийнято' and 'TRADE_CLOSED' in r2, 'стара пропозиція прийнята в «Останньому раунді», нова відхилена; капітал покупця %+d (виняток інваріанта 5)' % (e.capital(0) - cap))

H('S8. D238: #5 і #12 в «Останньому раунді», картка з одним варіантом')
e = mk(3); s = e.s; s['round'] = 30; e.apply({'t': 'SYS_TIME_LIMIT_REACHED'}); top_deck(e, ['5']); cash = s['seats'][0]['cash']
e.apply({'t': 'ROLL', 'by': 0, 'd': [1, 1], 'spare': SP()})
ok(s['cardChoice'] is None and cash - s['seats'][0]['cash'] == 120 and s['seats'][0]['skip'] == 0, '#5 в «Останньому раунді»: лишився один варіант, платіж 120 списано без фази вибору')
e = mk(3); s = e.s; s['round'] = 30; top_deck(e, ['5']); cash = s['seats'][0]['cash']
e.apply({'t': 'ROLL', 'by': 0, 'd': [1, 1], 'spare': SP()})
e.apply({'t': 'SYS_TIME_LIMIT_REACHED'})
e.apply({'t': 'SYS_TIMEOUT', 'scope': 'cardChoice', 'turnId': s['turn']['id'], 'spare': SP()})
print('   #5 витягнуто ДО ліміту, ліміт настав під час вибору, далі тайм-аут. Варіант тайм-ауту «пропуск» уже вимкнено (D238).')
ok(cash - s['seats'][0]['cash'] == 120, 'engine (GUESS-R9-05) застосував єдиний доступний варіант: платіж 120. Правило «тайм-аут обирає варіант без платежу» (D52) тут не має відповіді')
e = mk(3); s = e.s; s['round'] = 30; e.apply({'t': 'SYS_TIME_LIMIT_REACHED'}); top_deck(e, ['12'])
e.apply({'t': 'ROLL', 'by': 0, 'd': [1, 1], 'spare': SP()})
ok(s['seats'][0]['skip'] == 0, '#12 в «Останньому раунді» без ефекту')
e = mk(3); s = e.s; top_deck(e, ['7'])
e.apply({'t': 'ROLL', 'by': 0, 'd': [1, 1], 'spare': SP()})
ok(s['cardChoice'] is None, '#7 без власності: один варіант «нічого», застосовано без фази вибору')

H('S9. D232: заставлений об\'єкт міняє власника')
e = mk(3); s = e.s; give(e, 0, [29])
e.apply({'t': 'MORTGAGE', 'by': 0, 'cell': 29})
e.apply({'t': 'TRADE_OFFER', 'by': 0, 'to': 1, 'give': {'cash': 0, 'cells': [29], 'pass': 0}, 'get': {'cash': 120, 'cells': [], 'pass': 0}})
b0 = s['bank']; e.apply({'t': 'TRADE_ACCEPT', 'by': 1, 'offer': 1})
e.apply({'t': 'TRADE_OFFER', 'by': 1, 'to': 2, 'give': {'cash': 0, 'cells': [29], 'pass': 0}, 'get': {'cash': 150, 'cells': [], 'pass': 0}})
e.apply({'t': 'TRADE_ACCEPT', 'by': 2, 'offer': 2})
ok(s['bank'] - b0 == 60 and s['cells'][29]['mort']['feePaid'], 'F1 (300) передано двічі: збір 30 + 30 банку, feePaid = true')
c2 = s['seats'][2]['cash']; e.apply({'t': 'REDEEM', 'by': 2, 'cell': 29})
ok(c2 - s['seats'][2]['cash'] == 150, 'повний викуп після збору = сума застави 150, без +10%')
e = mk(3); s = e.s; give(e, 0, [29]); e.apply({'t': 'MORTGAGE', 'by': 0, 'cell': 29}); setcash(e, 1, 125)
r = rej(e, {'t': 'TRADE_OFFER', 'by': 0, 'to': 1, 'give': {'cash': 0, 'cells': [29], 'pass': 0}, 'get': {'cash': 100, 'cells': [], 'pass': 0}})
ok('CASH_RESERVE_10PCT' in r and not s['stack'], 'в отримувача 125, ціна 100, на збір 30 не вистачає: обмін не проходить, борг не відкривається')

H('S10. D238: JAIL_PAY без 40 готівки')
e = mk(3); s = e.s; s['seats'][0]['jail'] = 0; s['seats'][0]['pos'] = 8; setcash(e, 0, 10)
ok('INSUFFICIENT_CASH' in rej(e, {'t': 'JAIL_PAY', 'by': 0}), 'відхилено INSUFFICIENT_CASH')

H('S11. D237: останнє банкрутство без аукціонів')
e = mk(2, ['negotiator', 'logist']); s = e.s; give(e, 0, [29, 30]); setcash(e, 0, 0)
s['stack'].append({'kind': 'debt', 'debtor': 0, 'creditor': 1, 'amount': 696, 'cause': 'rent', 'resume': ['post']})
e.apply({'t': 'DECLARE_BANKRUPTCY', 'by': 0})
ok(s['finished'] and s['ranking'] == [1, 0] and e.stats.get('auction_liquidation') is None, 'дуель: банкрутство закінчує партію, аукціонів лотів немає')

H('S12. D225: «Здатися» під час чужого переривання')
def auction_setup(cls=Engine, n=3):
    e = mk(n, (['negotiator', 'logist', 'financier', 'builder'])[:n], cls=cls); s = e.s
    s['seats'][0]['pos'] = 0
    e.apply({'t': 'ROLL', 'by': 0, 'd': [1, 2], 'spare': SP()})   # клітинка 3 (A2), вільна
    e.apply({'t': 'DECLINE_BUY', 'by': 0})
    return e, s
print('a) гравець, чий хід, здається під час аукціону у своєму ході')
e, s = auction_setup(); give(e, 0, [9])
e.apply({'t': 'FORFEIT', 'by': 0})
ok(0 in s['pendingSurrenders'] and 0 in e.top()['passed'], 'він у pendingSurrenders, на аукціоні = пас')
ok('NOT_ELIGIBLE' in rej(e, {'t': 'BID', 'by': 0, 'amount': 35}), 'діяти більше не може')
e.apply({'t': 'BID', 'by': 1, 'amount': 35}); e.apply({'t': 'AUCTION_PASS', 'by': 2})
ok(e.top() and e.top()['kind'] == 'auction' and e.top()['reason'] == 'liquidation' and e.top()['cell'] == 9, 'аукціон закрито, одразу пішов лот вибулого (клітинка 9)')
e.apply({'t': 'AUCTION_PASS', 'by': 1}); e.apply({'t': 'AUCTION_PASS', 'by': 2})
ok(s['turn']['seat'] == 1 and s['seats'][0]['status'] == 'bankrupt' and not s['stack'], 'після розпродажу хід перейшов місцю 1')
print('b) лідер аукціону здається (D109): чекає закриття, лот іде в його майно')
e, s = auction_setup()
e.apply({'t': 'BID', 'by': 1, 'amount': 35}); e.apply({'t': 'FORFEIT', 'by': 1})
ok(1 in s['pendingSurrenders'] and e.top()['high']['seat'] == 1, 'лідер у черзі, ставка стоїть')
c1 = s['seats'][1]['cash']; e.apply({'t': 'AUCTION_PASS', 'by': 0}); e.apply({'t': 'AUCTION_PASS', 'by': 2})
ok(e.top()['reason'] == 'liquidation' and e.top()['cell'] == 3 and s['seats'][1]['cash'] == 0, 'лот куплено за 35 і одразу виставлено знову як майно вибулого; його готівка пішла банку')
print('c) лідер здався, його перебили: автоматичний пас')
e, s = auction_setup()
e.apply({'t': 'BID', 'by': 1, 'amount': 35}); e.apply({'t': 'FORFEIT', 'by': 1}); e.apply({'t': 'BID', 'by': 2, 'amount': 39})
ok(1 in e.top()['passed'], 'колишній лідер у passed')
print('d) кредитор здається під час боргу перед ним; боржник потім банкрутує (3 гравці)')
for cls, name in ((Literal, 'буквально D225'), (Engine, 'engine R9-2 ')):
    e = mk(3, ['negotiator', 'logist', 'financier'], cls=cls); s = e.s; setcash(e, 0, 0)
    s['stack'].append({'kind': 'debt', 'debtor': 0, 'creditor': 1, 'amount': 696, 'cause': 'rent', 'resume': ['post']})
    e.apply({'t': 'FORFEIT', 'by': 1}); cr = e.top()['creditor']
    e.apply({'t': 'DECLARE_BANKRUPTCY', 'by': 0})
    print('   %s: борг став боргом перед банком: %s; місця %s (місце 1 здалося ПЕРШИМ, місце 0 вибуло пізніше)' % (name, cr is None, s['ranking']))
print('e) те саме в дуелі')
for cls, name in ((Literal, 'буквально D225'), (Engine, 'engine R9-2 ')):
    e = mk(2, ['negotiator', 'logist'], cls=cls); s = e.s; setcash(e, 0, 0)
    s['stack'].append({'kind': 'debt', 'debtor': 0, 'creditor': 1, 'amount': 696, 'cause': 'rent', 'resume': ['post']})
    e.apply({'t': 'FORFEIT', 'by': 1})
    if not s['finished']: e.apply({'t': 'DECLARE_BANKRUPTCY', 'by': 0})
    print('   %s: переможець = місце %d (%s)' % (name, s['ranking'][0], 'той, хто ЗДАВСЯ' if s['ranking'][0] == 1 else 'той, хто лишився'))
print('f) дуель: суперник здається під час аукціону')
for cls, name in ((Literal, 'буквально D225'), (Engine, 'engine R9-2 ')):
    e, s = auction_setup(cls, 2); give(e, 1, [9, 10, 11, 13])
    e.apply({'t': 'FORFEIT', 'by': 1})
    print('   %s: партія закінчилась одразу: %s%s' % (name, s['finished'], '' if s['finished'] else '; той, хто лишився, ще має закрити аукціон (10 с), хоча суперника вже немає'))
print('g) дві здачі під час одного переривання + здача під час лотів попереднього банкрута')
e, s = auction_setup(n=4); give(e, 1, [9]); give(e, 2, [10]); give(e, 3, [13])
e.apply({'t': 'FORFEIT', 'by': 2}); e.apply({'t': 'FORFEIT', 'by': 1})
e.apply({'t': 'AUCTION_PASS', 'by': 0}); e.apply({'t': 'AUCTION_PASS', 'by': 3})
ok(e.top()['cell'] == 10 and s['pendingSurrenders'] == [1], 'спершу лоти місця 2 (здалося першим), місце 1 чекає')
e.apply({'t': 'AUCTION_PASS', 'by': 0}); e.apply({'t': 'AUCTION_PASS', 'by': 3})
ok(e.top()['cell'] == 9 and not s['pendingSurrenders'], 'потім лоти місця 1')
e.apply({'t': 'AUCTION_PASS', 'by': 0}); e.apply({'t': 'AUCTION_PASS', 'by': 3})
ok(s['ranking'] is None and s['eliminated'] == [2, 1] and not s['stack'], 'черга порожня, гра триває; порядок вибування 2, 1')
print('h) гравець у фазі вибору картки здається, поки йдуть лоти іншого вибулого')
e = mk(4, ['negotiator', 'logist', 'financier', 'builder']); s = e.s; give(e, 3, [9, 10]); top_deck(e, ['11'])
e.apply({'t': 'ROLL', 'by': 0, 'd': [1, 1], 'spare': SP()})
e.apply({'t': 'FORFEIT', 'by': 3})                          # стек порожній → лоти місця 3 одразу
e.apply({'t': 'FORFEIT', 'by': 0})                          # гравець з карткою вибору здається під час чужих лотів
for _ in range(2): e.apply({'t': 'AUCTION_PASS', 'by': 1}); e.apply({'t': 'AUCTION_PASS', 'by': 2})
ok(s['cardChoice'] is None and '11' in s['deck']['discard'] and s['turn']['seat'] == 1 and not s['stack'], 'картка вибору в скиді, хід перейшов місцю 1')
print('i) здача у власному awaitBuy, поки йдуть лоти іншого вибулого')
e, s = mk(4, ['negotiator', 'logist', 'financier', 'builder']), None; s = e.s; give(e, 3, [9]); s['seats'][0]['pos'] = 0
e.apply({'t': 'ROLL', 'by': 0, 'd': [1, 2], 'spare': SP()}); e.apply({'t': 'FORFEIT', 'by': 3}); e.apply({'t': 'FORFEIT', 'by': 0})
e.apply({'t': 'AUCTION_PASS', 'by': 1}); e.apply({'t': 'AUCTION_PASS', 'by': 2})
ok(e.top() and e.top()['reason'] == 'declined' and e.top()['cell'] == 3, 'спершу відмова від купівлі: аукціон клітинки 3 без вибулого (D109)')

H('S13. D233: ліміт під час відкриття міні-колоди (roundStart)')
e = mk(3); s = e.s; s['round'] = 5; s['turn'] = {'seat': 2, 'phase': 'postRoll', 'rolls': 1, 'pendingExtra': False, 'id': 99}
e.apply({'t': 'END_TURN', 'by': 2})
ok(s['roundStart'] and s['turn'] is None, 'раунд 6: стан roundStart, ходу ще немає')
e.apply({'t': 'SYS_TIME_LIMIT_REACHED'})
ok(not s['lastRound'], 'ліміт прийнято, але «Останній раунд» ще не оголошено')
e.apply({'t': 'SYS_GLOBAL_DRAW', 'order': GLOBALS})
ok(s['lastRound'] and s['lastRoundEnds'] == 6 and s['turn']['seat'] == 0, 'після відкриття: lastRound, lastRoundEnds = 6 (раунд 6 дограється повністю)')

H('S14. D219: «Запас» = 0, сервер доводить хід діями за замовчуванням')
e = mk(3); s = e.s; s['seats'][0]['pos'] = 0; tid = s['turn']['id']
TO = lambda sc, d: e.apply({'t': 'SYS_TIMEOUT', 'scope': sc, 'turnId': tid, 'd': d, 'spare': SP()})
TO('turnStep', [1, 2]); ok(s['turn']['phase'] == 'awaitBuy', 'тайм-аут кроку = кидок (кубики й запас у тій самій дії: у типі SYS_TIMEOUT їх немає, GUESS-R9-03)')
TO('awaitBuy', None); ok(e.top()['reason'] == 'timeout', 'тайм-аут купівлі = аукціон')
for j in (0, 1, 2): e.apply({'t': 'AUCTION_PASS', 'by': j})
TO('turnStep', None); ok(s['turn']['seat'] == 1, 'тайм-аут після дії = END_TURN')
ok('WRONG_PHASE' in rej(e, {'t': 'SYS_TIMEOUT', 'scope': 'turnStep', 'turnId': tid, 'd': [1, 1], 'spare': SP()}), 'тайм-аут зі старим turnId відхилено')

H('S15. D43: зміна предмета пропозиції')
e = mk(3); s = e.s; give(e, 1, [1])
e.apply({'t': 'TRADE_OFFER', 'by': 0, 'to': 1, 'give': {'cash': 70, 'cells': [], 'pass': 0}, 'get': {'cash': 0, 'cells': [1], 'pass': 0}})
e.apply({'t': 'MORTGAGE', 'by': 1, 'cell': 1})
ok(s['trades']['1']['version'] == 2, 'застава предмета підняла версію пропозиції (це робить дія MORTGAGE, GUESS-R9-11)')
ok('OFFER_CHANGED' in rej(e, {'t': 'TRADE_ACCEPT', 'by': 1, 'offer': 1, 'expectedVersion': 1}), 'прийняття зі старою версією відхилено, стан при відмові не змінився')
print('   Нова версія: 70 готівки за заставлений A1 (вартість 70 − 42 = 28):', rej(e, {'t': 'TRADE_ACCEPT', 'by': 1, 'offer': 1, 'expectedVersion': 2}), '— правило 67% перевірено наново')

H('S16. D225 + D56: скільки «активних» для кулдауну рівня, поки здача в черзі')
e, s = auction_setup(n=4)
e.apply({'t': 'FORFEIT', 'by': 3})
print('   Під час аукціону: active = %d, тих, хто грає = %d. D56 рахує «активних гравців»; engine-draft не каже, чи місце з черги ще активне.' % (len(e.active()), len(e.live())))

print('\nРозбіжностей із v8 у сценаріях:', len(BAD), BAD)
