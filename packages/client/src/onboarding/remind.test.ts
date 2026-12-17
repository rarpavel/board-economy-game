import { describe, expect, it } from 'vitest';
import { REMIND_AFTER_MS, markReminded, recordMatchEnd, shouldRemind } from './remind.ts';

const memory = () => {
  const data = new Map<string, string>();
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

describe('«Нагадаємо» (D67)', () => {
  it('never before a first finished match', () => {
    expect(shouldRemind(memory(), Date.now())).toBe(false);
  });

  it('not before 14 days, then once', () => {
    const s = memory();
    recordMatchEnd(s, 0);
    expect(shouldRemind(s, REMIND_AFTER_MS - 1)).toBe(false);
    expect(shouldRemind(s, REMIND_AFTER_MS)).toBe(true);
    markReminded(s, REMIND_AFTER_MS);
    expect(shouldRemind(s, REMIND_AFTER_MS * 3)).toBe(false);
  });

  it('a new match and another 14 days: again', () => {
    const s = memory();
    recordMatchEnd(s, 0);
    markReminded(s, REMIND_AFTER_MS);
    recordMatchEnd(s, REMIND_AFTER_MS + 1);
    expect(shouldRemind(s, 2 * REMIND_AFTER_MS + 1)).toBe(true);
  });
});
