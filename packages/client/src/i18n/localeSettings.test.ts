import { describe, expect, it, vi } from 'vitest';
import { LOCALE_KEY, LocaleStore, resolveLocale } from './localeSettings.ts';

const memory = (init: Record<string, string> = {}) => {
  const data = new Map(Object.entries(init));
  return {
    data,
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
  };
};

describe('resolveLocale', () => {
  it('follows the system languages by default (D129)', () => {
    expect(resolveLocale('system', ['uk-UA'])).toBe('uk');
    expect(resolveLocale('system', ['de-DE'])).toBe('en');
  });

  it('an explicit choice wins over the system', () => {
    expect(resolveLocale('en', ['uk-UA'])).toBe('en');
    expect(resolveLocale('uk', ['en-US'])).toBe('uk');
  });
});

describe('LocaleStore', () => {
  it('starts from the stored choice, or «system» for a missing or unknown value', () => {
    expect(new LocaleStore(memory({ [LOCALE_KEY]: 'en' })).get()).toBe('en');
    expect(new LocaleStore(memory({ [LOCALE_KEY]: 'fr' })).get()).toBe('system');
    expect(new LocaleStore(null).get()).toBe('system');
  });

  it('saves a choice and tells listeners once', () => {
    const storage = memory();
    const store = new LocaleStore(storage);
    const listener = vi.fn();
    store.subscribe(listener);
    store.set('en');
    store.set('en');
    expect(storage.data.get(LOCALE_KEY)).toBe('en');
    expect(store.get()).toBe('en');
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it('keeps working when storage throws (private mode)', () => {
    const broken = {
      getItem: () => {
        throw new Error('denied');
      },
      setItem: () => {
        throw new Error('denied');
      },
    };
    const store = new LocaleStore(broken);
    expect(store.get()).toBe('system');
    store.set('uk');
    expect(store.get()).toBe('uk');
  });
});
