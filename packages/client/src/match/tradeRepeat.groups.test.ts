import { createRulesetConfig } from '@rollisle/engine';
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { EMPTY_BUNDLE, type Draft } from './trade.ts';
import { isRepeat, noteClosed, settleClosed } from './tradeRepeat.ts';

// Spec §25 З360 (D620, D25 ✎), as the room's trade gate: how many cells of the asked cell's group each side holds is
// part of the items. Group B = 9, 10, 11; seat 0 asks seat 1 for 11 at 160.
const config = createRulesetConfig(40, 3) as unknown as Config;
type Cell = State['cells'][number];

const offer = {
  id: 7,
  version: 0,
  openedBeforeLimit: false,
  from: 0,
  to: 1,
  give: { cash: 160, cells: [], jailPass: 0 },
  get: { cash: 0, cells: [11], jailPass: 0 },
  createdSeq: 3,
  ttlMs: 30000,
  pausedWhileBlocked: false,
};

function state(owners: Record<number, number>): State {
  return {
    status: 'playing',
    seats: [
      { seat: 0, cash: 500, status: 'active', jailPasses: 0 },
      { seat: 1, cash: 300, status: 'active', jailPasses: 0 },
    ],
    cells: Array.from(
      { length: 32 },
      (_, index) =>
        ({
          index,
          owner: owners[index] ?? null,
          level: 0,
          mortgage: null,
          builtAtGlobalTurn: null,
        }) as Cell,
    ),
    trades: { 7: offer },
  } as unknown as State;
}
const rejected = [
  { type: 'TRADE_REJECTED', payload: { offerId: 7, from: 0, to: 1 } } as unknown as WireEvent,
];
const ask: Draft = {
  from: 0,
  to: 1,
  give: { ...EMPTY_BUNDLE, cash: 160 },
  get: { ...EMPTY_BUNDLE, cells: [11] },
};

describe('the same offer again once the buyer holds more of the group (З360)', () => {
  const early = state({ 10: 0, 11: 1 });
  const closed = settleClosed(noteClosed({}, early, 0, rejected, config), early, 0, config);

  it('stays flagged while the buyer holds what it held', () => {
    expect(isRepeat(closed, early, ask, config)).toBe(true);
  });

  it('is no longer flagged once the buyer holds another piece of the group', () => {
    expect(isRepeat(closed, state({ 9: 0, 10: 0, 11: 1 }), ask, config)).toBe(false);
  });

  it('a change in another group does not lift it', () => {
    expect(isRepeat(closed, state({ 1: 0, 10: 0, 11: 1 }), ask, config)).toBe(true);
  });
});
