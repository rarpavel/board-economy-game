/** Spec §25 З462: the debt timeout's toast says what the game sold and pledged. */
import type { WireEvent } from '@rollisle/protocol';
import { describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { noticeText, raisedBySeat, type NoticeContext } from './toasts.ts';

const uk = createTranslator('uk');
const ctx: NoticeContext = {
  me: 0,
  state: { round: 1, seats: [] } as unknown as State,
  pickedRole: true,
  cardOption: null,
};
const debt = { kind: 'timeout', scope: 'debt', seat: 0 } as const;
const event = (type: string, payload: object): WireEvent =>
  ({ type, payload }) as unknown as WireEvent;

describe('debt timeout toast', () => {
  it('names the levels sold and the cells pledged, to the player and to the others', () => {
    const raised =
      raisedBySeat([
        event('UPGRADE_SOLD', { seat: 0, cell: 7, level: 1 }),
        event('UPGRADE_SOLD', { seat: 0, cell: 7, level: 0 }),
        event('MORTGAGED', { seat: 0, cell: 3 }),
        event('MORTGAGED', { seat: 1, cell: 9 }),
      ]).get(0) ?? null;
    expect(noticeText(uk, debt, { ...ctx, raised })).toBe(
      'Борг закрито: продано рівні: 7 ×2; заставлено: 3',
    );
    expect(noticeText(uk, debt, { ...ctx, me: 1, raised })).toBe(
      'Борг закрито за 1: продано рівні: 7 ×2; заставлено: 3',
    );
  });

  it('names two cells and counts the rest', () => {
    const raised = { sold: [], pledged: [3, 5, 7, 9] };
    expect(noticeText(uk, debt, { ...ctx, raised })).toBe('Борг закрито: заставлено: 3, 5 і ще 2');
  });

  it('a seat that went bankrupt in the step has no list: the old line stays', () => {
    const sums = raisedBySeat([
      event('MORTGAGED', { seat: 0, cell: 3 }),
      event('BANKRUPT', { seat: 0, creditor: null }),
    ]);
    expect(sums.get(0)).toBeUndefined();
    expect(noticeText(uk, debt, { ...ctx, raised: sums.get(0) ?? null })).toBe(
      'Борг закрито автоматично',
    );
  });
});
