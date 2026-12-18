import { describe, expect, it } from 'vitest';
import { createTranslator, detectLocale, formatAmount, icuSource } from './i18n.ts';
import { en } from './en.ts';
import { uk } from './uk.ts';

describe('i18n', () => {
  it('takes the system language: uk stays uk, anything else is en (D129)', () => {
    expect(detectLocale(['uk-UA', 'en'])).toBe('uk');
    expect(detectLocale(['en-GB'])).toBe('en');
    expect(detectLocale(['pl-PL', 'uk'])).toBe('uk');
    expect(detectLocale(['pl-PL'])).toBe('en');
    expect(detectLocale([])).toBe('uk');
  });

  it('fills texts-v1 placeholders, dotted names included', () => {
    const t = createTranslator('uk');
    expect(t('ui.banner.spareOut', { sec: 12 })).toBe('«Запас» скінчився: 12 с на хід');
    expect(t('ui.toast.threeDoubles', { 'term.jail': 'Карантин документів' })).toBe(
      'Три дублі: Карантин документів',
    );
    expect(t('ui.tempo.normal.desc', { limit: 40, 'room.realMin': 60 })).toBe(
      '40 хв за годинником · близько 60 хв гри',
    );
    expect(icuSource('{rules.fairDiscount, number, percent}')).toBe(
      '{rules__fairDiscount, number, percent}',
    );
  });

  it('EN uses its own strings and falls back to UK where texts-v1 has no EN yet', () => {
    const t = createTranslator('en');
    expect(t('ui.banner.reconnecting')).toBe('Reconnecting…');
    expect(t('ui.room.start')).toBe('Start');
    // Every key has EN now, so the fallback is shown with a catalogue that lacks one.
    const partial: Partial<typeof en> = { ...en };
    delete partial['ui.room.start'];
    const fallback = createTranslator('en', { uk, en: partial });
    expect(fallback('ui.room.start')).toBe(uk['ui.room.start']);
    expect(fallback('ui.banner.reconnecting')).toBe('Reconnecting…');
  });

  it('every EN key exists in UK and keeps the same placeholders', () => {
    const args = (s: string): string[] =>
      [...s.matchAll(/\{\s*([\w.]+)/g)].map((m) => m[1] ?? '').sort();
    for (const [key, text] of Object.entries(en)) {
      expect(uk).toHaveProperty([key]);
      expect(args(text ?? ''), key).toEqual(args(uk[key as keyof typeof uk]));
    }
  });

  it('every message compiles as ICU', () => {
    for (const locale of ['uk', 'en'] as const) {
      const t = createTranslator(locale);
      for (const key of Object.keys(uk) as (keyof typeof uk)[]) {
        expect(() =>
          t(key, {
            sec: 1,
            n: 1,
            cell: 'x',
            nick: 'x',
            option: 'x',
            limit: 1,
            'room.realMin': 1,
            'term.jail': 'x',
          }),
        ).not.toThrow();
      }
    }
  });

  it('formats money as plain integers by locale, with a real minus sign', () => {
    expect(formatAmount('uk', 1940).replace(/\s/g, ' ')).toBe('1 940');
    expect(formatAmount('en', 1940)).toBe('1,940');
    expect(formatAmount('uk', 64, true)).toBe('+64');
    expect(formatAmount('uk', -64, true)).toBe('−64');
    expect(formatAmount('uk', -64)).toBe('−64');
  });
});
