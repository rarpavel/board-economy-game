/**
 * texts-v1 §4.9 and §4.12: the banners over the clock (last round, its extra round, the emergency limit), the
 * doubles chip and the «Три дублі» toast.
 */
import { describe, expect, it } from 'vitest';
import type { State } from '../board/model.ts';
import type { GameEvent } from '../events/eventQueue.ts';
import { createTranslator } from '../i18n/i18n.ts';
import { clockBanner, doublesInRow } from './ClockBar.tsx';
import { threeDoublesText } from './toasts.ts';

const state = (over: Partial<State>): State =>
  ({
    lastRound: false,
    emergency: false,
    turn: { seat: 1 },
    seats: [
      { seat: 0, doublesInTurn: 0 },
      { seat: 1, doublesInTurn: 2 },
    ],
    ...over,
  }) as unknown as State;
const t = createTranslator('uk');

describe('banner over the clock', () => {
  it('nothing while the match runs on its clock', () => {
    expect(clockBanner(state({}), 12000, false)).toBeNull();
  });

  it('the last round, and «Додатковий раунд, він останній» in its extra round', () => {
    expect(clockBanner(state({ lastRound: true }), null, false)?.key).toBe('ui.banner.lastRound');
    const more = clockBanner(state({ lastRound: true }), null, true);
    expect(more === null ? null : t(more.key, more.values)).toBe('Додатковий раунд, він останній');
  });

  it('the emergency limit shows the seconds of a turn from the room', () => {
    const b = clockBanner(state({ emergency: true }), 12000, false);
    expect(b === null ? null : t(b.key, b.values)).toBe('Партія затяглася · 12 с на хід');
    expect(clockBanner(state({ emergency: true }), null, false)).toBeNull();
  });

  it('the last round wins over the emergency limit', () => {
    expect(clockBanner(state({ lastRound: true, emergency: true }), 12000, false)?.key).toBe(
      'ui.banner.lastRound',
    );
  });
});

describe('doubles chip', () => {
  it('counts the doubles of the seat whose turn it is', () => {
    expect(doublesInRow(state({}))).toBe(2);
    expect(doublesInRow(state({ turn: { seat: 0 } as State['turn'] }))).toBe(0);
    expect(doublesInRow(state({ turn: null }))).toBe(0);
    expect(t('ui.chip.doubles', { n: 2 })).toBe('Дублів поспіль: 2');
  });
});

describe('«Три дублі» toast', () => {
  const dice = (seat: number): GameEvent =>
    ({ type: 'DICE_ROLLED', payload: { seat, dice: [3, 3] } }) as GameEvent;
  const jailed = (seat: number): GameEvent => ({ type: 'JAILED', payload: { seat } }) as GameEvent;
  const moved = { type: 'MOVED', payload: { seat: 0, from: 20, to: 24, steps: 4 } } as GameEvent;

  it('to the seat and to the others', () => {
    expect(threeDoublesText(t, dice(0), jailed(0), 0)).toBe('Три дублі: Карантин документів');
    expect(threeDoublesText(t, dice(0), jailed(0), 1)).toBe('Три дублі: 1 · Карантин документів');
  });

  it('not for the corner that sends to the hold, nor for other events', () => {
    expect(threeDoublesText(t, moved, jailed(0), 0)).toBeNull();
    expect(threeDoublesText(t, null, jailed(0), 0)).toBeNull();
    expect(threeDoublesText(t, dice(1), jailed(0), 0)).toBeNull();
    expect(threeDoublesText(t, dice(0), moved, 0)).toBeNull();
  });
});
