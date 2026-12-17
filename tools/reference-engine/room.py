#!/usr/bin/env python3
"""Кімната для engine.py (R9-2, spec v8): RNG, модель часу, боти, fuzz, replay.
Час: годинник К8/D45; «Запас» = резерв 60 с + банк, один пул (D221); після «Запасу» хід доводять дії за замовчуванням (D219);
анімації D236: кидок+рух 4 с, картка 3 с, кінець ходу 1 с, камера 1 с; аукціони здачі й банкрутства поза годинником (D237).
Аукціон у моделі: 6 с + 2 с за ставку, 1 с за пас, не більше 20 с (припущення)."""
import random, sys, json, collections
from engine import *

ANIM_ROLL, ANIM_CARD, ANIM_END, ANIM_CAM = 4, 3, 1, 1


class Room:
    def __init__(self, n, limit=40, seed=0, tdec=8, fuzz=0.0, forfeit=0.0, verify=False, ff_int=0.0, tdecs=None, engine=None, kinds=None):
        self.rng = random.Random(seed); self.e = (engine or Engine)(); self.n = n; self.limit = limit
        self.tdec = tdec; self.fuzz = fuzz; self.forfeit = forfeit; self.verify = verify; self.ff_int = ff_int
        self.tdecs = tdecs or [tdec] * n; self.kinds = kinds or {}
        self.clock = 0.0; self.dec = 0.0; self.real = 0.0; self.turn_id = None
        self.rejects = collections.Counter(); self.steps = 0
        self.zapas = [60 + limit * 60 / (2 * n)] * n          # D221: резерв + банк, один пул
        self.turn_default = False; self.turns = [0] * n; self.default_turns = [0] * n; self.timeout_turns = [0] * n
        self.emergency = False

    def decide(self, i, kind='roll'):
        """D221/D219: чи встигає гравець вирішити сам. Перші 12 с ходу безкоштовні, далі із «Запасу»;
        «Запас» = 0 → решту ходу доводять дії за замовчуванням (прочитання: без додаткових 12 с, GUESS-R9-04)."""
        if self.turn_default: return False
        want = self.tdecs[i] * self.kinds.get(kind, 1.0); free = max(0.0, 12 - self.dec); avail = free + self.zapas[i]
        if want <= avail:
            self.zapas[i] -= max(0.0, want - free); self.dec += want; return True
        self.dec += avail; self.zapas[i] = 0.0; self.turn_default = True; self.default_turns[i] += 1
        return False

    def spare(self):
        deck = PERSONAL + GLOBALS; self.rng.shuffle(deck)
        return {'dice': [self.rng.randint(1, 6) for _ in range(3)], 'deck': deck}

    def do(self, a, must=False):
        e = self.e
        before = e.dump() if (self.verify and e.s) else None
        try:
            e.apply(a)
        except Reject as r:
            self.rejects[a['t'] + ':' + str(r)] += 1
            if before is not None: assert e.dump() == before, 'state changed on reject %s' % a
            if must: raise RuntimeError('must-action rejected: %s %s' % (a, r))
            return False
        e.check()
        return True

    def setup(self):
        r = self.rng; n = self.n
        deck = PERSONAL + GLOBALS; r.shuffle(deck); mini = GLOBALS[:]; r.shuffle(mini)
        so = None
        if n == 5:
            gs = r.sample(list(GROUPS), 5); so = {str(i): r.choice(GROUP_CELLS[g]) for i, g in enumerate(gs)}
        self.do({'t': 'SYS_START', 'n': n, 'limit': self.limit, 'deck': deck, 'mini': mini, 'startObjects': so}, True)
        offers = {str(i): r.sample(ROLES, 2) for i in range(n)}
        self.do({'t': 'SYS_ROLE_OFFERS', 'offers': offers}, True)
        for i in range(n):
            if r.random() < 0.9: self.do({'t': 'PICK_ROLE', 'by': i, 'role': r.choice(offers[str(i)])}, True)
        rand = ROLES[:]; r.shuffle(rand)
        self.do({'t': 'SYS_ROLE_RESOLVE', 'rand': rand, 'timeoutPick': {str(i): r.randint(0, 1) for i in range(n)}}, True)

    # ---- боти ----
    def manage(self, i):
        e = self.e; s = e.s; p = s['seats'][i]; r = self.rng
        for c in e.owned(i):
            cell = s['cells'][c]
            if cell['mort'] and p['cash'] - e.redeem_cost(c, i) >= 400:
                self.do({'t': 'REDEEM', 'by': i, 'cell': c})
        for g in GROUPS:
            if not e.full_group(g, i) or any(s['cells'][c]['mort'] for c in GROUP_CELLS[g]): continue
            cand = [c for c in GROUP_CELLS[g] if s['cells'][c]['level'] < 3 and
                    (s['cells'][c]['builtAt'] is None or s['globalTurn'] - s['cells'][c]['builtAt'] >= len(e.live()))]
            if not cand: continue
            if len(cand) >= 2 and r.random() < 0.3 and p['cash'] - 2 * GROUPS[g][2] >= 250:
                self.do({'t': 'BUILD_BASKET', 'by': i, 'cells': cand[:2]})
            else:
                c = min(cand, key=lambda c: s['cells'][c]['level'])
                if p['cash'] - e.upgrade_price(i, g, p['fair'], p['token']) >= 250:
                    self.do({'t': 'BUILD', 'by': i, 'cell': c})

    def try_trade(self, i):
        e = self.e; s = e.s; p = s['seats'][i]
        for g in GROUPS:
            mine = [c for c in GROUP_CELLS[g] if s['cells'][c]['owner'] == i]
            if len(mine) != 2: continue
            third = [c for c in GROUP_CELLS[g] if c not in mine][0]; o = s['cells'][third]['owner']
            if o is None or s['seats'][o]['status'] != 'active': continue
            price = (145 * e.cell_value(third)) // 100
            if p['cash'] < price + 150: continue
            if self.do({'t': 'TRADE_OFFER', 'by': i, 'to': o, 'give': {'cash': price, 'cells': [], 'pass': 0},
                        'get': {'cash': 0, 'cells': [third], 'pass': 0}}):
                oid = s['tradeSeq']
                if self.rng.random() < 0.5: self.do({'t': 'TRADE_ACCEPT', 'by': o, 'offer': oid})
                else: self.do({'t': 'TRADE_REJECT', 'by': o, 'offer': oid})
            return

    def auction_step(self, au):
        e = self.e; s = e.s; r = self.rng
        hs = au['high']['seat'] if au['high'] else None
        todo = [j for j in au['eligible'] if j not in au['passed'] and j != hs]
        if not todo or (self.fuzz and r.random() < 0.05):
            return self.do({'t': 'SYS_AUCTION_CLOSE'}, True)
        j = r.choice(todo); p = s['seats'][j]; c = au['cell']
        lo = au['high']['bid'] + au['step'] if au['high'] else au['minBid']
        if au['maxBid'] is not None: lo = min(lo, au['maxBid'])
        val = e.cell_value(c)
        g = e.group(c)
        if g and sum(1 for x in GROUP_CELLS[g] if s['cells'][x]['owner'] == j) >= 1: val = val * 14 // 10
        if au['liq'] and au['liq']['creditor'] == j and au['liq']['owed'] > 0: val = max(val, lo)  # кредитор платить сам собі
        if lo <= val and lo <= p['cash'] - 60 and self.do({'t': 'BID', 'by': j, 'amount': lo}):
            self.aucost += 2; return
        self.do({'t': 'AUCTION_PASS', 'by': j}, True); self.aucost += 1

    def debt_step(self, d):
        e = self.e; s = e.s; i = d['debtor']; p = s['seats'][i]; r = self.rng
        self.debt_dec += self.tdec
        if p['cash'] >= d['amount']: return self.do({'t': 'DEBT_PAY', 'by': i}, True)
        if self.fuzz and r.random() < 0.3 and not s['lastRound']:
            cs = [c for c in e.owned(i) if not (BOARD[c][0] == 'prop' and e.group_has_levels(e.group(c)))]
            others = [j for j in e.active() if j != i]
            if cs and others:
                c = r.choice(cs); j = r.choice(others)
                if self.do({'t': 'TRADE_OFFER', 'by': i, 'to': j, 'give': {'cash': 0, 'cells': [c], 'pass': 0},
                            'get': {'cash': e.cell_value(c), 'cells': [], 'pass': 0}}):
                    self.do({'t': 'TRADE_ACCEPT', 'by': j, 'offer': s['tradeSeq']})
                    for k in [k for k, x in s['trades'].items() if x['from'] == i]:
                        self.do({'t': 'TRADE_CANCEL', 'by': i, 'offer': int(k)})
                    return
        mode = r.random()
        if mode < 0.4: return self.do({'t': 'SYS_TIMEOUT_DEBT'}, True)
        if e.liq_value(i) < d['amount']:
            return self.do({'t': 'DECLARE_BANKRUPTCY', 'by': i}, True)
        free = [c for c in e.owned(i) if not s['cells'][c]['mort'] and s['cells'][c]['level'] == 0]
        if free: return self.do({'t': 'MORTGAGE', 'by': i, 'cell': max(free, key=e.nominal)}, True)
        ups = [c for c in e.owned(i) if s['cells'][c]['level'] > 0]
        return self.do({'t': 'SELL_UPGRADE', 'by': i, 'cell': min(ups, key=e.nominal)}, True)

    def choose(self, cc):
        e = self.e; s = e.s; i = cc['seat']; c = cc['card']; p = s['seats'][i]; r = self.rng
        dis = e.choice_disabled(i, c)
        if (self.fuzz and r.random() < 0.15) or not self.decide(i, 'card'):
            return self.do({'t': 'SYS_TIMEOUT', 'scope': 'cardChoice', 'turnId': s['turn']['id'], 'spare': self.spare()}, True)
        if c == '2': opt = 1 if r.random() < 0.3 else 0
        elif c == '5': opt = 0 if p['cash'] > 600 else 1
        elif c == '7': opt = 0 if (0 not in dis and r.random() < (0.5 if self.fuzz else 0.15)) else 1
        elif c == '11': opt = 0 if 240 > 120 * e.R() else 1
        else: opt = 1 if 0 in dis else (0 if r.random() < 0.5 else 1)
        if opt in dis: opt = 1 - opt; e.cnt('choice_changed_limit_arrived_mid_choice')
        a = {'t': 'CARD_CHOOSE', 'by': i, 'option': opt, 'spare': self.spare()}
        if c == '7' and opt == 0: a['cell'] = r.choice(e.torgy_cells(i))
        self.do(a, True)

    def fuzz_action(self):
        e = self.e; s = e.s; r = self.rng; n = self.n; i = r.randrange(n)
        c = r.choice(OWNABLE)
        kind = r.choice(['BUILD', 'SELL_UPGRADE', 'MORTGAGE', 'REDEEM', 'TRADE', 'ACCEPT', 'REJECT', 'BID', 'AUCTION_PASS',
                         'END_TURN', 'ROLL', 'DEBT_PAY', 'DECLARE_BANKRUPTCY', 'CARD_CHOOSE', 'JAIL_PAY', 'BUY', 'BASKET',
                         'DECLINE_BUY', 'JAIL_USE_PASS', 'COUNTER', 'TIMEOUT', 'EMERGENCY', 'CANCEL'])
        if kind == 'EMERGENCY': return self.do({'t': 'SYS_EMERGENCY_TIME'})
        if kind == 'TIMEOUT':
            return self.do({'t': 'SYS_TIMEOUT', 'scope': r.choice(['turnStep', 'awaitBuy', 'cardChoice', 'jailDecision', 'debt']),
                            'turnId': s['turn']['id'] if s['turn'] and r.random() < 0.9 else -1,
                            'd': [r.randint(1, 6), r.randint(1, 6)], 'spare': self.spare()})
        if kind in ('COUNTER', 'CANCEL'):
            if not s['trades']: return
            k = r.choice(list(s['trades'])); o = s['trades'][k]
            if kind == 'CANCEL': return self.do({'t': 'TRADE_CANCEL', 'by': o['from'], 'offer': int(k)})
            return self.do({'t': 'TRADE_COUNTER', 'by': o['to'], 'offer': int(k), 'expectedVersion': o['version'],
                            'give': o['get'], 'get': dict(o['give'], cash=o['give']['cash'] + r.choice([0, 10, 50]))})
        if kind == 'TRADE':
            j = r.randrange(n)
            def bundle(k):
                own = e.owned(k)
                return {'cash': r.choice([0, 0, 50, 100, 200, 400]), 'cells': r.sample(own, min(len(own), r.choice([0, 1, 1, 2]))),
                        'pass': r.choice([0, 0, 0, 1])}
            return self.do({'t': 'TRADE_OFFER', 'by': i, 'to': j, 'give': bundle(i), 'get': bundle(j)})
        if kind in ('ACCEPT', 'REJECT'):
            if not s['trades']: return
            k = r.choice(list(s['trades'])); o = s['trades'][k]
            return self.do({'t': 'TRADE_' + kind, 'by': o['to'] if r.random() < 0.9 else i, 'offer': int(k), 'expectedVersion': o['version'] if r.random() < 0.9 else 99})
        if kind == 'BID':
            return self.do({'t': 'BID', 'by': i, 'amount': r.choice([1, 35, 55, 90, 120, 150, 268, 283, 447, 5000])})
        if kind == 'ROLL':
            return self.do({'t': 'ROLL', 'by': i, 'd': [r.randint(1, 6), r.randint(1, 6)], 'spare': self.spare()})
        if kind == 'CARD_CHOOSE':
            return self.do({'t': 'CARD_CHOOSE', 'by': i, 'option': r.randint(0, 1), 'cell': c, 'spare': self.spare()})
        if kind == 'BASKET':
            return self.do({'t': 'BUILD_BASKET', 'by': i, 'cells': r.sample(OWNABLE, 2)})
        self.do({'t': kind, 'by': i, 'cell': c})

    # ---- головний цикл ----
    def run(self):
        self.setup(); e = self.e; r = self.rng
        self.aucost = 0; self.debt_dec = 0
        while not e.s['finished']:
            s = e.s; self.steps += 1
            assert self.steps < 300000, 'stuck'
            if not s['lastRound'] and not s['limitPending'] and self.clock + min(self.dec, 12) >= self.limit * 60:
                self.do({'t': 'SYS_TIME_LIMIT_REACHED'}, True); self.limit_at_round = s['round']
            if not self.emergency and self.real >= 2.5 * self.limit * 60:   # D220
                self.emergency = True; self.zapas = [0.0] * self.n; self.do({'t': 'SYS_EMERGENCY_TIME'}, True)
            if s['roundStart']:
                if self.fuzz and not s['lastRound'] and not s['limitPending'] and r.random() < 0.02:
                    self.do({'t': 'SYS_TIME_LIMIT_REACHED'}, True)   # D233: ліміт під час відкриття міні-колоди
                o = GLOBALS[:]; r.shuffle(o); self.do({'t': 'SYS_GLOBAL_DRAW', 'order': o}, True)
                self.clock += ANIM_CARD; self.real += ANIM_CARD; continue
            if self.fuzz and r.random() < self.fuzz: self.fuzz_action()
            pf = self.forfeit + (self.ff_int if e.s['stack'] else 0.0)
            if pf and r.random() < pf and len(e.active()) > 1:
                self.do({'t': 'FORFEIT', 'by': r.choice(e.active())})
            if e.s['finished']: break
            if e.s['roundStart']: continue
            top = e.top()
            if top and top['kind'] == 'auction':
                if self.aucost == 0: self.aucost = 6
                self.auction_step(top)
                nt = e.top()
                if nt is not top:
                    if top['reason'] != 'liquidation': self.clock += min(20, self.aucost)   # D237
                    self.real += min(20, self.aucost); self.aucost = 0
                continue
            if top and top['kind'] == 'debt':
                self.debt_step(top)
                if e.top() is not top:
                    self.clock += min(12, self.debt_dec); self.real += self.debt_dec; self.debt_dec = 0
                continue
            assert not top, top
            if s['cardChoice']:
                self.choose(s['cardChoice']); continue
            t = s['turn']
            if t['id'] != self.turn_id:
                self._close_turn(); self.turn_id = t['id']; self.turn_seat = t['seat']
            i = t['seat']; p = s['seats'][i]
            for j in e.live(): self.manage(j)
            if t['phase'] == 'preRoll' and r.random() < 0.25: self.try_trade(i)
            TO = lambda scope: self.do({'t': 'SYS_TIMEOUT', 'scope': scope, 'turnId': t['id'],
                                        'd': [r.randint(1, 6), r.randint(1, 6)], 'spare': self.spare()}, True)
            if t['phase'] == 'preRoll' or (t['phase'] == 'postRoll' and t['pendingExtra']):
                first = t['rolls'] == 0
                mine = self.decide(i)
                if not mine and first: self.timeout_turns[i] += 1   # D54/D114: тайм-аут ходу лише до першого кидка
                self.clock += ANIM_ROLL; self.real += ANIM_ROLL
                if not mine: TO('jailDecision' if p['jail'] is not None else 'turnStep')
                else:
                    if p['jail'] is not None:
                        if p['passes'] and r.random() < 0.7: self.do({'t': 'JAIL_USE_PASS', 'by': i}, True)
                        elif p['cash'] > 400 and s['round'] < 12 and r.random() < 0.6: self.do({'t': 'JAIL_PAY', 'by': i}, True)
                    self.do({'t': 'ROLL', 'by': i, 'd': [r.randint(1, 6), r.randint(1, 6)], 'spare': self.spare()}, True)
            elif t['phase'] == 'awaitBuy':
                nom = e.nominal(p['pos'])
                if not self.decide(i, 'buy'): TO('awaitBuy')
                elif p['cash'] - nom >= 100 and r.random() < 0.93: self.do({'t': 'BUY', 'by': i}, True)
                else: self.do({'t': 'DECLINE_BUY', 'by': i}, True)
            elif t['phase'] == 'postRoll':
                if self.fuzz and r.random() < 0.3: TO('turnStep')
                else: self.do({'t': 'END_TURN', 'by': i}, True)
            else:
                raise RuntimeError('unknown phase %s' % t['phase'])
        self._close_turn()
        return self

    def _close_turn(self):
        if self.turn_id is None: return
        d = self.dec; i = self.turn_seat
        self.turns[i] += 1
        self.clock += min(d, 12) + ANIM_END + ANIM_CAM; self.real += d + ANIM_END + ANIM_CAM; self.dec = 0
        self.turn_default = False

    def replay_ok(self):
        e2 = type(self.e)()
        for a in self.e.log: e2.apply(json.loads(json.dumps(a)))
        return e2.dump() == self.e.dump()


def batch(n, games, **kw):
    st = collections.Counter(); wins = collections.Counter(); rej = collections.Counter()
    rounds = []; real = []; reasons = collections.Counter(); rolewin = collections.Counter(); rolecnt = collections.Counter()
    replay_bad = 0; tt = dt = to = 0; exh = 0; clockm = []
    for g in range(games):
        rm = Room(n, seed=g * 7919 + n, **kw).run(); e = rm.e
        tt += sum(rm.turns); dt += sum(rm.default_turns); to += sum(rm.timeout_turns); exh += sum(1 for z in rm.zapas if z <= 0)
        clockm.append(rm.clock / 60)
        st.update(e.stats); rej.update(rm.rejects); wins[e.s['ranking'][0]] += 1
        rounds.append(e.s['round']); real.append(rm.real / 60); reasons[e.s['endReason']] += 1
        for i, p in enumerate(e.s['seats']): rolecnt[p['role']] += 1
        rolewin[e.s['seats'][e.s['ranking'][0]]['role']] += 1
        if g % 10 == 0 and not rm.replay_ok(): replay_bad += 1
    return dict(n=n, games=games, stats=st, wins=wins, rej=rej, rounds=rounds, real=real, reasons=reasons,
                rolewin=rolewin, rolecnt=rolecnt, replay_bad=replay_bad, tt=tt, dt=dt, to=to, exh=exh, clockm=clockm)


def report(title, b, keys=None):
    g = b['games']; n = b['n']
    print('\n=== %s: %d гравців, %d партій ===' % (title, n, g))
    print('раундів: сер %.1f (мін %d, макс %d); реальних хв: сер %.1f, макс %.1f' % (
        sum(b['rounds']) / g, min(b['rounds']), max(b['rounds']), sum(b['real']) / g, max(b['real'])))
    print('кінець:', dict(b['reasons']), '| replay розбіжностей:', b['replay_bad'], '| годинник сер %.1f хв' % (sum(b['clockm']) / g))
    print('час (D219/D221): ходів %d, з них доведено діями за замовчуванням %.1f%%, тайм-аутів ходу %.1f%%; гравців із «Запасом» 0 на кінець: %.1f%%'
          % (b['tt'], 100 * b['dt'] / max(1, b['tt']), 100 * b['to'] / max(1, b['tt']), 100 * b['exh'] / (g * n)))
    print('перемоги за місцями %:', ' / '.join('%.1f' % (100 * b['wins'][i] / g) for i in range(n)))
    print('ролі (індекс):', ', '.join('%s %.2f' % (r, (b['rolewin'][r] / max(1, b['rolecnt'][r])) * n) for r in ROLES))
    st = b['stats']
    for k in sorted(st):
        if keys is None or any(k.startswith(x) for x in keys): print('  %-40s %8d  (%.3f/партію)' % (k, st[k], st[k] / g))
    if b['rej']: print('  відхилених дій:', sum(b['rej'].values()), '| топ:', b['rej'].most_common(6))


if __name__ == '__main__':
    games = int(sys.argv[1]) if len(sys.argv) > 1 else 300
    mode = sys.argv[2] if len(sys.argv) > 2 else 'base'
    FK = ['forfeit', 'debt', 'trade', 'SPARE', 'second', 'torgy', 'liq', 'mortgage', 'build_', 'mini', 'bankrupt', 'limit',
          'card_single', 'card_12', 'timeout', 'finish_on', 'offer_', 'emergency', 'global_repeat', 'deck_resh']
    if mode == 'base':
        for n in (2, 3, 4, 5):
            report('База, боти 8 с, 40 хв', batch(n, games, tdec=8))
        report('Короткий режим 20 хв, боти 8 с', batch(4, games, limit=20, tdec=8), keys=['turn', 'limit', 'skip', 'card_12', 'card_single'])
    elif mode == 'time':
        for td in (20, 30, 45):
            for n in (2, 3, 4, 5):
                report('Люди %d с на рішення, 40 хв' % td, batch(n, games, tdec=td), keys=['timeout', 'limit', 'emergency'])
        report('Один повільний (45 с) серед 20 с, 40 хв', batch(4, games, tdecs=[45, 20, 20, 20]), keys=['timeout', 'limit', 'emergency'])
    elif mode == 'time2':
        K = {'roll': 0.4, 'buy': 1.0, 'card': 0.75}
        for td in (20, 30, 45):
            for n in (2, 4, 5):
                report('Люди: кидок %.0f с, купівля %d с, картка %.0f с; 40 хв' % (0.4 * td, td, 0.75 * td), batch(n, games, tdec=td, kinds=K), keys=['timeout', 'limit', 'emergency'])
    elif mode == 'fuzz':
        for n in (2, 3, 4, 5):
            report('FUZZ 10% випадкових дій + здачі', batch(n, games, tdec=8, fuzz=0.10, forfeit=0.002, verify=True), keys=FK)
    elif mode == 'literal':
        class Literal(Engine): PENDING_IS_ACTIVE = True
        for n in (2, 3, 4, 5):
            report('FUZZ D225 буквально (місце з черги лишається active)', batch(n, games, tdec=8, fuzz=0.05, forfeit=0.001, ff_int=0.20, verify=True, engine=Literal), keys=FK)
    elif mode == 'forfeit':
        for n in (2, 3, 4, 5):
            report('FUZZ D225: здачі під час переривань (20% на крок переривання)', batch(n, games, tdec=8, fuzz=0.05, forfeit=0.001, ff_int=0.20, verify=True), keys=FK)
