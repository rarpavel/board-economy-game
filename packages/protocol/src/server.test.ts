import { createRulesetConfig, MAX_SEATS, REJECT_CODES } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import {
  BOARD_SIZE,
  MAX_FRAME_BYTES,
  MAX_ID_LENGTH,
  MAX_INTERRUPTS,
  MAX_TRADE_CELLS_PER_SIDE,
  MAX_VISIBLE_TRADES,
  PROTOCOL_REJECT_CODES,
  PROTOCOL_VERSION,
  ProjectedState,
  ServerMessage,
  WireEvent,
} from './index.ts';

const BIG = Number.MAX_SAFE_INTEGER;
const seats = [0, 1, 2, 3, 4] as const;
const allCells = Array.from({ length: BOARD_SIZE }, (_, i) => i);
/** Frame size of an ASCII JSON message (all test payloads are ASCII, so chars = UTF-8 bytes). */
const bytes = (v: unknown): number => {
  const json = JSON.stringify(v);
  expect(json).toMatch(/^[\x20-\x7e]*$/);
  return json.length;
};
const id = '3b241101-e2bb-4255-8caf-4136c566a962';

const bigBundle = {
  cash: BIG,
  cells: allCells.slice(0, MAX_TRADE_CELLS_PER_SIDE),
  jailPass: 1 as const,
};
const auction = {
  kind: 'auction' as const,
  cell: 31,
  reason: 'liquidation' as const,
  seller: 4 as const,
  nominal: BIG,
  minBid: BIG,
  maxBid: BIG,
  high: { seat: 4 as const, bid: BIG },
  passed: [...seats],
  eligible: [...seats],
  mortgaged: true,
  proceedsTo: { kind: 'liquidation' as const, debtor: 4 as const },
};
const liquidation = {
  kind: 'liquidation' as const,
  debtor: 4 as const,
  creditor: { kind: 'player' as const, seat: 3 as const },
  owedRemaining: BIG,
  queue: allCells,
};
const heaviestInterrupt = bytes(auction) > bytes(liquidation) ? auction : liquidation;

/** Every array at its schema bound and every number at its widest: the upper bound of one `state` frame. */
function largestState(): unknown {
  return {
    seq: BIG,
    settings: {
      turnTimerSec: BIG,
      reserveSec: BIG,
      matchLimitMin: BIG,
      auctionSec: BIG,
      rolePickSec: BIG,
      tradeTtlSec: BIG,
      tradeCooldownSec: BIG,
      debtTimerSec: BIG,
      matchClockStepCapSec: BIG,
      firstAuctionSec: BIG,
    },
    status: 'rolePick',
    seats: seats.map((seat) => ({
      seat,
      playerRef: 'x'.repeat(MAX_ID_LENGTH),
      role: 'negotiator',
      cash: -BIG,
      position: 31,
      status: 'surrendered',
      jail: { turnsServed: 2 },
      jailPasses: 1,
      upgradeDiscountToken: 1,
      fairDiscountThisTurn: false,
      turnsTaken: BIG,
      skipTurns: BIG,
      doublesInTurn: 2,
      zapasLeftMs: BIG,
    })),
    cells: allCells.map((index) => ({
      index,
      owner: 4,
      level: 3,
      mortgage: { principal: BIG, feePaid: false },
      builtAtGlobalTurn: BIG,
    })),
    turn: {
      seat: 4,
      phase: 'postRoll',
      rollsThisTurn: BIG,
      lastRoll: [6, 6],
      pendingExtraRoll: false,
      turnId: BIG,
    },
    interrupts: Array.from({ length: MAX_INTERRUPTS }, () => heaviestInterrupt),
    trades: Object.fromEntries(
      Array.from({ length: MAX_VISIBLE_TRADES }, (_, i) => [
        BIG - i,
        {
          id: BIG - i,
          version: BIG,
          openedBeforeLimit: false,
          from: 4,
          to: 3,
          give: bigBundle,
          get: bigBundle,
          createdSeq: BIG,
          ttlMs: BIG,
          pausedWhileBlocked: false,
        },
      ]),
    ),
    globalEvent: {
      cardId: 'G5',
      mod: { kind: 'propertyRentMult', multBp: -BIG },
      drawnBy: 4,
      expiresAtEndOfRound: BIG,
    },
    round: BIG,
    lastRound: false,
    lastRoundEnds: BIG,
    roundStart: false,
    emergency: false,
    pendingSurrenders: [...seats],
    deck: { drawPile: 20, discard: 20 },
    globalMiniDeck: { drawPile: 20, discard: 20 },
    globalsThisRound: ['G1', 'G2', 'G3', 'G4', 'G5', 'G6'],
    cardChoice: { seat: 4, cardId: '14', disabled: [1, 1] },
    rolePick: {
      offers: Object.fromEntries(seats.map((s) => [s, ['negotiator', 'auctioneer']])),
      picks: Object.fromEntries(seats.map((s) => [s, 'negotiator'])),
    },
    result: { reason: 'lastStanding', ranking: [...seats] },
    globalTurn: BIG,
    pairTrades: Object.fromEntries(seats.flatMap((a) => seats.map((b) => [`${a}-${b}`, BIG]))),
    tradeMoves: Object.fromEntries(allCells.map((c) => [c, { from: 4, to: 3, round: BIG }])),
    eliminated: [...seats],
  };
}

describe('ProjectedState (engine-draft §7, D84)', () => {
  it('the largest possible state fits in one 16 KB frame (D83)', () => {
    const state = largestState();
    expect(ProjectedState.safeParse(state).error).toBeUndefined();
    const msg = { type: 'state', state };
    expect(ServerMessage.safeParse(msg).success).toBe(true);
    expect(bytes(msg)).toBeLessThanOrEqual(MAX_FRAME_BYTES);
  });

  it('schema bounds hold: one more trade, interrupt or seat is rejected', () => {
    const base = largestState() as Record<string, unknown>;
    const trades = base['trades'] as Record<string, unknown>;
    const extraTrade = { ...trades, '1': { ...(Object.values(trades)[0] as object), id: 1 } };
    expect(ProjectedState.safeParse({ ...base, trades: extraTrade }).success).toBe(false);
    const interrupts = base['interrupts'] as unknown[];
    expect(
      ProjectedState.safeParse({ ...base, interrupts: [...interrupts, liquidation] }).success,
    ).toBe(false);
    const seatList = base['seats'] as unknown[];
    expect(MAX_SEATS).toBe(5);
    expect(ProjectedState.safeParse({ ...base, seats: [...seatList, seatList[0]] }).success).toBe(
      false,
    );
  });

  it('ids are printable ASCII, so the frame bound holds in bytes', () => {
    const base = largestState() as Record<string, unknown>;
    const seatList = base['seats'] as Record<string, unknown>[];
    const wide = seatList.map((s) => ({ ...s, playerRef: '\u0001'.repeat(MAX_ID_LENGTH) }));
    expect(ProjectedState.safeParse({ ...base, seats: wide }).success).toBe(false);
    const emoji = seatList.map((s) => ({ ...s, playerRef: '\u{1d54f}'.repeat(10) }));
    expect(ProjectedState.safeParse({ ...base, seats: emoji }).success).toBe(false);
  });

  it('never carries hidden state: deck order or unknown keys are rejected', () => {
    const base = largestState() as Record<string, unknown>;
    expect(
      ProjectedState.safeParse({ ...base, deck: { drawPile: ['1', '2'], discard: [] } }).success,
    ).toBe(false);
    expect(
      ProjectedState.safeParse({ ...base, deck: { drawPile: 2, discard: 0, order: ['1'] } })
        .success,
    ).toBe(false);
    expect(ProjectedState.safeParse({ ...base, config: createRulesetConfig(40, 4) }).success).toBe(
      false,
    );
    expect(ProjectedState.safeParse({ ...base, rng: 1 }).success).toBe(false);
    expect(ProjectedState.safeParse({ ...base, lastOfferId: 3 }).success).toBe(false);
  });

  it('rejects floats anywhere in the state (AGENTS.md)', () => {
    const base = largestState() as Record<string, unknown>;
    expect(ProjectedState.safeParse({ ...base, seq: 1.5 }).success).toBe(false);
    const seatList = base['seats'] as Record<string, unknown>[];
    const floatCash = seatList.map((s, i) => (i === 0 ? { ...s, cash: 10.5 } : s));
    expect(ProjectedState.safeParse({ ...base, seats: floatCash }).success).toBe(false);
  });
});

describe('ServerMessage', () => {
  it('welcome with the core config fits in one frame', () => {
    for (const seatCount of [2, 5]) {
      const msg = {
        type: 'welcome',
        protocolVersion: PROTOCOL_VERSION,
        matchId: 'm'.repeat(MAX_ID_LENGTH),
        seat: null,
        config: createRulesetConfig(90, seatCount),
      };
      expect(ServerMessage.safeParse(msg).error).toBeUndefined();
      expect(bytes(msg)).toBeLessThanOrEqual(MAX_FRAME_BYTES);
    }
  });

  it('rejection carries the client action id and any engine or protocol code (D83)', () => {
    for (const code of [...REJECT_CODES, ...PROTOCOL_REJECT_CODES]) {
      expect(ServerMessage.safeParse({ type: 'rejected', clientActionId: id, code }).success).toBe(
        true,
      );
    }
    expect(
      ServerMessage.safeParse({ type: 'rejected', clientActionId: null, code: 'INVALID_MESSAGE' })
        .success,
    ).toBe(true);
    expect(
      ServerMessage.safeParse({ type: 'rejected', clientActionId: id, code: 'NOPE' }).success,
    ).toBe(false);
    expect(ServerMessage.safeParse({ type: 'accepted', clientActionId: id, seq: 12 }).success).toBe(
      true,
    );
  });

  it('events carry integer-only JSON payloads', () => {
    const ev = {
      type: 'RENT_PAID',
      payload: { from: 1, to: 2, amount: 120, tags: ['a', null, true], nested: { x: 1 } },
    };
    expect(ServerMessage.safeParse({ type: 'events', seq: 3, events: [ev] }).success).toBe(true);
    expect(WireEvent.safeParse({ type: 'X', payload: { amount: 1.5 } }).success).toBe(false);
    expect(WireEvent.safeParse({ type: 'X', payload: { nested: [{ a: 0.1 }] } }).success).toBe(
      false,
    );
  });
});
