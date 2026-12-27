/** Scenarios r4 group 2 (З244, D504): surrender lines and the late-surrender warning. */
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { historyJournal } from './historyJournal.ts';
import { journalLine } from './journal.ts';
import { surrenderInfoKey } from './surrenderInfo.ts';

const t = createTranslator('uk');
const uk = { t, locale: 'uk' as const, cellName: (c: number) => `К${c}` };
const ev = (type: string, payload: Record<string, unknown>): WireEvent =>
  ({ type, payload }) as unknown as WireEvent;

describe('L-2: a surrender is not also a bankruptcy', () => {
  it('the BANKRUPT that ends a surrender gives no line; a real bankruptcy still does', () => {
    const c = { ...uk, surrendered: (seat: number) => seat === 1 };
    expect(journalLine(ev('BANKRUPT', { seat: 1, creditor: null }), c)).toBeNull();
    expect(journalLine(ev('BANKRUPT', { seat: 2, creditor: null }), c)).toBe('Банкрутство: 3');
  });

  it('the journal rebuilt from history writes «Здача» once, without «Банкрутство»', () => {
    const lines = historyJournal(
      [
        {
          seq: 1,
          events: [ev('SURRENDERED', { seat: 1 }), ev('BANKRUPT', { seat: 1, creditor: null })],
        },
        { seq: 2, events: [ev('BANKRUPT', { seat: 2, creditor: 0 })] },
      ],
      { ...uk, me: 0 },
      50,
    );
    expect(lines.map((l) => l.text)).toEqual(['Банкрутство: 3', 'Здача: 2']);
  });
});

describe('L-1: the surrender warning follows the XP rule of the round', () => {
  it('«XP 0» before round 5, XP for the rounds played from round 5 (D75, D150)', () => {
    expect(surrenderInfoKey(undefined)).toBe('ui.match.surrenderInfo');
    expect(surrenderInfoKey(4)).toBe('ui.match.surrenderInfo');
    expect(surrenderInfoKey(5)).toBe('ui.match.surrenderInfoLate');
    expect(t(surrenderInfoKey(9))).toBe(
      'Останнє місце, майно піде на аукціон; XP лише за зіграні раунди',
    );
  });
});
