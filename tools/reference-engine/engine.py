#!/usr/bin/env python3
"""Rollisle engine (аудит R9-2): ядро правил spec v8 §1-11 як чистий state machine.
База: audit-round8/3/engine.py (R8-3, spec v7). Оновлено під D219-D248 (spec §23, engine-draft v8).
Без RNG і таймерів: уся випадковість приходить у payload дій (engine-draft §0).
Позначки: «v8 Dxxx» = місце, яке v8 закрило рішенням; GUESS-R9-xx = місце, де v8 досі не дає відповіді (див. звіт).
"""
from fractions import Fraction as Fr
import json

GROUPS = {'A': (70, 6, 50), 'B': (110, 9, 60), 'C': (150, 12, 100),
          'D': (190, 16, 120), 'E': (240, 20, 150), 'F': (300, 29, 200)}  # price, baseRent, levelPrice
INFRA_PRICE, INFRA_RENT = 180, [30, 60, 100, 160]
L = lambda s: [tuple(x.split(':')) for x in s.split()]
BOARD = L("start prop:A event prop:A prop:A infra tax event jail "
          "prop:B prop:B prop:B infra prop:C prop:C prop:C fair "
          "prop:D event prop:D prop:D infra tax event gotojail "
          "prop:E prop:E prop:E infra prop:F prop:F prop:F")
assert len(BOARD) == 32
GROUP_CELLS = {g: [i for i, c in enumerate(BOARD) if c[0] == 'prop' and c[1] == g] for g in GROUPS}
INFRA_CELLS = [i for i, c in enumerate(BOARD) if c[0] == 'infra']
OWNABLE = sorted(sum(GROUP_CELLS.values(), []) + INFRA_CELLS)
PERSONAL = [str(i) for i in range(1, 15)]
GLOBALS = ['G%d' % i for i in range(1, 7)]
ROLES = ['builder', 'negotiator', 'auctioneer', 'logist', 'financier', 'traveler']
START_BONUS, JAIL_FINE, JAIL_CELL = 240, 40, 8
LEVEL_MULT = [5, 12, 24]
TIMEOUT_PICK = {'2': 0, '5': 1, '7': 1, '11': 1, '14': 1}

def ceil(x):
    x = Fr(x); return -((-x.numerator) // x.denominator)

def floor(x):
    x = Fr(x); return x.numerator // x.denominator

class Reject(Exception):
    pass

class Engine:
    BASKET_FAIR_FIRST = True    # D226; False = порядок D113/EC66
    PENDING_IS_ACTIVE = False   # True = буквальне прочитання D225 (для сценарію S12)

    def __init__(self):
        self.s = None
        self.log = []          # прийняті дії (журнал для replay)
        self.stats = {}        # лічильники гілок (не частина стану)
        self.spare = None

    def cnt(self, k, n=1):
        self.stats[k] = self.stats.get(k, 0) + n

    # ---------- довідкові функції ----------
    def group(self, c): return BOARD[c][1] if BOARD[c][0] == 'prop' else None
    def nominal(self, c): return GROUPS[BOARD[c][1]][0] if BOARD[c][0] == 'prop' else INFRA_PRICE
    def role(self, i): return self.s['seats'][i]['role']
    def active(self): return [i for i, p in enumerate(self.s['seats']) if p['status'] == 'active']
    def live(self):
        # GUESS-R9-01: місце з pendingSurrenders не «active» для кінця партії, D56, D228 і виплат (draft цього не каже)
        if self.PENDING_IS_ACTIVE: return self.active()
        return [i for i in self.active() if i not in self.s['pendingSurrenders']]
    def owned(self, i): return [c for c in OWNABLE if self.s['cells'][c]['owner'] == i]
    def top(self): return self.s['stack'][-1] if self.s['stack'] else None

    def full_group(self, g, i):
        return all(self.s['cells'][c]['owner'] == i for c in GROUP_CELLS[g])

    def group_has_levels(self, g):
        return any(self.s['cells'][c]['level'] > 0 for c in GROUP_CELLS[g])

    def redeem_cost(self, c, seat):
        m = self.s['cells'][c]['mort']
        fee = 0 if (self.role(seat) == 'financier' or m['feePaid']) else ceil(Fr(self.nominal(c), 10))
        return m['principal'] + fee

    def cell_value(self, c):
        cell = self.s['cells'][c]
        if cell['mort']:
            return self.nominal(c) - self.redeem_cost(c, cell['owner'])
        return self.nominal(c)

    def capital(self, i):
        p = self.s['seats'][i]
        v = p['cash'] + p['passes'] * JAIL_FINE
        for c in self.owned(i):
            v += self.cell_value(c)
            if BOARD[c][0] == 'prop':
                v += self.s['cells'][c]['level'] * (GROUPS[self.group(c)][2] // 2)
        return v

    def liq_value(self, i):
        p = self.s['seats'][i]
        v = p['cash']
        pct = Fr(6, 10) if p['role'] == 'financier' else Fr(1, 2)
        for c in self.owned(i):
            cell = self.s['cells'][c]
            if BOARD[c][0] == 'prop':
                v += cell['level'] * (GROUPS[self.group(c)][2] // 2)
            if not cell['mort']:
                v += floor(pct * self.nominal(c))
        return v

    def rent(self, c):
        cell = self.s['cells'][c]; o = cell['owner']
        if cell['mort']:
            return 0
        ge = self.s['globalEvent']; gid = ge['id'] if ge else None
        if BOARD[c][0] == 'infra':
            n = sum(1 for x in INFRA_CELLS if self.s['cells'][x]['owner'] == o)
            m = Fr(INFRA_RENT[n - 1])
            if gid == 'G1': m *= 2
            if self.role(o) == 'logist': m *= Fr(5, 4)
        else:
            g = self.group(c); m = Fr(GROUPS[g][1])
            if cell['level'] > 0: m *= LEVEL_MULT[cell['level'] - 1]
            elif self.full_group(g, o): m *= 2
            if gid == 'G4': m *= Fr(5, 4)
            if gid == 'G5': m *= Fr(3, 4)
        return ceil(m)

    def upgrade_price(self, seat, g, fair, token):
        lp = GROUPS[g][2]; m = Fr(lp)
        if self.role(seat) == 'builder': m *= Fr(17, 20)
        if self.s['globalEvent'] and self.s['globalEvent']['id'] == 'G2': m *= Fr(3, 4)
        if fair: m *= Fr(3, 4)
        if token: m *= Fr(3, 4)
        return max(ceil(Fr(lp, 2)), ceil(m))

    def R(self):
        return Fr(min(20, 10 + self.s['round'] - 1), 10)

    # ---------- гроші ----------
    def bank_pays(self, i, amt):
        self.s['seats'][i]['cash'] += amt; self.s['bank'] -= amt

    def pay(self, i, creditor, amt):
        p = self.s['seats'][i]; assert p['cash'] >= amt
        p['cash'] -= amt
        if creditor is None: self.s['bank'] += amt
        else: self.s['seats'][creditor]['cash'] += amt

    def charge(self, i, creditor, amt, cause, resume):
        if self.s['seats'][i]['cash'] >= amt:
            self.pay(i, creditor, amt); return True
        self.cnt('debt_' + cause)
        if self.s['turn'] and self.s['turn']['seat'] != i: self.cnt('debt_out_of_turn')
        if any(x['kind'] == 'debt' for x in self.s['stack']): self.cnt('debt_multi')
        self.s['stack'].append({'kind': 'debt', 'debtor': i, 'creditor': creditor, 'amount': amt,
                                'cause': cause, 'resume': resume})
        return False

    # ---------- вхід ----------
    def apply(self, a):
        if self.s is not None and self.s['finished']:
            raise Reject('MATCH_FINISHED')
        sp = a.get('spare')
        self.spare = {'dice': list(sp['dice']), 'deck': sp['deck']} if sp else None
        h = getattr(self, 'a_' + a['t'], None)
        if h is None: raise Reject('UNKNOWN')
        watch = None
        if self.s is not None and self.s.get('lastRound') and a['t'] in self.INV5 and isinstance(a.get('by'), int):
            watch = (a['by'], self.capital(a['by']))
        h(a)
        if watch and not self.s['finished'] and self.s['seats'][watch[0]]['status'] == 'active':
            assert self.capital(watch[0]) <= watch[1], 'інваріант 5: %s збільшила капітал в «Останньому раунді»' % a['t']
        self._bump_offers()
        self.log.append(a)

    INV5 = ('BUILD', 'BUILD_BASKET', 'SELL_UPGRADE', 'MORTGAGE', 'REDEEM', 'JAIL_PAY', 'JAIL_USE_PASS', 'END_TURN', 'DECLINE_BUY',
            'BUY', 'AUCTION_PASS', 'TRADE_OFFER', 'TRADE_REJECT', 'TRADE_CANCEL', 'TRADE_COUNTER')

    def _fp(self, o):
        s = self.s; out = []
        for who, b in ((o['from'], o['give']), (o['to'], o['get'])):
            for c in b['cells']:
                cell = s['cells'][c]; g = self.group(c)
                out.append([c, cell['owner'], cell['mort'] and [cell['mort']['principal'], cell['mort']['feePaid']],
                            bool(g and self.group_has_levels(g))])
            out.append([s['seats'][who]['cash'] >= b['cash'], s['seats'][who]['passes'] >= b['pass']])
        return out

    def _bump_offers(self):
        # D43: зміна предмета = нова версія. GUESS-R9-11: версію піднімає дія, що змінила предмет (а не відхилений ACCEPT,
        # бо відмова за §0 стану не змінює)
        if not self.s or self.s['finished']: return
        for o in self.s['trades'].values():
            fp = self._fp(o)
            if 'fp' not in o: o['fp'] = fp
            elif o['fp'] != fp: o['fp'] = fp; o['version'] += 1; self.cnt('offer_version_bumped')

    def need(self, cond, code):
        if not cond: raise Reject(code)

    def need_seat(self, a):
        i = a['by']
        self.need(self.s['status'] == 'playing', 'WRONG_PHASE')
        self.need(self.s['seats'][i]['status'] == 'active' and i not in self.s['pendingSurrenders'], 'NOT_ELIGIBLE')
        self.need(not self.s['roundStart'], 'WRONG_PHASE')
        return i

    def need_turn(self, a, phases):
        i = self.need_seat(a)
        self.need(not self.s['stack'], 'BLOCKED_BY_INTERRUPT')
        t = self.s['turn']
        self.need(t['seat'] == i, 'NOT_YOUR_TURN')
        self.need(t['phase'] in phases, 'WRONG_PHASE')
        return i

    # ---------- старт і ролі ----------
    def a_SYS_START(self, a):
        n, limit = a['n'], a['limit']
        k = min(150, 4 * (limit - 5))
        if n == 2: k = min(60, k)
        seats = [{'cash': 1800 + k * i, 'pos': 0, 'status': 'active', 'role': None, 'jail': None, 'passes': 0,
                  'token': 0, 'fair': False, 'skip': 0, 'doubles': 0, 'turnsTaken': 0} for i in range(n)]
        cells = [{'owner': None, 'level': 0, 'mort': None, 'builtAt': None} for _ in range(32)]
        for i, c in (a.get('startObjects') or {}).items():
            cells[c]['owner'] = int(i); seats[int(i)]['cash'] -= self.nominal(c)
        self.s = {'status': 'rolePick', 'finished': False, 'limit': limit, 'seats': seats, 'cells': cells,
                  'turn': None, 'stack': [], 'round': 1, 'globalTurn': 0, 'lastRound': False, 'lastRoundEnds': None,
                  'deck': {'draw': list(a['deck']), 'discard': []}, 'mini': {'draw': list(a['mini']), 'discard': []},
                  'globalsThisRound': [], 'globalEvent': None, 'cardChoice': None, 'roundStart': False,
                  'trades': {}, 'tradeSeq': 0, 'pairTrades': {}, 'moves': {}, 'pendingSurrenders': [],
                  'offers': None, 'picks': {}, 'limitPending': False, 'bank': 0, 'eliminated': [], 'ranking': None, 'endReason': None}
        self.s['bank'] = sum(self.nominal(c) for c in (a.get('startObjects') or {}).values())
        self.total0 = sum(p['cash'] for p in seats) + self.s['bank']

    def a_SYS_ROLE_OFFERS(self, a):
        self.need(self.s['status'] == 'rolePick', 'WRONG_PHASE'); self.s['offers'] = a['offers']

    def a_PICK_ROLE(self, a):
        self.need(self.s['status'] == 'rolePick' and self.s['offers'], 'WRONG_PHASE')
        i = str(a['by'])
        self.need(a['role'] in self.s['offers'][i], 'ROLE_NOT_OFFERED')
        self.need(i not in self.s['picks'], 'WRONG_PHASE')
        self.s['picks'][i] = a['role']

    def a_SYS_ROLE_RESOLVE(self, a):
        # v8 D233: ролі рахує engine. GUESS-R9-10: тип SYS_ROLE_RESOLVE у draft без payload, а порядок випадкових і вибір тайм-ауту потрібні
        self.need(self.s['status'] == 'rolePick', 'WRONG_PHASE')
        taken = []
        for i in reversed(range(len(self.s['seats']))):
            o = self.s['offers'][str(i)]
            pick = self.s['picks'].get(str(i)) or o[a['timeoutPick'][str(i)]]
            if pick in taken:
                other = o[1 - o.index(pick)]
                pick = other if other not in taken else next(r for r in a['rand'] if r not in taken)
                self.cnt('role_conflict')
            taken.append(pick); self.s['seats'][i]['role'] = pick
        self.s['status'] = 'playing'
        self._start_next(-1)

    # ---------- перебіг ходу ----------
    def _start_next(self, cur):
        s = self.s
        while True:
            nxt = next((i for i in self.live() if i > cur), None)
            if nxt is None:
                ge = s['globalEvent']
                if ge and ge['expires'] == s['round']: s['globalEvent'] = None
                if s['lastRound'] and s['round'] >= s['lastRoundEnds']:
                    return self._finish('time')
                s['round'] += 1; s['globalsThisRound'] = []
                if s['round'] % 6 == 0:
                    s['roundStart'] = True; s['turn'] = None   # v8 D233: стан roundStart
                    return
                cur = -1; continue
            s['globalTurn'] += 1
            p = s['seats'][nxt]
            if p['skip'] > 0:
                p['skip'] -= 1; self.cnt('turn_skipped')
                if s['lastRound']: self.cnt('turn_skipped_in_last_round')
                cur = nxt; continue
            s['turn'] = {'seat': nxt, 'phase': 'preRoll', 'rolls': 0, 'pendingExtra': False, 'id': s['globalTurn']}
            return

    def _end_turn(self):
        t = self.s['turn']; p = self.s['seats'][t['seat']]
        p['doubles'] = 0; p['fair'] = False; p['turnsTaken'] += 1
        if self.s['lastRound']: self.cnt('turns_played_in_last_round')
        self._start_next(t['seat'])

    def a_SYS_GLOBAL_DRAW(self, a):
        s = self.s
        self.need(s['roundStart'], 'WRONG_PHASE')
        m = s['mini']
        if not m['draw']:
            if m['discard']:
                m['draw'] = [c for c in a['order'] if c in m['discard']]; m['discard'] = []; self.cnt('mini_reshuffle')
            else:
                self.cnt('mini_fallback_general_deck')   # D195: недосяжно, див. звіт
        c = m['draw'].pop(0)
        if c in s['globalsThisRound']: self.cnt('mini_repeat_in_round')   # D110/D160: недосяжно на початку раунду
        m['discard'].append(c)
        self._global(c, None)
        s['roundStart'] = False
        self._start_next(-1)
        if s['limitPending']:   # v8 D233: ліміт, що настав під час відкриття, перевіряється після нього
            s['limitPending'] = False; self._limit()

    def a_SYS_TIME_LIMIT_REACHED(self, a):
        s = self.s
        self.need(s['status'] == 'playing' and not s['lastRound'] and not s['limitPending'], 'WRONG_PHASE')
        if s['roundStart']:
            s['limitPending'] = True; self.cnt('limit_during_roundStart'); return   # GUESS-R9-06: engine приймає і відкладає
        self._limit()

    def _limit(self):
        s = self.s
        s['lastRound'] = True
        act = self.live()
        # v8 D228: останнє живе місце раунду, яке не пропускає хід
        rest = [i for i in act if s['turn'] and i > s['turn']['seat']]
        last = bool(s['turn']) and all(s['seats'][i]['skip'] > 0 for i in rest)
        if last and rest: self.cnt('limit_D228_skippers_behind')
        s['lastRoundEnds'] = s['round'] + 1 if last else s['round']
        if last: self.cnt('limit_extra_round')
        for o in s['trades'].values(): o['openedBeforeLimit'] = True   # v8 D229

    def a_SYS_EMERGENCY_TIME(self, a):
        self.need(self.s['status'] == 'playing', 'WRONG_PHASE'); self.cnt('emergency_time')   # v8 D220: стан engine не змінюється

    def a_SYS_NO_HUMANS(self, a):
        self.need(self.s['status'] == 'playing', 'WRONG_PHASE'); self._finish('noHumans')

    def a_ROLL(self, a):
        i = self.need_seat(a)
        self.need(not self.s['stack'], 'BLOCKED_BY_INTERRUPT')
        t = self.s['turn']
        self.need(t['seat'] == i, 'NOT_YOUR_TURN')
        self.need(self.s['cardChoice'] is None, 'WRONG_PHASE')
        self.need(t['phase'] == 'preRoll' or (t['phase'] == 'postRoll' and t['pendingExtra']), 'WRONG_PHASE')
        d1, d2 = a['d']; p = self.s['seats'][i]
        t['rolls'] += 1; t['pendingExtra'] = False
        if p['jail'] is not None:
            if d1 == d2:
                p['jail'] = None; self._move(i, d1 + d2)
            elif p['jail'] < 2:
                p['jail'] += 1; self._end_turn()
            else:
                p['jail'] = None
                t['phase'] = 'postRoll'
                if self.charge(i, None, JAIL_FINE, 'jailFine', ['move', d1 + d2]):
                    self._move(i, d1 + d2)
            return
        if d1 == d2:
            p['doubles'] += 1
            if p['doubles'] == 3:
                self._send_to_jail(i); return self._end_turn()
            t['pendingExtra'] = True
        self._move(i, d1 + d2)

    def a_JAIL_PAY(self, a):
        i = self.need_turn(a, ['preRoll']); p = self.s['seats'][i]
        self.need(p['jail'] is not None, 'WRONG_PHASE')
        self.need(p['cash'] >= JAIL_FINE, 'INSUFFICIENT_CASH')   # v8 D238
        self.pay(i, None, JAIL_FINE); p['jail'] = None

    def a_JAIL_USE_PASS(self, a):
        i = self.need_turn(a, ['preRoll']); p = self.s['seats'][i]
        self.need(p['jail'] is not None and p['passes'] == 1, 'WRONG_PHASE')
        p['passes'] = 0; p['jail'] = None; self.s['deck']['discard'].append('14')

    def _send_to_jail(self, i):
        p = self.s['seats'][i]
        p['pos'] = JAIL_CELL; p['jail'] = 0; p['doubles'] = 0; self.s['turn']['pendingExtra'] = False

    def _move(self, i, steps):
        p = self.s['seats'][i]; old = p['pos']; new = (old + steps) % 32
        if new < old:
            b = START_BONUS + (min(30, self.s['limit']) if p['role'] == 'traveler' else 0)
            self.bank_pays(i, b)
        p['pos'] = new
        self._land(i)

    def _land(self, i):
        s = self.s; p = s['seats'][i]; c = p['pos']; kind = BOARD[c][0]; t = s['turn']
        t['phase'] = 'postRoll'
        if kind in ('prop', 'infra'):
            cell = s['cells'][c]
            if cell['owner'] is None: t['phase'] = 'awaitBuy'
            elif cell['owner'] != i and not cell['mort']:
                self.charge(i, cell['owner'], self.rent(c), 'rent', ['post'])
        elif kind == 'tax':
            self.charge(i, None, min(100, ceil(Fr(p['cash'], 10))), 'tax', ['post'])
        elif kind == 'event':
            self._card(i, self._draw())
        elif kind == 'gotojail':
            self._send_to_jail(i); self._end_turn()
        elif kind == 'fair':
            p['fair'] = True

    # ---------- картки ----------
    def _draw(self):
        d = self.s['deck']
        while True:
            if not d['draw']:
                order = [c for c in self.spare['deck'] if c in d['discard']]   # v8 D230: повний порядок 20 id, engine фільтрує
                assert len(order) == len(d['discard'])
                d['draw'] = order; d['discard'] = []; self.cnt('deck_reshuffle')
            c = d['draw'].pop(0)
            if c[0] == 'G' and c in self.s['globalsThisRound']:
                d['discard'].append(c); self.cnt('global_repeat_skipped'); continue
            return c

    def _card(self, i, c):
        s = self.s; p = s['seats'][i]; dis = s['deck']['discard']; R = self.R()
        self.cnt('card_' + c)
        if c in ('1', '3'):
            dis.append(c); self.bank_pays(i, floor({'1': 100, '3': 80}[c] * R))
        elif c in ('4', '6'):
            dis.append(c); self.charge(i, None, ceil({'4': 30, '6': 100}[c] * R), 'card', ['post'])
        elif c in TIMEOUT_PICK:
            dz = self.choice_disabled(i, c)
            if dz:   # v8 D238: картка з одним варіантом застосовується сама (GUESS-R9-05: у момент тягнення)
                self.cnt('card_single_option_auto_' + c)
                return self._choose(i, c, 1 - dz[0], None)
            s['cardChoice'] = {'seat': i, 'card': c}; s['turn']['phase'] = 'cardChoice'
        elif c == '8':
            dis.append(c)
            if p['token']: self.cnt('second_toloka_wasted')
            p['token'] = 1
        elif c == '9':
            dis.append(c); self._move(i, 8)
        elif c == '10':
            dis.append(c); self._move(i, (29 - p['pos']) % 32)
        elif c == '12':
            dis.append(c)
            if s['lastRound']: self.cnt('card_12_no_effect_last_round')   # v8 D238
            else: p['skip'] += 1
        elif c == '13':
            dis.append(c)
            if not self.spare['dice']:
                self.cnt('SPARE_DIE_EXHAUSTED'); raise RuntimeError('spare die exhausted')
            die = self.spare['dice'].pop(0)
            self.spare['diceUsed'] = self.spare.get('diceUsed', 0) + 1
            if self.spare['diceUsed'] > 1: self.cnt('second_spare_die_needed')
            self._move(i, die)
        else:
            dis.append(c); self._global(c, i)

    def _global(self, c, by):
        s = self.s; s['globalsThisRound'].append(c)
        if c == 'G3':
            for j in self.live():
                amt = min(100, ceil(Fr(3 * s['seats'][j]['cash'], 100)))
                assert self.charge(j, None, amt, 'globalPay', ['post'])   # борг неможливий: 3% готівки <= готівка
        elif c == 'G6':
            for j in self.live(): self.bank_pays(j, 50)
        else:
            s['globalEvent'] = {'id': c, 'drawnBy': by, 'expires': s['round'] + 1}

    def choice_disabled(self, i, c):
        p = self.s['seats'][i]; d = []
        if c == '7' and (self.s['lastRound'] or not self.torgy_cells(i)): d.append(0)
        if c == '14' and p['passes'] == 1: d.append(0)
        if c == '5' and self.s['lastRound']: d.append(1)   # v8 D238: в «Останньому раунді» лише платіж
        return d

    def torgy_cells(self, i):
        out = []
        for c in self.owned(i):
            cell = self.s['cells'][c]
            if cell['mort']: continue
            if BOARD[c][0] == 'prop' and self.group_has_levels(self.group(c)): continue
            out.append(c)
        return out

    def a_CARD_CHOOSE(self, a):
        i = self.need_seat(a); s = self.s; cc = s['cardChoice']
        self.need(cc is not None and cc['seat'] == i and not s['stack'], 'WRONG_PHASE')
        opt = a['option']; c = cc['card']; p = s['seats'][i]; R = self.R(); dis = s['deck']['discard']
        self.need(opt in (0, 1), 'CHOICE_DISABLED')
        self.need(opt not in self.choice_disabled(i, c), 'CHOICE_DISABLED')   # v8 D238: рахується в момент вибору
        if c == '7' and opt == 0:
            self.need(a.get('cell') in self.torgy_cells(i), 'NOT_OWNER')
        s['cardChoice'] = None; s['turn']['phase'] = 'postRoll'
        self._choose(i, c, opt, a.get('cell'))

    def _choose(self, i, c, opt, cell):
        s = self.s; p = s['seats'][i]; R = self.R(); dis = s['deck']['discard']
        self.cnt('choice_%s_%d' % (c, opt))
        if c == '2':
            if opt == 0: dis.append(c); self.bank_pays(i, floor(50 * R))
            else:
                nc = self._draw(); s['deck']['discard'].append(c); self._card(i, nc)
        elif c == '5':
            dis.append(c)
            if opt == 0: self.charge(i, None, ceil(60 * R), 'card', ['post'])
            else:
                assert not s['lastRound']
                p['skip'] += 1
        elif c == '7':
            dis.append(c)
            if opt == 0: self._push_auction(cell, 'cardTrade', seller=i)
        elif c == '11':
            dis.append(c)
            if opt == 0: self._move(i, (0 - p['pos']) % 32)
            else: self.bank_pays(i, floor(120 * R))
        elif c == '14':
            if opt == 0: p['passes'] = 1
            else: dis.append(c); self.bank_pays(i, floor(40 * R))

    # ---------- купівля й аукціон ----------
    def a_BUY(self, a):
        i = self.need_turn(a, ['awaitBuy']); c = self.s['seats'][i]['pos']
        self.need(self.s['seats'][i]['cash'] >= self.nominal(c), 'INSUFFICIENT_CASH')
        self.pay(i, None, self.nominal(c)); self.s['cells'][c]['owner'] = i; self.s['turn']['phase'] = 'postRoll'

    def a_DECLINE_BUY(self, a):
        i = self.need_turn(a, ['awaitBuy'])
        self.s['turn']['phase'] = 'postRoll'
        self._push_auction(self.s['seats'][i]['pos'], 'declined')

    def _push_auction(self, c, reason, seller=None, liq=None, exclude=()):
        s = self.s; nom = self.nominal(c); cell = s['cells'][c]
        base = self.cell_value(c) if cell['mort'] else nom
        elig = [j for j in self.active() if j != seller and j not in exclude and j not in s['pendingSurrenders']]   # v8 D225, D227
        au = {'kind': 'auction', 'cell': c, 'reason': reason, 'seller': seller, 'nominal': nom,
              'minBid': ceil(Fr(base, 2)), 'step': ceil(Fr(nom, 20)),
              'maxBid': floor(Fr(149 * nom, 100)) if reason == 'cardTrade' else None,
              'high': None, 'passed': [], 'eligible': elig, 'mortgaged': bool(cell['mort']), 'liq': liq}
        s['stack'].append(au); self.cnt('auction_' + reason)
        if not elig: self._close_auction()

    def a_BID(self, a):
        i = self.need_seat(a); au = self.top()
        self.need(au and au['kind'] == 'auction', 'WRONG_PHASE')
        self.need(i in au['eligible'], 'NOT_ELIGIBLE'); self.need(i not in au['passed'], 'PASSED')
        h = au['high']; amt = a['amount']
        if 'expectedHigh' in a: self.need(a['expectedHigh'] == (h['bid'] if h else None), 'STALE_HIGH')
        self.need(not h or h['seat'] != i, 'ALREADY_HIGH_BIDDER')
        lo = h['bid'] + au['step'] if h else au['minBid']
        if au['maxBid'] is not None:
            self.need(amt <= au['maxBid'], 'BID_TOO_HIGH')
            if lo > au['maxBid'] and (not h or h['bid'] < au['maxBid']):
                lo = au['maxBid']; self.cnt('torgy_clamped_last_step')   # v8 D235
        self.need(amt >= lo, 'BID_TOO_LOW')
        cash = self.s['seats'][i]['cash']
        self.need(amt <= cash, 'INSUFFICIENT_CASH')
        if au['mortgaged']: self.need(cash - amt >= ceil(Fr(au['nominal'], 10)), 'CASH_RESERVE_10PCT')
        au['high'] = {'seat': i, 'bid': amt}
        for j in self.s['pendingSurrenders']:   # v8 D225: лідер, що здався і був перебитий, пасує автоматично
            if j in au['eligible'] and j not in au['passed'] and j != i: au['passed'].append(j)
        if au['maxBid'] is not None and amt == au['maxBid']: self.cnt('torgy_closed_at_cap'); return self._close_auction()   # v8 D235
        self._auction_autoclose()

    def a_AUCTION_PASS(self, a):
        i = self.need_seat(a); au = self.top()
        self.need(au and au['kind'] == 'auction', 'WRONG_PHASE')
        self.need(i in au['eligible'] and i not in au['passed'], 'PASSED')
        self.need(not au['high'] or au['high']['seat'] != i, 'ALREADY_HIGH_BIDDER')
        au['passed'].append(i); self._auction_autoclose()

    def _auction_autoclose(self):
        au = self.top(); hs = au['high']['seat'] if au['high'] else None
        if all(j in au['passed'] or j == hs for j in au['eligible']): self._close_auction()

    def a_SYS_AUCTION_CLOSE(self, a):
        au = self.top(); self.need(au and au['kind'] == 'auction', 'WRONG_PHASE'); self._close_auction()

    def _close_auction(self):
        s = self.s; au = s['stack'].pop(); c = au['cell']; cell = s['cells'][c]; h = au['high']; liq = au['liq']
        if h:
            w = h['seat']; bid = h['bid']
            payamt = ceil(Fr(9 * bid, 10)) if (self.role(w) == 'auctioneer' and au['reason'] != 'liquidation') else bid
            if au['reason'] == 'cardTrade':
                self.pay(w, au['seller'], payamt)
                self.bank_pays(au['seller'], floor(Fr(min(bid, au['nominal']), 10)))
            elif au['reason'] == 'liquidation':
                cr = liq['creditor']
                to_cr = min(payamt, liq['owed']) if (cr is not None and s['seats'][cr]['status'] == 'active') else 0
                if to_cr:
                    self.pay(w, cr, to_cr); liq['owed'] -= to_cr
                    if cr == w: self.cnt('liq_creditor_self_paid', to_cr); self.cnt('liq_creditor_won_lot')
                self.pay(w, None, payamt - to_cr)
            else:
                self.pay(w, None, payamt)
            cell['owner'] = w; self.cnt('auction_sold')
            if cell['mort']:   # v8 D232 (для аукціону draft прямо не каже: GUESS-R9-08)
                self.pay(w, None, ceil(Fr(au['nominal'], 10))); cell['mort']['feePaid'] = True
        else:
            self.cnt('auction_nobids_' + au['reason'])
            if au['reason'] != 'cardTrade':
                cell['owner'] = None; cell['mort'] = None; cell['builtAt'] = None
        self._after_pop(liq)

    def _after_pop(self, liq=None):
        if liq is not None:
            return self._next_lot(liq)
        self._settle()

    def _settle(self):
        # v8 D225: відкладені здачі обробляються по одній, коли стек переривань порожній; хід вибулого переходить далі
        s = self.s
        while not s['finished'] and not s['stack'] and s['pendingSurrenders']:
            i = s['pendingSurrenders'][0]; t = s['turn']
            if t and t['seat'] == i and t['phase'] == 'awaitBuy':   # спершу відмова від купівлі (D109), потім здача
                t['phase'] = 'postRoll'; self.cnt('forfeit_pending_awaitBuy_declined')
                self._push_auction(s['seats'][i]['pos'], 'declined'); continue
            s['pendingSurrenders'].pop(0)
            self._bankrupt(i, None, 0)
        if not s['finished'] and not s['stack'] and s['turn'] and s['seats'][s['turn']['seat']]['status'] != 'active':
            cc = s['cardChoice']
            if cc: s['deck']['discard'].append(cc['card']); s['cardChoice'] = None
            self._start_next(s['turn']['seat'])

    # ---------- керування майном ----------
    def need_manage(self, a):
        i = self.need_seat(a); top = self.top()
        if top:
            self.need(top['kind'] == 'debt' and top['debtor'] == i, 'BLOCKED_BY_INTERRUPT')
            self.need(a['t'] in ('SELL_UPGRADE', 'MORTGAGE'), 'DEBT_ACTION_NOT_ALLOWED')
        cc = self.s['cardChoice']
        self.need(not (cc and cc['seat'] == i), 'WRONG_PHASE')   # D109
        return i

    def _build_check(self, i, c, extra_levels=0):
        cell = self.s['cells'][c]
        self.need(BOARD[c][0] == 'prop' and cell['owner'] == i, 'NOT_OWNER')
        g = self.group(c)
        self.need(self.full_group(g, i), 'GROUP_INCOMPLETE')
        self.need(not any(self.s['cells'][x]['mort'] for x in GROUP_CELLS[g]), 'GROUP_HAS_MORTGAGE')
        self.need(cell['level'] < 3, 'MAX_LEVEL')
        self.need(cell['builtAt'] is None or self.s['globalTurn'] - cell['builtAt'] >= len(self.live()), 'LEVEL_COOLDOWN')

    def a_BUILD(self, a):
        i = self.need_manage(a); c = a['cell']; p = self.s['seats'][i]
        self._build_check(i, c)
        # v8 D226: одна разова знижка на рівень, спершу «Ярмарок»; «Толока» лишається (формула engine-draft §4.5 досі множить)
        uf = p['fair']; ut = (not uf) and bool(p['token'])
        price = self.upgrade_price(i, self.group(c), uf, ut)
        self.need(p['cash'] >= price, 'INSUFFICIENT_CASH')
        cap0 = self.capital(i)
        if p['fair'] and p['token']: self.cnt('build_fair_first_token_kept')
        self.pay(i, None, price)
        if uf: p['fair'] = False
        if ut: p['token'] = 0
        cell = self.s['cells'][c]; cell['level'] += 1; cell['builtAt'] = self.s['globalTurn']
        assert self.capital(i) <= cap0, 'build increased capital'

    def a_BUILD_BASKET(self, a):
        i = self.need_manage(a); p = self.s['seats'][i]; cells = sorted(a['cells'])
        self.need(len(set(cells)) == len(cells) and cells, 'WRONG_PHASE')
        for c in cells: self._build_check(i, c)
        tok, fair = p['token'], p['fair']; total = 0
        for c in cells:   # GUESS-R9-02: D226 («Ярмарок» першим, «так само для кошика») проти D113/EC66 («Толока» першою)
            uf = bool(fair) if self.BASKET_FAIR_FIRST else (fair and not tok)
            ut = (not uf) and bool(tok)
            pr = self.upgrade_price(i, self.group(c), uf, ut)
            assert pr >= ceil(Fr(GROUPS[self.group(c)][2], 2))   # інваріант 9
            total += pr
            if ut: tok = 0
            elif uf: fair = False
        self.need(p['cash'] >= total, 'INSUFFICIENT_CASH')
        self.pay(i, None, total); p['token'], p['fair'] = tok, fair
        for c in cells:
            cell = self.s['cells'][c]; cell['level'] += 1; cell['builtAt'] = self.s['globalTurn']

    def a_SELL_UPGRADE(self, a):
        i = self.need_manage(a); c = a['cell']; cell = self.s['cells'][c]
        self.need(BOARD[c][0] == 'prop' and cell['owner'] == i, 'NOT_OWNER'); self.need(cell['level'] > 0, 'MAX_LEVEL')
        self._sell_upgrade(i, c)

    def _sell_upgrade(self, i, c):
        self.s['cells'][c]['level'] -= 1; self.bank_pays(i, GROUPS[self.group(c)][2] // 2)

    def a_MORTGAGE(self, a):
        i = self.need_manage(a); c = a['cell']
        self.need(c in OWNABLE and self.s['cells'][c]['owner'] == i, 'NOT_OWNER')
        self.need(self.s['cells'][c]['level'] == 0, 'HAS_UPGRADES'); self.need(not self.s['cells'][c]['mort'], 'ALREADY_MORTGAGED')
        self._mortgage(i, c)

    def _mortgage(self, i, c):
        pct = Fr(6, 10) if self.role(i) == 'financier' else Fr(1, 2)
        pr = floor(pct * self.nominal(c))
        self.s['cells'][c]['mort'] = {'principal': pr, 'feePaid': False}; self.bank_pays(i, pr)

    def a_REDEEM(self, a):
        i = self.need_manage(a); c = a['cell']; cell = self.s['cells'][c]
        self.need(c in OWNABLE and cell['owner'] == i, 'NOT_OWNER'); self.need(cell['mort'], 'NOT_MORTGAGED')
        cost = self.redeem_cost(c, i)
        self.need(self.s['seats'][i]['cash'] >= cost, 'INSUFFICIENT_CASH')
        cap0 = self.capital(i)
        self.pay(i, None, cost); cell['mort'] = None
        assert self.capital(i) <= cap0

    def a_END_TURN(self, a):
        i = self.need_turn(a, ['postRoll'])
        self.need(not self.s['turn']['pendingExtra'], 'WRONG_PHASE')
        self._end_turn()

    # ---------- обміни ----------
    def bundle_value(self, b):
        return b['cash'] + sum(self.cell_value(c) for c in b['cells']) + b['pass'] * JAIL_FINE

    def _trade_check(self, o, accept):
        s = self.s; f, t = o['from'], o['to']
        self.need(f != t and all(s['seats'][x]['status'] == 'active' and x not in s['pendingSurrenders'] for x in (f, t)), 'NOT_ELIGIBLE')
        self.need(not s['lastRound'] or (accept and o.get('openedBeforeLimit')), 'TRADE_CLOSED')   # v8 D229
        top = self.top()
        if top and top['kind'] == 'debt':
            d = top['debtor']
            if accept: self.need(d in (f, t), 'BLOCKED_BY_INTERRUPT')
            if d in (f, t): self.need(not s['lastRound'], 'TRADE_CLOSED')
        if accept: self.need(not any(x['kind'] in ('auction', 'liquidation') for x in s['stack']), 'BLOCKED_BY_INTERRUPT')
        for who, other, b in ((f, t, o['give']), (t, f, o['get'])):
            self.need(len(b['cells']) <= 1, 'TRADE_LIMIT'); self.need(b['cash'] >= 0, 'TRADE_ITEM_UNAVAILABLE')
            self.need(b['cash'] <= s['seats'][who]['cash'], 'TRADE_ITEM_UNAVAILABLE')
            for c in b['cells']:
                self.need(c in OWNABLE and s['cells'][c]['owner'] == who, 'TRADE_ITEM_UNAVAILABLE')
                if BOARD[c][0] == 'prop': self.need(not self.group_has_levels(self.group(c)), 'TRADE_GROUP_UPGRADED')
                mv = s['moves'].get(str(c))
                if mv and mv['from'] == other and mv['to'] == who:
                    self.need(s['round'] - mv['round'] >= 3, 'TRADE_REVERSE_LOCK')   # v8 D238: до раунду r + 3
            if b['pass']:
                self.need(s['seats'][who]['passes'] == 1, 'TRADE_ITEM_UNAVAILABLE')
                self.need(s['seats'][other]['passes'] == 0 or (o['give']['pass'] and o['get']['pass']), 'JAIL_PASS_LIMIT')
        vg, vt = self.bundle_value(o['give']), self.bundle_value(o['get'])
        self.need(vg + vt > 0 and 100 * vt >= 67 * vg and 100 * vg >= 67 * vt, 'TRADE_UNFAIR')
        key = '%d-%d' % (min(f, t), max(f, t))
        lim = 3 if 'negotiator' in (self.role(f), self.role(t)) else 2
        self.need(s['pairTrades'].get(key, 0) < lim, 'TRADE_LIMIT')
        # v8 D232: 10% платить кожен новий власник під час передачі; немає готівки = обмін не проходить
        delta = {f: o['get']['cash'] - o['give']['cash'], t: o['give']['cash'] - o['get']['cash']}
        fee = {f: 0, t: 0}
        for who, b in ((t, o['give']), (f, o['get'])):
            for c in b['cells']:
                if s['cells'][c]['mort']: fee[who] += ceil(Fr(self.nominal(c), 10))
        for who in (f, t):
            self.need(s['seats'][who]['cash'] + delta[who] >= fee[who], 'CASH_RESERVE_10PCT')
        if top and top['kind'] == 'debt' and top['debtor'] in (f, t):
            d = top['debtor']
            self.need(delta[d] - fee[d] >= 0, 'DEBTOR_CASH_DECREASE')   # v8 D238: з урахуванням збору 10%
        return fee

    def a_TRADE_OFFER(self, a):
        i = self.need_seat(a); s = self.s
        o = {'from': i, 'to': a['to'], 'give': a['give'], 'get': a['get'], 'openedBeforeLimit': False, 'version': 1}
        self.need(0 <= a['to'] < len(s['seats']), 'NOT_ELIGIBLE')
        top = self.top(); debtor = top['debtor'] if top and top['kind'] == 'debt' else None
        out = sum(1 for x in s['trades'].values() if x['from'] == i)
        self.need(out < (2 if debtor == i else 1), 'TRADE_LIMIT')
        self._trade_check(o, False)
        s['tradeSeq'] += 1; s['trades'][str(s['tradeSeq'])] = o

    def a_TRADE_COUNTER(self, a):
        # D161: стара закривається, нова від отримувача. GUESS-R9-09: ліміт вихідних автора зустрічної не описано (тут: діє)
        i = self.need_seat(a); s = self.s; k = str(a['offer']); o = s['trades'].get(k)
        self.need(o and o['to'] == i, 'TRADE_STALE')
        if 'expectedVersion' in a: self.need(a['expectedVersion'] == o['version'], 'OFFER_CHANGED')
        n = {'from': i, 'to': o['from'], 'give': a['give'], 'get': a['get'], 'openedBeforeLimit': False, 'version': 1}
        top = self.top(); debtor = top['debtor'] if top and top['kind'] == 'debt' else None
        out = sum(1 for x in s['trades'].values() if x['from'] == i)
        self.need(out < (2 if debtor == i else 1), 'TRADE_LIMIT')
        self._trade_check(n, False)
        del s['trades'][k]; s['tradeSeq'] += 1; s['trades'][str(s['tradeSeq'])] = n; self.cnt('trade_counter')

    def a_TRADE_ACCEPT(self, a):
        i = self.need_seat(a); s = self.s; o = s['trades'].get(str(a['offer']))
        self.need(o and o['to'] == i, 'TRADE_STALE')
        if 'expectedVersion' in a: self.need(a['expectedVersion'] == o['version'], 'OFFER_CHANGED')
        fee = self._trade_check(o, True)
        f, t = o['from'], o['to']
        if o.get('openedBeforeLimit') and s['lastRound']: self.cnt('trade_accepted_in_last_round_D229')
        top = self.top()
        if top and top['kind'] == 'debt': self.cnt('trade_by_debtor')
        net = o['give']['cash'] - o['get']['cash']
        if net > 0: self.pay(f, t, net)
        elif net < 0: self.pay(t, f, -net)
        for who, other, b in ((f, t, o['give']), (t, f, o['get'])):
            for c in b['cells']:
                cell = s['cells'][c]; cell['owner'] = other
                s['moves'][str(c)] = {'from': who, 'to': other, 'round': s['round']}
                if cell['mort']:
                    if cell['mort']['feePaid']: self.cnt('mortgage_fee_paid_twice')
                    self.pay(other, None, ceil(Fr(self.nominal(c), 10))); cell['mort']['feePaid'] = True
        if o['give']['pass'] != o['get']['pass']:
            g, r = (f, t) if o['give']['pass'] else (t, f)
            s['seats'][g]['passes'] = 0; s['seats'][r]['passes'] = 1
        key = '%d-%d' % (min(f, t), max(f, t)); s['pairTrades'][key] = s['pairTrades'].get(key, 0) + 1
        moved = set(o['give']['cells'] + o['get']['cells'])
        for k in [k for k, x in s['trades'].items() if x is o or moved & set(x['give']['cells'] + x['get']['cells'])]:
            del s['trades'][k]
        self.cnt('trade_done')

    def a_TRADE_REJECT(self, a):
        o = self.s['trades'].get(str(a['offer'])); self.need(o and o['to'] == a['by'], 'TRADE_STALE')
        del self.s['trades'][str(a['offer'])]

    def a_TRADE_CANCEL(self, a):
        o = self.s['trades'].get(str(a['offer'])); self.need(o and o['from'] == a['by'], 'TRADE_STALE')
        del self.s['trades'][str(a['offer'])]

    def a_SYS_TRADE_EXPIRE(self, a):
        self.need(str(a['offer']) in self.s['trades'], 'TRADE_STALE'); del self.s['trades'][str(a['offer'])]

    # ---------- борг і банкрутство ----------
    def need_debt(self, a):
        i = self.need_seat(a); top = self.top()
        self.need(top and top['kind'] == 'debt' and top['debtor'] == i, 'WRONG_PHASE')
        return i, top

    def a_DEBT_PAY(self, a):
        i, d = self.need_debt(a)
        self.need(self.s['seats'][i]['cash'] >= d['amount'], 'DEBT_NOT_COVERED')
        self._debt_pay(i, d)

    def _debt_pay(self, i, d):
        self.s['stack'].pop(); self.pay(i, d['creditor'], d['amount'])
        if d['resume'][0] == 'move': self._move(i, d['resume'][1])
        self._after_pop()

    def a_DECLARE_BANKRUPTCY(self, a):
        i, d = self.need_debt(a)
        self.need(self.liq_value(i) < d['amount'], 'BANKRUPTCY_NOT_ALLOWED')
        self.s['stack'].pop(); self._bankrupt(i, d['creditor'], d['amount'])

    def a_SYS_TIMEOUT_DEBT(self, a):
        top = self.top(); self.need(top and top['kind'] == 'debt', 'WRONG_PHASE')
        i = top['debtor']; p = self.s['seats'][i]
        while p['cash'] < top['amount']:
            ups = [c for c in self.owned(i) if self.s['cells'][c]['level'] > 0]
            if ups:
                c = max(ups, key=lambda c: (GROUPS[self.group(c)][2], -c))   # v8 D238
                self._sell_upgrade(i, c); continue
            free = [c for c in self.owned(i) if not self.s['cells'][c]['mort']]
            if not free: break
            self._mortgage(i, min(free, key=lambda c: (self.nominal(c), c)))
        self.cnt('debt_autoliquidation')
        if p['cash'] >= top['amount']: self._debt_pay(i, top)
        else:
            self.s['stack'].pop(); self._bankrupt(i, top['creditor'], top['amount'])

    def a_SYS_TIMEOUT_CARD(self, a):
        cc = self.s['cardChoice']; self.need(cc is not None and not self.s['stack'], 'WRONG_PHASE')
        opt = TIMEOUT_PICK[cc['card']]
        if opt in self.choice_disabled(cc['seat'], cc['card']):   # GUESS-R9-05: варіант тайм-ауту вимкнено після тягнення (ліміт настав)
            opt = 1 - opt; self.cnt('timeout_pick_disabled_fallback')
        self.a_CARD_CHOOSE({'by': cc['seat'], 'option': opt})

    def a_SYS_TIMEOUT(self, a):
        """engine-draft §3: SYS_TIMEOUT{scope, turnId}. GUESS-R9-03: дефолт ROLL потребує кубиків і spare, яких у типі дії немає;
        тут кімната кладе їх у ту саму дію (d, spare)."""
        s = self.s; sc = a['scope']
        self.need(s['status'] == 'playing' and not s['roundStart'], 'WRONG_PHASE')
        if sc == 'debt': return self.a_SYS_TIMEOUT_DEBT(a)
        t = s['turn']
        self.need(t is not None and not s['stack'], 'BLOCKED_BY_INTERRUPT')
        self.need(a.get('turnId') == t['id'], 'WRONG_PHASE')
        i = t['seat']; self.cnt('timeout_' + sc)
        if sc == 'cardChoice': return self.a_SYS_TIMEOUT_CARD(a)
        self.need(s['cardChoice'] is None, 'WRONG_PHASE')
        if sc == 'awaitBuy':
            self.need(t['phase'] == 'awaitBuy', 'WRONG_PHASE')
            t['phase'] = 'postRoll'; return self._push_auction(s['seats'][i]['pos'], 'timeout')
        self.need(sc in ('turnStep', 'jailDecision'), 'WRONG_PHASE')
        if t['phase'] == 'preRoll' or (t['phase'] == 'postRoll' and t['pendingExtra']):
            return self.a_ROLL({'by': i, 'd': a['d']})
        self.need(t['phase'] == 'postRoll', 'WRONG_PHASE')
        self._end_turn()

    def a_FORFEIT(self, a):
        i = self.need_seat(a); s = self.s; top = self.top(); t = s['turn']
        self.cnt('forfeit')
        if top and top['kind'] == 'debt' and top['debtor'] == i:
            s['stack'].pop(); return self._bankrupt(i, top['creditor'], top['amount'])
        if top:
            # v8 D225: здача під час чужого переривання; майно на аукціони, коли стек спорожніє
            self.cnt('forfeit_deferred_during_interrupt')
            self._surrender_now(i)
            if s['finished']: return
            if top['kind'] == 'auction' and i in top['eligible'] and i not in top['passed'] and not (top['high'] and top['high']['seat'] == i):
                top['passed'].append(i); self._auction_autoclose()
            elif top['kind'] == 'auction' and top['high'] and top['high']['seat'] == i:
                self.cnt('forfeit_by_auction_leader'); self._auction_autoclose()
            return
        cc = s['cardChoice']
        if cc and cc['seat'] == i:
            s['deck']['discard'].append(cc['card']); s['cardChoice'] = None; t['phase'] = 'postRoll'
        if t and t['seat'] == i and t['phase'] == 'awaitBuy':
            self._surrender_now(i)
            if s['finished']: return
            t['phase'] = 'postRoll'
            return self._push_auction(s['seats'][i]['pos'], 'declined')
        self._bankrupt(i, None, 0)

    def _surrender_now(self, i):
        """v8 D225: гравець одразу перестає діяти; борг перед ним стає боргом перед банком; його пропозиції закриваються."""
        s = self.s
        s['pendingSurrenders'].append(i)
        if not self.PENDING_IS_ACTIVE: s['eliminated'].append(i)   # GUESS-R9-01: місце фіксується в момент здачі (D42, D238)
        for x in s['stack']:
            if x['kind'] in ('debt', 'liquidation') and x['creditor'] == i: x['creditor'] = None; self.cnt('forfeit_creditor_to_bank')
            if x['kind'] == 'auction' and x['liq'] and x['liq']['creditor'] == i: x['liq']['creditor'] = None
        for k in [k for k, x in s['trades'].items() if i in (x['from'], x['to'])]: del s['trades'][k]
        if len(self.live()) <= 1:   # GUESS-R9-01: лишився один, хто не здався = кінець одразу (D237), без аукціонів
            self.cnt('finish_on_pending_surrender'); self._finish('lastStanding')

    def _bankrupt(self, i, creditor, owed):
        s = self.s; p = s['seats'][i]
        self.cnt('bankrupt')
        for c in self.owned(i):
            while s['cells'][c]['level'] > 0: self._sell_upgrade(i, c)
        cr_ok = creditor is not None and s['seats'][creditor]['status'] == 'active'
        topay = min(p['cash'], owed) if cr_ok else 0
        if topay: self.pay(i, creditor, topay)
        owed -= topay
        self.pay(i, None, p['cash'])
        if p['passes']: p['passes'] = 0; s['deck']['discard'].append('14')
        p['token'] = 0; p['status'] = 'bankrupt'   # v8 D238: статус одразу
        if i not in s['eliminated']: s['eliminated'].append(i)
        for k in [k for k, x in s['trades'].items() if i in (x['from'], x['to'])]: del s['trades'][k]
        for x in s['stack']:
            if x['kind'] == 'debt' and x['creditor'] == i: x['creditor'] = None
        queue = self.owned(i)
        if len(self.live()) <= 1:   # v8 D237: без аукціонів лотів вибулого
            for c in queue: s['cells'][c].update(owner=None, mort=None, level=0)
            return self._finish('lastStanding')
        liq = {'kind': 'liquidation', 'debtor': i, 'creditor': creditor if cr_ok else None, 'owed': owed, 'queue': queue}
        s['stack'].append(liq)
        self._next_lot(liq)

    def _next_lot(self, liq):
        s = self.s
        if liq['queue']:
            c = liq['queue'].pop(0)
            return self._push_auction(c, 'liquidation', liq=liq)
        assert s['stack'][-1] is liq; s['stack'].pop()
        self._settle()

    def _finish(self, reason):
        s = self.s; idx = self.live()
        idx.sort(key=lambda i: (-self.capital(i), -s['seats'][i]['cash'], -i))
        rest = [i for i in self.active() if i not in idx and i not in s['eliminated']]
        s['ranking'] = idx + rest + list(reversed(s['eliminated']))   # v8 D238: вибулі за порядком вибування, пізніше = вище
        assert sorted(s['ranking']) == list(range(len(s['seats'])))
        s['finished'] = True; s['status'] = 'finished'; s['endReason'] = reason; s['stack'] = []; s['turn'] = None
        for i, p in enumerate(s['seats']):   # лоти банкрута, що не встигли на аукціон, вертаються банку (D237)
            if p['status'] == 'bankrupt':
                for c in self.owned(i): s['cells'][c].update(owner=None, mort=None, level=0)

    # ---------- інваріанти (engine-draft §6) ----------
    def check(self):
        s = self.s
        assert sum(p['cash'] for p in s['seats']) + s['bank'] == self.total0, 'money not conserved'
        for i, p in enumerate(s['seats']):
            assert p['cash'] >= 0 and isinstance(p['cash'], int)
            if p['status'] == 'bankrupt' and not any(x['kind'] == 'liquidation' and x['debtor'] == i for x in s['stack']) \
               and not any(x['kind'] == 'auction' and x['liq'] and x['liq']['debtor'] == i for x in s['stack']):
                assert p['cash'] == 0 and not self.owned(i), 'bankrupt owns something'
        for c in OWNABLE:
            cell = s['cells'][c]
            if cell['level'] > 0:
                assert self.full_group(self.group(c), cell['owner']) and not cell['mort']
            if cell['owner'] is None: assert cell['level'] == 0 and cell['mort'] is None
        d = s['deck']; held = sum(p['passes'] for p in s['seats']); limbo = 1 if s['cardChoice'] else 0
        assert len(d['draw']) + len(d['discard']) + held + limbo == 20, 'deck size %d' % (len(d['draw']) + len(d['discard']) + held + limbo)
        assert len(set(d['draw'] + d['discard'])) == len(d['draw'] + d['discard']), 'duplicate card'
        assert len(s['mini']['draw']) + len(s['mini']['discard']) == 6

    def dump(self):
        return json.dumps(self.s, sort_keys=True)
