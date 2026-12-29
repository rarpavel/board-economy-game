/** Spec §25 З1020: every date has a table the rules allow, the same whoever asks, and its dice are fair. */
import { createRulesetConfig } from '@rollisle/engine';
import { describe, expect, it } from 'vitest';
import {
  ATTEMPTS,
  CALENDAR,
  dailyDice,
  dailyTable,
  drawTable,
  fixedDice,
  seedAt,
  seedOf,
} from './daily.ts';
import { dayOf, isDay, type DayId } from './day.ts';

const { board } = createRulesetConfig(90, 3);
const days = Array.from({ length: CALENDAR + 1 }, (_, i) => dayOf(new Date(2026, 11, 29 + i, 12)));

describe('the day', () => {
  it('is the date on the calendar of the device, to the last second', () => {
    expect(dayOf(new Date(2026, 11, 31, 23, 59, 59))).toBe('2026-12-31');
    expect(dayOf(new Date(2027, 0, 1, 0, 0, 0))).toBe('2027-01-01');
  });

  it('knows a date from anything else', () => {
    expect(isDay('2028-02-29')).toBe(true);
    for (const x of ['2027-02-29', '2027-13-01', '2027-1-1', 'group', '', null, 20270101])
      expect(isDay(x)).toBe(false);
  });
});

describe('the calendar', () => {
  it('has a draw for every place and starts again after the last', () => {
    expect(ATTEMPTS).toMatch(/^[0-9a-z]+$/);
    expect(ATTEMPTS).toHaveLength(2 * CALENDAR);
    expect(new Set(days.slice(0, CALENDAR).map((d) => seedOf(d).place)).size).toBe(CALENDAR);
    expect(seedOf(days[CALENDAR] as DayId)).toEqual(seedOf(days[0] as DayId));
  });

  it('never asks for the same goal two days running', () => {
    const goals = days.map((d) => dailyTable(d).goal.kind);
    expect(goals.some((g, i) => g === goals[i - 1])).toBe(false);
  });

  it('lays only tables the rules allow', () => {
    for (let place = 0; place < CALENDAR; place++) {
      const c = drawTable(seedAt(place));
      const seats = [c.you, ...c.rivals];
      const cells = seats.flatMap((s) => s.holdings.map((x) => x.cell));
      expect(new Set(cells).size, `place ${place}`).toBe(cells.length);
      expect(new Set(seats.map((s) => s.role)).size).toBe(seats.length);
      for (const s of seats) {
        expect(s.cash).toBeGreaterThan(0);
        expect(Number.isInteger(s.cash)).toBe(true);
        for (const x of s.holdings) {
          const def = board[x.cell];
          expect(['property', 'infra']).toContain(def?.kind);
          if (x.level === undefined || def?.kind !== 'property') continue;
          // Levels stand only on a full group.
          const group = board.flatMap((d, i) =>
            d.kind === 'property' && d.group === def.group ? [i] : [],
          );
          expect(group.every((i) => s.holdings.some((y) => y.cell === i))).toBe(true);
        }
      }
    }
  });
});

describe('fixed dice', () => {
  it('a moment gives the same throw whatever was drawn before it', () => {
    const throwAt = (before: number): number[] => {
      const dice = dailyDice('2026-12-31');
      for (let i = 0; i < before; i++) dice.int(6);
      dice.at('roll:3:0:0');
      return [dice.int(6), dice.int(6)];
    };
    expect(throwAt(0)).toEqual(throwAt(17));
  });

  it('are fair over the days: every pair of dice about as likely', () => {
    const pairs = new Array<number>(36).fill(0);
    const perDay = 100;
    for (let place = 0; place < CALENDAR; place++) {
      const dice = fixedDice(`fair-${place}`);
      for (let i = 0; i < perDay; i++) {
        dice.at(`roll:${i}:0:0`);
        const k = 6 * dice.int(6) + dice.int(6);
        pairs[k] = (pairs[k] ?? 0) + 1;
      }
    }
    const want = (CALENDAR * perDay) / 36;
    const chi = pairs.reduce((sum, n) => sum + (n - want) ** 2 / want, 0);
    // χ² with 35 degrees of freedom: 80 is passed by chance about twice in a hundred thousand.
    expect(chi).toBeLessThan(80);
  });

  it('refuse a range they cannot give', () => {
    for (const n of [0, -1, 1.5, 2 ** 33]) expect(() => fixedDice('x').int(n)).toThrow(RangeError);
  });
});
