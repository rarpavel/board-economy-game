/**
 * Scenario audit r1 group 2 H3: when time runs out the room buys a free property at nominal (D249, kept for balance);
 * the player and the others are told the game bought it, and the journal marks a substitute bot's purchase.
 */
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { journalLine } from './journal.ts';
import { noticeText } from './toasts.ts';

const t = createTranslator('uk');
const en = createTranslator('en');
const state = {
  round: 1,
  seats: [
    { seat: 0, role: 'builder', position: 7 },
    { seat: 1, role: 'logist', position: 0 },
  ],
} as unknown as State;
const ctx = { me: 0, state, pickedRole: true, cardOption: null, locale: 'uk' as const };
const buy = { kind: 'timeout', scope: 'buy', seat: 0 } as const;

describe('buy timeout toast (D249)', () => {
  it('bought: says it was bought and for how much, not «на аукціоні»', () => {
    const bought = { cell: 7, price: 180 };
    expect(noticeText(t, buy, { ...ctx, bought })).toBe('Час вийшов: куплено 7, 180');
    expect(noticeText(t, buy, { ...ctx, me: 1, bought })).toBe('1: час вийшов, куплено 7');
    expect(noticeText(en, buy, { ...ctx, locale: 'en', bought })).toBe("Time's up: bought 7, 180");
    for (const line of [
      noticeText(t, buy, { ...ctx, bought }),
      noticeText(t, buy, { ...ctx, me: 1, bought }),
    ])
      expect((line ?? '').length).toBeLessThanOrEqual(40);
  });

  it('not bought (no cash): still the auction line', () => {
    expect(noticeText(t, buy, { ...ctx, bought: null })).toBe('Час вийшов: 7 на аукціоні');
    expect(noticeText(t, buy, { ...ctx, me: 1 })).toBe('Аукціон: 7');
  });
});

describe('journal: a substitute bot purchase is marked', () => {
  const ev = {
    type: 'PROPERTY_BOUGHT',
    payload: { seat: 1, cell: 3, price: 60 },
  } as unknown as WireEvent;
  const base = { t, locale: 'uk' as const, cellName: (c: number) => `К${c}` };
  it('marked while the bot plays the seat, plain otherwise', () => {
    expect(journalLine(ev, { ...base, substitute: (s) => s === 1 })).toBe(
      'Купівля → 2 (бот-підміна): К3, 60',
    );
    expect(journalLine(ev, { ...base, substitute: () => false })).toBe('Купівля → 2: К3, 60');
  });
});
