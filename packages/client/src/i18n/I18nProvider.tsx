/** React access to the translator; also keeps `<html lang>` in step (WCAG 3.1.1). */
import { createContext, useContext, useEffect, useMemo, type ReactNode } from 'react';
import { createTranslator, type Locale, type Translate } from './i18n.ts';

interface I18n {
  readonly locale: Locale;
  readonly t: Translate;
}

const I18nContext = createContext<I18n>({ locale: 'uk', t: createTranslator('uk') });

export function I18nProvider({ locale, children }: { locale: Locale; children: ReactNode }) {
  const value = useMemo(() => ({ locale, t: createTranslator(locale) }), [locale]);
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

/** Children read `t` with the room skin's `term.*` (skin/terms.ts); the match screen wraps itself in it. */
export function TranslateProvider({ t, children }: { t: Translate; children: ReactNode }) {
  const { locale } = useContext(I18nContext);
  const value = useMemo(() => ({ locale, t }), [locale, t]);
  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18n {
  return useContext(I18nContext);
}
