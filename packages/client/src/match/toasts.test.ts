import { createRulesetConfig } from '@rollisle/engine';
import { RejectionCode } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import type { Config, State } from '../board/model.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { cardOptionLabel, noticeText, REJECTION_TOASTS, rejectionText } from './toasts.ts';

const config = createRulesetConfig(40, 4) as unknown as Config;
const t = createTranslator('uk');
const en = createTranslator('en');
/** Only seats matter to the notice toasts. */
const state = {
  round: 1,
  seats: [
    { seat: 0, role: 'builder', position: 7 },
    { seat: 1, role: 'logist', position: 0 },
  ],
} as unknown as State;
const ctx = { me: 0, state, pickedRole: true, cardOption: null };

describe('rejection toasts (texts-v1 §4.14)', () => {
  it('every rejection code has a UK and EN line with no placeholder left, but late bids', () => {
    for (const code of RejectionCode.options) {
      const uk = rejectionText(t, code);
      if (code === 'STALE_HIGH' || code === 'BID_TOO_LOW') {
        expect(uk).toBeNull();
        continue;
      }
      expect(uk, code).not.toBeNull();
      expect(uk, code).not.toMatch(/[{}]/);
      // Skin terms (`{term.pass}`) have no EN in the catalogue yet and fall back to UK; the rest is English.
      expect(rejectionText(en, code), code).not.toMatch(/[{}]/);
      if (code !== 'JAIL_PASS_LIMIT')
        expect(rejectionText(en, code), code).not.toMatch(/[а-яіїєґ]/i);
      expect((uk ?? '').length, code).toBeLessThanOrEqual(40);
    }
  });

  it('names the card in the pass limit line', () => {
    expect(REJECTION_TOASTS.JAIL_PASS_LIMIT).toBe('ui.reject.passLimit');
    expect(rejectionText(t, 'JAIL_PASS_LIMIT')).toBe('Довідка: лише одна в гравця');
  });
});

describe('notice toasts (texts-v1 §4.12)', () => {
  it('own timeouts before and after the roll; nothing to the others', () => {
    const roll = { kind: 'timeout', scope: 'roll', seat: 0 } as const;
    expect(noticeText(t, roll, ctx)).toBe('Час вийшов: кубики кинуто');
    expect(noticeText(t, { ...roll, scope: 'end' }, ctx)).toBe('Хід завершено');
    expect(noticeText(t, { ...roll, scope: 'jail' }, ctx)).toBe('Час вийшов: кидок на дубль');
    expect(noticeText(t, { ...roll, seat: 1 }, ctx)).toBeNull();
  });

  it('a buy timeout names the cell, to the player and to the others', () => {
    const buy = { kind: 'timeout', scope: 'buy', seat: 0 } as const;
    expect(noticeText(t, buy, ctx)).toBe('Час вийшов: 7 на аукціоні');
    expect(noticeText(t, buy, { ...ctx, me: 1 })).toBe('Аукціон: 7');
  });

  it('debt, auction and the emergency limit', () => {
    const debt = { kind: 'timeout', scope: 'debt', seat: 1 } as const;
    expect(noticeText(t, debt, ctx)).toBe('Борг закрито: 2');
    expect(noticeText(t, debt, { ...ctx, me: 1 })).toBe('Борг закрито автоматично');
    expect(noticeText(t, { kind: 'timeout', scope: 'auction', seat: null }, ctx)).toBe(
      'Аукціон закрито',
    );
    expect(noticeText(t, { kind: 'emergency', sec: 12 }, ctx)).toBe(
      'Партія затяглася: 12 с на хід',
    );
  });

  it('a role pick timeout only to a seat that did not pick, with the role it got', () => {
    const pick = { kind: 'timeout', scope: 'rolePick', seat: null } as const;
    expect(noticeText(t, pick, ctx)).toBeNull();
    expect(noticeText(t, pick, { ...ctx, pickedRole: false })).toBe(
      'Роль обрано випадково: Будівельник',
    );
    expect(noticeText(t, pick, { ...ctx, me: null, pickedRole: false })).toBeNull();
  });

  it('a card timeout shows the option the room chose; an expired offer is left to its event', () => {
    const choice = config.deck.find((c) => c.effect.type === 'choice');
    if (choice === undefined) throw new Error('no choice card');
    const label = cardOptionLabel(t, 'uk', config, 1, choice.id, 0);
    expect(label).not.toBeNull();
    expect(label).not.toMatch(/[{}]/);
    const card = { kind: 'timeout', scope: 'card', seat: 0 } as const;
    expect(noticeText(t, card, { ...ctx, cardOption: label })).toBe(
      `Час вийшов: обрано «${label ?? ''}»`,
    );
    expect(noticeText(t, card, ctx)).toBeNull();
    expect(noticeText(t, { kind: 'timeout', scope: 'offer', seat: 0 }, ctx)).toBeNull();
  });
});
