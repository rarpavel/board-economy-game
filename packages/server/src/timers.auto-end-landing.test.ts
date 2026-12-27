/**
 * D267 ✎ З448 (island audit r6 motion L3, postponed E08): «Хід завершується» runs its 2 s from the token's landing,
 * not from a fixed 3 s window after the roll: the own window is the dice, the walk of their move and the landing.
 */
import type { DomainEvent } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import { ownAnimationMs } from './timers.ts';

const ev = (type: string, payload: object = {}): DomainEvent =>
  ({ type, payload }) as unknown as DomainEvent;
const roll = ev('DICE_ROLLED', { seat: 0, dice: [1, 2] });
const walk = (steps: number): DomainEvent => ev('MOVED', { seat: 0, from: 0, to: steps, steps });

describe('own roll window ends at the landing (D267 ✎ З448)', () => {
  it('dice 900 + walk 350 + 110·n within 500–1500 + landing 260', () => {
    expect(ownAnimationMs([roll, walk(2)])).toBe(900 + 570 + 260);
    expect(ownAnimationMs([roll, walk(1)])).toBe(900 + 500 + 260);
    expect(ownAnimationMs([roll, walk(12)])).toBe(900 + 1500 + 260);
  });

  it('a release or a fine between the dice and the move still counts the walk', () => {
    const released = ev('RELEASED', { seat: 0, how: 'fine' });
    const fine = ev('MONEY', { from: 0, to: null, amount: 50, cause: 'jailFine' });
    expect(ownAnimationMs([roll, released, fine, walk(4)])).toBe(900 + 790 + 260);
  });

  it('rent paid on the landing cell adds its coins; a bank payment does not', () => {
    const rent = ev('MONEY', { from: 0, to: 1, amount: 40, cause: 'rent' });
    const bank = ev('MONEY', { from: null, to: 0, amount: 200, cause: 'passStart' });
    expect(ownAnimationMs([roll, walk(5), bank, rent])).toBe(900 + 900 + 260 + 700);
  });

  it('the third double leaps to «Затримка»; a card move stays inside the card', () => {
    expect(ownAnimationMs([roll, ev('JAILED', { seat: 0 })])).toBe(900 + 650);
    const card = ev('CARD_DRAWN', { seat: 0 });
    expect(ownAnimationMs([roll, walk(7), card, walk(10)])).toBe(900 + 1120 + 260 + 3000);
  });
});
