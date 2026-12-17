import { afterEach, describe, expect, it } from 'vitest';
import { advanceMotion, finishMotion, killMotion } from './clock.ts';
import { countUp, type Table } from './countUp.ts';
import { COUNT_UP_MS } from './timing.ts';

afterEach(() => finishMotion());

const ROWS: Table = [
  [1000, 400, 120, 50],
  [800, 200, 0, 0],
];

describe('capital count-up on the results screen (#88, C15)', () => {
  it('components count up in order and end on the exact values', () => {
    let shown: Table = [];
    countUp(ROWS, 'normal', (s) => (shown = s));
    expect(shown).toEqual([
      [0, 0, 0, 0],
      [0, 0, 0, 0],
    ]);
    for (let t = 0; t < COUNT_UP_MS / 2; t += 10) advanceMotion(10);
    expect(shown[0]?.[0]).toBeGreaterThan(0);
    expect(shown[0]?.[1]).toBe(0);
    for (let t = 0; t < COUNT_UP_MS; t += 10) advanceMotion(10);
    expect(shown[0]?.[0]).toBe(1000);
    expect(shown[0]?.[1]).toBeGreaterThan(0);
    for (let t = 0; t < COUNT_UP_MS * 4; t += 10) advanceMotion(10);
    expect(shown).toEqual(ROWS);
  });

  it('«Без анімацій» shows the table at once', () => {
    let shown: Table = [];
    countUp(ROWS, 'none', (s) => (shown = s));
    expect(shown).toEqual(ROWS);
  });

  it('stop shows the final values', () => {
    let shown: Table = [];
    const stop = countUp(ROWS, 'normal', (s) => (shown = s));
    stop();
    expect(shown).toEqual(ROWS);
  });
});

describe('the board going away', () => {
  it('killMotion finishes the count-up instead of freezing it', () => {
    let shown: Table = [];
    countUp(ROWS, 'normal', (s) => (shown = s));
    advanceMotion(50);
    killMotion();
    expect(shown).toEqual(ROWS);
  });
});
