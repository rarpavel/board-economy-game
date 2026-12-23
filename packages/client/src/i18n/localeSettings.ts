/**
 * Language setting (#93 decision 1, UX v2 §4.4, D129): «Як у системі» by default, or a fixed Українська / English.
 * Stored on the device until accounts (issue 109); the whole app re-renders in the new language at once.
 */
import { useSyncExternalStore } from 'react';
import { deviceStorage } from '../app/storage.ts';
import { LOCALES, detectLocale, type Locale } from './i18n.ts';

export type LocaleChoice = 'system' | Locale;

export const LOCALE_CHOICES: readonly LocaleChoice[] = ['system', ...LOCALES];
export const LOCALE_KEY = 'rl.locale';

const isChoice = (v: string | null): v is LocaleChoice =>
  v !== null && (LOCALE_CHOICES as readonly string[]).includes(v);

/** An explicit choice wins; otherwise the system languages decide (D129). */
export function resolveLocale(choice: LocaleChoice, languages: readonly string[]): Locale {
  return choice === 'system' ? detectLocale(languages) : choice;
}

export class LocaleStore {
  private readonly storage: Pick<Storage, 'getItem' | 'setItem'> | null;
  private readonly listeners = new Set<() => void>();
  private choice: LocaleChoice;

  constructor(storage: Pick<Storage, 'getItem' | 'setItem'> | null) {
    this.storage = storage;
    const stored = ((): string | null => {
      try {
        return storage?.getItem(LOCALE_KEY) ?? null;
      } catch {
        return null;
      }
    })();
    this.choice = isChoice(stored) ? stored : 'system';
  }

  readonly subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  readonly get = (): LocaleChoice => this.choice;

  set(choice: LocaleChoice): void {
    if (choice === this.choice) return;
    try {
      this.storage?.setItem(LOCALE_KEY, choice);
    } catch {
      // Private mode or a full quota: the choice holds for this page only.
    }
    this.choice = choice;
    for (const l of this.listeners) l();
  }
}

let store: LocaleStore | null = null;

/** The device's language store (one per page). */
export function localeStore(): LocaleStore {
  if (store !== null) return store;
  const storage = ((): Storage | null => {
    try {
      return deviceStorage();
    } catch {
      return null;
    }
  })();
  store = new LocaleStore(storage);
  return store;
}

/** React: the stored choice, re-rendering on change. */
export function useLocaleChoice(): LocaleChoice {
  const s = localeStore();
  return useSyncExternalStore(s.subscribe, s.get);
}
