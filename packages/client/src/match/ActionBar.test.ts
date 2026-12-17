import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { cellPrice, offerFor } from './ActionBar.tsx';
import { msRemaining, ringFraction } from './countdown.ts';
import { bpPercent, roleValues } from './roleText.ts';

const config = {
  board: [
    { kind: 'start' },
    { kind: 'property', group: 'A', indexInGroup: 0 },
    { kind: 'infra', infraIndex: 0 },
  ],
  groups: { A: { price: 60, baseRent: 2, levelPrice: 50 } },
  infra: { price: 200, rentByCount: [25, 50, 100, 200] },
  roles: {
    builder: { id: 'builder', upgradeDiscountBp: 1500 },
    negotiator: { id: 'negotiator', tradeCooldown: false, offerTtlSec: 60, maxTradesPerPair: 3 },
    auctioneer: { id: 'auctioneer', auctionPayDiscountBp: 1000, seesPassed: true },
    logist: { id: 'logist', infraRentBonusBp: 2500 },
    financier: { id: 'financier', mortgageBp: 6000, redeemFeeBp: 0 },
    traveler: { id: 'traveler', passStartExtra: 30 },
  },
} as unknown as Config;

function state(over: Record<string, unknown>): State {
  return {
    status: 'playing',
    seats: [
      { seat: 0, cash: 100, position: 1, status: 'active' },
      { seat: 1, cash: 100, position: 2, status: 'active' },
    ],
    turn: { seat: 0, phase: 'preRoll', rollsThisTurn: 0, pendingExtraRoll: false },
    interrupts: [],
    cardChoice: null,
    rolePick: null,
    ...over,
  } as unknown as State;
}

const turn = (phase: string, extra: Record<string, unknown> = {}) => ({
  turn: { seat: 0, phase, rollsThisTurn: 1, pendingExtraRoll: false, ...extra },
});

describe('context button (ux-spec-v2 §6.3–6.4)', () => {
  it('role pick: the two offered roles until picked, then waiting', () => {
    const pick = state({
      status: 'rolePick',
      turn: null,
      rolePick: { offers: { 0: ['builder', 'logist'] }, picks: {} },
    });
    expect(offerFor(pick, config, 0)).toEqual({ kind: 'pickRole', roles: ['builder', 'logist'] });
    const done = state({
      status: 'rolePick',
      turn: null,
      rolePick: { offers: { 0: ['builder', 'logist'] }, picks: { 0: 'logist' } },
    });
    expect(offerFor(done, config, 0)).toEqual({ kind: 'waitRoles' });
    expect(offerFor(pick, config, null)).toEqual({ kind: 'waitRoles' });
  });

  it('roll, roll again, buy with price and shortfall, end turn', () => {
    expect(offerFor(state({}), config, 0)).toEqual({ kind: 'roll', again: false });
    expect(offerFor(state(turn('preRoll')), config, 0)).toEqual({ kind: 'roll', again: true });
    expect(offerFor(state(turn('postRoll', { pendingExtraRoll: true })), config, 0)).toEqual({
      kind: 'roll',
      again: true,
    });
    expect(offerFor(state(turn('awaitBuy')), config, 0)).toEqual({
      kind: 'buy',
      cell: 1,
      price: 60,
      short: 0,
    });
    const poor = state({
      ...turn('awaitBuy'),
      seats: [{ seat: 0, cash: 50, position: 2, status: 'active' }],
    });
    expect(offerFor(poor, config, 0)).toMatchObject({ price: 200, short: 150 });
    expect(offerFor(state(turn('postRoll')), config, 0)).toEqual({ kind: 'end' });
  });

  it("someone else's turn, interrupts and spectators", () => {
    expect(offerFor(state({}), config, 1)).toEqual({ kind: 'otherTurn', seat: 0 });
    expect(offerFor(state({ interrupts: [{ kind: 'auction' }] }), config, 0)).toEqual({
      kind: 'none',
    });
    expect(offerFor(state({ status: 'finished' }), config, 0)).toEqual({ kind: 'none' });
    expect(cellPrice(config, 0)).toBeNull();
  });
});

describe('role text numbers come from the config (texts-v1 §6.1)', () => {
  it('fills every role description', () => {
    const t = createTranslator('uk');
    expect(t('role.builder.desc', roleValues(config, 'builder', 'uk', t))).toBe(
      'Рівні тобі дешевші на 15%.',
    );
    expect(t('role.traveler.desc', roleValues(config, 'traveler', 'uk', t))).toBe(
      'Кожен прохід чи зупинка на Роздоріжжя дає ще +30.',
    );
    expect(t('role.negotiator.desc', roleValues(config, 'negotiator', 'uk', t))).toContain('До 3');
    expect(bpPercent('en', 2500)).toBe('25%');
  });
});

describe('deadline countdown (D85)', () => {
  it('ends 300 ms early and never goes below zero', () => {
    expect(msRemaining(10_000, 1000, 1000)).toBe(9700);
    expect(msRemaining(10_000, 1000, 6000)).toBe(4700);
    expect(msRemaining(1000, 0, 5000)).toBe(0);
    expect(ringFraction(5000, 10_000)).toBe(0.5);
    expect(ringFraction(1, 0)).toBe(0);
  });
});
