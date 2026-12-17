/**
 * Hand-written rule tests for paths the golden journals do not reach (tools/README.md "not covered"): role
 * resolution conflicts and the solo start without offers, FORFEIT during role pick, SYS_TRADE_EXPIRE,
 * SYS_NO_HUMANS, plus reducer contracts (a rejection never touches the input, MATCH_FINISHED).
 */
import { describe, expect, it } from 'vitest';
import { createRulesetConfig } from './config.ts';
import { reduce } from './reduce.ts';
import type { Action, Spare } from './types/actions.ts';
import type { RoleId, SeatId } from './types/config.ts';
import type { Result } from './types/result.ts';
import type { MatchState, RoomSettings } from './types/state.ts';

const SETTINGS: RoomSettings = {
  turnTimerSec: 30,
  reserveSec: 60,
  matchLimitMin: 40,
  auctionSec: 10,
  rolePickSec: 10,
  tradeTtlSec: 30,
  tradeCooldownSec: 20,
  debtTimerSec: 45,
  matchClockStepCapSec: 12,
  firstAuctionSec: 10,
};
const DECK = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11', '12', '13', '14'];
const ALL = [...DECK, 'G1', 'G2', 'G3', 'G4', 'G5', 'G6'];
const SPARE: Spare = { dice: [1, 2, 3], deckOrder: ALL };

type Payload = Action extends infer A ? (A extends Action ? Omit<A, 'seq' | 'by'> : never) : never;

let seq = 0;
function sys(p: Payload & { type: `SYS_${string}` }): Action {
  return { seq: ++seq, by: 'system', ...p } as Action;
}
function act(by: SeatId, p: Payload): Action {
  return { seq: ++seq, by, ...p } as Action;
}

function ok(r: Result): MatchState {
  if (!r.ok) throw new Error(`rejected ${r.error}`);
  return r.state;
}

function start(n: number, startObjects?: Partial<Record<SeatId, number>>): MatchState {
  seq = 0;
  return ok(
    reduce(
      null as unknown as MatchState,
      sys({
        type: 'SYS_START',
        config: createRulesetConfig(40, n),
        settings: SETTINGS,
        seatOrder: Array.from({ length: n }, (_, i) => `p${i}`),
        deckOrder: ALL,
        globalMiniOrder: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'],
        ...(startObjects ? { startObjects } : {}),
      }),
    ),
  );
}

function deepFreeze<T>(x: T): T {
  if (typeof x === 'object' && x !== null && !Object.isFrozen(x)) {
    Object.freeze(x);
    for (const v of Object.values(x)) deepFreeze(v);
  }
  return x;
}

function playing(n: number): MatchState {
  const offers: Partial<Record<SeatId, [RoleId, RoleId]>> = {
    0: ['builder', 'logist'],
    1: ['negotiator', 'auctioneer'],
    2: ['financier', 'traveler'],
  };
  let s = ok(reduce(start(n), sys({ type: 'SYS_ROLE_OFFERS', offers })));
  s = ok(reduce(s, sys({ type: 'SYS_ROLE_RESOLVE', randomPicks: {}, freeOrder: [] })));
  return s;
}

describe('match start (#17)', () => {
  it('gives start cash with the per-seat step and pays start objects from it (К4, D192)', () => {
    const s = start(5, { 0: 1, 1: 9, 2: 13, 3: 17, 4: 25 });
    expect(s.status).toBe('rolePick');
    expect(s.seats.map((p) => p.cash)).toEqual([
      1800 - 70,
      1940 - 110,
      2080 - 150,
      2220 - 190,
      2360 - 240,
    ]);
    expect(s.cells[9]?.owner).toBe(1);
    expect(s.rolePick).toEqual({ offers: {}, picks: {} });
  });

  it('rejects a second SYS_START', () => {
    expect(reduce(start(2), sys({ type: 'SYS_START' } as never))).toEqual({
      ok: false,
      error: 'WRONG_PHASE',
    });
  });
});

describe('role pick (#17, D44, D104, D259)', () => {
  const offers: Partial<Record<SeatId, [RoleId, RoleId]>> = {
    0: ['builder', 'logist'],
    1: ['builder', 'traveler'],
    2: ['builder', 'logist'],
  };

  it('PICK_ROLE needs offers, an offered role and only one pick', () => {
    const s0 = start(3);
    expect(reduce(s0, act(0, { type: 'PICK_ROLE', role: 'builder' }))).toMatchObject({
      error: 'WRONG_PHASE',
    });
    const s1 = ok(reduce(s0, sys({ type: 'SYS_ROLE_OFFERS', offers })));
    expect(reduce(s1, act(0, { type: 'PICK_ROLE', role: 'financier' }))).toMatchObject({
      error: 'ROLE_NOT_OFFERED',
    });
    const s2 = ok(reduce(s1, act(0, { type: 'PICK_ROLE', role: 'logist' })));
    expect(reduce(s2, act(0, { type: 'PICK_ROLE', role: 'builder' }))).toMatchObject({
      error: 'WRONG_PHASE',
    });
  });

  it('resolves from the last seat: own pick, else the other offer, else the first free role', () => {
    let s = ok(reduce(start(3), sys({ type: 'SYS_ROLE_OFFERS', offers })));
    s = ok(reduce(s, act(0, { type: 'PICK_ROLE', role: 'builder' })));
    s = ok(reduce(s, act(2, { type: 'PICK_ROLE', role: 'builder' })));
    // Seat 1 did not pick: the room's random pick is builder.
    s = ok(
      reduce(
        s,
        sys({
          type: 'SYS_ROLE_RESOLVE',
          randomPicks: { 1: 'builder' },
          freeOrder: ['logist', 'financier', 'negotiator'],
        }),
      ),
    );
    // seat 2 builder; seat 1 builder taken -> traveler; seat 0 builder taken -> logist.
    expect(s.seats.map((p) => p.role)).toEqual(['logist', 'traveler', 'builder']);
    expect(s.status).toBe('playing');
    expect(s.rolePick).toBeNull();
    expect(s.turn).toMatchObject({ seat: 0, phase: 'preRoll', turnId: 1 });
  });

  it('falls back to the first free role of freeOrder when both offers are taken', () => {
    const o: Partial<Record<SeatId, [RoleId, RoleId]>> = {
      0: ['builder', 'logist'],
      1: ['builder', 'logist'],
      2: ['logist', 'builder'],
    };
    let s = ok(reduce(start(3), sys({ type: 'SYS_ROLE_OFFERS', offers: o })));
    s = ok(
      reduce(
        s,
        sys({
          type: 'SYS_ROLE_RESOLVE',
          randomPicks: { 0: 'builder', 1: 'builder', 2: 'logist' },
          freeOrder: ['logist', 'financier', 'traveler'],
        }),
      ),
    );
    expect(s.seats.map((p) => p.role)).toEqual(['financier', 'builder', 'logist']);
  });

  it('solo "First game" without offers takes the room picks (Р5-К4)', () => {
    const s = ok(
      reduce(
        start(2),
        sys({
          type: 'SYS_ROLE_RESOLVE',
          randomPicks: { 0: 'builder', 1: 'builder' },
          freeOrder: ['traveler', 'logist'],
        }),
      ),
    );
    expect(s.seats.map((p) => p.role)).toEqual(['traveler', 'builder']);
  });

  it('FORFEIT during role pick is rejected and changes nothing', () => {
    const s = deepFreeze(ok(reduce(start(3), sys({ type: 'SYS_ROLE_OFFERS', offers }))));
    expect(reduce(s, act(1, { type: 'FORFEIT' }))).toEqual({ ok: false, error: 'WRONG_PHASE' });
  });
});

describe('reducer contracts', () => {
  it('a rejection never touches the (frozen) input state', () => {
    const s = deepFreeze(playing(3));
    expect(reduce(s, act(1, { type: 'ROLL', dice: [1, 2], spare: SPARE }))).toEqual({
      ok: false,
      error: 'NOT_YOUR_TURN',
    });
    expect(reduce(s, act(0, { type: 'END_TURN' }))).toEqual({ ok: false, error: 'WRONG_PHASE' });
  });

  it('an accepted action returns a new state and keeps the old one', () => {
    const s = deepFreeze(playing(3));
    const next = ok(reduce(s, act(0, { type: 'ROLL', dice: [1, 2], spare: SPARE })));
    expect(next).not.toBe(s);
    expect(s.seats[0]?.position).toBe(0);
    expect(next.seats[0]?.position).toBe(3);
    expect(next.seq).toBe(seq);
  });

  it('SYS_SHUFFLE and SYS_DICE are glued into other actions and not accepted', () => {
    const s = playing(2);
    expect(reduce(s, sys({ type: 'SYS_DICE', d1: 1, d2: 2 }))).toMatchObject({ ok: false });
    expect(reduce(s, sys({ type: 'SYS_SHUFFLE', pile: 'deck', order: ALL }))).toMatchObject({
      ok: false,
    });
  });
});

describe('trades: expiry (#26)', () => {
  it('SYS_TRADE_EXPIRE closes an open offer; an unknown offer is TRADE_STALE', () => {
    let s = playing(2);
    s = ok(reduce(s, act(0, { type: 'ROLL', dice: [1, 2], spare: SPARE })));
    s = ok(reduce(s, act(0, { type: 'BUY' })));
    s = ok(
      reduce(
        s,
        act(1, {
          type: 'TRADE_OFFER',
          to: 0,
          give: { cash: 100, cells: [], jailPass: 0 },
          get: { cash: 0, cells: [3], jailPass: 0 },
        }),
      ),
    );
    expect(Object.keys(s.trades)).toEqual(['1']);
    expect(reduce(s, sys({ type: 'SYS_TRADE_EXPIRE', offerId: 9 }))).toEqual({
      ok: false,
      error: 'TRADE_STALE',
    });
    s = ok(reduce(s, sys({ type: 'SYS_TRADE_EXPIRE', offerId: 1 })));
    expect(s.trades).toEqual({});
  });
});

describe('end of the match (#29)', () => {
  it('SYS_NO_HUMANS finishes with a ranking by capital, then MATCH_FINISHED', () => {
    let s = playing(3);
    s = ok(reduce(s, sys({ type: 'SYS_NO_HUMANS' })));
    expect(s.status).toBe('finished');
    // Nothing bought yet: capital = cash, which grows with the seat (start step).
    expect(s.result).toEqual({ reason: 'noHumans', ranking: [2, 1, 0] });
    expect(s.turn).toBeNull();
    expect(reduce(s, act(0, { type: 'END_TURN' }))).toEqual({
      ok: false,
      error: 'MATCH_FINISHED',
    });
  });
});

describe('spare randomness (D230)', () => {
  it('an empty draw pile refills from the discard in spare.deckOrder', () => {
    // Land on the event cell 2 with an empty draw pile: ROLL carries spare, so the deck refills from it.
    let s = playing(2);
    const empty: MatchState = { ...s, deck: { drawPile: [], discard: ['1', '3'] } };
    const r = ok(
      reduce(
        empty,
        act(0, {
          type: 'ROLL',
          dice: [1, 1],
          spare: { ...SPARE, deckOrder: ['3', '1', ...ALL.filter((c) => c !== '1' && c !== '3')] },
        }),
      ),
    );
    expect(r.deck).toEqual({ drawPile: ['1'], discard: ['3'] });
    s = r;
    expect(s.seats[0]?.cash).toBe(1800 + 80);
  });
});

function edit(
  s: MatchState,
  f: (d: { -readonly [K in keyof MatchState]: unknown } & MatchState) => void,
): MatchState {
  const { config, ...rest } = s;
  const d = { ...(JSON.parse(JSON.stringify(rest)) as Omit<MatchState, 'config'>), config };
  f(d as never);
  return d;
}

describe('robustness', () => {
  it('rejects an unknown action type instead of throwing', () => {
    const r = reduce(playing(2), { seq: 99, by: 'system', type: 'SYS_NOPE' } as unknown as Action);
    expect(r).toEqual({ ok: false, error: 'WRONG_PHASE' });
  });

  it('rejects a start object that is not a free property', () => {
    seq = 0;
    const r = reduce(
      null as unknown as MatchState,
      sys({
        type: 'SYS_START',
        config: createRulesetConfig(40, 5),
        settings: SETTINGS,
        seatOrder: ['a', 'b', 'c', 'd', 'e'],
        deckOrder: ALL,
        globalMiniOrder: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'],
        startObjects: { 0: 2 },
      }),
    );
    expect(r).toEqual({ ok: false, error: 'NOT_OWNER' });
  });
});

describe('debt that resumes a move (spec §6, D230)', () => {
  // Third failed roll in «Затримка» with cash below the fine: DEBT(jailFine, resume move). The move lands on the
  // event cell 18 with an empty draw pile, so paying needs the room's spare deck order.
  function jailedDebt(): MatchState {
    const s = edit(playing(2), (d) => {
      const p = d.seats[0] as { position: number; jail: unknown; cash: number };
      p.position = 8;
      p.jail = { turnsServed: 2 };
      p.cash = 10;
      (d as { deck: unknown }).deck = { drawPile: [], discard: ALL };
    });
    const r = ok(reduce(s, act(0, { type: 'ROLL', dice: [4, 6], spare: SPARE })));
    expect(r.interrupts).toEqual([
      {
        kind: 'debt',
        debtor: 0,
        creditor: { kind: 'bank' },
        amount: 40,
        cause: 'jailFine',
        resume: { kind: 'move', steps: 10 },
      },
    ]);
    return edit(r, (d) => {
      (d.seats[0] as { cash: number }).cash = 500;
    });
  }

  it('DEBT_PAY with spare pays, moves and draws from the refilled deck', () => {
    const order = ['1', ...ALL.filter((c) => c !== '1')];
    const r = ok(
      reduce(jailedDebt(), act(0, { type: 'DEBT_PAY', spare: { ...SPARE, deckOrder: order } })),
    );
    expect(r.interrupts).toEqual([]);
    expect(r.seats[0]?.position).toBe(18);
    // 500 − 40 fine + 100 (card #1, R = 1).
    expect(r.seats[0]?.cash).toBe(560);
  });

  it('DEBT_PAY without spare cannot reshuffle and is rejected without change', () => {
    expect(reduce(jailedDebt(), act(0, { type: 'DEBT_PAY' }))).toEqual({
      ok: false,
      error: 'WRONG_PHASE',
    });
  });

  it('the debt timeout takes spare the same way', () => {
    const s = jailedDebt();
    const order = ['3', ...ALL.filter((c) => c !== '3')];
    const r = ok(
      reduce(
        s,
        sys({
          type: 'SYS_TIMEOUT',
          scope: 'debt',
          turnId: s.turn?.turnId ?? 0,
          spare: { ...SPARE, deckOrder: order },
        }),
      ),
    );
    expect(r.seats[0]?.cash).toBe(500 - 40 + 80);
  });
});

describe('card #13 «Попутка» (D141, D230)', () => {
  it('moves by the next spare die', () => {
    const s = edit(playing(2), (d) => {
      (d as { deck: unknown }).deck = {
        drawPile: ['13', ...ALL.filter((c) => c !== '13')],
        discard: [],
      };
    });
    // 0 -> event cell 2, card #13, spare die 4 -> cell 6 (tax).
    const r = ok(
      reduce(s, act(0, { type: 'ROLL', dice: [1, 1], spare: { dice: [4, 5, 6], deckOrder: ALL } })),
    );
    expect(r.seats[0]?.position).toBe(6);
    expect(r.seats[0]?.cash).toBe(1800 - 100);
  });
});
