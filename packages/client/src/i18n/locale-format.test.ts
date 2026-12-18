import { describe, expect, it } from 'vitest';
import { createTranslator, formatAmount } from './i18n.ts';
import { uk } from './uk.ts';

/** issue 118 decision 6 (D172, D20): short slots in both languages. */
const LIMITS: readonly [prefix: string, max: number][] = [
  ['ui.banner.', 40],
  ['hint.', 60],
];

describe('EN and UK text limits and formats (issue 118)', () => {
  it('banners fit 40 characters and hints 60 as rendered, in both languages', () => {
    for (const locale of ['uk', 'en'] as const) {
      const t = createTranslator(locale);
      for (const key of Object.keys(uk) as (keyof typeof uk)[]) {
        const limit = LIMITS.find(([prefix]) => key.startsWith(prefix))?.[1];
        if (limit === undefined) continue;
        // Placeholders take a typical width: counts 12, amounts and names 3–4 characters.
        const names = [...uk[key].matchAll(/\{\s*([\w.]+)/g)].map((m) => m[1] ?? '');
        const params = Object.fromEntries(names.map((n) => [n, n === 'n' ? 12 : '120']));
        expect(t(key, params).length, `${locale} ${key}`).toBeLessThanOrEqual(limit);
      }
    }
  });

  it('numbers by locale: «1 450» in UK, «1,450» in EN (UX v2 §2 «Текст»)', () => {
    const plain = (s: string): string => s.replace(/[\u00a0\u202f]/g, ' ');
    expect(plain(formatAmount('uk', 1450))).toBe('1 450');
    expect(formatAmount('en', 1450)).toBe('1,450');
    expect(formatAmount('en', -64, true)).toBe('−64');
  });

  it('plurals by locale', () => {
    const tu = createTranslator('uk');
    const te = createTranslator('en');
    expect([1, 3, 5].map((n) => tu('ui.league.points', { n }))).toEqual([
      '1 очко',
      '3 очки',
      '5 очок',
    ]);
    expect([1, 5].map((n) => te('ui.league.points', { n }))).toEqual(['1 point', '5 points']);
  });

  it('the ua skin terms have EN in the catalogue fallback (same as the pack)', () => {
    const te = createTranslator('en');
    expect(['term.jail', 'term.pass', 'term.fair'].map((k) => te(k as 'term.jail'))).toEqual([
      'Red Tape Hold',
      'Clearance Slip',
      'Fair',
    ]);
  });
});
