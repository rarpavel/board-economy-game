/** Spec §14: the journal lines of the events «План» does not speak and no toast shows (texts-v1 §4.61). */
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import { createTranslator } from '../i18n/i18n.ts';
import { journalLine } from './journal.ts';

const uk = { t: createTranslator('uk'), locale: 'uk' as const, cellName: (c: number) => `К${c}` };
const en = { t: createTranslator('en'), locale: 'en' as const, cellName: (c: number) => `C${c}` };
const ev = (type: string, payload: Record<string, unknown>): WireEvent =>
  ({ type, payload }) as unknown as WireEvent;

describe('journal lines', () => {
  it('purchase, levels, mortgage and redeem name the player and the cell', () => {
    expect(journalLine(ev('PROPERTY_BOUGHT', { seat: 1, cell: 3, price: 60 }), uk)).toBe(
      'Купівля → 2: К3, 60',
    );
    expect(journalLine(ev('UPGRADE_BUILT', { seat: 0, cell: 3, level: 2 }), uk)).toBe(
      '1: К3, рівень 2',
    );
    expect(journalLine(ev('UPGRADE_SOLD', { seat: 0, cell: 3, level: 1 }), en)).toBe(
      '1: C3, level 1 sold',
    );
    expect(journalLine(ev('MORTGAGED', { seat: 2, cell: 9 }), uk)).toBe('Застава → 3: К9');
    expect(journalLine(ev('REDEEMED', { seat: 2, cell: 9 }), en)).toBe('Redeem → 3: C9');
  });

  it('a skipped turn, a bankruptcy and a surrender', () => {
    expect(journalLine(ev('TURN_SKIPPED', { seat: 0 }), uk)).toBe('Пропуск ходу: 1');
    expect(journalLine(ev('BANKRUPT', { seat: 3, creditor: null }), uk)).toBe('Банкрутство: 4');
    expect(journalLine(ev('SURRENDERED', { seat: 1 }), en)).toBe('Surrendered: 2');
  });

  it('cards, auctions, trades and rounds', () => {
    expect(journalLine(ev('CARD_DRAWN', { seat: 0, card: '1' }), uk)).toBe('1: Путівник');
    expect(journalLine(ev('GLOBAL_DRAWN', { card: 'G1' }), uk)).toBe('Подія: Сезон відпусток');
    expect(journalLine(ev('CARD_DRAWN', { seat: 0, card: 'nope' }), uk)).toBeNull();
    expect(journalLine(ev('TRADE_ACCEPTED', { from: 0, to: 2 }), uk)).toBe('Обмін: 1 і 3');
    expect(journalLine(ev('ROUND_STARTED', { round: 4 }), uk)).toBe('Раунд 4');
  });

  it('events spoken by «План» or shown as toasts give no extra line', () => {
    expect(journalLine(ev('MONEY', { from: 0, to: 1, amount: 10, cause: 'rent' }), uk)).toBeNull();
    expect(journalLine(ev('TURN_STARTED', { seat: 0, turnId: 1 }), uk)).toBeNull();
    // «Продано» and «Три дублі» are toasts, which join the journal themselves.
    expect(journalLine(ev('AUCTION_CLOSED', { cell: 3, winner: 1, amount: 95 }), uk)).toBeNull();
    expect(journalLine(ev('JAILED', { seat: 0 }), { ...uk, threeDoubles: true })).toBeNull();
    expect(journalLine(ev('JAILED', { seat: 0 }), uk)).toMatch(/^1: /);
  });
});
