"""Spec v9 overlay on the R9-2 reference engine and room.

tools/reference-engine/ was written against spec v8 with GUESS-R9-xx defaults; spec v9 (D249-D264)
closed those guesses. The reference stays untouched (AGENTS.md), so every v9 difference lives here as a
small subclass override, each tagged with its decision id. Golden replays are exported from EngineV9.

Differences from the reference (all are spec v9 decisions, none is a new rule):
- D249: SYS_TIMEOUT(awaitBuy) buys at nominal when cash suffices, otherwise auction(timeout).
- D258: cardChoice.disabled is computed when the card is drawn and stored; CARD_CHOOSE and the timeout
  default read the stored value (the reference recomputed it at choice time).
- D255: a surrendered seat gets status 'surrendered' at the moment of FORFEIT (tracked in a `surrendered` list,
  mapped onto seat status by journal.golden_state; the reference only had pendingSurrenders/eliminated).
- D261: SYS_EMERGENCY_TIME sets `emergency = true`; reject codes BID_ABOVE_CAP, TRADE_LAST_ROUND,
  TRADE_REVERSE_BLOCKED; a time limit during roundStart is deferred by the room, so the engine rejects
  SYS_TIME_LIMIT_REACHED while roundStart (the reference deferred it inside the engine).

After v9 (spec §25, D188 change list; each a new rule, not a v9 decision):
- D269 (З8): a trade with cash on both sides is rejected with TRADE_UNFAIR before any other trade check.
"""
import os
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', 'reference-engine'))

import json  # noqa: E402

import engine as ref  # noqa: E402
import journal  # noqa: E402
import room as refroom  # noqa: E402

Reject = ref.Reject
TIMEOUT_PICK = ref.TIMEOUT_PICK

# D261: renamed reject codes (spec v9 §3.1 names).
CODE_V9 = {
    'BID_TOO_HIGH': 'BID_ABOVE_CAP',
    'TRADE_CLOSED': 'TRADE_LAST_ROUND',
    'TRADE_REVERSE_LOCK': 'TRADE_REVERSE_BLOCKED',
}


class EngineV9(ref.Engine):
    BASKET_FAIR_FIRST = True   # D256
    PENDING_IS_ACTIVE = False  # D255

    def need(self, cond, code):
        if not cond:
            raise Reject(CODE_V9.get(code, code))

    def a_SYS_START(self, a):
        super().a_SYS_START(a)
        self.s['emergency'] = False   # D261
        self.s['surrendered'] = []    # D255

    # ---- D261: emergency flag; limit during roundStart is deferred by the room ----
    def a_SYS_EMERGENCY_TIME(self, a):
        super().a_SYS_EMERGENCY_TIME(a)
        self.s['emergency'] = True

    def a_SYS_TIME_LIMIT_REACHED(self, a):
        self.need(not self.s['roundStart'], 'WRONG_PHASE')
        super().a_SYS_TIME_LIMIT_REACHED(a)

    # ---- D249: default for a free property = buy at nominal if cash suffices ----
    def a_SYS_TIMEOUT(self, a):
        s = self.s
        if a.get('scope') == 'awaitBuy':
            self.need(s['status'] == 'playing' and not s['roundStart'], 'WRONG_PHASE')
            t = s['turn']
            self.need(t is not None and not s['stack'], 'BLOCKED_BY_INTERRUPT')
            self.need(a.get('turnId') == t['id'], 'WRONG_PHASE')
            self.need(s['cardChoice'] is None, 'WRONG_PHASE')
            self.need(t['phase'] == 'awaitBuy', 'WRONG_PHASE')
            i = t['seat']
            self.cnt('timeout_awaitBuy')
            c = s['seats'][i]['pos']
            if s['seats'][i]['cash'] >= self.nominal(c):
                self.cnt('timeout_awaitBuy_bought_D249')
                self.pay(i, None, self.nominal(c))
                s['cells'][c]['owner'] = i
                t['phase'] = 'postRoll'
                return
            t['phase'] = 'postRoll'
            return self._push_auction(c, 'timeout')
        return super().a_SYS_TIMEOUT(a)

    # ---- D258: disabled options fixed at draw time ----
    def _card(self, i, c):
        super()._card(i, c)
        cc = self.s['cardChoice']
        if cc is not None and cc['seat'] == i and cc['card'] == c and 'disabled' not in cc:
            cc['disabled'] = self.choice_disabled(i, c)

    def a_CARD_CHOOSE(self, a):
        i = self.need_seat(a)
        s = self.s
        cc = s['cardChoice']
        self.need(cc is not None and cc['seat'] == i and not s['stack'], 'WRONG_PHASE')
        opt = a.get('option')
        c = cc['card']
        self.need(opt in (0, 1), 'CHOICE_DISABLED')
        self.need(opt not in cc['disabled'], 'CHOICE_DISABLED')
        if c == '7' and opt == 0:
            self.need(a.get('cell') in self.torgy_cells(i), 'NOT_OWNER')
        s['cardChoice'] = None
        s['turn']['phase'] = 'postRoll'
        self._choose(i, c, opt, a.get('cell'))

    def a_SYS_TIMEOUT_CARD(self, a):
        cc = self.s['cardChoice']
        self.need(cc is not None and not self.s['stack'], 'WRONG_PHASE')
        opt = TIMEOUT_PICK[cc['card']]
        if opt in cc['disabled']:
            opt = 1 - opt
            self.cnt('timeout_pick_disabled_fallback')
        self.a_CARD_CHOOSE({'by': cc['seat'], 'option': opt})

    def _choose(self, i, c, opt, cell):
        # D258: options are fixed at draw. #5 "skip a turn" chosen after the limit arrived mid-choice is
        # still allowed (the reference asserted it impossible because it recomputed `disabled`).
        if c == '5' and opt == 1 and self.s['lastRound']:
            self.cnt('choice_5_skip_after_limit_D258')
            self.s['deck']['discard'].append(c)
            self.s['seats'][i]['skip'] += 1
            return
        return super()._choose(i, c, opt, cell)

    # ---- D269 (spec §25 З8, after v9): cash goes one way only in a trade ----
    def _trade_check(self, o, accept):
        self.need(o['give']['cash'] == 0 or o['get']['cash'] == 0, 'TRADE_UNFAIR')
        return super()._trade_check(o, accept)

    # ---- coverage counters only (not state) ----
    def a_TRADE_ACCEPT(self, a):
        o = self.s['trades'].get(str(a.get('offer')))
        mort = o is not None and any(self.s['cells'][c]['mort'] for c in o['give']['cells'] + o['get']['cells'])
        super().a_TRADE_ACCEPT(a)
        if mort:
            self.cnt('trade_mortgaged_transfer_D232')

    def _finish(self, reason):
        super()._finish(reason)
        self.cnt('finish_' + reason)

    # ---- D255: status 'surrendered' from the moment of FORFEIT ----
    def a_FORFEIT(self, a):
        i = self.need_seat(a)
        if i not in self.s['surrendered']:
            self.s['surrendered'].append(i)
        try:
            super().a_FORFEIT(a)
        except Reject:
            self.s['surrendered'].remove(i)
            raise


class RoomV9(refroom.Room):
    """Reference room with v9 room duties and tempo variants.

    - D261: a time limit that arrives during roundStart is held by the room and sent after SYS_GLOBAL_DRAW.
    - Debt timeout goes through SYS_TIMEOUT{scope: 'debt'} (the reference room used an internal action).
    - Tempos change only the room's time model (zapas, after-zapas window, emergency), never the engine.
    """

    TEMPOS = ('normal', 'training', 'calm', 'noTimers', 'firstGame')

    def __init__(self, n, limit=40, seed=0, tempo='normal', **kw):
        super().__init__(n, limit=limit, seed=seed, engine=EngineV9, **kw)
        assert tempo in self.TEMPOS, tempo
        self.tempo = tempo
        if tempo in ('training', 'calm'):   # D178: bank x2
            self.zapas = [60 + 2 * limit * 60 / (2 * n)] * n
        if tempo == 'noTimers':
            self.zapas = [float('inf')] * n
        self.held_limit = False
        self.pending = []   # fuzz: open offers (offer id, recipient, version seen)
        self.seq = 0
        self.entries = []   # JSON lines: {seq, action, ok, state | error}

    def do(self, a, must=False):
        a = dict(a)
        if a['t'] == 'SYS_TIMEOUT_DEBT':
            s = self.e.s
            a = {'t': 'SYS_TIMEOUT', 'scope': 'debt', 'turnId': s['turn']['id'] if s and s['turn'] else -1}
        if a['t'] == 'SYS_TIME_LIMIT_REACHED' and self.e.s is not None and self.e.s['roundStart']:
            if not self.held_limit and not self.e.s['lastRound']:
                self.held_limit = True   # D261: the room defers the limit until the mini-deck reveal is over
                self.e.cnt('limit_during_roundStart_deferred')
            return True
        if self.e.s is not None and a['t'] in ('BID', 'TRADE_ACCEPT', 'TRADE_COUNTER'):
            self._fill_expected(a)
        s = self.e.s
        seq = self.seq + 1
        c = journal.canonical(a, s, seq)
        before = self.e.dump() if s is not None else None
        try:
            self.e.apply(journal.to_ref(c, s))   # the engine runs exactly what the journal says
        except Reject as r:
            code = str(r)
            self.rejects[a['t'] + ':' + code] += 1
            assert before is None or self.e.dump() == before, 'state changed on reject %s' % a
            self.entries.append(json.dumps({'seq': seq, 'action': c, 'ok': False, 'error': code}, sort_keys=True))
            if must:
                raise RuntimeError('must-action rejected: %s %s' % (a, code))
            return False
        self.e.check()
        self.seq = seq
        self.entries.append(json.dumps({'seq': seq, 'action': c, 'ok': True,
                                        'state': journal.golden_state(self.e.s, seq)}, sort_keys=True))
        if a['t'] == 'SYS_GLOBAL_DRAW' and self.held_limit and not self.e.s['finished']:
            self.held_limit = False
            self.do({'t': 'SYS_TIME_LIMIT_REACHED'}, True)
        return True

    def _fill_expected(self, a):
        """Canonical v9 actions always carry expectedHigh / expectedVersion. Fill them with the current value when
        the room left them out, which keeps the reference behaviour (the check passes)."""
        s = self.e.s
        if a['t'] == 'BID' and 'expectedHigh' not in a:
            top = self.e.top()
            a['expectedHigh'] = top['high']['bid'] if (top and top['kind'] == 'auction' and top['high']) else None
        if a['t'] in ('TRADE_ACCEPT', 'TRADE_COUNTER') and 'expectedVersion' not in a:
            o = s['trades'].get(str(a.get('offer')))
            a['expectedVersion'] = o['version'] if o else 1

    def decide(self, i, kind='roll'):
        if self.tempo == 'noTimers':
            return True
        return super().decide(i, kind)

    def run(self):
        if self.tempo == 'noTimers':
            # D224: no emergency limit without timers. The base loop checks `self.emergency`.
            self.emergency = True
        return super().run()

    # ---- fuzz-only probes: reach scenario situations the reference bots never produce ----
    def try_trade(self, i):
        """Fuzz modes: half of the bot's offers stay open and are answered later (pending), so offers live across
        the time limit (S7, D229) and across changes of their items (S15, D43)."""
        if not self.fuzz or self.rng.random() < 0.5:
            return super().try_trade(i)
        e = self.e
        s = e.s
        p = s['seats'][i]
        for g in ref.GROUPS:
            mine = [c for c in ref.GROUP_CELLS[g] if s['cells'][c]['owner'] == i]
            if len(mine) != 2:
                continue
            third = [c for c in ref.GROUP_CELLS[g] if c not in mine][0]
            o = s['cells'][third]['owner']
            if o is None or s['seats'][o]['status'] != 'active':
                continue
            price = (145 * e.cell_value(third)) // 100
            if p['cash'] < price + 150:
                continue
            if self.do({'t': 'TRADE_OFFER', 'by': i, 'to': o, 'give': {'cash': price, 'cells': [], 'pass': 0},
                        'get': {'cash': 0, 'cells': [third], 'pass': 0}}):
                self.pending.append((s['tradeSeq'], o, s['trades'][str(s['tradeSeq'])]['version']))
            return

    def fuzz_action(self):
        s = self.e.s
        keep = []
        for oid, to, seen in self.pending:
            if str(oid) not in s['trades']:
                continue
            if self.rng.random() < 0.3:
                if self.rng.random() < 0.6:
                    # the bot answers with the version it saw; a stale one is rejected (OFFER_CHANGED), then retried
                    if not self.do({'t': 'TRADE_ACCEPT', 'by': to, 'offer': oid, 'expectedVersion': seen}):
                        o = s['trades'].get(str(oid))
                        if o is not None:
                            self.do({'t': 'TRADE_ACCEPT', 'by': to, 'offer': oid, 'expectedVersion': o['version']})
                else:
                    self.do({'t': 'TRADE_REJECT', 'by': to, 'offer': oid})
                continue
            keep.append((oid, to, seen))
        self.pending = keep
        t = s['turn']
        if t and s['seats'][t['seat']]['jail'] is not None and s['seats'][t['seat']]['cash'] < 40:
            self.do({'t': 'JAIL_PAY', 'by': t['seat']})   # S10, D238: rejected INSUFFICIENT_CASH
        return super().fuzz_action()

    def auction_step(self, au):
        """Fuzz modes: a bidder who can afford it sometimes jumps straight to the cap of a cardTrade auction (S3, D235)."""
        if self.fuzz and au['maxBid'] is not None and self.rng.random() < 0.5:
            s = self.e.s
            hs = au['high']['seat'] if au['high'] else None
            todo = [j for j in au['eligible'] if j not in au['passed'] and j != hs and s['seats'][j]['cash'] >= au['maxBid']]
            if todo:
                j = self.rng.choice(todo)
                if self.do({'t': 'BID', 'by': j, 'amount': au['maxBid']}):
                    self.aucost += 2
                    return
        return super().auction_step(au)
