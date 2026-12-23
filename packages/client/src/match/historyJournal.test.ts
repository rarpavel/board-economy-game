/** Scenario audit r1 group 3 M1: the journal rebuilt from `history` writes what a live match wrote. */
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { historyJournal } from './historyJournal.ts';

const uk = {
  me: 1,
  t: createTranslator('uk'),
  locale: 'uk' as const,
  cellName: (c: number) => `К${c}`,
};
const ev = (type: string, payload: Record<string, unknown>): WireEvent =>
  ({ type, payload }) as unknown as WireEvent;

describe('history journal', () => {
  it('a roll is written with its dice, the round divider and a purchase, newest first', () => {
    const lines = historyJournal(
      [
        ev('ROUND_STARTED', { round: 2 }),
        ev('DICE_ROLLED', { seat: 1, dice: [4, 3] }),
        ev('MOVED', { seat: 1, from: 5, to: 12, steps: 7 }),
        ev('PROPERTY_BOUGHT', { seat: 1, cell: 12, price: 140 }),
      ],
      uk,
      50,
    );
    expect(lines.map((l) => l.text)).toEqual([
      'Купівля → 2: К12, 140',
      expect.stringMatching(/^2: 4 і 3, клітинка: К12/),
      'Раунд 2',
    ]);
    expect(lines.at(-1)?.round).toBe(true);
    expect(lines[0]?.seat).toBe(1);
    // Ids grow towards the newest, as the live journal's do.
    expect(lines.map((l) => l.id)).toEqual([3, 2, 1]);
  });

  it('keeps at most `max` lines, the newest ones', () => {
    const events = Array.from({ length: 10 }, (_, i) => ev('ROUND_STARTED', { round: i + 1 }));
    expect(historyJournal(events, uk, 3).map((l) => l.text)).toEqual([
      'Раунд 10',
      'Раунд 9',
      'Раунд 8',
    ]);
  });

  it('auction bids are left out', () => {
    const lines = historyJournal([ev('BID_PLACED', { seat: 0, amount: 120 })], uk, 50);
    expect(lines).toEqual([]);
  });
});
