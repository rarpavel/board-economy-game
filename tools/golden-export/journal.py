"""Canonical journal format (engine-draft v9 §3) <-> reference engine actions, and golden state cleanup.

The journal stores actions in the shape the TS engine consumes (`type`, `by`, field names of §3).
`to_ref` turns a canonical action back into the reference shape; `verify` in export.py replays every
journal through `to_ref` to prove the journal alone reproduces the match (no seed needed).
"""
import copy

FORMAT = 'rollisle-golden/1'
CONFIG_VERSION = 'core-v9'
SYSTEM = 'system'

# Player actions whose only payload is `by`.
BARE = {'JAIL_PAY', 'JAIL_USE_PASS', 'BUY', 'DECLINE_BUY', 'AUCTION_PASS', 'END_TURN', 'DEBT_PAY',
        'DECLARE_BANKRUPTCY', 'FORFEIT'}
CELL = {'BUILD', 'SELL_UPGRADE', 'MORTGAGE', 'REDEEM'}
BARE_SYS = {'SYS_AUCTION_CLOSE', 'SYS_TIME_LIMIT_REACHED', 'SYS_NO_HUMANS', 'SYS_EMERGENCY_TIME'}
ROLL_SCOPES = ('turnStep', 'jailDecision')   # D259: SYS_TIMEOUT carries dice and spare for these scopes


def _bundle(b):
    return {'cash': b['cash'], 'cells': list(b['cells']), 'jailPass': b['pass']}


def _ref_bundle(b):
    return {'cash': b['cash'], 'cells': list(b['cells']), 'pass': b['jailPass']}


def _spare(sp):
    return {'dice': list(sp['dice']), 'deckOrder': list(sp['deck'])}


def _ref_spare(sp):
    return {'dice': list(sp['dice']), 'deck': list(sp['deckOrder'])}


def canonical(a, state, seq):
    """Reference action + state before it -> canonical action (engine-draft v9 §3)."""
    t = a['t']
    if t.startswith('SYS_'):
        out = {'seq': seq, 'by': SYSTEM, 'type': t}
    else:
        out = {'seq': seq, 'by': a['by'], 'type': t}
    if t == 'SYS_START':
        out.update(configVersion=CONFIG_VERSION, settings={'matchLimitMin': a['limit']},
                   seatOrder=['seat%d' % i for i in range(a['n'])], deckOrder=list(a['deck']),
                   globalMiniOrder=list(a['mini']))
        if a.get('startObjects'):
            out['startObjects'] = {k: v for k, v in sorted(a['startObjects'].items())}
    elif t == 'SYS_ROLE_OFFERS':
        out['offers'] = {k: list(v) for k, v in sorted(a['offers'].items())}
    elif t == 'SYS_ROLE_RESOLVE':
        offers, picks = state['offers'], state['picks']
        out['randomPicks'] = {k: offers[k][a['timeoutPick'][k]] for k in sorted(offers) if k not in picks}
        out['freeOrder'] = list(a['rand'])
    elif t == 'SYS_GLOBAL_DRAW':
        if not state['mini']['draw']:
            out['order'] = list(a['order'])
    elif t == 'SYS_TIMEOUT':
        out.update(scope=a['scope'], turnId=a['turnId'])
        if a['scope'] in ROLL_SCOPES:
            out.update(dice=list(a['d']), spare=_spare(a['spare']))
    elif t == 'SYS_TRADE_EXPIRE':
        out['offerId'] = a['offer']
    elif t in BARE_SYS or t in BARE:
        pass
    elif t == 'PICK_ROLE':
        out['role'] = a['role']
    elif t == 'ROLL':
        out.update(dice=list(a['d']), spare=_spare(a['spare']))
    elif t == 'BID':
        out.update(amount=a['amount'], expectedHigh=a['expectedHigh'])
    elif t in CELL:
        out['cell'] = a['cell']
    elif t == 'BUILD_BASKET':
        out.update(cells=list(a['cells']), clientActionId='basket-%d' % seq)
    elif t == 'TRADE_OFFER':
        out.update(to=a['to'], give=_bundle(a['give']), get=_bundle(a['get']))
    elif t == 'TRADE_COUNTER':
        out.update(offerId=a['offer'], expectedVersion=a['expectedVersion'], give=_bundle(a['give']),
                   get=_bundle(a['get']))
    elif t == 'TRADE_ACCEPT':
        out.update(offerId=a['offer'], expectedVersion=a['expectedVersion'])
    elif t in ('TRADE_REJECT', 'TRADE_CANCEL'):
        out['offerId'] = a['offer']
    elif t == 'CARD_CHOOSE':
        out['option'] = a['option']
        if a.get('cell') is not None:
            out['cell'] = a['cell']
        out['spare'] = _spare(a['spare'])
    else:
        raise ValueError('no canonical form for %s' % t)
    return out


def to_ref(c, state):
    """Canonical action + state before it -> reference action."""
    t = c['type']
    a = {'t': t}
    if c['by'] != SYSTEM:
        a['by'] = c['by']
    if t == 'SYS_START':
        a.update(n=len(c['seatOrder']), limit=c['settings']['matchLimitMin'], deck=list(c['deckOrder']),
                 mini=list(c['globalMiniOrder']), startObjects=c.get('startObjects'))
    elif t == 'SYS_ROLE_OFFERS':
        a['offers'] = copy.deepcopy(c['offers'])
    elif t == 'SYS_ROLE_RESOLVE':
        offers = state['offers']
        a['rand'] = list(c['freeOrder'])
        a['timeoutPick'] = {k: (offers[k].index(c['randomPicks'][k]) if k in c['randomPicks'] else 0) for k in offers}
    elif t == 'SYS_GLOBAL_DRAW':
        a['order'] = list(c.get('order', []))
    elif t == 'SYS_TIMEOUT':
        a.update(scope=c['scope'], turnId=c['turnId'], d=c.get('dice'))
        if 'spare' in c:
            a['spare'] = _ref_spare(c['spare'])
    elif t == 'SYS_TRADE_EXPIRE':
        a['offer'] = c['offerId']
    elif t in BARE_SYS or t in BARE:
        pass
    elif t == 'PICK_ROLE':
        a['role'] = c['role']
    elif t == 'ROLL':
        a.update(d=list(c['dice']), spare=_ref_spare(c['spare']))
    elif t == 'BID':
        a.update(amount=c['amount'], expectedHigh=c['expectedHigh'])
    elif t in CELL:
        a['cell'] = c['cell']
    elif t == 'BUILD_BASKET':
        a['cells'] = list(c['cells'])
    elif t == 'TRADE_OFFER':
        a.update(to=c['to'], give=_ref_bundle(c['give']), get=_ref_bundle(c['get']))
    elif t == 'TRADE_COUNTER':
        a.update(offer=c['offerId'], expectedVersion=c['expectedVersion'], give=_ref_bundle(c['give']),
                 get=_ref_bundle(c['get']))
    elif t == 'TRADE_ACCEPT':
        a.update(offer=c['offerId'], expectedVersion=c['expectedVersion'])
    elif t in ('TRADE_REJECT', 'TRADE_CANCEL'):
        a['offer'] = c['offerId']
    elif t == 'CARD_CHOOSE':
        a['option'] = c['option']
        if 'cell' in c:
            a['cell'] = c['cell']
        a['spare'] = _ref_spare(c['spare'])
    else:
        raise ValueError('unknown action type %s' % t)
    return a


def golden_state(s, seq):
    """Reference state -> golden state: reference JSON shape plus `seq`, minus engine-internal fields.

    D255: seats listed in the overlay's `surrendered` get status 'surrendered' (the list itself is dropped).
    Removed: trades.*.fp (internal fingerprint for D43 versioning), limitPending (always false in v9, the room
    defers the limit). auction.liq (a reference to the liquidation below it on the stack) -> its debtor seat.
    """
    g = copy.deepcopy(s)
    g.pop('limitPending', None)
    # D255: a seat that surrendered has status 'surrendered' from the moment of FORFEIT. The overlay tracks it in a
    # list so the reference logic (which branches on 'active' / 'bankrupt') stays untouched.
    for i in g.pop('surrendered', []):
        g['seats'][i]['status'] = 'surrendered'
    g['seq'] = seq
    for o in g['trades'].values():
        o.pop('fp', None)
    for x in g['stack']:
        if x['kind'] == 'auction':
            x['liq'] = x['liq']['debtor'] if x['liq'] else None
    return g
