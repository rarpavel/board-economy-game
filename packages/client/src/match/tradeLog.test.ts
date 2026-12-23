/** Scenario audit r1 group 2 M5: the journal said only «Обмін: Іра і Оля», not what went where. */
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { journalLine, tradeGot } from './journal.ts';

const ev = (type: string, payload: Record<string, unknown>): WireEvent =>
  ({ type, payload }) as unknown as WireEvent;
const names = ['Іра', 'Оля', 'Макс'];
const uk = {
  t: createTranslator('uk'),
  locale: 'uk' as const,
  cellName: (c: number) => `К${c}`,
  name: (s: number) => names[s] ?? String(s),
};

describe('trade journal line', () => {
  it('says which cells each side got', () => {
    const got: Record<string, number[]> = { '1:0': [3], '0:1': [21] };
    const line = journalLine(ev('TRADE_ACCEPTED', { from: 0, to: 1 }), {
      ...uk,
      tradeGot: (seat, from) => got[`${seat}:${from}`] ?? [],
    });
    expect(line).toBe('Обмін: Іра і Оля. Іра отримує «К21». Оля отримує «К3»');
  });

  it('the cash side is its own line', () => {
    expect(journalLine(ev('MONEY', { from: 1, to: 0, amount: 50, cause: 'trade' }), uk)).toBe(
      'Доплата в обміні: Оля → Іра, 50',
    );
  });

  it('tradeGot reads this round’s trade moves of the pair', () => {
    const state = {
      round: 4,
      tradeMoves: { 3: { from: 0, to: 1, round: 4 }, 9: { from: 0, to: 1, round: 2 } },
      cells: Array.from({ length: 40 }, (_, index) => ({
        index,
        owner: index === 3 || index === 9 ? 1 : null,
      })),
    } as unknown as State;
    expect(tradeGot(state, 1, 0)).toEqual([3]);
    expect(tradeGot(state, 0, 1)).toEqual([]);
  });
});
