import { describe, expect, it } from 'vitest';
import type { GameEvent } from '../events/eventQueue.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { lostRoleText, moneyNote, type MoneyNoteContext } from './moneyNote.ts';

const money = (from: number | null, to: number | null, amount: number, cause: string): GameEvent =>
  ({ type: 'MONEY', payload: { from, to, amount, cause } }) as unknown as GameEvent;

const ctx = (over: Partial<MoneyNoteContext> = {}): MoneyNoteContext => ({
  me: 2,
  t: createTranslator('uk'),
  locale: 'uk',
  name: (s) => `Бот ${s + 1}`,
  cellName: (c) => (c === 4 ? 'Комуналка' : 'Біолаб на Подолі'),
  at: (s) => (s === 2 ? 4 : 21),
  ...over,
});

describe('money note (clarity audit r1 H1)', () => {
  it('a tax cell says where the money went and that nobody owns it', () => {
    expect(moneyNote(money(2, null, 100, 'tax'), ctx())).toBe(
      'Комуналка → банку: 100. Тут нема власника, платиш банку',
    );
  });

  it('rent names the owner and the cell, both ways', () => {
    expect(moneyNote(money(2, 0, 29, 'rent'), ctx({ at: () => 21 }))).toBe(
      'Рента → Бот 1: 29 за «Біолаб на Подолі»',
    );
    expect(moneyNote(money(0, 2, 60, 'rent'), ctx())).toBe(
      'Рента від Бот 1: +60 за «Біолаб на Подолі»',
    );
  });

  it('a round event payment to the bank', () => {
    expect(moneyNote(money(2, null, 40, 'globalPay'), ctx())).toBe('Подія раунду → банку: 40');
  });

  it('English', () => {
    const en = ctx({ t: createTranslator('en'), locale: 'en', cellName: () => 'Utilities' });
    expect(moneyNote(money(2, null, 100, 'tax'), en)).toBe(
      'Utilities → bank: 100. No owner here: you pay the bank',
    );
  });

  it('stays quiet for others, for purchases and when nobody is seated', () => {
    expect(moneyNote(money(0, 1, 60, 'rent'), ctx())).toBeNull();
    expect(moneyNote(money(2, null, 200, 'purchase'), ctx())).toBeNull();
    expect(moneyNote(money(2, null, 100, 'tax'), ctx({ me: null }))).toBeNull();
  });
});

describe('lost role (scenario audit r1 group 5 H1)', () => {
  const t = createTranslator('uk');
  const name = (s: number): string => `Бот ${s + 1}`;
  it('says who has the picked role and which one this seat got', () => {
    expect(
      lostRoleText(t, ['auctioneer', 'logist', 'financier', 'builder'], 0, 'builder', name),
    ).toBe('«Будівельник» у Бот 4: ви обрали одне й те саме. Твоя роль: Аукціоніст');
  });
  it('stays quiet when the pick stood or nothing was picked', () => {
    expect(lostRoleText(t, ['builder', 'logist'], 0, 'builder', name)).toBeNull();
    expect(lostRoleText(t, ['builder', 'logist'], 0, null, name)).toBeNull();
  });
});
