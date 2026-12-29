/**
 * i18n (#47, spec §12 «Мови»): typed keys, ICU MessageFormat through `intl-messageformat` (texts-v1 §1: plurals only
 * via ICU), UK first, EN second, a missing EN string falls back to UK.
 *
 * texts-v1 §6 placeholders carry dots (`{rules.fairDiscount}`, `{room.realMin}`, `{term.jail}`), which ICU argument
 * names do not allow, so dots in argument names become `__` when a message is compiled and in the values passed in.
 */
import type { TERM_KEYS } from '@rollisle/skins';
import { IntlMessageFormat } from 'intl-messageformat';
import { fill, isSkinKey } from '../skin/terms.ts';
import { FALLBACK_SKIN_TERMS } from './skinFallback.ts';
import { uk, type MessageKey as CatalogueKey } from './uk.ts';

export type Locale = 'uk' | 'en';
export const LOCALES: readonly Locale[] = ['uk', 'en'];
/** Skin-owned keys (texts-v1 §9.1): the room pack answers them, the default pack before it loads. */
export type SkinKey = (typeof TERM_KEYS)[number] | `card.${string}`;
export type MessageKey = CatalogueKey | SkinKey;
export type MessageValues = Readonly<Record<string, string | number>>;

type Catalogue = Readonly<Partial<Record<CatalogueKey, string>>>;

/** З781: the English texts are a file of their own (loadLocale.ts); until they come every key answers in Ukrainian. */
const CATALOGUES: { readonly uk: Catalogue; en: Catalogue | null } = { uk, en: null };

export function addEnglish(en: Catalogue): void {
  CATALOGUES.en = en;
}

/** Whether the texts of the locale are on the page. */
export const localeReady = (locale: Locale): boolean => CATALOGUES[locale] !== null;

/** D129: the system language is chosen first; anything but Ukrainian gets English. */
export function detectLocale(languages: readonly string[]): Locale {
  for (const lang of languages) {
    const base = lang.toLowerCase().split('-')[0];
    if (base === 'uk') return 'uk';
    if (base === 'en') return 'en';
  }
  return languages.length === 0 ? 'uk' : 'en';
}

const DOTTED_ARG = /\{(\s*)([A-Za-z_][\w]*(?:\.[\w]+)+)/g;

export function icuSource(message: string): string {
  return message.replace(DOTTED_ARG, (_m, space: string, name: string) => {
    return `{${space}${name.replaceAll('.', '__')}`;
  });
}

function icuValues(values: MessageValues): Record<string, string | number> {
  return Object.fromEntries(Object.entries(values).map(([k, v]) => [k.replaceAll('.', '__'), v]));
}

export type Translate = (key: MessageKey, values?: MessageValues) => string;

const ARG_NAME = /\{\s*([A-Za-z_][\w.]*)/g;

/**
 * Every argument of a message mapped to its own `{name}`: a value the caller forgot shows as the placeholder instead
 * of throwing inside a render. `placeholders.test.ts` checks that callers can fill every message.
 */
function placeholdersOf(key: CatalogueKey): Record<string, string> {
  const names = [...uk[key].matchAll(ARG_NAME)].map((m) => m[1] ?? '');
  return Object.fromEntries(names.map((n) => [n.replaceAll('.', '__'), `{${n}}`]));
}

/** `catalogues` only for tests: a catalogue without a key shows the UK fallback. */
export function createTranslator(
  locale: Locale,
  catalogues: Readonly<Record<Locale, Catalogue | null>> = CATALOGUES,
): Translate {
  const cache = new Map<CatalogueKey, IntlMessageFormat>();
  return (anyKey, values = {}) => {
    if (isSkinKey(anyKey)) {
      const skin = FALLBACK_SKIN_TERMS[locale][anyKey] ?? FALLBACK_SKIN_TERMS.uk[anyKey] ?? anyKey;
      return fill(skin, values);
    }
    const key = anyKey as CatalogueKey;
    let compiled = cache.get(key);
    if (compiled === undefined) {
      const fromLocale = catalogues[locale]?.[key];
      const source = fromLocale ?? uk[key];
      compiled = new IntlMessageFormat(icuSource(source), fromLocale === undefined ? 'uk' : locale);
      cache.set(key, compiled);
    }
    const out = compiled.format({ ...placeholdersOf(key), ...icuValues(values) });
    return typeof out === 'string' ? out : String(out);
  };
}

/** Money: a plain integer by locale, no currency (design system «Голос»: «1 940», «+64»). */
export function formatAmount(locale: Locale, amount: number, signed = false): string {
  const text = new Intl.NumberFormat(locale, { maximumFractionDigits: 0 }).format(Math.abs(amount));
  if (!signed || amount === 0) return amount < 0 ? `−${text}` : text;
  return amount > 0 ? `+${text}` : `−${text}`;
}
