/**
 * Every message formats with exactly its own placeholders, in UK and EN, and leaves none unfilled: the translator
 * shows a forgotten value as `{name}` instead of throwing, so this is where a missing value is caught.
 */
import { describe, expect, it } from 'vitest';
import { createTranslator } from './i18n.ts';
import { uk } from './uk.ts';

describe('i18n placeholders', () => {
  it('every message formats with its own placeholders and none is left over', () => {
    for (const locale of ['uk', 'en'] as const) {
      const t = createTranslator(locale);
      for (const key of Object.keys(uk) as (keyof typeof uk)[]) {
        const names = [...uk[key].matchAll(/\{\s*([\w.]+)/g)].map((m) => m[1] ?? '');
        const values = Object.fromEntries(names.map((n) => [n, 1]));
        const out = t(key, values);
        expect(out, `${locale} ${key}`).not.toMatch(/\{\s*[\w.]+\s*\}/);
      }
    }
  });

  it('a value the caller forgot shows as its placeholder, not an exception', () => {
    const t = createTranslator('uk');
    expect(t('ui.turn.buy')).toBe('Купити за {amount}');
    expect(t('ui.toast.threeDoubles')).toBe('Три дублі: {term.jail}');
  });
});
