"""Golden corpus definition: which matches exist, and which of them are committed under golden/.

A match id fully determines the match: mode, tempo, players, limit, bot decision time and seed.
"""
import itertools
import zlib

MODES = {
    # name: Room kwargs (reference room fuzz knobs)
    'base': {},
    'fuzz': {'fuzz': 0.10, 'forfeit': 0.002},                 # random (often invalid) actions + surrenders
    'forfeit': {'fuzz': 0.05, 'forfeit': 0.001, 'ff_int': 0.20},   # surrenders during interrupts (D225)
}
TEMPOS = ('normal', 'calm', 'noTimers', 'training', 'firstGame')
LIMITS = (15, 20, 25, 40, 60, 90)
PLAYERS = (2, 3, 4, 5)
TDECS = (8, 20, 30, 45)   # bot decision time, s: 30/45 exhaust "Zapas" and produce SYS_TIMEOUT defaults (D219, D249)


def match_id(mode, tempo, n, limit, tdec, k):
    return '%s-%s-n%d-l%d-t%d-k%d' % (mode, tempo, n, limit, tdec, k)


def parse(mid):
    mode, tempo, n, limit, tdec, k = mid.split('-')
    return {'mode': mode, 'tempo': tempo, 'n': int(n[1:]), 'limit': int(limit[1:]), 'tdec': int(tdec[1:]), 'k': int(k[1:])}


def seed(mid):
    return zlib.crc32(mid.encode())


def full():
    """Every match of the full corpus (>= 1000), in a fixed order."""
    out = []
    for mode, tempo, n, limit in itertools.product(MODES, ('normal', 'calm', 'noTimers'), PLAYERS, LIMITS):
        for k in range(5):
            out.append(match_id(mode, tempo, n, limit, TDECS[(k + n) % len(TDECS)], k))
    for mode, n in itertools.product(MODES, PLAYERS):   # "Navchalnyi temp": 20 min on 2-4 players, 25 on 5 (D143)
        for k in range(5):
            out.append(match_id(mode, 'training', n, 25 if n == 5 else 20, TDECS[k % len(TDECS)], k))
    for mode in MODES:   # "Persha hra": solo with 3 bots, 20 min, bots 2 s per action (D133)
        for k in range(10):
            out.append(match_id(mode, 'firstGame', 4, 20, 8, k))
    return out


# Committed subset (golden/). Chosen with `export.py select` from the full corpus: a base grid over players,
# limits and tempos, then greedy additions until every scenario key in COVERAGE is hit, plus one full-length
# 40-minute base match per player count and base training / firstGame matches. Size budget: tools/README.md.
COMMITTED = [
    'base-calm-n5-l15-t45-k2',
    'base-calm-n5-l20-t30-k1',
    'base-firstGame-n4-l20-t8-k0',
    'base-normal-n2-l15-t30-k0',
    'base-normal-n2-l40-t30-k0',
    'base-normal-n3-l15-t20-k2',
    'base-normal-n3-l40-t45-k0',
    'base-normal-n4-l15-t45-k3',
    'base-normal-n4-l40-t8-k0',
    'base-normal-n5-l25-t8-k3',
    'base-normal-n5-l40-t20-k0',
    'base-training-n4-l20-t8-k0',
    'forfeit-calm-n2-l90-t45-k1',
    'forfeit-calm-n3-l15-t8-k1',
    'forfeit-calm-n3-l20-t30-k3',
    'forfeit-calm-n5-l60-t20-k0',
    'forfeit-calm-n5-l90-t20-k0',
    'forfeit-firstGame-n4-l20-t8-k5',
    'forfeit-noTimers-n2-l25-t45-k1',
    'forfeit-noTimers-n2-l60-t30-k4',
    'forfeit-noTimers-n3-l20-t8-k1',
    'forfeit-noTimers-n3-l60-t8-k1',
    'forfeit-noTimers-n3-l90-t20-k2',
    'forfeit-noTimers-n4-l40-t20-k1',
    'forfeit-noTimers-n5-l40-t8-k3',
    'forfeit-normal-n3-l25-t45-k0',
    'forfeit-normal-n3-l40-t45-k4',
    'forfeit-normal-n4-l15-t8-k0',
    'forfeit-normal-n4-l25-t8-k0',
    'forfeit-normal-n4-l60-t45-k3',
    'forfeit-normal-n4-l90-t8-k4',
    'forfeit-normal-n5-l15-t45-k2',
    'forfeit-normal-n5-l20-t20-k0',
    'forfeit-normal-n5-l25-t20-k4',
    # D269 (spec §25 З8): two-way cash offers are refused, so the journals that bumped an offer version (S15) changed;
    # this one keeps S15 in the committed subset.
    'forfeit-normal-n5-l25-t8-k3',
    'forfeit-training-n2-l20-t20-k1',
    'forfeit-training-n3-l20-t8-k0',
    'fuzz-calm-n3-l25-t45-k4',
    'fuzz-calm-n4-l15-t8-k0',
    'fuzz-calm-n4-l60-t8-k0',
    'fuzz-noTimers-n4-l25-t8-k4',
    'fuzz-noTimers-n5-l90-t20-k0',
    'fuzz-normal-n2-l15-t20-k3',
    'fuzz-normal-n2-l40-t30-k0',
    'fuzz-normal-n2-l60-t30-k4',
    'fuzz-training-n3-l20-t30-k2',
]

# Scenario coverage: reference scenarios.py S-ids -> engine branch counters or room reject keys that prove the
# situation occurs in at least one committed journal. S1 is an arithmetic proof (dead branches, D234) with no
# match to replay. scenarios.py contains S1-S16; its README mentions S17-S18, which do not exist.
COVERAGE = {
    'S2 D226/D256 fair + token on one build': ['build_fair_first_token_kept'],
    'S3 D235 cardTrade auction at the cap': ['torgy_closed_at_cap'],
    'S4 D227 creditor wins a liquidation lot': ['liq_creditor_won_lot'],
    'S5 D228 limit in the last seat that plays': ['limit_extra_round'],
    'S6 D230 deck reshuffle from spare.deckOrder': ['deck_reshuffle'],
    'S7 D229 offer opened before the limit accepted': ['trade_accepted_in_last_round_D229'],
    'S8 D238/D258 single-option card applies itself': ['card_single_option_auto_7'],
    'S8 D238 #12 without effect in the last round': ['card_12_no_effect_last_round'],
    'S9 D232 mortgaged property changes owner': ['trade_mortgaged_transfer_D232'],
    'S10 D238 JAIL_PAY without 40 cash rejected': ['rej:JAIL_PAY:INSUFFICIENT_CASH'],
    'S11 D237 last bankruptcy ends without lot auctions': ['finish_lastStanding'],
    'S12 D225 surrender during another interrupt': ['forfeit_deferred_during_interrupt'],
    'S12 D225 auction leader surrenders': ['forfeit_by_auction_leader'],
    'S13 D233/D261 limit during roundStart deferred by the room': ['limit_during_roundStart_deferred'],
    'S14 D219/D249 timeout on a free property buys at nominal': ['timeout_awaitBuy_bought_D249'],
    'S14 D219 timeout on a step rolls': ['timeout_turnStep'],
    'S15 D43 offer version bumped by a change of its items': ['offer_version_bumped'],
    'S15 D43 accept with a stale version rejected': ['rej:TRADE_ACCEPT:OFFER_CHANGED'],
    'S16 D225/D56 pending surrender not active for the level cooldown': ['forfeit_deferred_during_interrupt'],
    'D220/D261 emergency time': ['emergency_time'],
    'D110 mini-deck global draw every 6 rounds': ['mini_reshuffle'],
    'D249 timeout on a free property without cash goes to auction': ['auction_timeout'],
    'D101 cardTrade auction': ['auction_cardTrade'],
}
