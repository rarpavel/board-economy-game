import { describe, expect, it } from 'vitest';
import type { RoomSession } from '../net/session.ts';
import { zapasBanner, zapasBySeat, zapasText } from './zapas.ts';

const timers = (zapas: { seat: number; msLeft: number }[], turnBudgetMs: number | null = 12_000) =>
  ({
    type: 'timers',
    seq: 1,
    clockMs: 0,
    limitMs: 2_400_000,
    deadlines: [],
    zapas,
    turnBudgetMs,
    turnBudgetMsLeft: null,
  }) as NonNullable<RoomSession['timers']>;

describe('«Запас» (#66)', () => {
  it('m:ss next to the avatar', () => {
    expect(zapasText(360_000)).toBe('6:00');
    expect(zapasText(42_999)).toBe('0:42');
    expect(zapasText(-5)).toBe('0:00');
  });

  it('per seat; none without timers', () => {
    expect(zapasBySeat(timers([{ seat: 1, msLeft: 5 }])).get(1)).toBe(5);
    expect(zapasBySeat(null).size).toBe(0);
  });

  it('banner: low under a minute, out at 0, with the room turn budget', () => {
    expect(zapasBanner(timers([{ seat: 0, msLeft: 61_000 }]), 0)).toBeNull();
    expect(zapasBanner(timers([{ seat: 0, msLeft: 59_000 }], 24_000), 0)).toEqual({
      key: 'ui.banner.bankLow',
      sec: 24,
    });
    expect(zapasBanner(timers([{ seat: 0, msLeft: 0 }]), 0)).toEqual({
      key: 'ui.banner.spareOut',
      sec: 12,
    });
    // Spectators and matches without timers get none.
    expect(zapasBanner(timers([{ seat: 0, msLeft: 0 }]), null)).toBeNull();
    expect(zapasBanner(timers([]), 0)).toBeNull();
  });
});
