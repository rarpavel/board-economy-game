/** Scenario audit r3 group 2 L-8 (spec §25 З445): a card choice by time is told to the other players too. */
import { describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { noticeText } from './toasts.ts';

const t = createTranslator('uk');
const state = { round: 1, seats: [{ seat: 0 }, { seat: 1 }] } as unknown as State;
const card = { kind: 'timeout', scope: 'card', seat: 1 } as const;
const name = (seat: number) => (seat === 1 ? 'Оксана' : 'Гліб');

describe('card timeout toast for the others', () => {
  it('names the seat and the option the game chose', () => {
    expect(
      noticeText(t, card, { me: 0, state, pickedRole: true, cardOption: 'Взяти 50', name }),
    ).toBe('Оксана: час вийшов, обрано «Взяти 50»');
  });
  it('the seat itself still gets its own line; no option, no toast', () => {
    expect(
      noticeText(t, card, { me: 1, state, pickedRole: true, cardOption: 'Взяти 50', name }),
    ).toBe('Час вийшов: обрано «Взяти 50»');
    expect(
      noticeText(t, card, { me: 0, state, pickedRole: true, cardOption: null, name }),
    ).toBeNull();
  });
  it('a spectator hears it too', () => {
    expect(
      noticeText(t, card, { me: null, state, pickedRole: true, cardOption: 'Взяти 50', name }),
    ).toBe('Оксана: час вийшов, обрано «Взяти 50»');
  });
});
