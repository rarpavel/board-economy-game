/**
 * Spec §25 З1020: the calendar still holds. Every place was chosen by `fits`; a change of the rules or of the bots may
 * spoil some, so a few of each goal are looked at again, more kindly. If this fails, run `daily` anew (docs/specs/1020-daily-challenge.md).
 */
import { CALENDAR, drawTable, seedAt } from '@rollisle/protocol/daily';
import { describe, expect, it } from 'vitest';
import type { Person } from './challenges.ts';
import { playDay } from './daily.ts';

describe('the challenge of a day can be won, and not by accident (З1020)', () => {
  // Spread over the year, every goal twice.
  const places = Array.from({ length: 10 }, (_, i) => (i * 36 + (i % 5)) % CALENDAR);

  it.each(places.map((p) => [p, drawTable(seedAt(p)).goal.kind] as const))(
    'place %i: %s',
    { timeout: 120_000 },
    (place) => {
      const won = (kind: Person): number => playDay(seedAt(place), kind, 10, 500).won;
      expect(won('thoughtful')).toBeGreaterThanOrEqual(2);
      expect(won('lucky')).toBeLessThanOrEqual(2);
    },
  );

  it('covers every goal', () => {
    expect(new Set(places.map((p) => drawTable(seedAt(p)).goal.kind)).size).toBe(5);
  });
});
